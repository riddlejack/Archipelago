"""Room records: the measured series a room's generated layer draws from (the Abisko room's aurora,
snow, frost and polar dial). Enrich stage, after `conditions` (build.py's ENRICH_STAGES).

pipeline/config/records.json declares, per room, what to fetch:

    "weather":  segments of hours at a point: Open-Meteo archive (ECMWF IFS), hourly air temperature
                and 10 m wind speed and direction, precipitation and snowfall
    "sun":      sunrise, sunset, day length, moon phase, illumination, moonrise and moonset per local day
                (Astronomy Engine)
    "kp":       GFZ Potsdam's three-hourly Kp for a span of UTC days
    "magnetometer": the one-minute geomagnetic record of the nearest observatory for each night
                (INTERMAGNET, through the BGS Edinburgh GIN), the first station in the list that has
                every day; X and H in nT

A point is {"photo": "<id>"} (the content set's location, which must be verified or derived) or
{"file": "<archive path>"} (that file's own EXIF GPS, read here with exiftool), never typed numbers.
Every response is fetched once and cached in conditions_cache/ with its URL, fetch time and sha256
(conditions.fetch_cached), so a rebuild reproduces the files offline. Missing samples stay null:
nothing is interpolated or filled. The outputs (committed, never hand-edited) go to the room's
`out` folder, one JSON per record with its source, licence and acknowledgement.
"""

import json
import math
from datetime import date, datetime, timedelta, timezone
from pathlib import Path
from zoneinfo import ZoneInfo

import astronomy

from . import exif, paths
from .conditions import (ASTRONOMY, GFZ_KP, OPEN_METEO, ConditionsError, _atime, _from_atime, _write_if_changed,
                         compass, fetch_cached, fetch_kp, fetch_weather, kp_words, sun_day)
from .config import names_research

CONFIG = paths.PIPELINE_DIR / "config" / "records.json"

INTERMAGNET = {
    "name": "INTERMAGNET one-minute geomagnetic data, via the BGS Edinburgh Geomagnetic Information Node",
    "api": "https://imag-data.bgs.ac.uk/GIN_V1/GINServices",
    "doi_url": "https://intermagnet.org/data_conditions.html",
    "licence": "INTERMAGNET conditions of use: free for non-commercial use with acknowledgement",
    "licence_short": "INTERMAGNET conditions of use",
    "licence_url": "https://intermagnet.org/data_conditions.html",
    "notice": ("The results presented in this paper rely on data collected at magnetic observatories. We thank the "
               "national institutes that support them and INTERMAGNET for promoting high standards of magnetic "
               "observatory practice (www.intermagnet.org)."),
}

ISO = lambda dt: dt.replace(microsecond=0).isoformat().replace("+00:00", "Z")  # noqa: E731


class RecordsError(Exception):
    pass


def _point(spec: dict, photos: dict, archive: Path) -> dict:
    if "photo" in spec:
        p = photos.get(spec["photo"])
        if p is None:
            raise RecordsError(f"point photo {spec['photo']} is not in the content set")
        loc = p["location"]
        if loc.get("confidence") not in ("verified", "derived"):
            raise RecordsError(f"point photo {p['id']} has an {loc.get('confidence')} location, not a point")
        return {"lat": round(loc["lat"], 5), "lon": round(loc["lon"], 5), "from": f"photo {p['id']} ({p.get('title', '')})"}
    rel = spec["file"]
    if names_research(rel):
        raise RecordsError(f"{rel}: nothing from research/ is read")
    path = paths.source_path(archive, rel)
    rec = exif.read_batch([path]).get(str(path))
    e = exif.normalise(rec or {})
    if e.get("gps_lat") is None or e.get("gps_lon") is None:
        raise RecordsError(f"{rel} carries no GPS")
    return {"lat": round(float(e["gps_lat"]), 5), "lon": round(float(e["gps_lon"]), 5),
            "from": f"the GPS of {Path(rel).name.split('__')[0]} ({spec.get('note', 'phone photo')})"}


