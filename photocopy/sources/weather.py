"""What the sky was doing: hourly reanalysis for any place and hour since 1940 (no key).

Open-Meteo is asked first, because its grid is finer. It answers only so many questions a day from one address, and an office or a
cloud shares one address between many, so ERA5 itself, kept in the open by Google, stands behind it."""

from __future__ import annotations

import math
import struct
from concurrent.futures import ThreadPoolExecutor
from datetime import datetime, timedelta, timezone

import numpy as np
import pyarrow as pa

from .. import net

ARCHIVE = "https://archive-api.open-meteo.com/v1/archive"
MARINE = "https://marine-api.open-meteo.com/v1/marine"
CREDIT = ("Weather by Open-Meteo.com, ECMWF reanalysis (CC BY 4.0)", "https://open-meteo.com/")

ERA5 = "https://storage.googleapis.com/gcp-public-data-arco-era5/ar/full_37-1h-0p25deg-chunk-1.zarr-v3"
ERA5_CREDIT = ("Weather: ERA5 hourly reanalysis, Copernicus Climate Change Service (Hersbach et al.), via Google Cloud public data",
               "https://cloud.google.com/storage/docs/public-datasets/era5")

HOURLY = ("temperature_2m,relative_humidity_2m,dew_point_2m,precipitation,snowfall,snow_depth,cloud_cover,cloud_cover_low,cloud_cover_mid,"
          "cloud_cover_high,wind_speed_10m,wind_direction_10m,is_day")


def at(lat: float, lon: float, t: datetime) -> tuple[dict, tuple[str, str]]:
    """The weather of that hour, and whom to thank for it. `cloud_base` is how many metres over the ground the lowest cloud begins, and
    `mixed_layer` how high the day's warm air has stirred: a heap of cloud stands on top of that, and a sheet need not."""
    t = t.astimezone(timezone.utc)
    if t > datetime.now(timezone.utc) - timedelta(hours=1):
        raise net.Unavailable("no record of the weather yet")
    try:
        h, credit = _open_meteo(lat, lon, t), CREDIT
    except net.Unavailable as first:
        try:
            h, credit = _era5(lat, lon, t), ERA5_CREDIT
        except net.Unavailable as second:
            raise net.Unavailable(f"{first}; {second}") from second
    return h | _heights(lat, lon, t, h), credit


def _heights(lat: float, lon: float, t: datetime, h: dict) -> dict:
    base = stirred = None
    try:
        base, stirred = net.many(lambda n: _cell(f"{ERA5}/{n}/{_hour(t)}.0.0", _place(lat, lon)), ("cloud_base_height", "boundary_layer_height"))
    except net.Unavailable:
        pass
    T, dew = h.get("temperature_2m"), h.get("dew_point_2m")
    # rising air cools a degree in a hundred metres and its dew point a fifth of that; where they meet, cloud begins
    meet = None if T is None or dew is None else max(125 * (T - dew), 600)
    if meet is not None and (base is None or (base > 2000 and (h.get("cloud_cover_low") or 0) >= 10)):  # a record of the middle cloud, with low cloud under it
        base = min(meet, 2000) if (h.get("cloud_cover_low") or 0) >= 10 else meet
    return {k: round(x) for k, x in (("cloud_base", base), ("mixed_layer", stirred)) if x is not None}


