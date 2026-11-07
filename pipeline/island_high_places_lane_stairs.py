"""High places' stairs as stone and the lanes' railings over their drops (November 7, Jack's night review E2: "There
aren't roads or streets connecting the houses", "You literally cannot walk between these houses. They're melted into the
cliff"). The levelling (island_high_places_streets.py) makes every OSM `steps` way and every lane steeper than 18 % a
profile of flights and landings in the inlay's 1 m heights; on that grid a stair was a ramp with 1 m teeth. Here each
of those profiles is cut into treads and risers (and its landings into slabs), the ground under them set to the
profile itself (not its nearest half-metre sample) and lowered where the drawn ground's triangles would stand through a
tread, and the lanes' edges that fall more than RAIL_DROP_M within 1.5 m found for a railing.

    called by island_high_places_streets.grade (the fabric bake), on the levelled ground, before the seat pass
    python -m pipeline.island_high_places_lane_stairs     checks the baked heights.bin against stairs.json

Writes beside the inlay: stairs.json (site/src/islands/high-places/lane-stairs.ts builds it), lane-rails.json (the
railing's runs, lane-rail.ts's kit, as rails.json's).
"""
import json
import math
from pathlib import Path

import cv2
import numpy as np
from scipy.ndimage import map_coordinates
from scipy.spatial import cKDTree

#: a tread's top over the levelled profile (the ground under it is the profile, and lower where the drawn triangles need)
DELTA = 0.03
#: the drawn ground at least this far under a tread's top (and the inlay's 16-bit heights' rounding inside it)
CLEAR = 0.015
#: risers: aimed at a tread of TREAD_AIM, held to RISER_M; step_count's own where it is tagged and in RISER_TAG_M
TREAD_AIM = 0.30
RISER_M = (0.12, 0.185)
RISER_TAG_M = (0.11, 0.23)
#: a profile flatter than this is a landing (a slab at its highest point); a landing rising more than LANDING_RISE_M is
#: cut into steps as a flight is
FLAT_G = 0.06
LANDING_RISE_M = 0.12
#: a stair's width: OSM `width`, else by class; never wider than its levelled band less 0.2 m each side, nor nearer a
#: house than HOUSE_GAP_M
STAIR_W = {"steps": 1.6, "footway": 1.8, "path": 1.4, "track": 2.2, "pedestrian": 2.4}
HOUSE_GAP_M = 0.1
#: a stair is built where the levelling stands in the ground (the ground at the centreline within ON_M of the profile,
#: the way owning the cell); runs shorter than RUN_MIN_M are left as ground
ON_M = 0.3
RUN_MIN_M = 1.5
#: cut.ts: the inlay's 2 m quads are drawn at 1 m where their nine samples stand more than REFINE_M off its triangles
REFINE_M = 0.2
#: THE LANE RAILINGS: a lane's edge whose ground falls more than RAIL_DROP_M within RAIL_OUT_M of it (the fabric bake's
#: rule for Gosaumühlstraße, whose railing stays rails.json's), in runs of RAIL_MIN samples (half a metre apart) or more;
#: none where a house stands within RAIL_HOUSE_M of the fall (its roof is at the lane's level), over the lake, by his spot
RAIL_DROP_M = 1.6
RAIL_OUT_M = 1.5
RAIL_MIN = 7
RAIL_HOUSE_M = 2.0
#: the railing's line this far inside the lane's edge (the kerb on the lane's level: past the edge the drawn ground is
#: already the fall's face, and the kerb's foot hung over it)
RAIL_IN_M = 0.5
RAIL_SKIP = ("Gosaumühlstraße",)
#: and none up the mountain (the top station's ways: summit.ts builds the Rudolfsturm's own; a run there met its tower)
RAIL_TOP_M = 250.0
#: the town's lanes (the roads, the forest's tracks and the paths up the wall have no railing of this kind)
RAIL_CLASSES = ("residential", "living_street", "pedestrian", "service", "footway", "unclassified", "steps", "path")
#: the place at the top of the Salzbergbahn builds its own paths and steps (summit-ground.ts buildSteps, timber-edged on
#: its kept ground): its ways (summit-plan.ts WAYS, written by island_high_places_summit.py) get no stone flight here,
#: nor the ground fitted to one (the proxy's walk of November 7: "loose block chunks on gravel" by the top station)
def _summit_ways():
    import re
    from pathlib import Path
    f = Path(__file__).resolve().parent.parent / "site/src/islands/high-places/summit-plan.ts"
    return {int(m) for m in re.findall(r"^\s*\[(\d+), '", f.read_text(), re.M)} if f.exists() else set()


#: his water stair and where-I-stood spot (streets.SPOT, map east, north): nothing built or moved within SPOT_M
SPOT = (59.34, 264.09)
SPOT_M = 25.0


