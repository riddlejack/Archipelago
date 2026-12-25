"""Posts, poles, rails and braces: what is straight and round in a photo becomes a real log in the world.

A photo unfolded into a relief is a sheet: from beside, a gate post has a front and no back, its edge is as ragged as the pixels, and a brace that the
frame cuts ends in the air. But a pole is the simplest thing there is. Two ends, how thick it is along the way, and the wood the photo shows on it say
all of it, and the rest of it, behind and past the edge of the photo, follows."""
from __future__ import annotations

from dataclasses import dataclass, replace

import cv2
import numpy as np
from . import nd as ndimage

from .camera import Camera
SHAVED = .005  # of the photo's width: so much of a log is left along its edge where its own picture is a little crooked
EDGE = .012  # of the photo's width: what ends so close to its side goes on beyond it
SILVER, GREYS = np.array([.33, .30, .262]), (.045, .078)  # bare wood after some twenty winters, and between which radii in metres it has got there


@dataclass
class Stick:
    a: np.ndarray  # one end and the other, in pixels of the photo; a is the lower
    b: np.ndarray
    r: np.ndarray  # half its width in pixels, at even steps from a to b
    cut: tuple[bool, bool] = (False, False)  # is the end the photo's edge, and not its own
    clear: float = 1.0  # along how much of it something else is seen on both sides
    bend: np.ndarray | None = None  # how far its middle lies beside the straight line from a to b, pixels, at the same steps: no log is straight
    sure: bool = False  # its own distances are those of one straight thing from end to end: it stops where it seems to

    @property
    def long(self) -> float:
        return float(np.hypot(*(self.b - self.a)))

    @property
    def side(self) -> np.ndarray:
        d = (self.b - self.a) / self.long
        return np.array([-d[1], d[0]])

    def middle(self, t) -> np.ndarray:
        """Where its middle is, so far along it, 0 to 1."""
        t = np.atleast_1d(t)
        P = self.a + t[:, None] * (self.b - self.a)
        return P if self.bend is None else P + np.interp(t, np.linspace(0, 1, len(self.bend)), self.bend)[:, None] * self.side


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
    return _joined(out)


def _again(mask: np.ndarray, sticks: list[Stick], image: np.ndarray) -> list[Stick]:
    """With the short posts the first look took for a part of something else: rails nailed across them and the tall post they lean on had
    grown into one with them. Without those, and with the gaps the rails leave closed, they stand by themselves."""
    H, W = mask.shape
    m, up = mask.astype(np.uint8), lambda s: abs((s.b - s.a)[1]) > 0.9 * s.long
    clear = [s for s in sticks if s.long > 0.07 * W and s.clear > 0.6]
    if not any(map(up, clear)):
        return sticks
    for s in clear:
        cv2.polylines(m, [np.int32(np.round(s.middle(np.linspace(0, 1, 40))))], False, 0, int(2 * s.r.mean() + 5))
    tall = lambda v, wide=1: np.ones((round(v * W) | 1, wide), np.uint8)
    m = cv2.morphologyEx(cv2.morphologyEx(m, cv2.MORPH_CLOSE, tall(0.016)), cv2.MORPH_OPEN, tall(0.028, max(3, round(0.004 * W))))
    lum = cv2.GaussianBlur(image.astype(np.float32), (0, 0), 1.2)
    more = [_edged(s, lum) for s in find(m > 0) if up(s) and s.long > 0.045 * W and s.r.mean() > 0.0022 * W and s.clear > 0.8]
    over = lambda s, o: abs(((s.a + s.b) / 2 - o.a) @ o.side) < 0.8 * max(s.r.mean(), o.r.mean()) and up(s) and s.long < 1.5 * o.long
    return [s for s in sticks if not any(over(s, o) for o in more)] + more


def _edged(s: Stick, image: np.ndarray) -> Stick:
    """The same one as wide as the photo shows it, where a neighbour had bitten into its outline: out to the sharpest edge on either side."""
    H, W = image.shape[:2]
    r, T = float(s.r.mean()), s.middle(np.linspace(0.08, 0.8, 60))
    at = lambda off: image[tuple(np.clip(np.round(T + off * s.side).astype(int), 0, (W - 1, H - 1)).T[::-1])]
    O = np.arange(0.7 * r, 2.8 * r + 3, 0.5)
    lo, hi = (float(O[np.argmax([np.abs((at(way * (o + 1.5)) - at(way * (o - 1.5))).mean(0)).sum() - 0.8 * abs(o - r) for o in O])]) for way in (-1, 1))
    return Stick(s.a + (hi - lo) / 2 * s.side, s.b + (hi - lo) / 2 * s.side, s.r * (hi + lo) / 2 / r, s.cut, s.clear, s.bend)


def _laddered(sticks: list[Stick]) -> list[Stick]:
    """The rails of one gate or fence begin and end together. One that was lost against the grass halfway goes on as far as the others above and below it."""
    out = list(sticks)
    level = [s for s in sticks if abs((s.b - s.a)[1]) < 0.3 * s.long and s.r.mean() < 14]
    for i, s in enumerate(sticks):
        if not any(s is o for o in level) or any(s.cut):
            continue
        d = (s.b - s.a) / s.long
        ends = []
        for o in level:
            e = np.sort([(o.a - s.a) @ d, (o.b - s.a) @ d])
            if o is not s and 1.2 * s.long < o.long < 2.4 * s.long and abs(s.side @ (o.b - o.a)) / o.long < 0.06 and abs((o.a + o.b - s.a - s.b) / 2 @ s.side) < 0.35 * o.long and e[0] < 0.1 * s.long and e[1] > 0.9 * s.long and 1 / 1.7 < o.r.mean() / s.r.mean() < 1.7:
                ends.append(e)
        if len(ends) < 2:
            continue
        lo, hi = np.median(ends, 0)
        lo, hi = min(lo, 0.0), max(hi, s.long)
        t = np.linspace(lo, hi, len(s.r)) / s.long
        flat = None if s.bend is None else np.interp(t, np.linspace(0, 1, len(s.bend)), s.bend, left=0, right=0)
        out[i] = Stick(s.a + lo * d, s.a + hi * d, np.interp(t, np.linspace(0, 1, len(s.r)), s.r), s.cut, s.clear, flat)
    return out


