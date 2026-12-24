"""Checks for the T11 journey stage (pipeline/journey.py).

The night numbers are computed from the committed trip table
(pipeline/config/trips.json) and checked against a second computation in this
file that reads the JSON directly, not through pipeline.config or the module.

No leg is cleared for the repo, so pipeline/config/legs.json does not exist and
the real run withholds every leg-based number. The leg tests therefore write
constructed legs files into a temporary repo root: real trip ids and dates, a
clearance record that says it is a test file, and legs built to exercise one
rule each. They prove the rules, not any real distance or flight; the names say
"constructed". Timeline tamper tests change one field of an in-memory copy of
the real trip table.
"""

import copy
import dataclasses
import json
import os
import subprocess
import sys
import tempfile
import unittest
from datetime import date
from pathlib import Path

from pipeline import journey, paths
from pipeline.config import load_trips

TRIPS_PATH = paths.DEFAULT_TRIPS
REAL_LEGS = paths.REPO_ROOT / journey.LEGS_RELPATH
RECORD = "clearance-record.md"


def real_trips():
    return load_trips(TRIPS_PATH)


def independent_nights():
    """The night numbers recomputed from the raw JSON, without the module under test."""
    raw = json.loads(TRIPS_PATH.read_text(encoding="utf-8"))["trips"]
    base = next(t for t in raw if t.get("base"))
    b0, b1 = date.fromisoformat(base["start"]), date.fromisoformat(base["end"])
    inside = [t for t in raw if not t.get("base")
              and b0 <= date.fromisoformat(t["start"]) and date.fromisoformat(t["end"]) <= b1]
    stays = sorted((t for t in inside if (date.fromisoformat(t["end"]) - date.fromisoformat(t["start"])).days > 0),
                   key=lambda t: t["start"])
    span = (b1 - b0).days
    away = sum((date.fromisoformat(t["end"]) - date.fromisoformat(t["start"])).days for t in stays)
    trips_out = sum(1 for i, t in enumerate(stays) if i == 0 or stays[i - 1]["end"] != t["start"])
    return {"span": span, "away": away, "base_recorded": base["nights"], "trips": trips_out,
            "stay_ids": [t["id"] for t in stays], "inside_ids": sorted(t["id"] for t in inside)}


def by_id(items):
    return {x["id"]: x for x in items}


class TempRepo:
    """A temporary repo root holding a constructed legs file and a test clearance record."""

    def __init__(self, legs, cleared=None, top=None):
        self._tmp = tempfile.TemporaryDirectory(prefix="t11-journey-")
        self.root = Path(self._tmp.name)
        (self.root / RECORD).write_text("Test clearance record for constructed legs. Not Jack's words.\n", encoding="utf-8")
        body = {"cleared": cleared if cleared is not None else {"by": "test", "record": RECORD}, "legs": legs}
        body.update(top or {})
        self.legs_path = self.root / journey.LEGS_RELPATH
        self.legs_path.parent.mkdir(parents=True)
        self.legs_path.write_text(json.dumps(body), encoding="utf-8")

    def compute(self, trips=None):
        return journey.compute(trips or real_trips(), self.legs_path, self.root)

    def close(self):
        self._tmp.cleanup()


def leg(**over):
    base = {"trip": "brussels", "from": "Vienna", "to": "Brussels", "mode": "flight",
            "date": "2025-01-23", "status": "flown", "distance_km": 915.0, "distance_source": "great-circle"}
    base.update(over)
    return {k: v for k, v in base.items() if v is not None}


