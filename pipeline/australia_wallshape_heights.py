"""The lookout cut's heights with the clifftop lowered behind wall A's brink, for ?wallshape=1 (the cliff lane, rounds
two and three).

    pipeline/.venv/bin/python -I pipeline/australia_wallshape_heights.py --out DIR [--ever WET.u8] [--skyline JSON]

A post-pass on pipeline/island_australia.py's own output (site/src/islands/australia/lookout/heights.*): it reads the
shipped heights, the shipped sheet (cliff/face-lookout.*, which the measurement is relative to) and the measured wall
(docs/photography-run/islands/australia-cliff-2026-11-19/shape-targets-fullres.json through make_face.shape_field),
and writes DIR/heights-shape.bin (the same 1851 x 981 uint16 grid and quantisation as heights.bin) and
DIR/heights-shape.json (heights.json's numbers, this file's own record added). Nothing is written into the tree.

Why. Wall A's measured wall stands 2 to 16 m behind the bake's at s 400 to 456 from y 20 to the clifftop: a face that
leans back from y 30 and a brow that rolls over from the cap's top (y 47) to the clifftop (y 56 to 58) 12 to 17 m behind
today's sheet (SHAPE-FULLRES.md). The sheet cannot go behind the ground, so with the shipped heights the cap stopped on
the bake's wall and a 61 to 65 degree bank was left to the unmoved crest (PATCH-SHAPE.md). Here the ground goes back.

What. Along each station of wall A the measured wall Te(y) (today's sheet plus the measured delta o, by the term's own
weight along the wall: make_face SHAPE_IN2, SHAPE_OUT2; his cells and, where his are missing or flagged, the outside
pictures' shape-targets-outside.json: make_face.shape_field merge) is taken as the surface the ground must stay behind: a sample at
offset t along the station's seaward normal may stand no higher than the lowest row y at which Te(y) is landward of
t + DELTA (the sheet's VISIBLE_MARGIN and the sampling's slack), counting only rows where Te went back at least CUT_MIN
behind today's sheet (round three: where the sheet stays, nothing is cut). Over the measured top (where the cells thin out) the
wall goes on at its own last slope, between BROW_DEG, until it meets the clifftop. The cut and the clifftop meet in a
soft minimum (SOFT m), so the brow rolls over rather than ending on an edge. Rows under ROW_MIN do not count.

No shelves. The heath reads the heights, not the sheet (heath/field.ts readGround): a sample gentler than 50 degrees is
clifftop (its heath and tussocks, the drapes over its edge), and one under 22 m gentler than 62 degrees with a tall wall
over it is the cliff's foot (slumpAt: the thicket and the curtain it climbs the wall with). Either, cut into the wall a
metre behind the sheet, stands out through it (the first build's columns of thicket and grass blades on the face at
s 355 to 450). So under the measured top (less SHELF_UNDER) the cut rises landward along each station's normal at no less
than STEEP_DEG, from where the shipped wall crosses FLOOR; where the measured wall is gentler or overhangs (the alcove)
the ground stands in front of it there, as the bake's did. The check counts what the heath would newly read as clifftop
under the brow or as the foot, and refuses any foot.

His outline (--skyline, the far end's brow s SKY_S from his cover's camera): a ceiling (no sample's ground and PLANT_M
of heath over it may stand more than SKY_TOL px over his outline) and, round three, a floor (a sample whose plants make
today's outline is not lowered below the height at which they stand SKY_TOL px under his outline; one that already
stands under his keeps its height), so from his spot the outline moves only toward his.

The sea's rule (Part A of the round-two brief): only samples that are dry with margin change. A sample changes only if
it stands at least FLOOR m over the still level before and after, and at least WET_M from every water cell that is wet
at any time of the sampled run (--ever: the sea's wet mask ORed every second over 240 s from its baked state). The
counts and the largest change go to the record and to stdout.
"""
import argparse
import hashlib
import json
import math
import os
import sys

import numpy as np
from scipy import ndimage

HERE = os.path.dirname(os.path.abspath(__file__))
REPO = os.path.dirname(HERE)
AU = os.path.join(REPO, "site", "src", "islands", "australia")
CLIFF = os.path.join(AU, "cliff")
sys.path.insert(0, CLIFF)
import make_face as mf  # noqa: E402

