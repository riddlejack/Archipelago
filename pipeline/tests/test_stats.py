"""Checks for the T16 analytics stage (pipeline/stats.py).

The real-data tests read the committed content set, which the pipeline wrote;
every photo there has time.correction_source `none`, so the real clock places no
photo. They recompute the numbers they assert in this file from the raw photo
records, not through the module.

The planted tests change an in-memory copy of the real content set (a clock marked
`manual`, a curation set to reject, a stack record added, an EXIF field dropped)
and say so in their names. A planted `manual` time is the camera's own reading
relabelled; it is not a real correction and proves only the rule. The GATE-A case
(a string f-number) is run through the real build.exposure_for.
"""

import copy
import json
import subprocess
import sys
import tempfile
import unittest
from pathlib import Path

from pipeline import build, paths, stats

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
        self.assertEqual(clock["excluded_by_reason"], {"correction_source none": 14})
        self.assertTrue(all(p["time"]["correction_source"] == "none" for p in self.doc["photos"]))
        self.assertEqual(clock["coverage"], {"counted": 0, "of": 14, "missing": [p["id"] for p in self.doc["photos"]]})
        hours = self.a["histograms"]["hour_of_day"]
        self.assertEqual(hours, {"counts": [0] * 24, "exposures": 0, "photos_left_off": 14})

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
        # Every field is on every real frame, so every entry covers all 13.
        reps = [p["id"] for p in frames]
        for e in entries.values():
            self.assertEqual(e["coverage"], {"counted": 13, "of": 13, "missing": []}, e["id"])
        latest = next(w for w in self.a["exposure_ledger"]["withheld"] if w["id"] == "latest-local-time")
        self.assertEqual(latest["coverage"], {"counted": 0, "of": 13, "missing": reps})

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
        for key in ("focal_35mm", "lens"):
            self.assertEqual(self.a["histograms"][key]["coverage"], {"counted": 13, "of": 13, "missing": []})

    def test_composition_average_is_the_mean_of_the_photos(self):
        comp = self.a["composition"]
        self.assertEqual(len(comp["photos_segmented"]), 14)
        for g in stats.COMPOSITION_GROUPS:
            mean = sum(p["composition"][g] for p in self.doc["photos"]) / 14
            self.assertAlmostEqual(comp["groups"][g], mean, places=6)
        self.assertAlmostEqual(sum(comp["groups"].values()), 1.0, places=4)
        self.assertEqual(comp["unavailable"], ["snow"])
        # verifier-T16: hallstatt-feb-20250224-001's tree region is forest, read right.
        self.assertEqual(comp["check"]["by_verdict"], {"right": 10, "partly-wrong": 3, "wrong": 1})
        self.assertEqual(comp["check"]["checker"], ["ai"])
        self.assertEqual([m["id"] for m in comp["check"]["misread"]],
                         ["morocco-20250403-001", "mallorca-20250406-001", "hallstatt-apr-20250427-001", "wyoming-20250809-002"])
        self.assertEqual(comp["coverage"], {"counted": 14, "of": 14, "missing": []})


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
        self.assertEqual(latest["coverage"]["counted"], 2)
        self.assertEqual(len(latest["coverage"]["missing"]), 11)
        self.assertNotIn("hallstatt-apr-20250427-001", latest["coverage"]["missing"])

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

    def test_planted_each_crop_is_placed_by_its_own_source_in_either_order(self):
        # verifier-T16 (non-blocking): the first photo by id used to decide for its partner.
        for placed, left in (("wyoming-20250809-001", "wyoming-20250809-002"),
                             ("wyoming-20250809-002", "wyoming-20250809-001")):
            doc = plant_manual(real_doc(), {placed})
            a = stats.compute(doc["photos"])
            clock = a["exposure_clock"]
            self.assertEqual([(e["id"], e["frame"], e["photos"]) for e in clock["included"]],
                             [(placed, "wyoming-20250809-001", [placed])])
            self.assertIn({"id": left, "frame": "wyoming-20250809-001", "photos": [left],
                           "reason": "correction_source none"}, clock["excluded"])
            self.assertEqual(clock["coverage"]["counted"], 1)
            self.assertIn(left, clock["coverage"]["missing"])
            self.assertEqual(a["histograms"]["hour_of_day"]["exposures"], 1)

    def test_planted_crops_placed_at_different_times_are_both_left_off(self):
        doc = plant_manual(real_doc(), {"wyoming-20250809-001", "wyoming-20250809-002"})
        by_id(doc)["wyoming-20250809-002"]["time"]["corrected_local"] = "2025-08-09T15:00:00-06:00"  # planted
        a = stats.compute(doc["photos"])
        self.assertEqual(a["exposure_clock"]["included"], [])
        self.assertIn({"id": "wyoming-20250809-001", "frame": "wyoming-20250809-001",
                       "photos": ["wyoming-20250809-001", "wyoming-20250809-002"],
                       "reason": "crops disagree on corrected time"}, a["exposure_clock"]["excluded"])

    def test_planted_missing_correction_source_is_named_not_printed_as_none(self):
        doc = real_doc()
        del by_id(doc)["abisko-20250322-001"]["time"]["correction_source"]  # planted
        a = stats.compute(doc["photos"])
        self.assertEqual(a["exposure_clock"]["excluded_by_reason"],
                         {"correction_source missing": 1, "correction_source none": 13})
        self.assertNotIn("None", json.dumps(a["exposure_clock"]))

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

    def test_policy_withholds_research_files_as_the_site_does(self):
        # G5: the `file` rule G2 added to withheldReasons (research-folder, file-unknown).
        # site/scripts/analytics.test.mjs runs these cases, and many more, through both
        # implementations and requires the same answer.
        cases = [
            ({"curation": "keep"}, []),  # no file key: a policy-only record, neither reason
            ({"curation": "keep", "file": "By Location/2025 Abroad/Trip/2025-02-24/x.jpg"}, []),
            ({"curation": "keep", "file": "research/x.jpg"}, ["research-folder"]),
            ({"curation": "keep", "file": "By Location/Trip/Research/x.jpg"}, ["research-folder"]),
            ({"curation": "keep", "file": "By Location\\Trip\\RESEARCH\\x.jpg"}, ["research-folder"]),
            ({"curation": "keep", "file": "reſearch/x.jpg"}, ["research-folder"]),  # long s, NFKC
            ({"curation": "keep", "file": "ｒｅｓｅａｒｃｈ/x.jpg"}, ["research-folder"]),  # fullwidth
            ({"curation": "keep", "file": "researcher/x.jpg"}, []),
            ({"curation": "keep", "file": "Research notes/x.jpg"}, []),
            ({"curation": "keep", "file": "research-2025/x.jpg"}, []),
            ({"curation": "keep", "file": "Trip/research.jpg"}, []),
            ({"curation": "keep", "file": None}, ["file-unknown"]),
            ({"curation": "keep", "file": 42}, ["file-unknown"]),
            ({"curation": "keep", "file": ["research", "x.jpg"]}, ["file-unknown"]),
            ({"curation": "reject", "people": "friends-uncleared", "wrong_version": True, "file": "research/x.jpg"},
             ["reject", "friends-uncleared", "wrong-version", "research-folder"]),
        ]
        for p, want in cases:
            self.assertEqual(stats.withheld_reasons(p), want, p)

    def test_planted_research_photo_leaves_every_view(self):
        # G5 planted negative: a copy of a real photo pointed into research/ (planted; the
        # pipeline refuses such a row at ingest) is left out exactly as the site leaves it out.
        doc = real_doc()
        want = stats.compute(copy.deepcopy(doc["photos"]))
        planted = copy.deepcopy(by_id(doc)["hallstatt-apr-20250427-001"])
        planted["id"] = "planted-research-001"
        planted["file"] = "research/planted-by-g5-test.jpg"
        planted["time"]["correction_source"] = "manual"  # planted: it would be placed on the clock if counted
        doc["photos"].append(planted)
        self.assertEqual(stats.withheld_reasons(planted), ["research-folder"])
        a = stats.compute(doc["photos"])
        self.assertNotIn("planted-research-001", json.dumps(a))
        self.assertEqual(a["basis"]["left_out"], 1)
        want["basis"]["left_out"] = 1
        self.assertEqual(a, want)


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
        self.assertEqual(w["coverage"], {"counted": 12, "of": 13, "missing": ["hallstatt-apr-20250427-001"]})


