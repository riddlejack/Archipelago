"""Buildings that only a machine saw. The map fills its gaps with outlines that a program (Microsoft's or Google's) found in pictures from the air. Where
few people have drawn houses these are nearly all of what there is, and mostly right. Where people have drawn every house, what a program
adds is what they left out on purpose: a pool with its fountains, a gravel walk, a round tree, the tents of one summer. A block of houses would stand in the
Trocadero's basin before the Eiffel Tower. There, such an outline has to give a reason to be believed."""

from __future__ import annotations

import numpy as np
import shapely
from scipy.spatial import cKDTree

NEAR, ENOUGH, SHARE = 400.0, 25, .9  # metres round an outline, houses drawn by people within them, and their share of all there
OPEN = {"park", "garden", "grass", "pedestrian", "plaza", "cemetery", "forest", "wood", "playground", "pitch", "flowerbed", "track", "meadow", "beach", "sand", "golf_course", "recreation_ground", "village_green"}
THINGS = {"fountain", "tree", "artwork", "street_lamp", "bench", "monument", "memorial", "viewpoint"}


def machine(p: dict) -> bool:
    """Whether nobody drew this, and a program found it."""
    whose = str(((p.get("sources") or [{}])[0] or {}).get("dataset", "")).lower()
    return "ml building" in whose or "open buildings" in whose


def _tall(p: dict) -> float | None:
    for k in ("height", "num_floors", "seen_height"):
        if p.get(k):
            return float(p[k]) * (3.2 if k == "num_floors" else 1)
    return None


def false(some: list, water: list, land: list, points: list) -> np.ndarray:
    """Which of some buildings are none. The others are shapes from the map: water, open land, and points for fountains, trees and lamps."""
    out, by = np.zeros(len(some), bool), np.array([machine(f.props) for f in some], bool)
    if not by.any():
        return out
    G = np.array([f.geom for f in some], object)
    C = shapely.centroid(G)
    at = shapely.get_coordinates(C)
    seen = np.flatnonzero(by)
    round_ = lambda which: cKDTree(at[which]).query_ball_point(at[seen], NEAR, return_length=True) if which.any() else np.zeros(len(seen), int)
    drawn, found = round_(~by), round_(by)
    known = (drawn >= ENOUGH) & (drawn >= SHARE * (drawn + found))

    def within(shapes, of) -> np.ndarray:
        hit = np.zeros(len(seen), bool)
        for big in (q for q in shapes if shapely.get_num_coordinates(q) > 5000):  # (an ocean, asked for each house by itself, took seconds)
            shapely.prepare(big)
            hit |= shapely.intersects(big, of)
        if shapes := [q for q in shapes if shapely.get_num_coordinates(q) <= 5000]:
            hit[shapely.STRtree(shapes).query(of, predicate="intersects")[0]] = True
        return hit
    wet, open_ = within(water, C[seen]), within(land, C[seen])
    held = np.bincount(shapely.STRtree(points).query(G[seen], predicate="intersects")[0], minlength=len(seen)) if points else np.zeros(len(seen), int)
    area = shapely.area(G[seen])
    for i, k in enumerate(seen):
        tall = _tall(some[k].props)
        out[k] = known[i] and bool(  # (water villas and fishermen's houses on piles are often known to no one but the program)
            wet[i] or held[i] > 1 or open_[i] or tall is None and area[i] > 25  # something else stands there; it is a garden; nobody measured a roof
            or tall is not None and tall > 4 and tall > 1.6 * area[i] ** .5) \
            or drawn[i] + found[i] < 6 and tall is not None and tall > 15 and bool(some[k].props.get("height"))  # as high as a tree, and no broader; or five floors high, alone in the wild: a rock and its shadow (dark boxes on Monument Valley's plain)
    return out


def clear(w) -> int:
    """Takes out of a world, before anything is built, what is no building. How many."""
    gone: dict[str, object] = {}
    parted = {f.props.get("building_id") for k in ("mid", "near") for f in (w.data.get(k) or {}).get("building_part") or []}  # somebody drew its storeys: Neuschwanstein's square tower is one
    for scope in ("mid", "near"):
        d = w.data.get(scope) or {}
        some = d.get("building") or []
        shapes = lambda *kinds: [f for k in kinds for f in d.get(k) or []]
        flat = lambda fs: [f.geom for f in fs if f.geom.geom_type in ("Polygon", "MultiPolygon") and f.geom.area > 0 and f.geom.is_valid]
        no = false(some, flat(shapes("water")), flat(f for f in shapes("land_use", "land") if f.props.get("class") in OPEN),
                   [f.geom for f in shapes("infrastructure", "land") if f.geom.geom_type == "Point" and f.props.get("class") in THINGS])
        gone |= {f.props["id"]: f for f, q in zip(some, no) if q and f.props["id"] not in parted}
    for scope in ("mid", "near"):  # (what one of them knows holds for both)
        if (w.data.get(scope) or {}).get("building"):
            w.data[scope]["building"] = [f for f in w.data[scope]["building"] if f.props["id"] not in gone]
    if gone:
        w.note("outlines that are no buildings", "inferred", "Overture Maps", f"{len(gone)} that a program saw in pictures from the air, in places where people have drawn every house and did not draw these")
    return len(gone)
