"""The Teton range from the ranch gate as a pen drawing (Wyoming room, study): strokes for a page that draws them.
The range is from the USGS elevation model; the sage flat in front of it is drawn, from Jack's photographs of that
ground (not measured: the elevation model has no sagebrush, and the march stops at the valley floor).

A CLI, not an enrich stage: `PIPELINE_MODULE=pipeline.wyoming_range_pen pipeline/run.sh [--preview DIR]`.
Needs NumPy, Pillow and OpenCV from the pipeline's venv, astronomy-engine for the sun (as wyoming_range.py), and the
3DEP tile and the glacier outlines that `pipeline.wyoming_range fetch` cached. It touches no content file, so it needs
no pipeline lock. It writes two files under site/src/atmosphere/records/generated/wyoming/:

- range-pen.json  the sheet, the window, the pens, the sun's hour and place, the skyline as an SVG path (in the page's
                  markup, so the strip is never empty), the peaks placed on the sheet for the pointer, the counts.
- range-pen.bin   every other mark in drawing order (the Meteora rock's rock.bin layout, with a pen lift added: a
                  record may hold many marks, see `encode`).

The record. The view is the Wyoming room's range record (site/src/pages/lab/_wyoming-range.json, written by
pipeline/wyoming_range.py): the same viewpoint (the ranch gate's GPS), the same ray march over the same USGS 3DEP tile,
the same glaciers, modelled snow and named peaks. The march is run again here, through that script's own `panorama`,
over the drawing's bearings only, FINE times finer each way than the record's texel (0.01 degree of bearing by 0.0074
of elevation angle, two to a sheet px), and kept in floating point: the record's PNGs hold distance in 256 log steps (about 360 m at 20 km), too coarse
to find where one ridge stands in front of another or to follow a ray to the sun. Cached in
terrain_cache/source/ (gitignored); `--fresh` marches again.

The sun. 10 August 2025 (the family was at the ranch 8 to 11 August), HOUR local time (Mountain Daylight Time),
from astronomy-engine as wyoming_range.py takes it. Each texel's ground is lit by the cosine of the sun on its surface
normal, and is in cast shadow where the 3DEP ground between it and the sun stands above the sun's ray (marched
outward from the ground towards the sun's azimuth to MARCH_M). That is the light the hatching models: a face is
left open paper in full sun and hatched closer the less sun it has (the light tone on rock and the couloirs' depth,
4. below, are the draughtsman's, from the ground's form, not from the sun). The hour is 2 p.m.: with the sun
south-southwest at 61 degrees the faces turned north and east from it fall into part shade and the wall is modelled
across; at 1 p.m. (the first version) nearly every face was lit and the drawing was thin.

What is drawn, in the sheet's px (one px per 0.02 degree of bearing across; down, 0.02 / EXAGGERATE degree of
elevation angle, so heights are drawn EXAGGERATE times their true angle). The sheet is HM px of the march (the range
to the valley floor at its foot) and below it PLAIN_PX of the drawn flat: 2300 x 700, about 3.3 to 1.

1. The skyline: the march's running maximum per fine column (the record's skyline by the record's method: it
   agrees with `skyline.alt` to 0.011 degree at worst over the window, mean 0.0000), smoothed along its length;
   one line in pieces of one weight each, heavier where its ground is nearer, ending in tails at the sheet's sides.
2. Ridges in front: where the ground a ray meets jumps away behind a nearer crest (the distance more than JUMP times
   larger in the texel above), the crest's edge is traced (the step in log distance, followed along its crest as one
   line, then smoothed), and drawn with a pen that thins and lightens with distance: far crests thin and light, the
   foothills firmer.
3. The relief: the 3DEP ground against the ground round it (differences of Gaussians on the grid, `relief`), at a
   fine scale (10 to 40 m: ribs, buttresses, the gullies between) and a middle one (30 to 120 m: couloirs, spurs),
   sampled where each ray lands. Couloirs: the middle scale's gullies followed down the fall line, long lines,
   broken now and then. Structure: the fine scale's ribs and gullies, followed the same way and cut into short
   strokes, over every face lit or not: shorter, lighter and more broken in the sun, longer and heavier in shade.
4. Tone, and the hatching that carries it: evenly spaced streamlines (Jobard and Lefer, as the Meteora rock) along
   the fall line as the eye sees it (the surface's steepest descent, projected), their spacing set by the ink each
   place wants. The sun's part: none in full sun, closer the less sun a face has (to the power SUN_GAMMA, so the
   lit faces open and the shade closes), closest in cast shadow. Under it every face of rock carries a light tone,
   more on cliffs, gathered on the facets turned a little from the sun (so a lit face is marked in groups with
   paper between); the couloirs darker, the spurs lighter. In the light each streamline is cut into short strokes
   with long lifts, in shade into long ones; a heavier pen in deeper shade. Snow (mapped glaciers, modelled late
   snow) is bare paper, the rock round it given at least a light tone and long strokes so its shape reads.
5. Timber, as conifers (`conifer`): each one line of the pen from a pointed top down the axis through tiers of
   downswept branches, wider lower down, fuller on the right (the shade side: the sun at 2 p.m. is to the left of
   the view), then a short trunk; one in four a lodgepole (narrow, a longer bare trunk); the smallest a spire with
   one branch each side. On the range's slopes, scattered in jittered cells (no rows), a closed forest up to a line
   that wanders below the treeline (TREELINE, 10,000 ft, lower on steep ground; higher up the spurs than the
   gullies), none on cliffs, the avalanche paths open, above that line a thinning fringe of small groups (no
   hatching under the fringe: the trees stand on paper). Along the range's foot a belt (`belt_trees`) of small
   conifers close together, the darkest tone in the drawing, and at its near edge stands of one to ten taller trees
   standing a little out on the flat, each with its shadow; between the stands the belt's foot draws back, so its
   lower edge is scalloped, not ruled. Placed by the 3DEP ground's height, slope and relief, not by a map of trees.
   Neighbouring trees are one record, the pen lifted between them.
6. The sage flat (`plain`), drawn: laid in perspective from the belt's foot to the sheet's foot, a bush's size its
   depth's scale (SAGE_NEAR at the foot). Sagebrush (`sage`): far off a fan of three or four strokes; nearer a
   rounded, lumpy crown of overlapping clusters of short strokes radiating up and out, fewer and only their outer
   ends on the lit left (silver leaves, paper inside), closer on the right; woody stems at the base of the big ones;
   a broken level shadow falling right. Rabbitbrush (`rabbitbrush`, one in twenty): taller, a few thin stems
   splitting into twigs at the top. Tufts of grass between. Bushes are laid nearest first, each claiming its paper,
   in stands with open ground between (a smooth noise), and fewer at the far edge where they merge with the ground.
   The ground itself: rows of stipple and short level dashes, closest at the far edge and opening towards the foot,
   broken into patches, never under a bush. Riders were tried (from his photograph of riders on the flat) and left
   out: at their size on this sheet they did not survive a full-size look.
7. The sheet's edges: left and right, the drawing runs out (strokes trimmed and thinned, a record's marks left out
   past their own stopping places, the skyline ends in a tail).

Values, from across a room: bare paper (snow, lit faces), light rock (structure and broken hatching), shaded rock
(close hatching, heavier pen), timber (the belt darkest), the flat light (stipple) with the bushes dark and few.

Order: the skyline first, left to right; then ridges, structure, hatching and the slopes' timber from the summits
down, a little unevenness in the front (RK of the time they had before the flat); the belt left to right (BELT_T);
then the flat from its far edge forward (PLAIN_T), the big bushes at the foot last.
"""

import argparse
import collections
import json
import math
import struct
import sys
from datetime import datetime, timedelta, timezone
from pathlib import Path

import cv2
import numpy as np

from . import paths
from . import wyoming_range as wr

RECORD = paths.REPO_ROOT / "site" / "src" / "pages" / "lab" / "_wyoming-range.json"
OUT_DIR = paths.REPO_ROOT / "site" / "src" / "atmosphere" / "records" / "generated" / "wyoming"
CACHE = paths.PIPELINE_DIR / "terrain_cache" / "source"

# --- the window and the scale ---------------------------------------------------------------------------------
B_FROM, B_TO = 245.6, 291.6  # bearings, degrees: South Teton's shoulder to Mount Moran's north shoulder
MARGIN_DEG = 1.0  # marched beyond each side, so the field is whole to the sheet's edge
A_TOP = 6.45  # elevation angle at the sheet's top, degrees (the Grand is 5.49: room above it for its name)
EXAGGERATE = 1.35  # heights drawn this many times their true angle
HM = 464  # the measured part of the sheet, px from its top: its foot is A_FOOT (the valley floor below the range)
PLAIN_PX = 236  # the sage flat in front, drawn below the measured part (not from the elevation model)
H = HM + PLAIN_PX  # the sheet's height, px
DATE = "2025-08-10"
HOUR = "14:00"
UTC_OFFSET = -6
MARCH_M = 3200.0  # how far towards the sun a ray is followed for cast shadow
UNIT = 16384  # stored coordinates: UNIT to the sheet's width

STEP = 0.02  # degrees a sheet px across (the record's bearing step)
FINE = 2  # the march's texels to a sheet px, each way
W = int(round((B_TO - B_FROM) / STEP))  # the sheet's width, px
A_FOOT = A_TOP - HM * STEP / EXAGGERATE
PADC = int(round(MARGIN_DEG / STEP * FINE))  # fine columns marched beyond each side
PADR = 6  # fine rows marched beyond the top and the foot


def log(*a):
    print(*a, file=sys.stderr, flush=True)


# --- the panorama, in floating point ----------------------------------------------------------------------------


def march(fresh=False):
    """The record's ray march over the window's bearings (plus a margin), via wyoming_range.panorama, cached."""
    rec = json.loads(RECORD.read_text(encoding="utf-8"))
    pc = dict(rec["panorama"])
    # the record's march, over the window only and FINE times finer each way (see the docstring)
    b0, b1 = B_FROM - MARGIN_DEG, B_TO + MARGIN_DEG
    pc["bearing_from"], pc["bearing_to"], pc["step_deg"] = b0, b1, STEP / FINE
    fs = STEP / EXAGGERATE / FINE
    pc["angle_from"], pc["angle_to"], pc["angle_step_deg"] = A_FOOT - PADR * fs, A_TOP + PADR * fs, fs
    key = f"wyoming-range-pen-{b0}-{b1}-{pc['angle_from']:.3f}-{pc['angle_to']:.3f}-{FINE}-{EXAGGERATE}.npz"
    path = CACHE / key
    if path.is_file() and not fresh:
        z = np.load(path)
        return rec, {k: z[k] for k in z.files}
    cfg = json.loads(wr.CONFIG.read_text(encoding="utf-8"))
    lat, lon = rec["viewpoint"]["lat"], rec["viewpoint"]["lon"]
    tif, _ = wr._usgs_paths(cfg)
    full = wr.read_usgs(tif)
    la, lo = wr.dest(lat, lon, np.linspace(b0, b1, 100)[None, :], np.array([pc["d_min_m"], pc["d_max_m"]])[:, None])
    g = full.crop(float(min(la.min(), lat)), float(min(lo.min(), lon)), float(max(la.max(), lat)), float(max(lo.max(), lon)), margin=420)
    del full
    osm = json.loads(wr._osm_path(cfg).read_text(encoding="utf-8"))
    gl, _, _ = wr.glacier_mask(g, osm)
    p = wr.panorama(g, lat, lon, pc, log, gl)
    out = {k: p[k] for k in ("dist", "mask", "z", "ne", "nn", "open", "snow", "bearings", "thetas", "sky_ang", "sky_d")}
    out["eye"] = np.array(p["eye"])
    out["dem"] = g.z
    out["dem_geo"] = np.array([g.lon0, g.lat0, g.dlon, g.dlat])
    out["glacier"] = np.where(p["mask"], g.sample(gl, *_hits(lat, lon, p["bearings"], p["dist"])), 0).astype(np.float32)
    CACHE.mkdir(parents=True, exist_ok=True)
    np.savez_compressed(path, **out)
    log(f"pen: panorama cached in {path.name}")
    return rec, out


def _hits(lat, lon, bearings, dist):
    d = np.where(np.isfinite(dist), dist, 0.0)
    return wr.dest(lat, lon, np.broadcast_to(bearings[None, :], d.shape), d)


def sun(rec):
    hh, mm = (int(v) for v in HOUR.split(":"))
    y, mo, d = (int(v) for v in DATE.split("-"))
    when = datetime(y, mo, d, hh, mm, tzinfo=timezone.utc) - timedelta(hours=UTC_OFFSET)
    vp = rec["viewpoint"]
    az, app, true_alt, _ = wr.sun_at(vp["lat"], vp["lon"], vp["eye_m"], when)
    return az, app


def shadow(rec, P, az, alt):
    """1 where the texel's ground is in the cast shadow of other ground (3DEP), else 0; a soft edge of a step."""
    cache = CACHE / f"wyoming-range-pen-shadow-{az:.3f}-{alt:.3f}-{P['dist'].shape[0]}x{P['dist'].shape[1]}-{float(P['bearings'][0]):.3f}.npy"
    if cache.is_file():
        return np.load(cache)
    lon0, lat0, dlon, dlat = (float(v) for v in P["dem_geo"])
    dem = P["dem"]
    g = wr.NGrid(dem, lon0, lat0, dlon, dlat)
    lat, lon = rec["viewpoint"]["lat"], rec["viewpoint"]["lon"]
    mask = P["mask"]
    hl, ho = _hits(lat, lon, P["bearings"], P["dist"])
    idx = np.flatnonzero(mask.ravel())
    hl, ho = hl.ravel()[idx], ho.ravel()[idx]
    z0 = g.sample(dem, hl, ho).astype(np.float64)
    mlat, mlon = 111132.0, 111320.0 * math.cos(math.radians(lat))
    ea, na_ = math.sin(math.radians(az)), math.cos(math.radians(az))
    ta = math.tan(math.radians(alt))
    out = np.zeros(len(idx), np.float32)
    steps = np.concatenate([np.arange(12.0, 200.0, 6.0), np.arange(200.0, MARCH_M, 12.0)])
    CH = 60000
    for s in range(0, len(idx), CH):
        la, lo, zz = hl[s : s + CH], ho[s : s + CH], z0[s : s + CH]
        over = np.full(len(la), -1e9)
        for d in steps:
            zt = g.sample(dem, la + d * na_ / mlat, lo + d * ea / mlon)
            over = np.maximum(over, zt - zz - d * ta - 1.5)
        out[s : s + CH] = np.clip(over / 6.0 + 0.5, 0, 1)
        log(f"pen: shadow {min(len(idx), s + CH)} / {len(idx)}")
    full = np.zeros(mask.shape, np.float32)
    full.ravel()[idx] = out
    np.save(cache, full)
    return full


def light(P, az, alt):
    """The sun's cosine on each texel's ground (0 in self-shade)."""
    ne, nn = P["ne"], P["nn"]
    nu = np.sqrt(np.clip(1 - ne * ne - nn * nn, 0, 1))
    a, h = math.radians(az), math.radians(alt)
    s = np.array([math.sin(a) * math.cos(h), math.cos(a) * math.cos(h), math.sin(h)])
    return np.clip(ne * s[0] + nn * s[1] + nu * s[2], 0, 1)


def relief(rec, P):
    """The ground's relief against the ground round it on the 3DEP grid, at two scales, sampled where each ray
    lands: `fine` (a difference of Gaussians of 1 and 4 cells, about 10 to 40 m: the ribs, buttresses and the
    gullies between them) and `mid` (3 and 12 cells, about 30 to 120 m: the couloirs and the spurs). Positive on a
    rib, negative in a gully; metres."""
    m = P["mask"]
    cache = CACHE / f"wyoming-range-pen-relief-{m.shape[0]}x{m.shape[1]}-{float(P['bearings'][0]):.3f}.npz"
    if cache.is_file():
        z = np.load(cache)
        return z["fine"], z["mid"]
    lon0, lat0, dlon, dlat = (float(v) for v in P["dem_geo"])
    dem = P["dem"].astype(np.float32)
    g = wr.NGrid(dem, lon0, lat0, dlon, dlat)
    lat, lon = rec["viewpoint"]["lat"], rec["viewpoint"]["lon"]
    hl, ho = _hits(lat, lon, P["bearings"], P["dist"])
    idx = np.flatnonzero(m.ravel())
    hl, ho = hl.ravel()[idx], ho.ravel()[idx]
    out = {}
    for name, (s1, s2) in (("fine", (1.0, 4.0)), ("mid", (3.0, 12.0))):
        band = cv2.GaussianBlur(dem, (0, 0), s1) - cv2.GaussianBlur(dem, (0, 0), s2)
        a = np.zeros(m.shape, np.float32)
        a.ravel()[idx] = g.sample(band, hl, ho)
        out[name] = a
    np.savez_compressed(cache, **out)
    return out["fine"], out["mid"]


# --- the pen's tools, copied from pipeline/high_places_rock.py (the Meteora rock's hand) ------------------------


def smooth_line(pts: np.ndarray, sigma: float, closed=False) -> np.ndarray:
    """A polyline's points moved to their Gaussian average along it (ends held)."""
    if len(pts) < 5 or sigma <= 0:
        return pts
    r = max(1, int(3 * sigma))
    r = min(r, len(pts) - 2)
    k = np.exp(-0.5 * (np.arange(-r, r + 1) / sigma) ** 2)
    k /= k.sum()
    out = np.empty_like(pts)
    for c in range(pts.shape[1]):
        v = pts[:, c]
        p = np.concatenate([v[-r:], v, v[:r]]) if closed else np.concatenate([2 * v[0] - v[r:0:-1], v, 2 * v[-1] - v[-2:-r - 2:-1]])
        out[:, c] = np.convolve(p, k, mode="valid")
    if not closed:
        out[0], out[-1] = pts[0], pts[-1]
    return out


def length(pts: np.ndarray) -> float:
    return float(np.hypot(*np.diff(pts[:, :2], axis=0).T).sum()) if len(pts) > 1 else 0.0


def simplify(pts: np.ndarray, tol: float) -> np.ndarray:
    """Douglas-Peucker."""
    if len(pts) < 3:
        return pts
    return cv2.approxPolyDP(pts.astype(np.float32).reshape(-1, 1, 2), tol, False).reshape(-1, 2).astype(np.float64)


_DISCS = {}


def _disc(r: int) -> np.ndarray:
    d = _DISCS.get(r)
    if d is None:
        y, x = np.ogrid[-r : r + 1, -r : r + 1]
        d = _DISCS[r] = (x * x + y * y) <= r * r
    return d


