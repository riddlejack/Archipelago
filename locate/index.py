"""An index of located photos of one area: a folder of plain arrays, read straight from the disk.

  photos.json   one row a photo: id, page, author, license, lat, lon (and whatever else is known of it)
  prints.npy    its fingerprint, shrunk to 512 numbers; basis.npz how to shrink one
  xy.npy, d.npy its points (a 32nd of a pixel) and what they look like, in bytes; count.npy, size.npy
  space.npz     where some of the photos were really taken (space.py), if that was worked out
"""

from __future__ import annotations

import json
from pathlib import Path

import numpy as np

SMALL = 512
EARTH = 111195.0
MOST = 512  # points of each photo when two are compared
ROOM = 60.0  # metres within which finds are one spot
LUCK = 12  # points that agree by chance


def metres(a: np.ndarray, b: np.ndarray) -> np.ndarray:
    """Between places given as (..., 2) degrees; good to a thousandth within a region."""
    k = np.cos(np.radians((a[..., 0] + b[..., 0]) / 2))
    return np.hypot(a[..., 0] - b[..., 0], (a[..., 1] - b[..., 1]) * k) * EARTH


def basis(prints: np.ndarray, n: int = SMALL, most: int = 6000) -> tuple[np.ndarray, np.ndarray]:
    some = prints[np.random.default_rng(0).permutation(len(prints))[:most]].astype("f4")
    mean = some.mean(0)
    _, _, v = np.linalg.svd(some - mean, full_matrices=False)
    return mean, v[:n]


def shrink(prints: np.ndarray, mean: np.ndarray, v: np.ndarray) -> np.ndarray:
    x = (prints.astype("f4") - mean) @ v.T
    return x / np.linalg.norm(x, axis=1, keepdims=True)


def spots(place: np.ndarray, points: np.ndarray, alike: np.ndarray) -> list[dict]:
    """Finds side by side made into spots, the best first."""
    w = np.clip(points - LUCK, 0, None).astype(float)
    if not w.any():
        w = np.clip(alike, 0, None) + 1e-6
    left, out = w.copy(), []
    apart = metres(place[:, None], place[None])
    while left.max() > 0:
        k = int(((apart < ROOM) * left).sum(1).argmax())
        s = (apart[k] < ROOM) & (left > 0)
        if not s.any():
            break
        at = (place[s] * left[s, None]).sum(0) / left[s].sum()
        out.append(dict(at=at, weight=float(left[s].sum()), members=np.flatnonzero(s), spread=float(np.sqrt((metres(place[s], at) ** 2 * left[s]).sum() / left[s].sum()))))
        left[s] = 0
    return out


def pack(p: dict) -> tuple[np.ndarray, np.ndarray]:
    return np.clip(np.round(p["xy"] * 32), 0, 65535).astype("u2"), np.clip(np.round(p["d"] * 255), -127, 127).astype("i1")


class Index:
    def __init__(self, folder: str | Path):
        self.folder = f = Path(folder)
        self.photos = json.loads((f / "photos.json").read_text())
        self.place = np.array([[p["lat"], p["lon"]] for p in self.photos])
        self.prints = np.load(f / "prints.npy").astype("f4")
        b = np.load(f / "basis.npz")
        self.mean, self.v = b["mean"], b["v"]
        self.xy, self.d = np.load(f / "xy.npy", mmap_mode="r"), np.load(f / "d.npy", mmap_mode="r")
        self.count, self.size = np.load(f / "count.npy"), np.load(f / "size.npy")

    @property
    def most(self) -> int:
        """How many points of each photo are kept."""
        return self.xy.shape[1]

    def __len__(self) -> int:
        return len(self.photos)

    def points(self, i: int, most: int) -> dict:
        n = min(int(self.count[i]), most)
        d = self.d[i, :n].astype("f4")
        return dict(xy=self.xy[i, :n].astype("f4") / 32, d=d / np.maximum(np.linalg.norm(d, axis=1, keepdims=True), 1e-6), size=self.size[i].astype("f4"))

    def like(self, print_: np.ndarray, near: list[tuple[float, float, float]] | None = None, but: np.ndarray | None = None) -> np.ndarray:
        """How alike every photo is, -9 for those outside all the circles (lat, lon, metres) and those in `but`."""
        s = self.prints @ shrink(print_[None], self.mean, self.v)[0]
        if near:
            s = np.where(np.any([metres(self.place, np.array(c[:2])) < c[2] for c in near], 0), s, -9)
        return s if but is None else np.where(but, -9, s)


def save(folder: str | Path, photos: list[dict], prints: np.ndarray, points: list[dict], most: int, onto: str | Path | None = None) -> int:
    """Write an index, or the photos of `onto` and these together. A photo already there is replaced. Gives how many it holds."""
    f, n = Path(folder), len(photos)
    old, solved = Index(onto) if onto else None, None
    mean, v = (old.mean, old.v) if old else basis(prints)
    new = dict(prints=shrink(prints, mean, v).astype("f2"), xy=np.zeros((n, most, 2), "u2"), d=np.zeros((n, most, 128), "i1"), count=np.zeros(n, "u2"), size=np.zeros((n, 2), "u2"))
    for i, p in enumerate(points):
        a, b = pack(p)
        c = new["count"][i] = min(len(a), most)
        new["xy"][i, :c], new["d"][i, :c], new["size"][i] = a[:c], b[:c], p["size"]
    if old:
        if old.xy.shape[1] != most:
            raise ValueError(f"{onto} keeps {old.xy.shape[1]} points a photo, not {most}")
        ids = {p["id"] for p in photos}
        keep = np.array([p["id"] not in ids for p in old.photos], bool)
        photos = [p for p, k in zip(old.photos, keep) if k] + photos
        new = {k: np.concatenate([np.asarray(getattr(old, k))[keep].astype(a.dtype), a]) for k, a in new.items()}
        if (Path(onto) / "space.npz").exists():  # the new photos wait for the next `python -m locate.solve`
            z = dict(np.load(Path(onto) / "space.npz"))
            solved = z | {k: np.concatenate([z[k][keep], np.full((n, *z[k].shape[1:]), none, z[k].dtype)]) for k, none in (("of", -1), ("at", np.nan), ("model", -1), ("look", np.nan)) if k in z}
    f.mkdir(parents=True, exist_ok=True)
    np.savez(f / "basis.npz", mean=mean.astype("f4"), v=v.astype("f4"))
    for k, a in new.items():
        np.save(f / f"{k}.npy", a)
    if solved:
        np.savez_compressed(f / "space.npz", **solved)
    else:  # what was worked out for other photos in this folder no longer fits
        (f / "space.npz").unlink(missing_ok=True)
    (f / "photos.json").write_text(json.dumps(photos, ensure_ascii=False))
    return len(photos)
