"""Heightfields for the landing page's islands (the shared island engine, site/src/islands/).

    python -m pipeline.island_heights fetch-ga --name ID --bbox W,S,E,N [--refresh]
        network: a crop of Geoscience Australia's 5 m LiDAR DEM (WCS, CC BY 4.0), kept as
        terrain_cache/islands/<ID>/dem.tif with a manifest (URL, hash, licence, fetch time)
    python -m pipeline.island_heights bake --name ID --dem PATH --centre LAT,LON --size W,D
            --up-bearing DEG [--cell M] [--sea synth|keep] [--offshore FROM,SLOPE] [--sculpt cliffs] [--valid MIN,MAX] [--vertical K]
            [--stack-cores IN,DROP]
            [--out DIR] [--preview PNG]
        offline: cuts a rectangle of ground, W metres across and D metres deep, centred on LAT,LON and turned so
        that its far edge faces the compass bearing DEG, from a north-up lat/lon float GeoTIFF (the GA crop above,
        or any terrain_cache/<region>/dem.tif), and writes the engine's two files into DIR
        (default site/src/islands/<ID>/):

        heights.bin   width x height unsigned 16-bit little-endian samples, row-major. Row 0 is the slab's far
                      edge (-z, the side facing --up-bearing), column 0 its left edge (-x). Samples sit on the
                      slab's border and at even steps between: sample (i, j) is at
                      x = (i / (width - 1) - 0.5) * W,  z = (j / (height - 1) - 0.5) * D.
                      metres = min_m + value / 65535 * (max_m - min_m), above the stated sea level.
        heights.json  width, height, size_m [W, D], cell_m, min_m, max_m, sea_level_m, up_bearing_deg, centre,
                      encoding, the sources with their licences and notices, and `stand_ins`: everything in the
                      file that is not measured.

The GA 5 m DEM has no seabed: the sea is flat zero and offshore cells are noise. `--sea synth` (the default when
the DEM has cells at exactly zero) replaces them with a drawn seabed and says so in `stand_ins`: off the mainland
an equilibrium beach profile (Dean, depth = A d^(2/3) of the distance d to the shore), and round each stack a
steeper apron from a shallow rock platform, whichever is shallower. `--sea keep` leaves the DEM as it is (lakes,
land-only islands).

`--sculpt cliffs` is for coasts of sheer rock that a 5 m bare-earth grid has slumped into banks and cones. On the
baked grid (use `--cell 1`) every band of ground steeper than about 35 degrees becomes a wall: the ground above
the wall is carried flat to its edge at the height measured there, the ground below likewise, and between them
the wall stands at about 81 degrees on the line where the slumped slope was half-way up, under a short bevelled
cap. The line wanders a metre or two (buttresses, re-entrants). A stack keeps its measured top as a flat crown
and stands in the drawn sea, its slumped skirt gone; its wall stands where the cone was a third of the way up
and is stepped in tiers (near-vertical risers and ledges a couple of metres wide, broad on one side of the stack
and gone on another). Nothing outside those bands moves. It is recorded in `stand_ins` (see `sculpt_cliffs`).
The sculpt needs OpenCV (`opencv-python-headless`, in requirements.txt).

`--stack-cores IN,DROP` (with `--sculpt cliffs`) is for an island that models its stacks as meshes of their own
standing round the heightfield's towers. Each stack is surveyed as sculpted (its centre, its top, its outline at a
few heights) into `stacks.json` beside `heights.json`, and then its tower is drawn in to a slimmer, lower core so
that a mesh on the surveyed outline has room to taper, lean and break: nothing below 2 m (the sea meets the same
rock; nothing below 6 m where a stack stands on the mainland's ground), IN metres in from its outline by 7 m up and half as much again by its top, and nowhere higher than DROP
metres under its top. Only ground on a stack above 2 m moves. It is recorded in `stand_ins` (see `stack_cores`).
"""

import argparse
import hashlib
import json
import math
import sys
import time
import urllib.parse
from datetime import datetime, timezone
from pathlib import Path

import numpy as np
from PIL import Image

from . import paths
from .terrain import _http

CACHE = paths.PIPELINE_DIR / "terrain_cache" / "islands"
SITE_ISLANDS = paths.REPO_ROOT / "site" / "src" / "islands"

GA = {
    "dataset": "Digital Elevation Model (DEM) of Australia derived from LiDAR, 5 metre grid (Geoscience Australia)",
    "endpoint": "https://services.ga.gov.au/gis/services/DEM_LiDAR_5m_2025/MapServer/WCSServer",
    "licence": "Creative Commons Attribution 4.0 International",
    "licence_url": "https://creativecommons.org/licenses/by/4.0/legalcode",
    "notice": "© Commonwealth of Australia (Geoscience Australia) 2025",
    "surface": "bare earth, heights in metres above the Australian Height Datum; the sea is coded zero",
}
# Dean's equilibrium profile, depth = A * d^(2/3); A for medium sand. The rock platform round a stack.
DEAN_A = 0.16
STACK_PLATFORM_M = 1.6
STACK_APRON = 0.22
# Beyond OFFSHORE[0] metres from the shore the drawn seabed also falls OFFSHORE[1] metres per metre (bake
# --offshore FROM,SLOPE), so the slab's sea edge is deep enough for its cut face to be a wall of water.
OFFSHORE = [0.0, 0.0]


def _beach_depth(d):
    return DEAN_A * np.power(d, 2 / 3) + OFFSHORE[1] * np.maximum(0.0, d - OFFSHORE[0])
MAINLAND_MIN_CELLS = 400
SPECK_TOP_M = 1.0  # offshore 'land' lower than this is wave-swept rock or noise: drawn as sea
# Smoothing of the source before it is resampled: gentle ground (survey striping, the stepped waterline) is
# blurred over SMOOTH_SIGMA cells; ground steeper than SMOOTH_KEEP_SLOPE keeps its own heights.
SMOOTH_SIGMA = 1.3
SMOOTH_KEEP_SLOPE = 0.55
SMOOTH_STEEP_SIGMA = 0.6


class IslandError(Exception):
    pass


def _now():
    return datetime.now(timezone.utc).strftime("%Y-%m-%dT%H:%M:%SZ")


