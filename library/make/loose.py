"""Loose ground: scree, gravel, river stones, shingle, sand, cracked earth, black lava sand. Three sizes each, as in stone.py.

    python library/make/loose.py scree sand          bake these
    python library/make/loose.py                     bake all of them
    python library/make/loose.py scree --look DIR    only pictures to judge them by

Stones are never drawn: every one is out of a scan of real ground (Poly Haven, CC0), at the size it has. A square larger than its scan, or finer, is
laid anew out of round pieces of it (`lay`), each turned its own way, the higher stone lying on top; larger stones come out of another scan, let into
the ground (`strew`). Only what wind and water comb into sand is reckoned here (`ripples`)."""

from __future__ import annotations

import math
import sys
from dataclasses import dataclass, replace
from pathlib import Path

import cv2
import numpy as np
from scipy import ndimage
from scipy.sparse import coo_matrix
from scipy.sparse.csgraph import connected_components

sys.path.insert(0, str(Path(__file__).parent))
from stone import STEEP, pack  # noqa: E402
from stone_kit import F, Slab, lit, mix, step  # noqa: E402
from stone_scan import HELD, fetch, scan  # noqa: E402

N = 2048
cv2.setNumThreads(2)
c = lambda *q: np.array(q, F)


@dataclass
class Ground:
    """A square that joins itself: height in metres, linear colour, slope along and up it."""
    size: float
    h: np.ndarray
    col: np.ndarray
    gx: np.ndarray
    gy: np.ndarray

    @property
    def n(self):
        return len(self.h)


def real(name: str, px: float, scale=1.0, like=None, grey=0.0, even=.6, level=.18, contrast=1.0, holes=0.0, stain=0.0) -> Ground:
    """A scan `scale` times as large as it is, fine enough for a pixel of `px` metres. `like` is the mean colour it is given, `grey` how much of
    its own colours goes, `level` over which share of itself its ground is levelled, so that pieces of it lie together.
    Stains broader than `stain` metres are taken out. What is darker than the share `holes` of the mean is a gap that the scan never saw into: it is sunk, so that other stones cover it."""
    metres = metres_of(name) * scale
    n = next((q for q in (1024, 2048) if metres / q <= px * 1.3), 4096)
    s, h, col, (gx, gy), _ = scan(name, n, "4k" if n > 1024 else "2k", even=even, grey=grey)
    # scan() takes the depth from the finest slopes, where the height picture of loose stones no longer follows them: here from the stones' own
    k = n // 1024 * 4
    x, y = (np.concatenate([ndimage.gaussian_filter(q, k, mode="wrap", truncate=2)[::k, ::k].ravel() for q in t]) for t in (s.slope(h), (gx, gy)))
    h = h * float((x * y).sum() / (x * x).sum())
    if holes:
        dim = ndimage.gaussian_filter(col[..., 1], k, mode="wrap", truncate=2) / mean(col)[1]
        h = h - .6 * float(np.ptp(h)) * step(holes * 1.15, holes * .85, dim)
    broad = zoomed(Slab(512, s.size, 1).blur(shrunk(h, 512), s.size * level), n, 1 if level > .1 else 3)
    bx, by = s.slope(broad)
    if stain:
        dim = zoomed(Slab(512, s.size, 1).blur(shrunk(col @ c(.21, .72, .07), 512), stain), n)
        col = col * (dim.mean() / dim)[..., None]
    if contrast != 1:
        col = mean(col) * (col / mean(col)) ** contrast
    if like is not None:
        col = col * c(*like) / mean(col)
    return Ground(metres, (h - broad) * scale, col, gx - bx, gy - by)


def mean(col) -> np.ndarray:
    return col.mean((0, 1), dtype=float).astype(F)  # so many small numbers of 32 bits do not add up right


def metres_of(name: str) -> float:
    import json
    fetch(name)
    return json.loads((HELD / f"{name}.info.json").read_text())["dimensions"][0] / 1000


def shrunk(a, n: int):
    return cv2.resize(a, (n, n), interpolation=cv2.INTER_AREA) if n != len(a) else a


def zoomed(a, n: int, order=1):
    k = n // len(a)  # a smooth curve goes wrong at the edge of what it is given, whatever that is told to join: so it is given more
    return ndimage.zoom(np.pad(a, 12, "wrap"), k, order=order, mode="nearest", grid_mode=True)[12 * k:-12 * k, 12 * k:-12 * k].astype(F)


