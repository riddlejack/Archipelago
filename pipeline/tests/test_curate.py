"""T3 checks: the local curation page, the review.csv round trip, and the pipeline applying marks.

The server tests start the real server (python -m pipeline.curate) on a free
port and talk to it over HTTP. Its content.json, review.csv and renditions come
from a real pipeline run (python -m pipeline) over the fourteen real archive
photos into a temporary directory, so nothing in the repo is written. The
apply tests re-run the real pipeline on three real photos after marking them
through the server. Nothing is mocked. Tests that need the private archive or
exiftool skip visibly when they are absent; the sheet and schema tests do not
need them.
"""

import contextlib
import copy
import csv
import hashlib
import http.client
import io
import json
import os
import re
import shutil
import subprocess
import sys
import tempfile
import threading
import unittest
from contextlib import contextmanager
from pathlib import Path

from pipeline import paths, review
from pipeline.curate import server
from pipeline.validate import validate

ARCHIVE = paths.DEFAULT_ARCHIVE
RESEARCH_CSV = ARCHIVE / "research" / "design-ready-assets.csv"
HAVE_ARCHIVE = ARCHIVE.is_dir() and shutil.which("exiftool") is not None and paths.DEFAULT_SELECTION.is_file()
CAMELS = "morocco-20250403-028"  # riders in frame; people is Jack's to set (DSC_5099, -001 until November 27)
FIGURE = "morocco-20250403-033"  # DSC_5173, -004 until November 27
FLOWERS_CROP = "wyoming-20250809-002"  # same frame as -001 in another crop
# The selection this page was written against (T3, September 29: fourteen photos), less abisko-20250323-001,
# which has since left the content set (5afe8af5, its file replaced by a re-edit), and with Jack's November 27 edits of
# DSC_5099, DSC_5106 and DSC_5173 in place of -001, -002 and -004. The selection has grown to
# about 300; the page tests run the pipeline on these only, as they did then.
T3_PHOTOS = (
    "hallstatt-feb-20250224-001", "abisko-20250322-001", "abisko-20250322-002",
    "morocco-20250403-028", "morocco-20250403-030", "morocco-20250403-036", "morocco-20250403-033",
    "mallorca-20250406-001", "hallstatt-apr-20250427-001", "athens-meteora-20250504-001",
    "athens-meteora-20250504-002", "wyoming-20250809-001", "wyoming-20250809-002",
)


def sha(path: Path) -> str:
    return hashlib.sha256(Path(path).read_bytes()).hexdigest()


def run_pipeline(work: Path, selection: Path = paths.DEFAULT_SELECTION, widths="480"):
    cmd = [
        sys.executable, "-m", "pipeline",
        "--selection", str(selection),
        "--content-out", str(work / "content.json"),
        "--review-out", str(work / "review.csv"),
        "--renditions-dir", str(work / "photos"),
        "--cache-dir", str(work / "cache"),
        "--widths", widths,
    ]
    env = dict(os.environ, PYTHONPATH=str(paths.REPO_ROOT))
    return subprocess.run(cmd, cwd=paths.REPO_ROOT, capture_output=True, text=True, env=env)


@contextmanager
def serve(content: Path, review_csv: Path, renditions: Path):
    """Run the real server as a subprocess on a free port; yield (port, process)."""
    env = dict(os.environ, PYTHONPATH=str(paths.REPO_ROOT), PYTHONUNBUFFERED="1")
    proc = subprocess.Popen(
        [sys.executable, "-m", "pipeline.curate", "--port", "0", "--content", str(content),
         "--review", str(review_csv), "--renditions-dir", str(renditions)],
        cwd=paths.REPO_ROOT, stdout=subprocess.PIPE, stderr=subprocess.PIPE, text=True, env=env,
    )
    drains = []
    try:
        line = proc.stdout.readline()
        m = re.match(r"curation page: http://127\.0\.0\.1:(\d+)/", line)
        if not m:
            proc.kill()
            raise AssertionError(f"server did not start: {line!r} {proc.stderr.read()}")
        # Drain output so the server never blocks on a full pipe.
        drains = [threading.Thread(target=s.read, daemon=True) for s in (proc.stdout, proc.stderr)]
        for t in drains:
            t.start()
        yield int(m.group(1)), proc
    finally:
        proc.terminate()
        proc.wait(timeout=10)
        for t in drains:
            t.join(timeout=5)
        proc.stdout.close()
        proc.stderr.close()


def request(port, method, path, body=None, headers=None):
    conn = http.client.HTTPConnection("127.0.0.1", port, timeout=10)
    h = {"Host": f"127.0.0.1:{port}"}
    data = None
    if body is not None:
        data = body if isinstance(body, bytes) else json.dumps(body).encode()
        h["Content-Type"] = "application/json"
    h.update(headers or {})
    conn.request(method, path, body=data, headers=h)
    res = conn.getresponse()
    payload = res.read()
    conn.close()
    return res.status, res.getheader("Content-Type") or "", payload


def mark(port, pid, **changes):
    """POST marks as the page does (curate.js): with the sha256 of the photo the page shows, when it shows it."""
    state = json.loads(request(port, "GET", "/api/state")[2])
    shown = next((v for v in state.get("photos", []) if v["id"] == pid), None)
    body = {"id": pid, "changes": changes}
    if shown is not None and shown.get("sha256"):  # the page before G1 sent none
        body["sha256"] = shown["sha256"]
    status, _, payload = request(port, "POST", "/api/marks", body)
    return status, json.loads(payload)


def rows_by_id(path: Path) -> dict:
    with open(path, newline="", encoding="utf-8") as f:
        return {r["id"]: r for r in csv.DictReader(f)}