def _pair(text, what):
    try:
        a = [float(v) for v in text.split(",")]
    except ValueError:
        a = []
    if len(a) not in (2, 4):
        raise IslandError(f"{what}: expected comma-separated numbers, got {text!r}")
    return a


# --- fetch ---------------------------------------------------------------------------------


def fetch_ga(name, bbox, refresh=False, log=print):
    w, s, e, n = bbox
    if not (w < e and s < n):
        raise IslandError("bbox is W,S,E,N in degrees")
    out = CACHE / name
    tif, manifest = out / "dem.tif", out / "manifest.json"
    if tif.exists() and manifest.exists() and not refresh:
        log(f"{name}: cached ({tif})")
        return tif
    lat = math.radians((s + n) / 2)
    cols = max(8, round((e - w) * 111320 * math.cos(lat) / 5))
    rows = max(8, round((n - s) * 110950 / 5))
    q = {
        "SERVICE": "WCS", "VERSION": "1.0.0", "REQUEST": "GetCoverage", "COVERAGE": "1", "CRS": "EPSG:4283",
        "BBOX": f"{w},{s},{e},{n}", "WIDTH": str(cols), "HEIGHT": str(rows), "FORMAT": "GeoTIFF",
    }
    url = GA["endpoint"] + "?" + urllib.parse.urlencode(q, safe=":,")
    body, _ = _http(url)
    if body[:2] not in (b"II", b"MM"):
        raise IslandError(f"the service did not return a GeoTIFF: {body[:200]!r}")
    out.mkdir(parents=True, exist_ok=True)
    tif.write_bytes(body)
    manifest.write_text(json.dumps({
        "island": name, "bbox_wsen": [w, s, e, n], "file": "dem.tif", "sha256": hashlib.sha256(body).hexdigest(),
        "bytes": len(body), "fetched": _now(), "url": url, "request_px": [cols, rows], **GA,
    }, indent=2) + "\n")
    log(f"{name}: {len(body)} bytes, {cols} x {rows} cells -> {tif}")
    return tif


# --- the DEM -------------------------------------------------------------------------------


def read_geotiff(path):
    """A north-up lat/lon float raster: (values[row, col], lon0, lat0, dlon, dlat), pixel centres."""
    with Image.open(path) as im:
        tags = im.tag_v2
        if 33550 not in tags or 33922 not in tags:
            raise IslandError(f"{path}: no GeoTIFF pixel scale and tiepoint")
        scale, tie = tags[33550], tags[33922]
        keys = tags.get(34735, ())
        geokeys = {keys[i]: keys[i + 3] for i in range(4, len(keys), 4)}
        if geokeys.get(1024, 2) != 2:
            raise IslandError(f"{path}: not a geographic (lat/lon) raster")
        with np.errstate(invalid="ignore"):
            a = np.asarray(im, dtype=np.float64)
    i, j, _, x, y, _ = tie[:6]
    dlon, dlat = float(scale[0]), float(scale[1])
    point = geokeys.get(1025) == 2
    lon0 = x - i * dlon + (0 if point else dlon / 2)
    lat0 = y + j * dlat - (0 if point else dlat / 2)
    return a, lon0, lat0, dlon, dlat


def _components(mask):
    """Label 4-connected regions of a boolean array: (labels, sizes); label 0 is outside the mask."""
    labels = np.zeros(mask.shape, dtype=np.int32)
    sizes = [0]
    H, W = mask.shape
    for r0, c0 in zip(*np.nonzero(mask)):
        if labels[r0, c0]:
            continue
        k = len(sizes)
        stack, n = [(r0, c0)], 0
        labels[r0, c0] = k
        while stack:
            r, c = stack.pop()
            n += 1
            for rr, cc in ((r - 1, c), (r + 1, c), (r, c - 1), (r, c + 1)):
                if 0 <= rr < H and 0 <= cc < W and mask[rr, cc] and not labels[rr, cc]:
                    labels[rr, cc] = k
                    stack.append((rr, cc))
        sizes.append(n)
    return labels, sizes


def _distance(to, dx, dy):
    """Metres from every cell to the nearest True cell of `to` (exact, by brute force over its edge cells)."""
    H, W = to.shape
    pad = np.pad(to, 1)
    edge = to & ~(pad[:-2, 1:-1] & pad[2:, 1:-1] & pad[1:-1, :-2] & pad[1:-1, 2:])
    er, ec = np.nonzero(edge)
    if not len(er):
        return np.full(to.shape, np.inf)
    out = np.full(to.shape, np.inf)
    cols = np.arange(W)[None, :] * dx
    for r in range(H):
        d2 = ((er[:, None] * dy - r * dy) ** 2) + (ec[:, None] * dx - cols) ** 2
        out[r] = np.sqrt(d2.min(axis=0))
    out[to] = 0
    return out


