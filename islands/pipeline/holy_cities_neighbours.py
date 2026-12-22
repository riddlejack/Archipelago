#!/usr/bin/env python3
"""The Holy Cities island's neighbours as architecture: each building split into wings, each wing a level box with a
clean roof fitted to the PST LiDAR (hip, gable or flat terrace with a parapet, whichever fits with the least error).
No surface of the survey is drawn: the survey only chooses the wings and the planes.

Called by site/src/islands/holy-cities/data/build-context.py (which writes context-map.ts); needs shapely (added to
pipeline/.venv for this, October 8), numpy, scipy, opencv.

THE METHOD, per building (its OpenStreetMap outline with its courtyards, cut at the slab's edge, less any smaller
building inside it, such as the Sistine Chapel inside the Apostolic Palace's outline):
 0. COURTS. Courts and light wells the map lacks, found where the survey sees the ground inside the outline; they are
    written back into the mass's rings (context-map.ts), so the ground's shelter (occlusion.ts) sees them open.
 1. WINGS, from the survey's roof itself (October 8, a6c): neighbouring cells of the last-return surface are one roof
    where the surface runs on smoothly between them (a step under 0.75 m, or a steady slope: its second difference
    under 0.35 m), so a wing ends where the eave steps; pieces under 30 m2 go to the nearest wing. Each wing is traced
    on a 1.5 m grid turned to the building's walls (its steps square to them); the largest wing is the outline less
    the others, so the wings tile the outline exactly. Then each wing whose roof does not fit within 0.5 m (the best
    85 percent of its cells) is cut in two along a line (the building's grid or one of the wing's own wall directions,
    1.5 m apart) where that lowers the error most (by 40 percent at least, both halves 40 m2 or more), and each half
    again; or, where its fitted roof stands 4 m or more over the survey (a light well, a court floored above the
    street, a lower range between high ones), that stretch is carved out as a wing of its own when it lowers the whole
    error by 40 percent (the trimmed error cannot see a well under 15 percent of the wing).
 2. ROOF. Each wing's roof is min(top, eave + pitch * D), D a distance in from its walls that is continuous by
    construction: the least over its walls of max(|n.(p - a)|, how far p lies past either end of the wall), so a
    wall's plane holds over its own strip and a square cone stands at each of its ends. On a plan whose walls are
    square to each other this is the straight skeleton exactly (hips at the corners, valleys from the re-entrant
    ones); round any other plan it is still one surface with no tear. Forms: a hip from every wall, a gable from the
    walls along the wing's long axis only (its ends rise as gable walls), or flat (a terrace at `top`, a parapet round
    it). Pitch (0.15 to 1), top and eave by least squares on the best 85 percent of the cells at least 1.5 m inside the
    wing (the edge cells mix roof and street); flat when its error is within 0.05 m of the best.
 3. FACETS. The roof as planar polygons, exactly: for each plane of each wall (and the flat top), the region where it
    is the least, as a convex cell less the convex regions where any other wall is lower (shapely), so ridges, hips and
    valleys are lines and the facets tile the wing (checked: their areas sum to the wing's). Walls: each wing edge is
    the outline's wall (`out`, up to the wing's eave, its gable above it), a step between wings (`step`, from the lower
    wing's eave to this wing's, drawn by the higher), a party wall against another building (`party`, above that
    building's eave), or the slab's cut (`cut`, up to the roof's section).
"""
import math
import os

import cv2
import numpy as np
from scipy.ndimage import distance_transform_edt, label, median_filter, percentile_filter
from scipy.sparse import coo_matrix
from scipy.sparse.csgraph import connected_components
import shapely
from shapely import set_precision
from shapely.geometry import LineString, MultiPolygon, Point, Polygon, box
from shapely.geometry.polygon import orient
from shapely.ops import unary_union

MIN_WING = 40.0        # m2: a cut leaves no wing smaller than this
MIN_PIECE = 30         # cells (m2): a smaller piece of smooth roof joins the nearest wing
JUMP = 0.75            # m: a step between neighbouring cells that ends a wing (unless the slope runs on steadily)
INSIDE = 1.5           # m: cells nearer a wall than this are not fitted (the LiDAR's edge cells mix roof and street)
STEP = 1.5             # m: the turned grid the wings, courts and cuts are traced on (their steps square to the walls)
PARAPET = 1.0          # m: a terrace's parapet over its floor
ROOF_PLAN = 0.8        # m: the plan the roof is laid out on drops jogs smaller than this
GOOD = 0.5             # m: a wing whose best 85 percent fit within this is not cut
PITCHES = np.arange(0.15, 1.0001, 0.025)


def parts(g, least=0.05):
    """A geometry's polygons."""
    if g is None or g.is_empty: return []
    if isinstance(g, Polygon): return [g] if g.area > least else []
    if hasattr(g, "geoms"): return [p for q in g.geoms for p in parts(q, least)]
    return []


def areal(g):
    """Only a geometry's polygons, as one (a polygon or a multipolygon)."""
    ps = parts(g, 1e-6)
    if not ps: return Polygon()
    return ps[0] if len(ps) == 1 else MultiPolygon(ps)


