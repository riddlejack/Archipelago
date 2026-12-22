"""G1: clearance and renditions are bound to the reviewed bytes (Codex GATE-A findings 1 and 2), plus the
registry findings F2's second verification left open.

End-to-end classes run the real CLI (python -m pipeline) on byte copies of real archive files in temporary
archives, using F2's Workspace from test_ids. The re-export is real: the archive holds two Lightroom exports
of the same D7500 frame, DSC_8740 (E3B40B48 and the larger 3F99DF76), so "Jack re-exports over the same
archive path" is copying the second export's bytes onto the first export's path. The flat grey frame (F2's)
stands in for a damaged export and is labelled as a plant. A few small registries, sheets and one generated
gradient are hand-written below for the unit classes and labelled; none is presented as a photograph.

Nothing here reads the archive's research/ folder. The tests skip, visibly, when the archive or exiftool is
not on this machine (the unit classes need neither).
"""

import contextlib
import csv
import hashlib
import io
import json
import os
import re
import shutil
import subprocess
import sys
import tempfile
import unittest
from pathlib import Path

from PIL import Image

from pipeline import ids, paths, renditions, review
from pipeline.tests.test_ids import ABSENT_NAME, ARCHIVE, IPHONE, NIKON_A, NIKON_B, TRIP_DIR, Workspace

EXPORT_A = f"{TRIP_DIR}/2025-02-24/DSC_8740__E3B40B48-089C-4B7A-85B9-B25E61C50D00.jpg"  # the selected path
EXPORT_B = f"{TRIP_DIR}/2025-02-24/DSC_8740__3F99DF76-6EEF-48FE-84AD-EED0BA8A0C22.jpg"  # same frame, re-exported
HAVE_INPUTS = ARCHIVE.is_dir() and shutil.which("exiftool") and all(
    (ARCHIVE / p).is_file() for p in (IPHONE, NIKON_A, NIKON_B, EXPORT_A, EXPORT_B))
HAVE_NODE = shutil.which("node") is not None
SITE = paths.REPO_ROOT / "site"
# Planted by these tests: a stack manifest entry without `file`, so the stacks enrich stage (which runs after
# the renditions are written) returns an error and validation fails. It declares no stack for any photo.
PLANTED_STACKS = {"stacks": [{"note": "planted by test_g1_binding: no file, so the stacks stage fails"}]}


def sha_of(path: Path) -> str:
    return hashlib.sha256(Path(path).read_bytes()).hexdigest()


class G1Workspace(Workspace):
    """F2's workspace, with extra environment for a run (the planted stacks failure)."""

    def run(self, **env):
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
        e = dict(os.environ, PYTHONPATH=str(paths.REPO_ROOT),
                 PHOTO_TERRAIN_OUT=str(self.tmp / "terrain"), PHOTO_SKY_OUT=str(self.tmp / "sky"))
        e.update(env)
        return subprocess.run(cmd, cwd=paths.REPO_ROOT, capture_output=True, text=True, env=e)

    def overwrite(self, rel, with_bytes_of):
        """Put another archive file's bytes at `rel`, as a re-export to the same path does."""
        shutil.copyfile(ARCHIVE / with_bytes_of, self.archive / rel)

    def outputs(self):
        return {p.name: p.read_bytes() for p in self.out.iterdir() if p.is_file()}

    def rendition_mismatches(self, pid):
        """[(url, on-disk sha256, recorded sha256)] for the photo's listed files that differ from content.json."""
        p = self.photos()[pid]
        recorded = p["renditions"].get("sha256") or {}  # absent before G1: every file then counts as differing
        out = []
        for s in p["renditions"]["sizes"]:
            for url in (s["avif"], s["webp"]):
                got = sha_of(self.out / "photos" / url[len("/photos/"):])
                if got != recorded.get(url):
                    out.append((url, got, recorded.get(url)))
        return out