def _joined(sticks: list[Stick]) -> list[Stick]:
    """What a beam or a leaf hides the middle of is found as two, one on the end of the other, and is one."""
    sticks = list(sticks)
    again = True
    while again:
        again = False
        for i, p in enumerate(sticks):
            for j, q in enumerate(sticks):
                if i == j or not 1 / 1.6 < p.r.mean() / q.r.mean() < 1.6 or p.cut[1] or q.cut[0]:
                    continue
                r, d, e = max(p.r.mean(), q.r.mean()), (p.b - p.a) / p.long, (q.b - q.a) / q.long
                gap = q.a - p.b
                if d @ e < np.cos(np.radians(5)) or not -6 * r < gap @ d < 9 * r or max(abs(gap @ [-d[1], d[0]]), abs(gap @ [-e[1], e[0]])) > 1.2 * r:
                    continue
                one = Stick(p.a, q.b, p.r, (p.cut[0], q.cut[1]), (p.clear * p.long + q.clear * q.long) / (p.long + q.long))
                D, long, n = (one.b - one.a) / one.long, one.long, len(p.r) + len(q.r)
                at = lambda s: (s.middle(np.linspace(0, 1, len(s.r))) - one.a)
                t = np.concatenate([at(p) @ D, at(q) @ D]) / long
                order, to = np.argsort(t), np.linspace(0, 1, n)
                one.r = np.interp(to, t[order], np.concatenate([p.r, q.r])[order]).astype(np.float32)
                off = np.interp(to, t[order], np.concatenate([at(p) @ one.side, at(q) @ one.side])[order])
                one.bend = ndimage.gaussian_filter1d(off, 1.0, mode="nearest").astype(np.float32)
                sticks = [s for k, s in enumerate(sticks) if k not in (i, j)] + [one]
                again = True
                break
            if again:
                break
    return sticks


def _parted(image: np.ndarray, mask: np.ndarray, s: Stick) -> list[Stick]:
    """Two logs laid one along the other are as wide as one together, with a dark line between them from end to end; a crack in a log runs a way and stops."""
    if s.r.mean() < 9 or s.long < 12 * s.r.mean():
        return [s]
    n, rows = int(s.long), np.linspace(-0.95, 0.95, 64)
    t = np.linspace(0, 1, n)
    r, P = np.interp(t, np.linspace(0, 1, len(s.r)), s.r), s.middle(t)
    X = P[None] + (rows[:, None] * r)[..., None] * s.side
    v = np.log(cv2.remap(image, X[..., 0].astype(np.float32), X[..., 1].astype(np.float32), cv2.INTER_LINEAR, borderMode=cv2.BORDER_REPLICATE).astype(np.float32).mean(-1) + 4)
    each = np.array([np.median(v[:, i:i + 24], 1) for i in range(0, n - 24, 24)])
    fine = ndimage.gaussian_filter1d(each, 1.2, 1) - ndimage.gaussian_filter1d(each, 7, 1)
    line = ndimage.uniform_filter1d(fine, 9, 0)[:, 20:44]  # (the line may wander along it, but slowly)
    where, deep = rows[20 + line.argmin(1)], -line.min(1)
    mid = float(np.median(where))
    if (deep > 0.07).mean() < 0.8 or (np.abs(where - mid) < 0.14).mean() < 0.75:
        # or an end with a step in it: nobody saws one log so
        mid, R = None, float(s.r.mean())
        for p, way in ((s.a, s.a - s.b), (s.b, s.b - s.a)):
            way = way / s.long
            U = np.arange(-3 * R, 3 * R)[:, None, None] * way + p + (np.array([-0.65, -0.35, 0.35, 0.65]) * R)[None, :, None] * s.side
            U = np.round(U).astype(int)
            if (U < 0).any() or (U[..., 0] >= mask.shape[1]).any() or (U[..., 1] >= mask.shape[0]).any():
                continue
            on = mask[U[..., 1], U[..., 0]]
            reach = np.where(on.all(0), len(on), np.argmin(on, 0)) / R
            if reach.min() > 0.5 and reach.max() < 5.9 and abs(reach[0] - reach[1]) < 0.45 and abs(reach[2] - reach[3]) < 0.45 and abs(reach[:2].mean() - reach[2:].mean()) > 0.7:
                mid = 0.0
        if mid is None:
            return [s]
    out = []
    for lo, hi in ((-1.0, mid), (mid, 1.0)):
        c, half = (lo + hi) / 2, (hi - lo) / 2
        one = Stick(s.a.copy(), s.b.copy(), s.r * half, s.cut, s.clear, (0 if s.bend is None else s.bend) + s.r * c)
        a, b = one.middle([0, 1])
        d = (b - a) / np.hypot(*(b - a))
        on = lambda p: 0 <= p[0] < mask.shape[1] and 0 <= p[1] < mask.shape[0] and bool(mask[int(p[1]), int(p[0])])
        ends = []
        for p, way in ((a, -d), (b, d)):  # each has its own ends
            for _ in range(int(5 * s.r.mean())):
                if not on(p + way):
                    break
                p = p + way
            for _ in range(int(3 * s.r.mean())):
                if on(p):
                    break
                p = p - way
            ends.append(p)
        T = np.linspace(0, 1, len(s.r))
        one.a, one.b = ends
        base = s.middle(T) + (s.r * c)[:, None] * s.side
        along = (base - one.a) @ ((one.b - one.a) / one.long) / one.long
        one.bend = np.interp(T, along, (base - one.a) @ one.side).astype(np.float32)
        one.bend -= np.interp(T, [0, 1], one.bend[[0, -1]])
        out.append(one)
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
    bend = np.zeros(n)
    if good.sum() >= 6 and np.ptp(t[good]) > 0.4:
        bend = np.interp(t, t[good], (off - np.polyval(k, t))[good])
        # (a step where something stands against it is not a bend)
        bend = ndimage.gaussian_filter1d(np.clip(ndimage.median_filter(bend, 5, mode="nearest"), -0.7 * half, 0.7 * half), 1.5, mode="nearest")
    bumps = np.where(good, w.mean(1) - base, 0)
    bumps = ndimage.gaussian_filter1d(np.clip(np.nan_to_num(bumps), -0.12 * half, 0.12 * half), 1.0)
    return Stick(a, b, (base + bumps).astype(np.float32), (bool(cut[0]), bool(cut[1])), float(both.mean()), bend.astype(np.float32))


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
    mid = s.middle(t[0])
    x = (mid[:, 0] - d[1] * v * r).astype(np.float32)
    y = (mid[:, 1] + d[0] * v * r).astype(np.float32)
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
    # (a knot or a split is as dark as it likes, if it is small and no other colour)
    knot = (lg - mid).mean(-1) < 0
    ok &= ((far < np.maximum(give, 0.5)).all(-1) | knot & (far < 1.4).all(-1)) & (np.abs(tint).max(-1) < 0.3)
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


