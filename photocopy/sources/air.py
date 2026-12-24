"""What hung in the air: haze, smoke, dust and sea salt over any place, day by day (no key).

NOAA's GEFS-Aerosols follows them round the whole Earth and has been kept in the open since September 2020: how much of blue, green
and red light the whole depth of haze takes, how much of that is only sent on another way, how much of it is desert dust, and what
weighs in the air one breathes. For an older photo the same days of later years stand in, by what is usual among them, made as much
hazier or clearer as the smoke of that region's chimneys was then."""

from __future__ import annotations

import math
from datetime import datetime, timedelta, timezone

import numpy as np
from rasterio.io import MemoryFile

from .. import net

STORE = "https://noaa-gefs-pds.s3.amazonaws.com"
CREDIT = ("Haze, dust and smoke: GEFS-Aerosols, NOAA National Centers for Environmental Prediction (public domain)", "https://registry.opendata.aws/noaa-gefs/")
SINCE = datetime(2020, 10, 1, tzinfo=timezone.utc)
YEARS = 5  # as many are asked when the hour itself was not kept

# What the great regions sent up in some years, in millions of tons of sulphur dioxide with ammonia reckoned in: Stevens and others 2017,
# "MACv2-SP", Geoscientific Model Development 10, table 6. The middle of each lies at so many degrees north and east.
SMOKE_YEARS = (1850, 1900, 1950, 1980, 2005, 2014)
SMOKE = {(49.4, 20.6): (1, 8.95, 18.26, 56.80, 16.41, 11.35), (40.1, -82.5): (.5, 7.65, 24.09, 29.32, 17.45, 7.39),
         (30.0, 114.0): (.1, .17, 1.69, 14.72, 37.36, 34.89), (23.3, 88.0): (.1, .18, 1.57, 9.18, 17.17, 22.89)}
MADE = .6  # as much of the haze over the middle of such a region is people's doing today; the rest is as old as the wind
REACH = 1500.0  # km from there, and it is down to six tenths of that

# what is read, by the words that name it in the file's own index
FIELDS = dict(
    blue=(":AOTK:", "Total aerosol", ">=4.3e-07"), green=(":AOTK:", "Total aerosol", ">=5.45e-07"), red=(":AOTK:", "Total aerosol", ">=6.2e-07"),
    sent=(":SCTAOTK:", "Total aerosol", ">=5.45e-07"), dust=(":AOTK:", "Dust", ">=5.45e-07"),
    fine=(":PMTF:surface", "Total aerosol", "<2.5e-06"), all=(":PMTC:surface", "Total aerosol", "<1e-05"))


def at(lat: float, lon: float, t: datetime, damp: float | None = None) -> tuple[dict, bool]:
    """{near, depth, tint, white, dust} as the viewer's atmosphere.ts wants them, and whether they are of that very hour.
    `damp` is the relative humidity in per cent: haze drinks from damp air and swells."""
    t = t.astimezone(timezone.utc)
    if SINCE <= t <= datetime.now(timezone.utc) - timedelta(hours=9):
        try:
            return _air(_hour(lat, lon, t), damp), True
        except net.Unavailable:
            pass
    last = datetime.now(timezone.utc) - timedelta(days=2)
    days = [_on(t, y) for y in range(last.year - YEARS, last.year + 1)]
    got = [f for f in net.many(lambda d: _try(lat, lon, d), [d for d in days if SINCE <= d <= last]) if f]
    if not got:
        raise net.Unavailable("no record of the haze")
    usual, more = {k: float(np.median([f[k] for f in got])) for k in got[0]}, then(lat, lon, t.year + t.timetuple().tm_yday / 366)
    dust = min(max(usual["dust"] / max(usual["green"], 1e-4), 0), 1)
    # dust and coarse grains blew about then as now
    for k in ("blue", "green", "red", "sent"):
        usual[k] *= 1 + (more - 1) * (1 - dust)
    usual["all"], usual["fine"] = usual["all"] + usual["fine"] * (more - 1), usual["fine"] * more
    return _air(usual, damp), False


