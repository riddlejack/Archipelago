"""Roofs: a building's shape as a few solid blocks, each an outline under one to four planes.

Where the laser flew, the footprint is cut along its own axes until every piece is explained by one simple roof: flat,
one slope, a gable or a hip. What stands on top (stair heads, plant, water tanks) becomes boxes of its own. Elsewhere
the same blocks come from the building's tags, size and region. Straight cuts and true planes are what keep edges crisp;
following the scan point by point gives a melted roof.

Blocks may overlap: the wing of an L runs on into the main roof, and whichever is higher shows.
"""

from __future__ import annotations

import math
from dataclasses import dataclass, field

import numpy as np
import shapely
from . import nd as ndimage

FLAT, SHED, GABLE, HIP, MANSARD = range(5)


@dataclass
class Block:
    poly: object  # outline, x east and z south
    planes: list  # (a, b, c): y = a x + b z + c, and the roof is the lowest of them
    kind: int = FLAT
    extra: bool = False  # something standing on the roof, not the building itself
    round: bool = False

    def top(self, x, z):
        x, z = np.asarray(x, float), np.asarray(z, float)
        return np.min([a * x + b * z + c for a, b, c in self.planes], axis=0)


@dataclass
class Shape:
    blocks: list = field(default_factory=list)
    measured: bool = False


def rings(poly) -> list[np.ndarray]:
    """Outer ring anticlockwise and holes clockwise seen from above (x east, z south), open."""
    p = shapely.geometry.polygon.orient(poly, -1.0)
    return [np.asarray(p.exterior.coords)[:-1, :2]] + [np.asarray(h.coords)[:-1, :2] for h in p.interiors]


def principal(poly) -> tuple[float, float, float]:
    """Bearing (radians, in x-z), length and width of the footprint, along the way most of its walls run."""
    xy = np.asarray(poly.exterior.coords)[:, :2]
    d = np.diff(xy, axis=0)
    l = np.hypot(d[:, 0], d[:, 1])
    a = np.arctan2(d[:, 1], d[:, 0])
    s, c = (l**2 * np.sin(4 * a)).sum(), (l**2 * np.cos(4 * a)).sum()
    ang = math.atan2(s, c) / 4
    u, v = _uv(xy, ang)
    L, W = np.ptp(u), np.ptp(v)
    return (ang, L, W) if L >= W else (ang + math.pi / 2, W, L)


def _uv(p, ang):
    c, s = math.cos(ang), math.sin(ang)
    return p[:, 0] * c + p[:, 1] * s, -p[:, 0] * s + p[:, 1] * c


def _box(u0, v0, u1, v1, ang):
    c, s = math.cos(ang), math.sin(ang)
    return shapely.Polygon([(u * c - v * s, u * s + v * c) for u, v in ((u0, v0), (u1, v0), (u1, v1), (u0, v1))])


def _meet(a, b):
    """What two outlines share. Where they are the same rectangle but for the last digit GEOS can answer with a point: then to the micron."""
    out = a.intersection(b)
    return out if out.area > 0 else shapely.intersection(a, b, grid_size=1e-6)


def _plane(pu, pv, k, ang):
    """A plane given in the turned frame, as world coefficients."""
    c, s = math.cos(ang), math.sin(ang)
    return (pu * c - pv * s, pu * s + pv * c, k)


def _parts(g, least=0.6):
    return [p for p in getattr(g, "geoms", [g]) if p.geom_type == "Polygon" and p.area > least]


# ------------------------------------------------------------------------------------------------ measured roofs

def _mid(r):
    k = len(r) // 2
    return float(np.partition(r, k)[k])


def _line(x, y):
    """y = a - s x, twice, the second time without what the first could not explain."""
    k = np.ones(len(x), bool)
    s = a = 0.0
    for _ in range(3):
        xx, yy = x[k], y[k]
        mx, my = xx.mean(), yy.mean()
        q = ((xx - mx) ** 2).sum()
        s = -((xx - mx) * (yy - my)).sum() / max(q, 1e-6)
        a = my + s * mx
        r = np.abs(y - (a - s * x))
        k = r < max(0.3, 1.5 * _mid(r))
        if k.sum() < 6:
            break
    return a, s


def _cost(r):
    return float(np.minimum(np.abs(r), 1.2).mean())


