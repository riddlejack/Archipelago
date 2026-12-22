"""Keeping a built world on disk, so that more photos can be solved against it later.

The big arrays are heights, colours and masks on grids. Each is written with its bytes sorted by significance and
squeezed on its own thread: smooth ground then takes a fraction of its room, and the file is quick to write and read.
"""

from __future__ import annotations

import pickle
import zlib
from concurrent.futures import ThreadPoolExecutor
from pathlib import Path

import numpy as np

KIND = "photocopy-build-2"
ROUGH = {"colours": 4096, "sats": 4096, "aerial": 4096, "canopy": 64, "water_flow": 1024, "native": 16}  # steps to the unit: finer than anything drawn from them
BIG = 1 << 16


def _coarser(v, steps: int):
    """The same numbers to the nearest step, which leaves zeros at the end of each for the squeezing."""
    if isinstance(v, np.ndarray) and v.dtype in (np.float32, np.float64) and v.size > BIG:
        return (np.round(v * steps) / steps).astype(v.dtype)
    if isinstance(v, (list, tuple)) and not hasattr(v, "_fields"):
        return type(v)(_coarser(a, steps) for a in v)
    if isinstance(v, dict):
        return {k: _coarser(a, steps) for k, a in v.items()}
    return v


def _pack(b: pickle.PickleBuffer) -> tuple[int, int, bytes]:
    raw, m = b.raw(), memoryview(b)
    n, k = raw.nbytes, m.itemsize
    if k in (2, 4, 8) and n > BIG:
        raw = np.frombuffer(raw, np.uint8).reshape(-1, k).T.tobytes()
    else:
        k = 1
    return n, k, zlib.compress(raw, 1)


def _unpack(t: tuple[int, int, bytes]) -> bytearray:
    n, k, z = t
    raw = bytearray(zlib.decompress(z, bufsize=n))
    return raw if k == 1 else bytearray(np.frombuffer(raw, np.uint8).reshape(k, -1).T.tobytes())


def write(path: Path, d: dict) -> None:
    d = dict(d, data={k: _coarser(v, ROUGH[k]) if k in ROUGH else v for k, v in d["data"].items()})
    parts: list[pickle.PickleBuffer] = []
    head = pickle.dumps(d, protocol=5, buffer_callback=parts.append)
    with ThreadPoolExecutor(4) as ex:
        body = list(ex.map(_pack, parts))
    new = Path(path).with_suffix(".new")  # a full disk or a closed lid must not cost the old one
    with open(new, "wb") as f:
        pickle.dump(dict(kind=KIND, head=head, body=body), f, protocol=5)
    new.replace(path)


def read(path: Path) -> dict:
    """Only ever read back from your own folder: a pickle from a stranger can run anything."""
    with open(path, "rb") as f:
        d = pickle.load(f)
    if not isinstance(d, dict) or d.get("kind") != KIND:
        return d  # written before the squeezing
    with ThreadPoolExecutor(4) as ex:
        return pickle.loads(d["head"], buffers=list(ex.map(_unpack, d["body"])))
