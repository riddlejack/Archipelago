"""Summits as high as they are, where only a survey from orbit knows the ground.

A radar in orbit sees a point every thirty metres, and a steep needle hides its own top from it: what comes back is a round shoulder. Huayna Picchu, the
horn behind every picture of Machu Picchu, is 140 metres too low in it. How high a summit is, though, somebody measured, and the map says so. Where
the map's height stands well above all that the survey has near by, the horn is put back: steep, with ribs, no higher than the map says anywhere, and
no farther out than it takes. A ground surveyed from the air is never touched."""

from __future__ import annotations

import re
import zlib
from dataclasses import dataclass

import numpy as np
from . import nd as ndimage

COARSE = 20.0  # metres between a survey's points, from which on it can miss a summit
LEAST, MOST = 15.0, 170.0  # metres that are missing: less is the survey's usual error, and more a slip of somebody's pen
NEEDLE = re.compile(r"\b(torres?|torri|towers?|aiguilles?|agujas?|agulhas?|needles?|spires?|spitz|nadel|turm|türme|campanile|tårn\w*|tind(en)?|tour)\b", re.I)
SHEER = 800.0  # but what is called a tower or a needle can be missing whole: the Torres del Paine were stumps, six hundred metres short
ABOUT = 200.0  # metres in which the survey's own top of that mountain is looked for
ASTRAY = 18.0  # metres: how far to one side the brink of a wall may stand from where such a survey has it
BROAD = 24.0  # and how small a step in a wall it can know of
# Pillars that stand free are slimmer than such a survey's points lie apart, and the map often has another number for their height: how high each stands over its foot, and half its width there
STANDS = {"old man of storr": (48, 9), "old man of hoy": (137, 15), "old man of stoer": (60, 9), "am buachaille": (65, 13), "lange anna": (47, 11), "spider rock": (229, 42), "totem pole": (116, 9), "roque cinchado": (27, 6)}


@dataclass
class Horn:
    x: float
    z: float
    top: float  # metres over the sea
    lift: float
    reach: float
    seed: int
    name: str | None = None
    lean: float = 2.6  # metres up in one
    tower: bool = False
    pillar: float = 0.0  # half its width at the foot, metres, where it is one that stands free


def known(name: str | None) -> tuple[float, float] | None:
    """How high the pillar of that name stands over its foot, and half its width."""
    return STANDS.get(re.sub(r"^the ", "", (name or "").strip().lower()))


def _free(f, rings: list[tuple]) -> Horn | None:
    """A pillar everybody knows, where the map has it, if only a coarse survey was there."""
    if not (its := known(f.name)) or f.geom.geom_type != "Point":
        return None
    (high, wide), x, z = its, f.geom.x, f.geom.y
    ring = next((r for r in rings if bool(r[0].contains(x, z, 200))), None)
    if ring is None or float(ring[0].sample(ring[2], np.array([x]), np.array([z]))[0]) < COARSE:
        return None
    a = np.arange(0, 2 * np.pi, .26)
    foot = float(np.median(ring[0].sample(ring[1], x + 1.5 * wide * np.cos(a), z + 1.5 * wide * np.sin(a))))
    return Horn(x, z, foot + high, float(high), 4.0 * wide, zlib.crc32(f.name.encode()), f.name, pillar=float(wide))


