"""Journey numbers with provenance (T11).

An enrich stage (build.py runs it after assembly, before validation) that writes
doc["journey"]: the semester's numbers, each carrying the records it was computed
from, how it was computed, the evidence status of those records, and whether any
of them is an estimate. Also a CLI that prints the journey object without running
the pipeline:

    python -m pipeline.journey [--trips PATH] [--legs PATH] [--repo-root PATH]

Two committed, public-safe inputs:

- Nights: the trip segments in pipeline/config/trips.json (the public columns of
  the synthesized travel timeline: dates, nights, timeline status). The segment
  marked base (Vienna) sets the scope; a segment is in scope when it starts and
  ends inside the base's dates.
- Legs: pipeline/config/legs.json, holding only legs Jack has cleared for the
  repo. The file does not exist yet. Until it does, every leg-based number is
  withheld with reason "no-cleared-legs"; nothing is estimated in its place.

legs.json:

    {"cleared": {"by": "Jack", "record": "<repo path of the record of his clearance>"},
     "legs": [{"trip": "<trip id>", "from": "Vienna", "to": "Brussels",
               "mode": "flight", "date": "YYYY-MM-DD", "status": "flown",
               "distance_km": 915.0, "distance_source": "great-circle",
               "duration_min": 95, "duration_source": "record"}]}

Only those keys are accepted (plus "_about" at the top). Any other key (a booking
reference, a price, a flight number) fails the run, and so does a digit in "from"
or "to". mode, status and both sources use the schema's enums. "date" is the
departure date, on the trip's dates or the day before its first night.

Rules:
- Booked and taken stay apart. Legs with status "flown" or "estimated" are travel
  taken; a "booked-unused" leg never enters a travel total and is counted on its
  own.
- A leg-based number is estimated when any leg it uses has status "estimated", or
  an "estimated" source for the field it sums. Great-circle and route distances are
  not estimates, but the number records which kind it sums ("basis").
- A total is withheld, not shown short, when any leg it would sum lacks the field.
- Timeline status: "Supported" and "Reported" count as supported and reported
  travel; the base row's "Supported; duration Derived" marks its recorded nights as
  derived. Any other value fails the run instead of being counted as travel taken.
- Checks that fail the run: a segment whose nights differ from its dates, two stays
  that share a night, a segment that straddles the scope's ends, and the base's
  recorded nights disagreeing with the scope's nights minus the nights away.

Every number describes recorded travel. A trip missing from the timeline is
missing from every number here.
"""

import argparse
import json
import re
import sys
from collections import Counter
from datetime import date, timedelta
from pathlib import Path

from . import paths
from .config import ConfigError, load_trips

LEGS_RELPATH = Path("pipeline") / "config" / "legs.json"

MODES = ("flight", "rail", "bus", "car", "ferry", "walk")
LEG_STATUS = ("flown", "booked-unused", "estimated")
TAKEN = ("flown", "estimated")
DISTANCE_SOURCES = ("great-circle", "route", "estimated")
DURATION_SOURCES = ("record", "estimated")
LEG_KEYS = ("trip", "from", "to", "mode", "date", "status",
            "distance_km", "distance_source", "duration_min", "duration_source")
LEG_REQUIRED = ("trip", "from", "to", "mode", "date", "status")
TOP_KEYS = ("_about", "cleared", "legs")

# timeline_status -> (status of the travel, status of the segment's night count)
TIMELINE_STATUS = {
    "Supported": ("supported", "supported"),
    "Reported": ("reported", "reported"),
    "Supported; duration Derived": ("supported", "derived"),
}
RANK = {"supported": 0, "reported": 1, "derived": 2, "estimated": 3}
ISO_DATE = re.compile(r"^\d{4}-\d{2}-\d{2}$")
DIGIT = re.compile(r"\d")