# ---- THE DRAWN GROUND (cut.ts fineTopology, ported): which triangles the inlay's 1 m heights are drawn with
def topology(Y):
    """Per 2 m quad (qh x qw): refined (drawn as four 1 m quads), ae (split a-e, else b-c)."""
    A, B = Y[0:-1:2, 0:-1:2], Y[0:-1:2, 2::2]
    C, E = Y[2::2, 0:-1:2], Y[2::2, 2::2]
    M = Y[1::2, 1::2]
    offBC, offAE = np.abs(M - (B + C) / 2), np.abs(M - (A + E) / 2)
    ae = offAE < offBC
    mid = np.maximum.reduce([np.abs(Y[0:-1:2, 1::2] - (A + B) / 2), np.abs(Y[2::2, 1::2] - (C + E) / 2),
                             np.abs(Y[1::2, 0:-1:2] - (A + C) / 2), np.abs(Y[1::2, 2::2] - (B + E) / 2),
                             np.where(ae, offAE, offBC)])
    return mid > REFINE_M, ae


def _tri(fx, fz, P):
    """Barycentric weights of the point in triangle P (3 x (x, z))."""
    (px, pz), (qx, qz), (rx, rz) = P
    d = (qz - rz) * (px - rx) + (rx - qx) * (pz - rz)
    l1 = ((qz - rz) * (fx - rx) + (rx - qx) * (fz - rz)) / d
    l2 = ((rz - pz) * (fx - rx) + (px - rx) * (fz - rz)) / d
    return l1, l2, 1 - l1 - l2


def drawn(Y, topo, fx, fz):
    """The drawn surface at grid points (fx along columns, fz along rows): (heights, the triangle's three vertices as
    (row, col) index arrays (n x 3 each))."""
    h, w = Y.shape
    refined, ae2 = topo
    qh, qw = refined.shape
    x = np.clip(fx, 0, w - 1.0001)
    z = np.clip(fz, 0, h - 1.0001)
    qi = np.minimum(qw - 1, np.floor(x / 2).astype(int))
    qj = np.minimum(qh - 1, np.floor(z / 2).astype(int))
    n = len(x)
    out = np.zeros(n)
    VR = np.zeros((n, 3), int)
    VC = np.zeros((n, 3), int)
    R = lambda a, b: (a >= 0) & (b >= 0) & (a < qw) & (b < qh) & refined[np.clip(b, 0, qh - 1), np.clip(a, 0, qw - 1)]
    ref = refined[qj, qi]
    far, near, left, right = R(qi, qj - 1), R(qi, qj + 1), R(qi - 1, qj), R(qi + 1, qj)
    fan = ~ref & (far | near | left | right)
    plain = ~ref & ~fan

    def quad(sel, i0, j0, size, aediag):
        s = (x[sel] - i0) / size
        t = (z[sel] - j0) / size
        a, b = Y[j0, i0], Y[j0, i0 + size]
        c, e = Y[j0 + size, i0], Y[j0 + size, i0 + size]
        up = t >= s     # a-e split: (a, c, e) where t >= s, (a, e, b) else
        lo = s + t <= 1  # b-c split: (a, c, b) where s + t <= 1, (b, c, e) else
        v_ae = np.where(up, a + (e - c) * s + (c - a) * t, a + (b - a) * s + (e - b) * t)
        v_bc = np.where(lo, a + (b - a) * s + (c - a) * t, e + (e - c) * (s - 1) + (e - b) * (t - 1))
        out[sel] = np.where(aediag, v_ae, v_bc)
        # the vertices (row, col): a (j0, i0), b (j0, i0+size), c (j0+size, i0), e (j0+size, i0+size)
        J = np.stack([j0, j0, j0 + size, j0 + size], -1)
        I = np.stack([i0, i0 + size, i0, i0 + size], -1)
        pick = np.where(aediag[:, None], np.where(up[:, None], [0, 2, 3], [0, 3, 1]),
                        np.where(lo[:, None], [0, 2, 1], [1, 2, 3]))
        VR[sel] = np.take_along_axis(J, pick, 1)
        VC[sel] = np.take_along_axis(I, pick, 1)

    if ref.any():
        sel = np.nonzero(ref)[0]
        i0 = np.minimum(np.floor(x[sel]).astype(int), w - 2)
        j0 = np.minimum(np.floor(z[sel]).astype(int), h - 2)
        sub = np.abs(Y[j0, i0] - Y[j0 + 1, i0 + 1]) < np.abs(Y[j0, i0 + 1] - Y[j0 + 1, i0])
        quad(sel, i0, j0, 1, sub)
    if plain.any():
        sel = np.nonzero(plain)[0]
        quad(sel, qi[sel] * 2, qj[sel] * 2, 2, ae2[qj[sel], qi[sel]])
    for k in np.nonzero(fan)[0]:
        i, j = qi[k] * 2, qj[k] * 2
        ring = [(i, j)]
        if far[k]:
            ring.append((i + 1, j))
        ring.append((i + 2, j))
        if right[k]:
            ring.append((i + 2, j + 1))
        ring.append((i + 2, j + 2))
        if near[k]:
            ring.append((i + 1, j + 2))
        ring.append((i, j + 2))
        if left[k]:
            ring.append((i, j + 1))
        m = (i + 1, j + 1)
        best, bin_ = None, -np.inf
        for q in range(len(ring)):
            P = [m, ring[(q + 1) % len(ring)], ring[q]]
            l = _tri(x[k], z[k], P)
            if min(l) > bin_:
                bin_, best = min(l), (P, l)
            if min(l) >= 0:
                break
        P, l = best
        out[k] = sum(li * Y[pz, px] for li, (px, pz) in zip(l, P))
        VR[k] = [p[1] for p in P]
        VC[k] = [p[0] for p in P]
    return out, VR, VC


