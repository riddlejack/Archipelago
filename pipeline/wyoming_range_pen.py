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

KINDS = ["skyline", "ridge", "hatch", "tree", "gully", "rib", "sage", "stip"]
# kinds whose records are many marks with the pen lifted between them (a lift is the step (-128, -128) in the
# bin, then a step to where the pen comes down again); "stip" records are dashes, two points each, the pen lifted
# between every pair (no markers)
GROUPED = ("tree", "sage")
PAIRS = ("stip",)
K = {k: i for i, k in enumerate(KINDS)}
REF_W = 1650  # the pens are CSS px on a strip this wide; the page scales them with the strip
PENS = {"skyline": 1.0, "ridge": 0.74, "hatch": 0.5, "tree": 0.5, "gully": 0.56, "rib": 0.48, "sage": 0.55, "stip": 0.5}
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
    return {"rec": rec, "strokes": strokes, "sky": sky, "sky_pieces": sky_pieces, "tails": tails, "info": info,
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


# --- a picture of it, for looking ---------------------------------------------------------------------------------

GROUND = (0xE7, 0xE8, 0xDA)  # the previews' paper: a pale dry sage
INK = "#0b181a"  # the Meteora rock's ink (rock.json: colours.ink)


def _rgb(hexc):
    return tuple(int(hexc[i : i + 2], 16) for i in (1, 3, 5))


def render(strokes, sky=None, sky_d=None, css_w=1650, dpr=2, ss=2, until=None, ground=GROUND, ink=INK, tails=()):
    """The strokes as the page draws them, css_w x dpr device px wide."""
    px_w = css_w * dpr
    sc = px_w * ss / W
    h = int(round(H * sc))
    k = css_w / REF_W * dpr * ss  # CSS px of pen to drawn px
    layers = collections.defaultdict(lambda: np.zeros((h, px_w * ss), np.uint8))
    for kind, pts, weight, t0 in strokes:
        name = KINDS[kind]
        if until is not None and t0 > until:
            continue
        w = max(1, int(round(PENS[name] * weight * k)))
        a = round(alpha_of(name, weight), 2)
        if name in PAIRS:
            polys = [np.array([[d_[0], d_[1]], [d_[2], d_[3]]]) for d_ in pts]
        else:
            polys = pts if isinstance(pts, list) else [pts]
        cv2.polylines(layers[a], [np.round(q_ * sc * 16).astype(np.int32).reshape(-1, 1, 2) for q_ in polys], False, 255, w, cv2.LINE_AA, shift=4)
    for kind, poly, weight in tails:
        a = round(alpha_of(KINDS[kind], weight), 2)
        cv2.fillPoly(layers[a], [np.round(poly * sc * 16).astype(np.int32).reshape(-1, 1, 2)], 255, cv2.LINE_AA, shift=4)
    img = np.empty((h, px_w * ss, 3), np.float32)
    img[:] = np.array(ground[::-1], np.float32)
    col = np.array(_rgb(ink)[::-1], np.float32)
    for a, lay in sorted(layers.items()):
        f = (lay.astype(np.float32) / 255 * a)[..., None]
        img = img * (1 - f) + col * f
    return cv2.resize(img.astype(np.uint8), (px_w, int(round(H * sc / ss))), interpolation=cv2.INTER_AREA)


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
    rec, strokes = res["rec"], res["strokes"]
    sk = [(K["skyline"], p, w, 0.0) for p, w in res["sky_pieces"]]
    blob, counts, n_records, points = encode(strokes)
    counts["skyline"] = len(sk)
    # the skyline as the page's markup: pieces of one weight, left to right, then the two tails (closed shapes)
    sky_paths = [{"d": _path(simplify(p, 0.05)), "w": round(w, 3), "len": round(length(p), 2)} for p, w in res["sky_pieces"]]
    tails = [{"d": _path(poly, True), "w": round(w, 3), "end": "left" if i == 0 else "right"} for i, (_, poly, w) in enumerate(res["tails"])]
    # the skyline's height at every sheet px, for the peak finder
    sky = res["sky"]
    xs = np.arange(W) + 0.5
    sky_y = np.interp(xs, sky[:, 0], sky[:, 1])
    peaks = []
    for p in rec["peaks"]:
        x = (p["bearing_deg"] - B_FROM) / STEP
        if not p["on_skyline"] or x < 0.04 * W or x > 0.97 * W:
            continue
        y = (A_TOP - p["angle_deg"]) * EXAGGERATE / STEP
        peaks.append({"name": p["name"], "height_ft": p["height_ft"], "distance_mi": p["distance_mi"], "bearing_deg": p["bearing_deg"],
                      "x": round(x, 1), "y": round(y, 1)})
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
        "sheet": {"w": W, "h": H, "unit": UNIT},
        "ink": INK,
        "kinds": KINDS,
        "pens": PENS,
        "pens_note": f"CSS px on a strip {REF_W} px wide; the page scales them with the strip; a stroke's weight nibble q gives width x ({WEIGHT_Q[0]} + {WEIGHT_Q[1]} q)",
        "ref_w": REF_W,
        "weight_q": list(WEIGHT_Q),
        "alpha": "skyline and ridges: clamp(0.42 + 0.58 (w - 0.6) / 0.5, 0.42, 1); others 1",
        "sky_t": SKY_T,
        "skyline": sky_paths,
        "tails": tails,
        "sky_y": [round(float(v), 1) for v in sky_y],
        "peaks": peaks,
        "counts": {k: counts.get(k, 0) for k in KINDS},
        "counts_what": "marks of the pen by kind (a tree, a bush's stroke, a dash of the ground: one each); records hold many marks of a grouped kind, the pen lifted between them",
        "grouped": list(GROUPED),
        "pairs": list(PAIRS),
        "strokes": sum(counts.values()),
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
        img = render(strokes + sk, tails=res["tails"])
        cv2.imwrite(str(args.preview / "pen-2x.png"), img)
        cv2.imwrite(str(args.preview / "pen-1x.jpg"), cv2.resize(img, None, fx=0.5, fy=0.5, interpolation=cv2.INTER_AREA), [cv2.IMWRITE_JPEG_QUALITY, 92])
        log(f"pen: previews in {args.preview}")
    return 0


if __name__ == "__main__":
    sys.exit(main())