DELTA = 0.8          # m: the ground this far landward of the measured wall (VISIBLE_MARGIN 0.45 and the sampling's slack)
# (round three) only where the measured wall went back: a row asks the ground for room only where Te stands at least
# CUT_MIN behind today's sheet (the measurement's own noise is about 0.5 m: OUTSIDE.md, the methods' agreement and the
# hold-out). Elsewhere today's sheet already keeps VISIBLE_MARGIN from today's ground and the sheet stays where it is,
# so nothing is cut. With DELTA asked of every row, the 0.35 m between the two was cut out of the near-plumb wall
# behind the held far corner down to 15 to 18 m (s 459 to 470, up to 23.5 m deep, behind a sheet that does not move).
VISIBLE_MARGIN = mf.VISIBLE_MARGIN
CUT_MIN = 0.5
MIN_DROP = 0.1       # m: a sample lowered by less keeps its height (no cut for nothing; the sheet keeps its margin)
SOFT_NEAR = 2.0      # m: the soft minimum rounds the ground only this near a sample cut by more than MIN_DROP
LIFT = 0.15          # m: and this far under it
ROW_MIN = 15.0       # rows under this do not count (the samples under FLOOR cannot move)
BROW_DEG = (24.0, 48.0)   # over the measured top the wall goes on at its last 2 m's slope, held between these
SOFT = 0.6           # m: the soft minimum's scale where the cut meets the clifftop
FLOOR = 15.0         # m over the still level, before and after
WET_M = 6.0          # m from any water cell wet in the sampled run (5 m and a cell's half-diagonal and a sample's)
STEEP_DEG = 70.0     # under the measured top the cut never rises landward more gently than this (the heath's 50 and 62)
SHELF_UNDER = 1.5    # m: the steepness rule stops this far under the measured top (over it is the brow, the clifftop's)
SKY_S = (440.0, 520.0)   # --skyline: the stations whose clifftop his cover sees against the sky (the far end's brow)
PLANT_M = 0.6        # m of heath on the ground there, under his outline too
SKY_TOL = 2.0        # px of his 3200 px rendition the ground and its plants may stand over his outline
SKY_LEFT = 50.0      # px: his outline's first sample held this far left, over the far end's corner (left of it the
                     # first not-sky in his frame is the far coast, which hides his corner; his brow falls toward it)
SKY_K = 1.0          # m: the outline's ceiling meets the ground in a quadratic smooth minimum (at most SKY_K / 4 under both)
TOP_UNDER = 4.0      # m: the measured top no lower than the sheet's top (the station's y_hi, the brink) less this
S_RANGE = (280.0, 482.0)   # the term's stretch with the outside pictures' cells (make_face SHAPE_IN2, SHAPE_OUT2) and slack
T_RANGE = (-45.0, 15.0)
# the sea's domain on the lookout cut (def.ts water.grid, water.domain)
WATER = {"nx": 1184, "ny": 492, "dx": 0.78125, "ox": -462.5, "oz": -139.375}


def read_face(name):
    meta = json.load(open(os.path.join(CLIFF, name + ".json")))
    buf = open(os.path.join(CLIFF, name + ".bin"), "rb").read()
    nr = meta["rows"]["n"]
    w = meta["walls"][0]
    n = w["stations"]
    st = np.frombuffer(buf, "<f4", n * 20, w["station_offset"]).reshape(n, 20).astype(float)
    O = np.frombuffer(buf, "<i2", n * nr, w["offsets_offset"]).reshape(n, nr) / 100.0
    kind = np.frombuffer(buf, "<u1", n * nr, w["kind_offset"]).reshape(n, nr).astype(np.int8)
    rows = meta["rows"]["y0"] + meta["rows"]["dy"] * np.arange(nr)
    return st, O, kind, rows


