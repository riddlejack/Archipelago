"""Squares, terraces and yards that are paved: laid in stone from edge to edge, over the ground's grid, which is too coarse for a joint.

The courses run dead straight, with the longest front that stands on the square, as masons lay them: they start from a wall and a line."""

from __future__ import annotations

import math

import numpy as np
import shapely
from scipy import ndimage, spatial

from . import embank, surface

SLAB = 1.52  # metres from joint to joint of poured walks, as paving.ts draws them
CELL = 2.0  # how far apart the points are: the ground is not flat
MOST = 160_000  # square metres of it at most, the nearest first
PINHOLE = 6.0  # square metres
GREEN = ("grass", "garden", "park", "flowerbed", "fountain", "water", "pond", "swimming_pool", "playground", "pitch", "wood", "forest", "scrub", "shrub", "basin", "reflecting_pool")
OPEN = ("plaza", "pedestrian", "marketplace", "square", "courtyard", "forecourt")


def whole(q):
    """A square without the pinholes the map cut in it for a booth or a pole: nothing gets built on so little, and bare ground would
    show there. What does stand on it is taken out afterwards."""
    parts = [g for g in getattr(q, "geoms", [q]) if g.geom_type == "Polygon"]
    return shapely.union_all([shapely.Polygon(g.exterior, [r for r in g.interiors if shapely.Polygon(r).area >= PINHOLE]) for g in parts])


def find(w, plan, kinds: dict, pick) -> list[tuple]:
    """(polygon, what it is laid with) for each. `kinds`: a mapped surface's own stone; `pick`: what they use here if the map does not say."""
    out = []
    near = w.data["near"]
    for f in near.get("land_use", []) + near.get("land", []) + near.get("infrastructure", []):
        c, said = f.props.get("class") or f.props.get("subtype"), f.props.get("surface") or ""
        if c not in OPEN or f.geom.geom_type not in ("Polygon", "MultiPolygon") or said in ("asphalt", "gravel", "grass", "dirt", "sand", "wood", "compacted", "fine_gravel", "unpaved", "ground"):
            continue
        q = whole(shapely.make_valid(f.geom))
        out.append((q, kinds[said] if said in kinds else pick(q)))
    out.sort(key=lambda t: t[0].area)  # the smaller lies on the greater
    if not out:
        return []
    grass = [f.geom for f in near.get("land_use", []) + near.get("land", []) + near.get("water", []) if (f.props.get("class") or f.props.get("subtype")) in
             GREEN and f.geom.geom_type in ("Polygon", "MultiPolygon")]
    grass += w.data.get("beds") or []
    # greenery on a square is on it; a park round a square is not
    size = max(q.area for q, _ in out)
    taken = [plan.asphalt.buffer(.02), *(h.buffer(-.15) for h in plan.houses), *(shapely.make_valid(g) for g in grass if g.area < size * .6)]
    tree, taken = shapely.STRtree(taken), np.asarray(taken, object)
    free, done, area = [], [], 0.0
    for q, laid in out:
        q = q.intersection(plan.box)
        hit = taken[tree.query(q, predicate="intersects")] if not q.is_empty else ()
        q = q.difference(shapely.union_all([*hit, *done])) if len(hit) or done else q
        for g in getattr(q, "geoms", [q]):
            if g.geom_type == "Polygon" and g.area > 12 and not g.buffer(-.6).is_empty:
                free.append((g, laid))
        done.append(out[len(done)][0])
    free.sort(key=lambda t: t[0].distance(shapely.Point(0, 0)))
    keep = []
    for g, laid in free:
        if area < MOST:
            keep.append((g, laid))
            area += g.area
    return keep


def apart(some: list, taken: list) -> list:
    """Outlines, each without what lies under `taken` or under one before it: two stones cannot lie in one place."""
    out = []
    valid = lambda g: g if g.is_valid else g.buffer(0)  # a strip along a tight bend crosses itself
    some = [(valid(g), laid) for g, laid in some]
    held = np.asarray([valid(g) for g in taken if not g.is_empty] + [g for g, _ in some], object)
    tree, first = shapely.STRtree(held), len(held) - len(some)
    for i, (g, laid) in enumerate(some):
        hit = [k for k in tree.query(g, predicate="intersects") if k < first + i] if not g.is_empty else []
        q = g.difference(shapely.union_all(held[hit])) if hit else g
        out += [(p, laid) for p in getattr(q, "geoms", [q]) if p.geom_type == "Polygon" and p.area > .15]
    return out


FUEL = ("gas_station", "fueling_station", "truck_gas_station")


