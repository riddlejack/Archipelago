"""How far away every patch of a cliff is, from two photos of it taken a few steps apart.

Both photos are turned to face the same way, so that a crack sits on the same line in each and differs only by a sideways
shift; the shift gives the distance. It is found small first and then sharpened, on brightness evened out over a dozen pixels
so that a cloud or another day's light changes little. A patch counts only where several sizes of window agree.
"""

from __future__ import annotations

from dataclasses import dataclass

import cv2
import numpy as np

from .together import Rig, Shot


@dataclass
class Dots:
    """Points on the rock. `err` is how far off each may be along the line of sight, in metres (or the rig's units)."""
    P: np.ndarray
    err: np.ndarray
    toward: np.ndarray  # unit vectors to the camera


def _even(f: np.ndarray, sig: float = 12) -> np.ndarray:
    m = cv2.GaussianBlur(f, (0, 0), sig)
    sd = np.sqrt(np.maximum(cv2.GaussianBlur((f - m) ** 2, (0, 0), sig), 0) + 8e-4)
    return np.clip(128 + 42 * (f - m) / sd, 0, 255).astype(np.uint8)


def _shift(left, right, lo: int, span: int, window: int, unique: int = 5, speck: int = 200, slack: int = 2) -> np.ndarray:
    span = int(np.ceil(span / 16) * 16)
    m = cv2.StereoSGBM_create(lo, span, window, P1=8 * window ** 2, P2=40 * window ** 2, disp12MaxDiff=slack, preFilterCap=31, uniquenessRatio=unique,
                              speckleWindowSize=speck, speckleRange=2, mode=cv2.STEREO_SGBM_MODE_SGBM_3WAY)
    # it leaves blank a strip as wide as the search on the left: widen both pictures so that nothing is lost there
    pad = max(0, lo + span) + window
    l, r = (cv2.copyMakeBorder(a, 0, 0, pad, max(0, -lo), cv2.BORDER_REPLICATE) for a in (left, right))
    d = m.compute(l, r).astype(np.float32)[:, pad:pad + left.shape[1]] / 16
    d[d < lo] = np.nan
    return d


def _fill(d: np.ndarray, sizes=(3, 8, 20, 60)) -> np.ndarray:
    out = d.copy()
    for s in sizes:
        have = np.isfinite(out)
        w = cv2.GaussianBlur(have.astype(np.float32), (0, 0), s)
        v = cv2.GaussianBlur(np.where(have, out, 0).astype(np.float32), (0, 0), s)
        gap = ~have & (w > .05)
        out[gap] = (v / np.maximum(w, 1e-6))[gap]
    return out


def _pull(im: np.ndarray, d: np.ndarray, dy: np.ndarray | None = None) -> np.ndarray:
    v, u = np.indices(d.shape, np.float32)
    return cv2.remap(im, u - np.nan_to_num(d, nan=-1e5).astype(np.float32), v if dy is None else v + dy, cv2.INTER_LINEAR)


def angle(a: Shot, b: Shot, P: np.ndarray) -> float:
    """The angle at the rock between two cameras, degrees."""
    p, q = a.eye - P, b.eye - P
    c = (p * q).sum(1) / np.linalg.norm(p, axis=1) / np.linalg.norm(q, axis=1)
    return float(np.degrees(np.median(np.arccos(np.clip(c, -1, 1)))))


def good_pairs(rig: Rig, each: int = 4, least: int = 60, narrow: float = 2.5, wide: float = 28.0) -> list[tuple[str, str]]:
    """For each photo, the others that see the same rock from far enough aside to measure it and near enough to look alike."""
    n = len(rig.names)
    sees = np.zeros((n, len(rig.points)), bool)
    for i, s in enumerate(rig.seen):
        sees[s, i] = True
    out = set()
    for i in range(n):
        a, row = rig.shots[rig.names[i]], []
        for j in range(n):
            both = sees[i] & sees[j]
            if j == i or both.sum() < least:
                continue
            b, P = rig.shots[rig.names[j]], rig.points[both]
            t = angle(a, b, P)
            if not narrow < t < wide:
                continue
            fine = [np.median(np.linalg.norm(P - s.eye, axis=1)) / s.f for s in (a, b)]
            ratio = max(fine) / min(fine)
            row.append((np.sqrt(both.sum()) * min(t / 8, 1) * min(14 / t, 1) / ratio, j))
        for _, j in sorted(row, reverse=True)[:each]:
            out.add((min(i, j), max(i, j)))
    return [(rig.names[i], rig.names[j]) for i, j in sorted(out)]


