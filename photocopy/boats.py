"""Boats on a town's river: the ways they keep to, and which kinds ply there.

Where the river runs, how wide it is and what stands over it are measured or mapped. The boats are made up, and the receipt says so.
The viewer (boats.ts) moves them by the clock alone, so a moment always shows the same ones in the same places."""
from __future__ import annotations

import math
import re

import numpy as np
import shapely
from . import nd as ndimage

from . import bridges

STEP = 10.0
#: narrower than this two excursion boats cannot pass
LEAST = 35.0
#: but Venice was built for boats that pass at arm's length
TIGHT = 22.0
#: metres from the middle of the world within which a way must come, and beyond which none goes on
NEAR, FAR = 900.0, 1500.0

#: how high each kind stands over the water, and how deep in summer it must be out for it: degrees felt
HIGH = dict(tour=3.9, taxi=2.9, glass=2.6, launch=2.3, gondola=2.4, waterbus=3.5)
WARM = dict(tour=(9, 17), taxi=(4, 12), glass=(3, 13), launch=(13, 21), gondola=(7, 17), waterbus=(-12, -6))

WHITE, NAVY = "#eceae4", "#1f4f86"
#: kind, boats to a kilometre of river in the busiest hour, colours: hull and band
OPEN = [("tour", 2.2, [(WHITE, NAVY), (WHITE, "#2b6ea3"), (WHITE, "#1d3557")]), ("launch", 1.8, [(WHITE, "#2f6f8f"), (WHITE, "#8c2f2a")])]
GLASS = [("glass", 2.2, [(WHITE, "#27496d"), (WHITE, "#7a1f22"), ("#23303d", WHITE)]), ("launch", 1.0, [(WHITE, "#2f6f8f"), ("#6d4a2c", WHITE)])]
FERRY = [("launch", 2.2, [("#7a4e2b", "#2a6f97"), ("#2f5d7c", "#d9b23a"), (WHITE, "#b5402f")])]
#: a town that has its own, by what the map calls the water: before the country's
OWN = [(r"chicago river", "US", [("tour", 3.4, OPEN[0][2]), ("launch", 2.4, OPEN[1][2]), ("taxi", 1.4, [("#e8b417", "#17181a")])]),
       (r"canal grande|grand canal|canal(e|azzo) (della giudecca|di san marco)|bacino", "IT", [("waterbus", 2.6, [(WHITE, "#16181b")]), ("gondola", 11.0, [("#0b0b0d", "#7c1420"), ("#0b0b0d", "#17181a"), ("#0b0b0d", "#1d2f55")]), ("launch", 4.0, [("#5f2f18", "#efe9dc"), ("#6d3a1c", "#efe9dc"), ("#3f5f55", WHITE)])])]
COUNTRY = {**dict.fromkeys("US CA AU NZ".split(), OPEN),
           **dict.fromkeys("FR NL BE LU DE DK SE NO FI PL CZ SK HU AT CH IT ES PT GB IE RU UA RS SI HR LV LT EE JP KR SG CN TW HK".split(), GLASS)}


def _banks(poly):
    """The water's edge in its single straight pieces, in a tree, so that a town of a hundred islands costs no more than a river."""
    ends = []
    for q in getattr(poly, "geoms", [poly]):
        for ring in (q.exterior, *q.interiors):
            p = shapely.get_coordinates(ring)
            ends.append(np.stack([p[:-1], p[1:]], 1))
    ends = np.concatenate(ends)
    return shapely.STRtree(shapely.linestrings(ends)), ends


def _cross(poly, c, n, reach=400.0, banks=None):
    """How far the water goes to either side of each point, along n; nought where the point is not on water."""
    tree, ends = banks or _banks(poly)
    shapely.prepare(poly)
    wet = shapely.contains_xy(poly, *c.T)
    out = np.where(wet[:, None], reach, 0.0).repeat(2, 1)
    on = np.flatnonzero(wet)
    for k, sign in enumerate((-1, 1)):
        far = sign * reach * n[on]
        ray, j = tree.query(shapely.linestrings(np.stack([c[on], c[on] + far], 1)), predicate="intersects")
        d, e, o = far[ray], ends[j, 1] - ends[j, 0], ends[j, 0] - c[on][ray]
        den = d[:, 0] * e[:, 1] - d[:, 1] * e[:, 0]
        t = np.divide(o[:, 0] * e[:, 1] - o[:, 1] * e[:, 0], den, out=np.ones(len(ray)), where=np.abs(den) > 1e-9)
        np.minimum.at(out[:, k], on[ray], np.clip(t, 0, 1) * reach)
    return out


