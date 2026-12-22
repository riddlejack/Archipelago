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
from scipy import ndimage
from scipy.optimize import least_squares

from . import sight
from .camera import Camera, rotation

WORK = 1600  # the long side, in pixels, everything is measured at


@dataclass
class Fit:
    camera: Camera
    method: str  # exif | skyline | edges | pins
    rms_px: float | None = None  # at WORK pixels on the long side
    median_px: float | None = None
    points: int = 0
    explained: float = 0.0  # share of the photo's skyline the world accounts for
    margin: float = 0.0  # how much better than the best other direction, 0..1
    moved_m: float = 0.0
    notes: list[str] = field(default_factory=list)
    debug: dict = field(default_factory=dict)

    @property
    def confidence(self) -> str:
        if self.method == "pins":
            return "high" if (self.rms_px or 99) < 6 else "medium" if (self.rms_px or 99) < 15 else "low"
        if self.method == "exif":
            return "none"
        if self.explained > 0.30 and self.margin > 0.08:
            return "high"
        return "medium" if self.explained > 0.18 and self.margin > 0.04 else "low"

    def dict(self) -> dict:
        return dict(method=self.method, confidence=self.confidence, median_px=_r(self.median_px), rms_px=_r(self.rms_px), at_px=WORK, points=self.points,
                    explained=round(self.explained, 3), margin=round(self.margin, 3), moved_m=round(self.moved_m, 1), notes=self.notes)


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
    return Seen(im, gx, gy, y, conf)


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

