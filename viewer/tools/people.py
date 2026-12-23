#!/usr/bin/env python3
"""Bake public/people/people.bin: heads, eyes, hands and bare feet for the crowd, and the skin that goes on them.

  python viewer/tools/people.py MPFB PACK
    MPFB  the MPFB add-on for Blender (static.makehumancommunity.org/mpfb.html), for its data/: the MakeHuman base mesh and its targets
    PACK  the MakeHuman system assets (makehuman_system_assets.zip), unpacked: skins, eyebrows

Both are CC0, which each file says of itself. Blender is not needed, only the files.

What is in it: gzip of a JSON header, its length first (uint32), then the parts it lists by offset. There is one head mesh.
Any head is the middle one plus WAYS shapes that people differ by most, found by comparing some thousands of made-up people of
every descent, age and build; `who` says how much of each shape a person has, given what they are and a few numbers of chance.
The last FACES shapes are what a face does: lids shut, a smile, a mouth open, brows up. Points come in pairs, left and right, so
only the left half is kept. Coordinates are the viewer's bind pose (viewer/src/person-rig.ts): metres, 1.75 m tall, facing +z.
"""
import gzip
import heapq
import json
import struct
import sys
from functools import lru_cache
from io import BytesIO
from pathlib import Path

import numpy as np
from PIL import Image
from scipy import ndimage

DATA, PACK = Path(sys.argv[1]) / "data", Path(sys.argv[2])
OUT = Path(__file__).resolve().parent.parent / "public" / "people"
WAYS, FACES = 28, 4
rng = np.random.default_rng(7)
smooth = lambda a, b, x: (lambda t: t * t * (3 - 2 * t))(np.clip((x - a) / (b - a), 0, 1))
bell = lambda x, c, w: np.exp(-((x - c) / w) ** 2)


# ------------------------------------------------------------------------------------------------ the base mesh

V, VT, F, FT, FG, at = [], [], [], [], [], ""
for line in open(DATA / "3dobjs/base.obj"):
    s = line.split()
    if not s:
        continue
    if s[0] == "v":
        V.append([float(q) for q in s[1:4]])
    elif s[0] == "vt":
        VT.append([float(q) for q in s[1:3]])
    elif s[0] == "g":
        at = s[1]
    elif s[0] == "f":
        q = [[int(k) - 1 for k in p.split("/")[:2]] for p in s[1:]]
        F.append([a for a, _ in q]), FT.append([b for _, b in q]), FG.append(at)
V, VT = np.array(V), np.array(VT)
MIRROR = np.arange(len(V))
for line in open(DATA / "mesh_metadata/hm08.mirror"):
    s = line.split()
    if len(s) > 1:
        MIRROR[int(s[0])] = int(s[1])
SKIN = [(f, t) for f, t, g in zip(F, FT, FG) if g == "body"]
group = lambda n: np.array(sorted({v for f, g in zip(F, FG) if g == n for v in f}))


@lru_cache(None)
def target(n):
    d = np.zeros_like(V)
    for line in gzip.open(DATA / "targets" / (n + ".target.gz"), "rt"):
        s = line.split()
        if len(s) > 3 and s[0][0] != "#":
            d[int(s[0])] = [float(q) for q in s[1:4]]
    return d


def pairs(n):
    """A target that comes for either side, both at once."""
    return target(n) + target(n.replace("/l-", "/r-").replace("left", "right"))


def triangles(faces):
    """Points and texture points of every triangle of these faces."""
    P, U = [], []
    for f, t in faces:
        for i in range(1, len(f) - 1):
            P.append([f[0], f[i], f[i + 1]]), U.append([t[0], t[i], t[i + 1]])
    return np.array(P), np.array(U)


def normals(P, T):
    n = np.zeros_like(P)
    c = np.cross(P[T[:, 1]] - P[T[:, 0]], P[T[:, 2]] - P[T[:, 0]])
    for k in range(3):
        np.add.at(n, T[:, k], c)
    return n / np.maximum(np.linalg.norm(n, axis=1, keepdims=True), 1e-12)


# ------------------------------------------------------------------------------------------------ the plain head hats are cut round (person-form.ts)

HEAD_Z = -0.012
SCALP = np.array([
    [1.750, 0.004, -0.018, -0.030], [1.747, 0.026, 0.014, -0.056], [1.738, 0.0455, 0.042, -0.077], [1.722, 0.0615, 0.066, -0.093], [1.700, 0.0720, 0.082, -0.1025], [1.680, 0.0760, 0.0885, -0.106], [1.660, 0.0772, 0.0902, -0.1065],
    [1.640, 0.0765, 0.0865, -0.104], [1.620, 0.0745, 0.0845, -0.097], [1.600, 0.0722, 0.0852, -0.088], [1.580, 0.0688, 0.0862, -0.078], [1.560, 0.0640, 0.0862, -0.071], [1.545, 0.0596, 0.0850, -0.068], [1.532, 0.0560, 0.0830, -0.067],
    [1.523, 0.0550, 0.0740, -0.067], [1.516, 0.0550, 0.0580, -0.068], [1.508, 0.0550, 0.0470, -0.069], [1.490, 0.0560, 0.0410, -0.071], [1.465, 0.0590, 0.0400, -0.075], [1.440, 0.0620, 0.0400, -0.078]])[::-1]
row = lambda y: [np.interp(y, SCALP[:, 0], SCALP[:, k]) for k in (1, 2, 3)]


def ring(a, y):
    """How far the plain head is from its axis at an angle and a height."""
    w, f, b = row(y)
    s, c = np.sin(a), np.cos(a)
    x, z = np.sign(s) * np.abs(s) ** (2 / 2.05) * w, np.sign(c) * np.abs(c) ** (2 / 2.05) * np.where(c >= 0, f - HEAD_Z, HEAD_Z - b)
    return np.hypot(x, z)


def scalp_out(P):
    """Each point sent along the line from the middle of the skull to where the plain head's surface is."""
    c = np.array([0, 1.645, HEAD_Z])
    d = P - c
    L = np.linalg.norm(d, axis=1, keepdims=True)
    d = d / np.maximum(L, 1e-9)
    lo, hi = np.full(len(P), 0.02), np.full(len(P), 0.2)
    for _ in range(40):
        m = (lo + hi) / 2
        q = c + d * m[:, None]
        a = np.arctan2(q[:, 0], q[:, 2] - HEAD_Z)
        inside = (q[:, 1] < 1.75) & (np.hypot(q[:, 0], q[:, 2] - HEAD_Z) < ring(a, np.minimum(q[:, 1], 1.75)))
        lo, hi = np.where(inside, m, lo), np.where(inside, hi, m)
    return c + d * lo[:, None]


# ------------------------------------------------------------------------------------------------ every sort of head, in one place and size

FACE = [(f, t) for f, t in SKIN if V[f][:, 1].min() > 5.2 and np.abs(V[f][:, 0]).max() < 1.75]
ON = np.unique([v for f, _ in FACE for v in f])
EYE = [group("helper-l-eye"), group("helper-r-eye")]
_skullish = ON[(V[ON][:, 1] > 7.5) & (np.abs(V[ON][:, 0]) < 0.80)]
EYE_Y, SHRINK = 1.6325, 0.986


def skull_share(P):
    """1 where the head is the same for everybody, as hats and hair lie on it: above the brow, and behind the ears down to the nape."""
    a = np.abs(np.degrees(np.arctan2(P[:, 0], P[:, 2] - HEAD_Z)))
    low = np.interp(a, [0, 40, 62, 80, 98, 112, 130, 150, 180], [1.664, 1.664, 1.658, 1.664, 1.660, 1.625, 1.585, 1.560, 1.555])
    return smooth(low, low + np.interp(a, [0, 60, 100, 180], [0.050, 0.044, 0.026, 0.030]), P[:, 1])


_pairs = np.array(sorted({(min(a, b), max(a, b)) for f, _ in FACE for a, b in zip(f, list(f[1:]) + [f[0]])}))
_many = np.maximum(np.bincount(_pairs.ravel(), minlength=len(V)), 1)[:, None]


def smoothed(X, much, times=24):
    """Each point drawn towards the middle of its neighbours, as far as `much` says, and by turns pushed out again, so that little shrinks."""
    for i in range(times):
        near = np.stack([np.bincount(_pairs[:, 0], X[_pairs[:, 1], k], len(V)) + np.bincount(_pairs[:, 1], X[_pairs[:, 0], k], len(V)) for k in range(3)], 1) / _many
        X = X + (near - X) * ((-0.32 if i % 2 else 0.5) * much * (np.bincount(_pairs.ravel(), minlength=len(V)) > 0))[:, None]
    return X


