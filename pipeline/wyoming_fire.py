"""The fire at the ranch (Wyoming room, study): the evening's stone fire ring as a pen drawing, strokes for a page
that draws them and then keeps the fire alive (site/src/pages/lab/_wyoming-fire.ts).

A CLI, not an enrich stage: `PIPELINE_MODULE=pipeline.wyoming_fire pipeline/run.sh [--preview PNG]`.
Needs NumPy, Pillow and OpenCV from the pipeline's venv. It reads no record and touches no content file, so it
needs no pipeline lock. It writes two files under site/src/atmosphere/records/generated/wyoming/:

- fire-pen.json  the sheet, the inks, the pens, the fire's own geometry for the page (where the flames root, the
                 bed of coals, the branding iron's head and its brand, the place a click stokes) and the counts.
- fire-pen.bin   every stroke in drawing order. The sheet's strokes (bone ink and the string lights' warm ink) are
                 laid once; the firelight's strokes (kind `light`, in the fire's ink, in three bands by how much of
                 the fire reaches them) are drawn again every frame by the page, as bright as the fire is.

What is drawn. The scene is set from Jack's photographs of the branding on 10 August 2025 (DSC_8480, 8483, 8487,
8490) and the evening by the fire (the girls on the benches, the guitars): a ring of river stones mortared round an
inner wall of blocks, a low fire of split logs in it, the branding iron resting in the coals with its coiled handle
out over the rim, heavy slab benches on log rounds, close trunks, strings of small lights between them, and the pale
dust of the ground. It is modelled in metres (the ring 2 m across, its wall 0.4 m high) and seen in perspective from
a standing eye 5 m off (the photographs' own height and distance), so every stone is a different stone and nothing
is stamped. Each thing is a surface; what the eye sees of it is found on a grid over the surface (facing the eye,
not inside the wall, not behind a nearer thing), and its outline is the edge of that.

The hand is the room's pen in the manner of an engraving: short deliberate strokes that follow form (cross-contour
lines round every stone, the grain along every log and slab, the furrows up every trunk), stipple for the flat
ground, tufts of radiating marks where the meadow begins, and two inks only. The ground the drawing stands on is
dusk, so the ink is pale: a mark is light, and a surface carries more marks the more light it has. The light is
the evening sky behind the trees (from above and beyond), and the fire: what faces the fire and can see it (the
inside of the far wall, the rim's inner stones, the logs, the benches' fronts, the trunks' near sides) carries
strokes in the fire's ink between the pale ones, and those are the strokes the page makes flicker.

Order: the ring's stones first (the front, left to right, then the rim behind), the inner wall and the bed, the
logs and the iron, the benches, the trunks from the foot up, the lights along their wire, and the ground last,
spreading out from the ring.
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
SW, SH = 1040, 700  # the sheet, CSS px at the reference column (1,650 px)
REF_COL = 1650
EYE = np.array([0.0, 2.45, -4.75])  # metres: x right, y up, z away from the eye; the ring's centre at the origin
LOOK = np.array([0.0, 0.5, 0.9])
FOCAL = 860.0  # px
CX, CY = SW * 0.5, 470.0  # where the look point falls on the sheet
UNIT = 16  # stored coordinates: UNIT to a sheet px
MASK_K = 2  # the occlusion mask's px to a sheet px

BONE = "#e6dcc6"  # warm bone, between the ring's stones (194 191 186) and the cream of a lit page
FIRE = "#f59d5c"  # the flames in DSC_8483/8487/8490: median (252 150 104), (252 161 103), (254 173 108)

# the ring (metres)
RO, RI, HW = 1.0, 0.8, 0.40
FLOOR = 0.06
FIRE_AT = np.array([0.02, 0.32, 0.05])  # the middle of the flames, for the firelight

# the sky's light: from above and beyond the trees (the scene faces the evening)
SKY = np.array([-0.18, 0.86, 0.48])
SKY = SKY / np.linalg.norm(SKY)

KINDS = ["outline", "hatch", "wall", "log", "char", "grain", "bark", "stipple", "tuft", "wire", "bulb", "iron", "light", "brand"]
K = {k: i for i, k in enumerate(KINDS)}
# pen widths, CSS px at the reference column (a stroke's own weight multiplies it)
PENS = {"outline": 1.25, "hatch": 0.8, "wall": 0.8, "log": 1.1, "char": 0.8, "grain": 0.75, "bark": 0.85,
        "stipple": 1.15, "tuft": 0.8, "wire": 0.75, "bulb": 1.0, "iron": 1.2, "light": 0.85, "brand": 1.4}
INK_OF = {k: ("fire" if k in ("bulb", "light", "brand") else "bone") for k in KINDS}

rng = np.random.default_rng(SEED)


def log(*a):
    print(*a, file=sys.stderr, flush=True)


def unit(v):
    return v / np.linalg.norm(v, axis=-1, keepdims=True)


# camera frame
FWD = unit(LOOK - EYE)
RIGHT = unit(np.cross(np.array([0.0, 1.0, 0.0]), FWD))  # +x
UP = np.cross(FWD, RIGHT)


def proj(P):
    """World points (..., 3) to sheet px (..., 2) and depth (...)."""
    d = P - EYE
    z = d @ FWD
    x = d @ RIGHT
    y = d @ UP
    return np.stack([CX + FOCAL * x / z, CY - FOCAL * y / z], -1), z


def px_per_m(P):
    _, z = proj(np.asarray(P, float))
    return FOCAL / z


def unproject_ground(sx, sy, h=0.0):
    """Sheet px to the point on the plane y = h."""
    dx = (sx - CX) / FOCAL
    dy = -(sy - CY) / FOCAL
    ray = FWD[None, :] + dx[:, None] * RIGHT[None, :] + dy[:, None] * UP[None, :]
    t = (h - EYE[1]) / ray[:, 1]
    return EYE[None, :] + t[:, None] * ray, t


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
        if self.d is None:
            r = int(round(pad * MASK_K))
            self.d = cv2.dilate(self.m, cv2.getStructuringElement(cv2.MORPH_ELLIPSE, (2 * r + 1, 2 * r + 1)))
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


def edge_fade(pts):
    """0..1: how far a point is inside the sheet's soft edge (the drawing runs out at the sides and the top)."""
    x, y = pts[:, 0], pts[:, 1]
    fx = np.clip(np.minimum(x - 18, SW - 18 - x) / 150.0, 0, 1)
    fy = np.clip((y - 4) / 240.0, 0, 1) ** 1.2
    return np.minimum(fx, fy) * np.clip((SH - 6 - y) / 40.0, 0, 1)


SH_RNG = np.random.default_rng(SEED + 1)


def emit(out, mask, kind, w, pts, t, band=0, min_len=1.2, pad=1.4, fade=True, step=1.0):
    """Clip a polyline (sheet px) by the mask and the sheet's soft edge and add the pieces that remain."""
    p = resample(pts, step)
    if len(p) < 2:
        return
    keep = ~mask.covered(p, pad) if mask is not None else np.ones(len(p), bool)
    if fade:
        f = edge_fade(p)
        # the edge thins the drawing: a stroke there is kept with the chance it is inside, and is lighter
        keep &= f > SH_RNG.random() * 0.999
    for a, b in runs(keep):
        q = p[a:b]
        if len(q) < 2:
            continue
        L = np.hypot(*np.diff(q, axis=0).T).sum()
        if L < min_len:
            continue
        ww = w
        if fade:
            ww = w * (0.55 + 0.45 * float(edge_fade(q).mean()))
        out.append(Stroke(kind, ww, q, t, band))