def stand(u: dict, world, image: np.ndarray, alpha: np.ndarray, shown: dict | None = None, sun: tuple[float, float] | None = None, said: list[dict] | None = None) -> tuple[list[dict], np.ndarray, np.ndarray] | None:
    """The sticks of one unfolded photo, stood up in the world: what the viewer draws them by, the picture of their wood, and which of the photo's
    distances they take the place of. `alpha` is what stands, 0 to 255, in the photo's own pixels; `shown`, what the photo says of the colours of the ground (dress.py),
    and `sun` how high it stood and its bearing in degrees. `said` are the logs that somebody pointed at in the photo (`pointed`)."""
    q, flat, c = u["near"], u.get("flat"), u["camera"]
    if not said and (flat is None or not flat.any()):
        return None
    (h, w), (H, W) = q.shape, image.shape[:2]
    k = W / w
    big = cv2.resize(((q > 1 / 60) & (q < 1 / 2.7)).astype(np.uint8), (W, H), interpolation=cv2.INTER_NEAREST) > 0
    mask = (alpha > 127) & big
    F = -c.rotation()[:, 2]
    gain = _light(c, shown, sun)
    out, strips, places = [], [], []
    told = [_told(t, c, world, W, H) for t in said or []]
    lone = [] if flat is None or not flat.any() else _seen(_laddered([p for s in _again(mask, find(mask), image) for p in _parted(image, mask, s)]), q, flat, k)
    before = cv2.resize((q > 0).astype(np.float32), (W, H), interpolation=cv2.INTER_NEAREST) > 0
    found = _strapped(_braced(_crossed(_nailed(lone, mask), image, k * c.f), image, k * c.f), image) if lone else []
    for i, ((s, near), t) in enumerate(zip(told, said or [])):
        if t["foot"] == [t["a"]] and (held := _held(s, found)) is not None:  # as far off as what it is nailed to, and so many pixels thick
            told[i] = replace(s, r=(s.r * np.interp(np.linspace(0, 1, len(s.r)), [0, 1], held / near)).astype(np.float32)), held
    for s, near in [f for f in found if not any(_same(f[0], t[0]) for t in told)] + told:
        by_hand = any(s is t[0] for t in told)
        line = np.array([near[1] - near[0], near[0]])
        got = wood(image, s, np.ones((H, W), bool) if by_hand else before & (alpha > 200))
        if got is None:
            continue
        strip, rough = got
        ends = np.stack([s.a, s.b]) / k
        R = c.rays(ends)
        T = np.linspace(0, 1, len(s.r))
        E = c.position + R * (1 / near / (R @ F))[:, None]
        size = 1 / (k * c.f * np.interp(T, [0, 1], near))  # metres a pixel, on the way from one end to the other
        rad, bend = s.r * size, (np.zeros(len(s.r)) if s.bend is None else s.bend) * size
        long = float(np.linalg.norm(E[1] - E[0]))
        if not (0.2 if by_hand else 0.7) < long < 40 or rad.max() > 0.6:
            continue
        over = [float(e[1] - np.ravel(world.height(e[0], e[2]))[0]) for e in E]
        level = abs(E[1][1] - E[0][1]) < 0.3 * long
        if not by_hand and (max(over) < 0.55 or level and rad.mean() > 0.08 and (max(over) < 1.25 or max(over) < 1.8 and rad.max() > 1.55 * rad.min())):  # a bank of grass, the kerb
            continue
        hue = np.median((strip * gain).reshape(-1, 3), 0)
        if not by_hand and (hue[1] > .95 * hue[0] and hue[1] > 1.3 * hue[2] or hue[1] > .9 * hue[0] and hue[0] > 1.8 * hue[2]):  # no wood is green, nor straw: stalks and brush in a row
            continue
        # a foot in the grass, or past the edge of the photo, stands on the ground all the same
        on_past = _foot(E, not by_hand and bool(s.cut[0]), world)
        few = lambda v: [round(float(x), 4) for x in np.interp(np.linspace(0, 1, min(len(v), 32)), T, v)]
        out.append(dict(a=[round(float(v), 3) for v in E[0]], b=[round(float(v), 3) for v in E[1]], r=few(rad), bend=few(bend), row=0,
                         long=strip.shape[1], past=round(on_past, 3), rough=round(rough, 2), stands=on_past > 0 or min(over) < 2, told=by_hand))
        strip = strip * gain
        strip *= min(1, 0.42 / max(float(np.median(strip.mean(-1))), 1e-3))  # (nothing that stands in the weather is whiter)
        strips.append(np.pad(strip, ((2, 2), (0, WIDE - strip.shape[1]), (0, 0)), mode="edge"))
        poly = lambda grow: np.vstack([m + n for m, n in ((s.a + tt * (s.b - s.a), side * grow * np.array([-(s.b - s.a)[1], (s.b - s.a)[0]]) / s.long) for side, tts in ((1, (0, 1)), (-1, (1, 0))) for tt in tts)])
        over = np.zeros((H, W), np.uint8)
        cv2.fillPoly(over, [np.int32(np.round(poly(1.1 * float(s.r.max()) + 0.5 * k)))], 1)
        over = cv2.resize(over, (w, h), interpolation=cv2.INTER_AREA) > 0
        yy, xx = np.nonzero(over)
        al = np.clip((((np.column_stack([xx, yy]) + 0.5) - ends[0]) @ (ends[1] - ends[0])) / ((ends[1] - ends[0]) ** 2).sum(), 0, 1)
        same = np.ones(len(yy), bool) if by_hand else np.abs(q[yy, xx] / np.polyval(line, al) - 1) < (0.12 if s.r.mean() > 2.5 * k else 0.3)  # (the distances of a thin one are half those of what is behind it)
        same &= by_hand is False or rad.mean() > .02  # a strap takes the place of nothing the photo shows
        places.append((yy[same], xx[same]))
        out[-1]["leaves"] = [-1 if e[0] < EDGE * W else int(e[0] > (1 - EDGE) * W) for e in (s.a, s.b)]
    whole = [a or b for a, b in zip(_built(out), [s.pop("told") for s in out])]
    for s in out:
        s.pop("stands")
    out, strips, places = ([v for v, k in zip(some, whole) if k] for some in (out, strips, places))
    if not out:
        return None
    taken = np.zeros(q.shape, np.uint8)
    for i, (s, at) in enumerate(zip(out, places)):
        s["row"] = i * (ROWS + 4)
        taken[at] = 1
    strips = _of_one_wood(strips, out)
    return out + _runs_on(out, c, world), np.concatenate(strips), taken > 0