def cleared_lines(stderr):
    return [l for l in stderr.splitlines() if l.startswith("cleared: ")]


# ---- end to end: the acceptance negatives -------------------------------------------------------------


@unittest.skipUnless(HAVE_INPUTS, "private archive or exiftool not available on this machine")
class ClearanceFollowsTheBytes(unittest.TestCase):
    """Marked people none + final_confirmed on one export; the other export's bytes land on the same path."""

    @classmethod
    def setUpClass(cls):
        cls.ws = ws = G1Workspace("g1-bytes-")
        ws.restore(EXPORT_A)
        ws.select((IPHONE, NIKON_A, EXPORT_A))
        cls.r1 = ws.run()
        cls.pid, cls.other = ws.id_of(EXPORT_A), ws.id_of(NIKON_A)
        ws.mark(cls.pid, curation="keep", people="none", final_confirmed="true", notes="G1 test: marked on export A")
        ws.mark(cls.other, curation="flagship", people="strangers", final_confirmed="true")
        cls.r2 = ws.run()
        cls.doc2, cls.rows2 = ws.photos(), ws.rows()
        ws.overwrite(EXPORT_A, EXPORT_B)  # Jack re-exports over the same archive path
        cls.r3 = ws.run()
        cls.doc3, cls.rows3 = ws.photos(), ws.rows()
        cls.r4 = ws.run()  # nothing changed since
        cls.content4 = (ws.out / "content.json").read_bytes()
        ws.mark(cls.pid, people="none", final_confirmed="true")  # Jack marks the new bytes
        cls.r5 = ws.run()
        cls.doc5, cls.after5 = ws.photos(), ws.outputs()
        # Second negative, pipeline side: the bytes change again and validation fails after rendering.
        ws.overwrite(EXPORT_A, EXPORT_A)
        manifest = ws.tmp / "planted-stacks.json"
        manifest.write_text(json.dumps(PLANTED_STACKS), encoding="utf-8")
        cls.r6 = ws.run(PHOTO_STACKS_MANIFEST=str(manifest))
        cls.after6, cls.mismatch6 = ws.outputs(), ws.rendition_mismatches(cls.pid)
        cls.r7 = ws.run()  # the plant removed: a good run
        cls.doc7, cls.rows7, cls.mismatch7 = ws.photos(), ws.rows(), ws.rendition_mismatches(cls.pid)

    @classmethod
    def tearDownClass(cls):
        cls.ws.close()

    def test_1_marks_apply_to_the_first_export_and_the_row_records_its_sha256(self):
        for r in (self.r1, self.r2):
            self.assertEqual(r.returncode, 0, r.stderr[-3000:])
        p = self.doc2[self.pid]
        self.assertEqual((p["curation"], p["people"], p["final_confirmed"]), ("keep", "none", True))
        self.assertEqual(p["sha256"], sha_of(ARCHIVE / EXPORT_A))
        self.assertEqual(self.rows2[self.pid]["sha256"], p["sha256"])
        self.assertEqual(cleared_lines(self.r2.stderr), [])

    def test_2_new_bytes_at_the_same_path_keep_id_curation_notes_and_clear_the_two_marks(self):
        self.assertEqual(self.r3.returncode, 0, self.r3.stderr[-3000:])
        old, new = sha_of(ARCHIVE / EXPORT_A), sha_of(ARCHIVE / EXPORT_B)
        self.assertNotEqual(old, new)
        p = self.doc3[self.pid]
        self.assertEqual(self.ws.id_of(EXPORT_A), self.pid, "the id is kept")
        self.assertEqual(p["sha256"], new)
        self.assertEqual(p["curation"], "keep")
        self.assertNotIn("people", p)
        self.assertIs(p["final_confirmed"], False)
        row = self.rows3[self.pid]
        self.assertEqual((row["curation"], row["people"], row["final_confirmed"], row["notes"], row["sha256"]),
                         ("keep", "", "false", "G1 test: marked on export A", new))
        lines = cleared_lines(self.r3.stderr)
        self.assertEqual(len(lines), 1, self.r3.stderr)
        self.assertRegex(lines[0], rf"^cleared: {self.pid} \({re.escape(EXPORT_A)}\): marked people none, "
                                   rf"final_confirmed true against sha256 {old[:12]}…, but the file is now {new[:12]}…")
        self.assertIn(f"clearance: people and final_confirmed cleared on 1 photo(s) whose file is not the one they "
                      f"were marked against ({self.pid}", self.r3.stdout)

    def test_3_the_unchanged_photo_keeps_every_mark(self):
        for doc in (self.doc2, self.doc3, self.doc5):
            o = doc[self.other]
            self.assertEqual((o["curation"], o["people"], o["final_confirmed"]), ("flagship", "strangers", True))
        self.assertNotIn(self.other, self.r3.stderr)

    @unittest.skipUnless(HAVE_NODE, "node not on PATH")
    def test_4_the_site_policy_does_not_publish_it_until_it_is_marked_again(self):
        # The site's own policy (site/src/lib/content.ts), on the records this run wrote.
        script = ("import { pathToFileURL } from 'node:url'; "
                  "const { isPublishable } = await import(pathToFileURL(process.argv[1]).href); "
                  "console.log(JSON.stringify(JSON.parse(process.argv[2]).map((p) => isPublishable(p))));")
        records = [self.doc2[self.pid], self.doc3[self.pid], self.doc5[self.pid]]
        out = subprocess.run(["node", "--input-type=module", "-e", script, str(SITE / "src/lib/content.ts"),
                              json.dumps(records)], capture_output=True, text=True, cwd=SITE)
        self.assertEqual(out.returncode, 0, out.stderr)
        self.assertEqual(json.loads(out.stdout), [True, False, True])

    def test_5_a_run_with_nothing_changed_clears_nothing(self):
        self.assertEqual(self.r4.returncode, 0, self.r4.stderr[-3000:])
        self.assertEqual(cleared_lines(self.r4.stderr), [])
        self.assertIn("content.json (unchanged)", self.r4.stdout)

    def test_6_marked_again_on_the_new_bytes_the_marks_hold(self):
        self.assertEqual(self.r5.returncode, 0, self.r5.stderr[-3000:])
        self.assertEqual(cleared_lines(self.r5.stderr), [])
        p = self.doc5[self.pid]
        self.assertEqual((p["curation"], p["people"], p["final_confirmed"], p["sha256"]),
                         ("keep", "none", True, sha_of(ARCHIVE / EXPORT_B)))

    def test_7_a_run_failing_after_rendering_writes_no_record_and_leaves_files_the_record_does_not_match(self):
        self.assertEqual(self.r6.returncode, 1, self.r6.stdout[-2000:])
        self.assertIn("manifest entry 0: missing 'file'", self.r6.stderr)
        self.assertIn("nothing written", self.r6.stderr)
        self.assertEqual(self.after6, self.after5, "content.json, review.csv and absent-ids.json keep their bytes")
        # content.json still pairs the marks with export B's sha256, while the rendition files on disk were made
        # from export A: exactly the pairing the PUBLISH=1 gate refuses (site/scripts/rendition-binding.test.mjs).
        p = json.loads(self.after6["content.json"])["photos"]
        rec = next(x for x in p if x["id"] == self.pid)
        self.assertEqual((rec["sha256"], rec["people"], rec["final_confirmed"]), (sha_of(ARCHIVE / EXPORT_B), "none", True))
        self.assertTrue(self.mismatch6, "the failed run rewrote the files, so they no longer match the record")
        for url, got, want in self.mismatch6:
            self.assertEqual(want, rec["renditions"]["sha256"][url])

    def test_8_the_next_good_run_rebinds_marks_and_files_to_the_bytes_on_disk(self):
        self.assertEqual(self.r7.returncode, 0, self.r7.stderr[-3000:])
        p = self.doc7[self.pid]
        self.assertEqual(p["sha256"], sha_of(ARCHIVE / EXPORT_A))
        self.assertNotIn("people", p)
        self.assertIs(p["final_confirmed"], False)
        self.assertEqual(len(cleared_lines(self.r7.stderr)), 1, self.r7.stderr)
        self.assertEqual(self.mismatch7, [], "every listed file hashes to what content.json records")
        self.assertEqual(self.rows7[self.pid]["sha256"], p["sha256"])