def stones(g: Ground, fine=.0035, lift=.1) -> np.ndarray:
    """Which stone each point belongs to, a number for each: every top that stands out by `lift` of the relief is one, and it ends where the tilt
    changes. 1024 points a side; `fine` is the least that counts, as a share of it."""
    n, pad = 1024, 96
    h, gx, gy = (np.pad(shrunk(q, n), pad, "wrap") for q in (g.h, g.gx, g.gy))
    s = cv2.GaussianBlur(h, (0, 0), fine * n)
    deep = lift * float(np.ptp(np.quantile(s, (.05, .95))))
    low = s - deep
    for _ in range(50):
        low = np.minimum(cv2.dilate(low, np.ones((3, 3), np.uint8)), s)
    top, _ = ndimage.label(s - low > .6 * deep)
    look = np.dstack([np.clip(gx, -2, 2) / 4 + .5, np.clip(gy, -2, 2) / 4 + .5, (h - h.min()) / np.ptp(h)])
    look = (np.clip(cv2.GaussianBlur(look, (0, 0), 1), 0, 1) * 255).astype(np.uint8)
    who = cv2.watershed(look, top.astype(np.int32))
    who = np.where(who < 0, cv2.dilate(who.astype(np.float32), np.ones((3, 3), np.uint8)), who).astype(np.int32)  # the line between two goes to one
    # a stone that lies over the square's own edge was met twice, once on either side: it gets one number
    pairs = []
    for w in (who, who.T):
        a, b = w[pad:-pad][[0, -1]], w[[pad - 1, -pad]]  # inside, and one step out
        far = w[pad:-pad][[-1, 0]]  # where that step lands on the other side
        k = (a == b)[:, pad:-pad]
        pairs.append(np.stack([a[:, pad:-pad][k], far[:, pad:-pad][k]]))
    i, j = np.concatenate(pairs, 1)
    both, much = np.unique(i.astype(np.int64) * (who.max() + 1) + j, return_counts=True)
    i, j = np.divmod(both[much > 3], who.max() + 1)
    one = connected_components(coo_matrix((np.ones(len(i)), (i, j)), shape=(who.max() + 1,) * 2), directed=False)[1]
    return (one[np.maximum(who, 0)] + 1)[pad:-pad, pad:-pad].astype(np.int32)


def turned(gx, gy, co, si, f):
    """Slopes of a picture read at f (co x + si y), co y - si x: x runs to the right, y down, and slopes are told up the picture."""
    return gx * f * co + gy * si, gy * co - gx * f * si


