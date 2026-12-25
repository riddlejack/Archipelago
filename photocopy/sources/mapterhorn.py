"""National laser surveys of the bare ground, some forty countries in one set of tiles: Mapterhorn's mirror on Source Cooperative.

Tiles are 512 pixels, WebP, heights coded as Terrarium does. One archive (PMTiles) holds the whole world to zoom 12; each
zoom-6 square with something finer has its own, as deep as its survey is sharp. How deep a tile was found is how fine the
survey under it was, so `elevation` gives that back too.
"""

from __future__ import annotations

import gzip
import io
import json
import math
import struct
from functools import lru_cache

import numpy as np
from PIL import Image
from .. import nd as ndimage

from .. import net
from ..geo import Frame
from ..raster import Grid

BASE = "https://s3.us-west-2.amazonaws.com/us-west-2.opendata.source.coop/mapterhorn/mapterhorn/"
SIDE = 512
DEEPEST = 17
# metres between the survey's own samples, by the deepest zoom it was cut to
NATIVE = {12: 30.0, 13: 10.0, 14: 5.0, 15: 2.0, 16: 1.0, 17: 0.5, 18: 0.25}

CREDIT = ("Mapterhorn terrain tiles, from open national elevation surveys", "https://mapterhorn.com/attribution")


@lru_cache(maxsize=64)
def _head(name: str) -> dict | None:
    raw = net.piece(BASE + name, 0, 127)
    if raw is None or raw[:7] != b"PMTiles":
        return None
    q = struct.unpack_from("<11Q", raw, 8)
    return dict(root=(q[0], q[1]), leaves=q[4], tiles=q[6], packed=raw[97] == 2)


@lru_cache(maxsize=512)
def _directory(name: str, start: int, length: int, packed: bool):
    """Tile ids, runs, lengths and offsets, as four arrays."""
    raw = net.piece(BASE + name, start, length)
    if raw is None:
        raise net.Unavailable(f"{name} went away")
    if packed:
        raw = gzip.decompress(raw)
    b = np.frombuffer(raw, np.uint8)
    ends = np.nonzero(b < 128)[0]  # the last byte of each number
    starts = np.concatenate([[0], ends[:-1] + 1])
    v = np.zeros(len(ends), np.uint64)
    for k in range(int((ends - starts).max()) + 1):
        m = starts + k <= ends
        v[m] |= (b[starts[m] + k].astype(np.uint64) & np.uint64(127)) << np.uint64(7 * k)
    n = int(v[0])
    ids, runs, sizes, at = np.cumsum(v[1:1 + n]), v[1 + n:1 + 2 * n], v[1 + 2 * n:1 + 3 * n], v[1 + 3 * n:1 + 4 * n].copy()
    out = np.zeros(n, np.uint64)
    for i in range(n):  # nought means straight after the one before
        out[i] = at[i] - np.uint64(1) if at[i] else out[i - 1] + sizes[i - 1]
    return ids, runs, sizes, out


def _id(z: int, x: int, y: int) -> int:
    """A tile's number: every zoom above it, then its place along a Hilbert curve."""
    d, s = (4**z - 1) // 3, 2**z // 2
    while s:
        rx, ry = int(x & s > 0), int(y & s > 0)
        d += s * s * ((3 * rx) ^ ry)
        if not ry:
            if rx:
                x, y = s - 1 - x, s - 1 - y
            x, y = y, x
        s //= 2
    return d


def _raw(z: int, x: int, y: int) -> bytes | None:
    name = "planet.pmtiles" if z <= 12 else f"6-{x >> (z - 6)}-{y >> (z - 6)}.pmtiles"
    h = _head(name)
    if h is None:
        return None
    t, (start, length) = np.uint64(_id(z, x, y)), h["root"]
    for _ in range(4):
        ids, runs, sizes, at = _directory(name, start, length, h["packed"])
        i = int(np.searchsorted(ids, t, "right")) - 1
        if i < 0:
            return None
        if runs[i] == 0:
            start, length = h["leaves"] + int(at[i]), int(sizes[i])
            continue
        return net.piece(BASE + name, h["tiles"] + int(at[i]), int(sizes[i])) if t < ids[i] + runs[i] else None
    return None


