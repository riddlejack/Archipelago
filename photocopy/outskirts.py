"""The streets of a town past the near ring, where the ground is made of squares of eight metres and a street is one of them, or none.

Half a kilometre from the middle a town was a floor from house to house. All that the near streets have (kerbs, paint, slabs) costs too much to lay
over eight kilometres. What tells a street from a square is its tar and the line where that ends, and both follow from one number: how far a spot
lies from the nearest carriageway's edge. The viewer works that out every two metres (outskirt-sums.ts) from the lines that are written here, a few
bytes to a corner; between those points it runs straight, so an edge is a clean line at any angle, close by as well.
Only a town has them. In open country a road is a square of the map as before.
"""
from __future__ import annotations

import numpy as np
import shapely
from scipy import linalg, ndimage, spatial

from . import surface

TOWN = .04  # as much of the ring as has to be built over
KERB, APART = .9, 5  # metres: from a trunk to the kerb, and from trunk to trunk along it
RUN, UNEVEN, BLUFF = 30, .25, 4  # metres: over how long a stretch a street keeps its slope, how far off it is let be, and from where it is the land that drops and no fault
STEP = .25  # metres: what a corner is rounded to
EVEN = .12  # metres that a line may be off where it has fewer corners than the map
MOST = 65535
WALK = 3  # what `use` says of a path, which has slabs and no tar
WALKED = {"footway": 2.2, "path": 1.8, "pedestrian": 5.0, "cycleway": 2.6}  # metres
BUSY = dict(tertiary=1, secondary=2, primary=3, trunk=4, motorway=4)


def use(s) -> int:
    """0 where one drives both ways, 1 only along the line, 2 only against it; and four for each step from a back street to a main road."""
    return surface.one_way(s) % 3 + 4 * BUSY.get(s.props.get("class"), 0)


def lines(w) -> list[tuple]:
    """Each carriageway of a town in the ring round the near one: its line, how wide it is, and how it is used (`use`). As it stands once the streets have been fitted
    between their houses, so that none changes its width where the near ring ends."""
    out = []
    for s in (w.data.get("mid") or {}).get("segment", []):
        p = s.props
        if p.get("subtype") != "road" or p.get("class") not in surface.CARRIAGE or p.get("country") or surface.raised(s):
            continue
        out += [(q, surface.width_of(s), use(s)) for q in getattr(s.geom, "geoms", [s.geom]) if q.geom_type == "LineString" and q.length > 2]
    return out


def paths(w) -> list[tuple]:
    """The ways between the houses that are walked and not driven: among the towers of an estate in London there are more metres of those than of streets,
    and without them all that ground was bare. A sidewalk or a crossing is told by its street."""
    out = []
    for s in (w.data.get("mid") or {}).get("segment", []):
        p = s.props
        if p.get("class") not in WALKED or p.get("subclass") in ("sidewalk", "crosswalk", "cycle_crossing") or p.get("country") or surface.raised(s):
            continue
        out += [(q, WALKED[p["class"]], WALK) for q in getattr(s.geom, "geoms", [s.geom]) if q.geom_type == "LineString" and q.length > 4]
    return out


def fit(w, cc: str | None) -> None:
    """Room between the houses out there too, by the near ring's own rule; a street that runs out of it keeps the width it has there."""
    if not town(w):
        return
    near, mid = w.data["near"], w.data["mid"]
    known = {s.props["id"]: s.props["fits"] for s in near.get("segment", []) if s.props.get("id") and s.props.get("fits")}
    for s in (todo := [s for s in mid.get("segment", []) if not s.props.get("country")]):
        if s.props.get("id") in known:
            s.props["fits"] = known[s.props["id"]]
    surface.fit_roads([s for s in todo if s.props.get("id") not in known], mid.get("building", []), cc)


def town(w) -> bool:
    wc = w.data["covers"][1] if len(w.grids) > 1 else None
    return wc is not None and float((wc == 50).mean()) > TOWN


def slope(y: np.ndarray, reach: float) -> np.ndarray:
    """How a street climbs along its heights `y` if it climbs as smoothly as it may within `reach` of them, with no regard for the few that stick out:
    the stiffest line through them, laid again and again with less weight on what lies far off it."""
    n, share = len(y), np.ones(len(y))
    band = np.zeros((3, n))
    for at, by in ((slice(0, -2), 1), (slice(1, -1), 4), (slice(2, None), 1)):  # (each bend, a - 2b + c, squared)
        band[2, at] += by
    band[1, 1:-1] -= 2
    band[1, 2:] -= 2
    band[0, 2:] += 1
    band *= reach**4
    for _ in range(8):
        A = band.copy()
        A[2] += share
        run = linalg.solveh_banded(A, share * y)
        share = 1 / (1 + ((y - run) / (UNEVEN / 2))**2)
    return run


