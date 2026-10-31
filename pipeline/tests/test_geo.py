"""End-to-end checks of anchor time correction and GPS sidecar assignment.

Real Nikon D7500 and iPhone files from the private archive's Hallstatt February
folder are copied into a temporary archive with the same layout, their capture
times are rewritten with exiftool to a known plan, and the real CLI
(python -m pipeline) runs against it. Nothing is mocked; the planted times are
the test input, and the assertions are about what the pipeline makes of them.
The private archive itself is only read. Skips visibly without the archive or
exiftool.

Plan (all local times Europe/Vienna, +01:00, the Nikon writes +01:00):

* Three iPhone photos, one per outing: R1 Feb 24 10:00:00, R2 Feb 24 14:00:00,
  R3 Feb 25 11:00:00 (their GPS timestamps are rewritten to agree).
* The Nikon clock is planted SLOW_S = 2850 s (47 min 30 s) slow. Frames at the
  same true instants as R1, R2 and R3 are the three anchors.
* SIDECAR_OK: true time R3 + 570 s -> after correction the nearest iPhone is
  9 min 30 s away -> derived, borrowing R3's GPS.
* NEGATIVE: true time R2 + 660 s -> nearest iPhone 11 min away -> area, never
  derived (the planted negative from the ledger).
* Scenario B drops the R3 outing, so only two anchors exist and no offset can
  be derived. UNCORRECTED sits 2 minutes after R1 on its own camera clock; it
  must still get area, because a ten-minute match on an unverified clock is
  not evidence.
* Manual offsets (T1b) reuse scenario B with a clock-offsets file written to
  the temp dir and passed through PHOTO_CLOCK_OFFSETS: an entry of +2850 s for
  hallstatt-feb / NIKON D7500 stands in for an offset Jack confirmed. The
  planted entry is test input; it says nothing about the real Hallstatt clock.
  Every other run in this file is given no PHOTO_CLOCK_OFFSETS, so it reads the
  shipped file, which has no entries.

G5 adds the trip-folder scan's link and research/ checks. ScanNeverFollowsLinks and
ScanListsWhatExiftoolRecursionListed use generated images only (no archive bytes)
in a temporary archive with its own research/ folder and symlinks; the two CLI
classes reuse scenario A's archive with a linked research/ folder, and with one
iPhone GPS time rewritten to a value too large for a date.
"""

import contextlib
import csv
import io
import json
import os
import shutil
import signal
import stat
import subprocess
import sys
import tempfile
import unittest
from datetime import datetime, timedelta, timezone
from pathlib import Path
from types import SimpleNamespace

from pipeline import geo, paths
from pipeline import time as ptime
from pipeline.validate import validate

ARCHIVE = paths.DEFAULT_ARCHIVE
TRIP_DIR = "By Location/2025 Abroad/Austria - Hallstatt - February"
SRC_NIKON_A = f"{TRIP_DIR}/2025-02-24/DSC_8712__B0E170F9-E136-43F7-B233-CB0F899B61A4.jpg"
SRC_NIKON_B = f"{TRIP_DIR}/2025-02-24/DSC_8740__3F99DF76-6EEF-48FE-84AD-EED0BA8A0C22.jpg"
SRC_IPHONE = {
    "R1": f"{TRIP_DIR}/2025-02-25/IMG_1019__61D5AD5F-544D-402D-82B6-E225337D6EFC.HEIC",
    "R2": f"{TRIP_DIR}/2025-02-25/IMG_1020__BACCE194-C173-4842-A892-0669B6D7D12C.HEIC",
    "R3": f"{TRIP_DIR}/2025-02-25/IMG_0428__14D92E39-9E07-4C3D-ADFB-7FF83FB731B8.jpg",
}
TRUE = {
    "R1": datetime(2025, 2, 24, 10, 0, 0),
    "R2": datetime(2025, 2, 24, 14, 0, 0),
    "R3": datetime(2025, 2, 25, 11, 0, 0),
}
SLOW_S = 2850

HAVE_INPUTS = ARCHIVE.is_dir() and shutil.which("exiftool") and all(
    (ARCHIVE / p).is_file() for p in (SRC_NIKON_A, SRC_NIKON_B, *SRC_IPHONE.values())
)


def exif_time(dt):
    return dt.strftime("%Y:%m:%d %H:%M:%S")


def camera_time(true_local):
    return true_local - timedelta(seconds=SLOW_S)


def plant(src, dest, local, gps_utc=None):
    dest.parent.mkdir(parents=True, exist_ok=True)
    shutil.copy2(ARCHIVE / src, dest)
    args = ["exiftool", "-overwrite_original", "-P",
            f"-ExifIFD:DateTimeOriginal={exif_time(local)}", "-ExifIFD:SubSecTimeOriginal=00",
            "-ExifIFD:OffsetTimeOriginal=+01:00"]
    if gps_utc is not None:
        args += [f"-GPS:GPSDateStamp={gps_utc.strftime('%Y:%m:%d')}", f"-GPS:GPSTimeStamp={gps_utc.strftime('%H:%M:%S')}"]
    subprocess.run(args + [str(dest)], check=True, capture_output=True, text=True)


def read_back(path):
    out = subprocess.run(["exiftool", "-j", "-n", "-G1", "-ExifIFD:DateTimeOriginal", "-GPS:GPSTimeStamp",
                          "-Composite:GPSLatitude", "-Composite:GPSLongitude", str(path)],
                         capture_output=True, text=True, check=True)
    return json.loads(out.stdout)[0]