def missing(feats, rings: list[tuple]) -> list[Horn]:
    """The summits that a survey cut off. feats: the map's peaks; rings: (grid, height over the sea, metres between the survey's points), finest first."""
    out: list[Horn] = []
    for f in feats:
        if alone := _free(f, rings):
            out.append(alone)
            continue
        top = f.props.get("elevation")
        if not top or f.geom.geom_type != "Point":
            continue
        x, z = f.geom.x, f.geom.y
        ring = next((r for r in rings if bool(r[0].contains(x, z, 600))), None)
        if ring is None:
            continue
        g, h, native = ring
        at = lambda a, px, pz: g.sample(a, np.asarray(px, float), np.asarray(pz, float))
        if float(at(native, [x], [z])[0]) < COARSE:
            continue
        t = np.linspace(-ABOUT, ABOUT, 33)
        px, pz = (v.ravel() for v in np.meshgrid(x + t, z + t))
        r = np.hypot(px - x, pz - z)
        px, pz, r = (v[r <= ABOUT] for v in (px, pz, r))
        near = at(h, px, pz)
        needle = bool(NEEDLE.search(f.name or "")) and top - near.max() >= MOST
        if not LEAST < top - near.max() < (SHEER if needle else MOST):
            continue
        a = np.arange(0, 2 * np.pi, .26)
        round_ = at(h, x + 450 * np.cos(a), z + 450 * np.sin(a))
        if near.max() < max(np.quantile(round_, .7), np.median(round_) + (0 if needle else .3) * (top - near.max())):
            continue  # nothing rises there, or something higher beside it does: a point set down wrong
        if needle and (near.max() - round_.min() < 150 or 3.0 < top / max(float(near.max()), 1.0) < 3.6):
            continue  # a hill in a meadow by that name; or feet
        i = int((near - .6 * r).argmax())  # between where the map has it and where the survey has its top
        lift = float(top - near[i])
        out.append(Horn(float(px[i]), float(pz[i]), float(top), lift, float(np.clip((.6 if needle else 1.25) * lift, 60, 380)), abs(hash((round(x), round(z)))) % 2**31, f.name, 3.6 if needle else 2.6, needle and lift > 200))
    return out


def _block(dx: np.ndarray, dz: np.ndarray, q: Horn) -> np.ndarray:
    """How far the ground lies under the roof of a tower of rock, for spots so far from its middle: cut by joints on five or six sides, each as plane as a wall and at its own distance, so that
    it has edges and stands sheer; with a roof of two slopes and a step in it, on a foot of what fell off it."""
    rng = np.random.default_rng(q.seed)
    n, wide, foot = int(rng.integers(5, 7)), 34 + .075 * q.lift, .74 * q.lift
    turn = rng.uniform(0, 2 * np.pi) + (np.arange(n) + rng.uniform(-.22, .22, n)) * 2 * np.pi / n
    out = np.max([(dx * np.cos(t) + dz * np.sin(t) - wide * k) * lean for t, k, lean in zip(turn, rng.uniform(.8, 1.2, n), rng.uniform(5.2, 8.5, n))], 0)
    out = np.minimum(out, foot + (out - foot) * .22)  # (where the walls end the rubble begins, at an angle that it lies at)
    t = rng.uniform(0, 2 * np.pi)
    u, v = dx * np.cos(t) + dz * np.sin(t), dz * np.cos(t) - dx * np.sin(t)
    roof = np.maximum(.75 * np.clip(u, -.4 * wide, 1.3 * wide), -.35 * np.clip(u, -1.3 * wide, 1.3 * wide)) + .18 * np.clip(v, -wide, wide) + .3 * wide * (v > .45 * wide)
    return roof + np.maximum(out, 0)


def _pillar(dx: np.ndarray, dz: np.ndarray, q: Horn) -> np.ndarray:
    """The same for a pillar that stands free: sheer from a foot of broken rock to a slanting point, broader one way than the other, with a shoulder on one side, and leaning a little."""
    p = np.random.default_rng(q.seed).uniform(0, 2 * np.pi, 3)
    u, v = dx * np.cos(p[0]) + dz * np.sin(p[0]), (dz * np.cos(p[0]) - dx * np.sin(p[0])) * 1.45
    high, a = q.lift, np.arctan2(v, u)
    out = (np.abs(u) ** 2.6 + np.abs(v) ** 2.6) ** (1 / 2.6) / q.pillar / (1 + .1 * np.sin(3 * a + p[1]) + .06 * np.sin(5 * a + p[2]))  # 1 at its foot
    body = high * np.interp(out, [0, .16, .4, .62, .8, 1], [0, .06, .26, .5, .78, .97])
    body = np.where((u > .3 * q.pillar) & (out < .8), np.maximum(body, .42 * high), body)
    return body + np.maximum(out - 1, 0) * q.pillar * .8


