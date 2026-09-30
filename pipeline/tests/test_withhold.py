"""F2: one photo's PaletteError withholds that photo and no other (pipeline/build.py).

The run is the real CLI (python -m pipeline) over a temporary archive: two real
Hallstatt February files copied from the private archive (read-only), plus two
planted images that cannot have a palette, written here and labelled as such:
a flat white frame (one colour) and the T2 verifier's case, a two-tone frame
whose three small coloured specks round away (two clusters). Neither planted
image is a photograph, and nothing from this test enters content.json.

Before F2 either planted image stopped the whole run (exit 1, nothing written).
Now each is withheld with a stderr line naming it and the reason, its palette is
never padded, and the real photos are written as usual.
"""

import csv
import hashlib
import json
import os
import shutil
import subprocess
import sys
import tempfile
import unittest
from pathlib import Path

from PIL import Image, ImageDraw

from pipeline import palette, paths
from pipeline.validate import validate

ARCHIVE = paths.DEFAULT_ARCHIVE
TRIP_DIR = "By Location/2025 Abroad/Austria - Hallstatt - February"
IPHONE_GPS = f"{TRIP_DIR}/2025-02-25/IMG_0428__14D92E39-9E07-4C3D-ADFB-7FF83FB731B8.jpg"
NIKON = f"{TRIP_DIR}/2025-02-24/DSC_8712__B0E170F9-E136-43F7-B233-CB0F899B61A4.jpg"
FLAT = f"{TRIP_DIR}/2025-02-24/planted-flat-white.jpg"
TWO_TONE = f"{TRIP_DIR}/2025-02-24/planted-two-tone-specks.png"
REAL = (IPHONE_GPS, NIKON)
HAVE_INPUTS = ARCHIVE.is_dir() and shutil.which("exiftool") and all((ARCHIVE / p).is_file() for p in REAL)
REVIEW_COLUMNS = ["id", "thumbnail", "place", "date", "curation", "final_confirmed", "notes", "people", "wrong_version"]


def planted_two_tone():
    """Dark ground, a grey square and three 10 px primaries: the specks fold away, leaving two clusters.
    Edges sit on the 10 px blocks of the 200 px palette sample, so no blended edge colour appears."""
    im = Image.new("RGB", (2000, 2000), (20, 20, 20))
    d = ImageDraw.Draw(im)
    d.rectangle([500, 500, 1499, 1499], fill=(128, 128, 128))
    for i, c in enumerate(((255, 0, 0), (0, 255, 0), (0, 0, 255))):
        d.rectangle([100 + 30 * i, 100, 109 + 30 * i, 109], fill=c)
    return im


def run_pipeline(tmp: Path):
    cmd = [
        sys.executable, "-m", "pipeline",
        "--archive", str(tmp / "archive"),
        "--selection", str(tmp / "selection.csv"),
        "--content-out", str(tmp / "out" / "content.json"),
        "--review-out", str(tmp / "out" / "review.csv"),
        "--renditions-dir", str(tmp / "out" / "photos"),
        "--cache-dir", str(tmp / "cache"),
        "--widths", "480",
    ]
    env = dict(os.environ, PYTHONPATH=str(paths.REPO_ROOT))
    return subprocess.run(cmd, cwd=paths.REPO_ROOT, capture_output=True, text=True, env=env)