def seated(P, neck):
    """A head of the base mesh, moved to where the viewer has its heads and brought to the plain skull, with a neck that goes into any collar."""
    e = P[np.concatenate(EYE)].mean(0)
    q = P[_skullish]
    wide = q[:, 0].max() - q[:, 0].min()
    deep = q[:, 2].max() - q[:, 2].min()
    tall = P[ON][:, 1].max() - e[1]
    s = np.exp(np.mean(np.log([0.152 / wide, 0.194 / deep, 0.1155 / tall])))
    X = (P - [0, e[1], 0]) * s + [0, EYE_Y, 0]
    front = X[ON][(np.abs(X[ON][:, 0]) < 0.02) & (X[ON][:, 1] > 1.698) & (X[ON][:, 1] < 1.712)][:, 2].max()
    X[:, 2] += 0.0788 - front  # the plain skull there, so that one brow goes over into the other without a step
    m = skull_share(X)[:, None]
    X = X * (1 - m) + scalp_out(X) * m
    X = smoothed(X, smooth(1.655, 1.675, X[:, 1]) * smooth(1.728, 1.706, X[:, 1]) * smooth(0.020, 0.050, X[:, 2]), 140)
    # nothing round the skull stands proud of the plain head; ears, nose and chin may
    a = np.arctan2(X[:, 0], X[:, 2] - HEAD_Z)
    back = smooth(1.0, 1.9, np.abs(a))
    n = smooth(1.524 + 0.036 * back, 1.488 + 0.022 * back, X[:, 1])
    R, want = np.hypot(X[:, 0], X[:, 2] - HEAD_Z), ring(a, np.clip(X[:, 1], 1.44, 1.52)) * neck
    k = (R * (1 - n) + np.minimum(want, 0.095) * n) / np.maximum(R, 1e-6)
    X[:, 0] *= k
    X[:, 2] = HEAD_Z + (X[:, 2] - HEAD_Z) * k
    return X, s


RACES, SEXES, AGES, BUILDS = ("african", "asian", "caucasian"), ("male", "female"), ("baby", "child", "young", "old"), ("minweight", "averageweight", "maxweight")
NECK = {"baby": 0.66, "child": 0.70}
corners, scales = {}, []
for r in RACES:
    for g in SEXES:
        for a in AGES:
            for b in BUILDS:
                P = V + target(f"macrodetails/{r}-{g}-{a}") + target(f"macrodetails/universal-{g}-{a}-averagemuscle-{b}")
                X, s = seated(P, NECK.get(a, 0.98 if g == "male" else 0.83) * {"minweight": 0.96, "averageweight": 1, "maxweight": 1.12}[b])
                corners[r, g, a, b] = X
                if a == "young" and b == "averageweight":
                    scales.append(s)
SCALE = float(np.mean(scales))
MIDDLE = np.mean([corners[r, g, "young", "averageweight"] for r in RACES for g in SEXES], 0)
# the end of the neck is the same few points for all, only thicker or thinner
_a = smooth(1.500, 1.472, MIDDLE[:, 1])[:, None]
for k, X in corners.items():
    n = NECK.get(k[2], 0.98 if k[1] == "male" else 0.83) * {"minweight": 0.96, "averageweight": 1, "maxweight": 1.12}[k[3]] / 0.905
    X[:] = X * (1 - _a) + ((MIDDLE - [0, 0, HEAD_Z]) * [n, 1, n] + [0, 0, HEAD_Z]) * _a
FREE = (1 - skull_share(MIDDLE))[:, None] * smooth(1.495, 1.530, MIDDLE[:, 1])[:, None]
print(f"a decimetre of the base mesh is {SCALE:.4f} m; the ears reach {np.abs(MIDDLE[ON][:, 0]).max():.4f}, the nose {MIDDLE[ON][:, 2].max():.4f}")

MUCH = 0.46  # so many small things at once make a caricature sooner than one thinks
# what people of one descent, age and sex still differ by: target there and back, and how much of it is usual (times MUCH)
LUCK = [
    ("noseWide", "nose/nose-width2-incr nose/nose-width3-incr", "nose/nose-width2-decr nose/nose-width3-decr", 0.38), ("noseBridge", "nose/nose-width1-incr", "nose/nose-width1-decr", 0.40), ("noseLong", "nose/nose-scale-vert-incr", "nose/nose-scale-vert-decr", 0.32),
    ("noseOut", "nose/nose-scale-depth-incr", "nose/nose-scale-depth-decr", 0.36), ("noseHump", "nose/nose-hump-incr nose/nose-curve-convex", "nose/nose-hump-decr nose/nose-curve-concave", 0.32), ("noseTip", "nose/nose-point-up", "nose/nose-point-down", 0.40),
    ("noseTipWide", "nose/nose-point-width-incr", "nose/nose-point-width-decr", 0.40), ("noseGreek", "nose/nose-greek-incr", "nose/nose-greek-decr", 0.30), ("nostrils", "nose/nose-flaring-incr", "nose/nose-flaring-decr", 0.35), ("noseFull", "nose/nose-volume-incr", "nose/nose-volume-decr", 0.30),
    ("mouthWide", "mouth/mouth-scale-horiz-incr", "mouth/mouth-scale-horiz-decr", 0.34), ("lipUpper", "mouth/mouth-upperlip-height-incr mouth/mouth-upperlip-volume-incr", "mouth/mouth-upperlip-height-decr mouth/mouth-upperlip-volume-decr", 0.32),
    ("lipLower", "mouth/mouth-lowerlip-height-incr mouth/mouth-lowerlip-volume-incr", "mouth/mouth-lowerlip-height-decr mouth/mouth-lowerlip-volume-decr", 0.32), ("mouthLow", "mouth/mouth-trans-down", "mouth/mouth-trans-up", 0.28), ("mouthCorners", "mouth/mouth-angles-up", "mouth/mouth-angles-down", 0.22),
    ("mouthOut", "mouth/mouth-trans-forward", "mouth/mouth-trans-backward", 0.16), ("bow", "mouth/mouth-cupidsbow-incr", "mouth/mouth-cupidsbow-decr", 0.35),
    ("chinLong", "chin/chin-height-incr", "chin/chin-height-decr", 0.36), ("chinWide", "chin/chin-width-incr", "chin/chin-width-decr", 0.40), ("chinOut", "chin/chin-prominent-incr", "chin/chin-prominent-decr", 0.38), ("jaw", "chin/chin-bones-incr", "chin/chin-bones-decr", 0.42), ("jawDrop", "chin/chin-jaw-drop-incr", "chin/chin-jaw-drop-decr", 0.30),
    ("under", "chin/chin-prognathism-incr", "chin/chin-prognathism-decr", 0.18), ("cheekBones", "cheek/l-cheek-bones-incr", "cheek/l-cheek-bones-decr", 0.42), ("cheeks", "cheek/l-cheek-volume-incr", "cheek/l-cheek-volume-decr", 0.42), ("cheekIn", "cheek/l-cheek-inner-incr", "cheek/l-cheek-inner-decr", 0.35),
    ("eyesBig", "eyes/l-eye-scale-incr", "eyes/l-eye-scale-decr", 0.30), ("eyesApart", "eyes/l-eye-trans-out", "eyes/l-eye-trans-in", 0.30), ("eyesOpen", "eyes/l-eye-height2-incr", "eyes/l-eye-height2-decr", 0.32), ("eyesSlant", "eyes/l-eye-corner2-up", "eyes/l-eye-corner2-down", 0.32),
    ("fold", "eyes/l-eye-eyefold-down", "eyes/l-eye-eyefold-up", 0.38), ("epicanthus", "eyes/l-eye-epicanthus-in", "eyes/l-eye-epicanthus-out", 0.30), ("bags", "eyes/l-eye-bag-incr", "eyes/l-eye-bag-decr", 0.32), ("eyesDeep", "eyes/l-eye-push1-in", "eyes/l-eye-push1-out", 0.30),
    ("browTilt", "eyebrows/eyebrows-angle-up", "eyebrows/eyebrows-angle-down", 0.40), ("browLow", "eyebrows/eyebrows-trans-down", "eyebrows/eyebrows-trans-up", 0.35), ("browOut", "eyebrows/eyebrows-trans-forward", "eyebrows/eyebrows-trans-backward", 0.36), ("temples", "forehead/forehead-temple-incr", "forehead/forehead-temple-decr", 0.35),
    ("ears", "ears/l-ear-scale-incr", "ears/l-ear-scale-decr", 0.32), ("earsOut", "ears/l-ear-wing-incr", "ears/l-ear-wing-decr", 0.38), ("lobes", "ears/l-ear-lobe-incr", "ears/l-ear-lobe-decr", 0.45),
    ("long", "head/head-rectangular", "head/head-round", 0.32), ("square", "head/head-square", "head/head-oval", 0.32), ("wedge", "head/head-invertedtriangular", "head/head-triangular", 0.30), ("diamond", "head/head-diamond", "head/head-oval", 0.22), ("lean", "head/head-fat-decr", "head/head-fat-incr", 0.28), ("lived", "head/head-age-incr", "head/head-age-decr", 0.25),
]


def slider(up, down):
    d = sum(pairs(n) for n in up.split()) - sum(pairs(n) for n in down.split())
    return d / 2 * SCALE * FREE


# the base mesh's middling people are a sullen lot, and its women have men's bones: what to give them all, and what to give women
GRACE = [("mouthCorners", 0.50, 0), ("under", -0.15, 0), ("mouthOut", -0.15, 0), ("browLow", -0.10, -0.30), ("browOut", -0.10, -0.40), ("eyesBig", 0.10, 0.30), ("eyesOpen", 0.20, 0.20), ("jaw", 0, -0.35), ("chinWide", 0, -0.35), ("chinOut", 0, -0.15), ("noseWide", 0, -0.20), ("noseOut", 0, -0.20), ("noseBridge", 0, -0.20), ("lipUpper", 0, 0.12), ("cheekIn", 0, -0.2), ("browTilt", 0, 0.25)]
_by = {n: slider(u, d) for n, u, d, _ in LUCK}
for (r, g, a, b), X in corners.items():
    X += sum(_by[n] * (k + (w if g == "female" and a in ("young", "old") else 0)) for n, k, w in GRACE)
