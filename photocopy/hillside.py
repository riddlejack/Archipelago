"""Houses on steep ground stand on the street they open to.

A house on a hillside has ground under it that falls by more than the house is wide: a quarter of all houses do in Setenil, Positano or Santorini. Stood on the middle of
that ground it is wrong on both sides, sunk in the slope behind and up on a blind tower of a wall before. But a house has a door, and the street beside it says how high that is.
Where the street runs along the foot, the house was dug into the slope: the ground is cut to its floor, and what is left standing behind it is the bare face it was cut from.
Where the street runs along the top, the house hangs over the slope: it shows a floor or two to the street and all of them to the valley. Nobody builds a wall of ten
metres to put a house on: where the ground falls farther than a floor and a foot, the rock it stands on comes out as far as its walls.
"""

from __future__ import annotations

import numpy as np
import shapely

from . import surface

REACH = 7.0  # metres from a wall to the street it opens to
FAR = 25.0  # and where it is a cliff that runs through a house: one of its two ends it must stand on
STEEP = .6  # of its narrow side
FOOT = 4.2  # metres of wall below the street's floor, at most
WAYS = {"motorway", "trunk", "motorway_link", "trunk_link"}  # nobody has a door there


def _narrow(q) -> float:
    e = np.asarray(shapely.minimum_rotated_rectangle(q).exterior.coords)
    return float(min(np.hypot(*(e[1] - e[0])), np.hypot(*(e[2] - e[1]))))


def _streets(w) -> list:
    out = []
    for f in w.data["near"].get("segment") or []:
        p = f.props
        if f.geom.geom_type != "LineString" or f.geom.length < 2 or p.get("subtype") not in (None, "road") or p.get("class") in WAYS:
            continue
        if any(k in str(p.get("road_flags") or "") for k in ("is_tunnel", "is_bridge", "is_covered", "is_under")) or p.get("tunnel") or p.get("bridge"):
            continue
        out.append(f.geom)
    return out


def level(w, q, streets: list, tree, row: bool = False) -> tuple[float, bool] | None:
    """The height of the floor behind a house's door and whether the slope rises behind it, or None on ground that asks for nothing."""
    p = np.asarray(shapely.segmentize(q, 1.5).exterior.coords)
    y = w.height(p[:, 0], p[:, 1])
    lo, hi = float(np.min(y)), float(np.max(y))
    if row:  # one of many in rows down a slope (infill.clinging): dug in from the lane before it, its roof on a level with the lane behind
        return (lo + .25, True) if hi - lo > .8 else None
    if hi - lo < max(3.0, STEEP * _narrow(q)):
        return None
    cliff = hi - lo > max(6.0, 1.1 * _narrow(q))
    near = []
    for k in tree.query(q, predicate="dwithin", distance=FAR if cliff else REACH):
        a, b = np.asarray(shapely.shortest_line(q, streets[k]).coords)
        near.append((float(np.hypot(*(b - a))), float(w.height(b[:1], b[1:])[0])))
    if not near:
        return None
    least = min(d for d, _ in near)
    at = min(h for d, h in near if d < least + 2.5)  # between two streets it has its shop on the lower one
    if not cliff and not lo - 2.5 < at < hi + 2.5:
        return None  # a street far below, on the other side of its own wall
    at = float(np.clip(at, lo, hi))
    return at, at < .5 * (lo + hi)


def seat(w) -> None:
    """`w.data["seated"]`: houses, their floors' heights, and which of them the slope rises behind; the ground is cut for those."""
    w.data["seated"] = None
    scan = w.data["scans"][0]
    if scan is not None and scan.measured.any():
        return  # a laser saw the ground between the houses, and their roofs
    from . import buildings, facades
    if facades.region(w.place, w.frame.lat, w.frame.lon, w.origin_elevation) in buildings.DUG:
        return  # those stand three floors over a foot of stone, by a rule of their own
    streets = _streets(w)
    houses = [f for f in w.data["near"].get("building") or [] if f.geom.geom_type == "Polygon" and 12 < f.geom.area < 1500 and w.grids[0].contains(f.geom.centroid.x, f.geom.centroid.y)
              and not f.props.get("min_height") and f.props.get("class") not in ("roof", "carport", "bridge_structure", "church", "castle", "chapel", "cathedral", "mosque", "temple")]
    if not streets or not houses:
        return
    tree, polys, floors, dug, rows = shapely.STRtree(streets), [], [], [], []
    for f in houses:
        if (got := level(w, f.geom, streets, tree, bool(f.props.get("clinging")))) is not None:
            polys.append(f.geom), floors.append(got[0]), dug.append(got[1]), rows.append(bool(f.props.get("clinging")))
    if not polys:
        return
    w.data["seated"] = {"polys": polys, "floors": np.array(floors), "dug": np.array(dug)}
    g, h = w.grids[0], w.ground[0]
    order = np.argsort(floors)
    up = [(polys[i].buffer(.6, join_style="mitre"), int(i) + 1) for i in order if not dug[i]]
    cut = [(polys[i].buffer(.3 if rows[i] else .9, join_style="mitre"), int(i) + 1) for i in order[::-1] if dug[i]]  # of two back to back the lower is dug last
    level_ = np.array(floors)
    if up:
        of = surface.rasterize(up, g, dtype="int32")
        m = of > 0
        h[m] = np.maximum(h[m], level_[of[m] - 1] - FOOT)
    if cut:
        of = surface.rasterize(cut, g, dtype="int32")
        m = of > 0
        h[m] = np.minimum(h[m], level_[of[m] - 1] - .05)
    w.note("floors of houses on steep ground", "invented", "", f"{len(polys):,} houses stand on the street they open to, {int(np.sum(dug)):,} of them dug into the slope behind")


def floor_of(w, poly) -> tuple[float, bool] | None:
    k = w.data.get("seated")
    if not k:
        return None
    if "tree" not in k:
        k["tree"] = shapely.STRtree(k["polys"])
    on = k["tree"].query(poly.representative_point(), predicate="within")
    return (float(k["floors"][on[0]]), bool(k["dug"][on[0]])) if len(on) else None
