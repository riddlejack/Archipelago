"""The steps Jack went down to the water for his stack photograph (N56: "There was a staircase that I remember going
down next to somebody's house basically to get into the water ... right now, there's kind of a staircase going off into
nothing or forming out of nothing"), laid out on the survey's ground and carved into it.

Where. His tripod (the low door, descent.ts: map 59.34 E, 264.09 N, heading 193.19) stands in the lake below
Gosaumühlstraße, which runs along the top of the bank 9 to 10.5 m over the lake; between them the 1 m terrain model
has a near-vertical bank (8 to 9 m in 3 to 4 m: a retaining wall under bushes and ivy, his 0428-002) and, 8 m to the
north, the house OSM 270158641 standing on the bank below the road. OpenStreetMap has no steps here, so their line is
designed, not surveyed: a stone landing from his feet to the bank's foot (his setup photograph IMG_1917: a concrete
edge under him, the tripod's legs in the water beyond it, a railing post at his right) and two flights of equal rise
up the bank to the road's lakeward edge, turning at a half landing, the one of the two possible turns that keeps
nearer the survey's ground and clear of the houses.

What. `stair.json` beside the inlay (the island builds it: water-stair.ts), and the inlay's heights carved under it so
the bank never stands in a tread (from heights.orig.bin, kept the first time, so a re-bake does not carve twice).

    called by pipeline/island_high_places_fabric.py
"""
import json
import math

import numpy as np

from . import island_high_places as hp

LENS = (59.34, 264.092)    # the low door's eye (descent.ts LOW), map metres
HEADING = 193.189
FEET_BACK = 0.8            # his feet behind the lens, along his line of sight
TOP = 0.30                 # the landing's top over the lake
CLEAR = 0.30               # the landing's lake corner cut square to his line of sight this far ahead of his feet, so his
                           # tripod (the column at the lens, its legs splayed round it) stands in the water 0.5 m clear
                           # of the stone (where-i-stood, November 6: the box's corner held the column 4 cm inside it)
RISE, TREAD = 0.18, 0.28   # a step
HALF = 0.62                # a flight's half width
MID = 1.4                  # the half landing's side
ROAD_EDGE = 1.7            # the stair's head: this far lakeward of the road's centreline, inside its edge
ROAD = [(61.9, 284.8), (56.2, 275.9), (50.4, 268.9), (43.0, 263.9)]   # Gosaumühlstraße, OSM way 102017547


def _dir(b):
    r = math.radians(b)
    return np.array([math.sin(r), math.cos(r)])


