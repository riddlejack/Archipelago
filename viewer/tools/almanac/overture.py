#!/usr/bin/env python3
"""Bake the tables of photocopy/almanac that say how the world builds: every building and road in Overture Maps that somebody described.

  python viewer/tools/almanac/overture.py buildings SCRATCH      # about ten minutes and 700 MB of scratch on four cores
  python viewer/tools/almanac/overture.py roads SCRATCH
  python viewer/tools/almanac/overture.py untold SCRATCH        # how many roads there are, described or not
  python viewer/tools/almanac/overture.py bake SCRATCH

Overture has some 2.6 billion buildings in 260 GB, but nearly all of them say nothing of themselves. Its files keep each column
apart and note how many of its values are missing, so only the pieces with a tag in them are read, and of those only the tags.
"""
import lzma
import multiprocessing as mp
import os
import sys
import time
from concurrent.futures import ThreadPoolExecutor
from pathlib import Path

import numpy as np
import pyarrow as pa
import pyarrow.compute as pc
import pyarrow.fs as fs
import pyarrow.parquet as pq

sys.path.insert(0, str(Path(__file__).resolve().parents[3]))
from photocopy import almanac as al
from photocopy.almanac import grid
from photocopy.sources import overture

KIND = {"buildings": ("buildings", "building"), "roads": ("transportation", "segment")}
TAGS = ["facade_color", "facade_material", "roof_material", "roof_shape", "roof_color"]
SAID = {"buildings": TAGS + ["num_floors"], "roads": ["road_surface.list.element.value", "width_rules.list.element.value"]}
READ = {"buildings": TAGS + ["class", "subtype", "num_floors", "height", "bbox.xmin", "bbox.ymin", "bbox.xmax", "bbox.ymax"],
        "roads": ["subtype", "class", "road_surface", "width_rules", "bbox.xmin", "bbox.ymin", "bbox.xmax", "bbox.ymax"]}


def first(col, key):
    """The first element's field, of a column of lists of structs."""
    col = col.combine_chunks()
    col = pa.concat_arrays(col.chunks) if isinstance(col, pa.ChunkedArray) else col
    n = pc.fill_null(pc.list_value_length(col), 0).to_numpy(zero_copy_only=False)
    flat, at = pc.struct_field(col.flatten(), key), np.r_[0, np.cumsum(n)[:-1]]
    return flat.take(pa.array(np.where(n > 0, at, 0), mask=n == 0)) if len(flat) else pa.nulls(len(n), flat.type)


def one(what, s3, path, out):
    dst = out / f"{Path(path).name.split('-')[1]}.parquet"
    if dst.exists():
        return
    f = pq.ParquetFile(s3.open_input_file(path), pre_buffer=True)
    m, parts = f.metadata, []
    col = {m.row_group(0).column(i).path_in_schema: i for i in range(m.row_group(0).num_columns)}

    def some(r, c):
        st = r.column(col[c]).statistics
        return st is None or st.null_count is None or st.null_count < r.num_rows
    full = [g for g in range(m.num_row_groups) if what == "roads" or any(some(m.row_group(g), c) for c in SAID[what])]
    for i in range(0, len(full), 16):
        t = f.read_row_groups(full[i:i + 16], columns=READ[what], use_threads=False)
        if what == "roads":
            t = t.filter(pc.equal(t["subtype"], "road"))
            t = t.append_column("surface", first(t["road_surface"], "value")).append_column("width", pc.cast(first(t["width_rules"], "value"), pa.float32())).drop_columns(["road_surface", "width_rules", "subtype"])
            keep = pc.or_(pc.is_valid(t["surface"]), pc.is_valid(t["width"]))
        else:
            keep = pc.is_valid(t["num_floors"])
            for c in TAGS:
                keep = pc.or_(keep, pc.is_valid(t[c]))
        t = t.filter(keep)
        if not len(t):
            continue
        b = t["bbox"].combine_chunks()
        b = pa.concat_arrays(b.chunks) if isinstance(b, pa.ChunkedArray) else b
        x0, y0, x1, y1 = (np.asarray(b.field(k)) for k in ("xmin", "ymin", "xmax", "ymax"))
        area = (x1 - x0) * np.cos(np.radians(y0)) * 111320 * (y1 - y0) * 110574
        parts.append(t.drop_columns(["bbox"]).append_column("lon", pa.array(((x0 + x1) / 2).astype("f4"))).append_column("lat", pa.array(((y0 + y1) / 2).astype("f4"))).append_column("box", pa.array(area.astype("f4"))))
    new = dst.with_suffix(".new")
    if parts:
        pq.write_table(pa.concat_tables(parts), new, compression="zstd")
    else:
        new.touch()
    new.replace(dst)