def write_t0_sheet(src: Path, dest: Path):
    """The sheet as T0 wrote it: the seven original columns only."""
    with open(src, newline="", encoding="utf-8") as f:
        rows = list(csv.DictReader(f))
    with open(dest, "w", newline="", encoding="utf-8") as f:
        w = csv.DictWriter(f, fieldnames=review.BASE_COLUMNS, extrasaction="ignore", lineterminator="\n")
        w.writeheader()
        w.writerows(rows)


def t0_sheet_from_content(content: Path, dest: Path, ids=None):
    """A T0-format sheet (the seven original columns) with one unmarked row per photo in `content` (or per photo
    whose id is in `ids`).

    Built from content.json rather than copied from the committed review.csv: that sheet holds Jack's own
    notes, is not part of the public repository, and keeps rows for photos that have since left content.json;
    the tests that use this are about review.py, not about those rows."""
    photos = json.loads(Path(content).read_text(encoding="utf-8"))["photos"]
    if ids is not None:
        photos = [p for p in photos if p["id"] in ids]
    rows = [
        {**review.pipeline_columns(p, paths.REPO_ROOT, paths.DEFAULT_RENDITIONS_DIR),
         "curation": p.get("curation") or "candidate",
         "final_confirmed": "true" if p.get("final_confirmed") else "false",
         "notes": ""}
        for p in photos
    ]
    with open(dest, "w", newline="", encoding="utf-8") as f:
        w = csv.DictWriter(f, fieldnames=review.BASE_COLUMNS, extrasaction="ignore", lineterminator="\n")
        w.writeheader()
        w.writerows(rows)


class SchemaAgreement(unittest.TestCase):
    def test_mark_values_are_the_schema_enums(self):
        schema = json.loads(paths.DEFAULT_SCHEMA.read_text(encoding="utf-8"))
        photo = schema["$defs"]["photo"]["properties"]
        self.assertEqual(list(review.CURATION_ORDER), photo["curation"]["enum"])
        self.assertEqual(list(review.PEOPLE_ORDER), photo["people"]["enum"])


