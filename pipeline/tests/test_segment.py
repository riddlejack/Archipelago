"""Checks for the T16 composition stage (pipeline/segment.py).

The committed results (pipeline/segment_model/composition.json) and sample check
(sample-check.json) are read as they are; the grouping is recomputed here from the
model's raw class fractions. Tamper tests write changed copies into a temporary
folder and say "planted" in their names.

ModelReproduces re-runs the real model on one photo through `segment.sh verify`.
It needs the stage's own venv (torch) and the 2.3 GB weights, which are not in
git; without them it is skipped with a visible reason. It never writes.
"""

import copy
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

    def test_every_analysed_photo_has_a_result_for_its_file(self):
        rec = committed()
        for p in stats.analysed(real_doc()["photos"]):
            self.assertIn(p["sha256"], rec["photos"], p["id"])
            self.assertEqual(rec["photos"][p["sha256"]]["id"], p["id"])


class ContentComposition(unittest.TestCase):
    def test_content_composition_is_the_grouped_model_output(self):
        rec = committed()
        for p in real_doc()["photos"]:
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

    def test_sample_check_covers_every_analysed_photo(self):
        chk = json.loads((SEG / segment.CHECK_NAME).read_text(encoding="utf-8"))
        photos = stats.analysed(real_doc()["photos"])
        self.assertEqual(len(photos), 14)
        self.assertEqual({p["sha256"] for p in photos}, set(chk["photos"]))
        self.assertEqual(chk["checker"], "ai")

    def test_readings_the_sample_check_found(self):
        doc = {p["id"]: p["composition"] for p in real_doc()["photos"]}
        self.assertGreater(doc["hallstatt-apr-20250427-001"]["classes"]["water"], 0.15)  # the Milky Way, misread
        self.assertGreater(doc["wyoming-20250809-002"]["building"], 0.15)  # the bee close-up, misread
        self.assertEqual(doc["wyoming-20250809-002"]["check"]["verdict"], "wrong")
        self.assertGreater(doc["morocco-20250403-002"]["sand"], 0.5)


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

    def test_real_doc_gets_composition_for_every_photo(self):
        doc = self.fresh()
        errors, out = self.enrich(doc)
        self.assertEqual(errors, [])
        self.assertTrue(all("composition" in p for p in doc["photos"]))
        self.assertEqual(doc["photos"], real_doc()["photos"])
        self.assertIn("14 sample-checked, 0 not", out)

    def test_planted_reject_gets_no_composition(self):
        doc = self.fresh()
        doc["photos"][0]["curation"] = "reject"  # planted
        errors, _ = self.enrich(doc)
        self.assertEqual(errors, [])
        self.assertNotIn("composition", doc["photos"][0])
        self.assertTrue(all("composition" in p for p in doc["photos"][1:]))

    def test_planted_changed_file_is_named_not_segmented(self):
        doc = self.fresh()
        doc["photos"][3]["sha256"] = "0" * 64  # planted: a file the model has not seen
        errors, out = self.enrich(doc)
        self.assertEqual(errors, [])
        self.assertNotIn("composition", doc["photos"][3])
        self.assertIn(f"not segmented: {doc['photos'][3]['id']}", out)
        a = stats.compute(doc["photos"])
        self.assertEqual(a["composition"]["photos_not_segmented"], [doc["photos"][3]["id"]])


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


@unittest.skipUnless(HAVE_MODEL, "segment stage venv, weights or archive absent (run pipeline/segment_model/segment.sh fetch)")
class ModelReproduces(unittest.TestCase):
    def test_verify_reruns_the_model_on_one_photo_and_matches(self):
        before = (SEG / segment.RESULTS_NAME).read_bytes()
        env = {**os.environ, "PYTHONPATH": str(paths.REPO_ROOT)}
        r = subprocess.run([str(SEG_PY), "-m", "pipeline.segment", "verify", "morocco-20250403-002"],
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
