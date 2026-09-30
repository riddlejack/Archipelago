"""review.csv: Jack's curation sheet, exported every run and read back on the next.

Columns: id, thumbnail, place, date, curation, final_confirmed, notes, people,
wrong_version. The pipeline owns id, thumbnail, place and date and rewrites
them each run. Jack owns the rest (the marks), by hand or from the local
curation page (python -m pipeline.curate, tools/curation/). An existing mark is
read back, applied to content.json and written out again unchanged:

  curation         candidate | keep | flagship | reject      -> photo.curation
  final_confirmed  true | false                              -> photo.final_confirmed
  people           blank | none | strangers | friends-cleared | friends-uncleared
                                                             -> photo.people, only when set
  wrong_version    true | false                              -> photo.wrong_version, only when true
  notes            free text; stays in review.csv and never enters content.json

The pipeline never sets a mark: a new photo gets candidate, false, blank, false.
`people` and `wrong_version` were added by T3; a sheet without them reads as
blank and false. Rows whose id is no longer produced are kept at the end so a
note is never lost.

Every write is atomic and holds an exclusive lock on the sheet's directory, and
the pipeline re-reads the sheet before writing it, so a mark saved from the
curation page while the pipeline runs is kept (it applies on the next run).
"""

import csv
import fcntl
import hashlib
import io
import os
import sys
from contextlib import contextmanager
from pathlib import Path

BASE_COLUMNS = ["id", "thumbnail", "place", "date", "curation", "final_confirmed", "notes"]
ADDED_COLUMNS = ["people", "wrong_version"]  # T3; optional when reading an older sheet
COLUMNS = BASE_COLUMNS + ADDED_COLUMNS
MARK_COLUMNS = ("curation", "final_confirmed", "notes", "people", "wrong_version")

# Same values as photo-schema.json (a test keeps them equal), in display order.
CURATION_ORDER = ("candidate", "keep", "flagship", "reject")
PEOPLE_ORDER = ("none", "strangers", "friends-cleared", "friends-uncleared")
CURATION = set(CURATION_ORDER)
PEOPLE = set(PEOPLE_ORDER)

DEFAULT_MARKS = {"curation": "candidate", "final_confirmed": False, "notes": "", "people": "", "wrong_version": False}


class ReviewError(Exception):
    pass


class Review(dict):
    """id -> {"row": raw columns, **marks}. `digest` is the sha256 of the bytes read (None: no file)."""

    digest = None


def _bool(v, where, column="final_confirmed"):
    s = (v or "").strip().lower()
    if s in ("", "false", "no", "0"):
        return False
    if s in ("true", "yes", "1"):
        return True
    raise ReviewError(f"{where}: {column} must be true or false, got {v!r}")


def parse_marks(r: dict, where: str) -> dict:
    """Validate one row's marks; raise ReviewError naming the place and the column."""
    cur = (r.get("curation") or "").strip() or "candidate"
    if cur not in CURATION:
        raise ReviewError(f"{where}: curation {cur!r} is not one of {sorted(CURATION)}")
    people = (r.get("people") or "").strip()
    if people and people not in PEOPLE:
        raise ReviewError(f"{where}: people {people!r} is not blank or one of {sorted(PEOPLE)}")
    final = _bool(r.get("final_confirmed"), where, "final_confirmed")
    wrong = _bool(r.get("wrong_version"), where, "wrong_version")
    if final and wrong:
        raise ReviewError(f"{where}: final_confirmed and wrong_version are both true; a file cannot be both")
    return {"curation": cur, "final_confirmed": final, "notes": r.get("notes") or "", "people": people, "wrong_version": wrong}


def serialise_marks(m: dict) -> dict:
    return {
        "curation": m["curation"],
        "final_confirmed": "true" if m["final_confirmed"] else "false",
        "notes": m["notes"],
        "people": m["people"],
        "wrong_version": "true" if m["wrong_version"] else "false",
    }


def file_digest(path: Path):
    try:
        return hashlib.sha256(Path(path).read_bytes()).hexdigest()
    except FileNotFoundError:
        return None


