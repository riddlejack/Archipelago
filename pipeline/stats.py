"""Exposure ledger, exposure clock, histograms and the composition average (T16).

An enrich stage (build.py runs it last, after `segment`) that writes
doc["analytics"], and a CLI that prints the same object for any content.json
without running the pipeline:

    python -m pipeline.stats [--content PATH]

The analysed set is the set of photos the site shows: the display policy in
site/src/lib/content.ts (withheldReasons), mirrored in withheld_reasons() below.
A photo is in it when its curation is candidate, keep or flagship, `people` is
not friends-uncleared, and `wrong_version` is absent or false. Nothing here reads
or changes curation beyond that test; no photo is promoted. The site recomputes
the whole object from content.json's photos with the TypeScript policy and fails
its build on any disagreement (site/src/analytics/analytics.ts).

Frames. Two photos cross-linked in `same_frame_as` are two crops of one exposure.
Exposure numbers (shutter, ISO, focal length, lens, capture time) count each
frame once, represented by the first of its photos in id order; composition
counts each photo, because a crop changes what the frame shows.

Time. Only a corrected clock is read: `time.correction_source` iphone-anchor,
gps-exif or manual. A frame whose source is `none` is left off the clock and the
hour-of-day histogram and out of every time-derived ledger number, and the number
left off is recorded with the reason. Its uncorrected time is never used.

Withheld, never estimated: the coldest shoot (no weather at capture in the
content set), the highest shoot (no verified position to take an elevation at),
the camera split (camera bodies are not confirmed; the camera name is never
written here), and the shutter total when a declared stack lacks its total
exposure. Each withheld number is listed with its reason.
"""

import argparse
import json
import re
import sys
from pathlib import Path

from . import paths

SHOWN_CURATION = ("candidate", "keep", "flagship")
CORRECTED_SOURCES = ("iphone-anchor", "gps-exif", "manual")
BASIS_RULE = (
    "the photos the site shows: curation candidate, keep or flagship; people not "
    "friends-uncleared; wrong_version absent or false (site/src/lib/content.ts)"
)
LOCAL_CLOCK = re.compile(r"^\d{4}-\d{2}-\d{2}T(\d{2}):(\d{2}):(\d{2})(?:\.\d+)?(?:Z|[+-]\d{2}:\d{2})$")

# Composition groups written by pipeline/segment.py, in display order.
COMPOSITION_GROUPS = ("sky", "water", "mountain", "vegetation", "building", "road", "sand", "person", "other")
CHECK_VERDICTS = ("right", "partly-wrong", "wrong")


def withheld_reasons(p: dict) -> list:
    """Why a photo may not appear on a page; empty when it may. Mirrors content.ts."""
    out = []
    cur = p.get("curation")
    if cur == "reject":
        out.append("reject")
    elif not isinstance(cur, str) or cur not in SHOWN_CURATION:
        out.append("curation-unknown")
    if p.get("people") == "friends-uncleared":
        out.append("friends-uncleared")
    wrong = p.get("wrong_version", False)
    if wrong is not False:
        out.append("wrong-version")
    return out


def analysed(photos) -> list:
    """The analysed set, in content order."""
    return [p for p in photos if not withheld_reasons(p)]


def frames_of(photos) -> list:
    """Group photos into frames by `same_frame_as` (links to photos outside the set are ignored).

    Returns a list of frames, each a list of photos sorted by id; frames are in
    the order of their first photo in `photos`.
    """
    by_id = {p["id"]: p for p in photos}
    parent = {pid: pid for pid in by_id}

    def find(x):
        while parent[x] != x:
            parent[x] = parent[parent[x]]
            x = parent[x]
        return x

    for p in photos:
        for other in p.get("same_frame_as") or []:
            if other in by_id:
                a, b = find(p["id"]), find(other)
                if a != b:
                    parent[max(a, b)] = min(a, b)
    groups, order = {}, []
    for p in photos:
        root = find(p["id"])
        if root not in groups:
            groups[root] = []
            order.append(root)
        groups[root].append(p)
    return [sorted(groups[r], key=lambda q: q["id"]) for r in order]


