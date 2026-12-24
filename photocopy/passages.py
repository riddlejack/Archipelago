"""Ways through a great front: what stands there is opened, and a vaulted passage is built behind the opening.

It has jambs with flat piers, a barrel vault with ribs and sunken panels between them, and a floor. It ends in the day where the building behind
ends in the open, and else at a wall that lies in the shade, with a lower arch of its own and a door deep in it.
"""

from __future__ import annotations

import math

import numpy as np
import shapely

from . import ornament as o
from .ornament import CUT, IRON, TIMBER, TRIM

LONG = 34.0  # metres: a building deeper than this is not walked through
CLOSED = 13.0  # and so deep goes a passage that ends at a wall


def ground_before(j, E, p) -> tuple[float, float, float]:
    """At the point of a building's outline that is nearest to p: how high the ground before it lies, how many metres of room there are, and how high a
    neighbour that stands right there is."""
    info = j.edges if j.edges is not None and len(j.edges) == len(E[2]) else None
    rel = np.asarray(p, float) - E[0]
    u = np.clip((rel * E[1]).sum(1), 0, E[2])
    i = int(np.argmin(np.hypot(*(rel - E[1] * u[:, None]).T)))
    if info is None:
        return j.ground, 0.0, -1e9
    t = float(u[i] / max(E[2][i], 1e-6))
    return float(info[i][2] + (info[i][3] - info[i][2]) * t), float(info[i][4]), float(info[i][1])


def behind(M, a, d, u, w, low) -> dict:
    """What a passage w wide finds that goes in at u along a wall: its foot and that of its far end, how deep it is, and whether it comes out in the open."""
    if not (known := M.__dict__.get("inside")):
        return dict(foot=low, back=low, deep=CLOSED, through=False)
    solid, j, E = known
    foot = ground_before(j, E, o.at(a, d, u))[0]
    foot = foot + 0.06 if foot < low - 0.3 else low + 0.02
    runs, free = [], []
    for e in (-0.5, 0.0, 0.5):
        ray = shapely.LineString([o.at(a, d, u + e * w, -0.4), o.at(a, d, u + e * w, -LONG - 14)])
        met = ray.intersection(solid)
        got = [np.asarray(g.coords) for g in getattr(met, "geoms", [met]) if g.geom_type == "LineString" and g.length > 0.05]
        way = lambda p: math.dist(p, o.at(a, d, u + e * w))
        spans = sorted((min(way(g[0]), way(g[-1])), max(way(g[0]), way(g[-1]))) for g in got)
        end = 0.4
        rest = LONG
        for p, q in spans:
            if p < end + 0.6:
                end = max(end, q)
            else:
                rest = p - end
                break
        runs.append(end)
        free.append(rest)
    deep = max(runs)
    y, room, beside = ground_before(j, E, o.at(a, d, u, -deep))
    open_ = deep < LONG and max(runs) - min(runs) < 0.5 * w and min(free) > 8 and (room > 4 or beside < foot + 2) and y < foot + 0.14 * deep
    if not open_:
        return dict(foot=foot, back=foot, deep=float(np.clip(min(runs) - 0.8, 3.0, CLOSED)), through=False)
    return dict(foot=foot, back=max(y + 0.06, foot) if abs(y - foot) > 0.5 else foot, deep=deep, through=True)


