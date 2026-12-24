#!/usr/bin/env python3
"""Hang cloth on the figure in Blender and keep how it lies: the folds that bodies.py puts into bodies.bin.

  python viewer/tools/folds.py OUT [names]     needs Blender as a module (pip install bpy)

Each garment is a plain tube of cloth cut a little too big, held where a body or a seam holds it, and let fall round the
figure of bodies.bin: a robe, a coat, a skirt, a jumper, a sleeve with its arm hanging and bent, a trouser leg standing and
with its knee bent, a shawl, a scarf over a head. OUT gets one NAME.npz each: where every point of the tube came to rest.
Nothing here comes from anywhere but the figure, which is made from CC0 data.
"""
import gzip
import json
import struct
import sys
from pathlib import Path

import bpy
import numpy as np

RAW = gzip.decompress((Path(__file__).resolve().parent.parent / "public" / "people" / "bodies.bin").read_bytes())
_n = struct.unpack("<I", RAW[:4])[0]
DOC = json.loads(RAW[4:4 + _n])
smooth = lambda a, b, x: (lambda t: t * t * (3 - 2 * t))(np.clip((np.asarray(x, float) - a) / (b - a), 0, 1))
lerp = lambda a, b, t: a + (b - a) * t
PI = np.pi


def table(k):
    at, _, shape = DOC["parts"][k]
    return np.cumsum(np.frombuffer(RAW, "<i2", int(np.prod(shape)), 4 + _n + at).reshape(shape).astype(int), -1) / DOC["metre"]


TRUNK, LEG, ARM = table("trunk"), table("leg"), table("arm")
WHO = {"m": 0, "f": 2, "c": 4}


def at(T, rows, y, c):
    rows = np.asarray(rows)
    r = np.interp(y, rows, np.arange(len(rows))) if rows[1] > rows[0] else np.interp(-y, -rows, np.arange(len(rows)))
    i, j = np.minimum(np.floor(r).astype(int), len(rows) - 2), np.floor(c).astype(int)
    v, u = r - i, c - j
    j0, j1 = j % T.shape[1], (j + 1) % T.shape[1]
    return (T[i, j0] * (1 - u) + T[i, j1] * u) * (1 - v) + (T[i + 1, j0] * (1 - u) + T[i + 1, j1] * u) * v


def trunk(f, a, y):
    q = np.abs((a + PI) % (2 * PI) - PI)
    return at(TRUNK[WHO[f]], DOC["rows"], y, np.minimum(q / PI * 24, 23.9999))


legx = lambda y: 0.09 * smooth(0.832, 0.70, y)
leg = lambda f, a, y: at(LEG[WHO[f]], DOC["legRows"], y, (a % (2 * PI)) / (2 * PI) * 28)
arm = lambda f, d, a: at(ARM[WHO[f]], DOC["armRows"], d, (a % (2 * PI)) / (2 * PI) * 20)


def tube(P):
    nr, nc = P.shape[:2]
    return [((r + 1) * nc + c, (r + 1) * nc + (c + 1) % nc, r * nc + (c + 1) % nc, r * nc + c) for r in range(nr - 1) for c in range(nc)]


def put(name, keys, faces, span=None):
    """A mesh that goes through its `keys` between two frames; the viewer's y is up, Blender's z."""
    up = lambda P: np.stack([P[:, 0], -P[:, 2], P[:, 1]], 1)
    keys = [up(np.asarray(k).reshape(-1, 3)) for k in keys]
    me = bpy.data.meshes.new(name)
    me.from_pydata(keys[0].tolist(), [], faces)
    me.update()
    o = bpy.data.objects.new(name, me)
    bpy.context.scene.collection.objects.link(o)
    if len(keys) > 1:
        o.shape_key_add(name="0")
        for i, k in enumerate(keys[1:], 1):
            b = o.shape_key_add(name=str(i))
            b.data.foreach_set("co", k.ravel())
            t = lambda q: span[0] + (span[1] - span[0]) * q / (len(keys) - 1)
            for q, v in ((i - 1, 0), (i, 1), (i + 1, 0)):
                if q < len(keys):
                    b.value = v
                    b.keyframe_insert("value", frame=t(q))
        for c in curves(me.shape_keys.animation_data.action):
            for p in c.keyframe_points:
                p.interpolation = "LINEAR"
    return o


def curves(action):
    try:
        return list(action.fcurves)
    except AttributeError:
        return [c for l in action.layers for s in l.strips for b in s.channelbags for c in b.fcurves]


