"""Cut the Abisko island's ground from the Copernicus DEM. Run from the repo root:

    PIPELINE_MODULE=pipeline.island_abisko pipeline/run.sh [--preview DIR]

Writes site/public/_islands/abisko/<cut>.bin (gitignored: this script reproduces them from the cached tiles)
and site/src/islands/abisko/data/<cut>.json for two cuts of one site:

  shore  60 m square at true scale. The DEM (23 x 31 m cells here) gives its tilt and its shoreline;
         everything finer (drifts, the shore's ridge, hummocks, the snow on the ice) is drawn.
  fells  the same ground within NEAR_M of the vantage; beyond it distance is squeezed along each
         bearing from the vantage so the slab's rim stands 14 km out, and ground that rises above the
         near flat is scaled by the same ratio (slab distance / real distance), so every fell keeps
         the elevation angle it has from the vantage. The lake stays flat and open to the cut on its
         side. The rim on the land side is the real skyline.

Local frame (three.js): x right, y up, z toward the default camera; -z is bearing BACK_DEG.
The .bin is N*N uint16 little-endian heights (row 0 at z = -half, column 0 at x = -half), then N*N
RGBA8: R signed distance to the shore (land positive), G scale (slab distance / real distance, sqrt),
B real elevation above the lake (sqrt, to REAL_MAX_M), A snow depth over ice or ground.
"""

import argparse
import json
import math
import sys
from pathlib import Path

import cv2
import numpy as np

from . import terrain

REPO = Path(__file__).resolve().parents[1]
OUT = REPO / "site" / "src" / "islands" / "abisko" / "data"
BIN_OUT = REPO / "site" / "public" / "_islands" / "abisko"
SOURCE = REPO / "pipeline" / "terrain_cache" / "source"

# The slab's centre: 2 m inland of the DEM's shoreline where it comes nearest the phone-aurora spot
# (IMG_1315, 68.35249 N 18.83916 E; the shore is 218 m from it on bearing 10). A stand-in until Jack
# says where the lone tree stands.
SITE = {"lat": 68.35440, "lon": 18.84007, "basis": "stand-in: the lake's shore nearest the phone-aurora spot (IMG_1315)"}
BACK_DEG = 165.0  # -z looks this way; Lapporten (149 from the phone-aurora spot) is 16 degrees left of it
LAKE_M = 340.5
SIZE_M = 60.0
N = 513
VANTAGE = (7.0, -6.0)  # the tree's place on the slab (x, z), metres
NEAR_M = 17.0
GROUND_SCALE = 0.45
RIM_KM = 14.0
REAL_MAX_M = 1400.0
WIND_FROM_DEG = 278.0  # Open-Meteo, night of 20 March 2025 at the night-one site (weather.json)
R_EARTH = 6371000.0
SEED = 20250320


def mosaic():
    """N68 E018 and E019 side by side: (array, lat0, lon0, dlat, dlon)."""
    a = terrain.read_dem(SOURCE / "Copernicus_DSM_COG_10_N68_00_E018_00_DEM.tif")
    b = terrain.read_dem(SOURCE / "Copernicus_DSM_COG_10_N68_00_E019_00_DEM.tif")
    za = np.array(a.values, dtype=np.float32).reshape(a.height, a.width)
    zb = np.array(b.values, dtype=np.float32).reshape(b.height, b.width)
    return np.hstack([za, zb]), a.lat0, a.lon0, a.dlat, a.dlon


def sample(m, lat, lon, interp=cv2.INTER_CUBIC):
    z, lat0, lon0, dlat, dlon = m
    mx = ((lon - lon0) / dlon).astype(np.float32)
    my = ((lat0 - lat) / dlat).astype(np.float32)
    return cv2.remap(z, mx, my, interp, borderMode=cv2.BORDER_REPLICATE)


def to_geo(x, z):
    """Slab metres (relative to the site) to latitude and longitude."""
    bx, bz = math.radians(BACK_DEG + 90.0), math.radians(BACK_DEG + 180.0)
    east = x * math.sin(bx) + z * math.sin(bz)
    north = x * math.cos(bx) + z * math.cos(bz)
    lat = SITE["lat"] + north / 110950.0
    lon = SITE["lon"] + east / (111320.0 * math.cos(math.radians(SITE["lat"])))
    return lat, lon


