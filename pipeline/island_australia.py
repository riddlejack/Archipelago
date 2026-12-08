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
  5b. The beach and the bar of his day (17 March 2026), reconstructed from his cover and Sentinel-2 (SHORE_2026; the
     note in heights.json says how): below that still line the ground is held under a beach face and a surf zone
     wherever the 2008-09 survey stands higher (its spit to D and F, its tongues to B's lobe and round E). Nothing is
     raised; towers, ledges, E and reef are left. `--trace-shore` writes the line again from its two sources.
  6. Below the survey's 2.5 m, small drawn relief on the seabed only (never on the beach, the ledges or the towers):
     wave ripples 2.4 m long and up to 0.12 m high on sand, crests across the swell (from 217 degrees), fading in
     from 0.6 to 2 m of depth; and on rough ground (the reef, and the rock floor round the stacks) gutters up to
     0.25 m deep running with the swell. Named in `stand_ins`.
  7. island_heights.stack_cores (5 m in, 3 m under the top, as today): the stacks surveyed into stacks.json and
     their towers drawn in to cores for stacks.ts's meshes. A stack keeps its key from the GA surveys (the same
     stack in every cut; stacks.ts's CHARACTER table is keyed by it) when its centre is within 30 m of one. Before it
     (6b) the survey's rock behind C's right foot, where his cover has surf, is taken under the still level.
  7b. The stacks' builders' fixes, through his solved camera (stacks/photo.json): A to D's cores held inside his traced
     outline shrunk 0.8 m, A's 3 to 5 m tier taken down, B's core carved under its sea cave, B's lobe and the sliver by
     A lowered to his heights, and cores under rubble.ts's F, S2, S3 and S5 (its own cast and pieces replayed).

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
    # from where he stood for the cover past the thin stack: every rock in his frame. November 6 (Jack, November 5:
    # "expand out the island ... not the water on either side, but the land. Make it go further inland"): the October
    # cut (850 x 400 m about -38.662818, 143.09934) grown 90 m inland and 75 m past his lookout, to the clifftop paths,
    # the boardwalk and the lookout he stood on, short of the Great Ocean Road. The October cut's (x, z) is this one's
    # (x + 37.5, z - 45) less nothing else: the centre is moved by exactly that, so the old samples are these samples.
    "lookout": {"centre": (-38.66272455732693, 143.10000325751218), "size": (925.0, 490.0), "up_bearing": 40.0, "cell": 0.5},
    # (internal) the October cut, baked again to keep its ground inside the grown one (compose_lookout)
    "october": {"centre": (-38.662818, 143.09934), "size": (850.0, 400.0), "up_bearing": 40.0, "cell": 0.5},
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

PHOTO_JSON = paths.REPO_ROOT / "site" / "src" / "islands" / "australia" / "stacks" / "photo.json"   # his solved camera, masks, blocks
COVER = paths.REPO_ROOT / "site" / "public" / "photos" / "australia-20260317-003" / "3200.webp"
S2_SCENE = paths.PIPELINE_DIR / "terrain_cache" / "source" / "australia" / "s2" / "S2B_54HXC_20260310_0_L2A_visual.tif"

# The still line of his day (17 March 2026, 14:21; the record's tide -0.14 m AHD), GDA94 lat/lon every 5 m of the
# lookout cut's x from -330 to 270 (step 5b; `--trace-shore` writes it again from the cover and the Sentinel-2 scene).
LEVEL_2026 = -0.14
SHORE_2026 = ((-38.660615, 143.096744), (-38.660643, 143.096789), (-38.660667, 143.096838), (-38.660684, 143.096895), (-38.660697, 143.096956), (-38.660707, 143.097020), (-38.660716, 143.097086), (-38.660726, 143.097150), (-38.660741, 143.097209), (-38.660763, 143.097261), (-38.660788, 143.097309), (-38.660811, 143.097359), (-38.660832, 143.097412), (-38.660854, 143.097464), (-38.660878, 143.097513), (-38.660904, 143.097560), (-38.660932, 143.097606), (-38.660956, 143.097655), (-38.660977, 143.097708), (-38.661002, 143.097756), (-38.661046, 143.097784), (-38.661106, 143.097795), (-38.661152, 143.097820), (-38.661182, 143.097863), (-38.661207, 143.097912), (-38.661230, 143.097962), (-38.661254, 143.098012), (-38.661278, 143.098061), (-38.661302, 143.098110), (-38.661328, 143.098158), (-38.661355, 143.098203), (-38.661387, 143.098244), (-38.661425, 143.098279), (-38.661467, 143.098309), (-38.661507, 143.098341), (-38.661541, 143.098380), (-38.661568, 143.098426), (-38.661591, 143.098477), (-38.661611, 143.098530), (-38.661632, 143.098583), (-38.661651, 143.098637), (-38.661669, 143.098693), (-38.661685, 143.098751), (-38.661699, 143.098811), (-38.661713, 143.098872), (-38.661728, 143.098930), (-38.661750, 143.098982), (-38.661775, 143.099030), (-38.661801, 143.099078), (-38.661827, 143.099125), (-38.661854, 143.099171), (-38.661881, 143.099217), (-38.661907, 143.099265), (-38.661930, 143.099315), (-38.661953, 143.099366), (-38.661980, 143.099412), (-38.662011, 143.099454), (-38.662042, 143.099495), (-38.662074, 143.099537), (-38.662105, 143.099578), (-38.662136, 143.099620), (-38.662165, 143.099664), (-38.662192, 143.099711), (-38.662216, 143.099759), (-38.662243, 143.099806), (-38.662271, 143.099850), (-38.662300, 143.099895), (-38.662328, 143.099940), (-38.662356, 143.099985), (-38.662384, 143.100030), (-38.662412, 143.100075), (-38.662442, 143.100118), (-38.662473, 143.100160), (-38.662505, 143.100201), (-38.662536, 143.100243), (-38.662566, 143.100286), (-38.662594, 143.100331), (-38.662618, 143.100380), (-38.662641, 143.100430), (-38.662668, 143.100477), (-38.662698, 143.100519), (-38.662731, 143.100559), (-38.662763, 143.100600), (-38.662795, 143.100641), (-38.662829, 143.100680), (-38.662861, 143.100720), (-38.662893, 143.100762), (-38.662925, 143.100802), (-38.662956, 143.100844), (-38.662986, 143.100888), (-38.663019, 143.100927), (-38.663063, 143.100955), (-38.663120, 143.100968), (-38.663178, 143.100981), (-38.663226, 143.101005), (-38.663260, 143.101044), (-38.663276, 143.101102), (-38.663278, 143.101176), (-38.663279, 143.101249), (-38.663288, 143.101315), (-38.663301, 143.101375), (-38.663317, 143.101434), (-38.663335, 143.101490), (-38.663355, 143.101543), (-38.663377, 143.101595), (-38.663400, 143.101645), (-38.663423, 143.101695), (-38.663448, 143.101743), (-38.663475, 143.101790), (-38.663503, 143.101835), (-38.663532, 143.101879), (-38.663561, 143.101923), (-38.663593, 143.101964), (-38.663626, 143.102004), (-38.663657, 143.102046), (-38.663683, 143.102093), (-38.663708, 143.102142), (-38.663732, 143.102191), (-38.663757, 143.102239), (-38.663783, 143.102286), (-38.663811, 143.102331))
SHORE_FACE = 0.08             # the beach face above and just below the still line, rising landward (1 in 12.5)
SHORE_DEAN_A = 0.12           # the surf zone seaward of it: depth A ((s + 1)^(2/3) - 1), s metres from the still line
SHORE_REACH_M = (170.0, 200.0)  # how far seaward the reshaping reaches (full, then fading out)
SHORE_KEEP_M = 1.2            # ground deeper than this under the still level is the survey's and stays
SHORE_UP_M = (20.0, 12.0)     # and how far landward (fading in)
STACK_FROM_M = 2.0            # stack_cores draws a stack in the sea in from 2 m up
SIL_SHRINK_M = 0.8            # a core is kept this far inside his outline, through his camera

# The mainland's cliff under the face cliff.ts draws (round three, October 9; cliff/make_face.py reads the edge from
# heights.json's numbers). The face can overhang and the heightfield cannot, so where the face must go back the bake's
# wall must go back first: at the promontory every cell of the mainland that stands outside his traced left edge,
# through his camera, is lowered (as the stacks' cores are), CLIFF_SHRINK_M inside it so the face has room in front.
# (The alcove over the slump needs no carve: the wall under it stands 0.3 to 1.0 m out at 14 to 19 m, so the face's
# alcove is already 3.5 to 4 m deep under its lip; a carve there moved only the wall's foot, under the talus.)
CLIFF_SHRINK_M = 1.0
TALUS_DEG = 37.0
TALUS_H = 1.5      # m: the talus foot's height at the wall's base (the wall itself comes down to it; the face sheet stands on the beach in front)
BENCH_END_M = 4.0  # m: the talus foot comes down to the beach over this at its ends (round five, foot)
BENCH_RIM_M = 1.0  # m: the survey's own foot cells this near the carve's lowered cells come down with them (round five, foot)
# his cover's promontory, the cliff's left edge against the beach and the far cliffs (3200 px; v, u), traced October 9
# (the strongest light-to-dark step per row, 750 to 1290; over it read from the crop by eye: the cap's corner)
CLIFF_EDGE_PX = ((620, 2030), (700, 2014), (760, 2010), (800, 2007), (850, 2012), (900, 2013), (950, 2008), (1000, 2004),
                 (1030, 2004), (1060, 2014), (1090, 2020), (1120, 2024), (1160, 2028), (1200, 2030), (1250, 2030), (1290, 2034))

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


def photo_cam(centre, up):
    """His camera for the cover in a cut's world (stacks/camera.ts, the same numbers through photo.json): project(P)
    -> u, v (3200 px rendition, his distortion) and depth; ray(u, v) -> unit world rays; eye."""
    from types import SimpleNamespace
    c = json.loads(PHOTO_JSON.read_text())["camera"]
    b = math.radians(up)
    cb, sb = math.cos(b), math.sin(b)
    m_lon = 111320.0 * math.cos(math.radians(centre[0]))

    def world(e, n, y=0.0):
        return np.array([e * cb - n * sb, y, -e * sb - n * cb])
    eye = world((c["lon94"] - centre[1]) * m_lon, (c["lat94"] - centre[0]) * M_LAT, c["eye_m"])
    yw, p, r = (math.radians(c[k]) for k in ("yaw", "pitch", "roll"))
    fwd_e = np.array([math.sin(yw) * math.cos(p), math.cos(yw) * math.cos(p), math.sin(p)])
    r0 = np.array([math.cos(yw), -math.sin(yw), 0.0])
    u0 = np.cross(r0, fwd_e)
    right_e = math.cos(r) * r0 - math.sin(r) * u0
    up_e = math.sin(r) * r0 + math.cos(r) * u0
    fwd, right, upv = (world(v[0], v[1], v[2]) for v in (fwd_e, right_e, up_e))
    f, cx, cy, k1 = c["f"], c["cx"], c["cy"], c["k1"]

    def project(P):
        d = np.asarray(P, float) - eye
        X_, Y_, Z_ = d @ right, d @ upv, d @ fwd
        xn, yn = X_ / Z_, Y_ / Z_
        k = 1 + k1 * (xn * xn + yn * yn)
        return cx + f * xn * k, cy - f * yn * k, Z_

    def ray(u, v):
        xd, yd = (np.asarray(u, float) - cx) / f, -(np.asarray(v, float) - cy) / f
        xn, yn = xd, yd
        for _ in range(12):
            k = 1 + k1 * (xn * xn + yn * yn)
            xn, yn = xd / k, yd / k
        d = fwd + xn[..., None] * right + yn[..., None] * upv
        return d / np.linalg.norm(d, axis=-1, keepdims=True)
    rh = np.array([right[0], 0.0, right[2]])
    return SimpleNamespace(eye=eye, fwd=fwd, right=right, right_h=rh / np.linalg.norm(rh), project=project, ray=ray)


def _hat(a, x, z, size):
    """The grid `a` at slab (x, z), bilinear, held at the border (heightfield.ts's heightAt)."""
    H, W = a.shape
    return _bilinear(a, (np.asarray(x) / size[0] + 0.5) * (W - 1), (np.asarray(z) / size[1] + 0.5) * (H - 1))


def cast_ray(a, size, cam, u, v, level):
    """rubble.ts's cast: where his ray through photo pixel (u, v) meets the ground or the still level, first, past 60 m."""
    d = cam.ray(np.array([u]), np.array([v]))[0]
    t = np.arange(60.0, 1500.0, 0.25)
    P = cam.eye[None] + d[None] * t[:, None]
    below = P[:, 1] - np.maximum(_hat(a, P[:, 0], P[:, 2], size), level) <= 0
    if not below.any():
        return None
    k = int(np.argmax(below))
    lo, hi = t[max(k - 1, 0)], t[k]
    for _ in range(30):
        m = (lo + hi) / 2
        q = cam.eye + d * m
        if q[1] - max(float(_hat(a, q[0], q[2], size)), level) <= 0:
            hi = m
        else:
            lo = m
    return cam.eye + d * hi


def shore_distance(X, Z, centre, up, cell):
    """s: metres from the still line of his day (SHORE_2026), positive seaward; and the weight along the shore (the
    line's own extent, fading out over 25 m past its ends).

    s is each sample's true distance to the line (the polyline through SHORE_2026, held level past its ends as
    np.interp holds it), not a distance transform of the line rasterized to the 0.5 m grid. The raster's distance
    jumped from -0.5 to +0.5 m across the line (one sample, a metre of s) and stepped a row at a time along it, so the
    beach face cut to the profile carried a 7.7 cm drop at the still line that followed the grid's staircase: the
    waterline drawn on it was jagged (review 6, October 10). The cell argument is kept for the call's shape."""
    lat = np.array([p[0] for p in SHORE_2026])
    lon = np.array([p[1] for p in SHORE_2026])
    lx, lz = to_slab(lat, lon, centre, up)
    o = np.argsort(lx)
    lx, lz = lx[o], lz[o]
    sea = Z > np.interp(X[0], lx, lz)[None, :]
    far = float(np.abs(X).max()) + 1000.0
    px = np.concatenate([[lx[0] - far], lx, [lx[-1] + far]])
    pz = np.concatenate([[lz[0]], lz, [lz[-1]]])
    ax, az, ex, ez = px[:-1], pz[:-1], px[1:] - px[:-1], pz[1:] - pz[:-1]
    ll = ex * ex + ez * ez
    d = np.empty(X.shape)
    for r0 in range(0, X.shape[0], 32):
        x, z = X[r0:r0 + 32, :, None], Z[r0:r0 + 32, :, None]
        t = np.clip(((x - ax) * ex + (z - az) * ez) / ll, 0.0, 1.0)
        d[r0:r0 + 32] = np.sqrt(((x - ax - t * ex) ** 2 + (z - az - t * ez) ** 2).min(axis=2))
    wx = _smoothstep(lx[0] - 25, lx[0], X) * (1 - _smoothstep(lx[-1], lx[-1] + 25, X))
    return np.where(sea, d, -d), wx


def shore_reshape(out, s, wx, protect):
    """Step 5b: the beach and the bar of his day. Ground over the profile (a beach face rising landward, a surf zone
    deepening seaward) is brought down to it, but never below SHORE_KEEP_M under the still level: deeper ground is the
    survey's and stays. Returns (heights, metres taken off)."""
    prof = np.where(s < 0, LEVEL_2026 - SHORE_FACE * s, LEVEL_2026 - SHORE_DEAN_A * ((np.maximum(s, 0.0) + 1.0) ** (2 / 3) - 1.0))
    prof = np.maximum(prof, LEVEL_2026 - SHORE_KEEP_M)
    ws = (1 - _smoothstep(*SHORE_REACH_M, s)) * _smoothstep(-SHORE_UP_M[0], -SHORE_UP_M[1], s)
    cut = wx * ws * (1 - protect) * np.maximum(0.0, out - prof)
    return out - cut, cut


def trace_shore():
    """Write SHORE_2026 again (printed): his swash edge traced in the cover and cast through his camera onto the record's
    level; 10 March 2026's sand edge in Sentinel-2 (the clear scene nearest his day); the still line halfway between
    them where both are clean, his edge plus the median half-gap where Sentinel-2 is not (x < -100: the drowned bars
    read as sand from above), Sentinel-2 less the half-gap past his frame's end (x < -229). Lookout frame."""
    import cv2, rasterio, pyproj
    from scipy.ndimage import median_filter, gaussian_filter1d
    cut = CUTS["lookout"]
    centre, up, size = cut["centre"], cut["up_bearing"], cut["size"]
    cam = photo_cam(centre, up)
    im = np.asarray(Image.open(COVER).convert("RGB")).astype(int)
    warm = ((im[..., 0] - im[..., 2]) > 28) & (im[..., 0] > 140)
    warm[:880] = False
    warm[:, 2060:] = False          # the cliff's gold face is warm too
    warm = cv2.morphologyEx(warm.astype(np.uint8), cv2.MORPH_OPEN, np.ones((5, 5), np.uint8))
    _, lab = cv2.connectedComponents(warm, connectivity=4)
    beach = cv2.morphologyEx((lab == lab[2100, 900]).astype(np.uint8), cv2.MORPH_CLOSE, np.ones((9, 9), np.uint8)).astype(bool)
    px = np.array([(np.nonzero(beach[v])[0][0], v) for v in range(900, im.shape[0]) if beach[v].any()], float)
    d = cam.ray(px[:, 0], px[:, 1])
    P = cam.eye[None] + d * ((LEVEL_2026 - cam.eye[1]) / d[:, 1])[:, None]
    g20 = pyproj.Transformer.from_crs("EPSG:4283", "EPSG:7844", always_xy=True)
    utm = pyproj.Transformer.from_crs("EPSG:4326", "EPSG:32754", always_xy=True)
    b = math.radians(up)
    m_lon = 111320.0 * math.cos(math.radians(centre[0]))

    def ll94(x, z):
        e, n = x * math.cos(b) - z * math.sin(b), -x * math.sin(b) - z * math.cos(b)
        return centre[0] + n / M_LAT, centre[1] + e / m_lon
    with rasterio.open(S2_SCENE) as r:
        rgb = r.read().astype(float)
        T = r.transform
    rb = rgb[0] - rgb[2]
    xs = np.arange(-330, 273, 5.0)
    his = np.array([np.median(P[np.abs(P[:, 0] - x) < 3, 2]) if (np.abs(P[:, 0] - x) < 3).any() else np.nan for x in xs])
    s2 = np.full(xs.size, np.nan)
    for i, x in enumerate(xs):
        zs = np.arange(-150, 60, 0.5)
        la, lo = ll94(np.full_like(zs, x), zs)
        lo20, la20 = g20.transform(lo, la)
        ux, uy = utm.transform(lo20, la20)
        v = _bilinear(rb, (np.array(ux) - T.c) / T.a - 0.5, (np.array(uy) - T.f) / T.e - 0.5)
        on = np.nonzero(v > 80)[0]
        if on.size:
            k = np.nonzero((v < 60) & (np.arange(zs.size) > on[0]))[0]
            s2[i] = zs[k[0]] if k.size else np.nan
    ok = np.isfinite(his)
    inside = ~ok & (xs > -229)
    his[inside] = np.interp(xs[inside], xs[ok], his[ok])
    m = np.isfinite(his)
    his[m] = median_filter(his[m], 5, mode="nearest")
    gap = s2 - his
    valid = np.isfinite(gap) & (gap > 0) & (gap < 35)
    half = float(np.median(gap[valid])) / 2
    off = np.interp(xs, xs[valid], gap[valid] / 2)
    off = np.where(xs < -100, half, np.clip(median_filter(off, 9, mode="nearest"), 3, 13))
    z = np.where(np.isfinite(his), his + off, np.nan)
    far = (xs < -229) & np.isfinite(s2) & (s2 > -70) & (s2 < -20)
    z = np.where(xs < -229, np.where(far, s2 - half, np.nan), z)
    k = np.isfinite(z)
    z = gaussian_filter1d(median_filter(np.interp(xs, xs[k], z[k]), 3, mode="nearest"), 1.0, mode="nearest")
    la, lo = ll94(xs, z)
    print(f"his edge traced on {len(px)} rows; Sentinel-2 clean at {int(valid.sum())} of {int(m.sum())} stations; median half-gap {half:.1f} m")
    print("SHORE_2026 = (" + ", ".join(f"({a:.6f}, {o:.6f})" for a, o in zip(la, lo)) + ")")


def _owner_cells(out, towers, owner, lab, ids, X, Z, sx, sz):
    """The tower cells (above 0.5 m) of the stack whose 6 m component is nearest slab (sx, sz)."""
    best, bd = None, 1e9
    for k in ids:
        m = lab == k
        dd = float(np.min(np.hypot(X[m] - sx, Z[m] - sz)))
        if dd < bd:
            best, bd = k, dd
    return towers & (owner == best) & (out > 0.5), best


def silhouette_clip(out, cells, X, Z, cam, ph, floor=STACK_FROM_M, step=0.25):
    """Each column of `cells` lowered to just under the first height (from `floor` up) at which, through his camera,
    it stands outside his traced outline `ph` shrunk by SIL_SHRINK_M. Rows his outline does not have (under his
    foot, in the surf) do not constrain. Returns (heights, metres taken off)."""
    jj, ii = np.nonzero(cells & (out > floor))
    if jj.size == 0:
        return out, np.zeros_like(out)
    x, z, h = X[jj, ii], Z[jj, ii], out[jj, ii]
    ys = np.arange(floor, float(h.max()) + step, step)
    P = np.stack(np.broadcast_arrays(x[:, None], ys[None, :], z[:, None]), -1)
    u, v, _ = cam.project(P)
    u2, _, _ = cam.project(P + SIL_SHRINK_M * cam.right_h)
    mpx = np.abs(u2 - u)
    L = np.array([np.nan if a is None else a for a in ph["left"]])
    R = np.array([np.nan if a is None else a for a in ph["right"]])
    row = np.round(v).astype(int) - ph["v0"]
    rc = np.clip(row, 0, len(L) - 1)
    known = (row >= 0) & (row < len(L)) & np.isfinite(L[rc]) & np.isfinite(R[rc])
    above = row < 0
    outside = (above | (known & ((u < L[rc] + mpx) | (u > R[rc] - mpx)))) & (ys[None, :] <= h[:, None])
    first = np.where(outside.any(1), np.argmax(outside, 1), -1)
    newh = np.where(first >= 0, np.maximum(floor, ys[np.maximum(first, 0)] - step), h)
    res = out.copy()
    res[jj, ii] = np.minimum(h, newh)
    return res, out - res


def _runs(mask):
    """The True cells of a 2D mask as [row, first column, last column] runs (what make_face.py reads to see the heights as the
    carve's floor made them)."""
    out = []
    for r in range(mask.shape[0]):
        c = np.nonzero(mask[r])[0]
        if c.size:
            br = np.nonzero(np.diff(c) > 1)[0]
            for a, b in zip(np.r_[0, br + 1], np.r_[br, c.size - 1]):
                out.append([int(r), int(c[a]), int(c[b])])
    return out


def cliff_carve(out, X, Z, cam, cell, log=print):
    """The mainland's wall made room for the face at the promontory (CLIFF_* above). Returns (heights, numbers)."""
    import cv2
    from scipy.ndimage import label as ndimage_label
    lab, _ = ndimage_label(out > 6.0)
    ids = np.unique(lab[0][out[0] > 6.0])
    main = cv2.dilate(np.isin(lab, ids[ids > 0]).astype(np.uint8), _disc(3.0 / cell)).astype(bool) & (out > 3.0)
    res = out.copy()
    nums = {}
    # the promontory: through his camera, every column of the mainland near it lowered to just under the first height
    # (from 5.5 m up) at which it stands left of his traced edge, CLIFF_SHRINK_M inside it; rows outside the traced
    # span (over the cap, under the foot) do not constrain
    ev = np.array([p[0] for p in CLIFF_EDGE_PX], float)
    eu = np.array([p[1] for p in CLIFF_EDGE_PX], float)
    rng = np.hypot(X - cam.eye[0], Z - cam.eye[2])
    cand = main & (rng > 180) & (rng < 340) & (res > 5.5)
    jj, ii = np.nonzero(cand)
    x, z, h = X[jj, ii], Z[jj, ii], res[jj, ii]
    u_top, _, _ = cam.project(np.stack([x, h, z], 1))
    u_low, _, _ = cam.project(np.stack([x, np.full_like(h, 5.5), z], 1))
    pre = np.minimum(u_top, u_low) < eu.max() + 80
    jj, ii, x, z, h = jj[pre], ii[pre], x[pre], z[pre], h[pre]
    step = 0.25
    ys = np.arange(5.5, float(h.max()) + step, step) if h.size else np.zeros(0)
    taken_p = np.zeros(0)
    if h.size:
        Pp = np.stack(np.broadcast_arrays(x[:, None], ys[None, :], z[:, None]), -1)
        u, v, _ = cam.project(Pp)
        u2, _, _ = cam.project(Pp + CLIFF_SHRINK_M * cam.right_h)
        mpx = np.abs(u2 - u)
        known = (v >= ev[0]) & (v <= ev[-1])
        edge = np.interp(v, ev, eu)
        outside = known & (u < edge + mpx) & (ys[None, :] <= h[:, None])
        first = np.where(outside.any(1), np.argmax(outside, 1), -1)
        newh = np.where(first >= 0, np.maximum(5.5, ys[np.maximum(first, 0)] - step), h)
        newh = np.minimum(h, newh)
        res[jj, ii] = newh
        taken_p = h - newh
    # Cells taken all the way to the 5.5 m floor stood as a flat-topped bench over the beach. They come on down to the
    # beach (the ground of the nearest uncarved low cell) with a talus foot: from TALUS_H over the beach at the wall's base a slope of
    # TALUS_DEG down to it (the wall comes down to the talus; the face sheet stands on the beach in front, as along the rest of the cliff). Nothing else changes.
    # (round five, foot) The floor's cells were not all of the bench: the columns the carve stopped over the floor (stubs
    # of 6 to 8 m, the east end's block among them) and the survey's own foot cells round it (its slope under 5.5 m, one
    # or two cells wide: the bench's rim, which stood as 3 m cones and a dome once the floor came down) come down to the
    # same talus foot. Their heights before are kept (`kept`: row, column, and the height as heights.bin's code; the floor's
    # own code is `floor_q`: the carve is the last change before the write, so its range is the file's) beside the floor's
    # runs, so make_face.py has the heights as the carve left them, to the bit: it finds the walls on them (the 25 m
    # contour beside these cells moves every station after it along the line) and designs the face over the floor on them.
    from scipy.ndimage import binary_opening, distance_transform_edt
    floored = (res <= 5.5 + 1e-6) & (out > 5.5 + 0.05)
    if floored.any():
        stub = (out - res > 0.05) & ~floored
        lowered = floored | stub
        near = (distance_transform_edt(~lowered) * cell <= BENCH_RIM_M) & ~lowered
        # (and the fins over the floor the carve missed: a cell wide, gone from the wall's mass under a 3-cell opening)
        high = (res > 5.5 + 0.05) & ~lowered
        fin = high & ~binary_opening(high, structure=np.ones((3, 3), bool))
        rim = near & ((out <= 5.5 + 0.05) | fin)
        zone = lowered | rim
        lowg = (~zone) & (res < 3.0)
        _, (gj, gi) = distance_transform_edt(~lowg, return_indices=True)
        ground = res[gj, gi]
        wall = (~zone) & (res > 5.5 + 0.05)
        dwall = distance_transform_edt(~wall) * cell
        # (the talus comes down to the beach over BENCH_END_M at its ends, where the beach meets the wall beside it:
        # not a sand step there)
        beside = lowg & (dwall <= 2.0)
        end = _smoothstep(0.0, BENCH_END_M, distance_transform_edt(~beside) * cell)
        foot = ground + np.maximum(0.0, TALUS_H * end - math.tan(math.radians(TALUS_DEG)) * dwall)
        before = res
        res = np.where(zone, np.minimum(res, foot), res)
        moved = (stub | rim) & (res < before)
        kj, ki = np.nonzero(moved)
        nums["bench"] = {"cells": int(floored.sum()), "m2": round(float(floored.sum()) * cell * cell), "talus_deg": TALUS_DEG,
                         "floor_m": 5.5, "runs": _runs(floored),
                         "stub_cells": int((stub & moved).sum()), "rim_cells": int((rim & moved).sum()),
                         "floor_q": int(np.round((5.5 - res.min()) / (res.max() - res.min()) * 65535)),
                         "kept": [[int(r), int(c), int(v)] for r, c, v in
                                  zip(kj, ki, np.round((before[kj, ki] - res.min()) / (res.max() - res.min()) * 65535))]}
        log(f"  the carve's floor cells brought down to the beach: {nums['bench']}")
    nums["promontory"] = {"edge_px": [list(p) for p in CLIFF_EDGE_PX], "shrink_m": CLIFF_SHRINK_M,
                          "m2": round(float((taken_p > 0.05).sum()) * cell * cell), "max_lowered_m": round(float(taken_p.max()), 2) if taken_p.size else 0}
    log(f"  the cliff made room for the face at the promontory: {nums['promontory']['m2']} m2 lowered (up to {nums['promontory']['max_lowered_m']} m)")
    return res, nums


def _seed_of(key):
    s = 101
    for ch in key:
        s = (s * 31 + ord(ch)) & 0xFFFF
    return s


def rubble_cores(out, X, Z, size, cam, blocks, level, cell, log=print):
    """Cores for rubble.ts's F, S2, S3 and S5: its cast and its pieces (centre, half-sizes, turn) replayed, and under each
    piece a core in the ellipse of 0.6 of its half-sizes (whichever way it is turned; inside every corner cut rubble.ts makes) up to half its height, only where it stands at
    least 0.6 m behind the point his ray meets (so the cast that places the block does not move)."""
    res = out.copy()
    notes = {}
    for bid in ("F", "S2", "S3", "S5"):
        b = blocks.get(bid)
        if b is None:
            continue
        u0, v0, u1, v1 = b["box"]
        hit = cast_ray(out, size, cam, (u0 + u1) / 2, v1, level)
        if hit is None or abs(hit[0]) > size[0] / 2 - 1 or abs(hit[2]) > size[1] / 2 - 1:
            continue
        dx_, dz_ = hit[0] - cam.eye[0], hit[2] - cam.eye[2]
        ln = math.hypot(dx_, dz_)
        ax = np.array([-dz_ / ln, dx_ / ln])
        if ax[0] * cam.right[0] + ax[1] * cam.right[2] < 0:
            ax = -ax
        az = np.array([ax[1], -ax[0]])
        if dx_ * az[0] + dz_ * az[1] < 0:
            az = -az
        seed = _seed_of(bid) * 7 + 3

        def r(k):
            return math.fmod(math.fmod(math.sin(seed * 12.9898 + k * 78.233) * 43758.5453, 1.0) + 1.0, 1.0)
        ground = min(hit[1], level) - 0.6
        hw = b["w"] / 2

        def height(t):
            return max(0.4, (t - ground) / 2)
        yaw0 = (r(1) - 0.5) * 0.5
        pieces = []                     # (dx, dz, hw, hh, hd, yaw), as rubble.ts's mk(): centre back by hd + dz
        if b["shape"] == "long low reef with a knob":
            for k in range(7):
                f = (k + 0.5) / 7
                pieces.append((-hw + 2 * hw * f - 1.2, (r(70 + k) - 0.5) * 2.4, hw / 3.6 + 0.5 * r(50 + k), height(0.7 + 0.8 * r(55 + k)), 1.3 + 1.4 * r(60 + k), (r(75 + k) - 0.5) * 0.9))
            pieces.append((hw - 2.6, 0.3, 2.1, height(b["h"]), 1.9, yaw0))
        elif b["shape"] == "low reef":
            pieces.append((0.0, 0.0, hw, height(b["h"]), 1.5, yaw0))
        elif b["shape"] == "boulders":
            pieces.append((-hw * 0.45, 0.0, hw * 0.45, height(b["h"]), hw * 0.45, yaw0))
            pieces.append((hw * 0.5, 0.4, hw * 0.35, height(b["h"]) * 0.75, hw * 0.4, yaw0))
        else:
            pieces.append((0.0, 0.0, hw, height(b["h"]), hw * (0.6 if "slab" in b["shape"] else 0.75), yaw0))
        win = (np.abs(X - hit[0]) < hw + 8) & (np.abs(Z - hit[2]) < hw + 8)
        jj, ii = np.nonzero(win)
        px, pz = X[jj, ii], Z[jj, ii]
        behind = (px - hit[0]) * az[0] + (pz - hit[2]) * az[1]
        core_h = np.full(jj.size, -np.inf)
        for (dx, dz, phw, phh, phd, yaw) in pieces:
            c = np.array([hit[0], hit[2]]) + ax * dx + az * (phd + dz)
            inside = np.ones(jj.size, bool)
            for sgn in (1, -1):
                ca, sa = math.cos(sgn * yaw), math.sin(sgn * yaw)
                a1 = ax * ca + az * sa
                a2 = -ax * sa + az * ca
                la = (px - c[0]) * a1[0] + (pz - c[1]) * a1[1]
                lb = (px - c[0]) * a2[0] + (pz - c[1]) * a2[1]
                inside &= (la / (0.6 * phw)) ** 2 + (lb / (0.6 * phd)) ** 2 <= 1.0
            core_h = np.where(inside & (behind >= 0.6), np.maximum(core_h, ground + phh), core_h)
        on = np.isfinite(core_h)
        res[jj[on], ii[on]] = np.maximum(res[jj[on], ii[on]], core_h[on])
        notes[bid] = {"hit": [round(float(v), 2) for v in hit], "m2": round(float(on.sum()) * cell * cell),
                      "top_m": round(float(core_h[on].max()), 2) if on.any() else None, "pieces": len(pieces)}
        log(f"  {bid} into the heightfield: {notes[bid]}")
    return res, notes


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

    # 5b. the beach and the bar of his day (17 March 2026), not the 2008-09 survey's: below the still line traced from
    # his cover and Sentinel-2 the ground is held under a beach face and a surf zone; nothing is raised. The towers,
    # their ledges, the 2005 rubble and rough ground (reef: the inpainted bed's roughness) are left as they are.
    protect = cv2.dilate(towers.astype(np.uint8), _disc(1.0 / cell)).astype(np.float64)
    protect = np.maximum(protect, (near_foot & (d_out <= ledge_w + 0.5)).astype(np.float64))
    if rubble is not None:
        protect = np.maximum(protect, keep)
    # (rough ground the survey had under water is reef and stays; what it had standing above the level out there is the
    # 2008-09 bars' sand, which his day does not have, and goes; his rocks there come back as cores in 7b)
    # the survey's bars (dry ground seaward of his still line) and their flanks within 8 m are not reef, whatever their
    # roughness: fading from 6 to 10 m off a bar, so that the reef's hold does not end on a line (it did, in a step up to
    # 16 cm high across the beach face where the 8 m disc ended)
    shore_s, shore_wx = shore_distance(X, Z, centre, up, cell)
    bar = ((out > LEVEL_2026) & (shore_s > 2)).astype(np.uint8)
    d_bar = cv2.distanceTransform(1 - bar, cv2.DIST_L2, cv2.DIST_MASK_PRECISE) * cell if bar.any() else np.full(out.shape, 1e9)
    rough_bed = _gauss(np.abs(bed - _gauss(bed, 4 / cell)), 4 / cell)
    protect = np.maximum(protect, _smoothstep(0.06, 0.16, rough_bed) * _smoothstep(6.0, 10.0, d_bar))
    pre_shore = out.copy()
    out, shore_cut = shore_reshape(out, shore_s, shore_wx, protect)
    out = np.where(near_foot, np.maximum(out, ledge), out)      # the ledges' outer edges fall to the new bed
    shore_cut = pre_shore - out
    moved = shore_cut > 0.05
    shore_stats = {"lowered_m2": round(float(moved.sum()) * cell * cell), "max_lowered_m": round(float(shore_cut.max()), 2),
                   "was_dry_now_wet_m2": round(float(((pre_shore > LEVEL_2026) & (out <= LEVEL_2026)).sum()) * cell * cell)}
    log(f"  the shore of 17 March 2026: {shore_stats['lowered_m2']} m2 lowered (up to {shore_stats['max_lowered_m']} m); "
        f"{shore_stats['was_dry_now_wet_m2']} m2 of the survey's dry sand now under the still level")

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

    # 6b. the rock behind C's right foot (the survey's annex, 15.7 m in 2008-09): his cover has surf there, in front of
    # C's lower right, so it is taken under the still level (a shoal the surf breaks over) before the stacks are surveyed
    cam = photo_cam(centre, up)
    photo = json.loads(PHOTO_JSON.read_text())
    fix = {}
    ax_, az_ = to_slab(-38.66076, 143.09590, centre, up)
    if abs(ax_) < W_m / 2 and abs(az_) < D_m / 2:
        annex, k_annex = _owner_cells(out, towers, owner, lab, ids, X, Z, ax_, az_)
        fix["annex_behind_C"] = {"was_top_m": round(float(out[annex].max()), 2), "m2": round(float(annex.sum()) * cell * cell), "now_m": -0.3}
        out = np.where(annex, np.minimum(out, -0.3), out)
        log(f"  the annex behind C: {fix['annex_behind_C']['m2']} m2, top {fix['annex_behind_C']['was_top_m']} m, taken under to -0.3 m")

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

    # 7b. the stacks' builders' fixes (stacks.ts fits each mesh to his outline and keeps 0.5 m outside the core, so a
    # core outside his outline pushes the mesh off it)
    by_key = {st["key"]: st for st in survey["stacks"]}
    letters = {p["key"]: (letter, p) for letter, p in photo["stacks"].items()}
    # the sliver by A (8.9 m in the survey, his 1.9 m; stacks.ts hugs it as a loose rock 0.35 m outside): ground over
    # 3 m within 45 m of A standing apart from A's own body
    a_key = next((k for k, (l, _) in letters.items() if l == "A"), None)
    if a_key in by_key:
        sa = by_key[a_key]
        n_s, lab_s = cv2.connectedComponents(((out > 3.0) & (np.hypot(X - sa["x"], Z - sa["z"]) < 45)).astype(np.uint8), connectivity=4)
        ja, ia = int(round((sa["z"] / D_m + 0.5) * (out.shape[0] - 1))), int(round((sa["x"] / W_m + 0.5) * (out.shape[1] - 1)))
        for k in range(1, n_s):
            sl = lab_s == k
            if lab_s[ja, ia] == k or sl.sum() * cell * cell > 250:
                continue
            sl = cv2.dilate(sl.astype(np.uint8), _disc(1.5 / cell)).astype(bool) & (out > 1.0) & (np.hypot(X - sa["x"], Z - sa["z"]) > 8)
            cap = 1.9 + LEVEL_2026 - 0.35
            fix["sliver_by_A"] = {"x": round(float(X[sl].mean()), 1), "z": round(float(Z[sl].mean()), 1), "was_m": round(float(out[sl].max()), 2),
                                  "m2": round(float(sl.sum()) * cell * cell), "core_m": round(cap, 2)}
            out = np.where(sl, np.minimum(out, cap), out)
            log(f"  the sliver by A: {fix['sliver_by_A']}")
    for key, (letter, ph) in letters.items():
        st = by_key.get(key)
        if st is None:
            continue
        cells, k = _owner_cells(out, towers, owner, lab, ids, X, Z, st["x"], st["z"])
        cells &= out > STACK_FROM_M
        before = out.copy()
        if letter == "A":
            # A's sculpted tier at 3 to 5 m reaching 10 m out (a plinth): nothing over 2 m farther than 3 m from its plan at 8 m
            plan8 = cells & (out >= 8.0)
            near8 = cv2.dilate(plan8.astype(np.uint8), _disc(3.0 / cell)).astype(bool)
            out = np.where(cells & ~near8, np.minimum(out, STACK_FROM_M), out)
        out, _ = silhouette_clip(out, cells, X, Z, cam, ph)
        taken = before - out
        hit = taken > 0.05
        if letter == "B":
            # B's sea cave at its right foot (stacks.ts: photo u 1295, 5.5 m either side, 6.2 m high, up to 6 m in): the core
            # carved out under it, so the mesh's cave can go its full depth and the water runs in
            jj, ii = np.nonzero(cells & (out > 1.0))
            P = np.stack([X[jj, ii], np.full(jj.size, 3.0), Z[jj, ii]], -1)
            u, _, dep = cam.project(P)
            u2, _, _ = cam.project(P + cam.right_h)
            lat_m = (u - 1295.0) / np.abs(u2 - u)
            band = np.abs(lat_m) < 5.5
            cave = np.zeros(out.shape, bool)
            if band.any():
                bins = np.round(lat_m / 0.5).astype(int)
                face = {bb: dep[band & (bins == bb)].min() for bb in np.unique(bins[band])}
                into = np.array([dep[q] - face[bins[q]] if band[q] else 1e9 for q in range(jj.size)])
                allow = 6.0 * np.clip(1 - (lat_m / 5.5) ** 2, 0, 1) ** 0.6 - 0.5
                sel = band & (into < allow)
                cave[jj[sel], ii[sel]] = True
            fix["B_cave"] = {"m2": round(float(cave.sum()) * cell * cell), "core_was_up_to_m": round(float(out[cave].max()), 1) if cave.any() else None}
            out = np.where(cave, np.minimum(out, -0.3), out)
            log(f"  B's cave: the core carved under it, {fix['B_cave']['m2']} m2 (the core stood up to {fix['B_cave']['core_was_up_to_m']} m there)")
        fix[f"{letter}_core"] = {"m2_drawn_in": round(float(hit.sum()) * cell * cell), "max_lowered_m": round(float(taken.max()), 2),
                                 "heights_m": [round(float(out[hit].min()), 1), round(float(before[hit].max()), 1)] if hit.any() else None}
        log(f"  {letter}'s core inside his outline (shrunk {SIL_SHRINK_M} m): {fix[f'{letter}_core']}")
    # three rocks lowered to his heights (stacks.ts hugs a low rock 0.35 to 0.45 m outside the core): the lobe at B's
    # foot (his S4 ledge, 2.9 m over the water), kept as B's annex; the sliver by A (his 1.9 m)
    lk = "-38.66220,143.09735"
    if lk in by_key:
        lobe, _ = _owner_cells(out, towers, owner, lab, ids, X, Z, by_key[lk]["x"], by_key[lk]["z"])
        cap = 2.9 + LEVEL_2026 - 0.45
        fix["B_lobe"] = {"was_m": round(float(out[lobe].max()), 2), "core_m": round(cap, 2), "mesh_top_m": 2.9 + LEVEL_2026}
        out = np.where(lobe, np.minimum(out, cap), out)
        by_key[lk]["core_top_m"] = round(cap, 2)
        log(f"  B's lobe: {fix['B_lobe']}")
    # 7c. Single cells left standing in the sea: the cores' trim leaves a few 0.5 m cells 1 to 2 m above every one of
    # their eight neighbours at B's seaward foot, which the ground drew as pale sand cones (round three, October 8).
    # Each is set to its highest neighbour. Before the rubble's cores, which are meant to be small.
    nb = np.full_like(out, -np.inf)
    for dz in (-1, 0, 1):
        for dx in (-1, 0, 1):
            if dz or dx:
                nb = np.maximum(nb, np.roll(np.roll(out, dz, 0), dx, 1))
    lone = (out - nb > 0.8) & (out < 4.0)
    lone[0, :] = lone[-1, :] = lone[:, 0] = lone[:, -1] = False
    fix["lone_cells"] = {"n": int(lone.sum()), "max_drop_m": round(float((out - nb)[lone].max()), 2) if lone.any() else 0}
    out = np.where(lone, nb, out)
    log(f"  lone cells in the sea set to their highest neighbour: {fix['lone_cells']}")
    # F (the flat reef), S2, S3 (by D) and S5 (between A and B) into the heightfield, so the water sees them: under each
    # block that rubble.ts builds (the same cast from his pixel, the same pieces), a core inside it, standing back from
    # where his ray meets the water so the cast is unchanged
    out, fix["rubble_cores"] = rubble_cores(out, X, Z, (W_m, D_m), cam, photo["blocks"], LEVEL_2026, cell, log)

    # 7d. the mainland's wall made room for the cliff's face at the promontory (cliff/make_face.py)
    if name in ("lookout", "october"):
        out, fix["cliff"] = cliff_carve(out, X, Z, cam, cell, log)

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
        "shore_2026": shore_stats,
        "stack_fixes": fix,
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
        "The beach and the bar are his day's (17 March 2026), not the 2008-09 survey's: sand moves. The still line at the "
        f"record's tide ({LEVEL_2026} m) is reconstructed from his photograph and Sentinel-2: the edge of his swash (wet sand "
        "against the white wash) traced in the cover and cast through his solved camera onto the level, and the sand's edge "
        "in the clear Sentinel-2 L2A scene nearest his day (10 March 2026, 10 m; a lower tide, -0.32 m, and smaller waves); "
        "the still line lies halfway between the two where both are clean (11 m seaward of his edge, the median), his edge "
        "plus that where Sentinel-2 is not, Sentinel-2 less it past his frame's end. Seaward of it the ground is held under a "
        f"beach face of 1 in {1 / SHORE_FACE:.1f} and a surf zone A ((s + 1)^(2/3) - 1) deep (A {SHORE_DEAN_A}, s metres out; "
        f"0.9 m at 25 m), never deeper than {SHORE_KEEP_M} m (deeper ground is the survey's), out to {SHORE_REACH_M[0]:.0f} m, wherever the survey stands higher: the survey's sand "
        "spit to the near rock D and on to the flat reef F, its tongues toward B's lobe and round E, and its wider beach go "
        f"under the surf (D stands in about 1 m of white water). Within {SHORE_UP_M[1]:.0f} to {SHORE_UP_M[0]:.0f} m landward "
        "the beach face is held under the same slope. Nothing is raised; the towers, their ledges, E and rough ground (reef) "
        f"(except the bars' own flanks) are left as they were. {shore_stats['lowered_m2']} m2 lowered, up to {shore_stats['max_lowered_m']} m. Reconstructed, "
        "not measured.",
        "The bake's cores are held inside his outline (stacks.ts fits each mesh to it and keeps outside the core): every "
        f"column of A to D above {STACK_FROM_M:.0f} m is lowered to just under the height at which, through his solved camera "
        f"with his distortion, it would stand outside his traced outline shrunk {SIL_SHRINK_M} m; A's sculpted tier (3 to 5 m, "
        "10 m out: a plinth) is taken down to 2 m beyond 3 m from A's plan at 8 m; B's core is carved out under its sea "
        "cave (photo u 1295, 11 m wide, up to 5.5 m in). The survey's rock behind C's right foot (15.7 m in 2008-09) is "
        "taken under the still level (his cover has surf there); B's seaward lobe is lowered to his ledge (2.9 m over the "
        "water with the mesh's skin) and the sliver by A to his 1.9 m. The flat reef F and the small rocks S2, S3 (by D) and "
        "S5 (between A and B), under 1 m in the survey, stand in the heightfield as cores under rubble.ts's blocks (placed "
        "by its cast from his pixels) so the water breaks on them. Modelled.",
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
        np.save(Path(preview_dir) / f"{name}-shore-cut.npy", shore_cut.astype(np.float32))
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


PUBLIC_CUTS = tuple(k for k in CUTS if k != "october")
# where the October cut lies in the grown one (its x, z = this cut's x + OCTOBER_AT[0], z + OCTOBER_AT[1]), and the band
# (m) beyond its edges over which the grown bake is brought onto its ground
OCTOBER_AT = (37.5, -45.0)
SEAM_M = 30.0


def compose_lookout(name="lookout", out_dir=None, preview_dir=None, log=print):
    """The lookout cut grown inland and past his lookout (November 6) with the October cut's ground kept as it was.

    The bake's walls are not local: sculpt_cliffs widens its band through every slope joined to a steep one, so on the
    grown slab it set the mainland's wall up to a few metres from where the October bake set it (up to 26 m of height
    on a vertical wall) and redrew the skirt of the stack by the lookout, whose run had been clipped by the old edge.
    The cliff's face, the kit's runs and the stacks' meshes are fitted to the October walls, so inside the October
    rectangle the ground is the October bake's, sample for sample (the centres differ by exactly OCTOBER_AT, on the
    0.5 m grid), and its stacks.json is the October one moved by OCTOBER_AT. Beyond it the grown bake's own ground,
    brought onto the October ground at its edge: the October bake's difference from it (nothing on most of the edges;
    up to 23 m where the cove's wall west of his lookout crosses the far edge) is eased out over SEAM_M beyond them."""
    import tempfile
    with tempfile.TemporaryDirectory() as t:
        oct_dir, grown_dir = Path(t) / "october", Path(t) / "grown"
        bake_cut("october", oct_dir, None, log=lambda *_: None)
        bake_cut(name, grown_dir, preview_dir, log)

        def load(d):
            m = json.loads((d / "heights.json").read_text())
            q = np.frombuffer((d / "heights.bin").read_bytes(), "<u2").reshape(m["height"], m["width"]).astype(np.float64)
            return m["min_m"] + q / 65535 * (m["max_m"] - m["min_m"]), m
        o, mo = load(oct_dir)
        g, mg = load(grown_dir)
        cut, oc = CUTS[name], CUTS["october"]
        cell = cut["cell"]
        i0 = int(round((cut["size"][0] / 2 - OCTOBER_AT[0] - oc["size"][0] / 2) / cell))
        j0 = int(round((cut["size"][1] / 2 - OCTOBER_AT[1] - oc["size"][1] / 2) / cell))
        oh, ow = o.shape
        if i0 < 0 or j0 < 0 or j0 + oh > g.shape[0] or i0 + ow > g.shape[1]:
            raise IslandError(f"{name}: the October cut does not lie inside it")
        if i0 > 0 or j0 + oh < g.shape[0]:
            raise IslandError(f"{name}: compose_lookout grows the far edge and the +x end only")
        # the October bake's difference from the grown one, known inside the October rectangle and nothing past the
        # band, harmonic between (so a wall that crosses an edge obliquely is moved over smoothly, not column by column)
        import cv2
        diff = np.zeros_like(g)
        diff[j0:j0 + oh, i0:i0 + ow] = o - g[j0:j0 + oh, i0:i0 + ow]
        inside = np.zeros(g.shape, np.uint8)
        inside[j0:j0 + oh, i0:i0 + ow] = 1
        far_from = cv2.distanceTransform(1 - inside, cv2.DIST_L2, 5) * cell
        out = g + harmonic_fill(diff, (far_from > 0) & (far_from < SEAM_M))
        out[j0:j0 + oh, i0:i0 + ow] = o
        seam = {"far_edge_step_m": round(float(np.abs(o[0] - g[j0, i0:i0 + ow]).max()), 2),
                "end_step_m": round(float(np.abs(o[:, -1] - g[j0:j0 + oh, i0 + ow - 1]).max()), 2),
                "october_cells_differing_in_the_grown_bake": int((np.abs(g[j0:j0 + oh, i0:i0 + ow] - o) > 0.05).sum())}
        log(f"  the October ground kept inside (cols {i0}..{i0 + ow - 1}, rows {j0}..{j0 + oh - 1}); {seam}")

        lo, hi = float(out.min()), float(out.max())
        q = np.round((out - lo) / (hi - lo) * 65535).astype("<u2")
        dest = Path(out_dir) if out_dir else OUT / name
        dest.mkdir(parents=True, exist_ok=True)
        (dest / "heights.bin").write_bytes(q.tobytes())
        meta = dict(mg)
        meta["min_m"], meta["max_m"] = round(lo, 3), round(hi, 3)
        meta["bin_sha256"] = hashlib.sha256(q.tobytes()).hexdigest()
        meta["stand_ins"] = list(mg["stand_ins"]) + [
            "November 6: the cut grown 90 m inland and 75 m past his lookout (the October cut was 850 x 400 m about "
            "-38.662818, 143.09934). Inside the October rectangle the ground is the October bake's, sample for sample; "
            "beyond it the same bake on the grown slab, brought onto it at the edge (pipeline/island_australia.py "
            "compose_lookout)."]
        meta["numbers"] = dict(mg["numbers"], october=dict(at_m=list(OCTOBER_AT), **seam))
        (dest / "heights.json").write_text(json.dumps(meta, indent=2) + "\n")
        survey = json.loads((oct_dir / "stacks.json").read_text())
        for st in survey["stacks"]:
            st["x"], st["z"] = round(st["x"] - OCTOBER_AT[0], 2), round(st["z"] - OCTOBER_AT[1], 2)   # (outlines are radii)
        (dest / "stacks.json").write_text(json.dumps(survey, separators=(",", ":")) + "\n")
        log(f"{name}: written to {dest}")


def main(argv=None):
    p = argparse.ArgumentParser(description=__doc__.split("\n\n")[0])
    p.add_argument("--cut", choices=(*PUBLIC_CUTS, "all"), default="all")
    p.add_argument("--out", help="write into this folder instead of site/src/islands/australia/<cut>/ (one cut only)")
    p.add_argument("--preview", help="a folder for <cut>.png and the intermediate rasters")
    p.add_argument("--trace-shore", action="store_true", help="print SHORE_2026 again from the cover and the Sentinel-2 scene")
    args = p.parse_args(argv)
    if args.trace_shore:
        trace_shore()
        return 0
    names = list(PUBLIC_CUTS) if args.cut == "all" else [args.cut]
    if args.out and len(names) > 1:
        print("island_australia: --out takes one --cut", file=sys.stderr)
        return 2
    try:
        for n in names:
            (compose_lookout if n == "lookout" else bake_cut)(n, args.out, args.preview)
    except IslandError as e:
        print(f"island_australia: {e}", file=sys.stderr)
        return 1
    return 0


if __name__ == "__main__":
    sys.exit(main())
