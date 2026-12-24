"""Positions copied from a map of China.

By law, maps sold in mainland China lay every street, and every pin, a few hundred metres off its true position (GCJ-02), and so do Google's and Apple's
there. The Forbidden City's own pin lies on a school across its moat. The data that a world is made from has true positions, and so do a phone's photos.
So a position typed in there may mean either of two spots 500 m apart."""

from __future__ import annotations

import math

from .geo import Frame

A, E2 = 6378245.0, 0.00669342162296594323  # the ellipsoid that the shift was made up on
FAMED = {"castle", "historic_site", "palace", "monument", "landmark", "fort", "museum", "attraction", "buddhist_temple", "taoist_temple", "temple", "mosque", "church_cathedral"}


def shift(lat: float, lon: float) -> tuple[float, float]:
    """How far a map there puts a true position off, in degrees north and east."""
    x, y, q = lon - 105.0, lat - 35.0, math.sqrt(abs(lon - 105.0))
    waves = lambda *of: sum(a * math.sin(f * math.pi) for a, f in of) * 2 / 3
    both = waves((20, 6 * x), (20, 2 * x))
    north = -100 + 2 * x + 3 * y + .2 * y * y + .1 * x * y + .2 * q + both + waves((20, y), (40, y / 3), (160, y / 12), (320, y / 30))
    east = 300 + x + 2 * y + .1 * x * x + .1 * x * y + .1 * q + both + waves((20, x), (40, x / 3), (150, x / 12), (300, x / 30))
    s = 1 - E2 * math.sin(math.radians(lat)) ** 2
    return math.degrees(north * s * math.sqrt(s) / (A * (1 - E2))), math.degrees(east * math.sqrt(s) / (A * math.cos(math.radians(lat))))


def true(lat: float, lon: float) -> tuple[float, float]:
    """The true position of a pin on such a map."""
    a, b = lat, lon
    for _ in range(4):
        n, e = shift(a, b)
        a, b = lat - n, lon - e
    return round(a, 6), round(b, 6)


def _known(lat: float, lon: float) -> tuple[float, str]:
    """How well known the spot is: the sum of all that famous things there are known by (some pins lie off in the data as well, so one alone says little), and the name of the first."""
    from shapely import Point
    from .sources import overture
    here = Point(0, 0)
    some = [(float(p.props.get("confidence") or 0), p.name) for p in overture.query("place", Frame(lat, lon), 200, overture.index()) if p.name and p.props.get("basic_category") in FAMED and p.geom.distance(here) < 160]
    return sum(c for c, _ in some), max(some, default=(0.0, ""))[1]


def meant(lat: float, lon: float) -> tuple[float, float]:
    """The spot that a typed position means. Outside mainland China it is the position itself."""
    from .build import locate_names
    if not (18 < lat < 54 and 73 < lon < 135.1) or locate_names(Frame(lat, lon)).get("cc") != "CN":
        return lat, lon
    other = true(lat, lon)
    (as_is, _), (put_right, name) = _known(lat, lon), _known(*other)
    if put_right > .7 + 2 * as_is:
        print(f"  maps of China lay their pins off by some 500 m on purpose. Put right, this is {name}, at {other[0]},{other[1]}. For the spot as it was typed, add --here")
        return other
    print(f"  in China: if this position was copied from a map (Google's and Apple's too), the true one is {other[0]},{other[1]}")
    return lat, lon