def _weather(room: dict, photos: dict, archive: Path, log) -> dict:
    segs = []
    for s in room.get("weather", []):
        pt = _point(s["point"], photos, archive)
        start, end = datetime.fromisoformat(s["start_utc"].replace("Z", "+00:00")), datetime.fromisoformat(s["end_utc"].replace("Z", "+00:00"))
        rec = fetch_weather(pt["lat"], pt["lon"], start.strftime("%Y-%m-%d"), end.strftime("%Y-%m-%d"), log,
                            extra=("precipitation", "snowfall"))
        h = rec["response"]["hourly"]
        hours = []
        for t, tc, ws, wd, pr, sn in zip(h["time"], h["temperature_2m"], h["wind_speed_10m"], h["wind_direction_10m"],
                                         h["precipitation"], h["snowfall"]):
            ti = datetime.fromisoformat(t).replace(tzinfo=timezone.utc)
            if start <= ti <= end:
                hours.append({"utc": ISO(ti), "t_c": tc, "wind_ms": ws, "wind_from_deg": wd,
                              "wind_from": compass(wd) if wd is not None else None,
                              "precip_mm": pr, "snow_cm": sn})
        r = rec["response"]
        segs.append({"id": s["id"], "kind": s["kind"], "label": s["label"], "point": pt,
                     "grid": {"lat": r["latitude"], "lon": r["longitude"], "elevation_m": r["elevation"]},
                     "start_utc": ISO(start), "end_utc": ISO(end), "hours": hours,
                     "request": {"url": rec["url"], "fetched_at": rec["fetched_at"], "sha256": rec["sha256"]}})
    return {"dataset": {**{k: OPEN_METEO[k] for k in ("name", "api", "model", "licence", "licence_url", "notice")}},
            "units": {"t_c": "°C at 2 m", "wind_ms": "m/s at 10 m", "wind_from_deg": "degrees, direction the wind blows from",
                      "precip_mm": "mm in the preceding hour", "snow_cm": "cm of snowfall in the preceding hour"},
            "estimated": "model values for a grid cell, not measurements", "segments": segs}


def _moon_events(obs, start: datetime) -> dict:
    # The highest the moon got that local day (10-minute steps): at 68° N a moon far enough south never rises.
    top = -90.0
    for i in range(0, 24 * 6 + 1):
        t = _atime(start + timedelta(minutes=10 * i))
        eq = astronomy.Equator(astronomy.Body.Moon, t, obs, True, True)
        top = max(top, astronomy.Horizon(t, obs, eq.ra, eq.dec, astronomy.Refraction.Normal).altitude)
    out = {"moon_max_altitude_deg": round(top, 1)}
    for name, d in (("moonrise", astronomy.Direction.Rise), ("moonset", astronomy.Direction.Set)):
        t = astronomy.SearchRiseSet(astronomy.Body.Moon, obs, d, _atime(start), 1)
        out[name] = ISO(_from_atime(t)) if t is not None else None
    return out


def _sun(room: dict, photos: dict, archive: Path) -> dict:
    s = room["sun"]
    pt = _point(s["point"], photos, archive)
    tz = room["tz"]
    obs = astronomy.Observer(pt["lat"], pt["lon"], 0)
    days = []
    d0, d1 = date.fromisoformat(s["first"]), date.fromisoformat(s["last"])
    d = d0
    while d <= d1:
        sd = sun_day(pt["lat"], pt["lon"], d, tz)
        midnight = datetime(d.year, d.month, d.day, tzinfo=ZoneInfo(tz))
        night = midnight + timedelta(hours=23)  # the evening the aurora frames were made
        t = _atime(night)
        phase = astronomy.MoonPhase(t)
        lit = astronomy.Illumination(astronomy.Body.Moon, t).phase_fraction
        names = [(0, "New moon"), (45, "Waxing crescent"), (90, "First quarter"), (135, "Waxing gibbous"),
                 (180, "Full moon"), (225, "Waning gibbous"), (270, "Last quarter"), (315, "Waning crescent"), (360, "New moon")]
        days.append({"date": d.isoformat(), "sunrise_utc": ISO(sd["sunrise"]), "sunset_utc": ISO(sd["sunset"]),
                     "day_length_min": sd["minutes"], "moon_at": ISO(night.astimezone(timezone.utc)),
                     "moon_phase": min(names, key=lambda n: abs(phase - n[0]))[1],
                     "moon_phase_deg": round(phase, 2), "moon_illuminated": round(lit, 4),
                     **_moon_events(obs, midnight)})
        d += timedelta(days=1)
    return {"dataset": {k: ASTRONOMY[k] for k in ("name", "doi_url", "licence", "licence_url")},
            "point": pt, "tz": tz, "horizon": "flat horizon, standard refraction",
            "note": "moon phase and illumination at 23:00 local; moonrise and moonset are the first within the 24 hours after local midnight, null when there was none (moon_max_altitude_deg below zero: the moon stayed under the horizon all day)",
            "days": days}