def dash(n, rng_, on=(5, 16), off=(1.5, 4), step=1.0):
    """A boolean run of dashes along n samples (step px apart): short deliberate strokes with lifts between."""
    keep = np.zeros(n, bool)
    i = int(rng_.uniform(0, off[1]) / step)
    while i < n:
        L = int(rng_.uniform(*on) / step)
        keep[i:i + L] = True
        i += L + max(1, int(rng_.uniform(*off) / step))
    return keep


# --- surfaces --------------------------------------------------------------------------------------------------
def view_dir(P):
    return unit(EYE - P)


def region(S2, vis):
    """The projected region of a gridded surface's visible quads: a local raster (mask px) and its origin."""
    q = np.round(S2 * MASK_K).astype(np.int32)
    good = vis[:-1, :-1] & vis[1:, :-1] & vis[:-1, 1:] & vis[1:, 1:]
    if not good.any():
        return None, 0, 0
    x0, y0 = q[..., 0].min() - 3, q[..., 1].min() - 3
    x1, y1 = q[..., 0].max() + 3, q[..., 1].max() + 3
    if x1 - x0 > 6000 or y1 - y0 > 6000:
        return None, 0, 0
    loc = np.zeros((y1 - y0 + 1, x1 - x0 + 1), np.uint8)
    ii, jj = np.nonzero(good)
    quads = np.stack([q[ii, jj], q[ii + 1, jj], q[ii + 1, jj + 1], q[ii, jj + 1]], 1) - np.array([x0, y0])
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
        # smooth along the loop (the raster's stairs)
        k = 5
        pp = np.concatenate([p[-k:], p, p[:k]])
        ker = np.ones(2 * k + 1) / (2 * k + 1)
        sm = np.stack([np.convolve(pp[:, 0], ker, "valid"), np.convolve(pp[:, 1], ker, "valid")], -1)
        out.append(np.vstack([sm, sm[:1]]))
    return out


def sky_tone(N, P=None, ao=1.0):
    """How much of the evening sky a surface has, 0..1 (the pale marks follow it)."""
    s = np.clip(N @ SKY, 0, 1)
    up = np.clip(N[..., 1], 0, 1)
    # the open sky over the clearing reaches every face a little, the tops most
    return np.clip(0.2 + 0.55 * s ** 0.85 + 0.3 * up, 0, 1) * ao


def fire_light(N, P):
    """How much of the fire reaches a point, about 0..1 (cosine over distance squared, from the flames' middle)."""
    d = FIRE_AT - P
    r = np.linalg.norm(d, axis=-1)
    c = np.clip(np.sum(N * d, -1) / np.maximum(r, 1e-6), 0, 1)
    return c * 0.55 / np.maximum(r, 0.35) ** 2


def outline_strokes(out, mask, contours, t, S_vis_tone=None, w=1.0):
    """A thing's outline: heavier where its edge is lit from above (the top), broken and thinner beneath."""
    for c in contours:
        p = resample(c, 1.0)
        if len(p) < 4:
            continue
        # the outline's outward normal in the sheet, from its winding: up-facing edges catch the sky
        d = np.gradient(p, axis=0)
        n = np.stack([d[:, 1], -d[:, 0]], -1)
        n /= np.maximum(np.linalg.norm(n, axis=1, keepdims=True), 1e-6)
        area = 0.5 * np.sum(p[:-1, 0] * p[1:, 1] - p[1:, 0] * p[:-1, 1])
        if area < 0:
            n = -n
        up = -n[:, 1]  # 1 at the top edge, -1 at the bottom
        keep = up > -0.55 + 0.35 * SH_RNG.random(len(p)) * (up < 0)
        # lifts: the outline is a few strokes, not one wire
        keep &= dash(len(p), SH_RNG, on=(18, 60), off=(0.8, 2.5))
        for a, b in runs(keep):
            q = p[a:b]
            if len(q) < 3:
                continue
            ww = w * (0.75 + 0.45 * float(np.clip(up[a:b].mean(), 0, 1)))
            emit(out, mask, "outline", ww, q, t, pad=0.6)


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
    e2 = unit(math.cos(tl) * (math.cos(yaw) * ex + math.sin(yaw) * ez) + math.sin(tl) * ey)  # the slices' axis
    e1 = unit(np.cross(e2, ez if abs(np.dot(e2, ez)) < 0.9 else ey))
    e3 = np.cross(e1, e2)

    def surf(TH, PH):
        d = (np.sin(TH) * np.cos(PH))[..., None] * e1 + np.cos(TH)[..., None] * e2 + (np.sin(TH) * np.sin(PH))[..., None] * e3
        R = 1 + 0.1 * nz(d[..., 0] * 1.0, d[..., 1], d[..., 2])
        dx, dy, dz = d @ ex, d @ ey, d @ ez
        dy = np.where(dy > 0, dy * (1 - flat * dy), dy)  # a little flattened on top, as water leaves them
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
    lv = loc.copy()
    sub = mask.m[max(0, y0):y0 + loc.shape[0], max(0, x0):x0 + loc.shape[1]]
    lv[max(0, -y0):max(0, -y0) + sub.shape[0], max(0, -x0):max(0, -x0) + sub.shape[1]] &= ~sub
    if lv.sum() == 0:
        return
    cons = contour_of(lv, x0, y0)
    # the slices, about hatch_px apart on the sheet across the stone's projected extent along its axis
    ext = np.ptp(proj(np.array([C - e2 * max(a, b, c), C + e2 * max(a, b, c)]))[0], axis=0)
    span = max(6.0, float(np.hypot(*ext)), (S2[..., 0].max() - S2[..., 0].min()) * 0.5)
    ns = int(np.clip(span / hatch_px * detail, 6, 70))
    ths = np.linspace(0.08, np.pi - 0.08, ns)
    phs = np.linspace(0, 2 * np.pi, 240)
    out_s = []
    step = None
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
                    emit(light, mask, "light", 0.9, S[a_:b_], t, band=0 if m > 1.0 else (1 if m > 0.5 else 2), pad=1.0)
    outline_strokes(out, mask, cons, t)
    out.extend(out_s)
    mask.add_raster(lv, x0, y0)


