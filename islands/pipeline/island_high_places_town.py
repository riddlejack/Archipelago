"""The High places island: the town of Hallstatt as buildings, every roof fitted to the laser survey.

    python -m pipeline.island_high_places_town bake [--only near|far]
        offline and deterministic: reads the windows `island_high_places fetch` left in
        terrain_cache/source/hallstatt-als/ and writes, under site/public/_islands/high-places/,
        buildings.bin + buildings.json       every OpenStreetMap building whose footprint lies in the 1 m window
        buildings-far.bin + buildings-far.json   the rest of the bowl, simple gables from the 4 m surface model
    python -m pipeline.island_high_places_town check
        reads buildings.bin back, rasterises its roofs to a 0.25 m height grid and measures them against the
        1 m surface model in the old town, from the file and not from the fit (the JSON's `fit` is the fit's own
        account of the same marks); counts sliver triangles.

The method. A footprint is an OpenStreetMap ring in the island's map (x east, y north, metres). The 1 m
first-return surface (DSM) is sampled inside it (not where it lies on the ground: a yard, a ring drawn wide). A
footprint that is not near convex is cut at its reflex corners, and a part whose one roof does not explain the
survey is cut into strips across or along its ridge, the cuts found together and each paid for; every part is a
wing. A wing's roof is the lower envelope of planes (two for a gable, one for a mono-pitch, plus an end plane for
each hip or half-hip), found by a robust fit: ridges along each wall, across it and free, every ridge offset, Huber
weights, a cost capped sooner above the roof than below so a tree crown, a dormer or a neighbour's eave is an
outlier and not a storey. The kind (flat, mono-pitch, gable, half-hipped, hipped, pyramidal) is read off the fitted
planes; nothing is taken from tags. Where the fit is plainly a crown or a cliff (a main plane past 57 degrees, a
roof down to the ground, a hut taller than its footprint could carry), the wing is a gable at the default pitch at
the height the lower samples allow, and says so (`fit`).

The mesh. One wing is one closed prism: walls on its ring from the lowest ground at the footprint to the underside
of its roof, the roof a slab ROOF_EDGE thick that runs EAVE_OVERHANG past the wall at the eaves and GABLE_OVERHANG at
the gable ends. Wings of one building overlap (a wing that butts into a higher roof is run on into it until that
roof covers its ridge), so the joins are made by the depth buffer and not by cutting solids. Where a wall is shared
with a roof as high (a terrace row), the overhang on that edge is nothing, so no roof pokes out of its neighbour.
Faces are flat: no vertex is shared between two planes. Heights are metres above LAKE_LEVEL_M.
"""

import argparse
import hashlib
import json
import math
import sys

import numpy as np

from .island_high_places import LAKE_LEVEL_M, PUBLIC, WINDOWS, ll_to_xy, load_osm, load_window

EAVE_OVERHANG = 0.7     # the roof past the wall along an eave, metres on the map
GABLE_OVERHANG = 0.5    # and past a gable end
FLAT_OVERHANG = 0.25
ROOF_EDGE = 0.25        # the slab's thickness, measured vertically
WALL_SINK = 0.5         # walls start this far under the lowest ground at the footprint
DEFAULT_PITCH = math.tan(math.radians(35))
FAR_SIMPLIFY = 0.8      # the far file's footprints, Douglas-Peucker, metres

PART_WALL, PART_GABLE, PART_ROOF, PART_EDGE, PART_SHED = 0, 1, 2, 3, 4
PARTS = {
    "0": "wall (plaster)",
    "1": "gable-end wall above the eave line (timber on these houses)",
    "2": "roof top",
    "3": "roof edge (fascia) and the slab's underside (soffit)",
    "4": "the walls of a boathouse or shed (their roofs stay 2 and 3)",
}
# Left out of the mesh for modelling by hand: way id -> why.
HAND = {
    135659959: "Evangelische Kirche Hallstatt: the tower and spire of the cover photograph",
    128792132: "Pfarrkirche Maria am Berg: nave, choir and tower on the terrace above the town",
    348584798: "St. Michaels Kapelle / Beinhaus beside it",
}
SHED_TAGS = {"shed", "boathouse", "hut", "cabin", "farm_auxiliary", "cowshed", "carport", "garage", "garages",
             "roof", "kiosk", "toilets", "transformer_tower", "service"}
HOUSE_TAGS = {"hotel", "house", "apartments", "residential", "detached", "semidetached_house", "terrace", "church",
              "chapel", "retail", "school", "government", "public", "train_station"}

TAU = 1.2      # a residual past this costs no more
TAU_UP = 0.9   # ... sooner where the survey stands over the roof: a tree, a dormer, a chimney, a neighbour's eave
HUBER, HUBER_UP = 0.4, 0.25
END_GAIN = 2.5 # what a hip must buy, m2 x m2
FREE_RIDGE = 0.75  # a ridge that follows no wall must cost under this share of the best that does ...
NEAR_RIDGE = 0.92  # ... or this, if it is within 15 degrees of that one
SMAX = math.tan(math.radians(63))
OLD_TOWN = (-400.0, 400.0, -700.0, 700.0)  # x0, x1, y0, y1: where the pass marks are measured


# ---------------------------------------------------------------------------------------------- plane geometry

def _area(p):
    x, y = p[:, 0], p[:, 1]
    return 0.5 * float(np.dot(x, np.roll(y, -1)) - np.dot(np.roll(x, -1), y))


def _clean(p, tol=0.03):
    """A ring without repeated points, spikes, or points on the line between their neighbours (to tol metres)."""
    p = [np.asarray(v, float) for v in p]
    again = True
    while again and len(p) > 3:
        again = False
        n = len(p)
        for i in range(n):
            a, b, c = p[i - 1], p[i], p[(i + 1) % n]
            ab, ac = b - a, c - a
            lab, lac = math.hypot(*ab), math.hypot(*ac)
            if lab < tol or lac < 1e-9:
                drop = True
            else:
                drop = abs(ab[0] * ac[1] - ab[1] * ac[0]) / lac < tol
            if drop:
                del p[i]
                again = True
                break
    return np.array(p)


def _inside(pts, poly):
    x, y = pts[:, 0][:, None], pts[:, 1][:, None]
    x1, y1 = poly[:, 0][None, :], poly[:, 1][None, :]
    x2, y2 = np.roll(poly[:, 0], -1)[None, :], np.roll(poly[:, 1], -1)[None, :]
    cross = (y1 > y) != (y2 > y)
    with np.errstate(divide="ignore", invalid="ignore"):
        xi = x1 + (y - y1) * (x2 - x1) / (y2 - y1)
    return (np.sum(cross & (x < xi), axis=1) % 2) == 1


def _edge_dist(pts, poly):
    """Distance from each point to the ring's boundary."""
    a = poly[None, :, :]
    b = np.roll(poly, -1, axis=0)[None, :, :]
    p = pts[:, None, :]
    e = b - a
    t = np.clip(((p - a) * e).sum(-1) / np.maximum((e * e).sum(-1), 1e-12), 0, 1)
    d = p - (a + t[..., None] * e)
    return np.sqrt((d * d).sum(-1)).min(1)


def _hull(p):
    pts = sorted(set((round(float(x), 6), round(float(y), 6)) for x, y in p))
    if len(pts) < 3:
        return np.array(pts)

    def half(seq):
        out = []
        for q in seq:
            while len(out) >= 2 and ((out[-1][0] - out[-2][0]) * (q[1] - out[-2][1])
                                     - (out[-1][1] - out[-2][1]) * (q[0] - out[-2][0])) <= 0:
                out.pop()
            out.append(q)
        return out
    lo, up = half(pts), half(reversed(pts))
    return np.array(lo[:-1] + up[:-1])


def _clip(poly, tags, a, b, c, new):
    """Keep the side a x + b y + c >= 0 of a convex ring. tags[i] is the tag of edge i -> i + 1; the edge the cut
    makes is tagged `new`."""
    k = len(poly)
    if k == 0:
        return poly, tags
    s = poly[:, 0] * a + poly[:, 1] * b + c
    out, ot = [], []
    for i in range(k):
        j = (i + 1) % k
        if s[i] >= -1e-9:
            out.append(poly[i])
            if s[j] >= -1e-9:
                ot.append(tags[i])
            else:
                ot.append(tags[i])
                out.append(poly[i] + (s[i] / (s[i] - s[j])) * (poly[j] - poly[i]))
                ot.append(new)
        elif s[j] >= -1e-9:
            out.append(poly[i] + (s[i] / (s[i] - s[j])) * (poly[j] - poly[i]))
            ot.append(tags[i])
    if len(out) < 3:
        return np.zeros((0, 2)), []
    # drop points the cut left on top of each other
    keep = [i for i in range(len(out)) if math.hypot(*(out[i] - out[(i + 1) % len(out)])) > 1e-4]
    if len(keep) < 3:
        return np.zeros((0, 2)), []
    return np.array([out[i] for i in keep]), [ot[i] for i in keep]


def _offset_hull(hull, dist):
    """A convex ring grown by dist[i] metres past edge i: the intersection of the moved half-planes."""
    c, big = hull.mean(0), 1e4
    poly = np.array([[c[0] - big, c[1] - big], [c[0] + big, c[1] - big], [c[0] + big, c[1] + big],
                     [c[0] - big, c[1] + big]])
    tags = [-1] * 4
    k = len(hull)
    for i in range(k):
        a, b = hull[i], hull[(i + 1) % k]
        e = b - a
        n = np.array([e[1], -e[0]]) / math.hypot(*e)
        poly, tags = _clip(poly, tags, -n[0], -n[1], float(n @ a) + dist[i], i)
    return poly, tags


def _ray(poly, i, u):
    """From vertex i along u: the first other edge met. (t, edge index, point) or None."""
    n, o, best = len(poly), poly[i], None
    for j in range(n):
        if j == i or (j + 1) % n == i:
            continue
        a, b = poly[j], poly[(j + 1) % n]
        e, w = b - a, a - o
        den = u[0] * e[1] - u[1] * e[0]
        if abs(den) < 1e-9:
            continue
        t = (w[0] * e[1] - w[1] * e[0]) / den
        s = (w[0] * u[1] - w[1] * u[0]) / den
        if t > 1e-6 and -1e-9 <= s <= 1 + 1e-9 and (best is None or t < best[0]):
            best = (t, j, o + t * u)
    return best


def _chord_split(poly, i1, x1, i2, x2):
    """Two rings from one, cut along the chord x1 (on edge i1 -> i1 + 1) to x2 (on edge i2 -> i2 + 1)."""
    n = len(poly)

    def walk(a, b):
        out, k = [], (a + 1) % n
        while True:
            out.append(poly[k])
            if k == b:
                return out
            k = (k + 1) % n
    a = _clean([x1] + walk(i1, i2) + [x2])
    b = _clean([x2] + walk(i2, i1) + [x1])
    return a, b