def quantise(g, meta):
    lo, hi = meta["min_m"], meta["max_m"]
    q = np.clip(np.round((g - lo) / (hi - lo) * 65535), 0, 65535)
    return (lo + q * (hi - lo) / 65535).astype(np.float32).astype(np.float64)


# ---- THE TREADS
def _riser(pitch, tag):
    if tag:
        return tag
    return float(np.clip(TREAD_AIM * pitch, *RISER_M))


def elements(us, zs, tag=None):
    """A stair's profile (arc length us, heights zs, half a metre apart) as treads and landing slabs:
    [(u0, u1, top, riser)] in order along it; each top DELTA over the profile's higher end, so the profile (the ground)
    runs through the inner corners and under every tread."""
    g = np.diff(zs) / np.maximum(np.diff(us), 1e-6)
    cls = np.where(g > FLAT_G, 1, np.where(g < -FLAT_G, -1, 0))
    runs = []  # [i0, i1, c]: samples i0..i1
    for k, c in enumerate(cls):
        if runs and runs[-1][2] == c:
            runs[-1][1] = k + 1
        else:
            runs.append([k, k + 1, int(c)])
    # (a short flat between two runs the same way is part of the flight; a short run between flats is a landing's)
    changed = True
    while changed and len(runs) > 1:
        changed = False
        for k, (i0, i1, c) in enumerate(runs):
            L = us[i1] - us[i0]
            if c == 0 and L < 0.8 and 0 < k < len(runs) - 1 and runs[k - 1][2] == runs[k + 1][2] != 0:
                runs[k - 1][1] = runs[k + 1][1]
                del runs[k:k + 2]
                changed = True
                break
            if c != 0 and abs(zs[i1] - zs[i0]) < 0.06 and len(runs) > 1:
                j = k - 1 if k > 0 else k + 1
                runs[j][0], runs[j][1] = min(runs[j][0], i0), max(runs[j][1], i1)
                if runs[j][2] != 0 and abs(zs[runs[j][1]] - zs[runs[j][0]]) < 0.06:
                    runs[j][2] = 0
                del runs[k]
                changed = True
                break
    els = []
    for i0, i1, c in runs:
        u0, u1 = float(us[i0]), float(us[i1])
        seg_u, seg_z = us[i0:i1 + 1], zs[i0:i1 + 1]
        H = float(seg_z.max() - seg_z.min())
        if c == 0 and H <= LANDING_RISE_M:
            els.append((u0, u1, float(seg_z.max()) + DELTA, 0.0))
            continue
        if c == 0:
            c = 1 if seg_z[-1] >= seg_z[0] else -1
            seg_z = np.maximum.accumulate(seg_z) if c > 0 else np.maximum.accumulate(seg_z[::-1])[::-1]
        r = _riser(H / max(u1 - u0, 1e-3), tag)
        n = max(1, int(round(H / r)))
        z_lo = float(seg_z.min())
        lv = z_lo + H * np.arange(n + 1) / n
        if c > 0:
            zm = np.maximum.accumulate(seg_z)
            cu = np.interp(lv, zm + np.arange(len(zm)) * 1e-9, seg_u)
        else:
            zm = np.maximum.accumulate(seg_z[::-1])
            cu = np.interp(lv, zm + np.arange(len(zm)) * 1e-9, seg_u[::-1])[::-1]
            lv = lv[::-1]
        cu[0], cu[-1] = u0, u1
        for k in range(n):
            a, b = float(cu[k]), float(cu[k + 1])
            if b - a < 1e-3:
                continue
            els.append((a, b, float(max(lv[k], lv[k + 1])) + DELTA, H / n))
    # (a sliver of a tread at a run's end is its neighbour's)
    out = []
    for e in els:
        if out and e[1] - e[0] < 0.1 and abs(e[2] - out[-1][2]) < 0.05:
            out[-1] = (out[-1][0], e[1], max(out[-1][2], e[2]), out[-1][3])
        else:
            out.append(e)
    return out


