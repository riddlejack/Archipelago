"""The stone that runs round a basin in a town's garden: one low course, level all the way, between the lawn and the water. Without it grass and water met along the
cells of the ground, in a frayed line."""
from __future__ import annotations

from dataclasses import replace

import numpy as np
import shapely

from . import kit as K, surface

HIGH, FLUSH, WIDE, LID = .40, .24, .46, .12  # over the water, whose bank lies at water.BRIM; and its slab stands out a little over the face
REACH, LEAST = 600.0, 20.0  # metres from the middle; square metres of water
WALKED, SPAN = ("footway", "path", "pedestrian", "cycleway"), 14.0  # who crosses on a slab, and the broadest water it does it over


def bridged(w) -> None:
    """A footpath the map takes over a garden's channel goes across on a slab of stone, whether or not it says "bridge": by the Taj Mahal's tank they ran along the floor
    of it, half a metre under water. Its line is cut at the two edges (`w.data["slabs"]`: the way across, its breadth and the height of its top)."""
    near, level, wet = w.data["near"], (w.data.get("water_level") or [None])[0], (w.data.get("water_wet") or [None])[0]
    w.data["slabs"] = slabs = []
    if level is None or wet is None or not w.data.get("masoned"):
        return
    pools, g, kept = [q.buffer(.25) for q in w.data["masoned"] if q.area >= LEAST], w.grids[0], []
    tree = shapely.STRtree(pools)
    for s in near.get("segment", []):
        if s.props.get("class") not in WALKED or s.geom.geom_type != "LineString" or surface.raised(s) or not len(hit := tree.query(s.geom, predicate="intersects")):
            kept.append(s)
            continue
        over, wide = shapely.union_all([pools[i] for i in hit]), float(np.clip(surface.width_of(s), 1.6, 4))
        for q in getattr(cut := s.geom.intersection(over), "geoms", [cut]):
            if q.geom_type != "LineString" or not .8 < q.length < SPAN or any(over.buffer(-.05).contains(shapely.Point(e)) for e in (q.coords[0], q.coords[-1])):
                continue
            p = np.array(q.coords)[[0, -1], :2]
            m = p.mean(0)
            if not (g.contains(*p.T, 3).all() and g.sample(wet.astype(np.float32), *m) > .5):
                continue
            slabs.append((p, wide, max(float(g.sample(level, *m)) + .2, *w.height(*(m + (p - m) * (1 + 3 / max(q.length, 1))).T))))  # (as high as the path a step and a half before it)
        for q in getattr(rest := s.geom.difference(over), "geoms", [rest]):
            if q.geom_type == "LineString" and q.length > 1:
                kept.append(replace(s, geom=q))
    near["segment"] = kept


def kerbs(w) -> list[tuple[np.ndarray, float, float]]:
    """The middle line of each basin's kerb, with the height of the water in it and how far the stone stands over that (one that people swim in lies level with its terrace). Where a house, a quay or a street stands at the water the stone makes way."""
    g, level, wet = w.grids[0], (w.data.get("water_level") or [None])[0], (w.data.get("water_wet") or [None])[0]
    if level is None or wet is None or not w.data.get("masoned"):
        return []
    near, out = w.data["near"], []
    swum = [f.geom for f in near.get("water", []) if f.props.get("class") in ("swimming_pool", "pool")]
    for p in w.data["masoned"]:
        if p.area < LEAST or p.centroid.distance(shapely.Point(0, 0)) > REACH or not g.contains(*np.array(p.exterior.coords).T, 4).all():
            continue
        x, z = g.centres()
        x0, z0, x1, z1 = p.bounds
        i = (x > x0) & (x < x1) & (z > z0) & (z < z1)
        i[i] = shapely.contains_xy(p, x[i], z[i])
        if (i & wet).sum() < .5 * max(i.sum(), 1):
            continue
        y = float(np.median(level[i & wet]))
        high = FLUSH if any(q.contains(p.representative_point()) for q in swum) else HIGH
        about = p.buffer(3)
        shut = [f.geom.buffer(.2) for f in near.get("building", []) if f.geom.intersects(about)]
        shut += [f.geom.buffer(1.2) for f in near.get("segment", []) if f.geom.geom_type == "LineString" and f.geom.intersects(p.buffer(-1))]  # (a footbridge)
        shut += [shapely.LineString(q).buffer(b / 2, cap_style="square") for q, b, _ in w.data.get("slabs") or []]
        shut += [q.buffer(.6) for q in (shapely.LineString(e[0]) for e in w.data.get("embanked") or [] if len(e[0]) > 1) if q.intersects(about)]
        for ring in (p.exterior, *p.interiors):
            line = shapely.Polygon(ring).buffer(-.12 if ring is not p.exterior else .12, join_style="mitre").simplify(.03)
            if line.is_empty or line.geom_type != "Polygon":
                continue
            line = line.exterior
            if shut:
                line = shapely.line_merge(line.difference(shapely.union_all(shut)))
            out += [(shapely.get_coordinates(q), y, high) for q in getattr(line, "geoms", [line]) if q.length > 1.5]
    return out


def stand(w, out: K.Kit) -> None:
    from . import embank, facades, fences
    if not (found := kerbs(w)):
        return
    w.data["rims"] = [np.round(p, 1).ravel().tolist() for p, *_ in found]  # (people do not stand in the stone)
    where = facades.region(w.place, w.frame.lat, w.frame.lon, w.origin_elevation)
    look = embank.stone(where, facades.FAMILIES["church"])
    M = K.Kit({"face": (K.STONE, look.walls[0], .9), "cap": (K.STONE, look.trim[0], 1.2)})
    for p, y, high in found:
        shut = bool(np.allclose(p[0], p[-1]))
        if shut:  # it begins in the middle of a side, not at a corner, so that the two ends meet
            k = int(np.argmax(np.hypot(*np.diff(p, axis=0).T)))
            m = (p[k] + p[k + 1]) / 2
            p = np.concatenate([[m], p[k + 1:-1], p[:k + 1], [m]])
        p = shapely.get_coordinates(shapely.LineString(p).segmentize(2.5))
        by = np.array([w.height(*(p + np.array(d)).T) for d in ((1.3, 0), (-1.3, 0), (0, 1.3), (0, -1.3), (0, 0))])
        foot = np.minimum(y, by.min(0)) - .5  # (where the ground lies far lower the basin is a tank, with a wall of stone)
        rise = by.max(0) - y  # and where it lies below its lawn it has a wall up to that
        top = y + np.where(rise > 1, np.minimum(rise, 5) + .1, high)
        fences._solid(M, p, foot, top, WIDE, "face", "cap", .03, LID, (not shut, not shut))
    for p, wide, top in w.data.get("slabs") or []:
        a = (p[1] - p[0]) / max(np.hypot(*(p[1] - p[0])), .01) * .35  # (it lies on the stone at both ends)
        q = shapely.get_coordinates(shapely.LineString([p[0] - a, p[1] + a]).segmentize(2.0))
        fences._solid(M, q, np.full(len(q), top - .34), np.full(len(q), top), wide, "face", "cap", .04, .1, (True, True))
    out.join(M)
    w.note("stone round basins", "invented", "", f"{sum(float(np.hypot(*np.diff(p, axis=0).T).sum()) for p, *_ in found):,.0f} m of a low kerb round the pools of the town's gardens, along their mapped outlines")
