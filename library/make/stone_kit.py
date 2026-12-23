"""Tools for growing rock: every field is a square that joins itself on all sides, in metres.

A `Slab` is N by N points over `size` metres. Heights are metres out of the face, colours are linear reflectance. Up the picture is up the wall."""

from __future__ import annotations

import math

import numpy as np
from scipy import ndimage
from scipy.spatial import cKDTree

F = np.float32


def step(a, b, x):
    t = np.clip((x - a) / (b - a), 0, 1)
    return t * t * (3 - 2 * t)


def mix(a, b, t):
    t = np.asarray(t)
    if np.ndim(a) == 1 or np.ndim(b) == 1 or (np.ndim(a) == 3 and t.ndim == 2):
        t = t[..., None]
    return np.asarray(a, F) * (1 - t) + np.asarray(b, F) * t


class Slab:
    def __init__(self, n: int, size: float, seed: int):
        self.n, self.size, self.px = n, size, size / n
        self.rng = np.random.default_rng(seed)
        g = (np.arange(n, dtype=F) + .5) * self.px
        self.x, self.y = np.meshgrid(g, g[::-1])  # y runs up
        fx, fy = np.fft.rfftfreq(n, self.px), np.fft.fftfreq(n, self.px)
        self.fx, self.fy = np.meshgrid(fx, fy)

    # -------------------------------------------------------------------------------------------------- smooth fields
    def blur(self, a, metres, up=None):
        """Smeared over so many metres along the wall, and `up` up it."""
        s = (metres if up is None else up) / self.px, metres / self.px
        return ndimage.gaussian_filter(a.astype(F), s if a.ndim == 2 else (*s, 0), mode="wrap", truncate=3)

    def noise(self, big, small=0.0, rough=1.0, along=1.0, turn=0.0):
        """Cloudy field of mean 0 and spread 1, its lumps between `big` and `small` metres across; larger `rough` keeps more of the small ones.
        `along` stretches it that many times in the direction `turn` (degrees over the level)."""
        a = math.radians(turn)
        u, v = self.fx * math.cos(a) - self.fy * math.sin(a), self.fx * math.sin(a) + self.fy * math.cos(a)
        f = np.hypot(u * along, v)
        w = np.where(f > 0, 1 / np.maximum(f, 1e-9) ** (3.0 - rough), 0) * np.exp(-(1 / np.maximum(f * big * 1.2, 1e-9)) ** 4)
        w *= np.exp(-(f * max(small, self.px * 1.5) * .7) ** 2)
        q = np.fft.irfft2(np.fft.rfft2(self.rng.standard_normal((self.n, self.n)).astype(F)) * w, (self.n, self.n)).astype(F)
        return (q - q.mean()) / max(q.std(), 1e-9)

    def warp(self, big, by, small=0.0, rough=.8):
        return self.x + by * self.noise(big, small, rough), self.y + by * self.noise(big, small, rough)

    def ring(self, x, big, small, rough=1.0):
        """A wandering line that ends where it began, read at `x`: mean 0, spread 1."""
        n = 4096
        f = np.fft.rfftfreq(n, self.size / n)
        w = np.where(f > 0, 1 / np.maximum(f, 1e-9) ** (2.1 - rough), 0) * np.exp(-(f * small) ** 2) * np.exp(-(1 / np.maximum(f * big * 1.2, 1e-9)) ** 4)
        q = np.fft.irfft(np.fft.rfft(self.rng.standard_normal(n)) * w, n)
        q = (q - q.mean()) / max(q.std(), 1e-9)
        t = (x / self.size % 1) * n
        i = t.astype(np.int64) % n
        return (q[i] * (1 - t % 1) + q[(i + 1) % n] * (t % 1)).astype(F)

    # ---------------------------------------------------------------------------------------------------- cells, planes
    def seeds(self, each):
        """Points about `each` metres apart, no two very near."""
        m = max(2, round(self.size / each))
        g = (np.stack(np.meshgrid(np.arange(m), np.arange(m)), -1).reshape(-1, 2) + .5 + self.rng.uniform(-.48, .48, (m * m, 2))) / m
        return g * self.size

    def near(self, pts, k, at=None, flat=1.0):
        """Distance to the k nearest points and which they are. `flat` squeezes the cells that many times lower than wide."""
        x, y = at or (self.x, self.y)
        box = np.array([self.size, self.size * flat])
        q = np.stack([x.ravel() % self.size, y.ravel() % self.size * flat], 1) % box
        d, i = cKDTree(pts * [1, flat] % box, boxsize=box).query(q, k=k, workers=-1)
        return d.reshape(self.n, self.n, k).astype(F), i.reshape(self.n, self.n, k)

    def broken(self, each, lean=.5, k=7, at=None, flat=1.0, hollow=False):
        """A face of flat chips about `each` metres across that meet in sharp edges, each leaning by about `lean`. Metres."""
        x, y = at or (self.x, self.y)
        pts = self.seeds(each)
        _, i = self.near(pts, k, (x, y), flat)
        g = self.rng.normal(0, lean, (len(pts), 2)).astype(F)
        o = (self.rng.uniform(-.35, .35, len(pts)) * each * lean).astype(F)
        half, best = self.size / 2, None
        for q in range(k):
            j = i[..., q]
            dx = (x - pts[j, 0].astype(F) + half) % self.size - half
            dy = (y - pts[j, 1].astype(F) + half) % self.size - half
            h = o[j] + g[j, 0] * dx + g[j, 1] * dy + 1.5 * lean * np.hypot(dx, dy * flat) * (-1 if hollow else 1)
            best = h if best is None else (np.maximum(best, h) if hollow else np.minimum(best, h))
        return (best - best.mean()).astype(F)

    def crumble(self, big, small, lean=.5, keep=.8, **kw):
        """Broken faces upon broken faces, from `big` to `small` metres, each half the last."""
        h, e, a = np.zeros((self.n, self.n), F), big, 1.0
        while e >= small and e > self.px * 3:
            h += self.broken(e, lean * a, **kw)
            e, a = e / 2.2, a * keep
        return h

    # -------------------------------------------------------------------------------------------------- joints and beds
    def beds(self, thick, spread=.5, wave=.02, at=None):
        """Level beds of about `thick` metres. Gives which bed a point lies in, how far it is from the nearest plane between two, and how
        high in its bed it is (0 to 1)."""
        t = np.exp(self.rng.normal(0, spread, max(2, round(self.size / thick))))
        t = t / t.sum() * self.size
        edge = np.r_[0, np.cumsum(t)][:-1]
        x, y = at or (self.x, self.y)
        y = y + wave * self.ring(x, self.size, thick * .3, .7)
        i = (np.searchsorted(edge, y % self.size, side="right") - 1).astype(np.int32)
        lo = y % self.size - edge[i]
        return i, np.minimum(lo, t[i] - lo).astype(F), (lo / t[i]).astype(F), t[i].astype(F)

    def joints(self, bed, thick, ratio=1.4, spread=.45, wave=.02, x=None):
        """Upright joints in each bed, about `ratio` times as far apart as it is thick, as beds do break. Gives a number for each block, how
        far the nearest joint is, and where along its block a point lies (0 to 1)."""
        x = self.x if x is None else x
        who, near, along = np.zeros(bed.shape, np.int32), np.full(bed.shape, 9e9, F), np.zeros(bed.shape, F)
        n = 0
        for b in np.unique(bed):
            m = bed == b
            c = max(1, round(self.size / (float(thick[m][0]) * ratio)))
            w = np.exp(self.rng.normal(0, spread, c))
            w = w / w.sum() * self.size
            edge, slide = np.r_[0, np.cumsum(w)][:-1], self.rng.uniform(0, self.size)
            q = (x[m] + slide + wave * self.ring(self.y[m], self.size / 2, .02, .9)) % self.size
            i = np.searchsorted(edge, q, side="right") - 1
            lo = q - edge[i]
            who[m], near[m], along[m] = n + i, np.minimum(lo, w[i] - lo), lo / w[i]
            n += c
        return who, near, along

    def cuts(self, each, sets, ratio=.5, wave=.03, small=.02, least=.35):
        """The face cut again and again along the directions `sets` (degrees over the level), each new crack ending at an older one, till pieces are
        about `each` metres. Gives a number for each piece, how far the nearest crack is, and how old that is (0 the oldest, near 1 the youngest)."""
        x, y = self.warp(self.size / 2, wave, small, .9)
        x, y = x + .022 * self.size * self.ring(self.y, self.size, self.size / 3), y + .022 * self.size * self.ring(self.x, self.size, self.size / 3)  # so that the square's own edge is no straight line
        X, Y = (x % self.size).ravel(), (y % self.size).ravel()
        who = np.zeros(self.n**2, np.int32)
        near = np.minimum(np.minimum(X, self.size - X), np.minimum(Y, self.size - Y)).astype(F)
        age = np.full(self.n**2, .6, F)
        count, todo = [1], [(np.arange(self.n**2), 0)]
        while todo:
            at, depth = todo.pop()
            area = len(at) * self.px**2
            if area < each**2 * self.rng.uniform(least, 2.2) or len(at) < 64:
                continue
            px, py = X[at], Y[at]
            # across its longer way, as stone does
            best = None
            for a in self.rng.permutation(sets)[:3]:
                r = math.radians(a + self.rng.normal(0, 7))
                d = -math.sin(r) * px + math.cos(r) * py
                w = np.ptp(d)
                if best is None or w > best[0]:
                    best = w, d, r
            w, d, r = best
            t = math.cos(r) * px + math.sin(r) * py
            c = np.quantile(d[:: max(1, len(d) // 4000)], self.rng.uniform(.5 - ratio / 2, .5 + ratio / 2))
            d = d - c + wave * .6 * self.ring(t, self.size / 3, small, 1.0) * min(1, w / each)
            old = min(1, depth / 8)
            s = np.abs(d)
            m = s < near[at]
            near[at] = np.where(m, s, near[at])
            age[at] = np.where(m, old, age[at])
            up = d > 0
            who[at[up]] = count[0]
            count[0] += 1
            todo += [(at[up], depth + 1), (at[~up], depth + 1)]
        q = (self.n, self.n)
        return who.reshape(q), near.reshape(q), age.reshape(q)

    def each(self, who, lo=-1.0, hi=1.0, bell=False):
        """A number for every piece."""
        r = self.rng.normal(0, 1, who.max() + 1) if bell else self.rng.uniform(lo, hi, who.max() + 1)
        return r[who].astype(F)

    def lean(self, who, much):
        """Every piece tilted its own way, metres."""
        g = self.rng.normal(0, much, (who.max() + 1, 2)).astype(F)
        c = np.stack([np.angle(ndimage.mean(np.exp(2j * np.pi * q / self.size).real, who, np.arange(who.max() + 1)) + 1j * ndimage.mean(np.sin(2 * np.pi * q / self.size), who, np.arange(who.max() + 1))) / 2 / np.pi * self.size for q in (self.x, self.y)], 1).astype(F)
        half = self.size / 2
        return g[who, 0] * ((self.x - c[who, 0] + half) % self.size - half) + g[who, 1] * ((self.y - c[who, 1] + half) % self.size - half)

    # ------------------------------------------------------------------------------------------------------- weathering
    def scabs(self, big, small, share, deep, edge=.002, rough=1.15, along=1.0, turn=0.0, field=None):
        """Where the skin has come off: a `share` of the face lies `deep` metres lower behind a ragged edge. Gives metres (0 or less) and where."""
        q = self.noise(big, small, rough, along, turn) if field is None else field
        cut = float(np.quantile(q[::4, ::4], share))
        slope = max(float(np.abs(np.gradient(q, self.px)[0]).mean()), 1e-6)
        off = 1 - step(cut - edge * slope, cut + edge * slope, q)
        return -deep * off, off

    def pits(self, each, radius, spread=.5, deep=.6, share=1.0, flat=1.0, lip=0.0, where=None):
        """Round holes about `radius` metres wide, a share of one every `each` metres. Metres (0 or less), and how far in one is."""
        p = self.seeds(each)
        r = (radius * np.exp(self.rng.normal(0, spread, len(p))) * (self.rng.random(len(p)) < share)).astype(F)
        if where is not None:
            j = (((self.size - p[:, 1]) / self.px).astype(int) % self.n, (p[:, 0] / self.px).astype(int) % self.n)
            r *= where[j]
        x, y = self.warp(radius * 4, radius * .22, radius * .3)
        h, hole = np.zeros_like(x), np.zeros_like(x)
        d, i = self.near(p, 3, (x, y), flat)
        for k in range(3):
            R = np.maximum(r[i[..., k]], 1e-9)
            t = np.clip(1 - d[..., k] / R, 0, 1)
            h = np.minimum(h, -deep * R * np.sqrt(t * (2 - t)))
            hole = np.maximum(hole, step(0, .35, t))
        return h, hole

    def discs(self, each, radius, share=1.0, spread=.6, ragged=.25, where=None):
        """Lichen: patches that grow outward from a point and stop where they meet. Gives how far in (0 outside, 1 the middle) and which."""
        p = self.seeds(each)
        r = (radius * np.exp(self.rng.normal(0, spread, len(p))) * (self.rng.random(len(p)) < share)).astype(F)
        if where is not None:
            j = (((self.size - p[:, 1]) / self.px).astype(int) % self.n, (p[:, 0] / self.px).astype(int) % self.n)
            r *= where[j]
        d, i = self.near(p, 4)
        frill = 1 + ragged * self.noise(radius * .8, radius * .12, 1.0)
        best, who = np.zeros((self.n, self.n), F), np.zeros((self.n, self.n), np.int32)
        for k in range(4):
            R = r[i[..., k]]
            t = 1 - d[..., k] * frill / np.maximum(R, 1e-9)
            m = t > best
            best, who = np.where(m, t, best), np.where(m, i[..., k], who)
        return best, who

    def worn(self, h, metres, much=1.0):
        """Edges rounded off and hollows left as they are, as rain does."""
        s = self.blur(h, metres)
        return h - much * np.maximum(h - s, 0)

    def hollow(self, h, metres):
        """How far below its surroundings a point lies, in shares of `metres`: over 0 in hollows, under 0 on edges."""
        return (self.blur(h, metres) - h) / metres

    def open(self, h, reach=None, ways=12):
        """The share of the sky each point sees over its neighbours."""
        reach = reach or self.size / 14
        k = max(1, self.n // 1024)  # broad enough at half fineness
        q = h[::k, ::k].astype(F)
        px, seen = self.px * k, np.zeros_like(q)
        steps = np.unique(np.round(np.geomspace(1, reach / px, 9)).astype(int))
        for a in range(ways):
            t, c, s = np.zeros_like(q), math.cos(2 * math.pi * a / ways), math.sin(2 * math.pi * a / ways)
            for d in steps:
                i, j = round(d * s), round(d * c)
                if i or j:
                    t = np.maximum(t, (np.roll(q, (i, j), (0, 1)) - q) / (math.hypot(i, j) * px))
            seen += 1 - t / np.sqrt(1 + t * t)
        seen /= ways
        return ndimage.zoom(seen, k, order=1, mode="grid-wrap", grid_mode=True).astype(F) if k > 1 else seen

    def slope(self, h):
        gx = (np.roll(h, -1, 1) - np.roll(h, 1, 1)) / (2 * self.px)
        gy = (np.roll(h, 1, 0) - np.roll(h, -1, 0)) / (2 * self.px)
        return gx, gy


def lit(s: Slab, h, colour, sun=(-.62, .55, .56), rough=.9, exposure=1.0, sky=.22):
    """A photo of it by the sun and the sky, to judge it by."""
    L = np.array(sun) / np.linalg.norm(sun)
    gx, gy = s.slope(h)
    n = np.stack([-gx, -gy, np.ones_like(gx)], -1)
    n /= np.linalg.norm(n, axis=-1, keepdims=True)
    shade = np.ones_like(h)
    per = L[2] / math.hypot(L[0], L[1])
    ux, uy = L[0] / math.hypot(L[0], L[1]), L[1] / math.hypot(L[0], L[1])
    for d in np.unique(np.round(np.geomspace(1, np.ptp(h) / per / s.px + 2, 26)).astype(int)):
        j, i = round(d * ux), round(d * uy)
        if i or j:
            r = math.hypot(i, j) * s.px
            other = np.roll(h, (i, -j), (0, 1))
            shade = np.minimum(shade, 1 - step(0, .06 * r + s.px, other - h - r * per))
    o = s.open(h)[..., None]
    d = np.clip(n @ L.astype(F), 0, None)[..., None] * shade[..., None]
    light = d * np.array([1.0, .93, .82]) * 2.1 + o * o * np.array([.75, .9, 1.15]) * sky * 2.1 + (1 - o) * .12 * colour
    c = colour * light * exposure
    c = c * (2.51 * c + .03) / (c * (2.43 * c + .59) + .14)  # the film's curve
    return (np.clip(c, 0, 1) ** (1 / 2.2) * 255).astype(np.uint8)