class Survey:
    """The LiDAR on its 1 m lattice in site coordinates (a = along, s = south): the roof surface y, NaN where none."""
    def __init__(self, npz):
        L = np.load(npz)
        self.a, self.s, self.datum = L["a"], L["s"], float(L["datum"])
        surf = np.fmin(L["dsm"], L["last"]) - self.datum
        ok = np.isfinite(surf)
        self.y = np.where(ok, median_filter(np.where(ok, surf, 0), size=3), np.nan)
        self.ground = L["dtm"] - self.datum

    def mask(self, poly):
        """Cells whose centre lies inside a polygon (its holes excluded)."""
        H, W = self.y.shape
        m = np.zeros((H, W), np.uint8)
        for p in parts(poly):
            rings = [np.array(p.exterior.coords)] + [np.array(r.coords) for r in p.interiors]
            pts = [np.round(np.stack([r[:, 0] - self.a[0], r[:, 1] - self.s[0]], 1) * 16).astype(np.int32) for r in rings]
            cv2.fillPoly(m, pts, 1, lineType=cv2.LINE_8, shift=4)
        return m.astype(bool)

    def cells(self, m):
        i, j = np.nonzero(m)
        return np.stack([self.a[j], self.s[i]], 1), self.y[i, j]


# --- the distance field and its planes ---------------------------------------------------------------------------------

def edges_of(W):
    """A wing's walls as (a, b) pairs, each ring oriented so the wing is on its left (outward normal (ds, -da))."""
    W = orient(W, 1.0)
    out = []
    for ring in [W.exterior] + list(W.interiors):
        c = list(ring.coords)[:-1]
        n = len(c)
        es = [(np.array(c[k]), np.array(c[(k + 1) % n])) for k in range(n)]
        out.append([e for e in es if np.hypot(*(e[1] - e[0])) > 0.05])
    return out




def roof_walls(W, keep):
    """The walls the roof rises from: the wing's plan less its jogs (Douglas-Peucker, ROOF_PLAN), the kept edges, each
    as arrays (a, t, n, L): its start, its direction, its inward normal, its length."""
    Ws = W.simplify(ROOF_PLAN)
    if not isinstance(Ws, Polygon) or Ws.is_empty or not Ws.is_valid: Ws = W
    out = []
    for ring in edges_of(Ws):
        for a, b in ring:
            if not keep(a, b): continue
            L = float(np.hypot(*(b - a)))
            t = (b - a) / L
            out.append((a, t, np.array([-t[1], t[0]]), L))
    return out


def field(P, walls):
    """D at points P (N, 2): the least over the walls of max(|n.(p - a)|, -t.(p - a), t.(p - a) - L); inf with none."""
    if not walls: return np.full(len(P), np.inf)
    A = np.array([w[0] for w in walls]); T = np.array([w[1] for w in walls]); N = np.array([w[2] for w in walls])
    L = np.array([w[3] for w in walls])
    D = np.full(len(P), np.inf)
    for k0 in range(0, len(walls), 64):
        sl = slice(k0, k0 + 64)
        Q = P[:, None, :] - A[None, sl, :]
        tt = np.einsum("nkj,kj->nk", Q, T[sl]); pp = np.einsum("nkj,kj->nk", Q, N[sl])
        f = np.maximum(np.abs(pp), np.maximum(-tt, tt - L[None, sl]))
        D = np.minimum(D, f.min(1))
    return D


def planes_of(walls, dtop):
    """Each wall's function as its planes (g, c), value g.p + c; the flat top as one more 'wall' of one plane."""
    out = []
    for a, t, n, L in walls:
        out.append([(n, -float(n @ a)), (-n, float(n @ a)), (-t, float(t @ a)), (t, -float(t @ a) - L)])
    if np.isfinite(dtop): out.append([(np.zeros(2), float(dtop))])
    return out


def clip(C, g, c, strict=False):
    """A convex polygon (n, 2) cut to g.p + c >= 0 (Sutherland-Hodgman)."""
    if len(C) < 3: return C
    v = C @ g + c
    if (v >= 0).all(): return C
    if (v <= 0).all(): return C[:0]
    out = []
    n = len(C)
    for i in range(n):
        P, Q, vp, vq = C[i], C[(i + 1) % n], v[i], v[(i + 1) % n]
        if vp >= 0: out.append(P)
        if (vp >= 0) != (vq >= 0): out.append(P + (vp / (vp - vq)) * (Q - P))
    return np.array(out) if len(out) >= 3 else C[:0]


