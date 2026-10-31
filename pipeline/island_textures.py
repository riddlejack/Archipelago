"""The islands' shared ground textures (site/public/_islands/_textures/), fetched from Poly Haven (CC0).

    python -m pipeline.island_textures fetch [ID ...] [--refresh]    network: the 2K maps of each texture
    python -m pipeline.island_textures previews [ID ...]             no network: each map's level-3 preview again
    python -m pipeline.island_textures list                          what is there, with real-world sizes

Each texture becomes a folder <ID>/ with three WebP maps and their previews:

    diff.webp   base colour (sRGB)
    nor.webp    tangent-space normal, OpenGL convention (+Y up), linear
    arm.webp    ambient occlusion (R), roughness (G), metalness (B), linear
    <map>.mip3.webp   the map's mip level 3 (256 px of a 2K map), lossless: what the GPU's own mip chain holds at
                level 3 (2x2 boxes from the decoded map, each level rounded to 8 bits; the colour map's in linear
                light, as the GPU filters an sRGB texture). The page draws its first frame from these, upscaled
                by repetition, and swaps in the full maps after it (site/src/islands/textures.ts): every level
                from 3 down is the same texel for texel, so a first frame that samples no finer level is unchanged.

manifest.json beside them records, per texture: name, authors, the real size in metres one tile covers, the page
it came from, the licence, and a hash of each map. The maps are not committed (they are re-fetched by this
script); the manifest is. With no ID the default set is fetched: the common grounds the core supplies (sand, rock,
grass, snow). An island adds a place-specific texture by running `fetch <ID>` and crediting it in
site/src/islands/SOURCES.md.
"""

import argparse
import hashlib
import io
import json
import sys
from pathlib import Path

import numpy as np
from PIL import Image

from . import paths
from .terrain import _http

OUT = paths.REPO_ROOT / "site" / "public" / "_islands" / "_textures"
API = "https://api.polyhaven.com"
RES = "2k"
# The core's common set. Sand: a rippled and a smooth beach from the air (30 m and 20 m tiles) and a close damp
# sand; rock: bedded strata, a pale worn sandstone, a jointed cliff from the air; grass: heath from the air and a
# close leafy ground; snow: a field from the air and a close crust.
DEFAULT = (
    "aerial_beach_01", "aerial_beach_02", "damp_beach_sand",
    "cliff_side", "worn_rock_natural_01", "marble_cliff_03",
    "aerial_grass_rock", "leafy_grass",
    "snow_field_aerial", "snow_02",
)
MAPS = {"diff": ("Diffuse", 90), "nor": ("nor_gl", 95), "arm": ("arm", 88)}
# The previews: this mip level of each map (2**PREVIEW_LEVEL smaller), stored losslessly.
PREVIEW_LEVEL = 3


def _srgb_to_linear(c):
    c = c / 255.0
    return np.where(c <= 0.04045, c / 12.92, ((c + 0.055) / 1.055) ** 2.4)


def _linear_to_srgb8(v):
    v = np.clip(v, 0.0, 1.0)
    return np.where(v <= 0.0031308, v * 12.92, 1.055 * v ** (1 / 2.4) - 0.055) * 255.0


def mip_level(rgb, level, srgb):
    """The GPU's mip chain to `level`: 2x2 boxes, each level stored at 8 bits (an sRGB map filtered in linear light,
    as a GPU samples an rgba8unorm-srgb texture: three's WebGPU mip pass and WebGL's generateMipmap)."""
    a = np.asarray(rgb, dtype=np.uint8)
    for _ in range(level):
        f = _srgb_to_linear(a.astype(np.float64)) if srgb else a.astype(np.float64)
        f = (f[0::2, 0::2] + f[1::2, 0::2] + f[0::2, 1::2] + f[1::2, 1::2]) / 4
        a = np.clip(np.floor((_linear_to_srgb8(f) if srgb else f) + 0.5), 0, 255).astype(np.uint8)
    return a