def read_rows(path: Path):
    """Raw rows in file order, every COLUMNS key present, and the sha256 of the bytes read."""
    data = Path(path).read_bytes()
    # utf-8-sig: a spreadsheet may save a byte-order mark before the header.
    reader = csv.DictReader(io.StringIO(data.decode("utf-8-sig"), newline=""))
    missing = set(BASE_COLUMNS) - set(reader.fieldnames or [])
    if missing:
        raise ReviewError(f"{path}: missing columns {sorted(missing)}")
    rows = [{k: (r.get(k) or "") for k in COLUMNS} for r in reader]
    return rows, hashlib.sha256(data).hexdigest()


def read_review(path: Path) -> Review:
    out = Review()
    if not Path(path).is_file():
        return out
    rows, out.digest = read_rows(path)
    for i, row in enumerate(rows, start=2):
        pid = row["id"].strip()
        if not pid:
            continue
        out[pid] = {"row": row, **parse_marks(row, f"{path}:{i}")}
    return out


def apply_review(photos: list, review: dict):
    for p in photos:
        r = review.get(p["id"])
        if not r:
            continue
        p["curation"] = r["curation"]
        p["final_confirmed"] = r["final_confirmed"]
        if r["people"]:
            p["people"] = r["people"]
        else:
            p.pop("people", None)
        if r["wrong_version"]:
            p["wrong_version"] = True
        else:
            p.pop("wrong_version", None)


def pipeline_columns(p: dict, repo_root: Path, renditions_dir: Path) -> dict:
    """The four columns the pipeline owns, computed from a content.json photo."""
    smallest = min(p["renditions"]["sizes"], key=lambda s: s["w"])
    thumb = Path(renditions_dir) / p["id"] / Path(smallest["webp"]).name
    try:
        thumb_s = str(thumb.resolve().relative_to(Path(repo_root).resolve()))
    except ValueError:
        thumb_s = str(thumb)
    return {"id": p["id"], "thumbnail": thumb_s, "place": p["place"], "date": p["time"]["corrected_local"][:10]}


@contextmanager
def review_lock(path: Path):
    """Exclusive advisory lock on the sheet's directory (no lock file is created)."""
    d = Path(path).resolve().parent
    d.mkdir(parents=True, exist_ok=True)
    fd = os.open(d, os.O_RDONLY)
    try:
        fcntl.flock(fd, fcntl.LOCK_EX)
        yield
    finally:
        fcntl.flock(fd, fcntl.LOCK_UN)
        os.close(fd)


def write_rows(path: Path, rows: list):
    """Atomic replace; call inside review_lock."""
    tmp = Path(str(path) + ".tmp")
    tmp.parent.mkdir(parents=True, exist_ok=True)
    with open(tmp, "w", newline="", encoding="utf-8") as f:
        w = csv.DictWriter(f, fieldnames=COLUMNS, lineterminator="\n", extrasaction="ignore")
        w.writeheader()
        w.writerows(rows)
    os.replace(tmp, path)


def write_review(path: Path, photos: list, review: Review, repo_root: Path, renditions_dir: Path):
    with review_lock(path):
        if file_digest(path) != getattr(review, "digest", None):
            # The sheet changed after this run read it (a mark saved from the
            # curation page). Keep the newer marks; they apply on the next run.
            try:
                review = read_review(path)
            except ReviewError as e:
                print(f"warning: {path} changed during this run and no longer reads cleanly ({e}); left as it is",
                      file=sys.stderr)
                return 0
            print(f"note: {path} changed during this run; its newer marks are kept and apply on the next run")
        rows = []
        for p in photos:
            r = review.get(p["id"])
            marks = {k: r[k] for k in MARK_COLUMNS} if r else dict(DEFAULT_MARKS)
            rows.append({**pipeline_columns(p, repo_root, renditions_dir), **serialise_marks(marks)})
        produced = {p["id"] for p in photos}
        orphans = [r["row"] for pid, r in review.items() if pid not in produced]
        write_rows(path, rows + orphans)
    return len(orphans)
