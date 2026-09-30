"""Checks for the iPhone-anchor clock correction in pipeline/time.py.

Two kinds of test, labelled as such:

* Unit tests build timestamps in code to pin the rule's edges (bursts count
  once, one outing is not enough, a rival hypothesis blocks acceptance, the
  sign of the applied offset). They prove the logic, not any real offset.
* Manual-offset tests check the loader of pipeline/config/clock-offsets.json
  against the shipped file and against broken copies written to a temp dir,
  and apply entries to constructed assets.
* Real-data tests read the private archive's actual capture times (read-only,
  through the same folder scan the pipeline uses). The null test shifts each
  trip's real iPhone times by whole days, which breaks every true pairing while
  keeping the daily rhythm, and requires that the rule never derives an offset
  from that. The recovery test hides a known shift inside a real trip's own
  iPhone timing and requires the rule to find it. Both skip, visibly, when the
  archive or exiftool is absent.
"""

import json
import shutil
import tempfile
import unittest
from datetime import datetime, timedelta, timezone
from pathlib import Path
from types import SimpleNamespace

from pipeline import geo, paths
from pipeline import time as pt
from pipeline.config import load_trips

T0 = datetime(2025, 2, 24, 9, 0, 0, tzinfo=timezone.utc)
D = -3600 + 83  # a camera clock 58 min 37 s slow: camera minus iPhone


def at(seconds):
    return T0 + timedelta(seconds=seconds)


