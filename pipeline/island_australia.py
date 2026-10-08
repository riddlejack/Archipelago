"""The Australia island's cuts, baked from the Victorian Coastal DEM 2021: land and seabed measured in one survey.

    pipeline/.venv/bin/python -m pipeline.island_australia [--cut lookout|near|all] [--out DIR] [--preview DIR]

Writes the island engine's heightfield (site/src/islands/types.ts, HEIGHTFIELD; pipeline/island_heights.py's
docstring is the spec) into site/src/islands/australia/<cut>/: heights.bin, heights.json and stacks.json (the
stacks as surveyed for stacks.ts, by island_heights.stack_cores). Offline; reads only its own sources.

The source. VCDEM 2021 (State of Victoria, DEECA; CC BY 4.0), 2.5 m, metres AHD: the land from the 2007 topographic
LiDAR, the sea from the 2008-09 airborne bathymetric LiDAR (LADS), in one grid. The 'filled' product is used: the
survey's own cells where it has them ('noblend'), the state's blended interpolation in its gaps (about 7% of the
area, mostly in the surf). Both are north-up lat/lon rasters in GDA2020 (EPSG:7844) under
pipeline/terrain_cache/source/australia/vcdem2021/, each with a manifest (URL, licence, hash) beside it.

The frame. A cut is the bake's own rectangle (island_heights.bake): W x D metres about a GDA94 centre, its far
edge facing the up bearing, metres to degrees by m_lat 110950 and m_lon 111320 cos(lat). Each 0.5 m sample's GDA94
lat/lon is carried to GDA2020 with pyproj (EPSG:4283 to EPSG:7844, about 1.5 m north and 0.5 m east here) and the
survey is read there, Catmull-Rom between its cells and held to the range of the four nearest (island_heights.
sample_cubic). The island's frames (the cover's vantage, stacks.json's keys) stay in GDA94 as before.

What is done to it, in order:
  1. The gap cells (the state's interpolation) are smoothed over about 2.5 m, which takes off the stair-steps of
     the blend; the survey's own cells are left as they are.
  2. The stacks: ground above 6 m that is not joined above 6 m to the slab's far edge, at least 30 m2, at least 8 m
     high and standing in low ground (island_heights.stack_cores's rule, less hummocks on the clifftop's slump).
     Round each, the survey's skirt: a 2.5 m grid of bare earth shows a sheer stack as a cone some metres wider than
     its foot. Along each bearing from the stack the ground is followed down from 6 m to where it levels off under
     1 m or rises again toward the next rock over 6 m (at most 22 m out); that, and 2.5 m more, is the skirt. The
     survey's gaps within 45 m of a stack and 12 m of its skirt are skirt too: the state's interpolation there is
     lifted by the stack into dry plateaus in the surf. Inside it the bed is inpainted: the
     harmonic surface that takes the measured ground on the ring just outside (so nothing steps at its edge).
  3. island_heights.sculpt_cliffs, as for the GA bake: slumped banks into walls, each stack a tower with a flat
     crown and stepped tiers standing where its cone was a third of the way up (each stack in a run of its own over
     a window round it, its neighbours taken down to the bed, so that a lower rock beside a tall one is not read as
     the tall one's skirt and wiped). The sculpt is given the inpainted
     bed as its 'sea' round the stacks only; everything it draws on the seabed is thrown away again: off the towers
     the bed is the measured one (or the inpainted one in a skirt).
  4. Round each tower's foot a ledge at mid-tide (0 m AHD, wandering 0.1 m), 0.3 to 2 m wide by drawn noise, its
     outer edge falling to the bed at about 50 degrees: Parks Victoria's 'mid-tide level base ledge up to two metres
     wide'. Beside a foot that stands on sand (the beach, a bar) the sand is scoured down to it: no higher than 0.3 m
     at the ledge's edge, rising 0.35 m per metre (about 20 degrees), so no stack stands on a raised plate of sand.
  5. Within 35 m of where he stood (fading out by 60 m) the clifftop keeps the lower of the sculpted and the measured
     ground, so his eye sees over the brink as the photograph does. The rubble of the stack that fell on 3 July 2005
     (rock E) is kept as measured: the sculpt's work is undone
     round it. (It is modelled block by block later; under 6 m it is not a stack to stack_cores.)
  6. Below the survey's 2.5 m, small drawn relief on the seabed only (never on the beach, the ledges or the towers):
     wave ripples 2.4 m long and up to 0.12 m high on sand, crests across the swell (from 217 degrees), fading in
     from 0.6 to 2 m of depth; and on rough ground (the reef, and the rock floor round the stacks) gutters up to
     0.25 m deep running with the swell. Named in `stand_ins`.
  7. island_heights.stack_cores (5 m in, 3 m under the top, as today): the stacks surveyed into stacks.json and
     their towers drawn in to cores for stacks.ts's meshes. A stack keeps its key from the GA surveys (the same
     stack in every cut; stacks.ts's CHARACTER table is keyed by it) when its centre is within 30 m of one.

The preview (--preview DIR) is <cut>.png: hillshade over depth bands (0.5, 0, -1, -2, -3, -4, -6, -8 m), the
skirts in magenta, the towers' feet in red, the survey's gaps hatched.
"""

import argparse
import hashlib
import json
import math
import sys
from pathlib import Path

import numpy as np
from PIL import Image

from . import paths
from .island_heights import IslandError, SITE_ISLANDS, _disc, _value_noise, read_geotiff, sample_cubic, sculpt_cliffs, stack_cores

