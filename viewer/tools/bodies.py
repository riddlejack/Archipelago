#!/usr/bin/env python3
"""Bake public/people/bodies.bin: the figure under the clothes, and how cloth lies on it.

  python viewer/tools/bodies.py MPFB [PACK FOLDS]
    MPFB   the MPFB add-on for Blender (static.makehumancommunity.org/mpfb.html), for its data/: the MakeHuman base mesh, its targets and its rig
    PACK   the MakeHuman system assets (makehuman_system_assets.zip), unpacked: how jeans, a T-shirt and a shirt crease
    FOLDS  what folds.py made: cloth that was hung on this figure in Blender
  Without the last two the figure alone is written, which is what folds.py needs to begin with.

All of it is CC0, which each file says of itself.

What is in it: gzip of a JSON header, its length first (uint32), then the parts it lists by offset. A body is three tables of how far
its skin is from an axis: the trunk by angle and height, a leg by angle and height, an arm by angle and how far down it. They
are kept for a man, a woman and a child, each as slight and as heavy as the crowd gets, one half only. The trunk below the
crotch is what a cloth round both legs would touch. `folds` are pictures of how cloth of a kind lies, unrolled: round the body
or the limb from the middle of the back, down from its top; red and green the slope across and up, blue how deep it lies.
`swell` is the same cloth's large folds, for the shape itself. Coordinates are the viewer's bind pose (viewer/src/person-rig.ts).
"""
import gzip
import json
import struct
import sys
from functools import lru_cache
from io import BytesIO
from pathlib import Path

import numpy as np
from PIL import Image
from scipy import ndimage
from scipy.spatial import ConvexHull

DATA = Path(sys.argv[1]) / "data"
OUT = Path(__file__).resolve().parent.parent / "public" / "people" / "bodies.bin"
smooth = lambda a, b, x: (lambda t: t * t * (3 - 2 * t))(np.clip((np.asarray(x, float) - a) / (b - a), 0, 1))
lerp = lambda a, b, t: a + (b - a) * t

V, VT, F, FT, FG, _g = [], [], [], [], [], ""
for line in open(DATA / "3dobjs/base.obj"):
    s = line.split()
    if not s:
        continue
    if s[0] == "v":
        V.append([float(q) for q in s[1:4]])
    elif s[0] == "vt":
        VT.append([float(q) for q in s[1:3]])
    elif s[0] == "g":
        _g = s[1]
    elif s[0] == "f":
        q = [[int(k) - 1 for k in p.split("/")[:2]] for p in s[1:]]
        F.append([a for a, _ in q]), FT.append([b for _, b in q]), FG.append(_g)
V, VT = np.array(V), np.array(VT)
SKIN = np.array([f for f, g in zip(F, FG) if g == "body"])
TRI = np.concatenate([SKIN[:, [0, 1, 2]], SKIN[:, [0, 2, 3]]])
group = lambda n: np.array(sorted({v for f, g in zip(F, FG) if g == n for v in f}))
JOINT = {n: group(f"joint-{n}") for n in ("l-shoulder", "l-elbow", "l-hand", "l-upper-leg", "l-knee", "l-ankle", "neck", "head", "l-clavicle")}


@lru_cache(None)
def target(n):
    d = np.zeros_like(V)
    for line in gzip.open(DATA / "targets" / (n + ".target.gz"), "rt"):
        s = line.split()
        if len(s) > 3 and s[0][0] != "#":
            d[int(s[0])] = [float(q) for q in s[1:4]]
    return d


BIND = json.load(open(DATA / "rigs/standard/weights.default.json"))["weights"]


def pull(*names):
    w = np.zeros(len(V))
    for n in names:
        for v, k in BIND.get(n, []):
            w[v] += k
    return w


side = lambda s: dict(
    sh=pull(f"shoulder01.{s}"), upper=pull(f"upperarm01.{s}", f"upperarm02.{s}"), fore=pull(f"lowerarm01.{s}", f"lowerarm02.{s}"),
    hand=pull(f"wrist.{s}", *[f"metacarpal{k}.{s}" for k in range(1, 5)], *[f"finger{k}-{i}.{s}" for k in range(1, 6) for i in range(1, 4)]),
    thigh=pull(f"upperleg01.{s}", f"upperleg02.{s}"), shin=pull(f"lowerleg01.{s}", f"lowerleg02.{s}"),
    foot=pull(f"foot.{s}", *[f"toe{k}-{i}.{s}" for k in range(1, 6) for i in range(1, 4)]))
W = side("L")
_all = pull(*BIND)
W = {k: v / np.maximum(_all, 1e-9) for k, v in W.items()}
MIRROR = np.arange(len(V))
for line in open(DATA / "mesh_metadata/hm08.mirror"):
    s = line.split()
    if len(s) > 1:
        MIRROR[int(s[0])] = int(s[1])