@lru_cache(maxsize=48)
def _cut(z: int, x: int, y: int) -> np.ndarray | None:
    """Heights of a tile that was cut."""
    raw = _raw(z, x, y)
    if raw is None:
        return None
    p = np.asarray(Image.open(io.BytesIO(raw)).convert("RGB")).astype(np.float32)
    return p[..., 0] * 256 + p[..., 1] + p[..., 2] / 256 - 32768


def _rimmed(a: np.ndarray, z: int, x: int, y: int, west: bool, east: bool, north: bool, south: bool) -> np.ndarray:
    """A tile with one more row and column all round, its neighbours' where they are asked for: drawn larger by itself, each tile is level along its
    edge and then takes a step, a ruled ledge across the whole landscape."""
    a = np.pad(a, 1, mode="edge")
    n = 2**z
    for i, j in ((i, j) for j in (-1, 0, 1) for i in (-1, 0, 1) if (i or j)):
        if (i < 0 and not west) or (i > 0 and not east) or (j < 0 and not north) or (j > 0 and not south) or not 0 <= y + j < n:
            continue
        if (b := _cut(z, (x + i) % n, y + j)) is None:
            continue
        to = tuple({-1: slice(0, 1), 0: slice(1, -1), 1: slice(-1, None)}[k] for k in (j, i))
        of = tuple({-1: slice(-1, None), 0: slice(None), 1: slice(0, 1)}[k] for k in (j, i))
        a[to] = b[of]
    return a


def _tile(z: int, x: int, y: int) -> tuple[np.ndarray, int] | None:
    """Heights of a tile and the zoom they really came from: a tile that was never cut is a piece of the one above it."""
    for up in range(z - 4):
        a = _cut(z - up, x >> up, y >> up)
        if a is None:
            continue
        if up:
            s, i, j, last = SIDE / 2**up, x & (2**up - 1), y & (2**up - 1), 2**up - 1
            a = _rimmed(a, z - up, x >> up, y >> up, i == 0, i == last, j == 0, j == last)
            r = (np.arange(SIDE) + .5) / 2**up + .5
            a = ndimage.map_coordinates(a, np.meshgrid(r + j * s, r + i * s, indexing="ij"), order=1, mode="nearest")
        return a, z - up
    return None


def _merc(la, lo, z: int):
    n, r = 2**z * SIDE, np.radians(la)
    return (np.asarray(lo) + 180) / 360 * n - .5, (1 - np.log(np.tan(r) + 1 / np.cos(r)) / math.pi) / 2 * n - .5


def elevation(frame: Frame, grid: Grid) -> tuple[np.ndarray, np.ndarray]:
    """Bare ground on a grid, and how many metres apart the survey behind each cell had its samples."""
    x, z = grid.centres()
    la, lo = frame.latlon(x, z)
    px = 40075016.7 * math.cos(math.radians(frame.lat)) / SIDE
    zoom = int(np.clip(math.ceil(math.log2(px / grid.cell) - .15), 5, DEEPEST))
    u, v = _merc(la, lo, zoom)
    x0, x1, y0, y1 = int(u.min()) // SIDE, int(u.max() + 1) // SIDE, int(v.min()) // SIDE, int(v.max() + 1) // SIDE
    keys = [(i, j) for j in range(y0, y1 + 1) for i in range(x0, x1 + 1)]
    got = net.many(lambda k: _tile(zoom, k[0] % 2**zoom, k[1]), keys)
    big = np.full(((y1 - y0 + 1) * SIDE, (x1 - x0 + 1) * SIDE), np.nan, np.float32)
    deep = np.zeros((y1 - y0 + 1, x1 - x0 + 1), np.int32)
    for (i, j), t in zip(keys, got):
        if t is not None:
            big[(j - y0) * SIDE:(j - y0 + 1) * SIDE, (i - x0) * SIDE:(i - x0 + 1) * SIDE] = t[0]
            deep[j - y0, i - x0] = t[1]
    if not deep.any():
        raise net.Unavailable("Mapterhorn has no tiles here")
    out = ndimage.map_coordinates(big, [v - y0 * SIDE, u - x0 * SIDE], order=1, mode="nearest").astype(np.float32)
    if zoom >= 12 and (deep >= 12).any():
        # the tile drawn may be coarser than the survey: ask how deep this square goes
        native = np.full(deep.shape, 30.0, np.float32)
        for j, i in np.argwhere(deep >= 12):
            d = int(deep[j, i])
            if d == zoom:
                a, b = (x0 + int(i)) % 2**zoom, y0 + int(j)
                while d < DEEPEST and _there(d + 1, a * 2 + 1, b * 2 + 1):
                    d, a, b = d + 1, a * 2 + 1, b * 2 + 1
            native[j, i] = NATIVE[d]
    else:
        native = np.full(deep.shape, max(grid.cell, 30.0), np.float32)
    r, c = np.clip((v / SIDE).astype(int) - y0, 0, deep.shape[0] - 1), np.clip((u / SIDE).astype(int) - x0, 0, deep.shape[1] - 1)
    return out, honest(out, native[r, c], grid.cell)