def lay(of: Ground | list, size: float, seed: int, piece=.3, n=N, turn=True, whole=True, pick=3, vary=.12) -> Ground:
    """`size` metres of ground out of round pieces of one or more others, `piece` of one in radius, each from another place, turned another way and larger
    or smaller by `vary`. The further out in its piece a stone lies the deeper it sinks, and what stands higher lies on top: so the seam runs round the
    stones and never through them."""
    rng, px, src = np.random.default_rng(seed), size / n, []
    for g in of if isinstance(of, list) else [of]:
        m = min(g.n, max(64, round(g.size / px)))
        A, C = shrunk(np.dstack([g.h, g.gx, g.gy]), m), shrunk(g.col, m)
        # a scan has places that its maker smeared to make it tile: of a few places the sharpest is taken
        keen = np.abs(C[..., 1] - cv2.GaussianBlur(C[..., 1], (0, 0), 1.5))
        keen = cv2.blur(np.pad(shrunk(keen, 256), 128, "wrap"), (max(3, round(min(piece, size * .48 / g.size) * 360)),) * 2)[128:-128, 128:-128]
        src.append((A, C, stones(g) if whole else None, keen, g.size, float(np.ptp(np.quantile(A[..., 0], (.01, .99))))))
    R, tall = min(piece * min(q[4] for q in src), size * .46), max(q[5] for q in src)
    k, r = math.ceil(size / (R * .9)), math.ceil(R / px)
    spots = (np.stack(np.meshgrid(np.arange(k), np.arange(k)), -1).reshape(-1, 2) + .5 + rng.uniform(-.25, .25, (k * k, 2))) / k * n
    dx, dy = np.meshgrid(np.arange(-r, r, dtype=F), np.arange(-r, r, dtype=F))
    out = np.hypot(dx, dy) / r
    done, top, sunk = np.zeros((n, n, 6), F), np.full((n, n), -9e9, F), np.zeros((n, n), F)
    for z, (x, y) in enumerate(rng.permutation(spots)):
        A0, C0, who, keen, metres, _ = src[z % len(src)]
        m, grow = len(A0), math.exp(rng.uniform(-vary, vary))
        q = px / (metres / m) / grow
        a, f = (rng.uniform(0, 2 * math.pi), rng.choice([-1, 1])) if turn else (rng.normal(0, .05), 1)
        u, v = max(rng.uniform(0, m, (pick, 2)), key=lambda t: keen[int(t[1] * 256 / m) % 256, int(t[0] * 256 / m) % 256])
        co, si = math.cos(a), math.sin(a)
        sx, sy = ((u + q * f * (co * dx + si * dy)) % m).astype(F), ((v + q * (co * dy - si * dx)) % m).astype(F)
        A, C = (cv2.remap(t, sx, sy, cv2.INTER_LINEAR, borderMode=cv2.BORDER_WRAP) for t in (A0, C0))
        d = out
        if whole:
            own = w = who[(sy * 1024 / m).astype(int) % 1024, (sx * 1024 / m).astype(int) % 1024]
            much = np.bincount(w.ravel())
            d = (np.bincount(w.ravel(), out.ravel()) / np.maximum(much, 1))[w].astype(F)
            d = np.where(much[w] * px * px > (.5 * R) ** 2, out, np.maximum(d, np.where(ndimage.maximum(out, w, np.arange(len(much)))[w] > .98, .97, 0)))
            d = cv2.GaussianBlur(d, (0, 0), max(1, metres / 1024 / px * .9))
        fall = tall * 1.6 * step(.4, 1, d)
        i, j = np.ix_((np.arange(-r, r) + int(y)) % n, (np.arange(-r, r) + int(x)) % n)
        p = A[..., 0] * grow - fall
        over = p - top[i, j]
        w = np.where(out < 1, step(-.01 * tall, .01 * tall, over), 0)
        if whole:
            # a stone lies on the others as a whole or not at all, else two would run through one another; what it lies on bears it up
            soft = cv2.GaussianBlur(np.clip(over, -tall, tall), (0, 0), max(1, .004 * metres / px))  # so the halves of a cracked one go together
            on = np.bincount(own.ravel(), soft.ravel()) / np.maximum(much, 1)
            stone = (much * px * px < (.5 * R) ** 2) & (np.bincount(own.ravel(), (out >= 1).ravel()) == 0)
            lies = np.where(stone[own], (on > 0)[own], (over > 0) & (out < 1)) | ((top[i, j] < -1e8) & (out < 1))
            lies = cv2.morphologyEx(lies.astype(np.uint8), cv2.MORPH_CLOSE, np.ones((3, 3), np.uint8)).astype(F)
            w = step(.35, .65, cv2.GaussianBlur(lies, (0, 0), max(.8, metres / 1024 / px * 1.2)))
            up = np.where(stone[own] & (on > 0)[own], np.clip(-over, 0, .15 * tall), 0).astype(F)
            p = p + cv2.GaussianBlur(up, (0, 0), max(1, .012 * metres / px))
        done[i, j] = mix(done[i, j], np.dstack([p, *turned(A[..., 1], A[..., 2], co, si, f), C]), w[..., None])
        sunk[i, j] = mix(sunk[i, j], fall, w)
        top[i, j] = np.where(w > .5, p, top[i, j])
    h = done[..., 0] + zoomed(Slab(256, size, 1).blur(shrunk(sunk, 256), R / 4), n, 3)
    return Ground(size, h, done[..., 3:], done[..., 1], done[..., 2])


