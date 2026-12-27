"""What a photo shows of a house without anybody measuring it: what its walls are made of, their color, whether it has a roof to see,
and whether it is an old house, a block of the last seventy years or a house of them.

Any street photo will do, taken at an angle, from a phone, across the road. Each house that one looks at is cut out of it, level and as wide as the house, and an
open network (SigLIP 2, Apache 2.0, 64 MB) turns each picture into numbers. What these say of a wall, a roof and an age was learned from 1,584 pictures in some
four hundred towns that were looked at one by one (viewer/tools/looks/bake.py): in towns that were left out it tells the age right in 79 of 100, the wall in 85 and
the roof in 88. The color goes by the network's own words, set right against 148 buildings. What comes out are odds and no verdicts: the draft weighs them against what is
usual in that country (viewer/src/draft/looks.ts), and what the seen houses have in common goes to those nobody photographed.

It cannot count floors (one in two was right), so it isn't asked."""

from __future__ import annotations

import hashlib
import math
from concurrent.futures import ThreadPoolExecutor
from functools import lru_cache
from pathlib import Path

import cv2
import numpy as np
import shapely

from . import net, passersby
from .geo import Frame

CREDIT = "street photos on Mapillary (CC BY-SA 4.0), read by SigLIP 2 (Apache 2.0)"
NET = "https://huggingface.co/onnx-community/siglip2-base-patch16-384-ONNX/resolve/main/onnx/vision_model_q4.onnx"
SHA = "ffc455efe418ef7230f3e74763e874f21849e3b6bd2efa3a8195c83479b4b815"
SIDE = 384
WALLS = ("plaster", "brick", "wood", "stone", "metal", "glass")  # what of each question the answers are, in this order; bare concrete counts as plaster
ROOFS = ("flat", "pitched")
SORTS = ("old", "block", "house")  # built, or as if built, before 1945; flats, offices and shops since then; a home or two since then
# A roof that isn't in the picture reads as flat, and from under the eaves of a row of three floors none is: a flat one can never be as sure as a pitched one.
# (Of the key's pitched roofs one in eight read as flat where it could be seen, and two in three where it could not; of its flat ones nine in ten.)
AS_FLAT, AS_PITCHED = 1.1, 2.0


@lru_cache
def _net():
    import onnxruntime as ort
    raw = net.get(NET, timeout=300)
    if hashlib.sha256(raw).hexdigest() != SHA:
        net.cache_path(NET).unlink(missing_ok=True)
        raise net.Unavailable("the network that reads houses did not arrive whole")
    o = ort.SessionOptions()
    o.log_severity_level = 3
    return ort.InferenceSession(raw, o, providers=["CPUExecutionProvider"])


@lru_cache
def _words() -> dict[str, np.ndarray]:
    """The words as the network knows them, and what sets its answers right. `<question>`: one row a phrase; `<question>_of`: which answer each phrase is for;
    `<question>_fix`: how much its odds count, then what is added for every answer. Baked by viewer/tools/looks/bake.py."""
    with np.load(Path(__file__).with_name("looks.npz")) as z:
        return {k: z[k].astype(np.float32) for k in z.files}


def read(pictures: list[np.ndarray]) -> dict[str, np.ndarray]:
    """For each picture (RGB, square): `house`, the odds that it shows one at all, and `wall`, `hue`, `roof`, the log of how well it suits each answer."""
    E = []
    for i in range(0, len(pictures), 4):
        x = np.stack([cv2.resize(p, (SIDE, SIDE), interpolation=cv2.INTER_LINEAR) for p in pictures[i:i + 4]]).astype(np.float32)
        E.append(_net().run(["pooler_output"], {"pixel_values": x.transpose(0, 3, 1, 2) / 127.5 - 1})[0])
    E = np.concatenate(E)
    E /= np.linalg.norm(E, axis=1, keepdims=True)
    W, out = _words(), {}
    for q in ("wall", "roof", "sort"):
        s = E @ W[f"{q}_head"].T + W[f"{q}_bias"]
        out[q] = s - np.logaddexp.reduce(s, 1, keepdims=True) - W[f"{q}_usual"]
    out["house"] = 1 / (1 + np.exp(-(E @ W["house_head"].T + W["house_bias"])[:, 0]))
    # (the color was not looked for picture by picture: it goes by the network's own words)
    near = E @ W["hue"].T
    s = 110 * np.stack([near[:, W["hue_of"] == a].mean(1) for a in range(int(W["hue_of"].max()) + 1)], 1)
    s = np.maximum(s - np.logaddexp.reduce(s, 1, keepdims=True), math.log(1e-4))
    to, fix = W["hue_to"].astype(int), W["hue_fix"]
    s = np.stack([np.logaddexp.reduce(s[:, np.flatnonzero(t)], 1) for t in to], 1)
    s = np.exp(fix[0]) * s + fix[1:len(to) + 1]
    out["hue"] = s - np.logaddexp.reduce(s, 1, keepdims=True) - fix[len(to) + 1:]
    return out


