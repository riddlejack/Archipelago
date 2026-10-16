"""Checks for the iPhone-anchor clock correction in pipeline/time.py.

Kinds of test, labelled as such:

* Unit tests build timestamps in code to pin the rule's edges (bursts count
  once, one outing is not enough, a rival hypothesis blocks acceptance, the
  sign of the applied offset). They prove the logic, not any real offset.
* Manual-offset tests check the loader of pipeline/config/clock-offsets.json
  against the shipped file and against broken copies written to a temp dir,
  and apply entries to constructed assets.
* GPS-clock tests (G4) feed constructed EXIF records, shaped as
  exif.normalise() returns them, to time_for: gps-exif needs a GPS date and
  time that parse and agree, and a geotagged camera frame without one reaches
  the anchor search. One real D7500 file, copied to a temp dir and geotagged
  there with exiftool, runs the same check through the real EXIF reader.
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
import subprocess
import tempfile
import unittest
from datetime import datetime, timedelta, timezone
from pathlib import Path
from types import SimpleNamespace

from pipeline import exif as pexif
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


class LenientGpsClock(unittest.TestCase):
    """G5: T1's lenient GPS reading (_gps_utc, used only by iphone_utc's reference check)
    never raises. A GPS time too large for a date is unparseable (None), as any GPS time
    that does not parse already was, so the reference check treats it as no GPS time.
    exiftool reads `GPSTimeStamp#=99999999 0 0`, written into a real file, back as
    99999999:00:00 (GpsTimeTooLargeThroughTheCli in test_geo.py); before G5 that raised
    OverflowError and stopped the whole run."""

    PHONE = {"make": "Apple", "model": "iPhone 16", "dto": "2025:02:25 17:50:36", "offset": "+01:00",
             "gps_datestamp": "2025:02:25", "gps_timestamp": "16:50:36"}
    UTC = datetime(2025, 2, 25, 16, 50, 36, tzinfo=timezone.utc)

    def test_values_too_large_for_a_date_are_unparseable_not_a_crash(self):
        for ds, ts in [("2025:02:25", "99999999:00:00"), ("2025:02:25", "-99999999:00:00"),
                       ("2025:02:25", "0:99999999999:0"), ("2025:02:25", "0:0:1e300"),
                       ("2025:02:25", "inf:0:0"), ("2025:02:25", "16:50:inf"), ("2025:02:25", "1e400:0:0"),
                       ("99999999999999999999:02:25", "16:50:36"), ("2025:99999999999999999999:25", "16:50:36")]:
            exif = dict(self.PHONE, gps_datestamp=ds, gps_timestamp=ts)
            self.assertIsNone(pt._gps_utc(exif), (ds, ts))
            # No GPS time that parses: the phone's own clock stays a reference, as T1's rule has it.
            self.assertEqual(pt.iphone_utc(exif), self.UTC, (ds, ts))
            # G4's strict reading calls the same value unparseable.
            self.assertEqual(pt.gps_clock(exif), ("unparseable", None), (ds, ts))

    def test_values_that_parsed_before_still_parse_the_same(self):
        # The lenient reading is otherwise unchanged: these are T1's results (G4's verifier probed
        # the last three), and a GPS time that parses and disagrees still rejects the reference.
        day = datetime(2025, 2, 25, tzinfo=timezone.utc)
        for ts, want in [("16:50:36", day + timedelta(hours=16, minutes=50, seconds=36)),
                         ("16 50 36", day + timedelta(hours=16, minutes=50, seconds=36)),
                         ("16:52:00.5", day + timedelta(hours=16, minutes=52, seconds=0.5)),
                         ("15:110:36", day + timedelta(hours=16, minutes=50, seconds=36)),
                         ("99:99:99", datetime(2025, 3, 1, 4, 40, 39, tzinfo=timezone.utc)),
                         ("nan:nan:nan", None), ("16:50", None), ("", None)]:
            self.assertEqual(pt._gps_utc(dict(self.PHONE, gps_timestamp=ts)), want, ts)
        self.assertEqual(pt.iphone_utc(dict(self.PHONE, gps_timestamp="15:110:36")), self.UTC)
        self.assertIsNone(pt.iphone_utc(dict(self.PHONE, gps_timestamp="99:99:99")))  # parses, days apart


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

    def test_shipped_file_loads_and_every_entry_is_jacks(self):
        # The file shipped empty (T1); Jack's confirmations since (hallstatt-apr, 0f19eb31; australia, f1ad2dbe)
        # are its only entries. Each must load, and each must say who confirmed it, when, and how.
        self.assertEqual(pt.DEFAULT_CLOCK_OFFSETS, paths.PIPELINE_DIR / "config" / "clock-offsets.json")
        shipped = json.loads(pt.DEFAULT_CLOCK_OFFSETS.read_text())["offsets"]
        loaded = pt.load_clock_offsets(pt.DEFAULT_CLOCK_OFFSETS, TRIPS)
        self.assertEqual([(m.trip, m.model, m.offset_applied_s) for m in loaded],
                         [(e["trip"], e["model"], e["offset_applied_s"]) for e in shipped])
        for e in shipped:
            self.assertEqual(e["confirmed_by"], "Jack", e["trip"])
            self.assertRegex(e["confirmed_on"], r"^\d{4}-\d{2}-\d{2}$", e["trip"])
            self.assertTrue(e["basis"].strip(), e["trip"])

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


NIKON = {"make": "NIKON CORPORATION", "model": "NIKON D7500"}
IPHONE = {"make": "Apple", "model": "iPhone 16 Pro Max"}
WHERE = {"gps_lat": 47.5622, "gps_lon": 13.6493}


class GpsClock(unittest.TestCase):
    """G4: correction_source gps-exif needs a GPS date and time that parse and agree.

    The camera wrote 2025:02:25 17:50:36 with +01:00, so its clock claims
    16:50:36 UTC. Every record carries coordinates unless a test says otherwise.
    """

    CAM = dict(NIKON, dto="2025:02:25 17:50:36", offset="+01:00", **WHERE)
    CAM_UTC = datetime(2025, 2, 25, 16, 50, 36, tzinfo=timezone.utc)

    def outcome(self, base=None, **fields):
        exif = dict(self.CAM if base is None else base, **fields)
        t = pt.time_for(exif, TRIPS["hallstatt-feb"])
        return t, pt.needs_anchor(SimpleNamespace(time=t, exif=exif))

    def assert_none_to_anchor_search(self, t, anchor, status):
        self.assertEqual(t["correction_source"], "none")
        self.assertEqual(t["gps_clock"], status)
        self.assertNotIn("gps_clock_delta_s", t)
        self.assertEqual((t["camera_clock"], t["basis"], t["offset_applied_s"]), ("ok", "camera-offset", 0))
        self.assertTrue(anchor)

    def test_planted_negative_coordinates_and_offset_but_no_gps_time(self):
        t, anchor = self.outcome()
        self.assert_none_to_anchor_search(t, anchor, "absent")

    def test_planted_negative_garbage_gps_time(self):
        for ts in ("garbage", "16:50", "16:50:36:00", "25:00:00", "16:60:00", "16:50:60", "-1:50:36",
                   "nan:nan:nan", "inf:0:0", "16h50m36s", "\uff11\uff16:50:36"):  # the last in full-width digits
            with self.subTest(gps_timestamp=ts):
                t, anchor = self.outcome(gps_datestamp="2025:02:25", gps_timestamp=ts)
                self.assert_none_to_anchor_search(t, anchor, "unparseable")

    def test_garbage_that_a_lenient_reading_would_call_agreeing(self):
        # 15 h + 110 min + 36 s adds up to 16:50:36, the camera's own claim. Read
        # leniently it agrees to the second; it is not a GPS time, so it proves nothing.
        self.assertEqual(datetime(2025, 2, 25, tzinfo=timezone.utc) + timedelta(hours=15, minutes=110, seconds=36),
                         self.CAM_UTC)
        t, anchor = self.outcome(gps_datestamp="2025:02:25", gps_timestamp="15:110:36")
        self.assert_none_to_anchor_search(t, anchor, "unparseable")

    def test_garbage_gps_date(self):
        for ds in ("garbage", "2025:02:31", "0000:00:00", "2025-02-25", "25:02:25"):
            with self.subTest(gps_datestamp=ds):
                t, anchor = self.outcome(gps_datestamp=ds, gps_timestamp="16:50:36")
                self.assert_none_to_anchor_search(t, anchor, "unparseable")

    def test_half_a_gps_clock_is_not_a_gps_clock(self):
        t, anchor = self.outcome(gps_datestamp="2025:02:25")
        self.assert_none_to_anchor_search(t, anchor, "date-only")
        t, anchor = self.outcome(gps_timestamp="16:50:36")
        self.assert_none_to_anchor_search(t, anchor, "time-only")
        t, anchor = self.outcome(gps_datestamp="  ", gps_timestamp="")
        self.assert_none_to_anchor_search(t, anchor, "absent")

    def test_an_agreeing_gps_time_stays_gps_exif(self):
        for ts, delta in (("16:51:06", -30), ("16:50:36", 0), ("16:50:35.50", 0), ("16:40:36", 600), ("17:00:36", -600)):
            with self.subTest(gps_timestamp=ts):
                t, anchor = self.outcome(gps_datestamp="2025:02:25", gps_timestamp=ts)
                self.assertEqual(t["correction_source"], "gps-exif")
                self.assertEqual((t["gps_clock"], t["gps_clock_delta_s"]), ("ok", delta))
                self.assertEqual(t["corrected_utc"], "2025-02-25T16:50:36Z")  # the camera's time; nothing is shifted
                self.assertEqual(t["offset_applied_s"], 0)
                self.assertFalse(anchor)

    def test_a_disagreeing_gps_time_is_none(self):
        # Just past GPS_CLOCK_TOLERANCE_S either way, and an hour out.
        for ts, delta in (("16:40:35", 601), ("17:00:37", -601), ("17:50:36", -3600)):
            with self.subTest(gps_timestamp=ts):
                t, anchor = self.outcome(gps_datestamp="2025:02:25", gps_timestamp=ts)
                self.assertEqual(t["correction_source"], "none")
                self.assertEqual((t["gps_clock"], t["gps_clock_delta_s"]), ("ok", delta))
                self.assertTrue(anchor)

    def test_the_gps_check_still_needs_coordinates_and_an_offset_tag(self):
        agreeing = {"gps_datestamp": "2025:02:25", "gps_timestamp": "16:50:36"}
        no_offset = {k: v for k, v in self.CAM.items() if k != "offset"}
        t, _ = self.outcome(base=no_offset, **agreeing)
        self.assertEqual((t["correction_source"], t["basis"]), ("none", "trip-zone"))
        self.assertNotIn("gps_clock", t)
        no_coords = {k: v for k, v in self.CAM.items() if k not in WHERE}
        t, anchor = self.outcome(base=no_coords, **agreeing)
        self.assertEqual(t["correction_source"], "none")
        self.assertNotIn("gps_clock", t)
        self.assertTrue(anchor)

    def test_gps_clock_parses_strictly(self):
        self.assertEqual(pt.gps_clock({}), ("absent", None))
        self.assertEqual(pt.gps_clock({"gps_datestamp": "2025:02:25", "gps_timestamp": "16:50:36.25"}),
                         ("ok", self.CAM_UTC + timedelta(milliseconds=250)))
        self.assertEqual(pt.gps_clock({"gps_datestamp": "2025:02:25", "gps_timestamp": "0:0:0"}),
                         ("ok", datetime(2025, 2, 25, tzinfo=timezone.utc)))
        self.assertEqual(pt.gps_clock({"gps_datestamp": "2025:02:25", "gps_timestamp": "23:59:59.99"})[0], "ok")

    def test_an_iphone_without_a_gps_time_stays_none_but_is_still_a_reference(self):
        # The gate verifier's note: nothing corrects an iPhone photo (needs_anchor
        # excludes phones), so this photo's own time stays `none`. T1's anchor rule
        # is unchanged by G4: it still takes the phone's offset-tagged clock as a
        # reference, and rejects a reference only on a GPS time that disagrees.
        phone = dict(IPHONE, dto="2025:02:25 17:50:36", offset="+01:00", **WHERE)
        t, anchor = self.outcome(base=phone)
        self.assertEqual((t["correction_source"], t["gps_clock"]), ("none", "absent"))
        self.assertFalse(anchor)
        self.assertEqual(pt.iphone_utc(phone), self.CAM_UTC)
        t, _ = self.outcome(base=phone, gps_datestamp="2025:02:25", gps_timestamp="16:50:40")
        self.assertEqual(t["correction_source"], "gps-exif")

    def anchored_trip(self, gps_for):
        """Three iPhone outings and three frames of one D7500 body whose clock is D slow.

        Every frame carries coordinates; gps_for(camera UTC) gives its GPS date and time fields.
        """
        refs = [at(0), at(4 * 3600), at(25 * 3600)]
        scans, assets = [], []
        for k, r in enumerate(refs):
            scans.append(geo.ScanRecord(rel=f"phone{k}.heic", serial=None, exif=dict(
                IPHONE, offset="+01:00", dto=(r + timedelta(hours=1)).strftime("%Y:%m:%d %H:%M:%S"))))
        for k, r in enumerate(refs):
            cam_utc = r + timedelta(seconds=D)
            exif = dict(NIKON, offset="+01:00", serial="A", **WHERE, **gps_for(cam_utc),
                        dto=(cam_utc + timedelta(hours=1)).strftime("%Y:%m:%d %H:%M:%S"))
            rel = f"nikon-{k}.jpg"
            scans.append(geo.ScanRecord(rel=rel, serial="A", exif=exif))
            assets.append(SimpleNamespace(trip="hallstatt-feb", sel=SimpleNamespace(archive_path=rel), exif=exif,
                                          errors=[], time=pt.time_for(exif, TRIPS["hallstatt-feb"])))
        return assets, {"hallstatt-feb": scans}

    def run_anchor_search(self, assets, scans):
        with tempfile.TemporaryDirectory(prefix="g4-offsets-") as d:
            empty = Path(d) / "offsets.json"
            empty.write_text('{"offsets": []}', encoding="utf-8")
            lines = []
            pt.apply_anchor_offsets(assets, TRIPS, scans, log=lines.append, offsets_path=empty)
        return lines

    def test_a_geotagged_frame_without_a_gps_time_reaches_the_anchor_search(self):
        assets, scans = self.anchored_trip(lambda utc: {})
        self.assertEqual([a.time["correction_source"] for a in assets], ["none"] * 3)
        lines = self.run_anchor_search(assets, scans)
        self.assertTrue(any(line.startswith("time anchors hallstatt-feb / NIKON D7500: ") and "offset derived" in line
                            for line in lines), lines)
        for a in assets:
            self.assertEqual((a.time["correction_source"], a.time["anchor_status"]), ("iphone-anchor", "derived"))
            self.assertEqual(a.time["offset_applied_s"], -D)
            self.assertEqual(a.time["gps_clock"], "absent")
            self.assertEqual(a.errors, [])
        self.assertEqual(assets[0].time["corrected_utc"], "2025-02-24T09:00:00Z")

    def test_a_frame_whose_gps_time_agrees_skips_the_anchor_search(self):
        def agreeing(utc):
            return {"gps_datestamp": utc.strftime("%Y:%m:%d"), "gps_timestamp": utc.strftime("%H:%M:%S")}
        assets, scans = self.anchored_trip(agreeing)
        lines = self.run_anchor_search(assets, scans)
        self.assertFalse(any(line.startswith("time anchors") for line in lines), lines)
        for a in assets:
            self.assertEqual((a.time["correction_source"], a.time["gps_clock_delta_s"]), ("gps-exif", 0))
            self.assertNotIn("anchor_status", a.time)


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


REAL_NIKON = ("By Location/2025 Abroad/Austria - Hallstatt - February/2025-02-24/"
              "DSC_8712__B0E170F9-E136-43F7-B233-CB0F899B61A4.jpg")


def hms(dt):
    """HH:MM:SS.ss, the sub-seconds kept to hundredths as the D7500 writes SubSecTimeOriginal."""
    return f"{dt:%H:%M:%S}.{dt.microsecond // 10000:02d}"


@unittest.skipUnless(HAVE_ARCHIVE and (ARCHIVE / REAL_NIKON).is_file(),
                     "private archive, exiftool or the Hallstatt February D7500 file not available on this machine")
class GeotaggedRealFrame(unittest.TestCase):
    """G4 through the real EXIF reader: a real D7500 file, copied to a temp dir and
    geotagged there with exiftool (the archive is only read), read back with
    exif.read_batch and exif.normalise as build.py reads a selected photo."""

    def setUp(self):
        self.tmp = Path(tempfile.mkdtemp(prefix="g4-real-"))
        self.file = self.tmp / "frame.jpg"
        shutil.copy2(ARCHIVE / REAL_NIKON, self.file)

    def tearDown(self):
        shutil.rmtree(self.tmp, ignore_errors=True)

    def write(self, *tags):
        proc = subprocess.run(["exiftool", "-overwrite_original", "-P", *tags, str(self.file)],
                              capture_output=True, text=True)
        self.assertEqual(proc.returncode, 0, proc.stdout + proc.stderr)

    def read(self):
        [rec] = pexif.read_batch([self.file]).values()
        exif = pexif.normalise(rec)
        t = pt.time_for(exif, TRIPS["hallstatt-feb"])
        return exif, t, pt.needs_anchor(SimpleNamespace(time=t, exif=exif))

    def test_geotagged_without_then_with_a_gps_time(self):
        exif, t, _ = self.read()
        self.assertEqual((exif["make"], exif["model"], exif["offset"]), ("NIKON CORPORATION", "NIKON D7500", "+01:00"))
        self.assertIsNone(exif["gps_lat"])
        self.assertEqual(t["correction_source"], "none")
        cam_utc, basis = pt.camera_utc(exif, "Europe/Vienna")
        self.assertEqual(basis, "camera-offset")

        # Coordinates written after the fact, no GPS time: the planted negative.
        self.write("-GPSLatitude=47.5622", "-GPSLatitudeRef=N", "-GPSLongitude=13.6493", "-GPSLongitudeRef=E")
        exif, t, anchor = self.read()
        self.assertAlmostEqual(exif["gps_lat"], 47.5622, places=4)
        self.assertIsNone(exif["gps_timestamp"])
        self.assertEqual((t["correction_source"], t["gps_clock"]), ("none", "absent"))
        self.assertNotIn("gps_clock_delta_s", t)
        self.assertTrue(anchor)

        # A GPS time 30 s after the camera's claim (sub-seconds included): the two clocks agree.
        g = cam_utc + timedelta(seconds=30)
        self.write(f"-GPSDateStamp={g:%Y:%m:%d}", f"-GPSTimeStamp={hms(g)}")
        exif, t, anchor = self.read()
        self.assertEqual((t["correction_source"], t["gps_clock"], t["gps_clock_delta_s"]), ("gps-exif", "ok", -30))
        self.assertFalse(anchor)

        # The same GPS time an hour later: they disagree.
        g += timedelta(hours=1)
        self.write(f"-GPSTimeStamp={hms(g)}")
        exif, t, anchor = self.read()
        self.assertEqual((t["correction_source"], t["gps_clock_delta_s"]), ("none", -3630))
        self.assertTrue(anchor)


if __name__ == "__main__":
    unittest.main()
