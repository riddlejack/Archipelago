"""Running water that the map has only as a line: most brooks, and many a small river. Its course is laid into the lowest ground beside
that line, and it is as broad as the survey shows its bed to be."""

from __future__ import annotations

import math

import numpy as np
import shapely
from . import nd as ndimage

STEP = 2.0  # metres from one look across it to the next
USUAL = {"river": 6.5, "stream": 2.4}  # metres across, where nothing tells
LEAST = {"river": 3.0, "stream": 1.8}
MOST = {"river": 24.0, "stream": 6.0}
ASIDE = {"river": 14.0, "stream": 8.0}  # metres the map's line may lie beside the bed
FULL = .35  # metres over the lowest ground across it, as far as its water reaches
SHORT = 60.0  # metres
BANK = .22  # metres: a bed that a fine survey sees is at least this deep, or the line runs in a pipe or was drawn from memory


def _told(f) -> float | None:
    t = dict(f.props.get("source_tags") or [])
    try:
        return float(str(t.get("width", "")).split()[0].rstrip("m"))
    except (ValueError, IndexError):
        return None


def _course(cross: np.ndarray, off: np.ndarray) -> np.ndarray:
    """Which of the places across each cut the water takes: low, not far from the map's line, and without a jump to the next."""
    n, k = cross.shape
    cost = (cross - cross.min(1, keepdims=True)).clip(0, 3) + .015 * np.abs(off)
    jump = .25 * np.abs(off[:, None] - off[None, :]) / STEP
    jump = jump + np.where(np.abs(off[:, None] - off[None, :]) > 1.6 * STEP, 50, 0)
    best, back = cost[0], np.zeros((n, k), int)
    for i in range(1, n):
        way = best[:, None] + jump
        back[i] = way.argmin(0)
        best = way[back[i], np.arange(k)] + cost[i]
    at = np.zeros(n, int)
    at[-1] = int(best.argmin())
    for i in range(n - 1, 0, -1):
        at[i - 1] = back[i, at[i]]
    return at


def bed(line, kind: str, height, fine: bool, wide: float | None = None):
    """The middle of the water along `line`, how broad it is there, and whether the survey shows a bed at all."""
    long = line.length
    s = np.linspace(0, long, max(3, int(long / STEP) + 1))
    P = shapely.get_coordinates(shapely.line_interpolate_point(line, s))
    P = np.column_stack([ndimage.gaussian_filter1d(P[:, i], 2, mode="nearest") for i in (0, 1)])
    P[0], P[-1] = line.coords[0][:2], line.coords[-1][:2]
    T = np.gradient(P, axis=0)
    N = np.column_stack([-T[:, 1], T[:, 0]]) / np.maximum(np.hypot(*T.T), 1e-6)[:, None]
    reach = ASIDE[kind] * (1 if fine else 1.5)
    off = np.arange(-math.ceil(reach + MOST[kind]), math.ceil(reach + MOST[kind]) + 1.0)
    H = height(P[:, :1] + N[:, :1] * off, P[:, 1:] + N[:, 1:] * off)
    H = ndimage.gaussian_filter1d(H, 1.5, axis=0, mode="nearest")
    near = np.flatnonzero(np.abs(off) <= reach)
    at = near[_course(H[:, near], off[near])]
    low = H[np.arange(len(H)), at]
    over = H > (low + FULL)[:, None]
    k = np.arange(len(off))
    left = np.where(over & (k < at[:, None]), k, -1).max(1)
    right = np.where(over & (k > at[:, None]), k, len(off)).min(1)
    seen = (left >= 0) & (right < len(off)) & (right - left - 1 <= MOST[kind])
    if wide is None:
        width = np.where(seen, np.clip(right - left - 1.0, LEAST[kind], MOST[kind]), USUAL[kind])
        width = ndimage.gaussian_filter1d(ndimage.median_filter(width, 9, mode="nearest"), 3, mode="nearest")
    else:
        width = np.full(len(s), np.clip(wide, LEAST[kind], 2 * MOST[kind]))
    side = lambda m: np.where(m, H, -np.inf).max(1) - low
    d = off[None] - off[at][:, None]
    bank = np.minimum(side((d < 0) & (d >= -7)), side((d > 0) & (d <= 7)))
    there = ndimage.median_filter((bank > BANK).astype(np.uint8), 15, mode="nearest") > 0
    mid = P + N * ndimage.gaussian_filter1d(off[at], 1.5, mode="nearest")[:, None]
    return mid, width, there


