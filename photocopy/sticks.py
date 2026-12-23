"""Posts, poles, rails and braces: what is straight and round in a photo becomes a real log in the world.

A photo unfolded into a relief is a sheet: from beside, a gate post has a front and no back, its edge is as ragged as the pixels, and a brace that the
frame cuts ends in the air. But a pole is the simplest thing there is. Two ends, how thick it is along the way, and the wood the photo shows on it say
all of it, and the rest of it, behind and past the edge of the photo, follows."""
from __future__ import annotations

from dataclasses import dataclass

import cv2
import numpy as np
from scipy import ndimage

from .camera import Camera


@dataclass
class Stick:
    a: np.ndarray  # one end and the other, in pixels of the photo; a is the lower
    b: np.ndarray
    r: np.ndarray  # half its width in pixels, at even steps from a to b
    cut: tuple[bool, bool] = (False, False)  # is the end the photo's edge, and not its own
    clear: float = 1.0  # along how much of it something else is seen on both sides

    @property
    def long(self) -> float:
        return float(np.hypot(*(self.b - self.a)))


def find(mask: np.ndarray, most: int = 80) -> list[Stick]:
    """The straight round things in a mask of what stands: along each the mask is about as wide all the way."""
    H, W = mask.shape
    m = np.pad(mask, 1, mode="edge").astype(np.uint8)
    D = cv2.distanceTransform(m, cv2.DIST_L2, 5)[1:-1, 1:-1]
    # the middle of whatever is there: no neighbour is deeper inside, on two sides at least
    ridge = np.zeros_like(mask)
    for dy, dx in ((0, 1), (1, 0), (1, 1), (1, -1)):
        one, two = (np.roll(D, (s * dy, s * dx), (0, 1)) for s in (1, -1))
        ridge |= (D >= one) & (D >= two) & (D > np.minimum(one, two) + 0.2)
    ridge &= (D > 1.4) & (D < 0.035 * W)
    left = ridge.astype(np.uint8) * 255
    out: list[Stick] = []
    seg = cv2.HoughLinesP(left, 1, np.pi / 720, 30, minLineLength=0.016 * W, maxLineGap=0.012 * W)
    if seg is None:
        return out
    seg = seg.reshape(-1, 4).astype(float)
    seg = seg[np.argsort(-np.hypot(seg[:, 2] - seg[:, 0], seg[:, 3] - seg[:, 1]))][:1500]
    y, x = np.nonzero(ridge)
    P, R, free = np.column_stack([x, y]).astype(float), D[y, x].astype(float), np.ones(len(x), bool)

    def fit(s):
        """The stick along one line of middles, as far as it goes either way."""
        a, b = s[:2], s[2:]
        for _ in range(3):
            d = (b - a) / max(np.hypot(*(b - a)), 1e-6)
            t, off = (P - a) @ d, np.abs((P - a) @ [-d[1], d[0]])
            on = free & (off < 3) & (t > -2) & (t < np.hypot(*(b - a)) + 2)
            if on.sum() < 12:
                return None
            r = np.median(R[on])
            on = free & (off < max(1.5, 0.45 * r)) & (np.abs(R - r) < 0.45 * r + 1)
            t = t[on]
            order = np.argsort(t)
            t, Q = t[order], P[on][order]
            # what crosses it hides it for a little; past a longer gap it is another thing
            mid = np.searchsorted(t, np.hypot(*(b - a)) / 2)
            gap = np.flatnonzero(np.diff(t) > max(7 * r, 0.012 * W))
            lo, hi = gap[gap < mid].max(initial=-1) + 1, gap[gap >= mid].min(initial=len(t) - 1) + 1
            t, Q = t[lo:hi], Q[lo:hi]
            if len(t) < 12:
                return None
            c = Q.mean(0)
            d = np.linalg.svd(Q - c, full_matrices=False)[2][0]
            s = (Q - c) @ d
            a, b = c + d * s.min(), c + d * s.max()
        return a, b, r, len(np.unique(np.round(s))) / max(np.ptp(s), 1)

    for _ in range(3 * most):
        best = None
        for s in seg[:400]:
            if best is not None and np.hypot(*(s[2:] - s[:2])) * 1.6 < best[0]:
                break
            got = fit(s)
            if got is None:
                continue
            long = np.hypot(*(got[1] - got[0]))
            if got[3] < 0.55 or long < max(9 * got[2], 0.016 * W):
                continue
            if best is None or long * got[3] > best[0]:
                best = long * got[3], *got
        if best is None or len(out) >= most:
            break
        _, a, b, r, _ = best
        if a[1] < b[1]:
            a, b = b, a
        s = _measure(mask, D, a, b, r)
        if s is not None:
            out.append(s)
            r = 1.25 * float(s.r.mean())
        d = (b - a) / np.hypot(*(b - a))
        t, off = (P - a) @ d, np.abs((P - a) @ [-d[1], d[0]])
        free &= ~((off < 0.9 * r + 1) & (t > -r) & (t < np.hypot(*(b - a)) + r))
        # and the lines that ran along it
        t, off = ((seg.reshape(-1, 2, 2) - a) @ d), np.abs((seg.reshape(-1, 2, 2) - a) @ [-d[1], d[0]])
        seg = seg[~((off < 0.9 * r + 1).all(1) & (t > -2 * r).all(1) & (t < np.hypot(*(b - a)) + 2 * r).all(1))]
        if not len(seg):
            break
    return out