def middle(poly, line, banks=None) -> tuple[np.ndarray, np.ndarray]:
    """The middle of the water along a mapped line, a point every few metres, and how wide it is there: nought where it is not."""
    s = np.linspace(0, line.length, max(3, round(line.length / STEP) + 1))
    c = shapely.get_coordinates(shapely.line_interpolate_point(line, s))
    for turn in range(3):
        t = np.gradient(ndimage.gaussian_filter1d(c, 3, axis=0, mode="nearest"), axis=0)
        n = np.stack([-t[:, 1], t[:, 0]], 1) / np.maximum(np.hypot(*t.T), 1e-6)[:, None]
        side = _cross(poly, c, n, banks=banks)
        if turn < 2:
            c = c + n * np.clip((side[:, 1] - side[:, 0]) / 2, -25, 25)[:, None]
            c = ndimage.gaussian_filter1d(c, 2.5, axis=0, mode="nearest")
    # a boat keeps clear of the nearer bank
    return c, np.where((side > 0).all(1), 2 * side.min(1), 0)


def _afloat(w, c, wide) -> tuple[np.ndarray, np.ndarray]:
    """The same with what the survey found in the water, near by: between a bar or a mole and the farther bank, whichever is broader."""
    wet, g = (w.data.get("wet") or {}).get(0), w.grids[0]
    if wet is None:
        return c, wide
    reach = np.arange(-60, 61.0)
    for turn in range(3):
        last = turn == 2
        t = np.gradient(ndimage.gaussian_filter1d(c, 3, axis=0, mode="nearest"), axis=0)
        n = np.stack([-t[:, 1], t[:, 0]], 1) / np.maximum(np.hypot(*t.T), 1e-6)[:, None]
        at = c[:, None] + n[:, None] * reach[None, :, None]
        inside = g.contains(at[..., 0].ravel(), at[..., 1].ravel(), g.cell).reshape(at.shape[:2]).all(1)
        off = np.zeros(len(c))
        for i in np.flatnonzero(inside & (wide > 0)):
            ids, k = ndimage.label(g.sample(wet.astype(np.float32), *at[i].T) > .5)
            if not k:
                continue
            runs = [np.flatnonzero(ids == j + 1) for j in range(k)]
            best = max(runs, key=lambda q: len(q) - .5 * abs(reach[q].mean()))
            off[i] = reach[best].mean()
            if last:
                wide[i] = min(wide[i], max(2 * min(-reach[best[0]], reach[best[-1]]), 0))
        if not last:  # it is given a wide berth, in an easy bend
            c = c + n * ndimage.gaussian_filter1d(off.clip(-14, 14), 3, mode="nearest")[:, None]
    return c, wide


def _rivers(w):
    """The water of rivers and canals, one shape, and the lines the map draws along them."""
    polys, lines = {}, {}
    for scope in ("near", "mid"):
        for f in (w.data.get(scope) or {}).get("water", []):
            if f.props.get("subtype") not in ("river", "canal") or f.props.get("is_intermittent"):
                continue
            key = f.props.get("id") or id(f)
            if f.geom.geom_type in ("Polygon", "MultiPolygon"):
                polys.setdefault(key, f.geom)
            elif f.geom.geom_type in ("LineString", "MultiLineString"):
                for k, q in enumerate(getattr(f.geom, "geoms", [f.geom])):
                    lines.setdefault((key, k), (q, f.name or ""))
    return shapely.union_all([p.buffer(.5) for p in polys.values()]) if polys else None, list(lines.values())


def _ways(w) -> list[tuple[shapely.LineString, str]]:
    """The mapped lines, put together again under one name where the map cuts them."""
    _, lines = w
    out = []
    for name in dict.fromkeys(n for _, n in lines):
        got = shapely.line_merge(shapely.MultiLineString([q for q, n in lines if n == name]))
        out += [(q, name) for q in getattr(got, "geoms", [got])]
    return out