def synth_sea(h, dx, dy, valid=(-50.0, 9000.0), log=print, parts=None):
    """Replace the sea (cells at exactly zero, and noise) with a drawn seabed. Returns (heights, notes).
    `parts`, a dict, is filled with what the sculpt needs: the beach profile's depth everywhere (`dean`) and
    which cells are stacks (`stacks`)."""
    with np.errstate(invalid="ignore"):
        bad = ~np.isfinite(h) | (h < valid[0]) | (h > valid[1])
    land = ~bad & (h > 0)
    # offshore noise: the service fills unsurveyed sea with random values. A real stack stands in sea coded
    # exactly zero, so a small piece of 'land' that touches an invalid cell, or is a speck, is noise.
    labels, sizes = _components(land)
    sizes = np.array(sizes)
    pad = np.pad(bad, 1)
    near_bad = bad.copy()
    for dr in (0, 1, 2):
        for dc in (0, 1, 2):
            near_bad |= pad[dr:dr + bad.shape[0], dc:dc + bad.shape[1]]
    touching = np.zeros(len(sizes), dtype=bool)
    touching[np.unique(labels[near_bad])] = True
    tops_by = np.zeros(len(sizes))
    np.maximum.at(tops_by, labels.ravel(), np.where(land, h, 0).ravel())
    keep = (sizes >= 3) & (tops_by >= SPECK_TOP_M) & (~touching | (sizes >= MAINLAND_MIN_CELLS))
    keep[0] = False
    land = keep[labels]
    labels[~land] = 0
    if not land.any():
        raise IslandError("the DEM has no land")
    main = sizes >= MAINLAND_MIN_CELLS
    main[0] = False
    mainland = main[labels]
    if not mainland.any():
        mainland = labels == int(np.argmax(np.where(keep, sizes, 0)))
    stacks = land & ~mainland
    d_main = _distance(mainland, dx, dy)
    depth = _beach_depth(d_main)
    n_stacks = int(len({int(v) for v in np.unique(labels[stacks])}))
    if stacks.any():
        d_stack = _distance(stacks, dx, dy)
        depth = np.minimum(depth, STACK_PLATFORM_M + STACK_APRON * d_stack)
    out = np.where(land, np.where(bad, 0.0, h), -depth)
    if parts is not None:
        parts["dean"] = _beach_depth(d_main)
        parts["stacks"] = stacks
        parts["labels"] = labels
    tops = sorted((round(float(h[labels == k].max()), 1) for k in np.unique(labels[stacks])), reverse=True)
    log(f"sea: {int((~land).sum())} cells drawn, mainland {int(mainland.sum())} cells, {n_stacks} stacks, tops (m) {tops[:24]}")
    notes = [
        "The seabed is drawn, not measured: the source DEM codes the sea as zero. Off the mainland it is an "
        f"equilibrium beach profile (depth = {DEAN_A} d^(2/3) m at d metres from the shore); round each stack a "
        f"rock platform {STACK_PLATFORM_M} m down, deepening {STACK_APRON} m per metre.",
    ]
    if OFFSHORE[1]:
        notes[0] += (f" Beyond {OFFSHORE[0]:.0f} m from the shore it also falls {OFFSHORE[1]} m per metre, so the "
                     "slab's sea edge is deep enough for its cut face to be a wall of water.")
    return out, notes


def _blur(a, sigma):
    r = max(1, int(math.ceil(sigma * 3)))
    k = np.exp(-0.5 * (np.arange(-r, r + 1) / sigma) ** 2)
    k /= k.sum()
    p = np.pad(a, r, mode="edge")
    p = np.apply_along_axis(lambda v: np.convolve(v, k, mode="valid"), 0, p)
    return np.apply_along_axis(lambda v: np.convolve(v, k, mode="valid"), 1, p)


def smooth_gentle(h, dx, dy):
    """Blur gentle ground and leave cliffs: a blend by slope between the blurred and the original heights."""
    soft = _blur(h, SMOOTH_SIGMA)
    gy, gx = np.gradient(h, dy, dx)
    slope = _blur(np.hypot(gx, gy), 1.0)
    t = np.clip((slope - SMOOTH_KEEP_SLOPE * 0.5) / (SMOOTH_KEEP_SLOPE * 0.5), 0, 1)
    # steep ground: only the grid's own stair-steps are taken off
    return soft * (1 - t) + _blur(h, SMOOTH_STEEP_SIGMA) * t


def _cubic_weights(t):
    """Catmull-Rom weights for the four taps round a fractional position t in [0, 1)."""
    t2, t3 = t * t, t * t * t
    return (-0.5 * t3 + t2 - 0.5 * t, 1.5 * t3 - 2.5 * t2 + 1.0, -1.5 * t3 + 2 * t2 + 0.5 * t, 0.5 * t3 - 0.5 * t2)


def sample_cubic(a, col, row):
    """Catmull-Rom samples of a[row, col] at fractional positions, limited to the range of the four nearest
    cells (so a cliff does not ring)."""
    H, W = a.shape
    c0 = np.floor(col).astype(int)
    r0 = np.floor(row).astype(int)
    wc = _cubic_weights(col - c0)
    wr = _cubic_weights(row - r0)
    out = np.zeros(col.shape)
    for j in range(4):
        rr = np.clip(r0 + j - 1, 0, H - 1)
        for i in range(4):
            cc = np.clip(c0 + i - 1, 0, W - 1)
            out += wr[j] * wc[i] * a[rr, cc]
    ca, cb = np.clip(c0, 0, W - 1), np.clip(c0 + 1, 0, W - 1)
    ra, rb = np.clip(r0, 0, H - 1), np.clip(r0 + 1, 0, H - 1)
    near = np.stack([a[ra, ca], a[ra, cb], a[rb, ca], a[rb, cb]])
    return np.clip(out, near.min(axis=0), near.max(axis=0))


# --- sculpt --------------------------------------------------------------------------------

# `--sculpt cliffs`. Angles in degrees, lengths in metres.
SCULPT_STEEP_DEG = 35.0       # a band of ground must hold a slope steeper than this to be made a wall
SCULPT_SHOULDER_DEG = 28.0    # and reaches out to where the slumped slope has eased to this
SCULPT_FEATHER_M = 5.0        # the band is widened by this, and the new ground comes in across it
SCULPT_WALL_DEG = 81.0        # the wall: about 6.3 up for 1 across, so a 60 m wall keeps nine or ten rows at 1 m
SCULPT_WALL_MAX_DEG = 88.0    # a stack too narrow for that is steepened as far as this, to keep a flat crown
SCULPT_TIER_M = 10.0          # a stack's face is stepped in tiers at least this high,
SCULPT_LEDGE_M = 2.2          # each with a ledge about this wide
SCULPT_STACK_LINE = 0.36      # a stack's wall stands where its cone was this far up (a cliff's: half-way)
SCULPT_BEVEL_DEG = 55.0       # the cap: the wall's top 8% (1 to 4.5 m; 3% on a stack) leans back at this
SCULPT_MIN_RELIEF_M = 6.0     # lower steps than this are left as they are
SCULPT_ANALYSIS_M = 3.5       # the slumped slope is read after a blur this wide (the 5 m grid's own steps)
SCULPT_WANDER_M = 1.0         # 1: the wall's line wanders up to about 3 m (1.6 and 0.25 m creased, 1.3 m slow)


def _disc(r):
    n = int(math.floor(r))
    y, x = np.ogrid[-n:n + 1, -n:n + 1]
    return (x * x + y * y <= r * r + 0.5).astype(np.uint8)


def _value_noise(shape, cell, wavelength, seed):
    """Smooth noise in about -1..1 with the given wavelength in metres: a random lattice, bicubic between."""
    import cv2
    H, W = shape
    rng = np.random.default_rng(seed)
    gh, gw = int(H * cell / wavelength) + 4, int(W * cell / wavelength) + 4
    lattice = rng.uniform(-1, 1, (gh, gw)).astype(np.float32)
    big = cv2.resize(lattice, (int(round(gw * wavelength / cell)), int(round(gh * wavelength / cell))), interpolation=cv2.INTER_CUBIC)
    return big[:H, :W].astype(np.float64)