class RealTimeline(unittest.TestCase):
    @classmethod
    def setUpClass(cls):
        if REAL_LEGS.exists():
            raise AssertionError(f"{REAL_LEGS} exists; these tests describe the state with no cleared legs and need updating")
        cls.j = journey.compute(real_trips(), REAL_LEGS, paths.REPO_ROOT)
        cls.n = by_id(cls.j["numbers"])
        cls.ind = independent_nights()

    def test_night_numbers_match_an_independent_computation(self):
        self.assertEqual(self.n["semester-nights"]["value"], self.ind["span"])
        self.assertEqual(self.n["nights-away"]["value"], self.ind["away"])
        self.assertEqual(self.n["vienna-nights"]["value"], self.ind["span"] - self.ind["away"])
        self.assertEqual(self.n["vienna-nights"]["value"], self.ind["base_recorded"])
        self.assertEqual(self.n["trips-away"]["value"], self.ind["trips"])
        # The committed dates, for the record: January 14 to May 10, 2025.
        self.assertEqual((self.n["semester-nights"]["value"], self.n["nights-away"]["value"],
                          self.n["vienna-nights"]["value"], self.n["trips-away"]["value"]), (116, 49, 67, 13))

    def test_every_number_has_status_source_and_inputs(self):
        for n in self.j["numbers"]:
            self.assertIn(n["status"], journey.RANK, n["id"])
            self.assertIn(n["source"], ("timeline", "legs"), n["id"])
            self.assertIsInstance(n["estimated"], bool)
            self.assertEqual(n["estimated"], n["status"] == "estimated", n["id"])
            self.assertTrue(n["inputs"]["ids"], n["id"])
        self.assertEqual(self.n["nights-away"]["inputs"]["ids"], self.ind["stay_ids"])
        self.assertEqual({k: self.n[k]["status"] for k in self.n},
                         {"semester-nights": "supported", "nights-away": "supported",
                          "vienna-nights": "derived", "trips-away": "derived"})

    def test_scope_is_the_semester_only(self):
        seg_ids = sorted(g["id"] for g in self.j["segments"])
        self.assertEqual(seg_ids, self.ind["inside_ids"])
        self.assertNotIn("wyoming", seg_ids)
        self.assertIn("mauthausen", seg_ids)  # a reported day trip: in scope, no nights
        self.assertNotIn("mauthausen", self.n["nights-away"]["inputs"]["ids"])
        self.assertEqual(by_id(self.j["segments"])["mauthausen"]["status"], "reported")

    def test_without_cleared_legs_every_leg_number_is_withheld(self):
        self.assertEqual(self.j["legs"], [])
        self.assertFalse(self.j["sources"]["legs"]["present"])
        self.assertEqual({w["id"]: w["reason"] for w in self.j["withheld"]},
                         {"flights-taken": "no-cleared-legs", "flight-km": "no-cleared-legs",
                          "flight-time": "no-cleared-legs", "ground-km": "no-cleared-legs"})
        self.assertFalse(any(n["source"] == "legs" for n in self.j["numbers"]))

    def test_deterministic(self):
        again = journey.compute(real_trips(), REAL_LEGS, paths.REPO_ROOT)
        self.assertEqual(json.dumps(again, sort_keys=True), json.dumps(self.j, sort_keys=True))

    def test_enrich_on_the_committed_content_set(self):
        doc = json.loads(paths.DEFAULT_CONTENT_OUT.read_text(encoding="utf-8"))
        doc.pop("journey", None)
        before = copy.deepcopy(doc)
        errors = journey.enrich(doc, {"trips": real_trips(), "repo_root": paths.REPO_ROOT})
        self.assertEqual(errors, [])
        self.assertEqual(json.dumps(doc["journey"], sort_keys=True), json.dumps(self.j, sort_keys=True))
        self.assertEqual(doc["photos"], before["photos"])
        self.assertEqual(doc["trips"], before["trips"])  # no leg cleared: every trip keeps legs []


