"""Pipeline entry point: python -m pipeline [options]  (or pipeline/run.sh [options]).

Stages, in order: load config -> resolve and hash -> drop exact duplicates ->
EXIF (exiftool) -> near-duplicate check -> stable ids -> time -> location ->
decode to sRGB -> palette -> renditions -> assemble -> apply review.csv ->
validate (schema + policy) -> write content.json and review.csv.

Nothing is written to content.json or review.csv unless validation passes and
every asset processed without error. A failed document is saved to
<cache-dir>/content.invalid.json for inspection.

One exception to "every asset": a photo whose palette cannot be extracted
(palette.PaletteError, e.g. a flat or two-tone image with fewer than three
distinguishable colours) is withheld rather than stopping the run. It gets no
renditions and no content.json record, and a stderr line names it and gives the
reason; the other photos are written as usual. Its palette is never padded, and
its review.csv row, if any, is kept. Any other error still fails the run.

A photo that leaves content.json (withheld, dropped from selection.csv, or dropped
as a duplicate) keeps its id: absent-ids.json beside content.json binds the id to
its archive file and sha256s (ids.py). When the photo comes back it takes back
that id, and so its review.csv marks; it never re-enters as a new candidate.
absent-ids.json is written before content.json, and an id that comes back leaves
it only after content.json holds it, so no crash between the writes unbinds an id.
A review.csv mark on an id neither file binds stops the run before anything is
read (exit 2): a registry file was lost, and the photo would otherwise come back
as a new candidate (ids.require_bound).

Clearance and renditions are bound to bytes (G1):
- people and final_confirmed hold only for the file they were marked against
  (review.csv's sha256 column). A file that changes under its id keeps the id,
  curation, wrong_version and notes; those two marks are cleared in content.json
  and review.csv, and a `cleared:` line on stderr names the id and the reason.
- renditions.sha256 in content.json records the sha256 of every rendition file,
  written in the same content.json as the photo's sha256 they were made from.
  Renditions are still written before validation, so a run that fails after
  rendering can leave newer files under an older record; the site's publish gate
  (PUBLISH=1, site/scripts/validate-content.mjs) then refuses that photo by name,
  because its files no longer hash to what content.json records.
"""

import argparse
import hashlib
import importlib
import importlib.util
import json
import os
import sys
from collections import Counter
from datetime import datetime, timezone
from pathlib import Path

from PIL import Image

from . import PIPELINE_VERSION, exif, geo, ids, palette, paths, renditions, review
from . import time as ptime
from .config import ConfigError, load_selection, load_trips
from .model import Asset
from .validate import ValidatorSetupError, make_validator, policy_errors, schema_errors

ASPECT_TOLERANCE = 0.01

# Extension point for later tasks, so they can add data without editing this
# file. A stage is pipeline/<name>.py defining
#     enrich(doc: dict, ctx: dict) -> list[str]   # returns error messages
# It may add fields to doc["photos"], doc["trips"], doc["stories"], doc["rooms"].
# Present stages run in this order after assembly and before validation;
# absent ones are skipped. ctx keys: archive, trips, assets (id -> Asset),
# renditions_dir, renditions_url, cache_dir, repo_root.
ENRICH_STAGES = ("stacks", "sky", "terrain", "conditions", "records", "journey", "segment", "stats")


def load_stages(names=ENRICH_STAGES):
    mods = []
    for name in names:
        if importlib.util.find_spec(f"{__package__}.{name}") is None:
            continue
        mod = importlib.import_module(f"{__package__}.{name}")
        if callable(getattr(mod, "enrich", None)):
            mods.append(mod)
    return mods


def run_stages(doc, ctx, modules):
    errors = []
    for mod in modules:
        for e in mod.enrich(doc, ctx) or []:
            errors.append(f"{mod.__name__}: {e}")
    return errors


