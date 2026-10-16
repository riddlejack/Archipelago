"""Checks for the T16 analytics stage (pipeline/stats.py).

The real-data tests read the committed content set, which the pipeline wrote. They
recompute every number they assert in this file from the raw photo records (frames
from the raw same_frame_as links, values from each photo's exposure, time and
composition, verdicts from sample-check.json), not through the module, so they hold
for whatever photos the set holds. The set has grown since these tests were first
written against fourteen photos with every clock uncorrected: it now holds corrected
clocks (manual, gps-exif) beside uncorrected ones, frames without EXIF, a real stack,
a three-crop frame and photos the segmentation never saw.

The planted tests change an in-memory copy of the real content set (a clock marked
`manual`, a curation set to reject, a stack record added, an EXIF field dropped) and
say so in their names. The clock tests first relabel every clock `none` (planted: the
state of the first content set), so only the photos they plant are placed; a planted
`manual` time is the photo's own corrected_local relabelled and proves only the rule.
The stack tests keep only the photos that carry a shutter time (planted), because the
real frames without one withhold the shutter total. The GATE-A case (a string
f-number) is run through the real build.exposure_for.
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
SAMPLE_CHECK = paths.PIPELINE_DIR / "segment_model" / "sample-check.json"
SHOWN = ("candidate", "keep", "flagship")
CORRECTED = ("iphone-anchor", "gps-exif", "manual")


def real_doc():
    return json.loads(CONTENT.read_text(encoding="utf-8"))


def by_id(doc):
    return {p["id"]: p for p in doc["photos"]}


def plant_manual(doc, ids):
    for p in doc["photos"]:
        if p["id"] in ids:
            p["time"]["correction_source"] = "manual"  # planted
    return doc


def plant_uncorrected(doc):
    """Every clock relabelled `none` (planted), so a planted test places only the photos it plants."""
    for p in doc["photos"]:
        p["time"]["correction_source"] = "none"  # planted
    return doc


def keep_shutter_photos(doc):
    """Only the photos that carry their own shutter time (planted), so the shutter total is published."""
    doc["photos"] = [p for p in doc["photos"] if "shutter_s" in p["exposure"]]  # planted
    return doc


def raw_frames(photos):
    """Frames from the raw same_frame_as links (either direction), not through stats.frames_of.

    Each frame is its photos in id order, so f[0] names it; frames are in the order
    their first photo appears.
    """
    by = {p["id"]: p for p in photos}
    links = {i: set() for i in by}
    for p in photos:
        for o in p.get("same_frame_as") or []:
            if o in by:
                links[p["id"]].add(o)
                links[o].add(p["id"])
    seen, out = set(), []
    for p in photos:
        if p["id"] in seen:
            continue
        group, todo = set(), [p["id"]]
        while todo:
            i = todo.pop()
            if i not in group:
                group.add(i)
                todo.extend(links[i])
        seen |= group
        out.append(sorted((by[i] for i in group), key=lambda q: q["id"]))
    return out


def raw_value(frame, field):
    """The frame's value for an exposure field from its photos' records, or None."""
    vals = {p["exposure"][field] for p in frame if p["exposure"].get(field) is not None}
    if len(vals) > 1:
        raise AssertionError(f"crops of {frame[0]['id']} disagree on {field}: {vals}")
    return next(iter(vals), None)


def raw_extreme(frames, field):
    """(the largest value, the frames carrying it, the frames carrying none), from the raw records."""
    vals = [(raw_value(f, field), f[0]["id"]) for f in frames]
    best = max(v for v, _ in vals if v is not None)
    return best, sorted(i for v, i in vals if v == best), [i for v, i in vals if v is None]


def frame_ids(doc, pid):
    return next([p["id"] for p in f] for f in raw_frames(doc["photos"]) if pid in [p["id"] for p in f])


def cov(of, missing):
    return {"counted": of - len(missing), "of": of, "missing": list(missing)}


def ordered(fids, ids):
    """`ids` in the frames' order."""
    s = set(ids)
    return [f for f in fids if f in s]


