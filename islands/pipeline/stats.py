"""Exposure ledger, exposure clock, histograms and the composition average (T16).

An enrich stage (build.py runs it last, after `segment`) that writes
doc["analytics"], and a CLI that prints the same object for any content.json
without running the pipeline:

    python -m pipeline.stats [--content PATH]

The analysed set is the set of photos the site shows: the display policy in
site/src/lib/content.ts (withheldReasons), mirrored in withheld_reasons() below.
A photo is in it when its curation is candidate, keep or flagship, `people` is
not friends-uncleared, `wrong_version` is absent or false, and its `file` (when
the record has one) is a string with no path component named research (G2's
rule). Nothing here reads or changes curation beyond that test; no photo is
promoted. The site recomputes
the whole object from content.json's photos with the TypeScript policy and fails
its build on any disagreement (site/src/analytics/analytics.ts).

Frames. Two photos cross-linked in `same_frame_as` are two crops of one exposure.
Exposure numbers (shutter, ISO, focal length, lens, capture time) count each
frame once; composition counts each photo, because a crop changes what the frame
shows. A frame's value for a field is the value its photos carry; a frame none of
whose photos carries it is missing, and photos of one exposure that disagree stop
the stage (the same_frame_as link or the EXIF is wrong). A frame is named by its
first photo in id order.

Coverage. Every ledger entry, every withheld ledger number, both histograms, the
clock and the composition average carry `coverage`: {counted, of, missing}, where
`missing` lists the frames (photos, for the clock and the composition) without the
data. An extreme (longest exposure, highest ISO) over frames that do not all carry
the field is still the extreme of those that do, and says so in `coverage`; a
total over incomplete data (the time with the shutter open) is withheld with the
frames it lacks.

Time. Only a corrected clock is read: `time.correction_source` iphone-anchor,
gps-exif or manual. Each photo is placed by its own source and corrected time, never
its crop partner's. A photo whose source is anything else is left off the clock and
the hour-of-day histogram and out of every time-derived ledger number, and the
photos left off are recorded with the reason. Its uncorrected time is never used.
Crops of one exposure placed at different corrected times are left off together.

Withheld, never estimated: the coldest shoot (no weather at capture in the
content set), the highest shoot (no verified position to take an elevation at),
the camera split (camera bodies are not confirmed; the camera name is never
written here), and the shutter total when a frame lacks its shutter time or a
declared stack lacks its total exposure. Each withheld number is listed with its
reason.
"""

import argparse
import json
import re
import sys
from pathlib import Path

from . import paths
from .config import names_research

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
    """Why a photo may not appear on a page; empty when it may. Mirrors withheldReasons in
    site/src/lib/content.ts, reason for reason and in the same order.

    Since G2 that includes the photo's `file`: a path with any component named research
    (config.names_research, the pipeline's own ingest guard: NFKC, case-folded, either
    slash) is `research-folder`, and a `file` that is present but not a string is
    `file-unknown`. A record with no `file` key gets neither, as on the site.
    site/scripts/analytics.test.mjs runs both implementations on the same inputs.
    """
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
    if "file" in p:
        file = p["file"]
        if not isinstance(file, str):
            out.append("file-unknown")
        elif names_research(file):
            out.append("research-folder")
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


# Why a photo is left off the clock. Fixed strings: the page has a sentence for each.
REASON_NONE = "correction_source none"
REASON_NO_SOURCE = "correction_source missing"
REASON_UNKNOWN_SOURCE = "correction_source unknown"
REASON_UNREADABLE = "corrected_local unreadable"
REASON_CROPS_DISAGREE = "crops disagree on corrected time"


def _exclusion_reason(p: dict) -> str:
    src = (p.get("time") or {}).get("correction_source")
    if src in CORRECTED_SOURCES:
        return REASON_UNREADABLE
    if src == "none":
        return REASON_NONE
    if not isinstance(src, str) or not src:
        return REASON_NO_SOURCE
    return REASON_UNKNOWN_SOURCE


def _round(x, nd=6):
    return round(float(x), nd)


def coverage(of: int, missing: list) -> dict:
    """How much of the set a number stands on: `counted` of `of`, and which are `missing`."""
    return {"counted": of - len(missing), "of": of, "missing": list(missing)}


TEXT_FIELDS = ("lens",)


def frame_value(frame: list, field: str):
    """The frame's value for an exposure field: what its photos carry, or None when none does.

    Numbers must be finite; text is stripped and must be non-empty. Photos of one
    exposure that carry different values raise ValueError.
    """
    vals = []
    for p in frame:
        v = (p.get("exposure") or {}).get(field)
        if field in TEXT_FIELDS:
            if isinstance(v, str) and v.strip():
                vals.append((p["id"], v.strip()))
        elif _num(v):
            vals.append((p["id"], v))
    if not vals:
        return None
    if any(v != vals[0][1] for _, v in vals):
        raise ValueError(f"photos of one exposure disagree on exposure.{field}: "
                         + ", ".join(f"{i} {v!r}" for i, v in vals))
    return vals[0][1]


