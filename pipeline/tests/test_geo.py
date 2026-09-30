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
"""

import csv
import json
import os
import shutil
import subprocess
import sys
import tempfile
import unittest
from datetime import datetime, timedelta
from pathlib import Path

from pipeline import paths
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
        self.assertIn("clock offsets: 0 manual entries in", self.proc["shipped"].stdout)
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


if __name__ == "__main__":
    unittest.main()
