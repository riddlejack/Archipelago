"""What the sky was doing: hourly reanalysis for any place and hour since 1940 (Open-Meteo, no key)."""

from __future__ import annotations

from datetime import datetime, timedelta, timezone

from .. import net

ARCHIVE = "https://archive-api.open-meteo.com/v1/archive"
MARINE = "https://marine-api.open-meteo.com/v1/marine"
CREDIT = ("Weather by Open-Meteo.com, ECMWF reanalysis (CC BY 4.0)", "https://open-meteo.com/")

HOURLY = ("temperature_2m,relative_humidity_2m,dew_point_2m,precipitation,snowfall,snow_depth,cloud_cover,cloud_cover_low,cloud_cover_mid,"
          "cloud_cover_high,wind_speed_10m,wind_direction_10m,is_day")


def at(lat: float, lon: float, t: datetime) -> dict:
    t = t.astimezone(timezone.utc)
    day = t.strftime("%Y-%m-%d")
    if t > datetime.now(timezone.utc) - timedelta(hours=1):
        raise net.Unavailable("no record of the weather yet")
    j = net.get_json(ARCHIVE, params=dict(latitude=round(lat, 3), longitude=round(lon, 3), start_date=day, end_date=day, hourly=HOURLY,
                                          wind_speed_unit="ms", timezone="UTC"))
    h = {k: v[t.hour] for k, v in j["hourly"].items() if k != "time"}
    if h.get("cloud_cover") is None:
        raise net.Unavailable("the weather record has a gap at this hour")
    return h


def sea(lat: float, lon: float, t: datetime) -> dict | None:
    t = t.astimezone(timezone.utc)
    day = t.strftime("%Y-%m-%d")
    try:
        j = net.get_json(MARINE, params=dict(latitude=round(lat, 3), longitude=round(lon, 3), start_date=day, end_date=day,
                                             hourly="wave_height,wave_period,wave_direction", timezone="UTC"))
        return {k: v[t.hour] for k, v in j["hourly"].items() if k != "time"}
    except (net.Unavailable, KeyError, TypeError):
        return None
