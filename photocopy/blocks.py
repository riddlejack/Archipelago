"""Rock breaks along planes. A survey knows a wall by a point every metre or two, and what is drawn between them flows like wax; but such a wall is made of
blocks, parted by its beds and by two sets of joints across them, and each block ends in one flat face. So all that was measured of a block is taken together for
one plane, turned toward the rock's own planes where it nearly lies in one, and the points of the mesh are moved onto the plane of their block.

viewer/src/hew.ts cuts the same blocks finer as the eye comes near, so whoever changes how they are laid out here has to change it there."""

from __future__ import annotations

import numpy as np
from . import nd as ndimage

from . import surface

MOST = 2.4  # metres that a point is moved
DOWN = .5  # how far a face may look down, of 1


def chaos(i, j) -> np.ndarray:
    """A number from 0 to 1 for two whole ones, the same as in the viewer."""
    u = lambda q: np.asarray(q, np.int64).astype(np.uint32)
    with np.errstate(over="ignore"):
        h = (u(i) ^ np.uint32(0x5bf03635)) * np.uint32(0x27d4eb2d) ^ (u(j) + np.uint32(0x165667b1)) * np.uint32(0x9e3779b1)
        k = (h ^ h >> np.uint32(15)) * np.uint32(0x2c1b3c6d)
    return (k ^ k >> np.uint32(13)) / 4294967296.


_LATTICE = (chaos(np.arange(32**3), 77) * 2 - 1).reshape(32, 32, 32)


def wave(x, y, z) -> np.ndarray:
    """Smooth random numbers in space, about -1 to 1."""
    q = [np.floor(a).astype(np.int64) for a in (x, y, z)]
    f = [(a - i) for a, i in zip((x, y, z), q)]
    a, b, c = (t * t * (3 - 2 * t) for t in f)
    at = lambda i, j, k: _LATTICE[q[0] + i & 31, q[1] + j & 31, q[2] + k & 31]
    line = lambda j, k: at(0, j, k) + (at(1, j, k) - at(0, j, k)) * a
    flat = lambda k: line(0, k) + (line(1, k) - line(0, k)) * b
    return flat(0) + (flat(1) - flat(0)) * c


def _cut(x, size: float, salt):
    """A line cut into pieces about `size` long, none like the next: which one a place is in, metres to its two ends, and the one across the nearer end."""
    end = lambda i: (i + .38 * (2 * chaos(i, salt) - 1)) * size
    i = np.floor(x / size).astype(np.int64)
    i = i - (x < end(i)) + (x >= end(i + 1))
    lo, hi = x - end(i), end(i + 1) - x
    return i, lo, hi, np.where(lo < hi, i - 1, i + 1)


class Blocks:
    """`lie`: which way the top of a bed looks where beds stand on end, else `level`: how they dip where they lie nearly flat, else neither."""

    def __init__(self, lie=None, level=None):
        b = np.array((level[0], 1., level[1]) if level is not None else lie if lie is not None else (.36, .42, .833), float)
        h = 0 if level is not None else float(np.hypot(b[0], b[2]))
        a = np.array((-b[2] / h, 0, b[0] / h) if h else (.83, 0, .56))
        self.level, self.axes = level is not None, (a, np.cross(b, a) if h else np.array((-a[2], 0, a[0])), b)
        self.size = (20, 20, 8) if self.level else (9, 40, 4.6) if lie is not None else (15, 19, 8.5)

    def at(self, p: np.ndarray):
        """The block each point is in, metres to its nearest side, the one across that, and the beds the two are of."""
        w = .35 * wave(*(p.T / 23))
        A, U, B = (p @ q + s * w for q, s in zip(self.axes, (2, 2, 1)))
        a, u, b = self.size
        pack, column = (lambda k: _cut(A, a, k * 5 + 1)), (lambda i, k: _cut(U, u, k * 5 + 2 + i * 131))
        name = lambda i, j, k: ((i & 65535) * 65536 + (j & 65535)) * 65536 + (k & 65535)
        k, k0, k1, kn = _cut(B, b, 11)
        i, i0, i1, im = pack(k)
        j, j0, j1, jn = column(i, k)
        di, dj, dk = np.minimum(i0, i1), np.minimum(j0, j1), np.minimum(k0, k1)
        d = np.minimum(np.minimum(di, dj), dk)
        m = pack(kn)[0]
        over = np.where(d == dk, name(m, column(m, kn)[0], kn), np.where(d == di, name(im, column(im, k)[0], k), name(i, jn, k)))
        return name(i, j, k), d, over

    def planes(self, own: np.ndarray, p: np.ndarray, n: np.ndarray):
        """The blocks there are, and a point and a direction for each one's face."""
        ids, who, many = np.unique(own, return_inverse=True, return_counts=True)
        c, m = (np.stack([np.bincount(who, q[:, e], len(ids)) for e in range(3)], 1) for q in (p, n))
        c /= many[:, None]
        if self.level:
            m[:, 1] = 0
        m /= np.maximum(np.linalg.norm(m, axis=1, keepdims=True), 1e-6)
        lies = np.stack([m @ q for q in self.axes], 1)
        best = np.abs(lies).argmax(1)
        d = lies[np.arange(len(ids)), best]
        t = np.clip((np.abs(d) - .72) / .2, 0, 1)
        salt = ids % 65521
        m = m + np.stack(self.axes)[best] * (1.6 * t * t * (3 - 2 * t) * np.sign(d))[:, None] + (.12 if self.level else .24) * np.stack([(chaos(salt, 40 + e) - .5) * (not (self.level and e == 1)) for e in range(3)], 1)
        # (blocks in level courses are square to each other: turned about more than that, a low sun lit one and left the next in the dark like a chessboard)
        m /= np.linalg.norm(m, axis=1, keepdims=True)
        # each stands a little before or behind the next; and where beds lie flat, the whole of a hard one stands out over the weak one under it
        off = 1.1 * (chaos(salt, 9) - .5) if not self.level else 1.1 * (chaos(salt, 9) - .5) + 1.6 * (chaos(ids & 65535, 21) - .5)
        off[many < 3] = np.nan
        return ids, c, m, off