# Leg-based numbers, in display order: id -> (unit, mode filter, statuses, op, field)
LEG_NUMBERS = (
    ("flights-taken", "flights", "flight", TAKEN, "count", None),
    ("flight-km", "km", "flight", TAKEN, "sum", "distance_km"),
    ("flight-time", "min", "flight", TAKEN, "sum", "duration_min"),
    ("ground-km", "km", "ground", TAKEN, "sum", "distance_km"),
    ("flights-booked-unused", "flights", "flight", ("booked-unused",), "count", None),
)


class JourneyError(Exception):
    def __init__(self, problems):
        super().__init__("; ".join(problems))
        self.problems = list(problems)


def _day(s):
    return date.fromisoformat(s)


def _days(a, b):
    return (_day(b) - _day(a)).days


def _weakest(*statuses):
    return max(statuses, key=lambda s: RANK[s])


def _is_number(x):
    return isinstance(x, (int, float)) and not isinstance(x, bool) and x == x and x not in (float("inf"), float("-inf"))


# --- nights: the timeline ------------------------------------------------------------------


def timeline(trips: dict):
    """Scope and in-scope segments from the trip table. Raises JourneyError listing every problem."""
    problems = []
    for t in sorted(trips.values(), key=lambda t: t.sequence):
        if t.timeline_status not in TIMELINE_STATUS:
            problems.append(f"trip {t.id}: timeline_status {t.timeline_status!r} is not one of "
                            f"{sorted(TIMELINE_STATUS)}; decide whether it is travel taken before it is counted")
        for k in ("start", "end"):
            v = getattr(t, k)
            if not ISO_DATE.match(v or ""):
                problems.append(f"trip {t.id}: {k} {v!r} is not YYYY-MM-DD")
    bases = [t for t in trips.values() if t.base]
    if len(bases) != 1:
        problems.append(f"timeline: expected exactly one base segment, found {len(bases)}")
    if problems:
        raise JourneyError(problems)
    for t in sorted(trips.values(), key=lambda t: t.sequence):
        if _day(t.end) < _day(t.start):
            problems.append(f"trip {t.id}: ends {t.end} before it starts {t.start}")
        elif not t.base and t.nights != _days(t.start, t.end):
            problems.append(f"trip {t.id}: nights is {t.nights} but {t.start} to {t.end} is {_days(t.start, t.end)} nights")
    if problems:
        raise JourneyError(problems)

    base = bases[0]
    travel, nights_status = TIMELINE_STATUS[base.timeline_status]
    scope = {
        "base": base.id,
        "name": base.name,
        "start": base.start,
        "end": base.end,
        "status": travel,
        "recorded_nights": base.nights,
        "recorded_nights_status": nights_status,
    }
    segments = []
    for t in sorted(trips.values(), key=lambda t: (t.start, t.sequence)):
        if t.base:
            continue
        s, e, bs, be = _day(t.start), _day(t.end), _day(base.start), _day(base.end)
        if bs <= s and e <= be:
            travel, nights_status = TIMELINE_STATUS[t.timeline_status]
            segments.append({"id": t.id, "sequence": t.sequence, "start": t.start, "end": t.end,
                             "nights": t.nights, "status": travel, "nights_status": nights_status})
        elif s < be and e > bs:
            problems.append(f"trip {t.id}: {t.start} to {t.end} straddles the base's dates {base.start} to {base.end}")
    stays = [g for g in segments if g["nights"] > 0]
    for a, b in zip(stays, stays[1:]):
        if _day(b["start"]) < _day(a["end"]):
            problems.append(f"trips {a['id']} and {b['id']} share a night ({b['start']} is before {a['end']})")
    if problems:
        raise JourneyError(problems)
    return scope, segments


