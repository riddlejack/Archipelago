"""Checks for the T16 composition stage (pipeline/segment.py).

The committed results (pipeline/segment_model/composition.json) and sample check
(sample-check.json) are read as they are; the grouping is recomputed here from the
model's raw class fractions. Tamper tests write changed copies into a temporary
folder and say "planted" in their names.

The committed run segmented the analysed set as it stood when the model last ran;
photos added to the content set since (or re-exported, so their bytes changed) have
no result, and the enrich stage names them "not segmented" and leaves them without a
composition, as segment.py documents. These tests check the photos that have a
result and that every other analysed photo is named, rather than a fixed count.

ModelReproduces re-runs the real model on one photo through `segment.sh verify`.
It needs the stage's own venv (torch) as segment.sh last installed it from the
requirements, and the 2.3 GB weights, which are not in git; without them, or with a
venv older than the requirements, it is skipped with a visible reason. It never writes.
"""

import copy
import hashlib
import io
import json
import os
import shutil
import subprocess
import tempfile
import unittest
from contextlib import redirect_stdout
from pathlib import Path

from pipeline import paths, segment, stats

SEG = paths.PIPELINE_DIR / "segment_model"
CONTENT = paths.DEFAULT_CONTENT_OUT
WEIGHTS = segment.weights_dir()
SEG_PY = SEG / ".venv" / "bin" / "python"
HAVE_MODEL = SEG_PY.is_file() and (WEIGHTS / "model.safetensors").is_file() and paths.DEFAULT_ARCHIVE.is_dir()


def seg_venv_current() -> bool:
    """Whether the stage's venv was installed from today's requirements (segment.sh's own stamp check)."""
    stamp = SEG / ".venv" / ".requirements.sha256"
    want = hashlib.sha256((SEG / "requirements.txt").read_bytes()
                          + (paths.PIPELINE_DIR / "requirements.txt").read_bytes()).hexdigest()
    return stamp.is_file() and stamp.read_text(encoding="utf-8").strip() == want


def committed():
    return json.loads((SEG / segment.RESULTS_NAME).read_text(encoding="utf-8"))


def real_doc():
    return json.loads(CONTENT.read_text(encoding="utf-8"))


class CommittedResults(unittest.TestCase):
    def test_results_load_and_name_the_pinned_model(self):
        rec = segment.load_results(SEG)
        self.assertEqual(rec["model"]["repo"], "microsoft/beit-large-finetuned-ade-640-640")
        self.assertEqual(rec["model"]["revision"], "a38fe98baf3d5a6f69fa1a07a62b698780e5dcb1")
        self.assertEqual(rec["model"]["licence"], "Apache-2.0")
        self.assertEqual(rec["model"]["files"]["model.safetensors"]["sha256"],
                         "49a9dfc6b9d1ee8880886869a6637fe9558fce030e272ecc1cc6b28c408e00be")
        self.assertEqual(len(rec["labels"]), 150)
        self.assertNotIn("snow", rec["labels"])  # why snow is reported as unavailable

    def test_groups_are_disjoint_and_every_class_is_a_model_label(self):
        labels = set(committed()["labels"])
        seen = set()
        for g, members in segment.GROUPS.items():
            for c in members:
                self.assertIn(c, labels, f"{g}: {c}")
                self.assertNotIn(c, seen, c)
                seen.add(c)

    def test_every_result_a_photo_matches_is_that_photo_and_the_rest_are_named_not_segmented(self):
        rec = committed()
        doc = real_doc()
        matched, rest = [], []
        for p in stats.analysed(doc["photos"]):
            r = rec["photos"].get(p["sha256"])
            if r is None:
                rest.append(p["id"])
                continue
            self.assertEqual(r["id"], p["id"])
            matched.append(p["id"])
        self.assertTrue(matched)
        self.assertEqual(doc["analytics"]["composition"]["photos_segmented"], matched)
        self.assertEqual(doc["analytics"]["composition"]["photos_not_segmented"], rest)