def build_archive(root: Path, with_r3: bool):
    """Returns {name: archive-relative path} for every planted file."""
    rel = {}

    def put(name, src, local, iphone=False, day="2025-02-24"):
        suffix = Path(src).suffix
        r = f"{TRIP_DIR}/{day}/{name}{suffix}"
        plant(src, root / r, local, gps_utc=(local - timedelta(hours=1)) if iphone else None)
        rel[name] = r

    put("R1", SRC_IPHONE["R1"], TRUE["R1"], iphone=True)
    put("R2", SRC_IPHONE["R2"], TRUE["R2"], iphone=True)
    put("A1", SRC_NIKON_A, camera_time(TRUE["R1"]))
    put("A2", SRC_NIKON_B, camera_time(TRUE["R2"]))
    put("NEGATIVE", SRC_NIKON_A, camera_time(TRUE["R2"] + timedelta(seconds=660)))
    if with_r3:
        put("R3", SRC_IPHONE["R3"], TRUE["R3"], iphone=True, day="2025-02-25")
        put("A3", SRC_NIKON_B, camera_time(TRUE["R3"]), day="2025-02-25")
        put("SIDECAR_OK", SRC_NIKON_A, camera_time(TRUE["R3"] + timedelta(seconds=570)), day="2025-02-25")
    else:
        # On its own (uncorrected) clock this frame is 2 minutes after R1.
        put("UNCORRECTED", SRC_NIKON_B, TRUE["R1"] + timedelta(seconds=120))
    return rel


def run_pipeline(tmp: Path, selected, out="out", offsets=None):
    """offsets: a clock-offsets file for PHOTO_CLOCK_OFFSETS; None reads the shipped file."""
    with open(tmp / "selection.csv", "w", newline="") as f:
        w = csv.writer(f)
        w.writerow(["archive_path", "trip", "place", "title"])
        for r in selected:
            w.writerow([r, "hallstatt-feb", "Hallstatt", ""])
    cmd = [
        sys.executable, "-m", "pipeline",
        "--archive", str(tmp / "archive"),
        "--selection", str(tmp / "selection.csv"),
        "--content-out", str(tmp / out / "content.json"),
        "--review-out", str(tmp / out / "review.csv"),
        "--renditions-dir", str(tmp / out / "photos"),
        "--cache-dir", str(tmp / "cache"),
        "--widths", "480",
    ]
    env = {k: v for k, v in os.environ.items() if k != "PHOTO_CLOCK_OFFSETS"}
    env["PYTHONPATH"] = str(paths.REPO_ROOT)
    if offsets is not None:
        env["PHOTO_CLOCK_OFFSETS"] = str(offsets)
    return subprocess.run(cmd, cwd=paths.REPO_ROOT, capture_output=True, text=True, env=env)


