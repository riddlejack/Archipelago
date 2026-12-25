#!/usr/bin/env python3
"""Bake the living ground for photocopy/library/ground/: soil, turf, moss and what falls from trees, from Poly Haven's scans, and a lawn from ambientCG's (both CC0).

    python library/make/ground.py CACHE [id ...]

Each square is cut to a size at which one texel is about a millimetre, made to tile again, and freed of its own colour: what is
kept is its share of the usual one. The pictures and their index are as stone.py's (docs/photocopy/MATERIALS.md), one size a kind.
"""
import io
import json
import sys
import urllib.request
import zipfile
from pathlib import Path

import numpy as np
from PIL import Image
from scipy import ndimage

N = 1024
OUT = Path(__file__).resolve().parents[2] / "photocopy/library/ground"
STEEP = 2.0  # the slope that the full swing of a tilt stands for
# id: the scan, metres kept, where the cut starts (share of what is left over), metres from its lowest to its highest at the most, rough, what it is, words it answers to
KINDS = {
    "leaf-litter": ("dry_decay_leaves", 1.40, .3, .022, .74, "fallen leaves lying flat, closed", "broadleaf autumn winter"),
    "leaf-mould": ("forest_leaves_04", 1.50, 0, .040, .86, "leaves, twigs and bark gone soft", "broadleaf mixed"),
    "pale-leaves": ("leaves_forest_ground", 1.26, 0, .030, .76, "leaves of poplar, birch and maple over dark mould", "poplar birch maple autumn"),
    "winter-leaves": ("winter_leaves", 1.40, .4, .026, .84, "small crumpled leaves a winter old", "broadleaf winter oak"),
    "laurel-litter": ("forest_leaves_03", 1.30, .2, .030, .66, "leathery leaves of evergreens", "evergreen laurel tropical mediterranean"),
    "needles": ("forrest_ground_03", 1.30, .5, .018, .90, "a mat of pine needles", "pine conifer"),
    "moss-and-leaves": ("forest_leaves_02", 1.60, .55, .045, .92, "cushions of moss with leaves and twigs between", "moss wet boreal beech spruce"),
    "dark-mould": ("mud_forest", 1.50, .1, .022, .88, "black mould with few leaves and seedlings", "tropical rainforest wet"),
    "loam": ("brown_mud_dry", 1.30, 0, .020, .95, "crumbled loam", "soil temperate"),
    "steppe-earth": ("forrest_sand_01", 1.60, .2, .020, .95, "fine pale earth with dead needles, twigs and leaf crumbs in its hollows", "soil steppe sagebrush heath"),
    "dust": ("dirt_floor", 1.70, .3, .010, .95, "fine dry earth trodden flat, with crumbs of leaf on it", "soil dry desert mediterranean savanna"),
    "dry-earth": ("dry_ground_rocks", 1.60, .3, .030, .95, "baked earth, finely cracked, with chips of stone", "soil dry steppe desert mediterranean"),
    "cracked-clay": ("mud_cracked_dry_03", 1.50, 0, .024, .92, "a dried pan, split into plates", "clay pan desert"),
    "red-earth": ("red_dirt_mud_01", 1.50, 0, .018, .94, "red earth and grit", "laterite tropical savanna australia"),
    "dark-grit": ("brown_mud_rocks_01", 1.30, 0, .034, .92, "dark grit with moss in it", "volcanic alpine tundra"),
    "tilth": ("farm_soil", 1.50, .4, .034, .95, "worked soil", "field plough"),
    "turf": ("forrest_ground_01", 1.40, .3, .030, .92, "short grass with twigs and dead leaves in it", "grass pasture lawn"),
    "thin-turf": ("sparse_grass", 1.40, .4, .026, .92, "young grass with the soil between", "grass thin"),
    "mown-turf": ("ambientCG/Grass005", 1.40, 0, .024, .90, "a closed lawn from above, blade by blade", "grass lawn pasture mown"),
    "straw": ("withered_grass", 1.40, .5, .030, .93, "last year's grass lying dead", "grass dry steppe savanna"),
}


def fetch(url: str) -> bytes:
    return urllib.request.urlopen(urllib.request.Request(url, headers={"User-Agent": "curl/8"}), timeout=120).read()


def scan(cache: Path, name: str, metres: float) -> tuple[dict[str, np.ndarray], float]:
    """The scan's pictures at the size that comes nearest to a texel a millimetre, and how many metres they cover."""
    d = cache / name
    d.mkdir(parents=True, exist_ok=True)
    if name.startswith("ambientCG/"):  # (it tiles already; they do not say how wide it is: a blade in it is as long as a lawn's at that size)
        kind = name.split("/")[1]
        if not (d / "all.zip").exists():
            (d / "all.zip").write_bytes(fetch(f"https://ambientcg.com/get?file={kind}_2K-JPG.zip"))
        with zipfile.ZipFile(d / "all.zip") as z:
            read = lambda part: np.asarray(Image.open(io.BytesIO(z.read(f"{kind}_2K-JPG_{part}.jpg")))).astype(np.float32) / 255
            out = {k: read(part) for k, part in (("colour", "Color"), ("tilt", "NormalGL"), ("height", "Displacement"), ("open", "AmbientOcclusion"))}
        out = {k: a[..., :3] if k in ("colour", "tilt") else a if a.ndim == 2 else a[..., 0] for k, a in out.items()}
        out["colour"] = np.where(out["colour"] <= .04045, out["colour"] / 12.92, ((out["colour"] + .055) / 1.055) ** 2.4)
        return out, metres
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