def _runs_on(out: list[dict], c: Camera, world, reach: float = 45.0, panel: float = 4.2) -> list[dict]:
    """The rest of a fence whose rails leave the photo at its side: it goes on beyond the frame the way it was going, panel by panel, with rails as high
    over the ground as those and the wood of those, on crossed bucks if that is what holds them up and on posts if not, until there is a road,
    water, a building or a bank too steep to build on. (Takes "leaves" out of every log: which of its ends lie at the photo's left edge, -1, or right, 1.)"""
    from . import surface
    left = [s.pop("leaves", [0, 0]) for s in out]
    if not getattr(world, "grids", None):
        return []
    g, more, rng = world.grids[0], [], np.random.default_rng(31)
    ground = lambda p: float(np.ravel(world.height(p[0], p[2]))[0])
    kinds, wet = (world.data.get(k) for k in ("classes", "water_wet"))
    ways = [(np.asarray(s["b"]) - s["a"]) / max(np.linalg.norm(np.subtract(s["b"], s["a"])), 1e-6) for s in out]
    standing = [i for i, d in enumerate(ways) if abs(d[1]) > .7 and np.mean(out[i]["r"]) < .13]
    for side in (-1, 1):
        rails = [(s, np.asarray(s["b" if l[1] == side else "a"], float), d * (1 if l[1] == side else -1)) for s, l, d in zip(out, left, ways)
                 if side in l and l[0] != l[1] and abs(d[1]) < .3 and np.mean(s["r"]) < .12 and .15 < np.asarray(s["b" if l[1] == side else "a"])[1] - ground(s["b" if l[1] == side else "a"]) < 2.2]
        rails = [q for q in rails if np.hypot(*(q[1] - rails[0][1])[[0, 2]]) < 2.5]
        if not rails or not standing:
            continue
        way = sum((q[2] for q in rails), np.zeros(3))[[0, 2]]
        way /= max(np.hypot(*way), 1e-6)
        at = np.mean([q[1] for q in rails], 0)[[0, 2]]
        high = sorted({round(q[1][1] - ground(q[1]), 2): q[0] for q in rails}.items())
        high = [h for i, h in enumerate(high) if not i or h[0] - high[i - 1][0] > .18]
        top = high[-1][0]
        near = sorted(standing, key=lambda i: min(np.hypot(*(np.asarray(out[i][e])[[0, 2]] - at)) for e in "ab"))[:4]
        near = [i for i in near if min(np.hypot(*(np.asarray(out[i][e])[[0, 2]] - at)) for e in "ab") < 9]
        if not near or top < .5:
            continue
        crossed = np.median([abs(ways[i][1]) for i in near]) < .985  # ten degrees off upright
        thick = float(np.median([np.mean(out[i]["r"]) for i in near]))

        def log(p, q, of, r):
            one = dict(of, a=[round(float(v), 3) for v in p], b=[round(float(v), 3) for v in q], past=0.0)
            k = r / max(float(np.mean(of["r"])), 1e-3)
            return dict(one, r=[round(v * k, 4) for v in of["r"]], bend=[round(v * min(1.0, float(np.linalg.norm(np.subtract(q, p))) / max(float(np.linalg.norm(np.subtract(of["b"], of["a"]))), .1)), 4) for v in of["bend"]])

        def holds(p):
            i, j = (int(np.rint(np.ravel(v)[0])) for v in g.rc(np.array([p[0]]), np.array([p[1]])))
            if not (1 <= i < g.n - 1 and 1 <= j < g.n - 1) or np.hypot(p[0] - c.x, p[1] - c.z) < 3 or wet is not None and wet[0] is not None and wet[0][i, j]:
                return False
            by = kinds[0].shape[0] // g.n if kinds is not None else 1
            return kinds is None or int(kinds[0][i * by, j * by]) not in (surface.ASPHALT, surface.PAVING, surface.BED, surface.ROOFTOP, surface.DECK)

        here, turn, gone = at, 0.0, 0.0
        while gone < reach:
            turn = .7 * turn + rng.normal(0, .025)
            long = panel * rng.uniform(.9, 1.08)
            way = np.array([way[0] * np.cos(turn) - way[1] * np.sin(turn), way[0] * np.sin(turn) + way[1] * np.cos(turn)])
            to = here + way * long
            y0, y1 = (ground((p[0], 0, p[1])) for p in (here, to))
            if not all(holds(here + way * long * t) for t in (.25, .5, .75, 1)) or abs(y1 - y0) > .45 * long:
                break
            for h, of in high:
                sag, past = rng.normal(0, .05, 2), way * .18
                more.append(log((here[0] - past[0], y0 + h + sag[0], here[1] - past[1]), (to[0] + past[0], y1 + h + sag[1], to[1] + past[1]), of, float(np.mean(of["r"])) * rng.uniform(.9, 1.1)))
            over = np.array([-way[1], way[0]])
            for lean in ((-1, 1) if crossed else (0,)):
                foot = to + over * lean * .55 * top + way * rng.uniform(-.06, .06) + way * .07 * lean
                head = to - over * lean * .3 * top + way * rng.uniform(-.06, .06) + way * .07 * lean
                tall = (1.28 if crossed else 1.12) * top * rng.uniform(.95, 1.05)
                y = ground((foot[0], 0, foot[1]))
                more.append(log((foot[0], y - .15, foot[1]), (head[0], y + tall, head[1]), out[near[int(rng.integers(len(near)))]], thick))
            here, gone = to, gone + long
    return more


