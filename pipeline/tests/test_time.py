"""Checks for the iPhone-anchor clock correction in pipeline/time.py.

Two kinds of test, labelled as such:

* Unit tests build timestamps in code to pin the rule's edges (bursts count
  once, one outing is not enough, a rival hypothesis blocks acceptance, the
  sign of the applied offset). They prove the logic, not any real offset.
* Real-data tests read the private archive's actual capture times (read-only,
  through the same folder scan the pipeline uses). The null test shifts each
  trip's real iPhone times by whole days, which breaks every true pairing while
  keeping the daily rhythm, and requires that the rule never derives an offset
  from that. The recovery test hides a known shift inside a real trip's own
  iPhone timing and requires the rule to find it. Both skip, visibly, when the
  archive or exiftool is absent.
"""

import shutil
import unittest
from datetime import datetime, timedelta, timezone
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
