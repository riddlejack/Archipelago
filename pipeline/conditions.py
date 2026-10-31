"""Conditions around a photograph, for the story ledgers: sunrise, the moon, air temperature and
where the camera pointed on the sky. Enrich stage (build.py runs enrich(doc, ctx)).

A story file (content/photography/stories/<id>.json) asks for conditions in its "conditions" list:

    {"id": "air-temperature", "kind": "air-temperature", "photo": "<photo id>", "at": "capture" | "first-frame",
     "place": "<words for the detail line, no digits>"}
    {"id": "sunrise", "kind": "sunrise", "photo": "<photo id>"}
    {"id": "moon", "kind": "moon", "photo": "<photo id>"}
    {"id": "pointing", "kind": "pointing", "photo": "<photo id>"}
    {"id": "kp", "kind": "kp", "photo": "<photo id>"}               GFZ Potsdam Kp, the night of the photo
    {"id": "wind", "kind": "wind", "photo": "<photo id>", "at": "capture", "place": "..."}   10 m wind
    {"id": "day-length", "kind": "day-length", "photo": "<photo id>"}  sunrise to sunset, that day
    {"id": "arctic-circle", "kind": "arctic-circle", "photo": "<photo id>"}  latitude and distance north

Every value is computed here, at build time, from the content set's corrected capture time and
location of that photo; nothing is typed. The instant is the photo's corrected_utc ("capture") or
its stack's first frame on the same clock ("first-frame"). A photo whose clock is uncorrected gets
no conditions at all: the run fails rather than compute from a clock that may be an hour out.

Outputs, one file per source so each carries one dataset and its licence, in the ledger_entry
shape site/src/components/ledger/stories.ts reads:

    content/photography/stories/data/<story>.weather.json    Open-Meteo historical weather (ECMWF IFS)
    content/photography/stories/data/<story>.astronomy.json  Astronomy Engine (sunrise, moon)
    content/photography/stories/data/<story>.pointing.json   the plate solve, HYG star names, IAU boundaries
    content/photography/stories/data/<story>.kp.json         GFZ Potsdam geomagnetic Kp index (CC BY 4.0)

Open-Meteo responses are cached in pipeline/conditions_cache/ (committed) with the URL and the
fetch time, so a rebuild reproduces the same numbers offline; delete a cached file to fetch again.
Temperatures are model values for a grid cell, adjusted by Open-Meteo to the elevation of the point,
and interpolated linearly between the two hourly values around the instant: estimated, and labelled so.
Sunrise is for a flat horizon; the mountains around a valley hide the sun for longer.
"""

import csv
import gzip
import hashlib
import io
import json
import math
import os
import urllib.parse
import urllib.request
from datetime import datetime, timedelta, timezone
from pathlib import Path
from zoneinfo import ZoneInfo

import astronomy

from . import paths

CACHE_ENV = "PHOTO_CONDITIONS_CACHE"
DEFAULT_CACHE = paths.PIPELINE_DIR / "conditions_cache"
STORIES_DIR = paths.REPO_ROOT / "content" / "photography" / "stories"
HYG_SOURCE = paths.PIPELINE_DIR / "sky_cache" / "source" / "hyg_v44.csv.gz"
SOLVES_DIR = paths.PIPELINE_DIR / "sky_cache" / "solves"
NAMED_STAR_MAG = 3.0  # named stars at least this bright count as "in frame"
USER_AGENT = "photography-site-build/0.1 (conditions stage; build-time fetch of open data)"

OPEN_METEO = {
    "name": "Open-Meteo Historical Weather API, ECMWF IFS model",
    "api": "https://archive-api.open-meteo.com/v1/archive",
    "model": "ecmwf_ifs",
    "doi_url": "https://open-meteo.com/en/docs/historical-weather-api",
    "licence": "Creative Commons Attribution 4.0 International (CC BY 4.0)",
    "licence_short": "CC BY 4.0",
    "licence_url": "https://creativecommons.org/licenses/by/4.0/",
    "notice": "Weather data by Open-Meteo.com (ECMWF IFS, CC BY 4.0)",
}
ASTRONOMY = {
    "name": f"Astronomy Engine {getattr(astronomy, '__version__', '2.1.19')}",
    "doi_url": "https://github.com/cosinekitty/astronomy",
    "licence": "MIT licence (the library; the results are computed here)",
    "licence_short": "MIT",
    "licence_url": "https://github.com/cosinekitty/astronomy/blob/master/LICENSE",
}
POINTING = {
    "name": "Plate solve (astrometry.net) with HYG v4.4 star names and IAU constellation boundaries",
    "doi_url": "https://astrometry.net/",
    "licence": "HYG database CC BY-SA 4.0; boundaries from Astronomy Engine (MIT)",
    "licence_short": "CC BY-SA 4.0",
    "licence_url": "https://creativecommons.org/licenses/by-sa/4.0/",
}

