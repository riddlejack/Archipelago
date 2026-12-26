"""A walk along the brink of a wall steps aside, onto the level.

The map's line of a quay's promenade, or of a path over a terrace, is right to a metre or two, and so is the wall that the survey shows beside it. Where the two run along together the line
goes over the edge and back every few steps: the paving hung down the wall in rags, six metres deep by Notre-Dame, and people stood half in the air. People walk beside a wall, not on its edge. So
each such walk is led where the ground is level from one step to the next, as near its line as that can be.

Where the line does cross the wall there is a stair in truth that the map leaves out. It is built before the wall if there is room for it on the way, and else the walk ends at the brink and
another begins at the foot."""

from __future__ import annotations

from dataclasses import replace

import numpy as np
import shapely
from shapely.ops import substring

from . import nd as ndimage
from . import surface

WALKS = {"footway", "path", "pedestrian", "cycleway", "bridleway", "track"}
FAR = 4.5  # metres that a walk is led aside at most
STEP = .5  # metres between the places tried beside its line
WALL = 1.1  # metres in one of length: nobody walks up that
PITCH = .62  # how steep a stair is that is built before a wall
LEAST = 3.0  # metres of a walk that are worth keeping between two such walls
SHARP = .8  # metres up or down in one of length: no walk does that but by steps


def _barred(w) -> np.ndarray:
    """Where no walk is led that did not run there already: houses, water and the streets' tar."""
    g, near = w.grids[0], w.data["near"]
    shapes = [(f.geom.buffer(.6), 1) for f in near.get("building", [])]
    shapes += [(f.geom.buffer(surface.width_of(f) / 2 + .5), 1) for f in near.get("segment", []) if f.props.get("class") in surface.CARRIAGE and not surface.raised(f)]
    out = surface.rasterize(shapes, g).astype(bool) if shapes else np.zeros((g.n, g.n), bool)
    wet = (w.data.get("water_wet") or [None])[0]
    return out if wet is None or wet.shape != out.shape else out | (np.asarray(wet) > 0)


def _height(w, x: np.ndarray, z: np.ndarray) -> np.ndarray:
    """What one walks on: the ground, and right behind a wall, where that was dug away, the wall's own flagstones."""
    from . import embank
    return w.height(x, z) + embank.sunk(w, x, z)


def _course(y: np.ndarray, cost: np.ndarray, each: float) -> np.ndarray:
    """The cheapest way through a table of heights, place by place along the walk and side by side across it: which column it takes in each row."""
    n, m = y.shape
    turn = np.abs(np.arange(m)[:, None] - np.arange(m)[None])  # from this column to that one
    best, came = cost[0].copy(), np.zeros((n, m), int)
    for i in range(1, n):
        fall = np.abs(y[i - 1][:, None] - y[i][None])
        go = best[:, None] + .25 * turn + np.where(turn > 2, 1e3, 0) + 6 * np.maximum(fall - .35 * each, 0) + np.where(fall > SHARP * each, 4, 0)
        came[i] = go.argmin(0)
        best = go.min(0) + cost[i]
    out = np.zeros(n, int)
    out[-1] = best.argmin()
    for i in range(n - 1, 0, -1):
        out[i - 1] = came[i][out[i]]
    return out


def led(w, line, shut: np.ndarray):
    """This line led along the level side of the brink that it runs over, or None where it does not, or where that is no better."""
    g, L = w.grids[0], line.length
    s = np.linspace(0, L, max(int(round(L)), 2) + 1)
    p = shapely.get_coordinates(shapely.line_interpolate_point(line, s))
    each = L / (len(s) - 1)
    far = ~g.contains(*p.T, 8)
    if far.all() or np.abs(np.diff(w.height(*p.T))).max() < SHARP * each:
        return None
    was = _height(w, *p.T)
    if not (np.abs(np.diff(was)) > SHARP * each)[~far[1:]].any():
        return None
    d = p[np.minimum(np.arange(len(p)) + 2, len(p) - 1)] - p[np.maximum(np.arange(len(p)) - 2, 0)]
    d /= np.maximum(np.hypot(*d.T), 1e-6)[:, None]
    n, o = np.column_stack([-d[:, 1], d[:, 0]]), np.arange(-FAR, FAR + .01, STEP)
    more = np.arange(-FAR - 1, FAR + 1.01, STEP)  # (and a metre more to either side: the walk has a breadth)
    at = p[:, None] + n[:, None] * more[None, :, None]
    y = _height(w, *at.reshape(-1, 2).T).reshape(at.shape[:2])
    k = round(1 / STEP)
    lean = ndimage.maximum_filter1d(y, 2 * k + 1, axis=1) - ndimage.minimum_filter1d(y, 2 * k + 1, axis=1)
    y, lean, at = y[:, k:-k], lean[:, k:-k], at[:, k:-k]
    r, c = (np.rint(q).astype(int).clip(0, g.n - 1) for q in g.rc(at[..., 0], at[..., 1]))
    bar, mid = shut[r, c], len(o) // 2
    cost = .12 * np.abs(o)[None] + 1.5 * np.maximum(lean - .5, 0).clip(0, 2) + np.where(bar & ~bar[:, [mid]], 50, 0)
    cost[far] = np.where(o == 0, 0, 1e4)  # (beyond the finest ground nothing is moved)
    # its ends lie where other ways come to them
    cost[0], cost[-1] = np.where(o == 0, 0, 1e4), np.where(o == 0, 0, 1e4)
    way = _course(y, cost, each)
    off = ndimage.gaussian_filter1d(np.pad(o[way], 6, mode="reflect", reflect_type="odd"), 1.2)[6:-6]
    if np.abs(off).max() < .3:
        return None
    q = p + n * off[:, None]
    now = _height(w, *q.T)
    rough = lambda v: np.maximum(np.abs(np.diff(v)) - .4 * each, 0).sum()
    if rough(now) > .7 * rough(was):
        return None
    out = shapely.LineString(np.r_[p[:1], q[1:-1], p[-1:]]).simplify(.12)
    return out if out.is_valid and out.length < 1.3 * L + 4 else None


