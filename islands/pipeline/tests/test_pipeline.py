"""End-to-end and unit checks for the T0 pipeline.

The end-to-end tests copy four real files from the private archive into a
temporary archive with the same folder layout, damage the capture date of two
copies with exiftool, and run the real CLI (python -m pipeline) against it.
Nothing is mocked. The private archive itself is only read. The tests skip,
visibly, when the archive or exiftool is not on this machine.
"""

import copy
import csv
import json
import os
import shutil
import subprocess
import sys
import tempfile
import unittest
from pathlib import Path

from pipeline import paths
from pipeline.time import parse_exif_datetime, parse_offset
from pipeline.validate import validate

ARCHIVE = paths.DEFAULT_ARCHIVE
TRIP_DIR = "By Location/2025 Abroad/Austria - Hallstatt - February"
IPHONE_OK = f"{TRIP_DIR}/2025-02-25/IMG_0428__14D92E39-9E07-4C3D-ADFB-7FF83FB731B8.jpg"
IPHONE_BAD_VALUES = f"{TRIP_DIR}/2025-02-25/IMG_0429__61C498CB-12CC-4617-BCF2-175A33410C90.jpg"
IPHONE_GARBAGE = f"{TRIP_DIR}/2025-02-25/IMG_0430__1F2A48A2-B501-4CF5-9EBA-2194F6B8AEF4.jpg"
NIKON = f"{TRIP_DIR}/2025-02-24/DSC_8712__B0E170F9-E136-43F7-B233-CB0F899B61A4.jpg"
BAD_VALUES = "2025:02:31 25:61:99"  # right shape, impossible date and time
GARBAGE = "garbage-date-value"

HAVE_INPUTS = ARCHIVE.is_dir() and shutil.which("exiftool") and all(
    (ARCHIVE / p).is_file() for p in (IPHONE_OK, IPHONE_BAD_VALUES, IPHONE_GARBAGE, NIKON)
)


def run_pipeline(tmp: Path, extra=(), env=None):
    cmd = [
        sys.executable, "-m", "pipeline",
        "--archive", str(tmp / "archive"),
        "--selection", str(tmp / "selection.csv"),
        "--content-out", str(tmp / "out" / "content.json"),
        "--review-out", str(tmp / "out" / "review.csv"),
        "--renditions-dir", str(tmp / "out" / "photos"),
        "--cache-dir", str(tmp / "cache"),
        "--widths", "480",
        *extra,
    ]
    e = dict(os.environ)
    e["PYTHONPATH"] = str(paths.REPO_ROOT)
    if env:
        e.update(env)
    return subprocess.run(cmd, cwd=paths.REPO_ROOT, capture_output=True, text=True, env=e)


def exiftool_dto(path: Path) -> str:
    out = subprocess.run(["exiftool", "-j", "-DateTimeOriginal", str(path)], capture_output=True, text=True, check=True)
    return str(json.loads(out.stdout)[0].get("DateTimeOriginal"))


