"""What terraces were built for. Behind the dry stone walls of a hillside by the Mediterranean, or over the Douro and Lake Geneva, stand rows of vines, each along its wall, and from
across the valley they are what one sees of it: green lines, with the walls half hidden. The walls are surveyed (drywall.py). That vines stand on them is known by the country; which of the
terraces have been given up, nobody has written down."""

from __future__ import annotations

import numpy as np
import shapely
from . import nd as ndimage
from scipy.spatial import cKDTree

from . import knolls, surface
from .sources import crowd
from .sources.climate import months

LAND = {"IT", "PT", "CH", "FR", "SI", "HR", "HU", "AT", "DE", "SM"}
ROWS = (1.0, 2.7, 4.4)  # metres behind the brink of the wall
APART = 1.25  # metres from one plant's shoots to the next one's
KIND = dict(form="vine", name="grape vine", latin="Vitis vinifera", leaf=(.075, .105, .047), bloom=None, h=(1.15, 1.6))
RIPENS = 16.0  # degrees, the mean of its seven warm months: where it is colder few steps in a hillside bear vines (Normandy 14.9, the Salzkammergut 15.3), and the map has to tell of a vineyard
STEP, FLIGHT = 22.0, 250.0  # metres: from one wall of a flight to the next at most, and how much of such walls makes a hillside of terraces
TOWN = {"park", "horticulture", "residential", "managed", "pedestrian", "cemetery", "religious", "education", "recreation", "entertainment", "medical", "military"}  # whose walls hold up lawns and streets
CITY = 2500  # people to the square kilometre for four kilometres round (Rome 9,800, Dubrovnik 400): the steps in a city's hills are gardens
SOFT = (surface.GRASS, surface.SOIL, surface.SCRUB, surface.FIELD)
BETWEEN, STEEP, SEEN = 2.1, .14, 230.0  # metres from row to row in a vineyard; the slope from which rows follow the hill; metres round the middle in which each plant stands by itself
KEPT, MOST = .68, 20_000  # of all terraces, those still worked; plants at most


BARE = {**KIND, "form": "stock", "leaf": (.115, .092, .072), "h": (1.28, 1.36)}  # from November to March: an old stem and its canes, all pruned to one height
WIRE, WIRES, POST = .62, (.62, .95, 1.28), 5.5  # metres: over the ground the wire that canes are tied to (viewer/src/plant-stock.ts has the same number), all of a row's wires, and from post to post
STRUNG = 120.0  # metres round the middle in which a row's posts and wires are put up: farther off none is as wide as a dot


def kind(w) -> dict:
    """The plant as it stands in this month: in leaf, or pruned."""
    month = w.when.month if w.frame.lat > 0 else (w.when.month + 5) % 12 + 1
    return dict(KIND if 4 <= month <= 10 else BARE)


TRAINED = {**KIND, "form": "trellis", "h": (1.66, 1.82)}  # a field's row in leaf: a wall of it on its own stems, posts and wires (viewer/src/plant-trellis.ts, one piece PIECE metres long)
PIECE = 5.0
FAR, PARCEL, LANE = 1700.0, (72.0, 124.0), 1.5  # metres out to which a vineyard's rows are seen one by one; one owner's parcel, across its rows and along them; half the cart track between two
DOWN = {"DE", "LU", "AT", "CH", "CZ", "SK"}


def falls(w) -> bool:
    """Where the rows run down the hill. Alsace has the habit of the other bank of the Rhine."""
    cc = (w.place.get("cc") or "").upper()
    return cc in DOWN or cc == "FR" and w.frame.lat > 47.4 and w.frame.lon > 6.8


def field(w) -> dict:
    """A field's row as it stands in this month: from August to the harvest with its grapes, white ones in the north and blue ones elsewhere."""
    month = w.when.month if w.frame.lat > 0 else (w.when.month + 5) % 12 + 1
    return {**TRAINED, "bloom": ((.235, .260, .070) if abs(w.frame.lat) > 47.2 else (.034, .028, .062)) if 8 <= month <= 10 else None}


