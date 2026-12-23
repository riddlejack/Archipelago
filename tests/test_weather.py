"""Weather out of a blosc-packed picture of the Earth, a few bytes of it at a time."""
import struct
from datetime import datetime, timezone
from unittest import mock

import numpy as np
import pyarrow as pa
import pytest

from photocopy import net
from photocopy.sources import weather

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
    files = {"2m_temperature": 280 + lat / 10 + noise, "total_cloud_cover": lon / 360, "10m_u_component_of_wind": 3 + 0 * lon, "10m_v_component_of_wind": -4 + 0 * lon}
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
