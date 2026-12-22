"""G2: nothing from the archive's research/ folder enters the pipeline (GATE-A finding 3).

Three layers, each through the real code:

- config.load_selection and config.load_trips on a synthetic archive built in a
  temp dir. Its images are generated here, not photographs, and its research/
  folder is the test's own (the private archive's research/ folder is never
  opened). A research/ row, and rows that reach research/ through a linked
  folder, a linked file, or a link out of the archive to research/'s real
  location, are each refused with the row's line number. The planted research
  files are made unreadable first, so a read would raise instead.
- pipeline.validate (policy_errors and its CLI) on the committed content.json and
  on copies of it with a hand-planted record whose file is under research/.
- The real CLI (python -m pipeline) over a temp archive holding two real
  Hallstatt February files copied read-only from the private archive (as
  test_withhold.py does) and a synthetic research/ folder beside them. A control
  run writes content.json; each planted research row, direct or through a
  symlink, stops the run with exit 2 (build.py's input-error code) before the
  archive is read, and nothing is written.

This guards the path. It does not audit what other archive folders contain.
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

from PIL import Image, ImageDraw

from pipeline import paths
from pipeline.config import ConfigError, load_selection, load_trips, names_research
from pipeline.validate import policy_errors, validate

ARCHIVE = paths.DEFAULT_ARCHIVE
TRIP_DIR = "By Location/2025 Abroad/Austria - Hallstatt - February"
IPHONE_GPS = f"{TRIP_DIR}/2025-02-25/IMG_0428__14D92E39-9E07-4C3D-ADFB-7FF83FB731B8.jpg"
NIKON = f"{TRIP_DIR}/2025-02-24/DSC_8712__B0E170F9-E136-43F7-B233-CB0F899B61A4.jpg"
REAL = (IPHONE_GPS, NIKON)
HAVE_INPUTS = ARCHIVE.is_dir() and shutil.which("exiftool") and all((ARCHIVE / p).is_file() for p in REAL)
PLANTED_RESEARCH = "research/planted-by-g2-test.jpg"


def generated_image(path: Path, seed: int = 0):
    """Four colour bands: not a photograph, but decodable and with a palette."""
    path.parent.mkdir(parents=True, exist_ok=True)
    im = Image.new("RGB", (800, 600), (20 + seed, 40, 90))
    d = ImageDraw.Draw(im)
    d.rectangle([200, 0, 399, 599], fill=(200, 120, 40))
    d.rectangle([400, 0, 599, 599], fill=(40, 170, 90))
    d.rectangle([600, 0, 799, 599], fill=(230, 230, 210))
    im.save(path, quality=92)


def write_selection(path: Path, rows):
    with open(path, "w", newline="", encoding="utf-8") as f:
        w = csv.writer(f)
        w.writerow(["archive_path", "trip", "place", "title"])
        for rel in rows:
            w.writerow([rel, "hallstatt-feb", "Hallstatt", ""])


class NamesResearch(unittest.TestCase):
    def test_research_components_in_any_case_or_spelling(self):
        for rel in ("research/x.jpg", "Research/x.jpg", "RESEARCH/sub/x.jpg", "By Location/Trip/research/x.jpg",
                    "research\\x.jpg", "./research/x.jpg", "/abs/archive/research/x.jpg",
                    "reſearch/x.jpg"):  # U+017F long s: NFKC gives research
            self.assertTrue(names_research(rel), rel)

    def test_other_names_are_not_research(self):
        for rel in ("By Location/Trip/x.jpg", "researcher/x.jpg", "By Location/Research notes/x.jpg",
                    "research.jpg", "Trip/research-2025/x.jpg", "Trip/myresearch/x.jpg"):
            self.assertFalse(names_research(rel), rel)


class SelectionRefusesResearch(unittest.TestCase):
    """load_selection on a synthetic archive; every planted file is unreadable, so a read would raise."""

    def setUp(self):
        self.tmp = Path(tempfile.mkdtemp(prefix="g2-selection-"))
        self.arch = self.tmp / "archive"
        generated_image(self.arch / "Trip" / "own.jpg")
        generated_image(self.arch / "Trip" / "Research notes" / "kept.jpg", 1)
        generated_image(self.arch / PLANTED_RESEARCH, 2)
        os.symlink("../research", self.arch / "Trip" / "linked")
        os.symlink("../research/planted-by-g2-test.jpg", self.arch / "Trip" / "alias.jpg")
        os.symlink("loopB", self.arch / "Trip" / "loopA")
        os.symlink("loopA", self.arch / "Trip" / "loopB")
        # A second archive whose research/ folder is itself a link to a vault outside it,
        # and a trip folder that links to the vault directly, never naming research.
        self.arch2 = self.tmp / "archive2"
        generated_image(self.tmp / "vault" / "probe.jpg", 3)
        generated_image(self.arch2 / "Trip" / "own.jpg")
        os.symlink("../vault", self.arch2 / "research")
        os.symlink("../../vault", self.arch2 / "Trip" / "back")
        for f in (self.arch / PLANTED_RESEARCH, self.tmp / "vault" / "probe.jpg"):
            f.chmod(0)
        self.trips = load_trips(paths.DEFAULT_TRIPS)
        self.sel = self.tmp / "selection.csv"

    def tearDown(self):
        for f in (self.arch / PLANTED_RESEARCH, self.tmp / "vault" / "probe.jpg"):
            f.chmod(0o644)
        shutil.rmtree(self.tmp, ignore_errors=True)

    # "cannot resolve ... to rule out research/" also names research/, so each case matches the
    # exact clause of the reason it expects, and a read error cannot pass for a refusal.
    def refused(self, rel, archive=None, pattern="is in a research/ folder; nothing from the archive's research/ folder enters"):
        write_selection(self.sel, ["Trip/own.jpg", rel])
        with self.assertRaises(ConfigError) as cm:
            load_selection(self.sel, self.trips, archive or self.arch)
        msg = str(cm.exception)
        self.assertTrue(msg.startswith(f"{self.sel}:3: "), msg)  # line 3: the planted row, after the header and a good row
        self.assertIn(repr(rel), msg)
        self.assertIn(pattern, msg)
        return msg

    def test_0_the_planted_files_cannot_be_read(self):
        if os.access(self.arch / PLANTED_RESEARCH, os.R_OK):
            self.skipTest("running with privileges that read a mode-000 file")
        with self.assertRaises(PermissionError):
            (self.arch / PLANTED_RESEARCH).read_bytes()
        with self.assertRaises(PermissionError):
            (self.arch / "Trip" / "alias.jpg").read_bytes()

    def test_control_rows_outside_research_pass(self):
        write_selection(self.sel, ["Trip/own.jpg", "Trip/Research notes/kept.jpg"])
        rows = load_selection(self.sel, self.trips, self.arch)
        self.assertEqual([r.archive_path for r in rows], ["Trip/own.jpg", "Trip/Research notes/kept.jpg"])
        self.assertEqual([r.line for r in rows], [2, 3])
        write_selection(self.sel, ["Trip/own.jpg"])
        self.assertEqual(len(load_selection(self.sel, self.trips, self.arch2)), 1)

    def test_a_research_row(self):
        self.refused(PLANTED_RESEARCH)

    def test_a_research_row_in_another_case_or_spelling(self):
        self.refused("RESEARCH/planted-by-g2-test.jpg")
        self.refused("reſearch/planted-by-g2-test.jpg")

    def test_a_row_through_a_linked_folder(self):
        msg = self.refused("Trip/linked/planted-by-g2-test.jpg", pattern="through a symlink")
        self.assertIn("resolves to research/planted-by-g2-test.jpg", msg)

    def test_a_row_through_a_linked_file(self):
        msg = self.refused("Trip/alias.jpg", pattern="through a symlink")
        self.assertIn("resolves to research/planted-by-g2-test.jpg", msg)

    def test_a_link_out_of_the_archive_to_where_research_really_lives(self):
        # The resolved path is outside the archive and names no research folder; only identity catches it.
        msg = self.refused("Trip/back/probe.jpg", archive=self.arch2, pattern="through a symlink")
        self.assertIn("inside the archive's research/ folder", msg)

    def test_a_path_that_cannot_be_resolved_is_refused(self):
        self.refused("Trip/loopA/x.jpg", pattern="cannot resolve archive_path")

    def test_the_first_bad_row_stops_the_whole_selection(self):
        write_selection(self.sel, ["Trip/own.jpg", "Trip/linked/planted-by-g2-test.jpg", PLANTED_RESEARCH])
        with self.assertRaises(ConfigError) as cm:
            load_selection(self.sel, self.trips, self.arch)
        self.assertTrue(str(cm.exception).startswith(f"{self.sel}:3: "), str(cm.exception))


class TripsRefuseResearch(unittest.TestCase):
    def test_a_trip_folder_in_research_is_refused(self):
        tmp = Path(tempfile.mkdtemp(prefix="g2-trips-"))
        try:
            data = json.loads(paths.DEFAULT_TRIPS.read_text(encoding="utf-8"))
            self.assertTrue(load_trips(paths.DEFAULT_TRIPS))  # control: the committed table loads
            data["trips"][0]["archive_folders"] = list(data["trips"][0].get("archive_folders", [])) + ["research/timeline"]
            planted = tmp / "trips.json"
            planted.write_text(json.dumps(data), encoding="utf-8")
            with self.assertRaisesRegex(ConfigError, r"archive folder 'research/timeline' is in a research/ folder"):
                load_trips(planted)
        finally:
            shutil.rmtree(tmp, ignore_errors=True)


def planted_doc(doc, file=PLANTED_RESEARCH, **marks):
    """A copy of doc with one more record: photos[0] under a new id, pointing at `file`."""
    d = copy.deepcopy(doc)
    p = copy.deepcopy(d["photos"][0])
    old = p["id"]
    p["id"] = "planted-research-001"
    p["file"] = file
    p["renditions"]["sizes"] = [
        {k: (v.replace(f"/{old}/", f"/{p['id']}/") if isinstance(v, str) else v) for k, v in s.items()}
        for s in p["renditions"]["sizes"]
    ]
    p.update(marks)
    d["photos"].append(p)
    return d


class ValidatorRefusesResearch(unittest.TestCase):
    """pipeline.validate on the committed content set and hand-planted copies of it."""

    @classmethod
    def setUpClass(cls):
        cls.real = json.loads(paths.DEFAULT_CONTENT_OUT.read_text(encoding="utf-8"))

    def research_errors(self, doc):
        return [e for e in policy_errors(doc) if "research/" in e]

    def test_control_the_committed_set_has_no_research_error(self):
        self.assertEqual(policy_errors(self.real), [])
        self.assertEqual(policy_errors(planted_doc(self.real, file=f"{TRIP_DIR}/2025-02-24/planted.jpg")), [])
        self.assertEqual(policy_errors(planted_doc(self.real, file="By Location/Research notes/x.jpg")), [])

    def test_a_planted_research_record_fails_whatever_its_marks(self):
        for marks in ({}, {"curation": "reject"}, {"curation": "flagship", "people": "none", "final_confirmed": True}):
            errs = self.research_errors(planted_doc(self.real, **marks))
            self.assertEqual(len(errs), 1, (marks, errs))
            self.assertTrue(errs[0].startswith("policy: planted-research-001: file 'research/planted-by-g2-test.jpg'"), errs)

    def test_other_spellings_fail(self):
        for f in ("Research/x.jpg", "By Location/Trip/research/x.jpg", "research\\x.jpg", "/abs/research/x.jpg",
                  "reſearch/x.jpg"):
            self.assertEqual(len(self.research_errors(planted_doc(self.real, file=f))), 1, f)

    def test_a_file_that_is_not_a_path_fails(self):
        for f in (None, 42, ["research", "x.jpg"]):
            errs = [e for e in policy_errors(planted_doc(self.real, file=f)) if "is not a path" in e]
            self.assertEqual(len(errs), 1, f)

    def test_the_cli_exits_1_on_the_planted_record_and_0_without_it(self):
        tmp = Path(tempfile.mkdtemp(prefix="g2-validate-"))
        try:
            good, bad = tmp / "good.json", tmp / "bad.json"
            good.write_text(json.dumps(self.real), encoding="utf-8")
            bad.write_text(json.dumps(planted_doc(self.real)), encoding="utf-8")
            env = dict(os.environ, PYTHONPATH=str(paths.REPO_ROOT))
            run = lambda f: subprocess.run([sys.executable, "-m", "pipeline.validate", str(f)],
                                           cwd=paths.REPO_ROOT, capture_output=True, text=True, env=env)
            ok, ko = run(good), run(bad)
            self.assertEqual(ok.returncode, 0, ok.stderr)
            self.assertEqual(ko.returncode, 1, ko.stdout + ko.stderr)
            self.assertIn("policy: planted-research-001: file 'research/planted-by-g2-test.jpg' is in a research/ folder",
                          ko.stderr)
            self.assertIn("1 error(s)", ko.stdout)
        finally:
            shutil.rmtree(tmp, ignore_errors=True)


def run_pipeline(tmp: Path, sel: Path, out: Path):
    cmd = [
        sys.executable, "-m", "pipeline",
        "--archive", str(tmp / "archive"),
        "--selection", str(sel),
        "--content-out", str(out / "content.json"),
        "--review-out", str(out / "review.csv"),
        "--renditions-dir", str(out / "photos"),
        "--cache-dir", str(out / "cache"),
        "--widths", "480",
    ]
    env = dict(os.environ, PYTHONPATH=str(paths.REPO_ROOT))
    return subprocess.run(cmd, cwd=paths.REPO_ROOT, capture_output=True, text=True, env=env)


@unittest.skipUnless(HAVE_INPUTS, "private archive or exiftool not available on this machine")
class RunStopsOnResearch(unittest.TestCase):
    """The real CLI: a control run writes content.json; planted research rows stop the run with nothing written."""

    @classmethod
    def setUpClass(cls):
        cls.tmp = Path(tempfile.mkdtemp(prefix="g2-run-"))
        arch = cls.tmp / "archive"
        for rel in REAL:
            dest = arch / rel
            dest.parent.mkdir(parents=True, exist_ok=True)
            shutil.copy2(ARCHIVE / rel, dest)
        # The test's own research/ folder, with a generated image (readable: before G2 the run ingested it).
        generated_image(arch / PLANTED_RESEARCH, 4)
        cls.control_sel = cls.tmp / "control.csv"
        write_selection(cls.control_sel, [IPHONE_GPS, NIKON])
        cls.control_out = cls.tmp / "control-out"
        cls.control = run_pipeline(cls.tmp, cls.control_sel, cls.control_out)
        # The links go in after the control run: the trip-folder scan (geo.scan_trip, exiftool -r)
        # would otherwise descend a linked folder, which is outside what this task guards.
        os.symlink("../../../../research", arch / TRIP_DIR / "2025-02-24" / "linked")
        os.symlink("../../../../research/planted-by-g2-test.jpg", arch / TRIP_DIR / "2025-02-24" / "alias.jpg")

    @classmethod
    def tearDownClass(cls):
        shutil.rmtree(cls.tmp, ignore_errors=True)

    def test_0_control_run_writes_content(self):
        self.assertEqual(self.control.returncode, 0, self.control.stdout[-3000:] + self.control.stderr[-3000:])
        doc = json.loads((self.control_out / "content.json").read_text())
        self.assertEqual(sorted(p["file"] for p in doc["photos"]), sorted(REAL))
        self.assertEqual(validate(doc, paths.DEFAULT_SCHEMA, self.control_out / "photos"), [])

    def planted_run(self, name, rel):
        sel = self.tmp / f"{name}.csv"
        write_selection(sel, [IPHONE_GPS, rel, NIKON])
        out = self.tmp / f"{name}-out"
        proc = run_pipeline(self.tmp, sel, out)
        self.assertEqual(proc.returncode, 2, proc.stdout[-3000:] + proc.stderr[-3000:])
        self.assertIn(f"error: {sel}:3: archive_path {rel!r}", proc.stderr)
        self.assertNotIn("cannot resolve", proc.stderr)
        self.assertNotIn("Traceback", proc.stderr)
        # build.py prints "archive:" right after the config loads and before it opens any archive file.
        self.assertFalse([l for l in proc.stdout.splitlines() if l.startswith(("archive:", "selection:"))], proc.stdout)
        self.assertFalse(out.exists(), f"{out} holds {sorted(os.listdir(out)) if out.exists() else []}")
        return proc

    def test_a_planted_research_row_stops_the_run(self):
        proc = self.planted_run("direct", PLANTED_RESEARCH)
        self.assertIn("is in a research/ folder; nothing from the archive's research/ folder enters the pipeline", proc.stderr)

    def test_a_row_through_a_linked_folder_stops_the_run(self):
        proc = self.planted_run("linked", f"{TRIP_DIR}/2025-02-24/linked/planted-by-g2-test.jpg")
        self.assertIn("through a symlink", proc.stderr)

    def test_a_row_through_a_linked_file_stops_the_run(self):
        proc = self.planted_run("alias", f"{TRIP_DIR}/2025-02-24/alias.jpg")
        self.assertIn("through a symlink", proc.stderr)

    def test_a_planted_content_record_fails_the_validator_cli(self):
        doc = json.loads((self.control_out / "content.json").read_text())
        photos = self.control_out / "photos"
        src = photos / doc["photos"][0]["id"]
        dst = photos / "planted-research-001"
        if not dst.exists():
            shutil.copytree(src, dst)  # the planted record's renditions exist, so only the path rule can fail it
        env = dict(os.environ, PYTHONPATH=str(paths.REPO_ROOT))
        results = {}
        for label, f in (("research", PLANTED_RESEARCH), ("control", f"{TRIP_DIR}/2025-02-24/planted.jpg")):
            path = self.tmp / f"planted-{label}.json"
            path.write_text(json.dumps(planted_doc(doc, file=f)), encoding="utf-8")
            results[label] = subprocess.run(
                [sys.executable, "-m", "pipeline.validate", str(path), "--renditions-dir", str(photos)],
                cwd=paths.REPO_ROOT, capture_output=True, text=True, env=env)
        self.assertEqual(results["control"].returncode, 0, results["control"].stderr)
        self.assertEqual(results["research"].returncode, 1, results["research"].stderr)
        self.assertEqual(results["research"].stderr.strip().splitlines(),
                         ["policy: planted-research-001: file 'research/planted-by-g2-test.jpg' is in a research/ folder; "
                          "nothing from the archive's research/ folder may be in the content set"])


if __name__ == "__main__":
    unittest.main()
