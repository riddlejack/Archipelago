"""Where a satellite measured how high houses stand, for the drafts a browser makes.

Overture knows the height of few houses in Africa, South Asia and Latin America. Google's Open Buildings 2.5D Temporal Dataset (CC BY 4.0) has
measured them there from Sentinel-2, in a picture with a height for every spot of ground, cut in some 600,000 squares of 12.5 km. A browser
can read the few it needs straight out of Google's bucket (viewer/src/draft/rise.ts), but their names are drawn by lot. So this
writes down which square lies where: twenty bytes each, a file to 200 km of a UTM zone.

    python -m photocopy.rise --out DIR        # DIR/tall/rise/32631_3.bin and DIR/tall/rise/index.json; some two minutes, 13 MB"""
from __future__ import annotations

import argparse
import base64
import json
import urllib.parse
import urllib.request
from concurrent.futures import ThreadPoolExecutor
from pathlib import Path

import numpy as np

BUCKET = "open-buildings-temporal-data"
DAY = "2023_06_30"  # the last year there is
SIDE, TALL = 12500, 200_000  # metres of a square and of a file
# east and north of its upper left corner, the folder (an S2 cell's token, filled up to eight digits), and the name's sixty-four bits
ROW = np.dtype([("x", "<i4"), ("y", "<i4"), ("cell", "<u4"), ("name", "V8")])

Square = tuple[int, float, float, str]  # EPSG code, x, y, "103bc_2023_06_30/tile_shazo_x29JA.tif"


def _get(url: str) -> dict:
    with urllib.request.urlopen(url, timeout=120) as r:
        return json.load(r)


def gather() -> list[Square]:
    """Every square of the last year, out of the lists that lie beside them."""
    names, page = [], ""
    while True:
        d = _get(f"https://storage.googleapis.com/storage/v1/b/{BUCKET}/o?prefix=v1/manifests/&fields=items/name,nextPageToken" + (f"&pageToken={urllib.parse.quote(page)}" if page else ""))
        names += [i["name"] for i in d["items"] if i["name"].endswith(f"{DAY}.json")]
        page = d.get("nextPageToken", "")
        if not page:
            break

    def one(name: str) -> list[Square]:
        d, epsg = _get(f"https://storage.googleapis.com/{BUCKET}/{name}"), int(name.split("EPSG_")[1][:5])
        pre = d["uriPrefix"].split("geotiffs/")[1]
        return [(epsg, s["affineTransform"]["translateX"], s["affineTransform"]["translateY"], pre + s["uris"][0]) for t in d["tilesets"] for s in t["sources"]]
    with ThreadPoolExecutor(8) as pool:
        return [s for l in pool.map(one, names) for s in l]


def pack(squares: list[Square], out: Path) -> dict[str, int]:
    """A file to a zone and 200 km of it, from south to north. A square that lies across a border is in both."""
    lots: dict[str, list[tuple]] = {}
    for epsg, x, y, path in squares:
        folder, file = path.split("/")
        token, day = folder.split("_", 1)
        code = file.removeprefix("tile_").removesuffix(".tif")
        bits = base64.urlsafe_b64decode(code + "=")
        if day != DAY or file != f"tile_{code}.tif" or base64.urlsafe_b64encode(bits).decode() != code + "=" or len(bits) != 8 or token.endswith("0"):
            raise ValueError(f"a name this does not know: {path}")
        row = (round(x), round(y), int(token.ljust(8, "0"), 16), bits)
        for k in {int((y - SIDE) // TALL), int((y - 1) // TALL)}:
            lots.setdefault(f"{epsg}_{k}", []).append(row)
    (out / "tall" / "rise").mkdir(parents=True, exist_ok=True)
    index = {}
    for k, held in sorted(lots.items()):
        (out / "tall" / "rise" / f"{k}.bin").write_bytes(np.array(sorted(held), ROW).tobytes())
        index[k] = len(held)
    (out / "tall" / "rise" / "index.json").write_text(json.dumps(index, separators=(",", ":")))
    return index


def main() -> None:
    p = argparse.ArgumentParser(description="Which square of Google's measured building heights lies where.")
    p.add_argument("--out", type=Path, required=True)
    a = p.parse_args()
    index = pack(gather(), a.out)
    n = sum(index.values())
    print(f"{n:,} squares in {len(index):,} files, {n * ROW.itemsize / 1e6:.1f} MB")


if __name__ == "__main__":
    main()