GFZ_KP = {
    "name": "Geomagnetic Kp index, GFZ German Research Centre for Geosciences (Matzka et al. 2021)",
    "api": "https://kp.gfz.de/app/json/",
    "doi_url": "https://doi.org/10.5880/Kp.0001",
    "licence": "Creative Commons Attribution 4.0 International (CC BY 4.0)",
    "licence_short": "CC BY 4.0",
    "licence_url": "https://creativecommons.org/licenses/by/4.0/",
    "notice": "Kp index from GFZ Potsdam (doi:10.5880/Kp.0001, CC BY 4.0)",
}

MONTHS = ["January", "February", "March", "April", "May", "June", "July", "August", "September", "October",
          "November", "December"]


class ConditionsError(Exception):
    pass


# --- instants and places ----------------------------------------------------------------


def _utc(s: str) -> datetime:
    return datetime.fromisoformat(s.replace("Z", "+00:00")).astimezone(timezone.utc)


def instant(photo: dict, at: str) -> datetime:
    t = photo.get("time") or {}
    if t.get("correction_source") in (None, "none"):
        raise ConditionsError(f"{photo['id']}: its clock is not corrected; no conditions are computed from it")
    if at == "capture":
        return _utc(t["corrected_utc"])
    if at == "first-frame":
        first = (photo.get("stack") or {}).get("first_frame_local")
        if not first:
            raise ConditionsError(f"{photo['id']}: no stack first_frame_local to take conditions at")
        return _utc(first)
    raise ConditionsError(f"unknown instant {at!r} (capture or first-frame)")


def place(photo: dict) -> tuple:
    loc = photo.get("location") or {}
    if loc.get("confidence") not in ("verified", "derived"):
        raise ConditionsError(f"{photo['id']}: location is {loc.get('confidence')!r}; conditions need a verified "
                              "or derived viewpoint, not an area")
    return float(loc["lat"]), float(loc["lon"])


def local(dt: datetime, tz: str) -> datetime:
    return dt.astimezone(ZoneInfo(tz))


def hhmm(dt: datetime) -> str:
    return dt.strftime("%H:%M")


def day_words(dt: datetime) -> str:
    return f"{dt.day} {MONTHS[dt.month - 1]} {dt.year}"


def zone_abbr(dt: datetime) -> str:
    return dt.tzname() or ""


def _atime(dt: datetime) -> "astronomy.Time":
    d = dt.astimezone(timezone.utc)
    return astronomy.Time.Make(d.year, d.month, d.day, d.hour, d.minute, d.second + d.microsecond / 1e6)


def _from_atime(t) -> datetime:
    return datetime.fromisoformat(str(t).replace("Z", "+00:00"))


# --- weather ------------------------------------------------------------------------------


def _cache_dir() -> Path:
    return Path(os.environ.get(CACHE_ENV) or DEFAULT_CACHE)


def fetch_hourly(lat: float, lon: float, day: str, log=print) -> dict:
    """The Open-Meteo archive response for one UTC day at a point, from the cache or fetched once."""
    q = {"latitude": f"{lat:.5f}", "longitude": f"{lon:.5f}", "start_date": day, "end_date": day,
         "hourly": "temperature_2m", "timezone": "UTC", "models": OPEN_METEO["model"]}
    url = f"{OPEN_METEO['api']}?{urllib.parse.urlencode(q)}"
    key = hashlib.sha256(url.encode()).hexdigest()[:16]
    path = _cache_dir() / f"open-meteo-{key}.json"
    if path.is_file():
        return json.loads(path.read_text(encoding="utf-8"))
    req = urllib.request.Request(url, headers={"User-Agent": USER_AGENT})
    try:
        with urllib.request.urlopen(req, timeout=60) as r:
            body = r.read()
    except OSError as e:
        raise ConditionsError(f"Open-Meteo fetch failed ({url}): {e}")
    data = json.loads(body)
    if "hourly" not in data:
        raise ConditionsError(f"Open-Meteo returned no hourly data for {url}: {data.get('reason')}")
    rec = {"url": url, "fetched_at": datetime.now(timezone.utc).replace(microsecond=0).isoformat(),
           "sha256": hashlib.sha256(body).hexdigest(), "response": data}
    path.parent.mkdir(parents=True, exist_ok=True)
    path.write_text(json.dumps(rec, indent=1, ensure_ascii=False) + "\n", encoding="utf-8")
    log(f"conditions: fetched {url}")
    return rec