def _of_one_wood(strips: list[np.ndarray], out: list[dict]) -> list[np.ndarray]:
    """What was built together, as thick as each other, is of one wood: the ones in the sun say which, brown posts and grey rails each for
    themselves. One is darker than the rest for lying in their shade, and a thin one is half the colour of the sky or the grass behind it."""
    mid = np.array([np.median(np.log(v[2:-2, :s["long"]]), (0, 1)) for v, s in zip(strips, out)])
    lum, stout = mid.mean(1), np.array([np.mean(s["r"]) for s in out])
    alike = stout * np.array([s["long"] for s in out]) * np.exp(-(np.log(stout[:, None] / stout) / .35) ** 2)
    alike /= alike.sum(1, keepdims=True)
    lit = alike * np.exp(lum - lum.max())
    tint = lit @ (mid - lum[:, None]) / lit.sum(1, keepdims=True)
    level = np.log(alike @ np.exp(2 * lum)) / 2
    # nor is any timber out in the weather as dark as it looks against a bright sky: old grey pine throws back a sixth of the light, stained or barked wood a twelfth
    level = np.clip(level, np.log(np.interp(tint[:, 0] - tint[:, 2], [.5, 1.0], [.15, .08])), np.log(.34))
    # a rail or a brace no thicker than an arm has gone silver all through, long before a post does: what a lens has of it is mostly its own shaded side
    old = np.clip((GREYS[1] - stout) / (GREYS[1] - GREYS[0]), 0, 1)
    old *= [np.linalg.norm(np.subtract(s["b"], s["a"])) > .6 if "a" in s else 1 for s in out]  # (a strap or a hook is no wood)
    silver = np.log(SILVER) - np.log(SILVER).mean()
    level = level + old * np.maximum(np.log(np.mean(SILVER) * .95) - level, 0)
    tint = tint + (.8 * old)[:, None] * (silver - tint)
    done = []
    for i, v in enumerate(strips):
        by = np.clip(lum[i] - level[i], -1, 1.2)
        # (shade makes dark what is not, but nothing makes wood look far lighter than it is: that one is bleached)
        to = min(level[i] + (.4 * min(by, .4) + .9 * max(by - .4, 0) if by > 0 else .2 * by), np.log(0.42))
        # (nor do its colours change from hand to hand: that is the sky in a windscreen, or grass shining through)
        lg = np.log(v) - mid[i]
        # but where the grey has worn off it is orange and brown: that much warmer than the rest it may be, a hand's breadth at a time
        off = lg - lg.mean(-1, keepdims=True)
        warm = np.maximum(cv2.GaussianBlur((off[..., 0] - off[..., 2]).astype(np.float32), (0, 0), 1.5), 0)[..., None]
        lg = lg.mean(-1, keepdims=True) + 0.4 * off + np.minimum(warm, 0.9) * np.array([0.34, 0.0, -0.34])
        done.append(np.minimum(np.exp(lg + to + 0.2 * (mid[i] - lum[i]) + 0.8 * tint[i]), 0.8).astype(np.float32))
    return done


def pointed(touches: list[dict], ident: str) -> tuple[list[dict], list[str]]:
    """The logs that somebody pointed at in one photo (touches.py), each with the line on the ground it stands over, and what could not be understood."""
    out, wrong = [], []
    spot = lambda e: (float(e[0]), float(e[1])) if len(e) == 2 and all(-0.02 <= float(v) <= 1.02 for v in e) else 1 / 0
    for t in touches:
        if "logs" not in t or t.get("photo") not in (None, ident):
            continue
        try:
            foot = [spot(e) for e in t.get("foot") or []]
        except (TypeError, ValueError, ZeroDivisionError):
            wrong.append(f"the foot of a fence is a list of [across, down], from 0 to 1 of the photo: {str(t['foot'])[:80]}")
            continue
        for one in t["logs"]:
            try:
                wide = float(one[2] if len(one) > 2 else t.get("wide", 0.11))
                a, b = sorted((spot(one[0]), spot(one[1])), key=lambda e: -e[1])
                if not 0.01 < wide < 1.2 or a == b:
                    raise ValueError
            except (TypeError, ValueError, ZeroDivisionError):
                wrong.append(f"a log is [[across, down], [across, down], metres thick], its two ends from 0 to 1 of the photo: {str(one)[:80]}")
                continue
            out.append(dict(a=a, b=b, wide=wide, foot=foot or [a]))
    return out, wrong


def _told(t: dict, c: Camera, world, W: int, H: int) -> tuple[Stick, np.ndarray]:
    """One of those as a stick of the photo, and one over how far off its ends are. A rail is as far off as the ground under it, and that the line
    of sight says far better than its own height would, which one hardly looks down on: the ends lie over the line of the feet."""
    at = lambda e: np.array([e[0] * c.width, e[1] * H * c.width / W])
    F, eye = -c.rotation()[:, 2], c.position
    flat = lambda d: d[[0, 2]] / np.hypot(d[0], d[2])
    feet = []
    for e in t["foot"]:
        d = np.ravel(c.rays(at(e)[None]))
        s = np.geomspace(1, 300, 1500)
        way = eye + s[:, None] * d
        over = way[:, 1] - np.ravel(world.height(way[:, 0], way[:, 2]))
        s = s[int(np.argmax(over <= 0))] if (over <= 0).any() else s[int(np.argmin(over))]
        feet.append((eye + s * d)[[0, 2]])
    feet = np.array(feet) - eye[[0, 2]]
    if len(feet) == 1:  # one foot: it stands square to whoever looks at it
        side = np.array([-feet[0][1], feet[0][0]]) / np.hypot(*feet[0])
        feet = np.stack([feet[0] - side, feet[0] + side])
    P, near = np.array([at(t["a"]), at(t["b"])]), []
    for p in P:
        d = np.ravel(c.rays(p[None]))
        go, best = flat(d), None
        for i, (m, n) in enumerate(zip(feet[:-1], feet[1:])):
            M = np.column_stack([go, m - n])
            if abs(np.linalg.det(M)) < 1e-3 * np.hypot(*(n - m)):
                continue
            far, along = np.linalg.solve(M, m)
            miss = max(-along if i or along < 0 else 0, along - 1 if i < len(feet) - 2 or along > 1 else 0, 0)
            if far > 0.5 and (best is None or miss < best[0]):
                best = miss, far
        far = best[1] if best else float(np.hypot(*feet.mean(0)))
        near.append(1 / (far / np.hypot(d[0], d[2]) * float(d @ F)))
    near = np.array(near)
    r = t["wide"] / 2 * near * c.f * W / c.width
    P = P * W / c.width
    return Stick(P[0], P[1], np.linspace(r[0], r[1], 9).astype(np.float32)), near


def _held(s: Stick, found: list[tuple[Stick, np.ndarray]]) -> np.ndarray | None:
    """One over how far off its ends are where each of them meets a log that was found: a rail between two posts, a brace."""
    near = []
    for e in (s.a, s.b):
        best = None
        for o, theirs in found:
            at = float(np.clip((e - o.a) @ (o.b - o.a) / o.long**2, 0, 1))
            off = float(np.hypot(*(e - o.a - at * (o.b - o.a)))) - o.r.mean()
            if off < 2 * s.r.mean() + 6 and (best is None or off < best[0]):
                best = off, theirs[0] + at * (theirs[1] - theirs[0])
        if best is None:
            return None
        near.append(best[1])
    return np.array(near)


