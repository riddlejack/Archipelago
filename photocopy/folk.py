"""Who is about in a place, for anywhere on Earth: how they look and dress, the hours they keep, how busy it is.

Nobody here is anybody. Every person is made up, and the receipt says so; what is not made up is what the place is like: who
lives there and what is worn there now (folk_tables.py), the day of the week and of the year, the sun, the weather of the hour
or, without a record of it, of the month, and the map, which says where people do things (folk_spots.py). The object written
here is described in viewer/src/folk.ts.
"""

from __future__ import annotations

import functools
import math
from datetime import date, datetime, timedelta, timezone
from types import SimpleNamespace

import numpy as np

from . import buildings, crush, geo
from . import folk_tables as T
from .sources import climate

HOUR = np.arange(24.0)
YOUNG_IN_SCHOOL = (7, 16)


def _bump(at: float, wide: float) -> np.ndarray:
    d = (HOUR - at + 12) % 24 - 12
    return np.exp(-d * d / (2 * wide * wide))


def _span(a: float, b: float, soft: float = .5) -> np.ndarray:
    """1 between two hours, which may lie past midnight."""
    s = lambda v: 1 / (1 + np.exp(-np.clip(v / (soft * .45), -40, 40)))
    return np.max([s(HOUR + k - a) * s(b - HOUR - k) for k in (-24, 0, 24)], 0)


# ------------------------------------------------------------------------------------------------ where

@functools.lru_cache(maxsize=1)
def _zones() -> dict[str, str]:
    """The country of each time zone, for when the map gave none."""
    from importlib import resources
    from pathlib import Path
    for f in (Path("/usr/share/zoneinfo/zone.tab"), *([resources.files("tzdata") / "zoneinfo" / "zone.tab"] if _has("tzdata") else [])):
        try:
            return {q[2]: q[0] for q in (r.split("\t") for r in f.read_text().splitlines() if r and r[0] != "#")}
        except OSError:
            continue
    return {}


def _has(name: str) -> bool:
    from importlib.util import find_spec
    return find_spec(name) is not None


def country(lat: float, lon: float) -> str | None:
    import tzfpy
    return _zones().get(tzfpy.get_tz(lon, lat))


def _built(w) -> float:
    """Square kilometres of town within four kilometres."""
    c = (w.data.get("covers") or [None, None])[1:2]
    if c and c[0] is not None:
        return float((c[0] == 50).mean()) * (2 * w.grids[1].half / 1000) ** 2
    b = (w.data.get("mid") or {}).get("building") or []
    if b:
        return min(sum(f.geom.area for f in b) / 1e6 * 3.2, 64)
    return 25. if w.place.get("locality") else 1.


def where(w) -> SimpleNamespace:
    """The place and moment as everything below asks for it."""
    from .photo import zone
    lat, lon, cc = w.frame.lat, w.frame.lon, (w.place.get("cc") or "").upper()
    cc = cc if cc in T.FIGURES else country(lat, lon) or cc
    rc = (w.place.get("rc") or "").upper()
    local = w.when.astimezone(zone(lat, lon))
    km2 = _built(w)
    # 0 is open country, .3 a village, .6 a town, 1 the middle of a large city
    town = float(np.clip((math.log10(km2 + .05) + .45) / 1.95, 0, 1))
    # fields at the edge of a town are fields
    c, near = (w.data.get("covers") or [None])[0], w.data.get("near") or {}
    if c is not None and near:
        town *= float(np.clip(.3 + 5 * (c == 50).mean() + len(near.get("place", [])) / 60 + len(near.get("building", [])) / 500, 0, 1))
    near = []
    for name, (la, lo, reach, _) in T.CITIES.items():
        d = math.hypot((la - lat) * 111.2, (lo - lon) * 111.2 * math.cos(math.radians(lat)))
        if d < reach:
            near.append((reach, name))
    p = SimpleNamespace(lat=lat, lon=lon, cc=cc, rc=rc, height=float(w.origin_elevation), local=local, hour=local.hour + local.minute / 60, month=local.month, week=(local.weekday() + 1) % 7,
                        town=town, km2=km2, city=min(near)[1] if near else None, part=T.PARTS.get(cc, "africa"), pious=cc in T.MOSLEM.split() and rc not in ("ID-BA", "ID-NT", "ID-SA", "ID-PA", "ID-PB", "TR-62", "SS"))
    p.off = T.OFF.get(rc) or T.OFF.get(cc) or (6, 0)
    if cc == "NP" and local.date() >= date(2026, 4, 5):
        p.off = (6, 0)
    p.half = T.HALF.get(cc, 6 if p.off == (0,) else None)
    p.feast, p.crowd, p.sights, p.free = feast(p)
    p.rest = p.week in p.off or p.free
    p.fast = 0. if not p.pious or p.feast or not _ramadan(local.date(), lon) else .4 if cc in "TR AL XK AZ KZ KG UZ TN SN BF SL KM TJ" else 1.
    return p


# ------------------------------------------------------------------------------------------------ the calendar

def _moon(k: float) -> datetime:
    """The kth new moon since 2000, or full one at a half; good to an hour or so."""
    t = k / 1236.85
    r = math.radians
    m, mp, f = r(2.5534 + 29.1053567 * k), r(201.5643 + 385.81693528 * k + .0107582 * t * t), r(160.7108 + 390.67050284 * k)
    jd = 2451550.09766 + 29.530588861 * k + .00015437 * t * t - .407 * math.sin(mp) + .1725 * math.sin(m) + .0161 * math.sin(2 * mp) + .0104 * math.sin(2 * f) + .0074 * math.sin(mp - m) - .0051 * math.sin(mp + m)
    return datetime(2000, 1, 1, 12, tzinfo=timezone.utc) + timedelta(days=jd - 2451545.0008)


def _moon_from(d: date, full: bool, lon: float) -> date:
    """The first new or full moon from a date on, by the sun's clock there."""
    k = math.floor((d.toordinal() - date(2000, 1, 6).toordinal()) / 29.530588861) - 2 + (.5 if full else 0)
    while True:
        t = (_moon(k) + timedelta(hours=lon / 15)).date()
        if t >= d:
            return t
        k += 1


