#!/usr/bin/env python3
"""Bake public/people/bodies.bin: the figure under the clothes, and how cloth lies on it.

  python viewer/tools/bodies.py MPFB [FOLDS]
    MPFB   the MPFB add-on for Blender (static.makehumancommunity.org/mpfb.html), for its data/: the MakeHuman base mesh, its targets and its rig
    FOLDS  pictures of folds, from folds.py; those that are in bodies.bin already stay when it is left out

The base mesh and its targets are CC0, which each file says of itself. Blender is not needed, only the files.

What is in it: gzip of a JSON header, its length first (uint32), then the parts it lists by offset. A body is three tables of how far
its skin is from an axis: the trunk by angle and height, a leg by angle and height, an arm by angle and how far down it. They
are kept for a man, a woman and a child, each as slight and as heavy as the crowd gets, one half only. The trunk below the
crotch is what a cloth round both legs would touch. Coordinates are the viewer's bind pose (viewer/src/person-rig.ts).
"""
import gzip
import json
import struct
import sys
from functools import lru_cache
from pathlib import Path

import numpy as np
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
    head = json.dumps(doc, separators=(",", ":")).encode()
    head += b" " * (-len(head) % 4)
    OUT.parent.mkdir(parents=True, exist_ok=True)
    OUT.write_bytes(gzip.compress(struct.pack("<I", len(head)) + head + b"".join(parts), 9, mtime=0))
    print({k: v[2] for k, v in doc["parts"].items()}, OUT.stat().st_size)
