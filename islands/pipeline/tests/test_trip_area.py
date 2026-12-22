"""A trip's stated area (trips.json `area`), used only when the trip's folders hold no GPS-bearing file.

Holy Cities, October 4, 2026: trip `jerusalem` has no GPS-bearing file on disk, so it had no area
centroid and the pipeline refused it. An optional `area` ({lat, lon, basis}) on the trip now places
it. A trip with a GPS-bearing file is placed by the median of its files exactly as before, `area` or
not; a trip with neither is refused as before.

Unit checks use generated images only (no archive bytes). The CLI checks copy two real Hallstatt
February files from the private archive into a temporary archive (read-only): the iPhone photo
IMG_0428 (GPS) and the Nikon frame DSC_8712 (no GPS). The area point in these tests is test input,
far from Hallstatt so that any use of it shows; it says nothing about a real place.
"""

import contextlib
import csv
import io
import json
import os
import shutil
import subprocess
import sys
import tempfile
import unittest
from pathlib import Path
from types import SimpleNamespace

from pipeline import config, geo, paths
from pipeline.tests.test_geo import HAVE_EXIFTOOL, generated_jpeg
from pipeline.validate import validate

AREA = {"lat": 10.123, "lon": 20.456, "basis": "planted by test_trip_area"}
AREA_POINT = (10.12, 20.46)  # rounded to geo.AREA_DECIMALS, as the pipeline rounds an area

ARCHIVE = paths.DEFAULT_ARCHIVE
TRIP_DIR = "By Location/2025 Abroad/Austria - Hallstatt - February"
IPHONE_GPS = f"{TRIP_DIR}/2025-02-25/IMG_0428__14D92E39-9E07-4C3D-ADFB-7FF83FB731B8.jpg"
NIKON = f"{TRIP_DIR}/2025-02-24/DSC_8712__B0E170F9-E136-43F7-B233-CB0F899B61A4.jpg"
HAVE_INPUTS = ARCHIVE.is_dir() and HAVE_EXIFTOOL and all((ARCHIVE / p).is_file() for p in (IPHONE_GPS, NIKON))


def trips_file(path: Path, area):
    """The shipped trips.json with hallstatt-feb given `area` (or none)."""
    doc = json.loads(paths.DEFAULT_TRIPS.read_text(encoding="utf-8"))
    for t in doc["trips"]:
        if t["id"] == "hallstatt-feb":
            t.pop("area", None)
            if area is not None:
                t["area"] = area
    path.write_text(json.dumps(doc), encoding="utf-8")
    return path


class LoadTripsReadsArea(unittest.TestCase):
    def setUp(self):
        self.tmp = Path(tempfile.mkdtemp(prefix="trip-area-load-"))

    def tearDown(self):
        shutil.rmtree(self.tmp, ignore_errors=True)

    def test_area_is_read_and_absent_is_empty(self):
        trips = config.load_trips(trips_file(self.tmp / "trips.json", AREA))
        self.assertEqual(trips["hallstatt-feb"].area, (10.123, 20.456, "planted by test_trip_area"))
        self.assertEqual(trips["vienna"].area, ())

    def test_a_malformed_area_is_refused(self):
        for bad in ({"lat": 10.0, "lon": 20.0}, {"lat": 10.0, "lon": 200.0, "basis": "x"},
                    {"lat": "10", "lon": 20.0, "basis": "x"}, {"lat": 10.0, "lon": 20.0, "basis": " "},
                    {"lat": 10.0, "lon": 20.0, "basis": "x", "n": 3}, [10.0, 20.0, "x"]):
            with self.subTest(area=bad), self.assertRaisesRegex(config.ConfigError, "trip 'hallstatt-feb': area must be"):
                config.load_trips(trips_file(self.tmp / "trips.json", bad))


@unittest.skipUnless(HAVE_EXIFTOOL, "exiftool not available on this machine")
class TripCentroidsUseAreaOnlyWithoutGps(unittest.TestCase):
    """geo.trip_centroids on generated images in a temporary archive."""

    @classmethod
    def setUpClass(cls):
        cls.tmp = Path(tempfile.mkdtemp(prefix="trip-area-geo-"))
        cls.arch = cls.tmp / "archive"
        generated_jpeg(cls.arch / "By Location/Gps/own-1.jpg", (40, 60, 80), (47.56, 13.65))
        generated_jpeg(cls.arch / "By Location/Gps/day/own-2.jpg", (40, 60, 80), (47.58, 13.67))
        generated_jpeg(cls.arch / "By Location/Gps/day/no-gps.jpg", (90, 60, 40))
        generated_jpeg(cls.arch / "By Location/NoGps/a.jpg", (90, 60, 40))
        generated_jpeg(cls.arch / "By Location/NoGps/day/b.jpg", (60, 90, 40))
        area = (AREA["lat"], AREA["lon"], AREA["basis"])
        cls.trips = {
            "gps-with-area": SimpleNamespace(archive_folders=("By Location/Gps",), area=area),
            "gps": SimpleNamespace(archive_folders=("By Location/Gps",)),  # no area attribute at all, as before
            "area-only": SimpleNamespace(archive_folders=("By Location/NoGps",), area=area),
            "neither": SimpleNamespace(archive_folders=("By Location/NoGps",), area=()),
        }
        with contextlib.redirect_stderr(io.StringIO()):
            cls.c = geo.trip_centroids(cls.arch, cls.trips, list(cls.trips))

    @classmethod
    def tearDownClass(cls):
        shutil.rmtree(cls.tmp, ignore_errors=True)

    def test_1_a_trip_with_gps_files_ignores_its_area(self):
        self.assertEqual(self.c["gps-with-area"], {"lat": 47.57, "lon": 13.66, "n": 2})
        self.assertEqual(self.c["gps-with-area"], self.c["gps"])
        self.assertEqual(geo.centroid_latlon(self.c["gps-with-area"]),
                         {"lat": 47.57, "lon": 13.66, "confidence": "area", "source": "trip-centroid"})

    def test_2_a_trip_without_gps_files_takes_its_area(self):
        self.assertEqual(self.c["area-only"], {"lat": AREA_POINT[0], "lon": AREA_POINT[1], "n": 0, "basis": AREA["basis"]})
        self.assertEqual(geo.centroid_latlon(self.c["area-only"]),
                         {"lat": AREA_POINT[0], "lon": AREA_POINT[1], "confidence": "area", "source": "trip-centroid",
                          "basis": AREA["basis"]})
        self.assertEqual(len(self.c.scans["area-only"]), 2)  # its folders were still scanned

    def test_3_a_trip_with_neither_has_no_centroid_as_before(self):
        # No centroid is what build.py refuses a trip for (TripAreaThroughTheCli.test_3 runs that refusal).
        self.assertNotIn("neither", self.c)
        self.assertEqual(len(self.c.scans["neither"]), 2)