SOURCE = paths.PIPELINE_DIR / "terrain_cache" / "source" / "australia" / "vcdem2021"
FILLED = SOURCE / "vcdem2021_filled_aoi_gda2020.tif"
NOBLEND = SOURCE / "vcdem2021_noblend_aoi_gda2020.tif"
GA_DEM = paths.PIPELINE_DIR / "terrain_cache" / "islands" / "australia" / "dem.tif"
OUT = SITE_ISLANDS / "australia"
M_LAT = 110950.0

CUTS = {
    # from where he stood for the cover (x 399, z -162) past the thin stack: every rock in his frame
    "lookout": {"centre": (-38.662818, 143.09934), "size": (850.0, 400.0), "up_bearing": 40.0, "cell": 0.5},
    # round the cover's four stacks (round one's default extent)
    "near": {"centre": (-38.661903, 143.097768), "size": (520.0, 380.0), "up_bearing": 40.0, "cell": 0.5},
}

# The stacks' keys in the GA surveys (stacks.json of round one), with the GA-surveyed centre (GDA94).
KEYS = {
    "-38.66184,143.09514": (-38.661841, 143.095084),   # A, the thin one
    "-38.66215,143.09766": (-38.662151, 143.097655),   # B, the tall one
    "-38.66104,143.09569": (-38.661043, 143.095678),   # C, the wide one
    "-38.66253,143.09969": (-38.662533, 143.099682),   # D, the near rock
    "-38.66136,143.10469": (-38.664691, 143.103053),   # by the lookout, out of his frame (the coast cut's)
}
RUBBLE = (-38.66337, 143.10091)   # E: the stack that fell on 3 July 2005
VANTAGE = (-38.664013, 143.104053)   # where he stood for the cover (pipeline/australia_vantage/solve.json)

STACK_TOP_M = 6.0
STACK_MIN_HEIGHT_M = 8.0
STACK_MIN_AREA_M2 = 30.0
SKIRT_MAX_M = 22.0
SKIRT_LEVEL_SLOPE = 0.12      # the skirt ends where the ground falls less than this per metre over 2.5 m
SKIRT_LEVEL_TOP_M = 1.0       # and is no higher than this (a stack's skirt does not level off in the air)
SKIRT_MARGIN_M = 2.5
GAP_REACH_M = 45.0            # the survey's gaps this near a stack's 6 m outline,
GAP_TOUCH_M = 12.0            # and this near its skirt, are skirt too
SCOUR_TOP_M = 0.3             # round a tower's foot the sand is held to a scour hollow: this high at the ledge's edge,
SCOUR_SLOPE = 0.35            # rising this much per metre (sand at rest, about 20 degrees)
SCULPT_ZONE_M = 8.0           # the sculpt is told the stacks' sea reaches this much past the skirt
LEDGE_MAX_M = 2.0
LEDGE_EDGE_SLOPE = 1.2
RIPPLE_M = 2.4
RIPPLE_HALF_M = 0.06
GUTTER_M = 0.25
SWELL_FROM = 217.0


def _read(path):
    import rasterio
    with rasterio.open(path) as src:
        return src.read(1).astype(np.float64), src.transform, src.nodata


def _manifest(path):
    m = json.loads(Path(path).with_suffix(".json").read_text())
    keep = ("dataset", "publisher", "catalogue", "source_zip_url", "licence", "licence_url", "attribution",
            "vertical_datum", "sources_at_this_site", "fetched", "member", "crs", "product", "sha256")
    out = {"file": str(Path(path).relative_to(paths.REPO_ROOT))}
    out.update({k: m[k] for k in keep if k in m})
    out["notice"] = "© The State of Victoria, Department of Energy, Environment and Climate Action"
    return out


def slab_lat_lon(centre, size, up_bearing, cell):
    """The bake's grid (island_heights.bake): x, z of every sample and its GDA94 lat/lon."""
    lat_c, lon_c = centre
    W, D = size
    width, height = int(round(W / cell)) + 1, int(round(D / cell)) + 1
    x = (np.arange(width) / (width - 1) - 0.5) * W
    z = (np.arange(height) / (height - 1) - 0.5) * D
    X, Z = np.meshgrid(x, z)
    b = math.radians(up_bearing)
    m_lon = 111320.0 * math.cos(math.radians(lat_c))
    east = X * math.cos(b) - Z * math.sin(b)
    north = -X * math.sin(b) - Z * math.cos(b)
    return X, Z, lat_c + north / M_LAT, lon_c + east / m_lon


def to_slab(lat, lon, centre, up_bearing):
    lat_c, lon_c = centre
    b = math.radians(up_bearing)
    e = (lon - lon_c) * 111320.0 * math.cos(math.radians(lat_c))
    n = (lat - lat_c) * M_LAT
    return e * math.cos(b) - n * math.sin(b), -e * math.sin(b) - n * math.cos(b)


def _bilinear(a, col, row):
    H, W = a.shape
    c0 = np.clip(np.floor(col).astype(int), 0, W - 2)
    r0 = np.clip(np.floor(row).astype(int), 0, H - 2)
    fc, fr = np.clip(col - c0, 0, 1), np.clip(row - r0, 0, 1)
    return (a[r0, c0] * (1 - fc) + a[r0, c0 + 1] * fc) * (1 - fr) + (a[r0 + 1, c0] * (1 - fc) + a[r0 + 1, c0 + 1] * fc) * fr


def _gauss(a, sigma_px):
    import cv2
    return cv2.GaussianBlur(a.astype(np.float64), (0, 0), sigma_px, borderType=cv2.BORDER_REFLECT)


def _smoothstep(e0, e1, v):
    t = np.clip((v - e0) / (e1 - e0), 0, 1)
    return t * t * (3 - 2 * t)


