"""The masonry library: cut stone, brick, plaster and roofs, at two sizes.

    python library/make/masonry.py brooklyn-granite      bake this one
    python library/make/masonry.py                       bake all of them
    python library/make/masonry.py travertine --look DIR only pictures to judge it by

`courses` is some metres of wall, its beds level: x is metres along it, y metres up. `block` is a metre of the stone itself, with no joint in it.
A wall is laid here, stone by stone (`Wall`), and each stone gets its face from a scan of a real one (`Quarry`, stone_scan.py), its shade taken
out, its tone and warmth its own. Rubble, brick, plaster and roofs are scans of whole walls. Soot under ledges, streaks and tide lines are not in
here: they depend on what stands above, which only the shader knows."""

from __future__ import annotations

import json
import math
import sys
from functools import lru_cache
from pathlib import Path

import numpy as np
from scipy import ndimage

sys.path.insert(0, str(Path(__file__).parent))
from stone import STEEP, pack  # noqa: E402
from stone_kit import F, Slab, lit, mix, step  # noqa: E402
from stone_scan import fetch, picture  # noqa: E402

OUT = Path(__file__).resolve().parents[2] / "photocopy" / "library" / "masonry"
N = 2048
c = lambda *q: np.array(q, F)
KINDS: dict = {}


def lichens(s: Slab, h, col, kinds, where=None):
    """Lichen on what stands out and gets light. `kinds`: colour, radius, metres between them, share, how thick, how it grows."""
    for tint, radius, each, share, thick, look in kinds:
        t, who = s.discs(each, radius, share, .55, .3, where)
        on = step(0, .06, t)
        n = s.noise(radius * .5, s.px * 2, 1.4)
        if look == "rim":     # grey middle, pale edge, black fruit dots
            _, dots = s.pits(max(radius * .13, s.px * 5), max(radius * .035, s.px * 1.6), .3, .3, .75)
            q = mix(np.array(tint, F), np.array(tint, F) * 1.5, step(.22, .05, t))
            q = mix(q, c(.03, .03, .03), dots * step(.2, .4, t) * .9)
        elif look == "leaf":  # lobes at the edge, worn out in the middle
            q = np.array(tint, F) * (1 + .22 * n[..., None])
            on = on * (1 - step(.55, .8, t + .12 * n) * .8)
        else:                 # a thin crust that breaks up into specks
            m = s.noise(radius * .55, radius * .06, 1.2)
            q = np.array(tint, F) * (1 + .12 * m[..., None])
            on = on * step(-.05, .12, m * .5 + 2.4 * t - .45)
        q = q * s.each(who, .8, 1.2)[..., None]
        col = mix(col, q, on)
        h = h + on * thick * (.7 + .3 * n)
    return h, col


def kind(name, title, of, colour, rough=.9, metres=4.0):
    """`of` lists what a map, a heritage list or a guide book calls it, `colour` is its true mean reflectance, linear, `metres` how
    much wall a square of it covers."""
    def keep(f):
        KINDS[name] = dict(title=title, of=of, colour=colour, rough=rough, metres=metres, make=f)
        return f
    return keep


# ------------------------------------------------------------------------------------------------------------- real stone

class Quarry:
    """A scan as height in metres and as a share of its own mean colour with the shade it was photographed in taken out."""

    def __init__(self, name: str, shade: float = .75, even: float = .5):
        files, metres = fetch(name)
        s = self.s = Slab(N, metres, 1)
        col = np.maximum(picture(files["Diffuse"])[:N, :N], .02)
        col = np.where(col <= .04045, col / 12.92, ((col + .055) / 1.055) ** 2.4).astype(F)
        z = picture(files["Displacement"])
        z = z if z.ndim == 2 else z[..., 0]
        nor = picture(files["nor_gl"]) * 2 - 1
        up = np.maximum(nor[..., 2], .15)
        gx, gy = -nor[..., 0] / up, -nor[..., 1] / up
        # the picture of tilts is far finer than that of heights, so the height is summed up from it, and only its broad swells come from the other
        X, Y = 2j * np.pi * s.fx, -2j * np.pi * s.fy
        q = np.abs(X) ** 2 + np.abs(Y) ** 2
        q[0, 0] = 1
        # up the picture is up the wall, so rows run down it
        fine = (np.conj(X) * np.fft.rfft2(gx - gx.mean()) + np.conj(Y) * np.fft.rfft2(gy - gy.mean())) / q
        hx, hy = s.slope(z)
        x, y = np.r_[hx.ravel()[::7], hy.ravel()[::7]], np.r_[gx.ravel()[::7], gy.ravel()[::7]]
        m = np.abs(y) < 1.5
        deep = float((x[m] * y[m]).sum() / max((x[m] ** 2).sum(), 1e-12)) if np.ptp(z) > 1e-4 else 0
        f = np.hypot(s.fx, s.fy)
        low = np.exp(-(f * .06) ** 2) if deep else 0 * f
        self.h = np.fft.irfft2(np.fft.rfft2(z * deep) * low + fine * (1 - low if deep else 1 - np.exp(-(f * metres / 3) ** 4)), (N, N)).astype(F)
        self.h -= np.median(self.h)
        self.mean = col.mean((0, 1))
        lg = np.log(col)
        self.col = np.exp(lg - np.clip(shade * self.shade(lg.mean(-1)), -.8, .35)[..., None])
        broad = s.blur(self.col, metres / 7)
        self.col /= (broad / broad.mean((0, 1))) ** even
        self.col /= self.col.mean((0, 1))

    def shade(self, lg):
        """As much of the brightness as follows from how the face leans and how open it lies."""
        s, h = self.s, self.h
        gx, gy = s.slope(s.blur(h, s.px * 2))
        o = s.open(h)
        k = [np.clip(gx, -1.5, 1.5), np.clip(gy, -1.5, 1.5), o, o * o] + [np.clip(s.hollow(h, r), -.4, .4) for r in (.006, .02, .06)]
        k = np.stack([(a - a.mean()).ravel() for a in k], 1)
        b = lg.ravel() - lg.mean()
        w = np.linalg.lstsq(k[::11], b[::11], rcond=None)[0]
        return (k @ w.astype(F)).reshape(h.shape).astype(F)

    def cut(self, a, x, y):
        """A field read at metres along and up the scan, over its edges if need be."""
        at = [(self.s.size - y) / self.s.px - .5, x / self.s.px - .5]
        if a.ndim == 2:
            return ndimage.map_coordinates(a, at, order=1, mode="grid-wrap").astype(F)
        return np.stack([ndimage.map_coordinates(a[..., k], at, order=1, mode="grid-wrap") for k in range(3)], -1).astype(F)


USED: set[str] = set()  # the scans that went into what is being made


@lru_cache(4)
def _opened(name: str) -> Quarry:
    return Quarry(name)


def quarry(name: str) -> Quarry:
    USED.add(name)
    return _opened(name)


