"""Numbers packed small, for a world is mostly numbers and somebody has to wait for them.

gzip looks for the same bytes again. A list of triangles or of corners has few of those as it stands, and very many once
each number is told by how far it is from the one before and the numbers' first bytes are put together, then their second
ones. So a file is turned in the way that suits it best before it is squeezed, and it says in its own head (the extra
field of a gzip file) which way that was: `KIND, bytes to a number, numbers to a row`. A file without that field is plain
gzip. The viewer turns it back in squeeze-sums.ts, and both must know the same ways.

    COLUMNS   the numbers of a row apart, each column whole
    STEPS     the same, each number as its distance from the one above it
    LAND      a square of 16-bit heights as Writer.u16 lays them out, each told from its three neighbours before it

Nothing is lost by any of this. `rounded` is what does lose something: digits finer than anybody can see.
"""

from __future__ import annotations

import struct
import zlib

import numpy as np

COLUMNS, STEPS, LAND = 1, 2, 3
WORD = {1: np.uint8, 2: np.dtype("<u2"), 4: np.dtype("<u4")}
MARK = b"PC"
SMALL = 1 << 18  # bytes of each of three samples that the ways are tried on


def _signless(a: np.ndarray) -> np.ndarray:
    """0, -1, 1, -2 ... as 0, 1, 2, 3 ...: small distances either way have an empty first byte."""
    bits = 8 * a.itemsize
    return ((a << 1) ^ (0 - (a >> (bits - 1)))).astype(a.dtype)


def _signed(a: np.ndarray) -> np.ndarray:
    return ((a >> 1) ^ (0 - (a & 1))).astype(a.dtype)


def _planes(a: np.ndarray) -> bytes:
    a = np.ascontiguousarray(a)
    return a.view(np.uint8).reshape(-1, a.itemsize).T.tobytes()


def _turn(raw: bytes, kind: int, wide: int, across: int) -> bytes:
    if kind == LAND:
        b = np.frombuffer(raw, np.uint8).reshape(2, -1, across).astype(np.uint16)
        d = (b[0] << 8) | b[1]
        d[1:] -= d[:-1].copy()
        return _planes(_signless(d))
    a = np.frombuffer(raw, WORD[wide]).reshape(-1, across)
    if kind == STEPS:
        d = a.copy()
        d[1:] -= a[:-1]
        a = _signless(d)
    return _planes(a.T)


def _back(raw: bytes, kind: int, wide: int, across: int) -> bytes:
    a = np.ascontiguousarray(np.frombuffer(raw, np.uint8).reshape(wide, -1).T).view(WORD[wide])
    if kind == LAND:
        d = np.cumsum(_signed(a.reshape(-1, across)), 0, dtype=np.uint16)
        return (d >> 8).astype(np.uint8).tobytes() + (d & 255).astype(np.uint8).tobytes()
    a = a.reshape(across, -1)
    if kind == STEPS:
        a = np.cumsum(_signed(a), 1, dtype=a.dtype)
    return np.ascontiguousarray(a.T).tobytes()


def _gzip(raw: bytes, way: tuple[int, int, int] | None = None) -> bytes:
    z = zlib.compressobj(6, zlib.DEFLATED, -15)
    body = z.compress(raw) + z.flush()
    field = MARK + struct.pack("<HBBI", 6, *way) if way else b""
    head = b"\x1f\x8b\x08" + bytes([4 if way else 0]) + bytes(5) + b"\xff" + (struct.pack("<H", len(field)) + field if way else b"")
    return head + body + struct.pack("<II", zlib.crc32(raw), len(raw) & 0xffffffff)


def _ways(a: np.ndarray) -> list[tuple[int, int, int]]:
    """The ways worth trying: by the row as the numbers are shaped, one long column, and triangles by threes."""
    if a.dtype.names:  # records: their fields in whole words
        wide, across = 4, a.itemsize // 4
    else:
        wide, across = a.itemsize, int(np.prod(a.shape[1:], dtype=int)) if a.ndim > 1 else 1
    if wide not in WORD or a.nbytes % 4 and a.dtype.names:
        return []
    rows = {1} | ({across} if across <= 64 else set()) | ({3} if wide == 4 and a.dtype.kind in "ui" and a.size % 3 == 0 else set())
    return [(k, wide, n) for n in sorted(rows) for k in (COLUMNS, STEPS) if (k, wide, n) != (COLUMNS, 1, 1)]


def pack(a: np.ndarray, land: int = 0) -> bytes:
    """An array as a file. `land`: it is a square of heights so many to the side, laid out by Writer.u16."""
    a = np.ascontiguousarray(a)
    raw = a.tobytes()
    if land:
        return _gzip(_turn(raw, LAND, 2, land), (LAND, 2, land))
    if len(raw) < 256:
        return _gzip(raw)
    best, least = None, None
    for way in [None, *_ways(a)]:
        row = way[1] * way[2] if way else 1
        n, size = len(raw) // row, SMALL // row * row
        parts = [raw] if len(raw) <= 3 * SMALL else [raw[at * row:at * row + size] for at in (0, (n - size // row) // 2, n - size // row)]
        took = sum(len(zlib.compress(_turn(p, *way) if way else p, 6)) for p in parts)
        if least is None or took < least * .98:  # the plainer way, unless another is worth the turning
            best, least = way, took
    return _gzip(_turn(raw, *best), best) if best else _gzip(raw)


def unpack(b: bytes) -> bytes:
    """What `pack` was given, or what is in any gzip file."""
    raw = zlib.decompress(b, 31)
    if not b[3] & 4 or b[12:14] != MARK:
        return raw
    return _back(raw, *struct.unpack_from("<BBI", b, 16))


def rounded(a: np.ndarray, step) -> np.ndarray:
    """To whole steps, each a power of two, so that the digits after them are noughts and take no room. One step, or one for each column."""
    s = np.exp2(np.floor(np.log2(np.asarray(step, float))))
    return (np.round(np.asarray(a, float) / s) * s).astype(np.float32)
