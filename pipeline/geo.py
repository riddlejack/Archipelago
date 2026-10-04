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
has no centroid unless trips.json states its area (`area`: lat, lon and the
basis in words); then the stated point, rounded the same way, with n 0 and the
basis carried into each location. Otherwise any asset that needs one is
reported as an error rather than given an invented point.

build.py calls trip_centroids(archive, ...) and then assign_locations(...).
trip_centroids is the only step that receives the archive root, so it scans
each trip's folders once and keeps the records on the returned mapping's
`scans` attribute; assign_locations first runs the anchor time correction
(time.apply_anchor_offsets) on those records, then places each photo. Borrowed
coordinates are the iPhone's own fix rounded to SIDECAR_DECIMALS; they describe
where the phone was, not where the camera was.

The scan (G5) lists the files itself and hands exiftool only those, in as few
calls as the command line allows (one per trip on the current archive), because
`exiftool -r` follows symlinked folders and reads symlinked files. It never
follows a symlink: a linked folder is not entered, a linked file is not read,
and a trip folder reached through a link is not scanned. Every folder it would
enter, the trip folder included, first passes G2's guard: not named research
(config.names_research), and not the archive's research/ folder or inside it by
identity (config.research_reach, which catches research/ being itself a link to
a folder with another name), and a folder that cannot be resolved to rule that
out is skipped too. Each thing skipped is named on stderr. Otherwise it lists
what `exiftool -r -ext` did: hidden files yes, hidden folders no, the extension
in any case. A hard link to, or a copy of, a research file inside a trip folder
is not detected; the guard reads paths, not bytes.
"""

import json
import os
import shutil
import stat
import statistics
import subprocess
import sys
from bisect import bisect_left
from collections import Counter
from dataclasses import dataclass
from datetime import datetime, timezone
from pathlib import Path

from . import paths
from . import exif as pexif
from . import time as ptime
from .config import names_research, research_reach

IMAGE_EXTS = ["jpg", "jpeg", "heic", "dng", "tif", "tiff", "png", "nef"]
SCAN_ARG_BYTES = 200_000  # file paths per exiftool call, well under macOS's 1 MiB ARG_MAX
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


def _skipped(rel, why):
    print(f"  trip folder scan: skipped {rel} ({why})", file=sys.stderr)


def _is_image(name: str) -> bool:
    """exiftool's -ext test: the text after the last dot, in any case."""
    return "." in name and name.rsplit(".", 1)[1].lower() in IMAGE_EXTS


def _through_link(archive_root: Path, folder: str) -> bool:
    """True when the folder, or any folder between it and the archive root, is a symlink."""
    p = Path(archive_root)
    for part in Path(folder).parts:
        p = p / part
        if os.path.islink(p):
            return True
    return False


def _reaches_research(archive_root: Path, rel: str):
    """The reason `rel` may not be read (G2's guard), or None."""
    if names_research(rel):
        return "a research/ folder; the scan never reads it"
    try:
        reach = research_reach(archive_root, rel)
    except (OSError, RuntimeError) as e:
        return f"cannot be resolved to rule out research/: {e}"
    return f"reaches the archive's research/ folder ({reach}); the scan never reads it" if reach else None


def trip_files(archive_root: Path, folders) -> list:
    """The image files under the trip's folders that the scan may read (see the module docstring)."""
    root = str(archive_root)

    def rel(path):
        return Path(os.path.relpath(path, root)).as_posix()

    out = []
    for f in folders:
        top = Path(archive_root) / f
        if _through_link(archive_root, f):
            _skipped(f, "reached through a symlink; the scan never follows links")
            continue
        if not top.is_dir():
            continue
        why = _reaches_research(archive_root, f)
        if why:
            _skipped(f, why)
            continue

        def unlistable(e, top=top):
            _skipped(rel(e.filename or top), f"cannot be listed: {e.strerror}")

        for dirpath, dirnames, filenames in os.walk(top, onerror=unlistable, followlinks=False):
            keep = []
            for d in sorted(dirnames):
                path = os.path.join(dirpath, d)
                if d.startswith("."):
                    continue  # exiftool -r does not enter hidden folders either
                if os.path.islink(path):
                    _skipped(rel(path), "a symlink; the scan never follows links")
                    continue
                why = _reaches_research(archive_root, rel(path))
                if why:
                    _skipped(rel(path), why)
                else:
                    keep.append(d)
            dirnames[:] = keep
            for n in sorted(filenames):
                if not _is_image(n):
                    continue
                path = os.path.join(dirpath, n)
                try:
                    mode = os.lstat(path).st_mode
                except OSError as e:
                    _skipped(rel(path), f"cannot be read: {e.strerror}")
                    continue
                if stat.S_ISLNK(mode):
                    _skipped(rel(path), "a symlink; the scan never follows links")
                    continue
                if not stat.S_ISREG(mode):
                    _skipped(rel(path), "not a regular file")
                    continue
                # Its folder passed G2's guard and no link was followed to reach it, so
                # the file is not in research/ (a hard link or a copy is not detected).
                out.append(os.path.abspath(path))
    return out


