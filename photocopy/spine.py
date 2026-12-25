"""A ridge like a wave about to break: a meadow climbs to an edge, and behind the edge there is nothing. Whoever asks for such a top (Seceda, Rocca la Meja, the Brecon Beacons) has the picture from up there in mind,
along the edge, with the slope on one side, the drop on the other and whatever peaks stand at its end; and not the one from a meadow below, where it is one ridge among others."""

from __future__ import annotations

import math

import numpy as np

from . import nd as ndimage
from . import sight

STEP = 48.0  # metres to either side, over which it is asked how the land falls
SHEER, GENTLE = 38.0, 24.0  # metres it falls there on the steep side at least, and on the other at most
FACE = .24  # square radians of it that fill such a picture well
CLOSE = 70.0  # metres, nearer than which nothing may tower before the eye
AHEAD = (60.0, 800.0)  # metres, between which the edge is to be seen running on
WALL = 115.0  # and when it falls by more than this it is a great wall (El Capitan), which one looks up at
LENS = 46.0
EYE = 1.65


def edges(h: np.ndarray, cell: float) -> tuple[np.ndarray, np.ndarray]:
    """Where the land has such an edge, and which way it runs there (degrees, 0 to 180)."""
    n, k = 16, STEP / cell
    a = np.arange(n) * 2 * math.pi / n
    fall = np.stack([h - _moved(h, -math.cos(b) * k, math.sin(b) * k) for b in a])
    way = fall.argmax(0)
    take = lambda off: np.take_along_axis(fall, ((way + off) % n)[None], 0)[0]
    half = np.stack([h - _moved(h, -math.cos(b) * k / 2, math.sin(b) * k / 2) for b in a])
    behind = np.take_along_axis(half, ((way + 8) % n)[None], 0)[0]  # (the flank of a ridge that falls to both sides has as much before it, but the crest right behind it)
    level = np.minimum(np.abs(take(4)), np.abs(take(-4)))
    on = (take(0) > SHEER) & (take(8) > -3) & (behind > -4) & (take(8) < GENTLE) & (level < 16)
    return on, np.degrees(a[way] + math.pi / 2) % 180


def breaks(g, h: np.ndarray, cover: np.ndarray | None, top: tuple[float, float]) -> bool:
    """Whether this top lies on such an edge, a few hundred metres long at least, with grass up to it."""
    on, _ = edges(h, g.cell)
    x, z = g.centres()
    r = np.hypot(x - top[0], z - top[1])
    lab, _ = ndimage.label(ndimage.binary_dilation(on & (r < 600), iterations=round(20 / g.cell)), np.ones((3, 3)))  # (a gully is no end of it)
    lab = lab * on
    at = np.unique(lab[(r < 130) & (lab > 0)])
    m = np.isin(lab, at) if len(at) else np.zeros(h.shape, bool)
    if not m.any() or max(np.ptp(np.broadcast_to(q, h.shape)[m]) for q in (x, z)) < 320:
        return False
    fall = np.stack([h - _moved(h, a, b) for a, b in (STEP / g.cell * np.array([[1, 0], [-1, 0], [0, 1], [0, -1], [.7, .7], [.7, -.7], [-.7, .7], [-.7, -.7]]))]).max(0)
    about = ndimage.binary_dilation(m, iterations=round(100 / g.cell)) & (h > np.median(h[m]) - 60)
    return bool(np.median(fall[m]) < WALL and (cover is None or (cover[about] == 30).mean() > .4))


def asked(fr, top: tuple[float, float]) -> bool:
    """Whether the top that somebody gave is such a one, by a survey fine enough to tell: one from orbit has every ridge round."""
    from . import net
    from .raster import Grid
    from .sources import dem, imagery
    g = Grid(900, 225, *top)
    try:
        d = dem.ground(fr, g, None, None)
        return float(np.median(d.native)) < 12 and breaks(g, d.height, imagery.worldcover(fr, g), top)
    except (net.Unavailable, OSError):
        return False


def _moved(h: np.ndarray, dr: float, dc: float) -> np.ndarray:
    r, c = (np.clip(np.arange(n) + round(d), 0, n - 1) for n, d in zip(h.shape, (dr, dc)))
    return h[np.ix_(r, c)]