def aimed(shapes: list[tuple[str, object, float]], photos: list[dict], each: int = 2, most: int = 160) -> list[tuple[int, int, np.ndarray, np.ndarray]]:
    """Which house to cut out of which photo, and between which two corners: the walls that a photo looks at from the street, with no other house between.
    The houses nearest the middle come first, since those are what one stands before."""
    if not photos:
        return []
    polys = [p for _, p, _ in shapes]
    tree, at = shapely.STRtree(polys), np.array([[d["x"], d["z"]] for d in photos])
    out = []
    for i in np.argsort([p.distance(shapely.Point(0, 0)) for p in polys]):
        p = polys[i]
        if p.area < 25:
            continue
        ring, turn, can = np.asarray(p.exterior.coords), 1 if p.exterior.is_ccw else -1, []
        for a, b in zip(ring[:-1], ring[1:]):
            L = float(np.hypot(*(b - a)))
            if L < 4:
                continue
            along = (b - a) / L
            n, mid = turn * np.array([along[1], -along[0]]), (a + b) / 2
            off = at - mid
            out_, side = off @ n, off @ along
            for j in np.flatnonzero((out_ > 5) & (np.hypot(out_, side) < 32) & (np.abs(side) < out_)):
                d = photos[j]
                if not d["round"] and abs((math.degrees(math.atan2(-off[j, 0], off[j, 1])) - d["computed_compass_angle"] + 180) % 360 - 180) > 24:
                    continue
                can.append((abs(out_[j] - 14) / 14 + abs(side[j]) / out_[j] + (0 if L > 6 else .4) - .2 * (d.get("quality_score") or 0), j, a, b, mid + n * .6))
        got: list[int] = []
        for _, j, a, b, to in sorted(can, key=lambda q: q[0]):
            if any(np.hypot(*(at[j] - at[k])) < 2.5 for k in got):
                continue
            if any(k != i for k in tree.query(shapely.LineString([at[j], to]), "intersects")):
                continue
            got.append(j)
            out.append((int(i), int(j), a, b))
            if len(got) == each:
                break
        if len(out) >= most:
            break
    return out


def cut(d: dict, im: np.ndarray, a: np.ndarray, b: np.ndarray, high: float) -> np.ndarray | None:
    """The house as one would see it who held his head level: as wide as its wall and a little more, from the ground to over its roof. None where the photo
    does not reach so far."""
    at = np.array([d["x"], d["z"]])
    m = (a + b) / 2 - at
    far = float(np.hypot(*m))
    f = m / far
    r = np.array([-f[1], f[0]])  # to the right of who looks along f: x is east, z is south
    lo, hi = sorted(float((q - at) @ r) / max(float((q - at) @ f), 1.5) for q in (a, b))
    foot = -2.6 / far
    side = max((hi - lo) * 1.15, 10 / far, (min(high, 24) - .5) / far - foot)
    u = np.linspace((lo + hi - side) / 2, (lo + hi + side) / 2, SIDE)
    U, V = np.meshgrid(u, np.linspace(foot + side, foot, SIDE))
    x, z = f[0] + U * r[0], f[1] + U * r[1]
    px, py = passersby.pixels(d, np.degrees(np.arctan2(x, -z)), np.degrees(np.arctan2(V, np.hypot(x, z))), im.shape[1], im.shape[0])
    ok = np.isfinite(px)
    if ok.mean() < .72:
        return None
    return cv2.remap(im, np.where(ok, px, -9).astype(np.float32), np.where(ok, py, -9).astype(np.float32), cv2.INTER_LINEAR, borderValue=(127, 127, 127))


def _topped(p: np.ndarray) -> bool:
    """Whether there is sky over the house in its picture. Without any its top was cut off, and what isn't shown isn't flat."""
    g = cv2.cvtColor(p, cv2.COLOR_RGB2GRAY).astype(np.float32)
    band = g[:SIDE // 12, SIDE // 4:-SIDE // 4]
    rough = np.abs(np.diff(band, axis=1)).mean()
    return bool((band == 127).mean() < .3 and rough < 4 and band.mean() > max(70, np.median(g)))


def told(frame: Frame, shapes: list[tuple[str, object, float]], half: float = 256, listed: list[dict] | None = None) -> dict[str, list[int]]:
    """For every house that a photo shows, how well it suits each of WALLS, then almanac.PAINTS, ROOFS and SORTS: hundredths of a natural logarithm, over all its photos."""
    photos = passersby.listed(frame, half) if listed is None else listed
    jobs = aimed(shapes, photos)
    need = sorted({j for _, j, _, _ in jobs})
    with ThreadPoolExecutor(12) as pool:
        ims = dict(zip(need, pool.map(lambda j: passersby._open(photos[j]), need)))
    who, pics, topped = [], [], []
    for i, j, a, b in jobs:
        if ims[j] is None:
            continue
        d = {**photos[j], "R": passersby._turn(photos[j]["computed_rotation"])}
        p = cut(d, ims[j], a, b, 1.2 * shapes[i][2] + 3)  # (how high it is, is a guess more often than not)
        top = p is not None and _topped(p)
        if p is None:
            p = cut(d, ims[j], a, b, shapes[i][2] + 1.5)
        if p is not None:
            who.append(i)
            pics.append(p)
            topped.append(top)
    if not pics:
        return {}
    says, out = read(pics), {}
    roof = says["roof"][:, 0] - says["roof"][:, 1]
    roof = np.where((roof > 0) & ~np.array(topped), .15 * roof, roof)[:, None] * np.array([.5, -.5])
    all_, r = np.concatenate([says["wall"], says["hue"], roof, says["sort"]], 1), len(WALLS) + says["hue"].shape[1]
    # (a picture that may well be of a tree or of the inside of a bus says less: of those that are surely of a house five in six were clear to the eye too, of the doubtful one in three)
    w = np.where(says["house"] > .3, says["house"], 0)
    for i in sorted(set(who)):
        k = [q for q, h in enumerate(who) if h == i and w[q]]
        if k:  # (two photos of one wall are not two witnesses)
            v = (all_[k] * w[k, None]).sum(0) / math.sqrt(len(k))
            v[r:r + 2] = np.clip(v[r] - v[r + 1], -AS_PITCHED, AS_FLAT) * np.array([.5, -.5])
            out[shapes[i][0]] = [round(float(q) * 100) for q in v]
    return out