def crags(w) -> None:
    """Bare rock that leans too little to be a cliff, such as the rocks of a shore: a survey from the air has it as a smooth loaf. It is cut into the same blocks
    as the walls beside it, each with its own slanting face, by no more than what the survey can have missed."""
    if w.data.get("column") or w.data.get("stone") or not w.data.get("ocean"):
        return
    beds, kind = w.fact("beds"), w.fact("rock")
    if not beds and not (kind and kind.value in ("granite", "gneiss")):
        return
    g, h, cls = w.grids[0], w.ground[0], w.data["classes"][0]
    k, native = len(cls) // g.n, float(np.median(w.data["native"][0]))
    rock = (cls == surface.ROCK).reshape(g.n, k, g.n, k).mean((1, 3)) > .5
    bed = (cls == surface.BED).reshape(g.n, k, g.n, k).mean((1, 3)) > .5  # (a rock goes on under water, where the map has it as the bottom of the sea)
    rock |= bed & (np.hypot(*np.gradient(ndimage.gaussian_filter(h, 1.2 / g.cell), g.cell)) > .5) & (ndimage.distance_transform_edt(~rock) * g.cell < 6)
    houses = surface.rasterize([(f.geom, 1) for f in w.data["near"].get("building", [])], g) > 0
    x, z = g.centres()
    f = ndimage.gaussian_filter(h, max(1.2, .7 * native) / g.cell)
    gz, gx = np.gradient(f, g.cell)
    slope, ramp = np.hypot(gx, gz), lambda q, a, b: np.clip((q - a) / (b - a), 0, 1)
    much = ramp(ndimage.distance_transform_edt(rock) * g.cell, .5, 3) * ramp(ndimage.distance_transform_edt(~houses) * g.cell, 3, 6) * ramp(slope, .12, .35) * ramp(np.hypot(x, z), 6, 14)
    # a skerry hardly slopes at all, and is no bank of sand for that: low humps, with clefts between them
    sea = -w.origin_elevation
    far = ndimage.distance_transform_edt(h > sea) * g.cell
    low = ramp(ndimage.distance_transform_edt(rock) * g.cell, .5, 3) * ramp(ndimage.distance_transform_edt(~houses) * g.cell, 3, 6) * ramp(np.hypot(x, z), 6, 14) * ramp(far, 45, 25) * ramp(h - sea, 7, 4) * (h > sea - 1.5)
    much = np.maximum(much, .6 * low)
    on = np.nonzero(much > 0)
    if len(on[0]) * g.cell**2 < 40:
        return
    p = np.column_stack([x[on], f[on], z[on]]).astype(float)
    n = np.column_stack([-gx[on], np.ones(len(on[0])), -gz[on]])
    n /= np.linalg.norm(n, axis=1, keepdims=True)
    b = Blocks(lies(beds))
    if b.size == (9, 40, 4.6):  # (long slabs are for walls; laid over a hillside they comb it)
        b.size = (13, 17, 4.6)
    out = np.zeros(len(p))
    for part, most, step, fin in ((1, min(.6 + .8 * native, 2.2), .6, 2.4), (2.6, min(.5 + .7 * native, 1.5), 1.3, 1.1)):  # (the small ones make its crest a saw)
        own, d, over = b.at(p * part + 500 * (part - 1))
        ids, c, m, off = b.planes(own, p, n)
        if beds:  # beds on end wear each at its own pace: the hard ones stand out as fins, all along
            off = off + fin / step * (chaos(ids & 65535, 33) - .5)

        def to(id):
            i = np.minimum(np.searchsorted(ids, id), len(ids) - 1)
            t = np.clip(((c[i] - p) * m[i]).sum(1) / np.maximum(m[i, 1], .35), -most, most) + off[i] * step
            return np.where((ids[i] == id) & np.isfinite(t), t, 0)
        t = .5 * (1 - np.clip(d / part / (.5 * g.cell), 0, 1))
        out += to(own) * (1 - t) + to(over) * t
    lift = np.zeros_like(h)
    out *= much[on]
    lift[on] = np.where(low[on] > 0, np.maximum(out, -.7 * np.maximum(f[on] - sea, .3)), out)  # (what stands out of the water still does)
    w.ground[0] = (h + lift).astype(h.dtype)
    w.note("broken rock", "invented", "", f"{len(on[0]) * g.cell**2:,.0f} m2 of bare rock by the sea cut into blocks along its beds and joints, within what a survey with a point every {native:.1f} m can miss")


