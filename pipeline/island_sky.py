"""An island's sky map from his photographs: the colours of the sky and of what lies under the horizon, by
compass bearing and elevation, for the island engine's dome (site/src/islands/sky.ts).

    pipeline/.venv/bin/python -m pipeline.island_sky australia [--check]
    pipeline/.venv/bin/python -m pipeline.island_sky high-places [--check]

Writes site/public/_islands/_sky/<island>.png (512 x 256, sRGB, equirectangular: row 0 the zenith, the last row
the nadir, north at the centre column, east to its right as seen from inside the dome) and <island>.json beside it
naming the sources, how each was placed and how sure its bearing is. `--check` also writes <island>-check.png
(the map with each photograph's footprint outlined) into the scratch folder named by $SKY_CHECK_DIR.

How a map is made:
1. Each photograph is a rectilinear frame with an axis bearing, a pitch (or the row its horizon lies on, from
   which the pitch follows) and a horizontal field of view. Every pixel is turned into the direction it saw.
2. Sky: per column, the pixels from the top down to the horizon while they still look like sky (bluish or
   white, bright, not blown, no hard edge: a ridge or a headland stops the walk). Below the horizon: every
   pixel (sea, sand, lake, land). Each frame is cut into bins of about 12 degrees of bearing: a bin's sky gives
   a tint (per channel, the median of the photograph over the physical sky, taken on its darker 30 per cent:
   the blue between the clouds, not the clouds); its ground gives a colour per row of the map (the median).
3. The sun's glow round itself is taken out of each photograph's sky with that photograph's own sun (the
   circumsolar factor of Preetham's model to the power GLOW, which the engine puts back for the island's sun,
   `sky.sunGlow`, default the same 0.6), so frames taken at different minutes agree.
4. The sky is the physical sky for the island's sun (Preetham's model, glow taken out the same way) times the
   tint by bearing, so it deepens toward the zenith as a clear sky does; toward the zenith every bearing's tint
   meets their mean (from 45 degrees up), so the pole has no seam.
5. Bearings no photograph saw take the tint and the ground colours by linear interpolation round the compass
   between the nearest bins either side; the whole map is then softened (about 5 degrees across, 1 up).
6. Under the horizon the colours are the photographs' own (the engine mutes them to air for the background and
   keeps them for the light they give); below a frame's lowest row its last colour carries on, and from -15
   degrees all bearings ease to one darker colour, reached at -60 (looking straight down, no bearing's colour
   reads as a streak).

The physical sky: A. J. Preetham, P. Shirley, B. Smits, "A Practical Analytic Model for Daylight", SIGGRAPH 1999
(the Perez distribution with the paper's turbidity fits; written here from the paper's equations).
"""

from __future__ import annotations

import argparse
import json
import math
import os
from datetime import datetime, timezone
from pathlib import Path

import numpy as np
from PIL import Image

ROOT = Path(__file__).resolve().parent.parent
# the renditions are not in git: from a worktree, point PHOTOS_DIR at the main tree's site/public/photos
PHOTOS = Path(os.environ.get("PHOTOS_DIR") or ROOT / "site" / "public" / "photos")
OUT = ROOT / "site" / "public" / "_islands" / "_sky"
W, H = 512, 256
GLOW = 0.6  # the share of the circumsolar factor taken out (and put back by the engine's default sunGlow)
RAD = math.pi / 180

# ---------------------------------------------------------------------------------------------------------------
# the islands' sources. bearing: the frame's axis, compass degrees; hrow: the horizon's row as a share from the
# top (the visible sea or lake line); hfov: horizontal field of view, degrees; pitch: given only where a thread
# solved it (it is then checked against hrow, and hrow wins, since the colours must sit on the right side of the
# horizon). sure: how well the bearing is known.

