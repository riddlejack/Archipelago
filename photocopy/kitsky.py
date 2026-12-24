"""The air over a kit: what a fair day of its month usually looks like there.

Haze, smoke and dust come from the same record as those of a photo's own hour (sources/air.py), here as what was usual at midday on some twenty
days of that month in five years. The damp, and how much cloud a fair day keeps, come from the weather stations and the rain gauges
(sources/climate.py). Whole maps are read once and asked for every kit, for a request for each kit would be a hundred thousand of them.

    python -m photocopy.kits air --out DIR       tells every kit there
"""

from __future__ import annotations

import json
import math
from datetime import datetime, timezone
from pathlib import Path

import numpy as np
from rasterio.io import MemoryFile

from . import net
from .sources import air, climate

DAYS = (4, 11, 18, 25)
HOUR = 12


def _maps(t: datetime, spots: np.ndarray) -> np.ndarray | None:
    """Seven numbers over every spot at that hour, or None where the record has a gap."""
    url = f"{air.STORE}/gefs.{t:%Y%m%d}/00/chem/pgrb2ap25/gefs.chem.t00z.a2d_0p25.f{t.hour:03d}.grib2"
    index = net.get(url + ".idx", missing_ok=True)
    if index is None:
        return None
    lines, out = index.decode().splitlines(), []
    for words in air.FIELDS.values():
        i = next((i for i, l in enumerate(lines) if all(w in l for w in words)), None)
        if i is None or i + 1 == len(lines):
            return None
        a, b = (int(lines[k].split(":")[1]) for k in (i, i + 1))
        raw = net.piece(url, a, b - a)
        if raw is None:
            return None
        with MemoryFile(raw) as f, f.open() as d:
            g, west = d.read(1), d.transform.c
        y, x = np.clip((90 - spots[:, 0]) * 4, 0, 720 - 1e-6), ((spots[:, 1] - west - .125) % 360) * 4
        j, i = y.astype(int), x.astype(int)
        v, u = y - j, x - i
        out.append(g[j, i % 1440] * (1 - u) * (1 - v) + g[j, (i + 1) % 1440] * u * (1 - v) + g[j + 1, i % 1440] * (1 - u) * v + g[j + 1, (i + 1) % 1440] * u * v)
    return np.array(out)


def _height(lat: float, lon: float) -> float:
    """About how high the land lies: as the nearest weather stations do."""
    t, _ = climate._table()
    a, b = math.radians(lat), math.radians(lon)
    near = np.argsort(-(t["up"] @ [math.cos(a) * math.cos(b), math.cos(a) * math.sin(b), math.sin(a)]))[:3]
    return float(np.median(t["height"][near]))


def fair(lat: float, lon: float, height: float, month: int) -> dict[str, float]:
    """An afternoon without rain in that month: relative humidity, cloud in per cent at three heights, and how high its base hangs in metres."""
    m, i = climate.months(lat, lon, height), month - 1
    warm, dew, wet = m["warm"][i] + .32 * m["swing"][i], m["warm"][i] - m["damp"][i], float(m["wet"][i])
    steam = lambda t: math.exp(17.62 * t / (243.1 + t))
    damp = min(max(100 * steam(dew) / steam(max(warm, dew)), 8), 92)
    # heaps stand where the ground steams, and a month with rain every other day has seldom an empty sky
    low = min(max(.3 * (damp - 28) + 14 * wet, 2), 24)
    return dict(rh=round(damp), low=round(low), mid=round(min(3 + 14 * wet, 12)), high=round(min(8 + 38 * wet, 32)), base=int(round(min(max(125 * (warm - dew), 600), 3200), -1)))


def tell(folder: Path, years: int = 5, log=print) -> int:
    """Write `sky`, and `air` into `doc`, in every kit of a folder."""
    files = [f for f in sorted((folder / "kits").glob("*.json")) if f.name != "index.json"]
    kits = [json.loads(f.read_text()) for f in files]
    spots, months = np.array([k["at"] for k in kits], float), np.array([int(k["month"]) for k in kits])
    last = datetime.now(timezone.utc)
    for month in sorted(set(months.tolist())):
        mine = np.flatnonzero(months == month)
        days = [datetime(y, month, d, HOUR, tzinfo=timezone.utc) for y in range(last.year - years, last.year + 1) for d in DAYS]
        got = [g for g in net.many(lambda t: _maps(t, spots[mine]), [t for t in days if air.SINCE <= t < last], 6) if g is not None]
        if not got:
            raise net.Unavailable("no record of the haze")
        usual = np.median(np.array(got), 0)
        log(f"month {month}: {len(got)} days for {len(mine)} kits")
        for n, k in enumerate(mine):
            kit = kits[k]
            kit["sky"] = fair(*kit["at"], _height(*kit["at"]), month)
            kit["doc"]["air"] = air._air(dict(zip(air.FIELDS, usual[:, n].tolist())), kit["sky"]["rh"])
    for f, kit in zip(files, kits):
        f.write_text(json.dumps(kit, separators=(",", ":"), ensure_ascii=False))
    return len(kits)
