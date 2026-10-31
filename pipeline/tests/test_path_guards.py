"""G6: research-folder guards for stack manifests and trip folders (from the G2 verifier).

Two paths reached the archive's research/ folder after G2 closed the selection:

- a stack manifest's frames_dir (stacks.py): the stage listed and stacked
  whatever frames it found there and shipped the intermediates;
- a trip's archive_folders (config.load_trips): only a research-named folder
  was refused, so '.', 'By Location/..', an absolute path or a linked folder
  sent geo.scan_trip (exiftool -r) through research/.

Both now go through G2's guard (config.names_research and research_reach).
Everything runs through the real code:

- stacks.enrich on a synthetic archive built in a temp dir. Its frames are
  generated images, not photographs, and its research/ folder is the test's own
  (the private archive's research/ folder is never opened). The planted research
  frames are made unreadable first, so a read would raise instead of passing,
  and each refusal must be the guard's own message, not a read error.
- config.load_trips on planted copies of the committed trips.json, by name and,
  with an archive root, with symlinks followed in synthetic archives. Each
  message is compared whole, because it must state exactly what was checked.
- The real CLI (python -m pipeline) on a temp archive holding two real Hallstatt
  February files copied read-only from the private archive (as test_withhold.py
  and test_research_guard.py do), under an audit hook that logs every open,
  directory listing and subprocess touching the temp dir. A control run stacks
  generated frames from an ordinary folder; a manifest pointing into research/,
  directly or through a linked folder, and a trip folder 'By Location/..' each
  stop the run with nothing written and no access to research/.

This guards paths, not file contents: a copy of a research file saved in a
frames folder or a trip folder is not detected.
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

from pipeline import paths, stacks
from pipeline.config import ConfigError, load_trips

ARCHIVE = paths.DEFAULT_ARCHIVE
TRIP_DIR = "By Location/2025 Abroad/Austria - Hallstatt - February"
IPHONE_GPS = f"{TRIP_DIR}/2025-02-25/IMG_0428__14D92E39-9E07-4C3D-ADFB-7FF83FB731B8.jpg"
NIKON = f"{TRIP_DIR}/2025-02-24/DSC_8712__B0E170F9-E136-43F7-B233-CB0F899B61A4.jpg"
REAL = (IPHONE_GPS, NIKON)
HAVE_EXIFTOOL = shutil.which("exiftool") is not None
HAVE_INPUTS = ARCHIVE.is_dir() and HAVE_EXIFTOOL and all((ARCHIVE / p).is_file() for p in REAL)

# The rule load_trips states in every refusal, word for word.
NAME_RULE = ("by name, a trip folder must be a relative path whose first component is 'By Location', "
             "with no '.' or '..' component and no component named research in any case or spelling")
LINK_RULE = ("with symlinks followed from the archive root, it must stay inside the archive's 'By Location/' folder, "
             "must not reach the archive's research/ folder, and must not contain it")
NAME_ONLY = f"{NAME_RULE}; symlinks were not followed (no archive root given)"
WITH_LINKS = f"{NAME_RULE}; {LINK_RULE}"


def generated_frame(path: Path, seed: int = 0, size=(320, 240)):
    """Four colour bands shifted by seed: not a photograph, but decodable and stackable."""
    path.parent.mkdir(parents=True, exist_ok=True)
    w, h = size
    im = Image.new("RGB", size, (20 + 7 * seed, 40, 90))
    d = ImageDraw.Draw(im)
    d.rectangle([w // 4, 0, w // 2 - 1, h - 1], fill=(200, 120 + seed, 40))
    d.rectangle([w // 2, 0, 3 * w // 4 - 1, h - 1], fill=(40, 170, 90 + seed))
    d.rectangle([3 * w // 4, 0, w - 1, h - 1], fill=(230, 230 - seed, 210))
    im.save(path, quality=92)


def frames(folder: Path, prefix: str, n: int = 4):
    for i in range(1, n + 1):
        generated_frame(folder / f"{prefix}{i:02d}.jpg", i)
    return folder


def tree_files(root: Path) -> list:
    return sorted(str(p.relative_to(root)) for p in root.rglob("*") if p.is_file()) if root.exists() else []


# --- stack manifests ---------------------------------------------------------------------------


class ManifestRefusesResearch(unittest.TestCase):
    """stacks.enrich on a synthetic archive: every frames_dir that lies in research/ is refused, naming the entry."""

    FILE_A = "By Location/Trip/final-a.jpg"
    FILE_B = "By Location/Trip/final-b.jpg"

    def setUp(self):
        self.tmp = Path(tempfile.mkdtemp(prefix="g6-manifest-"))
        a = self.arch = self.tmp / "archive"
        # The finals differ from every frame (frames are 320x240), so none is left out as "the final".
        generated_frame(a / self.FILE_A, 30, size=(400, 300))
        generated_frame(a / self.FILE_B, 31, size=(400, 300))
        frames(a / "By Location" / "Trip" / "frames", "f")
        frames(a / "By Location" / "Trip" / "Research notes" / "frames", "n")
        frames(a / "research" / "frames", "r")
        (a / "Process").mkdir()
        os.symlink("../research/frames", a / "Process" / "linked")
        mixed = frames(a / "Process" / "mixed", "m", 3)
        os.symlink("../../research/frames/r01.jpg", mixed / "m04.jpg")
        withsub = frames(a / "Process" / "withsub", "w")
        os.symlink("../../research/frames", withsub / "sub")
        os.symlink("loop2", a / "Process" / "loop1")
        os.symlink("loop1", a / "Process" / "loop2")
        frames(self.tmp / "outside" / "frames", "o")
        os.symlink(str(a / "research" / "frames"), self.tmp / "outside" / "link")
        # A second archive whose research/ folder is a link to a vault outside it: a frames_dir
        # spelled as the vault's own path names no research folder, and only folder identity catches it.
        self.arch2 = self.tmp / "archive2"
        generated_frame(self.arch2 / self.FILE_A, 30, size=(400, 300))
        frames(self.tmp / "vault" / "frames", "v")
        os.symlink("../vault", self.arch2 / "research")
        self.locked = sorted((a / "research" / "frames").iterdir()) + sorted((self.tmp / "vault" / "frames").iterdir())
        for f in self.locked:
            f.chmod(0)

    def tearDown(self):
        for f in self.locked:
            f.chmod(0o644)
        shutil.rmtree(self.tmp, ignore_errors=True)

    def doc(self, files=(FILE_A, FILE_B)):
        photos = []
        for n, f in enumerate(files, start=1):
            pid = f"g6test-2026-{n:03d}"
            photos.append({"id": pid, "file": f, "renditions": {
                "lqip_hex": "#000000", "sizes": [{"w": 320, "avif": f"/photos/{pid}/320.avif", "webp": f"/photos/{pid}/320.webp"}]}})
        return {"photos": photos}

    def enrich(self, entries, archive=None, files=(FILE_A, FILE_B)):
        mpath = self.tmp / "stacks.json"
        mpath.write_text(json.dumps({"stacks": entries}), encoding="utf-8")
        doc = self.doc(files)
        ctx = {"archive": archive or self.arch, "renditions_dir": self.tmp / "photos", "renditions_url": "/photos",
               "cache_dir": self.tmp / "cache", "stacks_manifest": mpath}
        return stacks.enrich(doc, ctx), doc, mpath

    def entry(self, frames_dir, file=FILE_A, **extra):
        e = {"file": file, "method": "mean", "frames_dir": frames_dir, "frames": 4, "frames_source": "test-declared"}
        e.update(extra)
        return e

    def refused(self, frames_dir, clause, archive=None, index=0, entries=None, **extra):
        entries = entries or [self.entry(frames_dir, **extra)]
        errs, doc, mpath = self.enrich(entries, archive)
        self.assertEqual(len(errs), 1, errs)
        file = entries[index]["file"]
        self.assertTrue(errs[0].startswith(f"stack manifest {mpath} entry {index} (file {file!r}): "), errs[0])
        self.assertIn(clause, errs[0])
        self.assertTrue(errs[0].endswith("no frame is read from the archive's research/ folder, and no stack is built"), errs[0])
        # A read of a planted frame raises; the refusal must come first, from the guard.
        self.assertNotIn("Permission denied", errs[0])
        self.assertNotIn("Errno 13", errs[0])
        self.assertFalse([p["id"] for p in doc["photos"] if "stack" in p])
        self.assertEqual(tree_files(self.tmp / "photos"), [], "no intermediate may be written for any entry")
        self.assertFalse((self.tmp / "cache" / "stacks.json").exists())
        return errs[0]

    def test_0_the_planted_research_frames_cannot_be_read(self):
        if os.access(self.locked[0], os.R_OK):
            self.skipTest("running with privileges that read a mode-000 file")
        for f in (self.arch / "research" / "frames" / "r01.jpg", self.arch / "Process" / "mixed" / "m04.jpg"):
            with self.assertRaises(PermissionError):
                f.read_bytes()

    @unittest.skipUnless(HAVE_EXIFTOOL, "exiftool is not on this machine")
    def test_control_ordinary_frames_folders_stack(self):
        for frames_dir in ("By Location/Trip/frames", "By Location/Trip/Research notes/frames",
                           str(self.tmp / "outside" / "frames")):
            shutil.rmtree(self.tmp / "photos", ignore_errors=True)
            shutil.rmtree(self.tmp / "cache", ignore_errors=True)
            errs, doc, _ = self.enrich([self.entry(frames_dir)])
            self.assertEqual(errs, [], frames_dir)
            st = doc["photos"][0]["stack"]
            self.assertEqual([i["frames"] for i in st["intermediates"]], [1, 2, 4], frames_dir)
            self.assertEqual(len([f for f in tree_files(self.tmp / "photos") if "/stack/" in f]), 6, frames_dir)
        # frame_glob as a plain file-name pattern still works.
        errs, doc, _ = self.enrich([self.entry("By Location/Trip/frames", frame_glob="f*.jpg")])
        self.assertEqual(errs, [])

    def test_control_frames_not_on_disk_still_give_a_labelled_reconstruction(self):
        errs, doc, _ = self.enrich([self.entry("Process/sd-card-not-mounted")])
        self.assertEqual(errs, [])
        self.assertEqual(doc["photos"][0]["stack"]["reconstructed"], True)

    def test_a_research_frames_dir(self):
        self.refused("research/frames", "frames_dir 'research/frames' is in a research/ folder")

    def test_other_spellings_of_research(self):
        for spelled in ("RESEARCH/frames", "reſearch/frames", "./research/frames", "research\\frames",
                        "By Location/../research/frames", "By Location/Trip/research/frames"):
            self.refused(spelled, f"frames_dir {spelled!r} is in a research/ folder")

    def test_an_absolute_frames_dir_in_research(self):
        spelled = str(self.arch / "research" / "frames")
        self.refused(spelled, f"frames_dir {spelled!r} is in a research/ folder")

    def test_a_linked_frames_dir(self):
        msg = self.refused("Process/linked", "frames_dir 'Process/linked' reaches the archive's research/ folder through a symlink")
        self.assertIn("(resolves to research/frames)", msg)

    def test_a_link_from_outside_the_archive(self):
        spelled = str(self.tmp / "outside" / "link")
        msg = self.refused(spelled, "reaches the archive's research/ folder through a symlink")
        self.assertIn("(resolves to research/frames)", msg)

    def test_a_link_to_where_research_really_lives(self):
        # Resolves outside the archive and names no research folder: only the identity test catches it.
        spelled = str(self.tmp / "vault" / "frames")
        msg = self.refused(spelled, "reaches the archive's research/ folder through a symlink", archive=self.arch2)
        self.assertIn("inside the archive's research/ folder", msg)

    def test_a_linked_frame_inside_an_ordinary_folder(self):
        msg = self.refused("Process/mixed", "'m04.jpg' in frames_dir")
        self.assertIn("reaches the archive's research/ folder through a symlink (resolves to research/frames/r01.jpg)", msg)

    def test_a_linked_subfolder_inside_an_ordinary_folder(self):
        self.refused("Process/withsub", "'sub' in frames_dir")

    def test_a_frame_glob_that_leaves_the_folder(self):
        for pattern in ("../../../research/frames/*.jpg", "*/*.jpg", "..", "sub\\*.jpg"):
            self.refused("Process/withsub", f"frame_glob {pattern!r} is not a file-name pattern inside frames_dir",
                         frame_glob=pattern)

    def test_a_frames_dir_that_cannot_be_resolved(self):
        self.refused("Process/loop1", "cannot resolve frames_dir 'Process/loop1' to rule out the archive's research/ folder")

    def test_a_frames_dir_that_is_not_a_path(self):
        self.refused(["research", "frames"], "frames_dir ['research', 'frames'] is not a path")

    def test_a_refused_entry_stops_every_entry(self):
        # Entry 0 is ordinary and would be stacked; entry 1 points into research/. Nothing is stacked or written.
        entries = [self.entry("By Location/Trip/frames"), self.entry("research/frames", file=self.FILE_B)]
        self.refused(None, "frames_dir 'research/frames' is in a research/ folder", index=1, entries=entries)

    def test_an_entry_for_a_photo_not_in_the_content_set_is_still_refused(self):
        entries = [self.entry("research/frames", file="By Location/Trip/not-selected.jpg")]
        self.refused(None, "frames_dir 'research/frames' is in a research/ folder", entries=entries)

    def test_stack_for_refuses_on_its_own(self):
        ctx = {"archive": self.arch, "renditions_dir": self.tmp / "photos", "renditions_url": "/photos",
               "cache_dir": self.tmp / "cache"}
        with self.assertRaises(stacks.StackError) as cm:
            stacks.stack_for(self.entry("Process/linked"), "g6test-2026-001", ctx, [320])
        self.assertIn("reaches the archive's research/ folder through a symlink", str(cm.exception))
        self.assertNotIn("Errno 13", str(cm.exception))
        self.assertEqual(tree_files(self.tmp / "photos"), [])


# --- trip folders ------------------------------------------------------------------------------


class TripFolders(unittest.TestCase):
    """load_trips on planted copies of the committed table; every message is compared whole."""

    def setUp(self):
        self.tmp = Path(tempfile.mkdtemp(prefix="g6-trips-"))
        self.table = json.loads(paths.DEFAULT_TRIPS.read_text(encoding="utf-8"))
        a = self.arch = self.tmp / "archive"
        generated_frame(a / "By Location" / "Trip" / "own.jpg")
        generated_frame(a / "research" / "probe.jpg", 3)
        generated_frame(self.tmp / "outside" / "elsewhere.jpg", 4)
        os.symlink("../research", a / "By Location" / "ToResearch")
        os.symlink("../../outside", a / "By Location" / "Out")
        os.symlink("..", a / "By Location" / "ToRoot")
        os.symlink("Loop2", a / "By Location" / "Loop1")
        os.symlink("Loop1", a / "By Location" / "Loop2")
        # research/ is itself a link to a vault outside the archive, and a trip folder links to the vault.
        b = self.arch_vault = self.tmp / "archive-vault"
        generated_frame(self.tmp / "vault" / "probe.jpg", 5)
        (b / "By Location").mkdir(parents=True)
        os.symlink("../vault", b / "research")
        os.symlink("../../vault", b / "By Location" / "Back")
        # 'By Location' is a link to the archive root, so the folder 'By Location' holds research/.
        c = self.arch_rooted = self.tmp / "archive-rooted"
        generated_frame(c / "research" / "probe.jpg", 6)
        os.symlink(".", c / "By Location")
        # research/ is a link into a trip folder, so the trip folder holds research/.
        d = self.arch_inside = self.tmp / "archive-inside"
        generated_frame(d / "By Location" / "Trip" / "notes" / "probe.jpg", 7)
        os.symlink("By Location/Trip/notes", d / "research")
        self.locked = [a / "research" / "probe.jpg", self.tmp / "vault" / "probe.jpg", c / "research" / "probe.jpg",
                       d / "By Location" / "Trip" / "notes" / "probe.jpg"]
        for f in self.locked:
            f.chmod(0)

    def tearDown(self):
        for f in self.locked:
            f.chmod(0o644)
        shutil.rmtree(self.tmp, ignore_errors=True)

    def planted(self, folder, trip="hallstatt-feb"):
        data = json.loads(json.dumps(self.table))
        t = next(t for t in data["trips"] if t["id"] == trip)
        t["archive_folders"] = [folder]
        path = self.tmp / "trips.json"
        path.write_text(json.dumps(data), encoding="utf-8")
        return path

    def refused(self, folder, reason, archive=None):
        path = self.planted(folder)
        with self.assertRaises(ConfigError) as cm:
            load_trips(path, archive) if archive is not None else load_trips(path)
        checked = WITH_LINKS if archive is not None else NAME_ONLY
        self.assertEqual(str(cm.exception),
                         f"{path}: trip 'hallstatt-feb': archive folder {folder!r} {reason}. Checked: {checked}")

    def test_control_the_committed_table_loads(self):
        self.assertEqual(len(load_trips(paths.DEFAULT_TRIPS)), 25)  # 24 timeline segments and the Australia trip (October 1, 2026)
        self.assertEqual(len(load_trips(paths.DEFAULT_TRIPS, self.arch)), 25)  # its folders do not exist here: skipped
        for ok in ("By Location/Trip", "By Location", "By Location/Trip/", "By Location/2025 Abroad/Research notes"):
            self.assertIn("hallstatt-feb", load_trips(self.planted(ok), self.arch), ok)
            self.assertIn("hallstatt-feb", load_trips(self.planted(ok)), ok)

    @unittest.skipUnless(ARCHIVE.is_dir(), "private archive not available on this machine")
    def test_control_the_committed_table_passes_the_link_rule_on_the_real_archive(self):
        # Metadata only: the trip folders are resolved and research/ is compared by identity, never listed.
        self.assertEqual(len(load_trips(paths.DEFAULT_TRIPS, ARCHIVE)), 25)

    def test_by_name_with_or_without_an_archive(self):
        cases = [
            (".", "is '.'"),
            ("./", "is '.'"),
            ("By Location/..", "has a '..' component"),
            ("By Location/../By Location/Trip", "has a '..' component"),
            ("By Location/./Trip", "has a '.' component"),
            ("/abs/By Location/Trip", "is absolute"),
            ("\\By Location\\Trip", "is absolute"),
            ("Trips/By Location", "does not begin with 'By Location/'"),
            ("by location/Trip", "does not begin with 'By Location/'"),
            ("", "is not a folder path"),
            (42, "is not a folder path"),
            ("research/timeline", "is in a research/ folder"),
            ("By Location/Trip/Research", "is in a research/ folder"),
            ("By Location/reſearch", "is in a research/ folder"),
        ]
        for folder, reason in cases:
            with self.subTest(folder=folder):
                self.refused(folder, reason)
                self.refused(folder, reason, archive=self.arch)

    def test_a_linked_trip_folder_into_research(self):
        self.refused("By Location/ToResearch",
                     "reaches the archive's research/ folder through a symlink (resolves to research)", archive=self.arch)

    def test_a_linked_trip_folder_out_of_by_location(self):
        out = (self.tmp / "outside").resolve()
        self.refused("By Location/Out", f"resolves outside the archive's 'By Location/' folder (to {out})", archive=self.arch)
        self.refused("By Location/ToRoot",
                     f"resolves outside the archive's 'By Location/' folder (to {self.arch.resolve()})", archive=self.arch)

    def test_a_link_to_where_research_really_lives(self):
        vault = (self.tmp / "vault").resolve()
        self.refused("By Location/Back", "reaches the archive's research/ folder through a symlink "
                     f"(resolves to {vault} inside the archive's research/ folder)", archive=self.arch_vault)

    def test_a_trip_folder_that_contains_research(self):
        c = self.arch_rooted.resolve()
        self.refused("By Location", f"contains the archive's research/ folder (at {c / 'research'})", archive=self.arch_rooted)
        d = self.arch_inside.resolve()
        self.refused("By Location/Trip",
                     f"contains the archive's research/ folder (at {d / 'By Location' / 'Trip' / 'notes'})",
                     archive=self.arch_inside)
        self.refused("By Location/Trip/notes", "reaches the archive's research/ folder through a symlink "
                     f"(resolves to {d / 'By Location' / 'Trip' / 'notes'} inside the archive's research/ folder)",
                     archive=self.arch_inside)

    def test_a_trip_folder_that_cannot_be_resolved(self):
        path = self.planted("By Location/Loop1")
        with self.assertRaises(ConfigError) as cm:
            load_trips(path, self.arch)
        msg = str(cm.exception)
        self.assertTrue(msg.startswith(f"{path}: trip 'hallstatt-feb': archive folder 'By Location/Loop1' cannot be "
                                       "resolved to rule out the archive's research/ folder ("), msg)
        self.assertTrue(msg.endswith(f". Checked: {WITH_LINKS}"), msg)


# --- the real CLI --------------------------------------------------------------------------------

AUDIT = r"""
import atexit, json, os, runpy, sys
watch = [w for w in sys.argv[1].split(os.pathsep) if w]
log_path = sys.argv[2]
seen = []
def _s(p):
    try:
        return os.fsdecode(os.fspath(p))
    except TypeError:
        return None
