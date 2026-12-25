"""A kerb is laid to a string, and so is the street between two of them.

Everything that shapes the ground of a street comes to its edge: a survey's own lumps, the brink of a wall that stands beside it, the made ground before a bridge.
Each leaves a hand's breadth there, and a kerb set on that goes up and down like cloth. So at the very end each kerb gets the string: over any ten metres it is as
good as straight, and the ground under it, the gutter and the edge of the pavement go up or down to it.
"""
from __future__ import annotations

import numpy as np
from scipy.spatial import cKDTree

from . import nd as ndimage

REACH = 5.0  # metres to either side by which the string is held
MOST = .7  # metres: a greater step is a wall that the street runs into, or a street of another level
LEAST = .015  # metres that nobody sees
FULL, GONE = 1.2, 3.4  # metres beside it that go with it wholly, and from where on not at all
DECK = 7.0  # metres from the end of a deck, which has been met already (joins.py)
WALL = .3  # metres from one point to the next that no street climbs
BRINK = .9  # metres that a street may lie over or under its own kerb, across its gutter
STEP = .7  # metres between two points
TURNS = 4  # the first point of a cell has a say in the next, so it takes a few


def _lines(w) -> list[np.ndarray]:
    """Where the kerbs stand, as points at even steps: two hands out into the road, where it is the road's own ground."""
    out, points = [], w.data.get("kerbs")
    for r in w.data.get("kerb_runs") or []:
        k = points[r[0]:r[0] + r[1]].astype(float)
        on = k[:, 10] > .05
        for a, b in zip(*(np.flatnonzero(np.diff(np.concatenate([[0], on, [0]])) == q) for q in (1, -1))):
            p = k[a:b, :2] - k[a:b, 2:4] * .2
            s = np.r_[0, np.cumsum(np.hypot(*np.diff(p, axis=0).T))]
            if b - a > 4 and s[-1] > 6:
                t = np.linspace(0, s[-1], max(8, round(s[-1] / STEP) + 1))
                out.append(np.column_stack([np.interp(t, s, p[:, 0]), np.interp(t, s, p[:, 1])]))
    return out


def string(y: np.ndarray, step: float) -> np.ndarray:
    """The heights of a line as a straight edge would have them that is laid along it, a lump of a metre or two having little say."""
    m = round(REACH / step)
    d = np.arange(-m, m + 1) * step
    near = (1 - (np.abs(d) / (REACH + step)) ** 3) ** 3
    n, trust, fit = len(y), np.ones(len(y)), y
    for _ in range(3):
        W = [np.convolve(np.pad(trust * v, m), (near * d ** k)[::-1], "valid") for v, k in ((np.ones(n), 0), (np.ones(n), 1), (np.ones(n), 2), (y, 0), (y, 1))]
        den = W[0] * W[2] - W[1] ** 2
        fit = np.where(den > 1e-6 * W[0] ** 2, (W[3] * W[2] - W[1] * W[4]) / np.where(den == 0, 1, den), W[3] / np.maximum(W[0], 1e-9))
        off = np.abs(y - fit)
        trust = 1 / (1 + (off / max(1.5 * float(np.median(off)), .03)) ** 2)
    return fit


def true(w) -> None:
    lines = _lines(w)
    if not lines or not w.grids:
        return
    g, tips = w.grids[0], [(*b.c[e], float(np.max(b.half[e]))) for b in w.data.get("bridges") or [] for e in (0, -1)]
    at = np.concatenate(lines)
    ends = np.cumsum([0] + [len(p) for p in lines])
    held = np.ones(len(at))
    for x, z, half in tips:
        held = np.minimum(held, np.clip((np.hypot(at[:, 0] - x, at[:, 1] - z) - half) / DECK - .5, 0, 1))
    x, z = g.centres()
    box = ndimage.binary_dilation(_near(at, g), iterations=int(np.ceil(GONE / g.cell)))
    cells = np.column_stack([x[box], z[box]])
    d, i = cKDTree(at).query(cells, k=4, workers=-1)
    t = np.clip((GONE - d[:, 0]) / (GONE - FULL), 0, 1)
    t, k = t * t * (3 - 2 * t), 1 / np.maximum(d, .2) ** 3
    before, was = w.height(*at.T), w.ground[0][box].copy()
    for _ in range(TURNS):
        y = w.height(*at.T)
        off = np.concatenate([string(y[a:b], STEP) - y[a:b] for a, b in zip(ends[:-1], ends[1:])])
        off = np.where((np.abs(off) < LEAST) | (np.abs(off + y - before) > MOST), 0, off) * held
        if not off.any():
            break
        move = (off[i] * k).sum(1) / k.sum(1)
        other = np.abs((y[i] * k).sum(1) / k.sum(1) - w.ground[0][box]) > 1.0  # what lies past a wall is another ground
        w.ground[0][box] = np.clip(w.ground[0][box] + move * t * ~other, was - MOST, was + MOST).astype(w.ground[0].dtype)


def _near(at: np.ndarray, g) -> np.ndarray:
    on = np.zeros((g.n, g.n), bool)
    j, i = (np.floor((at[:, q] - c + g.half) / g.cell).astype(int) for q, c in ((0, g.cx), (1, g.cz)))
    good = (i >= 0) & (j >= 0) & (i < g.n) & (j < g.n)
    on[i[good], j[good]] = True
    return on


def parted(w) -> None:
    """Where the ground drops away under a kerb from one point to the next there is a wall, and the kerb and its slabs end there; they hung down its face like a carpet."""
    k, out, runs, n = w.data.get("kerbs"), [], [], 0
    if k is None or not len(k):
        return
    at_ = lambda by: w.height(*(k[:, :2] - k[:, 2:4] * by).astype(float).T)
    y = at_(.1)
    # nor does one lie on a wall's own face or at its foot while its street runs along the top, two paces away: there the wall is the street's edge
    lost = (np.abs(at_(1.6) - y) > .6) & (np.abs(at_(2.5) - y) > BRINK)
    for first, count, *rest in w.data["kerb_runs"]:
        p, h = k[first:first + count], y[first:first + count]
        fall, far = np.diff(h), np.hypot(*np.diff(p[:, :2], axis=0).T)
        over = np.abs(fall) > np.maximum(WALL, far * .7)
        for way in (1, -1):  # (or over three points close together, each on the wall's own face)
            steep = fall * way > np.maximum(.9 * far, .08)
            at = np.cumsum(np.r_[True, steep[1:] != steep[:-1]]) if len(steep) else steep.astype(int)
            over |= steep & (np.bincount(at, np.abs(fall) * steep)[at] > WALL) if len(steep) else over
        gone = lost[first:first + count]
        over |= gone[1:] != gone[:-1]
        for q in np.split(np.arange(count), np.flatnonzero(over) + 1):
            if not gone[q[0]] and (len(q) > 3 or not over.any()):
                runs.append([n, len(q), *rest])
                out.append(p[q])
                n += len(q)
    w.data["kerbs"], w.data["kerb_runs"] = np.concatenate(out) if out else k[:0], runs