class Line:
    """A run's centreline: points (n x 2, grid col/row = metres north/east from the inlay's corner) by arc length."""

    def __init__(self, pts, us):
        self.p, self.u = pts, us

    def at(self, u):
        return np.stack([np.interp(u, self.u, self.p[:, 0]), np.interp(u, self.u, self.p[:, 1])], -1)

    def frame(self, u0, u1):
        """an element's frame: its middle, its unit direction (the chord), its normal (to the right)"""
        a, b = self.at(u0), self.at(u1)
        d = b - a
        L = float(np.hypot(*d))
        if L < 1e-6:
            d = self.at(min(u1 + 0.25, self.u[-1])) - self.at(max(u0 - 0.25, self.u[0]))
            L = float(np.hypot(*d)) or 1.0
        t = d / L
        return (a + b) / 2, t, np.array([-t[1], t[0]])


def _runs(valid):
    out, k = [], 0
    n = len(valid)
    while k < n:
        if not valid[k]:
            k += 1
            continue
        j = k
        while j + 1 < n and valid[j + 1]:
            j += 1
        out.append((k, j))
        k = j + 1
    return out


def stairs(s, ways, info, owner, street, ground, wgt, d_house, lw):
    """Every stair the levelling made, as runs of elements on its own profile: a list of dicts."""
    h, w = s.h, s.w
    out = []
    summit = _summit_ways()
    for i, v in sorted(info.items()):
        if v.get("kind") != "stair" or "z" not in v or _ramp(ways[i]) or ways[i]["id"] in summit:
            continue
        wy = ways[i]
        pts, u, z = v["pts"], v["u"], v["z"]
        pi = np.clip(np.round(pts).astype(int), [0, 0], [w - 1, h - 1])
        on = owner[pi[:, 1], pi[:, 0]] == i
        gz = map_coordinates(ground, [pts[:, 1], pts[:, 0]], order=1, mode="nearest")
        e, n = s.e0 + pts[:, 1] * s.cell, s.n0 + pts[:, 0] * s.cell
        far = np.hypot(e - SPOT[0], n - SPOT[1]) > SPOT_M
        valid = on & (np.abs(gz - z) < ON_M) & (wgt[pi[:, 1], pi[:, 0]] > 0.99) & (s.built[pi[:, 1], pi[:, 0]] == 0) & far
        # (a sample's gap is bridged)
        valid[1:-1] |= valid[:-2] & valid[2:]
        tag = None
        try:
            sc = int(wy["tags"].get("step_count"))
            tv = float(np.abs(np.diff(z)).sum())
            if sc > 0 and RISER_TAG_M[0] <= tv / sc <= RISER_TAG_M[1]:
                tag = tv / sc
        except (TypeError, ValueError):
            pass
        try:
            ww = float(str(wy["tags"].get("width", "")).replace(",", ".").split()[0])
        except (ValueError, IndexError):
            ww = STAIR_W.get(wy["cls"], 1.6)
        runs = []
        for a, b in _runs(valid):
            if u[b] - u[a] < RUN_MIN_M:
                continue
            P, U, Z = pts[a:b + 1], u[a:b + 1] - u[a], z[a:b + 1]
            dh = map_coordinates(d_house, [P[:, 1], P[:, 0]], order=1, mode="nearest") * s.cell
            half = float(min(ww / 2, lw[i] / 2 - 0.2, max(0.45, np.percentile(dh, 10) - HOUSE_GAP_M)))
            els = elements(U, Z, tag)
            if not els:
                continue
            runs.append(dict(line=Line(P, U), z=Z, els=els, half=half))
        if runs:
            out.append(dict(i=i, id=wy["id"], name=wy["tags"].get("name", ""), cls=wy["cls"], tags=wy["tags"], runs=runs))
    return out


def _footprint(run, along=5, across=9, sides=None):
    """Sample points over each element's tread (grid col/row), with its top: (fx, fz, top, element index). `sides`:
    per element its (left, right) half widths, else the run's half both sides."""
    X, Z, T, K = [], [], [], []
    hw = run["half"]
    for k, (u0, u1, top, _) in enumerate(run["els"]):
        c, t, nrm = run["line"].frame(u0, u1)
        L = u1 - u0
        aL, aR = sides[k] if sides is not None else (hw, hw)
        A = np.linspace(-L / 2 + 0.01, L / 2 - 0.01, along)
        B = np.linspace(-aL + 0.01, aR - 0.01, across)
        a, b = np.meshgrid(A, B, indexing="ij")
        p = c + t * a.ravel()[:, None] + nrm * b.ravel()[:, None]
        X.append(p[:, 0]); Z.append(p[:, 1]); T.append(np.full(len(p), top)); K.append(np.full(len(p), k))
    return np.concatenate(X), np.concatenate(Z), np.concatenate(T), np.concatenate(K)


#: the most the ground is lowered under a stair to clear its treads: on the stair's own band, and beside it
LOWER_M = (0.8, 0.25)
#: a tread is trimmed at the bank where the drawn ground still stands through it (its side wall holds the bank), to no
#: less than TRIM_MIN_M from the centreline; sampled every TRIM_STEP_M across
TRIM_MIN_M = 0.3
TRIM_STEP_M = 0.05


