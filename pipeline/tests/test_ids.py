"""F2 attempt 2: a photo that leaves content.json keeps its id and every mark (pipeline/ids.py, build.py).

The blocking finding of F2's first verification, reproduced through the real CLI
(python -m pipeline) on copies of three real Hallstatt February files in a
temporary archive: DSC_8891 is hallstatt-feb-20250224-002 and Jack marks it
reject; its file is then replaced by a flat grey JPEG (as a bad re-export would
be), so its palette fails and it is withheld; then the original bytes come back.
Before this fix the third run gave it a new id, hallstatt-feb-20250224-003, with
curation candidate, while the reject stayed on an orphan review.csv row.

The flat grey frames are written here and labelled; they are not photographs and
stand in only for a damaged export. Every other file is a byte copy from the
private archive, which is only read. The tests skip, visibly, when the archive or
exiftool is not on this machine. Terrain and sky outputs go to temp folders.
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

from PIL import Image

from pipeline import ids, paths

ARCHIVE = paths.DEFAULT_ARCHIVE
TRIP_DIR = "By Location/2025 Abroad/Austria - Hallstatt - February"
IPHONE = f"{TRIP_DIR}/2025-02-25/IMG_0428__14D92E39-9E07-4C3D-ADFB-7FF83FB731B8.jpg"
NIKON_A = f"{TRIP_DIR}/2025-02-24/DSC_8712__B0E170F9-E136-43F7-B233-CB0F899B61A4.jpg"
NIKON_B = f"{TRIP_DIR}/2025-02-24/DSC_8891__49EED749-786C-4611-B845-8D3F1D6C0CB9.jpg"
REAL = (IPHONE, NIKON_A, NIKON_B)
HAVE_INPUTS = ARCHIVE.is_dir() and shutil.which("exiftool") and all((ARCHIVE / p).is_file() for p in REAL + (
    f"{TRIP_DIR}/2025-02-25/IMG_0430__1F2A48A2-B501-4CF5-9EBA-2194F6B8AEF4.jpg",))

# The ids the verifier observed on the first run (capture order within each day).
ID_IPHONE = "hallstatt-feb-20250225-001"
ID_A = "hallstatt-feb-20250224-001"
ID_B = "hallstatt-feb-20250224-002"
ABSENT_NAME = getattr(ids, "ABSENT_NAME", "absent-ids.json")  # getattr: the test also runs against pre-fix code
NEVER = "hallstatt-feb-20250224-003"  # the id the finding produced; no run may create it
# Copied into the temp archive but never selected: a second GPS-bearing file for the trip centroid,
# so the trip still has one while IMG_0428 is replaced by a grey frame.
GPS_SOURCE = f"{TRIP_DIR}/2025-02-25/IMG_0430__1F2A48A2-B501-4CF5-9EBA-2194F6B8AEF4.jpg"


class Workspace:
    """A temp archive of real copies, a selection, and the pipeline's outputs, all under one temp dir."""

    def __init__(self, prefix):
        self.tmp = Path(tempfile.mkdtemp(prefix=prefix))
        self.archive = self.tmp / "archive"
        self.out = self.tmp / "out"
        self.out.mkdir()
        for rel in REAL:
            self.restore(rel)
        self.select(REAL)

    def close(self):
        shutil.rmtree(self.tmp, ignore_errors=True)

    # --- archive ---
    def restore(self, rel, to=None):
        dest = self.archive / (to or rel)
        dest.parent.mkdir(parents=True, exist_ok=True)
        shutil.copy2(ARCHIVE / rel, dest)

    def grey(self, rel, level=128):
        """Replace the file with a flat grey JPEG (one colour, so palette.PaletteError): a damaged export."""
        Image.new("RGB", (3000, 2000), (level, level, level)).save(self.archive / rel, "JPEG", quality=95)

    def select(self, rels):
        with open(self.tmp / "selection.csv", "w", newline="") as f:
            w = csv.writer(f)
            w.writerow(["archive_path", "trip", "place", "title"])
            for rel in rels:
                w.writerow([rel, "hallstatt-feb", "Hallstatt", ""])

    # --- pipeline ---
    def run(self):
        cmd = [
            sys.executable, "-m", "pipeline",
            "--archive", str(self.archive),
            "--selection", str(self.tmp / "selection.csv"),
            "--content-out", str(self.out / "content.json"),
            "--review-out", str(self.out / "review.csv"),
            "--renditions-dir", str(self.out / "photos"),
            "--cache-dir", str(self.tmp / "cache"),
            "--widths", "480",
        ]
        env = dict(os.environ, PYTHONPATH=str(paths.REPO_ROOT),
                   PHOTO_TERRAIN_OUT=str(self.tmp / "terrain"), PHOTO_SKY_OUT=str(self.tmp / "sky"))
        return subprocess.run(cmd, cwd=paths.REPO_ROOT, capture_output=True, text=True, env=env)

    def run_ok(self, case):
        proc = self.run()
        case.assertEqual(proc.returncode, 0, proc.stdout[-3000:] + proc.stderr[-3000:])
        return proc

    # --- outputs ---
    def doc(self):
        return json.loads((self.out / "content.json").read_text(encoding="utf-8"))

    def photos(self):
        return {p["id"]: p for p in self.doc()["photos"]}

    def id_of(self, rel):
        return {p["file"]: p["id"] for p in self.doc()["photos"]}.get(rel)

    def rows(self):
        with open(self.out / "review.csv", newline="", encoding="utf-8") as f:
            return {r["id"]: r for r in csv.DictReader(f)}

    def mark(self, pid, **marks):
        """Set marks on one review.csv row, as Jack does by hand or through the curation page."""
        path = self.out / "review.csv"
        with open(path, newline="", encoding="utf-8") as f:
            reader = csv.DictReader(f)
            fields, rows = reader.fieldnames, list(reader)
        hit = [r for r in rows if r["id"] == pid]
        assert len(hit) == 1, pid
        hit[0].update(marks)
        with open(path, "w", newline="", encoding="utf-8") as f:
            w = csv.DictWriter(f, fieldnames=fields, lineterminator="\n")
            w.writeheader()
            w.writerows(rows)

    def absent(self):
        p = self.out / ABSENT_NAME
        return {e["id"]: e for e in json.loads(p.read_text(encoding="utf-8"))["absent"]} if p.exists() else None

    def all_ids(self):
        """Every id in content.json, review.csv and the absent-id file."""
        return set(self.photos()) | set(self.rows()) | set(self.absent() or {})