# where the stones lie in three scans of walls: left, right, top and bottom in hundredths of the scan, joint to joint
STONES = {
    "sandstone_blocks_05": [(x0, x1, y0, y1) for y0, y1, xs in (
        (1.2, 16.3, ((2.7, 23), (23.3, 41), (41.4, 64.2), (64.7, 85.1), (85.6, 102.4))),
        (16.6, 31.7, ((97.9, 129.4), (29.9, 76.6), (77.2, 97.4))),
        (32, 47.2, ((13.8, 31.6), (32, 49.6), (50.1, 67), (67.4, 91.9), (92.3, 113.4))),
        (47.8, 62.6, ((13, 35), (43.3, 62.4), (62.8, 90.1), (90.6, 112.6))),
        (63.2, 74.3, ((1.6, 19.6), (20.1, 40.6), (41, 57.4), (57.7, 73.6), (73.9, 101.1))),
        (75, 85.5, ((12.3, 34.2), (41.7, 81), (81.4, 112))),
        (86.1, 101, ((17.4, 50.1), (50.5, 72.3), (72.7, 89.7), (90.2, 117)))) for x0, x1 in xs],
    "rough_block_wall": [
        (35.6, 55.6, 40.2, 55.6), (14.6, 34.8, 39.8, 49.8), (30.8, 49.6, 63.4, 72.4), (56.6, 72.6, 58, 71.6), (60.2, 77.2, 2.6, 15.2), (28.6, 43.6, .2, 15),
        (29.4, 45.4, 30, 39.6), (68.6, 82.2, 30, 38.8), (60.4, 71.8, 16, 28.8), (89.8, 106, 73.6, 90.6), (18.6, 31, 83, 94), (99.4, 118.6, 90.4, 100.4),
        (31.2, 46.4, 82.8, 94), (68, 87.4, 84.6, 90.4), (77.8, 88, 39.6, 49.6), (2.2, 20.2, 50, 56.6), (0, 15.8, 8.2, 19.8), (8.6, 18.8, 57, 72.4)],
    "medieval_blocks_03": [(x0, x1, y0, y1) for y0, y1, xs in (
        (.6, 19.7, ((13.9, 46.6), (47.4, 77.1), (77.9, 113.1))),
        (20.5, 39.8, ((4.4, 27.3), (28.6, 65.6), (67.1, 83.7), (85, 103.5))),
        (40.6, 60, ((2.4, 36.9), (38.1, 56.3), (57.6, 101))),
        (61.6, 79.8, ((95, 130.3), (31.6, 74.1), (75.6, 93.9))),
        (81.2, 99.6, ((.9, 17.7), (19.1, 50.8), (52, 63.4), (64.6, 100)))) for x0, x1 in xs],
}


# --------------------------------------------------------------------------------------------------------- laying a wall

