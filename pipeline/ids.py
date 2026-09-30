"""Stable photo ids: <trip>-<yyyymmdd>-<seq>.

The id registry is two committed files that sit side by side:

  content.json     every photo produced this run, bound by its archive path and sha256;
  absent-ids.json  every id the pipeline has assigned whose photo is not in content.json this run
                   (withheld because its palette failed, dropped from selection.csv, or dropped as a
                   duplicate), bound to the archive path it last had and the sha256 of every version of
                   the file seen with that id. Written by the pipeline only when some id is absent or the
                   file already exists; never edited by hand.

An asset keeps its id if its archive path, or failing that its sha256, matches a binding in either file
(content.json first), so re-runs, later Lightroom additions, and a photo that is withheld or deselected
and later comes back never renumber a photo. A photo that comes back takes back its id, and with it
Jack's marks in review.csv (curation, final_confirmed, people, wrong_version, notes), so it can never
return with a less restrictive curation than he set. build.py also reserves every id review.csv holds,
so a new photo never takes an id that carries someone else's marks.

New assets take the next free sequence number for their trip and date, in capture order. The date is
the camera's own calendar date (or the trip start when the camera date is unusable); it is fixed at
first assignment and does not move when a later time correction crosses midnight.

A registry file that exists but cannot be read stops the run (RegistryError): carrying on without it
would give every photo it binds a new id and silently detach its marks. That includes a file that parses
but is not a JSON object (a bare `null`, say: G1, after F2.verify2 found it read as "no file") and a
content.json that lists one id twice or a photo without an id.

Both files are committed with the pipeline's other outputs. A review.csv row that carries a mark for an id
neither file binds is refused before anything is read (require_bound, G1): it means a registry file was lost
or not committed, and running on would bring that photo back under a new id, as a candidate, without its
marks. The check runs whether the lost file is content.json or absent-ids.json.

Ids bind the photo, not its clearance: review.py (bind_clearance) holds `people` and `final_confirmed` only
for the bytes they were marked against, so a file that changes under its id keeps its curation and notes and
loses those two marks until Jack sets them again.
"""

import json
import os
import re
from dataclasses import dataclass, field
from pathlib import Path

from .time import capture_date, parse_exif_datetime

_SEQ_RE = re.compile(r"^(?P<prefix>.+)-(?P<seq>\d{3,})$")
_SHA_RE = re.compile(r"^[0-9a-f]{64}$")

ABSENT_NAME = "absent-ids.json"
ABSENT_README = (
    "Written by the photography pipeline (pipeline/ids.py); never edit by hand. Each entry is an id the "
    "pipeline assigned whose photo is not in content.json this run, bound to its archive file and the "
    "sha256 of every version of that file seen with the id, so a photo that comes back takes back its id "
    "and, with it, its marks in review.csv."
)
NOT_PRODUCED = "not produced: not in selection.csv, or dropped as a duplicate of another file"


class RegistryError(Exception):
    pass


@dataclass
class Registry:
    by_file: dict = field(default_factory=dict)  # archive path -> id
    by_sha: dict = field(default_factory=dict)  # sha256 -> id
    used: set = field(default_factory=set)  # ids no new photo may take
    present: dict = field(default_factory=dict)  # id -> {"file", "sha256": [..]} from content.json
    absent: dict = field(default_factory=dict)  # id -> entry from absent-ids.json


def absent_path_for(content_path) -> Path:
    return Path(content_path).with_name(ABSENT_NAME)


def _read_json(path: Path):
    """The parsed JSON object, or None only when the file does not exist.

    Anything else raises RegistryError: a file that cannot be read or parsed, and one that parses to
    something other than an object. A file holding `null` is not "no file": None is kept for a missing
    file alone, so a registry emptied to null can never renumber photos silently.
    """
    try:
        text = Path(path).read_text(encoding="utf-8")
    except FileNotFoundError:
        return None
    except (OSError, UnicodeDecodeError) as e:
        raise RegistryError(_unreadable(path, e))
    try:
        doc = json.loads(text)
    except json.JSONDecodeError as e:
        raise RegistryError(_unreadable(path, e))
    if not isinstance(doc, dict):
        raise RegistryError(_unreadable(path, f"it holds a JSON {_json_kind(doc)}, not an object"))
    return doc


