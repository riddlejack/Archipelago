"""The same crack, found again in many photos.

Two small networks do it, ALIKED for picking spots worth remembering and LightGlue for recognising them, because a cliff has
to be known again at another hour, in another year and from another side, where matching by brightness alone gives up. Both
are open (BSD and Apache 2.0) and come from COLMAP's own release page, checked against their fingerprints.
"""

from __future__ import annotations

import hashlib
import os
from dataclasses import dataclass
from functools import lru_cache

import cv2
import numpy as np

from . import net

PAGE = "https://github.com/colmap/colmap/releases/download/3.13.0/"
NETS = {
    "aliked-n32.onnx": "a077728a02d2de1a775c66df6de8cfeb7c6b51ca57572c64c680131c988c8b3c",
    "aliked-lightglue.onnx": "b9a5de7204648b18a8cf5dcac819f9d30de1a5961ef03756803c8b86c2dceb8d",
}


@dataclass
class Spots:
    """Spots of one picture, in the pixels of the picture as given."""
    at: np.ndarray  # (n, 2)
    like: np.ndarray  # (n, 128), what each looks like
    size: tuple[int, int]  # wide, high


@lru_cache
def _net(name: str, threads: int = 0):
    import onnxruntime as ort
    raw = net.get(PAGE + name, timeout=300)
    if hashlib.sha256(raw).hexdigest() != NETS[name]:
        net.cache_path(PAGE + name).unlink(missing_ok=True)
        raise net.Unavailable(f"{name} did not arrive whole")
    o = ort.SessionOptions()
    o.log_severity_level = 3
    o.enable_cpu_mem_arena = False  # every photo has its own size, and the arena would keep room for them all
    o.intra_op_num_threads = threads or os.cpu_count() or 1
    return ort.InferenceSession(raw, o, providers=["CPUExecutionProvider"])


def spots(im: np.ndarray, side: int = 1600, most: int = 4096, hide: np.ndarray | None = None) -> Spots:
    """The spots of a picture (BGR). `hide` is true where nothing may be picked, such as people."""
    H, W = im.shape[:2]
    k = min(1.0, side / max(H, W))
    a = cv2.resize(im, (round(W * k), round(H * k)), interpolation=cv2.INTER_AREA) if k < 1 else im
    h, w = a.shape[:2]
    a = cv2.copyMakeBorder(a, 0, -h % 32, 0, -w % 32, cv2.BORDER_REPLICATE)
    x = (a[..., ::-1].astype(np.float32) / 255).transpose(2, 0, 1)[None]
    p, d, _ = _net("aliked-n32.onnx").run(None, {"image": np.ascontiguousarray(x), "max_keypoints": np.array(most, np.int64), "min_score": np.array(.1, np.float32)})
    p, d = p[0], d[0]
    p = (p + 1) / 2 * np.float32([a.shape[1] - 1, a.shape[0] - 1])  # the network counts from -1 to 1 across the padded picture
    keep = (p[:, 0] < w - 2) & (p[:, 1] < h - 2)
    p = p * np.float32([W / w, H / h])
    if hide is not None:
        keep &= ~hide[np.clip(p[:, 1].astype(int), 0, H - 1), np.clip(p[:, 0].astype(int), 0, W - 1)]
    return Spots(p[keep].astype(np.float32), d[keep], (W, H))


def alike(a: Spots, b: Spots, most: int = 600) -> int:
    """A quick count of spots that look like each other both ways: which pairs are worth a proper look."""
    s = a.like[:most] @ b.like[:most].T
    i, j = s.argmax(1), s.argmax(0)
    return int(((j[i] == np.arange(len(i))) & (s.max(1) > .7)).sum())


def nearest(a: Spots, b: Spots, least: float = .7, most: int | None = None, off: np.ndarray | None = None) -> np.ndarray:
    """Spots that look most like each other, both ways. `off` (n, m) is true where two spots cannot be the same one."""
    s = a.like[:most] @ b.like[:most].T
    if off is not None:
        s = np.where(off, -1, s)
    i, j = s.argmax(1), s.argmax(0)
    k = np.flatnonzero((j[i] == np.arange(len(i))) & (s[np.arange(len(i)), i] > least))
    return np.stack([k, i[k]], 1)


def lined(a: Spots, b: Spots, m: np.ndarray, off: float = 2.0) -> tuple[np.ndarray, np.ndarray | None]:
    """Those matches that one pair of cameras can explain, and the matrix that ties them."""
    if len(m) < 10:
        return m[:0], None
    try:
        F, ok = cv2.findFundamentalMat(a.at[m[:, 0]], b.at[m[:, 1]], cv2.USAC_MAGSAC, off * max(1, max(a.size) / 1600), .999, 2000)
    except cv2.error:  # it gives up loudly on spots that all lie in a row
        return m[:0], None
    if F is None or ok is None or F.shape != (3, 3):
        return m[:0], None
    return m[ok.ravel() > 0], F


def along(a: Spots, b: Spots, F: np.ndarray, off: float = 2.5, least: float = .55) -> np.ndarray:
    """All matches that agree with cameras already known: a spot is only looked for along its line in the other photo."""
    A, B = np.c_[a.at, np.ones(len(a.at))], np.c_[b.at, np.ones(len(b.at))]
    la, lb = A @ F.T, B @ F
    e = np.abs(la @ B.T)
    far = e / np.sqrt((la[:, :2] ** 2).sum(1)[:, None] + (lb[:, :2] ** 2).sum(1)[None])
    return nearest(a, b, least, off=far > off * max(1, max(a.size) / 1600))


def match(a: Spots, b: Spots, sure: float = .1, threads: int = 0) -> np.ndarray:
    """Pairs of the same spot, (n, 2) places in a and b, by the network that knows a crack at another hour and from another side."""
    if len(a.at) < 8 or len(b.at) < 8:
        return np.zeros((0, 2), int)
    size = lambda q: np.float32([q.size])
    m, s = _net("aliked-lightglue.onnx", threads).run(None, dict(kpts0=a.at[None], kpts1=b.at[None], desc0=a.like[None], desc1=b.like[None], image_size0=size(a), image_size1=size(b)))
    i = np.nonzero((m >= 0) & (s > sure))[0]
    return np.stack([i, m[i]], 1)
