"""What a month is usually like anywhere on Earth: warmth, its swing from night to noon, damp, wet days and wind.

For the hour of a photo weather.py knows better. This is for hours nobody has a record of, and for what people of a place
are used to. 2,400 weather stations are kept with the package, boiled down from five years of NOAA's Global Surface Summary
of the Day (2012 to 2022); between them the nearest few are averaged after their heights are made level. Left out of its own
average a station is met to within a degree half the time and two degrees nine times in ten.
"""

from __future__ import annotations

import functools
import math
from pathlib import Path

import numpy as np

CREDIT = ("Climate from the Global Surface Summary of the Day, NOAA National Centers for Environmental Information (public domain)", "https://registry.opendata.aws/noaa-gsod/")
LAPSE = .0058  # degrees colder for each metre up
STEP = dict(warm=2, swing=4, damp=4, wet=100, wind=8)  # the file holds whole steps, so many to the unit


@functools.lru_cache(maxsize=1)
def _table() -> dict:
    d = dict(np.load(Path(__file__).with_name("climate.npz")))
    la, lo = np.radians(d["at"][:, 0] / 100), np.radians(d["at"][:, 1] / 100)
    return dict(up=np.stack([np.cos(la) * np.cos(lo), np.cos(la) * np.sin(lo), np.sin(la)], -1), height=d["at"][:, 2].astype(float), **{k: d[k].astype(float) / s for k, s in STEP.items()})


def months(lat: float, lon: float, height: float) -> dict[str, np.ndarray]:
    """Twelve numbers each: `warm` the mean in degrees C, `swing` from the coldest to the warmest hour, `damp` how far the dew
    point lies under the mean, `wet` the share of days with rain or snow, `wind` in metres a second."""
    t = _table()
    a, b = math.radians(lat), math.radians(lon)
    km = 6371 * np.arccos(np.clip(t["up"] @ [math.cos(a) * math.cos(b), math.cos(a) * math.sin(b), math.sin(a)], -1, 1))
    off = np.abs(t["height"] - height)
    i = np.argsort(km + off * .15)[:8]
    k = np.exp(-off[i] / 700) / (km[i] + 25) ** 2
    k = k / k.sum()
    out = {q: k @ t[q][i] for q in STEP}
    out["warm"] = k @ (t["warm"][i] + LAPSE * (t["height"][i] - height)[:, None])
    return out


def of_day(m: np.ndarray, month: int, day: int) -> float:
    """A month's number on one of its days, sliding from the middle of one month to the middle of the next."""
    x = month - 1 + (day - 15.5) / 30.5
    return float(np.interp(x, np.arange(-1, 13), np.concatenate([m[-1:], m, m[:1]])))
