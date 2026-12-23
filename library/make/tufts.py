#!/usr/bin/env python3
"""Grow tufts of grass blade by blade and photograph them for photocopy/library/tuft/.

    python library/make/tufts.py CACHE [id ...]            bake these, or all of them (needs Blender as a module: pip install bpy)
    python library/make/tufts.py CACHE [id ...] --look DIR also a sheet of each, coloured, to judge it by

The blades and the panicles are scans of real ones (Poly Haven's grass_medium_01, CC0), cut out, laid straight and hung on blades and stems
that are grown here, for each way in which grasses grow; spikes, ears and the clusters of the savanna's grasses are built spikelet by spikelet.
Four pictures a kind, side by side: two of leaves alone, two in seed. In `<id>.webp` the colour as a share of the usual (its root, halved, so
that half grey is as usual) and under it the outline; in `<id>.n.webp` which way each point faces (red to the right, green up) and
in blue what it is: dark for a stem or a head, light for a leaf, the lighter the sooner that leaf is the one to wither.
"""
from __future__ import annotations

import json
import sys
import tempfile
import urllib.request
from pathlib import Path

import numpy as np
from PIL import Image
from scipy import ndimage

HERE = Path(__file__).resolve().parent
sys.path.insert(0, str(HERE))
OUT = HERE.parents[1] / "photocopy/library/tuft"
SCAN, PX, MANY = "grass_medium_01", 512, 4
STRAPS, PANICLES = (7, 8, 9, 10, 11, 13, 5, 6), (1, 2, 12, 15, 17)  # the scan's own pieces, by their number from the top of its picture
SHEET, STRIP, TALL = 2048, 64, 1024
Image.MAX_IMAGE_PIXELS = None
UP = np.array([0., 0., 1.])


# ------------------------------------------------------------------------------------------------------------- what was scanned

def fetch(url: str, to: Path) -> Path:
    if not to.exists():
        to.parent.mkdir(parents=True, exist_ok=True)
        to.write_bytes(urllib.request.urlopen(urllib.request.Request(url, headers={"User-Agent": "curl/8"}), timeout=300).read())
    return to


def linear(c):
    c = np.asarray(c, np.float32) / 255
    return np.where(c <= .04045, c / 12.92, ((c + .055) / 1.055) ** 2.4)


def sheet(cache: Path) -> dict:
    """The scan's blades pulled straight, side by side, and its panicles, on one picture: shares of the usual colour, and the outline."""
    import cv2
    made = cache / "tuft-sheet.npz"
    if made.exists():
        return dict(np.load(made, allow_pickle=True))
    d = json.loads(fetch(f"https://api.polyhaven.com/files/{SCAN}", cache / SCAN / "files.json").read_text())
    pic = {k: np.asarray(Image.open(fetch(d[k]["8k"]["png"]["url"], cache / SCAN / f"{k}.png")).convert(m).resize((4096, 4096), Image.LANCZOS)) for k, m in (("Diffuse", "RGB"), ("Alpha", "L"))}
    g = d["gltf"]["1k"]["gltf"]
    gltf = json.loads(fetch(g["url"], cache / SCAN / "m.gltf").read_text())
    raw = [fetch(next(v["url"] for k, v in g["include"].items() if k.endswith(b["uri"].split("/")[-1])), cache / SCAN / f"{i}.bin").read_bytes() for i, b in enumerate(gltf["buffers"])]

    def numbers(i, kind):
        a = gltf["accessors"][i]
        v = gltf["bufferViews"][a["bufferView"]]
        kind = {5126: "<f4", 5123: "<u2", 5125: "<u4"}[a["componentType"]]
        wide = dict(SCALAR=1, VEC2=2, VEC3=3)[a["type"]]
        return np.frombuffer(raw[v["buffer"]], kind, a["count"] * wide, v.get("byteOffset", 0) + a.get("byteOffset", 0)).reshape(-1, wide)
    # the picture is smeared out between its pieces: only what the model wears is plant
    worn = np.zeros((4096, 4096), np.uint8)
    for m in gltf["meshes"]:
        for p in m["primitives"]:
            uv, f = numbers(p["attributes"]["TEXCOORD_0"], 0), numbers(p["indices"], 0).reshape(-1, 3)
            for t in np.unique((uv[f] * 4096 * 16).round().astype(np.int32).reshape(-1, 6), axis=0).reshape(-1, 3, 2):
                cv2.fillConvexPoly(worn, t, 255, shift=4)
    pieces, _ = ndimage.label(worn > 0)
    where = ndimage.find_objects(pieces)
    col, out = linear(pic["Diffuse"]), np.minimum(pic["Alpha"], worn).astype(np.float32) / 255
    page, clear = np.ones((SHEET, SHEET, 3), np.float32), np.zeros((SHEET, SHEET), np.float32)
    usual = np.mean([col[where[i - 1]][(pieces[where[i - 1]] == i) & (out[where[i - 1]] > .9)].mean(0) for i in STRAPS], 0)
    for k, i in enumerate(STRAPS):
        s = where[i - 1]
        c, a = col[s], out[s] * (pieces[s] == i)
        rows = [r for r in range(a.shape[0]) if (a[r] > .6).sum() > 3]
        strip = np.zeros((len(rows), STRIP, 3), np.float32)
        for q, r in enumerate(rows):
            x = np.nonzero(a[r] > .6)[0]
            strip[q] = np.stack([np.interp(np.linspace(x[0] + 1.5, x[-1] - 1.5, STRIP), np.arange(a.shape[1]), c[r, :, b]) for b in range(3)], -1)
        strip = cv2.resize(strip, (STRIP, TALL), interpolation=cv2.INTER_AREA)
        # its own blots and veins, not how green it was from end to end: the world says that
        broad = cv2.GaussianBlur(strip, (0, 0), 90, borderType=cv2.BORDER_REPLICATE)
        page[:TALL, k * STRIP:(k + 1) * STRIP] = np.clip(strip / broad * (broad / usual) ** .35, 0, 3)
        clear[:TALL, k * STRIP:(k + 1) * STRIP] = 1
    clear[TALL:TALL + 64, :64] = 1  # a plain corner, for what is built here
    heads, x = [], len(STRAPS) * STRIP + 8
    for i in PANICLES:
        s = where[i - 1]
        a = out[s] * (pieces[s] == i)
        h, w = a.shape
        k = min(1, 1600 / h)
        size = (round(w * k), round(h * k))
        c = col[s] / max(float(col[s][a > .5].mean()), 1e-4)
        page[8:8 + size[1], x:x + size[0]] = cv2.resize(c * (a[..., None] > .3) + (a[..., None] <= .3), size, interpolation=cv2.INTER_AREA)
        clear[8:8 + size[1], x:x + size[0]] = cv2.resize(a, size, interpolation=cv2.INTER_AREA)
        foot = np.nonzero(clear[8 + size[1] - 12, x:x + size[0]] > .3)[0]
        heads.append((x / SHEET, 8 / SHEET, size[0] / SHEET, size[1] / SHEET, float(foot.mean() / size[0]) if len(foot) else .5))
        x += size[0] + 8
    assert x < SHEET, x
    r = dict(page=page, clear=clear, heads=np.array(heads))
    np.savez_compressed(made, **r)
    return r


