"""The afternoon sky (High places room, the ground behind the frames of 27 April 2025 at Hallstatt): the record
the room's sky ground is drawn from.

CLI, not an enrich stage (it reads Jack's Lightroom exports, which are not in git; its output is committed):

    PIPELINE_MODULE=pipeline.high_places_evening pipeline/run.sh build

Needs numpy and Pillow (pipeline/requirements-register.txt pins numpy; requirements.txt does not). It types no
time and no coordinate: the frames are the content set's own photographs of the trip `hallstatt-apr` taken on
the afternoon of 27 April 2025 (their times are the content set's, on the offset Jack confirmed); the place is
those photographs' own (the trip's GPS centroid: none of the camera's frames carries GPS) at the lake's level
(the climb record's).

What it writes, site/src/atmosphere/records/generated/high-places/evening.json:

* frames: each frame's instant and where the sun stood then (Astronomy Engine): geometric altitude of its
  centre, apparent altitude with standard refraction, azimuth.
* sun: the same a row a minute, from the first frame to after civil dusk, and the evening's events.
* sky: the sky's own colour in four of the frames (the camera's unedited JPEG of each), high, middle and low
  in the frame. A box says where to measure (fractions of the frame, chosen by eye on the frame); what is
  measured is the median of the bluer half of the box's pixels, so a cloud inside a box is left out.
* last_light: the colour of the sunlit rock in the alpenglow frame (the last sunlight of that evening).

Real: the instants, the sun's place, the colours in the frames. Not here: how the page spreads them (the
sun's glow, how pale the colours are taken, where the sun stands in the window); that is drawn, and
site/src/pages/photography/high-places/_evening.ts says so.
"""

import argparse
import json
import re
import sys
from datetime import datetime, timedelta, timezone
from pathlib import Path

import astronomy
import numpy as np
from PIL import Image

from . import paths, terrain

OUT = paths.REPO_ROOT / "site" / "src" / "atmosphere" / "records" / "generated" / "high-places" / "evening.json"
CLIMB = paths.REPO_ROOT / "site" / "src" / "atmosphere" / "records" / "generated" / "high-places" / "climb.json"
TRIP = "hallstatt-apr"
DAY = "2025-04-27"
# local hours between which a frame of that day belongs to the afternoon (the night frame is after midnight)
HOURS = (12, 21)
STEP_S = 60
# the table runs until the sun is this far down (the dusk scene takes the sky over at 4.6 degrees down and has it
# 6.7 down by the time it fills the window)
UNTIL_GEO = -9.0
# Where the sky is measured in each frame: left, top, right, bottom as fractions of the frame. Chosen by eye on
# the frame: they say where to measure, not what the colour is.
SKY_BOXES = {
    "DSC_7251_camera.jpg": {"high": [0.01, 0.01, 0.12, 0.07], "low": [0.01, 0.08, 0.10, 0.14]},
    "DSC_7279_camera.jpg": {"high": [0.02, 0.02, 0.40, 0.08], "mid": [0.05, 0.14, 0.35, 0.22], "low": [0.22, 0.25, 0.36, 0.31]},
    "DSC_7330-HDR_camera.jpg": {"high": [0.05, 0.02, 0.60, 0.08], "mid": [0.25, 0.22, 0.65, 0.30], "low": [0.42, 0.40, 0.56, 0.45]},
    "DSC_7365_camera.jpg": {"high": [0.30, 0.02, 0.70, 0.06], "mid": [0.30, 0.18, 0.60, 0.22], "low": [0.50, 0.27, 0.60, 0.30]},
}
# The last sunlight, on the wall across the lake in the alpenglow frame (the box the climb's record measures too).
LAST_LIGHT = ("DSC_7365_camera.jpg", [0.15, 0.42, 0.22, 0.47])


class EveningError(Exception):
    pass


def _atime(dt: datetime):
    d = dt.astimezone(timezone.utc)
    return astronomy.Time.Make(d.year, d.month, d.day, d.hour, d.minute, d.second + d.microsecond / 1e6)