def _measure(mask, D, a, b, r) -> Stick | None:
    """How thick it is along the way, and where its ends are: the middles stop half a width short of them."""
    H, W = mask.shape
    d = (b - a) / np.hypot(*(b - a))
    inside = lambda p: 0 <= p[0] < W and 0 <= p[1] < H
    ends, cut = [], []
    side = np.array([-d[1], d[0]])
    on = lambda p: inside(p) and bool(mask[int(p[1]), int(p[0])])
    alone = lambda p: on(p + .6 * r * side) and on(p - .6 * r * side) and not on(p + 1.9 * r * side) and not on(p - 1.9 * r * side)
    for p, way in ((a, -d), (b, d)):
        q, seen = p.copy(), True
        for i in range(int(6 * r) + 2):
            if i > 2.2 * r and not alone(q + way):  # further than that only while it is plainly the same pole
                break
            if not inside(q + way):
                seen = False
                break
            if not mask[int(q[1] + way[1]), int(q[0] + way[0])]:
                break
            q = q + way
        ends.append(q)
        cut.append(not seen or min(q[0], q[1], W - 1 - q[0], H - 1 - q[1]) < 3)
    a, b = ends
    n = max(5, int(np.hypot(*(b - a)) / max(2 * r, 6)))
    at = a + np.linspace(0, 1, n)[:, None] * (b - a)
    across = np.array([-d[1], d[0]])
    w = np.full((n, 2), np.nan)
    for i, p in enumerate(at):
        for j, s in enumerate((1, -1)):
            k = np.arange(1, int(2 * r) + 3)
            q = np.round(p + s * across * k[:, None]).astype(int)
            ok = (q[:, 0] >= 0) & (q[:, 0] < W) & (q[:, 1] >= 0) & (q[:, 1] < H)
            on = np.zeros(len(k), bool)
            on[ok] = mask[q[ok, 1], q[ok, 0]]
            if on.all() or not ok.all():  # something else begins there
                continue
            w[i, j] = np.argmin(on) + 0.5
    both = np.isfinite(w).all(1)
    if both.sum() < max(3, 0.3 * n):  # with nothing seen past it on either side it is a streak in a bush, not a pole
        return None
    t = np.linspace(0, 1, n)
    half = float(np.median(w[both].mean(1)))
    if np.median(np.abs(w[both].mean(1) - half)) > 0.22 * half + 0.4 or np.hypot(*(b - a)) < 7 * half:
        return None
    # the middle of the mask is only good to a pixel: its two sides say where the axis runs
    off, good = (w[:, 0] - w[:, 1]) / 2, both & (np.abs(w.mean(1) - half) < 0.4 * half)
    if good.sum() >= 4 and np.ptp(t[good]) > 0.4:
        k = _line(t[good], off[good], 0.15 * half + 0.3)
        a, b = a + across * np.clip(np.polyval(k, 0), -half, half), b + across * np.clip(np.polyval(k, 1), -half, half)
        base = np.clip(np.polyval(_line(t[good], w.mean(1)[good], 0.12 * half + 0.2), t), 0.75 * half, 1.3 * half)
    else:
        base = np.full(n, half)
    bumps = np.where(good, w.mean(1) - base, 0)
    bumps = ndimage.gaussian_filter1d(np.clip(np.nan_to_num(bumps), -0.12 * half, 0.12 * half), 1.0)
    return Stick(a, b, (base + bumps).astype(np.float32), (bool(cut[0]), bool(cut[1])), float(both.mean()))