# ---------------------------------------------------------------------------------------------------------------- how it grows

class Heap:
    """Strips and quads, gathered: corners, faces, where on the sheet, tint, what it is (0 stem or head, 1 leaf), and the leaf's turn to wither."""

    def __init__(self):
        self.v, self.f, self.uv, self.tint, self.what, self.turn, self.n = [], [], [], [], [], [], 0

    def grid(self, p, uv, tint, what, turn):
        """p: rows x columns x 3."""
        r, c = p.shape[:2]
        i = np.arange(r * c).reshape(r, c) + self.n
        a, b, d, e = i[:-1, :-1].ravel(), i[:-1, 1:].ravel(), i[1:, :-1].ravel(), i[1:, 1:].ravel()
        self.f += [np.column_stack([a, b, e]), np.column_stack([a, e, d])]
        self.v.append(p.reshape(-1, 3)); self.uv.append(uv.reshape(-1, 2))
        self.tint.append(np.broadcast_to(tint, (r, c, 3)).reshape(-1, 3) if np.ndim(tint) != 1 else np.tile(tint, (r * c, 1)))
        self.what.append(np.full(r * c, what)); self.turn.append(np.full(r * c, turn))
        self.n += r * c

    def done(self):
        return dict(v=np.vstack(self.v), f=np.vstack(self.f), uv=np.vstack(self.uv), tint=np.vstack(self.tint), what=np.concatenate(self.what), turn=np.concatenate(self.turn))


def way(root, az, lean, length, droop, rng, n=13, wob=.10, late=1.6):
    """A blade's middle from its root: it sets out `lean` from upright and bends over by `droop` more, most of that toward its tip."""
    s = np.linspace(0, 1, n)
    a = lean + droop * s ** late + wob * np.cumsum(rng.standard_normal(n)) / np.sqrt(n) * s
    z = az + wob * 1.5 * np.cumsum(rng.standard_normal(n)) / np.sqrt(n)
    d = np.column_stack([np.sin(a) * np.cos(z), np.sin(a) * np.sin(z), np.cos(a)])
    p = np.vstack([[0, 0, 0], np.cumsum((d[1:] + d[:-1]) / 2 * length / (n - 1), 0)]) + root
    p[:, 2] = np.where(p[:, 2] < .002, .002 + .15 * (p[:, 2] - .002), p[:, 2])  # none goes into the ground
    return p, d