def _easter(y: int, east: bool) -> date:
    if east:
        d = (19 * (y % 19) + 15) % 30
        e = (2 * (y % 4) + 4 * (y % 7) - d + 34) % 7
        return date(y, (d + e + 114) // 31, (d + e + 114) % 31 + 1) + timedelta(days=13)
    a, b, c = y % 19, y // 100, y % 100
    h = (19 * a + b - b // 4 - (b - (b + 8) // 25 + 1) // 3 + 15) % 30
    q = (32 + 2 * (b % 4) + 2 * (c // 4) - h - c % 4) % 7
    m = (a + 11 * h + 22 * q) // 451
    return date(y, (h + q - 7 * m + 114) // 31, (h + q - 7 * m + 114) % 31 + 1)


def _hijri(year: int, month: int, lon: float) -> date:
    """The first day of a Muslim month: the counted calendar finds the month and the moon the day, about when the thin crescent is first seen."""
    n = 1948439 + math.ceil(29.5 * (month - 1)) + (year - 1) * 354 + (3 + 11 * year) // 30
    about = date.fromordinal(n - 1721424)
    t = min((_moon(k) for k in range(*(round((about.toordinal() - 730125) / 29.530588861) + q for q in (-1, 3)))), key=lambda m: abs((m.date() - about).days))
    t += timedelta(hours=3)  # as Mecca sees it, and a day later where India's sky decides
    return (t + timedelta(days=1 if t.hour < 15 else 2)).date() + timedelta(days=1 if 60 < lon < 93 else 0)


def _hijri_near(d: date, month: int, lon: float) -> date:
    y = round((d - date(622, 7, 19)).days / 354.367) + 1
    return min((_hijri(q, month, lon) for q in (y - 1, y, y + 1)), key=lambda q: abs((q - d).days))


def _ramadan(d: date, lon: float) -> bool:
    return any(a <= d < b for a, b in [(_hijri_near(d, 9, lon), _hijri_near(d + timedelta(days=15), 10, lon))])


def _tishri(y: int) -> date:
    """The Jewish new year that falls in a year of ours."""
    y += 3761
    months = (235 * y - 234) // 19
    parts = 12084 + 13753 * months
    day = months * 29 + parts // 25920
    start = lambda q: q + 1 if (3 * (q + 1)) % 7 < 3 else q

    def elapsed(q):
        m = (235 * q - 234) // 19
        return start(m * 29 + (12084 + 13753 * m) // 25920)
    day = elapsed(y)
    day += 2 if elapsed(y + 1) - day == 356 else 1 if day - elapsed(y - 1) == 382 else 0
    return date.fromordinal(day - 1373427)


def _falls(rule: str, d: date, lon: float) -> bool:
    """Whether one of folk_tables.FEASTS falls on this day."""
    head, _, off = rule.partition("+") if "+" in rule else (rule, "", "0")
    if rule[0].isdigit():
        return f"{d.month:02d}-{d.day:02d}" == rule
    if head.startswith("nth"):
        _, m, wd, n = head.split(":")
        if d.month != int(m) or d.isoweekday() % 7 != int(wd):
            return False
        return (d.day - 1) // 7 + 1 == int(n) if int(n) > 0 else (d + timedelta(days=7)).month != d.month
    if head.startswith("moon"):
        _, start, kind = head.split(":")
        kind, _, back = kind.partition("-")
        m, q = (int(v) for v in start.split("-"))
        return any(_moon_from(date(y, m, q), kind == "full", lon) + timedelta(days=int(off) - int(back or 0)) == d for y in {d.year, (d - timedelta(days=40)).year})
    name, sign, less = head.partition("-")
    k = int(off) - int(less or 0)
    if name in ("easter", "pascha"):
        return _easter(d.year, name == "pascha") + timedelta(days=k) == d
    if name == "yomkippur":
        return any(_tishri(y) + timedelta(days=9 + k) == d for y in (d.year, d.year + 1))
    return _hijri_near(d - timedelta(days=k), dict(eid=10, adha=12, ashura=1)[name], lon) + timedelta(days=k + dict(adha=9, ashura=9).get(name, 0)) == d


def feast(p) -> tuple[str | None, float, float, bool]:
    """What this day is, how busy it makes pavements and sights, and whether people are off work."""
    d = p.local.date()
    for rule, places, streets, sights, name in T.FEASTS:
        if (p.cc in places.split() or p.rc and p.rc in places.split()) and _falls(rule, d, p.lon):
            return name, streets, sights, name not in ("Christmas Eve", "New Year's Eve", "the Lantern Festival", "Holy Week", "Saint Patrick's Day", "the Day of the Dead", "Our Lady of Guadalupe")
    if p.cc in T.MIDSUMMER.split() and d.month == 6 and 19 <= d.day <= 26 and d.weekday() in (4, 5) and 19 <= (d - timedelta(days=d.weekday() - 4)).day <= 25:
        return "Midsummer", .35 if p.town > .5 else 1.3, 1.5, True
    return None, 1., 1., False


# ------------------------------------------------------------------------------------------------ the air

def _feels(t, damp, wind, sun=0.):
    """Steadman's outdoor temperature in the warm, wind chill in the cold, a little more in the sun."""
    t, wind = np.asarray(t, float), np.asarray(wind, float)
    e = 6.105 * np.exp(17.27 * damp / (237.7 + damp))
    warm = t + .33 * e - .70 * wind - 4.0
    k = np.maximum(wind * 3.6, 4.8) ** .16
    cold = np.minimum(13.12 + .6215 * t - 11.37 * k + .3965 * t * k, t)
    m = np.clip((t - 10) / 10, 0, 1)
    return cold * (1 - m) + warm * m + 2.5 * sun


def air(w, p) -> SimpleNamespace:
    """The hour, the whole day round it, and what the month is like there."""
    m = climate.months(p.lat, p.lon, p.height)
    day = {k: climate.of_day(v, p.month, p.local.day) for k, v in m.items()}
    noon = 12 + (p.local.utcoffset().total_seconds() / 3600 - p.lon / 15)  # when the sun stands highest, by the clock
    midnight = p.local.replace(hour=0, minute=0, second=0, microsecond=0)
    alt = np.array([geo.sun(p.lat, p.lon, midnight + timedelta(hours=float(h)))[0] for h in HOUR])
    # coldest about sunrise, warmest three hours after noon; the daily range is of the extremes, the hours keep a little inside it
    d = (HOUR - noon - 2.8 + 12) % 24 - 12
    wave = np.where(d > -9, np.cos(np.clip(d / np.where(d < 0, 9, 15) * np.pi, -np.pi, np.pi)), -1)
    temp = day["warm"] + .46 * day["swing"] * (wave - wave.mean())
    wind = day["wind"] * (.8 + .35 * np.clip(np.sin(np.radians(alt * 2)), 0, 1))
    wet, snowing, bright, cover = 0., False, 1., None
    r = w.data.get("weather")
    k = int(p.hour) % 24
    if r and r.get("temperature_2m") is not None:
        temp = temp + (r["temperature_2m"] - np.interp(p.hour, HOUR, temp))
        damp = r.get("dew_point_2m")
        damp = r["temperature_2m"] - (100 - (r.get("relative_humidity_2m") or 60)) / 5 if damp is None else damp
        wind = np.full(24, float(r.get("wind_speed_10m") or 0))
        wet = float(r.get("precipitation") or 0)
        snowing = wet > 0 and ((r.get("snowfall") or 0) > 0 or r["temperature_2m"] < .5)
        c = (r.get("cloud_cover") or 0) / 100
        cover, bright = r.get("snow_depth"), 1 - .75 * c ** 3.4
    else:
        damp = day["warm"] - day["damp"]
    sun = bright * np.clip(alt / 12, 0, 1)
    feels = _feels(temp, np.minimum(damp, temp), np.minimum(wind, 14) * .75, sun)
    lies = (cover or 0) > .02 if cover is not None else _white(w, day, m, p)
    # snow falls or would, and lies: what people have on their feet
    return SimpleNamespace(feels=feels, temp=temp, alt=alt, noon=noon, wet=wet, wind=float(np.interp(p.hour, HOUR, wind)), sun=float(np.interp(p.hour, HOUR, sun)), now=float(np.interp(p.hour, HOUR, feels)), snow=bool(snowing or lies), lies=bool(lies),
                           month=m, warm=day["warm"], usual=float(m["warm"].mean()), told=bool(r), light=_light(alt), key=k)


def _white(w, day, m, p) -> bool:
    """Whether snow lies: what the ground was painted as, or else a month well under freezing that is not dry."""
    k = (w.data.get("classes") or [None])[0]
    if k is not None and float((k == 9).mean()) > .3:
        return True
    if day["warm"] < 2.5 and any(f.props.get("subtype") == "winter_sports" for f in (w.data.get("near") or {}).get("land_use", [])):
        return True  # runs are kept white
    return day["warm"] < -2.5 and m["wet"][m["warm"] < 0].sum() > .04


def _light(alt: np.ndarray) -> tuple[float, float]:
    """When it gets light and dark by the clock; 0, 24 where it stays light and 12, 12 where it stays dark."""
    up = alt > -4
    if up.all():
        return 0., 24.
    if not up.any():
        return 12., 12.
    x = np.linspace(0, 24, 481)
    lit = np.interp(x, np.append(HOUR, 24), np.append(alt, alt[0])) > -4
    i = np.flatnonzero(lit)
    if lit[0] and lit[-1]:  # light over midnight
        j = np.flatnonzero(~lit)
        return float(x[j[-1]]), float(x[j[0]]) + 24
    return float(x[i[0]]), float(x[i[-1]])


def ease(p, a, feels=None) -> np.ndarray:
    """How willing people are to be out, by the warmth. They are used to their own weather."""
    f = a.feels if feels is None else np.asarray(feels, float)
    f = np.where(f < 12, f + .45 * max(0, 8 - a.warm), f - min(.9 * max(0, a.warm - 24), 4))
    return np.interp(f, [-30, -18, -6, 4, 14, 28, 33, 38, 43, 48], [.25, .45, .72, .9, 1, 1, .92, .72, .42, .2])


def idle(p, a, feels=None) -> np.ndarray:
    """The same for sitting about, which wants more warmth; northerners are content with less."""
    f = a.feels if feels is None else np.asarray(feels, float)
    f = np.where(f < 24, f + np.clip((14 - a.usual) * .5, 0, 5), f - .3 * max(0, a.warm - 26))
    return np.interp(f, [2, 9, 15, 20, 30, 35, 40, 45], [.02, .12, .5, 1, 1, .6, .22, .04])


# ------------------------------------------------------------------------------------------------ the hours

def hours(p, a, strangers: float = 0.) -> dict[str, np.ndarray]:
    """Clocks by what is done, each the share of its own busiest hour."""
    up, start, noon, siesta, stop, dine, stroll, bed = T.CLOCKS[T.CLOCK.get(p.cc, "mid")]
    awake_city = p.city in T.SLEEPLESS or p.town > .9 and p.cc in ("KR", "EG", "JP", "VN") or p.rc == "US-NV" and p.town > .8
    bed += 1.2 * awake_city
    dawn, dusk = a.light
    late = p.week in (5, 6) if p.off == (6, 0) or 6 in p.off else p.week in (4, 5)  # a night before a day off
    bed += .8 if late else 0
    if p.fast:
        stroll, bed, dine = max(stroll, .9), bed + 1.6 * p.fast, dusk + .3
    lit = np.clip((a.alt + 6) / 6, 0, 1)  # 0 when it is night
    warm = ease(p, a)
    sit = idle(p, a)
    town = p.town
    lamp = lit + (1 - lit) * (.25 + .75 * town ** .6)  # where streets are lamplit the dark keeps fewer in
    # the far north goes about its day in the dark all winter
    if a.alt.max() < 3 or a.alt.min() > -8:
        lamp = np.maximum(lamp, .8 * _span(up, bed - 1.5))
    out = {}
    eve = (.25 + .85 * stroll) * _span(stop + .6, dine + 2.2 * stroll + .3 + town * (.9 * late + 1.3 * awake_city), 1.2) + .8 * stroll * _bump(dine + 1.4, 1.5)
    awake = np.maximum(_span(up - .3, bed, .9), .035 if town > .7 else .008)
    early = p.part in ("east-asia", "south-east-asia", "south-asia", "africa")
    rest = 1 - siesta * .75 * _span(noon + .8, noon + 3.2, .8) * (1 if a.feels.max() > 24 else .45)
    if p.rest:
        # where people are up with the sun, a day off begins early too, with the temple, the well and the market
        go = .85 * _span(min(start + 2.2, up + 3) if early else start + 2.2, stop + 1.6, 1.6) + .4 * _bump((noon + stop) / 2 + .8, 1.7) + .30 * _bump(up + 2.2, 1.0)
    else:
        go = .95 * _bump(start - .4, .75 + .35 * town) + (.95 if early else .55) * _span(start + .4, stop, .9) + .4 * _bump(noon + .3, .8) + .95 * _bump(stop + .5, 1.0)
    # hot countries, and poor ones, are on their feet with the sun; elsewhere it is dogs and bakers
    go = go + {"south-east-asia": .75, "africa": .65, "south-asia": .5, "east-asia": .45, "latin-america": .3, "caribbean": .3}.get(p.part, .08) * _bump(max(dawn + .9, up + .6), 1.1)
    out["street"] = (go * rest + eve) * awake * warm * lamp
    out["work"] = _span(start, stop, .6) * (1 - .35 * _bump(noon + .4, .6)) * (1 - siesta * .5 * _span(noon + .5, noon + 2.5)) * warm
    out["school"] = _bump(start - .2, .4) + .6 * _bump(noon + .2, .5) + _bump(min(stop - 2, 15.2), .7) + .12 * _span(start, 15)
    out["leisure"] = (_span(start + 1.8, stop + 1.2, 1.8) * (.65 + .35 * _bump(15.2, 2.4)) if p.rest else .4 * _span(start + 1, stop, 1.2) + .85 * _bump(stop + .7, 1.4) + .25 * _bump(noon + .4, .7))
    # where the day is too hot to sit out, parks fill after dark
    hot = float(np.clip((a.feels.max() - 36) / 6, 0, 1)) * town
    out["leisure"] = (out["leisure"] + hot * _span(dusk, bed - 1.2)) * sit * np.maximum(lit, .06 + .8 * hot)
    meals = 1.0 * _bump(noon + .4, .75) + .95 * _bump(dine + .3, 1.1) + (.35 + .25 * p.rest) * _span(start + 1, dine, 1.5) + .3 * _bump(up + 1.6, .8)
    if p.fast:
        meals = meals * np.where((HOUR > dawn - 1) & (HOUR < dusk - .1), 1 - .95 * p.fast, 1) + 1.1 * _bump(dusk + .6, .8)
    out["meals"] = meals * np.maximum(sit, .15 * (a.feels > 5))
    out["evening"] = (_span(min(stop + 1 - 1.5 * p.rest, dusk - 1.2), bed - .6, 1.4) * (.55 + .45 * _bump(dine + 1.6, 1.6))) * warm
    out["halqa"] = _span(max(dusk - 3.5, 14.5), bed - .3, 1.6) * (.6 + .4 * _bump(dusk + 1.5, 2)) * warm
    out["night"] = _span(dine + 1, bed + 2.2, 1.6) * (.45 + .55 * _bump(min(dine + 3.2, bed), 2.0))
    out["worship"] = np.zeros(24)
    out["mosque"], out["church"] = prayers(p, a), (_bump(7.8 if p.cc in ("ET", "ER") else 9.4 if p.part == "africa" else 10.6, 1.5 if p.part == "africa" else 1.0) + .45 * _bump(18.4, .7) if p.week == 0 or (p.feast and not p.pious) else .5 * _bump(8.2, .8) + .6 * _bump(18.2, .8) + .16 * _span(9, 18))
    out["temple"] = _bump(dawn + .9, 1.1) + .8 * _bump(dusk + .3, 1.0) + .30 * _span(dawn, dusk + 1.5)
    out["dusk"] = _bump(dusk + .35, .55) if 0 < dusk < 24 else np.zeros(24)
    out["synagogue"] = _bump(9.8, 1.2) if p.week == 6 else _bump(dusk - .4, .7) if p.week == 5 else .6 * _bump(7.2, .7) + .6 * _bump(dusk, .6)
    main = "mosque" if p.pious else "temple" if p.rc == "ID-BA" else "synagogue" if p.cc == "IL" else "temple" if p.cc in ("IN", "NP", "BT", "LK", "MM", "TH", "LA", "KH", "MN", "JP", "TW", "CN", "VN", "MU", "KR", "HK", "MO") else "church"
    out["worship"] = out[main]
    shy = p.part in ("east-asia", "south-east-asia", "south-asia")
    swim = np.maximum(.75 * _bump(max(dawn + .8, 6), 1.0), _bump(min(dusk - 1.2, 17.2), 1.4)) + .25 * _span(8, 17) if shy else _bump(14.2 if stop < 19 else 16, 2.6) + .15 * _span(8, 19)
    out["beach"] = swim * sit * lit
    out["surf"] = (_bump(dawn + 2, 1.6) + .7 * _span(dawn + .5, dusk - .3, 1) + .5 * _bump(dusk - 1.6, 1.2)) * lit
    out["sport"] = ((_bump(11, 1.4) + _bump(16.2, 1.8)) if p.rest else .15 * _span(10, 15) + _bump(min(stop + 1, max(dusk - .8, 16.5)), 1.2)) * warm * np.maximum(lit, .22 * town * _span(up, 21.5))
    out["exercise"] = _bump(max(dawn + .7, up + .5), .8) * (1 if early else .8) + (.55 if early else 0) * _bump(max(dusk + .8, dine + .9), .9) + (0 if early else .2) * _span(9, 18)
    out["jog"] = (_bump(max(up + .3, min(dawn + .4, 7.2)), .8) + .8 * _bump(stop + 1, 1.0) + .22 * _span(8, 19) if not p.rest else _bump(max(up + 2, dawn + 1), 1.5) + .4 * _bump(17, 1.4) + .25 * _span(8, 19)) * warm * np.maximum(lit, .4 * town)
    crop = _span(dawn + .3, min(noon - .8, 11.5), .8) + .8 * _span(noon + 2, dusk - .4, .8) + .3 * _span(dawn + .5, dusk - .5)
    out["farm"] = (crop if T.BY_HAND.get(p.cc, .04) > .2 else _span(max(start - 1, dawn), min(dusk, 20), 1)) * (warm if a.feels.max() > 24 else np.maximum(warm, .5)) * np.maximum(lit, .03)
    out["fish"] = (_bump(dawn + 1, 1.3) + .8 * _bump(dusk - 1, 1.3) + .6 * _span(dawn, dusk, 1)) * np.maximum(lit, .08)
    out["trail"] = _span(max(8.5, dawn + .5), dusk - 1.2, 1.4) * (.55 + .45 * _bump(12.6, 2.4)) * lit * np.maximum(warm, .3)
    out["sights"] = _span(9.4, 18, 1.2) * (.62 + .38 * np.maximum(_bump(11.3, 1.2), _bump(15.2, 1.7))) * rest * warm + .25 * stroll * _bump(dine + .6, 1.4)
    # where most of those about have come to see the place, its streets keep their hours
    out["street"] = (1 - strangers) * out["street"] / max(out["street"].max(), 1e-6) + strangers * (out["sights"] + .75 * stroll * _bump(dine + 1, 1.7) * warm)
    # somebody is always on the way home or to an early shift
    out["street"] = np.maximum(out["street"] / max(out["street"].max(), 1e-6), (.003 + .017 * town ** 2 + .02 * awake_city) * warm)
    low = _bump(dusk - .7, .75) if 0 < dusk < 24 else 0
    out["view"] = .5 * out["sights"] / max(out["sights"].max(), 1e-6) + low + .16 * (_bump(dawn + .4, .5) if 0 < dawn else 0)
    # by day for the thing itself, which somebody is always looking at, and once more for the light
    out["famous"] = np.maximum(np.maximum(out["sights"] / max(out["sights"].max(), 1e-6), out["view"] / max(out["view"].max(), 1e-6)), .75 * lit * _span(8.5, 21, 1) * warm / max(warm.max(), 1e-6))
    out["famous"] = np.maximum(out["famous"], .3 * lit * _span(6, 21.5, 1))  # (a few come for the first light: nobody at all by Tower Bridge at half past seven in June)
    trade = {"east-asia": (6.2, .75), "south-east-asia": (6.3, .85), "south-asia": (10.5, .95), "middle-east": (10.8, .85), "gulf": (9.5, 1.2), "africa": (10.5, .25), "inner-asia": (11, .1), "latin-america": (10.6, .15), "caribbean": (9.5, .15)}.get(p.part, (10.8, 0))
    out["market"] = (_bump(trade[0], 1.8 if trade[0] < 8 else 2.3) + .42 * _span(max(trade[0] - 1, 7), stop, 1) * rest + trade[1] * _bump(dine + .2, 1.6) + (.9 * _bump(dusk - 1.6, 1.2) if p.fast else 0)) * warm * lamp
    out["ski"] = _span(9.2, 16, .8) * (.75 + .25 * _bump(11.3, 1.3)) * np.maximum(lit, .1)
    out["bus"] = _bump(start - .7, .8) + .9 * _bump(stop + .3, 1.1) + .35 * _span(up, bed - 1, 1) if not p.rest else _span(up + 1.5, bed - 1, 1.5) * (1 - .6 * _span(20.5, bed + 2, 1.5))
    out["always"] = np.ones(24)
    return {k: v / max(v.max(), 1e-6) if v.max() > 1e-4 else np.zeros(24) for k, v in out.items()}


def prayers(p, a) -> np.ndarray:
    """The five prayers by the sun, and on a Friday the one that fills the street."""
    dawn, dusk = a.light
    noon = a.noon if 10 < a.noon < 15 else 12.5
    five = [(max(dawn - .4, 3.5), .35), (noon + .45, .7), ((noon + dusk) / 2 + .7, .55), (dusk + .1, .9), (dusk + 1.6, .8 + 1.2 * bool(p.fast))]
    v = sum(k * _bump(t, .33) for t, k in five) + .03
    return v + (6 if p.week == 5 else 0) * _bump(noon + .55, .55) + (7 * _bump(dawn + .7, .6) if p.feast and p.feast.startswith("Eid") else 0)


# ------------------------------------------------------------------------------------------------ the people

def _groups(p) -> list[tuple[float, str, str]]:
    """Share, look and way of dressing of whoever lives here, from the smallest place that has a line of its own."""
    read = lambda s: [(float(a), b, c) for a, b, c in (q.split() for q in s.split(";"))]
    find = lambda table, key: next((read(v) for k, v in table.items() if key in k.split()), None)
    high = p.height > (1900 if p.cc == "EC" else 2200)
    if p.city:
        return read(T.CITIES[p.city][3])
    if p.cc == "US" and p.rc[3:] in T.STATES:
        w, b, l, a, n = T.STATES[p.rc[3:]]
        way = "cowboy" if p.rc[3:] in T.WEST else "american" if p.town < .8 else "plain"
        out = [(w, "west", way), (l, "mestizo", way), (b, "afro-american", way), (a * .6, "filipino" if p.rc == "US-HI" else "han-south", "plain"), (a * .4, "polynesian" if p.rc == "US-HI" else "north-india", "plain"), (n, "inuit" if p.rc == "US-AK" else "native", way)]
        # country districts are paler than their state's towns, but for the old South, the border and the reservations
        k = 1 + .5 * (1 - p.town)
        return [(s * (k if g == "west" else 1), g, d) for s, g, d in out]
    if p.cc == "PE" and high:
        t = p.town
        return [(30 + 45 * (1 - t), "andean", "andes"), (68 - 45 * (1 - t), "mestizo", "plain"), (2, "latin", "plain")]
    if p.cc == "BO" and high:
        return [(68 + 22 * (1 - p.town), "andean", "aymara"), (30 - 22 * (1 - p.town), "mestizo", "plain")]
    if p.cc == "EC" and high:
        return [(14 + 42 * (1 - p.town), "andean", "ecuador"), (84 - 42 * (1 - p.town), "mestizo", "plain")]
    if p.cc == "NG" and not p.rc.endswith(("-LA", "-OY", "-OG", "-OS", "-EK", "-ON")):
        north = float(np.clip((p.lat - 7.6) / 2.6, 0, 1))
        return [q for q in ((100 * north, "sahel", "north-nigeria"), (100 - 100 * north, "west-africa", "south-nigeria")) if q[0] > 4]
    if p.cc == "TZ" and p.town < .35 and -4.2 < p.lat < -1.2 and 34.3 < p.lon < 38:
        return [(50, "nilote", "maasai"), (50, "bantu", "tanzania")]
    got = find(T.REGIONS, p.rc) if p.rc else None
    if got is None and p.cc == "CN" and p.lat < 32:
        got = read("100 han-south china")
    return got or find(T.PEOPLE, p.cc) or _far(p)


def _nation(p) -> list[tuple[float, str, str]]:
    if p.cc == "US":
        return [(80., "west", "american"), (10., "mestizo", "american"), (6., "han-south", "plain"), (4., "afro-american", "plain")]
    s = next((v for k, v in T.PEOPLE.items() if p.cc in k.split()), None)
    return [(float(a), b, c) for a, b, c in (q.split() for q in s.split(";"))] if s else _far(p)


def _far(p) -> list[tuple[float, str, str]]:
    """Out at sea or somewhere without a country."""
    return [(100, "west", "plain")]


def _mix(s: str, town: float) -> dict[str, float]:
    out = {}
    for q in s.split(","):
        if q.strip():
            k, a, b = q.split()
            out[k] = (float(b) * (1 - town) + float(a) * town) / 100
    return out


def _clean(d: dict[str, float]) -> dict[str, float]:
    return {k: round(float(v), 3) for k, v in d.items() if v >= .002}


OFFICE = {"JP": 2.0, "KR": 1.5, "HK": 1.6, "SG": 1.4, "GB": 1.2, "CH": 1.3, "IT": 1.3, "FR": 1.2, "US": .8, "AU": .9, "IN": .8, "CN": .7, "NG": 1.2, "KE": 1.3}
REGALIA = {"abaya", "robe", "monk", "sarong", "chuba"}  # as much worn on a feast as any day


def _dress(p, a, way: dict, visitor: bool = False) -> tuple[dict, dict]:
    """What women, men and children have on, and what is on their heads."""
    t = p.town
    office = not p.rest and T.CLOCKS[T.CLOCK.get(p.cc, "mid")][1] - 1.5 < p.hour < T.CLOCKS[T.CLOCK.get(p.cc, "mid")][4] + 2
    rich = T.JOGGING.get(p.cc, .05)
    wear, cover = {}, {}
    for who in "fm":
        own = _mix(way.get(who, ""), t)
        # feast days and the mosque's own day bring out the good clothes
        dressy = 1.45 if p.feast and not p.feast.endswith("Eve") else 1.18 if p.pious and p.week == 5 or p.part == "africa" and p.week == 0 else 1
        own = {k: min(v * (1 if k in REGALIA and v > .4 or visitor else dressy), .97) for k, v in own.items()}
        left = 1 - min(sum(own.values()), 1)
        drinks = not p.rest and 18 <= p.hour and OFFICE.get(p.cc, 1.) > 1.1  # still in the suit
        smart = min(.05 + (.20 * t * OFFICE.get(p.cc, 1.) * (1 if office else .7) if office or drinks else .03 * t) + ({"africa": .14, "caribbean": .10, "latin-america": .04}.get(p.part, 0) if p.week == 0 and p.hour < 14 else 0), .55) * (.5 if p.hour > 21 and not drinks else 1) * float(np.interp(a.now, [26, 35], [1, .6]))
        plain = dict(smart=smart, street=(.05 + .14 * t) * (1.2 if p.rest or p.hour > 17 else .9), sport=.03 + .06 * rich * (1.3 if p.rest else 1), work=(.02 if office else .01) + .05 * (1 - rich) * (who == "m") + .03 * (1 - t) * (who == "m" and office), hivis=(.012 if office else .003) * (who == "m") * (.4 + .6 * rich))
        if visitor:
            wild = max(0, 1 - 2.2 * t)
            plain = dict(smart=.03 * (1 - wild), street=.10 * (1 - wild), sport=.04, hike=.05 + .72 * wild)  # (at a waterfall in Iceland one in three wore a wool coat to the knee)
        own.update({k: v * left + own.get(k, 0) for k, v in plain.items()})
        own["everyday"] = max(1 - sum(own.values()), 0)
        wear[who] = own
        on = _mix(way.get("h" + who, ""), t)
        # hats against the sun come off with it
        shade = float(np.clip((np.interp(p.hour, HOUR, a.alt) + 2) / 10, .1, 1))
        chill = float(np.interp(a.now, [8, 20], [1, .1]))
        on = {k: v * (shade if k in ("sunhat", "straw", "conical") else (1 + shade) / 2 if k == "cap" else chill if k in ("beanie", "fur", "chullo") else 1) for k, v in on.items()}
        s = sum(on.values())
        on = {k: v / max(s, 1) for k, v in on.items()}
        on["none"] = max(1 - s, 0)
        cover[who] = on
    # children wear what their schools and mothers say, and much less of what is old
    kid = {k: v * .45 for k, v in {q: (wear["f"].get(q, 0) + wear["m"].get(q, 0)) / 2 for q in ("salwar", "modest", "kaftan", "wrapper", "chuba", "deel", "kurta", "boubou")}.items() if v > .02}
    school = T.UNIFORM.get(p.cc, .04) if not p.rest and YOUNG_IN_SCHOOL[0] <= p.hour <= YOUNG_IN_SCHOOL[1] + 1 and not _holidays(p) and not visitor else 0.
    kid = {k: v * (1 - school) for k, v in kid.items()}
    kid["school"], kid["sport"] = school, .06 * (1 - school)
    kid["everyday"] = max(1 - sum(kid.values()), 0)
    wear["c"] = kid
    return {k: _clean(v) for k, v in wear.items()}, {k: _clean(v) for k, v in cover.items()}


def _holidays(p) -> bool:
    """Whether schools are likely shut for the summer."""
    if p.part in ("europe", "north-america", "inner-asia", "middle-east", "gulf"):
        return p.month in (7, 8) or p.month == 6 and p.part != "europe"
    if p.cc in ("CN", "JP", "KR", "TW", "HK"):
        return p.month == 8
    if p.cc == "IN":
        return p.month == 5
    if p.lat < -15:
        return p.month == 1 or p.month == 12 and p.local.day > 12
    return p.month in (7, 8) and p.part == "africa" and p.lat > 0


def _ages(p, visitor: bool = False) -> list[float]:
    y, o = T.FIGURES[p.cc][2:4] if p.cc in T.FIGURES else (20, 14)
    y, o = y or 20, o or 14
    grown = 100 - y - o
    young = float(np.clip(.25 + .0082 * (y - 12.5), .2, .6)) * grown
    v = np.array([y * .8, y * .2 + young, grown - young - .38 * o, 1.38 * o])
    if visitor:
        v = np.array([9., 32, 38, 21]) if not (_holidays(p) or p.feast) else np.array([17., 31, 37, 15])
    if not p.rest and not _holidays(p) and 8.6 < p.hour < 14.5:
        v = v * (.25, .8, 1, 1.15)
    if p.hour < 7.5:
        v = v * (.15, .7, 1, 1.3)
    after = p.hour - (17.5 + 3.5 * T.CLOCKS[T.CLOCK.get(p.cc, "mid")][6])
    if after > 0 or p.hour < 5:
        k = 1 if p.hour < 5 else min(after / 2.5, 1)
        v = v * (1 - .95 * k, 1 + .8 * k, 1 - .15 * k, 1 - .7 * k)
    # the very old and the very small are seen less than they are counted
    v = v * (.62, 1.1, 1, .72)
    return [round(float(q), 3) for q in v / v.sum()]


WOMEN_BY_WAY = {"indian-gulf": .13, "arab-gulf": .33, "khaleej": .38, "saudi": .34, "oman": .30, "haredi": .45, "india-muslim": None}


def _kin(p, a, ident: str, share: float, look: str, way: str, visitor: bool = False) -> dict:
    mid, wide, hair, curl, face, tall_m, tall_f = T.LOOKS[look]
    skin = np.exp(-((np.arange(9) - mid) ** 2) / (2 * wide * wide))
    fig = T.FIGURES.get(p.cc, (172, 160, 20, 14, 100, 20))
    many = visitor or share < .75
    # one people in a country is as tall as the country; among several each leans to its own
    m, f = ((fig[0] + tall_m) / 2, (fig[1] + tall_f) / 2) if many and not visitor else (tall_m, tall_f) if visitor else fig[:2]
    women = T.WOMEN.get(p.rc, T.WOMEN.get(p.cc, 50)) / 100
    if WOMEN_BY_WAY.get(way):
        women = WOMEN_BY_WAY[way]
    elif p.part == "gulf" or visitor:
        women = .62 if look == "filipino" else min(.46, women + .06) if visitor else .46
    if p.hour > 20 or p.hour < 5.5:
        women *= 1 - .9 * (.52 - women) - .1 if women < .5 else .92
    wear, cover = _dress(p, a, T.WAYS[way], visitor)
    if visitor and 9 < p.hour < 19:
        for la, lo, reach, what, her, his in T.DRESSUP:
            if math.hypot((la - p.lat) * 111.2, (lo - p.lon) * 111.2 * math.cos(math.radians(p.lat))) < reach:
                for who, v in (("f", her), ("m", his)):
                    wear[who] = {**{k: round(q * (1 - v), 3) for k, q in wear[who].items()}, what: v}
    heavy = .10 + .0145 * (fig[5] or 20)
    if look in ("han-north", "han-south", "japanese", "korean", "viet", "thai"):
        heavy = min(heavy, .24)
    r = lambda v: [round(float(q), 3) for q in np.asarray(v, float) / np.sum(v)]
    return dict(id=ident, share=round(float(share), 3), skin=r(skin), hair=r(hair), curl=r(curl), face=r(face), tall=[round(float(m) / 100, 3), round(float(f) / 100, 3)], heavy=round(float(heavy if not visitor else (heavy + .4) / 2 if look == "west" else min(heavy, .3)), 2),
                ages=_ages(p, visitor), women=round(float(np.clip(women, .04, .6)), 3), wear=wear, cover=cover, bright=T.WAYS[way].get("bright", .4), look=look, way=way)


def kin(p, a, strangers: float) -> list[dict]:
    """The people of the place, most first, then who has come to see it."""
    own = sorted(_groups(p), reverse=True)
    whole = sum(s for s, *_ in own)
    own = [(s / whole, look, way) for s, look, way in own if s / whole > .018][:5]
    whole = sum(s for s, *_ in own)
    out = [_kin(p, a, "local" if i == 0 else f"local{i + 1}", (1 - strangers) * s / whole, look, way) for i, (s, look, way) in enumerate(own)]
    if strangers < .015:
        return out
    home = T.HOME.get(p.rc, T.HOME.get(p.cc, 50 if p.part != "africa" else 35)) / 100
    far = sorted(_nation(p), reverse=True)[:4]  # from all over the country, not from hereabouts, but for the countries that are continents
    if p.cc in ("IN", "CN", "ID") and p.rc != "ID-BA" and own[0][1:] != far[0][1:]:
        far = [(sum(q[0] for q in far), *own[0][1:]), *far]
    some = [(home * s / sum(q[0] for q in far), look, way) for s, look, way in far] if home > .04 else []
    total = 0
    abroad = [(float(s), look, way) for s, look, way in (q.split() for q in T.FROM[p.part].split(";"))]
    total = sum(s for s, *_ in abroad)
    some += [(max(1 - home, .02) * s / total, look, way) for s, look, way in abroad if (1 - home) * s / total > .02]
    # (one in fifty who looks like nobody else there is taken for a mistake, most of all where he comes by first)
    some = [q for q in some if strangers * q[0] > (.03 if home > .9 else .004)] or some[:1]
    whole = sum(s for s, *_ in some)
    for i, (s, look, way) in enumerate(some):
        out.append(_kin(p, a, "visitor" if i == 0 else f"visitor{i + 1}", strangers * s / whole, look, way, True))
    return out


# ------------------------------------------------------------------------------------------------ how busy

CARS = {"US": .55, "CA": .62, "AU": .68, "NZ": .6, "SA": .4, "AE": .5, "QA": .4, "KW": .35, "BH": .4, "OM": .4, "BN": .35, "ZA": .75, "IS": .7}
WALKED = {"New York", "San Francisco", "Chicago", "Washington", "Philadelphia", "Toronto", "Montreal", "Vancouver", "Seattle", "Sydney", "Melbourne"}  # cities of the car's countries that are walked in
CROWDED = {"east-asia": 1.25, "south-east-asia": 1.15, "south-asia": 1.55, "africa": 1.35, "middle-east": 1.25, "latin-america": 1.2}


def pull(w, p) -> tuple[float, float, float]:
    """How much of the crowd has come from elsewhere, how closely shops, sights and offices stand, where 1 is a town's high street, and how much of a sight the place is, 0 to 1."""
    kinds = [f.props.get("basic_category") or "" for f in (w.data.get("near") or {}).get("place", [])]
    n = len(kinds)
    beds = sum(k in ("hotel", "resort", "lodging", "inn", "bed_and_breakfast", "private_lodging", "hostel", "campground") for k in kinds)
    sights = sum(k in ("historic_site", "museum", "monument", "castle", "attraction", "amusement_park", "zoo", "aquarium", "national_park", "beach", "waterfall", "religious_landmark", "ski_resort") for k in kinds)
    use = [f.props.get("class") for f in (w.data.get("near") or {}).get("land_use", [])]
    points = [f.props.get("class") for f in (w.data.get("near") or {}).get("infrastructure", [])]
    drawn = beds + 1.6 * sights + 2 * min(points.count("viewpoint"), 5) + 1.5 * min(points.count("artwork"), 6) * (p.town > .5)
    # many beds among few shops is a resort; many beds among everything else is a great city
    v = 1 - math.exp(-max(3.4 * drawn / (n + 30), drawn / 900))
    if n < 25 and any(c in ("national_park", "nature_reserve", "wilderness_area", "protected_landscape_seascape", "camp_site") for c in use):
        v = max(v, .85 if p.town < .15 else .4)
    a = abs(p.lat)
    season = p.month if p.lat > 0 else (p.month + 5) % 12 + 1
    v *= 1 if a < 24 else float(np.interp(season, [1, 3, 5, 7, 8, 10, 12], [.6, .75, .95, 1.1, 1.1, .9, .65]))
    if p.hour < 9:  # they breakfast late
        v *= float(np.interp(p.hour, [5, 7, 9], [.25, .4, 1]))
    v *= 1 - .3 * p.town  # a great city's own people are out in its sights too, most of all in the evening
    v = max(v, .85) if p.cc == "VA" else v * .3 if p.cc in T.SHUNNED.split() else v
    return float(np.clip(v, 0, .93)), n / ((2 * w.grids[0].half / 100) ** 2) / 5., 1 - math.exp(-drawn / 45)


def full(p, strangers: float, fame: float) -> float:
    """`town` where people go to look: a famous village has a city's crowd in its three streets."""
    return max(p.town, min(1.35 * fame ** 2 * strangers ** .5, 1))


def walked(p) -> float:
    """1 where one goes on foot, less where one drives to the next corner."""
    return 1. if p.city in WALKED else CARS.get(p.cc, 1.)


def street(p, a, strangers: float, close: float, fame: float) -> float:
    """How busy pavements are beside a usual town's at the same hour; the hour itself is in `hours`."""
    k = np.interp(full(p, strangers, fame), [0, .3, .6, 1], [.30, .6, 1, 1.55]) * CROWDED.get(p.part, 1.)
    k *= walked(p)
    k *= np.interp(close, [0, .2, 1, 3, 10], [.75, .9, 1, 1.15, 1.4])
    k *= 1 + max(strangers - .1, 0) * (.5 + .9 * fame)
    if p.rest and not p.feast and p.week == 0 and p.week in p.off:
        k *= 1 - (1 - T.SHUT.get(p.cc, .9)) * (1 - strangers)
    elif p.week == 6:
        k *= 1.15
    k *= p.crowd * float(ease(p, a).max())
    k *= np.interp(a.wet, [0, .1, .6, 2, 6, 15], [1, .88, .68, .5, .32, .2]) if not a.snow else np.interp(a.wet, [0, .3, 1.5, 4], [1, .88, .65, .4])
    k *= np.interp(a.wind, [0, 9, 14, 20], [1, 1, .7, .3])
    if p.part == "europe" and p.month == 8 and p.cc in ("FR", "IT", "ES") and p.town > .8:
        k *= .75 + .4 * strangers  # everybody is at the sea
    return round(float(4 * math.tanh(max(k, 0) / 4)), 2)  # a pavement holds only so many


# ------------------------------------------------------------------------------------------------ all of it

def gather(w) -> SimpleNamespace:
    """Everything worked out, before it is cut down to what the viewer needs."""
    from . import folk_spots
    p = where(w)
    a = air(w, p)
    strangers, close, fame = pull(w, p)
    h = hours(p, a, strangers)
    k = kin(p, a, strangers)
    s = street(p, a, strangers, close, fame)
    there = SimpleNamespace(**p.__dict__, strangers=strangers, close=close, fame=fame, walked=walked(p), full=full(p, strangers, fame), busy=s, throngs=[])
    spots = folk_spots.tried(w, "everybody but those walking by", folk_spots.find, w, there, a, h, k) or [] if p.cc != "AQ" or strangers else []
    return SimpleNamespace(place=p, air=a, hours=h, kin=k, street=s, strangers=strangers, close=close, fame=fame, there=there, spots=spots, throngs=there.throngs, crush=folk_spots.tried(w, "crowds", crush.find, w, p, a) or [])


WHAT = "street work school leisure meals evening night worship beach sport market".split()


THEN = 2009  # clothes of before are not today's (viewer/src/person-past.ts)


def describe(w) -> dict | None:
    """What the viewer reads (FolkDoc in viewer/src/folk.ts), or nothing if it could not be worked out."""
    from . import folk_spots
    q = folk_spots.tried(w, "everybody of the place's own", gather, w)
    if q is None:  # a place without people is still a place
        return None
    p, a = q.place, q.air
    spots = folk_spots.tried(w, "those who are there in other weather", folk_spots.other_days, w, q.there, a, q.hours, q.kin, q.spots) or q.spots
    used = [k for k in q.hours if k in WHAT or any(s["hours"] == k for s in spots)]
    day = dict(week=p.week, rest=bool(p.rest), month=p.month)
    if p.feast:
        day["feast"] = p.feast
    if not a.told:
        w.credits["climate"], w.credits["rain"] = climate.CREDIT, climate.RAIN
    said = "the weather of the hour" if a.told else "what the month is usually like"
    year = buildings.era(w)
    week = "Sunday Monday Tuesday Wednesday Thursday Friday Saturday".split()[p.week]
    w.note("people", "invented", "", f"every one of them. How they look and dress is what {'was usual about ' + str(year) if year < THEN else 'is usual now'} in {w.place.get('country') or 'this part of the world'}, in shares taken from censuses and surveys where there are any and judged where there are none; "
           f"how many are about follows from the size of the place, {week}{', ' + p.feast if p.feast else ''}, the hour and {said}")
    if q.spots:
        n = sum(s["n"] for s in q.spots)
        w.note("what people do", "invented", "Overture Maps" if (w.data.get("near") or {}) else "", f"{len(q.spots)} places for it, where the map has benches, cafes, beaches, pitches, paths, fields, shores and temples; about {n:.0f} people there at the day's busiest")
    out, sit = folk_spots.willing(p, a)
    then = {**(dict(year=year) if year < THEN else {}), **(dict(throngs=q.throngs) if q.throngs else {}), **(dict(crush=q.crush) if q.crush else {})}
    return dict(**then, air=dict(feels=round(a.now, 1), wind=round(a.wind, 1), wet=round(a.wet, 2), sun=round(a.sun, 2), snow=a.snow),
                kin=[{k: v for k, v in g.items() if k != "look"} for g in q.kin],
                hours={k: [round(float(v), 2) for v in q.hours[k]] for k in used}, street=q.street, day=day, out=round(out, 2), sit=round(sit, 2), spots=spots)
