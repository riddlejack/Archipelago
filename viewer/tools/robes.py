#!/usr/bin/env python3
"""Lay wide robes over somebody who sits, in Blender, and keep how they lie: what a priest wears at Mass, the white shirt of a
choir, and the long gown under both.

  python viewer/tools/robes.py POSES.json OUT [names]     needs Blender as a module (pip install bpy)

No rule for bending cloth with the bones under it makes a robe fall over folded arms and off two knees, so here it is cut flat,
dropped over the figure of bodies.bin in the very pose it is worn in (`inRobe` in person-acts.ts), and let come to
rest: once for each pose. `python viewer/tools/robes.py pack POSES.json OUT` then writes public/people/robes.bin, on the
grids of person-cloth.ts: where each point is on the figure that stands, so that the bones of the pose bring it to where the
cloth lay. POSES.json: npx esbuild viewer/tools/robes-poses.ts --bundle --platform=node | node > POSES.json
After bodies.py has made a new figure this must be run again.
"""
import gzip
import json
import os
import struct
import sys
import time
from pathlib import Path

import bpy
import numpy as np

sys.path.insert(0, str(Path(__file__).resolve().parent))
from folds import PI, SHOULDER, about, arm, leg, lerp, put, smooth, trunk, tube  # noqa: E402

PELVIS, CHEST, HEAD, UPPER, THIGH = 0, 1, 2, (3, 5), (7, 11)
SEAT, SIDES = 0.468, (1, -1)
FINE = float(os.environ.get("FINE", 1))
DOWN = lambda s: np.array([s * np.sin(0.14), -np.cos(0.14), 0])
OUT = lambda s: np.array([s * np.cos(0.14), np.sin(0.14), 0])


def turn(q, v):
    u, w = np.asarray(q[:3]), q[3]
    return v + 2 * np.cross(u, np.cross(u, v) + w * v)


class Body:
    """The figure in one pose, as bones that move the points of the figure that stands."""

    def __init__(self, pose):
        self.q, self.p, self.j = (np.array(pose[k]) for k in "qpj")

    def bone(self, b, P):
        return turn(self.q[b], P - self.j[b]) + self.p[b]

    def of(self, P, *parts):
        return sum(w[..., None] * self.bone(b, P) for b, w in parts)


def grow(P, by):
    """a ring's points further from its middle"""
    m = P.mean(1, keepdims=True)
    d = P - m
    return m + d * (1 + by / np.maximum(np.linalg.norm(d, axis=-1, keepdims=True), 1e-4))


def figure(B, f="m", more=0.0, out_=0.0, up=0.0):
    """Trunk, arms with their sleeves, hands and legs, each a tube. `out_` turns the forearms outward at the elbow, `up` lifts them."""
    out = []
    a, y = np.meshgrid(np.arange(48) / 48 * 2 * PI, np.arange(1.50, 0.80, -0.015))
    P = about(a, trunk(f, a, y) + 0.006 + more, y)
    c = smooth(0.985, 1.17, y)
    out.append(B.of(P, (CHEST, c), (PELVIS, 1 - c)))
    for i, s in enumerate(SIDES):
        U = UPPER[i]
        a, d = np.meshgrid(np.arange(20) / 20 * 2 * PI * s, np.linspace(-0.03, 0.555, 40))
        r = arm(f, np.maximum(d, 0), a * s) * np.sqrt(np.clip(1 - (np.minimum(d, 0) / 0.04) ** 2, 0.05, 1)) + 0.012 + more + 0.020 * smooth(0.25, 0.5, d)
        at = SHOULDER[f] * [s, 1, 1]
        P = at + d[..., None] * DOWN(s) + (np.sin(a) * r)[..., None] * OUT(s) * s * s + (np.cos(a) * r)[..., None] * np.array([0, 0, 1.0])
        k = smooth(0.235, 0.365, d)
        elbow = B.p[U + 1]

        def swing(P, k):
            t = (s * out_ * k)[..., None]
            q = P - elbow
            q = np.concatenate([q[..., :1] * np.cos(t) + q[..., 2:] * np.sin(t), q[..., 1:2] + (up * k)[..., None] * np.linalg.norm(q, axis=-1, keepdims=True) / 0.3, q[..., 2:] * np.cos(t) - q[..., :1] * np.sin(t)], -1)
            return q + elbow

        out.append(swing(B.of(P, (U, 1 - k), (U + 1, k)), k))
        a, d = np.meshgrid(np.arange(16) / 16 * 2 * PI * s, np.linspace(-0.01, 0.185, 14))
        r = np.sqrt(np.clip(1 - ((d - 0.085) / 0.102) ** 2, 0.02, 1))
        P = B.j[15 + i] + d[..., None] * DOWN(s) + (np.sin(a) * r * 0.022)[..., None] * OUT(s) + (np.cos(a) * r * 0.044)[..., None] * np.array([0, 0, 1.0])
        out.append(swing(B.bone(15 + i, P), np.ones(P.shape[:-1])))
        a, y = np.meshgrid(np.arange(28) / 28 * 2 * PI, np.linspace(0.90, 0.03, 60))
        T = THIGH[i]
        P = about(a, np.maximum(leg(f, a, np.clip(y, 0.10, 0.80)), 0.02) + 0.004 + more, y, 0.0)
        P[..., 0] += s * 0.09
        k = smooth(0.60, 0.40, y)
        bent = B.of(P, (T, 1 - k), (T + 1, k))
        # a knee is round where two halves of a tube would cave in
        out.append(grow(bent, 0.010 * np.exp(-((y - 0.50) / 0.07) ** 2)[..., None]))
    return out


def box(x, y, z, w, h, d):
    P = np.array([[x + i * w / 2, y + j * h / 2, z + k * d / 2] for i in (-1, 1) for j in (-1, 1) for k in (-1, 1)])
    return P, [(0, 1, 3, 2), (4, 6, 7, 5), (0, 4, 5, 1), (2, 3, 7, 6), (0, 2, 6, 4), (1, 5, 7, 3)]