def facets_exact(W, F):
    """The lower envelope of the functions F (each the max of its planes) over the wing W, as [(polygon, (g, c))]:
    each plane's region is the convex cell where it is its function's max, within W, less every convex region where
    another function is lower (ties go to the earlier function)."""
    x0, y0, x1, y1 = W.bounds
    B = np.array([[x0 - 1, y0 - 1], [x1 + 1, y0 - 1], [x1 + 1, y1 + 1], [x0 - 1, y1 + 1]], float)
    same = lambda g, c, g2, c2: abs(g[0] - g2[0]) < 1e-9 and abs(g[1] - g2[1]) < 1e-9 and abs(c - c2) < 1e-7
    out = []
    for w, Fw in enumerate(F):
        for k, (g, c) in enumerate(Fw):
            C = B
            for k2, (g2, c2) in enumerate(Fw):
                if k2 != k: C = clip(C, g - g2, c - c2)
            if len(C) < 3: continue
            R = W.intersection(Polygon(C))
            if R.is_empty or R.area < 1e-5: continue
            Cr = np.array(R.envelope.exterior.coords)[:-1] if R.envelope.geom_type == "Polygon" else C
            subs = []
            for v, Fv in enumerate(F):
                if v == w: continue
                K = Cr
                for (g2, c2) in Fv:
                    if same(g, c, g2, c2):
                        if v < w: continue           # a tie: the earlier function keeps it
                        K = K[:0]; break
                    K = clip(K, g - g2, c - c2)      # this plane above the other's: the other is lower there
                    if len(K) < 3: break
                if len(K) >= 3: subs.append(Polygon(K))
            if subs: R = R.difference(shapely.union_all(subs))
            for p in parts(R, 1e-5): out.append((p, (g, c)))
    return out


# --- wings -----------------------------------------------------------------------------------------------------------------

def dominant(F):
    """The building's own direction (radians, mod 90 degrees): its walls' lengths by angle."""
    hist = np.zeros(90)
    for p in parts(F):
        for ring in [p.exterior] + list(p.interiors):
            c = np.array(ring.coords)
            d = np.diff(c, axis=0)
            for (da, ds) in d:
                l = math.hypot(da, ds)
                hist[int(math.degrees(math.atan2(ds, da)) % 90) % 90] += l
    hist = np.convolve(np.r_[hist[-3:], hist, hist[:3]], np.ones(7), "valid")
    return math.radians(int(np.argmax(hist)))


def trace(r, F, S, opening=True):
    """A region of the survey's grid as a polygon, traced on a 1.5 m grid turned to the building's walls (so its steps
    run square to them), opened and closed by one cell, simplified by 0.3 m."""
    th = dominant(F)
    c, sn = math.cos(th), math.sin(th)
    x0, y0, x1, y1 = F.bounds
    cx, cy = (x0 + x1) / 2, (y0 + y1) / 2
    R = math.hypot(x1 - x0, y1 - y0) / 2 + 2
    us = np.arange(-R, R, STEP)
    U, V = np.meshgrid(us, us)
    j = np.clip(np.round(cx + U * c - V * sn - S.a[0]).astype(int), 0, r.shape[1] - 1)
    i = np.clip(np.round(cy + U * sn + V * c - S.s[0]).astype(int), 0, r.shape[0] - 1)
    q = r[i, j].astype(np.uint8)
    if opening: q = cv2.morphologyEx(q, cv2.MORPH_OPEN, np.ones((3, 3), np.uint8))
    q = cv2.morphologyEx(q, cv2.MORPH_CLOSE, np.ones((3, 3), np.uint8))
    cs, hier = cv2.findContours(q, cv2.RETR_CCOMP, cv2.CHAIN_APPROX_SIMPLE)
    def back(z):
        z = z[:, 0, :].astype(float)
        u, v = us[0] + z[:, 0] * STEP, us[0] + z[:, 1] * STEP
        return np.stack([cx + u * c - v * sn, cy + u * sn + v * c], 1)
    geo = []
    for k, cc in enumerate(cs):
        if hier[0][k][3] != -1 or len(cc) < 3: continue
        holes = [back(cs[h]) for h in range(len(cs)) if hier[0][h][3] == k and len(cs[h]) >= 3]
        geo += parts(Polygon(back(cc), holes).buffer(0))
    return unary_union(geo).simplify(0.3) if geo else Polygon()


def courts(F, S):
    """Courts and light wells the map does not draw: regions inside the outline where the survey sees the ground
    (under 4 m over the terrain model) over at least 25 m2."""
    m = S.mask(F)
    nd = S.y - S.ground
    if not m.any() or np.nanmedian(nd[m]) < 8.0: return F
    low = m & np.isfinite(S.y) & (nd < 4.0)
    if low.sum() > 0.4 * m.sum(): return F
    l, n = label(low)
    keep = np.zeros_like(low)
    for k in range(1, n + 1):
        r = l == k
        if r.sum() >= 25: keep |= r
    if not keep.any(): return F
    g = trace(keep, F, S)
    return set_precision(F.difference(g.buffer(0.25)), 0.01) if not g.is_empty else F




def smooth_pieces(m, S):
    """The roof cells of a mask as pieces of smooth roof: neighbours are joined where the surface runs on between them
    (a step under JUMP, or a steady slope), 4-connected. Returns a label image (0 outside) and the labels by size."""
    y = S.y
    ok = m & np.isfinite(y) & (y - S.ground > 2.5)
    H, Wd = y.shape
    idx = -np.ones((H, Wd), np.int64)
    n = int(ok.sum())
    idx[ok] = np.arange(n)
    rows, cols = [], []
    for axis in (0, 1):
        d = np.diff(y, axis=axis)                                      # d[k] between cell k and k + 1
        pad = np.full((1, d.shape[1]) if axis == 0 else (d.shape[0], 1), np.nan)
        prev = np.concatenate([pad, d[:-1]] if axis == 0 else [pad, d[:, :-1]], axis=axis)
        nxt = np.concatenate([d[1:], pad] if axis == 0 else [d[:, 1:], pad], axis=axis)
        with np.errstate(invalid="ignore"):
            steady = (np.abs(d - prev) < 0.35) & (np.abs(d - nxt) < 0.35)
            join = (np.abs(d) < JUMP) | steady
        if axis == 0: i0, i1 = idx[:-1], idx[1:]
        else: i0, i1 = idx[:, :-1], idx[:, 1:]
        sel = join & (i0 >= 0) & (i1 >= 0)
        rows.append(i0[sel]); cols.append(i1[sel])
    r, c = np.concatenate(rows), np.concatenate(cols)
    G = coo_matrix((np.ones(len(r)), (r, c)), shape=(n, n))
    k, lab1 = connected_components(G, directed=False)
    lab = np.zeros((H, Wd), np.int64)
    lab[ok] = lab1 + 1
    return lab