def aprons(w, plan) -> list:
    """The ground a filling station stands on: one plain slab from its shop to the kerb, square to its canopy, which the map has no
    outline for."""
    near, out = w.data["near"], []
    spots = [f.geom for f in near.get("place", []) if f.geom.geom_type == "Point" and (f.props.get("basic_category") or "") in FUEL and (f.props.get("confidence") or 0) > .5]
    roofs = [f for f in near.get("building", []) if f.geom.geom_type == "Polygon" and 40 < f.geom.area < 900]
    if not spots or not roofs:
        return out
    for p in spots:
        roof = min((f for f in roofs if f.geom.distance(p) < 24), key=lambda f: (f.props.get("class") not in ("roof", "carport"), f.geom.distance(p)), default=None)
        if roof is None or roof.props.get("class") not in ("roof", "carport"):
            continue
        lot = shapely.minimum_rotated_rectangle(roof.geom).buffer(13, join_style="mitre").intersection(plan.box).difference(plan.asphalt.buffer(1.6))
        others = [q.buffer(-.1) for q in plan.houses if q.intersects(lot) and not q.equals(roof.geom)]
        lot = lot.difference(shapely.union_all(others + (w.data.get("beds") or [])))
        if out:
            lot = lot.difference(shapely.union_all(out))
        for g in getattr(lot.buffer(-1.2).buffer(1.2), "geoms", [lot]):  # what lies beyond a street or behind a house is not its own
            if g.geom_type == "Polygon" and g.distance(roof.geom) < .5:
                out.append(g)
    return out


def heading(poly, fronts) -> tuple[float, float]:
    """Which way the courses run, and how far off the first joint is: with the longest front on its edge, or its own longest side."""
    best, line = 0.0, None
    tree, houses = fronts
    if tree is not None:
        for i in tree.query(poly, predicate="dwithin", distance=9):
            c = np.asarray(houses[i].exterior.simplify(.8).coords)[:, :2]
            a, b = c[:-1], c[1:]
            l = np.hypot(*(b - a).T)
            for k in np.argsort(-l)[:6]:
                side = shapely.LineString([a[k], b[k]])
                if l[k] > max(best, 8) and side.centroid.distance(poly) < 9:
                    best, line = l[k], (a[k], b[k])
    if line is None:
        c = np.asarray(shapely.minimum_rotated_rectangle(poly).exterior.coords)[:, :2]
        k = int(np.argmax(np.hypot(*np.diff(c, axis=0).T)))
        line = c[k], c[k + 1]
    way = math.atan2(line[1][1] - line[0][1], line[1][0] - line[0][0])
    return way, float(line[0] @ np.array([-math.sin(way), math.cos(way)]))


def _beside(line, p: np.ndarray) -> tuple[np.ndarray, np.ndarray]:
    """How far along a line points lie, and across it, where the middle of slab one thousand is."""
    c = shapely.get_coordinates(line)[:, :2]
    long = [(c[tip] - c[by]) / max(math.dist(c[tip], c[by]), 1e-6) * 3 for tip, by in ((0, 1), (-1, -2))]
    line, at = shapely.LineString(np.concatenate([[c[0] + long[0]], c[1:-1], [c[-1] + long[1]]])), shapely.points(p.astype(float))  # (it goes on straight past its ends)
    s = shapely.line_locate_point(line, at)
    a, b = (shapely.get_coordinates(shapely.line_interpolate_point(line, np.clip(s + o, 0, line.length)))[:, :2] for o in (-.05, .05))
    d = (b - a) / np.maximum(np.hypot(*(b - a).T), 1e-9)[:, None]
    m = shapely.get_coordinates(shapely.line_interpolate_point(line, s))[:, :2]
    return s, d[:, 0] * (p - m)[:, 1] - d[:, 1] * (p - m)[:, 0] + 1000.5 * SLAB


def _swell(w, p: np.ndarray) -> np.ndarray:
    """How far the ground rises over a straight line from each point to the next ones, a few centimetres at most: behind a quay, where it goes over from the level yard to the slope, it came through the slabs in teeth."""
    g, h = w.grids[0], w.ground[0]
    at = lambda q: g.sample(h, q[:, 0], q[:, 1])
    here, most = at(p), np.zeros(len(p))
    for a in ((1, 0), (0, 1), (1, 1), (1, -1)):
        o = np.array(a) * CELL / 2
        for q in (o, -o):
            most = np.maximum(most, at(p + q) - (here + at(p + 2 * q)) / 2)
    return np.clip(most - .008, 0, .05)