def put_back(h: np.ndarray, native: np.ndarray, grid, horns: list[Horn]) -> np.ndarray:
    """The heights of a ring (metres over the sea) with the horns on it."""
    if not horns or not (native >= COARSE).any():
        return h
    h, (X, Z) = h.copy(), grid.centres()
    for q in horns:
        n = int(1.3 * q.reach / grid.cell) + 2
        r0, c0 = (int(v) for v in grid.rc(q.x, q.z))
        sl = tuple(slice(max(k - n, 0), min(k + n + 1, grid.n)) for k in (r0, c0))
        if sl[0].start >= sl[0].stop or sl[1].start >= sl[1].stop:
            continue
        dx, dz = X[sl] - q.x, Z[sl] - q.z
        r, a = np.hypot(dx, dz), np.arctan2(dz, dx)
        p = np.random.default_rng(q.seed).random(6) * 2 * np.pi
        lean = q.lean + .35 * np.sin(a + p[0]) + .3 * np.sin(2 * a + p[1]) + .22 * np.sin(3 * a + p[2] + r / 90)  # one side is sheer and another a shoulder; `fluted` gives it its ribs
        falls = lean * (np.hypot(r, 32) - 32)
        if q.tower:
            falls = _block(dx, dz, q)
            falls -= falls[np.unravel_index(r.argmin(), r.shape)]
        if q.pillar:
            falls = _pillar(dx, dz, q)
        up, old = q.top - falls, h[sl]
        soft = np.clip(.5 + (up - old) / (2 if q.pillar else 44), 0, 1)  # and it grows out of the old shoulder without a seam
        new = old + (up - old) * soft + (1 if q.pillar else 22) * soft * (1 - soft)
        new = old + (np.minimum(np.maximum(new, old), np.maximum(q.top, old)) - old) * np.clip((1.3 * q.reach - r) / (.3 * q.reach), 0, 1)
        h[sl] = np.where(native[sl] >= COARSE, new, old)
    return h


def brinks(h: np.ndarray, native: np.ndarray, grid) -> np.ndarray:
    """The brink of a high wall, and its foot. Points thirty metres apart straddle both, so a table mountain comes out round like a loaf. Where the ground is as steep as rock stands, what lies over
    the middle of a face moves out toward the drop and what lies under it moves back in, by no more than the survey can be wrong by: the face is steeper, the tops are flat up to their edge.
    (Near by, cliffs.sharpen does it.)"""
    coarse = native >= COARSE
    if not coarse.any() or not 6 <= grid.cell <= 10:
        return h
    cell = grid.cell
    f = ndimage.gaussian_filter(h, 10 / cell)
    gz, gx = np.gradient(f, cell)
    much = np.clip((np.hypot(gx, gz) - .8) / .45, 0, 1) * coarse
    if not much.any():
        return h
    k = 2 * round(30 / cell) + 1
    much = ndimage.gaussian_filter(ndimage.maximum_filter(much.astype(np.float32), k), 12 / cell)
    # only between a wall and what lies level over it or under it: a horn has no such top, and would lose its point
    lean = np.hypot(gx, gz)
    level = ndimage.gaussian_filter((lean < .5).astype(np.float32), 16 / cell)
    j, i = np.nonzero(much > .02)
    ux, uz = (v[j, i] / np.maximum(lean[j, i], 1e-3) / cell for v in (gx, gz))
    sill = np.zeros((2, *h.shape), np.float32)
    for q, far in enumerate((1, -1)):
        sill[q, j, i] = np.max([ndimage.map_coordinates(level, (j + far * r * uz, i + far * r * ux), order=1, mode="nearest") for r in (25, 50, 75)], 0)
        sill[q] = np.clip((ndimage.gaussian_filter(sill[q], 12 / cell) - .3) / .3, 0, 1)
    out = h.copy()
    for box in ndimage.find_objects(ndimage.label(ndimage.binary_dilation(much > .02, iterations=3))[0]):
        q, m, over, under = h[box].astype(np.float32), much[box], sill[0][box], sill[1][box]
        if min(q.shape) < 5:
            continue
        s = .4
        for _ in range(round(ASTRAY / (s * cell))):
            a = ndimage.gaussian_filter(q, BROAD / cell)
            y, x = np.gradient(a)
            yy, yx = np.gradient(y)
            bend = (np.gradient(x, axis=1) * x * x + 2 * yx * x * y + yy * y * y) / (x * x + y * y + 1e-3)
            p = np.pad(q, 1, mode="edge")
            w, e, n, l = (p[1:-1, :-2] - q, p[1:-1, 2:] - q, p[:-2, 1:-1] - q, p[2:, 1:-1] - q)
            up = np.hypot(np.maximum(np.maximum(w, e), 0), np.maximum(np.maximum(n, l), 0))
            down = np.hypot(np.minimum(np.minimum(w, e), 0), np.minimum(np.minimum(n, l), 0))
            way = np.clip(bend / .15, -1, 1)  # under nought: it bows out, so it lies over the face's middle
            q = q + s * m * (np.maximum(-way, 0) * up * over - np.maximum(way, 0) * down * under)
        out[box] = np.where(m > 0, q, out[box])
    return out.astype(h.dtype)


