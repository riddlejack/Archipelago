"""Each bush on far open ground, put where an old photo has it.

Past a hundred metres or so a depth network sees a gravel bar as one smooth slope, and no survey of today says what grew there then.
But a bush on pale ground is a dark spot of a size one can work out from how far off the ground is, so they can be picked out one by one."""

from __future__ import annotations

import numpy as np

WIDE = (3.0, 1.9, 1.2)  # metres across, the sizes looked for
NEAREST, FARTHEST = 60.0, 1800.0  # metres from the lens
STEP, MOST = .9, 12000  # metres from one low shrub to the next where the ground is dark with them, and how many a world can carry


def _big(a: np.ndarray, W: int, H: int) -> np.ndarray:
    import cv2
    return cv2.resize(a.astype(np.float32), (W, H))


def _bare(u: dict, image: np.ndarray) -> np.ndarray:
    """Ground that lies open: nothing before it, no water, and no standing wood."""
    import cv2

    from .unfold import woods
    H, W = image.shape[:2]
    small = u["free"].shape
    big = lambda a: _big(a, W, H)
    wood = woods(image, small)
    land = big(np.maximum(u["land"], 0))
    bare = (big(u["free"]) < 1.35 * land) & (cv2.GaussianBlur(big(u["wet"]), (0, 0), W / 500) < .1) & ((big(wood) < .55) | (big(cv2.GaussianBlur(wood, (0, 0), small[1] / 28)) < .35))  # (one bush by itself is no wood)
    return cv2.erode(bare.astype(np.uint8), np.ones((3, 3), np.uint8)) > 0


def spots(u: dict, image: np.ndarray, nearest: float = NEAREST) -> tuple[np.ndarray, np.ndarray]:
    """The foot of each bush in the photo's own pixels with its breadth in metres (x, y, wide), and how far off along the lens's axis the ground is there."""
    import cv2
    H, W = image.shape[:2]
    f = u["camera"].scaled(W).f
    v = np.sqrt((image if image.ndim == 2 else image.mean(-1)).astype(np.float32) / 255 + .002)
    land, bare = _big(np.maximum(u["land"], 0), W, H), _bare(u, image)
    out, ratio = [], 1.3
    for far in nearest * ratio ** np.arange(np.ceil(np.log(FARTHEST / nearest) / np.log(ratio))):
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


def _told(u: dict, image: np.ndarray) -> float:
    """How far off a step of the scrub is still some pixels wide, metres."""
    return float(np.clip(u["camera"].scaled(image.shape[1]).f * STEP / 4, NEAREST, 700))