def ledger(a):
    return ({e["id"]: e for e in a["exposure_ledger"]["entries"]},
            {w["id"]: w for w in a["exposure_ledger"]["withheld"]})


class PlantedMissingFields(unittest.TestCase):
    """A frame without an EXIF field is named in the coverage of every number that needs it."""

    def test_gate_a_string_fnumber_through_build_exposure_for(self):
        # GATE-A note on build.py:167: a non-numeric f-number drops aperture, ISO and focal
        # lengths together. hallstatt-feb's real values (content.json's exposure, which
        # exiftool wrote) with the f-number as a string, through the real function.
        doc = real_doc()
        p = by_id(doc)["hallstatt-feb-20250224-001"]
        x = p["exposure"]
        e = {"exposure_time": x["shutter_s"], "fnumber": "f/7.1", "iso": x["iso"], "focal": x["focal_mm"],
             "focal35": x["focal_35mm"], "model": x["camera"], "lens": x["lens"]}
        p["exposure"] = build.exposure_for(e)  # planted
        self.assertNotIn("iso", p["exposure"])
        a = stats.compute(doc["photos"])
        entries, _ = ledger(a)
        iso = entries["highest-iso"]
        self.assertEqual(iso["value"], 4000)  # the highest of the 12 that carry one, and it says so:
        self.assertEqual(iso["coverage"], {"counted": 12, "of": 13, "missing": ["hallstatt-feb-20250224-001"]})
        self.assertEqual(a["histograms"]["focal_35mm"]["coverage"]["missing"], ["hallstatt-feb-20250224-001"])
        self.assertEqual(entries["longest-exposure"]["coverage"]["missing"], [])  # shutter survived
        self.assertIn("stats: gap: highest-iso over 12 of 13; missing: hallstatt-feb-20250224-001", stats.summary(a))

    def test_planted_frame_without_shutter_time(self):
        doc = real_doc()
        del by_id(doc)["abisko-20250322-002"]["exposure"]["shutter_s"]  # planted
        a = stats.compute(doc["photos"])
        entries, withheld = ledger(a)
        self.assertNotIn("shutter-open", entries)
        self.assertEqual(withheld["shutter-open"]["coverage"]["missing"], ["abisko-20250322-002"])
        longest = entries["longest-exposure"]
        self.assertEqual((longest["value"], longest["inputs"]), (30.0, ["hallstatt-apr-20250427-001"]))
        self.assertEqual(longest["coverage"], {"counted": 12, "of": 13, "missing": ["abisko-20250322-002"]})

    def test_planted_no_frame_with_iso_withholds_it(self):
        doc = real_doc()
        for p in doc["photos"]:
            del p["exposure"]["iso"]  # planted
        a = stats.compute(doc["photos"])
        entries, withheld = ledger(a)
        self.assertNotIn("highest-iso", entries)
        self.assertEqual(withheld["highest-iso"]["coverage"]["counted"], 0)
        self.assertEqual(len(withheld["highest-iso"]["coverage"]["missing"]), 13)

    def test_planted_crop_without_a_field_takes_its_partners_value(self):
        doc = real_doc()
        del by_id(doc)["wyoming-20250809-001"]["exposure"]["iso"]  # planted; 002 still carries 250
        a = stats.compute(doc["photos"])
        self.assertEqual(ledger(a)[0]["highest-iso"]["coverage"]["missing"], [])
        self.assertEqual(a, stats.compute(real_doc()["photos"]))

    def test_planted_crops_that_disagree_stop_the_stage(self):
        doc = real_doc()
        by_id(doc)["wyoming-20250809-002"]["exposure"]["iso"] = 800  # planted
        with self.assertRaisesRegex(ValueError, "disagree on exposure.iso"):
            stats.compute(doc["photos"])
        self.assertEqual(stats.enrich({"photos": doc["photos"]}, {})[0][:40], "photos of one exposure disagree on expos")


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