class Sheet(unittest.TestCase):
    """review.py on its own, against a copy of the committed content.json and a T0 sheet built from it."""

    def setUp(self):
        self.tmp = Path(tempfile.mkdtemp(prefix="t3-sheet-"))
        self.content = self.tmp / "content.json"
        shutil.copy2(paths.DEFAULT_CONTENT_OUT, self.content)
        self.sheet = self.tmp / "review.csv"
        t0_sheet_from_content(self.content, self.sheet)
        self.photos = json.loads(self.content.read_text())["photos"]
        self.cfg = server.Config(self.content, self.sheet, self.tmp / "photos")

    def tearDown(self):
        shutil.rmtree(self.tmp, ignore_errors=True)

    def edit(self, pid, **values):
        with open(self.sheet, newline="", encoding="utf-8") as f:
            reader = csv.DictReader(f)
            fields, rows = list(reader.fieldnames), list(reader)
        for k in values:
            if k not in fields:
                fields.append(k)
        for r in rows:
            if r["id"] == pid:
                r.update(values)
        with open(self.sheet, "w", newline="", encoding="utf-8") as f:
            w = csv.DictWriter(f, fieldnames=fields, lineterminator="\n")
            w.writeheader()
            w.writerows(rows)

    def test_t0_sheet_without_added_columns_reads_as_unset(self):
        rv = review.read_review(self.sheet)
        self.assertEqual(sorted(rv), sorted(p["id"] for p in self.photos))
        for pid, r in rv.items():
            self.assertEqual((r["people"], r["wrong_version"]), ("", False), pid)

    def test_bad_people_value_is_refused_with_its_line(self):
        self.edit(CAMELS, people="maybe")
        with self.assertRaisesRegex(review.ReviewError, r"review\.csv:\d+: people 'maybe' is not blank or one of"):
            review.read_review(self.sheet)

    def test_confirmed_final_and_wrong_version_together_are_refused(self):
        self.edit(CAMELS, final_confirmed="true", wrong_version="true")
        with self.assertRaisesRegex(review.ReviewError, "both true"):
            review.read_review(self.sheet)

    def test_byte_order_mark_from_a_spreadsheet_is_accepted(self):
        self.sheet.write_bytes(b"\xef\xbb\xbf" + self.sheet.read_bytes())
        self.assertEqual(len(review.read_review(self.sheet)), len(self.photos))

    def test_apply_sets_people_and_wrong_version_only_when_marked(self):
        self.edit(CAMELS, people="strangers", curation="keep")
        self.edit(FLOWERS_CROP, wrong_version="true")
        photos = copy.deepcopy(self.photos)
        review.apply_review(photos, review.read_review(self.sheet))
        by = {p["id"]: p for p in photos}
        self.assertEqual((by[CAMELS]["people"], by[CAMELS]["curation"]), ("strangers", "keep"))
        self.assertIs(by[FLOWERS_CROP]["wrong_version"], True)
        untouched = [p for p in photos if p["id"] not in (CAMELS, FLOWERS_CROP)]
        self.assertTrue(untouched)
        for p in untouched:
            self.assertNotIn("people", p)
            self.assertNotIn("wrong_version", p)
        self.assertEqual(validate({"generated_at": "2026-09-29T00:00:00Z", "photos": photos,
                                   "trips": json.loads(self.content.read_text())["trips"],
                                   "stories": [], "rooms": []}, paths.DEFAULT_SCHEMA), [])

    def test_mark_saved_while_the_pipeline_runs_is_kept(self):
        # The pipeline reads the sheet at the start of a run ...
        rv = review.read_review(self.sheet)
        # ... Jack marks a photo on the page before the run writes the sheet back ...
        server.save_marks(self.cfg, CAMELS, {"curation": "keep", "people": "strangers"})
        # ... and the run's write keeps his newer mark instead of overwriting it.
        review.write_review(self.sheet, self.photos, rv, paths.REPO_ROOT, self.tmp / "photos")
        after = review.read_review(self.sheet)
        self.assertEqual((after[CAMELS]["curation"], after[CAMELS]["people"]), ("keep", "strangers"))
        self.assertEqual(len(after), len(self.photos))

    def test_g1_a_mark_saved_during_a_run_for_the_old_bytes_is_cleared_when_the_run_writes(self):
        # The run reads the sheet, Jack marks CAMELS on the page (bound to content.json's sha256, the bytes he
        # sees), and the run, which produced other bytes for CAMELS, writes the sheet back. Its newer marks are
        # kept except people and final_confirmed, which were made for the old bytes.
        rv = review.read_review(self.sheet)
        old = next(p["sha256"] for p in self.photos if p["id"] == CAMELS)
        server.save_marks(self.cfg, CAMELS, {"curation": "keep", "people": "strangers", "final_confirmed": True,
                                             "notes": "marked mid-run"})
        self.assertEqual(rows_by_id(self.sheet)[CAMELS]["sha256"], old)
        new = hashlib.sha256(b"G1 test: stands for the bytes the run produced").hexdigest()
        photos = copy.deepcopy(self.photos)
        next(p for p in photos if p["id"] == CAMELS)["sha256"] = new
        err = io.StringIO()
        with contextlib.redirect_stderr(err):
            review.write_review(self.sheet, photos, rv, paths.REPO_ROOT, self.tmp / "photos")
        row = rows_by_id(self.sheet)[CAMELS]
        self.assertEqual((row["curation"], row["notes"], row["people"], row["final_confirmed"], row["sha256"]),
                         ("keep", "marked mid-run", "", "false", new))
        self.assertRegex(err.getvalue(), rf"(?m)^cleared: {CAMELS} \(.*\): marked people strangers, final_confirmed true "
                                         rf"against sha256 {old[:12]}…, but the file is now {new[:12]}…")

    def test_g7_a_save_never_binds_a_clearance_mark_recorded_with_no_sha256(self):
        # The G1 verifier's finding 1. CAMELS holds people and final_confirmed in a row with no sha256 (this
        # T0-format sheet has no sha256 column; a pre-G1 sheet or a hand-blanked cell reads the same). Those
        # marks were tied to no file, and the pipeline clears them (G1). Before G7 a save of any other mark
        # wrote content.json's sha256 into the row, and the next run kept them.
        current = next(p["sha256"] for p in self.photos if p["id"] == CAMELS)
        self.edit(CAMELS, people="strangers", final_confirmed="true")
        # A save of other marks is kept and leaves the row bound to no file ...
        for changes in ({"curation": "keep"}, {"notes": "unrelated"}, {"wrong_version": False}):
            server.save_marks(self.cfg, CAMELS, changes, shown_sha256=current)
            row = rows_by_id(self.sheet)[CAMELS]
            self.assertEqual((row["people"], row["final_confirmed"], row["sha256"]), ("strangers", "true", ""), changes)
        self.assertEqual((row["curation"], row["notes"]), ("keep", "unrelated"))
        # ... so the pipeline's rule still clears both marks.
        _, cleared = review.bind_clearance(copy.deepcopy(self.photos), review.read_review(self.sheet))
        self.assertEqual([pid for pid, _ in cleared], [CAMELS])
        # Setting one clearance mark while the other has no sha256 would bind the other: refused, nothing written.
        before = self.sheet.read_bytes()
        for changes in ({"people": "none"}, {"final_confirmed": True, "wrong_version": False}):
            with self.assertRaises(server.MarkError) as caught:
                server.save_marks(self.cfg, CAMELS, changes, shown_sha256=current)
            self.assertEqual(caught.exception.status, 409, changes)
            self.assertIn("with no sha256 recorded", caught.exception.message)
            self.assertEqual(self.sheet.read_bytes(), before, changes)
        # Clearing one is saved and binds nothing; setting both again binds them to the bytes shown.
        server.save_marks(self.cfg, CAMELS, {"people": ""}, shown_sha256=current)
        row = rows_by_id(self.sheet)[CAMELS]
        self.assertEqual((row["people"], row["final_confirmed"], row["sha256"]), ("", "true", ""))
        server.save_marks(self.cfg, CAMELS, {"people": "none", "final_confirmed": True}, shown_sha256=current)
        row = rows_by_id(self.sheet)[CAMELS]
        self.assertEqual((row["people"], row["final_confirmed"], row["sha256"]), ("none", "true", current))

    def test_parallel_saves_are_all_kept(self):
        ids = [p["id"] for p in self.photos]
        errors = []

        def save(i, pid):
            try:
                server.save_marks(self.cfg, pid, {"notes": f"note {i}", "people": review.PEOPLE_ORDER[i % 4]})
            except Exception as e:  # reported below, never swallowed
                errors.append(e)

        threads = [threading.Thread(target=save, args=(i, pid)) for i, pid in enumerate(ids)]
        for t in threads:
            t.start()
        for t in threads:
            t.join()
        self.assertEqual(errors, [])
        after = review.read_review(self.sheet)
        for i, pid in enumerate(ids):
            self.assertEqual((after[pid]["notes"], after[pid]["people"]), (f"note {i}", review.PEOPLE_ORDER[i % 4]))