def night_numbers(scope: dict, segments: list):
    stays = [g for g in segments if g["nights"] > 0]
    span = _days(scope["start"], scope["end"])
    away = sum(g["nights"] for g in stays)
    stays_status = _weakest(*(g["nights_status"] for g in stays)) if stays else "supported"
    vienna = span - away
    if vienna != scope["recorded_nights"]:
        raise JourneyError([f"base {scope['base']}: recorded nights {scope['recorded_nights']} but "
                            f"{span} nights in scope minus {away} away is {vienna}"])
    chains = 0
    prev_end = None
    for g in stays:
        if g["start"] != prev_end:
            chains += 1
        prev_end = g["end"]
    ids = [g["id"] for g in stays]
    return [
        {"id": "semester-nights", "value": span, "unit": "nights", "op": "span",
         "inputs": {"kind": "scope", "ids": [scope["base"]]},
         "status": scope["status"], "estimated": False, "source": "timeline"},
        {"id": "nights-away", "value": away, "unit": "nights", "op": "sum", "field": "nights",
         "inputs": {"kind": "segments", "ids": ids},
         "status": stays_status, "estimated": False, "source": "timeline"},
        {"id": "vienna-nights", "value": vienna, "unit": "nights", "op": "span-minus-sum", "field": "nights",
         "inputs": {"kind": "segments", "ids": ids},
         "status": _weakest("derived", scope["status"], stays_status), "estimated": False, "source": "timeline"},
        {"id": "trips-away", "value": chains, "unit": "trips", "op": "chains",
         "inputs": {"kind": "segments", "ids": ids},
         "status": _weakest("derived", stays_status), "estimated": False, "source": "timeline"},
    ]


# --- legs ----------------------------------------------------------------------------------


def load_legs(path: Path, trips: dict, repo_root: Path):
    """The cleared legs, or None when the file does not exist. Raises JourneyError listing every problem."""
    path = Path(path)
    if not path.is_file():
        return None
    try:
        data = json.loads(path.read_text(encoding="utf-8"))
    except json.JSONDecodeError as e:
        raise JourneyError([f"{path}: not JSON ({e.msg} at line {e.lineno})"])
    if not isinstance(data, dict):
        raise JourneyError([f"{path}: top level must be an object"])
    problems = []
    extra = sorted(set(data) - set(TOP_KEYS))
    if extra:
        problems.append(f"{path}: keys not allowed at the top level: {extra}")
    cleared = data.get("cleared")
    if not (isinstance(cleared, dict) and isinstance(cleared.get("by"), str) and cleared["by"].strip()
            and isinstance(cleared.get("record"), str) and cleared["record"].strip()):
        problems.append(f"{path}: 'cleared' must name who cleared these legs ('by') and the repo file recording it ('record')")
    else:
        rec = Path(cleared["record"])
        root = Path(repo_root).resolve()
        full = (root / rec).resolve()
        if rec.is_absolute() or root not in full.parents:
            problems.append(f"{path}: cleared.record must be a path inside the repo, relative to its root")
        elif "research" in rec.parts:
            problems.append(f"{path}: cleared.record may not point into a research/ folder")
        elif not full.is_file():
            problems.append(f"{path}: cleared.record {cleared['record']} does not exist")
    raw_legs = data.get("legs")
    if not isinstance(raw_legs, list):
        problems.append(f"{path}: 'legs' must be a list")
        raw_legs = []
    legs = []
    for i, leg in enumerate(raw_legs):
        at = f"{path.name} leg {i}"
        if not isinstance(leg, dict):
            problems.append(f"{at}: not an object")
            continue
        extra = sorted(set(leg) - set(LEG_KEYS))
        if extra:
            # Name the keys only: their values may be exactly what must not be printed.
            problems.append(f"{at}: keys not allowed (public-safe fields only): {extra}")
        missing = [k for k in LEG_REQUIRED if k not in leg]
        if missing:
            problems.append(f"{at}: missing {missing}")
            continue
        trip = trips.get(leg["trip"]) if isinstance(leg["trip"], str) else None
        if trip is None:
            problems.append(f"{at}: unknown trip")
        for k in ("from", "to"):
            v = leg[k]
            if not (isinstance(v, str) and v.strip()):
                problems.append(f"{at}: '{k}' must be a place name")
            elif DIGIT.search(v):
                problems.append(f"{at}: '{k}' contains a digit; places only, no flight or booking numbers")
        if leg["mode"] not in MODES:
            problems.append(f"{at}: mode must be one of {list(MODES)}")
        if leg["status"] not in LEG_STATUS:
            problems.append(f"{at}: status must be one of {list(LEG_STATUS)}")
        d = leg["date"]
        if not (isinstance(d, str) and ISO_DATE.match(d)):
            problems.append(f"{at}: date must be YYYY-MM-DD")
        elif trip is not None:
            try:
                dd = _day(d)
            except ValueError:
                problems.append(f"{at}: date is not a calendar date")
            else:
                if not (_day(trip.start) - timedelta(days=1) <= dd <= _day(trip.end)):
                    problems.append(f"{at}: date {d} is outside trip {trip.id} ({trip.start} to {trip.end}, "
                                    "or the day before for an overnight departure)")
        for field, src_key, sources, integer in (
            ("distance_km", "distance_source", DISTANCE_SOURCES, False),
            ("duration_min", "duration_source", DURATION_SOURCES, True),
        ):
            has_v, has_s = field in leg, src_key in leg
            if has_v != has_s:
                problems.append(f"{at}: {field} and {src_key} come together or not at all")
            if has_v:
                v = leg[field]
                if not _is_number(v) or v <= 0 or (integer and not isinstance(v, int)):
                    problems.append(f"{at}: {field} must be a positive {'integer' if integer else 'number'}")
            if has_s and leg[src_key] not in sources:
                problems.append(f"{at}: {src_key} must be one of {list(sources)}")
        legs.append(dict(leg))
    if problems:
        raise JourneyError(problems)
    return _with_ids(legs, trips)