def fetch_cached(url: str, prefix: str, kind: str = "json", log=print) -> dict:
    """Any open-data response, fetched once and cached as {url, fetched_at, sha256, response} in
    conditions_cache/<prefix>-<hash of url>.json; `response` is parsed JSON or the body as text.
    A rebuild reads the cache and reproduces the same numbers offline."""
    key = hashlib.sha256(url.encode()).hexdigest()[:16]
    path = _cache_dir() / f"{prefix}-{key}.json"
    if path.is_file():
        return json.loads(path.read_text(encoding="utf-8"))
    req = urllib.request.Request(url, headers={"User-Agent": USER_AGENT})
    try:
        with urllib.request.urlopen(req, timeout=120) as r:
            body = r.read()
    except OSError as e:
        raise ConditionsError(f"fetch failed ({url}): {e}")
    response = json.loads(body) if kind == "json" else body.decode("utf-8")
    rec = {"url": url, "fetched_at": datetime.now(timezone.utc).replace(microsecond=0).isoformat(),
           "sha256": hashlib.sha256(body).hexdigest(), "response": response}
    path.parent.mkdir(parents=True, exist_ok=True)
    path.write_text(json.dumps(rec, indent=1, ensure_ascii=False) + "\n", encoding="utf-8")
    log(f"conditions: fetched {url}")
    return rec


def fetch_weather(lat: float, lon: float, start: str, end: str, log=print, extra: tuple = ()) -> dict:
    """Open-Meteo archive, hourly air temperature and 10 m wind (m/s, degrees from), UTC days start..end;
    `extra` adds hourly variables (the records stage asks for precipitation and snowfall)."""
    q = {"latitude": f"{lat:.5f}", "longitude": f"{lon:.5f}", "start_date": start, "end_date": end,
         "hourly": ",".join(("temperature_2m", "wind_speed_10m", "wind_direction_10m", *extra)), "wind_speed_unit": "ms",
         "timezone": "UTC", "models": OPEN_METEO["model"]}
    rec = fetch_cached(f"{OPEN_METEO['api']}?{urllib.parse.urlencode(q)}", "open-meteo", log=log)
    if "hourly" not in rec["response"]:
        raise ConditionsError(f"Open-Meteo returned no hourly data for {rec['url']}: {rec['response'].get('reason')}")
    return rec


def fetch_kp(start: str, end: str, log=print) -> dict:
    """GFZ Kp, three-hourly, for the UTC days start..end (definitive values only)."""
    url = f"{GFZ_KP['api']}?start={start}T00:00:00Z&end={end}T23:59:59Z&index=Kp&status=def"
    rec = fetch_cached(url, "gfz-kp", log=log)
    r = rec["response"]
    if not isinstance(r, dict) or len(r.get("Kp", [])) != len(r.get("datetime", [])) or not r.get("Kp"):
        raise ConditionsError(f"GFZ returned no Kp series for {url}")
    return rec


def kp_words(k: float) -> str:
    """Kp in its thirds notation: 3.333 -> 3+, 2.667 -> 3-, 3.0 -> 3o."""
    n = round(k * 3)
    base, rem = divmod(n, 3)
    return f"{base}o" if rem == 0 else (f"{base}+" if rem == 1 else f"{base + 1}\u2212")


def compass(deg: float) -> str:
    pts = ["N", "NNE", "NE", "ENE", "E", "ESE", "SE", "SSE", "S", "SSW", "SW", "WSW", "W", "WNW", "NW", "NNW"]
    return pts[int((deg % 360) / 22.5 + 0.5) % 16]