ARM_OUT, UPPER, FORE, HIP_X = 0.14, 0.3, 0.255, 0.09
SHOULDER = {"m": (0.182, 1.402, -0.015), "f": (0.163, 1.400, -0.015), "c": (0.163, 1.400, -0.015)}


def rodrigues(rv, w):
    """a turn, a share of it for each point"""
    a = np.linalg.norm(rv)
    if a < 1e-9:
        return np.broadcast_to(np.eye(3), (len(w), 3, 3))
    x, y, z = rv / a
    K = np.array([[0, -z, y], [z, 0, -x], [-y, x, 0]])
    t = (w * a)[:, None, None]
    return np.eye(3) + np.sin(t) * K + (1 - np.cos(t)) * (K @ K)


def between(a, b):
    a, b = a / np.linalg.norm(a), b / np.linalg.norm(b)
    c = np.cross(a, b)
    n = np.linalg.norm(c)
    return c / max(n, 1e-9) * np.arctan2(n, a @ b)


def shape(frame, heavy, old=0.0):
    """A body of the base mesh, decimetres, as it comes."""
    P = V.copy()
    lo, hi = max(0, (0.2 - heavy) / 0.4), max(0, (heavy - 0.2) / 0.8)
    builds = {"minweight": lo, "averageweight": 1 - lo - hi, "maxweight": hi}
    def add(sex, age, k, muscle):
        nonlocal P
        for r in ("african", "asian", "caucasian"):
            P = P + target(f"macrodetails/{r}-{sex}-{age}") * k / 3
        for b, q in builds.items():
            for m, u in muscle.items():
                if q and u:
                    P = P + target(f"macrodetails/universal-{sex}-{age}-{m}-{b}") * k * q * u
    if frame == "c":
        for sex in ("male", "female"):
            add(sex, "child", 0.5, {"averagemuscle": 1})
    else:
        sex = "male" if frame == "m" else "female"
        mus = {"averagemuscle": 0.68, "maxmuscle": 0.32} if frame == "m" else {"averagemuscle": 0.85, "maxmuscle": 0.15}
        add(sex, "young", 1 - old, mus)
        if old:
            add(sex, "old", old, {"averagemuscle": 1})
    big = max(0, heavy - 0.2)
    if frame != "c":
        P = P + big * ((0.42 if frame == "m" else 0.22) * target("stomach/stomach-pregnant-incr") + 0.5 * target("stomach/stomach-tone-decr") + 0.35 * target("buttocks/buttocks-volume-incr"))
        far = {m: target(f"macrodetails/universal-{sex}-young-{m}-maxweight") - target(f"macrodetails/universal-{sex}-young-{m}-averageweight") for m in ("averagemuscle",)}
        P = P + big * 0.9 * far["averagemuscle"]
        if frame == "f":
            P = P + big * 0.55 * target("breast/female-young-averagemuscle-maxweight-maxcup-minfirmness") + 0.25 * target("breast/female-young-averagemuscle-averageweight-averagecup-minfirmness")
    else:
        P = P + big * (0.3 * target("stomach/stomach-pregnant-incr") + 0.6 * (target("macrodetails/universal-male-child-averagemuscle-maxweight") - target("macrodetails/universal-male-child-averagemuscle-averageweight")))
    return P