def wings_of(F, S, ok_cover):
    """The outline's wings from the survey's smooth pieces of roof: [(polygon, False)] tiling F."""
    m = S.mask(F)
    if not ok_cover or m.sum() < 2 * MIN_WING: return [(F, False)]
    lab = smooth_pieces(m, S)
    ids, counts = np.unique(lab[lab > 0], return_counts=True)
    big = ids[counts >= MIN_PIECE]
    if len(big) < 2: return [(F, False)]
    keep = np.isin(lab, big)
    # every cell of the outline goes to the nearest big piece
    _, (ii, jj) = distance_transform_edt(~keep, return_indices=True)
    full = np.where(m, lab[ii, jj], 0)
    ids, counts = np.unique(full[m], return_counts=True)
    order = ids[np.argsort(-counts)]
    polys = [trace(full == w, F, S) for w in order[1:]]
    out, taken = [], Polygon()
    for g in polys:
        g = set_precision(g.intersection(F).difference(taken), 0.01)
        for p in parts(g, MIN_WING): out.append((p, False))
        taken = unary_union([taken, g])
    rest = set_precision(F.difference(taken), 0.01)
    for p in sorted(parts(rest, 1.0), key=lambda p: -p.area):
        if p.area >= MIN_WING or not out:
            out.append((p, False)); continue
        # a crumb of the rest joins the wing (not a well) it shares most edge with
        cand = [k for k in range(len(out)) if not out[k][1]] or list(range(len(out)))
        best = max(cand, key=lambda k: out[k][0].boundary.intersection(p.boundary).length)
        if out[best][0].boundary.intersection(p.boundary).length > 0.1:
            u = parts(set_precision(unary_union([out[best][0], p]), 0.01))
            if len(u) == 1: out[best] = (u[0], out[best][1])
    return [(p, w) for p, w in out if p.area > 1.0]


def directions(W, F):
    """The directions a wing may be cut along: the building's grid (both ways) and each of the wing's own walls 6 m or
    longer, mod 180 degrees, 3 degrees apart."""
    th = dominant(F)
    ang = [th, th + math.pi / 2]
    for ring in edges_of(W):
        for a, b in ring:
            if np.hypot(*(b - a)) >= 6.0: ang.append(math.atan2(b[1] - a[1], b[0] - a[0]))
    out = []
    for t in ang:
        t = t % math.pi
        if all(min(abs(t - o), math.pi - abs(t - o)) > math.radians(3) for o in out): out.append(t)
    return out


