"""Which way a photo looks, by what it shows: the place's own water, woods, houses, streets and hills are laid out all round a spot,
and every direction and tilt is compared with what the network in parts.py names in the photo.

It needs no sharp skyline and no known landmark, and it is as good down a street as over a bay. It is right to a degree or so; the
outlines do the rest.
"""

from __future__ import annotations

import math

import cv2
import numpy as np
from . import nd as ndimage

from . import parts, sight, surface
from .camera import Camera

STEP = 0.5  # degrees between the columns and rows of what is seen round a spot
LOW, HIGH = -62.0, 62.0
SKY, WATER, HOUSE, TREE, GREEN, SAND, EARTH, ROCK, HILL, ROAD = range(10)  # kinds the map can tell apart
_OPEN = [GREEN, SAND, EARTH, ROCK, HILL, ROAD]  # what snow makes alike; where it lies on the map already, that has it as hills
FAR = 2500.0  # past it, land is hills whatever grows there

# how often each of these comes out as what in a photo: sky water houses trees bushes grass sand earth rock hills road
_AS = [parts.SKY, parts.WATER, parts.HOUSE, parts.TREE, parts.BUSH, parts.GRASS, parts.SAND, parts.EARTH, parts.ROCK, parts.HILL, parts.ROAD]
_LIKE = np.array([
    [.93, .005, .01, .02, .002, .002, .002, .002, .002, .02, .002],  # sky
    [.01, .88, .005, .005, .005, .01, .03, .02, .015, .01, .01],  # water
    [.02, .005, .83, .04, .01, .005, .005, .01, .01, .02, .04],  # house
    [.02, .005, .04, .72, .05, .05, .005, .03, .01, .06, .01],  # tree
    [.005, .01, .015, .09, .12, .42, .03, .15, .04, .07, .05],  # grass and scrub
    [.005, .08, .005, .005, .005, .02, .68, .14, .03, .01, .02],  # sand
    [.005, .02, .01, .02, .03, .13, .2, .4, .06, .03, .09],  # earth and gravel
    [.01, .02, .02, .03, .02, .05, .03, .08, .33, .38, .03],  # rock
    [.03, .01, .01, .08, .005, .03, .005, .02, .04, .76, .005],  # hills
    [.005, .01, .05, .02, .01, .05, .03, .14, .01, .01, .66],  # road
], np.float32)
_FROM = {surface.SOIL: EARTH, surface.GRASS: GREEN, surface.FOREST: GREEN, surface.ASPHALT: ROAD, surface.PAVING: ROAD, surface.SAND: SAND, surface.ROCK: ROCK, surface.GRAVEL: EARTH,
         surface.FIELD: GREEN, surface.SNOW: HILL, surface.SCRUB: GREEN, surface.BED: WATER, surface.COBBLE: ROAD, surface.PITCH: GREEN, surface.ROOFTOP: HOUSE, surface.DECK: ROAD}


_last: list = []  # the maps of the world last looked at


