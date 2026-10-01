"""The Australia room's records (October 1, 2026): what the room's generated layers will draw from.

CLI, not an enrich stage (the Abisko records stage, records.py, is written for that room's kinds):
    PIPELINE_MODULE=pipeline.australia_records pipeline/run.sh

Reads config/australia-records.json and content.json, fetches every response once through
conditions.fetch_cached (cached in conditions_cache/ with its URL, fetch time and sha256, so a rerun is
offline and reproduces the files), and writes into site/src/atmosphere/records/generated/australia/:

- coast.json: the sea and the air at the coast point on 17 March 2026, 12:00 to 18:00 local (AEDT,
  UTC+11): Open-Meteo Marine hourly swell height, period and direction, wind-wave height and
  sea_level_height_msl (tides and surge, the model's own), and the Open-Meteo archive's ECMWF IFS
  hourly 10 m wind and 2 m air temperature. All modelled.
- cloud.json: the modelled cloud that afternoon from every model Open-Meteo offers there, with the
  radiation they computed, beside the satellite passes that day. The photographs show blue sky; the
  page never draws or states cloud from these numbers (see `finding`).
- mountains.json: Wentworth Falls on 19 March 2026, 12:00 to 22:00 local: hourly precipitation,
  relative humidity, low cloud, air temperature and 10 m wind (ECMWF IFS, modelled).
- sun.json: the sun's azimuth and altitude at each timed coast photograph's minute and place, and at
  Wentworth Falls on 19 March sunset and the ends of civil and nautical twilight (Astronomy Engine;
  computed, not looked up).

Times of photographs come from content.json (corrected_utc). The camera's clock is read through its
own +01:00 tag; see clock.json for the check against the phones' GPS time.
"""

import json
import sys
import urllib.parse
from datetime import datetime, timedelta, timezone
from pathlib import Path
from zoneinfo import ZoneInfo

import astronomy

from . import paths
from .conditions import ASTRONOMY, OPEN_METEO, _atime, _from_atime, _write_if_changed, compass, fetch_cached
from .records import _point

CONFIG = paths.PIPELINE_DIR / "config" / "australia-records.json"
OUT = paths.REPO_ROOT / "site" / "src" / "atmosphere" / "records" / "generated" / "australia"
ISO = lambda dt: dt.astimezone(timezone.utc).replace(microsecond=0).isoformat().replace("+00:00", "Z")  # noqa: E731

MARINE = {
    "name": "Open-Meteo Marine Weather API",
    "api": "https://marine-api.open-meteo.com/v1/marine",
    "doi_url": "https://open-meteo.com/en/docs/marine-weather-api",
    "licence": "Creative Commons Attribution 4.0 International (CC BY 4.0)",
    "licence_url": "https://creativecommons.org/licenses/by/4.0/",
    "notice": "Marine data by Open-Meteo.com (CC BY 4.0), from the models it combines (MeteoFrance MFWAM, ECMWF WAM, "
              "DWD EWAM/GWAM, NCEP GFS Wave; sea level from MeteoFrance SMOC, tides and surge)",
}
FORECAST_ARCHIVE = {
    "name": "Open-Meteo Historical Forecast API",
    "api": "https://historical-forecast-api.open-meteo.com/v1/forecast",
    "doi_url": "https://open-meteo.com/en/docs/historical-forecast-api",
    "licence": "Creative Commons Attribution 4.0 International (CC BY 4.0)",
    "licence_url": "https://creativecommons.org/licenses/by/4.0/",
}
GIBS = {
    "name": "NASA Global Imagery Browse Services (GIBS), corrected reflectance (true colour)",
    "api": "https://gibs.earthdata.nasa.gov/wms/epsg4326/best/wms.cgi",
    "licence": "NASA imagery, no restrictions on use; acknowledgement requested",
    "notice": "We acknowledge the use of imagery from the NASA Worldview application "
              "(https://worldview.earthdata.nasa.gov), part of the NASA Earth Science Data and Information System (ESDIS).",
}
CLOUD_VARS = ("cloud_cover", "cloud_cover_low", "cloud_cover_mid", "cloud_cover_high", "shortwave_radiation",
              "direct_radiation", "sunshine_duration", "temperature_2m", "wind_speed_10m", "wind_direction_10m")


