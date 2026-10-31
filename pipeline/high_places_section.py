"""The section in the rail (High places room, piece 8): the real ground cut through where Jack stood.

CLI, not an enrich stage (the tiles it reads are large and gitignored; the output is committed):

    PIPELINE_MODULE=pipeline.high_places_section pipeline/run.sh fetch           network: Meteora's elevation tile
    PIPELINE_MODULE=pipeline.high_places_section pipeline/run.sh build           offline: writes the JSON
    PIPELINE_MODULE=pipeline.high_places_section pipeline/run.sh build --print   also prints what it found

Writes site/src/atmosphere/records/generated/high-places/section.json: two cuts through Copernicus GLO-30
(1 arcsecond cells, a surface model: roofs and treetops, not bare ground; heights above the EGM2008 geoid),
sampled bilinearly along straight legs on a local flat map (metres per degree fixed at each place).

* `hallstatt`: a path in three legs, drawn true to scale. (a) From out on the lake to the valley station of the
  Salzbergbahn along the shortest line from the station to the water (found here: every whole degree is tried),
  with WATER_M of lake before the shore. (b) Up the funicular's line: the relief record's own profile
  (site/src/atmosphere/relief/generated/hallstatt.json, OpenStreetMap's way sampled on the same tile), so the
  two stations carry that record's heights, the ones the room's ledger shows (1,680 and 2,770 ft). (c) BEYOND_M
  past the top station on the track's last bearing. The lake's surface is what the tile holds over the water
  (Copernicus flattens lakes: 504.0 m here, where the published level is 508 m); nothing is known of the
  lake's floor and none is drawn. The far shore is not in the cut: on this line it is 0.8 mi of water away
  (`water.far_shore_m`), and a cut that reached it, true to scale in the same width, would draw the wall half
  as tall as it stands here.
* `meteora`: one straight cut through the second viewpoint (the phone photograph IMG_1978, in the content set
  with its own GPS and compass bearing), from the plain west of the rocks to a little behind the viewpoint,
  along the bearing the phone recorded less 4 degrees. `bearings` holds what each bearing tried crosses, and
  `first_viewpoint` what the first viewpoint's recorded bearing (IMG_1972, 273 degrees) crosses: no rock at
  all, which is why the cut is not there. The cut is three times as long as Hallstatt's and drawn in the same
  width at the same height scale, so its heights stand three times as tall as its distances (EXAGGERATION).
  30 m cells soften the rocks: a pillar narrower than a few cells is averaged with the air beside it, so the
  rocks here are lower, wider and rounder than they are, and no face can be sheer or overhang.

For the page (site/src/pages/lab/_high-places-section.ts): `points` is the ground as drawn, [metres along the
cut, height in metres], thinned so that no dropped sample stands more than TOLERANCE_PX of the drawing off the
line; `path` is the cut on the map, [metres along, latitude, longitude]; `marks` the heights written on the
drawing; `shore` the lake's edge near the cut, so a photograph taken at the water's edge away from the line can
be shown at the cut's own shore; `places` is a check, not read by the page: where each located photograph of
the room's trips lands by the page's own rule.
"""

import argparse
import json
import math
import shutil
import subprocess
import sys
from pathlib import Path
from types import SimpleNamespace

from . import paths, terrain

OUT = paths.REPO_ROOT / "site" / "src" / "atmosphere" / "records" / "generated" / "high-places" / "section.json"
RELIEF = paths.REPO_ROOT / "site" / "src" / "atmosphere" / "relief" / "generated" / "hallstatt.json"
CONTENT = paths.REPO_ROOT / "content" / "photography" / "content.json"
M_PER_FOOT = 0.3048
M_PER_MILE = 1609.344

# --- Hallstatt ---------------------------------------------------------------------------------------------
WATER_M = 300.0  # of lake before the shore
BEYOND_M = 60.0  # past the top station
STEP_M = 5.0  # the relief record's own step
LAKE_TOL_M = 0.05  # a cell is lake when it is within this of the lake's level
SHORE_RUN_M = 40.0  # this much unbroken water makes a shore (not a pond or a pool)
# --- Meteora -----------------------------------------------------------------------------------------------
VIEWPOINT_PHOTO = "athens-meteora-20250504-008"  # IMG_1978: Jack on the wall at the second viewpoint
FIRST_VIEWPOINT_FILE = ("By Location/2025 Abroad/Greece - Athens and Meteora/2025-05-04/"
                        "IMG_1972__412E9598-E2AF-43A0-8CBC-EBC147F59FB0.HEIC")