def without_stamp(doc):
    return {k: v for k, v in doc.items() if k != "generated_at"}


@unittest.skipUnless(HAVE_INPUTS, "private archive or exiftool not available on this machine")
class VerifierSequence(unittest.TestCase):
    """The verifier's three runs: marked reject, withheld, restored. Planted negative for F2 attempt 2."""

    @classmethod
    def setUpClass(cls):
        cls.ws = ws = Workspace("f2b-sequence-")
        cls.run1 = ws.run()
        cls.ids1 = {p["file"]: p["id"] for p in ws.doc()["photos"]} if cls.run1.returncode == 0 else {}
        ws.mark(ID_B, curation="reject", notes="rejected by the test, as in the verifier's repro")
        cls.run1b = ws.run()
        cls.baseline_doc = ws.doc()
        cls.baseline_review = (ws.out / "review.csv").read_bytes()
        cls.absent_before = ws.absent()
        ws.grey(NIKON_B)
        cls.run2 = ws.run()
        cls.after2 = (ws.photos(), ws.rows(), ws.absent())
        cls.run2b = ws.run()  # withheld a second time in a row
        cls.after2b = (ws.photos(), ws.rows(), ws.absent())
        ws.restore(NIKON_B)
        cls.run3 = ws.run()

    @classmethod
    def tearDownClass(cls):
        cls.ws.close()

    def test_1_first_run_gives_the_ids_the_verifier_saw_and_applies_reject(self):
        self.assertEqual(self.run1.returncode, 0, self.run1.stderr[-3000:])
        self.assertEqual(self.ids1, {IPHONE: ID_IPHONE, NIKON_A: ID_A, NIKON_B: ID_B})
        self.assertEqual(self.run1b.returncode, 0, self.run1b.stderr[-3000:])
        self.assertEqual({p["id"]: p["curation"] for p in self.baseline_doc["photos"]},
                         {ID_IPHONE: "candidate", ID_A: "candidate", ID_B: "reject"})
        self.assertIsNone(self.absent_before, "no absent-id file while every id is in content.json")

    def test_2_the_grey_file_is_withheld_and_its_id_and_reject_are_kept_aside(self):
        self.assertEqual(self.run2.returncode, 0, self.run2.stderr[-3000:])
        self.assertRegex(self.run2.stderr, rf"(?m)^withheld: {ID_B} \(.*DSC_8891.*\): palette: only 1 distinct colour")
        photos, rows, absent = self.after2
        self.assertEqual(set(photos), {ID_IPHONE, ID_A})
        self.assertEqual(rows[ID_B]["curation"], "reject")
        self.assertEqual(rows[ID_B]["notes"], "rejected by the test, as in the verifier's repro")
        self.assertEqual(set(absent), {ID_B})
        self.assertEqual(absent[ID_B]["file"], NIKON_B)
        original = self.baseline_doc["photos"][[p["id"] for p in self.baseline_doc["photos"]].index(ID_B)]["sha256"]
        self.assertIn(original, absent[ID_B]["sha256"], "the original bytes stay bound to the id")
        self.assertEqual(len(absent[ID_B]["sha256"]), 2, "the original and the grey file")
        self.assertTrue(absent[ID_B]["why"].startswith("withheld: palette: only 1 distinct colour"), absent[ID_B])

    def test_3_a_second_withheld_run_keeps_the_same_id_and_changes_nothing(self):
        self.assertEqual(self.run2b.returncode, 0, self.run2b.stderr[-3000:])
        self.assertRegex(self.run2b.stderr, rf"(?m)^withheld: {ID_B} \(")
        self.assertEqual(self.after2b, self.after2)
        self.assertIn("content.json (unchanged)", self.run2b.stdout)

    def test_4_restored_it_takes_back_id_002_and_reject(self):
        self.assertEqual(self.run3.returncode, 0, self.run3.stderr[-3000:])
        photos = self.ws.photos()
        self.assertEqual(self.ws.id_of(NIKON_B), ID_B)
        self.assertEqual(photos[ID_B]["curation"], "reject")
        self.assertIn(f"returned: {ID_B} ({NIKON_B}) takes back its id", self.run3.stdout)

    def test_5_planted_negative_no_new_id_and_no_candidate_ever(self):
        self.assertNotIn(NEVER, self.ws.all_ids())
        self.assertNotIn(NEVER, self.run3.stdout + self.run3.stderr)
        self.assertEqual(sorted(self.ws.photos()), sorted([ID_IPHONE, ID_A, ID_B]))
        self.assertNotEqual(self.ws.photos()[ID_B]["curation"], "candidate")

    def test_6_after_the_return_everything_is_as_before_the_withholding(self):
        self.assertEqual(without_stamp(self.ws.doc()), without_stamp(self.baseline_doc))
        self.assertEqual((self.ws.out / "review.csv").read_bytes(), self.baseline_review)
        self.assertEqual(self.ws.absent(), {}, "a returned id leaves the absent-id file")
        self.assertNotIn("review row(s) for ids no longer produced", self.run3.stdout)