def _with_ids(legs, trips):
    order = sorted(range(len(legs)), key=lambda i: (legs[i]["date"], trips[legs[i]["trip"]].sequence, i))
    seen = Counter()
    out = []
    for i in order:
        leg = legs[i]
        key = f"{leg['trip']}-{leg['date'].replace('-', '')}"
        seen[key] += 1
        out.append({"id": f"{key}-{seen[key]}", **{k: leg[k] for k in LEG_KEYS if k in leg}})
    return out


def _leg_estimated(leg, field):
    if leg["status"] == "estimated":
        return True
    if field == "distance_km":
        return leg.get("distance_source") == "estimated"
    if field == "duration_min":
        return leg.get("duration_source") == "estimated"
    return False


def leg_numbers(legs, scope_trips):
    """Numbers and withheld entries from the cleared legs (None when the file is absent)."""
    numbers, withheld = [], []
    if legs is None:
        for nid, *_ in LEG_NUMBERS:
            if nid != "flights-booked-unused":
                withheld.append({"id": nid, "reason": "no-cleared-legs"})
        return numbers, withheld
    scoped = [l for l in legs if l["trip"] in scope_trips]
    for nid, unit, mode, statuses, op, field in LEG_NUMBERS:
        use = [l for l in scoped if l["status"] in statuses
               and (l["mode"] == "flight" if mode == "flight" else l["mode"] != "flight")]
        if not use:
            if nid != "flights-booked-unused":
                withheld.append({"id": nid, "reason": "none-recorded"})
            continue
        n = {"id": nid, "unit": unit, "op": op, "inputs": {"kind": "legs", "ids": [l["id"] for l in use]}, "source": "legs"}
        if op == "sum":
            lacking = [l["id"] for l in use if field not in l]
            if lacking:
                withheld.append({"id": nid, "reason": f"missing-{field.replace('_', '-')}", "legs": lacking})
                continue
            total = sum(l[field] for l in use)
            n["field"] = field
            n["value"] = int(total) if field == "duration_min" else round(float(total), 1)
            src_key = "distance_source" if field == "distance_km" else "duration_source"
            n["basis"] = {src_key: dict(sorted(Counter(l[src_key] for l in use).items()))}
            if nid == "ground-km":
                n["basis"]["modes"] = sorted({l["mode"] for l in use}, key=MODES.index)
        else:
            n["value"] = len(use)
        est = nid != "flights-booked-unused" and any(_leg_estimated(l, field) for l in use)
        n["estimated"] = est
        n["status"] = "estimated" if est else "supported"
        numbers.append(n)
    return numbers, withheld