def harmonic_fill(values, unknown):
    """`values` with the cells of `unknown` replaced by the harmonic surface that takes the known values round them
    (a Laplace solve, region by region)."""
    import cv2
    from scipy.sparse import coo_matrix
    from scipy.sparse.linalg import spsolve
    out = values.copy()
    n, label, stats, _ = cv2.connectedComponentsWithStats(unknown.astype(np.uint8), connectivity=4)
    H, W = values.shape
    for k in range(1, n):
        x0, y0, w, h = stats[k, :4]
        r0, r1, c0, c1 = max(0, y0 - 1), min(H, y0 + h + 1), max(0, x0 - 1), min(W, x0 + w + 1)
        u = label[r0:r1, c0:c1] == k
        v = values[r0:r1, c0:c1]
        idx = -np.ones(u.shape, int)
        idx[u] = np.arange(int(u.sum()))
        rows, cols, data = [], [], []
        rhs = np.zeros(int(u.sum()))
        jj, ii = np.nonzero(u)
        me = idx[jj, ii]
        deg = np.zeros(len(me))
        for dj, di in ((-1, 0), (1, 0), (0, -1), (0, 1)):
            nj, ni = jj + dj, ii + di
            inside = (nj >= 0) & (nj < u.shape[0]) & (ni >= 0) & (ni < u.shape[1])
            deg += inside
            njc, nic = np.clip(nj, 0, u.shape[0] - 1), np.clip(ni, 0, u.shape[1] - 1)
            unk = inside & u[njc, nic]
            rows.append(me[unk]); cols.append(idx[njc[unk], nic[unk]]); data.append(-np.ones(int(unk.sum())))
            kn = inside & ~u[njc, nic]
            np.add.at(rhs, me[kn], v[njc[kn], nic[kn]])
        rows.append(me); cols.append(me); data.append(deg)
        A = coo_matrix((np.concatenate(data), (np.concatenate(rows), np.concatenate(cols))), shape=(len(me), len(me))).tocsr()
        sol = spsolve(A, rhs)
        blk = out[r0:r1, c0:c1]
        blk[u] = sol
    return out


def find_stacks(h, cell, log=print):
    """The stacks: (label image, [stack ids]) of ground above 6 m not joined above 6 m to the far edge (row 0)."""
    import cv2
    n, lab, stats, _ = cv2.connectedComponentsWithStats((h > STACK_TOP_M).astype(np.uint8), connectivity=4)
    mainland = set(int(v) for v in np.unique(lab[0])) - {0}
    keep, drop = [], []
    for k in range(1, n):
        if k in mainland or stats[k, 4] * cell * cell < STACK_MIN_AREA_M2:
            continue
        core = lab == k
        d = cv2.distanceTransform((~core).astype(np.uint8), cv2.DIST_L2, 5) * cell
        ring = h[(d > 10) & (d <= 15)]
        top = float(h[core].max())
        if top < STACK_MIN_HEIGHT_M or np.median(ring) > 2.0:
            drop.append((k, round(top, 1), round(float(np.median(ring)), 1)))
        else:
            keep.append(k)
    if drop:
        log(f"not stacks (lower than {STACK_MIN_HEIGHT_M} m or not standing in low ground): {drop}")
    return lab, keep


def skirts(h, lab, ids, cell, gap):
    """Each stack's skirt (see the docstring, step 2) as {stack: mask}, and the radius it reached on each bearing.
    Where the survey has a gap beside a stack, the state's interpolation there is lifted by the stack (a plateau of dry
    ground in the surf): gap cells within GAP_REACH_M of the stack's 6 m outline and GAP_TOUCH_M of its skirt are
    its skirt too."""
    import cv2
    H, W = h.shape
    zones, reach = {}, {}
    nb, step = 72, cell
    for k in ids:
        core = lab == k
        jj, ii = np.nonzero(core)
        cj, ci = jj.mean(), ii.mean()
        d_core = cv2.distanceTransform((~core).astype(np.uint8), cv2.DIST_L2, cv2.DIST_MASK_PRECISE) * cell
        pad = SKIRT_MAX_M + 12
        r0, r1 = max(0, int(jj.min() - pad / cell)), min(H, int(jj.max() + pad / cell) + 1)
        c0, c1 = max(0, int(ii.min() - pad / cell)), min(W, int(ii.max() + pad / cell) + 1)
        J, I = np.mgrid[r0:r1, c0:c1]
        theta = np.arctan2(J - cj, I - ci)
        bins = ((theta + math.pi) / (2 * math.pi) * nb).astype(int) % nb
        dd = d_core[r0:r1, c0:c1]
        hh = h[r0:r1, c0:c1]
        nd = int(SKIRT_MAX_M / step) + 8
        dbin = np.minimum((dd / step).astype(int), nd - 1)
        sel = (dd > 0) & (dd < nd * step)
        key = bins[sel] * nd + dbin[sel]
        cnt = np.bincount(key, minlength=nb * nd).reshape(nb, nd)
        tot = np.bincount(key, weights=hh[sel], minlength=nb * nd).reshape(nb, nd)
        mean = np.where(cnt > 0, tot / np.maximum(cnt, 1), np.nan)
        ends = np.full(nb, SKIRT_MAX_M)
        lag = int(round(2.5 / step))
        for u in range(nb):
            # the ground along the bearing, half metre by half metre out from the 6 m outline (holes filled along the ray)
            prof = mean[u]
            ok = np.isfinite(prof)
            if ok.sum() < 4:
                continue
            prof = np.interp(np.arange(nd), np.nonzero(ok)[0], prof[ok])
            for q in range(1, nd - lag):
                fall = prof[q] - prof[q + lag]
                ahead = prof[q:q + int(10 / step)].max()
                # levelled off low, with nothing standing up again in the next 10 m (a lump under 6 m beside a stack
                # is its skirt), or rising toward another rock over 6 m
                levelled = fall < SKIRT_LEVEL_SLOPE * 2.5 and prof[q] < SKIRT_LEVEL_TOP_M and ahead < SKIRT_LEVEL_TOP_M + 0.5
                rising = prof[q + lag] > prof[q] + 0.3 and ahead > STACK_TOP_M
                if q * step >= 1.0 and (levelled or rising):
                    ends[u] = q * step
                    break
        # a circular median over +-10 degrees, so one odd bearing does not make a spike or a notch
        e3 = np.concatenate([ends, ends, ends])
        ends = np.array([np.median(e3[nb + u - 2:nb + u + 3]) for u in range(nb)])
        reach[k] = ends
        z = dd <= ends[bins] + SKIRT_MARGIN_M
        full = np.zeros(h.shape, bool)
        full[r0:r1, c0:c1] = z
        zones[k] = full
    # the survey's gaps near a stack that its skirt reaches: filled again from the ring round them
    for k in ids:
        d_core = cv2.distanceTransform((lab != k).astype(np.uint8), cv2.DIST_L2, cv2.DIST_MASK_PRECISE) * cell
        g = gap & (d_core <= GAP_REACH_M)
        n_g, lab_g = cv2.connectedComponents(g.astype(np.uint8), connectivity=8)
        touch = cv2.dilate(zones[k].astype(np.uint8), _disc(GAP_TOUCH_M / cell)).astype(bool)
        hit = np.unique(lab_g[touch & g])
        zones[k] |= np.isin(lab_g, hit[hit > 0])
    return zones, reach


