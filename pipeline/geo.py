"""Photo locations, trip area centroids, and the one folder scan both rely on.

Order of evidence for a photo's location:

1. GPS written in the file's own EXIF -> confidence `verified`, source `exif`.
2. iPhone sidecar (T1): for a camera frame whose clock was corrected, from
   iPhone anchors (correction_source `iphone-anchor`) or by an offset Jack
   confirmed in pipeline/config/clock-offsets.json (`manual`), the GPS of the
   nearest iPhone photo in the trip's archive folders, if that photo was taken
   within SIDECAR_WINDOW_S of the corrected time -> confidence `derived`,
   source `iphone-sidecar`, with sidecar_asset (the iPhone file's
   archive-relative path; it has no content id because it is not a selected
   photo) and sidecar_delta_s (frame minus iPhone, seconds). A frame whose
   clock is uncorrected never borrows: a ten-minute match on a clock that may
   be an hour out would be a guess dressed as `derived`.
3. Otherwise the trip's area centroid -> confidence `area`, source `trip-centroid`.

The trip centroid is the median latitude and median longitude of every
GPS-bearing image under the trip's archive folders, rounded to two decimals
(about 1 km) because it only claims an area. Median, not mean, so a few stray
or shared-album coordinates do not drag it. A trip with no GPS-bearing file
has no centroid; any asset that needs one is reported as an error rather than
given an invented point.

build.py calls trip_centroids(archive, ...) and then assign_locations(...).
trip_centroids is the only step that receives the archive root, so it scans
each trip's folders once (exiftool, one call per trip) and keeps the records on
the returned mapping's `scans` attribute; assign_locations first runs the
anchor time correction (time.apply_anchor_offsets) on those records, then
places each photo. Borrowed coordinates are the iPhone's own fix rounded to
SIDECAR_DECIMALS; they describe where the phone was, not where the camera was.
"""

import json
import os
import shutil
import statistics
import subprocess
import sys
from bisect import bisect_left
from collections import Counter
from dataclasses import dataclass
from datetime import datetime, timezone
from pathlib import Path

from . import exif as pexif
from . import time as ptime

IMAGE_EXTS = ["jpg", "jpeg", "heic", "dng", "tif", "tiff", "png", "nef"]
AREA_DECIMALS = 2
SIDECAR_WINDOW_S = 600
SIDECAR_DECIMALS = 5
SIDECAR_TIME_SOURCES = ("iphone-anchor", "manual")

SCAN_TAGS = [
    "DateTimeOriginal",
    "SubSecTimeOriginal",
    "OffsetTimeOriginal",
    "Make",
    "Model",
    "SerialNumber",
    "Composite:GPSLatitude",
    "Composite:GPSLongitude",
    "GPSDateStamp",
    "GPSTimeStamp",
]


@dataclass
class ScanRecord:
    rel: str  # path relative to the archive root, as selection.csv writes it
    exif: dict  # exif.normalise() shape
    serial: object  # from any group (Nikon maker notes keep it under Nikon:SerialNumber)


class Centroids(dict):
    """{trip_id: {lat, lon, n}} as before, plus .scans = {trip_id: [ScanRecord]}."""

    def __init__(self, *args, **kwargs):
        super().__init__(*args, **kwargs)
        self.scans = {}


def _valid_point(lat, lon):
    if lat is None or lon is None:
        return False
    if lat == 0 and lon == 0:
        return False
    return -90 <= lat <= 90 and -180 <= lon <= 180


def _serial(rec: dict):
    for k, v in rec.items():
        if k.split(":")[-1] == "SerialNumber" and v not in (None, ""):
            return v
    return None


def scan_trip(archive_root: Path, folders) -> list:
    """Every image under the trip's folders, with the tags time and location need."""
    exe = shutil.which("exiftool")
    dirs = [str(Path(archive_root) / f) for f in folders if (Path(archive_root) / f).is_dir()]
    if not dirs:
        return []
    cmd = [exe, "-j", "-n", "-G1", "-q", "-r", "-charset", "filename=utf8", "-api", "largefilesupport=1"]
    for e in IMAGE_EXTS:
        cmd += ["-ext", e]
    cmd += ["-" + t for t in SCAN_TAGS] + dirs
    proc = subprocess.run(cmd, capture_output=True, text=True)
    if proc.stderr.strip():
        # Per-file metadata warnings (e.g. "IPTCDigest is not current") repeat for
        # hundreds of files; report each distinct message once with its count.
        kinds = Counter(line.split(" - ")[0].strip() for line in proc.stderr.strip().splitlines())
        for msg, n in sorted(kinds.items()):
            print(f"  exiftool (trip folder scan, {n} file(s)): {msg}", file=sys.stderr)
    if not proc.stdout.strip():
        return []
    out = []
    for r in json.loads(proc.stdout):
        rel = os.path.relpath(r["SourceFile"], str(archive_root))
        out.append(ScanRecord(rel=Path(rel).as_posix(), exif=pexif.normalise(r), serial=_serial(r)))
    return out