def _primitive(u, v, y, box):
    """The simplest roof that explains these points: (cost, kind, [(pu, pv, k)...])."""
    u0, v0, u1, v1 = box
    m = _mid(y)
    near = np.abs(y - m) < 1.0
    m = float(np.median(y[near])) if near.sum() > 5 else m
    best = (_cost(y - m), FLAT, [(0, 0, m)])
    if best[0] < 0.10 or len(y) < 14:
        return best
    score = best[0] * 0.80 - 0.05

    def offer(c, kind, planes):
        nonlocal best, score
        if c < score:
            best, score = (c, kind, planes), c
    k = np.ones(len(y), bool)
    A = np.column_stack([u, v, np.ones_like(u)])
    for _ in range(3):
        p, *_ = np.linalg.lstsq(A[k], y[k], rcond=None)
        r = np.abs(y - A @ p)
        k = r < max(0.3, 1.5 * _mid(r))
        if k.sum() < 8:
            break
    if 0.04 < (steep := math.hypot(p[0], p[1])) < 1.6:
        # (carpenters lay a roof along the walls: one that falls askew has to explain a good deal more)
        askew = min(abs(p[0]), abs(p[1])) / steep > .12
        for i in (0, 1) if askew else ():
            q = np.polyfit((u, v)[i][k], y[k], 1)
            if 0.04 < abs(q[0]) < 1.6:
                offer(_cost(y - np.polyval(q, (u, v)[i])) + 0.02, SHED, [(q[0], 0, q[1]) if i == 0 else (0, q[0], q[1])])
        offer(_cost(y - A @ p) + (0.10 if askew else 0.02), SHED, [tuple(p)])
    for axis, (w, w0, w1) in enumerate(((v, v0, v1), (u, u0, u1))):
        W = w1 - w0
        if W < 3:
            continue
        for f in (0.5, 0.38, 0.62, 0.27, 0.73):
            r0 = w0 + W * f
            a, s = _line(np.abs(w - r0), y)
            if not 0.12 < s < 1.9:
                continue
            c = _cost(y - (a - s * np.abs(w - r0))) + 0.03 + 0.03 * abs(f - 0.5)
            g = [(0, -s, a + s * r0), (0, s, a - s * r0)] if axis == 0 else [(-s, 0, a + s * r0), (s, 0, a - s * r0)]
            offer(c, GABLE, g)
    d = np.minimum(np.minimum(u - u0, u1 - u), np.minimum(v - v0, v1 - v))
    e, s = _line(d, y)
    if -1.9 < s < -0.12:
        s = -s
        offer(_cost(y - (e + s * d)) + 0.04, HIP, [(s, 0, e - s * u0), (-s, 0, e + s * u1), (0, s, e - s * v0), (0, -s, e + s * v1)])
    return best


def _cuts(x, y, x0, x1, least):
    """Where to cut across x so that heights on each side vary least: best few places with what each gains."""
    o = np.argsort(x)
    xs, ys = x[o], y[o]
    n = len(xs)
    c, c2 = np.cumsum(ys), np.cumsum(ys**2)
    i = np.arange(1, n)
    left = c2[:-1] - c[:-1] ** 2 / i
    right = (c2[-1] - c2[:-1]) - (c[-1] - c[:-1]) ** 2 / (n - i)
    whole = c2[-1] - c[-1] ** 2 / n
    at = (xs[1:] + xs[:-1]) / 2
    ok = (at > x0 + least) & (at < x1 - least) & (i > 8) & (n - i > 8) & (np.diff(xs) > 1e-3)
    gain = np.where(ok, whole - left - right, -1)
    out = []
    for _ in range(2):
        j = int(gain.argmax()) if len(gain) else -1
        if j < 0 or gain[j] <= 0:
            break
        out.append((gain[j] / n, float(at[j])))
        gain[np.abs(at - at[j]) < 2.5] = -1
    return out


def _tree(u, v, y, box, corners, depth, out, budget):
    """Cut a piece in two until each half is one simple roof."""
    c, kind, planes = _primitive(u, v, y, box)
    u0, v0, u1, v1 = box
    if c < 0.16 or depth == 0 or len(y) < 40 or budget[0] <= 0:
        out.append((box, kind, planes))
        return
    tries = [(0, at) for _, at in _cuts(u, y, u0, u1, 1.8)] + [(1, at) for _, at in _cuts(v, y, v0, v1, 1.8)]
    for cu, cv in corners:
        if u0 + 1.8 < cu < u1 - 1.8:
            tries.append((0, cu))
        if v0 + 1.8 < cv < v1 - 1.8:
            tries.append((1, cv))
    best = None
    for axis, at in tries[:12]:
        m = (u if axis == 0 else v) < at
        n = m.sum()
        if n < 9 or len(y) - n < 9:
            continue
        b1, b2 = ((u0, v0, at, v1), (at, v0, u1, v1)) if axis == 0 else ((u0, v0, u1, at), (u0, at, u1, v1))
        q = (_primitive(u[m], v[m], y[m], b1)[0] * n + _primitive(u[~m], v[~m], y[~m], b2)[0] * (len(y) - n)) / len(y)
        if best is None or q < best[0]:
            best = (q, m, b1, b2)
    if best is None or best[0] > c - max(0.035, 0.10 * c):
        out.append((box, kind, planes))
        return
    budget[0] -= 1
    _, m, b1, b2 = best
    _tree(u[m], v[m], y[m], b1, corners, depth - 1, out, budget)
    _tree(u[~m], v[~m], y[~m], b2, corners, depth - 1, out, budget)


