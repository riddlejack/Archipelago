"""Car parks: tar from edge to edge, rows of painted bays along each way through them, and a car in every bay where the laser met one.

The map draws a car park as one outline and its aisles as thin roads. Here the outline becomes tar, laid as one broad street would be
(carriage.py), without the islands the map says are grass; along each aisle lie bays as wide and deep as builders lay them; and a
park with no mapped aisle gets the rows its own shape has room for."""

from __future__ import annotations

import math

import numpy as np
import shapely
from . import nd as ndimage

from . import carriage, markings, surface

WIDE, DEEP, DRIVE = 2.7, 5.4, 7.2  # metres: a bay, and the way between two rows of them
AMPLE = {"US": 2.75, "CA": 2.75, "AU": 2.6, "JP": 2.5, "GB": 2.4, "IE": 2.4, "IT": 2.5, "FR": 2.5, "ES": 2.5, "DE": 2.5, "NL": 2.5}
MOST = 320_000  # square metres in one world, the nearest first
LANE = 4.0  # how broad a strip its tar is cut in: the ground is not flat


def find(w, plan, taken: list) -> list:
    """The outlines, less whatever else lies or stands on them."""
    out = []
    for f in w.data["near"].get("infrastructure", []) + w.data["near"].get("land_use", []):
        if f.props.get("class") != "parking" or f.geom.geom_type not in ("Polygon", "MultiPolygon"):
            continue
        tags = dict(f.props.get("source_tags") or ())
        if tags.get("parking") in ("underground", "multi-storey", "rooftop", "street_side", "lane") or surface.LAID_WITH.get(tags.get("surface") or "", surface.ASPHALT) != surface.ASPHALT:
            continue
        out += [(g, tags) for g in getattr(shapely.make_valid(f.geom), "geoms", [shapely.make_valid(f.geom)]) if g.geom_type == "Polygon" and g.area > 60]
    if not out:
        return []
    grass = [shapely.make_valid(f.geom) for k in ("land_use", "land") for f in w.data["near"].get(k, []) if (f.props.get("class") or "") in ("grass", "garden", "flowerbed", "scrub", "wood") and f.geom.geom_type in ("Polygon", "MultiPolygon")]
    held = np.asarray([q if q.is_valid else q.buffer(0) for q in (*plan.houses, *taken, *grass)], object)  # (a pavement round a tight bend crosses itself)
    tree, keep, area = shapely.STRtree(held) if len(held) else None, [], 0.0
    for g, tags in sorted(out, key=lambda t: t[0].distance(shapely.Point(0, 0))):
        if area > MOST:
            break
        whole, g = g, g.intersection(plan.box)
        hit = [held[i] for i in tree.query(g, predicate="intersects") if held[i].area < whole.area * .8 or not held[i].contains(whole.buffer(-1))] if tree is not None and not g.is_empty else []
        g = g.difference(shapely.union_all([*hit, *(q for q, _ in keep)])) if hit or keep else g
        for q in getattr(g.buffer(-.3).buffer(.3), "geoms", [g.buffer(-.3).buffer(.3)]):
            if q.geom_type == "Polygon" and q.area > 40:
                keep.append((q, tags))
                area += q.area
    return keep


