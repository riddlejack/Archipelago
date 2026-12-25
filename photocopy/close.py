"""The ground close to you, in quarter metres. The near ring has a point every metre, but where a laser put four or more on
each square metre it knows ruts, kerbs, the lip of a bank and the lie of a path. That much is kept for the 256 m square round
the photographer, as what the survey says more than the near ring does: so whatever is later done to the ring (a river bed
cut, a road laid, a face raised) is done to this too, and where the ring no longer says what the survey said, this keeps quiet.
"""

from __future__ import annotations

import math

import numpy as np
from . import nd as ndimage

from . import embank, geo, net, surface, water
from .raster import Grid
from .sources import dem, lidar

HALF, SIDE = 128.0, 1024
RIM = 8.0  # over which it settles into the ring
ENOUGH = 4.0  # points on the ground a square metre
PART = "ground close to you"
FAR = 30.0  # how far from its middle somebody may stand before it is worth moving


def _ease(t):
    t = np.clip(t, 0, 1)
    return t * t * (3 - 2 * t)


def middle(ring: Grid, spots: list[tuple[float, float]]) -> tuple[float, float] | None:
    """Where the square goes: midway between the spots if they all stand well inside it, else on the last of them.
    None where the near ring is already turning into the next one out."""
    p = np.array(spots, float)
    c = (p.min(0) + p.max(0)) / 2
    if np.abs(p - c).max() > HALF - 60:
        c = p[-1]
    room = ring.half * .8 - HALF
    q = np.clip(c, (ring.cx - room, ring.cz - room), (ring.cx + room, ring.cz + room))
    return (float(q[0]), float(q[1])) if np.abs(p[-1] - q).max() < HALF - 20 else None


def settle(x, z, more, grid: Grid, dense: float) -> np.ndarray:
    """Scattered heights as an even sheet: each cell a weighted mean of about five points, and of more where they lie further apart."""
    n = grid.n
    r, c = grid.rc(x, z)
    ok = (r > 0) & (c > 0) & (r < n - 1) & (c < n - 1)
    r, c, v = r[ok], c[ok], more[ok]
    i, j = r.astype(int), c.astype(int)
    a, b = r - i, c - j
    s, k = np.zeros(n * n), np.zeros(n * n)
    for di, dj, q in ((0, 0, (1 - a) * (1 - b)), (0, 1, (1 - a) * b), (1, 0, a * (1 - b)), (1, 1, a * b)):
        at = (i + di) * n + j + dj
        s += np.bincount(at, q * v, n * n)
        k += np.bincount(at, q, n * n)
    s, k = s.reshape(n, n), k.reshape(n, n)
    out, left = np.zeros((n, n)), np.ones((n, n))
    wide = max(math.sqrt(5 / (4 * math.pi * dense)), .2) / grid.cell
    for m in range(4):
        w = ndimage.gaussian_filter(k, wide * 2**m) * 4 * math.pi * (wide * 2**m) ** 2  # how many points had a say
        share = left * _ease((w - 1) / 2)
        out += share * ndimage.gaussian_filter(s, wide * 2**m) * 4 * math.pi * (wide * 2**m) ** 2 / np.maximum(w, 1e-6)
        left = left - share
    return out.astype(np.float32)  # where nothing was hit there is nothing to add


def lay(w, spots: list[tuple[float, float]] = ((0.0, 0.0),)) -> bool:
    """Measure the ground round the spots again, as finely as its survey allows. True if there is anything to show for it."""
    ring = w.grids[0]
    at = middle(ring, list(spots))
    if at is None:
        return False
    g, base = Grid(HALF, SIDE, *at), w.data["survey"]
    known = lambda x, z: ring.sample(base, x, z) + w.origin_elevation + geo.drop(x * x + z * z)
    try:
        if w.data.get("scans", [None])[0] is not None:
            survey = next((s for s in lidar.surveys(w.frame) if s.name == w.data.get("lidar")), None)
            if survey is None:
                return False
            P = lidar.fetch(survey, w.frame, HALF + 2, .12, *at)
            m = np.isin(P.cls, lidar.GROUND)
            if (rock := w.data.get("fins")) is not None:  # (fins.py: these are ground too, whatever they are called there)
                m |= (ring.sample(rock.astype(np.float32), P.x, P.z) > .6) & (np.abs(P.y - known(P.x, P.z)) < 1.5)
            each = np.bincount((np.floor(P.x[m] - at[0] + HALF).clip(0, 255) + 256 * np.floor(P.z[m] - at[1] + HALF).clip(0, 255)).astype(int), minlength=65536)
            dense = float(np.median(each[each > 0])) if m.any() else 0
            if dense < ENOUGH:
                return False
            more = P.y[m] - known(P.x[m], P.z[m])
            fine = settle(P.x[m], P.z[m], np.clip(more, -4, 4), g, dense)
            what = f"laser survey {survey.name}", f"{m.sum():,} laser returns from the ground, about {dense:.0f} on each square metre"
        else:
            own = w.data["native"][0]
            if float(np.median(own)) > .5:
                return False
            d = dem.ground(w.frame, g, w.place.get("cc"), w.data.get("own"))
            if float(np.median(d.native)) > .5 or d.canopy.any():
                return False
            fine = np.clip(d.height - known(*g.centres()), -4, 4).astype(np.float32)
            what = ", ".join(dem.CREDIT[u][0] for u in d.used), f"a point every {np.median(d.native):g} m"
    except net.Unavailable:
        return False
    x, z = g.centres()
    fine *= _ease((HALF - np.maximum(np.abs(x - g.cx), np.abs(z - g.cz)) - 1) / RIM)
    w.data["close"] = dict(grid=g, more=fine, spots=list(spots))
    w.receipt[:] = [r for r in w.receipt if r["part"] != PART]
    w.note(PART, "surveyed", what[0], f"{g.cell * 100:.0f} cm samples over {2 * HALF:.0f} m; {what[1]}")
    embank.sharp(w)
    water.sharp_banks(w)
    return True