def hang(cloth, hold, solids, frames, span=None, keep=(), mass=0.25, stiff=12.0, bend=0.6, shrink=0.0, gap=0.005, own=False, faces=None, weight=1.0):
    """The cloth's points after each frame of `keep`. `hold`: how fast each is held, 0 to 1. `solids`: keys and faces."""
    bpy.ops.wm.read_factory_settings(use_empty=True)
    shape = np.asarray(cloth[0]).shape
    o = put("cloth", cloth, faces or tube(np.asarray(cloth[0])), span)
    g = o.vertex_groups.new(name="pin")
    for i, w in enumerate(np.asarray(hold).ravel()):
        if w > 0:
            g.add([i], float(w), "REPLACE")
    m = o.modifiers.new("cloth", "CLOTH")
    s, c = m.settings, m.collision_settings
    s.quality, s.mass, s.air_damping = 8, mass, 2.0
    s.tension_stiffness = s.compression_stiffness = stiff
    s.shear_stiffness, s.bending_stiffness = stiff * 0.4, bend
    s.tension_damping = s.compression_damping = s.shear_damping = 5
    s.vertex_group_mass = "pin"
    s.shrink_min = shrink
    c.collision_quality, c.distance_min, c.use_self_collision, c.self_distance_min = 3, 0.002, own, 0.003
    for k, (keys, fs) in enumerate(solids):
        b = put(f"solid{k}", keys, fs, span)
        b.modifiers.new("hit", "COLLISION")
        b.collision.thickness_outer, b.collision.thickness_inner, b.collision.cloth_friction, b.collision.damping = gap, 0.03, 6, 0.6
    scn, out = bpy.context.scene, []
    scn.gravity = (0, 0, -9.81 * weight)
    scn.frame_start, scn.frame_end = 1, frames
    m.point_cache.frame_start, m.point_cache.frame_end = 1, frames
    for f in range(1, frames + 1):
        scn.frame_set(f)
        if f in keep or f == frames:
            e = o.evaluated_get(bpy.context.evaluated_depsgraph_get())
            q = np.empty(len(e.data.vertices) * 3)
            e.data.vertices.foreach_get("co", q)
            q = q.reshape(-1, 3)
            if not np.isfinite(q).all() or np.abs(q).max() > 4:
                raise RuntimeError("the cloth flew off")
            out.append(np.stack([q[:, 0], q[:, 2], -q[:, 1]], 1).reshape(shape))
    return out


def about(a, r, y, ox=0.0):
    return np.stack([ox + np.sin(a) * r, np.broadcast_to(y, a.shape) * 1.0, np.cos(a) * r], -1)


def solid_trunk(f):
    """The body with its two legs as one."""
    a, y = np.meshgrid(np.arange(72) / 72 * 2 * PI, np.arange(1.50, 0.05, -0.015))
    P = about(a, trunk(f, a, y), y)
    return [([P], tube(P))]


# ---------------------------------------------- what falls from the shoulders or the waist


def falls(f, top, hem, ease, flare, nr, nc=160, tight=0.0, **how):
    a, y = np.meshgrid(np.arange(nc) / nc * 2 * PI, np.linspace(top, hem, nr))
    R = trunk(f, a, y) + ease
    for i in range(1, nr):
        R[i] = np.maximum(R[i], R[i - 1] - 0.02 * (y[i - 1, 0] - y[i, 0]))
    R += flare * ((top - y) / (top - hem)) ** 1.1
    P = about(a, R, y)
    hold = np.zeros_like(a)
    hold[:2] = 1
    if tight:
        # gathered into a band below, and longer than what it covers
        P = P.copy()
        k = (np.arange(nr) >= nr - 3)
        hold[k] = 1
        b = about(a, trunk(f, a, y) + 0.008, y)
        P[k] = b[k]
        E = P.copy()
        E[:, :, 1] = lerp(top, hem + tight, (top - y) / (top - hem))
        return P, hang([P, E], hold, solid_trunk(f), 50, span=(1, 25), **how)[-1]
    return P, hang([P], hold, solid_trunk(f), how.pop("frames", 60), **how)[-1]


ARM_OUT = 0.14
DOWN, OUT_ = np.array([np.sin(ARM_OUT), -np.cos(ARM_OUT), 0]), np.array([np.cos(ARM_OUT), np.sin(ARM_OUT), 0])
SHOULDER = {"m": np.array([0.182, 1.402, -0.015]), "f": np.array([0.163, 1.400, -0.015])}


def turned(P, w, about_, axis, angle):
    """`P` turned round a joint, each point by its share"""
    q, t = P - about_, (w * angle)[..., None]
    return about_ + q * np.cos(t) + np.cross(axis, q) * np.sin(t) + axis * (q @ axis)[..., None] * (1 - np.cos(t))