def field(w) -> dict:
    """A field's row as it stands in this month: from August to the harvest with its grapes, white ones in the north and blue ones elsewhere."""
    month = w.when.month if w.frame.lat > 0 else (w.when.month + 5) % 12 + 1
    return {**TRAINED, "bloom": ((.235, .260, .070) if abs(w.frame.lat) > 47.2 else (.034, .028, .062)) if 8 <= month <= 10 else None}


def trained(w) -> tuple[np.ndarray, np.ndarray]:
    """The vines that stand by themselves, and the rows of mapped fields in leaf, which are drawn by the piece: (n, 7) both. A tractor keeps those as narrow as a hedge; pruned, and on terraces, each is a plant."""
    A = rows(w)
    if kind(w)["form"] != "vine" or not len(A):
        return A, np.zeros((0, 7), np.float32)
    rng, out, loose = np.random.default_rng(53), [], A[~w._mapped]
    for line in lines(A[w._mapped]):
        s = np.r_[0, np.cumsum(np.hypot(*np.diff(line, axis=0).T))] + APART / 2
        n = int((s[-1] + APART / 2) // PIECE)
        if not n:
            continue
        t = (s[-1] + APART / 2 - n * PIECE) / 2 + PIECE * np.arange(n + 1)
        ends = np.column_stack([np.interp(t, s, line[:, i]) for i in (0, 1)])
        way = line[-1] - line[0]
        way = way / np.hypot(*way)
        ends[[0, -1]] += np.outer(t[[0, -1]] - np.clip(t[[0, -1]], s[0], s[-1]), way)  # (it reaches half a step past its last stems)
        to = np.diff(ends, axis=0)
        out.append(np.column_stack([np.zeros(n), (ends[1:] + ends[:-1]) / 2, rng.uniform(*TRAINED["h"], n), np.arctan2(to[:, 1], to[:, 0]), np.ones(n), rng.uniform(.93, 1.07, n) * rng.uniform(.92, 1.08)]))
    return loose, np.vstack(out).astype(np.float32) if out else np.zeros((0, 7), np.float32)


def lines(A: np.ndarray, reach: float = 2.9) -> list[np.ndarray]:
    """The rows these plants stand in, end to end: each goes on with the next one along its own direction, unless that is farther than two are missing."""
    if len(A) < 2:
        return []
    p, a = A[:, 1:3].astype(float), A[:, 4].astype(float)
    way = np.column_stack([np.cos(a), np.sin(a)])
    way[(way[:, 0] < -1e-6) | ((np.abs(way[:, 0]) <= 1e-6) & (way[:, 1] < 0))] *= -1  # (half of them were turned about)
    d, j = cKDTree(p).query(p, k=min(9, len(p)), distance_upper_bound=reach)
    ok = np.isfinite(d) & (d > .2)
    to = p[np.minimum(j, len(p) - 1)] - p[:, None]
    on, off = (to * way[:, None]).sum(2), np.abs(to[..., 0] * way[:, None, 1] - to[..., 1] * way[:, None, 0])
    on = np.where(ok & (on > .2) & (off < .22 * on + .12), on, np.inf)
    best = on.argmin(1)
    ahead = np.where(np.isfinite(on.min(1)), j[np.arange(len(p)), best], -1)
    first = np.ones(len(p), bool)
    seen = np.zeros(len(p), bool)
    first[ahead[ahead >= 0]] = False
    out = []
    for i in np.flatnonzero(first):
        row = []
        while i >= 0 and not seen[i]:
            seen[i] = True
            row.append(i)
            i = ahead[i]
        if len(row) > 2:
            out.append(p[row])
    return out


def grown(w) -> tuple[bool, list]:
    """Whether people here grow wine on terraces: a country that does, and warm enough there. And the vineyards the map tells of."""
    near = (w.data.get("near") or {}).get("land_use", []) + (w.data.get("mid") or {}).get("land_use", [])
    lat = w.frame.lat
    here = bool(w.data.get("drywalls")) and (w.place.get("cc") or "").upper() in LAND and 36 < lat < 51 and float(months(lat, w.frame.lon, w.origin_elevation)["warm"][3:10].mean()) >= RIPENS
    return here, [f.geom for f in near if f.props.get("class") == "vineyard"]


def flight(walls: list[np.ndarray]) -> np.ndarray:
    """Which of these walls stand one above the other, as fields do up a hillside. One alone holds up a road, a churchyard or the garden of a palace."""
    who, at = np.repeat(np.arange(len(walls)), [len(v) for v in walls]), np.vstack(walls)
    d, j = cKDTree(at[:, :2]).query(at[:, :2], k=min(60, len(at)), distance_upper_bound=STEP)
    j = np.minimum(j, len(at) - 1)
    rise = np.abs(at[j, 5] - at[:, None, 5])
    along = np.abs((at[j, 2:4] * at[:, None, 2:4]).sum(2)) > .8
    other = (np.isfinite(d) & (who[j] != who[:, None]) & (rise > .8) & (rise < 7) & along).any(1)
    in_one = np.bincount(who, other, len(walls)) / np.bincount(who, minlength=len(walls)) > .5
    long = np.array([np.hypot(*np.diff(v[:, :2], axis=0).T).sum() for v in walls])
    return in_one & (long[in_one].sum() > FLIGHT)


def _as_plants(p: np.ndarray, a, rng) -> np.ndarray:
    """(n, 7), as garden.plant has its plants: a place for the kind, x, z, height, the way it is turned, how wide, how light."""
    m = len(p)
    return np.column_stack([np.zeros(m), p, rng.uniform(*KIND["h"], m), a + np.pi * rng.integers(0, 2, m), rng.uniform(.9, 1.15, m), rng.uniform(.82, 1.14, m)])


def fields(w, yards: list) -> list[np.ndarray]:
    """The mapped vineyards near by, row beside row: along the hill where it is steep, else along the field's longer side."""
    g, k, out = w.grids[0], w.data["classes"][0], []
    n, rng, round_ = k.shape[0], np.random.default_rng(47), shapely.Point(0, 0).buffer(SEEN)
    leaf = (w.data.get("canopy") or [None])[0]
    # a map may have a vineyard and each of its fields, one over the other: the fields come first, and the vineyard has what they leave
    near = sorted((f for yard in yards for f in getattr(yard, "geoms", [yard]) if f.geom_type == "Polygon" and f.intersects(round_)), key=lambda f: f.area)
    taken = shapely.Polygon()
    for whole in near:
        free, taken = shapely.difference(whole, taken), shapely.union(taken, whole)
        for f in getattr(free, "geoms", [free]):
            if f.geom_type != "Polygon" or (f := f.buffer(-1.5)).area < 40 or not f.intersects(round_):
                continue
            c = shapely.get_coordinates(shapely.intersection(f, round_).representative_point())[0]
            along = _way(w, 0, f, c, falls(w))
            r = np.arange(-SEEN, SEEN, BETWEEN)
            u, v = np.meshgrid(np.arange(-SEEN, SEEN, APART), r)
            u, v = u + rng.uniform(0, APART, len(r))[:, None] + rng.normal(0, .06, u.shape), v + rng.normal(0, .04, u.shape)
            p = np.column_stack([(u * along[0] - v * along[1]).ravel(), (u * along[1] + v * along[0]).ravel()])
            p = p[np.hypot(*p.T) < SEEN]
            p = p[(np.abs(p[:, 0] - g.cx) < g.half - 3) & (np.abs(p[:, 1] - g.cz) < g.half - 3)]
            shapely.prepare(f)
            p = p[shapely.contains_xy(f, p[:, 0], p[:, 1]) & (rng.random(len(p)) < .97)]
            r, c = (np.clip(np.rint(q).astype(int), 0, g.n - 1) for q in g.rc(p[:, 0], p[:, 1]))
            ok = np.isin(k[r * n // g.n, c * n // g.n], SOFT)
            if leaf is not None:
                ok &= ~((leaf.top[r, c] > 2.5) & (leaf.cover[r, c] > .15))
            if ok.any():
                out.append(_as_plants(p[ok], np.arctan2(along[1], along[0]), rng))
    return out


def _way(w, i: int, f, c, down: bool) -> np.ndarray:
    """Which way a field's rows run: down the hill or along it where it is steep, by the custom of the country, else along the field's longer side."""
    g, y = w.grids[i], w.ground[i]
    fall = np.array([g.sample(y, np.array([c[0] + 12 * x]), np.array([c[1] + 12 * z]))[0] - g.sample(y, np.array([c[0] - 12 * x]), np.array([c[1] - 12 * z]))[0] for x, z in ((1, 0), (0, 1))]) / 24
    if np.hypot(*fall) > STEEP:
        along = fall if down else np.array([-fall[1], fall[0]])
    else:
        q = shapely.get_coordinates(f.minimum_rotated_rectangle)
        along = max(q[1] - q[0], q[2] - q[1], key=lambda v: np.hypot(*v))
    return along / np.hypot(*along)


def far(w) -> dict | None:
    """The mapped vineyards from where the last vine stands by itself out to a mile, as parcels: the viewer raises a low green wall for each of their rows (viewer/src/vine-rows.ts)."""
    yards = [f for yard in grown(w)[1] for f in getattr(yard, "geoms", [yard]) if f.geom_type == "Polygon"]
    seen, close, taken, out, rng = shapely.Point(0, 0).buffer(FAR), shapely.Point(0, 0).buffer(SEEN + 2), [], [], np.random.default_rng(59)
    yards = sorted((f for f in yards if f.intersects(seen) and not close.contains(f)), key=lambda f: f.area)
    down, (across, along_), wide = falls(w), PARCEL, min(1, len(w.grids) - 1)
    for whole in yards:
        rest = shapely.difference(shapely.difference(whole, close), shapely.union_all([t for t in taken if t.intersects(whole)]))
        taken.append(whole)
        for f in getattr(rest, "geoms", [rest]):
            if f.geom_type != "Polygon" or f.area < 200:
                continue
            c = shapely.get_coordinates(f.representative_point())[0]
            if np.hypot(*c) > FAR:
                continue
            a, b = _way(w, wide, f, c, down)
            u, v = (shapely.get_coordinates(f) @ np.array([[a, -b], [b, a]])).T
            m, n = max(1, round((u.max() - u.min()) / along_)), max(1, round((v.max() - v.min()) / across))
            U, V = np.linspace(u.min(), u.max(), m + 1), np.linspace(v.min(), v.max(), n + 1)
            cells = [shapely.Polygon([(p * a - q * b, p * b + q * a) for p, q in ((U[i], V[j]), (U[i + 1], V[j]), (U[i + 1], V[j + 1]), (U[i], V[j + 1]))]) for i in range(m) for j in range(n)]
            for cell in cells if m * n > 1 else [f]:
                part = shapely.intersection(f, cell).buffer(-LANE).simplify(.4)
                for q in getattr(part, "geoms", [part]):
                    if q.geom_type != "Polygon" or q.area < 150:
                        continue
                    c = shapely.get_coordinates(q.representative_point())[0]
                    A, B = _way(w, wide, q, c, down) if m * n > 1 else (a, b)  # (each lies its own way on the hill)
                    out.append(dict(p=[np.round(shapely.get_coordinates(r)[:-1], 1).ravel().tolist() for r in (q.exterior, *q.interiors)], way=[round(float(A), 4), round(float(B), 4)], tone=round(float(rng.uniform(.84, 1.12)), 2)))
    kind_ = kind(w)
    return dict(apart=BETWEEN, along=APART, edge=.8, parcels=out, far=dict(leaf=list(kind_["leaf"]), tall=kind_["h"][1] if kind_["form"] == "stock" else (2.1 if down else 1.8), bare=kind_["form"] == "stock")) if out else None


def rows(w) -> np.ndarray:
    """(n, 7): all vines, those of mapped vineyards and those on the terraces nobody has mapped. Asked for twice: their wires go up with the fences, and they themselves are planted later."""
    if getattr(w, "_vines", None) is None:
        w._vines = _rows(w)
    return w._vines


def _rows(w) -> np.ndarray:
    walls, out = w.data.get("drywalls") or [], []
    here, yards = grown(w)
    w._mapped = np.zeros(0, bool)
    if not here and not yards:
        return np.zeros((0, 7), np.float32)
    here = flight(walls) & here if walls else np.zeros(0, bool)
    if here.any() and (d := crowd.per_km2(w.frame, 4096)) is not None and d.mean() > CITY:
        here[:] = False
    yards_ = fields(w, yards)
    yards = shapely.union_all(yards).buffer(40) if yards else None
    town = [f.geom for f in (w.data.get("near") or {}).get("land_use", []) if f.props.get("subtype") in TOWN]
    town = shapely.union_all(town) if town else None
    g, k = w.grids[0], w.data["classes"][0]
    n, rng = k.shape[0], np.random.default_rng(43)
    worked = knolls.noise((g.n, g.n), g.cell, ((1, 45), (.5, 18)), 44)
    worked = worked < np.quantile(worked, KEPT)
    leaf = (w.data.get("canopy") or [None])[0]
    if leaf is not None:
        worked &= ~((leaf.top > 2.5) & (leaf.cover > .15))
    if walls:
        tree, who = cKDTree(np.vstack([v[:, :2] for v in walls])), np.repeat(np.arange(len(walls)), [len(v) for v in walls])
    from .garden import _run
    for i, v in enumerate(walls):
        if len(v) < 5 or not here[i] and yards is None:
            continue
        for far in ROWS:
            line = ndimage.gaussian_filter1d(v[:, :2] - v[:, 2:4] * far, 2, axis=0, mode="nearest")
            p, a = _run(line, APART)
            if not len(p):
                continue
            ok = (np.abs(p[:, 0] - g.cx) < g.half - 3) & (np.abs(p[:, 1] - g.cz) < g.half - 3)
            p, a = p[ok], a[ok]
            if not len(p):
                continue
            top = v[cKDTree(v[:, :2]).query(p)[1], 5]
            r, c = (np.clip(np.rint(q).astype(int), 0, g.n - 1) for q in g.rc(p[:, 0], p[:, 1]))
            level = np.abs(g.sample(w.ground[0], p[:, 0], p[:, 1]) - top) < .5 + .28 * far
            d, j = tree.query(p, k=min(6, len(who)))
            other = np.where(who[j] != i, d, np.inf).min(1) > 1.1  # (the next wall up begins there)
            soft = np.isin(k[r * n // g.n, c * n // g.n], SOFT)
            ok = level & other & soft & worked[r, c] & (rng.random(len(p)) < .93)
            spot = shapely.points(p[:, 0], p[:, 1])
            own = np.full(len(p), here[i]) & (True if town is None else ~shapely.contains(town, spot))
            ok &= own if yards is None else own | shapely.contains(yards, spot)
            p, a = p[ok], a[ok]
            out.append(_as_plants(p, a, rng))
    if out and yards_:  # (where a terrace lies in a mapped vineyard its walls say how the rows run)
        stand = cKDTree(np.vstack(out)[:, 1:3])
        yards_ = [q[stand.query(q[:, 1:3], distance_upper_bound=6.0)[0] > 6.0] for q in yards_]
    told = sum(map(len, yards_))
    if told:
        w.note("vineyards", "mapped", "Overture land use", f"{told:,} vines within {SEEN:.0f} m, in rows {BETWEEN} m apart: where the fields lie is the map's, which way their rows run is inferred from the hill and the shape of the field")
    if walled := sum(map(len, out)):
        w.note("vines on the terraces", "inferred", "", f"{walled:,} of them, in rows behind the walls the survey shows, for that is what such walls are built for in this country; which terraces are given up is made up")
    if not told + walled:
        return np.zeros((0, 7), np.float32)
    A = np.vstack([*out, *yards_])
    near = np.argsort(np.hypot(A[:, 1], A[:, 2]), kind="stable")[:MOST]
    w._mapped = near >= walled  # which of them the map's fields bear
    return A[near].astype(np.float32)