def honest(h: np.ndarray, native: np.ndarray, cell: float) -> np.ndarray:
    """Where a tile was cut as fine as its neighbours but filled from a survey from orbit, as round the peaks of Fiordland, it says one metre and knows
    thirty. Steep ground gives it away: measured by laser, a quarter to a half of its roughness is finer than eight metres, and there a tenth."""
    if cell > 8.5 or not (native < 20).any() or min(h.shape) * cell < 400:
        return native
    f = np.nan_to_num(h.astype(np.float32))
    fine, wide = (ndimage.gaussian_filter((f - ndimage.gaussian_filter(f, q / cell)) ** 2, 90 / cell) for q in (8, 32))
    smooth = (wide > 2.5**2) & (fine < .15**2 * wide)
    lab, n = ndimage.label(smooth)  # (a cone of ash or a field of ice is smooth too, but not a square kilometer of steep ground)
    big = np.bincount(lab.ravel(), minlength=n + 1) * cell**2 > min(1e6, .2 * h.size * cell**2)
    big[0] = False
    smooth = ndimage.binary_dilation(big[lab], iterations=max(1, int(40 / cell)))
    return np.where(smooth & (native < 20), np.float32(30), native).astype(native.dtype)


def _there(z: int, x: int, y: int) -> bool:
    if z <= 12:
        return True
    name = f"6-{x >> (z - 6)}-{y >> (z - 6)}.pmtiles"
    h = _head(name)
    if h is None:
        return False
    t, (start, length) = np.uint64(_id(z, x, y)), h["root"]
    for _ in range(4):
        ids, runs, sizes, at = _directory(name, start, length, h["packed"])
        i = int(np.searchsorted(ids, t, "right")) - 1
        if i < 0:
            return False
        if runs[i]:
            return bool(t < ids[i] + runs[i])
        start, length = h["leaves"] + int(at[i]), int(sizes[i])
    return False


# which of the surveys a country's tiles come from, for the credit line: the first two letters of its name there, bar these
_COUNTRY = {"UK": "GB"}


def credits(cc: str | None, native: float) -> list[tuple[str, str]]:
    """The people whose survey this is: a line for each source the tiles list for this country at about this sharpness."""
    try:
        rows = net.get_json(BASE + "attribution.json", missing_ok=True) or []
    except (net.Unavailable, json.JSONDecodeError):
        rows = []
    out: dict = {}
    for r in rows:
        k = r["source"][:2].upper()
        if cc and _COUNTRY.get(k, k) == cc and native / 2.1 <= max(r["resolution"], 1) <= native * 2.1:
            out.setdefault((r["producer"], r["license"]), (f"{r['producer']} ({r['license']})", r["website"]))
    return list(out.values())[:6]
