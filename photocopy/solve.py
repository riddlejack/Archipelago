"""Work out exactly where a photo was taken from and how the camera was held, by lining it up with the world.

Three passes. The photo's skyline is matched against the skyline the terrain gives in every direction; then ridges,
tree tops, shores, kerbs and roof lines are slid onto the photo's own edges, letting the camera move a little; and any
points somebody has matched by eye (`pins`) hold it in place. The answer comes with the error left over in pixels.
"""

from __future__ import annotations

import math
from dataclasses import dataclass, field, replace

import cv2
import numpy as np
from . import nd as ndimage
from scipy.optimize import least_squares

from . import sight
from .camera import Camera, rotation

WORK = 1600  # the long side, in pixels, everything is measured at


@dataclass
class Fit:
    camera: Camera
    method: str  # exif | given | skyline | edges | corners | coast | pins
    rms_px: float | None = None  # at WORK pixels on the long side
    median_px: float | None = None
    points: int = 0
    explained: float = 0.0  # share of the photo's skyline the world accounts for
    horizon: float = 0.0  # share of the world's far skyline, as seen from here, that the photo has an edge along
    cover_px: float | None = None  # how far the world's outlines and the photo's lie apart, where the spot had to be searched for
    lead_px: float = 0.0  # and how much worse the best other direction does
    street: float | None = None  # among houses: the share of the roof lines in sight that the photo has an edge along
    margin: float = 0.0  # how much better than the best other direction, 0..1
    moved_m: float = 0.0
    survey_m: float | None = None  # how far apart the ground was measured where the camera stands
    settled: bool = False  # something near by was pinned
    agreed: float = 0.0  # where the given spot was the thing in the picture: the share of the best readings that have it taken from the same side
    notes: list[str] = field(default_factory=list)
    debug: dict = field(default_factory=dict)

    @property
    def rough_ground(self) -> bool:
        """Mountains can line up to a pixel while the eye is metres too high or low: only near things tell, and there the survey is a blur."""
        return (self.survey_m or 0) > 5 and not self.settled

    @property
    def confidence(self) -> str:
        c = self._lines_up()
        return "medium" if c == "high" and self.rough_ground else c

    def _lines_up(self) -> str:
        if self.method == "pins":
            # three pins fit almost any camera: one that leans over to reach them is not to be believed
            return "high" if (self.rms_px or 99) < 6 and (self.points > 4 or abs(self.camera.roll) < 4) else "medium" if (self.rms_px or 99) < 15 else "low"
        if self.method == "exif":
            return "none"
        if self.method in ("given", "corners"):
            return "medium"
        if self.method == "about":
            return "medium" if self.agreed >= 0.6 else "low"
        if self.method == "coast":
            return "high" if self.median_px < 8 and self.margin > 0.2 else "medium"
        if self.cover_px is not None and _covered(self.cover_px, self.lead_px):
            return "medium"  # the right place and direction; how the near ground lies is only as good as the survey
        if self.horizon > 0.62 and self.margin > 0.03 or self.explained > 0.30 and self.margin > 0.08:
            return "high"
        return "medium" if self.horizon > 0.45 and self.margin > 0.02 or self.explained > 0.18 and self.margin > 0.04 else "low"

    def dict(self) -> dict:
        return dict(method=self.method, confidence=self.confidence, median_px=_r(self.median_px), rms_px=_r(self.rms_px), at_px=WORK, points=self.points,
                    explained=round(self.explained, 3), horizon=round(self.horizon, 3), street=_r(self.street), cover_px=_r(self.cover_px), lead_px=_r(self.lead_px), margin=round(self.margin, 3), moved_m=round(self.moved_m, 1), survey_m=_r(self.survey_m), notes=self.notes)


def spacing(world, x: float, z: float) -> float | None:
    """Metres between the samples the ground at a point was measured by; None if nothing says."""
    if (world.data.get("scans") or [None])[0] is not None:
        return 1.0
    n = (world.data.get("native") or [None])[0]
    return None if n is None else float(world.grids[0].sample(np.asarray(n, np.float32), x, z))


def _r(v):
    return None if v is None else round(float(v), 2)


# ------------------------------------------------------------------------------------------------ reading the photo

@dataclass
class Seen:
    """The photo as the solver sees it."""
    rgb: np.ndarray
    gx: np.ndarray
    gy: np.ndarray
    sky_y: np.ndarray  # the skyline's row in each column, NaN where there is none
    sky_w: np.ndarray  # how sure, 0..1
    hole: np.ndarray  # people and the like, not the place


def look(image: np.ndarray, sky: np.ndarray | None = None, ignore: np.ndarray | None = None) -> Seen:
    """`sky` is an optional ready-made mask of sky; `ignore` marks people and other things that are not the place."""
    h, w = image.shape[:2]
    s = WORK / max(h, w)
    im = cv2.resize(image, (round(w * s), round(h * s)), interpolation=cv2.INTER_AREA if s < 1 else cv2.INTER_LINEAR)
    H, W = im.shape[:2]
    lab = cv2.cvtColor(im, cv2.COLOR_RGB2LAB).astype(np.float32)
    g = cv2.GaussianBlur(lab, (0, 0), 1.2)
    gx, gy = cv2.Sobel(g, cv2.CV_32F, 1, 0, scale=1 / 8), cv2.Sobel(g, cv2.CV_32F, 0, 1, scale=1 / 8)
    c = (gx**2 + gy**2).argmax(2)[..., None]  # the channel that changes most
    gx, gy = np.take_along_axis(gx, c, 2)[..., 0], np.take_along_axis(gy, c, 2)[..., 0]
    # a tree's thousand leaf edges should not shout down one clean ridge
    m = np.hypot(gx, gy)
    local = np.sqrt(np.maximum(cv2.blur(m * m, (31, 31)), 0)) + 1.0
    gx, gy = gx / local, gy / local
    if ignore is not None:
        hole = cv2.dilate(cv2.resize(ignore.astype(np.uint8), (W, H)), np.ones((7, 7), np.uint8)) > 0
        gx[hole] = gy[hole] = 0
    else:
        hole = np.zeros((H, W), bool)
    y, conf = skyline(im, None if sky is None else cv2.resize(sky.astype(np.uint8), (W, H)) > 0)
    x = np.arange(W)
    inside = np.isfinite(y)
    bad = inside & hole[np.clip(np.nan_to_num(y).astype(int), 0, H - 1), x]
    y[bad], conf[bad] = np.nan, 0
    return Seen(im, gx, gy, y, conf, hole)


def _mixture(X: np.ndarray, rng, k: int = 5):
    """A small colour model: k soft blobs fitted to X. Returns the log density of new samples."""
    mu = X[rng.choice(len(X), k, replace=False)].astype(np.float64)
    var, pi = np.tile(X.var(0) + 4, (k, 1)), np.full(k, 1 / k)

    def parts(Y):
        return np.stack([np.log(p + 1e-9) - 0.5 * (np.log(v).sum() + ((Y - m) ** 2 / v).sum(1)) for m, v, p in zip(mu, var, pi)])

    for _ in range(18):
        e = parts(X)
        q = np.exp(e - e.max(0))
        q /= q.sum(0)
        n = q.sum(1) + 1e-6
        mu = (q @ X) / n[:, None]
        var = np.stack([(q[j][:, None] * (X - mu[j]) ** 2).sum(0) / n[j] for j in range(k)]) + 2.0
        pi = n / n.sum()

    def density(Y):
        e = parts(Y)
        top = e.max(0)
        return top + np.log(np.exp(e - top).sum(0))
    return density