@unittest.skipUnless(HAVE_ARCHIVE, "private archive or exiftool not available on this machine")
class Page(unittest.TestCase):
    """The page over HTTP, on a real pipeline run of the T3 photos (T3_PHOTOS) into a temp dir."""

    @classmethod
    def setUpClass(cls):
        cls.base = Path(tempfile.mkdtemp(prefix="t3-page-"))
        shutil.copy2(paths.DEFAULT_CONTENT_OUT, cls.base / "content.json")  # id registry
        registry = json.loads((cls.base / "content.json").read_text(encoding="utf-8"))["photos"]
        wanted = {p["file"] for p in registry if p["id"] in T3_PHOTOS}
        with open(paths.DEFAULT_SELECTION, newline="", encoding="utf-8") as f:
            reader = csv.DictReader(f)
            rows = [r for r in reader if r["archive_path"] in wanted]
            fields = reader.fieldnames
        if len(rows) != len(wanted):  # 13 files: the two Wyoming flower photos are crops of one frame
            raise AssertionError(f"selection.csv has {len(rows)} rows for the T3 photos' {len(wanted)} files")
        selection = cls.base / "selection.csv"
        with open(selection, "w", newline="", encoding="utf-8") as f:
            w = csv.DictWriter(f, fieldnames=fields)
            w.writeheader()
            w.writerows(rows)
        t0_sheet_from_content(cls.base / "content.json", cls.base / "review.csv", ids=T3_PHOTOS)
        cls.proc = run_pipeline(cls.base, selection, widths="480,960")
        if cls.proc.returncode != 0:
            raise AssertionError(cls.proc.stdout + cls.proc.stderr)

    @classmethod
    def tearDownClass(cls):
        shutil.rmtree(cls.base, ignore_errors=True)

    def setUp(self):
        self.work = Path(tempfile.mkdtemp(prefix="t3-page-case-"))
        for name in ("content.json", "review.csv"):
            shutil.copy2(self.base / name, self.work / name)
        self.content, self.sheet, self.photos_dir = self.work / "content.json", self.work / "review.csv", self.base / "photos"
        self.doc = json.loads(self.content.read_text())

    def tearDown(self):
        shutil.rmtree(self.work, ignore_errors=True)

    def serve(self, content=None):
        return serve(content or self.content, self.sheet, self.photos_dir)

    def test_page_lists_every_photo_with_thumbnail_place_date_and_curation(self):
        with self.serve() as (port, _):
            status, ctype, html = request(port, "GET", "/")
            self.assertEqual((status, ctype.split(";")[0]), (200, "text/html"))
            self.assertIn(b'src="/curate.js"', html)
            for asset in ("/curate.js", "/curate.css"):
                self.assertEqual(request(port, "GET", asset)[0], 200, asset)
            status, _, body = request(port, "GET", "/api/state")
            self.assertEqual(status, 200)
            state = json.loads(body)
            self.assertEqual([v["id"] for v in state["photos"]], [p["id"] for p in self.doc["photos"]])
            self.assertEqual(len(state["photos"]), len(T3_PHOTOS))
            self.assertEqual(state["withheld"], 0)
            for p, v in zip(self.doc["photos"], state["photos"]):
                self.assertEqual(v["place"], p["place"])
                self.assertEqual(v["date"], p["time"]["corrected_local"][:10])
                self.assertEqual(v["applied"]["curation"], p["curation"])
                self.assertEqual(v["marks"]["curation"], "candidate")
                self.assertEqual(v["pending"], [])
                self.assertEqual(v["thumb"], f"/photos/{p['id']}/480.webp")
                status, ctype, img = request(port, "GET", v["thumb"])
                self.assertEqual((status, ctype), (200, "image/webp"))
                self.assertEqual(img, (self.photos_dir / p["id"] / "480.webp").read_bytes())

    def test_missing_renditions_are_named_not_replaced(self):
        empty = self.work / "no-renditions"
        empty.mkdir()
        with serve(self.content, self.sheet, empty) as (port, _):
            state = json.loads(request(port, "GET", "/api/state")[2])
            self.assertEqual(len(state["photos"]), len(T3_PHOTOS))
            for v in state["photos"]:
                self.assertIsNone(v["thumb"])
                self.assertEqual(v["srcset"], "")
                self.assertTrue(v["missing_thumb"].endswith(f"{v['id']}/480.webp"), v["missing_thumb"])
                self.assertEqual(request(port, "GET", f"/photos/{v['id']}/480.webp")[0], 404)

    def test_marking_keep_writes_review_csv_and_leaves_content_json_alone(self):
        content_before = sha(self.content)
        rows_before = rows_by_id(self.sheet)
        with self.serve() as (port, _):
            status, state = mark(port, CAMELS, curation="keep", people="strangers")
            self.assertEqual(status, 200, state)
            v = next(x for x in state["photos"] if x["id"] == CAMELS)
            self.assertEqual((v["marks"]["curation"], v["marks"]["people"]), ("keep", "strangers"))
            self.assertEqual((v["applied"]["curation"], v["applied"]["people"]), ("candidate", ""))
            self.assertEqual(v["pending"], ["curation", "people"])
        self.assertEqual(sha(self.content), content_before)
        after = rows_by_id(self.sheet)
        self.assertEqual((after[CAMELS]["curation"], after[CAMELS]["people"]), ("keep", "strangers"))
        for pid, row in rows_before.items():
            if pid != CAMELS:
                self.assertEqual(after[pid], row, pid)

    def test_every_mark_round_trips_through_review_csv(self):
        note = 'Two riders, "guides" not friends,\nsecond line: é, 日本'
        with self.serve() as (port, _):
            steps = [
                ({"curation": "flagship"}, {"curation": "flagship"}),
                ({"curation": "reject"}, {"curation": "reject"}),
                ({"final_confirmed": True, "wrong_version": False}, {"final_confirmed": True}),
                ({"final_confirmed": False, "wrong_version": True}, {"final_confirmed": False, "wrong_version": True}),
                ({"notes": note}, {"notes": note}),
                *[({"people": v}, {"people": v}) for v in review.PEOPLE_ORDER],
                ({"people": ""}, {"people": ""}),
                ({"curation": "candidate", "wrong_version": False}, {"curation": "candidate", "wrong_version": False}),
            ]
            for changes, expect in steps:
                status, state = mark(port, FIGURE, **changes)
                self.assertEqual(status, 200, (changes, state))
                on_disk = review.read_review(self.sheet)[FIGURE]
                for k, want in expect.items():
                    self.assertEqual(on_disk[k], want, changes)
                    self.assertEqual(next(x for x in state["photos"] if x["id"] == FIGURE)["marks"][k], want)
            status, _, body = request(port, "GET", "/api/state")
            self.assertEqual(json.loads(body)["photos"][[p["id"] for p in self.doc["photos"]].index(FIGURE)]["marks"]["notes"], note)

    def test_invalid_marks_are_refused_and_nothing_is_written(self):
        before = self.sheet.read_bytes()
        with self.serve() as (port, _):
            cases = [
                ({"id": CAMELS, "changes": {"people": "maybe"}}, 400, "people 'maybe'"),
                ({"id": CAMELS, "changes": {"curation": "promote"}}, 400, "curation 'promote'"),
                ({"id": CAMELS, "changes": {"final_confirmed": True, "wrong_version": True}}, 400, "both true"),
                ({"id": CAMELS, "changes": {"final_confirmed": "yes"}}, 400, "true or false"),
                ({"id": CAMELS, "changes": {"title": "renamed"}}, 400, "unknown field"),
                ({"id": CAMELS, "changes": {}}, 400, "non-empty"),
                ({"id": "no-such-photo-001", "changes": {"curation": "keep"}}, 404, "no photo"),
            ]
            for body, want_status, want_text in cases:
                status, _, payload = request(port, "POST", "/api/marks", body)
                self.assertEqual(status, want_status, body)
                self.assertIn(want_text, json.loads(payload)["error"], body)
        self.assertEqual(self.sheet.read_bytes(), before)

    def test_a_hand_edit_error_in_the_sheet_blocks_saving_instead_of_being_overwritten(self):
        rows = rows_by_id(self.sheet)
        rows[FIGURE]["curation"] = "maybe"
        with open(self.sheet, "w", newline="", encoding="utf-8") as f:
            w = csv.DictWriter(f, fieldnames=review.COLUMNS, lineterminator="\n")
            w.writeheader()
            w.writerows(rows.values())
        before = self.sheet.read_bytes()
        with self.serve() as (port, _):
            state = json.loads(request(port, "GET", "/api/state")[2])
            self.assertIn("curation 'maybe'", state["review_error"])
            status, body = mark(port, CAMELS, curation="keep")
            self.assertEqual(status, 409)
            self.assertIn("nothing was saved", body["error"])
        self.assertEqual(self.sheet.read_bytes(), before)

    def test_other_sites_cannot_read_or_post(self):
        before = self.sheet.read_bytes()
        with self.serve() as (port, _):
            self.assertEqual(request(port, "GET", "/api/state", headers={"Host": "evil.example"})[0], 403)
            self.assertEqual(request(port, "GET", "/api/state", headers={"Host": f"evil.example:{port}"})[0], 403)
            body = {"id": CAMELS, "changes": {"curation": "keep"}}
            self.assertEqual(request(port, "POST", "/api/marks", body, {"Origin": "http://evil.example"})[0], 403)
            self.assertEqual(request(port, "POST", "/api/marks", body, {"Host": "evil.example"})[0], 403)
            self.assertEqual(request(port, "POST", "/api/marks", json.dumps(body).encode(),
                                     {"Content-Type": "text/plain"})[0], 415)
            self.assertEqual(request(port, "POST", "/api/marks", body, {"Origin": f"http://127.0.0.1:{port}"})[0], 200)
        after = rows_by_id(self.sheet)
        self.assertEqual(after[CAMELS]["curation"], "keep")  # only the same-origin post landed
        self.assertNotEqual(self.sheet.read_bytes(), before)

    def test_only_listed_renditions_are_served(self):
        pid = self.doc["photos"][0]["id"]
        with self.serve() as (port, _):
            for path in (
                f"/photos/{pid}/480.avif",  # listed, but the page only serves webp
                f"/photos/{pid}/2200.webp",  # not produced by this run
                "/photos/../content.json",
                "/photos/%2e%2e/%2e%2e/review.csv",
                f"/photos/{pid}/../../../pipeline/config/selection.csv",
                "/review.csv", "/content.json", "/curate.sh", "/tools/curation/curate.sh",
                "/pipeline/config/trips.json", "/index.html/../../README.md",
            ):
                status, _, payload = request(port, "GET", path)
                self.assertEqual(status, 404, path)
                self.assertNotIn(b"archive_path", payload, path)

    def test_g1_setting_people_or_final_needs_the_sha256_of_the_photo_the_page_showed(self):
        before = self.sheet.read_bytes()
        current = next(p["sha256"] for p in self.doc["photos"] if p["id"] == CAMELS)
        other = hashlib.sha256(b"G1 test: a photo the page no longer shows").hexdigest()
        with self.serve() as (port, _):
            for changes in ({"people": "none"}, {"final_confirmed": True}, {"curation": "keep", "people": "strangers"}):
                status, _, payload = request(port, "POST", "/api/marks", {"id": CAMELS, "changes": changes})
                self.assertEqual(status, 400, changes)
                self.assertIn("sha256 of the photo the page showed", json.loads(payload)["error"])
                status, _, payload = request(port, "POST", "/api/marks", {"id": CAMELS, "sha256": other, "changes": changes})
                self.assertEqual(status, 409, changes)
                self.assertIn(f"changed since this page loaded it (it showed sha256 {other[:12]}…, content.json now has "
                              f"{current[:12]}…)", json.loads(payload)["error"])
            self.assertEqual(self.sheet.read_bytes(), before, "nothing was saved")
            # Marks that clear nobody for publishing need no sha256.
            for changes in ({"curation": "keep"}, {"people": ""}, {"final_confirmed": False}, {"notes": "n"}):
                self.assertEqual(request(port, "POST", "/api/marks", {"id": CAMELS, "changes": changes})[0], 200, changes)
            status, _, payload = request(port, "POST", "/api/marks", {"id": CAMELS, "sha256": current,
                                                                     "changes": {"people": "none"}})
            self.assertEqual(status, 200, payload)
        self.assertEqual((rows_by_id(self.sheet)[CAMELS]["people"], rows_by_id(self.sheet)[CAMELS]["sha256"]),
                         ("none", current))

    def test_g1_the_state_names_each_photo_sha256_and_a_save_records_it_in_the_row(self):
        with self.serve() as (port, _):
            state = json.loads(request(port, "GET", "/api/state")[2])
            self.assertEqual({v["id"]: v["sha256"] for v in state["photos"]},
                             {p["id"]: p["sha256"] for p in self.doc["photos"]})
            self.assertEqual(mark(port, FIGURE, final_confirmed=True)[0], 200)
        self.assertEqual(rows_by_id(self.sheet)[FIGURE]["sha256"],
                         next(p["sha256"] for p in self.doc["photos"] if p["id"] == FIGURE))

    def test_g1_renditions_that_are_not_the_files_content_json_records_are_not_shown(self):
        # A pipeline run that failed after rendering leaves newer files under the older record. Planted here by
        # copying another real photo's rendition over FIGURE's, in a copy of the renditions folder.
        pdir = self.work / "photos"
        shutil.copytree(self.photos_dir, pdir)
        other = next(p["id"] for p in self.doc["photos"] if p["id"] != FIGURE)
        shutil.copyfile(pdir / other / "480.webp", pdir / FIGURE / "480.webp")
        before = self.sheet.read_bytes()
        with serve(self.content, self.sheet, pdir) as (port, _):
            state = json.loads(request(port, "GET", "/api/state")[2])
            v = next(x for x in state["photos"] if x["id"] == FIGURE)
            self.assertIsNone(v["thumb"])
            self.assertEqual(v["srcset"], "")
            self.assertIn(f"/photos/{FIGURE}/480.webp is not the file content.json records", v["stale_thumb"])
            self.assertEqual([x["id"] for x in state["photos"] if x["thumb"] is None], [FIGURE])
            status, _, payload = request(port, "GET", f"/photos/{FIGURE}/480.webp")
            self.assertEqual(status, 409)
            self.assertNotEqual(payload, (pdir / FIGURE / "480.webp").read_bytes())
            self.assertEqual(request(port, "GET", f"/photos/{other}/480.webp")[0], 200)
            for changes in ({"people": "none"}, {"final_confirmed": True}):
                status, body = mark(port, FIGURE, **changes)
                self.assertEqual(status, 409, changes)
                self.assertIn("so the page cannot show the file content.json records", body["error"])
            self.assertEqual(self.sheet.read_bytes(), before)
            self.assertEqual(mark(port, FIGURE, curation="reject")[0], 200)  # never clears it for publishing

    def test_g1_a_row_marked_for_other_bytes_is_refused_until_the_pipeline_runs(self):
        rows = rows_by_id(self.sheet)
        rows[CAMELS]["sha256"] = hashlib.sha256(b"G1 test: bytes the row was marked against").hexdigest()
        with open(self.sheet, "w", newline="", encoding="utf-8") as f:
            w = csv.DictWriter(f, fieldnames=review.COLUMNS, lineterminator="\n")
            w.writeheader()
            w.writerows(rows.values())
        before = self.sheet.read_bytes()
        with self.serve() as (port, _):
            status, body = mark(port, CAMELS, curation="keep")
            self.assertEqual(status, 409)
            self.assertIn("was marked against sha256", body["error"])
        self.assertEqual(self.sheet.read_bytes(), before)

    def test_nothing_from_the_research_folder_is_displayed(self):
        # Planted: a record whose source is in the archive's research/ folder, with a
        # real rendition behind it, so only the withholding rule keeps it off the page.
        doc = copy.deepcopy(self.doc)
        planted = copy.deepcopy(doc["photos"][0])
        planted["id"] = "planted-research-001"
        planted["file"] = "research/planted-by-t3-test.jpg"
        planted["title"] = "PLANTED RESEARCH RECORD"
        planted["renditions"]["sizes"] = [
            {"w": s["w"], "avif": s["avif"], "webp": s["webp"].replace(doc["photos"][0]["id"], planted["id"])}
            for s in planted["renditions"]["sizes"]
        ]
        doc["photos"].append(planted)
        pdir = self.work / "photos"
        shutil.copytree(self.photos_dir, pdir)
        shutil.copytree(pdir / doc["photos"][0]["id"], pdir / planted["id"])
        planted_content = self.work / "planted.json"
        planted_content.write_text(json.dumps(doc), encoding="utf-8")
        with serve(planted_content, self.sheet, pdir) as (port, _):
            state = json.loads(request(port, "GET", "/api/state")[2])
            self.assertEqual(state["withheld"], 1)
            self.assertEqual(len(state["photos"]), len(T3_PHOTOS))
            self.assertEqual(request(port, "GET", f"/photos/{planted['id']}/480.webp")[0], 404)
            self.assertEqual(mark(port, planted["id"], curation="keep")[0], 404)
            bodies = b"".join(request(port, "GET", p)[2] for p in ("/", "/curate.js", "/curate.css", "/api/state"))
            for needle in (b"planted-research-001", b"PLANTED RESEARCH RECORD", b"research/"):
                self.assertNotIn(needle, bodies)

    @unittest.skipUnless(RESEARCH_CSV.is_file(), "archive research/design-ready-assets.csv not on this machine")
    def test_no_research_text_reaches_the_page(self):
        # The archive's research notes on these same photos (curatorial notes, selection
        # status, provenance, verification, catalogue paths and times) must not appear in
        # anything served. Short slug columns (role, cluster_id) are left out: they
        # coincide with public words such as place names.
        with open(RESEARCH_CSV, newline="", encoding="utf-8") as f:
            rows = list(csv.DictReader(f))
        columns = ("curatorial_note", "selection_status", "provenance", "file_verification",
                   "original_path", "capture_datetime_catalog")
        needles = {r[c].strip() for r in rows for c in columns if len((r.get(c) or "").strip()) >= 8}
        self.assertGreater(len(needles), 20)
        with self.serve() as (port, _):
            mark(port, CAMELS, notes="a note of Jack's own")
            served = b"".join(request(port, "GET", p)[2] for p in ("/", "/curate.js", "/curate.css", "/api/state"))
        text = served.decode("utf-8")
        leaked = sorted(n for n in needles if n in text)
        self.assertEqual(leaked, [])