def _line(t: np.ndarray, v: np.ndarray, give: float) -> np.ndarray:
    """A straight line through most of the points, whatever the rest do."""
    k = np.array([0, np.median(v)])
    for _ in range(6):
        k = np.polyfit(t, v, 1, w=1 / (1 + ((v - np.polyval(k, t)) / give) ** 2))
    return k


ROWS, WIDE = 48, 2048  # the wood of each lies in a strip of its own, as many pixels long as in the photo


def wood(image: np.ndarray, s: Stick, free: np.ndarray) -> tuple[np.ndarray, float] | None:
    """What a stick is made of: the photo along it, laid straight, in linear light, with the light on it taken off, for it is round and was
    bright on one side; and how rough it is, 0 for paint and steel, 1 for weathered wood. `free` says where nothing else is before it."""
    from .dress import linear
    n = int(np.clip(s.long, 64, WIDE - 8))
    d = (s.b - s.a) / s.long
    t, v = np.meshgrid(np.linspace(0, 1, n), np.linspace(-0.82, 0.82, ROWS))
    r = np.interp(t[0], np.linspace(0, 1, len(s.r)), s.r)
    x = (s.a[0] + t * (s.b - s.a)[0] - d[1] * v * r).astype(np.float32)
    y = (s.a[1] + t * (s.b - s.a)[1] + d[0] * v * r).astype(np.float32)
    lin = np.maximum(linear(cv2.remap(image, x, y, cv2.INTER_AREA if s.r.mean() > 30 else cv2.INTER_LINEAR, borderMode=cv2.BORDER_REPLICATE)), 2e-3)
    ok = cv2.remap(free.astype(np.uint8), x, y, cv2.INTER_NEAREST) > 0
    if ok.mean() < 0.15:
        return None
    lg = np.log(lin)
    mid = np.median(lg[ok], 0)
    # a glint on the windscreen, a leaf before it, a patch of sky where the mask was a pixel wide of it: not its wood
    far = np.abs(lg - mid)
    give = 3.0 * np.median(far[ok], 0) + 0.12
    tint = (lg - lg.mean(-1, keepdims=True)) - (mid - mid.mean())
    ok &= (far < np.maximum(give, 0.5)).all(-1) & (np.abs(tint).max(-1) < 0.3)
    # grass at its foot, a beam across it: whole stretches that are much brighter or darker than most of it
    along = np.array([np.median(lg[ok[:, x], x].mean(-1)) if ok[:, x].sum() > 6 else np.nan for x in range(n)])
    if np.isfinite(along).sum() < 24:
        return None
    ok &= np.abs(np.nan_to_num(along, nan=9.0) - np.nanmedian(along))[None] < 0.55
    if ok.mean() < 0.12:
        return None
    side = np.array([np.median(lg[i][ok[i]].mean(-1)) if ok[i].sum() > 8 else np.nan for i in range(ROWS)])
    side = np.interp(np.arange(ROWS), np.flatnonzero(np.isfinite(side)), side[np.isfinite(side)])
    side = ndimage.gaussian_filter1d(side, 3)
    lg = lg - (side - np.median(side))[:, None, None]
    m = ok.astype(np.float32)
    broad = ndimage.gaussian_filter1d((lg.mean(-1) * m).sum(0), n / 8) / np.maximum(ndimage.gaussian_filter1d(m.sum(0), n / 8), 1e-3)
    lg = lg - 0.6 * (broad - np.median(broad))[None, :, None]
    lg = _patched(lg, ok, float(s.r.mean()))
    rough = float(np.clip((lg.mean(-1)[ok].std() - 0.04) / 0.16, 0, 1))
    return np.exp(lg).astype(np.float32), rough


