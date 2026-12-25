"""Many worlds on one map: an index of a folder of them, and an album of photos sorted into as few worlds as will hold them."""

from __future__ import annotations

import json
import math
from pathlib import Path

from . import geo

SEE = (".jpg", ".jpeg", ".heic", ".heif", ".png", ".webp", ".tif", ".tiff")


def index(folder: Path, base: str = "worlds/", title: str | None = None) -> dict:
    """What the globe needs to know of every world in a folder."""
    worlds = []
    for f in sorted(Path(folder).glob("*/world.json")):
        d = json.loads(f.read_text())
        a, frame, path = d["anchor"], geo.Frame(d["anchor"]["lat"], d["anchor"]["lon"]), f"{base}{f.parent.name}/"
        place = [d["place"].get("village") or d["place"].get("locality") or d["place"].get("park") or d["place"].get("county"), d["place"].get("region"), d["place"].get("country")]
        photos = []
        for p in d["photos"]:
            la, lo = (float(v) for v in frame.latlon(p["pose"]["position"][0], p["pose"]["position"][2]))
            photos.append({k: v for k, v in dict(id=p["id"], thumb=p.get("thumb") or p["file"], title=p.get("title"), when=p.get("when"), lat=round(la, 7), lon=round(lo, 7)).items() if v is not None})
        worlds.append(dict(id=f.parent.name, path=path, title=d.get("title") or f.parent.name, place=", ".join(dict.fromkeys(v for v in place if v)), lat=a["lat"], lon=a["lon"], photos=photos,
                           ground=[dict(file=r["colour"], half=r["half"], cx=r["cx"], cz=r["cz"]) for r in reversed(d["rings"])]))
    return dict(atlas=1, title=title, worlds=worlds)


def photos_in(paths: list[Path]) -> list[Path]:
    out = []
    for p in paths:
        out += sorted(q for q in Path(p).rglob("*") if q.suffix.lower() in SEE and not q.name.startswith(".")) if Path(p).is_dir() else [Path(p)]
    return out


def sort(shots: list, reach: float = 330.0) -> list[list]:
    """Shots (anything with .lat and .lon) gathered so that each lies within `reach` metres of its group's middle: the near ring, where the
    ground is known to a metre, is 512 m to a side of centre."""
    def apart(a, b):
        k = 111195.0
        return math.hypot((a[0] - b[0]) * k, (a[1] - b[1]) * k * math.cos(math.radians(a[0])))

    groups: list[list] = []
    mid = lambda g: (sum(s.lat for s in g) / len(g), sum(s.lon for s in g) / len(g))
    for s in shots:
        best = None
        for g in groups:
            m = mid(g + [s])
            far = max(apart((q.lat, q.lon), m) for q in g + [s])
            if far <= reach and (best is None or far < best[0]):
                best = (far, g)
        if best:
            best[1].append(s)
        else:
            groups.append([s])
    return groups