def tally(what, s3, path, out):
    """Every road of a file, by cell, kind and whether its surface is told."""
    dst = out / f"{Path(path).name.split('-')[1]}.npy"
    if dst.exists():
        return
    f, n = pq.ParquetFile(s3.open_input_file(path), pre_buffer=True), np.zeros(al.NY * al.NX * len(al.ROADS) * 2, np.int32)
    for i in range(0, f.metadata.num_row_groups, 16):
        t = f.read_row_groups(list(range(i, min(i + 16, f.metadata.num_row_groups))), columns=["class", "road_surface.list.element.value", "bbox.xmin", "bbox.ymin"], use_threads=False)
        b = t["bbox"].combine_chunks()
        b = pa.concat_arrays(b.chunks) if isinstance(b, pa.ChunkedArray) else b
        t = t.append_column("lon", b.field("xmin")).append_column("lat", b.field("ymin"))
        kind, told = codes(t, "class", lambda c: al.OF_ROAD.get(c, -1)), pc.fill_null(pc.greater(pc.list_value_length(t["road_surface"]), 0), False).to_numpy(zero_copy_only=False)
        k, m = np.unique(((cells(t) * len(al.ROADS) + kind) * 2 + told)[kind >= 0], return_counts=True)
        n[k] += m.astype(np.int32)
    k = np.flatnonzero(n)
    np.save(dst, np.stack([k, n[k]]))


def cells(t):
    return np.clip(((90 - t["lat"].to_numpy()) / al.CELL).astype(int), 0, al.NY - 1) * al.NX + ((t["lon"].to_numpy() + 180) / al.CELL).astype(int) % al.NX


def work(what, out, i, n):
    s3 = fs.S3FileSystem(anonymous=True, region="us-west-2", request_timeout=60, connect_timeout=20)
    theme, ty = KIND["roads" if what == "untold" else what]
    files = sorted(f.path for f in s3.get_file_info(fs.FileSelector(f"{overture.BUCKET}/release/{overture.latest_release()}/theme={theme}/type={ty}")) if f.size)[i::n]

    def patiently(p):
        for k in range(5):
            try:
                return (tally if what == "untold" else one)(what, s3, p, out)
            except OSError as e:
                err = e
                time.sleep(2 + 3 * k)
        raise err
    with ThreadPoolExecutor(5) as ex:
        for k, _ in enumerate(ex.map(patiently, files)):
            if k % 10 == 0:
                print(f"  {what}: {k} of {len(files)}", flush=True)


def codes(t, column, of):
    """A column of tags as the numbers of an almanac's choices, -1 where it says nothing or something else."""
    d = pc.dictionary_encode(t[column]).combine_chunks()
    d = d.chunk(0) if isinstance(d, pa.ChunkedArray) else d
    lut = np.array([of(v) for v in d.dictionary.to_pylist()] + [-1], int)
    return lut[pc.fill_null(d.indices, len(lut) - 1).to_numpy(zero_copy_only=False)]


