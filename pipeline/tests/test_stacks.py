"""Checks for pipeline/stacks.py (T5): stack intermediates for the stack scrubber.

Real frames: the only complete tripod sequence on this machine is a 204-frame
Nikon D7500 intervalometer run of a waterfall, DSC_0001.NEF to DSC_0204.NEF in
~/Pictures/Lightroom Imports/Australia/115D7500 (1/15 s, one frame per second).
The tests link those frames into a temporary folder and stack them. They are
used to exercise the stacking code only. They are not the Hallstatt lake frames,
which are not on this machine, and no result of these tests enters content.json.
The photo each test stack is attached to is a test record (id prefixed
`stacktest-`), or, in the CLI checks, an unrelated Hallstatt frame copied into a
temporary archive; those associations mean nothing and are thrown away.

Nothing is mocked. The frames and the private archive are only read. The tests
skip, visibly, when the frames, the archive or exiftool are not on this machine.
The waterfall frames are absolute paths outside the archive, so the stacking
tests do not need the archive: when it is absent their archive root is an empty
stand-in folder (the research guard refuses every entry when the root does not
exist). The committed content carries real stacks (the Hallstatt lake, since
1df4fb9a); test records are built on a copy with those taken out, and the
committed stacks are checked on their own.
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
from datetime import datetime
from pathlib import Path

from PIL import Image, ImageChops, ImageStat

from pipeline import paths, stacks
from pipeline.validate import make_validator, schema_errors, validate

WATERFALL = Path.home() / "Pictures" / "Lightroom Imports" / "Australia" / "115D7500"
WATERFALL_FRAMES = [WATERFALL / f"DSC_{i:04d}.NEF" for i in range(1, 205)]
HAVE_EXIFTOOL = shutil.which("exiftool") is not None
HAVE_FRAMES = HAVE_EXIFTOOL and all(f.is_file() for f in WATERFALL_FRAMES)

ARCHIVE = paths.DEFAULT_ARCHIVE
TRIP_DIR = "By Location/2025 Abroad/Austria - Hallstatt - February"
IPHONE_GPS = f"{TRIP_DIR}/2025-02-25/IMG_0428__14D92E39-9E07-4C3D-ADFB-7FF83FB731B8.jpg"
NIKON = f"{TRIP_DIR}/2025-02-24/DSC_8712__B0E170F9-E136-43F7-B233-CB0F899B61A4.jpg"
HAVE_ARCHIVE = HAVE_EXIFTOOL and all((ARCHIVE / p).is_file() for p in (IPHONE_GPS, NIKON))
# A real .dng from the same trip folder (iPhone ProRAW), found at run time rather than named here.
ARCHIVE_DNGS = sorted(f for f in (ARCHIVE / TRIP_DIR).glob("*/*") if f.suffix.lower() == ".dng") if ARCHIVE.is_dir() else []

CONTENT = json.loads(paths.DEFAULT_CONTENT_OUT.read_text(encoding="utf-8"))
# The committed content without its stacks: the base the test records are added to. The committed
# stacks' files live in the (gitignored) renditions folder, not in a test's temporary one.
UNSTACKED = copy.deepcopy(CONTENT)
for _p in UNSTACKED["photos"]:
    _p.pop("stack", None)
HAVE_RENDITIONS = paths.DEFAULT_RENDITIONS_DIR.is_dir()


def link_frames(dest: Path, frames) -> Path:
    dest.mkdir(parents=True, exist_ok=True)
    for f in frames:
        os.symlink(f, dest / f.name)
    return dest


def make_doc(file_key="test/waterfall-sequence", pid="stacktest-waterfall-20260319-001", widths=(480,)):
    """The real content set (its own stacks taken out) plus one test photo record the stack can attach to."""
    doc = copy.deepcopy(UNSTACKED)
    p = copy.deepcopy(doc["photos"][0])
    p.update({"id": pid, "file": file_key, "title": "stack test record"})
    p["renditions"] = {"lqip_hex": p["renditions"]["lqip_hex"],
                       "sizes": [{"w": w, "avif": f"/photos/{pid}/{w}.avif", "webp": f"/photos/{pid}/{w}.webp"} for w in widths]}
    doc["photos"].append(p)
    return doc, p


def ctx_for(tmp: Path, manifest: dict) -> dict:
    mpath = tmp / "stacks.json"
    mpath.write_text(json.dumps(manifest))
    archive = ARCHIVE
    if not ARCHIVE.is_dir():
        # research_reach resolves the archive root strictly (G6, fd6fe16d) and the stage refuses every
        # entry when it cannot; these frames lie outside any archive, so an empty root stands in.
        archive = tmp / "archive-stand-in"
        archive.mkdir(exist_ok=True)
    return {
        "archive": archive,
        "renditions_dir": tmp / "photos",
        "renditions_url": "/photos",
        "cache_dir": tmp / "cache",
        "stacks_manifest": mpath,
    }


def exiftool_facts(frames):
    """Independent read of exposure and capture time, straight from the exiftool CLI."""
    out = subprocess.run(
        ["exiftool", "-j", "-n", "-ExposureTime", "-DateTimeOriginal", "-SubSecTimeOriginal", *map(str, frames)],
        capture_output=True, text=True, check=True,
    )
    recs = {Path(r["SourceFile"]).name: r for r in json.loads(out.stdout)}

    def t(r):
        base = datetime.strptime(r["DateTimeOriginal"], "%Y:%m:%d %H:%M:%S")
        sub = str(r.get("SubSecTimeOriginal", ""))
        return base.timestamp() + (int(sub) / 10 ** len(sub) if sub.isdigit() else 0)

    first, last = recs[frames[0].name], recs[frames[-1].name]
    shutters = [float(recs[f.name]["ExposureTime"]) for f in frames]
    return {
        "per_frame": sorted(shutters)[len(shutters) // 2],
        "total": sum(shutters),
        "span": t(last) - t(first) + shutters[-1],
    }


def tree_files(root: Path) -> list:
    return sorted(str(p.relative_to(root)) for p in root.rglob("*") if p.is_file()) if root.exists() else []


class Ladder(unittest.TestCase):
    def test_stops(self):
        self.assertEqual(stacks.plan_stops(204), [1, 2, 4, 8, 16, 32, 64, 128, 204])
        self.assertEqual(stacks.plan_stops(354), [1, 2, 4, 8, 16, 32, 64, 128, 354])
        self.assertEqual(stacks.plan_stops(128), [1, 2, 4, 8, 16, 32, 64, 128])
        self.assertEqual(stacks.plan_stops(100), [1, 2, 4, 8, 16, 32, 64, 100])
        self.assertEqual(stacks.plan_stops(2), [1, 2])
        self.assertEqual(stacks.plan_stops(68), [1, 2, 4, 8, 16, 32, 68])  # 64 of 68 looks like all 68
        for bad in (1, 0, -3, 2.5, None, "12"):
            with self.assertRaises(stacks.StackError, msg=repr(bad)):
                stacks.plan_stops(bad)


class Consistency(unittest.TestCase):
    """Rules applied to every photo's stack, whoever wrote it."""

    def errs(self, stack):
        doc = {"photos": [{"id": "x", "stack": stack}]}
        return stacks.consistency_errors(doc, Path("/nonexistent"), "/photos")

    def test_intermediates_without_frames_must_be_marked_reconstructed(self):
        e = self.errs({"frames": 4, "method": "mean", "frames_available": False,
                       "intermediates": [{"frames": 1, "file": "/photos/x/stack/1/480.webp"}]})
        self.assertTrue(any("not marked reconstructed" in x for x in e), e)
        e = self.errs({"frames": 4, "method": "mean",  # frames_available absent counts as not available
                       "intermediates": [{"frames": 1, "file": "/photos/x/stack/1/480.webp"}]})
        self.assertTrue(any("not marked reconstructed" in x for x in e), e)

    def test_available_and_reconstructed_conflict(self):
        e = self.errs({"frames": 2, "method": "mean", "frames_available": True, "reconstructed": True, "intermediates": []})
        self.assertTrue(any("cannot both be true" in x for x in e), e)
        self.assertTrue(any("no intermediates" in x for x in e), e)

    def test_available_needs_the_whole_ladder(self):
        inter = [{"frames": n, "file": f"/photos/x/stack/{n}/480.webp"} for n in (1, 2, 4, 8, 16, 32, 64)]
        e = self.errs({"frames": 100, "method": "mean", "frames_available": True, "reconstructed": False, "intermediates": inter})
        self.assertTrue(any("expected [1, 2, 4, 8, 16, 32, 64, 100]" in x for x in e), e)

    def test_urls_outside_the_prefix_and_missing_files(self):
        e = self.errs({"frames": 2, "method": "mean", "frames_available": False, "reconstructed": True,
                       "intermediates": [{"frames": 1, "file": "https://example.org/a.webp"}]})
        self.assertTrue(any("outside /photos/" in x for x in e), e)
        e = self.errs({"frames": 2, "method": "mean", "frames_available": False, "reconstructed": True,
                       "intermediates": [{"frames": 1, "file": "/photos/x/stack/1/480.webp"}]})
        self.assertTrue(any("file missing" in x for x in e), e)

    def test_no_stack_is_fine(self):
        self.assertEqual(stacks.consistency_errors(UNSTACKED, Path("/nonexistent"), "/photos"), [])

    def test_committed_stacks_follow_the_rules(self):
        """Every rule but the files' presence, which needs the renditions (not in the public repo)."""
        errs = stacks.consistency_errors(CONTENT, Path("/nonexistent"), "/photos")
        self.assertEqual([e for e in errs if " file missing: " not in e], [])

    @unittest.skipUnless(HAVE_RENDITIONS, "renditions absent: run the pipeline first")
    def test_committed_stacks_files_are_on_disk(self):
        self.assertEqual(stacks.consistency_errors(CONTENT, paths.DEFAULT_RENDITIONS_DIR, paths.DEFAULT_RENDITIONS_URL), [])


