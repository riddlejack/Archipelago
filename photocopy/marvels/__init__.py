"""Buildings half the world would know from a postcard and no rule comes near: each is laid out by hand from its known measures, in a file of its own.

A row of AT says which building of the map it stands in the place of, where its own plan begins and which way it runs. Its file has
`raise_(M, S, fine)`, which puts it into the kit M: `S.w(u, v)` is u metres along its axis from the middle of its front and v metres to the right of one who
walks in, S.y its ground; `wear(which)`, what its stuffs are; and `ground(which)`, its outline in (u, v). `fine` False is for one seen from a long way off."""

from __future__ import annotations

import importlib
import importlib.util
import math

import numpy as np
import shapely

FILES = ("florence", "pisa", "venice", "siena")

# Each file's ROWS: name; `at` a spot inside the building of the map it stands for; `front` where the middle of its front stands, on the ground; `way` which way one walks in
# there, in degrees from north; `gone` spots in other buildings of the map that are a part of it
AT: list[dict] = [{**row, "by": f} for f in FILES if importlib.util.find_spec(f"{__name__}.{f}") for row in importlib.import_module(f".{f}", __name__).ROWS]


def told(w, poly) -> dict | None:
    c = poly.centroid
    lat, lon = map(float, w.frame.latlon(c.x, c.y))
    for m in AT:
        if abs(m["at"][0] - lat) < .003 and abs(m["at"][1] - lon) < .004 and poly.buffer(1).contains(shapely.Point(*map(float, w.frame.xz(*m["at"])))):
            return m
    return None


def gone(w, poly) -> bool:
    """Is it a piece of one of them that the map has as a building of its own?"""
    c = poly.centroid
    lat, lon = map(float, w.frame.latlon(c.x, c.y))
    return any(poly.buffer(.5).contains(shapely.Point(*map(float, w.frame.xz(*q)))) for m in AT if abs(m["at"][0] - lat) < .004 and abs(m["at"][1] - lon) < .005 for q in m.get("gone", ()))


def scheme(w, m: dict, at: float):
    from ..gothic import Scheme
    a = math.radians(m["way"])
    out = np.array(importlib.import_module(f".{m['by']}", __name__).ground(m["name"]), float)
    return Scheme(np.array([float(v) for v in w.frame.xz(*m["front"])]), np.array([math.sin(a), -math.cos(a)]), at, float(out[:, 0].max()), 5.0, 10.0, 15.0, [(float(np.abs(out[:, 1]).max()), 10.0)], None, [],
                  float(np.abs(out[:, 1]).max()), 5.0, square=True, style=dict(front="marvel", name=m["name"], by=m["by"], outline=out))


def raise_(S, fine: bool):
    from .. import kit as K
    from .. import soot
    own = importlib.import_module(f".{S.style['by']}", __name__)
    M = K.Kit(own.wear(S.style["name"]))
    M.fine = fine
    own.raise_(M, S, fine)
    if fine:
        soot.lay(M)
    return M