def _same(s: Stick, o: Stick) -> bool:
    """Whether two lie on each other in the photo for most of the shorter one."""
    d, t = (o.b - o.a) / o.long, s.middle(np.linspace(0, 1, 30)) - o.a
    return bool(((np.abs(t @ o.side) < 0.8 * max(s.r.mean(), o.r.mean())) & (t @ d > 0) & (t @ d < o.long)).mean() > 0.6 and s.long < 1.5 * o.long)


def _seen(sticks: list[Stick], q: np.ndarray, flat: np.ndarray, k: float) -> list[tuple[Stick, np.ndarray | None]]:
    """Each with one over how far off its two ends are, or None where the distances of the photo do not say: they are coarse, and a rail is a pixel of them."""
    h, w = q.shape
    out = []
    for s in sticks:
        t = np.linspace(0.02, 0.98, 60)
        P = s.middle(t) / k
        r, x = np.clip(P[:, 1].astype(int), 0, h - 1), np.clip(P[:, 0].astype(int), 0, w - 1)
        on, near = q[r, x] > 0, None
        if on.mean() >= 0.6:
            # one over the distance runs evenly along whatever is straight
            line = _line(t[on], q[r, x][on], 0.02 * float(np.median(q[r, x][on])))
            near = np.polyval(line, [0, 1])
            fits = (np.abs(q[r, x] / np.polyval(line, t) - 1) < 0.06).mean() if near.min() > 0 else 0
            if near.min() <= 1 / 60 or near.max() > 1 / 2.7 or near.max() > 4 * near.min() or fits < 0.6 or flat[r, x].mean() < 0.4 and (s.clear < 0.6 or fits < 0.75):
                near = None
            s.sure = near is not None and fits > 0.9
        out.append((s, near))
    return out


def _nailed(sticks: list[tuple[Stick, np.ndarray | None]], mask: np.ndarray) -> list[tuple[Stick, np.ndarray]]:
    """Rails and braces end at a post, and are as far off there as it is. The ones whose own distance nobody knows are kept if both their ends do."""
    H, W = mask.shape
    up = lambda s: abs((s.b - s.a)[1]) > 0.9 * s.long
    posts = [(s, near) for s, near in sticks if near is not None and up(s) and s.clear > 0.4]
    out = []
    for s, near in sticks:
        if up(s) or not posts or s.r.mean() > 14:
            if near is not None:
                out.append((s, near))
            continue
        ends, far, held = [s.a, s.b], [None, None] if near is None else list(near), 0
        for e, way in ((0, s.a - s.b), (1, s.b - s.a)):
            d, best = way / s.long, None
            if s.cut[e]:
                continue
            for p, theirs in posts:
                v = (p.b - p.a) / p.long
                M = np.column_stack([d, -v])
                if abs(np.linalg.det(M)) < 0.2:
                    continue
                go, along = np.linalg.solve(M, p.a - ends[e])  # on from its end, and up the post
                tall, wide = along / p.long, p.r.mean()
                there = np.polyval([theirs[1] - theirs[0], theirs[0]], np.clip(tall, 0, 1))
                if not -0.15 < tall < 1.02 or not -(0.5 * wide if s.sure and s.r.mean() > 8 else max(3 * wide + 4, 0.12 * s.long)) < go < 1.5 * wide + max(9 * s.r.mean(), 0.25 * s.long) or near is not None and abs(far[e] / there - 1) > 0.25:
                    continue
                if go > wide + 3 * s.r.mean():  # a gap: something of it has to be there
                    Q = np.round(ends[e] + np.linspace(0, go - wide, 30)[:, None] * d).astype(int)
                    Q = Q[(Q >= 0).all(1) & (Q[:, 0] < W) & (Q[:, 1] < H)]
                    if not len(Q) or mask[Q[:, 1], Q[:, 0]].mean() < 0.2:
                        continue
                if best is None or go < best[0]:  # the first it comes to
                    best = go, there
            if best:
                ends[e], far[e] = ends[e] + best[0] * d, best[1]
                held += 1
        if held < 2 and near is None:
            continue
        if (ends[1] - ends[0]) @ (s.b - s.a) < 0.5 * s.long**2:  # both its ends came to one post: a stump of something, no rail
            continue
        out.append((Stick(ends[0], ends[1], s.r, s.cut, s.clear, s.bend), np.array(far, float)))
    return out


def _edges(lum: np.ndarray, s: Stick, t: float, half: float, over: Stick | None = None) -> float:
    """How sharply the two edges of this one stand out for `half` pixels either way of a place on it: of two that cross, those of the one in front run on.
    Each edge where it meets the middle of the other, if that is given: two that cross aslant do so further along on one side than on the other."""
    H, W = lum.shape
    d, r = (s.b - s.a) / s.long, float(np.interp(t, np.linspace(0, 1, len(s.r)), s.r))
    side, P = np.array([-d[1], d[0]]), s.middle(np.array([t]))[0]
    e, turn = d if over is None else over.b - over.a, lambda a, b: a[0] * b[1] - a[1] * b[0]
    skew = 0. if over is None else -turn(e, side) / turn(e, d)
    T = P + np.linspace(-half, half, 25)[:, None] * d
    at = lambda off: lum[tuple(np.clip(np.round(T + off * (side + skew * d)).astype(int), 0, (W - 1, H - 1)).T[::-1])]
    best = []
    for way in (-1, 1):  # (its edge may be a pixel or three off)
        best.append(max(abs(float((at(way * (r + o + 2)) - at(way * (r + o - 2))).mean())) for o in np.linspace(-.2 * r - 1, .2 * r + 1, 7)))
    return float(np.mean(best))


def _tones(image: np.ndarray) -> np.ndarray:
    return np.log(cv2.GaussianBlur(image.astype(np.float32), (0, 0), 1.0).mean(-1) + 8) if image.ndim == 3 else np.log(image.astype(np.float32) + 8)