def blade(H, rng, root, az, lean, length, width, droop=.8, twist=.6, fold=.45, tint=(1, 1, 1), what=1., turn=.5, cut=False, point=1.0, n=13, late=1.6):
    p, d = way(root, az, lean, length, droop, rng, n, late=late)
    s = np.linspace(0, 1, n)
    side = np.column_stack([-np.sin(az) * np.ones(n), np.cos(az) * np.ones(n), np.zeros(n)])
    side -= d * (side * d).sum(1, keepdims=True)
    side /= np.linalg.norm(side, axis=1, keepdims=True)
    nor = np.cross(d, side)
    t = rng.normal(0, .35) + twist * rng.normal() * s
    a, b = side * np.cos(t)[:, None] + nor * np.sin(t)[:, None], nor * np.cos(t)[:, None] - side * np.sin(t)[:, None]
    w = width / 2 * (np.minimum(1, .55 + 1.6 * s) * (1 if cut else 1 - s ** (2.4 * point)))
    w = np.maximum(w, width * .02)[:, None]
    q = np.stack([p - a * w + b * w * fold, p, p + a * w + b * w * fold], 1)
    k = rng.integers(len(STRAPS))
    lo, hi = (rng.uniform(0, .3), rng.uniform(.8, 1))
    uv = np.stack([np.stack([np.full(n, (k + u) * STRIP / SHEET), (lo + (hi - lo) * s) * TALL / SHEET], -1) for u in (.06, .5, .94)], 1)
    H.grid(q, uv, np.asarray(tint, float), what, turn)
    return p, d


PLAIN = (np.array([[16, TALL + 16], [48, TALL + 48]]) / SHEET)


def stem(H, rng, root, az, lean, length, width, droop=.25, tint=(1, 1, 1), n=11, late=2.2):
    p, d = way(root, az, lean, length, droop, rng, n, wob=.05, late=late)
    side = np.cross(d, [0., -1., 0.])
    side /= np.maximum(np.linalg.norm(side, axis=1, keepdims=True), 1e-6)
    w = (width / 2 * np.linspace(1, .55, n))[:, None]
    q = np.stack([p - side * w, p + np.array([0, -1., 0]) * w * .9, p + side * w], 1)
    uv = np.broadcast_to(PLAIN.mean(0), (n, 3, 2))
    H.grid(q, uv, np.asarray(tint, float), 0., 0.)
    return p, d


def scale(H, rng, at, ahead, length, width, tint, flat=.5):
    """One husk: a small pointed boat."""
    ahead = ahead / np.linalg.norm(ahead)
    side = np.cross(ahead, rng.normal(size=3)); side /= np.linalg.norm(side)
    nor = np.cross(ahead, side)
    s = np.array([0, .3, .65, 1.])
    w = (np.array([.35, 1, .8, .03]) * width / 2)[:, None]
    p = at + ahead * (s * length)[:, None]
    H.grid(np.stack([p - side * w, p + nor * w * flat * 1.6, p + side * w], 1), np.broadcast_to(PLAIN.mean(0), (4, 3, 2)), np.asarray(tint, float) * rng.uniform(.75, 1.2), 0., 0.)


def hair(H, at, ahead, length, tint, width=.0004):
    ahead = ahead / np.linalg.norm(ahead)
    side = np.cross(ahead, [0., 1., 0.]); side /= max(np.linalg.norm(side), 1e-6)
    p = at + ahead * np.linspace(0, length, 3)[:, None]
    H.grid(np.stack([p - side * width / 2, p + side * width / 2], 1), np.broadcast_to(PLAIN.mean(0), (3, 2, 2)), np.asarray(tint, float), 0., 0.)


def panicle(H, rng, S, p, d, tall, tint, which=None):
    """A scanned one on a stem's end, following its bend, turned so that whoever looks sees it."""
    x, y, w, h, foot = S["heads"][rng.choice(which) if which else rng.integers(len(S["heads"]))]
    n, t = 7, np.linspace(0, 1, 7)
    a = np.arctan2(np.hypot(*d[-1][:2]), d[-1][2])
    z = np.arctan2(d[-1][1], d[-1][0])
    aa = a + .5 * t ** 1.5
    dd = np.column_stack([np.sin(aa) * np.cos(z), np.sin(aa) * np.sin(z) * .5, np.cos(aa)])
    q = p[-1] + np.vstack([[0, 0, 0], np.cumsum(dd[1:] * tall / (n - 1), 0)])
    yaw = rng.uniform(-.7, .7)
    side = np.array([np.cos(yaw), np.sin(yaw), 0.]) * (-1 if rng.random() < .5 else 1)
    wide = tall * w / h
    cols = np.array([0, .5, 1.])
    g = np.stack([q + side * wide * (u - foot) for u in cols], 1)
    uv = np.stack([np.stack([np.full(n, x + w * u), y + h * (1 - t)], -1) for u in cols], 1)
    H.grid(g, uv, np.asarray(tint, float), .0, 0.)


