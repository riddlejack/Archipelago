"""Bark: `python library/make/bark.py FOLDER`. FOLDER keeps what is downloaded. Without one, only the drawn kinds are made again.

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
from scipy.spatial import cKDTree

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
    """Scars of fallen leaves: broad crescents that go most of the way round, each with a worn upper lip and a hollow under it,
    unevenly spaced, cracked upright."""
    wave = (_noise(rng, W, H, 2, 1, 3) - .5) * .026 + (_noise(rng, W, H, 5, 2, 3) - .5) * .016
    whole = np.clip((_noise(rng, W, H, 5, 7, 3) - .34) / .22, .12, 1)  # no scar can be followed all the way round
    n = 12
    gaps = np.cumsum(rng.uniform(.45, 1.55, n)); gaps = gaps / gaps[-1]
    height, dark = np.full((H, W), .40), np.full((H, W), .12)  # between two scars, bare stem
    v = (Y + wave) % 1
    for i in range(n):
        lo, hi = gaps[i - 1] if i else 0, gaps[i]
        x0 = rng.random()
        dx = np.abs((X - x0 + .5) % 1 - .5) * 2
        q = (v - lo - .035 * (dx**2 - .3)) / (hi - lo)
        m = (q >= 0) & (q < 1)
        lip = np.exp(-((q - .84) / .09) ** 2) * (.55 + .45 * _noise(rng, W, H, 9, 1, 3))
        worn = np.clip((1 - q) / .12, 0, 1) ** .7  # weather has rounded it off
        height = np.where(m, .42 + (.17 * q + .24 * lip * whole) * worn, height)
        dark = np.where(m, np.exp(-((q - .05) / .10) ** 2) * .26 * whole, dark)
    # cracked upright from scar to scar, coarser under each lip, and frayed
    crack = _noise(rng, W, H, 60, 7, 4)
    cracks = np.clip((.36 - crack) / .22, 0, 1) ** 1.5 * (.25 + .75 * _noise(rng, W, H, 5, 9, 3))
    hair = _noise(rng, W, H, 170, 16, 2)
    fine = _noise(rng, W, H, 60, 60, 4)
    height = height - .26 * cracks + .10 * (fine - .5) + .10 * (hair - .5)
    pale = _noise(rng, W, H, 5, 7, 6)
    lichen = np.clip((_noise(rng, W, H, 9, 9, 6) - .70) / .12, 0, 1)
    return height, .95 - .50 * dark - .55 * cracks + .42 * (pale - .5) + .25 * (fine - .5) + .30 * (hair - .5) + .30 * lichen, None


def _scar(X, Y, x, y, a, b, wob):
    """A branch scar a metres broad and b high: how far inside its eye, and how strong its brow is, the dark fold that hangs down on both sides of it."""
    dx, dy = _spot(X, Y, x, y, a, b)
    eye = np.clip(1.25 - np.hypot(dx, dy - .35 * dx**2) + wob, 0, 1)
    brow = np.clip(1 - np.abs(dy - 1.5 + .85 * np.abs(dx) ** 1.35) / (.42 + .5 * np.abs(wob)) - .55 * np.clip(np.abs(dx) - .8, 0, 9) + wob * 1.3, 0, 1) * (np.abs(dx) < 2.6)
    return eye, brow


def aspen(rng, X, Y, W, H):
    """Smooth and chalky, faintly creased across, with black eyes where branches were, each its own size and with a dark fold for a brow, and here
    and there a rough warty patch."""
    crease = _noise(rng, W, H, 3, 120, 3)
    lines = np.clip((.17 - crease) / .15, 0, 1) * (_noise(rng, W, H, 3, 12, 3) > .5)
    c = 1.0 + .04 * (_noise(rng, W, H, 5, 6, 5) - .5) + .20 * (_noise(rng, W, H, 70, 140, 3) - .5) + .07 * (_noise(rng, W, H, 4, 220, 2) - .5) - .22 * lines
    height = .55 + .06 * _noise(rng, W, H, 30, 80, 3) - .05 * lines
    wob = (_noise(rng, W, H, 26, 52, 4) - .5) * .7
    y = 0.0
    while y < .97:  # one here, two close together there, then none for a while
        x, big = rng.random(), rng.choice([.22, .45, .8, 1.2, 1.9], p=[.28, .27, .22, .15, .08]) * rng.uniform(.8, 1.2)
        eye, brow = _scar(X, Y, x, y, .042 * big * rng.uniform(.8, 1.25), .0135 * big * rng.uniform(.45, 1.35), wob)  # some closed to a line
        brow = brow * rng.uniform(.2, 1)
        c -= 1.10 * np.clip(eye * 5.5 - .6, 0, 1) + .85 * np.clip(brow * 2.2 - .4, 0, 1)
        height += .30 * np.clip(eye, 0, .6) - .25 * np.clip(eye - .6, 0, 1) + .14 * brow
        y += rng.choice([.02, .05, .09, .17], p=[.25, .35, .3, .1]) * rng.uniform(.5, .95)
    for _ in range(300):
        dx, dy = _spot(X, Y, rng.random(), rng.random(), rng.choice([.012, .03, .07]) * rng.uniform(.5, 1.2), rng.uniform(.0006, .0018))
        c -= rng.uniform(.15, .55) * np.clip(1.4 - np.hypot(dx, dy) + wob, 0, 1)
    rough = np.clip((_noise(rng, W, H, 5, 7, 5) - .84) / .08, 0, 1)
    wart = _noise(rng, W, H, 46, 80, 3)
    return height + .16 * rough * wart, np.clip(c - .75 * rough * np.clip(1.35 - wart, 0, 1), .08, 1.3), None


def birch(rng, X, Y, W, H):
    """Chalk-white paper with fine dark dashes across, scuffed and peeling here and there, broken by black rough diamonds that stand proud of it."""
    c = 1.0 + .13 * (_noise(rng, W, H, 4, 8, 5) - .5) + .05 * (_noise(rng, W, H, 5, 160, 3) - .5)
    height = .45 + .05 * _noise(rng, W, H, 6, 180, 3)
    wob = (_noise(rng, W, H, 40, 80, 3) - .5) * .6
    for _ in range(230):
        dx, dy = _spot(X, Y, rng.random(), rng.random(), rng.uniform(.006, .05) * rng.uniform(.4, 1), rng.uniform(.0007, .0016))
        d = np.clip(1.3 - np.hypot(dx, dy) + wob * .6, 0, 1)
        c -= rng.uniform(.25, .6) * d; height += .05 * d
    grain, edge = _noise(rng, W, H, 36, 34, 5), (_noise(rng, W, H, 14, 22, 5) - .5) * 1.5
    black = np.zeros((H, W))
    for _ in range(22):  # broad diamonds, most of them pointed below, with a crack running on from their ends
        x, y, a = rng.random(), rng.random(), rng.choice([.05, .09, .16, .22], p=[.3, .35, .25, .1]) * rng.uniform(.8, 1.2)
        dx, dy = _spot(X, Y, x, y, a, a * rng.uniform(.22, .42))
        black = np.maximum(black, np.clip((1 - np.abs(dx) ** .85 - np.abs(dy) ** .9 + edge * .55) * 4, 0, 1))
        black = np.maximum(black, np.clip((1 - np.hypot(dx / 1.9, dy / .16) + edge * .4) * 3, 0, 1))
    c = c * (1 - black) + black * (.07 + .16 * np.clip(grain - .35, 0, 1))
    height += black * (.62 * grain - .10)
    peel = np.clip((_noise(rng, W, H, 3, 26, 4) - .80) / .05, 0, 1) * (1 - black)
    curl = np.clip((_noise(rng, W, H, 3, 26, 4) - .92) / .02, 0, 1) * (1 - black)
    return height + .1 * peel + .12 * curl, np.clip(c - .07 * peel - .22 * curl, .05, 1.2), peel * .45


def white_poplar(rng, X, Y, W, H):
    """Smooth and pale, with small dark diamonds in rows across that run together here and there into dark stitching."""
    c = 1.06 + .16 * (_noise(rng, W, H, 4, 8, 5) - .5) + .12 * (_noise(rng, W, H, 90, 180, 3) - .5)
    height = .50 + .05 * _noise(rng, W, H, 60, 120, 3)
    grain, edge = _noise(rng, W, H, 70, 120, 4), (_noise(rng, W, H, 34, 60, 4) - .5) * 1.3
    dark, lip = np.zeros((H, W)), np.zeros((H, W))
    for y in np.cumsum(rng.uniform(.007, .024, 150)):
        if y > 1:
            break
        big, close, x = rng.uniform(.6, 1.6), rng.uniform(.026, .09), rng.random()
        for i in range(int(rng.uniform(.25, .95) / close)):
            a = .0135 * big * rng.lognormal(0, .42)
            dx, dy = _spot(X, Y, (x + i * close * rng.uniform(.8, 1.2)) % 1, y + rng.normal(0, .0025), a * .8, a * rng.uniform(.42, .72))
            q = 1 - np.abs(dx) ** .9 - np.abs(dy) ** .9 + edge * .95
            dark = np.maximum(dark, np.clip(q * 5, 0, 1))
            lip = np.maximum(lip, np.clip(1 - np.abs(q + .12) / .34, 0, 1))
    lip = lip * (1 - dark)
    grey = np.clip((_noise(rng, W, H, 5, 6, 5) - .52) / .3, 0, 1)  # green-grey where it is older
    c = (c - .22 * grey + .16 * (_noise(rng, W, H, 120, 50, 3) - .5) - .03 * lip) * (1 - dark) + dark * (.12 + .42 * grain)
    return height + .10 * lip + dark * (.12 + .75 * grain), np.clip(c, .06, 1.25), None


def plane(rng, X, Y, W, H):
    """Flakes as large as a hand come away and leave a map: pale cream where they went last, olive where the light has reached it since, and the old
    grey-brown skin standing a flake's thickness above both."""
    def field(across, up):
        f = _noise(rng, W, H, across, up, 6)
        return f + .10 * (_noise(rng, W, H, 22, 40, 3) - .5)
    old, mid = field(17, 12), field(20, 16)
    old, mid = np.clip((old - .56) / .012, 0, 1), np.clip((mid - .47) / .014, 0, 1)
    fine, speck = _noise(rng, W, H, 60, 110, 4), _noise(rng, W, H, 26, 50, 4)
    cream, olive, brown = np.array([1.58, 1.48, 1.14]), np.array([.88, .90, .60]), np.array([.46, .40, .32])
    c = cream * (1 - mid[..., None]) + olive * mid[..., None]
    c = c * (1 - old[..., None]) + brown * old[..., None]
    c = c * (1 + .22 * (fine - .5) + .16 * (speck - .5))[..., None]
    rim = np.abs(ndimage.gaussian_filter(old, 2.2, mode="wrap") - .5) < .30  # a flake's shadowed edge
    low = np.clip(np.roll(old, 5, 0) - old, 0, 1)  # only its lower edge throws a shade
    c = c * (1 + .16 * (_noise(rng, W, H, 90, 9, 3) - .5) - .04 * rim * (old < .5) - .14 * low)[..., None]
    scar = np.clip((_noise(rng, W, H, 9, 9, 5) - .86) / .03, 0, 1) * (1 - old)
    c = c * (1 - .7 * scar[..., None]) + np.array([.95, .52, .22]) * .7 * scar[..., None]
    crack = np.clip((.20 - _noise(rng, W, H, 16, 22, 4)) / .10, 0, 1) * old
    pit = np.clip((_noise(rng, W, H, 50, 90, 2) - .90) / .06, 0, 1)
    return .35 + .14 * mid + .40 * old - .22 * crack + .07 * fine - .1 * pit, np.clip(c * (1 - .45 * crack - .3 * pit)[..., None], .05, 1.6), None


