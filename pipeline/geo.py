"""Photo locations and trip area centroids.

T0 baseline (T1 adds the iPhone-sidecar step between these two):

1. GPS written in the file's own EXIF -> confidence `verified`, source `exif`.
2. Otherwise the trip's area centroid -> confidence `area`, source `trip-centroid`.

The trip centroid is the median latitude and median longitude of every
GPS-bearing image under the trip's archive folders, rounded to two decimals
(about 1 km) because it only claims an area. Median, not mean, so a few stray
or shared-album coordinates do not drag it. A trip with no GPS-bearing file
has no centroid; any asset that needs one is reported as an error rather than
given an invented point.
"""

import json
import shutil
import statistics
import subprocess
from collections import Counter
import sys
from pathlib import Path

IMAGE_EXTS = ["jpg", "jpeg", "heic", "dng", "tif", "tiff", "png", "nef"]
AREA_DECIMALS = 2


def _valid_point(lat, lon):
    if lat is None or lon is None:
        return False
    if lat == 0 and lon == 0:
        return False
    return -90 <= lat <= 90 and -180 <= lon <= 180


def scan_folder_gps(archive_root: Path, folders) -> list:
    exe = shutil.which("exiftool")
    dirs = [str(Path(archive_root) / f) for f in folders if (Path(archive_root) / f).is_dir()]
    if not dirs:
        return []
    cmd = [exe, "-j", "-n", "-q", "-r", "-charset", "filename=utf8"]
    for e in IMAGE_EXTS:
        cmd += ["-ext", e]
    cmd += ["-Composite:GPSLatitude", "-Composite:GPSLongitude"] + dirs
    proc = subprocess.run(cmd, capture_output=True, text=True)
    if proc.stderr.strip():
        # Per-file metadata warnings (e.g. "IPTCDigest is not current") repeat for
        # hundreds of files; report each distinct message once with its count.
        kinds = Counter(line.split(" - ")[0].strip() for line in proc.stderr.strip().splitlines())
        for msg, n in sorted(kinds.items()):
            print(f"  exiftool (centroid scan, {n} file(s)): {msg}", file=sys.stderr)
    if not proc.stdout.strip():
        return []
    points = []
    for r in json.loads(proc.stdout):
        lat, lon = r.get("GPSLatitude"), r.get("GPSLongitude")
        if isinstance(lat, (int, float)) and isinstance(lon, (int, float)) and _valid_point(lat, lon):
            points.append((float(lat), float(lon)))
    return points


def trip_centroids(archive_root: Path, trips: dict, trip_ids) -> dict:
    """{trip_id: {lat, lon, n}} for the requested trips that have any GPS-bearing file."""
    out = {}
    for tid in sorted(set(trip_ids)):
        pts = scan_folder_gps(archive_root, trips[tid].archive_folders)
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


def assign_locations(assets, trips, centroids):
    """Batch entry point. T1 keeps this signature and inserts the sidecar step."""
    for a in assets:
        lat, lon = a.exif.get("gps_lat"), a.exif.get("gps_lon")
        if _valid_point(lat, lon):
            a.location = {"lat": float(lat), "lon": float(lon), "confidence": "verified", "source": "exif"}
            direction = a.exif.get("gps_direction")
            if isinstance(direction, (int, float)):
                a.heading_deg = float(direction) % 360
                a.heading_source = "exif"
        elif a.trip in centroids:
            a.location = centroid_latlon(centroids[a.trip])
        else:
            a.errors.append(
                f"no location: file has no GPS and trip {a.trip!r} has no GPS-bearing file to form an area centroid"
            )
