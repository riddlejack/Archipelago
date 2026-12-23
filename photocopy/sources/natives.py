"""Where a species is native, by the world's published flora: Kew's World Checklist of Vascular Plants, which names for each of
the world's plants the botanical countries (369: a state, a province, an island group) it grows in and those it was brought to.
A small copy with just the species of our tables ships with the package (viewer/tools/natives.py bakes it), so nothing is asked of the network."""

from __future__ import annotations

import functools
import json
import lzma
import math
from pathlib import Path

import numpy as np

CREDIT = ("World Checklist of Vascular Plants, v16 (2026), Govaerts R. (ed.), Royal Botanic Gardens, Kew (CC BY 4.0)", "https://doi.org/10.34885/nswv-8994")
SHIPPED = Path(__file__).with_name("natives.xz")


@functools.lru_cache(1)
def _all():
    """The grid of botanical countries (0 is open water), their (code, name), and {our name: (Kew's name, native codes, introduced codes,
    {code: the cousin that stands in for it there})}."""
    raw = lzma.decompress(SHIPPED.read_bytes())
    end = raw.index(b"\n")
    head = json.loads(raw[:end])
    ny, nx = head["shape"]
    n = -(-ny * nx // 8)
    starts = np.flatnonzero(np.unpackbits(np.frombuffer(raw, np.uint8, n, end + 1), count=ny * nx))
    to = np.frombuffer(raw, "<u2", offset=end + 1 + n)
    grid = np.repeat(np.r_[np.uint16(0), to], np.diff(np.r_[0, starts, ny * nx]))
    return head["cell"], grid.reshape(ny, nx), [tuple(v) for v in head["lands"]], {
        k: (v[0] or k, frozenset(v[1].split()), frozenset(v[2].split()), {c: s for s, cs in v[3].items() for c in cs.split()}) for k, v in head["species"].items()}


def species() -> dict[str, tuple[str, frozenset, frozenset, dict]]:
    return _all()[3]


def name(code: str) -> str:
    return dict(_all()[2])[code]


@functools.lru_cache(256)
def lands(lat: float, lon: float, km: float = 30) -> tuple[str, ...]:
    """The botanical countries within `km` of a spot, the nearest first: plants do not stop at a border, nor is it drawn that finely.
    Far out at sea, the nearest one."""
    cell, grid, names, _ = _all()
    ny, nx = grid.shape
    r, c = (90 - lat) / cell - .5, (lon + 180) / cell - .5
    squeeze = max(math.cos(math.radians(lat)), .02)
    for reach in (km / 111.2 / cell, 40, 200, ny):
        rows = np.arange(max(0, math.floor(r - reach)), min(ny, math.ceil(r + reach) + 1))
        wide = min(nx // 2, math.ceil(reach / squeeze))
        cols = np.arange(round(c) - wide, round(c) + wide + 1)
        v = grid[rows[:, None], cols % nx]
        d = np.where(v > 0, np.hypot(rows[:, None] - r, (cols - c) * squeeze), np.inf)
        if d.size and d.min() <= reach + .75:
            near = {int(k): float(d[v == k].min()) for k in np.unique(v[d <= reach + .75])}
            return tuple(names[k - 1][0] for k in sorted(near, key=near.get))[:None if reach <= km / 111.2 / cell else 1]
    raise LookupError("no land")


def status(latin: str, there: tuple[str, ...]) -> str:
    """What Kew says of a species in these botanical countries: "native", "introduced", "absent", or "unlisted" where Kew does not know the name."""
    row = species().get(latin)
    if row is None:
        return "unlisted"
    return "native" if row[1].intersection(there) else "introduced" if row[2].intersection(there) else "absent"


def cousin(latin: str, there: tuple[str, ...]) -> str | None:
    """A species of the same genus, life form and climate that is native in the nearest of these countries, where this one is absent."""
    row = species().get(latin)
    return next((row[3][c] for c in there if c in row[3]), None) if row else None