def design(ground_at, built_at, log=print):
    """ground_at(e, n) -> metres over the lake; built_at(e, n) -> True inside a building."""
    lens = np.array(LENS)
    feet = lens + FEET_BACK * _dir(HEADING + 180)
    # the landing runs from just ahead of his toes to the bank's foot, along the way the ground rises fastest
    best = None
    for b in range(240, 340, 2):
        for t in np.arange(0.5, 9.0, 0.25):
            q = feet + t * _dir(b)
            if ground_at(*q) > TOP + 0.25:
                if best is None or t < best[1]:
                    best = (b, t)
                break
    lb, lt = best
    root = feet + (lt + 0.3) * _dir(lb)
    lake_edge = feet - 0.35 * _dir(lb)
    # the top: the road's lakeward edge nearest the root
    pts = []
    for a, q in zip(ROAD[:-1], ROAD[1:]):
        a, q = np.array(a), np.array(q)
        d = q - a
        nrm = np.array([d[1], -d[0]]) / np.linalg.norm(d)
        if np.dot(nrm, root - a) < 0:
            nrm = -nrm   # toward the lake (the root's side)
        for s in np.linspace(0, 1, 40):
            pts.append((a + s * d + ROAD_EDGE * nrm, a + s * d))
    # the head along the road's lakeward edge, the split between the flights and the turn: the layout nearest the
    # survey's bank, a step standing proud of the bank costing three times one cut into it (a cut is hidden by its
    # side wall; a proud flight is masonry built out from the bank), never through a house
    def solve(c0, c1, r_a, r_b):
        c = c1 - c0
        dd = np.linalg.norm(c)
        a = (r_a ** 2 - r_b ** 2 + dd ** 2) / (2 * dd)
        if r_a ** 2 - a ** 2 < 0:
            return []
        hh = math.sqrt(r_a ** 2 - a ** 2)
        base = c0 + a * c / dd
        perp = np.array([-c[1], c[0]]) / dd
        return [base + hh * perp, base - hh * perp]

    options = []
    for top, centre in pts:
        if np.linalg.norm(top - root) > 14:
            continue
        y_top = ground_at(*centre)
        steps = int(round((y_top - TOP) / RISE))
        for n2 in range(int(steps * 0.3), int(steps * 0.7) + 1):
            n1 = steps - n2
            l2, l1 = n2 * TREAD, n1 * TREAD
            for mid in solve(root, top, l2 + MID / 2, l1 + MID / 2):
                u2 = (mid - root) / np.linalg.norm(mid - root)
                u1 = (top - mid) / np.linalg.norm(top - mid)
                m2 = root + l2 * u2
                m1 = top - l1 * u1
                y_mid = TOP + n2 * RISE
                cost, hit, gap = 0.0, 0, 0.0
                for s in np.linspace(0, 1, 24):
                    for (p0, p1, y0, y1) in ((root, m2, TOP, y_mid), (m1, top, y_mid, y_top)):
                        p = p0 + s * (p1 - p0)
                        d = (y0 + s * (y1 - y0)) - ground_at(*p)
                        cost += 3 * d if d > 0 else -d
                        gap += abs(d)
                        for off in (-HALF, HALF):
                            q = p + off * np.array([u2[1], -u2[0]])
                            hit += built_at(*q)
                options.append((hit * 1000 + cost, hit, gap / 48, top, steps, n2, n1, mid, u2, u1, m2, m1, y_mid, y_top))
    _, hit, err, top, steps, n2, n1, mid, u2, u1, m2, m1, y_mid, y_top = min(options, key=lambda o: o[0])
    log(f"stair: landing {lt + 0.65:.1f} m at bearing {lb}, {steps} steps from {TOP:.2f} to {y_top:.2f} m, flights "
        f"{n2} and {n1}, mean gap to the survey's ground {err:.2f} m, {hit} samples in a house")
    bearing = lambda u: (math.degrees(math.atan2(u[0], u[1])) + 360) % 360
    # the landing as it is built (water-stair.ts): the box from 0.05 m past its lake edge to 0.05 m past its root, its
    # corner on the camera's side cut along a line square to his heading CLEAR ahead of his feet
    ul = (root - lake_edge) / np.linalg.norm(root - lake_edge)
    nl = np.array([ul[1], -ul[0]])
    a0, a1 = lake_edge - 0.05 * ul, root + 0.05 * ul
    ring = [a0 - 0.8 * nl, a1 - 0.8 * nl, a1 + 0.8 * nl, a0 + 0.8 * nl]
    hd = _dir(HEADING)
    h = lambda q: float(np.dot(q - feet, hd)) - CLEAR
    poly = []
    for i, p in enumerate(ring):
        q = ring[(i + 1) % len(ring)]
        if h(p) <= 0:
            poly.append(p)
        if (h(p) <= 0) != (h(q) <= 0):
            poly.append(p + (q - p) * (h(p) / (h(p) - h(q))))
    def seg_d(c, p, q):
        t = min(max(np.dot(c - p, q - p) / np.dot(q - p, q - p), 0.0), 1.0)
        return float(np.linalg.norm(c - (p + t * (q - p))))
    clear = min(seg_d(lens, poly[i], poly[(i + 1) % len(poly)]) for i in range(len(poly)))
    log(f"stair: the landing cut square to his heading {CLEAR:.2f} m ahead of his feet, the lens {clear:.2f} m from its stone")
    flights = []
    for (p0, u, n, y0) in ((root, u2, n2, TOP), (m1, u1, n1, y_mid)):
        flights.append({"from": [round(float(p0[0]), 3), round(float(p0[1]), 3)], "bearing": round(bearing(u), 2),
                        "steps": n, "rise": RISE, "tread": TREAD, "y0": round(y0, 3), "half": HALF})
    return {
        "$comment": "Written by pipeline/island_high_places_stair.py (designed on the survey, not surveyed); do not edit by hand.",
        "feet": [round(float(feet[0]), 3), round(float(feet[1]), 3)], "heading": HEADING,
        "landing": {"from": [round(float(lake_edge[0]), 3), round(float(lake_edge[1]), 3)],
                    "to": [round(float(root[0]), 3), round(float(root[1]), 3)], "half": 0.8, "top": TOP,
                    "poly": [[round(float(p[0]), 3), round(float(p[1]), 3)] for p in poly], "clear": CLEAR},
        "flights": flights,
        "mid": {"at": [round(float((m2[0] + m1[0]) / 2), 3), round(float((m2[1] + m1[1]) / 2), 3)],
                "half": MID / 2 + 0.05, "top": round(y_mid, 3),
                "bearing": round(bearing(u2), 2)},
        "top": {"at": [round(float(top[0]), 3), round(float(top[1]), 3)], "y": round(y_top, 3)},
    }


def footprint(doc, step=0.25):
    """(e, n, tread height, half width) samples over the stair's treads and landings, for the carve."""
    out = []
    for f in doc["flights"]:
        u = _dir(f["bearing"])
        p0 = np.array(f["from"])
        run = f["steps"] * f["tread"]
        for s in np.arange(0, run + 1e-6, step):
            out.append((*(p0 + s * u), f["y0"] + min(f["steps"], math.floor(s / f["tread"]) + 1) * f["rise"], f["half"] + 0.35))
    m = doc["mid"]
    out.append((m["at"][0], m["at"][1], m["top"], m["half"] + 0.35))
    a, q = np.array(doc["landing"]["from"]), np.array(doc["landing"]["to"])
    for s in np.linspace(0, 1, 30):
        p = a + s * (q - a)
        out.append((p[0], p[1], doc["landing"]["top"], doc["landing"]["half"] + 0.3))
    return out