def spike(H, rng, p, d, length, tint, rows=2, each=.0045, husk=(.011, .0036), awn=.0, open_=.30):
    """An ear: husks set close along the end of a stem."""
    n = int(length / each)
    a = d[-1] / np.linalg.norm(d[-1])
    side = np.cross(a, [0, 1., 0]); side /= np.linalg.norm(side)
    nor = np.cross(a, side)
    turn = rng.uniform(0, np.pi)
    for i in range(n):
        at = p[-1] + a * i * each
        t = turn + (i % rows) * 2 * np.pi / rows + (0 if rows == 2 else i * .4)
        out = side * np.cos(t) + nor * np.sin(t)
        k = .75 + .25 * np.sin(np.pi * (i + 1) / (n + 1))
        go = a + out * open_ * rng.uniform(.7, 1.3)
        scale(H, rng, at + out * husk[1] * .3, go, husk[0] * k, husk[1] * k, tint)
        if awn:
            hair(H, at + a * husk[0] * .8, go * [1, 1, 1] + out * .1, awn * rng.uniform(.7, 1.1), np.asarray(tint) * 1.15)


def bunches(H, rng, p, d, tint, many=5, span=.45):
    """The hanging clusters of red oat grass and thatching grass, along the last part of the stem: a few slim husks side by side, nodding on a
    thread, with bent awns longer than they are. No two are equally ripe."""
    m = len(p)
    for i in range(many):
        f = 1 - span * (i / many) ** 1.1
        k = f * (m - 1)
        a, b = int(k), min(int(k) + 1, m - 1)
        at = p[a] + (p[b] - p[a]) * (k - a)
        z = rng.uniform(0, 2 * np.pi)
        out = np.array([np.cos(z), np.sin(z), .0])
        ray = at + (out * .016 + UP * .012) * rng.uniform(.5, 1.5)
        ripe = np.asarray(tint) * rng.uniform(.55, 1.45)
        hair(H, at, ray - at, np.linalg.norm(ray - at), ripe * .8, .0009)
        hangs = out * rng.uniform(.25, .8) + UP * rng.uniform(-1.1, -.2)
        for _ in range(rng.integers(3, 7)):
            far = hangs + rng.normal(0, .20, 3)
            start = ray + rng.normal(0, .0025, 3)
            long = rng.uniform(.012, .022)
            scale(H, rng, start, far, long, rng.uniform(.0018, .0030), ripe * rng.uniform(.7, 1.3))
            if rng.random() < .6:
                hair(H, start + far / np.linalg.norm(far) * long, far * [1, 1, .4] + rng.normal(0, .35, 3), rng.uniform(.022, .045), ripe * .7, .0008)


GREEN, STALK, RIPE, RUST = np.array([1., 1, 1]), np.array([1.0, .95, .85]), np.array([1.1, .97, .80]), np.array([1.25, .78, .55])


def around(rng, r, squash=1.0):
    a, q = rng.uniform(0, 2 * np.pi), r * np.sqrt(rng.random())
    return np.array([np.cos(a) * q, np.sin(a) * q * squash, 0.])


def outward(rng, root, r, loose=.7):
    return np.arctan2(root[1], root[0]) + rng.normal(0, loose) if np.hypot(*root[:2]) > r * .15 else rng.uniform(0, 2 * np.pi)


def shade(rng, much=.12):
    k = rng.lognormal(0, much)
    return GREEN * k * np.array([rng.normal(1, .05), 1, rng.normal(1, .08)])


# id: metres tall and wide that a picture takes in, usual colour, what it is, words it answers to, how it grows (heap, dice, sheet, in seed)
KINDS = {}


def kind(ident, tall, wide, what, words):
    def keep(f):
        KINDS[ident] = dict(tall=tall, wide=wide, what=what, words=words, grow=f)
        return f
    return keep


@kind("lawn", .085, .20, "a mown lawn: ryegrass and meadow grass, cut level", "Lolium Cynodon Poa Zoysia Stenotaphrum mown")
def lawn(H, rng, S, seed):
    for _ in range(150):
        root = np.array([rng.uniform(-.075, .075), rng.uniform(-.05, .05), 0])
        lean = abs(rng.normal(0, .5))
        length = (.055 + .012 * rng.normal()) / max(np.cos(min(lean, 1.1)), .5)
        low = rng.random() < .35
        blade(H, rng, root, rng.uniform(0, 6.28), lean + low * .5, length * (.6 if low else 1), rng.uniform(.0016, .0032), rng.uniform(.1, 1.0), .5, tint=shade(rng, .16), turn=rng.random(), cut=rng.random() < .6, n=9)
    for _ in range(6 if seed else 0):  # clover among it
        root = np.array([rng.uniform(-.08, .08), rng.uniform(-.05, 0), 0])
        p, d = stem(H, rng, root, rng.uniform(0, 6.28), rng.uniform(0, .5), rng.uniform(.03, .055), .0011, .4, GREEN)
        for k in range(3):
            blade(H, rng, p[-1], k * 2.09 + rng.normal(0, .1), 1.25, rng.uniform(.009, .013), .010, .3, 0, .15, tint=GREEN * [.72, .92, .75], turn=1., point=1.6, n=6)