def fit(s, st, ground, owner, wgt):
    """The ground under the stairs: the profile itself (exact, not its nearest half-metre sample) over each run's own
    cells, then lowered vertex by vertex (by up to LOWER_M) wherever the drawn triangles stand through a tread; where
    the bank beside still stands through a tread's edge, the tread is trimmed there (each element's two half widths in
    run["sides"]). Returns (ground, stats)."""
    h, w = s.h, s.w
    g = ground.copy()
    band = np.zeros((h, w), bool)
    for sd in st:
        for run in sd["runs"]:
            P, U, Z = run["line"].p, run["line"].u, run["z"]
            lo = np.floor(P.min(0) - run["half"] - 2).astype(int)
            hi = np.ceil(P.max(0) + run["half"] + 2).astype(int)
            c0, r0 = max(lo[0], 0), max(lo[1], 0)
            c1, r1 = min(hi[0], w - 1), min(hi[1], h - 1)
            rr, cc = np.mgrid[r0:r1 + 1, c0:c1 + 1]
            own = (owner[rr, cc] == sd["i"]) & (wgt[rr, cc] > 0.99)
            rr, cc = rr[own], cc[own]
            if not len(rr):
                continue
            Q = np.stack([cc, rr], -1).astype(np.float64)
            # project on the run's polyline: the nearest sample's two segments
            _, nn = cKDTree(P).query(Q)
            best_d = np.full(len(Q), np.inf)
            best_u = np.zeros(len(Q))
            for o in (-1, 0):
                a = np.clip(nn + o, 0, len(P) - 2)
                A, B = P[a], P[a + 1]
                d = B - A
                L2 = np.maximum((d ** 2).sum(1), 1e-9)
                t = np.clip(((Q - A) * d).sum(1) / L2, 0, 1)
                dist = np.hypot(*(A + d * t[:, None] - Q).T)
                k = dist < best_d
                best_d[k], best_u[k] = dist[k], (U[a] + (U[a + 1] - U[a]) * t)[k]
            inside = (best_u > 0.25) & (best_u < U[-1] - 0.25) & (best_d <= run["half"] + 1.0)
            zz = np.interp(best_u, U, Z)
            g[rr[inside], cc[inside]] = zz[inside]
            band[rr[inside], cc[inside]] = True
    runs = [run for sd in st for run in sd["runs"]]
    if not runs:
        return g, dict(cells=0, lowered=0, left=0, trimmed=0, points=0)
    pts = [_footprint(run) for run in runs]
    fx = np.concatenate([p[0] for p in pts])
    fz = np.concatenate([p[1] for p in pts])
    top = np.concatenate([p[2] for p in pts])
    base = g.copy()
    floor = base - np.where(band, LOWER_M[0], LOWER_M[1])
    for it in range(12):
        Y = quantise(g, s.meta)
        D, VR, VC = drawn(Y, topology(Y), fx, fz)
        ex = D - (top - CLEAR)
        bad = ex > 0
        if not bad.any():
            break
        for k in range(3):
            np.minimum.at(g, (VR[bad, k], VC[bad, k]), Y[VR[bad, k], VC[bad, k]] - ex[bad] - 0.006)
        g = np.maximum(g, floor)
    # the treads trimmed at the bank: per element and side, the widest clear half width
    Y = quantise(g, s.meta)
    topo = topology(Y)
    trimmed = left = 0
    for run in runs:
        n = len(run["els"])
        hw = run["half"]
        steps = np.arange(0.0, hw + 1e-6, TRIM_STEP_M)
        sides = []
        for k, (u0, u1, tp, _) in enumerate(run["els"]):
            c, t, nrm = run["line"].frame(u0, u1)
            L = u1 - u0
            A = np.linspace(-L / 2 + 0.01, L / 2 - 0.01, 5)
            res = []
            for sgn in (-1, 1):
                a, b = np.meshgrid(A, steps, indexing="ij")
                p = c + t * a.ravel()[:, None] + nrm * (sgn * b.ravel())[:, None]
                D, _, _ = drawn(Y, topo, p[:, 0], p[:, 1])
                over = (D > tp - CLEAR).reshape(len(A), len(steps)).any(0)
                j = int(np.argmax(over)) if over.any() else len(steps)
                res.append(float(max(TRIM_MIN_M, steps[j - 1] if j > 0 else 0.0)) if j < len(steps) else hw)
            sides.append(tuple(res))
            trimmed += int(min(res) < hw - 1e-6)
        run["sides"] = sides
        fx2, fz2, top2, _ = _footprint(run, sides=sides)
        D2, _, _ = drawn(Y, topo, fx2, fz2)
        left += int((D2 > top2 - CLEAR + 0.006).sum())
    lowered = base - g
    return g, dict(cells=int(band.sum()), lowered=int((lowered > 0.005).sum()), lowered_max=float(lowered.max()),
                   left=left, points=len(fx), trimmed=trimmed)