def shut(P):
    """a tube with both its ends closed"""
    n, m = P.shape[:2]
    Q = np.concatenate([P.reshape(-1, 3), P[0].mean(0)[None], P[-1].mean(0)[None]])
    top, low = n * m, n * m + 1
    F = tube(P) + [(top, c, (c + 1) % m) for c in range(m)] + [(low, (n - 1) * m + (c + 1) % m, (n - 1) * m + c) for c in range(m)]
    return Q, F


def lay(start, rest, hold, solids, frames, mass=0.3, stiff=15.0, bend=0.5, gap=0.006, damp=3.0, own=0.004, span=None, calm=True, push=None, rub=8.0):
    """Drop a cloth that begins at `start` and is cut like `rest`. A solid that is several shapes goes through them, between the frames of `span`."""
    bpy.ops.wm.read_factory_settings(use_empty=True)
    o = put("cloth", [start], tube(start))
    o.shape_key_add(name="Basis")
    k = o.shape_key_add(name="cut")
    k.data.foreach_set("co", np.stack([rest[..., 0], -rest[..., 2], rest[..., 1]], -1).astype(np.float32).ravel())
    k.value = 0
    g = o.vertex_groups.new(name="pin")
    for i, w in enumerate(hold.ravel()):
        if w > 0:
            g.add([i], float(w), "REPLACE")
    m = o.modifiers.new("cloth", "CLOTH")
    s, c = m.settings, m.collision_settings
    s.quality, s.mass, s.air_damping = 8, mass, damp
    s.tension_stiffness = s.compression_stiffness = stiff
    s.shear_stiffness, s.bending_stiffness = stiff * 0.3, bend
    if push is not None:
        s.compression_stiffness = push  # little, and the cloth crumples where it is pushed together instead of standing up
    s.tension_damping = s.compression_damping = s.shear_damping = 5
    s.vertex_group_mass, s.rest_shape_key = "pin", k
    c.collision_quality, c.distance_min, c.use_self_collision, c.self_distance_min = 4, 0.002, own > 0, own
    for i, (P, F) in enumerate(solids):
        b = put(f"solid{i}", P if isinstance(P, list) else [P], F, span if isinstance(P, list) else None)
        b.modifiers.new("hit", "COLLISION")
        b.collision.thickness_outer, b.collision.thickness_inner, b.collision.cloth_friction, b.collision.damping = gap, 0.03, rub, 0.6
    scn = bpy.context.scene
    scn.frame_start, scn.frame_end = 1, frames
    m.point_cache.frame_start, m.point_cache.frame_end = 1, frames
    t0 = time.time()
    for f in range(1, frames + 1):
        scn.frame_set(f)
        if f % 15 == 0:
            print(f"  {f} of {frames}, {time.time() - t0:.0f} s", flush=True)
        # it settles in air that grows thick
        if calm and f == int(frames * 0.7):
            s.air_damping = 8
    e = o.evaluated_get(bpy.context.evaluated_depsgraph_get())
    q = np.empty(len(e.data.vertices) * 3)
    e.data.vertices.foreach_get("co", q)
    q = q.reshape(-1, 3)
    if not np.isfinite(q).all() or np.abs(q).max() > 4:
        raise RuntimeError("the cloth flew off")
    return np.stack([q[:, 0], q[:, 2], -q[:, 1]], 1).reshape(start.shape)


def pleats(P, cut, count, seed, most=0.016, skip=0.02, soon=0.12):
    """Cloth that is cut wider than where it lies must go somewhere. Left to itself on so coarse a net it only grows thick; so its
    spare width is laid into upright folds to begin with, `count` round the whole, no two alike, each as deep as there is width for."""
    rng = np.random.default_rng(seed)
    nr, nc = P.shape[:2]
    t = np.arange(nc) / nc * 2 * PI
    wave = t * count + sum(rng.uniform(0.5, 1.3) * np.sin(k * t + rng.uniform(0, 7)) for k in (2, 3, 5))
    size = 1 + 0.45 * sum(np.sin(k * t + rng.uniform(0, 7)) for k in (3, 7)) / 2
    side = lambda Q: np.linalg.norm(np.roll(Q, -1, 1) - Q, axis=-1)
    own, spare = side(P), side(cut)
    wide = lambda x: sum(np.roll(x, k, 1) for k in range(-6, 7)) / 13
    own, spare = wide(own), wide(spare)
    over_ = np.clip(spare / np.maximum(own, 1e-6) - 1, 0, 0.8)
    # one fold: a sine of depth A and k to the metre is longer than its foot by (A k)^2 / 4
    k = np.gradient(wave)[None] / np.maximum(own, 1e-6)
    A = np.minimum(2 * np.sqrt(over_) / np.maximum(k, 1), most) * size
    N = facing(P)
    N *= np.sign(((P - P.mean(1, keepdims=True)) * N).sum(-1).mean())
    down_ = smooth(skip * nr, (skip + soon) * nr, np.arange(nr))[:, None]
    return P + N * (A * np.sin(wave) * down_)[..., None]


# The forearms are held out to the sides until the cloth hangs and its front has been pressed into the lap; then they come in over it, and the hands lie on top, as
# with one who sits down in a robe. How far they are turned out at the elbow, and how high above where they come to lie.
OUTWARD = [(1.75, 0.12), (1.3, 0.20), (0.8, 0.24), (0.35, 0.22), (0.0, 0.14), (0.0, 0.0)]


def solids(B, way=((0.0, 0.0),)):
    l = [([q[0] for q in g], g[0][1]) for g in zip(*[[shut(P) for P in figure(B, out_=a, up=u)] for a, u in way])]
    l = [(P if np.abs(P[0] - P[-1]).max() > 1e-6 else P[0], F) for P, F in l]
    return l + [box(0, SEAT - 0.03, 0.0, 0.46, 0.05, 0.44), box(0, 0.68, -0.262, 0.46, 0.36, 0.03)]


