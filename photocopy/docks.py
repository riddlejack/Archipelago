"""Stations of shared bicycles: where the map has them, how many docks each has, whose they are and, where its outline is drawn, how it lies.

The viewer sets them out (viewer/src/docks.ts): docks, bicycles in the paint of that city's, and the post with the map on it.
"""

import math
import re

import shapely

from .build import World

SHUT = re.compile(r"\b(shop|dropoff_point|key_dispensing_machine|dockless|floating)\b")


def docked(tags: dict) -> bool:
    """A station with docks, and not a shop that lets bicycles by the day or a painted patch to leave them on."""
    if "shop" in tags or SHUT.search(str(tags.get("bicycle_rental", ""))):
        return False
    return tags.get("bicycle_rental") == "docking_station" or "ref:gbfs" in tags or bool(tags.get("network") and tags.get("capacity"))


def whose(f, tags: dict) -> str:
    """The name the city knows them by."""
    return next((str(tags[k]) for k in ("network", "brand", "operator") if tags.get(k)), f.name or "")


def _docks(tags: dict) -> int | None:
    m = re.match(r"\s*(\d+)", str(tags.get("capacity", "")))
    return min(120, max(5, int(m[1]))) if m and int(m[1]) else None


def _lies(outline) -> list | None:
    """How long an outline is and which way it runs (radians from +z toward +x), if it is long enough to say."""
    c = list(shapely.minimum_rotated_rectangle(outline).exterior.coords) if outline.geom_type in ("Polygon", "MultiPolygon") and outline.area > 1 else None
    if not c:
        return None
    u, v = sorted(((q[0] - p[0], q[1] - p[1]) for p, q in zip(c, c[1:3])), key=lambda s: -math.hypot(*s))
    long = math.hypot(*u)
    return [round(long, 1), round(math.atan2(*u) % math.pi, 3)] if 4 < long < 90 and long > 1.8 * math.hypot(*v) else None


def stations(w: World) -> list:
    """One for each: x, z, and what is known of it."""
    out, seen = [], []
    for f in w.data["near"].get("infrastructure", []):
        if f.props.get("class") != "bicycle_rental" or not docked(tags := dict(f.props.get("source_tags") or [])):
            continue
        c = f.geom.centroid
        if not w.grids[0].contains(c.x, c.y, 3) or any(math.hypot(c.x - x, c.y - z) < 6 for x, z in seen):
            continue
        seen.append((c.x, c.y))
        n, lies = _docks(tags), _lies(f.geom)
        out.append((c.x, c.y, dict(name=whose(f, tags), **({"n": n} if n else {}), **({"lies": lies} if lies else {}))))
    return out