def _patched(lg: np.ndarray, ok: np.ndarray, wide: float) -> np.ndarray:
    """Where a rail crosses it, or a leaf, or a glint, there is wood of the same colour with streaks as strong as its own, softly joined."""
    rng = np.random.default_rng(lg.shape[1])
    mid, own = np.median(lg[ok], 0), lg.mean(-1)
    # its streaks run along it, some for a hand's breadth and some for an arm's length
    streak = sum(k * (v := ndimage.gaussian_filter(rng.standard_normal(ok.shape), size, mode="wrap")) / v.std() for k, size in ((.6, (.8, 18)), (.55, (1.8, 60)), (.4, (4, 25))))
    much = min(float(np.std(own[ok])), 0.22)
    made = mid + (streak * much)[..., None]
    sure = ndimage.binary_erosion(ndimage.binary_opening(ok, np.ones((3, 5))), iterations=1, border_value=1)
    w = np.clip(ndimage.gaussian_filter(sure.astype(np.float32), (1.5, 5)) * 1.6 - 0.6, 0, 1)[..., None] * ok[..., None]
    # (and what little of the photo is left on a pole that is mostly hidden would be a patch on it, and on a thin one it is a blur)
    w = w * np.clip((ok.mean() - 0.15) / 0.25, 0, 1) * np.clip((wide - 5) / 8, 0, 1)
    return lg * w + made * (1 - w)


