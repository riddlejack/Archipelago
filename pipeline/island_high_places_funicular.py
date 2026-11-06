"""The Salzbergbahn's rail profile for the Hallstatt island (site/src/islands/high-places/funicular.ts).

    pipeline/.venv/bin/python -m pipeline.island_high_places_funicular          prints the table funicular.ts holds
    pipeline/.venv/bin/python -m pipeline.island_high_places_funicular --check  and the fit, every 10 m

Offline: reads the 1 m laser survey (near-dtm, near-dsm in terrain_cache/source/hallstatt-als, BEV ALS 2020-2022) and
OpenStreetMap's way 3012119 (the cached osm.json, ODbL).

The line in plan is the straight chord from the way's first node (the valley station, 47.5563809 N 13.6450910 E) to
its last (the top station, 47.5603337 N 13.6430300 E): 466.05 m on a bearing of 340.56 degrees; every node of the way
is within 1.2 m of it but the two at the passing loop's west track (3.5 m). The rails are on a trestle, and the
survey's surface model (DSM) sees its deck where no crown overhangs it: the profile is a smooth curve (second
differences penalised) fitted to the lower envelope of the surface's median across the middle two metres of the
line (a point the surface stands more than 0.6 m above loses its weight: a crown over the deck), held

  * at the valley station's published height, 513 m (5.1 m over the lake's 507.86), and the top station's, 838 m
    (330.1 m), at the way's end nodes (lift-world.info 3220; Wikidata Q110063401);
  * no steeper than GMAX (the line's steepest is 81.5 %, lift-world; the survey's plan has a metre of slack);
  * never more than 0.3 m under the bare ground (DTM): on the rock above the high trestle the rails run on the
    rock in a shallow cut.

Found so: the slope length 570.7 m (the published route is 548 m between the buffers), the steepest 0.836 at the
rock step 380 m along the plan, and the passing loop's middle (plan 237.7 m, between the loop way 81178718's ends)
at 285.8 m of slope, 0.5 m from the rope's middle (285.3 m): where two counterweighted cars must meet. The deck
stands up to 24 m over the gully under the rock step and 17 m over the hollow under the loop, 1 to 8 m elsewhere.
"""

import argparse
import json
import math

import numpy as np

from .island_high_places import LAKE_LEVEL_M, SOURCE, ll_to_xy, load_window

WAY = 3012119
GMAX = 0.83
STEP = 2.0


def _bilinear(a, x0, y1, cell, e, n):
    c = (e - x0) / cell - 0.5
    r = (y1 - n) / cell - 0.5
    c0, r0 = int(math.floor(c)), int(math.floor(r))
    fc, fr = c - c0, r - r0
    v = a[r0:r0 + 2, c0:c0 + 2].astype(float)
    return (v[0, 0] * (1 - fc) * (1 - fr) + v[0, 1] * fc * (1 - fr) + v[1, 0] * (1 - fc) * fr + v[1, 1] * fc * fr) - LAKE_LEVEL_M


def profile():
    osm = json.loads((SOURCE / "osm.json").read_text())["elements"]
    way = next(e for e in osm if e["type"] == "way" and e["id"] == WAY)
    P = np.array([ll_to_xy(g["lat"], g["lon"]) for g in way["geometry"]])
    dtm, x0, y1, cell = load_window("near-dtm")
    dsm = load_window("near-dsm")[0]
    A, B = P[0], P[-1]
    L = float(np.linalg.norm(B - A))
    u = (B - A) / L
    nrm = np.array([u[1], -u[0]])
    S = np.linspace(0, L, int(math.ceil(L)) + 1)  # about a metre apart
    G = np.array([_bilinear(dtm, x0, y1, cell, *(A + u * s)) for s in S])
    M = np.array([np.median([_bilinear(dsm, x0, y1, cell, *(A + u * s + nrm * t)) for t in (-1.0, -0.5, 0, 0.5, 1.0)]) for s in S])
    n = len(S)
    use = (S >= 20) & (S <= 446)  # the stations' roofs at either end are not the deck
    lam = 4e4
    D1 = np.diff(np.eye(n), 1, axis=0)
    D2 = np.diff(np.eye(n), 2, axis=0)
    w = use.astype(float)
    fixed = {0: 513.0 - LAKE_LEVEL_M, n - 1: 838.0 - LAKE_LEVEL_M}
    over = np.zeros(n - 1)
    under = np.zeros(n)
    y = M.copy()
    for _ in range(60):
        Aq = np.diag(w) + lam * D2.T @ D2 + 1e4 * D1.T @ np.diag(over) @ D1 + np.diag(200 * under)
        rhs = w * M + 1e4 * D1.T @ (over * GMAX) + 200 * under * (G + 0.3)
        for k, v in fixed.items():
            Aq[k, :] = 0
            Aq[k, k] = 1e6
            rhs[k] = v * 1e6
        y = np.linalg.solve(Aq, rhs)
        r = M - y
        w = np.where(use, np.where(r > 0.6, 0.05 / (1 + r), 1.0), 0.0)
        over = np.maximum(over, (np.diff(y) > GMAX).astype(float))
        under = np.maximum(under, (y < G + 0.3).astype(float))
    return {"A": A, "B": B, "L": L, "bearing": math.degrees(math.atan2(u[0], u[1])) % 360, "S": S, "y": y, "G": G, "M": M}


def main():
    ap = argparse.ArgumentParser()
    ap.add_argument("--check", action="store_true")
    a = ap.parse_args()
    p = profile()
    S, y = p["S"], p["y"]
    ds = np.hypot(np.diff(S), np.diff(y))
    sl = float(np.sum(ds))
    print(f"// plan {p['L']:.2f} m on {p['bearing']:.2f} degrees from map ({p['A'][0]:.2f}, {p['A'][1]:.2f}); slope {sl:.1f} m;"
          f" steepest {np.max(np.diff(y) / np.diff(S)):.3f}")
    pts = np.linspace(0, p["L"], int(round(p["L"] / STEP)) + 1)  # STEP metres of plan apart, end to end
    vals = np.interp(pts, S, y)
    print("const RAIL = [" + ", ".join(f"{v:.2f}" for v in vals) + "];")
    if a.check:
        for s in range(0, int(p["L"]) + 1, 10):
            print(f"{s:4d} rail {np.interp(s, S, y):7.2f} surface {np.interp(s, S, p['M']):7.2f} ground {np.interp(s, S, p['G']):7.2f}")


if __name__ == "__main__":
    main()