@unittest.skipUnless(HAVE_INPUTS, "private archive or exiftool not available on this machine")
class AnchoredTrip(unittest.TestCase):
    """Scenario A: three anchors in three outings; an offset is derived."""

    @classmethod
    def setUpClass(cls):
        cls.tmp = Path(tempfile.mkdtemp(prefix="t1-anchored-"))
        cls.rel = build_archive(cls.tmp / "archive", with_r3=True)
        # Only three Nikon frames are selected; A2, A3 and the iPhones are folder context.
        cls.proc = run_pipeline(cls.tmp, [cls.rel["A1"], cls.rel["NEGATIVE"], cls.rel["SIDECAR_OK"]])
        path = cls.tmp / "out" / "content.json"
        cls.doc = json.loads(path.read_text()) if path.exists() else None
        cls.by = {name: p for name, r in cls.rel.items() for p in (cls.doc or {}).get("photos", []) if p["file"] == r}
        cls.fixes = {k: read_back(cls.tmp / "archive" / cls.rel[k]) for k in ("R1", "R2", "R3")}

    @classmethod
    def tearDownClass(cls):
        shutil.rmtree(cls.tmp, ignore_errors=True)

    def test_00_plant_reads_back(self):
        self.assertEqual(read_back(self.tmp / "archive" / self.rel["A1"])["ExifIFD:DateTimeOriginal"], "2025:02:24 09:12:30")
        self.assertEqual(self.fixes["R2"]["ExifIFD:DateTimeOriginal"], "2025:02:24 14:00:00")
        self.assertEqual(self.fixes["R2"]["GPS:GPSTimeStamp"], "13:00:00")
        self.assertIn("Composite:GPSLatitude", self.fixes["R3"])

    def test_01_run_succeeds_and_validates(self):
        self.assertEqual(self.proc.returncode, 0, msg=self.proc.stdout + self.proc.stderr)
        self.assertEqual(validate(self.doc, paths.DEFAULT_SCHEMA, self.tmp / "out" / "photos"), [])

    def test_02_anchor_count_and_median_delta_are_printed(self):
        self.assertIn(
            "time anchors hallstatt-feb / NIKON D7500: 5 camera frame(s) in 5 shot(s), 3 iPhone photo(s) in 3 shot(s); "
            "offset derived from 3 anchor(s) in 3 session(s)", self.proc.stdout)
        self.assertIn("median camera-minus-iPhone delta -47m30s (-2850 s); applied +2850 s", self.proc.stdout)

    def test_03_offset_applied_to_every_selected_frame(self):
        for name in ("A1", "NEGATIVE", "SIDECAR_OK"):
            t = self.by[name]["time"]
            self.assertEqual(t["correction_source"], "iphone-anchor", name)
            self.assertEqual(t["offset_applied_s"], SLOW_S, name)
            self.assertEqual((t["anchor_count"], t["anchor_sessions"], t["anchor_median_delta_s"]), (3, 3, -SLOW_S))
        self.assertEqual(self.by["A1"]["time"]["camera_local"], "2025:02:24 09:12:30")
        self.assertEqual(self.by["A1"]["time"]["corrected_local"], "2025-02-24T10:00:00+01:00")
        self.assertEqual(self.by["A1"]["time"]["corrected_utc"], "2025-02-24T09:00:00Z")

    def test_04_anchor_frame_borrows_its_iphone_gps(self):
        loc = self.by["A1"]["location"]
        self.assertEqual((loc["confidence"], loc["source"]), ("derived", "iphone-sidecar"))
        self.assertEqual(loc["sidecar_asset"], self.rel["R1"])
        self.assertEqual(loc["sidecar_delta_s"], 0)
        self.assertAlmostEqual(loc["lat"], self.fixes["R1"]["Composite:GPSLatitude"], places=5)
        self.assertAlmostEqual(loc["lon"], self.fixes["R1"]["Composite:GPSLongitude"], places=5)

    def test_05_nine_and_a_half_minutes_is_derived(self):
        loc = self.by["SIDECAR_OK"]["location"]
        self.assertEqual((loc["confidence"], loc["source"]), ("derived", "iphone-sidecar"))
        self.assertEqual(loc["sidecar_asset"], self.rel["R3"])
        self.assertEqual(loc["sidecar_delta_s"], 570)

    def test_06_planted_negative_eleven_minutes_is_area_never_derived(self):
        p = self.by["NEGATIVE"]
        self.assertEqual(p["time"]["corrected_local"], "2025-02-24T14:11:00+01:00")
        self.assertEqual(p["location"]["confidence"], "area")
        self.assertEqual(p["location"]["source"], "trip-centroid")
        self.assertNotIn("sidecar_asset", p["location"])

    def test_07_every_nikon_photo_has_source_and_confidence(self):
        for p in self.doc["photos"]:
            self.assertIn(p["location"]["source"], ("exif", "iphone-sidecar", "trip-centroid", "manual", "plate-solve"))
            self.assertIn(p["location"]["confidence"], ("verified", "derived", "area", "unknown"))


@unittest.skipUnless(HAVE_INPUTS, "private archive or exiftool not available on this machine")
class UnanchoredTrip(unittest.TestCase):
    """Scenario B: two anchors only; no offset, and an uncorrected clock never borrows GPS."""

    @classmethod
    def setUpClass(cls):
        cls.tmp = Path(tempfile.mkdtemp(prefix="t1-unanchored-"))
        cls.rel = build_archive(cls.tmp / "archive", with_r3=False)
        cls.proc = run_pipeline(cls.tmp, [cls.rel["A1"], cls.rel["UNCORRECTED"]])
        path = cls.tmp / "out" / "content.json"
        cls.doc = json.loads(path.read_text()) if path.exists() else None
        cls.by = {name: p for name, r in cls.rel.items() for p in (cls.doc or {}).get("photos", []) if p["file"] == r}

    @classmethod
    def tearDownClass(cls):
        shutil.rmtree(cls.tmp, ignore_errors=True)

    def test_01_run_succeeds_and_validates(self):
        self.assertEqual(self.proc.returncode, 0, msg=self.proc.stdout + self.proc.stderr)
        self.assertEqual(validate(self.doc, paths.DEFAULT_SCHEMA, self.tmp / "out" / "photos"), [])

    def test_02_no_offset_and_the_reason_is_printed(self):
        self.assertIn("time anchors hallstatt-feb / NIKON D7500:", self.proc.stdout)
        self.assertIn("no offset: best hypothesis -47m30s has 2 anchor(s) in 2 session(s)", self.proc.stdout)
        for name in ("A1", "UNCORRECTED"):
            t = self.by[name]["time"]
            self.assertEqual(t["correction_source"], "none")
            self.assertEqual(t["offset_applied_s"], 0)
            self.assertEqual(t["anchor_status"], "insufficient")

    def test_03_uncorrected_clock_two_minutes_from_an_iphone_is_still_area(self):
        p = self.by["UNCORRECTED"]
        self.assertEqual(p["time"]["corrected_local"], "2025-02-24T10:02:00+01:00")  # 2 min after R1, uncorrected
        self.assertEqual(p["location"]["confidence"], "area")
        self.assertEqual(p["location"]["source"], "trip-centroid")


def entry(trip="hallstatt-feb", offset=SLOW_S):
    return {"trip": trip, "model": "NIKON D7500", "offset_applied_s": offset,
            "basis": "planted test entry", "confirmed_by": "Jack", "confirmed_on": "2026-09-29"}