MIDDLE = np.mean([corners[r, g, "young", "averageweight"] for r in RACES for g in SEXES], 0)
LUCK = [(n, u, d, round(s * MUCH, 3)) for n, u, d, s in LUCK]
luck = np.array([slider(u, d) for _, u, d, _ in LUCK])
unit = lambda n: np.mean([pairs(f"expression/units/{r}/{n}") if "left" in n else target(f"expression/units/{r}/{n}") for r in RACES], 0) * SCALE * FREE
acts = np.array([unit("eye-left-closure"), 0.55 * unit("mouth-corner-puller") + 0.12 * unit("eye-left-slit"), 0.42 * unit("mouth-open") + 0.12 * unit("mouth-part-later"), 0.7 * unit("eyebrows-left-up")])

# ------------------------------------------------------------------------------------------------ the mesh: left half, no more points than a face needs

TILE = (512, 1024)
U0, U1, V0, V1 = 0.632, 1.0, 0.128, 0.838  # the part of the base mesh's skin that is the face


def tiled(uv):
    return np.stack([(uv[..., 0] - U0) / (U1 - U0), (V1 - uv[..., 1]) / (V1 - V0)], -1)


low = {v for f, _ in FACE for v in f if MIDDLE[v][1] < 1.452}
half = [(f, t) for f, t in FACE if V[f][:, 0].min() > -1e-6 and not set(f) & low]
sheet = lambda t: 0 if VT[t][:, 0].min() > 0.63 and VT[t][:, 1].min() > 0.138 else 1 if VT[t][:, 0].min() > 0.63 else 2 if VT[t][:, 0].max() < 0.16 else 3  # face, inside the mouth, behind the lids, neck
# the inside of the mouth and what is behind the lids is kept only near the edge one can see
keep = []
for f, t in half:
    k, c = sheet(t), MIDDLE[f].mean(0)
    if k == 1 and c[2] < MIDDLE[ON][:, 2].max() - 0.055:
        continue
    keep.append((f, t, k))
wedges, index = {}, {}
T, TK = [], []
for f, t, k in keep:
    ids = []
    for v, u in zip(f, t):
        key = (v, u if k == 0 else -k)
        ids.append(wedges.setdefault(key, len(wedges)))
    T += [[ids[0], ids[1], ids[2]], [ids[0], ids[2], ids[3]]]
    TK += [k, k]
T, TK = np.array(T), np.array(TK)
W = list(wedges)
OF = np.array([v for v, _ in W])  # each point's vertex of the base mesh
print(f"half a head: {len(T)} triangles, {len(W)} points")


def thin(T, X, weight, count, lock, line):
    """Triangles fewer and fewer, each edge drawn in to one of its own ends where that changes these shapes least (Garland and Heckbert). `X` is
    shapes x points x 3; `line` marks points that may only move along their own kind: the middle of the face, seams, the rim."""
    n = X.shape[1]
    alive = {i: tuple(t) for i, t in enumerate(T)}
    round_ = [set() for _ in range(n)]
    for i, t in alive.items():
        for v in t:
            round_[v].add(i)
    Q = np.zeros((n, len(X), 4, 4))
    for i, t in alive.items():
        a, b, c = X[:, t[0]], X[:, t[1]], X[:, t[2]]
        m = np.cross(b - a, c - a)
        area = np.linalg.norm(m, axis=1, keepdims=True)
        p = np.concatenate([m / np.maximum(area, 1e-12), -np.sum(m * a, 1, keepdims=True) / np.maximum(area, 1e-12)], 1)
        K = p[:, :, None] * p[:, None, :] * area[..., None] / 6
        for v in t:
            Q[v] += K
    # an edge with nothing beyond it stays where it is
    side = {}
    for i, t in alive.items():
        for a, b in ((t[0], t[1]), (t[1], t[2]), (t[2], t[0])):
            side.setdefault((min(a, b), max(a, b)), []).append(i)
    for (a, b), l in side.items():
        if len(l) == 1 and not (line[a] == 1 and line[b] == 1):
            t = alive[l[0]]
            m = np.cross(X[:, t[1]] - X[:, t[0]], X[:, t[2]] - X[:, t[0]])
            e = X[:, b] - X[:, a]
            q = np.cross(m, e)
            q /= np.maximum(np.linalg.norm(q, axis=1, keepdims=True), 1e-12)
            p = np.concatenate([q, -np.sum(q * X[:, a], 1, keepdims=True)], 1)
            K = p[:, :, None] * p[:, None, :] * (np.sum(e * e, 1) * 0.5)[:, None, None]
            Q[a] += K
            Q[b] += K
    H = np.concatenate([X, np.ones(X.shape[:2] + (1,))], 2)
    # the wedge partners of a seam move together or not at all
    def cost(u, v):
        """u goes to v"""
        if lock[u]:
            return np.inf
        if line[u] and line[u] != line[v]:
            return np.inf
        h = H[:, v]
        q = Q[u] + Q[v]
        e = np.einsum("si,sij,sj->", h, q, h) * weight[u]
        d = np.sum((X[0, u] - X[0, v]) ** 2)
        return e + 1e-9 * d
    heap, stamp = [], [0] * n
    def push(u):
        near = {w for i in round_[u] for w in alive[i]} - {u}
        best = min(((cost(u, w), w) for w in near), default=(np.inf, -1))
        if best[0] < np.inf:
            heapq.heappush(heap, (best[0], u, best[1], stamp[u]))
    for u in range(n):
        if round_[u]:
            push(u)
    left = len(alive)
    while left > count and heap:
        e, u, v, s = heapq.heappop(heap)
        if s != stamp[u] or not round_[u] or not round_[v]:
            continue
        both = [i for i in round_[u] if v in alive[i]]
        rest = [i for i in round_[u] if v not in alive[i]]
        nu, nv = {w for i in round_[u] for w in alive[i]}, {w for i in round_[v] for w in alive[i]}
        ok = len((nu & nv) - {u, v}) == len(both)
        for i in rest:  # nothing may turn over
            t = alive[i]
            a, b, c = (X[:, w] for w in t)
            a2, b2, c2 = (X[:, v if w == u else w] for w in t)
            m, m2 = np.cross(b - a, c - a), np.cross(b2 - a2, c2 - a2)
            d = np.sum(m * m2, 1) / np.maximum(np.linalg.norm(m, axis=1) * np.linalg.norm(m2, axis=1), 1e-20)
            if d.min() < 0.25:
                ok = False
                break
        if not ok:
            stamp[u] += 1
            continue
        for i in both:
            for w in alive[i]:
                round_[w].discard(i)
            del alive[i]
        left -= len(both)
        for i in rest:
            alive[i] = tuple(v if w == u else w for w in alive[i])
            round_[v].add(i)
        round_[u] = set()
        Q[v] += Q[u]
        for w in {w for i in round_[v] for w in alive[i]}:
            stamp[w] += 1
            push(w)
    return np.array([alive[i] for i in sorted(alive)])


# points of the half: the skin's, then an eyeball's, then the lashes'
def ball(P):
    """The left eye of a head: its middle and size."""
    q = P[EYE[0]]
    c = (q.max(0) + q.min(0)) / 2
    return c, np.linalg.norm(q - c, axis=1).mean()


RINGS, ROUND = np.radians([0, 13, 25, 34, 48, 64, 82]), 14
DIRS = np.array([[0, 0, 1.035]] + [[np.sin(r) * np.cos(a), np.sin(r) * np.sin(a), np.cos(r) * (1 + 0.035 * np.exp(-(np.degrees(r) / 22) ** 4))] for r in RINGS[1:] for a in np.arange(ROUND) / ROUND * 2 * np.pi])
EYE_T = [[0, 1 + i, 1 + (i + 1) % ROUND] for i in range(ROUND)]
for k in range(len(RINGS) - 2):
    for i in range(ROUND):
        a, b = 1 + k * ROUND + i, 1 + k * ROUND + (i + 1) % ROUND
        EYE_T += [[a, a + ROUND, b + ROUND], [a, b + ROUND, b]]
EYE_T = np.array(EYE_T)
LASH = [(f, t) for f, t, g in zip(F, FT, FG) if g == "helper-l-eyelashes-2"]
LASH_W = {}
LASH_T = np.array([[LASH_W.setdefault((f[i], t[i]), len(LASH_W)) for i in tri] for f, t in LASH for tri in ((0, 1, 2), (0, 2, 3))])
LASH_V, LASH_U = np.array([v for v, _ in LASH_W]), np.array([u for _, u in LASH_W])
NS, NE, NL = len(OF), len(DIRS), len(LASH_V)