ISLANDS = {
    "australia": {
        "place": (-38.664, 143.10405),
        "sun_utc": "2026-03-17T03:21:33Z",
        # the far coast toward Moonlight Head (about 22 km) keeps about a third of its contrast in 005: by Koschmieder
        # some 80 km; the spray over the surf takes it lower near the coast
        "visibility_m": 60000,
        "photos": [
            {
                "id": "australia-20260317-003", "bearing": 292.9, "pitch": -6.5, "hfov": 38.6, "vfov": 27.7, "hrow": 0.281,
                "sure": "solved by the Australia thread (the vantage, the axis and the frame from the stacks): within about 1 degree",
            },
            {
                "id": "australia-20260317-005", "bearing": 128.0, "hfov": 16.2, "hrow": 0.235,
                "sure": "read from the coast: from the clifftop south of the lookout (GPS of his phone, 2 minutes off) the coast runs "
                "away on the left toward Moonlight Head, sea on the right; about 15 degrees either way",
            },
            {
                "id": "australia-20260317-015", "bearing": 205.0, "hfov": 12.8, "hrow": 0.5,
                "sure": "guessed: open sea past a headland on the right, an 80 mm frame from the clifftop an hour later "
                "(place known only to the area); the sea to the south-west, 40 degrees either way",
            },
        ],
    },
    "high-places": {
        "place": (47.56419, 13.65001),
        "sun_utc": "2025-04-28T05:03:24Z",
        "visibility_m": 25000,
        "photos": [
            {
                "id": "hallstatt-apr-20250428-001", "bearing": 192.8, "pitch": 2.3, "vfov": 26.8, "hfov": 41.5, "no_sky": True,
                "sure": "solved by the High places thread (two churches in the frame): within about 1 degree; the frame shows "
                "no sky (the mountains fill its top: what passes the sky test there is lit slope, so its sky is not used), only the lake and its reflection",
            },
            {
                "id": "hallstatt-apr-20250428-003", "bearing": 177.0, "hfov": 42.8, "hrow": 0.752,
                "sure": "from the same tripod 19 minutes earlier, 30 mm: the Evangelical tower stands 16.6 degrees right of the "
                "axis; within about 5 degrees",
            },
            {
                "id": "hallstatt-apr-20250428-005", "bearing": 100.0, "hfov": 19.6, "hrow": 0.6,
                "sure": "guessed: rays over the far shore from the sun above the frame's left edge, 21 minutes after the stack "
                "(sun at bearing 85); 30 degrees either way",
            },
        ],
    },
}

# ---------------------------------------------------------------------------------------------------------------
# colour


def srgb_to_linear(c):
    c = np.asarray(c, dtype=np.float64)
    return np.where(c <= 0.04045, c / 12.92, ((c + 0.055) / 1.055) ** 2.4)


def linear_to_srgb(c):
    c = np.clip(np.asarray(c, dtype=np.float64), 0, 1)
    return np.where(c <= 0.0031308, c * 12.92, 1.055 * c ** (1 / 2.4) - 0.055)


def luminance(rgb):
    return rgb[..., 0] * 0.2126 + rgb[..., 1] * 0.7152 + rgb[..., 2] * 0.0722


# ---------------------------------------------------------------------------------------------------------------
# the sun (the Almanac's low-precision formulae, as site/src/islands/sun.ts)


def sun_position(utc: str, lat: float, lon: float):
    t = datetime.fromisoformat(utc.replace("Z", "+00:00")).astimezone(timezone.utc)
    n = t.timestamp() / 86400 + 2440587.5 - 2451545.0
    L = 280.46 + 0.9856474 * n
    g = (357.528 + 0.9856003 * n) * RAD
    lam = (L + 1.915 * math.sin(g) + 0.02 * math.sin(2 * g)) * RAD
    eps = (23.439 - 0.0000004 * n) * RAD
    ra = math.atan2(math.cos(eps) * math.sin(lam), math.cos(lam))
    dec = math.asin(math.sin(eps) * math.sin(lam))
    gmst = 280.46061837 + 360.98564736629 * n
    ha = (gmst + lon) * RAD - ra
    phi = lat * RAD
    alt = math.asin(math.sin(phi) * math.sin(dec) + math.cos(phi) * math.cos(dec) * math.cos(ha))
    az = math.atan2(-math.sin(ha), math.tan(dec) * math.cos(phi) - math.sin(phi) * math.cos(ha))
    return (az / RAD) % 360, alt / RAD


def direction(bearing_deg, elev_deg):
    """Unit vectors (east, up, north) for arrays of bearings and elevations in degrees."""
    b = np.asarray(bearing_deg) * RAD
    e = np.asarray(elev_deg) * RAD
    return np.stack([np.cos(e) * np.sin(b), np.sin(e), np.cos(e) * np.cos(b)], axis=-1)


# ---------------------------------------------------------------------------------------------------------------
# Preetham, Shirley and Smits 1999