def targets(log):
    """Wall A's stations from the shipped heights (make_face's own lines) and its measured wall Te on today's rows."""
    cut = mf.Cut("lookout")
    w = mf.wall_lines(cut)[0]
    st, O0, kind, rows = read_face("face-lookout")
    assert len(w["x"]) == len(st) == 1078, "wall A's station count is not today's"
    assert np.abs(w["x"] - st[:, 0]).max() < 1e-3 and np.abs(w["z"] - st[:, 1]).max() < 1e-3, "wall A's stations moved"
    w.update({"rows": rows, "O": O0.copy(), "station": st, "kind": kind})
    mf.shape_field(w, log, merge=True)
    sh = w["shape"]
    T, Wf, alpha, i0, i1 = sh["T"], sh["W"], sh["alpha"], sh["i0"], sh["i1"]
    Te = O0 + Wf[:, None] * (T - O0)
    # the measured top: the highest row the cells reach (their share over 0.3), smoothed along the wall
    top = np.full(len(st), np.nan)
    for i in range(i0, i1):
        a = alpha[i - i0]
        if (a > 0.3).any():
            top[i] = rows[np.nonzero(a > 0.3)[0].max()]
    ok = np.isfinite(top)
    top[~ok] = np.interp(np.nonzero(~ok)[0], np.nonzero(ok)[0], top[ok])
    # (with the outside pictures' cells, sparse at the near and far ends) no lower than today's brink less TOP_UNDER:
    # where the cells thin out under the brink the rock does not end, and a brow carried up from y 23 to 30 at its own
    # slope cut notches 20 to 30 m into the clifftop behind s 305, 335 and 465
    top = np.maximum(top, st[:, 5] - TOP_UNDER)
    top = ndimage.gaussian_filter1d(ndimage.median_filter(top, 5, mode="nearest"), 2.0, mode="nearest")
    # over it the wall goes on at its own last slope (2 m), held between BROW_DEG
    brow = np.zeros(len(st))
    for i in range(len(st)):
        if Wf[i] <= 0:
            continue
        k1 = int(np.searchsorted(rows, top[i]))
        k0 = int(np.searchsorted(rows, top[i] - 2.0))
        run = max(Te[i, k0] - Te[i, min(k1, len(rows) - 1)], 1e-3)
        ang = math.degrees(math.atan2(2.0, run))
        brow[i] = float(np.clip(ang, *BROW_DEG))
        up = rows > top[i]
        Te[i, up] = np.interp(top[i], rows, Te[i]) - (rows[up] - top[i]) / math.tan(math.radians(brow[i]))
    return cut, w, Te, Wf, top, brow, rows


def wall_limit(Te, O0):
    """The offset the ground must stay landward of, per station and row: Te less DELTA where the measured wall went
    back by CUT_MIN or more, +inf (no demand) where it did not (the module's note, round three)."""
    return np.where(O0 - Te >= CUT_MIN, Te - DELTA, np.inf)


def ceiling(L_i, rows, tg):
    """For one station: the highest the ground may stand at each offset tg (the lowest row whose limit L, wall_limit,
    is landward of t), +inf where no row is."""
    keep = rows >= ROW_MIN
    R, Tr = rows[keep], L_i[keep]
    want = tg[:, None]
    under = Tr[None, :] < want
    has = under.any(1)
    k = np.argmax(under, axis=1)
    y = np.full(len(tg), np.inf)
    for j in np.nonzero(has)[0]:
        kk = k[j]
        a, b = (Tr[kk - 1], Tr[kk]) if kk > 0 else (np.inf, Tr[kk])
        if kk == 0 or not np.isfinite(a):
            # the first row asking (the rows under it ask nothing): the ground stands no higher than it
            y[j] = R[kk]
        else:
            f = (a - want[j, 0]) / max(a - b, 1e-6)
            y[j] = R[kk - 1] + f * (R[kk] - R[kk - 1])
    return y - LIFT


def project(cam, P):
    """skyline.json's camera: world points (n, 3) to his rendition's (u, v, depth)."""
    d = P - np.asarray(cam["eye"])
    X, Y, Z = d @ np.asarray(cam["right"]), d @ np.asarray(cam["up"]), d @ np.asarray(cam["fwd"])
    with np.errstate(divide="ignore", invalid="ignore"):
        xn, yn = X / Z, Y / Z
    k = 1 + cam["k1"] * (xn * xn + yn * yn)
    return cam["cx"] + cam["f"] * xn * k, cam["cy"] - cam["f"] * yn * k, Z