def ledger(a):
    return ({e["id"]: e for e in a["exposure_ledger"]["entries"]},
            {w["id"]: w for w in a["exposure_ledger"]["withheld"]})


class RealContent(unittest.TestCase):
    def setUp(self):
        self.doc = real_doc()
        self.a = stats.compute(self.doc["photos"])
        # The photos the site shows, from the raw marks (site/src/lib/content.ts's rule;
        # the pipeline refuses research files at ingest, so content.json holds none).
        self.shown = [p for p in self.doc["photos"] if p["curation"] in SHOWN
                      and p.get("people") != "friends-uncleared" and p.get("wrong_version", False) is False]
        self.frames = raw_frames(self.shown)
        self.fids = [f[0]["id"] for f in self.frames]

    def test_committed_analytics_are_what_the_photos_give(self):
        self.assertEqual(self.doc["analytics"], self.a)

    def test_basis_is_every_photo_the_site_shows(self):
        basis = self.a["basis"]
        self.assertEqual(basis["photos"], [p["id"] for p in self.shown])
        self.assertEqual(basis["left_out"], len(self.doc["photos"]) - len(self.shown))
        self.assertEqual(basis["by_curation"], {c: sum(1 for p in self.shown if p["curation"] == c) for c in SHOWN})
        self.assertEqual(basis["same_frame"], [[p["id"] for p in f] for f in self.frames if len(f) > 1])
        self.assertEqual(basis["frames"], len(self.frames))

    def test_only_corrected_clocks_are_placed_and_every_other_photo_is_counted_as_left_off(self):
        clock = self.a["exposure_clock"]
        sources = {p["time"].get("correction_source") for p in self.shown}
        self.assertLessEqual(sources, set(CORRECTED) | {"none"})  # the real set's sources; a missing one is planted below
        ticks, left, hours = set(), [], [0] * 24
        for f in self.frames:
            on = [p for p in f if p["time"]["correction_source"] in CORRECTED]
            left += [p["id"] for p in f if p not in on]
            if on:
                local = {p["time"]["corrected_local"][11:19] for p in on}
                self.assertEqual(len(local), 1, f"crops of {f[0]['id']} placed at different times")
                t = local.pop()
                ticks.add((on[0]["id"], f[0]["id"], tuple(p["id"] for p in on), t,
                           tuple(sorted({p["time"]["correction_source"] for p in on}))))
                hours[int(t[:2])] += 1
        got = [(e["id"], e["frame"], tuple(e["photos"]), e["local"], tuple(e["correction_sources"]))
               for e in clock["included"]]
        self.assertEqual(len(got), len(ticks))
        self.assertEqual(set(got), ticks)
        self.assertEqual(clock["excluded_by_reason"], {"correction_source none": len(left)} if left else {})
        self.assertEqual([i for e in clock["excluded"] for i in e["photos"]], left)
        self.assertEqual(clock["coverage"], cov(len(self.shown), left))
        self.assertEqual(self.a["histograms"]["hour_of_day"],
                         {"counts": hours, "exposures": len(ticks), "photos_left_off": len(left)})

    def test_ledger_numbers_recomputed_from_the_raw_records(self):
        n, fids = len(self.frames), self.fids
        entries, withheld = ledger(self.a)
        self.assertEqual((entries["frames"]["value"], entries["frames"]["inputs"]), (n, fids))
        # Time with the shutter open: each frame's shutter time, or its stack's total; withheld,
        # naming the frames, while any frame has neither.
        total, no_shutter = 0.0, []
        for f in self.frames:
            st = next((p["stack"] for p in f if isinstance(p.get("stack"), dict)), None)
            if st is not None and st.get("total_exposure_s") is not None:
                total += st["total_exposure_s"]
            elif st is not None and st.get("per_frame_shutter_s") is not None and isinstance(st.get("frames"), int):
                total += st["per_frame_shutter_s"] * st["frames"]
            elif st is None and raw_value(f, "shutter_s") is not None:
                total += raw_value(f, "shutter_s")
            else:
                no_shutter.append(f[0]["id"])
        if no_shutter:
            self.assertNotIn("shutter-open", entries)
            self.assertEqual(withheld["shutter-open"],
                             {"id": "shutter-open", "reason": "exposure-missing", "coverage": cov(n, no_shutter)})
        else:
            self.assertAlmostEqual(entries["shutter-open"]["value"], total, places=6)
        for eid, field in (("longest-exposure", "shutter_s"), ("highest-iso", "iso")):
            best, inputs, missing = raw_extreme(self.frames, field)
            self.assertEqual(entries[eid]["value"], best, eid)
            self.assertEqual(entries[eid]["inputs"], inputs, eid)
            self.assertEqual(entries[eid]["coverage"], cov(n, missing), eid)
        # Latest local time: the placed exposure furthest past noon (stats.py's rule).
        placed = {}
        for f in self.frames:
            on = [p for p in f if p["time"]["correction_source"] in CORRECTED]
            if on:
                placed[f[0]["id"]] = (on[0]["id"], on[0]["time"]["corrected_local"][11:19])
        unplaced = [i for i in fids if i not in placed]
        if placed:
            def past_noon(t):
                h, m, s = (int(x) for x in t.split(":"))
                return ((h - 12) % 24) * 3600 + m * 60 + s
            best = max(past_noon(t) for _, t in placed.values())
            top = sorted((pid, t) for pid, t in placed.values() if past_noon(t) == best)
            latest = entries["latest-local-time"]
            self.assertEqual((latest["value"], latest["inputs"]), (top[0][1], [pid for pid, _ in top]))
            self.assertEqual(latest["coverage"], cov(n, unplaced))
        else:
            self.assertEqual(withheld["latest-local-time"]["coverage"], cov(n, unplaced))
        want = {"coldest-shoot": "no-weather-at-capture", "highest-shoot": "no-verified-position"}
        if no_shutter:
            want["shutter-open"] = "exposure-missing"
        if not placed:
            want["latest-local-time"] = "no-corrected-clock"
        self.assertEqual({k: w["reason"] for k, w in withheld.items()}, want)
        self.assertEqual(set(entries) | set(withheld), {"frames", "shutter-open", "longest-exposure", "highest-iso",
                                                         "latest-local-time", "coldest-shoot", "highest-shoot"})

    def cameras(self):
        return {p["exposure"]["camera"] for p in self.shown if p["exposure"].get("camera")}

    def test_camera_field_and_split_never_written(self):
        text = json.dumps(self.a)
        self.assertTrue(self.cameras())
        self.assertNotIn('"camera"', text)
        self.assertNotIn("D7500", text)
        self.assertEqual(self.a["histograms"]["withheld"], [{"id": "camera-split", "reason": "camera-bodies-unconfirmed"}])
        # No body name anywhere but the lens labels (their leak is test_camera_body_never_written).
        rest = copy.deepcopy(self.a)
        for v in rest["histograms"]["lens"]["values"]:
            del v["lens"]
        rest_text = json.dumps(rest)
        for c in self.cameras():
            self.assertNotIn(c, rest_text)

    # KNOWN PRODUCT BUG, not fixed here (product code is out of this test's scope): the lens
    # histogram writes the EXIF lens string as it is, and an iPhone's lens string embeds the body
    # ("iPhone 16 Pro Max back triple camera 6.765mm f/1.78"), so iPhone 16 Pro Max, iPhone 17 and
    # iPhone 15 reach the analytics against stats.py's rule that the camera name is never written.
    # Remove the decorator when the lens labels no longer carry the body (unittest then reports
    # an unexpected success, which fails the run).
    @unittest.expectedFailure
    def test_camera_body_never_written(self):
        text = json.dumps(self.a)
        for c in self.cameras():
            self.assertNotIn(c, text)

    def test_focal_and_lens_counts(self):
        n = len(self.frames)
        for key, label in (("focal_35mm", "mm"), ("lens", "lens")):
            counts, missing = {}, []
            for f in self.frames:
                v = raw_value(f, key)
                if v is None:
                    missing.append(f[0]["id"])
                    continue
                k = float(v) if key == "focal_35mm" else v
                counts[k] = counts.get(k, 0) + 1
            hist = self.a["histograms"][key]
            self.assertEqual({v[label]: v["frames"] for v in hist["values"]}, counts, key)
            self.assertEqual(hist["coverage"], cov(n, missing), key)

    def test_composition_average_is_the_mean_of_the_photos(self):
        comp = self.a["composition"]
        seg = [p for p in self.shown if isinstance(p.get("composition"), dict)]
        rest = [p["id"] for p in self.shown if not isinstance(p.get("composition"), dict)]
        self.assertTrue(seg)
        self.assertEqual(comp["photos_segmented"], [p["id"] for p in seg])
        self.assertEqual(comp["photos_not_segmented"], rest)
        self.assertEqual(comp["coverage"], cov(len(self.shown), rest))
        for g in stats.COMPOSITION_GROUPS:
            mean = sum(p["composition"][g] for p in seg) / len(seg)
            self.assertAlmostEqual(comp["groups"][g], mean, places=6)
        self.assertAlmostEqual(sum(comp["groups"].values()), 1.0, places=4)
        self.assertEqual(comp["unavailable"], ["snow"])
        # verifier-T16: hallstatt-feb-20250224-001's tree region is forest, read right.
        self.assertEqual(by_id(self.doc)["hallstatt-feb-20250224-001"]["composition"]["check"]["verdict"], "right")
        # The tally is sample-check.json's, for the files of the photos segmented (it is keyed by sha256).
        chk = json.loads(SAMPLE_CHECK.read_text(encoding="utf-8"))
        verdicts = [chk["photos"][p["sha256"]]["verdict"] for p in seg]
        self.assertEqual(comp["check"]["by_verdict"], {v: verdicts.count(v) for v in stats.CHECK_VERDICTS})
        self.assertEqual(comp["check"]["checker"], [chk["checker"]])
        self.assertEqual([m["id"] for m in comp["check"]["misread"]],
                         [p["id"] for p, v in zip(seg, verdicts) if v != "right"])


