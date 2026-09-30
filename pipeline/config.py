"""Load and check the two repo-side inputs: the trip table and the photo selection."""

import csv
import json
import re
from dataclasses import dataclass, field
from pathlib import Path
from zoneinfo import ZoneInfo

ID_RE = re.compile(r"^[a-z0-9-]+$")


class ConfigError(Exception):
    pass


@dataclass(frozen=True)
class Trip:
    id: str
    sequence: int
    name: str
    start: str
    end: str
    nights: int
    tz: str
    archive_folders: tuple
    base: bool = False
    segment_type: str = ""
    timeline_status: str = ""


@dataclass(frozen=True)
class SelectionRow:
    archive_path: str
    trip: str
    place: str
    title: str
    line: int = field(default=0, compare=False)


def load_trips(path: Path) -> dict:
    data = json.loads(Path(path).read_text(encoding="utf-8"))
    trips = {}
    for raw in data["trips"]:
        tid = raw["id"]
        if not ID_RE.match(tid):
            raise ConfigError(f"{path}: trip id {tid!r} is not a lowercase slug")
        if tid in trips:
            raise ConfigError(f"{path}: duplicate trip id {tid!r}")
        ZoneInfo(raw["tz"])  # raises if the IANA zone is unknown
        trips[tid] = Trip(
            id=tid,
            sequence=int(raw["sequence"]),
            name=raw["name"],
            start=raw["start"],
            end=raw["end"],
            nights=int(raw["nights"]),
            tz=raw["tz"],
            archive_folders=tuple(raw.get("archive_folders", [])),
            base=bool(raw.get("base", False)),
            segment_type=raw.get("segment_type", ""),
            timeline_status=raw.get("timeline_status", ""),
        )
    return trips


def load_selection(path: Path, trips: dict) -> list:
    rows = []
    seen = set()
    with open(path, newline="", encoding="utf-8") as f:
        reader = csv.DictReader(f)
        required = {"archive_path", "trip", "place", "title"}
        missing = required - set(reader.fieldnames or [])
        if missing:
            raise ConfigError(f"{path}: missing columns {sorted(missing)}")
        for i, r in enumerate(reader, start=2):
            ap = (r["archive_path"] or "").strip()
            if not ap:
                raise ConfigError(f"{path}:{i}: empty archive_path")
            if ap.startswith("/") or ".." in Path(ap).parts:
                raise ConfigError(f"{path}:{i}: archive_path must be relative to the archive root: {ap!r}")
            if ap in seen:
                raise ConfigError(f"{path}:{i}: duplicate archive_path {ap!r}")
            seen.add(ap)
            trip = (r["trip"] or "").strip()
            if trip not in trips:
                raise ConfigError(f"{path}:{i}: unknown trip {trip!r}")
            place = (r["place"] or "").strip()
            if not place:
                raise ConfigError(f"{path}:{i}: empty place")
            rows.append(SelectionRow(ap, trip, place, (r["title"] or "").strip(), line=i))
    return rows