def walks(w) -> int:
    """All walks near by that run over a brink. Ways that ended on one of them are brought to where it lies now."""
    near = w.data["near"]
    all_ = [f for f in near.get("segment", []) if f.geom.geom_type == "LineString" and f.geom.length > 2.5]
    g, moved = w.grids[0], []
    shut = None
    for f in all_:
        if f.props.get("class") not in WALKS or surface.raised(f) or f.geom.length < 6:
            continue
        if shut is None:
            shut = _barred(w)
        if (now := led(w, f.geom, shut)) is not None:
            moved.append((f, f.geom, now))
    if not moved:
        return 0
    old = shapely.STRtree([q for _, q, _ in moved])
    for f, _, now in moved:
        f.geom = now
    for f in all_:
        xy = shapely.get_coordinates(f.geom)
        for e in (0, -1):
            p = shapely.Point(xy[e])
            for i in old.query(p.buffer(.4), predicate="intersects"):
                h, was, now = moved[i]
                if h is f or min(p.distance(shapely.Point(was.coords[k])) for k in (0, -1)) < .4 or now.distance(p) < .4:
                    continue
                to = shapely.get_coordinates(now.interpolate(now.project(p)))
                xy = np.r_[to, xy] if e == 0 else np.r_[xy, to]
                break
        if len(xy) != len(f.geom.coords):
            f.geom = shapely.LineString(xy)
    w.note("walks along a wall's edge", "inferred", "", f"{len(moved)} walks led up to {FAR:.0f} m aside from the map's line: it ran over the brink of a wall and back")
    return len(moved)


def _cuts(w, line, houses) -> list[tuple[float, float, bool, float, float]]:
    """Where this walk goes over a wall: (from, to, whether it goes down there, the heights over and under it), in metres along it. Not inside houses, whose floors nobody knows."""
    L = line.length
    s = np.linspace(0, L, max(int(round(L / .5)), 2) + 1)
    p = shapely.get_coordinates(shapely.line_interpolate_point(line, s))
    each, bare = max(int(round(1 / (s[1] - s[0]))), 1), w.height(*p.T)
    if np.abs(bare[each:] - bare[:-each]).max(initial=0) <= WALL:
        return []
    y = _height(w, *p.T)
    over = (np.abs(y[each:] - y[:-each]) > WALL) & w.grids[0].contains(*p[each:].T, 3)  # within a metre
    if not over.any():
        return []
    out, i = [], np.flatnonzero(over)
    for run in np.split(i, np.flatnonzero(np.diff(i) > each + 1) + 1):
        a, b = run[0], min(run[-1] + each, len(s) - 1)
        if not all(len(houses.query(shapely.Point(p[k]), predicate="intersects")) for k in (a, b)):
            out.append((float(s[a]), float(s[b]), bool(y[b] < y[a]), float(max(y[a], y[b])), float(min(y[a], y[b]))))
    return out


def stepped(w) -> tuple[int, int]:
    """Walks that cross a wall, cut there: how many stairs were built, and at how many places the walk ends."""
    near, g = w.data["near"], w.grids[0]
    out, shut, built, ended = [], None, 0, 0
    for f in near.get("segment", []):
        out.append(f)
        if f.geom.geom_type != "LineString" or f.props.get("class") not in WALKS or surface.raised(f) or f.geom.length < 1.5:
            continue
        if shut is None:
            shut, houses = _barred(w), shapely.STRtree([q.geom for q in near.get("building", [])])
        cuts = _cuts(w, f.geom, houses)
        if not cuts:
            continue
        out.pop()
        L, parts, at = f.geom.length, [], 0.0
        for k, (a, b, down, top, foot) in enumerate(cuts):
            # as far as the ground at its foot lies free and level on the way
            far, stop = (top - foot) / PITCH, (cuts[k + 1][0] if k + 1 < len(cuts) else L) if down else (cuts[k - 1][1] if k else 0.0)
            e = b + far if down else a - far
            q = shapely.get_coordinates(shapely.line_interpolate_point(f.geom, np.linspace(b, e, max(int(far), 2) + 1) if down else np.linspace(e, a, max(int(far), 2) + 1)))
            r, c = (np.rint(v).astype(int).clip(0, g.n - 1) for v in g.rc(*q.T))
            room = (e <= stop if down else e >= max(stop, at)) and not shut[r, c].any() and np.abs(_height(w, *q.T) - foot).max() < .5
            lo, hi = (a, e) if down else (e, b)
            if room and top - foot < 12:
                line = substring(f.geom, lo, hi)
                parts += [(at, lo, None), (lo, hi, (line, *((top, foot) if down else (foot, top))))]
                at, built = hi, built + 1
            else:
                parts.append((at, a, None))
                at, ended = b, ended + 1
        parts.append((at, L, None))
        for lo, hi, climbs in parts:
            if hi - lo > (0 if climbs else LEAST if lo > 0 and hi < L else 1):
                out.append(replace(f, geom=substring(f.geom, lo, hi), props={**f.props, **({"class": "steps", "climbs": climbs} if climbs else {})}))
    if built or ended:
        near["segment"] = out
        w.note("walks over a wall", "inferred", "", f"{built} stairs built where the map's walk crosses a wall and names none; at {ended} more it ends at the brink, for want of room")
    return built, ended