class PlantedClock(unittest.TestCase):
    def test_planted_manual_photos_are_placed_at_their_corrected_local_time(self):
        doc = plant_manual(plant_uncorrected(real_doc()), {"hallstatt-apr-20250427-001", "abisko-20250322-002"})
        a = stats.compute(doc["photos"])
        inc = {e["id"]: e for e in a["exposure_clock"]["included"]}
        self.assertEqual(set(inc), {"hallstatt-apr-20250427-001", "abisko-20250322-002"})
        self.assertEqual(inc["hallstatt-apr-20250427-001"]["local"], "00:42:33")
        self.assertEqual(inc["hallstatt-apr-20250427-001"]["minute"], round(42 + 33 / 60, 4))
        self.assertEqual(inc["abisko-20250322-002"]["local"], "23:58:00")
        self.assertEqual(sum(len(e["photos"]) for e in a["exposure_clock"]["excluded"]), len(doc["photos"]) - 2)
        self.assertEqual(a["histograms"]["hour_of_day"]["counts"][0], 1)
        self.assertEqual(a["histograms"]["hour_of_day"]["counts"][23], 1)
        self.assertEqual(sum(a["histograms"]["hour_of_day"]["counts"]), 2)
        latest = next(e for e in a["exposure_ledger"]["entries"] if e["id"] == "latest-local-time")
        self.assertEqual((latest["value"], latest["inputs"]), ("00:42:33", ["hallstatt-apr-20250427-001"]))
        self.assertEqual(latest["coverage"]["counted"], 2)
        self.assertEqual(len(latest["coverage"]["missing"]), a["basis"]["frames"] - 2)
        self.assertNotIn("hallstatt-apr-20250427-001", latest["coverage"]["missing"])

    def test_planted_negative_uncorrected_clock_never_reaches_the_clock_or_the_ledger(self):
        # A `none` photo planted with the latest-looking local time stays off the
        # clock and cannot become the latest local time.
        doc = plant_manual(plant_uncorrected(real_doc()), {"abisko-20250322-002"})
        p = by_id(doc)["morocco-20250403-001"]
        p["time"]["corrected_local"] = "2025-04-04T03:59:59+00:00"
        self.assertEqual(p["time"]["correction_source"], "none")
        a = stats.compute(doc["photos"])
        self.assertEqual([e["id"] for e in a["exposure_clock"]["included"]], ["abisko-20250322-002"])
        self.assertIn("morocco-20250403-001", [e["id"] for e in a["exposure_clock"]["excluded"]])
        latest = next(e for e in a["exposure_ledger"]["entries"] if e["id"] == "latest-local-time")
        self.assertEqual(latest["inputs"], ["abisko-20250322-002"])
        self.assertEqual(a["histograms"]["hour_of_day"]["counts"][3], 0)

    def test_planted_every_crop_of_one_frame_is_one_tick(self):
        crops = frame_ids(real_doc(), "wyoming-20250809-001")
        self.assertGreater(len(crops), 1)
        doc = plant_manual(plant_uncorrected(real_doc()), set(crops))
        a = stats.compute(doc["photos"])
        self.assertEqual(a["exposure_clock"]["included"][0]["photos"], crops)
        self.assertEqual(len(a["exposure_clock"]["included"]), 1)

    def test_planted_each_crop_is_placed_by_its_own_source_in_any_order(self):
        # verifier-T16 (non-blocking): the first photo by id used to decide for its partner.
        crops = frame_ids(real_doc(), "wyoming-20250809-001")
        self.assertGreater(len(crops), 1)
        for placed in crops:
            left = [c for c in crops if c != placed]
            doc = plant_manual(plant_uncorrected(real_doc()), {placed})
            a = stats.compute(doc["photos"])
            clock = a["exposure_clock"]
            self.assertEqual([(e["id"], e["frame"], e["photos"]) for e in clock["included"]],
                             [(placed, crops[0], [placed])])
            self.assertIn({"id": left[0], "frame": crops[0], "photos": left,
                           "reason": "correction_source none"}, clock["excluded"])
            self.assertEqual(clock["coverage"]["counted"], 1)
            for c in left:
                self.assertIn(c, clock["coverage"]["missing"])
            self.assertEqual(a["histograms"]["hour_of_day"]["exposures"], 1)

    def test_planted_crops_placed_at_different_times_are_all_left_off(self):
        crops = frame_ids(real_doc(), "wyoming-20250809-001")
        self.assertGreater(len(crops), 1)
        doc = plant_manual(plant_uncorrected(real_doc()), set(crops))
        by_id(doc)[crops[1]]["time"]["corrected_local"] = "2025-08-09T15:00:00-06:00"  # planted
        a = stats.compute(doc["photos"])
        self.assertEqual(a["exposure_clock"]["included"], [])
        self.assertIn({"id": crops[0], "frame": crops[0], "photos": crops,
                       "reason": "crops disagree on corrected time"}, a["exposure_clock"]["excluded"])

    def test_planted_missing_correction_source_is_named_not_printed_as_none(self):
        doc = real_doc()
        p = by_id(doc)["abisko-20250322-001"]
        self.assertEqual(p["time"]["correction_source"], "none")
        n_none = sum(1 for q in doc["photos"] if q["time"].get("correction_source") == "none")
        del p["time"]["correction_source"]  # planted
        a = stats.compute(doc["photos"])
        self.assertEqual(a["exposure_clock"]["excluded_by_reason"],
                         {"correction_source missing": 1, "correction_source none": n_none - 1})
        self.assertNotIn("None", json.dumps(a["exposure_clock"]))

    def test_latest_counts_from_noon(self):
        doc = plant_manual(plant_uncorrected(real_doc()), {"abisko-20250322-002", "wyoming-20250809-001"})
        a = stats.compute(doc["photos"])
        latest = next(e for e in a["exposure_ledger"]["entries"] if e["id"] == "latest-local-time")
        self.assertEqual(latest["value"], "23:58:00")  # later than 13:13 and before midnight


