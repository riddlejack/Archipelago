"""Checks for the T16 analytics stage (pipeline/stats.py).

The real-data tests read the committed content set, which the pipeline wrote;
every photo there has time.correction_source `none`, so the real clock places no
photo. They recompute the numbers they assert in this file from the raw photo
records, not through the module.

The planted tests change an in-memory copy of the real content set (a clock marked
`manual`, a curation set to reject, a stack record added) and say so in their
names. A planted `manual` time is the camera's own reading relabelled; it is not a
real correction and proves only the rule.
"""

import copy
import json
import subprocess
import sys
import tempfile
import unittest
from pathlib import Path

from pipeline import paths, stats

CONTENT = paths.DEFAULT_CONTENT_OUT


def real_doc():
    return json.loads(CONTENT.read_text(encoding="utf-8"))


def by_id(doc):
    return {p["id"]: p for p in doc["photos"]}


def plant_manual(doc, ids):
    for p in doc["photos"]:
        if p["id"] in ids:
            p["time"]["correction_source"] = "manual"  # planted
    return doc


class RealContent(unittest.TestCase):
    def setUp(self):
        self.doc = real_doc()
        self.a = stats.compute(self.doc["photos"])

    def test_committed_analytics_are_what_the_photos_give(self):
        self.assertEqual(self.doc["analytics"], self.a)

    def test_basis_is_every_photo_nothing_rejected(self):
        ids = [p["id"] for p in self.doc["photos"]]
        self.assertEqual(self.a["basis"]["photos"], ids)
        self.assertEqual(self.a["basis"]["by_curation"], {"candidate": 14, "keep": 0, "flagship": 0})
        self.assertEqual(self.a["basis"]["left_out"], 0)
        self.assertEqual(self.a["basis"]["same_frame"], [["wyoming-20250809-001", "wyoming-20250809-002"]])
        self.assertEqual(self.a["basis"]["frames"], 13)

    def test_no_photo_is_placed_and_every_one_is_counted_as_left_off(self):
        clock = self.a["exposure_clock"]
        self.assertEqual(clock["included"], [])
        self.assertEqual(sum(len(e["photos"]) for e in clock["excluded"]), 14)
        self.assertEqual(clock["excluded_by_reason"], {"correction_source none": 13})
        self.assertTrue(all(p["time"]["correction_source"] == "none" for p in self.doc["photos"]))
        hours = self.a["histograms"]["hour_of_day"]
        self.assertEqual(hours, {"counts": [0] * 24, "included": 0, "excluded": 13})

    def test_ledger_numbers_recomputed_from_the_raw_records(self):
        photos = self.doc["photos"]
        seen, frames = set(), []
        for p in photos:  # one per exposure: skip a photo whose same-frame partner came first
            if p["id"] in seen:
                continue
            seen.update([p["id"], *p.get("same_frame_as", [])])
            frames.append(p)
        total = sum(p["exposure"]["shutter_s"] for p in frames)
        entries = {e["id"]: e for e in self.a["exposure_ledger"]["entries"]}
        self.assertEqual(entries["frames"]["value"], 13)
        self.assertAlmostEqual(entries["shutter-open"]["value"], total, places=6)
        self.assertEqual(entries["longest-exposure"]["value"], 30.0)
        self.assertEqual(entries["longest-exposure"]["inputs"], ["abisko-20250322-002", "hallstatt-apr-20250427-001"])
        self.assertEqual(entries["highest-iso"]["value"], 5600)
        self.assertEqual(entries["highest-iso"]["inputs"], ["hallstatt-feb-20250224-001"])
        withheld = {w["id"]: w["reason"] for w in self.a["exposure_ledger"]["withheld"]}
        self.assertEqual(withheld, {"latest-local-time": "no-corrected-clock",
                                    "coldest-shoot": "no-weather-at-capture",
                                    "highest-shoot": "no-verified-position"})
        self.assertNotIn("latest-local-time", entries)

    def test_camera_body_never_written(self):
        text = json.dumps(self.a)
        cameras = {p["exposure"]["camera"] for p in self.doc["photos"]}
        self.assertEqual(cameras, {"NIKON D7500"})
        for c in cameras:
            self.assertNotIn(c, text)
        self.assertNotIn("D7500", text)
        self.assertNotIn('"camera"', text)
        self.assertEqual(self.a["histograms"]["withheld"], [{"id": "camera-split", "reason": "camera-bodies-unconfirmed"}])

    def test_focal_and_lens_counts(self):
        focal = {v["mm"]: v["frames"] for v in self.a["histograms"]["focal_35mm"]["values"]}
        self.assertEqual(focal, {27.0: 2, 45.0: 8, 48.0: 1, 78.0: 1, 247.0: 1})
        lens = {v["lens"]: v["frames"] for v in self.a["histograms"]["lens"]["values"]}
        self.assertEqual(lens, {"30.0 mm f/1.4": 8, "18.0-300.0 mm f/3.5-5.6": 5})

    def test_composition_average_is_the_mean_of_the_photos(self):
        comp = self.a["composition"]
        self.assertEqual(len(comp["photos_segmented"]), 14)
        for g in stats.COMPOSITION_GROUPS:
            mean = sum(p["composition"][g] for p in self.doc["photos"]) / 14
            self.assertAlmostEqual(comp["groups"][g], mean, places=6)
        self.assertAlmostEqual(sum(comp["groups"].values()), 1.0, places=4)
        self.assertEqual(comp["unavailable"], ["snow"])
        self.assertEqual(comp["check"]["by_verdict"], {"right": 9, "partly-wrong": 4, "wrong": 1})
        self.assertEqual(comp["check"]["checker"], ["ai"])
        self.assertEqual(len(comp["check"]["misread"]), 5)


