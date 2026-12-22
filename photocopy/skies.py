"""The sky in a photo: which of it is cloud, how much light each piece holds, and what sort of cloud it is.

The viewer hangs the photo's own clouds back where the camera saw them and carries the same sort on all round.
"""

from __future__ import annotations

from dataclasses import dataclass

import cv2
import numpy as np

from .camera import Camera

WIDE = 1024  # pixels across the picture of the clouds
PAINT = 2048  # and of the sky's own colours


@dataclass
class Sky:
    kind: str  # heap: fair-weather cumulus | sheet: a layer | flock: small high dapples | veil: thin ice only
    cover: float  # share of the sky under cloud one cannot see through, 0..1
    high: float  # share under thin high cloud
    cloud: np.ndarray  # how much of what lies behind is hidden, 0..1
    light: np.ndarray  # how bright the cloud is among its own kind, 0..1
    known: np.ndarray  # 1 where the photo shows sky, less the further what is there was carried in from beside
    paint: np.ndarray | None = None  # the photo with nothing but sky in it
    air: float | None = None  # share of green light a metre of the air took, by how far mountains had faded

    def picture(self) -> np.ndarray:
        q = lambda a, n: (np.rint(np.clip(a, 0, 1) * n) * (255 / n)).astype(np.uint8)  # no more shades than show
        return np.dstack([q(self.cloud, 128), q(self.known, 24), q(self.light, 40)])

    def doc(self) -> dict:
        return dict(kind=self.kind, cover=round(self.cover, 3), high=round(self.high, 3)) | ({} if self.air is None else dict(air=round(self.air, 8)))


def _smooth(a: np.ndarray, w: np.ndarray, s: float) -> np.ndarray:
    """a blurred, counting only what w holds, and carried on where it holds nothing."""
    return cv2.GaussianBlur(a * w, (0, 0), s) / np.maximum(cv2.GaussianBlur(w, (0, 0), s), 1e-5)


def _follow(a: np.ndarray, guide: np.ndarray, w: np.ndarray, r: float = 7, eps: float = 2e-4) -> np.ndarray:
    """a made to follow the edges of guide, near by near. A photo keeps its brightness sharp and its colours in coarse blocks."""
    m = lambda x: _smooth(x, w, r)
    ma, mg = m(a), m(guide)
    k = (m(a * guide) - ma * mg) / (np.maximum(m(guide * guide) - mg * mg, 0) + eps)
    return m(k) * guide + m(ma - k * mg)