def _carry(values, anchor, cell, sigma):
    """`values` carried from the anchor cells to everywhere: each cell takes its nearest anchor's, and the whole
    is then smoothed over `sigma` metres."""
    import cv2
    _, label = cv2.distanceTransformWithLabels((~anchor).astype(np.uint8), cv2.DIST_L2, cv2.DIST_MASK_PRECISE,
                                               labelType=cv2.DIST_LABEL_PIXEL)
    table = np.zeros(int(label.max()) + 1)
    table[label[anchor]] = values[anchor]
    return _blur(table[label], sigma / cell)


def _distance_px(mask):
    import cv2
    return cv2.distanceTransform(mask.astype(np.uint8), cv2.DIST_L2, cv2.DIST_MASK_PRECISE)


def smooth_keeping_edges(h, sigma_cells=SMOOTH_SIGMA, sigma_m=2.0):
    """What `smooth_gentle` is for (survey striping, the stepped waterline), without its blur reaching across a
    cliff: a bilateral filter, so a cell is averaged only with neighbours within a couple of metres of its height."""
    import cv2
    return cv2.bilateralFilter(h.astype(np.float32), -1, sigma_m, sigma_cells).astype(np.float64)


def sculpt_cliffs(h, cell, sea=None, log=print):
    """Slumped banks and cones into walls and flat-topped stacks (see the module's docstring). `h` is the baked
    grid, `cell` its spacing in metres. `sea`, where the seabed is drawn, is a dict of two rasters on the same
    grid: `dean`, the beach profile's depth in metres (zero on the mainland), and `stacks`, true on and near a
    stack. Returns (heights, notes, numbers)."""
    import cv2
    k0 = math.tan(math.radians(SCULPT_WALL_DEG))
    k_max = math.tan(math.radians(SCULPT_WALL_MAX_DEG))
    k_bevel = math.tan(math.radians(SCULPT_BEVEL_DEG))
    g = _blur(h, SCULPT_ANALYSIS_M / cell)
    gz, gx = np.gradient(g, cell, cell)
    slope = np.hypot(gx, gz)
    seed = slope > math.tan(math.radians(SCULPT_STEEP_DEG))
    if not seed.any():
        return h, [], {"walls": 0.0}
    # the band: ground past the shoulder slope that holds steep ground, widened by the feather
    n, label = cv2.connectedComponents((slope > math.tan(math.radians(SCULPT_SHOULDER_DEG))).astype(np.uint8), connectivity=8)
    keep = np.zeros(n, bool)
    keep[np.unique(label[seed])] = True
    keep[0] = False
    band = cv2.dilate(keep[label].astype(np.uint8), _disc(SCULPT_FEATHER_M / cell)).astype(bool)
    # round a stack, off the mainland: where the sea is drawn again
    offshore = np.zeros(h.shape, bool) if sea is None else sea["stacks"] & (sea["dean"] > 0.05)
    dean = None if sea is None else sea["dean"]
    # which side of a wall the ground beside it is on: above or below the middle of the relief round it
    reach = _disc(24 / cell)
    hi, lo = cv2.dilate(h, reach), cv2.erode(h, reach)
    upper_side = h > (hi + lo) / 2
    beside = (hi - lo) > SCULPT_MIN_RELIEF_M   # only ground with a wall near it says which side it is on
    # what keeps its height: the ground outside the band, and the crown of ground that is steep all over.
    # A stack has one crown, its highest point within 15 m; the clifftop inside the band is its own.
    crown = np.where(offshore, cv2.dilate(h, _disc(15 / cell)), cv2.dilate(h, _disc(8 / cell)))
    top = (band | offshore) & upper_side & (h >= crown - 0.6)
    above = (~(band | offshore) & upper_side & beside) | top
    below = ~(band | offshore) & ~upper_side & beside
    if not above.any() or not below.any():
        return h, [], {"walls": 0.0}
    T = _carry(np.where(top, crown, h), above, cell, 2.0)
    F = _carry(h, below, cell, 4.0)
    if dean is not None:
        # a stack stands in the sea: its wall goes down to the rock platform, not to its slumped skirt
        F = np.where(offshore, -np.minimum(dean, STACK_PLATFORM_M), F)
    T = np.maximum(T, F)
    H = T - F
    # the wall's line: where the slumped slope was half-way up (lower on a stack, whose cone is all slump: the
    # tower is then as broad as the cone was a third of the way up). Metres from it, positive on the upper side
    mid = F + H * np.where(offshore, SCULPT_STACK_LINE, 0.5)
    inside = g > mid
    d_in, to_out = cv2.distanceTransformWithLabels(inside.astype(np.uint8), cv2.DIST_L2, cv2.DIST_MASK_PRECISE, labelType=cv2.DIST_LABEL_PIXEL)
    d_out, to_in = cv2.distanceTransformWithLabels((~inside).astype(np.uint8), cv2.DIST_L2, cv2.DIST_MASK_PRECISE, labelType=cv2.DIST_LABEL_PIXEL)
    d = _blur(np.where(inside, d_in - 0.5, 0.5 - d_out) * cell, 1.0 / cell)
    # how much room the top has: on a stack, the widest it gets
    room = cv2.dilate(np.maximum(d, 0).astype(np.float32), _disc(30 / cell)).astype(np.float64)
    room = _blur(room, 3 / cell)
    # A cliff's wall is one sheer face. A stack's is stepped (below), so its face as a whole leans more: it is
    # given three quarters of the room its top has.
    k = np.clip(H / np.maximum(np.where(offshore, 0.75, 0.6) * room, 0.5), np.where(offshore, 3.0, k0), k_max)
    if SCULPT_WANDER_M:
        # The line wanders: noise read at each cell's nearest point of the line, so the offset is the same all the
        # way up a wall (a buttress or a re-entrant from foot to top) and the wall's steepness is untouched.
        a, b, c, e = (_value_noise(h.shape, cell, w, s) for w, s in ((26, 11), (9, 12), (60, 13), (15, 15)))
        wander = 1.6 * (1 - 2 * np.abs(a)) + 0.25 * (1 - 2 * np.abs(b)) + 1.3 * c
        wander = np.where(offshore, 1.4 * (1 - 2 * np.abs(e)) + 0.5 * (1 - 2 * np.abs(b)) + 1.0 * c, wander)
        on_line = np.zeros(h.shape)
        for mask, lab in ((inside, to_out), (~inside, to_in)):
            table = np.zeros(int(lab.max()) + 1)
            table[lab[~mask]] = wander[~mask]
            on_line[mask] = table[lab[mask]]
        d = d + SCULPT_WANDER_M * np.clip(room / 12, 0.25, 1) * _blur(on_line, 1.0 / cell)
        k = np.where(offshore, k, np.minimum(k * (1 + 0.15 * _value_noise(h.shape, cell, 45, 14)), k_max))
    bevel = np.minimum(np.where(offshore, np.clip(0.03 * H, 0.5, 1.5), np.clip(0.08 * H, 1.0, 4.5)), 0.25 * room * k_bevel)
    d_cap = (T - bevel - mid) / k
    rise = mid + k * d
    if offshore.any():
        # A stack's face in tiers, as its beds weather: a riser near the vertical, then a ledge a couple of metres
        # wide that climbs a little, at levels that hold round the stack (and wander a metre). Each tier is given
        # at least SCULPT_LEDGE_M of ground, so a narrow stack has fewer and taller tiers.
        tier = np.clip(SCULPT_LEDGE_M * 1.35 * k, SCULPT_TIER_M, 3 * SCULPT_TIER_M)
        level = 1.2 * _value_noise(h.shape, cell, 38, 16)
        u = (rise + level) / tier
        j = np.floor(u)
        # the share of a tier's ground its riser takes: it differs from tier to tier and round the stack, so a
        # ledge is broad on one side and gone on another (a sheer face there), as weathering leaves them
        side = _value_noise(h.shape, cell, 17, 17) + 0.5 * np.sin(j * 4.1 + 0.7)
        riser = np.clip(0.3 + 0.12 * np.sin(j * 12.9898 + 1.3) + 0.55 * side, 0.16, 1.0)
        f = u - j
        stepped = (j + np.minimum(1.0, f / riser) * 0.86 + f * 0.14) * tier - level
        rise = np.where(offshore, stepped, rise)
    body = np.clip(rise, F, T - bevel)
    cap = np.minimum(T, T - bevel + k_bevel * (d - d_cap))
    made = np.where(d > d_cap, np.maximum(cap, body), body)
    # the new ground comes in over the band's outer few metres, which were gentle already
    w = np.clip(_distance_px(band) * cell / SCULPT_FEATHER_M, 0, 1)
    w = w * w * (3 - 2 * w)
    w = w * np.clip((H - SCULPT_MIN_RELIEF_M / 2) / (SCULPT_MIN_RELIEF_M / 2), 0, 1)
    if offshore.any():
        # round a stack: the drawn seabed again, from the wall's foot (the skirt of the slumped cone is gone)
        beyond = np.maximum(0.0, -d - (mid - F) / k)
        seabed = -np.minimum(dean, STACK_PLATFORM_M + STACK_APRON * beyond)
        made = np.where(offshore & (beyond > 0), seabed, made)
        edge = np.clip(_distance_px(offshore) * cell / SCULPT_FEATHER_M, 0, 1)
        w = np.where(offshore, np.maximum(w, edge * edge * (3 - 2 * edge)), w)
    out = h + (made - h) * w
    wall = (w > 0.5) & (made > F + 0.5) & (made < T - 0.05)
    gz, gx = np.gradient(out, cell, cell)
    steep = np.degrees(np.arctan(np.hypot(gx, gz)))
    numbers = {
        "walls": round(float(wall.mean()) * 100, 2),
        "wall_slope_deg_median": round(float(np.median(steep[wall])), 1) if wall.any() else 0.0,
        "moved_cells_percent": round(float((np.abs(out - h) > 0.05).mean()) * 100, 2),
        "largest_rise_m": round(float((out - h).max()), 1), "largest_fall_m": round(float((out - h).min()), 1),
    }
    log(f"sculpt: walls {numbers['walls']}% of the slab at a median {numbers['wall_slope_deg_median']} degrees; "
        f"{numbers['moved_cells_percent']}% of cells moved, by +{numbers['largest_rise_m']} to {numbers['largest_fall_m']} m")
    notes = [
        "The cliffs and stacks are sculpted, not measured in their steepness: the source is a 5 m bare-earth grid, "
        "which shows a sheer 60 m cliff as a bank some 20 m wide and a stack as a cone. In every band of ground "
        f"steeper than about {SCULPT_STEEP_DEG:.0f} degrees (out to where it eases to {SCULPT_SHOULDER_DEG:.0f}, and "
        f"{SCULPT_FEATHER_M:.0f} m more) the ground above is carried flat to the edge at the height measured where the "
        "band begins, the ground below likewise, and a wall is stood between them on the line where the measured slope "
        f"was half-way up ({SCULPT_STACK_LINE:.0%} of the way up on a stack): about {SCULPT_WALL_DEG:.0f} degrees (to "
        f"{SCULPT_WALL_MAX_DEG:.0f} on a narrow stack), its top 8% "
        f"bevelled to {SCULPT_BEVEL_DEG:.0f}. The line is moved by up to about {3.0 * SCULPT_WANDER_M:.0f} m of drawn "
        "noise (buttresses and re-entrants). Heights of the clifftop, the stacks' tops and the beach are the measured "
        "ones; nothing outside the bands is moved."
        + (" Each stack keeps its highest measured point as a flat crown and stands in the drawn sea: the skirt of its "
           "cone is replaced by the drawn seabed from the wall's foot. A stack's face is drawn in tiers (risers and "
           f"ledges about {SCULPT_LEDGE_M:.0f} m wide at levels that hold round the stack): the ledges are not measured."
           if offshore.any() else ""),
    ]
    return out, notes, numbers