@unittest.skipUnless(HAVE_INPUTS, "private archive or exiftool not available on this machine")
class ManualOffsetFile(unittest.TestCase):
    """Scenario B with manual offsets: shipped (empty), an empty file, a planted entry,
    an entry for another trip, and a refused entry, each through the real CLI."""

    @classmethod
    def setUpClass(cls):
        cls.tmp = Path(tempfile.mkdtemp(prefix="t1b-manual-"))
        cls.rel = build_archive(cls.tmp / "archive", with_r3=False)
        cls.selected = [cls.rel["A1"], cls.rel["UNCORRECTED"], cls.rel["NEGATIVE"]]
        files = {
            "empty": {"offsets": []},
            "manual": {"offsets": [entry()]},
            "other": {"offsets": [entry(trip="hallstatt-apr")]},
            "refused": {"offsets": [dict(entry(), confirmed_by="pipeline")]},
        }
        cls.proc, cls.doc, cls.by = {}, {}, {}
        for name in ("shipped", *files):
            offsets = None
            if name in files:
                offsets = cls.tmp / f"{name}.json"
                offsets.write_text(json.dumps(files[name]), encoding="utf-8")
            cls.proc[name] = run_pipeline(cls.tmp, cls.selected, out=f"out-{name}", offsets=offsets)
            path = cls.tmp / f"out-{name}" / "content.json"
            cls.doc[name] = json.loads(path.read_text()) if path.exists() else None
            cls.by[name] = {n: p for n, r in cls.rel.items() for p in (cls.doc[name] or {}).get("photos", [])
                            if p["file"] == r}

    @classmethod
    def tearDownClass(cls):
        shutil.rmtree(cls.tmp, ignore_errors=True)

    @staticmethod
    def photos(doc):
        return [{k: v for k, v in p.items() if k != "renditions"} for p in doc["photos"]]

    def test_01_shipped_and_empty_files_change_nothing(self):
        for name in ("shipped", "empty", "other"):
            self.assertEqual(self.proc[name].returncode, 0, msg=name + self.proc[name].stdout + self.proc[name].stderr)
            self.assertNotIn("time manual hallstatt-feb", self.proc[name].stdout, name)
            for n in ("A1", "UNCORRECTED", "NEGATIVE"):
                t, loc = self.by[name][n]["time"], self.by[name][n]["location"]
                self.assertEqual((t["correction_source"], t["offset_applied_s"], t["anchor_status"]),
                                 ("none", 0, "insufficient"), f"{name} {n}")
                self.assertEqual((loc["confidence"], loc["source"]), ("area", "trip-centroid"), f"{name} {n}")
        # The shipped file holds Jack's confirmations for other trips (hallstatt-apr, australia), none for
        # hallstatt-feb, so it changes nothing here and says that each of its entries matched no selected frame.
        shipped = json.loads((paths.PIPELINE_DIR / "config" / "clock-offsets.json").read_text())["offsets"]
        self.assertNotIn("hallstatt-feb", [e["trip"] for e in shipped])
        n = len(shipped)
        self.assertIn(f"clock offsets: {n} manual entr{'y' if n == 1 else 'ies'} in", self.proc["shipped"].stdout)
        for e in shipped:
            self.assertIn(f"time manual {e['trip']} / {e['model']}: matched no selected frame", self.proc["shipped"].stdout)
        self.assertEqual(self.photos(self.doc["empty"]), self.photos(self.doc["shipped"]))
        self.assertEqual(self.photos(self.doc["other"]), self.photos(self.doc["shipped"]))
        self.assertIn("time manual hallstatt-apr / NIKON D7500: matched no selected frame", self.proc["other"].stdout)

    def test_02_manual_entry_applies_and_both_results_are_printed(self):
        proc = self.proc["manual"]
        self.assertEqual(proc.returncode, 0, msg=proc.stdout + proc.stderr)
        self.assertEqual(validate(self.doc["manual"], paths.DEFAULT_SCHEMA, self.tmp / "out-manual" / "photos"), [])
        self.assertIn("clock offsets: 1 manual entry in", proc.stdout)
        self.assertIn("no offset: best hypothesis -47m30s has 2 anchor(s) in 2 session(s)", proc.stdout)
        self.assertIn("time manual hallstatt-feb / NIKON D7500: offset_applied_s +2850 s (+47m30s) confirmed by Jack",
                      proc.stdout)
        for n in ("A1", "UNCORRECTED", "NEGATIVE"):
            t = self.by["manual"][n]["time"]
            self.assertEqual((t["correction_source"], t["offset_applied_s"]), ("manual", SLOW_S), n)
            self.assertEqual(t["anchor_status"], "insufficient", n)
            self.assertEqual(t["manual_basis"], "planted test entry", n)
        self.assertEqual(self.by["manual"]["A1"]["time"]["corrected_local"], "2025-02-24T10:00:00+01:00")

    def test_03_manual_clock_borrows_gps_within_ten_minutes(self):
        loc = self.by["manual"]["A1"]["location"]
        self.assertEqual((loc["confidence"], loc["source"], loc["sidecar_delta_s"]), ("derived", "iphone-sidecar", 0))
        self.assertEqual(loc["sidecar_asset"], self.rel["R1"])

    def test_04_planted_negative_no_iphone_within_ten_minutes_is_area(self):
        # NEGATIVE is 11 min after R2 once corrected. UNCORRECTED was 2 min after R1 on
        # its own clock; corrected it is 49 min 30 s after R1 and far from R2.
        self.assertEqual(self.by["manual"]["NEGATIVE"]["time"]["corrected_local"], "2025-02-24T14:11:00+01:00")
        self.assertEqual(self.by["manual"]["UNCORRECTED"]["time"]["corrected_local"], "2025-02-24T10:49:30+01:00")
        for n in ("NEGATIVE", "UNCORRECTED"):
            loc = self.by["manual"][n]["location"]
            self.assertEqual((loc["confidence"], loc["source"]), ("area", "trip-centroid"), n)
            self.assertNotIn("sidecar_asset", loc)

    def test_05_refused_entry_fails_the_run_and_writes_nothing(self):
        proc = self.proc["refused"]
        self.assertEqual(proc.returncode, 1, msg=proc.stdout + proc.stderr)
        self.assertIn("confirmed_by must be 'Jack'", proc.stderr)
        self.assertIsNone(self.doc["refused"])