def _kp(room: dict, log) -> dict:
    s = room["kp"]
    rec = fetch_kp(s["first"], s["last"], log)
    r = rec["response"]
    series = [{"start_utc": t, "kp": k, "kp_thirds": kp_words(k) if k is not None else None, "status": st}
              for t, k, st in zip(r["datetime"], r["Kp"], r.get("status", [None] * len(r["Kp"])))]
    return {"dataset": {k: GFZ_KP[k] for k in ("name", "doi_url", "licence", "licence_url", "notice")},
            "interval_h": 3, "series": series,
            "request": {"url": rec["url"], "fetched_at": rec["fetched_at"], "sha256": rec["sha256"]}}


def _gin_day(station: str, day: date, log) -> dict:
    url = (f"{INTERMAGNET['api']}?Request=GetData&format=iaga2002&testObsys=0&observatoryIagaCode={station}"
           f"&samplesPerDay=minute&publicationState=best-avail&dataStartDate={day.isoformat()}&dataDuration=1&orientation=native")
    return fetch_cached(url, f"intermagnet-{station.lower()}", kind="text", log=log)


def parse_iaga(text: str) -> dict:
    """IAGA-2002: header dict and {utc minute: {component: value or None}}. 99999 and 88888 are missing."""
    header, rows, cols = {}, {}, None
    for line in text.splitlines():
        if line.startswith(" ") and line.rstrip().endswith("|") and not line.startswith(" #"):
            key, val = line[:24].strip(), line[24:69].strip()
            if key:
                header[key] = val
        elif line.startswith("DATE"):
            cols = line.split()[3:7]
        elif cols and line[:4].isdigit():
            f = line.split()
            t = datetime.fromisoformat(f"{f[0]}T{f[1][:8]}").replace(tzinfo=timezone.utc)
            vals = [float(x) for x in f[3:7]]
            rows[t] = {c[-1]: (None if v >= 88888 else v) for c, v in zip(cols, vals)}
    if cols is None:
        raise RecordsError("not an IAGA-2002 file (no DATE header line)")
    return {"header": header, "columns": cols, "rows": rows}