@unittest.skipUnless(HAVE_INPUTS, "private archive or exiftool not available on this machine")
class WithheldThenBackWithOtherBytes(unittest.TestCase):
    """F2's fix still holds under G1: a withheld reject comes back by its path with other bytes. It keeps its id,
    reject and note; its people value is cleared, so nothing about it became more publishable."""

    @classmethod
    def setUpClass(cls):
        cls.ws = ws = G1Workspace("g1-withheld-")
        ws.restore(EXPORT_A)
        ws.select((IPHONE, NIKON_A, EXPORT_A))
        cls.runs = [ws.run()]
        cls.pid = ws.id_of(EXPORT_A)
        ws.mark(cls.pid, curation="reject", people="friends-uncleared", notes="G1 test: rejected")
        cls.runs.append(ws.run())
        ws.grey(EXPORT_A)
        cls.runs.append(ws.run())
        cls.away = (ws.photos(), ws.absent(), ws.rows())
        ws.overwrite(EXPORT_A, EXPORT_B)
        cls.runs.append(ws.run())

    @classmethod
    def tearDownClass(cls):
        cls.ws.close()

    def test_runs_succeed(self):
        for i, r in enumerate(self.runs):
            self.assertEqual(r.returncode, 0, f"run {i}: " + r.stderr[-3000:])

    def test_while_withheld_the_id_is_bound_and_the_row_keeps_its_marks(self):
        photos, absent, rows = self.away
        self.assertNotIn(self.pid, photos)
        self.assertEqual(absent[self.pid]["file"], EXPORT_A)
        self.assertEqual((rows[self.pid]["curation"], rows[self.pid]["people"]), ("reject", "friends-uncleared"))

    def test_back_with_other_bytes_it_keeps_id_reject_and_note_and_loses_people(self):
        last = self.runs[-1]
        p = self.ws.photos()[self.pid]
        self.assertEqual(self.ws.id_of(EXPORT_A), self.pid)
        self.assertEqual(p["curation"], "reject")
        self.assertNotIn("people", p)
        self.assertIn(f"returned: {self.pid} ({EXPORT_A}) takes back its id", last.stdout)
        self.assertRegex(last.stderr, rf"(?m)^cleared: {self.pid} \(.*\): marked people friends-uncleared against")
        row = self.ws.rows()[self.pid]
        self.assertEqual((row["curation"], row["notes"], row["people"]), ("reject", "G1 test: rejected", ""))
        self.assertEqual(self.ws.absent(), {})
        self.assertEqual(sorted(self.ws.all_ids()), sorted(self.ws.photos()))


