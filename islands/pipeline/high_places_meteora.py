"""Meteora's haze and its ground (High places room, pieces 3 and 4): the records they are drawn from.

CLI, not an enrich stage:

    PIPELINE_MODULE=pipeline.high_places_meteora pipeline/run.sh          from the cache, or fetched once
    PIPELINE_MODULE=pipeline.high_places_meteora pipeline/run.sh --print  also print what it read

Writes site/src/atmosphere/records/generated/high-places/meteora.json (committed):

* `hours`: the modelled air over the viewpoint (39.7226 N 21.6348 E, where Jack's phone placed him) at 15:00,
  16:00 and 17:00 EEST on 4 May 2025; the camera frames run from 15:58 to 17:17. Open-Meteo's archive of the
  ECMWF IFS model, hourly values, not interpolated: 2 m air temperature and relative humidity, cloud cover in
  all and at low, middle and high levels, wind at 10 m and at 100 m (m/s, and the bearing it blows from).
  Modelled for a grid cell, not measured on the rock. The archive carries no visibility for this model
  (`visibility_m` is null in every hour), so the page speaks of humidity and cloud.
* `mean`: the three hours together: plain means, and for each wind the mean of its vectors (so an hour of light
  air from the north does not turn two hours of south-easterly). `shadow_cloud_pct` is low plus middle cloud,
  the levels that throw a shadow with an edge; the page draws that share of the ground in shadow, drifting where
  the 100 m wind blew. The page sets the haze's density from `rh_pct`.
* `sun`: where the sun stood at 16:30 EEST (Astronomy Engine; computed, not a record): the haze is lit from
  that side.
* `colours.haze`: the blues the haze is drawn in, each the mean in linear light of a hand-set box of a frame
  (fractions of the frame, read off the frame; written beside each): the far, middle and near ridges and the
  lit air in the valley of DSC_7805, and the sky of DSC_7821 high and at the horizon, with its far ridge.
* `colours.lake`: the dark the passage rises from: the water of February's boat frame (the middle of its
  pixels by luminance), as the water ground's record has it.
* `colours.valley`: the brightest sixth, the middle and the darkest fifth of the plain in DSC_7799 and of the
  valley in DSC_7783 (the camera's own JPEGs). The brightest is the sunlit ground; the darkest is shade and
  dark surfaces together, so it is kept as a hue for the cloud shadow, not as a depth.
* `photos`: for each photograph of Meteora's rows, the colours down its left and right edges
  (pipeline/edge_colours.py's own edge(): a fifth of the width, blurred down the height, twelve OKLCH stops).

Everything under `colours` and `photos` is derived from the photographs' pixels (the 960 px and 480 px
renditions): regenerate when an edit lands. The page (site/src/pages/lab/_high-places-haze.ts,
_high-places-shadow.ts) maps these to its picture: the mapping lives in the page.
"""

import argparse
import json
import math
import sys
from datetime import datetime, timezone
from zoneinfo import ZoneInfo

import astronomy
from PIL import Image

from . import conditions, paths
from .edge_colours import STOPS, STRIP, _lin, _oklch, edge

VIEWPOINT = (39.7226, 21.6348)
TZ = ZoneInfo("Europe/Athens")
HOURS = [datetime(2025, 5, 4, h, 0, tzinfo=TZ) for h in (15, 16, 17)]
SUN_AT = datetime(2025, 5, 4, 16, 30, tzinfo=TZ)
EXTRA = ("relative_humidity_2m", "dew_point_2m", "cloud_cover", "cloud_cover_low", "cloud_cover_mid",
         "cloud_cover_high", "wind_speed_100m", "wind_direction_100m", "visibility")