def sleeve(f, room, long_, bent, nr=120, nc=72, **how):
    """An arm that hangs, then bends at the elbow; the sleeve is longer than the arm by `long_`."""
    joint = SHOULDER[f] + DOWN * 0.30
    axis = np.array([-1.0, 0, 0])

    def ring(d, a, r):
        return SHOULDER[f] + d[..., None] * DOWN + (np.sin(a) * r)[..., None] * OUT_ + (np.cos(a) * r)[..., None] * np.array([0, 0, 1.0])

    a, d = np.meshgrid(np.arange(32) / 32 * 2 * PI, np.linspace(0.0, 0.62, 50))
    S = ring(d, a, arm(f, np.minimum(d, 0.555), a))
    a2, d2 = np.meshgrid(np.arange(nc) / nc * 2 * PI, np.linspace(0.05, 0.552, nr))
    C = ring(d2, a2, arm(f, d2, a2) + lerp(room[0], room[1], smooth(0.05, 0.5, d2)))
    long_ = 1 + long_
    steps = np.linspace(0, bent, 13)
    share = lambda d: smooth(0.235, 0.365, d)
    hold = np.zeros_like(a2)
    hold[:2] = 1
    hold[-2:] = 1
    # the cuff is pushed up a little first: the length that is too much has to lie somewhere
    K = [C]
    for q in steps:
        X = C + DOWN * (-(long_ - 1) * 0.5 * smooth(0.05, 0.55, d2))[..., None]
        K.append(turned(X, share(d2), joint, axis, q))
    sol = [S] + [turned(S, share(d), joint, axis, q) for q in steps]
    n = 90
    straight, last = hang(K, hold, [(sol, tube(S))], n, span=(1, 66), keep=(6,), **how)
    return C, straight, last


def trouser(f, room, long_, bent, nr=150, nc=96, **how):
    joint, axis = np.array([0.09, 0.50, 0.0]), np.array([1.0, 0, 0])
    a, y = np.meshgrid(np.arange(36) / 36 * 2 * PI, np.linspace(0.80, 0.05, 60))
    S = about(a, np.maximum(leg(f, a, np.maximum(y, 0.10)), 0.02), y, 0.09)
    a2, y2 = np.meshgrid(np.arange(nc) / nc * 2 * PI, np.linspace(0.78, 0.055, nr))
    R = leg(f, a2, np.maximum(y2, 0.10))
    for i in range(1, nr):
        R[i] = np.maximum(R[i], R[i - 1] - 0.10 * (y2[i - 1, 0] - y2[i, 0]))
    C = about(a2, np.maximum(R, 0.02) + np.interp(y2, [0.05, 0.5, 0.8], room[::-1]), y2, 0.09)
    steps = np.linspace(0, bent, 13)
    share = lambda y: smooth(0.575, 0.425, y)
    hold = np.zeros_like(a2)
    hold[:2] = 1
    hold[-2:] = 0.9
    K = [C]
    for q in steps:
        X = C + np.array([0, 1.0, 0]) * (long_ * smooth(0.78, 0.06, y2))[..., None]
        K.append(turned(X, share(y2), joint, axis, q))
    sol = [S] + [turned(S, share(y), joint, axis, q) for q in steps]
    straight, last = hang(K, hold, [(sol, tube(S))], 90, span=(1, 66), keep=(6,), **how)
    return C, straight, last


def veil(f, long_, slope, nr=110, nc=180, **how):
    """A cloth held round the head at the jaw that falls over neck, shoulders and chest: cut as a wide cone, so there is too much of it."""
    a, w = np.meshgrid(np.arange(nc) / nc * 2 * PI, np.linspace(0, long_, nr))
    r0 = 0.090 * 0.106 / np.hypot(0.106 * np.sin(a), 0.090 * np.cos(a))
    P = about(a, r0 + w * np.sin(slope), 1.565 - w * np.cos(slope))
    a2, y2 = np.meshgrid(np.arange(72) / 72 * 2 * PI, np.arange(1.545, 0.95, -0.012))
    S = about(a2, trunk(f, a2, y2) + 0.012 * smooth(1.50, 1.42, y2), y2)
    solids = [([S], tube(S))]
    for side in (1, -1):
        a3, d3 = np.meshgrid(np.arange(32) / 32 * 2 * PI, np.linspace(-0.045, 0.40, 40))
        r = (arm(f, np.maximum(d3, 0.0), a3) + 0.012) * np.sqrt(np.clip(1 - (np.minimum(d3, 0) / 0.05) ** 2, 0.01, 1))
        A = SHOULDER[f] + d3[..., None] * DOWN + (np.sin(a3) * r)[..., None] * OUT_ + (np.cos(a3) * r)[..., None] * np.array([0, 0, 1.0])
        t = tube(A)
        if side < 0:
            A = A * [-1, 1, 1]
            t = [q[::-1] for q in t]
        solids.append(([A], t))
    hold = np.zeros_like(a)
    hold[:2] = 1
    return P, hang([P], hold, solids, 70, **how)[-1]