def then(lat: float, lon: float, year: float) -> float:
    """How many times as much fine haze hung there in that year as does now."""
    more = 1.0
    for (y, x), sent in SMOKE.items():
        a, b, c = math.radians(lat), math.radians(y), math.radians(lon - x)
        far = 6371 * math.acos(min(max(math.sin(a) * math.sin(b) + math.cos(a) * math.cos(b) * math.cos(c), -1), 1))
        if far < 3 * REACH:
            more += MADE * math.exp(-.5 * (far / REACH) ** 2) * (float(np.interp(year, SMOKE_YEARS, sent)) / sent[-1] - 1)
    return max(more, .3)


def _on(t: datetime, year: int) -> datetime:
    return t.replace(year=year, day=28 if (t.month, t.day) == (2, 29) else t.day)


def _try(lat: float, lon: float, t: datetime) -> dict | None:
    try:
        return _hour(lat, lon, t)
    except net.Unavailable:
        return None


def _hour(lat: float, lon: float, t: datetime) -> dict:
    """The seven numbers over one place, from the run that began at midnight."""
    step = round((t.hour + t.minute / 60) / 3) * 3
    url = f"{STORE}/gefs.{t:%Y%m%d}/00/chem/pgrb2ap25/gefs.chem.t00z.a2d_0p25.f{step:03d}.grib2"
    index = net.get(url + ".idx", missing_ok=True)
    if index is None:
        raise net.Unavailable("no haze was recorded that day")
    lines = index.decode().splitlines()
    spans = {}
    for k, words in FIELDS.items():
        i = next((i for i, l in enumerate(lines) if all(w in l for w in words)), None)
        if i is None or i + 1 == len(lines):
            raise net.Unavailable(f"the haze record has no {k}")
        spans[k] = int(lines[i].split(":")[1]), int(lines[i + 1].split(":")[1])
    return dict(zip(spans, net.many(lambda s: _read(net.piece(url, s[0], s[1] - s[0]), lat, lon), spans.values())))


def _read(raw: bytes | None, lat: float, lon: float) -> float:
    if raw is None:
        raise net.Unavailable("the haze record is not there")
    with MemoryFile(raw) as f, f.open() as d:
        a, west = d.read(1), d.transform.c
    # quarter degrees from the north pole and from wherever the reader cut the Earth open; between the four round the place
    y, x = min(max((90 - lat) * 4, 0), 720 - 1e-6), ((lon - west - .125) % 360) * 4
    j, i = int(y), int(x)
    v, u = y - j, x - i
    q = a[[j, j, j + 1, j + 1], [i % 1440, (i + 1) % 1440] * 2]
    return float(q @ [(1 - u) * (1 - v), u * (1 - v), (1 - u) * v, u * v])


def swell(damp: float) -> float:
    """How much more haze hides at this humidity than when it is dry."""
    return min(max((.65 / max(1 - damp / 100, .02)) ** .6, 1), 5)


def _air(f: dict, damp: float | None) -> dict:
    # what a gram of it hides: fine haze some 3.5 square metres and more when damp, coarse grains of dust and salt 0.6
    fine, coarse = max(f["fine"], 0) * _micro(f), max(f["all"] - f["fine"], 0) * _micro(f)
    near = 1e-6 * (3.5 * fine * swell(55 if damp is None else damp) + .6 * coarse)
    # the model forgets the last of the haze over clean country, and some of what hangs over great cities
    depth = min(max(f["green"], .035, near * 1000), 4)
    white = min(max(f["sent"] / max(f["green"], 1e-4), .75), .995)
    dust = min(max(f["dust"] / max(f["green"], 1e-4), 0), 1)
    # iron in desert dust drinks blue: that is what makes such a sky cream and not white
    return dict(near=float(f"{min(max(near, 2.5e-6), 2e-3):.3g}"), depth=round(depth, 4),
                tint=[round(min(max(f[k] / max(f["green"], 1e-4), .4), 1.9), 3) for k in ("red", "green", "blue")],
                white=[round(min(white + .02 * dust, .99), 3), round(white, 3), round(white - .07 * dust, 3)], dust=round(dust, 2))


def _micro(f: dict) -> float:
    """Micrograms to the unit: some of the files count in kilograms and some in micrograms."""
    return 1e9 if f["all"] < 1e-3 else 1.0