def measured(poly, x, z, y, cell: float, floor: float) -> list[Block]:
    """Blocks from laser heights y at x, z inside the footprint. `floor` is the ground."""
    ang, _, _ = principal(poly)
    u, v = _uv(np.column_stack([x, z]), ang)
    ring = np.asarray(poly.exterior.coords)[:, :2]
    ru, rv = _uv(ring, ang)
    box = (ru.min(), rv.min(), ru.max(), rv.max())
    # inward corners are where one wing meets the next
    p, q = np.diff(np.vstack([ring[-2], ring]), axis=0), np.diff(np.vstack([ring, ring[1]]), axis=0)
    turn = p[:, 0] * q[:, 1] - p[:, 1] * q[:, 0]
    inward = turn * (1 if shapely.is_ccw(poly.exterior) else -1) < -0.5
    corners = list({(round(a, 1), round(b, 1)) for a, b in zip(ru[inward], rv[inward])})[:6]
    pick = np.arange(len(y)) if len(y) < 420 else np.random.default_rng(1).choice(len(y), 420, replace=False)
    out: list = []
    _tree(u[pick], v[pick], y[pick].astype(float), box, corners, 5, out, [9])
    if corners and poly.area > 90 and abs((way := wings(poly))[0] - ang) < 1e-3:  # or, wing by wing as the walls stand: greedy cuts lose their way in a house with many
        U, V, Y = u[pick], v[pick], y[pick].astype(float)
        dear = lambda parts: sum(_cost(Y[k] - np.min([a * U[k] + b * V[k] + c for a, b, c in planes], 0)) * k.sum() for (u0, v0, u1, v1), _, planes in parts
                                 if (k := (U >= u0) & (U <= u1) & (V >= v0) & (V <= v1)).any())
        hall, taken = [], np.zeros(len(Y), bool)
        for q in way[1]:
            k = (U >= q[0]) & (U <= q[2]) & (V >= q[1]) & (V <= q[3]) & ~taken
            taken |= k
            if k.sum() > 13 and min(q[2] - q[0], q[3] - q[1]) > 2:
                hall.append((q, *_primitive(U[k], V[k], Y[k], q)[1:]))
        if len(hall) > 1 and taken.sum() > .9 * len(Y) and sum((q[2] - q[0]) * (q[3] - q[1]) for q, *_ in hall) > .93 * poly.area and dear(hall) < dear(out) + .02 * len(Y):
            out = hall
    out = _join(out)
    blocks = []
    for pieces, kind, planes in out:
        for b in _parts(shapely.unary_union([_box(*q, ang).buffer(0.01, join_style="mitre") for q in pieces]).intersection(poly)):
            W = [_plane(*k, ang) for k in planes]
            lo = min(a * px + c * pz + k for a, c, k in W for px, pz in np.asarray(b.exterior.coords)[:, :2])
            if kind != FLAT and lo < floor + 1.8:  # a slope that dives into the ground was no roof
                c = b.centroid
                W, kind = [(0, 0, max(floor + 2.2, float(np.min([a * c.x + d * c.y + k for a, d, k in W]))))], FLAT
            blocks.append(Block(b.simplify(0.05), W, kind))
    blocks = [_two_sided(b, x, z, y) for b in _whole(_hipped(_crested(blocks, x, z, y), x, z, y), x, z, y)]
    return blocks + _standing(blocks, x, z, y, u, v, ang, cell)


def _two_sided(b: Block, x, z, y, far: float = 1.6) -> Block:
    """A single slope that climbs on over a half of the house that the laser saw nothing of (a tree, a black roof, a gap between two flights) is one side of an ordinary roof: its ridge is where
    the last of it was seen, and the other side falls again. Carried on to the far wall, such a slope stood four metres too high over Delft's market, with a blank wall to the square."""
    if b.kind != SHED or len(b.planes) != 1:
        return b
    a, c, k = b.planes[0]
    if (steep := math.hypot(a, c)) < .3:
        return b
    on = shapely.contains_xy(b.poly, x, z) & (np.abs(y - (a * x + c * z + k)) < .7)  # (a return or two from the far eaves are no part of it)
    if on.sum() < 6:
        return b
    up = np.array([a, c]) / steep
    seen, whole = np.column_stack([x, z])[on] @ up, np.asarray(b.poly.exterior.coords)[:, :2] @ up
    ridge, end = float(seen.max()) + .5, float(whole.max())
    if end - ridge < far or ridge - seen.min() < 1.2:
        return b
    high, low = steep * ridge + k, steep * float(whole.min()) + k
    down = min(steep, (high - low) / (end - ridge))  # (and no lower there than at its other eaves)
    return Block(b.poly, [b.planes[0], (-down * up[0], -down * up[1], high + down * ridge)], GABLE)


def _one(a, b):
    """The outline of two that lie side by side, or None if they make no single one."""
    both = a.buffer(.06, join_style="mitre").union(b.buffer(.06, join_style="mitre")).buffer(-.06, join_style="mitre")
    return both.simplify(.08) if both.geom_type == "Polygon" and not both.is_empty and not both.interiors else None