# --- the stage -----------------------------------------------------------------------------


def compute(trips: dict, legs_path: Path, repo_root: Path) -> dict:
    """The journey object. Raises JourneyError listing every problem."""
    scope, segments = timeline(trips)
    numbers = night_numbers(scope, segments)
    legs = load_legs(legs_path, trips, repo_root)
    scope_trips = {scope["base"], *(g["id"] for g in segments)}
    lnums, withheld = leg_numbers(legs, scope_trips)
    try:
        legs_file = str(Path(legs_path).resolve().relative_to(Path(repo_root).resolve()))
    except ValueError:
        legs_file = str(legs_path)
    return {
        "scope": scope,
        "segments": [{k: g[k] for k in ("id", "start", "end", "nights", "status", "nights_status")} for g in segments],
        "legs": legs or [],
        "numbers": numbers + lnums,
        "withheld": withheld,
        "sources": {
            "timeline": {"file": "pipeline/config/trips.json"},
            "legs": {"file": legs_file, "present": legs is not None},
        },
    }


def summary(journey: dict) -> str:
    parts = [f"{n['id']} {n['value']} {n['unit']} ({n['status']})" for n in journey["numbers"]]
    line = "journey: " + "; ".join(parts)
    if journey["withheld"]:
        line += "; withheld: " + ", ".join(f"{w['id']} ({w['reason']})" for w in journey["withheld"])
    return line


def enrich(doc: dict, ctx: dict) -> list:
    """Enrich stage: writes doc["journey"] and attaches cleared legs to the trips in doc["trips"]."""
    repo_root = Path(ctx.get("repo_root") or paths.REPO_ROOT)
    try:
        journey = compute(ctx["trips"], repo_root / LEGS_RELPATH, repo_root)
    except JourneyError as e:
        return e.problems
    by_trip = {}
    for leg in journey["legs"]:
        by_trip.setdefault(leg["trip"], []).append({k: v for k, v in leg.items() if k != "trip"})
    for t in doc.get("trips", []):
        t["legs"] = by_trip.get(t["id"], [])
    doc["journey"] = journey
    print(summary(journey))
    return []


def main(argv=None) -> int:
    ap = argparse.ArgumentParser(prog="python -m pipeline.journey", description=__doc__.splitlines()[0])
    ap.add_argument("--trips", default=str(paths.DEFAULT_TRIPS))
    ap.add_argument("--repo-root", default=str(paths.REPO_ROOT),
                    help="root that legs.json's cleared.record is relative to (default: this repo)")
    ap.add_argument("--legs", default=None, help="legs file (default: <repo-root>/pipeline/config/legs.json)")
    a = ap.parse_args(argv)
    repo_root = Path(a.repo_root)
    try:
        trips = load_trips(Path(a.trips))
        journey = compute(trips, Path(a.legs) if a.legs else repo_root / LEGS_RELPATH, repo_root)
    except ConfigError as e:
        print(f"error: {e}", file=sys.stderr)
        return 2
    except JourneyError as e:
        for p in e.problems:
            print(f"error: {p}", file=sys.stderr)
        return 1
    print(summary(journey), file=sys.stderr)
    print(json.dumps(journey, indent=2, ensure_ascii=False))
    return 0


if __name__ == "__main__":
    raise SystemExit(main())