@unittest.skipUnless(HAVE_FRAMES, "the 204-frame waterfall sequence or exiftool is not on this machine")
class StackingArithmetic(unittest.TestCase):
    """progressive_stacks against a pure-Python oracle on real decoded frames (tiny size, lossless)."""

    @classmethod
    def setUpClass(cls):
        cls.tmp = Path(tempfile.mkdtemp(prefix="t5-arith-"))
        ordered, info = stacks.order_frames(WATERFALL_FRAMES[:16])
        cls.frames = [im for _, im in stacks.FrameSource(ordered, info, 24, cls.tmp)]

    @classmethod
    def tearDownClass(cls):
        shutil.rmtree(cls.tmp, ignore_errors=True)

    def test_mean_matches_oracle(self):
        out = dict(stacks.progressive_stacks(iter((None, f) for f in self.frames), "mean", [1, 2, 4, 8, 16]))
        self.assertEqual(sorted(out), [1, 2, 4, 8, 16])
        self.assertEqual(out[1].tobytes(), self.frames[0].tobytes(), "one frame stacked is that frame")
        for n, im in out.items():
            px = [f.tobytes() for f in self.frames[:n]]
            oracle = bytes((sum(p[i] for p in px) * 2 + n) // (2 * n) for i in range(len(px[0])))  # round half up
            got = im.tobytes()
            diffs = [abs(a - b) for a, b in zip(got, oracle)]
            self.assertLessEqual(max(diffs), 1, f"n={n}")
            self.assertGreaterEqual(diffs.count(0) / len(diffs), 0.99, f"n={n}")

    def test_lighten_is_the_running_maximum(self):
        out = list(stacks.progressive_stacks(iter((None, f) for f in self.frames), "startrail", [1, 2, 4, 8, 16]))
        for (n, im) in out:
            px = [f.tobytes() for f in self.frames[:n]]
            self.assertEqual(im.tobytes(), bytes(max(p[i] for p in px) for i in range(len(px[0]))), f"n={n}")
        for (_, a), (_, b) in zip(out, out[1:]):
            self.assertIsNone(ImageChops.subtract(a, b).getbbox(), "a later maximum is never darker")

    def test_unsupported_method_is_refused_not_substituted(self):
        with self.assertRaisesRegex(stacks.StackError, "median.*no other method is substituted"):
            list(stacks.progressive_stacks(iter((None, f) for f in self.frames), "median", [1, 2]))


@unittest.skipUnless(HAVE_FRAMES, "the 204-frame waterfall sequence or exiftool is not on this machine")
class RealFrames(unittest.TestCase):
    """The enrich stage over all 204 real frames, written as 480-px AVIF and WebP."""

    @classmethod
    def setUpClass(cls):
        cls.tmp = Path(tempfile.mkdtemp(prefix="t5-frames-"))
        link_frames(cls.tmp / "frames", WATERFALL_FRAMES)
        cls.manifest = {"stacks": [{"file": "test/waterfall-sequence", "method": "mean", "tool": "none (test)",
                                    "frames_dir": str(cls.tmp / "frames"), "frames": 204, "frames_source": "test-declared"}]}
        cls.ctx = ctx_for(cls.tmp, cls.manifest)
        cls.doc, _ = make_doc()
        cls.errors = stacks.enrich(cls.doc, cls.ctx)
        cls.photo = cls.doc["photos"][-1]
        cls.stack = cls.photo.get("stack")

    @classmethod
    def tearDownClass(cls):
        shutil.rmtree(cls.tmp, ignore_errors=True)

    def test_01_record(self):
        self.assertEqual(self.errors, [])
        s = self.stack
        self.assertEqual(s["frames"], 204)
        self.assertEqual(s["frames_source"], "frames-on-disk")
        self.assertEqual(s["frames_declared_source"], "test-declared")
        self.assertIs(s["frames_available"], True)
        self.assertIs(s["reconstructed"], False)
        self.assertIs(s["aligned"], False)
        self.assertEqual(s["frame_decode"], "embedded-jpeg")
        self.assertEqual(s["method"], "mean")
        self.assertEqual([i["frames"] for i in s["intermediates"]], [1, 2, 4, 8, 16, 32, 64, 128, 204])
        self.assertIs(self.photo["exposure"]["tripod_inferred"], True)
        # Only the test record got a stack.
        self.assertEqual([p["id"] for p in self.doc["photos"] if "stack" in p], [self.photo["id"]])

    def test_02_facts_match_an_independent_exif_read(self):
        f = exiftool_facts(WATERFALL_FRAMES)
        self.assertAlmostEqual(self.stack["per_frame_shutter_s"], f["per_frame"], places=5)
        self.assertAlmostEqual(self.stack["total_exposure_s"], f["total"], places=2)
        self.assertAlmostEqual(self.stack["span_s"], f["span"], places=2)

    def test_03_files_on_disk_and_schema_valid(self):
        for it in self.stack["intermediates"]:
            self.assertEqual([s["w"] for s in it["sizes"]], [480])
            for s in it["sizes"]:
                for fmt in ("avif", "webp"):
                    f = self.tmp / "photos" / s[fmt][len("/photos/"):]
                    self.assertTrue(f.is_file(), f)
                    with Image.open(f) as im:
                        self.assertEqual(im.size, (it["width"], it["height"]))
        self.assertEqual(schema_errors(self.doc, make_validator(paths.DEFAULT_SCHEMA)), [])
        self.assertEqual(stacks.consistency_errors(self.doc, self.tmp / "photos", "/photos"), [])

    def test_04_ripples_to_glass(self):
        """On these real frames each stop sits closer to the full stack than the one before."""
        ims = {}
        for it in self.stack["intermediates"]:
            with Image.open(self.tmp / "photos" / it["file"][len("/photos/"):]) as im:
                ims[it["frames"]] = im.convert("RGB")
        full = ims[204]
        dist = [sum(ImageStat.Stat(ImageChops.difference(ims[n], full)).mean) / 3 for n in sorted(ims)]
        self.assertEqual(dist[-1], 0)
        for a, b in zip(dist, dist[1:]):
            self.assertGreater(a, b, dist)

    def test_05_rerun_is_cached_and_identical(self):
        before = {f: (self.tmp / "photos" / f).stat().st_mtime_ns for f in tree_files(self.tmp / "photos")}
        doc, _ = make_doc()
        self.assertEqual(stacks.enrich(doc, self.ctx), [])
        self.assertEqual(doc["photos"][-1]["stack"], self.stack)
        after = {f: (self.tmp / "photos" / f).stat().st_mtime_ns for f in tree_files(self.tmp / "photos")}
        self.assertEqual(before, after)


@unittest.skipUnless(HAVE_FRAMES, "the 204-frame waterfall sequence or exiftool is not on this machine")
class PlantedNegatives(unittest.TestCase):
    """Frames missing or wrong: no intermediate is written, and nothing is guessed."""

    def setUp(self):
        self.tmp = Path(tempfile.mkdtemp(prefix="t5-neg-"))

    def tearDown(self):
        shutil.rmtree(self.tmp, ignore_errors=True)

    def run_entry(self, **entry):
        base = {"file": "test/waterfall-sequence", "method": "mean"}
        base.update(entry)
        doc, _ = make_doc()
        errs = stacks.enrich(doc, ctx_for(self.tmp, {"stacks": [base]}))
        return errs, doc["photos"][-1], doc

    def test_frames_missing_gives_a_labelled_reconstruction_and_no_images(self):
        for frames_dir in (self.tmp / "sd-card-not-mounted", link_frames(self.tmp / "empty", [])):
            errs, photo, doc = self.run_entry(frames_dir=str(frames_dir), frames=204, frames_source="test-declared")
            self.assertEqual(errs, [])
            s = photo["stack"]
            self.assertIs(s["frames_available"], False)
            self.assertIs(s["reconstructed"], True)
            self.assertNotIn("intermediates", s)
            self.assertEqual(s["frames"], 204)
            self.assertEqual(s["frames_source"], "test-declared")
            self.assertEqual(tree_files(self.tmp / "photos"), [], "no intermediate may be written without frames")
            self.assertEqual(schema_errors(doc, make_validator(paths.DEFAULT_SCHEMA)), [])

    def test_no_count_and_no_frames_is_an_error(self):
        errs, photo, _ = self.run_entry(frames_dir=str(self.tmp / "missing"))
        self.assertTrue(any("never a guess" in e for e in errs), errs)
        self.assertNotIn("stack", photo)
        errs, photo, _ = self.run_entry(frames=120)
        self.assertTrue(any("needs frames_source" in e for e in errs), errs)
        self.assertNotIn("stack", photo)

    def test_partial_frames_are_not_stacked(self):
        link_frames(self.tmp / "half", WATERFALL_FRAMES[:100])
        errs, photo, _ = self.run_entry(frames_dir=str(self.tmp / "half"), frames=204, frames_source="test-declared")
        self.assertTrue(any("declares 204 frames but 100" in e for e in errs), errs)
        self.assertNotIn("stack", photo)
        self.assertEqual(tree_files(self.tmp / "photos"), [])

    def test_frames_on_disk_without_a_declared_count_are_refused(self):
        # F2: the T5 verifier's probe. Five real frames and no count used to be stacked as the complete stack.
        link_frames(self.tmp / "five", WATERFALL_FRAMES[:5])
        errs, photo, _ = self.run_entry(frames_dir=str(self.tmp / "five"))
        self.assertTrue(any("5 frame(s) are in" in e and "declares no frame count" in e for e in errs), errs)
        self.assertNotIn("stack", photo)
        self.assertEqual(tree_files(self.tmp / "photos"), [])
        errs, photo, _ = self.run_entry(frames_dir=str(self.tmp / "five"), frames=5)
        self.assertTrue(any("needs frames_source" in e for e in errs), errs)
        self.assertNotIn("stack", photo)
        self.assertEqual(tree_files(self.tmp / "photos"), [])

    def test_frames_available_needs_a_declared_source_in_the_record(self):
        doc, p = make_doc()
        p["stack"] = {"frames": 2, "method": "mean", "frames_available": True, "reconstructed": False,
                      "intermediates": [{"frames": n, "file": f"/photos/{p['id']}/stack/{n}/480.webp"} for n in (1, 2)]}
        e = stacks.consistency_errors(doc, self.tmp / "photos", "/photos")
        self.assertTrue(any("frames_available without frames_declared_source" in x for x in e), e)

    @unittest.skipUnless(ARCHIVE_DNGS, "no .dng in the Hallstatt February archive folder on this machine")
    def test_a_dng_is_never_a_frame(self):
        d = link_frames(self.tmp / "with-dng", WATERFALL_FRAMES[:4] + [ARCHIVE_DNGS[0]])
        self.assertEqual(len(list(d.iterdir())), 5)
        errs, photo, _ = self.run_entry(frames_dir=str(d), frames=5, frames_source="test-declared")
        self.assertTrue(any("declares 5 frames but 4 are in" in e and "1 other file(s) not counted" in e for e in errs), errs)
        self.assertNotIn("stack", photo)
        self.assertEqual(tree_files(self.tmp / "photos"), [])
        errs, photo, _ = self.run_entry(frames_dir=str(d), frames=4, frames_source="test-declared")
        self.assertEqual(errs, [])
        self.assertEqual([i["frames"] for i in photo["stack"]["intermediates"]], [1, 2, 4])
        self.assertEqual(photo["stack"]["frames"], 4)

    @unittest.skipUnless(HAVE_ARCHIVE, "private archive not available on this machine")
    def test_the_final_is_never_a_frame(self):
        final = ARCHIVE / NIKON
        d = link_frames(self.tmp / "with-final", WATERFALL_FRAMES[:4])
        os.symlink(final, d / final.name)                  # the final itself, by path
        shutil.copyfile(final, d / "copy-of-the-final.jpg")  # the final's bytes under another name
        doc, p = make_doc(file_key=NIKON, pid="stacktest-final-20260319-001")
        errs = stacks.enrich(doc, ctx_for(self.tmp, {"stacks": [
            {"file": NIKON, "method": "mean", "frames_dir": str(d), "frames": 4, "frames_source": "test-declared"}]}))
        self.assertEqual(errs, [])
        self.assertEqual(p["stack"]["frames"], 4)
        self.assertEqual([i["frames"] for i in p["stack"]["intermediates"]], [1, 2, 4])
        doc, p = make_doc(file_key=NIKON, pid="stacktest-final-20260319-001")
        errs = stacks.enrich(doc, ctx_for(self.tmp, {"stacks": [
            {"file": NIKON, "method": "mean", "frames_dir": str(d), "frames": 6, "frames_source": "test-declared"}]}))
        self.assertTrue(any("declares 6 frames but 4 are in" in e and "2 other file(s) not counted" in e for e in errs), errs)
        self.assertNotIn("stack", p)

    def test_unsupported_method_with_frames_writes_nothing(self):
        link_frames(self.tmp / "four", WATERFALL_FRAMES[:4])
        errs, photo, _ = self.run_entry(frames_dir=str(self.tmp / "four"), method="median", frames=4, frames_source="test-declared")
        self.assertTrue(any("median" in e and "no other method is substituted" in e for e in errs), errs)
        self.assertNotIn("stack", photo)
        self.assertEqual(tree_files(self.tmp / "photos"), [])

    def test_undeclared_photo_and_absent_manifest(self):
        doc, _ = make_doc()
        errs = stacks.enrich(doc, ctx_for(self.tmp, {"stacks": [{"file": "not/in/content.jpg", "method": "mean", "frames": 3, "frames_source": "x"}]}))
        self.assertEqual(errs, [])
        self.assertFalse(any("stack" in p for p in doc["photos"]))
        ctx = ctx_for(self.tmp, {"stacks": []})
        ctx["stacks_manifest"] = self.tmp / "no-such-manifest.json"
        self.assertEqual(stacks.enrich(doc, ctx), [])
        self.assertFalse(any("stack" in p for p in doc["photos"]))


def run_cli(tmp: Path, manifest: dict):
    (tmp / "stacks.json").write_text(json.dumps(manifest))
    env = dict(os.environ, PYTHONPATH=str(paths.REPO_ROOT), PHOTO_STACKS_MANIFEST=str(tmp / "stacks.json"))
    cmd = [sys.executable, "-m", "pipeline", "--archive", str(tmp / "archive"), "--selection", str(tmp / "selection.csv"),
           "--content-out", str(tmp / "out" / "content.json"), "--review-out", str(tmp / "out" / "review.csv"),
           "--renditions-dir", str(tmp / "out" / "photos"), "--cache-dir", str(tmp / "cache"), "--widths", "480"]
    return subprocess.run(cmd, cwd=paths.REPO_ROOT, capture_output=True, text=True, env=env)


@unittest.skipUnless(HAVE_FRAMES and HAVE_ARCHIVE, "frames, private archive or exiftool not available on this machine")
class CommandLine(unittest.TestCase):
    """The real pipeline CLI finds the stage, fails on its errors and writes what it returns."""

    @classmethod
    def setUpClass(cls):
        cls.tmp = Path(tempfile.mkdtemp(prefix="t5-cli-"))
        for rel in (IPHONE_GPS, NIKON):
            dest = cls.tmp / "archive" / rel
            dest.parent.mkdir(parents=True, exist_ok=True)
            shutil.copy2(ARCHIVE / rel, dest)
        with open(cls.tmp / "selection.csv", "w", newline="") as f:
            w = csv.writer(f)
            w.writerow(["archive_path", "trip", "place", "title"])
            for rel in (IPHONE_GPS, NIKON):
                w.writerow([rel, "hallstatt-feb", "Hallstatt", ""])

    @classmethod
    def tearDownClass(cls):
        shutil.rmtree(cls.tmp, ignore_errors=True)

    def content(self):
        return json.loads((self.tmp / "out" / "content.json").read_text())

    def test_1_stage_error_fails_the_run_and_writes_nothing(self):
        proc = run_cli(self.tmp, {"stacks": [{"file": NIKON, "method": "mean"}]})
        self.assertEqual(proc.returncode, 1, proc.stdout + proc.stderr)
        self.assertIn("enrich stages: stacks", proc.stdout)
        self.assertIn("pipeline.stacks:", proc.stderr)
        self.assertIn("never a guess", proc.stderr)
        self.assertFalse((self.tmp / "out" / "content.json").exists())

    def test_2_frames_missing_lands_labelled_with_no_images(self):
        proc = run_cli(self.tmp, {"stacks": [{"file": NIKON, "method": "mean", "frames_dir": str(self.tmp / "sd-card"),
                                              "frames": 204, "frames_source": "test-declared"}]})
        self.assertEqual(proc.returncode, 0, proc.stdout + proc.stderr)
        doc = self.content()
        p = next(p for p in doc["photos"] if p["file"] == NIKON)
        self.assertEqual(p["stack"], {"method": "mean", "frames": 204, "frames_source": "test-declared",
                                      "frames_available": False, "reconstructed": True})
        self.assertFalse((self.tmp / "out" / "photos" / p["id"] / "stack").exists())
        self.assertEqual(validate(doc, paths.DEFAULT_SCHEMA, self.tmp / "out" / "photos"), [])

    def test_3_frames_present_write_intermediates(self):
        link_frames(self.tmp / "eight", WATERFALL_FRAMES[:8])
        proc = run_cli(self.tmp, {"stacks": [{"file": NIKON, "method": "mean", "frames_dir": str(self.tmp / "eight"),
                                              "frames": 8, "frames_source": "test-declared"}]})
        self.assertEqual(proc.returncode, 0, proc.stdout + proc.stderr)
        doc = self.content()
        p = next(p for p in doc["photos"] if p["file"] == NIKON)
        self.assertEqual([i["frames"] for i in p["stack"]["intermediates"]], [1, 2, 4, 8])
        self.assertEqual([s["w"] for i in p["stack"]["intermediates"] for s in i["sizes"]], [480] * 4)
        for it in p["stack"]["intermediates"]:
            self.assertTrue((self.tmp / "out" / "photos" / it["file"][len("/photos/"):]).is_file())
        self.assertEqual(validate(doc, paths.DEFAULT_SCHEMA, self.tmp / "out" / "photos"), [])
        self.assertFalse(any("stack" in q for q in doc["photos"] if q["file"] != NIKON))

    def test_4_fewer_frames_than_declared_exits_1(self):
        # F2 planted negative: a stack folder with fewer frames than declared fails the run and writes nothing.
        link_frames(self.tmp / "five", WATERFALL_FRAMES[:5])
        out = self.tmp / "out"
        shutil.rmtree(out, ignore_errors=True)
        proc = run_cli(self.tmp, {"stacks": [{"file": NIKON, "method": "mean", "frames_dir": str(self.tmp / "five"),
                                              "frames": 8, "frames_source": "test-declared"}]})
        self.assertEqual(proc.returncode, 1, proc.stdout + proc.stderr)
        self.assertIn("manifest declares 8 frames but 5 are in", proc.stderr)
        self.assertFalse((out / "content.json").exists())
        self.assertEqual([f for f in tree_files(out / "photos") if "/stack/" in f], [])

    def test_5_frames_without_a_declared_count_exit_1(self):
        link_frames(self.tmp / "five-undeclared", WATERFALL_FRAMES[:5])
        out = self.tmp / "out"
        shutil.rmtree(out, ignore_errors=True)
        proc = run_cli(self.tmp, {"stacks": [{"file": NIKON, "method": "mean", "frames_dir": str(self.tmp / "five-undeclared")}]})
        self.assertEqual(proc.returncode, 1, proc.stdout + proc.stderr)
        self.assertIn("declares no frame count", proc.stderr)
        self.assertFalse((out / "content.json").exists())


if __name__ == "__main__":
    unittest.main()