def cuts(W, F, S, on_cut, depth=0, f=None):
    """A wing cut in two along a line (the building's grid or one of its own walls' directions, 1.5 m apart) while that
    lowers its error by 40 percent (both halves 40 m2 or more), recursively. Returns [(polygon, fit)]."""
    if f is None: f = fit(W, S, on_cut)[0] or fit(W, S, on_cut, inside=0.5)[0]   # a small piece: its cells 1 m in
    if f is None or depth >= 6 or W.area < 2 * MIN_WING or f["rms85"] <= GOOD: return [(W, f)]
    ring = np.array(W.exterior.coords)
    fq = fit(W, S, on_cut, quick=True)[0]                          # the halves are weighed by the same quick fit
    parent, parent_full = fq["rms85"] ** 2, fq["mse"]
    best = None
    R = 2 * (W.bounds[2] - W.bounds[0] + W.bounds[3] - W.bounds[1])
    for th in directions(W, F):
        e = np.array([math.cos(th), math.sin(th)]); d = np.array([-e[1], e[0]])   # the line along e, stepped along d
        pr = ring @ d
        for c in np.arange(pr.min() + STEP, pr.max() - STEP + 1e-6, STEP):
            o = d * c
            half = Polygon([o - e * R, o + e * R, o + e * R + d * R, o - e * R + d * R])
            sides = [parts(set_precision(W.intersection(half), 0.01), 1.0), parts(set_precision(W.difference(half), 0.01), 1.0)]
            if any(not s for s in sides) or any(p.area < MIN_WING for s in sides for p in s): continue
            tot, nn, fits = 0.0, 0, []
            for s in sides:
                for p in s:
                    g = fit(orient(p, 1.0), S, on_cut, quick=True)[0]
                    if g is None: tot = None; break
                    tot += g["rms85"] ** 2 * g["n"]; nn += g["n"]; fits.append(p)
                if tot is None: break
            if tot is None or nn == 0: continue
            if best is None or tot / nn < best[0]: best = (tot / nn, fits)
    # and the well: where the fitted roof stands 4 m or more over the survey (a court floored above the street, a
    # light well, a lower range between high ones), traced as its own piece(s), each fitted, the rest round it
    mk = S.mask(W)
    i, j = np.nonzero(mk & np.isfinite(S.y))
    if len(i):
        low = np.zeros(mk.shape, bool)
        low[i, j] = model_at(f, np.stack([S.a[j], S.s[i]], 1)) - S.y[i, j] > 4.0
        ll, nl = label(low, structure=np.ones((3, 3)))
        keep = np.zeros_like(low)
        for k in range(1, nl + 1):
            if (ll == k).sum() >= 15: keep |= ll == k
        if keep.any():
            Lp = set_precision(trace(keep, F, S, opening=False).intersection(W), 0.01)
            wells = parts(Lp, 12.0)
            rest = parts(set_precision(W.difference(unary_union(wells)), 0.01), 12.0) if wells else []
            if wells and rest:
                # weighed on the whole error (the trimmed error cannot see a well under 15 percent of the wing): taken
                # when it lowers that by 40 percent and the trimmed error does not rise by more than a fifth; a piece
                # too small to fit is counted at the parent's error
                tot, full, nn = 0.0, 0.0, 0
                for p in wells + rest:
                    g, Pp, _ = fit(orient(p, 1.0), S, on_cut, quick=True, inside=0.5 if p in wells else INSIDE)
                    if g is None: tot += parent * len(Pp); full += parent_full * len(Pp); nn += len(Pp); continue
                    tot += g["rms85"] ** 2 * g["n"]; full += g["mse"] * g["n"]; nn += g["n"]
                if nn and full / nn < 0.6 * parent_full and tot / nn <= 1.2 * parent:
                    return [q for p in wells + rest for q in cuts(orient(p, 1.0), F, S, on_cut, depth + 1)]
    if best is None or best[0] > parent * 0.6: return [(W, f)]
    return [q for p in best[1] for q in cuts(orient(p, 1.0), F, S, on_cut, depth + 1)]


# --- the fit ---------------------------------------------------------------------------------------------------------------

def tsse(r, keep=0.85):
    """The sum of squares of the best 85 percent of residuals: chimneys, lanterns, trees and skylights do not steer
    the planes."""
    a = np.abs(r)
    k = max(1, int(len(a) * keep))
    a = np.partition(a, k - 1)[:k]
    return float(np.dot(a, a)), k


def trimmed(r, keep=0.85):
    s, k = tsse(r, keep)
    return math.sqrt(s / k)


def long_axis(W):
    r = W.minimum_rotated_rectangle
    c = np.array(r.exterior.coords)[:4]
    e0, e1 = c[1] - c[0], c[2] - c[1]
    L0, L1 = np.hypot(*e0), np.hypot(*e1)
    return (e0 / L0 if L0 >= L1 else e1 / L1), max(L0, L1) / max(1e-6, min(L0, L1))


def inner_cells(W, S, inside=INSIDE):
    m = S.mask(W)
    inner = distance_transform_edt(np.pad(m, 1))[1:-1, 1:-1] >= inside + 0.5
    P, Y = S.cells(m & inner)
    good = np.isfinite(Y)
    return P[good], Y[good]


def search(D, Y, pitches=PITCHES):
    """Pitch, eave and top for min(top, eave + pitch * D) against Y, least trimmed squares."""
    tops = np.unique(np.round(np.r_[np.percentile(Y, [70, 80, 88, 94, 98, 99.5]), np.inf], 2))
    best = None
    for p in pitches:
        r0 = Y - p * D
        e0 = float(np.median(r0))
        for t in tops:
            e = e0
            for _ in range(2):
                sel = e + p * D < t
                if sel.sum() < 6: break
                e = float(np.median(r0[sel]))
            if t < e + 0.3: continue
            c, _ = tsse(np.minimum(e + p * D, t) - Y)
            if best is None or c < best[0]: best = (c, e, float(p), float(t))
    return best


def fit(W, S, cut_edge, quick=False, flat_only=False, inside=INSIDE):
    """The wing's roof: form, eave, pitch, top, walls, and its errors against the survey (None when it has no cover)."""
    P, Y = inner_cells(W, S, inside)
    if len(Y) < 12: return None, P, Y
    forms = {}
    axis, aspect = long_axis(W)
    keep_all = lambda a, b: not cut_edge(a, b)
    keep_long = lambda a, b: keep_all(a, b) and abs(np.dot((b - a) / np.hypot(*(b - a)), axis)) > 0.94
    pitches = PITCHES if W.area >= 200 else PITCHES[PITCHES <= 0.6 + 1e-6]   # a steep pyramid only where it is big
    for name, keep in () if flat_only else (("hip", keep_all), ("gable", keep_long)):
        if name == "gable" and aspect < 1.35: continue
        walls = roof_walls(W, keep)
        if not walls: continue
        D = field(P, walls)
        if not np.isfinite(D).all(): continue
        b = search(D, Y, pitches[::2] if quick else pitches)
        if b is None: continue
        forms[name] = dict(cost=b[0], eave=b[1], pitch=b[2], top=b[3], walls=walls)
    t = float(np.median(Y))
    forms["flat"] = dict(cost=tsse(Y - t)[0], eave=t, pitch=0.0, top=t, walls=[])
    pick = min(forms, key=lambda k: forms[k]["cost"])
    k85 = max(1, int(len(Y) * 0.85))
    if math.sqrt(forms["flat"]["cost"] / k85) < math.sqrt(forms[pick]["cost"] / k85) + 0.05: pick = "flat"
    f = forms[pick]
    f["roof"] = pick
    f["n"] = len(Y)
    f["rms85"] = math.sqrt(f["cost"] / k85)
    f["mse"] = float(np.mean((model_at(f, P) - Y) ** 2))
    return f, P, Y


