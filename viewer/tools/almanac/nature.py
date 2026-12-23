#!/usr/bin/env python3
"""Bake photocopy/almanac/nature.xz: which plants, birds and mammals people have met in each half degree of the world, from iNaturalist's open data.

  curl -s https://inaturalist-open-data.s3.amazonaws.com/observations.csv.gz | gunzip -c | python viewer/tools/almanac/nature.py read SCRATCH
  curl -s https://inaturalist-open-data.s3.amazonaws.com/taxa.csv.gz -o SCRATCH/taxa.csv.gz
  python viewer/tools/almanac/nature.py bake SCRATCH

One person counts once for a species in a quarter degree, however many pictures they took of it. Only what the community agreed on
is taken for wild things; what it marks as planted is kept apart, since that is what stands in streets and gardens.
"""
import json
import lzma
import sys
from pathlib import Path

import numpy as np
import pyarrow as pa
import pyarrow.compute as pc
import pyarrow.csv as cv
import pyarrow.parquet as pq

sys.path.insert(0, str(Path(__file__).resolve().parents[3]))
from photocopy.almanac import HERE, nature


def read(scratch: Path):
    r = cv.open_csv(pa.input_stream(sys.stdin.buffer), read_options=cv.ReadOptions(block_size=32 << 20), parse_options=cv.ParseOptions(delimiter="\t", quote_char=False, invalid_row_handler=lambda _: "skip"),
                    convert_options=cv.ConvertOptions(include_columns=["observer_id", "latitude", "longitude", "positional_accuracy", "taxon_id", "quality_grade", "observed_on"], strings_can_be_null=True, column_types={
                        "observer_id": pa.int32(), "latitude": pa.float32(), "longitude": pa.float32(), "positional_accuracy": pa.float32(), "taxon_id": pa.int32(), "quality_grade": pa.string(), "observed_on": pa.string()}))
    out = None
    for b in r:
        b = pa.Table.from_batches([b])
        b = b.filter(pc.and_(pc.and_(pc.is_valid(b["latitude"]), pc.is_valid(b["taxon_id"])), pc.less(pc.fill_null(b["positional_accuracy"], 0), 30000)))
        m = pc.fill_null(pc.utf8_slice_codeunits(b["observed_on"], 5, 7), "0")
        q = lambda c: pc.cast(pc.floor(pc.multiply(b[c], 4)), pa.int16(), safe=False)
        t = pa.table({"t": b["taxon_id"], "x": q("longitude"), "y": q("latitude"), "q": pc.cast(pc.index_in(pc.utf8_slice_codeunits(b["quality_grade"], 0, 1), pa.array(["r", "n", "c"])), pa.int8()),
                      "m": pc.cast(pc.if_else(pc.equal(m, ""), "0", m), pa.int8()), "o": b["observer_id"]})
        out = out or pq.ParquetWriter(scratch / "sightings.parquet", t.schema, compression="zstd")
        out.write_table(t)
    out.close()


