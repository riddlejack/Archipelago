#!/usr/bin/env python3
"""Bake which stones the world's streets are laid with, out of the whole of OpenStreetMap (ODbL):

  photocopy/sources/laid.xz       for finished places: the numbers of the ways that say "sett", "cobblestone" or "unhewn_cobblestone" (sources/laid.py reads it)
  viewer/src/draft/laid-table.ts  for drafts, whose tiles don't say which ways they were made from: where stones as they were found are at home (draft/laid.ts)
  SCRATCH/laid                    for drafts, as tall/laid in the site data: where the middle of each such street lies, 3 MB for the world, of which a draft reads one square of 2.5 degrees

  python viewer/tools/laid.py SCRATCH          # an hour with 10 jobs; what is done stays in SCRATCH, so it can be stopped and begun again

The planet lies on a public bucket as one ORC file of 130 GB, in stripes that can be read one by one: nodes first, then ways. The ways are read for
their surface, and the nodes for where the middle of each such way lies. "cobblestone" is what some call setts and others round stones: a way is
counted among the round ones where, of those round it that do say which (within some 25 km, or 100 or 300 where that is under twenty), more are round.
"""
import base64
import json
import lzma
import os
import sys
import time
import urllib.request
from concurrent.futures import ProcessPoolExecutor
from pathlib import Path

import numpy as np

URL = "https://osm-pds.s3.amazonaws.com/planet/planet-latest.orc"
ROOT = Path(__file__).resolve().parents[2]
WORDS = {"sett": 0, "cobblestone": 1, "cobblestone:flattened": 1, "unhewn_cobblestone": 2}
CELL, WIDE, ENOUGH = .02, (.25, 1, 3), 20  # degrees; and how many streets hereabouts must say which before they are asked
AHEAD, JOBS = 12_000_000, 10
SQUARE = 2.5  # degrees


class Far:
    """The file read over the network, a good piece at a time."""

    def __init__(self):
        self.size_ = int(urllib.request.urlopen(urllib.request.Request(URL, method="HEAD"), timeout=30).headers["Content-Length"])
        self.at, self.kept, self.closed = 0, [], False

    readable = seekable = lambda self: True
    writable = lambda self: False
    tell, size, flush, close = lambda self: self.at, lambda self: self.size_, lambda self: None, lambda self: None

    def seek(self, to, whence=0):
        self.at = to + (0, self.at, self.size_)[whence]
        return self.at

    def read(self, n=-1):
        a, b = self.at, self.size_ if n < 0 else min(self.size_, self.at + n)
        self.at = b
        for x, d in self.kept:
            if x <= a and b <= x + len(d):
                return d[a - x:b - x]
        lo, hi = (max(0, a - 4_000_000), b) if a > self.size_ - 50_000_000 else (a, min(self.size_, max(b, a + AHEAD)))
        for k in range(6):
            try:
                d = urllib.request.urlopen(urllib.request.Request(URL, headers={"Range": f"bytes={lo}-{hi - 1}"}), timeout=30).read()
                if len(d) == hi - lo:
                    break
            except OSError:
                if k == 5:
                    raise
            time.sleep(1 + 2 * k)
        self.kept = [(lo, d), *self.kept[:3]]
        return d[a - lo:b - lo]


_file = None


def _stripe(i: int, columns: list[str]):
    """Some columns of one stripe, asked for again on a fresh line if it breaks."""
    global _file
    import pyarrow as pa
    from pyarrow import orc
    for k in range(5):
        try:
            _file = _file or orc.ORCFile(pa.PythonFile(Far(), mode="r"))
            return _file.read_stripe(i, columns=columns)
        except OSError:
            _file = None
            if k == 4:
                raise
            time.sleep(3)


def _done(path: Path, what) -> int:
    np.save(path.with_suffix(".part.npy"), what)
    os.replace(path.with_suffix(".part.npy"), path)
    return len(what)