class ConstructedLegs(unittest.TestCase):
    def run_legs(self, legs, **kw):
        repo = TempRepo(legs, **kw)
        self.addCleanup(repo.close)
        return repo.compute()

    def test_planted_negative_estimated_distance_marks_the_total_estimated(self):
        j = self.run_legs([leg(), leg(trip="prague", to="Prague", date="2025-01-31", distance_km=250.0,
                                  distance_source="estimated")])
        km = by_id(j["numbers"])["flight-km"]
        self.assertEqual(km["value"], 1165.0)
        self.assertTrue(km["estimated"])
        self.assertEqual(km["status"], "estimated")
        self.assertEqual(km["basis"], {"distance_source": {"estimated": 1, "great-circle": 1}})
        # The count depends on status alone: both legs were flown.
        self.assertFalse(by_id(j["numbers"])["flights-taken"]["estimated"])

    def test_great_circle_only_is_not_estimated_but_says_its_basis(self):
        j = self.run_legs([leg(), leg(trip="prague", to="Prague", date="2025-01-31", distance_km=250.0)])
        km = by_id(j["numbers"])["flight-km"]
        self.assertEqual((km["value"], km["estimated"], km["status"]), (1165.0, False, "supported"))
        self.assertEqual(km["basis"], {"distance_source": {"great-circle": 2}})

    def test_leg_status_estimated_marks_count_and_distance(self):
        j = self.run_legs([leg(status="estimated")])
        n = by_id(j["numbers"])
        self.assertTrue(n["flights-taken"]["estimated"])
        self.assertTrue(n["flight-km"]["estimated"])

    def test_booked_unused_never_enters_a_travel_total(self):
        j = self.run_legs([leg(), leg(date="2025-01-22", status="booked-unused", distance_km=5000.0)])
        n = by_id(j["numbers"])
        self.assertEqual(n["flights-taken"]["value"], 1)
        self.assertEqual(n["flight-km"]["value"], 915.0)
        self.assertEqual(n["flights-booked-unused"]["value"], 1)
        self.assertNotIn("brussels-20250122-1", n["flight-km"]["inputs"]["ids"])

    def test_estimated_duration_marks_flight_time_only(self):
        j = self.run_legs([leg(duration_min=100, duration_source="estimated")])
        n = by_id(j["numbers"])
        self.assertEqual((n["flight-time"]["value"], n["flight-time"]["estimated"]), (100, True))
        self.assertFalse(n["flight-km"]["estimated"])

    def test_a_total_with_a_missing_field_is_withheld_not_shown_short(self):
        j = self.run_legs([leg(), leg(trip="prague", to="Prague", date="2025-01-31", distance_km=None, distance_source=None)])
        n = by_id(j["numbers"])
        self.assertNotIn("flight-km", n)
        self.assertEqual(n["flights-taken"]["value"], 2)
        w = by_id(j["withheld"])["flight-km"]
        self.assertEqual((w["reason"], w["legs"]), ("missing-distance-km", ["prague-20250131-1"]))

    def test_ground_legs_are_their_own_total(self):
        j = self.run_legs([leg(trip="budapest", to="Budapest", mode="rail", date="2025-02-21", distance_km=215.0,
                               distance_source="route")])
        n = by_id(j["numbers"])
        self.assertEqual((n["ground-km"]["value"], n["ground-km"]["basis"]["modes"]), (215.0, ["rail"]))
        self.assertEqual(by_id(j["withheld"])["flights-taken"]["reason"], "none-recorded")

    def test_legs_outside_the_semester_do_not_count_but_attach_to_their_trip(self):
        repo = TempRepo([leg(), leg(trip="wyoming", to="Jackson", date="2025-08-08", distance_km=8000.0)])
        self.addCleanup(repo.close)
        n = by_id(repo.compute()["numbers"])
        self.assertEqual(n["flight-km"]["value"], 915.0)
        doc = {"trips": [{"id": "wyoming", "legs": []}, {"id": "brussels-not-in-doc", "legs": []}]}
        self.assertEqual(journey.enrich(doc, {"trips": real_trips(), "repo_root": repo.root}), [])
        self.assertEqual([l["to"] for l in doc["trips"][0]["legs"]], ["Jackson"])
        self.assertNotIn("trip", doc["trips"][0]["legs"][0])

    def test_departure_the_day_before_the_first_night_is_accepted(self):
        j = self.run_legs([leg(date="2025-01-22")])
        self.assertEqual(by_id(j["numbers"])["flights-taken"]["value"], 1)

    def assertRefused(self, legs, *fragments, **kw):
        with self.assertRaises(journey.JourneyError) as cm:
            self.run_legs(legs, **kw)
        msg = "\n".join(cm.exception.problems)
        for f in fragments:
            self.assertIn(f, msg)
        return msg

    def test_private_keys_are_refused_and_their_values_not_echoed(self):
        msg = self.assertRefused([leg(booking_ref="QX7PLM", price_eur=129, flight_number="OS351")],
                                 "keys not allowed", "booking_ref", "price_eur", "flight_number")
        for value in ("QX7PLM", "129", "OS351"):
            self.assertNotIn(value, msg)

    def test_digits_in_places_are_refused(self):
        self.assertRefused([leg(to="Brussels OS351")], "'to' contains a digit")

    def test_dates_outside_the_trip_are_refused(self):
        self.assertRefused([leg(date="2025-01-20")], "outside trip brussels")
        self.assertRefused([leg(date="2025-02-30")], "not a calendar date")

    def test_unknown_trip_and_bad_enums_are_refused(self):
        self.assertRefused([leg(trip="atlantis")], "unknown trip")
        self.assertRefused([leg(mode="rocket")], "mode must be one of")
        self.assertRefused([leg(status="booked")], "status must be one of")
        self.assertRefused([leg(distance_source="guess")], "distance_source must be one of")

    def test_a_value_without_its_source_is_refused(self):
        self.assertRefused([leg(distance_source=None)], "distance_km and distance_source come together")
        self.assertRefused([leg(duration_min=90)], "duration_min and duration_source come together")
        self.assertRefused([leg(duration_min=90.5, duration_source="record")], "duration_min must be a positive integer")
        self.assertRefused([leg(distance_km=-3.0)], "distance_km must be a positive number")

    def test_clearance_is_required(self):
        self.assertRefused([leg()], "'cleared' must name", cleared={})
        self.assertRefused([leg()], "does not exist", cleared={"by": "test", "record": "no-such-file.md"})
        self.assertRefused([leg()], "research/", cleared={"by": "test", "record": "research/travel-timeline.csv"})
        self.assertRefused([leg()], "inside the repo", cleared={"by": "test", "record": "../outside.md"})
        self.assertRefused([leg()], "keys not allowed at the top level", top={"notes": "x"})

    def test_enrich_reports_errors_and_writes_nothing(self):
        repo = TempRepo([leg(booking_ref="X")])
        self.addCleanup(repo.close)
        doc = {"trips": [{"id": "brussels", "legs": []}]}
        errors = journey.enrich(doc, {"trips": real_trips(), "repo_root": repo.root})
        self.assertTrue(errors)
        self.assertNotIn("journey", doc)