def lay(w, houses: list, found: list, tint, high: float, along=None, poured=(), like: dict = {}) -> None:
    """w.data["squares"] gets `found`, on top of what it has: points (x, z, how high, along the courses, across them, what it is laid with,
    its colour), and triangles. `high`: the kerb, which a square beside a street is level with. An edge with nothing beside it as high comes down to the ground.
    `along`: lines down the middle of walks among gardens;
    the courses run along those, and else as each piece does itself, whatever houses stand by. `poured`: which of `found` are one sheet of concrete, whose joints lie far apart. `like`: which of them
    go on in the manner of a square beside them, one of w.data["manners"]."""
    kerb = w.data["kerbs"]
    kerb = spatial.cKDTree(kerb[kerb[:, 10] > .05, :2]) if (kerb[:, 10] > .05).any() else None
    houses = np.asarray(houses, object)
    fronts = (shapely.STRtree(houses) if len(houses) and along is None else None, houses)
    lines = shapely.STRtree(along) if along else None
    walls = embank.cut(w) if found else None
    beside = [*houses, *(g for g, _ in found), *(w.data.get("open") or []), *(w.data.get("walks") or []), *([walls] if walls is not None else [])]
    for first, count, *_ in w.data.get("kerb_runs") or []:
        k = w.data["kerbs"][int(first):int(first + count)].astype(float)
        high_ = k[:, 10] > .05
        beside += [shapely.polygons(np.stack([a[:2], b[:2], b[:2] + b[2:4] * b[4], a[:2] + a[2:4] * a[4]])) for a, b, on in zip(k[:-1], k[1:], high_[:-1] & high_[1:]) if on]
    beside = np.asarray(beside, object)
    held = shapely.STRtree(beside) if len(beside) else None
    old = w.data.get("squares")
    P, I, n = ([old[0]], [old[1]], len(old[0])) if old else ([], [], 0)
    for mine, (g, laid) in enumerate(found, len(houses)):
        way, off = heading(g, fronts)
        told = next((q["along"] for q in w.data.get("grounds") or [] if q.get("along") is not None and q["geom"].contains(g.representative_point())), None)
        if told is not None:  # somebody has seen which way its courses run
            way, off = math.radians(told - 90), 0.0
        colour = tint(laid, *g.centroid.coords[0])
        if mine - len(houses) in like:
            way, off, laid, colour = like[mine - len(houses)][1:]
        elif along is None:
            w.data.setdefault("manners", []).append((g, way, off, laid, colour))
        line = None
        if along is not None:  # numbered from a thousand, by which the viewer knows a garden's path (paving.ts)
            mid = shapely.get_coordinates(g) @ [-math.sin(way), math.cos(way)]
            off = float(mid.min() + mid.max()) / 2 - 1000 * SLAB
            by = {int(k): along[k].intersection(g).length for k in lines.query(g, predicate="intersects")} if lines is not None else {}
            if by and g.area < 1.9 * max(by.values()) + 1:  # one slab from edge to edge
                line = along[max(by, key=by.get)]
        if walls is not None and walls.intersects(g):
            g = shapely.make_valid(g.difference(walls))
            if g.is_empty:
                continue
        a, b, c, d = g.bounds
        xs, zs = np.arange(math.floor(a / CELL) * CELL, c, CELL), np.arange(math.floor(b / CELL) * CELL, d, CELL)
        cells = shapely.box(np.repeat(xs, len(zs)), np.tile(zs, len(xs)), np.repeat(xs, len(zs)) + CELL, np.tile(zs, len(xs)) + CELL)
        shapely.prepare(g)
        whole = shapely.contains_properly(g, cells)
        corner = shapely.get_coordinates(cells[whole]).reshape(-1, 5, 2)[:, :4]
        tri = [np.concatenate([corner[:, [0, 1, 2]], corner[:, [0, 2, 3]]])] if len(corner) else []
        for part in shapely.intersection(g, cells[~whole & shapely.intersects(g, cells)]):
            for h in getattr(part, "geoms", [part]):
                if h.geom_type == "Polygon" and h.area > 1e-3:
                    tri.append(np.array([np.asarray(t.exterior.coords)[:3, :2] for t in shapely.constrained_delaunay_triangles(h).geoms]).reshape(-1, 3, 2))
        if not tri:
            continue
        T = np.concatenate(tri)
        u, v = T[:, 1] - T[:, 0], T[:, 2] - T[:, 0]
        turn = u[:, 0] * v[:, 1] - u[:, 1] * v[:, 0]
        T = np.where((turn > 0)[:, None, None], T[:, ::-1], T)[np.abs(turn) > 1e-5].reshape(-1, 2)
        p, which = np.unique(np.round(T * 500).astype(np.int64), axis=0, return_inverse=True)
        p = p / 500
        co, si = math.cos(way), math.sin(way)
        near = np.clip((14 - kerb.query(p)[0]) / 8, 0, 1) if kerb is not None else np.zeros(len(p))
        rim = np.flatnonzero((near > 0) & (shapely.distance(shapely.boundary(g), shapely.points(p)) < .01))
        if len(rim):
            a, b = held.query(shapely.points(p[rim]), predicate="dwithin", distance=.35)
            near[np.setdiff1d(rim, rim[a[b != mine]])] = 0
        apart_ = 1 / 7 if mine - len(houses) in poured else 1
        u, v = _beside(line, p) if line is not None else (p @ [co, si], p @ [-si, co] - off)
        P.append(np.column_stack([p, .012 + np.maximum((high + .025) * near * near * (3 - 2 * near), _swell(w, p) if w.data.get("port") is not None else 0), u * apart_, v * apart_, np.full(len(p), laid), np.tile(colour, (len(p), 1))]).astype(np.float32))
        I.append(which.ravel().astype(np.uint32) + n)
        n += len(p)
    if P:
        w.data["squares"] = np.concatenate(P), np.concatenate(I)