def sequoia(rng, X, Y, W, H):
    """Thick and soft: long ropes of fibre run up it, part and join again, with deep furrows between, each rope frayed into strings."""
    wander = (_noise(rng, W, H, 3, 1, 3) - .5) * .62 + (_noise(rng, W, H, 9, 5, 3) - .5) * .20
    strings, fibre, hair = _noise(rng, W, H, 40, 3, 4), _noise(rng, W, H, 110, 7, 4), _noise(rng, W, H, 240, 26, 3)
    rope = np.abs(((X * 9 + wander * 2) % 1) * 2 - 1) + .42 * (strings - .5) + .34 * (fibre - .5)  # 0 on a rope's back, 1 in the furrow, and frayed
    deep = np.clip((_noise(rng, W, H, 7, 2, 4) - .12) / .4, .3, 1)  # a furrow closes here and there
    furrow = np.clip((rope - .40) / .55, 0, 1) ** 1.2 * deep
    split = np.clip((.40 - _noise(rng, W, H, 60, 4, 4)) / .14, 0, 1)
    worn = np.clip((_noise(rng, W, H, 7, 6, 5) - .55) / .3, 0, 1) * np.clip(1 - rope, 0, 1)  # greyer where the weather has been at it
    flake = np.clip((_noise(rng, W, H, 30, 14, 4) - .62) / .05, 0, 1) * (1 - furrow)  # a strip that is coming away
    height = .80 - .74 * furrow - .16 * split + .16 * (fibre - .5) + .08 * (hair - .5) + .10 * flake
    c = 1.0 - .82 * furrow - .40 * split + .75 * (fibre - .5) + .40 * (hair - .5) + .50 * (_noise(rng, W, H, 6, 6, 5) - .5) + .10 * worn + .10 * flake
    return height, np.clip(c, .06, 1.5), .2 - .45 * worn + .5 * furrow