def bearings(seen: Seen, az: np.ndarray, sky: np.ndarray, f: list[float], cx: float, cy: float, prior: tuple[float, float] | None = None, steep: bool = False) -> list[dict]:
    """Every direction, tilt and lens scored by how well the terrain's skyline lies on edges in the photo; best first.

    A compass bearing only breaks ties: a phone in a car or by a railing can be forty degrees out.
    It asks the photo for edges and not for a finished skyline, because a hazy range and the sky behind it are often
    the same blue, and a near tree line is a stronger edge than the mountains."""
    H, W = seen.rgb.shape[:2]
    k = 4
    h, w = H // k, W // k
    m = np.hypot(seen.gx, seen.gy)
    e = np.clip((m - 0.8) / 2.6, 0, 1) * np.abs(seen.gy) / np.maximum(m, 1e-6)
    e = cv2.dilate(e, np.ones((k, 1), np.uint8))
    e = cv2.resize(e, (w, h), interpolation=cv2.INTER_AREA)
    # the traced line adds its own vote where it is sure
    x = np.nonzero(np.isfinite(seen.sky_y) & (seen.sky_w > 0.3))[0]
    vote = np.zeros((h, w), np.float32)
    vote[np.clip(seen.sky_y[x] / k, 0, h - 1).astype(int), np.clip(x / k, 0, w - 1).astype(int)] = 0.8
    e = np.maximum(e, vote)
    e = cv2.GaussianBlur(e, (0, 0), 0.8) * 1.5
    # sky is smooth: an edge with nothing busy above it is a likelier skyline
    busy = np.cumsum(cv2.blur(np.clip(m - 1.2, 0, 1), (15, 1))[::k, ::k][:h, :w], 0)
    e = (e * (0.8 + 0.2 * np.exp(-np.pad(busy, ((3, 0), (0, 0)))[:h] / (0.05 * h)))).astype(np.float32)
    pad = h
    E = np.zeros((h + 2 * pad, w + 2), np.float32)
    E[pad:pad + h, 1:-1] = e
    E = E.ravel()

    A, S = np.concatenate([az - 360, az, az + 360]), np.tile(sky, 3)
    yaws = np.arange(0, 360, 0.5)
    out = []
    for foc in f:
        fk = foc / k
        half = math.degrees(math.atan(w / 2 / fk))
        off = np.linspace(-half * 1.05, half * 1.05, 140)
        el = np.interp((yaws[:, None] + off) % 360, A, S).astype(np.float32)
        ce, se = np.cos(np.radians(el)), np.sin(np.radians(el))
        X, Y, Z = np.sin(np.radians(off)) * ce, se, -np.cos(np.radians(off)) * ce
        wob = np.std(el, 1)
        slide = np.arange(-round(6.2 * fk / 57.3), round(6.2 * fk / 57.3) + 1)
        for p0 in (0, -12, 12) if not steep else (-24, 24):
            for r0 in (0, -2.5, 2.5):
                R = rotation(0, p0, r0)
                a, b, c = (X * R[0, i] + Y * R[1, i] + Z * R[2, i] for i in range(3))
                d = np.maximum(-c, 0.05)
                u = np.clip(np.rint(cx / k + fk * a / d), -1, w).astype(np.int32) + 1
                v = np.clip(np.rint(cy / k - fk * b / d), -pad // 2, h + pad // 2).astype(np.int32) + pad
                i = v * (w + 2) + u
                sc = np.stack([E.take(np.clip(i + int(q) * (w + 2), 0, E.size - 1)).mean(1) for q in slide], 1)
                sc = sc * (0.6 + 0.4 * np.clip(wob / 0.7, 0, 1))[:, None] - 0.0006 * np.abs(p0 - slide / fk * 57.3) - 0.004 * abs(r0)
                # a straight roof or a beam fits a flat horizon wherever you look; a true match falls apart a few degrees on
                peak = ndimage.maximum_filter1d(sc, 7, axis=1)
                beside = np.max([np.roll(peak, q, 0) for q in (-13, -9, -6, 6, 9, 13)], 0)
                sc = sc - 0.75 * beside
                if prior is not None:
                    sc = sc + 0.02 * np.exp(-0.5 * (((yaws - prior[0] + 180) % 360 - 180) / prior[1]) ** 2)[:, None]
                j = sc.argmax(1)
                q = sc[np.arange(len(j)), j]
                for n in np.argsort(-q)[:25]:
                    out.append(dict(yaw=float(yaws[n] % 360), pitch=float(p0 + math.degrees(math.atan(slide[j[n]] / fk))), roll=float(r0), f=foc, score=float(q[n])))
    out.sort(key=lambda o: -o["score"])
    keep = []
    for o in out:
        if all(abs((o["yaw"] - q["yaw"] + 180) % 360 - 180) > 3 or abs(o["pitch"] - q["pitch"]) > 2 or abs(math.log(o["f"] / q["f"])) > 0.12 for q in keep):
            keep.append(o)
        if len(keep) >= 14:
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


# ------------------------------------------------------------------------------------------------ sliding onto the edges

NAMES = ("x", "y", "z", "yaw", "pitch", "roll", "f")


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
          at: tuple[float, float] = (0.0, 0.0), centre: tuple[float, float] | None = None, sky: np.ndarray | None = None, ignore: np.ndarray | None = None, pins: list | None = None, guess: Camera | None = None, lens: bool = False, log=print) -> Fit:
    """`at` is the given spot in world metres (east, south). `pins` are dicts with `world` (x, y, z) and `px` (x, y in the photo's own pixels)."""
    h, w = image.shape[:2]
    s = WORK / max(h, w)
    H, W = round(h * s), round(w * s)
    cx, cy = (W / 2, H / 2) if centre is None else (centre[0] * W, centre[1] * H)
    seen = look(image, sky, ignore)
    f0 = H / 2 / math.tan(math.radians(vfov or 50) / 2)
    ground = float(world.height(*at)[0])
    base = Camera(W, H, at[0], ground + eye, at[1], bearing or 0, 0, 0, f0, cx, cy)
    if guess is not None:
        base = guess.scaled(W)
    P = [dict(q, px=[q["px"][0] * s, q["px"][1] * s]) for q in pins or []]
    fit = Fit(base, "exif")
    fit.debug["seen"] = seen

    # --- which way
    if guess is None and len(P) < (2 if fov_known else 3):
        # once with everything standing, once looking past what is near: a gate or a parked car is not the horizon
        fans = [sight.fan(world, base.position, 0, 359.9, 0.1, start=near) for near in (1.5, 90)]
        fs = [f0] if fov_known else [f0 * k for k in (0.55, 0.65, 0.77, 0.9, 1.0, 1.15, 1.35, 1.6, 2.0, 2.6)]
        found = sorted((b for F in fans for b in bearings(seen, F.az, F.skyline, fs, cx, cy, None if bearing is None else (bearing, bearing_sigma))), key=lambda b: -b["score"])
        # the best few are each slid onto the edges, and the one that explains most of the outline wins
        tried = []
        for b in found[:12]:
            c = replace(base, yaw=b["yaw"], pitch=b["pitch"], roll=b["roll"], f=b["f"])
            half = math.degrees(math.atan(W / 2 / c.f)) + 6
            L = _outline(world, c, half, 0.06)
            for reach in (14, 7):
                c, _ = refine(seen, c, lambda _: L, dict(yaw=2.0, pitch=2.0, roll=1.5, f=0.03 if fov_known else 0.12), c.position, reach, sky_only=False, rounds=2)
            tried.append(dict(b, camera=c, agree=agreement(seen, c, L)))
        tried.sort(key=lambda b: -b["agree"])
        fit.debug["found"] = tried
        if tried:
            b = tried[0]
            apart = [q for q in tried[1:] if abs((q["camera"].yaw - b["camera"].yaw + 180) % 360 - 180) > 2 or abs(q["camera"].pitch - b["camera"].pitch) > 1.5]
            fit.margin = b["agree"] - (apart[0]["agree"] if apart else 0)
            fit.explained = b["agree"]
            base = b["camera"]
            fit.method = "skyline"
            log(f"skyline: bearing {base.yaw:.1f}, {b['agree']:.0%} of the outline explained, {fit.margin:.0%} ahead of the next reading")
        else:
            log("no skyline to go by")
    elif guess is None:
        base = _from_pins(base, P, accuracy, fov_known, guess is not None, bearing)
        fit.method = "pins"
    if fit.method == "exif" and guess is None and not P:
        fit.camera = base
        fit.notes.append("nothing in the photo could be matched to the terrain; this is the camera's own record of where it pointed")
        return fit

    # --- slide
    fixed = sight.marks(world) + sight.edges(world)

    def lines(c: Camera, near: bool = False):
        half = math.degrees(math.atan(W / 2 / c.f)) + 4
        step = 0.12 if near else max(0.02, math.degrees(1 / c.f) * 1.5)
        fan = sight.fan(world, c.position, c.yaw - half, c.yaw + half, step, far=300 if near else 120000)
        L = fixed.take(np.nonzero(np.hypot(fixed.P[:, 0] - c.x, fixed.P[:, 2] - c.z) < 2500)[0])
        L = L.take(np.nonzero(fan.sees(L.P))[0]) if len(L.P) else L
        # far off, a shore or a kerb a metre wide is not an edge anybody can see
        return (sight.silhouettes(fan) if near else _outline(world, c, half, step, fan)) + L

    eye0 = np.array([at[0], ground + eye, at[1]])
    angle = dict(yaw=2.0, pitch=2.0, roll=1.5)
    foc = dict(f=0.03 if fov_known else 0.25)
    move = dict(x=accuracy, y=0.7, z=accuracy)
    cam, info = refine(seen, base, lines, angle | foc, eye0, 22, P, rounds=2)
    if accuracy > 2:
        cam = _shuffle(world, seen, cam, lines, accuracy, eye, log)
    eye0 = np.array([cam.x, cam.y, cam.z])
    for reach, rounds in ((16, 3), (8, 3), (4.5, 3)):
        cam, info = refine(seen, cam, lines, {k: v * (0.5 if reach < 16 else 1) for k, v in (angle | foc | move).items()}, eye0, reach, P, rounds=rounds, lens=lens and reach < 8)
        r = np.abs(info["residual"])
        log(f"  within {reach:g} px: median {np.median(r):.1f} px over {info['n']} points, moved {math.hypot(cam.x - at[0], cam.z - at[1]):.1f} m")
    fit.camera = cam
    r, ww = info["residual"], info["weight"]
    fit.points = int(len(r))
    fit.median_px = float(np.median(np.abs(r))) if len(r) else None
    fit.rms_px = float(np.sqrt(np.average(np.minimum(r**2, 144), weights=ww))) if len(r) else None
    fit.explained = agreement(seen, cam, lines(cam))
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
    fit.debug.update(info=info, lines=lines)
    return fit