class Rule(unittest.TestCase):
    def test_three_outings_derive_the_planted_offset(self):
        refs = [at(0), at(4 * 3600), at(25 * 3600)]
        frames = [at(0 + D + 20), at(4 * 3600 + D - 45), at(25 * 3600 + D + 5)]
        frames += [at(8 * 3600), at(30 * 3600)]  # frames nowhere near any iPhone photo
        r = pt.derive_offset(frames, refs)
        self.assertEqual(r.status, "derived", r.describe())
        self.assertEqual(r.anchor_count, 3)
        self.assertEqual(len(r.pairs), 3)
        self.assertEqual(r.sessions, 3)
        self.assertEqual(r.offset_s, D + 5)  # median of D+20, D-45, D+5
        self.assertIn("offset derived from 3 anchor(s) in 3 session(s)", r.describe())
        self.assertIn(f"({D + 5:+d} s)", r.describe())

    def test_two_anchors_are_not_enough(self):
        refs = [at(0), at(4 * 3600)]
        frames = [at(D), at(4 * 3600 + D)]
        r = pt.derive_offset(frames, refs)
        self.assertEqual(r.status, "insufficient")
        self.assertIsNone(r.offset_s)
        self.assertIn(">= 3 anchors", r.reason)

    def test_one_outing_is_one_session(self):
        refs = [at(0), at(600), at(1200)]
        frames = [at(D), at(600 + D), at(1200 + D)]
        r = pt.derive_offset(frames, refs)
        self.assertEqual(r.status, "insufficient")
        self.assertEqual(r.best_anchors, 3)
        self.assertEqual(r.best_sessions, 1)
        self.assertIn(">= 2 sessions", r.reason)

    def test_a_burst_is_one_anchor(self):
        refs = [at(0), at(4 * 3600)]
        burst = [at(D + k * 3) for k in range(7)]  # seven frames in 18 seconds
        frames = burst + [at(4 * 3600 + D)]
        r = pt.derive_offset(frames, refs)
        self.assertEqual(r.camera_shots, 2)
        self.assertEqual(r.best_anchors, 2)
        self.assertEqual(r.status, "insufficient")

    def test_an_equal_rival_blocks_acceptance(self):
        # iPhone photos every 3 hours and camera frames every 3 hours: every multiple
        # of 3 h lines them all up, so no single offset is supported over the others.
        refs = [at(k * 3 * 3600) for k in range(8)]
        frames = [at(k * 3 * 3600 + D) for k in range(8)]
        r = pt.derive_offset(frames, refs)
        self.assertEqual(r.status, "insufficient", r.describe())
        self.assertGreaterEqual(r.best_anchors, 3)
        self.assertGreaterEqual(r.best_sessions, 2)
        self.assertIn("2x the rival", r.reason)

    def test_rival_is_measured_from_the_centre_of_the_best_range(self):
        # Three anchors in three outings, plus two more camera frames 9 minutes
        # before the first two iPhone photos (true time): the true peak's own
        # shoulder, on the side away from zero. The grid's best h sits at the
        # plateau edge nearest zero; measured from there the shoulder was a
        # 2-anchor rival and blocked a genuine 3-anchor set (T1.verify.md).
        refs = [at(0), at(4 * 3600), at(25 * 3600)]
        frames = [at(D), at(4 * 3600 + D), at(25 * 3600 + D), at(D - 540), at(4 * 3600 + D - 540)]
        r = pt.derive_offset(frames, refs)
        self.assertEqual(r.status, "derived", r.describe())
        self.assertEqual((r.anchor_count, r.sessions, r.offset_s), (3, 3, D))
        lo, hi = r.best_range_s
        self.assertLessEqual(lo, D)
        self.assertGreaterEqual(hi, D)
        self.assertLessEqual(abs((lo + hi) / 2 - D), pt.SEARCH_STEP_S)
        self.assertTrue(r.rival_hypothesis_s is None or abs(r.rival_hypothesis_s - (lo + hi) / 2) > 2 * pt.ANCHOR_WINDOW_S)
        self.assertLess(r.rival_anchors, 2)
        # The shoulder is real: more than two windows from the edge nearest zero
        # (hi, since D < 0) but within two windows of the centre, two anchors coincide.
        cam = pt._shots(sorted({f.timestamp() for f in frames}), pt.BURST_GAP_S)
        ref = pt._shots(sorted({x.timestamp() for x in refs}), pt.BURST_GAP_S)
        h = hi - 2 * pt.ANCHOR_WINDOW_S - pt.SEARCH_STEP_S
        self.assertLessEqual(abs(h - (lo + hi) / 2), 2 * pt.ANCHOR_WINDOW_S)
        n, sessions = pt._score(pt._coincide(cam, ref, h, pt.ANCHOR_WINDOW_S),
                                pt._sessions(cam, pt.SESSION_GAP_S), pt._sessions(ref, pt.SESSION_GAP_S))
        self.assertEqual((n, sessions), (2, 2))

    def test_a_separate_peak_is_still_a_rival(self):
        # The same three anchors, plus two frames that line up with the first two
        # iPhone photos at a second offset 2 h away: a distinct 2-anchor peak,
        # far outside the best range, so it must still count as the rival.
        refs = [at(0), at(4 * 3600), at(25 * 3600)]
        frames = [at(D), at(4 * 3600 + D), at(25 * 3600 + D), at(D + 7200), at(4 * 3600 + D + 7200)]
        r = pt.derive_offset(frames, refs)
        self.assertEqual(r.status, "insufficient", r.describe())
        self.assertEqual(r.rival_anchors, 2)
        self.assertIn("2x the rival", r.reason)

    def test_no_references_or_frames(self):
        self.assertEqual(pt.derive_offset([at(0)], []).status, "no-iphone-photos")
        self.assertEqual(pt.derive_offset([], [at(0)]).status, "no-camera-frames")

    def test_apply_offset_sign_and_provenance(self):
        refs = [at(0), at(4 * 3600), at(25 * 3600)]
        frames = [at(D), at(4 * 3600 + D), at(25 * 3600 + D)]
        r = pt.derive_offset(frames, refs)
        # Camera wrote 09:00:00 minus 58m37s in Vienna winter time (+01:00).
        cam = (at(D) + timedelta(hours=1)).strftime("%Y:%m:%d %H:%M:%S")
        exif = {"dto": cam, "offset": "+01:00"}
        base = pt.time_for(exif, SimpleNamespace(tz="Europe/Vienna", start="2025-02-24"))
        t = pt.apply_offset(base, exif, "Europe/Vienna", r)
        self.assertEqual(t["correction_source"], "iphone-anchor")
        self.assertEqual(t["offset_applied_s"], -D)
        self.assertEqual(t["corrected_utc"], "2025-02-24T09:00:00Z")
        self.assertEqual(t["corrected_local"], "2025-02-24T10:00:00+01:00")
        self.assertEqual(t["camera_local"], cam)  # the camera's own value is kept
        self.assertEqual((t["anchor_count"], t["anchor_sessions"], t["anchor_median_delta_s"]), (3, 3, D))

    def test_not_derived_leaves_time_untouched(self):
        r = pt.derive_offset([at(D)], [at(0)])
        exif = {"dto": "2025:02:24 09:00:00", "offset": "+01:00"}
        base = pt.time_for(exif, SimpleNamespace(tz="Europe/Vienna", start="2025-02-24"))
        t = pt.apply_offset(base, exif, "Europe/Vienna", r)
        self.assertEqual({k: v for k, v in t.items() if k != "anchor_status"}, base)
        self.assertEqual(t["anchor_status"], "insufficient")
        self.assertEqual(t["correction_source"], "none")