def parse_args(argv):
    ap = argparse.ArgumentParser(prog="python -m pipeline", description=__doc__.splitlines()[0])
    ap.add_argument("--archive", default=str(paths.DEFAULT_ARCHIVE), help="private archive root (read-only)")
    ap.add_argument("--selection", default=str(paths.DEFAULT_SELECTION))
    ap.add_argument("--trips", default=str(paths.DEFAULT_TRIPS))
    ap.add_argument("--schema", default=str(paths.DEFAULT_SCHEMA))
    ap.add_argument("--content-out", default=str(paths.DEFAULT_CONTENT_OUT))
    ap.add_argument("--review-out", default=str(paths.DEFAULT_REVIEW_OUT))
    ap.add_argument("--renditions-dir", default=str(paths.DEFAULT_RENDITIONS_DIR))
    ap.add_argument("--renditions-url", default=paths.DEFAULT_RENDITIONS_URL)
    ap.add_argument("--widths", default=",".join(str(w) for w in paths.DEFAULT_WIDTHS))
    ap.add_argument("--cache-dir", default=str(paths.DEFAULT_CACHE_DIR))
    ap.add_argument("--renditions-config", default=str(paths.DEFAULT_RENDITIONS_CONFIG), help="per-photo extra widths")
    ap.add_argument("--watermark", choices=("off", "on"), default=os.environ.get("PHOTO_WATERMARK", "off"),
                    help="mark every rendition with the invisible watermark (pipeline/watermark.py); off until Jack says. "
                         "Also PHOTO_WATERMARK=on. Needs the key outside the repo (tools/watermark/wm keygen).")
    return ap.parse_args(argv)


def sha256_file(path: Path):
    h = hashlib.sha256()
    n = 0
    with open(path, "rb") as f:
        for chunk in iter(lambda: f.read(1 << 20), b""):
            h.update(chunk)
            n += len(chunk)
    return h.hexdigest(), n


def oriented_size(path: Path, orientation):
    with Image.open(path) as im:
        w, h = im.size
        # A decoder that has already rotated the pixels (pillow-heif for HEIC) reports orientation 1.
        if im.format == "HEIF":
            orientation = im.getexif().get(0x0112, 1)
    return (h, w) if orientation in (5, 6, 7, 8) else (w, h)


def drop_exact_duplicates(assets, log):
    seen, kept = {}, []
    for a in assets:
        if a.sha256 in seen:
            log.append(f"exact duplicate dropped: {a.sel.archive_path} (same bytes as {seen[a.sha256].sel.archive_path})")
            continue
        seen[a.sha256] = a
        kept.append(a)
    return kept


DISTINCT_FRAMES = paths.PIPELINE_DIR / "config" / "distinct-frames.json"


def load_distinct_frames(path=None) -> dict:
    """{archive_path: basis} of files the near-duplicate check must leave alone (config/distinct-frames.json):
    a new composition made from a frame, or an export whose DateTimeOriginal is an export stamp shared
    with other exports (it identifies no frame)."""
    p = Path(path or DISTINCT_FRAMES)
    if not p.is_file():
        return {}
    doc = json.loads(p.read_text(encoding="utf-8"))
    return {e["file"]: e["basis"] for e in doc.get("files", [])}


def resolve_near_duplicates(assets, log):
    """Same camera, same serial, same capture instant to the sub-second = same frame.

    Same frame and same aspect ratio (within 1%): a repeated export; keep the
    most pixels (then most bytes) and drop the rest. Same frame, different
    aspect ratio: different crops, both kept and cross-linked in same_frame_as
    so Jack can mark the wrong version in review.
    """
    groups = {}
    distinct = load_distinct_frames()
    for a in assets:
        if ptime.parse_exif_datetime(a.exif.get("dto")) is None:
            continue
        key = (a.exif.get("model"), str(a.exif.get("serial")), a.exif.get("dto"), a.exif.get("subsec"))
        if a.sel.archive_path in distinct:
            # Its own photograph (the Australia library's four-fold mirrors; the export-stamped Blue
            # Mountains files, which share one stamp): never dropped as a near-duplicate.
            log.append(f"distinct frame, not checked for near-duplicates: {a.sel.archive_path} ({distinct[a.sel.archive_path]})")
            continue
        groups.setdefault(key, []).append(a)
    dropped = set()
    for members in groups.values():
        if len(members) < 2:
            continue
        clusters = []
        for a in members:
            ratio = a.width / a.height
            for c in clusters:
                if abs(ratio / (c[0].width / c[0].height) - 1) <= ASPECT_TOLERANCE:
                    c.append(a)
                    break
            else:
                clusters.append([a])
        survivors = []
        for c in clusters:
            c.sort(key=lambda a: (a.width * a.height, a.bytes), reverse=True)
            survivors.append(c[0])
            for loser in c[1:]:
                dropped.add(id(loser))
                log.append(f"near-duplicate dropped: {loser.sel.archive_path} (same frame and crop as {c[0].sel.archive_path}, fewer pixels)")
        if len(survivors) > 1:
            for s in survivors:
                s.same_frame_as = [o for o in survivors if o is not s]
            log.append("same frame, different crops, all kept: " + "; ".join(s.sel.archive_path for s in survivors))
    return [a for a in assets if id(a) not in dropped]