def strew(g: Ground, of: Ground, sizes: tuple, each: float, seed: int, sink=(.2, .5), tint=None, where=None, plain=False, full=.86) -> Ground:
    """Single stones of `of`, from `sizes[0]` to `sizes[1]` metres across (few large, many small), about one to every `each` metres square, let into the
    ground by `sink` of their height. `tint` gives each its colour, `where` is a field over the ground: they lie where it is high. `plain` leaves out what has
    another colour than most, a leaf or a brick, and `full` what does not fill that much of its own outline drawn tight: two stones, or a heap of small ones."""
    rng, n, px = np.random.default_rng(seed), g.n, g.size / g.n
    who = stones(of)
    m, cell = len(who), of.size / len(who)
    boxes, area = ndimage.find_objects(who), np.bincount(who.ravel())
    good, level, hue = [], shrunk(of.h, m), shrunk(of.col[..., 0] / of.col[..., 2], m)
    level, usual = ndimage.median(level, who, np.arange(len(area))) - np.median(level), ndimage.median(hue, who, np.arange(len(area))) / np.median(hue)
    for k, b in enumerate(boxes, 1):
        if b is None or area[k] < 300 or area[k] > .02 * m * m or any(q.start < 2 or q.stop > m - 2 for q in b):
            continue
        edge = cv2.findContours((who[b] == k).astype(np.uint8), cv2.RETR_EXTERNAL, cv2.CHAIN_APPROX_NONE)[0]
        tight = cv2.contourArea(cv2.convexHull(max(edge, key=cv2.contourArea)))
        if area[k] > full * tight and level[k] > 0 and (not plain or abs(math.log(usual[k])) < .16):
            good.append(k)
    few, native = rng.permutation(good), np.sqrt(area * 4 / math.pi) * cell
    put = [q.copy() for q in (g.h, g.gx, g.gy, g.col)]
    base = cv2.GaussianBlur(np.pad(g.h, 64, "wrap"), (0, 0), max(2, sizes[0] / px / 2))[64:-64, 64:-64]
    count = max(1, round((g.size / each) ** 2))
    wide = np.sort((sizes[1] ** -1.5 + (sizes[0] ** -1.5 - sizes[1] ** -1.5) * rng.random(count)) ** (-1 / 1.5))[::-1]  # the largest first
    fine = of.n / m
    for z, w in enumerate(wide):
        like = few[native[few] * 2 > w]  # one that need not be drawn much larger than it is
        k = like[z % len(like)] if len(like) else max(few, key=lambda k: native[k])
        b, a = boxes[k - 1], rng.uniform(0, 2 * math.pi)
        f, co, si = rng.choice([-1, 1]), math.cos(a), math.sin(a)
        scale = w / native[k]
        for _ in range(20):
            x, y = rng.integers(0, n, 2)
            if where is None or where[y, x] > rng.random():
                break
        r = math.ceil(math.hypot(*(q.stop - q.start for q in b)) / 2 * cell * scale / px) + 2
        if 2 * r >= n:
            continue
        cy, cx = ((q.start + q.stop) / 2 * fine for q in b)
        dx, dy = np.meshgrid(np.arange(-r, r, dtype=F), np.arange(-r, r, dtype=F))
        q = px / (of.size / of.n) / scale
        sx, sy = (cx + q * f * (co * dx + si * dy)).astype(F), (cy + q * (co * dy - si * dx)).astype(F)
        cut = tuple(slice(max(0, int(t - r * q - 8)), int(t + r * q + 8)) for t in (cy, cx))
        sx, sy = sx - cut[1].start, sy - cut[0].start
        H, GX, GY, C = (cv2.remap(cv2.GaussianBlur(t[cut], (0, 0), q * .4) if q > 1.3 else t[cut], sx, sy, cv2.INTER_LINEAR, borderMode=cv2.BORDER_REPLICATE) for t in (of.h, of.gx, of.gy, of.col))
        mask = (who[tuple(slice(int(q.start / fine), int(q.stop / fine) + 2) for q in cut)] == k).astype(F)
        mask = cv2.remap(mask, sx / fine, sy / fine, cv2.INTER_LINEAR, borderValue=0)
        on = mask > .5
        if on.sum() < 12:
            continue
        lo, hi = np.quantile(H[on], (.04, .98))
        i, j = np.ix_((np.arange(-r, r) + y) % n, (np.arange(-r, r) + x) % n)
        s = (H - lo) * scale + float(np.median(base[i, j][on])) - rng.uniform(*sink) * (hi - lo) * scale
        soft = max((hi - lo) * scale * .02, 1e-5)
        t = step(-soft, soft, s - put[0][i, j]) * step(.35, .65, mask)
        if tint is not None:
            C = C / C[on].mean(0) * tint(rng)
        gx, gy = turned(GX, GY, co, si, f)
        put[0][i, j], put[1][i, j], put[2][i, j] = (mix(o[i, j], v, t) for o, v in zip(put, (s, gx, gy)))
        put[3][i, j] = mix(put[3][i, j], C, t)
    return Ground(g.size, put[0], put[3], put[1], put[2])


def mixed(a: Ground, b: Ground, field) -> Ground:
    """Two grounds in one square: `b` where `field` is over a half, else `a`, whose stones stay whole or go."""
    who = stones(a)
    tall = float(np.ptp(np.quantile(a.h, (.02, .98))))
    over = shrunk((b.h - a.h) / tall * .5 + (field - .5) * 3, 1024)
    much = np.bincount(who.ravel())
    each = (np.bincount(who.ravel(), over.ravel()) / np.maximum(much, 1))[who].astype(F)
    many = much[who] > 40000  # no stone but the ground between them
    w = step(-.1, .1, zoomed(ndimage.gaussian_filter(np.where(many, over, each), .8, mode="wrap"), a.n))
    return Ground(a.size, mix(a.h, b.h, w), mix(a.col, b.col, w), mix(a.gx, b.gx, w), mix(a.gy, b.gy, w))


def drifted(g: Ground, grit: Ground, deep, reach: float) -> Ground:
    """Sand blown over a ground, up to `deep` metres over its middle height within `reach` metres (a field, under 0 where little has come): what stands
    higher looks out of it."""
    h = Slab(g.n, g.size, 1).blur(g.h, reach) + deep
    w = step(-.0006, .0006, h + grit.h - g.h)
    gx, gy = Slab(g.n, g.size, 1).slope(h)
    return Ground(g.size, mix(g.h, h + grit.h, w), mix(g.col, grit.col, w), mix(g.gx, grit.gx + gx, w), mix(g.gy, grit.gy + gy, w))