@unittest.skipUnless(HAVE_INPUTS, "private archive or exiftool not available on this machine")
class EveryMarkSurvives(unittest.TestCase):
    """keep, flagship, reject, final_confirmed, people and wrong_version, each through a withheld run."""

    MARKS = {
        ID_A: dict(curation="flagship", final_confirmed="true", people="strangers", notes="flagship note"),
        ID_B: dict(curation="keep", wrong_version="true", people="friends-cleared", notes="keep note"),
        ID_IPHONE: dict(curation="reject", people="friends-uncleared", notes="reject note"),
    }

    @classmethod
    def setUpClass(cls):
        cls.ws = ws = Workspace("f2b-marks-")
        ws.restore(GPS_SOURCE)
        cls.runs = [ws.run()]
        for pid, m in cls.MARKS.items():
            ws.mark(pid, **m)
        cls.runs.append(ws.run())
        cls.baseline_doc, cls.baseline_review = ws.doc(), (ws.out / "review.csv").read_bytes()
        # Run 2: both Nikon frames damaged (two different greys, so neither is an exact duplicate).
        ws.grey(NIKON_A, 120)
        ws.grey(NIKON_B, 136)
        cls.runs.append(ws.run())
        cls.mid = (ws.photos(), ws.absent())
        # Run 3: the Nikon frames come back and the iPhone frame is damaged.
        ws.restore(NIKON_A)
        ws.restore(NIKON_B)
        ws.grey(IPHONE)
        cls.runs.append(ws.run())
        cls.mid3 = (ws.photos(), ws.absent())
        # Run 4: everything restored.
        ws.restore(IPHONE)
        cls.runs.append(ws.run())

    @classmethod
    def tearDownClass(cls):
        cls.ws.close()

    def test_every_run_succeeds(self):
        for i, proc in enumerate(self.runs):
            self.assertEqual(proc.returncode, 0, f"run {i}: " + proc.stderr[-3000:])

    def test_marks_applied_before(self):
        p = {x["id"]: x for x in self.baseline_doc["photos"]}
        self.assertEqual((p[ID_A]["curation"], p[ID_A]["final_confirmed"], p[ID_A]["people"]), ("flagship", True, "strangers"))
        self.assertEqual((p[ID_B]["curation"], p[ID_B]["wrong_version"], p[ID_B]["people"]), ("keep", True, "friends-cleared"))
        self.assertEqual((p[ID_IPHONE]["curation"], p[ID_IPHONE]["people"]), ("reject", "friends-uncleared"))

    def test_withheld_ids_are_bound_while_away(self):
        photos, absent = self.mid
        self.assertEqual(set(photos), {ID_IPHONE})
        self.assertEqual({k: v["file"] for k, v in absent.items()}, {ID_A: NIKON_A, ID_B: NIKON_B})
        photos3, absent3 = self.mid3
        self.assertEqual(set(photos3), {ID_A, ID_B})
        self.assertEqual({k: v["file"] for k, v in absent3.items()}, {ID_IPHONE: IPHONE})
        self.assertEqual((photos3[ID_A]["curation"], photos3[ID_A]["final_confirmed"], photos3[ID_A]["people"]),
                         ("flagship", True, "strangers"))
        self.assertEqual((photos3[ID_B]["curation"], photos3[ID_B]["wrong_version"], photos3[ID_B]["people"]),
                         ("keep", True, "friends-cleared"))

    def test_after_all_returns_content_and_sheet_are_as_before(self):
        self.assertEqual(without_stamp(self.ws.doc()), without_stamp(self.baseline_doc))
        self.assertEqual((self.ws.out / "review.csv").read_bytes(), self.baseline_review)
        self.assertEqual(self.ws.absent(), {})
        self.assertEqual(self.ws.all_ids(), {ID_IPHONE, ID_A, ID_B})