def _ribbon(mid: np.ndarray, width: np.ndarray):
    """The outline of water along `mid`."""
    return shapely.union_all([shapely.LineString(mid[i:i + 2]).buffer((width[i] + width[i + 1]) / 4, quad_segs=4) for i in range(len(mid) - 1)])


def _on(line, waters, height):
    """The course carried on to the lake or the sea it runs into, where the map's line stops a little short of it."""
    end = shapely.Point(line.coords[-1][:2])
    if waters is None or not len(near := waters.query(end, predicate="dwithin", distance=SHORT)):
        return line
    to = min((shapely.shortest_line(end, waters.geometries[i]) for i in near), key=lambda q: q.length)
    a, b = shapely.get_coordinates(to)[[0, -1]]
    if to.length < .5 or height(b[:1], b[1:])[0] > height(a[:1], a[1:])[0] + .3:
        return line
    return shapely.LineString([*[c[:2] for c in line.coords], tuple(b + (b - a) / to.length * 2)])


def bodies(w, out: list, ocean, seen, town: float) -> list[dict]:
    """Outlines for the mapped courses that have none, for water.py: brooks as far as the nearest ring goes, rivers through the middle one."""
    from . import bridges, falls, surface
    g0, g1 = w.grids[:2]
    box = {"stream": shapely.box(g0.cx - g0.half, g0.cz - g0.half, g0.cx + g0.half, g0.cz + g0.half),
           "river": shapely.box(g1.cx - g1.half, g1.cz - g1.half, g1.cx + g1.half, g1.cz + g1.half)}
    have = [q["poly"].buffer(1) for q in out] + ([ocean] if ocean is not None and ocean != "far" else [])
    have = shapely.STRtree(have) if have else None
    roads = [f.geom.buffer(max(bridges._wide(f) / 2, .8) + .4) for f in w.data["near"].get("segment", [])
             if f.geom.geom_type == "LineString" and f.props.get("class") not in ("path", "steps", "footway", "track") and not bridges._flags(f)]
    roads = shapely.STRtree(roads) if roads else None
    fine = [w.data["scans"][r] is not None for r in (0, 1)]
    more, known = [], set()
    for scope in ("near", "mid"):
        for f in w.data[scope].get("water", []):
            kind, i = f.props.get("class"), f.props["id"]
            if kind not in USUAL or i in known or f.geom.geom_type not in ("LineString", "MultiLineString") or not seen(f):
                continue
            known.add(i)
            if f.props.get("is_intermittent"):
                c = f.geom.interpolate(.5, normalized=True) if f.geom.geom_type == "LineString" else f.geom.representative_point()
                if falls._running(w, float(w.height(np.array([c.x]), np.array([c.y]))[0])) < .35:
                    continue  # a dry bed at this time of the year
            geom = f.geom if f.geom.geom_type == "LineString" else shapely.line_merge(f.geom)
            geom = shapely.MultiLineString([_on(q, have, w.height) for q in getattr(geom, "geoms", [geom])]).intersection(box[kind])
            for tree in (have, roads):
                if tree is not None and len(hit := tree.query(geom, predicate="intersects")):
                    geom = geom.difference(shapely.union_all(tree.geometries[hit]))
            geom = shapely.line_merge(geom) if geom.geom_type == "MultiLineString" else geom
            for line in getattr(geom, "geoms", [geom]):
                if line.geom_type != "LineString" or line.length < 12:
                    continue
                exact = fine[0] and line.within(box["stream"])
                mid, width, there = bed(line, kind, w.height, exact, _told(f))
                if exact or town > .5:
                    keep = there if kind == "stream" or town > .5 else np.ones_like(there)
                else:
                    keep = np.ones_like(there)
                lab, k = ndimage.label(keep)
                for j in range(1, k + 1):
                    a, b = np.flatnonzero(lab == j)[[0, -1]]
                    if (b - a) * STEP < 24:
                        continue
                    p = _ribbon(mid[a:b + 1], width[a:b + 1])
                    for p in getattr(p, "geoms", [p]):
                        if p.area > 12:
                            more.append(dict(poly=p, kind=kind, cls=kind, name=f.name, id=f"{i}/{len(more)}", hot=False, lined=True))
    return more