def scan_trip(archive_root: Path, folders) -> list:
    """Every image under the trip's folders, with the tags time and location need.

    exiftool reads only the files trip_files lists; it is never asked to recurse. A folder named
    '@exports/<folder>' (a trip held only in the Lightroom exports root, Australia) is scanned under
    that root with the same guard, and its records' paths keep the '@exports/' prefix, so they match
    selection.csv and locations.json.
    """
    arch = [f for f in folders if not paths.is_export(f)]
    exp = [f[len(paths.EXPORTS_PREFIX):] for f in folders if paths.is_export(f)]
    out = _scan_root(archive_root, arch, "") if arch else []
    if exp:
        out += _scan_root(paths.DEFAULT_EXPORTS.expanduser(), exp, paths.EXPORTS_PREFIX)
    return out


def _scan_root(archive_root: Path, folders, prefix: str) -> list:
    files = trip_files(archive_root, folders)
    if not files:
        return []
    exe = shutil.which("exiftool")
    base = [exe, "-j", "-n", "-G1", "-q", "-charset", "filename=utf8", "-api", "largefilesupport=1"]
    for e in IMAGE_EXTS:
        base += ["-ext", e]
    base += ["-" + t for t in SCAN_TAGS]
    chunks, chunk, size = [], [], 0
    for path in files:
        n = len(os.fsencode(path)) + 1
        if chunk and size + n > SCAN_ARG_BYTES:
            chunks.append(chunk)
            chunk, size = [], 0
        chunk.append(path)
        size += n
    chunks.append(chunk)
    rows, errors = [], []
    for chunk in chunks:
        proc = subprocess.run(base + chunk, capture_output=True, text=True)
        errors += proc.stderr.strip().splitlines()
        if proc.stdout.strip():
            rows += json.loads(proc.stdout)
    if errors:
        # Per-file metadata warnings (e.g. "IPTCDigest is not current") repeat for
        # hundreds of files; report each distinct message once with its count.
        kinds = Counter(line.split(" - ")[0].strip() for line in errors)
        for msg, n in sorted(kinds.items()):
            print(f"  exiftool (trip folder scan, {n} file(s)): {msg}", file=sys.stderr)
    out = []
    for r in rows:
        rel = os.path.relpath(r["SourceFile"], str(archive_root))
        out.append(ScanRecord(rel=prefix + Path(rel).as_posix(), exif=pexif.normalise(r), serial=_serial(r)))
    return out


def _gps_points(records) -> list:
    points = []
    for r in records:
        lat, lon = r.exif.get("gps_lat"), r.exif.get("gps_lon")
        if isinstance(lat, (int, float)) and isinstance(lon, (int, float)) and _valid_point(lat, lon):
            points.append((float(lat), float(lon)))
    return points


def trip_centroids(archive_root: Path, trips: dict, trip_ids) -> dict:
    """{trip_id: {lat, lon, n}} for the requested trips that have any GPS-bearing file, and
    {lat, lon, n: 0, basis} for one that has none but a stated area (trips.json `area`).

    The returned mapping also carries .scans for assign_locations.
    """
    out = Centroids()
    for tid in sorted(set(trip_ids)):
        records = scan_trip(archive_root, trips[tid].archive_folders)
        out.scans[tid] = records
        pts = _gps_points(records)
        if not pts:
            area = getattr(trips[tid], "area", ())
            if area:  # n 0: no file stands behind the point; the basis says what does
                out[tid] = {"lat": round(area[0], AREA_DECIMALS), "lon": round(area[1], AREA_DECIMALS), "n": 0,
                            "basis": area[2]}
            continue
        out[tid] = {
            "lat": round(statistics.median(p[0] for p in pts), AREA_DECIMALS),
            "lon": round(statistics.median(p[1] for p in pts), AREA_DECIMALS),
            "n": len(pts),
        }
    return out


def centroid_latlon(c: dict) -> dict:
    out = {"lat": c["lat"], "lon": c["lon"], "confidence": "area", "source": "trip-centroid"}
    if "basis" in c:  # a stated area (trips.json `area`), not a median of files
        out["basis"] = c["basis"]
    return out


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


# --- manual locations ---------------------------------------------------------------