# glasses: the left half of a frame and what is in it, hung on where the eyes, the bridge of the nose and the ears are
_z = np.where(np.abs(MIDDLE[ON][:, 0]) < 1e-6)[0]
BRIDGE = ON[_z[np.argmin(np.abs(MIDDLE[ON][_z][:, 1] - 1.6300) + 10 * (MIDDLE[ON][_z][:, 2] < 0.07))]]
ANVIL = ON[np.argmin(np.linalg.norm(MIDDLE[ON] - [0.076, 1.640, -0.012], axis=1))]
RIM = 20
_t = np.arange(RIM) / RIM * 2 * np.pi
_e = lambda v, p: np.sign(v) * np.abs(v) ** p
RIM_X, RIM_Y = _e(np.cos(_t), 0.72) * 0.0245, _e(np.sin(_t), 0.72) * 0.0185 - 0.0035 * np.cos(_t) ** 2 * (np.sin(_t) < 0)
GLASS_T = []
for i in range(RIM):  # four rings: before and behind, outer and inner; then the lens
    j = (i + 1) % RIM
    for a, b in ((0, 1), (1, 3), (3, 2), (2, 0)):
        p, q, r_, s_ = a * RIM + i, a * RIM + j, b * RIM + i, b * RIM + j
        GLASS_T += [[p, r_, q], [q, r_, s_]]
_n = 4 * RIM
GLASS_T += [[_n, _n + 1 + i, _n + 1 + (i + 1) % RIM] for i in range(RIM)]
_n += 1 + RIM
_box = lambda k: [t for a, b in ((0, 1), (1, 2), (2, 3), (3, 0)) for t in ([k + a, k + 4 + a, k + b], [k + b, k + 4 + a, k + 4 + b])]
GLASS_T += _box(_n) + _box(_n + 8) + _box(_n + 12)
GLASS_T = np.array(GLASS_T)


def specs(P):
    e, _ = ball(P)
    z = P[BRIDGE][2] + 0.0045
    ear = P[ANVIL]
    o = []
    for grow, dz in ((1, 0), (0.905, 0), (1, -0.0028), (0.905, -0.0028)):
        o.append(np.stack([0.0335 * 0.4 + e[0] * 0.6 + RIM_X * grow, e[1] - 0.0015 + RIM_Y * grow, z + dz - 0.0045 * ((RIM_X + 0.0245) / 0.049) ** 2], 1))
    mid = (o[1] + o[3]) / 2
    o += [mid.mean(0, keepdims=True), mid]
    bar = lambda c, w, h: np.array([[c[0], c[1] + h, c[2] + w], [c[0], c[1] - h, c[2] + w], [c[0], c[1] - h, c[2] - w], [c[0], c[1] + h, c[2] - w]])
    x0, x1 = o[0][:, 0].min(), o[0][:, 0].max()
    y = e[1] + 0.0055
    o += [bar([0, y + 0.001, z + 0.0015], 0.0012, 0.0014), bar([x0 + 0.002, y, z - 0.001], 0.0012, 0.0014)]  # over the nose
    side = lambda c: np.array([[c[0], c[1] + 0.0020, c[2]], [c[0], c[1] - 0.0020, c[2]], [c[0] - 0.0018, c[1] - 0.0020, c[2] - 0.0003], [c[0] - 0.0018, c[1] + 0.0020, c[2] - 0.0003]])
    out = max(ear[0] - 0.002, x1 + 0.004)
    o += [side([x1 - 0.001, y, z - 0.004]), side([out, y + 0.001, z - 0.022]), side([out + 0.0005, ear[1] + 0.004, ear[2] - 0.006])]
    return np.concatenate(o)


NG = len(specs(MIDDLE))


def points(P, rest=None):
    """What is kept of a whole head; or, with `rest`, what is kept of a change to it."""
    if rest is None:
        c, r = ball(P)
        return np.concatenate([P[OF], c + DIRS * r, P[LASH_V], specs(P)])
    return points(rest + P) - points(rest)


# ------------------------------------------------------------------------------------------------ how people differ

corner_names = [(r, g, a, b) for r in RACES for g in SEXES for a in AGES for b in BUILDS]
CP = np.array([points(corners[k]) for k in corner_names])
LP = np.array([points(d, MIDDLE) for d in luck])
AP = np.array([points(d, MIDDLE) for d in acts])


def share(family, male, years, heavy):
    """How much of each corner somebody is. The same sums are in viewer/src/person-kit.ts."""
    y = np.clip(years, 1, 90)
    age = np.interp(y, [1, 10], [1, 0]), np.interp(y, [1, 10, 25], [0, 1, 0]), np.interp(y, [10, 25, 90], [0, 1, 0]), np.interp(y, [25, 90], [0, 1])
    lo, hi = np.clip((0.2 - heavy) / 0.4, 0, 1), np.clip((heavy - 0.2) / 0.8, 0, 1)
    return np.array([family[i] * (male if g == 0 else 1 - male) * age[a] * (lo, 1 - lo - hi, hi)[b] for i in range(3) for g in range(2) for a in range(4) for b in range(3)])


N = 4000
crowd = np.zeros((N, len(corner_names))), np.zeros((N, len(LUCK)))
for i in range(N):
    f = rng.dirichlet([0.35, 0.35, 0.35])
    years = rng.uniform(2.5, 14) if rng.random() < 0.14 else 14 + 74 * rng.random() ** 1.25
    crowd[0][i] = share(f, np.clip(rng.integers(2) * 0.8 + 0.2 * rng.random(), 0, 1), years, rng.normal(0.25, 0.3))
    crowd[1][i] = np.clip(rng.normal(0, 1, len(LUCK)) * [s for *_, s in LUCK], -1, 1)
MEAN = np.tensordot(crowd[0].mean(0), CP, 1) + np.tensordot(crowd[1].mean(0), LP, 1)
# what one looks at in a face counts for more than how wide the neck is
care = 0.35 + 1.0 * smooth(1.50, 1.54, MEAN[:, 1]) * smooth(0.0, 0.05, MEAN[:, 2])
care += 1.3 * bell(np.abs(MEAN[:, 0]), 0.031, 0.022) * bell(MEAN[:, 1], EYE_Y, 0.016) * (MEAN[:, 2] > 0.03) + 1.0 * bell(MEAN[:, 0], 0, 0.028) * bell(MEAN[:, 1], 1.575, 0.028) * (MEAN[:, 2] > 0.03)
G = np.concatenate([CP - MEAN, LP]) * care[None, :, None]
G = G.reshape(len(G), -1)
C = np.concatenate(crowd, 1)
C0 = C - C.mean(0)
X = C0 @ G
U_, S_, Vh = np.linalg.svd(X - X.mean(0), full_matrices=False)
print("of all there is to see, the shapes hold", np.round(np.cumsum(S_ ** 2)[[3, 7, 11, 15, 19, 23, WAYS - 1]] / np.sum(S_ ** 2), 4))
B = Vh[:WAYS]
A = G @ B.T  # how much of each shape a corner or a stroke of luck brings
lim = np.percentile(np.abs(C @ A), 99.9, axis=0) * 1.15
MORPH = (B * lim[:, None]).reshape(WAYS, -1, 3) / care[None, :, None]
A = A / lim
MORPH = np.concatenate([MORPH, AP])
err = np.linalg.norm(((C @ np.concatenate([CP - MEAN, LP]).reshape(len(A), -1))[:200] - (C @ A)[:200] @ MORPH[:WAYS].reshape(WAYS, -1)).reshape(200, -1, 3), axis=2)
print(f"a point is out by {err.mean() * 1000:.3f} mm, at most {err.max() * 1000:.2f}")
head = lambda w: MEAN + np.tensordot(w, MORPH[: len(w)], 1)

# ------------------------------------------------------------------------------------------------ three levels of one mesh

whole = lambda P: np.concatenate([P, P * [-1, 1, 1]])
both = lambda T, n: np.concatenate([T, T[:, ::-1] + n])
SHAPES = [MEAN] + [CP[corner_names.index(k)] for k in [("african", "male", "young", "averageweight"), ("asian", "female", "young", "averageweight"), ("caucasian", "male", "old", "averageweight"), ("asian", "male", "child", "averageweight")]] + [MEAN + MORPH[WAYS], MEAN + MORPH[WAYS + 2]]
M = MEAN[:NS]
of_v = {}
for i, v in enumerate(OF):
    of_v.setdefault(v, []).append(i)
seam = np.array([len(of_v[v]) > 1 for v in OF])
edges = {}
for t in T:
    for a, b in ((0, 1), (1, 2), (2, 0)):
        e = tuple(sorted((OF[t[a]], OF[t[b]])))
        edges[e] = edges.get(e, 0) + 1