@unittest.skipUnless(HAVE_INPUTS, "private archive or exiftool not available on this machine")
class OnePhotoWithheld(unittest.TestCase):
    @classmethod
    def setUpClass(cls):
        cls.tmp = Path(tempfile.mkdtemp(prefix="f2-withhold-"))
        arch = cls.tmp / "archive"
        for rel in REAL:
            dest = arch / rel
            dest.parent.mkdir(parents=True, exist_ok=True)
            shutil.copy2(ARCHIVE / rel, dest)
        Image.new("RGB", (3000, 2000), (255, 255, 255)).save(arch / FLAT, quality=95)
        planted_two_tone().save(arch / TWO_TONE)
        with open(cls.tmp / "selection.csv", "w", newline="") as f:
            w = csv.writer(f)
            w.writerow(["archive_path", "trip", "place", "title"])
            for rel in (IPHONE_GPS, FLAT, NIKON, TWO_TONE):
                w.writerow([rel, "hallstatt-feb", "Hallstatt", ""])
        # A review row left by a photo that is no longer produced (e.g. withheld on an earlier run):
        # the id a new photo from 2025-02-24 would otherwise take first, carrying a reject mark.
        (cls.tmp / "out").mkdir()
        with open(cls.tmp / "out" / "review.csv", "w", newline="") as f:
            w = csv.writer(f)
            w.writerow(REVIEW_COLUMNS)
            w.writerow(["hallstatt-feb-20250224-001", "", "Hallstatt", "2025-02-24", "reject", "false",
                        "orphan row planted by the test", "", ""])
        # Since F2 attempt 2 a withheld photo's id stays bound in absent-ids.json, and since G1 a marked row
        # whose id neither registry file binds stops the run (test_g1_binding covers that refusal). So the
        # planted orphan is bound the way the pipeline binds a withheld photo: to a file that is not selected
        # here and to a sha256 no selected file has (the digest of a label, planted by this test).
        (cls.tmp / "out" / "absent-ids.json").write_text(json.dumps({"absent": [{
            "id": "hallstatt-feb-20250224-001",
            "file": f"{TRIP_DIR}/2025-02-24/planted-earlier-export-withheld.jpg",
            "sha256": [hashlib.sha256(b"planted by test_withhold: an earlier export, not a photograph").hexdigest()],
            "why": "withheld: palette: planted by test_withhold",
        }]}), encoding="utf-8")
        cls.proc = run_pipeline(cls.tmp)
        path = cls.tmp / "out" / "content.json"
        cls.doc = json.loads(path.read_text()) if path.exists() else None

    @classmethod
    def tearDownClass(cls):
        shutil.rmtree(cls.tmp, ignore_errors=True)

    def test_0_the_plants_really_have_no_palette(self):
        with self.assertRaisesRegex(palette.PaletteError, "only 1 distinct colour"):
            palette.extract_palette(Image.open(self.tmp / "archive" / FLAT).convert("RGB"))
        with self.assertRaisesRegex(palette.PaletteError, "only 2 distinguishable cluster"):
            palette.extract_palette(planted_two_tone())

    def test_1_the_run_goes_on_and_writes_the_real_photos(self):
        self.assertEqual(self.proc.returncode, 0, self.proc.stdout[-3000:] + self.proc.stderr[-3000:])
        self.assertIsNotNone(self.doc)
        self.assertEqual(sorted(p["file"] for p in self.doc["photos"]), sorted(REAL))
        self.assertEqual(validate(self.doc, paths.DEFAULT_SCHEMA, self.tmp / "out" / "photos"), [])
        self.assertIn("withheld: 2 photo(s) with no usable palette (listed on stderr); 2 photo(s) go on", self.proc.stdout)
        for p in self.doc["photos"]:
            self.assertGreaterEqual(len(p["palette"]), 3, p["id"])

    def test_2_each_withheld_photo_is_named_on_stderr_with_its_reason(self):
        lines = [l for l in self.proc.stderr.splitlines() if l.startswith("withheld: ")]
        self.assertEqual(len(lines), 2, self.proc.stderr)
        flat = next(l for l in lines if FLAT in l)
        two = next(l for l in lines if TWO_TONE in l)
        self.assertRegex(flat, r"^withheld: hallstatt-feb-20250224-\d{3} \(.*planted-flat-white\.jpg\): palette: only 1 distinct colour")
        self.assertIn("a palette is never padded", flat)
        self.assertRegex(two, r"^withheld: hallstatt-feb-20250224-\d{3} \(.*planted-two-tone-specks\.png\): palette: only 2 distinguishable cluster")
        self.assertIn("not in content.json this run", flat)

    def test_3_withheld_photos_get_no_record_and_no_renditions(self):
        withheld_ids = {l.split()[1] for l in self.proc.stderr.splitlines() if l.startswith("withheld: ")}
        self.assertEqual(len(withheld_ids), 2)
        written = {p["id"] for p in self.doc["photos"]}
        self.assertFalse(withheld_ids & written)
        folders = {p.name for p in (self.tmp / "out" / "photos").iterdir()}
        self.assertEqual(folders, written, "renditions exist only for written photos")
        self.assertNotIn("planted", json.dumps(self.doc))

    def test_4_no_new_photo_takes_an_id_the_review_sheet_holds(self):
        nikon = next(p for p in self.doc["photos"] if p["file"] == NIKON)
        self.assertNotEqual(nikon["id"], "hallstatt-feb-20250224-001")
        self.assertEqual(nikon["curation"], "candidate", "the orphan row's reject must not attach to a new photo")
        with open(self.tmp / "out" / "review.csv", newline="") as f:
            rows = {r["id"]: r for r in csv.DictReader(f)}
        self.assertEqual(rows["hallstatt-feb-20250224-001"]["notes"], "orphan row planted by the test")
        self.assertIn("kept 1 review row(s) for ids no longer produced", self.proc.stdout)


if __name__ == "__main__":
    unittest.main()
