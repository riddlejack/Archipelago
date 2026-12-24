"""Flags where a town's public buildings fly them: on a pole over the front of the roof, on one in the ground before it, or slanting from the wall.

The map says next to nothing of flags, so which buildings have one is a rule and says so in the receipt; whoever knows better tells a `flag` in a thing's
parts (things.py). The viewer hangs the cloth and lets the day's own wind have it (viewer/src/flags.ts).
"""

import math
import re

import numpy as np
import shapely

from .build import World

PUBLIC = {"government", "public", "civic", "post_office", "courthouse", "fire_station", "police", "police_station", "library", "school", "town_hall", "townhall"}
HALL = re.compile(r"\b(city|town|village|county|borough) hall\b|\bcapitol\b|courthouse|rathaus|gemeindehaus|\bmairie\b|h[ôo]tel de ville|ayuntamiento|\bcasa consistorial|municip|\bcomune\b|r[åa]dhus|stadhuis|gemeentehuis|parliament|parlament|prefect|pr[ée]fecture|市役所|区役所|시청|구청", re.I)
SCHOOLS = {"US", "CA", "MX", "JP", "KR", "CN", "TW", "BR", "AR", "CL", "CO", "PE", "TR", "TH", "PH", "IN", "ID", "MY", "VN", "AU", "NZ", "GR"}  # where a school has its pole
FLAT = {"US", "CA", "MX", "AU", "NZ", "JP", "KR", "CN", "TW", "BR", "AR", "CL", "IN", "TR", "GR", "IL", "AE", "SA", "SG", "GB"}  # where a pole stands on the roof; elsewhere they slant from the wall
UNION = set("AT BE BG HR CY CZ DK EE FI FR DE GR HU IE IT LV LT LU MT NL PL PT RO SK SI ES SE".split())  # whose halls fly the union's beside their own
SINCE = 1992  # few have changed since


def _face(w: World, p):
    """The middle of the side of a house that looks at the street, the way it looks, and how long that side is."""
    streets = [q.geom for q in w.data["near"].get("segment", []) if q.props.get("subtype") == "road" and q.props.get("class") not in ("footway", "steps", "path", "cycleway", "service", "track", "corridor") and q.geom.distance(p) < 60]
    c = np.array(shapely.remove_repeated_points(p.exterior.simplify(1.5), .5).coords)
    best = None
    for a, b in zip(c, c[1:]):
        long = float(np.hypot(*(b - a)))
        if long < 5:
            continue
        m, d = (a + b) / 2, (b - a) / long
        n = np.array([d[1], -d[0]])
        if p.contains(shapely.Point(m + n * .3)):
            n = -n
        # the street it looks at: a line straight out meets it
        ray = shapely.LineString([m + n * .5, m + n * 50])
        near = min((shapely.Point(m).distance(s.intersection(ray)) for s in streets if s.intersects(ray)), default=None)
        if near is None:
            continue
        score = min(long, 40) / (12 + near)
        if best is None or score > best[0]:
            best = (score, m, n, long, near)
    return best and best[1:]


def flown(w: World) -> list[list]:
    """The tip of each pole, the way it points, its length, how wide the cloth is, and whose: x, y, z, dx, dy, dz, long, wide, country."""
    from . import things
    cc = (w.place.get("cc") or "").upper() if isinstance(w.place, dict) else ""
    if not re.fullmatch("[A-Z]{2}", cc) or w.when.year < SINCE or cc.lower() not in things.FLAGS:
        return []
    ours, out, stood = cc.lower(), [], []
    roads = [(q.geom, 9 if q.props.get("class") in ("motorway", "trunk", "primary", "secondary") else 6) for q in w.data["near"].get("segment", []) if q.props.get("subtype") == "road" and q.props.get("class") not in ("footway", "steps", "path", "cycleway")]
    more = {"San Francisco": ["us-sf"], "Chicago": ["us-chicago"]}.get(w.place.get("locality"), []) if cc == "US" else []
    theirs = [k for k in ["eu"] * (cc in UNION) + [str(w.place.get("rc") or "").lower()] * (cc == "US") + more if k in things.FLAGS]  # what a hall flies beside the country's
    houses = w.data["near"].get("building", [])
    tree = shapely.STRtree([q.geom for q in houses])
    for f in houses:
        kind, name = f.props.get("class"), f.name or ""
        hall = bool(HALL.search(name)) or kind in ("government", "courthouse", "town_hall", "townhall")
        p = max(getattr(f.geom, "geoms", [f.geom]), key=lambda q: q.area)
        if p.area < 180 or p.geom_type != "Polygon" or not (hall or kind in PUBLIC and (kind != "school" or cc in SCHOOLS)) or f.props.get("is_underground") or things.covered(w, p):
            continue
        c = p.representative_point()
        if not w.grids[0].contains(c.x, c.y, 10) or any(math.hypot(c.x - x, c.y - z) < 30 for x, z in stood):
            continue
        if (face := _face(w, p)) is None:
            continue
        m, n, long, near = face
        side, ground = np.array([-n[1], n[0]]), float(w.height(*(m + n * 1.5))[0])
        roof = float(np.median([w.height(*(m - n * 2 + side * u), "top")[0] for u in (-1.5, 0, 1.5)]))
        high = max(roof - ground, float(f.props.get("height") or 0))
        cloths = [ours, *theirs] if hall else [ours]
        free = m + n * min(6, near / 2) + side * min(5, long * .3)
        spot = shapely.Point(free)
        if cc in FLAT and high >= 13 and roof - ground > 6:  # over the middle of the front
            x, z = m - n * 2.2
            top = float(w.height(x, z, "top")[0])
            for i, k in enumerate(cloths):
                a, b = np.array([x, z]) + side * 3 * (i - (len(cloths) - 1) / 2)
                out.append([a, top + 7.5, b, 0, 1, 0, 7.8, 2.4, k])
        elif near > 9 and all(g.distance(spot) > r for g, r in roads) and not len(tree.query(spot, predicate="dwithin", distance=2.5)):
            tall = min(11, max(7, high + 1))
            for i, k in enumerate(cloths):
                a, b = free + side * 2.4 * i
                out.append([a, float(w.height(a, b)[0]) + tall, b, 0, 1, 0, tall, 1.8 if tall < 9 else 2.4, k])
        elif high > 6:  # over the door, up and out
            lift = math.radians(42)
            for i, k in enumerate(cloths):
                a, b = m + side * 1.8 * (i - (len(cloths) - 1) / 2) + n * 2.6 * math.cos(lift)
                out.append([a, ground + min(5.2, high - 1.5) + 2.6 * math.sin(lift), b, n[0] * math.cos(lift), math.sin(lift), n[1] * math.cos(lift), 2.6, 1.5, k])
        else:
            continue
        stood.append((c.x, c.y))
    if stood:
        w.note("flags", "invented", "Photocopy", f"on {len(stood)} public buildings the map names; that they fly one, and from where, is custom in the country and not known of each")
    return [[*(float(v) for v in q[:8]), q[8]] for q in out]