def fluted(h: np.ndarray, native: np.ndarray, grid, dry: bool = False) -> np.ndarray:
    """The ribs and gullies of a steep mountainside, which points thirty metres apart have ironed out. Rain and falling stones wear them straight down the slope, so a noise is drawn out along
    the way the ground falls: what is thin across a slope is long down it, and bends as the slope does. The mean height stays what was surveyed. In a `dry` land no frost breaks the rock: there rare floods have worn grooves into one smooth skin, and each runs from
    the crest to the foot."""
    coarse = native >= COARSE
    if not coarse.any() or grid.cell > 10:
        return h
    k = max(1, round(8 / grid.cell))
    n = grid.n // k
    low = h[:n * k, :n * k].reshape(n, k, n, k).mean((1, 3)) if k > 1 else h
    cell = grid.cell * k
    f = ndimage.gaussian_filter(low, 24 / cell)
    gz, gx = np.gradient(f, cell)
    steep = np.hypot(gx, gz)
    much = np.clip((steep - .65) / .5, 0, 1) * coarse[::k, ::k][:n, :n]
    # (at its foot a rib begins, it doesn't stand there: full height down there made a loose cone of each on the plain)
    r = 2 * round(60 / cell) + 1
    much *= np.clip((f - ndimage.minimum_filter(f, r)) / 32 - .1, 0, 1)
    j, i = np.nonzero(much > 0)
    if not len(j):
        return h
    X, Z = grid.centres()
    x0, z0 = float(X[:k, :k].mean()), float(Z[:k, :k].mean())
    ux, uz = (gx / np.maximum(steep, 1e-3)).astype(np.float32), (gz / np.maximum(steep, 1e-3)).astype(np.float32)
    tile = np.random.default_rng(29).random((2, 256, 256)).astype(np.float32) - .5

    def noise(t, x, z, size):  # (the same in every ring: it goes by where on the ground a point lies)
        a, b = x / size, z / size
        ia, ib = np.floor(a).astype(np.int32), np.floor(b).astype(np.int32)
        a, b = a - ia, b - ib
        ia, ib, ja, jb = ia & 255, ib & 255, (ia + 1) & 255, (ib + 1) & 255
        return (t[ib, ia] * (1 - a) + t[ib, ja] * a) * (1 - b) + (t[jb, ia] * (1 - a) + t[jb, ja] * a) * b

    wide, thin = np.zeros(len(j), np.float32), np.zeros(len(j), np.float32)
    step, long = 14.0, 20 if dry else 9
    for way in (1, -1):
        x, z = (x0 + i * cell).astype(np.float32), (z0 + j * cell).astype(np.float32)
        for m in range(long):
            if m or way > 0:
                wide += noise(tile[0], x, z, 105.0 if dry else 46.0)
                if m < long * 2 // 3:
                    thin += noise(tile[1], x, z, 19.0)
            c, r = np.clip(((x - x0) / cell + .5).astype(np.int32), 0, n - 1), np.clip(((z - z0) / cell + .5).astype(np.int32), 0, n - 1)
            x, z = x + way * step * ux[r, c], z + way * step * uz[r, c]
    # a mountainside of a thousand metres has spurs of its own between its gullies, which such a survey has only where they are great
    span = 2 * round(250 / cell) + 1
    great = np.clip((ndimage.maximum_filter(f, span) - ndimage.minimum_filter(f, span) - 260) / 240, 0, 1)
    known = np.sqrt(ndimage.gaussian_filter((f - ndimage.gaussian_filter(f, 70 / cell)) ** 2, 160 / cell))
    great = (great * np.clip((60 - known) / 25, .4, 1))[j, i]
    broad = np.zeros(len(j), np.float32)
    if great.any() and not dry:
        for way in (1, -1):
            x, z = (x0 + i * cell).astype(np.float32), (z0 + j * cell).astype(np.float32)
            for m in range(16):
                if m or way > 0:
                    broad += noise(tile[0], x + 5000, z, 150.0)
                c, r = np.clip(((x - x0) / cell + .5).astype(np.int32), 0, n - 1), np.clip(((z - z0) / cell + .5).astype(np.int32), 0, n - 1)
                x, z = x + way * 24 * ux[r, c], z + way * 24 * uz[r, c]
        broad = np.abs(broad / max(broad.std(), 1e-6))
    h_ = f[j, i]
    some = noise(tile[1], (x0 + i * cell) + 999, z0 + j * cell, 310.0) + .5  # deep here, hardly there
    wide, thin = np.abs(wide / max(wide.std(), 1e-6)), np.abs(thin / max(thin.std(), 1e-6))  # sharp where it is least: a gully; the ribs between are round
    d = np.zeros((n, n), np.float32)
    if dry:  # cut in, one here and one there, and nothing stuck on between them
        d[j, i] = -much[j, i] * ((9 + 20 * some) * np.clip(1 - wide / .85, 0, 1) + (1 + 3 * some) * np.clip(1 - thin / .5, 0, 1))
    else:
        d[j, i] = much[j, i] * (.35 + 1.3 * some) * (9 * (np.minimum(wide, 1.8) - .77) + 3.2 * (np.minimum(thin, 1.8) - .77))
        x, z = x0 + i * cell, z0 + j * cell
        step = noise(tile[0], x + 777, z + .8 * h_, 120.0) + .6 * noise(tile[1], x, z + .8 * h_ + 333, 55.0)  # and no rib runs from the crest to the sea in one line: it breaks off on shelves
        if great.any():
            on, spurs = np.zeros((2, n, n), np.float32)
            on[j, i] = much[j, i] * great
            spurs[j, i] = on[j, i] * (34 * (np.minimum(broad, 1.8) - .77) + 17 * step)
            d += spurs - on * ndimage.gaussian_filter(spurs, 130 / cell) / np.maximum(ndimage.gaussian_filter(on, 130 / cell), 1e-3)  # (and the mountain is as high as it was)
    if k > 1:
        d = ndimage.zoom(d, k, order=1, mode="nearest", grid_mode=True)
        d = np.pad(d, [(0, grid.n - d.shape[0]), (0, grid.n - d.shape[1])])
    return h + d.astype(h.dtype)


def worn(h: np.ndarray, native: np.ndarray, grid, horns: list[Horn], dry: bool) -> np.ndarray:
    """What such a survey makes of steep ground, mended. First goes what it adds: along a wall that runs askew to its rows it has a row of knobs, as far apart as its points. Then comes back
    what it rounds off: summits, brinks and gullies. (A dome of the desert is round.)"""
    if grid.cell <= 10 and (coarse := native >= COARSE).any():
        from . import cliffs
        k = max(1, round(8 / grid.cell))
        n = grid.n // k
        low = h[:n * k, :n * k].reshape(n, k, n, k).mean((1, 3)) if k > 1 else h
        d = (cliffs.plumb(low, grid.cell * k, round(1000 / (grid.cell * k) ** 2) + 8, 12.0) - low).astype(np.float32)
        if k > 1:
            d = ndimage.zoom(d, k, order=1, mode="nearest", grid_mode=True)
            d = np.pad(d, [(0, grid.n - d.shape[0]), (0, grid.n - d.shape[1])])
        h = np.where(coarse, h + d, h).astype(h.dtype)
    h = put_back(h, native, grid, horns)
    return fluted(h if dry else brinks(h, native, grid), native, grid, dry)