# Meteora's rows (site/src/pages/photography/high-places/_room.ts, PHOTO), in the page's order.
PHOTOS = {
    "athens-meteora-20250504-002": "meteoraOpener",  # DSC_7821
    "athens-meteora-20250504-006": "hazeRidge",  # DSC_7805
    "athens-meteora-20250504-007": "rockTall",  # DSC_7832
    "athens-meteora-20250504-001": "landscape",  # DSC_7817
    "athens-meteora-20250504-005": "d7799",  # DSC_7799, the camera's JPEG
    "athens-meteora-20250504-004": "d7796",  # DSC_7796, the camera's JPEG
    "athens-meteora-20250504-003": "d7783",  # DSC_7783, the camera's JPEG
    "athens-meteora-20250504-008": "jackMeteora",  # IMG_1978
}

# The haze's blues: boxes [x0, y0, x1, y1] as fractions of the frame, set by hand after looking at each.
HAZE = {
    "DSC_7805": ("athens-meteora-20250504-006", {
        "ridge_far": [0.56, 0.15, 0.78, 0.20],
        "ridge_mid": [0.60, 0.20, 0.85, 0.30],
        "ridge_near": [0.00, 0.22, 0.30, 0.40],
        "valley_air": [0.40, 0.33, 0.60, 0.44],
    }),
    "DSC_7821": ("athens-meteora-20250504-002", {
        "sky_high": [0.00, 0.00, 0.30, 0.12],
        "sky_horizon": [0.30, 0.20, 0.60, 0.26],
        "ridge_far": [0.60, 0.27, 0.90, 0.36],
    }),
}
LAKE = ("hallstatt-feb-20250224-004", [0.0, 0.25, 1.0, 1.0])  # DSC_8740, the boat: its water
# Jack cut the boat from the rooms on November 27, 2026; its water stays the lake's measure (read from its 480 px
# rendition, which stays on disk; meteora.json was not rewritten for the cut).
VALLEY = {
    "DSC_7799": ("athens-meteora-20250504-005", [0.38, 0.53, 0.85, 0.74]),  # the plain
    "DSC_7783": ("athens-meteora-20250504-003", [0.20, 0.55, 0.60, 0.64]),  # the far valley, between the rocks
}

OUT = paths.REPO_ROOT / "site" / "src" / "atmosphere" / "records" / "generated" / "high-places" / "meteora.json"
_LUT = [_lin(v) for v in range(256)]


def _rendition(pid: str, width: int) -> Image.Image:
    return Image.open(paths.DEFAULT_RENDITIONS_DIR / pid / f"{width}.webp").convert("RGB")


def _crop(img: Image.Image, box) -> Image.Image:
    w, h = img.size
    x0, y0, x1, y1 = box
    return img.crop((round(x0 * w), round(y0 * h), max(round(x0 * w) + 2, round(x1 * w)), max(round(y0 * h) + 2, round(y1 * h))))


def box_mean(img: Image.Image, box) -> list:
    """The box's mean colour in linear light, as OKLCH."""
    raw = _crop(img, box).tobytes()
    n = len(raw) // 3
    return _oklch(*(sum(_LUT[v] for v in raw[k::3]) / n for k in range(3)))


def bands(img: Image.Image, box) -> dict:
    """Light, middle and dark of the box: means in linear light over luminance bands of its pixels."""
    raw = _crop(img, box).tobytes()
    rgb = [(_LUT[raw[i]], _LUT[raw[i + 1]], _LUT[raw[i + 2]]) for i in range(0, len(raw), 3)]
    rgb.sort(key=lambda c: 0.2126 * c[0] + 0.7152 * c[1] + 0.0722 * c[2])
    n = len(rgb)

    def mean(a, b):
        part = rgb[int(a * n):max(int(a * n) + 1, int(b * n))]
        return _oklch(*(sum(c[k] for c in part) / len(part) for k in range(3)))

    return {"light": mean(5 / 6, 0.99), "mid": mean(0.35, 0.65), "dark": mean(0.02, 0.2)}