def posed(P, frame):
    """The same in the viewer's pose: metres, 1.75 m tall, arms hanging a little out. Left half right; the right is its mirror."""
    J = {k: P[v].mean(0) for k, v in JOINT.items()}
    S, E, H, U, K, A = (J[k] for k in ("l-shoulder", "l-elbow", "l-hand", "l-upper-leg", "l-knee", "l-ankle"))
    left = V[:, 0] >= -1e-6
    X = P.copy()
    # ---- the arm, straight and down
    down = np.array([np.sin(ARM_OUT), -np.cos(ARM_OUT), 0])
    wf, wa = W["fore"] + W["hand"], W["upper"] + W["fore"] + W["hand"]
    X = np.einsum("nij,nj->ni", rodrigues(between(H - E, E - S), wf), X - E) + E
    ws = np.clip(wa + 0.45 * W["sh"], 0, 1)
    X = np.einsum("nij,nj->ni", rodrigues(between(E - S, down), ws), X - S) + S
    # ---- legs, upright
    wl = W["shin"] + W["foot"]
    X = np.einsum("nij,nj->ni", rodrigues(between(A - K, K - U), wl), X - K) + K
    X = np.einsum("nij,nj->ni", rodrigues(between(K - U, np.array([0, -1.0, 0])), np.clip(W["thigh"] + wl, 0, 1)), X - U) + U
    # ---- to size
    sx, sy, sz = SHOULDER[frame]
    k = (sy - 0.92) / (S[1] - U[1])
    on = np.unique(SKIN)
    wide = 1.75 / np.ptp(P[on][:, 1])
    LU, LA, TH, SH = np.linalg.norm(E - S), np.linalg.norm(H - E), np.linalg.norm(K - U), np.linalg.norm(A - K)
    y = np.interp(X[:, 1], [U[1] - TH - SH, U[1] - TH, U[1], S[1], S[1] + 9], [0.08, 0.50, 0.92, sy, sy + 9 * wide])
    low = X[:, 1] < U[1] - TH - SH
    y[low] = 0.08 + (X[low, 1] - (U[1] - TH - SH)) * k
    kx = np.interp(X[:, 1], [U[1], S[1]], [HIP_X / U[0], sx / S[0]])
    # the legs and the arms keep their own thickness and only their middles move
    q = np.zeros_like(X)
    mid = np.clip(W["thigh"] + wl, 0, 1) * smooth(U[1] + 0.2, U[1] - 1.2, X[:, 1])
    body_x = X[:, 0] * lerp(kx, wide, 0.35)
    q[:, 0] = body_x * (1 - mid) + (HIP_X + (X[:, 0] - U[0]) * wide) * mid
    q[:, 1] = y
    zs = np.interp(X[:, 1], [U[1], S[1]], [-U[2] * wide, sz - S[2] * wide])
    q[:, 2] = X[:, 2] * wide + zs
    # an arm: along itself to the two lengths, across at the scale of the rest
    d = (X - S) @ down
    out = np.array([np.cos(ARM_OUT), np.sin(ARM_OUT), 0])
    u, w = (X - S) @ out, X[:, 2] - S[2]
    d2 = np.interp(d, [-1, 0, LU, LU + LA, LU + LA + 3], [-k, 0, UPPER, UPPER + FORE, UPPER + FORE + 3 * k])
    a = np.stack([sx + down[0] * d2 + out[0] * u * wide, sy + down[1] * d2 + out[1] * u * wide, sz + w * wide], 1)
    t = np.clip(wa + 0.45 * W["sh"], 0, 1)[:, None]
    q = q * (1 - t) + a * t
    q[~left] = q[MIRROR[~left]] * [-1, 1, 1]
    return q, wide



# ------------------------------------------------------------------------------------------------ as tables

ROWS = np.concatenate([np.arange(1.54, 1.2499, -0.01), np.arange(1.23, 0.70, -0.02), np.arange(0.68, 0.039, -0.04)]).round(3)
TA = np.linspace(0, np.pi, 25)                        # half way round, from ahead to behind
LR = np.concatenate([np.arange(0.84, 0.41, -0.02), np.arange(0.40, 0.039, -0.03)]).round(3)
LA = np.arange(28) / 28 * 2 * np.pi                    # 0 ahead, a quarter out from the body
AD = np.concatenate([np.arange(-0.06, 0.12, 0.012), np.arange(0.125, 0.56, 0.024), [0.557]]).round(3)
AA = np.arange(20) / 20 * 2 * np.pi                    # 0 ahead, a quarter out
leg_x = lambda y: HIP_X * smooth(0.832, 0.70, y)


def exits(o, d, P, T, last=False, back=False):
    """How far along each ray the skin is: the first way out, or the last."""
    A, E1, E2 = P[T[:, 0]], P[T[:, 1]] - P[T[:, 0]], P[T[:, 2]] - P[T[:, 0]]
    out, tri, bar = np.full(len(o), np.nan), np.full(len(o), -1), np.zeros((len(o), 2))
    for i in range(0, len(o), 64):
        O, D = o[i:i + 64], d[i:i + 64]
        h = np.cross(D[:, None], E2[None])
        det = np.einsum("tk,rtk->rt", E1, h)
        s = O[:, None] - A[None]
        with np.errstate(divide="ignore", invalid="ignore"):
            f = 1 / det
            u = f * np.einsum("rtk,rtk->rt", s, h)
            q = np.cross(s, np.broadcast_to(E1, s.shape))
            v = f * np.einsum("rk,rtk->rt", D, q)
            t = f * np.einsum("tk,rtk->rt", E2, q)
        ok = (u >= -1e-6) & (v >= -1e-6) & (u + v <= 1 + 1e-6) & (t > 1e-6) & np.isfinite(t)
        t = np.where(ok, t, -1 if last else 9)
        j = t.argmax(1) if last else t.argmin(1)
        r = t[np.arange(len(j)), j]
        good = (r > 0) & (r < 9)
        out[i:i + 64] = np.where(good, r, np.nan)
        tri[i:i + 64] = j
        bar[i:i + 64] = np.stack([u[np.arange(len(j)), j], v[np.arange(len(j)), j]], 1)
    return out, tri, bar


def softly(R, up, round_, mode):
    """Without the steps a ray makes where it changes from one thing to another."""
    return ndimage.gaussian_filter1d(ndimage.gaussian_filter1d(R, up, axis=0, mode="nearest"), round_, axis=1, mode="mirror" if mode == "nearest" else mode)