def hook(event, args):
    if event in ("open", "os.listdir", "os.scandir") and args:
        s = _s(args[0])
        if s and any(s.startswith(w) for w in watch):
            seen.append([event, s])
    elif event == "subprocess.Popen":
        flat = [_s(a) for a in (args[1] if isinstance(args[1], (list, tuple)) else [args[1]])]
        if any(a and any(w in a for w in watch) for a in flat):
            seen.append([event, " ".join(a for a in flat if a)])
def dump():
    with open(log_path, "w", encoding="utf-8") as f:
        json.dump(seen, f)
atexit.register(dump)
sys.addaudithook(hook)
sys.argv = ["pipeline", *sys.argv[3:]]
runpy.run_module("pipeline", run_name="__main__", alter_sys=True)
"""


def write_selection(path: Path, rows):
    with open(path, "w", newline="", encoding="utf-8") as f:
        w = csv.writer(f)
        w.writerow(["archive_path", "trip", "place", "title"])
        for rel in rows:
            w.writerow([rel, "hallstatt-feb", "Hallstatt", ""])


def snapshot(root: Path) -> dict:
    return {str(p.relative_to(root)): hashlib.sha256(p.read_bytes()).hexdigest()
            for p in sorted(root.rglob("*")) if p.is_file()}


@unittest.skipUnless(HAVE_INPUTS, "private archive or exiftool not available on this machine")
class CommandLine(unittest.TestCase):
    """The real CLI under an audit hook: planted manifests and trip folders stop the run before research/ is touched."""

    @classmethod
    def setUpClass(cls):
        cls.tmp = Path(tempfile.mkdtemp(prefix="g6-cli-"))
        arch = cls.arch = cls.tmp / "archive"
        for rel in REAL:
            dest = arch / rel
            dest.parent.mkdir(parents=True, exist_ok=True)
            shutil.copy2(ARCHIVE / rel, dest)
        # The test's own research/ folder with generated frames, readable: before G6 the stage stacked them.
        frames(arch / "research" / "frames", "r")
        frames(arch / "Process" / "frames", "p")
        os.symlink("../research/frames", arch / "Process" / "linked")
        cls.research = (arch / "research").resolve()
        cls.selection = cls.tmp / "selection.csv"
        write_selection(cls.selection, [IPHONE_GPS, NIKON])
        cls.control = cls.run_cli("control", frames_dir="Process/frames")

    @classmethod
    def tearDownClass(cls):
        shutil.rmtree(cls.tmp, ignore_errors=True)

    @classmethod
    def run_cli(cls, name, frames_dir=None, trips=None, out=None, cache=None):
        out = out or cls.tmp / f"{name}-out"
        log = cls.tmp / f"{name}-audit.json"
        env = dict(os.environ, PYTHONPATH=str(paths.REPO_ROOT))
        manifest = cls.tmp / f"{name}-stacks.json"
        entries = [] if frames_dir is None else [
            {"file": NIKON, "method": "mean", "frames_dir": frames_dir, "frames": 4, "frames_source": "test-declared"}]
        manifest.write_text(json.dumps({"stacks": entries}), encoding="utf-8")
        env["PHOTO_STACKS_MANIFEST"] = str(manifest)
        args = ["--archive", str(cls.arch), "--selection", str(cls.selection),
                "--trips", str(trips or paths.DEFAULT_TRIPS),
                "--content-out", str(out / "content.json"), "--review-out", str(out / "review.csv"),
                "--renditions-dir", str(out / "photos"), "--cache-dir", str(cache or cls.tmp / f"{name}-cache"),
                "--widths", "480"]
        watch = os.pathsep.join({str(cls.arch), str(cls.arch.resolve())})
        proc = subprocess.run([sys.executable, "-c", AUDIT, watch, str(log), *args],
                              cwd=paths.REPO_ROOT, capture_output=True, text=True, env=env)
        proc.out, proc.manifest = out, manifest
        proc.audit = json.loads(log.read_text(encoding="utf-8")) if log.exists() else None
        return proc

    def research_access(self, audit):
        hits = []
        for event, s in audit:
            if event == "subprocess.Popen":
                if "research" in s:
                    hits.append((event, s))
            elif Path(os.path.realpath(s)) == self.research or self.research in Path(os.path.realpath(s)).parents:
                hits.append((event, s))
        return hits

    def test_0_control_run_stacks_an_ordinary_folder_and_the_audit_sees_it(self):
        c = self.control
        self.assertEqual(c.returncode, 0, c.stdout[-3000:] + c.stderr[-3000:])
        doc = json.loads((c.out / "content.json").read_text(encoding="utf-8"))
        p = next(p for p in doc["photos"] if p["file"] == NIKON)
        self.assertEqual([i["frames"] for i in p["stack"]["intermediates"]], [1, 2, 4])
        self.assertIsNotNone(c.audit)
        # The hook sees frame reads: the control's frames were listed and opened.
        self.assertTrue([s for e, s in c.audit if e == "open" and "/Process/frames/p01.jpg" in s], c.audit[:20])
        self.assertTrue([s for e, s in c.audit if e in ("os.scandir", "os.listdir") and s.rstrip("/").endswith("/Process/frames")],
                        c.audit[:20])
        self.assertEqual(self.research_access(c.audit), [])

    def planted_stack(self, name, frames_dir, clause):
        proc = self.run_cli(name, frames_dir=frames_dir)
        self.assertEqual(proc.returncode, 1, proc.stdout[-3000:] + proc.stderr[-3000:])
        self.assertIn(f"pipeline.stacks: stack manifest {proc.manifest} entry 0 (file {NIKON!r}): {clause}", proc.stderr)
        self.assertNotIn("Traceback", proc.stderr)
        self.assertIsNotNone(proc.audit)
        self.assertEqual(self.research_access(proc.audit), [])
        self.assertFalse((proc.out / "content.json").exists())
        self.assertFalse((proc.out / "review.csv").exists())
        self.assertEqual([f for f in tree_files(proc.out) if "/stack/" in f], [])
        return proc

    def test_1_a_manifest_into_research_stops_the_run(self):
        self.planted_stack("direct", "research/frames", "frames_dir 'research/frames' is in a research/ folder")

    def test_2_a_manifest_through_a_linked_folder_stops_the_run(self):
        self.planted_stack("linked", "Process/linked",
                           "frames_dir 'Process/linked' reaches the archive's research/ folder through a symlink")

    def test_3_a_refused_manifest_leaves_the_last_good_output_byte_identical(self):
        before = snapshot(self.control.out)
        self.assertTrue([f for f in before if "/stack/" in f])
        proc = self.run_cli("over-control", frames_dir="research/frames", out=self.control.out,
                            cache=self.tmp / "control-cache")
        self.assertEqual(proc.returncode, 1, proc.stdout[-3000:] + proc.stderr[-3000:])
        self.assertEqual(snapshot(self.control.out), before)
        self.assertEqual(self.research_access(proc.audit), [])

    def test_4_a_trip_folder_by_location_dotdot_stops_the_run_before_the_archive_is_read(self):
        data = json.loads(paths.DEFAULT_TRIPS.read_text(encoding="utf-8"))
        next(t for t in data["trips"] if t["id"] == "hallstatt-feb")["archive_folders"] = ["By Location/.."]
        trips = self.tmp / "trips-dotdot.json"
        trips.write_text(json.dumps(data), encoding="utf-8")
        proc = self.run_cli("dotdot", trips=trips)
        self.assertEqual(proc.returncode, 2, proc.stdout[-3000:] + proc.stderr[-3000:])
        self.assertEqual(proc.stderr.strip().splitlines(),
                         [f"error: {trips}: trip 'hallstatt-feb': archive folder 'By Location/..' has a '..' component. "
                          f"Checked: {WITH_LINKS}"])  # G7: build.py passes the archive root, so the link rule runs too
        self.assertFalse([l for l in proc.stdout.splitlines() if l.startswith(("archive:", "selection:"))], proc.stdout)
        self.assertFalse(proc.out.exists())
        self.assertEqual(proc.audit, [], "nothing under the archive is opened, listed or passed to a subprocess")


if __name__ == "__main__":
    unittest.main()
