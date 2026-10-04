"""The water ground (High places room, piece 2): the records the lake's ground is drawn from.

CLI, not an enrich stage:

    PIPELINE_MODULE=pipeline.high_places_water pipeline/run.sh          from the cache, or fetched once
    PIPELINE_MODULE=pipeline.high_places_water pipeline/run.sh --print  also print the hours it read

Writes site/src/atmosphere/records/generated/high-places/water.json (committed):

* `hours`: the modelled air and wind over the lake (47.5642 N 13.6500 E, where Jack's phone placed the stack) at
  the hours of the photographs the ground lies under: 07:00 CEST on 28 April 2025 (the 68 frames were taken
  from 07:02:22) and 12:00 CET on 24 and 25 February 2025. Open-Meteo's archive of the ECMWF IFS model, hourly
  values, not interpolated: 10 m wind speed (m/s), direction (degrees it blows from), gusts, and 2 m air
  temperature. Modelled for a grid cell, not measured at the shore. The page sets the resting ripple from the
  wind; `freezing` says whether frost belongs at the ground's edges (it was above freezing at all three hours,
  so the page draws none). The day's lowest hour is kept beside each for the record.
* `photos`: for each photograph of the lake's rows: `hour`, which of those hours it was taken under (by its
  date), and, from its 480 px rendition: the colours down its left and
  right edges (pipeline/edge_colours.py's own edge(): a fifth of the width, blurred down the height, twelve
  OKLCH stops), and three colours of its water: the mean of the brightest sixth, of the middle, and of the
  darkest fifth of the pixels inside the part of the frame that is water (`water`, fractions of the frame, set
  by hand below after looking at each frame; a frame with no water gives the same three for the whole frame).
  Derived from the photographs' pixels; regenerate when an edit lands.

The page (site/src/pages/lab/_high-places-water.ts) maps these to its ground: the mapping lives in the page.
"""

import argparse
import json
import sys
from datetime import datetime, timedelta, timezone
from zoneinfo import ZoneInfo

from PIL import Image

from . import conditions, paths
from .edge_colours import STOPS, STRIP, _lin, _oklch, edge

LAKE = (47.5642, 13.6500)
TZ = ZoneInfo("Europe/Vienna")
# local hours: the hour of the stack, and midday on February's two days
HOURS = {
    "april": datetime(2025, 4, 28, 7, 0, tzinfo=TZ),
    "feb24": datetime(2025, 2, 24, 12, 0, tzinfo=TZ),
    "feb25": datetime(2025, 2, 25, 12, 0, tzinfo=TZ),
}

# The lake's rows (site/src/pages/photography/high-places/_room.ts, PHOTO), and where the water is in each
# frame: [x0, y0, x1, y1] as fractions of the frame, read off the 480 px renditions. None: no water in it.
PHOTOS = {
    "hallstatt-apr-20250428-001": ("stack", [0.0, 0.62, 1.0, 1.0]),
    "hallstatt-apr-20250428-003": ("mistVillage", [0.0, 0.82, 1.0, 1.0]),
    "hallstatt-apr-20250428-004": ("ferry", [0.0, 0.74, 1.0, 1.0]),
    "hallstatt-apr-20250428-005": ("rays", [0.0, 0.63, 1.0, 1.0]),
    "hallstatt-feb-20250225-002": ("cliff", [0.0, 0.89, 1.0, 1.0]),
    "hallstatt-feb-20250225-004": ("restaurant", None),
    "hallstatt-feb-20250225-003": ("slope", None),
    "hallstatt-feb-20250224-002": ("houses", [0.0, 0.94, 1.0, 1.0]),
    "hallstatt-feb-20250225-001": ("jack", [0.55, 0.72, 1.0, 1.0]),
    "hallstatt-feb-20250224-003": ("shoreline", [0.0, 0.5, 0.7, 1.0]),
    "hallstatt-feb-20250225-005": ("basin", [0.0, 0.86, 0.9, 1.0]),
    "hallstatt-feb-20250224-005": ("dusk", [0.0, 0.58, 1.0, 1.0]),
    "hallstatt-feb-20250224-004": ("boat", [0.0, 0.25, 1.0, 1.0]),
    "hallstatt-feb-20250224-006": ("platform", None),
    "hallstatt-feb-20250225-007": ("group", [0.0, 0.34, 1.0, 0.52]),
}

OUT = paths.REPO_ROOT / "site" / "src" / "atmosphere" / "records" / "generated" / "high-places" / "water.json"