DEFAULT_MANUAL_LOCATIONS = Path(__file__).resolve().parent / "config" / "locations.json"
MANUAL_LOCATIONS_ENV = "PHOTO_LOCATIONS"
MANUAL_FIELDS = {"file", "lat", "lon", "from_file", "confidence", "basis", "confirmed_by", "confirmed_on"}


class LocationsError(Exception):
    pass


def load_manual_locations(path=None) -> list:
    """Entries of pipeline/config/locations.json (or PHOTO_LOCATIONS). A missing default file means none."""
    p = Path(path or os.environ.get(MANUAL_LOCATIONS_ENV) or DEFAULT_MANUAL_LOCATIONS)
    if not p.is_file():
        if path or os.environ.get(MANUAL_LOCATIONS_ENV):
            raise LocationsError(f"manual locations file not found: {p}")
        return []
    try:
        doc = json.loads(p.read_text(encoding="utf-8"))
    except json.JSONDecodeError as e:
        raise LocationsError(f"{p} is not valid JSON: {e}")
    entries = doc.get("locations") if isinstance(doc, dict) else None
    if not isinstance(entries, list):
        raise LocationsError(f"{p} must be an object with a 'locations' list")
    for i, e in enumerate(entries):
        at = f"{p} entry {i}"
        if not isinstance(e, dict):
            raise LocationsError(f"{at} is not an object")
        extra = set(e) - MANUAL_FIELDS
        if extra:
            raise LocationsError(f"{at}: unknown field(s) {sorted(extra)}")
        for k in ("file", "confidence", "basis", "confirmed_by", "confirmed_on"):
            if not isinstance(e.get(k), str) or not e[k].strip():
                raise LocationsError(f"{at}: {k} is required")
        if e["confirmed_by"] != "Jack":
            raise LocationsError(f"{at}: confirmed_by must be 'Jack'")
        pinned = "lat" in e or "lon" in e
        if pinned == ("from_file" in e):
            raise LocationsError(f"{at}: give either lat and lon, or from_file (an iPhone photo whose GPS is borrowed)")
        if pinned and not (isinstance(e.get("lat"), (int, float)) and isinstance(e.get("lon"), (int, float))
                           and _valid_point(e["lat"], e["lon"])):
            raise LocationsError(f"{at}: lat and lon must be a valid point")
        # An area (Australia, October 1, 2026): Jack named the place, not the spot; the point is given to
        # two decimals (about half a mile) and shown "area only".
        if pinned and e["confidence"] not in ("verified", "area"):
            raise LocationsError(f"{at}: a pinned point is 'verified' (Jack's statement) or 'area' (the place he named)")
        if not pinned and e["confidence"] != "derived":
            raise LocationsError(f"{at}: a location borrowed from another photo is 'derived'")
    return entries


def apply_manual_locations(assets, centroids, path=None):
    """Jack's pins and borrowings, after assign_locations. Never replaces a file's own GPS."""
    entries = load_manual_locations(path)
    by_file = {a.sel.archive_path: a for a in assets}
    scans = getattr(centroids, "scans", {})
    for e in entries:
        a = by_file.get(e["file"])
        if a is None:
            print(f"manual location: {e['file']} is not selected; skipped")
            continue
        if a.location and a.location.get("source") == "exif":
            raise LocationsError(f"manual location for {e['file']}: the file has its own GPS; a manual entry never replaces it")
        if "from_file" in e:
            fix = next((f for f in iphone_fixes(scans.get(a.trip, [])) if f[3] == e["from_file"]), None)
            if fix is None:
                raise LocationsError(f"manual location for {e['file']}: {e['from_file']} is not an iPhone photo "
                                     f"with GPS and a trustworthy clock in trip {a.trip}'s folders")
            # A stated date (no capture instant) has no meaningful gap to the borrowed photo.
            timed = a.time and a.time.get("basis") != "stated-date"
            delta = int(round((_parse_utc(a.time["corrected_utc"]) - fix[0]).total_seconds())) if timed else None
            a.location = {
                "lat": round(fix[1], SIDECAR_DECIMALS),
                "lon": round(fix[2], SIDECAR_DECIMALS),
                "confidence": "derived",
                "source": "iphone-sidecar",
                "sidecar_asset": fix[3],
                **({"sidecar_delta_s": delta} if delta is not None else {}),
                "basis": e["basis"],
            }
        else:
            area = e["confidence"] == "area"
            a.location = {"lat": round(float(e["lat"]), AREA_DECIMALS) if area else float(e["lat"]),
                          "lon": round(float(e["lon"]), AREA_DECIMALS) if area else float(e["lon"]),
                          "confidence": e["confidence"], "source": "manual", "basis": e["basis"]}
        print(f"manual location: {a.id}: {a.location['confidence']} ({a.location['source']}), {e['basis']}")