def gown(B, seed=1, nr=int(120 * FINE), nc=int(176 * FINE), wide=0.285):
    """The gown under it all, from the waist: drawn over thighs and shins as a tube that bends at the knee, cut as a straight one."""
    a, v = np.meshgrid(np.arange(nc) / nc * 2 * PI, np.linspace(0, 1, nr))
    y = lerp(1.02, 0.015, v)
    r = trunk("m", a, np.maximum(y, 0.80)) + 0.012
    room = lerp(0.0, 1.0, v) ** 0.8
    rx, rz = lerp(0.0, wide, 1), lerp(0.0, wide * 0.9, 1)
    cut = about(a, lerp(r, 1.0 / np.hypot(np.sin(a) / rx, np.cos(a) / rz), room), y)
    # the way it goes: down to the hips, out along the thighs, over the knee, and down
    hip, knee, foot = B.p[PELVIS] + [0, -0.03, 0], (B.p[8] + B.p[12]) / 2, (B.p[9] + B.p[13]) / 2
    top = B.of(cut[0], (CHEST, np.full(nc, 0.1)), (PELVIS, np.full(nc, 0.9)))
    start = np.empty_like(cut)
    s = np.linspace(0, 1, nr)
    for i in range(nr):
        t = s[i] * 0.945
        # lengths along the way: 0.10 to the hips, 0.44 to the knee, the rest down
        if t < 0.12:
            c, ang = lerp(top.mean(0), hip, t / 0.12), lerp(0, 0.6, t / 0.12)
        elif t < 0.50:
            q = (t - 0.12) / 0.38
            c, ang = lerp(hip, knee + [0, 0, -0.05], q), lerp(0.6, 1.5, smooth(0, 0.5, q))
        elif t < 0.60:
            q = (t - 0.50) / 0.10
            c, ang = knee + np.array([0, -0.03 * q * q, -0.05 + 0.055 * np.sin(q * PI / 2)]), lerp(1.5, 0.06, q)
        else:
            q = (t - 0.60) / 0.345
            c, ang = lerp(knee + [0, -0.03, 0.005], foot + [0, -0.01, 0.02], q), 0.06
        ring = cut[i] - [0, y[i, 0], 0]
        half = lerp(1.0, 0.80, float(smooth(0.05, 0.3, s[i])))
        x, z = ring[:, 0], ring[:, 2] * half
        # the front of the tube is on top of the thighs
        start[i] = c + np.stack([x, z * np.sin(ang), z * np.cos(ang)], -1)
    start[0] = top
    hold = np.zeros((nr, nc))
    hold[:2] = 1
    # what one sits on cannot fall any more
    body = solids(B)[:-1]
    start[..., 1] = np.maximum(start[..., 1], 0.02)
    under = (start[..., 2] < 0.20) & (start[..., 1] < SEAT + 0.02)
    start[..., 1] = np.where(under, SEAT + 0.012, start[..., 1])
    # (on the lap it is sat smooth; its folds begin at the knees)
    start = pleats(start, cut, 26, seed, most=0.016, skip=0.42, soon=0.2)
    start[..., 1] = np.maximum(start[..., 1], 0.015)
    return cut, lay(start, cut, hold, body, 90, mass=0.5, bend=0.03, gap=0.006, push=6, rub=0.8, damp=1.5)


def over(B, reach, slope, gown_, seed=1, count=22, nr=int(130 * FINE), nc=int(220 * FINE), **how):
    """A round cloth with a hole for the head, `reach` metres long by angle, dropped over them."""
    a, v = np.meshgrid(np.arange(nc) / nc * 2 * PI, np.linspace(0, 1, nr))
    r0 = 1.0 / np.hypot(np.sin(a) / 0.092, np.cos(a) / 0.085)
    d = v * reach(a)
    P = about(a, r0 + d * np.cos(slope), 1.512 - 0.020 * np.cos(a) - 0.012 * np.abs(np.sin(a)) - d * np.sin(slope))
    start = B.bone(CHEST, P)
    # it is cut wider than it is let go, and the width it has too much of falls into folds
    cut = about(a, r0 + d * np.cos(slope * (1 - FULL)), P[..., 1])
    hold = np.zeros((nr, nc))
    hold[:2] = 1
    under, (chair, F) = (gown_.reshape(-1, 3), tube(gown_)), solids(B)[-1]
    # it hangs, and the chair comes to its back
    S = solids(B, OUTWARD[:1])[:-1] + [under, ([chair + [0, 0, -0.6 * k] for k in (1, 0.5, 0, 0)], F)]
    P = lay(start, cut, hold, S, 52, span=(1, 48), calm=False, **how)
    # its front would hang like a tent from the chest to the knees, and the hands would end up under it: it is laid down the chest, along the lap and off the knees,
    # and keeps still while they come in over it
    broad = 0.4 * smooth(0.35, 0.50, d)
    front = smooth(np.cos(0.72 + broad), np.cos(0.50 + broad), np.cos(a)) * smooth(0.03, 0.15, d)  # round the neck it stays round
    P += (pleats(down(B, under, a, d), cut, count, seed, 0.022 - 0.013 * smooth(0.42, 0.52, d) * smooth(0.98, 0.88, d), 0.06, 0.30) - P) * front[..., None]
    # (cloth that is held still gives way to nothing, itself included: the sleeves would come in through it. So it is a solid for them as well)
    still = P.reshape(-1, 3).copy(), [f for f in tube(P) if front.ravel()[list(f)].min() > 0.9]
    P = lay(P, cut, np.maximum(hold, front), solids(B, OUTWARD) + [under, still], 48, span=(1, 44), calm=False, **how)
    return cut, lay(P, cut, hold, solids(B) + [under], 100, **how)


