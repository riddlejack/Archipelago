"""Towns that are known for the color of their walls.

What their houses are washed with stands with the houses (vernacular.py, oldtowns.py). This table is for everything else within reach of the same brush: the
walls of yards and gardens, the walls that hold a lane up, the flights of steps between the houses, and what a mosque or a church there is washed with.
"""

from __future__ import annotations

import math
from dataclasses import dataclass, replace

import numpy as np

from . import facades as fa


@dataclass(frozen=True)
class Wash:
    town: str
    at: tuple  # latitude, longitude, and how many kilometres round it
    walls: tuple  # of yards and terraces
    share: float = 1.0  # how much of them is washed
    steps: tuple = ()  # flights of steps between the houses; empty where they are left bare
    holy: tuple = ()  # mosques and churches; empty where they are as elsewhere in the country


WASHES = (
    Wash("Chefchaouen", (35.1690, -5.2620, .62), ("#6fa0d4", "#7fadda", "#5f93cb", "#e9ecec"), .9, ("#7fabd8", "#6c9fd2"), ("#eceae2", "#e6e4da")),
    Wash("Jodhpur", (26.2985, 73.0200, 1.3), ("#7ea3cf", "#8db0d8", "#d8d3c6"), .7),
    Wash("Júzcar", (36.6245, -5.1705, .5), ("#5b9bd8", "#4f8fd0"), 1.0, (), ("#5b9bd8",)),
    Wash("Izamal", (20.9310, -89.0180, 1.1), ("#e2ac3c", "#dca535"), .9, (), ("#e2ac3c", "#dfa838")),
    Wash("Jaipur", (26.9239, 75.8230, 1.7), ("#c86a4a", "#cd7757"), .8),
)
PLAIN = {"garden wall", "terrace wall", "steps", "mosque", "church"}


def here(lat: float, lon: float) -> Wash | None:
    return next((w for w in WASHES if math.hypot(lat - w.at[0], (lon - w.at[1]) * math.cos(math.radians(lat))) * 111.2 < w.at[2]), None)


def _pale(colours: tuple) -> tuple:
    from .vernacular import _bare
    return _bare(colours, .85)


def over(f: fa.Family, what: str, p: dict, lat: float, lon: float, seed: int) -> fa.Family:
    """What the map or the region says a thing is made of, under the town's own wash."""
    if what not in PLAIN or p.get("facade_color") or p.get("ruins") or not (w := here(lat, lon)):
        return f
    r = np.random.default_rng(p.get("seed", seed))
    if what in ("mosque", "church"):
        return replace(f, walls=_pale(w.holy), skin=fa.STUCCO) if w.holy and p.get("facade_material") in (None, "plaster", "stucco") else f
    c = w.steps if what == "steps" else w.walls
    if not c or r.random() > w.share or p.get("sort") in ("brick",):
        return f
    c = (c[int(r.integers(len(c)))],)
    return replace(f, walls=_pale(c), trim=_pale(c), skin=fa.STUCCO, **({"roof": _pale(c)} if what == "steps" else {}))
