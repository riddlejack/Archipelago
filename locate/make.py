"""Make an index, or add a source to one:

    python -m locate.make LIST.json FOLDER INDEX [--onto OLD]

LIST.json holds the photos (id, page, author, license, lat, lon), FOLDER their pictures as ID.jpg. With --onto the new index
holds OLD's photos as well; give the same folder twice to add in place."""

from __future__ import annotations

import argparse
import json
from pathlib import Path

import numpy as np

from .find import MOST
from .index import save
from .nets import Nets, picture

NEEDS = ("id", "page", "author", "license", "lat", "lon")


def make(photos: list[dict], folder: Path, out: Path, onto: Path | None = None, batch: int = 16) -> int:
    for p in photos:
        if missing := [k for k in NEEDS if p.get(k) in (None, "")]:
            raise ValueError(f"photo {p.get('id')} has no {', '.join(missing)}: whose it is has to be shown beside every find")
    here = [p for p in photos if (folder / f"{p['id']}.jpg").exists()]
    if not here:
        raise ValueError(f"none of the {len(photos)} photos is in {folder}")
    nets, prints, points = Nets(), [], []
    for i in range(0, len(here), batch):
        ims = [picture(folder / f"{p['id']}.jpg") for p in here[i:i + batch]]
        prints.append(nets.fingerprint(ims))
        points += [nets.points(im) for im in ims]
        print(f"{len(points)} of {len(here)}", end="\r", flush=True)
    return save(out, here, np.concatenate(prints), points, MOST, onto)


if __name__ == "__main__":
    a = argparse.ArgumentParser(prog="python -m locate.make", description="Make an index of located photos, or add a source to one")
    a.add_argument("list", type=Path)
    a.add_argument("folder", type=Path)
    a.add_argument("index", type=Path)
    a.add_argument("--onto", type=Path)
    o = a.parse_args()
    print(make(json.loads(o.list.read_text()), o.folder, o.index, o.onto), "photos in the index")
