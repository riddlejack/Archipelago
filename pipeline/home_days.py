"""The semester's days in colour, for the photography homepage's night bar.

    PIPELINE_MODULE=pipeline.home_days pipeline/run.sh [--out PATH] [--per-day N]

Writes site/src/pages/photography/_home/_days.json: for each day of the semester (the base segment of
pipeline/config/trips.json, first day to last, index 0 upward), the dominant colours of up to six photographs
Jack kept that were taken that day, each as up to four hex colours with weights. Nothing else goes in the file:
no file names, no paths, no dates. It reads Jack's marks and the triage previews and writes that one file; it
does not touch content.json, so it needs no pipeline lock.

Kept means:
- marked Prominent, Use or Use after an edit on the sort page (content/photography/sort.csv: star, use, use-edit), or
- marked keep or edit in triage (content/photography/triage.csv) and not marked Skip on the sort page.
Never process material (triage class "process", or a frame of a burst or stack sequence), and never a Skip.

One entry per photograph. Files that are the same photograph (the same camera file number on the same day, a
triage duplicate group, or the sort page's "same shot" link) count once: kept if any copy carries a pick, out if
any copy was skipped and none was picked. Kept photographs the sort page links as look-alikes (seconds apart, or
near-identical previews) then fold into the best-marked one, so a burst is one entry.

The day is the date of the archive folder the file sits in (.../YYYY-MM-DD/file); for a RAW outside the archive it
is Lightroom's dated folder, or failing that the camera date the sort page recorded. Colours come from the cached
previews (tools/triage/cache/thumbs and sort-thumbs, local and not in git) through pipeline/palette.py, the same
weighted k-means the photographs' own palettes use; RAW previews are the camera's unedited JPEGs. They describe
the preview's pixels, not the scene.

When a day has more than six kept photographs, the best-marked six are used (Prominent, Use, Use after an edit,
triage keep, triage edit); where one mark does not fit whole, the frames of that mark whose colours differ most
are taken (farthest-point sampling on each frame's mean colour), so a day of snow with one aurora keeps the
aurora. They are written in the order taken.
"""

import argparse
import csv
import json
import os
import re
import sys
from collections import Counter
from datetime import date
from pathlib import Path

from PIL import Image

from . import palette, paths
from .config import ConfigError, load_trips
from .journey import JourneyError, timeline

TRIAGE_CSV = paths.REPO_ROOT / "content" / "photography" / "triage.csv"
SORT_CSV = paths.REPO_ROOT / "content" / "photography" / "sort.csv"
CACHE = paths.REPO_ROOT / "tools" / "triage" / "cache"
DEFAULT_OUT = paths.REPO_ROOT / "site" / "src" / "pages" / "photography" / "_home" / "_days.json"

PER_DAY = 6
COLOURS = 4
SAMPLE_PX = 96  # the preview is box-filtered to this long side before the palette is read
PICK_RANK = {"star": 0, "use": 1, "use-edit": 2}
MARK_RANK = {"keep": 3, "edit": 4}
RAW_EXT = {".nef", ".dng", ".cr2", ".arw", ".raf"}
FOLDER_DATE = re.compile(r"(?:^|/)(\d{4}-\d{2}-\d{2})/[^/]+$")

ABOUT = (
    "Written by pipeline/home_days.py; never edit by hand. days[i] is day i of the semester (0 is its first day): "
    "a list of up to six kept photographs taken that day, in the order taken, each a list of up to four "
    "[hex, weight] pairs, heaviest first, weights summing to 1. Colours of the photographs' previews, not of "
    "the scene. An empty list is a day with no kept photograph."
)


def stem(name: str) -> str:
    """Camera file number without the archive's suffix or the extension: 'DSC_4968__5C32.jpg' -> 'DSC_4968'."""
    return os.path.splitext(name.split("__")[0])[0].upper()


def read_csv(path: Path) -> list:
    with open(path, newline="", encoding="utf-8") as f:
        return list(csv.DictReader(f))


def read_json(path: Path, default):
    try:
        return json.loads(Path(path).read_text(encoding="utf-8"))
    except FileNotFoundError:
        return default


class Groups:
    """Union-find over frame ids."""

    def __init__(self):
        self.parent = {}

    def find(self, x):
        self.parent.setdefault(x, x)
        while self.parent[x] != x:
            self.parent[x] = self.parent[self.parent[x]]
            x = self.parent[x]
        return x

    def union(self, a, b):
        ra, rb = self.find(a), self.find(b)
        if ra != rb:
            self.parent[max(ra, rb)] = min(ra, rb)