def q(api, **kw):
    return f"{api}?{urllib.parse.urlencode(kw)}"


def _req(rec):
    return {"url": rec["url"], "fetched_at": rec["fetched_at"], "sha256": rec["sha256"]}


def _hours(rec, start, end, keys):
    h = rec["response"]["hourly"]
    out = []
    for i, t in enumerate(h["time"]):
        ti = datetime.fromisoformat(t).replace(tzinfo=timezone.utc)
        if start <= ti <= end:
            out.append({"utc": ISO(ti), **{k: h[k][i] for k in keys}})
    return out


def _window(day, h0, h1, tz):
    z = ZoneInfo(tz)
    a = datetime.fromisoformat(day).replace(hour=h0, tzinfo=z)
    b = datetime.fromisoformat(day).replace(hour=h1, tzinfo=z)
    return a.astimezone(timezone.utc), b.astimezone(timezone.utc)


def coast(cfg, photos, archive, log):
    c = cfg["coast"]
    pt = _point(c["point"], photos, archive)
    start, end = _window(c["day"], c["from_h"], c["to_h"], cfg["tz"])
    d0, d1 = start.strftime("%Y-%m-%d"), end.strftime("%Y-%m-%d")
    mk = ("swell_wave_height", "swell_wave_period", "swell_wave_direction", "wind_wave_height", "sea_level_height_msl", "wave_height")
    m = fetch_cached(q(MARINE["api"], latitude=f"{pt['lat']:.5f}", longitude=f"{pt['lon']:.5f}", hourly=",".join(mk),
                       start_date=d0, end_date=d1, timezone="UTC"), "open-meteo-marine", log=log)
    a = fetch_cached(q(OPEN_METEO["api"], latitude=f"{pt['lat']:.5f}", longitude=f"{pt['lon']:.5f}", start_date=d0, end_date=d1,
                       hourly=",".join(CLOUD_VARS), wind_speed_unit="ms", timezone="UTC", models=OPEN_METEO["model"]),
                     "open-meteo-cloud", log=log)
    sea = _hours(m, start, end, mk)
    air = _hours(a, start, end, ("temperature_2m", "wind_speed_10m", "wind_direction_10m"))
    for x in air:
        x["wind_from"] = compass(x["wind_direction_10m"]) if x["wind_direction_10m"] is not None else None
    mr, ar = m["response"], a["response"]
    return {
        "point": pt, "local_window": f"{c['day']} {c['from_h']:02d}:00 to {c['to_h']:02d}:00 {cfg['tz']}",
        "estimated": "modelled values for a model grid cell, not measurements",
        "sea": {"dataset": MARINE, "grid": {"lat": mr["latitude"], "lon": mr["longitude"]},
                "units": {"swell_wave_height": "m", "swell_wave_period": "s", "swell_wave_direction": "degrees, the direction the swell comes from",
                          "wind_wave_height": "m", "sea_level_height_msl": "m relative to mean sea level (tides and surge, modelled)", "wave_height": "m, significant, all waves"},
                "hours": sea, "request": _req(m)},
        "air": {"dataset": {k: OPEN_METEO[k] for k in ("name", "api", "model", "licence", "licence_url", "notice")},
                "grid": {"lat": ar["latitude"], "lon": ar["longitude"], "elevation_m": ar.get("elevation")},
                "units": {"temperature_2m": "°C at 2 m", "wind_speed_10m": "m/s at 10 m", "wind_direction_10m": "degrees, the direction the wind blows from"},
                "hours": air, "request": _req(a)},
        "tide": {"prediction": None,
                 "note": c.get("tide_note", "no openly licensed tide prediction for Port Campbell was found; the modelled sea level above is the only tide record")},
    }