def _hourly_at(rec: dict, at: datetime, var: str) -> tuple:
    h = rec["response"]["hourly"]
    times, vals = h["time"], h[var]
    h0 = at.replace(minute=0, second=0, microsecond=0)
    i = times.index(h0.strftime("%Y-%m-%dT%H:00"))
    if i + 1 >= len(vals) or vals[i] is None or vals[i + 1] is None:
        raise ConditionsError(f"Open-Meteo has no {var} around {at.isoformat()}")
    return vals[i], vals[i + 1], (at - h0).total_seconds() / 3600


def wind(photo: dict, req: dict, tz: str, log=print) -> dict:
    at = instant(photo, req.get("at", "capture"))
    lat, lon = place(photo)
    day = at.strftime("%Y-%m-%d")
    rec = fetch_weather(lat, lon, day, (at + timedelta(days=1)).strftime("%Y-%m-%d"), log)
    s0, s1, f = _hourly_at(rec, at, "wind_speed_10m")
    d0, d1, _ = _hourly_at(rec, at, "wind_direction_10m")
    speed = s0 + (s1 - s0) * f
    # Directions interpolate along the shorter arc.
    dd = ((d1 - d0 + 540) % 360) - 180
    direction = (d0 + dd * f) % 360
    lt = local(at, tz)
    resp = rec["response"]
    return {
        "id": req["id"], "label": "Wind", "value": round(speed, 1), "unit": f"m/s from the {compass(direction)}",
        "source": "open-meteo", "estimated": True, "speed_ms": round(speed, 2), "direction_deg": round(direction, 1),
        "detail": (f"modelled 10 m wind {req.get('place') or 'at the viewpoint'} at {hhmm(lt)} {zone_abbr(lt)}, not measured: "
                   f"hourly values of {s0:g} and {s1:g} m/s from {d0:g}° and {d1:g}°, for a grid cell at "
                   f"{resp['latitude']:.2f}° N {resp['longitude']:.2f}° E"),
        "instant_utc": at.replace(microsecond=0).isoformat().replace("+00:00", "Z"),
        "point": {"lat": round(lat, 5), "lon": round(lon, 5)},
        "request": {"url": rec["url"], "fetched_at": rec["fetched_at"], "sha256": rec["sha256"]},
    }


NIGHT_UTC = (16, 4)  # a night: 16:00 UTC on its date to 04:00 UTC the next day


def kp(photo: dict, req: dict, tz: str, log=print) -> dict:
    at = instant(photo, req.get("at", "capture"))
    night = (at - timedelta(hours=NIGHT_UTC[1] + 1)).date() if at.hour < NIGHT_UTC[1] else at.date()
    start = datetime(night.year, night.month, night.day, NIGHT_UTC[0], tzinfo=timezone.utc)
    end = start + timedelta(hours=24 - NIGHT_UTC[0] + NIGHT_UTC[1])
    rec = fetch_kp(night.isoformat(), (night + timedelta(days=1)).isoformat(), log)
    r = rec["response"]
    rows = [(_utc(t), k) for t, k in zip(r["datetime"], r["Kp"]) if k is not None]
    rows = [(t, k) for t, k in rows if t < end and t + timedelta(hours=3) > start]
    if not rows:
        raise ConditionsError(f"{photo['id']}: no Kp for the night of {night}")
    top_t, top = max(rows, key=lambda x: x[1])
    at_photo = next((k for t, k in rows if t <= at < t + timedelta(hours=3)), None)
    lt = local(at, tz)
    listed = ", ".join(f"{t.strftime('%H')}\u2013{(t + timedelta(hours=3)).strftime('%H')} {kp_words(k)}" for t, k in rows)
    return {
        "id": req["id"], "label": "Kp index", "value": kp_words(top), "unit": "", "source": "gfz-kp", "estimated": False,
        "kp_max": top, "kp_max_interval_utc": top_t.isoformat().replace("+00:00", "Z"),
        "kp_at_photo": at_photo,
        "detail": (f"highest three-hour Kp of the night of {day_words(start)} (planetary, not measured at Abisko); "
                   f"UTC intervals {listed}"
                   + (f"; {kp_words(at_photo)} at the photo's {hhmm(lt)} {zone_abbr(lt)}" if at_photo is not None else "")),
        "night_utc": [start.isoformat().replace("+00:00", "Z"), end.isoformat().replace("+00:00", "Z")],
        "request": {"url": rec["url"], "fetched_at": rec["fetched_at"], "sha256": rec["sha256"]},
    }


