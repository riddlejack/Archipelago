"""Buildings half the world would know from a postcard and no rule comes near: each is laid out by hand from its known measures, in a file of its own.

A row of AT says which building of the map it stands in the place of, where its own plan begins and which way it runs. Its file has
`raise_(M, S, fine)`, which puts it into the kit M: `S.w(u, v)` is u metres along its axis from the middle of its front and v metres to the right of one who
walks in, S.y its ground; `wear(which)`, what its stuffs are; and `ground(which)`, its outline in (u, v). `fine` False is for one seen from a long way off."""

from __future__ import annotations

import importlib
import math
import pkgutil
from dataclasses import replace

import numpy as np
import shapely

FILES = sorted(m.name for m in pkgutil.iter_modules(__path__))

# Each file's ROWS: name; `at` a spot inside the building of the map it stands for; `front` where the middle of its front stands, on the ground; `way` which way one walks in
# there, in degrees from north; `level` where its ground is measured, if not all round it: a spot, or "front"; `gone` spots in other buildings of the map that are a part of it;
# `basin` that a wide pool lies before it, as its file's `pools` tells, and how far out from the water the square is level with it: beyond that steps lead up
AT: list[dict] = [{**row, "by": f} for f in FILES for row in importlib.import_module(f".{f}", __name__).ROWS]


# Where people stand to look at it: u and v on its own plan, what they look at (u, v, metres up), and the lens
SEEN = {
    "Florence Cathedral": (-42, -30, 10, 8, 32, 62), "Florence Baptistery": (-22, 14, 10, 0, 14, 64),
    "Torre di Pisa": (-45, 42, 9, 0, 27, 50), "Cattedrale di Santa Maria Assunta": (-62, 34, 20, 4, 17, 56), "Battistero di San Giovanni": (-45, 30, 17, 0, 24, 60),
    "St Mark's Basilica": (-72, 8, 5, 0, 18, 52), "St Mark's Campanile": (-80, -12, 6, 0, 46, 74), "Doge's Palace": (-20, -60, 20, 0, 13, 60),
    "Siena Cathedral": (-38, 14, 15, 6, 24, 64), "Orvieto Cathedral": (-38, -10, 6, 0, 22, 66), "Palazzo Pubblico": (-62, 10, 0, -12, 32, 66),
    "Trevi Fountain": (-26, 8, 0, 0, 11, 70), "Altare della Patria": (-95, 25, 40, 0, 26, 62), "Castel Sant'Angelo": (-146, 6, 40, 0, 17, 42),
    "Nelson's Column": (-34, 16, 9, 0, 22, 70), "National Gallery": (-72, -20, 10, 6, 12, 62), "Buckingham Palace": (-48, 26, 5, 0, 11, 66),
    "United States Capitol": (-105, 40, 40, 0, 34, 56), "White House": (-70, 10, 10, 0, 9, 46), "Lincoln Memorial": (-62, 14, 15, 0, 6, 52), "Washington Monument": (-160, 20, 8, 0, 80, 62),
    "Procuratie Vecchie": (-24, 20, 0, 2, 7, 60), "Procuratie Nuove": (-36, 30, 0, -8, 10, 60), "Ala Napoleonica": (-48, 10, 0, 0, 9, 56), "Biblioteca Marciana": (-24, -34, 0, -2, 8, 64), "Torre dell'Orologio": (-32, 6, 0, 0, 14, 50),
    "Loggetta del Sansovino": (-17, 8, 5, 0, 4.5, 50), "Column of Saint Mark": (14, -10, 0, 0, 9.5, 64), "Column of Saint Theodore": (-13, 5, 0, 0, 10, 64),
    "Empire State Building": (-24, -170, 40, 0, 143, 78), "Chrysler Building": (333, 52, 33, 47, 124, 60),
    "Hungarian Parliament Building": (188, -34, 62, 0, 36, 74), "Brandenburg Gate": (-52, 6, 0, 0, 11.5, 46), "Reichstag": (-100, -34, 28, 0, 19, 52),
    "Saint Basil's Cathedral": (-42, -36, 20, 0, 28, 60), "Hagia Sophia": (-20, 125, 55, 0, 26, 50), "Golden Temple": (-67, -26, 8, 0, 7, 24),
    "Arc de Triomphe": (-44, -22, 8, -2, 23, 72), "Palais Garnier": (-58, -18, 4, 0, 18, 60), "Louvre Pyramid": (-36, 14, 14, 0, 7, 58),
    "Christ the Redeemer": (-27, 5, 4, 0, 20, 72), "Palais du Louvre": (-98, 30, -60, -66, 14, 66), "India Gate": (-58, 10, 8, 0, 19.5, 50), "Gateway of India": (-42, -16, 6, 0, 11, 56), "Hawa Mahal": (-26, 8, 0, 0, 13, 64),
    "Burj Khalifa": (-230, 398, 0, 0, 325, 74), "Petronas Towers": (296, 352, 0, 0, 185, 58), "Shanghai Tower": (-1433, -400, 0, -275, 232, 41), "Shanghai World Financial Center": (-230, -398, 0, 0, 200, 60),
    "Jin Mao Tower": (-130, -357, 0, 0, 170, 62), "Taipei 101": (357, 130, 0, 0, 205, 66), "One World Trade Center": (-192, 526, 0, 0, 235, 58),
}


