"""What stood where a building has been taken away because it came after the photo.

An old photo shows sky where a tower stands now, so the tower goes (fronts.py). Its lot was seldom empty: towers go up where a row
of old houses came down. Here the row next door goes on over the lot, house by house, as high as its neighbours. It is made up, and the
receipt says so; what a photo shows to be gone in its turn stays gone.
"""

from __future__ import annotations

import hashlib

import numpy as np
import shapely

HIGH = 27.0  # metres; what was lower than this and is gone was itself one of the row, and its lot stays as the photo has it
FRONT = 7.4  # of one house on the street, metres
DEEP = 22.0


def rows(w, found: list[tuple], said: dict) -> list[tuple]:
    """(tags, outline, near) of the houses that take the place of towers which are not to stand there."""
    own = {k for part in ("told", "touches") for k, t in (w.data.get("fronts") or {}).get(part, {}).items() if t.get("gone")}  # somebody has said that nothing stands there
    gone = [(p, q) for p, q, near in found if near and (p.get("height") or (p.get("num_floors") or 0) * 3.1) > HIGH and said.get(p["id"], {}).get("gone") and p["id"] not in own]
    if not gone:
        return []
    kept = [(p, q) for p, q, near in found if near and not said.get(p["id"], {}).get("gone")]
    tree = shapely.STRtree([q for _, q in kept])
    ways = [s.geom for s in w.data["near"].get("segment", []) if s.props.get("subtype") == "road" and s.geom.geom_type == "LineString" and s.geom.length > 12
            and s.props.get("class") in ("primary", "secondary", "tertiary", "residential", "living_street", "unclassified", "pedestrian")]
    out = []
    for p, lot in gone:
        by = [h for i in tree.query(lot, predicate="dwithin", distance=30) if 7 < (h := kept[i][0].get("height") or (kept[i][0].get("num_floors") or 0) * 3.2) <= HIGH and kept[i][1].area < 600]
        if len(by) < 2 or not ways:
            continue
        c = lot.centroid
        road = min(ways, key=lambda g: g.distance(lot))
        if road.distance(lot) > 25:
            continue
        s = road.project(c)
        a, b = (np.array(road.interpolate(min(max(s + d, 0), road.length)).coords[0]) for d in (-6, 6))
        d = (b - a) / max(np.hypot(*(b - a)), 1e-6)
        n = np.array([-d[1], d[0]])
        if (np.array(road.interpolate(s).coords[0]) - (c.x, c.y)) @ n < 0:
            n = -n  # toward the street
        P = np.asarray(lot.exterior.coords)[:, :2]
        u, v = P @ d, P @ n
        k = max(1, round((u.max() - u.min()) / FRONT))
        cuts, rng = np.linspace(u.min(), u.max(), k + 1), np.random.default_rng(int(hashlib.sha1(p["id"].encode()).hexdigest()[:8], 16) + 11)
        cuts[1:-1] += rng.uniform(-.4, .4, k - 1)
        cuts[0], cuts[-1] = cuts[0] - 1, cuts[-1] + 1
        high = float(np.median(by))
        for i, (e, f) in enumerate(zip(cuts, cuts[1:])):
            box = shapely.Polygon([d * x + n * y for x, y in ((e, v.max() - DEEP), (f, v.max() - DEEP), (f, v.max() + 1), (e, v.max() + 1))])
            one = max(getattr(q := lot.intersection(box), "geoms", [q]), key=lambda g: g.area)
            key = f"{p['id']}/once{i}"
            if one.geom_type != "Polygon" or one.area < 30 or said.get(key, {}).get("gone"):
                continue
            out.append((dict(id=key, subtype="residential", **{"class": "apartments"}, height=round(high * float(rng.uniform(.93, 1.05)), 1), names=None, name=None, once=True), one, True))
    return out
