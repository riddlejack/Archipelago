"""What the map says of each house, counted as viewer/src/draft/guess.ts counts it (COUNTED there names the columns, in this order)."""
from __future__ import annotations

import math

import numpy as np
import shapely

COUNTED = ("area", "round", "square", "long", "wide", "gap", "n60", "cover60", "n150", "cover150", "med150", "spread150", "same150", "high150", "grid150", "touch150", "shed150",
           "pois40", "pois150", "pois400", "inside", "centre_d", "centre_n", "n400", "cover400")
GAP = 25


def count(buildings: list[tuple[dict, object]], places: np.ndarray) -> tuple[list[str], np.ndarray]:
    """`buildings`: what the map knows of each and its outline, in metres from the spot. `places`: where the map knows a business or anything else with a name."""
    P, G = [], []
    for p, g in buildings:
        if g.geom_type == "MultiPolygon":
            g = max(g.geoms, key=lambda q: q.area)
        if g.geom_type == "Polygon" and not p.get("is_underground") and (g := shapely.Polygon(g.exterior)).area >= 12:
            P.append(p)
            G.append(g)
    if not P:
        return [], np.zeros((0, len(COUNTED)))
    G, n = np.array(G), len(P)
    C, A, L = shapely.get_coordinates(shapely.centroid(G)), shapely.area(G), shapely.length(G)
    long, wide, turn = np.zeros(n), np.zeros(n), np.zeros(n)
    for i, r in enumerate(shapely.oriented_envelope(G)):
        q = np.asarray(r.exterior.coords)
        a, b = q[1] - q[0], q[2] - q[1]
        if np.hypot(*a) < np.hypot(*b):
            a, b = b, a
        long[i], wide[i], turn[i] = np.hypot(*a), np.hypot(*b), math.atan2(a[1], a[0])
    high = np.array([p.get("height") or (p["num_floors"] * 3.2 + .6 if p.get("num_floors") else 0) for p in P], float)
    tree = shapely.STRtree(G)
    i, j = tree.query(G, "dwithin", GAP)
    i, j = i[i != j], j[i != j]
    d = shapely.distance(G[i], G[j])
    leans, gap = np.bincount(i[d < .6], minlength=n) > 0, np.full(n, float(GAP))
    np.minimum.at(gap, i[d >= .6], d[d >= .6])
    pois = places[np.abs(places).max(1) < 600] if len(places) else np.zeros((0, 2))
    middle, most = np.zeros(2), float(len(pois))
    if len(pois) > 4:
        w = np.exp(-((pois[:, None] - pois[None]) ** 2).sum(2) / 28800).sum(1)
        middle, most = pois[w.argmax()], float(w.max())
    inside = np.zeros(n)
    if len(pois):
        np.add.at(inside, tree.query(shapely.points(pois), "dwithin", 1.)[1], 1)
    out = np.zeros((n, len(COUNTED)))
    for k in range(n):
        d = np.hypot(*(C - C[k]).T)
        a, o = d < 150, d > 0
        q = np.hypot(*(pois - C[k]).T)
        logs, w, told = np.log(A[a]), np.sqrt(A[a]), high[a][high[a] > 0]
        out[k] = [math.log(A[k]), 4 * math.pi * A[k] / L[k] ** 2, A[k] / max(long[k] * wide[k], 1), long[k], wide[k], gap[k], (o & (d < 60)).sum(), A[o & (d < 60)].sum() / 11310,
                  (o & a).sum(), A[o & a].sum() / 70686, np.median(logs), logs.std(), (np.abs(logs - logs.mean()) < .25).mean(), np.median(told) if len(told) else -1,
                  abs((w * np.exp(4j * turn[a])).sum()) / w.sum(), leans[a].mean(), (A[a] < 40).mean(), (q < 40).sum(), (q < 150).sum(), (q < 400).sum(), inside[k],
                  math.hypot(*(C[k] - middle)), most, (o & (d < 400)).sum(), A[o & (d < 400)].sum() / 502655]
    return [str(p["id"]) for p in P], out