def cloud(cfg, photos, archive, log):
    c = cfg["coast"]
    pt = _point(c["point"], photos, archive)
    start, end = _window(c["day"], c["from_h"], c["to_h"], cfg["tz"])
    d0 = start.strftime("%Y-%m-%d")
    models = []
    for api, prefix, names in ((OPEN_METEO["api"], OPEN_METEO["name"].split(",")[0], cfg["cloud"]["archive_models"]),
                               (FORECAST_ARCHIVE["api"], FORECAST_ARCHIVE["name"], cfg["cloud"]["forecast_models"])):
        for mo in names:
            rec = fetch_cached(q(api, latitude=f"{pt['lat']:.5f}", longitude=f"{pt['lon']:.5f}", start_date=d0, end_date=d0,
                                 hourly=",".join(CLOUD_VARS), wind_speed_unit="ms", timezone="UTC", models=mo), "open-meteo-cloud", log=log)
            r = rec["response"]
            hours = _hours(rec, start, end, ("cloud_cover", "cloud_cover_low", "cloud_cover_mid", "cloud_cover_high",
                                             "shortwave_radiation", "direct_radiation", "sunshine_duration")) if "hourly" in r else []
            usable = any(h["cloud_cover"] is not None for h in hours)
            models.append({"api": prefix, "model": mo, "grid": {"lat": r.get("latitude"), "lon": r.get("longitude")},
                           "usable": usable, "hours": hours if usable else [], "request": _req(rec)})
    sat = []
    for s in cfg["cloud"]["satellite"]:
        url = q(GIBS["api"], SERVICE="WMS", REQUEST="GetMap", VERSION="1.3.0", LAYERS=s["layer"], CRS="EPSG:4326",
                BBOX="-39.3,142.3,-38.1,144.0", WIDTH=850, HEIGHT=600, FORMAT="image/jpeg", TIME=c["day"])
        sat.append({**s, "url": url})
    return {"point": pt, "local_window": f"{c['day']} {c['from_h']:02d}:00 to {c['to_h']:02d}:00 {cfg['tz']}",
            "units": {"cloud_cover": "% of the sky (instant)", "shortwave_radiation": "W/m², mean of the preceding hour",
                      "direct_radiation": "W/m², mean of the preceding hour", "sunshine_duration": "s of the preceding hour with direct radiation over 120 W/m²"},
            "models": models, "satellite": {"dataset": GIBS, "passes": sat},
            "observations": cfg["cloud"]["observations"], "finding": cfg["cloud"]["finding"],
            "page_rule": "The photographs show blue sky over the coast from 1:40 pm on. No modelled cloud value is drawn or stated on the page."}


def mountains(cfg, photos, archive, log):
    mt = cfg["mountains"]
    pt = _point(mt["point"], photos, archive)
    start, end = _window(mt["day"], mt["from_h"], mt["to_h"], cfg["tz_mountains"])
    keys = ("precipitation", "relative_humidity_2m", "cloud_cover_low", "temperature_2m", "wind_speed_10m", "wind_direction_10m")
    rec = fetch_cached(q(OPEN_METEO["api"], latitude=f"{pt['lat']:.5f}", longitude=f"{pt['lon']:.5f}", start_date=start.strftime("%Y-%m-%d"),
                         end_date=end.strftime("%Y-%m-%d"), hourly=",".join(keys), wind_speed_unit="ms", timezone="UTC",
                         models=OPEN_METEO["model"]), "open-meteo", log=log)
    r = rec["response"]
    hours = _hours(rec, start, end, keys)
    return {"point": pt, "local_window": f"{mt['day']} {mt['from_h']:02d}:00 to {mt['to_h']:02d}:00 {cfg['tz_mountains']}",
            "dataset": {k: OPEN_METEO[k] for k in ("name", "api", "model", "licence", "licence_url", "notice")},
            "grid": {"lat": r["latitude"], "lon": r["longitude"], "elevation_m": r.get("elevation")},
            "estimated": "modelled values for a model grid cell, not measurements",
            "units": {"precipitation": "mm in the preceding hour", "relative_humidity_2m": "% at 2 m", "cloud_cover_low": "% of the sky",
                      "temperature_2m": "°C at 2 m", "wind_speed_10m": "m/s at 10 m", "wind_direction_10m": "degrees, from"},
            "hours": hours, "request": _req(rec)}


def _sun_at(lat, lon, when):
    obs = astronomy.Observer(lat, lon, 0)
    t = _atime(when)
    eq = astronomy.Equator(astronomy.Body.Sun, t, obs, True, True)
    hor = astronomy.Horizon(t, obs, eq.ra, eq.dec, astronomy.Refraction.Normal)
    return round(hor.azimuth, 2), round(hor.altitude, 2)