def _num(x):
    return isinstance(x, (int, float)) and not isinstance(x, bool) and x == x and abs(x) != float("inf")


def local_clock(p: dict):
    """(h, m, s) of the corrected local time, or None when the clock is not corrected."""
    t = p.get("time") or {}
    if t.get("correction_source") not in CORRECTED_SOURCES:
        return None
    m = LOCAL_CLOCK.match(str(t.get("corrected_local", "")))
    if not m:
        return None
    h, mi, s = (int(g) for g in m.groups())
    if h > 23 or mi > 59 or s > 59:
        return None
    return h, mi, s


def _exclusion_reason(p: dict) -> str:
    src = (p.get("time") or {}).get("correction_source")
    if src not in CORRECTED_SOURCES:
        return f"correction_source {src}"
    return "corrected_local unreadable"


def _round(x, nd=6):
    return round(float(x), nd)


def _ledger(frames):
    reps = [f[0] for f in frames]
    entries, withheld = [], []

    entries.append({
        "id": "frames", "value": len(reps), "unit": "frames", "op": "count", "source": "exif",
        "inputs": [r["id"] for r in reps],
    })

    # Shutter-open total: a declared stack contributes its total exposure; a stack
    # without one withholds the total rather than undercounting it.
    total, missing, stacked = 0.0, [], []
    for r in reps:
        st = r.get("stack")
        if isinstance(st, dict):
            if _num(st.get("total_exposure_s")):
                total += float(st["total_exposure_s"])
                stacked.append(r["id"])
            elif _num(st.get("per_frame_shutter_s")) and isinstance(st.get("frames"), int):
                total += float(st["per_frame_shutter_s"]) * st["frames"]
                stacked.append(r["id"])
            else:
                missing.append(r["id"])
            continue
        sh = (r.get("exposure") or {}).get("shutter_s")
        if _num(sh):
            total += float(sh)
        else:
            missing.append(r["id"])
    if missing:
        withheld.append({"id": "shutter-open", "reason": "exposure-missing", "photos": missing})
    else:
        entries.append({
            "id": "shutter-open", "value": _round(total), "unit": "s", "op": "sum", "source": "exif",
            "inputs": [r["id"] for r in reps], "stacks_counted": stacked,
        })

    def extreme(eid, field, unit, pick):
        vals = [(r["exposure"][field], r["id"]) for r in reps if _num((r.get("exposure") or {}).get(field))]
        if not vals:
            withheld.append({"id": eid, "reason": "exposure-missing", "photos": [r["id"] for r in reps]})
            return
        best = pick(v for v, _ in vals)
        entries.append({
            "id": eid, "value": best, "unit": unit, "op": "max", "source": "exif",
            "inputs": sorted(i for v, i in vals if v == best),
        })

    extreme("longest-exposure", "shutter_s", "s", max)
    extreme("highest-iso", "iso", "ISO", max)

    # Latest local time: the capture furthest past noon, so 00:42 is later than 23:58.
    timed = [(r, local_clock(r)) for r in reps]
    placed = [(r, c) for r, c in timed if c is not None]
    left = [r["id"] for r, c in timed if c is None]
    if placed:
        def past_noon(c):
            h, m, s = c
            return ((h - 12) % 24) * 3600 + m * 60 + s
        best = max(past_noon(c) for _, c in placed)
        ids = sorted(r["id"] for r, c in placed if past_noon(c) == best)
        h, m, s = next(c for r, c in placed if r["id"] == ids[0])
        entries.append({
            "id": "latest-local-time", "value": f"{h:02d}:{m:02d}:{s:02d}", "unit": "local time",
            "op": "latest-past-noon", "source": "exif, corrected", "inputs": ids, "excluded": left,
        })
    else:
        withheld.append({"id": "latest-local-time", "reason": "no-corrected-clock", "photos": left})

    withheld.append({"id": "coldest-shoot", "reason": "no-weather-at-capture"})
    withheld.append({"id": "highest-shoot", "reason": "no-verified-position"})
    return {"entries": entries, "withheld": withheld}


