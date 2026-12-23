"""Bark: `python library/make/bark.py FOLDER`. FOLDER keeps what is downloaded.

The scans are Poly Haven's (polyhaven.com), given to the public domain (CC0). Out come, in photocopy/library/bark/:

    <id>.webp    one tile, trunk upright: its colour as a share of the usual one (half grey is as usual), slow stains taken out so
                 that no tile shows; and under it, as large, its height: black the deepest furrow, white the top of a plate
    bark.json    what there is: how many metres a tile covers across and up, how deep it is, its usual colour, where it came from
"""

from __future__ import annotations

import json
import sys
import urllib.request
from pathlib import Path

import numpy as np
from PIL import Image
from scipy import ndimage

OUT = Path(__file__).resolve().parents[2] / "photocopy" / "library" / "bark"
PX = 1024
# our name: Poly Haven's, metres from the deepest furrow to the highest plate
BARKS = dict(
    oak=("jolcham_oak_bark_01", .030), willow=("bark_willow", .025), willow_old=("bark_willow_02", .040), plane=("bark_platanus", .006), pine=("pine_bark", .035), pine_knotted=("knotted_pine_bark", .035),
    redwood=("metasequoia_bark", .030), cedar=("japanese_cedar_bark", .016), cypress=("chinese_cedar_bark", .016), eucalyptus=("eucalyptus_bark", .010), bluegum=("bark_bluegum", .008), palm=("palm_bark", .020),
    palm_ringed=("palm_tree_bark", .015), acacia=("fever_tree_bark", .010), camphor=("japanese_camphor_bark", .025), hackberry=("japanese_hackberry_bark", .010), hackberry_warty=("chinese_hackberry_bark", .012),
    zelkova=("japanese_zelkova_bark", .008), cherry=("sakura_bark", .010), maple=("trident_maple_bark", .012), sycamore=("japanese_sycamore", .010), rough=("bark_brown_02", .025), ridged=("bark_brown_01", .025), furrowed=("tree_bark_03", .020),
)


def get(url: str, to: Path) -> bytes:
    if not to.is_file():
        q = urllib.request.Request(url, headers={"User-Agent": "library-maker/1.0"})
        with urllib.request.urlopen(q, timeout=90) as r:
            to.write_bytes(r.read())
    return to.read_bytes()


def make(ident: str, name: str, depth: float, keep: Path) -> dict:
    files = json.loads(get(f"https://api.polyhaven.com/files/{name}", keep / f"{name}.json"))
    size = json.loads(get("https://api.polyhaven.com/assets?type=textures", keep / "all.json"))[name]["dimensions"]
    got = {}
    for k in ("Diffuse", "Displacement"):
        get(files[k]["2k"]["jpg"]["url"], keep / f"{name}_{k}.jpg")
        got[k] = Image.open(keep / f"{name}_{k}.jpg")
    w, h = got["Diffuse"].size
    to = (PX, max(1, round(PX * h / w)))
    c = (np.asarray(got["Diffuse"].convert("RGB").resize(to, Image.Resampling.LANCZOS), float) / 255) ** 2.2
    d = np.asarray(got["Displacement"].convert("F").resize(to, Image.Resampling.LANCZOS), float)
    usual = c.reshape(-1, 3).mean(0)
    # what changes over a third of a metre and more would be seen to repeat up a trunk
    far = .33 / (size[0] / 1000) * PX / 2.5
    grey = c @ [.3, .55, .15]
    even = c / ndimage.gaussian_filter(grey, far, mode="wrap")[..., None]
    even = even / even.mean((0, 1))
    k = (even @ [.3, .55, .15])[..., None]
    share = np.clip((k + (even - k) * .45) * .5, 0, 1) ** (1 / 2.2)  # moss and lichen stay, but quieter: they are that one trunk's own
    d = d - ndimage.gaussian_filter(d, far, mode="wrap")
    lo, hi = np.percentile(d, [.5, 99.5])
    d = np.clip((d - lo) / (hi - lo), 0, 1)
    f = OUT / f"{ident}.webp"
    Image.fromarray((np.vstack([share, np.dstack([d] * 3)]) * 255 + .5).astype(np.uint8)).save(f, quality=68, method=6)
    return dict(name=name.replace("_", " "), metres=[size[0] / 1000, round(size[0] / 1000 * h / w, 3)], depth=depth, colour=[round(float(v), 4) for v in usual], size=f.stat().st_size,
                source=f"https://polyhaven.com/a/{name}", licence="CC0-1.0")


def main(keep: Path) -> None:
    OUT.mkdir(parents=True, exist_ok=True)
    keep.mkdir(parents=True, exist_ok=True)
    rows = {k: make(k, *v, keep) for k, v in BARKS.items()}
    (OUT / "bark.json").write_text(json.dumps(dict(photocopy_bark=1, licence="CC0-1.0", assets=rows), indent=1) + "\n")
    print(len(rows), sum(r["size"] for r in rows.values()) / 1e6, "MB")


if __name__ == "__main__":
    main(Path(sys.argv[1]))