def filled(R):
    """Gaps closed from what lies beside them."""
    bad = ~np.isfinite(R)
    if bad.any():
        i = ndimage.distance_transform_edt(bad, return_distances=False, return_indices=True)
        R = R[tuple(i)]
    return R


def body(frame, heavy):
    P, _ = posed(shape(frame, heavy), frame)
    sx, sy, sz = SHOULDER[frame]
    arm = np.clip(sum(np.where(V[:, 0] > 0, W[k], W[k][MIRROR]) for k in ("upper", "fore", "hand")), 0, 1)
    share = np.clip(arm + 0.45 * np.where(V[:, 0] > 0, W["sh"], W["sh"][MIRROR]), 0, 1)
    down = np.array([np.sin(ARM_OUT), -np.cos(ARM_OUT), 0])
    d = (P * [1, 1, 1] - [sx, sy, sz]) @ down
    noarm = ~((arm[TRI] > 0.5).any(1) & (np.abs(P[TRI][:, :, 0]).min(1) > 0.10) & (((np.abs(P[TRI][:, :, 0]) - sx) * down[0] + (P[TRI][:, :, 1] - sy) * down[1]).min(1) > 0.12))
    T = TRI[noarm]
    # ---- the trunk, its legs as one from the crotch down
    a, y = np.meshgrid(TA, ROWS)
    o = np.stack([0 * a, y, np.where(y > 1.44, -0.03 * smooth(1.44, 1.52, y), 0)], -1).reshape(-1, 3)
    dirs = np.stack([np.sin(a), 0 * a, np.cos(a)], -1).reshape(-1, 3)
    R, tri, bar = exits(o, dirs, P, T)
    hit = np.where(np.isfinite(R), R, 0)[:, None] * dirs + o
    hit = hit.reshape(a.shape + (3,))
    wt = share[T[tri]]
    w = (wt[:, 0] * (1 - bar.sum(1)) + wt[:, 1] * bar[:, 0] + wt[:, 2] * bar[:, 1]).reshape(a.shape)
    R = np.hypot(hit[..., 0], hit[..., 2])
    # by the crotch the first way out may be between the legs
    far = exits(o, dirs, P, T, last=True)[0].reshape(a.shape)
    R = np.where((ROWS < 0.93)[:, None], far, R)
    # from the axis itself, whatever the ray began at
    ang = np.arctan2(hit[..., 0], hit[..., 2])
    for i, yy in enumerate(ROWS):
        if yy > 1.44:
            R[i] = np.interp(TA, ang[i], R[i])
            w[i] = np.interp(TA, ang[i], w[i])
    # no further than where the sleeve is sewn on
    under = float(np.nanmin(np.where((ROWS > 1.22) & (ROWS < 1.30), R[:, 12], 9)))
    reach = lerp(min(under + 0.004, sx), sx + 0.016, smooth(1.29, 1.42, ROWS))
    with np.errstate(divide="ignore"):
        R = np.minimum(R, reach[:, None] / np.maximum(np.sin(TA)[None], 1e-6))
    for i, yy in enumerate(ROWS):
        if yy < 0.86:
            # what a cloth round both legs would touch
            pts = slice_at(P, TRI[(arm[TRI] < 0.5).all(1)], max(yy, 0.075))
            pts = np.concatenate([pts, pts * [-1, 1]])
            H = hull_r(pts)
            k = smooth(0.86, 0.80, yy)
            R[i] = lerp(np.where(np.isfinite(R[i]), R[i], H), H, k)
    R = softly(filled(R), 0.8, 0.7, "nearest")
    # ---- a leg
    a, y = np.meshgrid(LA, LR)
    ox = leg_x(y)
    o = np.stack([ox + 1e-4, y, 0 * y + 0.0], -1).reshape(-1, 3)
    dirs = np.stack([np.sin(a), 0 * a, np.cos(a)], -1).reshape(-1, 3)
    Tl = TRI[(P[TRI][:, :, 1].min(1) < 0.95) & (arm[TRI] < 0.5).all(1)]
    G, far = (exits(o, dirs, P, Tl, last=q)[0].reshape(a.shape) for q in (False, True))
    G = np.where((y > 0.70) | ((y > 0.60) & (np.sin(a) > -1e-6)), far, G)
    with np.errstate(divide="ignore"):
        wall = np.where(np.sin(a) < -1e-6, ox / np.maximum(-np.sin(a), 1e-6), np.nan)
    G = softly(filled(np.fmin(np.where(G > 1, np.nan, G), wall)), 0.6, 0.6, "wrap")
    # which begins as half the hips
    up = np.stack([np.interp(LR, ROWS[::-1], R[::-1, k]) for k in range(len(TA))], 1)
    half = np.stack([np.interp(np.minimum(LA, 2 * np.pi - LA), TA, r) for r in up])
    G = np.where(np.sin(a) > -1e-6, lerp(G, half - ox * np.sin(a), smooth(0.74, 0.825, y)), G)
    # ---- an arm
    a, dd = np.meshgrid(AA, AD)
    out = np.array([np.cos(ARM_OUT), np.sin(ARM_OUT), 0])
    c = np.array([sx, sy, sz]) + dd[..., None] * down
    dirs = np.sin(a)[..., None] * out + np.cos(a)[..., None] * np.array([0, 0, 1.0])
    Ta = TRI[(P[TRI][:, :, 0].min(1) > 0.02) & (P[TRI][:, :, 1].min(1) > 0.5) & ~((arm[TRI] < 0.02).all(1) & (P[TRI][:, :, 1].max(1) < 1.0))]
    B, tri, bar = exits(c.reshape(-1, 3), dirs.reshape(-1, 3), P, Ta)
    B = B.reshape(a.shape)
    wt = share[Ta[tri]]
    wB = (wt[:, 0] * (1 - bar.sum(1)) + wt[:, 1] * bar[:, 0] + wt[:, 2] * bar[:, 1]).reshape(a.shape)
    # the side towards the body is lost in it
    cap = np.interp(AD, [-0.06, 0.0, 0.05, 0.09, 0.12], [0.075, 0.066, 0.050, 0.046, 0.2])[:, None] * np.ones_like(a)
    cap = np.where(np.sin(a) < 0.2, cap, 0.2)
    B = np.fmin(B, cap)
    B = softly(filled(B), 1.0, 0.8, "wrap")
    # at the wrist it is as wide as the hand that begins there
    kk = {"m": 1, "f": 0.90, "c": 0.90}[frame]
    m = smooth(0.485, 0.552, AD)[:, None]
    ell = 1 / np.sqrt((np.sin(AA) / 0.0192) ** 2 + (np.cos(AA) / 0.0272) ** 2) * kk
    B = B * (1 - m) + ell * m
    # and at the ankle as the foot
    kf = {"m": 1, "f": 0.87, "c": 0.90}[frame]
    m = smooth(0.17, 0.105, LR)[:, None]
    ell = 1 / np.sqrt((np.sin(LA) / 0.032) ** 2 + (np.cos(LA) / np.where(np.cos(LA) > 0, np.interp(LR, [0.07, 0.11], [0.045, 0.037])[:, None], 0.038)) ** 2) * kf
    G = G * (1 - m) + ell * m
    return dict(trunk=R, wtrunk=w, leg=G, arm=B, warm=wB), P