class PlantedClock(unittest.TestCase):
    def test_planted_manual_photos_are_placed_at_their_corrected_local_time(self):
        doc = plant_manual(real_doc(), {"hallstatt-apr-20250427-001", "abisko-20250322-002"})
        a = stats.compute(doc["photos"])
        inc = {e["id"]: e for e in a["exposure_clock"]["included"]}
        self.assertEqual(set(inc), {"hallstatt-apr-20250427-001", "abisko-20250322-002"})
        self.assertEqual(inc["hallstatt-apr-20250427-001"]["local"], "00:42:33")
        self.assertEqual(inc["hallstatt-apr-20250427-001"]["minute"], round(42 + 33 / 60, 4))
        self.assertEqual(inc["abisko-20250322-002"]["local"], "23:58:00")
        self.assertEqual(sum(len(e["photos"]) for e in a["exposure_clock"]["excluded"]), 12)
        self.assertEqual(a["histograms"]["hour_of_day"]["counts"][0], 1)
        self.assertEqual(a["histograms"]["hour_of_day"]["counts"][23], 1)
        latest = next(e for e in a["exposure_ledger"]["entries"] if e["id"] == "latest-local-time")
        self.assertEqual((latest["value"], latest["inputs"]), ("00:42:33", ["hallstatt-apr-20250427-001"]))
        self.assertEqual(len(latest["excluded"]), 11)

    def test_planted_negative_uncorrected_clock_never_reaches_the_clock_or_the_ledger(self):
        # A `none` photo planted with the latest-looking local time stays off the
        # clock and cannot become the latest local time.
        doc = plant_manual(real_doc(), {"abisko-20250322-002"})
        p = by_id(doc)["morocco-20250403-001"]
        p["time"]["corrected_local"] = "2025-04-04T03:59:59+00:00"
        self.assertEqual(p["time"]["correction_source"], "none")
        a = stats.compute(doc["photos"])
        self.assertEqual([e["id"] for e in a["exposure_clock"]["included"]], ["abisko-20250322-002"])
        self.assertIn("morocco-20250403-001", [e["id"] for e in a["exposure_clock"]["excluded"]])
        latest = next(e for e in a["exposure_ledger"]["entries"] if e["id"] == "latest-local-time")
        self.assertEqual(latest["inputs"], ["abisko-20250322-002"])
        self.assertEqual(a["histograms"]["hour_of_day"]["counts"][3], 0)

    def test_planted_both_crops_of_one_frame_are_one_tick(self):
        doc = plant_manual(real_doc(), {"wyoming-20250809-001", "wyoming-20250809-002"})
        a = stats.compute(doc["photos"])
        self.assertEqual(a["exposure_clock"]["included"][0]["photos"], ["wyoming-20250809-001", "wyoming-20250809-002"])
        self.assertEqual(len(a["exposure_clock"]["included"]), 1)

    def test_latest_counts_from_noon(self):
        doc = plant_manual(real_doc(), {"abisko-20250322-002", "wyoming-20250809-001"})
        a = stats.compute(doc["photos"])
        latest = next(e for e in a["exposure_ledger"]["entries"] if e["id"] == "latest-local-time")
        self.assertEqual(latest["value"], "23:58:00")  # later than 13:13 and before midnight