def exposure_for(e: dict) -> dict:
    out = {}
    try:
        if e.get("exposure_time") is not None:
            out["shutter_s"] = float(e["exposure_time"])
        if e.get("fnumber") is not None:
            out["aperture"] = float(e["fnumber"])
        if e.get("iso") is not None:
            out["iso"] = int(e["iso"])
        if e.get("focal") is not None:
            out["focal_mm"] = float(e["focal"])
        if e.get("focal35") is not None:
            out["focal_35mm"] = float(e["focal35"])
    except (TypeError, ValueError):
        pass
    if e.get("model"):
        out["camera"] = str(e["model"]).strip()
    if e.get("lens"):
        out["lens"] = str(e["lens"]).strip()
    if "shutter_s" in out:
        out["tripod_inferred"] = out["shutter_s"] >= 0.5
    return out


def photo_dict(a: Asset) -> dict:
    p = {
        "id": a.id,
        "file": a.sel.archive_path,
        "sha256": a.sha256,
        "width": a.width,
        "height": a.height,
        "trip": a.trip,
        "place": a.sel.place,
    }
    if a.sel.title:
        p["title"] = a.sel.title
    p["time"] = a.time
    p["location"] = a.location
    if a.heading_deg is not None:
        p["heading_deg"] = round(a.heading_deg, 2)
    p["heading_source"] = a.heading_source
    p["exposure"] = exposure_for(a.exif)
    p["palette"] = a.palette
    p["curation"] = "candidate"
    p["final_confirmed"] = False
    p["renditions"] = a.renditions
    if a.same_frame_as:
        p["same_frame_as"] = sorted(o.id for o in a.same_frame_as)
    return p


def trip_dict(t, centroid) -> dict:
    d = {
        "id": t.id,
        "name": t.name,
        "sequence": t.sequence,
        "start": t.start,
        "end": t.end,
        "nights": t.nights,
        "tz": t.tz,
        "centroid": geo.centroid_latlon(centroid),
        "legs": [],
    }
    if t.base:
        d["base"] = True
    return d


def _without_stamp(doc):
    return {k: v for k, v in doc.items() if k != "generated_at"}