BEARING_OFFSETS = (-8, -6, -4, -2, 0, 2, 4, 6, 8)
# Chosen by eye from the nine drawn at the rail's size (October 4, 2026): at -4 the rock stands as two tops
# with a steep face on each side and the deepest gap before the viewpoint; as recorded (0) it is one
# flat-topped block; at -6 one top with a long shoulder.
BEARING_OFFSET = -4
EXAGGERATION = 3  # Meteora's cut is this many times Hallstatt's length, in the same width
BEHIND_SHARE = 0.035  # of the cut lies behind the viewpoint (the ground falls away there: it is a crest)
METEORA_STEP_M = 10.0
PLAIN_OVER_M = 500.0  # the plain's height: the median over the cut's western 500 m
# --- the page's rule for a photograph's place, mirrored here for the check ---------------------------------
NEAR_M = 150.0  # a photograph this close to the cut is shown at the nearest point on it
SHORE_EDGE_M = 45.0  # this close to a lake cell at the land's edge is "at the water's edge" (cells are 30 m)
SHORE_MAX_M = 1200.0  # and no farther than this from the cut's own shore (three quarters of a mile)
TRIPS = ("hallstatt-apr", "hallstatt-feb", "athens-meteora")
# --- the drawing -------------------------------------------------------------------------------------------
PLOT_PX = 200.0  # the cut's length on the page, in px of the 206 px drawing
TOLERANCE_PX = 0.25


class SectionError(Exception):
    pass


def _tile(lat, lon, log):
    name = terrain.cop30_tile_name(lat, lon)
    tif = terrain.DEFAULT_CACHE / "source" / f"{name}.tif"
    meta_path = terrain.DEFAULT_CACHE / "source" / f"{name}.json"
    if not tif.is_file() or not meta_path.is_file():
        raise SectionError(f"{name}.tif is not cached; run `fetch` first")
    meta = json.loads(meta_path.read_text(encoding="utf-8"))
    if terrain.sha256_file(tif) != meta["sha256"]:
        raise SectionError(f"{name}.tif does not hash to its manifest")
    log(f"section: {name}.tif ({meta['bytes']} bytes, fetched {meta['fetched_at']})")
    return terrain.read_dem(tif), meta


class Flat:
    """A local flat map: metres east and north of an origin, at fixed metres per degree."""

    def __init__(self, lat0, lon0, mx, my):
        self.lat0, self.lon0, self.mx, self.my = lat0, lon0, mx, my

    def xy(self, lat, lon):
        return (lon - self.lon0) * self.mx, (lat - self.lat0) * self.my

    def ll(self, x, y):
        return self.lat0 + y / self.my, self.lon0 + x / self.mx

    def along(self, lat, lon, bearing, d):
        x, y = self.xy(lat, lon)
        b = math.radians(bearing)
        return self.ll(x + d * math.sin(b), y + d * math.cos(b))


def _bearing(flat, a, b):
    ax, ay = flat.xy(*a)
    bx, by = flat.xy(*b)
    return math.degrees(math.atan2(bx - ax, by - ay)) % 360, math.hypot(bx - ax, by - ay)


def _ft10(m):
    return int(round(m / M_PER_FOOT / 10.0)) * 10


def _thin(pts, kx, ky, keep, tol=TOLERANCE_PX):
    """Douglas-Peucker in the drawing's own px, never dropping the samples in `keep` (indices)."""
    def dp(i, j, out):
        ax, ay = pts[i][0] * kx, pts[i][1] * ky
        bx, by = pts[j][0] * kx, pts[j][1] * ky
        L = math.hypot(bx - ax, by - ay) or 1e-9
        worst, at = 0.0, None
        for k in range(i + 1, j):
            px, py = pts[k][0] * kx, pts[k][1] * ky
            d = abs((bx - ax) * (ay - py) - (ax - px) * (by - ay)) / L
            if d > worst:
                worst, at = d, k
        if at is not None and worst > tol:
            dp(i, at, out)
            out.append(at)
            dp(at, j, out)

    cuts = sorted(set([0, len(pts) - 1, *keep]))
    idx = [cuts[0]]
    for a, b in zip(cuts, cuts[1:]):
        dp(a, b, idx)
        idx.append(b)
    return [pts[i] for i in idx]


def _height_at(pts, s):
    if s <= pts[0][0]:
        return pts[0][1]
    for a, b in zip(pts, pts[1:]):
        if s <= b[0]:
            f = (s - a[0]) / ((b[0] - a[0]) or 1e-9)
            return a[1] + (b[1] - a[1]) * f
    return pts[-1][1]


