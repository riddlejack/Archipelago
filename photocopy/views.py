"""Where to stand: the spots round about with the best view, found by looking out from many of them."""

from __future__ import annotations

import math
import re
from concurrent.futures import ThreadPoolExecutor

import numpy as np
import shapely
from . import nd as ndimage

from . import bridges, castles, dzong, eastern, exposed, fallpeak, fountains, frame, geo, geysers, ghats, greatwall, islet, landmarks, marketview, marvels, megaliths, mosques, necropolis, oldman, pulpit, registan, sight, spine, surface, underneath, waterlane, windowrock
from .sources.overture import Feature

STEP = 3.0  # degrees between rays
ASKED = 8.6  # the look at the very thing whose place was given, before every other
WIDE = 66.0  # what one look takes in
EYE = 1.65
COMPASS = "north north-east east south-east south south-west west north-west".split()


def _between(a, b):
    return np.abs((np.asarray(a) - b + 180) % 360 - 180)


def _open(w, x: np.ndarray, z: np.ndarray, by: float = 3) -> np.ndarray:
    """Where one can stand: dry and fairly level, with nothing overhead or in one's face."""
    y, top = w.height(x, z), w.height(x, z, "top")
    ok = top - y < .5
    for dx, dz in ((by, 0), (-by, 0), (0, by), (0, -by)):
        ok &= (np.abs(w.height(x + dx, z + dz) - y) < 1.4) & (w.height(x + dx, z + dz, "top") - y < 2.2)
    if ok.any() and len((w.data.get("near") or {}).get("building", [])) > 30:  # nor down in a town's dry moat, with its wall before the lens (the Invalides)
        up = np.array([np.max([w.height(x + d * math.sin(t), z - d * math.cos(t)) for d in (5, 8, 11)], 0) - y for t in np.arange(8) * math.pi / 4])
        ok &= ~((np.minimum(up[:4], up[4:]) > 1.2) & (np.maximum(up[:4], up[4:]) < 6)).any(0)
    for q in [f.geom for f in (w.data.get("near") or {}).get("infrastructure", []) if f.props.get("class") == "fountain"]:  # nor in a fountain, whose jets would cross the lens
        ok &= ~(shapely.distance(q, shapely.points(x, z)) < (3 if q.geom_type.endswith("Polygon") else 6))
    wet = w.data.get("wet", {}).get(0)
    return ok & (w.grids[0].sample(wet.astype(np.float32), x, z) < .01) if wet is not None else ok


def _quays(w, b, most: int = 24) -> list[tuple]:
    """Spots on the banks to either side of a bridge, as far off as it takes to have all of it in the frame. In an old town the quay is a few metres broad, and a loose draw of spots misses it."""
    wet = w.data.get("wet", {}).get(0)
    if wet is None or not 25 < b.length < 400:
        return []
    ends = b.at(np.array([0.0, b.length]))
    mid, along = ends.mean(0), (ends[1] - ends[0]) / max(np.hypot(*(ends[1] - ends[0])), 1e-6)
    side = np.array([-along[1], along[0]])
    u, v = np.meshgrid(np.arange(-.9, .91, .1) * b.length, np.arange(.6, 2.41, .12) * b.length)
    q = np.concatenate([mid + u.reshape(-1, 1) * along + k * v.reshape(-1, 1) * side for k in (1, -1)])
    q = q[(np.abs(q - (w.grids[0].cx, w.grids[0].cz)) < w.grids[0].half - 12).all(1)]
    q = q[_open(w, *q.T, by=1.2)] if len(q) else q
    if not len(q):
        return []
    lap = np.max([w.grids[0].sample(wet.astype(np.float32), q[:, 0] + 6 * math.sin(a), q[:, 1] + 6 * math.cos(a)) for a in np.arange(0, 2 * np.pi, .785)], 0) > .5
    q = q[lap]
    wide = np.abs((np.degrees(np.arctan2(ends[0, 0] - q[:, 0], q[:, 1] - ends[0, 1]) - np.arctan2(ends[1, 0] - q[:, 0], q[:, 1] - ends[1, 1])) + 180) % 360 - 180)
    q = q[np.argsort(np.abs(wide - 46))[:most]]
    return [(float(x), float(z), sight.fan(w, np.array([x, float(w.height(x, z)[0]) + EYE, z]), 0, 360 - STEP, STEP, far=4000)) for x, z in q]


def _candidates(w, reach: float) -> np.ndarray:
    """Open, fairly level ground within reach: on the roads and paths, and on a loose grid."""
    rng = np.random.default_rng(5)
    s = reach / 7
    g = np.stack(np.meshgrid(np.arange(-reach, reach + 1, s), np.arange(-reach, reach + 1, s)), -1).reshape(-1, 2)
    P = [np.zeros((1, 2)), g + rng.uniform(-.35, .35, g.shape) * s]
    ways = [f.geom for f in w.data["near"].get("segment", []) if f.props.get("subtype") == "road" and f.geom.length > 15]
    for q in ways:
        P.append(np.array([q.interpolate(d).coords[0][:2] for d in np.arange(7, q.length, 45)]).reshape(-1, 2))
    P = np.concatenate(P)
    P = P[np.hypot(*P.T) < reach]
    P = P[_open(w, *P.T)]
    if len(P) > 170:  # the nearest ones, those on a brink or by the water's edge, and a fair draw of the rest
        near = np.argsort(np.hypot(*P.T))
        rest = near[40:]
        x, z = P[rest].T
        fall = np.max([w.height(x, z) - w.height(x + 45 * math.sin(a), z - 45 * math.cos(a), "top") for a in np.arange(0, 2 * np.pi, .52)], 0)
        rest = rest[np.argsort(-fall)]
        P = P[np.concatenate([near[:40], rest[:60], rng.choice(rest[60:], 70, replace=False)])]
    return P


def _boat(w, x: float, z: float) -> float:
    """The water there, a sea as well as a lake, and never the bed under it."""
    level = (w.data.get("water_level") or [None])[0]
    return max(w.footing(x, z), float(w.grids[0].sample(level, np.array([x]), np.array([z]))[0]) if level is not None else -1e9)


def _afloat(w, reach: float) -> list[tuple[float, float, float]]:
    """Out on the water, where nobody can stand on anything: x, z and the deck of a boat there."""
    s = reach / 5
    P = np.stack(np.meshgrid(np.arange(-reach, reach + 1, s), np.arange(-reach, reach + 1, s)), -1).reshape(-1, 2)
    P = P[np.argsort(np.hypot(*P.T))]
    wet = w.data.get("wet", {}).get(0)
    P = P[(np.hypot(*P.T) < reach) & w.grids[0].contains(*P.T, 20)]
    P = P[w.grids[0].sample(wet.astype(np.float32), *P.T) > .99] if wet is not None else P[:0]
    P = P if len(P) else np.zeros((1, 2))
    return [(float(x), float(z), _boat(w, x, z)) for x, z in P[:40]]


def _signed(w, reach: float) -> np.ndarray:
    """Where the map has a viewpoint: people go there to look, and have found the place long before any sum of ours."""
    P = np.array([f.geom.centroid.coords[0][:2] for f in w.data["near"].get("infrastructure", []) if f.props.get("class") == "viewpoint"]).reshape(-1, 2)
    P = P[(np.hypot(*P.T) < reach) & (np.abs(P) < w.grids[0].half - 60).all(1)]
    P = P[w.height(P[:, 0], P[:, 1], "top") - w.height(P[:, 0], P[:, 1]) < 1.5] if len(P) else P
    wet = w.data.get("wet", {}).get(0)
    if wet is None or not len(P):
        return P
    dry = w.grids[0].sample(wet.astype(np.float32), P[:, 0], P[:, 1]) < .01
    return P[dry | np.array([_on_deck(w, x, z) is not None for x, z in P])]  # (or on a bridge over it)


def _houses(w, reach: float) -> np.ndarray:
    """The tops of the houses round about, x y z, with the square metres each stands on."""
    P = [(*f.geom.centroid.coords[0][:2], f.geom.area) for k in ("near", "mid") for f in w.data[k].get("building", []) if f.geom.area > 25]
    P = np.array(P).reshape(-1, 3)
    P = P[np.hypot(P[:, 0], P[:, 1]) < reach + 1500]
    return np.column_stack([P[:, 0], w.height(P[:, 0], P[:, 1], "top") if len(P) else P[:, 0], P[:, 1], P[:, 2]])


def _village(f, houses: np.ndarray) -> np.ndarray:
    """How much of a town each look holds: the houses in sight that stand off a way, 0 to 1 for each ray."""
    d = np.hypot(houses[:, 0] - f.eye[0], houses[:, 2] - f.eye[2])
    q = (d > 70) & (d < 1500)
    if q.sum() < 12:
        return np.zeros(len(f.az))
    q[q] = f.sees(houses[q, :3], 0.25)
    to = np.degrees(np.arctan2(houses[q, 0] - f.eye[0], f.eye[2] - houses[q, 2]))
    big = np.minimum(houses[q, 3] / 80, 3) / np.maximum(d[q] / 250, 1)  # one near counts for more than one far
    big *= 1 + np.clip((houses[q, 1] - f.eye[1]) / d[q] * 6 + .4, 0, 1)  # a village that climbs before one shows its fronts, one below only its roofs
    under = np.degrees(np.arctan2(houses[q, 1] - f.eye[1], d[q]))
    big *= np.clip((under + 38) / 12, 0, 1)  # nor does a level look show what lies at the foot of the cliff one stands on (Geiranger)
    within = _between(to[None], f.az[:, None]) < WIDE * .42
    return (1 - np.exp(-np.maximum(within @ big - 6, 0) / 45)) * np.clip((within.sum(1) - 12) / 30, 0, 1)  # (a lodge and its cabins are no village)


def _steep(w, houses: np.ndarray, step: float = 14.0) -> np.ndarray:
    """How steep the ground is that each house stands on, rise over run."""
    x, z = houses[:, 0], houses[:, 2]
    if not len(x):
        return np.zeros(0)
    return np.hypot(w.height(x + step, z) - w.height(x - step, z), w.height(x, z + step) - w.height(x, z - step)) / (2 * step)


CASCADE = 4.0  # what a look is worth that is full of houses going down a slope into the water


def _cascade(f, houses: np.ndarray, steep: np.ndarray) -> np.ndarray:
    """How much of each look houses on a steep slope fill, one over the other, 0 to 1. Counted by the size they have in the picture: hundreds of flat roofs far off weigh nothing here.
    Oia had been shown from the road behind it, over a dry field to a plain of roofs, with all its white houses above the crater at one's back."""
    d = np.hypot(houses[:, 0] - f.eye[0], houses[:, 2] - f.eye[2])
    q = (d > 35) & (d < 400) & (steep > .15)
    if q.sum() < 12:
        return np.zeros(len(f.az))
    q[q] = f.sees(houses[q, :3], 0.25)
    if q.sum() < 12:
        return np.zeros(len(f.az))
    to = np.degrees(np.arctan2(houses[q, 0] - f.eye[0], f.eye[2] - houses[q, 2]))
    under = np.degrees(np.arctan2(houses[q, 1] - f.eye[1], d[q]))
    size = np.minimum(np.minimum(np.sqrt(houses[q, 3]), 16) * 5 / d[q] ** 2 * 3283, 40)  # a front of two floors, in square degrees
    size *= np.clip((steep[q] - .15) / .3, 0, 1) * np.clip((under + 32) / 10, 0, 1)
    within = _between(to[None], f.az[:, None]) < WIDE * .42
    full = within @ size
    mean = within @ (size * under) / np.maximum(full, 1e-6)
    piled = np.sqrt(np.maximum(within @ (size * under ** 2) / np.maximum(full, 1e-6) - mean ** 2, 0))  # degrees that they reach up and down: a row along the foot of the picture is no cascade
    return (1 - np.exp(-full / 250)) * np.clip((piled - 1.5) / 2, 0, 1)


DEEP = 1.8  # what `_depth` is worth; a town that has none of it loses as much as one that has it all wins
STEEPLES = 1.2  # the church towers in a look over an old town


def _depth(f, houses: np.ndarray, wet: np.ndarray) -> np.ndarray:
    """Something near, the town in the middle and hills far off: houses at 50 to 450 m in the look, with a ridge miles behind them and water between, 0 to 1. Portree over its harbor, with the Cuillin beyond, had come fourth, behind the town as a thin line across the bay."""
    d = np.hypot(houses[:, 0] - f.eye[0], houses[:, 2] - f.eye[2])
    q = (d > 50) & (d < 450)
    if q.sum() < 12:
        return np.zeros(len(f.az))
    q[q] = f.sees(houses[q, :3], 0.25)
    to = np.degrees(np.arctan2(houses[q, 0] - f.eye[0], f.eye[2] - houses[q, 2]))
    off = (to[None] - f.az[:, None] + 180) % 360 - 180
    within = np.abs(off) < WIDE * .45
    near = np.minimum((130 / d[q]) ** 1.5, 1)
    many = within @ near
    aside = np.abs((off * within) @ near) / np.maximum(many, 1)  # (the town belongs in the middle, not at the edge of the picture)
    town = (1 - np.exp(-np.maximum(many - 5, 0) / 10)) * np.clip(1.15 - aside / (WIDE * .3), .2, 1)
    ridge = (f.skyline > .4) & (f.d[f.elev.argmax(1)] > 3000)
    far = np.array([ridge[_between(f.az, a) < WIDE / 2].mean() for a in f.az])
    return town * (.55 * np.clip(far / .5, 0, 1) + .45 * np.clip(3 * wet, 0, 1))


def _down(f, houses: np.ndarray, yaw: float) -> float:
    """How far under the level the houses in sight that way lie, by the middle one of them, in degrees."""
    d = np.hypot(houses[:, 0] - f.eye[0], houses[:, 2] - f.eye[2])
    to = np.degrees(np.arctan2(houses[:, 0] - f.eye[0], f.eye[2] - houses[:, 2]))
    q = (d > 70) & (d < 1500) & (_between(to, yaw) < 30)
    q[q] = f.sees(houses[q, :3], 0.25)
    under = np.degrees(np.arctan2(houses[q, 1] - f.eye[1], d[q]))
    under = under[under > -38]
    return float(np.median(under)) if len(under) > 12 else 90.0


def _ruined(w) -> np.ndarray:
    """The walls of the dead city that lies here (ruins.py), x y z."""
    P = np.array([f.geom.centroid.coords[0][:2] for f in w.data["near"].get("infrastructure", []) if ("ruins", "yes") in (f.props.get("source_tags") or ())]).reshape(-1, 2)
    return np.column_stack([P[:, 0], w.height(*P.T) + 1.2 if len(P) else P[:, 0], P[:, 1]])


def _city(f, walls: np.ndarray) -> np.ndarray:
    """How much of a dead city each look holds, from far enough off to see how it lies: whoever comes to Machu Picchu comes for that, and not for the hills across from it."""
    if len(walls) < 40:
        return np.zeros(len(f.az))
    d = np.hypot(walls[:, 0] - f.eye[0], walls[:, 2] - f.eye[2])
    q = walls[(d > 50) & (d < 700)]
    if not len(q):
        return np.zeros(len(f.az))
    q = q[f.sees(q[:, :3], 0.25)]
    to = np.degrees(np.arctan2(q[:, 0] - f.eye[0], f.eye[2] - q[:, 2]))
    return np.minimum((_between(to[None], f.az[:, None]) < WIDE * .42).sum(1) / (.4 * len(walls)), 1)


def _decks(w, reach: float) -> list[tuple[float, float, float]]:
    """The middles of the bridges that people walk over high above the ground: x, z and how high the deck lies. Many a place is looked at from one."""
    out = []
    towers = [f.geom for f in w.data["near"].get("building", []) if f.props.get("class") == "bridge_structure"]
    for b in w.data.get("bridges") or []:
        if b.road is not None or b.rail or b.length < 25:
            continue
        s = np.array([b.length / 2])
        (x, z), y = b.at(s)[0], float(b.deck(s)[0])
        if any(q.distance(shapely.Point(x, z)) < 2 for q in towers):  # the walk along Tower Bridge goes through its tower: a view there opened in a wall
            continue
        if math.hypot(x, z) < reach and w.grids[0].contains(x, z, 30) and y - float(w.height(x, z)[0]) > 5:
            out.append((float(x), float(z), y))
    return out