def drawn_relief(X, Z, h, rough, tower_d, cell):
    """Ripples on sand and gutters in reef (docstring, step 6). Metres to add, zero on land and in thin water."""
    from scipy.ndimage import map_coordinates
    # the swell travels toward SWELL_FROM + 180; in the slab a bearing B points along (sin(B - 40), -cos(B - 40))
    t = math.radians(SWELL_FROM + 180 - 40)
    ux, uz = math.sin(t), -math.cos(t)
    along = X * ux + Z * uz             # with the swell
    across = -X * uz + Z * ux           # along the crests
    def field(su, sv, seed):
        lat = np.random.default_rng(seed).uniform(-1, 1, (256, 256))
        return map_coordinates(lat, [across / sv + 7.3, along / su + 3.1], order=3, mode="grid-wrap")
    depth = -h
    # ripples: crests across the swell, sinuous, in patches
    warp = 1.1 * field(14, 14, 1) + 0.4 * field(5, 5, 2)
    patch = _smoothstep(-0.35, 0.45, field(30, 30, 3))
    ripples = RIPPLE_HALF_M * np.sin(2 * math.pi * along / RIPPLE_M + warp) * patch
    # gutters: grooves a few metres wide running with the swell, every 6 to 10 m across it
    g = field(28, 7, 4) + 0.25 * field(9, 3, 5)
    gutters = -GUTTER_M * _smoothstep(0.35, 0.8, g)
    reef = np.maximum(_smoothstep(0.06, 0.16, rough), 1 - _smoothstep(12, 30, tower_d))
    fade = _smoothstep(0.6, 2.0, depth)
    rel = (ripples * (1 - reef) + gutters * reef) * fade
    return np.clip(rel, -0.3, 0.12), reef


