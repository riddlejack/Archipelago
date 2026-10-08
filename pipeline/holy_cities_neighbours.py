#!/usr/bin/env python3
"""The Holy Cities island's neighbours as architecture: each building split into wings, each wing a level box with a
clean roof fitted to the PST LiDAR (hip, gable or flat terrace with a parapet, whichever fits with the least error).
No surface of the survey is drawn: the survey only chooses the planes.

Called by site/src/islands/holy-cities/data/build-context.py (which writes context-map.ts); needs shapely (added to
pipeline/.venv for this, October 8), numpy, scipy, opencv.

THE METHOD, per building (its OpenStreetMap outline with its courtyards, cut at the slab's edge, less any smaller
building inside it, such as the Sistine Chapel inside the Apostolic Palace's outline):
 1. WINGS. The roof's level near each point (the 85th percentile of the last-return surface over 7 m round it, so a
    hip's slope and a chimney do not split a wing), clustered into levels at least 2 m apart (peaks of the levels'
    histogram); each level's connected regions are wings, regions under 40 m2 go to the neighbour they share most
    edge with. The regions are traced on a grid turned to the building's own walls (its dominant edge direction), so
    the steps between wings run square to its walls; the largest wing is the outline less the others, so the wings
    tile the outline exactly.
 2. ROOF. Each wing's roof is min(top, eave + pitch * D), where D is the distance in from the wing's walls by the
    straight skeleton (the lower envelope of one plane per wall, each valid on its own strip; at a re-entrant corner
    the higher of the two, so the valley is a crease): a hip from every wall, a gable from the walls along the wing's
    long axis only (its ends rise as gable walls), or flat (a terrace at `top`, a parapet round it). Eave, pitch and
    top are searched on a grid against the LiDAR cells at least 1.5 m inside the wing (the edge cells mix roof and
    street); the form with the least RMS wins, flat when it is within 0.1 m of the best.
 3. FACETS. The roof is built exactly as planar polygons (the lower envelope by half-planes, shapely), so ridges,
    hips and valleys are lines, not a sampled surface. Walls: each wing edge is the outline's wall (`out`, up to the
    wing's eave, its gable above it), a step between wings (`step`, from the lower wing's eave to this wing's, drawn
    by the higher), a party wall against another building (`party`, above that building's eave), or the slab's cut
    (`cut`, up to the roof's section).
"""
import math

import cv2
import numpy as np
from scipy.ndimage import distance_transform_edt, label, median_filter, percentile_filter, gaussian_filter1d
import shapely
from shapely import set_precision
from shapely.geometry import LineString, MultiPolygon, Point, Polygon, box
from shapely.geometry.polygon import orient
from shapely.ops import unary_union

MIN_WING = 80.0        # m2: a smaller region joins its neighbour
LEVEL_GAP = 2.5        # m: levels closer than this are one wing
INSIDE = 1.5           # m: cells nearer a wall than this are not fitted (the LiDAR's edge cells mix roof and street)
STEP = 1.5             # m: the turned grid the wings and courts are traced on (their steps square to the walls)
PARAPET = 1.0          # m: a terrace's parapet over its floor
BIG = 400.0
ROOF_PLAN = 0.8        # m: the plan the roof is laid out on drops jogs smaller than this
OVER = 1.5             # m: how far outside its wall a roof plane stays valid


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


def candidates(W, keep):
    """The planes of the distance field: for each kept wall, d = n . (p - a) over its strip; at each re-entrant corner
    between two kept walls, the higher of the two over the wedge beyond both. Each is (validity polygon, n, a)."""
    out = []
    # the roof is laid out on the plan less its jogs (Douglas-Peucker, 0.8 m), each plane valid a little outside its wall
    # too, so a jog's own short plane cannot cut a wedge of its own deep into the roof
    Ws = W.simplify(ROOF_PLAN)
    if not isinstance(Ws, Polygon) or Ws.is_empty: Ws = W
    for ring in edges_of(Ws):
        n = len(ring)
        for k, (a, b) in enumerate(ring):
            if not keep(a, b): continue
            t = (b - a) / np.hypot(*(b - a))
            nin = np.array([-t[1], t[0]])                      # inward
            strip = Polygon([a - nin * OVER, b - nin * OVER, b + nin * BIG, a + nin * BIG])
            out.append((strip, nin, a))
        for k in range(n):
            a0, b0 = ring[k - 1]
            a1, b1 = ring[k]
            if not (keep(a0, b0) and keep(a1, b1)): continue
            t0 = (b0 - a0) / np.hypot(*(b0 - a0)); t1 = (b1 - a1) / np.hypot(*(b1 - a1))
            if t0[0] * t1[1] - t0[1] * t1[0] > -1e-6: continue    # convex or straight: not re-entrant
            v = a1
            n0 = np.array([-t0[1], t0[0]]); n1 = np.array([-t1[1], t1[0]])
            # the wedge: beyond the end of wall 0 (along t0) and before the start of wall 1 (against t1), inside both
            wedge = Polygon([v, v + t0 * BIG, v + (t0 - t1) * BIG, v - t1 * BIG])
            if not wedge.is_valid or wedge.area < 1e-6: continue
            # where d0 >= d1 the plane of wall 0, else wall 1's
            for nn, aa, other_n, other_a in ((n0, a0, n1, a1), (n1, a1, n0, a0)):
                out.append((areal(wedge.intersection(halfplane(nn - other_n, -np.dot(nn, aa) + np.dot(other_n, other_a), v))), nn, aa))
    return out