def _again(planes, x, z, y):
    """The slopes of a roof laid anew through all that the laser saw of it, each still as steep as it was: old timbers give by a hand from end to end,
    but nobody's roof is in steps for that."""
    P = np.array(planes, float)
    for _ in range(3):
        at = P[:, :1] * x + P[:, 1:2] * z + P[:, 2:]
        which = at.argmin(0)
        for i in range(len(P)):
            if (k := which == i).sum() > 4:
                P[i, 2] += float(np.median(y[k] - at[i, k]))
    return [tuple(map(float, p)) for p in P]


def _hipped(blocks: list[Block], x, z, y) -> list[Block]:
    """The slopes of one roof that straight cuts have parted: a hip roof has three or four, each lower than the others over its own side of the
    house. Where the lowest of all their planes explains what the laser saw in both parts as well as each did in its own, they are one."""
    blocks = list(blocks)
    seen = {id(b): shapely.contains_xy(b.poly, x, z) for b in blocks}
    while True:
        best = None
        for i, a in enumerate(blocks):
            for b in blocks[i + 1:]:
                if FLAT in (a.kind, b.kind) or a.poly.distance(b.poly) > .1:
                    continue
                m, n = seen[id(a)], seen[id(b)]
                if min(m.sum(), n.sum()) < 8:
                    continue
                planes = list(a.planes)
                for q in b.planes:  # (a slope that both have is one)
                    if all(math.hypot(q[0] - p[0], q[1] - p[1]) > .12 for p in planes):
                        planes.append(q)
                kind = HIP if len(planes) > 2 else GABLE if len(planes) > 1 else SHED
                same = len(planes) == max(len(a.planes), len(b.planes))  # nothing but one roof's own slopes, a hand higher here than there
                c = Block(a.poly, _again(planes, x[m | n], z[m | n], y[m | n]) if same else planes, kind)
                worse = [_cost(y[k] - c.top(x[k], z[k])) - _cost(y[k] - own.top(x[k], z[k])) for own, k in ((a, m), (b, n))]
                if max(worse) < (.16 if same else .07) and (best is None or sum(worse) < best[0]) and (whole := _one(a.poly, b.poly)) is not None:
                    best = (sum(worse), a, b, Block(whole, c.planes, c.kind), m | n)
        if best is None:
            return blocks
        _, a, b, c, m = best
        blocks = [q for q in blocks if q is not a and q is not b] + [c]
        seen[id(c)] = m


def _crested(blocks: list[Block], x, z, y) -> list[Block]:
    """Two slopes that lean on each other, with a narrow strip left between them where the laser saw a worn ridge: one roof, with one ridge."""
    blocks = list(blocks)
    for s in sorted(blocks, key=lambda b: b.poly.area):
        c = np.asarray(s.poly.minimum_rotated_rectangle.exterior.coords)[:3]
        if s.kind not in (FLAT, SHED) or min(np.hypot(*np.diff(c, axis=0).T)) > 3.5:
            continue
        by = [b for b in blocks if b is not s and b.kind == SHED and b.poly.area > s.poly.area and b.poly.buffer(.15).intersection(s.poly.exterior).length > .7 * max(np.hypot(*np.diff(c, axis=0).T))]
        for a, b in ((a, b) for i, a in enumerate(by) for b in by[i + 1:]):
            p, q = a.planes[0], b.planes[0]
            if p[0] * q[0] + p[1] * q[1] > -.8 * math.hypot(*p[:2]) * math.hypot(*q[:2]):
                continue  # they don't face away from each other
            m = [shapely.contains_xy(k.poly, x, z) for k in (a, s, b)]
            if min(k.sum() for k in m) < 6 or (half := _one(a.poly, s.poly)) is None or (whole := _one(half, b.poly)) is None:
                continue
            every = m[0] | m[1] | m[2]
            roof = Block(whole, _again([p, q], x[every], z[every], y[every]), GABLE)
            if all(_cost(y[k] - roof.top(x[k], z[k])) < _cost(y[k] - own.top(x[k], z[k])) + more for own, k, more in zip((a, s, b), m, (.12, .3, .12))):
                blocks = [k for k in blocks if k is not a and k is not b and k is not s] + [roof]
                break
    return blocks


def _whole(blocks: list[Block], x, z, y) -> list[Block]:
    """A strip along a pitched roof that was taken for a flat one, or for one of its own, though it only carries that roof's slope on down to the
    eaves: the ridge need not lie over the middle of a house."""
    blocks = list(blocks)
    for s in sorted(blocks, key=lambda b: b.poly.area):
        c = np.asarray(s.poly.minimum_rotated_rectangle.exterior.coords)[:3] if s.kind in (FLAT, SHED) else None
        if c is None or (thin := min(np.hypot(*np.diff(c, axis=0).T))) > 4:
            continue
        m = shapely.contains_xy(s.poly, x, z)
        for g in blocks:
            if g is s or g.kind not in (GABLE, HIP) or g.poly.area < 1.4 * s.poly.area or g.poly.buffer(.15).intersection(s.poly.exterior).length < .7 * s.poly.area / thin:
                continue
            q = np.asarray(s.poly.exterior.coords)
            off = np.abs(y[m] - g.top(x[m], z[m])) if m.sum() > 5 else np.abs(s.top(q[:, 0], q[:, 1]) - g.top(q[:, 0], q[:, 1]))
            if np.median(off) < .5 and (both := _one(s.poly, g.poly)) is not None:
                blocks[next(i for i, b in enumerate(blocks) if b is g)] = Block(both, g.planes, g.kind)
                blocks = [b for b in blocks if b is not s]
                break
    return blocks