def ways(job) -> int:
    """(way, word, its middle node) of the streets of one stripe."""
    import pyarrow as pa
    import pyarrow.compute as pc
    i, out = job
    if out.exists():
        return 0
    kind = _stripe(i, ["type"]).column(0)
    if kind[-1].as_py() == "node" or kind[0].as_py() == "relation":
        return _done(out, np.zeros((0, 3), np.int64))
    b = _stripe(i, ["id", "tags"])
    ids, tags = b.column(0), b.column(1)
    hit = np.flatnonzero(np.asarray(pc.fill_null(pc.and_(pc.equal(tags.keys, "surface"), pc.is_in(tags.items, pa.array(list(WORDS)))), False)))
    rows, nodes = np.searchsorted(np.asarray(tags.offsets), hit, "right") - 1, _stripe(i, ["nds"]).column(0) if len(hit) else None
    got = []
    for r in map(int, rows):
        t, n = dict(tags[r].as_py()), nodes[r].as_py() if kind[r].as_py() == "way" else None
        if n and "highway" in t:
            got.append((ids[r].as_py(), WORDS[t["surface"]], n[len(n) // 2]["ref"]))
    return _done(out, np.array(got, np.int64).reshape(-1, 3))


def spots(job) -> int:
    """(node, latitude, longitude) of those asked for that lie in one stripe."""
    import pyarrow as pa
    import pyarrow.compute as pc
    i, out, want = job
    if out.exists():
        return 0
    b = _stripe(i, ["id", "type"])
    node = np.asarray(pc.equal(b.column(1), "node"))
    ids, asked = np.asarray(b.column(0))[node], np.load(want, mmap_mode="r")
    if not len(ids):
        return _done(out, np.zeros((0, 3)))
    asked = asked[np.searchsorted(asked, ids[0]):np.searchsorted(asked, ids[-1], "right")]
    at = np.searchsorted(ids, asked)
    on = ids[at] == asked if len(asked) else np.zeros(0, bool)
    if not on.any():
        return _done(out, np.zeros((0, 3)))
    c, rows = _stripe(i, ["lat", "lon"]), pa.array(at[on])
    return _done(out, np.column_stack([asked[on], *(np.asarray(pc.cast(pc.take(c.column(q), rows), pa.float64())) for q in (0, 1))]))


def _each(pool, what, jobs, name: str) -> None:
    t = time.time()
    for k, _ in enumerate(pool.map(what, jobs)):
        if k % 200 == 0:
            print(f"{name}: {k} of {len(jobs)}, {time.time() - t:.0f} s", flush=True)


def steps(sorted_numbers) -> bytes:
    """Numbers that only grow, as the steps between them: seven bits to a byte, the low ones first, the high bit where more follow."""
    out = bytearray()
    for d in np.diff(np.asarray(sorted_numbers, np.int64), prepend=0).tolist():
        while d > 127:
            out.append(d & 127 | 128)
            d >>= 7
        out.append(d)
    return bytes(out)


def round_ones(word, lat, lon):
    """Which ways are laid with stones as they were found: those that say so, and the plain "cobblestone" of the parts of the world where that is what it means."""
    out, open_ = word == 2, word == 1
    for wide in WIDE:
        n = round(360 / wide)
        key = lambda la, lo: ((la + 90) // wide).clip(0, n // 2 - 1).astype(np.int64) * n + ((lo + 180) // wide).astype(np.int64) % n
        hewn, found = (sum(np.bincount(key(lat[word == q] + u, lon[word == q] + v), minlength=n * n // 2) for u in (-wide, 0, wide) for v in (-wide, 0, wide))[key(lat, lon)] for q in (0, 2))
        told = open_ & (hewn + found >= ENOUGH)
        out |= told & (found > hewn)
        open_ &= ~told
    return out


def main(scratch: Path) -> None:
    from pyarrow import PythonFile, orc
    for d in ("ways", "nodes"):
        (scratch / d).mkdir(parents=True, exist_ok=True)
    n = orc.ORCFile(PythonFile(Far(), mode="r")).nstripes
    with ProcessPoolExecutor(JOBS) as pool:
        _each(pool, ways, [(i, scratch / "ways" / f"{i}.npy") for i in reversed(range(n))], "ways")
        W = np.concatenate([np.load(p) for p in sorted((scratch / "ways").glob("[0-9]*[0-9].npy"))])
        np.save(scratch / "want.npy", np.unique(W[:, 2]))
        first = min(int(p.stem) for p in (scratch / "ways").glob("[0-9]*[0-9].npy") if p.stat().st_size > 200)
        _each(pool, spots, [(i, scratch / "nodes" / f"{i}.npy", scratch / "want.npy") for i in range(first + 1)], "nodes")
    bake(W, np.concatenate([np.load(p) for p in sorted((scratch / "nodes").glob("[0-9]*[0-9].npy"))]), scratch)


def bake(W, N, scratch: Path) -> None:
    """W: (way, word, its middle node); N: (node, latitude, longitude)."""
    N = N[np.argsort(N[:, 0])]
    at = np.searchsorted(N[:, 0], W[:, 2]).clip(0, len(N) - 1)
    on = N[at, 0] == W[:, 2]
    word, lat, lon = W[on, 1], N[at[on], 1], N[at[on], 2]
    own = round_ones(word, lat, lon)
    squares(word, lat, lon, own, scratch / "laid")
    meant = W[:, 1].copy()
    meant[np.flatnonzero(on)[own]] = 2
    lists = [np.unique(W[meant == k, 0]) for k in range(3)]
    raw = np.array([len(q) for q in lists], "<u4").tobytes() + b"".join(map(steps, lists))
    (ROOT / "photocopy/sources/laid.xz").write_bytes(lzma.compress(raw, preset=9 | lzma.PRESET_EXTREME))
    n = round(360 / CELL)
    key = ((lat + 90) // CELL).astype(np.int64) * n + ((lon + 180) // CELL).astype(np.int64)
    cells = np.unique(key[own])
    count = lambda m: np.bincount(np.searchsorted(cells, key[m & np.isin(key, cells)]), minlength=len(cells))
    few = lambda c: np.minimum(np.ceil(np.log2(c + 1)), 15).astype(np.uint8)  # 0, 1, 2-3, 4-7 ...
    table = np.array([len(cells)], "<u4").tobytes() + (few(count(word == 2)) << 4 | few(count(own & (word == 1)))).tobytes() + few(count(~own)).tobytes() + steps(cells)
    (ROOT / "viewer/src/draft/laid-table.ts").write_text("// Baked by viewer/tools/laid.py: (c) OpenStreetMap contributors, ODbL.\n"
                                                         f"export default '{base64.b64encode(table).decode()}';\n")
    print(f"{len(W):,} ways, {on.mean():.1%} of them found on the ground; {own.sum():,} of round stones in {len(cells):,} cells")


def squares(word, lat, lon, own, out: Path) -> None:
    """For the drafts' data: each such street's middle, in squares of `SQUARE` degrees (draft/laid.ts reads them)."""
    out.mkdir(parents=True, exist_ok=True)
    n = round(360 / SQUARE)
    u, v = (lat + 90) / SQUARE, ((lon + 180) / SQUARE) % n
    key = np.floor(u).astype(np.int64) * n + np.floor(v).astype(np.int64)
    at = (np.floor(u % 1 * 65536).astype("<u4") << 16) | np.floor(v % 1 * 65536).astype("<u4")
    order = np.lexsort((at, own, key))
    key, at, own = key[order], at[order], own[order]
    cut = np.flatnonzero(np.r_[True, np.diff(key) != 0, True])
    for a, b in zip(cut[:-1], cut[1:]):
        (out / f"{key[a] // n}_{key[a] % n}.bin").write_bytes(np.r_[np.uint32((~own[a:b]).sum()), at[a:b]].astype("<u4").tobytes())
    (out / "index.json").write_text(json.dumps([f"{k // n}_{k % n}" for k in key[cut[:-1]].tolist()]))


if __name__ == "__main__":
    main(Path(sys.argv[1]))
