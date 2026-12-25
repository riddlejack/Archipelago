"""Bridges of stone, told by the walls along them. Mappers seldom say what a bridge is made of, but often draw its two parapets as walls of stone, out round every
refuge; and a refuge stands over a pier. So the walls tell the stuff, where the piers are, and how wide each arch is (Eilean Donan: three of them, and a causeway)."""
from __future__ import annotations

import math

import numpy as np
import shapely

MASONRY = ("stone", "sandstone", "limestone", "granite", "masonry", "slate", "basalt")
STEP = .1


def _along(b, line) -> tuple[np.ndarray, np.ndarray]:
    """A line in the measures of a bridge: how far along it, and how far out to the right."""
    p = shapely.get_coordinates(shapely.segmentize(line, STEP))[:, :2]
    s = shapely.line_locate_point(shapely.LineString(b.c), shapely.points(p))
    return s, ((p - b.at(s)) * (b.at(s, 1.0) - b.at(s))).sum(1)


def _walls(w, b) -> list[tuple[dict, np.ndarray, np.ndarray]]:
    from .fences import _tags
    way, out = shapely.LineString(b.c), []
    for q in (w.data.get("near") or {}).get("infrastructure", []):
        if q.props.get("class") != "wall" or q.geom.geom_type != "LineString" or q.geom.length < .5 * b.length or not q.geom.dwithin(way, float(b.half.max()) + 1.5):
            continue
        s, v = _along(b, q.geom)
        if (np.abs(v) < float(b.half.max()) + 2.5).mean() > .9 and np.ptp(s) > .6 * b.length and (_tags(q).get("bridge") == "yes" or q.geom.length < 1.3 * b.length):
            out.append((_tags(q), s, v))
    return out


def tell(w, b) -> None:
    """What the walls along a bridge say it is made of, before its kind is settled."""
    if b.rail or b.length < 6 or b.tags.get("material") or b.tags.get("bridge:material"):
        return
    said = [t["material"] for t, _, _ in _walls(w, b) if t.get("bridge") == "yes" and t.get("material")]
    if len(said) >= 1 and all(q in MASONRY for q in said):
        b.tags = {**b.tags, "material": said[0]}


def bulges(s: np.ndarray, v: np.ndarray, L: float) -> list[tuple[float, float, float]]:
    """Where one edge steps out and back in again: (from, to, how far)."""
    at = np.arange(0, L + STEP / 2, STEP)
    k = np.argsort(s, kind="stable")
    v = np.interp(at, s[k], np.abs(v[k]))
    plain = np.array([np.median(v[max(0, i - 60):i + 61]) for i in range(len(at))])
    out = v > plain + .3
    edge = np.flatnonzero(np.diff(np.r_[0, out.astype(int), 0]))
    return [(float(at[i]), float(at[j - 1]), float((v - plain)[i:j].max())) for i, j in zip(edge[::2], edge[1::2]) if .5 < (j - i) * STEP < 6 and at[i] > 1 and at[j - 1] < L - 1]


def find(sides: list, L: float) -> list[tuple[float, float, float]]:
    """The refuges that both edges have."""
    if len(sides) < 2:
        return []
    a, z = (bulges(s, v, L) for s, v in sides[:2])
    return [((p[0] + q[0]) / 2, (p[1] + q[1]) / 2, (p[2] + q[2]) / 2) for p in a for q in z if abs((p[0] + p[1]) - (q[0] + q[1])) < 2]


def openings(R: list, L: float, wet) -> tuple | None:
    """The arches between piers that stand under these refuges, and one more at either end where there is as much water and no more. None if they can't be told."""
    gaps = [(p[1] + .05, q[0] - .05) for p, q in zip(R, R[1:])]
    if not gaps or not all(2.5 < z - a < 26 for a, z in gaps):
        return None
    usual = float(np.median([z - a for a, z in gaps]))
    if .8 * usual < R[0][0] - 1.5 < 1.6 * usual and wet(0, R[0][0]) > .7:
        gaps = [(1.5, R[0][0] - .05), *gaps]
    if .8 * usual < L - 1.5 - R[-1][1] < 1.6 * usual and wet(R[-1][1], L) > .7:
        gaps = [*gaps, (R[-1][1] + .05, L - 1.5)]
    return tuple(gaps)


def settle(w, B) -> None:
    for b in B:
        if b.kind != "arch" or b.more.get("arches") or b.more.get("build") or b.length < 12:
            continue
        walls = _walls(w, b)
        sides = [next(((s, v) for _, s, v in walls if np.median(v) * e > 0), None) for e in (1, -1)]
        if None in sides or not (R := find(sides, b.length)):
            continue
        on = b.more.get("on")
        on = np.zeros(len(b.s)) if on is None else np.asarray(on, float)
        arches = openings(R, b.length, lambda a, z: float(np.interp(np.linspace(a, z, 20), b.s, on).mean()))
        if arches is None:
            continue
        s, plain = [b.s], [(p, q) for p, q, _ in R]
        for p, q, _ in R:  # round, as they are drawn
            m, r = (p + q) / 2, (q - p) / 2
            s += [np.array([p - .03, q + .03]), m - r * np.cos(np.linspace(0, math.pi, 9))]
        s = np.unique(np.round(np.concatenate(s), 3))
        inside = lambda v: np.interp(s, b.s, v)
        c = np.column_stack([inside(b.c[:, i]) for i in (0, 1)])
        n = np.column_stack([inside(b.n[:, i]) for i in (0, 1)])
        half = inside(b.half)
        b.more["base"] = np.column_stack([s, half])
        for p, q, out in R:
            u = (s - (p + q) / 2) / ((q - p) / 2)
            half = half + np.where(np.abs(u) <= 1.0001, out * np.sqrt(np.clip(1.06 - u * u, 0, 1)), 0)
        if "on" in b.more:
            b.more["on"] = inside(on) > .5
        b.y, b.low = inside(b.y), inside(b.low)
        b.s, b.c, b.n, b.half = s, c, n, half
        wide = float(np.median([z - a for a, z in arches]))
        b.more |= {"arches": arches, "refuges": tuple(R), "course": .26, "wall": "rubble", "rail": "parapet", "thick": .55 + .025 * wide}
        m = (arches[0][0] + arches[-1][1]) / 2
        if abs(m / s[-1] - .5) > .15 and all(b.ends):  # it is highest over its arches, and the causeway comes down from there, instead of a hump over the middle of both
            top = min(float(b.y.max()), max(b.y[0], b.y[-1]) + min(1.3, .05 * max(m, s[-1] - m)))
            e = np.where(s < m, b.y[0], b.y[-1])
            b.y = np.maximum(e + (top - e) * (1 - (np.abs(s - m) / np.where(s < m, m, s[-1] - m)) ** 1.6), b.low + .3)
        w.note("arches of a bridge", "measured", "", f"{len(arches)} arches between the piers under {2 * len(R)} refuges that the map draws in the walls of {b.name or 'a stone bridge'}")