def _from_atime(t) -> datetime:
    return datetime.fromisoformat(str(t).replace("Z", "+00:00"))


def sun_at(dt: datetime, obs):
    """(geometric altitude of the sun's centre, apparent altitude with standard refraction, azimuth), degrees."""
    t = _atime(dt)
    eq = astronomy.Equator(astronomy.Body.Sun, t, obs, True, True)
    geo = astronomy.Horizon(t, obs, eq.ra, eq.dec, astronomy.Refraction.Airless)
    app = astronomy.Horizon(t, obs, eq.ra, eq.dec, astronomy.Refraction.Normal)
    return geo.altitude, app.altitude, geo.azimuth


def _utc(s: str) -> datetime:
    return datetime.fromisoformat(s.replace("Z", "+00:00")).astimezone(timezone.utc)


def sky_colour(path: Path, box):
    """The sky's colour in a box of a frame: the median, per channel, of the bluer half of its pixels (blue less
    red), on a quarter-size copy. Returns (rgb, share of the box kept)."""
    with Image.open(path) as im:
        w, h = im.size
        a = np.asarray(im.convert("RGB").resize((w // 4, h // 4), Image.BOX), dtype=np.float32)
    H, W = a.shape[:2]
    x0, y0, x1, y1 = box
    b = a[int(y0 * H):int(y1 * H), int(x0 * W):int(x1 * W)].reshape(-1, 3)
    if len(b) < 200:
        raise EveningError(f"{path.name}: a box of {len(b)} pixels is too small to measure")
    blue = b[:, 2] - b[:, 0]
    keep = b[blue >= np.percentile(blue, 50)]
    return [int(round(v)) for v in np.percentile(keep, 50, axis=0)], round(len(keep) / len(b), 2)


def box_median(path: Path, box):
    """The median colour of a box of a frame, per channel, on a quarter-size copy."""
    with Image.open(path) as im:
        w, h = im.size
        a = np.asarray(im.convert("RGB").resize((w // 4, h // 4), Image.BOX), dtype=np.float32)
    H, W = a.shape[:2]
    x0, y0, x1, y1 = box
    b = a[int(y0 * H):int(y1 * H), int(x0 * W):int(x1 * W)].reshape(-1, 3)
    return [int(round(v)) for v in np.percentile(b, 50, axis=0)]


def frame_name(file):
    """The camera's name of a frame from any export of it: DSC_7251.jpg, DSC_7251_camera.jpg -> DSC_7251."""
    m = re.match(r"(DSC_\d+(?:-HDR)?)", file)
    return m.group(1) if m else file


def build(log=print):
    content = json.loads(paths.DEFAULT_CONTENT_OUT.read_text(encoding="utf-8"))
    climb = json.loads(CLIMB.read_text(encoding="utf-8"))
    photos = []
    for p in content["photos"]:
        local = p["time"].get("corrected_local") or ""
        if p["trip"] != TRIP or not local.startswith(DAY) or p["time"].get("correction_source") != "manual":
            continue
        hour = int(local[11:13])
        if HOURS[0] <= hour < HOURS[1]:
            photos.append(p)
    photos.sort(key=lambda p: p["time"]["corrected_utc"])
    if len(photos) < 4:
        raise EveningError(f"only {len(photos)} frames of the afternoon of {DAY} are in the content set")
    places = {(p["location"]["lat"], p["location"]["lon"]) for p in photos}
    if len(places) != 1:
        raise EveningError(f"the afternoon's frames are in {len(places)} places; one sun table will not do")
    lat, lon = places.pop()
    height = float(climb["lake"]["level_m"])
    obs = astronomy.Observer(lat, lon, height)
    local = lambda d: (d + timedelta(hours=2)).strftime("%H:%M:%S")

    frames = []
    for p in photos:
        t = _utc(p["time"]["corrected_utc"])
        geo, app, az = sun_at(t, obs)
        frames.append({
            "id": p["id"], "file": Path(p["file"]).name, "utc": t.strftime("%Y-%m-%dT%H:%M:%SZ"), "local": local(t),
            "sun": {"geometric_alt_deg": round(geo, 2), "apparent_alt_deg": round(app, 2), "az_deg": round(az, 1)},
        })
        log(f"evening: {Path(p['file']).name} {local(t)} sun {geo:.2f} up on bearing {az:.1f}")

    t0 = _utc(frames[0]["utc"])
    rows, t = [], t0
    while True:
        geo, app, az = sun_at(t, obs)
        rows += [int(round((t - t0).total_seconds())), int(round(geo * 100)), int(round(app * 100)), int(round(az * 100))]
        if geo <= UNTIL_GEO:
            break
        t += timedelta(seconds=STEP_S)
    t_end = t
    ev = {}
    sets = astronomy.SearchRiseSet(astronomy.Body.Sun, obs, astronomy.Direction.Set, _atime(t0), 1)
    if sets is None:
        raise EveningError("no sunset that evening")
    ev["sunset"] = _from_atime(sets)
    hit = astronomy.SearchAltitude(astronomy.Body.Sun, obs, astronomy.Direction.Set, _atime(t0), 1, -6.0)
    if hit is None:
        raise EveningError("the sun does not reach civil dusk that night")
    ev["civil_dusk"] = _from_atime(hit)

    # the sky is measured on the camera's unedited JPEG of a frame, whichever export of that frame the content set
    # shows (Jack's edits of November 27 replaced DSC_7251's and DSC_7365's), so a frame is found by its camera name
    by_frame = {frame_name(f["file"]): f for f in frames}
    by_file = {name: by_frame[frame_name(name)] for name in [*SKY_BOXES, LAST_LIGHT[0]] if frame_name(name) in by_frame}
    # A sky frame no room shows any more (DSC_7330-HDR: Jack's cut mark of November 9, applied November 27) keeps its
    # instant from the last record, so the sky ground goes on measuring its sky; its sun is worked out again from it.
    last = json.loads(OUT.read_text(encoding="utf-8")) if OUT.is_file() else {}
    for f in (last.get("sky") or {}).get("frames", []):
        name = f["file"]
        if name in SKY_BOXES and name not in by_file:
            h, m, s = (int(x) for x in f["local"].split(":"))
            t = datetime.fromisoformat(DAY).replace(hour=h, minute=m, second=s, tzinfo=timezone.utc) - timedelta(hours=2)
            by_file[name] = {"id": f["id"], "local": f["local"], "sun": {"geometric_alt_deg": round(sun_at(t, obs)[0], 2)},
                             "carried": "not in the content set; its instant carried over from the last record"}
            log(f"evening: {name} is not in the content set; its instant {f['local']} carried over from the last record")
    sky = []
    for name, boxes in SKY_BOXES.items():
        if name not in by_file:
            raise EveningError(f"{name} is not one of the afternoon's frames in the content set")
        path = paths.DEFAULT_EXPORTS / TRIP / name
        if not path.is_file():
            raise EveningError(f"{path} is not on this machine")
        entry = {"file": name, "id": by_file[name]["id"], "sha256": terrain.sha256_file(path)[:16], "local": by_file[name]["local"],
                 "sun_geometric_alt_deg": by_file[name]["sun"]["geometric_alt_deg"],
                 **({"carried": by_file[name]["carried"]} if "carried" in by_file[name] else {}), "boxes": {}}
        for where, box in boxes.items():
            rgb, kept = sky_colour(path, box)
            entry["boxes"][where] = {"box": box, "rgb": rgb, "kept": kept}
        sky.append(entry)
        log(f"evening: {name} sky " + ", ".join(f"{k} {v['rgb']}" for k, v in entry["boxes"].items()))

    light_path = paths.DEFAULT_EXPORTS / TRIP / LAST_LIGHT[0]
    last_light = {"file": LAST_LIGHT[0], "local": by_file[LAST_LIGHT[0]]["local"], "box": LAST_LIGHT[1], "rgb": box_median(light_path, LAST_LIGHT[1]),
                  "meaning": "the sunlit rock of the wall across the lake: the colour of the last sunlight (the median of the box, per channel)"}
    log(f"evening: last light {last_light['rgb']}")

    doc = {
        "$comment": "The afternoon of 27 April 2025 at Hallstatt, for the High places room's sky ground. Written by pipeline/high_places_evening.py; do not edit by hand.",
        "room": "high-places",
        "place": {"lat": lat, "lon": lon, "height_m": round(height, 1),
                  "meaning": "the afternoon's frames carry no GPS: the trip's GPS centroid (the content set's place for them, to about half a mile), at the lake's level"},
        "engine": f"Astronomy Engine {getattr(astronomy, '__version__', '')}".strip(),
        "zone": "CEST (UTC+2)",
        "utc_offset_hours": 2,
        "frames_from": f"content.json: the photographs of {TRIP} taken on {DAY} between {HOURS[0]}:00 and {HOURS[1]}:00 local, on the camera offset Jack confirmed",
        "frames": frames,
        "sun": {
            "start_utc": t0.strftime("%Y-%m-%dT%H:%M:%SZ"),
            "end_utc": t_end.strftime("%Y-%m-%dT%H:%M:%SZ"),
            "step_s": STEP_S,
            "events_local": {k: local(v) for k, v in ev.items()},
            "events_meaning": "sunset: the upper limb on a flat horizon, with refraction; civil dusk: the centre 6 degrees down",
            "encoding": "flat integers, four per row: seconds after start_utc, the geometric altitude of the sun's centre x 100, its apparent altitude (standard refraction) x 100, its azimuth x 100; degrees",
            "rows": len(rows) // 4,
            "data": rows,
        },
        "sky": {
            "method": "sRGB, per channel: the median of the bluer half (blue less red) of each box's pixels, on a quarter-size copy of the camera's own unedited JPEG; a box is left, top, right, bottom as fractions of the frame, chosen by eye; `kept` is the share of the box measured",
            "frames": sky,
        },
        "last_light": last_light,
        "sources": [
            {"name": "Astronomy Engine", "url": "https://github.com/cosinekitty/astronomy", "licence": "MIT", "use": "the sun's altitude and azimuth"},
            {"name": "Jack Riddle's photographs", "use": "the frames' instants (EXIF, on the confirmed offset) and the sky's colours"},
        ],
    }
    data = _compact(doc, {"data", "box", "rgb"})
    if OUT.is_file() and OUT.read_bytes() == data:
        log(f"evening: {OUT.name} unchanged ({len(data)} bytes)")
        return
    OUT.parent.mkdir(parents=True, exist_ok=True)
    terrain._atomic_write_bytes(OUT, data)
    log(f"evening: {OUT.name} written ({len(data)} bytes)")


def _compact(doc, keys) -> bytes:
    """indent 2, but the arrays named by `keys` on one line each."""
    marks = {}

    def swap(node, trail=()):
        if isinstance(node, dict):
            return {k: swap(v, trail + (k,)) for k, v in node.items()}
        if isinstance(node, list) and trail and trail[-1] in keys:
            tag = f"@@{len(marks)}@@"
            marks[tag] = json.dumps(node, separators=(",", ":"), ensure_ascii=False)
            return tag
        if isinstance(node, list):
            return [swap(v, trail) for v in node]
        return node

    text = json.dumps(swap(doc), indent=2, ensure_ascii=False)
    for tag, val in marks.items():
        text = text.replace(f'"{tag}"', val, 1)
    json.loads(text)
    return (text + "\n").encode("utf-8")


def main(argv=None):
    ap = argparse.ArgumentParser(prog="pipeline.high_places_evening", description=__doc__.split("\n\n")[0])
    ap.add_argument("command", choices=["build"])
    ap.parse_args(argv)
    try:
        build()
    except (EveningError, terrain.TerrainError) as e:
        print(f"evening: {e}", file=sys.stderr)
        return 1
    return 0


if __name__ == "__main__":
    sys.exit(main())
