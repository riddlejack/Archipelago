"""Load and check the two repo-side inputs: the trip table and the photo selection.

Nothing in the archive's research/ folder ever enters the pipeline. load_selection
refuses a row whose archive path names a research folder, or that reaches the
archive's research/ folder through a symlink (a linked folder or a linked file),
before any archive file is read. It resolves each path (symlink metadata only;
no file is opened) and compares every folder on the way with the archive's
research/ folder by identity, so a different spelling or case cannot slip past.
load_trips refuses a trip whose archive folders name a research folder; that
check reads the names only (a symlink inside a trip folder is geo.py's to skip).
This guards the path, not what other archive folders contain: a copy of a
research file saved elsewhere in the archive is not detected.
"""

import csv
import json
import os
import re
import unicodedata
from dataclasses import dataclass, field
from pathlib import Path, PurePosixPath
from zoneinfo import ZoneInfo

ID_RE = re.compile(r"^[a-z0-9-]+$")

# The archive's private folder. Its contents never enter the repo or the pipeline.
RESEARCH_DIR = "research"


def names_research(rel: str) -> bool:
    """True when any component of the path is a folder named research, in any case.

    The same reading as the site's policy (withheldReasons in
    site/src/lib/content.ts): backslashes count as separators, and a nested
    folder named research is refused as well as the archive's own. Components
    are NFKC-normalised before the case-insensitive compare, so a compatibility
    spelling (a long s, say) that a case-insensitive volume would open as
    research/ is refused too.
    """
    parts = PurePosixPath(str(rel).replace("\\", "/")).parts
    return any(unicodedata.normalize("NFKC", part).casefold() == RESEARCH_DIR for part in parts)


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
        for folder in raw.get("archive_folders", []):
            # geo.scan_trip reads every image under these folders for the trip centroid.
            if names_research(folder):
                raise ConfigError(
                    f"{path}: trip {tid!r}: archive folder {folder!r} is in a {RESEARCH_DIR}/ folder; "
                    f"the trip-folder scan never reads the archive's {RESEARCH_DIR}/ folder"
                )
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


def _identity(p: Path):
    st = os.stat(p)  # follows symlinks; metadata only
    return (st.st_dev, st.st_ino)


def research_reach(archive: Path, rel: str):
    """How `rel` reaches the archive's research/ folder once symlinks are followed, or None.

    Two tests, both on metadata only: the resolved path, relative to the resolved
    archive root, names a research folder; or some folder on the resolved path
    (or the file itself) is the archive's research/ folder, compared by device
    and inode, so a symlink out of the archive to the folder's real location, or
    a spelling in another case, is caught too. A path that cannot be resolved
    (a symlink loop, a permission error) raises OSError or RuntimeError, and the
    caller refuses it.
    """
    root = Path(archive).resolve(strict=True)
    target = (root / rel).resolve()
    try:
        inside = target.relative_to(root)
    except ValueError:
        inside = None
    if inside is not None and names_research(inside.as_posix()):
        return f"resolves to {inside.as_posix()}"
    try:
        research = _identity(root / RESEARCH_DIR)
    except FileNotFoundError:
        return None
    for folder in (target, *target.parents):
        try:
            if _identity(folder) == research:
                return f"resolves to {target} inside the archive's {RESEARCH_DIR}/ folder"
        except (FileNotFoundError, NotADirectoryError):
            continue
    return None


def load_selection(path: Path, trips: dict, archive: Path) -> list:
    """Read selection.csv. Every row is checked before the pipeline reads any archive file.

    `archive` is the archive root the run reads from (build.py passes --archive);
    it is required so that the research/ check always follows symlinks.
    """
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
            if names_research(ap):
                raise ConfigError(
                    f"{path}:{i}: archive_path {ap!r} is in a {RESEARCH_DIR}/ folder; "
                    f"nothing from the archive's {RESEARCH_DIR}/ folder enters the pipeline"
                )
            try:
                reach = research_reach(archive, ap)
            except (OSError, RuntimeError) as e:
                raise ConfigError(f"{path}:{i}: cannot resolve archive_path {ap!r} to rule out {RESEARCH_DIR}/: {e}") from e
            if reach:
                raise ConfigError(
                    f"{path}:{i}: archive_path {ap!r} reaches the archive's {RESEARCH_DIR}/ folder through a symlink "
                    f"({reach}); nothing from it enters the pipeline"
                )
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
