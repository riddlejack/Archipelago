"""False positives: read every unmarked rendition the site ships today, with a key, and count hits.

    python tools/watermark/null_test.py --out tools/watermark/results/null.json [--width 1440]

The site's renditions are unmarked until the pipeline flag is on, so they are the null set: any
"found" or "verified" here is a false alarm.
"""

import argparse
import json
import sys
from concurrent.futures import ProcessPoolExecutor
from pathlib import Path

ROOT = Path(__file__).resolve().parents[2]
sys.path.insert(0, str(ROOT))
from pipeline import paths  # noqa: E402
from pipeline import watermark as wm  # noqa: E402

KEY = bytes.fromhex("5a" * 32)


def one(args):
    path, known = args
    d = wm.detect(path, KEY, known)
    return {"file": str(Path(path).relative_to(ROOT)), "found": bool(d.found), "sig_z": d.sig_z, "how": d.how,
            "verified": bool(d.verified)}


def main():
    ap = argparse.ArgumentParser()
    ap.add_argument("--out", required=True)
    ap.add_argument("--width", default="1440")
    ap.add_argument("--jobs", type=int, default=12)
    a = ap.parse_args()
    known = [p["id"] for p in json.loads(paths.DEFAULT_CONTENT_OUT.read_text())["photos"]]
    files = []
    for d in sorted(paths.DEFAULT_RENDITIONS_DIR.iterdir()):
        if not d.is_dir() or d.name.startswith("_"):
            continue
        cands = sorted(d.glob("*.webp"), key=lambda p: int(p.stem) if p.stem.isdigit() else 0)
        pick = [p for p in cands if p.stem == a.width] or cands[-1:]
        files += pick
    with ProcessPoolExecutor(a.jobs) as ex:
        rows = list(ex.map(one, [(str(f), known) for f in files]))
    Path(a.out).parent.mkdir(parents=True, exist_ok=True)
    Path(a.out).write_text(json.dumps(rows, indent=1))
    zs = sorted(r["sig_z"] for r in rows)
    print(f"{len(rows)} unmarked renditions: found {sum(r['found'] for r in rows)}, verified {sum(r['verified'] for r in rows)}, "
          f"sig z max {zs[-1]:.2f}, 99th pct {zs[int(len(zs) * .99) - 1]:.2f}, median {zs[len(zs) // 2]:.2f}")
    for r in rows:
        if r["found"] or r["verified"]:
            print("  HIT", r)


if __name__ == "__main__":
    main()