def assumed(W, eave, flat, cut_edge):
    """A wing the survey does not cover: a hip at 30 percent from the given eave, up to 4 m over it (or flat)."""
    if flat: return dict(roof="flat", eave=eave, pitch=0.0, top=eave, walls=[])
    return dict(roof="hip", eave=eave, pitch=0.3, top=eave + 4.0, walls=roof_walls(W, lambda a, b: not cut_edge(a, b)))


def model_at(f, P):
    if f["roof"] == "flat" or not f["walls"]: return np.full(len(P), f["top"])
    return np.minimum(f["top"], f["eave"] + f["pitch"] * field(P, f["walls"]))


def facets(W, f):
    """The wing's roof as planar polygons: [(polygon, (c, ga, gs))] with y = c + ga * a + gs * s; one polygon per plane
    where they join. Checked: the facets' areas sum to the wing's."""
    if f["roof"] == "flat" or not f["walls"]:
        return [(W, (f["top"], 0.0, 0.0))]
    e, p = f["eave"], f["pitch"]
    dtop = (f["top"] - e) / p if np.isfinite(f["top"]) else np.inf
    out = []
    for poly, (g, c) in facets_exact(W, planes_of(f["walls"], dtop)):
        out.append((poly, (float(e + p * c), float(p * g[0]), float(p * g[1]))))
    by = {}
    for q, pl in out:
        by.setdefault(tuple(round(v, 6) for v in pl), []).append(q)
    res = [(q, pl) for pl, ps in by.items() for q in parts(shapely.union_all(ps), 1e-5)]
    got = sum(q.area for q, _ in res)
    if abs(got - W.area) > 1e-3 * W.area + 0.01:
        print(f"  FACETS: {got:.2f} m2 of facets for a wing of {W.area:.2f} m2")
    return res


def profile(F, a, b, nin):
    """The roof's height along a wall from a to b: (t, y) at every facet's crossing, read 1 cm inside."""
    L = float(np.hypot(*(b - a)))
    u = (b - a) / L
    line = LineString([a + nin * 0.01, b + nin * 0.01])
    pts = []
    for poly, (c, ga, gs) in F:
        X = line.intersection(poly)
        for g in ([X] if X.geom_type == "LineString" else getattr(X, "geoms", [])):
            if g.geom_type != "LineString" or g.length < 1e-3: continue
            for q in g.coords:
                q = np.array(q)
                pts.append((float(np.dot(q - a, u)), float(c + ga * q[0] + gs * q[1])))
    pts.sort()
    out = []
    for t, y in pts:
        if out and abs(t - out[-1][0]) < 0.01:
            out[-1] = (out[-1][0], max(out[-1][1], y)); continue
        out.append((t, y))
    return out


# --- the driver ------------------------------------------------------------------------------------------------------------

def outline(m):
    V = list(zip(m["v"][0::2], m["v"][1::2]))
    rings = [[V[i] for i in r] for r in m["rings"]]
    return Polygon(rings[0], rings[1:]).buffer(0)


def with_courts(m, F0, F1, triangulate):
    """The courts found in the survey (F0 less F1, those clear of the outline's edge) written into the mass's rings as
    holes, and its triangles redone, so the ground's shelter (occlusion.ts) and the plaster raster see them open."""
    V = list(zip(m["v"][0::2], m["v"][1::2]))
    outer = [V[i] for i in m["rings"][0]]
    holes = [[V[i] for i in r] for r in m["rings"][1:]]
    O = Polygon(outer)
    new = [p for p in parts(F0.difference(F1), 4.0) if O.buffer(-0.05).contains(p)]
    if not new: return
    for p in new:
        r = orient(Polygon(p.exterior), -1.0)                   # holes clockwise in (along, south)
        holes.append([(round(x, 2), round(y, 2)) for x, y in list(r.exterior.coords)[:-1]])
    P, tris, stuck = triangulate(outer, holes)
    rings, n0 = [list(range(len(outer)))], len(outer)
    for h in holes:
        rings.append(list(range(n0, n0 + len(h)))); n0 += len(h)
    m["v"] = [round(c, 2) for q in P for c in q]
    m["rings"] = rings
    m["t"] = [i for t in tris for i in t]
    m["_courts"] = len(new)