def frame_stack(frame: list):
    """The frame's stack record, or None; photos of one exposure with different records raise ValueError."""
    stacks = [(p["id"], p["stack"]) for p in frame if isinstance(p.get("stack"), dict)]
    if not stacks:
        return None
    if any(s != stacks[0][1] for _, s in stacks):
        raise ValueError("photos of one exposure carry different stack records: " + ", ".join(i for i, _ in stacks))
    return stacks[0][1]


def _ledger(frames, clock):
    fids = [f[0]["id"] for f in frames]
    n = len(frames)
    entries, withheld = [], []

    entries.append({
        "id": "frames", "value": n, "unit": "frames", "op": "count", "source": "exif",
        "inputs": fids, "coverage": coverage(n, []),
    })

    # Shutter-open total: a declared stack contributes its total exposure; a frame
    # without a shutter time, or a stack without its total, withholds the total
    # rather than undercounting it.
    total, missing, stacked = 0.0, [], []
    for f in frames:
        fid = f[0]["id"]
        st = frame_stack(f)
        if st is not None:
            if _num(st.get("total_exposure_s")):
                total += float(st["total_exposure_s"])
                stacked.append(fid)
            elif _num(st.get("per_frame_shutter_s")) and isinstance(st.get("frames"), int):
                total += float(st["per_frame_shutter_s"]) * st["frames"]
                stacked.append(fid)
            else:
                missing.append(fid)
            continue
        sh = frame_value(f, "shutter_s")
        if sh is None:
            missing.append(fid)
        else:
            total += float(sh)
    if missing:
        withheld.append({"id": "shutter-open", "reason": "exposure-missing", "coverage": coverage(n, missing)})
    else:
        entries.append({
            "id": "shutter-open", "value": _round(total), "unit": "s", "op": "sum", "source": "exif",
            "inputs": fids, "stacks_counted": stacked, "coverage": coverage(n, []),
        })

    def extreme(eid, field, unit):
        vals, missing = [], []
        for f in frames:
            v = frame_value(f, field)
            if v is None:
                missing.append(f[0]["id"])
            else:
                vals.append((v, f[0]["id"]))
        if not vals:
            withheld.append({"id": eid, "reason": "exposure-missing", "coverage": coverage(n, missing)})
            return
        best = max(v for v, _ in vals)
        entries.append({
            "id": eid, "value": best, "unit": unit, "op": "max", "source": "exif",
            "inputs": sorted(i for v, i in vals if v == best), "coverage": coverage(n, missing),
        })

    extreme("longest-exposure", "shutter_s", "s")
    extreme("highest-iso", "iso", "ISO")

    # Latest local time: the placed exposure furthest past noon, so 00:42 is later
    # than 23:58. Placement is the clock's, so the two cannot disagree.
    ticks = clock["included"]
    placed_frames = {e["frame"] for e in ticks}
    unplaced = [fid for fid in fids if fid not in placed_frames]
    if ticks:
        def past_noon(e):
            h, m, s = (int(x) for x in e["local"].split(":"))
            return ((h - 12) % 24) * 3600 + m * 60 + s
        best = max(past_noon(e) for e in ticks)
        top = sorted((e for e in ticks if past_noon(e) == best), key=lambda e: e["id"])
        entries.append({
            "id": "latest-local-time", "value": top[0]["local"], "unit": "local time",
            "op": "latest-past-noon", "source": "exif, corrected", "inputs": [e["id"] for e in top],
            "coverage": coverage(n, unplaced),
        })
    else:
        withheld.append({"id": "latest-local-time", "reason": "no-corrected-clock", "coverage": coverage(n, unplaced)})

    withheld.append({"id": "coldest-shoot", "reason": "no-weather-at-capture"})
    withheld.append({"id": "highest-shoot", "reason": "no-verified-position"})
    return {"entries": entries, "withheld": withheld}


