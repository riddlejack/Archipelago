"""Every tall building on Earth, for the skylines behind the drafts a browser makes.

A draft has the map in full for two kilometres. From a street in Queens or Oakland one sees much farther, and what one sees there is towers.
Fetching the map that far would cost a visitor a hundred megabytes, so the towers are picked out once, here: Overture's buildings are read
where their own tables say that one of 45 metres or 14 floors stands, and written nine bytes each, a file to a square degree.

    python -m photocopy.tall --out DIR        # DIR/tall/N40W074.bin and DIR/tall/index.json; some ten minutes

Needs pyarrow (pip install pyarrow), which nothing else here does."""
from __future__ import annotations

import argparse
import json
import os
import time
from concurrent.futures import ThreadPoolExecutor
from pathlib import Path

import numpy as np

HIGH, FLOORS, FLOOR = 45, 14, 3.3
BUCKET = "overturemaps-us-west-2"
COLUMNS = ["height", "num_floors", "bbox.xmin", "bbox.xmax", "bbox.ymin", "bbox.ymax", "subtype", "class", "is_underground"]
USES = {"residential": 1, "commercial": 2, "industrial": 3, "civic": 4, "education": 4, "medical": 4, "entertainment": 2}
# what is told as high and is no house: chimneys, masts, stacks of a mill, or a slip of the pen
NOT = {"tower", "silo", "storage_tank", "transformer_tower", "bridge_structure", "roof", "cooling_tower"}
# lon and lat in the cell as 65536ths of a degree, breadth, depth, height in decimetres, use
ROW = np.dtype([("x", "<u2"), ("y", "<u2"), ("wide", "u1"), ("deep", "u1"), ("high", "<u2"), ("use", "u1")])


def cell(lat: int, lon: int) -> str:
    return f"{'NS'[lat < 0]}{abs(lat):02d}{'EW'[lon < 0]}{abs(lon):03d}"


def gather(keep: Path) -> list[Path]:
    """The tall ones out of each of Overture's files, one file each in `keep`; what is there already is not fetched again."""
    import pyarrow as pa
    import pyarrow.compute as pc
    import pyarrow.fs as fs
    import pyarrow.parquet as pq
    keep.mkdir(parents=True, exist_ok=True)
    s3 = fs.S3FileSystem(anonymous=True, region="us-west-2", request_timeout=60, connect_timeout=20, **({"proxy_options": os.environ["HTTPS_PROXY"]} if os.environ.get("HTTPS_PROXY") else {}))
    newest = sorted(i.base_name for i in s3.get_file_info(fs.FileSelector(f"{BUCKET}/release")))[-1]
    files = sorted(i.path for i in s3.get_file_info(fs.FileSelector(f"{BUCKET}/release/{newest}/theme=buildings/type=building")))

    def one(k: int) -> Path:
        out = keep / f"{k:03d}.parquet"
        for go in range(4):
            if out.exists():
                break
            try:
                f = pq.ParquetFile(s3.open_input_file(files[k]), pre_buffer=True)
                m, got = f.metadata, []
                names = [m.row_group(0).column(c).path_in_schema for c in range(m.num_columns)]
                a, b = names.index("height"), names.index("num_floors")
                most = lambda r, c: s.max if (s := r.column(c).statistics) and s.has_min_max else 0
                want = [g for g in range(m.num_row_groups) if most(m.row_group(g), a) >= HIGH or most(m.row_group(g), b) >= FLOORS]
                for i in range(0, len(want), 8):
                    t = f.read_row_groups(want[i:i + 8], columns=COLUMNS, use_threads=False)
                    got.append(t.filter(pc.or_kleene(pc.greater_equal(t["height"], HIGH), pc.greater_equal(t["num_floors"], FLOORS))))
                part = out.with_suffix(".part")
                pq.write_table(pa.concat_tables(got) if got else pa.table({}), part)
                part.replace(out)
            except Exception as e:  # the line drops now and then
                if go == 3:
                    raise
                print(f"{files[k].rsplit('/', 1)[-1]}: {e!r:.120}, once more")
                time.sleep(3 * 3**go)
        return out
    with ThreadPoolExecutor(12) as pool:
        return list(pool.map(one, range(len(files))))


def pack(parts: list[Path], out: Path) -> dict[str, int]:
    """A file to a square degree, the tallest first."""
    import pyarrow.parquet as pq
    lots: dict[tuple[int, int], list[np.ndarray]] = {}
    for p in parts:
        t = pq.read_table(p)
        if not t.num_rows:
            continue
        box = t["bbox"].combine_chunks()
        x0, x1, y0, y1 = (np.asarray(box.field(k), float) for k in ("xmin", "xmax", "ymin", "ymax"))
        num = lambda k: np.nan_to_num(t[k].combine_chunks().cast("float64").to_numpy(zero_copy_only=False))
        told, floors = num("height"), num("num_floors")
        high = np.where(told > 0, told, floors * FLOOR)
        use = np.array([USES.get(s, 0) for s in t["subtype"].to_pylist()], np.uint8)
        lon, lat = (x0 + x1) / 2, (y0 + y1) / 2
        wide, deep = (x1 - x0) * 111320 * np.cos(np.radians(lat)), (y1 - y0) * 111132
        # nothing is far higher than its floors, stands higher than it can on its foot, or is a block of the city as one box
        ok = (high >= HIGH) & (high < 850) & ~((floors > 0) & (told > floors * 9 + 30)) & (high < 26 * np.minimum(wide, deep)) & (np.maximum(wide, deep) < 260) & (np.minimum(wide, deep) > 5)
        ok &= ~np.array([c in NOT for c in t["class"].to_pylist()]) & ~np.array([bool(v) for v in t["is_underground"].to_pylist()])
        a, b = np.floor(lat).astype(int), np.floor(lon).astype(int)
        rows = np.zeros(len(lat), ROW)
        rows["x"], rows["y"] = ((lon - b) * 65536).clip(0, 65535), ((lat - a) * 65536).clip(0, 65535)
        rows["wide"], rows["deep"], rows["high"], rows["use"] = wide.round().clip(1, 255), deep.round().clip(1, 255), (high * 10).round(), use
        for k in {(int(p), int(q)) for p, q in zip(a[ok], b[ok])}:
            lots.setdefault(k, []).append(rows[ok & (a == k[0]) & (b == k[1])])
    (out / "tall").mkdir(parents=True, exist_ok=True)
    index = {}
    for (a, b), held in sorted(lots.items()):
        rows = np.concatenate(held)
        rows = rows[np.argsort(-rows["high"].astype(int), kind="stable")]
        (out / "tall" / f"{cell(a, b)}.bin").write_bytes(rows.tobytes())
        index[cell(a, b)] = len(rows)
    (out / "tall" / "index.json").write_text(json.dumps(index, separators=(",", ":")))
    return index


def main() -> None:
    p = argparse.ArgumentParser(description="Every tall building on Earth, a file to a square degree.")
    p.add_argument("--out", type=Path, required=True)
    p.add_argument("--keep", type=Path, help="where what was fetched is kept; OUT/tall-parts if not said")
    a = p.parse_args()
    index = pack(gather(a.keep or a.out / "tall-parts"), a.out)
    n = sum(index.values())
    print(f"{n:,} tall buildings in {len(index):,} square degrees, {n * ROW.itemsize / 1e6:.1f} MB; the fullest: " + ", ".join(f"{k} {v:,}" for k, v in sorted(index.items(), key=lambda q: -q[1])[:6]))


if __name__ == "__main__":
    main()