def slouch(f, top, hem, ease, long_, band, twist, bow, lean, nr=110, nc=176, **how):
    """What is worn on the upper body of somebody who stands easy: the chest turned a little against the hips, bent forward and to a
    side. The cloth is `long_` longer than what it covers, held at the shoulders and, with `band`, round the hips too."""
    waist = np.array([0, 1.02, 0.0])

    def pose(P, y, q):
        w = smooth(0.96, 1.36, y)
        for axis, angle in (([0, 1.0, 0], twist), ([1.0, 0, 0], bow), ([0, 0, 1.0], lean)):
            P = turned(P, w, waist, np.array(axis), angle * q)
        return P

    a, y = np.meshgrid(np.arange(nc) / nc * 2 * PI, np.linspace(top, hem, nr))
    R = trunk(f, a, y) + ease
    for i in range(1, nr):
        R[i] = np.maximum(R[i], R[i - 1] - 0.25 * (y[i - 1, 0] - y[i, 0]))
    C = about(a, R, y)
    hold = np.zeros_like(a)
    hold[:2] = 1
    if band:
        k = np.arange(nr) >= nr - 4
        hold[k] = 1
        C[k] = about(a, trunk(f, a, y) + 0.007, y)[k]
    a2, y2 = np.meshgrid(np.arange(72) / 72 * 2 * PI, np.arange(1.50, 0.70, -0.015))
    S, steps = about(a2, trunk(f, a2, y2), y2), np.linspace(0, 1, 9)
    up = np.array([0, long_, 0]) * smooth(top, hem, y)[..., None]
    got = hang([C] + [pose(C + up * q, y, q) for q in steps], hold, [([S] + [pose(S, y2, q) for q in steps], tube(S))], 64, span=(1, 34), **how)[-1]
    # stood up straight again, for the folds alone are wanted
    w = smooth(0.96, 1.36, y)
    for axis, angle in (([0, 0, 1.0], -lean), ([1.0, 0, 0], -bow), ([0, 1.0, 0], -twist)):
        got = turned(got, w, waist, np.array(axis), angle)
    return C, got


JOBS = {
    "jumper": lambda: slouch("m", 1.43, 0.91, 0.022, 0.050, True, 0.17, 0.20, 0.09, mass=0.3, bend=1.6, stiff=12, gap=0.008, weight=0.12),
    "blouse": lambda: slouch("m", 1.43, 0.88, 0.017, 0.045, True, -0.19, 0.20, 0.10, mass=0.2, bend=0.5, stiff=16, gap=0.005, weight=0.12),
    "jacket": lambda: slouch("m", 1.43, 0.86, 0.024, 0.030, True, 0.15, 0.20, 0.09, mass=0.3, bend=3.0, stiff=20, gap=0.010, weight=0.2),
    "veil": lambda: veil("f", 0.46, 0.80, mass=0.18, bend=0.25, stiff=22, gap=0.006),
    "robe": lambda: falls("m", 1.36, 0.08, 0.020, 0.095, 130, mass=0.22, bend=0.3, stiff=25, gap=0.010),
    "coat": lambda: falls("m", 1.36, 0.50, 0.024, 0.050, 100, mass=0.35, bend=2.5, stiff=25, gap=0.014),
    "skirt": lambda: falls("f", 1.00, 0.30, 0.004, 0.110, 90, mass=0.2, bend=0.2, stiff=20, gap=0.007),
    "sleeve": lambda: sleeve("m", (0.014, 0.012), 0.05, 1.45, mass=0.2, bend=0.35, stiff=12, gap=0.004),
    "trouser": lambda: trouser("m", (0.012, 0.016, 0.026), 0.030, 1.45, mass=0.3, bend=0.7, stiff=14, gap=0.004),
}

if __name__ == "__main__":
    out = Path(sys.argv[1])
    out.mkdir(parents=True, exist_ok=True)
    for name in sys.argv[2:] or JOBS:
        got = JOBS[name]()
        np.savez(out / f"{name}.npz", **{k: v for k, v in zip(("cut", "one", "two"), got)})
        print(name, "done", flush=True)
