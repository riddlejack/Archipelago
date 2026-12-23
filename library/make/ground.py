#!/usr/bin/env python3
"""Bake the living ground for photocopy/library/ground/: soil, turf, moss and what falls from trees, from Poly Haven's scans (CC0).

    python library/make/ground.py CACHE [id ...]

Each square is cut to a size at which one texel is about a millimetre, made to tile again, and freed of its own colour: what is
kept is its share of the usual one. Two pictures an entry: `<id>.webp` the colour (the root of the share, halved, so that half grey
is as usual) and `<id>.r.webp`, one grey picture of three squares stacked: tilt across, tilt down, height.
"""
import json
import sys
import urllib.request
from pathlib import Path

import numpy as np
from PIL import Image
from scipy import ndimage

N = 1024
OUT = Path(__file__).resolve().parents[2] / "photocopy/library/ground"
# id: the scan, metres kept, where the cut starts (share of what is left over), metres from its lowest to its highest, rough, what it is, words it answers to
KINDS = {
    "leaf-litter": ("dry_decay_leaves", 1.40, .3, .022, .74, "fallen leaves lying flat, closed", "broadleaf autumn winter"),
    "leaf-mould": ("forest_leaves_04", 1.50, 0, .040, .86, "leaves, twigs and bark gone soft", "broadleaf mixed"),
    "pale-leaves": ("leaves_forest_ground", 1.26, 0, .030, .76, "leaves of poplar, birch and maple over dark mould", "poplar birch maple autumn"),
    "winter-leaves": ("winter_leaves", 1.40, .4, .026, .84, "small crumpled leaves a winter old", "broadleaf winter oak"),
    "laurel-litter": ("forest_leaves_03", 1.30, .2, .030, .66, "leathery leaves of evergreens", "evergreen laurel tropical mediterranean"),
    "needles": ("forrest_ground_03", 1.30, .5, .018, .90, "a mat of pine needles", "pine conifer"),
    "moss-and-leaves": ("forest_leaves_02", 1.60, .55, .045, .92, "cushions of moss with leaves and twigs between", "moss wet boreal beech spruce"),
    "dark-mould": ("mud_forest", 1.50, .1, .022, .88, "black mould with few leaves and seedlings", "tropical rainforest wet"),
    "loam": ("brown_mud_dry", 1.30, 0, .030, .95, "crumbled loam", "soil temperate"),
    "dry-earth": ("dry_ground_rocks", 1.60, .3, .030, .95, "baked earth, finely cracked, with chips of stone", "soil dry steppe desert mediterranean"),
    "cracked-clay": ("mud_cracked_dry_03", 1.50, 0, .024, .92, "a dried pan, split into plates", "clay pan desert"),
    "red-earth": ("red_dirt_mud_01", 1.50, 0, .018, .94, "red earth and grit", "laterite tropical savanna australia"),
    "dark-grit": ("brown_mud_rocks_01", 1.30, 0, .034, .92, "dark grit with moss in it", "volcanic alpine tundra"),
    "tilth": ("farm_soil", 1.50, .4, .034, .95, "worked soil", "field plough"),
    "turf": ("forrest_ground_01", 1.40, .3, .030, .92, "short grass with twigs and dead leaves in it", "grass pasture lawn"),
    "thin-turf": ("sparse_grass", 1.40, .4, .026, .92, "young grass with the soil between", "grass thin"),
    "straw": ("withered_grass", 1.40, .5, .030, .93, "last year's grass lying dead", "grass dry steppe savanna"),
}


def fetch(url: str) -> bytes:
    return urllib.request.urlopen(urllib.request.Request(url, headers={"User-Agent": "curl/8"}), timeout=120).read()


def scan(cache: Path, name: str, metres: float) -> tuple[dict[str, np.ndarray], float]:
    """The scan's pictures at the size that comes nearest to a texel a millimetre, and how many metres they cover."""
    d = cache / name
    d.mkdir(parents=True, exist_ok=True)
    for f, u in (("info.json", f"https://api.polyhaven.com/info/{name}"), ("files.json", f"https://api.polyhaven.com/files/{name}")):
        if not (d / f).exists():
            (d / f).write_bytes(fetch(u))
    info, files = json.loads((d / "info.json").read_text()), json.loads((d / "files.json").read_text())
    side = info["dimensions"][0] / 1000
    res = "4k" if side / metres > 1.25 else "2k"
    out = {}
    for ours, theirs in (("colour", "Diffuse"), ("tilt", "nor_gl"), ("height", "Displacement"), ("open", "AO")):
        e = files[theirs][res]
        e = e.get("jpg") or e["png"]
        f = d / f"{ours}_{res}{Path(e['url']).suffix}"
        if not f.exists():
            f.write_bytes(fetch(e["url"]))
        a = np.asarray(Image.open(f))
        if a.dtype != np.uint8:
            a = a / 65535.0
        else:
            a = a / 255.0
        a = a.astype(np.float32)
        out[ours] = a[..., :3] if ours in ("colour", "tilt") else a if a.ndim == 2 else a[..., 0]
    out["colour"] = np.where(out["colour"] <= .04045, out["colour"] / 12.92, ((out["colour"] + .055) / 1.055) ** 2.4)
    return out, side


