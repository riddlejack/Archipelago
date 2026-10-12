#!/usr/bin/env python3
"""Suggested people marks for the photographs a publish build would refuse (October 12, 2026, islands-ship-r7).

    python3 tools/curation/people-suggest.py

A publish build (PUBLISH=1) refuses any photograph a page shows whose `people` value is unset (site/src/lib/content.ts,
blockingPublish). This reads each such photograph's largest WebP rendition with Apple's Vision framework on this Mac
(tools/curation/people-detect.swift: people and faces in the whole frame and in a 3 x 3 grid of tiles, for small
figures far off) and writes content/photography/people-suggested.json: for each, how many figures were found and a
suggestion. The suggestion is a machine's reading for Jack to confirm on the people page (tools/curation/curate.sh,
then /people); it is never a mark. Only a mark he saves on the page goes into review.csv.

Checked against the 166 photographs he had already marked: of his "No people", 71 of 73 had no figure found; of his
"Strangers", 52 of 70 had one (the rest are figures too small or too far to find); of his "Friends, cleared", 22 of 23.
So "no one found" suggests "No people", and a figure found suggests nothing: who they are is his to say.
"""
import json
import subprocess
import sys
import tempfile
from datetime import datetime, timezone
from pathlib import Path

ROOT = Path(__file__).resolve().parents[2]
CONTENT = ROOT / "content/photography/content.json"
REVIEW = ROOT / "content/photography/review.csv"
OUT = ROOT / "content/photography/people-suggested.json"
SWIFT = ROOT / "tools/curation/people-detect.swift"
CLEARED = ("none", "strangers", "friends-cleared")
SHOWN = ("candidate", "keep", "flagship")


def displayable(p: dict) -> bool:
    f = p.get("file")
    research = isinstance(f, str) and any(x.lower() == "research" for x in f.replace("\\", "/").split("/"))
    return (p.get("curation") in SHOWN and p.get("people") != "friends-uncleared"
            and p.get("wrong_version") in (None, False) and not research)


def main() -> int:
    import csv
    photos = json.loads(CONTENT.read_text())["photos"]
    marked = {r["id"]: r.get("people", "") for r in csv.DictReader(REVIEW.open())} if REVIEW.exists() else {}
    need = [p for p in photos if displayable(p) and p.get("people") not in CLEARED and not marked.get(p["id"])]
    if not need:
        print("no photograph needs a people mark")
        return 0
    paths = {}
    for p in need:
        big = max(p["renditions"]["sizes"], key=lambda s: s["w"])
        paths[p["id"]] = ROOT / "site/public" / big["webp"].lstrip("/")
    with tempfile.TemporaryDirectory() as tmp:
        exe = Path(tmp) / "detect"
        subprocess.run(["swiftc", "-O", str(SWIFT), "-o", str(exe)], check=True)
        out = subprocess.run([str(exe), *map(str, paths.values())], check=True, capture_output=True, text=True).stdout
    found = {}
    for line in out.splitlines():
        r = json.loads(line)
        pid = next(k for k, v in paths.items() if str(v) == r["path"])
        if "error" in r:
            found[pid] = {"error": r["error"], "suggest": None}
            continue
        n_whole = len(r["humans"]) + len(r["faces"])
        n_tiles = len(r["tiled"])
        found[pid] = {"figures": n_whole, "small_figures": n_tiles if not n_whole else 0,
                      "suggest": "none" if not (n_whole or n_tiles) else None}
    doc = {
        "about": "A machine's reading, not Jack's marks: Apple Vision (tools/curation/people-detect.swift) on each "
                 "photograph's largest rendition, by tools/curation/people-suggest.py. suggest 'none' where no figure "
                 "was found; null where one was (who they are is his to say). Only marks saved on the curation "
                 "page's /people view go into review.csv.",
        "made": datetime.now(timezone.utc).isoformat(timespec="seconds"),
        "photos": found,
    }
    OUT.write_text(json.dumps(doc, indent=1) + "\n")
    s = sum(1 for v in found.values() if v["suggest"] == "none")
    print(f"{len(found)} photographs: {s} with no one found (suggest No people), {len(found) - s} with figures found")
    return 0


if __name__ == "__main__":
    sys.exit(main())