@kind("turf", .11, .22, "short grazed turf: bents and fescues, fine as hair, some of it dead", "Agrostis Festuca Nardus Calamagrostis grazed fell")
def turf(H, rng, S, seed):
    for _ in range(260):
        root = np.array([rng.normal(0, .055), rng.uniform(-.06, .06), 0])
        low = rng.random() < .4
        blade(H, rng, root, rng.uniform(0, 6.28), abs(rng.normal(0, .45)) + low * .7, rng.uniform(.03, .075), rng.uniform(.0007, .0017), rng.uniform(.3, 1.8), .8, .7, tint=shade(rng, .2), turn=rng.random(), n=10)
    for _ in range(7 if seed else 1):
        root = around(rng, .07)
        p, d = stem(H, rng, root, outward(rng, root, .07), rng.uniform(.0, .35), rng.uniform(.055, .085), .0007, .3, STALK)
        panicle(H, rng, S, p, d, rng.uniform(.02, .035), RIPE * [1, .92, .85], [0, 2, 3])


@kind("meadow", .52, .60, "a hay meadow: soft arching leaves, a few flowering stems", "Dactylis Arrhenatherum Holcus Alopecurus Bromus Phleum Elymus Pennisetum Cenchrus tall")
def meadow(H, rng, S, seed):
    for _ in range(105):
        root = around(rng, .13)
        L = rng.uniform(.16, .46)
        blade(H, rng, root, outward(rng, root, .13, 1.0), abs(rng.normal(.12, .22)), L, rng.uniform(.0028, .0058), rng.uniform(.5, 2.0), .9, .4, tint=shade(rng, .14), turn=rng.random())
    for _ in range(9 if seed else 1):
        root = around(rng, .10)
        p, d = stem(H, rng, root, outward(rng, root, .1), rng.uniform(0, .22), rng.uniform(.28, .40), .0016, .3, STALK)
        panicle(H, rng, S, p, d, rng.uniform(.08, .125), RIPE)


@kind("bunch", .60, .52, "a bunchgrass: hundreds of wiry leaves from one foot, and stiff stems with narrow heads", "Festuca Pseudoroegneria Hesperostipa Stipa Bouteloua Koeleria Aristida Achnatherum steppe tussock")
def bunch(H, rng, S, seed):
    for _ in range(230):
        root = around(rng, .055)
        L = rng.uniform(.14, .42) * (1 - .25 * rng.random())
        blade(H, rng, root, outward(rng, root, .055, .5), abs(rng.normal(.28, .24)), L, rng.uniform(.0010, .0021), rng.uniform(.05, .95), .5, .8, tint=shade(rng, .16), turn=rng.random(), n=11)
    for _ in range(18 if seed else 3):
        root = around(rng, .045)
        p, d = stem(H, rng, root, outward(rng, root, .045, .5), rng.uniform(.02, .38), rng.uniform(.30, .44), .0012, .25, STALK * [1.05, 1, .9])
        if rng.random() < .55:
            spike(H, rng, p, d, rng.uniform(.06, .10), RIPE, 2, .0085, (.013, .0026), awn=.012, open_=.16)
        else:
            panicle(H, rng, S, p, d, rng.uniform(.07, .11), RIPE, [2, 3])


@kind("moor", .62, .80, "a moor's tussock: long leaves hanging over all round, hazy heads above", "Molinia Deschampsia Ammophila Chionochloa Cortaderia dune heath weeping")
def moor(H, rng, S, seed):
    for _ in range(210):
        root = around(rng, .075)
        L = rng.uniform(.22, .60)
        blade(H, rng, root, outward(rng, root, .075, .6), abs(rng.normal(.18, .2)), L, rng.uniform(.0016, .0036), rng.uniform(.9, 2.3), .8, .5, tint=shade(rng, .15), turn=rng.random())
    for _ in range(16 if seed else 1):
        root = around(rng, .06)
        p, d = stem(H, rng, root, outward(rng, root, .06, .5), rng.uniform(.0, .32), rng.uniform(.32, .46), .0012, .4, STALK)
        panicle(H, rng, S, p, d, rng.uniform(.09, .14), RIPE * [1, .85, .85], [1, 4])