# ---- THE LANES' RAILINGS
def lane_rails(s, ways, info, street, owner, ground, lw, densify, wgt):
    """The lanes' edges over a fall: runs of [east, north, y] (map metres; y the lane's level at the edge), and per run
    its way [OSM id, class]."""
    h, w = s.h, s.w
    near_house = cv2.distanceTransform((s.built == 0).astype(np.uint8), cv2.DIST_L2, 5) * s.cell < RAIL_HOUSE_M
    at = lambda a, p: map_coordinates(a, [p[..., 1], p[..., 0]], order=1, mode="nearest")
    stv = street.astype(np.float64)
    runs, which = [], []
    for i, wy in enumerate(ways):
        v = info.get(i, {})
        if not (v.get("kind") in ("ramp", "ramp*") or (v.get("kind") == "stair" and _ramp(wy))) or \
                wy["tags"].get("name") in RAIL_SKIP or wy["held"] or wy["cls"] not in RAIL_CLASSES:
            continue
        pts, u = densify(wy["p"], s.cell)
        if len(pts) < RAIL_MIN:
            continue
        tan = np.gradient(pts, axis=0)
        tan /= np.maximum(np.hypot(*tan.T), 1e-9)[:, None]
        nrm = np.stack([-tan[:, 1], tan[:, 0]], -1)
        pi = np.clip(np.round(pts).astype(int), [0, 0], [w - 1, h - 1])
        # (its own cells, levelled: the town's)
        mine = (owner[pi[:, 1], pi[:, 0]] == i) & (wgt[pi[:, 1], pi[:, 0]] > 0.99)
        cap = lw[i] / 2 + 1.0
        for side in (1, -1):
            # the band's edge: out from the centreline while the street holds (0.1 m steps)
            ks = np.arange(0.0, cap + 0.05, 0.1)
            prof = at(stv, pts[:, None, :] + side * nrm[:, None, :] * ks[None, :, None] / s.cell)  # n x k
            off = prof < 0.5
            first = np.where(off.any(1), off.argmax(1), -1)
            k_edge = np.where(first > 0, ks[np.maximum(first, 0)], np.nan)
            edge = pts + side * nrm * (np.nan_to_num(k_edge) / s.cell)[:, None]
            lv = at(ground, edge - side * nrm * ((RAIL_IN_M + 0.1) / s.cell))
            outp = edge + side * nrm * (RAIL_OUT_M / s.cell)
            og = at(ground, outp)
            # the lowest ground within the reach (a fall is a fall wherever in the 1.5 m it is)
            for f in (0.5, 1.0):
                og = np.minimum(og, at(ground, edge + side * nrm * (f * RAIL_OUT_M / s.cell)))
            ei = np.clip(np.round(edge + side * nrm * (0.8 / s.cell)).astype(int), [0, 0], [w - 1, h - 1])
            oi = np.clip(np.round(outp).astype(int), [0, 0], [w - 1, h - 1])
            e_m, n_m = s.e0 + edge[:, 1] * s.cell, s.n0 + edge[:, 0] * s.cell
            ok = (np.isfinite(k_edge) & mine & (lv - og > RAIL_DROP_M) & (og >= 0.05) & ~near_house[ei[:, 1], ei[:, 0]]
                  & ~near_house[oi[:, 1], oi[:, 0]] & (s.built[oi[:, 1], oi[:, 0]] == 0)
                  & (np.hypot(e_m - SPOT[0], n_m - SPOT[1]) > SPOT_M))
            ok &= lv < RAIL_TOP_M
            for a, b in _runs(ok):
                if b - a + 1 < RAIL_MIN:
                    continue
                xy = (edge - side * nrm * (RAIL_IN_M / s.cell))[a:b + 1]
                sm = np.array([xy[max(0, j - 2):j + 3].mean(0) for j in range(len(xy))])
                runs.append([[round(float(s.e0 + c[1] * s.cell), 3), round(float(s.n0 + c[0] * s.cell), 3), round(float(y), 3)]
                             for c, y in zip(sm, lv[a:b + 1])])
                which.append([wy["id"], wy["cls"]])
    return runs, which


def _el(s, run, k):
    """[east, north, bearing, half length, left, right, top, riser]: the element's middle and the way it runs (map
    metres, degrees: boathouses-kit frame), its half length along, its widths left and right of its line, its top"""
    u0, u1, top, r = run["els"][k]
    c, t, _ = run["line"].frame(u0, u1)
    aL, aR = run["sides"][k]
    b = math.degrees(math.atan2(t[1], t[0])) % 360   # (grid col is north, row is east: atan2(east, north))
    return [round(float(s.e0 + c[1] * s.cell), 3), round(float(s.n0 + c[0] * s.cell), 3), round(b, 2),
            round((u1 - u0) / 2, 3), round(aL, 2), round(aR, 2), round(top, 3), round(r, 3)]