def bake_cut(name, out_dir=None, preview_dir=None, log=print):
    import cv2
    import pyproj
    cut = CUTS[name]
    centre, size, up, cell = cut["centre"], cut["size"], cut["up_bearing"], cut["cell"]
    W_m, D_m = size
    X, Z, lat94, lon94 = slab_lat_lon(centre, size, up, cell)
    tr = pyproj.Transformer.from_crs("EPSG:4283", "EPSG:7844", always_xy=True)
    lon20, lat20 = tr.transform(lon94, lat94)
    shift_n = float(np.mean(lat20 - lat94)) * M_LAT
    shift_e = float(np.mean(lon20 - lon94)) * 111320.0 * math.cos(math.radians(centre[0]))
    a, T, nodata = _read(FILLED)
    col = (lon20 - T.c) / T.a - 0.5
    row = (lat20 - T.f) / T.e - 0.5
    if col.min() < 1 or row.min() < 1 or col.max() > a.shape[1] - 2 or row.max() > a.shape[0] - 2:
        raise IslandError(f"{name}: the slab leaves the survey (cols {col.min():.0f}..{col.max():.0f}, rows {row.min():.0f}..{row.max():.0f})")
    if (a == nodata).any():
        raise IslandError("the filled survey has nodata cells")
    m = sample_cubic(a, col, row)
    nb, Tn, nod_n = _read(NOBLEND)
    gapf = _bilinear((nb == nod_n).astype(np.float64), (lon20 - Tn.c) / Tn.a - 0.5, (lat20 - Tn.f) / Tn.e - 0.5)
    log(f"{name}: {m.shape[1]} x {m.shape[0]} samples at {cell} m; GDA94 to GDA2020 here {shift_n:.2f} m north, {shift_e:.2f} m east; "
        f"{m.min():.2f} to {m.max():.2f} m AHD; the survey's gaps (interpolated) {100 * (gapf > 0.5).mean():.1f}% of the slab")

    # 1. the gaps' stair-steps
    g = _smoothstep(0.1, 0.6, gapf)
    ms = m * (1 - g) + _gauss(m, 2.5 / cell) * g

    # 2. the stacks and their skirts; the bed inpainted under them
    lab, ids = find_stacks(ms, cell, log)
    zones, reach = skirts(ms, lab, ids, cell, gapf > 0.5)
    zone = np.zeros(ms.shape, bool)
    for k in ids:
        zone |= zones[k]
    bed = harmonic_fill(ms, zone)
    for k in ids:
        core = lab == k
        jj, ii = np.nonzero(core)
        log(f"  stack at x {X[0, int(ii.mean())]:.0f}, z {Z[int(jj.mean()), 0]:.0f}: top {ms[core].max():.1f} m; skirt reaches "
            f"{np.percentile(reach[k], 10):.1f} to {np.percentile(reach[k], 90):.1f} m past the 6 m outline (median {np.median(reach[k]):.1f}); "
            f"with the gaps it lifted, {zones[k].sum() * cell * cell:.0f} m2")

    # 3. the sculpt: walls and towers. The mainland's cliffs from one run over the whole slab; each stack's tower from a
    # run of its own over a window round it, with its neighbours' ground taken down to the bed, so that a lower rock
    # beside a tall one (C's landward block, B's seaward lobe) is not read as the tall one's slumped skirt and wiped.
    szone = cv2.dilate(zone.astype(np.uint8), _disc(SCULPT_ZONE_M / cell)).astype(bool)
    sea = {"dean": np.where(szone, np.maximum(0.06, -bed), 0.0), "stacks": szone}
    sculpted, sculpt_notes, sculpt_numbers = sculpt_cliffs(ms, cell, sea, log=lambda *_: None)
    # (its notes were written for the GA bake: say what differs here)
    sculpt_notes = [n.replace("a 5 m bare-earth grid", "a 2.5 m bare-earth grid")
                     .replace("stands in the drawn sea: the skirt of its cone is replaced by the drawn seabed from the wall's foot",
                              "stands in the sea: the skirt of its cone is taken off (below)")
                    + " Each stack's tower is sculpted in a run of its own, with its neighbours taken down to the bed, so that "
                      "a lower rock beside a tall one (C's landward block, B's seaward lobe) keeps its own tower."
                    for n in sculpt_notes]
    log(f"sculpt: walls {sculpt_numbers.get('walls')}% of the slab at a median {sculpt_numbers.get('wall_slope_deg_median')} degrees")
    cores = np.isin(lab, ids)
    _, owner = cv2.distanceTransformWithLabels((~cores).astype(np.uint8), cv2.DIST_L2, cv2.DIST_MASK_PRECISE, labelType=cv2.DIST_LABEL_PIXEL)
    table = np.zeros(int(owner.max()) + 1, int)
    table[owner[cores]] = lab[cores]
    owner = table[owner]                       # each cell's nearest stack
    towers = np.zeros(ms.shape, bool)
    tower_h = np.full(ms.shape, -np.inf)
    H_px, W_px = ms.shape
    for k in ids:
        zk = zones[k]
        szk = cv2.dilate(zk.astype(np.uint8), _disc(SCULPT_ZONE_M / cell)).astype(bool)
        jj, ii = np.nonzero(szk)
        pad = int(40 / cell)
        r0, r1, c0, c1 = max(0, jj.min() - pad), min(H_px, jj.max() + pad + 1), max(0, ii.min() - pad), min(W_px, ii.max() + pad + 1)
        win = (slice(r0, r1), slice(c0, c1))
        hk = np.where(zone[win] & (owner[win] != k), bed[win], ms[win])
        sk = {"dean": np.where(szk[win], np.maximum(0.06, -bed[win]), 0.0), "stacks": szk[win]}
        sc, _, _ = sculpt_cliffs(hk, cell, sk, log=lambda *_: None)
        rk = szk[win] & (sc > np.maximum(bed[win], 0.0) + 0.8)
        n_r, lab_r = cv2.connectedComponents(rk.astype(np.uint8), connectivity=4)
        hits = np.unique(lab_r[(lab[win] == k) & rk])
        tk = np.isin(lab_r, hits[hits > 0])
        towers[win] |= tk
        tower_h[win] = np.where(tk, np.maximum(tower_h[win], sc), tower_h[win])
    out = np.where(szone & ~towers, bed, sculpted)
    out = np.where(towers, tower_h, out)
    # where he stood: the clifftop as measured. The sculpt carries a clifftop flat out to its brink, which here lifts
    # the ground in front of his eye by up to 3.4 m and hides the beach his photograph looks down on; within 35 m of
    # the vantage (fading out by 60 m) the lower of the sculpted and the measured ground is kept
    vx, vz = to_slab(*VANTAGE, centre, up)
    near_v = 1 - _smoothstep(35, 60, np.hypot(X - vx, Z - vz))
    out = out * (1 - near_v) + np.minimum(out, ms) * near_v
    # elsewhere under water the measured bed, whatever the sculpt did there
    under = _smoothstep(-0.2, -0.6, ms) * (~szone)
    out = out * (1 - under) + ms * under

    # 4. the ledge round each tower's foot
    d_out, nearest = cv2.distanceTransformWithLabels((~towers).astype(np.uint8), cv2.DIST_L2, cv2.DIST_MASK_PRECISE,
                                                    labelType=cv2.DIST_LABEL_PIXEL)
    d_out = d_out * cell
    table = np.zeros(int(nearest.max()) + 1)
    wn = 0.5 + 0.5 * (0.75 * _value_noise(ms.shape, cell, 13, 41) + 0.25 * _value_noise(ms.shape, cell, 4, 42))
    lv = 0.1 * _value_noise(ms.shape, cell, 9, 43)
    width_at = np.zeros(ms.shape)
    top_at = np.zeros(ms.shape)
    for src, dst in ((wn, width_at), (lv, top_at)):
        table[:] = 0
        table[nearest[towers]] = src[towers]
        dst[:] = table[nearest]
    ledge_w = LEDGE_MAX_M * np.clip(0.15 + 0.85 * width_at, 0.15, 1.0)
    ledge = top_at - LEDGE_EDGE_SLOPE * np.maximum(0.0, d_out - ledge_w)
    near_foot = szone & ~towers & (d_out < LEDGE_MAX_M + 8)
    out = np.where(near_foot, np.maximum(out, ledge), out)
    ledge_cells = near_foot & (ledge >= bed - 0.01) & (d_out <= ledge_w)
    # and the sand beside a foot that stands on the beach or a bar is scoured down to the ledge
    scour = SCOUR_TOP_M + SCOUR_SLOPE * np.maximum(0.0, d_out - ledge_w)
    scoured = ~towers & (d_out < 14) & (out > scour)
    out = np.where(scoured, scour, out)

    # 5. the 2005 rubble (E), as measured
    ex, ez = to_slab(*RUBBLE, centre, up)
    rubble = None
    if abs(ex) < W_m / 2 and abs(ez) < D_m / 2:
        # its blocks: ground above 0.3 m within 22 m of it, the piece that holds the highest of them near its centre
        disc = np.hypot(X - ex, Z - ez) < 22
        n_lo, lab_lo = cv2.connectedComponents(((ms > 0.3) & disc).astype(np.uint8), connectivity=4)
        near = np.hypot(X - ex, Z - ez) < 8
        if (lab_lo[near] > 0).any():
            k = int(lab_lo[near][np.argmax(np.where(lab_lo[near] > 0, ms[near], -99))])
            rubble = lab_lo == k
            keep = _gauss(cv2.dilate(rubble.astype(np.uint8), _disc(3 / cell)).astype(np.float64), 1.0 / cell)
            keep = np.clip(keep * 1.6, 0, 1)
            moved = float(np.abs(out - ms)[rubble].max())
            out = out * (1 - keep) + ms * keep
            log(f"  the 2005 rubble at x {ex:.0f}, z {ez:.0f}: top {ms[rubble].max():.1f} m, {rubble.sum() * cell * cell:.0f} m2 "
                f"above 0.3 m; the sculpt had moved it by up to {moved:.2f} m, put back")

    # 6. drawn relief below the survey's grain
    base = out.copy()
    rough = _gauss(np.abs(ms - _gauss(ms, 4 / cell)), 4 / cell)
    rel, reef = drawn_relief(X, Z, base, rough, d_out, cell)
    keep_off = towers | ledge_cells | (d_out < LEDGE_MAX_M + 1)
    if rubble is not None:
        keep_off |= cv2.dilate(rubble.astype(np.uint8), _disc(4 / cell)).astype(bool)
    rel = np.where(keep_off, 0.0, rel)
    out = out + rel
    log(f"  drawn relief: {100 * (np.abs(rel) > 0.01).mean():.1f}% of the slab, {rel.min():.2f} to {rel.max():.2f} m; reef share of the sea "
        f"{100 * reef[base < -0.6].mean():.0f}%")

    # 7. the stack cores (stacks.ts's meshes stand round them)
    b = math.radians(up)
    m_lon = 111320.0 * math.cos(math.radians(centre[0]))

    def where(cx, cz, cells):
        lat = centre[0] + (-cx * math.sin(b) - cz * math.cos(b)) / M_LAT
        lon = centre[1] + (cx * math.cos(b) - cz * math.sin(b)) / m_lon
        return f"{lat:.5f},{lon:.5f}", lat, lon

    pre = out.copy()
    # ground above 6 m that is not a stack (a hummock on the slump) is held under 6 m while the cores are made
    other = (ms > STACK_TOP_M) & ~np.isin(lab, ids) & (lab > 0)
    mainland6 = np.isin(lab, list(set(int(v) for v in np.unique(lab[0])) - {0}))
    other &= ~mainland6
    held = out.copy()
    held[other & (held > STACK_TOP_M - 0.01)] = STACK_TOP_M - 0.01
    cored, survey, core_notes = stack_cores(held, cell, (W_m, D_m), szone, where, 5.0, 3.0, log)
    out = np.where(other, pre, cored)
    if survey is None:
        raise IslandError("no stacks found")
    # each GA key goes to the one stack nearest its GA centre (within 30 m); the rest keep their own lat/lon
    pairs = sorted((math.hypot((kl - st["lat"]) * M_LAT, (ko - st["lon"]) * m_lon), key, i)
                   for key, (kl, ko) in KEYS.items() for i, st in enumerate(survey["stacks"]))
    taken_k, taken_s = set(), set()
    for dist, key, i in pairs:
        if dist <= 30 and key not in taken_k and i not in taken_s:
            survey["stacks"][i]["key"] = key
            taken_k.add(key)
            taken_s.add(i)
    survey["$comment"] = "Written by pipeline/island_australia.py (island_heights.stack_cores); do not edit by hand."

    # write the engine's two files and the survey
    lo, hi = float(out.min()), float(out.max())
    q = np.round((out - lo) / (hi - lo) * 65535).astype("<u2")
    dest = Path(out_dir) if out_dir else OUT / name
    dest.mkdir(parents=True, exist_ok=True)
    (dest / "heights.bin").write_bytes(q.tobytes())
    (dest / "stacks.json").write_text(json.dumps(survey, separators=(",", ":")) + "\n")
    sea_edge = out[-1]
    deepest = float(out.min())
    stats = {
        "sea_edge_m": [round(float(sea_edge.min()), 2), round(float(np.median(sea_edge)), 2), round(float(sea_edge.max()), 2)],
        "deepest_m": round(deepest, 2),
        "survey_gaps_percent": round(100 * float((gapf > 0.5).mean()), 1),
        "skirts_m2": round(float(zone.sum()) * cell * cell),
        "ledge_m2": round(float(ledge_cells.sum()) * cell * cell),
        "datum_shift_m": {"north": round(shift_n, 2), "east": round(shift_e, 2)},
    }
    cross = ga_cross_check(ms, lat94, lon94, cell)
    if cross:
        stats["ga_5m_cross_check"] = cross
        log(f"  against the GA 5 m on gentle land: VCDEM - GA median {cross['median_m']} m (IQR {cross['iqr_m']}), {cross['cells']} cells")
    notes = [
        "Land and seabed are measured: VCDEM 2021, 2.5 m (land: 2007 topographic LiDAR; sea: 2008-09 airborne bathymetric "
        "LiDAR, vertical +/-0.26 m), resampled to the slab's 0.5 m by Catmull-Rom, read at each sample's GDA2020 position "
        f"(the slab is laid out in GDA94; the shift here is {shift_n:.2f} m north, {shift_e:.2f} m east). The sea is the "
        "survey's water as it was in 2008-09; sand moves, the reef does not.",
        f"{stats['survey_gaps_percent']}% of the slab lies in the survey's gaps (mostly in the surf), where the state's own "
        "blended interpolation fills it ('filled' = noblend where measured, blend in the gaps); there it is smoothed over about "
        "2.5 m to take off the blend's stair-steps. Interpolated, not measured.",
        "Round each stack the survey's skirt is replaced: a 2.5 m bare-earth grid shows a sheer stack as a cone some metres "
        "wider than its foot. Along each bearing the ground is followed from the 6 m outline down to where it levels off "
        f"under {SKIRT_LEVEL_TOP_M:.0f} m or rises again toward another rock over 6 m (at most {SKIRT_MAX_M:.0f} m out), {SKIRT_MARGIN_M} m more is added, "
        f"with the survey's gaps within {GAP_REACH_M:.0f} m of the stack and {GAP_TOUCH_M:.0f} m of the skirt (the state's "
        "interpolation there is lifted by the stack into dry plateaus in the surf), and inside that the bed is the harmonic surface that takes the measured ground "
        "on the ring just outside (inpainted, not measured; nothing steps at its edge). "
        f"Skirts cover {stats['skirts_m2']} m2.",
        *sculpt_notes,
        "Everything the sculpt drew on the seabed round the stacks (a platform and an apron) is taken off again: off the "
        "towers the bed is the measured one, or the inpainted one in a skirt. Under water away from the stacks the measured "
        "bed is kept whatever the sculpt did.",
        f"Round each tower's foot a ledge is drawn at mid-tide (0 m AHD, wandering 0.1 m), 0.3 to {LEDGE_MAX_M:.0f} m wide by "
        f"noise, its outer edge falling to the bed at about {math.degrees(math.atan(LEDGE_EDGE_SLOPE)):.0f} degrees (Parks "
        "Victoria's 'mid-tide level base ledge up to two metres wide'; a 2.5 m grid cannot show it). Drawn, not measured.",
        f"Beside a tower that stands on sand (the beach, a bar) the sand is held to a scour hollow: no higher than "
        f"{SCOUR_TOP_M} m at the ledge's edge, rising {SCOUR_SLOPE} m per metre away from it (about 20 degrees). Drawn.",
        f"Drawn relief below the survey's grain, on the seabed only (never the beach, the ledges or the towers), faded in from "
        f"0.6 to 2 m of depth: wave ripples {RIPPLE_M} m long and up to {2 * RIPPLE_HALF_M:.2f} m high on sand, crests across "
        f"the swell from {SWELL_FROM:.0f} degrees, sinuous and in patches; on rough ground (the reef where the survey is "
        f"rough, and the rock floor within about 20 m of a stack) gutters up to {GUTTER_M} m deep running with the swell. "
        "Which ground is sand and which is reef is inferred from the survey's roughness, not mapped.",
        *core_notes,
    ]
    at = notes.index(next(n for n in notes if n.startswith("Drawn relief")))
    if abs(vx) < W_m / 2 and abs(vz) < D_m / 2:
        notes.insert(at, "Within 35 m of where he stood for the cover (fading out by 60 m) the clifftop is the survey's: the lower of "
                     "the sculpted and the measured ground, so the ground in front of his eye falls to the brink as measured (the "
                     "sculpt carried it flat to the edge, up to 3.4 m higher) and the cliff under the lookout is half sculpted wall, "
                     "half the survey's slumped bank.")
        at += 1
    if rubble is not None:
        notes.insert(at, "The rubble of the stack that fell on 3 July 2005 (rock E) is kept as the survey has it (the sculpt's work "
                     "undone round it); it is to be modelled block by block.")
    meta = {
        "$comment": "Written by pipeline/island_australia.py; do not edit by hand.",
        "name": f"australia-{name}", "width": int(out.shape[1]), "height": int(out.shape[0]), "size_m": [W_m, D_m],
        "cell_m": [W_m / (out.shape[1] - 1), D_m / (out.shape[0] - 1)], "encoding": "uint16-le",
        "min_m": round(lo, 3), "max_m": round(hi, 3), "sea_level_m": 0, "up_bearing_deg": up,
        "centre": {"lat": centre[0], "lon": centre[1]},
        "layout": "row 0 is the far edge (-z, facing up_bearing_deg); column 0 is the left edge (-x); samples on the border",
        "frame": "GDA94 lat/lon about the centre, metres by m_lat 110950 and m_lon 111320 cos(lat) (island_heights.bake); "
                 "heights in metres AHD",
        "bin_sha256": hashlib.sha256(q.tobytes()).hexdigest(),
        "sources": [_manifest(FILLED), {**_manifest(NOBLEND), "used_for": "which cells are the survey's own and which are its gaps"}],
        "stand_ins": notes,
        "numbers": stats,
        "sculpt": {"kind": "cliffs", **sculpt_numbers},
        "stack_cores": {"draw_in_m": 5.0, "drop_m": 3.0, "stacks": len(survey["stacks"]), "survey": "stacks.json"},
    }
    (dest / "heights.json").write_text(json.dumps(meta, indent=2) + "\n")
    log(f"{name}: {out.shape[1]} x {out.shape[0]}, {lo:.2f} to {hi:.2f} m; sea edge {stats['sea_edge_m']} m; "
        f"{len(survey['stacks'])} stacks: " + ", ".join(f"{s['key']} ({s['x']:.0f}, {s['z']:.0f}) top {s['top_m']} {s['stands']}" for s in survey["stacks"])
        + f" -> {dest}")
    if preview_dir:
        Path(preview_dir).mkdir(parents=True, exist_ok=True)
        _preview(out, cell, zone, towers, gapf, Path(preview_dir) / f"{name}.png")
        np.save(Path(preview_dir) / f"{name}-measured.npy", ms.astype(np.float32))
        np.save(Path(preview_dir) / f"{name}-raw.npy", m.astype(np.float32))
        np.save(Path(preview_dir) / f"{name}-bed.npy", bed.astype(np.float32))
        np.save(Path(preview_dir) / f"{name}-towers.npy", towers)
    return meta