@kind("savanna", 1.10, .86, "a savanna's grass: jointed stems with hanging rust-red clusters over a mop of curled leaves", "Themeda Hyparrhenia Heteropogon Andropogon Schizachyrium Bothriochloa Sorghastrum prairie")
def savanna(H, rng, S, seed):
    for _ in range(150):
        root = around(rng, .09)
        blade(H, rng, root, outward(rng, root, .09, .8), abs(rng.normal(.25, .25)), rng.uniform(.18, .50), rng.uniform(.0022, .0045), rng.uniform(.6, 2.6), 1.2, .5, tint=shade(rng, .16), turn=rng.random())
    for _ in range(21 if seed else 7):
        root = around(rng, .07)
        L = rng.uniform(.62, .98) if seed else rng.uniform(.4, .7)
        p, d = stem(H, rng, root, outward(rng, root, .07, .7), rng.uniform(.0, .26), L, .0021, .35, STALK * [1.1, .95, .8], n=17)
        for k in rng.choice(np.arange(3, 12), 3, replace=False):  # leaves off its joints
            blade(H, rng, p[k], rng.uniform(0, 6.28), rng.uniform(.3, .7), rng.uniform(.10, .22), .0032, rng.uniform(.8, 2.0), 1., tint=shade(rng), turn=rng.random(), n=9)
        if seed:
            bunches(H, rng, p, d, RUST * rng.uniform(.8, 1.25), rng.integers(6, 11), rng.uniform(.25, .55))


@kind("sedge", .50, .66, "sedge: keeled leaves in threes, bent over in the middle", "Carex Eriophorum Scirpus Juncus Schoenus Cyperus wet")
def sedge(H, rng, S, seed):
    for _ in range(120):
        root = around(rng, .08)
        blade(H, rng, root, outward(rng, root, .08, .6), abs(rng.normal(.2, .15)), rng.uniform(.25, .55), rng.uniform(.0032, .0062), rng.uniform(.7, 1.9), .3, .9, tint=shade(rng, .1) * [.9, 1, .9], turn=rng.random(), late=2.4)
    for _ in range(9 if seed else 0):
        root = around(rng, .06)
        p, d = stem(H, rng, root, outward(rng, root, .06), rng.uniform(.05, .3), rng.uniform(.28, .42), .0017, .5, GREEN)
        for k in (10, 9, 8):
            spike(H, rng, p[:k + 1], d[:k + 1] + rng.normal(0, .3, 3), rng.uniform(.02, .035), RUST * [.7, .7, .8], 3, .0022, (.004, .0022), open_=.5)


@kind("hummock", .46, .70, "spinifex: a cushion of needles", "Triodia Spinifex Stipagrostis Panicum desert")
def hummock(H, rng, S, seed):
    for _ in range(520):
        root = around(rng, .20, .8)
        lean = np.hypot(*root[:2]) / .20 * 1.15 + rng.normal(0, .16)
        blade(H, rng, root + UP * .02, outward(rng, root, .2, .25), np.clip(lean, 0, 1.45), rng.uniform(.18, .34), rng.uniform(.0010, .0017), rng.uniform(-.1, .35), .2, .9, tint=shade(rng, .15), turn=rng.random(), n=6)
    for _ in range(22 if seed else 0):
        root = around(rng, .16, .8)
        p, d = stem(H, rng, root, outward(rng, root, .16, .4), np.hypot(*root[:2]) / .16 * .5, rng.uniform(.26, .36), .0012, .2, STALK * 1.1)
        panicle(H, rng, S, p, d, rng.uniform(.06, .09), RIPE * 1.1, [2, 3])


@kind("cereal", 1.0, .52, "a stand of wheat or barley", "Triticum Hordeum Secale Avena crop")
def cereal(H, rng, S, seed):
    for _ in range(24):
        root = np.array([rng.uniform(-.19, .19), rng.uniform(-.10, .10), 0])
        L = rng.normal(.76, .04) if seed else rng.normal(.60, .05)
        p, d = stem(H, rng, root, rng.uniform(0, 6.28), rng.uniform(0, .09), L, .0030, .12, STALK * 1.05, n=17)
        for k in (4, 7, 10, 13):
            blade(H, rng, p[k], rng.uniform(0, 6.28), rng.uniform(.25, .6), rng.uniform(.15, .28), rng.uniform(.007, .012), rng.uniform(1.0, 2.4), 1.0, .3, tint=shade(rng, .1), turn=rng.random(), n=11)
        if seed:
            spike(H, rng, p, d + np.array([rng.normal(0, .12), 0, 0]), rng.uniform(.07, .095), RIPE, 4, .0024, (.0115, .0052), awn=.05 * (rng.random() < .5), open_=.34)