def boots(rng, X, Y, W, H):
    """A date palm's stem: the cut feet of its old fronds, lozenges laid like tiles in spirals, each with its upper lip standing out over the shadow of the next."""
    wx = (_noise(rng, W, H, 7, 7, 4) - .5) * .5 + (_noise(rng, W, H, 60, 8, 3) - .5) * .08
    wy = (_noise(rng, W, H, 6, 8, 4) - .5) * .45 + (_noise(rng, W, H, 90, 6, 3) - .5) * .13  # torn along its fibres
    u, v = X * 5 + wx, Y * 20 + wy
    a, b = u + v / 2, u - v / 2  # the lozenges are squares, seen so
    i, j = np.floor(a), np.floor(b)
    p, q = a - i, b - j
    up, out = (p + 1 - q) / 2, np.minimum(np.minimum(p, 1 - p), np.minimum(q, 1 - q)) * 2  # from its foot to its lip; how far in from its edge
    one = np.modf(np.sin((i % 5) * 12.9898 + (j % 5) * 78.233) * 43758.5453)[0]
    one = np.abs(one)
    fibre, fine = _noise(rng, W, H, 90, 14, 4), _noise(rng, W, H, 70, 70, 4)
    under = np.clip(1 - np.minimum(p, 1 - q) / (.20 + .35 * _noise(rng, W, H, 9, 9, 3)), 0, 1)  # its foot lies in the shadow of the two whose lips stand before it
    lip = np.clip(1 - np.minimum(1 - p, q) / .16, 0, 1)
    height = .10 + .74 * up ** .8 * (.65 + .7 * one) - .10 * under + .16 * (fibre - .5) + .08 * (fine - .5)
    c = .86 + .22 * up + .34 * (one - .5) + .75 * (fibre - .5) + .22 * (fine - .5) - .66 * under ** 1.3 + .22 * lip * (fibre + .2)
    return height, np.clip(c, .10, 1.5), .5 * (_noise(rng, W, H, 5, 5, 4) - .5) - .3 * under