class ResearchRule(unittest.TestCase):
    """G1 (G2's finding 3): the page withholds a research/ source by the same rule as pipeline.validate
    (config.names_research) and the site's withheldReasons. Records are planted paths; no file is read."""

    WITHHELD = ["research/x.jpg", "Research/x.jpg", "RESEARCH/x.jpg", "By Location/Trip/research/x.jpg",
                "research\\x.jpg", "./research/x.jpg", "re\u017fearch/x.jpg", "\uff52esearch/x.jpg", "Trip/Research/y/x.jpg"]
    SHOWN = ["By Location/Research notes/x.jpg", "researcher/x.jpg", "Trip/research-2025/x.jpg", "research.jpg",
             "By Location/2025 Abroad/Austria - Hallstatt - February/2025-02-24/x.jpg"]

    def test_research_spellings_are_withheld_and_near_misses_are_not(self):
        from pipeline.config import names_research

        for f in self.WITHHELD:
            self.assertEqual(server.withheld_reason({"file": f}), "source is in the archive's research folder", f)
            self.assertTrue(names_research(f), f)
        for f in self.SHOWN:
            self.assertIsNone(server.withheld_reason({"file": f}), f)
            self.assertFalse(names_research(f), f)

    def test_a_file_that_is_not_a_path_is_withheld_and_a_record_without_file_is_not(self):
        for bad in (None, 7, ["research", "x.jpg"], {"path": "x.jpg"}):
            self.assertEqual(server.withheld_reason({"file": bad}), "source is not a path", bad)
        self.assertIsNone(server.withheld_reason({"curation": "keep"}))

    @unittest.skipUnless(shutil.which("node"), "node not on PATH")
    def test_the_page_and_the_site_policy_agree_on_every_case(self):
        cases = [{"curation": "keep", "file": f} for f in self.WITHHELD + self.SHOWN] + [
            {"curation": "keep", "file": b} for b in (None, 7, ["x"])] + [{"curation": "keep"}]
        script = ("import { pathToFileURL } from 'node:url'; "
                  "const { withheldReasons } = await import(pathToFileURL(process.argv[1]).href); "
                  "console.log(JSON.stringify(JSON.parse(process.argv[2]).map((p) => withheldReasons(p))));")
        out = subprocess.run(["node", "--input-type=module", "-e", script,
                              str(paths.REPO_ROOT / "site" / "src" / "lib" / "content.ts"), json.dumps(cases)],
                             capture_output=True, text=True, cwd=paths.REPO_ROOT / "site")
        self.assertEqual(out.returncode, 0, out.stderr)
        site = [bool({"research-folder", "file-unknown"} & set(r)) for r in json.loads(out.stdout)]
        page = [server.withheld_reason(c) is not None for c in cases]
        self.assertEqual(page, site, list(zip(cases, page, site)))
        self.assertEqual(sum(site), len(self.WITHHELD) + 3)