@kind("broad", .34, .58, "a wet tropical grass: broad short leaves on creeping stems", "Paspalum Axonopus Brachiaria Urochloa Megathyrsus Imperata Saccharum Oplismenus tropic")
def broad(H, rng, S, seed):
    for _ in range(34):
        root = around(rng, .17, .6)
        p, d = stem(H, rng, root, outward(rng, root, .17), rng.uniform(.1, .9), rng.uniform(.08, .24), .0022, .4, GREEN)
        for k in (2, 4, 6, 8, 10):
            blade(H, rng, p[k], rng.uniform(0, 6.28), rng.uniform(.4, 1.0), rng.uniform(.07, .17), rng.uniform(.006, .012), rng.uniform(.4, 1.6), .6, .3, tint=shade(rng, .14), turn=rng.random(), point=1.4, n=9)
    for _ in range(8 if seed else 0):
        root = around(rng, .12, .6)
        p, d = stem(H, rng, root, outward(rng, root, .12), rng.uniform(0, .3), rng.uniform(.20, .27), .0014, .2, GREEN)
        for q in (-.5, .45):
            spike(H, rng, p, d + np.array([q, 0, 0]), rng.uniform(.04, .06), STALK * .9, 2, .0024, (.0035, .0022), open_=.35)


# ---------------------------------------------------------------------------------------------------------------- the pictures

def stage(S, cache: Path):
    import bpy
    from bake import _nodes, begin
    begin(48)
    s = bpy.context.scene
    s.cycles.transparent_max_bounces = 64
    s.cycles.filter_width = 1.0
    img = bpy.data.images.new("sheet", SHEET, SHEET, alpha=True, float_buffer=True)
    img.colorspace_settings.name = "Non-Color"
    img.pixels.foreach_set(np.dstack([S["page"], S["clear"]])[::-1].astype(np.float32).ravel())
    img.update()
    mats = {}
    for part in ("colour", "facing", "what"):
        m = mats[part] = bpy.data.materials.new(part)
        t, e, node, math, attr = _nodes(m)
        pic = node("TexImage", attr("sheet")["Vector"], image=img, interpolation="Linear")
        if part == "colour":
            ao = node("AmbientOcclusion", None, .05, samples=8)
            dark = math("ADD", .30, math("MULTIPLY", ao.outputs[1], .70))
            q = node("VectorMath", pic.outputs[0], attr("tint")[0], operation="MULTIPLY")
            q = node("VectorMath", q.outputs[0], None, operation="SCALE")
            t.links.new(dark, q.inputs["Scale"])
            q = node("Gamma", node("VectorMath", q.outputs[0], (.25, .25, .25), operation="MULTIPLY").outputs[0], .5)
            t.links.new(q.outputs[0], e.inputs[0])
        elif part == "facing":
            g = node("NewGeometry")
            q = node("VectorMath", g.outputs["Normal"], None, operation="SCALE")
            q.inputs["Scale"].default_value = .5
            t.links.new(node("VectorMath", q.outputs[0], (.5, .5, .5), operation="ADD").outputs[0], e.inputs[0])
        else:
            t.links.new(math("MULTIPLY", attr("what")[2], math("ADD", .3, math("MULTIPLY", attr("turn")[2], .7))), e.inputs[0])
        see = node("BsdfTransparent")
        out = next(n for n in t.nodes if n.type == "OUTPUT_MATERIAL")
        mix = node("MixShader")
        t.links.new(math("GREATER_THAN", pic.outputs[1], .45), mix.inputs[0])
        t.links.new(see.outputs[0], mix.inputs[1])
        t.links.new(e.outputs[0], mix.inputs[2])
        t.links.new(mix.outputs[0], out.inputs[0])
    return mats


def photograph(mats, G, tall, wide) -> dict[str, np.ndarray]:
    import bpy
    s = bpy.context.scene
    me = bpy.data.meshes.new("tuft")
    me.vertices.add(len(G["v"])); me.vertices.foreach_set("co", G["v"].astype(np.float32).ravel())
    me.loops.add(len(G["f"]) * 3); me.loops.foreach_set("vertex_index", G["f"].astype(np.int32).ravel())
    me.polygons.add(len(G["f"])); me.polygons.foreach_set("loop_start", np.arange(0, len(G["f"]) * 3, 3, dtype=np.int32))
    n = len(G["v"])
    uv = np.column_stack([G["uv"][:, 0], 1 - G["uv"][:, 1], np.zeros(n)])
    for key, sort, val in (("tint", "FLOAT_COLOR", np.column_stack([G["tint"], np.ones(n)])), ("sheet", "FLOAT_VECTOR", uv), ("what", "FLOAT", G["what"]), ("turn", "FLOAT", G["turn"])):
        a = me.attributes.new(key, sort, "POINT")
        a.data.foreach_set({"FLOAT_COLOR": "color", "FLOAT_VECTOR": "vector"}.get(sort, "value"), np.asarray(val, np.float32).ravel())
    me.update()
    me.shade_smooth()
    o = bpy.data.objects.new("tuft", me)
    s.collection.objects.link(o)
    cam = s.camera
    rise = np.radians(8)
    cam.rotation_euler = (np.pi / 2 - rise, 0, 0)
    cam.location = (0, -5 * np.cos(rise), 5 * np.sin(rise) + tall / 2 - .012 * tall)
    cam.data.ortho_scale = max(tall, wide)
    k = 2 * PX / max(tall, wide)
    s.render.resolution_x, s.render.resolution_y = round(wide * k), round(tall * k)
    out = {}
    with tempfile.TemporaryDirectory() as tmp:
        for part, m in mats.items():
            me.materials.clear(); me.materials.append(m)
            s.render.filepath = f"{tmp}/{part}.png"
            bpy.ops.render.render(write_still=True)
            out[part] = np.asarray(Image.open(s.render.filepath).convert("RGBA")).astype(np.float32) / 255
    bpy.data.objects.remove(o)
    bpy.data.meshes.remove(me)
    return out