def bore(M, a, d, outline, z0, z1, keep) -> None:
    """Take out of the mesh all that lies within an opening driven through it: `outline` is convex, (along the wall from a, height) anticlockwise, z0 and z1 how
    far in it begins and ends. Corners numbered within `keep`, (first, last) pairs, belong to what was built into it and stay."""
    if not M.T:
        return
    P, T, n = np.asarray(M.P, float), np.asarray(M.T), np.asarray(o.out(d))
    rel = P[:, [0, 2]] - np.asarray(a, float)
    Q = np.column_stack([rel @ np.asarray(d, float), P[:, 1], -(rel @ n)])  # along, up, in
    q = np.asarray(outline, float)
    lo, hi = np.array([*q.min(0), z0]), np.array([*q.max(0), z1])
    own = np.zeros(len(P), bool)
    for s, e in keep:
        own[s:e] = True
    box = Q[T]
    near = (box.max(1) > lo + 1e-4).all(1) & (box.min(1) < hi - 1e-4).all(1) & ~own[T[:, 0]]
    if not near.any():
        return
    e = np.roll(q, -1, 0) - q
    e = e[(l := np.hypot(*e.T)) > 1e-6] / l[l > 1e-6][:, None]
    c = q[l > 1e-6]
    planes = [(np.array([y, -x, 0.0]), y * p[0] - x * p[1]) for (x, y), p in zip(e, c)] + [(np.array([0, 0, 1.0]), z1), (np.array([0, 0, -1.0]), -z0)]  # beyond one of these is outside
    fresh = []
    for t in np.flatnonzero(near):
        W = np.eye(3)  # the corners of what is left of it, in shares of its three
        parts = []
        for w, k in planes:
            v = (W @ Q[T[t]]) @ w - k
            if (v >= -1e-6).all():
                parts.append(W)
                W = W[:0]
                break
            if (v <= 1e-6).all():
                continue
            far, close = [], []
            for i in range(len(W)):
                m = (i + 1) % len(W)
                (far if v[i] > 0 else close).append(W[i])
                if v[i] * v[m] < 0:
                    x = W[i] + (W[m] - W[i]) * (v[i] / (v[i] - v[m]))
                    far.append(x)
                    close.append(x)
            if len(far) > 2:
                parts.append(np.array(far))
            W = np.array(close)
            if len(W) < 3:
                break
        if len(W) < 3 and len(parts) == 1 and len(parts[0]) == 3 and np.allclose(parts[0], np.eye(3)):
            near[t] = False
            continue
        fresh += [(T[t], p) for p in parts]
    M.T = [tuple(t) for t in T[~near].tolist()]
    N, U = np.asarray(M.N, float), np.asarray(M.U, float)
    for t, w in fresh:
        k = len(M.P)
        M.P += [tuple(v) for v in (w @ P[t]).tolist()]
        M.dress(M.K[t[0]], len(w))
        M.N += [tuple(v) for v in (w @ N[t]).tolist()]
        M.U += [tuple(v) for v in (w @ U[t]).tolist()]
        M.K += [M.K[t[0]]] * len(w)
        M.R += [M.R[t[0]]] * len(w)
        M.T += [(k, k + i, k + i + 1) for i in range(1, len(w) - 1)]


class Shade:
    """Faces of a room in local measures, (across from its middle, up, in from the wall), each corner as light as the day that gets there."""

    def __init__(self, M, a, d, u, day, own=1.0):
        self.M, self.a, self.d, self.u, self.n, self.day, self.own = M, a, d, u, o.out(d), day, own

    def face(self, pts, way, dim=1.0, kind=TRIM, own=None):
        """A flat convex face seen from the side `way` points to."""
        M, d, n = self.M, self.d, self.n
        q = [np.asarray(p, float) for p in pts]
        g = sum(np.cross(q[i] - q[0], q[i + 1] - q[0]) for i in range(1, len(q) - 1))
        if (g @ g) < 1e-10:
            return
        if g @ np.asarray(way, float) > 0:  # these measures are left-handed
            q = q[::-1]
        w = np.asarray(way, float) / np.linalg.norm(way)
        b = o.at(self.a, d, self.u)
        k = len(M.P)
        M.P += [(b[0] + d[0] * x - n[0] * z, y, b[1] + d[1] * x - n[1] * z) for x, y, z in q]
        M.dress(kind, len(q))
        M.N += [(d[0] * w[0] - n[0] * w[2], w[1], d[1] * w[0] - n[1] * w[2])] * len(q)
        M.U += [(CUT + 40 * min(max(self.day(z) * dim, 0.0), 1.0), self.own if own is None else own) if kind == TRIM else (0.0, 0.0) for _, _, z in q]
        M.K += [kind] * len(q)
        M.R += [0] * len(q)
        M.T += [(k, k + i, k + i + 1) for i in range(1, len(q) - 1)]

    def block(self, x0, x1, y0, y1, z0, z1, dim=1.0, kind=TRIM):
        """An upright block: its front and back, its sides, its top and the underside."""
        X, Y, Z = (x0, x1), (y0, y1), (z0, z1)
        for s, e in ((0, -1), (1, 1)):
            self.face([(X[s], y0, z0), (X[s], y0, z1), (X[s], y1, z1), (X[s], y1, z0)], (e, 0, 0), dim, kind)
            self.face([(x0, Y[s], z0), (x1, Y[s], z0), (x1, Y[s], z1), (x0, Y[s], z1)], (0, e, 0), dim * (0.6 if e < 0 else 1.0), kind)
            self.face([(x0, y0, Z[s]), (x1, y0, Z[s]), (x1, y1, Z[s]), (x0, y1, Z[s])], (0, 0, e), dim, kind)