def skyline_ceiling(sky, px, pz, H, s_, log):
    """His outline (the module's note): the highest each sample may stand so that it, and PLANT_M of plants on it, stays
    under his cover's near clifftop against the sky; +inf where his outline says nothing (outside its columns, outside
    SKY_S, or in front of the far end's corner)."""
    cam = sky["camera"]
    su = np.array([p[0] for p in sky["samples"]])
    sv = np.array([p[1] for p in sky["samples"]])
    lim = np.full(len(px), np.inf)
    sel = (s_ >= SKY_S[0]) & (s_ <= SKY_S[1]) & np.isfinite(H)
    idx = np.nonzero(sel)[0]
    P = np.stack([px[idx], H[idx] + PLANT_M, pz[idx]], 1)
    u, v, Z = project(cam, P)
    ok = (Z > 5) & (u >= su.min() - SKY_LEFT) & (u <= su.max())
    vh = np.interp(u, su, sv)
    over = ok & (v < vh - SKY_TOL)
    k = idx[over]
    # bisect the height at which the sample's top meets his outline (v rises as the height falls)
    lo, hi = np.full(len(k), FLOOR), H[k].copy()
    for _ in range(40):
        mid = 0.5 * (lo + hi)
        _, vm, _ = project(cam, np.stack([px[k], mid + PLANT_M, pz[k]], 1))
        above = vm < vh[over] - SKY_TOL
        hi = np.where(above, mid, hi)
        lo = np.where(above, lo, mid)
    lim[k] = lo
    if len(k):
        log(f"  his outline: {len(k)} samples stand over it (s {s_[k].min():.0f} to {s_[k].max():.0f}); down by median {np.median(H[k] - lo):.2f} m, max {np.max(H[k] - lo):.2f} m")
    return lim


SKY_BIN = 2.0        # px: today's outline from his spot, the highest sample top in bins this wide
SKY_E = 4.0          # px: a sample whose top is this near today's outline makes it (the floor's samples)


def skyline_floor(sky, px, pz, H, s_, log):
    """(round three) His outline's floor, the ceiling's match: the lowest each sample that makes today's outline from
    his spot (its top, with PLANT_M of plants, within SKY_E px of the highest top in its columns) may go, so that its
    top lands no lower than his outline plus SKY_TOL, or than where it stands today if that is lower; -inf for every
    other sample (those under today's outline may go down freely: the outline is made above them)."""
    cam = sky["camera"]
    su = np.array([p[0] for p in sky["samples"]])
    sv = np.array([p[1] for p in sky["samples"]])
    flo = np.full(len(px), -np.inf)
    sel = (s_ >= SKY_S[0]) & (s_ <= SKY_S[1]) & np.isfinite(H)
    idx = np.nonzero(sel)[0]
    u, v, Z = project(cam, np.stack([px[idx], H[idx] + PLANT_M, pz[idx]], 1))
    ok = (Z > 5) & (u >= su.min() - SKY_LEFT) & (u <= su.max())
    idx, u, v = idx[ok], u[ok], v[ok]
    # today's outline: the highest top (least v) per bin, the bins without a sample filled from their neighbours
    b = np.floor((u - u.min()) / SKY_BIN).astype(int)
    nb = int(b.max()) + 1
    top = np.full(nb, np.inf)
    np.minimum.at(top, b, v)
    have = np.isfinite(top)
    top[~have] = np.interp(np.nonzero(~have)[0], np.nonzero(have)[0], top[have])
    # a sample's top against the outline over its own span (the next bin either side)
    lo = np.minimum(np.minimum(top, np.roll(top, 1)), np.roll(top, -1))
    makes = v <= lo[b] + SKY_E
    vh = np.interp(u, su, sv)
    target = np.maximum(v, vh + SKY_TOL)            # where its top may go down to (v grows downward)
    k = idx[makes]
    tv = target[makes]
    # bisect the height whose top lands on the target row (v rises as the height falls); none higher than today's
    lo_h, hi_h = np.full(len(k), FLOOR), H[k].copy()
    for _ in range(40):
        mid = 0.5 * (lo_h + hi_h)
        _, vm, _ = project(cam, np.stack([px[k], mid + PLANT_M, pz[k]], 1))
        below = vm > tv
        lo_h = np.where(below, mid, lo_h)
        hi_h = np.where(below, hi_h, mid)
    flo[k] = np.minimum(hi_h, H[k])
    held = int((vh[makes] + SKY_TOL <= v[makes] + 1e-6).sum())
    log(f"  his outline's floor: {len(k)} samples make today's outline (s {s_[k].min():.0f} to {s_[k].max():.0f}); "
        f"{held} of them stand at or under his outline (+{SKY_TOL:.0f} px) and keep their height")
    return flo