@unittest.skipUnless(HAVE_INPUTS, "private archive or exiftool not available on this machine")
class EndToEnd(unittest.TestCase):
    @classmethod
    def setUpClass(cls):
        cls.tmp = Path(tempfile.mkdtemp(prefix="t0-pipeline-"))
        arch = cls.tmp / "archive"
        for rel in (IPHONE_OK, IPHONE_BAD_VALUES, IPHONE_GARBAGE, NIKON):
            dest = arch / rel
            dest.parent.mkdir(parents=True, exist_ok=True)
            shutil.copy2(ARCHIVE / rel, dest)
        for rel, value in ((IPHONE_BAD_VALUES, BAD_VALUES), (IPHONE_GARBAGE, GARBAGE)):
            subprocess.run(
                ["exiftool", "-overwrite_original", f"-DateTimeOriginal#={value}", str(arch / rel)],
                check=True, capture_output=True, text=True,
            )
        with open(cls.tmp / "selection.csv", "w", newline="") as f:
            w = csv.writer(f)
            w.writerow(["archive_path", "trip", "place", "title"])
            for rel in (IPHONE_OK, IPHONE_BAD_VALUES, IPHONE_GARBAGE, NIKON):
                w.writerow([rel, "hallstatt-feb", "Hallstatt", ""])
        cls.proc = run_pipeline(cls.tmp)
        cls.content_path = cls.tmp / "out" / "content.json"
        cls.doc = json.loads(cls.content_path.read_text()) if cls.content_path.exists() else None
        cls.by_file = {p["file"]: p for p in (cls.doc or {}).get("photos", [])}

    @classmethod
    def tearDownClass(cls):
        shutil.rmtree(cls.tmp, ignore_errors=True)

    def test_00_plant_is_really_unparseable(self):
        arch = self.tmp / "archive"
        self.assertEqual(exiftool_dto(arch / IPHONE_BAD_VALUES), BAD_VALUES)
        self.assertEqual(exiftool_dto(arch / IPHONE_GARBAGE), GARBAGE)
        self.assertIsNone(parse_exif_datetime(BAD_VALUES))
        self.assertIsNone(parse_exif_datetime(GARBAGE))

    def test_01_run_succeeds_and_output_validates(self):
        self.assertEqual(self.proc.returncode, 0, msg=self.proc.stdout + self.proc.stderr)
        self.assertEqual(len(self.doc["photos"]), 4)
        errs = validate(self.doc, paths.DEFAULT_SCHEMA, self.tmp / "out" / "photos")
        self.assertEqual(errs, [])

    def test_02_planted_negative_unparseable_date_lands_with_none(self):
        for rel, raw in ((IPHONE_BAD_VALUES, BAD_VALUES), (IPHONE_GARBAGE, GARBAGE)):
            p = self.by_file[rel]
            t = p["time"]
            self.assertEqual(t["correction_source"], "none")
            self.assertEqual(t["camera_clock"], "unparseable")
            self.assertEqual(t["camera_local"], raw)
            self.assertEqual(t["basis"], "trip-start")
            self.assertTrue(t["corrected_local"].startswith("2025-02-24T00:00:00"), t["corrected_local"])
            self.assertEqual(t["offset_applied_s"], 0)
            # It still gets a real location and real renditions.
            self.assertEqual(p["location"]["source"], "exif")
            self.assertTrue((self.tmp / "out" / "photos" / p["id"] / "480.avif").is_file())

    def test_03_same_device_with_good_date_is_not_none(self):
        # Proves `none` above comes from the damaged date, not a blanket default.
        t = self.by_file[IPHONE_OK]["time"]
        self.assertEqual(t["correction_source"], "gps-exif")
        self.assertEqual(t["camera_clock"], "ok")
        self.assertLessEqual(abs(t["gps_clock_delta_s"]), 600)
        self.assertEqual(self.by_file[IPHONE_OK]["location"]["confidence"], "verified")

    def test_04_nikon_without_gps_is_none_and_area(self):
        p = self.by_file[NIKON]
        self.assertEqual(p["time"]["correction_source"], "none")
        self.assertEqual(p["time"]["camera_clock"], "ok")
        self.assertEqual(p["time"]["basis"], "camera-offset")
        self.assertEqual(p["location"]["confidence"], "area")
        self.assertEqual(p["location"]["source"], "trip-centroid")

    def test_05_renditions_carry_no_metadata(self):
        files = sorted(str(f) for f in (self.tmp / "out" / "photos").rglob("*") if f.suffix in (".avif", ".webp"))
        self.assertEqual(len(files), 8)
        out = subprocess.run(["exiftool", "-j", "-G1", "-a", *files], capture_output=True, text=True, check=True)
        for rec in json.loads(out.stdout):
            leaked = [k for k in rec if k.split(":")[0] in ("IFD0", "ExifIFD", "GPS", "XMP-x", "XMP-exif", "XMP-aux", "ICC_Profile", "MakerNotes", "IFD1")
                      or k.endswith(("SerialNumber", "GPSLatitude", "GPSLongitude"))]
            self.assertEqual(leaked, [], msg=rec["SourceFile"])

    def test_06_rerun_keeps_ids_skips_encoding_and_applies_review(self):
        work = Path(tempfile.mkdtemp(prefix="t0-rerun-"))
        try:
            for name in ("archive", "selection.csv", "out", "cache"):
                src = self.tmp / name
                (shutil.copytree if src.is_dir() else shutil.copy2)(src, work / name)
            review_path = work / "out" / "review.csv"
            with open(review_path, newline="") as f:
                rows = list(csv.DictReader(f))
            target = rows[0]["id"]
            rows[0]["curation"] = "reject"
            rows[0]["notes"] = "kept by the pipeline across runs"
            with open(review_path, "w", newline="") as f:
                w = csv.DictWriter(f, fieldnames=list(rows[0].keys()))
                w.writeheader()
                w.writerows(rows)
            proc = run_pipeline(work)
            self.assertEqual(proc.returncode, 0, msg=proc.stdout + proc.stderr)
            self.assertIn("renditions: 0 files encoded", proc.stdout)
            doc = json.loads((work / "out" / "content.json").read_text())
            self.assertEqual(sorted(p["id"] for p in doc["photos"]), sorted(p["id"] for p in self.doc["photos"]))
            self.assertEqual(next(p for p in doc["photos"] if p["id"] == target)["curation"], "reject")
            with open(review_path, newline="") as f:
                after = {r["id"]: r for r in csv.DictReader(f)}
            self.assertEqual(after[target]["notes"], "kept by the pipeline across runs")
            self.assertEqual(after[target]["curation"], "reject")

            # An invalid curation value stops the run before anything is written.
            before = (work / "out" / "content.json").read_text()
            rows[0]["curation"] = "maybe"
            with open(review_path, "w", newline="") as f:
                w = csv.DictWriter(f, fieldnames=list(rows[0].keys()))
                w.writeheader()
                w.writerows(rows)
            proc = run_pipeline(work)
            self.assertEqual(proc.returncode, 2)
            self.assertIn("curation 'maybe'", proc.stderr)
            self.assertEqual((work / "out" / "content.json").read_text(), before)
        finally:
            shutil.rmtree(work, ignore_errors=True)

    def test_07_missing_exiftool_fails_loudly(self):
        proc = run_pipeline(self.tmp, env={"PATH": "/usr/bin:/bin"})
        self.assertEqual(proc.returncode, 2)
        self.assertIn("brew install exiftool", proc.stderr)

    def test_08_validator_rejects_broken_documents(self):
        base = self.doc

        def errors_after(mutate):
            d = copy.deepcopy(base)
            mutate(d)
            return validate(d, paths.DEFAULT_SCHEMA)

        self.assertEqual(errors_after(lambda d: None), [])
        e = errors_after(lambda d: d["photos"][0].pop("time"))
        self.assertTrue(any("'time' is a required property" in x for x in e), e)
        e = errors_after(lambda d: d["photos"][0]["time"].__setitem__("corrected_utc", "yesterday"))
        self.assertTrue(any("is not a 'date-time'" in x for x in e), e)
        e = errors_after(lambda d: d["photos"][0].__setitem__("palette", d["photos"][0]["palette"][:2]))
        self.assertTrue(any("palette" in x for x in e), e)
        e = errors_after(lambda d: d["photos"][0].__setitem__("people", "friends-uncleared"))
        self.assertTrue(any("friends-uncleared" in x for x in e), e)
        e = errors_after(lambda d: d["photos"][0].__setitem__("people", "friends-uncleared")
                         or d["photos"][0].__setitem__("curation", "reject"))
        self.assertEqual(e, [])


