"""The stone that runs round a basin in a town's garden: one low course, level all the way, between the lawn and the water. Without it grass and water met along the
cells of the ground, in a frayed line."""
from __future__ import annotations

import numpy as np
import shapely

from . import kit as K

HIGH, FLUSH, WIDE, LID = .40, .24, .46, .12  # over the water, whose bank lies at water.BRIM; and its slab stands out a little over the face
REACH, LEAST = 600.0, 20.0  # metres from the middle; square metres of water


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
    out.join(M)
    w.note("stone round basins", "invented", "", f"{sum(float(np.hypot(*np.diff(p, axis=0).T).sum()) for p, *_ in found):,.0f} m of a low kerb round the pools of the town's gardens, along their mapped outlines")