@unittest.skipUnless(HAVE_INPUTS, "private archive or exiftool not available on this machine")
class RegistryRefusals(unittest.TestCase):
    """Each broken registry stops the run with exit 2 before anything is read or written."""

    def setUp(self):
        self.ws = G1Workspace("g1-registry-")
        r = self.ws.run()
        self.assertEqual(r.returncode, 0, r.stderr[-3000:])
        self.pid = self.ws.id_of(NIKON_B)
        self.ws.mark(self.pid, curation="reject", notes="G1 test: rejected")
        r = self.ws.run()
        self.assertEqual(r.returncode, 0, r.stderr[-3000:])

    def tearDown(self):
        self.ws.close()

    def refused(self, pattern):
        before = self.ws.outputs()
        r = self.ws.run()
        self.assertEqual(r.returncode, 2, r.stdout[-2000:] + r.stderr[-2000:])
        self.assertRegex(r.stderr, pattern)
        self.assertNotIn("archive:", r.stdout, "refused before the archive is opened")
        self.assertEqual(self.ws.outputs(), before, "nothing may be written")
        return r

    def test_content_json_holding_null(self):
        (self.ws.out / "content.json").write_text("null\n", encoding="utf-8")
        self.refused(r"content\.json exists but cannot be read \(it holds a JSON null, not an object\)")

    def test_absent_ids_holding_null(self):
        (self.ws.out / ABSENT_NAME).write_text("null", encoding="utf-8")
        self.refused(r"absent-ids\.json exists but cannot be read \(it holds a JSON null, not an object\)")

    def test_other_non_objects(self):
        for name in ("content.json", ABSENT_NAME):
            for text, kind in (("[]", "array"), ("0", "number"), ('"x"', "string"), ("true", "boolean")):
                with self.subTest(name=name, text=text):
                    good = (self.ws.out / name).read_bytes() if (self.ws.out / name).exists() else None
                    (self.ws.out / name).write_text(text, encoding="utf-8")
                    self.refused(rf"{re.escape(name)} exists but cannot be read \(it holds a JSON {kind}, not an object\)")
                    if good is None:
                        (self.ws.out / name).unlink()
                    else:
                        (self.ws.out / name).write_bytes(good)

    def test_a_duplicate_id_in_content_json(self):
        doc = self.ws.doc()
        dup = json.loads(json.dumps(doc["photos"][0]))
        dup["file"] = f"{TRIP_DIR}/2025-02-24/planted-second-record.jpg"
        doc["photos"].append(dup)
        (self.ws.out / "content.json").write_text(json.dumps(doc), encoding="utf-8")
        self.refused(rf"id {doc['photos'][0]['id']} is listed twice")

    def test_a_deleted_content_json_with_marks_in_the_sheet(self):
        # F2.verify2 residual (c): before G1 this renumbered every photo and the reject became a candidate.
        (self.ws.out / "content.json").unlink()
        r = self.refused(r"review\.csv has marks for 1 id\(s\) that neither .*content\.json nor .*absent-ids\.json "
                         r"binds to a file")
        self.assertIn(self.pid, r.stderr)

    def test_a_lost_absent_file_while_a_marked_photo_is_withheld(self):
        # F2.verify2 finding 3: the withheld reject's only binding is in absent-ids.json.
        self.ws.grey(NIKON_B)
        r = self.ws.run()
        self.assertEqual(r.returncode, 0, r.stderr[-3000:])
        self.assertIn(self.pid, self.ws.absent())
        (self.ws.out / ABSENT_NAME).unlink()
        self.ws.restore(NIKON_B)
        r = self.refused(r"review\.csv has marks for 1 id\(s\)")
        self.assertIn(self.pid, r.stderr)