def ripples(size: float, wave: float, seed: int, straight: float, n=1024, steps=260) -> np.ndarray:
    """The pattern that wind or tide combs into sand, crests along the picture and `wave` metres apart, from -1 to 1: lines that push one another to that
    distance out of nothing but chance, and so wander, fork and end as real ones do (the equation of Swift and Hohenberg)."""
    from scipy import fft
    s, k0 = Slab(n, size, seed), 1 / wave
    k = (s.fx**2 + s.fy**2) / k0**2
    pull = .32 - (1 - k) ** 2 - straight * (s.fx / k0) ** 2
    u, dt = s.noise(wave * 2, wave / 3) * .1, .5
    for _ in range(steps):
        u = fft.irfft2((fft.rfft2(u - dt * (u**3 - .25 * u * u), workers=2)) / (1 - dt * np.maximum(pull, -60)), (n, n), workers=2).astype(F)
    return u / np.quantile(np.abs(u), .98)


def combed(size: float, wave: float, high: float, seed: int, lean: float, straight: float, bare: float, sharp=1.0, least=.15) -> tuple[np.ndarray, np.ndarray]:
    """Metres of ripples `high` from trough to crest that `lean` away from the wind, fading out over a share `bare` of the ground; and where on a ripple
    a point lies, -1 in the trough to 1 on the crest."""
    s = Slab(1024, size, seed + 7)
    u = ripples(size, wave, seed, straight)
    # the crest runs ahead of its foot: read from the further upwind the higher it is
    row = (np.arange(1024)[:, None] + lean * wave * np.clip(u, -1, 1) / s.px)
    v = ndimage.map_coordinates(u, [row, np.broadcast_to(np.arange(1024)[None], u.shape)], order=1, mode="grid-wrap")
    v = np.sign(v) * np.abs(v) ** sharp
    much = step(-1.2 + 1.6 * bare, .4 + 1.6 * bare, s.noise(size * .5, wave, .8)) * (1 - least) + least
    return zoomed(v * much * high / 2, N, 3), zoomed(v * much, N)


def with_shape(g: Ground, h, shade=0.0) -> Ground:
    """The same grains lying on a ground of another shape, `shade` times as dark or pale."""
    gx, gy = Slab(g.n, g.size, 1).slope(h)
    return Ground(g.size, g.h + h, g.col * (1 + np.asarray(shade, F))[..., None], g.gx + gx, g.gy + gy)


def any_of(usual, much=.25):
    """Every stone a little darker or paler than the last: the colour it is given, for `strew`."""
    return lambda rng: c(*usual) * rng.uniform(1 - much, 1 + much) * (1 + rng.normal(0, .012, 3).astype(F))


# ------------------------------------------------------------------------------------------------------ what there is of it
# Each makes one of its sizes, 0 the coarsest. `follows` says whose colour its stones have: "rock", that of the rock near by, or "own".

KINDS: dict = {}


def kind(name, title, of, colour, metres, scans, rough=.95, follows="own", turns=True):
    """`of` lists what a map calls it, `metres` its sizes, `scans` those that each size is made of."""
    def keep(f):
        KINDS[name] = dict(title=title, of=of, colour=colour, metres=metres, scans=scans, rough=rough, follows=follows, turns=turns, make=f)
        return f
    return keep


@kind("scree", "scree, broken blocks of all sizes", ["scree", "talus", "blockfield", "boulder", "rubble", "moraine"], (.285, .265, .235), (6.0, 2.0, .7),
      (("rocks_ground_01", "gray_rocks"),) * 2 + (("rocks_ground_01",),), follows="rock")
def scree(size, metres, usual):
    soil, block = dict(grey=.5, like=usual), dict(grey=.7, like=usual)
    if size == 0:  # a slope of it holds blocks at every size, and those of a hand's breadth look like those of a yard
        g = lay([real("rocks_ground_01", .003, 2.2, **soil), real("gray_rocks", .003, 2.6, **block)], metres, 1)
        g = strew(g, real("rocks_ground_01", .0005, **soil), (.25, .7), .8, 2, tint=any_of(usual), full=.9)
        return strew(g, real("gray_rocks", .0005, **block), (.2, .8), .7, 3, tint=any_of(usual), plain=True, full=.9)
    if size == 1:
        g = lay(real("rocks_ground_01", .001, **soil), metres, 1)
        return strew(g, real("gray_rocks", .0005, **block), (.06, .25), .16, 3, tint=any_of(usual), plain=True, sink=(.3, .6))
    return lay(real("rocks_ground_01", .0005, **soil), metres, 4, pick=8)


