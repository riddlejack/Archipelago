"""Weather out of a blosc-packed picture of the Earth, a few bytes of it at a time."""
import struct
from datetime import datetime, timezone
from unittest import mock

import numpy as np
import pyarrow as pa
import pytest

from photocopy import net
from photocopy.sources import air, weather

WHEN = datetime(2024, 6, 1, 12, 20, tzinfo=timezone.utc)


def pack(a, block=1 << 16):
    """As blosc does: shuffled, in blocks, each byte of a number apart but for a last block that is not full."""
    raw, out, starts = a.astype("<f4").tobytes(), b"", []
    n = -(-len(raw) // block)
    for i in range(n):
        b = np.frombuffer(raw[i * block:(i + 1) * block], np.uint8).reshape(-1, 4).T
        starts.append(16 + 4 * n + len(out))
        for part in b if b.size == block else [b]:
            p, q = part.tobytes(), pa.compress(part.tobytes(), codec="lz4_raw", asbytes=True)
            p = q if len(q) < len(p) else p
            out += struct.pack("<i", len(p)) + p
    return struct.pack("<BBBBIII", 2, 1, 1 | 1 << 5, 4, len(raw), block, 16 + 4 * n + len(out)) + struct.pack(f"<{n}I", *starts) + out


def test_the_second_source_steps_in():
    lat, lon = np.mgrid[90:-90.1:-0.25, 0:360:0.25]
    noise = np.random.default_rng(1).random(lat.shape) * 1e-3
    files = {"2m_dewpoint_temperature": 270 + 0 * lat, "cloud_base_height": 4000 + 0 * lat, "boundary_layer_height": 3000 + 0 * lat, "2m_temperature": 280 + lat / 10 + noise, "total_cloud_cover": lon / 360, "10m_u_component_of_wind": 3 + 0 * lon, "10m_v_component_of_wind": -4 + 0 * lon}
    packed = {k: pack(v) for k, v in files.items()}

    def piece(url, start, length, tries=4):
        got = packed.get(url.split("/")[-2])
        return got and got[start:start + length]

    def busy(*a, **k):
        raise net.Unavailable("429")

    with mock.patch.object(net, "piece", piece), mock.patch.object(net, "get_json", busy):
        w, credit = weather.at(-80.1, -90.1, WHEN)  # the last block is a short one
        v, _ = weather.at(41.9, 12.5, WHEN)
    assert credit is weather.ERA5_CREDIT
    assert w["cloud_cover"] == pytest.approx(75, abs=0.1) and w["temperature_2m"] == pytest.approx(280 - 8 - 273.15, abs=0.1)
    assert v["cloud_cover"] == pytest.approx(3.47, abs=0.1) and v["temperature_2m"] == pytest.approx(280 + 4.2 - 273.15, abs=0.1)
    assert v["cloud_base"] == 4000 and v["mixed_layer"] == 3000
    assert v["wind_speed_10m"] == pytest.approx(5) and v["wind_direction_10m"] == pytest.approx(323.1, abs=0.1)


def test_the_cloud_toward_a_low_sun():
    asked = {}

    def answer(url, params):
        asked.update(params)
        return [dict(hourly={k: [i * 10 + n] * 24 for n, k in enumerate(weather.LAYERS)}) for i in range(len(weather.AWAY))]

    with mock.patch.object(net, "get_json", answer):
        got = weather.toward(47.5, 179.0, 270.0, WHEN)
        weather.toward(0.0, 179.0, 90.0, WHEN)
    assert got["low"][2] == .20 and got["mid"][2] == .21 and got["high"][-1] == .62 and len(got["km"]) == len(weather.AWAY)
    east = [float(x) for x in asked["longitude"].split(",")]
    assert east[0] == 179 and east[-1] == pytest.approx(-180 + 560 / 111.19 - 1, abs=.01)  # over the date line

    def busy(*a, **k):
        raise net.Unavailable("429")

    with mock.patch.object(net, "get_json", busy), mock.patch.object(net, "piece", lambda *a, **k: None), pytest.raises(net.Unavailable):
        weather.toward(47.5, 13.6, 259.0, WHEN)


def test_where_cloud_begins_when_nobody_wrote_it_down():
    with mock.patch.object(net, "piece", lambda *a, **k: None):
        assert weather._heights(0, 0, WHEN, dict(temperature_2m=30, dew_point_2m=10)) == dict(cloud_base=2500)
        assert weather._heights(0, 0, WHEN, dict(temperature_2m=10, dew_point_2m=9.5)) == dict(cloud_base=600)
        assert weather._heights(0, 0, WHEN, {}) == {}


def test_a_fair_day_is_one_the_place_had():
    dry = datetime(2023, 6, 7, 12, tzinfo=timezone.utc)  # a quarter clouded and dry; every other day is wet and shut in

    def cell(url, where):
        fair = f"/{weather._hour(dry)}." in url
        return (0 if fair else 3e-3) if "precipitation" in url else (.25 if fair else 1.) if "low_" in url else 0.

    with mock.patch.object(weather, "_cell", cell), mock.patch.object(air, "_try", lambda *a: None):
        got = weather.fair(0, 0, dry.replace(year=2026))
    assert got == dry

    def busy(*a, **k):
        raise net.Unavailable("no")

    with mock.patch.object(weather, "_cell", busy):
        assert weather.fair(0, 0, datetime(2024, 2, 29, 12, tzinfo=timezone.utc)) is None  # most years have no such day


HAZE = dict(blue=.26, green=.2, red=.16, sent=.186, dust=.02, fine=8., all=20.)


def test_old_air_had_the_smoke_of_its_day():
    new_york, prague, beijing = (40.7, -74.0), (50.1, 14.4), (39.9, 116.4)
    assert 1.8 < air.then(*new_york, 1995) < 2.6 and air.then(*prague, 1980) > 2.5 and air.then(*beijing, 1980) < .9
    assert air.then(*new_york, 2016) == 1 and abs(air.then(-45, 170, 1980) - 1) < .02  # nobody's chimneys reach the far south


def test_haze_by_what_was_in_the_air():
    clean, sahara, damp = air._air({**HAZE, "green": .004, "blue": .005, "red": .003, "sent": .0038, "fine": .5, "all": .8}, 40), air._air({**HAZE, "dust": .18}, 20), air._air(HAZE, 95)
    usual = air._air(HAZE, 50)
    assert clean["depth"] == .035 and clean["near"] < 5e-6 < usual["near"] < damp["near"]
    assert usual["tint"][0] < 1 < usual["tint"][2] and sahara["white"][2] < sahara["white"][0] <= .99 and sahara["dust"] == .9
    assert air._air({**HAZE, "fine": 8e-9, "all": 2e-8}, 50) == usual  # kilograms are not micrograms
    assert 1 == air.swell(0) < air.swell(80) < air.swell(100) <= 5


def test_an_older_day_takes_what_is_usual():
    asked = []

    def hour(lat, lon, t):
        asked.append(t)
        return {**HAZE, "green": .1 * len(asked)}

    with mock.patch.object(air, "_hour", hour), mock.patch.object(net, "many", lambda f, v, *a: [f(x) for x in v]):
        got, same = air.at(0, 0, datetime(1999, 2, 28, 12, tzinfo=timezone.utc), 50)
        assert not same and len(asked) >= 5 and all((t.month, t.day) == (2, 28) and t > air.SINCE for t in asked)
        assert got["depth"] == pytest.approx(.05 * (len(asked) + 1))
        assert air.at(0, 0, WHEN, 50)[1]
    with mock.patch.object(net, "get", lambda *a, **k: None), pytest.raises(net.Unavailable):
        air.at(0, 0, WHEN)


def test_a_wet_season_in_the_tropics_is_left_for_the_dry_one():
    """Machu Picchu in January lies in cloud every day; in July it is dry. Further from the equator the season asked for stays."""
    def cell(url, where):
        dry = "/2025/07/" in url or "2025-07" in url or any(f"/{weather._hour(datetime(y, 7, d, 20, tzinfo=timezone.utc))}." in url for y in range(2020, 2028) for d in range(1, 32))
        return (0 if dry else 3e-3) if "precipitation" in url else (.25 if dry else 1.) if "low_" in url else 0.

    with mock.patch.object(weather, "_cell", cell), mock.patch.object(air, "_try", lambda *a: None):
        assert weather.fair(-13.2, -72.5, datetime(2026, 1, 15, 20, tzinfo=timezone.utc)).month == 7
        assert weather.fair(-43.2, 172.5, datetime(2026, 1, 15, 20, tzinfo=timezone.utc)).month in (1, 12)