def stand(u: dict, world, image: np.ndarray, alpha: np.ndarray, shown: dict | None = None, sun: tuple[float, float] | None = None) -> tuple[list[dict], np.ndarray, np.ndarray] | None:
    """The sticks of one unfolded photo, stood up in the world: what the viewer draws them by, the picture of their wood, and which of the photo's
    distances they take the place of. `alpha` is what stands, 0 to 255, in the photo's own pixels; `shown`, what the photo says of the colours of the ground (dress.py),
    and `sun` how high it stood and its bearing in degrees."""
    q, flat, c = u["near"], u.get("flat"), u["camera"]
    if flat is None or not flat.any():
        return None
    (h, w), (H, W) = q.shape, image.shape[:2]
    k = W / w
    big = cv2.resize(((q > 1 / 60) & (q < 1 / 2.7)).astype(np.uint8), (W, H), interpolation=cv2.INTER_NEAREST) > 0
    mask = (alpha > 127) & big
    F = -c.rotation()[:, 2]
    gain = _light(c, shown, sun)
    out, strips, places = [], [], []
    for s in find(mask):
        t = np.linspace(0.02, 0.98, 60)
        P = (s.a + t[:, None] * (s.b - s.a)) / k
        r, x = np.clip(P[:, 1].astype(int), 0, h - 1), np.clip(P[:, 0].astype(int), 0, w - 1)
        on = q[r, x] > 0
        if on.mean() < 0.6:
            continue
        # one over the distance runs evenly along whatever is straight
        line = _line(t[on], q[r, x][on], 0.02 * float(np.median(q[r, x][on])))
        near = np.polyval(line, [0, 1])
        if near.min() <= 1 / 60 or near.max() > 1 / 2.7 or near.max() > 4 * near.min():
            continue
        fits = (np.abs(q[r, x] / np.polyval(line, t) - 1) < 0.06).mean()
        if fits < 0.6 or flat[r, x].mean() < 0.4 and (s.clear < 0.6 or fits < 0.75):
            continue
        before = cv2.resize((q > 0).astype(np.float32), (W, H), interpolation=cv2.INTER_NEAREST) > 0
        got = wood(image, s, before & (alpha > 200))
        if got is None:
            continue
        strip, rough = got
        ends = np.stack([s.a, s.b]) / k
        R = c.rays(ends)
        E = c.position + R * (1 / near / (R @ F))[:, None]
        rad = s.r / k / c.f / np.interp(np.linspace(0, 1, len(s.r)), [0, 1], near)
        long = float(np.linalg.norm(E[1] - E[0]))
        if not 0.7 < long < 40 or rad.max() > 0.6:
            continue
        over = [float(e[1] - np.ravel(world.height(e[0], e[2]))[0]) for e in E]
        level = abs(E[1][1] - E[0][1]) < 0.3 * long
        if max(over) < 0.55 or level and rad.mean() > 0.08 and (max(over) < 0.9 or max(over) < 1.8 and rad.max() > 1.55 * rad.min()):  # a bank of grass, the kerb
            continue
        # a foot in the grass, or past the edge of the photo, stands on the ground all the same
        on_past = _foot(E, bool(s.cut[0]), world)
        out.append(dict(a=[round(float(v), 3) for v in E[0]], b=[round(float(v), 3) for v in E[1]], r=[round(float(v), 4) for v in np.interp(np.linspace(0, 1, min(len(rad), 24)), np.linspace(0, 1, len(rad)), rad)],
                        row=0, long=strip.shape[1], past=round(on_past, 3), rough=round(rough, 2)))
        strip = strip * gain
        strip *= min(1, 0.38 / max(float(np.median(strip.mean(-1))), 1e-3))  # (nothing that stands in the weather is whiter)
        strips.append(np.pad(strip, ((2, 2), (0, WIDE - strip.shape[1]), (0, 0)), mode="edge"))
        poly = lambda grow: np.vstack([m + n for m, n in ((s.a + tt * (s.b - s.a), side * grow * np.array([-(s.b - s.a)[1], (s.b - s.a)[0]]) / s.long) for side, tts in ((1, (0, 1)), (-1, (1, 0))) for tt in tts)])
        over = np.zeros((H, W), np.uint8)
        cv2.fillPoly(over, [np.int32(np.round(poly(1.1 * float(s.r.max()) + 0.5 * k)))], 1)
        over = cv2.resize(over, (w, h), interpolation=cv2.INTER_AREA) > 0
        yy, xx = np.nonzero(over)
        al = np.clip((((np.column_stack([xx, yy]) + 0.5) - ends[0]) @ (ends[1] - ends[0])) / ((ends[1] - ends[0]) ** 2).sum(), 0, 1)
        same = np.abs(q[yy, xx] / np.polyval(line, al) - 1) < 0.12
        places.append((yy[same], xx[same]))
    whole = _built(out)
    out, strips, places = ([v for v, k in zip(some, whole) if k] for some in (out, strips, places))
    if not out:
        return None
    taken = np.zeros(q.shape, np.uint8)
    for i, (s, at) in enumerate(zip(out, places)):
        s["row"] = i * (ROWS + 4)
        taken[at] = 1
    # one is darker than the rest for lying in their shade more often than for its wood
    lum = np.array([np.log(np.median(v[..., 1])) for v in strips])
    strips = [v * np.exp(0.6 * max(0.0, np.median(lum) - k)) for v, k in zip(strips, lum)]
    # nor is any timber out in the weather as dark as it looks against a bright sky
    strips = [v * max(1.0, 0.14 / float(np.median(v.mean(-1)))) ** 0.9 for v in strips]
    return out, np.concatenate(strips), taken > 0


