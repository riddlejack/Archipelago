"""Trams, and San Francisco's cable cars: the tracks the map has in the streets, joined into runs from one edge of the place to the other.

The map knows every rail, which way each is laid and where the stops are, by name. What it does not know is which way cars run on
it: of two tracks side by side that is told by the side of the road people drive on there. The viewer (viewer/src/trams.ts) lays
the rails on the road as it is, and runs the cars, which wait at stops, at lights and behind whoever is in their way."""

from __future__ import annotations

import math

import numpy as np
import shapely

from .traffic_tables import LEFT

REACH = 640.0  # metres from the middle: rails lie, and cars run, as far as streets are drawn in full
CABLE = ("hyde street", "powell street", "mason street", "california street", "jackson street", "washington street", "taylor street", "columbus avenue")
# where cars of the first half of the last century still run every day, and how large a share of those one meets are such
OLD = {"PT/Lisboa": .85, "PT/Lisbon": .85, "PT/Porto": 1.0, "US/New Orleans": 1.0, "US/San Francisco": 1.0, "IT/Milano": .35, "IT/Milan": .35, "PT/Sintra": 1.0, "ES/Sóller": 1.0, "BR/Rio de Janeiro": .5, "IN/Kolkata": 1.0,
       "GB/Blackpool": .2, "US/Memphis": 1.0, "US/Dallas": .8, "TR/İstanbul": .3, "HU/Budapest": .15, "CZ/Praha": .06, "AU/Melbourne": .12, "RO/București": .1, "HK/": 1.0, "US/Philadelphia": .6, "CA/Toronto": .03}


# how the ones everybody knows are painted: body, and the second colour of the window band; others go by the livery in traffic_tables.py
PAINT = {"PT/Lisboa": dict(old=("yellow", "white"), modern=("yellow", "white")), "PT/Lisbon": dict(old=("yellow", "white"), modern=("yellow", "white")), "PT/Porto": dict(old=("#7a3b1e", "cream")),
         "IT/Milano": dict(old=("#d9a400", "cream"), modern=("green", "white")), "IT/Milan": dict(old=("#d9a400", "cream"), modern=("green", "white")), "US/New Orleans": dict(old=("#4a5a34", "#8a3a22")),
         "US/San Francisco": dict(old=("green", "cream")), "BR/Rio de Janeiro": dict(old=("yellow", "cream")), "HK/": dict(old=("green", "cream")), "HU/Budapest": dict(old=("yellow", "white"), modern=("yellow", "white")),
         "AU/Melbourne": dict(old=("#5b1f22", "cream"), modern=("white", "#6aa84a")), "CZ/": dict(old=("red", "cream"), modern=("red", "white")), "CH/Zürich": dict(modern=("#1f5fa8", "white")), "AT/Wien": dict(modern=("red", "white")), "AT/Vienna": dict(modern=("red", "white"))}


def _pieces(w) -> list[np.ndarray]:
    """Every length of tram track on the ground, or on a bridge that streets run over too."""
    box, out, seen = shapely.box(-REACH, -REACH, REACH, REACH), [], set()
    for f in w.data["near"].get("segment", []):
        if f.props.get("subtype") != "rail" or f.props.get("class") != "tram" or f.props.get("id") in seen or f.geom.geom_type != "LineString":
            continue
        seen.add(f.props.get("id"))
        sunk = [r.get("between") or [0.0, 1.0] for r in f.props.get("level_rules") or [] if (r.get("value") or 0) < 0]
        g = shapely.force_2d(f.geom)
        for a, b in sunk:
            g = g.difference(shapely.ops.substring(shapely.force_2d(f.geom), a, b, normalized=True).buffer(.01))
        for q in shapely.get_parts(g.intersection(box)):
            if q.geom_type == "LineString" and q.length > .5:
                out.append(np.asarray(q.coords)[:, :2])
    return out


def _way(c: np.ndarray, end: int) -> np.ndarray:
    """Which way a line leaves at one of its ends (0 or -1), over its last few metres."""
    p = c if end else c[::-1]
    line = shapely.LineString(p)
    a = np.asarray(line.interpolate(max(line.length - 8, 0)).coords[0])
    return (p[-1] - a) / max(math.hypot(*(p[-1] - a)), 1e-9)


def join(pieces: list[np.ndarray]) -> list[np.ndarray]:
    """Pieces that meet end to end, made one: at a set of points the straightest goes on, and the other begins or ends there."""
    left = sorted(pieces, key=lambda c: -shapely.LineString(c).length)
    out = []
    while left:
        c = left.pop(0)
        for end in (-1, 0):
            while True:
                tip, way, best = c[end], _way(c, end), (math.cos(math.radians(40)), None, 0)
                for i, q in enumerate(left):
                    for e in (0, -1):
                        if math.hypot(*(q[e] - tip)) < .4 and (d := -float(way @ _way(q, e))) > best[0]:
                            best = d, i, e
                if best[1] is None:
                    break
                q = left.pop(best[1])
                q = q if best[2] == 0 else q[::-1]  # leading away from the tip
                c = np.vstack([c, q[1:]]) if end else np.vstack([q[::-1][:-1], c])
        out.append(c)
    return out