# --- the ring --------------------------------------------------------------------------------------------------
def ring(out, light, mask, T):
    """The near half of the wall's outer face (two courses of stones in mortar), the rim's stones all round, and
    the inside of the far wall (blocks, sooted). T: (t0, t1) of the ring's part of the drawing."""
    r = np.random.default_rng(SEED + 10)
    t0, t1 = T

    def cyl_frame(th, radius, y):
        P = np.array([radius * math.sin(th), y, -radius * math.cos(th)])
        ez = np.array([math.sin(th), 0.0, -math.cos(th)])  # outward
        ey = np.array([0.0, 1.0, 0.0])
        ex = np.cross(ey, ez)
        return P, (ex, ey, ez)

    items = []  # (kind, angle, centre, axes, frame, seed, albedo)
    # the rim: flat river stones laid along the top, of every size, with mortar between some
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
    # the outer face: river stones packed into the mortar, the large first, then smaller ones in the gaps
    placed = []  # (u along the face in m, v up, a, b)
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
    # front to back
    def depth(it):
        return proj(it[2])[1]

    items.sort(key=depth)
    n = len(items)
    cut_face = lambda P: (np.hypot(P[..., 0], P[..., 2]) > RO - 0.004) & (P[..., 1] > 0.004) & (P[..., 1] < HW + 0.01)
    cut_cap = lambda P: P[..., 1] > HW - 0.015

    def when(it):
        # the front left to right first, then round the back
        ang = (it[1] + np.pi) % (2 * np.pi) - np.pi  # -pi..pi, 0 nearest
        if abs(ang) <= np.pi / 2 + 0.2:
            return t0 + (t1 - t0) * 0.62 * (ang + np.pi / 2 + 0.2) / (np.pi + 0.4)
        return t0 + (t1 - t0) * (0.62 + 0.3 * (1 - abs(abs(ang) - np.pi) / (np.pi / 2)))

    near_items = [it for it in items if depth(it) < proj(np.array([0, HW, 0.0]))[1]]
    far_items = [it for it in items if it not in near_items]
    for it in near_items:
        kind, ang, P, axes, fr, sd, alb = it
        stone(out, light, mask, P, axes, fr, when(it), cut=cut_face if kind == "face" else cut_cap, seed=sd, albedo=alb)
    # the mortar between the near face's stones, and the face itself as a thing that hides what is behind it
    th = np.linspace(-np.pi / 2, np.pi / 2, 90)
    bot = proj(np.stack([RO * np.sin(th), np.zeros_like(th), -RO * np.cos(th)], -1))[0]
    top = proj(np.stack([RO * np.sin(th), np.full_like(th, HW), -RO * np.cos(th)], -1))[0]
    topi = proj(np.stack([RI * np.sin(th), np.full_like(th, HW), -RI * np.cos(th)], -1))[0]
    face = np.vstack([bot, top[::-1]])
    rim = np.vstack([top, topi[::-1]])
    # mortar: sparse stipple where no stone covers the face
    xs = r.uniform(face[:, 0].min(), face[:, 0].max(), 4200)
    ys = r.uniform(face[:, 1].min(), face[:, 1].max(), 4200)
    inside = np.array([cv2.pointPolygonTest(face.astype(np.float32), (float(x), float(y)), False) > 0 for x, y in zip(xs, ys)])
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
    # the inner face of the wall, the far half: theta from pi/2 round the back to 3pi/2
    soot = Noise(2, n=4, f0=2.2, seed=SEED + 12)
    courses = [FLOOR, 0.16, 0.27, HW - 0.02]
    for ci in range(len(courses) - 1):
        ya, yb = courses[ci], courses[ci + 1]
        # the course line (the joint under the course above)
        thl = np.linspace(np.pi / 2 - 0.05, 3 * np.pi / 2 + 0.05, 400)
        Pj = np.stack([RI * np.sin(thl), np.full_like(thl, yb), -RI * np.cos(thl)], -1)
        S, _ = proj(Pj)
        keep = dash(len(S), r, on=(10, 40), off=(1, 3), step=float(np.hypot(*np.diff(S, axis=0).T).mean()))
        for a, b in runs(keep):
            emit(out, mask, "wall", 0.9, S[a:b], t0 + (t1 - t0) * (0.2 + 0.5 * a / len(S)))
        # vertical joints and the block faces' marks
        th = np.pi / 2 - 0.1 + r.uniform(0, 0.25)
        while th < 3 * np.pi / 2 + 0.1:
            bl = r.uniform(0.32, 0.42) / RI
            ys = np.linspace(ya + 0.006, yb - 0.006, 12)
            Pv = np.stack([RI * np.sin(np.full_like(ys, th)), ys, -RI * np.cos(np.full_like(ys, th))], -1)
            emit(out, mask, "wall", 0.85, proj(Pv)[0], t0 + (t1 - t0) * (0.3 + 0.5 * (th - np.pi / 2) / np.pi))
            # the block's face: short upright marks where the fire lights it (fire) or the sky grazes it (bone),
            # none in the soot
            nm = int(bl * RI * 110)
            for k in range(nm):
                tk = th + r.uniform(0.04, 0.96) * bl
                yk0 = r.uniform(ya + 0.01, yb - 0.04)
                yk1 = min(yb - 0.008, yk0 + r.uniform(0.012, 0.04))
                Pk = np.array([[RI * math.sin(tk), yk0, -RI * math.cos(tk)], [RI * math.sin(tk), yk1, -RI * math.cos(tk)]])
                Nk = unit(np.array([-math.sin(tk), 0.0, math.cos(tk)]))[None, :].repeat(2, 0)
                s = soot(tk * 1.3, yk0 * 6)
                fl = float(fire_light(Nk, Pk).mean())
                if s > 0.2 and yk0 < 0.25:
                    continue  # soot: bare
                tt = t0 + (t1 - t0) * (0.4 + 0.5 * (tk - np.pi / 2) / np.pi)
                if r.random() < 0.3:
                    emit(out, mask, "wall", 0.7, proj(Pk)[0], tt, min_len=0.8)
                if r.random() < min(0.7, fl * 0.55):
                    band = 0 if fl > 0.8 else (1 if fl > 0.45 else 2)
                    Pk2 = Pk + np.array([0.012, 0, 0])
                    emit(light, mask, "light", 1.0, proj(Pk2)[0], tt, band=band, min_len=0.8)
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
    tmp = np.array([0.0, 1.0, 0.0]) if abs(ax[1]) < 0.9 else np.array([1.0, 0.0, 0.0])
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


def cyl_lines(P, N, S, along=True):
    return P, N


def log_(out, light, mask, A, B, r_, t, burn=(0.25, 0.85), seed=0, split=False):
    """A split log in the fire: its outline, the end grain at the end that faces the eye (rings and checks), bark
    along the unburnt ends, the char's checks along the burnt middle, and the embers in the checks (the fire's
    strokes, which the page makes glow)."""
    rr = np.random.default_rng(seed)
    P, N, (ax, u, v), S, AL, R = cylinder(A, B, r_, r_ * rr.uniform(0.85, 1.0), wobble=0.06, seed=seed)
    S2, _ = proj(P)
    vis = np.sum(N * view_dir(P), -1) > 0
    # the end disks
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
    sub = mask.m[max(0, y0):y0 + full.shape[0], max(0, x0):x0 + full.shape[1]]
    full[max(0, -y0):max(0, -y0) + sub.shape[0], max(0, -x0):max(0, -x0) + sub.shape[1]] &= ~sub
    cons = contour_of(full, x0, y0)
    outline_strokes(out, mask, cons, t, w=1.1)
    # lines along the log (iso-alpha), as bark (unburnt) or char (burnt: short blocks with cross checks)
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
        # embers: the char's checks between, where the fire reaches
        fj = fl[:, j]
        k_e = vj[idx] & burnt[idx] & (fj[idx] > 0.25 + 0.5 * ((j * 0.414) % 1))
        k_e &= dash(m, rr, on=(2, 6), off=(2, 5))
        for a, b in runs(k_e):
            band = 0 if fj[idx[a:b]].mean() > 1.0 else 1
            emit(light, mask, "light", 0.9, Ss[a:b] + np.array([0, 0.9]), t + 0.01, band=band, min_len=0.8)
    # cross checks of the char
    for i in range(2, S.shape[0] - 2, 2):
        si = S[i, 0]
        if not (burn[0] < si < burn[1]):
            continue
        Si, vi = S2[i], vis[i]
        k = vi & (rr.random(len(vi)) < 0.6)
        for a, b in runs(k):
            if b - a >= 2 and rr.random() < 0.5:
                emit(out, mask, "char", 0.75, Si[a:min(b, a + 4)], t + 0.01, min_len=0.8)
    # the end grain: rings and radial checks
    for Pc, nrm, rc in caps:
        for kr in np.sort(rr.uniform(0.15, 0.9, int(rr.integers(2, 4)))):
            al = np.linspace(0, 2 * np.pi, 90) + rr.uniform(0, 6)
            wob = 1 + 0.05 * np.sin(al * 3 + rr.uniform(0, 6))
            ring_ = Pc + (kr * rc * wob)[:, None] * (np.cos(al)[:, None] * u + np.sin(al)[:, None] * v)
            k = dash(len(al), rr, on=(6, 22), off=(3, 9))
            for a, b in runs(k):
                emit(out, mask, "grain", 0.7, proj(ring_[a:b])[0], t + 0.012, min_len=1.0, pad=0.4)
        for _ in range(int(rr.integers(3, 6))):
            a0 = rr.uniform(0, 2 * np.pi)
            seg = Pc + np.outer(np.linspace(rr.uniform(0.3, 0.6), 1.0, 8) * rc, np.cos(a0) * u + np.sin(a0) * v)
            emit(out, mask, "grain", 0.75, proj(seg)[0], t + 0.014, min_len=1.0, pad=0.4)
    mask.add_raster(full, x0, y0)