class PlantedBasis(unittest.TestCase):
    def test_planted_reject_leaves_every_view(self):
        pid = "hallstatt-apr-20250427-001"
        doc = plant_uncorrected(real_doc())
        by_id(doc)[pid]["curation"] = "reject"  # planted
        plant_manual(doc, {pid})
        a = stats.compute(doc["photos"])
        self.assertNotIn(pid, a["basis"]["photos"])
        self.assertEqual(a["basis"]["left_out"], 1)
        self.assertEqual(a["exposure_clock"]["included"], [])
        self.assertNotIn(pid, json.dumps(a["exposure_clock"]))
        self.assertNotIn(pid, a["composition"]["photos_segmented"])
        self.assertNotIn(pid, json.dumps(a))
        longest = next(e for e in a["exposure_ledger"]["entries"] if e["id"] == "longest-exposure")
        best, inputs, _ = raw_extreme(raw_frames([p for p in doc["photos"] if p["id"] != pid]), "shutter_s")
        self.assertEqual((longest["value"], longest["inputs"]), (best, inputs))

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
        doc = keep_shutter_photos(real_doc())
        frames = raw_frames(doc["photos"])
        fids = [f[0]["id"] for f in frames]
        real = ledger(stats.compute(doc["photos"]))[0]["shutter-open"]
        # The total is each frame's shutter time, or its stack's total exposure (the real lake stack's).
        want, stacked = 0.0, []
        for f in frames:
            st = next((p["stack"] for p in f if isinstance(p.get("stack"), dict)), None)
            if st is None:
                want += raw_value(f, "shutter_s")
            else:
                want += st["total_exposure_s"] if st.get("total_exposure_s") is not None \
                    else st["per_frame_shutter_s"] * st["frames"]
                stacked.append(f[0]["id"])
        self.assertAlmostEqual(real["value"], want, places=6)
        self.assertEqual(real["stacks_counted"], stacked)
        p = by_id(doc)["hallstatt-apr-20250427-001"]
        self.assertNotIn(p["id"], stacked)
        p["stack"] = {"frames": 118, "method": "mean", "total_exposure_s": 3540.0}  # planted
        a = stats.compute(doc["photos"])
        e = next(e for e in a["exposure_ledger"]["entries"] if e["id"] == "shutter-open")
        self.assertAlmostEqual(e["value"], real["value"] - p["exposure"]["shutter_s"] + 3540.0, places=6)
        self.assertEqual(e["stacks_counted"], ordered(fids, stacked + ["hallstatt-apr-20250427-001"]))

    def test_planted_stack_without_exposure_withholds_the_total(self):
        doc = keep_shutter_photos(real_doc())
        n = len(raw_frames(doc["photos"]))
        self.assertIn("shutter-open", ledger(stats.compute(doc["photos"]))[0])
        by_id(doc)["hallstatt-apr-20250427-001"]["stack"] = {"frames": 118, "method": "mean"}  # planted
        a = stats.compute(doc["photos"])
        self.assertNotIn("shutter-open", [e["id"] for e in a["exposure_ledger"]["entries"]])
        w = next(w for w in a["exposure_ledger"]["withheld"] if w["id"] == "shutter-open")
        self.assertEqual(w["coverage"], {"counted": n - 1, "of": n, "missing": ["hallstatt-apr-20250427-001"]})