def halfplane(g, c, centre, R=BIG):
    """The polygon where g . p + c >= 0 (a big square round a point, cut)."""
    sq = box(centre[0] - R, centre[1] - R, centre[0] + R, centre[1] + R)
    gl = np.hypot(*g)
    if gl < 1e-7: return sq if c >= 0 else Polygon()
    u = g / gl
    p0 = -u * (c / gl)                                          # a point on the line
    t = np.array([-u[1], u[0]])
    p0 = p0 + t * np.dot(np.array(centre) - p0, t)              # near the centre
    return areal(sq.intersection(Polygon([p0 - t * 3 * R, p0 + t * 3 * R, p0 + t * 3 * R + u * 3 * R, p0 - t * 3 * R + u * 3 * R])))


def field(P, cands):
    """D at points P (N, 2): the least valid plane (inf where none is valid)."""
    from shapely import contains_xy
    D = np.full(len(P), np.inf)
    for V, n, a in cands:
        if V.is_empty: continue
        ok = contains_xy(V, P[:, 0], P[:, 1])
        d = (P - a) @ n
        D = np.where(ok & (d >= -OVER), np.minimum(D, d), D)
    return D


def envelope(W, cands):
    """The wing as planar facets of the distance field: [(polygon, n, a)], d = n . (p - a) on each; None where no
    plane is valid. Overlays snapped to 5 mm (shapely's grid_size) so the pieces stay robust."""
    G = 0.005
    facets = [(W, None, None)]
    for V, n, a in cands:
        if V.is_empty: continue
        nxt = []
        for R, m, b in facets:
            X = areal(R.intersection(V, grid_size=G))
            if X.is_empty or X.area < 1e-3:
                nxt.append((R, m, b)); continue
            if m is not None:
                # where n.(p-a) < m.(p-b): (m - n).p + (n.a - m.b) > 0
                X = areal(X.intersection(halfplane(m - n, np.dot(n, a) - np.dot(m, b), np.array(R.centroid.coords[0])), grid_size=G))
            # and only where this plane's d is not negative (inward of its wall)
            H = areal(X.intersection(halfplane(n, -np.dot(n, a) + OVER, np.array(R.centroid.coords[0])), grid_size=G)) if not X.is_empty else X
            if H.is_empty or H.area < 1e-3:
                nxt.append((R, m, b)); continue
            for p in parts(H, 1e-3): nxt.append((p, n, a))
            for p in parts(areal(R.difference(H, grid_size=G)), 1e-3): nxt.append((p, m, b))
        facets = nxt
    return facets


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


def trace(r, F, S):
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
    q = cv2.morphologyEx(q, cv2.MORPH_OPEN, np.ones((3, 3), np.uint8))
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