rim = {v for e, n in edges.items() if n == 1 for v in e}
line = np.array([1 if abs(V[v][0]) < 1e-6 else 3 if v in rim else 0 for v in OF])
line[(line == 1) & np.array([v in rim and MEAN[i][1] < 1.47 for i, v in enumerate(OF)])] = 4
ax = np.abs(M[:, 0])
fore = M[:, 2] > 0.03
weight = 0.25 + 1.2 * smooth(0.02, 0.06, M[:, 2]) * smooth(1.70, 1.66, M[:, 1]) + 9 * bell(ax, 0.031, 0.017) * bell(M[:, 1], EYE_Y, 0.010) * fore + 5 * bell(ax, 0, 0.026) * bell(M[:, 1], 1.565, 0.013) * fore + 3 * bell(ax, 0, 0.018) * bell(M[:, 1], 1.592, 0.012) * fore
ear = smooth(0.070, 0.078, ax) * smooth(1.655, 1.645, M[:, 1]) * smooth(1.55, 1.56, M[:, 1])
weight = np.where(ear > 0.5, 0.9, weight)
weight = np.where(np.array([u < 0 for _, u in W]), 0.05, weight)
NEAR = thin(T, np.array([s[:NS] for s in SHAPES]), weight, 2230, seam, line)
# the mouth ends in a wall, or one would see through the head
_e = {(t[a], t[b]) for t in NEAR.tolist() for a, b in ((0, 1), (1, 2), (2, 0))}
_shut = {(OF[a], OF[b]) for a, b in _e}
_rim = sorted((a, b) for a, b in _e if (OF[b], OF[a]) not in _shut and W[a][1] == W[b][1] == -1 and M[a][0] + M[b][0] > 1e-5)
_end = min({i for e in _rim for i in e}, key=lambda i: M[i][0] + 0.01 * M[i][1])
_wall = [[b, a, _end] for a, b in _rim if _end not in (a, b)]
NEAR = np.concatenate([NEAR, _wall, [t[::-1] for t in _wall]])
print("triangles behind the mouth:", 4 * len(_wall), "round", [np.round(M[a] * 1000).astype(int).tolist() for a, _ in _rim])
# further off a seam is not seen: its points are one
first = np.array([of_v[v][0] for v in OF])
T1 = first[NEAR]
T1 = T1[(T1[:, 0] != T1[:, 1]) & (T1[:, 1] != T1[:, 2]) & (T1[:, 0] != T1[:, 2])]
T1 = T1[[not all(W[i][1] in (-1, -2) for i in t) for t in T1]]
w1 = 0.6 + 1.0 * fore + 1.6 * bell(ax, 0.031, 0.02) * bell(M[:, 1], EYE_Y, 0.014) * fore + 1.5 * bell(ax, 0, 0.02) * bell(M[:, 1], 1.58, 0.02) * fore
MID = thin(T1, np.array([s[:NS] for s in SHAPES[:5]]), w1, 108, np.zeros(NS, bool), line)
FAR = thin(MID, np.array([s[:NS] for s in SHAPES[:5]]), w1 * 0 + 1, 24, np.zeros(NS, bool), line)
print("triangles a head:", [len(t) * 2 for t in (NEAR, MID, FAR)])

# only what is used, in an order that keeps neighbours together
flat = np.concatenate([NEAR.ravel(), MID.ravel(), FAR.ravel()])
used, seen = [], set()
for i in flat:
    if i not in seen:
        seen.add(i), used.append(i)
used = np.array(used)
back_ = np.full(NS, -1)
back_[used] = np.arange(len(used))
NEAR, MID, FAR = (back_[t] for t in (NEAR, MID, FAR))
nh = len(used)
order = np.concatenate([used, np.arange(NS, NS + NE + NL + NG)])
MEAN, MORPH = MEAN[order], MORPH[:, order]
eye0, lash0, glass0 = nh, nh + NE, nh + NE + NL


# ------------------------------------------------------------------------------------------------ what is on the skin

SRC, OF = OF[used], OF[used]
UV = np.zeros((len(MEAN), 2))
TAG = np.zeros(len(MEAN))  # 0 skin, 1 inside the mouth, 2 behind the lids
LINE = np.zeros(len(MEAN))  # the edge of the lids, where lashes grow
PLAIN = (0.985, 0.02)  # a corner of the tile with nothing on it
_lids = {v for v, u in W if u == -2}
_lips = {v for v, u in W if u == -1}
for i, w in enumerate(used):
    v, u = W[w]
    UV[i] = tiled(VT[u]) if u >= 0 else PLAIN
    TAG[i] = {-1: 1, -2: 2}.get(u, 0)
    LINE[i] = v in _lids
UV[eye0:lash0] = DIRS[:, :2] * 0.5 + 0.5
_l = VT[LASH_U]
UV[lash0:glass0] = (_l - _l.min(0)) / (_l.max(0) - _l.min(0))
UV[glass0:] = 0.5
TAG[glass0 + 4 * RIM: glass0 + 5 * RIM + 1] = 1  # the lens
MIRROR_V = (2 * V1 - 0.96637) / (V1 - V0)

BIG = whole(MEAN)
BIG_T = both(NEAR, len(MEAN))
_n = len(MEAN)
_same = np.arange(2 * _n)
_same[_n:][np.concatenate([np.abs(MEAN[:nh, 0]) < 1e-6, np.zeros(_n - nh, bool)])] -= _n
_by = {}
for i, v in enumerate(OF):
    _by.setdefault(v, i)
_one = np.concatenate([[_by[v] for v in OF], np.arange(nh, _n)])
_same = np.concatenate([_one, np.where(_same[_n:] < _n, _one, _one + _n)])
N0 = normals(BIG, _same[BIG_T])[_same][:_n]
N0[eye0:lash0] = DIRS / np.linalg.norm(DIRS, axis=1, keepdims=True)
N0[lash0:glass0] = [0, 0.3, 0.95]
N0[glass0:] = normals(MEAN[glass0:], GLASS_T)


def open_sky(P, N, X, T, rays=56, near=0.12):
    """The share of the light all round that reaches points P that face N, past the triangles T of X."""
    k = np.arange(rays) + 0.5
    r, a = np.sqrt(k / rays), np.pi * (1 + 5 ** 0.5) * k
    d0 = np.stack([r * np.cos(a), r * np.sin(a), np.sqrt(1 - r * r)], 1)
    A0, E1, E2 = X[T[:, 0]], X[T[:, 1]] - X[T[:, 0]], X[T[:, 2]] - X[T[:, 0]]
    out = np.zeros(len(P))
    for i, (p, n) in enumerate(zip(P, N)):
        t = np.cross(n, [0, 1, 0] if abs(n[1]) < 0.9 else [1, 0, 0])
        t /= np.linalg.norm(t)
        D = d0 @ np.stack([t, np.cross(n, t), n])
        o = p + n * 0.0006
        s = o - A0
        q = np.cross(s, E1)
        h = np.cross(D[:, None], E2[None])
        det = np.einsum("tk,rtk->rt", E1, h)
        with np.errstate(divide="ignore", invalid="ignore"):
            f = 1 / det
            u = f * np.einsum("tk,rtk->rt", s, h)
            v = f * np.einsum("rk,tk->rt", D, q)
            w = f * np.einsum("tk,tk->t", E2, q)[None]
        hit = (np.abs(det) > 1e-14) & (u >= 0) & (v >= 0) & (u + v <= 1) & (w > 1e-5)
        far = np.where(hit, w, 9).min(1)
        out[i] = np.mean(np.clip(far / near, 0, 1) ** 0.7)
    return out


_solid = both(np.concatenate([NEAR]), _n)
AO = np.ones(_n)
AO[:lash0] = open_sky(MEAN[:lash0], N0[:lash0], BIG, np.concatenate([_solid, both(EYE_T + eye0, _n)]))
print("open sky, a tenth, half and nine tenths of the points:", np.percentile(AO[:nh], [10, 50, 90]).round(2))


def drawn(uv, T, val, size):
    """A picture of a value given at the points of triangles that lie at uv (0..1, down)."""
    w, h = size
    im, hit = np.zeros((h, w, val.shape[1])), np.zeros((h, w), bool)
    q = uv * [w, h]
    for t in T:
        (x0, y0), (x1, y1), (x2, y2) = q[t]
        a = (x1 - x0) * (y2 - y0) - (x2 - x0) * (y1 - y0)
        if abs(a) < 1e-9 or max(x0, x1, x2) - min(x0, x1, x2) > w * 0.5:
            continue
        X0, X1, Y0, Y1 = max(int(min(x0, x1, x2) - 1), 0), min(int(max(x0, x1, x2) + 2), w), max(int(min(y0, y1, y2) - 1), 0), min(int(max(y0, y1, y2) + 2), h)
        if X0 >= X1 or Y0 >= Y1:
            continue
        gx, gy = np.meshgrid(np.arange(X0, X1) + 0.5, np.arange(Y0, Y1) + 0.5)
        b1, b2 = ((gx - x0) * (y2 - y0) - (x2 - x0) * (gy - y0)) / a, ((x1 - x0) * (gy - y0) - (gx - x0) * (y1 - y0)) / a
        ok = (b1 >= -0.02) & (b2 >= -0.02) & (b1 + b2 <= 1.02)
        v = val[t[0]] * (1 - b1 - b2)[..., None] + val[t[1]] * b1[..., None] + val[t[2]] * b2[..., None]
        im[Y0:Y1, X0:X1][ok] = v[ok]
        hit[Y0:Y1, X0:X1] |= ok
    return im, hit


FT_ = np.array([[(f[i], t[i]) for i in tri] for f, t in FACE if sheet(t) == 0 for tri in ((0, 1, 2), (0, 2, 3))])
_x = np.zeros((len(VT), 4))
_x[FT_[..., 1].ravel(), :3] = MIDDLE[FT_[..., 0].ravel()]
_x[FT_[..., 1].ravel(), 3] = skull_share(MIDDLE)[FT_[..., 0].ravel()]
WHERE, ON_FACE = drawn(tiled(VT), FT_[..., 1], _x, TILE)
px, py, pz = np.abs(WHERE[..., 0]), WHERE[..., 1], WHERE[..., 2]
lin = lambda c: np.where(c <= 0.04045, c / 12.92, ((c + 0.055) / 1.055) ** 2.4)