def baobab(rng, X, Y, W, H):
    """The hide of an elephant: smooth and thick, folded lengthways where it has swollen, wrinkled across the folds, with great healed scars where bark was taken."""
    slow = _noise(rng, W, H, 3, 2, 4)
    fold = np.abs(((X * 3 + (slow - .5) * 1.5) % 1) * 2 - 1)
    crease = np.clip((.16 - np.abs(_noise(rng, W, H, 9, 2, 4) - .5)) / .16, 0, 1) ** 2.5 * np.clip((_noise(rng, W, H, 5, 3, 3) - .35) / .3, 0, 1)  # runs up
    lap = np.abs(((Y * 26 + (_noise(rng, W, H, 5, 7, 4) - .5) * 5) % 1) * 2 - 1)
    wrinkle = (.5 - .5 * np.cos(np.pi * np.clip((lap - .1) / .9, 0, 1))) * np.clip((_noise(rng, W, H, 9, 11, 3) - .46) / .22, 0, 1)  # round folds of skin: a narrow one is an ink line
    pore, fine = _noise(rng, W, H, 130, 110, 3), _noise(rng, W, H, 40, 30, 5)
    flake = np.clip((_noise(rng, W, H, 11, 9, 6) - .56) / .04, 0, 1)  # thin skin that has come away, paler under it
    stain = _noise(rng, W, H, 6, 3, 6)
    c = 1.0 + .34 * (stain - .5) + .20 * (fine - .5) + .22 * (pore - .5) - .22 * crease - .03 * wrinkle - .16 * np.clip(fold - .7, 0, 1) / .3 + .13 * flake
    height = .60 - .20 * fold**2 - .20 * crease - .045 * wrinkle + .20 * (fine - .5) + .16 * (pore - .5) - .05 * flake
    wob = (_noise(rng, W, H, 16, 20, 4) - .5) * .5
    for _ in range(5):
        big = rng.uniform(.5, 1.6)
        eye, brow = _scar(X, Y, rng.random(), rng.random(), .05 * big, .035 * big, wob)
        c -= .22 * eye + .16 * brow; height += .10 * brow - .14 * eye
    return height, np.clip(c, .25, 1.5), .5 * (stain - .5) + .3 * flake