def slice_at(P, T, y):
    q = P[T]
    s = q[:, :, 1] - y
    pts = []
    for i, j in ((0, 1), (1, 2), (2, 0)):
        m = s[:, i] * s[:, j] < 0
        t = s[m, i] / (s[m, i] - s[m, j])
        pts.append(q[m, i][:, [0, 2]] * (1 - t)[:, None] + q[m, j][:, [0, 2]] * t[:, None])
    return np.concatenate(pts)


def hull_r(pts):
    """The convex hull of points as a distance by angle."""
    h = pts[ConvexHull(pts).vertices]
    out = np.zeros(len(TA))
    n = len(h)
    for i, a in enumerate(TA):
        d = np.array([np.sin(a), np.cos(a)])
        best = 0
        for k in range(n):
            p, q = h[k], h[(k + 1) % n]
            M = np.array([[d[0], p[0] - q[0]], [d[1], p[1] - q[1]]])
            if abs(np.linalg.det(M)) < 1e-12:
                continue
            r, u = np.linalg.solve(M, p)
            if -1e-9 <= u <= 1 + 1e-9 and r > best:
                best = r
        out[i] = best
    return out


# ------------------------------------------------------------------------------------------------ how cloth lies on it

PACK, HUNG = (Path(sys.argv[2]), Path(sys.argv[3])) if len(sys.argv) > 3 else (None, None)
W_, H_ = 256, 512
unit = lambda v: v / (np.linalg.norm(v, axis=-1, keepdims=True) + 1e-9)


def turns(a, b, c):
    """which way each of these triangles lies"""
    x = unit(b - a)
    n = unit(np.cross(b - a, c - a))
    return np.stack([x, np.cross(n, x), n], 2)