def _magnetometer(room: dict, out: Path, log) -> list:
    s = room["magnetometer"]
    h0, h1 = s["night_utc"]
    nights = [date.fromisoformat(n) for n in s["nights"]]
    days = sorted({n for n in nights} | {n + timedelta(days=1) for n in nights})
    station, parsed, tried = None, {}, []
    for st in s["stations"]:
        try:
            recs = {d: _gin_day(st, d, log) for d in days}
            parsed = {d: (parse_iaga(r["response"]), r) for d, r in recs.items()}
        except (ConditionsError, RecordsError) as e:
            tried.append(f"{st}: {e}")
            continue
        if all(p[0]["header"].get("IAGA Code") == st and p[0]["rows"] for p in parsed.values()):
            station = st
            break
        tried.append(f"{st}: incomplete")
    if station is None:
        raise RecordsError(f"no magnetometer record for {', '.join(s['stations'])}: {'; '.join(tried)}")
    written = []
    for n in nights:
        start = datetime(n.year, n.month, n.day, h0, tzinfo=timezone.utc)
        end = start + timedelta(hours=24 - h0 + h1)
        rows = {}
        reqs = []
        for d in (n, n + timedelta(days=1)):
            p, rec = parsed[d]
            rows.update(p["rows"])
            reqs.append({"url": rec["url"], "fetched_at": rec["fetched_at"], "sha256": rec["sha256"]})
        head = parsed[n][0]["header"]
        t, x, hh = start, [], []
        while t < end:
            r = rows.get(t) or {}
            xv, yv = r.get("X"), r.get("Y")
            x.append(round(xv, 1) if xv is not None else None)
            hh.append(round(math.hypot(xv, yv), 1) if xv is not None and yv is not None else None)
            t += timedelta(minutes=1)
        # Activity per UTC hour: the range of X within that hour (nT); the most active hour is the largest range.
        hours = []
        for i in range(0, len(x), 60):
            seg = [v for v in x[i:i + 60] if v is not None]
            hours.append({"start_utc": ISO(start + timedelta(minutes=i)), "x_range_nt": round(max(seg) - min(seg), 1) if seg else None})
        valid = [v for v in x if v is not None]
        top = max((h for h in hours if h["x_range_nt"] is not None), key=lambda h: h["x_range_nt"])
        doc = {
            "$comment": "Written by pipeline/records.py from the cached INTERMAGNET files; do not edit by hand.",
            "room": room["id"], "night": n.isoformat(),
            "station": {"iaga": station, "name": head.get("Station Name"), "institute": head.get("Source of Data"),
                        "lat": float(head.get("Geodetic Latitude", "nan")), "lon": float(head.get("Geodetic Longitude", "nan")),
                        "data_type": head.get("Data Type"), "reported": head.get("Reported")},
            "dataset": {k: INTERMAGNET[k] for k in ("name", "doi_url", "licence", "licence_url", "notice")},
            "start_utc": ISO(start), "end_utc": ISO(end), "cadence_s": 60, "units": "nT",
            "components": {"x": "X, geographic north component", "h": "H, horizontal intensity, sqrt(X² + Y²)"},
            "missing": sum(v is None for v in x),
            "summary": {"x_min": min(valid), "x_max": max(valid), "most_active_hour_utc": top["start_utc"],
                        "most_active_hour_x_range_nt": top["x_range_nt"]},
            "hours": hours, "x": x, "h": hh, "requests": reqs,
        }
        path = out / f"magnetometer-{n.isoformat()}.json"
        # Compact: the arrays on single lines.
        body = json.dumps(doc, ensure_ascii=False, separators=(",", ":"))
        if not path.is_file() or path.read_text(encoding="utf-8") != body + "\n":
            path.parent.mkdir(parents=True, exist_ok=True)
            path.write_text(body + "\n", encoding="utf-8")
        log(f"records: {room['id']} magnetometer {n} {station}: X {doc['summary']['x_min']}..{doc['summary']['x_max']} nT, "
            f"most active hour {top['start_utc']} ({top['x_range_nt']} nT), {doc['missing']} missing")
        written.append(path)
    return written


def enrich(doc: dict, ctx: dict, log=print) -> list:
    cfg_path = Path(ctx.get("records_config") or CONFIG)
    if not cfg_path.is_file():
        return []
    cfg = json.loads(cfg_path.read_text(encoding="utf-8"))
    photos = {p["id"]: p for p in doc.get("photos", [])}
    archive = Path(ctx["archive"])
    errors = []
    for room in cfg.get("rooms", []):
        out = paths.REPO_ROOT / room["out"]
        # Like a story whose photos are not in this content set (a test run on a few files): skipped.
        wanted = {s["point"]["photo"] for s in room.get("weather", []) if "photo" in s["point"]}
        if "sun" in room and "photo" in room["sun"]["point"]:
            wanted.add(room["sun"]["point"]["photo"])
        missing = sorted(wanted - set(photos))
        if missing:
            log(f"records: {room.get('id')}: photo(s) {', '.join(missing)} not in this content set; skipped")
            continue
        try:
            files = {"weather": _weather(room, photos, archive, log), "sun": _sun(room, photos, archive),
                     "kp": _kp(room, log)}
            for name, body in files.items():
                body = {"$comment": "Written by pipeline/records.py; do not edit by hand.", "room": room["id"], **body}
                if _write_if_changed(out / f"{name}.json", body):
                    log(f"records: {room['id']} {name}.json written")
            _magnetometer(room, out, log)
        except (RecordsError, ConditionsError, KeyError, ValueError) as e:
            errors.append(f"room {room.get('id')}: {e}")
    return errors