# ---------------------------------------------------------------- G5: the trip-folder scan and links

HAVE_EXIFTOOL = shutil.which("exiftool") is not None
FAR = (10.0, 10.0)  # the planted research/ files' GPS: far from every trip, so a leak moves the centroid


def generated_jpeg(path: Path, rgb, gps=None):
    """A small generated image (no archive bytes), with GPS written by exiftool when given."""
    from PIL import Image

    path.parent.mkdir(parents=True, exist_ok=True)
    fmt = {".png": "PNG", ".tif": "TIFF", ".tiff": "TIFF"}.get(path.suffix.lower(), "JPEG")
    Image.new("RGB", (32, 24), rgb).save(path, format=fmt)
    if gps is not None:
        lat, lon = gps
        subprocess.run(["exiftool", "-overwrite_original", f"-GPSLatitude={abs(lat)}", f"-GPSLatitudeRef={'N' if lat >= 0 else 'S'}",
                        f"-GPSLongitude={abs(lon)}", f"-GPSLongitudeRef={'E' if lon >= 0 else 'W'}", str(path)],
                       check=True, capture_output=True, text=True)


def scan_capturing_stderr(archive, folders):
    buf = io.StringIO()
    with contextlib.redirect_stderr(buf):
        records = geo.scan_trip(archive, folders)
    return records, buf.getvalue()


@unittest.skipUnless(HAVE_EXIFTOOL, "exiftool not available on this machine")
class ScanNeverFollowsLinks(unittest.TestCase):
    """geo.scan_trip on a synthetic archive (generated images only). The archive has its own
    research/ folder, and the trip folder holds a linked folder and a linked file into it, a
    linked folder and a linked file out of the archive, and a real folder named Research.
    The scan reads none of them: before G5, `exiftool -r` descended the linked folders and
    read the linked files, so the research/ files' GPS moved the trip centroid."""

    TRIP = "By Location/Trip"
    OWN = {"By Location/Trip/own-1.jpg": (47.56, 13.65), "By Location/Trip/day/own-2.jpg": (47.58, 13.67)}

    @classmethod
    def setUpClass(cls):
        cls.tmp = Path(tempfile.mkdtemp(prefix="g5-scan-"))
        cls.arch = arch = cls.tmp / "archive"
        for rel, gps in cls.OWN.items():
            generated_jpeg(arch / rel, (40, 60, 80), gps)
        cls.planted = [arch / "research" / "far-1.jpg", arch / "research" / "far-2.jpg",
                       arch / "research" / "deeper" / "far-3.jpg", arch / cls.TRIP / "Research" / "nested.jpg",
                       cls.tmp / "outside" / "out-1.jpg", cls.tmp / "outside" / "out-2.jpg"]
        for p in cls.planted:
            generated_jpeg(p, (200, 30, 30), FAR)
        os.symlink("../../../research", arch / cls.TRIP / "day" / "linked")
        os.symlink("../../research/far-1.jpg", arch / cls.TRIP / "alias.jpg")
        os.symlink(str(cls.tmp / "outside"), arch / cls.TRIP / "elsewhere")
        os.symlink(str(cls.tmp / "outside" / "out-1.jpg"), arch / cls.TRIP / "out-alias.jpg")
        os.symlink("../research", arch / "By Location" / "LinkedTrip")

    @classmethod
    def tearDownClass(cls):
        for p in cls.planted:
            os.chmod(p, 0o644)
        shutil.rmtree(cls.tmp, ignore_errors=True)

    def test_1_only_the_trip_folders_own_files_are_scanned(self):
        records, err = scan_capturing_stderr(self.arch, [self.TRIP])
        self.assertEqual(sorted(r.rel for r in records), sorted(self.OWN))
        self.assertEqual({r.rel: (round(r.exif["gps_lat"], 6), round(r.exif["gps_lon"], 6)) for r in records}, self.OWN)
        for rel, why in [("By Location/Trip/day/linked", "a symlink"), ("By Location/Trip/alias.jpg", "a symlink"),
                         ("By Location/Trip/elsewhere", "a symlink"), ("By Location/Trip/out-alias.jpg", "a symlink"),
                         ("By Location/Trip/Research", "a research/ folder")]:
            self.assertIn(f"trip folder scan: skipped {rel} ({why}", err)
        self.assertNotIn("exiftool (trip folder scan", err)

    def test_2_the_trip_centroid_is_the_trip_folders_own(self):
        trips = {"t": SimpleNamespace(archive_folders=(self.TRIP,))}
        with contextlib.redirect_stderr(io.StringIO()):
            c = geo.trip_centroids(self.arch, trips, ["t"])
        self.assertEqual(c["t"], {"lat": 47.57, "lon": 13.66, "n": 2})

    def test_3_a_trip_folder_that_is_itself_a_link_is_not_scanned(self):
        records, err = scan_capturing_stderr(self.arch, ["By Location/LinkedTrip", "By Location/LinkedTrip/deeper"])
        self.assertEqual(records, [])
        self.assertIn("trip folder scan: skipped By Location/LinkedTrip (reached through a symlink", err)
        self.assertIn("trip folder scan: skipped By Location/LinkedTrip/deeper (reached through a symlink", err)

    def test_4_planted_negative_no_linked_or_research_file_is_even_opened(self):
        # Unreadable planted files: exiftool reports any it tries to open (control below), and
        # the scan prints every exiftool message on stderr. The scan must print none.
        for p in self.planted:
            os.chmod(p, 0)
        try:
            # Asked for tags, as the scan asks, exiftool reports an unreadable file on stderr.
            control = subprocess.run(["exiftool", "-j", "-n", "-G1", "-q", "-DateTimeOriginal", str(self.planted[0])],
                                     capture_output=True, text=True)
            self.assertIn("Error opening file", control.stderr)
            records, err = scan_capturing_stderr(self.arch, [self.TRIP, "By Location/LinkedTrip"])
        finally:
            for p in self.planted:
                os.chmod(p, 0o644)
        self.assertEqual(sorted(r.rel for r in records), sorted(self.OWN))
        self.assertNotIn("exiftool (trip folder scan", err)
        self.assertNotIn("Error", err)

    def test_5_folders_that_enclose_the_archive_root_skip_its_research_folder(self):
        # G2's verifier: `.`, `By Location/..` and an absolute path to the archive pass load_trips'
        # lexical check, and `exiftool -r` then read the root research/ folder.
        for folder in (".", "By Location/..", str(self.arch.resolve())):
            records, err = scan_capturing_stderr(self.arch, [folder])
            files = sorted(Path(r.rel).name for r in records)
            self.assertEqual(files, ["own-1.jpg", "own-2.jpg"], folder)
            self.assertIn("research (a research/ folder", err, folder)


