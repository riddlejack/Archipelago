"""The ground under the last of a road before its bridge. A survey of the bare ground has every bridge taken out of it, and often the brick arches that led up to it as well: the road ran level
along its bank, fell five metres in as many steps, lay down there for a stretch and began again in the air (Tower Bridge). Nobody drives down that. Where the map does not call the stretch a
bridge, what carries it is taken for solid ground between walls."""

from __future__ import annotations

import math

import numpy as np
import shapely
from . import nd as ndimage

from . import surface

FAR = 160.0  # metres from the end of a bridge that its bank may lie
LONG = 60.0  # metres: a bridge shorter than this has its banks where the survey has them
DROP, WITHIN = 2.5, 12.0  # metres: so much down in so short a way is no road
WALK = 9.0  # metres to either side of a road's middle beyond its own half width that its bank may reach


def _way(lines: list, end: np.ndarray, out: np.ndarray) -> np.ndarray | None:
    """The road that goes on from a bridge's end, a point every metre."""
    at, to, left, got = end, out, list(lines), [end[None]]
    while sum(len(q) for q in got) < FAR and left:
        best = None
        for i, ln in enumerate(left):
            p = np.asarray(ln.coords)[:, :2]
            for q in (p, p[::-1]):
                gap = float(np.hypot(*(q[0] - at)))
                k = min(len(q) - 1, max(1, int(np.searchsorted(np.r_[0, np.cumsum(np.hypot(*np.diff(q, axis=0).T))], 8))))
                t = (q[k] - q[0]) / max(np.hypot(*(q[k] - q[0])), 1e-6)
                if gap < (9 if len(got) == 1 else 1.5) and t @ to > .8 and (best is None or (gap - 6 * t @ to) < best[0]):
                    best = gap - 6 * t @ to, i, q
        if best is None:
            break
        _, i, q = best
        left.pop(i)
        ln = shapely.LineString(q)
        s = np.arange(0, ln.length, 1.0)
        got.append(shapely.get_coordinates(shapely.line_interpolate_point(ln, s)))
        at, to = q[-1], (q[-1] - got[-1][max(0, len(got[-1]) - 9)])
        to = to / max(np.hypot(*to), 1e-6)
    way = np.concatenate(got)[:int(FAR)]
    return way if len(way) > 20 else None


def _bank(h: np.ndarray) -> int | None:
    """Where along such a road its own bank begins: the first place that lies `DROP` over all that is nearer to the bridge and is reached in a few steps."""
    n = int(WITHIN)
    for i in range(n, len(h) - n):
        ahead = float(np.median(h[i:i + n]))
        if ahead - float(np.median(h[:max(i - n, 1)])) > DROP and ahead - h[i - n] > DROP and np.abs(h[i:i + n] - ahead).max() < .8:
            return i
    return None