def _shown(F: np.ndarray, f, mid: float, cell: float) -> float:
    """How much of a picture toward `mid` is steep ground that falls away: the angle it fills, in square radians, of the half or so that a lens of 46 degrees has."""
    v = F[:, :3] - f.eye
    d = np.hypot(v[:, 0], v[:, 2])
    to = np.degrees(np.arctan2(v[:, 0], -v[:, 2])) % 360
    m = (d > 25) & (np.abs((to - mid + 180) % 360 - 180) < 32)
    v, d, to = v[m], d[m], to[m]
    up = np.degrees(np.arctan2(v[:, 1], d))
    seen = (up + .4 >= f.best[np.rint(to / 3).astype(int) % len(f.az), np.clip(np.searchsorted(f.d, d - 12), 0, len(f.d) - 1)]) & (np.abs(up) < 24)
    turned = -(F[m, 3:] * v).sum(1) / np.linalg.norm(v, axis=1)  # (its area for each square metre of the map is in the length of (-gx, 1, -gz))
    return float((np.maximum(turned, 0) * cell**2 / (v * v).sum(1))[seen].sum())


def views(w, reach: float, free) -> list[tuple]:
    """The spot on it, as `views.find` takes them: how good, x, z, yaw, how high to look, nothing, its name; and the lens."""
    top = min(((math.hypot(p["x"], p["z"]), p["name"]) for p in w.data.get("peaks") or [] if p.get("name")), default=(1e9, ""))
    if top[0] > 200 or len(w.grids) < 2 or w.data.get("overlook") or w.look is not None:  # nobody asked for a top
        return []
    g, h = w.grids[1], w.ground[1]
    on, runs = edges(h, g.cell)
    x, z = (np.broadcast_to(q, h.shape) for q in g.centres())
    near = on & (np.hypot(x, z) < AHEAD[1] + reach)
    X, Z, R = x[near], z[near], runs[near]
    here = np.flatnonzero(np.hypot(X, Z) < min(reach, 340))
    if len(X) < 40 or not len(here):
        return []
    here = here[np.argsort(np.hypot(X[here], Z[here]))][:: max(1, len(here) // 60)]
    # the face under the edge, as the eye sees it: a saddle on the edge shows the meadow and hides the drop
    gy, gx = np.gradient(h, g.cell)
    face = (np.hypot(gx, gy) > .75) & (np.hypot(x, z) < AHEAD[1] + 2 * reach)
    F = np.column_stack([x[face], h[face], z[face], -gx[face], np.ones(int(face.sum())), -gy[face]])
    some = []
    for i in here:
        px, pz = float(X[i]), float(Z[i])
        if not bool(np.all(free(np.array([px]), np.array([pz])))):
            continue
        d = np.hypot(X - px, Z - pz)
        to = np.degrees(np.arctan2(X - px, pz - Z)) % 360
        f = None
        for yaw in (R[i], R[i] + 180):
            m = (d > AHEAD[0]) & (d < AHEAD[1]) & (np.abs((to - yaw + 180) % 360 - 180) < 32)
            if m.sum() < 12:
                continue
            f = f or sight.fan(w, np.array([px, float(w.height(px, pz)[0]) + EYE, pz]), 0, 357, 3, far=30000)
            y = w.height(X[m], Z[m])
            r = np.rint(to[m] / 3).astype(int) % len(f.az)
            s = np.degrees(np.arctan2(y - f.eye[1], d[m]))
            seen = s + .6 >= f.best[r, np.clip(np.searchsorted(f.d, d[m] - 12), 0, len(f.d) - 1)]
            if seen.sum() < 8:
                continue
            much = len(np.unique((d[m][seen] / 40).astype(int))) / ((AHEAD[1] - AHEAD[0]) / 40)
            way = math.radians(yaw)
            u = np.array([np.sin(np.radians(to[m][seen])).mean(), np.cos(np.radians(to[m][seen])).mean()])
            mid = math.degrees(math.atan2(*u)) % 360
            wide = np.abs((f.az - mid + 180) % 360 - 180) < 22
            close = f.elev[wide][:, f.d < CLOSE].max(1)
            if close.max() > 13 or close.mean() > 7:  # with one's nose against a rock
                continue
            crown = float(np.clip(np.percentile(f.skyline[wide], 90), 0, 14))
            some.append((1.6 * much + crown / 9 + 1.6 * min(_shown(F, f, mid, g.cell) / FACE, 1) - .35 * math.hypot(px, pz) / reach, px, pz, mid, crown))
    if not some:
        return []
    v, px, pz, yaw, crown = max(some)
    return [(6.2 + min(v - .6, 2.2), px, pz, yaw, crown - .2 * LENS, None, top[1], LENS)] if v > .7 else []
