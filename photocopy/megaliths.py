"""Stones that people set up: circles, rows and single ones, from the outlines on the map.

The map draws Stonehenge from the air, an outline for each stone, and two that carry a third across them as one long outline. Nothing says how high any of it
is. How large a stone's foot is says it well enough: the builders set what they could drag, about twice as high as it is broad. What is narrow and long has fallen."""

from __future__ import annotations

import math

import numpy as np
import shapely

from . import ornament as o
from .ornament import BLANK

SET_UP = {"stone", "standing_stone", "megalith", "menhir", "stone_circle", "archaeological_site", "monument"}
TALL = 4.2  # metres: the tallest of a ring, over the ground
INNER = 6.2  # and of the pairs that stand within a henge
LINTEL = .95


def _tags(f) -> dict:
    t = f.props.get("source_tags") or []
    return {str(k): str(v) for k, v in (t.items() if isinstance(t, dict) else t)}


def _number(s) -> float | None:
    try:
        return float(str(s).split()[0].rstrip("m"))
    except (ValueError, IndexError):
        return None


def _foot(g) -> tuple[np.ndarray, np.ndarray, float, float]:
    """The middle of an outline, the way its longer side runs, and half its length and breadth."""
    c = shapely.get_coordinates(shapely.minimum_rotated_rectangle(g))
    p, q = c[1] - c[0], c[2] - c[1]
    long, short = (p, q) if np.hypot(*p) >= np.hypot(*q) else (q, p)
    a = np.hypot(*long)
    return np.array(g.centroid.coords[0]), long / max(a, 1e-6), a / 2, np.hypot(*short) / 2


def find(w) -> list[tuple[object, dict]]:
    """[(outline, props)] of what was set up here; `stones` in the props are [x, z, ux, uz, half long, half broad, from, to] in metres over the ground."""
    found = [(f, t) for f in w.data["near"].get("land", []) if f.props.get("class") == "stone" and (t := _tags(f)) and (t.get("historic") in SET_UP or t.get("archaeological_site") in SET_UP or t.get("megalith_type"))]
    areas = [f.geom for f, _ in found if f.geom.geom_type == "Polygon" and f.geom.area > .3]
    if areas:
        C = np.array([g.centroid.coords[0] for g in areas])
        mid = np.median(C, 0)
        far = np.hypot(*(C - mid).T)
        ring = float(np.percentile(far[far < 40], 85)) if (far < 40).sum() > 11 else None  # a henge: many, round one middle
    out = []
    for f, t in found:
        high = _number(t.get("height"))
        if f.geom.geom_type == "Point":
            c = np.array(f.geom.coords[0][:2])
            a = float(sum(map(ord, str(f.props.get("id") or c)))) % math.pi
            S = [[*c, math.cos(a), math.sin(a), .55, .32, 0, high or 2.0]]
        elif f.geom.geom_type == "Polygon" and f.geom.area > .3:
            c, u, a, b = _foot(f.geom)
            far = np.hypot(*(c - mid))
            henge = ring is not None and far < 1.3 * ring
            if b > .7 and a >= 2 and henge:  # two or more, and what lies across them
                n, top = max(2, round(2 * a / 3.3)), high or (INNER if far < .72 * ring else TALL + LINTEL)
                half = min(a / n * .72, 1.25)
                at = np.linspace(-a + half, a - half, n)
                S = [[*(c + u * s), *u, half, min(b, 1.1) * .9, 0, top - LINTEL * .96] for s in at]
                S += [[*(c + u * (p + q) / 2), *u, (q - p) / 2 + half * .55, min(b, 1.1) * .8, top - LINTEL, top] for p, q in zip(at, at[1:])]
            elif b < .6 and a > 1.7 * b or a > 2.4 * b and a > 1.6 or t.get("level", "0") != "0":  # it lies where it fell
                S = [[*c, *u, a, b, -.3, high or min(.5 + .3 * b, .9)]]
            else:
                S = [[*c, *u, a * .92, b * .85, 0, high or float(np.clip(2.4 * math.sqrt(4 * a * b), .9, TALL if min(a, b) > .55 else 2.2))]]
        else:
            continue
        shape = f.geom if f.geom.geom_type == "Polygon" else f.geom.buffer(.5, quad_segs=3)
        out.append((shapely.Polygon(shape.exterior), dict(stones=S, class_="stone", height=max(s[7] for s in S), min_height=0.0, name=f.name, tags={})))
    return out