def hour_record(rec: dict, at: datetime) -> dict:
    """The model's values for the hour `at` (local)."""
    h = rec["response"]["hourly"]
    utc = at.astimezone(timezone.utc)
    i = h["time"].index(utc.strftime("%Y-%m-%dT%H:00"))
    return {
        "local": at.strftime("%Y-%m-%dT%H:%M%z"),
        "zone": at.tzname(),
        "utc": utc.strftime("%Y-%m-%dT%H:%MZ"),
        "temp_c": h["temperature_2m"][i],
        "rh_pct": h["relative_humidity_2m"][i],
        "dew_point_c": h["dew_point_2m"][i],
        "cloud_pct": h["cloud_cover"][i],
        "cloud_low_pct": h["cloud_cover_low"][i],
        "cloud_mid_pct": h["cloud_cover_mid"][i],
        "cloud_high_pct": h["cloud_cover_high"][i],
        "wind10_ms": h["wind_speed_10m"][i],
        "wind10_from_deg": h["wind_direction_10m"][i],
        "wind10_from": conditions.compass(h["wind_direction_10m"][i]),
        "wind100_ms": h["wind_speed_100m"][i],
        "wind100_from_deg": h["wind_direction_100m"][i],
        "wind100_from": conditions.compass(h["wind_direction_100m"][i]),
        "visibility_m": h["visibility"][i],
    }


def vector_mean(hours: list, speed: str, bearing: str) -> dict:
    """The mean of the winds as vectors: speed, the bearing it blows from, and where it blows to (east, north)."""
    e = sum(-x[speed] * math.sin(math.radians(x[bearing])) for x in hours) / len(hours)
    n = sum(-x[speed] * math.cos(math.radians(x[bearing])) for x in hours) / len(hours)
    frm = (math.degrees(math.atan2(-e, -n)) + 360) % 360
    return {"ms": round(math.hypot(e, n), 3), "from_deg": round(frm, 1), "from": conditions.compass(frm),
            "to_east_ms": round(e, 3), "to_north_ms": round(n, 3)}


def sun_place(at: datetime) -> dict:
    t = conditions._atime(at)
    obs = astronomy.Observer(VIEWPOINT[0], VIEWPOINT[1], 0)
    eq = astronomy.Equator(astronomy.Body.Sun, t, obs, True, True)
    hor = astronomy.Horizon(t, obs, eq.ra, eq.dec, astronomy.Refraction.Normal)
    return {"local": at.strftime("%Y-%m-%dT%H:%M%z"), "azimuth_deg": round(hor.azimuth, 1), "altitude_deg": round(hor.altitude, 1),
            "towards": conditions.compass(hor.azimuth), "source": conditions.ASTRONOMY["name"]}