def _maps(w) -> list[tuple]:
    """For each ring its grid and the kind of every cell of ground, with whether what stands there is a house."""
    if _last and _last[0] is w.data["classes"][0]:
        return _last[1]
    table = np.array([_FROM.get(i, GREEN) for i in range(256)], np.uint8)
    out = []
    for r, g in enumerate(w.grids):
        k = w.data["classes"][r]
        kind = table[k[:: k.shape[0] // g.n, :: k.shape[0] // g.n]].copy()
        wet = (w.data.get("wet") or {}).get(r)
        if wet is not None:
            kind[wet] = WATER
        feet = [(f.geom, 1) for f in w.data[("near", "mid")[r]].get("building", [])] if r < 2 else []
        out.append((g, kind, surface.rasterize(feet, g, all_touched=True) > 0 if feet else np.zeros(kind.shape, bool)))
    _last[:] = [w.data["classes"][0], out]
    return out


def round_about(w, eye: np.ndarray, far: float = 60000.0, bare: bool = False) -> np.ndarray:
    """The kind of thing seen in every direction from an eye: rows from HIGH down to LOW, columns round the compass from north.
    `bare`: as if nothing stood on the ground, for a day whose woods and houses were others."""
    f = sight.fan(w, eye, 0, 360 - STEP, STEP, far=far, what="ground" if bare else "top")
    rows = np.arange(HIGH, LOW - STEP / 2, -STEP)
    run = np.maximum(f.best, f.elev)
    x, z = eye[0] + np.sin(np.radians(f.az))[:, None] * f.d, eye[2] - np.cos(np.radians(f.az))[:, None] * f.d
    out = np.full((len(rows), len(f.az)), SKY, np.uint8)
    at = np.stack([np.searchsorted(run[i], rows) for i in range(len(f.az))], 1)  # the first thing as high as the ray
    r, a = np.nonzero(at < len(f.d))
    j = at[r, a]
    X, Z, D = x[a, j], z[a, j], f.d[j]
    key = a * len(f.d) + j  # many rows meet the same thing
    one, back = np.unique(key, return_inverse=True)
    X, Z, D = x.ravel()[one], z.ravel()[one], f.d[one % len(f.d)]
    kind, done = np.full(len(one), GREEN, np.uint8), np.zeros(len(one), bool)
    tall = np.zeros(len(X), bool) if bare else w.height(X, Z, "top") - w.height(X, Z) > 1.5
    for g, k, built in _maps(w):
        u, v = np.floor((X - g.cx + g.half) / g.cell).astype(int), np.floor((Z - g.cz + g.half) / g.cell).astype(int)
        on = ~done & (u >= 0) & (v >= 0) & (u < g.n) & (v < g.n)
        kind[on] = np.where(tall[on], np.where(built[v[on], u[on]], HOUSE, TREE), k[v[on], u[on]])
        done |= on
    kind[(D > FAR) & (kind != WATER)] = HILL
    out[r, a] = kind[back]
    return out


def table(image: np.ndarray, across: int, likely: np.ndarray | None = None, ignore: np.ndarray | None = None) -> tuple[np.ndarray, np.ndarray]:
    """What each pixel of the photo, made `across` wide, says for each kind on the map: (kinds, rows, columns), and how much it counts."""
    v = parts.likely(image, close=False) if likely is None else likely
    h, w = v.shape[:2]
    size = (across, max(4, round(across * h / w)))
    v = np.stack([cv2.resize(v[..., i], size, interpolation=cv2.INTER_AREA) for i in range(v.shape[-1])], -1)
    much = 1 - v[..., [parts.OTHER, parts.PERSON, parts.CAR]].sum(-1)
    if ignore is not None:
        much *= 1 - cv2.resize(ignore.astype(np.float32), size, interpolation=cv2.INTER_AREA)
    q = v[..., _AS] / np.maximum(v[..., _AS].sum(-1, keepdims=True), 1e-6)
    usual = _LIKE.mean(0)
    say = np.log((q @ _LIKE.T + 1e-3) / (q @ usual + 1e-3)[..., None])
    snow = _snow(image, v, ignore, size)
    if snow is not None:  # under it a meadow, a beach and a road are one, and the map has them as they are without it
        any_ = say[..., _OPEN].max(-1)
        for k in _OPEN:
            say[..., k] += snow * (any_ - say[..., k])
    return say.transpose(2, 0, 1).astype(np.float32), much.astype(np.float32)


def _snow(image: np.ndarray, likely: np.ndarray, ignore: np.ndarray | None, size: tuple[int, int]) -> np.ndarray | None:
    """How much of each pixel, made that small, is snow lying on the ground; None in a photo where little of the ground is white."""
    from . import snowline
    if colourless(image):
        return None
    small = cv2.resize(image, (4 * size[0], 4 * size[1]), interpolation=cv2.INTER_AREA)
    who = None if ignore is None else cv2.resize(ignore.astype(np.float32), small.shape[1::-1], interpolation=cv2.INTER_AREA)
    white, share, much = snowline.lying(small, likely, who)
    return cv2.resize(white.astype(np.float32), size, interpolation=cv2.INTER_AREA) if share > .6 and much > .1 else None


def _rays(size: tuple[int, int], f: float, cx: float, cy: float, pitch: float, roll: float = 0.0) -> tuple[np.ndarray, np.ndarray]:
    """Compass offset and height, in degrees, of every pixel of a frame turned to the north. Lengths are in frame widths."""
    w, h = size
    c = Camera(w, h, pitch=pitch, roll=roll, f=f * w, cx=cx * w, cy=cy * w)
    y, x = np.mgrid[0:h, 0:w]
    d = c.rays(np.column_stack([x.ravel() + .5, y.ravel() + .5]))
    return np.degrees(np.arctan2(d[:, 0], -d[:, 2])), np.degrees(np.arcsin(np.clip(d[:, 1] / np.linalg.norm(d, axis=1), -1, 1)))


def score(pano: np.ndarray, say: np.ndarray, much: np.ndarray, f: float, cx: float, cy: float, pitches, roll: float = 0.0) -> np.ndarray:
    """How well each tilt (rows) and each heading (columns, STEP apart) agrees, per pixel that counts."""
    n, (h, w) = pano.shape[1], much.shape
    keep = np.flatnonzero(much.ravel() > .15)
    m = much.ravel()[keep]
    S = say.reshape(len(say), -1)[:, keep] * m
    out = np.zeros((len(pitches), n), np.float32)
    turn = np.arange(n)
    for i, p in enumerate(pitches):
        a, e = _rays((w, h), f, cx, cy, p, roll)
        r = np.clip(np.rint((HIGH - e[keep]) / STEP).astype(int), 0, len(pano) - 1)
        c = np.rint(a[keep] / STEP).astype(int)
        # each kind's share of a row of the panorama, by way of a sum over the pixels that fall in that row and column
        for k in range(len(S)):
            here = pano == k
            if not here.any():
                continue
            H = np.zeros_like(pano, np.float32)
            np.add.at(H, (r, c % n), S[k])
            rows = np.unique(r)
            A, B = np.fft.rfft(here[rows].astype(np.float32), axis=1), np.fft.rfft(H[rows], axis=1)
            out[i] += np.fft.irfft((A * np.conj(B)).sum(0), n)
    return out / m.sum()


def search(w, image: np.ndarray, fs, at: tuple[float, float], eyes, spots=((0.0, 0.0),), cx: float = .5, cy: float | None = None, likely=None, ignore=None, count: int = 8, across: int = 64) -> list[dict]:
    """The likeliest ways to have stood. `fs` are focal lengths in frame widths."""
    say, much = table(image, across, likely, ignore)
    cy = cy if cy is not None else image.shape[0] / image.shape[1] / 2
    pitches = np.arange(-34, 34.1, 2.0)
    all_ = []
    for dx, dz in spots:
        x, z = at[0] + dx, at[1] + dz
        for eye in eyes:
            pano = round_about(w, np.array([x, w.footing(x, z) + eye, z]))
            for f in fs:
                s = score(pano, say, much, f, cx, cy, pitches)
                for _ in range(count):
                    i, j = np.unravel_index(s.argmax(), s.shape)
                    all_.append(dict(score=float(s[i, j]), yaw=j * STEP, pitch=float(pitches[i]), roll=0.0, f=f, x=x, z=z, eye=eye))
                    far = np.abs((np.arange(s.shape[1]) - j + s.shape[1] // 2) % s.shape[1] - s.shape[1] // 2) * STEP < 8
                    s[:, far] = -9
    all_.sort(key=lambda b: -b["score"])
    out = []
    for b in all_:
        if all(abs((b["yaw"] - q["yaw"] + 180) % 360 - 180) > 6 for q in out):
            out.append(b)
        if len(out) == count:
            break
    return out


def agree(w, c: Camera, said: tuple[np.ndarray, np.ndarray]) -> float:
    """How well one camera agrees, per pixel that counts."""
    say, much = said
    h, wide = much.shape
    pano = round_about(w, c.position)
    a, e = _rays((wide, h), c.f / c.width, c.cx / c.width, c.cy / c.width, c.pitch, c.roll)
    r = np.clip(np.rint((HIGH - e) / STEP).astype(int), 0, len(pano) - 1)
    k = pano[r, np.rint((a + c.yaw) / STEP).astype(int) % pano.shape[1]]
    return float((say.reshape(len(say), -1)[k, np.arange(len(k))] * much.ravel()).sum() / max(much.sum(), 1e-6))


def shores(w, c: Camera, likely: np.ndarray, across: int = 128, old: bool = False) -> float:
    """How much of the water in the frame, in the photo or on the map, both of them show. In an old photo its own trees may stand before it."""
    v = likely
    h, wide = v.shape[:2]
    size = (across, max(4, round(across * h / wide)))
    hide = cv2.resize(v[..., [parts.OTHER, parts.PERSON, parts.CAR, parts.BUSH] + [parts.TREE] * old].sum(-1), size, interpolation=cv2.INTER_AREA) > .5
    here = cv2.resize(v[..., parts.WATER], size, interpolation=cv2.INTER_AREA) > .5
    pano = round_about(w, c.position, bare=old)
    a, e = _rays(size, c.f / c.width, c.cx / c.width, c.cy / c.width, c.pitch, c.roll)
    there = (pano[np.clip(np.rint((HIGH - e) / STEP).astype(int), 0, len(pano) - 1), np.rint((a + c.yaw) / STEP).astype(int) % pano.shape[1]] == WATER).reshape(size[1], size[0])
    either = (here | there) & ~hide
    return float((here & there & ~hide).sum() / either.sum()) if either.sum() > 40 else 0.0


def colourless(image: np.ndarray) -> bool:
    """Black and white, or one tone."""
    return bool(np.percentile(np.ptp(image[::4, ::4].astype(np.float32), -1), 90) < 14)


def wet(image: np.ndarray, likely: np.ndarray) -> np.ndarray:
    """In black and white a river is as smooth and pale as a road, and is called one. The map can tell them apart, so let it count as water."""
    if not colourless(image):
        return likely
    v = likely.copy()
    v[..., parts.WATER] += v[..., parts.ROAD]
    v[..., parts.ROAD] = 0
    return v


def _mass(likely: np.ndarray, size: tuple[int, int]) -> np.ndarray:
    """What stands at the photographer's feet: whatever reaches down to the lower edge of the frame and is neither water, sky nor a far hill,
    as far up as there is water behind it."""
    far = cv2.resize(likely[..., [parts.WATER, parts.SKY, parts.HILL]].sum(-1), size, interpolation=cv2.INTER_AREA) > .5
    wet = cv2.resize(likely[..., parts.WATER], size, interpolation=cv2.INTER_AREA) > .5
    lab, _ = ndimage.label(~far)
    foot = np.isin(lab, np.unique(lab[-1])) & ~far
    foot &= np.cumsum(wet, 0) > 0
    foot[1:] &= np.cumsum(~foot[::-1], 0)[::-1][1:] == 0  # from the lower edge up without a gap
    return foot


def brow(w, c: Camera, likely: np.ndarray, across: int = 96, far: float = 25.0, old: bool = False) -> float:
    """How much of the frame bare ground close by would cover where the photo looks out over it, at the tops of trees, the water or the sky:
    whoever took it stood nearer the edge than that, or higher. And how much of it the photo has covered with ground and brush close by where
    there would be water: then they stood further back. (In an old photo that may have been a wood on the flat below.)"""
    size = (across, max(4, round(across * likely.shape[0] / likely.shape[1])))
    out = cv2.resize(likely[..., [parts.TREE, parts.WATER, parts.SKY, parts.HILL]].sum(-1), size, interpolation=cv2.INTER_AREA) > .5
    a, e = _rays(size, c.f / c.width, c.cx / c.width, c.cy / c.width, c.pitch, c.roll)
    look = lambda up: np.interp(a + c.yaw, (f := sight.fan(w, c.position - np.array([0, up, 0]), float(a.min()) + c.yaw, float(a.max()) + c.yaw + 1, 1.0, far=far, what="ground")).az, f.skyline)
    if old:
        return float(((look(0) > e) & out.ravel()).mean())
    foot = _mass(likely, size)
    return float(((look(0) > e) & (out & ~foot).ravel()).mean() + ((look(1.0) < e) & foot.ravel()).mean())


def ashore(w, c: Camera, likely: np.ndarray, at: tuple[float, float], accuracy: float, log=print, old: bool = False) -> Camera | None:
    """The spot near a camera from which the water shows where the photo has it, or None if it is no better anywhere.

    Mountains cannot tell a few metres; on a river bank or a clifftop a few metres hide the river or bare it. An old photo is met on
    the bare ground, since the woods of today were not there, and as far off as whoever placed it may be out."""
    hold = likely[..., [parts.PERSON, parts.OTHER, parts.CAR]].sum(-1) > .5
    if (likely[..., parts.WATER] > .5).mean() < .04 or hold.mean() > .62:
        return None
    from dataclasses import replace
    up = c.y - w.footing(c.x, c.z)
    put = lambda x, z: replace(c, x=x, z=z, y=w.footing(x, z) + up)
    worth = lambda q: shores(w, q, likely, old=old) - brow(w, q, likely, old=old)
    first = worth(c)
    reach = min(max(accuracy, 5.0), 60.0 if old else 14.0)
    wide = reach > 14
    if not wide and shores(w, c, likely, old=old) < .35:  # the map's water is not the photo's
        return None
    best, dear = (first, 0.0, c), .004 * min(1, 14 / reach)
    for step, r in ((reach / 5, reach), (reach / 15, reach / 6), (.8, 2.4)) if wide else ((2.0, reach), (.8, 1.7)):
        x0, z0 = best[2].x, best[2].z
        t = np.arange(-math.floor(r / step + 1e-6), math.floor(r / step + 1e-6) + 1) * step
        for dx in t:
            for dz in t:
                q = put(x0 + dx, z0 + dz)
                if math.hypot(q.x - at[0], q.z - at[1]) > (1.2 if wide else 1.6) * reach or abs(q.y - c.y) > (reach / 2 if wide else 3):
                    continue
                away = math.hypot(q.x - c.x, q.z - c.z)
                v = worth(q) - dear * away
                if v > best[0]:
                    best = (v, away, q)
    if best[0] < first + .03 or best[0] < .35:
        return None
    log(f"  the water shows where the photo has it {best[1]:.1f} m away ({max(first, 0):.0%} to {best[0]:.0%})")
    return best[2]


def on_road(w, c: Camera, likely: np.ndarray, at: tuple[float, float], accuracy: float, log=print) -> Camera | None:
    """The same with a road: the spot from which the map's road lies where the photo has one. People stop on roads, a phone's
    reading is five metres out, and a road is four metres wide."""
    import shapely
    from dataclasses import replace

    from .unfold import ground
    roads = [s for s in w.data["near"].get("segment", []) if s.props.get("subtype") == "road" and s.props.get("class") in surface.CARRIAGE and not surface.raised(s)]
    reach = min(max(accuracy, 5.0), 12.0)
    roads = [s for s in roads if s.geom.distance(shapely.Point(c.x, c.z)) < 60]
    if not roads:
        return None
    across = 200
    h = max(4, round(across * likely.shape[0] / likely.shape[1]))
    v = np.stack([cv2.resize(likely[..., i], (across, h), interpolation=cv2.INTER_AREA) for i in range(likely.shape[2])], -1)
    k = v.argmax(-1)
    road = (k == parts.ROAD) & (v[..., parts.ROAD] > .4)
    not_road = np.isin(k, [parts.GRASS, parts.BUSH, parts.TREE, parts.HOUSE, parts.ROCK, parts.SAND, parts.WATER])
    if road.mean() < .012 or not_road.mean() < .03:
        return None
    r, q = np.nonzero(road | not_road)
    s = replace(c.scaled(across), k1=0.0)
    s.cy, s.height = s.cy * h / s.height, h
    px = np.column_stack([q + .5, r + .5])
    near = ground(w, s, px, 120.0)
    ok = (near > 1 / 60) & (near < 1 / 2)
    if (ok & road[r, q]).sum() < 60:
        return None
    r, q, px, near = r[ok], q[ok], px[ok], near[ok]
    R = s.rays(px)
    P = s.position + R * (1 / near / (R @ -s.rotation()[:, 2]))[:, None]
    here = road[r, q]
    laid = shapely.union_all([f.geom.buffer(surface.width_of(f) / 2) for f in roads])
    shapely.prepare(laid)

    def alike(dx, dz):
        there = shapely.contains_xy(laid, P[:, 0] + dx, P[:, 2] + dz)
        return float((here & there).sum() / max(1, (here | there).sum()))
    first = alike(0, 0)
    best = first, 0.0, 0.0, 0.0
    for dx in np.arange(-reach, reach + .1, .5):
        for dz in np.arange(-reach, reach + .1, .5):
            away = math.hypot(dx, dz)
            if away > reach or math.hypot(c.x + dx - at[0], c.z + dz - at[1]) > 1.6 * reach:
                continue
            got = alike(dx, dz) - .006 * away
            if got > best[0]:
                best = got, dx, dz, away
    if best[0] < max(first + .08, .4):
        return None
    log(f"  the road lies where the photo has it {best[3]:.1f} m away ({first:.0%} to {best[0]:.0%})")
    x, z = c.x + best[1], c.z + best[2]
    return replace(c, x=x, z=z, y=w.footing(x, z) + c.y - w.footing(c.x, c.z))