# Their usual colour in open shade and sun, in linear light, where the scan's own is redder or paler than such ground is seen to be.
USUAL = {
    "leaf-litter": (.150, .092, .052), "leaf-mould": (.142, .096, .058), "pale-leaves": (.17, .118, .063), "winter-leaves": (.122, .087, .061),
    "laurel-litter": (.082, .060, .034), "needles": (.165, .108, .066), "moss-and-leaves": (.115, .108, .042), "dark-mould": (.045, .032, .019),
    "loam": (.150, .108, .068), "steppe-earth": (.225, .162, .108), "dust": (.30, .205, .125), "dry-earth": (.25, .185, .122), "cracked-clay": (.42, .32, .215), "red-earth": (.25, .115, .055),
    "dark-grit": (.085, .072, .054), "tilth": (.105, .069, .043), "turf": (.120, .135, .050), "thin-turf": (.110, .102, .045), "straw": (.27, .212, .132),
    "mown-turf": (.085, .125, .038),
}
CALM = {"leaf-mould": .3, "leaf-litter": .25, "moss-and-leaves": .15, "dry-earth": .6, "loam": .3}  # share of the difference in hue between leaf and leaf taken out
SOFT = {"loam": .55, "dry-earth": .65}  # share of the difference between light and dark that is kept, where a scan of dug or rained-on ground is all black gaps and white chips


def bake(cache: Path, ident: str) -> dict:
    name, metres, start, most, rough, what, words = KINDS[ident]
    p, side = scan(cache, name, metres)
    n = p["height"].shape[0]
    metres = min(metres, side)
    p = closed(p, start, round(n * metres / side))
    one = lambda a: np.asarray(Image.fromarray(a).resize((N, N), Image.LANCZOS))
    p = {k: np.stack([one(v[..., i]) for i in range(v.shape[-1])], -1) if v.ndim == 3 else one(v) for k, v in p.items()}
    usual = np.array(USUAL.get(ident, p["colour"].mean((0, 1))))
    c = even(p["colour"], N / 7, .8) * (.45 + .55 * np.clip(p["open"], 0, 1)[..., None])
    c /= c.mean((0, 1))
    grey = c @ np.array([.25, .65, .10], np.float32)
    c += (grey[..., None] - c) * CALM.get(ident, 0)
    c *= (np.maximum(grey, .02) ** (SOFT.get(ident, 1) - 1))[..., None]
    c /= c.mean((0, 1))
    t = p["tilt"] * 2 - 1
    up = np.maximum(t[..., 2], .2)
    along, rise = (-t[..., q] / up * SOFT.get(ident, 1) for q in (0, 1))  # along the picture and up it
    # as deep as makes the height's slopes those of the other picture
    h = even(p["height"], N / 7, .7)
    px = metres / N
    x, y = np.r_[np.gradient(h, px, axis=1).ravel(), -np.gradient(h, px, axis=0).ravel()], np.r_[along.ravel(), rise.ravel()]
    m = np.abs(y) < 1.5
    deep = float((y[m] ** 2).sum() / (x[m] * y[m]).sum())  # (against the noise in the height, which would make it shallow)
    lo, hi = np.percentile(h, (.2, 99.8))
    depth = min(max(deep * (hi - lo), .2 * most), most)
    h = np.clip((h - lo) / (hi - lo), 0, 1)
    OUT.mkdir(parents=True, exist_ok=True)
    byte = lambda a: Image.fromarray((np.clip(a, 0, 1) * 255 + .5).astype(np.uint8))
    files = dict(colour=f"{ident}.webp", relief=f"{ident}-relief.webp")
    byte(np.sqrt(np.clip(c, 0, 4)) / 2).save(OUT / files["colour"], quality=56, method=6)
    byte(np.vstack([.5 + along / (2 * STEEP), .5 + rise / (2 * STEEP), h])).save(OUT / files["relief"], quality=26, method=6)
    size = [(OUT / f).stat().st_size for f in files.values()]
    print(f"{ident}: {metres:.2f} m, scan {p['colour'].mean((0, 1)).round(3)}, slopes agree {np.corrcoef(x[m], y[m])[0, 1]:.2f}, {deep * (hi - lo) * 1000:.0f} mm deep, kept {depth * 1000:.0f}, {size[0] >> 10} + {size[1] >> 10} KB", flush=True)
    return dict(id=ident, name=what, **{"for": words.split()}, colour=[round(float(v), 4) for v in usual], rough=rough, turns=True,
                sizes=[dict(metres=round(metres, 3), of=name.replace("/", ", ") if "/" in name else f"Poly Haven, {name}",
                            by=["Lennart Demes"] if "/" in name else list(json.loads((cache / name / "info.json").read_text())["authors"]),
                            depth=round(depth, 4), level=round(float(np.median(h)), 4), files=files, bytes=sum(size))])


if __name__ == "__main__":
    cache, want = Path(sys.argv[1]), sys.argv[2:] or list(KINDS)
    index = OUT / "ground.json"
    old = {e["id"]: e for e in json.loads(index.read_text())["kinds"]} if index.exists() else {}
    for k in want:
        old[k] = bake(cache, k)
    index.write_text(json.dumps(dict(steep=STEEP, licence="CC0 1.0", kinds=[old[k] for k in KINDS if k in old]), indent=1) + "\n")