def tile_of(im):
    w, h = im.size
    return im.resize(TILE, Image.LANCZOS, box=(U0 * w, (1 - V1) * h, U1 * w, (1 - V0) * h))


def blurred(a, s, w):
    k = ndimage.gaussian_filter(w.astype(float), s) + 1e-6
    return np.stack([ndimage.gaussian_filter(a[..., c] * w, s) / k for c in range(a.shape[-1])], -1)


cheek = ON_FACE & (pz > 0.03) & (py > 1.57) & (py < 1.67) & ((px > 0.02) | (py > 1.655))
SKINS = [("young", "male"), ("young", "female"), ("old", "male"), ("old", "female")]
sheets, lips = [], 0
# where hair grows below the skull that is everybody's: before the ear, and the nape
_a = np.degrees(np.arctan2(px, pz - HEAD_Z))
grown = ndimage.gaussian_filter(np.where(ON_FACE, smooth(1.600, 1.622, py) * smooth(66, 76, _a) * smooth(97, 90, _a) + smooth(1.535, 1.560, py) * smooth(122, 138, _a), 0), 3)
for age, sex in SKINS:
    c = lin(np.asarray(tile_of(Image.open(PACK / f"skins/{age}_caucasian_{sex}/{age}_lightskinned_{sex}_diffuse.png").convert("RGB")), float) / 255)
    c = c / np.median(c[cheek], 0)
    # the light it was photographed in goes; what is left is the skin's own
    wide = blurred(c, 40, ON_FACE)
    c = c / (wide.mean(-1, keepdims=True) ** 0.40 * wide ** 0.55)
    c = c / np.median(c[ON_FACE & (WHERE[..., 3] < 0.05) & (pz > 0.02) & (py > 1.56)], 0)
    # and on the forehead, which goes over into skin with nothing on it, more of it still
    c = c / blurred(c, 11, ON_FACE) ** (0.85 * smooth(1.648, 1.664, py) * smooth(0.02, 0.05, pz))[..., None]
    if age == "young":
        red = c[..., 0] / np.maximum(c[..., 1], 1e-3)
        lips = lips + red / 2
    s_ = WHERE[..., 3:]
    fine = c / np.maximum(blurred(c, 5, ON_FACE), 1e-3)
    s_ = np.maximum(s_, grown[..., None])
    c = c * (1 - s_) + (1 + 0.14 * (fine - 1)) * s_  # no roots of anybody's hair
    # past the edge of the skin, at the mouth and between the lids, it goes on as at the edge
    c = c[tuple(ndimage.distance_transform_edt(~ndimage.binary_erosion(ON_FACE, iterations=3), return_distances=False, return_indices=True))]
    sheets.append(c)
_m = bell(px, 0, 0.030) * bell(py, 1.560, 0.017) * (pz > 0.05)
lips = smooth(1.12, 1.42, ndimage.gaussian_filter(lips, 1.0)) * smooth(0.25, 0.5, _m) * ON_FACE


def brow(n):
    """The hairs of a pair of brows, where they lie on the face."""
    to = {v: u for v, u in FT_.reshape(-1, 2)}
    B_, on = [], False
    for line in open(PACK / f"eyebrows/{n}/{n}.mhclo"):
        s = line.split()
        if s[:1] == ["verts"]:
            on = True
        elif on and len(s) >= 6:
            i, w = [int(q) for q in s[:3]], [float(q) for q in s[3:6]]
            B_.append(sum(tiled(VT[to[a]]) * b for a, b in zip(i, w)))
        elif on and s and not s[0][0].isdigit():
            break
    vt, tri = [], []
    for line in open(PACK / f"eyebrows/{n}/{n}.obj"):
        s = line.split()
        if s[:1] == ["vt"]:
            vt.append([float(s[1]), 1 - float(s[2])])
        elif s[:1] == ["f"]:
            q = [[int(k) - 1 for k in p.split("/")[:2]] for p in s[1:]]
            tri += [[q[0], q[i], q[i + 1]] for i in range(1, len(q) - 1)]
    tri = np.array(tri)
    uv, val = np.array(B_)[tri[..., 0].ravel()], np.array(vt)[tri[..., 1].ravel()]
    at_, hit = drawn(uv, np.arange(len(uv)).reshape(-1, 3), val, (TILE[0] * 2, TILE[1] * 2))
    a = np.asarray(Image.open(PACK / f"eyebrows/{n}/{n}.png").convert("RGBA"), float)[..., 3] / 255
    v = ndimage.map_coordinates(a, [at_[..., 1] * a.shape[0] - 0.5, at_[..., 0] * a.shape[1] - 0.5], order=1) * hit
    return v.reshape(TILE[1], 2, TILE[0], 2).mean((1, 3))


brows = np.maximum(brow("eyebrow002"), 0.8 * brow("eyebrow001"))
# they were drawn for a frown: the ends by the nose go up, the others down
_y = -np.gradient(py, axis=1)[ON_FACE & (np.abs(py - 1.65) < 0.012) & (px > 0.01) & (px < 0.05)]  # the face lies on its side in the picture
_by = np.interp(px, [0.008, 0.024, 0.036, 0.054], [0.0020, 0.0006, 0.0, -0.0018]) / np.median(_y)
brows = ndimage.map_coordinates(brows, [np.broadcast_to(np.arange(TILE[1])[:, None], (TILE[1], TILE[0])), np.arange(TILE[0]) + _by], order=1)
# a beard: under the nose, round the mouth, over the jaw and a little way down the neck
line_ = np.interp(px, [0, 0.026, 0.045, 0.060, 0.070, 0.078], [1.578, 1.577, 1.563, 1.572, 1.598, 1.640])
beard = smooth(0.004, -0.006, py - line_) * smooth(1.500, 1.520, py) * smooth(-0.022, -0.006, pz) * (1 - smooth(0.076, 0.082, px))
beard *= 1 - 0.75 * bell(px, 0, 0.0030) * smooth(1.565, 1.570, py) - 0.55 * bell(px, 0.018, 0.008) * bell(py, 1.545, 0.004)
beard = np.clip(ndimage.gaussian_filter(beard * ON_FACE, 1.2) - ndimage.gaussian_filter(lips, 1.0) * 1.2, 0, 1)


# ------------------------------------------------------------------------------------------------ hands

BIND = json.load(open(DATA / "rigs/standard/weights.default.json"))["weights"]


def pull(bone):
    w = np.zeros(len(V))
    for v, k in BIND.get(bone, []):
        w[v] = k
    return w


joint = lambda n: V[group(f"joint-l-{n}")].mean(0)
unit_ = lambda v: v / np.linalg.norm(v)


def turned(axis, a):
    x, y, z = unit_(np.asarray(axis, float))
    K = np.array([[0, -z, y], [z, 0, -x], [-y, x, 0]])
    return np.eye(3) + np.sin(a) * K + (1 - np.cos(a)) * K @ K


HAND = [(f, t) for f, t in SKIN if V[f][:, 0].min() > 3.8]
_wrist = joint("hand")
_knuckles = [joint(f"finger-{k}-1") for k in (2, 3, 4, 5)]
_d = unit_((_knuckles[1] + _knuckles[2]) / 2 - _wrist)  # down the fingers
_f = _knuckles[0] - _knuckles[3]
_f = unit_(_f - _d * (_f @ _d))  # toward the thumb
_s = np.cross(_d, _f)  # out of the back, for the left hand as for the page: down x thumb
if _s @ (V[np.unique([v for f, _ in HAND for v in f])].mean(0) - joint("finger-1-4")) < 0:
    _s = -_s
HSCALE = 0.0985
local = lambda P: (P - _wrist) @ np.stack([_d, _f, _s], 1) * HSCALE
HV = sorted({v for f, _ in HAND for v in f})
hid = {v: i for i, v in enumerate(HV)}
HT = triangles([([hid[v] for v in f], t) for f, t in HAND])[0]
H0 = local(V[HV])
J = {(k, i): local(joint(f"finger-{k}-{i}")) for k in range(1, 6) for i in range(1, 5)}
HW = np.array([[pull(f"finger{k}-{i}.L")[HV] for i in (1, 2, 3)] for k in range(1, 6)])
HW = HW / np.maximum(HW.sum((0, 1)) + pull("wrist.L")[HV] + sum(pull(f"metacarpal{k}.L")[HV] for k in (1, 2, 3, 4)) + pull("lowerarm02.L")[HV], 1e-6)