class IphoneClock(unittest.TestCase):
    def test_needs_an_offset(self):
        self.assertIsNone(pt.iphone_utc({"dto": "2025:02:25 17:50:36"}))
        u = pt.iphone_utc({"dto": "2025:02:25 17:50:36", "offset": "+01:00"})
        self.assertEqual(u, datetime(2025, 2, 25, 16, 50, 36, tzinfo=timezone.utc))

    def test_gps_clock_must_agree(self):
        good = {"dto": "2025:02:25 17:50:36", "offset": "+01:00", "gps_datestamp": "2025:02:25", "gps_timestamp": "16:52:00"}
        bad = dict(good, gps_timestamp="17:50:36")  # an hour apart: the offset tag or the fix is wrong
        self.assertIsNotNone(pt.iphone_utc(good))
        self.assertIsNone(pt.iphone_utc(bad))

    def test_iphones_are_never_anchored_frames(self):
        time = {"camera_clock": "ok", "correction_source": "none"}
        nikon = SimpleNamespace(time=time, exif={"make": "NIKON CORPORATION", "model": "NIKON D7500"})
        phone = SimpleNamespace(time=time, exif={"make": "Apple", "model": "iPhone 16 Pro Max"})
        self.assertTrue(pt.needs_anchor(nikon))
        self.assertFalse(pt.needs_anchor(phone))  # it would match its own timestamp at h = 0
        self.assertFalse(pt.needs_anchor(SimpleNamespace(time=dict(time, camera_clock="unparseable"), exif=nikon.exif)))

    def test_only_iphones_are_references(self):
        self.assertTrue(pt.is_iphone({"make": "Apple", "model": "iPhone 16 Pro Max"}))
        self.assertFalse(pt.is_iphone({"make": "NIKON CORPORATION", "model": "NIKON D7500"}))
        self.assertFalse(pt.is_iphone({"make": "FUJIFILM", "model": "X100V"}))


TRIPS = load_trips(paths.DEFAULT_TRIPS)
ENTRY = {"trip": "hallstatt-feb", "model": "NIKON D7500", "offset_applied_s": -1800,
         "basis": "unit test entry", "confirmed_by": "Jack", "confirmed_on": "2026-09-29"}