def follow(w, x: float, z: float) -> bool:
    """Somebody stood here too. True if the square moved for them."""
    q = w.data.get("close")
    if q is None or max(abs(x - q["grid"].cx), abs(z - q["grid"].cz)) < FAR:
        return False
    return lay(w, [*q["spots"], (x, z)])


def more(w, x, z) -> np.ndarray:
    """What to add to the near ring at these points."""
    q = w.data.get("close")
    x, z = np.asarray(x, float), np.asarray(z, float)
    if q is None:
        return np.zeros(x.shape)
    g, out = q["grid"], np.zeros(x.shape)
    m = g.contains(x, z, g.cell)
    if m.any():
        out[m] = g.sample(q["more"], x[m], z[m]) * _untouched(w, x[m], z[m])
        if q.get("edge") is not None:  # by a wall the ground is level up to it (embank.py)
            out[m] = out[m] * (g.sample(q["quiet"].astype(np.float32), x[m], z[m], 0) < .5) + g.sample(q["edge"], x[m], z[m])
            out[m] += _bent(w, g, q["quiet"], x[m], z[m])
        if q.get("bank") is not None:  # and where a river has cut its bank the step is a sheer one (water.py)
            out[m] += g.sample(q["bank"], x[m], z[m])
        if q.get("lawn") is not None:  # up a kerb, to the strip of grass behind it (suburb.py)
            out[m] += g.sample(q["lawn"], x[m], z[m])
        if q.get("jut") is not None:  # further out or in than its survey had it, as a photo shows (brink.py)
            out[m] += g.sample(q["jut"], x[m], z[m])
    return out


def _bent(w, g, quiet, x, z) -> np.ndarray:
    """The near ring breaks its slope in the middle of a cell, and what is added to it there is only known at the points of the finer one: between two of
    these the sum would have a ridge or a groove of a hand's breadth all along the wall, which nobody sees and a lamp or a foot would stand on."""
    out, ring, h = np.zeros(x.shape), w.grids[0], w.ground[0]
    at = np.flatnonzero(g.sample(quiet.astype(np.float32), x, z) > 0)
    if len(at):
        x, z = x[at], z[at]
        r, c = g.rc(x, z)
        r0, c0 = np.floor(r), np.floor(c)
        fr, fc = r - r0, c - c0
        for dr, dc, k in ((0, 0, (1 - fr) * (1 - fc)), (0, 1, (1 - fr) * fc), (1, 0, fr * (1 - fc)), (1, 1, fr * fc)):
            out[at] += k * ring.sample(h, x + (c0 + dc - c) * g.cell, z + (r0 + dr - r) * g.cell)
        out[at] -= ring.sample(h, x, z)
    return out


def _untouched(w, x, z):
    """1 where the near ring still says what its survey said, 0 where it has been changed by more than a hand or two."""
    r = w.grids[0]
    now = w.data.get("under", {}).get(0, w.ground[0])
    return 1 - _ease((np.abs(r.sample(now - w.data["survey"], x, z)) - .05) / .3)


def pack(w, out) -> dict | None:
    q = w.data.get("close")
    if q is None:
        return None
    g, r = q["grid"], w.grids[0]
    x, z = g.centres()
    extra = more(w, x, z)
    h = r.sample(w.data.get("under", {}).get(0, w.ground[0]), x, z) + extra
    sky = surface.sky_view((r.sample(w.top[0], x, z) + extra).astype(np.float32), g.cell, 80)
    return dict(half=g.half, cx=round(g.cx, 3), cz=round(g.cz, 3), cell=g.cell, height=out.u16("height_close", h.astype(np.float32)),
                sky=out.image("sky_close", (np.clip(sky, 0, 1) * 255).astype(np.uint8), 80))