def posed(bend, lean, thumb):
    """A hand with its fingers bent. Radians, for the four fingers: at their three joints, and how far they lean toward the thumb once laid side by
    side. The thumb: toward the first finger, across the palm, and at its own two joints."""
    move = np.zeros_like(H0)
    for k in range(1, 6):
        R, t = np.eye(3), np.zeros(3)
        apart = np.arctan2(J[k, 4][1] - J[k, 1][1], J[k, 4][0] - J[k, 1][0])
        for i in (1, 2, 3):
            if k == 1:
                turn = turned([1, 0, 0], -thumb[1]) @ turned([0, 0, 1], -thumb[0]) if i == 1 else turned([0.35, -0.35, -0.87], thumb[i])
            elif i == 1:
                turn = turned([0, 1, 0], bend[k - 2][0]) @ turned([0, 0, 1], lean[k - 2] - apart)
            else:
                turn = turned([-np.sin(apart), np.cos(apart), 0], bend[k - 2][i - 1])
            p = R @ J[k, i] + t  # joints turn about where they have got to
            R = R @ turn
            t = p - R @ J[k, i]
            move += HW[k - 1, i - 1][:, None] * (H0 @ R.T + t - H0)
    out = H0 + move
    # the wrist is an ellipse as wide as the arm's end
    d = out[:, 0]
    m = smooth(0.030, -0.004, d)[:, None]
    a = np.arctan2(out[:, 2] / 0.0195, (out[:, 1] - 0.002) / 0.0275)
    ring_ = np.stack([np.maximum(d, -0.012), 0.002 + np.cos(a) * 0.0272, np.sin(a) * 0.0192], 1)
    return out * (1 - m) + ring_ * m


# as viewer/src/person-body.ts names them
POSES = {
    "easy": ([[0.22, 0.35, 0.20], [0.30, 0.42, 0.24], [0.36, 0.48, 0.26], [0.40, 0.50, 0.28]], [0.05, 0.01, -0.03, -0.08], [0.42, 0.15, 0.15, 0.20]),
    "phone": ([[0.02, 0.14, 0.10], [0.04, 0.14, 0.12], [0.08, 0.18, 0.14], [0.20, 0.42, 0.30]], [0.12, 0.03, -0.06, -0.16], [0.12, 0.34, 0.25, 0.35]),
    "fist": ([[0.85, 1.35, 0.75], [0.95, 1.35, 0.75], [1.05, 1.35, 0.75], [1.15, 1.30, 0.70]], [0.02, 0, -0.02, -0.04], [0.35, 0.75, 0.45, 0.50]),
    "flat": ([[0.02, 0.06, 0.03], [0.03, 0.06, 0.03], [0.03, 0.06, 0.03], [0.03, 0.08, 0.04]], [0.09, 0.02, -0.05, -0.14], [0.20, 0, 0, 0]),
    "point": ([[0.05, 0.12, 0.06], [0.95, 1.35, 0.75], [1.05, 1.35, 0.75], [1.15, 1.30, 0.70]], [0.02, 0, -0.02, -0.04], [0.40, 0.70, 0.45, 0.60]),
}
near_arm = H0[:, 0] > -0.012
HT = HT[near_arm[HT].any(1)]
HP = np.array([posed(*p) for p in POSES.values()])


def rimmed(T, n):
    e = {}
    for t in T:
        for a, b in ((0, 1), (1, 2), (2, 0)):
            k = tuple(sorted((t[a], t[b])))
            e[k] = e.get(k, 0) + 1
    r = np.zeros(n, int)
    r[[v for k, c in e.items() if c == 1 for v in k]] = 3
    return r


def packed(T, *more):
    """Only the points that triangles use."""
    u, i = np.unique(T, return_inverse=True)
    return i.reshape(T.shape), *(m[u] for m in more)


tips = smooth(0.11, 0.15, H0[:, 0])
HN = thin(HT, HP, 0.7 + 0.8 * tips, 620, np.zeros(len(H0), bool), rimmed(HT, len(H0)))
HM = thin(HN, HP, np.ones(len(H0)), 26, np.zeros(len(H0), bool), rimmed(HT, len(H0)))
_u = np.unique(HN)
_i = np.full(len(H0), -1)
_i[_u] = np.arange(len(_u))
# where along its finger a point is, for nails and knuckles: across it in half widths, metres from its tip; and how near a joint
HUV, HLINE = np.zeros((len(H0), 2)), np.zeros(len(H0))
HUV[:, 1] = 1
for k in range(1, 6):
    on = HW[k - 1].sum(0) > 0.5
    ax_ = unit_(J[k, 4] - J[k, 3])
    end = (H0[HW[k - 1, 2] > 0.5] @ ax_).max()
    up = unit_(np.array([0, 0, 1.0]) - ax_ * ax_[2]) if k > 1 else unit_(np.cross(ax_, np.cross([0.25, 0.75, 0.62], ax_)))
    out_ = np.cross(up, ax_)
    q = H0 - J[k, 3]
    HUV[on, 0] = np.clip((q @ out_)[on] / 0.0085, -1.5, 1.5)
    n_ = normals(H0, HT)
    HUV[on, 1] = np.where((n_ @ up)[on] > 0.05, end - (H0 @ ax_)[on], 1)
    for i in (2, 3):
        HLINE[on] += bell(np.linalg.norm(H0[on] - J[k, i], axis=1), 0.004, 0.006)
# down, toward the thumb and out of the back are left-handed axes: what winds outward in the world winds inward in these
HANDS = [(P[_u], n[_u], open_sky(P[_u], n[_u], P, HN, near=0.05)) for P in HP for n in [-normals(P, HT)]]
HN, HM = _i[HN], _i[HM]
HUV, HLINE, HD = HUV[_u], np.clip(HLINE[_u], 0, 1), H0[_u][:, 0]
print("a hand:", len(HN), "and", len(HM), "triangles,", len(_u), "points")

# ------------------------------------------------------------------------------------------------ feet

FOOT = [(f, t) for f, t in SKIN if VT[t][:, 0].min() > 0.197 and VT[t][:, 0].max() < 0.367 and VT[t][:, 1].max() < 0.170]
FV = sorted({v for f, _ in FOOT for v in f})
fid = {v: i for i, v in enumerate(FV)}
FTRI = triangles([([fid[v] for v in f], t) for f, t in FOOT])[0]
P = V[FV]
_a = joint("ankle")
_way = (joint("toe-2-1") + joint("toe-3-1")) / 2 - _a
_yaw = np.arctan2(_way[0], _way[2]) + 0.04
P = (P - _a) @ np.array([[np.cos(_yaw), 0, np.sin(_yaw)], [0, 1, 0], [-np.sin(_yaw), 0, np.cos(_yaw)]])
P = P * (0.252 / np.ptp(P[P[:, 1] < 0][:, 2]))
P[:, 1] -= P[:, 1].min()
P[:, 2] += -0.064 - P[:, 2].min()
P[:, 0] -= 0.003
# the leg's own end is x 0.032, ahead 0.037, behind 0.038 (person-form.ts, LEGS); the foot comes out of it a little below that
_t = np.arctan2(P[:, 0], P[:, 2])
_leg = lambda y: 1 / np.sqrt((np.sin(_t) / 0.0335) ** 2 + (np.cos(_t) / np.where(np.cos(_t) > 0, np.interp(y, [0.07, 0.11, 0.16], [0.045, 0.0375, 0.036]), 0.0385)) ** 2)
_k = smooth(0.062, 0.084, P[:, 1])
R = np.hypot(P[:, 0], P[:, 2])
R2 = R * (1 - _k) + _leg(P[:, 1]) * np.interp(P[:, 1], [0.070, 0.082, 0.096, 0.115], [1.03, 1.0, 0.88, 0.70]) * _k
P[:, [0, 2]] *= (R2 / np.maximum(R, 1e-6))[:, None]
keep_ = P[:, 1] < 0.125
FTRI = FTRI[keep_[FTRI].all(1)]
F0 = P
FN = thin(FTRI, F0[None], 0.6 + 1.6 * smooth(0.10, 0.14, F0[:, 2]), 470, np.zeros(len(F0), bool), rimmed(FTRI, len(F0)))
_u = np.unique(FN)
FNORM = normals(F0, FTRI)
# where it goes up into the leg it is lit as the leg is
_o = np.stack([np.sin(_t), np.full(len(F0), 0.05), np.cos(_t)], 1)
_k = smooth(0.055, 0.082, F0[:, 1])[:, None]
FNORM = FNORM * (1 - _k) + _o * _k
FNORM /= np.linalg.norm(FNORM, axis=1, keepdims=True)
FUV = np.ones((len(F0), 2))
for k in range(1, 6):  # nails again
    w = pull(f"toe{k}-{2 if k == 1 else 3}.L")[FV]
    on = (w > 0.45) & (F0[:, 2] > 0.1)
    tip, mid = F0[on][:, 2].max(), (F0[on][:, 0].min() + F0[on][:, 0].max()) / 2
    FUV[on, 0] = np.clip((F0[on][:, 0] - mid) / (0.0125 if k == 1 else 0.0070), -1.5, 1.5)
    FUV[on, 1] = np.where(FNORM[on][:, 1] > 0.1, tip - F0[on][:, 2], 1) * (0.62 if k == 1 else 1)
FAO = np.maximum(open_sky(F0[_u], FNORM[_u], F0, FN, near=0.06), smooth(0.060, 0.090, F0[_u][:, 1]))
_i = np.full(len(F0), -1)
_i[_u] = np.arange(len(_u))
FN, F0, FNORM, FUV = _i[FN], F0[_u], FNORM[_u], FUV[_u]
print("a foot:", len(FN), "triangles,", len(F0), "points; it is", np.ptp(F0, 0).round(3))


# ------------------------------------------------------------------------------------------------ locks of hair, root at the top: eight strips, 128 pixels wide

SW, SH = 128, 512