def _nearest(flat, path, lat, lon):
    """(distance off the cut in metres, metres along it) of the nearest point on the cut's line on the map."""
    px, py = flat.xy(lat, lon)
    best = (float("inf"), 0.0)
    for (s0, la0, lo0), (s1, la1, lo1) in zip(path, path[1:]):
        ax, ay = flat.xy(la0, lo0)
        bx, by = flat.xy(la1, lo1)
        L2 = (bx - ax) ** 2 + (by - ay) ** 2 or 1e-9
        t = min(1.0, max(0.0, ((px - ax) * (bx - ax) + (py - ay) * (by - ay)) / L2))
        d = math.hypot(px - (ax + t * (bx - ax)), py - (ay + t * (by - ay)))
        if d < best[0]:
            best = (d, s0 + t * (s1 - s0))
    return best


# --- Hallstatt -----------------------------------------------------------------------------------------------


def hallstatt(log):
    rel = json.loads(RELIEF.read_text(encoding="utf-8"))
    line, prof = rel["line"], rel["profile"]
    valley = next(s for s in line["stations"] if s["role"] == "valley")
    top = next(s for s in line["stations"] if s["role"] == "top")
    grid, meta = _tile(valley["lat"], valley["lon"], log)
    flat = Flat(valley["lat"], valley["lon"], rel["projection"]["m_per_deg_lon"], rel["projection"]["m_per_deg_lat"])
    z = lambda lat, lon: grid.sample_bilinear(lon, lat)  # noqa: E731

    # the lake's level: what the tile holds 400 m east of the station, over open water
    level = round(z(*flat.along(valley["lat"], valley["lon"], 90, 400.0)), 2)
    is_lake = lambda v: abs(v - level) <= LAKE_TOL_M  # noqa: E731

    # (a) the shortest line from the valley station to the water
    best = None
    for b in range(0, 180):
        d, run = 0.0, 0.0
        while d < 800.0:
            d += 2.5
            if is_lake(z(*flat.along(valley["lat"], valley["lon"], b, d))):
                run += 2.5
                if run >= SHORE_RUN_M:
                    shore = d - SHORE_RUN_M + 2.5
                    if best is None or shore < best[0]:
                        best = (shore, b)
                    break
            else:
                run = 0.0
    if best is None:
        raise SectionError("no lake within 800 m of the valley station")
    land_m, to_lake = best
    a_len = land_m + WATER_M
    a_len = math.ceil(a_len / STEP_M) * STEP_M
    log(f"section: Hallstatt: the water is {land_m:.0f} m from the valley station on bearing {to_lake}; lake level {level} m")
    far = flat.along(valley["lat"], valley["lon"], to_lake, a_len)
    # how far the water runs on this line (for the record: the far shore is not drawn)
    across = land_m
    while across < 6000.0 and is_lake(z(*flat.along(valley["lat"], valley["lon"], to_lake, across + 5.0))):
        across += 5.0
    far_shore_m = round(across - land_m, 0)

    pts = []  # [s, h]
    n = int(round(a_len / STEP_M))
    for i in range(n):  # from out on the lake toward the station; the station itself comes from the record
        d = a_len - i * STEP_M
        pts.append([round(i * STEP_M, 1), z(*flat.along(valley["lat"], valley["lon"], to_lake, d))])
    # the shore: the last lake sample before the land
    shore_i = next(i for i, p in enumerate(pts) if not is_lake(p[1])) - 1
    shore_s = pts[shore_i][0]
    foot_i = len(pts)
    # (b) the record's own profile up the track
    if abs(prof["points"][0][1] - valley["ele_dem_m"]) > 0.05 or abs(prof["points"][-1][1] - top["ele_dem_m"]) > 0.05:
        raise SectionError("the relief record's profile does not end on its own stations")
    for s, h in prof["points"]:
        pts.append([round(a_len + s, 1), h])
    top_i = len(pts) - 1
    top_s = pts[top_i][0]
    # (c) a little beyond, on the track's last bearing
    ll = line["lonlat"]
    last_b, _ = _bearing(flat, (ll[-2][1], ll[-2][0]), (ll[-1][1], ll[-1][0]))
    m = int(round(BEYOND_M / STEP_M))
    for i in range(1, m + 1):
        pts.append([round(top_s + i * STEP_M, 1), z(*flat.along(top["lat"], top["lon"], last_b, i * STEP_M))])
    end = flat.along(top["lat"], top["lon"], last_b, BEYOND_M)
    length = pts[-1][0]

    # the cut on the map: the far end on the lake, the track's own vertices (scaled so they end where the
    # record's profile does), the end beyond
    path = [[0.0, far[0], far[1]]]
    cum, prev = 0.0, None
    seg = []
    for lon, lat in ll:
        if prev is not None:
            cum += _bearing(flat, prev, (lat, lon))[1]
        seg.append((cum, lat, lon))
        prev = (lat, lon)
    k = prof["horizontal_m"] / cum
    for c, lat, lon in seg:
        path.append([round(a_len + c * k, 1), lat, lon])
    path.append([length, end[0], end[1]])

    # the lake's edge near the cut: lake cells with land beside them, within SHORE_MAX_M of the cut's shore
    shore_ll = flat.along(valley["lat"], valley["lon"], to_lake, a_len - shore_s)
    sx, sy = flat.xy(*shore_ll)
    c0 = int((shore_ll[1] - grid.lon0) / grid.dlon)
    r0 = int((grid.lat0 - shore_ll[0]) / grid.dlat)
    rc = int(SHORE_MAX_M / (grid.dlon * flat.mx)) + 2
    rr = int(SHORE_MAX_M / (grid.dlat * flat.my)) + 2
    edge = []
    for r in range(r0 - rr, r0 + rr + 1):
        for c in range(c0 - rc, c0 + rc + 1):
            if not is_lake(grid.at(c, r)):
                continue
            if all(is_lake(grid.at(c + dc, r + dr)) for dc, dr in ((1, 0), (-1, 0), (0, 1), (0, -1))):
                continue
            x, y = flat.xy(grid.lat0 - r * grid.dlat, grid.lon0 + c * grid.dlon)
            if math.hypot(x - sx, y - sy) <= SHORE_MAX_M:
                edge.append([int(round(x - sx)), int(round(y - sy))])
    log(f"section: Hallstatt: {len(edge)} lake cells at the water's edge within {SHORE_MAX_M:.0f} m of the cut's shore")

    marks = [
        {"id": "lake", "what": "the lake's surface", "s": round(shore_s / 2, 1), "h_m": level, "ft": _ft10(level),
         "from": "the Copernicus tile over the water (the published level is 508 m)"},
        {"id": "top", "what": "the top station", "s": top_s, "h_m": top["ele_dem_m"], "ft": _ft10(top["ele_dem_m"]),
         "from": "the relief record's top station (OSM node %s)" % top["osm_node"]},
    ]
    doc = {
        "name": "Hallstatt",
        "what": "from out on the lake, across the flat of Lahn to the foot of the Salzbergbahn, up its line to the top station and a little beyond",
        "exaggeration": 1,
        "length_m": length,
        "length_mi": round(length / M_PER_MILE, 2),
        "legs": [
            {"what": "the lake and Lahn, on the shortest line from the valley station to the water", "from": [round(far[0], 6), round(far[1], 6)],
             "to": [valley["lat"], valley["lon"]], "bearing_deg": (to_lake + 180) % 360, "length_m": a_len, "water_m": shore_s, "land_m": round(a_len - shore_s, 1)},
            {"what": "the funicular's line, valley station to top station (the relief record's profile)", "from": [valley["lat"], valley["lon"]],
             "to": [top["lat"], top["lon"]], "bearing_deg": round(_bearing(flat, (valley["lat"], valley["lon"]), (top["lat"], top["lon"]))[0], 1),
             "length_m": prof["horizontal_m"], "rise_m": prof["rise_m"]},
            {"what": "beyond the top station, on the track's last bearing", "from": [top["lat"], top["lon"]], "to": [round(end[0], 6), round(end[1], 6)],
             "bearing_deg": round(last_b, 1), "length_m": BEYOND_M},
        ],
        "flat": {"lat0": flat.lat0, "lon0": flat.lon0, "m_per_deg_lon": flat.mx, "m_per_deg_lat": flat.my},
        "water": {"from_s": 0.0, "to_s": shore_s, "surface_m": level, "floor": None, "far_shore_m": far_shore_m,
                  "claim": "the surface as the elevation tile holds it; the lake's depth is not in the data and is not drawn. "
                           "On this line the water runs far_shore_m to the far shore, which is not in the cut: only the first "
                           f"{WATER_M:.0f} m from the near shore are"},
        "track": {"from_s": pts[foot_i][0], "to_s": top_s, "foot_m": valley["ele_dem_m"], "top_m": top["ele_dem_m"],
                  "foot_ft": _ft10(valley["ele_dem_m"]), "top_ft": _ft10(top["ele_dem_m"]), "claim": line["claim"]},
        "marks": marks,
        "shore": {"s": shore_s, "h_m": level, "lat": round(shore_ll[0], 6), "lon": round(shore_ll[1], 6), "edge_m": SHORE_EDGE_M, "max_m": SHORE_MAX_M,
                  "cells_m": edge, "claim": "lake cells with land beside them, as metres east and north of the cut's shore; "
                  "a photograph taken within edge_m of one is shown at the cut's own shore"},
        "near_m": NEAR_M,
        "path": [[s, round(la, 6), round(lo, 6)] for s, la, lo in path],
        "tile": meta["tile"],
        "relief_inputs_key": rel["inputs_key"],
    }
    keep = {shore_i, shore_i + 1, foot_i, top_i}
    return doc, pts, keep, flat, grid