# --- the bed: ash and coals ------------------------------------------------------------------------------------
def bed(out, light, mask, t):
    """The floor of the ring: ash (fine stipple, pale) and coals (small blocks outlined in the fire's ink)."""
    r = np.random.default_rng(SEED + 20)
    coals = []
    for _ in range(140):
        rad = 0.62 * math.sqrt(r.random())
        a = r.uniform(0, 2 * np.pi)
        C = np.array([rad * math.cos(a), FLOOR + 0.01, rad * math.sin(a)])
        sz = r.uniform(0.018, 0.045) * (1.2 - rad)
        k = int(r.integers(4, 7))
        ang = np.sort(r.uniform(0, 2 * np.pi, k))
        poly = C + np.stack([np.cos(ang) * sz * r.uniform(0.7, 1.3, k), np.zeros(k), np.sin(ang) * sz * r.uniform(0.7, 1.3, k)], -1)
        S = proj(np.vstack([poly, poly[:1]]))[0]
        heat = (0.75 - rad) / 0.75
        if heat > 0.25 and r.random() < 0.85:
            band = 0 if heat > 0.6 else 1
            emit(light, mask, "light", 1.0, S, t + 0.01 * r.random(), band=band, min_len=1.0, pad=0.8)
            coals.append(S.mean(0).tolist() + [heat])
        else:
            emit(out, mask, "char", 0.8, S, t + 0.01 * r.random(), min_len=1.0, pad=0.8)
    # ash
    th = np.linspace(0, 2 * np.pi, 120)
    disk = proj(np.stack([RI * np.cos(th), np.full_like(th, FLOOR), RI * np.sin(th)], -1))[0]
    xs = r.uniform(disk[:, 0].min(), disk[:, 0].max(), 5000)
    ys = r.uniform(disk[:, 1].min(), disk[:, 1].max(), 5000)
    poly = disk.astype(np.float32)
    for x, y in zip(xs, ys):
        if cv2.pointPolygonTest(poly, (float(x), float(y)), False) <= 0:
            continue
        W, _ = unproject_ground(np.array([x]), np.array([y]), FLOOR)
        rad = math.hypot(W[0, 0], W[0, 2])
        p = 0.12 + 0.4 * (rad / RI)  # paler ash out from the heat
        if r.random() < p:
            emit(out, mask, "stipple", 0.75, [[x, y], [x + 0.3, y + 0.1]], t + 0.02 * r.random(), min_len=0.1, pad=0.5)
    mask.add([disk])
    return coals


# --- the branding iron and its brand ---------------------------------------------------------------------------
def iron(out, light, mask, t, part):
    """The iron: a rod resting on the rim with its head on the coals, the coiled handle out over the right
    (as in DSC_8487 and 8490), and its head, the ranch's brand (an M and an H sharing a leg, as on the gate), which
    the page draws glowing. `part`: "out" (the rod beyond the rim and its handle, in front of the ring: drawn first)
    or "in" (the rod inside the ring, behind the near rim)."""
    head = np.array([0.44, 0.15, 0.24])
    th = 1.12  # where it crosses the rim (radians round from the nearest point, to the right)
    rim = np.array([0.9 * math.sin(th), HW + 0.075, -0.9 * math.cos(th)])
    d = unit(rim - head)
    end = rim + d * 0.62
    s_cut = np.linalg.norm(rim - head) / np.linalg.norm(end - head)
    ss = np.linspace(0, 1, 120)
    seg = head + np.outer(ss, end - head)
    S = proj(seg)[0]
    sel = ss >= s_cut - 0.02 if part == "out" else ss <= s_cut + 0.02
    emit(out, mask, "iron", 1.0, S[sel], t, pad=0.5)
    emit(out, mask, "iron", 0.6, S[sel] + np.array([0.0, -1.5]), t + 0.004, pad=0.5)
    if part == "out":
        # the coil: a helix round the rod's last 0.17 m, its front arcs
        u = unit(np.cross(d, np.array([0.0, 1.0, 0.0])))
        v = np.cross(d, u)
        sh = np.linspace(0, 1, 1200)
        a = sh * 9 * 2 * np.pi
        base = end - d * 0.18 + np.outer(sh * 0.17, d)
        H = base + 0.026 * (np.cos(a)[:, None] * u + np.sin(a)[:, None] * v)
        Nh = unit(np.cos(a)[:, None] * u + np.sin(a)[:, None] * v)
        front = np.sum(Nh * view_dir(H), -1) > -0.1
        Sh = proj(H)[0]
        for a_, b_ in runs(front):
            emit(out, None, "iron", 0.85, Sh[a_:b_], t + 0.01, min_len=0.8, fade=False)
        # the rod and its handle hide what is under them
        mask.add([np.vstack([S[sel] + np.array([0, 1.5]), (S[sel] + np.array([0, -3]))[::-1]])])
        return None
    # the brand, standing on the coals at the rod's head, square to the eye
    W, Hh = 0.2, 0.12
    c = head + np.array([0.0, Hh / 2 - 0.01, 0.0])
    ex = unit(np.array([1.0, 0.0, -0.15]))
    ey = np.array([0.0, 1.0, 0.0])
    M = [[(0, 0), (0, 1), (0.5, 0.42), (1, 1), (1, 0)], [(1, 0.52), (1.75, 0.52)], [(1.75, 1), (1.75, 0)]]
    brand = []
    for g in M:
        pts = [c + ((gx / 1.75) - 0.5) * W * ex + (gy - 0.5) * Hh * ey for gx, gy in g]
        brand.append(proj(np.array(pts))[0])
    # the shank from the rod's end to the brand's top
    emit(out, mask, "iron", 0.9, proj(np.array([head, c + 0.5 * Hh * ey]))[0], t, pad=0.5)
    return {"brand": [b.round(2).tolist() for b in brand]}