def _rows(line, width: float, start: float):
    """Bays along both sides of an aisle: corners by the aisle's edge first, and the way each looks away from it."""
    c = shapely.get_coordinates(line.simplify(.15))
    out = []
    for a, b in zip(c, c[1:]):
        L = float(np.hypot(*(b - a)))
        n = int((L - .2) // width)
        if n < 2:
            continue
        d = (b - a) / L
        s = (L - n * width) / 2 + np.arange(n) * width
        for side in (1, -1):
            r = np.array([-d[1], d[0]]) * side
            p, q = a + d * s[:, None] + r * start, a + d * (s + width)[:, None] + r * start
            out.append((np.stack([p, q, q + r * DEEP, p + r * DEEP], 1), np.tile(r, (n, 1))))
    return out


def _lattice(g, width: float):
    """The rows a car park has room for where nobody mapped its aisles: along its longer side, a row at the edge, then a way and two rows by turns."""
    box = shapely.get_coordinates(shapely.minimum_rotated_rectangle(g))[:4]
    e, f = box[1] - box[0], box[3] - box[0]
    if np.hypot(*e) < np.hypot(*f):
        e, f = f, e
    L, W = float(np.hypot(*e)), float(np.hypot(*f))
    e, f, out = e / max(L, 1e-9), f / max(W, 1e-9), []
    if W < DEEP + 3.4 or L < 3 * width:
        return out
    n = int(L // width)
    s = (L - n * width) / 2 + np.arange(n) * width
    v = .2  # each row as (its mouth, the way it looks)
    rows = [(v + DEEP, -1)]
    while v + 2 * DEEP + DRIVE <= W + .1:
        v += DEEP + DRIVE
        rows.append((v, 1))
        if v + 2 * DEEP + 3.4 <= W + .1:
            rows.append((v + 2 * DEEP, -1))
        v += DEEP
    for at, way in rows:
        r = f * way
        p, q = box[0] + e * s[:, None] + f * at, box[0] + e * (s + width)[:, None] + f * at
        out.append((np.stack([p, q, q + r * DEEP, p + r * DEEP], 1), np.tile(r, (n, 1))))
    return out


def bays(g, ways: list, others, width: float) -> tuple[np.ndarray, np.ndarray]:
    """(corners, facing) of the bays in one car park. `ways`: its aisles' lines; `others`: the ground no bay may stand on."""
    rows = [r for line in ways for r in _rows(line, width, DRIVE / 2)] if ways else _lattice(g, width)
    if not rows:
        return np.zeros((0, 4, 2)), np.zeros((0, 2))
    P, R = np.concatenate([p for p, _ in rows]), np.concatenate([r for _, r in rows])
    room = g.buffer(.15)
    q = shapely.polygons(P)
    ok = shapely.covered_by(q, room) & (~shapely.intersects(q, others) if others is not None else True)
    P, R, q = P[ok], R[ok], q[ok]
    if len(P):  # two aisles' rows meet at a corner: the first come stays
        small, keep = shapely.buffer(q, -.2), np.ones(len(P), bool)
        a, b = shapely.STRtree(small).query(small, predicate="intersects")
        for i, j in sorted(zip(a[a < b], b[a < b])):
            if keep[i]:
                keep[j] = False
        P, R = P[keep], R[keep]
    return P, R


def held(w, P: np.ndarray) -> np.ndarray:
    """1 where the laser met a car in a bay, 0 where it met bare tar, -1 where it never looked."""
    s = (w.data.get("scans") or [None])[0]
    if s is None or not len(P):
        return np.full(len(P), -1)
    g, h = w.grids[0], s.surface - s.ground
    a, b = P[:, :2].mean(1), P[:, 2:].mean(1)
    at = a[None] + (b - a)[None] * np.linspace(.25, .75, 5)[:, None, None]
    i, j = ((at[..., 1] - g.cz + g.half) / g.cell).astype(int), ((at[..., 0] - g.cx + g.half) / g.cell).astype(int)
    v = h[np.clip(i, 0, h.shape[0] - 1), np.clip(j, 0, h.shape[1] - 1)]
    return ((np.median(v, 0) > .8) & (v.max(0) < 3.2)).astype(int)


STEEP = .05  # nobody lays out a car park steeper than one in twenty: the trolleys would run away


def level(w, parks: list, most: float = 1.4) -> None:
    """Lay the ground of car parks true, and as near to level as `most` metres of digging and filling make it. A survey from space gives one the slope of the hillside round it."""
    g, y = w.grids[0], w.ground[0]
    near = [q for q, _ in parks if g.contains(*np.array(q.bounds).reshape(2, 2).T, 4).all()]
    if not near or y.shape != (g.n, g.n):
        return
    at = surface.rasterize([(q, i + 1) for i, q in enumerate(near)], g).astype(int)
    x, z = g.centres()
    for i, box in enumerate(ndimage.find_objects(at)):
        if box is None:
            continue
        box = tuple(slice(max(a.start - 8, 0), a.stop + 8) for a in box)
        on = at[box] == i + 1
        if on.sum() * g.cell ** 2 < 60:
            continue
        h, soft = y[box], on.astype(np.float32)
        s = 5 / g.cell
        true = ndimage.gaussian_filter(h * soft, s) / np.maximum(ndimage.gaussian_filter(soft, s), 1e-3)
        A = np.column_stack([x[box][on], z[box][on], np.ones(on.sum())])
        lean = np.linalg.lstsq(A, true[on], rcond=None)[0]
        lies = x[box] * lean[0] + z[box] * lean[1] + lean[2]
        flat = min(1.0, STEEP / max(math.hypot(*lean[:2]), 1e-6))
        want = float(true[on].mean()) + (lies - float(lies[on].mean())) * flat + (true - lies) * .35
        rim = np.clip(ndimage.distance_transform_edt(on) * g.cell / 4, 0, 1)  # it meets the street and the lawn as high as they are
        y[box] = np.where(on, h + (true - h + np.clip(want - true, -most, most) * rim * rim * (3 - 2 * rim)) * np.minimum(rim * 2, 1), h).astype(y.dtype)


def lay(w, plan, taken: list) -> tuple[list, list]:
    """The car parks' outlines, and each as a street of its own for the tar; w.data gets `bays` (x, z, facing, whether a car stands there) and more paint."""
    parks = find(w, plan, taken)
    w.data["bays"] = np.zeros((0, 4), np.float32)
    if not parks:
        return [], []
    level(w, parks)
    aisles = [s for s in plan.roads if s.props.get("class") == "service"]
    lines = shapely.STRtree([s.geom for s in aisles])
    drive = shapely.STRtree([s.geom.buffer(surface.width_of(s) / 2 + .6) for s in plan.roads])
    width, paint, out, streets = AMPLE.get(w.place.get("cc") or "", WIDE), [], [], []
    for k, (g, tags) in enumerate(parks):
        seed = round((abs(g.centroid.x) * .0137 + abs(g.centroid.y) * .0291) % 1, 4)
        near = [aisles[i] for i in lines.query(g, predicate="intersects")]
        within = [s for s in near if s.geom.intersection(g).length > .5 * s.geom.length]
        ways = [s.geom for s in within if s.props.get("subclass") == "parking_aisle"] or [s.geom for s in within if s.props.get("subclass") != "driveway"]
        block = [drive.geometries[i] for i in drive.query(g, predicate="intersects")]
        P, R = bays(g, ways, shapely.union_all(block) if block else None, width)
        if len(P):  # a car stands on four wheels: no bay lies across a bank
            c, side = P.mean(1), P.mean(1) + np.stack([-R[:, 1], R[:, 0]], 1) * 1.2
            fall = np.maximum(np.abs(w.height(*side.T) - w.height(*(2 * c - side).T)) / 2.4, np.abs(w.height(*(c + R * 2).T) - w.height(*(c - R * 2).T)) / 4)
            P, R = P[fall < .14], R[fall < .14]
        if len(P) >= 3:
            full = held(w, P)
            c = P.mean(1)
            luck = (np.abs(c[:, 0]) * 7.13 + np.abs(c[:, 1]) * 3.77) % 1
            face = np.where(luck < .82, 1, -1)[:, None] * R  # most drive in nose first
            out.append(np.column_stack([c, np.arctan2(face[:, 0], face[:, 1]), full]))
            colour = markings.COLOURS.index("yellow" if seed < .25 and w.place.get("cc") in ("US", "CA") else "white")
            wear, ground = .25 + .4 * seed, carriage.GROUND
            sides = np.concatenate([P[:, [0, 3]], P[:, [1, 2]]])
            _, one = np.unique(np.round(sides.mean(1) * 4), axis=0, return_index=True)
            for a, b in sides[np.sort(one)]:
                m = (a + b) / 2
                paint += [(*a, *m, .1, .1, colour, wear, wear * .8, ground, ground, 0.), (*m, *b, .1, .1, colour, wear * .8, wear * .6, ground, ground, 0.)]
        # its tar, as one broad street that runs the way it is long
        r = shapely.get_coordinates(shapely.minimum_rotated_rectangle(g))[:4]
        a, b, half = (r[0] + r[3]) / 2, (r[1] + r[2]) / 2, float(np.hypot(*(r[3] - r[0]))) / 2
        if np.hypot(*(b - a)) < 2 * half:
            a, b, half = (r[0] + r[1]) / 2, (r[3] + r[2]) / 2, float(np.hypot(*(r[1] - r[0]))) / 2
        n = max(1, round(2 * half / LANE))
        x = [[-half + 2 * half * i / n, -half + 2 * half * (i + 1) / n, "park", 0] for i in range(n)]
        kind = carriage.CONCRETE if str(tags.get("surface") or "").startswith("concrete") else carriage.TAR
        streets.append(carriage.Way(np.stack([a, b]), x, "service", 0, True, seed, half, kind=kind, age=round(.35 + .5 * seed, 3)))
    if out:
        w.data["bays"] = np.concatenate(out).astype(np.float32)
        b = w.data["bays"]
        seen = (b[:, 3] >= 0).any()
        w.note("car parks", "inferred", "OpenStreetMap contributors, via Overture Maps", f"{len(parks)} laid with tar where the map has them, with {len(b):,} bays along their mapped aisles or, where none is mapped, in as many rows as there is room for"
               + (f"; a car stands in the {int((b[:, 3] > 0).sum()):,} where the laser met one, though which car is invented" if seen else "; which are taken is invented"))
    if paint:
        w.data["parks_paint"] = np.array(paint, np.float32)
    return [g for g, _ in parks], streets