def _cells(rng, X, Y, metres, across, up, wander=.35, jitter=.8):
    """Plates as wide and as tall as that (metres), each other row half a plate over: how far from the edge between two of them a place is (0 on it, 1 in the middle), and a number for its plate."""
    n, m = max(2, round(metres[0] / across)), 2 * max(1, round(metres[1] / up / 2))
    H, W = X.shape
    x, y = X * n + (_noise(rng, W, H, n, m, 3) - .5) * wander * 2, Y * m + (_noise(rng, W, H, n, 2, 2) - .5) * 1.4 + (_noise(rng, W, H, n, m, 3) - .5) * wander  # and no two columns begin level
    i, j = np.meshgrid(np.arange(n), np.arange(m))
    at = np.column_stack([(i + .5 * (j % 2) + .5 + (rng.random(i.shape) - .5) * jitter).ravel() % n, (j + .5 + (rng.random(i.shape) - .5) * min(1, jitter * 1.25)).ravel() % m])
    d, k = cKDTree(at, boxsize=(n, m)).query(np.column_stack([(x % n).ravel(), (y % m).ravel()]), k=2, workers=2)
    edge = ndimage.gaussian_filter(np.clip(d[:, 1] - d[:, 0], 0, 1).reshape(H, W), 1.5, mode="wrap")
    gx, gy = (ndimage.gaussian_filter(np.abs(np.gradient(edge, axis=a)), 5, mode="wrap") for a in (1, 0))
    return edge * np.clip((gx + gy) / np.hypot(gx + 1e-9, gy * up / across / 1.2), .8, 4) if up > 2 * across else edge, k[:, 0].reshape(H, W), rng.random(n * m)


def corky(rng, X, Y, W, H, metres=(1.4, 2.8), wide=.062, tall=.36, gap=.50, flat=.6, cuts=.8):
    """An old cottonwood's: ridges of cork as broad as three fingers, that part and join again up the trunk, with dark furrows between, their backs cracked across into blocks."""
    edge, which, own = _cells(rng, X, Y, metres, wide, tall, .48, .85)
    fibre, grain = _noise(rng, W, H, 60, 28, 4), _noise(rng, W, H, 200, 160, 3)
    edge = np.clip(edge + .13 * (fibre - .5) + .10 * (grain - .5), 0, 1)
    ridge = np.clip(edge / gap, 0, 1)
    ridge = ridge ** flat * (.86 + .14 * own[which])  # steep sides, broad backs, no two as high
    small, bit, tone = _cells(rng, X, Y, metres, wide * 1.6, wide * 1.5, .5, .7)  # cut across, most of all, every hand's breadth or so
    level = np.abs(np.gradient(ndimage.gaussian_filter(small, 3, mode="wrap"), axis=0)); level = level / (level + np.abs(np.gradient(ndimage.gaussian_filter(small, 3, mode="wrap"), axis=1)) + 1e-6)
    crack = cuts * np.clip((.13 - small) / .13, 0, 1) * np.clip((level - .45) / .3, 0, 1) * np.clip((edge - .10) / .2, 0, 1) * np.clip((_noise(rng, W, H, 18, 36, 3) - .34) / .25, 0, 1)
    layer = _noise(rng, W, H, 60, 90, 4)
    height = .10 + .78 * ridge - .22 * crack + .08 * (fibre - .5) + .14 * (layer - .5) * ridge + .10 * (tone[bit] - .5) * ridge
    c = .34 + .74 * ridge - .34 * crack + .20 * (fibre - .5) + .30 * (layer - .5) + .22 * (grain - .5) + .10 * (own[which] - .5) + .16 * (tone[bit] - .5)
    lichen = np.clip((_noise(rng, W, H, 6, 9, 6) - .62) / .2, 0, 1) * ridge
    return height, np.clip(c + .12 * lichen, .05, 1.5), .5 * (1 - ridge) - .25 * lichen