def frames():
    """Every marked frame as {id, pick, mark, cls, sequence, dup, name, day, dt, raw, thumb}."""
    index = {f["id"]: f for f in read_json(CACHE / "index.json", {"files": []})["files"]}
    sort_index = read_json(CACHE / "sort-index.json", {})
    sorted_items = {x["id"]: x for k in ("album", "lightroom", "selected") for x in sort_index.get(k, [])}
    out = {}
    for r in read_csv(TRIAGE_CSV):
        f = index.get(r["id"], {})
        m = FOLDER_DATE.search(r["path"])
        out[r["id"]] = {
            "id": r["id"], "pick": "", "mark": r["mark"], "cls": r["class"], "sequence": bool(f.get("sequence")),
            "dup": (r["trip"], f["dup_group"]) if f.get("dup_group") else None,
            "name": os.path.basename(r["path"]), "day": m.group(1) if m else "", "dt": f.get("dt") or "",
            "raw": os.path.splitext(r["path"])[1].lower() in RAW_EXT, "thumb": CACHE / "thumbs" / f"{r['id']}.jpg",
        }
    for r in read_csv(SORT_CSV):
        if r["id"] in out:  # a triage card: the sort page adds its pick
            out[r["id"]]["pick"] = r["pick"]
            continue
        m = FOLDER_DATE.search(r["path"])
        out[r["id"]] = {
            "id": r["id"], "pick": r["pick"], "mark": "", "cls": "", "sequence": False, "dup": None,
            "name": r["file"], "day": m.group(1) if m else r["camera_date"],
            "dt": sorted_items.get(r["id"], {}).get("dt") or "",
            "raw": os.path.splitext(r["file"])[1].lower() in RAW_EXT, "thumb": CACHE / "sort-thumbs" / f"{r['id']}.jpg",
        }
    return out, sort_index.get("links", {})


def kept_photographs(all_frames: dict, links: dict):
    """One record per kept photograph: (rank, representative frame). Also the counts along the way."""
    same = Groups()
    by_key = {}
    for f in all_frames.values():
        same.find(f["id"])
        if f["day"]:
            by_key.setdefault((stem(f["name"]), f["day"]), []).append(f["id"])
        if f["dup"]:
            by_key.setdefault(("dup", *f["dup"]), []).append(f["id"])
    for ids in by_key.values():
        for other in ids[1:]:
            same.union(ids[0], other)
    for a, l in links.items():
        for b in l.get("same", []):
            if a in all_frames and b in all_frames:
                same.union(a, b)

    members = {}
    for f in all_frames.values():
        members.setdefault(same.find(f["id"]), []).append(f)

    kept = {}  # same-group root -> (rank, representative)
    for root, fs in members.items():
        usable = [f for f in fs if f["cls"] != "process" and not f["sequence"]]
        picked = [f for f in usable if f["pick"] in PICK_RANK]
        if picked:
            best = min(picked, key=lambda f: (PICK_RANK[f["pick"]], f["raw"], f["id"]))
            # the finished file of a picked RAW shows the edit: prefer its preview when one is in the group
            finished = [f for f in usable if not f["raw"] and f["mark"] in ("keep", "edit", "maybe") and f["pick"] != "skip"]
            rep = min(finished, key=lambda f: f["id"]) if best["raw"] and finished else best
            kept[root] = (PICK_RANK[best["pick"]], rep)
            continue
        if any(f["pick"] == "skip" for f in fs):
            continue
        marked = [f for f in usable if f["mark"] in MARK_RANK]
        if marked:
            best = min(marked, key=lambda f: (MARK_RANK[f["mark"]], f["raw"], f["id"]))
            kept[root] = (MARK_RANK[best["mark"]], best)
    after_same = len(kept)

    near = Groups()
    for root in kept:
        near.find(root)
    for a, l in links.items():
        for b in l.get("near", []):
            if a in all_frames and b in all_frames:
                ra, rb = same.find(a), same.find(b)
                if ra in kept and rb in kept and kept[ra][1]["day"] == kept[rb][1]["day"]:
                    near.union(ra, rb)
    folded = {}
    for root, (rank, rep) in kept.items():
        g = near.find(root)
        if g not in folded or (rank, rep["raw"], rep["dt"], rep["id"]) < (folded[g][0], folded[g][1]["raw"], folded[g][1]["dt"], folded[g][1]["id"]):
            folded[g] = (rank, rep)
    return list(folded.values()), after_same


def swatches(thumb: Path):
    """Up to COLOURS [hex, weight] pairs for one preview, or None when it has no usable palette."""
    with Image.open(thumb) as im:
        im = im.convert("RGB")
        scale = SAMPLE_PX / max(im.size)
        if scale < 1:
            im = im.resize((max(1, round(im.width * scale)), max(1, round(im.height * scale))), Image.Resampling.BOX)
        try:
            pal = palette.extract_palette(im)
        except palette.PaletteError:
            return None
    top = sorted(pal, key=lambda s: -s["weight"])[:COLOURS]
    total = sum(s["weight"] for s in top)
    out = [[s["hex"], round(s["weight"] / total, 3)] for s in top]
    out[0][1] = round(1 - sum(w for _, w in out[1:]), 3)  # the rounding remainder goes to the heaviest
    return out


