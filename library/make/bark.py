"""Bark: `python library/make/bark.py FOLDER`. FOLDER keeps what is downloaded.

The scans are Poly Haven's (polyhaven.com), given to the public domain (CC0). The few kinds it has no scan of (`DRAWN`) are worked
out here after photographs of them. Out come, in photocopy/library/bark/:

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


def _noise(rng, w, h, across, up, octaves=4):
    """Cloudy noise from 0 to 1 that repeats at the edges; across, up: how many lumps to a tile."""
    out = np.zeros((h, w))
    for o in range(octaves):
        a, b = max(1, int(across * 2**o)), max(1, int(up * 2**o))
        out += ndimage.zoom(np.pad(rng.random((b, a)), 2, mode="wrap"), ((h / b), (w / a)), order=3, mode="nearest", grid_mode=True)[int(2 * h / b):int(2 * h / b) + h, int(2 * w / a):int(2 * w / a) + w] * .5**o
    lo, hi = np.percentile(out, [1, 99])
    return np.clip((out - lo) / (hi - lo), 0, 1)


def _spot(X, Y, x, y, a, b):
    """1 at (x, y), 0 at a distance of (a, b), round the edges too."""
    dx, dy = (X - x + .5) % 1 - .5, (Y - y + .5) % 1 - .5
    return dx / a, dy / b


def coconut(rng, X, Y, W, H):
    """Scars of fallen leaves: broad crescents that go most of the way round, each with a sharp upper lip and a hollow under it,
    unevenly spaced, cracked upright."""
    wave = (_noise(rng, W, H, 2, 1, 3) - .5) * .05 + (_noise(rng, W, H, 5, 2, 3) - .5) * .02
    n = 9
    gaps = np.cumsum(rng.uniform(.6, 1.4, n)); gaps = gaps / gaps[-1]
    height, dark = np.zeros((H, W)), np.zeros((H, W))
    v = (Y + wave) % 1
    for i in range(n):
        lo, hi = gaps[i - 1] if i else 0, gaps[i]
        x0 = rng.random()
        dx = np.abs((X - x0 + .5) % 1 - .5) * 2
        q = (v - lo - .035 * (dx**2 - .3)) / (hi - lo)
        m = (q >= 0) & (q < 1)
        lip = np.exp(-((q - .93) / .05) ** 2) * (.55 + .45 * _noise(rng, W, H, 9, 1, 3))
        height = np.where(m, .42 + .26 * q + .34 * lip, height)
        dark = np.where(m, np.exp(-((q - .04) / .07) ** 2) * .8, dark)
    # cracked upright from scar to scar, coarser under each lip, and frayed
    crack = _noise(rng, W, H, 60, 7, 4)
    cracks = np.clip((.36 - crack) / .22, 0, 1) ** 1.5 * (.25 + .75 * _noise(rng, W, H, 5, 9, 3))
    hair = _noise(rng, W, H, 170, 16, 2)
    fine = _noise(rng, W, H, 60, 60, 4)
    height = height - .26 * cracks + .10 * (fine - .5) + .10 * (hair - .5)
    pale = _noise(rng, W, H, 5, 7, 6)
    lichen = np.clip((_noise(rng, W, H, 9, 9, 6) - .70) / .12, 0, 1)
    return height, .95 - .50 * dark - .55 * cracks + .42 * (pale - .5) + .25 * (fine - .5) + .30 * (hair - .5) + .30 * lichen, None


def aspen(rng, X, Y, W, H):
    """Smooth and chalky, creased across, with black eyes where branches were and dark rough patches."""
    crease = _noise(rng, W, H, 3, 60, 3)
    lines = np.clip((.20 - crease) / .15, 0, 1) * (_noise(rng, W, H, 3, 7, 3) > .45)
    c = 1.0 + .16 * (_noise(rng, W, H, 5, 3, 5) - .5) - .16 * lines
    height = .55 + .06 * _noise(rng, W, H, 30, 40, 3) - .05 * lines
    wob = (_noise(rng, W, H, 26, 26, 3) - .5) * .5
    for i in range(7):
        dx, dy = _spot(X, Y, rng.random(), rng.random(), rng.uniform(.035, .085), rng.uniform(.012, .024))
        d = np.hypot(dx, dy - .5 * dx**2) + wob
        eye = np.clip(1.35 - d, 0, 1)
        brow = np.clip(1 - np.abs(np.hypot(dx * .62, dy * .7 + .75 - .15 * dx**2) - 1) / .22 + wob * .6, 0, 1) * (dy < .4)
        c -= 1.0 * np.clip(eye * 1.6, 0, 1) + .55 * brow
        height += .30 * np.clip(eye, 0, .6) - .2 * np.clip(eye - .6, 0, 1) + .12 * brow
    for i in range(26):
        dx, dy = _spot(X, Y, rng.random(), rng.random(), rng.uniform(.008, .03), rng.uniform(.0018, .004))
        c -= .55 * np.clip(1.4 - np.hypot(dx, dy) + wob, 0, 1)
    rough = np.clip((_noise(rng, W, H, 6, 5, 5) - .86) / .08, 0, 1)
    return height + .12 * rough * _noise(rng, W, H, 40, 30, 3), np.clip(c - .5 * rough, .10, 1.3), None


def birch(rng, X, Y, W, H):
    """White paper with short dark dashes across, curling here and there, and black rough diamonds."""
    c = 1.0 + .10 * (_noise(rng, W, H, 4, 4, 5) - .5)
    height = .55 + .05 * _noise(rng, W, H, 6, 90, 3)
    wob = (_noise(rng, W, H, 40, 40, 3) - .5) * .6
    for i in range(110):
        dx, dy = _spot(X, Y, rng.random(), rng.random(), rng.uniform(.01, .06), rng.uniform(.0015, .0035))
        d = np.clip(1.3 - np.hypot(dx, dy) + wob * .5, 0, 1)
        c -= .60 * d; height += .06 * d
    for i in range(5):
        dx, dy = _spot(X, Y, rng.random(), rng.random(), rng.uniform(.05, .13), rng.uniform(.03, .08))
        d = np.clip((1 - np.abs(dx) - np.abs(dy) + wob) * 2.5, 0, 1)
        c = c * (1 - .9 * d); height += d * (.30 * _noise(rng, W, H, 34, 16, 4) - .05)
    peel = np.clip((_noise(rng, W, H, 3, 14, 4) - .80) / .05, 0, 1)
    return height + .1 * peel, np.clip(c - .12 * peel, .06, 1.2), peel


DRAWN = dict(coconut=(coconut, (.95, .95), .022, (.27, .245, .20)), aspen=(aspen, (.9, .9), .007, (.52, .50, .42)), birch=(birch, (.8, .8), .008, (.66, .63, .57)))


def drawn(ident: str) -> dict:
    how, metres, depth, usual = DRAWN[ident]
    rng = np.random.default_rng(len(ident) * 7 + 1)
    Y, X = np.mgrid[0:PX, 0:PX] / PX
    height, c, warm = how(rng, X, 1 - Y - 1 / PX, PX, PX)
    lo, hi = np.percentile(height, [.5, 99.5])
    height = np.clip((height - lo) / (hi - lo), 0, 1)
    share = np.repeat(c[..., None], 3, 2)
    hue = (_noise(rng, PX, PX, 6, 6, 4) - .5)[..., None] * [.10, 0, -.12]
    share = share * (1 + hue) * (1 if warm is None else 1 + warm[..., None] * np.array([.12, -.06, -.22]))
    share = np.clip(share / share.mean((0, 1)) * .5, 0, 1) ** (1 / 2.2)
    f = OUT / f"{ident}.webp"
    Image.fromarray((np.vstack([share, np.dstack([height] * 3)]) * 255 + .5).astype(np.uint8)).save(f, quality=68, method=6)
    return dict(name=ident + " (drawn)", metres=list(metres), depth=depth, colour=list(usual), size=f.stat().st_size, source="photocopy", licence="CC0-1.0")


def main(keep: Path) -> None:
    OUT.mkdir(parents=True, exist_ok=True)
    keep.mkdir(parents=True, exist_ok=True)
    rows = {k: make(k, *v, keep) for k, v in BARKS.items()} | {k: drawn(k) for k in DRAWN}
    (OUT / "bark.json").write_text(json.dumps(dict(photocopy_bark=1, licence="CC0-1.0", assets=rows), indent=1) + "\n")
    print(len(rows), sum(r["size"] for r in rows.values()) / 1e6, "MB")


if __name__ == "__main__":
    main(Path(sys.argv[1]))
