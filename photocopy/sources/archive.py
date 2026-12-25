"""The weather of any place and hour since 1940, out of open files (no key, no daily allowance).

Open-Meteo keeps the hourly record of the whole Earth (ECMWF's ERA5) on Amazon, some gigabytes to a file, cut into small blocks of
six neighbouring places and a few weeks. A file says at its end how it is laid out, and before that where each block lies: three
short reads fetch one place's weeks of one quantity, about four kilobytes. viewer/src/weather-archive.ts is the same reader for the
page, with which a world shows any day its visitor asks for; what is made here is the year that every world brings along, so that
it can do so without asking anybody (viewer/src/weather.ts)."""

from __future__ import annotations

import hashlib
import math
import struct
from datetime import datetime, timedelta, timezone

import numpy as np

from .. import net

HOST = "https://openmeteo.s3.amazonaws.com/data"
CREDIT = ("The year's weather: ERA5 and ERA5-Land, Copernicus Climate Change Service, as kept by Open-Meteo.com (CC BY 4.0)", "https://open-meteo.com/en/license")
RUN = 504  # hours in one of the running files; before those a file holds a year
# steps to a degree, from the south pole and the date line on
ERA5, LAND = ("copernicus_era5", 4), ("copernicus_era5_land", 10)
# what a world brings along: the power its numbers are kept as a root of (or a drizzle would be nothing beside a cloudburst), and the finest step that is worth its bytes
ROWS = {"temperature_2m": (1, .2), "dew_point_2m": (1, .25), "precipitation": (2, .03), "snowfall_water_equivalent": (2, .03), "cloud_cover_low": (1, 2.5), "cloud_cover_mid": (1, 2.5),
        "cloud_cover_high": (1, 2.5), "wind_u_component_10m": (1, .25), "wind_v_component_10m": (1, .25), "boundary_layer_height": (1, 40), "snow_depth": (2, .005)}
BEFORE = 9 * 24  # hours that a day's snow is reckoned from, in the viewer