def _clock(frames):
    included, excluded, reasons = [], [], {}
    for f in frames:
        r = f[0]
        c = local_clock(r)
        if c is None:
            why = _exclusion_reason(r)
            excluded.append({"id": r["id"], "photos": [p["id"] for p in f], "reason": why})
            reasons[why] = reasons.get(why, 0) + 1
            continue
        h, m, s = c
        included.append({
            "id": r["id"], "photos": [p["id"] for p in f],
            "local": f"{h:02d}:{m:02d}:{s:02d}", "minute": _round(h * 60 + m + s / 60, 4),
            "correction_source": r["time"]["correction_source"],
            "shutter_s": (r.get("exposure") or {}).get("shutter_s"),
        })
    included.sort(key=lambda e: (e["minute"], e["id"]))
    hours = [0] * 24
    for e in included:
        hours[int(e["minute"] // 60)] += 1
    return (
        {"included": included, "excluded": excluded, "excluded_by_reason": dict(sorted(reasons.items())),
         "arcs": [], "arcs_note": "no stack record carries its first frame's corrected time"},
        {"counts": hours, "included": len(included), "excluded": len(excluded)},
    )


def _focal(frames):
    buckets, missing = {}, []
    for f in frames:
        r = f[0]
        v = (r.get("exposure") or {}).get("focal_35mm")
        if not _num(v):
            missing.append(r["id"])
            continue
        buckets.setdefault(float(v), []).append(r["id"])
    return {
        "unit": "mm, 35 mm equivalent", "source": "exif",
        "values": [{"mm": k, "frames": len(v), "inputs": sorted(v)} for k, v in sorted(buckets.items())],
        "missing": missing,
    }


def _lens(frames):
    buckets, missing = {}, []
    for f in frames:
        r = f[0]
        v = (r.get("exposure") or {}).get("lens")
        if not isinstance(v, str) or not v.strip():
            missing.append(r["id"])
            continue
        buckets.setdefault(v.strip(), []).append(r["id"])
    rows = [{"lens": k, "frames": len(v), "inputs": sorted(v)} for k, v in buckets.items()]
    rows.sort(key=lambda x: (-x["frames"], x["lens"]))
    return {"source": "exif", "values": rows, "missing": missing}


def linear_to_hex(rgb) -> str:
    """Linear-light sRGB (0..1) to #rrggbb, rounding half up."""
    out = []
    for x in rgb:
        x = min(1.0, max(0.0, float(x)))
        v = 12.92 * x if x <= 0.0031308 else 1.055 * x ** (1 / 2.4) - 0.055
        out.append(min(255, max(0, int(v * 255 + 0.5))))
    return "#" + "".join(f"{c:02x}" for c in out)


def _group_colours(seg) -> dict:
    """Each group's colour: the mean of its pixels' linear colour, every photo weighted by its share of the group."""
    out = {}
    for g in COMPOSITION_GROUPS:
        w, acc = 0.0, [0.0, 0.0, 0.0]
        for p in seg:
            f = p["composition"].get(g)
            lin = (p["composition"].get("linear_rgb") or {}).get(g)
            if not _num(f) or f <= 0 or lin is None:
                continue
            w += f
            for k in range(3):
                acc[k] += f * lin[k]
        if w > 0:
            out[g] = linear_to_hex([a / w for a in acc])
    return out


def _composition(photos):
    seg = [p for p in photos if isinstance(p.get("composition"), dict)]
    out = {
        "weighting": "mean of per-photo pixel fractions; each photo counted once",
        "computed": "model",
        "photos_segmented": [p["id"] for p in seg],
        "photos_not_segmented": [p["id"] for p in photos if not isinstance(p.get("composition"), dict)],
    }
    if not seg:
        return out
    models = sorted({p["composition"].get("model") for p in seg})
    if len(models) != 1:
        raise ValueError(f"composition from more than one model: {models}")
    out["model"] = models[0]
    unavailable = sorted({u for p in seg for u in p["composition"].get("unavailable", [])})
    out["unavailable"] = unavailable
    means = {}
    for g in COMPOSITION_GROUPS:
        vals = [p["composition"].get(g) for p in seg]
        if not all(_num(v) for v in vals):
            raise ValueError(f"composition group {g} missing on a segmented photo")
        means[g] = _round(sum(vals) / len(vals))
    out["groups"] = means
    out["colours"] = _group_colours(seg)
    checked = [p for p in seg if isinstance(p["composition"].get("check"), dict)]
    by = {v: sum(1 for p in checked if p["composition"]["check"].get("verdict") == v) for v in CHECK_VERDICTS}
    if sum(by.values()) != len(checked):
        raise ValueError("a composition check has an unknown verdict")
    out["check"] = {
        "checked": [p["id"] for p in checked],
        "not_checked": [p["id"] for p in seg if not isinstance(p["composition"].get("check"), dict)],
        "by_verdict": by,
        "checked_by": sorted({p["composition"]["check"].get("checked_by") for p in checked}),
        "checker": sorted({p["composition"]["check"].get("checker") for p in checked}),
        "misread": [{"id": p["id"], "verdict": p["composition"]["check"]["verdict"],
                     "note": p["composition"]["check"]["note"]}
                    for p in checked if p["composition"]["check"]["verdict"] != "right"],
    }
    return out


def compute(photos) -> dict:
    kept = analysed(photos)
    frames = frames_of(kept)
    clock, hours = _clock(frames)
    by_cur = {c: sum(1 for p in kept if p["curation"] == c) for c in SHOWN_CURATION}
    return {
        "basis": {
            "rule": BASIS_RULE,
            "photos": [p["id"] for p in kept],
            "frames": len(frames),
            "same_frame": [[p["id"] for p in f] for f in frames if len(f) > 1],
            "by_curation": by_cur,
            "left_out": len(photos) - len(kept),
        },
        "composition": _composition(kept),
        "exposure_ledger": _ledger(frames),
        "exposure_clock": clock,
        "histograms": {
            "hour_of_day": hours,
            "focal_35mm": _focal(frames),
            "lens": _lens(frames),
            "withheld": [{"id": "camera-split", "reason": "camera-bodies-unconfirmed"}],
        },
    }


def summary(a: dict) -> str:
    c = a["exposure_clock"]
    led = {e["id"]: e for e in a["exposure_ledger"]["entries"]}
    shutter = led.get("shutter-open", {}).get("value", "withheld")
    placed = sum(len(e["photos"]) for e in c["included"])
    left = sum(len(e["photos"]) for e in c["excluded"])
    return (f"stats: {len(a['basis']['photos'])} photo(s) in {a['basis']['frames']} frame(s); "
            f"clock: {placed} photo(s) placed, {left} left off ({len(c['excluded'])} frame(s): {c['excluded_by_reason']}); "
            f"shutter open {shutter} s; composition over {len(a['composition']['photos_segmented'])} photo(s)")


def enrich(doc: dict, ctx: dict) -> list:
    try:
        doc["analytics"] = compute(doc["photos"])
    except (ValueError, KeyError, TypeError) as e:
        return [str(e)]
    print(summary(doc["analytics"]))
    return []


def main(argv=None) -> int:
    ap = argparse.ArgumentParser(prog="python -m pipeline.stats", description=__doc__.splitlines()[0])
    ap.add_argument("--content", default=str(paths.DEFAULT_CONTENT_OUT), help="content.json to read")
    args = ap.parse_args(argv)
    doc = json.loads(Path(args.content).read_text(encoding="utf-8"))
    try:
        a = compute(doc["photos"])
    except (ValueError, KeyError, TypeError) as e:
        print(f"error: {e}", file=sys.stderr)
        return 1
    json.dump(a, sys.stdout, indent=2, ensure_ascii=False)
    sys.stdout.write("\n")
    return 0


if __name__ == "__main__":
    sys.exit(main())