class TimelineTampering(unittest.TestCase):
    """One field changed in an in-memory copy of the real trip table."""

    def tampered(self, tid, **changes):
        trips = dict(real_trips())
        trips[tid] = dataclasses.replace(trips[tid], **changes)
        return trips

    def assertRefused(self, trips, fragment):
        with self.assertRaises(journey.JourneyError) as cm:
            journey.compute(trips, REAL_LEGS, paths.REPO_ROOT)
        self.assertIn(fragment, "\n".join(cm.exception.problems))

    def test_nights_that_disagree_with_dates(self):
        self.assertRefused(self.tampered("paris", nights=3), "trip paris: nights is 3")

    def test_an_unknown_timeline_status_is_not_counted_as_travel(self):
        self.assertRefused(self.tampered("paris", timeline_status="Booked"), "decide whether it is travel taken")

    def test_stays_that_share_a_night(self):
        self.assertRefused(self.tampered("prague", start="2025-01-25", nights=8), "share a night")

    def test_recorded_vienna_nights_that_do_not_add_up(self):
        self.assertRefused(self.tampered("vienna", nights=66), "recorded nights 66")

    def test_a_segment_straddling_the_semester(self):
        self.assertRefused(self.tampered("athens-meteora", end="2025-05-12", nights=10), "straddles")


class Cli(unittest.TestCase):
    def run_cli(self, *args):
        env = dict(os.environ, PYTHONPATH=str(paths.REPO_ROOT))
        return subprocess.run([sys.executable, "-m", "pipeline.journey", *args], cwd=paths.REPO_ROOT,
                              capture_output=True, text=True, env=env)

    def test_real_run_prints_the_journey(self):
        p = self.run_cli()
        self.assertEqual(p.returncode, 0, p.stderr)
        j = json.loads(p.stdout)
        self.assertEqual(by_id(j["numbers"])["semester-nights"]["value"], independent_nights()["span"])
        self.assertIn("withheld: flights-taken (no-cleared-legs)", p.stderr)

    def test_planted_estimated_leg_through_the_cli(self):
        repo = TempRepo([leg(distance_source="estimated")])
        self.addCleanup(repo.close)
        p = self.run_cli("--repo-root", str(repo.root), "--legs", str(repo.legs_path))
        self.assertEqual(p.returncode, 0, p.stderr)
        km = by_id(json.loads(p.stdout)["numbers"])["flight-km"]
        self.assertEqual((km["value"], km["estimated"], km["status"]), (915.0, True, "estimated"))

    def test_bad_legs_file_fails_with_the_reason(self):
        repo = TempRepo([leg(price=10)])
        self.addCleanup(repo.close)
        p = self.run_cli("--repo-root", str(repo.root), "--legs", str(repo.legs_path))
        self.assertEqual(p.returncode, 1)
        self.assertIn("keys not allowed", p.stderr)
        self.assertEqual(p.stdout, "")


if __name__ == "__main__":
    unittest.main()