def _json_kind(v) -> str:
    return {type(None): "null", bool: "boolean", int: "number", float: "number", str: "string",
            list: "array"}.get(type(v), type(v).__name__)


def _unreadable(path, why):
    return (f"{path} exists but cannot be read ({why}). It is part of the photo id registry; running on "
            f"without it would give photos new ids and detach their review.csv marks. Restore it "
            f"(git checkout -- {path}) and re-run")


def _check_absent(path: Path, doc) -> dict:
    if not isinstance(doc, dict) or not isinstance(doc.get("absent"), list):
        raise RegistryError(f"{path}: expected an object with an \"absent\" list")
    out = {}
    for i, e in enumerate(doc["absent"]):
        where = f"{path}: entry {i}"
        if not isinstance(e, dict):
            raise RegistryError(f"{where} is not an object")
        pid, file, shas, why = e.get("id"), e.get("file"), e.get("sha256"), e.get("why")
        if not isinstance(pid, str) or not _SEQ_RE.match(pid):
            raise RegistryError(f"{where}: id {pid!r} is not a photo id")
        if not isinstance(file, str) or not file:
            raise RegistryError(f"{where} ({pid}): file must be a non-empty archive path")
        if not isinstance(shas, list) or not shas or not all(isinstance(s, str) and _SHA_RE.match(s) for s in shas):
            raise RegistryError(f"{where} ({pid}): sha256 must be a non-empty list of sha256 hex digests")
        if not isinstance(why, str):
            raise RegistryError(f"{where} ({pid}): why must be a string")
        if pid in out:
            raise RegistryError(f"{path}: id {pid} is listed twice")
        out[pid] = {"id": pid, "file": file, "sha256": sorted(set(shas)), "why": why}
    return out


def load_registry(content_path: Path) -> Registry:
    """Bindings from content.json, then from absent-ids.json beside it. Missing files are an empty start."""
    reg = Registry()
    doc = _read_json(content_path)
    if doc is not None:
        photos = doc.get("photos")
        if not isinstance(photos, list):
            raise RegistryError(f"{content_path}: expected an object with a \"photos\" list")
        for i, p in enumerate(photos):
            pid = p.get("id") if isinstance(p, dict) else None
            if not isinstance(pid, str) or not pid:
                raise RegistryError(f"{content_path}: photos[{i}] has no id, so it binds no file to an id; "
                                    f"restore the file (git checkout -- {content_path}) and re-run")
            if pid in reg.present:
                raise RegistryError(f"{content_path}: id {pid} is listed twice (photos[{i}] and an earlier "
                                    f"record); one id binds one photo. Restore the file (git checkout -- "
                                    f"{content_path}) and re-run")
            reg.used.add(pid)
            reg.present[pid] = {"file": p.get("file"), "sha256": [p["sha256"]] if p.get("sha256") else []}
            if p.get("file"):
                reg.by_file[p["file"]] = pid
            if p.get("sha256"):
                reg.by_sha.setdefault(p["sha256"], pid)
    apath = absent_path_for(content_path)
    adoc = _read_json(apath)
    if adoc is not None:
        reg.absent = _check_absent(apath, adoc)
    for pid, e in sorted(reg.absent.items()):
        reg.used.add(pid)
        reg.by_file.setdefault(e["file"], pid)
        for s in e["sha256"]:
            reg.by_sha.setdefault(s, pid)
    return reg