def goes_on(g, manners: list, least: float = 8.0):
    """The square that `g` is the edge of, or None. What a map leaves out along a walk is laid by the same hands with the same stone: a seam down the middle
    of a quay, with other slabs beyond it, is only where somebody stopped drawing."""
    best, by = max(least, .25 * g.length), None
    rim = g.boundary
    for q in manners:
        if q[0].distance(g) < .6 and (long := rim.intersection(q[0].buffer(.6)).length) > best:
            best, by = long, q
    return by


def rest(w, k: np.ndarray, grid) -> tuple[np.ndarray, list]:
    """Yards, forecourts and terraces the map has no name for, but where the ground was found to be paved: their outlines, traced from the
    classes `k` of the ground. And `k` again, without the specks of green in them that nobody planted."""
    from rasterio.features import shapes
    from rasterio.transform import Affine
    stone = np.isin(k, (surface.PAVING, surface.COBBLE))
    near = w.data["near"]
    planted = surface.rasterize([(f.geom, 1) for f in near.get("land_use", []) + near.get("land", []) if (f.props.get("class") or f.props.get("subtype")) in GREEN and f.geom.geom_type in ("Polygon", "MultiPolygon")], grid) > 0
    beds = [q for q in w.data.get("beds") or [] if q.area > 0]
    if beds:
        planted |= surface.rasterize([(q, 1) for q in beds], grid) > 0
    green = np.isin(k, (surface.GRASS, surface.SOIL, surface.SCRUB, surface.FOREST, surface.GRAVEL)) & ~planted
    at, count = ndimage.label(green)
    if count:
        size = np.bincount(at.ravel())
        rim = ndimage.binary_dilation(green, iterations=2) & ~green
        by = ndimage.grey_dilation(at, size=(5, 5)) * rim  # what each speck borders on
        all_, paved = np.bincount(by.ravel(), minlength=count + 1), np.bincount((by * (stone | (k == surface.ASPHALT) | (k == surface.ROOFTOP))).ravel(), minlength=count + 1)
        speck = (size * grid.cell ** 2 < 90) & (paved > .85 * np.maximum(all_, 1))
        speck[0] = False
        k = np.where(speck[at], surface.PAVING, k).astype(k.dtype)
        stone = np.isin(k, (surface.PAVING, surface.COBBLE))
    covered = surface.rasterize([(g, 1) for g in w.data.get("paved") or []], grid, all_touched=True) > 0
    left = ndimage.binary_opening(stone & ~covered, iterations=max(1, round(.8 / grid.cell)))
    if not left.any():
        return k, []
    t = Affine(grid.cell, 0, grid.cx - grid.half, 0, grid.cell, grid.cz - grid.half)
    out = [shapely.geometry.shape(g) for g, v in shapes(left.astype(np.uint8), mask=left, transform=t) if v]
    out = [shapely.make_valid(g.simplify(.75).buffer(.5, join_style="mitre")) for g in out if g.area > 40]
    if known := [g for g in w.data.get("paved") or [] if not g.is_empty]:  # up to what is laid already, and along its own edge: traced from cells, two pavings met in teeth
        tree = shapely.STRtree(known)
        for i, g in enumerate(out):
            if len(at := tree.query(g, "dwithin", 1.2)):
                x0, z0, x1, z1 = g.bounds  # (only what lies by it: the pavements of a whole quarter are one piece with ten thousand corners)
                laid = shapely.union_all([shapely.make_valid(q) for q in shapely.clip_by_rect([shapely.make_valid(known[j]) for j in at], x0 - 4, z0 - 4, x1 + 4, z1 + 4) if not q.is_empty])
                out[i] = shapely.make_valid(g.union(g.buffer(1.2, join_style="mitre").intersection(laid.buffer(1.2, quad_segs=2))).difference(laid))
    if beds:
        soil = shapely.union_all(beds)
        out = [g.difference(soil) for g in out]
    out.sort(key=lambda g: g.distance(shapely.Point(0, 0)))
    keep, area = [], sum(g.area for g in w.data.get("open") or [])
    for g in out:
        if area > MOST:
            break
        for q in getattr(g, "geoms", [g]):
            if q.geom_type == "Polygon" and q.area > 30:
                keep.append(q)
                area += q.area
    return k, keep