def turbidity_for(visibility_m: float) -> float:
    """Turbidity as the paper defines it, (molecules + haze) / molecules in optical depth at 550 nm: the aerosol
    depth from the meteorological range by Koschmieder (3.912 / V) less the molecules' share, over a 1.2 km layer."""
    v_km = visibility_m / 1000
    tau_r = 0.0973
    tau_a = max(0.0, (3.912 / v_km - 0.01162) * 1.2)
    # held at 2 or more: the paper's fits are for turbidities from 2 (very clear) upward
    return max(2.0, 1 + tau_a / tau_r)


def _perez(theta, gamma, c):
    A, B, C, D, E = c
    ct = np.maximum(np.cos(theta), 0.01)
    return (1 + A * np.exp(B / ct)) * (1 + C * np.exp(D * gamma) + E * np.cos(gamma) ** 2)


def _coeffs(T):
    Y = (0.1787 * T - 1.4630, -0.3554 * T + 0.4275, -0.0227 * T + 5.3251, 0.1206 * T - 2.5771, -0.0670 * T + 0.3703)
    x = (-0.0193 * T - 0.2592, -0.0665 * T + 0.0008, -0.0004 * T + 0.2125, -0.0641 * T - 0.8989, -0.0033 * T + 0.0452)
    y = (-0.0167 * T - 0.2608, -0.0950 * T + 0.0092, -0.0079 * T + 0.2102, -0.0441 * T - 1.6537, -0.0109 * T + 0.0529)
    return Y, x, y


def preetham_rgb(dirs, sun, T):
    """Linear sRGB (relative: the zenith's luminance is 1) of the clear sky in directions `dirs` (..., 3; east, up,
    north) for a sun direction `sun` (3,) and turbidity T. Above the horizon only (below, it is the horizon's)."""
    ts = math.acos(min(1.0, max(-1.0, sun[1])))
    up = np.clip(dirs[..., 1], 0.0, 1.0)
    theta = np.arccos(up)
    gamma = np.arccos(np.clip(dirs @ sun, -1, 1))
    cY, cx, cy = _coeffs(T)
    t3 = np.array([ts ** 3, ts ** 2, ts, 1.0])
    T3 = np.array([T * T, T, 1.0])
    mx = np.array([[0.00166, -0.00375, 0.00209, 0], [-0.02903, 0.06377, -0.03202, 0.00394], [0.11693, -0.21196, 0.06052, 0.25886]])
    my = np.array([[0.00275, -0.00610, 0.00317, 0], [-0.04214, 0.08970, -0.04153, 0.00516], [0.15346, -0.26756, 0.06670, 0.26688]])
    xz = T3 @ mx @ t3
    yz = T3 @ my @ t3
    Yv = _perez(theta, gamma, cY) / _perez(0.0, ts, cY)
    xv = xz * _perez(theta, gamma, cx) / _perez(0.0, ts, cx)
    yv = yz * _perez(theta, gamma, cy) / _perez(0.0, ts, cy)
    X = xv / yv * Yv
    Z = (1 - xv - yv) / yv * Yv
    r = 3.2406 * X - 1.5372 * Yv - 0.4986 * Z
    g = -0.9689 * X + 1.8758 * Yv + 0.0415 * Z
    b = 0.0557 * X - 0.2040 * Yv + 1.0570 * Z
    return np.maximum(np.stack([r, g, b], axis=-1), 1e-4)


def glow_factor(dirs, sun, T):
    """The circumsolar part of the Perez luminance, (1 + C e^(D gamma) + E cos^2 gamma), over its value at 90 degrees
    from the sun. The engine computes the same (sky.ts, glowFactor)."""
    _, _, C, D, E = _coeffs(T)[0]
    gamma = np.arccos(np.clip(dirs @ sun, -1, 1))
    return (1 + C * np.exp(D * gamma) + E * np.cos(gamma) ** 2) / (1 + C * math.exp(D * math.pi / 2))


# ---------------------------------------------------------------------------------------------------------------
# a photograph's pixels as directions


def frame_directions(w, h, bearing, pitch, hfov, vfov):
    tx = math.tan(hfov * RAD / 2)
    ty = math.tan(vfov * RAD / 2)
    b, p = bearing * RAD, pitch * RAD
    f = np.array([math.cos(p) * math.sin(b), math.sin(p), math.cos(p) * math.cos(b)])
    r = np.array([math.cos(b), 0.0, -math.sin(b)])
    u = np.cross(r, f)  # up in the frame (east x up x north is right-handed with up = r x f)
    if u[1] < 0:
        u = -u
    xs = ((np.arange(w) + 0.5) / w * 2 - 1) * tx
    ys = (1 - (np.arange(h) + 0.5) / h * 2) * ty
    d = f[None, None, :] + xs[None, :, None] * r[None, None, :] + ys[:, None, None] * u[None, None, :]
    d /= np.linalg.norm(d, axis=-1, keepdims=True)
    return d