def counts(folder: Path):
    """(table, row, column, kind, choice) counts from one file at a time."""
    shape = lambda n: (al.NY, al.NX, len(al.TABLES[n][0]), len(al.TABLES[n][1]))
    N = {n: np.zeros(int(np.prod(shape(n))), np.float32) for n in al.TABLES}

    def add(name, at, kind, choice):
        ok = (choice >= 0) & (kind >= 0)
        K, C = shape(name)[2:]
        i, n = np.unique((at[ok] * K + kind[ok]) * C + choice[ok], return_counts=True)
        N[name][i] += n
    for p in sorted((folder / "buildings").glob("*.parquet")):
        if not p.stat().st_size:
            continue
        t = pq.read_table(p)
        at, fl = cells(t), t["num_floors"].to_numpy(zero_copy_only=False).astype(float)
        box, h = t["box"].to_numpy(), t["height"].to_numpy(zero_copy_only=False).astype(float)
        cls, sub = codes(t, "class", lambda c: 0 if c in al._HOUSE else 3 if c in al._SHED else 2 if c in ("office", "hotel", "retail", "commercial") else 1 if c in ("apartments", "dormitory") else 4), \
            codes(t, "subtype", lambda s: 3 if s in al._SHEDS else 2 if s in al._WORK else 4)
        cls, sub = (np.where(v < 0, 4, v) for v in (cls, sub))  # most buildings say nothing of what they are for
        many = np.where(np.isfinite(fl), fl, np.nan_to_num(h) / 3.2)
        # the order of almanac.kind_of; a bounding box is larger than its building by about two fifths
        kind = np.where(np.isin(cls, (0, 3)), cls, np.where(sub != 4, sub, np.where(cls != 4, cls, np.where((many >= 4) | (box / 1.4 > 420), 1, 0))))
        add("wall", at, kind, codes(t, "facade_material", lambda v: al.OF_WALL.get(v, -1)))
        add("roof_shape", at, kind, codes(t, "roof_shape", lambda v: al.OF_SHAPE.get(v, -1)))
        add("roof", at, kind, codes(t, "roof_material", lambda v: al.OF_ROOF.get(v, -1)))
        add("wall_colour", at, kind, codes(t, "facade_color", al.paint_of))
        add("roof_colour", at, kind, codes(t, "roof_color", al.paint_of))
        add("floors", at, kind, np.where(np.isfinite(fl) & (fl >= 1), np.searchsorted(al.FLOOR_FROM, np.nan_to_num(fl), "right") - 1, -1))
    for p in sorted((folder / "roads").glob("*.parquet")):
        if not p.stat().st_size:
            continue
        t = pq.read_table(p)
        at, kind = cells(t), codes(t, "class", lambda c: al.OF_ROAD.get(c, -1))
        wide = t["width"].to_numpy(zero_copy_only=False).astype(float)
        add("surface", at, kind, codes(t, "surface", lambda v: al.OF_SURFACE.get(v, -1)))
        add("width", at, kind, np.where(np.isfinite(wide) & (wide > .5) & (wide < 60), np.searchsorted(al.WIDTH_FROM, np.nan_to_num(wide), "right") - 1, -1))
    return {n: a.reshape(shape(n)) for n, a in N.items()}


def crowds(folder: Path):
    """How streets lie in each quarter degree: how many there are, the share somebody described, and in how thick company the usual
    one stands: the base two logarithm of the streets in its hundredth of a degree. Bytes, by row and column."""
    n = np.zeros(al.NY * al.NX * len(al.ROADS) * 2, np.int64)
    for p in (folder / "untold").glob("*.npy"):
        i, c = np.load(p)
        n[i] += c
    n = n.reshape(-1, len(al.ROADS), 2)[:, al.ROADS.index("residential")].astype(float)
    many, share = n.sum(1), n[:, 1] / np.maximum(n.sum(1), 1)
    near, seen = np.zeros(al.NY * al.NX), np.zeros(al.NY * al.NX)
    for p in sorted((folder / "roads").glob("*.parquet")):
        if not p.stat().st_size:
            continue
        t = pq.read_table(p, columns=["class", "surface", "lon", "lat"])
        t = t.filter(pc.and_(pc.is_in(t["class"], pa.array(["residential", "unclassified"])), pc.is_valid(t["surface"])))
        q = np.floor(t["lat"].to_numpy() * 100).astype(np.int64) * 40000 + np.floor(t["lon"].to_numpy() * 100).astype(np.int64)
        _, i, c = np.unique(q, return_inverse=True, return_counts=True)
        at = cells(t)
        near += np.bincount(at, np.log2(c[i]), len(near))
        seen += np.bincount(at, minlength=len(near))
    thick = np.where(seen > 0, near / np.maximum(seen, 1) - np.log2(np.maximum(share, 1e-3)), 0)
    return np.stack([np.clip(np.round(np.log2(1 + many) * 12), 0, 255), np.round(share * 250), np.clip(np.round(thick * 20), 0, 255)]).astype(np.uint8)


def main():
    what, scratch = sys.argv[1], Path(sys.argv[2])
    if what != "bake":
        (scratch / what).mkdir(parents=True, exist_ok=True)
        n = min(4, os.cpu_count() or 1)
        ps = [mp.Process(target=work, args=(what, scratch / what, i, n)) for i in range(n)]
        [p.start() for p in ps]
        [p.join() for p in ps]
        sys.exit(any(p.exitcode for p in ps))
    land, names = grid.lands()
    raw = lzma.compress(crowds(scratch).tobytes(), preset=9)
    (al.HERE / "streets.xz").write_bytes(raw)
    print(f"streets: {len(raw) / 1024:.0f} KB")
    for name, N in counts(scratch).items():
        np.save(scratch / f"{name}.npy", N)
        raw = al.pack(name, N, names, land)
        (al.HERE / f"{name}.xz").write_bytes(raw)
        print(f"{name}: {N.sum():,.0f} described, {(N.sum((2, 3)) > 0).sum():,} quarter degrees, {len(raw) / 1024:.0f} KB")


if __name__ == "__main__":
    main()