def hour_record(rec: dict, at: datetime) -> dict:
    """The model's values for the hour `at` (local), and the coldest hour of that local day."""
    h = rec["response"]["hourly"]
    utc = at.astimezone(timezone.utc)
    i = h["time"].index(utc.strftime("%Y-%m-%dT%H:00"))
    day0 = at.replace(hour=0).astimezone(timezone.utc)
    idx = [k for k, t in enumerate(h["time"])
           if day0 <= datetime.fromisoformat(t).replace(tzinfo=timezone.utc) < day0 + timedelta(hours=24)]
    cold = min(idx, key=lambda k: h["temperature_2m"][k])
    cold_local = datetime.fromisoformat(h["time"][cold]).replace(tzinfo=timezone.utc).astimezone(TZ)
    r = rec["response"]
    return {
        "local": at.strftime("%Y-%m-%dT%H:%M%z"),
        "zone": at.tzname(),
        "utc": utc.strftime("%Y-%m-%dT%H:%MZ"),
        "wind_ms": h["wind_speed_10m"][i],
        "wind_from_deg": h["wind_direction_10m"][i],
        "wind_from": conditions.compass(h["wind_direction_10m"][i]),
        "gust_ms": h["wind_gusts_10m"][i],
        "temp_c": h["temperature_2m"][i],
        "freezing": h["temperature_2m"][i] < 0,
        "day_min_c": h["temperature_2m"][cold],
        "day_min_local": cold_local.strftime("%H:%M"),
        "grid": {"lat": r["latitude"], "lon": r["longitude"], "elevation_m": r.get("elevation")},
        "request": {"url": rec["url"], "fetched_at": rec["fetched_at"], "sha256": rec["sha256"]},
    }


def water_colours(img: Image.Image, box) -> dict:
    """Light, middle and dark of the water: means in linear light over luminance bands of the box's pixels."""
    w, h = img.size
    x0, y0, x1, y1 = box or [0.0, 0.0, 1.0, 1.0]
    px = img.crop((round(x0 * w), round(y0 * h), max(round(x0 * w) + 2, round(x1 * w)), max(round(y0 * h) + 2, round(y1 * h))))
    lut = [_lin(v) for v in range(256)]
    raw = px.convert("RGB").tobytes()
    rgb = [(lut[raw[i]], lut[raw[i + 1]], lut[raw[i + 2]]) for i in range(0, len(raw), 3)]
    rgb.sort(key=lambda c: 0.2126 * c[0] + 0.7152 * c[1] + 0.0722 * c[2])
    n = len(rgb)

    def mean(a, b):
        part = rgb[int(a * n):max(int(a * n) + 1, int(b * n))]
        return _oklch(*(sum(c[k] for c in part) / len(part) for k in range(3)))

    return {"light": mean(5 / 6, 0.99), "mid": mean(0.35, 0.65), "dark": mean(0.02, 0.2)}


def main(argv=None) -> int:
    ap = argparse.ArgumentParser(description=__doc__.split("\n\n")[0])
    ap.add_argument("--print", action="store_true", dest="show")
    a = ap.parse_args(argv)

    april = conditions.fetch_weather(*LAKE, "2025-04-27", "2025-04-28", extra=("wind_gusts_10m",))
    feb = conditions.fetch_weather(*LAKE, "2025-02-23", "2025-02-25", extra=("wind_gusts_10m",))
    hours = {k: hour_record(april if k == "april" else feb, at) for k, at in HOURS.items()}

    content = json.loads(paths.DEFAULT_CONTENT_OUT.read_text(encoding="utf-8"))
    by_id = {p["id"]: p for p in content["photos"]}
    photos = {}
    for pid, (name, box) in PHOTOS.items():
        p = by_id.get(pid)
        if not p:
            print(f"water: {pid} ({name}) is not in content.json; left out", file=sys.stderr)
            continue
        small = sorted(p["renditions"]["sizes"], key=lambda s: s["w"])[0]
        img = Image.open(paths.DEFAULT_RENDITIONS_DIR / small["webp"].removeprefix("/photos/")).convert("RGB")
        day = p["id"].split("-")[2]
        hour = "april" if "-apr-" in p["id"] else ("feb24" if day.endswith("24") else "feb25")
        photos[pid] = {"name": name, "hour": hour, "left": edge(img, "left"), "right": edge(img, "right"),
                       "water": box, **water_colours(img, box)}

    doc = {
        "$comment": "Written by pipeline/high_places_water.py; do not edit by hand.",
        "room": "high-places",
        "place": {"lat": LAKE[0], "lon": LAKE[1], "from": "the stack's place by Jack's phone (docs/photography-run/rooms/mountains.md)"},
        "weather": {
            "what": "modelled, not measured: hourly values of the ECMWF IFS model for a grid cell, as archived by Open-Meteo",
            "source": {k: conditions.OPEN_METEO[k] for k in ("name", "api", "doi_url", "licence_short", "licence_url", "notice")},
            "units": "wind and gusts m/s at 10 m, direction in degrees it blows from, air temperature in deg C at 2 m",
        },
        "hours": hours,
        "colours": {"stops": STOPS, "strip": STRIP, "units": "OKLCH [L, C, h]; edge stops evenly spaced from the top",
                    "from": "the 480 px renditions"},
        "photos": photos,
    }
    OUT.parent.mkdir(parents=True, exist_ok=True)
    OUT.write_text(json.dumps(doc, separators=(",", ":"), ensure_ascii=False) + "\n", encoding="utf-8")
    print(f"water: {len(hours)} hours, {len(photos)} photographs -> {OUT.relative_to(paths.REPO_ROOT)}")
    if a.show:
        for k, v in hours.items():
            print(f"  {k}: {v['local']} {v['zone']}: wind {v['wind_ms']} m/s from {v['wind_from_deg']} deg ({v['wind_from']}), "
                  f"gusts {v['gust_ms']}, air {v['temp_c']} C ({'below' if v['freezing'] else 'above'} freezing); "
                  f"day's lowest {v['day_min_c']} C at {v['day_min_local']}")
    return 0


if __name__ == "__main__":
    sys.exit(main())