def _join(leaves):
    """Flat pieces at one level that a cut for something else has parted are one roof."""
    group = [([b], kind, planes) for b, kind, planes in leaves]
    i = 0
    while i < len(group):
        j = i + 1
        while j < len(group):
            A, B = group[i], group[j]
            if A[1] == B[1] == FLAT and abs(A[2][0][2] - B[2][0][2]) < 0.45:
                aa, ab = (sum((q[2] - q[0]) * (q[3] - q[1]) for q in g[0]) for g in (A, B))
                group[i] = (A[0] + B[0], FLAT, [(0, 0, (A[2][0][2] * aa + B[2][0][2] * ab) / (aa + ab))])
                group.pop(j)
                j = i + 1
            else:
                j += 1
        i += 1
    return group


def _standing(blocks, x, z, y, u, v, ang, cell):
    """What sticks up from flat roofs, as boxes in line with the building."""
    out = []
    top = np.full(len(x), -1e9)
    flat = np.zeros(len(x), bool)
    for b in blocks:
        m = shapely.contains_xy(b.poly, x, z)
        top[m] = b.top(x[m], z[m])
        flat[m] = b.kind == FLAT
    up = flat & (y - top > 0.9) & (y - top < 14)
    if up.sum() < 5:
        return out
    iu, iv = np.floor((u - u.min()) / cell).astype(int), np.floor((v - v.min()) / cell).astype(int)
    g = np.zeros((iv.max() + 1, iu.max() + 1), bool)
    g[iv[up], iu[up]] = True
    lab, n = ndimage.label(ndimage.binary_closing(np.pad(g, 1), iterations=1)[1:-1, 1:-1])
    at = lab[iv, iu]
    for i in range(1, min(n, 40) + 1):
        m = (at == i) & up
        if m.sum() * cell * cell < 1.8:
            continue
        a0, a1 = np.percentile(u[m], [4, 96])
        b0, b1 = np.percentile(v[m], [4, 96])
        a0, b0, a1, b1 = a0 - cell / 2, b0 - cell / 2, a1 + cell / 2, b1 + cell / 2
        if m.sum() * cell * cell < 0.45 * (a1 - a0) * (b1 - b0) or min(a1 - a0, b1 - b0) < 0.8:
            continue  # a rail, a wire or a slanting thing
        out.append(Block(_box(a0, b0, a1, b1, ang), [(0, 0, float(np.percentile(y[m], 65)))], FLAT, extra=True))
        if len(out) > 11:
            break
    return out


# ------------------------------------------------------------------------------------------------ inferred roofs

def wings(poly, most: int = 7, full: float = .86, price: float = 4) -> tuple[float, list[tuple[float, float, float, float]]]:
    """The footprint as a few rectangles in its own frame, largest first; one when nothing better fits. `most` of them, each at least so `full`; what one more must save, in m²."""
    ang, _, _ = principal(poly)
    turned = shapely.transform(poly, lambda p: np.column_stack(_uv(p, ang)))
    if not turned.is_valid:  # a footprint whose walls touch or cross once it is turned: its largest sound part
        turned = max(_parts(turned.buffer(0)), key=lambda q: q.area, default=shapely.box(*turned.bounds))
    todo, done = [turned], []
    while todo and len(todo) + len(done) < most:
        p = todo.pop()
        a, b, c, d = p.bounds
        if p.area > full * (c - a) * (d - b) or p.area < 12:
            done.append(p.bounds)
            continue
        r = np.asarray(p.exterior.coords)[:, :2]
        best = None
        for axis in (0, 1):
            for at in np.unique(np.round(r[:, axis], 1)):
                lo, hi = (a, c) if axis == 0 else (b, d)
                if not lo + 1.5 < at < hi - 1.5:
                    continue
                h = [shapely.box(a, b, at, d), shapely.box(at, b, c, d)] if axis == 0 else [shapely.box(a, b, c, at), shapely.box(a, at, c, d)]
                q = [s for k in h for s in _parts(p.intersection(k))]
                waste = sum((s.bounds[2] - s.bounds[0]) * (s.bounds[3] - s.bounds[1]) for s in q) + price * len(q)
                if best is None or waste < best[0]:
                    best = (waste, q)
        if best is None:
            done.append(p.bounds)
        else:
            todo += best[1]
    done += [p.bounds for p in todo]
    done.sort(key=lambda b: -(b[2] - b[0]) * (b[3] - b[1]))
    return ang, done