def _crossed(sticks: list[tuple[Stick, np.ndarray]], image: np.ndarray, f: float) -> list[tuple[Stick, np.ndarray]]:
    """Where a beam goes across a post one of the two lies in front, and they touch. In front is the one whose edges run on over the other.
    `f`: the photo's focal length in its own pixels."""
    lum = _tones(image)
    up = lambda s: abs((s.b - s.a)[1]) > 0.9 * s.long
    out = list(sticks)
    for i, (s, near) in enumerate(out):
        if up(s) or s.r.mean() < 4:
            continue
        want = []
        for p, theirs in sticks:
            if not up(p) or p is s:
                continue
            M = np.column_stack([s.b - s.a, -(p.b - p.a)])
            if abs(np.linalg.det(M)) < 0.2 * s.long * p.long:
                continue
            t, v = np.linalg.solve(M, p.a - s.a)
            rs, rp = float(s.r.mean()), float(p.r.mean())
            if not (1.5 * rp / s.long < t < 1 - 1.5 * rp / s.long and -0.01 < v < 1.01 + rs / p.long):
                continue
            z, mine = 1 / np.interp(v, [0, 1], theirs), 1 / np.interp(t, [0, 1], near)
            if abs(mine / z - 1) > 0.25:  # they do not meet
                continue
            first = _edges(lum, s, t, 0.7 * rp) >= _edges(lum, p, min(v, 1.0), 0.7 * rs)
            want.append((t, z + (-1 if first else 1) * 0.85 * (rs + rp) * z / f, first))
        if not want:
            continue
        many = sum(q[2] for q in want) * 2 >= len(want)  # one beam is nailed to the same side of all of them
        want = [q for q in want if q[2] == many]
        t, z = np.array([q[0] for q in want]), np.array([q[1] for q in want])
        if np.ptp(t) > 0.3:
            now = np.polyval(np.polyfit(t, 1 / z, 1), [0, 1])
        else:
            now = near + (1 / z - np.interp(t, [0, 1], near)).mean()
        if now.min() > 0 and np.abs(now / near - 1).max() < 0.35:
            out[i] = (s, now)
    return out


def _braced(sticks: list[tuple[Stick, np.ndarray]], image: np.ndarray, f: float) -> list[tuple[Stick, np.ndarray]]:
    """A brace that goes slantwise over the rails of a gate lies on them, or they on it, all of them alike; the rails stay where the posts have them."""
    lum, out = _tones(image), list(sticks)
    lean = lambda s: abs((s.b - s.a)[1]) / s.long
    rails = [(p, n) for p, n in sticks if lean(p) < .25]
    for i, (s, near) in enumerate(out):
        if not .35 < lean(s) < .93 or s.r.mean() < 4:
            continue
        want = []
        for p, theirs in rails:
            t, v = np.linalg.solve(np.column_stack([s.b - s.a, -(p.b - p.a)]), p.a - s.a)
            if .03 < t < .97 and 0 < v < 1:
                z, mine = 1 / np.interp(v, [0, 1], theirs), 1 / np.interp(t, [0, 1], near)
                if abs(mine / z - 1) < .15:
                    rs, rp = float(s.r.mean()), float(p.r.mean())
                    want.append((t, z, .85 * (rs + rp) * z / f, _edges(lum, s, t, .7 * rp, p) - _edges(lum, p, v, .7 * rs, s)))
        if not want:
            continue
        way = -1 if sum(q[3] for q in want) > 0 else 1
        t = np.array([q[0] for q in want])
        off = np.array([q[1] + way * q[2] for q in want]) - 1 / np.interp(t, [0, 1], near)
        # it is moved as a whole, and only as far as it takes to clear them
        move = way * max(0., float((way * off).max()))
        out[i] = (s, 1 / (1 / near + move))
    return out


def _liker(v: np.ndarray, ok: np.ndarray, wood: np.ndarray, r: float) -> np.ndarray:
    """Which pixels beside a post, row by row out from its middle, are more like its `wood` than like what lies further out: brown before
    green, whether the sun is on it or not. Lightness and hue; the hue counts as if all were equally light."""
    about = np.median(v[:, int(3.6 * r):], 1)
    about = np.stack([ndimage.median_filter(a, 2 * int(2 * r) + 1, mode="nearest") for a in about.T], -1)
    hue = lambda a: a[..., 1:] / np.maximum(a[..., :1], 12) * 40
    own, other = (np.linalg.norm(hue(v) - hue(a)[:, None], axis=-1) for a in (wood, about))
    return ok & (own < other) & (own < 30)


