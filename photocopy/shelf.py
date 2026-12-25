"""Mountain roads where the survey is coarse.

A survey from orbit, with a point every thirty metres, runs a gorge's floor and its walls into one slope and leaves the road lying on its
side halfway up. But a road is a survey too: whoever built it kept it level from kerb to kerb and no steeper than a lorry climbs. So it is
given the climb nearest to the survey's that a road of its class can have, and the ground beside it is brought to it: cut steeply above,
banked below, and left as it was where it already fits. Between two walls the road is taken for the floor, since what the survey has too
much of there is wall.
"""

from __future__ import annotations

import numpy as np
import shapely
from scipy import spatial
from . import nd as ndimage

from . import bridges, cliffs, surface

COARSE = 8.0  # metres between the survey's points from which on this is done
CLIMB = {"motorway": .06, "trunk": .07, "primary": .08, "secondary": .1, "tertiary": .12}  # the steepest for long; else:
STEEP, TOWN = .16, .3  # (a lane the map gives no rank climbs as the survey says, up to the second: the hills of Valparaíso and San Francisco)
CUT, BANK = 2.6, .75  # rise over run of the rock above a road, and of the bank below it
STEP, REACH = 6.0, 90.0  # metres between points along a road, and from it to where nothing changes any more


def _points(roads: list) -> tuple[np.ndarray, np.ndarray, np.ndarray, np.ndarray, np.ndarray]:
    """Points along the roads: where, which way across, how far the road reaches, its steepest; and which pairs are joined."""
    at, side, reach, most, pairs, n0 = [], [], [], [], [], 0
    for s in roads:
        n = max(2, int(np.ceil(s.geom.length / STEP)) + 1)
        p = shapely.get_coordinates(shapely.line_interpolate_point(s.geom, np.linspace(0, s.geom.length, n)))[:, :2]
        t = np.gradient(p, axis=0)
        t /= np.maximum(np.hypot(*t.T), 1e-6)[:, None]
        at.append(p), side.append(np.stack([-t[:, 1], t[:, 0]], 1))
        reach.append(np.full(n, surface.width_of(s) / 2 + 1.5)), most.append(np.full(n, CLIMB.get(s.props.get("class"), STEEP)))
        pairs.append(np.stack([np.arange(n - 1), np.arange(1, n)], 1) + n0)
        n0 += n
    at = np.concatenate(at)
    meet = spatial.cKDTree(at).query_pairs(.75 * STEP, output_type="ndarray")  # where two cross, their nearest points can be this far apart
    return at, np.concatenate(side), np.concatenate(reach), np.concatenate(most), np.concatenate([*pairs, meet.reshape(-1, 2)])


def _hold(y: np.ndarray, pairs: np.ndarray, rise: np.ndarray) -> np.ndarray:
    """The highest heights nowhere above y that climb no more than `rise` from one point to the next."""
    y, (a, b) = y.copy(), pairs.T
    for _ in range(len(y)):
        old = y.copy()
        np.minimum.at(y, a, old[b] + rise)
        np.minimum.at(y, b, old[a] + rise)
        if np.abs(y - old).max() < .01:
            break
    return y


def profile(roads: list, height) -> tuple[np.ndarray, np.ndarray, np.ndarray]:
    """Where the roads run, how high they lie there, and how far to each side they are level. height: the survey's, at x, z."""
    at, side, reach, most, pairs = _points(roads)
    y = np.median([height(*(at + side * o).T) for o in (-3, 0, 3)], 0)
    walls = np.minimum(*(np.max([height(*(at + side * k * o).T) for o in (30, 50)], 0) for k in (-1, 1))) - y
    d = np.hypot(*(at[pairs[:, 0]] - at[pairs[:, 1]]).T)
    rise = np.minimum(most[pairs[:, 0]], most[pairs[:, 1]])
    rise = np.where(rise >= STEEP, np.clip(1.1 * np.abs(y[pairs[:, 0]] - y[pairs[:, 1]]) / np.maximum(d, 1), STEEP, TOWN), rise) * d
    low, high = _hold(y, pairs, rise), -_hold(-y, pairs, rise)
    # between walls the low one is the floor; on an open hillside the survey errs as much one way as the other
    share = .5 + .5 * np.clip((walls - 4) / 12, 0, 1)
    for _ in range(12):  # what holds here holds a little way up and down the road
        s, n = share.copy(), np.ones(len(share))
        np.add.at(s, pairs[:, 0], share[pairs[:, 1]]), np.add.at(s, pairs[:, 1], share[pairs[:, 0]])
        np.add.at(n, pairs[:, 0], 1), np.add.at(n, pairs[:, 1], 1)
        share = s / n
    want = high + (low - high) * share
    # a survey errs by some part of what the ground about rises and falls: a town's streets all had to come down to its flat harbor front at one in
    # six, and together had lifted it by thirty metres (Valparaíso). Ground as steep as no street has ever been is another matter: there it is all wrong
    about = np.array([height(*(at + 50 * np.array([np.sin(a), np.cos(a)])).T) for a in np.arange(0, 2 * np.pi, np.pi / 4)])
    about = np.maximum(about.max(0), y) - np.minimum(about.min(0), y)
    may = 2 + .35 * about + 4 * np.maximum(about - 45, 0)
    return at, np.clip(-_hold(-_hold(want, pairs, rise), pairs, rise), y - may, y + may), reach