def main(argv=None) -> int:
    args = parse_args(argv)
    widths = [int(w) for w in args.widths.split(",") if w.strip()]
    archive = Path(args.archive).expanduser().resolve()
    content_out, review_out = Path(args.content_out), Path(args.review_out)
    renditions_dir, cache_dir = Path(args.renditions_dir), Path(args.cache_dir)

    print(f"pipeline {PIPELINE_VERSION}")
    try:
        print(f"exif backend: exiftool {exif.exiftool_version()}")
        validator = make_validator(Path(args.schema))
    except (exif.ExiftoolMissing, ValidatorSetupError) as e:
        print(f"error: {e}", file=sys.stderr)
        return 2
    if not archive.is_dir():
        print(f"error: archive not found: {archive}", file=sys.stderr)
        return 2
    try:
        trips = load_trips(Path(args.trips), archive)
        selection = load_selection(Path(args.selection), trips, archive)
        prior_review = review.read_review(review_out)
        registry = ids.load_registry(content_out)
        ids.require_bound(prior_review, registry, content_out)
    except (ConfigError, review.ReviewError, ids.RegistryError) as e:
        print(f"error: {e}", file=sys.stderr)
        return 2
    print(f"archive: {archive}")
    print(f"selection: {len(selection)} rows from {args.selection}")

    log = []
    assets = []
    for row in selection:
        p = paths.source_path(archive, row.archive_path)
        if not p.is_file():
            print(f"error: selected file not found: {row.archive_path} ({p})", file=sys.stderr)
            return 1
        assets.append(Asset(sel=row, path=p.resolve()))

    for a in assets:
        a.sha256, a.bytes = sha256_file(a.path)
    assets = drop_exact_duplicates(assets, log)

    raw = exif.read_batch([a.path for a in assets])
    for a in assets:
        rec = raw.get(str(a.path))
        if rec is None:
            a.errors.append("exiftool returned no record")
            continue
        a.exif = exif.normalise(rec)
        if a.exif.get("error"):
            a.errors.append(f"exiftool: {a.exif['error']}")
        try:
            a.width, a.height = oriented_size(a.path, a.exif.get("orientation"))
        except Exception as e:  # undecodable files are reported, not fatal mid-run
            a.errors.append(f"cannot open image: {e}")
            a.width, a.height = 1, 1
    assets = resolve_near_duplicates(assets, log)

    # Every id in review.csv is reserved too, bound or not, so that a new photo can never be given
    # another photo's id, and with it that photo's marks.
    registry.used.update(prior_review)
    returned = ids.assign_ids(assets, trips, registry)
    ptime.assign_times(assets, trips)
    try:
        ptime.apply_stated_dates(assets, trips)
    except ptime.StatedDatesError as e:
        print(f"error: {e}", file=sys.stderr)
        return 2
    centroids = geo.trip_centroids(archive, trips, {a.trip for a in assets})
    for tid, c in sorted(centroids.items()):
        print(f"centroid {tid}: median of {c['n']} GPS-bearing archive files")
    geo.assign_locations(assets, trips, centroids)
    try:
        geo.apply_manual_locations(assets, centroids)
    except geo.LocationsError as e:
        print(f"error: {e}", file=sys.stderr)
        return 2
    ptime.apply_trip_zones(assets, trips)

    try:
        extra_widths = renditions.load_extra_widths(Path(args.renditions_config))
    except ValueError as e:
        print(f"error: {e}", file=sys.stderr)
        return 2
    cache = renditions.RenditionCache(cache_dir)
    marker = None
    if args.watermark == "on":
        try:
            marker = renditions.Watermarker.from_key_file()
        except Exception as e:  # no key, no numpy: refuse rather than ship unmarked renditions by surprise
            print(f"error: --watermark on: {e}", file=sys.stderr)
            return 2
        print(f"watermark: on ({marker.tag})")
    encoded = 0
    withheld = []
    for a in assets:
        if a.errors:
            continue
        try:
            img = renditions.load_srgb(a.path)
        except Exception as e:
            a.errors.append(f"decode failed: {e}")
            continue
        a.width, a.height = img.size
        try:
            a.palette = palette.extract_palette(img)
        except palette.PaletteError as e:
            # This photo only: withheld, never padded; the run goes on for the others.
            withheld.append((a, f"palette: {e}"))
            continue
        sizes, n, hashes = renditions.write_bound_renditions(
            img, a.id, a.sha256, renditions_dir, args.renditions_url, [*widths, *extra_widths.get(a.id, [])], cache,
            marker=marker,
        )
        encoded += n
        a.renditions = {"lqip_hex": a.palette[0]["hex"], "sizes": sizes, "sha256": hashes}
        print(f"  {a.id}: {a.width}x{a.height}, {len(sizes)} widths, {n} files encoded")
    cache.save()

    for line in log:
        print(line)
    for a, why in withheld:
        print(f"withheld: {a.id} ({a.sel.archive_path}): {why}; not in content.json this run", file=sys.stderr)
    if withheld:
        gone = {id(a) for a, _ in withheld}
        assets = [a for a in assets if id(a) not in gone]
        for a in assets:
            a.same_frame_as = [o for o in a.same_frame_as if id(o) not in gone]
        print(f"withheld: {len(withheld)} photo(s) with no usable palette (listed on stderr); "
              f"{len(assets)} photo(s) go on")
        if not assets:
            print("error: every selected photo was withheld; nothing written", file=sys.stderr)
            return 1
    failed = [a for a in assets if a.errors]
    for a in failed:
        for e in a.errors:
            print(f"error: {a.sel.archive_path}: {e}", file=sys.stderr)

    trip_ids = sorted({a.trip for a in assets}, key=lambda t: trips[t].sequence)
    for tid in trip_ids:
        if tid not in centroids:
            print(f"error: trip {tid} has no GPS-bearing archive file for an area centroid", file=sys.stderr)
    if failed or any(t not in centroids for t in trip_ids):
        return 1

    photos = sorted((photo_dict(a) for a in assets), key=lambda p: (p["time"]["corrected_utc"], p["id"]))
    produced = {p["id"] for p in photos}
    returned = [a for a in returned if a.id in produced]  # not those withheld again
    for a in returned:
        print(f"returned: {a.id} ({a.sel.archive_path}) takes back its id, and its review.csv marks")
    # people and final_confirmed hold only for the bytes they were marked against (G1).
    bound_review, cleared = review.bind_clearance(photos, prior_review)
    review.apply_review(photos, bound_review)
    doc = {
        "generated_at": datetime.now(timezone.utc).replace(microsecond=0).strftime("%Y-%m-%dT%H:%M:%SZ"),
        "photos": photos,
        "trips": [trip_dict(trips[t], centroids[t]) for t in trip_ids],
        "stories": [],
        "rooms": [],
    }

    stages = load_stages()
    print(f"enrich stages: {', '.join(m.__name__.rsplit('.', 1)[-1] for m in stages) or 'none present'}")
    ctx = {
        "archive": archive,
        "trips": trips,
        "assets": {a.id: a for a in assets},
        "renditions_dir": renditions_dir,
        "renditions_url": args.renditions_url,
        "cache_dir": cache_dir,
        "repo_root": paths.REPO_ROOT,
    }
    errors = run_stages(doc, ctx, stages)
    errors += schema_errors(doc, validator) + policy_errors(doc, renditions_dir, args.renditions_url)
    if errors:
        cache_dir.mkdir(parents=True, exist_ok=True)
        bad = cache_dir / "content.invalid.json"
        bad.write_text(json.dumps(doc, indent=2, ensure_ascii=False) + "\n", encoding="utf-8")
        for e in errors:
            print(f"error: {e}", file=sys.stderr)
        print(f"validation failed with {len(errors)} error(s); nothing written; see {bad}", file=sys.stderr)
        return 1

    # The absent-id bindings go down first, including ids that came back this run; those leave the
    # file only once content.json holds them (below), so every id is bound in at least one file throughout.
    absent = ids.absent_entries(registry, produced, withheld)
    back = {a.id: registry.absent[a.id] for a in returned}
    ids.write_absent(content_out, {**back, **absent})

    try:
        previous = json.loads(content_out.read_text(encoding="utf-8"))
    except (FileNotFoundError, json.JSONDecodeError):
        previous = None
    if previous is not None and _without_stamp(previous) == _without_stamp(doc):
        doc["generated_at"] = previous.get("generated_at", doc["generated_at"])
        changed = False
    else:
        changed = True
    content_out.parent.mkdir(parents=True, exist_ok=True)
    tmp = Path(str(content_out) + ".tmp")
    tmp.write_text(json.dumps(doc, indent=2, ensure_ascii=False) + "\n", encoding="utf-8")
    os.replace(tmp, content_out)
    if back:
        ids.write_absent(content_out, absent)
    files = {p["id"]: p["file"] for p in photos}
    for pid, why in cleared:  # printed once content.json holds the cleared marks
        print(review.clearance_notice(pid, files[pid], why), file=sys.stderr)
    orphans = review.write_review(review_out, photos, bound_review, paths.REPO_ROOT, renditions_dir)

    tc = Counter(p["time"]["correction_source"] for p in photos)
    lc = Counter(p["location"]["confidence"] for p in photos)
    clock = Counter(p["time"].get("camera_clock") for p in photos)
    print(f"photos: {len(photos)}; trips: {len(doc['trips'])}")
    print(f"time correction_source: {dict(sorted(tc.items()))}; camera clock: {dict(sorted(clock.items()))}")
    print(f"location confidence: {dict(sorted(lc.items()))}")
    print(f"renditions: {encoded} files encoded this run under {renditions_dir}")
    print(f"validation: schema and policy passed")
    if cleared:
        print(f"clearance: people and final_confirmed cleared on {len(cleared)} photo(s) whose file is not the "
              f"one they were marked against ({', '.join(pid for pid, _ in cleared)}; reasons on stderr)")
    if absent:
        print(f"absent ids: {len(absent)} bound in {ids.absent_path_for(content_out)} "
              f"({', '.join(sorted(absent))}); a photo that comes back takes back its id and marks")
    print(f"wrote {content_out} ({'changed' if changed else 'unchanged'}) and {review_out}"
          + (f"; kept {orphans} review row(s) for ids no longer produced" if orphans else ""))
    return 0
