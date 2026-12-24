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
        # which bearings look out over open sea (the rest over land): the coast's line, from the lookout cut's open
        # edge (+z faces bearing 220, the coast runs along x, 130 and 310) and his frames: in 003 the far coast
        # meets the horizon 0.12 of the frame right of its axis (297.5); in 005 the coast runs away on the left of
        # its axis (128); past 297.5 the far coast's cliffs stand over the horizon with the sea in front of them
        # to about 312, where the frame's own cliff closes it. Within about 5 degrees at 312, about 15 at 128.
        "sea": [127.0, 312.0],
        # Round three (Jack, 8 October, of screenshots 02 and 03, wanted blue the whole way round): his water under the horizon at every bearing, not his heath through the air over the land's arc
        # (which the engine's air muted to grey from the opening view), so the surround is the blue he liked from the
        # land side at every azimuth. The arc above stays the record of where the sea is; `sea_all_round` sets it aside here.
        "band": "sea",
        "sea_all_round": True,
        # his sea in the first two map rows (0.70 degrees each) under the horizon, as his cover shows it over the open
        # sea (the frame's left 18 per cent, foam left out, the mean in linear light): palest at the horizon, the salt
        # haze, then the deep blue a degree down; the rows below stay the pooled darker 40 per cent. The pool had put
        # its darkest blue on the horizon itself, which from low over the slab read as a dark stripe under the sky.
        "sea_top_srgb": [[107, 156, 196], [47, 124, 173]],
        # and the engine's air under the band (sky.ts AIR) a clear sky blue at every bearing: the sky 12 degrees up
        # (his cover's blue between the clouds, carried round) half way to his sea 6 degrees down, at 0.9 of its
        # saturation; the default (the haze just over the horizon, a third toward the band, at 0.6) was the grey of
        # screenshot 03 toward the sun's side
        "air_under": {"from_band": 0.5, "sat": 0.9, "haze_at": 12.0, "band_at": 6.0},
        "clouds": "australia-20260317-003",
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
        # its thread's air (about 20 km: the far shore's mountains keep their shape but go blue)
        "visibility_m": 20000,
        # for this island he asked for blues and pale greens. The sky by elevation is his phone frame's own
        # (002, the clear pale blue over the Dachstein's shoulder, 12 to 23 degrees up) at every bearing; under what
        # it saw, its lowest colour carried down with the clear sky's own brightening toward the horizon (at most
        # `lift`) and `haze` of its grey at the horizon, none from `haze_to` degrees up; over it the model's
        # deepening to the zenith. The dawn's warmth only as a band low toward the sun's bearing: the clear sky's
        # colour toward the sun over its colour away from it, kept to the lowest degrees (e^(-elevation / band)),
        # its brightening held to `warm` times, and the engine puts back `sun_glow` of the circumsolar factor (not 0.6: a broad cream aureole)
        # Round three (Jack, 8 October, asked for the same blue sky on High Places; of Australia, for blue the whole way round): `all_round`, one sky at every
        # bearing, his phone frame's clear dawn blue by elevation and the clear sky's own deepening above it, with no
        # warm band toward the sun's bearing; under the horizon the same sky (`under_sky`: mirrored, as the still lake
        # gives it back), so from the orbit the surround is one sky blue all round and the horizon is no line.
        "sky_profile": {"from": "hallstatt-apr-20250428-002", "lift": 1.12, "haze": 0.18, "haze_to": 8.0, "band": 3.0, "warm": 1.25, "all_round": True},
        "sun_glow": 0.1,
        "under_sky": "mirror",
        # (before round three, under the horizon: his lake's blue water, with a breath of all of it, the lit slope's
        # light greens; still computed, and replaced by `under_sky`)
        "lake_blue": 0.85,
        "lake_haze": True,
        # the engine's air under the horizon (sky.ts AIR): the sky blue read 20 degrees up (the deepest his frame saw),
        # none of the band's paler blue, at full saturation
        "air_under": {"from_band": 0.0, "sat": 1.0, "haze_at": 20.0, "band_at": 6.0},
        # the sky's hue from his phone's frame at 04:41 (the clear sky the D7500's frames burn to white or grey), by
        # elevation as it saw it; the physical sky for the sun at 07:03 gives the shape and the warmth toward the
        # sun's bearing, where no frame of his tints it
        "photos": [
            {
                "id": "hallstatt-apr-20250428-001", "bearing": 192.8, "pitch": 2.3, "vfov": 26.8, "hfov": 41.5, "no_sky": True,
                "sure": "solved by the High places thread (two churches in the frame): within about 1 degree; the frame shows "
                "no sky (the mountains fill its top: what passes the sky test there is lit slope, so its sky is not used), only the lake and its reflection",
            },
            {
                "id": "hallstatt-apr-20250428-003", "bearing": 177.0, "hfov": 42.8, "hrow": 0.752, "no_sky": True,
                "sure": "from the same tripod 19 minutes earlier, 30 mm: the Evangelical tower stands 16.6 degrees right of the "
                "axis; within about 5 degrees. Its sky is the morning haze over the mountains washed to white (taken as a "
                "tint it read as mauve), so only its lake is used",
            },
            {
                "id": "hallstatt-apr-20250428-002", "bearing": 184.0, "hfov": 53.0, "vfov": 67.3, "hrow": 0.345, "no_ground": True,
                "sure": "his phone on the same tripod at 04:41 (portrait, the 26 mm-equivalent lens: 53 by 67 degrees); the "
                "Evangelical tower 0.18 of the frame right of its axis puts the axis 9 degrees left of 001's tower; within "
                "about 8 degrees. The clear dawn sky over the Dachstein's shoulder; the arm and the camera are below the horizon",
            },
            {
                "id": "hallstatt-apr-20250428-005", "bearing": 100.0, "hfov": 19.6, "hrow": 0.6,
                "sure": "guessed: rays over the far shore from the sun above the frame's left edge, 21 minutes after the stack "
                "(sun at bearing 85); 30 degrees either way. Its sky is the glare beside the sun, grey: neither its sky nor its "
                "dark backlit lake is used", "no_ground": True, "no_sky": True,
            },
        ],
    },
}