class PlantedBasis(unittest.TestCase):
    def test_planted_reject_leaves_every_view(self):
        doc = real_doc()
        by_id(doc)["hallstatt-apr-20250427-001"]["curation"] = "reject"  # planted
        plant_manual(doc, {"hallstatt-apr-20250427-001"})
        a = stats.compute(doc["photos"])
        self.assertNotIn("hallstatt-apr-20250427-001", a["basis"]["photos"])
        self.assertEqual(a["basis"]["left_out"], 1)
        self.assertEqual(a["exposure_clock"]["included"], [])
        self.assertNotIn("hallstatt-apr-20250427-001", json.dumps(a["exposure_clock"]))
        self.assertNotIn("hallstatt-apr-20250427-001", a["composition"]["photos_segmented"])
        longest = next(e for e in a["exposure_ledger"]["entries"] if e["id"] == "longest-exposure")
        self.assertEqual(longest["inputs"], ["abisko-20250322-002"])

    def test_policy_mirrors_the_site(self):
        cases = [
            ({"curation": "candidate"}, []),
            ({"curation": "keep", "people": "strangers"}, []),
            ({"curation": "flagship", "wrong_version": False}, []),
            ({"curation": "reject"}, ["reject"]),
            ({"curation": "kep"}, ["curation-unknown"]),
            ({"curation": None}, ["curation-unknown"]),
            ({"curation": "reject", "people": "friends-uncleared"}, ["reject", "friends-uncleared"]),
            ({"curation": "keep", "people": "friends-uncleared"}, ["friends-uncleared"]),
            ({"curation": "keep", "wrong_version": True}, ["wrong-version"]),
            ({"curation": "keep", "wrong_version": "yes"}, ["wrong-version"]),
        ]
        for p, want in cases:
            self.assertEqual(stats.withheld_reasons(p), want, p)


class PlantedStacks(unittest.TestCase):
    def test_planted_stack_adds_its_total_exposure(self):
        doc = real_doc()
        real = next(e for e in stats.compute(doc["photos"])["exposure_ledger"]["entries"] if e["id"] == "shutter-open")
        p = by_id(doc)["hallstatt-apr-20250427-001"]
        p["stack"] = {"frames": 118, "method": "mean", "total_exposure_s": 3540.0}  # planted
        a = stats.compute(doc["photos"])
        e = next(e for e in a["exposure_ledger"]["entries"] if e["id"] == "shutter-open")
        self.assertAlmostEqual(e["value"], real["value"] - 30.0 + 3540.0, places=6)
        self.assertEqual(e["stacks_counted"], ["hallstatt-apr-20250427-001"])

    def test_planted_stack_without_exposure_withholds_the_total(self):
        doc = real_doc()
        by_id(doc)["hallstatt-apr-20250427-001"]["stack"] = {"frames": 118, "method": "mean"}  # planted
        a = stats.compute(doc["photos"])
        self.assertNotIn("shutter-open", [e["id"] for e in a["exposure_ledger"]["entries"]])
        w = next(w for w in a["exposure_ledger"]["withheld"] if w["id"] == "shutter-open")
        self.assertEqual(w["photos"], ["hallstatt-apr-20250427-001"])


class Cli(unittest.TestCase):
    def test_cli_prints_the_same_object(self):
        with tempfile.TemporaryDirectory() as tmp:
            doc = plant_manual(real_doc(), {"mallorca-20250406-001"})
            f = Path(tmp) / "planted-content.json"
            f.write_text(json.dumps(doc), encoding="utf-8")
            r = subprocess.run([sys.executable, "-m", "pipeline.stats", "--content", str(f)],
                               cwd=paths.REPO_ROOT, capture_output=True, text=True)
            self.assertEqual(r.returncode, 0, r.stderr)
            self.assertEqual(json.loads(r.stdout), stats.compute(doc["photos"]))


if __name__ == "__main__":
    unittest.main()