# --- a slab bench ----------------------------------------------------------------------------------------------
def bench(out, light, mask, C, yaw, length, t, seed=0):
    """A heavy bench: a half-log slab, flat side up, on two log rounds lying crosswise (the benches round the ring
    in Jack's photographs). Grain along the top, the slab's end with its growth rings as arcs, the rounds' end grain,
    and the fire's light on the faces turned to it."""
    r = np.random.default_rng(seed)
    C = np.asarray(C, float)
    ax = np.array([math.cos(yaw), 0.0, math.sin(yaw)])  # along the bench
    dp = np.array([-math.sin(yaw), 0.0, math.cos(yaw)])  # across (towards the back)
    up = np.array([0.0, 1.0, 0.0])
    D, T_, Y = 0.40, 0.14, 0.44  # depth, thickness, top height
    # the legs first if they are nearer than the slab's front (they are under it: draw the slab first)
    items = []
    # slab faces as grids: top (flat), front (rounded underside of the half log)
    nl = 70
    s = np.linspace(-0.5, 0.5, nl)
    wv = np.linspace(-0.5, 0.5, 18)
    SS, WW = np.meshgrid(s, wv, indexing="ij")
    sag = Noise(1, n=3, f0=2, seed=seed)
    top = C + (SS * length)[..., None] * ax + (WW * D)[..., None] * dp + (Y + 0.006 * sag(SS * 3))[..., None] * up
    Ntop = np.broadcast_to(up, top.shape)
    al = np.linspace(0, np.pi, 24)  # the rounded underside: a half cylinder below the top
    SA, AA = np.meshgrid(s, al, indexing="ij")
    under = C + (SA * length)[..., None] * ax + (np.cos(AA) * D / 2)[..., None] * dp + (Y - np.sin(AA) * T_)[..., None] * up
    Nund = unit(np.cos(AA)[..., None] * dp - (np.sin(AA) * (D / 2) / T_)[..., None] * up)
    regs = []
    for P, N in ((top, Ntop), (under, Nund)):
        S2, _ = proj(P)
        vis = np.sum(N * view_dir(P), -1) > 0
        loc, x0, y0 = region(S2, vis)
        if loc is not None:
            regs.append((loc, x0, y0))
    # union of the slab's regions
    if not regs:
        return
    X0 = min(rg[1] for rg in regs)
    Y0 = min(rg[2] for rg in regs)
    X1 = max(rg[1] + rg[0].shape[1] for rg in regs)
    Y1 = max(rg[2] + rg[0].shape[0] for rg in regs)
    full = np.zeros((Y1 - Y0, X1 - X0), np.uint8)
    for loc, x0, y0 in regs:
        full[y0 - Y0:y0 - Y0 + loc.shape[0], x0 - X0:x0 - X0 + loc.shape[1]] |= loc
    sub = mask.m[max(0, Y0):Y0 + full.shape[0], max(0, X0):X0 + full.shape[1]]
    full[max(0, -Y0):max(0, -Y0) + sub.shape[0], max(0, -X0):max(0, -X0) + sub.shape[1]] &= ~sub
    cons = contour_of(full, X0, Y0)
    outline_strokes(out, mask, cons, t, w=1.1)
    # grain along the top: long wavy lines, dense (the top has the sky), a check or two, a knot
    gn = Noise(2, n=4, f0=1.5, seed=seed + 1)
    for i, w0 in enumerate(np.linspace(-0.47, 0.47, 22)):
        ss = np.linspace(-0.5, 0.5, 300)
        wv_ = w0 + 0.025 * gn(ss * 3, w0 * 4)
        P = C + (ss * length)[:, None] * ax + (wv_ * D)[:, None] * dp + Y * up
        S2 = proj(P)[0]
        k = dash(len(S2), r, on=(14, 70), off=(1.5, 6), step=float(np.hypot(*np.diff(S2, axis=0).T).mean()))
        k &= r.random() < 0.92
        for a, b in runs(k):
            emit(out, mask, "grain", 0.85, S2[a:b], t + 0.01 + 0.02 * (a / len(S2)))
    # the underside's front: a few long lines (it is in the dusk's shade) and the fire's light on it
    Nf = Nund
    fl = fire_light(Nf, under)
    tone = sky_tone(Nf)
    S2u = proj(under)[0]
    visu = np.sum(Nf * view_dir(under), -1) > 0
    for j in range(1, under.shape[1] - 1, 2):
        line = S2u[:, j]
        v = visu[:, j]
        kb = v & (tone[:, j] > 0.35) & dash(len(line), r, on=(12, 40), off=(2, 6))
        for a, b in runs(kb):
            emit(out, mask, "grain", 0.75, line[a:b], t + 0.02)
        kf = v & (fl[:, j] > 0.04 + 0.06 * ((j * 0.618) % 1)) & dash(len(line), r, on=(5, 16), off=(2, 6))
        for a, b in runs(kf):
            emit(light, mask, "light", 1.0, line[a:b] + np.array([0, 1.0]), t + 0.02, band=2)
    # the slab's ends: growth rings as arcs centred below the flat (the log's heart was there)
    for e in (-0.5, 0.5):
        Ce = C + e * length * ax + (Y - 0.02) * up
        nrm = ax * np.sign(e)
        if np.dot(nrm, view_dir(Ce)) <= 0:
            continue
        for kr in np.linspace(0.25, 1.0, 6):
            al_ = np.linspace(np.pi + 0.15, 2 * np.pi - 0.15, 50)
            P = Ce + (kr * D / 2 * np.cos(al_))[:, None] * dp + (kr * T_ * np.sin(al_) * 1.0 + 0.0)[:, None] * up
            emit(out, mask, "grain", 0.7, proj(P)[0], t + 0.03, min_len=1.0)
    mask.add_raster(full, X0, Y0)
    # the legs: log rounds lying across, under each end
    for e in (-0.36, 0.36):
        Cl = C + e * length * ax
        A = Cl - dp * 0.2 + up * 0.15
        B = Cl + dp * 0.2 + up * 0.15
        log_(out, light, mask, A + up * -0.02, B + up * -0.02, 0.13, t + 0.04, burn=(2, 3), seed=int(r.integers(1 << 30)))