@kind("gravel", "gravel in soil, as on a mountain road", ["gravel", "track", "unpaved", "compacted", "fine_gravel", "till", "alluvi"], (.29, .225, .16), (5.0, 2.0, .7),
      (("rocky_trail", "gray_rocks"), ("rocky_trail",), ("rocky_trail",)), follows="rock")
def gravel(size, metres, usual):
    way = dict(grey=.25, like=usual)
    if size == 0:
        g = lay([real("rocky_trail", .0025, **way), real("rocky_trail", .0025, .62, **way)], metres, 1, vary=.2)
        return strew(g, real("gray_rocks", .0005, grey=.7), (.05, .2), .45, 2, tint=any_of((.27, .235, .19)), plain=True, sink=(.35, .7))
    return real("rocky_trail", .001, **way) if size == 1 else lay(real("rocky_trail", .0005, **way), metres, 1, pick=6)


@kind("river-stones", "river stones, rounded, of many rocks", ["river stones", "cobble", "gravel bar", "wadi", "riverbed", "shoal"], (.255, .215, .17), (5.0, 2.16, .7),
      (("ganges_river_pebbles", "dry_river_pebbles"), ("ganges_river_pebbles",), ("ganges_river_pebbles",)))
def river(size, metres, usual):
    if size == 0:
        g = lay([real("ganges_river_pebbles", .0025), real("dry_river_pebbles", .0025, grey=.55, like=(.22, .19, .15), holes=.42)], metres, 1, pick=5)
        return strew(g, real("ganges_river_pebbles", .0005), (.14, .45), .5, 3)
    return real("ganges_river_pebbles", .001) if size == 1 else lay(real("ganges_river_pebbles", .0005), metres, 1, pick=6)


@kind("pebble-beach", "shingle, rounded by the sea", ["shingle", "pebble", "stony beach", "storm beach"], (.33, .29, .23), (4.0, 1.6, .5),
      (("ganges_river_pebbles", "low_tide_rocks"),) * 3)
def shingle(size, metres, usual):
    k, px = dict(grey=.3, like=usual, contrast=.8), metres / N
    a = lay(real("ganges_river_pebbles", px, .42, **k), metres, 1 + size, pick=6)
    b = lay(real("low_tide_rocks", px, **k), metres, 11 + size)
    return mixed(a, b, (.42, .36, .30)[size] + .22 * Slab(N, metres, size).noise(metres * .3, metres * .02))  # the waves sort them by size


@kind("sand", "dry sand, rippled by the wind", ["sand", "beach", "dune", "eolian sand"], (.40, .315, .205), (5.0, 1.7, .5), (("sand_02",), ("sand_02",), ("sand_02", "rocks_ground_01")), rough=.97, turns=False)
def sand(size, metres, usual):
    s = Slab(N, metres, 1 + size)
    g = lay(real("sand_02", metres / N * 1.4, grey=.3, like=usual, level=.012), metres, 1 + size, whole=False, piece=.25)
    h, u = combed(metres, .09, .009, 1 + size, .16, .14, -.2, least=.4)
    g = with_shape(g, h + .012 * min(1, metres / 3) * s.noise(metres * .45, .14, .6), .055 * u + .03 * s.noise(metres / 6, metres / 60))
    if size == 2:  # broken shell
        g = strew(g, real("rocks_ground_01", .0005, grey=.9), (.003, .011), .06, 5, tint=lambda rng: c(.62, .55, .46) * rng.uniform(.75, 1.15), full=.8)
    return g