def down(B, under, a, d):
    """Where a point of the front lies, at angle `a` and `d` metres from the neck, if the cloth goes down the chest, along the lap and off the knees."""
    from mathutils import Vector
    from mathutils.bvhtree import BVHTree

    body = figure(B)
    T = [BVHTree.FromPolygons(P.reshape(-1, 3).tolist(), [f for f in F]) for P, F in [shut(body[k]) for k in (0, 3, 6)] + [under]]

    def hit(at, way):
        q = [t.ray_cast(Vector((x, *at[1:])), Vector(way), 3.0)[3] for t in T for x in at[0]]
        return min((v for v in q if v is not None), default=None)

    # it is drawn tight across both thighs, so that one line does for its whole breadth
    def line(x):
        out, z = [], 0.0
        for y in np.arange(1.115, 0.5, -0.01):
            h = hit((x, y, 1.0), (0, 0, -1))
            z1 = 1.0 - h if h is not None else z
            if y < 0.95 and z1 > z + 0.06:
                break
            z = max(z1, 0.0)
            out.append((y, z))
        top, high = None, out[-1][0] + 0.03
        for z in np.arange(out[-1][1] + 0.01, 0.8, 0.01):
            h = hit((x, high, z), (0, -1, 0))
            y1 = high - h if h is not None else 0.0
            if top is not None and z > 0.3 and y1 < top - 0.05:
                break
            top = y1
            out.append((y1, z))
        y, z = out[-1]
        out += [(y - k, z + 0.012) for k in np.arange(0.02, 0.6, 0.02)]
        L = np.array(out)
        for _ in range(6):
            L[1:-1] = (L[:-2] + L[2:]) / 4 + L[1:-1] / 2
        return L

    L = line((-0.15, -0.11, -0.07, 0.07, 0.11, 0.15))
    far = np.concatenate([[0], np.cumsum(np.linalg.norm(np.diff(L, axis=0), axis=1))])
    x = np.sin(a) * (0.092 + d * 0.5)
    # beside the thighs it hangs down
    return np.stack([x, np.interp(d, far, L[:, 0]) + 0.012 - 1.2 * np.maximum(np.abs(x) - 0.20, 0), np.interp(d, far, L[:, 1]) + 0.012], -1)


FULL = 0.6
SHARE = lambda a: np.abs(np.sin(a))
# half way down the forearms at the sides, to the knees before and behind, and round between the two
LONG = {"chasuble": (1.24, 0.64), "surplice": (0.92, 0.58)}
REACH = {k: (lambda a, f=f, g=g: lerp(f, g, smooth(0.12, 0.92, SHARE(a)))) for k, (f, g) in LONG.items()}
# the same cloth let fall more than once, each time held a little otherwise and of another weight, so that neighbours differ: how steep it is held, and `lay`
# it slides on what is under it, gives way where it is pushed together, and falls through thin air: or its corners stand up beside the thighs like card
LIMP = dict(push=6, rub=0.5, damp=1.0)
JOBS = {
    "chasuble": (REACH["chasuble"], 0.62, dict(bend=0.02, mass=0.80, **LIMP)),
    "chasuble2": (REACH["chasuble"], 0.70, dict(bend=0.01, mass=0.70, seed=2, count=26, **LIMP)),
    "surplice": (REACH["surplice"], 0.66, dict(bend=0.01, mass=0.50, seed=3, count=32, **LIMP)),
}
# where the usual cut falls badly: with both hands laid on the lap the wide one lets a sleeve down through the chest, whatever its folds are
OWN = {("chasuble", "sitLap"): (0.70, dict(bend=0.01, mass=0.72, seed=8, count=24))}
POSES = "sitLap", "sitRest", "sitClasp", "sitTurn"  # as in person-acts.ts, which has each in the mirror too

# ------------------------------------------------------------------------------------------------ into robes.bin

LAID = (161, 52), (97, 28)  # points round and down of the robe and of the gown under it: as in the two grids `apart` of person-cloth.ts
SIDEWAYS = 0.08  # how much closer the columns stand at the sides, where the arms are: also there


WORST = (1.5, 0.003, 0.008, 0.025, 0.008)  # what `faults` may find: stretched half as long again, three and eight points in a thousand bare of what should be covered (arms, gown), quads that cross in the depth of its folds, and where that is seen: there it is a line where a sleeve lies against the chest


def soft(P, rows, cols):
    """what is finer than the grid that is kept is taken out first"""
    def pass_(P, sigma, axis, wrap):
        n = int(np.ceil(sigma * 2.5))
        k = np.exp(-0.5 * (np.arange(-n, n + 1) / max(sigma, 1e-3)) ** 2)
        k /= k.sum()
        if wrap:
            return sum(w * np.roll(P, i, axis) for i, w in zip(range(-n, n + 1), k))
        m, at = P.shape[axis], np.arange(P.shape[axis])
        return sum(w * np.take(P, np.clip(at + i, 0, m - 1), axis) for i, w in zip(range(-n, n + 1), k))

    return pass_(pass_(P, rows, 0, False), cols, 1, True)


def sample(P, r, c):
    """round it through the points on a curve, or folds four points wide are cut off at their backs; down it straight from one to the next"""
    i, j = np.minimum(np.floor(r).astype(int), len(P) - 2), np.floor(c).astype(int)
    u, v = (r - i)[:, None, None], (c - j)[None, :, None]
    w = (v * (v * (2 - v) - 1) / 2, (v * v * (3 * v - 5) + 2) / 2, v * (v * (4 - 3 * v) + 1) / 2, v * v * (v - 1) / 2)
    R = sum(P[:, (j + k) % P.shape[1]] * x for k, x in zip((-1, 0, 1, 2), w))
    return R[i] * (1 - u) + R[i + 1] * u