# --- bake ----------------------------------------------------------------------------------


# --- stack cores ---------------------------------------------------------------------------
#
# `--stack-cores IN,DROP`. Lengths in metres.
STACK_CORE_FROM_M = 2.0       # below this a stack's tower stays as surveyed: the sea meets the same rock
STACK_CORE_FULL_M = 7.0       # by here it is drawn in by IN, and by half as much again at its top
STACK_CORE_STEP_M = 0.25      # the core is made level by level
STACK_MIN_TOP_M = 6.0         # a stack is offshore ground above this (as the island's mainland mask has it),
STACK_MIN_AREA_M2 = 30.0      # at least this much of it
STACK_BEARINGS = 96
STACK_LEVELS_M = (1.0, 2.0, 3.0, 4.5, 6.0)   # the outline is read at these heights, then every 2 m to the top


def stack_cores(h, cell, size, offshore, where, draw_in, drop, log=print):
    """Survey each stack of the baked grid `h`, then draw its tower in (see the module's docstring). A stack is
    ground above 6 m that is not joined above 6 m to the slab's far edge (the island's own rule). `offshore` is
    true round the stacks and off the mainland; `where(x, z, cells)` gives a stack's key and its lat/lon.
    Returns (heights, survey, notes)."""
    import cv2
    W_m, D_m = size
    rows, cols = h.shape
    n, label, stats, _ = cv2.connectedComponentsWithStats((h > STACK_MIN_TOP_M).astype(np.uint8), connectivity=4)
    _, low = cv2.connectedComponents((h > 0.5).astype(np.uint8), connectivity=4)
    mainland = set(int(v) for v in np.unique(label[0])) - {0}
    out = h.copy()
    found = []
    step = cell / 2
    th = np.arange(STACK_BEARINGS) / STACK_BEARINGS * 2 * math.pi
    for k in range(1, n):
        if k in mainland or stats[k, 4] * cell * cell < STACK_MIN_AREA_M2:
            continue
        tall = label == k
        jj, ii = np.nonzero(tall)
        ci, cj = float(ii.mean()), float(jj.mean())                      # the centre: of its ground above 6 m
        cx, cz = (ci / (cols - 1) - 0.5) * W_m, (cj / (rows - 1) - 0.5) * D_m
        top = float(h[tall].max())
        reach = float(np.hypot((ii - ci) * cell, (jj - cj) * cell).max())
        # a stack that stands in the sea is drawn in from 2 m up; one that stands on the mainland's ground, from
        # where it parts from it
        foot = low == int(np.bincount(low[tall]).argmax())
        in_sea = bool(offshore[foot].mean() > 0.9 and not foot[0].any())
        cells = foot if in_sea else tall
        y0 = STACK_CORE_FROM_M if in_sea else STACK_MIN_TOP_M
        y1 = y0 + STACK_CORE_FULL_M - STACK_CORE_FROM_M
        levels = [v for v in STACK_LEVELS_M if v < top - 1.0]
        levels += [float(v) for v in np.arange(8.0, top - 1.0, 2.0)] + [round(top - 0.3, 2)]
        # the outline: along each bearing from the centre as far as the stack's foot (the platform, or ground that
        # rises again: the next rock, the mainland), the farthest ground above each level
        d = np.arange(0.0, reach + 30.0, step)
        px = np.clip(ci + np.cos(th)[:, None] * d[None, :] / cell, 0, cols - 1.001)
        pz = np.clip(cj + np.sin(th)[:, None] * d[None, :] / cell, 0, rows - 1.001)
        i0, j0 = np.floor(px).astype(int), np.floor(pz).astype(int)
        fx, fz = px - i0, pz - j0
        along = (h[j0, i0] * (1 - fx) + h[j0, i0 + 1] * fx) * (1 - fz) + (h[j0 + 1, i0] * (1 - fx) + h[j0 + 1, i0 + 1] * fx) * fz
        outline = np.zeros((len(levels), STACK_BEARINGS))
        for u in range(STACK_BEARINGS):
            a = along[u]
            left = np.maximum.accumulate(a < STACK_MIN_TOP_M)
            stop = (d > 2) & ((a < 1.0) | (left & (np.diff(a, prepend=a[0]) > 0.2 * step)))
            end = int(np.argmax(stop)) if stop.any() else len(a)
            for l, y in enumerate(levels):
                over = np.nonzero(a[:end] > y)[0]
                outline[l, u] = (over[-1] + 1) * step if over.size else 0.0
        # the core: at each height the stack's plan there, drawn in
        r0, r1, c0, c1 = max(0, jj.min() - 80), min(rows, jj.max() + 80), max(0, ii.min() - 80), min(cols, ii.max() + 80)
        r0, r1 = (int(v) for v in (max(r0, np.nonzero(cells.any(1))[0].min() - 2), min(r1, np.nonzero(cells.any(1))[0].max() + 3)))
        c0, c1 = (int(v) for v in (max(c0, np.nonzero(cells.any(0))[0].min() - 2), min(c1, np.nonzero(cells.any(0))[0].max() + 3)))
        inwin = cells[r0:r1, c0:c1]
        hk = np.where(inwin, h[r0:r1, c0:c1], 0.0)
        core = np.minimum(hk, y0)
        for y in np.arange(y0, top - drop + 1e-6, STACK_CORE_STEP_M):
            u = np.clip((y - y0) / (y1 - y0), 0, 1)
            s = draw_in * u * u * (3 - 2 * u) * (1 + 0.5 * max(0.0, (y - y1) / max(1.0, top - y1)))
            inside = cv2.distanceTransform((hk > y).astype(np.uint8), cv2.DIST_L2, 5) * cell
            core = np.where(inside > s, np.maximum(core, y), core)
        core = np.minimum(core, hk)
        out[r0:r1, c0:c1] = np.where(inwin, core, out[r0:r1, c0:c1])
        key, lat, lon = where(cx, cz, (jj, ii))
        found.append({
            "key": key, "x": round(cx, 2), "z": round(cz, 2), "lat": round(lat, 6), "lon": round(lon, 6),
            "top_m": round(top, 2), "reach_m": round(reach, 2), "area_m2": round(float(tall.sum()) * cell * cell, 1),
            "stands": "sea" if in_sea else "ground", "core_from_m": y0, "core_top_m": round(float(core.max()), 2),
            "levels_m": [round(v, 2) for v in levels], "outline_m": [[round(float(v), 2) for v in row] for row in outline],
        })
    if not found:
        return h, None, []
    moved = np.abs(out - h) > 0.01
    log(f"stack cores: {len(found)} stacks drawn in {draw_in} m and {drop} m under their tops; {int(moved.sum())} cells moved, "
        f"the most {float((h - out).max()):.1f} m; " + ", ".join(f"{s['key']} top {s['top_m']} core {s['core_top_m']}" for s in found))
    survey = {
        "$comment": "Written by pipeline/island_heights.py (--stack-cores); do not edit by hand.",
        "frame": "x and z are the slab's metres (heights.json's layout). Bearing u of `bearings` is u/bearings of a turn "
                 "from +x toward +z. outline_m[l][u] is how far from the stack's centre (x, z) its ground stood above "
                 "levels_m[l] along bearing u, before its tower was drawn in.",
        "bearings": STACK_BEARINGS, "draw_in_m": draw_in, "drop_m": drop, "stacks": found,
    }
    notes = [
        f"Each stack's tower in this file is a core, not the stack: above {STACK_CORE_FROM_M:.0f} m (above {STACK_MIN_TOP_M:.0f} m "
        "where a stack stands on the mainland's ground and not in the sea) it is drawn in from the "
        f"sculpted stack's outline ({draw_in} m by {STACK_CORE_FULL_M:.0f} m up, half as much again by its top) and stops "
        f"{drop} m under the stack's top, so that the island's modelled stacks, which stand round the cores, have room "
        "to taper and lean. The stacks as sculpted (centre, top height, outline at a few heights) are in stacks.json "
        "beside this file. Below that, and everywhere off the stacks, the ground is the same as without the draw-in."
    ]
    return out, survey, notes