def lies(beds):
    """Which way the top of its beds looks, told as how steeply they dip and toward which bearing."""
    if not beds:
        return None
    d, t = np.radians(beds.value[0]), np.radians(beds.value[1])
    return float(np.sin(d) * np.sin(t)), float(np.cos(d)), float(-np.sin(d) * np.cos(t))


def set_out(tiles: list, lie=None, level=None, room=None) -> list:
    """Moves the points of a cliff's tiles (points, normals, colours, sky and bareness, quads) onto the faces of its blocks, by as much of the way as there is `room` for, from 0 to 1 at x and z."""
    if not tiles:
        return tiles
    P, N = (np.vstack([q[k] for q in tiles]).astype(float) for k in (0, 1))
    first = np.cumsum([0] + [len(q[0]) for q in tiles])
    cell = np.concatenate([np.full(len(q[0]), np.median(np.linalg.norm(q[0][q[4][:, 0]] - q[0][q[4][:, 1]], axis=1))) for q in tiles])
    b = Blocks(lie, level)
    own, d, over = b.at(P)
    ids, c, m, off = b.planes(own, P, N)
    D = _looks(P, N)
    if b.level:
        D[:, 1] = 0
        D /= np.maximum(np.linalg.norm(D, axis=1, keepdims=True), 1e-6)

    def to(id):
        k = np.minimum(np.searchsorted(ids, id), len(ids) - 1)
        t = np.clip(((c[k] - P) * m[k]).sum(1) / np.maximum((D * m[k]).sum(1), .45), -MOST, MOST) + off[k]
        return np.where((ids[k] == id) & np.isfinite(t), t, 0)
    ramp = lambda x, lo, hi: (lambda t: t * t * (3 - 2 * t))(np.clip((x - lo) / (hi - lo), 0, 1))
    t = .5 * (1 - ramp(d, 0, np.maximum(.35, .7 * cell)))
    # (what lies back is worn, things stand on it, and a brink is where it was measured)
    much = ramp(N[:, 1], .74, .44) if b.level else ramp(N[:, 1], .95, .75)
    much = much * ramp((N * D).sum(1), .15, .7) * ramp(_from_rim(tiles, P, first), 0, 5)
    if room is not None:
        much = much * room(P[:, 0], P[:, 2])
    move = (to(own) * (1 - t) + to(over) * t) * much
    Q = np.vstack([q[4] + o for q, o in zip(tiles, first)])
    new = P + D * move[:, None]
    # none is pulled so far past the next that its square lies on its back
    face = lambda p: np.cross(p[Q[:, 2]] - p[Q[:, 0]], p[Q[:, 3]] - p[Q[:, 1]])
    was = face(P)
    for _ in range(5):
        now = face(new)
        bad = (was * now).sum(1) < .1 * np.linalg.norm(was, axis=1) * np.linalg.norm(now, axis=1)
        if not bad.any():
            break
        soft = np.ones(len(P))
        soft[Q[bad]] = .5
        move = move * _shared(P, soft, np.minimum)
        new = P + D * move[:, None]
    now = face(new)
    if not b.level:  # rock on end breaks off below at a slant: a flat underside metres deep, that no light reaches, is a black patch stuck to the wall
        turn = np.sign((np.stack([np.bincount(Q.ravel(), np.repeat(was[:, e], 4), len(P)) for e in range(3)], 1) * N).sum(1).mean()) or 1
        a, z = np.vstack([Q, Q[:, ::-1]]).ravel(), np.vstack([np.roll(Q, 1, 1), np.roll(Q[:, ::-1], 1, 1)]).ravel()
        many = np.maximum(_shared(P, np.bincount(a, minlength=len(P)).astype(float), np.add), 1)
        looks = lambda q: q[:, 1] * turn / np.maximum(np.linalg.norm(q, axis=1), 1e-9)
        for _ in range(24):
            hung = (looks(now) < -DOWN) & (looks(was) > -.2)
            if not hung.any():
                break
            on = np.zeros(len(P))
            on[Q[hung]] = 1
            on = _shared(P, on, np.maximum) > 0
            mean = _shared(P, np.bincount(a, move[z], len(P)), np.add) / many
            move = np.where(on, mean, move)
            new = P + D * move[:, None]
            now = face(new)
    sum_ = np.stack([np.bincount(Q.ravel(), np.repeat(now[:, e], 4), len(P)) for e in range(3)], 1)
    sum_ = _shared(P, sum_, np.add)
    n = sum_ / np.maximum(np.linalg.norm(sum_, axis=1, keepdims=True), 1e-9)
    n *= np.sign((n * N).sum(1).mean()) or 1
    k = np.clip(np.abs(move) * 4, 0, 1)[:, None]
    n = N * (1 - k) + n * k
    n /= np.maximum(np.linalg.norm(n, axis=1, keepdims=True), 1e-6)
    return [(new[a:z].astype(q[0].dtype), n[a:z].astype(q[1].dtype), *q[2:]) for q, a, z in zip(tiles, first, first[1:])]