def _shuffle(world, seen: Seen, cam: Camera, lines, accuracy: float, eye: float, log) -> Camera:
    """Mountains say which way; only what is near says exactly where. Try standing at a grid of spots inside the GPS's
    own error, and take the one from which the near things line up best."""
    from concurrent.futures import ThreadPoolExecutor
    step = max(1.5, accuracy / 4)
    t = np.arange(-math.ceil(1.6 * accuracy / step), math.ceil(1.6 * accuracy / step) + 1) * step
    spots = [(cam.x + dx, cam.z + dz) for dx in t for dz in t if math.hypot(dx, dz) <= 1.6 * accuracy + 0.1]

    def score(p):
        c = replace(cam, x=p[0], z=p[1], y=float(world.height(p[0], p[1])[0]) + eye)
        L = lines(c, near=True)
        d = np.hypot(L.P[:, 0] - c.x, L.P[:, 2] - c.z)
        L = L.take(np.nonzero(d < 250)[0])
        return agreement(seen, c, L, 5) * math.exp(-0.5 * (math.hypot(p[0] - cam.x, p[1] - cam.z) / (1.2 * accuracy)) ** 2), c

    with ThreadPoolExecutor(4) as ex:
        got = list(ex.map(score, spots))
    here = next(g[0] for g, p in zip(got, spots) if p == (cam.x, cam.z))
    best = max(got, key=lambda g: g[0])
    if best[0] > here + 0.02:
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


def _from_pins(base: Camera, pins: list, accuracy: float, fov_known: bool, have_guess: bool, bearing: float | None) -> Camera:
    """A camera from matched points alone, tried from every bearing so no first guess is needed."""
    X, u = np.array([p["world"] for p in pins], float), np.array([p["px"] for p in pins], float)
    toward = math.degrees(math.atan2(*(np.array([1, -1]) * (X[:, [0, 2]].mean(0) - [base.x, base.z]))))
    best = None
    for yaw in ([base.yaw] if have_guess else [toward, toward - 25, toward + 25] + ([] if bearing is None else [bearing])):
        for k in (1.0,) if fov_known or have_guess else (0.6, 1.0, 1.7):
            c0 = replace(base, yaw=yaw, f=base.f * k)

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