def _line_split(poly, o, u):
    """Cut a ring along the line through o with direction u, at the longest stretch of the line inside it."""
    nrm = np.array([-u[1], u[0]])
    s = (poly - o) @ nrm
    s = np.where(np.abs(s) < 1e-6, 1e-6, s)
    n, hits = len(poly), []
    for i in range(n):
        j = (i + 1) % n
        if (s[i] > 0) != (s[j] > 0):
            x = poly[i] + (s[i] / (s[i] - s[j])) * (poly[j] - poly[i])
            hits.append((float((x - o) @ u), i, x))
    hits.sort(key=lambda v: v[0])
    if len(hits) < 2:
        return None
    k = max(range(0, len(hits) - 1, 2), key=lambda q: hits[q + 1][0] - hits[q][0])
    (_, i1, x1), (_, i2, x2) = hits[k], hits[k + 1]
    if i1 == i2:
        return None
    return _chord_split(poly, i1, x1, i2, x2)


def _axis(poly):
    """The ring's own direction: the length-weighted mean of its edges' directions folded to a quarter turn."""
    e = np.roll(poly, -1, axis=0) - poly
    ln = np.hypot(e[:, 0], e[:, 1])
    ang = np.arctan2(e[:, 1], e[:, 0])
    return float(np.arctan2((ln * np.sin(4 * ang)).sum(), (ln * np.cos(4 * ang)).sum()) / 4)


def _edge_dirs(poly):
    """The directions (radians, mod pi) of the ring's longer edges, and each turned a quarter."""
    e = np.roll(poly, -1, axis=0) - poly
    ln = np.hypot(e[:, 0], e[:, 1])
    out = []
    for i in np.argsort(-ln):
        if ln[i] < 0.3 * ln.max() or ln[i] < 2.0:
            break
        a = math.atan2(e[i, 1], e[i, 0]) % math.pi
        for c in (a, (a + math.pi / 2) % math.pi):
            if all(abs((c - o + math.pi / 2) % math.pi - math.pi / 2) > math.radians(2.5) for o in out):
                out.append(c)
    return out


# ---------------------------------------------------------------------------------------------- the survey

class Raster:
    def __init__(self, name):
        self.h, self.x0, self.y1, self.cell = load_window(name)
        self.rows, self.cols = self.h.shape

    def at(self, x, y):
        """Bilinear height at map points, metres above the lake."""
        fc = (np.asarray(x, float) - self.x0) / self.cell - 0.5
        fr = (self.y1 - np.asarray(y, float)) / self.cell - 0.5
        c0 = np.clip(np.floor(fc).astype(int), 0, self.cols - 2)
        r0 = np.clip(np.floor(fr).astype(int), 0, self.rows - 2)
        tx, ty = np.clip(fc - c0, 0, 1), np.clip(fr - r0, 0, 1)
        h = self.h
        v = (h[r0, c0] * (1 - tx) + h[r0, c0 + 1] * tx) * (1 - ty) + (h[r0 + 1, c0] * (1 - tx) + h[r0 + 1, c0 + 1] * tx) * ty
        return v.astype(np.float64) - LAKE_LEVEL_M

    def lattice(self, poly, step):
        """Points on the raster's own lattice (cell centres for step = cell) refined to `step`, inside the ring."""
        s = step
        x0 = self.x0 + s / 2 + math.floor((poly[:, 0].min() - self.x0) / s) * s
        y0 = self.y1 - s / 2 - math.floor((self.y1 - poly[:, 1].max()) / s) * s
        xs = np.arange(x0, poly[:, 0].max() + s, s)
        ys = np.arange(y0, poly[:, 1].min() - s, -s)
        gx, gy = np.meshgrid(xs, ys)
        pts = np.stack([gx.ravel(), gy.ravel()], 1)
        return pts[_inside(pts, poly)]


class Samples:
    """The survey inside one footprint: points P, heights h above the lake, distance d to the footprint's edge,
    and the area each point stands for."""

    def __init__(self, dsm, ring, step, dtm=None):
        self.P = dsm.lattice(ring, step)
        self.h = dsm.at(self.P[:, 0], self.P[:, 1]) if len(self.P) else np.zeros(0)
        self.d = _edge_dist(self.P, ring) if len(self.P) else np.zeros(0)
        # where the surface is at the ground inside a footprint (a yard, a terrace, a ring drawn wide) there is no
        # roof to fit; unless that is most of it, those samples are left out
        self.roof = np.ones(len(self.h), bool)
        if dtm is not None and len(self.h):
            up = self.h - dtm.at(self.P[:, 0], self.P[:, 1]) > 1.5
            if up.mean() >= 0.4:
                self.roof = up
        self.a = step * step
        self.dsm = dsm
        self.area = _area(ring)
        self.ground = None   # (lowest, highest, median) ground at the footprint, when known

    def within(self, poly, erode=(0.75, 0.4, 0.0), least=10):
        if not len(self.P):
            return np.zeros(0, bool)
        ins = _inside(self.P, poly)
        if (ins & self.roof).sum() >= least:
            ins &= self.roof
        m = ins
        for e in erode:
            m = ins & (self.d >= e)
            if m.sum() >= least:
                break
        return m


# ---------------------------------------------------------------------------------------------- the fit

def _rho(r):
    """What a residual (survey less roof) costs: its square, capped, and capped sooner above the roof. A
    first-return survey errs upward (a crown over the eave, a dormer), so the fit leans on the roof's own plane."""
    return np.where(r > 0, np.minimum(r * r, TAU_UP * TAU_UP), np.minimum(r * r, TAU * TAU))


def _gable_solve(p, c, h, iters=5):
    """K candidate ridges at once. p (K, N): each sample's distance across the ridge direction; c (K,): the
    ridge's offset; h (N,). The roof is zr - s1 * max(p - c, 0) - s2 * max(c - p, 0). Returns zr, s1, s2, cost."""
    dp = p - c[:, None]
    a1, a2 = np.maximum(dp, 0), np.maximum(-dp, 0)
    w = np.ones_like(dp)
    hh = h[None, :]
    for _ in range(iters):
        s0, s1_, s2_ = w.sum(1), (w * a1).sum(1), (w * a2).sum(1)
        s11, s22 = (w * a1 * a1).sum(1), (w * a2 * a2).sum(1)
        t0, t1, t2 = (w * hh).sum(1), (w * a1 * hh).sum(1), (w * a2 * hh).sum(1)
        i11 = np.where(s11 > 1e-6, 1 / np.maximum(s11, 1e-6), 0)
        i22 = np.where(s22 > 1e-6, 1 / np.maximum(s22, 1e-6), 0)
        den = s0 - s1_ * s1_ * i11 - s2_ * s2_ * i22
        zr = np.where(den > 1e-6, (t0 - s1_ * t1 * i11 - s2_ * t2 * i22) / np.maximum(den, 1e-6), t0 / np.maximum(s0, 1e-9))
        sl1 = np.clip((s1_ * zr - t1) * i11, 0, SMAX)
        sl2 = np.clip((s2_ * zr - t2) * i22, 0, SMAX)
        zr = (t0 + sl1 * s1_ + sl2 * s2_) / np.maximum(s0, 1e-9)
        r = hh - (zr[:, None] - sl1[:, None] * a1 - sl2[:, None] * a2)
        w = np.where(r > 0, HUBER_UP / np.maximum(r, HUBER_UP), HUBER / np.maximum(-r, HUBER))
    return zr, sl1, sl2, _rho(r).sum(1)