def skyline(im: np.ndarray, mask: np.ndarray | None = None) -> tuple[np.ndarray, np.ndarray]:
    """Where sky meets everything else, column by column: two colour models, refitted as the line settles."""
    H, W = im.shape[:2]
    k = 4
    small = cv2.resize(im, (W // k, H // k), interpolation=cv2.INTER_AREA)
    h, w = small.shape[:2]
    if mask is not None:
        m = cv2.resize(mask.astype(np.uint8), (w, h)) > 0
        y = np.where(m.any(0), h - 1 - m[::-1].argmax(0), np.nan).astype(float)
        y[(y >= h - 2)] = np.nan
        conf = np.isfinite(y).astype(float)
    else:
        lab = cv2.cvtColor(small, cv2.COLOR_RGB2LAB).astype(np.float32)
        L = lab[..., 0]
        rough = np.sqrt(np.maximum(cv2.blur(L * L, (7, 7)) - cv2.blur(L, (7, 7)) ** 2, 0))
        up = cv2.Sobel(cv2.GaussianBlur(lab, (0, 0), 1.0), cv2.CV_32F, 0, 1, scale=1 / 8)
        edge = np.sqrt((up**2).sum(2))
        F = np.dstack([lab, np.log1p(rough) * 18]).reshape(-1, 4)
        rows = np.repeat(np.arange(h), w).reshape(h, w)
        line = np.full(w, h * 0.38)
        rng = np.random.default_rng(0)
        for it in range(5):
            gap = h * (0.10 if it == 0 else 0.02)
            A, B = (rows < line - gap).ravel(), (rows > line + gap).ravel()
            ll = []
            for q in (A, B):
                i = np.nonzero(q)[0]
                if len(i) < 200:
                    return np.full(W, np.nan), np.zeros(W)
                i = rng.choice(i, min(len(i), 6000), replace=False)
                ll.append(_mixture(F[i], rng)(F))
            r = np.clip(ll[1] - ll[0], -6, 6).reshape(h, w)  # above zero where it looks like ground
            # sky above the line, ground below it, an edge on it, and no needless jumps
            cost = np.cumsum(r, 0) + np.cumsum((-r)[::-1], 0)[::-1] - (-r)
            cost = cost / 6 - 5.0 * np.minimum(edge / 6, 1)
            jump = np.minimum(np.abs(np.arange(-12, 13)) * 0.45, 4)
            D, back = np.empty((w, h)), np.zeros((w, h), np.int16)
            D[0] = cost[:, 0]
            for x in range(1, w):
                P = np.pad(D[x - 1], 12, constant_values=1e9)
                V = np.lib.stride_tricks.sliding_window_view(P, 25) + jump
                b = V.argmin(1)
                back[x] = b - 12
                D[x] = V[np.arange(h), b] + cost[:, x]
            y = np.empty(w)
            y[-1] = D[-1].argmin()
            for x in range(w - 1, 0, -1):
                y[x - 1] = y[x] + back[x, int(y[x])]
            if np.abs(y - line).mean() < 0.4:
                line = y
                break
            line = y
        y = line.copy()
        n = max(4, h // 14)
        above = np.array([r[max(0, int(v) - n):max(1, int(v)), x].mean() for x, v in enumerate(y)])
        below = np.array([r[int(v) + 1:int(v) + 1 + n, x].mean() if v < h - 3 else 0 for x, v in enumerate(y)])
        conf = np.clip((below - above) / 6, 0, 1) * np.clip(edge[np.clip(y.astype(int), 0, h - 1), np.arange(w)] / 5, 0.15, 1)
        y[(y < 3) | (y > h - 4)] = np.nan
        conf[~np.isfinite(y)] = 0
    # settle on the strongest step at full size
    full = np.interp(np.arange(W), (np.arange(w) + 0.5) * k - 0.5, np.nan_to_num(y, nan=-1)) * k + k / 2
    gone = np.interp(np.arange(W), (np.arange(w) + 0.5) * k - 0.5, (~np.isfinite(y)).astype(float)) > 0.01
    g = cv2.GaussianBlur(cv2.cvtColor(im, cv2.COLOR_RGB2LAB).astype(np.float32), (0, 0), 0.8)
    e = np.sqrt((cv2.Sobel(g, cv2.CV_32F, 0, 1, scale=1 / 8) ** 2).sum(2))
    off = np.arange(-6, 7)
    r = np.clip(np.rint(full)[None] + off[:, None], 0, H - 1).astype(int)
    b = (e[r, np.arange(W)] * np.exp(-((off / 5.0) ** 2))[:, None]).argmax(0)
    full = np.where(gone, np.nan, r[b, np.arange(W)] + 0.5)
    return full, np.where(gone, 0, np.interp(np.arange(W), (np.arange(w) + 0.5) * k - 0.5, conf))


# ------------------------------------------------------------------------------------------------ which way

def outlines(seen: Seen, az: np.ndarray, sky: np.ndarray, f: list[float], cx: float, cy: float, count: int = 10) -> list[dict]:
    """Every direction again, this time by the shape of the whole outline of the photo's sky; best first.

    Where `bearings` wants a jagged ridge, this can use a coast: the level sea gives the tilt and the roll, and where
    the land rises out of it gives the direction. It believes the outline, so it is only as good as that."""
    H, W = seen.rgb.shape[:2]
    x = np.arange(2, W, 4)
    x = x[np.isfinite(seen.sky_y[x]) & (seen.sky_w[x] > 0.2) & (seen.sky_y[x] > 4) & ~seen.hole[np.clip(np.nan_to_num(seen.sky_y[x]).astype(int), 0, H - 1), x]]
    if len(x) < W / 16:
        return []
    y = seen.sky_y[x].astype(float)
    A, S = np.concatenate([az - 360, az, az + 360]), np.tile(sky, 3)
    yaws = np.arange(0, 360, 0.25)
    out = []
    for foc in f:
        u, v = (x - cx) / foc, (cy - y) / foc
        off = np.degrees(np.arctan(u))
        e = np.tan(np.radians(np.interp((yaws[:, None] + off) % 360, A, S))) * np.hypot(1, u)  # height on the picture, level camera
        d, w = v - e, np.ones((len(yaws), len(x)))
        a = np.median(d, 1)
        b = np.zeros(len(yaws))
        # what is left is a tilt (a) and a roll (b): a line through the differences that the crowd agrees on
        for t in (0.06, 0.03, 0.015, 0.008, 0.008, 0.008):
            r = d - a[:, None] - b[:, None] * u
            w = 1 / (1 + (r / t) ** 2) ** 2
            sw, su, sd = w.sum(1) + 3, (w * u).sum(1), (w * d).sum(1) + 3 * a
            suu, sud = (w * u * u).sum(1) + 0.3, (w * u * d).sum(1)
            q = sw * suu - su**2
            a, b = (suu * sd - su * sud) / q, np.clip((sw * sud - su * sd) / q, -0.09, 0.09)
        r = np.abs(d - a[:, None] - b[:, None] * u)
        on = 1 / (1 + (r * foc / 5) ** 2)
        # a level line fits a level line anywhere at sea: matching what is not level counts for more
        bent = np.abs(e - np.median(e, 1, keepdims=True)) > 0.006
        score = on.mean(1) * 0.5 + (on * bent).sum(1) / (bent.sum(1) + 0.15 * len(x)) * 0.5
        for i in np.argsort(-score)[:60]:
            out.append(dict(yaw=float(yaws[i]), pitch=float(-np.degrees(np.arctan(a[i]))), roll=float(np.degrees(np.arctan(b[i]))), f=foc, score=float(score[i])))
    out.sort(key=lambda o: -o["score"])
    keep = []
    for o in out:
        if all(abs((o["yaw"] - q["yaw"] + 180) % 360 - 180) > 1.5 or abs(math.log(o["f"] / q["f"])) > 0.12 for q in keep):
            keep.append(o)
        if len(keep) >= count:
            break
    return keep


@dataclass
class Hulls:
    """The photo's outlines as the depth network has them, at half size: where one thing ends in front of another, and
    nothing of waves, shadows or paint."""
    edge: np.ndarray
    top: np.ndarray  # those against the sky
    dist: tuple[np.ndarray, np.ndarray]  # from every pixel to the nearest one against the sky, and to the nearest of the others
    hole: np.ndarray


FAR_OFF = 30.0  # half pixels; being further out than this is no worse


def _covered(px: float, lead: float) -> bool:
    """Whether outlines this many pixels apart (at WORK size) all over the photo are the same place, seeing how much worse the next direction does."""
    return px < 21 and lead > 6 or px < 27 and lead > 10


def hulls(seen: Seen, near: np.ndarray) -> Hulls:
    from . import unfold
    h, w = seen.rgb.shape[0] // 2, seen.rgb.shape[1] // 2
    a = np.log(np.maximum(near, 0.012 * np.percentile(near, 99))).astype(np.float32)
    a = cv2.GaussianBlur(cv2.resize(a, (w, h), interpolation=cv2.INTER_CUBIC), (0, 0), 1)
    m = np.hypot(cv2.Sobel(a, cv2.CV_32F, 1, 0, scale=1 / 8), cv2.Sobel(a, cv2.CV_32F, 0, 1, scale=1 / 8))
    sky = cv2.resize(unfold.heavens(None, near).astype(np.uint8), (w, h))
    hole = cv2.dilate(cv2.resize(seen.hole.astype(np.uint8), (w, h)), np.ones((9, 9), np.uint8)) > 0
    e = ((m > 0.12) & (m >= 0.8 * cv2.dilate(m, np.ones((3, 3))))) | (rim := cv2.morphologyEx(sky, cv2.MORPH_GRADIENT, np.ones((2, 2), np.uint8)) > 0)
    e &= ~hole
    top = cv2.dilate(rim.astype(np.uint8), np.ones((7, 7), np.uint8)) > 0
    return Hulls(e, top, (_off(e & top), _off(e & ~top)), hole)


def solid(seen: Seen, near: np.ndarray) -> Seen:
    """The photo with only the edges the depth network has, for `refine` to slide on: no waves, shadows or paint."""
    H, W = seen.rgb.shape[:2]
    a = np.log(np.maximum(near, 0.012 * np.percentile(near, 99))).astype(np.float32)
    a = cv2.GaussianBlur(cv2.resize(a, (W, H), interpolation=cv2.INTER_CUBIC), (0, 0), 1.5)
    gx, gy = cv2.Sobel(a, cv2.CV_32F, 1, 0, scale=1 / 8), cv2.Sobel(a, cv2.CV_32F, 0, 1, scale=1 / 8)
    m = np.hypot(gx, gy)
    local = np.sqrt(np.maximum(cv2.blur(m * m, (61, 61)), 0)) + 0.004
    gx, gy = gx / local, gy / local
    gx[seen.hole] = gy[seen.hole] = 0
    return replace(seen, gx=gx, gy=gy)


def _off(e: np.ndarray) -> np.ndarray:
    """How far each pixel is from the nearest set one, up to FAR_OFF."""
    return np.minimum(cv2.distanceTransform((~e).astype(np.uint8), cv2.DIST_L2, 3), FAR_OFF) if e.any() else np.full(e.shape, FAR_OFF, np.float32)


def _dry(world, L):
    """Without the ridges that a coarse grid makes out on open water."""
    wet, P = world.data.get("wet") or {}, L.P
    out, todo = np.zeros(len(P), bool), L.kind != 0
    for r, g in enumerate(world.grids):
        i = todo & g.contains(P[:, 0], P[:, 2], g.cell)
        if wet.get(r) is not None and i.any():
            out[i] = g.sample(wet[r].astype(np.float32), P[i, 0], P[i, 2]) > 0.5
        todo &= ~i
    return L.take(np.nonzero(~out)[0]) if out.any() else L


def cover(world, U: Hulls, c: Camera, fine: bool = True) -> tuple[float, Camera]:
    """How far the world's outlines from here lie from the photo's and the photo's from the world's, in half pixels at WORK
    size, with the skyline and what stands below it counting alike: any direction can be made to fit a plain horizon.
    Also the camera turned by the few pixels that suit it best."""
    h, w = U.edge.shape
    half = math.degrees(math.atan(w / c.f)) + 4
    L = _dry(world, sight.silhouettes(sight.fan(world, c.position, c.yaw - half, c.yaw + half, max(0.1, half / 110) * (1 if fine else 2), far=30000)))
    uv, d = c.project(L.P)
    uv, k = uv[d > 0.5] / 2 - 0.5, np.minimum(L.kind[d > 0.5], 1)
    best = None
    for dx in range(-24, 25, 6):
        for dy in range(-24, 25, 6):
            x, y = np.rint(uv[:, 0] + dx).astype(int), np.rint(uv[:, 1] + dy).astype(int)
            i = (x >= 0) & (x < w) & (y >= 0) & (y < h)
            i[i] = ~U.hole[y[i], x[i]]
            parts = [(x[i & (k == q)], y[i & (k == q)]) for q in (0, 1)]
            if len(parts[0][0]) < 40:
                continue
            v = [float(U.dist[q][b, a].mean()) if len(a) else 0.0 for q, (a, b) in enumerate(parts)]
            v = sum(v) + 0.15 * math.hypot(dx, dy)
            if best is None or v < best[0]:
                best = (v, dx, dy, parts)
    if best is None:
        return FAR_OFF, c
    v, dx, dy, parts = best
    for (a, b), e in zip(parts, (U.edge & U.top, U.edge & ~U.top)):
        M = np.zeros((h, w), bool)
        M[b, a] = True
        v += float(_off(M)[e].mean()) if e.any() else 0.0
    return v / 4, replace(c, yaw=c.yaw - math.degrees(2 * dx / c.f), pitch=c.pitch + math.degrees(2 * dy / c.f))


def stand(world, U: Hulls, c: Camera, accuracy: float, eye: float) -> tuple[float, Camera]:
    """Try spots all round the given one, and then more closely round the best: where do the outlines of the place cover the photo's?"""
    from concurrent.futures import ThreadPoolExecutor
    x0, z0 = c.x, c.z

    def at(q, fine=True):
        base, x, z = q
        v, b = cover(world, U, replace(base, x=x, z=z, y=world.footing(x, z) + eye), fine)
        return v + ((x - x0) ** 2 + (z - z0) ** 2) / accuracy**2, b

    step = max(accuracy / 5, 1.5)
    n = math.ceil(1.4 * accuracy / step)
    spots = [(c, x0 + i * step, z0 + j * step) for i in range(-n, n + 1) for j in range(-n, n + 1) if math.hypot(i, j) <= n]
    with ThreadPoolExecutor(4) as ex:
        first = sorted(ex.map(lambda q: at(q, False), spots), key=lambda q: q[0])[:3]
        if step > 2:
            first += ex.map(at, [(b, b.x + i * step / 3, b.z + j * step / 3) for _, b in first for i in range(-1, 2) for j in range(-1, 2) if i or j])
    return min(first, key=lambda q: q[0])


def far_and_near(world, seen: Seen, near: np.ndarray, f: list[float], at: tuple[float, float], accuracy: float, eyes: list[float], count: int = 6, bearing: float | None = None,
                 spots: list[tuple] | None = None, toward: np.ndarray | None = None) -> list[dict]:
    """Every direction, tilt and spot, by one question: is what looks near in the photo near from there, and what looks far, far?
    A picture forty pixels wide is enough to ask it, so it can be asked a million times. It does not need a skyline: along a
    street, or on a beach, it is what tells one way from another. With `toward`, only those of the `spots` and directions that have that point well inside
    the picture, and the best few of all of them however near each other's bearings are."""
    H, W = seen.rgb.shape[:2]
    k = (40, max(8, round(40 * H / W))) if W > H else (max(8, round(40 * W / H)), 40)
    ok = cv2.resize(seen.hole.astype(np.float32), k, interpolation=cv2.INTER_AREA).ravel() < 0.3
    a = np.sqrt(np.clip(cv2.resize(near, k, interpolation=cv2.INTER_AREA).ravel() / max(float(np.percentile(near, 98)), 1e-9), 0, 1.7))[ok]
    if ok.sum() < 60 or a.std() < 1e-3:
        return []
    a = (a - a.mean()) / a.std()
    u, v = np.meshgrid((np.arange(k[0]) + 0.5) / k[0] * W - W / 2, (np.arange(k[1]) + 0.5) / k[1] * H - H / 2)
    u, v = u.ravel()[ok], v.ravel()[ok]
    E = np.arange(-60, 60, 0.5)
    ways = np.arange(0, 360, 3.0)
    rays = []
    for ff in f:
        for p in range(-20, 21, 4):
            c, s = math.cos(math.radians(p)), math.sin(math.radians(p))
            x, y, z = u / ff, -v / ff * c + s, c + v / ff * s
            az, el = np.degrees(np.arctan2(x, z)), np.degrees(np.arctan2(y, np.hypot(x, z)))
            rays.append((ff, p, (np.round(az[None] + ways[:, None]).astype(int)) % 360, np.clip(((el + 60) / 0.5).astype(int), 0, len(E) - 1)))
    step = max(accuracy / 3, 1.5)
    n = int(1.2 * accuracy / step)

    def one(q):
        x, z, eye = q
        F = sight.fan(world, np.array([x, world.footing(x, z) + eye, z]), 0, 359.5, 1.0, far=20000)
        run = np.maximum.accumulate(F.elev, 1)
        over = 1 / np.append(F.d, np.inf)
        T = np.sqrt(np.minimum(np.stack([over[np.searchsorted(e, E)] for e in run]) * np.cos(np.radians(E)), 0.4)).astype(np.float32)
        out = []
        for ff, p, i, j in rays:
            g = T[i, j[None]]
            g = g - g.mean(1, keepdims=True)
            r = (g @ a) / len(a) / np.maximum(g.std(1), 1e-3)
            if toward is not None:
                r = np.where(np.abs((ways - math.degrees(math.atan2(toward[0] - x, z - toward[1])) + 180) % 360 - 180) < 0.8 * math.degrees(math.atan(W / 2 / ff)), r, -1)
            for b in np.argsort(-r)[:3]:
                out.append(dict(yaw=float(ways[b]), pitch=float(p), roll=0.0, f=ff, score=float(r[b]), x=x, z=z, eye=eye))
        return out

    from concurrent.futures import ThreadPoolExecutor
    spots = [(x, z, e) for x, z in spots for e in eyes] if spots is not None else [(at[0] + i * step, at[1] + j * step, e) for i in range(-n, n + 1) for j in range(-n, n + 1) if math.hypot(i, j) <= n for e in eyes]
    with ThreadPoolExecutor(4) as ex:
        got = [b for q in ex.map(one, spots) for b in q]
    doubt = lambda b: 0 if bearing is None or abs((b["yaw"] - bearing + 180) % 360 - 180) < 40 else 0.1  # a compass can be wrong, but seldom is
    got.sort(key=lambda b: doubt(b) - b["score"])
    best = []
    for b in got:
        if all(abs((b["yaw"] - q["yaw"] + 180) % 360 - 180) > 7 or toward is not None and (math.hypot(b["x"] - q["x"], b["z"] - q["z"]) > 20 or b["f"] != q["f"]) for q in best):
            best.append(b)
            if len(best) == count:
                break
    return best


def about(world, image: np.ndarray, *, near: np.ndarray, likely, at: tuple[float, float], vfov: float, fov_known: bool, eye: float = 1.6, reach: float = 420.0,
          sky: np.ndarray | None = None, ignore: np.ndarray | None = None, log=lambda *_: None) -> Fit | None:
    """The camera, where the spot given is not the photographer's but that of the thing in the picture: people write down where the lighthouse is, and so do
    maps and sites that lost the photo's own record. Every open spot round about that has the thing in sight is asked, looking toward it."""
    from concurrent.futures import ThreadPoolExecutor

    from . import match
    h, w = image.shape[:2]
    W, H = round(w * WORK / max(h, w)), round(h * WORK / max(h, w))
    seen = look(image, sky, ignore)
    t = np.arange(-12, 13, 2.0)
    x, z = (v.ravel() for v in np.meshgrid(t, t))
    y = world.height(x + at[0], z + at[1], "top")
    i = int(y.argmax())
    top = np.array([x[i] + at[0], y[i], z[i] + at[1]])
    spots = _facing(world, top, reach, eye)
    if len(spots) < 5:
        return None
    f0 = H / 2 / math.tan(math.radians(vfov) / 2)
    fs = [f0] if fov_known else [f0 * k for k in (0.65, 0.85, 1.1, 1.45, 1.9)]
    some = far_and_near(world, seen, near, fs, at, reach, [eye], 40, spots=spots, toward=top[[0, 2]])
    said = match.table(image, 64, likely, ignore) if likely is not None else None
    U, loose = hulls(seen, near), dict(yaw=6.0, pitch=4.0, roll=1.5, f=0.03 if fov_known else 0.2, x=12.0, y=1.0, z=12.0)

    def weigh(c: Camera) -> dict:
        L = _outline(world, c, math.degrees(math.atan(W / 2 / c.f)) + 6, 0.06)
        got = dict(camera=c, agree=agreement(seen, c, L), horizon=horizon(seen, c, world), depth=depths(world, seen, c, near), cover=cover(world, U, c)[0], kinds=match.agree(world, c, said) if said else 0.0)
        return dict(got, worth=got["agree"] + 0.5 * got["horizon"] + 0.8 * got["depth"] + 0.4 * got["kinds"] - got["cover"] / 40)

    def eased(some: list[Camera], sigma: dict, rounds: int, many: int) -> list[dict]:
        """Each slid until the outlines lie on each other as well as they will from there; the few that then lie best are looked at with care."""
        with ThreadPoolExecutor(4) as ex:
            slid = list(ex.map(lambda c: (c := _drape(world, U, c, sigma, rounds), cover(world, U, c, False)[0]), some))
        return [weigh(c) for c, _ in sorted(slid, key=lambda q: q[1])[:many]]

    alike = lambda c, q, far, turn: math.hypot(c.x - q.x, c.z - q.z) < far and abs((c.yaw - q.yaw + 180) % 360 - 180) < turn
    tried = eased([Camera(W, H, b["x"], world.footing(b["x"], b["z"]) + b["eye"], b["z"], b["yaw"], b["pitch"], b["roll"], b["f"], W / 2, H / 2) for b in some], loose, 6, 12)
    tried.sort(key=lambda b: -b["worth"])
    agreed = float(np.mean([alike(b["camera"], tried[0]["camera"], 70, 22) for b in tried[:8]]))  # chance matches lie all round the place, true ones side by side
    for step in (6.0, 2.5):  # and closer and closer round the likeliest
        starts = []
        for b in tried:
            if len(starts) < 3 and not any(alike(b["camera"], c, 6, 4) for c in starts):
                starts.append(b["camera"])
        some = [replace(c, x=c.x + i * step, z=c.z + j * step, y=world.footing(c.x + i * step, c.z + j * step) + eye) for c in starts for i in (-1, 0, 1) for j in (-1, 0, 1) if i or j]
        tried = sorted(tried + eased(some, dict(loose, yaw=2.0, pitch=2.0, x=step / 2, z=step / 2, y=0.5), 4, 6), key=lambda b: -b["worth"])
    b = tried[0]
    c = b["camera"]
    # (depth and kinds alone fit many a field with a few trees in it: some of the lines of the picture itself have to lie on the world's)
    fit = Fit(c, "about", explained=b["agree"], horizon=b["horizon"], cover_px=2 * b["cover"], agreed=agreed if b["depth"] > 0.75 and (said is None or b["kinds"] > 0.5) and b["agree"] + b["horizon"] > 0.15 else 0.0, moved_m=math.hypot(c.x - at[0], c.z - at[1]), survey_m=spacing(world, c.x, c.z))
    L = lambda c: _outline(world, c, math.degrees(math.atan(W / 2 / c.f)) + 4, 0.05)
    fit.camera, info = refine(seen, c, L, dict(yaw=0.6, pitch=0.6, roll=0.6, f=0.02), c.position, 8, sky_only=False, rounds=3)
    r = np.abs(info["residual"])
    fit.points, fit.median_px = len(r), float(np.median(r)) if len(r) else None
    fit.debug.update(seen=seen, lines=L, tried=tried)
    log(f"taken from {fit.moved_m:.0f} m off, looking {c.yaw % 360:.0f}°: {agreed:.0%} of the best readings agree on that")
    return fit


def _facing(world, top: np.ndarray, reach: float, eye: float, most: int = 260) -> list[tuple[float, float]]:
    """Open, dry and fairly level spots round a thing from which its top is in sight, nearer ones closer together."""
    r = np.geomspace(25, reach, 22)
    P = np.array([(top[0] + q * math.sin(a), top[2] + q * math.cos(a)) for q in r for a in np.arange(0, 2 * math.pi, 2 * math.pi / 40)])
    x, z = P.T
    y, over = world.height(x, z), world.height(x, z, "top")
    ok = over - y < 1.0
    for dx, dz in ((3, 0), (-3, 0), (0, 3), (0, -3)):
        ok &= np.abs(world.height(x + dx, z + dz) - y) < 2.5
    wet = (world.data.get("wet") or {}).get(0)
    if wet is not None:
        ok &= world.grids[0].sample(wet.astype(np.float32), x, z) < 0.5
    s = np.linspace(0.02, 0.96, 60)[:, None]
    line = world.height((x + (top[0] - x) * s).ravel(), (z + (top[2] - z) * s).ravel(), "top").reshape(60, -1)
    ok &= (line < y + eye + (top[1] - y - eye) * s + 0.5).all(0)
    P = P[ok]
    return [tuple(map(float, q)) for q in P[np.random.default_rng(5).permutation(len(P))[:most]]]


def depths(world, seen: Seen, c: Camera, near: np.ndarray | None, k: int = 36) -> float:
    """Whether what the photo makes look near is near from here, and its sky is sky: 0 to 1. A coarse look, no more: the
    network does not know a metre, only what lies behind what, and gates and people are not in the survey."""
    from . import unfold
    if near is None:
        return 0.0
    n = max(8, round(k * c.height / c.width))
    u, v = np.meshgrid((np.arange(k) + 0.5) / k * c.width, (np.arange(n) + 0.5) / n * c.height)
    a = cv2.resize(near, (k, n), interpolation=cv2.INTER_AREA).ravel()
    ok = ~seen.hole[v.astype(int), u.astype(int)].ravel()
    g = unfold.ground(world, c, np.column_stack([u.ravel(), v.ravel()]), 60000)
    sky, open_ = a < 0.012 * np.percentile(near, 99), g < 1 / 50000
    both, either = (sky & open_ & ok).sum(), ((sky | open_) & ok).sum()
    m = ok & ~(sky & open_)
    if m.sum() < 40 or g[m].std() == 0 or a[m].std() == 0:
        return 0.0
    rank = lambda q: np.argsort(np.argsort(q)).astype(float)
    return max(float(np.corrcoef(rank(g[m]), rank(a[m]))[0, 1]), 0.0) * (float(both / either) if either > 0.02 * len(a) else 1.0)


def bearings(seen: Seen, az: np.ndarray, sky: np.ndarray, f: list[float], cx: float, cy: float, prior: tuple[float, float] | None = None, count: int = 14) -> list[dict]:
    """Every direction, tilt and lens, a quarter of a degree at a time, scored by the share of the terrain's skyline
    that lies on an edge in the photo; best first.

    A compass bearing only breaks ties: a phone in a car or by a railing can be forty degrees out.
    It asks the photo for edges and not for a finished skyline, because a hazy range and the sky behind it are often
    the same blue, and a near tree line is a stronger edge than the mountains. Edges count as there or not there, so a
    gate post does not outvote a faint ridge."""
    from concurrent.futures import ThreadPoolExecutor
    H, W = seen.rgb.shape[:2]
    k = 2
    h, w = H // k, W // k
    m = np.hypot(seen.gx, seen.gy)
    e = ((np.abs(seen.gy) > 0.6 * m) & (m > 1.0) & ~seen.hole).astype(np.uint8)
    e = cv2.dilate(e, np.ones((3, 1), np.uint8))[: h * k, : w * k].reshape(h, k, w, k).max((1, 3))
    pad = h
    E = np.zeros((h + 2 * pad, w + 2), np.uint8)
    E[pad:pad + h, 1:-1] = e
    E = E.ravel()
    A, S = np.concatenate([az - 360, az, az + 360]), np.tile(sky, 3)
    yaws = np.arange(0, 360, 0.25)
    out = []
    for foc in f:
        fk = foc / k
        half = math.degrees(math.atan(w / 2 / fk))
        off = np.linspace(-half, half, 220)
        el = np.interp((yaws[:, None] + off) % 360, A, S).astype(np.float32)
        ce, se = np.cos(np.radians(el)), np.sin(np.radians(el))
        X, Y, Z = np.sin(np.radians(off)) * ce, se, -np.cos(np.radians(off)) * ce
        n = round(8.2 * fk / 57.3)
        slide = np.arange(-n, n + 1)

        def scores(tilt):
            R = rotation(0, *tilt)
            a, b, c = (X * R[0, i] + Y * R[1, i] + Z * R[2, i] for i in range(3))
            d = np.maximum(-c, 0.05)
            u = np.clip(np.rint(cx / k + fk * a / d), -1, w).astype(np.int32) + 1
            v = np.clip(np.rint(cy / k - fk * b / d), -pad // 2, h + pad // 2).astype(np.int32) + pad
            i = v * (w + 2) + u
            return np.stack([E.take(i + int(q) * (w + 2), mode="clip").mean(1, dtype=np.float32) for q in slide], 1)

        tilts = [(p, r) for p in (-8, 8) for r in (-3, -2, -1, 0, 1, 2, 3)]
        with ThreadPoolExecutor(4) as ex:
            got = list(ex.map(scores, tilts))
        for (p0, r0), sc in zip(tilts, got):
            # a straight roof or a beam fits a flat horizon wherever you look; a true match falls apart a few degrees on
            peak = ndimage.maximum_filter1d(sc, 9, axis=1)
            sc = sc - np.mean([np.roll(peak, q, 0) for q in (-24, -16, -10, -6, 6, 10, 16, 24)], 0)
            if prior is not None:
                sc = sc + 0.02 * np.exp(-0.5 * (((yaws - prior[0] + 180) % 360 - 180) / prior[1]) ** 2)[:, None]
            j = sc.argmax(1)
            q = sc[np.arange(len(j)), j]
            for t in np.argsort(-q)[:25]:
                out.append(dict(yaw=float(yaws[t]), pitch=float(p0 + math.degrees(math.atan(slide[j[t]] / fk))), roll=float(r0), f=foc, score=float(q[t])))
    out.sort(key=lambda o: -o["score"])
    keep = []
    for o in out:
        if all(abs((o["yaw"] - q["yaw"] + 180) % 360 - 180) > 1.5 or abs(o["pitch"] - q["pitch"]) > 2 or abs(math.log(o["f"] / q["f"])) > 0.12 for q in keep):
            keep.append(o)
        if len(keep) >= count:
            break
    return keep


def agreement(seen: Seen, cam: Camera, L, within: float = 2.5) -> float:
    """How much more of the world's outline lies on edges in the photo than would by luck, 0 to 1."""
    H, W = seen.rgb.shape[:2]
    uv, d = cam.project(L.P)
    uq, _ = cam.project(L.Q)
    T = uq - uv
    ln = np.hypot(*T.T)
    ok = (d > 0.5) & (ln > 1e-6) & (uv[:, 0] > 3) & (uv[:, 0] < W - 4) & (uv[:, 1] > 3) & (uv[:, 1] < H - 4)
    if ok.sum() < 40:
        return 0.0
    uv, n, wt, kind = uv[ok], np.column_stack([-T[ok, 1], T[ok, 0]]) / ln[ok][:, None], L.weight[ok], L.kind[ok]
    wt = wt / np.bincount(kind, minlength=6)[kind] ** 0.6

    def hit(dx, dy):
        _, m = _slide(seen, uv + [dx, dy], n, within)
        return float(np.average(np.clip((m - 0.8) / 1.6, 0, 1), weights=wt))

    here = hit(0, 0)
    luck = np.mean(sorted(hit(dx, dy) for dx, dy in ((37, 14), (-41, 17), (23, -19), (-29, -13), (0, 27), (0, -24), (55, 0), (-60, 0), (105, 0), (-115, 0)))[-5:])
    return float(np.clip((here - luck) / max(1 - luck, 0.2), 0, 1))


def _along(seen: Seen, cam: Camera, world, start: float = 90, bare: bool = False) -> tuple[np.ndarray, np.ndarray, np.ndarray, sight.Fan]:
    """The far skyline over whatever is near: its pixels, which of them the photo could show, and each one's edge there. `bare`: without
    the woods and houses of today."""
    H, W = seen.rgb.shape[:2]
    half = math.degrees(math.atan(W / 2 / cam.f)) + 1
    F = sight.fan(world, cam.position, cam.yaw - half, cam.yaw + half, max(0.03, 2 * half / 700), start=start, what="ground" if bare else "top")
    a, e = np.radians(F.az), np.radians(F.skyline)
    uv, d = cam.project(cam.position + np.column_stack([np.sin(a) * np.cos(e), np.sin(e), -np.cos(a) * np.cos(e)]) * 1e5)
    ok = (d > 0) & (uv[:, 0] > 3) & (uv[:, 0] < W - 4) & (uv[:, 1] > 3) & (uv[:, 1] < H - 4)
    q = np.clip(np.rint(uv).astype(int), 0, [W - 1, H - 1])
    return uv, ok & ~seen.hole[q[:, 1], q[:, 0]], F.skyline, F


def horizon(seen: Seen, cam: Camera, world, bare: bool = False) -> float:
    """How much of the far skyline the photo has an edge along, less what a wrong one would find, 0 to 1. Its columns
    all count alike, so one long ridge says as much as it should beside a face full of texture."""
    H, W = seen.rgb.shape[:2]
    uv, ok, _, _ = _along(seen, cam, world, bare=bare)
    if ok.sum() < 0.25 * W * len(uv) / W:
        return 0.0
    uv = uv[ok]
    T = np.gradient(uv, axis=0)
    n = np.column_stack([-T[:, 1], T[:, 0]]) / np.maximum(np.hypot(*T.T), 1e-6)[:, None]

    def hit(dx, dy):
        p = uv + [dx, dy]
        on = (p[:, 0] > 3) & (p[:, 0] < W - 4) & (p[:, 1] > 3) & (p[:, 1] < H - 4)
        return float((_slide(seen, p[on], n[on], 3)[1] > 1.0).mean()) if on.sum() > 60 else 0.0

    luck = np.mean(sorted(hit(dx, dy) for dx, dy in ((0, 14), (0, -14), (0, 26), (0, -26), (60, 0), (-60, 0), (120, 0), (-120, 0), (200, 0), (-200, 0)))[-4:])
    return float(np.clip((hit(0, 0) - luck) / max(1 - luck, 0.25), 0, 1))


def _leafy(world, x: np.ndarray, z: np.ndarray) -> np.ndarray:
    """Where the tall thing is a tree, which nobody photographs from: woods by the cover of the ground, leaves by the laser or the map of
    canopies, and no roof that the laser or the map knows of."""
    import shapely

    from . import surface
    cover, scan, g = (world.data.get("classes") or [None])[0], (world.data.get("scans") or [None])[0], world.grids[0]
    if cover is None:
        return np.zeros(len(x), bool)
    r, c = (np.clip(np.rint(v), 0, g.n - 1).astype(int) for v in g.rc(x, z))
    roofs = [b.geom for b in (world.data.get("near") or {}).get("building", []) if b.geom.dwithin(shapely.Point(x.mean(), z.mean()), 200)]
    roofed = shapely.intersects_xy(shapely.union_all(roofs), x, z) if roofs else np.zeros(len(x), bool)
    leaves, woods = (world.data.get("canopy") or [None])[0], np.asarray(cover)[r, c] == surface.FOREST
    if leaves is not None:
        woods |= leaves.top[r, c] > 4
    if scan is not None:
        roofed |= scan.roof[r, c] > 0.3
        woods |= ndimage.maximum_filter(scan.veg, 5)[r, c] > 0.2
    return woods & ~roofed


def _from_above(world, seen: Seen, base: Camera, shapes: list[Seen], fs: list[float], at: tuple[float, float], accuracy: float, fov_known: bool, bearing: float | None, sigma: float) -> dict | None:
    """The best reading from the top of a tower or a house that stands where the photo was taken, or from a gallery part of the way up it. A cathedral's
    towers are where a town is photographed from, and no phone writes down how high it was."""
    reach = 1.6 * max(accuracy, 12.0)
    t = np.arange(-reach, reach + 1, 1.5)
    X, Z = (v.ravel() for v in np.meshgrid(t, t))
    k = np.hypot(X, Z) < reach
    X, Z = X[k] + at[0], Z[k] + at[1]
    foot = world.height(X, Z)
    tall = np.where(_leafy(world, X, Z), 0, world.height(X, Z, "top") - foot)
    if tall.max() < 15:
        return None
    i = int((tall - 0.3 * np.hypot(X - at[0], Z - at[1])).argmax())
    x, z, tall, foot = float(X[i]), float(Z[i]), float(tall[i]), float(foot[i])
    W, H = base.width, base.height
    best = None
    for part in (1.0, 0.8, 0.62, 0.48):  # a spire goes on over its gallery
        y = foot + part * tall + 1.6
        F = sight.fan(world, np.array([x, y, z]), 0, 359.9, 0.1, start=90)
        some = bearings(seen, F.az, F.skyline, fs, W / 2, H / 2, None if bearing is None else (bearing, sigma))[:4]
        some += sorted((b for S in shapes for b in outlines(S, F.az, F.skyline, fs, W / 2, H / 2)), key=lambda b: -b["score"])[:4]
        for b in some:
            a = math.radians(b["yaw"])
            s = np.arange(0.0, 26.0)
            over = world.height(x + np.sin(a) * s, z - np.cos(a) * s, "top") > y - 0.8
            out = float(s[over].max() + 1) if over.any() else 0.0  # at its parapet on that side
            c = replace(base, x=x + math.sin(a) * out, y=y, z=z - math.cos(a) * out, yaw=b["yaw"], pitch=b["pitch"], roll=b["roll"], f=b["f"])
            L = _outline(world, c, math.degrees(math.atan(W / 2 / c.f)) + 6, 0.06)
            for within in (14, 7):
                c, _ = refine(seen, c, lambda _: L, dict(yaw=2.0, pitch=2.0, roll=1.5, f=0.03 if fov_known else 0.12), c.position, within, sky_only=False, rounds=2)
            got = dict(b, camera=c, agree=agreement(seen, c, L), horizon=horizon(seen, c, world), depth=0.0, cover=0.0, kinds=0.0)
            if best is None or got["agree"] + 0.5 * got["horizon"] > best["agree"] + 0.5 * best["horizon"]:
                best = got
    return best


def _hid(world, seen: Seen, cam: Camera) -> float:
    """What share of a far ridge that the photo plainly shows is behind something near from here. Houses round a tower hide the mountains from its foot."""
    uv, ok, far, F = _along(seen, cam, world)
    shown = ok & (_slide(seen, uv, np.tile([0.0, 1.0], (len(uv), 1)), 4)[1] > 0.9)
    if shown.sum() < 60:
        return 0.0
    az = F.az[shown]
    G = sight.fan(world, cam.position, az[0], az[-1], max((az[-1] - az[0]) / 240, 0.05), far=90)
    return float((np.interp(az, G.az, G.skyline) > far[shown] + 0.15).mean())


def _clear(world, seen: Seen, cam: Camera, accuracy: float, log) -> Camera:
    """Where the photo plainly shows a far ridge, nothing near can stand before it. If the ground at the given spot
    does (a coarse survey under a lookout, a GPS fix behind the edge), move the least that clears the view."""
    from concurrent.futures import ThreadPoolExecutor
    uv, ok, far, F = _along(seen, cam, world)
    n = np.tile([0.0, 1.0], (len(uv), 1))
    shown = ok & (_slide(seen, uv, n, 4)[1] > 0.9)
    if shown.sum() < 60:
        return cam
    az, need = F.az[shown], far[shown]

    def hidden(p):
        c = replace(cam, x=cam.x + p[0], z=cam.z + p[1], y=world.footing(cam.x + p[0], cam.z + p[1]) + p[2] + (cam.y - g0))
        G = sight.fan(world, c.position, az[0], az[-1], max((az[-1] - az[0]) / 240, 0.05), far=90)
        return float((np.interp(az, G.az, G.skyline) > need + 0.15).mean()), c

    g0 = world.footing(cam.x, cam.z)
    now = hidden((0, 0, 0))[0]
    if now < 0.06:
        return cam
    r = np.array([0, 0.5, 1.0, 1.6]) * accuracy
    spots = [(q * math.sin(t), q * math.cos(t), up) for up in (0, 1.5, 3, 6, 10, 16) for q in r for t in (np.arange(8) * math.pi / 4 if q else [0])]
    with ThreadPoolExecutor(4) as ex:
        got = list(ex.map(hidden, spots))
    cost = [h + 0.012 * p[2] + 0.10 * (math.hypot(p[0], p[1]) / accuracy) ** 2 for (h, _), p in zip(got, spots)]
    i = int(np.argmin(cost))
    if got[i][0] > now - 0.05:
        return cam
    log(f"  the ground here hid {now:.0%} of a ridge the photo shows; {math.hypot(*spots[i][:2]):.0f} m over and {spots[i][2]:g} m up it hides {got[i][0]:.0%}")
    return got[i][1]


# ------------------------------------------------------------------------------------------------ sliding onto the edges

NAMES = ("x", "y", "z", "yaw", "pitch", "roll", "f", "kx", "ky")


def _slide(seen: Seen, uv: np.ndarray, n: np.ndarray, reach: float) -> tuple[np.ndarray, np.ndarray]:
    """For each projected contour point, how far along its normal the photo's own edge lies, and how strong it is."""
    t = np.linspace(-reach, reach, int(reach * 2) + 1)
    x, y = uv[:, :1] + n[:, :1] * t, uv[:, 1:] + n[:, 1:] * t
    gx = cv2.remap(seen.gx, x.astype(np.float32), y.astype(np.float32), cv2.INTER_LINEAR, borderValue=0)
    gy = cv2.remap(seen.gy, x.astype(np.float32), y.astype(np.float32), cv2.INTER_LINEAR, borderValue=0)
    m = np.abs(gx * n[:, :1] + gy * n[:, 1:])
    s = m * np.exp(-0.5 * (t / (reach * 0.55)) ** 2)
    i = s.argmax(1)
    return t[i], m[np.arange(len(i)), i]


def refine(seen: Seen, cam: Camera, lines, sigma: dict, eye0: np.ndarray, reach: float, pins: list | None = None, sky_only: bool = False, rounds: int = 3, lens: bool = False) -> tuple[Camera, dict]:
    """`lines(cam)` gives the contours visible from a camera; sigma is how far each number may stray from where it began."""
    H, W = seen.rgb.shape[:2]
    names = [k for k in NAMES if sigma.get(k, 0) > 0] + (["k1"] if lens else [])
    base = {k: getattr(cam, k) for k in names}
    info = {}

    def with_(v, c0=cam):
        kw = {k: (base[k] * math.exp(q * sigma[k]) if k == "f" else q * 0.2 if k == "k1" else base[k] + q * sigma[k]) for k, q in zip(names, v)}
        return replace(c0, **kw)

    v = np.zeros(len(names))
    for it in range(rounds):
        c = with_(v)
        L = lines(c)
        uv, d = c.project(L.P)
        uq, dq = c.project(L.Q)
        ok = (d > 0.5) & (dq > 0.5) & (uv[:, 0] > 4) & (uv[:, 0] < W - 5) & (uv[:, 1] > 4) & (uv[:, 1] < H - 5)
        T = uq - uv
        ln = np.hypot(*T.T)
        ok &= ln > 1e-6
        L, uv, T, ln = L.take(ok), uv[ok], T[ok], ln[ok]
        n = np.column_stack([-T[:, 1], T[:, 0]]) / ln[:, None]
        # keep contours evenly spread over the photo, not over the world
        if len(uv) > 6000:
            cell = (uv // 3).astype(int)
            _, i = np.unique(cell[:, 0] * 100003 + cell[:, 1] * 7 + L.kind, return_index=True)
            L, uv, n = L.take(i), uv[i], n[i]
        if not len(uv):  # nothing of the world is in view from here
            return c, dict(residual=np.zeros(0), weight=np.zeros(0), n=0)
        t, m = _slide(seen, uv, n, reach)
        target = uv + n * t[:, None]
        weight = L.weight * np.clip((m - 0.5) / 1.5, 0, 1)
        sky = L.kind == 0
        # the traced skyline knows better than the nearest edge which edge it is
        col = np.clip(uv[:, 0].astype(int), 0, W - 1)
        sy, sw = seen.sky_y[col], seen.sky_w[col]
        dy = np.where(sky & np.isfinite(sy), sy - uv[:, 1], 1e9)
        trust = sky & (sw > 0.2) & (np.abs(dy) < reach)
        target[trust] = np.column_stack([uv[trust, 0], sy[trust]])
        n[trust] = [0, 1]
        weight = np.where(trust, np.maximum(sw * L.weight * 1.6, weight), weight)
        if sky_only:
            weight = np.where(sky, weight, 0)
        use = weight > 0.02
        P, tg, nn, ww = L.P[use], target[use], n[use], weight[use]
        kind = L.kind[use]
        # each kind of line has one say, however many points it has
        for k in np.unique(kind):
            q = kind == k
            ww[q] *= {0: 1.0, 1: 0.8, 2: 0.9, 3: 0.4, 4: 0.6, 5: 0.6}[int(k)] * 400 / max(ww[q].sum(), 60)
        soft = max(1.2, reach * 0.22)

        def cost(v):
            c = with_(v)
            u, _ = c.project(P)
            r = ((u - tg) * nn).sum(1) / soft
            r = np.sqrt(ww) * np.sqrt(np.log1p(r * r))
            parts = [r, v * 4.0]
            if "y" in names:
                parts.append([(c.y - eye0[1]) / sigma["y"] * 4.0])
            if pins:
                a, dd = c.project(np.array([q["world"] for q in pins]))
                e = np.where(dd[:, None] > 0.2, a - np.array([q["px"] for q in pins]), 2000) / 2.0
                parts.append((np.sqrt(np.log1p((e / 6) ** 2)) * 6 * 14).ravel())
            return np.concatenate([np.ravel(q) for q in parts])

        s = least_squares(cost, v, method="trf", x_scale=0.3, max_nfev=60)
        v = s.x
        u, _ = with_(v).project(P)
        res = ((u - tg) * nn).sum(1)
        info = dict(residual=res, kind=kind, weight=ww, n=len(P))
    return with_(v), info


def solve(world, image: np.ndarray, *, vfov: float | None = None, fov_known: bool = False, bearing: float | None = None, bearing_sigma: float = 15.0, accuracy: float = 8.0, eye: float = 1.6,
          at: tuple[float, float] = (0.0, 0.0), centre: tuple[float, float] | None = None, sky: np.ndarray | None = None, ignore: np.ndarray | None = None, pins: list | None = None, guess: Camera | None = None, lens: bool = False, tilt: float | None = None, roll: float = 0.0, near: np.ndarray | None = None, likely: np.ndarray | None = None, old: bool = False, log=print, straightened: bool = False) -> Fit:
    """`at` is the given spot in world metres (east, south). `pins` are dicts with `world` (x, y, z) and `px` (x, y in the photo's own pixels).
    `near` is the depth network's reading of the photo (unfold.nearness): a second opinion on where the sky is, and a rough one on what is far.
    `likely` is what each part of it shows (parts.likely), which is compared with what the map has all round.
    `old` says that some of what the map has may have been built since."""
    from . import corners, seaside, unfold
    h, w = image.shape[:2]
    s = WORK / max(h, w)
    H, W = round(h * s), round(w * s)
    cx, cy = (W / 2, H / 2) if centre is None else (centre[0] * W, centre[1] * H)
    seen = look(image, sky, ignore)
    f0 = H / 2 / math.tan(math.radians(vfov or 50) / 2)
    ground = world.footing(*at)
    base = Camera(W, H, at[0], ground + eye, at[1], bearing or 0, 0, 0, f0, cx, cy)
    if guess is not None:
        base = guess.scaled(W)
    P = [dict(q, px=[q["px"][0] * s, q["px"][1] * s]) for q in pins or []]
    fit = Fit(base, "exif", survey_m=spacing(world, *at))
    fit.settled = any(math.hypot(q["world"][0] - at[0], q["world"][2] - at[1]) < 400 for q in P)
    fit.debug["seen"] = seen
    fixed = sight.marks(world) + sight.edges(world)

    def lines(c: Camera, near: bool = False):
        half = math.degrees(math.atan(W / 2 / c.f)) + 4
        step = 0.12 if near else max(0.02, math.degrees(1 / c.f) * 1.5)
        fan = sight.fan(world, c.position, c.yaw - half, c.yaw + half, step, far=300 if near else 120000)
        L = fixed.take(np.nonzero(np.hypot(fixed.P[:, 0] - c.x, fixed.P[:, 2] - c.z) < 2500)[0])
        L = L.take(np.nonzero(fan.sees(L.P))[0]) if len(L.P) else L
        # far off, a shore or a kerb a metre wide is not an edge anybody can see
        return _dry(world, sight.silhouettes(fan) if near else _outline(world, c, half, step, fan)) + L

    fit.debug["lines"] = lines
    if tilt is not None and not P:
        # someone who has the whole camera already, from another solver or by eye, is taken at their word but for a nudge
        fit.camera, fit.method = replace(base, pitch=tilt, roll=roll), "given"
        there = agreement(seen, fit.camera, lines(fit.camera))
        cam, small = fit.camera, dict(yaw=0.7, pitch=0.7, roll=0.7, f=0.02)
        for reach in (14, 7):
            cam, info = refine(seen, cam, lines, small, fit.camera.position, reach, P, rounds=2)
        nudged = agreement(seen, cam, lines(cam))
        log(f"camera as given explains {there:.0%} of the outline, {nudged:.0%} after a nudge of {abs(cam.yaw - base.yaw) + abs(cam.pitch - tilt):.2f}°")
        if nudged > max(there + 0.02, 0.15) and abs(cam.yaw - base.yaw) < 2 and abs(cam.pitch - tilt) < 2 and abs(cam.roll - roll) < 2:
            fit.camera, there = cam, nudged
        fit.explained, fit.horizon = there, horizon(seen, fit.camera, world)
        return fit

    if guess is None and not P and (shore := seaside.shoreline(seen.rgb, ignore)):
        k = shore.width / W
        some = seaside.find(world, shore, f0 * k, fov_known, at, accuracy, eye, (cx * k, cy * k), bearing, bearing_sigma, log)
        if some and seaside.sure(*some[1:]):
            fit.camera, fit.method, fit.median_px, fit.points = some[0].scaled(W), "coast", some[1] / k, len(shore.x)
            fit.margin, fit.moved_m = some[2] / seaside.OUT, math.hypot(some[0].x - at[0], some[0].z - at[1])
            fit.explained, fit.horizon = agreement(seen, fit.camera, lines(fit.camera)), horizon(seen, fit.camera, world)
            return fit

    # --- which way
    up_there = False
    if guess is None and len(P) < 2:
        # once with everything standing, once looking past what is near: a gate or a parked car is not the horizon
        fans = [sight.fan(world, base.position, 0, 359.9, 0.1, start=near) for near in (1.5, 90)]
        fs = [f0] if fov_known else [f0 * k for k in (0.55, 0.65, 0.77, 0.9, 1.0, 1.15, 1.35, 1.6, 2.0, 2.6)]
        found = sorted((b for F in fans for b in bearings(seen, F.az, F.skyline, fs, cx, cy, None if bearing is None else (bearing, bearing_sigma))), key=lambda b: -b["score"])
        # and by the shape of the sky's outline, as colour tells it and as the depth network does
        shapes = [replace(seen, sky_y=y, sky_w=q) for y, q in ([skyline(seen.rgb, unfold.heavens(None, near))] if near is not None else [])] + [seen]
        shaped = sorted((b for F in fans for S in shapes for b in outlines(S, F.az, F.skyline, fs, cx, cy)), key=lambda b: -b["score"])
        found = found[:12] + [dict(b, score=b["score"] * 0.4) for b in shaped[:12]]
        if near is not None:
            some = far_and_near(world, seen, near, fs if fov_known else fs[1:8:2], (at[0], at[1]), accuracy, [eye] if eye < 3 else [0.8 * eye, eye, 1.2 * eye], bearing=bearing)
            found += [dict(b, score=b["score"] * 0.2) for b in some]
        said = None
        if likely is not None:
            from . import match
            said = match.table(image, 64, likely, ignore)
            ring = [(0.0, 0.0)] + ([(accuracy * math.sin(a), accuracy * math.cos(a)) for a in np.arange(4) * math.pi / 2] if accuracy > 12 else [])
            some = match.search(world, image, [f / W for f in fs], at, [eye] if eye < 3 else [0.8 * eye, eye, 1.2 * eye], ring, cx / W, cy / W, likely, ignore)
            found += [dict(b, f=b["f"] * W, score=0.0) for b in some]
        # the best few are each slid onto the edges, and the one that explains most of the outline wins
        U = hulls(seen, near) if near is not None else None
        tried = []
        for i, b in enumerate(found):
            if any(abs((b["yaw"] - q["yaw"] + 180) % 360 - 180) < 1 and abs(b["pitch"] - q["pitch"]) < 1 and b["f"] == q["f"] for q in found[:i]):
                continue
            c = replace(base, yaw=b["yaw"], pitch=b["pitch"], roll=b["roll"], f=b["f"])
            if "x" in b:
                c = replace(c, x=b["x"], z=b["z"], y=world.footing(b["x"], b["z"]) + b["eye"])
            half = math.degrees(math.atan(W / 2 / c.f)) + 6
            L = _outline(world, c, half, 0.06)
            for reach in (14, 7):
                c, _ = refine(seen, c, lambda _: L, dict(yaw=2.0, pitch=2.0, roll=1.5, f=0.03 if fov_known else 0.12), c.position, reach, sky_only=False, rounds=2)
            tried.append(dict(b, camera=c, agree=agreement(seen, c, L), horizon=horizon(seen, c, world), depth=depths(world, seen, c, near), cover=cover(world, U, c)[0] if U else 0.0, kinds=match.agree(world, c, said) if said else 0.0))
        tried.sort(key=lambda b: -b["agree"] - 0.5 * b["horizon"] - b["score"] - 0.8 * b["depth"] - 0.4 * b["kinds"] + b["cover"] / 40)
        low = not P and eye < 3 and (not tried or tried[0]["horizon"] < 0.5)
        shut = not P and eye < 3 and not low and _hid(world, seen, tried[0]["camera"]) > 0.5  # (the ridge fits, and nobody down here could have seen it)
        if (low or shut) and (high := _from_above(world, seen, base, shapes, fs, at, accuracy, fov_known, bearing, bearing_sigma)):
            if high["horizon"] > (tried[0]["horizon"] - 0.1 if shut else max(tried[0]["horizon"] + 0.2 if tried else 0, 0.6)) and not (shut and _hid(world, seen, high["camera"]) > 0.2):  # the ridge that the houses hide from down here is in the photo
                eye, up_there = high["camera"].y - world.footing(high["camera"].x, high["camera"].z), True
                log(f"  taken from up a tower or a roof, {eye:.0f} m over the street")
                tried.insert(0, high)
        if near is not None and not P and (not tried or tried[0]["horizon"] < 0.5) and corners.street(world, at):
            # among houses the skyline is only the nearest roofs: go by where one house ends and the next begins
            find = lambda up: corners.locate(world, seen.rgb, [f0 * k for k in ((0.97, 1.0, 1.03) if fov_known else (0.77, 0.92, 1.1, 1.32, 1.58, 1.9))], cx, cy, at, accuracy, up,
                                             unfold.heavens(None, near) if sky is None else sky, near, seen.hole, old, bearing)
            some = find(eye)
            if eye < 3 and not corners.sure(some):  # nobody said it, but many a street is shot from a window or a roof
                high = find(corners.FLOORS)
                some = high if corners.sure(high) or not some else some
            if some:
                c = some[0].camera
                log(f"by the corners of the houses: bearing {c.yaw:.1f}, {math.hypot(c.x - at[0], c.z - at[1]):.1f} m from the spot, {c.y - world.footing(c.x, c.z):.1f} m up, the photo has {some[0].parts[5]:.0%} of the roof lines in sight, {some[0].total:.0f} points, {corners.lead(some):.0f} ahead of anywhere else")
                if corners.sure(some):
                    fit.camera, fit.method, fit.street = c, "corners", float(some[0].parts[5])
                    L = lines(c)
                    fit.explained, fit.horizon, fit.moved_m = agreement(seen, c, L), horizon(seen, c, world), math.hypot(c.x - at[0], c.z - at[1])
                    return fit
        if U and tried and tried[0]["horizon"] < 0.5 and not P:
            # far edges do not settle it: go and stand all round the spot, in each likely direction, and see what covers the photo's outlines
            off = lambda b: 0 if bearing is None else abs((b["camera"].yaw - bearing + 180) % 360 - 180)
            some = []
            for b in sorted(tried, key=lambda b: b["cover"] - 20 * b["depth"] - 20 * b["kinds"] + (10 if off(b) > 60 else 0)):
                if all(abs((b["camera"].yaw - q["camera"].yaw + 180) % 360 - 180) > 2.5 for q in some):
                    some.append(b)
            for b in some[:6]:
                v, c = stand(world, U, b["camera"], accuracy, eye)
                L = _dry(world, _outline(world, c, math.degrees(math.atan(W / 2 / c.f)) + 6, 0.06))
                stood = dict(b, camera=c, cover=v, agree=agreement(seen, c, L, 10), horizon=horizon(seen, c, world), depth=depths(world, seen, c, near), stood=True, kinds=match.agree(world, c, said) if said else 0.0)
                tried.append(stood)
            rank = lambda b: b["cover"] - 12 * b["depth"] - 20 * b["agree"] - 10 * b["horizon"] - 15 * b["kinds"] + abs(b["camera"].roll)  # people hold a camera level
            stood = sorted((b for b in tried if b.get("stood")), key=rank)
            other = [b for b in stood[1:] if abs((b["camera"].yaw - stood[0]["camera"].yaw + 180) % 360 - 180) > 6]
            lead = 2 * (rank(other[0]) - rank(stood[0])) if other else 0.0
            log(f"  stood round the spot in {len(stood)} directions: from bearing {stood[0]['camera'].yaw % 360:.0f} the outlines lie {2 * stood[0]['cover']:.0f} px apart" + (f", from {other[0]['camera'].yaw % 360:.0f} {2 * other[0]['cover']:.0f}" if other else ""))
            tried = [b for b in tried if not b.get("stood")]
            if _covered(2 * stood[0]["cover"], lead):
                tried = [stood[0]] + tried
                fit.cover_px, fit.lead_px = 2 * stood[0]["cover"], lead
        if tried and fit.cover_px is None and bearing is not None and tried[0]["horizon"] < 0.4 and tried[0]["agree"] < 0.15:
            # nothing stands out: better the best reading near where the phone said it pointed than a chance match behind it
            tried = [b for b in tried if abs((b["camera"].yaw - bearing + 180) % 360 - 180) < 35 and b["horizon"] > 0.2]
        for q in P:  # one pin cannot place a camera, but it can say which readings are wrong
            tried = [b for b in tried if math.hypot(*(b["camera"].project(np.array([q["world"]], float))[0][0] - q["px"])) < 60] or tried
        fit.debug["found"] = tried
        if tried:
            b = tried[0]
            apart = [q for q in tried[1:] if abs((q["camera"].yaw - b["camera"].yaw + 180) % 360 - 180) > 2 or abs(q["camera"].pitch - b["camera"].pitch) > 1.5]
            fit.margin = max(b["agree"] - (apart[0]["agree"] if apart else 0), 0.5 * (b["horizon"] - max((q["horizon"] for q in apart), default=0)))
            fit.explained = b["agree"]
            base = b["camera"]
            fit.method = "skyline"
            log(f"skyline: bearing {base.yaw:.1f}, {b['agree']:.0%} of the outline explained, {fit.margin:.0%} ahead of the next reading")
        else:
            log("no skyline to go by")
            if P:
                base = _from_pins(replace(base, yaw=bearing or 0), P, accuracy, True, False)
                fit.method = "pins"
    elif guess is None:
        base = _from_pins(base, P, accuracy, fov_known, guess is not None)
        fit.method = "pins"
    if fit.method == "exif" and guess is None and not P:
        fit.camera = base
        fit.notes.append("nothing in the photo could be matched to the terrain; this is the camera's own record of where it pointed")
        return fit

    # --- slide
    eye0 = np.array([at[0], ground + eye, at[1]])
    drawn = seen
    if fit.cover_px is not None and not P:  # the spot is found; settle it on the outlines it was found by
        drawn = solid(seen, near)
        eye0 = np.array([base.x, base.y, base.z])
    angle = dict(yaw=2.0, pitch=2.0, roll=1.5)
    foc = dict(f=0.03 if fov_known else 0.25)
    # where the ground is a blur, a pin near by has the say on how high the eye was
    move = dict(x=accuracy, y=5.0 if up_there else 4.0 if fit.settled and (fit.survey_m or 0) > 5 else 0.7, z=accuracy)

    def slide(base: Camera, eye0: np.ndarray) -> tuple[Camera, dict]:
        home = None
        if drawn is seen:
            cam, info = refine(seen, base, lines, angle | foc, eye0, 22, P, rounds=2)
            if accuracy > 2 and not up_there:
                if horizon(seen, cam, world) > 0.4:
                    cam = _clear(world, seen, cam, accuracy, log)
                home, cam = cam, _shuffle(world, seen, cam, lines, accuracy, eye, log)
            passes = [(reach, 3, {k: v * (0.5 if reach < 16 else 1) for k, v in (angle | foc | move).items()}) for reach in (16, 8, 4.5)]
        else:
            cam, passes = base, [(reach, 2, angle | foc | dict(x=1.5, y=0.7, z=1.5)) for reach in (30, 16, 8)]

        def settle(cam: Camera, eye0: np.ndarray) -> tuple:
            for reach, rounds, sigma in passes:
                cam, info = refine(drawn, cam, lines, sigma, eye0, reach, P, rounds=rounds, lens=lens and reach < 8)
                r = np.abs(info["residual"])
                if len(r):
                    log(f"  within {reach:g} px: median {np.median(r):.1f} px over {info['n']} points, moved {math.hypot(cam.x - at[0], cam.z - at[1]):.1f} m")
            return cam, info

        where = np.array([cam.x, cam.y, cam.z]) if drawn is seen else eye0
        got = settle(cam, where)
        if home is not None and cam is not home and horizon(seen, got[0], world) < horizon(seen, home, world) - 0.15:  # behind a tree or a wall that the photo does not show, whatever else lines up from there
            log("  but the ridge the photo shows is hidden from there; back to the spot")
            where = np.array([home.x, home.y, home.z])
            got = settle(home, where)
        (cam, info), eye0 = got, where
        if likely is not None and drawn is seen and not fit.settled and not up_there and horizon(seen, cam, world) > 0.4:
            from . import match
            water = match.wet(image, likely)
            moved = match.ashore(world, cam, water, at, accuracy, log, old)
            by_water = moved is not None
            if moved is None and not any(math.hypot(q["world"][0] - cam.x, q["world"][2] - cam.z) < 400 for q in P):
                moved = match.on_road(world, cam, likely, at, accuracy, log)
            if moved is not None:
                was, eye0 = cam, np.array([moved.x, moved.y, moved.z])
                cam = moved
                for reach in (12, 4.5):  # tens of metres to the side slide even a far ridge by a few pixels
                    cam, again = refine(seen, cam, lines, angle | foc | dict(x=0.3, y=0.2, z=0.3), eye0, reach, P, rounds=3)
                # a tree of today before the ridge says nothing of then; and where the river comes into view, the ridge may lie a little worse for it
                gain = max(match.shores(world, cam, water, old=old) - match.shores(world, was, water, old=old), 0) if by_water else 0
                lost = horizon(seen, was, world, old) - horizon(seen, cam, world, old)
                if lost > 0.08 + 0.2 * gain:
                    log(f"  but the far ridge lies worse from there ({lost:.0%}); staying")
                    cam = was
                else:
                    info = again
        return cam, info

    cam, info = slide(base, eye0)
    if drawn is seen and not P and not up_there and math.hypot(base.x - at[0], base.z - at[1]) > 2:
        # the reading that won was made some way off, where the ridge shows better over the trees: from the spot that was given it may come to lie better still (Adams at the Snake River: 76 m)
        log("  and once more from the spot itself")
        near_by = slide(replace(base, x=at[0], y=world.footing(*at) + eye, z=at[1]), eye0)
        good = lambda c: agreement(seen, c, lines(c)) + 0.5 * horizon(seen, c, world)
        if good(near_by[0]) > good(cam):
            cam, info = near_by
    if straightened and not P and len(info["residual"]) > 400:
        found = drawn is not seen
        where = replace(cam, x=at[0], z=at[1], y=world.footing(*at) + eye) if found else cam
        got = _straightened(world, seen, hulls(seen, near) if found else None, cam, where, lines, angle | foc | (dict(x=4.0, y=0.7, z=4.0) if found else move),
                            np.array([where.x, where.y, where.z]), log)
        if got:
            (cam, info), drawn = got, seen
            log("  its perspective was straightened by hand; taken back")
    if drawn is not seen:
        fit.cover_px = 2 * cover(world, hulls(seen, near), cam)[0]
    fit.camera = cam
    r, ww = info["residual"], info["weight"]
    fit.points = int(len(r))
    fit.median_px = float(np.median(np.abs(r))) if len(r) else None
    fit.rms_px = float(np.sqrt(np.average(np.minimum(r**2, 144), weights=ww))) if len(r) else None
    fit.explained, fit.horizon = agreement(drawn, cam, lines(cam)), max(horizon(drawn, cam, world, b) for b in {False, old})
    if fit.method == "skyline":
        fit.method = "edges"
    if P:
        a, _ = cam.project(np.array([q["world"] for q in P]))
        e = np.hypot(*(a - np.array([q["px"] for q in P])).T)
        fit.method, fit.points = "pins", len(P)
        fit.rms_px, fit.median_px = float(np.sqrt((e**2).mean())), float(np.median(e))
        fit.debug["pin_px"] = e
        for q, d in zip(P, e):
            if d > 12:
                fit.notes.append(f"pin {q.get('name', '')} is {d:.0f} px out; check it")
    fit.moved_m = math.hypot(cam.x - at[0], cam.z - at[1])
    fit.debug.update(info=info)
    return fit


def _drape(world, U: Hulls, c: Camera, sigma: dict, rounds: int = 8) -> Camera:
    """The camera eased until the world's outlines lie on the photo's and the photo's on the world's, each drawn to its nearest, from forty pixels off
    down to eight."""
    from scipy.spatial import cKDTree
    h, w = U.edge.shape
    first, names = c, list(sigma)
    E = [np.column_stack(np.nonzero(m)[::-1]) * 2.0 + 1 for m in (U.edge & U.top, U.edge & ~U.top)]
    T = [cKDTree(e) if len(e) > 9 else None for e in E]
    for it in range(rounds):
        reach = 40 * 0.2 ** (it / (rounds - 1))
        half = math.degrees(math.atan(w / c.f)) + 8
        L = _dry(world, sight.silhouettes(sight.fan(world, c.position, c.yaw - half, c.yaw + half, max(0.1, half / 110), far=30000)))
        uv, d = c.project(L.P)
        ok = (d > 0.5) & (uv > -20).all(1) & (uv < (2 * w + 20, 2 * h + 20)).all(1)
        at = np.clip((uv / 2).astype(int), 0, (w - 1, h - 1))
        ok &= ~U.hole[at[:, 1], at[:, 0]]
        P, K, uv = L.P[ok], np.minimum(L.kind[ok], 1), uv[ok]
        A, B, W = [], [], []
        for q in (0, 1):
            p, u = P[K == q], uv[K == q]
            if len(p) < 10 or T[q] is None:
                continue
            for a, b, off in ((p, *(lambda D, i: (E[q][i], D))(*T[q].query(u))), (*(lambda D, i: (p[i], E[q], D))(*cKDTree(u).query(E[q])),)):
                A.append(a), B.append(b), W.append((off < 3 * reach) / len(a))
        if not A:
            return c
        A, B, W = np.concatenate(A), np.concatenate(B), np.sqrt(400 * np.concatenate(W))
        now = c
        make = lambda v: replace(now, **{k: getattr(now, k) * math.exp(q * s) if k == "f" else getattr(now, k) + q * s for (k, s), q in zip(sigma.items(), v)})

        def cost(v):
            m = make(v)
            e = ((m.project(A)[0] - B) ** 2).sum(1) / reach**2
            strayed = [(math.log(getattr(m, k) / getattr(first, k)) if k == "f" else getattr(m, k) - getattr(first, k)) / sigma[k] for k in names]
            return np.append(W * np.sqrt(np.log1p(e)), strayed)
        c = make(least_squares(cost, np.zeros(len(names)), x_scale=0.3, max_nfev=25).x)
    return c


def _straightened(world, seen: Seen, U: Hulls | None, cam: Camera, start: Camera, lines, sigma: dict, eye0: np.ndarray, log) -> tuple[Camera, dict] | None:
    """A photo whose uprights were set upright by hand, or a leaning horizon pulled level, is no lens's picture any more: it grows toward one side. The
    camera with that growth free, if the photo's edges clearly ask for it."""
    good = lambda c: agreement(seen, c, lines(c)) + horizon(seen, c, world)

    def eased(c, sigma):
        if U is not None:
            c = _drape(world, U, c, sigma)
        for reach in (16, 8, 5) if U is not None else (22, 12, 5):
            c, i = refine(seen, c, lines, sigma, eye0, reach, rounds=2)
        return good(c), c, i
    was = good(cam)
    if was > 1.7:
        return None
    was = max(was, eased(start, sigma)[0])
    best = max((eased(replace(start, kx=kx, ky=ky), sigma | dict(kx=0.25, ky=0.25)) for kx, ky in ((-0.3, 0), (0.3, 0), (0, -0.3), (0, 0.3))), key=lambda q: q[0])
    now, c, info = best
    grows = math.hypot(c.kx * c.width, c.ky * c.height) / c.f
    log(f"  straightened by hand? {grows:.0%} would explain {now / 2:.0%} of the edges, against {was / 2:.0%}")
    return (c, info) if now > was + 0.1 and grows > 0.06 else None


def _shuffle(world, seen: Seen, cam: Camera, lines, accuracy: float, eye: float, log) -> Camera:
    """Mountains say which way; only what is near says exactly where. Try standing at a grid of spots inside the GPS's
    own error, and take the one from which the near things line up best."""
    from concurrent.futures import ThreadPoolExecutor
    step, up = max(1.5, accuracy / 4), cam.y - world.footing(cam.x, cam.z)
    t = np.arange(-math.ceil(1.6 * accuracy / step), math.ceil(1.6 * accuracy / step) + 1) * step
    spots = [(cam.x + dx, cam.z + dz) for dx in t for dz in t if math.hypot(dx, dz) <= 1.6 * accuracy + 0.1]
    wet = (world.data.get("wet") or {}).get(0)
    if wet is not None:  # whoever stood on the bank did not stand in the river, however well its far shore would line up from there
        g = world.grids[0]
        dry = lambda p: not g.sample(wet.astype(np.float32), np.array([p[0]]), np.array([p[1]]))[0] > 0.5
        if dry((cam.x, cam.z)):
            spots = [p for p in spots if dry(p)]

    def score(p):
        c = replace(cam, x=p[0], z=p[1], y=world.footing(p[0], p[1]) + up)
        L = lines(c, near=True)
        d = np.hypot(L.P[:, 0] - c.x, L.P[:, 2] - c.z)
        L = L.take(np.nonzero(d < 250)[0])
        return agreement(seen, c, L, 5) * math.exp(-0.5 * (math.hypot(p[0] - cam.x, p[1] - cam.z) / (1.2 * accuracy)) ** 2), c

    with ThreadPoolExecutor(4) as ex:
        got = list(ex.map(score, spots))
    here = next(g[0] for g, p in zip(got, spots) if p == (cam.x, cam.z))
    # the further off, and the further up or down, the more it takes to say that the phone was wrong
    much = lambda g: 0.02 + 0.005 * math.hypot(g[1].x - cam.x, g[1].z - cam.z) + 0.01 * abs(g[1].y - cam.y)
    best = max(got, key=lambda g: g[0] - much(g))
    if best[1] is not cam and best[0] > here + much(best):
        log(f"  near things line up better {math.hypot(best[1].x - cam.x, best[1].z - cam.z):.1f} m away ({here:.0%} to {best[0]:.0%})")
        return best[1]
    return cam


def _outline(world, c: Camera, half: float, step: float, fan=None):
    """Every silhouette from here, and those of what lies behind the nearest clutter."""
    fan = fan or sight.fan(world, c.position, c.yaw - half, c.yaw + half, step)
    past = sight.silhouettes(sight.fan(world, c.position, c.yaw - half, c.yaw + half, step, start=90))
    b = np.interp(np.degrees(np.arctan2(past.P[:, 0] - c.x, -(past.P[:, 2] - c.z))) % 360, fan.az % 360, fan.skyline, period=360)
    el = np.degrees(np.arctan2(past.P[:, 1] - c.y, np.hypot(past.P[:, 0] - c.x, past.P[:, 2] - c.z)))
    hidden = (past.kind == 0) & (el < b - 0.05)  # only where the clutter is in the way is it news
    return sight.silhouettes(fan) + past.take(hidden)


def _from_pins(base: Camera, pins: list, accuracy: float, fov_known: bool, have_guess: bool) -> Camera:
    """A camera from matched points alone, with no first guess. Two are enough: how far apart they stand gives the lens."""
    X, u = np.array([p["world"] for p in pins], float), np.array([p["px"] for p in pins], float)
    d = X - [base.x, base.y, base.z]
    az, up = np.degrees(np.arctan2(d[:, 0], -d[:, 2])), np.degrees(np.arctan2(d[:, 1], np.hypot(d[:, 0], d[:, 2])))
    best = None
    for k in (1.0,) if fov_known or have_guess else (0.35, 0.5, 0.7, 1.0, 1.4, 2.0, 3.0, 4.5):
        # for each lens, turned so that one of the pins is where it belongs: the rest then says whether the lens is right
        for i in range(1 if have_guess else min(len(pins), 3)):
            f = base.f * k
            yaw, pitch = az[i] - math.degrees(math.atan((u[i, 0] - base.cx) / f)), up[i] + math.degrees(math.atan((u[i, 1] - base.cy) / f))
            c0 = base if have_guess else replace(base, yaw=yaw, pitch=pitch, f=f)

            def cam(v):
                return replace(c0, x=c0.x + v[0] * accuracy, y=c0.y + v[1] * 0.8, z=c0.z + v[2] * accuracy, yaw=c0.yaw + v[3] * 10, pitch=c0.pitch + v[4] * 10, roll=c0.roll + v[5] * 4,
                               f=c0.f * math.exp(v[6] * (0.03 if fov_known else 0.4)))

            def cost(v):
                a, d = cam(v).project(X)
                e = np.where(d[:, None] > 0.2, a - u, 3000)
                return np.concatenate([(np.sqrt(np.log1p((e / 12) ** 2)) * 12).ravel(), np.asarray(v) * np.array([1, 1, 1, .1, .1, .5, .5]) * 1.5])

            s = least_squares(cost, np.zeros(7), x_scale=0.2, max_nfev=300)
            if best is None or s.cost < best[0]:
                best = (s.cost, cam(s.x))
    return best[1]


# ------------------------------------------------------------------------------------------------ showing it

COLOURS = {0: (255, 60, 40), 1: (255, 190, 0), 2: (0, 200, 255), 3: (190, 120, 255), 4: (90, 255, 90), 5: (90, 255, 90)}


def overlay(fit: Fit, lines=None) -> np.ndarray:
    """The photo with the world's own lines drawn over it: how anyone can check the fit by eye."""
    seen, c = fit.debug["seen"], fit.camera
    im = (seen.rgb * 0.8).astype(np.uint8).copy()
    lines = lines or fit.debug.get("lines")
    if lines:
        L = lines(c)
        for k in (3, 2, 5, 4, 1, 0):
            q = L.take(np.nonzero(L.kind == k)[0])
            if not len(q.P):
                continue
            a, d = c.project(q.P)
            b, e = c.project(q.Q)
            for (x0, y0), (x1, y1), g in zip(a, b, (d > 0.5) & (e > 0.5)):
                if g and abs(x0) < 1e4 and abs(y0) < 1e4 and abs(x1 - x0) + abs(y1 - y0) < 60:
                    cv2.line(im, (int(x0), int(y0)), (int(round(x1)), int(round(y1))), COLOURS[k], 2 if k == 0 else 1, cv2.LINE_AA)
    return im


def show_skyline(seen: Seen) -> np.ndarray:
    im = seen.rgb.copy()
    for x in np.nonzero(np.isfinite(seen.sky_y))[0]:
        cv2.circle(im, (int(x), int(seen.sky_y[x])), 1, (255, int(255 * seen.sky_w[x]), 0), -1)
    return im