@unittest.skipUnless(HAVE_ARCHIVE, "private archive or exiftool not available on this machine")
class PipelineAppliesMarks(unittest.TestCase):
    """Mark through the server, then re-run the real pipeline on three real photos."""

    def setUp(self):
        self.work = Path(tempfile.mkdtemp(prefix="t3-apply-"))
        registry = json.loads(paths.DEFAULT_CONTENT_OUT.read_text(encoding="utf-8"))["photos"]
        wanted = {p["file"] for p in registry if p["id"] in (CAMELS, FIGURE, FLOWERS_CROP)}
        with open(paths.DEFAULT_SELECTION, newline="", encoding="utf-8") as f:
            reader = csv.DictReader(f)
            rows = [r for r in reader if r["archive_path"] in wanted]
            fields = reader.fieldnames
        self.assertEqual(len(rows), 3)
        self.selection = self.work / "selection.csv"
        with open(self.selection, "w", newline="", encoding="utf-8") as f:
            w = csv.DictWriter(f, fieldnames=fields)
            w.writeheader()
            w.writerows(rows)
        shutil.copy2(paths.DEFAULT_CONTENT_OUT, self.work / "content.json")  # id registry
        self.content, self.sheet = self.work / "content.json", self.work / "review.csv"
        proc = self.run_pipeline()
        self.assertEqual(proc.returncode, 0, proc.stdout + proc.stderr)
        self.assertEqual(sorted(self.photos()), sorted([CAMELS, FIGURE, FLOWERS_CROP]))

    def tearDown(self):
        shutil.rmtree(self.work, ignore_errors=True)

    def run_pipeline(self):
        return run_pipeline(self.work, self.selection)

    def photos(self):
        return {p["id"]: p for p in json.loads(self.content.read_text())["photos"]}

    def serve(self):
        return serve(self.content, self.sheet, self.work / "photos")

    def test_marks_apply_only_when_the_pipeline_runs_again(self):
        with self.serve() as (port, _):
            self.assertEqual(mark(port, CAMELS, curation="keep", people="strangers", notes="private note")[0], 200)
            self.assertEqual(mark(port, FIGURE, curation="flagship", final_confirmed=True)[0], 200)
            self.assertEqual(mark(port, FLOWERS_CROP, wrong_version=True, people="none")[0], 200)
            before = self.content.read_bytes()
            # Planted negative: marked, but content.json is untouched until the pipeline runs.
            self.assertEqual(self.photos()[CAMELS]["curation"], "candidate")
            self.assertNotIn("people", self.photos()[CAMELS])
            proc = self.run_pipeline()
            self.assertEqual(proc.returncode, 0, proc.stdout + proc.stderr)
            self.assertNotEqual(self.content.read_bytes(), before)
            state = json.loads(request(port, "GET", "/api/state")[2])
            self.assertEqual({v["id"]: v["pending"] for v in state["photos"]},
                             {CAMELS: [], FIGURE: [], FLOWERS_CROP: []})
        p = self.photos()
        self.assertEqual((p[CAMELS]["curation"], p[CAMELS]["people"]), ("keep", "strangers"))
        self.assertNotIn("wrong_version", p[CAMELS])
        self.assertEqual((p[FIGURE]["curation"], p[FIGURE]["final_confirmed"]), ("flagship", True))
        self.assertNotIn("people", p[FIGURE])
        self.assertEqual((p[FLOWERS_CROP]["wrong_version"], p[FLOWERS_CROP]["people"]), (True, "none"))
        self.assertEqual(p[FLOWERS_CROP]["curation"], "candidate")
        self.assertNotIn("private note", self.content.read_text())  # notes never enter content.json
        doc = json.loads(self.content.read_text())
        self.assertEqual(validate(doc, paths.DEFAULT_SCHEMA, self.work / "photos"), [])
        rows = rows_by_id(self.sheet)
        self.assertEqual((rows[CAMELS]["curation"], rows[CAMELS]["people"], rows[CAMELS]["notes"]),
                         ("keep", "strangers", "private note"))
        self.assertEqual((rows[FLOWERS_CROP]["wrong_version"], rows[FLOWERS_CROP]["final_confirmed"]), ("true", "false"))

        # Clearing marks on the page removes the keys on the next run.
        with self.serve() as (port, _):
            self.assertEqual(mark(port, CAMELS, people="")[0], 200)
            self.assertEqual(mark(port, FLOWERS_CROP, wrong_version=False)[0], 200)
        self.assertEqual(self.run_pipeline().returncode, 0)
        p = self.photos()
        self.assertNotIn("people", p[CAMELS])
        self.assertNotIn("wrong_version", p[FLOWERS_CROP])

    def test_g7_an_unrelated_save_leaves_a_mark_with_no_sha256_unbound_and_the_next_run_clears_it(self):
        # The G1 verifier's probe through the page: people set on the page, the row's sha256 then blanked by
        # hand (as in a pre-G1 sheet), then an unrelated mark saved on the page. Before G7 that save wrote
        # content.json's sha256 into the row, and the next run kept people strangers with no notice.
        current = self.photos()[CAMELS]["sha256"]
        with self.serve() as (port, _):
            self.assertEqual(mark(port, CAMELS, people="strangers")[0], 200)
        rows = rows_by_id(self.sheet)
        self.assertEqual((rows[CAMELS]["people"], rows[CAMELS]["sha256"]), ("strangers", current))
        rows[CAMELS]["sha256"] = ""
        with open(self.sheet, "w", newline="", encoding="utf-8") as f:
            w = csv.DictWriter(f, fieldnames=review.COLUMNS, lineterminator="\n")
            w.writeheader()
            w.writerows(rows.values())
        with self.serve() as (port, _):
            status, state = mark(port, CAMELS, curation="keep")
            self.assertEqual(status, 200, state)
            status, body = mark(port, CAMELS, final_confirmed=True)
            self.assertEqual(status, 409, body)
            self.assertIn("with no sha256 recorded", body["error"])
        row = rows_by_id(self.sheet)[CAMELS]
        self.assertEqual((row["curation"], row["people"], row["final_confirmed"], row["sha256"]),
                         ("keep", "strangers", "false", ""))
        proc = self.run_pipeline()
        self.assertEqual(proc.returncode, 0, proc.stdout + proc.stderr)
        self.assertRegex(proc.stderr, rf"(?m)^cleared: {CAMELS} \(.*\): marked people strangers with no sha256 recorded")
        p = self.photos()[CAMELS]
        self.assertEqual(p["curation"], "keep")
        self.assertNotIn("people", p)
        row = rows_by_id(self.sheet)[CAMELS]
        self.assertEqual((row["curation"], row["people"], row["sha256"]), ("keep", "", current))

    def test_friends_uncleared_must_be_rejected_before_the_pipeline_accepts_it(self):
        with self.serve() as (port, _):
            status, state = mark(port, CAMELS, people="friends-uncleared")
            self.assertEqual(status, 200)
            v = next(x for x in state["photos"] if x["id"] == CAMELS)
            self.assertTrue(any("Friends not cleared" in w for w in v["warnings"]), v["warnings"])
            before = self.content.read_bytes()
            proc = self.run_pipeline()
            self.assertEqual(proc.returncode, 1)
            self.assertIn("friends-uncleared but curation is 'candidate'", proc.stderr)
            self.assertEqual(self.content.read_bytes(), before)
            self.assertEqual(mark(port, CAMELS, curation="reject")[0], 200)
        proc = self.run_pipeline()
        self.assertEqual(proc.returncode, 0, proc.stderr)
        self.assertEqual((self.photos()[CAMELS]["people"], self.photos()[CAMELS]["curation"]),
                         ("friends-uncleared", "reject"))

    def test_adding_the_columns_does_not_change_content_json(self):
        # setUp ran on no sheet; run on a T0-format sheet, then on the sheet with the new columns.
        write_t0_sheet(self.sheet, self.sheet)
        self.assertEqual(self.run_pipeline().returncode, 0)
        t0_format_bytes = self.content.read_bytes()
        with open(self.sheet, newline="", encoding="utf-8") as f:
            self.assertEqual(csv.DictReader(f).fieldnames, review.COLUMNS)
        proc = self.run_pipeline()
        self.assertEqual(proc.returncode, 0)
        self.assertIn("(unchanged)", proc.stdout)
        self.assertEqual(self.content.read_bytes(), t0_format_bytes)
        for p in self.photos().values():
            self.assertNotIn("people", p)
            self.assertNotIn("wrong_version", p)


if __name__ == "__main__":
    unittest.main()