def field(rng, n, cell_m, along_m, across_m, wind_deg_local):
    """A smooth random field (unit variance) with features about along_m by across_m, long axis down the wind."""
    w = rng.standard_normal((n, n)).astype(np.float32)
    f = np.fft.fft2(w)
    k = np.fft.fftfreq(n, d=cell_m).astype(np.float32)
    kx, kz = np.meshgrid(k, k)
    t = math.radians(wind_deg_local)
    ka = kx * math.cos(t) + kz * math.sin(t)
    kc = -kx * math.sin(t) + kz * math.cos(t)
    g = np.exp(-((ka * along_m) ** 2 + (kc * across_m) ** 2) * (math.pi ** 2) / 2)
    out = np.real(np.fft.ifft2(f * g)).astype(np.float32)
    return out / (out.std() + 1e-9)


def smooth(a, sigma_cells):
    return cv2.GaussianBlur(a, (0, 0), sigma_cells, borderType=cv2.BORDER_REPLICATE)


def signed_distance(land, cell_m):
    d_in = cv2.distanceTransform(land.astype(np.uint8), cv2.DIST_L2, 5)
    d_out = cv2.distanceTransform((~land).astype(np.uint8), cv2.DIST_L2, 5)
    return (d_in - d_out) * cell_m


def cut(name, m):
    half = SIZE_M / 2
    cell = SIZE_M / (N - 1)
    xs = np.linspace(-half, half, N, dtype=np.float32)
    X, Z = np.meshgrid(xs, xs)
    rng = np.random.default_rng(SEED)
    # the wind's direction of travel in the slab's frame (angle of +x toward +z)
    to_deg = WIND_FROM_DEG + 180.0
    wind_local = math.degrees(math.atan2(-math.cos(math.radians(to_deg - BACK_DEG)), -math.sin(math.radians(to_deg - BACK_DEG))))

    vx, vz = VANTAGE
    dx, dz = X - vx, Z - vz
    r = np.hypot(dx, dz)
    if name == "shore":
        D = r.copy()
    else:
        # distance to the slab's edge along each ray from the vantage
        with np.errstate(divide="ignore", invalid="ignore"):
            tx = np.where(dx > 0, (half - vx) / dx, np.where(dx < 0, (-half - vx) / dx, np.inf))
            tz = np.where(dz > 0, (half - vz) / dz, np.where(dz < 0, (-half - vz) / dz, np.inf))
        # a smooth minimum of the two, so the squeeze has no crease along the rays to the corners
        edge = np.power(np.power(np.minimum(tx, 1e6), -8.0) + np.power(np.minimum(tz, 1e6), -8.0), -1 / 8.0) * r
        edge = np.where(r < 1e-6, half, edge)
        s = np.clip((r - NEAR_M) / np.maximum(edge - NEAR_M, 1e-3), 0, 1.15)
        D = r * np.power(RIM_KM * 1000.0 / np.maximum(edge, 1.0), s ** 1.6)
    ratio = np.where(D > 1e-6, r / np.maximum(D, 1e-6), 1.0).astype(np.float32)

    # real ground: several samples across each cell's radial span where the squeeze is strong (the
    # largest scaled height is kept, so a ridge keeps its skyline), one where it is not
    ux = np.where(r > 1e-6, dx / np.maximum(r, 1e-6), 0)
    uz = np.where(r > 1e-6, dz / np.maximum(r, 1e-6), 0)
    best = np.full((N, N), -1e9, dtype=np.float32)
    real = np.zeros((N, N), dtype=np.float32)
    span = np.gradient(D, cell, axis=1) * ux + np.gradient(D, cell, axis=0) * uz  # real metres per slab metre
    taps = 1 if name == "shore" else 9
    # the real ground where each ray leaves the true-scale ground: the level the squeezed fells rise from
    lat0, lon0 = to_geo(vx + ux * NEAR_M, vz + uz * NEAR_M)
    H0 = np.maximum(sample(m, lat0, lon0) - LAKE_M, 0)
    for i in range(taps):
        f = 0.0 if taps == 1 else (i / (taps - 1) - 0.5)
        Di = np.maximum(D + f * span * cell, 0)
        lat, lon = to_geo(vx + ux * Di, vz + uz * Di)
        zr = sample(m, lat, lon) - LAKE_M
        drop = Di * Di * (1 - 0.13) / (2 * R_EARTH)
        sc = np.where(Di > 1e-6, r / np.maximum(Di, 1e-6), 1.0)
        # At true scale the 30 m DEM's rise (5 m across the slab) is laid back to a low flat by the shore, as
        # the cover photograph's snow field is. Beyond it, ground above that flat keeps the elevation angle it
        # has from the tree (height times slab distance over real distance); ground falling to the lake keeps
        # the flat's own scale, so the ice stays level.
        zc = zr - drop
        far = GROUND_SCALE * H0 + (zc - H0) * sc
        h = np.where(Di <= NEAR_M, GROUND_SCALE * zc, np.where(zc > H0, far, GROUND_SCALE * zc))
        h = np.where(zr > 0.25, h, 0.0).astype(np.float32)
        take = h > best
        best = np.where(take, h, best)
        real = np.where(take, zr, real)
    base = np.maximum(best, 0)

    # the DEM's own stair-steps (30 m cells seen at 0.19 m) are smoothed in the true-scale ground
    near = np.clip(1.0 - (ratio < 0.999) * 1.0, 0, 1) if name == "shore" else np.clip((ratio - 0.35) / 0.5, 0, 1)
    base = smooth(base, 2.6) * (1 - near) + smooth(base, 5.0 / cell) * near
    land = base > 0.12 * GROUND_SCALE
    land = cv2.morphologyEx(land.astype(np.uint8), cv2.MORPH_OPEN, np.ones((5, 5), np.uint8)).astype(bool)
    # slivers of far islands squeezed to a few cells are dropped
    count, labels, stats, _ = cv2.connectedComponentsWithStats(land.astype(np.uint8), connectivity=8)
    for i in range(1, count):
        if stats[i, cv2.CC_STAT_AREA] < 900:
            land[labels == i] = False
    if name == "fells":
        # the lake side stays open: land that lies beyond open ice, seen from the vantage, is left out,
        # so the fells stand only where the ground runs unbroken from the tree, and the ice reaches the cut
        c = ((vx + half) / cell, (vz + half) / cell)
        rad = int(N * 1.5)
        pol = cv2.warpPolar(land.astype(np.float32), (rad, 1440), c, rad, cv2.WARP_POLAR_LINEAR | cv2.INTER_LINEAR)
        pol = cv2.erode((pol > 0.5).astype(np.uint8), np.ones((1, 1), np.uint8))
        gap = cv2.blur((pol == 0).astype(np.float32), (9, 1)) > 0.99  # nine cells of ice in a row
        seen = (np.cumsum(gap, axis=1) == 0).astype(np.float32)
        seen = cv2.blur(seen, (1, 9)) > 0.4
        back = cv2.warpPolar(seen.astype(np.float32), (N, N), c, rad, cv2.WARP_POLAR_LINEAR | cv2.INTER_LINEAR | cv2.WARP_INVERSE_MAP)
        land &= back > 0.5
    base = np.where(land, base, 0.0)
    sd = signed_distance(land, cell)
    # a drawn meander on the shoreline, true-scale ground only
    wob = field(rng, N, cell, 14, 14, 0) * 2.2 * near
    sd = smooth(sd + wob, 2)
    land = sd > 0

    detail = np.clip((ratio - 0.2) / 0.6, 0, 1)  # drawn relief fades where the ground is squeezed
    # land: the DEM's tilt under a snowpack; drifts down the wind, hummocks, a ridge of pushed ice and stones at the shore
    ramp = np.clip(sd / 3.0, 0, 1)
    ground = np.where(land, base * ramp + 0.18 * ramp, 0.0)
    drifts = field(rng, N, cell, 22, 7, wind_local) * 0.20 + field(rng, N, cell, 9, 3.2, wind_local) * 0.09
    hummock = np.maximum(field(rng, N, cell, 2.6, 2.6, 0), -0.3) * 0.07
    # the shore's pushed ice: low, and it comes and goes along the shore (a level even ridge reads as a kerb)
    along = np.clip(field(rng, N, cell, 11, 11, 0) * 0.9 + 0.35, 0, 1)
    ridge = np.exp(-((sd - 1.4) / 1.1) ** 2) * (0.07 + 0.2 * along) * (1 + 0.5 * field(rng, N, cell, 2.5, 2.5, 0))
    # the shore's ridge belongs to the true-scale shore only: squeezed, it ringed the far lake's edge
    snow_land = (drifts + hummock) * detail + ridge * np.clip((ratio - 0.85) / 0.1, 0, 1)
    # the wind's hollow round the pine's foot, and the low drift in its lee
    tr = np.hypot(X - vx, Z - vz)
    cw, sw = math.cos(math.radians(wind_local)), math.sin(math.radians(wind_local))
    lee = (X - vx) * cw + (Z - vz) * sw
    cross = -(X - vx) * sw + (Z - vz) * cw
    well = -0.22 * np.exp(-(tr / 1.3) ** 2) + 0.16 * np.exp(-((lee - 3.2) / 2.6) ** 2 - (cross / 1.2) ** 2)
    top_land = ground + snow_land + well

    # ice: level, with wind-packed snow in long low dunes and bare ice between them
    dune = field(rng, N, cell, 26, 6, wind_local) * 0.7 + field(rng, N, cell, 8, 2.4, wind_local) * 0.45
    shore_snow = np.exp(-np.clip(-sd, 0, None) / 5.0)  # snow gathers against the shore
    depth = np.clip(dune * 0.045 + 0.012 + shore_snow * 0.10, 0, None) * np.clip(detail + 0.35, 0, 1)
    depth = np.where(depth < 0.012, 0.0, depth - 0.012)
    top_ice = depth

    blend = np.clip(sd / 1.2 + 0.5, 0, 1)
    top = (top_land * blend + top_ice * (1 - blend)).astype(np.float32)
    top = np.where(land, np.maximum(top, 0.02), top)
    snow = np.where(land, 0.45 + snow_land, depth)

    lo, hi = float(top.min()) - 0.01, float(top.max()) + 0.01
    h16 = np.round((top - lo) / (hi - lo) * 65535).astype("<u2")
    meta = np.zeros((N, N, 4), dtype=np.uint8)
    meta[..., 0] = np.clip(sd / 32.0 * 127 + 128, 0, 255)
    meta[..., 1] = np.clip(np.sqrt(ratio) * 255, 0, 255)
    meta[..., 2] = np.clip(np.sqrt(np.clip(real, 0, REAL_MAX_M) / REAL_MAX_M) * 255, 0, 255)
    meta[..., 3] = np.clip(snow / 1.0 * 255, 0, 255)

    OUT.mkdir(parents=True, exist_ok=True)
    BIN_OUT.mkdir(parents=True, exist_ok=True)
    (BIN_OUT / f"{name}.bin").write_bytes(h16.tobytes() + meta.tobytes())
    doc = {
        "$comment": "Written by pipeline/island_abisko.py; do not edit by hand.",
        "cut": name, "n": N, "size_m": SIZE_M, "min_m": round(lo, 4), "max_m": round(hi, 4),
        "lake_m": LAKE_M, "site": SITE, "back_deg": BACK_DEG, "vantage": {"x": vx, "z": vz},
        "near_m": NEAR_M if name == "fells" else None, "rim_km": RIM_KM if name == "fells" else None,
        "real_max_m": REAL_MAX_M, "wind_from_deg": WIND_FROM_DEG, "wind_local_deg": round(wind_local, 2),
        "ice_share": round(float((~land).mean()), 3),
        "layout": "u16le height n*n, then rgba8 n*n: shore distance (x/32 m*127+128), sqrt scale, sqrt real elevation/real_max_m, snow depth m",
        "drawn": "drifts, hummocks, the shore's ridge, the hollow at the tree, the snow on the ice, the shoreline's meander; the true-scale ground's rise is laid back to 0.45 of the DEM's",
        "dataset": {
            "name": "Copernicus DEM GLO-30 Public (COP-DEM_GLO-30-DGED)",
            "tiles": ["Copernicus_DSM_COG_10_N68_00_E018_00_DEM", "Copernicus_DSM_COG_10_N68_00_E019_00_DEM"],
            "licence": "Copernicus DEM licence: GLO-30 is available worldwide free of charge to the general public",
            "notice": "produced using Copernicus WorldDEM-30 (c) DLR e.V. 2010-2014 and (c) Airbus Defence and Space GmbH 2014-2018 provided under COPERNICUS by the European Union and ESA; all rights reserved",
        },
    }
    (OUT / f"{name}.json").write_text(json.dumps(doc, indent=1) + "\n", encoding="utf-8")
    return top, land, doc


def preview(top, land, path):
    gy, gx = np.gradient(top, SIZE_M / (N - 1))
    lx, ly, lz = -0.5, 0.45, -0.74
    nrm = np.sqrt(gx * gx + gy * gy + 1)
    shade = np.clip((-gx * lx + ly - gy * lz) / nrm, 0, 1)
    img = np.dstack([shade * 255] * 3).astype(np.uint8)
    img[~land] = (img[~land] * 0.5 + np.array([70, 50, 20]) * 0.5).astype(np.uint8)
    cv2.imwrite(str(path), cv2.resize(img, (1026, 1026), interpolation=cv2.INTER_AREA))


if __name__ == "__main__":
    ap = argparse.ArgumentParser()
    ap.add_argument("--preview")
    args = ap.parse_args()
    m = mosaic()
    for name in ("shore", "fells"):
        top, land, doc = cut(name, m)
        print(name, "height", doc["min_m"], "to", doc["max_m"], "m; ice share", doc["ice_share"])
        if args.preview:
            preview(top, land, Path(args.preview) / f"cut-{name}.png")