def fitted(a: np.ndarray, side: int) -> np.ndarray:
    return np.stack([np.asarray(Image.fromarray(a[..., k]).resize((side, side), Image.BOX)) for k in range(a.shape[-1])], -1)


def bake(ident: str, S, mats, look: Path | None) -> dict:
    K = KINDS[ident]
    cols, outs, facs = [], [], []
    for i in range(MANY):
        H, rng = Heap(), np.random.default_rng([MANY * list(KINDS).index(ident) + i, 7])
        K["grow"](H, rng, S, i >= 2)
        p = photograph(mats, H.done(), K["tall"], K["wide"])
        a = p["colour"][..., 3:]
        flat = lambda q: np.where(q[..., 3:] > .01, q[..., :3], 0)
        # what lies outside the outline wears what lies nearest in it, so that no rim shows
        got = p["colour"][..., 3] > .5
        near = ndimage.distance_transform_edt(~got, return_distances=False, return_indices=True)
        fill = lambda q: flat(q)[near[0], near[1]]
        cols.append(fitted(fill(p["colour"]), PX)); outs.append(fitted(a, PX)[..., 0])
        q = np.dstack([fill(p["facing"])[..., [0, 2]], fill(p["what"])[..., 0]])
        facs.append(fitted(q, PX))
    col, out, fac = np.hstack(cols), np.hstack(outs), np.hstack(facs)
    share = (col * 2) ** 2  # (the shader took a quarter and its root)
    mean = share[out > .5].mean(0)
    col = np.clip(np.sqrt(share / mean.mean()) / 2, 0, 1)
    OUT.mkdir(parents=True, exist_ok=True)
    byte = lambda a: (np.clip(a, 0, 1) * 255 + .5).astype(np.uint8)
    files = dict(colour=f"{ident}.webp", facts=f"{ident}.n.webp")
    Image.fromarray(np.vstack([byte(col), np.repeat(byte(out)[..., None], 3, -1)])).save(OUT / files["colour"], quality=80, method=6)
    Image.fromarray(byte(fac)).save(OUT / files["facts"], quality=70, method=6)
    size = [(OUT / f).stat().st_size for f in files.values()]
    print(f"{ident}: covers {[round(float((o > .5).mean()), 2) for o in outs]}, {size[0] >> 10} + {size[1] >> 10} KB", flush=True)
    if look:
        leafy = fac[..., 2:]
        green, straw, head = np.array([.085, .125, .038]), np.array([.36, .27, .14]), np.array([.30, .22, .12])
        c = np.where(leafy < .2, head, np.where(leafy > .72, straw, green)) * (col * 2) ** 2
        c = c * out[..., None] + np.array([.30, .36, .44]) * (1 - out[..., None])
        im = Image.fromarray(byte(np.clip(c * 1.5, 0, 1) ** (1 / 2.2)))
        k = 460 / max(K["tall"], K["wide"])
        tiles = [im.crop((i * PX, 0, (i + 1) * PX, PX)).resize((round(K["wide"] * k), round(K["tall"] * k)), Image.LANCZOS) for i in range(MANY)]
        page = Image.new("RGB", (sum(t.width for t in tiles) + 30, tiles[0].height), (148, 162, 178))
        for i, t in enumerate(tiles):
            page.paste(t, (sum(q.width + 10 for q in tiles[:i]), 0))
        page.save(look / f"{ident}.jpg", quality=92)
    return dict(id=ident, name=K["what"], **{"for": K["words"].split()}, tall=K["tall"], wide=K["wide"], pictures=MANY, seeded=2, cover=round(float((out > .5).mean()), 3), of=f"Poly Haven, {SCAN}", by=["Rob Tuytel", "Rico Cilliers"], files=files, bytes=sum(size))


if __name__ == "__main__":
    args = sys.argv[1:]
    look = Path(args.pop(args.index("--look") + 1)) if "--look" in args else None
    args = [a for a in args if a != "--look"]
    cache, want = Path(args[0]), args[1:] or list(KINDS)
    S = sheet(cache)
    mats = stage(S, cache)
    index = OUT / "tuft.json"
    old = {e["id"]: e for e in json.loads(index.read_text())["kinds"]} if index.exists() else {}
    for k in want:
        old[k] = bake(k, S, mats, look)
    index.write_text(json.dumps(dict(licence="CC0 1.0", kinds=[old[k] for k in KINDS if k in old]), indent=1) + "\n")