# --- trunks ----------------------------------------------------------------------------------------------------
def trunk(out, light, mask, base, r0, t0, t1, seed=0, height=14.0, lean=(0.0, 0.0), pen=1.0, furrows=(46, 60)):
    """A pine's trunk from its foot up out of the sheet: the edges (rim-lit: the sky is behind it), furrows up the
    bark, short plates between them where the light is, a flare at the foot, and the fire's light up its near side."""
    rr = np.random.default_rng(seed)
    base = np.asarray(base, float)
    top = base + np.array([lean[0], height, lean[1]])
    P, N, (ax, u, v), S, AL, R = cylinder(base, top, r0, r0 * 0.55, n_s=420, n_a=120, wobble=0.04, seed=seed)
    # root flare
    flare = 1 + 0.45 * np.exp(-S * height / 0.35)
    P = base + (P - base) * 1.0
    P = P + ((flare - 1) * R)[..., None] * (np.cos(AL)[..., None] * u + np.sin(AL)[..., None] * v)
    S2, _ = proj(P)
    V = view_dir(P)
    ndv = np.sum(N * V, -1)
    vis = ndv > 0
    loc, x0, y0 = region(S2, vis)
    if loc is None:
        return
    sub = mask.m[max(0, y0):y0 + loc.shape[0], max(0, x0):x0 + loc.shape[1]]
    loc[max(0, -y0):max(0, -y0) + sub.shape[0], max(0, -x0):max(0, -x0) + sub.shape[1]] &= ~sub
    # the edges (not the contour across the top of the sheet: the drawing runs out there)
    cons = contour_of(loc, x0, y0)
    # the foot: the outline does not close under it (the trunk stands in the ground); roots go out instead
    al = np.linspace(0, 2 * np.pi, 90)
    foot = proj(base + 1.45 * r0 * (np.cos(al)[:, None] * u + np.sin(al)[:, None] * v))[0]
    y_mid = float(np.median(foot[:, 1]))
    for c in cons:
        p = resample(c, 1.0)
        keep = (p[:, 1] > 4) & (p[:, 1] < y_mid - 1.0)
        keep &= dash(len(p), rr, on=(30, 120), off=(1, 3))
        for a, b in runs(keep):
            q = p[a:b]
            tt = t0 + (t1 - t0) * float(np.clip(1 - q[:, 1].mean() / SH, 0, 1))
            emit(out, mask, "outline", 1.05 * pen, q, tt, pad=0.6)
    sc = float(px_per_m(base))
    for k in range(int(rr.integers(4, 7))):
        a0 = rr.uniform(-0.2, np.pi + 0.2) + np.pi  # the roots on the near side and the flanks
        d0 = np.cos(a0) * u + np.sin(a0) * v
        d0 = unit(np.array([d0[0], 0.0, d0[2]]))
        L = rr.uniform(0.25, 0.6)
        ss = np.linspace(0, 1, 30)
        P_r = base + np.outer(1.2 * r0 + ss * L, d0) + np.outer(0.12 * r0 * (1 - ss) ** 2, [0, 1.0, 0])
        Sr = proj(P_r)[0]
        emit(out, mask, "outline", 0.8 * pen, Sr, t0 + 0.01, pad=0.8)
        # its other edge, a little apart, closing to the tip
        P_r2 = P_r + np.outer((1 - ss) * 0.07 * r0 * 3, [0, 1.0, 0])
        emit(out, mask, "bark", 0.7 * pen, proj(P_r2)[0][:24], t0 + 0.012, pad=0.8)
    # rim light: the sky behind it lights its edges; the face to the eye is dusk
    rim = (1 - np.abs(ndv)) ** 1.6
    tone = np.clip(0.1 + 0.9 * rim + 0.25 * np.clip(N @ SKY, 0, 1), 0, 1)
    fl = fire_light(N, P) * np.clip(1.6 - (P[..., 1] - base[1]) / 1.6, 0, 1)
    fz = Noise(2, n=5, f0=1.0, seed=seed + 7)
    na = AL.shape[1]
    # furrows: lines up the bark at angles that wander
    nf = int(rr.integers(*furrows))
    for k in range(nf):
        a0 = (k + rr.uniform(-0.3, 0.3)) / nf * 2 * np.pi
        ss = np.linspace(0, 1, 900)
        aa = a0 + 0.08 * fz(ss * 30, a0 * 3) + 0.05 * fz(ss * 90, a0 * 7)
        Rk = (r0 + (r0 * 0.55 - r0) * ss) * (1 + 0.45 * np.exp(-ss * height / 0.35))
        Pk = base + ss[:, None] * (top - base) + Rk[:, None] * (np.cos(aa)[:, None] * u + np.sin(aa)[:, None] * v)
        Nk = unit(np.cos(aa)[:, None] * u + np.sin(aa)[:, None] * v)
        vk = np.sum(Nk * view_dir(Pk), -1)
        Sk = proj(Pk)[0]
        tk = np.clip(0.3 + 0.7 * (1 - np.abs(vk)) ** 1.4 + 0.25 * np.clip(Nk @ SKY, 0, 1), 0, 1)
        thr = ((k * 0.618) % 1) * 0.8 + 0.05
        keep = (vk > 0.03) & (tk > thr) & (Sk[:, 1] > 2)
        keep &= dash(len(Sk), rr, on=(10, 46), off=(2, 7), step=max(0.3, float(np.hypot(*np.diff(Sk, axis=0).T).mean())))
        for a, b in runs(keep):
            q = Sk[a:b]
            tt = t0 + (t1 - t0) * float(np.clip(1 - q[:, 1].mean() / SH, 0, 1))
            emit(out, mask, "bark", (0.75 + 0.35 * float(tk[a:b].mean())) * pen, q, tt)
        # the fire up the near side, in short marks beside the furrow
        fk = fire_light(Nk, Pk) * np.clip(1.8 - (Pk[:, 1] - base[1]) / 1.6, 0, 1)
        kf = (vk > 0.05) & (fk > 0.02 + 0.05 * ((k * 0.414) % 1)) & dash(len(Sk), rr, on=(3, 9), off=(3, 9))
        for a, b in runs(kf):
            q = Sk[a:b] + np.array([1.4, 0])
            tt = t0 + (t1 - t0) * float(np.clip(1 - q[:, 1].mean() / SH, 0, 1))
            band = 1 if fk[a:b].mean() > 0.08 else 2
            emit(light, mask, "light", 1.0, q, tt, band=band)
    # plates: short level marks across the bark between the furrows, where the light is
    for i in range(0, P.shape[0], 1):
        row = S2[i]
        trow = tone[i]
        k = vis[i] & (trow > 0.32 + 0.6 * rr.random(len(trow))) & (row[:, 1] > 2)
        for a, b in runs(k):
            if b - a >= 2 and rr.random() < 0.55:
                q = row[a:min(b, a + int(rr.integers(2, 6)))]
                tt = t0 + (t1 - t0) * float(np.clip(1 - q[:, 1].mean() / SH, 0, 1))
                emit(out, mask, "bark", 0.7 * pen, q, tt, min_len=1.0)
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
    # only the span between the trunks it is tied to: the run of open wire round its middle
    open_ = ~mask.covered(S, 0.6)
    mid = len(S) // 2
    lo, hi = mid, mid
    while lo > 0 and open_[lo - 1]:
        lo -= 1
    while hi < len(S) - 1 and open_[hi + 1]:
        hi += 1
    s_lo, s_hi = s[lo], s[hi]
    emit(out, None, "wire", 1.0, S[lo:hi + 1], t0, fade=False)
    bulbs = []
    for k in range(n_bulbs):
        sk = (k + 0.5 + rr.uniform(-0.12, 0.12)) / n_bulbs
        Pw = A + sk * (B - A) - 4 * sag * sk * (1 - sk) * np.array([0, 1.0, 0])
        Pb = Pw - np.array([0, 0.045, 0])
        Sw, Sb = proj(Pw)[0], proj(Pb)[0]
        if not (s_lo + 0.01 < sk < s_hi - 0.01) or mask.covered(np.array([Sb]), 1.5)[0]:
            continue
        sc = float(px_per_m(Pb))
        tt = t0 + (t1 - t0) * sk
        emit(out, None, "wire", 0.8, [Sw, Sb], tt, min_len=0.5, fade=False)
        rad = max(1.3, 0.016 * sc)
        al = np.linspace(0, 2 * np.pi, 16)
        ring_ = Sb + rad * np.stack([np.cos(al), np.sin(al)], -1)
        out.append(Stroke("bulb", 1.0, ring_, tt + 0.002))
        for j in range(int(rr.integers(5, 8))):
            a = rr.uniform(0, 2 * np.pi)
            r0, r1 = rad + 1.6, rad + rr.uniform(3.2, 6.0)
            out.append(Stroke("bulb", 0.7, [Sb + r0 * np.array([math.cos(a), math.sin(a)]), Sb + r1 * np.array([math.cos(a), math.sin(a)])], tt + 0.004))
        bulbs.append([round(float(Sb[0]), 2), round(float(Sb[1]), 2), round(rad, 2)])
    return bulbs


