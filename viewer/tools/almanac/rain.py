#!/usr/bin/env python3
"""On how many days it rains or snows, month by month, boiled down from the rain gauges of GHCN-Daily into photocopy/sources/climate.npz.

  python viewer/tools/almanac/rain.py SCRATCH      fetches some 2.5 GB, and keeps only the counts in SCRATCH (needs numcodecs)

The weather stations the rest of that file comes from (GSOD) can't answer this: many never report rain, and a day without a report
reads there like a day without rain. A gauge in GHCN-Daily writes down its dry days too, so only days it wrote down are counted.
A gauge counts when every month of the year has 100 days or more between 2018 and 2022; of those in one half-degree square and
within 300 m of height the one with most days is kept.

Most of Africa and much of Asia and South America has none. Where no gauge stands within 100 km, one is made up for each square degree
of land from every second day of the ERA5 reanalysis in the same years. A model drizzles too often, the more so towards the equator,
so a day there needs more than a gauge does to count as wet: as much as makes the two agree where both are known. Against 8,343 gauges
it is then out by .04 of the year's days on average, which beats asking gauges further off than some 200 km.
"""
import datetime
import subprocess
import sys
import urllib.request
from collections import defaultdict
from concurrent.futures import ThreadPoolExecutor
from pathlib import Path

import numpy as np

SITE = "https://noaa-ghcn-pds.s3.amazonaws.com"
YEARS = range(2018, 2023)
WET = 3  # tenths of a millimetre: the least a gauge marked in hundredths of an inch can show
COUNT = f"""$3=="PRCP" && $6=="" && $5!="P" {{k=$1" "substr($2,5,2); n[k]++; if($4>={WET})w[k]++}} END{{for(k in n)print k,n[k],w[k]+0}}"""

ERA5 = "https://storage.googleapis.com/weatherbench2/datasets/era5/1959-2023_01_10-wb13-6h-1440x721.zarr"
LEAST = (.0006, .001, .0015, .002)  # metres in a day, counted each
COUNTS = ([0, 15, 30, 50, 70], [.002, .0017, .0013, .001, .00075])  # how much makes a day wet, by latitude


def year(scratch: Path, y: int) -> Path:
    out = scratch / f"{y}.txt"
    if not out.exists():
        part = out.with_suffix(".part")
        subprocess.run(["bash", "-c", 'set -o pipefail; curl -sSf --retry 4 "$1" | zcat | awk -F, "$2" > "$3"', "-", f"{SITE}/csv.gz/by_year/{y}.csv.gz", COUNT, str(part)], check=True)
        part.rename(out)
    return out


def picture(path: str) -> np.ndarray:
    from numcodecs import blosc
    for k in range(5):
        try:
            return np.frombuffer(blosc.decompress(urllib.request.urlopen(f"{ERA5}/{path}", timeout=40).read()), "<f4").reshape(721, 1440)
        except OSError:
            if k == 4:
                raise


def modelled(scratch: Path) -> tuple[np.ndarray, np.ndarray, np.ndarray]:
    """The share of wet days by month on a quarter degree from the north pole and Greenwich, the height of the land, and where there is any."""
    kept = scratch / "model.npz"
    if not kept.exists():
        days = [datetime.date(YEARS[0], 1, 1) + datetime.timedelta(i) for i in range(0, 365 * len(YEARS), 2)]
        n, c = np.zeros(12, int), np.zeros((len(LEAST), 12, 721, 1440), np.uint8)
        with ThreadPoolExecutor(16) as pool:
            for d, a in zip(days, pool.map(lambda d: picture(f"total_precipitation_24hr/{((d - datetime.date(1959, 1, 1)).days + 1) * 4}.0.0"), days)):
                n[d.month - 1] += 1
                c[:, d.month - 1] += np.stack([a >= t for t in LEAST])
        np.savez_compressed(kept, n=n, c=c, up=picture("geopotential_at_surface/0.0") / 9.80665, land=picture("land_sea_mask/0.0"))
    d = np.load(kept)
    c = d["c"] / d["n"][:, None, None]
    need = np.interp(np.abs(np.linspace(90, -90, 721)), *COUNTS)
    j = np.clip(np.searchsorted(LEAST, need, "right") - 1, 0, len(LEAST) - 2)
    f = ((need - np.take(LEAST, j)) / (np.take(LEAST, j + 1) - np.take(LEAST, j)))[None, :, None]
    row = np.arange(721)
    a, b = c[j, :, row].transpose(1, 0, 2), c[j + 1, :, row].transpose(1, 0, 2)
    return a + (b - a) * f, d["up"], d["land"]


def upright(la, lo) -> np.ndarray:
    la, lo = np.radians(la), np.radians(lo)
    return np.stack([np.cos(la) * np.cos(lo), np.cos(la) * np.sin(lo), np.sin(la)], -1)


def main(scratch: Path) -> None:
    scratch.mkdir(parents=True, exist_ok=True)
    names = scratch / "stations.txt"
    if not names.exists():
        subprocess.run(["curl", "-sSf", "--retry", "4", "-o", str(names), f"{SITE}/ghcnd-stations.txt"], check=True)
    days = defaultdict(lambda: np.zeros((2, 12), int))
    with ThreadPoolExecutor(5) as pool:
        for f in pool.map(lambda y: year(scratch, y), YEARS):
            for line in f.open():
                q = line.split()
                days[q[0]][:, int(q[1]) - 1] += int(q[2]), int(q[3])
    best: dict[tuple, tuple] = {}
    for line in names.open():
        at, d = line[:11], days.get(line[:11])
        if d is None or d[0].min() < 100:
            continue
        la, lo, up = float(line[12:20]), float(line[21:30]), float(line[31:37])
        if up < -500:  # height unknown
            continue
        cell = (int(la * 2 // 1), int(lo * 2 // 1), int(up // 300))
        if cell not in best or d[0].sum() > best[cell][0]:
            best[cell] = (d[0].sum(), at, la, lo, up, d[1] / d[0])
    kept = [best[c] for c in sorted(best)]
    share, height, land = modelled(scratch)
    g = np.array([q[2:4] for q in kept])
    r, k = np.round((90 - g[:, 0]) * 4).astype(int), np.round(g[:, 1] % 360 * 4).astype(int) % 1440
    off = share[:, r, k].T.mean(1) - np.array([q[5].mean() for q in kept])
    print(f"the model against the gauges: {off.mean():+.3f} of the year's days on average, {np.abs(off).mean():.3f} either way")
    here, made = upright(*g.T), 0
    for i in range(24, 640, 4):  # to 70 degrees south: beyond lies only the ice
        for j in range(0, 1440, 4):
            la, lo = 90 - i / 4, (j / 4 + 180) % 360 - 180
            if land[i, j] > .5 and (here @ upright(la, lo)).max() < np.cos(100 / 6371):
                kept.append((0, "", la, lo, max(float(height[i, j]), 0), share[:, i, j]))
                made += 1
    print(made, "made up from the model")
    to = Path(__file__).resolve().parents[3] / "photocopy/sources/climate.npz"
    old = {k: v for k, v in np.load(to).items() if k not in ("wet", "rain_at", "rain")}
    np.savez_compressed(to, **old, rain_at=np.array([[round(q[2] * 100), round(q[3] * 100), round(q[4])] for q in kept], np.int16), rain=np.array([np.round(q[5] * 200) for q in kept], np.uint8))
    print(len(days), "gauges,", len(kept) - made, "kept,", to.stat().st_size, "bytes")


if __name__ == "__main__":
    main(Path(sys.argv[1]))