def bake(scratch: Path):
    taxa = cv.read_csv(scratch / "taxa.csv.gz", parse_options=cv.ParseOptions(delimiter="\t", quote_char=False))
    ids, ranks = taxa["taxon_id"].to_numpy(), taxa["rank_level"].to_numpy(zero_copy_only=False)
    under = taxa["ancestry"].to_pylist()
    top = ids.max() + 1
    species, group = np.zeros(top, np.int32), np.full(top, -1, np.int8)
    for i, (t, a) in enumerate(zip(ids, under)):
        if ranks[i] > 10:
            continue
        up = (a or "").split("/")
        g = next((k for k, v in enumerate(nature.ROOTS) if v in up), -1)
        if g >= 0:
            group[t], species[t] = g, t  # a subspecies counts for its species, whose number stands before it
    level = np.full(top, 99.0)
    level[ids] = ranks
    for i in np.flatnonzero((ranks < 10) & (group[ids] >= 0)):
        species[ids[i]] = next((int(v) for v in reversed((under[i] or "").split("/")) if v and level[int(v)] == 10), 0)
    f, keys = pq.ParquetFile(scratch / "sightings.parquet"), {}
    parts = {(g, w): [] for g in range(len(nature.ROOTS)) for w in (0, 1)}
    for b in f.iter_batches(4_000_000):
        t, x, y, q, m, o = (np.asarray(b[c].fill_null(9) if c == "q" else b[c].fill_null(0)) for c in "txyqmo")
        ok = (t > 0) & (t < top)
        t, x, y, q, m, o = (a[ok] for a in (t, x, y, q, m, o))
        g, s = group[t], species[t]
        for k in range(len(nature.ROOTS)):
            for wild in (0, 1):
                sel = (g == k) & (s > 0) & (q == 0 if wild else q == 2)
                if wild == 0 and k:  # a planted bird is a pet
                    continue
                cell = ((y[sel] // 2 + 180).astype(np.int64) * 720 + (x[sel] // 2 + 360) % 720)
                season = np.where(m[sel] > 0, 1 << ((m[sel] % 12) // 3), 0)
                # the cell, the species and who saw it in one number, so that a sort puts one person's repeats side by side
                parts[k, wild].append((((cell << 22 | s[sel]) << 23 | o[sel] % (1 << 23)), season.astype(np.uint8)))
    out, blobs = dict(cells=[720, 360], groups=[]), []
    used = set()
    for (k, wild), p in list(parts.items()):
        if not p:
            continue
        a, season = np.concatenate([q[0] for q in p]), np.concatenate([q[1] for q in p])
        parts[k, wild] = None
        order = np.argsort(a, kind="stable")
        a, season = a[order], season[order]
        new = np.r_[True, a[1:] != a[:-1]]
        key, at = np.unique(a >> 23, return_index=True)
        n = np.add.reduceat(new.astype(np.int64), at)
        seasons = np.bitwise_or.reduceat(season, at)
        cell, s = key >> 22, key & (1 << 22) - 1
        rank = np.lexsort((-n, cell))
        cell, s, n, seasons = cell[rank], s[rank], n[rank], seasons[rank]
        first = np.r_[0, np.flatnonzero(np.diff(cell)) + 1]
        place = np.arange(len(cell)) - np.repeat(first, np.diff(np.r_[first, len(cell)]))
        total = np.repeat(np.add.reduceat(n, first), np.diff(np.r_[first, len(cell)]))
        keep = (place < nature.MOST[k]) & ((n > 1) | (total < 60))
        cell, s, n, seasons = cell[keep], s[keep], n[keep], seasons[keep]
        used |= set(np.unique(s).tolist())
        blobs.append((cell, s, n, seasons))
        out["groups"].append(dict(name=nature.GROUPS[k], wild=bool(wild), n=len(cell)))
        print(nature.GROUPS[k], "wild" if wild else "planted", f"{len(np.unique(cell)):,} half degrees, {len(np.unique(s)):,} species, {len(cell):,} entries", flush=True)
    names = dict(zip(ids.tolist(), taxa["name"].to_pylist()))
    order = sorted(used, key=lambda t: names[t])
    number = np.zeros(top, np.int64)
    number[order] = np.arange(len(order))
    out["names"] = [names[t] for t in order]
    raw = json.dumps(out, ensure_ascii=False).encode() + b"\n"
    for cell, s, n, seasons in blobs:
        step = np.diff(cell, prepend=0).astype("<u4")
        sp = number[s].astype("<u4").view(np.uint8).reshape(-1, 4)
        raw += step.view(np.uint8).reshape(-1, 4)[:, :3].T.tobytes() + sp[:, :3].T.tobytes() + np.clip(np.round(np.log2(1 + n) * 10), 1, 255).astype(np.uint8).tobytes() + seasons.astype(np.uint8).tobytes()
    z = lzma.compress(raw, preset=9)
    (HERE / "nature.xz").write_bytes(z)
    print(f"{len(order):,} species, {len(z) / 2**20:.1f} MB")


if __name__ == "__main__":
    dict(read=read, bake=bake)[sys.argv[1]](Path(sys.argv[2]))