def air_temperature(photo: dict, req: dict, tz: str, log=print) -> dict:
    at = instant(photo, req.get("at", "capture"))
    lat, lon = place(photo)
    rec = fetch_hourly(lat, lon, at.strftime("%Y-%m-%d"), log)
    if at.hour == 23:  # the hour after lies in the next UTC day
        nxt = fetch_hourly(lat, lon, (at + timedelta(days=1)).strftime("%Y-%m-%d"), log)
        times = rec["response"]["hourly"]["time"] + nxt["response"]["hourly"]["time"][:1]
        temps = rec["response"]["hourly"]["temperature_2m"] + nxt["response"]["hourly"]["temperature_2m"][:1]
    else:
        times, temps = rec["response"]["hourly"]["time"], rec["response"]["hourly"]["temperature_2m"]
    h0 = at.replace(minute=0, second=0, microsecond=0)
    i = times.index(h0.strftime("%Y-%m-%dT%H:00"))
    t0, t1 = temps[i], temps[i + 1]
    if t0 is None or t1 is None:
        raise ConditionsError(f"{photo['id']}: Open-Meteo has no temperature around {at.isoformat()}")
    f = (at - h0).total_seconds() / 3600
    value = t0 + (t1 - t0) * f
    resp = rec["response"]
    lt = local(at, tz)
    where = req.get("place") or "at the viewpoint"
    return {
        "id": req["id"],
        "label": "Air temperature",
        "value": int(round(value)),
        "unit": "°C",
        "source": "open-meteo",
        "estimated": True,
        "exact_c": round(value, 2),
        "detail": (f"modelled {where} at {hhmm(lt)} {zone_abbr(lt)}, not measured: hourly {OPEN_METEO['model'].upper().replace('_', ' ')} "
                   f"values of {t0:g} and {t1:g} °C around that minute, for a grid cell at "
                   f"{resp['latitude']:.2f}° N {resp['longitude']:.2f}° E adjusted to {resp['elevation']:g} m"),
        "instant_utc": at.replace(microsecond=0).isoformat().replace("+00:00", "Z"),
        "point": {"lat": round(lat, 5), "lon": round(lon, 5)},
        "grid": {"lat": resp["latitude"], "lon": resp["longitude"], "elevation_m": resp["elevation"]},
        "hourly_c": [t0, t1],
        "request": {"url": rec["url"], "fetched_at": rec["fetched_at"], "sha256": rec["sha256"]},
    }


# --- astronomy ----------------------------------------------------------------------------


def sunrise(photo: dict, req: dict, tz: str) -> dict:
    at = instant(photo, req.get("at", "capture"))
    lat, lon = place(photo)
    lt = local(at, tz)
    midnight = datetime(lt.year, lt.month, lt.day, tzinfo=ZoneInfo(tz))
    obs = astronomy.Observer(lat, lon, 0)
    t = astronomy.SearchRiseSet(astronomy.Body.Sun, obs, astronomy.Direction.Rise, _atime(midnight), 1)
    if t is None:
        raise ConditionsError(f"{photo['id']}: no sunrise found on {lt.date()}")
    rise = local(_from_atime(t), tz)
    gap = (at - rise.astimezone(timezone.utc)).total_seconds() / 60
    rel = (f"the first frame came {round(gap)} minutes after it" if gap >= 0
           else f"the first frame came {round(-gap)} minutes before it")
    return {
        "id": req["id"],
        "label": "Sunrise",
        "value": hhmm(rise),
        "unit": zone_abbr(rise),
        "source": "astronomy",
        "estimated": False,
        "detail": (f"computed for {day_words(rise)} over a flat horizon; the mountains around the lake keep the sun "
                   f"off the water for longer. {rel[0].upper()}{rel[1:]}"),
        "instant_utc": _from_atime(t).replace(microsecond=0).isoformat().replace("+00:00", "Z"),
        "point": {"lat": round(lat, 5), "lon": round(lon, 5)},
    }