def closed(p: dict[str, np.ndarray], start: float, size: int) -> dict[str, np.ndarray]:
    """A square cut out of a larger one, its far edges led over into what lies before its near ones, the higher of the two on top."""
    n = p["height"].shape[0]
    if size >= n:
        return p
    lap = min(size // 5, n - size)
    at = int((n - size - lap) * start) + lap
    for axis in (0, 1):
        ramp = np.linspace(0, 1, lap, dtype=np.float32)
        ramp = ramp[:, None] if axis == 0 else ramp[None]
        cut = lambda a, i, j: a[i:j] if axis == 0 else a[:, i:j]
        body = {k: cut(a, at, at + size).copy() for k, a in p.items()}
        before = {k: cut(a, at - lap, at) for k, a in p.items()}
        h0, h1 = cut(body["height"], size - lap, size), before["height"]
        w = np.clip((ramp - .5) * 2.2 + (h1 - h0) / max(p["height"].std(), 1e-4) * .22 + .5, 0, 1) * np.clip(ramp * 12, 0, 1)
        w = np.maximum(w, np.clip(ramp * 12 - 11, 0, 1))
        for k in body:
            ww = w[..., None] if body[k].ndim == 3 else w
            cut(body[k], size - lap, size)[...] = cut(body[k], size - lap, size) * (1 - ww) + before[k] * ww
        p = body
    return p


def even(a: np.ndarray, sigma: float, share: float) -> np.ndarray:
    """Divided by its own broad changes, so that no tile shows from afar."""
    low = ndimage.gaussian_filter(a, (sigma, sigma, 0) if a.ndim == 3 else sigma, mode="wrap")
    return a / np.maximum(low, 1e-3) ** share * a.mean((0, 1)) ** share if a.ndim == 3 else a - (low - a.mean()) * share


def bake(cache: Path, ident: str) -> dict:
    name, metres, start, depth, rough, what, words = KINDS[ident]
    p, side = scan(cache, name, metres)
    n = p["height"].shape[0]
    metres = min(metres, side)
    p = closed(p, start, round(n * metres / side))
    to = lambda a: np.stack([np.asarray(Image.fromarray(a[..., k]).resize((N, N), Image.LANCZOS)) for k in range(a.shape[-1])], -1) if a.ndim == 3 else np.asarray(Image.fromarray(a).resize((N, N), Image.LANCZOS))
    p = {k: to(v) for k, v in p.items()}
    usual = p["colour"].mean((0, 1))
    c = even(p["colour"], N / 7, .8) * (.45 + .55 * np.clip(p["open"], 0, 1)[..., None])
    c /= c.mean((0, 1))
    h = even(p["height"], N / 7, .7)
    lo, hi = np.percentile(h, (.3, 99.7))
    h = np.clip((h - lo) / (hi - lo), 0, 1)
    tx, ty = p["tilt"][..., 0] * 2 - 1, 1 - p["tilt"][..., 1] * 2  # OpenGL's green leans up the picture, ours down it
    OUT.mkdir(parents=True, exist_ok=True)
    Image.fromarray((np.sqrt(np.clip(c, 0, 4)) / 2 * 255 + .5).astype(np.uint8)).save(OUT / f"{ident}.webp", quality=80, method=6)
    r = np.vstack([tx * .5 + .5, ty * .5 + .5, h])
    Image.fromarray((np.clip(r, 0, 1) * 255 + .5).astype(np.uint8)).save(OUT / f"{ident}.r.webp", quality=58, method=6)
    g = np.gradient(h)
    print(ident, f"{metres:.2f} m", "usual", usual.round(3), "lean agrees", round(float(np.corrcoef(-g[1].ravel(), tx.ravel())[0, 1]), 2), round(float(np.corrcoef(-g[0].ravel(), ty.ravel())[0, 1]), 2),
          [(OUT / f"{ident}{e}").stat().st_size // 1024 for e in (".webp", ".r.webp")])
    return dict(id=ident, name=what, **{"for": words.split()}, metres=round(metres, 3), colour=[round(float(v), 4) for v in usual], depth=depth, rough=rough,
                files=dict(colour=f"{ident}.webp", relief=f"{ident}.r.webp"), source=f"https://polyhaven.com/a/{name}", licence="CC0-1.0",
                authors=list(json.loads((cache / name / "info.json").read_text())["authors"]))


if __name__ == "__main__":
    cache, want = Path(sys.argv[1]), sys.argv[2:] or list(KINDS)
    index = OUT / "ground.json"
    old = {e["id"]: e for e in json.loads(index.read_text())["entries"]} if index.exists() else {}
    for k in want:
        old[k] = bake(cache, k)
    index.write_text(json.dumps(dict(photocopy_library=1, kind="ground", licence="CC0-1.0", entries=[old[k] for k in KINDS if k in old]), indent=1) + "\n")