@unittest.skipUnless(HAVE_INPUTS, "private archive or exiftool not available on this machine")
class DeselectedAndMoved(unittest.TestCase):
    """A photo dropped from selection.csv and later re-added, from a new folder, keeps its id and reject."""

    MOVED = f"{TRIP_DIR}/moved-by-the-test/DSC_8891__49EED749-786C-4611-B845-8D3F1D6C0CB9.jpg"

    @classmethod
    def setUpClass(cls):
        cls.ws = ws = Workspace("f2b-deselect-")
        cls.runs = [ws.run()]
        ws.mark(ID_B, curation="reject", people="friends-uncleared")
        cls.runs.append(ws.run())
        ws.select((IPHONE, NIKON_A))
        cls.runs.append(ws.run())
        cls.away = ws.absent()
        (ws.archive / NIKON_B).unlink()
        ws.restore(NIKON_B, to=cls.MOVED)
        ws.select((IPHONE, NIKON_A, cls.MOVED))
        cls.runs.append(ws.run())

    @classmethod
    def tearDownClass(cls):
        cls.ws.close()

    def test_runs_succeed(self):
        for i, proc in enumerate(self.runs):
            self.assertEqual(proc.returncode, 0, f"run {i}: " + proc.stderr[-3000:])

    def test_deselected_id_is_bound_while_away(self):
        self.assertEqual(set(self.away), {ID_B})
        self.assertEqual(self.away[ID_B]["file"], NIKON_B)
        self.assertTrue(self.away[ID_B]["why"].startswith("not produced"), self.away[ID_B])

    def test_re_added_from_a_new_folder_it_is_matched_by_its_bytes(self):
        photos = self.ws.photos()
        self.assertEqual(self.ws.id_of(self.MOVED), ID_B)
        self.assertEqual((photos[ID_B]["curation"], photos[ID_B]["people"]), ("reject", "friends-uncleared"))
        self.assertNotIn(NEVER, self.ws.all_ids())
        self.assertEqual(self.ws.absent(), {})