def facing(P):
    a, b = np.roll(P, -1, 1) - np.roll(P, 1, 1), np.gradient(P, axis=0)
    N = np.cross(b, a)
    return N / np.maximum(np.linalg.norm(N, axis=-1, keepdims=True), 1e-9)


def slacken(Q, flat, most=1.25):
    """where a hem caught on something the cloth was drawn out to a thread: such edges give way until none is longer than it can be"""
    Q = Q.copy()
    for _ in range(60):
        add, n = np.zeros_like(Q), np.zeros(Q.shape[:2])
        for ax in (0, 1):
            d = np.diff(Q, axis=ax)
            l, rest = np.linalg.norm(d, axis=-1), np.maximum(np.linalg.norm(np.diff(flat, axis=ax), axis=-1), 0.012) * most
            give = (np.maximum(l - rest, 0) / np.maximum(l, 1e-6))[..., None] * d / 2
            a, b = [[slice(None)] * 2 for _ in "ab"]
            a[ax], b[ax] = slice(None, -1), slice(1, None)
            add[tuple(a)] += give
            add[tuple(b)] -= give
            for k in (a, b):
                n[tuple(k)] += l > rest
        Q += add / np.maximum(n, 1)[..., None] * 1.2
        Q[:, 0] = Q[:, -1] = (Q[:, 0] + Q[:, -1]) / 2
    return Q


def beneath(B, under):
    """What the cloth has to cover: points on the forearms and on the gown and the way out from each, how deep under the skin it may be looked for, and which of the two it is."""
    for what, tubes, deep in (("arm", [figure(B)[k][6:] for k in (1, 4)], 0.014), ("gown", [under[4:-2]], 0.030)):
        for P in tubes:
            N = facing(P)
            N *= np.sign(((P - P.mean(1, keepdims=True)) * N).sum(-1).mean())
            yield what, P[::2].reshape(-1, 3), N[::2].reshape(-1, 3), deep


def bare(Q, skin):
    """Where they come through: the cloth passes just under the skin and there is none above it. The point, the way out, how deep, and the quad."""
    from mathutils import Vector
    from mathutils.bvhtree import BVHTree

    nr, nc = Q.shape[:2]
    T = BVHTree.FromPolygons(Q.reshape(-1, 3).tolist(), [(i * nc + j, i * nc + j + 1, (i + 1) * nc + j + 1, (i + 1) * nc + j) for i in range(nr - 1) for j in range(nc - 1)])
    for what, P, N, deep in skin:
        for p, q in zip(P, N):
            hit = T.ray_cast(Vector(p), Vector(-q), deep)
            if hit[0] is not None and T.ray_cast(Vector(p + q * 0.001), Vector(q), 0.3)[0] is None:
                yield what, p, q, hit[3], divmod(hit[2], nc - 1)


def calm(Q, sharp=-0.8):
    """a fold too fine for the grid is a spike in it: where two quads side by side turn almost back on one another, the cloth is smoothed"""
    for _ in range(12):
        N = np.cross(Q[1:, 1:] - Q[:-1, :-1], Q[1:, :-1] - Q[:-1, 1:])
        N /= np.maximum(np.linalg.norm(N, axis=-1, keepdims=True), 1e-9)
        bad = np.zeros(Q.shape[:2], bool)
        fold = (N * np.roll(N, -1, 1)).sum(-1) < sharp
        for i, j in zip(*np.nonzero(fold)):
            bad[i : i + 2, (j + 1) % (Q.shape[1] - 1)] = True
        fold = (N[1:] * N[:-1]).sum(-1) < sharp
        for i, j in zip(*np.nonzero(fold)):
            bad[i + 1, j : j + 2] = True
        if not bad[2:].any():
            break
        P = Q[:, :-1]
        up, down = np.concatenate([P[:1], P[:-1]]), np.concatenate([P[1:], P[-1:] * 2 - P[-2:-1]])
        M = (np.roll(P, 1, 1) + np.roll(P, -1, 1) + up + down) / 4
        M[-1] = (np.roll(P, 1, 1) + np.roll(P, -1, 1))[-1] / 2
        b = bad[:, :-1] | bad[:, -1:] & (np.arange(P.shape[1]) == 0)
        b[:2] = False
        P = np.where(b[..., None], P * 0.4 + M * 0.6, P)
        Q = np.concatenate([P, P[:, :1]], 1)
    return Q


def clear(Q, flat, skin, room=0.004):
    """so wide a mesh cuts across the forearms the cloth went round: there it is lifted off them"""
    for _ in range(24):
        add, n = np.zeros_like(Q), np.zeros(Q.shape[:2])
        for _, p, q, deep, (i, j) in bare(Q, skin):
            at = [(i, j), (i, j + 1), (i + 1, j), (i + 1, j + 1)]
            w = np.array([1 / (np.linalg.norm(Q[k] - (p - q * deep)) + 0.004) ** 2 for k in at])
            w /= w.sum()
            for k, x in zip(at, w / (w**2).sum()):
                add[k] += q * (deep + room) * x * x
                n[k] += x
        if not n.any():
            break
        Q = Q + add / np.maximum(n, 1e-6)[..., None] * 0.7
        Q[:, 0] = Q[:, -1] = (Q[:, 0] + Q[:, -1]) / 2
        Q = slacken(Q, flat)
    return Q


def press(Q, B, under=0.004):
    """a hand lies on the cloth, and so does the order of service it holds (src/leaflets.ts): what stood up round them goes down flat"""
    Q = Q.copy()
    for s, b in ((1, 15), (-1, 16)):
        at = B.bone(b, B.j[b] + DOWN(s) * 0.115 - OUT(s) * 0.018)
        up, back = turn(B.q[b], OUT(s)), turn(B.q[b], -DOWN(s))
        d = Q - at
        h, x, z = d @ up, np.abs(d @ np.cross(up, back)), np.abs(d @ back)
        # whole over its breadth and length, gone two inches on; a sleeve that lies over the wrist stays there
        k = smooth(0.125, 0.080, x) * smooth(0.150, 0.108, z) * (h > -under) * (h < 0.035)
        Q -= up * ((h + under) * k)[..., None]
    return Q