@unittest.skipUnless(HAVE_INPUTS, "private archive or exiftool not available on this machine")
class UnmarkedRowsAreOnlyReserved(unittest.TestCase):
    """Controls for the refusal: a row with no mark, bound nowhere, stops nothing, and its id is still reserved."""

    def setUp(self):
        self.ws = G1Workspace("g1-unmarked-")

    def tearDown(self):
        self.ws.close()

    def test_first_run_with_an_unmarked_orphan_row(self):
        with open(self.ws.out / "review.csv", "w", newline="", encoding="utf-8") as f:
            w = csv.writer(f)
            w.writerow(review.COLUMNS)
            w.writerow(["hallstatt-feb-20250224-001", "", "Hallstatt", "2025-02-24", "candidate", "false", "", "", "false", ""])
        r = self.ws.run()
        self.assertEqual(r.returncode, 0, r.stderr[-3000:])
        self.assertNotIn("hallstatt-feb-20250224-001", self.ws.photos(), "an id review.csv holds is never reused")
        self.assertIn("hallstatt-feb-20250224-001", self.ws.rows())

    def test_a_deleted_content_json_with_no_marks_starts_fresh(self):
        self.assertEqual(self.ws.run().returncode, 0)
        (self.ws.out / "content.json").unlink()
        r = self.ws.run()
        self.assertEqual(r.returncode, 0, r.stderr[-3000:])