def even(w) -> int:
    """No street of a town has a hump a cart could not climb. The survey keeps some: where a house, a bridge or an open cutting was not quite taken
    out of it, and in squares of eight metres each of them is a swell that covers the ground floor windows beside it. Where the way along a street
    leaves its own run by more than UNEVEN, the ground under it and up to its houses goes back to that run. Gives how many squares were moved."""
    if not town(w) or not (roads := lines(w)):
        return 0
    near, g = w.grids[:2]
    G, wet = w.ground[1], (w.data.get("wet") or {}).get(1)
    n, step = len(G), g.cell / 2
    ways = []
    for line, *_ in roads:
        if line.length < 6 * g.cell:
            continue
        c = shapely.get_coordinates(shapely.line_interpolate_point(line, np.arange(0, line.length, step)))
        y = g.sample(G, c[:, 0], c[:, 1])
        run = slope(y, RUN / step)
        off = ndimage.maximum_filter1d(np.abs(y - run), 5)
        off[:4] = off[-4:] = 0  # (at its ends it belongs to the street it meets)
        off[ndimage.maximum_filter1d(off, int(RUN * 8 / step)) > BLUFF] = 0  # (nor does a line laid through a cliff say much of the street above it and below)
        k = g.contains(c[:, 0], c[:, 1], g.cell * 3) & ~near.contains(c[:, 0], c[:, 1], -g.cell * 3)
        ways.append(np.column_stack([c, run, np.clip((off - UNEVEN) / UNEVEN, 0, 1)])[k])
    if not ways or not (ways := np.vstack(ways))[:, 3].any():
        return 0
    x, z = (a.ravel() for a in g.centres())
    hit = np.zeros(n * n, bool)
    at = ways[ways[:, 3] > 0]
    i, j = (np.floor((at[:, k] - m + g.half) / g.cell).astype(int) for k, m in ((0, g.cx), (1, g.cz)))
    hit[j * n + i] = True
    cells = np.flatnonzero(ndimage.binary_dilation(hit.reshape(n, n), np.ones((3, 3)), 2) & (~ndimage.binary_dilation(wet, iterations=2) if wet is not None else True))
    far, of = spatial.cKDTree(ways[:, :2]).query(np.column_stack([x[cells], z[cells]]), 4)  # (as high as the street is right beside each)
    share = 1 / (far + 1)**2
    share /= share.sum(1, keepdims=True)
    by = (ways[of, 2] * share).sum(1) - G.ravel()[cells]
    by *= (ways[of, 3] * share).sum(1) * np.clip(2.7 - far[:, 0] / g.cell, 0, 1) * (np.abs(by) < BLUFF)  # (what falls away right beside a street is held up by a wall)
    G[np.unravel_index(cells, G.shape)] += by.astype(G.dtype)
    return int((np.abs(by) > .01).sum())


def lined(w, P: np.ndarray, i: np.ndarray) -> tuple[np.ndarray, np.ndarray]:
    """Trees (x and z first in each row of `P`, `i` goes along) that were set down in one of these streets step out to its kerb, as street trees
    stand. The map's squares of eight metres know a street full of crowns and not where their trunks are."""
    if not town(w) or not (roads := lines(w)):
        return P, i
    near, g = w.grids[:2]
    off = np.flatnonzero(~near.contains(P[:, 0], P[:, 1]) & g.contains(P[:, 0], P[:, 1]))
    line, half = np.array([q for q, *_ in roads], object), np.array([wide / 2 for _, wide, _ in roads])
    lanes = shapely.STRtree(shapely.buffer(line, half + KERB - .2))
    t, r = lanes.query(shapely.points(P[off, 0], P[off, 1]), predicate="intersects")
    t, first = np.unique(t, return_index=True)
    r, moved = r[first], off[t]
    at = P[moved, :2].astype(float)
    foot = shapely.get_coordinates(shapely.line_interpolate_point(line[r], shapely.line_locate_point(line[r], shapely.points(at))))
    out = at - foot
    long = np.hypot(*out.T)
    to = foot + out / np.maximum(long, 1e-6)[:, None] * (half[r] + KERB)[:, None]
    free = long > .3
    free[np.unique(lanes.query(shapely.points(to), predicate="intersects")[0])] = False  # (the next street at a corner)
    seen = np.flatnonzero(free)
    keep = np.zeros(len(moved), bool)
    keep[seen[np.unique(np.floor(to[seen] / APART).astype(int), axis=0, return_index=True)[1]]] = True
    P = P.copy()
    P[moved[keep], :2] = to[keep]
    return np.delete(P, moved[~keep], 0), np.delete(i, moved[~keep])


def told(w, W) -> dict | None:
    """For the viewer: `runs`, how many corners each street has and its width in STEPs, `corners`, x and z of each in STEPs
    from the ring's middle, and `uses`."""
    if not town(w) or not (roads := lines(w)):
        return None
    roads += paths(w)
    g = w.grids[1]
    far = min(g.half + 40, 32767 * STEP)
    runs, corners, uses = [], [], []
    for line, wide, how in roads:
        for q in getattr(line, "geoms", [line]):
            xy = np.rint((shapely.get_coordinates(shapely.simplify(q, EVEN)) - (g.cx, g.cz)) / STEP)
            if len(xy) > MOST or not (np.abs(xy) < far / STEP).any():
                continue
            runs.append((len(xy), min(round(wide / STEP), MOST)))
            uses.append(how)
            corners.append(np.clip(xy, -32767, 32767))
    if not runs:
        return None
    return dict(step=STEP, runs=W.bin("streets_runs", np.array(runs, np.uint16)), corners=W.bin("streets_corners", np.vstack(corners).astype(np.int16)),
                uses=W.bin("streets_uses", np.array(uses, np.uint8)))