def require_bound(prior_review, registry: Registry, content_path: Path):
    """Refuse a review.csv mark on an id that neither content.json nor absent-ids.json binds (RegistryError).

    `prior_review` is review.read_review()'s result. A row with any mark (curation other than candidate,
    final_confirmed, people, wrong_version, or a note) must belong to an id one of the two files binds to a
    file; otherwise that photo would return under a new id, as a candidate, and the mark would stay behind
    on a row nothing points to.
    """
    from .review import is_marked

    unbound = sorted(pid for pid, r in prior_review.items()
                     if is_marked(r) and pid not in registry.present and pid not in registry.absent)
    if unbound:
        apath = absent_path_for(content_path)
        raise RegistryError(
            f"review.csv has marks for {len(unbound)} id(s) that neither {content_path} nor {apath} binds to a "
            f"file: {', '.join(unbound)}. A registry file was lost or never committed; running on would bring "
            f"those photos back under new ids, as candidates, without their marks. Restore it (git checkout -- "
            f"{content_path} {apath}) and re-run. To drop those marks on purpose, clear them in review.csv by hand"
        )


def assign_ids(assets, trips, registry: Registry):
    """Give every asset an id. Returns the assets that took back an id from absent-ids.json."""
    taken = set()
    pending = []
    returned = []
    for a in assets:
        pid = registry.by_file.get(a.sel.archive_path) or registry.by_sha.get(a.sha256)
        if pid and pid not in taken:
            a.id = pid
            taken.add(pid)
            if pid in registry.absent:
                returned.append(a)
        else:
            pending.append(a)

    def order(a):
        dt = parse_exif_datetime(a.exif.get("dto"), a.exif.get("subsec"))
        return (dt.isoformat() if dt else "9999", a.sel.archive_path)

    reserved = registry.used | taken
    for a in sorted(pending, key=order):
        prefix = f"{a.trip}-{capture_date(a.exif, trips[a.trip]).strftime('%Y%m%d')}"
        seqs = [
            int(m.group("seq"))
            for pid in reserved
            if (m := _SEQ_RE.match(pid)) and m.group("prefix") == prefix
        ]
        a.id = f"{prefix}-{(max(seqs) + 1 if seqs else 1):03d}"
        reserved.add(a.id)
    return returned


def absent_entries(registry: Registry, produced_ids, withheld) -> dict:
    """id -> entry for every id bound before or this run whose photo is not produced this run.

    `withheld` is [(asset, reason)] for photos that had an id this run and were withheld. Their current
    file and sha256 join whatever the id was bound to before, so the original bytes stay bound too.
    """
    now = {a.id: (a, why) for a, why in withheld}
    out = {}
    for pid in sorted(set(registry.present) | set(registry.absent) | set(now)):
        if pid in produced_ids:
            continue
        file, shas = None, set()
        for src in (registry.absent.get(pid), registry.present.get(pid)):  # content.json is the fresher
            if src:
                file = src["file"] or file
                shas |= set(src["sha256"])
        if pid in now:
            a, why = now[pid]
            file = a.sel.archive_path
            shas.add(a.sha256)
            why = f"withheld: {why}"
        else:
            why = NOT_PRODUCED
        if not file or not shas:
            continue  # nothing to bind it to (a content.json record without file or sha256)
        out[pid] = {"id": pid, "file": file, "sha256": sorted(shas), "why": why}
    return out


def write_absent(content_path: Path, entries: dict) -> bool:
    """Write absent-ids.json beside content.json (atomic). Not created while no id is absent.

    Returns True when the file changed.
    """
    path = absent_path_for(content_path)
    if not entries and not path.exists():
        return False
    body = json.dumps({"_readme": ABSENT_README, "absent": [entries[k] for k in sorted(entries)]},
                      indent=2, ensure_ascii=False) + "\n"
    try:
        if path.read_text(encoding="utf-8") == body:
            return False
    except FileNotFoundError:
        pass
    path.parent.mkdir(parents=True, exist_ok=True)
    tmp = Path(str(path) + ".tmp")
    tmp.write_text(body, encoding="utf-8")
    os.replace(tmp, path)
    return True