def elm(rng, X, Y, W, H):
    """Flat grey ridges with their edges sharp, narrower than a cottonwood's and not so deep, that lean on one another in long lozenges."""
    return corky(rng, X, Y, W, H, wide=.043, tall=.34, gap=.42, flat=.5, cuts=.35)


def beech(rng, X, Y, W, H):
    """Smooth and grey as a hide, clouded with pale lichen, with fine level creases and now and then the low arch of an old branch."""
    c = 1.0 + .30 * (_noise(rng, W, H, 4, 6, 6) - .5) + .12 * (_noise(rng, W, H, 60, 120, 3) - .5) + .12 * (_noise(rng, W, H, 220, 440, 2) - .5)
    lichen = np.clip((_noise(rng, W, H, 7, 11, 6) - .60) / .10, 0, 1) * (.5 + .5 * _noise(rng, W, H, 40, 80, 3))
    moss = np.clip((_noise(rng, W, H, 3, 4, 7) - .55) / .5, 0, 1) * _noise(rng, W, H, 30, 60, 4)
    crease = np.clip((.08 - _noise(rng, W, H, 5, 110, 4)) / .08, 0, 1) * np.clip((_noise(rng, W, H, 4, 9, 3) - .45) / .3, 0, 1)
    height = .5 + .10 * _noise(rng, W, H, 5, 7, 4) + .05 * _noise(rng, W, H, 60, 100, 3) - .12 * crease
    c = c + .20 * lichen - .20 * crease
    wob = (_noise(rng, W, H, 20, 40, 4) - .5) * .5
    for _ in range(5):
        big = rng.uniform(.5, 1.5)
        eye, brow = _scar(X, Y, rng.random(), rng.random(), .045 * big, .018 * big, wob)
        c -= .30 * eye + .16 * brow; height += .22 * eye + .10 * brow
    rgb = np.repeat(np.clip(c, .3, 1.5)[..., None], 3, 2) * (1 + moss[..., None] * np.array([-.16, .02, -.26]))
    return height, rgb, None


def paperbark(rng, X, Y, W, H):
    """Paper by the hundred sheets, one over another: each torn off raggedly somewhere, its loose edge curling up pale, with the younger, warmer sheets showing under it."""
    grain, thread = _noise(rng, W, H, 70, 14, 4), _noise(rng, W, H, 26, 170, 3)
    height, c = np.zeros((H, W)), np.ones((H, W, 3)) * [.92, .62, .44]
    for i, (across, up, left) in enumerate([(4, 3, .24), (5, 4, .34), (4, 5, .42), (7, 5, .52), (6, 8, .64)]):
        f = _noise(rng, W, H, across, up, 6) + .10 * (_noise(rng, W, H, 6, 44, 4) - .5) + .05 * (thread - .5)
        on = np.clip((f - left) / .008, 0, 1)
        lip = np.exp(-((f - left - .022) / .020) ** 2) * on  # the edge that stands away
        shade = np.clip(np.roll(on, 7, 0) + np.roll(on, 13, 0) - 2 * on, 0, 1.4)  # and what lies in its shadow
        tone = np.array([[1.05, .78, .58], [1.12, .95, .76], [1.10, 1.02, .88], [1.18, 1.10, .96], [.98, .94, .86]])[i] * (1 + .16 * (_noise(rng, W, H, 5, 9, 4) - .5))[..., None]
        c = c * (1 - .50 * shade[..., None])
        c = c * (1 - on[..., None]) + tone * (1 + .22 * lip)[..., None] * on[..., None]
        height = height * (1 - .25 * on) + (.17 + .16 * lip) * on
    stain = np.clip((_noise(rng, W, H, 5, 3, 6) - .66) / .16, 0, 1) * .42
    c = c * (1 + .20 * (grain - .5) + .14 * (thread - .5))[..., None] * (1 - stain[..., None] * [.75, .8, .85])
    return height + .05 * grain, np.clip(c, .06, 1.7), None


