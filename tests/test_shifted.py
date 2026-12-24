"""Pins copied from a map of China lie half a kilometre off."""

import math

from photocopy import build, shifted


def test_a_pin_is_put_back_to_where_it_belongs():
    n, e = shifted.shift(39.9158, 116.3907)  # the Hall of Supreme Harmony: maps there show it at 39.9172, 116.3970
    assert abs(n - .0014) < 1e-4 and abs(e - .00624) < 1e-4
    a, b = shifted.true(39.9158 + n, 116.3907 + e)
    assert math.hypot(a - 39.9158, b - 116.3907) < 1e-5


def test_only_where_the_other_spot_is_a_famous_one(monkeypatch):
    monkeypatch.setattr(build, "locate_names", lambda f: {"cc": "CN" if f.lon < 114.1 or f.lat > 23 else "HK"})
    famed = {"other": (.9, "Forbidden City"), "typed": (.0, "")}
    monkeypatch.setattr(shifted, "_known", lambda lat, lon: famed["typed" if (lat, lon) == (39.9163, 116.3972) else "other"])
    assert shifted.meant(39.9163, 116.3972) == shifted.true(39.9163, 116.3972)
    famed["typed"] = (.9, "a famous school")
    assert shifted.meant(39.9163, 116.3972) == (39.9163, 116.3972)
    assert shifted.meant(22.2850, 114.1582) == (22.2850, 114.1582) and shifted.meant(48.8584, 2.2945) == (48.8584, 2.2945)