def worn(name, frame="m"):
    """Clothes of the pack on the figure: points, their places in the picture, triangles of both, how much of each is arm, the picture."""
    d, v, vt, f, ft, ref, size, on = PACK / "clothes" / name, [], [], [], [], [], {}, False
    for line in open(next(d.glob("*.obj"))):
        s = line.split()
        if s[:1] == ["v"]:
            v.append([float(q) for q in s[1:4]])
        elif s[:1] == ["vt"]:
            vt.append([float(q) for q in s[1:3]])
        elif s[:1] == ["f"]:
            q = [[int(k) - 1 for k in p.split("/")[:2]] for p in s[1:]]
            for k in range(1, len(q) - 1):
                f.append([q[0][0], q[k][0], q[k + 1][0]]), ft.append([q[0][1], q[k][1], q[k + 1][1]])
    for line in open(next(d.glob("*.mhclo"))):
        s = line.split()
        if len(s) == 4 and s[0].endswith("_scale"):
            size["xyz".index(s[0][0])] = int(s[1]), int(s[2]), float(s[3])
        elif s[:1] == ["verts"]:
            on = True
        elif on and s:
            if not s[0].isdigit():
                break
            ref.append([float(q) for q in s] if len(s) == 9 else [float(s[0])] * 3 + [1, 0, 0, 0, 0, 0])
    ref = np.array(ref)
    idx, w, off = ref[:, :3].astype(int), ref[:, 3:6], ref[:, 6:].copy()
    P = shape(frame, 0.0)
    q, wide = posed(P, frame)
    for k, (a, b, n) in size.items():
        off[:, k] *= abs(P[a, k] - P[b, k]) / n
    R = np.einsum("nij,nkj->nik", turns(*[q[idx[:, k]] for k in range(3)]), turns(*[P[idx[:, k]] for k in range(3)]))
    R[idx[:, 0] == idx[:, 1]] = np.eye(3)
    X = (q[idx] * w[:, :, None]).sum(1) + np.einsum("nij,nj->ni", R, off) * wide
    arm = np.clip(sum(np.where(V[:, 0] > 0, W[k], W[k][MIRROR]) for k in ("upper", "fore", "hand")), 0, 1)
    return X, np.array(vt), np.array(f), np.array(ft), (arm[idx] * w).sum(1), np.asarray(Image.open(next(d.glob("*normal.png"))).convert("RGB"), float) / 127.5 - 1


def creases(clothes, o, dirs, keep, up):
    """The slope of the cloth that each ray leaves by, across and up, as its normal map has it."""
    X, vt, f, ft, arm, img = clothes
    T = np.where(keep(arm[f]))[0]
    F = f[T]
    sh = o.shape[:-1]
    o, dirs = o.reshape(-1, 3), dirs.reshape(-1, 3)
    r, tri, bar = exits(o, dirs, X, F, last=True)
    w = np.concatenate([1 - bar.sum(1, keepdims=True), bar], 1)[..., None]
    fn = np.cross(X[f[:, 1]] - X[f[:, 0]], X[f[:, 2]] - X[f[:, 0]])
    _, one = np.unique(X.round(5), axis=0, return_inverse=True)
    one = one.ravel()
    M = np.zeros((one.max() + 1, 3))
    for k in range(3):
        np.add.at(M, one[f[:, k]], fn)
    n = unit((unit(M)[one][F[tri]] * w).sum(1))
    n = n * np.sign((n * dirs).sum(1, keepdims=True))
    uv = (vt[ft[T]][tri] * w).sum(1)
    p, q = X[F[tri]], vt[ft[T]][tri]
    d1, d2, e1, e2 = q[:, 1] - q[:, 0], q[:, 2] - q[:, 0], p[:, 1] - p[:, 0], p[:, 2] - p[:, 0]
    det = d1[:, 0] * d2[:, 1] - d1[:, 1] * d2[:, 0]
    det = np.where(abs(det) < 1e-12, 1e-12, det)[:, None]
    tx, ty = (e1 * d2[:, 1:] - e2 * d1[:, 1:]) / det, (e2 * d1[:, :1] - e1 * d2[:, :1]) / det
    tx, ty = (unit(t - n * (t * n).sum(1, keepdims=True)) for t in (tx, ty))
    h, wd = img.shape[:2]
    m = np.stack([ndimage.map_coordinates(img[..., k], [(1 - uv[:, 1]) * h - 0.5, uv[:, 0] * wd - 0.5], order=1, mode="nearest") for k in range(3)], 1)
    q = tx * m[:, :1] + ty * m[:, 1:2] + n * np.maximum(m[:, 2:], 0.2)
    t = unit(np.cross(up, n))
    z = (q * n).sum(1)
    S = np.stack([-(q * t).sum(1) / z, -(q * np.cross(n, t)).sum(1) / z], 1)
    S[~np.isfinite(r)] = 0
    return S.reshape(*sh, 2), np.isfinite(r).reshape(sh)


ROUND = (np.arange(W_) + 0.5) / W_ * 2 * np.pi - np.pi
UP = np.array([0, 1.0, 0])


def round_trunk(clothes, top, hem):
    a, y = np.meshgrid(ROUND, np.linspace(top, hem, H_))
    return creases(clothes, np.stack([0 * a, y, 0 * a], -1), np.stack([np.sin(a), 0 * a, np.cos(a)], -1), lambda q: (q < 0.5).all(1), UP)


def round_leg(clothes, top, hem):
    a, y = np.meshgrid(ROUND, np.linspace(top, hem, H_))
    return creases(clothes, np.stack([leg_x(y) + 1e-4, y, 0 * a], -1), np.stack([np.sin(a), 0 * a, np.cos(a)], -1), lambda q: (q < 0.5).all(1), UP)