def _with_walks(w, walks: list, way: np.ndarray, n: np.ndarray, top: np.ndarray, i: int, half: float, reach: list, roads: list = ()) -> list:
    """How far to either side of each point of the road its bank reaches, with the pavements that run beside it: they part from it before a great bridge, and one that began on the bank
    ended up over the street below, as slabs that hung down to it (St Katharine's Way). Of `roads` (line and width) the one half that goes round the other side of an island and comes
    back belongs to it as well."""
    out, edge = [np.full(len(way), float(r)) for r in reach], [np.full(len(way), half) for _ in reach]
    line = shapely.LineString(way)
    for ln, wide in roads:
        if ln.length < 8 or ln.length > 90 or max(shapely.distance(shapely.points([ln.coords[0][:2], ln.coords[-1][:2]]), line)) > 1.5 or ln.difference(line.buffer(1.5)).length < 5:
            continue
        q = shapely.get_coordinates(shapely.line_interpolate_point(ln, np.arange(0, ln.length, 1.0)))
        k = np.hypot(*(q[:, None] - way[None]).transpose(2, 0, 1)).argmin(1)
        off = ((q - way[k]) * n[k]).sum(1)
        side = int(np.median(off) > 0)
        np.maximum.at(edge[side], k, np.abs(off) + wide / 2)
        edge[side] = ndimage.maximum_filter1d(edge[side], 5)
    seen = [np.zeros(len(way)) for _ in reach]
    for ln in walks:
        if ln.distance(shapely.Point(way[i])) > half + WALK + 4:
            continue
        q = shapely.get_coordinates(shapely.line_interpolate_point(ln, np.arange(0, ln.length, 1.0)))
        k = np.hypot(*(q[:, None] - way[None]).transpose(2, 0, 1)).argmin(1)
        off = ((q - way[k]) * n[k]).sum(1)
        beside = (np.abs(off) < np.where(off > 0, edge[1][k], edge[0][k]) + WALK) & (np.abs(off) > .6 * half) & (np.hypot(*(q - way[k]).T) < np.abs(off) + 1)
        for side in (0, 1):
            m = beside & ((off > 0) == bool(side))
            bank = m & (k >= i + 2) & (k < i + 20)
            if bank.sum() < 6 or np.median(np.abs(w.height(*q[bank].T) - top[k[bank]])) > .9 or not (m & (k < i)).any():
                continue
            order = np.argsort(k[m], kind="stable")
            here = np.interp(np.arange(len(way)), k[m][order], np.abs(off[m][order]), left=0, right=0)
            seen[side] = np.maximum(seen[side], np.where(here > 0, here + 1.8, 0))
    out = [np.maximum(o, np.where((v > 0) | (e <= half), v, e + 1.5)) for o, v, e in zip(out, seen, edge)]
    return [np.maximum(q, ndimage.uniform_filter1d(ndimage.maximum_filter1d(q, 5), 5)) for q in out]