def sunk(P, by=0.05):
    """The gown as it lies on the lap and in the crease at the waist is seen by nobody: it is drawn in there, or the robe would have to be lifted off it, in creases too narrow for that"""
    N = facing(soft(P, 4, 4))  # which way is out, whatever its creases do
    N *= np.sign(((P - P.mean(1, keepdims=True)) * N).sum(-1).mean())
    v, a = np.linspace(0, 1, len(P))[:, None], np.arange(P.shape[1]) / P.shape[1] * 2 * PI
    k = smooth(0.44, 0.34, v) * smooth(0.3, 0.7, np.cos(a))[None]  # as far as the shortest robe reaches
    k[:2] = 0
    return P - N * (k * by)[..., None]


def lifted(Q, top=0.55, least=0.06):
    """behind the chair it hangs straight down, and must end above the ground"""
    Q, low = Q.copy(), Q[..., 1].min()
    if low < least:
        behind = smooth(0.2, -0.4, np.cos(np.linspace(-PI, PI, Q.shape[1])))[None]  # not the front, which ends on the shins
        up = np.maximum(top - Q[..., 1], 0) * (1 - (top - least) / (top - low))
        Q[..., 1] = np.maximum(Q[..., 1] + up * behind, least)
    return Q


def sewn(Q):
    """a hem is folded over and stitched, so its edge runs in long soft waves and has no small teeth"""
    Q = Q.copy()
    for k, times in ((-1, 1),):
        for _ in range(times):
            E = Q[k, :-1]
            E = E / 2 + (np.roll(E, 1, 0) + np.roll(E, -1, 0)) / 4
            Q[k] = np.concatenate([E, E[:1]])
    return Q


def crossing(Q):
    """the quads where the cloth passes through itself"""
    from mathutils.bvhtree import BVHTree

    nr, nc = Q.shape[:2]
    F = [(i * nc + j, i * nc + j + 1, (i + 1) * nc + j + 1, (i + 1) * nc + j) for i in range(nr - 1) for j in range(nc - 1)]
    T = BVHTree.FromPolygons(Q.reshape(-1, 3).tolist(), F)
    out = set()
    for a, b in T.overlap(T):
        (i, j), (k, l) = divmod(a, nc - 1), divmod(b, nc - 1)
        # neighbours touch
        if max(abs(i - k), min(abs(j - l), nc - 1 - abs(j - l))) > 2:
            out |= {(i, j), (k, l)}
    return out


EYES = [np.array([np.sin(a) * 2.5, y, np.cos(a) * 2.5]) for a in (-1.4, -0.7, 0, 0.7, 1.4) for y in (1.0, 1.6)]


def torn(Q, B, under):
    """Which of these anybody would see who stands before or beside whoever wears it: there one layer comes out through another, in teeth."""
    from mathutils import Vector
    from mathutils.bvhtree import BVHTree

    nr, nc = Q.shape[:2]
    trees = [BVHTree.FromPolygons(Q.reshape(-1, 3).tolist(), [(i * nc + j, i * nc + j + 1, (i + 1) * nc + j + 1, (i + 1) * nc + j) for i in range(nr - 1) for j in range(nc - 1)])]
    trees += [BVHTree.FromPolygons(P.tolist(), [tuple(f) for f in F]) for P, F in [*solids(B), (under.reshape(-1, 3), tube(under))]]
    out = []
    for i, j in crossing(Q):
        at = Q[i : i + 2, j : j + 2].reshape(-1, 3).mean(0)
        for eye in EYES:
            way = at - eye
            far = np.linalg.norm(way)
            if all(t.ray_cast(Vector(eye), Vector(way / far), far - 0.006)[0] is None for t in trees):
                out.append((i, j))
                break
    return out