def prints(metres, each, seed, deep=.011) -> tuple[np.ndarray, np.ndarray]:
    """What feet leave in dry sand, about one to every `each` metres square: a heel and a ball that go under, the sand they pushed out in a rim about them, and all of it slumped, for dry
    sand holds no edge. Later ones tread out the earlier. The shape and how fresh each place is, 0 to 1."""
    rng, n = np.random.default_rng(seed), N // 2
    px, h, fresh = metres / n, np.zeros((n, n), F), np.zeros((n, n), F)
    m = int(.24 / px)
    v, u = np.mgrid[-m:m + 1, -m:m + 1].astype(F) * px
    way = rng.uniform(0, math.pi)
    for k in range(max(1, round((metres / each) ** 2))):
        y, x = rng.integers(0, n, 2)
        a, long = way + rng.normal(0, .55) + math.pi * rng.integers(0, 2), rng.uniform(.8, 1.12)
        p, q = (u * math.cos(a) + v * math.sin(a)) / long, (-u * math.sin(a) + v * math.cos(a)) / long * rng.choice([-1, 1])
        ball, heel = np.hypot((p - .055) / .078, (q - .006) / .046), np.hypot((p + .085) / .046, q / .034)
        d = -np.log(np.exp(-4 * ball) + np.exp(-4 * heel)) / 4  # (the two run into one another at the waist of the sole)
        on = np.clip(1.75 - d, 0, 1) ** .7
        shape = -np.clip(1.12 - d, 0, .5) / .5 + .42 * np.exp(-((d - 1.28) / .2) ** 2) * (1 + .5 * np.sin(3 * np.arctan2(q, p) + rng.uniform(0, 6)))
        i, j = np.ix_((y + np.arange(-m, m + 1)) % n, (x + np.arange(-m, m + 1)) % n)
        h[i, j] = h[i, j] * (1 - .8 * on) + shape * deep * rng.uniform(.45, 1.1)
        fresh[i, j] = np.maximum(fresh[i, j] * .97, on * rng.uniform(.2, 1))
    soft = lambda f, wide: cv2.resize(ndimage.gaussian_filter(f, wide / px, mode="wrap"), (N, N), interpolation=cv2.INTER_CUBIC)
    return soft(h, .004), soft(fresh, .02)


@kind("trodden-sand", "sand trodden by many feet", ["trodden sand", "footpath sand", "court of sand"], (.40, .315, .215), (5.0, 1.7, .5),
      (("sand_02", "rocks_ground_01"),) * 3, rough=.96)
def trodden(size, metres, usual):
    s = Slab(N, metres, 60 + size)
    g = lay(real("sand_02", metres / N * 1.4, grey=.3, like=usual, level=.012), metres, 61 + size, whole=False, piece=.25)
    h, fresh = prints(metres, (.21, .20, .24)[size], 62 + size)
    # (what is trodden daily is firm and gray with dust, and only between do prints stand clear)
    firm = np.clip(.5 + .7 * s.noise(metres * .4, metres * .05), 0, 1)
    g = with_shape(g, h * (1 - .75 * firm) + .004 * min(1, metres / 2) * s.noise(metres * .3, .09, .7), .05 * s.noise(metres / 4, metres / 40) + np.clip(h / .011, -1, 1) * .06 * (1 - firm) - .05 * firm)
    stone = lambda rng: any_of(usual, .3)(rng) * (rng.uniform(.62, .85) if rng.random() < .5 else 1.05)
    where = np.clip(.3 + .45 * s.noise(metres * .25, .06) + .35 * firm, .03, 1)
    g = strew(g, real("rocks_ground_01", (.003, .0015, .0008)[size], grey=.6), ((.008, .030), (.004, .020), (.002, .009))[size], (.11, .038, .017)[size], 63, sink=(.02, .3), tint=stone, where=where, full=.8)
    return strew(g, real("rocks_ground_01", .0005, grey=.6), ((.02, .06), (.014, .045), (.009, .02))[size], (.34, .17, .11)[size], 64, sink=(.15, .45), tint=stone, where=where, full=.8)


@kind("wet-sand", "wet sand, ribbed by the tide", ["wet sand", "tidal flat", "tidalflat", "mudflat", "foreshore"], (.185, .15, .108), (5.0, 1.7, .5), (("sand_03",),) * 3, rough=.55, turns=False)
def wet(size, metres, usual):
    s = Slab(N, metres, 1 + size)
    g = lay(real("sand_03", metres / N * 1.4, like=usual, level=.012), metres, 1 + size, whole=False, piece=.25)
    g = replace(g, h=g.h * .6, gx=g.gx * .6, gy=g.gy * .6)
    h, u = combed(metres, .07, .013, 1 + size, .10, .08, -.2, .85, least=.35)
    return with_shape(g, h + .010 * min(1, metres / 3) * s.noise(metres * .45, .10, .6), .16 * u + .04 * s.noise(metres / 6, metres / 60))


@kind("desert-ground", "dry cracked soil with small stones", ["desert", "bare_ground", "bare soil", "playa", "reg", "hamada", "steppe"], (.335, .225, .13), (5.0, 1.5, .5),
      (("dry_ground_rocks",), ("dry_ground_rocks",), ("dry_ground_rocks", "sand_02")))
def desert(size, metres, usual):
    k = dict(grey=.2, like=usual, stain=.15)
    g = lay(real("dry_ground_rocks", (.0025, .0007, .0007)[size], **k), metres, size, pick=(1, 4, 4)[size])
    if size < 2:
        return g
    # the scan ends at a millimetre: the grit in the soil is that of sand
    q = lay(real("sand_02", .0004, grey=.8, level=.008), metres, 3, whole=False, piece=.25)
    return Ground(metres, g.h + q.h * .6, g.col * (q.col / mean(q.col)) ** .6, g.gx + q.gx * .6, g.gy + q.gy * .6)