def fill(w) -> None:
    """Close such gaps, in the ground and in the survey that walls are found in. Paths that went through under the road end at it."""
    g, h = w.grids[0], w.ground[0]
    segs = [f for f in w.data["near"].get("segment", []) if f.geom.geom_type == "LineString" and not surface.raised(f)]
    roads = [f for f in segs if f.props.get("class") in surface.CARRIAGE]
    houses = [f.geom for f in w.data["near"].get("building", []) if f.geom.area > 30]
    done = []
    for b in w.data.get("bridges") or []:
        if not b.road or b.length < LONG:
            continue
        for e in (0, 1):
            end = b.c[-e]
            out = end - b.c[min(5, len(b.c) - 1) if e == 0 else -min(6, len(b.c))]
            out = out / max(np.hypot(*out), 1e-6)
            if not g.contains(*np.atleast_2d(end).T, 20).all() or (way := _way([f.geom for f in roads], end, out)) is None:
                continue
            way = way[g.contains(*way.T, 20)]
            y = w.height(*way.T)
            if len(way) < 30 or (i := _bank(ndimage.median_filter(y, 5, mode="nearest"))) is None or i < 14:
                continue
            # on from its bank as that lies, and no steeper than a road is
            on = slice(i + 2, min(i + 40, len(way)))
            s = np.arange(len(way), dtype=float)
            grade = float(np.clip(np.polyfit(s[on], y[on], 1)[0], -.03, .03)) if on.stop - on.start > 8 else 0.0
            top = float(np.median(y[i + 2:i + 10])) + grade * (s - (i + 6))
            t = np.gradient(ndimage.gaussian_filter1d(way, 3, axis=0, mode="nearest"), axis=0)
            t /= np.maximum(np.hypot(*t.T), 1e-6)[:, None]
            n = np.column_stack([-t[:, 1], t[:, 0]])
            half = max([surface.width_of(f) / 2 for f in roads if f.geom.distance(shapely.Point(way[min(i + 6, len(way) - 1)])) < 2] + [(b.road[1] - b.road[0]) / 2])
            reach = []  # as broad as the bank it goes on from
            for side in (-1, 1):
                d = np.arange(half, half + WALK, .5)
                a = way[i + 3:i + 14, None] + n[i + 3:i + 14, None] * (side * d)[None, :, None]
                level = np.median(np.abs(w.height(a[..., 0].ravel(), a[..., 1].ravel()).reshape(a.shape[:2]) - top[i + 3:i + 14, None]), 0) < .9
                reach.append(max(float(d[np.argmin(level)] if not level.all() else d[-1]) - .5, half + .5))
            part = slice(0, i + 4)
            low, high = _with_walks(w, [f.geom for f in segs if f.props.get("class") not in surface.CARRIAGE], way, n, top, i, half, reach, [(f.geom, surface.width_of(f)) for f in roads])
            strip = shapely.Polygon(np.vstack([way[part] - n[part] * low[part, None], (way[part] + n[part] * high[part, None])[::-1]])).buffer(0)
            aside = [(f.geom, surface.width_of(f) / 2) for f in roads if f.geom.distance(shapely.LineString(way[part])) > half + 1]
            others = [q.buffer(r + (1.5 if q.intersects(strip) else .5), cap_style="flat") for q, r in aside if q.distance(strip) < r + .5]
            under = [f for f in roads if f.geom.crosses(shapely.LineString(way[2:i])) and abs(_turn(f.geom, way[2:i])) > .5]
            if under:
                continue  # a street goes through below: that is a bridge, whatever the map calls it
            strip = strip.difference(shapely.union_all(others + [q for q in houses if q.intersects(strip)]))
            strip = max(getattr(strip, "geoms", [strip]), key=lambda q: q.area)
            on = surface.rasterize([(strip, 1)], g) > 0
            if on.sum() * g.cell**2 < 60:
                continue
            x, z = np.broadcast_arrays(*g.centres())
            r, c = np.nonzero(on)
            near = np.argmin((x[r, c][:, None] - way[None, part, 0]) ** 2 + (z[r, c][:, None] - way[None, part, 1]) ** 2, 1)
            for a in [h] + ([w.data["survey"]] if w.data.get("survey") is not None and w.data["survey"].shape == h.shape else []):
                a[r, c] = np.maximum(a[r, c], top[near])
            made = w.data.setdefault("made_ground", {})
            made[0] = on | made.get(0, False)
            done.append((b.name or "a bridge", len(way[part]), strip))
    if not done:
        return
    whole = shapely.union_all([q for *_, q in done])
    for f in segs:  # what went through under the arches ends before them
        if f.props.get("class") not in surface.CARRIAGE and f.props.get("subclass") not in ("crosswalk", "sidewalk") and f.geom.crosses(whole) and f.geom.intersection(whole).length < .7 * f.geom.length and abs(_turn(f.geom, None, whole)) > .5:
            left = f.geom.difference(whole.buffer(1.5))
            left = max(getattr(left, "geoms", [left]), key=lambda q: q.length)
            if left.geom_type == "LineString" and left.length > 1:
                f.geom = left
    w.note("the way up to a bridge", "inferred", "", "; ".join(f"{name}: {long} m" for name, long, _ in done) + " that the survey of the bare ground leaves out, carried at the height of the road's bank")


def _turn(ln, way: np.ndarray | None, whole=None) -> float:
    """How squarely a line crosses the road, 0 along it and 1 square to it."""
    if whole is not None:
        q = np.asarray(shapely.oriented_envelope(whole).exterior.coords)[:3]
        a, b = q[1] - q[0], q[2] - q[1]
        t = a if np.hypot(*a) > np.hypot(*b) else b
        part = ln.intersection(whole)
        part = max(getattr(part, "geoms", [part]), key=lambda k: k.length)
        if part.geom_type != "LineString":
            return 0.0
        v = np.subtract(part.coords[-1][:2], part.coords[0][:2])
    else:
        t = way[-1] - way[0]
        p = ln.intersection(shapely.LineString(way)).centroid
        s = ln.project(p)
        v = np.subtract(ln.interpolate(min(s + 4, ln.length)).coords[0], ln.interpolate(max(s - 4, 0)).coords[0])[:2]
    return float((t[0] * v[1] - t[1] * v[0]) / max(math.hypot(*t) * math.hypot(*v), 1e-6))