FAR = {"One World Trade Center": 700.0, "Burj Khalifa": 800.0, "Shanghai Tower": 1650.0, "Petronas Towers": 450.0}  # whose whole quarter is known by them


def by(lat: float, lon: float, reach: float = 170.0) -> bool:
    """Does the spot lie at one of them?"""
    return any(math.hypot((lat - q[0]) * 111200, (lon - q[1]) * 111320 * math.cos(math.radians(lat))) < reach for m in AT for q in (m["at"], m["front"]))


ROUND = {"Procuratie Vecchie", "Procuratie Nuove", "Ala Napoleonica", "Biblioteca Marciana"}  # that stand round a square, a hundred meters long: a spot in one of them means the square


def views(w, reach: float = 170.0) -> list[dict]:
    """Where to stand before those that the spot lies at, the best known first."""
    out = []
    for m in AT:
        x, z = map(float, w.frame.xz(*m["at"]))
        if m["name"] not in SEEN or math.hypot(x, z) > 1800:
            continue
        S = scheme(w, m, 0.0)
        r = shapely.Polygon([S.w(*q) for q in S.style["outline"]]).distance(shapely.Point(0, 0))
        if r < FAR.get(m["name"], reach):
            u, v, tu, tv, up, lens = SEEN[m["name"]]
            a, b = S.w(tu, tv)
            # there, or a few steps off if a bench, a tree or a wall is in the way
            spots = [S.w(u + d * math.cos(t), v + d * math.sin(t)) for d in (0, 4, 8, 13, 19) for t in np.linspace(0, 2 * math.pi, 1 if not d else 10, endpoint=False)]
            out.append(((r > 0 or m["name"] in ROUND, r > 110, list(SEEN).index(m["name"])), dict(name=m["name"], spots=spots, to=(a, b), up=float(up), lens=float(lens), at=ground_of(w, m), away=r)))
    return [v for _, v in sorted(out, key=lambda q: q[0])]  # (the one typed in, then what a square is known for)


def ground_of(w, m: dict) -> float | None:
    """How high its plan's ground lies, where its row says where to measure that."""
    spot = m.get("level")
    return float(np.ravel(w.height(*(np.array([float(v)]) for v in w.frame.xz(*(m["front"] if spot == "front" else spot)))))[0]) if spot else None


def told(w, poly) -> dict | None:
    if getattr(w, "frame", None) is None:
        return None
    c = poly.centroid
    lat, lon = map(float, w.frame.latlon(c.x, c.y))
    for m in AT:
        if abs(m["at"][0] - lat) < .003 and abs(m["at"][1] - lon) < .004 and poly.buffer(1).contains(shapely.Point(*map(float, w.frame.xz(*m["at"])))):
            return m
    return None


def gone(w, poly) -> bool:
    """Is it a piece of one of them that the map has as a building of its own?"""
    if getattr(w, "frame", None) is None:
        return False
    c = poly.centroid
    lat, lon = map(float, w.frame.latlon(c.x, c.y))
    return any(poly.buffer(.5).contains(shapely.Point(*map(float, w.frame.xz(*q)))) for m in AT if abs(m["at"][0] - lat) < .004 and abs(m["at"][1] - lon) < .005 for q in m.get("gone", ()))


def alone(w, reach: float = 9000.0) -> list[tuple[dict, object, bool]]:
    """Those that the map draws no building for (a statue on its mountain), as buildings."""
    if getattr(w, "frame", None) is None or not hasattr(w.frame, "xz"):
        return []
    out = []
    for m in AT:
        if m.get("alone") and (r := math.hypot(*map(float, w.frame.xz(*m["at"])))) < reach:
            S = scheme(w, m, 0.0)
            out.append(({"id": m["name"], "height": 30.0}, shapely.Polygon([S.w(*q) for q in S.style["outline"]]), r < 1500))
    return out


