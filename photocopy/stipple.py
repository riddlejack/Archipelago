"""Each bush on far open ground, put where an old photo has it.

Past a hundred metres or so a depth network sees a gravel bar as one smooth slope, and no survey of today says what grew there then.
But a bush on pale ground is a dark spot of a size one can work out from how far off the ground is, so they can be picked out one by one."""

from __future__ import annotations

import numpy as np

WIDE = (3.0, 1.9, 1.2)  # metres across, the sizes looked for
NEAREST, FARTHEST = 60.0, 1800.0  # metres from the lens


def spots(u: dict, image: np.ndarray) -> tuple[np.ndarray, np.ndarray]:
    """The foot of each bush in the photo's own pixels with its breadth in metres (x, y, wide), and how far off along the lens's axis the ground is there."""
    import cv2

    from .unfold import woods
    H, W = image.shape[:2]
    f, small = u["camera"].scaled(W).f, u["free"].shape
    v = np.sqrt((image if image.ndim == 2 else image.mean(-1)).astype(np.float32) / 255 + .002)
    big = lambda a: cv2.resize(a.astype(np.float32), (W, H))
    land = big(np.maximum(u["land"], 0))
    wood = woods(image, small)
    # ground that lies open: nothing before it, no water, and no standing wood
    bare = (big(u["free"]) < 1.35 * land) & (cv2.GaussianBlur(big(u["wet"]), (0, 0), W / 500) < .1) & ((big(wood) < .55) | (big(cv2.GaussianBlur(wood, (0, 0), small[1] / 28)) < .35))  # (one bush by itself is no wood)
    bare = cv2.erode(bare.astype(np.uint8), np.ones((3, 3), np.uint8)) > 0
    out, ratio = [], 1.3
    for far in NEAREST * ratio ** np.arange(np.ceil(np.log(FARTHEST / NEAREST) / np.log(ratio))):
        band = bare & (land <= 1 / far) & (land > 1 / (far * ratio))
        if band.sum() < 200:
            continue
        r = np.flatnonzero(band.any(1))
        r0, r1 = max(0, r[0] - 120), min(H, r[-1] + 121)
        p, o, b = v[r0:r1], bare[r0:r1].astype(np.float32), band[r0:r1]
        for wide in WIDE:
            px = f * wide / (far * ratio ** .5)
            if px < 3:
                continue
            blur = lambda a, s: cv2.GaussianBlur(a, (0, 0), s)
            n = np.maximum(blur(o, px * 2.5), 1e-3)
            mean = blur(p * o, px * 2.5) / n
            ground = mean + np.sqrt(np.maximum(blur(p * p * o, px * 2.5) / n - mean * mean, 0))  # the paler part of what lies about it
            dark = (ground - blur(p, px / 3)) / np.maximum(ground, .05)
            y, x = np.nonzero((dark >= cv2.dilate(dark, np.ones((max(3, int(px * .8) | 1), max(3, int(px * 1.1) | 1)), np.uint8))) & b & (dark > .17))
            out.append(np.column_stack([x + .5, y + r0 + .5, np.full(len(x), wide), dark[y, x]]))
    if not out or not sum(map(len, out)):
        return np.zeros((0, 3)), np.zeros(0)
    S = np.concatenate(out)
    away = 1 / np.maximum(land[S[:, 1].astype(int), S[:, 0].astype(int)], 1e-5)
    px, keep = f * S[:, 2] / away, np.ones(len(S), bool)
    for i in np.argsort(-S[:, 3] * S[:, 2] ** .5):
        if keep[i]:
            near = (np.abs(S[:, 0] - S[i, 0]) < .75 * px[i]) & (np.abs(S[:, 1] - S[i, 1]) < .55 * px[i])
            near[i] = False
            keep &= ~near
    S, away, px = S[keep], away[keep], px[keep]
    return np.column_stack([S[:, 0], np.minimum(S[:, 1] + .35 * px, H - 1), S[:, 2]]), away


def grown(u: dict, world, trees: np.ndarray, image: np.ndarray) -> np.ndarray:
    """Rows like those of `trees`: a bush for each spot, the twin of a small broadleaf that grows near by."""
    from scipy.spatial import cKDTree
    if u.get("wet") is None or len(trees) < 50:
        return trees[:0]
    S, away = spots(u, image)
    if not len(S):
        return trees[:0]
    c = u["camera"].scaled(image.shape[1])
    ray = c.rays(S[:, :2])
    P = c.position + ray * (away / (ray @ -c.rotation()[:, 2]))[:, None]
    leafy = np.ones(len(trees), bool)
    if trees.shape[1] > 11 and (held := world.data.get("library")):
        broad = np.array([not any(q in str(name) for q in ("picea", "pinus", "abies", "pseudotsuga", "juniperus", "larix", "cedrus", "tsuga")) for name in held])
        leafy = (trees[:, 11] >= 0) & broad[np.clip(trees[:, 11], 0, len(broad) - 1).astype(int)]
    of = trees[leafy] if leafy.sum() >= 20 else trees
    of = of[of[:, 3] <= np.percentile(of[:, 3], 60)]
    rng = np.random.default_rng(17)
    k = min(12, len(of))
    twin = cKDTree(of[:, [0, 2]]).query(P[:, [0, 2]], k)[1].reshape(len(P), -1)[np.arange(len(P)), rng.integers(0, k, len(P))]
    new = of[twin].copy()
    new[:, 0], new[:, 1], new[:, 2] = P[:, 0], np.asarray(world.height(P[:, 0], P[:, 2], "ground")), P[:, 2]
    new[:, 3], new[:, 4] = S[:, 2] * rng.uniform(.75, 1.15, len(S)), S[:, 2] / 2
    return new