def main(argv=None) -> int:
    ap = argparse.ArgumentParser(description=__doc__.split("\n\n")[0])
    ap.add_argument("--print", action="store_true", dest="show")
    a = ap.parse_args(argv)

    rec = conditions.fetch_weather(*VIEWPOINT, "2025-05-04", "2025-05-04", extra=EXTRA)
    hours = [hour_record(rec, at) for at in HOURS]
    mean = lambda k: round(sum(x[k] for x in hours) / len(hours), 1)  # noqa: E731
    r = rec["response"]
    summary = {
        "temp_c": mean("temp_c"),
        "rh_pct": mean("rh_pct"),
        "cloud_pct": mean("cloud_pct"),
        "cloud_low_pct": mean("cloud_low_pct"),
        "cloud_mid_pct": mean("cloud_mid_pct"),
        "cloud_high_pct": mean("cloud_high_pct"),
        "shadow_cloud_pct": round(sum(x["cloud_low_pct"] + x["cloud_mid_pct"] for x in hours) / len(hours), 1),
        "wind10": vector_mean(hours, "wind10_ms", "wind10_from_deg"),
        "wind100": vector_mean(hours, "wind100_ms", "wind100_from_deg"),
        "visibility_m": None,
    }

    haze = {}
    for frame, (pid, boxes) in HAZE.items():
        img = _rendition(pid, 960)
        haze[frame] = {"photo": pid, **{name: {"box": box, "oklch": box_mean(img, box)} for name, box in boxes.items()}}
    lake_img = _rendition(LAKE[0], 480)
    lake = {"photo": LAKE[0], "frame": "DSC_8740", "box": LAKE[1], **bands(lake_img, LAKE[1])}
    valley = {frame: {"photo": pid, "box": box, **bands(_rendition(pid, 960), box)} for frame, (pid, box) in VALLEY.items()}

    content = json.loads(paths.DEFAULT_CONTENT_OUT.read_text(encoding="utf-8"))
    known = {p["id"] for p in content["photos"]}
    photos = {}
    for pid, name in PHOTOS.items():
        if pid not in known:
            print(f"meteora: {pid} ({name}) is not in content.json; left out", file=sys.stderr)
            continue
        img = _rendition(pid, 480)
        photos[pid] = {"name": name, "left": edge(img, "left"), "right": edge(img, "right")}

    doc = {
        "$comment": "Written by pipeline/high_places_meteora.py; do not edit by hand.",
        "room": "high-places",
        "place": {"lat": VIEWPOINT[0], "lon": VIEWPOINT[1],
                  "from": "the Meteora viewpoint by Jack's phone (docs/photography-run/rooms/mountains.md)"},
        "weather": {
            "what": "modelled, not measured: hourly values of the ECMWF IFS model for a grid cell, as archived by Open-Meteo",
            "source": {k: conditions.OPEN_METEO[k] for k in ("name", "api", "doi_url", "licence_short", "licence_url", "notice")},
            "units": "temperature and dew point deg C at 2 m; relative humidity and cloud cover per cent; wind m/s, "
                     "bearing in degrees it blows from; visibility m (not carried by this archive: null)",
            "grid": {"lat": r["latitude"], "lon": r["longitude"], "elevation_m": r.get("elevation")},
            "request": {"url": rec["url"], "fetched_at": rec["fetched_at"], "sha256": rec["sha256"]},
        },
        "hours": hours,
        "mean": summary,
        "sun": sun_place(SUN_AT),
        "colours": {
            "units": "OKLCH [L, C, h]; each the mean in linear light of its box, a fraction of the frame [x0, y0, x1, y1]",
            "from": "the 960 px renditions (the lake and the edges: 480 px)",
            "haze": haze,
            "lake": lake,
            "valley": valley,
            "edges": {"stops": STOPS, "strip": STRIP, "units": "OKLCH [L, C, h]; stops evenly spaced from the top"},
        },
        "photos": photos,
    }
    OUT.parent.mkdir(parents=True, exist_ok=True)
    OUT.write_text(json.dumps(doc, separators=(",", ":"), ensure_ascii=False) + "\n", encoding="utf-8")
    print(f"meteora: {len(hours)} hours, {len(photos)} photographs -> {OUT.relative_to(paths.REPO_ROOT)}")
    if a.show:
        for x in hours:
            print(f"  {x['local']} {x['zone']}: air {x['temp_c']} C, humidity {x['rh_pct']}%, cloud {x['cloud_pct']}% "
                  f"(low {x['cloud_low_pct']}, mid {x['cloud_mid_pct']}, high {x['cloud_high_pct']}), "
                  f"wind 10 m {x['wind10_ms']} m/s from {x['wind10_from_deg']} ({x['wind10_from']}), "
                  f"100 m {x['wind100_ms']} m/s from {x['wind100_from_deg']} ({x['wind100_from']}), visibility {x['visibility_m']}")
        print(f"  mean: {json.dumps(summary)}")
        print(f"  sun: {json.dumps(doc['sun'])}")
        for frame, v in haze.items():
            for k, c in v.items():
                if k != "photo":
                    print(f"  {frame} {k}: {c['oklch']}")
        print(f"  lake: {lake['mid']}  valley: " + ", ".join(f"{k} light {v['light']} dark {v['dark']}" for k, v in valley.items()))
    return 0


if __name__ == "__main__":
    sys.exit(main())