def _best_gable(P, h, thetas, cstep, iters=5, per_theta=False):
    """The best two-plane roof over samples P, h among ridge directions `thetas` (radians from east) and every
    ridge offset `cstep` apart, one step past each side included (those are mono-pitches)."""
    if len(h) == 0:
        return None
    rows, cs, th = [], [], []
    for t in thetas:
        p = P @ np.array([-math.sin(t), math.cos(t)])
        lo, hi = float(p.min()), float(p.max())
        c = np.concatenate([[lo - 1.0], np.arange(lo, hi + 1e-9, cstep), [hi + 1.0]])
        rows.append(np.broadcast_to(p, (len(c), len(p))))
        cs.append(c)
        th.append(np.full(len(c), t))
    cs, th = np.concatenate(cs), np.concatenate(th)
    n = len(h)
    chunk = max(1, int(3e6 // max(n, 1)))
    pm = np.concatenate(rows, 0)
    out = [[], [], [], []]
    for i in range(0, len(cs), chunk):
        res = _gable_solve(pm[i:i + chunk], cs[i:i + chunk], h, iters)
        for o, v in zip(out, res):
            o.append(v)
    zr, s1, s2, cost = (np.concatenate(o) for o in out)

    def pick(k):
        return {"theta": float(th[k]), "c": float(cs[k]), "zr": float(zr[k]), "s1": float(s1[k]), "s2": float(s2[k]),
                "cost": float(cost[k])}
    if per_theta:
        res = []
        for t in thetas:
            m = np.flatnonzero(th == t)
            res.append(pick(m[np.argmin(cost[m])]))
        return res
    return pick(int(np.argmin(cost)))


def _main_z(g, P):
    p = P @ np.array([-math.sin(g["theta"]), math.cos(g["theta"])])
    return g["zr"] - g["s1"] * np.maximum(p - g["c"], 0) - g["s2"] * np.maximum(g["c"] - p, 0)


def _fit_ends(P, h, g, poly, area_per):
    """Hips and half-hips: for each end of the ridge, a plane rising inward from the end wall, kept if the survey
    is lower than the gable there by more than the survey's own blur at a roof's edge would make it.
    Returns [end0, end1], each None or (base height at the wall, slope), and the long planes refitted."""
    d = np.array([math.cos(g["theta"]), math.sin(g["theta"])])
    nrm = np.array([-d[1], d[0]])
    l, lv, pv = P @ d, poly @ d, poly @ nrm
    l0, l1 = float(lv.min()), float(lv.max())
    eave = min(g["zr"] - g["s1"] * max(float(pv.max()) - g["c"], 0), g["zr"] - g["s2"] * max(g["c"] - float(pv.min()), 0))
    if g["zr"] - eave < 0.8 or l1 - l0 < 4.0:
        return [None, None], g
    slopes = np.tan(np.radians(np.arange(25, 66, 5)))
    ends = [None, None]
    for _ in range(2):
        mz = _main_z(g, P)
        bases = np.arange(eave - 0.5, g["zr"] - 0.6 + 1e-9, 0.25)
        if not len(bases):
            break
        for e in (0, 1):
            dist = (l - l0) if e == 0 else (l1 - l)
            o = ends[1 - e]
            base = mz if o is None else np.minimum(mz, o[0] + o[1] * ((l1 - l) if e == 0 else (l - l0)))
            c0 = float(_rho(h - base).sum()) * area_per
            cand = bases[:, None, None] + slopes[None, :, None] * dist[None, None, :]
            cost = _rho(h[None, None, :] - np.minimum(base[None, None, :], cand)).sum(-1) * area_per
            run = (g["zr"] - bases[:, None]) / slopes[None, :]
            cost = np.where((run >= 1.0) & (run <= 0.6 * (l1 - l0)), cost, np.inf)
            iz, isl = np.unravel_index(int(np.argmin(cost)), cost.shape)
            owned = float((cand[iz, isl] < base - 0.05).sum()) * area_per
            if np.isfinite(cost[iz, isl]) and c0 - cost[iz, isl] > max(END_GAIN, 0.08 * c0) and owned >= 3.0:
                ends[e] = (float(bases[iz]), float(slopes[isl]))
            else:
                ends[e] = None
        if ends[0] is None and ends[1] is None:
            break
        # the two long planes again, from the samples the ends do not own
        own = np.zeros(len(h), bool)
        for e in (0, 1):
            if ends[e] is not None:
                dist = (l - l0) if e == 0 else (l1 - l)
                own |= ends[e][0] + ends[e][1] * dist < mz
        if (~own).sum() >= 8:
            p = (P[~own] @ nrm)[None, :]
            zr, s1, s2, _ = _gable_solve(p, np.array([g["c"]]), h[~own])
            g = dict(g, zr=float(zr[0]), s1=float(s1[0]), s2=float(s2[0]))
    return ends, g


class Wing:
    """One closed part of a building: a ring and the planes whose lower envelope is its roof."""

    def __init__(self, poly, planes, kind, theta, zr):
        self.poly = poly
        self.planes = np.asarray(planes, float).reshape(-1, 3)  # a, b, c: z = a x + b y + c, map metres
        self.kind = kind
        self.theta = theta   # ridge direction, radians from east, or None
        self.zr = zr
        self.lo, self.hi = poly.min(0), poly.max(0)
        self.ext = poly
        self.cut_edges = []
        self.fit = "survey"

    def z(self, q):
        q = np.atleast_2d(q)
        return (q @ self.planes[:, :2].T + self.planes[:, 2]).min(1)

    def contains(self, q):
        if q[0] < self.lo[0] or q[0] > self.hi[0] or q[1] < self.lo[1] or q[1] > self.hi[1]:
            return False
        return bool(_inside(np.array([q]), self.poly)[0])


def _flat(poly, z):
    return Wing(poly, [[0.0, 0.0, z]], "flat", None, z)


def _wing_from(poly, g, ends, origin):
    """The fitted numbers (in coordinates about `origin`) as a Wing in map coordinates, and its kind."""
    t = g["theta"]
    d = np.array([math.cos(t), math.sin(t)])
    nrm = np.array([-d[1], d[0]])
    local = poly - origin
    pv, lv = local @ nrm, local @ d
    p_lo, p_hi, l0, l1 = float(pv.min()), float(pv.max()), float(lv.min()), float(lv.max())
    zr, s1, s2, c = g["zr"], g["s1"], g["s2"], g["c"]
    planes = []
    side1 = c < p_hi - 0.8   # is there roof on the p > c side
    side2 = c > p_lo + 0.8
    if side1:
        planes.append((-s1 * nrm[0], -s1 * nrm[1], zr + s1 * c))
    if side2:
        planes.append((s2 * nrm[0], s2 * nrm[1], zr - s2 * c))
    if not planes:
        return _flat(poly, zr)
    # a level roof with a short fall along one edge (the survey's blur at that edge, or a parapet) is a flat roof
    w1, w2, level = max(p_hi - c, 0.0), max(c - p_lo, 0.0), math.tan(math.radians(5))
    if (s1 < level and w2 < 0.25 * (p_hi - p_lo)) or (s2 < level and w1 < 0.25 * (p_hi - p_lo)):
        big, wide = (s1, w1) if w1 >= w2 else (s2, w2)
        return _flat(poly, zr - 0.5 * big * wide)
    rise = max(s1 * max(p_hi - c, 0) if side1 else 0, s2 * max(c - p_lo, 0) if side2 else 0)
    if rise < 0.45 or max(s1 if side1 else 0, s2 if side2 else 0) < math.tan(math.radians(4)):
        zmid = zr - 0.5 * rise
        return _flat(poly, zmid)
    kind = "gable" if (side1 and side2) else "mono-pitch"
    if kind == "mono-pitch":
        ends = [None, None]
        # the ridge of a mono-pitch is its high wall
        zr = zr - (s1 * max(p_lo - c, 0) if side1 else s2 * max(c - p_hi, 0))
    eave = min(zr - s1 * (p_hi - c) if side1 else 1e9, zr - s2 * (c - p_lo) if side2 else 1e9)
    hips = 0
    runs = 0.0
    for e, end in enumerate(ends):
        if end is None:
            continue
        zb, sh = end
        if e == 0:
            planes.append((sh * d[0], sh * d[1], zb - sh * l0))
        else:
            planes.append((-sh * d[0], -sh * d[1], zb + sh * l1))
        runs += (zr - zb) / sh
        if (zb - eave) / max(zr - eave, 1e-6) < 0.3:
            hips += 1
    if kind == "gable" and any(e is not None for e in ends):
        if hips == 2:
            kind = "pyramidal" if (l1 - l0) - runs < 1.2 else "hipped"
        else:
            kind = "half-hipped"
    planes = np.array(planes)
    # into map coordinates: z = a (x - ox) + b (y - oy) + c
    planes[:, 2] -= planes[:, 0] * origin[0] + planes[:, 1] * origin[1]
    return Wing(poly, planes, kind, t % math.pi, zr)


def _wing_cost(w, S, m):
    """What a fitted wing leaves unexplained over its samples, m2 x m2 (each residual squared, capped at TAU)."""
    if not m.any():
        return 0.0
    return float(_rho(S.h[m] - w.z(S.P[m])).sum()) * S.a


def _fit_wing(poly, S):
    """The roof of one wing from the survey samples inside it. Returns the wing and what it leaves unexplained."""
    m = S.within(poly)
    n = int(m.sum())
    origin = poly.mean(0)
    if n < 4:
        z = float(np.median(S.h[m])) if n else float(np.max(S.dsm.at(*(0.5 * (poly + origin)).T)))
        return _flat(poly, z), 0.0
    P, h = S.P[m] - origin, S.h[m]
    local = poly - origin
    # ridges to try first: along each longer wall and across it, and along the ring's own mean direction (the
    # bisector of a fan-shaped plot's two long walls) and across that
    dirs = _edge_dirs(local)
    for t in (_axis(local) % math.pi, (_axis(local) + math.pi / 2) % math.pi):
        if all(_angle_between(t, o) > math.radians(2.5) for o in dirs):
            dirs.append(t)
    ext = [float(np.ptp(local @ np.array([math.cos(t), math.sin(t)]))) for t in dirs]
    walls = _best_gable(P, h, dirs, 0.25, per_theta=True)
    g = min(walls, key=lambda r: r["cost"])
    gl = walls[int(np.argmax(ext))]   # the ring's long side, for when the survey cannot choose
    if gl["cost"] <= 1.12 * g["cost"] + 0.3 / S.a:
        g = gl
    small = n * S.a < 16.0
    if not small:
        coarse = [math.radians(a) for a in range(0, 180, 4)]
        res = sorted(_best_gable(P, h, coarse, 0.5, per_theta=True), key=lambda r: r["cost"])
        fine = sorted(set(round(res[0]["theta"] + math.radians(k), 6) for k in (-3, -2, -1, 0, 1, 2, 3)))
        gf = _best_gable(P, h, fine, 0.25)
        near = _angle_between(gf["theta"], g["theta"]) <= math.radians(15)
        if gf["cost"] < (NEAR_RIDGE if near else FREE_RIDGE) * g["cost"] - 1.0 / S.a:
            g = gf
    ends = [None, None]
    if not small:
        deep = m & (S.d >= 1.0)
        if deep.sum() * S.a >= 16.0:
            ends, g = _fit_ends(S.P[deep] - origin, S.h[deep], g, local, S.a)
    w = _wing_from(poly, g, ends, origin)
    why = _suspect(w, S, g, local)
    if why:
        w = _default_wing(poly, S, m, why)
    return w, _wing_cost(w, S, m)


def _suspect(w, S, g, local):
    """Is this fitted roof a tree crown or a cliff and not a roof? The reason, or None."""
    if S.ground is None:
        return None
    eave = _eave_under(w) + ROOF_EDGE
    pv = local @ np.array([-math.sin(g["theta"]), math.cos(g["theta"])])
    p_lo, p_hi = float(pv.min()), float(pv.max())
    w1, w2, wide, steep = p_hi - g["c"], g["c"] - p_lo, p_hi - p_lo, math.tan(math.radians(57))
    if (g["s1"] > steep and w1 > 0.4 * wide) or (g["s2"] > steep and w2 > 0.4 * wide):
        return "a main plane steeper than 57 degrees"
    lean = math.tan(math.radians(48))
    if (g["s1"] > lean and w1 > 0.75 * wide) or (g["s2"] > lean and w2 > 0.75 * wide):
        return "one plane steeper than 48 degrees over the whole wing"
    if eave < S.ground[2] + 1.0 and w.zr - eave > 2.5:
        return "a roof that comes down to the ground"
    if S.area < 40 and eave - S.ground[1] > max(6.0, 1.5 * math.sqrt(S.area)):
        return "too tall for its footprint"
    return None


def _default_wing(poly, S, m, why):
    """Where the survey shows a tree and not a roof: a gable at DEFAULT_PITCH along the ring's long side, its
    ridge as high as the lower samples say (a crown stands over a roof, never under it), within what the
    footprint could carry."""
    origin = poly.mean(0)
    local = poly - origin
    t = _axis(local)
    d = np.array([math.cos(t), math.sin(t)])
    if np.ptp(local @ d) < np.ptp(local @ np.array([-d[1], d[0]])):
        t += math.pi / 2
        d = np.array([math.cos(t), math.sin(t)])
    nrm = np.array([-d[1], d[0]])
    pv = local @ nrm
    c, half, s = 0.5 * float(pv.min() + pv.max()), 0.5 * float(np.ptp(pv)), DEFAULT_PITCH
    lo = S.ground[1] + 2.2 + s * half                       # the eave 2.2 m over the uphill ground at the least
    hi = S.ground[0] + max(3.0, 1.2 * math.sqrt(S.area)) + s * half   # and the downhill wall no taller than this
    zr = float(np.percentile(S.h[m] + s * np.abs((S.P[m] - origin) @ nrm - c), 30)) if m.any() else lo
    zr = max(lo, min(zr, max(hi, lo)))
    w = _wing_from(poly, {"theta": t, "c": c, "zr": zr, "s1": s, "s2": s}, [None, None], origin)
    w.fit = "default: " + why
    return w


def _fast_cost(P, h, theta, area_per):
    """What one roof costs over these samples, quickly: ridge along theta or across it, half-metre offsets."""
    if len(h) < 6:
        return float(_rho(h - np.median(h)).sum()) * area_per if len(h) else 0.0
    g = _best_gable(P, h, [theta, theta + math.pi / 2], 0.5, iters=4)
    return g["cost"] * area_per


CONC_ABS, CONC_REL = 3.0, 0.07   # a ring this far short of its hull (m2, share of its area) is cut at a corner
MIN_PART = 1.0
SPLIT_MIN_AREA = 40.0
MAX_WINGS = 24
SPLIT_RMS = 0.3                  # a wing fitted better than this is left whole
SPLIT_KEEP = 0.72                # a survey cut must leave under this share of the cost ...
SPLIT_LAMBDA = 6.0               # ... after paying this (m2 x m2) for the extra wing


def _thin(poly, least):
    """Is the ring a sliver: narrower than `least` metres on the whole (twice its area over its perimeter)?"""
    e = np.roll(poly, -1, axis=0) - poly
    return 2 * _area(poly) / max(float(np.hypot(e[:, 0], e[:, 1]).sum()), 1e-9) < least


def _concavity(poly):
    return _area(_hull(poly)) - _area(poly)


def _cut_concave(poly, S):
    """Cut a ring at a reflex corner, along one of the corner's own walls: the cut that the survey likes best and
    that leaves the two parts most nearly convex. None if the ring is near convex already."""
    area = _area(poly)
    if _concavity(poly) <= max(CONC_ABS, CONC_REL * area):
        return None
    n, best = len(poly), None
    for i in range(n):
        a, b, c = poly[i - 1], poly[i], poly[(i + 1) % n]
        e1, e2 = b - a, c - b
        l1, l2 = math.hypot(*e1), math.hypot(*e2)
        if e1[0] * e2[1] - e1[1] * e2[0] > -math.sin(math.radians(15)) * l1 * l2:
            continue
        for u in (e1 / l1, -e2 / l2):
            hit = _ray(poly, i, u)
            if hit is None or hit[0] < 0.3:
                continue
            pa, pb = _chord_split(poly, i, poly[i], hit[1], hit[2])
            if len(pa) < 3 or len(pb) < 3 or min(_area(pa), _area(pb)) < MIN_PART or _thin(pa, 0.3) or _thin(pb, 0.3):
                continue
            score = _concavity(pa) + _concavity(pb)
            for part in (pa, pb):
                m = S.within(part)
                score += _fast_cost(S.P[m] - part.mean(0), S.h[m], _axis(part), S.a)
            if best is None or score < best[0]:
                best = (score, pa, pb)
    return None if best is None else (best[1], best[2])


def _cut_by_survey(poly, S, wing, cost0):
    """Cut a near-convex ring into strips across its ridge, or along it, where several roofs explain the survey
    much better than the one already fitted (`wing`, leaving `cost0`): a terrace row under one footprint, a hotel
    of parallel gables. The cuts are found together (the best set of parallel cuts a metre apart or more, strips
    3 m wide or more, by dynamic programming), since one cut through a row of four gables buys nothing by itself.
    The strips are costed without hips, so the cuts have to earn their keep."""
    area = _area(poly)
    m = S.within(poly)
    if area < SPLIT_MIN_AREA or m.sum() * S.a < 30 or cost0 / max(m.sum() * S.a, 1) < SPLIT_RMS ** 2:
        return None
    origin = poly.mean(0)
    P, h, local = S.P[m] - origin, S.h[m], poly - origin
    t0 = wing.theta if wing.theta is not None else _axis(local)
    d = np.array([math.cos(t0), math.sin(t0)])
    best = None
    for u in (d, np.array([-d[1], d[0]])):
        t, tv = P @ u, local @ u
        lo, hi = float(tv.min()), float(tv.max())
        if hi - lo < 6.0:
            continue
        b = np.concatenate([[lo], np.arange(lo + 3.0, hi - 3.0 + 1e-6, 1.0), [hi]])
        order = np.argsort(t, kind="stable")
        ts, ps, hs = t[order], P[order], h[order]
        pos = np.searchsorted(ts, b)
        pos[0], pos[-1] = 0, len(ts)
        n, inf = len(b), 1e18
        memo = {}

        def strip(i, j):
            if (i, j) not in memo:
                if b[j] - b[i] < 3.0 - 1e-9 or (pos[j] - pos[i]) * S.a < 8.0:
                    memo[(i, j)] = inf
                else:
                    memo[(i, j)] = _fast_cost(ps[pos[i]:pos[j]], hs[pos[i]:pos[j]], t0, S.a)
            return memo[(i, j)]
        dp, prev = [inf] * n, [-1] * n
        dp[0] = 0.0
        for j in range(1, n):
            for i in range(j):
                if dp[i] >= inf:
                    continue
                v = dp[i] + strip(i, j) + (SPLIT_LAMBDA if i > 0 else 0.0)
                if v < dp[j]:
                    dp[j], prev[j] = v, i
        cuts, j = [], n - 1
        while prev[j] > 0:
            j = prev[j]
            cuts.append(float(b[j]))
        if cuts and (best is None or dp[n - 1] < best[0]):
            best = (dp[n - 1], u, sorted(cuts))
    if best is None or best[0] > SPLIT_KEEP * cost0:
        return None
    _, u, cuts = best
    along = np.array([-u[1], u[0]])
    parts, rest = [], poly
    for cut in cuts:
        res = _line_split(rest, origin + cut * u, along)
        if res is None:
            continue
        pa, pb = res
        if len(pa) < 3 or len(pb) < 3:
            continue
        if (pa.mean(0) - origin) @ u > (pb.mean(0) - origin) @ u:
            pa, pb = pb, pa
        if min(_area(pa), _area(pb)) < 6.0 or _thin(pa, 0.9) or _thin(pb, 0.9):
            continue
        parts.append(pa)
        rest = pb
    parts.append(rest)
    return parts if len(parts) > 1 else None


def _decompose(ring, S, survey_cuts=True):
    """A footprint as fitted wings."""
    todo, done = [(ring, 0)], []
    while todo:
        poly, depth = todo.pop()
        room = depth < 8 and len(todo) + len(done) < MAX_WINGS
        cut = _cut_concave(poly, S) if room else None
        wing = None
        if cut is None:
            wing, cost = _fit_wing(poly, S)
            if room and survey_cuts:
                cut = _cut_by_survey(poly, S, wing, cost)
        if cut is None:
            done.append(wing)
        else:
            for part in reversed(cut):
                todo.append((part, depth + 1))
    return done


# ---------------------------------------------------------------------------------------------- the mesh

class Mesh:
    def __init__(self):
        self.pos, self.nrm, self.uv, self.part, self.bld, self.idx = [], [], [], [], [], []
        self.n = 0
        self.first = 0

    def face(self, pts, nrm, uv, part, bld):
        """A flat convex face as a fan. Points on top of each other or on the line between their neighbours go."""
        pts, uv = np.asarray(pts, float), np.asarray(uv, float)
        keep = list(range(len(pts)))
        again = True
        while again and len(keep) >= 3:
            again = False
            for q in range(len(keep)):
                a, b, c = pts[keep[q - 1]], pts[keep[q]], pts[keep[(q + 1) % len(keep)]]
                ac = c - a
                lac = np.linalg.norm(ac)
                if np.linalg.norm(b - a) < 0.02 or lac < 1e-6 or np.linalg.norm(np.cross(b - a, ac)) / lac < 0.01:
                    del keep[q]
                    again = True
                    break
        if len(keep) < 3:
            return
        pts, uv = pts[keep], uv[keep]
        nw = np.zeros(3)
        for q in range(len(pts)):
            a, b = pts[q], pts[(q + 1) % len(pts)]
            nw += np.array([(a[1] - b[1]) * (a[2] + b[2]), (a[2] - b[2]) * (a[0] + b[0]), (a[0] - b[0]) * (a[1] + b[1])])
        if np.linalg.norm(nw) < 2e-4:
            return
        if nw @ nrm < 0:
            pts, uv = pts[::-1], uv[::-1]
        k = len(pts)
        tris = []
        for q in range(1, k - 1):
            a, b, c = pts[0], pts[q], pts[q + 1]
            longest = max(np.linalg.norm(b - a), np.linalg.norm(c - b), np.linalg.norm(a - c))
            if np.linalg.norm(np.cross(b - a, c - a)) / max(longest, 1e-9) >= 0.005:   # no slivers
                tris.append((self.n, self.n + q, self.n + q + 1))
        if not tris:
            return
        self.idx.extend(tris)
        self.pos.append(pts)
        self.nrm.append(np.tile(nrm, (k, 1)))
        self.uv.append(uv)
        self.part.append(np.full(k, part, np.uint8))
        self.bld.append(np.full(k, bld, np.uint16))
        self.n += k

    def mark(self):
        first, self.first = self.first, 3 * len(self.idx)
        return first, self.first - first

    def arrays(self):
        if not self.pos:
            z = np.zeros((0, 3), np.float32)
            return z, z, np.zeros((0, 2), np.float32), np.zeros(0, np.uint8), np.zeros(0, np.uint16), np.zeros((0, 3), np.uint32)
        return (np.concatenate(self.pos).astype(np.float32), np.concatenate(self.nrm).astype(np.float32),
                np.concatenate(self.uv).astype(np.float32), np.concatenate(self.part), np.concatenate(self.bld),
                np.array(self.idx, np.uint32))


def _eave_under(w):
    """The height of the underside of the roof at the wing's eave walls: the lower quartile of the wall tops."""
    poly = w.poly
    mids = 0.5 * (poly + np.roll(poly, -1, axis=0))
    return float(np.percentile(np.concatenate([w.z(poly), w.z(mids)]), 25)) - ROOF_EDGE


def _extend(wings, ring):
    """Run each wing on past its cuts: a hand's width into a neighbour as high, or, where it butts into a higher
    roof, as far as that roof takes to cover its ridge."""
    for w in wings:
        poly, n = w.poly, len(w.poly)
        mids = 0.5 * (poly + np.roll(poly, -1, axis=0))
        cut = _edge_dist(mids, ring) > 0.03
        out = []
        w.cut_edges = []
        for k in range(n):
            a, b = poly[k], poly[(k + 1) % n]
            out.append(a)
            if not cut[k]:
                continue
            e = b - a
            ln = math.hypot(*e)
            nrm = np.array([e[1], -e[0]]) / ln
            ztop = float(w.z(a + np.linspace(0, 1, 5)[:, None] * e).max())
            run = 0.1
            others = [v for v in wings if v is not w]
            near = next((v for v in others if v.contains(mids[k] + 0.3 * nrm)), None)
            # only a gable end runs on (its roof keeps its heights along the ridge); an eave or a mono-pitch's
            # high wall run on would dive under the ground or climb out through the neighbour
            gable_end = w.theta is not None and abs(float(e @ np.array([math.cos(w.theta), math.sin(w.theta)]))) / ln < math.cos(math.radians(45))
            reach = min(12.0, float(np.ptp(poly @ nrm)))   # no further than the wing is long
            if gable_end and near is not None and float(near.z(mids[k] + 0.3 * nrm)[0]) < ztop - 0.1:
                for dist in np.arange(0.5, reach + 0.01, 0.25):
                    q = mids[k] + dist * nrm
                    v = next((v for v in others if v.contains(q)), None)
                    if v is None:
                        break
                    if float(v.z(q)[0]) >= ztop:
                        run = dist + 0.1
                        break
            if run > 0.1 and float(w.z(a + run * nrm + np.linspace(0, 1, 5)[:, None] * e).max()) < ztop - 0.3:
                run = 0.1   # a hipped end: its plane falls as it runs on
            out.append(a + run * nrm)
            out.append(b + run * nrm)
            w.cut_edges.append(len(out) - 2)
        w.ext = _clean(out, 0.01) if len(out) > n else poly


def _covered(w, a, b, nrm, index):
    """Is the edge a -> b of wing w up against another roof as high? (Then it gets no overhang.)"""
    hits = 0
    for t in (0.2, 0.5, 0.8):
        q = a + t * (b - a) + 0.35 * nrm
        zw = float(w.z(q)[0])
        for v in index.at(q):
            if v is not w and v.contains(q) and float(v.z(q)[0]) >= zw - 0.35:
                hits += 1
                break
    return hits >= 2


class WingIndex:
    def __init__(self, wings, cell=20.0):
        self.cell, self.grid = cell, {}
        for w in wings:
            for i in range(int(math.floor(w.lo[0] / cell)), int(math.floor(w.hi[0] / cell)) + 1):
                for j in range(int(math.floor(w.lo[1] / cell)), int(math.floor(w.hi[1] / cell)) + 1):
                    self.grid.setdefault((i, j), []).append(w)

    def at(self, q):
        return self.grid.get((int(math.floor(q[0] / self.cell)), int(math.floor(q[1] / self.cell))), ())


def _roof_uv(q, plane, origin):
    """Metres along the eave (u) and up the slope (v) for map points q on a roof plane."""
    g = np.array(plane[:2])
    s = math.hypot(*g)
    r = q - origin
    if s < 1e-6:
        return r.copy()
    gh = g / s
    return np.stack([r @ np.array([gh[1], -gh[0]]), (r @ gh) * math.sqrt(1 + s * s)], 1)


def _build_wing(mesh, w, zbase, bld, index, shed, lean):
    """One wing's faces. `lean`: the far file's economy (no underside, no timber gable)."""
    ext = w.ext
    hull = _clean(_hull(ext), 0.05)
    if len(hull) < 3:
        return
    k = len(hull)
    ridge = None if w.theta is None else np.array([math.cos(w.theta), math.sin(w.theta)])
    slopes = np.hypot(w.planes[:, 0], w.planes[:, 1])
    gabled = w.kind in ("gable", "half-hipped", "mono-pitch")
    dist = []
    for i in range(k):
        a, b = hull[i], hull[(i + 1) % k]
        e = b - a
        ln = math.hypot(*e)
        nrm = np.array([e[1], -e[0]]) / ln
        if index is not None and _covered(w, a, b, nrm, index):
            dist.append(0.0)
        elif slopes.max() < 1e-6:
            dist.append(FLAT_OVERHANG)
        elif gabled and abs(float(e @ ridge)) / ln < math.cos(math.radians(45)):
            dist.append(GABLE_OVERHANG)
        else:
            dist.append(EAVE_OVERHANG)
    outline, _ = _offset_hull(hull, dist)
    origin = w.poly.mean(0)
    run = 0.0
    for i, pl in enumerate(w.planes):
        poly, tags = outline, ["o"] * len(outline)
        for j, pj in enumerate(w.planes):
            if j != i and len(poly):
                poly, tags = _clip(poly, tags, pj[0] - pl[0], pj[1] - pl[1], pj[2] - pl[2], "i")
        if len(poly):   # a roof never dips under the wall's foot
            poly, tags = _clip(poly, tags, pl[0], pl[1], pl[2] - (zbase + WALL_SINK + ROOF_EDGE + 0.3), "o")
        if len(poly) < 3 or _area(poly) < 0.02:
            continue
        z = poly @ pl[:2] + pl[2]
        nrm = np.array([-pl[0], -pl[1], 1.0])
        nrm /= np.linalg.norm(nrm)
        uv = _roof_uv(poly, pl, origin)
        top = np.column_stack([poly, z])
        mesh.face(top, nrm, uv, PART_ROOF, bld)
        if not lean:
            mesh.face(np.column_stack([poly, z - ROOF_EDGE]), -nrm, uv, PART_EDGE, bld)
        for q in range(len(poly)):
            if tags[q] != "o" or lean:
                continue
            r = (q + 1) % len(poly)
            e = poly[r] - poly[q]
            ln = math.hypot(*e)
            if ln < 0.02:
                continue
            en = np.array([e[1] / ln, -e[0] / ln, 0.0])
            quad = [[*poly[q], z[q] - ROOF_EDGE], [*poly[r], z[r] - ROOF_EDGE], [*poly[r], z[r]], [*poly[q], z[q]]]
            mesh.face(quad, en, [[run, 0], [run + ln, 0], [run + ln, ROOF_EDGE], [run, ROOF_EDGE]], PART_EDGE, bld)
            run += ln
    # walls
    zeave = _eave_under(w)
    n = len(ext)
    run = 0.0
    pa, pc = w.planes[:, :2], w.planes[:, 2]
    for q in range(n):
        a, b = ext[q], ext[(q + 1) % n]
        e = b - a
        ln = math.hypot(*e)
        if ln < 0.02:
            continue
        en = np.array([e[1] / ln, -e[0] / ln, 0.0])
        fa, fb = pa @ a + pc, pa @ b + pc
        ts = {0.0, 1.0}
        df = fb - fa
        for i in range(len(fa)):
            for j in range(i + 1, len(fa)):
                den = df[i] - df[j]
                if abs(den) > 1e-12:
                    t = (fa[j] - fa[i]) / den
                    if 1e-4 < t < 1 - 1e-4:
                        ts.add(float(t))
        ts = np.array(sorted(ts))
        top = (fa[None, :] + ts[:, None] * df[None, :]).min(1) - ROOF_EDGE
        top = np.maximum(top, zbase + 0.3)
        timber = (gabled and not lean and ridge is not None
                  and abs(float(e @ ridge)) / ln < math.cos(math.radians(45)) and top.max() > zeave + 0.15)
        if timber:
            # where the top crosses the eave line
            extra = []
            for i in range(len(ts) - 1):
                u, v = top[i] - zeave, top[i + 1] - zeave
                if u * v < 0:
                    extra.append(ts[i] + (ts[i + 1] - ts[i]) * u / (u - v))
            if extra:
                ts = np.array(sorted(set(ts.tolist()) | set(extra)))
                top = np.maximum((fa[None, :] + ts[:, None] * df[None, :]).min(1) - ROOF_EDGE, zbase + 0.3)
        low = np.minimum(top, zeave) if timber else top

        def at(t, z):
            return [a[0] + t * e[0], a[1] + t * e[1], z], [run + t * ln, z - zbase]
        pts = [at(0.0, zbase), at(1.0, zbase)] + [at(float(t), float(z)) for t, z in zip(ts[::-1], low[::-1])]
        mesh.face([p for p, _ in pts], en, [u for _, u in pts], PART_SHED if shed else PART_WALL, bld)
        if timber:
            up = np.flatnonzero(top >= zeave - 1e-9)
            pts = [at(float(ts[up[0]]), zeave), at(float(ts[up[-1]]), zeave)]
            pts += [at(float(ts[i]), float(top[i])) for i in up[::-1] if top[i] > zeave + 1e-6]
            mesh.face([p for p, _ in pts], en, [u for _, u in pts], PART_SHED if shed else PART_GABLE, bld)
        run += ln


# ---------------------------------------------------------------------------------------------- the town

def _ring_of(way):
    p = np.array([ll_to_xy(g["lat"], g["lon"]) for g in way["geometry"]])
    if len(p) > 1 and np.allclose(p[0], p[-1]):
        p = p[:-1]
    if len(p) < 3:
        return None
    if _area(p) < 0:
        p = p[::-1]
    p = _clean(p, 0.03)
    return p if len(p) >= 3 and _area(p) > 1.5 else None


def _in_window(ring, name, margin=2.0):
    _, x0, y0, x1, y1, _, _ = WINDOWS[name]
    return (ring[:, 0].min() > x0 + margin and ring[:, 0].max() < x1 - margin
            and ring[:, 1].min() > y0 + margin and ring[:, 1].max() < y1 - margin)


def _seed(way_id):
    return int.from_bytes(hashlib.sha256(f"high-places-building-{way_id}".encode()).digest()[:4], "little")


def _ground(dtm, ring):
    """The ground at a footprint (its ring walked every half metre, and its inside): lowest, highest, median."""
    pts = [dtm.lattice(ring, max(dtm.cell, 1.0))]
    n = len(ring)
    for i in range(n):
        a, b = ring[i], ring[(i + 1) % n]
        k = max(2, int(math.hypot(*(b - a)) / 0.5) + 1)
        pts.append(a + np.linspace(0, 1, k)[:, None] * (b - a))
    pts = np.concatenate(pts)
    g = dtm.at(pts[:, 0], pts[:, 1])
    return float(g.min()), float(g.max()), float(np.median(g))


def _lake_distance(dtm):
    """Metres from every cell of the 1 m ground to the lake (the big flat piece at the lake's level)."""
    import cv2
    water = (np.abs(dtm.h - LAKE_LEVEL_M) < 0.06).astype(np.uint8)
    _, lab, stats, _ = cv2.connectedComponentsWithStats(water, connectivity=4)
    big = 1 + int(np.argmax(stats[1:, cv2.CC_STAT_AREA]))
    return cv2.distanceTransform((lab != big).astype(np.uint8), cv2.DIST_L2, 5) * dtm.cell


def _bearing(theta):
    """A ridge direction (radians from east) as a compass bearing in [0, 180)."""
    return None if theta is None else round((90.0 - math.degrees(theta)) % 180.0, 1)


def _roof_at(wings, pts):
    """The roof top over map points: the highest wing whose ring holds the point. NaN where none does."""
    z = np.full(len(pts), np.nan)
    for w in wings:
        m = _inside(pts, w.poly)
        if m.any():
            zw = w.z(pts[m])
            z[m] = np.where(np.isnan(z[m]), zw, np.maximum(z[m], zw))
    return z


def _trimmed_rms(r, trim=0.10):
    r = np.sort(np.abs(r))
    k = max(1, int(math.ceil(len(r) * (1 - trim))))
    return float(np.sqrt(np.mean(r[:k] ** 2)))


def _survey_ridge(dsm, poly, ring):
    """What the survey alone says of a wing's ridge, with no model: the structure tensor of the 1 m surface's
    slope over the wing's cells, 1.5 m in from the footprint's edge and 1 m in from the wing's own (where the
    surface falls to the ground or to another roof, its slope is not the roof's), roof slopes only (8 to 52
    degrees). Returns (ridge direction in radians from east, coherence, two_sided, cells) or None."""
    pts = dsm.lattice(poly, dsm.cell)
    if len(pts):
        pts = pts[(_edge_dist(pts, ring) >= 1.5) & (_edge_dist(pts, poly) >= 1.0)]
    if len(pts) < 20:
        return None
    c = dsm.cell
    gx = (dsm.at(pts[:, 0] + c, pts[:, 1]) - dsm.at(pts[:, 0] - c, pts[:, 1])) / (2 * c)
    gy = (dsm.at(pts[:, 0], pts[:, 1] + c) - dsm.at(pts[:, 0], pts[:, 1] - c)) / (2 * c)
    mag = np.hypot(gx, gy)
    ok = (mag > 0.14) & (mag < 1.3)
    if ok.sum() < 16 or ok.mean() < 0.5:
        return None
    gx, gy = gx[ok], gy[ok]
    j = np.array([[np.sum(gx * gx), np.sum(gx * gy)], [np.sum(gx * gy), np.sum(gy * gy)]])
    val, vec = np.linalg.eigh(j)
    across = vec[:, 1]
    coh = float((val[1] - val[0]) / max(val[1] + val[0], 1e-9))
    proj = gx * across[0] + gy * across[1]
    two = min(float((proj > 0.14).mean()), float((proj < -0.14).mean())) >= 0.2
    theta = math.atan2(across[1], across[0]) + math.pi / 2
    return theta % math.pi, coh, two, int(ok.sum())


def _angle_between(t1, t2):
    return abs((t1 - t2 + math.pi / 2) % math.pi - math.pi / 2)


def _building_record(i, way, ring, wings, ground, first, count, rms, extra):
    tags = way.get("tags", {})
    main = max(wings, key=lambda w: _area(w.poly))
    eave = _eave_under(main) + ROOF_EDGE
    rec = {
        "i": i, "osm": way["id"], "name": tags.get("name"), "building": tags.get("building"),
        "centroid": [round(float(v), 2) for v in ring.mean(0)],
        "ground": round(ground[0], 2), "ground_high": round(ground[1], 2),
        "eave": round(eave, 2), "ridge": round(float(max(w.zr for w in wings)), 2),
        "roof": main.kind, "ridge_bearing": _bearing(main.theta),
        "area": round(_area(ring), 1), "fit_rms": None if rms is None else round(rms, 3),
        "first_index": first, "index_count": count, "seed": _seed(way["id"]),
        "wings": [{"roof": w.kind, "ridge_bearing": _bearing(w.theta), "ridge": round(float(w.zr), 2),
                   "eave": round(_eave_under(w) + ROOF_EDGE, 2), "area": round(_area(w.poly), 1), "fit": w.fit} for w in wings],
    }
    rec["fit"] = main.fit
    rec.update(extra)
    return rec


def _layout(nv, ni):
    off = {"position": 0, "normal": 12 * nv, "uv": 24 * nv, "building": 32 * nv, "part": 34 * nv}
    idx = (35 * nv + 3) // 4 * 4
    return {
        "endian": "little", "vertices": nv, "indices": ni, "triangles": ni // 3,
        "bytes": idx + 4 * ni,
        "blocks": [
            {"name": "position", "type": "f32", "items": 3, "offset": off["position"], "count": nv,
             "meaning": "x east, y north (metres from the island's origin, 47.5622 N 13.6493 E), z metres above the lake (LAKE_LEVEL_M)"},
            {"name": "normal", "type": "f32", "items": 3, "offset": off["normal"], "count": nv,
             "meaning": "unit, flat per face, same axes as position"},
            {"name": "uv", "type": "f32", "items": 2, "offset": off["uv"], "count": nv,
             "meaning": "metres, not 0..1. Walls (parts 0, 1, 4): u along the wing's ring, v up from the wall's foot. "
                        "Roof top and underside (2, and the soffit of 3): u along the eave, v up the slope (true length on the slope), "
                        "about the wing's centre. Roof edge (the fascia of 3): u along the edge, v 0 to the slab's thickness."},
            {"name": "building", "type": "u16", "items": 1, "offset": off["building"], "count": nv,
             "meaning": "index into `buildings` in this file"},
            {"name": "part", "type": "u8", "items": 1, "offset": off["part"], "count": nv, "meaning": "see `parts`"},
            {"name": "index", "type": "u32", "items": 1, "offset": idx, "count": ni,
             "meaning": "triangles, counter-clockwise seen from outside; a building's run is first_index, index_count"},
        ],
        "note": "Blocks are back to back, not interleaved; the index block starts on a multiple of 4 "
                "(zero padding after `part`). No vertex is shared between two faces.",
    }


def _write(stem, mesh, doc):
    pos, nrm, uv, part, bld, idx = mesh.arrays()
    nv, ni = len(pos), idx.size
    lay = _layout(nv, ni)
    buf = bytearray(lay["bytes"])
    for name, arr in (("position", pos), ("normal", nrm), ("uv", uv), ("building", bld), ("part", part), ("index", idx)):
        blk = next(b for b in lay["blocks"] if b["name"] == name)
        raw = np.ascontiguousarray(arr).astype(arr.dtype.newbyteorder("<")).tobytes()
        buf[blk["offset"]:blk["offset"] + len(raw)] = raw
    PUBLIC.mkdir(parents=True, exist_ok=True)
    (PUBLIC / f"{stem}.bin").write_bytes(bytes(buf))
    out = {"file": f"{stem}.bin", "layout": lay}
    out.update(doc)
    (PUBLIC / f"{stem}.json").write_text(json.dumps(out, ensure_ascii=False, separators=(",", ":")) + "\n")
    return lay


def _frame_doc():
    return {
        "frame": {"x": "metres east", "y": "metres north", "z": "metres above the lake",
                  "origin_lat_lon": [47.5622, 13.6493], "lake_level_m": LAKE_LEVEL_M,
                  "heights": "every height in this file is metres above lake_level_m (BEV Gebrauchshöhen Adria, EPSG:5778, less the lake)"},
        "parts": PARTS,
        "roof": {"eave_overhang_m": EAVE_OVERHANG, "gable_overhang_m": GABLE_OVERHANG, "flat_overhang_m": FLAT_OVERHANG,
                 "edge_m": ROOF_EDGE, "wall_sink_m": WALL_SINK,
                 "kinds": ["flat", "mono-pitch", "gable", "half-hipped", "hipped", "pyramidal"]},
        "fields": {"ground": "the lowest ground at the footprint (walls start wall_sink_m under it)",
                   "ground_high": "the highest ground at the footprint",
                   "eave": "the roof's top surface at the eave walls of the largest wing",
                   "ridge": "the highest ridge of the building",
                   "roof, ridge_bearing": "of the largest wing; bearing is degrees clockwise from north in [0, 180), null without a ridge",
                   "fit_rms": "metres: fitted roof against the 1 m surface model over the footprint's cells a metre in from its edge, worst tenth dropped; null under 4 cells",
                   "first_index, index_count": "the building's run in the index block", "seed": "u32, fixed by the way id",
                   "fit": "`survey`: the roof is fitted to the surface model. `default: <why>`: the survey showed a tree or a cliff "
                          "and not a roof, and the wing is a gable at the default pitch at a height the lower samples and the footprint allow"},
        "sources": {"surface": "BEV ALS DSM and DTM, 1 m, Stichtag 15.09.2025, CC BY 4.0, © BEV 2025",
                    "footprints": "© OpenStreetMap contributors, ODbL 1.0"},
    }


def bake_near(log=print):
    dsm, dtm = Raster("near-dsm"), Raster("near-dtm")
    lake = _lake_distance(dtm)
    ways = sorted((e for e in load_osm() if e["type"] == "way" and "building" in e.get("tags", {})), key=lambda e: e["id"])
    items, hand, skipped = [], [], []
    rings = {w["id"]: _ring_of(w) for w in ways}
    hand_rings = {i: rings[i] for i in HAND if rings.get(i) is not None}
    for way in ways:
        ring = rings[way["id"]]
        if ring is None or not _in_window(ring, "near-dsm"):
            continue
        if way["id"] in HAND:
            hand.append(_hand_record(way, ring, dsm, dtm, HAND[way["id"]]))
            continue
        # a ring that stands in a hand-modelled one is part of it (the bell tower of Maria am Berg is its own way)
        host = next((i for i, hr in hand_rings.items() if _inside(ring, hr).mean() >= 0.3
                     or _inside(ring.mean(0)[None, :], hr)[0]), None)
        if host is not None:
            hand.append(_hand_record(way, ring, dsm, dtm, f"stands in the ring of way {host}: {HAND[host].split(':')[0]}"))
            continue
        ground = _ground(dtm, ring)
        S = Samples(dsm, ring, 0.5 if _area(ring) < 150 else 1.0, dtm)
        S.ground = ground
        m = S.d >= min(0.75, 0.25 * math.sqrt(_area(ring)))
        tall = float(np.percentile(S.h[m], 75)) - ground[2] if m.any() else 0.0
        if tall < 1.6:
            skipped.append({"osm": way["id"], "building": way["tags"].get("building"), "name": way["tags"].get("name"),
                            "centroid": [round(float(v), 2) for v in ring.mean(0)],
                            "why": f"the surface model stands {tall:.1f} m over the ground here: nothing to build"})
            continue
        wings = _decompose(ring, S)
        items.append({"way": way, "ring": ring, "ground": ground, "wings": wings})
    log(f"near: {len(items)} buildings, {sum(len(it['wings']) for it in items)} wings fitted; "
        f"{len(hand)} left for hand modelling, {len(skipped)} skipped")
    for it in items:
        _extend(it["wings"], it["ring"])
    index = WingIndex([w for it in items for w in it["wings"]])
    mesh, recs, boathouses, lake_not = Mesh(), [], [], []
    for i, it in enumerate(items):
        way, ring, ground, wings = it["way"], it["ring"], it["ground"], it["wings"]
        tag = way["tags"].get("building")
        # the boathouse rule: within 12 m of the lake's edge, the ground within 1.5 m of its level
        pts = np.concatenate([ring, dtm.lattice(ring, 1.0)])
        rr = np.clip(((dtm.y1 - pts[:, 1]) / dtm.cell).astype(int), 0, dtm.rows - 1)
        cc = np.clip(((pts[:, 0] - dtm.x0) / dtm.cell).astype(int), 0, dtm.cols - 1)
        to_lake = float(lake[rr, cc].min())
        by_lake = to_lake <= 12.0 and ground[2] <= 1.5
        main = max(wings, key=lambda w: _area(w.poly))
        wall = _eave_under(main) - ground[0]
        house = by_lake and (tag in HOUSE_TAGS or wall > 5.5 or _area(ring) > 220)
        boat = by_lake and not house
        shed = boat or tag in SHED_TAGS
        zbase = ground[0] - WALL_SINK
        for w in wings:
            _build_wing(mesh, w, zbase, i, index, shed, lean=False)
        first, count = mesh.mark()
        # the fit, measured on the 1 m cells a metre in from the edge
        cells = dsm.lattice(ring, 1.0)
        rms = None
        if len(cells):
            cells = cells[_edge_dist(cells, ring) >= 1.0]
        if len(cells) >= 4:
            zr = _roof_at(wings, cells)
            ok = ~np.isnan(zr)
            if ok.sum() >= 4:
                rms = _trimmed_rms(zr[ok] - dsm.at(cells[ok, 0], cells[ok, 1]))
        extra = {"to_lake": round(to_lake, 1), "part4": bool(shed)}
        if boat:
            extra["boathouse"] = True
            boathouses.append(i)
        if house:
            lake_not.append({"i": i, "osm": way["id"], "why": f"by the lake rule, but a house: building={tag}, "
                             f"wall {wall:.1f} m, {_area(ring):.0f} m2"})
        recs.append(_building_record(i, way, ring, wings, ground, first, count, rms, extra))
    doc = _frame_doc()
    doc["counts"] = _counts(recs)
    doc["fit"] = _fit_summary(recs, items, dsm)
    doc["buildings"] = recs
    doc["boathouses"] = {"rule": "within 12 m of the lake's edge and the median ground at the footprint within 1.5 m of the lake; "
                                 "not a tagged house, hotel or church, walls under 5.5 m, under 220 m2. Their walls are part 4.",
                         "buildings": boathouses, "by_the_rule_but_houses": lake_not}
    doc["left_for_hand_modelling"] = hand
    doc["skipped"] = skipped
    lay = _write("buildings", mesh, doc)
    log(f"near: {lay['vertices']} vertices, {lay['triangles']} triangles, {lay['bytes'] / 1e6:.2f} MB; "
        f"old town fit: median {doc['fit']['old_town']['rms_median']} m, p90 {doc['fit']['old_town']['rms_p90']} m, "
        f"worst ridge {doc['fit']['old_town']['ridge_worst_deg']} deg")
    return doc


def _counts(recs):
    kinds, wings = {}, {}
    for r in recs:
        kinds[r["roof"]] = kinds.get(r["roof"], 0) + 1
        for w in r["wings"]:
            wings[w["roof"]] = wings.get(w["roof"], 0) + 1
    return {"buildings": len(recs), "wings": sum(len(r["wings"]) for r in recs),
            "buildings_by_roof": dict(sorted(kinds.items())), "wings_by_roof": dict(sorted(wings.items())),
            "wings_not_from_the_survey": sum(1 for r in recs for w in r["wings"] if w.get("fit", "survey") != "survey")}


def _is_old(c):
    return OLD_TOWN[0] < c[0] < OLD_TOWN[1] and OLD_TOWN[2] < c[1] < OLD_TOWN[3]


def _fit_summary(recs, items, dsm):
    """The pass marks as the fit sees them (`check` measures them again from the file)."""
    old = [r for r in recs if _is_old(r["centroid"])]
    rms = np.array([r["fit_rms"] for r in old if r["fit_rms"] is not None])
    ridges = []
    for r, it in zip(recs, items):
        if not _is_old(r["centroid"]):
            continue
        for w in it["wings"]:
            if w.theta is None or w.kind == "mono-pitch" or _area(w.poly) < 30 or w.fit != "survey":
                continue
            s = _survey_ridge(dsm, w.poly, it["ring"])
            if s is None or s[1] < 0.6 or not s[2]:
                continue
            ridges.append({"osm": r["osm"], "off_deg": round(math.degrees(_angle_between(s[0], w.theta)), 1),
                           "coherence": round(s[1], 2), "area": round(_area(w.poly), 1)})
    ridges.sort(key=lambda v: -v["off_deg"])
    return {"old_town": {
        "window": "|x| < 400, -700 < y < 700",
        "buildings": len(old), "measured": int(len(rms)),
        "wings_not_from_the_survey": sum(1 for r in old for w in r["wings"] if w["fit"] != "survey"),
        "rms_median": round(float(np.median(rms)), 3) if len(rms) else None,
        "rms_p90": round(float(np.percentile(rms, 90)), 3) if len(rms) else None,
        "ridges_checked": len(ridges),
        "ridge_worst_deg": ridges[0]["off_deg"] if ridges else None,
        "ridges_over_15_deg": [v for v in ridges if v["off_deg"] > 15.0],
        "ridge_check": "survey-fitted wings of 30 m2 or more with a ridge, where the survey shows one with no model: the structure tensor of the "
                       "1 m surface's slope over the wing's cells (1.5 m in from the footprint's edge, 1 m in from the wing's own, "
                       "roof slopes only) is two-sided with coherence 0.6 or more over 16 cells or more",
    }}


def _hand_record(way, ring, dsm, dtm, why):
    ground = _ground(dtm, ring)
    step = 0.5
    x0, y1 = math.floor(ring[:, 0].min()), math.ceil(ring[:, 1].max())
    xs = np.arange(x0 + step / 2, math.ceil(ring[:, 0].max()), step)
    ys = np.arange(y1 - step / 2, math.floor(ring[:, 1].min()), -step)
    gx, gy = np.meshgrid(xs, ys)
    pts = np.stack([gx.ravel(), gy.ravel()], 1)
    ins = _inside(pts, ring)
    h = dsm.at(pts[:, 0], pts[:, 1])
    grid = [[(round(float(h[r * len(xs) + c]), 2) if ins[r * len(xs) + c] else None) for c in range(len(xs))]
            for r in range(len(ys))]
    hi = h[ins]
    tags = way.get("tags", {})
    return {"osm": way["id"], "name": tags.get("name"), "building": tags.get("building"), "why": why,
            "tags": {k: v for k, v in sorted(tags.items()) if k in ("height", "roof:height", "roof:shape", "man_made", "tower:type", "building:levels")},
            "ring": [[round(float(x), 2), round(float(y), 2)] for x, y in ring],
            "centroid": [round(float(v), 2) for v in ring.mean(0)], "area": round(_area(ring), 1),
            "ground": round(ground[0], 2), "ground_high": round(ground[1], 2),
            "max": round(float(hi.max()), 2), "p50": round(float(np.median(hi)), 2), "p90": round(float(np.percentile(hi, 90)), 2),
            "max_at": [round(float(v), 2) for v in pts[ins][int(np.argmax(hi))]],
            "dsm_grid": {"cell": step, "x0": float(x0), "y1": float(y1), "cols": len(xs), "rows": len(ys),
                         "meaning": "heights[row][col] is the 1 m surface model (bilinear) at x = x0 + (col + 0.5) * cell, "
                                    "y = y1 - (row + 0.5) * cell; null outside the ring",
                         "heights": grid}}


# ---------------------------------------------------------------------------------------------- the far bowl

def _simplify(ring, tol):
    """Douglas-Peucker on a ring, opened at its two farthest-apart corners."""
    if len(ring) <= 4:
        return ring
    d = ((ring[:, None, :] - ring[None, :, :]) ** 2).sum(-1)
    i, j = np.unravel_index(int(np.argmax(d)), d.shape)
    i, j = min(i, j), max(i, j)

    def dp(pts):
        if len(pts) < 3:
            return pts[:-1]
        a, b = pts[0], pts[-1]
        e = b - a
        ln = math.hypot(*e)
        dist = np.abs((pts[:, 0] - a[0]) * e[1] - (pts[:, 1] - a[1]) * e[0]) / max(ln, 1e-9)
        k = int(np.argmax(dist))
        if dist[k] <= tol:
            return pts[:1]
        return np.concatenate([dp(pts[:k + 1]), dp(pts[k:])])
    out = np.concatenate([dp(ring[i:j + 1]), dp(np.concatenate([ring[j:], ring[:i + 1]]))])
    out = _clean(out, 0.03)
    return out if len(out) >= 3 and _area(out) > 0.6 * _area(ring) else ring


def _fit_far(ring, dsm, ground):
    """A simple gable from the 4 m surface: the ridge along the footprint's long side, DEFAULT_PITCH unless the
    footprint is big enough for the survey to say, the ridge's height from the cells that fall on the roof."""
    origin = ring.mean(0)
    local = ring - origin
    t = _axis(local)
    d = np.array([math.cos(t), math.sin(t)])
    if np.ptp(local @ d) < np.ptp(local @ np.array([-d[1], d[0]])):
        t += math.pi / 2
        d = np.array([math.cos(t), math.sin(t)])
    nrm = np.array([-d[1], d[0]])
    pv = local @ nrm
    p_lo, p_hi = float(pv.min()), float(pv.max())
    half = 0.5 * (p_hi - p_lo)
    cells = dsm.lattice(ring, dsm.cell)
    if len(cells):
        dist = _edge_dist(cells, ring)
        cells = cells[dist >= (0.7 if (dist >= 0.7).sum() >= 1 else 0.0)]
    h = dsm.at(cells[:, 0], cells[:, 1]) if len(cells) else np.zeros(0)
    P = cells - origin if len(cells) else np.zeros((0, 2))
    source = "default pitch"
    g = None
    if len(h) >= 14 and 2 * half >= 10 and np.ptp(local @ d) >= 12:
        g = _best_gable(P, h, [t, t + math.pi / 2], 0.5)
        r = h - _main_z(g, P)
        eave = g["zr"] - max(g["s1"] * max(p_hi - g["c"], 0), g["s2"] * max(g["c"] - p_lo, 0))
        if (_trimmed_rms(r) < 0.9 and max(g["s1"], g["s2"]) < math.tan(math.radians(50))
                and eave > ground[1] + 1.5 and g["zr"] - eave < 1.2 * half + 1.0):
            source = "fitted"
        else:
            g = None
    if g is None:
        c = 0.5 * (p_lo + p_hi)
        s = DEFAULT_PITCH
        low = ground[1] + 2.2   # an eave at least this high over the uphill ground
        if len(h):
            zr = float(np.median(h + s * np.abs(P @ nrm - c)))
        else:
            source = "default height"
            zr = float(dsm.at(origin[0], origin[1])) + 0.5 * s * half
        if zr < low + 0.6:
            zr = low + 0.6
            source = "default height" if source == "default pitch" and not len(h) else source
        area = _area(ring)
        if area < 80:   # a hut is not as tall as the trees over it
            cap = ground[1] + max(4.5, 1.3 * math.sqrt(area)) + s * half
            if zr > cap:
                zr, source = cap, "default height"
        s = min(s, max((zr - low) / max(half, 0.5), math.tan(math.radians(8))))
        g = {"theta": t, "c": c, "zr": zr, "s1": s, "s2": s, "cost": 0.0}
    return _wing_from(ring, g, [None, None], origin), source


def bake_far(log=print):
    dsm, dtm = Raster("bowl-dsm"), Raster("bowl-dtm")
    ways = sorted((e for e in load_osm() if e["type"] == "way" and "building" in e.get("tags", {})), key=lambda e: e["id"])
    items = []
    for way in ways:
        ring = _ring_of(way)
        if ring is None or _in_window(ring, "near-dsm") or not _in_window(ring, "bowl-dsm", 6.0):
            continue
        ring = _simplify(ring, FAR_SIMPLIFY)
        ground = _ground(dtm, ring)
        wing, source = _fit_far(ring, dsm, ground)
        items.append({"way": way, "ring": ring, "ground": ground, "wings": [wing], "source": source})
    index = WingIndex([it["wings"][0] for it in items])
    mesh, recs = Mesh(), []
    for i, it in enumerate(items):
        way, ring, ground, wing = it["way"], it["ring"], it["ground"], it["wings"][0]
        shed = way["tags"].get("building") in SHED_TAGS
        _build_wing(mesh, wing, ground[0] - WALL_SINK, i, index, shed, lean=True)
        first, count = mesh.mark()
        recs.append(_building_record(i, way, ring, [wing], ground, first, count, None,
                                     {"height_from": it["source"], "part4": bool(shed)}))
        recs[-1].pop("wings")
    doc = _frame_doc()
    doc["sources"]["surface"] = "BEV ALS DSM 4 m and DTM 2 m (windows of the 1 m rasters), Stichtag 15.09.2025, CC BY 4.0, © BEV 2025"
    doc["far"] = ("Buildings outside the 1 m window: one gable each, the ridge along the footprint's long side, "
                  f"{math.degrees(math.atan(DEFAULT_PITCH)):.0f} degrees unless `height_from` is `fitted`; the roof is its top face only "
                  "(with the overhang, no edge and no underside: it is meant to be seen from across the lake), no timber gable "
                  f"(parts 0, 2 and 4 only); footprints simplified to {FAR_SIMPLIFY} m.")
    src = {}
    for r in recs:
        src[r["height_from"]] = src.get(r["height_from"], 0) + 1
    doc["counts"] = dict(_counts([dict(r, wings=[]) for r in recs]), height_from=dict(sorted(src.items())))
    for key in ("wings", "wings_by_roof", "wings_not_from_the_survey"):
        doc["counts"].pop(key)
    doc["buildings"] = recs
    lay = _write("buildings-far", mesh, doc)
    log(f"far: {len(recs)} buildings, {lay['vertices']} vertices, {lay['triangles']} triangles, {lay['bytes'] / 1e6:.2f} MB; {src}")
    return doc


# ---------------------------------------------------------------------------------------------- reading it back

def load_mesh(stem="buildings"):
    doc = json.loads((PUBLIC / f"{stem}.json").read_text())
    raw = (PUBLIC / f"{stem}.bin").read_bytes()
    out = {}
    types = {"f32": "<f4", "u16": "<u2", "u8": "u1", "u32": "<u4"}
    for b in doc["layout"]["blocks"]:
        a = np.frombuffer(raw, dtype=types[b["type"]], count=b["count"] * b["items"], offset=b["offset"])
        out[b["name"]] = a.reshape(-1, b["items"]) if b["items"] > 1 else a
    return doc, out


def roof_raster(m, x0, y0, x1, y1, cell=0.25):
    """The mesh seen from straight above: the highest roof-top face over each cell centre. NaN where none."""
    cols, rows = int(round((x1 - x0) / cell)), int(round((y1 - y0) / cell))
    z = np.full((rows, cols), -np.inf)
    idx = m["index"].reshape(-1, 3)
    tri = idx[m["part"][idx[:, 0]] == PART_ROOF]
    p = m["position"].astype(np.float64)
    a, b, c = p[tri[:, 0]], p[tri[:, 1]], p[tri[:, 2]]
    lo = np.minimum(np.minimum(a, b), c)
    hi = np.maximum(np.maximum(a, b), c)
    keep = (hi[:, 0] > x0) & (lo[:, 0] < x1) & (hi[:, 1] > y0) & (lo[:, 1] < y1)
    for a_, b_, c_, lo_, hi_ in zip(a[keep], b[keep], c[keep], lo[keep], hi[keep]):
        c0, c1 = max(0, int((lo_[0] - x0) / cell)), min(cols, int((hi_[0] - x0) / cell) + 1)
        r0, r1 = max(0, int((y1 - hi_[1]) / cell)), min(rows, int((y1 - lo_[1]) / cell) + 1)
        if c0 >= c1 or r0 >= r1:
            continue
        xs = x0 + (np.arange(c0, c1) + 0.5) * cell
        ys = y1 - (np.arange(r0, r1) + 0.5) * cell
        gx, gy = np.meshgrid(xs, ys)
        den = (b_[1] - c_[1]) * (a_[0] - c_[0]) + (c_[0] - b_[0]) * (a_[1] - c_[1])
        if abs(den) < 1e-12:
            continue
        w0 = ((b_[1] - c_[1]) * (gx - c_[0]) + (c_[0] - b_[0]) * (gy - c_[1])) / den
        w1 = ((c_[1] - a_[1]) * (gx - c_[0]) + (a_[0] - c_[0]) * (gy - c_[1])) / den
        w2 = 1 - w0 - w1
        ins = (w0 >= -1e-9) & (w1 >= -1e-9) & (w2 >= -1e-9)
        if not ins.any():
            continue
        zz = w0 * a_[2] + w1 * b_[2] + w2 * c_[2]
        sub = z[r0:r1, c0:c1]
        sub[ins] = np.maximum(sub[ins], zz[ins])
    z[np.isinf(z)] = np.nan
    return z


def check(log=print):
    """The pass marks, measured from buildings.bin: its roofs rasterised to 0.25 m and averaged over each 1 m
    cell of the surface model, against that cell, over each footprint's cells a metre in from its edge."""
    doc, m = load_mesh("buildings")
    dsm = Raster("near-dsm")
    ways = {e["id"]: e for e in load_osm() if e["type"] == "way"}
    out = []
    for rec in doc["buildings"]:
        if not _is_old(rec["centroid"]):
            continue
        ring = _ring_of(ways[rec["osm"]])
        cells = dsm.lattice(ring, 1.0)
        if len(cells):
            cells = cells[_edge_dist(cells, ring) >= 1.0]
        if len(cells) < 4:
            continue
        x0, y0 = math.floor(ring[:, 0].min()) - 2.0, math.floor(ring[:, 1].min()) - 2.0
        x1, y1 = math.ceil(ring[:, 0].max()) + 2.0, math.ceil(ring[:, 1].max()) + 2.0
        i0, i1 = rec["first_index"], rec["first_index"] + rec["index_count"]
        sub = dict(m, index=m["index"][i0:i1])
        z = roof_raster(sub, x0, y0, x1, y1, 0.25)
        rows, cols = z.shape
        with np.errstate(invalid="ignore"):
            import warnings
            with warnings.catch_warnings():
                warnings.simplefilter("ignore", RuntimeWarning)
                blk = np.nanmean(z.reshape(rows // 4, 4, cols // 4, 4), axis=(1, 3))
        cc = ((cells[:, 0] - x0) // 1.0).astype(int)
        rr = ((y1 - cells[:, 1]) // 1.0).astype(int)
        zm = blk[rr, cc]
        ok = ~np.isnan(zm)
        if ok.sum() < 4:
            continue
        r = zm[ok] - dsm.at(cells[ok, 0], cells[ok, 1])
        out.append((rec["osm"], _trimmed_rms(r), int(ok.sum()), rec["i"]))
    rms = np.array([o[1] for o in out])
    idx = m["index"].reshape(-1, 3)
    p = m["position"].astype(np.float64)
    a, b, c = p[idx[:, 0]], p[idx[:, 1]], p[idx[:, 2]]
    area = 0.5 * np.linalg.norm(np.cross(b - a, c - a), axis=1)
    longest = np.maximum(np.maximum(np.linalg.norm(b - a, axis=1), np.linalg.norm(c - b, axis=1)), np.linalg.norm(a - c, axis=1))
    alt = 2 * area / np.maximum(longest, 1e-9)
    res = {"old_town_measured": len(out), "rms_median": round(float(np.median(rms)), 3),
           "rms_p90": round(float(np.percentile(rms, 90)), 3),
           "worst": [{"osm": o[0], "rms": round(o[1], 2), "cells": o[2], "i": o[3]} for o in sorted(out, key=lambda o: -o[1])[:10]],
           "triangles": int(len(idx)), "slivers_under_5mm": int((alt < 0.005).sum()), "smallest_altitude_m": round(float(alt.min()), 4),
           "bytes": doc["layout"]["bytes"]}
    log(json.dumps(res, indent=1))
    return res


def main(argv=None):
    p = argparse.ArgumentParser(description=__doc__.split("\n\n")[0])
    sub = p.add_subparsers(dest="cmd", required=True)
    b = sub.add_parser("bake")
    b.add_argument("--only", choices=("near", "far"))
    sub.add_parser("check")
    a = p.parse_args(argv)

    def log(*msg):
        print("high-places town:", *msg, file=sys.stderr, flush=True)
    if a.cmd == "bake":
        if a.only != "far":
            bake_near(log)
        if a.only != "near":
            bake_far(log)
    elif a.cmd == "check":
        check(lambda s: print(s))
    return 0


if __name__ == "__main__":
    sys.exit(main())
