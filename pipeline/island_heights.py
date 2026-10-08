"""Heightfields for the landing page's islands (the shared island engine, site/src/islands/).

    python -m pipeline.island_heights fetch-ga --name ID --bbox W,S,E,N [--refresh]
        network: a crop of Geoscience Australia's 5 m LiDAR DEM (WCS, CC BY 4.0), kept as
        terrain_cache/islands/<ID>/dem.tif with a manifest (URL, hash, licence, fetch time)
    python -m pipeline.island_heights bake --name ID --dem PATH --centre LAT,LON --size W,D
            --up-bearing DEG [--cell M] [--sea synth|keep] [--valid MIN,MAX] [--vertical K] [--out DIR] [--preview PNG]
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


def synth_sea(h, dx, dy, valid=(-50.0, 9000.0), log=print):
    """Replace the sea (cells at exactly zero, and noise) with a drawn seabed. Returns (heights, notes)."""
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
    depth = DEAN_A * np.power(d_main, 2 / 3)
    n_stacks = int(len({int(v) for v in np.unique(labels[stacks])}))
    if stacks.any():
        d_stack = _distance(stacks, dx, dy)
        depth = np.minimum(depth, STACK_PLATFORM_M + STACK_APRON * d_stack)
    out = np.where(land, np.where(bad, 0.0, h), -depth)
    tops = sorted((round(float(h[labels == k].max()), 1) for k in np.unique(labels[stacks])), reverse=True)
    log(f"sea: {int((~land).sum())} cells drawn, mainland {int(mainland.sum())} cells, {n_stacks} stacks, tops (m) {tops[:24]}")
    notes = [
        "The seabed is drawn, not measured: the source DEM codes the sea as zero. Off the mainland it is an "
        f"equilibrium beach profile (depth = {DEAN_A} d^(2/3) m at d metres from the shore); round each stack a "
        f"rock platform {STACK_PLATFORM_M} m down, deepening {STACK_APRON} m per metre.",
    ]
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


# --- bake ----------------------------------------------------------------------------------


def bake(name, dem, centre, size, up_bearing, cell=2.0, sea="auto", vertical=1.0, out=None, preview=None,
         valid=(-50.0, 9000.0), log=print):
    lat_c, lon_c = centre
    W_m, D_m = size
    a, lon0, lat0, dlon, dlat = read_geotiff(dem)
    m_lat = 110950.0
    m_lon = 111320.0 * math.cos(math.radians(lat_c))
    dx, dy = dlon * m_lon, dlat * m_lat
    notes = []
    with np.errstate(invalid="ignore"):
        has_zero_sea = bool((a == 0).mean() > 0.02)
    if sea == "synth" or (sea == "auto" and has_zero_sea):
        a, notes = synth_sea(a, dx, dy, valid, log)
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
    h = sample_cubic(a, col, row) * vertical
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
    b.add_argument("--vertical", type=float, default=1.0)
    b.add_argument("--valid", default="-50,9000", help="MIN,MAX metres; DEM cells outside are treated as missing")
    b.add_argument("--out")
    b.add_argument("--preview")
    args = p.parse_args(argv)
    try:
        if args.cmd == "fetch-ga":
            fetch_ga(args.name, _pair(args.bbox, "--bbox"), args.refresh)
        else:
            bake(args.name, Path(args.dem), _pair(args.centre, "--centre"), _pair(args.size, "--size"),
                 args.up_bearing, args.cell, args.sea, args.vertical, args.out, args.preview,
                 tuple(_pair(args.valid, "--valid")))
    except IslandError as e:
        print(f"island_heights: {e}", file=sys.stderr)
        return 1
    return 0


if __name__ == "__main__":
    t0 = time.time()
    code = main()
    sys.exit(code)