def lanes(w) -> list[dict]:
    water = _rivers(w)
    if water[0] is None or not water[1]:
        return []
    out, banks = [], _banks(water[0])
    least = TIGHT if 45.2 < w.frame.lat < 45.6 and 12.0 < w.frame.lon < 12.7 else LEAST
    levels, ice = w.data.get("water_level") or [], w.data.get("ice") or []
    for line, name in sorted(_ways(water), key=lambda q: -q[0].length):
        if line.length < 200:
            continue
        c, wide = _afloat(w, *middle(water[0], line, banks))
        y = np.full(len(c), np.nan)
        shut = np.zeros(len(c), bool)
        for r in range(min(2, len(levels)) - 1, -1, -1):
            if levels[r] is None:
                continue
            g, wet = w.grids[r], (w.data.get("wet") or {}).get(r)
            at = g.contains(*c.T, g.cell) & (g.sample(wet.astype(np.float32), *c.T) > .5 if wet is not None else True)
            y[at] = g.sample(levels[r], *c[at].T)
            if r < len(ice) and ice[r] is not None:
                shut |= at & (g.sample(ice[r].astype(np.float32), *c.T) > .3)
        over = np.full(len(c), 99.0)
        for b in w.data.get("bridges") or []:
            if b.outline.distance(line) > 60:
                continue
            under = shapely.contains_xy(b.outline.buffer(4), *c.T)
            if under.any():
                s = shapely.line_locate_point(shapely.LineString(b.c), shapely.points(c[under]))
                over[under] = np.fmin(over[under], b.deck(s) - bridges.depth(b) - y[under])
        # (a stone or a barge the survey met in the water stops nobody)
        ok = ndimage.binary_closing(np.pad((wide >= least) & ~np.isnan(y), 4), iterations=3)[4:-4] & ~shut & (np.hypot(*c.T) < FAR) & (over > HIGH["launch"] + .3)
        for f in w.data.get("falls") or []:  # nobody rows below a great fall, or above it
            if f.get("great") or f["high"] > 10 and f["wide"] > 12:
                ok &= np.hypot(c[:, 0] - f["foot"][0], c[:, 1] - f["foot"][2]) > 1000
        # a weir, or rapids: no boat goes over it (the laser's own mistakes on still water come to a metre over a hundred)
        if (dry := np.isnan(y)).all():
            continue
        calm = ndimage.median_filter(np.interp(np.arange(len(y)), np.flatnonzero(~dry), y[~dry]), 21, mode="nearest")
        ok &= ndimage.maximum_filter1d(calm, 9) - ndimage.minimum_filter1d(calm, 9) < 1
        ids, n = ndimage.label(ok)
        for k in range(1, n + 1):
            i = np.flatnonzero(ids == k)
            if len(i) * STEP < 250 or np.hypot(*c[i].T).min() > NEAR or any(shapely.LineString(c[i]).buffer(12).contains(shapely.Point(*q)) for l in out for q in (l["line"][len(l["line"]) // 2],)):
                continue
            keep = shapely.get_coordinates(shapely.LineString(c[i]).simplify(.5))
            out.append(dict(line=np.round(keep, 1).tolist(), level=round(float(np.nanmedian(y[i])), 2), wide=round(float(max(np.percentile(wide[i], 12), least)), 1), clear=round(float(min(over[i].min(), 99)), 1), name=name))
    return out


def pack(w, folk: dict | None) -> dict | None:
    from .folk import where
    p = where(w)
    if p.town < .55 or w.data.get("era"):
        return None
    ways = lanes(w)
    if not ways:
        return None
    air = (folk or {}).get("air") or {}
    feels, wet, wind = air.get("feels", 15), air.get("wet", 0), air.get("wind", 3)
    names = " ".join(q["name"] for q in ways).lower()
    fleet = next((l for r, cc, l in OWN if cc == p.cc and re.search(r, names)), COUNTRY.get(p.cc, FERRY))
    # fewer in the rain and in a wind, and the open ones only when it is warm enough to sit on them
    fair = float(np.interp(wet, [0, .3, 2], [1, .6, .2]) * np.interp(wind, [8, 14], [1, .1]))
    kinds = [dict(kind=k, each=round(n * fair * float(np.interp(feels, WARM[k], [0, 1])) * (.45 + .55 * min(p.town, 1)), 2), paint=[list(q) for q in paint], high=HIGH[k]) for k, n, paint in fleet]
    kinds = [k for k in kinds if k["each"] > .05]
    if not kinds:
        return None
    # paddlers keep to the banks: folk (doings-lines.ts) draws them, on a line of their own
    if folk and feels > 14 and p.cc in COUNTRY and (folk.get("spots") is not None):
        for q in ways[:2]:
            line = shapely.LineString(q["line"])
            off = max(q["wide"] / 2 - 11, 0)  # and they keep five metres to their right of it
            for side in (1, -1):
                bank = line.offset_curve(side * off)
                if bank.geom_type == "LineString" and bank.length > 100:
                    folk["spots"].append(dict(do="row", n=round(1.6 * fair * float(np.interp(feels, [14, 24], [.2, 1])), 2), hours="leisure", line=np.round(shapely.get_coordinates(bank.simplify(2))[:40], 1).ravel().tolist()))
    w.note("boats", "invented", "Photocopy", f"{', '.join(dict.fromkeys({'tour': 'open excursion boats', 'taxi': 'water taxis', 'glass': 'glazed excursion boats', 'launch': 'small launches', 'gondola': 'gondolas', 'waterbus': 'water buses'}[k['kind']] for k in kinds))} on {sum(shapely.LineString(q['line']).length for q in ways) / 1000:.1f} km of water: the kinds that ply such rivers there, moving by the clock")
    for q in ways:
        q.pop("name")
    return dict(lanes=ways, kinds=kinds, seed=int(abs(math.floor(w.frame.lat * 1e4) * 31 + math.floor(w.frame.lon * 1e4)) % 99991))
