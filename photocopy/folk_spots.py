"""Where in a place people do things, and how many at once: benches, cafe tables, beaches, pitches, paths, fields, shores, temples.

Every place comes off the map or out of the built ground. Nobody is put in a house, in a carriageway, in a tree or, unless they
swim or row, in the water, nor on ground no path or street leads to. Wild country gets as many people as wild country has.
"""

from __future__ import annotations

import math
import re
import traceback
from pathlib import Path
from types import SimpleNamespace

import numpy as np
import shapely
import shapely.affinity
import shapely.ops
from . import nd as ndimage

from . import folk_tables as T
from . import crush, garden, gatherings, geysers, marvels, surface, things
from .surface import ASPHALT, BED, FIELD, PITCH, ROCK, SAND, SNOW

MOST = 250  # spots a world may carry
CORNERS = 24
RIM = 6.0  # metres kept from the edge of the fine ground

FOOD = {"restaurant", "cafe", "coffee_shop", "casual_eatery", "bar", "fast_food_restaurant", "food_court", "brewery", "non_alcoholic_beverage_venue", "smoothie_juice_bar", "winery", "food_and_drink", "food_truck_stand", "lounge", "alcoholic_beverage_venue"}
HOOPS = set("US CA PH CN TW HK MO JP KR LT LV EE RS GR AU PR DO VE AO SN IL TR FJ PW GU MH FM AS".split())  # where a small court with nothing said is for basketball, not football
FAITH = {"muslim_place_of_worship": "mosque", "christian_place_of_worship": "church", "hindu_place_of_worship": "temple", "buddhist_place_of_worship": "temple", "jewish_place_of_worship": "synagogue"}
HOLY = {"mosque": "mosque", "church": "church", "cathedral": "church", "chapel": "church", "temple": "temple", "shrine": "temple", "synagogue": "synagogue", "monastery": "temple"}
# how much of its warm days a country takes at tables on the pavement
TERRACE = {k: v for ks, v in {"FR IT ES GR PT HR MT CY AL ME": 1, "BE NL DE AT CH CZ HU DK SI SK LU AD MC SM RS BG TR IL LB BA MK XK": .75, "PL SE NO FI GB IE EE LV LT RO UA GE AM RU IS BY MD AZ AR UY": .55, "EG MA TN DZ JO PS SY IR": .6, "VN TH MY ID KH LA PH SG MM TW CN KR": .45, "AU NZ BR MX CO PE CL ZA CU PR CR": .5, "US CA JP HK": .28, "AE QA KW BH OM SA": .3}.items() for k in ks.split()}
# who lies in the sun of a country's own people: 1 half of them do, 0 nobody
SUN = {"europe": 1, "north-america": 1, "oceania": 1, "caribbean": .7, "latin-america": .85, "middle-east": .15, "gulf": .05, "east-asia": .25, "south-east-asia": .15, "south-asia": .02, "africa": .2, "inner-asia": .8}


def _yaw(dx, dz):
    return np.arctan2(dx, dz)


class Ground:
    """The near ring as a person on foot finds it, a metre to the cell."""

    def __init__(self, w):
        self.w, self.g = w, w.grids[0]
        g, n = self.g, self.g.n
        self.map = w.data.get("near") or {}
        k = w.data["classes"][0]
        self.k = k = k[::2, ::2] if k.shape[0] == 2 * n else k
        if (crust := geysers.bare(w, n)) is not None:  # (sinter is laid as sand is, but it is no beach)
            self.k = k = np.where(crust & (k == SAND), ROCK, k)
        # houses: as they were built, or as the map draws them
        foot = [(q, 1) for q, _, near in w.data.get("footprints", []) if near] or [(f.geom, 1) for f in self.map.get("building", []) if f.props.get("class") not in ("roof", "carport") and f.props.get("subtype") != "roof"]
        self.houses = [q for q, _ in foot]
        self.built = surface.rasterize([(q.buffer(.5), 1) for q, _ in foot], g, all_touched=True) > 0
        wet = (w.data.get("wet") or {}).get(0)
        self.wet = (wet if wet is not None else np.zeros((n, n), bool)) | (k == BED)
        pools = [(f.geom, 1) for f in self.map.get("water", []) if f.geom.geom_type in ("Polygon", "MultiPolygon") and f.props.get("class") not in ("dock",) and not (wet is not None and f.props.get("subtype") == "ocean")]  # (the sea ends where the ground says it does: the map's coast may run behind the beach)
        fine = surface.rasterize(pools, g) > 0
        for q in marvels.basins(w):  # (the Trevi's)
            fine |= surface.rasterize([(q.buffer(1.2), 1)], g) > 0
        self.wet |= fine
        ice = (w.data.get("ice") or [None])[0]
        self.ice = np.zeros((n, n), bool) if ice is None else ice
        self.sea = (w.data.get("water_sea") or [None])[0]
        roads = [f for f in self.map.get("segment", []) if f.props.get("subtype") == "road" and f.geom.geom_type == "LineString"]
        self.ways = [f for f in roads if f.props.get("class")]
        cars = [f for f in self.ways if f.props["class"] in surface.CARRIAGE and not surface.raised(f)]
        self.cars = cars
        self.road = surface.rasterize([(f.geom.buffer(surface.width_of(f) / 2 + .3), 1) for f in cars], g) > 0
        self.y = w.ground[0]
        gy, gx = np.gradient(ndimage.gaussian_filter(self.y, .8), g.cell)
        self.slope = np.hypot(gx, gy)
        block = np.zeros((n, n), bool)
        t = w.data.get("trees")
        if t is not None and len(t):
            t = t[g.contains(t[:, 0], t[:, 2], 2)]
            r, c = (np.rint(v).astype(int) for v in g.rc(t[:, 0], t[:, 2]))
            block[r, c] = True
        self.trunk = block
        walls = [(f.geom.buffer(.35), 1) for f in self.map.get("infrastructure", []) if f.props.get("subtype") == "barrier" and f.props.get("class") in ("wall", "fence", "hedge", "retaining_wall", "city_wall") and f.geom.geom_type in ("LineString", "MultiLineString")]
        for b in w.data.get("boats") or []:  # drawn up on the hard: nobody stands in one
            if b["ashore"]:
                (x_, _, z_), way_, half = b["at"], np.array(b["way"]), b.get("long", 5.0) / 2
                walls.append((shapely.LineString([(x_ - way_[0] * half, z_ - way_[1] * half), (x_ + way_[0] * half, z_ + way_[1] * half)]).buffer(1.15), 1))
        walls += [(q, 1) for q in garden.planted(w)]  # nor in a flower bed or a hedge
        self.bar = surface.rasterize(walls, g) > 0 if walls else np.zeros((n, n), bool)
        # what can be walked to from a street or a path; where there is neither, whatever joins on to the middle
        free = ~self.built & (~self.wet | self.ice) & (self.slope < .85)
        lab, count = ndimage.label(free)
        way = surface.rasterize([(f.geom.buffer(1.2), 1) for f in roads if not surface.raised(f)], g, all_touched=True) > 0 if roads else np.zeros((n, n), bool)
        self.way = way
        if count:
            hit = np.unique(lab[way & free]) if (way & free).any() else np.array([np.argmax(ndimage.sum_labels(free, lab, np.arange(1, count + 1))) + 1])
            hit = hit[hit > 0]
            self.reach = np.isin(lab, hit)
        else:
            self.reach = free
        self.open = self.reach & ~self.road & ~self.trunk & ~self.bar & (self.slope < .42) & (~self.wet | self.ice)
        x, z = g.centres()
        self.open &= g.contains(x, z, RIM)
        if w.data.get("springs"):
            self.open &= ~geysers.scalding(w, x, z)
        self.x, self.z = x, z
        self.wall, (self.wi, self.wj) = ndimage.distance_transform_edt(~self.built, return_indices=True) if self.built.any() else (np.full((n, n), 999.), np.zeros((2, n, n), int))
        self.off = ndimage.distance_transform_edt(self.open)  # room to every side
        self.box = shapely.box(g.cx - g.half + RIM, g.cz - g.half + RIM, g.cx + g.half - RIM, g.cz + g.half - RIM)
        none = [q.buffer(.6) for q in self.houses] + [f.geom.buffer(surface.width_of(f) / 2 + .3) for f in cars]
        self.none = shapely.unary_union(none) if none else None

    def rc(self, x, z):
        r, c = self.g.rc(x, z)
        n = self.g.n - 1
        return np.clip(np.rint(r).astype(int), 0, n), np.clip(np.rint(c).astype(int), 0, n)

    def ok(self, x, z) -> bool:
        return bool(self.g.contains(x, z, RIM)) and bool(self.open[self.rc(np.asarray(x), np.asarray(z))])

    def step(self, x, z, reach: float = 6, room: float = 0, where=None):
        """The nearest place to stand with some room round it."""
        if not self.g.contains(x, z, RIM):
            return None
        r, c = (int(v) for v in self.rc(np.asarray(x), np.asarray(z)))
        k = int(math.ceil(reach / self.g.cell))
        a, b = slice(max(r - k, 0), r + k + 1), slice(max(c - k, 0), c + k + 1)
        m = self.open[a, b] & (self.off[a, b] >= room)
        if where is not None:
            m = m & where[a, b]
        if not m.any():
            return None
        X, Z = self.x[a, b][m], self.z[a, b][m]
        d = np.hypot(X - x, Z - z)
        i = int(d.argmin())
        if d[i] > reach:
            return None
        return (float(x), float(z)) if d[i] < .75 * self.g.cell and room == 0 else (float(X[i]), float(Z[i]))

    def from_wall(self, x, z):
        """How far the nearest house is and which way it lies from here."""
        r, c = self.rc(np.asarray(x), np.asarray(z))
        i, j = self.wi[r, c], self.wj[r, c]
        return float(self.wall[r, c]), float(self.x[i, j] - x), float(self.z[i, j] - z)

    def outlook(self, x, z, reach: float = 60) -> float:
        """The way one would sit: at open ground or water, back to the wall."""
        a = np.arange(0, 2 * np.pi, np.pi / 8)
        d = np.linspace(2, reach, 24)
        X, Z = x + np.sin(a)[:, None] * d, z + np.cos(a)[:, None] * d
        r, c = self.rc(X, Z)
        shut = self.built[r, c] | (self.y[r, c] - self.y[self.rc(np.asarray(x), np.asarray(z))] > .1 * d + 1)
        clear = np.where(shut.any(1), d[shut.argmax(1)], reach)
        wet = (self.wet[r, c] & ~(np.cumsum(shut, 1) > 0)).mean(1)
        drop = np.clip((self.y[self.rc(np.asarray(x), np.asarray(z))] - self.y[r, c][:, -1]) / 12, 0, 1)
        v = np.convolve(np.tile(clear / reach + 1.4 * wet + .5 * drop, 3), [.25, .5, .25], "same")[16:32]
        return float(a[int(v.argmax())])

    def cut(self, poly):
        """An area without the houses and carriageways in it and what lies past the edge: the largest piece."""
        parts = self.pieces(poly)
        return parts[0] if parts else None

    def pieces(self, poly, least: float = 12) -> list:
        """All of them, the largest first: a park may lie on both sides of a road."""
        q = poly.intersection(self.box)
        if self.none is not None and q.intersects(self.none):
            q = q.difference(self.none)
        q = q if q.is_valid else q.buffer(0)
        return sorted((s for s in getattr(q, "geoms", [q]) if s.geom_type == "Polygon" and s.area > least), key=lambda s: -s.area)

    def walk(self, f):
        """The longest stretch of a way that is on dry ground in the open: not a bridge, a tunnel or a passage through a house."""
        line = f.geom.intersection(self.box) if not surface.raised(f) else shapely.LineString()
        best = shapely.LineString()
        for s in getattr(line, "geoms", [line]):
            if s.geom_type != "LineString" or s.length < 4:
                continue
            t = np.linspace(0, s.length, max(int(s.length / 1.5), 2))
            x, z = shapely.get_coordinates(shapely.line_interpolate_point(s, t)).T
            k = self.rc(x, z)
            ok = np.append(self.reach[k] & (~self.wet[k] | self.ice[k]), False)
            a = 0
            for i in np.flatnonzero(~ok):
                if i - a > 1 and t[i - 1] - t[a] > best.length:
                    best = shapely.ops.substring(s, t[a], t[i - 1])
                a = i + 1
        return best

    def share(self, poly) -> float:
        """How much of an area can be stood on."""
        m = surface.rasterize([(poly, 1)], self.g) > 0
        return float(self.open[m].mean()) if m.any() else 0.

    def patches(self, mask, least: float, most: float = 9e9) -> list:
        """The larger pieces of a mask as outlines."""
        from rasterio.features import shapes
        from rasterio.transform import Affine
        g = self.g
        mask = ndimage.binary_opening(mask, iterations=2)
        t = Affine(g.cell, 0, g.cx - g.half, 0, g.cell, g.cz - g.half)
        out = [shapely.geometry.shape(s) for s, v in shapes(mask.astype(np.uint8), mask=mask, transform=t) if v]
        return sorted((q for q in out if least <= q.area <= most), key=lambda q: -q.area)


def ring(poly) -> list[float]:
    """An outline in at most CORNERS corners, to a decimetre; of a shape in pieces (one cut by a street may come with stray lines), its largest."""
    if poly.geom_type != "Polygon":
        poly = max((q for q in shapely.get_parts(poly) if q.geom_type == "Polygon"), key=lambda q: q.area, default=None)
    if poly is None or poly.is_empty:
        return []
    e = shapely.Polygon(poly.exterior)
    for tol in (.4, .8, 1.5, 3, 5, 8, 13, 20, 35, 60):
        q = e.simplify(tol)
        if q.geom_type == "Polygon" and not q.is_empty and len(q.exterior.coords) - 1 <= CORNERS:
            e = q
            break
    else:
        e = poly.convex_hull.simplify(5)
    xy = np.asarray(e.exterior.coords)[:-1][:CORNERS]
    return [round(float(v), 1) for v in xy[:, :2].ravel()]


def way(line, corners: int = 40) -> list[float]:
    for tol in (.3, .8, 1.5, 3, 6, 12):
        q = line.simplify(tol)
        if len(q.coords) <= corners:
            break
    return [round(float(v), 1) for v in np.asarray(q.coords)[:corners, :2].ravel()]