class EnrichStages(unittest.TestCase):
    """Unit check of the extension point later tasks use; not a claim about any stage's output."""

    def test_absent_or_enrich_less_modules_are_skipped(self):
        from pipeline.build import load_stages

        self.assertEqual(load_stages(("no_such_stage_module", "time")), [])

    def test_stage_errors_are_collected_with_the_module_name(self):
        import types

        from pipeline.build import run_stages

        mod = types.ModuleType("pipeline.probe")
        mod.enrich = lambda doc, ctx: [f"saw {len(doc['photos'])} photos"] if ctx["flag"] else []
        self.assertEqual(run_stages({"photos": [1, 2]}, {"flag": True}, [mod]), ["pipeline.probe: saw 2 photos"])
        self.assertEqual(run_stages({"photos": []}, {"flag": False}, [mod]), [])


class TimeParsing(unittest.TestCase):
    def test_parse_exif_datetime(self):
        self.assertEqual(parse_exif_datetime("2025:02:24 17:16:41").isoformat(), "2025-02-24T17:16:41")
        self.assertEqual(parse_exif_datetime("2025:02:24 17:16:41", "60").microsecond, 600000)
        self.assertEqual(parse_exif_datetime("2025:02:24 17:16:41", "04").microsecond, 40000)
        for bad in ("0000:00:00 00:00:00", "    :  :     :  :  ", "2025:02:31 12:00:00",
                    "2025:02:24 25:00:00", "not a date", "", None, "1970:01:01 00:00:00"):
            self.assertIsNone(parse_exif_datetime(bad), bad)

    def test_parse_offset(self):
        self.assertEqual(parse_offset("+01:00").total_seconds(), 3600)
        self.assertEqual(parse_offset("-06:00").total_seconds(), -21600)
        self.assertEqual(parse_offset("Z").total_seconds(), 0)
        for bad in ("+1", "01:00", "+25:00", None, ""):
            self.assertIsNone(parse_offset(bad), bad)


if __name__ == "__main__":
    unittest.main()