@kind("lava-gravel", "black sand and gravel of lava", ["black sand", "volcanic sand", "lava gravel", "scoria", "cinder", "tephra", "sandur"], (.046, .044, .042), (5.0, 1.6, .5),
      (("sand_02", "low_tide_rocks", "ganges_river_pebbles"),) * 3, rough=.92)
def lava(size, metres, usual):
    px, s = metres / N, Slab(N, metres, 40 + size)
    fine = lay(real("low_tide_rocks", px, grey=.96, like=usual, contrast=.7), metres, 21 + size)
    grit = lay(real("sand_02", px * 1.4, grey=.96, like=c(*usual) * .85, level=.012), metres, 31 + size, whole=False, piece=.25)
    grit = with_shape(grit, .012 * min(1, metres / 3) * s.noise(metres * .4, .05, .8))
    if size:
        fine = mixed(lay(real("ganges_river_pebbles", px, .3, grey=.92, like=c(*usual) * 1.15, contrast=.55), metres, 25 + size, pick=6), fine, .55 + .25 * s.noise(metres * .3, metres * .02))
    g = drifted(fine, grit, (.004, .006, .004)[size] * (s.noise(metres * .4, metres * .03) - .2), .05)
    brown = lambda rng: any_of((.076, .060, .047) if rng.random() < .15 else (.085, .083, .080) if rng.random() < .4 else (.052, .05, .048), .3)(rng)
    return strew(g, real("ganges_river_pebbles", .0005, contrast=.6), ((.05, .2), (.03, .12), (.015, .05))[size], (.3, .17, .1)[size], 3, tint=brown, where=np.clip(.35 + .4 * s.noise(metres * .3, .05), .02, 1))


OUT = Path(__file__).resolve().parents[2] / "photocopy" / "library" / "loose"


def bake(name: str, to: Path | None = None):
    """Writes a kind's pictures and gives its entry for loose.json; or, given a folder `to`, only pictures to judge it by."""
    from PIL import Image
    k, sizes = KINDS[name], []
    for i, metres in enumerate(k["metres"]):
        g = k["make"](i, metres, k["colour"])
        g = replace(g, size=metres, col=np.clip(g.col, .004, .95))
        s = Slab(g.n, metres, 1)
        colour, relief, depth, level = pack(s, g.h, g.col, k["colour"], (g.gx, g.gy))
        if to:  # out of the pictures themselves, as a page has them
            one, three = Slab(1024, metres, 1), relief.reshape(3, 1024, 1024).astype(F) / 255
            one.slope = lambda h, t=three: ((t[0] - .502) * 2 * STEEP, (t[1] - .502) * 2 * STEEP)
            col = (colour.astype(F) / 255) ** 2 * 4 * c(*k["colour"])
            Image.fromarray(lit(one, three[2] * depth, col, exposure=.6)).save(to / f"{name}-{i}.jpg", quality=92)
            print(name, metres, f"{depth} m deep", mean(g.col).round(3), flush=True)
            continue
        files = dict(colour=f"{name}-{i}.webp", relief=f"{name}-{i}-relief.webp")
        Image.fromarray(colour).save(OUT / files["colour"], quality=82, method=6)
        Image.fromarray(relief).save(OUT / files["relief"], quality=80 if k["turns"] else 90, method=6)  # low ripples would come out in steps
        sizes.append(dict(metres=metres, of="Poly Haven, " + " and ".join(k["scans"][i]), depth=depth, level=level, files=files, bytes=sum((OUT / f).stat().st_size for f in files.values())))
        print(name, metres, f"{sizes[-1]['bytes'] // 1024} KB, {depth} m deep", flush=True)
    return dict(id=name, name=k["title"], **{"for": k["of"]}, colour=list(k["colour"]), rough=k["rough"], turns=k["turns"], follows=k["follows"], sizes=sizes)


if __name__ == "__main__":
    args = sys.argv[1:]
    if "--look" in args:
        i = args.index("--look")
        to = Path(args[i + 1])
        del args[i:i + 2]
        for name in args or KINDS:
            bake(name, to)
    else:
        import json
        from concurrent.futures import ProcessPoolExecutor
        OUT.mkdir(parents=True, exist_ok=True)
        with ProcessPoolExecutor(2) as pool:
            new = {e["id"]: e for e in pool.map(bake, args or list(KINDS))}
        file = OUT / "loose.json"
        old = {e["id"]: e for e in json.loads(file.read_text())["kinds"]} if file.exists() else {}
        old.update(new)
        file.write_text(json.dumps(dict(steep=STEEP, licence="CC0 1.0", kinds=[old[k] for k in KINDS if k in old]), indent=1) + "\n")