def bake(name, dem, centre, size, up_bearing, cell=2.0, sea="auto", vertical=1.0, out=None, preview=None,
         valid=(-50.0, 9000.0), log=print, sculpt=None, cores=None):
    lat_c, lon_c = centre
    W_m, D_m = size
    a, lon0, lat0, dlon, dlat = read_geotiff(dem)
    m_lat = 110950.0
    m_lon = 111320.0 * math.cos(math.radians(lat_c))
    dx, dy = dlon * m_lon, dlat * m_lat
    notes = []
    parts = {}
    with np.errstate(invalid="ignore"):
        has_zero_sea = bool((a == 0).mean() > 0.02)
    if sea == "synth" or (sea == "auto" and has_zero_sea):
        a, notes = synth_sea(a, dx, dy, valid, log, parts)
        if sculpt == "cliffs":
            # the blend of `smooth_gentle` reaches across a cliff and leaves a beaded moat along its top and foot
            a = smooth_keeping_edges(a)
            notes.append(f"The ground is smoothed over about {SMOOTH_SIGMA * dx:.0f} m among cells within a couple of "
                         "metres of each other's height (survey striping and the stepped waterline of the grid); "
                         "nothing is averaged across a cliff.")
        else:
            a = smooth_gentle(a, dx, dy)
            notes.append(f"Ground gentler than a slope of {SMOOTH_KEEP_SLOPE} is smoothed over about {SMOOTH_SIGMA * dx:.0f} m "
                         "(survey striping and the stepped waterline of the grid); cliffs and stacks are smoothed over about "
                         f"{SMOOTH_STEEP_SIGMA * dx:.0f} m, enough to take off the grid's stair-steps.")
    else:
        with np.errstate(invalid="ignore"):
            a = np.where(np.isfinite(a) & (a >= valid[0]) & (a <= valid[1]), a, np.nan)
        if np.isnan(a).any():
            raise IslandError("the DEM has missing cells in it; crop it tighter or use --sea synth")
    width = int(round(W_m / cell)) + 1
    height = int(round(D_m / cell)) + 1
    x = (np.arange(width) / (width - 1) - 0.5) * W_m
    z = (np.arange(height) / (height - 1) - 0.5) * D_m
    X, Z = np.meshgrid(x, z)
    b = math.radians(up_bearing)
    # the slab's -z axis points along the bearing; +x is 90 degrees clockwise of it
    east = X * math.cos(b) - Z * math.sin(b)
    north = -X * math.sin(b) - Z * math.cos(b)
    col = (lon_c + east / m_lon - lon0) / dlon
    row = (lat0 - (lat_c + north / m_lat)) / dlat
    if col.min() < 1 or row.min() < 1 or col.max() > a.shape[1] - 2 or row.max() > a.shape[0] - 2:
        raise IslandError(
            f"the slab leaves the DEM: columns {col.min():.0f}..{col.max():.0f} of {a.shape[1]}, "
            f"rows {row.min():.0f}..{row.max():.0f} of {a.shape[0]}")
    h = sample_cubic(a, col, row)
    sculpted = None
    drawn = None
    if sculpt == "cliffs":
        if parts:
            import cv2
            near = cv2.dilate(parts["stacks"].astype(np.uint8), _disc(35 / min(dx, dy)))
            ci, ri = np.clip(np.rint(col).astype(int), 0, a.shape[1] - 1), np.clip(np.rint(row).astype(int), 0, a.shape[0] - 1)
            drawn = {"dean": np.maximum(0.0, sample_cubic(parts["dean"], col, row)), "stacks": near[ri, ci].astype(bool)}
        h, more, sculpted = sculpt_cliffs(h, min(W_m / (width - 1), D_m / (height - 1)), drawn, log)
        notes += more
    elif sculpt:
        raise IslandError(f"--sculpt: unknown kind {sculpt!r} (cliffs)")
    if OFFSHORE[1]:
        # the drawn deep bed: where a stack's apron meets the offshore fall the join is ragged; below 3 m (out of
        # the surf and of sight from above, but seen in the cut faces) it is smoothed over about 7 m
        import cv2
        cell_m = min(W_m / (width - 1), D_m / (height - 1))
        soft = cv2.GaussianBlur(h.astype(np.float32), (0, 0), 7.0 / cell_m).astype(np.float64)
        w = np.clip((-h - 3.0) / 3.0, 0, 1)
        h = np.where(h < 0, h * (1 - w) + np.minimum(soft, -3.0) * w, h)
    survey = None
    if cores:
        if drawn is None:
            raise IslandError("--stack-cores needs --sculpt cliffs and a drawn sea")

        def where(cx, cz, cells):
            # the same stack has the same key in every cut: the centre of its piece of land in the DEM
            lat = lat_c + (-cx * math.sin(b) - cz * math.cos(b)) / m_lat
            lon = lon_c + (cx * math.cos(b) - cz * math.sin(b)) / m_lon
            ids = parts["labels"][ri[cells], ci[cells]]
            ids = ids[ids > 0]
            if ids.size == 0:
                return f"{lat:.4f},{lon:.4f}", lat, lon
            rr, cc = np.nonzero(parts["labels"] == int(np.bincount(ids).argmax()))
            return f"{lat0 - rr.mean() * dlat:.5f},{lon0 + cc.mean() * dlon:.5f}", lat, lon

        h, survey, more = stack_cores(h, min(W_m / (width - 1), D_m / (height - 1)), (W_m, D_m),
                                      drawn["stacks"] & (drawn["dean"] > 0.05), where, cores[0], cores[1], log)
        notes += more
    h = h * vertical
    lo, hi = float(h.min()), float(h.max())
    if hi - lo < 0.5:
        raise IslandError("no relief in the slab")
    q = np.round((h - lo) / (hi - lo) * 65535).astype("<u2")
    out = Path(out) if out else SITE_ISLANDS / name
    out.mkdir(parents=True, exist_ok=True)
    (out / "heights.bin").write_bytes(q.tobytes())
    src = {"file": str(Path(dem).resolve().relative_to(paths.REPO_ROOT)) if Path(dem).resolve().is_relative_to(paths.REPO_ROOT) else Path(dem).name}
    manifest = Path(dem).with_name("manifest.json")
    if manifest.exists():
        m = json.loads(manifest.read_text())
        d = m.get("dem", {}).get("source") or m
        for k in ("dataset", "licence", "licence_url", "notice", "derived_notice", "surface", "url", "fetched", "sha256"):
            if k in d:
                src[k] = d[k]
    if vertical != 1.0:
        notes.append(f"Heights are multiplied by {vertical}.")
    meta = {
        "$comment": "Written by pipeline/island_heights.py; do not edit by hand.",
        "name": name, "width": width, "height": height, "size_m": [W_m, D_m], "cell_m": [W_m / (width - 1), D_m / (height - 1)],
        "encoding": "uint16-le", "min_m": round(lo, 3), "max_m": round(hi, 3), "sea_level_m": 0,
        "up_bearing_deg": up_bearing, "centre": {"lat": lat_c, "lon": lon_c},
        "layout": "row 0 is the far edge (-z, facing up_bearing_deg); column 0 is the left edge (-x); samples on the border",
        "bin_sha256": hashlib.sha256(q.tobytes()).hexdigest(),
        "sources": [src], "stand_ins": notes,
    }
    if sculpted:
        meta["sculpt"] = {"kind": sculpt, **sculpted}
    if survey:
        meta["stack_cores"] = {"draw_in_m": cores[0], "drop_m": cores[1], "stacks": len(survey["stacks"]), "survey": "stacks.json"}
        (out / "stacks.json").write_text(json.dumps(survey, separators=(",", ":")) + "\n")
    (out / "heights.json").write_text(json.dumps(meta, indent=2) + "\n")
    log(f"{name}: {width} x {height} samples, {lo:.1f} to {hi:.1f} m, {len(q.tobytes())} bytes -> {out}")
    if preview:
        gz, gx = np.gradient(h, D_m / (height - 1), W_m / (width - 1))
        az, alt = math.radians(315), math.radians(45)
        slope, asp = np.arctan(np.hypot(gx, gz)), np.arctan2(-gx, gz)
        v = np.clip(np.sin(alt) * np.cos(slope) + np.cos(alt) * np.sin(slope) * np.cos(az - asp), 0, 1) * 200 + 40
        rgb = np.stack([v, v, v], -1)
        wet = h < 0
        d = np.clip(-h / 10, 0, 1)[wet]
        rgb[wet] = np.stack([60 - 30 * d, 150 - 80 * d, 170 - 60 * d], -1) * (0.6 + 0.4 * v[wet, None] / 240)
        Image.fromarray(rgb.astype("uint8")).save(preview)
    return meta