def under(fr, horns: list) -> list:
    """The summits that the survey from orbit cut short (summits.py), each under the statue that stands on it and not beside: such a survey has a mountain's top a street's width off."""
    out = []
    for q in horns:
        for m in AT:
            x, z = map(float, fr.xz(*m["at"]))
            if m.get("alone") and math.hypot(q.x - x, q.z - z) < 150:
                q = replace(q, x=x, z=z, lift=q.lift + 60, reach=max(q.reach, 240.0))
        out.append(q)
    return out


STEP = (.16, .36)  # metres: how high and how deep the steps down to such a basin are


def basin(fr, m: dict) -> shapely.Polygon:
    """Where the water before one of them lies."""
    a, (x, z) = math.radians(m["way"]), map(float, fr.xz(*m["front"]))
    e = (math.sin(a), -math.cos(a))
    line = importlib.import_module(f".{m['by']}", __name__).pools(m["name"])[0]["line"]
    return shapely.Polygon([(x + u * e[0] - v * e[1], z + u * e[1] + v * e[0]) for u, v in line]).buffer(0)


def basins(w) -> list:
    """The pools that such buildings bring with them: nobody stands in one."""
    if getattr(w, "frame", None) is None or not hasattr(w.frame, "xz"):
        return []
    return [basin(w.frame, m) for m in AT if m.get("basin") and math.hypot(*map(float, w.frame.xz(*m["at"]))) < 1500]


def _dug(fr, h: np.ndarray, grid, m: dict) -> np.ndarray:
    """A pool is level though the square before the building slopes: the ground goes down to it, by steps where it lies higher, and gently up to it where it lies lower."""
    q = basin(fr, m)
    if grid.cell > 2 or not grid.contains(q.centroid.x, q.centroid.y, 40):
        return h
    X, Z = grid.centres()
    near = np.hypot(X - q.centroid.x, Z - q.centroid.y) < 60
    off = shapely.distance(q, shapely.points(X[near], Z[near]))
    was = h[near]
    level, d = float(np.percentile(was[off == 0], 30)), np.maximum(off - m["basin"], 0)
    h = h.copy()
    h[near] = np.where(d > 0, np.clip(was, level - .07 * d, level + STEP[0] / STEP[1] * d - .06), level)
    return h


def dig(w) -> None:
    """The basins' ground, last of all: whatever evens streets and banks earlier takes such a hollow for a fault of the survey."""
    if getattr(w, "frame", None) is None or not hasattr(w.frame, "xz") or not len(w.ground):
        return
    for m in AT:
        if m.get("basin") and math.hypot(*map(float, w.frame.xz(*m["at"]))) < 1500:
            w.ground[0], was = _dug(w.frame, w.ground[0], w.grids[0], m), w.ground[0]
            if (fine := w.data.get("close")) is not None and w.ground[0] is not was:
                X, Z = fine["grid"].centres()
                far = np.hypot(X - (c := basin(w.frame, m).centroid).x, Z - c.y) > 60
                rest = np.clip((np.abs(w.grids[0].sample(w.ground[0] - was, X, Z)) < .02) + far, 0, 1).astype(np.float32)
                for k in ("more", "edge", "bank"):
                    if fine.get(k) is not None:
                        fine[k] = fine[k] * rest


def terrace(fr, h: np.ndarray, grid, horns: list, e0: float = 0.0, wide: float = 27.0) -> np.ndarray:
    """The ground round such a statue made level, as its builders made it."""
    for m in AT:
        if not m.get("alone"):
            continue
        x, z = map(float, fr.xz(*m["at"]))
        top = next((q.top for q in horns if (q.x, q.z) == (x, z)), None)
        if top is None or not grid.contains(x, z):
            continue
        X, Z = grid.centres()
        out = np.clip((np.hypot(X - x, Z - z) - wide) / 9, 0, 1)
        h = np.where(out < 1, (top - e0 - 1.5) * (1 - out) + h * out, h).astype(h.dtype)
    return h