def _built(sticks: list[dict], post: float = 0.045, by: float = 0.7) -> list[bool]:
    """Which of them somebody built: what is nailed together has a post in it. Thin ones by themselves are the stalks of a thistle."""
    n = len(sticks)
    group = list(range(n))
    P = [np.linspace(s["a"], s["b"], 40) for s in sticks]
    for i in range(n):
        for j in range(i):
            if np.linalg.norm(P[i][:, None] - P[j][None], axis=-1).min() < by:
                group = [group[j] if g == group[i] else g for g in group]
    stout = {g for g, s in zip(group, sticks) if np.mean(s["r"]) >= post}
    return [g in stout for g in group]


def without(alpha: np.ndarray, taken: np.ndarray) -> np.ndarray:
    """What still stands of the photo once the sticks have taken over: neither they nor the knots, the bark and the soft pixels along their edges."""
    H, W = alpha.shape
    k = W / taken.shape[1]
    of = cv2.resize(taken.astype(np.uint8), (W, H), interpolation=cv2.INTER_NEAREST)
    size = lambda v: np.ones((2 * max(1, round(v * k / 2)) + 1,) * 2, np.uint8)
    rest = ((alpha > 40) & (of == 0)).astype(np.uint8)
    body = cv2.dilate(cv2.morphologyEx(rest, cv2.MORPH_OPEN, size(2)), size(2))
    left = np.where((of > 0) | (body == 0) & (cv2.dilate(of, size(10)) > 0), 0, alpha).astype(np.uint8)
    # nor scraps too small to be anything
    n, tag, stat, _ = cv2.connectedComponentsWithStats((left > 40).astype(np.uint8), connectivity=8)
    scrap = stat[:, cv2.CC_STAT_AREA] < (0.011 * W) ** 2
    scrap[0] = False
    left[cv2.dilate(scrap[tag].astype(np.uint8), np.ones((3, 3), np.uint8)) > 0] = 0
    return left


def _foot(E: np.ndarray, cut: bool, world) -> float:
    """How far a stick goes on below its lower end, in metres."""
    d = (E[0] - E[1]) / np.linalg.norm(E[0] - E[1])
    if d[1] > -0.35:
        return 0.0
    over = lambda s: (p := E[0] + d * s)[1] - float(np.ravel(world.height(p[0], p[2]))[0])
    if not cut and over(0) > (2.0 if d[1] < -0.95 else 1.2):  # it hangs, or leans on something; an upright one stands behind whatever hides its foot
        return 0.0
    for s in np.arange(0, 14, 0.1):
        if over(s) < -0.3:
            return float(s)
    return 0.0


def _light(c: Camera, shown: dict | None, sun: tuple[float, float] | None) -> np.ndarray:
    """What to multiply the photo by to have the wood itself, and not the wood in that light. The ground's own colour is known, but
    the ground lay in the sun; what stands on it shows the photographer the side that faces the photographer."""
    from . import dress
    if not shown or (much := dress._shared(shown)) is None:
        return np.full(3, 0.8)
    gain = np.clip(dress.unedited(shown, np.array([0.12, 0.09, 0.06])) * np.exp(-much), 0.15, 4)
    if sun is None or sun[0] < 4:
        return gain
    up, turn = np.radians(sun[0]), np.radians(sun[1] - c.yaw - 180)
    sky, beam = np.array([0.11, 0.15, 0.23]), np.array([1.0, 0.93, 0.8]) * min(1, np.sin(up) + 0.35)
    lies = beam * np.sin(up) + sky
    # over the half of a round post that is seen
    a = np.linspace(-1.2, 1.2, 25)
    stands = beam * np.cos(up) * (np.maximum(np.cos(a - turn), 0) * np.cos(a)).sum() / np.cos(a).sum() + 0.5 * sky + 0.5 * 0.18 * lies
    return gain * np.clip(lies / stands, 0.6, 5)


def save(path, strips: np.ndarray) -> None:
    from PIL import Image
    v = np.clip(strips, 0, 1)
    v = np.where(v <= 0.0031308, 12.92 * v, 1.055 * v ** (1 / 2.4) - 0.055)
    Image.fromarray(np.uint8(np.round(v * 255))).save(path, quality=90, method=5)