# --- the ground ------------------------------------------------------------------------------------------------
def ground(out, mask, T, fire_xy):
    """The ground: the pale dust as stipple (closest near the ring, thinning to nothing at the sheet's edges and
    in the shade under things), pebbles, and tufts of grass where the meadow comes in, each a fan of short marks."""
    r = np.random.default_rng(SEED + 30)
    t0, t1 = T
    hz = proj(np.array([0, 0, 40.0]))[0][1]
    cell = 3.0
    xs = np.arange(0, SW, cell)
    ys = np.arange(max(0, hz), SH, cell)
    X, Y = np.meshgrid(xs, ys)
    X = (X + r.uniform(0, cell, X.shape)).ravel()
    Y = (Y + r.uniform(0, cell, Y.shape)).ravel()
    W, _ = unproject_ground(X, Y)
    dist = np.hypot(W[:, 0], W[:, 2])
    dn = Noise(2, n=5, f0=0.7, seed=SEED + 31)
    # the trodden dust round the ring is palest; it darkens out to the trees and the meadow
    pale = np.clip(1.15 - 0.2 * np.maximum(dist - RO, 0), 0.0, 1.0) * (0.75 + 0.25 * dn(W[:, 0], W[:, 2]))
    # shade close under the wall (the sky is cut off there)
    pale *= np.clip((dist - RO) / 0.35, 0.25, 1.0)
    # perspective: far ground is drawn finer, so fewer dots a px
    sc = FOCAL / np.maximum(1e-3, (W - EYE) @ FWD)
    p = pale * 0.5 * np.clip(sc / 180.0, 0.35, 1.0)
    p *= edge_fade(np.stack([X, Y], -1)) ** 0.7
    keep = r.random(len(X)) < p
    X, Y, dist = X[keep], Y[keep], dist[keep]
    order = np.argsort(dist + r.uniform(0, 0.6, len(dist)))
    pts = np.stack([X, Y], -1)
    cov = mask.covered(pts, 1.2)
    nmax = max(1, len(order))
    for rank, i in enumerate(order):
        if cov[i]:
            continue
        x, y = X[i], Y[i]
        tt = t0 + (t1 - t0) * rank / nmax
        out.append(Stroke("stipple", r.uniform(0.75, 1.1), [[x, y], [x + 0.3, y + 0.12]], tt))
    # pebbles
    for _ in range(140):
        rad = r.uniform(RO + 0.2, 4.5)
        a = r.uniform(0, 2 * np.pi)
        C = np.array([rad * math.cos(a), 0.0, rad * math.sin(a)])
        Sx = proj(C)[0]
        if not (0 < Sx[0] < SW and hz < Sx[1] < SH) or mask.covered(np.array([Sx]), 3)[0]:
            continue
        sz = r.uniform(0.012, 0.04)
        al = np.linspace(0, 2 * np.pi, 22)
        rr_ = 1 + 0.15 * np.sin(al * 2 + r.uniform(0, 6))
        P = C + np.stack([np.cos(al) * sz * rr_, 0.012 * (1 + np.sin(al)) * 0.0, np.sin(al) * sz * 0.8 * rr_], -1)
        S = proj(P)[0]
        S[:, 1] -= sz * px_per_m(C) * 0.25 * np.clip(np.sin(al), 0, 1)
        tt = t0 + (t1 - t0) * min(1.0, (rad - RO) / 3.5)
        k = np.sin(al) > -0.1 + 0.3 * r.random()
        for a_, b_ in runs(k):
            emit(out, mask, "outline", 0.7, S[a_:b_], tt, min_len=1.2, pad=0.8)
    # tufts where the meadow comes in: behind the benches and at the sides, larger as they come nearer
    tufts = 0
    for _ in range(520):
        x = r.uniform(-7, 7)
        z = r.uniform(-1.5, 9)
        d = math.hypot(x, z)
        meadow = np.clip((d - 3.0) / 1.5, 0, 1) * np.clip((abs(x) - 2.0) / 1.0, 0, 1)
        if r.random() > meadow * 0.5:
            continue
        C = np.array([x, 0.0, z])
        Sx, zc = proj(C)
        if not (10 < Sx[0] < SW - 10 and hz < Sx[1] < SH - 4) or mask.covered(np.array([Sx]), 2.0)[0]:
            continue
        if r.random() > edge_fade(np.array([Sx]))[0] ** 0.6:
            continue
        sc = FOCAL / zc
        h = r.uniform(0.07, 0.2) * sc
        nb = int(r.integers(12, 26))
        tt = t0 + (t1 - t0) * float(np.clip((d - RO) / 6.5, 0, 1))
        for j in range(nb):
            ang = -np.pi / 2 + r.normal(0, 0.42)
            L = h * r.uniform(0.25, 1.0) * (1 - 0.4 * abs(ang + np.pi / 2))
            bend = r.uniform(-0.25, 0.25) + 0.35 * (ang + np.pi / 2)
            ss = np.linspace(0, 1, 8)
            bx = Sx[0] + r.uniform(-0.25, 0.25) * h * 0.3
            pts = np.stack([bx + np.cos(ang + bend * ss) * L * ss, Sx[1] + np.sin(ang + bend * ss) * L * ss], -1)
            emit(out, mask, "tuft", r.uniform(0.6, 0.85), pts, tt, min_len=1.0, pad=0.8)
        tufts += 1
    log(f"ground: {int(keep.sum())} dots, {tufts} tufts")


# --- the far trees ---------------------------------------------------------------------------------------------
def far_trees(out, mask, t0, t1):
    """Trunks farther back, where the trees stand close: their edges and a few furrows, finer with distance."""
    r = np.random.default_rng(SEED + 40)
    spots = [(-5.2, 7.8), (-3.6, 11.5), (5.0, 9.0), (6.6, 12.0)]
    for i, (x, z) in enumerate(spots):
        trunk(out, [], mask, (x + r.uniform(-0.3, 0.3), 0.0, z), r.uniform(0.16, 0.24), t0 + 0.02 * i, t1, seed=int(r.integers(1 << 30)), height=16, pen=0.7, furrows=(30, 38))