def passage(M, a, d, u, w, top, foot, back, deep, through) -> None:
    """The passage itself, w wide and its crown at `top`, and the hole for it through whatever stands or will stand there: that is cut by `open_all`, last."""
    first = len(M.P)
    reach = 0.62 * w
    day = lambda z: 0.05 + 0.95 * math.exp(-max(z, 0.0) / reach) + (0.75 * math.exp(-max(deep - z, 0.0) / reach) if through else 0.0)
    S = Shade(M, a, d, u, day)
    R, v = w / 2, top - w / 2  # where the vault springs
    floor = lambda z: foot + (back - foot) * z / deep
    n = max(2, round(deep / (0.52 * w)))
    step, rib, out_ = deep / n, 0.085 * w, 0.04 * w
    # the floor, in slabs from side to side, and a sill before it
    for i in range(n * 2):
        z0, z1 = i * step / 2, (i + 1) * step / 2
        S.face([(-R, floor(z0), z0), (R, floor(z0), z0), (R, floor(z1), z1), (-R, floor(z1), z1)], (0, 1, 0), 0.9, own=0.0)
    S.face([(-R, foot - 0.5, 0), (R, foot - 0.5, 0), (R, foot, 0), (-R, foot, 0)], (0, 0, -1), own=0.0)
    ledge = 0.075 * w
    for s in (-1, 1):
        for i in range(n):
            z0, z1 = i * step, (i + 1) * step
            zm = (z0 + z1) / 2
            for p, q in ((z0, zm), (zm, z1)):
                S.face([(s * R, floor(p), p), (s * R, floor(q), q), (s * R, v, q), (s * R, v, p)], (-s, 0, 0), 0.92)
            # a sunken field in the wall between two piers, told by its raised edge
            f0, f1, y0, y1 = z0 + rib + 0.10 * step, z1 - rib - 0.10 * step, floor(zm) + 0.16 * (v - foot), v - ledge - 0.10 * (v - foot)
            t = 0.02 * w
            for p, q, r0, r1 in ((f0, f0 + t, y0, y1), (f1 - t, f1, y0, y1), (f0, f1, y0, y0 + t), (f0, f1, y1 - t, y1)):
                S.block(*sorted((s * R, s * (R - 0.012 * w))), r0, r1, p, q)
        # the ledge the vault springs from
        for (o0, y0), (o1, y1) in zip([(0, -1), (0.35, -0.8), (0.4, -0.4), (0.95, -0.25), (0.95, 0)], [(0.35, -0.8), (0.4, -0.4), (0.95, -0.25), (0.95, 0), (0, 0)]):
            for i in range(n):
                p, q = ((s * (R - ledge * o0), v + ledge * y0), (s * (R - ledge * o1), v + ledge * y1))
                way = (-s * (y1 - y0) if y1 > y0 else 0.0, -(o1 - o0), 0)
                S.face([(*p, i * step), (*p, (i + 1) * step), (*q, (i + 1) * step), (*q, i * step)], way, 0.65 if o1 > o0 else 1.0)
    arc = lambda r, t: (r * math.cos(t), v + r * math.sin(t))
    for i in range(n + 1):  # piers and ribs
        z0, z1 = max(i * step - rib, 0.02), min(i * step + rib, deep - 0.02)
        for s in (-1, 1):
            S.block(*sorted((s * R, s * (R - out_))), floor(z0) - 0.1, v - ledge * 0.9, z0, z1)
        T = np.linspace(0, math.pi, 17)
        for t0, t1 in zip(T, T[1:]):
            way = (-math.cos((t0 + t1) / 2), -math.sin((t0 + t1) / 2), 0)
            r = R - out_
            S.face([(*arc(r, t0), z0), (*arc(r, t1), z0), (*arc(r, t1), z1), (*arc(r, t0), z1)], way)
            for z, e in ((z0, -1), (z1, 1)):
                S.face([(*arc(r, t0), z), (*arc(r, t1), z), (*arc(R, t1), z), (*arc(R, t0), z)], (0, 0, e))
    many, sunk = 7, 0.045 * w
    for i in range(n):  # the vault between them: rows of sunken panels
        z0, z1 = i * step + rib, (i + 1) * step - rib
        for k in range(many):
            t0, t1 = k * math.pi / many, (k + 1) * math.pi / many
            m, e = 0.16 * (t1 - t0), 0.16 * (t1 - t0) * R
            tm, way = (t0 + t1) / 2, None
            up = lambda t: (-math.cos(t), -math.sin(t), 0)
            for p, q, zs in (((t0, t0 + m), None, (z0, z1)), ((t1 - m, t1), None, (z0, z1))):
                S.face([(*arc(R, p[0]), zs[0]), (*arc(R, p[1]), zs[0]), (*arc(R, p[1]), zs[1]), (*arc(R, p[0]), zs[1])], up(sum(p) / 2), 0.85)
            for g, h in ((t0 + m, tm), (tm, t1 - m)):
                for za, zb in ((z0, z0 + e), (z1 - e, z1)):
                    S.face([(*arc(R, g), za), (*arc(R, h), za), (*arc(R, h), zb), (*arc(R, g), zb)], up((g + h) / 2), 0.85)
                S.face([(*arc(R + sunk, g), z0 + e), (*arc(R + sunk, h), z0 + e), (*arc(R + sunk, h), z1 - e), (*arc(R + sunk, g), z1 - e)], up((g + h) / 2), 0.45)
                for z, f in ((z0 + e, 1), (z1 - e, -1)):
                    S.face([(*arc(R, g), z), (*arc(R, h), z), (*arc(R + sunk, h), z), (*arc(R + sunk, g), z)], (0, 0, f), 0.6)
            for t, f in ((t0 + m, 1), (t1 - m, -1)):
                S.face([(*arc(R, t), z0 + e), (*arc(R, t), z1 - e), (*arc(R + sunk, t), z1 - e), (*arc(R + sunk, t), z0 + e)], (-math.sin(t) * f, math.cos(t) * f, 0), 0.6)
    if not through:
        _end(S, w, top, back, deep)
    M.__dict__.setdefault("bores", []).append((a, d, [(u + x, y) for x, y in o.arc(w, foot, top, 2, 20)], deep + (1.6 if through else 0.0), [first, len(M.P)]))