def lay(ground: np.ndarray, g, at: np.ndarray, up: np.ndarray, reach: np.ndarray) -> np.ndarray:
    """The ground brought to the roads: level on them, and beside them no steeper than a cut above or a bank below."""
    x, z = g.centres()
    tree = spatial.cKDTree(at)
    d, i = tree.query(np.column_stack([x.ravel(), z.ravel()]), k=4, distance_upper_bound=REACH, workers=-1)
    on = np.isfinite(d[:, 0])
    d, i, y = d[on], np.minimum(i[on], len(at) - 1), ground.ravel()[on].astype(float)
    k = 1 / np.maximum(d, .5) ** 3  # nought where there is no fourth so near
    road, wide = (up[i] * k).sum(1) / k.sum(1), (reach[i] * k).sum(1) / k.sum(1)
    off = np.maximum(d[:, 0] - np.maximum(wide, g.cell / 2), 0)
    fit = np.clip(y, road - BANK * off, road + CUT * off)
    t = np.clip((REACH - d[:, 0]) / (.4 * REACH), 0, 1)
    out = ground.astype(float).ravel()
    out[on] = y + (fit - y) * t * t * (3 - 2 * t)
    return out.reshape(ground.shape).astype(ground.dtype)


def _coarse(w) -> list[int]:
    """The sheets of ground that no better survey has: the first two rings, and the finer sheet that lies ahead on the second."""
    return [r for r in (0, 1, cliffs.WIDE) if (r == cliffs.WIDE or r < len(w.ground)) and np.median(cliffs.native(w, r)) >= COARSE and w.data["scans"][1 if r == cliffs.WIDE else r] is None]


def _bring(w, at: np.ndarray, up: np.ndarray, reach: np.ndarray) -> None:
    told = [(q, 1) for q in w.data.get("told_level") or [] if not q.is_empty]
    for r in _coarse(w):
        g, was = cliffs.grid(w, r), cliffs.ground(w, r)
        now = lay(was, g, at, up, reach)
        if told and (kept := surface.rasterize(told, g) > 0).any():  # a rock whose top somebody has told stands sheer beside its road (the one under Meteora's Rousanou was cut down to a slope)
            i, j = np.nonzero(kept)
            x, z = g.centres()
            d, n = spatial.cKDTree(at).query(np.column_stack([x[i, j], z[i, j]]))
            off = d > reach[n] + g.cell
            now[i[off], j[off]] = was[i[off], j[off]]
        cliffs.put(w, r, now)


def cut(w) -> None:
    """Every driven road of a world whose survey is too coarse to hold it."""
    if not _coarse(w):
        return
    bridges.split(w.data["mid"])  # (most have a tunnel only for a stretch: Rio's motorway through the mountain had pulled the quarters at both its mouths up by a hundred metres)
    roads = [s for s in w.data["mid"].get("segment", []) if s.props.get("class") in surface.CARRIAGE and s.props.get("subtype") == "road" and
             s.geom.geom_type == "LineString" and s.geom.length > 8 and not surface.raised(s)]
    if not roads:
        return
    at, up, reach = w.data["shelf"] = profile(roads, w.height)
    was = w.height(*at.T)
    _bring(w, at, up, reach)
    near = w.grids[0].contains(*at.T)
    if near.any() and (much := float(np.quantile(np.abs(up - was)[near], .9))) > .8:
        w.note("roads on slopes", "inferred", "Overture Maps", f"brought to a climb a road can have, by up to {much:.0f} m, and the ground beside them to the road: the survey here is too coarse to show either")


def again(w) -> None:
    """Once more when the cliffs have been given back their edge, for they are drawn upright right across whatever ran up a slope."""
    if kept := w.data.pop("shelf", None):
        _bring(w, *kept)