def ga_cross_check(ms, lat94, lon94, cell):
    """VCDEM against the GA 5 m DEM (GDA94) on gentle land, where both are bare-earth LiDAR."""
    if not GA_DEM.exists():
        return None
    a, lon0, lat0, dlon, dlat = read_geotiff(GA_DEM)
    ga = _bilinear(a, (lon94 - lon0) / dlon, (lat0 - lat94) / dlat)
    gz, gx = np.gradient(ms, cell, cell)
    ok = (ms > 3) & (ga > 3) & (np.hypot(gx, gz) < 0.15) & np.isfinite(ga)
    if ok.sum() < 1000:
        return None
    d = (ms - ga)[ok]
    return {"median_m": round(float(np.median(d)), 2), "iqr_m": [round(float(np.percentile(d, 25)), 2), round(float(np.percentile(d, 75)), 2)],
            "cells": int(ok.sum())}


def _preview(h, cell, zone, towers, gapf, path):
    import cv2
    gz, gx = np.gradient(h, cell, cell)
    az, alt = math.radians(315), math.radians(45)
    slope, asp = np.arctan(np.hypot(gx, gz)), np.arctan2(-gx, gz)
    v = np.clip(np.sin(alt) * np.cos(slope) + np.cos(alt) * np.sin(slope) * np.cos(az - asp), 0, 1)
    edges = [0.5, 0.0, -1, -2, -3, -4, -6, -8]
    cols = np.array([(0.86, 0.80, 0.62), (0.93, 0.90, 0.70), (0.55, 0.85, 0.80), (0.35, 0.75, 0.78), (0.28, 0.68, 0.76),
                     (0.22, 0.60, 0.74), (0.15, 0.45, 0.68), (0.10, 0.33, 0.58), (0.06, 0.20, 0.42)])
    idx = np.zeros(h.shape, int)
    for e in edges:
        idx += h < e
    rgb = cols[idx] * (0.55 + 0.45 * v[..., None])
    land = h > 0.5
    rgb[land] = np.array([0.8, 0.7, 0.52]) * (0.25 + 0.75 * v[land, None])
    hatch = ((np.add.outer(np.arange(h.shape[0]), np.arange(h.shape[1])) // 3) % 4 == 0) & (gapf > 0.5)
    rgb[hatch] = rgb[hatch] * 0.6 + np.array([0.6, 0.2, 0.6]) * 0.4
    for mask, colour in ((zone, (1.0, 0.0, 1.0)), (towers, (1.0, 0.1, 0.1))):
        edge = mask & ~cv2.erode(mask.astype(np.uint8), np.ones((3, 3), np.uint8)).astype(bool)
        rgb[edge] = colour
    Image.fromarray((np.clip(rgb, 0, 1) * 255).astype(np.uint8)).save(path)


def main(argv=None):
    p = argparse.ArgumentParser(description=__doc__.split("\n\n")[0])
    p.add_argument("--cut", choices=(*CUTS, "all"), default="all")
    p.add_argument("--out", help="write into this folder instead of site/src/islands/australia/<cut>/ (one cut only)")
    p.add_argument("--preview", help="a folder for <cut>.png and the intermediate rasters")
    args = p.parse_args(argv)
    names = list(CUTS) if args.cut == "all" else [args.cut]
    if args.out and len(names) > 1:
        print("island_australia: --out takes one --cut", file=sys.stderr)
        return 2
    try:
        for n in names:
            bake_cut(n, args.out, args.preview)
    except IslandError as e:
        print(f"island_australia: {e}", file=sys.stderr)
        return 1
    return 0


if __name__ == "__main__":
    sys.exit(main())