def _clear(blue: np.ndarray, sky: np.ndarray, el: np.ndarray, side: np.ndarray) -> np.ndarray | None:
    """How blue the open sky is in every direction: a smooth surface laid along the bluest of what shows."""
    x, y = el / 45, side
    F = np.stack([np.ones_like(x), x, y, x * x, x * y, y * y], -1)
    at = np.flatnonzero(sky & (blue > 1e-3))
    if len(at) < 500:
        return None
    at = at[:: max(1, len(at) // 20000)]
    A, v = F.reshape(-1, 6)[at], np.log(blue.flat[at])
    lean = np.diag([0, .02, .2, .4, 4, 4]) * len(at) * 0.05  # height matters most; a veil over one side is not the sky's own doing
    w = np.ones(len(at))
    for _ in range(40):
        c = np.linalg.solve((A * w[:, None]).T @ A + lean, (A * w[:, None]).T @ v)
        r = v - A @ c
        w = np.where(r > 0, 1.0, 0.045) / np.maximum(np.abs(r), 0.02)
    lo, hi = np.percentile(A @ c, [0.5, 99.5])  # no guessing past what was seen
    return np.exp(np.clip(F @ c, lo, hi))


def _fill(a: np.ndarray, sky: np.ndarray) -> np.ndarray:
    s = 4
    small = cv2.resize(np.where(sky, a, 0).astype(np.float32), None, fx=1 / s, fy=1 / s, interpolation=cv2.INTER_AREA)
    w = cv2.resize(sky.astype(np.float32), None, fx=1 / s, fy=1 / s, interpolation=cv2.INTER_AREA)
    im = (np.clip(small / np.maximum(w, 1e-3), 0, 1) * 255).astype(np.uint8)
    im = cv2.inpaint(im, (w < 0.6).astype(np.uint8), 5, cv2.INPAINT_TELEA)
    soft = cv2.GaussianBlur(cv2.resize(im, a.shape[::-1], interpolation=cv2.INTER_CUBIC).astype(np.float32) / 255, (0, 0), 3)
    k = cv2.GaussianBlur(cv2.erode(sky.astype(np.float32), np.ones((3, 3), np.uint8)), (0, 0), 1.2)
    k = np.clip(k * 1.6 - 0.6, 0, 1)
    return a * k + soft * (1 - k)


def _paint(rgb: np.ndarray, sky: np.ndarray) -> np.ndarray:
    """The photo with its sky carried on softly behind whatever stands before it."""
    s = min(1, PAINT / rgb.shape[1])
    im = cv2.resize(rgb, None, fx=s, fy=s, interpolation=cv2.INTER_AREA) if s < 1 else rgb
    H, W = im.shape[:2]
    d = cv2.resize(cv2.distanceTransform(sky.astype(np.uint8), cv2.DIST_L2, 5), (W, H))
    w = np.clip((d - 3) / 4, 0, 1)[..., None]  # clear of the edge, where a phone draws a bright line
    pull = [(im.astype(np.float32) * w, w)]
    while min(pull[-1][1].shape[:2]) > 2:
        a, b = (cv2.pyrDown(v) for v in pull[-1])
        b = b.reshape(*a.shape[:2], 1)
        k = np.maximum(b, 1e-4) / np.minimum(np.maximum(b, 1e-4) * 4, 1)  # half covered is as good as covered, one level up
        pull.append((a / k, b / k))
    out = pull[-1][0] / np.maximum(pull[-1][1], 1e-4)
    for a, b in reversed(pull[:-1]):
        out = a + cv2.pyrUp(out, dstsize=a.shape[1::-1]) * (1 - np.minimum(b, 1))
    return np.clip(out, 0, 255).round().astype(np.uint8)


def _sort(glow: np.ndarray, sky: np.ndarray, el: np.ndarray, side: np.ndarray) -> str:
    """Tell small high dapples from large low heaps by the size of their detail, laid out flat as on the cloud's own floor."""
    N, reach = 700, 5.0  # heights of the cloud floor
    m = sky & (el > 9)
    if m.sum() < 2000:
        return "heap"
    r = 1 / np.tan(np.radians(el[m]))
    a = side[m]
    u, v = r * np.sin(a), r * np.cos(a)
    ok = (np.abs(u) < reach) & (v < 2 * reach)
    i = np.clip(((u[ok] + reach) / (2 * reach) * N).astype(int), 0, N - 1), np.clip((v[ok] / (2 * reach) * N).astype(int), 0, N - 1)
    n, s = np.zeros((N, N), np.float32), np.zeros((N, N), np.float32)
    np.add.at(n, i, 1)
    np.add.at(s, i, glow[m][ok].astype(np.float32))
    w = (n > 0).astype(np.float32)
    g, px = s / np.maximum(n, 1), N / (2 * reach)
    mean = _smooth(g, w, 0.35 * px)
    grain = np.abs(_smooth(g, w, 0.035 * px) - _smooth(g, w, 0.11 * px)) / np.maximum(mean, 1e-3)
    inside = (w > 0) & (mean > 0.25 * np.percentile(g[w > 0], 95))
    # heaps are ragged at their rims and smooth within; dapples are grainy all through
    return "flock" if inside.any() and np.median(grain[inside]) > 0.11 else "heap"


def of(w, fit, rgb: np.ndarray, sun: float, before: np.ndarray | None = None) -> Sky | None:
    """The sky of a photo whose camera has been found in world w. `rgb` has had its lens's bending taken out; `before` marks
    what stands in front of the sky, for whoever knows."""
    from . import sight
    seen, c = fit.debug.get("seen"), fit.camera
    if seen is None:
        return None
    far = f = None
    if fit.confidence in ("high", "medium"):
        half = c.hfov / 2 + 4
        f = sight.fan(w, c.position, c.yaw - half, c.yaw + half, 0.1, what="ground", start=90)
        far = f.az, f.skyline
    hole = seen.hole
    if before is not None:
        near = cv2.dilate(before.astype(np.uint8), np.ones((3, 3), np.uint8))
        hole = near > 0 if hole is None else (cv2.resize(near, hole.shape[::-1], interpolation=cv2.INTER_NEAREST) > 0) | hole
    sky = read(rgb, seen.sky_y, c, far=far, hole=hole, sun=sun)
    if sky is not None and f is not None:
        sky.air = _air(rgb, seen.sky_y, c, f)
    return sky


def _air(rgb: np.ndarray, line: np.ndarray, cam: Camera, f) -> float | None:
    """What a metre of air takes, from far ridges: their darkest places hold little light but the air's own, and the sky
    just over them shows what that comes to in the end."""
    W = len(line)
    H = round(rgb.shape[0] * W / rgb.shape[1])
    P = ((cv2.resize(rgb, (W, H), interpolation=cv2.INTER_AREA)[..., 1].astype(np.float32) + 0.5) / 255.5) ** 2.2
    a, e, d = np.radians(f.az), np.radians(f.skyline), f.skyline_distance()
    way = np.column_stack([np.sin(a) * np.cos(e), np.sin(e), -np.cos(a) * np.cos(e)])
    px, deep = cam.scaled(W).project(cam.position + way * 1e5)
    out = []
    for (x, y), D, z in zip(px, d, deep):
        i, j = int(x), int(y)
        if z <= 0 or not (0 <= i < W and 30 < j < H - 30) or not 4000 < D < 70000 or not line[i] > y + 14:
            continue  # only where the ridge itself shows, over any trees before it
        over, under = np.median(P[j - 20:j - 8, i]), np.percentile(P[j + 6:min(j + 22, int(line[i]) - 3), i], 15)
        out.append((min(under / max(over, 1e-3), 0.95), D))
    if len(out) < 40:
        return None
    veil, D = np.array(out).T
    return float(np.median(-np.log(1 - 0.8 * veil) / D))  # a phone lifts its shadows, and no shade is quite black


def read(rgb: np.ndarray, line: np.ndarray, cam: Camera, far: tuple[np.ndarray, np.ndarray] | None = None, hole: np.ndarray | None = None, sun: float = 40) -> Sky | None:
    """`line` is the skyline's row in each column (NaN for none), `far` the land's own skyline by bearing and height in
    degrees, `sun` how high the sun stood. None for a dark or reddened sky, or too little of one."""
    H0, W0 = rgb.shape[:2]
    H = round(H0 * WIDE / W0)
    im = cv2.resize(rgb, (WIDE, H), interpolation=cv2.INTER_AREA if W0 > WIDE else cv2.INTER_LINEAR)
    top = np.interp(np.linspace(0, len(line) - 1, WIDE), np.arange(len(line)), np.nan_to_num(line, nan=0)) * WIDE / len(line)
    P = ((im.astype(np.float32) + 0.5) / 255.5) ** 2.2
    lum = P @ np.array([.3, .6, .1], np.float32)
    sky = np.arange(H)[:, None] < (top - 4)[None]
    if hole is not None:
        sky &= cv2.resize(hole.astype(np.uint8), (WIDE, H)) == 0
    if sun < 2 or sky.mean() < 0.05 or np.median(lum[sky]) < 0.03 or np.median((P[..., 2] - P[..., 0])[sky]) < -0.02:
        return None
    k = cam.scaled(WIDE)
    k.k1 = 0.0
    u, v = np.meshgrid(np.arange(WIDE) + 0.5, np.arange(H) + 0.5)
    d = k.rays(np.column_stack([u.ravel(), v.ravel()]))
    el = np.degrees(np.arcsin(np.clip(d[:, 1], -1, 1))).reshape(H, WIDE).astype(np.float32)
    yaw = np.radians(cam.yaw)
    side = np.arctan2(d[:, 0] * np.cos(yaw) + d[:, 2] * np.sin(yaw), d[:, 0] * np.sin(yaw) - d[:, 2] * np.cos(yaw)).reshape(H, WIDE).astype(np.float32)
    sky &= el > 0.2
    if far is not None:
        land = np.interp(np.degrees(side) + cam.yaw, *far).astype(np.float32) + 0.25
        low = ~sky & (el > land) & (lum > 0.55 * np.percentile(lum[sky], 30))  # sky under a branch, a beam or an arch
        sky = (sky & (el > land)) | low
        if hole is not None:
            sky &= cv2.resize(hole.astype(np.uint8), (WIDE, H)) == 0
        if sky.mean() < 0.05:
            return None
    # a mast, a leaf, a mirror: darker than any day's sky, or of a colour it never has
    mid = np.percentile(lum[sky], 40)
    odd = (lum < 0.3 * mid) | (P[..., 1] > 1.06 * np.maximum(P[..., 2], P[..., 0])) | (P[..., 0] > 1.35 * P[..., 2])
    odd = cv2.dilate(cv2.morphologyEx(odd.astype(np.uint8), cv2.MORPH_OPEN, np.ones((2, 2), np.uint8)), np.ones((15, 15), np.uint8)) > 0  # and the glow a phone draws round it
    sky &= ~odd
    if sky.mean() < 0.05:
        return None

    # cloud is white: it adds the same to every colour, so the gap between blue and red is what is left of the sky behind
    blue = cv2.GaussianBlur(P[..., 2] - P[..., 0], (0, 0), 0.8)
    open_ = _clear(blue, sky, el, side)
    if open_ is None or np.median(open_[sky]) < 0.035:
        cloud = np.ones_like(lum)
        shut = True
    else:
        cloud = np.clip((1 - blue / open_ - 0.11) / 0.74, 0, 1)
        shut = False
    w = sky.astype(np.float32)
    if not shut:
        cloud = np.clip(_follow(cloud.astype(np.float32), np.sqrt(lum), w), 0, 1)
    bright = lum
    held = w * cloud
    if held.sum() > 200:
        lo, hi = np.percentile(bright[(cloud > 0.5) & sky], [3, 96]) if ((cloud > 0.5) & sky).sum() > 200 else (0, 1)
        light = np.clip((bright - lo) / max(hi - lo, 0.12), 0, 1) * 0.85 + 0.15
        thin = np.clip((cloud - 0.25) / 0.45, 0, 1)  # what shows through thin cloud says nothing of its own light, which is always bright
        light = light * thin + 0.9 * (1 - thin)
    else:
        light = np.full_like(lum, 0.8)
    # what stands before the sky is filled from round it, and trusted less the further that had to be carried
    light = _fill(np.where(cloud > 0.15, light, _smooth(light, np.maximum(held, 1e-4), 5)), sky)
    cloud = _fill(cloud, sky)
    known = np.exp(-np.maximum(cv2.distanceTransform((~sky).astype(np.uint8), cv2.DIST_L2, 5) - 0.04 * WIDE, 0) / (0.07 * WIDE)).astype(np.float32)

    sure = sky & (el > 3)
    if sure.sum() < 500:
        sure = sky
    cover = float(np.clip((cloud[sure] - 0.38) / 0.3, 0, 1).mean())
    high = float(np.clip(((cloud > 0.08) & (cloud < 0.55))[sure].mean() * 1.2, 0, 1))
    if shut or cover > 0.93:
        kind = "sheet"
    elif cover < 0.03 and high > 0.1:
        kind = "veil"
    elif cover < 0.12:
        kind = "heap"
    else:
        kind = _sort(cloud * lum, sky, el, side)
    return Sky(kind, cover, high, cloud, light, known, _paint(rgb, sky))