@unittest.skipUnless(HAVE_EXIFTOOL, "exiftool not available on this machine")
class ScanHonoursTheResearchGuard(unittest.TestCase):
    """The archive's research/ folder is itself a link to a folder with another name outside the
    archive (G2's link-out case), and a trip folder is given as a path that encloses that folder
    without passing through any link. Only config.research_reach's identity test recognises it;
    the scan applies it to the trip folder, to every folder it would enter and to every file."""

    @classmethod
    def setUpClass(cls):
        cls.tmp = Path(tempfile.mkdtemp(prefix="g5-scan-guard-"))
        cls.arch = cls.tmp / "archive"
        (cls.arch / "By Location").mkdir(parents=True)
        outside = cls.tmp / "shelf"
        generated_jpeg(outside / "own.jpg", (40, 60, 80), (47.56, 13.65))
        cls.notes = outside / "private-notes"
        cls.planted = [cls.notes / "far-1.jpg", cls.notes / "inner" / "far-2.jpg"]
        for p in cls.planted:
            generated_jpeg(p, (200, 30, 30), FAR)
        os.symlink("../shelf/private-notes", cls.arch / "research")

    @classmethod
    def tearDownClass(cls):
        os.chmod(cls.notes, 0o755)
        shutil.rmtree(cls.tmp, ignore_errors=True)

    def test_1_the_folder_that_is_research_is_not_entered(self):
        records, err = scan_capturing_stderr(self.arch, ["../shelf"])
        self.assertEqual([r.rel for r in records], ["../shelf/own.jpg"])
        self.assertIn("trip folder scan: skipped ../shelf/private-notes (reaches the archive's research/ folder", err)

    def test_2_a_trip_folder_that_is_research_is_not_scanned(self):
        records, err = scan_capturing_stderr(self.arch, ["../shelf/private-notes", "../shelf/private-notes/inner"])
        self.assertEqual(records, [])
        self.assertIn("trip folder scan: skipped ../shelf/private-notes (reaches the archive's research/ folder", err)
        self.assertIn("trip folder scan: skipped ../shelf/private-notes/inner (reaches the archive's research/ folder", err)

    def test_3_planted_negative_the_research_folder_is_not_even_listed(self):
        # With the folder unlistable, any attempt to walk into it is reported ("cannot be listed"),
        # and exiftool reports any file it tries to open. Neither may appear.
        os.chmod(self.notes, 0)
        try:
            with self.assertRaises(PermissionError):
                os.listdir(self.notes)
            records, err = scan_capturing_stderr(self.arch, ["../shelf"])
        finally:
            os.chmod(self.notes, 0o755)
        self.assertEqual([r.rel for r in records], ["../shelf/own.jpg"])
        self.assertNotIn("cannot be listed", err)
        self.assertNotIn("exiftool (trip folder scan", err)