def layers(Q, spot, gap, calm_, step, view, whole, rounds=7):
    """Two layers of cloth that lie a millimetre apart go in and out of one another on this grid. Round a `spot` it is decided, patch by patch, which of the
    two lies on top, by where most of the patch is, and they are held `gap` apart. Of all rounds that leave the cloth `whole` the one is kept after which the least is seen."""
    from mathutils import Vector
    from mathutils.bvhtree import BVHTree

    nr, nc = Q.shape[:2]
    n = nc - 1
    F = [(i * nc + j, i * nc + j + 1, (i + 1) * nc + j + 1, (i + 1) * nc + j) for i in range(nr - 1) for j in range(n)]
    round_ = lambda d: np.minimum(np.abs(d) % n, n - np.abs(d) % n)
    here = np.zeros((nr, n), bool)
    for i, j in spot:
        here |= (np.abs(np.arange(nr) - i - 0.5) < 9)[:, None] & (round_(np.arange(n) - j - 0.5) < 9)[None]
    here[:3] = False
    best, side = (len(view(Q)), Q), np.zeros((nr, n))
    for t in range(rounds):
        T = BVHTree.FromPolygons(Q.reshape(-1, 3).tolist(), F)
        high, out, has, mate = np.zeros((nr, n)), np.zeros((nr, n, 3)), np.zeros((nr, n), bool), np.zeros((nr, n, 2))
        for i, j in zip(*np.nonzero(here)):
            p = Vector(Q[i, j])
            # the nearest cloth that is not its own neighbour
            far = [(d, k, at, way) for at, way, k, d in T.find_nearest_range(p, 0.014) if max(abs(k // n + 0.5 - i), round_(k % n + 0.5 - j)) >= 4]
            if far:
                _, k, at, way = min(far, key=lambda q: q[0])
                has[i, j], out[i, j], high[i, j], mate[i, j] = True, way, (p - at).dot(way), divmod(k, n)
        if t == 0:
            done = np.zeros((nr, n), bool)
            for first in zip(*np.nonzero(has)):
                if done[first]:
                    continue
                todo, patch = [first], []
                done[first] = True
                while todo:
                    a, b = todo.pop()
                    patch.append((a, b))
                    for q in ((a + 1, b), (a - 1, b), (a, (b + 1) % n), (a, (b - 1) % n)):
                        if 0 <= q[0] < nr and has[q] and not done[q] and out[q] @ out[a, b] > 0.2 and abs(mate[q][0] - mate[a, b][0]) < 5 and round_(mate[q][1] - mate[a, b][1]) < 5:
                            done[q] = True
                            todo.append(q)
                top = np.sign(sum(high[q] for q in patch)) or 1
                if any(high[q] * top < 0 for q in patch):
                    side[tuple(np.transpose(patch))] = top
            live = side != 0
            for _ in range(3):
                live = live | np.roll(live, 1, 1) | np.roll(live, -1, 1) | np.concatenate([live[1:], live[-1:]]) | np.concatenate([live[:1], live[:-1]])
            live &= here
        side = np.where(has & live & (side == 0), np.sign(high), side)
        short = np.where(has, np.maximum(gap - side * high, 0) * side, 0)
        M = out * np.where(np.abs(short) > 0.03, 0, short)[..., None] * step
        for _ in range(4):  # what is beside it goes along
            B = (M * 2 + np.roll(M, 1, 1) + np.roll(M, -1, 1) + np.concatenate([M[:1], M[:-1]]) + np.concatenate([M[1:], M[-1:]])) / 6
            M = np.where((np.linalg.norm(M, axis=-1) > np.linalg.norm(B, axis=-1))[..., None], M, B)
        P = Q[:, :-1]
        even = (np.roll(P, 1, 1) + np.roll(P, -1, 1) + np.concatenate([P[:1], P[:-1]]) + np.concatenate([P[1:], P[-1:] * 2 - P[-2:-1]])) / 4 - P
        M = M + even * calm_ * (live & has)[..., None]
        M[:3] = 0
        P = P + M
        Q = np.concatenate([P, P[:, :1]], 1)
        left = len(view(Q))
        if left < best[0] and whole(Q):
            best = left, Q
        if not best[0]:
            break
    return best[1]


def parted(Q, view, whole):
    """no layer comes out through another where that would be seen: spot after spot, with every way of going about it that `layers` has"""
    ways = [(gap, calm_, step) for gap in (0.003, 0.005) for calm_ in (0.15, 0.3, 0.5) for step in (0.5, 0.25)]
    for _ in range(3):
        bad = view(Q)
        before = len(bad)
        for how in ways if bad else ():
            Q = layers(Q, bad, *how, view, whole)
        bad, spots = set(view(Q)), []
        while bad:
            spot = {bad.pop()}
            while more := {q for q in bad if any(max(abs(q[0] - a), abs(q[1] - b)) < 6 for a, b in spot)}:
                spot, bad = spot | more, bad - more
            spots.append(spot)
        for spot in spots:
            for how in ways:
                Q = layers(Q, spot, *how, view, whole)
        if len(view(Q)) in (0, before):
            break
    return Q


def untangle(Q, most=0.02):
    """Where two layers cross on this grid, the cloth round there is drawn smooth until they lie one over the other. No point goes further than `most`:
    a deep fold that crosses itself is seen by nobody, but a robe drawn through the gown under it is."""
    base = Q[:, :-1]
    for _ in range(14):
        bad = np.zeros(base.shape[:2], bool)
        for i, j in crossing(Q):
            for di in (0, 1):
                for dj in (0, 1):
                    bad[i + di, (j + dj) % bad.shape[1]] = True
        if not bad.any():
            break
        wide = bad | np.roll(bad, 1, 1) | np.roll(bad, -1, 1)
        P = Q[:, :-1]
        for _ in range(3):
            up, down = np.concatenate([P[:1], P[:-1]]), np.concatenate([P[1:], P[-1:] * 2 - P[-2:-1]])
            M = (np.roll(P, 1, 1) + np.roll(P, -1, 1) + up + down) / 4
            w = wide[..., None] * 0.5
            w[:2] = 0
            P = P * (1 - w) + M * w
        far = P - base
        P = base + far * np.minimum(1, most / np.maximum(np.linalg.norm(far, axis=-1, keepdims=True), 1e-9))
        Q = np.concatenate([P, P[:, :1]], 1)
    return Q


def pulled(Q, flat):
    """how many times as long the worst edge of the grid is as in the cloth as it was cut"""
    size = lambda P: [np.linalg.norm(np.diff(P, axis=k), axis=-1) for k in (0, 1)]
    return max(float((a / np.maximum(b, 0.012)).max()) for a, b in zip(size(Q), size(flat)))


def faults(Q, flat, skin, B, under):
    """What would show as torn: how far the worst edge of the grid is stretched past its length in the cloth as it was cut, how much of
    the forearms and of the gown comes through it, and how much of it passes through itself."""
    seen = [k for k, *_ in bare(Q, skin)]
    return pulled(Q, flat), {k: seen.count(k) / sum(len(P) for w, P, *_ in skin if w == k) for k in ("arm", "gown")} | {"itself": len(crossing(Q)) / Q[1:, 1:, 0].size, "seen": len(torn(Q, B, under)) / Q[1:, 1:, 0].size}


def pack(poses, out):
    from mathutils import Vector
    from mathutils.bvhtree import BVHTree

    rng = np.random.default_rng(7)
    names, parts, worst, how, found = [], [], [], {}, {}
    for pose in POSES:
        B, under = Body(poses[pose]), dict(np.load(out / f"gown-{pose}.npz"))
        under["one"] = sunk(press(under["one"], B, 0.012))
        R = {b: np.stack([turn(B.q[b], e) for e in np.eye(3)], -1) for b in (PELVIS, CHEST)}
        how[pose] = [[round(float(x), 5) for x in [*R[b].ravel(), *(B.p[b] - R[b] @ B.j[b])]] for b in (PELVIS, CHEST)]
        for name in ("gown", *JOBS):
            d = np.load(out / f"{name}-{pose}.npz")
            small = name == "gown"
            P, cut = under["one"] if small else d["one"], d["cut"]
            nc, nr = LAID[1 if small else 0]
            r = np.linspace(0, 1, nr) ** (1.0 if small else 1.15) * (len(P) - 1)
            # from the seam behind round to the front and back again
            c = np.linspace(-PI, PI, nc)
            c = (c if small else c + SIDEWAYS * np.sin(2 * c)) / (2 * PI) * P.shape[1] + P.shape[1]
            S = soft(P, len(P) / nr * 0.33, P.shape[1] / nc * 0.33)
            Q, N = sample(S, r, c), sample(facing(S if small else soft(P, len(P) / nr * 0.6, P.shape[1] / nc * 0.6)), r, c)
            N /= np.linalg.norm(N, axis=-1, keepdims=True)
            if not small:
                flat = sample(cut, r, c)
                skin = list(beneath(B, under["one"]))
                lay_, Q = Q, lifted(calm(slacken(Q, flat)))
                for k in range(4):
                    Q = clear(untangle(press(sewn(Q), B) if k < 1 else Q), flat, skin)
                Q = clear(slacken(Q, flat), flat, skin, 0.007)
                Q = parted(Q, lambda q: torn(q, B, under["one"]), lambda q: pulled(q, flat) < 1.45 and not any(k == "arm" for k, *_ in bare(q, skin)))
                # where it was moved the light falls on it as it lies now
                now = facing(Q[:, :-1])
                now = np.concatenate([now, now[:, :1]], 1)
                N += (now - N) * smooth(0.006, 0.025, np.linalg.norm(Q - lay_, axis=-1))[..., None]
                N /= np.maximum(np.linalg.norm(N, axis=-1, keepdims=True), 1e-6)
                pull, through = faults(Q, flat, skin, B, under["one"])
                print(name, pose, "stretched", round(pull, 2), "through it", {k: f"{v:.1%}" for k, v in through.items()}, flush=True)
                worst.append((pull, *through.values()))
                found[f"{name}-{pose}"] = [round(v, 4) for v in worst[-1]]
            # how much of the sky each point sees past the cloth, the body and the chair
            tris = []
            pts = []
            for V, F in [*solids(B), (P.reshape(-1, 3), tube(P))] + ([] if small else [(under["one"].reshape(-1, 3), tube(under["one"]))]):
                tris += [tuple(i + sum(len(q) for q in pts) for i in f) for f in F]
                pts.append(V)
            T = BVHTree.FromPolygons(np.concatenate(pts).tolist(), tris)
            sky = np.empty(Q.shape[:2])
            for i in np.ndindex(sky.shape):
                n = N[i]
                D = rng.normal(size=(64, 3))
                D = n + D / np.linalg.norm(D, axis=1, keepdims=True) * 0.98
                D /= np.linalg.norm(D, axis=1, keepdims=True)
                at = Q[i] + n * 0.012
                up = 0.45 + 0.55 * np.clip(D[:, 1] * 2 + 0.6, 0, 1)
                sky[i] = sum(u for u, q in zip(up, D) if T.ray_cast(Vector(at), Vector(q), 0.8)[0] is None) / up.sum()
            # how much of it goes with the chest when it is taken back to the figure that stands (`unfold` in person-figure.ts)
            chest = np.zeros(sky.shape) if small else smooth(0.72, 0.95, Q[..., 1])
            V = np.stack([*np.moveaxis(np.round(Q * 5000), -1, 0), np.round(chest * 250), np.round(sky * 250)])
            V = np.diff(np.diff(V, axis=2, prepend=0), axis=1, prepend=0)
            names.append(f"{name}-{pose}")
            parts.append(V.astype("<i2"))
            print(name, pose, "sky", round(float(sky.mean()), 2), "size", np.abs(Q).max(0).max(0).round(2), flush=True)
    if (np.max(worst, 0) > WORST).any():
        sys.exit(f"torn: {np.max(worst, 0).round(3)}, and no more than {WORST} is let through")
    body, where = bytearray(), {}
    for k, a in zip(names, parts):
        while len(body) % 4:
            body.append(0)
        where[k] = [len(body), list(a.shape)]
        body += a.tobytes()
    head = json.dumps({"robes": where, "poses": how, "faults": found}, separators=(",", ":")).encode()
    head += b" " * (-len(head) % 4)
    to = Path(__file__).resolve().parent.parent / "public" / "people" / "robes.bin"
    to.write_bytes(gzip.compress(struct.pack("<I", len(head)) + head + bytes(body), 9, mtime=0))
    print(to, to.stat().st_size, "bytes")


if __name__ == "__main__":
    if sys.argv[1] == "pack":
        pack(json.loads(Path(sys.argv[2]).read_text()), Path(sys.argv[3]))
        sys.exit()
    poses, out = json.loads(Path(sys.argv[1]).read_text()), Path(sys.argv[2])
    out.mkdir(parents=True, exist_ok=True)
    for pose in POSES:
        B, at = Body(poses[pose]), out / f"gown-{pose}.npz"
        if not at.exists():
            cut, got = gown(B)
            np.savez(at, cut=cut, one=got)
            print(at.name, "done", flush=True)
        under = np.load(at)["one"]
        for name, (reach, slope, how) in JOBS.items():
            cut_, own = OWN.get((name, pose), (slope, {}))
            if sys.argv[3:] and f"{name}-{pose}" not in sys.argv[3:]:
                continue
            cut, got = over(B, reach, cut_, under, **how | own)
            np.savez(out / f"{name}-{pose}.npz", cut=cut, one=got)
            print(name, pose, "done", flush=True)