def moon(photo: dict, req: dict, tz: str) -> dict:
    at = instant(photo, req.get("at", "capture"))
    lat, lon = place(photo)
    t = _atime(at)
    lit = astronomy.Illumination(astronomy.Body.Moon, t).phase_fraction
    phase = astronomy.MoonPhase(t)  # 0 new, 90 first quarter, 180 full, 270 last quarter
    names = [(0, "New moon"), (45, "Waxing crescent"), (90, "First quarter"), (135, "Waxing gibbous"),
             (180, "Full moon"), (225, "Waning gibbous"), (270, "Last quarter"), (315, "Waning crescent"), (360, "New moon")]
    name = min(names, key=lambda n: abs(phase - n[0]))[1]
    new = astronomy.SearchMoonPhase(0, _atime(at - timedelta(days=16)), 32)
    news = [new]
    nxt = astronomy.SearchMoonPhase(0, new.AddDays(1), 32)
    if nxt is not None:
        news.append(nxt)
    nearest = min((_from_atime(n) for n in news if n is not None), key=lambda d: abs((d - at).total_seconds()))
    hours = (at - nearest).total_seconds() / 3600
    nl = local(nearest, tz)
    obs = astronomy.Observer(lat, lon, 0)
    eq = astronomy.Equator(astronomy.Body.Moon, t, obs, True, True)
    alt = astronomy.Horizon(t, obs, eq.ra, eq.dec, astronomy.Refraction.Normal).altitude
    when = f"{abs(round(hours))} hours {'before' if hours >= 0 else 'after'} the frame"
    return {
        "id": req["id"],
        "label": "Moon",
        "value": name,
        "unit": "",
        "source": "astronomy",
        "estimated": False,
        "detail": (f"{lit * 100:.1f}% lit, {'below' if alt < 0 else 'above'} the horizon; new moon fell at "
                   f"{hhmm(nl)} {zone_abbr(nl)} on {day_words(nl)}, {when}"),
        "illuminated_fraction": round(lit, 5),
        "phase_deg": round(phase, 3),
        "altitude_deg": round(alt, 2),
        "new_moon_utc": nearest.replace(microsecond=0).isoformat().replace("+00:00", "Z"),
    }


def sun_day(lat: float, lon: float, day, tz: str) -> dict:
    """Sunrise, sunset and day length (flat horizon) on a local calendar day."""
    midnight = datetime(day.year, day.month, day.day, tzinfo=ZoneInfo(tz))
    obs = astronomy.Observer(lat, lon, 0)
    rise = astronomy.SearchRiseSet(astronomy.Body.Sun, obs, astronomy.Direction.Rise, _atime(midnight), 1)
    sets = astronomy.SearchRiseSet(astronomy.Body.Sun, obs, astronomy.Direction.Set, _atime(midnight), 1)
    if rise is None or sets is None:
        raise ConditionsError(f"no sunrise or sunset on {day} at {lat}, {lon}")
    r, st = _from_atime(rise), _from_atime(sets)
    return {"sunrise": r, "sunset": st, "minutes": round((st - r).total_seconds() / 60)}


def day_length(photo: dict, req: dict, tz: str) -> dict:
    at = instant(photo, req.get("at", "capture"))
    lat, lon = place(photo)
    lt = local(at, tz)
    d = sun_day(lat, lon, lt.date(), tz)
    h, m = divmod(d["minutes"], 60)
    r, st = local(d["sunrise"], tz), local(d["sunset"], tz)
    return {
        "id": req["id"], "label": "Day length", "value": f"{h} h {m:02d} min", "unit": "", "source": "astronomy",
        "estimated": False, "minutes": d["minutes"],
        "detail": (f"sunrise {hhmm(r)} to sunset {hhmm(st)} {zone_abbr(r)} on {day_words(lt)}, computed over a flat "
                   f"horizon at the photo's point"),
        "sunrise_utc": d["sunrise"].replace(microsecond=0).isoformat().replace("+00:00", "Z"),
        "sunset_utc": d["sunset"].replace(microsecond=0).isoformat().replace("+00:00", "Z"),
        "point": {"lat": round(lat, 5), "lon": round(lon, 5)},
    }


def obliquity_deg(dt: datetime) -> float:
    """Mean obliquity of the ecliptic (IAU 2006, Capitaine et al. 2003), degrees."""
    t = (dt - datetime(2000, 1, 1, 12, tzinfo=timezone.utc)).total_seconds() / 86400 / 36525
    arcsec = 84381.406 - 46.836769 * t - 0.0001831 * t ** 2 + 0.00200340 * t ** 3
    return arcsec / 3600