class Pair:
    """Two photos turned to face the same way. `P` are points known to be seen by both."""

    def __init__(self, a: Shot, b: Shot, P: np.ndarray, most: int = 3600, margin: float = .08):
        x = b.eye - a.eye
        self.base = float(np.linalg.norm(x))
        x = x / self.base
        z = a.R[2] + b.R[2]
        z = z - x * (z @ x)
        z = z / np.linalg.norm(z)
        y = np.cross(z, x)
        if y @ a.R[1] < 0:
            x, y, a, b = -x, -y, b, a
        self.a, self.b, self.R = a, b, np.stack([x, y, z])
        q = [(P - s.eye) @ self.R.T for s in (a, b)]
        ok = (q[0][:, 2] > 0) & (q[1][:, 2] > 0)
        q = [c[ok] for c in q]
        u = [c[:, 0] / c[:, 2] for c in q]
        v = q[0][:, 1] / q[0][:, 2]
        box = lambda t: np.percentile(t, [1, 99]) + np.array([-1, 1]) * (margin * np.ptp(np.percentile(t, [1, 99])) + 1e-4)
        (l0, l1), (r0, r1), (v0, v1) = box(u[0]), box(u[1]), box(v)
        # as fine as the coarser photo, and no wider than `most`
        f = min(s.f * np.linalg.norm(s.R[2] * 1) for s in (a, b))
        wide = max(l1 - l0, r1 - r0)
        self.f = f = min(f, most / wide, most / (v1 - v0))
        self.W, self.H = int(wide * f), int((v1 - v0) * f)
        self.cl, self.cr, self.cv = -l0 * f, -r0 * f, -v0 * f
        d = (u[0] * f + self.cl) - (u[1] * f + self.cr)
        lo, hi = np.percentile(d, [.5, 99.5])
        g = .15 * (hi - lo) + .004 * f
        self.lo, self.hi = lo - g, hi + g

    def turn(self, s: Shot, im: np.ndarray, cx: float) -> np.ndarray:
        """The photo as it looks turned, NaN off its edge. Taken from a smaller copy where the photo is much finer."""
        v, u = np.indices((self.H, self.W), np.float32)
        d = np.stack([(u - cx) / self.f, (v - self.cv) / self.f, np.ones_like(u)], -1) @ (self.R @ s.R.T).astype(np.float32)
        z = d[..., 2]
        p, q = s.bend(d[..., 0] / z, d[..., 1] / z)
        k = max(1.0, s.f / self.f)
        k = 2 ** int(np.log2(k) + .3)
        if k > 1:
            im = cv2.resize(im, None, fx=1 / k, fy=1 / k, interpolation=cv2.INTER_AREA)
        p, q = (p + .5) / k - .5, (q + .5) / k - .5
        out = cv2.remap(im.astype(np.float32), p.astype(np.float32), q.astype(np.float32), cv2.INTER_LINEAR, borderValue=np.nan)
        out[z <= 0] = np.nan
        return out

    def measure(self, ima: np.ndarray, imb: np.ndarray, flipped: bool | None = None) -> np.ndarray:
        """The sideways shift at every pixel of the left picture (grey pictures, 0 to 1, in the order given to Pair)."""
        L, R = self.turn(self.a, ima, self.cl), self.turn(self.b, imb, self.cr)
        off = [~np.isfinite(q) for q in (L, R)]
        L, R = (np.log(np.nan_to_num(q, nan=.2) + .02).astype(np.float32) for q in (L, R))
        span = self.hi - self.lo
        k = 1
        while span / k > 200 or max(self.W, self.H) / k > 1400:
            k *= 2
        d, first = None, True
        while k >= 1:
            size = (max(self.W // k, 8), max(self.H // k, 8))
            l, r = (_even(cv2.resize(q, size, interpolation=cv2.INTER_AREA) if k > 1 else q) for q in (L, R))
            gone = cv2.resize(off[0].astype(np.uint8), size, interpolation=cv2.INTER_NEAREST) > 0
            if first:
                d = _shift(l, r, int(np.floor(self.lo / k)), int(np.ceil(span / k)) + 1, 5)
                first = False
            else:
                have = np.isfinite(d)
                g = _fill(np.where(have, cv2.medianBlur(np.nan_to_num(d).astype(np.float32), 5), np.nan).astype(np.float32))
                p = cv2.resize(g, size, interpolation=cv2.INTER_LINEAR) * 2
                if k > 1:
                    d = p + _shift(l, _pull(r, p), -16, 32, 5, speck=300)
                else:
                    dy = self._lines(l, r, p)
                    s = np.stack([p + _shift(l, _pull(r, p, dy), -16, 32, w, unique=3, speck=300) for w in (3, 5, 7, 9)])
                    n = np.isfinite(s).sum(0)
                    with np.errstate(all="ignore"):
                        import warnings
                        with warnings.catch_warnings():
                            warnings.simplefilter("ignore")
                            m, spread = np.nanmedian(s, 0), np.nanmax(s, 0) - np.nanmin(s, 0)
                    d = np.where((n >= 3) & (spread < 2), m, np.nan)
            d[gone] = np.nan
            k //= 2
        d[(d < self.lo) | (d > self.hi)] = np.nan
        return d

    def _lines(self, l, r, p) -> np.ndarray:
        """What little is left between the lines of the two pictures, as a smooth slope: cameras are never known perfectly."""
        w = _pull(r, p)
        flow = cv2.DISOpticalFlow_create(cv2.DISOPTICAL_FLOW_PRESET_MEDIUM).calc(np.ascontiguousarray(l), np.ascontiguousarray(w), None)[..., 1]
        v, u = np.mgrid[10:self.H:20, 10:self.W:20]
        f, ok = flow[v, u], np.isfinite(p[v, u]) & (np.abs(flow[v, u]) < 4)
        basis = lambda u, v: np.stack([np.ones_like(u), u, v, u * v], -1)
        M = basis(u / self.W, v / self.H)
        c = np.zeros(4)
        for cut in (2, 1, .6, .4, .4):
            if ok.sum() < 200:
                break
            c = np.linalg.lstsq(M[ok], f[ok], rcond=None)[0]
            ok = np.isfinite(p[v, u]) & (np.abs(f - M @ c) < cut)
        V, U = np.indices((self.H, self.W), np.float32)
        return (c[0] + c[1] * U / self.W + c[2] * V / self.H + c[3] * U * V / self.W / self.H).astype(np.float32)

    def dots(self, d: np.ndarray, noise: float = .2, speck: int = 400) -> Dots:
        """The points themselves. `noise` is how well a shift is known, in pixels."""
        have = np.isfinite(d)
        n, lab, stat, _ = cv2.connectedComponentsWithStats(have.astype(np.uint8), connectivity=4)
        have &= stat[lab, cv2.CC_STAT_AREA] > speck
        v, u = np.nonzero(have)
        shift = d[have] - (self.cl - self.cr)
        ok = shift > 0
        v, u, shift = v[ok], u[ok], shift[ok]
        Z = self.f * self.base / shift
        ray = np.stack([(u - self.cl) / self.f, (v - self.cv) / self.f, np.ones(len(u))], -1)
        P = (ray * Z[:, None]) @ self.R + self.a.eye
        to = self.a.eye - P
        far = np.linalg.norm(to, axis=1)
        return Dots(P.astype(np.float64), (noise * Z / shift * far / Z).astype(np.float32), (to / far[:, None]).astype(np.float32))


def between(rig: Rig, one: str, two: str, look, most: int = 3600) -> tuple[Dots, Pair] | None:
    """Points on the rock from one pair. `look(name)` gives a photo in grey, 0 to 1."""
    i, j = rig.names.index(one), rig.names.index(two)
    both = np.array([i in s and j in s for s in map(set, rig.seen)])
    if both.sum() < 20:
        return None
    p = Pair(rig.shots[one], rig.shots[two], rig.points[both], most)
    if min(p.W, p.H) < 64:
        return None
    return p.dots(p.measure(look(p.a.name), look(p.b.name))), p