# Australia with its land's horizon in haze (Jack, 9 October, of screenshot 07: the far blue line of the horizon showed through the land). The slab's mainland is a strip 30 to 140 m deep behind the brink, so from over the
# clifftop or along it the land's skyline is the slab's back edge (or its end), and behind it the dome's sea band with its
# darker line 1.4 to 2.1 degrees down: the horizon seems to run through the hills. Where land truly lies under the
# horizon (the complement of the sea's arc: from 312, where his 003's own cliff closes the sea in front of the far
# coast, clockwise to 127, where the coast leaves the horizon in his 005; from 297.5 to 312 his far cliffs stand over
# the horizon with the sea in front of them, so the sea stays under it there), the band
# is the sky as still air gives it back (d degrees down the sky d degrees up, as `under_sky: mirror` does) at the horizon,
# easing into his sea by `depth` degrees down, so no line shows there and the land's skyline stands against haze. Over the
# sea's arc, and from `depth` down at every bearing (the engine's air reads its colour 6 degrees down, the orbit's
# surround is the air), the map is the default's. Served beside it as australia-hinterland.png, by address
# (?hinterland=haze, australia/def.ts).
ISLANDS["australia-hinterland"] = {
    **ISLANDS["australia"],
    "land_band": {"arc": [312.0, 127.0], "ease": 5.0, "depth": 4.5},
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


CLOUD_LAND = (0.8, 0.6, 1.0)  # degrees: land over the horizon from which a column's clouds fade, over how much, eased across
BAND_DEPTH = 10.0  # degrees under the horizon the photographs' sea or land is written to; the engine eases it into air
EYE = 300.0  # metres: the eye's height for the haze over far land (the orbit's, over the shore; from his lookout's
# 50 m the land under the horizon is behind him)


def arc_share(bearings, arc, ease):
    """1 inside the arc (clockwise from arc[0] to arc[1]), 0 outside, eased over `ease` degrees either side of each end."""
    lo, hi = arc
    span = (hi - lo) % 360
    into = (np.asarray(bearings) - lo) % 360
    t = np.minimum(into, span - into)
    t = np.where(into > span, -np.minimum(into - span, 360 - into), t)
    x = np.clip((t + ease) / (2 * ease), 0, 1)
    return x * x * (3 - 2 * x)


def sea_share(bearings, sea):
    """1 over open sea, 0 over land, eased over 3 degrees either side of each end of the sea's arc."""
    if not sea:
        return np.ones_like(bearings, dtype=np.float64)
    lo, hi = sea
    span = (hi - lo) % 360
    into = (np.asarray(bearings) - lo) % 360  # degrees past the arc's start, clockwise
    t = np.minimum(into, span - into)  # distance inside the arc to its nearer end (negative outside, by wrap)
    t = np.where(into > span, -np.minimum(into - span, 360 - into), t)
    x = np.clip((t + 3) / 6, 0, 1)
    return x * x * (3 - 2 * x)


def ground_pixels(src, lin, d):
    """The photograph's pixels under the horizon, sorted into water (blue over red, not whitewater) and land
    (vegetation and rock); `lake` takes every pixel (a mirror of its shores)."""
    bear, elev = to_bearing_elev(d)
    lum = luminance(lin)
    under = elev < 0
    water = under & (lin[..., 2] > 1.15 * lin[..., 0]) & (lum < 0.6)
    land = under & (lin[..., 1] > 1.1 * lin[..., 2]) & (lin[..., 1] >= 0.85 * lin[..., 0])
    return bear, elev, under, water, land


def row_profile(elev, cols, pct, rows):
    """Per map row under the horizon (0 .. rows-1): the `pct` percentile (None: the median) of the colours `cols`
    whose elevation falls in it; NaN where none."""
    _, r = map_cells(np.zeros_like(elev), elev)
    out = np.full((rows, 3), np.nan)
    for rr in np.unique(r):
        k = rr - H // 2
        if k < 0 or k >= rows:
            continue
        sel = r == rr
        if sel.sum() > 20:
            out[k] = np.median(cols[sel], axis=0) if pct is None else np.percentile(cols[sel], pct, axis=0)
    return out


def carry(prof):
    """Fill a profile's gaps: above its first row with that row, below its last with that, between with the one above."""
    seen = np.flatnonzero(~np.isnan(prof[:, 0]))
    if not len(seen):
        return None
    prof = prof.copy()
    prof[: seen.min()] = prof[seen.min()]
    prof[seen.max() + 1 :] = prof[seen.max()]
    for rr in range(seen.min(), seen.max() + 1):
        if np.isnan(prof[rr, 0]):
            prof[rr] = prof[rr - 1]
    return prof


def frame_pitch(src, w, h):
    hfov = src["hfov"]
    vfov = src.get("vfov") or 2 * math.degrees(math.atan(math.tan(hfov * RAD / 2) * h / w))
    if "hrow" in src:
        pitch = -math.degrees(math.atan((0.5 - src["hrow"]) * 2 * math.tan(vfov * RAD / 2)))
    else:
        pitch = src["pitch"]
    return pitch, vfov


def clouds_patch(src, check_dir, out_png):
    """His frame's clouds, cut from its sky and laid out by bearing and elevation (RGBA: the photograph's own
    colour, and how much of it is cloud), for the engine to draw over the dome. Returns the patch's place."""
    im = Image.open(PHOTOS / src["id"] / "1440.webp").convert("RGB")
    srgb = np.asarray(im, dtype=np.float64) / 255
    lin = srgb_to_linear(srgb)
    h, w = lin.shape[:2]
    pitch, vfov = frame_pitch(src, w, h)
    d = frame_directions(w, h, src["bearing"], pitch, src["hfov"], vfov)
    _, elev = to_bearing_elev(d)
    lum = luminance(lin)
    # the sky, per column from the top while it is bluish or white and above the horizon (the cliffs and the far
    # coast stop it); clouds pass, rock and heath do not
    skyish = (lin[..., 2] >= 0.85 * lin[..., 0]) & (lum >= 0.15) & (elev > 0.25)
    sky = np.cumsum(~skyish, axis=0) == 0
    # the clear sky's brightness per row (its darker fifth: the blue between clouds), and the clouds' brightest
    clear = np.full(h, np.nan)
    for r in range(h):
        v = lum[r][sky[r]]
        if v.size > 30:
            clear[r] = np.percentile(v, 20)
    rows = np.flatnonzero(~np.isnan(clear))
    clear = np.interp(np.arange(h), rows, clear[rows])
    top = np.percentile(lum[sky], 99.5)
    # how far a pixel stands from the clear sky toward white, and how far it has lost the sky's blue
    a_l = (lum - clear[:, None]) / np.maximum(top - clear[:, None], 1e-3)
    sat = (lin.max(axis=-1) - lin.min(axis=-1)) / np.maximum(lin.max(axis=-1), 1e-3)
    sat_clear = np.percentile(sat[sky], 80)
    a_s = 1 - sat / max(sat_clear, 1e-3)
    # only what is clearly cloud: a half-cloudy pixel of his sky beside the dome's own sky reads as a blotch
    a = np.clip((np.minimum(a_l * 1.6, a_s * 1.4) - 0.1) / 0.5, 0, 1)
    a = a * a * (3 - 2 * a)
    a[~sky] = 0
    # soft: about a fifth of a degree
    k = np.exp(-0.5 * (np.arange(-8, 9) / 3.0) ** 2)
    k /= k.sum()
    for ax in (0, 1):
        a = sum(kk * np.roll(a, i - 8, axis=ax) for i, kk in enumerate(k))
    a[~sky] = 0
    # the cloud's own share, kept for the unmixing below: the fades that follow say where his clouds are shown, not
    # how much of a pixel is cloud (unmixed by a faded share, a cloud's edge blew to white in blocks)
    a_cloud = a.copy()
    # eased away from his cliffs and headlands over about half a degree: the model's cliff stands elsewhere in
    # the window, and his cliff's outline cut into the clouds would show as a slope in an open sky
    land = (~sky & (elev > 0.3)).astype(np.float64)
    k2 = np.exp(-0.5 * (np.arange(-40, 41) / 14.0) ** 2)
    k2 /= k2.sum()
    for ax in (0, 1):
        pad = np.pad(land, [(40, 40) if i == ax else (0, 0) for i in (0, 1)], mode="edge")
        land = sum(kk * np.take(pad, np.arange(i, i + land.shape[ax]), axis=ax) for i, kk in enumerate(k2))
    a *= np.clip(1 - 3 * land, 0, 1)
    # and gone from the columns where his land stands over the horizon (his cliff, his far coast's cliffs): a cloud
    # there is cut along their outline, and in the dome, where no cliff stands in front of it, that cut reads as a
    # cloud smeared into a wedge with a ruled edge. Per column, the elevation the sky's walk stopped at; over
    # CLOUD_LAND[0] degrees of it the column's clouds fade out by CLOUD_LAND[1], eased across about CLOUD_LAND[2]
    # degrees of bearing so no cloud ends in a vertical line
    stop = np.argmax(~sky, axis=0)
    stop_el = np.where((~sky).any(axis=0), elev[stop, np.arange(w)], -90.0)
    keep = np.clip(1 - (stop_el - CLOUD_LAND[0]) / CLOUD_LAND[1], 0, 1)
    sg = CLOUD_LAND[2] * w / src["hfov"]
    kc = np.exp(-0.5 * (np.arange(-int(3 * sg), int(3 * sg) + 1) / sg) ** 2)
    kc /= kc.sum()
    keep = np.convolve(np.pad(keep, len(kc) // 2, mode="edge"), kc, mode="valid")
    a *= keep[None, :]
    print(f"  clouds: columns behind his land {(keep < 0.5).mean():.2f} of the frame")
    print(f"  clouds: the frame's left third, cloud over half: {(a[:, : w // 3][sky[:, : w // 3]] > 0.5).mean():.2f}")
    # the patch: bearings across the frame, elevations from the horizon to its top edge, at the frame's own scale
    half = src["hfov"] / 2
    b0, b1 = src["bearing"] - half, src["bearing"] + half
    e1 = float(elev[0].min())
    ppd = w / src["hfov"]
    pw, ph = int(round(src["hfov"] * ppd)), int(round(e1 * ppd))
    pb = b0 + (np.arange(pw) + 0.5) / pw * (b1 - b0)
    pe = e1 * (1 - (np.arange(ph) + 0.5) / ph)
    PB, PE = np.meshgrid(pb, pe)
    D = direction(PB, PE)
    bb, p = src["bearing"] * RAD, pitch * RAD
    f = np.array([math.cos(p) * math.sin(bb), math.sin(p), math.cos(p) * math.cos(bb)])
    rgt = np.array([math.cos(bb), 0.0, -math.sin(bb)])
    up = np.cross(rgt, f)
    if up[1] < 0:
        up = -up
    z = D @ f
    x = (D @ rgt) / z / math.tan(src["hfov"] * RAD / 2)
    y = (D @ up) / z / math.tan(vfov * RAD / 2)
    px = np.clip(((x + 1) / 2 * w).astype(int), 0, w - 1)
    py = np.clip(((1 - y) / 2 * h).astype(int), 0, h - 1)
    inside = (np.abs(x) <= 1) & (np.abs(y) <= 1)
    # the cloud's own brightness, his clear sky in that row taken out of it (L = a cloud + (1 - a) sky), in one
    # colour: the mean of his thickest cloud. Taken per channel the unmixing fringes the edges with colour; as his
    # pixel it halos them with his blue where it differs from the dome's
    tint = np.mean(lin[sky & (a > 0.9)], axis=0) if (sky & (a > 0.9)).sum() > 50 else np.array([1.0, 1.0, 1.0])
    tint = tint / max(luminance(tint), 1e-3)
    own_l = np.clip((lum - (1 - a_cloud) * clear[:, None]) / np.maximum(a_cloud, 0.25), 0, 1 / tint.max())
    own = own_l[..., None] * tint[None, None, :]
    rgb = linear_to_srgb(own[py, px])
    alpha = np.where(inside, a[py, px], 0)
    # fade at the patch's edges (the frame's sides and top: no cloud is cut by a line)
    def ease(t):
        t = np.clip(t, 0, 1)
        return t * t * (3 - 2 * t)
    alpha *= ease((PB - b0) / 3) * ease((b1 - PB) / 3) * ease((e1 - PE) / 1.2) * ease((PE - 0.3) / 0.6)
    # opaque, the colour over the cloud's share (as grey): a browser reads a PNG's alpha through a canvas that
    # stores colour premultiplied in 8 bits, and a faint cloud's colour came back in rainbow steps
    col = (rgb * 255).round().clip(0, 255)
    col = np.where(alpha[..., None] > 0, col, 0)
    out = np.concatenate([col, np.repeat((alpha * 255).round().clip(0, 255)[..., None], 3, axis=-1)], axis=0).astype(np.uint8)
    Image.fromarray(out, "RGB").save(out_png, optimize=True)
    if check_dir:
        chk = (srgb * 255).astype(np.uint8).copy()
        chk[..., 0] = np.maximum(chk[..., 0], (a * 255).astype(np.uint8))
        Image.fromarray(chk).save(Path(check_dir) / f"{src['id']}-clouds-check.png")
    cover = float((alpha > 0.5).mean())
    print(f"  clouds from {src['id']}: patch {pw} x {ph}, bearings {b0:.1f} to {b1:.1f}, up to {e1:.2f} degrees, cloud over half: {cover:.2f}")
    return {"bearing": [round(b0, 3), round(b1, 3)], "elevation": [0.0, round(e1, 3)], "size": [pw, ph], "layout": "stacked",
            "cloud_share": round(cover, 3)}


def sky_from_profile(sky, prof_sky, sp, D, sun, T, bearings, sun_az):
    """The sky by elevation from one photograph of clear sky, at every bearing (see the island's `sky_profile`)."""
    NB = H // 2
    rows = (0.5 - (np.arange(NB) + 0.5) / H) * 180  # each row's elevation, the zenith's first
    _, pe, pv = prof_sky
    prof = np.full((NB, 3), np.nan)
    for r in range(NB):
        sel = np.abs(pe - rows[r]) <= 90 / H
        if sel.sum() > 200:
            prof[r] = np.median(pv[sel], axis=0)
    seen = np.flatnonzero(~np.isnan(prof[:, 0]))
    r_hi, r_lo = int(seen.min()), int(seen.max())
    for r in range(r_hi, r_lo + 1):
        if np.isnan(prof[r, 0]):
            prof[r] = prof[r - 1]
    # the clear sky away from the sun (more than 90 degrees of bearing from it): its luminance per row
    away = np.abs((bearings - sun_az + 180) % 360 - 180) > 90
    P = preetham_rgb(D, sun, T)[:NB]
    Pa = np.median(P[:, away], axis=1)  # per row, rgb
    La = luminance(Pa)
    for r in range(r_lo + 1, NB):
        c = prof[r_lo] * min(sp["lift"], La[r] / La[r_lo])
        hz = sp["haze"] * float(np.clip(1 - rows[r] / sp["haze_to"], 0, 1))
        prof[r] = c * (1 - hz) + luminance(c) * hz
    out = np.empty_like(sky)
    if sp.get("all_round"):
        # one sky at every bearing: over what it saw, the clear sky's own deepening away from the sun (the median of
        # the model over the bearings more than 90 degrees from it, glow out) brought to the profile's colour at its
        # top, the same in every column; no warmth toward the sun's bearing (the engine's glow is the sun's only cue)
        Pd = Pa / (glow_factor(D, sun, T)[:NB, away].mean(axis=1) ** GLOW)[:, None]
        prof[:r_hi] = Pd[:r_hi] * (prof[r_hi] / Pd[r_hi])
        out[:] = prof[:, None, :]
        print(f"  sky all round from {sp['from']}: seen {rows[r_lo]:.1f} to {rows[r_hi]:.1f} degrees; zenith "
              f"{np.round(linear_to_srgb(np.clip(prof[0], 0, 1)) * 255)}, at 20 {np.round(linear_to_srgb(np.clip(prof[int((90 - 20) / 180 * H)], 0, 1)) * 255)}, "
              f"horizon {np.round(linear_to_srgb(np.clip(prof[-1], 0, 1)) * 255)}")
        return out
    # over what it saw: the map's own sky (the model's deepening) brought to the profile's colour at its top
    k = prof[r_hi] / np.mean(sky[r_hi], axis=0)
    out[:r_hi] = sky[:r_hi] * k
    out[r_hi:] = prof[r_hi:, None, :]
    # (the profile over what it saw, for the warm band's brightness below: left NaN there, the band's weight of
    # nought times NaN was NaN, and every row above the frame's top came out black, 8 October)
    prof[:r_hi] = np.mean(out[:r_hi], axis=1)
    # the dawn's warmth low toward the sun only: there the sky eases to the clear sky's own colour (brought to the
    # profile's brightness away from the sun, its brightening held to `warm` times), by how much brighter the clear
    # sky is there than away from the sun and by e^(-elevation / band)
    Rl = (luminance(P) / luminance(Pa)[:, None])[..., None]
    Lp = luminance(prof)[:, None, None]
    model = P / luminance(Pa)[:, None, None] * Lp * np.minimum(Rl, sp["warm"]) / Rl
    wgt = np.exp(-np.maximum(rows, 0) / sp["band"])[:, None, None] * np.clip(Rl - 1, 0, 1)
    out = out * (1 - wgt) + model * wgt
    print(f"  sky from {sp['from']}: seen {rows[r_lo]:.1f} to {rows[r_hi]:.1f} degrees; horizon "
          f"{np.round(linear_to_srgb(np.clip(prof[-1], 0, 1)) * 255)}, at 15 {np.round(linear_to_srgb(np.clip(prof[int((90 - 15) / 180 * H)], 0, 1)) * 255)}")
    return out


def build(name: str, check_dir: str | None, out_dir: Path = OUT, out_name: str | None = None):
    spec = ISLANDS[name]
    out_name = out_name or name
    lat, lon = spec["place"]
    T = turbidity_for(spec["visibility_m"])
    az, alt = sun_position(spec["sun_utc"], lat, lon)
    sun = direction(az, alt)
    B, E, D = map_directions()
    bearings = B[0] % 360
    rows_below = E[H // 2 :, 0]
    NB = H // 2
    # the physical sky for the island's sun, with the glow the engine puts back taken out
    Pdg = preetham_rgb(D, sun, T) / (glow_factor(D, sun, T) ** GLOW)[..., None]
    sky_anchor_b, sky_anchor_k = [], []
    prof_sky = None
    water_px, land_px, lake_px = [], [], []
    footprint = np.zeros((H, W), dtype=bool)
    sources = []
    BIN = 12.0  # degrees of bearing per anchor
    for src in spec["photos"]:
        utc = photo_utc(src["id"]) or spec["sun_utc"]
        paz, palt = sun_position(utc, lat, lon)
        note, skyp, grp, (fb, fe) = sample_photo(src, direction(paz, palt), T)
        if src["id"] == spec.get("sky_profile", {}).get("from"):
            prof_sky = skyp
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
                ratio = sv[m][keep] / Pdg[r, c]
                k = np.median(ratio, axis=0)
                # and by elevation: the lower and the upper half of the bin's sky each give a tint at their mean
                # elevation (a dawn sky is blue down to the mountains where the clear sky's model warms its horizon
                # all round; the photograph's own gradient wins where it is seen)
                el_b = se[m][keep]
                mid = np.median(el_b)
                lo_m, hi_m = el_b <= mid, el_b > mid
                if lo_m.sum() > 200 and hi_m.sum() > 200 and np.ptp(el_b) > 3:
                    kl, kh = np.median(ratio[lo_m], axis=0), np.median(ratio[hi_m], axis=0)
                    el_l, el_h = float(el_b[lo_m].mean()), float(el_b[hi_m].mean())
                else:
                    kl = kh = k
                    el_l, el_h = float(el_b.mean()), float(el_b.mean()) + 1
                sky_anchor_b.append(centre)
                sky_anchor_k.append(np.concatenate([kl, kh, [el_l, el_h]]))
                anchors.append(("sky", round(centre, 1), [round(x, 3) for x in k], {"low": [round(x, 3) for x in kl], "at": round(el_l, 1), "high": [round(x, 3) for x in kh], "at_high": round(el_h, 1)}))
        if not src.get("no_ground"):
            # under the horizon (the photograph's own pixels, not deglowed): water, land, or all of it for a lake
            im = Image.open(PHOTOS / src["id"] / "1440.webp").convert("RGB")
            lin = srgb_to_linear(np.asarray(im, dtype=np.float64) / 255)
            pitch, vfov = frame_pitch(src, lin.shape[1], lin.shape[0])
            d = frame_directions(lin.shape[1], lin.shape[0], src["bearing"], pitch, src["hfov"], vfov)
            gb, ge, under, water, land = ground_pixels(src, lin, d)
            water_px.append((ge[water], lin[water]))
            land_px.append((ge[land], lin[land]))
            lake_px.append((ge[under], lin[under]))
            note.update({"water_px": int(water.sum()), "land_px": int(land.sum())})
        sources.append({**src, "utc": utc, "sun": [round(paz, 1), round(palt, 1)], **note, "anchors": anchors})
        print(f"  {src['id']}: {note} anchors {len(anchors)}")
    if not sky_anchor_b:
        raise SystemExit(f"{name}: no photograph shows sky")

    # ---- the sky: the physical sky times the photographs' tint, the tint carried round the compass; to the
    # zenith every bearing meets one tint. With tint_lum 'mean' every tint is first brought to their mean
    # luminance (frames exposed apart give the hue only)
    KA = round_interp(sky_anchor_b, sky_anchor_k, bearings)  # W x 8: low tint, high tint, their elevations
    Kl, Kh, El, Eh = KA[:, 0:3], KA[:, 3:6], KA[:, 6:7], KA[:, 7:8]
    Kmean = np.mean((Kl + Kh) / 2, axis=0)
    sky = np.zeros((NB, W, 3))
    for r in range(NB):
        # the tint by elevation between the two the photographs saw (held beyond them)
        u = np.clip((E[r, 0] - El) / np.maximum(Eh - El, 1e-3), 0, 1)
        K = Kl * (1 - u) + Kh * u
        t = np.clip((E[r, 0] - 45) / 45, 0, 1)
        t = t * t * (3 - 2 * t)
        sky[r] = (K * (1 - t) + Kmean * t) * Pdg[r]
    sp = spec.get("sky_profile")
    if sp:
        sky = sky_from_profile(sky, prof_sky, sp, D, sun, T, bearings, az)
    # softened above the horizon only (the horizon stays a line)
    pad = np.concatenate([sky, np.repeat(sky[-1:], NB, axis=0)], axis=0)
    sky = blur(pad, 5.0, 1.0)[:NB]
    sky[0] = sky[0].mean(axis=0)
    haze = sky[-1]  # the sky just over the horizon, by bearing

    # ---- under the horizon: by bearing, open sea (his water to a sharp horizon) or land (its heath through the
    # air from an eye EYE metres up), or for a lake his lake's own colours; written to BAND_DEPTH and carried down
    # (the engine draws air below; the environment takes these as the ground's light)
    def pooled(pxs, pct):
        if not pxs:
            return None
        e = np.concatenate([p[0] for p in pxs])
        c = np.concatenate([p[1] for p in pxs])
        if len(e) < 100:
            return None
        return carry(row_profile(e, c, pct, NB))

    nband = int(round(BAND_DEPTH / 180 * H))
    under = np.zeros((NB, W, 3))
    kind = spec.get("band", "sea" if spec.get("sea") else "lake")
    if kind == "lake":
        # half his lake's blue (its water's median) and half all of it (the light greens of the lit slope's reflection)
        x = spec.get("lake_blue", 0.5)
        prof = (1 - x) * pooled(lake_px, None) + x * pooled(water_px, None)
        under[:] = prof[:, None, :]
        if spec.get("lake_haze"):
            # the far lake through the air from EYE metres up, as the land is (below); the air's colour the sky's
            # where the engine reads its haze (over the low warm band: the lake toward the sun is not gold)
            depress = np.maximum(-rows_below, 0.2)
            tr = np.exp(-3.912 * (EYE / np.tan(depress * RAD)) / spec["visibility_m"])[:, None, None]
            r_air = int((90 - spec.get("air_under", {}).get("haze_at", 2.0)) / 180 * H)
            under = under * tr + sky[r_air][None, :, :] * (1 - tr)
        notes_under = ("his lake per row: %g of the median of its blue water, %g of the median of every pixel under the horizon "
                       "(the lit slope's light greens in it)%s" % (x, 1 - x, ", through the air from %d m up" % EYE if spec.get("lake_haze") else ""))
    else:
        seap = pooled(water_px, 40)
        far = int(round(3.5 / 180 * H))
        seap[far:] = seap[far - 1]
        for k, c in enumerate(spec.get("sea_top_srgb", [])):
            seap[k] = srgb_to_linear(np.array(c, dtype=np.float64) / 255)
        land = np.median(np.concatenate([p[1] for p in land_px]), axis=0)
        depress = np.maximum(-rows_below, 0.2)
        dist = EYE / np.tan(depress * RAD)
        tr = np.exp(-3.912 * dist / spec["visibility_m"])[:, None, None]
        landp = land[None, None, :] * tr + haze[None, :, :] * (1 - tr)
        s = sea_share(bearings, None if spec.get("sea_all_round") else spec.get("sea"))[None, :, None]
        under = seap[:, None, :] * s + landp * (1 - s)
        notes_under = ("over the sea his water per row (the darker 40 per cent of the frames' water: the sea between "
                       "whitecaps); over land his heath's median through the air from %d m up; the sea's arc %s" % (EYE, spec.get("sea")))
    if spec.get("under_sky") == "mirror":
        # under the horizon the sky itself, as still water gives it back: at d degrees down the sky d degrees up, at
        # every bearing (no lake band, no land), so the horizon is the same pale blue both sides and the blue deepens
        # downward as it deepens upward; the engine's air below takes over from about 2 to 11.5 degrees down
        under[:] = sky[::-1][:NB]
        notes_under = "the sky mirrored, d degrees down the sky d degrees up, at every bearing (one sky blue all round)"
    lb = spec.get("land_band")
    if lb:
        # over the land's arc: the mirrored sky at the horizon, his sea again by lb["depth"] degrees down (above)
        land = arc_share(bearings, lb["arc"], lb["ease"])
        t = np.clip(-rows_below / lb["depth"], 0, 1)
        k = (land[None, :] * (1 - t * t * (3 - 2 * t))[:, None])[..., None]
        under = under * (1 - k) + sky[::-1][:NB] * k
        notes_under += "; over the land's arc %s (eased %g degrees) the sky mirrored at the horizon, his sea again by %g degrees down" % (
            lb["arc"], lb["ease"], lb["depth"])
    under[nband:] = under[nband - 1]
    under = blur(np.concatenate([np.repeat(under[:1], NB, axis=0), under], axis=0), 2.0, 0.5)[NB:]
    under[-1] = under[-1].mean(axis=0)
    full = np.concatenate([sky, under], axis=0)

    out_dir.mkdir(parents=True, exist_ok=True)
    png = out_dir / f"{out_name}.png"
    Image.fromarray((linear_to_srgb(full) * 255 + 0.5).astype(np.uint8)).save(png, optimize=True)
    clipped = int((full > 1).any(axis=-1).sum())
    clouds = None
    if spec.get("clouds"):
        csrc = next(p for p in spec["photos"] if p["id"] == spec["clouds"])
        clouds = {"map": f"{out_name}-clouds.png", "from": csrc["id"], **clouds_patch(csrc, check_dir, out_dir / f"{out_name}-clouds.png")}
    meta = {
        "$comment": "Written by pipeline/island_sky.py; do not edit by hand. The engine's sky dome (site/src/islands/sky.ts) reads it.",
        "island": name,
        "map": f"{out_name}.png",
        "layout": "equirectangular 512 x 256, sRGB; row 0 the zenith, the last row the nadir; north at the centre column, east to its right",
        "what": "the sky's colours above the horizon with the sun's glow taken out (circumsolar factor to the power glow_removed), "
        "softened above the horizon only; under the horizon to %g degrees: %s; below that its last row" % (BAND_DEPTH, notes_under),
        "glow_removed": GLOW,
        **({"sun_glow": spec["sun_glow"]} if "sun_glow" in spec else {}),
        **({"air_under": spec["air_under"]} if "air_under" in spec else {}),
        "turbidity": round(T, 3),
        "visibility_m": spec["visibility_m"],
        "sun": {"utc": spec["sun_utc"], "azimuth": round(az, 2), "altitude": round(alt, 2)},
        "model": "Preetham, Shirley, Smits 1999, A Practical Analytic Model for Daylight (SIGGRAPH)",
        "sea": spec.get("sea"),
        "band_depth": BAND_DEPTH,
        "clouds": clouds,
        "sources": sources,
        "cells_over_one": clipped,
    }
    (out_dir / f"{out_name}.json").write_text(json.dumps(meta, indent=2) + "\n")
    print(f"wrote {png} ({png.stat().st_size} bytes), turbidity {T:.2f}, sun {az:.1f}/{alt:.1f}, cells over 1: {clipped}")
    if check_dir:
        chk = (linear_to_srgb(full) * 255).astype(np.uint8)
        edge = footprint & ~(np.roll(footprint, 1, 0) & np.roll(footprint, -1, 0) & np.roll(footprint, 1, 1) & np.roll(footprint, -1, 1))
        chk[edge] = [255, 0, 0]
        Image.fromarray(chk).resize((W * 2, H * 2), Image.NEAREST).save(Path(check_dir) / f"{out_name}-check.png")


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
    ap.add_argument("--out", help="write into this folder instead of site/public/_islands/_sky (a scratch bake)")
    ap.add_argument("--as", dest="as_name", help="the files' name in place of the island's (a lab copy beside the served maps)")
    a = ap.parse_args()
    build(a.island, os.environ.get("SKY_CHECK_DIR") if a.check else None, Path(a.out) if a.out else OUT, a.as_name)


if __name__ == "__main__":
    main()
