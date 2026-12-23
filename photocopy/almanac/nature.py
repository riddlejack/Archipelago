"""Which plants, birds and mammals people met here, from 300 million sightings on iNaturalist: a copy that ships with the package, for
where the Global Biodiversity Information Facility (sources/gbif.py) cannot be asked. It counts people, not leaves: what is showy or by the path is met more often."""

from __future__ import annotations

import functools
import json
import lzma
import math
from pathlib import Path

import numpy as np

from ..sources.gbif import Kind

CREDIT = ("Species met near by, counted from the iNaturalist Open Dataset and the people who made it", "https://registry.opendata.aws/inaturalist-open-data")
GROUPS, ROOTS, MOST = ("plants", "birds", "mammals"), ("211194", "3", "40151"), (70, 50, 20)


@functools.lru_cache(1)
def _all():
    raw = lzma.decompress(Path(__file__).with_name("nature.xz").read_bytes())
    end = raw.index(b"\n")
    head, at, out = json.loads(raw[:end]), end + 1, {}
    whole = lambda a, n: a[:n].astype(np.int64) | a[n:2 * n].astype(np.int64) << 8 | a[2 * n:3 * n].astype(np.int64) << 16
    for g in head["groups"]:
        n = g["n"]
        b = np.frombuffer(raw, np.uint8, 8 * n, at)
        at += 8 * n
        out[g["name"], g["wild"]] = np.cumsum(whole(b, n)), whole(b[3 * n:], n), np.exp2(b[6 * n:7 * n] / 10.0) - 1, b[7 * n:]
    return head["names"], out


def met(lat: float, lon: float, group: str, month: int | None = None, wild: bool = True, km: float = 60) -> list[Kind]:
    """Species met within about `km`, the most met first, as `gbif.seen` gives them. With a month, only those met in that season."""
    names, tables = _all()
    cell, sp, n, seasons = tables[group, wild]
    y, x, got = (lat + 90) * 2 - .5, (lon + 180) * 2 - .5, {}
    reach = km / 55.6
    wide = min(360, reach / max(math.cos(math.radians(lat)), .05))
    for r in range(max(0, math.floor(y - reach)), min(359, math.ceil(y + reach)) + 1):
        for c in range(math.floor(x - wide), math.ceil(x + wide) + 1):
            far = math.hypot(r - y, (c - x) * math.cos(math.radians(lat))) / max(reach, .01)
            i, j = np.searchsorted(cell, (r * 720 + c % 720, r * 720 + c % 720 + 1))
            if i == j or far > 1.5:
                continue
            near = math.exp(-2 * far * far)
            for s, k, q in zip(sp[i:j], n[i:j], seasons[i:j]):
                if month is None or q & 1 << (month % 12) // 3 or not q:
                    got[s] = got.get(s, 0) + near * k
    out = [Kind(names[s], "", "", int(round(v))) for s, v in sorted(got.items(), key=lambda t: -t[1]) if v >= .5]
    return out[:120]