def _stone(M, c, u, a: float, b: float, y0: float, y1: float, rng) -> None:
    """One stone, round at its edges, narrower toward its top and nowhere quite even."""
    n, rows = 20, 11
    lying = y1 - y0 < min(a, b) * 1.6
    k = np.linspace(0, 1, rows)
    th = np.arange(n + 1) * 2 * math.pi / n
    e = .42  # between a box and an egg
    X, Z = np.sign(np.cos(th)) * np.abs(np.cos(th)) ** e, np.sign(np.sin(th)) * np.abs(np.sin(th)) ** e
    soft = 1 - (.06 if lying else .20) * k ** 1.4
    round_ = np.sqrt(np.clip(1 - np.clip((k - .86) / .14, 0, 1) ** 2 * .93, 0, 1))
    size = soft * (.55 + .45 * round_) if not lying else np.sqrt(np.clip(1 - np.clip((k - .55) / .45, 0, 1) ** 2 * .8, 0, 1))
    p = rng.uniform(0, 6.28, 6)
    bump = 1 + .07 * np.sin(2 * th[None] + p[0] + 2.1 * k[:, None]) + .05 * np.sin(3 * th[None] + p[1] - 5 * k[:, None]) + .035 * np.sin(5 * th[None] + p[2] + 9 * k[:, None])
    bump[:, -1] = bump[:, 0]
    lean = rng.normal(0, .03, 2) * (0 if lying or y0 > .5 else 1)
    x = a * X[None] * size[:, None] * bump + (k * (y1 - y0) * lean[0])[:, None]
    z = b * Z[None] * size[:, None] * bump + (k * (y1 - y0) * lean[1])[:, None]
    y = y0 + (y1 - y0) * (k[:, None] + .02 * np.sin(2 * th[None] + p[3]) * k[:, None] ** 6)
    P = np.stack([c[0] + u[0] * x - u[1] * z, np.broadcast_to(y, x.shape), c[1] + u[1] * x + u[0] * z], -1)
    dt = np.concatenate([P[:, 1:2] - P[:, -2:-1], P[:, 2:] - P[:, :-2], P[:, 1:2] - P[:, -2:-1]], 1)
    N = np.cross(np.gradient(P, axis=0), dt)
    N /= np.maximum(np.linalg.norm(N, axis=-1, keepdims=True), 1e-9)
    if (N[rows // 2, :, [0, 2]].T * (P[rows // 2][:, [0, 2]] - c)).sum() < 0:
        N = -N
    m = rows // 2, n // 4
    if np.cross(P[m[0] + 1, m[1]] - P[m], P[m[0] + 1, m[1] + 1] - P[m]) @ N[m] < 0:  # (the page draws a face from one side only)
        P, N = P[:, ::-1], N[:, ::-1]
    along = np.concatenate([[0], np.cumsum(np.hypot(*np.diff(P[2][:, [0, 2]], axis=0).T))])
    uv = np.stack([np.broadcast_to(along, x.shape), np.broadcast_to((y1 - y0) * (1 - k)[:, None], x.shape)], -1)
    o.sheet(M, P, N, BLANK, uv)
    top = P[-1][:-1]
    M.face([tuple(q) for q in top], (0.0, 1.0, 0.0), BLANK)


def raise_stones(j, M, look, rng):
    S, g = j.tags["stones"], j.ground
    for x, z, ux, uz, a, b, lo, hi in S:
        _stone(M, np.array([x, z]), (ux, uz), a, b, g + lo if lo > 0 else j.base - .3 + min(lo, 0), g + hi, rng)
    return g + max(s[7] for s in S), False, False