#: what a stair is built of (streets-design.md 5.1): stone treads in the old town, concrete elsewhere, earth with
#: timber risers where OSM says unpaved (or says nothing on a path or a track)
EARTH = ("unpaved", "ground", "dirt", "earth", "gravel", "fine_gravel", "pebblestone", "compacted", "grass", "rock", "mud",
         "sand", "wood")


STONE = ("sett", "cobblestone", "unhewn_cobblestone", "paving_stones", "stone")
#: a steep track or path that is paved stays a ramp (the Hallberg, the road up the Salzberg: steep asphalt, not steps)
PAVED = ("asphalt", "paved", "concrete", "chipseal", "concrete:plates", "concrete:lanes")


def _ramp(wy):
    t = wy["tags"]
    sf = t.get("surface", "")
    return wy["cls"] in ("track", "path") and (sf in PAVED or (not sf and wy["cls"] == "track" and t.get("tracktype") == "grade1"))


def _style(s, sd):
    from . import island_high_places_streets as streets
    sf = sd["tags"].get("surface", "")
    if sf in EARTH or (not sf and sd["cls"] in ("path", "track")):
        return "earth"
    if sf in STONE:
        return "stone"
    if sf in PAVED:
        return "concrete"
    P = sd["runs"][0]["line"].p
    return "stone" if streets._old_town(s, *P[len(P) // 2]) else "concrete"


def _doc(s, st):
    """stairs.json's stairs: map metres (east, north), heights over the lake."""
    out = []
    for sd in st:
        t = sd["tags"]
        hr = t.get("handrail")
        hl, hrr, hc = t.get("handrail:left"), t.get("handrail:right"), t.get("handrail:center")
        rail = "both" if (hl == "yes" and hrr == "yes") else "left" if hl == "yes" else "right" if hrr == "yes" else \
            "yes" if (hr == "yes" or hc == "yes") else "no" if hr == "no" else ""
        runs = []
        for run in sd["runs"]:
            P, U = run["line"].p, run["line"].u
            runs.append(dict(
                half=round(run["half"], 3),
                line=[[round(float(s.e0 + p[1] * s.cell), 3), round(float(s.n0 + p[0] * s.cell), 3), round(float(uu), 3)]
                      for p, uu in zip(P, U)],
                els=[_el(s, run, k) for k in range(len(run["els"]))]))
        out.append(dict(osm=sd["id"], name=sd["name"], cls=sd["cls"], style=_style(s, sd), handrail=rail, runs=runs))
    return out


def export(s, ways, info, street, owner, ground, wgt, d_house, densify):
    """The stairs and the lanes' railings, from the levelling's own result: writes stairs.json and lane-rails.json beside
    the inlay; returns the ground with the stairs' cells fitted under their treads."""
    lw = np.array([wy["lw"] for wy in ways])
    st = stairs(s, ways, info, owner, street, ground, wgt, d_house, lw)
    g, stats = fit(s, st, ground, owner, wgt)
    doc = _doc(s, st)
    n_el = sum(len(r["els"]) for sd in st for r in sd["runs"])
    n_tr = sum(1 for sd in st for r in sd["runs"] for e in r["els"] if e[3] > 0)
    (s.d / "stairs.json").write_text(json.dumps({
        "$comment": "Written by pipeline/island_high_places_lane_stairs.py (the levelling's own profiles, "
                    "island_high_places_streets.py); do not edit by hand.",
        "says": "per OSM way the levelling made a stair: runs of its centreline [east, north, u] (u metres along the "
                "run) and its elements [east, north, bearing, half length, left, right, top, riser] (a tread where riser > 0, "
                f"else a landing's slab; left and right its widths either side of its line), each top {DELTA} m over "
                "the levelled profile, the ground under them fitted below the tops; half the run's width; style (stone, "
                "concrete, earth: timber risers); handrail from OSM (yes, left, right, both, no, or untagged)",
        "delta": DELTA, "stairs": doc}, separators=(",", ":")) + "\n")
    rails, which = lane_rails(s, ways, info, street, owner, g, lw, densify, wgt)
    (s.d / "lane-rails.json").write_text(json.dumps({
        "$comment": "Written by pipeline/island_high_places_lane_stairs.py (from the levelled ground and OSM); do not "
                    "edit by hand.",
        "says": f"runs of [east, north, y]: {RAIL_IN_M} m inside a lane's edge where the levelled ground falls more "
                f"than {RAIL_DROP_M} m within {RAIL_OUT_M} m of it (Gosaumühlstraße's own are rails.json's); ways: each "
                "run's OSM way and class",
        "runs": rails, "ways": which}, separators=(",", ":")) + "\n")
    s.log(f"lane stairs: {len(st)} ways, {sum(len(sd['runs']) for sd in st)} runs, {n_tr} treads and "
          f"{n_el - n_tr} landing slabs; the ground set to the profile on {stats['cells']} cells, lowered under the treads "
          f"on {stats['lowered']} (at most {stats.get('lowered_max', 0):.2f} m); {stats['trimmed']} elements trimmed at "
          f"the bank, {stats['left']} tread points still under the drawn ground; lane railings {len(rails)} runs, "
          f"{sum(len(r) for r in rails) * 0.5:.0f} m")
    return g


#: lane-stairs.ts's own trim at the drawn ground: scanned every TRIM_RT across
TRIM_RT = 0.1


def check(d, verbose=True, trim=True):
    """The baked heights.bin against stairs.json: tread points with the drawn ground over them (eaten), and how far under."""
    meta = json.loads((d / "heights.json").read_text())
    w, h = meta["width"], meta["height"]
    raw = np.fromfile(d / "heights.bin", dtype="<u2").reshape(h, w)
    Y = (meta["min_m"] + raw.astype(np.float64) * (meta["max_m"] - meta["min_m"]) / 65535).astype(np.float32).astype(np.float64)
    outer = json.loads((d.parent / "heights.json").read_text())["inlay"]
    e0, n0 = outer["extent_map_m"]["east"][0], outer["extent_map_m"]["north"][0]
    cell = meta["cell_m"][0]
    doc = json.loads((d / "stairs.json").read_text())
    topo = topology(Y)
    worst = []
    tot = bad = 0
    gaps = []
    for sd in doc["stairs"]:
        for run in sd["runs"]:
            X, Z, T, K = [], [], [], []
            for k, (e, n, b, hl, aL, aR, tp, rs) in enumerate(run["els"]):
                c = np.array([(n - n0) / cell, (e - e0) / cell])
                br = math.radians(b)
                t = np.array([math.cos(br), math.sin(br)])
                nrm = np.array([-t[1], t[0]])
                if trim:
                    # (as lane-stairs.ts trims at the drawn ground: every TRIM_RT across, at three points along)
                    sides = []
                    for sgn, amax in ((-1, aL), (1, aR)):
                        steps = np.minimum(np.arange(0, amax + TRIM_RT, TRIM_RT), amax)
                        al = np.array([-hl + 0.02, 0, hl - 0.02])
                        A, B = np.meshgrid(al, steps, indexing="ij")
                        p = c + t * A.ravel()[:, None] / cell + nrm * (sgn * B.ravel())[:, None] / cell
                        D, _, _ = drawn(Y, topo, p[:, 0], p[:, 1])
                        over = (D > tp - 0.005).reshape(len(al), len(steps)).any(0)
                        j = int(np.argmax(over)) if over.any() else len(steps)
                        sides.append(max(TRIM_MIN_M, min(amax, steps[j - 1] if j > 0 else TRIM_MIN_M)))
                    aL, aR = sides
                a, bb = np.meshgrid(np.linspace(-hl + 0.01, hl - 0.01, 5), np.linspace(-aL + 0.01, aR - 0.01, 9), indexing="ij")
                p = c + t * a.ravel()[:, None] / cell + nrm * bb.ravel()[:, None] / cell
                X.append(p[:, 0]); Z.append(p[:, 1]); T.append(np.full(len(p), tp)); K.append(np.full(len(p), k))
            fx, fz, top, K = map(np.concatenate, (X, Z, T, K))
            D, _, _ = drawn(Y, topo, fx, fz)
            ex = D - top
            tot += len(ex)
            bad += int((ex > 0).sum())
            # per element the tread's least clearance over the drawn ground
            for k in range(len(run["els"])):
                m = K == k
                gaps.append(float((top[m] - D[m]).min()))
            if (ex > 0).any():
                j = int(np.argmax(ex))
                worst.append((float(ex[j]), sd["osm"], sd["name"], float(e0 + fz[j] * cell), float(n0 + fx[j] * cell)))
    worst.sort(reverse=True)
    gaps = np.array(gaps)
    if verbose:
        print(f"stairs.json: {len(doc['stairs'])} ways, {len(gaps)} elements; tread points with the drawn ground over "
              f"the top {bad} of {tot}; per element the tread's least clearance over the drawn ground: median "
              f"{np.median(gaps):.3f} m, p90 {np.percentile(gaps, 90):.3f}, max {gaps.max():.3f}; under 0: {(gaps < 0).sum()}")
        for x in worst[:10]:
            print(f"  eaten {x[0]:.3f} m: osm {x[1]} {x[2]!r} at map e {x[3]:.1f} n {x[4]:.1f}")
    return bad, gaps


if __name__ == "__main__":
    import argparse
    ap = argparse.ArgumentParser()
    ap.add_argument("--public", default=str(Path(__file__).resolve().parent.parent / "site" / "public"))
    a = ap.parse_args()
    check(Path(a.public) / "_islands" / "high-places" / "bowl-village" / "inlay")
