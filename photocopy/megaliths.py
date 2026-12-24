"""Stones that people set up: circles, rows and single ones, from the outlines on the map.

The map draws Stonehenge from the air, an outline for each stone, and two that carry a third across them as one long outline. Nothing says how high any of it
is. How large a stone's foot is says it well enough: the builders set what they could drag, about twice as high as it is broad. What is narrow and long has fallen. How they look is standing.py's."""

from __future__ import annotations

import math
import re

import numpy as np
import shapely
from shapely import affinity

SET_UP = {"stone", "standing_stone", "megalith", "menhir", "stone_circle", "archaeological_site", "monument"}
TALL = 4.2  # metres: the tallest of a ring, over the ground
INNER = 6.2  # and of the pairs that stand within a henge
LINTEL = .95
ROWS = re.compile(r"alignements?\b|stone rows?\b|steinreihe|steinallee|alineamiento|allineament", re.I)
APART, ALONG, GONE = (5.0, 10.0), 4.2, .24  # metres from row to row and from stone to stone, and the share that is missing: Ménec has 1099 stones in eleven rows, Kermario 1029 in ten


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
    """What the map draws stone by stone, and the rows of which it has only the field."""
    return _mapped(w) + _rows(w)


def _mapped(w) -> list[tuple[object, dict]]:
    """[(outline, props)] of what was set up here; `stones` in the props are [x, z, ux, uz, half long, half broad, from, to] in metres over the ground."""
    found = [(f, t) for f in (w.data.get("near") or {}).get("land", []) if f.props.get("class") == "stone" and (t := _tags(f)) and (t.get("historic") in SET_UP or t.get("archaeological_site") in SET_UP or t.get("megalith_type"))]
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


def fields(w) -> list[dict]:
    """Fields of stones in long rows, as at Carnac, of which the map has the outline and not one stone: [{geom, name, axis, rows}], each row the spots of its stones."""
    if "stone_rows" in w.data:
        return w.data["stone_rows"]
    near, got = w.data.get("near") or {}, []
    for f in [*near.get("land_use", []), *near.get("infrastructure", []), *near.get("land", [])]:
        t = _tags(f)
        if f.geom.geom_type != "Polygon" or not 600 < f.geom.area < 2e5 or t.get("archaeological_site") != "megalith" and t.get("historic") != "archaeological_site" and "megalith_type" not in t:
            continue
        if (t.get("megalith_type") == "alignment" or ROWS.search(str(f.name or ""))) and not any(f.geom.intersection(q["geom"]).area > .5 * f.geom.area for q in got):
            got.append(dict(geom=f.geom, name=f.name))
    set_up = [g for g, _ in _mapped(w)]
    got = [q for q in got if sum(q["geom"].contains(g.centroid) for g in set_up) < 10]
    for q in got:
        kin = shapely.union_all([o["geom"] for o in got if o["name"] == q["name"]])  # one monument, cut by lanes
        box = shapely.get_coordinates(shapely.minimum_rotated_rectangle(kin))
        u, v = sorted((box[1] - box[0], box[2] - box[1]), key=lambda k: -np.hypot(*k))
        u = u / np.hypot(*u)
        u = u if u[0] > 0 else -u  # from west, where the tall ones stand, to east
        mid, turn = np.array(kin.centroid.coords[0]), math.degrees(math.atan2(u[1], u[0]))
        rng = np.random.default_rng(int(abs(mid[0]) * 7 + abs(mid[1]) * 13) + 5)
        flat = affinity.rotate(q["geom"].buffer(-3.5), -turn, origin=tuple(mid))
        a, _, c, _ = affinity.rotate(kin, -turn, origin=tuple(mid)).bounds
        _, b, _, d = flat.bounds if not flat.is_empty else (0, 0, 0, 0)
        gap = float(np.clip((d - b) / 10, *APART))
        q["axis"], q["rows"], q["gap"] = u, [], gap
        for k, z in enumerate(np.arange(b + gap / 2, d, gap)):
            x = np.arange(a + rng.uniform(0, ALONG), c, ALONG)
            x, z = x + rng.normal(0, .7, len(x)), z + rng.normal(0, .35, len(x)) + 1.2 * np.sin(x / 70 + k)
            keep = (rng.random(len(x)) > GONE) & shapely.contains_xy(flat, x, z)
            tall = np.clip((2.3 - 1.4 * np.clip((x - a) / max(c - a, 1), 0, 1) ** .6) * np.exp(rng.normal(0, .28, len(x))), .5, 4.0)
            r = math.radians(turn)
            q["rows"] += [(mid[0] + (e - mid[0]) * math.cos(r) - (f - mid[1]) * math.sin(r), mid[1] + (e - mid[0]) * math.sin(r) + (f - mid[1]) * math.cos(r), h) for e, f, h in zip(x[keep], z[keep], tall[keep])]
    w.data["stone_rows"] = got
    return got


def _rows(w) -> list[tuple[object, dict]]:
    out = []
    for q in fields(w):
        rng = np.random.default_rng(len(q["rows"]))
        for x, z, h in q["rows"]:
            a, t = float(np.clip(h * rng.uniform(.24, .42), .25, 1.1)), rng.uniform(0, math.pi)
            b = a * rng.uniform(.55, .9)
            S = [[x, z, math.cos(t), math.sin(t), a, b, 0, h]]
            out.append((shapely.Point(x, z).buffer(.45, quad_segs=2), dict(stones=S, class_="stone", height=h, min_height=0.0, name=q["name"], tags={}, invented=True)))
    return out


def views(w, reach: float) -> list[tuple]:
    """Among such rows, looking along them. Rows as views.py takes them."""
    out = []
    for q in fields(w):
        P = np.array(q["rows"]).reshape(-1, 3)
        g = q["geom"].buffer(-2)
        if len(P) < 20 or g.distance(shapely.Point(0, 0)) > reach or g.is_empty:
            continue
        a, b, c, d = g.bounds
        x, z = (v.ravel() for v in np.meshgrid(np.arange(a, c, 9.0), np.arange(b, d, 9.0)))
        k = shapely.contains_xy(g, x, z) & w.grids[0].contains(x, z, 8) & (np.hypot(x, z) < reach)
        best = None
        for p in np.column_stack([x, z])[k]:
            to = P[:, :2] - p
            far = np.hypot(*to.T)
            if far.min() < 2.4:
                continue
            for way in (1, -1):
                along = to @ (way * q["axis"]) / far
                seen = (along > math.cos(math.radians(34))) & (far < 130)
                good = float((P[seen, 2] / np.maximum(far[seen], 5)).sum())
                v = 5.6 + min(good / 9, 1.6) - .45 * math.hypot(*p) / reach
                if best is None or v > best[0]:
                    best = v, float(p[0]), float(p[1]), math.degrees(math.atan2(way * q["axis"][0], -way * q["axis"][1])) % 360, 2.0, None, q["name"] or "The rows of stones"
        if best:
            out.append(best)
    return out