# --- the order of the strokes ----------------------------------------------------------------------------------
def build():
    sheet = []
    light = []
    mask = Mask()
    # phases (shares of the drawing's time)
    T_RING = (0.0, 0.30)
    # the near half of the ring: its outer face and the rim's front stones
    iron(sheet, light, mask, 0.33, "out")
    far_items, cut_cap, when = ring(sheet, light, mask, T_RING)
    # the near wall's top edge: the page clips the flames there (they stand behind it)
    front = []
    fy = int(proj(FIRE_AT)[0][1] * MASK_K) - 140
    for x in range(int((CX - 220) * MASK_K), int((CX + 220) * MASK_K), 4):
        col = np.flatnonzero(mask.m[max(0, fy):, x] > 0)
        front.append([round(x / MASK_K, 1), round((col[0] + max(0, fy)) / MASK_K, 1) if len(col) else SH])
    log(f"ring front: {len(sheet)} strokes")
    # the iron over the rim (in front of the logs)
    brand = iron(sheet, light, mask, 0.34, "in")
    # the logs (nearest first), the bed under them
    logs = [
        # (A, B, radius, burnt span, t)
        ((-0.58, 0.2, -0.22), (0.36, 0.3, 0.1), 0.085, (0.25, 0.85)),
        ((0.58, 0.16, -0.1), (-0.2, 0.36, 0.3), 0.09, (0.3, 0.95)),
        ((-0.3, 0.13, 0.48), (0.5, 0.15, -0.38), 0.08, (0.15, 0.85)),
        ((-0.62, 0.11, 0.18), (0.02, 0.14, 0.58), 0.07, (0.4, 1.1)),
        ((0.05, 0.1, -0.6), (0.62, 0.12, 0.28), 0.065, (0.0, 0.7)),
    ]
    logs.sort(key=lambda L: proj(np.array([(a + b) / 2 for a, b in zip(L[0], L[1])]))[1])
    for i, (A, B, r_, burn) in enumerate(logs):
        log_(sheet, light, mask, A, B, r_, 0.30 + 0.025 * i, burn=burn, seed=SEED + 50 + i)
    coals = bed(sheet, light, mask, 0.27)
    far_ring(sheet, light, mask, far_items, cut_cap, when, (0.22, 0.36))
    log(f"ring all: {len(sheet)} strokes, {len(light)} firelight")
    # the benches round the ring, behind it
    bench(sheet, light, mask, (-2.05, 0.0, 1.55), math.radians(-38), 2.3, 0.42, seed=SEED + 60)
    bench(sheet, light, mask, (1.9, 0.0, 2.05), math.radians(36), 2.2, 0.47, seed=SEED + 61)
    # the trunks
    trunk(sheet, light, mask, (-2.95, 0.0, -0.2), 0.31, 0.46, 0.76, seed=SEED + 70, lean=(0.25, 0.1))
    trunk(sheet, light, mask, (2.85, 0.0, 0.55), 0.27, 0.5, 0.78, seed=SEED + 71, lean=(-0.2, 0.0))
    trunk(sheet, light, mask, (-4.1, 0.0, 3.6), 0.24, 0.52, 0.8, seed=SEED + 72)
    trunk(sheet, light, mask, (3.9, 0.0, 4.9), 0.22, 0.54, 0.8, seed=SEED + 73, lean=(0.15, 0.0))
    # the lights, before the far trees (the wire hangs in front of them)
    # tied round the trunks: the wire's ends are at the trunks' middles, where the trunk hides them
    hA = np.array([-2.95 + 0.25 * 2.05 / 14, 2.05, -0.2 + 0.1 * 2.05 / 14])
    hB = np.array([2.85 - 0.2 * 1.95 / 14, 1.95, 0.55])
    bulbs = lights(sheet, mask, hA, hB, 0.4, 0.7, 0.84, 17, seed=SEED + 80)
    far_trees(sheet, mask, 0.6, 0.84)
    fire_xy = proj(FIRE_AT)[0]
    ground(sheet, mask, (0.5, 1.0), fire_xy)
    log(f"all: {len(sheet)} sheet strokes, {len(light)} firelight strokes")
    # where the flames root: along the logs' tops nearest the middle, and the bed's hot middle
    bases = []
    rr = np.random.default_rng(SEED + 90)
    for A, B, r_, burn in logs:
        A, B = np.array(A), np.array(B)
        for s in np.linspace(max(0.1, burn[0]), min(0.9, burn[1]), 5):
            P = A + s * (B - A) + np.array([0, r_ * 0.9, 0])
            heat = max(0.0, 1 - np.hypot(P[0], P[2]) / 0.6)
            if heat < 0.15:
                continue
            S, z = proj(P)
            if mask.covered(np.array([S]), 0)[0] and False:
                continue
            bases.append([round(float(S[0]), 2), round(float(S[1]), 2), round(float(heat), 3), round(float(FOCAL / z), 1)])
    bases.sort(key=lambda b: b[0])
    # the bed's ellipse and the place a click stokes
    th = np.linspace(0, 2 * np.pi, 48)
    inner = proj(np.stack([RI * np.cos(th), np.full_like(th, HW), RI * np.sin(th)], -1))[0]
    hit = np.vstack([proj(np.stack([RO * np.cos(th), np.full_like(th, 0.0), RO * np.sin(th)], -1))[0]])
    return sheet, light, {
        "bases": bases,
        "coals": [[round(c[0], 2), round(c[1], 2), round(c[2], 3)] for c in coals],
        "rim": inner.round(2).tolist(),
        "fire_xy": [round(float(fire_xy[0]), 2), round(float(fire_xy[1]), 2)],
        "px_per_m": round(float(px_per_m(FIRE_AT)), 2),
        "bulbs": bulbs,
        "brand": brand,
        "front": front,
    }


# --- writing ---------------------------------------------------------------------------------------------------
WQ = (0.4, 0.06)  # stored weight: WQ[0] + WQ[1] * byte


def pack(strokes):
    """fire-pen.bin: each stroke as u8 kind, u8 weight, u8 band, u8 points, u16 t (0..65535), u16 x, u16 y (UNIT to
    a px), then (points - 1) int8 pairs of deltas in the same units. Long strokes are split into pieces of at most
    255 points; a delta over 127 units puts a point between."""
    out = bytearray()
    n = 0
    pts_total = 0
    for s in strokes:
        q = np.round(s.pts * UNIT).astype(np.int64)
        # insert points where a step is too long for an int8
        qq = [q[0]]
        for p in q[1:]:
            d = p - qq[-1]
            m = int(np.ceil(np.abs(d).max() / 127)) if np.abs(d).max() > 127 else 1
            for k in range(1, m + 1):
                qq.append(qq[-1] + (np.round(d * k / m).astype(np.int64) - np.round(d * (k - 1) / m).astype(np.int64)))
        q = np.array(qq)
        # drop repeats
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


def preview(sheet, light, meta, path, scale=2):
    """A still of the finished drawing on a dusk ground, with the firelight at its middle strength (for looking)."""
    from PIL import Image, ImageDraw

    ss = 3
    W_, H_ = SW * scale * ss, SH * scale * ss
    top = np.array([86, 96, 118])
    bot = np.array([30, 24, 20])
    g = np.linspace(0, 1, H_)[:, None]
    bg = (top[None, :] * (1 - g) + bot[None, :] * g).astype(np.uint8)
    im = Image.fromarray(np.repeat(bg[:, None, :], W_, 1))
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
        col = tuple(int(bone_c * 0) + int(fc * a) for bone_c, fc in zip(bone, fire))
        w = max(1, int(round(PENS["light"] * s.w * k)))
        d.line([tuple(p) for p in (s.pts * k)], fill=col, width=w, joint="curve")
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
        "_readme": "The fire at the ranch (Wyoming room, study): strokes for site/src/pages/lab/_wyoming-fire.ts. "
                   "Written by pipeline/wyoming_fire.py (how the scene is made is told there); do not edit by hand. "
                   "Drawn from Jack's photographs of the branding, 10 August 2025, about 7:31 p.m. "
                   "(DSC_8480, 8483, 8487, 8490); no record of the place is measured here.",
        "sheet": {"w": SW, "h": SH, "unit": UNIT, "ref_col": REF_COL},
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