def previews(ids, log=print):
    """Each map's level-PREVIEW_LEVEL preview from the map on disk (no network), recorded in the manifest."""
    mpath = OUT / "manifest.json"
    manifest = json.loads(mpath.read_text())
    for tid in ids:
        entry = manifest["textures"][tid]
        total = 0
        for short in MAPS:
            src = OUT / tid / f"{short}.webp"
            if not src.exists():
                raise SystemExit(f"{tid}/{short}.webp is missing: run `fetch {tid}` first")
            im = Image.open(src).convert("RGB")
            px = mip_level(im, PREVIEW_LEVEL, srgb=short == "diff")
            buf = io.BytesIO()
            Image.fromarray(px, "RGB").save(buf, "WEBP", lossless=True, quality=100, method=6, exact=True)
            name = f"{short}.mip{PREVIEW_LEVEL}.webp"
            (OUT / tid / name).write_bytes(buf.getvalue())
            entry["maps"][f"{short}.mip{PREVIEW_LEVEL}"] = {
                "file": f"{tid}/{name}", "px": [px.shape[1], px.shape[0]], "bytes": buf.tell(),
                "sha256": hashlib.sha256(buf.getvalue()).hexdigest(),
                "from": f"{short}.webp, mip level {PREVIEW_LEVEL} (2x2 boxes, 8 bits a level), lossless"}
            total += buf.tell()
        log(f"{tid}: previews {total // 1024} KB")
    mpath.write_text(json.dumps(manifest, indent=2, sort_keys=True) + "\n")
    return manifest


def _json(url):
    body, _ = _http(url)
    return json.loads(body)


def fetch(ids, refresh=False, log=print):
    OUT.mkdir(parents=True, exist_ok=True)
    mpath = OUT / "manifest.json"
    manifest = json.loads(mpath.read_text()) if mpath.exists() else {"$comment": "Written by pipeline/island_textures.py; do not edit by hand.", "licence": "CC0 1.0 Universal", "licence_url": "https://creativecommons.org/publicdomain/zero/1.0/", "source": "Poly Haven (polyhaven.com)", "textures": {}}
    for tid in ids:
        d = OUT / tid
        if not refresh and tid in manifest["textures"] and all((d / f"{m}.webp").exists() for m in MAPS):
            log(f"{tid}: cached")
            continue
        files = _json(f"{API}/files/{tid}")
        info = _json(f"{API}/info/{tid}")
        d.mkdir(parents=True, exist_ok=True)
        entry = {
            "name": info.get("name"), "authors": sorted((info.get("authors") or {}).keys()),
            "tile_m": [round(v / 1000, 3) for v in (info.get("dimensions") or [])][:2],
            "page": f"https://polyhaven.com/a/{tid}", "resolution": RES, "maps": {},
        }
        for short, (key, quality) in MAPS.items():
            src = files.get(key, {}).get(RES, {})
            pick = src.get("png") if short == "nor" and "png" in src else (src.get("jpg") or src.get("png"))
            if not pick:
                raise SystemExit(f"{tid}: Poly Haven has no {key} map at {RES}")
            body, _ = _http(pick["url"])
            im = Image.open(io.BytesIO(body)).convert("RGB")
            buf = io.BytesIO()
            im.save(buf, "WEBP", quality=quality, method=6)
            (d / f"{short}.webp").write_bytes(buf.getvalue())
            entry["maps"][short] = {"file": f"{tid}/{short}.webp", "px": list(im.size), "bytes": buf.tell(),
                                    "sha256": hashlib.sha256(buf.getvalue()).hexdigest(), "from": pick["url"]}
        manifest["textures"][tid] = entry
        mpath.write_text(json.dumps(manifest, indent=2, sort_keys=True) + "\n")
        log(f"{tid}: {entry['tile_m']} m tile, {sum(m['bytes'] for m in entry['maps'].values()) // 1024} KB")
    previews([t for t in ids if t in manifest["textures"]], log)
    manifest = json.loads(mpath.read_text())
    gi = OUT / ".gitignore"
    if not gi.exists():
        gi.write_text("# re-fetched by `python -m pipeline.island_textures fetch`; the manifest is committed\n*.webp\n")
    return manifest


def main(argv=None):
    p = argparse.ArgumentParser(description=__doc__.split("\n\n")[0])
    sub = p.add_subparsers(dest="cmd", required=True)
    f = sub.add_parser("fetch")
    f.add_argument("ids", nargs="*")
    f.add_argument("--refresh", action="store_true")
    pv = sub.add_parser("previews")
    pv.add_argument("ids", nargs="*")
    sub.add_parser("list")
    args = p.parse_args(argv)
    if args.cmd == "fetch":
        fetch(args.ids or DEFAULT, args.refresh)
    elif args.cmd == "previews":
        previews(args.ids or sorted(json.loads((OUT / "manifest.json").read_text())["textures"]))
    else:
        m = json.loads((OUT / "manifest.json").read_text())
        for tid, e in sorted(m["textures"].items()):
            print(f"{tid:24s} {e['tile_m']} m  {', '.join(e['authors'])}")
    return 0


if __name__ == "__main__":
    sys.exit(main())
