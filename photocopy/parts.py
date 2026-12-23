"""What each part of a photo shows: sky, water, trees, houses, sand, rock, road, people.

The network is DeepLab v3+ (Chen et al. 2018, Apache-2.0), taught on ADE20K. Google publishes it as a TensorFlow file. Nothing here
needs TensorFlow: `parts.onnx.gz` is the network's plan only, and says where in that file each of its numbers lies. The file is
fetched once (about 150 MB) and everything after that happens on this machine.
"""

from __future__ import annotations

import functools
import gzip
from pathlib import Path

import cv2
import numpy as np

from . import net

WEIGHTS = "https://storage.googleapis.com/download.tensorflow.org/models/deeplabv3_xception_ade20k_train_2018_05_29.tar.gz"
INSIDE, SIZE = "frozen_inference_graph.pb", 165849058
SIDE, GRID = 513, 129

OTHER, SKY, WATER, HOUSE, TREE, BUSH, GRASS, SAND, EARTH, ROCK, HILL, ROAD, PERSON, CAR = range(14)
NAMES = "other sky water houses trees bushes grass sand earth rock hills road people vehicles".split()
# numbers of the network's own 150 kinds
_KINDS = {SKY: (3,), WATER: (22, 27, 61, 129, 105, 110, 114), HOUSE: (1, 2, 9, 15, 26, 43, 49, 52, 62, 80, 85, 87, 89), TREE: (5, 73), BUSH: (18, 67), GRASS: (10, 30),
          SAND: (47,), EARTH: (14, 53, 92, 95), ROCK: (35,), HILL: (17, 69), ROAD: (4, 7, 12, 55), PERSON: (13,), CAR: (21, 77, 81, 84, 103, 104, 117, 128)}


def _weights() -> Path:
    """The folder with the plan and, beside it, the numbers."""
    import tarfile
    d = net.CACHE / "deeplab-xception65-ade20k"
    w, plan = d / "weights.pb", d / "plan.onnx"
    raw = gzip.decompress(Path(__file__).with_name("parts.onnx.gz").read_bytes())
    if not (w.is_file() and w.stat().st_size == SIZE):
        d.mkdir(parents=True, exist_ok=True)
        try:
            with net.session().get(WEIGHTS, stream=True, timeout=60) as r:
                r.raise_for_status()
                with tarfile.open(fileobj=r.raw, mode="r|gz") as t:  # the rest of the archive is for teaching it, and is not fetched
                    for m in t:
                        if m.name.endswith(INSIDE):
                            half = w.with_suffix(".part")
                            with t.extractfile(m) as src, open(half, "wb") as to:
                                while b := src.read(1 << 20):
                                    to.write(b)
                            half.replace(w)
                            break
        except (OSError, tarfile.TarError) as e:
            if not w.is_file():
                raise net.Unavailable(f"the network that names a photo's parts: {e}") from e
    if not plan.is_file() or plan.read_bytes() != raw:
        plan.write_bytes(raw)
    return d


@functools.lru_cache(1)
def _network():
    import onnxruntime as ort
    o = ort.SessionOptions()
    o.log_severity_level = 3
    o.enable_cpu_mem_arena = False  # it would hold on to a gigabyte for the rest of the build
    return ort.InferenceSession(str(_weights() / "plan.onnx"), o, providers=["CPUExecutionProvider"])


def _look(im: np.ndarray) -> np.ndarray:
    """The likelihood of each kind (rows, columns, kinds) for one picture no larger than SIDE."""
    h, w = im.shape[:2]
    a = np.zeros((1, SIDE, SIDE, 3), np.float32)
    a[0, :h, :w] = im.astype(np.float32) / 127.5 - 1
    n = _network()
    v = n.run(None, {n.get_inputs()[0].name: a})[0][0]
    v = np.exp(v - v.max(-1, keepdims=True))
    v /= v.sum(-1, keepdims=True)
    out = np.stack([v[..., list(_KINDS[k])].sum(-1) if k in _KINDS else np.zeros(v.shape[:2], np.float32) for k in range(len(NAMES))], -1)
    out[..., OTHER] = 1 - out.sum(-1)
    y, x = np.mgrid[0:h, 0:w].astype(np.float32) * ((GRID - 1) / (SIDE - 1))
    return np.concatenate([np.atleast_3d(cv2.remap(out[..., i:i + 4], x, y, cv2.INTER_LINEAR)) for i in range(0, out.shape[-1], 4)], -1)


def likely(image: np.ndarray, close: bool = True) -> np.ndarray:
    """How likely each pixel shows each kind, for the photo with its long side at 2 x SIDE (`close`) or SIDE."""
    H, W = image.shape[:2]
    k = SIDE / max(H, W)
    whole = _look(cv2.resize(image, (max(1, round(W * k)), max(1, round(H * k))), interpolation=cv2.INTER_AREA))
    if not close:
        return whole
    # a second look from closer, in overlapping pieces, has the edges; the first knows what the picture is of
    w, h = round(W * k * 2), round(H * k * 2)
    big = cv2.resize(image, (w, h), interpolation=cv2.INTER_AREA)
    base = np.concatenate([np.atleast_3d(cv2.resize(whole[..., i:i + 4], (w, h), interpolation=cv2.INTER_LINEAR)) for i in range(0, whole.shape[-1], 4)], -1)
    fine, much = np.zeros_like(base), np.full((h, w, 1), 1e-6, np.float32)
    at = lambda n: [0] if n <= SIDE else sorted({0, (n - SIDE) // 2, n - SIDE}) if n > 1.6 * SIDE else [0, n - SIDE]
    for y in at(h):
        for x in at(w):
            p = big[y:y + SIDE, x:x + SIDE]
            q = np.minimum(np.minimum(np.arange(p.shape[0]) + 1, np.arange(p.shape[0])[::-1] + 1)[:, None], np.minimum(np.arange(p.shape[1]) + 1, np.arange(p.shape[1])[::-1] + 1)[None]).astype(np.float32)[..., None]
            fine[y:y + SIDE, x:x + SIDE] += _look(p) * q
            much[y:y + SIDE, x:x + SIDE] += q
    fine /= much
    # small in the frame, a stony shore at dusk is water to it, and from closer it is stones: there the closer look is right
    dry = [GRASS, SAND, EARTH, ROCK, ROAD]
    ground = fine[..., dry].sum(-1, keepdims=True)
    move = base[..., WATER:WATER + 1] * np.clip((ground - .3) / .3, 0, 1)
    base[..., dry] += move * fine[..., dry] / np.maximum(ground, 1e-4)
    base[..., WATER:WATER + 1] -= move
    v = np.sqrt(np.maximum(base, 1e-4) * np.maximum(fine, 1e-4))
    return v / v.sum(-1, keepdims=True)


def kinds(image: np.ndarray, close: bool = True) -> tuple[np.ndarray, np.ndarray]:
    """The likeliest kind of each pixel, at the photo's own size, and how sure that is."""
    v = likely(image, close)
    k, p = v.argmax(-1).astype(np.uint8), v.max(-1)
    size = (image.shape[1], image.shape[0])
    return cv2.resize(k, size, interpolation=cv2.INTER_NEAREST), cv2.resize(p, size, interpolation=cv2.INTER_LINEAR)
