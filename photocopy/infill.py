"""Buildings nobody has drawn. In many crowded cities the map holds half of the houses or fewer, while the satellite map of
buildings (sources/heights.py) shows the rest as solid ground between the outlines and the streets. That ground is cut here
into plots the size of a house, laid the way the walls round about run and packed wall to wall as they stand there. That
something is built there, and how high, is measured; where one house ends and the next begins is worked out."""

from __future__ import annotations

import math

import numpy as np
import shapely
from . import nd as ndimage
from scipy.spatial import cKDTree

from . import surface
from .doubt import OPEN
from .raster import Grid
from .sources.heights import Heights
from .sources.overture import Feature

# metres along and across the walls, the largest first
PLOTS = [(16, 12), (14, 10), (15, 8), (12, 9), (13, 7), (10, 8), (11, 6), (8, 7), (9, 5), (7, 5), (6, 4)]


def _pack(free: np.ndarray, rng) -> list[tuple[int, int, int, int]]:
    """Row, column, height and width of plots that fill the free cells, a metre each, without touching anything else."""
    out = []
    free = free.copy()
    for a, b in PLOTS:
        for h, w in ((a, b), (b, a)) if rng.random() < .5 else ((b, a), (a, b)):
            if h > free.shape[0] or w > free.shape[1]:
                continue
            S = np.pad(free.astype(np.int32).cumsum(0).cumsum(1), ((1, 0), (1, 0)))
            fits = S[h:, w:] - S[:-h, w:] - S[h:, :-w] + S[:-h, :-w] >= .96 * h * w
            for r, c in np.argwhere(fits):
                if free[r:r + h, c:c + w].mean() >= .96:
                    # big plots are rare: most of the time leave the ground for smaller ones
                    if h * w > 100 and rng.random() < .8:
                        continue
                    free[r:r + h, c:c + w] = False
                    out.append((int(r), int(c), h, w))
    return out


def _grow(boxes: list[np.ndarray], free: np.ndarray, g: Grid, most: float) -> list[np.ndarray]:
    """Push the sides of boxes out, turn about, over free ground until they meet a neighbour, a street or `most` metres."""
    def cells(p):
        r, c = g.rc(p[:, 0], p[:, 1])
        r, c = np.rint(r).astype(int), np.rint(c).astype(int)
        return np.clip(r, 0, g.n - 1), np.clip(c, 0, g.n - 1)
    step, boxes = g.cell, [b.copy() for b in boxes]
    open_ = [[True] * 4 for _ in boxes]
    for _ in range(int(most / step)):
        for b, sides in zip(boxes, open_):
            for k in range(4):
                if not sides[k]:
                    continue
                p, q = b[k], b[(k + 1) % 4]
                d = q - p
                L = math.hypot(*d)
                out = np.array([d[1], -d[0]]) / L
                if np.dot(out, p - b[(k + 2) % 4]) < 0:
                    out = -out
                t = np.linspace(0, 1, max(3, int(L / step) + 1))[:, None]
                at = cells(p + d * (t * .96 + .02) + out * step)
                if free[at].mean() < .9:
                    sides[k] = False
                    continue
                free[at] = False
                b[k], b[(k + 1) % 4] = p + out * step, q + out * step
    return boxes


def _box(q) -> np.ndarray | None:
    """The four corners of an outline that is nearly a box."""
    r = q.minimum_rotated_rectangle
    return np.asarray(r.exterior.coords)[:4, :2] if r.geom_type == "Polygon" and 12 < q.area < 700 and q.area > .86 * r.area else None