@unittest.skipUnless(HAVE_EXIFTOOL, "exiftool not available on this machine")
class ScanListsWhatExiftoolRecursionListed(unittest.TestCase):
    """On a folder without links the scan reads the same files `exiftool -r -ext ...` (the scan
    before G5) did: hidden files yes, hidden folders no, extensions in any case, nothing else."""

    def test_same_files_as_exiftool_recursion(self):
        tmp = Path(tempfile.mkdtemp(prefix="g5-scan-set-"))
        try:
            top = tmp / "archive" / "Top"
            for rel in ["a.jpg", "B.JPG", ".dot.jpg", "._appledouble.jpg", "sub/c.jpeg", "Sub2/e.Jpg", "Sub2/deep/f.TIFF",
                        ".hidden-dir/d.jpg", "noext", "g.txt", "h.jpg.bak", "i.png", "space name/j.jpg", "Torneträsk/k.jpg"]:
                generated_jpeg(top / rel, (90, 90, 90))
            cmd = ["exiftool", "-j", "-n", "-G1", "-q", "-r", "-charset", "filename=utf8"]
            for e in geo.IMAGE_EXTS:
                cmd += ["-ext", e]
            old = subprocess.run(cmd + ["-FileName", str(top)], capture_output=True, text=True)
            want = sorted(Path(os.path.relpath(r["SourceFile"], str(tmp / "archive"))).as_posix() for r in json.loads(old.stdout))
            records, err = scan_capturing_stderr(tmp / "archive", ["Top"])
            self.assertEqual(sorted(r.rel for r in records), want)
            self.assertEqual(len(want), 10)  # the jpg/jpeg/png/tiff files outside .hidden-dir
            self.assertEqual(err, "")
        finally:
            shutil.rmtree(tmp, ignore_errors=True)


@unittest.skipUnless(HAVE_EXIFTOOL, "exiftool not available on this machine")
class ScanSkipsNonRegularFiles(unittest.TestCase):
    """G7 (the G5 verifier's finding 2): a FIFO named like an image in a trip folder. exiftool
    blocks opening a FIFO that has no writer, so a scan that passed it on would never return
    (`exiftool -r` before G5 hung the same way). The scan runs in a child process under a
    timeout, on a temporary archive of generated images, and must skip the FIFO with a notice
    and return the folder's own image."""

    TIMEOUT_S = 60

    def test_a_fifo_named_jpg_is_skipped_with_a_notice_instead_of_hanging_the_scan(self):
        tmp = Path(tempfile.mkdtemp(prefix="g7-scan-fifo-"))
        try:
            arch = tmp / "archive"
            generated_jpeg(arch / "By Location" / "Trip" / "own.jpg", (40, 60, 80), (47.56, 13.65))
            fifo = arch / "By Location" / "Trip" / "day" / "fifo.jpg"
            fifo.parent.mkdir(parents=True)
            os.mkfifo(fifo)
            self.assertTrue(stat.S_ISFIFO(os.lstat(fifo).st_mode))
            code = ("import json, sys; from pathlib import Path; from pipeline import geo; "
                    "print(json.dumps(sorted(r.rel for r in geo.scan_trip(Path(sys.argv[1]), ['By Location/Trip']))))")
            proc = subprocess.Popen([sys.executable, "-c", code, str(arch)], cwd=paths.REPO_ROOT,
                                    env=dict(os.environ, PYTHONPATH=str(paths.REPO_ROOT)), stdout=subprocess.PIPE,
                                    stderr=subprocess.PIPE, text=True, start_new_session=True)
            try:
                out, err = proc.communicate(timeout=self.TIMEOUT_S)
            except subprocess.TimeoutExpired:
                os.killpg(proc.pid, signal.SIGKILL)  # the child and the exiftool it started
                proc.communicate()
                self.fail(f"geo.scan_trip did not return within {self.TIMEOUT_S} s: the FIFO was passed on to be read")
            self.assertEqual(proc.returncode, 0, err)
            self.assertEqual(json.loads(out), ["By Location/Trip/own.jpg"])
            self.assertIn("trip folder scan: skipped By Location/Trip/day/fifo.jpg (not a regular file)", err)
            self.assertNotIn("exiftool (trip folder scan", err)
        finally:
            shutil.rmtree(tmp, ignore_errors=True)