def main(argv=None):
    p = argparse.ArgumentParser(description=__doc__.split("\n\n")[0])
    sub = p.add_subparsers(dest="cmd", required=True)
    f = sub.add_parser("fetch-ga")
    f.add_argument("--name", required=True)
    f.add_argument("--bbox", required=True, help="W,S,E,N in degrees")
    f.add_argument("--refresh", action="store_true")
    b = sub.add_parser("bake")
    b.add_argument("--name", required=True)
    b.add_argument("--dem", required=True)
    b.add_argument("--centre", required=True, help="LAT,LON")
    b.add_argument("--size", required=True, help="W,D in metres")
    b.add_argument("--up-bearing", type=float, required=True)
    b.add_argument("--cell", type=float, default=2.0)
    b.add_argument("--sea", choices=("auto", "synth", "keep"), default="auto")
    b.add_argument("--sculpt", choices=("cliffs",), help="steep ground into walls and flat-topped stacks (see the docstring)")
    b.add_argument("--vertical", type=float, default=1.0)
    b.add_argument("--offshore", help="FROM,SLOPE: beyond FROM metres from the shore the drawn seabed also falls SLOPE metres per metre")
    b.add_argument("--valid", default="-50,9000", help="MIN,MAX metres; DEM cells outside are treated as missing")
    b.add_argument("--stack-cores", help="IN,DROP metres: survey the stacks into stacks.json and draw their towers in (see the docstring)")
    b.add_argument("--out")
    b.add_argument("--preview")
    args = p.parse_args(argv)
    try:
        if args.cmd == "fetch-ga":
            fetch_ga(args.name, _pair(args.bbox, "--bbox"), args.refresh)
        else:
            if args.offshore:
                OFFSHORE[:] = _pair(args.offshore, "--offshore")
            bake(args.name, Path(args.dem), _pair(args.centre, "--centre"), _pair(args.size, "--size"),
                 args.up_bearing, args.cell, args.sea, args.vertical, args.out, args.preview,
                 tuple(_pair(args.valid, "--valid")), sculpt=args.sculpt,
                 cores=_pair(args.stack_cores, "--stack-cores") if args.stack_cores else None)
    except IslandError as e:
        print(f"island_heights: {e}", file=sys.stderr)
        return 1
    return 0


if __name__ == "__main__":
    t0 = time.time()
    code = main()
    sys.exit(code)