def one_hip(poly, eave: float, pitch: float, most: float) -> list[Block]:
    """One roof that falls to all four sides over an outline that is nearly a rectangle, whatever steps and corners it has; nothing for any other."""
    q = np.asarray(poly.minimum_rotated_rectangle.exterior.coords)[:, :2]
    e = q[1:3] - q[:2]
    d = e[int(np.hypot(*e.T).argmax())]
    ang = math.atan2(d[1], d[0])
    u0, v0, u1, v1 = shapely.transform(poly, lambda p: np.column_stack(_uv(p, ang))).bounds
    if poly.area < .8 * (u1 - u0) * (v1 - v0):
        return []
    s = min(pitch, 2 * most / max(min(u1 - u0, v1 - v0), 1))
    return [Block(poly, [_plane(*p, ang) for p in ((0, -s, eave + s * v1), (0, s, eave - s * v0), (-s, 0, eave + s * u1), (s, 0, eave - s * u0))], HIP)]


def inferred(poly, eave: float, kind: str, pitch: float, along: bool = True, most: float | None = None, way: tuple | None = None, few: bool = False) -> list[Block]:
    """Blocks for a roof nobody measured. `kind` is OpenStreetMap's name for it, `pitch` is rise over run, `way` where the
    ridge is to run, if a region has a habit there. `few`: great plain ranges, two or three to an outline, whatever stands out from them."""
    if kind == "flat" or poly.area < 9:
        return [Block(poly, [(0, 0, eave)], FLAT)]
    if few and len(body := _parts(poly.buffer(-2.4, join_style="mitre").buffer(2.4, join_style="mitre"), 60)):  # without its buttresses, stair towers and closets
        body = max(body, key=lambda q: q.area)
        ang, rects = wings(body.simplify(1.5), 4, .74, .05 * poly.area)
        rects = [b for i, b in enumerate(rects) if not i or min(b[2] - b[0], b[3] - b[1]) > 6 and (b[2] - b[0]) * (b[3] - b[1]) > .1 * poly.area]
    else:
        ang, rects = wings(poly)
    if poly.area < 0.6 * sum((b[2] - b[0]) * (b[3] - b[1]) for b in rects):  # no rectangles in its own frame: one roof over all of it
        q = np.asarray(poly.minimum_rotated_rectangle.exterior.coords)[:, :2]
        e = q[1:3] - q[:2]
        d = e[int(np.hypot(*e.T).argmax())]
        ang = math.atan2(d[1], d[0])
        box = shapely.transform(poly, lambda p: np.column_stack(_uv(p, ang))).bounds
        if poly.area < .45 * (box[2] - box[0]) * (box[3] - box[1]) or poly.area > 400:
            return [Block(poly, [(0, 0, eave)], FLAT)]
        rects = [box]
    out, main = [], rects[0]
    for i, (u0, v0, u1, v1) in enumerate(rects):
        L, W = u1 - u0, v1 - v0
        if i and min(L, W) < 2:
            out += [_lean(p, out, eave) for p in _parts(_meet(_box(u0, v0, u1, v1, ang), poly))]
            continue
        lies = L >= W if along else L < W  # does the ridge run along u
        if way is not None and not i:
            lies = abs(way[0] * math.cos(ang) + way[1] * math.sin(ang)) > .707
        if i:  # a wing's ridge points at the main roof and runs on under it
            m = main
            lies = min(abs(u0 - m[2]), abs(u1 - m[0])) < min(abs(v0 - m[3]), abs(v1 - m[1]))
        span = W if lies else L
        s = pitch if most is None else min(pitch, 2 * most / max(span, 1))
        b0, inner = [u0, v0, u1, v1], []
        if i:
            reach = (main[2] - main[0] if lies else main[3] - main[1]) / 2  # to under the middle of the main roof
            for q, touch in ((0, abs(u0 - main[2]) < 1), (1, abs(v0 - main[3]) < 1), (2, abs(u1 - main[0]) < 1), (3, abs(v1 - main[1]) < 1)):
                if touch and (q % 2 == 0) == lies:
                    b0[q] += -reach if q < 2 else reach
                    inner.append(q)
        gab = [(0, -s, eave + s * v1), (0, s, eave - s * v0)] if lies else [(-s, 0, eave + s * u1), (s, 0, eave - s * u0)]
        end = [(-s, 0, eave + s * b0[2]), (s, 0, eave - s * b0[0])] if lies else [(0, -s, eave + s * b0[3]), (0, s, eave - s * b0[1])]
        if kind == "gabled":
            pl, k = gab, GABLE
        elif kind in ("hipped", "pyramidal", "dome", "round"):
            # the end of a wing under the main roof slopes too, or it would come out where that roof falls away to its own end
            pl, k = gab + (end if not i else [end[0] if q > 1 else end[1] for q in inner]), HIP
        elif kind == "skillion":
            pl, k = [(0, s * 0.4, eave - s * 0.4 * v0)], SHED
        elif kind == "mansard":
            t = 2.6
            pl = [(0, -t, eave + t * v1), (0, t, eave - t * v0), (-t, 0, eave + t * u1), (t, 0, eave - t * u0), (0, 0, eave + min(3.0, span * 0.3))]
            k = MANSARD
        else:
            pl, k = [(0, 0, eave)], FLAT
        P = [_plane(*q, ang) for q in pl]
        area = _meet(_box(*b0, ang), poly)
        out += [Block(p, P, k) for p in _parts(area)]
    # corners the rectangles missed
    left = poly.difference(shapely.unary_union([_box(*r, ang) for r in rects]).buffer(0.05))
    for p in _parts(left, .6 if few else 2):  # (one by one: the next may lean on the last)
        out.append(_lean(p, out, eave, few))
    return out


