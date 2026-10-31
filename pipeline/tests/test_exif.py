"""F2: exif.normalise reads the serial Nikon keeps only in its maker notes.

A D7500 in-camera JPEG (Software "Ver.x.xx") carries its serial only under
Nikon:SerialNumber; T0's normalise missed that group, so such a file had no
serial and its near-duplicate key was weaker than intended. The file used here
is picked at run time from the private archive's Vienna folder (read-only; the
test copies it into a temporary archive), and its serial is compared with an
independent exiftool read. The serial is never printed by these tests.

The serial is for camera identity only. The end-to-end check runs the real CLI
on that file and asserts that the serial appears nowhere in content.json,
review.csv, the run's output, or the bytes and metadata of any rendition.
"""

import csv
import json
import os
import shutil
import subprocess
import sys
import tempfile
import unittest
from pathlib import Path

from pipeline import exif, paths

ARCHIVE = paths.DEFAULT_ARCHIVE
VIENNA = "By Location/2025 Abroad/Austria - Vienna"
HAVE_EXIFTOOL = shutil.which("exiftool") is not None


def _exiftool_json(args):
    out = subprocess.run(["exiftool", "-j", "-n", "-G1", *args], capture_output=True, text=True)
    return json.loads(out.stdout) if out.stdout.strip() else []


def find_inputs():
    """(in-camera D7500 JPEG with its serial only in the maker notes, a GPS-bearing file), archive-relative."""
    if not (HAVE_EXIFTOOL and (ARCHIVE / VIENNA).is_dir()):
        return None, None
    day = ARCHIVE / VIENNA / "2025-01-19"
    candidates = sorted(p for p in day.glob("DSC_*") if p.suffix.lower() in (".jpg", ".jpeg"))[:20]
    jpeg = None
    for rec in _exiftool_json(["-Software", "-Model", "-SerialNumber", "-a", *map(str, candidates)]):
        if (str(rec.get("IFD0:Software", "")).startswith("Ver.") and rec.get("IFD0:Model") == "NIKON D7500"
                and rec.get("Nikon:SerialNumber") not in (None, "") and "ExifIFD:SerialNumber" not in rec):
            jpeg = Path(rec["SourceFile"])
            break
    gps = None
    recs = _exiftool_json(["-r", "-ext", "jpg", "-if", "$Composite:GPSLatitude", "-FileName", str(ARCHIVE / VIENNA)])
    if recs:
        gps = sorted(Path(r["SourceFile"]) for r in recs)[0]
    rel = lambda p: p.relative_to(ARCHIVE).as_posix() if p else None  # noqa: E731
    return rel(jpeg), rel(gps)


IN_CAMERA, GPS_FILE = find_inputs()


def independent_serial(path: Path) -> str:
    rec = _exiftool_json(["-Nikon:SerialNumber", str(path)])[0]
    return str(rec["Nikon:SerialNumber"])


@unittest.skipUnless(IN_CAMERA, "no D7500 in-camera JPEG in the archive's Vienna folder, or exiftool missing")
class MakerNoteSerial(unittest.TestCase):
    def test_serial_is_read_from_the_nikon_group(self):
        path = (ARCHIVE / IN_CAMERA).resolve()
        e = exif.normalise(exif.read_batch([path])[str(path)])
        want = independent_serial(path)
        self.assertTrue(want.strip())
        self.assertIsNotNone(e["serial"], "the serial is only under Nikon:SerialNumber in this file")
        self.assertTrue(str(e["serial"]) == want, "serial differs from the independent read (values not printed)")
        self.assertEqual(e["model"], "NIKON D7500")

    def test_an_exif_serial_still_wins(self):
        rec = {"ExifIFD:SerialNumber": "A", "Nikon:SerialNumber": "B"}
        self.assertEqual(exif.normalise(rec)["serial"], "A")


@unittest.skipUnless(IN_CAMERA and GPS_FILE, "archive inputs for the end-to-end serial check are not on this machine")
class SerialNeverPublished(unittest.TestCase):
    @classmethod
    def setUpClass(cls):
        cls.tmp = Path(tempfile.mkdtemp(prefix="f2-serial-"))
        for rel in (IN_CAMERA, GPS_FILE):
            dest = cls.tmp / "archive" / rel
            dest.parent.mkdir(parents=True, exist_ok=True)
            shutil.copy2(ARCHIVE / rel, dest)
        with open(cls.tmp / "selection.csv", "w", newline="") as f:
            w = csv.writer(f)
            w.writerow(["archive_path", "trip", "place", "title"])
            w.writerow([IN_CAMERA, "vienna", "Vienna", ""])
        cmd = [sys.executable, "-m", "pipeline", "--archive", str(cls.tmp / "archive"),
               "--selection", str(cls.tmp / "selection.csv"),
               "--content-out", str(cls.tmp / "out" / "content.json"), "--review-out", str(cls.tmp / "out" / "review.csv"),
               "--renditions-dir", str(cls.tmp / "out" / "photos"), "--cache-dir", str(cls.tmp / "cache"),
               "--widths", "480,960"]
        cls.proc = subprocess.run(cmd, cwd=paths.REPO_ROOT, capture_output=True, text=True,
                                  env=dict(os.environ, PYTHONPATH=str(paths.REPO_ROOT)))
        cls.serial = independent_serial(cls.tmp / "archive" / IN_CAMERA)

    @classmethod
    def tearDownClass(cls):
        shutil.rmtree(cls.tmp, ignore_errors=True)

    def test_run_succeeds(self):
        self.assertEqual(self.proc.returncode, 0, self.proc.stdout[-3000:] + self.proc.stderr[-3000:])

    def test_serial_is_in_no_output(self):
        s = self.serial.encode()
        self.assertGreaterEqual(len(s), 4)
        texts = {"content.json": (self.tmp / "out" / "content.json").read_bytes(),
                 "review.csv": (self.tmp / "out" / "review.csv").read_bytes(),
                 "stdout": self.proc.stdout.encode(), "stderr": self.proc.stderr.encode()}
        for name, data in texts.items():
            self.assertNotIn(s, data, f"serial found in {name}")
        files = sorted(p for p in (self.tmp / "out" / "photos").rglob("*") if p.is_file())
        self.assertEqual(len(files), 4)
        for p in files:
            self.assertNotIn(s, p.read_bytes(), f"serial found in {p.name}")
        for rec in _exiftool_json(["-a", *map(str, files)]):
            self.assertEqual([k for k in rec if k.endswith("SerialNumber")], [], rec["SourceFile"])