def meridian_km(lat1: float, lat2: float) -> float:
    """Distance along a meridian between two latitudes on the WGS 84 ellipsoid, by numerical integration."""
    a, f = 6378.137, 1 / 298.257223563
    e2 = f * (2 - f)
    n = 1000
    total = 0.0
    for i in range(n):
        phi = math.radians(lat1 + (lat2 - lat1) * (i + 0.5) / n)
        total += a * (1 - e2) / (1 - e2 * math.sin(phi) ** 2) ** 1.5
    return total * math.radians(lat2 - lat1) / n


def arctic_circle(photo: dict, req: dict, tz: str) -> dict:
    at = instant(photo, req.get("at", "capture"))
    lat, lon = place(photo)
    circle = 90 - obliquity_deg(at)
    km = meridian_km(circle, lat)
    return {
        "id": req["id"], "label": "North of the Arctic Circle", "source": "astronomy", "estimated": False,
        "value": f"{lat:.2f}° N, {round(km)} km north of the Arctic Circle", "unit": "",
        "latitude": round(lat, 5), "circle_deg": round(circle, 5), "km": round(km, 2),
        "detail": (f"the photo's GPS latitude; the Arctic Circle lies at 90° minus the mean obliquity of the ecliptic, "
                   f"{circle:.4f}° N on {day_words(local(at, tz))}, and the distance is measured along the meridian on "
                   f"the WGS 84 ellipsoid"),
    }


# --- pointing -----------------------------------------------------------------------------


def _named_stars() -> list:
    """[(name, ra_deg, dec_deg, mag)] of HYG's named stars down to NAMED_STAR_MAG, cached in conditions_cache."""
    cached = _cache_dir() / "named-stars.json"
    if cached.is_file():
        return [tuple(r) for r in json.loads(cached.read_text(encoding="utf-8"))["stars"]]
    if not HYG_SOURCE.is_file():
        raise ConditionsError(f"{cached} is missing and so is {HYG_SOURCE}; run python -m pipeline.sky fetch")
    raw = HYG_SOURCE.read_bytes()
    rows = csv.DictReader(io.StringIO(gzip.decompress(raw).decode("utf-8")))
    out = []
    for r in rows:
        if r["proper"] and r["mag"] and float(r["mag"]) <= NAMED_STAR_MAG:
            out.append((r["proper"], round(float(r["ra"]) * 15, 5), round(float(r["dec"]), 5), float(r["mag"])))
    out.sort(key=lambda s: s[3])
    cached.parent.mkdir(parents=True, exist_ok=True)
    cached.write_text(json.dumps({"_readme": f"HYG v4.4 named stars to V {NAMED_STAR_MAG} (CC BY-SA 4.0), "
                                             f"from {HYG_SOURCE.name} sha256 {hashlib.sha256(raw).hexdigest()}",
                                  "stars": out}, indent=0) + "\n", encoding="utf-8")
    return out


def pointing(photo: dict, req: dict, tz: str) -> dict:
    from .sky import Wcs  # the solve's own WCS class (TAN with SIP)

    solve_path = SOLVES_DIR / f"{photo['id']}.json"
    if not solve_path.is_file():
        raise ConditionsError(f"{photo['id']}: no plate solve at {solve_path}")
    solve = json.loads(solve_path.read_text(encoding="utf-8"))
    if solve.get("image_sha256") != photo.get("sha256"):
        raise ConditionsError(f"{photo['id']}: the plate solve was made on another file")
    if not solve.get("solved"):
        raise ConditionsError(f"{photo['id']}: the plate solve failed")
    wcs = Wcs.from_dict(solve["wcs"])
    w, h = solve["width"], solve["height"]
    ra0, dec0 = wcs.pix2sky((w + 1) / 2, (h + 1) / 2)
    con = astronomy.Constellation(ra0 / 15, dec0)
    inside = []
    for name, ra, dec, mag in _named_stars():
        xy = wcs.sky2pix(ra, dec)
        if xy and 0.5 <= xy[0] <= w + 0.5 and 0.5 <= xy[1] <= h + 0.5:
            inside.append((name, mag))
    if not inside:
        raise ConditionsError(f"{photo['id']}: no named star in frame")
    names = [n for n, _ in inside]
    listed = ", ".join(names[:-1]) + f" and {names[-1]}" if len(names) > 1 else names[0]
    return {
        "id": req["id"],
        "label": "Pointed into",
        "value": con.name,
        "unit": "",
        "source": "plate-solve",
        "estimated": False,
        "detail": f"frame centre in {con.name}, from the plate solve; {listed} are in frame",
        "centre": {"ra_deg": round(ra0, 4), "dec_deg": round(dec0, 4)},
        "stars_in_frame": [{"name": n, "vmag": m} for n, m in inside],
        "solve": f"pipeline/sky_cache/solves/{photo['id']}.json",
    }