def _end(S: Shade, w, top, foot, deep) -> None:
    """The wall at the end of a passage that leads into the building: a lower arch in it, and behind that, in its own depth, a door under a round window."""
    ring = lambda x, y1, z: [(p, q, z) for p, q in o.arc(x, foot, y1, 2, 16)]
    w1, h1 = 0.52 * w, 0.46 * (top - foot)
    whole, hole, frame = ring(w, top, deep), ring(w1, foot + h1, deep), ring(w1 * 1.22, foot + h1 * 1.06, deep - 0.12)
    lip = [(x, y, deep) for x, y, _ in frame]
    r = [(x, y, deep + 1.7) for x, y, _ in hole]
    for i in range(1, len(whole)):
        k = (i + 1) % len(whole)
        S.face([lip[i], whole[i], whole[k], lip[k]], (0, 0, -1), 1.6)
        S.face([hole[i][:2] + (deep - 0.12,), frame[i], frame[k], hole[k][:2] + (deep - 0.12,)], (0, 0, -1), 2.2)
        mid = (-(frame[i][0] + frame[k][0]) / 2, foot + h1 * 0.6 - (frame[i][1] + frame[k][1]) / 2, 0)
        S.face([frame[i], frame[k], lip[k], lip[i]], tuple(-v for v in mid), 1.6)
        S.face([hole[i][:2] + (deep - 0.12,), hole[k][:2] + (deep - 0.12,), r[k], r[i]], mid, 0.9)
    S.face([hole[0], hole[1], r[1], r[0]], (0, 1, 0), 1.2, own=0.0)
    S.face(r, (0, 0, -1), 0.8)
    S.block(-w1 * 0.36, w1 * 0.36, foot, foot + h1 * 0.6, deep + 1.6, deep + 1.7, kind=TIMBER)
    S.block(-0.03, 0.03, foot, foot + h1 * 0.6, deep + 1.57, deep + 1.6, kind=IRON)
    y = foot + h1 * 1.16  # a ledge over the arch, and a round window in the lunette
    S.block(-w / 2, w / 2, y, y + 0.05 * w, deep - 0.06 * w, deep, 1.6)
    c, r0 = top - 0.36 * w, 0.13 * w
    T = np.linspace(0, o.TAU, 17)
    for t0, t1 in zip(T, T[1:]):
        P = lambda t, k, z: (k * math.cos(t), c + k * math.sin(t), z)
        S.face([P(t0, r0, deep - 0.1), P(t1, r0, deep - 0.1), P(t1, r0 * 1.3, deep - 0.1), P(t0, r0 * 1.3, deep - 0.1)], (0, 0, -1), 2.2)
        S.face([(0, c, deep - 0.02), P(t0, r0, deep - 0.02), P(t1, r0, deep - 0.02)], (0, 0, -1), kind=IRON)


def open_all(M) -> None:
    """Drive the holes for all passages through the finished building."""
    todo = M.__dict__.pop("bores", [])
    keep = [k for *_, k in todo]
    for a, d, outline, deep, _ in todo:
        bore(M, a, d, outline, -1.3, deep, keep)