def hatch(angle, sep, allow, barrier, *, sep_max, dtest=0.62, step=1.0, min_len=7.0, min_len_k=0.0, max_steps=900, grid=7, OS=2, seed=7, occ=None):
    """Evenly spaced streamlines (Jobard and Lefer, 1997) of a direction field, the spacing varying over the
    sheet: `sep` is the distance wanted between neighbouring lines at each place (more than sep_max: none).
    A line runs on along the field until it leaves `allow`, meets `barrier`, comes within dtest of the wanted
    distance to a line already down, or reaches paper that wants none. (The rock's, unchanged.)"""
    h, w = angle.shape
    PAD = int(sep_max * OS) + 4
    if occ is None:
        occ = np.zeros((h * OS + 2 * PAD, w * OS + 2 * PAD), np.uint8)
    ca, sa = np.cos(angle), np.sin(angle)
    rng = np.random.default_rng(seed)
    lines = []

    def free(x, y, d):
        r = int(d * OS + 0.5)
        if r < 1:
            r = 1
        xi, yi = int(x * OS) + PAD, int(y * OS) + PAD
        return not (occ[yi - r : yi + r + 1, xi - r : xi + r + 1] & _disc(r)).any()

    def run(x, y, sgn, own):
        xi, yi = int(x), int(y)
        dx, dy = sgn * ca[yi, xi], sgn * sa[yi, xi]
        pts = []
        for n_ in range(max_steps):
            mx, my = x + 0.5 * step * dx, y + 0.5 * step * dy
            mxi, myi = int(mx), int(my)
            if mxi < 0 or myi < 0 or mxi >= w or myi >= h:
                break
            c, s = ca[myi, mxi], sa[myi, mxi]
            if c * dx + s * dy < 0:
                c, s = -c, -s
            nx, ny = x + step * c, y + step * s
            nxi, nyi = int(nx), int(ny)
            if nxi < 1 or nyi < 1 or nxi >= w - 1 or nyi >= h - 1 or not allow[nyi, nxi]:
                break
            if barrier[int(ny * OS), int(nx * OS)]:
                break
            sp = sep[nyi, nxi]
            if sp > sep_max or not free(nx, ny, dtest * sp):
                break
            cx_, cy_ = int(nx * OS), int(ny * OS)
            back = n_ - int(2 * sp * OS / step) - 6
            hit = False
            for oy in (-1, 0, 1):
                for ox in (-1, 0, 1):
                    was = own.get((cx_ + ox, cy_ + oy))
                    if was is not None and (was[0] != sgn or was[1] < back):
                        hit = True
            if hit:
                break
            own[(cx_, cy_)] = (sgn, n_)
            x, y, dx, dy = nx, ny, c, s
            pts.append((x, y))
        return pts

    def lay(x, y):
        xi, yi = int(x), int(y)
        if xi < 1 or yi < 1 or xi >= w - 1 or yi >= h - 1 or not allow[yi, xi]:
            return None
        sp = sep[yi, xi]
        if sp > sep_max or barrier[int(y * OS), int(x * OS)] or not free(x, y, 0.93 * sp):
            return None
        own = {}
        f = run(x, y, 1, own)
        b = run(x, y, -1, own)
        pts = np.array(b[::-1] + [(x, y)] + f, np.float64)
        if len(pts) < 3 or length(pts) < max(min_len, min_len_k * sp):
            return None
        cv2.polylines(occ, [np.round(pts * OS + PAD).astype(np.int32).reshape(-1, 1, 2)], False, 1, thickness=1)
        lines.append(pts)
        return pts

    queue = collections.deque()

    def offer(pts):
        k = 0
        while k < len(pts):
            x, y = pts[k]
            xi, yi = int(x), int(y)
            sp = float(sep[yi, xi])
            if sp <= sep_max:
                nx, ny = -sa[yi, xi], ca[yi, xi]
                queue.append((x + nx * sp, y + ny * sp))
                queue.append((x - nx * sp, y - ny * sp))
            k += max(2, int(min(sp, sep_max) * 0.75))

    ys, xs = np.mgrid[grid // 2 : h : grid, grid // 2 : w : grid]
    xs = (xs + rng.uniform(-grid / 3, grid / 3, xs.shape)).ravel()
    ys = (ys + rng.uniform(-grid / 3, grid / 3, ys.shape)).ravel()
    ok = allow[np.clip(ys.astype(int), 0, h - 1), np.clip(xs.astype(int), 0, w - 1)]
    xs, ys = xs[ok], ys[ok]
    order = np.argsort(sep[np.clip(ys.astype(int), 0, h - 1), np.clip(xs.astype(int), 0, w - 1)], kind="stable")
    for i in order:
        p = lay(float(xs[i]), float(ys[i]))
        if p is not None:
            offer(p)
        while queue:
            qx, qy = queue.popleft()
            q = lay(qx, qy)
            if q is not None:
                offer(q)
    return lines, occ


def cut(lines, rng, lo, hi, gap, min_len, how=None):
    """Long streamlines cut into pen strokes of varying length, a small lift between them. `how(x, y)`, if
    given, returns (lo, hi, gap) for a stroke starting at that place (short and broken in the light, long in
    shade)."""
    out = []
    for pts in lines:
        d = np.hypot(*np.diff(pts, axis=0).T)
        s = np.concatenate([[0], np.cumsum(d)])
        total = s[-1]
        a = 0.0
        while a < total - 1e-6:
            if how is not None:
                i = min(len(pts) - 1, int(np.searchsorted(s, a)))
                lo, hi, gap = how(float(pts[i, 0]), float(pts[i, 1]))
            b = a + rng.uniform(lo, hi)
            if total - b < lo * 0.5:
                b = total
            i0, i1 = np.searchsorted(s, a), np.searchsorted(s, min(b, total), side="right")
            seg = pts[max(0, i0 - (1 if i0 and s[i0] > a else 0)) : i1]
            if len(seg) >= 2 and length(seg) >= min_len:
                out.append(seg)
            a = b + gap * rng.uniform(0.6, 1.4)
    return out


def _wander(rng, shape, cell, octaves=3):
    """Smooth noise that never repeats, 0..1 over the image (the rock's)."""
    h, w = shape
    out = np.zeros((h, w), np.float32)
    amp, tot = 1.0, 0.0
    for o in range(octaves):
        c = cell / 2.3 ** o
        gh, gw = int(h / c) + 4, int(w / c) + 4
        g = rng.uniform(0, 1, (gh, gw)).astype(np.float32)
        big = cv2.resize(g, (int(gw * c), int(gh * c)), interpolation=cv2.INTER_CUBIC)
        oy, ox = int(rng.uniform(0, c)), int(rng.uniform(0, c))
        out += amp * big[oy : oy + h, ox : ox + w]
        tot += amp
        amp *= 0.5
    out /= tot
    lo, hi = np.percentile(out, [1.5, 98.5])
    return np.clip((out - lo) / (hi - lo), 0, 1)


def _tail(q, pen):
    """A line's last stretch as the pen lifts: the closed outline of a stroke `pen` wide at q[0] that thins to
    a point at q[-1] (the rock's)."""
    q = smooth_line(q, 1.5)
    d = np.hypot(*np.diff(q, axis=0).T)
    s = np.concatenate([[0], np.cumsum(d)])
    keep = [0]
    for i in range(1, len(q) - 1):
        if s[i] - s[keep[-1]] >= 1.6:
            keep.append(i)
    keep.append(len(q) - 1)
    t = np.gradient(q, axis=0)
    t /= np.hypot(t[:, 0], t[:, 1])[:, None] + 1e-9
    nrm = np.stack([-t[:, 1], t[:, 0]], axis=1)
    half = 0.5 * pen * (1 - 0.93 * s / s[-1]) ** 0.6
    left = (q + nrm * half[:, None])[keep]
    right = (q - nrm * half[:, None])[keep]
    return np.vstack([left[:-1], q[-1:], right[:-1][::-1]])


class Field:
    """A scalar or direction image with nearest-sample lookups for the tracers."""

    def __init__(self, a):
        self.a = a
        self.h, self.w = a.shape[:2]

    def at(self, x, y):
        xi, yi = int(x), int(y)
        if xi < 0 or yi < 0 or xi >= self.w or yi >= self.h:
            return 0.0
        return self.a[yi, xi]

    def bil(self, x, y):
        if x < 0 or y < 0 or x >= self.w - 1 or y >= self.h - 1:
            return 0.0
        x0, y0 = int(x), int(y)
        fx, fy = x - x0, y - y0
        a = self.a
        return (a[y0, x0] * (1 - fx) + a[y0, x0 + 1] * fx) * (1 - fy) + (a[y0 + 1, x0] * (1 - fx) + a[y0 + 1, x0 + 1] * fx) * fy


def follow_lines(strength, tx, ty, *, hi, lo, min_len, max_len=2000, allow=None, gap=4, clear=2, turn=0.72, step=1.0, seeds_step=3):
    """Lines of a strength image followed along a direction field: from the strongest places outwards, each
    step taken along the direction and then moved onto the crest across it, on while the strength holds (short
    weak gaps are bridged). Returns [(points, mean strength)], longest and strongest first."""
    h, w = strength.shape
    S = Field(strength)
    TX, TY = Field(tx), Field(ty)
    taken = np.zeros((h, w), np.uint8)
    # seeds: local maxima above hi, strongest first
    dil = cv2.dilate(strength, np.ones((seeds_step * 2 + 1,) * 2, np.uint8))
    ys, xs = np.where((strength >= dil - 1e-9) & (strength > hi) & (allow if allow is not None else True))
    order = np.argsort(-strength[ys, xs])
    out = []

    def walk(x, y, sgn):
        dx, dy = sgn * TX.at(x, y), sgn * TY.at(x, y)
        pts, vals, weak = [], [], 0
        n = 0
        while n < max_len:
            n += 1
            nx, ny = x + step * dx, y + step * dy
            if nx < 2 or ny < 2 or nx > w - 3 or ny > h - 3:
                break
            if allow is not None and not allow[int(ny), int(nx)]:
                break
            # onto the crest: the strongest of three places across the line, by a parabola
            px, py = -dy, dx
            s0 = S.bil(nx, ny)
            sm = S.bil(nx - px, ny - py)
            sp = S.bil(nx + px, ny + py)
            den = sm - 2 * s0 + sp
            if den < -1e-9:
                o = max(-0.6, min(0.6, 0.5 * (sm - sp) / den))
                nx, ny = nx + o * px, ny + o * py
                s0 = S.bil(nx, ny)
            if taken[int(ny), int(nx)]:
                break
            c, s = TX.at(nx, ny), TY.at(nx, ny)
            dot = c * dx + s * dy
            if dot < 0:
                c, s, dot = -c, -s, -dot
            if dot < turn:
                break
            if s0 < lo:
                weak += 1
                if weak > gap:
                    break
            else:
                weak = 0
            # the pen has some inertia
            dx, dy = 0.5 * dx + 0.5 * c, 0.5 * dy + 0.5 * s
            m = math.hypot(dx, dy) or 1.0
            dx, dy = dx / m, dy / m
            x, y = nx, ny
            pts.append((x, y))
            vals.append(s0)
        if weak:
            pts, vals = pts[: len(pts) - weak], vals[: len(vals) - weak]
        return pts, vals

    for i in order:
        x, y = float(xs[i]), float(ys[i])
        if taken[int(y), int(x)]:
            continue
        f, fv = walk(x, y, 1)
        b, bv = walk(x, y, -1)
        pts = np.array(b[::-1] + [(x, y)] + f, np.float64)
        vals = bv[::-1] + [float(strength[int(y), int(x)])] + fv
        if len(pts) < 3:
            taken[int(y), int(x)] = 1
            continue
        cv2.polylines(taken, [np.round(pts).astype(np.int32).reshape(-1, 1, 2)], False, 1, thickness=2 * clear + 1)
        if length(pts) >= min_len:
            out.append((pts, float(np.mean(vals))))
    out.sort(key=lambda r: -length(r[0]) * r[1])
    return out


def hessian_lines(L, sigma):
    """Dark lines at one width: strength (the second derivative across the line, scaled) and the direction
    along it."""
    g = cv2.GaussianBlur(L, (0, 0), sigma)
    dxx = cv2.Sobel(g, cv2.CV_32F, 2, 0, ksize=3)
    dyy = cv2.Sobel(g, cv2.CV_32F, 0, 2, ksize=3)
    dxy = cv2.Sobel(g, cv2.CV_32F, 1, 1, ksize=3) / 4
    # eigenvalues of [[dxx, dxy], [dxy, dyy]]
    tr = dxx + dyy
    df = np.sqrt((dxx - dyy) ** 2 + 4 * dxy * dxy)
    l1 = 0.5 * (tr + df)  # the larger: positive across a dark line
    l2 = 0.5 * (tr - df)
    strength = np.maximum(l1, 0) * sigma * sigma
    # a line, not a blob: the other curvature is small
    strength *= np.clip(1 - np.abs(l2) / (np.abs(l1) + 1e-6), 0, 1)
    # the eigenvector of l1 is across the line; along it is perpendicular
    ax = 0.5 * np.arctan2(2 * dxy, dxx - dyy)
    return strength.astype(np.float32), (ax + np.pi / 2).astype(np.float32)


# --- from the fine march to the sheet ---------------------------------------------------------------------------


def to_sheet(c, r):
    """Fine texel (column, row), centre-relative floats, to sheet px."""
    return (np.asarray(c) + 0.5) / FINE - PADC / FINE, (np.asarray(r) + 0.5) / FINE - PADR / FINE


def pool(a, how="mean"):
    """A fine-grid array to the sheet grid: FINE x FINE blocks."""
    a = a[PADR : PADR + HM * FINE, PADC : PADC + W * FINE]
    b = a.reshape(HM, FINE, W, FINE)
    return b.mean(axis=(1, 3)) if how == "mean" else b.max(axis=(1, 3)) if how == "max" else b.min(axis=(1, 3))


def chains(E):
    """The 8-connected pixel chains of a thin binary image, each as an (n, 2) array of (col, row)."""
    E = E.astype(np.uint8).copy()
    h, w = E.shape
    NB = [(-1, 0), (1, 0), (0, -1), (0, 1), (-1, -1), (-1, 1), (1, -1), (1, 1)]
    nbr = cv2.filter2D(E, -1, np.ones((3, 3), np.float32), borderType=cv2.BORDER_CONSTANT) - E

    def walk(y, x, dy=0, dx=0):
        pts = []
        while True:
            pts.append((x, y))
            E[y, x] = 0
            best, bs = None, -9.0
            for oy, ox in NB:
                yy, xx = y + oy, x + ox
                if 0 <= yy < h and 0 <= xx < w and E[yy, xx]:
                    sc = (oy * dy + ox * dx) - (0.35 if oy and ox else 0.0)
                    if sc > bs:
                        bs, best = sc, (oy, ox)
            if best is None:
                return pts
            dy, dx = best
            y, x = y + dy, x + dx

    out = []
    ys, xs = np.nonzero(E & (nbr == 1))
    for y, x in zip(ys.tolist(), xs.tolist()):
        if E[y, x]:
            out.append(np.array(walk(y, x), np.float64))
    ys, xs = np.nonzero(E)
    for y, x in zip(ys.tolist(), xs.tolist()):
        if not E[y, x]:
            continue
        a = walk(y, x)
        b = []
        for oy, ox in NB:
            yy, xx = y + oy, x + ox
            if 0 <= yy < h and 0 <= xx < w and E[yy, xx]:
                b = walk(yy, xx)
                break
        out.append(np.array(b[::-1] + a, np.float64))
    return out


def runs_of(mask):
    out, i, n = [], 0, len(mask)
    while i < n:
        if mask[i]:
            j = i
            while j + 1 < n and mask[j + 1]:
                j += 1
            out.append((i, j))
            i = j + 1
        else:
            i += 1
    return out


def sstep(a, b, x):
    t = np.clip((x - a) / (b - a), 0.0, 1.0)
    return t * t * (3 - 2 * t)


# --- the drawing ------------------------------------------------------------------------------------------------

KINDS = ["skyline", "ridge", "hatch", "tree", "gully", "rib", "sage", "stip", "road", "gate", "bark", "paper"]
# kinds whose records are many marks with the pen lifted between them (a lift is the step (-128, -128) in the
# bin, then a step to where the pen comes down again); "stip" records are dashes, two points each, the pen lifted
# between every pair (no markers). The gate's kinds (GATE_KINDS) are drawn last, on top; a "paper" record is not
# stroked: it is a closed shape the page clears of the drawing under it (the gate's silhouette, see `gate`).
GROUPED = ("tree", "sage", "road", "bark")
PAIRS = ("stip",)
GATE_KINDS = ("gate", "bark")
K = {k: i for i, k in enumerate(KINDS)}
REF_W = 1650  # the pens are CSS px on a strip this wide; the page scales them with the strip
PENS = {"skyline": 1.0, "ridge": 0.74, "hatch": 0.5, "tree": 0.5, "gully": 0.56, "rib": 0.48, "sage": 0.55, "stip": 0.5,
        "road": 0.5, "gate": 0.9, "bark": 0.5, "paper": 0.0}
PEN = PENS["hatch"] * W / REF_W  # the hatching pen in sheet px, as the spacing counts it
INK_MAX = 0.42  # the most ink one set of hatching lays (its closest spacing is PEN / INK_MAX)
INK_MIN = 0.10  # less than this and the paper is left open
HEAVY = 1.6  # the pen's width in cast shadow, against 1 at the closest spacing
LIT, DARK = 0.8, 0.3  # the sun's cosine at which a face starts to want ink, and wants the most
SUN_GAMMA = 1.5  # above 1: the lit faces open to paper and the shade closes up (the drawing's contrast)
FAR_FADE = (18500.0, 25500.0)  # metres: hatching and ridges lighten over this
RANGE_M = 14500.0  # ground farther than this is the range (hatched); nearer is the valley (marks)
RIDGE_M = 10000.0  # a crest nearer than this is the valley's (trees along it), farther a ridge of the range
COULOIRS = 200  # the most couloirs drawn (the mid scale's gullies, the longest and strongest)
STEEP = (30.0, 52.0)  # degrees: the slope over which ground becomes cliff (a heavier light tone, timber thins)
ROCK_T = (0.0, 0.11)  # the light tone every face of rock carries in the sun: gentle ground, plus this on cliffs
GULLY_T, RIB_T = 0.12, 0.05  # tone added in the couloirs, taken off the spurs (the mid scale's relief)
TREELINE = 3050.0  # metres (10,000 ft): where the timber ends on gentle ground
TREELINE_STEEP = 450.0  # metres lower on steep ground
TREE_FADE = 540.0  # metres below the treeline over which the timber thins out
SLOPE_WOOD = 0.85  # the most timber on the range's slopes (the belt at its foot is denser)
CLIFF = (40.0, 52.0)  # degrees: no trees on ground steeper than this
WOOD_OPEN = 0.45  # timber denser than this is not hatched (its marks carry its tone)
WOOD_FRINGE = 0.1  # nor is the thin timber's fringe: there the trees stand on paper (hatching there broke into dashes)
BELT_M = 5600.0  # metres: the valley ground between this and RANGE_M, just below the range's foot, is the belt
BELT_UP = 9.0  # and it reaches this far up the range's own lowest slopes
BAND_PX = 13.0  # the belt's depth below the range's foot, sheet px (it wanders 0.8 to 1.2 times this)
TREE_H = 4.5  # a conifer's height on the sheet at 17 km, px (about 20 m, drawn 1.35 times as tall)
TREE_H_MIN, TREE_H_MAX = 2.6, 5.2
TREE_DX, ROW_K = 0.8, 0.95  # the timber's cells on the slopes, times a tree's height (a middle tone)
TIMBER_WANDER = 110.0  # metres: how far the closed forest's edge wanders up and down
FRINGE = 0.16  # the most single trees above the closed forest's edge
JUMP = 1.035  # a ridge in front: the ground behind it this many times as far
SNOW = 0.30  # snow above this is left as bare paper
SNOW_RIM = 0.34  # the least ink on rock at the snow's edge, falling to none SNOW_RIM_PX away
SNOW_RIM_PX = 9.0
WEIGHT_Q = (0.55, 0.065)  # stored weight nibble q: width x (WEIGHT_Q[0] + WEIGHT_Q[1] q)
SKY_T = 0.15  # the share of the drawing's time the skyline takes, left to right, before anything else
RK = 0.64  # the rock and the slopes' timber take this share of the time they took before the flat was drawn
BELT_T = (0.56, 0.7)  # the belt, left to right
PLAIN_T = (0.66, 0.965)  # the flat, from its far edge to the sheet's foot


def alpha_of(kind, w):
    """The ink's alpha for a stroke: the far ridges and the far skyline lighter (the page uses the same rule)."""
    if kind in ("ridge", "skyline"):
        return float(np.clip(0.42 + 0.58 * (w - 0.6) / 0.5, 0.42, 1.0))
    return 1.0


def build(verbose=True):
    rec, P = march()
    az, alt = sun(rec)
    rng = np.random.default_rng(810)
    m = P["mask"].astype(bool)
    shf = shadow(rec, P, az, alt)
    Lf = light(P, az, alt) * (1 - shf)
    dist = np.where(m, P["dist"], np.nan)
    logD = np.log(np.where(m, np.nan_to_num(P["dist"], nan=1e7), 1e7))
    hf, wf = m.shape

    def far_w(d):  # 1 near, 0 far
        return 1.0 - sstep(FAR_FADE[0], FAR_FADE[1], d)

    # 1. the skyline: the march's own running maximum per fine column (the record's method, in floating point)
    sx, _ = to_sheet(np.arange(wf), 0)
    sy = (A_TOP - P["sky_ang"].astype(np.float64)) * EXAGGERATE / STEP
    sky = np.stack([sx, sy], axis=1)
    sky_d = P["sky_d"].astype(np.float64)
    sky = smooth_line(sky, 0.7)

    # 2. ridges in front: the near side of every jump in distance (above, beside, or diagonally above)
    J = np.zeros((hf, wf), np.float32)
    for oy, ox in ((-1, 0), (-1, -1), (-1, 1), (0, -1), (0, 1)):
        q = np.roll(np.roll(logD, -oy, axis=0), -ox, axis=1)
        qm = np.roll(np.roll(m, -oy, axis=0), -ox, axis=1)
        J = np.maximum(J, np.where(qm & m, q - logD, 0))
    edge = m & (J > math.log(JUMP)) & (np.nan_to_num(dist) > 9000)
    edge[:, :2] = edge[:, -2:] = False
    ridges = []  # (points sheet px, near distance, jump)
    y_low = (A_TOP - 0.42) * EXAGGERATE / STEP  # below this elevation angle, near ground is the valley's
    y_foot_band = (A_TOP - 0.62) * EXAGGERATE / STEP  # a crest lying lower than this is the valley's, whatever its distance
    valley_edges = []
    for ch in chains(edge):
        if len(ch) < 6:
            continue
        ci, ri = ch[:, 0].astype(int), ch[:, 1].astype(int)
        d = dist[ri, ci]
        j = J[ri, ci]
        p = smooth_line(ch, 1.4)
        x, y = to_sheet(p[:, 0], p[:, 1])
        q = np.stack([x, y], axis=1)
        if length(q) < 6:
            continue
        # the stretch of a crest that runs along the range's foot is the valley's (timber along it), not a line
        low = q[:, 1] > y_foot_band
        for lowpart, (a, b) in [(bool(low[a]), (a, b)) for a, b in runs_of(low) + runs_of(~low)]:
            qq, dd_, jj = q[a : b + 1], d[a : b + 1], j[a : b + 1]
            if len(qq) < 3 or length(qq) < 6:
                continue
            dm = float(np.nanmedian(dd_))
            lowland = lowpart or dm < RIDGE_M or (dm < RANGE_M and float(qq[:, 1].min()) > y_low)
            (valley_edges if lowland else ridges).append((qq, dm, float(np.median(jj)), dd_))

    # 3. the ground's form on the sheet: the fall line as the eye sees it, the slope, the height, the relief
    ne, nn = P["ne"], P["nn"]
    nu = np.sqrt(np.clip(1 - ne * ne - nn * nn, 0.0025, 1))
    b = np.radians(P["bearings"])[None, :]
    vx = ne * np.cos(b) - nn * np.sin(b)
    vy = (ne * ne + nn * nn) / nu * EXAGGERATE  # down the sheet
    n2 = vx * vx + vy * vy + 1e-9
    wg = m * np.sqrt(ne * ne + nn * nn)
    c2 = pool(wg * (vx * vx - vy * vy) / n2)
    s2 = pool(wg * 2 * vx * vy / n2)
    c2 = cv2.GaussianBlur(c2.astype(np.float32), (0, 0), 0.9) - 0.01
    s2 = cv2.GaussianBlur(s2.astype(np.float32), (0, 0), 0.9)
    ang = (0.5 * np.arctan2(s2, c2)).astype(np.float32)
    cover = pool(m.astype(np.float32))
    cov = np.maximum(cover, 1e-3)
    L = pool(np.where(m, Lf, 1.0))
    Ds = pool(np.nan_to_num(dist)) / cov
    snow = pool(np.where(m, P["snow"], 0.0))
    shade = pool(np.where(m, shf, 0.0))
    slope = pool(np.where(m, np.degrees(np.arctan2(np.sqrt(ne * ne + nn * nn), nu)), 0.0)) / cov
    zz = pool(np.where(m, P["z"], 0.0)) / cov
    rel_f, rel_m = relief(rec, P)
    rf = (pool(np.where(m, rel_f, 0.0)) / cov).astype(np.float32)
    rm = (pool(np.where(m, rel_m, 0.0)) / cov).astype(np.float32)
    on_range = (cover > 0.99) & (Ds > RANGE_M)
    sf = float(np.percentile(np.abs(rf[on_range]), 90))
    sm = float(np.percentile(np.abs(rm[on_range]), 90))
    rf, rm = rf / sf, rm / sm  # about 1 on a marked rib (+) or gully (-)
    steep = sstep(STEEP[0], STEEP[1], slope)

    snowy = (snow >= SNOW).astype(np.uint8)
    n_, lab_, stats_, _ = cv2.connectedComponentsWithStats(snowy, connectivity=8)
    snowy = np.isin(lab_, np.where(stats_[:, cv2.CC_STAT_AREA] >= 6)[0][1:]).astype(np.uint8)  # no specks
    to_snow = cv2.distanceTransform(1 - snowy, cv2.DIST_L2, 3)
    rim = np.clip(1 - to_snow / SNOW_RIM_PX, 0, 1) * (to_snow > 0)

    # 4. timber: by height (Teton treeline near 10,000 ft, lower on steep ground), not on cliffs, thinner in the
    # gullies' floors (the avalanche paths), in stands and gaps; and along the range's foot an unbroken belt
    zt = TREELINE - TREELINE_STEEP * steep
    # the timber is a mass with an edge: closed forest up to a line that wanders (higher up the spurs than the
    # gullies, in fingers drawn out down the fall line), and above it to the treeline a thinning fringe of
    # single trees; none on cliffs; the avalanche paths and some meadows open inside it
    stands = _wander(rng, (HM, W), 40, 3)
    rms = cv2.GaussianBlur(rm, (0, 0), 1.5)
    rfs = cv2.GaussianBlur(rf, (0, 0), 1.0)
    zline = zt - TREE_FADE + 2 * TIMBER_WANDER * (stands - 0.5) + TIMBER_WANDER * (0.7 * np.clip(rms, -1.2, 1.2) + 0.35 * np.clip(rfs, -1, 1))
    mass = 1 - sstep(zline - 25.0, zline + 25.0, zz)
    # the fringe in small groups (a few trees together on a ledge or a spur), not a sprinkling
    clumps = _wander(rng, (HM, W), 9, 2)
    fringe = FRINGE * np.clip((zt - zz) / np.maximum(zt - zline, 50.0), 0, 1) * (zz > zline) * sstep(0.62, 0.8, clumps) * 3.0
    wood = np.maximum(SLOPE_WOOD * mass * (1 - 0.75 * sstep(0.8, 1.4, -rms)), fringe)
    wood = wood * (1 - sstep(CLIFF[0], CLIFF[1], slope))
    wood = np.where(on_range & (snowy == 0), np.clip(wood, 0, 1), 0.0)
    foot_y = np.full(W, -1, np.int32)  # per column, the lowest row of the range's own ground
    for x in range(W):
        ys_ = np.flatnonzero(on_range[:, x])
        if len(ys_):
            foot_y[x] = int(ys_.max())
    foot_y = np.where(foot_y < 0, int(np.median(foot_y[foot_y >= 0])), foot_y)
    foot_s = cv2.GaussianBlur(foot_y.astype(np.float32).reshape(1, -1), (0, 0), 10.0).ravel()
    band_h = BAND_PX * (0.8 + 0.4 * _wander(rng, (1, W), 160, 2)[0]) + 2.5 * (_wander(rng, (1, W), 14, 2)[0] - 0.5)
    yy = np.arange(HM)[:, None]
    belt = (cover > 0.99) & (Ds > BELT_M) & (yy > foot_s[None, :] - BELT_UP) & (yy < foot_s[None, :] + band_h[None, :])
    belt = cv2.morphologyEx(belt.astype(np.uint8), cv2.MORPH_CLOSE, np.ones((3, 7), np.uint8)).astype(bool)
    # the belt thins over its last few px at the foot, so its lower edge is ragged, not ruled
    to_bottom = (foot_s[None, :] + band_h[None, :]) - yy
    wood_belt = np.where(belt, (0.8 + 0.2 * stands) * np.clip(0.35 + 0.65 * to_bottom / 4.0, 0.35, 1.0), 0.0)
    wood = np.where(belt, 0.0, wood)

    # 5. tone: the sun (as before), and under it every face of rock carries at least a light tone, more on the
    # cliffs; the gullies a little darker and the ribs a little lighter (where the sky reaches less); snow bare,
    # the rock round it given at least a light tone so the snowfields read as the white shapes they are
    Tsun = 0.5 * np.clip((LIT - L) / (LIT - DARK), 0, 1) ** SUN_GAMMA
    # the light tone gathers on the facets turned a little from the sun (darker than the ground round them), so
    # a lit face is marked in groups with paper between, not evenly
    facet = np.clip((cv2.GaussianBlur(L.astype(np.float32), (0, 0), 5.0) - L) / 0.07, -1, 1)
    Trock = (ROCK_T[0] + ROCK_T[1] * steep) * np.clip(0.4 + 1.0 * facet, 0, 1.4)
    T = np.maximum(Tsun, Trock) + GULLY_T * np.clip(-rm, 0, 1.3) - RIB_T * np.clip(rm, 0, 1)
    T = np.where((cover > 0.99) & (Ds > RANGE_M), np.maximum(T, SNOW_RIM * rim ** 0.7), T)
    T = T * (0.7 + 0.3 * far_w(Ds))
    T = np.clip(T, 0, 0.6)
    allow = on_range & (snowy == 0) & (wood < WOOD_FRINGE) & ~belt
    allow = cv2.erode(allow.astype(np.uint8), np.ones((3, 3), np.uint8)).astype(bool)
    OS = 2
    barrier = np.zeros((HM * OS, W * OS), np.uint8)
    for q, *_ in ridges:
        cv2.polylines(barrier, [np.round(q * OS).astype(np.int32).reshape(-1, 1, 2)], False, 1, thickness=1)
    cv2.polylines(barrier, [np.round(sky * OS).astype(np.int32).reshape(-1, 1, 2)], False, 1, thickness=1)
    near_sky = np.zeros((HM, W), np.uint8)
    cv2.polylines(near_sky, [np.round(sky).astype(np.int32).reshape(-1, 1, 2)], False, 1, thickness=7)
    tx, ty = np.cos(ang).astype(np.float32), np.sin(ang).astype(np.float32)
    rock_ok = on_range & (snowy == 0) & (wood < 0.6) & ~belt

    # 6. couloirs (the mid scale's gullies, long) and the face's structure (the fine scale's ribs and gullies,
    # short and broken), followed down the fall line; the hatching stops at them
    def lines_of(strength, hi_pct, lo_pct, min_len, clear, cap):
        st_ = cv2.GaussianBlur(np.clip(strength, 0, None).astype(np.float32), (0, 0), 0.8)
        got = follow_lines(st_, tx, ty, hi=float(np.percentile(st_[rock_ok], hi_pct)), lo=float(np.percentile(st_[rock_ok], lo_pct)),
                           min_len=min_len, allow=rock_ok, clear=clear, turn=0.78)
        out = []
        for q, _s in got[:cap]:
            keep = near_sky[np.clip(q[:, 1].astype(int), 0, HM - 1), np.clip(q[:, 0].astype(int), 0, W - 1)] == 0
            for a, b_ in runs_of(keep):
                qq = smooth_line(q[a : b_ + 1], 1.0)
                if length(qq) >= min_len:
                    out.append(qq)
        return out

    couloirs = lines_of(-rm, 97.5, 90, 16, 3, COULOIRS)
    for qq in couloirs:
        cv2.polylines(barrier, [np.round(qq * OS).astype(np.int32).reshape(-1, 1, 2)], False, 1, thickness=1)
    f_gullies = lines_of(-rf, 93, 80, 7, 2, 100000)
    f_ribs = lines_of(rf, 93, 80, 7, 2, 100000)

    firm = np.maximum(np.clip(Tsun / 0.3, 0, 1), rim ** 0.7)  # 0 in full sun, 1 in shade and at the snow's edge

    def shade_of(x, y):
        xi, yi = min(W - 1, max(0, int(x))), min(HM - 1, max(0, int(y)))
        return float(firm[yi, xi])

    def how_hatch(x, y):
        s_ = shade_of(x, y)
        return 7 + 21 * s_, 22 + 74 * s_, 5.5 - 4.5 * s_

    def how_fine(x, y):
        s_ = shade_of(x, y)
        return 4 + 8 * s_, 10 + 22 * s_, 4.5 - 2.0 * s_

    gully_strokes = cut(f_gullies, rng, 0, 0, 0, 3.5, how=how_fine)
    rib_strokes = cut(f_ribs, rng, 0, 0, 0, 3.5, how=lambda x, y: (lambda a: (a[0] * 0.8, a[1] * 0.8, a[2] * 1.3))(how_fine(x, y)))
    couloir_strokes = cut(couloirs, rng, 18, 60, 2.2, 6)
    for qq in gully_strokes:
        cv2.polylines(barrier, [np.round(qq * OS).astype(np.int32).reshape(-1, 1, 2)], False, 1, thickness=1)

    c1 = np.minimum(T, INK_MAX)
    sep = np.where(c1 >= INK_MIN, PEN / np.maximum(c1, 1e-3), 1e9).astype(np.float32)
    h1, _ = hatch(ang, sep, allow, barrier, sep_max=PEN / INK_MIN, min_len=5, min_len_k=1.8)
    hatches = cut(h1, rng, 0, 0, 0, 3.5, how=how_hatch)

    # 7. the timber, as conifers: on the slopes, and the belt at the range's foot; then the sage flat in front
    rt = np.random.default_rng(1005)  # its own sequence, so the rock's lifts do not move when the trees change
    slope_trees = timber(wood, Ds, cover, Tsun, rt)
    yt_belt = foot_s - BELT_UP
    yb_belt = foot_s + band_h
    belt_back, belt_front = belt_trees(yt_belt, yb_belt, stands, rt)
    # behind a tree of the near edge, the belt's small trees are left out where they would bury it
    near_mask = np.zeros((H * 4, W * 4), np.uint8)
    for tx_, ty_, h_, _ in belt_front:
        tree_body(near_mask, tx_, ty_, h_, grow=0.3)
    belt_back = [b_ for b_ in belt_back if not near_mask[min(H * 4 - 1, int((b_[1] - 0.5 * b_[2]) * 4)), min(W * 4 - 1, int(b_[0] * 4))]]
    yh = cv2.GaussianBlur(yb_belt.astype(np.float32).reshape(1, -1), (0, 0), 60.0).ravel()
    bushes, stip_rows = plain(yb_belt, yh, belt_front, np.random.default_rng(PLAIN_SEED))  # its own sequence too
    log(f"pen: trees on the slopes {len(slope_trees)}, the belt {len(belt_back)}, its near edge {len(belt_front)}; bushes {len(bushes)}")

    # ---- order and weight
    y_top = float(sky[:, 1].min())
    y_foot = (A_TOP - 0.25) * EXAGGERATE / STEP
    noise = cv2.resize(rng.uniform(-1, 1, (6, 24)).astype(np.float32), (W, H), interpolation=cv2.INTER_CUBIC)

    def u_of(p, at="mean"):
        y = float(p[:, 1].min() if at == "top" else p[:, 1].mean())
        x = float(np.clip(p[:, 0].mean(), 0, W - 1))
        n = float(noise[int(np.clip(y, 0, H - 1)), int(x)])
        return float(np.clip((y - y_top) / (y_foot - y_top) + 0.05 * n, 0, 1))

    def down(p):  # from its top end
        return p[::-1] if p[0, 1] > p[-1, 1] else p

    def at(img, p):
        xi = np.clip(p[:, 0].astype(int), 0, W - 1)
        yi = np.clip(p[:, 1].astype(int), 0, HM - 1)
        return img[yi, xi]

    strokes = []  # (kind, pts, weight, t0)
    woods = np.maximum(wood, wood_belt)
    y_low_crest = y_top + 0.5 * (y_foot - y_top)
    for q, dm, j, d in ridges:
        w = min(1.2, 0.62 + 0.5 * float(far_w(dm)) + 0.1 * min(1.0, (j - math.log(JUMP)) / 0.25))
        q = q if q[0, 0] < q[-1, 0] else q[::-1]
        t0 = SKY_T * 0.6 + RK * 0.5 * u_of(q, "top") + float(rng.uniform(0, 0.02))
        # the pen lifts now and then along a crest, so a long one is not a ruled line
        for run in cut([q], rng, 45, 170, 1.4, 4):
            if float(at(woods, run).mean()) > 0.3:  # a crest inside the timber: the trees carry it, not a line
                continue
            if float(run[:, 1].mean()) > y_low_crest:  # low on the range a long crest is broken more often
                for part_ in cut([run], rng, 22, 60, 2.6, 4):
                    if float(at(woods, part_).mean()) <= 0.2:
                        for piece, pw in taper(part_, w * 0.9, rng):
                            strokes.append((K["ridge"], piece, pw, t0 + 0.002 * float(part_[0, 0] - q[0, 0]) / W))
                continue
            for piece, pw in taper(run, w, rng):
                strokes.append((K["ridge"], piece, pw, t0 + 0.002 * float(run[0, 0] - q[0, 0]) / W))
    for p in couloir_strokes:
        p = down(p)
        dm = float(np.nanmedian(at(Ds, p)))
        s_ = float(np.mean([shade_of(x, y) for x, y in p[:: max(1, len(p) // 4)]]))
        w = (0.7 + 0.35 * s_) * (0.75 + 0.25 * float(far_w(dm)))
        strokes.append((K["gully"], p, w, SKY_T * 0.8 + RK * 0.55 * u_of(p, "top") + float(rng.uniform(0, 0.02))))
    for kind, group, w0, w1 in (("gully", gully_strokes, 0.62, 0.5), ("rib", rib_strokes, 0.6, 0.35)):
        for p in group:
            p = down(p)
            dm = float(np.nanmedian(at(Ds, p)))
            s_ = shade_of(*p[len(p) // 2])
            w = (w0 + w1 * s_) * (0.8 + 0.2 * float(far_w(dm)))
            strokes.append((K[kind], p, w, SKY_T + RK * 0.68 * u_of(p) + float(rng.uniform(-0.012, 0.012))))
    for p in hatches:
        t = float(at(T, p).mean())
        sh_ = float(at(shade, p).mean())
        w = 0.74 + 0.42 * min(1.0, t / INK_MAX) ** 1.5 + (HEAVY - 1.0) * sh_
        strokes.append((K["hatch"], down(p), min(HEAVY, w), SKY_T + RK * 0.70 * u_of(p) + float(rng.uniform(-0.01, 0.01))))
    # the timber: neighbouring trees in one pass of the pen (a record), lifted between them
    for grp in group_marks(slope_trees, key=lambda m_: (int(m_[1] // 6), m_[0]), max_gap=16.0, most=10):
        subs = [conifer(x, y, h, rt, sh) for x, y, h, sh in grp]
        w = 1.0 + 0.35 * float(np.mean([g_[3] for g_ in grp])) + 0.1 * rt.random()
        t0 = SKY_T + RK * 0.72 * u_of(np.array([[grp[0][0], grp[0][1]]])) + 0.03 + float(rt.uniform(-0.01, 0.01))
        strokes.append((K["tree"], subs, w, t0))
    for grp in group_marks(belt_back, key=lambda m_: (int(m_[1] // 3), m_[0]), max_gap=12.0, most=12):
        subs = [conifer(x, y, h, rt, sh) for x, y, h, sh in grp]
        t0 = BELT_T[0] + (BELT_T[1] - BELT_T[0]) * (0.85 * grp[0][0] / W) + float(rt.uniform(-0.006, 0.006))
        strokes.append((K["tree"], subs, 1.35 + 0.15 * rt.random(), t0))
    for grp in group_marks(belt_front, key=lambda m_: m_[0], max_gap=24.0, most=8):
        subs = []
        for x, y, h, sh in grp:  # each with its shadow on the flat, falling right
            subs.append(conifer(x, y, h, rt, sh))
            subs.append(np.array([[x - 0.12 * h, y + 0.45], [x + rt.uniform(0.35, 0.6) * h, y + 0.45 + rt.uniform(0.0, 0.4)]]))
        t0 = BELT_T[0] + (BELT_T[1] - BELT_T[0]) * (0.1 + 0.9 * grp[0][0] / W) + float(rt.uniform(-0.006, 0.006))
        strokes.append((K["tree"], subs, 1.45 + 0.05 * rt.random(), t0))
    # the flat: the ground's rows from the far edge forward, each in runs along it; the bushes with their row
    for v, dash in stip_rows:
        run = []
        for d_ in dash:
            if run and (len(run) >= 110 or d_[0] - run[-1][2] > 16.5):
                strokes.append((K["stip"], run, 0.95 + 0.15 * v, PLAIN_T[0] + (PLAIN_T[1] - PLAIN_T[0]) * v ** 0.85 + 0.03 * run[0][0] / W))
                run = []
            run.append(d_)
        if run:
            strokes.append((K["stip"], run, 0.95 + 0.15 * v, PLAIN_T[0] + (PLAIN_T[1] - PLAIN_T[0]) * v ** 0.85 + 0.03 * run[0][0] / W))
    for subs, v, x, y, S, what in bushes:
        w = (0.95 + 0.42 * min(1.0, v) ** 1.1) * {"sage": 1.0, "rabbit": 0.85, "grass": 0.85}[what]
        t0 = PLAIN_T[0] + (PLAIN_T[1] - PLAIN_T[0]) * min(1.0, v) ** 0.85 + 0.015 + 0.03 * x / W + float(rt.uniform(-0.005, 0.005))
        strokes.append((K["sage"], subs, w, t0))
    strokes = [(k, p, w, float(np.clip(t, 0.0, 0.985))) for k, p, w, t in strokes]
    strokes, sky_pieces, tails = fade_sides(strokes, sky, sky_d, far_w, rng)
    strokes.sort(key=lambda s_: s_[3])
    info = {"sun": {"azimuth_deg": round(az, 2), "altitude_deg": round(alt, 2)},
            "shadow_share_of_range": round(float((shf[m & (np.nan_to_num(dist) > RANGE_M)] > 0.5).mean()), 4)}
    return {"rec": rec, "strokes": strokes, "sky": sky, "sky_pieces": sky_pieces, "tails": tails, "info": info, "yh": yh, "yb": yb_belt,
            "valley_edges": valley_edges, "T": T, "allow": allow, "ang": ang, "L": L, "Ds": Ds, "snow": snow, "wood": wood, "snowy": snowy, "Tsun": Tsun, "glacier": pool(np.where(m, P["glacier"], 0.0))}


def taper(q, w, rng):
    """A ridge line as the pen draws it where the ridge sinks into the face behind: its last stretch at each end
    in two steps of a lighter pen (the end of a crest is where the jump in distance runs out)."""
    n = length(q)
    if n < 26:
        return [(q, w * 0.8)]
    d = np.concatenate([[0], np.cumsum(np.hypot(*np.diff(q, axis=0).T))])
    out = []
    a = rng.uniform(5, 9)
    b = a + rng.uniform(5, 9)
    a2 = n - rng.uniform(5, 9)
    b2 = a2 - rng.uniform(5, 9)
    cuts = [0.0, a, b, b2, a2, n]
    ws = [w * 0.55, w * 0.78, w, w * 0.78, w * 0.55]
    for (u, v), ww in zip(zip(cuts[:-1], cuts[1:]), ws):
        i0, i1 = int(np.searchsorted(d, u)), int(np.searchsorted(d, v))
        piece = q[max(0, i0 - 1) : min(len(q), i1 + 1)]
        if len(piece) >= 2:
            out.append((piece, ww))
    return out


# --- the timber, as conifers --------------------------------------------------------------------------------------
#
# The sun at 2 p.m. stands south-southwest, some 70 degrees to the left of the view from the gate (west): a tree's or
# a bush's left side is in the light, its right side in shade, and what it casts falls to the right and towards the
# viewer. Every mark below follows that.


def conifer(x, y, h, rng, shade=0.0):
    """One conifer, in one line of the pen: from its pointed top down the axis through tiers of downswept branches,
    alternately left and right and wider lower down, then the trunk to the ground at (x, y). The right side (the
    shade) is fuller: its branches longer, the left's shorter and now and then left out (less so in shade, `shade`
    0..1). About one in four is a lodgepole: narrower, its crown higher on a longer bare trunk. Returns (n, 2)."""
    lodge = rng.random() < 0.26
    hw = h * (rng.uniform(0.12, 0.17) if lodge else rng.uniform(0.17, 0.25))
    trunk = h * (rng.uniform(0.2, 0.32) if lodge else rng.uniform(0.03, 0.1))
    lean = rng.uniform(-0.045, 0.045) * h
    crown = h - trunk

    def axis(f):  # f: 0 at the top, 1 at the crown's foot
        return np.array([x + lean * (1 - f * crown / h), y - h + f * crown])

    if h < 4.6:  # small and far: a spire, one branch each side
        a = axis(0.0)
        l_ = (0.7 + 0.25 * shade) * rng.uniform(0.8, 1.15)
        return np.array([a, axis(0.62) + [-hw * l_, rng.uniform(0.0, 0.25) * hw], axis(0.5), [x + hw * rng.uniform(0.9, 1.25), y - rng.uniform(0.0, 0.12) * h]])
    tiers = int(np.clip(round(crown / (1.15 + 0.12 * max(0.0, h - 5.0)) + rng.uniform(-0.6, 0.6)), 2, 9))  # big ones: tiers further apart
    fs = np.linspace(0.16, 1.0, tiers) + rng.uniform(-0.3, 0.3, tiers) / tiers
    fs = np.sort(np.clip(fs, 0.1, 1.0))
    pts = [axis(0.0), axis(rng.uniform(0.07, 0.13))]
    side = 1 if rng.random() < 0.5 else -1
    for k, f in enumerate(fs):
        right = side > 0
        ln = hw * (0.25 + 0.75 * f ** 0.9) * rng.uniform(0.75, 1.2) * (1.0 if right else 0.66 + 0.24 * shade)
        if not right and rng.random() < 0.22 * (1 - shade):
            side = -side
            continue
        a = axis(f)
        droop = ln * rng.uniform(0.35, 0.85)
        pts.append(a + [side * ln, droop])
        back = min(1.0, f + rng.uniform(0.2, 0.5) / tiers)
        pts.append(axis(back))
        side = -side
    pts.append(axis(1.0))
    pts.append(np.array([x + rng.uniform(-0.12, 0.12), y]))
    return np.array(pts)


def tree_body(mask, x, y, h, grow=0.6):
    """Mark a tree's outline (a narrow triangle on its trunk) on a mask, so what lies behind it can be left out."""
    hw = 0.22 * h + grow
    poly = np.array([[x, y - h - grow], [x - hw, y + 0.4], [x + hw, y + 0.4]])
    cv2.fillPoly(mask, [np.round(poly * 16).astype(np.int32).reshape(-1, 1, 2)], 1, shift=2)  # a quarter-px mask


def timber(wood, Ds, cover, Tsun, rng):
    """The timber on the range's slopes: small conifers, scattered in jittered cells (dx_k by row_k times a tree's
    height; every cell jittered whole, so no rows show), a cell holding a tree as often as the wood wants one. A
    tree's height is a conifer's at its distance, and varies. Returns [(x, y, h, shade)]."""
    out = []
    ys_, xs_ = np.nonzero(wood > 0.03)
    if not len(ys_):
        return out
    hd_of = np.clip(TREE_H * 17000.0 / np.maximum(Ds, 3000.0), TREE_H_MIN, TREE_H_MAX)
    y = float(ys_.min()) - 1.0
    y_end = float(ys_.max()) + 1.0
    hh, ww = wood.shape
    while y < y_end:
        yi0 = min(hh - 1, max(0, int(y)))
        live = wood[yi0] > 0.03
        hd_row = float(np.median(hd_of[yi0, live])) if live.any() else 3.0
        dy = ROW_K * hd_row
        x = float(rng.uniform(0, TREE_DX * hd_row))
        while x < ww - 1:
            dx = TREE_DX * hd_row
            tx_ = x + rng.uniform(0, dx)
            ty_ = y + rng.uniform(0, dy)
            xi, yi = min(ww - 1, int(tx_)), min(hh - 1, int(ty_))
            x += dx
            d = float(wood[yi, xi])
            if d <= 0.03 or rng.random() > d:
                continue
            h = float(hd_of[yi, xi]) * rng.uniform(0.7, 1.12) * (0.75 + 0.25 * min(1.0, d))
            if rng.random() < 0.06:
                h *= rng.uniform(1.15, 1.35)
            if ty_ - h < 1 or cover[int(ty_ - h), xi] < 0.5:
                continue
            out.append((tx_, ty_, h, min(1.0, float(Tsun[yi, xi]) / 0.3)))
        y += dy
    return out


def belt_trees(yt, yb, stands, rng):
    """The belt of timber along the range's foot, between yt (its top, up the lowest slopes) and yb (its foot, where
    the flat begins), per column: small conifers close together, merging into one dark tone, a little larger
    towards the front; and along its near edge stands of taller trees, one to ten together, standing a little out
    on the flat. Between the stands the belt's foot draws back a few px, so the flat runs in under it and its lower
    edge is scalloped, not ruled. Returns (back [(x, y, h, shade)], front [...])."""
    back, front = [], []
    recess = 1.5 + 4.5 * _wander(rng, (1, W), 30, 2)[0]  # how far the belt's foot draws back between stands
    x = float(rng.uniform(0, 30))
    while x < W - 1:
        n = int(rng.integers(1, 11))  # a stand: one tree to ten
        hg = rng.uniform(7.5, 12.0)
        dy = rng.uniform(0.5, 4.5)  # how far out on the flat the stand stands
        x_a = x
        for k in range(n):
            if x >= W - 1:
                break
            xi = int(x)
            edge = min(k, n - 1 - k) / max(1.0, n / 2)  # smaller at a stand's ends
            h = hg * rng.uniform(0.75, 1.2) * (0.75 + 0.3 * edge) * (rng.uniform(1.15, 1.35) if rng.random() < 0.1 else 1.0)
            front.append((x, yb[xi] + dy + rng.uniform(-1.2, 1.8), h, 0.3))
            x += h * rng.uniform(0.28, 0.7)
        a_, b_ = max(0, int(x_a - 8)), min(W, int(x + 8))
        recess[a_:b_] = np.minimum(recess[a_:b_], np.abs(np.arange(a_, b_) - 0.5 * (x_a + x)) / max(4.0, 0.5 * (x - x_a) + 8) * 2.0)
        x += rng.uniform(18, 110)
    foot = yb - cv2.GaussianBlur(recess.astype(np.float32).reshape(1, -1), (0, 0), 3.0).ravel()
    y = float(yt.min())
    while y < float(foot.max()):
        x = float(rng.uniform(0, 2))
        while x < W - 1:
            xi = int(x)
            q = (y - yt[xi]) / max(4.0, foot[xi] - yt[xi])  # 0 at the belt's top, 1 at its foot
            h = (2.8 + 2.0 * float(np.clip(q, 0, 1)) ** 1.4) * rng.uniform(0.8, 1.15)
            step = 0.68 * h * rng.uniform(0.6, 1.4)
            if 0 <= q <= 1.0:
                ty_ = y + rng.uniform(0, 0.7 * h)
                dens = 0.92 * (0.75 + 0.25 * stands[min(HM - 1, max(0, int(y))), xi])
                if ty_ < foot[xi] + 0.5 and rng.random() < dens:
                    back.append((x + rng.uniform(-0.3, 0.3) * h, ty_, h, 0.6))
            x += step
        y += 0.6 * (2.8 + 1.6 * float(np.clip((y - yt.mean()) / max(4.0, float((foot - yt).mean())), 0, 1)))
    return back, front


def group_marks(marks, key, max_gap=40.0, most=12):
    """Neighbouring marks (each (x, y, ...), sorted by key) gathered into records of up to `most`, a record being one
    pass of the pen with lifts between its marks."""
    marks = sorted(marks, key=key)
    out, cur = [], []
    for m_ in marks:
        if cur and (len(cur) >= most or abs(m_[0] - cur[-1][0]) > max_gap or abs(m_[1] - cur[-1][1]) > 6):
            out.append(cur)
            cur = []
        cur.append(m_)
    if cur:
        out.append(cur)
    return out


# --- the sage flat in front, drawn (not measured) -------------------------------------------------------------------
#
# The elevation model has no sagebrush and the march stops at the valley floor below the range; everything below the
# belt is drawn, from Jack's photographs of this ground. The flat is laid out in perspective from its far edge (the
# belt's foot) to the sheet's foot: a bush's size is its depth's scale, (v + E) / (1 + E) of a bush at the foot,
# where v is 0 at the far edge and 1 at the foot.

SAGE_NEAR = 64.0  # a big sagebrush's width at the sheet's foot, px
PLAIN_E = 0.055
PLAIN_SEED = 1008  # the flat's own random sequence (chosen by eye among a few: a full foreground)
SAGE_RABBIT = 0.05  # the share of rabbitbrush among the bushes


def _envelope(rng, n=64):
    """A bush's crown seen from the side: its top's height over u in -1..1 (1 at the crown's top), rounded and
    lumpy, two to four lobes, a little lopsided."""
    u = np.linspace(-1, 1, n)
    top = (1 - u * u).clip(0) ** rng.uniform(0.42, 0.62)
    lob = np.zeros(n)
    for _ in range(int(rng.integers(2, 5))):
        c, w_, a = rng.uniform(-0.8, 0.8), rng.uniform(0.18, 0.4), rng.uniform(0.08, 0.26)
        lob += a * np.exp(-(((u - c) / w_) ** 2))
    top = top * (0.85 + lob - lob.mean() * 0.5) * (1 + rng.uniform(-0.15, 0.15) * u)
    return u, np.clip(top, 0, 1.4)


def sage(x, y, S, rng):
    """One sagebrush, `S` px wide, its foot at (x, y). Far off, a fan of three or four strokes. Nearer, a rounded,
    lumpy crown (_envelope) of overlapping clusters of leaves, each drawn as short strokes radiating up and out from
    the cluster's foot, the clusters close enough to make one mound down to the ground, lopsided now and then; on the
    big ones a few crooked woody stems show at the base. The sun is to the left: a cluster's strokes on its left
    are fewer and only their outer ends (the silver leaves in the light, paper inside), on its right more and longer,
    and the clusters on the shrub's right and low down closer still. A few short level strokes under it, its shadow,
    fall right. Returns (subpaths, body polygon)."""
    Hh = S * rng.uniform(0.55, 0.75)
    u_e, top = _envelope(rng)
    tilt = rng.uniform(-0.08, 0.08)
    subs = []

    def top_at(u):
        return float(np.interp(u, u_e, top)) * Hh

    if S < 4.5:  # far: a fan of three or four
        n = int(rng.integers(2, 5))
        for u in np.sort(rng.uniform(-1, 1, n)):
            subs.append(np.array([[x + u * 0.12 * S, y], [x + u * 0.5 * S + tilt * Hh, y - max(0.5, top_at(u) * rng.uniform(0.75, 1.05))]]))
        if rng.random() < 0.4:
            subs.append(np.array([[x - 0.05 * S, y + 0.3], [x + 0.55 * S + 0.5, y + 0.3]]))
    else:
        # the clusters: a top row along the crown and, on bigger ones, a row under it, overlapping
        lobes = []
        nl = int(np.clip(round(S / 9 + rng.uniform(0.5, 1.8)), 1, 8))
        us = np.sort(np.clip(np.linspace(-0.6, 0.6, nl) + rng.uniform(-0.2, 0.2, nl), -0.75, 0.75)) if nl > 1 else np.array([rng.uniform(-0.15, 0.15)])
        for u in us:
            r = S * rng.uniform(0.24, 0.32) * (1.1 - 0.3 * abs(u)) if nl > 1 else S * rng.uniform(0.45, 0.55)
            cy = y - max(r * 0.35, top_at(u) - r * rng.uniform(0.85, 1.0))
            lobes.append((x + u * 0.52 * S + tilt * (y - cy), cy, r, u))
        if S >= 20:
            for u in np.sort(rng.uniform(-0.65, 0.65, int(np.clip(round(S / 18 + rng.uniform(0, 1.2)), 1, 4)))):
                r = S * rng.uniform(0.17, 0.24)
                lobes.append((x + u * 0.48 * S, y - r * rng.uniform(0.3, 0.55), r, u))
        if S >= 28:  # woody stems at the base, between the low clusters
            for _ in range(int(rng.integers(2, 4))):
                bx = x + rng.uniform(-0.16, 0.16) * S
                kx = bx + rng.uniform(-0.06, 0.06) * S
                subs.append(np.array([[bx, y + 0.2], [kx, y - rng.uniform(0.1, 0.16) * Hh], [kx + rng.uniform(-0.07, 0.07) * S, y - rng.uniform(0.22, 0.32) * Hh]]))
        for k, (cx, cy, r, u) in enumerate(lobes):
            right = (u + 1) / 2  # 0 at the shrub's left, 1 at its right
            low = k >= nl
            n = int(np.clip(round((2.6 + 0.18 * S) * (0.55 + 0.7 * right) * (1.15 if low else 1.0)), 3, 16))
            foot = np.array([cx, cy + r * 0.45])
            for a in np.sort(rng.uniform(-1, 1, n)):
                ang = -math.pi / 2 + a * 1.4 + rng.uniform(-0.08, 0.08)  # a fan up and out, the outer ones low
                rr = r * rng.uniform(0.85, 1.15)
                tip = foot + rr * np.array([math.cos(ang), math.sin(ang)])
                lit = a < 0  # this side of the cluster is towards the sun
                if lit and rng.random() < 0.3 * (1 - right):
                    continue
                a0 = rng.uniform(0.4, 0.7) if lit else rng.uniform(0.05, 0.45)
                s0 = foot + a0 * (tip - foot)
                bend = np.array([-(tip - foot)[1], (tip - foot)[0]]) * rng.uniform(-0.08, 0.08)
                subs.append(np.array([s0, 0.5 * (s0 + tip) + bend, tip]) if S >= 26 else np.array([s0, tip]))
        # its shadow: short level strokes, broken, falling right and a little towards the viewer
        for k in range(1 + int(S / 30)):
            yy = y + 0.4 + 1.1 * k * max(0.7, S / 34)
            x0 = x - (0.22 - 0.06 * k) * S + rng.uniform(-0.05, 0.05) * S
            x1 = x + (0.5 - 0.14 * k) * S * rng.uniform(0.8, 1.1)
            cut_ = x0 + (x1 - x0) * rng.uniform(0.35, 0.65)
            for a_, b_ in ((x0, cut_ - rng.uniform(0.6, 1.6)), (cut_ + rng.uniform(0.6, 1.6), x1)):
                if b_ - a_ > 1:
                    subs.append(np.array([[a_, yy], [b_, yy + rng.uniform(-0.2, 0.2)]]))
    body = np.concatenate([[[x - 0.52 * S, y + 0.5]], np.stack([x + u_e * 0.52 * S + tilt * Hh, y - top * Hh * 1.05], axis=1)[::4], [[x + 0.52 * S, y + 0.5]]])
    return subs, body


def rabbitbrush(x, y, S, rng):
    """One rabbitbrush, `S` px wide at its foot (x, y): taller than the sage and finer, a few thin stems rising from
    the ground a little apart, bowing out, of different heights, each ending in a small tuft of flowerheads (three
    short strokes). Returns (subpaths, body polygon)."""
    Hh = S * rng.uniform(0.85, 1.1)
    n = int(np.clip(round(2 + S * 0.22), 3, 10))
    subs = []
    tilt = rng.uniform(-0.07, 0.07)
    for u in np.sort(rng.uniform(-1, 1, n)):
        b = np.array([x + u * 0.16 * S + rng.uniform(-0.04, 0.04) * S, y])
        t = np.array([x + u * 0.42 * S + tilt * Hh + rng.uniform(-0.06, 0.06) * S, y - Hh * (1 - 0.2 * u * u) * rng.uniform(0.7, 1.0)])
        m = b + 0.55 * (t - b) + [u * rng.uniform(0.0, 0.06) * S + rng.uniform(-0.03, 0.03) * S, 0]
        subs.append(np.array([b, m, t]) if S >= 9 else np.array([b, t]))
        if S >= 9:  # the top splits into two or three short twigs, carrying on upwards (the flowerheads)
            d = (t - m) / (np.hypot(*(t - m)) + 1e-6)
            base_a = math.atan2(d[1], d[0])
            for da in rng.uniform(-0.45, 0.45, int(rng.integers(2, 4))):
                fl = S * rng.uniform(0.07, 0.13)
                f0 = t - d * fl * 0.6
                subs.append(np.array([f0, f0 + fl * np.array([math.cos(base_a + da), math.sin(base_a + da)])]))
    if S >= 5:
        subs.append(np.array([[x - 0.1 * S, y + 0.35], [x + 0.4 * S, y + 0.35]]))
    body = np.array([[x - 0.48 * S, y + 0.5], [x - 0.48 * S + tilt * Hh, y - Hh], [x + 0.48 * S + tilt * Hh, y - Hh], [x + 0.48 * S, y + 0.5]])
    return subs, body


def fleck(x, y, s, rng):
    """A tuft of grass between the bushes: two to four short strokes fanned up from one place. Returns subpaths."""
    out = []
    k = int(rng.integers(3, 6))
    for a in np.sort(rng.uniform(-0.5, 0.5, k)):
        a = -math.pi / 2 + a + rng.uniform(-0.08, 0.08)
        ln = s * rng.uniform(0.45, 1.0) * (1 - 0.4 * abs(a + math.pi / 2))
        b = np.array([x + (a + math.pi / 2) * 0.35 * s, y])
        out.append(np.array([b, b + ln * np.array([math.cos(a), math.sin(a)])]))
    return out


def plain(yb, yh, front_trees, rng):
    """The sage flat, from the belt's foot (yb, ragged, per column; yh its smoothed line, for the perspective) to the
    sheet's foot: bushes, then the ground's stipple round them. Bushes are laid nearest first, each claiming the paper
    its crown covers, so a farther bush or the ground's marks behind it are left out there; the rows of stipple and
    fine level dashes run closest at the far edge and open towards the foot, broken into patches. Returns (bushes
    [(subpaths, v, x, y, S, rabbit)], dashes [(row v, [(x0, y0, x1, y1), ...])])."""
    claim = np.zeros((H * 4, W * 4), np.uint8)  # quarter-px mask of what is already drawn in front
    for tx, ty, h, _ in front_trees:
        tree_body(claim, tx, ty, h, grow=0.9)
    patches = _wander(rng, (H, W), 120, 3)
    fine = _wander(rng, (H, W), 14, 2)

    def vv(x, y):
        return float((y - yh[int(np.clip(x, 0, W - 1))]) / (H - yh[int(np.clip(x, 0, W - 1))]))

    def size(v):
        return SAGE_NEAR * (max(v, 0.0) + PLAIN_E) / (1 + PLAIN_E)

    def free(poly, frac=0.25):
        lo = poly.min(axis=0)
        hi = poly.max(axis=0)
        x0, y0 = int(lo[0] * 4) - 1, int(lo[1] * 4) - 1
        x1, y1 = int(hi[0] * 4) + 2, int(hi[1] * 4) + 2
        x0c, y0c = max(0, x0), max(0, y0)
        x1c, y1c = min(W * 4, x1), min(H * 4, y1)
        if x1c <= x0c or y1c <= y0c:
            return False
        reg = claim[y0c:y1c, x0c:x1c]
        m = np.zeros_like(reg)
        cv2.fillPoly(m, [np.round((poly * 4 - [x0c, y0c]) * 4).astype(np.int32).reshape(-1, 1, 2)], 1, shift=2)
        a = int(m.sum())
        return a > 0 and (reg & m).sum() <= frac * a

    def take(poly):
        cv2.fillPoly(claim, [np.round(poly * 16).astype(np.int32).reshape(-1, 1, 2)], 1, shift=2)

    bushes = []
    # candidate places, row by row from the far edge forward, each row as deep as its bushes
    cands = []
    v = 0.004
    while v < 1.06:
        S = size(v)
        g = 3.1 - 1.1 * min(v, 1.0)  # bushes this many widths apart along a row (far: sparser for their size)
        x = float(rng.uniform(0, g * S))
        while x < W + S:
            xi = int(np.clip(x, 0, W - 1))
            y = yh[xi] + v * (H - yh[xi]) + rng.uniform(-0.3, 0.3) * S * 0.5
            p = 0.45 + 0.55 * min(1.0, v / 0.3)  # thinner at the far edge (they merge with the ground there)
            p *= float(sstep(0.2, 0.75, float(patches[min(H - 1, max(0, int(y))), xi]))) * 0.92 + 0.08  # stands and open ground
            if y > yb[xi] + 0.6 and rng.random() < p:
                cands.append((x + rng.uniform(-0.3, 0.3) * S, y, S * float(np.clip(rng.lognormal(-0.2, 0.42), 0.3, 1.45))))
            x += g * S * rng.uniform(0.55, 1.45)
        v += (0.55 + 0.3 * rng.random()) * S / (H - float(yh.mean())) * (0.62 if v < 0.15 else 1.0)
    for x, y, S in sorted(cands, key=lambda c: -c[1]):  # nearest first
        if x < -0.3 * S or x > W + 0.3 * S or y > H + 0.2 * S:
            continue
        v = vv(x, y)
        rabbit = rng.random() < SAGE_RABBIT * (0.4 if v < 0.12 else 1.0)
        subs, body = rabbitbrush(x, y, S * 0.8, rng) if rabbit else sage(x, y, S, rng)
        if not free(body, 0.3):
            continue
        take(body)
        bushes.append((subs, v, x, y, S, "rabbit" if rabbit else "sage"))
    # tufts of grass between them, smaller and more of them
    v = 0.03
    while v < 1.03:
        S = size(v)
        x = float(rng.uniform(0, 2.5 * S))
        while x < W:
            xi = int(np.clip(x, 0, W - 1))
            y = yh[xi] + v * (H - yh[xi]) + rng.uniform(-0.3, 0.3) * S * 0.4
            s_ = S * rng.uniform(0.14, 0.3)
            if y > yb[xi] + 1.5 and y < H - 0.5 and s_ > 1.2 and rng.random() < 0.25 + 0.6 * float(patches[min(H - 1, int(y)), xi]):
                if not claim[min(H * 4 - 1, int(y * 4)), min(W * 4 - 1, int(x * 4))] and not claim[min(H * 4 - 1, int((y - s_) * 4)), min(W * 4 - 1, int(x * 4))]:
                    bushes.append((fleck(x, y, s_, rng), v, x, y, s_, "grass"))
            x += S * rng.uniform(0.9, 3.2)
        v += 0.5 * S / (H - float(yh.mean()))
    # the ground: rows of stipple and short level dashes
    rows = []
    v = 0.0
    wob = [_wander(rng, (1, W), 120, 2)[0] - 0.5, _wander(rng, (1, W), 40, 2)[0] - 0.5]
    while v < 1.0:
        sp = 1.75 + 6.2 * v ** 1.3
        dash = []
        x = float(rng.uniform(0, 3))
        while x < W:
            xi = int(np.clip(x, 0, W - 1))
            L = (0.9 + 2.6 * v ** 1.15) * (rng.uniform(0.1, 0.4) if rng.random() < 0.3 else rng.uniform(0.55, 1.7))
            gap = (2.6 + 10.0 * v ** 1.1) * rng.gamma(1.6, 1 / 1.6)
            y = yh[xi] + v * (H - yh[xi]) + (0.8 + 2.5 * v) * wob[0][xi] + (0.4 + 0.8 * v) * wob[1][xi]
            yi = int(np.clip(y, 0, H - 1))
            dens = (0.25 + 0.95 * float(patches[yi, xi]) ** 1.3) * (0.55 + 0.6 * float(fine[yi, xi])) * (0.72 + 0.28 * min(1.0, v / 0.25))
            if y > yb[xi] + 0.9 and y < H - 0.8 and rng.random() < min(1.0, dens):
                tl = rng.uniform(-0.06, 0.06)
                y += rng.uniform(-0.18, 0.18) * sp
                x1 = min(W - 0.5, x + L)
                ok = True
                for px_, py_ in ((x, y), (0.5 * (x + x1), y), (x1, y)):
                    if claim[min(H * 4 - 1, int(py_ * 4)), min(W * 4 - 1, int(px_ * 4))]:
                        ok = False
                        break
                if ok:
                    dash.append((x, y, x1, y + tl * L))
                    if L < 0.6 and rng.random() < 0.3:  # a dot or two beside it
                        for _ in range(int(rng.integers(1, 3))):
                            dx_, dy_ = rng.uniform(0.9, 2.0), rng.uniform(-0.9, 0.9) * (0.5 + v)
                            x2, y2 = x1 + dx_, y + dy_
                            if x2 < W - 0.5 and not claim[min(H * 4 - 1, int(y2 * 4)), min(W * 4 - 1, int(x2 * 4))]:
                                dash.append((x2, y2, x2 + 0.15, y2))
                                x1 = x2 + 0.15
            x += L + gap
        rows.append((v, dash))
        v += sp * rng.uniform(0.8, 1.2) / (H - float(yh.mean()))
    return bushes, rows


EDGE = 0.055  # the fade's depth at the sheet's sides, a share of its width


def fade_sides(strokes, sky, sky_d, far_w, rng):
    """Left and right the drawing runs out as a pen drawing does (after the rock's fade_edges, simplified): each
    stroke has its own stopping place on a stop line that wanders down each side; strokes are trimmed there,
    their last stretch drawn thinner, and those wholly beyond it dropped. The skyline runs a little further and
    ends in a tail that thins to a point. Returns the strokes, the skyline as pieces of one weight each (left to
    right, for the page's SVG), and the tails."""
    depth = EDGE * W
    yl = _wander(rng, (H, 1), 90, 2)[:, 0]
    yr = _wander(rng, (H, 1), 90, 2)[:, 0]

    def F(p):
        yi = np.clip(p[:, 1].astype(int), 0, H - 1)
        return np.minimum(p[:, 0] / (depth * (0.45 + 0.9 * yl[yi])), (W - p[:, 0]) / (depth * (0.45 + 0.9 * yr[yi])))

    out = []
    for kind, p, w, t in strokes:
        if isinstance(p, list):  # many marks in one record: each kept or left out whole, past its own stopping place
            name = KINDS[kind]
            subs = []
            for sub in p:
                q = np.array([[sub[0], sub[1]], [sub[2], sub[3]]]) if name in PAIRS else sub
                f = F(q)
                if f.min() > 1.0 or f.mean() > rng.uniform(0.1, 1.0) ** 0.7:
                    subs.append(sub)
            if subs:
                out.append((kind, subs, w, t))
            continue
        f = F(p)
        if f.min() > 1.0:
            out.append((kind, p, w, t))
            continue
        stop = rng.uniform(0.15, 0.75) if KINDS[kind] != "ridge" else rng.uniform(0.05, 0.4)
        keep = f > stop
        for a, b in runs_of(keep):
            seg = p[a : b + 1]
            if len(seg) < 2 or length(seg) < (3 if KINDS[kind] in ("tree", "flat") else 5):
                continue
            depth_in = float(np.clip((f[a : b + 1].mean() - stop) / (1.0 - stop + 1e-6), 0, 1))
            out.append((kind, seg, w * (0.7 + 0.3 * depth_in), t))
    # the skyline: resampled every px, cut where it runs out, in pieces of one weight by its distance
    d = np.concatenate([[0], np.cumsum(np.hypot(*np.diff(sky, axis=0).T))])
    n = int(d[-1])
    tt = np.linspace(0, d[-1], n + 1)
    q = np.stack([np.interp(tt, d, sky[:, 0]), np.interp(tt, d, sky[:, 1])], axis=1)
    qd = np.interp(tt, d, sky_d)
    f = F(q)
    keep = f > rng.uniform(-0.05, 0.05)
    a, b = runs_of(keep)[0][0], runs_of(keep)[-1][1]
    q, qd = q[a : b + 1], qd[a : b + 1]
    wq = 0.78 + 0.42 * far_w(cv2.GaussianBlur(qd.reshape(1, -1).astype(np.float32), (0, 0), 25).ravel())
    wq = np.round(wq / 0.065) * 0.065
    tails = []
    tl = rng.uniform(45, 70)
    k0 = int(tl)
    k1 = len(q) - 1 - int(rng.uniform(45, 70))
    pen = PENS["skyline"] * W / REF_W
    tails.append((K["skyline"], _tail(q[: k0 + 1][::-1], pen * wq[k0]), float(wq[k0])))
    tails.append((K["skyline"], _tail(q[k1:], pen * wq[k1]), float(wq[k1])))
    pieces = []
    i = k0
    while i < k1:
        j = i
        while j < k1 and wq[j] == wq[i]:
            j += 1
        pieces.append((q[i : j + 1], float(wq[i])))
        i = j
    return out, pieces, tails


# --- the ranch gate, in the foreground ----------------------------------------------------------------------------
#
# Moosehead Ranch's gate, drawn (not measured) from Jack's photograph of it (IMG_2360, 8 August 2025, arriving): three
# tall peeled log uprights (the left one, a taller one in the middle, a pair at the right), short posts at their feet,
# one long log across the top, the brand (an M and an H sharing a leg, a bar under both, cut from iron) hanging from
# it by two hooks over the road; a pole gate closing the right span, a long brace across it, poles leaning against the
# outer posts, and a buck-and-rail fence running off to both sides. The viewer stands on the road a little outside it.
#
# Its perspective is the flat's: the flat recedes to a horizon E of its depth above the belt's foot (`plain`: a
# bush's size is (v + E) / (1 + E), so the horizon is v = -E); the gate is set on that ground with an eye 1.6 m up and
# its foot GATE_FOOT px down the flat, which puts its top log 5.6 m up at the sheet's top, so the gate stands round
# the range as it does in the photograph. Heights are drawn EXAGGERATE times as tall as widths, as the range's are.
# To keep the log clear of the peak finder (the pointer is looked for 70 CSS px above the skyline), the sheet has
# TOP_PX of paper added above the range; the range itself is not changed, only moved down by it.
#
# The hand is the range's pen: each log a contour, firm and heavier on its shade side, broken on the lit one; the
# sun at 2 p.m. stands to the left and in front, so only the left third of an upright is in the light and the rest is
# modelled with short strokes across the log, following its round (curved as the log's section is seen from below
# the eye or above it), closer in the core of the shade, with a little reflected light at the far edge; long checks
# and knots along the grain; the top log's underside dark. The brand is solid iron, the heaviest line in the drawing.
# The gate claims its own paper: a "paper" record is its silhouette (a little larger), which the page clears of the
# drawing under it when that part of the gate begins, so the gate is drawn over a finished drawing and nothing shows
# through it; within the gate the parts behind are cut where a nearer part stands. The road is cut into the flat
# (no bush or ground mark on it) and drawn with the flat; the gate is drawn last (GATE_T on), from the fences inward,
# the uprights rising from the ground, the top log across, the shading, the shadows, and the brand last of all.

TOP_PX = 175  # paper added above the range, px (for the gate's top log and the uprights' tops)
HS = H + TOP_PX  # the sheet's height with it
EYE = 1.6  # metres: the viewer's eye above the road
GATE_Z = 20.0  # metres to the gate (sets only the scale of what stands off its line)
GATE_FOOT = 614.0  # the gate's foot, px from the top of the drawing before TOP_PX
ROAD_VP = 470.0  # the road's vanishing point across, px (the camera's centre for the gate)
GATE_T = 0.80  # the gate's share of the drawing's time begins here (the rest of the drawing is in TIME_K of it)
TIME_K = 0.77  # every mark of the range and the flat is drawn in this share of its old time
PAGE_DRAW_S, PAGE_TAIL = 11.0, 0.4  # the page's drawing time and its tail (_wyoming-range-pen.ts: DRAW_S, TAIL)
GATE_SEED = 2360
SUN_SCREEN = np.array([-0.82, -0.57])  # towards the light, on the sheet (the sun to the left, high)


class _Cam:
    """The flat's perspective, in sheet px with TOP_PX added: (X across, Y up, Z away, metres) to the sheet."""

    def __init__(self, hz_old):
        self.hz = hz_old + TOP_PX
        self.gy = GATE_FOOT + TOP_PX
        self.fy = (GATE_FOOT - hz_old) * GATE_Z / EYE
        self.fx = self.fy / EXAGGERATE

    def p(self, X, Y, Z):
        X, Y, Z = np.broadcast_arrays(np.asarray(X, float), np.asarray(Y, float), np.asarray(Z, float))
        return np.stack([ROAD_VP + self.fx * X / Z, self.hz + self.fy * (EYE - Y) / Z], axis=-1)

    def ppm(self, Z):
        return self.fx / Z


def _smooth_noise(rng, n, scale, amp):
    a = rng.normal(0, 1, n + 8).astype(np.float32).reshape(1, -1)
    a = cv2.GaussianBlur(a, (0, 0), max(0.6, scale)).ravel()[4 : 4 + n]
    return a / (np.abs(a).max() + 1e-6) * amp


def _resample(P, step=1.0):
    d = np.concatenate([[0], np.cumsum(np.hypot(*np.diff(P, axis=0).T))])
    n = max(2, int(math.ceil(d[-1] / step)) + 1)
    t = np.linspace(0, d[-1], n)
    return np.stack([np.interp(t, d, P[:, 0]), np.interp(t, d, P[:, 1])], axis=1)


def _ccw(poly):
    x, y = poly[:, 0], poly[:, 1]
    a = 0.5 * float(np.dot(x, np.roll(y, -1)) - np.dot(y, np.roll(x, -1)))
    return poly if a > 0 else poly[::-1]


class _Log:
    """One log of the gate: its centreline C (sheet px, from its start: the ground for an upright, the left for a
    log across), half-width hw per point, and the cross-section's bow b per point (px, along the log: + towards its
    end). u runs across it from -1 (the lit edge) to 1 (the shade edge)."""

    def __init__(self, C, hw, rng, bow=None, wob=0.45, knots=0):
        self.C = _resample(np.asarray(C, float), 1.0)
        n = len(self.C)
        self.n = n
        t = np.gradient(self.C, axis=0)
        t /= np.hypot(*t.T)[:, None] + 1e-9
        self.T = t
        nrm = np.stack([-t[:, 1], t[:, 0]], axis=1)
        s = 1.0 if float(np.mean(nrm @ SUN_SCREEN)) < 0 else -1.0
        self.Nu = nrm * s  # towards the shade edge
        self.hw = np.interp(np.linspace(0, 1, n), np.linspace(0, 1, len(hw)), np.asarray(hw, float)) if np.ndim(hw) else np.full(n, float(hw))
        self.bow = np.zeros(n) if bow is None else np.interp(np.linspace(0, 1, n), np.linspace(0, 1, len(bow)), np.asarray(bow, float))
        el = _smooth_noise(rng, n, 9, wob) + _smooth_noise(rng, n, 2.5, wob * 0.35)
        er = _smooth_noise(rng, n, 9, wob) + _smooth_noise(rng, n, 2.5, wob * 0.35)
        self.knots = []
        for _ in range(knots):  # a knot swells the edge a little where it is near it
            i = int(rng.integers(int(0.08 * n), max(int(0.08 * n) + 1, int(0.92 * n))))
            u = float(rng.uniform(-0.5, 0.6))
            r = float(rng.uniform(2.2, 3.6))
            self.knots.append((i, u, r))
            bump = 0.9 * np.exp(-(((np.arange(n) - i) / (r * 1.6)) ** 2))
            if u < -0.2:
                el += bump
            elif u > 0.3:
                er += bump
        self.el, self.er = el, er

    def edge(self, side, extra=0.0, i0=0, i1=None):
        i1 = self.n if i1 is None else i1
        sl = slice(i0, i1)
        e = self.el if side < 0 else self.er
        return self.C[sl] + side * self.Nu[sl] * (self.hw[sl] + e[sl] + extra)[:, None]

    def at(self, i, u):
        """The point at u across, at i along (u array), on the log's round."""
        i = int(np.clip(i, 0, self.n - 1))
        u = np.asarray(u, float)
        lp = self.C[i] - self.Nu[i] * (self.hw[i] + self.el[i])
        rp = self.C[i] + self.Nu[i] * (self.hw[i] + self.er[i])
        p = lp[None, :] + (rp - lp)[None, :] * ((u + 1) / 2)[:, None]
        return p + self.T[i][None, :] * (self.bow[i] * np.sqrt(np.clip(1 - u * u, 0, 1)))[:, None]

    def outline(self, extra=0.0, cap0=0.0, cap1=0.0, i0=0, i1=None):
        """A closed outline from i0 to i1, `extra` px outside the edges, the ends bowed out by cap0, cap1 px."""
        i1 = self.n if i1 is None else i1
        L = self.edge(-1, extra, i0, i1)
        R = self.edge(1, extra, i0, i1)

        def end(i, d, cap, uu):
            w = self.hw[i] + extra
            return np.array([self.C[i] + self.Nu[i] * (u * (w + (self.er[i] if u > 0 else self.el[i]))) + self.T[i] * d * (cap + extra * 0.5) * math.sqrt(max(0.0, 1 - u * u)) for u in uu])

        top = end(i1 - 1, 1.0, cap1, np.linspace(-1, 1, 11))  # round the far end, lit edge to shade edge
        foot = end(i0, -1.0, cap0, np.linspace(1, -1, 11))  # and back round the start
        return np.concatenate([L, top, R[::-1], foot])


def _pieces(P, rng, lo, hi, gap_lo, gap_hi, p_gap=1.0):
    """P cut into pieces lo..hi px long with gaps gap_lo..gap_hi between (a gap only with probability p_gap)."""
    d = np.concatenate([[0], np.cumsum(np.hypot(*np.diff(P, axis=0).T))])
    out, a = [], 0.0
    while a < d[-1] - 1.0:
        b = min(d[-1], a + rng.uniform(lo, hi))
        i0, i1 = int(np.searchsorted(d, a)), int(np.searchsorted(d, b))
        seg = P[max(0, i0) : min(len(P), i1 + 1)]
        if len(seg) >= 2:
            out.append((seg, a / max(d[-1], 1e-6)))
        a = b + (rng.uniform(gap_lo, gap_hi) if rng.random() < p_gap else 0.0)
    return out


def draw_log(lg, rng, *, term=-0.3, sp=2.3, w_shade=1.35, w_lit=0.8, lit_broken=True, cap1=0.0, cap0=0.0,
             checks=4, core=True, start_edge=True, shade_scale=1.0, ticks_lit=True):
    """The pen's marks for one log: contours [(pts, w, f)], bark [(sub, w, f)] (f: 0..1 along the log, for its
    time). The lit edge broken, the shade edge firm; strokes across the log on the shade side following its round,
    a second set between them in the core of the shade; a few in the light; checks and knots along the grain;
    a cap's arc at the end when cap1 (px: the end seen from below bows up)."""
    n = lg.n
    contours, bark = [], []
    R = lg.edge(1)
    L = lg.edge(-1)
    for seg, f in _pieces(R, rng, 90, 190, 0.0, 1.8, 0.35):
        contours.append((seg, w_shade * rng.uniform(0.93, 1.07), f))
    if lit_broken:
        for seg, f in _pieces(L, rng, 25, 120, 3.0, 14.0):
            contours.append((seg, w_lit * rng.uniform(0.85, 1.1), f))
    else:
        for seg, f in _pieces(L, rng, 90, 190, 0.0, 1.5, 0.3):
            contours.append((seg, w_lit, f))
    if cap1 > 0:  # the end: its round, a chamfer under it
        i = n - 1
        uu = np.linspace(-1, 1, 15)
        lp = lg.C[i] - lg.Nu[i] * (lg.hw[i] + lg.el[i])
        rp = lg.C[i] + lg.Nu[i] * (lg.hw[i] + lg.er[i])
        arc = lp[None, :] + (rp - lp)[None, :] * ((uu + 1) / 2)[:, None] + lg.T[i][None, :] * (cap1 * np.sqrt(1 - uu * uu))[:, None]
        contours.append((arc, (w_lit + w_shade) / 2, 1.0))
        j = max(0, n - 1 - int(rng.uniform(3.0, 4.5)))
        ch = lg.at(j, np.linspace(-0.75, 0.97, 12))
        ch = ch + lg.T[j][None, :] * (0.6 * cap1 * np.sqrt(np.clip(1 - np.linspace(-0.75, 0.97, 12) ** 2, 0, 1)))[:, None]
        bark.append((ch, 1.0, 1.0))
        for k in range(int(rng.integers(3, 6))):  # the band under the round, ticked on the shade side
            u = float(rng.uniform(0.15, 0.9))
            a = lg.at(j, [u])[0]
            b = lg.at(n - 1, [u])[0] + lg.T[n - 1] * cap1 * math.sqrt(1 - u * u) * 0.8
            bark.append((np.array([a, b]), 1.0, 1.0))
    if cap0 > 0:
        i = 0
        uu = np.linspace(-1, 1, 15)
        lp = lg.C[i] - lg.Nu[i] * (lg.hw[i] + lg.el[i])
        rp = lg.C[i] + lg.Nu[i] * (lg.hw[i] + lg.er[i])
        arc = lp[None, :] + (rp - lp)[None, :] * ((uu + 1) / 2)[:, None] - lg.T[i][None, :] * (cap0 * np.sqrt(1 - uu * uu))[:, None]
        contours.append((arc, (w_lit + w_shade) / 2, 0.0))
    # the shade, modelled along the grain: lines along the log at places across it, closer the deeper the shade
    # (none in the light, closest in the core, a little reflected light at the far edge), each broken into pieces,
    # long in the core and short, far apart dashes towards the light
    pen = PENS["bark"] * W / REF_W
    width = 2.0 * float(np.mean(lg.hw))
    tmax = 0.235 * shade_scale
    i_end = n - 1 - (int(cap1) + 4 if cap1 > 0 else 1)
    i_beg = int(cap0) + 2 if cap0 > 0 else 0

    if width > 14:  # in the light, a few long lines of the grain, far apart and broken
        for _ in range(int(rng.integers(2, 4))):
            u = float(rng.uniform(-0.85, term))
            uw = u + _smooth_noise(rng, n, 18, 0.04)
            a_ = int(rng.uniform(0, 0.4) * n)
            b_ = min(i_end, a_ + int(rng.uniform(0.35, 0.8) * n))
            if b_ - a_ < 10:
                continue
            ii = np.arange(a_, b_)
            lp = lg.C[ii] - lg.Nu[ii] * (lg.hw[ii] + lg.el[ii])[:, None]
            rp = lg.C[ii] + lg.Nu[ii] * (lg.hw[ii] + lg.er[ii])[:, None]
            P = lp + (rp - lp) * ((uw[ii] + 1) / 2)[:, None]
            for seg, f in _pieces(P, rng, 8, 50, 4.0, 20.0):
                bark.append((seg, rng.uniform(0.75, 0.9), (a_ + f * (b_ - a_)) / n))

    def tone(u):  # rising from the terminator, a darker core, a little reflected light at the far edge
        core = math.exp(-(((u - 0.55) / 0.2) ** 2))
        return float(sstep(term - 0.08, term + 0.65, u) * (1.0 + 0.8 * core) * (1.0 - 0.45 * sstep(0.78, 1.02, u))) * tmax

    u = term + float(rng.uniform(-0.04, 0.04))
    while u < 0.96 and i_end - i_beg > 6:
        t = tone(u)
        if t > 0.035:
            q = min(1.0, t / tmax)
            uw = u + _smooth_noise(rng, n, 18, 0.035)
            ii = np.arange(i_beg, i_end)
            lp = lg.C[ii] - lg.Nu[ii] * (lg.hw[ii] + lg.el[ii])[:, None]
            rp = lg.C[ii] + lg.Nu[ii] * (lg.hw[ii] + lg.er[ii])[:, None]
            P = lp + (rp - lp) * ((uw[ii] + 1) / 2)[:, None]
            for seg, f in _pieces(P, rng, 4 + 60 * q * q, 10 + 120 * q * q, 1.0 + 5.0 * (1 - q), 3.0 + 12.0 * (1 - q), 0.35 + 0.65 * (1 - q * q)):
                bark.append((seg, (0.8 + 0.3 * min(1.0, q)) * rng.uniform(0.95, 1.05), (i_beg + f * (i_end - i_beg)) / n))
        u += min(0.09, (pen / max(t, 0.035)) * 2.0 / width) * rng.uniform(0.85, 1.15)
    # and across them, the bark: short strokes following the log's round, scattered in the shade
    if width > 14:
        i = float(rng.uniform(0, 4))
        while i < i_end:
            ii = int(i)
            uc = float(rng.uniform(0.05, 0.85))
            hl = float(rng.uniform(0.06, 0.16))
            arc = lg.at(ii, np.linspace(uc - hl, min(1.0, uc + hl), 5))
            bark.append((arc, rng.uniform(1.0, 1.2), ii / n))
            i += rng.uniform(6.0, 16.0) * 18.0 / max(18.0, width)
    # checks along the grain (the peeled log's cracks), and knots
    for _ in range(checks):
        u = float(rng.uniform(-0.7, 0.55))
        a = int(rng.uniform(0.02, 0.75) * n)
        b = min(n - 2, a + int(rng.uniform(0.12, 0.38) * n))
        if b - a < 8:
            continue
        uw = u + _smooth_noise(rng, b - a, 10, 0.06)
        pts = np.array([lg.at(j, [uw[j - a]])[0] for j in range(a, b, 2)])
        for seg, f in _pieces(pts, rng, 12, 60, 2.0, 7.0):
            bark.append((seg, rng.uniform(0.95, 1.2), (a + f * (b - a)) / n))
    for i0, u, r in lg.knots:
        c = lg.at(i0, [u])[0]
        th = np.linspace(0.3, 0.3 + 2 * math.pi * 0.85, 14)
        ring = c[None, :] + np.outer(np.cos(th), lg.T[i0] * r) + np.outer(np.sin(th), lg.Nu[i0] * r * 0.55)
        bark.append((ring, 1.15, i0 / n))
        for kk in range(3):
            th2 = np.linspace(-0.6, 0.6, 5)
            rr = r * (0.75 - 0.18 * kk)
            bark.append((c[None, :] + np.outer(np.cos(th2), lg.Nu[i0] * rr * 0.5) + np.outer(np.sin(th2), lg.T[i0] * rr), 1.2, i0 / n))
    return contours, bark


def _brand_polys(x0, y0, wpx, hpx):
    """The ranch's brand as cut iron (as in the photograph, and as the fire's iron, pipeline/wyoming_fire.py): an M and
    an H sharing a leg, a bar under both; legs at 0, 1 and 1.75 of a unit 1 high, the M's V meeting at 0.42. Polygons
    in sheet px, the brand's top-left at (x0, y0), wpx by hpx."""
    t, tb = 0.145, 0.12  # a leg's width and the bar's depth, in the unit across and the height
    sx = wpx / 1.91

    def P(pts):
        return np.array([[x0 + (gx + 0.08) * sx, y0 + (1.0 - gy) * hpx] for gx, gy in pts])

    h = t / 2
    return [
        P([(-0.08, 0.0), (1.83, 0.0), (1.83, tb), (-0.08, tb)]),  # the bar under both
        P([(-h, 0.0), (h, 0.0), (h, 1.0), (-h, 1.0)]),  # the M's left leg
        P([(1 - h, 0.0), (1 + h, 0.0), (1 + h, 1.0), (1 - h, 1.0)]),  # the leg they share
        P([(1.75 - h, 0.0), (1.75 + h, 0.0), (1.75 + h, 1.0), (1.75 - h, 1.0)]),  # the H's right leg
        P([(1.0, 0.58 - tb / 2), (1.75, 0.58 - tb / 2), (1.75, 0.58 + tb / 2), (1.0, 0.58 + tb / 2)]),  # its bar
        P([(-h, 1.0), (h + 0.05, 1.0), (0.5, 0.42 + 0.2), (1 - h - 0.05, 1.0), (1 + h, 1.0), (0.5, 0.42)]),  # the V
    ]


def gate(res):
    """Moosehead Ranch's gate (see the section's head). Returns the gate's strokes (kinds gate and bark, t0 from GATE_T),
    its papers [(polygon, t0)], the road's strokes (kind road, timed with the flat) and the road's outline (to cut
    the flat), and the places the skyline passes behind it [(polygon, t0)]."""
    rng = np.random.default_rng(GATE_SEED)
    yh = res["yh"]
    hz_old = float(np.mean(yh[300:700]) - PLAIN_E * (H - np.mean(yh[300:700])))
    cam = _Cam(hz_old)
    ppm = cam.ppm(GATE_Z)
    els = []  # (z, name, contours [(pts, w, t0)], bark [(sub, w, t0)], sil [poly], papers [(poly, t0)])

    def add(z, name, contours, bark, sil, papers):
        els.append({"z": z, "name": name, "contours": contours, "bark": bark, "sil": sil, "papers": papers})

    def upright(X, r, Y1, ta, z, name, *, knots=2, checks=4, D=0.06, cap=True, Z=GATE_Z, sp=2.3, lean=0.0):
        """A log standing on the ground at (X, Z), Y1 m tall, drawn from the ground up from ta over D."""
        Ys = np.linspace(0.0, Y1, 60)
        C = cam.p(X + lean * Ys, Ys, np.full_like(Ys, Z))
        rr = r * (1 - 0.08 * Ys / max(Y1, 1e-6))  # a little taper
        hw = cam.ppm(Z) * rr
        bow = cam.fy * (Ys - EYE) * rr / Z ** 2  # the section seen from below the eye bows down, from above up
        lg = _Log(C, hw, rng, bow=bow, wob=0.5, knots=knots)
        cap1 = max(1.6, float(bow[-1]) * 0.9 + 1.2) if cap else 0.0
        con, bk = draw_log(lg, rng, sp=sp, checks=checks, cap1=cap1)
        con = [(p, w, ta + D * f) for p, w, f in con]
        bk = [(p, w, ta + 0.025 + (D + 0.05) * f + float(rng.uniform(0, 0.006))) for p, w, f in bk]
        sil = [lg.outline(0.0, 0.0, cap1)]
        papers = []
        nb = max(1, int(lg.n / 70))
        for b in range(nb):  # in bands from the ground up, each cleared as the pen reaches it
            i0 = int(b * lg.n / nb)
            i1 = min(lg.n, int((b + 1) * lg.n / nb) + 2)
            papers.append((lg.outline(1.4, 1.4 if b == 0 else 0.0, cap1 if b == nb - 1 else 0.0, i0, i1), ta + D * i0 / lg.n - 0.003))
        add(z, name, con, bk, sil, papers)
        return lg

    def pole(P0, P1, r, ta, z, name, *, D=0.03, sp=2.6, checks=1, term=-0.15, core=False, w_shade=1.15, paper=True, cap=0.0, shade=0.8):
        """A pole between two points (X, Y, Z), drawn from P0."""
        s = np.linspace(0, 1, 40)[:, None]
        Q = np.asarray(P0, float)[None, :] * (1 - s) + np.asarray(P1, float)[None, :] * s
        C = cam.p(Q[:, 0], Q[:, 1], Q[:, 2])
        hw = cam.ppm(Q[:, 2]) * r
        lg = _Log(C, hw, rng, wob=0.35, knots=int(rng.integers(0, 2)))
        con, bk = draw_log(lg, rng, term=term, sp=sp, checks=checks, core=core, w_shade=w_shade, w_lit=0.75, cap1=cap, cap0=cap, ticks_lit=False, shade_scale=shade)
        con = [(p, w, ta + D * f) for p, w, f in con]
        bk = [(p, w, ta + 0.012 + D * 1.3 * f + float(rng.uniform(0, 0.004))) for p, w, f in bk]
        sil = [lg.outline(0.0, cap, cap)]
        papers = [(lg.outline(1.3, cap + 0.5, cap + 0.5), ta - 0.003)] if paper else []
        add(z, name, con, bk, sil, papers)
        return lg

    # --- where the parts stand (metres; X across from the road's line, Z away) ---
    XL, XM, XRI, XRO = (140.0 - ROAD_VP) / ppm, (795.0 - ROAD_VP) / ppm, (1555.0 - ROAD_VP) / ppm, (1602.0 - ROAD_VP) / ppm
    YBAR, RBAR = 5.75, 0.135
    G0 = GATE_T
    # the fences, far ends first, running in to the uprights (buck and rail: legs crossed in an X across the line,
    # two rails on the near legs, one in the crotch)
    def fence(start, ang, ts, te, z0, side):
        d = np.array([math.cos(ang), math.sin(ang)])
        nrm = np.array([-d[1], d[0]])
        bucks = []
        t = 0.45
        while True:
            B = np.array(start) + t * d
            x_ = cam.p(B[0], 0.0, B[1])[0]
            bucks.append((t, B))
            if x_ < -60 or x_ > W + 60 or len(bucks) > 26:
                break
            t += 2.7
        nb = len(bucks)
        for k, (t, B) in enumerate(bucks):
            tt = te - (te - ts) * k / max(1, nb - 1)  # the far ones first
            zz = z0 - 0.01 * k
            spread = rng.uniform(0.48, 0.62)
            for sgn in (1, -1):
                g0 = B + nrm * spread * sgn + d * rng.uniform(-0.06, 0.06)
                g1 = B - nrm * rng.uniform(0.18, 0.27) * sgn + d * rng.uniform(-0.05, 0.05)
                pole((g0[0], 0.0, g0[1]), (g1[0], rng.uniform(1.32, 1.5), g1[1]), 0.042, tt, zz + (0.002 if sgn < 0 else 0), f"buck{side}{k}", D=0.012, sp=3.2, checks=0, cap=1.0, shade=0.6)
        for k in range(nb - 1):
            tA, A = bucks[k]
            tB, Bp = bucks[k + 1]
            tt = te - (te - ts) * (k + 0.5) / max(1, nb - 1)
            for yy, off in ((0.38, -0.36), (0.72, -0.2), (1.02, 0.0)):
                a = A + nrm * off - d * 0.35
                b = Bp + nrm * off + d * 0.35
                pole((a[0], yy + rng.uniform(-0.04, 0.04), a[1]), (b[0], yy + rng.uniform(-0.05, 0.05), b[1]), 0.04, tt + 0.004, z0 + 0.005 - 0.01 * k, f"rail{side}{k}", D=0.012, sp=3.4, checks=0, cap=1.0, shade=0.6)
    fence((XRO + 0.45, GATE_Z + 0.1), math.radians(38), G0 + 0.0, G0 + 0.035, 1.0, "R")
    fence((XL - 0.45, GATE_Z + 0.1), math.radians(180 - 40), G0 + 0.0, G0 + 0.015, 1.0, "L")
    # the short posts at the uprights' feet
    upright(XL - 0.31, 0.12, 1.35, G0 + 0.025, 4.0, "stubL1", knots=1, checks=1, D=0.015, sp=2.0)
    upright(XL + 0.3, 0.11, 1.12, G0 + 0.028, 4.0, "stubL2", knots=0, checks=1, D=0.015, sp=2.0)
    upright(XM - 0.33, 0.13, 1.6, G0 + 0.035, 4.0, "stubM1", knots=1, checks=1, D=0.015, sp=2.0)
    upright(XM + 0.33, 0.13, 1.5, G0 + 0.038, 4.0, "stubM2", knots=1, checks=1, D=0.015, sp=2.0)
    upright(XRO + 0.32, 0.12, 1.3, G0 + 0.045, 4.0, "stubR", knots=0, checks=1, D=0.015, sp=2.0)
    # the uprights
    upright(XL, 0.21, YBAR + 0.32, G0 + 0.035, 5.0, "postL", knots=3, checks=5)
    upright(XM, 0.22, YBAR + 0.55, G0 + 0.045, 7.0, "postM", knots=3, checks=5)
    upright(XRI, 0.16, YBAR + 0.18, G0 + 0.055, 5.0, "postRI", knots=2, checks=4)
    upright(XRO, 0.22, YBAR + 0.42, G0 + 0.06, 7.0, "postRO", knots=3, checks=5)
    # the pole gate in the right span: two stiles and five rails, the long brace across it, the leaning poles
    Xs0, Xs1 = XM + 0.52, XRI - 0.2
    pole((Xs0, 0.12, GATE_Z - 0.05), (Xs0, 1.6, GATE_Z - 0.05), 0.05, G0 + 0.07, 3.0, "stile0", D=0.012, checks=0, cap=1.2)
    pole((Xs1, 0.12, GATE_Z - 0.05), (Xs1, 1.6, GATE_Z - 0.05), 0.05, G0 + 0.072, 3.0, "stile1", D=0.012, checks=0, cap=1.2)
    for k, yy in enumerate((1.4, 1.12, 0.84, 0.56, 0.28)):
        pole((Xs0 - 0.08, yy, GATE_Z - 0.1), (Xs1 + 0.08, yy + 0.02, GATE_Z - 0.1), 0.04, G0 + 0.075 + 0.004 * k, 2.0, f"grail{k}", D=0.02, checks=1, cap=1.0, shade=0.6)
    pole((XRI - 0.1, 2.75, GATE_Z - 0.18), (XM + 0.75, 0.0, GATE_Z - 0.18), 0.07, G0 + 0.095, 3.5, "brace", D=0.03, checks=2, core=True, cap=1.6)
    pole((XRO + 0.12, 3.5, GATE_Z + 0.05), (XRO + 1.75, 0.0, GATE_Z + 0.25), 0.07, G0 + 0.1, 3.4, "leanR", D=0.025, checks=2, core=True, cap=1.6)
    pole((XL - 0.12, 2.3, GATE_Z + 0.05), (XL - 2.5, 0.0, GATE_Z - 0.6), 0.065, G0 + 0.03, 3.4, "leanL", D=0.02, checks=1, core=True, cap=1.6)
    # the top log, across, sagging a little in each span, drawn left to right after the uprights stand
    xs_ = np.linspace(XL - 0.5, XRO + 0.55, 260)
    sag = np.where(xs_ < XM, np.sin(np.clip((xs_ - XL) / (XM - XL), 0, 1) * math.pi), np.sin(np.clip((xs_ - XM) / (XRO - XM), 0, 1) * math.pi))
    Yb = YBAR - 0.06 * sag - 0.012 * (xs_ - xs_[0])  # and a touch lower at the right
    C = cam.p(xs_, Yb, np.full_like(xs_, GATE_Z))
    bow = cam.fx * xs_ * RBAR / GATE_Z ** 2
    lgB = _Log(C, ppm * RBAR, rng, bow=bow, wob=0.5, knots=4)
    con, bk = draw_log(lgB, rng, term=-0.17, sp=2.5, checks=6, cap0=2.5, cap1=2.5)
    tb = G0 + 0.105
    add(6.0, "bar", [(p, w, tb + 0.06 * f) for p, w, f in con], [(p, w, tb + 0.02 + 0.065 * f + float(rng.uniform(0, 0.006))) for p, w, f in bk],
        [lgB.outline(0.0, 2.5, 2.5)], [(lgB.outline(1.4, 3.5, 3.5), tb - 0.003)])
    # the brand, hanging from the top log over the road by two hooks, drawn last
    Xs = -1.9
    sx = float(cam.p(Xs, 0, GATE_Z)[0])
    ib = int(np.argmin(np.abs(lgB.C[:, 0] - sx)))
    bar_foot = float(lgB.edge(1)[ib, 1])
    wpx, hpx = 0.98 * ppm, 0.69 * ppm * EXAGGERATE * 0.68
    top_y = bar_foot + 9.0
    x0 = sx - wpx / 2
    polys = _brand_polys(x0, top_y, wpx, hpx)
    bmask = np.zeros((int(HS * 4), int(W * 4)), np.uint8)
    for q in polys:
        cv2.fillPoly(bmask, [np.round(q * 4 * 4).astype(np.int32).reshape(-1, 1, 2)], 1, shift=2)
    cs, _ = cv2.findContours(bmask, cv2.RETR_CCOMP, cv2.CHAIN_APPROX_NONE)
    brand_con = []
    for cnt in cs:
        q = cnt.reshape(-1, 2).astype(float) / 4.0 + 0.125
        brand_con.append((simplify(np.vstack([q, q[:1]]), 0.2), 1.45))
    # filled solid: level lines a pen's width apart, inside the iron (the pen just inside its edge)
    brand_fill = []
    inner = cv2.erode(bmask, cv2.getStructuringElement(cv2.MORPH_ELLIPSE, (3, 3)))
    yy = top_y - 1.0
    while yy < top_y + hpx + 2.0:
        row = inner[min(inner.shape[0] - 1, int(yy * 4))]
        for r0, r1 in runs_of(row > 0):
            if r1 - r0 >= 2:
                brand_fill.append((np.array([[r0 / 4.0 + 0.1, yy], [r1 / 4.0 + 0.15, yy]]), 1.0, (yy - top_y) / hpx))
        yy += 0.75
    tbr = G0 + 0.172
    hooks = []
    for gx in (0.0, 1.0, 1.75):  # a short hook over each leg
        hx = x0 + (gx + 0.08) * wpx / 1.91
        j = int(np.argmin(np.abs(lgB.C[:, 0] - hx)))
        yb_ = float(lgB.edge(1)[j, 1])
        th_ = np.linspace(-1.2, 2 * math.pi - 1.9, 14)
        ring = np.stack([hx + 1.9 * np.cos(th_), yb_ + 1.2 + 2.4 * np.sin(th_)], axis=1)
        hooks.append((ring, 1.0, tbr))
        hooks.append((np.array([[hx + 0.2, yb_ + 3.4], [hx, top_y + 1.2]]), 1.2, tbr + 0.003))
    con = [(p, w, tbr + 0.006) for p, w in brand_con]
    fill = [(p, w, tbr + 0.008 + 0.012 * min(1.0, f)) for p, w, f in brand_fill]
    add(8.0, "brand", hooks + con + fill, [], [cnt.reshape(-1, 2).astype(float) / 4.0 for cnt in cs], [])
    brand_box = (x0, top_y, wpx, hpx)
    # what falls on the ground: the uprights' shadows, right and towards the viewer, the top log's along their ends
    sh_dir = np.array([0.954, -0.299]) * 0.561  # per metre of height (the sun's bearing and height at 2 p.m.)
    shadows = []
    for X, Yt, r in ((XL, YBAR + 0.32, 0.21), (XM, YBAR + 0.55, 0.22), (XRI, YBAR + 0.18, 0.16), (XRO, YBAR + 0.42, 0.22)):
        for o in (-r * 0.5, r * 0.5):
            Ys = np.linspace(0.15, YBAR - 0.1, 30)
            gx = X + o + sh_dir[0] * Ys
            gz = GATE_Z + sh_dir[1] * Ys
            P = cam.p(gx, 0.0, gz)
            for seg, f in _pieces(P, rng, 10, 45, 1.5, 5.0):
                shadows.append((seg, rng.uniform(0.95, 1.15), G0 + 0.135 + 0.02 * f))
    for o in (-0.05, 0.05):  # the top log's, seen where it crosses the road's pale gravel
        xx = np.linspace(max(-2.1, XL - 0.5 + sh_dir[0] * YBAR), 2.1, 80)
        P = cam.p(xx, 0.0, np.full_like(xx, GATE_Z + sh_dir[1] * YBAR + o))
        for seg, f in _pieces(P, rng, 14, 70, 2.0, 9.0):
            shadows.append((seg, rng.uniform(0.95, 1.1), G0 + 0.14 + 0.02 * f))
    xb = Xs + sh_dir[0] * 5.0  # the brand's, a dark smudge on the road
    for k in range(4):
        zz = GATE_Z + sh_dir[1] * 5.0 + 0.05 * k
        P = cam.p(np.linspace(xb - 0.45, xb + 0.45, 12) + rng.uniform(-0.08, 0.08), 0.0, np.full(12, zz))
        shadows.append((P, 1.1, G0 + 0.16))
    add(-1.0, "shadows", [], shadows, [], [])
    # grass at the feet of the posts, in front of them
    grass = []
    for X in (XL - 0.31, XL, XL + 0.3, XM - 0.33, XM, XM + 0.33, XRI, XRO, XRO + 0.32, Xs0, Xs1):
        for _ in range(int(rng.integers(2, 5))):
            x_, y_ = cam.p(X + rng.uniform(-0.3, 0.3), 0.0, GATE_Z - rng.uniform(0.05, 0.3))
            for sub in fleck(float(x_), float(y_), float(rng.uniform(5, 11)), rng):
                grass.append((sub, rng.uniform(0.95, 1.15), G0 + 0.15 + float(rng.uniform(0, 0.02))))
    add(9.0, "grass", [], grass, [], [])

    # --- the parts behind cut where a nearer part stands; the papers likewise --------------------------------
    S2 = 2
    Hm, Wm = int(HS * S2), int(W * S2)
    front = np.zeros((Hm, Wm), np.uint8)
    out_gate = []
    papers_out = []
    for el in sorted(els, key=lambda e: -e["z"]):
        clip = cv2.dilate(front, cv2.getStructuringElement(cv2.MORPH_ELLIPSE, (5, 5))) if front.any() else front
        def trim(P):
            q = _resample(P, 0.5) if len(P) >= 2 and length(P) > 0.5 else P
            xi = np.clip((q[:, 0] * S2).astype(int), 0, Wm - 1)
            yi = np.clip((q[:, 1] * S2).astype(int), 0, Hm - 1)
            ok = clip[yi, xi] == 0
            res_ = []
            for a, b in runs_of(ok):
                seg = q[a : b + 1]
                if len(seg) >= 2 and length(seg) >= 0.8:
                    res_.append(simplify(seg, 0.08))
            return res_
        for p, w, t0 in el["contours"]:
            for seg in trim(p):
                out_gate.append(("gate", seg, w, t0, el["name"]))
        for p, w, t0 in el["bark"]:
            for seg in trim(p):
                out_gate.append(("bark", seg, w, t0, el["name"]))
        for poly, t0 in el["papers"]:
            papers_out.append((poly, t0))
        for poly in el["sil"]:
            cv2.fillPoly(front, [np.round(poly * S2 * 4).astype(np.int32).reshape(-1, 1, 2)], 1, shift=2)
    # the sheet's sides: the fences run out (marks past a wandering stop left out, the last ones lighter)
    kept = []
    for kind, seg, w, t0, name in out_gate:
        xm = float(seg[:, 0].mean())
        edge = max(0.0, min(xm, W - xm)) / (EDGE * W)
        if edge < 1.0 and (name.startswith(("buck", "rail", "lean")) or name == "shadows"):
            if rng.random() > edge ** 0.8:
                continue
            w = w * (0.7 + 0.3 * edge)
        kept.append((kind, seg, w, t0, name))
    out_gate = kept

    # --- the road, cut into the flat and drawn with it -------------------------------------------------------
    Zs = np.geomspace(cam.fy * EYE / (HS - cam.hz) * 0.97, cam.fy * EYE / max(1.0, float(np.min(yh[300:700]) + TOP_PX - cam.hz)), 160)
    drift = np.where(Zs > GATE_Z, 0.018 * (Zs - GATE_Z), 0.0)
    halfw = 2.0
    Ledge = cam.p(-halfw + drift, 0.0, Zs)
    Redge = cam.p(halfw + drift, 0.0, Zs)
    yb_new = res["yb"] + TOP_PX
    def above_belt(P):
        xi = np.clip(P[:, 0].astype(int), 0, W - 1)
        return P[:, 1] > yb_new[xi] + 0.6
    road_poly = np.concatenate([Ledge, Redge[::-1]])
    yh_new = yh + TOP_PX
    def v_of(x, y):
        xi = int(np.clip(x, 0, W - 1))
        return float(np.clip((y - yh_new[xi]) / (HS - yh_new[xi]), 0, 1))
    def t_flat(v):
        return PLAIN_T[0] + (PLAIN_T[1] - PLAIN_T[0]) * v ** 0.85
    road = []
    for E_ in (Ledge, Redge):
        E_ = E_[above_belt(E_)]
        E_ = E_[::-1]  # far to near
        for seg, f in _pieces(_resample(E_, 1.0), rng, 4, 30, 1.0, 6.0):
            ym = float(seg[:, 1].mean())
            v = v_of(float(seg[0, 0]), ym)
            road.append((seg, 0.85 + 0.5 * v, t_flat(v)))
    for X in (-0.85, 0.85):  # the wheel tracks
        Z2 = Zs[Zs < 70]
        P = cam.p(X + np.where(Z2 > GATE_Z, 0.018 * (Z2 - GATE_Z), 0.0), 0.0, Z2)[::-1]
        for seg, f in _pieces(_resample(P, 1.0), rng, 3, 18, 3.0, 14.0):
            v = v_of(float(seg[0, 0]), float(seg[:, 1].mean()))
            road.append((seg, 0.75 + 0.3 * v, t_flat(v) + 0.005))
    # gravel: short level dashes and dots, fewer than on the flat, the crown's grass along the middle
    nG = 900
    for _ in range(nG):
        Z = float(np.exp(rng.uniform(math.log(Zs[0]), math.log(min(Zs[-1], 200.0)))))
        X = float(rng.uniform(-halfw + 0.15, halfw - 0.15)) + (0.018 * (Z - GATE_Z) if Z > GATE_Z else 0.0)
        x_, y_ = cam.p(X, 0.0, Z)
        if not above_belt(np.array([[x_, y_]]))[0]:
            continue
        v = v_of(float(x_), float(y_))
        if rng.random() > 0.35 + 0.65 * v:
            continue
        L = (0.4 + 2.2 * v) * rng.uniform(0.3, 1.2)
        road.append((np.array([[x_, y_], [x_ + L, y_ + rng.uniform(-0.1, 0.1)]]), 0.85 + 0.3 * v, t_flat(v) + 0.004))
    for Z in np.geomspace(Zs[0], 60.0, 38):
        X = float(rng.uniform(-0.25, 0.25)) + (0.018 * (Z - GATE_Z) if Z > GATE_Z else 0.0)
        x_, y_ = cam.p(X, 0.0, Z)
        v = v_of(float(x_), float(y_))
        for sub in fleck(float(x_), float(y_), float(cam.ppm(Z) * rng.uniform(0.1, 0.22)), rng):
            road.append((sub, 0.9, t_flat(v) + 0.006))
    # the cattle guard under the gate: pipes across the road over a dark pit
    for k, Zg in enumerate(np.linspace(GATE_Z - 0.6, GATE_Z + 0.45, 4)):
        P = cam.p(np.linspace(-halfw - 0.1, halfw + 0.1, 30), 0.0, np.full(30, Zg))
        v = v_of(float(P[0, 0]), float(P[0, 1]))
        road.append((P, 1.05, t_flat(v) + 0.01))
        Pn = cam.p(np.linspace(-halfw, halfw, 30), -0.02, np.full(30, Zg - 0.1))
        for seg, f in _pieces(Pn, rng, 6, 30, 1.0, 4.0):
            road.append((seg, 0.9, t_flat(v) + 0.012))
    # the skyline behind the gate: where a paper covers it, and from when
    return {"gate": out_gate, "papers": papers_out, "road": road, "road_poly": road_poly, "cam": cam, "hz": cam.hz,
            "brand_box": brand_box, "bar": lgB}


def cut_road(strokes, road_poly):
    """The flat's marks off the road: a bush or a tuft on it is left out whole, a dash of the ground on it dropped."""
    m = np.zeros((int(HS * 2), int(W * 2)), np.uint8)
    cv2.fillPoly(m, [np.round(road_poly * 2 * 4).astype(np.int32).reshape(-1, 1, 2)], 1, shift=2)
    m = cv2.dilate(m, cv2.getStructuringElement(cv2.MORPH_ELLIPSE, (5, 5)))

    def hit(p):
        xi = np.clip((p[:, 0] * 2).astype(int), 0, m.shape[1] - 1)
        yi = np.clip((p[:, 1] * 2).astype(int), 0, m.shape[0] - 1)
        return bool(m[yi, xi].any())

    out = []
    for kind, p, w, t in strokes:
        name = KINDS[kind]
        if name == "stip":
            keep = [d_ for d_ in p if not hit(np.array([[d_[0], d_[1]], [d_[2], d_[3]]]))]
            if keep:
                out.append((kind, keep, w, t))
        elif name == "sage":
            subs = p if isinstance(p, list) else [p]
            if not any(hit(s_) for s_ in subs):
                out.append((kind, p, w, t))
        else:
            out.append((kind, p, w, t))
    return out


def shift(strokes, dy):
    out = []
    for kind, p, w, t in strokes:
        if KINDS[kind] in PAIRS:
            out.append((kind, [(a, b + dy, c, d + dy) for a, b, c, d in p], w, t))
        elif isinstance(p, list):
            out.append((kind, [s_ + [0.0, dy] for s_ in p], w, t))
        else:
            out.append((kind, p + [0.0, dy], w, t))
    return out


def group_gate(items, kind, most=12):
    """Gate marks of one part, close in time, into records of up to `most` (one pass of the pen, lifted between)."""
    by = collections.defaultdict(list)
    for k_, seg, w, t0, name in items:
        if k_ == kind:
            by[(name, round(w / WEIGHT_Q[1]))].append((t0, seg, w))
    out = []
    for (name, _), lst in by.items():
        lst.sort(key=lambda a: a[0])
        for i in range(0, len(lst), most):
            chunk = lst[i : i + most]
            out.append((K[kind], [c[1] for c in chunk], float(np.mean([c[2] for c in chunk])), float(chunk[0][0])))
    return out


# --- a picture of it, for looking ---------------------------------------------------------------------------------

GROUND = (0xE7, 0xE8, 0xDA)  # the previews' paper: a pale dry sage
INK = "#0b181a"  # the Meteora rock's ink (rock.json: colours.ink)


def _rgb(hexc):
    return tuple(int(hexc[i : i + 2], 16) for i in (1, 3, 5))


def render(strokes, sky=None, sky_d=None, css_w=1650, dpr=2, ss=2, until=None, ground=GROUND, ink=INK, tails=()):
    """The strokes as the page draws them, css_w x dpr device px wide."""
    px_w = css_w * dpr
    sc = px_w * ss / W
    h = int(round(HS * sc))
    k = css_w / REF_W * dpr * ss  # CSS px of pen to drawn px
    layers = collections.defaultdict(lambda: np.zeros((h, px_w * ss), np.uint8))
    top = collections.defaultdict(lambda: np.zeros((h, px_w * ss), np.uint8))  # the gate, over the paper it clears
    paper = np.zeros((h, px_w * ss), np.uint8)
    for kind, pts, weight, t0 in strokes:
        name = KINDS[kind]
        if until is not None and t0 > until:
            continue
        if name == "paper":
            cv2.fillPoly(paper, [np.round(pts * sc * 16).astype(np.int32).reshape(-1, 1, 2)], 255, cv2.LINE_AA, shift=4)
            continue
        w = max(1, int(round(PENS[name] * weight * k)))
        a = round(alpha_of(name, weight), 2)
        if name in PAIRS:
            polys = [np.array([[d_[0], d_[1]], [d_[2], d_[3]]]) for d_ in pts]
        else:
            polys = pts if isinstance(pts, list) else [pts]
        dest = top if name in GATE_KINDS else layers
        cv2.polylines(dest[a], [np.round(q_ * sc * 16).astype(np.int32).reshape(-1, 1, 2) for q_ in polys], False, 255, w, cv2.LINE_AA, shift=4)
    for kind, poly, weight in tails:
        a = round(alpha_of(KINDS[kind], weight), 2)
        cv2.fillPoly(layers[a], [np.round(poly * sc * 16).astype(np.int32).reshape(-1, 1, 2)], 255, cv2.LINE_AA, shift=4)
    img = np.empty((h, px_w * ss, 3), np.float32)
    img[:] = np.array(ground[::-1], np.float32)
    col = np.array(_rgb(ink)[::-1], np.float32)
    keep = 1.0 - paper.astype(np.float32)[..., None] / 255
    for a, lay in sorted(layers.items()):
        f = (lay.astype(np.float32) / 255 * a)[..., None] * keep
        img = img * (1 - f) + col * f
    for a, lay in sorted(top.items()):
        f = (lay.astype(np.float32) / 255 * a)[..., None]
        img = img * (1 - f) + col * f
    return cv2.resize(img.astype(np.uint8), (px_w, int(round(HS * sc / ss))), interpolation=cv2.INTER_AREA)


def encode(strokes):
    """range-pen.bin: the strokes in drawing order (the skyline is not in it: it is in the page's markup). Each record:
    one byte kind (high four bits) and weight (low four: the pen's width is its kind's times WEIGHT_Q[0] +
    WEIGHT_Q[1] x), one byte n (one more than the number of two-byte entries after the header), u16 when it starts
    (a share of the drawing's time, 65535 = the end), u16 x, u16 y of its first point (UNIT to the sheet's width),
    then n - 1 entries of two signed bytes: a step to the next point, or (-128, -128), the pen lifting (the step
    after it is made without ink). Records of a PAIRS kind are dashes, a pair of points each: the pen is down from
    the first point of a pair to the second and lifted to the next pair, with no markers. Little-endian (the rock's
    layout, with the lift added). Returns the bytes, the counts of marks by kind, the records and the points."""
    out = bytearray()
    counts = collections.Counter()
    nbytes = collections.Counter()
    records = 0
    points = 0

    def u(pt):
        return np.round(np.asarray(pt, np.float64) * UNIT / W).astype(np.int64)

    def emit(kind, wq, t0, head, entries):
        nonlocal out, records, points
        if not entries:
            return
        nbytes[KINDS[kind]] += 8 + 2 * len(entries)
        out += struct.pack("<BBHHH", (kind << 4) | wq, len(entries) + 1, int(round(t0 * 65535)), int(min(65535, max(0, head[0]))), int(min(65535, max(0, head[1]))))
        for e in entries:
            out += struct.pack("<bb", int(e[0]), int(e[1]))
        records += 1
        points += 1 + sum(1 for e in entries if not (e[0] == -128 and e[1] == -128))

    def steps(a, b):
        d = b - a
        n = int(max(1, math.ceil(max(abs(int(d[0])), abs(int(d[1]))) / 127)))
        prev, res = a, []
        for j in range(1, n + 1):
            nxt = a + np.round(d * j / n).astype(np.int64)
            res.append(nxt - prev)
            prev = nxt
        return res

    LIFT = (-128, -128)
    for kind, pts, weight, t0 in strokes:
        name = KINDS[kind]
        wq = int(min(15, max(0, round((weight - WEIGHT_Q[0]) / WEIGHT_Q[1]))))
        if name in PAIRS:
            head, ents, cur = None, [], None
            for x0, y0, x1, y1 in pts:
                a, b = u((x0, y0)), u((x1, y1))
                if (b == a).all():
                    b = a + [2, 0]
                if head is not None and (len(ents) + 2 > 254 or np.abs(a - cur).max() > 127):
                    emit(kind, wq, t0, head, ents)
                    head = None
                if head is None:
                    head, ents = a, []
                else:
                    ents.append(tuple(a - cur))
                ink = np.clip(b - a, -127, 127)  # a dash is one step (none is near that long)
                ents.append(tuple(ink))
                cur = a + ink
                counts[name] += 1
            emit(kind, wq, t0, head, ents)
            continue
        subs = pts if isinstance(pts, list) else [pts]
        # every point as (units, lifted to it)
        seq = []
        for k_, sub in enumerate(subs):
            sp = simplify(sub, 0.08) if len(sub) > 2 else sub
            q = u(sp)
            seq.append((q[0], k_ > 0))
            for qq in q[1:]:
                seq.append((qq, False))
            counts[name] += 1
        head, ents, cur = seq[0][0], [], seq[0][0]
        for qq, lift in seq[1:]:
            if not lift and (qq == cur).all():
                continue
            new = ([LIFT, tuple(st)] for st in steps(cur, qq)) if lift else ([tuple(st)] for st in steps(cur, qq))
            add = [e for grp in new for e in grp]
            if len(ents) + len(add) > 254 and name == "paper":
                raise ValueError("a paper record is too long for one record (its shape would be filled in pieces)")
            if len(ents) + len(add) > 254:
                emit(kind, wq, t0, head, ents)
                ents = []
                if lift:  # the next record starts where the pen comes down
                    head, cur = qq, qq
                    continue
                head = cur
            ents += add
            cur = qq
        emit(kind, wq, t0, head, ents)
    log("pen: KB by kind " + ", ".join(f"{k} {v / 1024:.0f}" for k, v in nbytes.most_common()))
    return bytes(out), counts, records, points


def _path(p, close=False):
    return "M" + "L".join(f"{x:.2f} {y:.2f}" for x, y in p) + ("Z" if close else "")


def main(argv=None) -> int:
    ap = argparse.ArgumentParser(description=__doc__.split("\n\n")[0])
    ap.add_argument("--out", type=Path, default=OUT_DIR)
    ap.add_argument("--preview", type=Path, help="also write pictures of the drawing here (for looking; not used by the page)")
    ap.add_argument("--dry", action="store_true", help="write nothing under --out")
    ap.add_argument("--fresh", action="store_true", help="march the rays again (the cache is otherwise reused)")
    args = ap.parse_args(argv)
    if args.fresh:
        march(True)
    res = build()
    rec = res["rec"]
    # the range and the flat, moved down by the paper added above; the gate; the road cut into the flat
    base = shift(res["strokes"], TOP_PX)
    G = gate(res)
    base = cut_road(base, G["road_poly"])
    road = sorted(G["road"], key=lambda r_: (r_[2], r_[0][0, 0]))
    road_recs = []
    for i in range(0, len(road), 10):
        chunk = road[i : i + 10]
        road_recs.append((K["road"], [c[0] for c in chunk], float(np.mean([c[1] for c in chunk])), float(chunk[0][2])))
    base = [(k_, p, w, t * TIME_K) for k_, p, w, t in base + road_recs]
    gate_recs = group_gate(G["gate"], "gate", most=1) + group_gate(G["gate"], "bark", most=12)
    papers = []
    for poly, t0 in G["papers"]:
        q = simplify(np.vstack([poly, poly[:1]]), 0.3)
        q = _ccw(q[:-1])
        papers.append((K["paper"], np.vstack([q, q[:1]]), 1.0, float(t0)))
    strokes = sorted(base + gate_recs + papers, key=lambda s_: s_[3])
    sky_pieces = [(p + [0.0, TOP_PX], w) for p, w in res["sky_pieces"]]
    res_tails = [(k_, poly + [0.0, TOP_PX], w) for k_, poly, w in res["tails"]]
    # where the skyline passes behind the gate, and from when (the page hides those stretches when the gate's
    # paper there is cleared)
    tm = np.full((int(HS * 2), int(W * 2)), 2.0, np.float32)
    for _, poly, _, t0 in papers:
        one = np.zeros(tm.shape, np.uint8)
        cv2.fillPoly(one, [np.round(poly * 2 * 4).astype(np.int32).reshape(-1, 1, 2)], 1, shift=2)
        tm = np.where(one > 0, np.minimum(tm, t0), tm)
    sky_split = []
    for p, w in sky_pieces:
        q = _resample(p, 0.5)
        xi = np.clip((q[:, 0] * 2).astype(int), 0, tm.shape[1] - 1)
        yi = np.clip((q[:, 1] * 2).astype(int), 0, tm.shape[0] - 1)
        tq = tm[yi, xi]
        a = 0
        for j in range(1, len(q) + 1):
            if j == len(q) or tq[j] != tq[a]:
                seg = q[a : min(len(q), j + 1)]
                if len(seg) >= 2:
                    sky_split.append((seg, w, float(tq[a]) if tq[a] < 1.5 else None))
                a = j
    sk = [(K["skyline"], p, w, 0.0) for p, w, _ in sky_split]
    blob, counts, n_records, points = encode(strokes)
    counts["skyline"] = len(sk)
    # the skyline as the page's markup: pieces of one weight, left to right, then the two tails (closed shapes)
    sky_paths = []
    for p, w, under in sky_split:
        d_ = {"d": _path(simplify(p, 0.05)), "w": round(w, 3), "len": round(length(p), 2)}
        if under is not None:
            d_["under"] = round(under, 4)
        sky_paths.append(d_)
    tails = [{"d": _path(poly, True), "w": round(w, 3), "end": "left" if i == 0 else "right"} for i, (_, poly, w) in enumerate(res_tails)]
    # the skyline's height at every sheet px, for the peak finder
    sky = res["sky"] + [0.0, TOP_PX]
    xs = np.arange(W) + 0.5
    sky_y = np.interp(xs, sky[:, 0], sky[:, 1])
    peaks = []
    for p in rec["peaks"]:
        x = (p["bearing_deg"] - B_FROM) / STEP
        if not p["on_skyline"] or x < 0.04 * W or x > 0.97 * W:
            continue
        y = (A_TOP - p["angle_deg"]) * EXAGGERATE / STEP + TOP_PX
        peaks.append({"name": p["name"], "height_ft": p["height_ft"], "distance_mi": p["distance_mi"], "bearing_deg": p["bearing_deg"],
                      "x": round(x, 1), "y": round(y, 1)})
    # the peak finder looks for the skyline within 70 CSS px above it and 40 below (at the strip's reference width),
    # 1.3 degrees either side of a summit: the top log and the brand must stand clear of that
    k_css = REF_W / W
    for pk in peaks:
        x0_, x1_ = pk["x"] - 1.3 / STEP, pk["x"] + 1.3 / STEP
        for kind_, seg, w, t0, name in G["gate"]:
            if name not in ("bar", "brand"):
                continue
            sel = (seg[:, 0] >= x0_) & (seg[:, 0] <= x1_)
            if not sel.any():
                continue
            xi = np.clip(seg[sel, 0].astype(int), 0, W - 1)
            dy = seg[sel, 1] - sky_y[xi]
            if ((dy > -70 / k_css) & (dy < 40 / k_css)).any():
                log(f"pen: WARNING the gate's {name} is where the pointer looks for {pk['name']}")
                break
    gate_counts = collections.Counter(n_ for _, _, _, _, n_ in G["gate"])
    log(f"pen: the gate: {len(G['gate'])} marks ({sum(1 for g_ in G['gate'] if g_[0] == 'gate')} contour, "
        f"{sum(1 for g_ in G['gate'] if g_[0] == 'bark')} bark), {len(papers)} papers, road {len(G['road'])} marks; horizon y {G['hz']:.1f}")
    sun_ = res["info"]["sun"]
    record = {
        "$comment": "Written by pipeline/wyoming_range_pen.py; do not edit by hand.",
        "room": "wyoming",
        "piece": "range-pen",
        "record": {
            "what": "the Wyoming room's range record (site/src/pages/lab/_wyoming-range.json, pipeline/wyoming_range.py): its viewpoint, its ray march over the USGS 3DEP 1/3 arc-second tile, its glaciers (OpenStreetMap), modelled late snow and named peaks (Wikidata); the march run again here over the drawing's bearings, FINE times finer each way and in floating point",
            "viewpoint": rec["viewpoint"],
            "dem": rec["dataset"]["dem"]["name"],
            "dem_sha256": rec["dataset"]["dem"]["sha256"],
            "fine": FINE,
        },
        "window": {"bearing_from": B_FROM, "bearing_to": B_TO, "angle_top_deg": A_TOP, "angle_foot_deg": round(A_FOOT, 4),
                   "exaggerate": EXAGGERATE, "deg_per_px_across": STEP,
                   "what": f"one sheet px is {STEP} degree of bearing across; heights are drawn {EXAGGERATE} times their true angle"},
        "sun": {"date": DATE, "local": HOUR, "zone": "Mountain Daylight Time", "utc_offset_hours": UTC_OFFSET, **sun_,
                "what": "the sun's cosine on each face of the 3DEP ground, and cast shadow marched over the same ground towards the sun (astronomy-engine, as wyoming_range.py): modelled"},
        "sheet": {"w": W, "h": HS, "unit": UNIT, "top_px": TOP_PX,
                  "what": f"the range is drawn from {TOP_PX} px down (paper above it for the gate's top log); the flat below it to {H + TOP_PX} px"},
        "ink": INK,
        "kinds": KINDS,
        "pens": PENS,
        "pens_note": f"CSS px on a strip {REF_W} px wide; the page scales them with the strip; a stroke's weight nibble q gives width x ({WEIGHT_Q[0]} + {WEIGHT_Q[1]} q)",
        "ref_w": REF_W,
        "weight_q": list(WEIGHT_Q),
        "alpha": "skyline and ridges: clamp(0.42 + 0.58 (w - 0.6) / 0.5, 0.42, 1); others 1",
        "sky_t": round(SKY_T * 10.0 / (10.0 - PAGE_TAIL) * TIME_K * (PAGE_DRAW_S - PAGE_TAIL) / PAGE_DRAW_S, 4),
        "draw_s": PAGE_DRAW_S,
        "gate": {"t0": GATE_T, "kinds": list(GATE_KINDS), "paper": "paper", "time_k": TIME_K,
                 "what": "Moosehead Ranch's gate, drawn from Jack's photograph of it (IMG_2360): drawn last, from this share of the drawing's time; a paper record is the gate's silhouette, cleared of the drawing under it when it begins (the skyline's stretches marked under are hidden then)"},
        "skyline": sky_paths,
        "tails": tails,
        "sky_y": [round(float(v), 1) for v in sky_y],
        "peaks": peaks,
        "counts": {k: counts.get(k, 0) for k in KINDS},
        "counts_what": "marks of the pen by kind (a tree, a bush's stroke, a dash of the ground: one each); records hold many marks of a grouped kind, the pen lifted between them",
        "grouped": list(GROUPED),
        "pairs": list(PAIRS),
        "strokes": sum(v for k, v in counts.items() if k != "paper"),
        "records": n_records,
        "points": points,
        "bin": {"file": "range-pen.bin", "bytes": len(blob)},
        "checks": res["info"],
    }
    text = json.dumps(record, ensure_ascii=False, separators=(",", ":")) + "\n"
    log(f"pen: {record['strokes']} marks in {n_records} records ({dict(counts)}), {points} points; bin {len(blob) / 1024:.0f} KB, json {len(text.encode()) / 1024:.0f} KB; sun {sun_}")
    if not args.dry:
        args.out.mkdir(parents=True, exist_ok=True)
        (args.out / "range-pen.bin").write_bytes(blob)
        (args.out / "range-pen.json").write_text(text, encoding="utf-8")
        log(f"pen: wrote {args.out / 'range-pen.json'} and range-pen.bin")
    if args.preview:
        args.preview.mkdir(parents=True, exist_ok=True)
        img = render(strokes + sk, tails=res_tails)
        cv2.imwrite(str(args.preview / "pen-2x.png"), img)
        cv2.imwrite(str(args.preview / "pen-1x.jpg"), cv2.resize(img, None, fx=0.5, fy=0.5, interpolation=cv2.INTER_AREA), [cv2.IMWRITE_JPEG_QUALITY, 92])
        log(f"pen: previews in {args.preview}")
    return 0


if __name__ == "__main__":
    sys.exit(main())