# --- stage --------------------------------------------------------------------------------

KINDS = {
    "air-temperature": ("weather", OPEN_METEO),
    "sunrise": ("astronomy", ASTRONOMY),
    "moon": ("astronomy", ASTRONOMY),
    "pointing": ("pointing", POINTING),
    "kp": ("kp", GFZ_KP),
    "wind": ("weather", OPEN_METEO),
    "day-length": ("astronomy", ASTRONOMY),
    "arctic-circle": ("astronomy", ASTRONOMY),
}


def _dataset(spec: dict) -> dict:
    return {k: v for k, v in spec.items() if k in ("name", "doi_url", "licence", "licence_short", "licence_url",
                                                  "notice", "api", "model")}


def _write_if_changed(path: Path, doc: dict) -> bool:
    data = json.dumps(doc, indent=2, ensure_ascii=False) + "\n"
    if path.is_file() and path.read_text(encoding="utf-8") == data:
        return False
    path.parent.mkdir(parents=True, exist_ok=True)
    tmp = path.with_name(path.name + ".tmp")
    tmp.write_text(data, encoding="utf-8")
    os.replace(tmp, path)
    return True


def enrich(doc: dict, ctx: dict, log=print) -> list:
    stories_dir = Path(ctx.get("stories_dir") or STORIES_DIR)
    photos = {p["id"]: p for p in doc.get("photos", [])}
    trips = {t["id"]: t for t in doc.get("trips", [])}
    errors = []
    for sf in sorted(stories_dir.glob("*.json")):
        story = json.loads(sf.read_text(encoding="utf-8"))
        reqs = story.get("conditions") or []
        if not reqs:
            continue
        missing = sorted({r.get("photo") for r in reqs} - set(photos))
        if missing:
            # Like a stack declared for a photo this run does not produce: the story is not in this content set.
            log(f"conditions: {story.get('id')}: photo(s) {', '.join(map(str, missing))} not in this content set; skipped")
            continue
        files = {}
        for req in reqs:
            kind = req.get("kind")
            if kind not in KINDS:
                errors.append(f"{sf.name}: unknown condition kind {kind!r}")
                continue
            photo = photos.get(req.get("photo"))
            if photo is None:
                errors.append(f"{sf.name}: condition {req.get('id')}: photo {req.get('photo')!r} is not in the content set")
                continue
            tz = trips.get(photo["trip"], {}).get("tz") or photo["time"].get("tz") or "UTC"
            try:
                if kind == "air-temperature":
                    entry = air_temperature(photo, req, tz, log)
                elif kind == "sunrise":
                    entry = sunrise(photo, req, tz)
                elif kind == "moon":
                    entry = moon(photo, req, tz)
                elif kind == "kp":
                    entry = kp(photo, req, tz, log)
                elif kind == "wind":
                    entry = wind(photo, req, tz, log)
                elif kind == "day-length":
                    entry = day_length(photo, req, tz)
                elif kind == "arctic-circle":
                    entry = arctic_circle(photo, req, tz)
                else:
                    entry = pointing(photo, req, tz)
            except ConditionsError as e:
                errors.append(f"{sf.name}: condition {req.get('id')}: {e}")
                continue
            entry["photo"] = photo["id"]
            suffix, spec = KINDS[kind]
            files.setdefault(suffix, (spec, []))[1].append(entry)
        for suffix, (spec, entries) in files.items():
            out = stories_dir / "data" / f"{story['id']}.{suffix}.json"
            body = {
                "$comment": "Written by pipeline/conditions.py at build time from the content set; do not edit by hand.",
                "story": story["id"],
                "dataset": _dataset(spec),
                "ledger": entries,
            }
            changed = _write_if_changed(out, body)
            vals = ", ".join(f"{e['id']} {e['value']}{(' ' + e['unit']) if e['unit'] else ''}" for e in entries)
            log(f"conditions: {story['id']}.{suffix}: {vals}{' (written)' if changed else ''}")
    return errors