def _mean_oklab(sw):
    """The weighted mean of a frame's swatches, in OKLab."""
    labs = [(palette.srgb8_to_oklab(*(int(hx[k:k + 2], 16) for k in (1, 3, 5))), w) for hx, w in sw]
    return tuple(sum(lab[k] * w for lab, w in labs) for k in range(3))


def most_different(tier, chosen, room):
    """`room` frames of `tier` (records ending in their swatches) by farthest-point sampling on mean colour:
    each pick is the frame farthest from everything picked so far (the day's better-marked frames included), the
    first one the frame farthest from the tier's own mean when nothing is picked yet. Ties go to the earlier frame."""
    means = {t[2]: _mean_oklab(t[3]) for t in tier}
    already = [_mean_oklab(c[3]) for c in chosen]
    centre = tuple(sum(m[k] for m in means.values()) / len(means) for k in range(3))

    def apart(a, b):
        return sum((x - y) ** 2 for x, y in zip(a, b))

    left, out = list(tier), []  # `tier` is in the order taken, and max() keeps the first of equals
    while left and len(out) < room:
        anchors = already + [means[o[2]] for o in out] or [centre]
        best = max(left, key=lambda t: min(apart(means[t[2]], p) for p in anchors))
        out.append(best)
        left.remove(best)
    return out


def main(argv=None) -> int:
    ap = argparse.ArgumentParser(prog="python -m pipeline.home_days", description=__doc__.splitlines()[0])
    ap.add_argument("--trips", default=str(paths.DEFAULT_TRIPS))
    ap.add_argument("--out", default=str(DEFAULT_OUT))
    ap.add_argument("--per-day", type=int, default=PER_DAY)
    a = ap.parse_args(argv)
    try:
        scope, _ = timeline(load_trips(Path(a.trips)))
    except ConfigError as e:
        print(f"error: {e}", file=sys.stderr)
        return 2
    except JourneyError as e:
        for p in e.problems:
            print(f"error: {p}", file=sys.stderr)
        return 1
    start, end = date.fromisoformat(scope["start"]), date.fromisoformat(scope["end"])
    n_days = (end - start).days + 1

    all_frames, links = frames()
    photographs, after_same = kept_photographs(all_frames, links)
    by_day = {}
    outside = 0
    for rank, f in photographs:
        try:
            i = (date.fromisoformat(f["day"]) - start).days
        except ValueError:
            outside += 1
            continue
        if 0 <= i < n_days:
            by_day.setdefault(i, []).append((rank, f))
        else:
            outside += 1

    days = [[] for _ in range(n_days)]
    used = no_thumb = no_palette = 0
    for i, items in sorted(by_day.items()):
        usable = []
        for rank, f in items:
            if not f["thumb"].is_file():
                no_thumb += 1
                continue
            sw = swatches(f["thumb"])
            if sw is None:
                no_palette += 1
                continue
            usable.append((rank, f["dt"] or "9", f["id"], sw))
        # Best marks first; the mark that does not fit whole gives the frames whose colours differ most.
        chosen = []
        for rank in sorted({u[0] for u in usable}):
            room = a.per_day - len(chosen)
            if room <= 0:
                break
            tier = sorted(u for u in usable if u[0] == rank)
            chosen += tier if len(tier) <= room else most_different(tier, chosen, room)
        chosen.sort(key=lambda c: (c[1], c[2]))
        days[i] = [c[3] for c in chosen]
        used += len(chosen)

    out = Path(a.out)
    out.parent.mkdir(parents=True, exist_ok=True)
    body = json.dumps({"_about": ABOUT, "days": days}, ensure_ascii=False, separators=(",", ":"))
    # one day per line, so a change in one day's marks is a one-line diff
    body = body.replace('"days":[', '"days":[\n').replace("]]],", "]]],\n").replace("[],", "[],\n")
    tmp = Path(str(out) + ".tmp")
    tmp.write_text(body + "\n", encoding="utf-8")
    json.loads(tmp.read_text(encoding="utf-8"))  # still JSON after the line breaks
    os.replace(tmp, out)

    in_semester = sum(len(v) for v in by_day.values())
    ranks = Counter(rank for items in by_day.values() for rank, _ in items)
    names = {0: "prominent", 1: "use", 2: "use after an edit", 3: "triage keep", 4: "triage edit"}
    print(f"semester: {scope['start']} to {scope['end']}, {n_days} days")
    print(f"kept photographs: {after_same} after folding copies of the same shot, {len(photographs)} after folding "
          f"look-alikes; {in_semester} taken in the semester ({outside} outside it or undated)")
    print("  by mark: " + ", ".join(f"{names[r]} {ranks[r]}" for r in sorted(ranks)))
    print(f"frames with colour written: {used} (at most {a.per_day} a day; {no_thumb} without a preview, "
          f"{no_palette} with no usable palette)")
    print(f"days with colour: {sum(1 for d in days if d)} of {n_days}")
    print(f"wrote {out}")
    return 0


if __name__ == "__main__":
    raise SystemExit(main())