# how, metres across and up, metres from its lowest to its highest, its usual colour
DRAWN = dict(elm=(elm, (1.4, 2.8), .026, (.25, .235, .21)),
             coconut=(coconut, (.95, .95), .015, (.27, .245, .20)), aspen=(aspen, (1.0, 2.0), .008, (.52, .50, .42)), birch=(birch, (.9, 1.8), .014, (.66, .63, .57)), white_poplar=(white_poplar, (.5, 1.0), .004, (.46, .47, .40)),
             plane_flaking=(plane, (1.0, 2.0), .006, (.36, .34, .25)), beech=(beech, (1.1, 2.2), .006, (.24, .24, .21)), baobab=(baobab, (3.4, 6.8), .03, (.37, .33, .30)), boots=(boots, (1.2, 2.4), .05, (.30, .25, .19)), sequoia=(sequoia, (1.6, 3.2), .055, (.33, .19, .12)),
             paperbark=(paperbark, (1.0, 2.0), .012, (.50, .42, .33)))


def drawn(ident: str) -> dict:
    how, metres, depth, usual = DRAWN[ident]
    rng = np.random.default_rng(len(ident) * 7 + 1)
    W, H = PX, round(PX * metres[1] / metres[0])
    Y, X = np.mgrid[0:H, 0:W] / [[[H]], [[W]]]
    height, c, warm = how(rng, X, 1 - Y - 1 / H, W, H)
    lo, hi = np.percentile(height, [.5, 99.5])
    height = np.clip((height - lo) / (hi - lo), 0, 1)
    share = np.repeat(c[..., None], 3, 2) if c.ndim == 2 else c / c.mean((0, 1)) * c.mean()
    hue = (_noise(rng, W, H, 6, 6 * H // W, 4) - .5)[..., None] * [.10, 0, -.12]
    share = share * (1 + hue) * (1 if warm is None else 1 + warm[..., None] * np.array([.12, -.06, -.22]))
    share = np.clip(share / share.mean((0, 1)) * .5, 0, 1) ** (1 / 2.2)
    f = OUT / f"{ident}.webp"
    Image.fromarray((np.vstack([share, np.dstack([height] * 3)]) * 255 + .5).astype(np.uint8)).save(f, quality=68, method=6)
    return dict(name=ident + " (drawn)", metres=list(metres), depth=depth, colour=list(usual), size=f.stat().st_size, source="photocopy", licence="CC0-1.0")


GREY = dict(pine_grey=("pine", .15))  # scans of ours again with their colour taken out but for that share: a black pine's plates have no salmon in them


def grey(ident: str, rows: dict) -> dict:
    of, share = GREY[ident]
    a = np.asarray(Image.open(OUT / f"{of}.webp").convert("RGB")).astype(np.float32)
    h, m = len(a) // 2, a.mean(2, keepdims=True)
    a[:h] = (m + (a - m) * share)[:h]
    f = OUT / f"{ident}.webp"
    Image.fromarray((a + .5).astype(np.uint8)).save(f, quality=68, method=6)
    return rows[of] | dict(name=rows[of]["name"] + " (greyed)", size=f.stat().st_size, colour=[round(sum(rows[of]["colour"]) / 3, 4)] * 3)


def main(keep: Path | None, only: list[str] | None = None) -> None:
    OUT.mkdir(parents=True, exist_ok=True)
    if keep:
        keep.mkdir(parents=True, exist_ok=True)
        rows = {k: make(k, *v, keep) for k, v in BARKS.items()}
    else:
        rows = json.loads((OUT / "bark.json").read_text())["assets"]
    rows |= {k: drawn(k) for k in only or DRAWN if k in DRAWN}
    rows |= {k: grey(k, rows) for k in only or GREY if k in GREY}
    (OUT / "bark.json").write_text(json.dumps(dict(photocopy_bark=1, licence="CC0-1.0", assets=rows), indent=1) + "\n")
    print(len(rows), sum(r["size"] for r in rows.values()) / 1e6, "MB")


if __name__ == "__main__":
    names = [a for a in sys.argv[1:] if a in DRAWN or a in GREY]  # python bark.py boots coconut: draws only these again
    main(Path(sys.argv[1]) if len(sys.argv) > 1 and not names else None, names)