def to_bearing_elev(d):
    return (np.degrees(np.arctan2(d[..., 0], d[..., 2])) % 360, np.degrees(np.arcsin(np.clip(d[..., 1], -1, 1))))


def map_cells(bearing, elev):
    """Map column and row for bearings and elevations (north at the centre column, row 0 the zenith)."""
    b = (bearing + 180) % 360 - 180
    col = np.clip(((b / 360 + 0.5) * W).astype(int), 0, W - 1)
    row = np.clip(((0.5 - elev / 180) * H).astype(int), 0, H - 1)
    return col, row


def map_directions():
    cols = (np.arange(W) + 0.5) / W
    rows = (np.arange(H) + 0.5) / H
    bearing = (cols - 0.5) * 360
    elev = (0.5 - rows) * 180
    B, E = np.meshgrid(bearing, elev)
    return B, E, direction(B, E)


def sample_photo(src, sun_dir_photo, T):
    """A photograph's sky and ground pixels: bearings, elevations and colours (linear, the sun's glow taken out)."""
    path = PHOTOS / src["id"] / "1440.webp"
    im = Image.open(path).convert("RGB")
    lin = srgb_to_linear(np.asarray(im, dtype=np.float64) / 255)
    h, w = lin.shape[:2]
    hfov = src["hfov"]
    vfov = src.get("vfov") or 2 * math.degrees(math.atan(math.tan(hfov * RAD / 2) * h / w))
    note = {}
    if "hrow" in src:
        # the pitch at which the horizon (elevation 0) lies on that row at the frame's centre column
        pitch = -math.degrees(math.atan((0.5 - src["hrow"]) * 2 * math.tan(vfov * RAD / 2)))
        note["pitch_from_horizon_row"] = round(pitch, 2)
        if src.get("pitch") is not None:
            note["pitch_solved"] = src["pitch"]
    else:
        pitch = src["pitch"]
    d = frame_directions(w, h, src["bearing"], pitch, hfov, vfov)
    bear, elev = to_bearing_elev(d)
    lum = luminance(lin)
    # the sky: per column from the top while it looks like sky and no hard edge comes; blown pixels are left out
    skyish = (lin[..., 2] >= 0.9 * lin[..., 0]) & (lum >= 0.22) & (lin[..., 1] <= 1.25 * lin[..., 2] + 0.02)
    sm = np.copy(lum)
    sm[1:-1] = (lum[:-2] + lum[1:-1] + lum[2:]) / 3
    edge = np.zeros_like(lum, dtype=bool)
    edge[2:] = np.abs(sm[2:] - sm[:-2]) > 0.09
    stop = (elev <= 0) | ~skyish | edge
    stop[:3] &= ~edge[:3]
    sky = np.cumsum(stop, axis=0) == 0
    sky &= lin.max(axis=-1) < 0.97
    ground = elev < 0
    deglowed = lin / (glow_factor(d, sun_dir_photo, T) ** GLOW)[..., None]
    note.update({"pitch_used": round(pitch, 2), "vfov": round(vfov, 2), "sky_px": int(sky.sum()), "ground_px": int(ground.sum())})
    return note, (bear[sky], elev[sky], deglowed[sky]), (bear[ground], elev[ground], deglowed[ground]), (bear, elev)


def ang(a, b):
    """Signed difference a - b in degrees, in (-180, 180]."""
    return (np.asarray(a) - b + 180) % 360 - 180


def round_interp(anchor_bearings, anchor_values, bearings):
    """Linear interpolation round the compass between anchors (values: n x ...), at `bearings`."""
    order = np.argsort(anchor_bearings)
    ab = np.asarray(anchor_bearings, dtype=np.float64)[order]
    av = np.asarray(anchor_values)[order]
    n = len(ab)
    out = np.zeros((len(bearings),) + av.shape[1:])
    for i, b in enumerate(bearings):
        if n == 1:
            out[i] = av[0]
            continue
        k = np.searchsorted(ab, b % 360)
        lo, hi = (k - 1) % n, k % n
        span = (ab[hi] - ab[lo]) % 360 or 360
        t = ((b - ab[lo]) % 360) / span
        out[i] = av[lo] * (1 - t) + av[hi] * t
    return out