def wings_of(F, S, ok_cover):
    """The outline's wings from the survey (a list of polygons tiling F)."""
    m = S.mask(F)
    if not ok_cover or m.sum() < 2 * MIN_WING: return [F]
    y = S.y.copy()
    inside = m & np.isfinite(y)
    _, (ii, jj) = distance_transform_edt(~inside, return_indices=True)
    yf = y[ii, jj]                                               # the roof carried outward over the street
    lvl = percentile_filter(yf, 85, size=7)
    vals = lvl[m]
    lo, hi = np.floor(vals.min()), np.ceil(vals.max()) + 0.25
    bins = np.arange(lo, hi + 0.25, 0.25)
    h, _ = np.histogram(vals, bins)
    hs = gaussian_filter1d(h.astype(float), 3)
    peaks = [k for k in range(1, len(hs) - 1) if hs[k] >= hs[k - 1] and hs[k] > hs[k + 1] and h[max(0, k - 4):k + 5].sum() > 0.04 * len(vals)]
    centres = sorted([bins[k] + 0.125 for k in peaks], key=lambda c: -hs[int((c - lo) / 0.25)])
    keep = []
    for c in centres:
        if all(abs(c - k) >= LEVEL_GAP for k in keep): keep.append(c)
    if len(keep) < 2: return [F]
    keep = np.array(sorted(keep))
    cls = np.full(m.shape, -1)
    cls[m] = np.argmin(np.abs(lvl[m][:, None] - keep[None, :]), 1)
    # connected regions of each level; small ones joined to the neighbour they touch most
    lab = np.zeros(m.shape, np.int32)
    n = 0
    for c in range(len(keep)):
        l, k = label(cls == c, structure=np.ones((3, 3)))
        lab[l > 0] = l[l > 0] + n
        n += k
    while True:
        ids, counts = np.unique(lab[m], return_counts=True)
        small = [(c, i) for i, c in zip(ids, counts) if c < MIN_WING]
        if not small or len(ids) == 1: break
        _, i = min(small)
        r = lab == i
        ring = cv2.dilate(r.astype(np.uint8), np.ones((3, 3), np.uint8)).astype(bool) & ~r & m
        nb = lab[ring]
        if nb.size == 0: lab[r] = 0; m = m & ~r; continue
        lab[r] = np.bincount(nb).argmax()
    ids, counts = np.unique(lab[m], return_counts=True)
    if len(ids) < 2: return [F]
    order = ids[np.argsort(-counts)]
    polys = [trace(lab == w, F, S) for w in order[1:]]
    out, taken = [], Polygon()
    for g in polys:
        g = g.intersection(F).difference(taken)
        g = set_precision(g, 0.01)
        for p in parts(g, MIN_WING):
            out.append(p)
        taken = unary_union([taken, g])
    rest = set_precision(F.difference(taken), 0.01)
    big = [p for p in parts(rest, 1.0)]
    # crumbs of the rest (under MIN_WING) join the wing they touch most
    for p in sorted(big, key=lambda p: -p.area):
        if p.area >= MIN_WING or not out:
            out.append(p); continue
        best = max(range(len(out)), key=lambda k: out[k].boundary.intersection(p.boundary).length)
        if out[best].boundary.intersection(p.boundary).length > 0.1:
            out[best] = parts(set_precision(unary_union([out[best], p]), 0.01))[0] if len(parts(set_precision(unary_union([out[best], p]), 0.01))) == 1 else out[best]
    return [p for p in out if p.area > 1.0]


# --- the fit ---------------------------------------------------------------------------------------------------------------

def trimmed(r, keep=0.85):
    """The RMS of the best 85 percent of residuals: chimneys, lanterns, trees and skylights do not steer the planes."""
    a = np.sort(np.abs(r))[: max(1, int(len(r) * keep))]
    return float(math.sqrt(np.mean(a * a)))


def long_axis(W):
    r = W.minimum_rotated_rectangle
    c = np.array(r.exterior.coords)[:4]
    e0, e1 = c[1] - c[0], c[2] - c[1]
    L0, L1 = np.hypot(*e0), np.hypot(*e1)
    return (e0 / L0 if L0 >= L1 else e1 / L1), max(L0, L1) / max(1e-6, min(L0, L1))


def fit(W, S, cut_edge, ground):
    """The wing's roof: form, eave, pitch, top, and the RMS against the survey (None when it has no cover)."""
    m = S.mask(W)
    inner = distance_transform_edt(np.pad(m, 1))[1:-1, 1:-1] >= INSIDE + 0.5
    P, Y = S.cells(m & inner)
    good = np.isfinite(Y)
    P, Y = P[good], Y[good]
    forms = {}
    keep_all = lambda a, b: not cut_edge(a, b)
    axis, aspect = long_axis(W)
    keep_long = lambda a, b: keep_all(a, b) and abs(np.dot((b - a) / np.hypot(*(b - a)), axis)) > 0.94
    if len(Y) < 12:
        return None, P, Y
    rim = np.percentile(Y, 15)
    tops = np.unique(np.round(np.r_[np.percentile(Y, [70, 80, 88, 94, 98, 99.5]), np.inf], 2))
    for name, keep in (("hip", keep_all), ("gable", keep_long)):
        if name == "gable" and aspect < 1.35: continue
        C = candidates(W, keep)
        D = field(P, C)
        if not np.isfinite(D).any(): continue
        D = np.where(np.isfinite(D), D, np.nanmax(np.where(np.isfinite(D), D, np.nan)))
        best = None
        for p in np.arange(0.20, 0.51, 0.025):
            for e in np.arange(rim - 2.0, rim + 1.01, 0.1):
                base = e + p * D
                for t in tops:
                    if t < e + 0.3: continue
                    r = trimmed(np.minimum(base, t) - Y)
                    if best is None or r < best[0]: best = (r, e, p, t)
        full = math.sqrt(np.mean((np.minimum(best[1] + best[2] * D, best[3]) - Y) ** 2))
        forms[name] = dict(rms=full, eave=best[1], pitch=best[2], top=best[3], cands=C)
    t = float(np.median(Y))
    forms["flat"] = dict(rms=math.sqrt(np.mean((t - Y) ** 2)), eave=t, pitch=0.0, top=t, cands=[])
    pick = min(forms, key=lambda k: forms[k]["rms"])
    if forms["flat"]["rms"] < forms[pick]["rms"] + 0.05: pick = "flat"
    f = forms[pick]
    f["roof"] = pick
    return f, P, Y