def heath_reading(y, cell):
    """heath/field.ts readGround and slumpAt on heights y (metres over the still level, row-major): (top, foot) masks.
    top: the mainland (over 6 m, joined to the far edge) where the slope is under 50 degrees and the ground over 8 m;
    foot: not top, 1.4 to 22 m, slope at most 62 degrees, and the highest ground within about 6 m at least 14 m over it."""
    gx = np.zeros_like(y)
    gz = np.zeros_like(y)
    gx[:, 1:-1] = (y[:, 2:] - y[:, :-2]) / (2 * cell)
    gz[1:-1] = (y[2:] - y[:-2]) / (2 * cell)
    slope = np.degrees(np.arctan(np.hypot(gx, gz)))
    lab, _ = ndimage.label(y > 6)
    far = np.unique(lab[0][y[0] > 6])
    main = np.isin(lab, far[far > 0])
    top = main & (slope < 50) & (y > 8)
    r = max(1, round(6 / cell))
    above = ndimage.maximum_filter(y, size=2 * r + 1, mode="nearest")
    foot = ~top & (y > 1.4) & (y <= 22) & (slope <= 62) & (above - y >= 14)
    return top, foot


def main():
    ap = argparse.ArgumentParser()
    ap.add_argument("--out", required=True)
    ap.add_argument("--ever", default=None, help="the sea's wet mask over a run (u8, water grid rows)")
    ap.add_argument("--skyline", default=None, help="his cover's near clifftop and camera (the lane's shape-fullres/skyline-cover.json)")
    a = ap.parse_args()
    if os.path.abspath(a.out).startswith(os.path.abspath(os.path.join(REPO, "site"))):
        raise SystemExit("australia_wallshape_heights: --out is a scratch folder, never the site's tree")
    os.makedirs(a.out, exist_ok=True)
    log = print
    cut, w, Te, Wf, top, brow, rows = targets(log)
    m = cut.meta
    lo_m, hi_m = m["min_m"], m["max_m"]
    raw = np.fromfile(os.path.join(AU, "lookout", "heights.bin"), dtype="<u2").reshape(m["height"], m["width"])
    H = cut.H
    NX, NZ, W, D = cut.NX, cut.NZ, cut.W, cut.D
    # the samples near wall A's measured stretch
    xs = np.arange(NX) / (NX - 1) * W - W / 2
    zs = np.arange(NZ) / (NZ - 1) * D - D / 2
    live = np.nonzero(Wf > 0)[0]
    pad = 50.0
    span = live if not a.skyline else np.union1d(live, np.arange(int(SKY_S[0]), int(SKY_S[1]) + 1))
    X0, X1 = w["x"][span].min() - pad, w["x"][span].max() + pad
    Z0, Z1 = w["z"][span].min() - pad, w["z"][span].max() + pad
    ci = np.nonzero((xs >= X0) & (xs <= X1))[0]
    rj = np.nonzero((zs >= Z0) & (zs <= Z1))[0]
    RR, CC = np.meshgrid(rj, ci, indexing="ij")
    px, pz = xs[CC].ravel(), zs[RR].ravel()
    s_, t_ = np.empty(len(px)), np.empty(len(px))
    for k in range(0, len(px), 20000):
        s_[k:k + 20000], t_[k:k + 20000] = mf.to_line(w, px[k:k + 20000], pz[k:k + 20000])
    near = (s_ >= S_RANGE[0]) & (s_ <= S_RANGE[1]) & (t_ >= T_RANGE[0]) & (t_ <= T_RANGE[1])
    # each station's ceiling on a t grid, then bilinear in (s, t)
    tg = np.arange(T_RANGE[0], T_RANGE[1] + 1e-9, 0.1)
    n = len(w["x"])
    Y = np.full((n, len(tg)), np.inf)
    Lw = wall_limit(Te, w["O"])
    for i in live:
        Y[i] = ceiling(Lw[i], rows, tg)
    # no shelves (the module's note): from the shipped wall's FLOOR crossing landward, at least STEEP_DEG up to the
    # measured top less SHELF_UNDER
    Hp = mf.profiles(cut, w)
    k15 = mf.seaward_crossing(Hp, FLOOR)
    rise = math.tan(math.radians(STEEP_DEG)) * (tg[1] - tg[0])
    raised = 0
    for i in live:
        if k15[i] < 0:
            continue
        t15 = float(mf.T_GRID[k15[i]])
        cap = float(top[i]) - SHELF_UNDER
        j0 = int(np.searchsorted(tg, t15, side="right")) - 1
        if j0 < 0:
            continue
        y = Y[i]
        lo = FLOOR
        for j in range(j0, -1, -1):
            if y[j] < lo:
                y[j] = lo
                raised += 1
            # the next sample landward stands at least the rise over this one, until the cap
            lo = min(y[j] + rise, max(cap, FLOOR))
    log(f"  no shelves: {raised} station-offset ceilings raised to the {STEEP_DEG:.0f} degree rise")
    G = np.full(len(px), np.inf)
    idx = np.nonzero(near)[0]
    si = np.clip(np.floor(s_[idx]).astype(int), 0, n - 2)
    fs = np.clip(s_[idx] - si, 0, 1)
    tj = np.clip(np.floor((t_[idx] - tg[0]) / 0.1).astype(int), 0, len(tg) - 2)
    ft = np.clip((t_[idx] - tg[tj]) / 0.1, 0, 1)

    def at(ii, jj):
        return Y[ii, jj]
    with np.errstate(invalid="ignore"):
        g = ((at(si, tj) * (1 - ft) + at(si, tj + 1) * ft) * (1 - fs) + (at(si + 1, tj) * (1 - ft) + at(si + 1, tj + 1) * ft) * fs)
    # (an inf at any corner: no ceiling there; a NaN from inf - inf is none too)
    g = np.where(np.isfinite(g), g, np.inf)
    G[idx] = g
    Hs = H[RR, CC].ravel()
    # the soft minimum where the cut meets the clifftop (only where the ceiling is within 3 SOFT of the ground, and,
    # round three, within SOFT_NEAR of a sample the ceiling really cuts: elsewhere it only shaved the ground behind an
    # unmoved sheet by up to SOFT ln 2)
    cut_real = (np.isfinite(G) & (G < Hs - MIN_DROP)).reshape(RR.shape)
    cell = W / (NX - 1)
    near_cut = ndimage.binary_dilation(cut_real, iterations=max(1, int(round(SOFT_NEAR / cell)))).ravel()
    close = np.isfinite(G) & (G < Hs + 3 * SOFT) & near_cut
    Hn = Hs.copy()
    a_, b_ = Hs[close], G[close]
    mn = np.minimum(a_, b_)
    Hn[close] = mn - SOFT * np.log(np.exp(-(a_ - mn) / SOFT) + np.exp(-(b_ - mn) / SOFT))
    # his outline (--skyline): the far end's brow under his cover's clifftop against the sky, met in the same soft minimum
    if a.skyline:
        sky = json.load(open(a.skyline))
        lim = skyline_ceiling(sky, px, pz, Hs, np.where(t_ <= 5.0, s_, -1.0), log)
        close = np.isfinite(lim) & (lim < Hn + SKY_K)
        a_, b_ = Hn[close], lim[close]
        hk = np.maximum(SKY_K - np.abs(a_ - b_), 0) / SKY_K
        Hn[close] = np.minimum(a_, b_) - hk * hk * SKY_K / 4
        # (round three) and its floor: the samples that make today's outline from his spot go no lower than his
        # outline (less SKY_TOL), and none that stands under his outline today goes lower at all, so the outline
        # moves only toward his (round two's lowered far brow went 1 to 10 px past it at u 2738 to 3090)
        flo = skyline_floor(sky, px, pz, Hs, np.where(t_ <= 5.0, s_, -1.0), log)
        raised = np.isfinite(flo) & (flo > Hn + 1e-3)
        log(f"  his outline's floor: {int(raised.sum())} samples held up (by median {np.median((flo - Hn)[raised]) if raised.any() else 0:.2f} m, max {np.max((flo - Hn)[raised]) if raised.any() else 0:.2f} m)")
        Hn = np.where(raised, flo, Hn)
    # (round three) a sample lowered by less than MIN_DROP keeps its height
    Hn = np.where(Hs - Hn < MIN_DROP, Hs, Hn)
    # the sea's rule
    wet_d = None
    if a.ever:
        ev = np.fromfile(a.ever, dtype="u1").reshape(WATER["ny"], WATER["nx"])
        dist = ndimage.distance_transform_edt(ev == 0) * WATER["dx"]
        wi = np.clip(np.floor((px - WATER["ox"]) / WATER["dx"]).astype(int), 0, WATER["nx"] - 1)
        wj = np.clip(np.floor((pz - WATER["oz"]) / WATER["dx"]).astype(int), 0, WATER["ny"] - 1)
        inside = (pz >= WATER["oz"]) & (pz < WATER["oz"] + WATER["ny"] * WATER["dx"]) & (px >= WATER["ox"]) & (px < WATER["ox"] + WATER["nx"] * WATER["dx"])
        wet_d = np.where(inside, dist[wj, wi], np.inf)
    may = Hs >= FLOOR
    if wet_d is not None:
        may &= wet_d >= WET_M
    # (wanted lower than the floor, or not allowed to move at all: held, and counted)
    blocked_floor = (Hn < Hs - 0.05) & ~(may & (Hn >= FLOOR))
    Hn = np.where(may, np.maximum(Hn, FLOOR), Hs)
    Hn = np.minimum(Hn, Hs)
    # quantise as heights.bin is; a sample keeps its code unless it went down
    q_old = raw[RR, CC].ravel().astype(np.int64)
    q_new = np.round((Hn + (m.get("sea_level_m") or 0) - lo_m) / (hi_m - lo_m) * 65535).astype(np.int64)
    q_new = np.minimum(q_new, q_old)
    changed = q_new < q_old
    out = raw.copy()
    out[RR.ravel()[changed], CC.ravel()[changed]] = q_new[changed].astype("<u2")
    dec = lambda q: lo_m + q / 65535 * (hi_m - lo_m) - (m.get("sea_level_m") or 0)
    drop = dec(q_old) - dec(q_new)
    Hc_old, Hc_new = dec(q_old[changed]), dec(q_new[changed])
    assert (Hc_old >= FLOOR - 1e-6).all() and (Hc_new >= FLOOR - 1e-3).all(), "a changed sample is under the floor"
    if wet_d is not None:
        assert (wet_d[changed] >= WET_M).all(), "a changed sample is near the sea's wet cells"
    # the heath's reading (the module's note): what it would newly take for clifftop under the brow, or for the foot
    cell = W / (NX - 1)
    rel = lambda q: lo_m + q.astype(np.float64) / 65535 * (hi_m - lo_m) - (m.get("sea_level_m") or 0)
    top0, foot0 = heath_reading(rel(raw), cell)
    top1, foot1 = heath_reading(rel(out), cell)
    grid_chg = np.zeros(raw.shape, bool)
    grid_chg[RR.ravel()[changed], CC.ravel()[changed]] = True
    nearby = ndimage.binary_dilation(grid_chg, iterations=3)
    jj, ii = np.nonzero(top1 & ~top0 & nearby)
    ts_, _ = mf.to_line(w, xs[ii], zs[jj]) if len(jj) else (np.zeros(0), None)
    under_brow = rel(out[jj, ii]) < np.interp(ts_, np.arange(len(top)), top) - SHELF_UNDER - 0.5
    new_foot = int((foot1 & ~foot0 & nearby).sum())
    heath = {"new_top": int(len(jj)), "new_top_under_brow": int(under_brow.sum()), "new_foot": new_foot,
             "top_lost": int((top0 & ~top1 & nearby).sum())}
    log(f"  the heath's reading: {heath['new_top']} samples newly clifftop ({heath['new_top_under_brow']} of them under the brow), "
        f"{heath['top_lost']} no longer, {new_foot} newly the cliff's foot")
    assert new_foot == 0, "a lowered sample reads to the heath as the cliff's foot (its thicket would stand out through the sheet)"
    binpath = os.path.join(a.out, "heights-shape.bin")
    out.astype("<u2").tofile(binpath)
    sha = hashlib.sha256(open(binpath, "rb").read()).hexdigest()
    # the record
    cs, ct = s_[changed], t_[changed]
    rec = {
        "what": "(?wallshape=1, the cliff lane, rounds two and three) the lookout cut's heights with the clifftop lowered behind wall A's brink onto the wall measured from his full-size frames: pipeline/australia_wallshape_heights.py over heights.bin; every other sample is heights.bin's own code",
        "from": {"heights_bin_sha256": m["bin_sha256"], "targets": "docs/photography-run/islands/australia-cliff-2026-11-19/shape-targets-fullres.json",
                 "targets_md5": hashlib.md5(open(mf.SHAPE_TARGETS, "rb").read()).hexdigest(),
                 "outside": "docs/photography-run/islands/australia-cliff-2026-11-19/shape-targets-outside.json",
                 "outside_md5": hashlib.md5(open(mf.SHAPE_OUTSIDE, "rb").read()).hexdigest(),
                 "face": "site/src/islands/australia/cliff/face-lookout.bin", "face_md5": hashlib.md5(open(os.path.join(CLIFF, "face-lookout.bin"), "rb").read()).hexdigest()},
        "params": {"delta_m": DELTA, "lift_m": LIFT, "row_min_m": ROW_MIN, "brow_deg": list(BROW_DEG), "soft_m": SOFT, "floor_m": FLOOR, "wet_m": WET_M,
                   "steep_deg": STEEP_DEG, "shelf_under_m": SHELF_UNDER, "top_under_brink_m": TOP_UNDER, "ease_in": list(mf.SHAPE_IN2), "ease_out": list(mf.SHAPE_OUT2),
                   "cut_min_m": CUT_MIN, "min_drop_m": MIN_DROP, "soft_near_m": SOFT_NEAR, "sky_tol_px": SKY_TOL, "sky_plant_m": PLANT_M, "sky_band_px": SKY_E},
        "heath_reading": heath,
        "changed": {"samples": int(changed.sum()), "of": int(raw.size), "s": [round(float(cs.min()), 1), round(float(cs.max()), 1)],
                    "t": [round(float(ct.min()), 1), round(float(ct.max()), 1)],
                    "height_before_m": [round(float(Hc_old.min()), 2), round(float(Hc_old.max()), 2)],
                    "height_after_m": [round(float(Hc_new.min()), 2), round(float(Hc_new.max()), 2)],
                    "drop_m": {"max": round(float(drop[changed].max()), 2), "median": round(float(np.median(drop[changed])), 2), "p90": round(float(np.percentile(drop[changed], 90)), 2)},
                    "nearest_wet_m": (round(float(wet_d[changed].min()), 1) if wet_d is not None else None),
                    "blocked_by_floor": int(blocked_floor.sum())},
        "measured_top_y": {str(i): round(float(top[i]), 2) for i in range(290, 480, 5)},
        "brow_deg": {str(i): round(float(brow[i]), 1) for i in range(290, 480, 5)},
    }
    meta = dict(m)
    meta["$comment"] = "Written by pipeline/australia_wallshape_heights.py over heights.json (island_australia.py); do not edit by hand."
    meta["name"] = "australia-lookout-wallshape"
    meta["bin_sha256"] = sha
    meta["wallshape"] = rec
    json.dump(meta, open(os.path.join(a.out, "heights-shape.json"), "w"), indent=2)
    log(f"heights-shape: {int(changed.sum())} samples lowered of {raw.size} (s {rec['changed']['s']}, t {rec['changed']['t']}); "
        f"before {rec['changed']['height_before_m']} m, after {rec['changed']['height_after_m']} m; drop max {rec['changed']['drop_m']['max']} median "
        f"{rec['changed']['drop_m']['median']}; nearest wet cell {rec['changed']['nearest_wet_m']} m; under the floor and held {int(blocked_floor.sum())}")
    log(f"  measured top y by s: {rec['measured_top_y']}")
    log(f"  brow slope by s: {rec['brow_deg']}")
    np.savez_compressed(os.path.join(a.out, "heights-shape-changed.npz"), r=RR.ravel()[changed], c=CC.ravel()[changed], q_old=q_old[changed], q_new=q_new[changed])


if __name__ == "__main__":
    main()