def blur(m, sx_deg, sy_deg):
    """Gaussian softening, wrapping round the compass, clamped at the poles."""
    def kern(s_px):
        n = max(1, int(3 * s_px))
        k = np.exp(-0.5 * (np.arange(-n, n + 1) / max(s_px, 1e-6)) ** 2)
        return k / k.sum(), n

    kx, nx = kern(sx_deg / 360 * W)
    ky, ny = kern(sy_deg / 180 * H)
    out = np.zeros_like(m)
    for i, k in enumerate(kx):
        out += k * np.roll(m, i - nx, axis=1)
    pad = np.concatenate([np.repeat(out[:1], ny, axis=0), out, np.repeat(out[-1:], ny, axis=0)], axis=0)
    res = np.zeros_like(m)
    for i, k in enumerate(ky):
        res += k * pad[i : i + H]
    return res


def build(name: str, check_dir: str | None):
    spec = ISLANDS[name]
    lat, lon = spec["place"]
    T = turbidity_for(spec["visibility_m"])
    az, alt = sun_position(spec["sun_utc"], lat, lon)
    sun = direction(az, alt)
    B, E, D = map_directions()
    bearings = B[0] % 360
    rows_below = E[H // 2 :, 0]
    # the physical sky for the island's sun, with the glow the engine puts back taken out
    Pdg = preetham_rgb(D, sun, T) / (glow_factor(D, sun, T) ** GLOW)[..., None]
    sky_anchor_b, sky_anchor_k = [], []
    gr_anchor_b, gr_anchor_p = [], []
    footprint = np.zeros((H, W), dtype=bool)
    sources = []
    BIN = 12.0  # degrees of bearing per anchor
    for src in spec["photos"]:
        utc = photo_utc(src["id"]) or spec["sun_utc"]
        paz, palt = sun_position(utc, lat, lon)
        note, skyp, grp, (fb, fe) = sample_photo(src, direction(paz, palt), T)
        col, row = map_cells(fb, fe)
        footprint[row, col] = True
        lo = float(np.min(ang(fb, src["bearing"])))
        hi = float(np.max(ang(fb, src["bearing"])))
        nb = max(1, int(round((hi - lo) / BIN)))
        edges = np.linspace(lo, hi, nb + 1)
        anchors = []
        for i in range(nb):
            centre = (src["bearing"] + (edges[i] + edges[i + 1]) / 2) % 360
            # the sky's tint: per channel, the median of the photograph over the physical sky in its cells
            sb, se, sv = skyp
            m = (ang(sb, src["bearing"]) >= edges[i]) & (ang(sb, src["bearing"]) <= edges[i + 1])
            if m.sum() > 400 and not src.get("no_sky"):
                # the blue between the clouds: the darker 30 per cent of the bin's sky
                lm = luminance(sv[m])
                keep = lm <= np.percentile(lm, 30)
                c, r = map_cells(sb[m][keep], se[m][keep])
                k = np.median(sv[m][keep] / Pdg[r, c], axis=0)
                sky_anchor_b.append(centre)
                sky_anchor_k.append(k)
                anchors.append(("sky", round(centre, 1), [round(x, 3) for x in k]))
            # under the horizon: the median colour per row of the map, carried down past the frame's bottom
            gb, ge, gv = grp
            m = (ang(gb, src["bearing"]) >= edges[i]) & (ang(gb, src["bearing"]) <= edges[i + 1])
            if m.sum() > 400:
                _, r = map_cells(gb[m], ge[m])
                prof = np.full((H // 2, 3), np.nan)
                for rr in np.unique(r):
                    sel = r == rr
                    if sel.sum() > 20:
                        prof[rr - H // 2] = np.median(gv[m][sel], axis=0)
                seen = np.flatnonzero(~np.isnan(prof[:, 0]))
                if len(seen):
                    prof[: seen.min()] = prof[seen.min()]
                    prof[seen.max() + 1 :] = prof[seen.max()]
                    for rr in range(seen.min(), seen.max() + 1):
                        if np.isnan(prof[rr, 0]):
                            prof[rr] = prof[rr - 1]
                    gr_anchor_b.append(centre)
                    gr_anchor_p.append(prof)
        sources.append({**src, "utc": utc, "sun": [round(paz, 1), round(palt, 1)], **note, "anchors": anchors})
        print(f"  {src['id']}: {note} anchors {len(anchors)}")
    if not sky_anchor_b:
        raise SystemExit(f"{name}: no photograph shows sky")

    # ---- the sky: the physical sky times the photographs' tint, the tint carried round the compass; to the
    # zenith every bearing meets one tint
    K = round_interp(sky_anchor_b, sky_anchor_k, bearings)
    Kmean = np.mean(K, axis=0)
    sky = np.zeros((H // 2, W, 3))
    for r in range(H // 2):
        t = np.clip((E[r, 0] - 45) / 45, 0, 1)
        t = t * t * (3 - 2 * t)
        sky[r] = (K * (1 - t) + Kmean * t) * Pdg[r]
    # ---- under the horizon: each anchor's profile carried round the compass; toward the nadir one colour
    G = round_interp(gr_anchor_b, gr_anchor_p, bearings)  # W x rows x 3
    G = np.transpose(G, (1, 0, 2))
    nadir = np.mean(G[-1], axis=0) * 0.75
    for r in range(H // 2):
        t = np.clip((-rows_below[r] - 15) / 45, 0, 1)
        t = t * t * (3 - 2 * t)
        G[r] = G[r] * (1 - t) + nadir * t
    full = np.concatenate([sky, G], axis=0)
    full = blur(full, 5.0, 1.0)
    full[0] = full[0].mean(axis=0)
    full[-1] = full[-1].mean(axis=0)

    OUT.mkdir(parents=True, exist_ok=True)
    png = OUT / f"{name}.png"
    Image.fromarray((linear_to_srgb(full) * 255 + 0.5).astype(np.uint8)).save(png, optimize=True)
    clipped = int((full > 1).any(axis=-1).sum())
    meta = {
        "$comment": "Written by pipeline/island_sky.py; do not edit by hand. The engine's sky dome (site/src/islands/sky.ts) reads it.",
        "island": name,
        "map": f"{name}.png",
        "layout": "equirectangular 512 x 256, sRGB; row 0 the zenith, the last row the nadir; north at the centre column, east to its right",
        "what": "the sky's colours above the horizon with the sun's glow taken out (circumsolar factor to the power glow_removed); "
        "under the horizon the photographs' own colours (sea, sand, lake, land), unmuted",
        "glow_removed": GLOW,
        "turbidity": round(T, 3),
        "visibility_m": spec["visibility_m"],
        "sun": {"utc": spec["sun_utc"], "azimuth": round(az, 2), "altitude": round(alt, 2)},
        "model": "Preetham, Shirley, Smits 1999, A Practical Analytic Model for Daylight (SIGGRAPH)",
        "sources": sources,
        "cells_over_one": clipped,
    }
    (OUT / f"{name}.json").write_text(json.dumps(meta, indent=2) + "\n")
    print(f"wrote {png} ({png.stat().st_size} bytes), turbidity {T:.2f}, sun {az:.1f}/{alt:.1f}, cells over 1: {clipped}")
    if check_dir:
        chk = (linear_to_srgb(full) * 255).astype(np.uint8)
        edge = footprint & ~(np.roll(footprint, 1, 0) & np.roll(footprint, -1, 0) & np.roll(footprint, 1, 1) & np.roll(footprint, -1, 1))
        chk[edge] = [255, 0, 0]
        chk[H // 2] = [0, 0, 0]
        Image.fromarray(chk).resize((W * 2, H * 2), Image.NEAREST).save(Path(check_dir) / f"{name}-check.png")


_CONTENT = None


def photo_utc(pid: str) -> str | None:
    global _CONTENT
    if _CONTENT is None:
        doc = json.loads((ROOT / "content" / "photography" / "content.json").read_text())
        items = doc["photos"] if isinstance(doc, dict) and "photos" in doc else doc
        _CONTENT = {it["id"]: it for it in (items.values() if isinstance(items, dict) else items)}
    it = _CONTENT.get(pid)
    t = (it or {}).get("time", {}).get("corrected_utc")
    return t


def main():
    ap = argparse.ArgumentParser(description=__doc__.split("\n")[0])
    ap.add_argument("island", choices=sorted(ISLANDS))
    ap.add_argument("--check", action="store_true")
    a = ap.parse_args()
    build(a.island, os.environ.get("SKY_CHECK_DIR") if a.check else None)


if __name__ == "__main__":
    main()