def _ice(w, f, seen: np.ndarray) -> np.ndarray:
    """Snow that lies on far mountains over land that has none, best in the middle of the picture: Lake Louise ends under its glacier, and the first look went to the gray wall beside it."""
    kinds, (x, _, z) = w.data.get("classes") or [], f.eye
    a, white = np.radians(f.az)[:, None], np.zeros(f.elev.shape)
    X, Z = x + np.sin(a) * f.d, z - np.cos(a) * f.d
    for r in range(len(kinds) - 1, 0, -1):
        g, step = w.grids[r], kinds[r].shape[0] // w.grids[r].n
        inside = g.contains(X.ravel(), Z.ravel(), g.cell).reshape(X.shape)
        white[inside] = g.sample((kinds[r][::step, ::step] == surface.SNOW).astype(np.float32), X[inside], Z[inside]) > .5
    share = seen * np.maximum(f.elev - np.maximum(f.best, -40), 0)  # degrees of the picture that each stretch takes up
    if (white * share * (f.d < 700)).sum() > .15 * (share * (f.d < 700)).sum():
        return np.zeros(len(f.az))  # winter
    up = (white * share * (f.d > 900) * (f.elev > 1)).sum(1)
    n = int(round(WIDE / STEP)) | 1
    k = np.interp(np.arange(n), [0, n // 2, n - 1], [0, 2, 0]) / n
    return np.clip(np.convolve(np.concatenate([up[-(n // 2):], up, up[:n // 2]]), k, "valid") / 2.5, 0, 1)


def _lapped(w) -> dict:
    """The water of each ring as numbers that can be asked between two cells."""
    return {r: m.astype(np.float32) for r, m in (w.data.get("wet") or {}).items() if m is not None and r < 3}


def _score(w, x: float, z: float, houses: np.ndarray | None = None, floor: float | None = None, lapped: dict | None = None):
    """How much there is to see each way from a spot: the value of a look centred on each ray, its share of water, and the rays. `floor`: what one stands on, if not the ground.
    `lapped`: `_lapped`, for whoever asks from many spots."""
    lapped = _lapped(w) if lapped is None else lapped
    eye = np.array([x, (float(w.height(x, z)[0]) if floor is None else floor) + EYE, z])
    f = sight.fan(w, eye, 0, 360 - STEP, STEP, far=60000)
    e, seen = f.elev, f.elev > f.best
    sky = f.skyline
    # depth: how far the eye travels, and in how many steps it gets there
    bands = np.array([0, 15, 60, 250, 1000, 4000, 15000, 1e9])
    layers = np.stack([(seen & (f.d >= a) & (f.d < b)).any(1) for a, b in zip(bands[1:-1], bands[2:])], 1).sum(1) / (len(bands) - 2)
    far = np.where(seen, f.d, 0).max(1)
    first = f.d[np.minimum((e > np.maximum(2, sky[:, None] - .5)).argmax(1), len(f.d) - 1)]
    wall = (sky > 9) & (first < 45)  # a house, a hedge or a bank in one's face
    wet, reach = np.zeros(len(e)), np.zeros(len(e))
    for r in (2, 1, 0):
        m = lapped.get(r)
        if m is None:
            continue
        a = np.radians(f.az)[:, None]
        X, Z = x + np.sin(a) * f.d, z - np.cos(a) * f.d
        g = w.grids[r]
        inside = g.contains(X.ravel(), Z.ravel(), g.cell).reshape(X.shape) & seen
        lap = np.zeros(X.shape)
        lap[inside] = g.sample(m, X[inside], Z[inside]) > .5
        wet = np.maximum(wet, np.clip((lap * np.maximum(e - f.best, 0) * np.clip((e + 38) / 12, 0, 1)).sum(1) / 5, 0, 1))
        reach = np.maximum(reach, (lap * f.d).max(1))
    n = int(round(WIDE / STEP)) | 1
    k = np.ones(n) / n
    wrap = lambda v: np.convolve(np.concatenate([v[-(n // 2):], v, v[:n // 2]]), k, "valid")
    relief = np.sqrt(np.maximum(wrap(sky**2) - wrap(sky) ** 2, 0)) * ~wall
    # a drop: how much of the look lies far off and below the feet
    gap = np.maximum(e - np.maximum(f.best, -40), 0) * (seen & (f.d > 200) & (e < -1.5))
    drop = np.clip(gap.sum(1) / 8, 0, 1)
    value = 1.3 * wrap(layers) + .9 * wrap(np.clip(np.log10(np.maximum(far, 100)) / 2.5 - .8, 0, 1)) + .9 * wrap(drop) + .9 * np.clip(wrap(relief) / 4, 0, 1) + .8 * np.sqrt(wrap(wet)) - 1.6 * wrap(wall.astype(float))
    value += .25 * np.clip(wrap(np.clip(sky, 0, 20)) / 10, 0, 1)
    # peaks: a high skyline that is far off, not the bank across the road
    peaks = np.where(f.d[e.argmax(1)] > 1200, np.clip(sky, 0, 30), 0)
    value += .6 * np.clip((wrap(peaks) - 7) / 12, 0, 1)
    value += .6 * _horn(f, wall)
    value += 2.2 * _trough(f, wall) * np.clip((reach - 700) / 900, 0, 1)
    value += 1.3 * _ice(w, f, seen)
    if houses is not None:
        value += 1.8 * _village(f, houses)
    return value, wrap(wet), f


FAMED = 8  # languages with a name for it: the Matterhorn has 18 of them, Mont Blanc 14, and hardly any summit near them has three


def _famed(peaks: list, f) -> np.ndarray:
    """A summit that the whole world knows, where it can be seen: nobody who comes to Zermatt has his back to the Matterhorn."""
    v, (x, y, z) = np.zeros(len(f.az)), f.eye
    for p in peaks:
        d = math.hypot(p["x"] - x, p["z"] - z)
        up = math.degrees(math.atan2(p["y"] - y, d))
        if up > 2 and f.sees(np.array([[p["x"], p["y"], p["z"]]]), .15)[0]:
            bearing = math.degrees(math.atan2(p["x"] - x, z - p["z"]))
            before = f.best[_between(f.az, bearing) < 3, np.searchsorted(f.d, .35 * d)]  # and more than its tip: over a hotel's roof only a corner of the Matterhorn stood
            v = np.maximum(v, min(.5 + (up - 2) / 8, 2.0) * min(p.get("known", 7) / 7, 2.5) * float(np.clip((up - before) / (.75 * up), .1, 1).mean()) * np.clip((30 - _between(f.az, bearing)) / 18, 0, 1))
    return v


def _over_water(peaks: list, f, wet: np.ndarray) -> np.ndarray:
    """A peak with a name that rises by itself out of the water before one: Mitre Peak is what people come to Milford Sound for, and not the fall round the corner."""
    v, (x, y, z) = np.zeros(len(f.az)), f.eye
    horn = None
    for p in peaks:
        d = math.hypot(p["x"] - x, p["z"] - z)
        if p.get("known", 0) < 2 or d < 2000 or math.degrees(math.atan2(p["y"] - y, d)) < 7:
            continue
        if f.sees(np.array([[p["x"], p["y"], p["z"]]]), .3)[0]:
            horn = _horn(f, np.zeros(len(f.az), bool)) if horn is None else horn
            off = _between(f.az, math.degrees(math.atan2(p["x"] - x, z - p["z"])))
            v = np.maximum(v, horn[int(off.argmin())] * np.clip((24 - off) / 14, 0, 1))
    return v * np.clip(3 * wet, 0, 1)


def _massif(peaks: list, f) -> np.ndarray:
    """A mountain with a name that stands behind a town from one side of the picture to the other: Cape Town's is a table and no horn, and the first view had a hotel before it."""
    v, eye = np.zeros(len(f.az)), f.eye
    high = f.skyline
    far = f.d[f.elev.argmax(1)]
    wall = np.clip((high - 3) / 4, 0, 1) * (far > 2500) * (high < 40)
    n = int(round(WIDE / STEP)) | 1
    share = np.convolve(np.concatenate([wall[-(n // 2):], wall, wall[:n // 2]]), np.ones(n) / n, "valid")
    for p in peaks:
        d = math.hypot(p["x"] - eye[0], p["z"] - eye[2])
        if p.get("known", 0) < 3 or not 2500 < d < 14000 or math.degrees(math.atan2(p["y"] - eye[1], d)) < 5:
            continue
        v = np.maximum(v, np.clip((26 - _between(f.az, math.degrees(math.atan2(p["x"] - eye[0], eye[2] - p["z"])))) / 10, 0, 1))
    return v * np.clip((share - .35) / .45, 0, 1)


def _towers(w) -> np.ndarray:
    """The rocks that stand up like towers, x y z and how high over their feet: a summit with a name and steep ground falling away on nearly all its sides (Meteora, Monument Valley)."""
    out = []
    for p in w.data.get("peaks") or []:
        if math.hypot(p["x"], p["z"]) < 4000:
            a = np.arange(0, 2 * np.pi, np.pi / 6)
            foot = np.min([w.height(p["x"] + d * np.sin(a), p["z"] - d * np.cos(a)) for d in (90, 150, 210)], 0)
            if (high := p["y"] - float(np.quantile(foot, .75))) > 40:
                out.append((p["x"], p["y"], p["z"], high))
    return np.array(out).reshape(-1, 4)


def _masts(w) -> np.ndarray:
    """The towers people built that everybody knows a town by, as `_towers` has the rocks: one with a name, 90 metres high or more, and half as high again as all
    that stands round it for 400 metres (the Space Needle; not one of thirty skyscrapers)."""
    tall = []
    for f in w.data["mid"].get("building", []):
        c = f.geom.centroid
        if (h := f.props.get("height") or 0) >= 60 and math.hypot(c.x, c.y) < 4000:
            tall.append((c.x, c.y, float(h), bool(f.name) and f.geom.area < 6000))
    out = []
    for x, z, h, named in tall:
        if named and h >= 90 and all(h > 1.5 * q[2] for q in tall if 5 < math.hypot(q[0] - x, q[1] - z) < 400):
            out.append((x, float(w.height(x, z)[0]) + h, z, h))
    return np.array(out).reshape(-1, 4)


def _steeples(w) -> np.ndarray:
    """The church towers of an old town, one a church, as `_towers` has the rocks: over Tallinn's lower town people look for its steeples, and the first
    view had its back to all of them, over a park to a row of offices. A town with one or two is known for something else."""
    out = []
    for some in (w.data.get("towers") or {}).values():
        x, z, *_, peak = max(some, key=lambda q: q[-1])
        if (high := peak - float(w.height(x, z)[0])) >= 22:
            out.append((float(x), float(peak), float(z), high))
    return np.array(out if len(out) > 2 else []).reshape(-1, 4)


def _spires(w) -> np.ndarray:
    """The pillars and fins that a laser found (fins.py), as `_towers` has them: Bryce Canyon has a thousand, and a name for six."""
    out = []
    if (fins := w.data.get("fins_wide")) is not None:
        g, h = w.data["sheet"]["grid"], w.data["sheet"]["ground"]
        lab, n = ndimage.label(fins)
        foot, some = ndimage.minimum_filter(h, 11), []
        for i, b in enumerate(ndimage.find_objects(lab)):
            m = lab[b] == i + 1
            if m.sum() * g.cell**2 >= 24:
                r, c = np.unravel_index(np.where(m, h[b], -1e9).argmax(), m.shape)
                r, c = r + b[0].start, c + b[1].start
                some.append((g.cx - g.half + (c + .5) * g.cell, float(h[r, c]), g.cz - g.half + (r + .5) * g.cell, float(h[r, c] - foot[r, c])))
        out += sorted((q for q in some if q[3] > 12 and math.hypot(q[0], q[2]) < 2000), key=lambda q: -q[3])[:250]
    return np.array(out).reshape(-1, 4)


CLOISTER = re.compile(r"\bmonast|\bμον[ήη]\b|\babb(ey|aye|azia|adia|adía)\b|\bkloster|\bконвент|\bмонаст|\bhermitage\b|\bermita\b", re.I)


def _perched(w) -> np.ndarray:
    """The monasteries that stand on rocks of their own, x y z and how high the rock is: what people come to Meteora for, where the first view had one cone of rock and nobody on it."""
    out = []
    for kind in ("place", "building"):
        for f in w.data["near"].get(kind, []):
            if not f.name or not CLOISTER.search(f.name) or kind == "place" and (f.props.get("confidence") or 0) < .6:
                continue
            c = f.geom.centroid
            if math.hypot(c.x, c.y) > 1500 or any(math.hypot(c.x - x, c.y - z) < 70 for x, _, z, _ in out):
                continue
            a = np.arange(0, 2 * np.pi, np.pi / 8)
            here = float(np.max(w.height(c.x + np.r_[0, 12 * np.sin(a[::2])], c.y - np.r_[0, 12 * np.cos(a[::2])])))
            foot = np.min([w.height(c.x + d * np.sin(a), c.y - d * np.cos(a)) for d in (70, 110, 150)], 0)
            if (high := here - float(np.quantile(foot, .4))) > 30:
                out.append((float(c.x), here + 6, float(c.y), high))
    return np.array(out).reshape(-1, 4)


def _cloisters(f, perched: np.ndarray) -> np.ndarray:
    """How well each look shows one of them: on its rock, large enough to tell what it is."""
    v = np.zeros(len(f.az))
    if not len(perched):
        return v
    d = np.hypot(perched[:, 0] - f.eye[0], perched[:, 2] - f.eye[2])
    for (x, y, z, high), far in zip(perched, d):
        if 130 < far < 1100 and f.sees(np.array([[x, y, z]]), .5)[0]:
            v += min(math.degrees(math.atan2(high, far)) / 9, 1.3) * np.clip((26 - _between(f.az, math.degrees(math.atan2(x - f.eye[0], f.eye[2] - z)))) / 12, 0, 1)
    return 1 - np.exp(-v / .8)


def _hermits(w, stood: list[tuple], perched: np.ndarray, reach: float, tops: dict) -> list[tuple]:
    """One such monastery in the middle of the picture with its rock under it, from where the most of the rock shows, near enough or with a lens long enough that it takes two fifths of the height."""
    some = []
    for x, z, f in stood if len(perched) else []:
        for px, py, pz, high in perched:
            d = math.hypot(px - x, pz - z)
            tall = math.degrees(math.atan2(high, d))
            if not 130 < d < 900 or tall < 5:
                continue
            seen = f.sees(np.array([[px, py - k * high, pz] for k in (0, .25, .5, .75)]), .5)
            if not seen[0]:
                continue
            v = 1.8 * float(np.mean(seen)) + .6 * min(tall / 14, 1) - .4 * math.hypot(x, z) / reach
            some.append((v, x, z, math.degrees(math.atan2(px - x, z - pz)) % 360, math.degrees(math.atan2(py - .45 * high - f.eye[1], d)) + 3, f, np.array([px, py + 10, pz]), tall + math.degrees(math.atan2(12, d)), math.degrees(2 * math.atan2(.45 * high + 25, d))))
    if not some:
        return []
    best = _pick(w, some)
    tops[best[1], best[2]] = best[6:]
    return [(5.4 + .8 * best[0], *best[1:6], "The monastery on its rock")]


def _rocks(f, towers: np.ndarray, many: float = 1.4) -> np.ndarray:
    """How many of them each look holds, by the degrees they rise."""
    v = np.zeros(len(f.az))
    if not len(towers):
        return v
    d = np.hypot(towers[:, 0] - f.eye[0], towers[:, 2] - f.eye[2])
    m = (d > 120) & (d < 3500)
    m[m] = f.sees(towers[m][:, :3] - (0, 3, 0), .4)
    for (x, _, z, high), far in zip(towers[m], d[m]):
        v += min(math.degrees(math.atan2(high, far)) / 5, 1.6) * np.clip((36 - _between(f.az, math.degrees(math.atan2(x - f.eye[0], f.eye[2] - z)))) / 12, 0, 1)
    return 1 - np.exp(-v / many)


def _horn(f, wall: np.ndarray) -> np.ndarray:
    """A mountain that stands up by itself, by where it is looked at: the Matterhorn over Zermatt, to which every first view there had its back.
    A far top counts by how high it stands and by how many degrees it rises above the dips on both its sides."""
    sky, far = np.maximum(f.skyline, 0), f.d[np.where(f.elev > f.best, f.elev, -90).argmax(1)] > 4000
    dip = lambda way: np.min([np.roll(sky, -way * k) for k in range(1, round(24 / STEP) + 1)], 0)
    up = np.where(far & ~wall, np.clip((sky - np.maximum(dip(1), dip(-1)) - 1.2) / 2.5, 0, 1) * np.clip((sky - 6) / 8, 0, 1), 0)
    return np.max([np.roll(up, k) for k in range(-round(9 / STEP), round(9 / STEP) + 1)], 0)


POSTS = {"street_lamp", "power_pole", "power_tower", "traffic_signals", "bus_stop", "flagpole", "utility_pole", "communication_pole"}
STREETS = {"residential", "living_street", "pedestrian", "unclassified", "tertiary", "secondary", "primary"}


GATES = re.compile(r"turm$|\btoren$|(?<!mo)tor$|\b(gate|gatehouse|clock tower|town gate|porta|porte|puerta|torre|tour|brama|baszta|poort|kap[iı]s[iı]|kulesi|v[eě]ž|br[aá]na|kapu|poarta|turnul|torn|v[aä]rav|башня|ворота|кула)\b", re.I)


def _trough(f, wall: np.ndarray) -> np.ndarray:
    """A look down a fjord or a long lake: high walls to the left and to the right, far off and not the bank next to one, and the sky coming down between them (Geiranger)."""
    far = np.where(f.d[f.elev.argmax(1)] > 500, np.clip(f.skyline, 0, 35), 0)
    at = lambda lo, hi: np.stack([np.roll(far, -int(round(q / STEP))) for q in np.arange(lo, hi + .1, STEP)])
    left, right, mid = np.sort(at(-34, -10), 0)[-4:].mean(0), np.sort(at(10, 34), 0)[-4:].mean(0), np.median(at(-5, 5), 0)
    deep = np.clip((np.minimum(left, right) - mid - 4) / 10, 0, 1)
    return np.where(wall, 0, deep)


def _gates(w) -> np.ndarray:
    """The slender old towers a town's streets run up to: (x, z, metres high). A town gate, a clock tower, what is left of a wall."""
    out = {}
    for f in w.data["near"].get("building", []) + w.data["near"].get("building_part", []):
        name = f.name or ""
        if not (GATES.search(name) or f.props.get("class") in ("gate", "city_gate")) or not 20 < f.geom.area < 260 or f.props.get("class") in ("hotel", "retail", "office", "apartments", "commercial", "warehouse", "industrial", "transportation"):
            continue
        c = f.geom.representative_point()
        x, z = c.x, c.y
        q = shapely.get_coordinates(f.geom.buffer(-1.5) if f.geom.area > 40 else f.geom)
        h = float(np.max(w.height(q[:, 0], q[:, 1], "top") - w.height(q[:, 0], q[:, 1]))) if len(q) else 0
        h = max(h, f.props.get("height") or 0)
        if 14 < h < 75:
            out[round(x), round(z)] = (x, z, h)
    return np.array(list(out.values())).reshape(-1, 3)


def _streets(w, reach: float) -> list[tuple]:
    """Looks down a street from its pavement: worth it where fronts stand along both sides, shops among them, and it runs on a
    good way or ends at something worth ending at."""
    H = lambda P: w.height(P[:, 0], P[:, 1], "top") - w.height(P[:, 0], P[:, 1])
    shops = np.array([f.geom.coords[0][:2] for f in w.data["near"].get("place", []) if f.geom.geom_type == "Point"]).reshape(-1, 2)
    grand = np.array([(q.x, q.y) for f in w.data["near"].get("building", []) if f.props.get("class") in ("church", "cathedral", "mosque", "temple", "castle", "monument", "tower", "townhall")
                      for q in [f.geom.centroid]]).reshape(-1, 2)
    out, s, gates = [], np.arange(8, 90, 5.0), _gates(w)
    for f in w.data["near"].get("segment", []):
        if f.props.get("subtype") != "road" or f.props.get("class") not in STREETS or f.geom.length < 40 or surface.raised(f):
            continue
        half = surface.width_of(f) / 2
        for at in np.arange(8, f.geom.length - 25, 40):
            a, b = (np.array(f.geom.interpolate(at + d).coords[0][:2]) for d in (0, 25))
            for a, b in ((a, b), (b, a)):
                d = (b - a) / max(np.hypot(*(b - a)), .1)
                r = np.array([-d[1], d[0]])
                for side in (1, -1):
                    eye = a + r * side * (half + 1.5)
                    if np.hypot(*eye) > reach or not w.grids[0].contains(*eye, 60):
                        continue
                    if (H(np.vstack([eye + q for q in ((0, 0), (1, 0), (-1, 0), (0, 1), (0, -1))])) > .5).any():
                        continue
                    ahead = a + d * s[:, None]
                    inside = w.grids[0].contains(ahead[:, 0], ahead[:, 1], 25)
                    if not inside.all():
                        continue
                    clear = H(ahead) < 2.5
                    run = s[-1] if clear.all() else s[clear.argmin()]
                    fronts = [np.mean(np.max([H(ahead + r * e * (half + k)) for k in (4, 7, 11)], 0) > 4.5) for e in (1, -1)]
                    gate = 0.0
                    if len(gates):  # a street of an old town that ends at a tower is what the town is painted for
                        off = gates[:, :2] - eye
                        far = np.hypot(*off.T)
                        free = np.array([clear[s < k - 8].all() for k in far])  # (the street goes through under it, so it ends the clear run)
                        gate = float(np.max(np.where((far > 32) & (far < 88) & free & (off @ d > .985 * far), 2.4 * np.minimum(gates[:, 2] / far / .45, 1), 0)))
                        if gate:
                            run = max(run, 45)
                    if run < 45 or min(fronts) < .45:
                        continue
                    to = grand - eye
                    end = 0.0
                    if len(to):
                        far = np.hypot(*to.T)
                        end = float(np.max(np.where((far > 25) & (far < 450) & (to @ d > .97 * far), .8, 0)))
                    lively = min(np.sum(np.hypot(*(shops - eye - d * 25).T) < 35) / 12, 1) if len(shops) else 0
                    v = 1.5 + 1.0 * sum(fronts) / 2 + .5 * min(run / 90, 1) + max(end, gate) + .8 * lively
                    out.append((v, eye, math.degrees(math.atan2(d[0], -d[1])) % 360 - side * 3, f.name))
    return out


def _paved(w, x: float, z: float, yaw: float) -> float:
    """How much of the ground before one's feet is a road or a car park, 0 to 1."""
    k = (w.data.get("classes") or [None])[0]
    if k is None:
        return 0.0
    a, d = (q.ravel() for q in np.meshgrid(np.radians(yaw + np.array([-22, -8, 8, 22])), np.arange(3, 34, 3.0)))
    X, Z, g = x + d * np.sin(a), z - d * np.cos(a), w.grids[0]
    on = g.contains(X, Z, g.cell)
    r, c = (np.clip((q * (k.shape[0] / g.n)).astype(int), 0, k.shape[0] - 1) for q in g.rc(X, Z))
    return float((np.isin(k[r, c], frame.PAVED) & on).mean())


def _falls(w, reach: float, stood: list[tuple] = ()) -> list[tuple]:
    """Looks at the waterfalls, each from dry open ground before its foot, back far enough to take all of it in; and a great one that a map has marked also from
    any of the spots already `stood` on, since nobody gets to the foot of Niagara, and all look from the rim."""
    out = []
    wet = {r: m for r, m in w.data.get("wet", {}).items() if m is not None}
    for q in w.data.get("falls") or []:
        foot, high = np.array(q["foot"], float), float(q["high"])
        if q.get("great"):
            continue  # all its pieces are looked at together, below
        if not (q.get("known") or q.get("name")) and (high < 6 or q["wide"] < 3):
            continue  # a gully's trickle, which may be dry the day one comes
        marked = q.get("known") or q.get("name")  # (one that no map has marked is no reason to turn one's back on the view)
        if not marked and sum(f.geom.distance(shapely.Point(foot[0], foot[2])) < 200 for f in (w.data.get("near") or {}).get("building", [])) > 60:
            continue  # (nor to turn it on a town: whoever comes to Ouro Preto comes for its churches, and not for a brook between the back gardens)
        grand = marked and high > 20
        if high < 4 or math.hypot(foot[0], foot[2]) > ((2.5 if grand else 1.6) * reach + 2 * high):
            continue
        way, best = math.atan2(q["way"][0], -q["way"][1]), None
        lip = np.array([foot[0], q["top"], foot[2]])
        for back in (1.6, 2.0, 1.3, 2.6, 3.4, 1.0):
            for side in (0, 18, -18, 36, -36, 54, -54):
                a, d = way + math.radians(side), back * max(high, 9)
                x, z = foot[0] + d * math.sin(a), foot[2] - d * math.cos(a)
                y, top = float(w.height(x, z)[0]), float(w.height(x, z, "top")[0])
                near = w.height(x + np.array([2.0, -2, 0, 0]), z + np.array([0, 0, 2.0, -2]))
                r = 0 if w.grids[0].contains(x, z, 5) else 1
                if top - y > .5 or np.abs(near - y).max() > 1.6 or r in wet and w.grids[r].sample(wet[r].astype(np.float32), np.array([x]), np.array([z]))[0] > .05:
                    continue
                yaw = math.degrees(math.atan2(foot[0] - x, z - foot[2])) % 360
                f = sight.fan(w, np.array([x, y + EYE, z]), yaw - 6, yaw + 6, STEP, far=6000)
                P = lip + (foot - lip) * np.array([.02, .25, .5, .75, .95])[:, None]
                seen = float(np.mean(f.sees(P, 2.0)))
                v = 1.6 * seen - .25 * abs(back - 1.8) - .006 * abs(side) - .3 * min(abs(y - foot[1]) / max(high, 9), 1) - .7 * _paved(w, x, z, yaw)
                if seen > .55 and (best is None or v > best[0]):
                    best = v, x, z, yaw, math.degrees(math.atan2(foot[1] + .5 * high - y - EYE, d)), f
        for x, z, f in stood if grand else ():
            d = math.hypot(foot[0] - x, foot[2] - z)
            before = ((x - foot[0]) * q["way"][0] + (z - foot[2]) * q["way"][1]) / max(d, 1)
            if not 1.3 * high < d < 26 * high or before < .1:  # (from behind one sees a river that ends)
                continue
            seen = float(np.mean(f.sees(lip + (foot - lip) * np.array([.02, .25, .5, .75, .95])[:, None], 2.0)))
            v = 1.5 * seen + .5 * math.exp(-((math.degrees(math.atan2(high, d)) - 14) / 9) ** 2) - .2 * (1 - before) - .3
            if seen > .55 and (best is None or v > best[0]):
                best = v, x, z, math.degrees(math.atan2(foot[0] - x, z - foot[2])) % 360, math.degrees(math.atan2(foot[1] + .5 * high - f.eye[1], d)), f
        if best:
            v, *spot = best
            if math.hypot(foot[0], foot[2]) > 100:  # who stands on Glacier Point has not come for a fall that ends behind the sheds a kilometre below
                v -= 4 * float(np.clip((abs(float(w.height(spot[0], spot[1])[0] - w.height(0.0, 0.0)[0])) - 80) / 150, 0, 1))
            out.append(((3.6 if grand else 3.1 if marked else 1.5) + v + .8 * min(math.log2(high / 4) / 4, 1.2) - .4 * math.hypot(foot[0], foot[2]) / reach, *spot, q.get("name")))
    for long in {q["great"] for q in w.data.get("falls") or [] if q.get("great")}:
        out += _great_fall(w, [q for q in w.data["falls"] if q.get("great") == long], long, reach, wet)
    return out


def _great_fall(w, parts: list[dict], long: float, reach: float, wet: dict) -> list[tuple]:
    """The look at a fall hundreds of metres broad: from the open rim over against it, where most of its brink is in sight."""
    foot, high = np.mean([q["foot"] for q in parts], 0), float(np.median([q["high"] for q in parts]))
    if math.hypot(foot[0], foot[2]) > 2.5 * reach + long:
        return []
    lips = np.array([[q["foot"][0], q["foot"][1] + t * q["high"], q["foot"][2]] for q in parts for t in (.3, .95)])
    way, best = np.sum([q["way"] for q in parts], 0), None
    way = math.atan2(way[0], -way[1])
    built = shapely.STRtree([f.geom for k in ("near", "mid") for f in w.data[k].get("building", [])])
    for back in (.35, .5, .7, .9, 1.2):
        for side in range(-80, 81, 8):
            a, d = way + math.radians(side), back * long + high
            x, z = foot[0] + d * math.sin(a), foot[2] - d * math.cos(a)
            r = 0 if w.grids[0].contains(x, z, 5) else 1
            if not w.grids[r].contains(x, z, 5) or len(built.query(shapely.Point(x, z), predicate="dwithin", distance=4)):
                continue
            y, top = float(w.height(x, z)[0]), float(w.height(x, z, "top")[0])
            near = w.height(x + np.array([2.0, -2, 0, 0]), z + np.array([0, 0, 2.0, -2]))
            if top - y > .5 or np.abs(near - y).max() > 1.6 or r in wet and w.grids[r].sample(wet[r].astype(np.float32), np.array([x]), np.array([z]))[0] > .05:
                continue
            at = np.degrees(np.arctan2(lips[:, 0] - x, z - lips[:, 2]))
            yaw = math.degrees(math.atan2(foot[0] - x, z - foot[2])) % 360
            off = (at - yaw + 180) % 360 - 180
            f = sight.fan(w, np.array([x, y + EYE, z]), yaw - 45, yaw + 45, STEP * 2, far=6000)
            seen = float(np.mean(f.sees(lips, 3.0) & (np.abs(off) < 38)))
            v = 1.6 * seen - .3 * abs(back - .6) - .002 * abs(side) - .5 * min(abs(y - foot[1] - high) / high, 1)  # level with the brink the whole curve lies open
            if seen > .4 and (best is None or v > best[0]):
                up = math.degrees(math.atan2(foot[1] + .6 * high - y - EYE, d))
                if "classes" in w.data:  # at the railing, and not across the lawn from it
                    p = frame.Look(w, f.eye, yaw).seen(yaw, max(up - 3, -22))
                    v -= 2 * max(p.floor - .08, 0) + 3 * p.near
                if best is None or v > best[0]:
                    best = v, x, z, yaw, up, f
    if best is None:
        return []
    v, *spot = best
    if "classes" in w.data:  # a few degrees to that side where less of the near bank stands in the corner, as long as the brink stays in sight
        x, z, yaw, up, f = spot
        at, look = np.degrees(np.arctan2(lips[:, 0] - x, z - lips[:, 2])), frame.Look(w, f.eye, yaw)

        def worth(turn):
            p = look.seen(yaw + turn, max(up - 3, -22))
            hither = np.hypot(p.P[:, 0] - x, p.P[:, 2] - z) < .7 * math.hypot(foot[0] - x, foot[2] - z)
            for r in (1, 0):  # (the river itself is no bank)
                if r in wet:
                    on = w.grids[r].contains(p.P[:, 0], p.P[:, 2], w.grids[r].cell)
                    hither[on] &= w.grids[r].sample(wet[r].astype(np.float32), p.P[on, 0], p.P[on, 2]) < .5
            return 1.6 * float(np.mean(f.sees(lips, 3.0) & (np.abs((at - yaw - turn + 180) % 360 - 180) < 38))) - 2 * max(p.floor - .04, 0) - 3 * p.near - 2 * float(p.share[hither].sum()) - .004 * abs(turn)
        yaw += max((0, -3, 3, -6, 6, -9, 9), key=worth)
        spot = [x, z, yaw % 360, up, f]
    return [(4.2 + min(long / 200, 1.2) + v - .4 * math.hypot(foot[0], foot[2]) / reach, *spot, parts[0].get("name"))]


def _springs(w, reach: float) -> list[tuple]:
    """Looks at what comes out of the ground hot: at the geyser that goes up as the world opens, from as far off as people are kept, and at a great pool's rings,
    from a hill beside it if there is one and else from its edge."""
    out, s = [], w.data.get("springs")
    if not s:
        return out
    wet = {r: m for r, m in w.data.get("wet", {}).items() if m is not None}
    built = shapely.STRtree([f.geom for f in w.data["near"].get("building", [])])
    ways = shapely.STRtree([f.geom for f in w.data["near"].get("segment", [])])
    sun = geo.sun(w.frame.lat, w.frame.lon, w.when)

    def stand(x, z):
        """The ground's height where somebody can stand in the open, or None."""
        r = next((r for r in (0, 1) if w.grids[r].contains(x, z, 5)), None)
        if r is None or len(built.query(shapely.Point(x, z), predicate="dwithin", distance=4)):
            return None
        y, top = float(w.height(x, z)[0]), float(w.height(x, z, "top")[0])
        near = w.height(x + np.array([2.0, -2, 0, 0]), z + np.array([0, 0, 2.0, -2]))
        if top - y > .5 or np.abs(near - y).max() > 1.8 or r in wet and w.grids[r].sample(wet[r].astype(np.float32), np.array([x]), np.array([z]))[0] > .05:
            return None
        return y

    if (v := geysers.main(w)) and math.hypot(v["x"], v["z"]) < 2 * reach + 60:
        g, high, best = float(w.height(v["x"], v["z"])[0]), v["high"], None
        feet = np.array([[v["x"] + .3 * high * a, v["z"] + .3 * high * b] for a, b in ((1, 0), (-1, 0), (0, 1), (0, -1))])
        P = np.vstack([[[v["x"], g + t * high, v["z"]] for t in (.02, .2, .45, .7, 1)], np.column_stack([feet[:, 0], w.height(*feet.T) + .3, feet[:, 1]])])  # and the crust it stands on
        far = float(np.clip(2.1 * high, 16, 100))
        for back in (1, .8, 1.25):
            for a in range(0, 360, 12):
                x, z = v["x"] - back * far * math.sin(math.radians(a)), v["z"] + back * far * math.cos(math.radians(a))
                if (y := stand(x, z)) is None:
                    continue
                f = sight.fan(w, np.array([x, y + EYE, z]), a - 12, a + 12, STEP, far=3000)
                seen = float(np.mean(f.sees(P, 1.0)))
                q = 1.6 * seen - .3 * abs(back - 1) - .3 * min(abs(y - g) / max(high, 9), 1) + .3 * (len(ways.query(shapely.Point(x, z), predicate="dwithin", distance=8)) > 0)
                if sun[0] > 3:  # with the sun at one's back or side the column is white against the sky
                    q -= .7 * max(0., 1 - _between(a, sun[1]) / 80)
                if seen > .55 and (best is None or q > best[0]):
                    best = q, x, z, float(a), math.degrees(math.atan2(g + .52 * high - y - EYE, back * far)), f
        if best:
            q, *spot = best
            out.append((3.4 + q + .9 * min(math.log2(max(high, 4) / 4) / 3, 1.2) - .3 * math.hypot(v["x"], v["z"]) / reach, *spot, v["name"] or "The geyser"))
    for q in sorted(s["pools"], key=lambda q: -q["poly"].area)[:3]:
        c, r, best = q["poly"].centroid, math.sqrt(q["poly"].area / math.pi), None
        if r < 5 or math.hypot(c.x, c.y) > 1.6 * reach + 2 * r:
            continue
        edge = np.asarray(q["poly"].exterior.segmentize(r / 2).coords)[:, :2]
        g = q["level"] if q.get("level") is not None else float(w.height(c.x, c.y)[0])
        P = np.column_stack([edge[:, 0] * .9 + c.x * .1, np.full(len(edge), g + .3), edge[:, 1] * .9 + c.y * .1])
        for far in (r + 7, 1.5 * r + 8, 3 * r, 4.5 * r, 6 * r):
            for a in range(0, 360, 15):
                x, z = c.x - far * math.sin(math.radians(a)), c.y + far * math.cos(math.radians(a))
                if (y := stand(x, z)) is None:
                    continue
                down = math.degrees(math.atan2(y + EYE - g, far))
                if far > 2 * r and down < 6 or q["poly"].distance(shapely.Point(x, z)) < 3:
                    continue
                f = sight.fan(w, np.array([x, y + EYE, z]), a - 50, a + 50, STEP * 2, far=3000)
                seen = float(np.mean(f.sees(P, 1.0)))
                # how much of the picture the pool fills, as it lies foreshortened
                fills = min(r / far, 1) * math.sin(math.radians(max(down, .5)))
                v = 1.3 * seen + 1.5 * min(math.sqrt(fills) / .32, 1) - (.5 * max(0., 1 - _between(a, sun[1]) / 60) if sun[0] > 3 else 0)
                if seen > .6 and (best is None or v > best[0]):
                    best = v, x, z, float(a), -down + 5, f
        if best:
            v, *spot = best
            out.append((1.6 + v + .6 * min(math.log2(r / 5) / 3, 1.2) - .4 * math.hypot(c.x, c.y) / reach, *spot, q["name"] or "The hot spring", True))
    return out


def _bridges(w, stood: list[tuple], reach: float, framed: dict | None = None) -> list[tuple]:
    """Looks along or across a great bridge, or one with a name, from beside it: most of it in the frame and nothing before it."""
    out = []
    for b in w.data.get("bridges") or []:
        if not b.name and b.kind == "boardwalk":  # nobody comes for the planks along a quay (Copenhagen's first view was called "The bridge" and had none in it)
            continue
        high = float(np.median(b.y) - np.min(b.low))  # Ronda's bridge is 59 m long and stands 98 over the river
        if max(b.length, 1.5 * high) < (30 if (getattr(b, "more", None) or {}).get("build") else 60) or b.more.get("seen") or not (b.name and b.road or b.kind != "beam") or max(b.length, 1.5 * high) < 140 and not b.name:
            continue
        s = np.linspace(0, b.length, 40)
        P = np.column_stack([b.at(s)[:, 0], b.deck(s) + 2, b.at(s)[:, 1]])
        off = np.stack([b.at(s, v) for v in (-b.half.max(), 0, b.half.max())])
        best = None
        for x, z, f in [*stood, *(_quays(w, b) if b.kind != "beam" and b.name else [])]:
            d = np.hypot(P[:, 0] - x, P[:, 2] - z)
            if np.hypot(off[..., 0] - x, off[..., 1] - z).min() < 14 or d.min() > 4 * reach:
                continue
            seen = f.sees(P, 2.0)
            if seen.mean() < .35:
                continue
            az = np.degrees(np.arctan2(P[:, 0] - x, z - P[:, 2]))[seen]
            az = np.unwrap(az, period=360)
            wide = float(np.ptp(az))
            tall = np.degrees(np.arctan2(P[:, 1] - f.eye[1], d))[seen]
            fills = max(wide, 1.3 * float(np.degrees(np.arctan2(P[:, 1] - f.eye[1], d).max() - np.arctan2(b.low.min() - f.eye[1], d.min()))) if high > b.length else 0)
            v = 1.3 * float(seen.mean()) + 1.1 * math.exp(-((fills - 46) / 24) ** 2) - .5 * float(np.clip(np.median(tall) / 25, 0, 1)) - .35 * math.hypot(x, z) / reach
            if high > b.length:  # a tall one is looked at from below its deck and square on, down to its foot
                m = b.at(np.array([.35, .5, .65]) * b.length)
                under = np.array([[q[0], b.low.min() + k * high, q[1]] for q in m for k in (.25, .5, .8)])
                n = b.at(np.array([.5 * b.length]), 1.0)[0] - m[1]
                v += 1.4 * (float(f.sees(under, 2.0).mean()) - 1) + .7 * abs(float(n @ (m[1] - (x, z)))) / max(float(np.hypot(*(m[1] - (x, z)))), 1)
            if best is None or v > best[0]:
                best = v, x, z, float((az.min() + az.max()) / 2) % 360, float(np.median(tall)) - (12 if high > b.length else 0), f
                size = wide, float(np.median(tall))
        if best:
            v, *spot = best
            if framed is not None and high < .5 * b.length and b.kind not in ("suspension", "stayed", "towers", "cantilever", "through", "arch", "canopy") and not b.more.get("tower") and not b.more.get("iron"):  # a long low one fills three quarters of the breadth, and lies a little under the middle with its reflection: not a thread under a sheet of sky
                lens = 2 * math.degrees(math.atan(math.tan(math.radians(min(size[0] / .75, 90) / 2)) / frame.ASPECT))
                lens = float(np.clip(lens, 24, 48))
                framed[spot[0], spot[1]] = round(lens, 1), round(size[1] + .1 * lens, 1)
            plain = 1.0 if b.kind == "beam" and (b.length < 300 or "water" not in b.more) or b.kind == "covered" and b.length < 140 else 0  # a deck over a crossing, a slip road, a motorway on stilts: nobody comes for those
            near = float(np.hypot(*b.at(s).T).min())
            asked = 2.0 if b.name and near < 12 and b.kind != "beam" else 0  # that very bridge was asked for
            if b.name and b.kind != "beam" and bridges.SIGHTS.search(b.name.lower()):  # and by one that the world comes to see, that is what one sees
                asked = max(asked, 3.2 * float(np.clip(1 - (near - 12) / 230, 0, 1)))
            by = .8 * float(np.clip((near - 60) / 400, 0, 1)) * (1 if b.kind == "beam" else .5)  # nor for the next bridge along: before St Basil's one looks at St Basil's
            out.append((1.9 + v - plain - by + asked + .7 * min(math.log10(max(b.length, 1.5 * high) / 60), 1.4) + (.4 if b.kind != "beam" else 0), *spot, b.name))
    return out


THINGS = {"fountain", "artwork", "statue", "memorial", "monument"}
SIGHTS = {"church", "cathedral", "basilica", "mosque", "temple", "castle", "palace", "monument", "tower", "fort", "townhall"}


def _aim(w, x: float, y: float, z: float, yaw: float, pitch: float, f) -> tuple[float, float]:
    """A wide view turned and lowered so far that a castle or a great tower that stands in it is whole, a third of the way in: from the crag over Neuschwanstein
    the lakes and the mountains drew the look away until the castle was cut off at the picture's edge."""
    best = None
    for q in (w.data.get("springs") or {}).get("pools", []):  # one who climbs over a great hot pool looks down into it
        c, r = q["poly"].centroid, math.sqrt(q["poly"].area / math.pi)
        d, off = math.hypot(c.x - x, c.y - z), (math.degrees(math.atan2(c.x - x, z - c.y)) - yaw + 180) % 360 - 180
        if r > 12 and 1.5 * r < d < 8 * r and abs(off) < 40 and q.get("level") is not None:
            return (yaw + off * .8) % 360, max(min(pitch, math.degrees(math.atan2(q["level"] - y, d)) + 5), -20.0)
    for b in w.data["near"].get("building", []):
        c = b.geom.centroid
        h, d = float(b.props.get("height") or 0), math.hypot(c.x - x, c.y - z)
        if not b.name or h < (18 if b.props.get("class") in SIGHTS else 40) or not 90 < d < 1200 or h / d < .05:
            continue
        foot, off = float(w.height(c.x, c.y)[0]), (math.degrees(math.atan2(c.x - x, z - c.y)) - yaw + 180) % 360 - 180
        if abs(off) < 50 and (best is None or h / d > best[0]) and f is not None and f.sees(np.array([[c.x, foot + h * k, c.y] for k in (.6, .95)]), 3.0).all():
            best = h / d, off, math.degrees(math.atan2(foot - y, d))
    if best is None:
        return yaw, pitch
    _, off, low = best
    return (yaw + off - math.copysign(min(abs(off), 14), off)) % 360, max(min(pitch, low + 25 - 9), -16.0)


def _far_from(w, c: np.ndarray, half: float, h: float) -> list[tuple]:
    """Spots far enough off to take in the tallest there are: from anywhere near the foot of the Burj Khalifa one sees a wall."""
    a, d = np.meshgrid(np.radians(np.arange(0, 360, 12)), half + h * np.array([.75, .95, 1.2, 1.5]))
    q = np.column_stack([(c[0] + d * np.sin(a)).ravel(), (c[1] - d * np.cos(a)).ravel()])
    q = q[w.grids[1].contains(*q.T, 100)]
    q = q[_open(w, *q.T)] if len(q) else q
    wet = w.data.get("wet", {}).get(1)
    q = q[w.grids[1].sample(wet.astype(np.float32), *q.T) < .01] if wet is not None and len(q) else q
    return [(float(x), float(z), sight.fan(w, np.array([x, float(w.height(x, z)[0]) + EYE, z]), 0, 360 - STEP, STEP, far=4000)) for x, z in q]


def _about(w, g, h: float) -> list[tuple]:
    """Spots all round the great church that was asked for, a few steps apart: the streets walked for the town's own views gave Leiden's Pieterskerk five, and none before its doors."""
    rings = [g.convex_hull.buffer(max(h * k, 14)).exterior for k in ((.3, .5, .75, 1, 1.4) if h > 70 else (.5, .75, 1, 1.4))]  # (under spires of a hundred metres one stands across the street: St. Patrick's)
    q = np.array([r.interpolate(t, normalized=True).coords[0][:2] for r in rings for t in np.arange(0, 1, 1 / min(max(r.length / 11, 20), 36))])
    q = q[w.grids[0].contains(*q.T, 8)]
    ok = _open(w, *q.T, by=2.0) if len(q) else np.zeros(0, bool)
    for a in np.arange(0, 6.2, 1.05):  # (a car that stood there on the day of the flight is no wall: a few steps on)
        if not ok.all():
            to = q + 4.5 * np.array([math.sin(a), math.cos(a)])
            on = ~ok & w.grids[0].contains(*to.T, 8) & _open(w, *to.T, by=2.0)
            q, ok = np.where(on[:, None], to, q), ok | on
    q = q[ok]
    wet = (w.data.get("wet") or {}).get(0)
    q = q[w.grids[0].sample(wet.astype(np.float32), *q.T) < .01] if wet is not None and len(q) else q
    return [(float(x), float(z), sight.fan(w, np.array([x, float(w.height(x, z)[0]) + EYE, z]), 0, 360 - STEP, STEP, far=1500)) for x, z in q]


def _wet(w, x: float, z: float, to: np.ndarray, far: float) -> float:
    """How much of the way ahead is water, 0 to 1."""
    d, wet = np.linspace(8, max(far, 9), 24), w.data.get("wet") or {}
    X, Z, out = x + to[0] * d, z + to[1] * d, np.zeros(24)
    for r in (1, 0):
        if wet.get(r) is not None and (on := w.grids[r].contains(X, Z, w.grids[r].cell)).any():
            out[on] = w.grids[r].sample(wet[r].astype(np.float32), X[on], Z[on])
    return float(out.mean())


def skyline(w, v: dict) -> float:
    """The highest tower, in degrees, of a city of towers that stands across the water before one; 0 where there is none."""
    T = np.array([(f.geom.centroid.x, f.geom.centroid.y, h) for k in ("near", "mid") for f in w.data.get(k, {}).get("building", [])
                  if (h := f.props.get("height") or 3.4 * (f.props.get("num_floors") or 0)) > 90]).reshape(-1, 3)  # (across from the Bund the map counts the floors of two towers in five, and gives no height)
    d, a = np.hypot(T[:, 0] - v["x"], T[:, 1] - v["z"]), math.radians(v["yaw"])
    m = (_between(np.degrees(np.arctan2(T[:, 0] - v["x"], v["z"] - T[:, 1])), v["yaw"]) < 33) & (d > 400)
    if m.sum() < 25 or _wet(w, v["x"], v["z"], np.array([math.sin(a), -math.cos(a)]), 400) < .8:
        return 0.0
    return float(np.degrees(np.arctan2(T[m, 2], d[m])).max())


def _round_a_rock(az: np.ndarray, rays: np.ndarray) -> tuple[float, float] | None:
    """Of a river seen from above, by how much of it lies on each ray: the middle and the breadth of what it goes round, in degrees; None where it runs by."""
    on = rays > max(1., .02 * rays.max())
    n = len(az)
    if on.all() or on.sum() * STEP < 50:
        return None
    # the longest run of rays with river on them, gaps of a few degrees let be
    gap, best, start, last = int(10 / STEP), (0, 0), None, None
    first = int(np.argmin(np.convolve(np.concatenate([on, on[:n // 12]]), np.ones(n // 12), "valid")))  # (starting where there is none)
    for q in range(n + 1):
        k = (first + q) % n
        if q < n and on[k]:
            start = q if start is None else start
            last = q
        elif start is not None and (q == n or q - last > gap):
            best = max(best, (last - start + 1, start))
            start = None
    wide = best[0] * STEP
    if not 50 < wide < 260:
        return None
    run = rays[(first + best[1] + np.arange(best[0])) % n]
    left, middle, right = np.array_split(run, 3)
    if middle.mean() > .6 * min(left.max(), right.max()):  # it comes near once and goes by, as every river does
        return None
    return float(az[(first + best[1] + best[0] // 2) % n]), wide


def _gorges(w, stood: list[tuple], reach: float, houses: np.ndarray = np.zeros((0, 4)), framed: dict | None = None) -> list[tuple]:
    """Down into a gorge from its brink: a river far under one's feet with walls beyond it. Every other look is laid along the horizon, and from the rim of the
    Horseshoe Bend that shows a plain, for the river lies 300 m down in front of one's toes. A river that goes round a rock before one, from the left hand to the right,
    is what people come for, and wants a wide lens that holds both its arms (`framed`: lens and pitch)."""
    best, masks = None, w.data.get("wet") or {}
    rivers = [q for q in w.data["near"].get("water", []) if q.name and q.geom.geom_type != "Point"]
    for x, z, f in stood:
        under = f.d * np.tan(np.radians(f.elev))  # metres over the eye, or below it
        deep = (f.elev > f.best) & (f.elev < -9) & (under < -60) & (f.d < 2500)
        if deep.sum() < 40:
            continue
        i, j = np.nonzero(deep)
        a, wet = np.radians(f.az[i]), np.zeros(len(i), bool)
        X, Z = x + np.sin(a) * f.d[j], z - np.cos(a) * f.d[j]
        for r in (2, 1, 0):
            if masks.get(r) is not None and (on := w.grids[r].contains(X, Z, w.grids[r].cell)).any():
                wet[on] = w.grids[r].sample(masks[r].astype(np.float32), X[on], Z[on]) > .5
        if wet.any() and exposed.coast(w, x, z)[0] > .5 and (salt := (w.data.get("water_sea") or [None] * 3)[1]) is not None:  # the ocean under Moher's cliffs is no river, though a headland stands beyond it
            on = w.grids[1].contains(X, Z, w.grids[1].cell)
            wet[on] &= w.grids[1].sample(salt.astype(np.float32), X[on], Z[on]) < .5
        i, j = i[wet], j[wet]
        if len(i) < 25:
            continue
        rise = np.where((f.elev > f.best) & (f.d < 6000), under, -1e9)
        walled = np.array([rise[a, b:].max() - under[a, b] for a, b in zip(i, j)]) > 40  # the sea under a cliff has nothing beyond it
        size = np.maximum(f.elev[i, j] - np.maximum(f.best[i, j], -60), 0) * walled  # degrees up that each piece takes, one ray wide
        rays = np.bincount(i, size, len(f.az)) * STEP
        n = int(round(WIDE / STEP)) | 1
        held = np.convolve(np.concatenate([rays[-(n // 2):], rays, rays[:n // 2]]), np.ones(n), "valid")  # square degrees of river in a picture
        k = int(held.argmax())
        mine = _between(f.az[i], f.az[k]) < WIDE / 2
        arms = _round_a_rock(f.az, rays)
        v = 2.6 + 2.6 * float(np.clip(held[k] / 160, 0, 1)) - .45 * math.hypot(x, z) / reach
        if (near := (np.hypot(houses[:, 0] - x, houses[:, 2] - z) < 250).sum()) > 40:  # who stands in Oia came for the white houses over the water, and not for the water with his back to them
            v -= 1.6 * min(near / 120, 1) * (1 - float(_village(f, houses)[k]))
        if arms is not None:
            v += 2.8 * float(np.clip((arms[1] - 45) / 25, 0, 1))
        if held[k] > 40 and (best is None or v > best[0]):
            low = float(np.average(f.elev[i, j][mine], weights=size[mine]))
            t = shapely.Point(np.average(X[wet][mine], weights=size[mine]), np.average(Z[wet][mine], weights=size[mine]))
            name = min(((q.geom.distance(t), q.name) for q in rivers), default=(1e9, ""))
            turn = float(np.average((f.az[i][mine] - f.az[k] + 180) % 360 - 180, weights=size[mine]))
            rim = float(np.percentile(f.skyline[_between(f.az, f.az[k]) < WIDE / 3], 80))  # the far side belongs in it to its top (at Ronda with the bridge)
            best = v, x, z, (float(f.az[k]) + turn) % 360, max(low + 6, -18.0, min(rim, 14) - 18), None, f"{name[1]} far below" if name[0] < 400 else "The river far below", True
            wide = None
            if arms is not None:
                here = _between(f.az[i], arms[0]) < arms[1] / 2 + 2
                order = np.argsort(f.elev[i, j][here])
                feet = float(f.elev[i, j][here][order][np.searchsorted(np.cumsum(size[here][order]), .12 * size[here].sum())])
                top = float(np.percentile(f.skyline[_between(f.az, arms[0]) < 50], 80)) + 5
                lens = float(np.clip(top - feet, 44, 68))
                best = (*best[:3], arms[0], top - lens / 2, *best[5:])
                wide = x, z, round(lens, 1), round(top - lens / 2, 1)
    if best and wide and framed is not None:
        framed[wide[0], wide[1]] = wide[2:]
    return [best] if best else []


LANDS = {"island", "archipelago", "peninsula", "land"}  # too large to be what one looks at


def _ledge(w, reach: float) -> list[tuple]:
    """The rock over a drop that somebody typed in, from beside it."""
    here = shapely.Point(0, 0)
    near = [(q.geom.distance(here), q) for kind in ("land", "place", "infrastructure") for q in w.data["near"].get(kind, []) if q.name and q.props.get("class") not in LANDS]
    known = [(d - 500 * (q.props.get("class") == "cliff"), q.name) for d, q in near if d < (600 if q.props.get("class") == "cliff" else 160)]  # (a wall with a name of its own before whatever stands on it)
    found = pulpit.views(w, reach, lambda x, z: _open(w, x, z, by=1.5))
    # a lookout is known for what one sees from it, and not for a wall some way behind it: Zion's Canyon Overlook looked into a side canyon from 380 m off
    if any(d < 15 and q.props.get("class") == "viewpoint" for d, q in near) and not any(d < 40 and q.props.get("class") in ("cliff", "rock", "stone") for d, q in near):
        found = [r for r in found if math.hypot(r[1], r[2]) < 120]
    return [(*r[:6], min(known, default=(0, "The edge"))[1], *r[7:]) for r in found]


def _own_tower(houses: list, tall: np.ndarray) -> list[tuple[int, int]]:
    """The great houses with a name that have their tower beside them as an outline of its own: which house, and which outline is the tower."""
    tree, out = shapely.STRtree([f.geom for f in houses]), []
    for i, f in enumerate(houses):
        if not f.name or f.geom.area < 400 or f.props.get("subtype") not in ("religious", "civic") and f.props.get("class") not in SIGHTS:
            continue
        beside = [k for k in tree.query(f.geom, "dwithin", 1.0) if houses[k].geom.area < .25 * f.geom.area and tall[k] > max(1.3 * tall[i], 25, 1.5 * math.sqrt(houses[k].geom.area))]
        if beside:
            out.append((i, int(max(beside, key=lambda k: tall[k]))))
    return out


def _above(w, g) -> float:
    """How high most of a building stands over its lowest ground, courts left out: a palace climbs its hill."""
    x0, z0, x1, z1 = g.bounds
    X, Z = np.meshgrid(np.linspace(x0, x1, 24), np.linspace(z0, z1, 24))
    q = np.column_stack([X.ravel(), Z.ravel()])[shapely.contains_xy(g, X.ravel(), Z.ravel())]
    return float(np.percentile(w.height(*q.T, "top"), 85) - np.percentile(w.height(*q.T), 15)) if len(q) else 0.0


def _front(w, f, c: np.ndarray, h: float, long: float) -> np.ndarray:
    """Which way a church or a mosque turns its face, from its middle, 0 to 1 long: to where its towers stand, or else to the west, as most of them were laid out."""
    if f.props.get("class") == "mosque":  # its people face Mecca, so its court and its great door lie the other way (the Blue Mosque had been seen from the car park below its back)
        a = math.radians(mosques.qibla(w.frame.lat, w.frame.lon))
        return np.array([-math.sin(a), math.cos(a)])
    if f.props.get("class") not in ("church", "cathedral", "basilica", "abbey", "minster", "monastery"):
        return np.zeros(2)
    tall = [(p.geom.centroid, p.geom.area) for p in w.data["near"].get("building_part", []) if (p.props.get("height") or 0) > .8 * h and f.geom.contains(p.geom.representative_point())]
    if tall:
        way = np.average([[q.x - c[0], q.y - c[1]] for q, _ in tall], axis=0, weights=[a for _, a in tall])
        if (r := float(np.hypot(*way))) > .2 * long:
            return way / r
    way = landmarks.faces(w, max(getattr(f.geom, "geoms", [f.geom]), key=lambda g: g.area))
    if way is None and w.place.get("cc") in landmarks.OLD_WORLD:
        return np.array([-.5, 0.0]) if w.place.get("cc") not in ("IT", "VA") else np.zeros(2)  # (Rome's face every way, St Peter's the east)
    # elsewhere it turns to its square or its street, with one end or the other (Savannah's were met at the bare side)
    return np.zeros(2) if way is None else np.array(way)


def _barred(f, yaw: float, near: float) -> float:
    """How far a house or a wall right before the eye stands across the middle of a look, 0 to 1: a cottage under Chartres hid all of the cathedral but its spires."""
    m = np.abs((f.az - yaw + 180) % 360 - 180) < 15
    up = f.elev[np.ix_(m, (f.d > 3) & (f.d < near))]
    return float(np.clip((np.median(up.max(1)) - 3) / 10, 0, 1)) if up.size else 0.0


FLATS = re.compile(r"\b(apart\w*|condo\w*|appart\w*|residen\w*|flats|towers? [a-z]|tower \d|parking|garage)\b", re.I)


def _built(w, near: list) -> dict[int, tuple[float, list]]:
    """How high the churches near by stand over their foot as they were built here, and where their tips are."""
    if (made := w.data.get("buildings")) is None or not isinstance(made, dict) or not len(made.get("position", ())):
        return {}
    P, out = np.asarray(made["position"]).reshape(-1, 3), {}
    kits = [k["scheme"] for k in w.data.get("sheer") or [] if hasattr(k.get("scheme"), "raised")]
    for i, f in enumerate(near):
        if f.props.get("subtype") != "religious" and f.props.get("class") not in ("church", "cathedral") or f.geom.area < 600 or f.geom.distance(shapely.Point(0, 0)) > 250:
            continue
        x0, z0, x1, z1 = f.geom.bounds
        q = P[(P[:, 0] > x0) & (P[:, 0] < x1) & (P[:, 2] > z0) & (P[:, 2] < z1)]
        q = q[shapely.contains_xy(f.geom.buffer(1), q[:, 0], q[:, 2])]
        if kit := next((k for k in kits if f.geom.buffer(3).contains(shapely.Point(k.w(.5 * k.long, 0)))), None):  # (a great cathedral stands apart from the houses, which hold only the low slab under it)
            tips = [(*kit.w(t.u, t.v), t.tip if t.tip > t.top else t.top + 9) for t in kit.raised]  # (a flat tower ends in pinnacles of nine metres: Nantes had lost their tips)
            tips += [(*kit.w(kit.lantern[0], 0), kit.lantern[3])] if kit.lantern else []
            tips += [(*kit.w(kit.fleche[0], 0), kit.fleche[1])] if kit.fleche else []
            most = max([t[2] for t in tips], default=kit.ridge)
            out[i] = kit.y + most - float(w.height(*f.geom.centroid.coords[0][:2])[0]), [t[:2] for t in tips if t[2] > .92 * most] or [kit.w(0, 0)]
            continue
        if not len(q):
            continue
        high = float(q[:, 1].max() - w.height(*f.geom.centroid.coords[0][:2])[0])
        tip = np.unique(np.round(q[q[:, 1] > q[:, 1].max() - .08 * high][:, [0, 2]] / 6) * 6, axis=0)
        out[i] = high, [(float(x), float(z)) for x, z in tip]
    return out


def _sights(w, stood: list[tuple], reach: float, tops: dict | None = None) -> list[tuple]:
    """Looks at what a place is known by: something with a name that stands far above the houses about it, or a church or a castle, from as far off as one
    steps back to take it in. Whoever gave its very spot has asked for it, so it goes before all else there."""
    from shapely import Point
    own = shapely.union_all([f.geom for f in castles.asked(w)]).convex_hull.buffer(5)  # (a chapel inside the walls is no reason to stand in the yard: see _castle)
    great = lambda f: f.props.get("subtype") == "religious" and f.geom.area > 1500 and f.geom.distance(Point(0, 0)) < 60  # (but Buda's coronation church stands inside its castle's walls, and is what one came for)
    near = [f for f in w.data["near"].get("building", []) if (f.geom.area > 25 or landmarks.told(f.name) == "lighthouse") and (not own.contains(f.geom.centroid) or great(f))]
    if not near:
        return []
    mid = np.array([f.geom.centroid.coords[0] for f in near])[:, :2]
    tall = np.array([max(float(f.props.get("height") or 0), float(w.height(*c, "top")[0] - w.height(*c)[0])) for f, c in zip(near, mid)])
    tips = {}
    if parts := [f for f in w.data["near"].get("building_part", []) if (f.props.get("height") or 0) > 15]:  # Notre-Dame is ten metres high on the map, and its towers sixty-nine
        tree, up = shapely.STRtree([f.geom.representative_point() for f in parts]), np.array([float(f.props["height"]) for f in parts])
        a, b = tree.query([f.geom for f in near], "contains")
        np.maximum.at(tall, a, up[b])
        for i, k in zip(a, b):
            if up[k] > .92 * tall[i]:  # (Bruges' belfry stands at the front of its hall; Cologne has two, and the nearer one rises higher in the picture)
                tips.setdefault(int(i), []).append(parts[k].geom.centroid.coords[0][:2])
    domes = [(f.geom.centroid, math.sqrt(f.geom.area / math.pi), float(f.props["height"]), min(float(f.props.get("roof_height") or 0) or 99, .5 * math.sqrt(f.geom.area))) for f in w.data["near"].get("building_part", []) if f.props.get("roof_shape") == "dome" and f.geom.area > 300 and (f.props.get("height") or 0) > 40]
    if (scan := (w.data.get("scans") or [None])[0]) is not None:  # the laser knows how high the whole of it goes: over the middle of the Château Frontenac there is a court
        lab = surface.rasterize([(f.geom, i + 1) for i, f in enumerate(near)], w.grids[0], np.int32)
        up = np.where(lab > 0, scan.surface - scan.ground, 0)
        for i in np.flatnonzero([f.geom.area > 400 for f in near]):
            m = lab == i + 1
            if m.sum() > 100:
                tall[i] = max(tall[i], float(np.sort(up[m])[-12 if m.sum() > 400 else -4]))  # (to the tip of its roof: a tower is a twentieth of a hotel; a mast or a bird is less)
                if i not in tips:  # nor does its tower stand in the middle of the court
                    r, k = np.nonzero(m & (up > .92 * tall[i]))
                    if len(r):
                        X, Z = w.grids[0].centres()
                        tips[i] = [(float(np.median(X[r, k])), float(np.median(Z[r, k])))]
    for i, (high, at) in _built(w, near).items():  # (nor does the map know how high this program makes a cathedral's towers: Orléans and Brussels lost their crowns to the picture's upper edge)
        if high > tall[i]:
            tall[i], tips[i] = high, at
    for i, f in enumerate(near):  # (nor the steep roof over a town hall's walls)
        if f.props.get("by_name") and f.props.get("class") == "townhall":
            tall[i] = max(tall[i], 1.5 * float(f.props.get("height") or 0))
    for i, k in _own_tower(near, tall):  # (the Westerkerk is thirty-five metres high, and the tower at its front, a house of its own on the map, seventy-eight)
        tall[i], tips[i] = tall[k], [mid[k]]
    # the halls of a town with a great tower, their own or beside them
    belfries = {i for i, f in enumerate(near) if f.name and f.props.get("subtype") == "civic" and f.geom.area > 400 and tall[i] > 45 and _above(w, f.geom) < .6 * tall[i]}
    mills = np.array([f.geom.area < 260 and landmarks.told(f.name) == "windmill" for f in near])
    tall = np.where(mills, np.maximum(tall, 18), tall)
    lights = np.array([f.geom.area < 900 and landmarks.told(f.name) == "lighthouse" for f in near])  # low towers on great rocks, and what every photo of their coast is of
    all_ = eastern.outlines(w.data["near"], near)
    halls = eastern.halls(w.place.get("cc") or "", all_) | eastern.keeps(w, all_)  # (the map has no height for the Hall of Supreme Harmony)
    for i, q in halls.items():
        tall[i] = max(tall[i], q["height"] + q.get("stand", 0))
    court = next((q["chief"] for q in halls.values() if q.get("chief") is not None and q["chief"].contains(Point(0, 0))), None)
    falls = any(q.get("great") for q in w.data.get("falls") or [])  # (nobody goes to Niagara for the visitor centre)
    out, south = [], w.place.get("cc") in ("CN", "TW", "HK", "MO", "KR", "KP", "VN", "BT")
    holy, signs = south and dzong.here(w), _signed(w, reach)
    listed = [p for p in w.data["near"].get("place", []) if p.props.get("basic_category") in castles.KINDS]
    famed = [p.geom for p in listed if (p.props.get("confidence") or 0) > .8]
    minster = max((f.geom for f in near if f.props.get("subtype") == "religious" and f.geom.area > 1500 and f.geom.distance(Point(0, 0)) < (100 if f.geom.area > 4000 else 60)), key=lambda g: g.area, default=None)
    for i, (f, c, h, mill, light) in enumerate(zip(near, mid, tall, mills, lights)):
        asked = f.geom.distance(Point(0, 0)) < (40 if minster is f.geom else 2 if minster and minster.area > f.geom.area else 12)  # (and beside its walls one has asked for the church itself: Leiden; on a cathedral's square one stands beside the bishop's house, and came for the cathedral: Barcelona)
        carved = bool(f.props.get("by_name")) and w.place.get("cc") == "BE" and f.geom.distance(Point(0, 0)) < 60  # (what the world comes to Leuven for is the town hall, and not the greater church across the street)
        asked = asked or carved
        if court is not None and i in halls:  # whoever gives the middle of a palace has not asked for the queen's bedroom, which happens to stand there
            asked = "chief" in halls[i]
        grand = mill or light or i in halls and (asked or halls[i]["great"]) or f.props.get("class") in SIGHTS or (bool(f.name) and any(f.geom.contains(p) for p in famed))  # Chichen Itza's pyramid is a building of no class with a monument's name in it
        if f.props.get("class") in ("roof", "carport") and not (asked and f.geom.distance(Point(0, 0)) < 2):  # (over Siena's Campo one had looked at the loggia, with the back to its great tower)
            continue
        grand = grand or i in belfries
        if asked and f.name and f.geom.area > 150:  # the Potala is on the map as an outline with a name and nothing more, Notre-Dame as ten metres high, and Lübeck's old gate as a house of the town
            grand, h = grand or any(f.geom.distance(p.geom) < 12 for p in listed) or (f.geom.area > 1500 or f.geom.distance(Point(0, 0)) < 2 and h > 15) and f.props.get("subtype") in ("religious", "civic"), max(h, _above(w, f.geom))
        if not f.name or h < (7 if light else 10 if grand and asked else 18 if grand else 40) or np.hypot(*c) > 2.5 * reach:
            continue
        if not (grand or asked) and h < 120 and (f.props.get("class") in ("apartments", "residential", "dormitory") or f.props.get("subtype") == "residential" or FLATS.search(f.name)):
            continue  # nobody comes to Savannah for a block of flats, however far it stands out over the old town
        others = np.sort(tall[(np.hypot(*(mid - c).T) < 500) & (tall < h)])
        above = h / max(float(np.quantile(others, .9)) if len(others) > 5 else 12.0, 8.0)
        if above < 1.6 and not (grand or asked):
            continue
        foot, half, some, size = float(w.height(*c)[0]), math.sqrt(f.geom.area) / 2, [], {}
        hull = f.geom.convex_hull
        R = shapely.get_coordinates(hull)[:, :2]
        long, low = float(np.hypot(*(R - c).T).max()), halls[i].get("stand", 0) if i in halls else 0
        front = _front(w, f, c, h, long)
        dome = max((k for k in domes if f.geom.contains(k[0]) and k[2] > .5 * h), key=lambda k: k[1], default=None)
        meant = f.props.get("subtype") == "religious" and f.geom.distance(Point(0, 0)) < (200 if f.geom.area > 4000 else 90 if f.geom.area > 1500 else 0)  # whoever gives a spot in the square of a great cathedral came for it, and its square is small (Strasbourg)
        for x, z, q in [*stood, *(_far_from(w, c, max(half, .8 * long), h) if asked and max(half, .8 * long) + .7 * h > .5 * reach else []), *(_about(w, f.geom, h) if meant else [])]:
            d = math.hypot(c[0] - x, c[1] - z)
            # (the square before a hall with a belfry is seldom as deep as its tower is high: Brussels' was never looked at)
            if d < half + (3 if light else .3 if meant else .42 if asked else .5 if i in belfries else .7) * h or d > (max(28 * h, 300) if light else 6 * h + 2 * half) or not f.geom.disjoint(Point(x, z)):
                continue
            to = np.array([c[0] - x, c[1] - z]) / d
            deep = max((float((c - p) @ to) for p in shapely.get_coordinates(hull.intersection(shapely.LineString([(x, z), c])))[:, :2]), default=0.0)
            edge = c - to * min(max(half, deep) + (3 if meant else 0), .8 * d)  # (its near side, or its own walls would hide it: Cologne's west front is seventy metres from its middle)
            off = np.array([(R[:, 0] - x), (R[:, 1] - z)]).T
            turn = np.degrees(np.arctan2(to[0] * off[:, 1] - to[1] * off[:, 0], off @ to))
            wide = float(np.ptp(turn))  # degrees from end to end
            side = np.array([-to[1], to[0]]) * min(half, .5 * d)
            P = np.array([[edge[0] + side[0] * j, foot + low + (h - low) * k, edge[1] + side[1] * j] for j in (0, -.6, .6) for k in (min(.15, 8 / h), .35, .55, .75, .95)])
            if tips.get(i) and h > 30:  # each stretch of it only as high as it stands there: Strasbourg's was looked for as a wall of 142 metres, and what was seen of that was the sky beside its one spire
                here = np.array([max(float(w.height(*(edge + side * j + to * t), "top")[0]) - foot for t in (2, 9, 18)) for j in (0, -.6, .6)]).clip(.12 * h, h)
                P[:, 1] = foot + low + np.repeat(here - low, 5) * np.tile([min(.15, 8 / h), .35, .55, .75, .95], 3)
            hit = q.sees(P, 2.0).reshape(3, 5)
            seen = float(hit.mean())
            if seen < (.45 if meant and hit[0].all() else .6):  # (in the narrow street that leads up to it the houses hide what is left and right of the door: that is the look everybody knows)
                continue
            tip = min(tips.get(i, [c]), key=lambda t: math.hypot(t[0] - x, t[1] - z))
            up, down = math.degrees(math.atan2(foot + h - q.eye[1], math.hypot(tip[0] - x, tip[1] - z))), math.degrees(math.atan2(foot - q.eye[1], d))
            size_ = 1.4 * math.exp(-(math.log2(d / (12 * h)) / 1.2) ** 2) if light else math.exp(-(max((up - 41) / (24 if meant else 18), (23 - up) / 11, 0)) ** 2)  # (a light with its rock and its keeper's house: Nubble's from the shore across)
            v = 1.5 * seen + size_ - .3 * math.hypot(x, z) / reach
            v -= .8 * min(math.hypot(x, z) / 300, 1) if meant else 0  # before its doors, and not from across the river (Strasbourg)
            v += 1.8 * (float((hit[0] if meant and hit[0].all() else hit[:, :2]).mean()) - 1)  # with its doors and its foot, and not over the roof of the house in front (Cologne's stood behind the station)
            v -= 1.4 * _barred(q, math.degrees(math.atan2(to[0], -to[1])), min(45.0, .5 * d, d - deep - 6))  # (what is before it, and not its own front)
            v -= (.2 if meant else .5) * frame.hemmed(q, math.degrees(math.atan2(to[0], -to[1])))
            if dome is not None:  # a church with a great dome is known by that: from close before its doors the gable hides it (St Paul's)
                o, r, top_, rise = dome
                t = np.array([o.x - x, o.y - z]) / max(math.hypot(o.x - x, o.y - z), 1)
                D = np.array([[o.x - t[0] * r * a, foot + top_ - rise * b, o.y - t[1] * r * a] for a, b in ((1.05, 1), (.95, .7), (.75, .35))])
                line = shapely.LineString([(x, z), (o.x - t[0] * r * 1.3, o.y - t[1] * r * 1.3)])  # over the church's own gable, which no map of heights shows as sharp as it is
                own_ = max(((float(g_.props["height"]) + foot - q.eye[1]) / max(g_.geom.distance(Point(x, z)), 1) for g_ in parts if g_.geom.intersects(line)), default=0.0)
                v += 1.2 * (float((q.sees(D, 2.0) & ((D[:, 1] - q.eye[1]) / np.hypot(D[:, 0] - x, D[:, 2] - z) > own_)).mean()) - 1)
            v -= frame.walled(q, math.degrees(math.atan2(to[0], -to[1])), (float(turn.min()), float(turn.max())))
            v -= 1.2 * float(np.clip((up - (56 if meant else 52)) / 14, 0, 1))  # (no lens takes in what stands right overhead without bending it: Antwerp's tower)
            v -= 1.5 * float(np.clip((wide - 54) / 45, 0, 1))  # all of it, and not a stretch of its flank: a cathedral is a hundred and thirty metres long
            if south and (i in halls or holy and dzong.NAME.search(f.name)):  # the front of a hall there faces south, with the court and its steps before it
                v += .8 * -to[1]
            v -= .5 * float(np.hypot(*front) + front @ to)  # Cologne from behind its choir was as good as from before its doors
            v -= .6 * float(np.clip((d - 2.2 * h - half) / (2 * h), 0, 1)) if asked and not light else 0  # whoever came for it stands before it, and not three streets off (Chartres)
            v += .8 * _wet(w, x, z, to, min(.8 * d, 260))  # a tower stands best over water: the Burj Khalifa behind its lake, and not behind a car park
            if len(signs) and np.hypot(*(signs - (x, z)).T).min() < 10:  # and where the map says that one looks from there
                v += .6
            ends = float(turn.min()), float(turn.max())
            yaw = math.degrees(math.atan2(to[0], -to[1])) + (min(sum(ends) / 2, 14) if ends[1] > 36 and sum(ends) > 0 else max(sum(ends) / 2, -14) if ends[0] < -36 and sum(ends) < 0 else 0)  # (no tower cut off at the edge of the picture)
            some.append((v, x, z, yaw % 360, (up + max(down, -12)) / 2, q))
            size[x, z] = up - down, wide, edge
        if some:
            # whoever gives the square before a great church means the church, and not the tower three streets on (Milan)
            near_ = .9 * math.exp(-(f.geom.distance(Point(0, 0)) / 130) ** 2) if grand and not asked and f.geom.area > 1500 else 0
            if near_ and f.geom.area > 4000 and f.props.get("subtype") == "religious":  # and whoever gives a spot in an old town with one of the great cathedrals, the cathedral (York, Strasbourg)
                near_ += 2.2 * math.exp(-(f.geom.distance(Point(0, 0)) / 260) ** 2)
            elif near_ and meant:  # (Buda's coronation church)
                near_ += .8
            v, *spot = _pick(w, some, mind=.35 if meant else .8)  # (in the narrow square of a cathedral a house stands at the edge of every picture)
            v += .7 * carved
            v += .8 * math.exp(-(math.hypot(*spot[:2]) / 45) ** 2) if grand and not asked and not near_ else 0  # what one sees from the very spot, from the middle of its market, before a tower somewhere else in town (Nuremberg)
            tip = min(tips.get(i, [c]), key=lambda t: math.hypot(t[0] - spot[0], t[1] - spot[1]))
            *large, edge = size[spot[0], spot[1]]
            top = np.array([tip[0], foot + h, tip[1]])
            if (gable := .54 * h / max(math.dist(edge, spot[:2]), 1)) > h / max(math.dist(tip, spot[:2]), 1) and f.geom.area > 1500:  # the front stands so near that its gable is what goes out of the picture, and not the spire far behind it (Milan)
                top = np.array([edge[0], foot + .54 * h, edge[1]])
            top = top, *large
            out.append((1.3 + v + .9 * min(math.log2(max(above, 1)) / 3, 1.2) + (.3 if grand else 0) + (.6 * math.exp(-(math.hypot(*c) / 150) ** 2) if i in belfries else 0) + (.4 + min(low / 8, 1) if i in halls and halls[i]["great"] else 0) + near_ + ((1.5 if falls and f.props.get("class") not in SIGHTS else 3.2 if grand or f.geom.area > 1500 and h > 25 else 1.5) if asked else 0), *spot, f.name, top))
    out = sorted(out, key=lambda r: -r[0])[:3]
    for r in out if tops is not None else ():  # (one may stand at one spot before two of them: the best is what is looked at from there. Prague's town hall lost its tower to a house behind it)
        tops.setdefault((r[1], r[2]), r[-1])
    return [r[:-1] for r in out]


def _thing(w, reach: float) -> list[tuple]:
    """Whoever gives the very spot of a fountain or a statue with a name wants to stand before it."""
    here = shapely.Point(0, 0)
    some = [f for f in w.data["near"].get("infrastructure", []) if f.name and f.props.get("class") in THINGS and f.geom.distance(here) < 18]
    hosts = [b.geom for b in w.data["near"].get("building", []) if b.name and b.geom.area > 150 and b.geom.distance(here) < 12]
    some = [f for f in some if f.geom.geom_type != "Point" or not any(b.distance(f.geom) < 6 for b in hosts)]  # a relief on the Arc de Triomphe is not what one came for
    if ring := [(g, p["height"]) for g, p in megaliths.find(w) if not p.get("invented") and g.distance(here) < 40]:  # a circle of stones is looked at whole
        known = [p for p in w.data["near"].get("place", []) if p.name and p.props.get("basic_category") in castles.KINDS and p.geom.distance(here) < 60]
        some = [Feature(shapely.union_all([g for g, _ in ring]).convex_hull, {"class": "stone", "height": max(h for _, h in ring), "names": {"primary": max(known, key=lambda p: p.props.get("confidence") or 0).name if known else "The stones"}})]
    if not some:
        return []
    f = max(some, key=lambda f: (math.sqrt(f.geom.area) / 6 - f.geom.distance(here) / 6))
    c, half = np.array(f.geom.centroid.coords[0][:2]), math.sqrt(f.geom.area) / 2
    foot, h = float(w.height(*c)[0]), float(f.props.get("height") or 0) or (18.0 if fountains.SPIRE.search(f.name) else 3 + .5 * half)
    a, d = np.meshgrid(np.radians(np.arange(0, 360, 10)), half + (6 + 1.6 * h) * np.array([.7, 1, 1.4, 2]))
    q = np.column_stack([(c[0] + d * np.sin(a)).ravel(), (c[1] - d * np.cos(a)).ravel()])
    k = w.grids[0].contains(*q.T, 6) & (shapely.distance(f.geom, shapely.points(q)) > 3)
    k[k] = _open(w, *q[k].T, by=1.5) if k.any() else False
    square = [g.geom for g in w.data["near"].get("land_use", []) if g.props.get("class") in ("plaza", "pedestrian", "park")]
    rim, best = shapely.get_coordinates(f.geom), None
    # a church or a tower that looks over it from the back: Nuremberg's fountain was seen before a row of shops, with the church of the square behind one's back
    tall = [(np.array(b.geom.centroid.coords[0][:2]), float(w.height(*b.geom.centroid.coords[0][:2])[0]), max(float(b.props.get("height") or 0), 22.0)) for b in w.data["near"].get("building", [])
            if b.name and 25 < b.geom.distance(here) < 260 and (b.props.get("class") in ("church", "cathedral", "castle", "townhall") or b.props.get("subtype") == "religious" or (b.props.get("height") or 0) > 38) and b.geom.area > 200]
    for (x, z), far in zip(q[k], d.ravel()[k]):
        e = np.array([x, float(w.height(x, z)[0]) + EYE, z])
        v = sight.fan(w, e, 0, 360 - STEP, STEP, far=400, start=2.5)
        to = (c - (x, z)) / max(np.hypot(*(c - (x, z))), .1)
        side = np.array([-to[1], to[0]]) * half * .8
        P = np.array([[*(c + side * i - to * half * .6), foot + h * j] for i in (-1, 0, 1) for j in (.4, .9)])[:, [0, 2, 1]]
        seen, yaw = float(v.sees(P, 3.0).mean()), math.degrees(math.atan2(to[0], -to[1])) % 360
        broad = np.ptp(rim @ [-to[1], to[0]]) / max(np.hypot(*np.ptp(rim, 0)), 1e-6)  # (its front, and not its end)
        good = 2 * seen + .8 * broad - .5 * abs(math.log(far / (half + 6 + 1.6 * h))) + .3 * any(g.distance(shapely.Point(x, z)) < 1 for g in square)
        for at, low, tip in tall:
            off = abs((math.degrees(math.atan2(at[0] - x, z - at[1])) - yaw + 180) % 360 - 180)
            if 5 < off < 26 or off <= 5 and tip > 1.5 * h:
                good += .5 * float(v.sees(np.array([[at[0], low + tip * j, at[1]] for j in (.6, .9)]), 1.0).mean())
        if seen >= .5 and (best is None or good > best[0]):
            best = good, float(x), float(z), yaw, math.degrees(math.atan2(foot + .55 * h - e[1], far)), v
    return [(3.8 + best[0], *best[1:], f.name)] if best else []


KSAR = re.compile(r"\b(ksar|ksour|qsar|ighrem|kasbah|casbah)\b", re.I)


def _ksar(w) -> tuple[list, str | None]:
    """The houses of a walled village of clay on its hill, at the desert's edge from Morocco to Libya: it is one great castle, and seen from over the river bed
    as one. From its own roofs one looked out on a plain, and Aït Benhaddou itself was behind the camera."""
    if (w.place.get("cc") or "") not in ("MA", "DZ", "TN", "LY", "MR"):
        return [], None
    houses = [f for f in w.data["near"].get("building", []) if f.geom.area > 12]
    if len(houses) < 40:
        return [], None
    c, best = np.array([f.geom.centroid.coords[0][:2] for f in houses]), (0.0, [], None)
    for f in w.data["near"].get("place", []):
        if not (f.name and KSAR.search(f.name) and f.props.get("basic_category") in ("historic_site", "monument", "national_park", "castle", "fort", "landmark")):
            continue
        m = np.array(f.geom.centroid.coords[0][:2])
        for _ in range(3):  # (its point lies on the hill, or at the gate)
            near = np.hypot(*(c - m).T) < 130
            m = c[near].mean(0) if near.any() else m
        if near.sum() < 40 or np.hypot(*m) > 420:
            continue
        a = np.linspace(0, 2 * np.pi, 24, endpoint=False)
        ring = np.concatenate([w.height(m[0] + r * np.cos(a), m[1] + r * np.sin(a)) for r in (0, 50, 100, 150)])
        if (rise := float(np.ptp(ring))) > 15 and (k := rise * float(near.sum())) > best[0]:
            best = k, [h for h, q in zip(houses, near) if q], f.name
    return best[1], best[2]


def _castle(w):
    """For the castle whose own place was given: a sum that says of a spot how much of the castle shows from there (0 to 1), which way it lies, how many
    degrees of the look it takes up and how high its top and its foot stand. Whoever asks for Eilean Donan comes to see it over the water, and not the water from its windows."""
    walls, called = castles.asked(w), None
    if not walls:
        walls, called = _ksar(w)
        if not walls:
            return None
    c = np.array([f.geom.centroid.coords[0][:2] for f in walls])
    a = np.sqrt([f.geom.area for f in walls])
    foot = np.array([float(w.height(*q)[0]) for q in c])
    top = np.array([max(float(w.height(*q, "top")[0]), y + float(f.props.get("height") or 9)) for q, y, f in zip(c, foot, walls)])
    whole, m = shapely.unary_union([f.geom for f in walls]), (c * a[:, None]).sum(0) / a.sum()

    def of(x: float, z: float, q) -> tuple[float, float, float, float, float]:
        if not 60 < whole.distance(shapely.Point(x, z)) < 900:
            return 0.0, 0.0, 0.0, 0.0, 0.0
        d = np.hypot(*(c - (x, z)).T)
        near = c - (c - (x, z)) / d[:, None] * np.minimum(a / 2, .8 * d)[:, None]  # (its near side, or its own walls would hide it)
        seen = np.mean([q.sees(np.column_stack([near[:, 0], foot + (top - foot) * k, near[:, 1]]), 2.0) for k in (.1, .4, .9)], 0)
        yaw = math.degrees(math.atan2(m[0] - x, z - m[1])) % 360
        az = (np.degrees(np.arctan2(c[:, 0] - x, z - c[:, 1])) - yaw + 180) % 360 - 180
        wide = float(np.ptp(az)) + math.degrees(a.mean() / d.min())
        up, down = (math.degrees(math.atan2(float(y) - q.eye[1], float(d.mean()))) for y in (top.max(), foot.min()))
        across = _between(q.az, yaw + float(az.min() + az.max()) / 2) < max(wide / 2, 3)
        if across.any():  # (a keep at the far end of a town is not as high in the look as one in its middle)
            up = max(min(up, float(q.skyline[across].max())), down + 1)
        return float((seen * a).sum() / a.sum()), yaw, wide, up, down
    named = [f for f in [*walls, *w.data["near"].get("place", [])] if f.name and castles.NAME.search(f.name) and f.geom.distance(shapely.Point(0, 0)) < 60]
    of.name = max(named, key=lambda f: ("castle" in (f.props.get("class"), f.props.get("basic_category")), round(f.props.get("confidence") or 0, 1), -len(f.name))).name if named else called or "The castle"
    return of


def _keep(w, castle, stood: list[tuple], reach: float, tops: dict | None = None) -> list[tuple]:
    """The castle by itself, from wherever it shows best."""
    some, size, south = [], {}, (w.place.get("cc") or "") in ("JP", "KR")
    for x, z, q in stood if castle else []:
        seen, yaw, wide, up, down = castle(x, z, q)
        if seen > .3:
            v = 1.6 * seen + 1.1 * math.exp(-((wide - 34) / 18) ** 2) + .4 * float(np.clip((up - 2) / 10, 0, 1)) - .3 * math.hypot(x, z) / reach
            if south:  # its lord sat facing south: there lie the great gate, the lawn before it and the wards one above another
                v += .5 * math.cos(math.radians(yaw))
            some.append((v, x, z, yaw, up / 2 + 1, q))
            a = math.radians(yaw)
            size[x, z] = np.array([x + 100 * math.sin(a), q.eye[1] + 100 * math.tan(math.radians(up)), z - 100 * math.cos(a)]), up - down, wide
    if not some:
        return []
    v, *spot = _pick(w, some)
    if tops is not None:
        tops[spot[0], spot[1]] = size[spot[0], spot[1]]
    return [(3.8 + v, *spot, castle.name)]  # (whoever gives its place has asked for it: no wider look with the castle at its edge goes before)


def _pick(w, some: list[tuple], many: int = 8, mind: float = .8) -> tuple:
    """Of the spots from which a thing shows best, the one that makes the best picture: without the roof next door over a third of it, or a car park. Rows of (how good, x, z, yaw, up, fan).
    `mind`: how much such things matter."""
    some = sorted(some, key=lambda r: -r[0])
    few = [r for r in some if r[0] > some[0][0] - .8][:many]
    cost = [frame.Look(w, r[5].eye, r[3]).seen(r[3], float(np.clip(r[4] - 3, -15, 40))).cost for r in few]
    return few[int(np.argmin([mind * min(k, 2) - r[0] for k, r in zip(cost, few)]))]


HOMES = {"house", "detached", "semi", "semidetached_house", "terrace", "bungalow", "residential", "cabin", "farm", "static_caravan", "villa"}


def _home(w) -> list[tuple]:
    """The very house whose spot was given, seen from the street before it, as one shows somebody where one lives. It goes before plain looks, not before great ones."""
    import shapely
    from shapely import Point
    here, near = Point(0, 0), w.data["near"].get("building", [])
    q = [(f.geom.distance(here), i) for i, f in enumerate(near) if 40 < f.geom.area < 2500 and f.geom.geom_type == "Polygon" and float(f.props.get("height") or 0) < 40]
    if not q:
        return []
    d, i = min(q)
    home = near[i]
    if d > (15 if home.props.get("class") in HOMES or home.props.get("subtype") == "residential" else 1):
        return []
    n = max(int(home.geom.exterior.length / 1.5), 12)
    if any(f.geom.distance(home.geom) < 50 and (f.props.get("class") in SIGHTS or f.name and float(f.props.get("height") or 0) >= 18) for f in near) or any(
            f.props.get("basic_category") in ("historic_site", "monument", "castle") and f.geom.distance(home.geom) < 40 for f in w.data["near"].get("place", [])):
        return []  # a wing of a castle, or a house at a cathedral's foot: that is what was asked for
    ring = np.array([home.geom.exterior.interpolate(k / n, normalized=True).coords[0][:2] for k in range(n)])
    c = np.array(home.geom.centroid.coords[0][:2])
    high = max(float(home.props.get("height") or 0), float(w.height(*c, "top")[0] - w.height(*c)[0]), 3.0)
    spots = []
    for f in w.data["near"].get("segment", []):
        if f.props.get("subtype") != "road" or f.geom.distance(home.geom) > 45 or surface.raised(f):
            continue
        way, half = f.props.get("class") not in ("footway", "path", "steps", "cycleway", "service"), surface.width_of(f) / 2
        for at in np.arange(0, f.geom.length, 3.0):
            a, b = (np.array(f.geom.interpolate(min(at + k, f.geom.length)).coords[0][:2]) for k in (0, 1))
            if home.geom.distance(Point(*a)) < 48 and np.hypot(*(b - a)) > .1:
                r = np.array([a[1] - b[1], b[0] - a[0]]) / np.hypot(*(b - a))
                spots += [(*(a + r * k * (half + 1.5)), way) for k in ((1, -1) if way else (0,))]
    T = w.data.get("trees")
    T = T[np.hypot(T[:, 0] - c[0], T[:, 2] - c[1]) < 80] if T is not None and len(T) else np.zeros((0, 12))
    low = T[:, 1] + T[:, 3] * np.where(T[:, 3] > 8, .2, .05)  # where a crown begins: one sees a house under those of the street's trees
    others = shapely.union_all([f.geom.buffer(-.3) for f in near if f is not home and f.geom.distance(home.geom) < 60])
    best = None
    for x, z, way in spots:
        at = Point(x, z)
        far = home.geom.distance(at)
        if not 8 < far < 45 or not w.grids[0].contains(x, z, 60) or others.distance(at) < 1 or len(T) and ((stand := np.hypot(T[:, 0] - x, T[:, 2] - z)) < np.where(low - T[:, 1] < 2.5, T[:, 4] + .3, 1.2)).any():
            continue
        y = float(w.height(x, z)[0]) + EYE
        to = math.degrees(math.atan2(c[0] - x, z - c[1]))
        up = math.degrees(math.atan2(high * .5 + float(w.height(*c)[0]) - y, far + 4))
        if up > 25:
            continue
        front = ring[np.hypot(*(ring - (x, z)).T) < far + 5]  # what faces one, not its far side
        free = ~shapely.intersects(others, shapely.linestrings([[(x, z), k] for k in front]))
        wide = float(np.ptp([(math.degrees(math.atan2(k[0] - x, z - k[1])) - to + 180) % 360 - 180 for k in front])) if len(front) > 1 else 0
        way_to = front - (x, z)
        long = np.hypot(*way_to.T)
        t = np.clip((T[:, 0, None] - x) * way_to[:, 0] + (T[:, 2, None] - z) * way_to[:, 1], 0, None) / long**2  # how far along each line of sight a tree stands
        off = np.hypot(x + t * way_to[:, 0] - T[:, 0, None], z + t * way_to[:, 1] - T[:, 2, None])
        seen = []
        for h in (.3, .6, .9):
            line = y + t * (w.height(front[:, 0], front[:, 1]) + h * high - y)
            leaves = (off < T[:, 4, None] * .85) & (line > low[:, None]) & (line < (T[:, 1] + T[:, 3])[:, None])
            seen.append(free & ~((t < 1) & (leaves | (off < .25))).any(0))
        seen = float(np.mean(seen))
        hung = .15 * bool(len(T) and (stand < T[:, 4] + .5).any())  # leaves hang into the picture
        v = seen + .4 * min(wide / 45, 1) - .6 * max(wide - 48, 0) / 30 + 2 * way - .25 * abs(far - 20) / 18 - hung
        if seen > (.08 if way else .2) and (best is None or v > best[0]):
            best = v, x, z, to % 360, up + 3, None, home.name or "The house at this spot"
    return [(4.6, *best[1:])] if best else []


def _isles(f) -> tuple[float, float]:
    """How well islands stand about a boat, and which way: the best picture of all it could turn to."""
    d, best = f.skyline_distance(), (-9.0, 0.0)
    for az in f.az[::3]:
        off = (f.az - az + 180) % 360 - 180
        o = np.argsort(off)
        o = o[np.abs(off[o]) < 36]
        sky = np.maximum(f.skyline[o], 0)
        steps = int((np.abs(np.diff(np.log(np.maximum(d[o], 20)))) > .35).sum())  # one behind the other
        top = float(sky[np.abs(off[o]) < 26].max())
        good = min(float(sky.std()) / 3, 1) + .07 * min(steps, 12) + .8 * math.exp(-((top - 13) / 6) ** 2) - .2 * max(float(sky.mean()) - 7, 0)
        good += 1.2 * float((sky > 1.2).mean()) - max(float(sky.max()) - 20, 0) / 15  # (one cliff beside the boat and open sea next to it is not what one came for)
        best = max(best, (good, float(az)))
    return best


def _under(w, eye, to: float, up: float, far: float = 260.0) -> bool:
    """Whether a bridge crosses the look a little way ahead, over what one came to see: from the bank below the new bridge Carcassonne lay behind its piers."""
    a = math.radians(to)
    line = shapely.LineString([(eye[0], eye[2]), (eye[0] + far * math.sin(a), eye[2] - far * math.cos(a))])
    for b in w.data.get("bridges") or []:
        way = shapely.LineString(b.c)
        if not way.intersects(line):
            continue
        q = shapely.get_coordinates(way.intersection(line))[0]
        d = math.hypot(q[0] - eye[0], q[1] - eye[2])
        deck = float(b.deck(np.array([way.project(shapely.Point(q))]))[0])
        if d > float(np.mean(b.half)) + 1 and math.degrees(math.atan2(deck + 1.2 - eye[1], d)) > up - 3:
            return True
    return False


def _on_deck(w, x: float, z: float) -> float | None:
    """How high the deck lies for a spot in the breadth of a bridge: a viewpoint mapped on one stands on it, and not on the bank with its rail before the lens (Carcassonne)."""
    p = shapely.Point(x, z)
    for b in w.data.get("bridges") or []:
        way = shapely.LineString(b.c)
        if way.distance(p) < float(np.mean(b.half)) + .3 and 0 < (s := way.project(p)) < way.length:
            y = float(b.deck(np.array([s]))[0])
            if y > float(w.height(x, z)[0]) + .3:
                return y
    return None


def _off_rail(w, one: dict) -> dict:
    """A railing at one's elbow that cuts off a lower corner of the picture: one turns a few degrees away from it (Hallstatt). One that runs right across is a place to lean on, and stays."""
    kits = [np.asarray(k["members"], float)[:, :8] for k in (w.data.get("fences"), w.data.get("spans")) if k and "members" in k and len(k["members"])]  # (the rails of stairs and quays are told with the bridges)
    if not kits:
        return one
    M = np.concatenate(kits)
    a, b = M[:, :3], M[:, 4:7]
    t = np.linspace(0, 1, 25)[None, :, None]
    near = np.linalg.norm((a + b) / 2 - (one["x"], one["y"], one["z"]), axis=1) < 4 + np.linalg.norm(b - a, axis=1) / 2
    if not near.any():
        return one
    q = (a[near][:, None] * (1 - t) + b[near][:, None] * t).reshape(-1, 3) - (one["x"], one["y"], one["z"])
    q = q[np.linalg.norm(q, axis=1) < 3.5]
    tall = math.radians(one.get("lens") or 55) / 2
    broad = math.degrees(math.atan(math.tan(tall) * 16 / 9))
    side = (np.degrees(np.arctan2(q[:, 0], -q[:, 2])) - one["yaw"] + 180) % 360 - 180
    up = np.degrees(np.arctan2(q[:, 1], np.hypot(q[:, 0], q[:, 2])))
    side = side[(np.abs(side) < broad + 1) & (np.abs(up - one["pitch"]) < math.degrees(tall) + 1)]
    if not len(side) or side.min() < 0 < side.max():
        return one
    turn = broad + 1 - np.abs(side).min()
    return dict(one, yaw=round((one["yaw"] - np.sign(side[0]) * turn) % 360, 1)) if turn < 11 else one


def _to_rail(w, one: dict) -> dict:
    """On a bridge one leans on the rail to look out: from the middle of the deck it lies across half the picture."""
    p, a = shapely.Point(one["x"], one["z"]), math.radians(one["yaw"])
    look = np.array([math.sin(a), -math.cos(a)])
    for b in w.data.get("bridges") or []:
        if getattr(b, "c", None) is None:
            continue
        way = shapely.LineString(b.c)
        half = float(np.mean(b.half))
        s = way.project(p)
        if way.distance(p) > half + 8 or not 1 < half < 12 or not .8 < one["y"] - float(b.deck(np.array([s]))[0]) < 3:
            continue
        u, v = (np.array(way.interpolate(t).coords[0][:2]) for t in (max(s - 1, 0), min(s + 1, way.length)))
        d = (v - u) / max(np.hypot(*(v - u)), 1e-6)
        n, off = np.array([-d[1], d[0]]), np.array([p.x, p.y]) - np.array(way.interpolate(s).coords[0][:2])
        side = float(n @ look)
        if abs(off @ d) > 8 or abs(off @ n) > half + .3 or abs(side) < .3:  # (its rail goes on for a few steps beyond the deck; and along the deck it is in nobody's way)
            continue
        c = np.array([p.x, p.y]) + n * (math.copysign(half - .45, side) - off @ n)
        return dict(one, x=round(float(c[0]), 2), z=round(float(c[1]), 2))
    return one


def _mountain(w, stood: list[tuple], reach: float) -> list[tuple]:
    """The mountain that somebody asked for, from where one stands to see it (overlook.py): in the middle, its top in the upper third."""
    if not (m := w.data.get("overlook")):
        return []
    if m.get("bay"):  # the boat lies where the islands stand best about it: many behind one another, one or two of them tall
        best = max(((*_isles(f), x, z) for x, z, f in stood if float(w.height(x, z)[0]) + w.origin_elevation < .5), default=(0, m["bearing"], 0.0, 0.0))
        return [(ASKED, *best[2:], best[1], 6.0, None, "Among the islands")]
    (tx, tz, top), some = m["top"], []
    top -= w.origin_elevation
    known = [q.geom.centroid for q in w.data["near"].get("infrastructure", []) if q.name and q.props.get("class") == "viewpoint"] if m.get("walls") else []
    known = [(c.x, c.y) for c in known if math.hypot(c.x, c.y) < reach - 12 and w.grids[0].contains(c.x, c.y, 60)]
    for x, z in known:  # a lookout with a name is where the whole world takes this picture; the map's dot may lie on the slope below its railing (San Nicolas, across from the Alhambra)
        a, r = np.meshgrid(np.radians(np.arange(0, 360, 45)), (0, 4, 8, 12))
        P = np.unique(np.round(np.column_stack([x + (np.sin(a) * r).ravel(), z + (np.cos(a) * r).ravel()]), 2), axis=0)
        P = P[_open(w, *P.T, by=1)]
        stood = [*stood, *((X, Z, sight.fan(w, np.array([X, float(w.height(X, Z)[0]) + EYE, Z]), 0, 360 - STEP, STEP, far=60000)) for X, Z in P.tolist())]
    for x, z, f in stood:
        d, r = math.hypot(tx - x, tz - z), math.hypot(x, z)
        to = math.degrees(math.atan2(tx - x, z - tz)) % 360
        up = math.degrees(math.atan2(top - f.eye[1], d))
        over = float(np.clip((up - f.best[int(_between(f.az, to).argmin()), :np.searchsorted(f.d, .5 * d)].max(initial=-90)) / max(up, 1), 0, 1))  # how much of it nothing hides
        v = over - .4 * r / reach
        if m.get("walls"):  # people walk to where a stronghold shows best, and a railing before one costs a little
            v += .15 * r / reach - .15 * (f.eye[1] - EYE - float(w.height(x, z)[0]) > 2) + .35 * any(math.hypot(x - a, z - b) < 13 for a, b in known)
        if r < reach:
            some.append((v, x, z, to, up, f))
    best = None
    for v, x, z, to, up, f in sorted(some, key=lambda q: -q[0])[:24]:
        if best is not None and v <= best[0]:
            break
        v -= .3 * min(frame.Look(w, f.eye, to).seen(to, max(up - 6, 0), 40.0).cost, 2)  # (beside the tower of Rothenburg's own wall half the picture was that tower)
        if (best is None or v > best[0]) and not _under(w, f.eye, to, up):
            best = v, x, z, to, float(np.clip(up + 3, 0, 40)), None, m["name"]  # (the look is laid 3 degrees under this)
    if best and (w.data.get("springs") or {}).get("pools"):  # a basin of hot springs is looked down into
        v, x, z, to, up, *rest = best
        to, up = _aim(w, x, float(w.height(x, z)[0]) + EYE, z, to, up - 3, None)
        best = v, x, z, to, up + 3, *rest
    return [(ASKED if best[0] > .1 else 4.0, *best[1:])] if best else []  # whoever gave the Sugarloaf's top came for no other view, however many houses lie before it


def _name(w, yaw, water, f, held: float = 0) -> str:
    """What the look is of: a named summit or building in the middle of it, else the water, else only the way it faces."""
    best, (x, y, z) = None, f.eye
    for p in (w.data.get("peaks") or []):
        d = math.hypot(p["x"] - x, p["z"] - z)
        to = math.degrees(math.atan2(p["x"] - x, -(p["z"] - z)))
        up = math.degrees(math.atan2(p["y"] - y, d))
        off = _between(to, yaw)
        if off < 24 and 200 < d < 40000 and f.sees(np.array([[p["x"], p["y"], p["z"]]]), .15)[0]:
            s = off / 24 + d / 30000 - up / 15 - 2 * (p.get("known", 0) >= FAMED)  # (Mont Blanc, not the Petite Bosse on its shoulder)
            if best is None or s < best[0]:
                best = (s, p["name"])
    way = COMPASS[int(round(yaw / 45)) % 8]
    if held > .35:  # houses fill it
        r = min((math.hypot(t["x"] - x, t["z"] - z), t["name"]) for t in w.data["towns"]) if w.data.get("towns") else (1e9, "")
        return f"Over {r[1]}, {way}" if r[0] < 1300 else f"Over the houses, {way}"
    if best:
        return f"Towards {best[1]}"
    return f"Across the water, {way}" if water > .25 else f"Looking {way}"


def _highest(w, f, yaw: float, name: str) -> tuple[str, float]:
    """A look toward a mountain is turned to the one that stands highest over it, when that is at the picture's side: from Glacier Point one had looked at Moraine Dome, with Half Dome half cut off."""
    (x, y, z), seen = f.eye, []
    for p in w.data.get("peaks") or []:
        d, off = math.hypot(p["x"] - x, p["z"] - z), (math.degrees(math.atan2(p["x"] - x, z - p["z"])) - yaw + 180) % 360 - 180
        if p.get("name") and 1500 < d < 40000 and abs(off) < 32 and f.sees(np.array([[p["x"], p["y"], p["z"]]]), .15)[0]:
            seen.append((math.degrees(math.atan2(p["y"] - y, d)), off, p["name"]))
    if not seen:
        return name, yaw
    up, off, its = max(seen)
    if f"Towards {its}" == name or up < 3 + max((q[0] for q in seen if f"Towards {q[2]}" == name), default=1e9):
        return name, yaw
    to = (yaw + off - float(np.clip(off, -7, 7))) % 360
    # never away from the open: from Zion's Canyon Overlook that was a turn from the canyon to the slope beside one, for a tower behind its brow
    return (f"Towards {its}", to) if _afar(f, to) > .6 * _afar(f, yaw) else (name, yaw)


def _afar(f, yaw: float) -> float:
    """How many degrees of the picture, from the feet to the skyline, show land more than a kilometre off, in the middle half of a look."""
    e, d = f.elev[near := _between(f.az, yaw) < WIDE / 4], np.broadcast_to(f.d, f.elev.shape)[near]
    return float((np.maximum(e - np.maximum(f.best[near], -14), 0) * (d > 1000)).sum(1).mean())


def _tilt(w, x: float, y: float, z: float, yaw: float) -> float:
    """How far one looks up from a spot where nobody has said: a little, or as far as takes in the top of a great building that stands before one."""
    up = 0.0
    for f in w.data["near"].get("building", []):
        h = float(f.props.get("height") or 0)
        if h > 40 and f.name:
            c = f.geom.centroid
            d = math.hypot(c.x - x, c.y - z)
            if d > 20 and _between(math.degrees(math.atan2(c.x - x, z - c.y)) % 360, yaw) < 12:
                up = max(up, math.degrees(math.atan2(float(w.height(c.x, c.y)[0]) + h - y, d)))
    return round(min(max(3.0, up / 2), 20.0), 1)


def _level(w, x: float, z: float) -> float:
    """How high the ground is that somebody stands on. Along the edge of a quay or a terrace the ground of whole metres is a ramp, hidden in the wall, and who chose
    a spot a step from the railing would stand in it up to the chin: there it is the nearer of the two levels. A slope without a level at both ends stays as it is."""
    y, a = float(w.height(x, z)[0]), np.arange(16) * math.pi / 8
    h = w.height(x + np.sin(a) * [[1.8], [2.6]], z - np.cos(a) * [[1.8], [2.6]])
    top, foot = np.sort(h, axis=None)[[-6, 5]]
    if top - foot < 1 or not foot + .2 < y < top - .2 or min((np.abs(h - v) < .2).all(0).sum() for v in (top, foot)) < 3:
        return y
    return float(top if top - y <= y - foot else foot)


def _stand(w, x: float, z: float) -> tuple[float, float, float]:
    """Where somebody stands who chose this spot, and how high. Over water that is the bridge there, a step in from its parapet, also where the place given for it lies
    a few metres beside it; else a boat. Never the river's bed."""
    wet, g = w.data.get("wet", {}).get(0), w.grids[0]
    if wet is None or not g.contains(x, z) or g.sample(wet.astype(np.float32), np.array([x]), np.array([z]))[0] < .5:
        return x, z, _level(w, x, z)
    at = shapely.Point(x, z)
    for b in sorted((b for b in w.data.get("bridges") or [] if b.outline is not None and not b.more.get("aloft") and b.outline.distance(at) < 6), key=lambda b: b.outline.distance(at)):
        deck = b.outline.buffer(-min(1.6, .4 * float(b.half.mean())))
        p = shapely.get_point(shapely.shortest_line(deck, at), 0) if not deck.is_empty else at
        y = float(bridges.deck_height(w, [p.x], [p.y])[0])
        if y == y:
            return p.x, p.y, y
    return x, z, _boat(w, x, z)


def told(w) -> tuple[list[dict], list[dict]]:
    """The views people chose for places of the shared world: of those the spot lies in, and of those close by. `w.data["places"]` holds the places, the nearest last."""
    here, by, about = [], [], math.inf  # about: how far off is the middle of the place whose view it is
    for q in reversed(w.data.get("places") or []):
        v = q.get("view") or {}
        if "at" not in v and "bearing" not in v:
            continue
        x, z = (float(k) for k in w.frame.xz(*v.get("at", q["at"])))
        r = math.hypot(x, z)
        own = math.hypot(*w.frame.xz(*q["at"])) < q["within"]
        if not w.grids[own].contains(x, z, 10):  # (a skyline is looked at from across the water, past the finest ground)
            continue
        x, z, y = _stand(w, x, z)
        y, yaw = y + v.get("up", EYE), float(v.get("bearing", 0))
        one = dict(name=q["name"], x=round(x, 2), z=round(z, 2), y=round(y, 2), yaw=yaw, pitch=float(v["tilt"]) if "tilt" in v else _tilt(w, x, y, z, yaw), score=9.0, told=True, **{k: v[k] for k in ("clear", "lens") if k in v})
        if own:
            here.append(one)
            about = min(about, math.hypot(*map(float, w.frame.xz(*q["at"]))))
        elif r < 380:
            by.append(one)
    if w.look is None:
        stood = [v for v in marvels.views(w) + ghats.views(w) if v["away"] + 60 < about]  # (whoever asks for One World Trade Center gets the tower, and not all of Lower Manhattan from over the river)
        own, here = here, []
        for v in stood:
            free = [q for q in v["spots"] if w.grids[0].contains(*q, 10) and _open(w, np.array([q[0]]), np.array([q[1]]), by=1).all()]
            for x, z in sorted(free, key=lambda q: _walled(w, q, v["to"]))[:1]:  # (the steps to the Lincoln Memorial are a cabin to the map, and one had stood with one's nose to its boards)
                x, z, y = _stand(w, x, z)
                foot, (a, b) = v["at"] if v["at"] is not None else float(w.height(x, z)[0]), v["to"]
                here.append(dict(name=v["name"], x=round(x, 2), z=round(z, 2), y=round(y + EYE, 2), yaw=round(math.degrees(math.atan2(a - x, z - b)) % 360, 1),
                                 pitch=round(math.degrees(math.atan2(foot + v["up"] - y - EYE, math.hypot(a - x, b - z))), 1), score=8.5, told=True, lens=v["lens"]))
        here += own
    return here, by


def _walled(w, spot, to, near: float = 30.0) -> bool:
    """Is the first thing one sees from there, looking that way, the wall of some house?"""
    d = np.subtract(to, spot)
    sight = shapely.LineString([spot, np.add(spot, d * min(near / max(math.hypot(*d), 1e-6), .8))])
    return any(sight.intersects(f.geom) and not marvels.gone(w, f.geom) and not marvels.holds(w, f.geom.centroid) for f in w.data["near"].get("building", []) if f.geom.geom_type in ("Polygon", "MultiPolygon") and not f.props.get("is_underground"))


def _to_the_walls(w) -> list | None:
    """The tops with every house out to its own walls. A survey of five metres has a house begin two or three metres behind its front, and at Utrecht one stood with an elbow at
    the bricks. Only houses that the survey has too: a gate or a hall on columns stays open."""
    F = [(p, h) for (p, h, *_), k in zip(w.data.get("footprints") or [], w.data.get("footprint_keys") or []) if h > 3 and not k.startswith("embankment/") and p.area > 12]
    if not F or getattr(w, "top", None) is None or w.top[0] is None or w.ground[0] is None:
        return None
    g, top = w.grids[0], w.top[0]
    which = surface.rasterize([(p, i + 1) for i, (p, _) in enumerate(F)], g, np.int32)
    on, n = which > 0, len(F) + 1
    up = top - w.ground[0]
    seen = np.bincount(which[on], up[on] > 2.5, n) / np.maximum(np.bincount(which[on], minlength=n), 1)
    high = np.array([0.0] + [h for _, h in F], np.float32)
    on &= (seen > .5)[which] & (up < 2.5)
    return [np.where(on, w.ground[0] + high[which], top).astype(top.dtype), *w.top[1:]]


def find(w, reach: float = 380, many: int = 5) -> list[dict]:
    """The best places to stand, best first, no two alike: where people have chosen a view for this very place, that one goes before all we find."""
    if (tops := _to_the_walls(w)) is None:
        return _find(w, reach, many)
    kept, w.top = w.top, tops
    try:
        return _find(w, reach, many)
    finally:
        w.top = kept


def _find(w, reach: float, many: int) -> list[dict]:
    here, by = told(w)
    out = here[:2]
    for v in [*(_off_rail(w, v) for v in _found(w, reach, many)), *by]:
        if len(out) == many:
            break
        if all(math.hypot(v["x"] - o["x"], v["z"] - o["z"]) > 25 or _between(v["yaw"], o["yaw"]) > 60 for o in out) and all(v["name"] != o["name"] for o in out):
            out.append(v)
    return out


def _found(w, reach: float, many: int) -> list[dict]:
    P = _candidates(w, reach)
    rows, houses, stood = [], _houses(w, reach), []
    steep = _steep(w, houses)
    walls, castle = _ruined(w), _castle(w)
    posts = np.array([f.geom.coords[0][:2] for f in w.data["near"].get("infrastructure", []) if f.geom.geom_type == "Point" and f.props.get("class") in POSTS]).reshape(-1, 2)
    sun = geo.sun(w.frame.lat, w.frame.lon, w.when)
    decks = {(x, z): y for x, z, y in _decks(w, reach)}
    signs = _signed(w, reach)
    decks |= {(float(x), float(z)): y for x, z in signs if (y := _on_deck(w, float(x), float(z))) is not None}
    towers, spires, masts, perched, steeples = _towers(w), _spires(w), _masts(w), _perched(w), _steeples(w)
    famous = [p for p in w.data.get("peaks") or [] if p.get("known", 0) >= FAMED]
    if not len(P) and not decks and not len(signs) or (w.data.get("overlook") or {}).get("bay"):  # (Ha Long's one dry spot within reach was the wood on top of an island)
        decks = {(x, z): y for x, z, y in _afloat(w, reach)}
    asked, lapped = [*map(tuple, P), *decks, *map(tuple, signs)], _lapped(w)
    with ThreadPoolExecutor(4) as hands:
        told = list(hands.map(lambda at: _score(w, *at, houses, decks.get(at), lapped), asked))
    # houses down a slope: with a third of the look water it is as good as with all of it, and without any (Setenil goes down into a gorge) worth half
    falling = [_cascade(f, houses, steep) * (.4 + .6 * np.sqrt(np.clip(wet / .35, 0, 1))) for _, wet, f in told]
    crest = max((float(c.max()) for c in falling), default=0.0)
    known = float(np.clip((crest - .35) / .3, 0, 1))  # 1 in a town that is known for it
    for (x, z), (v, wet, f), cascade in zip(asked, told, falling):
        stood.append((x, z, f))
        az, sky = f.az, f.skyline
        v = v - .45 * math.hypot(x, z) / reach - .5 * min(abs(float(w.height(x, z)[0])) / 80, 1)  # still the place that was asked for
        v = v + 1.2 * _city(f, walls) + _famed(famous, f) + 1.5 * _over_water(w.data.get("peaks") or [], f, wet) + 2.45 * _rocks(f, towers) + 1.7 * _rocks(f, spires, 12) + 1.5 * _rocks(f, masts) + STEEPLES * _rocks(f, steeples, 1.8) + 2.2 * _cloisters(f, perched) + 1.5 * _massif(w.data.get("peaks") or [], f)
        if castle and (k := castle(x, z, f))[0] <= .3:  # out of its own windows
            v = v - 1
        elif castle:  # a great view with the castle in it is the best there is
            # and better still with its towers against the sky than laid out under one's feet like a model
            v = v + (1.8 * k[0] * min(k[2] / 18, 1) + 1.1 * k[0] * float(np.clip((k[3] + 7) / 7, 0, 1))) * np.clip((40 - _between(az, k[1])) / 20, 0, 1)
        if len(signs) and np.hypot(*(signs - (x, z)).T).min() < 10:
            here = math.hypot(x, z) < 15  # (who types in a lookout stands at it, and looks out: not at the rock at its back)
            v = v + (2.4 if here else .6) - 2.0 * here * np.clip((sky - 16) / 12, 0, 1) + (.9 * np.clip([_afar(f, a) / 10 for a in az], 0, 1) if here else 0)
        over = _village(f, houses) * np.clip(wet, 0, 1) * (1 - .8 * known * (1 - np.clip(cascade / max(.6 * crest, .1), 0, 1)))  # (there a plain of roofs over the sea is the back of the town)
        v = v + 1.1 * np.sqrt(over) + .7 * np.clip((over - .45) / .25, 0, 1)  # a village over the water: Oia, Positano, Manarola
        v = v + CASCADE * cascade * (1 + .7 * _depth(f, houses, wet)) * (1.4 if len(signs) and np.hypot(*(signs - (x, z)).T).min() < 10 else 1)  # (best with something behind it; and often somebody has marked the spot on the map)
        v = v + DEEP * (_depth(f, houses, wet) - .7 * _village(f, houses))
        if sun[0] > 0:  # not straight into the sun, unless it is low enough to be the picture
            v = v - (.25 if sun[0] > 12 else 0) * (_between(az, sun[1]) < 25)
        at = posts - (x, z)
        d = np.hypot(*at.T)
        for (a, b), r in zip(at[d < 14], d[d < 14]):  # nor with a lamp post down the middle
            v = v - max(1 - r / 16, .3) * 1.2 * (_between(az, math.degrees(math.atan2(a, -b))) < 18)
        if w.look is not None:
            v = v - 2.4 * np.clip((_between(az, w.look) - 20) / 60, 0, 1)
        for i in np.argsort(-v)[:3]:
            rows.append((float(v[i]), x, z, float(az[i]), float(wet[i]), float(np.median(sky[_between(az, az[i]) < WIDE / 2])), f))
    for v, (x, z), yaw, street in _streets(w, reach):
        v = v - .45 * math.hypot(x, z) / reach
        if sun[0] > 0:
            v -= .3 * float(_between(yaw, sun[1]) < 30)
        if w.look is not None:
            v -= 2.4 * float(np.clip((_between(yaw, w.look) - 20) / 60, 0, 1))
        rows.append((float(v), x, z, yaw % 360, 0.0, 12.0, street or ""))
    fronts = w.data["beheld"] = {}  # what is seen whole from there: its top, how many degrees high and wide it is
    own, tops = _home(w) if w.data.get("asked") else [], {}  # (where the top is of the thing one stands before, and how many degrees high and wide it is)
    home = own[0][-1] if own else None
    framed = {}  # (the lens and the pitch for a long low bridge)
    vaults = windowrock.views(w, reach, lambda x, z: _open(w, x, z, by=1.5)) + spine.views(w, reach, lambda x, z: _open(w, x, z, by=1.5)) + fallpeak.views(w, lambda x, z: _open(w, x, z, by=1)) + \
             oldman.views(w, lambda x, z: _open(w, x, z, by=1), _signed(w, 1e4))
    framed |= {(r[1], r[2]): (round(r[-1], 1), round(r[4], 1)) for r in vaults}
    hung = [(*r[:-1], True) for r in vaults] + _springs(w, reach) + [(*r[:-1], r[-1] or "The waterfall") for r in _falls(w, reach, stood)] + _bridges(w, stood, reach, framed) + islet.views(w, lambda x, z: _open(w, x, z, by=1.5), framed) + greatwall.views(w, reach) + megaliths.views(w, reach) + necropolis.views(w, reach) + registan.views(w, reach)  # (the heights know neither a sheet of water, a geyser nor a deck: to them such a picture is all sky)
    gorges, (canal, over_canal) = _gorges(w, stood, reach, houses, framed), waterlane.meant(w)
    for v, x, z, yaw, up, _, name, *down in gorges + _ledge(w, reach) + hung + _sights(w, stood, reach, tops) + own + _keep(w, castle, stood, reach, tops) + _hermits(w, stood, perched, reach, tops) + _thing(w, reach) + _mountain(w, stood, reach):
        if w.look is not None:
            v -= 2.4 * float(np.clip((_between(yaw, w.look) - 20) / 60, 0, 1))
        if canal and name and over_canal(x, z, yaw):
            v += canal * waterlane.by_here(x, z)
        rows.append((v, x, z, yaw, 0.0, up, (name or "The bridge", *down)))
    laned = set()
    for v, x, z, yaw, up, _, name in waterlane.views(w, reach, lambda x, z: _open(w, x, z, by=1.2)):
        laned.add((x, z))
        rows.append((v - (0 if w.look is None else 2.4 * float(np.clip((_between(yaw, w.look) - 20) / 60, 0, 1))), x, z, yaw, 0.0, up, (name,)))
    for v, x, z, yaw, up, _, name in marketview.views(w, reach, lambda x, z: _open(w, x, z, by=1.5)):
        # (what a town is known by goes first where it stands on the square: Brussels' town hall, Delft's church)
        held = any(r[0] > 4.8 and isinstance(r[6], tuple) and (r[1], r[2]) not in laned and math.hypot(r[1] - x, r[2] - z) < 70 for r in rows)
        rows.append((v - .9 * held - (0 if w.look is None else 2.4 * float(np.clip((_between(yaw, w.look) - 20) / 60, 0, 1))), x, z, yaw, 0.0, up, (name,)))
    hung = {(r[1], r[2]) for r in hung} | {(r[1], r[2]) for r in gorges if (r[1], r[2]) in framed}
    rows.sort(key=lambda r: -r[0])
    out, names, sails = [], set(), set()
    for v, x, z, yaw, wet, level, f in rows:
        bar = max((min(o["score"], 7.0) - 1.8 * (math.hypot(o["x"], o["z"]) < 15) for o in out if o["name"] != home), default=v) - 1.6 if out else v
        if v < bar - 1.2:
            break
        if v < bar and ((x, z) not in laned or sails):  # (whoever comes to Utrecht for the Dom is shown the Oudegracht round the corner as well)
            continue
        # (a canal and the church beside it are two pictures, though they are taken a few steps apart: Delft)
        if any(math.hypot(x - o["x"], z - o["z"]) < 90 and _between(yaw, o["yaw"]) < 80 and ((x, z) in laned) == (o["name"] in sails) or math.hypot(x - o["x"], z - o["z"]) < 25 for o in out):
            continue
        road, fall = isinstance(f, str), isinstance(f, tuple)
        if road and sum(o["name"].startswith("Along ") for o in out) == 3:
            continue
        name = f"Along {f or 'the street'}" if road else f[0] if fall else _name(w, yaw, wet, f, float(_village(f, houses)[int(_between(f.az, yaw).argmin())]))
        if castle and not road and not fall and (k := castle(x, z, f))[0] > .3 and _between(yaw, k[1]) < 30 and castle.name not in names:
            name = castle.name
        if name.startswith("Towards ") and not road and not fall and w.look is None:
            name, yaw = _highest(w, f, yaw, name)
        if name in names:
            continue
        names.add(name)
        if (x, z) in laned:
            sails.add(name)
        y, pitch = (decks[x, z] if (x, z) in decks else float(w.height(x, z)[0])) + EYE, float(np.clip(level - 3, -22 if fall and len(f) > 1 else -15, 40) if fall else np.clip(level * .35 - 1, -7, 9))
        if not road and not fall and w.look is None:
            yaw, pitch = _aim(w, float(x), y, float(z), yaw, pitch, f)
            if name.startswith("Over ") and (low := _down(f, houses, yaw)) < 0:  # the town lies in the picture, and not under its lower edge
                pitch = max(min(pitch, low + (6 if known > .5 else 16)), -14.0)  # (on a slope they go on far below the middle one)
            if name == getattr(castle, "name", None):  # what people come for stands in the middle half, on its own feet
                off = (k[1] - yaw + 180) % 360 - 180
                yaw, pitch = (yaw + off - float(np.clip(off, -8, 8))) % 360, min(pitch, k[4] + 16)
        one, against = dict(name=name, x=round(float(x), 2), z=round(float(z), 2), y=round(y, 2), yaw=round(yaw, 1), pitch=round(pitch, 1), score=round(v, 3)), 0.0
        if (x, z) in hung and (x, z) in framed and fall:
            one = dict(one, lens=framed[x, z][0], pitch=framed[x, z][1])
        if (x, z) not in hung:
            tight = waterlane.at_elbow(w, x, z, yaw) + .1 if (x, z) in laned else 1.0
            stands = (lambda X, Z, yaw=yaw, tight=tight: _open(w, X, Z) & np.array([over_canal(*q, yaw) and waterlane.at_elbow(w, *q, yaw) <= tight for q in zip(X, Z)], bool)) if (x, z) in laned else lambda X, Z: _open(w, X, Z)  # (a few steps on, Bourton's river was behind one's back)
            one, against = frame.better(w, one, stands, beside=.4 if fall and (x, z) in tops else .3 if road else 0)
            if (x, z) in laned:  # and the water stays in the picture's lower part
                one = dict(one, pitch=round(max(min(one["pitch"], one.get("lens", 48) / 2 - 11), pitch), 1))
            one, held = frame.forward(w, one), False
            if fall and (w.data.get("overlook") or {}).get("walls") and name == w.data["overlook"]["name"]:  # its walls and towers from end to end, and not the sky over them
                one = dict(one, lens=min(one.get("lens") or 48, float(np.clip(w.data["overlook"].get("wide", 60) / 1.45, 30, 48))))
                held = True
            if fall and (x, z) in tops:  # (another look from the same spot, over the lake, keeps its lens)
                one = frame.whole(one, *tops[x, z])
                fronts[one["x"], one["z"]] = tops[x, z]
            one = frame.past_the_post(w, frame.over_the_fence(w, _to_rail(w, one)), posts, lambda X, Z: _open(w, X, Z, 1.0))
            if not fall and not held:
                one = frame.off_the_wall(w, frame.less_sky(w, frame.over_the_brink(w, one, w.look is None)))
                if name.startswith("Towards ") and w.look is None:
                    one = frame.to_the_tops(w, one)
            if held:  # a town on its hill is broad and low: its highest tower stands a third from the picture's top, not under a sheet of sky
                q = frame.Look(w, (one["x"], one["y"], one["z"]), one["yaw"]).f
                up = float(q.skyline[_between(q.az, one["yaw"]) < min(w.data["overlook"].get("wide", 40) / 2, 25)].max())
                one = dict(one, pitch=round(min(one["pitch"], up - .2 * one.get("lens", 48)), 1))
        if not road and not fall and (high := skyline(w, one)):  # the towers fill the picture, and not the water before them
            lens = float(np.clip(high / .55, 26, 48))
            one = dict(one, lens=round(lens, 1), pitch=round(.24 * lens, 1))
        one = underneath.out_from(w, one, lambda X, Z: _open(w, X, Z, 1.5))
        if any(math.hypot(one["x"] - o["x"], one["z"] - o["z"]) < 25 for o in out):
            continue
        out.append(dict(one, score=round(one["score"] - .6 * min(against, 2), 3)))
        if len(out) == many + 3:
            break
    return sorted(out, key=lambda o: -o["score"])[:many]