def _clock(frames):
    """Ticks (one per placed exposure) and the photos left off, each photo judged by its own clock."""
    included, excluded, reasons, left_ids = [], [], {}, []
    for f in frames:
        own = [(p, local_clock(p)) for p in f]
        placed = [(p, c) for p, c in own if c is not None]
        left = [(p, _exclusion_reason(p)) for p, c in own if c is None]
        if len({c for _, c in placed}) > 1:
            left = sorted(left + [(p, REASON_CROPS_DISAGREE) for p, _ in placed], key=lambda x: x[0]["id"])
            placed = []
        if placed:
            h, m, s = placed[0][1]
            included.append({
                "id": placed[0][0]["id"], "frame": f[0]["id"], "photos": [p["id"] for p, _ in placed],
                "local": f"{h:02d}:{m:02d}:{s:02d}", "minute": _round(h * 60 + m + s / 60, 4),
                "correction_sources": sorted({p["time"]["correction_source"] for p, _ in placed}),
                "shutter_s": frame_value(f, "shutter_s"),
            })
        groups = {}
        for p, why in left:
            groups.setdefault(why, []).append(p["id"])
        for why, ids in groups.items():
            excluded.append({"id": ids[0], "frame": f[0]["id"], "photos": ids, "reason": why})
            reasons[why] = reasons.get(why, 0) + len(ids)
            left_ids.extend(ids)
    included.sort(key=lambda e: (e["minute"], e["id"]))
    hours = [0] * 24
    for e in included:
        hours[int(e["minute"] // 60)] += 1
    n_photos = sum(len(f) for f in frames)
    return (
        {"included": included, "excluded": excluded, "excluded_by_reason": dict(sorted(reasons.items())),
         "coverage": coverage(n_photos, left_ids),
         "arcs": [], "arcs_note": "no stack record carries its first frame's corrected time"},
        {"counts": hours, "exposures": len(included), "photos_left_off": len(left_ids)},
    )


def _focal(frames):
    buckets, missing = {}, []
    for f in frames:
        v = frame_value(f, "focal_35mm")
        if v is None:
            missing.append(f[0]["id"])
            continue
        buckets.setdefault(float(v), []).append(f[0]["id"])
    return {
        "unit": "mm, 35 mm equivalent", "source": "exif",
        "values": [{"mm": k, "frames": len(v), "inputs": sorted(v)} for k, v in sorted(buckets.items())],
        "coverage": coverage(len(frames), missing),
    }


def _lens(frames):
    buckets, missing = {}, []
    for f in frames:
        v = frame_value(f, "lens")
        if v is None:
            missing.append(f[0]["id"])
            continue
        buckets.setdefault(v, []).append(f[0]["id"])
    rows = [{"lens": k, "frames": len(v), "inputs": sorted(v)} for k, v in buckets.items()]
    rows.sort(key=lambda x: (-x["frames"], x["lens"]))
    return {"source": "exif", "values": rows, "coverage": coverage(len(frames), missing)}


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
    out["coverage"] = coverage(len(photos), out["photos_not_segmented"])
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
    clock, hours = _clock(frames)  # before the ledger, whose latest local time uses the clock's placement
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
        "exposure_ledger": _ledger(frames, clock),
        "exposure_clock": clock,
        "histograms": {
            "hour_of_day": hours,
            "focal_35mm": _focal(frames),
            "lens": _lens(frames),
            "withheld": [{"id": "camera-split", "reason": "camera-bodies-unconfirmed"}],
        },
    }


def gaps(a: dict) -> list:
    """One line per number that stands on less than its whole set, naming what is missing."""
    out = []
    for e in a["exposure_ledger"]["entries"] + a["exposure_ledger"]["withheld"]:
        cov = e.get("coverage")
        if cov and cov["missing"]:
            state = "withheld" if e in a["exposure_ledger"]["withheld"] else f"over {cov['counted']} of {cov['of']}"
            out.append(f"{e['id']} {state}; missing: {_named(cov)}")
    for key in ("focal_35mm", "lens"):
        cov = a["histograms"][key]["coverage"]
        if cov["missing"]:
            out.append(f"{key} over {cov['counted']} of {cov['of']}; missing: {_named(cov)}")
    return out


def _named(cov: dict) -> str:
    return f"all {cov['of']}" if cov["counted"] == 0 else ", ".join(cov["missing"])


def summary(a: dict) -> str:
    c = a["exposure_clock"]
    led = {e["id"]: e for e in a["exposure_ledger"]["entries"]}
    shutter = f"{led['shutter-open']['value']} s" if "shutter-open" in led else "withheld"
    cov = c["coverage"]
    lines = [f"stats: {len(a['basis']['photos'])} photo(s) in {a['basis']['frames']} frame(s); "
             f"clock: {cov['counted']} of {cov['of']} photo(s) placed, {len(cov['missing'])} left off "
             f"({c['excluded_by_reason']}); "
             f"shutter open {shutter}; composition over {len(a['composition']['photos_segmented'])} photo(s)"]
    lines += [f"stats: gap: {g}" for g in gaps(a)]
    return "\n".join(lines)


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