def yard(w, p: dict, poly) -> dict:
    """A house of its precinct that the map knows by its outline alone: `yard` in a row tells how far that reaches, how high they stand, and of what, and round which spot (they were blocks of flats)."""
    if p.get("height") and not p.get("seen_height") or p.get("num_floors") or p.get("parts") or getattr(w, "frame", None) is None or not hasattr(w.frame, "xz"):
        return p
    c = poly.centroid
    for m in AT:
        if "yard" in m and math.hypot(*(a - b for a, b in zip((c.x, c.y), map(float, w.frame.xz(*(m["yard"][4] if len(m["yard"]) > 4 else m["at"])))))) < m["yard"][0]:
            high, colour, of = m["yard"][1:4]
            return {**p, "height": high, "facade_color": colour, "facade_material": of, "roof_shape": "flat", "class": "civic" if p.get("class") in (None, "house", "residential", "apartments") else p["class"]}
    return p


def grounds(w) -> list:
    """What ground those near by stand on."""
    if getattr(w, "frame", None) is None or not hasattr(w.frame, "xz"):
        return []
    if w.data.get("marvels") is None:
        w.data["marvels"] = [shapely.Polygon([S.w(*q) for q in S.style["outline"]]).buffer(1.5) for m in AT if math.hypot(*map(float, w.frame.xz(*m["at"]))) < 3000 for S in [scheme(w, m, 0.0)]]
    return w.data["marvels"]


def holds(w, spot) -> bool:
    """Does one of them stand there? What the map's own dots tell of it, its statues and lions, it has already."""
    return any(g.contains(spot) for g in grounds(w))


def steps(w, q, at: float, out: float) -> list[tuple[np.ndarray, float]]:
    """The steps down to a basin, wherever the land beyond is as high as they are: the edge of each and the height it lies at."""
    found = []
    for k in range(40):
        y = at + STEP[0] * (k + 1)
        ring = q.buffer(out + STEP[1] * k, quad_segs=6).exterior
        p = np.array([ring.interpolate(t).coords[0] for t in np.arange(0, ring.length, .8)])
        beyond = shapely.get_coordinates(shapely.shortest_line(q, shapely.points(p))).reshape(-1, 2, 2)
        way = beyond[:, 1] - beyond[:, 0]
        way /= np.maximum(np.hypot(*way.T), 1e-6)[:, None]
        on = np.all([np.asarray(w.height(*(p + way * d).T)) > y - under for d, under in ((STEP[1], .11), (1.3, .02))], 0)  # the land goes on rising, or is as high as this one
        if not on.any():
            break
        first = int(np.argmin(on)) if not on.all() else 0
        p, on = np.roll(p, -first, 0), np.roll(on, -first)
        if on.all():
            found.append((np.vstack([p, p[:1]]), y))
            continue
        edge = np.flatnonzero(np.diff(np.r_[0, on.astype(int), 0]))
        found += [(p[a:b], y) for a, b in zip(edge[::2], edge[1::2]) if b - a > 6]  # (one shorter than five metres is a wave in the paving and no flight of steps: slabs had lain about on the street)
    return found


def scheme(w, m: dict, at: float):
    from ..gothic import Scheme
    a = math.radians(m["way"])
    out = np.array(importlib.import_module(f".{m['by']}", __name__).ground(m["name"]), float)
    land = steps(w, basin(w.frame, m), at, m["basin"]) if m.get("basin") and hasattr(w, "height") else None
    return Scheme(np.array([float(v) for v in w.frame.xz(*m["front"])]), np.array([math.sin(a), -math.cos(a)]), at, float(out[:, 0].max()), 5.0, 10.0, 15.0, [(float(np.abs(out[:, 1]).max()), 10.0)], None, [],
                  float(np.abs(out[:, 1]).max()), 5.0, square=True, style=dict(front="marvel", name=m["name"], by=m["by"], outline=out, steps=land))


def raise_(S, fine: bool):
    from .. import kit as K
    from .. import soot
    own = importlib.import_module(f".{S.style['by']}", __name__)
    M = K.Kit(own.wear(S.style["name"]))
    M.fine = fine
    own.raise_(M, S, fine)
    if fine:
        soot.lay(M)
    return M


def water(w) -> list[dict]:
    """The water of those that have some, for the page to move (fountains.water says how it is told)."""
    out = []
    for s in w.data.get("sheer") or []:
        S = s.get("scheme") if s["is_"] == "cathedral" and s["near"] else None
        if S is not None and S.style.get("front") == "marvel" and (own := getattr(importlib.import_module(f".{S.style['by']}", __name__), "water", None)):
            out += own(S.style["name"], S)
    return out