# ---- units: no archive needed -----------------------------------------------------------------------


class RegistryJsonUnit(unittest.TestCase):
    def setUp(self):
        self.tmp = Path(tempfile.mkdtemp(prefix="g1-unit-"))
        self.content = self.tmp / "content.json"

    def tearDown(self):
        shutil.rmtree(self.tmp, ignore_errors=True)

    def test_null_and_other_non_objects_are_refused_in_either_file(self):
        for target in (self.content, self.tmp / ABSENT_NAME):
            for text, kind in (("null", "null"), ("null\n", "null"), ("[]", "array"), ("3", "number"),
                               ('"x"', "string"), ("false", "boolean")):
                with self.subTest(file=target.name, text=text):
                    target.write_text(text, encoding="utf-8")
                    with self.assertRaisesRegex(ids.RegistryError, rf"it holds a JSON {kind}, not an object"):
                        ids.load_registry(self.content)
                    target.unlink()

    def test_missing_files_are_still_an_empty_start(self):
        reg = ids.load_registry(self.content)
        self.assertEqual((reg.present, reg.absent, reg.used), ({}, {}, set()))

    def test_duplicate_and_missing_ids_in_content_json_are_refused(self):
        rec = {"id": "t-20250101-001", "file": "a.jpg", "sha256": "a" * 64}
        self.content.write_text(json.dumps({"photos": [rec, {**rec, "file": "b.jpg", "sha256": "b" * 64}]}))
        with self.assertRaisesRegex(ids.RegistryError, r"id t-20250101-001 is listed twice"):
            ids.load_registry(self.content)
        for bad in ({"file": "a.jpg"}, {"id": "", "file": "a.jpg"}, {"id": 7}, "not an object"):
            self.content.write_text(json.dumps({"photos": [bad]}))
            with self.assertRaisesRegex(ids.RegistryError, r"photos\[0\] has no id"):
                ids.load_registry(self.content)

    def test_control_two_ids_load(self):
        self.content.write_text(json.dumps({"photos": [
            {"id": "t-20250101-001", "file": "a.jpg", "sha256": "a" * 64},
            {"id": "t-20250101-002", "file": "b.jpg", "sha256": "b" * 64}]}))
        self.assertEqual(set(ids.load_registry(self.content).present), {"t-20250101-001", "t-20250101-002"})


class RequireBoundUnit(unittest.TestCase):
    """require_bound on hand-written sheets and registries (labelled plants, not photos)."""

    def setUp(self):
        self.tmp = Path(tempfile.mkdtemp(prefix="g1-bound-"))
        self.content = self.tmp / "content.json"
        self.content.write_text(json.dumps({"photos": [{"id": "t-20250101-001", "file": "a.jpg", "sha256": "a" * 64}]}))
        (self.tmp / ABSENT_NAME).write_text(json.dumps({"absent": [
            {"id": "t-20250101-002", "file": "b.jpg", "sha256": ["b" * 64], "why": "withheld: planted"}]}))
        self.reg = ids.load_registry(self.content)

    def tearDown(self):
        shutil.rmtree(self.tmp, ignore_errors=True)

    def sheet(self, *rows):
        path = self.tmp / "review.csv"
        with open(path, "w", newline="", encoding="utf-8") as f:
            w = csv.DictWriter(f, fieldnames=review.COLUMNS)
            w.writeheader()
            for pid, marks in rows:
                w.writerow({"id": pid, "curation": "candidate", "final_confirmed": "false", "wrong_version": "false",
                            **marks})
        return review.read_review(path)

    def test_marks_bound_in_either_file_pass(self):
        ids.require_bound(self.sheet(("t-20250101-001", {"curation": "reject"}),
                                     ("t-20250101-002", {"people": "none", "notes": "n"})), self.reg, self.content)

    def test_unmarked_unbound_rows_pass(self):
        ids.require_bound(self.sheet(("t-20250101-009", {}), ("t-20250101-010", {"notes": "   "})), self.reg, self.content)

    def test_each_kind_of_mark_on_an_unbound_id_is_refused(self):
        for marks in ({"curation": "reject"}, {"curation": "keep"}, {"final_confirmed": "true"}, {"people": "none"},
                      {"wrong_version": "true"}, {"notes": "a note"}):
            with self.subTest(marks=marks):
                with self.assertRaisesRegex(ids.RegistryError, r"marks for 1 id\(s\) .*: t-20250101-009\."):
                    ids.require_bound(self.sheet(("t-20250101-009", marks)), self.reg, self.content)