def _gps_points(records) -> list:
    points = []
    for r in records:
        lat, lon = r.exif.get("gps_lat"), r.exif.get("gps_lon")
        if isinstance(lat, (int, float)) and isinstance(lon, (int, float)) and _valid_point(lat, lon):
            points.append((float(lat), float(lon)))
    return points


def trip_centroids(archive_root: Path, trips: dict, trip_ids) -> dict:
    """{trip_id: {lat, lon, n}} for the requested trips that have any GPS-bearing file.

    The returned mapping also carries .scans for assign_locations.
    """
    out = Centroids()
    for tid in sorted(set(trip_ids)):
        records = scan_trip(archive_root, trips[tid].archive_folders)
        out.scans[tid] = records
        pts = _gps_points(records)
        if not pts:
            continue
        out[tid] = {
            "lat": round(statistics.median(p[0] for p in pts), AREA_DECIMALS),
            "lon": round(statistics.median(p[1] for p in pts), AREA_DECIMALS),
            "n": len(pts),
        }
    return out


def centroid_latlon(c: dict) -> dict:
    return {"lat": c["lat"], "lon": c["lon"], "confidence": "area", "source": "trip-centroid"}


def iphone_fixes(records) -> list:
    """[(utc, lat, lon, rel)] sorted by time: iPhone photos with a trustworthy clock and a GPS fix."""
    out = []
    for r in records:
        if not ptime.is_iphone(r.exif):
            continue
        lat, lon = r.exif.get("gps_lat"), r.exif.get("gps_lon")
        if not (isinstance(lat, (int, float)) and isinstance(lon, (int, float)) and _valid_point(lat, lon)):
            continue
        utc = ptime.iphone_utc(r.exif)
        if utc is not None:
            out.append((utc, float(lat), float(lon), r.rel))
    out.sort(key=lambda x: (x[0], x[3]))
    return out


def nearest_fix(fixes, utc, window_s=SIDECAR_WINDOW_S):
    """(fix, delta_s) for the fix nearest utc within window_s, else (None, None). delta = utc - fix."""
    times = [f[0] for f in fixes]
    i = bisect_left(times, utc)
    best = None
    for j in (i - 1, i):
        if 0 <= j < len(fixes):
            d = (utc - fixes[j][0]).total_seconds()
            if abs(d) <= window_s and (best is None or abs(d) < abs(best[1])):
                best = (fixes[j], d)
    return best if best is not None else (None, None)


def _parse_utc(s):
    return datetime.strptime(s, "%Y-%m-%dT%H:%M:%SZ").replace(tzinfo=timezone.utc)


def assign_locations(assets, trips, centroids):
    """Batch entry point: anchor time correction first, then each photo's location."""
    scans = getattr(centroids, "scans", {})
    ptime.apply_anchor_offsets(assets, trips, scans)
    fixes = {tid: iphone_fixes(recs) for tid, recs in scans.items()}
    for a in assets:
        lat, lon = a.exif.get("gps_lat"), a.exif.get("gps_lon")
        if _valid_point(lat, lon):
            a.location = {"lat": float(lat), "lon": float(lon), "confidence": "verified", "source": "exif"}
            direction = a.exif.get("gps_direction")
            if isinstance(direction, (int, float)):
                a.heading_deg = float(direction) % 360
                a.heading_source = "exif"
            continue
        if a.time and a.time.get("correction_source") in SIDECAR_TIME_SOURCES:
            fix, delta = nearest_fix(fixes.get(a.trip, []), _parse_utc(a.time["corrected_utc"]))
            if fix is not None:
                a.location = {
                    "lat": round(fix[1], SIDECAR_DECIMALS),
                    "lon": round(fix[2], SIDECAR_DECIMALS),
                    "confidence": "derived",
                    "source": "iphone-sidecar",
                    "sidecar_asset": fix[3],
                    "sidecar_delta_s": int(round(delta)),
                }
                continue
        if a.trip in centroids:
            a.location = centroid_latlon(centroids[a.trip])
        else:
            a.errors.append(
                f"no location: file has no GPS and trip {a.trip!r} has no GPS-bearing file to form an area centroid"
            )