class ContentComposition(unittest.TestCase):
    def test_content_composition_is_the_grouped_model_output(self):
        rec = committed()
        photos = stats.analysed(real_doc()["photos"])
        self.assertTrue(any("composition" in p for p in photos))
        for p in photos:
            # A photo carries a composition exactly when the committed run has a result for its file.
            self.assertEqual("composition" in p, p["sha256"] in rec["photos"], p["id"])
            if "composition" not in p:
                continue
            fr = rec["photos"][p["sha256"]]["fractions"]
            comp = p["composition"]
            other = 1.0
            for g, members in segment.GROUPS.items():
                v = sum(fr.get(c, 0.0) for c in members)
                self.assertAlmostEqual(comp[g], v, places=5, msg=f"{p['id']} {g}")
                other -= v
            self.assertAlmostEqual(comp["other"], other, places=5)
            self.assertAlmostEqual(sum(comp[g] for g in stats.COMPOSITION_GROUPS), 1.0, places=4)
            self.assertEqual(comp["unavailable"], ["snow"])
            self.assertNotIn("snow", comp)
            self.assertEqual(comp["computed"], "model")
            self.assertEqual(comp["model"], "microsoft/beit-large-finetuned-ade-640-640@a38fe98")
            self.assertIn(comp["check"]["verdict"], stats.CHECK_VERDICTS)

    def test_sample_check_covers_every_segmented_photo(self):
        chk = json.loads((SEG / segment.CHECK_NAME).read_text(encoding="utf-8"))
        seg = [p for p in stats.analysed(real_doc()["photos"]) if "composition" in p]
        self.assertTrue(seg)
        for p in seg:
            self.assertIn(p["sha256"], chk["photos"], p["id"])
            c = chk["photos"][p["sha256"]]
            self.assertEqual(c["id"], p["id"])
            self.assertEqual((p["composition"]["check"]["verdict"], p["composition"]["check"]["note"]),
                             (c["verdict"], c["note"]), p["id"])
        self.assertEqual(chk["checker"], "ai")

    def test_readings_the_sample_check_found(self):
        doc = {p["id"]: p["composition"] for p in real_doc()["photos"] if "composition" in p}
        self.assertGreater(doc["hallstatt-apr-20250427-001"]["classes"]["water"], 0.15)  # the Milky Way, misread
        self.assertGreater(doc["wyoming-20250809-002"]["building"], 0.15)  # the bee close-up, misread
        self.assertEqual(doc["wyoming-20250809-002"]["check"]["verdict"], "wrong")
        self.assertGreater(doc["morocco-20250403-030"]["sand"], 0.5)


class EnrichStage(unittest.TestCase):
    def enrich(self, doc):
        out = io.StringIO()
        with redirect_stdout(out):
            errors = segment.enrich(doc, {})
        return errors, out.getvalue()

    def fresh(self):
        doc = real_doc()
        for p in doc["photos"]:
            p.pop("composition", None)
        return doc

    def segmented_at(self, doc, nth):
        """Index of the nth photo (0 first, -1 last) whose file the committed run has a result for."""
        rec = committed()
        return [i for i, p in enumerate(doc["photos"]) if p["sha256"] in rec["photos"]][nth]

    def test_real_doc_gets_its_committed_composition_back(self):
        doc = self.fresh()
        errors, out = self.enrich(doc)
        self.assertEqual(errors, [])
        self.assertEqual(doc["photos"], real_doc()["photos"])
        rec = committed()
        photos = stats.analysed(doc["photos"])
        seg = [p["id"] for p in photos if p["sha256"] in rec["photos"]]
        rest = [p["id"] for p in photos if p["sha256"] not in rec["photos"]]
        self.assertTrue(seg)
        self.assertEqual([p["id"] for p in doc["photos"] if "composition" in p], seg)
        self.assertIn(f"composition for {len(seg)} photo(s)", out)
        self.assertIn(f"; {len(rest)} in the analysed set without a result", out)
        self.assertIn(f"; {len(seg)} sample-checked, 0 not", out)
        for pid in rest:
            self.assertIn(f"not segmented: {pid} (", out)

    def test_planted_reject_gets_no_composition(self):
        doc = self.fresh()
        i = self.segmented_at(doc, 0)
        doc["photos"][i]["curation"] = "reject"  # planted: a photo the committed run segmented
        errors, _ = self.enrich(doc)
        self.assertEqual(errors, [])
        self.assertNotIn("composition", doc["photos"][i])
        real = real_doc()["photos"]
        for j, p in enumerate(doc["photos"]):
            if j != i:
                self.assertEqual(p.get("composition"), real[j].get("composition"), p["id"])

    def test_planted_changed_file_is_named_not_segmented(self):
        doc = self.fresh()
        i = self.segmented_at(doc, -1)
        pid = doc["photos"][i]["id"]
        doc["photos"][i]["sha256"] = "0" * 64  # planted: a file the model has not seen
        errors, out = self.enrich(doc)
        self.assertEqual(errors, [])
        self.assertNotIn("composition", doc["photos"][i])
        self.assertIn(f"not segmented: {pid} (", out)
        a = stats.compute(doc["photos"])
        before = set(real_doc()["analytics"]["composition"]["photos_not_segmented"])
        self.assertNotIn(pid, before)
        self.assertEqual(a["composition"]["photos_not_segmented"],
                         [p["id"] for p in doc["photos"] if p["id"] in before or p["id"] == pid])