class ClearanceUnit(unittest.TestCase):
    A, B = "a" * 64, "b" * 64

    def row(self, **m):
        base = {"curation": "keep", "final_confirmed": False, "notes": "n", "people": "", "wrong_version": False,
                "sha256": self.A, "row": {}}
        return {**base, **m}

    def test_same_bytes_hold(self):
        self.assertIsNone(review.stale_clearance(self.row(people="none", final_confirmed=True), self.A))

    def test_other_bytes_or_no_recorded_bytes_do_not_hold(self):
        why = review.stale_clearance(self.row(people="strangers"), self.B)
        self.assertEqual(why, f"marked people strangers against sha256 {self.A[:12]}…, but the file is now {self.B[:12]}…")
        why = review.stale_clearance(self.row(final_confirmed=True, sha256=""), self.B)
        self.assertIn("marked final_confirmed true with no sha256 recorded", why)

    def test_no_clearance_mark_nothing_to_clear(self):
        self.assertIsNone(review.stale_clearance(self.row(curation="reject", wrong_version=True, sha256=""), self.B))
        self.assertIsNone(review.stale_clearance(None, self.B))

    def test_bind_clears_only_people_and_final_confirmed(self):
        rv = review.Review({"p-20250101-001": self.row(people="none", final_confirmed=True, wrong_version=False),
                            "p-20250101-002": self.row(people="none"),
                            "p-20250101-003": self.row(people="none")})  # an orphan: not produced, left alone
        rv.digest = "d"
        photos = [{"id": "p-20250101-001", "sha256": self.B}, {"id": "p-20250101-002", "sha256": self.A}]
        out, cleared = review.bind_clearance(photos, rv)
        self.assertEqual([pid for pid, _ in cleared], ["p-20250101-001"])
        self.assertEqual({k: out["p-20250101-001"][k] for k in review.MARK_COLUMNS},
                         {"curation": "keep", "final_confirmed": False, "notes": "n", "people": "", "wrong_version": False})
        self.assertEqual(out["p-20250101-002"]["people"], "none")
        self.assertEqual(out["p-20250101-003"]["people"], "none")
        self.assertEqual(out.digest, "d", "the digest survives, so write_review still sees a changed sheet")
        self.assertEqual(rv["p-20250101-001"]["people"], "none", "the input is not modified")

    def test_is_marked(self):
        self.assertFalse(review.is_marked(dict(review.DEFAULT_MARKS)))
        self.assertFalse(review.is_marked({**review.DEFAULT_MARKS, "notes": "  \n"}))
        for k, v in (("curation", "keep"), ("final_confirmed", True), ("people", "none"), ("wrong_version", True),
                     ("notes", "x")):
            self.assertTrue(review.is_marked({**review.DEFAULT_MARKS, k: v}), k)


