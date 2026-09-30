"""Stable photo ids: <trip>-<yyyymmdd>-<seq>.

The previous content.json is the id registry. An asset keeps its id if its
archive path, or failing that its sha256, matches a photo already there, so
re-runs and later Lightroom additions never renumber existing photos. New
assets take the next free sequence number for their trip and date, in capture
order. The date is the camera's own calendar date (or the trip start when the
camera date is unusable); it is fixed at first assignment and does not move
when a later time correction crosses midnight.
"""

import json
import re
from pathlib import Path

from .time import capture_date, parse_exif_datetime

_SEQ_RE = re.compile(r"^(?P<prefix>.+)-(?P<seq>\d{3,})$")


def load_registry(content_path: Path):
    by_file, by_sha, used = {}, {}, set()
    try:
        doc = json.loads(Path(content_path).read_text(encoding="utf-8"))
    except (FileNotFoundError, json.JSONDecodeError):
        return by_file, by_sha, used
    for p in doc.get("photos", []):
        pid = p.get("id")
        if not pid:
            continue
        used.add(pid)
        if p.get("file"):
            by_file[p["file"]] = pid
        if p.get("sha256"):
            by_sha.setdefault(p["sha256"], pid)
    return by_file, by_sha, used


def assign_ids(assets, trips, registry):
    by_file, by_sha, used = registry
    taken = set()
    pending = []
    for a in assets:
        pid = by_file.get(a.sel.archive_path) or by_sha.get(a.sha256)
        if pid and pid not in taken:
            a.id = pid
            taken.add(pid)
        else:
            pending.append(a)

    def order(a):
        dt = parse_exif_datetime(a.exif.get("dto"), a.exif.get("subsec"))
        return (dt.isoformat() if dt else "9999", a.sel.archive_path)

    reserved = used | taken
    for a in sorted(pending, key=order):
        prefix = f"{a.trip}-{capture_date(a.exif, trips[a.trip]).strftime('%Y%m%d')}"
        seqs = [
            int(m.group("seq"))
            for pid in reserved
            if (m := _SEQ_RE.match(pid)) and m.group("prefix") == prefix
        ]
        a.id = f"{prefix}-{(max(seqs) + 1 if seqs else 1):03d}"
        reserved.add(a.id)
