"""review.csv: Jack's curation sheet, exported every run and read back on the next.

Columns: id, thumbnail, place, date, curation, final_confirmed, notes.
The pipeline owns id, thumbnail, place and date and rewrites them each run.
Jack owns curation, final_confirmed and notes: an existing value is read back,
applied to content.json and written out again unchanged. The pipeline never
sets curation to anything but `candidate` for a new photo. Rows whose id is no
longer produced are kept at the end so a note is never lost.
"""

import csv
import os
from pathlib import Path

COLUMNS = ["id", "thumbnail", "place", "date", "curation", "final_confirmed", "notes"]
CURATION = {"candidate", "keep", "flagship", "reject"}


class ReviewError(Exception):
    pass


def _bool(v, where):
    s = (v or "").strip().lower()
    if s in ("", "false", "no", "0"):
        return False
    if s in ("true", "yes", "1"):
        return True
    raise ReviewError(f"{where}: final_confirmed must be true or false, got {v!r}")


def read_review(path: Path) -> dict:
    if not Path(path).is_file():
        return {}
    rows = {}
    with open(path, newline="", encoding="utf-8") as f:
        reader = csv.DictReader(f)
        missing = set(COLUMNS) - set(reader.fieldnames or [])
        if missing:
            raise ReviewError(f"{path}: missing columns {sorted(missing)}")
        for i, r in enumerate(reader, start=2):
            pid = (r["id"] or "").strip()
            if not pid:
                continue
            cur = (r["curation"] or "").strip() or "candidate"
            if cur not in CURATION:
                raise ReviewError(f"{path}:{i}: curation {cur!r} is not one of {sorted(CURATION)}")
            rows[pid] = {
                "row": {k: (r.get(k) or "") for k in COLUMNS},
                "curation": cur,
                "final_confirmed": _bool(r["final_confirmed"], f"{path}:{i}"),
                "notes": r.get("notes") or "",
            }
    return rows


def apply_review(photos: list, review: dict):
    for p in photos:
        r = review.get(p["id"])
        if r:
            p["curation"] = r["curation"]
            p["final_confirmed"] = r["final_confirmed"]


def write_review(path: Path, photos: list, review: dict, repo_root: Path, renditions_dir: Path):
    rows = []
    for p in photos:
        smallest = min(p["renditions"]["sizes"], key=lambda s: s["w"])
        thumb = Path(renditions_dir) / p["id"] / Path(smallest["webp"]).name
        try:
            thumb_s = str(thumb.resolve().relative_to(Path(repo_root).resolve()))
        except ValueError:
            thumb_s = str(thumb)
        rows.append(
            {
                "id": p["id"],
                "thumbnail": thumb_s,
                "place": p["place"],
                "date": p["time"]["corrected_local"][:10],
                "curation": p["curation"],
                "final_confirmed": "true" if p.get("final_confirmed") else "false",
                "notes": review.get(p["id"], {}).get("notes", ""),
            }
        )
    produced = {p["id"] for p in photos}
    orphans = [r["row"] for pid, r in review.items() if pid not in produced]
    tmp = Path(str(path) + ".tmp")
    tmp.parent.mkdir(parents=True, exist_ok=True)
    with open(tmp, "w", newline="", encoding="utf-8") as f:
        w = csv.DictWriter(f, fieldnames=COLUMNS, lineterminator="\n")
        w.writeheader()
        w.writerows(rows)
        w.writerows(orphans)
    os.replace(tmp, path)
    return len(orphans)