def lock(kind, n, seed):
    """One lock seen flat: red how much of it covers what is behind, green how light each hair is."""
    r = np.random.default_rng(seed)
    cover, shade = np.zeros((SH * 2, SW * 2)), np.zeros((SH * 2, SW * 2))
    yy = np.arange(SH * 2)
    v = yy / (SH * 2)
    xs = np.arange(SW * 2) + 0.5
    for i in np.argsort(r.random(n)):
        c = r.normal(0, 0.23)
        end = np.clip(r.normal(0.90, 0.09) - 0.35 * abs(c) ** 1.5, 0.35, 0.995)
        ph, amp, dark = r.random() * 6.28, r.random(), 0.45 + 0.55 * r.random()
        if kind == "straight":
            x = c * (1.45 - 0.75 * v ** 1.5) + 0.02 * np.sin(v * 5 + ph) + 0.05 * (r.random() - 0.5) * v
            w = 1.9 + 1.6 * r.random()
        elif kind == "wavy":
            x = c * (1.35 - 0.6 * v) + 0.10 * np.sin(v * 15 + ph * 0.25) + 0.03 * np.sin(v * 31 + ph)
            w = 1.9 + 1.6 * r.random()
        elif kind == "curl":
            f = 24 + 9 * r.random()
            x = c * 1.25 + (0.11 + 0.08 * amp) * np.sin(v * f + ph)
            w = 2.2 + 1.6 * r.random()
        else:  # coils too tight to follow
            f = 60 + 50 * r.random()
            x = c * (1.35 - 0.4 * v) + (0.09 + 0.05 * amp) * np.sin(v * f + ph) + 0.05 * np.sin(v * 13 + ph * 3)
            w = 2.4 + 1.4 * r.random()
        w = w * np.clip((end - v) / 0.22, 0, 1) ** 0.6
        light = dark * (1 if kind == "straight" else 0.78 + 0.22 * np.cos(v * (15 if kind == "wavy" else 28) + ph))
        X = (x + 0.5) * SW * 2
        d = np.abs(xs[None] - X[:, None])
        a = np.clip(w[:, None] + 0.5 - d, 0, 1)
        body = np.sqrt(np.clip(1 - (d / np.maximum(w, 0.3)[:, None]) ** 2, 0, 1)) * 0.35 + 0.65
        shade = shade * (1 - a) + a * ((light * np.ones(len(v)))[:, None] * body)
        cover = np.maximum(cover, a)
    side = smooth(0, 0.05, xs / (SW * 2)) * smooth(1, 0.95, xs / (SW * 2))
    return np.stack([cover * side, shade], -1).reshape(SH, 2, SW, 2, 2).mean((1, 3))


def plait():
    """A braid: three strands over and under."""
    v, u = np.meshgrid((np.arange(SH) + 0.5) / SH, (np.arange(SW) + 0.5) / SW * 2 - 1, indexing="ij")
    best, shade = np.full(u.shape, -1.0), np.zeros(u.shape)
    for k in range(3):
        t = v * 9 * 2 * np.pi + k * 2 * np.pi / 3
        x, z = 0.30 * np.sin(t), np.sin(2 * t)
        d = (u - x) / 0.27
        h = np.where(np.abs(d) < 1, z + np.sqrt(np.clip(1 - d * d, 0, 1)), -9)
        hair = 0.72 + 0.28 * np.sin(d * 14 + v * 40)
        shade = np.where(h > best, (0.35 + 0.65 * np.sqrt(np.clip(1 - d * d, 0, 1))) * hair, shade)
        best = np.maximum(best, h)
    return np.stack([(best > -0.9) * 1.0, shade], -1)


strips = [lock("straight", 95, 1), lock("straight", 70, 2), lock("straight", 48, 3), lock("wavy", 80, 4), lock("wavy", 55, 5), lock("curl", 75, 6), lock("coil", 90, 7), plait()]
locks = np.concatenate([np.concatenate(strips[:4], 1), np.concatenate(strips[4:], 1)], 0)
# what is not hair takes the colour of the hair beside it, so that edges do not go dark
for c in (0, 512):
    for r_ in range(4):
        q = locks[c:c + SH, r_ * SW:(r_ + 1) * SW]
        k = q[..., 0]
        g = ndimage.gaussian_filter(q[..., 1] * k, 6) / (ndimage.gaussian_filter(k, 6) + 1e-3)
        q[..., 1] = np.where(k > 0.02, q[..., 1], g)


# ------------------------------------------------------------------------------------------------ into one file

OUT.mkdir(parents=True, exist_ok=True)
parts, doc = [], {"parts": {}}


def put(name, a, kind):
    a = np.asarray(a).astype({"f4": "<f4", "i2": "<i2", "u2": "<u2", "i1": "i1", "u1": "u1"}[kind])
    doc["parts"][name] = [sum(map(len, parts)), kind, list(a.shape)]
    raw = a.tobytes()
    parts.append(raw + b"\0" * (-len(raw) % 4))


def steps(a):
    """Differences from one point to the next, which pack better, along the last axis; whole numbers that go round at the end."""
    return np.diff(a, axis=-1, prepend=0)


n8 = lambda n: np.round(np.clip(n, -1, 1) * 127)
u8 = lambda x: np.round(np.clip(x, 0, 1) * 255)
u16 = lambda x: np.round(np.clip(x, 0, 1) * 65535)
POS = 8000  # to the metre: an eighth of a millimetre
doc |= {"head": nh, "eye": eye0, "lash": lash0, "glass": glass0, "points": len(MEAN), "ways": WAYS, "mirror": MIRROR_V, "metre": POS,
        "corners": [list(RACES), list(SEXES), list(AGES), list(BUILDS)], "luck": [[n, s] for n, _, _, s in LUCK], "poses": list(POSES)}
put("at", steps(np.round((MEAN - [0, 1.5, 0]) * POS).T), "i2")
put("facing", steps(n8(N0).T.astype(int)), "i1")
put("uv", steps(u16(UV).T.astype(int)), "u2")
put("sky", u8(AO), "u1")
put("tag", TAG, "u1")
put("line", u8(LINE), "u1")
_b = np.zeros(len(MEAN))
_b[:nh] = ndimage.map_coordinates(ndimage.gaussian_filter(beard, 3), [UV[:nh, 1] * TILE[1], UV[:nh, 0] * TILE[0]], order=1) * (TAG[:nh] == 0)
put("beard", u8(_b), "u1")
put("one", _one[:nh], "u2")
size_ = np.abs(MORPH).max((1, 2))
put("size", size_, "f4")
put("ways", steps(np.round(MORPH / size_[:, None, None] * 127).astype(int).transpose(0, 2, 1)), "i1")
put("who", A, "f4")
_run = lambda T: np.asarray(T).ravel()
put("near", np.concatenate([_run(NEAR), _run(EYE_T + eye0), _run(LASH_T + lash0), _run(GLASS_T + glass0)]), "u2")
doc["near"] = [NEAR.size, EYE_T.size, LASH_T.size, GLASS_T.size]
put("mid", _run(MID), "u2")
put("far", _run(FAR), "u2")
put("handAt", steps(np.round(np.array([P for P, *_ in HANDS]) * POS).transpose(0, 2, 1)), "i2")
put("handFacing", steps(np.array([n8(n) for _, n, _ in HANDS]).transpose(0, 2, 1).astype(int)), "i1")
put("handSky", [u8(a) for *_, a in HANDS], "u1")
put("handUv", np.round(np.clip(np.concatenate([HUV * [0.5, 20], HLINE[:, None], HD[:, None] * 5], 1), -1, 1).T * 32000), "i2")
put("handNear", _run(HN), "u2")
put("handMid", _run(HM), "u2")
put("footAt", steps(np.round(F0 * POS).T), "i2")
put("footFacing", steps(n8(FNORM).T.astype(int)), "i1")
put("footSky", u8(FAO), "u1")
put("footUv", np.round(np.clip(FUV * [0.5, 20], -1, 1).T * 32000), "i2")
put("footNear", _run(FN), "u2")


def picture(a, q):
    b = BytesIO()
    Image.fromarray(u8(a).astype("uint8")).save(b, "WEBP", quality=q, method=6)
    return b.getvalue()


skin = picture(np.concatenate([np.sqrt(np.clip(c / 2, 0, 1)) for c in sheets], 1), 90)
marks = picture(np.concatenate([np.stack([brows, lips, beard], -1), np.concatenate([locks, locks[..., :1] * 0], -1)], 1), 82)
for n, raw in (("skin", skin), ("marks", marks)):
    doc["parts"][n] = [sum(map(len, parts)), "webp", [len(raw)]]
    parts.append(raw + b"\0" * (-len(raw) % 4))
head_ = json.dumps(doc, separators=(",", ":")).encode()
head_ += b" " * (-len(head_) % 4)
raw = struct.pack("<I", len(head_)) + head_ + b"".join(parts)
f = OUT / "people.bin"
f.write_bytes(gzip.compress(raw, 9, mtime=0))
print({k: v[2] for k, v in doc["parts"].items()})
print(f"{f}: {f.stat().st_size / 1000:.0f} KB; the skin is {len(skin) / 1000:.0f} of it, the marks {len(marks) / 1000:.0f}, the rest {len(gzip.compress(raw[:-len(skin) - len(marks)], 9)) / 1000:.0f}")