class ManualOffsets(unittest.TestCase):
    """pipeline/config/clock-offsets.json: the shipped file, the checks, and how an entry applies."""

    def setUp(self):
        self.tmp = Path(tempfile.mkdtemp(prefix="t1b-manual-"))

    def tearDown(self):
        shutil.rmtree(self.tmp, ignore_errors=True)

    def write(self, doc, name="offsets.json"):
        p = self.tmp / name
        p.write_text(doc if isinstance(doc, str) else json.dumps(doc), encoding="utf-8")
        return p

    def test_shipped_file_has_no_entries(self):
        self.assertEqual(pt.DEFAULT_CLOCK_OFFSETS, paths.PIPELINE_DIR / "config" / "clock-offsets.json")
        self.assertEqual(json.loads(pt.DEFAULT_CLOCK_OFFSETS.read_text())["offsets"], [])
        self.assertEqual(pt.load_clock_offsets(pt.DEFAULT_CLOCK_OFFSETS, TRIPS), [])

    def test_a_valid_entry_loads(self):
        [m] = pt.load_clock_offsets(self.write({"offsets": [dict(ENTRY, make="Nikon Corporation")]}), TRIPS)
        self.assertEqual((m.trip, m.model, m.make, m.offset_applied_s), ("hallstatt-feb", "NIKON D7500", "NIKON CORPORATION", -1800))
        self.assertTrue(m.matches("hallstatt-feb", ("NIKON CORPORATION", "NIKON D7500", "serial")))
        self.assertFalse(m.matches("hallstatt-apr", ("NIKON CORPORATION", "NIKON D7500", "serial")))
        self.assertFalse(m.matches("hallstatt-feb", ("NIKON CORPORATION", "NIKON D7100", "serial")))

    def test_bad_files_and_entries_are_refused(self):
        bad = {
            "unknown trip": {"offsets": [dict(ENTRY, trip="hallstatt-march")]},
            "iPhone model": {"offsets": [dict(ENTRY, model="iPhone 16 Pro Max")]},
            "Apple make": {"offsets": [dict(ENTRY, make="Apple")]},
            "duplicate": {"offsets": [ENTRY, dict(ENTRY, offset_applied_s=60)]},
            "unknown field": {"offsets": [dict(ENTRY, offset_s=60)]},
            "missing field": {"offsets": [{k: v for k, v in ENTRY.items() if k != "basis"}]},
            "not Jack": {"offsets": [dict(ENTRY, confirmed_by="pipeline")]},
            "boolean offset": {"offsets": [dict(ENTRY, offset_applied_s=True)]},
            "fractional offset": {"offsets": [dict(ENTRY, offset_applied_s=60.5)]},
            "offset beyond any zone": {"offsets": [dict(ENTRY, offset_applied_s=15 * 3600)]},
            "empty basis": {"offsets": [dict(ENTRY, basis="  ")]},
            "bad date": {"offsets": [dict(ENTRY, confirmed_on="29/09/2026")]},
            "stray top-level key": {"offsets": [], "offset": []},
            "offsets not a list": {"offsets": {}},
            "not JSON": "{offsets: []}",
            "empty bytes": "",
        }
        for label, doc in bad.items():
            with self.subTest(label):
                with self.assertRaises(pt.ClockOffsetsError):
                    pt.load_clock_offsets(self.write(doc), TRIPS)
        with self.assertRaises(pt.ClockOffsetsError):
            pt.load_clock_offsets(self.tmp / "absent.json", TRIPS)

    def test_apply_manual_sign_matches_the_readme_example(self):
        # The file's readme: shown 18:10:00, truly 17:40:00 local -> -1800.
        exif = {"dto": "2025:02:24 18:10:00", "offset": "+01:00"}
        base = pt.time_for(exif, SimpleNamespace(tz="Europe/Vienna", start="2025-02-24"))
        self.assertEqual(base["corrected_local"], "2025-02-24T18:10:00+01:00")
        [m] = pt.load_clock_offsets(self.write({"offsets": [ENTRY]}), TRIPS)
        t = pt.apply_manual(base, exif, "Europe/Vienna", m)
        self.assertEqual(t["corrected_local"], "2025-02-24T17:40:00+01:00")
        self.assertEqual(t["corrected_utc"], "2025-02-24T16:40:00Z")
        self.assertEqual((t["offset_applied_s"], t["correction_source"]), (-1800, "manual"))
        self.assertEqual(t["camera_local"], "2025:02:24 18:10:00")
        self.assertEqual((t["manual_basis"], t["manual_confirmed_by"], t["manual_confirmed_on"]),
                         ("unit test entry", "Jack", "2026-09-29"))

    # Constructed assets and folder records: three anchors for one D7500 body.
    def trip_assets(self, serials=("A",)):
        refs = [at(0), at(4 * 3600), at(25 * 3600)]
        scans, assets = [], []
        for k, r in enumerate(refs):
            scans.append(geo.ScanRecord(rel=f"phone{k}.heic", serial=None, exif={
                "make": "Apple", "model": "iPhone 16 Pro Max", "offset": "+01:00",
                "dto": (r + timedelta(hours=1)).strftime("%Y:%m:%d %H:%M:%S")}))
        for serial in serials:
            for k, r in enumerate(refs):
                exif = {"make": "NIKON CORPORATION", "model": "NIKON D7500", "offset": "+01:00", "serial": serial,
                        "dto": (r + timedelta(seconds=D, hours=1)).strftime("%Y:%m:%d %H:%M:%S")}
                rel = f"nikon-{serial}-{k}.jpg"
                scans.append(geo.ScanRecord(rel=rel, serial=serial, exif=exif))
                assets.append(SimpleNamespace(trip="hallstatt-feb", sel=SimpleNamespace(archive_path=rel), exif=exif,
                                              errors=[], time=pt.time_for(exif, TRIPS["hallstatt-feb"])))
        return assets, {"hallstatt-feb": scans}

    def test_an_empty_file_changes_nothing(self):
        # The pure anchor result, computed without the manual step ...
        assets, scans = self.trip_assets()
        frames = [pt.camera_utc(a.exif, "Europe/Vienna")[0] for a in assets]
        refs = [pt.iphone_utc(r.exif) for r in scans["hallstatt-feb"] if pt.is_iphone(r.exif)]
        res = pt.derive_offset(frames, refs)
        self.assertEqual(res.status, "derived")
        expected = [pt.apply_offset(a.time, a.exif, "Europe/Vienna", res) for a in assets]
        # ... equals what apply_anchor_offsets writes with an empty manual file.
        lines = []
        pt.apply_anchor_offsets(assets, TRIPS, scans, log=lines.append, offsets_path=self.write({"offsets": []}))
        self.assertEqual([a.time for a in assets], expected)
        self.assertEqual([a.errors for a in assets], [[], [], []])
        self.assertFalse(any(line.startswith("time manual") for line in lines), lines)
        self.assertIn("clock offsets: 0 manual entries in", lines[0])

    def test_an_entry_replaces_the_anchor_result_and_both_are_printed(self):
        assets, scans = self.trip_assets()
        lines = []
        pt.apply_anchor_offsets(assets, TRIPS, scans, log=lines.append,
                                offsets_path=self.write({"offsets": [dict(ENTRY, offset_applied_s=-D)]}))
        for a in assets:
            self.assertEqual((a.time["correction_source"], a.time["offset_applied_s"]), ("manual", -D))
            self.assertEqual(a.time["anchor_status"], "derived")  # the rule's own result stays on record
            self.assertEqual(a.errors, [])
        self.assertEqual(assets[0].time["corrected_utc"], "2025-02-24T09:00:00Z")
        self.assertTrue(any(line.startswith("time anchors hallstatt-feb / NIKON D7500: ") for line in lines))
        self.assertTrue(any(line.startswith(f"time manual hallstatt-feb / NIKON D7500: offset_applied_s {-D:+d} s")
                            for line in lines), lines)

    def test_an_entry_matching_two_bodies_fails(self):
        assets, scans = self.trip_assets(serials=("A", "B"))
        pt.apply_anchor_offsets(assets, TRIPS, scans, log=lambda *_: None,
                                offsets_path=self.write({"offsets": [ENTRY]}))
        for a in assets:
            self.assertNotEqual(a.time["correction_source"], "manual")
            self.assertTrue(any("matches 2 camera bodies" in e for e in a.errors), a.errors)

    def test_a_broken_file_fails_every_asset(self):
        assets, scans = self.trip_assets()
        pt.apply_anchor_offsets(assets, TRIPS, scans, log=lambda *_: None,
                                offsets_path=self.write({"offsets": [dict(ENTRY, confirmed_by="agent")]}))
        for a in assets:
            self.assertTrue(any("confirmed_by must be 'Jack'" in e for e in a.errors), a.errors)


