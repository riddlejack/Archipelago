"""Where the towns of the world are: the 34,000 with over 15,000 people, by GeoNames. A small copy ships with the package, so nothing is asked of the network."""

from __future__ import annotations

import functools
import lzma
from pathlib import Path
from typing import NamedTuple

CREDIT = ("GeoNames, cities with over 15,000 people (CC BY 4.0)", "https://www.geonames.org/")
SHIPPED = Path(__file__).with_name("towns.xz")


class Town(NamedTuple):
    lat: float
    lon: float
    people: int
    cc: str
    state: str  # of the United States; empty elsewhere


@functools.lru_cache(1)
def towns() -> tuple[Town, ...]:
    """All of them, the largest first."""
    rows = (q.split() for q in lzma.decompress(SHIPPED.read_bytes()).decode().splitlines())
    return tuple(Town(float(a), float(b), 1000 * int(n), cc, rest[0] if rest else "") for a, b, n, cc, *rest in rows)