class PlantedMissingFields(unittest.TestCase):
    """A frame without an EXIF field is named in the coverage of every number that needs it."""

    def test_gate_a_string_fnumber_through_build_exposure_for(self):
        # GATE-A note on build.py:167: a non-numeric f-number drops aperture, ISO and focal
        # lengths together. hallstatt-feb's real values (content.json's exposure, which
        # exiftool wrote) with the f-number as a string, through the real function.
        pid = "hallstatt-feb-20250224-001"
        doc = real_doc()
        base = stats.compute(copy.deepcopy(doc["photos"]))
        base_entries, _ = ledger(base)
        self.assertNotIn(pid, base_entries["highest-iso"]["coverage"]["missing"])
        p = by_id(doc)[pid]
        x = p["exposure"]
        e = {"exposure_time": x["shutter_s"], "fnumber": "f/7.1", "iso": x["iso"], "focal": x["focal_mm"],
             "focal35": x["focal_35mm"], "model": x["camera"], "lens": x["lens"]}
        p["exposure"] = build.exposure_for(e)  # planted
        self.assertNotIn("iso", p["exposure"])
        a = stats.compute(doc["photos"])
        entries, _ = ledger(a)
        fids = entries["frames"]["inputs"]
        n = len(fids)
        iso = entries["highest-iso"]
        best, inputs, _ = raw_extreme(raw_frames(doc["photos"]), "iso")
        self.assertEqual((iso["value"], iso["inputs"]), (best, inputs))  # the highest of those that carry one, and it says so:
        missing = ordered(fids, base_entries["highest-iso"]["coverage"]["missing"] + [pid])
        self.assertEqual(iso["coverage"], cov(n, missing))
        self.assertEqual(a["histograms"]["focal_35mm"]["coverage"]["missing"],
                         ordered(fids, base["histograms"]["focal_35mm"]["coverage"]["missing"] + [pid]))
        self.assertEqual(entries["longest-exposure"]["coverage"], base_entries["longest-exposure"]["coverage"])  # shutter survived
        self.assertIn(f"stats: gap: highest-iso over {n - len(missing)} of {n}; missing: {', '.join(missing)}",
                      stats.summary(a))

    def test_planted_frame_without_shutter_time(self):
        pid = "abisko-20250322-002"
        doc = real_doc()
        b_entries, b_withheld = ledger(stats.compute(copy.deepcopy(doc["photos"])))
        del by_id(doc)[pid]["exposure"]["shutter_s"]  # planted
        a = stats.compute(doc["photos"])
        entries, withheld = ledger(a)
        fids = entries["frames"]["inputs"]
        self.assertNotIn("shutter-open", entries)
        base_open = b_entries.get("shutter-open") or b_withheld["shutter-open"]
        self.assertEqual(withheld["shutter-open"]["coverage"]["missing"],
                         ordered(fids, base_open["coverage"]["missing"] + [pid]))
        longest = entries["longest-exposure"]
        best, inputs, _ = raw_extreme(raw_frames(doc["photos"]), "shutter_s")
        self.assertEqual((longest["value"], longest["inputs"]), (best, inputs))
        self.assertNotIn(pid, longest["inputs"])
        self.assertEqual(longest["coverage"],
                         cov(len(fids), ordered(fids, b_entries["longest-exposure"]["coverage"]["missing"] + [pid])))

    def test_planted_no_frame_with_iso_withholds_it(self):
        doc = real_doc()
        for p in doc["photos"]:
            p["exposure"].pop("iso", None)  # planted
        a = stats.compute(doc["photos"])
        entries, withheld = ledger(a)
        self.assertNotIn("highest-iso", entries)
        self.assertEqual(withheld["highest-iso"]["coverage"], cov(a["basis"]["frames"], entries["frames"]["inputs"]))

    def test_planted_crop_without_a_field_takes_its_partners_value(self):
        doc = real_doc()
        base = stats.compute(real_doc()["photos"])
        del by_id(doc)["wyoming-20250809-001"]["exposure"]["iso"]  # planted; its partners still carry 250
        a = stats.compute(doc["photos"])
        missing = ledger(a)[0]["highest-iso"]["coverage"]["missing"]
        self.assertNotIn("wyoming-20250809-001", missing)
        self.assertEqual(missing, ledger(base)[0]["highest-iso"]["coverage"]["missing"])
        self.assertEqual(a, base)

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