# --- Meteora -------------------------------------------------------------------------------------------------


def _crossing(z, flat, lat, lon, bearing, reach):
    """What a bearing crosses, walking away from the viewpoint: the gap, the rock's top, its far foot.
    The rock is the highest ground between 400 and 2,000 m out; it counts only if it stands 30 m or more
    above both the lowest ground before it and the lowest in the 600 m after it."""
    zs = [z(*flat.along(lat, lon, bearing, d)) for d in range(0, int(reach) + 1, 10)]
    low = min(zs)
    out = {"bearing_deg": round(bearing, 2), "rock": None, "lowest_m": round(low, 1), "lowest_at_m": zs.index(low) * 10}
    ti = max(range(40, min(201, len(zs))), key=lambda i: zs[i])
    gi = min(range(0, ti + 1), key=lambda i: zs[i])
    fi = min(range(ti, min(ti + 61, len(zs))), key=lambda i: zs[i])
    stands = zs[ti] - max(zs[gi], zs[fi])
    if stands >= 30.0:
        out["rock"] = {"gap_floor_m": round(zs[gi], 1), "gap_at_m": gi * 10, "top_m": round(zs[ti], 1), "top_at_m": ti * 10,
                       "west_foot_m": round(zs[fi], 1), "west_foot_at_m": fi * 10, "stands_m": round(stands, 1), "width_m": (fi - gi) * 10}
    return out