ARCHIVE = paths.DEFAULT_ARCHIVE
HAVE_ARCHIVE = ARCHIVE.is_dir() and shutil.which("exiftool") is not None
REAL_TRIPS = ("hallstatt-feb", "hallstatt-apr", "abisko", "morocco", "mallorca", "athens-meteora", "wyoming",
              "brussels", "vienna")
D7500 = ("NIKON CORPORATION", "NIKON D7500")


def real_times(tid):
    """(camera UTCs of the trip's D7500 frames, UTCs of its iPhone photos), from the archive."""
    trip = load_trips(paths.DEFAULT_TRIPS)[tid]
    recs = geo.scan_trip(ARCHIVE, trip.archive_folders)
    frames = [u for u in (pt.camera_utc(r.exif, trip.tz)[0] for r in recs
                          if pt.body_key(r.exif.get("make"), r.exif.get("model"), r.serial)[:2] == D7500) if u]
    refs = [u for u in (pt.iphone_utc(r.exif) for r in recs if pt.is_iphone(r.exif)) if u]
    return frames, refs


@unittest.skipUnless(HAVE_ARCHIVE, "private archive or exiftool not available on this machine")
class RealArchive(unittest.TestCase):
    @classmethod
    def setUpClass(cls):
        cls.times = {tid: real_times(tid) for tid in REAL_TRIPS}

    def test_day_shifted_null_never_derives(self):
        tried = 0
        for tid, (frames, refs) in self.times.items():
            if not frames or not refs:
                continue
            for days in (-3, -2, -1, 1, 2, 3):
                shifted = [r + timedelta(days=days) for r in refs]
                r = pt.derive_offset(frames, shifted)
                tried += 1
                self.assertNotEqual(r.status, "derived", f"{tid} shifted {days} d: {r.describe()}")
        self.assertGreaterEqual(tried, 48)

    def test_hidden_shift_in_real_timing_is_recovered(self):
        # Camera "frames" at every second real iPhone shot of the Vienna folder, on a
        # clock 58 min 37 s slow: the real bursts, gaps and outings, with a known answer.
        _, refs = self.times["vienna"]
        refs = sorted(refs)
        shots, last = [], None
        for r in refs:
            if last is None or (r - last).total_seconds() > pt.BURST_GAP_S:
                shots.append(r)
            last = r
        frames = [s + timedelta(seconds=D) for s in shots[::2]]
        r = pt.derive_offset(frames, refs)
        self.assertEqual(r.status, "derived", r.describe())
        self.assertLessEqual(abs(r.offset_s - D), 5, r.describe())
        self.assertGreaterEqual(r.anchor_count, 20)


if __name__ == "__main__":
    unittest.main()