def ranges(poly, eave: float, pitch: float, deep: float = 12.0) -> list[Block]:
    """The roof of a large old house, which no single ridge could cover: along every outer wall runs a range one or two rooms deep under a ridge of
    its own, down to the street on one side and to the courtyard on the other, and what is left in the middle lies under gables in rows. Ranges meet in hips and valleys."""
    ring = np.asarray(shapely.geometry.polygon.orient(poly.simplify(.3), 1).exterior.coords)[:-1, :2]
    d = np.roll(ring, -1, 0) - ring
    L = np.hypot(*d.T)
    keep = L > .5
    ring, d, L = ring[keep], d[keep], L[keep]
    n = len(ring)
    if n < 3:
        return [Block(poly, [(0, 0, eave)], FLAT)]
    d /= L[:, None]
    into = np.column_stack([-d[:, 1], d[:, 0]])
    rise = [(pitch * into[k, 0], pitch * into[k, 1], eave - pitch * float(into[k] @ ring[k])) for k in range(n)]  # up from each wall
    bend = np.array([d[k - 1][0] * d[k][1] - d[k - 1][1] * d[k][0] for k in range(n)])  # over nought where the corner at a wall's start stands out
    courts = [np.asarray(h.coords)[:, :2] for h in poly.interiors if shapely.Polygon(h).area > 20]
    out, taken = [], []
    for k in np.flatnonzero(L > 4):
        a, wide = ring[k], deep
        for c in courts:
            u, v = (c - a) @ d[k], (c - a) @ into[k]
            if u.max() > .15 * L[k] and u.min() < .85 * L[k] and 4.5 < v.min() < 16:
                wide = min(wide if wide != deep else 16, float(v.min()))
        mid = a + d[k] * L[k] / 2
        ray = shapely.LineString([mid + into[k] * .3, mid + into[k] * 2 * deep]).intersection(poly.exterior)
        if not ray.is_empty:  # a wing no deeper than that has one ridge
            across = float(shapely.Point(mid).distance(ray))
            wide = across if across < 1.5 * wide else wide
        start, end = bend[k] > .2, bend[(k + 1) % n] > .2
        lo, hi = (0 if start else -deep / 2), L[k] + (0 if end else deep / 2)  # it runs on to under the ridge of the range it meets
        box = shapely.Polygon([a + d[k] * lo, a + d[k] * hi, a + d[k] * hi + into[k] * wide, a + d[k] * lo + into[k] * wide])
        wall = shapely.LineString([a + into[k] * .2, a + d[k] * L[k] + into[k] * .2])
        part = [q for q in _parts(box.intersection(poly), 4) if q.intersects(wall)]
        x, z, y = rise[k]
        planes = [(x, z, y), (-x, -z, 2 * eave + pitch * wide - y)] + ([rise[k - 1]] if start else []) + ([rise[(k + 1) % n]] if end else [])
        out += [Block(q, planes, HIP) for q in part]
        taken += part
    left = poly.difference(shapely.union_all(taken)) if taken else poly
    for q in _parts(left, .03):
        out += rows(q, eave, pitch * .8) if q.area > 90 else [Block(q, [(0, 0, eave)], FLAT)]
    return out


def rows(poly, eave: float, pitch: float, wide: float = 13.0) -> list[Block]:
    """One gable beside the other, with gutters between, over ground too deep for any single roof."""
    a, _, W = principal(poly)
    n = np.array([-math.sin(a), math.cos(a)])
    v = np.asarray(poly.exterior.coords)[:, :2] @ n
    lo, hi = float(v.min()), float(v.max())
    many = max(1, math.ceil((hi - lo) / wide))
    each, far, out = (hi - lo) / many, 1e4, []
    d = np.array([n[1], -n[0]])
    for i in range(many):
        b = lo + i * each
        band = shapely.Polygon([d * s + n * t for s, t in ((-far, b), (far, b), (far, b + each), (-far, b + each))])
        planes = [(pitch * n[0], pitch * n[1], eave - pitch * b), (-pitch * n[0], -pitch * n[1], eave + pitch * (b + each))]
        out += [Block(q, planes, GABLE) for q in _parts(poly.intersection(band), .03)]
    return out