class Spots:
    """The list as it grows, each with how much it would be missed."""

    def __init__(self, land: Ground):
        self.land, self.all = land, []

    def put(self, do: str, n: float, clock: str, weight: float = 1, **k):
        if n < .06:
            return
        for name in ("at", "area", "line"):
            if k.get(name) is not None and not len(k[name]):
                return
        at = k.pop("at", None)
        if at is not None:
            at = [q for q in np.round(np.array(at, float), 2).tolist() if k.get("road") or self.land.ok(q[0], q[1])]
            if not at:
                return
            n = n if do in ("perform", "talk", "steps", "terrace") else min(n, len(at) * (3 if k.get("road") else 1))  # a ring gathers round whoever performs, and a company round each point where some talk
        elif k.get("area") and do not in ("swim", "wade", "paddle", "surf") and self.land.share(shapely.Polygon(np.reshape(k["area"], (-1, 2)))) < .4:
            return  # built over, walled off or on a cliff
        s = dict(do=do, n=round(float(min(n, 1200)), 2 if n < 3 else 1 if n < 20 else 0), hours=clock)
        if at is not None:
            # points stand on open ground of their own, not on one another
            s["at"] = [v for q in at for v in q]
            where = np.array(at)[:, :2].mean(0)
        else:
            q = k.get("area") or k.get("line")
            where = np.array(q).reshape(-1, 2).mean(0)
        s.update({a: b for a, b in k.items() if b})
        d = float(np.hypot(where[0], where[1]))
        self.all.append((weight * math.sqrt(max(n, .05)) / (1 + d / 260), s))

    def best(self) -> list[dict]:
        self.all.sort(key=lambda t: -t[0])
        return [s for _, s in self.all[:MOST]]


def _merge(points: list, cell: float = 150) -> list[list]:
    """Things of a kind that stand near one another, as one spot."""
    out = {}
    for q in points:
        out.setdefault((round(q[0] / cell), round(q[1] / cell)), []).append(q)
    return list(out.values())


def tried(w, what: str, f, *a):
    """What f gives, or nothing where it fails: the others in the place stay, and both the log and the receipt say who is missing."""
    try:
        return f(*a)
    except Exception as e:
        at = traceback.extract_tb(e.__traceback__)[-1]
        why = f"{type(e).__name__}: {e} ({Path(at.filename).name}:{at.lineno})"
        print(f"PEOPLE MISSING, {what}: {why}", flush=True)
        w.note("people", "invented", "", f"some are missing, {what}: {why}")
        return None


def willing(p, a) -> tuple[float, float]:
    """How many of those who would be out on the best of days are out at all in this weather, and how many of those who would sit about do."""
    from .folk import ease, idle
    dry = float(np.interp(a.wet, [0, .15, .6, 2, 6], [1, .7, .35, .12, .04]))
    if a.snow and a.wet:
        dry = float(np.interp(a.wet, [0, .5, 2], [1, .7, .4]))
    return float(ease(p, a).max()) * dry * float(np.interp(a.wind, [0, 9, 14, 20], [1, 1, .6, .2])), float(idle(p, a).max()) * dry * float(np.interp(a.wind, [0, 5, 9, 14], [1, 1, .55, .1]))


def find(w, p, a, clock: dict, kin: list, land: Ground | None = None) -> list[dict]:
    if not w.data.get("classes") or not w.grids:
        return []
    L = land or Ground(w)
    S = Spots(L)
    p.rng = np.random.default_rng(int(abs(p.lat) * 1e4) * 7 + int(abs(p.lon) * 1e4))
    p.out, p.sit = willing(p, a)
    p.off_work = (1.6 if p.rest else 1) * (1.25 if p.feast else 1)
    # people to a hectare of a good open place on a usual day: a village green to Hyde Park
    p.thick = float(np.interp(p.full, [0, .3, .6, 1], [.15, 1.2, 4, 11])) * float(np.interp(p.close, [0, .3, 1, 4], [.55, .8, 1, 1.7])) * (1.5 if p.part in ("south-asia", "east-asia", "africa", "south-east-asia") else 1)
    p.foreign = next((k["id"] for k in kin if k["id"].startswith("visitor") and k["look"] in ("west", "isles", "nordic", "slav")), None)
    p.locals_away = p.crowd
    p.clock = clock
    P = places(L)
    for f in (benches, waits, tables, worship, bathers, beaches, parks, grounds, squares, trails, runs, shores, harbours, sights, in_the_road, treads, terraces, parapets, rails, served, stalls, fields, slopes, camps, herds, audience):
        tried(w, f.__name__, f, L, S, p, a, P)  # one odd outline on the map must not cost the rest
    p.throngs = tried(w, "gatherings", gatherings.find, w, L, p) or []
    return S.best()


WARMTHS = (-10, 0, 10, 20, 30)  # what the warmest hour of a day feels like; viewer/src/folk.ts has the same