def bent(c: np.ndarray, sigma: float = 2.5) -> np.ndarray:
    """The track as rails can lie: the map draws a bend with a few straight pieces, and steel has no corners. Its two ends stay where they are."""
    line = shapely.LineString(c)
    n = max(8, math.ceil(line.length))
    p = np.array([line.interpolate(s).coords[0] for s in np.linspace(0, line.length, n + 1)])
    step = line.length / n
    k = min(math.ceil(3 * sigma / step), n)
    round_ = np.exp(-.5 * (np.arange(-k, k + 1) * step / sigma) ** 2)
    far = np.vstack([2 * p[0] - p[k:0:-1], p, 2 * p[-1] - p[-2:-k - 2:-1]])  # turned about each end, so that the ends hold
    return np.stack([np.convolve(far[:, i], round_ / round_.sum(), "valid") for i in range(2)], 1)


def _turned(runs: list[np.ndarray], left: bool) -> list[np.ndarray]:
    """Each run in the way its cars go. Lines are mostly drawn that way already; where another lies beside one, the side people drive on tells."""
    lines = [shapely.LineString(c) for c in runs]
    out = []
    for i, c in enumerate(runs):
        vote = 0
        for s in np.arange(6, lines[i].length - 6, 12):
            p, q = np.asarray(lines[i].interpolate(s).coords[0]), np.asarray(lines[i].interpolate(s + 1).coords[0])
            t = (q - p) / max(math.hypot(*(q - p)), 1e-9)
            for j, o in enumerate(lines):
                if j == i or not 2.2 < (d := o.distance(shapely.Point(p))) < 5.5:
                    continue
                k = o.project(shapely.Point(p))
                u, v = np.asarray(o.interpolate(max(k - 1, 0)).coords[0]), np.asarray(o.interpolate(k + 1).coords[0])
                m, along = np.asarray(o.interpolate(k).coords[0]) - p, (v - u) / max(math.hypot(*(v - u)), 1e-9)
                if abs(float(along @ t)) > .95:
                    vote += 1 if float(m @ np.array([-t[1], t[0]])) > 0 else -1  # x runs east and z south: this is to the right
        # who keeps to the right has the other track on the left
        out.append(c[::-1] if vote * (-1 if left else 1) > 2 else c)
    return out


def find(w) -> dict | None:
    """`trams` in world.json: runs of track, the way cars go on each, with the stops along it; and which make of car runs there."""
    pieces = _pieces(w)
    if sum(shapely.LineString(c).length for c in pieces) < 60:
        return None
    cc = (w.place.get("cc") or "").upper()
    runs = [c for c in _turned(join(pieces), cc in LEFT) if shapely.LineString(c).length > 45]
    halts = [f for f in w.data["near"].get("infrastructure", []) if f.props.get("class") in ("stop_position", "platform", "bus_stop") and f.geom.length < 200]
    streets = [f for f in w.data["near"].get("segment", []) if f.props.get("subtype") == "road" and f.name]
    tree = shapely.STRtree([f.geom for f in streets])
    here = lambda t, other: next((v for k, v in t.items() if k.split("/")[0] == cc and (not k.split("/")[1] or k.split("/")[1] in (w.place.get("locality"), w.place.get("county")))), other)
    town = here(OLD, 0.0)
    sf = cc == "US" and "San Francisco" in (w.place.get("locality"), w.place.get("county"))
    tracks, cable = [], 0.0
    for c in runs:
        line = shapely.LineString(bent(c)).simplify(.015)
        found = []
        for f in halts:
            on = f.geom if f.props["class"] == "stop_position" else f.geom.centroid
            if line.distance(on) < (.9 if f.props["class"] == "stop_position" else 4.2):
                found.append((f.props["class"] != "stop_position", float(line.project(on)), f.name or ""))
        stops: list[tuple[float, str]] = []
        for _, s, name in sorted(found):  # where cars halt is known best where the map says it to the metre
            if 12 < s < line.length - 12 and all(abs(s - q) > 55 for q, _ in stops):
                stops.append((s, name))
        at = [line.interpolate(s) for s in np.arange(5, line.length, 40)]
        over = [any(streets[k].name.casefold().startswith(CABLE) for k in tree.query(q.buffer(4), predicate="intersects")) for q in at]
        is_cable = sf and sum(over) > .6 * len(over)
        cable += line.length * is_cable
        tracks.append(dict(line=[[round(float(x), 2), round(float(z), 2)] for x, z in line.coords], stops=[[round(s, 1), n] for s, n in sorted(stops)], make="cable" if is_cable else "old" if town >= 1 else "mixed" if town else "modern"))
    if not tracks:
        return None
    w.note("tram tracks", "mapped", "Overture Maps, OpenStreetMap", f"{sum(shapely.LineString(t['line']).length for t in tracks) / 1000:.1f} km of rail in the streets, with {sum(len(t['stops']) for t in tracks)} stops" + (", among them San Francisco's cable cars" if cable else ""))
    return dict(tracks=tracks, old=town, left=cc in LEFT, paint=here(PAINT, {}))