def _phone(rel):
    """Latitude, longitude, altitude and compass bearing of a phone frame in the archive, or None without it."""
    path = paths.source_path(paths.DEFAULT_ARCHIVE, rel)
    exe = shutil.which("exiftool")
    if not exe or not path.is_file():
        return None
    out = subprocess.run([exe, "-j", "-n", "-GPSLatitude", "-GPSLongitude", "-GPSAltitude", "-GPSImgDirection", "-GPSImgDirectionRef", str(path)],
                         capture_output=True, text=True)
    try:
        r = json.loads(out.stdout)[0]
        return {"lat": round(float(r["GPSLatitude"]), 6), "lon": round(float(r["GPSLongitude"]), 6), "alt_m": round(float(r["GPSAltitude"]), 1),
                "bearing_deg": round(float(r["GPSImgDirection"]), 2), "bearing_ref": r.get("GPSImgDirectionRef"), "sha256": terrain.sha256_file(path)}
    except (ValueError, KeyError, IndexError):
        return None


def meteora(length, photos, previous, log):
    p = photos.get(VIEWPOINT_PHOTO)
    if p is None:
        raise SectionError(f"{VIEWPOINT_PHOTO} is not in the content set")
    loc = p["location"]
    if loc.get("confidence") != "verified" or p.get("heading_source") != "exif":
        raise SectionError(f"{VIEWPOINT_PHOTO} has no GPS and bearing of its own")
    lat, lon, recorded = loc["lat"], loc["lon"], float(p["heading_deg"])
    grid, meta = _tile(lat, lon, log)
    mx, my = terrain.metres_per_degree(lat)
    flat = Flat(lat, lon, mx, my)
    z = lambda la, lo: grid.sample_bilinear(lo, la)  # noqa: E731
    behind = round(length * BEHIND_SHARE / METEORA_STEP_M) * METEORA_STEP_M
    reach = length - behind
    used = (recorded + BEARING_OFFSET) % 360

    tried = []
    for off in BEARING_OFFSETS:
        c = _crossing(z, flat, lat, lon, (recorded + off) % 360, reach)
        c["offset_deg"] = off
        c["used"] = off == BEARING_OFFSET
        tried.append(c)
    # the first viewpoint and the bearing recorded there (IMG_1972): read from the archive when it is here
    phone = _phone(FIRST_VIEWPOINT_FILE)
    first = None
    if phone:
        f = Flat(phone["lat"], phone["lon"], mx, my)
        first = {"file": Path(FIRST_VIEWPOINT_FILE).name.split("__")[0], **phone,
                 "dem_m": round(z(phone["lat"], phone["lon"]), 1),
                 "tried": [dict(_crossing(z, f, phone["lat"], phone["lon"], (phone["bearing_deg"] + off) % 360, reach), offset_deg=off) for off in (-10, -5, 0, 5, 10)],
                 "finding": "along the bearing recorded at the first viewpoint, and ten degrees either side, the ground only falls away to the west: "
                            "the camera looked down the gap between the rocks, and no rock stands on the line"}
    elif previous:
        first = previous.get("first_viewpoint")
        log("section: Meteora: IMG_1972 is not on this disk; the first viewpoint's block is carried over from the last record")
    own = _phone(p["file"])

    # the cut, west to east: the plain at s = 0, the viewpoint at s = reach, a little behind it
    pts = []
    n = int(round(length / METEORA_STEP_M))
    for i in range(n + 1):
        s = i * METEORA_STEP_M
        pts.append([round(s, 1), z(*flat.along(lat, lon, used, reach - s))])
    view_i = int(round(reach / METEORA_STEP_M))
    west = flat.along(lat, lon, used, reach)
    east = flat.along(lat, lon, used, -behind)
    plain = sorted(h for s, h in pts if s <= PLAIN_OVER_M)
    plain_m = round(plain[len(plain) // 2], 1)
    view_m = round(pts[view_i][1], 1)
    rock = next(c for c in tried if c["used"])["rock"]
    if rock is None:
        raise SectionError(f"no rock stands on bearing {used:.2f}")
    log(f"section: Meteora: bearing {used:.2f} (recorded {recorded:.2f}, {BEARING_OFFSET:+d}); plain {plain_m} m, viewpoint {view_m} m, "
        f"rock top {rock['top_m']} m standing {rock['stands_m']} m")
    doc = {
        "name": "Meteora",
        "what": "from the plain west of the rocks, over one rock and the gap behind it, up to the second viewpoint and a little behind it",
        "exaggeration": EXAGGERATION,
        "length_m": length,
        "length_mi": round(length / M_PER_MILE, 2),
        "viewpoint": {"photo": p["id"], "file": Path(p["file"]).name.split("__")[0], "lat": round(lat, 6), "lon": round(lon, 6),
                      "bearing_recorded_deg": recorded, "phone_alt_m": own["alt_m"] if own else (previous or {}).get("viewpoint", {}).get("phone_alt_m"),
                      "dem_m": view_m},
        "bearing_deg": round(used, 2),
        "bearing_offset_deg": BEARING_OFFSET,
        "bearing_why": "of the nine bearings tried, four degrees south of the recorded one is where the rock stands as two tops with a steep face "
                       "on each side and the deepest gap before the viewpoint; as recorded it is one flat-topped block",
        "bearings": tried,
        "first_viewpoint": first,
        "legs": [{"what": "the plain to the viewpoint and behind it, one straight line", "from": [round(west[0], 6), round(west[1], 6)],
                  "to": [round(east[0], 6), round(east[1], 6)], "bearing_deg": round((used + 180) % 360, 2), "length_m": length}],
        "flat": {"lat0": flat.lat0, "lon0": flat.lon0, "m_per_deg_lon": round(mx, 3), "m_per_deg_lat": round(my, 3)},
        "rock": rock,
        "softened": "Copernicus cells are about 30 m across and each holds one height. A pillar narrower than a few cells is averaged with the air "
                    "beside it, so the rocks here are lower, wider and rounder than they are, and no face can be sheer or overhang. "
                    "The monasteries' own pillars do not show at all.",
        "marks": [
            {"id": "plain", "what": "the plain", "s": 250.0, "h_m": plain_m, "ft": _ft10(plain_m),
             "from": f"the median of the cut's western {PLAIN_OVER_M:.0f} m"},
            {"id": "viewpoint", "what": "the viewpoint", "s": round(reach, 1), "h_m": view_m, "ft": _ft10(view_m),
             "from": "the tile under IMG_1978's GPS (the phone's own altitude reading is within a few feet of it)"},
        ],
        "near_m": NEAR_M,
        "path": [[0.0, round(west[0], 6), round(west[1], 6)], [round(reach, 1), round(lat, 6), round(lon, 6)], [length, round(east[0], 6), round(east[1], 6)]],
        "tile": meta["tile"],
    }
    return doc, pts, {view_i}, flat, grid


# --- the page's rule, for the check ---------------------------------------------------------------------------


def place(sec, pts, flat, lat, lon):
    """Where the page shows a photograph taken at lat, lon: (how, metres along, metres off the cut)."""
    off, s = _nearest(flat, sec["path"], lat, lon)
    if off <= sec["near_m"]:
        return "on the cut", round(s, 1), round(off, 1)
    sh = sec.get("shore")
    if sh:
        x, y = flat.xy(lat, lon)
        sx, sy = flat.xy(sh["lat"], sh["lon"])
        if math.hypot(x - sx, y - sy) <= sh["max_m"] and any(math.hypot(x - sx - cx, y - sy - cy) <= sh["edge_m"] for cx, cy in sh["cells_m"]):
            return "at the water's edge away from the cut: shown at the cut's shore", sh["s"], round(off, 1)
    return None, None, round(off, 1)


def build(log=print, show=False):
    content = json.loads(CONTENT.read_text(encoding="utf-8"))
    photos = {p["id"]: p for p in content["photos"]}
    previous = None
    if OUT.is_file():
        try:
            previous = json.loads(OUT.read_text(encoding="utf-8"))["sections"]["meteora"]
        except (ValueError, KeyError):
            previous = None

    h_doc, h_pts, h_keep, h_flat, h_grid = hallstatt(log)
    m_len = h_doc["length_m"] * EXAGGERATION
    m_len = round(m_len / METEORA_STEP_M) * METEORA_STEP_M
    m_doc, m_pts, m_keep, m_flat, m_grid = meteora(m_len, photos, previous, log)

    # one height scale for both: Hallstatt true to scale across PLOT_PX
    ky = PLOT_PX / h_doc["length_m"]
    for doc, pts, keep in ((h_doc, h_pts, h_keep), (m_doc, m_pts, m_keep)):
        kx = PLOT_PX / doc["length_m"]
        thin = _thin(pts, kx, ky, keep)
        doc["samples"] = len(pts)
        doc["points"] = [[s, round(h, 1)] for s, h in thin]
        doc["low_m"] = round(min(h for _, h in pts), 1)
        doc["high_m"] = round(max(h for _, h in pts), 1)
        for mk in doc["marks"]:
            mk["line_m"] = round(_height_at(pts, mk["s"]), 1)
    m_doc["exaggeration_exact"] = round((PLOT_PX / h_doc["length_m"]) / (PLOT_PX / m_doc["length_m"]), 3)

    # the check: every located photograph of the room's trips, by the page's rule
    places = []
    for p in content["photos"]:
        loc = p.get("location") or {}
        if p.get("trip") not in TRIPS or loc.get("confidence") not in ("verified", "derived"):
            continue
        key = "meteora" if p["trip"] == "athens-meteora" else "hallstatt"
        sec, pts, flat, grid = (m_doc, m_pts, m_flat, m_grid) if key == "meteora" else (h_doc, h_pts, h_flat, h_grid)
        try:
            own = round(grid.sample_bilinear(loc["lon"], loc["lat"]), 1)
        except terrain.TerrainError:
            continue  # another place on the same trip (Athens)
        how, s, off = place(sec, pts, flat, loc["lat"], loc["lon"])
        row = {"photo": p["id"], "file": Path(p["file"]).name.split("__")[0], "title": p.get("title"), "section": key,
               "lat": round(loc["lat"], 6), "lon": round(loc["lon"], 6), "confidence": loc["confidence"], "off_cut_m": off,
               "tile_under_it_m": own, "shown": how}
        if how:
            h = _height_at(pts, s)
            row.update({"s": s, "h_m": round(h, 1), "ft": _ft10(h)})
        places.append(row)

    tiles = {}
    for lat, lon in ((h_flat.lat0, h_flat.lon0), (m_flat.lat0, m_flat.lon0)):
        name = terrain.cop30_tile_name(lat, lon)
        meta = json.loads((terrain.DEFAULT_CACHE / "source" / f"{name}.json").read_text(encoding="utf-8"))
        tiles[name] = {"url": meta["url"], "sha256": meta["sha256"], "fetched_at": meta["fetched_at"]}
    doc = {
        "$comment": "Written by pipeline/high_places_section.py from the cached Copernicus tiles, the Hallstatt relief record and the content set; do not edit by hand.",
        "room": "high-places",
        "drawing": {"plot_px": PLOT_PX, "px_per_m_height": round(ky, 5), "tolerance_px": TOLERANCE_PX,
                    "claim": "both sections share one height scale; Hallstatt's distances are at that scale too (true to scale), "
                             f"Meteora's cut is {EXAGGERATION} times as long in the same width, so its heights stand {EXAGGERATION} times as tall as its distances"},
        "sections": {"hallstatt": h_doc, "meteora": m_doc},
        "places": places,
        "sources": {
            "elevation": {"name": terrain.COP30["dataset"], "tiles": tiles, "surface": terrain.COP30["surface"],
                          "vertical_datum": terrain.COP30["vertical_datum"], "resolution": "1 arcsecond (about 30 m)",
                          "licence": terrain.COP30["licence"], "licence_url": terrain.COP30["licence_url"], "notice": terrain.COP30["derived_notice"]},
            "track": {"name": "OpenStreetMap, through the relief record", "record": "site/src/atmosphere/relief/generated/hallstatt.json",
                      "notice": terrain.OSM["notice"], "licence": terrain.OSM["licence"]},
            "viewpoint": {"name": "the phone photograph's own GPS and compass bearing, from the content set", "photo": VIEWPOINT_PHOTO},
        },
    }
    terrain._atomic_write_bytes(OUT, _compact(doc))
    log(f"section: wrote {OUT.relative_to(paths.REPO_ROOT)} ({OUT.stat().st_size} bytes): Hallstatt {h_doc['length_m']:.0f} m in {len(h_doc['points'])} points, "
        f"Meteora {m_doc['length_m']:.0f} m in {len(m_doc['points'])} points")
    if show:
        for c in m_doc["bearings"]:
            log(f"  Meteora {c['bearing_deg']:7.2f} ({c['offset_deg']:+d}){' *' if c['used'] else '  '} {json.dumps(c['rock'])}")
        for c in (m_doc.get("first_viewpoint") or {}).get("tried", []):
            log(f"  first viewpoint {c['bearing_deg']:7.2f} ({c['offset_deg']:+d})   rock {json.dumps(c['rock'])}; lowest {c['lowest_m']} m at {c['lowest_at_m']} m")
        for mk in h_doc["marks"] + m_doc["marks"]:
            log(f"  mark {mk['id']:9s} s {mk['s']:7.1f}  {mk['h_m']} m  {mk['ft']:,} ft  (the line there: {mk['line_m']} m)")
        log(f"  track {h_doc['track']['foot_ft']:,} to {h_doc['track']['top_ft']:,} ft")
        for r in places:
            log(f"  {r['file']:22s} {r['section']:9s} {r['confidence']:8s} off {r['off_cut_m']:7.1f} m  tile {r['tile_under_it_m']:6.1f} m  -> "
                + (f"{r['shown']}; s {r['s']}, {r['ft']:,} ft" if r["shown"] else "no dot"))
    return doc


def _compact(doc) -> bytes:
    """Indented JSON with every list that holds no object (numbers, and lists of numbers) on one line."""
    text = json.dumps(doc, indent=1, ensure_ascii=False)
    out = []
    i, n = 0, len(text)
    while i < n:
        ch = text[i]
        if ch == '"':  # a string: copied whole
            j = i + 1
            while text[j] != '"':
                j += 2 if text[j] == "\\" else 1
            out.append(text[i:j + 1])
            i = j + 1
            continue
        if ch == "[":
            j, depth, plain = i, 0, True
            while True:
                c = text[j]
                if c == '"':
                    j += 1
                    while text[j] != '"':
                        j += 2 if text[j] == "\\" else 1
                elif c == "{":
                    plain = False
                    break
                elif c == "[":
                    depth += 1
                elif c == "]":
                    depth -= 1
                    if depth == 0:
                        break
                j += 1
            if plain:
                out.append(json.dumps(json.loads(text[i:j + 1]), ensure_ascii=False, separators=(",", ":")))
                i = j + 1
                continue
        out.append(ch)
        i += 1
    return ("".join(out) + "\n").encode("utf-8")


def fetch(log=print):
    content = json.loads(CONTENT.read_text(encoding="utf-8"))
    loc = next(p for p in content["photos"] if p["id"] == VIEWPOINT_PHOTO)["location"]
    rel = json.loads(RELIEF.read_text(encoding="utf-8"))
    st = rel["line"]["stations"][0]
    for lat, lon in ((st["lat"], st["lon"]), (loc["lat"], loc["lon"])):
        la, lo = math.floor(lat), math.floor(lon)
        terrain.fetch_dem_tile(SimpleNamespace(bbox=(la + 0.1, lo + 0.1, la + 0.2, lo + 0.2)), terrain.DEFAULT_CACHE, False, log)


def main(argv=None):
    ap = argparse.ArgumentParser(prog="pipeline.high_places_section", description=__doc__.split("\n\n")[0])
    ap.add_argument("command", choices=["fetch", "build"])
    ap.add_argument("--print", dest="show", action="store_true", help="also print the bearings tried, the marks and where each photograph lands")
    a = ap.parse_args(argv)
    try:
        if a.command == "fetch":
            fetch()
        else:
            build(show=a.show)
    except (SectionError, terrain.TerrainError) as e:
        print(f"section: {e}", file=sys.stderr)
        return 1
    return 0


if __name__ == "__main__":
    sys.exit(main())