def sun(cfg, photos, archive, log):
    rows = []
    for p in photos.values():
        if p.get("trip") != "australia" or p["time"].get("camera_clock") != "ok":
            continue
        day = p["time"]["corrected_local"][:10]
        if day != cfg["coast"]["day"]:
            continue
        when = datetime.strptime(p["time"]["corrected_utc"], "%Y-%m-%dT%H:%M:%SZ").replace(tzinfo=timezone.utc)
        loc = p["location"]
        az, alt = _sun_at(loc["lat"], loc["lon"], when)
        rows.append({"id": p["id"], "title": p.get("title"), "utc": ISO(when), "local": p["time"]["corrected_local"],
                     "time_source": p["time"]["correction_source"], "place": {"lat": loc["lat"], "lon": loc["lon"], "confidence": loc["confidence"]},
                     "azimuth_deg": az, "altitude_deg": alt})
    rows.sort(key=lambda r: r["utc"])
    mt = cfg["mountains"]
    pt = _point(mt["point"], photos, archive)
    obs = astronomy.Observer(pt["lat"], pt["lon"], 0)
    z = ZoneInfo(cfg["tz_mountains"])
    noon = datetime.fromisoformat(mt["day"]).replace(hour=12, tzinfo=z)
    sset = astronomy.SearchRiseSet(astronomy.Body.Sun, obs, astronomy.Direction.Set, _atime(noon), 1)
    civil = astronomy.SearchAltitude(astronomy.Body.Sun, obs, astronomy.Direction.Set, _atime(noon), 1, -6)
    naut = astronomy.SearchAltitude(astronomy.Body.Sun, obs, astronomy.Direction.Set, _atime(noon), 1, -12)
    astro = astronomy.SearchAltitude(astronomy.Body.Sun, obs, astronomy.Direction.Set, _atime(noon), 1, -18)
    ev = {k: ISO(_from_atime(v)) for k, v in (("sunset", sset), ("civil_dusk", civil), ("nautical_dusk", naut), ("astronomical_dusk", astro))}
    ev_local = {k: datetime.fromisoformat(v.replace("Z", "+00:00")).astimezone(z).strftime("%H:%M") for k, v in ev.items()}
    # the sun's altitude every 10 minutes from 14:00 to 21:00 local, for the section's darkening
    track = []
    t = noon.replace(hour=14)
    while t <= noon.replace(hour=21):
        az, alt = _sun_at(pt["lat"], pt["lon"], t.astimezone(timezone.utc))
        track.append({"local": t.strftime("%H:%M"), "altitude_deg": alt, "azimuth_deg": az})
        t += timedelta(minutes=10)
    return {"dataset": {k: ASTRONOMY[k] for k in ("name", "doi_url", "licence", "licence_url")},
            "horizon": "flat horizon, standard refraction; sunset is the upper limb at the horizon",
            "coast": {"day": cfg["coast"]["day"], "tz": cfg["tz"], "photos": rows},
            "mountains": {"day": mt["day"], "tz": cfg["tz_mountains"], "point": pt, "events_utc": ev, "events_local": ev_local, "track": track}}


def main(argv=None) -> int:
    cfg = json.loads(CONFIG.read_text(encoding="utf-8"))
    content = json.loads((paths.REPO_ROOT / "content" / "photography" / "content.json").read_text(encoding="utf-8"))
    photos = {p["id"]: p for p in content["photos"]}
    archive = paths.DEFAULT_ARCHIVE
    clock = cfg["clock"]
    files = {"coast": coast(cfg, photos, archive, print), "cloud": cloud(cfg, photos, archive, print),
             "mountains": mountains(cfg, photos, archive, print), "sun": sun(cfg, photos, archive, print), "clock": clock}
    for name, body in files.items():
        body = {"$comment": "Written by pipeline/australia_records.py; do not edit by hand.", "room": "australia", **body}
        if _write_if_changed(OUT / f"{name}.json", body):
            print(f"australia records: {name}.json written")
    return 0


if __name__ == "__main__":
    sys.exit(main())