def other_days(w, p, a, clock: dict, kin: list, spots: list[dict]) -> list[dict]:
    """The same spots with how many each would have on a dry, calm day of every WARMTHS, at the time of year when that is usual (`by`), and after them those that only other days have:
    nobody lies on a beach in January, but whoever turns the world to July should find them there."""
    if not w.data.get("classes") or not w.grids:
        return spots
    m, land, said = a.month, Ground(w), list(w.receipt)
    high = np.asarray(m["warm"]) + .5 * np.asarray(m["swing"])
    out = [{**s, "by": [0.] * len(WARMTHS)} for s in spots]
    where = [_middle(s) for s in out]
    alike: dict[tuple, list[int]] = {}
    for i, s in enumerate(out):
        alike.setdefault(_sort(s), []).append(i)
    for k, warmth in enumerate(WARMTHS):
        near = [abs(high[i] - warmth) + .3 * min((i + 1 - p.month) % 12, (p.month - i - 1) % 12) for i in range(12)]
        month = int(np.argmin(near)) + 1
        white = warmth < 2 and bool(a.lies or m["warm"][month - 1] < 2)
        then = SimpleNamespace(**{**vars(a), "feels": a.feels - a.feels.max() + warmth, "temp": a.temp - a.feels.max() + warmth, "warm": float(m["warm"][month - 1]), "wet": 0., "wind": min(a.wind, 4.), "sun": max(a.sun, .5), "snow": white, "lies": white})
        found = tried(w, f"a day of {warmth} degrees", find, w, SimpleNamespace(**{**vars(p), "month": month, "throngs": [], "again": True}), then, clock, kin, land) or []
        w.receipt[:] = said  # (what there is to say was said of the day itself)
        had = set()
        for s in found:
            at = _middle(s)
            near_by = [(float(np.hypot(*(where[i] - at))), i) for i in alike.get(_sort(s), []) if i not in had]
            d, i = min(near_by, default=(1e9, -1))
            if d > 25:
                i = len(out)
                out.append({**s, "n": 0, "by": [0.] * len(WARMTHS)})
                where.append(at)
                alike.setdefault(_sort(s), []).append(i)
            had.add(i)
            out[i]["by"][k] = s["n"]
    more = sorted(out[len(spots):], key=lambda s: -max(s["by"]))
    return out[:len(spots)] + more[:MOST // 2]


def _sort(s: dict) -> tuple:
    return tuple(s.get(k) for k in ("do", "hours", "kin", "wear", "sport", "name")) + ("at" in s,)


def _middle(s: dict) -> np.ndarray:
    return np.array(s["at"]).reshape(-1, 3)[:, :2].mean(0) if "at" in s else np.array(s.get("area") or s["line"]).reshape(-1, 2).mean(0)


def places(L: Ground) -> dict[str, list]:
    out: dict[str, list] = {}
    for f in L.map.get("place", []):
        if f.geom.geom_type == "Point" and f.props.get("operating_status") in (None, "open") and (f.props.get("confidence") or 1) > .5 and L.g.contains(f.geom.x, f.geom.y, RIM):
            out.setdefault(f.props.get("basic_category") or "", []).append(f)
    return out


def _points(L: Ground, *classes):
    return [f for f in L.map.get("infrastructure", []) if f.props.get("class") in classes]


def _areas(L: Ground, *classes, of=("land_use",)):
    return [f for t in of for f in L.map.get(t, []) if (f.props.get("class") or f.props.get("subtype")) in classes and f.geom.geom_type in ("Polygon", "MultiPolygon")]


# ------------------------------------------------------------------------------------------------ sitting, waiting, eating

def benches(L, S, p, a, P):
    seats = []
    for f in _points(L, "bench", "picnic_table"):
        c = f.geom.centroid
        q = L.step(c.x, c.y, 2.5)
        if q is None:
            continue
        d, dx, dz = L.from_wall(*q)
        if f.geom.geom_type == "LineString":  # drawn as long as it is: one sits across it
            (x0, z0), (x1, z1) = f.geom.coords[0][:2], f.geom.coords[-1][:2]
            yaw = _yaw(z1 - z0, x0 - x1)
            if abs((L.outlook(*q) - yaw + np.pi) % (2 * np.pi) - np.pi) > np.pi / 2:
                yaw += np.pi
        elif d < 5:
            yaw = _yaw(-dx, -dz)
        else:
            yaw = L.outlook(*q)
        seats.append((q[0], q[1], float((yaw + np.pi) % (2 * np.pi) - np.pi)))
    for some in _merge(seats):
        some = sorted(some, key=lambda q: q[0] ** 2 + q[1] ** 2)[:40]
        S.put("bench", len(some) * .62 * p.sit * min(.12 + .5 * p.full + .7 * p.strangers, 1.1) * p.off_work, "leisure", 1.2, at=some)


def waits(L, S, p, a, P):
    """At bus stops, in a loose row along the kerb."""
    for f in _points(L, "bus_stop"):
        if f.geom.geom_type != "Point":
            continue
        n = np.interp(p.town, [0, .3, .7, 1], [.1, .4, 1.6, 3]) * (1.6 if p.part in ("south-asia", "africa", "latin-america", "south-east-asia") else 1) * (.6 if p.rest else 1) * min(p.crowd, 1.2)
        q = L.step(f.geom.x, f.geom.y, 7)
        if q is None:
            continue
        near = [s for s in L.cars if s.geom.distance(f.geom) < 14]
        if not near:
            continue
        s = min(near, key=lambda s: s.geom.distance(f.geom)).geom
        t = s.project(shapely.Point(q))
        c, u, v = s.interpolate(t), s.interpolate(max(t - 1, 0)), s.interpolate(t + 1)
        ln = math.hypot(v.x - u.x, v.y - u.y) or 1
        dx, dz = (v.x - u.x) / ln, (v.y - u.y) / ln
        face = float(_yaw(c.x - q[0], c.y - q[1]))
        row = []
        for i in range(int(min(math.ceil(n * 1.5), 8))):
            o = (i - 1.5) * .95 + p.rng.uniform(-.2, .2)
            x, z = q[0] + dx * o, q[1] + dz * o
            if L.ok(x, z):
                row.append((x, z, face + p.rng.uniform(-.7, .7)))
        if row:
            S.put("wait", min(n, len(row)), "bus", .8, at=row, name=f.name)


def _fronts(L, P) -> list[tuple]:
    """Where places to eat and drink open on the street: name, kind, the middle of the front and the way out of it."""
    given = L.w.data.get("shopfronts")
    if given:
        return [(n, k, x, z, u, v) for n, k, x, z, u, v in given if k in (0, 1, 2)]
    out = []
    for c in FOOD & set(P):
        for f in P[c]:
            q = L.step(f.geom.x, f.geom.y, 16)
            if q is None:
                continue
            d, dx, dz = L.from_wall(*q)
            if d > 7:
                continue
            s = math.hypot(dx, dz) or 1
            out.append((f.name, {"cafe": 1, "coffee_shop": 1, "smoothie_juice_bar": 1, "bar": 2, "brewery": 2, "lounge": 2}.get(c, 0), q[0] + dx, q[1] + dz, -dx / s, -dz / s))
    return out


def tables(L, S, p, a, P):
    """Tables outside, against the wall they belong to, where the pavement leaves room to pass. Chairs come in twos that face
    each other across a table sixty centimetres wide."""
    want = TERRACE.get(p.cc, .3) * (1.2 if p.strangers > .4 else 1) * p.sit
    if want < .08:
        return
    taken: list[tuple[float, float]] = []
    fronts = sorted(_fronts(L, P), key=lambda f: f[2] ** 2 + f[3] ** 2)
    made = 0
    for name, kind, x, z, u, v in fronts:
        if made >= 60 or p.rng.random() > min(want * (1.25, 1.6, 1.1)[kind], .92):
            continue
        # out from the wall there must be room for a table and for somebody to walk by
        first = next((d for d in np.arange(.5, 3, .25) if L.ok(x + u * d, z + v * d)), None)
        if first is None:
            continue
        x, z, room = x + u * max(first - .7, 0), z + v * max(first - .7, 0), 0  # steps, a plinth
        for d in np.arange(.9, 5, .5):
            if not L.ok(x + u * d, z + v * d):
                break
            room = d
        if room < 2.4 or any(math.hypot(x - s, z - t) < 4.5 for s, t in taken):
            continue
        rows = 2 if room > 4.4 and p.town > .4 else 1
        at = []
        for r in range(rows):
            for i in range(int(p.rng.integers(2, 5))):
                o = (i - 1.5) * 1.75 + p.rng.uniform(-.1, .1)
                cx, cz = x + u * (1.05 + 1.7 * r) - v * o, z + v * (1.05 + 1.7 * r) + u * o
                pair = [(cx - v * .62 * s, cz + u * .62 * s, float(_yaw(v * s, -u * s))) for s in (-1, 1)]
                if all(L.ok(q[0], q[1]) for q in pair) and L.wall[L.rc(np.asarray(cx), np.asarray(cz))] < 6:
                    at += pair
        if len(at) < 2:
            continue
        taken.append((x, z))
        made += 1
        busy = .72 * p.sit * (.55 + .45 * min(p.busy, 1.3)) * (1.15 if p.rest else 1) * min(p.crowd, 1.3)
        S.put("cafe", len(at) * min(busy, .95), "night" if kind == 2 and p.town > .5 else "meals", 1.15, at=at, name=name)


# ------------------------------------------------------------------------------------------------ faith

def worship(L, S, p, a, P):
    """At the doors of places of worship and round them, by the hours their own faith keeps."""
    doors = [(FAITH[c], f.name, f.geom.x, f.geom.y, 0.) for c in FAITH if c in P for f in P[c]]
    for c in ("place_of_worship", "religious_landmark"):
        for f in P.get(c, []):
            doors.append((_faith(f.name, p), f.name, f.geom.x, f.geom.y, 0.))
    for f in L.map.get("building", []):
        c = f.props.get("class")
        if c in HOLY and L.g.contains(f.geom.centroid.x, f.geom.centroid.y, 20):
            q = f.geom.centroid
            kind = HOLY[c]
            if c == "monastery" and p.part in ("europe", "latin-america", "africa", "middle-east"):
                kind = "church"
            doors.append((kind, f.name, q.x, q.y, f.geom.area))
    holy = [(f.name, f.geom) for f in L.map.get("building", []) if L.g.contains(f.geom.centroid.x, f.geom.centroid.y, 40) and (HOLY.get(f.props.get("class")) == "temple" or any(k in (f.name or "").lower() for k in ("stupa", "monastery", "temple", "gompa")))]
    _kora(L, S, p, a, holy)
    seen: list[tuple[float, float]] = []
    doors.sort(key=lambda d: -d[4])
    done = 0
    for kind, name, x, z, size in doors:
        if any(math.hypot(x - s, z - t) < 38 for s, t in seen) or done >= 22:
            continue
        # the open ground before the door: the roomiest close to the house
        best = L.step(x, z, 45, 2.6) or L.step(x, z, 30, 1.2)
        if best is None:
            continue
        seen.append((x, z))
        done += 1
        big = float(np.interp(size, [0, 150, 800, 3000], [.8, .7, 1.3, 2.4])) * float(np.interp(p.town, [0, .3, 1], [.25, .6, 1.3]))
        # how much of the country goes at all
        devout = {"mosque": 1.6 if p.pious else .8, "church": {"africa": 1.6, "latin-america": 1.1, "caribbean": 1.3, "north-america": .7, "europe": .4, "oceania": .4, "south-east-asia": 1.3}.get(p.part, .6), "temple": {"south-asia": 1.7, "south-east-asia": 1.2, "east-asia": .7}.get(p.part, .7), "synagogue": .8}[kind]
        great = {"mosque": 3.4 if p.week == 5 or p.feast else 1, "church": 3. if p.week == 0 or p.feast else .3, "temple": 1.5 if p.feast else 1, "synagogue": 2 if p.week == 6 else 1}[kind]
        n = 5 * big * devout * great * p.out
        ring_ = _circles(L, p, best, int(np.clip(math.ceil(n * 1.2), 2, 28)))
        S.put("talk", min(n, len(ring_)), kind, 1.2, at=ring_, name=name)
        pray = {"temple": 1.4 if p.part in ("south-asia", "south-east-asia") or p.rc == "CN-XZ" else .5, "mosque": 0, "church": 0, "synagogue": 0}[kind]
        if pray:
            face = []
            for i in range(9):
                o = p.rng.uniform(-4.5, 4.5, 2)
                q = (best[0] + o[0], best[1] + o[1])
                if L.ok(*q):
                    d, dx, dz = L.from_wall(*q)
                    face.append((*q, float(_yaw(dx, dz) if d < 25 else _yaw(x - q[0], z - q[1]))))
            S.put("pray", min(pray * n * .5, len(face)), kind, 1.2, at=face, name=name)


GHAT = re.compile(r"\b(dashas\w+|asth?i|assi|har ki pauri|ram|vishram|triveni|sangam|main|aarti|arti)\b", re.I)  # where most go down to the water
PYRE = re.compile(r"\b(burning|cremation|smashan|shamshan|manikarnika|harish?chandra|arya)\b", re.I)  # where the dead are burned, and nobody bathes for the day


def bathers(L, S, p, a, P):
    """On the steps of a holy river: people in to the waist, facing the sun, those who sit above them, and boats that come to look."""
    if p.cc not in ("IN", "NP") or not L.wet.any():
        return
    named = [f for t in ("place", "land_use", "infrastructure", "segment", "building") for f in L.map.get(t, []) if re.search(r"\bghat$", (f.name or "").lower().split(" (")[0])]
    if not named:
        return
    river = ndimage.distance_transform_edt(L.wet) * L.g.cell
    shore = ndimage.distance_transform_edt(~L.wet) * L.g.cell
    faith = len(P.get("hindu_place_of_worship", []))
    busy = float(np.interp(p.town, [0, .5, 1], [.3, .8, 1.6])) * p.crowd * (1.5 if p.feast else 1)
    mild = float(np.interp(a.feels.max(), [12, 24], [.4, 1]))
    seen: list = []
    for f in sorted(named, key=lambda f: (not GHAT.search(f.name), f.geom.centroid.x ** 2 + f.geom.centroid.y ** 2)):
        c = f.geom.centroid
        if not L.g.contains(c.x, c.y, 30) or shore[L.rc(np.asarray(c.x), np.asarray(c.y))] > 110 or any(math.hypot(c.x - x, c.y - z) < 60 for x, z in seen) or len(seen) > 11:
            continue
        near = np.hypot(L.x - c.x, L.z - c.y) < 75
        q = L.patches(L.wet & near & (river < 9) & (river > .6), 60)
        if not q:
            continue
        seen.append((c.x, c.y))
        main, pyre = GHAT.search(f.name), PYRE.search(f.name)
        n = (2 + min(faith, 20) * .35) * busy * (2.6 if main else p.rng.uniform(.5, 1.5))
        if not pyre:
            S.put("wade", min(n * mild, 60), "temple", 2, area=ring(q[0]), kin="local", name=f.name)
        # one above another on the steps, looking over the water; at the great ones hundreds come for the lamps at nightfall
        at = _scatter(L, p, near & (shore > 2) & (shore < (26 if main else 14)), 110 if main else 22, lambda x, z: _toward(L, L.wet, x, z), 1.15)
        k = min(len(at) // 4, 16)
        S.put("look", min(n * .35, k), "temple", 1.4, at=at[:k], name=f.name)
        few = k + (24 if main else 99)
        S.put("sit", n * .8, "temple", 1.6, at=at[k:few], name=f.name)
        if main:
            S.put("sit", len(at[few:]) * min(busy / 1.6, 1), "dusk", 2, at=at[few:], name=f.name)
    big = L.patches(L.wet & (river > 14), 20000)
    if big and seen:
        ends = np.array(seen)
        spine = _trace(L, (np.abs(river - 38) < 2.5) & (np.min([np.hypot(L.x - x, L.z - z) for x, z in ends], 0) < 200))  # close by the steps, which is what they are rowed out to see
        if spine is not None and spine.length > 120:
            S.put("row", min(6 + 40 * p.strangers + 14 * p.town, 48), "temple", 1.5, line=way(spine))


def _scatter(L, p, mask, most: int, face, gap: float) -> list:
    """Places here and there in a mask, no two closer than so much, each facing where `face` says."""
    r, k = np.nonzero(L.open & mask)
    at: list = []
    for i in p.rng.permutation(len(r))[:most * 8]:
        x, z = float(L.x[r[i], k[i]]) + p.rng.uniform(-.4, .4), float(L.z[r[i], k[i]]) + p.rng.uniform(-.4, .4)
        if L.ok(x, z) and all(math.hypot(x - t[0], z - t[1]) > gap for t in at):
            at.append((x, z, float(_yaw(*face(x, z)))))
            if len(at) >= most:
                break
    return at


def _kora(L, S, p, a, holy: list):
    """Round a Tibetan temple or a stupa people walk, with the sun, from before dawn."""
    if p.rc not in ("CN-XZ", "CN-QH", "IN-LA", "IN-SK") and p.cc != "BT" and not (p.cc == "NP" and any("stupa" in (n or "").lower() for n, _ in holy)):
        return
    best = [g for n, g in holy if g.geom_type == "Polygon" and (p.cc != "NP" or "stupa" in (n or "").lower())]
    streets = list(shapely.get_parts(shapely.polygonize([shapely.unary_union([f.geom for f in L.ways if f.props["class"] != "service"])]))) if L.ways else []
    for i, g in enumerate(sorted(best, key=lambda g: -g.area)[:2]):
        # close round it where the ground is open, else by the streets that go round the block it stands in
        block = shapely.unary_union([q for q in streets if q.intersection(g).area > 5]) if i == 0 else shapely.Point()
        for q in (*(g.convex_hull.buffer(out) for out in (9, 14, 6, 20, 30)), block):
            if q.geom_type != "Polygon" or q.exterior.length > 1400:
                continue
            e = np.asarray(q.exterior.segmentize(3).coords)[:, :2]
            e = e if shapely.Polygon(e).exterior.is_ccw else e[::-1]  # z runs south, so this is clockwise on the ground
            k = L.rc(e[:, 0], e[:, 1])
            if L.g.contains(e[:, 0], e[:, 1], RIM).all() and (L.reach[k] & ~L.wet[k]).mean() > (.8 if q is block else .93):
                S.put("promenade", q.exterior.length * .35 * (.25 + .75 * p.town) * p.out, "temple", 1.8, line=way(shapely.LineString(e)), kin="local")
                break


def _faith(name, p) -> str:
    n = (name or "").lower()
    for k, words in {"mosque": "mosque masjid mosqu cami islam", "church": "church iglesia église chiesa kirche cathedral chapel basilica saint st. parish", "synagogue": "synagogue beit chabad", "temple": "temple mandir wat pagoda shrine gompa stupa vihar monastery"}.items():
        if any(q in n for q in words.split()):
            return k
    return "mosque" if p.pious else "temple" if p.part in ("south-asia", "south-east-asia", "east-asia") else "church"


def _circles(L, p, at, n: int, reach: float = 8) -> list:
    """People standing in twos to fours, facing one another."""
    out, tries = [], 0
    while len(out) < n and tries < 60:
        tries += 1
        c = np.array(at) + p.rng.normal(0, reach * .45 * (1 + tries / 60), 2)
        k = int(p.rng.choice([2, 2, 3, 3, 4]))
        r = .42 + .12 * k
        a0 = p.rng.uniform(0, 2 * np.pi)
        some = []
        for i in range(k):
            t = a0 + 2 * np.pi * i / k + p.rng.uniform(-.15, .15)
            x, z = c[0] + math.sin(t) * r, c[1] + math.cos(t) * r
            some.append((float(x), float(z), float((t + np.pi + np.pi) % (2 * np.pi) - np.pi)))
        if all(L.ok(q[0], q[1]) for q in some) and all(math.hypot(c[0] - q[0], c[1] - q[1]) > 1.6 for q in out):
            out += some
    return out


# ------------------------------------------------------------------------------------------------ the shore

def _surf(p, L) -> float:
    """How good the waves are likely to be: nothing in closed seas, best where an ocean comes in."""
    if L.sea is None or not L.sea.any():
        return 0.
    la, lo = p.lat, p.lon
    closed = (30 < la < 46 and -5 < lo < 42) or (53 < la < 66 and 9.5 < lo < 31) or (12 < la < 30 and 32 < lo < 44) or (23 < la < 31 and 47 < lo < 57) or (40 < la < 47 and 27 < lo < 42) or (51 < la < 56 and 2 < lo < 9) or (-3 < la < 24 and 98 < lo < 105) or (18 < la < 31 and -98 < lo < -82) or (51 < la < 60 and -86 < lo < -77)
    if closed:
        return .05 if 30 < la < 46 and lo < 36 or 51 < la < 56 else 0.
    return {"AU": 1, "NZ": .8, "ZA": .8, "BR": .8, "PT": 1, "ES": .7, "FR": .8, "ID": .8, "LK": .7, "PE": .8, "CR": .9, "US": .75, "IE": .6, "GB": .4, "MA": .7, "JP": .6, "CL": .6, "EC": .6, "MX": .5, "SN": .5, "IS": .06, "NO": .1, "NI": .7, "SV": .8, "PA": .6, "PH": .4, "TW": .4, "IN": .06, "AR": .5, "UY": .5, "DO": .4, "BB": .6, "PF": .7, "FJ": .5, "MV": .4, "NA": .15, "GH": .15}.get(p.cc, .12)


def _bathing(p, a) -> tuple[float, float]:
    """How many of those on a warm beach are in the water, by the air and by the sea, which follows the air a month behind."""
    m = a.month["warm"]
    sea = max(.55 * m[p.month - 1] + .45 * m[p.month - 2] + (2 if p.month in (9, 10, 11) and p.lat > 0 else 0), 1)
    return float(np.interp(a.feels.max(), [17, 21, 26, 30], [0, .12, .7, 1])) * float(np.interp(sea, [13, 16, 19, 23], [.08, .35, .75, 1])), sea


def beaches(L, S, p, a, P):
    near_sea = L.wet & ~L.ice
    sands = [f.geom for f in _areas(L, "beach", of=("land", "land_use"))]
    names = [f.name for f in _areas(L, "beach", of=("land", "land_use"))]
    if not sands and near_sea.any() and L.sea is not None:  # sand by the sea that nobody drew as a beach
        d = ndimage.distance_transform_edt(~L.sea)
        sands = L.patches((L.k == SAND) & (d < 70) & L.open, 700)[:3]
        names = [None] * len(sands)
    if not sands:
        return
    if not near_sea.any():
        return
    warm = float(np.interp(a.feels.max() + float(np.clip((14 - a.usual) * .35, 0, 3)), [17, 21, 25, 29, 38, 42], [0, .15, .6, 1, 1, .5])) * p.sit
    bathe, sea = _bathing(p, a)
    own = SUN.get(p.part, .5) * (0.35 if p.pious else 1)
    lie = p.strangers * T.HOME.get(p.rc, T.HOME.get(p.cc, 50)) / 100 * own + p.strangers * (1 - T.HOME.get(p.rc, T.HOME.get(p.cc, 50)) / 100) * .85 + (1 - p.strangers) * own
    only = p.foreign if own < .12 else None
    todo = sorted(zip(sands, names), key=lambda t: -t[0].area)[:4]
    dw = ndimage.distance_transform_edt(~near_sea) * L.g.cell
    for q, name in todo:
        q = L.cut(q.buffer(0) if not q.is_valid else q)
        if q is None or q.area < 250 or not _bathable(L, q, p.town):
            continue
        if surface.rasterize([(q.buffer(12), 1)], L.g).astype(bool)[near_sea].sum() < 30:
            continue
        inner = L.cut(q.buffer(-2)) or q
        A = min(q.area, 60000)
        # a town's own beach on a hot day off holds one to every eight square metres; one with no town, a couple to a football pitch
        thick = float(np.interp(p.town, [0, .3, .6, 1], [.0009, .006, .02, .055])) * (1 + 2.2 * p.strangers) * (1.5 if p.rest else .8) * p.crowd ** .5 * (1.4 if p.month in ((7, 8) if p.lat > 0 else (12, 1, 2)) else 1)
        full = min(A * min(thick, .13), 2000)
        # towels crowd toward the water, and what is behind them is for latecomers
        # (at low water the sea may lie far out over wet sand: then they lie nearest to it on the dry, and not all on the one spit that reaches it)
        dry = (surface.rasterize([(inner, 1)], L.g) > 0) & (dw > 5)
        front = L.patches(dry & (dw < max(32, float(np.quantile(dw[dry], .4)) if dry.any() else 0)), 200)
        lying = full * warm * lie * .62
        if front and front[0].area < .8 * inner.area:
            share = max(.72, min(front[0].area / inner.area * 1.5, 1))
            S.put("sunbathe", lying * share, "beach", 1.8, area=ring(front[0]), wear="beach", kin=only, name=name)
            lying *= 1 - share
        S.put("sunbathe", lying, "beach", 1.6, area=ring(inner), wear="beach", kin=only, name=name)
        S.put("play", full * warm * .07 * (1 if own > .1 else 1.6), "beach", 1, area=ring(inner), wear="beach" if own > .3 else None, name=name)
        if p.part not in ("gulf",) and p.town > .2:
            S.put("football", min(full * warm * .05, 24), "beach", 1, area=ring(inner), wear="beach" if own > .3 else None)
        # clothed: walking, sitting on the sand, looking at the sea, which is what most of the world comes for
        sitters = full * p.sit * (1 - .75 * lie * warm) * .55
        S.put("picnic", sitters, "beach", 1.1, area=ring(inner), name=name)
        # the wet sand along the edge is where one walks
        edge = _along(L, q, dw, 3.5)
        stroll = (.4 + full * .10) * p.out * float(np.interp(p.town, [0, .5], [.25, 1]))
        if edge is not None:
            bare = warm * .7 if own > .3 else 0.  # in what they lie in
            S.put("promenade", stroll * bare, "beach", 1.2, line=way(edge), wear="beach", name=name)
            S.put("promenade", stroll * (1 - bare), "leisure", 1.2, line=way(edge), name=name)
            if T.JOGGING.get(p.cc, .1) > .5 and p.town > .3:
                S.put("jog", min(.25 + p.thick * .06, 3) * p.out, "jog", .8, line=way(edge), wear="sport")
        water = _water(L, q, dw, near_sea, 34)
        if water is not None:
            S.put("swim", min(full * .26, 320) * bathe * (.35 + .65 * max(lie, .3)), "beach", 1.5, area=ring(water), wear="beach" if own > .1 else None, name=name)
            # most go no further than their knees, and children least of all
            shallow = _water(L, q, dw, near_sea, 9)
            S.put("wade", min(full * float(np.interp(a.feels.max(), [16, 22, 27], [.02, .4, 1])) * .11 * float(np.interp(sea, [10, 16, 20], [.1, .5, 1])), 90), "beach", 1.4, area=ring(shallow or water), wear="beach" if own > .3 and warm > .4 else None, name=name)
            # boards and kayaks are for hire where people have money for it: a handful, however full the sand is
            keen = max(p.strangers, .8 if p.part in ("europe", "north-america", "oceania") else .15)
            S.put("paddle", min(full * bathe * .012, 9) * keen, "beach", 1, area=ring(_water(L, q, dw, near_sea, 80) or water), wear="beach" if own > .3 else None, name=name)
        s = _surf(p, L)
        far = _water(L, q, dw, near_sea, 110)
        if s and far is not None:
            n = 14 * s * float(np.interp(p.town, [0, .4, 1], [.12, .5, 1])) * min(q.area / 8000, 1.6) * (1.35 if p.rest else .8) * float(np.interp(sea, [2, 10, 16], [.12, .55, 1])) * float(np.interp(a.wind, [0, 9, 15], [1, 1, .3]))
            S.put("surf", n, "surf", 1.6, area=ring(far.difference(water).buffer(0) if water is not None and far.difference(water).geom_type == "Polygon" else far), name=name)


def _bathable(L, poly, town: float) -> bool:
    """Whether what a beach lies on is the sea, a river or a lake worth the name, and not the pond of a park."""
    if L.sea is not None and (surface.rasterize([(poly.buffer(25), 1)], L.g).astype(bool) & L.sea).any():
        return True
    near = poly.buffer(25)
    return any(f.props.get("subtype") == "ocean" or town < .8 and f.props.get("subtype") == "river" or f.props.get("subtype") != "river" and f.geom.area > (100000 if town > .8 else 15000) for ring_ in ("near", "mid") for f in (L.w.data.get(ring_) or {}).get("water", []) if f.geom.geom_type in ("Polygon", "MultiPolygon") and f.geom.intersects(near))


def _along(L, poly, dw, off: float):
    """The way along a beach a few metres up from the water."""
    m = surface.rasterize([(poly, 1)], L.g) > 0
    return _trace(L, m & (np.abs(dw - off) < 1.6) & L.reach & ~L.built)


def _trace(L, m):
    """A line through a long thin strip of cells."""
    if m.sum() < 25:
        return None
    x, z = L.x[m], L.z[m]
    c = np.array([x.mean(), z.mean()])
    _, _, v = np.linalg.svd(np.column_stack([x, z]) - c, full_matrices=False)
    t = (np.column_stack([x, z]) - c) @ v[0]
    cuts = np.linspace(t.min(), t.max(), max(3, min(24, int(np.ptp(t) / 9))))
    pts = [(np.median(x[q]), np.median(z[q])) for a, b in zip(cuts[:-1], cuts[1:]) if (q := (t >= a) & (t <= b)).any()]
    return shapely.LineString(pts) if len(pts) > 2 and np.ptp(t) > 20 else None


def _water(L, poly, dw, wet, out: float):
    """The water off a beach, so far out."""
    n = max(int(out / L.g.cell), 2)
    m = surface.rasterize([(poly.buffer(out), 1)], L.g) > 0
    e = ndimage.distance_transform_edt(wet) * L.g.cell
    m &= wet & (e < out) & (e > .7)
    q = L.patches(m, 60)
    q = [s for s in q if s.distance(poly) < 14]
    if not q:
        return None
    s = max(q, key=lambda s: s.area).buffer(-.5)
    return max(getattr(s, "geoms", [s]), key=lambda t: t.area) if not s.is_empty else None


def shores(L, S, p, a, P):
    """Anglers on banks and piers; a boat or two on still water."""
    wet = L.wet & ~L.ice
    if not wet.any():
        return
    lab, k = ndimage.label(wet)
    size = ndimage.sum_labels(wet, lab, np.arange(1, k + 1)) * L.g.cell ** 2
    keep = np.isin(lab, np.flatnonzero(size > 900) + 1)
    if not keep.any():
        return
    d, (ri, ci) = ndimage.distance_transform_edt(~keep, return_indices=True)
    bank = L.open & (d * L.g.cell < 2.6) & (d > 0)
    away = ndimage.distance_transform_edt(~L.way) * L.g.cell if L.way.any() else np.zeros_like(d)
    r, c = np.nonzero(bank & (away < 220))
    keen = {"NO": 1.6, "FI": 1.4, "SE": 1.2, "US": 1, "CA": 1.2, "NZ": 1, "AU": 1, "RU": 1.4, "UA": 1.3, "PL": 1.2, "GB": .9, "FR": .8, "CN": 1.3, "JP": .9, "KR": .8, "TR": 1.6, "VN": 1.3, "TH": 1.1, "KH": 1.4, "BD": 1.5, "ID": 1.3, "PH": 1.3, "MV": .8, "CU": 1.4, "PT": 1.2, "GR": .8, "EG": 1.2, "SN": 1.4, "GH": 1.2, "NG": 1, "MG": 1.4, "IN": .5, "LK": 1, "IS": .8, "BR": .9}.get(p.cc, .7)
    if len(r):
        metres = len(r) * L.g.cell / 2.2
        n = keen * p.out * min(metres / 1000, 2.2) * float(np.interp(p.town, [0, .3, .7, 1], [.9, 1.8, 2.6, 2.6])) * (1.35 if p.rest else .8)
        if p.town < .12:
            n = min(n * (.5 + p.strangers), 2.2)
        want = int(np.clip(math.ceil(n * 2.2), 2, 14))
        near = np.hypot(L.x[r, c], L.z[r, c])
        pick, tries, great = [], 0, [q for q in crush.sights(L.w) if crush._far((0, 0), q[0], q[1]) < q[2] + 900]
        while len(pick) < want and tries < 400:
            tries += 1
            i = int(p.rng.integers(len(r)))
            if p.rng.random() > 1 / (1 + (near[i] / 220) ** 2) or p.rng.random() > math.exp(-away[r[i], c[i]] / 90):
                continue
            x, z = float(L.x[r[i], c[i]]), float(L.z[r[i], c[i]])
            if any(math.hypot(x - q[0], z - q[1]) < 14 for q in pick) or any(crush._far((x, z), b, e) < m for b, e, m in great):
                continue
            pick.append((x, z, float(_yaw(*_toward(L, keep, x, z)))))
        if pick:
            S.put("fish", min(n, len(pick)), "fish", 1.6, at=pick)
    # piers, as far as they stand on ground: nothing is built out over the water to carry anybody
    for i, f in enumerate(sorted(_points(L, "pier"), key=lambda f: -f.geom.length)[:8]):
        if f.geom.geom_type not in ("LineString", "Polygon"):
            continue
        line = f.geom if f.geom.geom_type == "LineString" else _spine(f.geom)
        line = line.intersection(L.box) if line is not None else None
        if line is None or line.geom_type != "LineString" or line.length < 12:
            continue
        end = np.array(line.coords[-1][:2]) - np.array(line.coords[-2][:2])
        at = []
        for t in np.linspace(line.length * .45, line.length - 1, 5):
            q = line.interpolate(t)
            if L.ok(q.x, q.y):
                at.append((q.x, q.y, float(_yaw(*end)) + p.rng.uniform(-.8, .8)))
        S.put("look", min(p.thick * .25 * p.sit * p.off_work * (1 + p.strangers), len(at)), "leisure", 1, at=at, name=f.name)
        if i < 2:
            S.put("fish", min((.15 + 1.6 * p.town) * keen * p.out, 3), "fish", 1, at=at[1:4])
    if T.JOGGING.get(p.cc, .1) > .5 and a.feels.max() > 14:
        for q in sorted(L.patches(keep & ~(L.sea if L.sea is not None else False), 40000), key=lambda q: -q.area)[:1]:
            s = q.buffer(-22)
            if s.is_empty:
                continue
            s = max(getattr(s, "geoms", [s]), key=lambda t: t.area)
            spine = _spine(s)
            if spine is not None and spine.length > 90:
                S.put("row", p.out * p.off_work * float(np.interp(a.feels.max(), [14, 24], [.2, 1])) * (.35 + 2 * p.town + 1.2 * p.strangers) * (.15 if p.town > .8 and any(f.props.get("subtype") == "river" and f.geom.area > 200000 for f in L.map.get("water", [])) else 1), "leisure", 1.1, line=way(spine))


def harbours(L, S, p, a, P):
    """A dozen people where boats are kept (harbour.py): in twos and threes by the boats, the nets and the crates, some at work there and some only come to look."""
    boats, gear = L.w.data.get("boats") or [], L.w.data.get("gear") or []
    if len(boats) < 4 or L.w.data.get("water_sea") is None:
        return
    # where they stand: a step from a heap of net or a boat drawn up, or on the quay above those that are moored
    by = [(q["at"][0], q["at"][2], 5.) for q in gear] + [(b["at"][0], b["at"][2], 5. if b["ashore"] else 14.) for b in boats]
    near = np.zeros_like(L.open)
    for reach in {q[2] for q in by}:  # (one map of distances for all of a kind, not one for each of three hundred boats)
        x, z, _ = np.array([q for q in by if q[2] == reach]).T
        here = (np.abs(x - L.g.cx) < L.g.half) & (np.abs(z - L.g.cz) < L.g.half)
        if not here.any():
            continue
        far = np.ones_like(L.open)
        far[L.rc(x[here], z[here])] = False
        near |= ndimage.distance_transform_edt(far) * L.g.cell < reach
    mask = near & (L.off * L.g.cell > 1.3) & (np.hypot(L.x, L.z) < 420)
    heads = np.array([(x, z) for x, z, _ in by])
    face = lambda x, z: tuple(heads[int(np.hypot(heads[:, 0] - x, heads[:, 1] - z).argmin())] - (x, z) + 1e-3)
    groups = _scatter(L, p, mask, 9, face, 7)
    hands, guests = groups[::2], groups[1::2]
    busy = float(np.interp(len(boats), [4, 20, 40], [.5, 1, 1.3])) * p.out
    S.put("talk", min(9 * busy, 2.6 * len(hands)), "street", 1.8, at=hands, kin="local", wear="work")
    S.put("talk", min(8 * busy * (.6 + .6 * p.strangers), 2.6 * len(guests)), "leisure", 1.6, at=guests)


def _toward(L, mask, x, z) -> tuple[float, float]:
    """The way to the middle of the nearest water, not only to its closest cell."""
    a = np.arange(0, 2 * np.pi, np.pi / 12)
    d = np.linspace(2, 18, 9)
    r, c = L.rc(x + np.sin(a)[:, None] * d, z + np.cos(a)[:, None] * d)
    v = np.convolve(np.tile(mask[r, c].mean(1), 3), np.ones(5) / 5, "same")[24:48]
    b = a[int(v.argmax())]
    return math.sin(b), math.cos(b)


def _spine(poly):
    """The long way down the middle of a shape."""
    box = poly.minimum_rotated_rectangle
    if box.geom_type != "Polygon":
        return None
    c = np.asarray(box.exterior.coords)[:4]
    a, b = np.hypot(*(c[1] - c[0])), np.hypot(*(c[2] - c[1]))
    s, e = ((c[1] + c[2]) / 2, (c[3] + c[0]) / 2) if a > b else ((c[0] + c[1]) / 2, (c[2] + c[3]) / 2)
    q = shapely.LineString([s, e]).intersection(poly.buffer(-.4))
    q = max(getattr(q, "geoms", [q]), key=lambda t: t.length) if not q.is_empty else None
    return q if q is not None and q.geom_type == "LineString" else None


# ------------------------------------------------------------------------------------------------ parks, play and sport

def _favourites(L, p, q, P, before: bool = False) -> list:
    """The bits of a big green that fill first: by the water, by the kiosk, not far off a path; `before` a great sight the open lawns that look at it."""
    inside = surface.rasterize([(q, 1)], L.g) > 0
    grass = L.open & inside & ~L.way & np.isin(L.k, (surface.GRASS, surface.SOIL))
    if grass.sum() * L.g.cell ** 2 < 8000:
        return []
    away = lambda m: ndimage.distance_transform_edt(~m) * L.g.cell if m.any() else np.full(m.shape, 1e3)
    room = ndimage.distance_transform_edt(grass) * L.g.cell
    shade = ndimage.gaussian_filter((L.k == surface.FOREST) + L.trunk * 12., 9 / L.g.cell)  # under the odd tree, not in a wood
    good = -3 * np.minimum(shade, 1) + np.exp(-away(L.wet) / 60) + .5 * np.exp(-away(L.way) / 30)
    if before:
        good = -3 * np.minimum(shade, 1) + 1.2 * np.minimum(room / 22, 1)
        for (ax, az), (bx, bz) in crush.axes(L.w):
            u, v = bx - ax, bz - az
            t = np.clip(((L.x - ax) * u + (L.z - az) * v) / (u * u + v * v), 0, 1)
            good = good + 2 * np.exp(-np.hypot(L.x - ax - u * t, L.z - az - v * t) / 45)
    r, k = np.nonzero(grass & (room > 7))
    if not len(r):
        return []
    i = p.rng.permutation(len(r))[:900]
    here = good[r[i], k[i]]
    for c in P.get("cafe", []) + P.get("restaurant", []):  # (asked of the spots alone: a city has hundreds of them, and a park a million cells)
        here = here + np.exp(-np.hypot(L.x[r[i], k[i]] - c.geom.x, L.z[r[i], k[i]] - c.geom.y) / 60)
    i = i[here > here.max() * .5] if before else i
    here = good[r[i], k[i]] if before else here
    i = i[np.argsort(-(here + p.rng.uniform(0, .5, len(i))))]
    at: list = []
    for j in i:
        x, z = float(L.x[r[j], k[j]]), float(L.z[r[j], k[j]])
        if all(math.hypot(x - u, z - v) > (58 if before else 95) for u, v in at):
            at.append((x, z))
            if len(at) >= min(7, 1 + q.area / (12000 if before else 25000)):
                break
    out = [shapely.Point(x, z).buffer(32, 6).intersection(q) for x, z in at]
    return [c for c in out if c.geom_type == "Polygon" and c.area > 500]


def parks(L, S, p, a, P):
    done = []
    greens = [(f, 1.) for f in _areas(L, "park", "village_green", "recreation_ground")] + [(f, .3) for f in _areas(L, "garden") if f.geom.area > 1500] + [(f, .22) for f in _areas(L, "grass") if f.geom.area > 2500]
    for f, k in sorted(greens, key=lambda t: -t[0].geom.area * t[1])[:24]:
        for i, q in enumerate(L.pieces(f.geom)[:6]):
            if q.area < (2500 if i else 350) or any(q.intersection(d[2]).area > .5 * q.area for d in done):
                continue
            fit = L.share(q)
            if fit >= .25:
                done.append((f, k, q, fit, crush.drawn(L.w, q) if k in (1., .22) else 0.))
    most = max((d[4] for d in done), default=0)
    pull = sum(d[2].area * d[4] for d in done)
    for f, k, q, fit, drawn in done:
        ha = min(q.area * fit / 1e4, 9) ** .8 + .7 * max(q.area * fit / 1e4 - 9, 0) ** .75
        n = ha * p.thick * k * p.off_work * p.crowd ** .5 * (1 + p.strangers)
        grass = {"south-asia": 1.3, "middle-east": 1.2, "gulf": 1, "east-asia": .5, "africa": .7}.get(p.part, 1)
        # a hot day off has everybody out on the grass, and most of them where the others are
        sun = n * .55 * grass * p.sit ** 1.3 * (float(np.interp(a.feels.max(), [20, 27], [1, 1.8])) if p.rest and p.part in ("europe", "north-america", "oceania") else 1)
        # whoever has come far to see a great sight sits down before it on the grass: as many at any time as half of those who come by in an hour
        here = min(.5 * most * p.sit * p.crowd ** .5 * q.area * drawn / pull, q.area * fit / 60) if most > 200 and grass >= 1 else 0
        sun, n = sun + here, n + here * .4
        best = _favourites(L, p, q, P, here > 12) if q.area > (6000 if here > 12 else 15000) and sun > 12 else []
        for c in best:
            S.put("picnic", sun * .65 / len(best), "leisure", 1.2, area=ring(c), name=f.name)
        S.put("picnic", sun * (.35 if best else 1), "leisure", 1.1, area=ring(q), name=f.name)
        S.put("stroll", n * .5 * p.out, "leisure", 1.1, area=ring(q), name=f.name)
        S.put("play", n * .16 * p.out * (.15 + .85 * p.sit), "leisure", .9, area=ring(q), name=f.name)
        if q.area > 3000 and p.town > .15:
            S.put("football", min(n * .10, 14) * p.out, "sport", .8, area=ring(q), sport="cricket" if p.part == "south-asia" and p.cc != "BT" else None)
        if k == 1 and p.town > .35:
            many = {"CN": 26, "TW": 12, "HK": 12, "VN": 18, "KR": 5, "SG": 5, "MY": 4, "TH": 6, "ID": 7, "IN": 7, "MN": 2}.get(p.cc, 1.6 * T.JOGGING.get(p.cc, .1) * p.town)
            S.put("exercise", many * min(ha, 9 if many > 5 else 2.5) ** .6 * p.out * float(np.interp(a.feels.max(), [-8, 6], [.05, 1])), "exercise", 1.2, area=ring(q), wear="sport" if p.part not in ("south-asia",) else None, name=f.name)
    for f in _areas(L, "playground"):
        q = L.cut(f.geom)
        if q is not None:
            S.put("play", float(np.interp(p.town, [0, .3, 1], [.8, 2.5, 9])) * min(q.area / 500, 1.6) * p.out * (.3 + .7 * p.sit) * p.off_work, "leisure", 1.2, area=ring(q), name=f.name)
    for f in _areas(L, "allotments"):
        q = L.cut(f.geom)
        grow = float(np.interp(a.month["warm"][p.month - 1], [4, 10, 16], [.1, .7, 1]))
        if q is not None:
            S.put("dig", min(q.area / 2500, 5) * grow * p.out * p.off_work, "leisure", 1, area=ring(q), wear="work")
    for f in _areas(L, "cemetery", "grave_yard"):
        q = L.cut(f.geom)
        if q is not None and q.area > 800:
            S.put("stroll", (.4 + min(q.area / 1e4, 4) * .5 * p.town) * p.out * (6 if p.feast in ("the Day of the Dead", "All Saints") else 1), "leisure", .7, area=ring(q), name=f.name)


GAMES = {"cricket": "cricket", "cricket_nets": "cricket", "baseball": "baseball", "softball": "baseball", "rugby": "rugby", "rugby_union": "rugby", "rugby_league": "rugby", "american_football": "gridiron", "australian_football": "rugby", "volleyball": "volleyball", "beachvolleyball": "volleyball", "field_hockey": "hockey", "hockey": "hockey"}


def grounds(L, S, p, a, P):
    """Pitches, courts, tracks, school yards."""
    cricket = p.cc in ("IN", "PK", "BD", "LK", "AF", "NP", "MV")
    for f in _areas(L, "pitch", "track", "stadium"):
        q = L.cut(f.geom)
        if q is None or q.area < 90:
            continue
        tags = dict(f.props.get("source_tags") or {})
        sport = (tags.get("sport") or "").split(";")[0]
        box = np.asarray(f.geom.minimum_rotated_rectangle.exterior.coords) if f.geom.minimum_rotated_rectangle.geom_type == "Polygon" else None
        long_, short = sorted((np.hypot(*(box[1] - box[0])[:2]), np.hypot(*(box[2] - box[1])[:2])), reverse=True) if box is not None else (0, 0)
        if f.props.get("class") == "stadium":
            continue
        if f.props.get("class") == "track" or sport in ("athletics", "running"):
            e = shapely.LineString(q.exterior.coords)
            S.put("jog", 2.2 * T.JOGGING.get(p.cc, .1) * p.town * p.out, "jog", .8, line=way(e), wear="sport")
            continue
        if not sport:
            sport = "tennis" if 30 < long_ < 40 and 14 < short < 20 else "basketball" if long_ < 33 and p.cc in HOOPS else "soccer" if long_ > 38 else "multi"
        busy = float(np.interp(p.town, [0, .3, 1], [.05, .3, .8])) * p.out * float(np.interp(a.feels.max(), [-6, 4, 12], [.08, .5, 1])) * (1.2 if p.rest else .8)
        r = ring(q)
        if sport == "tennis":
            S.put("tennis", 2.6 * busy, "sport", 1.1, area=r, wear="sport")
        elif sport in ("basketball", "streetball", "netball"):
            S.put("basketball", 6.5 * busy, "sport", 1.1, area=r, wear="sport")
        elif sport in ("golf",):
            S.put("golf", 3 * busy, "leisure", 1, area=r)
        elif sport in ("skateboard", "skating"):
            S.put("play", 5 * busy, "leisure", 1, area=r, wear="street")
        elif sport in ("ice_hockey", "ice_skating"):
            if a.lies:
                S.put("skate", 8 * busy, "leisure", 1.2, area=r)
        else:
            game = GAMES.get(sport) or ("cricket" if cricket and sport in ("soccer", "multi") else None)
            S.put("football", (18 if long_ > 60 else 9) * busy, "sport", 1.2, area=r, wear=None if cricket else "sport", sport=game, name=f.name)
    for f in _areas(L, "school", "kindergarten"):
        if p.rest or p.feast:
            break
        from .folk import _holidays
        if _holidays(p):
            break
        q = L.cut(f.geom)
        if q is None:
            continue
        yard = L.share(q) * q.area
        if yard > 250:
            S.put("play", min(yard / 45, 45) * p.out * .7, "school", 1, area=ring(q), wear="school" if T.UNIFORM.get(p.cc, .04) > .4 else None, name=f.name)
    for f in _areas(L, "golf_course", "fairway"):
        q = L.cut(f.geom)
        if q is not None:
            S.put("golf", min(q.area / 45000, 6) * p.sit * p.off_work, "leisure", 1.1, area=ring(q))


# ------------------------------------------------------------------------------------------------ squares and streets

def squares(L, S, p, a, P):
    done, music = [], 0
    greet = {"south-asia": 1.4, "middle-east": 1.3, "gulf": .6, "africa": 1.3, "latin-america": 1.4, "east-asia": .8, "north-america": .6}.get(p.part, 1)
    for f in sorted(_areas(L, "plaza", "pedestrian") + _areas(L, "public_plaza"), key=lambda f: -f.geom.area)[:30]:
        q = L.cut(f.geom)
        if q is None or q.area < 220 or any(q.intersection(d).area > .5 * q.area for d in done):
            continue
        fit = L.share(q)
        if fit < .3:
            continue
        done.append(q)
        A = min(q.area * fit, 25000)
        # a square in the middle of a great city: one person to every forty square metres at its busiest
        n = A * .0016 * p.thick ** .75 * p.crowd * (1 + 1.6 * p.strangers) * (1.15 if p.rest else 1) * p.out * p.walked ** .8
        evening = T.CLOCKS[T.CLOCK.get(p.cc, "mid")][6]
        S.put("stroll", min(n, 400), "street", 1.3, area=ring(q), name=f.name)
        c = q.representative_point()
        if p.cc == "MA" and q.area > 5000 and not any(s["do"] == "perform" for _, s in S.all):
            _halqa(L, S, p, a, q)
            music = 2
        elif p.sit > .3 and n > 6:  # on the steps, on the rim of the fountain, on the ground
            S.put("sit", min(n * .10 * greet, 26) * p.sit, "evening" if evening > .7 else "leisure", 1, area=ring(q))
        some = _circles(L, p, (c.x, c.y), int(np.clip(math.ceil(n * .22), 2, 24)), min(math.sqrt(q.area) * .3, 22))
        S.put("talk", min(n * .14 * greet, len(some)) * (.4 + .6 * p.sit), "evening" if evening > .7 and p.town < .9 else "street", 1.1, at=some)
        if p.strangers > .16 and n > 3:
            at = []
            for _ in range(24):
                o = p.rng.normal(0, math.sqrt(q.area) * .22, 2)
                x, z = c.x + o[0], c.y + o[1]
                if L.ok(x, z) and len(at) < 10:
                    at.append((x, z, L.outlook(x, z) if len(at) % 2 else _grand(L, x, z)))
            S.put("photo", min(n * .12 * p.strangers * 2, len(at)), "sights", 1.2, at=at, name=f.name)
        if p.town > .5 and n > 25 and p.sit > .4 and music < 2 and p.part not in ("gulf",):
            music += 1
            spot = L.step(c.x + p.rng.normal(0, 6), c.y + p.rng.normal(0, 6), 12, 3)
            if spot:
                yaw = L.outlook(*spot)
                S.put("perform", .75, "leisure", 1.6, at=[(*spot, yaw)])
                heads = [(spot[0] + math.sin(yaw + b) * r, spot[1] + math.cos(yaw + b) * r, yaw + b + math.pi) for b, r in ((-.7, 4.2), (-.3, 4), (.1, 4.4), (.45, 4.1), (.8, 4.6), (-.05, 5.4), (.6, 5.5))]
                S.put("look", 4, "leisure", 1.4, at=[h for h in heads if L.ok(h[0], h[1])])
    # streets given over to people, and the sea front where a town takes its evening walk
    walk = T.CLOCKS[T.CLOCK.get(p.cc, "mid")][6]
    if walk > .5 and p.town > .2 and L.wet.any():
        water = ndimage.distance_transform_edt(~(L.wet & ~L.ice)) * L.g.cell
        got = 0
        for f in sorted((f for f in L.ways if f.props["class"] in ("footway", "pedestrian", "path", "living_street") and f.geom.length > 60), key=lambda f: -f.geom.length):
            q = L.walk(f)
            if q.length < 60:
                continue
            xy = np.array([q.interpolate(t).coords[0][:2] for t in np.linspace(0, q.length, 12)])
            if np.median(water[L.rc(*xy.T)]) < 22 and got < 6:
                got += 1
                if p.sit > .4:
                    edge = _scatter(L, p, (water < 2.6) & (np.hypot(L.x - xy[:, 0].mean(), L.z - xy[:, 1].mean()) < q.length / 2), 24, lambda x, z: _toward(L, L.wet & ~L.ice, x, z), 1.3)
                    S.put("sit", min(q.length / 100 * p.thick * .25 * walk * p.sit, len(edge)), "evening", 1.1, at=edge)
                S.put("promenade", q.length / 100 * p.thick * .5 * walk * p.crowd * (1 + p.strangers) * p.out, "evening", 1.2, line=way(q), name=f.name)
                if p.part in ("south-asia", "east-asia", "south-east-asia"):  # and the old take theirs at dawn
                    S.put("promenade", q.length / 100 * p.thick * .22 * p.out, "exercise", 1.1, line=way(q), kin="local", name=f.name)


def _halqa(L, S, p, a, q):
    """The great square of a Moroccan town: rings of people round storytellers, drummers and dancers from the afternoon on, carts of
    oranges and dates all day, and rows of kitchens when the sun is down."""
    m = (surface.rasterize([(q, 1)], L.g) > 0) & (L.off > 5)
    at = _scatter(L, p, m, 40, lambda x, z: (0, 1), 13)
    at.sort(key=lambda t: -L.off[L.rc(np.asarray(t[0]), np.asarray(t[1]))])
    rings = at[:max(3, min(int(q.area / 1500), 9))]
    for t in rings:
        S.put("perform", p.rng.uniform(14, 30) * p.out, "halqa", 2.2, at=[(t[0], t[1], float(p.rng.uniform(-3, 3)))], kin="local")
    free = [t for t in at[len(rings):] if all(math.hypot(t[0] - r[0], t[1] - r[1]) > 16 for r in rings)]
    for t, clock in zip(free[:4], ("market", "market", "halqa", "halqa")):
        S.put("stall", len(st := _row(L, p, t, 12, 10)) * p.out, clock, 1.8, at=st, kin="local")


def _grand(L, x, z) -> float:
    """The way to the tallest thing in sight, which is what gets its picture taken."""
    top = L.w.top[0] if getattr(L.w, "top", None) else None
    if top is None or not L.built.any():
        return L.outlook(x, z)
    a = np.arange(0, 2 * np.pi, np.pi / 12)
    d = np.linspace(8, 160, 40)
    r, c = L.rc(x + np.sin(a)[:, None] * d, z + np.cos(a)[:, None] * d)
    y0 = L.y[L.rc(np.asarray(x), np.asarray(z))] + 1.6
    up = np.max((top[r, c] - y0) / d, 1) * np.minimum(d[np.argmax((top[r, c] - y0) / d, 1)] / 25, 1)
    return float(a[int(np.argmax(up))])


BAZAAR = re.compile(r"\b(market|bazaar|bazar|mercado|souk|souq|suq|khan el|pasar|pazarı|chợ|talat|marché|haat|mandi)\b|سوق|بازار|市场|市場|시장|ตลาด|बाज़ार|बाजार", re.I)


def stalls(L, S, p, a, P):
    """Markets, and people who sell from the edge of the street where that is how things are sold."""
    rich = p.part in ("europe", "north-america", "oceania") or p.cc in ("JP", "KR", "SG")
    shut = (.25 if p.cc in ("IR", "AF") else .55) if p.pious and p.week == 5 else 1  # bazaars keep Friday
    marks = [f for c in ("farmers_market", "flea_market", "public_market", "night_market") + (() if rich else ("market",)) for f in P.get(c, [])]  # in rich countries a "market" is mostly a grocer's
    if not rich:
        marks += [f for c in ("shopping", "shopping_mall", "food_and_beverage_store", "specialty_store", "second_hand_store", "fashion_and_apparel_store") for f in P.get(c, []) if BAZAAR.search(f.name or "")][:6]
        marks += [f for f in _areas(L, "retail", "commercial", "marketplace") if BAZAAR.search(f.name or "")]
    sell = {"africa": 1, "south-asia": 1, "south-east-asia": .8, "latin-america": .7, "middle-east": .6, "inner-asia": .3, "caribbean": .4, "east-asia": .12}.get(p.part, 0.)
    if p.cc in ("SG", "BN", "MU", "SC", "CL", "UY", "IL", "ZA", "BW", "NA", "AR", "JP", "KR"):
        sell *= .25
    seen = []
    for f in marks[:14]:
        c = f.geom.representative_point()
        q = L.step(c.x, c.y, 30, 1.5) or L.step(c.x, c.y, 30, .5)
        if q is None or any(math.hypot(q[0] - s[0], q[1] - s[1]) < 70 for s in seen):
            continue
        seen.append(q)
        here = shapely.Point(q).buffer(26 + 16 * p.town)
        poly = L.cut(here)
        if poly is None:
            continue
        fit = L.share(poly)
        n = poly.area * fit * .03 * (1.5 if sell > .5 else .8) * (1.35 if p.week == 6 or p.rest else .3 if rich else .85) * float(np.interp(p.town, [0, .3, .8], [.3, .7, 1.2])) * p.out * p.crowd * shut
        S.put("market", n, "market", 1.5, area=ring(poly), name=f.name)
        S.put("stall", len(st := _row(L, p, q, 30, 16)) * (.85 if p.rest or not rich else .3) * shut, "market", 1.4, at=st, kin="local", name=f.name)
    if sell > .1 and p.town > .25:
        # along busy streets, backs to the wall
        at = []
        busy = [f for f in L.ways if f.props["class"] in ("secondary", "tertiary", "residential", "pedestrian", "primary", "living_street", "unclassified") and f.geom.length > 25]
        want = int(sell * 58 * min(p.town, 1) * float(np.interp(p.close, [0, .5, 2], [.4, .8, 1.3])))
        tries = 0
        while busy and len(at) < want and tries < want * 14:
            tries += 1
            f = busy[int(p.rng.integers(len(busy)))]
            q = f.geom.interpolate(p.rng.uniform(0, f.geom.length))
            if p.rng.random() > 1 / (1 + (math.hypot(q.x, q.y) / 260) ** 2):
                continue
            s = L.step(q.x + p.rng.normal(0, 5), q.y + p.rng.normal(0, 5), 6)
            if s is None:
                continue
            d, dx, dz = L.from_wall(*s)
            if not .8 < d < 6 or any(math.hypot(s[0] - t[0], s[1] - t[1]) < 3.2 for t in at):
                continue
            at.append((*s, float(_yaw(-dx, -dz))))
        for some in _merge(at, 120):
            S.put("stall", len(some) * .8 * p.out, "market" if p.part != "south-east-asia" else "street", 1.2, at=some, kin="local")


def _row(L, p, at, reach: float, most: int) -> list:
    """Traders in rows with an aisle between them, every other row turned round."""
    out, yaw = [], L.outlook(*at)
    u, v = (math.cos(yaw), -math.sin(yaw)), (math.sin(yaw), math.cos(yaw))
    for r in range(-4, 5):
        for i in range(-6, 7):
            x, z = at[0] + u[0] * i * 2.6 + v[0] * r * 4.4, at[1] + u[1] * i * 2.6 + v[1] * r * 4.4
            if math.hypot(x - at[0], z - at[1]) < reach and L.ok(x, z) and L.off[L.rc(np.asarray(x), np.asarray(z))] > .9:
                out.append((x, z, float((yaw + (np.pi if r % 2 else 0) + np.pi) % (2 * np.pi) - np.pi)))
    out.sort(key=lambda q: (q[0] - at[0]) ** 2 + (q[1] - at[1]) ** 2)
    return out[:most]


def sights(L, S, p, a, P):
    """At viewpoints and before whatever people have come to see: cameras, and a queue at a famous door."""
    at = []
    for f in _points(L, "viewpoint"):
        c = f.geom.centroid
        q = L.step(c.x, c.y, 9)
        if q:
            at.append((*q, L.outlook(*q, 240), f.name))
    for x, z, yaw, name in at[:14]:
        n = (.35 + 5 * p.strangers * float(np.interp(p.full, [0, .3, 1], [.35, 1, 1]))) * p.out * p.sights * (1.3 if p.rest else 1)
        ways = [(x, z, yaw)] + [(x + u, z + v, yaw + d) for u, v, d in ((1.4, .6, .2), (-1.3, .8, -.2), (2.6, -.4, .35), (-2.7, -.2, -.3), (.6, -1.9, .1), (-.9, 2.1, 0))]
        ways = [q for q in ways if L.ok(q[0], q[1])]
        S.put("photo", min(n * .55, len(ways)), "view", 1.5, at=ways[:4], name=name)
        S.put("look", min(n * .6, len(ways)), "view", 1.3, at=ways[1:], name=name)
    famous = [(f, k) for c, k in (("historic_site", .7), ("museum", 1), ("castle", 1.4), ("monument", .7), ("religious_landmark", .9), ("sculpture_statue", .25), ("waterfall", 1)) for f in P.get(c, [])]
    famous.sort(key=lambda t: t[0].geom.x ** 2 + t[0].geom.y ** 2)
    seen: list = []
    queued = 0
    for f, k in famous[:40]:
        q = L.step(f.geom.x, f.geom.y, 28, 1.2)
        if q is None or any(math.hypot(q[0] - s[0], q[1] - s[1]) < 45 for s in seen) or len(seen) > 14:
            continue
        seen.append(q)
        n = 7 * k * p.strangers * p.out * p.sights * (1.3 if p.rest else 1) * float(np.interp(p.full, [0, .3, 1], [.3, .7, 1.2]))
        at = []
        for i in range(8):
            x, z = q[0] + p.rng.normal(0, 5), q[1] + p.rng.normal(0, 5)
            if L.ok(x, z):
                at.append((x, z, _grand(L, x, z)))
        S.put("photo", min(n * .6, len(at)), "sights", 1.2, at=at, name=f.name)
        if k >= 1 and p.strangers > .3 and p.town > .4 and queued < 2:
            line = _queue(L, p, q)
            if len(line) > 5:
                queued += 1
                S.put("queue", len(line) * .7 * p.out, "sights", 1.2, at=line, name=f.name)
    # whoever has come to see a geyser waits for it in a ring, as near as the ropes let them
    if (v := geysers.main(L.w)) and v["high"] >= 8:
        n, far, at = 46 * (.15 + p.strangers) * p.out * p.sights * (1.3 if p.rest else 1), float(np.clip(1.1 * v["high"], 14, 80)), []
        for i in range(90):
            a = i * 2.39996 + p.rng.normal(0, .05)
            x, z = v["x"] + math.sin(a) * (far + abs(p.rng.normal(0, 1.6))), v["z"] - math.cos(a) * (far + abs(p.rng.normal(0, 1.6)))
            if L.ok(x, z) and all(math.hypot(x - q[0], z - q[1]) > .7 for q in at):
                at.append((x, z, _yaw(v["x"] - x, v["z"] - z) + p.rng.normal(0, .12)))
        k = len(at) // 3
        S.put("photo", min(n * .3, k), "sights", 2, at=at[:k], name=v["name"])
        S.put("look", min(n * .7, len(at) - k), "sights", 2, at=at[k:], name=v["name"])
    # where the land itself is the sight: the best views near a road or path
    if p.town < .3 and L.way.any():
        away = ndimage.distance_transform_edt(~L.way) * L.g.cell
        for v in (L.w.data.get("views") or [])[:3]:
            q = L.step(v["x"], v["z"], 8)
            if q is None or away[L.rc(np.asarray(q[0]), np.asarray(q[1]))] > 40:
                continue
            yaw = math.radians(180 - v["yaw"])
            pair = [(q[0], q[1], yaw), (q[0] + 1.3, q[1] + .5, yaw + .15), (q[0] - 1.5, q[1] + .2, yaw - .2)]
            S.put("photo", min((.1 + (.2 + 1.2 * p.fame) * p.strangers) * p.out * p.sights, 2), "view", 1.5, at=[t for t in pair if L.ok(t[0], t[1])], name=v["name"])


AUDIENCE = 28  # who has come to see a famous sight and is within sight of its first view, at its busiest hour
FALLS = 320.0


def audience(L, S, p, a, P):
    """Where the shared world has a view chosen by hand, people have come to see the same: along the way to it and on the ground before it, or where that is a chasm or
    a lake, on the brink to either side. A path on the map is not asked for: the gravel before Skogafoss has none, nor has the block of Lombard Street that everybody photographs."""
    v = next((q for q in L.w.data.get("views") or [] if q.get("told")), None)
    n = AUDIENCE * p.out * min(p.sights, 1.4) * (1.2 if p.rest else 1) * (1 if p.part != "north-america" or p.month not in (12, 1, 2) else .6)
    if v is None or n < 1:
        return
    rng, yaw = np.random.default_rng(int(abs(v["x"]) * 100) * 31 + int(abs(v["z"]) * 100)), math.radians(v["yaw"])
    dx, dz = math.sin(yaw), -math.cos(yaw)
    x, z = L.x - v["x"], L.z - v["z"]
    far, ahead, side = np.hypot(x, z), x * dx + z * dz, x * dz - z * dx
    inside = ahead > .8 * far  # in the picture
    room = v.get("clear", 25)
    small = room < 9  # a platform: there they stand close, and beside whoever looks
    free = L.open & (L.off * L.g.cell >= .9) & (far > min(9, room + 1)) & (far < (32 if small else 95)) & ~(inside & (far < room + 1.5))
    if p.town > .3:  # among houses they keep to the pavement and to paths, not to people's gardens
        free &= np.isin(L.k, (surface.PAVING, surface.COBBLE)) | (ndimage.distance_transform_edt(~L.way) * L.g.cell < 2.5)
    # as far on as the ground is not seen from above, by the brink where there is one, and rather in the picture than beside it
    brink = ndimage.distance_transform_edt(~((L.slope > .9) & ~L.built)) * L.g.cell
    wish = np.exp(-((far - (9 if small else 42)) / (12 if small else 24)) ** 2) * np.where(inside | small, 1, .16) * (1 + (0 if p.town > .3 else 2.5) * np.exp(-brink / 5))
    # what falls or stands right ahead is looked at itself; else they look out as the view does
    aim = min((f.geom.representative_point() for f in P.get("waterfall", [])), key=lambda g: math.hypot(g.x - v["x"] - dx * 90, g.y - v["z"] - dz * 90), default=None)
    if aim is None or math.hypot(aim.x - v["x"], aim.y - v["z"]) > FALLS:
        aim = shapely.Point(v["x"] + dx * 220, v["z"] + dz * 220)
    r, c = np.nonzero(free)
    at: list = []
    if len(r):
        w = wish[r, c]
        for i in rng.choice(len(r), min(len(r), 900), replace=False, p=w / w.sum()):
            q = (float(L.x[r[i], c[i]]), float(L.z[r[i], c[i]]))
            if all(math.hypot(q[0] - s[0], q[1] - s[1]) > (1.9 if small else 3.2) for s in at):
                at.append((*q, _yaw(aim.x - q[0], aim.y - q[1]) + rng.normal(0, .22)))
            if len(at) == 34:
                break
    if len(at) < 3:
        return
    k = len(at) // 3
    for do, share, some in (("photo", .4, at[:k]), ("look", .45, at[k:2 * k]), ("talk", .15, at[2 * k:])):
        S.put(do, n * share, "famous", 6, at=some, name=v["name"])


def in_the_road(L, S, p, a, P):
    """Where the street itself is the spot everybody takes the picture from, they stand in the middle of it."""
    for (ax, az), (bx, bz), yaw, most, name in crush.roads(L.w):
        told = shapely.LineString([(ax, az), (bx, bz)])
        near = [f for f in L.cars if f.geom.distance(told.centroid) < 9 and f.geom.intersection(told.buffer(12)).length > .6 * told.length]
        if not near:
            continue
        f = min(near, key=lambda f: f.geom.distance(told.centroid))
        s0, s1 = sorted(f.geom.project(shapely.Point(q)) for q in ((ax, az), (bx, bz)))
        # what is left between the cars at its kerbs
        half = float(np.clip(surface.width_of(f) / 2 - 2.5, 1.2, 3.2))
        n = most * p.out * p.sights * (1.3 if p.rest else 1) * float(np.clip(p.crowd, .3, 1.3))
        at = []
        for i in range(int(min(most, (s1 - s0) / 2.6))):
            s = s0 + (i + p.rng.uniform(.2, .8)) * 2.6
            c, d = f.geom.interpolate(s), f.geom.interpolate(s + .5)
            u, v = d.x - c.x, d.y - c.y
            e = half * ((i * .618 + .3) % 1 * 2 - 1) / (math.hypot(u, v) or 1)  # now on this side, now on that
            at.append((c.x - v * e, c.y + u * e, yaw + p.rng.normal(0, .12)))
        at = [at[i] for i in p.rng.permutation(len(at))]
        # most have come with somebody and talk; no row of cameras side by side
        i, j = len(at) // 4, len(at) * 5 // 8
        S.put("photo", min(n * .16, i * 2), "sights", 3, at=at[:i], name=name, road=True)
        S.put("look", min(n * .28, (j - i) * 3), "sights", 3, at=at[i:j], name=name, road=True)
        S.put("talk", min(n * .34, (len(at) - j) * 3), "sights", 3, at=at[j:], name=name, road=True)
        S.put("promenade", n * .22, "sights", 3, line=way(shapely.ops.substring(f.geom, s0, s1)), name=name)
        L.w.note("people in the road", "invented", "Photocopy", f"{name}: people stand in the middle of the street to take its picture, so no car is driven there; who they are is made up")


def flights(w) -> list[dict]:
    """The broad steps told in parts (things.py): a row of blocks each a little higher and farther back than the one before. Where the front of the
    lowest is, x and z; how high its top lies; the way down, radians; how wide they are, how many, and how much each climbs and goes back."""
    out = []
    for t in things.said(w):
        try:
            x0, z0 = things._spot(w, t)
            for p in things.check(t["parts"]):
                n, step = int((p.get("times") or {}).get("n", 1)), (p.get("times") or {}).get("step", (0, 0, 0))
                if p["is"] != "block" or n < 4 or len(step) != 3:
                    continue
                sx, up, sz = (float(v) for v in step)
                run = math.hypot(sx, sz)
                if up < 0:  # told from the top down
                    sx, up, sz = -sx, -up, -sz
                if not (.08 <= up <= .45 and .24 <= run <= 1.2):
                    continue
                a, size, at = math.radians(float(p.get("turn", 0))), [float(v) for v in p["size"]], [float(v) for v in p["at"]]
                at = at if len(at) == 3 else [at[0], 0., at[1]]
                if float(p["times"]["step"][1]) < 0:
                    at = [at[i] + (n - 1) * float(step[i]) for i in range(3)]
                back = np.array([sx, sz]) / run
                # how far a tread reaches across and along the way up, its own turn included
                c, d = abs(math.cos(a) * back[1] - math.sin(a) * back[0]), abs(math.sin(a) * back[1] + math.cos(a) * back[0])
                wide, deep = size[0] * c + size[2] * d, size[0] * d + size[2] * c
                if wide < 3 or (n - 1) * up < .5:
                    continue
                turn = float(t.get("turn", 0))
                lip = np.array([at[0], at[2]]) - back * deep / 2
                (x, z), (u, v) = (np.ravel(np.column_stack(things._turned(np.array([q[0]]), np.array([q[1]]), turn))) for q in (lip, -back))
                out.append(dict(x=x0 + float(x), z=z0 + float(z), y=things._base(w, x0, z0) + at[1] + size[1], yaw=_yaw(float(u), float(v)), wide=wide, n=n, up=up, run=run, name=t["thing"]))
        except (things.No, KeyError, TypeError, ValueError):
            continue  # `stand` says what is wrong with it
    return out


def treads(L, S, p, a, P):
    """People sit on broad steps, up the sides more than in the middle, wherever there are steps and something to look at."""
    for f in flights(L.w):
        busy = crush.round_the(L.w, f["x"], f["z"])
        if busy:  # they keep the hours of the crowd about them
            p.clock[f"steps, {busy}"] = np.array(crush.CLOCKS[busy])
        # people to a metre of tread when it is fullest: sixty to a hundred on the 350 metres of the red steps in Times Square, as whoever compared them with photos asked; the rest is judged
        n = f["wide"] * f["n"] * p.sit * (.26 if busy else .10 * min(.05 + .5 * p.full + .6 * p.strangers, 1)) * (1.15 if p.rest else 1)
        S.put("steps", min(n, 160), f"steps, {busy}" if busy else "leisure", 3, at=[(f["x"], f["z"], f["yaw"])], road=True, name=f["name"],
              flight=[round(f[k], 3) for k in ("y", "wide", "n", "up", "run")])


def counters(w) -> list[list]:
    """The counters of stalls and kiosks told in parts (things.py): a front at the height of a counter, some meters long, with its thin top laid on it. For
    each thing where whoever serves there stands, behind the middle of it or a step to a side, and which way they look: its own +z. And how high the floor is."""
    out = []
    for t in things.said(w):
        try:
            blocks, turn, at = [q for q in things.check(t["parts"]) if q["is"] == "block" and len(q.get("at", ())) == 3], float(t.get("turn", 0)), []
            low = [q for q in blocks if .9 <= q["size"][1] <= 1.2 and .3 <= q["size"][2] <= .8 and 2 <= q["size"][0] <= 8]
            tops = [q for q in blocks if q["size"][1] <= .1]
            if not low:
                continue
            x0, z0 = things._spot(w, t)
            for q in low:
                a, y, b = (float(v) for v in q["at"])
                if not any(abs(r["at"][1] - y - q["size"][1]) < .06 and math.hypot(r["at"][0] - a, r["at"][2] - b) < .3 and abs(r["size"][0] - q["size"][0]) < .6 for r in tops):
                    continue
                c, more = math.radians(float(q.get("turn", 0))), q.get("times") or {}
                step, own = more.get("step", (0, 0, 0)), (.18 * q["size"][0], -q["size"][2] / 2 - .42)
                for i in range(int(more.get("n", 1))):
                    side = own[0] * (-1, 0, 1)[(i + len(at)) % 3]
                    u, v = things._turned(a + i * step[0] + side * math.cos(c) - own[1] * math.sin(c), b + i * step[-1] + side * math.sin(c) + own[1] * math.cos(c), turn)
                    fx, fz = things._turned(-math.sin(c), math.cos(c), turn)
                    at.append((x0 + float(u), z0 + float(v), float(_yaw(fx, fz))))
            if at:
                out.append([things._base(w, x0, z0) + min(q["at"][1] for q in low), at])
        except (things.No, KeyError, TypeError, ValueError):
            continue  # `stand` says what is wrong with it
    return out


def served(L, S, p, a, P):
    """Somebody behind each counter that is told, while such places are open."""
    for floor, at in counters(L.w):
        S.put("keep", len(at), "market", 3, at=at, road=True, kin="local", floor=round(float(floor), 2))


def rails(L, S, p, a, P):
    """At the rail of a stage or a balcony that a thing brings, two by two or alone, as many as stand there in the hours of the sights."""
    for name, floor, at in things.rails(L.w):
        p.clock["rail, sights"] = np.array(crush.CLOCKS["sights"])
        S.put("rail", 1.7 * len(at), "rail, sights", 3, at=at, road=True, floor=round(float(floor), 2), name=name)


def terraces(L, S, p, a, P):
    """People go up on the round terraces of an altar (heaven.py): on its stairs, along the balustrades and round the top."""
    for t in things.said(L.w):
        try:
            x, z = things._spot(L.w, t)
            parts = things.check(t["parts"])
            for q in parts:
                if q["is"] != "altar" or not q.get("stairs"):
                    continue
                at, turn, rings = [float(v) for v in q.get("at", (0, 0, 0))], float(t.get("turn", 0)), [(float(r), float(h)) for r, h in q["rings"]]
                u, v = things._turned(at[0], at[2], turn)
                inside = max([float(o.get("wide", 0)) / 2 for o in parts if o is not q] or [0])
                room = sum(math.pi * (r ** 2 - n ** 2) for (r, _), n in zip(rings, [r for r, _ in rings[1:]] + [inside]))
                busy = crush.round_the(L.w, x + u, z + v, .02)
                if busy:
                    p.clock[f"steps, {busy}"] = np.array(crush.CLOCKS[busy])
                # a third of those who are about (judged from photos, not counted)
                n = room * (.045 if busy else .010 * min(.05 + .5 * p.full + .6 * p.strangers, 1))
                S.put("terrace", min(n, 140), f"steps, {busy}" if busy else "leisure", 3, at=[(x + u, z + v, 0)], road=True, name=t["thing"],
                      rings=[round(float(things._base(L.w, x, z) + at[1]), 2), round(inside, 2), *(round(k, 2) for ring in rings for k in ring)],
                      ways=[round(k, 4) for b, wide in q["stairs"] for k in (math.radians(float(b) - turn), float(wide))])
        except (things.No, KeyError, TypeError, ValueError):
            continue  # `stand` says what is wrong with it


def parapets(L, S, p, a, P):
    """On the Great Wall people stop by the breastwork in ones and twos, now on one side and now on the other, to get their breath, look out and take a picture."""
    from . import greatwall
    for r in greatwall.runs(L.w):
        at, s, hours = {"look": [], "photo": []}, 0., "leisure"
        while (s := s + float(p.rng.uniform(5, 15))) < r["s"][-1]:
            k = int(np.searchsorted(r["s"], s))
            (x, z), side = r["P"][k], (1 if p.rng.random() < .5 else -1)
            busy = crush.round_the(L.w, x, z)
            if not busy or r["room"][max(k - 2, 0):k + 3].max() >= 0:  # (nobody stops in a doorway)
                continue
            hours = f"wall, {busy}"
            p.clock[hours] = np.array(crush.CLOCKS[busy])
            u = r["out"][k] * side
            at["look" if p.rng.random() < .7 else "photo"].append((*(np.array([x, z]) + u * (greatwall.WAY - .45)), float(_yaw(*u))))
        for do, q in at.items():
            if q:
                S.put(do, 1.5 * len(q), hours, 3, at=q, road=True, name="the Great Wall")


def _queue(L, p, q) -> list:
    """One behind another along the wall from a door."""
    d, dx, dz = L.from_wall(*q)
    if d > 30:
        return []
    s = math.hypot(dx, dz) or 1
    u, out = np.array([-dz / s, dx / s]), []
    at = np.array(q) + np.array([dx, dz]) / s * max(d - 2, 0)
    for k in (1, -1):
        row = []
        for i in range(26):
            t = at + u * k * i * .78
            if not L.ok(*t):
                break
            row.append((float(t[0]), float(t[1]), float(_yaw(-u[0] * k, -u[1] * k))))
        if len(row) > len(out):
            out = row
    return out


# ------------------------------------------------------------------------------------------------ paths

def trails(L, S, p, a, P):
    """Walkers on paths beyond the town, as few as there are."""
    wild = float(np.interp(p.town, [0, .2, .45], [1, .8, 0]))
    if wild <= 0 or not L.ways:
        return
    keen = {"europe": 1, "north-america": 1, "oceania": 1, "east-asia": .9}.get(p.part, .3)
    season = float(np.interp(a.feels.max(), [-15, -2, 8, 16, 28, 36], [.06, .2, .6, 1, 1, .3]))
    rows = []
    for f in L.ways:
        if f.props["class"] not in ("path", "footway", "track", "bridleway", "steps"):
            continue
        s = L.walk(f)
        if s.length > 45:
            rows.append((s.length, s, f))
    rows.sort(key=lambda t: -t[0])
    for d, s, f in rows[:26]:
        # a well-known path in a park carries a party every few minutes on a summer day, a farm track nobody
        n = d / 1000 * (.12 + .5 * p.strangers + 7 * p.fame * p.strangers ** 1.5) * keen * season * wild * p.out ** .5 * (1.5 if p.rest else 1) * p.sights * (.15 if f.props["class"] == "track" and p.strangers < .5 else 1)
        S.put("hike", n, "trail", 1.5, line=way(s), wear="hike" if p.strangers > .3 or p.part == "europe" else None, name=f.name)
        if p.part not in ("europe", "north-america", "oceania") and p.town > .03:  # elsewhere a path is how one gets home
            S.put("promenade", d / 1000 * 2.2 * p.town ** .5 * CARRY.get(p.part, 1) * p.out, "street", 1.1, line=way(s), kin="local")


CARRY = {"africa": 2.2, "south-asia": 2, "south-east-asia": 1.2, "latin-america": 1.1}


def runs(L, S, p, a, P):
    """Runners in parks and along the water, and bicycles where they have a way of their own or the country rides."""
    jog, ride = T.JOGGING.get(p.cc, .05), T.CYCLING.get(p.cc, .05)
    parks_ = shapely.unary_union([f.geom.buffer(2) for f in _areas(L, "park", "recreation_ground")]) if _areas(L, "park", "recreation_ground") else None
    wet = ndimage.distance_transform_edt(~(L.wet & ~L.ice)) * L.g.cell if L.wet.any() else None
    if jog > .1 and p.town > .2:
        rows = []
        for f in L.ways:
            if f.props["class"] not in ("path", "footway", "cycleway", "pedestrian") or f.geom.length < 110:
                continue
            q = L.walk(f)
            if q.length < 100:
                continue
            m = q.interpolate(.5, normalized=True)
            if parks_ is not None and parks_.contains(m) or wet is not None and wet[L.rc(np.asarray(m.x), np.asarray(m.y))] < 30:
                rows.append((q.length, q))
        for d, q in sorted(rows, key=lambda t: -t[0])[:9]:
            S.put("jog", d / 1000 * 5 * jog * p.town * p.out ** .5, "jog", 1, line=way(q), wear="sport")
    if ride > .04:
        rows = [(L.walk(f), 1.) for f in L.ways if f.props["class"] == "cycleway"]
        if ride > .25:  # where everybody rides, on ordinary streets too
            rows += [(L.walk(f), .4) for f in L.cars if f.props["class"] in ("residential", "tertiary", "living_street", "unclassified") and f.geom.length > 80]
        rows = sorted(((q, k) for q, k in rows if q.length > 60), key=lambda t: -t[0].length * t[1])
        warm = float(np.interp(a.feels.max(), [-8, 2, 10, 18], [.12, .4, .8, 1]))
        for q, k in rows[:14]:
            S.put("cycle", q.length / 1000 * 26 * ride * k * (.12 + p.town) * warm * p.out, "bus" if not p.rest else "leisure", 1, line=way(q), cover="helmet" if p.cc in ("AU", "NZ", "US", "CA", "GB", "IE", "NO", "IS") else None)


# ------------------------------------------------------------------------------------------------ the land

def _season(p, a) -> tuple[float, str]:
    """How much there is to do in the fields this month, and what."""
    m = a.month
    if m["warm"].min() > 14:  # no winter: the rains say when, planting as they come and harvest as they go
        wet = m["wet"]
        lo, hi = wet.min(), wet.max()
        v = (np.interp(np.arange(-1, 3), np.arange(-1, 3), [wet[(p.month - 2 + i) % 12] for i in range(4)]) - lo) / max(hi - lo, .05)
        rising, falling = v[1] > .35 and v[0] < .75 and v[1] >= v[0] - .02, v[1] < v[0] - .06 and v[0] > .4
        if hi - lo < .12:
            return .6, "planting"
        return (1., "planting") if rising else (.95, "harvest") if falling else (.6, "tending") if v[1] > .3 else (.25, "fallow")
    month = p.month if p.lat > 0 else (p.month + 5) % 12 + 1
    if p.cc in ("IN", "PK", "NP", "BD"):  # two harvests
        return {3: .8, 4: 1, 6: .8, 7: 1, 8: .6, 10: 1, 11: 1, 12: .5, 1: .45, 2: .45, 5: .4, 9: .6}[month], "work"
    warm = float(m["warm"][p.month - 1])
    if warm < 3:
        return .06, "fallow"
    k = {1: .1, 2: .2, 3: .5, 4: .85, 5: .8, 6: .75, 7: .9, 8: 1, 9: 1, 10: .8, 11: .35, 12: .1}[month]
    return k, "harvest" if month in (7, 8, 9, 10) else "planting" if month in (3, 4, 5) else "tending"


# what keeps the sun and the rain off in the fields
FIELD_HATS = {k: v for ks, v in {"VN ID PH MM": "conical", "CN JP KR KP TW TH LA KH MX GT HN SV NI CO EC PY MG CU HT DO MY": "straw", "US CA AU": "cap"}.items() for k in ks.split()}


def fields(L, S, p, a, P):
    if p.town > .8:
        return
    hand = T.BY_HAND.get(p.cc, .04)
    season, _ = _season(p, a)
    if p.cc in ("ID", "PH", "VN", "LK", "MY") and a.month["warm"].min() > 14:
        season = max(season, .65)  # watered from ditches, some plot or other is being planted or cut whatever the month
    mapped = [(f.geom, f.name) for f in _areas(L, "farmland", "orchard", "vineyard", "plant_nursery", "paddy", "aquaculture")]
    mask = (L.k == FIELD) & L.open
    if not mapped and mask.sum() < 1500:
        return
    done = 0
    todo = [L.cut(g) for g, _ in mapped] if mapped else []
    todo = [q for q in todo if q is not None and q.area > 600]
    if not todo or sum(q.area for q in todo) > 250000 or max(q.area for q in todo) > (15000 if hand > .3 else 90000):
        # one great polygon says nothing about whose field is whose: take plots of it near the ways, the size a family or a machine works
        side = 46 if hand > .3 else 170
        inside = shapely.unary_union(todo) if todo else None
        ok = mask if inside is None else (surface.rasterize([(inside, 1)], L.g) > 0) & L.open
        away = ndimage.distance_transform_edt(~L.way) * L.g.cell if L.way.any() else np.zeros(ok.shape)
        r, c = np.nonzero(ok & (away < 260))
        todo = []
        for _ in range(160):
            if not len(r) or len(todo) >= (6 if hand > .3 else 2):
                break
            i = int(p.rng.integers(len(r)))
            x, z = L.x[r[i], c[i]], L.z[r[i], c[i]]
            if p.rng.random() > 1 / (1 + (math.hypot(x, z) / 200) ** 2):
                continue
            t = p.rng.uniform(0, np.pi)
            q = L.cut(shapely.affinity.rotate(shapely.box(x - side / 2, z - side * .35, x + side / 2, z + side * .35), math.degrees(t)))
            if q is None or L.share(q) < .95 or any(q.distance(s) < 6 for s in todo):
                continue
            todo.append(q)
    todo.sort(key=lambda q: q.centroid.x ** 2 + q.centroid.y ** 2)
    for i, q in enumerate(todo[:16]):
        ha = min(q.area / 1e4, 40)
        # planting out or reaping by hand puts a row of people in a plot; a combine does forty hectares with one man
        n = season * p.out * (hand * min(ha * 28, 7) + (1 - hand) * min(ha * .012, .8)) * (.55 if p.rest and hand < .5 else .8 if p.rest else 1)
        if hand > .3:  # a whole family and its neighbours in one plot, nobody in the next
            n *= 2.4 if i % 3 == 0 else .3
        S.put("farm", n, "farm", 1.3, area=ring(q), wear="work", kin="local", cover=FIELD_HATS.get(p.cc))


def herds(L, S, p, a, P):
    """Someone with the animals, where animals still have someone with them."""
    who = {"MN": 1, "ET": 1, "KE": .8, "TZ": .8, "SO": 1, "ML": .8, "NE": .9, "TD": .9, "MR": .8, "SD": .8, "SS": .9, "KG": .8, "TJ": .7, "AF": .8, "NP": .4, "IN": .3, "PK": .5, "LS": 1, "MA": .5, "DZ": .4, "IR": .4, "TR": .3, "AL": .3, "RO": .3, "BO": .6, "PE": .5, "CN": .15, "BT": .4, "YE": .6, "SN": .5, "BF": .6, "NG": .4, "ER": .9, "DJ": .7, "GE": .2, "AM": .3, "KZ": .4, "UZ": .3, "TM": .4, "NA": .2, "BW": .3, "ZW": .4, "UG": .4, "MG": .5}.get(p.rc, 0) or \
        {"CN-XZ": .8, "CN-QH": .7, "CN-NM": .4, "CN-XJ": .4, "IN-LA": .6, "IN-RJ": .5}.get(p.rc, 0) or {"MN": 1, "ET": 1, "KE": .8, "TZ": .8, "SO": 1, "ML": .8, "NE": .9, "TD": .9, "MR": .8, "SD": .8, "SS": .9, "KG": .8, "TJ": .7, "AF": .8, "NP": .4, "PK": .5, "LS": 1, "MA": .5, "IR": .4, "BO": .6, "PE": .5, "BT": .4, "YE": .6, "SN": .5, "BF": .6, "NG": .4, "ER": .9, "DJ": .7}.get(p.cc, 0)
    if not who or p.town > .35:
        return
    if any((f.props.get("class") in ("national_park", "strict_nature_reserve")) and f.geom.contains(shapely.Point(0, 0)) for f in L.map.get("land_use", [])):
        return  # the parks are kept for wild beasts
    graze = np.isin(L.k, (surface.GRASS, surface.SCRUB, surface.SOIL)) & L.open
    if graze.mean() < .25 or a.warm < -25:
        return
    q = L.patches(ndimage.binary_erosion(graze, iterations=6), 15000)
    if q:
        c = q[0].representative_point()
        area = L.cut(c.buffer(110).intersection(q[0]).buffer(0))
        if area is not None:
            S.put("herd", who * .8 * p.out ** .5, "farm", 1.4, area=ring(area), kin="local")
    if p.cc in ("MN", "KG", "KZ", "LS") and p.town < .3 and L.ways:
        s = max((L.walk(f) for f in L.ways), key=lambda g: g.length)
        if s.length > 80:
            S.put("ride", .3 * who * p.out, "trail", 1.2, line=way(s), kin="local")


def slopes(L, S, p, a, P):
    """Skis where there are runs and snow lies on them, skates where a rink is or ice will bear."""
    if not a.lies:
        return
    for f in L.map.get("land_use", []):
        if f.props.get("subtype") != "winter_sports" or f.geom.area > 80000:  # that is the whole resort, not a run
            continue
        g = f.geom
        g = g.buffer(9 if f.props.get("class") != "nordic" else 2.5) if g.geom_type in ("LineString", "MultiLineString") else g
        q = L.cut(g)
        if q is None or q.area < 300:
            continue
        cross = f.props.get("class") == "nordic"
        n = (min(q.area / 800, 10) if not cross else min(f.geom.length / 260, 3)) * (.4 + p.strangers) * p.off_work * p.sights ** .5 * p.out ** .4
        S.put("ski", n, "ski", 1.5, area=ring(q), wear="snow", cover=None if cross else "helmet", name=f.name)
    if p.cc in ("SE", "NO", "FI") and not any(f.props.get("subtype") == "winter_sports" for f in L.map.get("land_use", [])) and p.town < .5 and L.ways:
        rows = sorted((L.walk(f) for f in L.ways if f.props["class"] in ("path", "track")), key=lambda g: -g.length)[:3]
        for q in rows:
            if q.length > 120:
                poly = L.cut(q.buffer(2.5))
                if poly is not None:
                    S.put("ski", q.length / 1000 * (.6 + 5 * p.strangers) * p.off_work, "ski", 1.4, area=ring(poly), wear="snow")
    if L.ice.any() and p.town > .15 and a.warm < -4:
        q = L.patches(L.ice & L.open, 1500)
        if q:
            keen = {"CA": 1, "NL": 1, "SE": .8, "NO": .7, "FI": .8, "RU": .7, "US": .5, "MN": .5, "CN": .7, "KR": .4, "EE": .6, "LV": .5, "CH": .4, "AT": .4}.get(p.cc, .2)
            c = q[0].representative_point().buffer(45).intersection(q[0])
            if c.geom_type == "Polygon":
                S.put("skate", 9 * keen * p.town * p.off_work * p.out ** .5, "leisure", 1.4, area=ring(c))


def camps(L, S, p, a, P):
    for f in _areas(L, "camp_site", "caravan_site", "campground") + [f for f in P.get("campground", []) if p.town < .4]:
        g = f.geom if f.geom.geom_type != "Point" else f.geom.buffer(35)
        q = L.cut(g)
        if q is None:
            continue
        season = float(np.interp(a.feels.max(), [6, 14, 21], [.05, .5, 1])) * (1.4 if p.month in ((7, 8) if p.lat > 0 else (12, 1)) else .8)
        n = min(q.area / 220, 40) * season * p.sit ** .3 * p.off_work * .6
        c = q.representative_point()
        at, rng = [], p.rng
        b = q.bounds
        for _ in range(200):
            x, z = rng.uniform(b[0], b[2]), rng.uniform(b[1], b[3])
            if len(at) < min(math.ceil(n * 1.3), 30) and L.ok(x, z) and q.contains(shapely.Point(x, z)) and all(math.hypot(x - t[0], z - t[1]) > 3 for t in at):
                at.append((x, z, float(_yaw(c.x - x, c.y - z)) + rng.uniform(-1.2, 1.2)))
        if at:
            S.put("camp", min(n, len(at)), "evening" if p.hour > 16 else "leisure", 1.3, at=at, kin="visitor" if p.strangers > .02 else None, name=f.name)