def _lean(p, blocks, eave, flat: bool = False) -> Block:
    """A bit that stands out from the main block: its roof runs on down over it, where that leaves headroom, or it gets one that leans on the wall it stands against.
    A flat lid on it was a box without windows that cut through a gabled roof (Hallstatt)."""
    big = [b for b in blocks if b.kind in (GABLE, HIP)]
    if not big:
        return Block(p, [(0, 0, eave)], FLAT)
    at = np.asarray(p.exterior.coords)[:, :2].T
    lows = [float(np.min(b.top(*at))) for b in big]
    if lows[0] > eave - 1.0:
        return Block(p, big[0].planes, big[0].kind)
    if flat:  # a buttress or a stair of an abbey ends in stone
        return Block(p, [(0, 0, eave)], FLAT)
    next_ = [(float(p.boundary.intersection(b.poly.buffer(.6)).length), k) for k, b in enumerate(big)]
    for _, k in sorted(next_, reverse=True):
        if (next_[k][0] > .5 or big[k].poly.distance(p) < 2) and eave - 2.0 < lows[k] < eave + 1.5:
            return Block(p, big[k].planes, big[k].kind)
    k = min(range(len(big)), key=lambda k: big[k].poly.distance(p))
    if big[k].poly.distance(p) > 2.5 or p.area > 60:
        return Block(p, [(0, 0, eave)], FLAT)
    all_ = np.array([a * at[0] + b * at[1] + c for a, b, c in big[k].planes])
    a, b, _ = big[k].planes[int(all_.min(1).argmin())]  # the slope that would come down over it, laid flatter so that there is room below
    run = (a * at[0] + b * at[1]) / max(math.hypot(a, b), 1e-6)
    s = min(math.hypot(a, b), 2.2 / max(float(np.ptp(run)), .5)) / max(math.hypot(a, b), 1e-6)
    return Block(p, [(s * a, s * b, eave - s * float((a * at[0] + b * at[1]).max()))], SHED)


# ------------------------------------------------------------------------------------------------ cutting a roof into its planes

def facets(poly, planes) -> list[tuple[object, tuple]]:
    """The part of an outline each plane covers: where it is the lowest."""
    if poly.is_empty:
        return []
    if len(planes) == 1:
        return [(poly, planes[0])]
    x0, z0, x1, z1 = poly.bounds
    cx, cz, R = (x0 + x1) / 2, (z0 + z1) / 2, math.hypot(x1 - x0, z1 - z0) + 1
    if not poly.is_valid:  # cutting an outline that crosses itself fails
        poly = shapely.make_valid(poly)
    out = []
    for i, (a, b, c) in enumerate(planes):
        p = poly
        for j, (d, e, f) in enumerate(planes):
            if i == j:
                continue
            # a x + b z + c <= d x + e z + f
            nx, nz, k = a - d, b - e, f - c
            l = math.hypot(nx, nz)
            if l < 1e-6:
                if k < 0:
                    p = None
                    break
                continue
            nx, nz, k = nx / l, nz / l, k / l
            t = k - (nx * cx + nz * cz)
            if t >= R:
                continue
            if t <= -R:
                p = None
                break
            ox, oz = cx + nx * t, cz + nz * t
            half = shapely.Polygon([(ox - nz * R * 2, oz + nx * R * 2), (ox + nz * R * 2, oz - nx * R * 2), (ox + nz * R * 2 - nx * R * 4, oz - nx * R * 2 - nz * R * 4),
                                    (ox - nz * R * 2 - nx * R * 4, oz + nx * R * 2 - nz * R * 4)])
            p = p.intersection(half)
            if p.is_empty:
                p = None
                break
        if p is not None:
            out += [(q, planes[i]) for q in _parts(p, 0.02)]
    return out


def triangles(poly) -> np.ndarray:
    """n x 3 x 2 corners covering an outline."""
    r = np.asarray(poly.exterior.coords)[:-1, :2]
    if len(r) == 3 and not poly.interiors:
        return r[None]
    if not poly.interiors and len(r) <= 8:
        d = np.roll(r, -1, 0) - r
        e = np.roll(d, -1, 0)
        cr = d[:, 0] * e[:, 1] - d[:, 1] * e[:, 0]
        if (cr >= -1e-9).all() or (cr <= 1e-9).all():
            return np.stack([np.stack([r[0], r[i], r[i + 1]]) for i in range(1, len(r) - 1)])
    try:
        t = shapely.constrained_delaunay_triangles(poly)
    except shapely.errors.GEOSException:  # an outline that crosses itself
        return np.concatenate([np.zeros((0, 3, 2)), *(triangles(p) for p in _parts(shapely.make_valid(poly)))])
    return np.stack([np.asarray(g.exterior.coords)[:3, :2] for g in t.geoms]) if not t.is_empty else np.zeros((0, 3, 2))