def scrub(u: dict, world, image: np.ndarray) -> np.ndarray:
    """The low growth nearer than `spots` are looked for: x, z, height of each shrub. On open ground near enough for a metre to be some pixels wide, a photo says of every
    metre whether something dark stands on it, and what does stands close, in drifts and along old waterlines, not one here and one there."""
    import cv2
    H, W = image.shape[:2]
    c, reach = u["camera"].scaled(W), _told(u, image)
    n = np.arange(-reach, reach, STEP)
    ahead = -c.rotation()[:, 2]
    X, Z = (v.ravel() for v in np.meshgrid(c.x + n, c.z + n))
    keep = ((X - c.x) * ahead[0] + (Z - c.z) * ahead[2] > NEAREST) & (np.hypot(X - c.x, Z - c.z) < reach)
    rng = np.random.default_rng(23)
    X, Z = (v[keep] + rng.uniform(-.42, .42, int(keep.sum())) * STEP for v in (X, Z))
    if not len(X):
        return np.zeros((0, 3))
    px, d = c.project(np.column_stack([X, np.asarray(world.height(X, Z, "ground")) + .3, Z]))
    x, y = px.astype(int).T
    keep = (d > 1) & (x >= 0) & (x < W) & (y >= 0) & (y < H)
    X, Z, d, x, y = (v[keep] for v in (X, Z, d, x, y))
    bare, v = _bare(u, image), np.sqrt((image if image.ndim == 2 else image.mean(-1)).astype(np.float32) / 255 + .002)
    keep = bare[y, x] & (np.abs(_big(np.maximum(u["land"], 0), W, H)[y, x] * d - 1) < .25)  # (what shows there is that ground itself)
    X, Z, d, x, y = (q[keep] for q in (X, Z, d, x, y))
    if not len(X):
        return np.zeros((0, 3))
    # as light as the pale ground about it: the lightest fifth of what lies within some metres, by the photo at a quarter of its size
    m = c.f / np.median(d)
    o = bare.astype(np.float32)
    k = max(1, int(m / 2))
    little = cv2.resize(np.where(bare, v, 0), (W // k, H // k), interpolation=cv2.INTER_AREA) / np.maximum(cv2.resize(o, (W // k, H // k), interpolation=cv2.INTER_AREA), .3)
    pale = cv2.dilate(cv2.GaussianBlur(little, (0, 0), .8), cv2.getStructuringElement(cv2.MORPH_ELLIPSE, (max(3, int(14 * m / k)) | 1, max(3, int(4 * m / k)) | 1)))
    pale = _big(cv2.GaussianBlur(pale, (0, 0), 4 * m / k), W, H)[y, x]
    tone = cv2.GaussianBlur(v, (0, 0), .35 * m)[y, x]
    dark = (pale - tone) / np.maximum(pale, .05)
    keep = dark > .15 + .15 * rng.random(len(dark))
    X, Z, dark, near = X[keep], Z[keep], dark[keep], d[keep]
    if len(X) > MOST:
        o = np.sort(np.argsort(near)[:MOST])
        X, Z, dark = X[o], Z[o], dark[o]
    return np.column_stack([X, Z, (.45 + 2.2 * np.clip(dark - .15, 0, .4)) * np.minimum(rng.lognormal(0, .36, len(X)), 2.6)])


def grown(u: dict, world, trees: np.ndarray, image: np.ndarray) -> np.ndarray:
    """Rows like those of `trees`: the scrub near enough to be told metre by metre, and beyond it a bush for each spot. By the water they are willows, if any grow here, and else twins of the small broadleaves near by."""
    from scipy.spatial import cKDTree
    from .unfold import in_water
    if u.get("wet") is None or len(trees) < 50:
        return trees[:0]
    S, away = spots(u, image, _told(u, image))
    low = scrub(u, world, image)
    c = u["camera"].scaled(image.shape[1])
    ray = c.rays(S[:, :2]) if len(S) else np.zeros((0, 3))
    P = c.position + ray * (away / (ray @ -c.rotation()[:, 2]))[:, None]
    rng = np.random.default_rng(17)
    x, z, h = P[:, 0], P[:, 2], S[:, 2] * rng.uniform(.75, 1.15, len(S))
    x, z, h = np.append(x, low[:, 0]), np.append(z, low[:, 1]), np.append(h, low[:, 2])
    dry = ~in_water(world, x, z, .5)  # a gravel bar far off is a pixel or two high, so a bush on its edge can come down in the river behind it
    x, z, h = x[dry], z[dry], h[dry]
    if not len(x):
        return trees[:0]
    leafy, willow = np.ones(len(trees), bool), np.zeros(len(trees), bool)
    if trees.shape[1] > 11 and (held := world.data.get("library")):
        its = np.clip(trees[:, 11], 0, len(held) - 1).astype(int)
        broad = np.array([not any(q in str(name) for q in ("picea", "pinus", "abies", "pseudotsuga", "juniperus", "larix", "cedrus", "tsuga")) for name in held])
        leafy = (trees[:, 11] >= 0) & broad[its]
        willow = (trees[:, 11] >= 0) & np.array(["salix" in str(name) for name in held])[its]
    of = trees[leafy] if leafy.sum() >= 20 else trees
    of = of[of[:, 3] <= np.percentile(of[:, 3], 60)]
    twin = lambda of, at: of[cKDTree(of[:, [0, 2]]).query(at, min(12, len(of)))[1].reshape(len(at), -1)[np.arange(len(at)), rng.integers(0, min(12, len(of)), len(at))]].copy()
    at = np.column_stack([x, z])
    new = twin(of, at)
    if willow.any() and (some := rng.random(len(new)) < .75).any():
        new[some] = twin(trees[willow], at[some])
    new[:, 0], new[:, 1], new[:, 2] = x, np.asarray(world.height(x, z, "ground")), z
    new[:, 3], new[:, 4] = h, h * rng.uniform(.5, .8, len(h))
    return new