@unittest.skipUnless(HAVE_INPUTS, "private archive or exiftool not available on this machine")
class LinkedResearchThroughTheCli(unittest.TestCase):
    """G5 planted negative through the real CLI: scenario A's archive (real Hallstatt February
    files, planted times) plus the archive's own research/ folder of generated images with GPS
    far away, reached from the trip folder by a linked folder and a linked file. The run reads
    neither: the centroid is the trip's own, the anchor result is scenario A's, and nothing in
    the outputs names a research/ path."""

    @classmethod
    def setUpClass(cls):
        cls.tmp = Path(tempfile.mkdtemp(prefix="g5-cli-links-"))
        arch = cls.tmp / "archive"
        cls.rel = build_archive(arch, with_r3=True)
        for i in range(5):
            generated_jpeg(arch / "research" / f"far-{i}.jpg", (200, 30, 30), FAR)
        os.symlink("../../../../research", arch / TRIP_DIR / "2025-02-24" / "linked")
        os.symlink("../../../../research/far-0.jpg", arch / TRIP_DIR / "2025-02-24" / "alias.jpg")
        cls.proc = run_pipeline(cls.tmp, [cls.rel["A1"], cls.rel["NEGATIVE"], cls.rel["SIDECAR_OK"]])
        path = cls.tmp / "out" / "content.json"
        cls.text = path.read_text() if path.exists() else ""
        cls.doc = json.loads(cls.text) if cls.text else None
        cls.fixes = [read_back(arch / cls.rel[k]) for k in ("R1", "R2", "R3")]

    @classmethod
    def tearDownClass(cls):
        shutil.rmtree(cls.tmp, ignore_errors=True)

    def test_1_run_succeeds_and_names_what_it_skipped(self):
        self.assertEqual(self.proc.returncode, 0, msg=self.proc.stdout + self.proc.stderr)
        self.assertEqual(validate(self.doc, paths.DEFAULT_SCHEMA, self.tmp / "out" / "photos"), [])
        self.assertIn(f"trip folder scan: skipped {TRIP_DIR}/2025-02-24/linked (a symlink", self.proc.stderr)
        self.assertIn(f"trip folder scan: skipped {TRIP_DIR}/2025-02-24/alias.jpg (a symlink", self.proc.stderr)

    def test_2_centroid_is_the_trip_folders_own(self):
        import statistics
        lat = round(statistics.median(f["Composite:GPSLatitude"] for f in self.fixes), 2)
        lon = round(statistics.median(f["Composite:GPSLongitude"] for f in self.fixes), 2)
        [trip] = self.doc["trips"]
        self.assertEqual((trip["centroid"]["lat"], trip["centroid"]["lon"]), (lat, lon))
        self.assertNotEqual((lat, lon), FAR)

    def test_3_anchor_result_is_scenario_as(self):
        self.assertIn(
            "time anchors hallstatt-feb / NIKON D7500: 5 camera frame(s) in 5 shot(s), 3 iPhone photo(s) in 3 shot(s); "
            "offset derived from 3 anchor(s) in 3 session(s)", self.proc.stdout)

    def test_4_no_output_names_a_research_path(self):
        for name in ("linked", "alias.jpg", "far-", "research/"):
            self.assertNotIn(name, self.text)
            self.assertNotIn(name, (self.tmp / "out" / "review.csv").read_text())


@unittest.skipUnless(HAVE_INPUTS, "private archive or exiftool not available on this machine")
class GpsTimeTooLargeThroughTheCli(unittest.TestCase):
    """G5 planted negative through the real CLI: scenario A, with R2's GPS time rewritten by
    exiftool to the rational 99999999/1 hours (read back as 99999999:00:00). Before G5 the
    anchor search's reference check raised OverflowError and the run exited 1. Now that GPS
    time is unparseable, so R2 counts as a reference on its own clock, as T1's rule does for
    any GPS time that does not parse, and the run derives scenario A's offset unchanged."""

    @classmethod
    def setUpClass(cls):
        cls.tmp = Path(tempfile.mkdtemp(prefix="g5-cli-gps-"))
        arch = cls.tmp / "archive"
        cls.rel = build_archive(arch, with_r3=True)
        subprocess.run(["exiftool", "-overwrite_original", "-P", "-GPS:GPSTimeStamp#=99999999 0 0", str(arch / cls.rel["R2"])],
                       check=True, capture_output=True, text=True)
        cls.readback = read_back(arch / cls.rel["R2"])
        with contextlib.redirect_stderr(io.StringIO()):
            cls.scan = {r.rel: r for r in geo.scan_trip(arch, [TRIP_DIR])}
        cls.proc = run_pipeline(cls.tmp, [cls.rel["A1"], cls.rel["NEGATIVE"], cls.rel["SIDECAR_OK"]])
        path = cls.tmp / "out" / "content.json"
        cls.doc = json.loads(path.read_text()) if path.exists() else None
        cls.by = {name: p for name, r in cls.rel.items() for p in (cls.doc or {}).get("photos", []) if p["file"] == r}

    @classmethod
    def tearDownClass(cls):
        shutil.rmtree(cls.tmp, ignore_errors=True)

    def test_1_the_planted_value_reads_back_and_is_unparseable(self):
        self.assertEqual(self.readback["GPS:GPSTimeStamp"], "99999999:00:00")
        exif = self.scan[self.rel["R2"]].exif
        self.assertEqual(exif["gps_timestamp"], "99999999:00:00")
        self.assertIsNone(ptime._gps_utc(exif))
        self.assertEqual(ptime.iphone_utc(exif), datetime(2025, 2, 24, 13, 0, 0, tzinfo=timezone.utc))
        self.assertEqual(ptime.gps_clock(exif), ("unparseable", None))

    def test_2_run_succeeds_with_scenario_as_offset(self):
        self.assertEqual(self.proc.returncode, 0, msg=self.proc.stdout + self.proc.stderr)
        self.assertNotIn("Traceback", self.proc.stderr)
        self.assertEqual(validate(self.doc, paths.DEFAULT_SCHEMA, self.tmp / "out" / "photos"), [])
        self.assertIn(
            "time anchors hallstatt-feb / NIKON D7500: 5 camera frame(s) in 5 shot(s), 3 iPhone photo(s) in 3 shot(s); "
            "offset derived from 3 anchor(s) in 3 session(s)", self.proc.stdout)
        self.assertIn("median camera-minus-iPhone delta -47m30s (-2850 s); applied +2850 s", self.proc.stdout)
        for name in ("A1", "NEGATIVE", "SIDECAR_OK"):
            t = self.by[name]["time"]
            self.assertEqual((t["correction_source"], t["offset_applied_s"]), ("iphone-anchor", SLOW_S), name)


if __name__ == "__main__":
    unittest.main()