def _strapped(sticks: list[tuple[Stick, np.ndarray]], image: np.ndarray) -> list[tuple[Stick, np.ndarray]]:
    """With the short posts set beside the tall ones to hold their feet: where what has the colour of a post steps out to one side of it,
    as far as another post is wide, and stays out. They touch, so they are as far off."""
    if image.ndim < 3:
        return sticks
    H, W = image.shape[:2]
    lab = cv2.cvtColor(cv2.GaussianBlur(image, (0, 0), 1.2).astype(np.float32) / 255, cv2.COLOR_RGB2LAB)
    out = list(sticks)
    broad = [s.r.mean() / near.mean() if abs((s.b - s.a)[1]) > 0.95 * s.long else 0 for s, near in sticks]
    for (s, near), wide in zip(sticks, broad):
        r = float(s.r.mean())
        if r < 7 or wide < 0.55 * max(broad):  # (only what carries the rest is held like that)
            continue
        low, foot = (1, s.b) if s.b[1] > s.a[1] else (0, s.a)
        d = (foot - (s.a if low else s.b)) / s.long
        side, T, O = np.array([-d[1], d[0]]), np.arange(0, int(s.long + 5 * r)), np.arange(0, int(5 * r))
        axis = s.middle(np.clip(T / s.long if low else 1 - T / s.long, 0, 1)) + np.maximum(T - s.long, 0)[:, None] * d
        # its wood, by hue, as it is at each height: its head may stand in the shade and its foot in the sun
        A = np.round(axis[:, None] + np.linspace(-.5, .5, 7)[None, :, None] * r * side).astype(int)
        own = lab[np.clip(A[..., 1], 0, H - 1), np.clip(A[..., 0], 0, W - 1)]
        near_by = lambda v: ndimage.median_filter(np.median(v, 1), 2 * int(2 * r) + 1, mode="nearest")
        hue, light = np.stack([near_by(own[..., 1]), near_by(own[..., 2])], -1), near_by(own[..., 0])
        give = 5 + 1.5 * float(np.median(np.abs(own[..., 1:] - hue[:, None])))
        for way in (-1, 1):
            P = axis[:, None] + way * O[None, :, None] * side
            x, y = np.round(P[..., 0]).astype(int), np.round(P[..., 1]).astype(int)
            on = np.zeros(x.shape, bool)
            ok = (x >= 0) & (y >= 0) & (x < W) & (y < H)
            v, at = lab[y[ok], x[ok]], np.nonzero(ok)[0]
            on[ok] = (np.hypot(*(v[:, 1:] - hue[at]).T) < give) & (np.abs(v[:, 0] - light[at]) < 28)
            on |= _liker(np.where(ok[..., None], lab[np.clip(y, 0, H - 1), np.clip(x, 0, W - 1)], 0), ok, np.column_stack([light, hue]), r)
            on = ndimage.uniform_filter(on.astype(np.float32), (4 * max(3, int(r / 2)) + 1, 3)) > .5  # (by what the rows about it say too)
            on = ndimage.binary_closing(np.pad(on, 9), np.ones((9, 7)))[9:-9, 9:-9]  # (the dark line between the two)
            on[:, :int(.6 * r)] = True
            run = np.where(on.all(1), len(O), np.argmin(on, 1)) / r
            run[hue[:, 0] < np.median(hue[:int(s.long), 0]) - 3] = 0  # (what is greener than the post is the grass at its foot)
            m = max(3, int(r / 2))
            run = ndimage.median_filter(run, 2 * m + 1)
            for t in range(int(s.long) // 3, len(T) - int(3 * r)):
                here, then = float(np.median(run[max(0, t - 2 * m):t - m // 2])), run[t + m:t + m + int(3 * r)]
                wide = float(np.median(then))
                if not (0.7 < here < 1.35 and 1.05 < wide - here < 2.3 and np.percentile(then, 75) - np.percentile(then, 25) < 1.0):
                    continue
                if (wide - here) / 2 * r < 6:  # (a strip that thin is an edge, not a post)
                    continue
                t += int(np.argmax(run[t:] > here + 0.7 * (wide - here)))
                mid, half = way * (here + (wide - here) / 2) * r, (wide - here) / 2 * r
                last = min(int(s.long + 2 * r), len(T) - 1, t + int(np.argmax(run[t + m:] < here + 0.4) or len(T)))
                a, b = axis[max(int(s.long) - 1, last)] + mid * side, axis[t] + mid * side
                q = (a + b) / 2
                beside = lambda o: abs((q - o.a) @ o.side) < o.r.mean() + 0.5 * half and -0.1 < (q - o.a) @ (o.b - o.a) / o.long**2 < 1.1
                if any(o is not s and abs((o.b - o.a) @ d) > 0.95 * o.long and beside(o) for o, _ in out):
                    break  # it has been found already
                at = lambda v: float(np.polyval([near[low] - near[1 - low], near[1 - low]], v))
                out.append((Stick(a, b, np.full(len(s.r), half), s.cut if not low else (s.cut[1], False), s.clear), np.array([at(max(1, last / s.long)), at(t / s.long)])))
                break
    return out


def _built(sticks: list[dict], post: float = 0.045, by: float = 0.7) -> list[bool]:
    """Which of them somebody built: what is nailed together has a post in it that stands on the ground. Thin ones by
    themselves are the stalks of a thistle, and so is a stout one in the air: it is close by, and thin."""
    n = len(sticks)
    group = list(range(n))
    P = [np.linspace(s["a"], s["b"], 40) for s in sticks]
    for i in range(n):
        for j in range(i):
            if min(np.mean(sticks[i]["r"]), np.mean(sticks[j]["r"])) < .02:  # by a strap things hang, and a sign is no part of the gate
                continue
            if np.linalg.norm(P[i][:, None] - P[j][None], axis=-1).min() < by:
                group = [group[j] if g == group[i] else g for g in group]
    stout = {g for g, s in zip(group, sticks) if np.mean(s["r"]) >= post and s.get("stands", True)}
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
    # nor a shaving of one of them, thin and beside it all the way
    count = lambda on: np.bincount(tag[on], minlength=n)
    thick = np.zeros(n)
    np.maximum.at(thick, tag.ravel(), cv2.distanceTransform((left > 40).astype(np.uint8), cv2.DIST_L2, 3).ravel())
    scrap |= (2 * thick < 0.0046 * W) & (count(cv2.dilate(of, size(11)) > 0) > 0.9 * stat[:, cv2.CC_STAT_AREA])
    # nor a chip of wood that no log laid claim to
    scrap |= (stat[:, cv2.CC_STAT_AREA] < (0.02 * W) ** 2) & (count(cv2.dilate(of, size(11)) > 0) > 0.6 * stat[:, cv2.CC_STAT_AREA])
    scrap[0] = False
    # and a shaving that something else hangs from: what lies close along a log goes, and what is left of the rest keeps its own edge
    close = cv2.dilate(of, size(2 * SHAVED * W / k)) > 0
    own = cv2.morphologyEx(((left > 40) & ~close).astype(np.uint8), cv2.MORPH_OPEN, size(2))
    left[close & (cv2.dilate(own, size(2)) == 0) & ~_hung(left > 40, of, int(2 * SHAVED * W))] = 0
    left[cv2.dilate(scrap[tag].astype(np.uint8), np.ones((3, 3), np.uint8)) > 0] = 0
    _, tag, stat, _ = cv2.connectedComponentsWithStats((left > 40).astype(np.uint8), connectivity=8)  # (which leaves crumbs)
    left[(stat[:, cv2.CC_STAT_AREA] < (0.011 * W) ** 2)[tag] & (tag > 0)] = 0
    return left


def _hung(on: np.ndarray, of: np.ndarray, band: int) -> np.ndarray:
    """What runs straight away from the nearest log for three times as far as a shaving is thick: the letters of a sign right up to their beam."""
    far = cv2.GaussianBlur(cv2.distanceTransform((of == 0).astype(np.uint8), cv2.DIST_L2, 5), (0, 0), 2)
    way = np.round(np.arctan2(cv2.Sobel(far, cv2.CV_32F, 0, 1), cv2.Sobel(far, cv2.CV_32F, 1, 0)) / (np.pi / 4)).astype(int) % 4
    line = np.eye(3 * band, dtype=np.uint8)
    lines = np.ones((1, 3 * band), np.uint8), line, np.ones((3 * band, 1), np.uint8), line[::-1]
    out = np.zeros(on.shape, bool)
    for i, q in enumerate(lines):
        out |= (way == i) & (cv2.morphologyEx(on.astype(np.uint8), cv2.MORPH_OPEN, np.ascontiguousarray(q)) > 0)
    return out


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