def round_arm(clothes, end):
    a, d = np.meshgrid(ROUND, np.linspace(0, end, H_))
    down, out = np.array([np.sin(ARM_OUT), -np.cos(ARM_OUT), 0]), np.array([np.cos(ARM_OUT), np.sin(ARM_OUT), 0])
    return creases(clothes, SHOULDER["m"] + d[..., None] * down, np.sin(a)[..., None] * out + np.cos(a)[..., None] * np.array([0, 0, 1.0]), lambda q: (q > 0.3).any(1), -down)


def hung(name, which, top, end, at, much=0.024):
    """Cloth that folds.py hung: its slopes against its own large shape, unrolled over top..end; `at` where its rows were."""
    P = np.load(HUNG / f"{name}.npz")[which]
    nr, nc = P.shape[:2]
    P = np.roll(P, nc // 2, 1)
    da, dv = 2 * np.pi * np.hypot(P[..., 0].std(1).mean(), P[..., 2].std(1).mean()) / nc, np.linalg.norm(np.diff(P, axis=0), axis=-1).mean()
    soft = lambda X, s: ndimage.gaussian_filter1d(ndimage.gaussian_filter1d(X, s / dv, axis=0, mode="nearest"), s / da, axis=1, mode="wrap")
    P = soft(P, 0.0025 if which == "one" else 0.005)
    B = soft(P, much)
    around = lambda X: (np.roll(X, -1, 1) - np.roll(X, 1, 1), -np.gradient(X, axis=0))
    (x, u), (bx, bu) = around(P), around(B)
    n, bn = unit(np.cross(x, u)), unit(np.cross(bx, bu))
    t = unit(bx)
    z = np.maximum((n * bn).sum(-1), 0.35)
    S = np.stack([-(n * t).sum(-1) / z, -(n * np.cross(bn, t)).sum(-1) / z], -1)
    # where it is crushed nothing can be told apart: little is left of that
    S *= ndimage.gaussian_filter(smooth(0.25, 0.75, (n * bn).sum(-1)), (0.012 / dv, 0.012 / da), mode=("nearest", "wrap"))[..., None]
    # onto the picture
    row = np.interp(np.linspace(top, end, H_), *((at, np.arange(nr)) if at[1] > at[0] else (at[::-1], np.arange(nr)[::-1])), left=-1, right=-1)
    rr, cc = np.meshgrid(np.maximum(row, 0), (np.arange(W_) + 0.5) / W_ * nc, indexing="ij")
    S = np.stack([ndimage.map_coordinates(np.pad(S[..., k], ((0, 0), (0, 2)), mode="wrap"), [rr, cc % nc], order=1, mode="nearest") for k in (0, 1)], -1)
    on = (row >= 0) * 1.0
    on = np.minimum(on, ndimage.gaussian_filter1d(on, 9, mode="constant" if on[0] == 0 or on[-1] == 0 else "nearest") * 2 - 1).clip(0, 1)
    return S * on[:, None, None], on[:, None] * np.ones(W_)


SWELL = (24, 48)


def swell(name, much=0.05):
    """The large folds of the same: how far each of 24 rows by 48 columns stands out from the ring it is on."""
    P = np.load(HUNG / f"{name}.npz")["one"]
    nr, nc = P.shape[:2]
    P = np.roll(P, nc // 2, 1)
    da, dv = 2 * np.pi * np.hypot(P[..., 0].std(1).mean(), P[..., 2].std(1).mean()) / nc, np.linalg.norm(np.diff(P, axis=0), axis=-1).mean()
    R = np.hypot(P[..., 0], P[..., 2])
    soft = lambda q, a, b: ndimage.gaussian_filter1d(ndimage.gaussian_filter1d(q, a / dv, axis=0, mode="nearest"), b / da, axis=1, mode="wrap")
    d = soft(R, much, 0.018) - soft(R, much, 0.075)
    rr, cc = np.meshgrid(np.linspace(0, nr - 1, SWELL[0]), np.arange(SWELL[1]) / SWELL[1] * nc, indexing="ij")
    return ndimage.map_coordinates(d, [rr, cc], order=1, mode="nearest")


def depth(S, dx, dy):
    """How high the cloth lies for slopes like these, long waves left out."""
    fx, fy = np.meshgrid(np.fft.fftfreq(W_, dx), np.fft.fftfreq(H_ * 2, dy))
    pad = np.concatenate([S, S[::-1] * [1, -1]], 0)
    gx, gy = np.fft.fft2(pad[..., 0]), np.fft.fft2(-pad[..., 1])
    k = fx ** 2 + fy ** 2
    h = np.fft.ifft2((-1j * (fx * gx + fy * gy)) / np.where(k == 0, 1, k) / (2 * np.pi) * np.exp(-(0.04 ** 2) * 0 - 1 / np.maximum(k * 0.10 ** 2, 1e-9))).real[:H_]
    return h


def folded(S, tall, girth, soft=0.7):
    S = np.stack([ndimage.gaussian_filter(S[..., k], soft, mode=("nearest", "wrap")) for k in (0, 1)], -1).clip(-1.2, 1.2)
    h = depth(S, girth / W_, tall / H_)
    return np.concatenate([S / 2.4 + 0.5, np.clip(h / 0.016 + 0.5, 0, 1)[..., None]], -1)


def all_folds():
    jeans, shirt = worn("male_casualsuit03"), worn("male_casualsuit03")
    tee = worn("male_casualsuit06")
    out = {}
    out["jeans"] = folded(round_leg(jeans, 1.02, 0.05)[0], 0.97, 0.45)
    S, on = hung("trouser", "two", 1.02, 0.05, np.linspace(0.78, 0.055, 150))
    out["knee"] = folded(S, 0.97, 0.45, 1.0)
    arm, _ = round_arm(shirt, 0.56)
    one, _ = hung("sleeve", "one", 0, 0.56, np.linspace(0.05, 0.552, 120))
    k = smooth(0.42, 0.46, np.linspace(0, 0.56, H_))[:, None, None]
    out["sleeve"] = folded(arm * (1 - k) + one * k, 0.56, 0.32)
    out["elbow"] = folded(hung("sleeve", "two", 0, 0.56, np.linspace(0.05, 0.552, 120))[0], 0.56, 0.32, 1.2)
    # what cloth does on somebody who turns and slouches, over how it was cut
    easy = {n: hung(n, "one", 1.50, hem, np.linspace(1.43, hem, 110), much=0.032)[0] for n, hem in (("jumper", 0.91), ("blouse", 0.88), ("jacket", 0.86))}
    out["tee"] = folded(round_trunk(tee, 1.50, 0.922)[0] + 0.7 * easy["blouse"], 0.58, 0.95)
    out["shirt"] = folded(round_trunk(shirt, 1.50, 0.935)[0] + easy["blouse"], 0.56, 0.95)
    out["robe"] = folded(hung("robe", "one", 1.50, 0.08, np.linspace(1.36, 0.08, 130), much=0.05)[0], 1.42, 1.1)
    out["coat"] = folded(hung("coat", "one", 1.50, 0.50, np.linspace(1.36, 0.50, 100), much=0.05)[0], 1.0, 1.0)
    out["skirt"] = folded(hung("skirt", "one", 1.00, 0.30, np.linspace(1.00, 0.30, 90), much=0.05)[0], 0.7, 1.1)
    out["knit"] = folded(easy["jumper"], 0.59, 1.0, 1.2)
    out["veil"] = folded(hung("veil", "one", 0, 0.46, np.linspace(0, 0.46, 110), much=0.045)[0] * smooth(0, 0.14, np.linspace(0, 1, H_))[:, None, None], 0.46, 1.0)
    out["jacket"] = folded(easy["jacket"], 0.64, 1.0, 1.2)
    return out


if __name__ == "__main__":
    parts, doc = [], {"parts": {}, "metre": 8000, "rows": ROWS.tolist(), "legRows": LR.tolist(), "armRows": AD.tolist()}

    def put(name, raw, kind, shape):
        doc["parts"][name] = [sum(map(len, parts)), kind, list(shape)]
        parts.append(raw + b"\0" * (-len(raw) % 4))

    all_ = [body(f, h)[0] for f in "mfc" for h in (0, 1)]
    for k in ("trunk", "leg", "arm"):
        T = np.round(np.array([t[k] for t in all_]) * doc["metre"]).astype(int)
        assert np.isfinite(T).all() and 0 <= T.min() and T.max() < 4000, k
        put(k, np.diff(T, axis=-1, prepend=0).astype("<i2").tobytes(), "i2", T.shape)
    if PACK:
        folds = all_folds()
        for n, a in folds.items():
            b = BytesIO()
            Image.fromarray(np.round(np.clip(a, 0, 1) * 255).astype("uint8")).save(b, "WEBP", quality=86, method=6)
            put(f"fold-{n}", b.getvalue(), "webp", [b.tell()])
            if "--look" in sys.argv:
                Image.fromarray(np.round(np.clip(a, 0, 1) * 255).astype("uint8")).save(HUNG / f"{n}.png")
        doc["folds"] = list(folds)
        # a fifth of a millimetre to the step
        put("swell", np.round(np.clip([swell(n) for n in ("robe", "coat", "skirt", "veil")], -0.025, 0.025) * 5000).astype("i1").tobytes(), "i1", [4, *SWELL])
    head = json.dumps(doc, separators=(",", ":")).encode()
    head += b" " * (-len(head) % 4)
    OUT.parent.mkdir(parents=True, exist_ok=True)
    OUT.write_bytes(gzip.compress(struct.pack("<I", len(head)) + head + b"".join(parts), 9, mtime=0))
    print({k: v[2] for k, v in doc["parts"].items()}, OUT.stat().st_size)