def run_pipeline(tmp: Path, selected, trips: Path, out: str):
    with open(tmp / "selection.csv", "w", newline="") as f:
        w = csv.writer(f)
        w.writerow(["archive_path", "trip", "place", "title"])
        for r in selected:
            w.writerow([r, "hallstatt-feb", "Hallstatt", ""])
    cmd = [
        sys.executable, "-m", "pipeline",
        "--archive", str(tmp / "archive"),
        "--selection", str(tmp / "selection.csv"),
        "--trips", str(trips),
        "--content-out", str(tmp / out / "content.json"),
        "--review-out", str(tmp / out / "review.csv"),
        "--renditions-dir", str(tmp / out / "photos"),
        "--cache-dir", str(tmp / "cache"),
        "--widths", "480",
    ]
    env = {k: v for k, v in os.environ.items() if k != "PHOTO_CLOCK_OFFSETS"}
    env["PYTHONPATH"] = str(paths.REPO_ROOT)
    proc = subprocess.run(cmd, cwd=paths.REPO_ROOT, capture_output=True, text=True, env=env)
    path = tmp / out / "content.json"
    return proc, (json.loads(path.read_text()) if path.exists() else None)


@unittest.skipUnless(HAVE_INPUTS, "private archive or exiftool not available on this machine")
class TripAreaThroughTheCli(unittest.TestCase):
    """The real CLI: the Nikon frame selected, its folder with and without the iPhone photo's GPS."""

    @classmethod
    def setUpClass(cls):
        cls.tmp = Path(tempfile.mkdtemp(prefix="trip-area-cli-"))
        for rel in (IPHONE_GPS, NIKON):
            (cls.tmp / "archive" / rel).parent.mkdir(parents=True, exist_ok=True)
            shutil.copy2(ARCHIVE / rel, cls.tmp / "archive" / rel)
        with_area = trips_file(cls.tmp / "trips-area.json", AREA)
        without = trips_file(cls.tmp / "trips-none.json", None)
        # 1. A GPS-bearing file in the trip's folder, and an area: the area is never used.
        cls.gps, cls.gps_doc = run_pipeline(cls.tmp, [NIKON], with_area, "gps")
        # 2. and 3. The iPhone photo removed: no GPS-bearing file is left, with and then without an area.
        (cls.tmp / "archive" / IPHONE_GPS).unlink()
        cls.area, cls.area_doc = run_pipeline(cls.tmp, [NIKON], with_area, "area")
        cls.none, cls.none_doc = run_pipeline(cls.tmp, [NIKON], without, "none")

    @classmethod
    def tearDownClass(cls):
        shutil.rmtree(cls.tmp, ignore_errors=True)

    def test_1_with_a_gps_file_the_area_is_ignored(self):
        self.assertEqual(self.gps.returncode, 0, self.gps.stdout[-3000:] + self.gps.stderr[-3000:])
        self.assertEqual(self.gps_doc["trips"][0]["centroid"],
                         {"lat": 47.57, "lon": 13.66, "confidence": "area", "source": "trip-centroid"})
        loc = self.gps_doc["photos"][0]["location"]
        self.assertNotEqual((loc["lat"], loc["lon"]), AREA_POINT)
        self.assertNotIn("basis", loc)
        self.assertIn("centroid hallstatt-feb: median of 1 GPS-bearing archive files", self.gps.stdout)

    def test_2_without_a_gps_file_the_area_places_the_trip(self):
        self.assertEqual(self.area.returncode, 0, self.area.stdout[-3000:] + self.area.stderr[-3000:])
        want = {"lat": AREA_POINT[0], "lon": AREA_POINT[1], "confidence": "area", "source": "trip-centroid",
                "basis": AREA["basis"]}
        self.assertEqual(self.area_doc["trips"][0]["centroid"], want)
        self.assertEqual(self.area_doc["photos"][0]["location"], want)
        self.assertEqual(validate(self.area_doc, paths.DEFAULT_SCHEMA, self.tmp / "area" / "photos"), [])

    def test_3_without_either_the_trip_is_refused_as_before(self):
        self.assertEqual(self.none.returncode, 1)
        self.assertIsNone(self.none_doc)
        self.assertIn("trip 'hallstatt-feb' has no GPS-bearing file to form an area centroid", self.none.stderr)
        self.assertIn("error: trip hallstatt-feb has no GPS-bearing archive file for an area centroid", self.none.stderr)


if __name__ == "__main__":
    unittest.main()