class Wall:
    """Stones in level courses over a square that joins itself. `high` and `long` are the usual metres of a course and a stone, `joint` how wide
    the joints are, `off` how far a stone's edges stray from true. Gives for each point which stone it is in (`who`), how far inside its edge
    (`d`, under 0 in the joint), and where in the stone from its lower left corner (`u`, `v`, metres)."""

    def __init__(self, s: Slab, high, long, joint, off=.002, spread=.3, ragged=0.0, corner=.004):
        self.s, rng, n = s, s.rng, s.n
        high = np.array(high, float) * s.size / np.sum(high)
        self.beds = np.r_[0, np.cumsum(high)][:-1]
        self.who = np.zeros((n, n), np.int32)
        self.d, self.u, self.v = np.full((n, n), -9, F), np.zeros((n, n), F), np.zeros((n, n), F)
        self.box, ends = [], None
        stray = ragged * s.noise(.06, .006, 1.1) if ragged else np.zeros((n, n), F)
        for y0, h in zip(self.beds, high):
            count = max(2, round(s.size / long))
            for _ in range(400):  # upright joints keep clear of those below
                w = np.exp(rng.normal(0, spread, count))
                w = np.clip(w / w.sum() * s.size, h * .55, None)
                at = (np.cumsum(w / w.sum() * s.size) + rng.uniform(0, s.size)) % s.size
                if ends is None or np.abs((at[:, None] - ends[None] + s.size / 2) % s.size - s.size / 2).min() > min(.09, long * .16):
                    break
            ends = at
            at = np.sort(at)
            for x0, x1 in zip(at, np.r_[at[1:], at[0] + s.size]):
                self.box.append((x0, y0, x1 - x0, h))
                e = rng.normal(0, off, 4) + joint / 2
                ix = np.arange(int(x0 / s.px) - 2, int(x1 / s.px) + 3)
                iy = np.arange(int(y0 / s.px) - 2, int((y0 + h) / s.px) + 3)
                u, v = np.meshgrid((ix + .5) * s.px - x0, (iy + .5) * s.px - y0)
                at_ = np.ix_((n - 1 - iy) % n, ix % n)
                # a box with its corners a little rounded, its edges a little askew
                k = rng.normal(0, off * 1.5, 2)
                a, b = np.minimum(u - e[0] - k[0] * (v / h - .5), x1 - x0 - e[1] - u), np.minimum(v - e[2] - k[1] * (u / (x1 - x0) - .5), h - e[3] - v)
                d = np.minimum(a, b)
                m = (a < corner) & (b < corner)
                d = np.where(m, corner - np.hypot(corner - a, corner - b), d).astype(F) + stray[at_]
                m = (u >= 0) & (u < x1 - x0) & (v >= 0) & (v < h)
                for whole, part in ((self.d, d), (self.u, u), (self.v, v), (self.who, np.full(d.shape, len(self.box) - 1))):
                    q = whole[at_]
                    q[m] = part[m]
                    whole[at_] = q
        self.box = np.array(self.box)

    def dealt(self, way=1.0, tries=300):
        """A number for each stone, spread like a bell of width 1, so dealt out that light and dark ones lie well mixed and no patch tells the tile."""
        from scipy.stats import norm
        k, s, m = len(self.box), self.s, 32
        z = norm.ppf((np.arange(k) + .5) / k)
        own = self.who[s.n // m // 2 :: s.n // m, s.n // m // 2 :: s.n // m]
        best = None
        for _ in range(tries):
            q = s.rng.permutation(z)
            r = ndimage.gaussian_filter(q[own], (2.5, 3), mode="wrap").std()
            if best is None or r < best[0]:
                best = r, q
        return (best[1] * way).astype(F)

    def of(self, q):
        """A number a stone, laid out over the wall."""
        return np.asarray(q, F)[self.who]

    def faces(self, names, bold=(0, 9), most=9.0):
        """Each stone's face cut from a true one of about its shape: its relief in metres off its own edge, and its colour as a share of the usual.
        No face is dealt twice while there are others. `bold` is the least and the most that a face may stand up and down, metres, lest the one
        great boulder among them show where the square repeats; `most` how many times deeper than on the scan it may be for its larger size."""
        s = self.s
        h, col = np.zeros((s.n, s.n), F), np.ones((s.n, s.n, 3), F)
        pool = [(n, tuple(q / 100 for q in r)) for n in names for r in STONES[n]]
        used = np.zeros(len(pool))
        order = np.argsort(-self.box[:, 2] * self.box[:, 3])
        shapes = np.array([np.log((r[1] - r[0]) / (r[3] - r[2])) for _, r in pool])
        jobs = {}
        for b in order:
            w, t = self.box[b, 2:]
            j = int(np.argmin(np.abs(shapes - np.log(w / t)) + .45 * used + s.rng.uniform(0, .25, len(pool))))
            used[j] += 1
            jobs.setdefault(pool[j][0], []).append((b, pool[j][1], s.rng.random() < .5, s.rng.random() < .35))
        spots = ndimage.find_objects(self.who + 1)
        for name, todo in jobs.items():
            q = quarry(name)
            S = q.s.size
            for b, (x0, x1, y0, y1), left, over in todo:
                w, t = self.box[b, 2:]
                m = self.who[spots[b]] == b
                u, v = self.u[spots[b]][m] / w, self.v[spots[b]][m] / t
                u, v = 1 - u if left else u, 1 - v if over else v
                z = q.cut(q.h, (x0 + u * (x1 - x0)) * S, (1 - y1 + v * (y1 - y0)) * S)
                edge = np.minimum(np.minimum(u, 1 - u) * w, np.minimum(v, 1 - v) * t)
                rim = (edge > .06 * t) & (edge < .16 * t)
                grown = np.sqrt(w * t / ((x1 - x0) * (y1 - y0) * S * S))
                z = (z - np.median(z[rim])) * min(grown, most)
                z *= np.clip(z.std(), *bold) / max(z.std(), 1e-6)
                h[spots[b]][m] = z
                k = q.cut(q.col, (x0 + u * (x1 - x0)) * S, (1 - y1 + v * (y1 - y0)) * S)
                col[spots[b]][m] = k / k.mean(0)
        return h, col

    def rubbed(self, name, upto, deep=1.0):
        """What is finer than `upto` metres on a scan, life-size, taken from another spot of it for every stone."""
        q, s = quarry(name), self.s
        fine = q.h - q.s.blur(q.h, upto)
        o = s.rng.uniform(0, q.s.size, (len(self.box), 2))
        return q.cut(fine, self.u + self.of(o[:, 0]), self.v + self.of(o[:, 1])) * deep

    def lean(self, much=.0011):
        """Every stone set a hair out of true: metres at its edge."""
        k, (w, t) = len(self.box), self.box[:, 2:].T
        g = self.s.rng.normal(0, much, (k, 2)) * 2
        return self.of(g[:, 0] / w) * (self.u - self.of(w / 2)) + self.of(g[:, 1] / t) * (self.v - self.of(t / 2))

    def own(self, a, turn=False):
        """A field read at another spot for every stone, so that nothing runs on from one into the next; `turn` lays some of them the other way about."""
        s, k = self.s, len(self.box)
        o, f = s.rng.uniform(0, s.size, (k, 2)), np.where(s.rng.random((k, 2)) < .5, -1, 1) if turn else np.ones((k, 2))
        at = [((s.size - self.v * self.of(f[:, 1]) - self.of(o[:, 1])) / s.px) % s.n, ((self.u * self.of(f[:, 0]) + self.of(o[:, 0])) / s.px) % s.n]
        g = lambda q: ndimage.map_coordinates(q, at, order=1, mode="grid-wrap").astype(F)
        return g(a) if a.ndim == 2 else np.stack([g(a[..., i]) for i in range(3)], -1)

    def chipped(self, often=.5, big=.02, small=.004):
        """The edge `d` with bites out of it, more at the corners: how far inside its true edge a point lies."""
        s = self.s
        w, t = self.of(self.box[:, 2]), self.of(self.box[:, 3])
        corner = np.exp(-(np.minimum(self.u, w - self.u) ** 2 + np.minimum(self.v, t - self.v) ** 2) / (big * 3) ** 2)
        bite = np.clip(s.noise(big * 5, small, .9) - 1.1 + corner * 1.2 + (often - .5), 0, 2)
        return self.d - bite * big

    def pointed(self, h, col, d, back, mortar, soft=.0015, gone=.0):
        """Mortar in the joints, `back` metres behind the edge of the stones, and in a share `gone` of them fallen out."""
        s, n = self.s, self.s.noise
        z = -back + .0016 * n(.05, .004, 1.3) + .0006 * n(.006, 0, 1.6)
        out = step(0, .5, n(.35, .02, 1.0, 2) - _cut(n(.35, .02, 1.0, 2), 1 - gone)) if gone else 0 * d
        z = z - out * back * 1.2
        on = step(-soft, soft, d)
        tint = mortar * (1 + .10 * n(.25, .01, 1.2) + .09 * n(.008, 0, 1.6))[..., None]
        return mix(z, h, on).astype(F), mix(mix(tint, tint * .45, out), col, on)


def _cut(q, share):
    return float(np.quantile(q[::4, ::4], share))


def arris(d, r):
    """How far an edge rounded to `r` metres lies below the face, `d` inside the edge."""
    q = np.clip(r - d, 0, r)
    return -(r - np.sqrt(np.maximum(r * r - q * q, 0)))


def crystals(s: Slab, size, tones, dark=.10, far=False):
    """Granite's own crystals, about `size` metres: feldspar, quartz between, black mica. Gives a share of the usual colour, and their relief."""
    if far:  # smaller than a pixel: only the speckle that is left of them
        q = s.noise(size * 1.6, 0, 1.8)
        return (1 + .13 * q + .05 * s.noise(size * 4, 0, 1.6))[..., None] * np.ones(3, F), 0 * q
    pts = s.seeds(size)
    d, i = s.near(pts, 2, s.warp(size * 1.6, size * .09, size * .2))
    sort, shade = s.rng.random(len(pts))[i[..., 0]], s.each(i[..., 0].astype(np.int32), -1, 1)
    col = np.zeros((s.n, s.n, 3), F)
    share = (.44, .20, 1 - dark - .64, dark)
    for k, (lo, hi) in enumerate(zip(np.cumsum((0, *share[:3])), np.cumsum(share))):
        col[(sort >= lo) & (sort < hi)] = tones[k]
    col *= (1 + .15 * shade)[..., None]
    few = s.seeds(size * 5)
    D, I = s.near(few, 1, s.warp(size * 3, size * .2, size * .4), 1.6)
    lath = step(0, size * .25, size * 1.3 * (.5 + s.rng.random(len(few)))[I[..., 0]].astype(F) - D[..., 0]) * (s.rng.random(len(few)) < .45)[I[..., 0]]
    col = mix(col, np.array(tones[0], F) * 1.12, lath)
    fl = s.seeds(size * .7)
    D, I = s.near(fl, 1, s.warp(size * .7, size * .1, size * .2))
    flake = step(0, size * .08, size * .2 * (.6 + .8 * s.rng.random(len(fl)))[I[..., 0]].astype(F) - D[..., 0]) * (s.rng.random(len(fl)) < dark * 2.4)[I[..., 0]]
    col = mix(col, np.array(tones[3], F), flake * .9) * (1 + .05 * s.noise(size * .3, 0, 1.6))[..., None]
    gap = d[..., 1] - d[..., 0]
    z = s.blur((np.where(sort > .64, np.where(sort > 1 - dark, -.06, .035), 0) + .03 * shade).astype(F), size * .06) - .035 * step(size * .1, 0, gap)
    return col / col.mean((0, 1)), (z * (1 - lath) + .03 * lath) * size


def plain(s: Slab, own, much):
    """What a scan's colour says of light and dark within a stone, without its hue and without what is as broad as the stone: that was dirt or shade."""
    g = own.mean(-1)
    return ((g / s.blur(g, .09) ** .8) ** much)[..., None]


GREYS = ((.52, .50, .46), (.47, .42, .36), (.27, .265, .255), (.085, .078, .072))
WARM = c(1.10, .985, .86)


def tinted(w: Wall, col, tone, warm, rust=0.0):
    """Every stone its own tone, spread by `tone` about the usual, and its own warmth."""
    a, b = w.dealt(tone), w.dealt(warm, 80)
    hue = np.exp(b[:, None] * np.log(WARM) * 2) * np.exp(a - a.std() ** 2 / 2)[:, None]
    if rust:  # a few came from the skin of the quarry, stained by iron
        hue[w.s.rng.random(len(hue)) < rust] *= c(1.03, .94, .82)
    return col * hue.astype(F)[w.who]


# ---------------------------------------------------------------------------------------------------------------- granite

def quarry_faced(s: Slab, deep, over=False):
    """A metre of broken granite: the breaks of a true cliff, twenty metres of it, laid finer, as granite breaks alike at every size."""
    q = quarry("marble_cliff_05")
    x, y = (-s.x, -s.y) if over else (s.x, s.y)
    k = q.s.size / s.size
    swell = .009 * s.noise(.45, .03, .95) + .0013 * s.noise(.07, .004, 1.2)
    return q.cut(q.h, x * k, y * k) / k * deep + swell, q.cut(q.col, x * k, y * k)


@kind("brooklyn-granite", "big quarry-faced granite with a chiselled margin", ["brooklyn bridge", "rusticated granite", "rock-faced granite", "quarry-faced", "bridge pier", "anchorage", "maine granite", "new york granite"], (.258, .247, .218), .9)
def brooklyn(s: Slab, size: str):
    n = s.noise
    if size == "block":
        h, own = quarry_faced(s, 2.6)
        spots, z = crystals(s, .0045, GREYS, .06)
        h += z + .0009 * n(.03, .003, 1.2)
        col = c(.258, .247, .218) * spots * mix(np.ones(3, F), own, .30)
        col = mix(col, col * c(1.05, .90, .72), step(.2, 1.8, n(.35, .01, 1.1)) * .55)
        return lichens(s, h, col * (1 + .07 * n(.12, .01, 1.2))[..., None], [((.045, .044, .042), .006, .06, .3, .0001, "crust")], step(0, .9, n(.3, .03)))
    w = Wall(s, [.60, .72, .64, .70, .62, .72], 1.32, .013, .003, .24, .0022)
    face, own = w.faces(["rough_block_wall", "sandstone_blocks_05"], (.013, .023), 1.6)
    d = w.chipped(.45, .012, .004)
    # the margin is chiselled flat, strokes across it, and the rock stands out from inside of it, broken off unevenly
    wide = w.of(s.rng.uniform(.030, .052, len(w.box)))
    steep = .018 + .075 * step(-.6, 1.6, n(.5, .06, .9))  # broken off square here, running out flat there
    rock = step(0, 1, (d - wide + .010 * n(.16, .012, 1.1)) / steep)
    a, b = np.minimum(w.u, w.of(w.box[:, 2]) - w.u), np.minimum(w.v, w.of(w.box[:, 3]) - w.v)
    comb = np.sin(2 * np.pi * np.where(a < b, w.v, w.u) / .017 + 2.2 * n(.05, .01)) * .0009 + .0010 * n(.02, .004, 1.3)
    rough = w.rubbed("rock_surface", .05, 1.3)
    out = w.of(s.rng.uniform(.010, .042, len(w.box))) * (1 + .35 * n(.7, .1, .8))
    h = w.of(s.rng.normal(0, .004, len(w.box))) + rock * (out + face + rough) + (1 - rock) * comb + arris(d, .006)
    spots, _ = crystals(s, .0065, GREYS, far=True)
    col = c(.258, .247, .218) * spots * plain(s, own, .7)
    col = tinted(w, col, .145, .085, .05)
    col = mix(col, col * c(1.14, 1.12, 1.08), (1 - rock) * .7)
    col = mix(col, col * c(.80, .72, .60), step(.3, 1.9, n(.9, .015, 1.1)) * .45)      # iron out of the mica
    col = mix(col, col * c(.62, .62, .60), step(.4, 1.8, n(.5, .008, 1.25)) * rock * .5)  # a hundred years of town on what stands out
    return w.pointed(h, col, d, .014, c(.25, .235, .205), gone=.12), w


@kind("cornish-granite", "rough-faced grey granite in small courses", ["tower bridge", "cornish granite", "granite ashlar", "granite", "pier granite", "aberdeen granite", "hammer-dressed granite"], (.325, .294, .245), .9, metres=3.3)
def cornish(s: Slab, size: str):
    n = s.noise
    if size == "block":
        h, own = quarry_faced(s, 1.8, True)
        spots, z = crystals(s, .0060, ((.60, .57, .52), (.54, .49, .42), (.34, .33, .315), (.10, .092, .085)), .05)
        h += z + .0010 * n(.03, .003, 1.2)
        col = c(.325, .294, .245) * spots * plain(s, own, .35)
        return h, mix(col, col * c(1.03, .90, .74), step(.2, 1.8, n(.3, .01, 1.1)) * .5) * (1 + .06 * n(.12, .01, 1.2))[..., None]
    w = Wall(s, [.30, .36, .32, .30, .38, .31, .35, .29, .33, .36], .60, .011, .003, .34, .0022)
    face, own = w.faces(["sandstone_blocks_05", "rough_block_wall"], (.0055, .0125), 1.2)
    d = w.chipped(.55, .010, .004)
    h = w.of(s.rng.uniform(-.006, .008, len(w.box))) + face * step(0, .02, d) + w.rubbed("rock_06", .03, .5) * w.of(s.rng.uniform(.3, 1, len(w.box))) + arris(d, .010)
    spots, _ = crystals(s, .0085, GREYS, far=True)
    col = c(.325, .294, .245) * spots * plain(s, own, .7)
    col = tinted(w, col, .17, .10, .04)
    col = mix(col, col * c(.82, .74, .62), step(.3, 1.9, n(.7, .012, 1.1)) * .4)
    col = mix(col, col * c(.60, .60, .59), step(.5, 1.9, n(.4, .008, 1.25)) * .45)
    return w.pointed(h, col, d, .010, c(.36, .335, .29), gone=.08), w


@kind("granite-ashlar", "big fine-axed granite blocks, thin joints", ["tower bridge pier", "granite pier", "embankment", "quay wall", "smooth granite", "dressed granite", "fine-axed granite", "dock wall", "granite plinth"], (.330, .283, .232), .82, metres=3.9)
def axed(s: Slab, size: str):
    n, usual = s.noise, c(.330, .283, .232)
    pink = ((.56, .50, .43), (.52, .40, .31), (.32, .30, .285), (.10, .09, .083))
    if size == "block":  # struck with a comb of blades, then a century of rain
        spots, z = crystals(s, .0060, pink, .05)
        y = s.y + .006 * n(.2, .03, .9)
        axe = np.sin(2 * np.pi * y * 160 + 1.5 * n(.03, .004)) * step(-.9, .9, n(.09, .01, 1.0, 2))
        h = z * 1.6 + .00028 * axe + .0016 * n(.25, .02, .9) + .0006 * n(.02, .002, 1.3)
        p, hole = s.pits(.05, .0035, .6, .35, .5)
        col = usual * spots * (1 + .05 * n(.25, .01, 1.2))[..., None]
        return h + p, mix(mix(col, col * c(1.03, .90, .74), step(.2, 1.8, n(.3, .01, 1.1)) * .5), col * .6, hole * .6)
    w = Wall(s, [.54, .58, .52, .56, .60, .52, .58], 1.12, .011, .0015, .20, .0010, .003)
    d = w.chipped(.35, .014, .004)
    h = w.lean(.0018) + w.of(s.rng.normal(0, .0022, len(w.box))) + .0014 * w.own(n(.5, .05, .9)) + .0005 * n(.02, 0, 1.5) + arris(d, .007)
    spots, _ = crystals(s, .0060, pink, far=True)
    col = usual * spots * (1 + .055 * w.own(n(.6, .02, 1.1)))[..., None]
    col = tinted(w, col, .125, .08, .05)
    col = mix(col, col * c(.78, .72, .64), w.own(step(.3, 1.9, n(.7, .015, 1.1))) * .5)
    col = mix(col, col * c(.66, .67, .68), w.own(step(.5, 1.9, n(.6, .012, 1.2))) * .5)
    return w.pointed(h, col, d, .010, c(.15, .13, .11), .0012, .25), w


# ------------------------------------------------------------------------------------------------- smooth stone from drawings

def shells(s: Slab, each, big, share):
    """Bits of oyster in the stone, thin curved blades. Gives where they are and which."""
    p = s.seeds(each)
    k, half = len(p), s.size / 2
    d, i = s.near(p, 2)
    on, tone = np.zeros((s.n, s.n), F), np.zeros((s.n, s.n), F)
    t, R, a = s.rng.normal(0, .5, k) + np.where(s.rng.random(k) < .5, 0, math.pi), big * np.exp(s.rng.normal(0, .45, k)), s.rng.random(k) < share
    q, wob = s.rng.random(k), .045 * s.noise(big * 1.6, big * .3, .9)
    for j in (i[..., 0], i[..., 1]):
        x, y = (s.x - p[j, 0] + half) % s.size - half, (s.y - p[j, 1] + half) % s.size - half
        u, v = x * np.cos(t[j]) + y * np.sin(t[j]), -x * np.sin(t[j]) + y * np.cos(t[j])
        r = R[j]
        thick = r * (.07 + .13 * q[j]) * np.clip(1 - (u / r) ** 2, 0, 1)
        m = step(1, .55, np.abs(np.hypot(u, v + r * 1.4) - r * 1.7 + wob * r) / np.maximum(thick, s.px * .8)) * (np.abs(u) < r) * (v > -r) * a[j]
        on, tone = np.maximum(on, m), np.where(m > on, q[j], tone)
    return on.astype(F), tone.astype(F)


@kind("portland-stone", "pale smooth limestone with thin joints", ["portland stone", "portland limestone", "tower bridge dressing", "whitbed", "ashlar", "whitehall", "st paul's cathedral", "london stone", "istrian stone"], (.60, .572, .495), .85, metres=3.6)
def portland(s: Slab, size: str):
    n, usual = s.noise, c(.60, .572, .495)
    if size == "block":
        rough, mott = quarry("rock_01"), quarry("grey_plaster_02")
        k = rough.s.size
        on, tone = shells(s, .042, .019, .6)
        on2, tone2 = shells(s, .013, .0042, .6)
        gone = step(-.4, 1.2, n(.35, .02, 1.0))  # how far the rain has taken the lime from between them
        p, hole = s.pits(.016, .0013, .6, .7, .3, 1.7, where=step(0, 1, n(.2, .02)))
        comb = np.sin(2 * np.pi * (s.x * 90 + s.y * 26 + .35 * n(.12, .02))) * step(-.2, 1.2, n(.4, .05))
        h = .0016 * n(.3, .03, .8) + 1.0 * rough.cut(rough.h - rough.s.blur(rough.h, .05), s.x * k, s.y * k) + p + (.0016 * on + .0007 * on2) * (gone + .25) * (.6 + .8 * tone) + .00018 * comb
        h += .00016 * n(.0022, 0, 1.7) - .0011 * gone * step(-.3, .8, n(.04, .003, 1.1))
        col = usual * (mott.cut(mott.col, s.x, s.y).mean(-1, keepdims=True) ** .40) * (1 + .035 * n(.0025, 0, 1.6) + .05 * n(.12, .01, 1.1))[..., None]
        col = mix(col, np.where((tone > .62)[..., None], c(.33, .32, .29), c(.76, .725, .65)), on * .85)
        col = mix(col, np.where((tone2 > .6)[..., None], c(.44, .42, .38), c(.70, .665, .59)), on2 * .7)
        return h, mix(col, col * c(.52, .48, .42), hole * .8)
    w = Wall(s, [.38, .42, .36, .40, .38, .42, .36, .44, .44], .88, .0055, .0012, .22, .0005, .002)
    d = w.chipped(.12, .010, .003)
    on, tone = shells(s, .05, .012, .5)
    mott = quarry("grey_plaster_02")
    flat = w.lean() + w.of(s.rng.normal(0, .0011, len(w.box)))
    comb = w.own(n(.012, .003, 1.4, 14, 78), True) * w.of(s.rng.uniform(0, 1, len(w.box)) ** 2)
    gone = w.own(step(.2, 1.8, n(.5, .03, 1.1)))
    h = flat + .0008 * w.own(n(.4, .05, .9)) + .00045 * comb + .0010 * on * gone + .0004 * n(.02, 0, 1.4) - .0012 * gone * step(0, 1, n(.05, .008, 1.2)) + arris(d, .003)
    col = usual * w.own(mott.col, True).mean(-1, keepdims=True) ** .30 * (1 + .030 * n(.008, 0, 1.6) + .05 * w.own(n(.35, .02, 1.1)) + .03 * w.own(n(.2, .02, .9, 5)))[..., None]
    col = mix(col, np.where((tone > .7)[..., None], c(.42, .40, .36), c(.70, .665, .59)), on * .5)
    col = tinted(w, col, .14, .07)
    col = mix(col, col * c(.66, .655, .64), w.own(step(.3, 1.8, n(.6, .02, 1.15))) * w.of(s.rng.uniform(0, 1, len(w.box)) > .4) * .95)  # grey where the rain does not wash it
    return w.pointed(h, col, d, .004, c(.52, .49, .425), .001, .05), w


def travertino(s: Slab, w=None, fine=1.0):
    """Beds a few centimetres thick, some full of holes that lie flat, left by reeds and moss in the spring that laid the stone down. Gives how
    pale each bed is, its streaks, its holes, and clouds."""
    n = s.noise
    own = w.own if w else (lambda a, turn=False: a)
    y = s.y + .016 * fine * n(1.3 * fine, .12 * fine, .8, 2.5)
    bed = s.ring(y, .32 * fine, .010 * fine, 1.15) + .55 * n(.45 * fine, .02 * fine, 1.0, 5)
    streak = n(.05 * fine, .003 * fine, 1.2, 9)
    bed, streak, cloud = own(bed), own(streak), own(n(.6 * fine, .02 * fine, 1.15, 1.8))
    a, b, e = own(n(.10 * fine, .004 * fine, 1.2, 2.6)), own(n(.030 * fine, .002 * fine, 1.25, 1.9)), own(n(.012 * fine, 0, 1.2, 1.5))
    much = w.of(s.rng.normal(0, .28, len(w.box))) if w else .1
    loose = step(-.4, 1.7, bed + .25 * cloud) + much  # beds of matted reed are open, beds of still water dense
    big, mid, tiny = step(0, .16, a - 2.75 + 1.25 * loose + .15 * b), step(0, .22, b - 2.5 + 1.15 * loose), step(0, .3, e - 2.7 + 1.1 * loose)
    return bed, streak, cloud, big, mid, tiny


@kind("travertine", "honey-white travertine in large smooth blocks", ["travertin", "st peter's", "vatican", "colosseum", "rome", "bernini", "colonnade"], (.60, .52, .405), .8)
def travertine(s: Slab, size: str):
    n, usual = s.noise, c(.60, .52, .405)
    w = None if size == "block" else Wall(s, [.62, .70, .66, .72, .64, .66], 1.45, .006, .0015, .22, .0006, .003)
    bed, streak, cloud, big, mid, tiny = travertino(s, w, .6 if w is None else 1.0)
    deep = 1.0 if w else .55
    h = -.009 * deep * big * (.7 + .3 * n(.010, .0015, 1.3)) - .0032 * deep * mid - .0008 * tiny + .00016 * streak + .0006 * n(.4, .04, .9)
    if w is None:
        r = quarry("rock_01")
        h = s.blur(h, .0011) + .35 * r.cut(r.h - r.s.blur(r.h, .03), s.x * r.s.size, s.y * r.s.size) + .00010 * n(.002, 0, 1.6)
    else:
        h = s.blur(h, .0012) + w.lean() + w.of(s.rng.normal(0, .0015, len(w.box))) + .0003 * n(.015, 0, 1.4)
    col = usual * (1 + .034 * streak + .045 * cloud + .022 * n(.004, 0, 1.6))[..., None]
    col = mix(col, usual * c(.93, .80, .62), step(-.1, 2.0, bed * .8 + .5 * cloud) * .62)
    col = mix(col, usual * c(1.13, 1.17, 1.22), step(.1, 1.8, -bed * .8 + .5 * streak) * .5)
    hole = np.maximum.reduce([big, mid * .75, tiny * .4])
    col = mix(col, usual * (c(.55, .46, .35) * (1 + .25 * n(.008, .001, 1.3)[..., None])), s.blur(hole, .0015) * .8)
    if w is None:
        return h, col
    d = w.chipped(.3, .012, .003)
    col = tinted(w, col, .13, .11)
    col = mix(col, col * c(.70, .69, .67), w.own(step(.3, 1.8, n(.8, .02, 1.15))) * .6)
    return w.pointed(h + arris(d, .004), col, d, .006, c(.50, .44, .35), .001, .15), w


@kind("brownstone", "brown sandstone ashlar, flaking", ["brownstone", "new york brownstone", "row house", "harlem", "brooklyn heights", "red sandstone", "old red sandstone"], (.205, .128, .092), .93, metres=3.0)
def brownstone(s: Slab, size: str):
    n, usual = s.noise, c(.205, .128, .092)
    w = None if size == "block" else Wall(s, [.36, .42, .38, .34, .40, .36, .38, .36], .86, .006, .0015, .25, .0007, .004)
    own = w.own if w else (lambda a, turn=False: a)
    k = 1 if w else .45
    lam = own(n(.10 * k, .004 * k, 1.1, 7) + .6 * n(.5 * k, .02 * k, 1.0, 6)) * .7
    a, off = s.scabs(.75 * k, .010 * k, .11, .0045 * k ** .5, .0012, 1.0, 1.8)
    b, off2 = s.scabs(.25 * k, .006 * k, .07, .0014, .0008, 1.1, 1.8)
    r = quarry("rock_08")
    rough = r.cut(r.h - r.s.blur(r.h, .08), s.x * r.s.size / s.size * (1 if w is None else 2), s.y * r.s.size / s.size * (1 if w is None else 2))
    a, off, b, off2 = own(a), own(off), own(b), own(off2)
    sand = n(.0035 if w else .0016, 0, 1.8)
    h = a + b + .00018 * lam + .0002 * sand + .0008 * n(.4 * k, .04 * k, .9) + rough * (.12 + .55 * np.maximum(off, off2 * .6))
    col = usual * (1 + .07 * lam + .05 * sand + .06 * own(n(.4 * k, .02 * k, 1.1)))[..., None]
    col = mix(col, usual * c(1.22, 1.16, 1.10), np.maximum(off * .6, off2 * .5))
    if w is None:
        p = s.seeds(.0014)
        q = s.each(s.near(p, 1)[1][..., 0].astype(np.int32), 0, 1)
        return h, mix(col * (1 + .28 * (q - .5))[..., None], c(.42, .36, .30), (q > .955) * .5)
    d = w.chipped(.35, .014, .004)
    col = tinted(w, col, .15, .12)
    col = mix(col, col * c(.62, .64, .68), w.own(step(.3, 1.8, n(.6, .02, 1.1))) * .55)
    return w.pointed(h + w.lean() + arris(d, .005), col, d, .005, c(.23, .165, .125), .001, .12), w


@kind("limestone-ashlar", "warm limestone blocks, picked and weathered", ["limestone", "ashlar", "bath stone", "lutetian", "paris stone", "jerusalem stone", "cathedral", "castle", "cotswold", "sandstone ashlar", "mares"], (.46, .385, .275), .92, metres=3.3)
def ashlar(s: Slab, size: str):
    n, usual = s.noise, c(.46, .385, .275)
    if size == "block":
        q = quarry("rock_04")
        k = q.s.size
        h = q.cut(q.h, s.x * k, s.y * k) / k * .7 + .00016 * n(.002, 0, 1.7)
        return h, usual * q.cut(q.col, s.x * k, s.y * k) ** .75 * (1 + .04 * n(.003, 0, 1.6))[..., None]
    w = Wall(s, [.36, .40, .33, .38, .35, .40, .36, .34, .38], .72, .009, .002, .3, .0015)
    face, own = w.faces(["medieval_blocks_03"], most=1)
    d = w.chipped(.45, .014, .004)
    h = face * step(0, .012, d) + w.lean() + w.of(s.rng.normal(0, .002, len(w.box))) + arris(d, .008)
    col = evened(tinted(w, usual * own ** .7, .15, .10), w, .42)
    return w.pointed(h, col, d, .007, c(.47, .41, .32), gone=.10), w


# Indiana's own: the grey and buff oolite of Bedford and Bloomington, of which half the nation's public buildings are. Sawn smooth it is as even
# as a stone can be; broken with a pitching tool it stands out in the middle of each block and falls back to a drawn edge.

@kind("indiana-rock-face", "quarry-faced Indiana limestone in courses of many heights, pitched to a line", ["indiana limestone", "bedford limestone", "bedford stone", "rock-faced limestone", "quarry-faced limestone", "collegiate gothic", "romanesque revival", "bloomington"], (.430, .385, .300), .92)
def rockface(s: Slab, size: str):
    n, usual = s.noise, c(.430, .385, .300)
    if size == "block":
        h, own = quarry_faced(s, 1.5)
        h = h + .00035 * n(.0022, 0, 1.6) + .0009 * n(.03, .003, 1.2)
        col = usual * plain(s, own, .30) * (1 + .05 * n(.0022, 0, 1.6) + .06 * n(.12, .01, 1.2))[..., None]
        return h, mix(col, col * c(.62, .60, .58), step(.5, 2.0, n(.28, .008, 1.1)) * .55)
    w = Wall(s, [.21, .32, .17, .40, .24, .30, .16, .36, .26, .20, .42, .22, .34, .18, .22], .62, .010, .003, .42, .0025)
    face, own = w.faces(["rough_block_wall", "sandstone_blocks_05"], (.011, .021), 1.6)
    d = w.chipped(.45, .012, .004)
    broken = step(0, 1, (d + .006 * n(.12, .01, 1.1)) / (.012 + .045 * step(-.6, 1.6, n(.4, .05, .9))))
    h = w.of(s.rng.uniform(.010, .026, len(w.box))) * broken + face * broken + w.rubbed("rock_06", .03, .7) + arris(d, .008)
    col = usual * plain(s, own, .75) * (1 + .03 * n(.006, 0, 1.6))[..., None]
    grey = w.of(s.rng.uniform(0, 1, len(w.box)) ** 1.6)  # some blocks came from the grey beds under the water line of the quarry
    col = mix(col, np.broadcast_to(c(.93, .97, 1.06), col.shape) * col, grey)
    col = tinted(w, col, .13, .06)
    col = mix(col, col * c(.55, .535, .52), w.own(step(.4, 2.0, n(.5, .012, 1.15))) * .7)  # soot and algae, where the rain lies on the rough
    return w.pointed(h, col, d, .006, c(.44, .40, .325), .0015, .05), w


@kind("indiana-limestone", "smooth sawn Indiana limestone, large blocks and joints like a drawn line", ["indiana limestone", "bedford limestone", "smooth limestone", "sawn limestone", "limestone panels", "art deco limestone", "modern limestone", "university", "courthouse"], (.520, .470, .378), .88)
def sawn(s: Slab, size: str):
    n, usual = s.noise, c(.520, .470, .378)
    if size == "block":
        on, tone = shells(s, .0065, .0016, .65)  # all of it is shells, few of them as large as a grain of rice
        hole = step(2.1, 2.6, n(.004, .0005, .8) + .5 * step(0, 1.4, n(.2, .02)))  # here and there a shell has fallen out
        saw = np.sin(2 * np.pi * (s.y * 210 + .4 * n(.2, .03))) * step(-.4, 1.2, n(.5, .06))
        h = .0008 * n(.3, .03, .8) + .00020 * n(.0016, 0, 1.6) + .0004 * on - .0007 * hole + .00006 * saw
        col = usual * (1 + .035 * n(.0018, 0, 1.6) + .035 * n(.10, .01, 1.1))[..., None]
        col = mix(col, np.where((tone > .6)[..., None], usual * .80, usual * 1.16), on * .55)
        return h, mix(col, col * c(.55, .52, .46), hole * .8)
    w = Wall(s, [.62, .60, .64, .60, .62, .60, .32], 1.22, .0055, .0010, .20, .0004, .002)
    d = w.chipped(-.25, .009, .003)
    h = w.lean(.0008) + w.of(s.rng.normal(0, .0008, len(w.box))) + .0006 * w.own(n(.4, .05, .9)) + .0002 * n(.02, 0, 1.4) + arris(d, .003)
    beds = w.own(n(.10, .012, 1.0, 7), True)
    col = usual * (1 + .022 * n(.006, 0, 1.6) + .030 * beds + .035 * w.own(n(.35, .02, 1.1)))[..., None]
    col = mix(col, col * c(.93, .97, 1.05), w.of(s.rng.uniform(0, 1, len(w.box)) ** 1.8))
    col = tinted(w, col, .085, .05)
    col = mix(col, col * c(.70, .69, .68), w.own(step(.8, 2.4, n(.9, .06, 1.0))) * .35)
    return w.pointed(h, col, d, .004, c(.47, .44, .37), .001, .03), w


# ------------------------------------------------------------------------------------------------------- plaster and stucco

@kind("roman-stucco", "pale old stucco in ochre limewash", ["stucco", "roman stucco", "intonaco", "limewash", "ochre plaster", "rome house", "rendered wall", "liguria"], (.60, .475, .335), .93)
def stucco(s: Slab, size: str):
    n, usual = s.noise, c(.60, .475, .335)
    g = quarry("grey_plaster_02")
    if size == "block":
        a, off = s.scabs(.35, .004, .12, .0014, .0006, 1.1)
        h = g.cut(g.h, s.x, s.y) * .8 + a + .00014 * n(.0024, 0, 1.7) + .0010 * n(.3, .04, .8)
        col = usual * g.cut(g.col, s.x, s.y) ** .45 * (1 + .05 * n(.3, .01, 1.1) + .025 * n(.003, 0, 1.6))[..., None]
        who, near, _ = s.cuts(.42, [80, 10, 45, -40], .5, .05, .004)
        k = (1 - step(0, .0011, near)) * step(-.1, .9, n(.3, .02))
        return h - .0018 * k, mix(mix(col, usual * c(1.12, 1.16, 1.22), off * .6), usual * .45, k * .7)
    p = quarry("plastered_wall_03")
    skin = p.cut(p.col, s.x * p.s.size / s.size, s.y * p.s.size / s.size).mean(-1, keepdims=True)
    a, off = s.scabs(1.6, .010, .10, .0022, .0010, 1.05, field=n(1.6, .010, 1.05) + .4 * n(.4, .02, 1.1))
    b, off2 = s.scabs(.5, .008, .07, .0015, .0010, 1.1)
    h = .0032 * n(1.1, .10, .8, 1.6) + a + b + g.cut(g.h - g.s.blur(g.h, .06), s.x, s.y) * .8 + .0003 * n(.012, 0, 1.4)
    wash = n(1.3, .02, 1.05, 1.3)
    col = usual * skin ** .8 * g.cut(g.col, s.x, s.y).mean(-1, keepdims=True) ** .15 * (1 + .07 * wash + .03 * n(.3, .01, 1.2))[..., None]
    col = mix(col, usual * c(1.02, .90, .72), step(.2, 1.7, n(1.1, .02, 1.1)) * .45)        # more coats of wash here than there
    col = mix(col, usual * c(1.10, 1.17, 1.28), step(.5, 1.8, n(.9, .012, 1.15)) * .55)   # rubbed through to the lime
    col = mix(col, usual * c(.70, .75, .83), off * .75)
    col = mix(col, usual * c(1.08, 1.13, 1.2), off2 * .5)
    who, near, _ = s.cuts(1.5, [84, 8, 50, -45], .5, .16, .012)
    k = (1 - step(0, .0028, near)) * step(-.1, .9, n(.8, .04))
    return h - .003 * k, mix(col, usual * .5, k * .6)


@kind("old-plaster", "grey lime plaster, patched and fallen", ["plaster", "render", "roughcast", "old plaster", "facade"], (.40, .365, .30), .95, metres=1.85)
def plaster(s: Slab, size: str):
    q = quarry("grey_plaster_02" if size == "block" else "damaged_plaster")
    col = c(.40, .365, .30) * q.cut(q.col, s.x, s.y) ** .8
    return q.cut(q.h, s.x, s.y) + .00012 * s.noise(.0025, 0, 1.7), col


# --------------------------------------------------------------------------------------------------- whole walls from scans

def whole(s: Slab, name, usual, vivid=1.0, strong=1.0, deep=1.0):
    """A scan of a wall as it stands. `vivid` is how much of its colour is left, `strong` how much of its light and dark."""
    q = quarry(name)
    grey = q.col @ c(.21, .72, .07)
    k = np.log(np.maximum(q.col, .02)) - np.log(np.maximum(grey, .02))[..., None]
    col = np.exp(k * vivid + strong * np.log(np.maximum(grey, .02))[..., None])
    # holes where a brick is gone would show how the square repeats
    low, dark = _cut(q.h, .012), _cut(grey, .01)
    col *= (np.maximum(grey, dark) / np.maximum(grey, .02))[..., None] ** strong
    return np.maximum(q.h, low + .15 * (q.h - low)) * deep, usual * col / col.mean((0, 1))


def calm(col, wide: int):
    """The one white stone or red one that would show how the square repeats, brought among its neighbours. `wide`: how many pixels are a small stone."""
    from scipy.ndimage import gaussian_filter
    k = np.log(np.maximum(col, .004))
    of = np.stack([gaussian_filter(k[..., i], wide / 2, mode="wrap") for i in range(3)], -1)
    usual = np.median(of, (0, 1))
    light, tint = of @ c(.21, .72, .07) - usual @ c(.21, .72, .07), of - usual
    tint = tint - light[..., None]
    much = np.abs(tint).max(-1)
    high, odd = np.quantile(light, .85), np.quantile(much, .85)
    k = k - np.maximum(light - high, 0)[..., None] * .85 - tint * (.85 * np.maximum(1 - odd / np.maximum(much, 1e-6), 0))[..., None]
    return np.exp(k)


def evened(col, w: "Wall", keep: float):
    """Blocks of one quarry: how far each lies from the usual tone cut to `keep`, its own grain left as it is. A wall is long, the square is not, and what stands out in it comes round every few steps."""
    own = np.log(np.maximum(col, .004))
    of = np.stack([w.of(np.array([np.median(own[..., i][w.who == k]) if (w.who == k).any() else 0.0 for k in range(len(w.box))])) for i in range(3)], -1)
    return np.exp(own - (of - np.median(of, (0, 1))) * (1 - keep))


def clay(s: Slab, usual, dark, pale):
    """The face of a brick or a tile: sand and grog in burnt clay, creased when it was thrown, blistered by the fire."""
    n, r = s.noise, quarry("rock_01")
    p, hole = s.pits(.016, .0016, .5, .45, .3, 1.8, where=step(0, 1, n(.12, .01)))
    fold = n(.07, .003, 1.0, 5, 6)
    h = .0011 * n(.09, .006, 1.0) + .0006 * np.minimum(fold, .4) + p + 1.2 * r.cut(r.h - r.s.blur(r.h, .03), s.x * r.s.size, s.y * r.s.size) + .00016 * n(.0022, 0, 1.7)
    q = s.seeds(.0045)
    d, i = s.near(q, 1)
    k = s.rng.random(len(q))[i[..., 0]]
    bit = step(.0011, .0006, d[..., 0]) * (k > .72)
    col = usual * (1 + .08 * n(.05, .003, 1.2) + .05 * n(.003, 0, 1.6))[..., None]
    col = mix(col, np.array(dark, F), step(.4, 1.9, n(.16, .003, 1.2)) * .55)
    col = mix(col, np.array(pale, F), np.maximum(step(.6, 2.0, n(.10, .004, 1.2)) * .4, bit * (k > .86) * .6))
    col = mix(col, np.array(dark, F) * .6, bit * (k < .86) * .55)
    return h + .0002 * bit, mix(col, col * .6, hole * .7)


def split(s: Slab, name, usual, deep=1.0):
    """The face of a field stone: a metre of a true one, a scan of more laid finer."""
    q = quarry(name)
    k = q.s.size
    return q.cut(q.h, s.x * k, s.y * k) / k * deep + .00012 * s.noise(.002, 0, 1.7), usual * q.cut(q.col, s.x * k, s.y * k) ** .7 * (1 + .05 * s.noise(.004, 0, 1.5))[..., None]


@kind("dry-stone", "field stones laid dry", ["dry stone", "terrace", "manarola", "cinque terre", "muretto", "field wall", "retaining wall", "farm wall"], (.235, .200, .150), .95, metres=1.8)
def drystone(s: Slab, size: str):
    usual = c(.235, .200, .150)
    return split(s, "quarry_wall_02", usual) if size == "block" else whole(s, "rock_wall_08", usual, 1.0, .9, 1.6)


@kind("rubble", "flat rubble and slate in lime", ["rubble", "schist wall", "castle wall", "medieval wall", "stone cottage", "fieldstone", "kentish rag", "ragstone"], (.265, .225, .160), .95, metres=2.5)
def rubble(s: Slab, size: str):
    usual = c(.265, .225, .160)
    if size == "block":
        return split(s, "quarry_wall_02", usual)
    h, col = whole(s, "castle_wall_slates", usual, .85)
    return h, calm(col, round(col.shape[0] * .025))


@kind("red-brick", "old soft red brick in lime", ["red brick", "brick", "tenement", "georgian brick", "handmade brick", "manhattan", "warehouse"], (.335, .160, .105), .93, metres=3.0)
def redbrick(s: Slab, size: str):
    return clay(s, c(.335, .160, .105), (.14, .07, .055), (.46, .27, .19)) if size == "block" else whole(s, "brick_wall_006", c(.335, .160, .105), .85)


@kind("london-stock", "London stock brick", ["london stock", "stock brick", "yellow brick", "gault brick", "butler's wharf", "shad thames", "london terrace"], (.315, .245, .150), .94, metres=2.0)
def stock(s: Slab, size: str):
    return clay(s, c(.33, .25, .145), (.09, .075, .06), (.50, .42, .28)) if size == "block" else whole(s, "yellow_brick", c(.315, .245, .150), .85)


# ----------------------------------------------------------------------------------------------------------------- roofs

@kind("clay-tiles", "old barrel tiles of clay", ["barrel tile", "coppi", "roman tile", "clay roof", "terracotta roof", "mission tile", "monk and nun"], (.315, .150, .080), .92, metres=2.5)
def tiles(s: Slab, size: str):
    return clay(s, c(.34, .165, .09), (.13, .085, .06), (.46, .30, .19)) if size == "block" else whole(s, "clay_roof_tiles_02", c(.315, .150, .080), .55, .8)


@kind("slate-roof", "slates hung in rows", ["slate roof", "welsh slate", "slates", "mansard", "tower bridge roof"], (.150, .152, .155), .62, metres=1.5)
def slates(s: Slab, size: str):
    n, usual = s.noise, c(.150, .152, .155)
    if size == "courses":
        return whole(s, "grey_roof_tiles_02", usual, .7, 1.1)
    r = quarry("rock_surface")
    h, col = np.zeros((s.n, s.n), F), np.ones((s.n, s.n, 3), F) * usual
    for big, share, deep in ((.5, .30, .0009), (.22, .22, .0006), (.09, .15, .0004)):
        a, off = s.scabs(big, .003, share, deep, .0005, .95, 1.6, 70)
        h, col = h + a, mix(col, col * 1.10, off)
    grain = n(.012, .0015, 1.3, 6, 80)
    h += .00012 * grain + .25 * r.cut(r.h - r.s.blur(r.h, .05), s.x * r.s.size, s.y * r.s.size) + .0008 * n(.4, .05, .8)
    col *= (1 + .05 * grain + .04 * n(.0025, 0, 1.6) + .06 * n(.3, .01, 1.1))[..., None]
    return h, mix(col, usual * c(1.25, 1.08, .86), step(.6, 1.9, n(.3, .006, 1.1)) * .45)


def grow(name: str, size: str):
    """One size of one surface: its slab, height, colour, and for courses where the level joints lie, metres up."""
    s = Slab(N, 1.0 if size == "block" else KINDS[name]["metres"], sum(map(ord, name)) * 7 + (size == "block"))
    got = KINDS[name]["make"](s, size)
    (h, col), w = got if isinstance(got[0], tuple) else (got, None)
    return s, h.astype(F), np.clip(col, .004, .95).astype(F), w


SIZES = dict(courses=.3, block=.6)  # how much of what is as broad as the tile is taken out: a wall keeps its light and dark stones


def bake(name: str):
    """Writes a kind's four pictures and gives its entry for masonry.json."""
    from PIL import Image
    k, sizes = KINDS[name], []
    for size, even in SIZES.items():
        USED.clear()
        s, h, col, w = grow(name, size)
        colour, relief, depth, level = pack(s, h, col, k["colour"], even=even)
        files = dict(colour=f"{name}-{size}.webp", relief=f"{name}-{size}-relief.webp")
        for fine in (84, 76, 68, 60):  # granite is all grain, and a surface should stay under a megabyte and a half
            Image.fromarray(colour).save(OUT / files["colour"], quality=fine, method=6)
            Image.fromarray(relief).save(OUT / files["relief"], quality=fine, method=6)
            if sum((OUT / f).stat().st_size for f in files.values()) < 770e3:
                break
        beds = dict(beds=[round(float(q), 3) for q in w.beds]) if w else {}  # metres up at which a course begins
        sizes.append(dict(metres=s.size, **(dict(of="Poly Haven, " + ", ".join(sorted(USED))) if USED else {}), depth=depth, level=level, **beds, files=files, bytes=sum((OUT / f).stat().st_size for f in files.values())))
        print(name, size, f"{sizes[-1]['bytes'] // 1024} KB, {depth} m deep", flush=True)
    return dict(id=name, name=k["title"], **{"for": k["of"]}, colour=list(k["colour"]), rough=k["rough"], turns=False, sizes=sizes)


def look(name: str, size: str, to: Path):
    """The pictures as they are stored, lit as the page would: what one has to judge."""
    from PIL import Image
    s, h, col, _ = grow(name, size)
    colour, relief, depth, level = pack(s, h, col, KINDS[name]["colour"], even=SIZES[size])
    s = Slab(1024, s.size, 1)
    a = lit(s, (relief[2048:].astype(F) / 255 - level) * depth, (colour.astype(F) / 255 * 2) ** 2 * c(*KINDS[name]["colour"]), exposure=.62)
    Image.fromarray(a).save(to / f"{name}-{size}.jpg", quality=92)
    grey = a @ c(.299, .587, .114)
    print(name, size, f"brightness {grey.mean():.0f}, spread {grey.std():.0f} of 255, {depth} m deep", flush=True)


if __name__ == "__main__":
    args = sys.argv[1:]
    if "--look" in args:
        i = args.index("--look")
        to = Path(args[i + 1])
        del args[i:i + 2]
        for name in args or KINDS:
            for size in SIZES:
                look(name, size, to)
    else:
        from concurrent.futures import ProcessPoolExecutor
        OUT.mkdir(parents=True, exist_ok=True)
        with ProcessPoolExecutor(2) as pool:
            new = {e["id"]: e for e in pool.map(bake, args or list(KINDS))}
        file = OUT / "masonry.json"
        old = {e["id"]: e for e in json.loads(file.read_text())["kinds"]} if file.exists() else {}
        old.update(new)
        file.write_text(json.dumps(dict(steep=STEEP, licence="CC0 1.0", kinds=[old[k] for k in KINDS if k in old]), indent=1) + "\n")