def fair(lat: float, lon: float, t: datetime, again: bool = False) -> datetime | None:
    """The same hour on a real day near that date, in the last few years, when it was dry with some cloud about and the haze was
    what it usually is. A place nobody has photographed is then shown on a day it has had. None when nothing can be asked.
    Between the tropics the seasons are a wet one and a dry one: where no day near that date was fair (Machu Picchu in January), half a year away."""
    from . import air
    t = t.astimezone(timezone.utc)
    last = datetime.now(timezone.utc) - timedelta(days=7)
    days = [d for back in range(5) for off in (-12, -6, 0, 6, 12) if air.SINCE < (d := air._on(t, last.year - back) + timedelta(days=off)) < last]
    names = ("low_cloud_cover", "medium_cloud_cover", "high_cloud_cover", "total_precipitation")
    try:
        got = net.many(lambda q: _cell(f"{ERA5}/{q[1]}/{_hour(q[0])}.0.0", _place(lat, lon)), [(d, n) for d in days for n in names], 32)
    except net.Unavailable:
        return None
    sky = [(d, *got[i * 4:i * 4 + 4]) for i, d in enumerate(days) if None not in got[i * 4:i * 4 + 4]]
    if not sky:
        return None

    def off(low, mid, high, rain):
        heaps = max(low, mid)
        return abs(heaps - .25) + (2 * max(heaps - .45, 0)) + .8 * max(high - .3, 0) + min(rain * 4000, 2)
    best = sorted(sky, key=lambda q: off(*q[1:]))[:5]
    if off(*best[0][1:]) > .4 and abs(lat) < 23.5 and not again and (dry := fair(lat, lon, t + timedelta(days=182), True)):
        return dry
    haze = [air._try(lat, lon, q[0]) for q in best]
    known = sorted(f["green"] for f in haze if f)
    if not known:
        return best[0][0]
    usual = known[len(known) // 2]
    return min(zip(best, haze), key=lambda q: off(*q[0][1:]) + (.3 * max(q[1]["green"] / usual - 1, 0) if q[1] else .3))[0][0]


LAYERS = ("cloud_cover_low", "cloud_cover_mid", "cloud_cover_high")
AWAY = (0, 60, 120, 200, 300, 420, 560)  # km: light that reddens a cloud from below has skimmed the ground a few hundred kilometres off


def toward(lat: float, lon: float, az: float, t: datetime) -> dict:
    """How much cloud lay along the way to a low sun at bearing `az`: {km, low, mid, high}, the covers from 0 to 1."""
    t = t.astimezone(timezone.utc)
    spots = [_off(lat, lon, az, km) for km in AWAY]
    try:
        day = t.strftime("%Y-%m-%d")
        j = net.get_json(ARCHIVE, params=dict(latitude=",".join(f"{a:.3f}" for a, _ in spots), longitude=",".join(f"{b:.3f}" for _, b in spots),
                                              start_date=day, end_date=day, hourly=",".join(LAYERS), timezone="UTC"))
        rows = [[one["hourly"][k][t.hour] for one in j] for k in LAYERS]
    except (net.Unavailable, KeyError, TypeError):
        hour = _hour(t)
        with ThreadPoolExecutor(12) as pool:
            got = list(pool.map(lambda q: _cell(f"{ERA5}/{q[0]}/{hour}.0.0", _place(*q[1])), [(k, s) for k in ("low_cloud_cover", "medium_cloud_cover", "high_cloud_cover") for s in spots]))
        rows = [[None if x is None else 100 * x for x in got[i:i + len(AWAY)]] for i in range(0, len(got), len(AWAY))]
    if any(x is None for r in rows for x in r):
        raise net.Unavailable("no record of the cloud toward the sun")
    return dict(az=round(az, 1), km=list(AWAY)) | {k: [round(x / 100, 3) for x in r] for k, r in zip(("low", "mid", "high"), rows)}


def _off(lat: float, lon: float, az: float, km: float) -> tuple[float, float]:
    """The place so many kilometres away along a bearing."""
    a, d, p = math.radians(az), km / 6371, math.radians(lat)
    q = math.asin(math.sin(p) * math.cos(d) + math.cos(p) * math.sin(d) * math.cos(a))
    far = lon + math.degrees(math.atan2(math.sin(a) * math.sin(d) * math.cos(p), math.cos(d) - math.sin(p) * math.sin(q)))
    return math.degrees(q), (far + 180) % 360 - 180


def _hour(t: datetime) -> int:
    return int((t.replace(minute=0, second=0, microsecond=0) - datetime(1900, 1, 1, tzinfo=timezone.utc)).total_seconds() // 3600)


def _place(lat: float, lon: float) -> int:
    return min(max(round((90 - lat) * 4), 0), 720) * 1440 + round((lon % 360) * 4) % 1440


def _open_meteo(lat: float, lon: float, t: datetime) -> dict:
    day = t.strftime("%Y-%m-%d")
    j = net.get_json(ARCHIVE, params=dict(latitude=round(lat, 3), longitude=round(lon, 3), start_date=day, end_date=day, hourly=HOURLY,
                                          wind_speed_unit="ms", timezone="UTC"))
    h = {k: v[t.hour] for k, v in j["hourly"].items() if k != "time"}
    if h.get("cloud_cover") is None:
        raise net.Unavailable("the weather record has a gap at this hour")
    return h


def _era5(lat: float, lon: float, t: datetime) -> dict:
    hour, cell = _hour(t), _place(lat, lon)
    names = ("2m_temperature", "2m_dewpoint_temperature", "total_precipitation", "snowfall", "snow_depth", "total_cloud_cover", "low_cloud_cover",
             "medium_cloud_cover", "high_cloud_cover", "10m_u_component_of_wind", "10m_v_component_of_wind")
    with ThreadPoolExecutor(len(names)) as pool:
        T, dew, rain, snow, lie, cover, low, mid, high, u, v = pool.map(lambda n: _cell(f"{ERA5}/{n}/{hour}.0.0", cell), names)
    if cover is None or T is None:
        raise net.Unavailable("ERA5 has no record of this hour yet")
    h = dict(temperature_2m=T - 273.15, cloud_cover=100 * cover)
    if dew is not None:
        wet = lambda c: math.exp(17.625 * c / (243.04 + c))
        h |= dict(dew_point_2m=dew - 273.15, relative_humidity_2m=min(100 * wet(dew - 273.15) / wet(T - 273.15), 100))
    for k, x in (("cloud_cover_low", low), ("cloud_cover_mid", mid), ("cloud_cover_high", high)):
        h |= {} if x is None else {k: 100 * x}
    # both are kept as metres of water: rain is told in millimetres, fallen snow in centimetres and lying snow in metres of snow,
    # taken as ten and four times as deep as the water in it
    h |= {} if rain is None else dict(precipitation=max(1000 * rain, 0))
    h |= {} if snow is None else dict(snowfall=max(1000 * snow, 0))
    h |= {} if lie is None else dict(snow_depth=max(4 * lie, 0))
    if u is not None and v is not None:
        h |= dict(wind_speed_10m=math.hypot(u, v), wind_direction_10m=math.degrees(math.atan2(-u, -v)) % 360)
    return {k: round(x, 3) for k, x in h.items()}


def _cell(url: str, n: int) -> float | None:
    """Number n out of a blosc-packed picture of the whole Earth, without fetching the rest of it."""
    head = net.piece(url, 0, 16)
    if head is None:
        return None
    flags, size, _, block = struct.unpack_from("<BBII", head, 2)
    if len(head) < 16 or flags & 2 or flags >> 5 != 1:
        raise net.Unavailable("ERA5 is packed in a way that is not known here")
    k = n * size // block
    a = struct.unpack("<I", net.piece(url, 16 + 4 * k, 4))[0]
    raw = net.piece(url, a, block + 64)  # a packed block is never longer than itself and its few counts
    whole = _unpack(raw, flags, size, min(block, struct.unpack_from("<I", head, 4)[0] - k * block), block)
    x = float(np.frombuffer(whole, "<f4")[n - k * block // size])
    return x if math.isfinite(x) else None


def _unpack(raw: bytes, flags: int, size: int, length: int, block: int) -> bytes:
    parts = 1 if flags & 16 or length < block else size  # a block is packed one byte of each number at a time, but for the last
    out, i, each = [], 0, length // parts
    for _ in range(parts):
        packed = struct.unpack_from("<i", raw, i)[0]
        body = raw[i + 4:i + 4 + packed]
        out.append(body if packed == each else pa.decompress(body, decompressed_size=each, codec="lz4_raw", asbytes=True))
        i += 4 + packed
    b = b"".join(out)
    return np.frombuffer(b, np.uint8).reshape(size, -1).T.tobytes() if flags & 1 else b


def sea(lat: float, lon: float, t: datetime) -> dict | None:
    """The waves of that hour on the open water nearest: how high (m), how long between two (s), and where from. The newest years come from the
    services' own models, those before from the reanalysis, which goes back to 1940."""
    t = t.astimezone(timezone.utc)
    day = t.strftime("%Y-%m-%d")
    for model in ("best_match", "era5_ocean"):
        try:
            j = net.get_json(MARINE, params=dict(latitude=round(lat, 2), longitude=round(lon, 2), start_date=day, end_date=day, models=model,
                                                 hourly="wave_height,wave_period,wave_direction", timezone="UTC"))
            got = {k: v[t.hour] for k, v in j["hourly"].items() if k != "time"}
        except (net.Unavailable, KeyError, TypeError, IndexError):
            continue
        if len(got) == 3 and all(v is not None for v in got.values()):
            return got
    return None