class PlantedTamper(unittest.TestCase):
    def write(self, tmp, rec=None, check=None):
        d = Path(tmp)
        (d / segment.RESULTS_NAME).write_text(json.dumps(rec if rec is not None else committed()), encoding="utf-8")
        chk = json.loads((SEG / segment.CHECK_NAME).read_text(encoding="utf-8"))
        (d / segment.CHECK_NAME).write_text(json.dumps(check if check is not None else chk), encoding="utf-8")
        return d

    def assertRefused(self, fn, pattern):
        with self.assertRaises(segment.SegmentError) as cm:
            fn()
        self.assertRegex(str(cm.exception), pattern)

    def test_planted_other_revision_is_refused(self):
        rec = committed()
        rec["model"]["revision"] = "main"
        with tempfile.TemporaryDirectory() as tmp:
            self.assertRefused(lambda: segment.load_results(self.write(tmp, rec)), "not the pinned")

    def test_planted_fractions_not_summing_to_one_are_refused(self):
        rec = committed()
        first = next(iter(rec["photos"].values()))
        k = next(iter(first["fractions"]))
        first["fractions"][k] += 0.01
        with tempfile.TemporaryDirectory() as tmp:
            self.assertRefused(lambda: segment.load_results(self.write(tmp, rec)), "sum to")

    def test_planted_unknown_label_is_refused(self):
        rec = committed()
        first = next(iter(rec["photos"].values()))
        first["fractions"]["snow"] = first["fractions"].pop(next(iter(first["fractions"])))
        first["linear_rgb"]["snow"] = [0.5, 0.5, 0.5]
        with tempfile.TemporaryDirectory() as tmp:
            self.assertRefused(lambda: segment.load_results(self.write(tmp, rec)), "labels not in the model")

    def test_planted_regrouping_without_a_rerun_is_refused(self):
        rec = committed()
        rec["groups"]["vegetation"].append("field")
        with tempfile.TemporaryDirectory() as tmp:
            self.assertRefused(lambda: segment.load_results(self.write(tmp, rec)), "groups differ")

    def test_planted_bad_verdict_or_stale_check_is_refused(self):
        chk = json.loads((SEG / segment.CHECK_NAME).read_text(encoding="utf-8"))
        bad = copy.deepcopy(chk)
        next(iter(bad["photos"].values()))["verdict"] = "fine"
        with tempfile.TemporaryDirectory() as tmp:
            self.assertRefused(lambda: segment.load_check(self.write(tmp, check=bad)), "verdict")
        stale = copy.deepcopy(chk)
        stale["model_revision"] = "0" * 40
        with tempfile.TemporaryDirectory() as tmp:
            self.assertRefused(lambda: segment.load_check(self.write(tmp, check=stale)), "check the new run again")
        nobody = copy.deepcopy(chk)
        nobody["checker"] = "someone"
        with tempfile.TemporaryDirectory() as tmp:
            self.assertRefused(lambda: segment.load_check(self.write(tmp, check=nobody)), "checker")

    def test_planted_missing_results_fail_the_stage(self):
        with tempfile.TemporaryDirectory() as tmp:
            self.assertRefused(lambda: segment.load_results(Path(tmp)), "missing")


@unittest.skipUnless(not HAVE_MODEL or seg_venv_current(),
                     "segment stage venv older than its requirements (segment.sh installs them on its next run, "
                     "e.g. pipeline/segment_model/segment.sh verify morocco-20250403-030)")
@unittest.skipUnless(HAVE_MODEL, "segment stage venv, weights or archive absent (run pipeline/segment_model/segment.sh fetch)")
class ModelReproduces(unittest.TestCase):
    def test_verify_reruns_the_model_on_one_photo_and_matches(self):
        before = (SEG / segment.RESULTS_NAME).read_bytes()
        env = {**os.environ, "PYTHONPATH": str(paths.REPO_ROOT)}
        r = subprocess.run([str(SEG_PY), "-m", "pipeline.segment", "verify", "morocco-20250403-030"],
                           cwd=paths.REPO_ROOT, capture_output=True, text=True, env=env, timeout=900)
        self.assertEqual(r.returncode, 0, r.stdout + r.stderr)
        self.assertRegex(r.stdout, r"verify: 1 photo\(s\), worst 0\.\d+, tolerance 0\.005; PASS")
        self.assertEqual((SEG / segment.RESULTS_NAME).read_bytes(), before)


class WeightsPinned(unittest.TestCase):
    @unittest.skipUnless((WEIGHTS / "model.safetensors").is_file(), "weights not fetched (pipeline/segment_model/segment.sh fetch)")
    def test_local_weights_match_the_pins(self):
        self.assertEqual(segment.check_weights(WEIGHTS), [])

    def test_a_planted_wrong_file_is_caught(self):
        with tempfile.TemporaryDirectory() as tmp:
            for name, (size, _) in segment.FILES.items():
                if size < 10_000_000:
                    (Path(tmp) / name).write_bytes(b"x" * size)  # right size, wrong bytes
            problems = segment.check_weights(Path(tmp))
            self.assertTrue(any("model.safetensors" in p and "missing" in p for p in problems))
            self.assertTrue(any("config.json" in p and "sha256" in p for p in problems))


if __name__ == "__main__":
    unittest.main()