def _names(p: np.ndarray, size: float) -> np.ndarray:
    return ((np.floor(p[:, 0] / size).astype(np.int64) & 0x1fffff) << 42) | ((np.floor(p[:, 1] / size).astype(np.int64) & 0x1fffff) << 21) | (np.floor(p[:, 2] / size).astype(np.int64) & 0x1fffff)


def _shared(P: np.ndarray, v: np.ndarray, how) -> np.ndarray:
    """`v` for points that tiles have in common, made one: each tile rounds its own in its own way, so two that lie within a centimetre are the same."""
    q = P + .0037
    _, who = np.unique(_names(q, .02), return_inverse=True)
    out = np.full((who.max() + 1, *v.shape[1:]), np.inf if how is np.minimum else 0.)
    how.at(out, who, v)
    return out[who]


def _looks(P: np.ndarray, N: np.ndarray, wide: float = 4.) -> np.ndarray:
    """Which way the rock about each point looks, all its bumps taken together, so that points side by side are moved alike."""
    ids, who = np.unique(_names(P + wide / 2, wide), return_inverse=True)
    s = np.stack([np.bincount(who, N[:, e], len(ids)) for e in range(3)], 1)
    s /= np.maximum(np.linalg.norm(s, axis=1, keepdims=True), 1e-6)
    out, i = np.zeros_like(P), np.floor(P / wide)
    f = P / wide - i
    for e in range(8):
        c = np.array((e & 1, e >> 1 & 1, e >> 2))
        id = _names((i + c) * wide + wide / 2, wide)
        k = np.minimum(np.searchsorted(ids, id), len(ids) - 1)
        out += np.where((ids[k] == id)[:, None], s[k], 0) * np.prod(np.where(c, f, 1 - f), 1)[:, None]
    return out / np.maximum(np.linalg.norm(out, axis=1, keepdims=True), 1e-6)


def _from_rim(tiles: list, P: np.ndarray, first: np.ndarray, reach: float = 5.) -> np.ndarray:
    """Metres from each point to where the rock ends, as far as `reach`: an edge that only one square has."""
    from scipy.spatial import cKDTree
    _, who = np.unique(_names(P + .0037, .02), return_inverse=True)
    Q = np.vstack([q[4] + o for q, o in zip(tiles, first)])
    a, b = Q.ravel(), np.roll(Q, -1, 1).ravel()
    lo, hi = np.minimum(who[a], who[b]).astype(np.int64), np.maximum(who[a], who[b]).astype(np.int64)
    _, back, many = np.unique(lo * (who.max() + 1) + hi, return_inverse=True, return_counts=True)
    ends = np.unique(np.concatenate([a[many[back] == 1], b[many[back] == 1]]))
    if not len(ends):
        return np.full(len(P), reach)
    return cKDTree(P[ends]).query(P, distance_upper_bound=reach)[0].clip(max=reach)
