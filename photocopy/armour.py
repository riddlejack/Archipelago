"""Breakwaters and groynes the map knows of: heaps of quarried blocks as big as a chest. The coast heaps the ground up (coast.py), the page lays the
blocks on it one by one (viewer/src/rocks.ts)."""

from __future__ import annotations

import numpy as np

from . import surface

CELL, MOST = 4, 6000  # the page is told of squares so wide, and of so many, the nearest first


def paint(w, r: int, k: np.ndarray) -> np.ndarray:
    """What lies between the blocks is smaller stone, whatever the map's kind of thing is usually made of; a walk along the top stays one."""
    m = (w.data.get("mole") or {}).get(r)
    if m is None:
        return k
    m = np.kron(m, np.ones((k.shape[0] // m.shape[0],) * 2, bool))
    return np.where(m & ~np.isin(k, (surface.ASPHALT, surface.PAVING)), surface.GRAVEL, k).astype(k.dtype)


def pack(w) -> list[int] | None:
    """Where they lie, as squares: x, z, x, z, counted from the middle."""
    got = set()
    for r, m in (w.data.get("mole") or {}).items():
        if r not in (0, 1):  # (the finer sheet of the cliffs has them once more)
            continue
        k = w.data["classes"][r]
        m = m & (k[::len(k) // len(m), ::len(k) // len(m)] == surface.GRAVEL)
        x, z = (q[m] for q in w.grids[r].centres())
        got |= set(zip(np.floor(x / CELL).astype(int).tolist(), np.floor(z / CELL).astype(int).tolist()))
    near = sorted(got, key=lambda q: q[0] ** 2 + q[1] ** 2)[:MOST]
    return [v for q in near for v in q] or None