class SheetShaUnit(unittest.TestCase):
    def setUp(self):
        self.tmp = Path(tempfile.mkdtemp(prefix="g1-sheet-"))
        self.path = self.tmp / "review.csv"

    def tearDown(self):
        shutil.rmtree(self.tmp, ignore_errors=True)

    def write(self, header, row):
        with open(self.path, "w", newline="", encoding="utf-8") as f:
            w = csv.writer(f)
            w.writerow(header)
            w.writerow(row)

    def test_sha_column_is_parsed_and_lower_cased(self):
        self.write(review.COLUMNS, ["t-20250101-001", "", "", "", "keep", "true", "", "none", "false", "AB" * 32])
        self.assertEqual(review.read_review(self.path)["t-20250101-001"]["sha256"], "ab" * 32)

    def test_a_bad_sha_stops_the_run_with_its_line(self):
        self.write(review.COLUMNS, ["t-20250101-001", "", "", "", "keep", "true", "", "none", "false", "not-a-digest"])
        with self.assertRaisesRegex(review.ReviewError, r"review\.csv:2: sha256 'not-a-digest' is not blank or a sha256"):
            review.read_review(self.path)

    def test_an_older_sheet_reads_as_blank(self):
        self.write(review.BASE_COLUMNS + ["people", "wrong_version"],
                   ["t-20250101-001", "", "", "", "keep", "true", "", "none", "false"])
        self.assertEqual(review.read_review(self.path)["t-20250101-001"]["sha256"], "")


class RenditionCacheUnit(unittest.TestCase):
    """write_bound_renditions on a generated gradient (a plant, not a photograph) in a temp folder."""

    def setUp(self):
        self.tmp = Path(tempfile.mkdtemp(prefix="g1-cache-"))
        self.img = Image.linear_gradient("L").resize((640, 400)).convert("RGB")
        self.cache = renditions.RenditionCache(self.tmp / "cache")

    def tearDown(self):
        shutil.rmtree(self.tmp, ignore_errors=True)

    def write(self):
        return renditions.write_bound_renditions(self.img, "g-20250101-001", "c" * 64, self.tmp / "photos", "/photos",
                                                 [480, 960], self.cache)

    def files(self):
        return {f"/photos/g-20250101-001/{f.name}": f for f in (self.tmp / "photos" / "g-20250101-001").iterdir()}

    def test_hashes_are_those_of_the_files_in_listing_order(self):
        sizes, n, hashes = self.write()
        self.assertEqual(n, 4)
        self.assertEqual(list(hashes), [u for s in sizes for u in (s["avif"], s["webp"])])
        self.assertEqual(hashes, {u: sha_of(f) for u, f in self.files().items()})

    def test_an_intact_cached_set_is_reused(self):
        _, _, first = self.write()
        _, n, again = self.write()
        self.assertEqual((n, again), (0, first))

    def test_a_file_changed_since_is_encoded_again_not_trusted(self):
        _, _, first = self.write()
        f = self.files()["/photos/g-20250101-001/480.webp"]
        f.write_bytes(self.files()["/photos/g-20250101-001/640.webp"].read_bytes())  # other bytes, same name
        _, n, again = self.write()
        self.assertEqual(n, 4)
        self.assertEqual(again, first)
        self.assertEqual(sha_of(f), first["/photos/g-20250101-001/480.webp"])

    def test_an_entry_in_the_older_key_only_format_is_not_trusted(self):
        self.write()
        key = self.cache.data["g-20250101-001"]["key"]
        self.cache.data["g-20250101-001"] = key  # what T0's cache held
        _, n, _ = self.write()
        self.assertEqual(n, 4)

    def test_another_source_sha_is_encoded_again(self):
        self.write()
        _, n, _ = renditions.write_bound_renditions(self.img, "g-20250101-001", "d" * 64, self.tmp / "photos",
                                                    "/photos", [480, 960], self.cache)
        self.assertEqual(n, 4)


if __name__ == "__main__":
    unittest.main()