@unittest.skipUnless(HAVE_INPUTS, "private archive or exiftool not available on this machine")
class RegistryFailsClosed(unittest.TestCase):
    """An unreadable registry stops the run before anything is written; it never falls back to new ids."""

    def setUp(self):
        self.ws = Workspace("f2b-closed-")
        proc = self.ws.run()
        self.assertEqual(proc.returncode, 0, proc.stderr[-3000:])
        self.ws.mark(ID_B, curation="reject")

    def tearDown(self):
        self.ws.close()

    def _refused(self, damaged: Path, text: str, pattern: str):
        damaged.write_text(text, encoding="utf-8")
        before = {p.name: p.read_bytes() for p in self.ws.out.iterdir() if p.is_file()}
        proc = self.ws.run()
        self.assertEqual(proc.returncode, 2, proc.stdout[-2000:] + proc.stderr[-2000:])
        self.assertRegex(proc.stderr, pattern)
        after = {p.name: p.read_bytes() for p in self.ws.out.iterdir() if p.is_file()}
        self.assertEqual(after, before, "nothing may be written")

    def test_truncated_content_json(self):
        doc = (self.ws.out / "content.json").read_text(encoding="utf-8")
        self._refused(self.ws.out / "content.json", doc[: len(doc) // 2], r"content\.json.*cannot be read")

    def test_malformed_absent_file(self):
        self._refused(self.ws.out / ABSENT_NAME, '{"absent": [{"id": "x"}]}', r"absent-ids\.json.*entry 0")

    def test_absent_file_binding_an_id_twice(self):
        e = {"id": ID_B, "file": NIKON_B, "sha256": ["0" * 64], "why": "x"}
        self._refused(self.ws.out / ABSENT_NAME, json.dumps({"absent": [e, e]}), r"absent-ids\.json.*twice")


class RegistryUnit(unittest.TestCase):
    """load_registry on small hand-written registries (no archive needed)."""

    def setUp(self):
        self.tmp = Path(tempfile.mkdtemp(prefix="f2b-unit-"))
        self.content = self.tmp / "content.json"

    def tearDown(self):
        shutil.rmtree(self.tmp, ignore_errors=True)

    def test_missing_files_give_an_empty_registry(self):
        reg = ids.load_registry(self.content)
        self.assertEqual((reg.by_file, reg.by_sha, reg.used, reg.absent), ({}, {}, set(), {}))

    def test_absent_entries_bind_file_and_every_sha_and_reserve_the_id(self):
        self.content.write_text(json.dumps({"photos": [{"id": "t-20250101-001", "file": "a.jpg", "sha256": "a" * 64}]}))
        (self.tmp / ABSENT_NAME).write_text(json.dumps({"absent": [
            {"id": "t-20250101-002", "file": "b.jpg", "sha256": ["b" * 64, "c" * 64], "why": "withheld: palette: x"}]}))
        reg = ids.load_registry(self.content)
        self.assertEqual(reg.by_file, {"a.jpg": "t-20250101-001", "b.jpg": "t-20250101-002"})
        self.assertEqual(reg.by_sha, {"a" * 64: "t-20250101-001", "b" * 64: "t-20250101-002", "c" * 64: "t-20250101-002"})
        self.assertEqual(reg.used, {"t-20250101-001", "t-20250101-002"})
        self.assertEqual(set(reg.absent), {"t-20250101-002"})

    def test_content_json_wins_over_a_stale_absent_entry_for_the_same_file(self):
        self.content.write_text(json.dumps({"photos": [{"id": "t-20250101-001", "file": "a.jpg", "sha256": "a" * 64}]}))
        (self.tmp / ABSENT_NAME).write_text(json.dumps({"absent": [
            {"id": "t-20250101-009", "file": "a.jpg", "sha256": ["a" * 64], "why": "x"}]}))
        reg = ids.load_registry(self.content)
        self.assertEqual(reg.by_file["a.jpg"], "t-20250101-001")
        self.assertIn("t-20250101-009", reg.used)

    def test_non_list_photos_is_refused(self):
        self.content.write_text(json.dumps({"photos": {"id": "x"}}))
        with self.assertRaisesRegex(ids.RegistryError, "photos"):
            ids.load_registry(self.content)


if __name__ == "__main__":
    unittest.main()