def assumed(W, eave, flat, cut_edge):
    """A wing the survey does not cover: a hip at 30 percent from the given eave, up to 4 m over it (or flat)."""
    if flat: return dict(roof="flat", eave=eave, pitch=0.0, top=eave, rms=None, cands=[])
    return dict(roof="hip", eave=eave, pitch=0.3, top=eave + 4.0, rms=None, cands=candidates(W, lambda a, b: not cut_edge(a, b)))


def model_at(f, P):
    if f["roof"] == "flat": return np.full(len(P), f["top"])
    D = field(P, f["cands"])
    D = np.where(np.isfinite(D), D, 1e3)
    return np.minimum(f["top"], f["eave"] + f["pitch"] * D)


def facets(W, f):
    """The wing's roof as planar polygons: [(polygon, (c, ga, gs))] with y = c + ga * a + gs * s."""
    if f["roof"] == "flat":
        return [(W, (f["top"], 0.0, 0.0))]
    out = []
    t = f["top"]
    for R, n, a in envelope(W, f["cands"]):
        if n is None:
            out.append((R, (t, 0.0, 0.0))); continue
        # y = e + p * n.(p - a): flat at the top where that is lower
        g = f["pitch"] * n
        c = f["eave"] - f["pitch"] * np.dot(n, a)
        if np.isfinite(t):
            # sloped where c + g.p <= t
            Hs = areal(R.intersection(halfplane(-g, t - c, np.array(R.centroid.coords[0])), grid_size=0.005))
            for p in parts(Hs, 1e-3): out.append((p, (float(c), float(g[0]), float(g[1]))))
            for p in parts(R.difference(Hs, grid_size=0.005), 1e-3): out.append((p, (t, 0.0, 0.0)))
        else:
            out.append((R, (float(c), float(g[0]), float(g[1]))))
    # one polygon per plane
    by = {}
    for p, pl in out:
        by.setdefault(tuple(round(v, 5) for v in pl), []).append(p)
    return [(q, pl) for pl, ps in by.items() for q in parts(shapely.union_all(ps, grid_size=0.005), 1e-3)]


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
        if cover and m.get("kind") != "plain": Fm = courts(Fm, S)
        wl = []
        for W in [q for w in (wings_of(Fm, S, cover) if cover else [Fm]) for q in parts(w, 1.0)]:
            W = orient(W, 1.0)
            f = fit(W, S, on_cut, g)[0] if cover else None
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
                poly = poly.simplify(0.02)
                if poly.is_empty or poly.area < 1e-3: continue
                idx, P, T = {}, [], []
                for tri in shapely.constrained_delaunay_triangles(poly).geoms:
                    q = list(tri.exterior.coords)[:3]
                    if abs((q[1][0] - q[0][0]) * (q[2][1] - q[0][1]) - (q[1][1] - q[0][1]) * (q[2][0] - q[0][0])) < 2e-4: continue
                    for v in q:
                        k = (round(v[0], 2), round(v[1], 2))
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
    for m in masses:
        for k in ("_wings", "_cover", "_ground"): m.pop(k, None)
    for r in report:
        rms = f"{r[7]:5.2f} ({r[10]:4.2f})" if r[7] is not None else "  -  "
        rid = f"{r[8]:+5.2f}" if r[8] is not None else "  -  "
        top = f"{r[5]:6.2f}" if np.isfinite(r[5]) else "   -  "
        print(f"  WING {r[0]:20s} {r[2]} {r[3]:5s} eave {r[4]:6.2f} top {top} pitch {r[6]:.2f}  RMS {rms}  ridge {rid}  {r[9]:6.0f} m2  {r[1][:30]}")
    return report
