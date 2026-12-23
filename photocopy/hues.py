"""What colours people's walls have, place by place, as those who drew the map wrote them down.

A draft paints its houses out of its region's kit, which tells three or four colours to a kind of house. But some millions of buildings on
Overture's map carry the colour somebody saw on their walls. They are read once, here, and boiled down: for every
square of two degrees that has enough of them, and for every country, a pot of a dozen colours with how common each is.

    python -m photocopy.hues --keep DIR       # writes photocopy/hues.json, which `kits index` puts in kits/index.json; half an hour

Most of them are one of a few words ("grey", "beige", "red"), which Overture turns into the colour of that name on a screen. No wall is
that red: `MEANT` says what a mapper who picks the word has before them.

Needs pyarrow (pip install pyarrow), which nothing else here does but tall.py."""
from __future__ import annotations

import argparse
import json
import os
import time
from collections import Counter, defaultdict
from concurrent.futures import ThreadPoolExecutor
from pathlib import Path

import numpy as np

BUCKET, STEP, LEAST, POT = "overturemaps-us-west-2", 2, 250, 14
FILE = Path(__file__).with_name("hues.json")
# the word's colour on a screen: the wall's
MEANT = {
    "#FFFFFF": "#e8e5dd", "#778899": "#a5a49e", "#808080": "#a5a49e", "#708090": "#8d9094", "#C0C0C0": "#bcbbb6",
    "#8B4513": "#8f6a50", "#A0522D": "#96654b", "#FF0000": "#a3513f", "#B03060": "#8a4a44", "#FFFF00": "#e4cf90",
    "#008000": "#92a488", "#808000": "#a3a07a", "#0000FF": "#8ea5ba", "#008080": "#83a4a0", "#00FFFF": "#a9c6c8",
    "#FFA500": "#d9a26c", "#000000": "#3d3d3e", "#FFC0CB": "#dcb6ac", "#E9967A": "#d2a088", "#F5DEB3": "#e2d3b0",
}
TOLD = ["facade_color", "roof_color", "facade_material", "roof_material"]  # (the roofs' are kept too, though nothing asks for them yet)


def gather(keep: Path) -> list[Path]:
    """The buildings that have a colour, out of each of Overture's files; what is there already is not fetched again."""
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
                at = [names.index(n) for n in TOLD[:2]]
                some = lambda r, c: s.null_count is None or s.null_count < r.num_rows if (s := r.column(c).statistics) else True
                for g in range(m.num_row_groups):
                    if not any(some(m.row_group(g), c) for c in at):
                        continue
                    t = f.read_row_group(g, columns=TOLD + ["bbox.xmin", "bbox.ymin", "height"], use_threads=False)
                    t = t.filter(pc.or_(pc.is_valid(t["facade_color"]), pc.is_valid(t["roof_color"])))
                    if t.num_rows:
                        got.append(t)
                part = out.with_suffix(".part")
                pq.write_table(pa.concat_tables(got) if got else pa.table({}), part)
                part.replace(out)
            except Exception as e:  # the line drops now and then
                if go == 3:
                    raise
                print(f"{files[k].rsplit('/', 1)[-1]}: {e!r:.120}, once more", flush=True)
                time.sleep(3 * 3**go)
        return out
    with ThreadPoolExecutor(12) as pool:
        return list(pool.map(one, range(len(files))))


def _linear(h: str) -> np.ndarray:
    v = np.array([int(h[i:i + 2], 16) for i in (1, 3, 5)]) / 255
    return np.where(v <= .04045, v / 12.92, ((v + .055) / 1.055) ** 2.4)


def _tame(h: str) -> np.ndarray | None:
    """As a wall has it: a square root of what it sends back, the way the eye takes steps alike."""
    if h.upper() in MEANT:
        return np.sqrt(_linear(MEANT[h.upper()]))
    if len(h) != 7 or h[0] != "#":
        return None
    v = np.sqrt(_linear(h))
    mean = v.mean()
    wide = np.abs(v - mean).max()
    v = mean + (v - mean) * min(1, min(.2, .05 + .5 * wide) / max(wide, 1e-6))  # paint is never as strong as a screen's
    return np.clip(v, .2, .93)


def _pot(C: np.ndarray, w: np.ndarray) -> list:
    """A dozen colours that between them stand for all, the commonest first."""
    seeds = [int(np.argmax(w))]
    while len(seeds) < min(POT, len(C)):  # the next is always what the ones so far do worst
        d = np.min([((C - C[i]) ** 2).sum(1) for i in seeds], 0) * w**.5
        if d.max() < 1e-7:
            break
        seeds.append(int(d.argmax()))
    M = C[seeds]
    for _ in range(12):
        near = ((C[:, None] - M[None]) ** 2).sum(2).argmin(1)
        M = np.array([np.average(C[near == i], axis=0, weights=w[near == i]) if (near == i).any() else M[i] for i in range(len(M))])
    share = np.array([w[near == i].sum() for i in range(len(M))]) / w.sum()
    return [["#" + "".join(f"{round(255 * v):02x}" for v in M[i]), round(float(share[i]), 3)] for i in np.argsort(-share) if share[i] > .004]


def pack(parts: list[Path]) -> dict:
    """{"DE": [how many, [[colour, share], ...]], "52,12": ...}: colours as square roots, a square by its south-west corner."""
    import pyarrow.parquet as pq

    from . import folk
    seen: Counter = Counter()
    for p in parts:
        t = pq.read_table(p)
        if t.num_rows:
            box = t["bbox"].combine_chunks()
            lon, lat = (np.floor(np.asarray(box.field(k), float) * 4).astype(int).tolist() for k in ("xmin", "ymin"))
            seen.update((c, a, b) for c, a, b in zip(t["facade_color"].to_pylist(), lat, lon) if c)
    held: dict[str, list] = defaultdict(list)
    of: dict[tuple, str] = {}
    for (c, a, b), n in seen.items():
        v = _tame(c)
        if v is None:
            continue
        if (a, b) not in of:
            of[a, b] = folk.country((a + .5) / 4, (b + .5) / 4) or ""
        q = (v, n**.6, n)  # one hand that paints a whole estate in an afternoon speaks for less than all its houses
        for k in {f"{a // (4 * STEP) * STEP},{b // (4 * STEP) * STEP}", of[a, b]} - {""}:
            held[k].append(q)
    return {k: [n, _pot(np.array([q[0] for q in v]), np.array([q[1] for q in v]))] for k, v in sorted(held.items()) if (n := sum(q[2] for q in v)) >= LEAST}


def main() -> None:
    p = argparse.ArgumentParser(description="The colours of walls, place by place.")
    p.add_argument("--keep", type=Path, required=True, help="where what is fetched is kept")
    got = pack(gather(p.parse_args().keep))
    FILE.write_text(json.dumps(got, separators=(",", ":")))
    print(f"{sum(',' not in k for k in got)} countries, {sum(',' in k for k in got)} squares, {FILE.stat().st_size / 1e3:.0f} kB")


if __name__ == "__main__":
    main()