def plots(m: Heights, buildings: list[Feature], segments: list[Feature], keep_off: list, reach: float, hole: Grid | None = None) -> list[Feature]:
    """Houses for the built ground without an outline within `reach` metres of the origin. Outlines that a machine drew, which it
    draws too small and apart where houses touch, are let out to meet them. With a `hole`, only what lies outside it, and as it is drawn."""
    n = int(min(reach, m.grid.half)) * 2
    g = Grid(n / 2, n, m.grid.cx, m.grid.cz)
    x, z = g.centres()
    sure = m.grid.sample(m.sure, x, z)
    walls = [q for f in buildings if not f.props.get("is_underground") for q in getattr(f.geom, "geoms", [f.geom]) if q.geom_type == "Polygon" and g.contains(q.centroid.x, q.centroid.y, -30)]
    if not walls:
        return []
    if hole is not None:
        sure = np.where(hole.contains(x, z), 0, sure)
    drawn = surface.rasterize([(shapely.Polygon(q.exterior), 1) for q in walls], g) > 0  # a court is no gap
    built = sure > .42
    # only where the map has missed much: elsewhere a gap is a yard
    share = [ndimage.uniform_filter(a.astype(np.float32), 121) for a in (built & drawn, built)]
    poor = (share[0] < .7 * share[1]) & (share[1] > .12)
    if not (poor & built & ~drawn).any():
        return []
    road = [(s.geom.buffer(max(2.6, surface.width_of(s) / 2 + (.6 if s.props.get("class") in ("residential", "living_street", "service", "unclassified", "pedestrian") else 2.4))), 1) for s in segments if s.props.get("subtype") == "road" and s.props.get("class") not in ("footway", "path", "steps") and not surface.raised(s)]
    road += [(s.geom.buffer(1.1), 1) for s in segments if s.props.get("class") in ("footway", "path", "steps")] + [(q, 1) for q in keep_off]
    # the map of what is built is soft at its edges: a big drawn block has a rim that is no row of houses
    shut = surface.rasterize([(q.buffer(.35 if q.area < 250 else 2.6), 1) for q in walls] + road, g) > 0
    free = ndimage.binary_opening(built & poor & ~shut, np.ones((3, 3)))
    lab, k = ndimage.label(free)
    ends = [np.asarray(q.exterior.coords)[:, :2] for q in walls]
    a, b = np.vstack([e[:-1] for e in ends]), np.vstack([e[1:] for e in ends])
    way, long_ = np.arctan2(*(b - a).T[::-1]), np.hypot(*(b - a).T)
    near = cKDTree((a + b) / 2)
    out = []
    for i, box in enumerate(ndimage.find_objects(lab), 1):
        rr, cc = np.nonzero(lab[box] == i)
        if len(rr) < 24:
            continue
        px, pz = (cc + box[1].start + .5) * g.cell - g.half + g.cx, (rr + box[0].start + .5) * g.cell - g.half + g.cz
        for tx, tz in sorted({(int(u), int(v)) for u, v in zip(px // 48, pz // 48)}):  # a district in pieces, each with its own lie
            t = (px // 48 == tx) & (pz // 48 == tz)
            if t.sum() < 24:
                continue
            mx, mz = px[t].mean(), pz[t].mean()
            _, e = near.query((mx, mz), min(80, len(way)))
            v = (np.exp(4j * way[e]) * long_[e]).sum()
            th = float(np.angle(v)) / 4
            c, s = math.cos(th), math.sin(th)
            u, w = (px[t] - mx) * c + (pz[t] - mz) * s, -(px[t] - mx) * s + (pz[t] - mz) * c
            u0, w0 = math.floor(u.min()), math.floor(w.min())
            U, W = np.meshgrid(np.arange(u0, u.max() + 1) + .5, np.arange(w0, w.max() + 1) + .5)
            X, Z = mx + U * c - W * s, mz + U * s + W * c
            r, q = (np.rint(v).astype(int) for v in g.rc(X, Z))
            r, q = np.clip(r, 0, n - 1), np.clip(q, 0, n - 1)
            here = (lab[r, q] == i) & (X // 48 == tx) & (Z // 48 == tz)
            rng = np.random.default_rng((int(abs(mx) * 10), int(abs(mz) * 10)))
            for r, q, h, l in _pack(here, rng):
                C = [(u0 + q + .02, w0 + r + .02), (u0 + q + l - .02, w0 + r + .02), (u0 + q + l - .02, w0 + r + h - .02), (u0 + q + .02, w0 + r + h - .02)]
                poly = shapely.Polygon([(mx + p * c - o * s, mz + p * s + o * c) for p, o in C])
                k = poly.centroid
                out.append(Feature(poly, dict(id=f"plot/{k.x:.1f}/{k.y:.1f}", plot=True)))
    if hole is not None:
        return out
    # the seams
    fine = Grid(g.half, 2 * n, g.cx, g.cz)
    ground = np.kron(built & poor & ~(surface.rasterize(road, g) > 0), np.ones((2, 2), bool))
    ground &= surface.rasterize([(f.geom, 1) for f in buildings if f.geom.geom_type in ("Polygon", "MultiPolygon")] + [(f.geom, 1) for f in out], fine) == 0
    loose = [(f, b) for f in buildings if not any(q.get("dataset") == "OpenStreetMap" for q in f.props.get("sources") or []) and f.geom.geom_type == "Polygon" and g.contains(f.geom.centroid.x, f.geom.centroid.y, 4)
             and (b := _box(f.geom)) is not None] + [(f, _box(f.geom)) for f in out]
    for (f, b), q in zip(loose, _grow([b for _, b in loose], ground, fine, 3.0)):
        if (q != b).any():
            f.geom = shapely.Polygon(q)
    return out


def fill(maps: list[Heights | None], near: dict, mid: dict) -> int:
    """Add the missing houses to the map of the near ring, and to that of the next as far as a walk takes you. Returns how many."""
    water = [f.geom for f in mid.get("water", []) if f.geom.geom_type in ("Polygon", "MultiPolygon")]
    # nor in a park, a graveyard or on a pitch: what the satellite takes for built there are crowns of trees and paved courts (sand is let be: whole towns stand on it)
    water += [f.geom for t in ("land_use", "land") for f in mid.get(t, []) if f.props.get("class") in OPEN - {"sand"} and f.geom.geom_type in ("Polygon", "MultiPolygon")]
    made = []
    if maps[0]:
        made = plots(maps[0], near["building"], near.get("segment", []), water, 512)
        near["building"] += made
    more = plots(maps[1], mid["building"], mid.get("segment", []), water, 1200, maps[0].grid if maps[0] else None) if maps[1] else []
    mid["building"] += more
    return len(made) + len(more)


def yield_to(told: list, *scopes: dict) -> int:
    """Take the guessed houses away again from ground that somebody has `told` of, and from right beside it: whoever told what stands there
    has seen that nothing else does. (The guess is made while the place is gathered, before anything told is read.)"""
    if not told:
        return 0
    ground, gone = shapely.union_all(told).buffer(20), 0
    shapely.prepare(ground)
    for scope in scopes:
        old = scope.get("building", [])
        kept = [f for f in old if not f.props.get("plot") or not ground.intersects(f.geom)]
        gone += len(old) - len(kept)
        old[:] = kept
    return gone


STEEP = .16  # rise over run: no square, car park, yard of a factory or pitch lies on such ground
ROW = 8.5  # metres from one row of houses to the next, along the slope's fall


def like_roofs(w, houses: list) -> np.ndarray | None:
    """Where the satellite sees the colors of this town's own roofs and walls, on the nearest grid."""
    g, seen = w.grids[0], np.asarray((w.data.get("sats") or [None])[0]) if (w.data.get("sats") or [None])[0] is not None else None
    if seen is None or seen.shape[:2] != (g.n, g.n):
        return None
    on = surface.rasterize([(q, 1) for q in houses], g) > 0
    if on.sum() < 1500:
        return None
    v = np.log(np.maximum(seen[..., :3].astype(np.float32), 1e-3))
    mean, cov = v[on].mean(0), np.cov(v[on].T) + np.eye(3) * 4e-4
    d = v - mean
    if d.mean() < -.1:  # a town lighter than its land: where the houses stand closest it is lighter still
        d -= np.maximum(d.mean(-1, keepdims=True), 0)
    return np.einsum("ijk,kl,ijl->ij", d, np.linalg.inv(cov), d) < 4.0


def clinging(w) -> int:
    """Houses on a steep slope that no map has. Outlines are drawn from pictures taken from straight above, by people and programs who tell one house from the next by its
    shadow and its street; where white houses climb over each other's roofs there is neither, and the map has a hole. Oia had one from the marble street down to the crater,
    all of it that people come to see. The map of the land's cover knows the ground is built over, and the satellite sees the same colors there as on the town's own roofs.
    That houses stand there is measured; where one ends and the next begins is worked out: in rows along the slope, a lane between them. Returns how many."""
    near, g = w.data.get("near") or {}, w.grids[0]
    cover = (w.data.get("covers") or [None])[0]
    if g.cell > 1.01 or cover is None or cover.shape != (g.n, g.n) or any(f.props.get("plot") for f in near.get("building", [])):
        return 0
    walls = [q for f in near.get("building", []) if not f.props.get("is_underground") for q in getattr(f.geom, "geoms", [f.geom]) if q.geom_type == "Polygon" and g.contains(q.centroid.x, q.centroid.y)]
    if len(walls) < 40 or (alike := like_roofs(w, [q for q in walls if q.area < 600])) is None:
        return 0
    h = ndimage.gaussian_filter(w.ground[0].astype(np.float32), 6)
    gz, gx = np.gradient(h, g.cell)
    slope = np.hypot(gx, gz)
    town = ndimage.uniform_filter((surface.rasterize([(q, 1) for q in walls], g) > 0).astype(np.float32), 161) > .05
    shut = [(q.buffer(1.6), 1) for q in walls]
    for f in near.get("segment", []):
        if f.props.get("subtype") in (None, "road"):
            shut.append((f.geom.buffer(1.4 if f.props.get("class") in ("footway", "path", "steps") else max(2.8, surface.width_of(f) / 2 + .8)), 1))
    shut += [(f.geom, 1) for t in ("land_use", "land", "water", "infrastructure") for f in near.get(t, []) if f.geom.geom_type in ("Polygon", "MultiPolygon") and (t in ("water", "infrastructure") or f.props.get("class") in OPEN | {"quarry", "construction", "cliff", "pier", "dam"})]
    open_ = (cover == 50) & alike & (slope > STEEP) & town & ~(surface.rasterize(shut, g) > 0)
    wet = (w.data.get("wet") or {}).get(0) if isinstance(w.data.get("wet"), dict) else None
    if wet is not None:
        open_ &= ~ndimage.binary_dilation(np.asarray(wet), iterations=8)
    # a hole is broader than the yards between houses
    lab, k = ndimage.label(ndimage.binary_opening(open_, np.ones((7, 7))))
    if not k:
        return 0
    size = np.bincount(lab.ravel(), minlength=k + 1)
    hole = (size > 400)[lab] & (lab > 0)
    if not hole.any():
        return 0
    rng, out = np.random.default_rng(int(hole.sum())), []
    told = [float(f.props["num_floors"]) for f in near["building"] if f.props.get("num_floors")]
    most = int(np.clip(np.median(told), 1, 4)) if len(told) > 30 else 2
    taken = ~hole
    x, z = g.centres()
    # along each line of equal height, then the next one down: rows as the slope lays them
    fall = np.clip(slope, STEEP, .9)
    for tile in {(int(r) // 40, int(c) // 40) for r, c in np.argwhere(hole)[::25]}:
        box = np.s_[tile[0] * 40:tile[0] * 40 + 40, tile[1] * 40:tile[1] * 40 + 40]
        m = hole[box]
        if m.sum() < 60:
            continue
        a = math.atan2(gz[box][m].mean(), gx[box][m].mean())  # uphill
        e, n = np.array([-math.sin(a), math.cos(a)]), np.array([math.cos(a), math.sin(a)])
        mid = np.array([x[box][m].mean(), z[box][m].mean()])
        deep = float(ROW - 1.5 * np.clip((fall[box][m].mean() - .3) / .4, 0, 1))
        for i in range(-5, 6):
            u = -30 + rng.uniform(0, 5)
            while u < 30:
                wide, back = rng.uniform(4.6, 9.5), rng.uniform(4.8, deep - 1.3)
                o = mid + e * u + n * (i * deep + rng.uniform(0, .8))
                C = np.array([o, o + e * wide, o + e * wide + n * back, o + n * back])
                u += wide + (rng.uniform(1.2, 2.6) if rng.random() < .35 else .04)
                if not box[0].start <= (o[1] - g.cz + g.half) / g.cell < box[0].stop or not box[1].start <= (o[0] - g.cx + g.half) / g.cell < box[1].stop:
                    continue
                s, t = np.meshgrid(np.linspace(.08, .92, 6), np.linspace(.08, .92, 5))
                p = o + e * (s.ravel()[:, None] * wide) + n * (t.ravel()[:, None] * back)
                r, c = (np.clip(np.rint(v).astype(int), 0, g.n - 1) for v in g.rc(p[:, 0], p[:, 1]))
                if taken[r, c].mean() > .1:
                    continue
                poly = shapely.Polygon(C)
                taken[r, c] = True
                q = poly.centroid
                out.append(Feature(poly, dict(id=f"plot/{q.x:.1f}/{q.y:.1f}", plot=True, clinging=True, num_floors=max(1, most - int(rng.random() < .55)))))
    # rows of two tiles that lie differently may cross
    tree, gone = shapely.STRtree([f.geom for f in out]), set()
    for i, j in tree.query([f.geom for f in out], predicate="intersects").T if out else ():
        if i < j and i not in gone and j not in gone and out[i].geom.intersection(out[j].geom).area > .4:
            gone.add(j)
    out = [f for i, f in enumerate(out) if i not in gone]
    near["building"] += out
    w.data["lanes"] = surface.rasterize([(f.geom.buffer(2.2), 1) for f in out], g) > 0 if out else None
    return len(out)


def pave(w, k: np.ndarray) -> np.ndarray:
    """What lies between those houses is lanes and stairs, and no meadow: `k` is twice as fine as the ground."""
    m = w.data.get("lanes")
    if m is not None:
        m = np.kron(m, np.ones((2, 2), bool))
        k[m & np.isin(k, (surface.SOIL, surface.GRASS, surface.SCRUB, surface.FIELD, surface.GRAVEL))] = surface.PAVING
    return k