def build(masses, npz, slab, triangulate, edge=0.02):
    """Adds `wings` to each mass (context-map.ts MapMass.wings) and resets its eave, ridge and h from them. Prints one line
    per wing: the form chosen and its RMS against the survey. Heights in the island's y; every wing's figures are
    relative to its eave (`e`), which is absolute where the survey covers the mass and null where it does not (context.ts
    then puts it at the mean ground plus `h`)."""
    S = Survey(npz)
    BOX = box(slab["a0"] + edge, slab["s0"] + edge, slab["a1"] - edge, slab["s1"] - edge)
    bx = BOX.bounds
    on_cut = lambda a, b: any(abs(a[k] - v) < 0.02 and abs(b[k] - v) < 0.02 for k, v in ((0, bx[0]), (1, bx[1]), (0, bx[2]), (1, bx[3])))
    F = {}
    for m in masses:
        F[m["id"]] = set_precision(outline(m).intersection(BOX), 0.01)
    for m in masses:
        for c in m.get("carve", []):
            if c in F: F[m["id"]] = set_precision(F[m["id"]].difference(outline(next(x for x in masses if x["id"] == c)).buffer(0.01)), 0.01)
    report = []
    for m in masses:
        Fm = F[m["id"]]
        mk = S.mask(Fm)
        cover = bool(mk.sum()) and float(np.isfinite(S.y[mk]).mean()) >= 0.9
        g = float(np.nanmedian(S.ground[mk])) if cover else None
        if cover and m.get("kind") != "plain":
            F0 = Fm
            Fm = courts(Fm, S)
            if Fm is not F0: with_courts(m, F0, Fm, triangulate)
        wl = []
        pieces = []
        for w, isw in (wings_of(Fm, S, cover) if cover else [(Fm, False)]):
            for W in parts(w, 1.0):
                W = orient(W, 1.0)
                if not cover: pieces.append((W, None))
                elif isw: pieces.append((W, fit(W, S, on_cut, flat_only=True)[0] or dict(assumed(W, float(np.nanmedian(S.y[S.mask(W)])), True, on_cut), abs=True)))
                else: pieces += cuts(W, Fm, S, on_cut)
        for W, f in pieces:
            W = orient(W, 1.0)
            if f is None:
                f = assumed(W, 0.0 if not cover else float(np.nanpercentile(S.y[S.mask(W)], 20)), m.get("flat", False), on_cut)
                f["abs"] = cover
            else:
                f["abs"] = True
            f["W"] = W
            wl.append(f)
        m["_wings"] = wl
        m["_cover"] = cover
        m["_ground"] = g
    # the model's height of any mass at a point (for party walls): the wing that holds it, its eave
    def eave_at(q, skip):
        for n in masses:
            if n["id"] == skip or not n["_cover"]: continue
            for f in n["_wings"]:
                if f["W"].buffer(0.05).contains(Point(q)): return f["eave"] + (PARAPET if f["roof"] == "flat" else 0.0)
        return None
    for m in masses:
        out = []
        for wi, f in enumerate(m["_wings"]):
            W = f["W"]
            E = 0.0 if not f["abs"] else f["eave"]
            fac = facets(W, f)
            wall_top = PARAPET if f["roof"] == "flat" else 0.0
            # the walls: every edge of the wing, split at every other wing's corners on it, classified
            others = [g2["W"] for k2, g2 in enumerate(m["_wings"]) if k2 != wi]
            corners = [np.array(c) for o in others for r in [o.exterior] + list(o.interiors) for c in r.coords]
            walls = []
            for ring in edges_of(W):
                for a, b in ring:
                    L = float(np.hypot(*(b - a))); u = (b - a) / L
                    ts = sorted({0.0, L} | {float(np.dot(c - a, u)) for c in corners if 0.05 < np.dot(c - a, u) < L - 0.05 and abs((c - a) @ np.array([-u[1], u[0]])) < 0.03})
                    nin = np.array([-u[1], u[0]])
                    for t0, t1 in zip(ts[:-1], ts[1:]):
                        p0, p1 = a + u * t0, a + u * t1
                        mid = (p0 + p1) / 2 - nin * 0.3
                        prof = profile(fac, p0, p1, nin)
                        rel = [round(v, 2) for t, y in prof for v in (t, y - f["eave"])]
                        rise = max([y - f["eave"] for t, y in prof] + [0.0])
                        if on_cut(p0, p1):
                            walls.append(dict(e=[*map(lambda v: round(float(v), 2), (*p0, *p1))], k="cut", p=rel)); continue
                        nbw = next((g2 for g2 in m["_wings"] if g2 is not f and g2["W"].buffer(0.02).contains(Point(mid))), None)
                        if nbw is not None:
                            # a step between wings: drawn by the higher, from the lower's eave
                            lo = nbw["eave"] + (PARAPET if nbw["roof"] == "flat" else 0.0)
                            hi = f["eave"] + wall_top
                            if hi > lo + 0.3:
                                walls.append(dict(e=[*map(lambda v: round(float(v), 2), (*p0, *p1))], k="step", b=round(lo - 0.6 - f["eave"], 2), y=round(wall_top, 2), p=rel if rise > 0.05 else None))
                            continue
                        nb = eave_at(mid, m["id"]) if f["abs"] else None
                        if nb is not None:
                            hi = f["eave"] + wall_top
                            if hi > nb + 0.3:
                                walls.append(dict(e=[*map(lambda v: round(float(v), 2), (*p0, *p1))], k="party", b=round(nb - 0.6 - f["eave"], 2), y=round(wall_top, 2), p=rel if rise > 0.05 else None))
                            continue
                        walls.append(dict(e=[*map(lambda v: round(float(v), 2), (*p0, *p1))], k="out", y=round(wall_top, 2), p=rel if rise > 0.05 else None))
            # the facets, triangulated (constrained Delaunay), each plane relative to the eave
            fl = []
            for poly, (c, ga, gs) in fac:
                poly = shapely.remove_repeated_points(poly, 0.002)
                if poly.is_empty or poly.area < 1e-4: continue
                idx, P, T = {}, [], []
                for tri in shapely.constrained_delaunay_triangles(poly).geoms:
                    q = [(round(v[0], 3), round(v[1], 3)) for v in list(tri.exterior.coords)[:3]]
                    cr = (q[1][0] - q[0][0]) * (q[2][1] - q[0][1]) - (q[1][1] - q[0][1]) * (q[2][0] - q[0][0])
                    if abs(cr) < 2e-6: continue
                    if cr > 0: q = [q[0], q[2], q[1]]               # clockwise in (along, south): up, in the world
                    for k in q:
                        if k not in idx: idx[k] = len(P); P.append(k)
                        T.append(idx[k])
                if T: fl.append(dict(y=[round(c - f["eave"], 3), round(ga, 5), round(gs, 5)], v=[x for q in P for x in q], t=T))
            Pw, Yw = S.cells(S.mask(W) & (distance_transform_edt(np.pad(S.mask(W), 1))[1:-1, 1:-1] >= INSIDE + 0.5))
            okw = np.isfinite(Yw)
            res = model_at(f, Pw[okw]) - Yw[okw] if f["abs"] and okw.sum() > 5 else None
            rms = float(np.sqrt(np.mean(res ** 2))) if res is not None else None
            rms85 = trimmed(res) if res is not None else None
            ridge_err = float(np.max(model_at(f, Pw[okw])) - np.percentile(Yw[okw], 98)) if rms is not None else None
            out.append(dict(e=round(f["eave"], 2) if f["abs"] else None, r=f["roof"], pitch=round(f["pitch"], 2),
                            top=round(f["top"] - f["eave"], 2) if np.isfinite(f["top"]) else None,
                            rms=round(rms, 2) if rms is not None else None, rms85=round(rms85, 2) if rms85 is not None else None, area=round(W.area), f=fl, w=walls))
            report.append((m["id"], m.get("name", ""), wi, f["roof"], f["eave"], f["top"], f["pitch"], rms, ridge_err, W.area, rms85))
        m["wings"] = out
        ws = [w for w in out if w["e"] is not None]
        if m["_cover"] and ws:
            tot = sum(w["area"] for w in ws) or 1
            m["eave"] = round(sum(w["e"] * w["area"] for w in ws) / tot, 2)
            m["ridge"] = round(max(w["e"] + (w["top"] if w["top"] is not None else 0) + (PARAPET if w["r"] == "flat" else 0) for w in ws), 2)
            m["h"] = round(m["eave"] - m["_ground"], 1)
            m["roof"] = "lidar"; m["src"] = "lidar"
    if os.environ.get("HCN_DUMP"):
        # the model's roof and the wings on the survey's lattice, for looking at the fit (not used by the island)
        Mh = np.full(S.y.shape, np.nan); Lb = np.zeros(S.y.shape, np.int32); k = 0
        for m in masses:
            for f in m["_wings"]:
                k += 1
                mk = S.mask(f["W"]); i, j = np.nonzero(mk)
                if f["abs"]: Mh[i, j] = model_at(f, np.stack([S.a[j], S.s[i]], 1))
                Lb[i, j] = k
        np.savez_compressed(os.environ["HCN_DUMP"], model=Mh, lab=Lb, y=S.y, ground=S.ground, a=S.a, s=S.s)
    for m in masses:
        for k in ("_wings", "_cover", "_ground", "_courts"): m.pop(k, None)
    by = {}
    for r in report:
        if r[7] is not None: by.setdefault(r[0], []).append(r)
    for mid, rs in by.items():
        A = sum(r[9] for r in rs)
        print(f"  BUILDING {mid:20s} {len(rs):2d} wings  RMS {math.sqrt(sum(r[9] * r[7] ** 2 for r in rs) / A):5.2f}  best-85% {math.sqrt(sum(r[9] * r[10] ** 2 for r in rs) / A):5.2f}  {A:7.0f} m2  {rs[0][1][:30]}")
    for r in report:
        rms = f"{r[7]:5.2f} ({r[10]:4.2f})" if r[7] is not None else "  -  "
        rid = f"{r[8]:+5.2f}" if r[8] is not None else "  -  "
        top = f"{r[5]:6.2f}" if np.isfinite(r[5]) else "   -  "
        print(f"  WING {r[0]:20s} {r[2]} {r[3]:5s} eave {r[4]:6.2f} top {top} pitch {r[6]:.2f}  RMS {rms}  ridge {rid}  {r[9]:6.0f} m2  {r[1][:30]}")
    return report