def _file(url: str, running: bool = False) -> dict | None:
    """What a file says of itself at its end. One that is `running` is written anew day after day, and its blocks move: what was
    kept of it yesterday does not fit today's layout."""
    tail = net.piece(url, -144, 144, state=None if running else "")
    if tail is None:
        return None
    t = len(tail) - 24
    if tail[t:t + 3] != b"OM\x03":
        raise net.Unavailable(f"{url} is not laid out as expected")
    size = struct.unpack_from("<Q", tail, t + 16)[0]
    # (a few empty bytes stand between that and the very end)
    o = next((o for o in range(t - size, t - size - 64, -1) if o >= 0 and tail[o] == 20 and struct.unpack_from("<Q", tail, o + 24)[0] == 3), None)
    if o is None or tail[o + 1] != 0:
        raise net.Unavailable(f"{url} is packed in a way that is not known here")
    kids = struct.unpack_from("<I", tail, o + 4)[0]
    wide, index, n, scale = struct.unpack_from("<QQQf", tail, o + 8)
    p = o + 40 + 16 * kids
    dims, cut = struct.unpack_from(f"<{n}Q", tail, p), struct.unpack_from(f"<{n}Q", tail, p + 8 * n)
    blocks = math.prod(-(-d // c) for d, c in zip(dims, cut)) + 1
    return dict(url=url, scale=scale, dims=dims, cut=cut, index=index, blocks=blocks, step=wide // -(-blocks // 64),
                state=hashlib.sha256(tail).hexdigest()[:12] if running else "")


def _row(f: dict, y: int, x: int, a: int, z: int) -> np.ndarray:
    """Hours `a` to `z` of one place in one file; NaN where nothing is known."""
    (_, nx, nt), (_, cx, ct) = f["dims"], f["cut"]
    across, along, k0, k1 = -(-nx // cx), -(-nt // ct), a // ct, -(-z // ct)
    first, many = (y * across + x // cx) * along + k0, k1 - k0
    g, h = first // 64, (first + many) // 64
    raw = net.piece(f["url"], f["index"] + g * f["step"], (h - g + 1) * f["step"], state=f["state"])
    at = np.concatenate([_undo(raw[(i - g) * f["step"]:(i - g + 1) * f["step"]], min(64, f["blocks"] - i * 64), False) for i in range(g, h + 1)])[first - g * 64:first - g * 64 + many + 1]
    data, wide = net.piece(f["url"], int(at[0]), int(at[-1] - at[0]), state=f["state"]), min(cx, nx - x // cx * cx)
    out = np.empty(0)
    for k in range(many):
        long = min(ct, nt - (k0 + k) * ct)
        v = _undo(data[at[k] - at[0]:at[k + 1] - at[0]], wide * long, True).reshape(wide, long)[:x % cx + 1].sum(0).astype(np.int16)
        out = np.append(out, np.where(v == 32767, np.nan, v / f["scale"]))
    return out[a - k0 * ct:z - k0 * ct]


def series(model: tuple[str, int], name: str, lat: float, lon: float, start: datetime, hours: int) -> np.ndarray:
    """One quantity over one place, hour by hour."""
    (id_, per), h0 = model, int(start.timestamp() // 3600)
    y, x = round((lat + 90) * per), round((lon + 180) * per) % (360 * per)
    jobs, h, end = [], h0, h0 + hours
    while h < end:
        year = datetime.fromtimestamp(h * 3600, timezone.utc).year
        y0, y1 = (int(datetime(k, 1, 1, tzinfo=timezone.utc).timestamp() // 3600) for k in (year, year + 1))
        old, late = (f"year_{year}", y0, y1), (f"chunk_{h // RUN}", h // RUN * RUN, (h // RUN + 1) * RUN)
        z = min(end, y1 if year < 2022 else min(late[2], y1))
        jobs.append((h, z, (old, late) if year < 2022 else (late, old)))
        h = z

    now = datetime.now(timezone.utc).timestamp()

    def one(job) -> np.ndarray:
        a, z, ways = job
        out = np.full(z - a, np.nan)
        for file, zero, until in ways:
            f = _file(f"{HOST}/{id_}/{name}/{file}.om", running=until * 3600 > now - 60 * 86400)
            if f is not None:
                k = min(z - zero, f["dims"][2])
                if k > a - zero:
                    out[:k - (a - zero)] = _row(f, y, x, a - zero, k)
                break
        return out
    return np.concatenate([one(j) for j in jobs])


def year(lat: float, lon: float, when: datetime) -> tuple[dict, np.ndarray]:
    """The year of hours round a moment, as the viewer reads it: what is in it, and a byte an hour, quantity by quantity, each the step
    from the hour before (255 for an hour that nobody knows)."""
    when, last = when.astimezone(timezone.utc), datetime.now(timezone.utc) - timedelta(days=7)
    start = min(when - timedelta(days=183), last - timedelta(days=365)).replace(minute=0, second=0, microsecond=0) - timedelta(hours=BEFORE)
    start, hours = max(start, datetime(1940, 1, 2, tzinfo=timezone.utc)), 366 * 24 + BEFORE

    def row(n: str) -> np.ndarray:
        try:
            return series(LAND if n == "snow_depth" else ERA5, n, lat, lon, start, hours)
        except (ArithmeticError, IndexError, ValueError, TypeError, struct.error):
            if n != "snow_depth":  # by the sea the land's own record has blocks that cannot be read, and a year does without its snow
                raise
            return np.full(hours, np.nan)
    try:
        got = net.many(row, ROWS)
    except (ArithmeticError, IndexError, ValueError, TypeError, struct.error) as e:  # laid out in some new way, or cut short
        raise net.Unavailable(f"the record of that year cannot be read: {e}") from e
    if np.isnan(got[0]).mean() > .1:
        raise net.Unavailable("the record of that year has gaps")
    if (known := np.flatnonzero(~np.isnan(got[0])))[-1] + 1 < hours:
        hours = int(known[-1]) + 1
    rows, out = [], []
    for (name, (power, least)), v in zip(ROWS.items(), got):
        v = v[:hours]
        if np.isnan(v).all():
            continue
        r = np.maximum(v, 0) ** (1 / power) if power > 1 else v
        lo, hi = float(np.nanmin(r)), float(np.nanmax(r))
        step = max((hi - lo) / 254, least)
        q = np.where(np.isnan(r), 255, np.round((r - lo) / step)).astype(np.uint8)
        rows.append([name, float(f"{lo:.5g}"), float(f"{step:.5g}"), power])
        out.append(np.diff(q, prepend=np.uint8(0)))
    return dict(hours=hours, rows=rows) | {"from": int(start.timestamp() // 3600)}, np.concatenate(out)


# ------------------------------------------------------------------------------------------------ how it is packed

def _whole(b: bytes, p: int) -> tuple[int, int]:
    """A number with as many bytes after the first as it has ones at its head: one or three of them the high ones first, two or four the low ones first."""
    n = next(i for i in range(8) if not b[p] >> (7 - i) & 1)
    if n > 4:
        raise net.Unavailable("a longer number than any known here")
    return (b[p] & ((1 << (7 - n)) - 1)) << 8 * n | int.from_bytes(b[p + 1:p + 1 + n], "big" if n & 1 else "little"), p + 1 + n


def _small(b: bytes, p: int) -> tuple[int, int]:
    """The other way: most under 177 in one byte."""
    x = b[p]
    if x < 177:
        return x, p + 1
    if x < 241:
        return ((x - 177) << 8) + b[p + 1] + 177, p + 2
    if x < 249:
        return ((x - 241) << 16) + int.from_bytes(b[p + 1:p + 3], "little") + 16561, p + 3
    return int.from_bytes(b[p + 1:p + x - 245], "little"), p + x - 245


def _bits(b: bytes, p: int, n: int, w: int) -> tuple[np.ndarray, int]:
    """`n` numbers of `w` bits, one after another."""
    size = (n * w + 7) // 8
    v = np.unpackbits(np.frombuffer(b, np.uint8, size, p), count=n * w, bitorder="little").reshape(n, w)
    return v @ (1 << np.arange(w, dtype=np.int64)), p + size


def _columns(b: bytes, p: int, w: int) -> tuple[np.ndarray, int]:
    """128 of them, dealt out in turn to eight columns of sixteen bits."""
    v = np.frombuffer(b, np.uint8, 16 * w, p).reshape(w, 8, 2).transpose(1, 0, 2).reshape(8, -1)
    return (np.unpackbits(v, axis=1, bitorder="little").reshape(8, 16, w) @ (1 << np.arange(w, dtype=np.int64))).T.ravel(), p + 16 * w


def _block(b: bytes, p: int, n: int, broad: bool, size: int) -> tuple[np.ndarray, int]:
    """The next `n` numbers, 128 at most, and where they end. `size`: how many bytes one takes that is not packed."""
    kind, w = b[p] >> 6, b[p] & 63
    p += 1
    plain = (lambda q: _columns(b, q, w)) if broad else (lambda q: _bits(b, q, n, w))
    if kind == 0:
        return plain(p)
    if kind == 3:
        k = (w + 7) // 8
        return np.full(n, int.from_bytes(b[p:p + k], "little") & ((1 << w) - 1)), p + k
    more = b[p]
    p += 1
    if kind == 2:  # which of them need more bits, a bit for each; then those bits; then all the rest
        at = np.flatnonzero(np.unpackbits(np.frombuffer(b, np.uint8, (n + 7) // 8, p), count=n, bitorder="little"))
        high, p = _bits(b, p + (n + 7) // 8, len(at), more)
        v, p = plain(p)
        v[at] += high << w
        return v, p
    v, p = plain(p)
    add = []
    if more and b[p] == 255:  # packing them would have saved nothing: they stand as they are
        add, p = np.frombuffer(b, f"<u{size}", more, p + 1).astype(np.int64), p + 1 + size * more
    else:
        for _ in range(more):
            x, p = _small(b, p)
            add.append(x)
    v[list(b[p:p + more])] += np.array(add, np.int64) << w
    return v, p + more


def _undo(b: bytes, n: int, signed: bool) -> np.ndarray:
    """`n` numbers, each written as the step from the one before: sixteen bits up and down, or (where blocks begin) only ever upward."""
    s, p = _whole(b, 0)
    out = [np.array([s], np.int64)]
    n -= 1
    while n > 0:
        k = min(n, 128)
        v, p = _block(b, p, k, signed and k == 128, 2 if signed else 8)
        out.append((v >> 1) ^ -(v & 1) if signed else v)
        n -= k
    v = np.concatenate(out).cumsum()
    return v.astype(np.int16).astype(np.int64) if signed else v
