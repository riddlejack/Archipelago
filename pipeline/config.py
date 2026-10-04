"""Load and check the two repo-side inputs: the trip table and the photo selection.

Nothing in the archive's research/ folder ever enters the pipeline. load_selection
refuses a row whose archive path names a research folder, or that reaches the
archive's research/ folder through a symlink (a linked folder or a linked file),
before any archive file is read. It resolves each path (symlink metadata only;
no file is opened) and compares every folder on the way with the archive's
research/ folder by identity, so a different spelling or case cannot slip past.
load_trips checks each trip's archive folders, which geo.scan_trip reads
recursively for the trip centroid: by name, a folder must be a relative path whose
first component is 'By Location', with no '.' or '..' component and no component
named research; given the archive root, it is also resolved with symlinks
followed and must stay inside the archive's 'By Location/' folder, must not reach
the archive's research/ folder, and must not contain it. What lies inside a trip
folder (a nested research/ folder, a symlink deeper down) is not examined here;
that is geo.py's scan to skip.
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

from .paths import EXPORTS_PREFIX, is_export, source_path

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
    # Optional zone changes inside a trip (Australia: Melbourne, then Sydney): ((first local date, IANA zone), ...).
    # time.apply_trip_zones shows each photo's corrected_local in the zone of its day; the trip's tz is the first.
    zones: tuple = ()
    # Optional stated area (Holy Cities, October 4, 2026): (lat, lon, basis) from trips.json `area`, for a trip whose
    # folders hold no GPS-bearing file; geo.trip_centroids uses it only then. () when the trip has none.
    area: tuple = ()

    def zone_on(self, day: str) -> str:
        tz = self.tz
        for first, zone in self.zones:
            if day >= first:
                tz = zone
        return tz


@dataclass(frozen=True)
class SelectionRow:
    archive_path: str
    trip: str
    place: str
    title: str
    line: int = field(default=0, compare=False)


# Every trip folder lies below this folder of the archive root.
BY_LOCATION = "By Location"

# What load_trips checks, word for word in its error message.
TRIP_FOLDER_NAME_RULE = (
    f"by name, a trip folder must be a relative path whose first component is '{BY_LOCATION}', "
    f"with no '.' or '..' component and no component named {RESEARCH_DIR} in any case or spelling"
)
TRIP_FOLDER_LINK_RULE = (
    f"with symlinks followed from the archive root, it must stay inside the archive's '{BY_LOCATION}/' folder, "
    f"must not reach the archive's {RESEARCH_DIR}/ folder, and must not contain it"
)


def _trip_folder_name_problem(folder):
    """Why `folder` fails the by-name rule (TRIP_FOLDER_NAME_RULE), or None. Reads nothing on disk."""
    if not isinstance(folder, str) or not folder.strip():
        return "is not a folder path"
    if names_research(folder):
        return f"is in a {RESEARCH_DIR}/ folder"
    posix = folder.replace("\\", "/")
    if posix.startswith("/"):
        return "is absolute"
    parts = [c for c in posix.split("/") if c != ""]
    if ".." in parts:
        return "has a '..' component"
    if "." in parts:
        return "is '.'" if parts == ["."] else "has a '.' component"
    # A trip whose files live only in the Lightroom exports root (Australia, October 1, 2026) names
    # its folder there: '@exports/<folder>', scanned under that root (geo.scan_trip).
    if is_export(posix) and len(parts) > 1:
        return None
    if not parts or parts[0] != BY_LOCATION:
        return f"does not begin with '{BY_LOCATION}/'"
    return None


def _trip_folder_link_problem(archive: Path, folder: str):
    """Why `folder`, resolved under `archive` with symlinks followed, fails TRIP_FOLDER_LINK_RULE, or None.

    Metadata only (lstat, readlink, stat); no folder is listed and no file is opened.
    A folder that does not exist passes (geo.scan_trip skips it). A path that cannot
    be resolved (a symlink loop, a permission error) raises OSError or RuntimeError.
    """
    if is_export(folder):
        return None  # not under the archive; the scan checks it under the exports root (geo.scan_trip)
    root = Path(archive).resolve(strict=True)
    reach = research_reach(root, folder)
    if reach:
        return f"reaches the archive's {RESEARCH_DIR}/ folder through a symlink ({reach})"
    base = (root / BY_LOCATION).resolve()
    target = (root / folder).resolve()
    if target != base and base not in target.parents:
        return f"resolves outside the archive's '{BY_LOCATION}/' folder (to {target})"
    try:
        research = (root / RESEARCH_DIR).resolve(strict=True)
        here = _identity(target)
    except (FileNotFoundError, NotADirectoryError):
        return None
    # The centroid scan is recursive: a trip folder that holds research/, by path or by identity, is refused.
    for folder_up in (research, *research.parents):
        if folder_up == target or _identity(folder_up) == here:
            return f"contains the archive's {RESEARCH_DIR}/ folder (at {research})"
    return None


def load_trips(path: Path, archive: Path = None) -> dict:
    """Read trips.json and check every trip's archive folders.

    geo.scan_trip reads every image under a trip's archive folders for its
    centroid, so each folder is checked here before any archive file is read.
    Always, by name (TRIP_FOLDER_NAME_RULE): a relative path whose first
    component is 'By Location', with no '.' or '..' component and no component
    named research (names_research: any case, NFKC spellings). When `archive`
    is given, also with symlinks followed (TRIP_FOLDER_LINK_RULE): the folder
    must resolve inside the archive's 'By Location/' folder, must not reach
    the archive's research/ folder (research_reach, G2's guard), and must not
    contain it; a folder that cannot be resolved is refused. Without `archive`
    only the names are checked, and the error message says so. Nothing inside
    a trip folder is examined: a nested research/ folder or a symlink deeper
    down is geo.py's scan to skip.
    """
    data = json.loads(Path(path).read_text(encoding="utf-8"))
    checked = TRIP_FOLDER_NAME_RULE + (f"; {TRIP_FOLDER_LINK_RULE}" if archive is not None else
                                       "; symlinks were not followed (no archive root given)")
    trips = {}
    for raw in data["trips"]:
        tid = raw["id"]
        if not ID_RE.match(tid):
            raise ConfigError(f"{path}: trip id {tid!r} is not a lowercase slug")
        if tid in trips:
            raise ConfigError(f"{path}: duplicate trip id {tid!r}")
        ZoneInfo(raw["tz"])  # raises if the IANA zone is unknown
        for folder in raw.get("archive_folders", []):
            problem = _trip_folder_name_problem(folder)
            if problem is None and archive is not None:
                try:
                    problem = _trip_folder_link_problem(archive, folder)
                except (OSError, RuntimeError) as e:
                    problem = f"cannot be resolved to rule out the archive's {RESEARCH_DIR}/ folder ({e})"
            if problem:
                raise ConfigError(f"{path}: trip {tid!r}: archive folder {folder!r} {problem}. Checked: {checked}")
        area = raw.get("area")
        if area is not None and not (
            isinstance(area, dict) and set(area) == {"lat", "lon", "basis"}
            and all(type(area[k]) in (int, float) and -m <= area[k] <= m for k, m in (("lat", 90), ("lon", 180)))
            and isinstance(area["basis"], str) and area["basis"].strip()
        ):
            raise ConfigError(f"{path}: trip {tid!r}: area must be {{lat, lon, basis}}: a valid point and its basis in words")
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
            zones=tuple((z["from"], z["tz"]) for z in raw.get("zones", []) if ZoneInfo(z["tz"])),
            area=(float(area["lat"]), float(area["lon"]), area["basis"].strip()) if area is not None else (),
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
            if is_export(ap):
                inner = ap[len(EXPORTS_PREFIX):]
                if not inner or inner.startswith("/") or ".." in Path(inner).parts:
                    raise ConfigError(f"{path}:{i}: an exports path must be relative to the exports root: {ap!r}")
            try:
                # An exports file is checked the same way: resolved, it must not reach the archive's research/.
                reach = research_reach(archive, str(source_path(archive, ap)) if is_export(ap) else ap)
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
