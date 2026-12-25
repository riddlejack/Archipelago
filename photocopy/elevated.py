"""An elevated railway of a North American city: trains on steel over the street, as in Chicago and New York.

`find` takes the tracks off the map before bridges.py makes a bridge of each, `lay` gives them their height (the laser's, where it saw them), says where
their columns stand and which way trains run through, and `stand` builds it all in members: columns in the roadway, cross girders with their knees, two
plate girders to a track, open ties one can see the sky through, rails, walks of planks and railings, and platforms of boards with roofs and stairs."""

from __future__ import annotations

import math
from dataclasses import dataclass, field, replace

import numpy as np
import shapely
from . import nd as ndimage
from shapely import affinity

from . import kit as K
from . import surface
from .buildings import ACCENT, BLANK, SHEET, TIMBER, TRIM

LINES = ("subway", "light_rail", "monorail")
WHERE = ("US", "CA")
REACH, THROUGH = 1150.0, 1500.0  # metres from the middle: how far the steel is built, and how far trains run
GAUGE, BENT, TIES, GRADE = 1.435, 15.2, .56, .035
TIE, FLOOR = .235, 1.07  # from the top of the rail down to the ties, and up to a platform
PAINT = {"Chicago": "#b09c7a"}  # pale tan over the Loop, dark where trains drip on it: chosen so that it comes out as in photographs, where it is nearly four times as bright as the road. (New York's lines are green, grey or cream, each its own)
GREEN = "#3f5a4c"


@dataclass
class Track:
    c: np.ndarray  # its middle, a point a metre
    y: np.ndarray  # top of the rail
    t: np.ndarray  # the way it runs
    name: str
    held: np.ndarray = field(default=None)  # where a bridge carries it, and has rails of its own

    @property
    def n(self) -> np.ndarray:
        return np.column_stack([-self.t[:, 1], self.t[:, 0]])


def _levels(f) -> list[tuple[float, float]]:
    """The shares of a line that run over the street."""
    over = [(r.get("between") or [0.0, 1.0]) for r in f.props.get("level_rules") or [] if (r.get("value") or 0) >= 1]
    sunk = [(r.get("between") or [0.0, 1.0]) for r in f.props.get("road_flags") or [] if "is_tunnel" in (r.get("values") or [])]
    out: list[list[float]] = []
    for a, b in sorted(over):
        if out and a - out[-1][1] < 1e-6:
            out[-1][1] = max(b, out[-1][1])
        else:
            out.append([a, b])
    return [(a, b) for a, b in out if not any(c <= a and b <= d for c, d in sunk)]


def _rank(f, t: float) -> float:
    """The map's own level of a line at a share of its length."""
    return max((r.get("value") or 0 for r in f.props.get("level_rules") or [] if (b := r.get("between") or [0.0, 1.0])[0] <= t <= b[1]), default=0)


def _shared(w) -> list[tuple]:
    """Bridges that carry streets: their outline, and how high up the highest of the streets is. Trains no higher than those run on the bridge's own deck, as over the
    Manhattan Bridge, and are bridges.py's. In Chicago they run over the roofs of the streetcars, a level up."""
    near = w.data["near"]
    decks = [q for f in near.get("infrastructure", []) if f.props.get("subtype") == "bridge" and f.geom.geom_type in ("Polygon", "MultiPolygon") for q in getattr(f.geom, "geoms", [f.geom]) if q.area > 60]
    roads = [f for f in near.get("segment", []) if f.props.get("class") in surface.CARRIAGE and f.geom.geom_type == "LineString"]
    if not decks or not roads:
        return []
    tree, out = shapely.STRtree([f.geom for f in roads]), []
    for q in decks:
        high = []
        for i in tree.query(q, predicate="intersects"):
            inn = roads[i].geom.intersection(q)
            if inn.length > .4 * max(math.sqrt(q.area), 1):  # (not one that only passes under it)
                t = roads[i].geom.project(inn.interpolate(.5, normalized=True) if inn.geom_type == "LineString" else inn.representative_point(), normalized=True)
                if any("is_bridge" in (r.get("values") or []) and (b := r.get("between") or [0.0, 1.0])[0] <= t <= b[1] for r in roads[i].props.get("road_flags") or []):
                    high.append(_rank(roads[i], t))
        if high:
            out.append((q.buffer(1), max(high)))
    return out


def find(w) -> None:
    """w.data["elevated"]: its lines and platforms, taken off the list of what bridges.py makes bridges of."""
    if (w.place.get("cc") or "").upper() not in WHERE:
        return
    lines, seen, rides, shared = [], set(), [], _shared(w)
    for scope in ("near", "mid"):
        for f in w.data[scope].get("segment", []):
            if f.props.get("subtype") != "rail" or f.props.get("class") not in LINES or f.props["id"] in seen or f.geom.geom_type != "LineString":
                continue
            seen.add(f.props["id"])
            box = shapely.box(-THROUGH - 200, -THROUGH - 200, THROUGH + 200, THROUGH + 200)
            for a, b in _levels(f):
                g = shapely.ops.substring(shapely.force_2d(f.geom), a, b, normalized=True)
                for deck, high in shared:
                    on = g.intersection(deck)
                    if on.length > 5 and _rank(f, f.geom.project(on.representative_point(), normalized=True)) <= high:
                        rides += [replace(f, geom=q, props={**f.props, "id": f"{f.props['id']}#{len(rides)}", "road_flags": [dict(values=["is_bridge"], between=None)], "level_rules": [dict(value=int(high), between=None)]})
                                  for q in getattr(on, "geoms", [on]) if q.geom_type == "LineString" and q.length > 1]
                        g = g.difference(deck)
                for q in getattr(g.intersection(box), "geoms", [g.intersection(box)]):
                    if q.geom_type == "LineString" and q.length > .5:
                        lines.append((q, f.name or ""))
    if sum(q.length for q, _ in lines) < 60:
        return
    whole = shapely.union_all([q for q, _ in lines])
    shapely.prepare(whole)
    near = w.data["near"]
    near["segment"] = [*near["segment"], *rides]
    ours = lambda f: f.props.get("class") in ("trestle", "bridge", "viaduct") and f.geom.geom_type in ("Polygon", "MultiPolygon") and f.geom.intersection(whole.buffer(5)).area > .6 * f.geom.area and "movable" not in str(f.props.get("source_tags"))
    stops = [f for f in near.get("infrastructure", []) if f.props.get("class") == "platform" and f.geom.geom_type in ("Polygon", "MultiPolygon") and f.geom.distance(whole) < 2.6 and not str(dict(f.props.get("source_tags") or []).get("level", "")).startswith("-")]
    stops = [q for f in stops for q in getattr(f.geom, "geoms", [f.geom]) if q.area > 60 and whole.intersection(q.buffer(3)).length > 25]
    mine = {f.props["id"] for f in near.get("infrastructure", []) if ours(f)} | seen
    w.data["elevated"] = dict(lines=lines, stops=stops, own=mine)
    w.data["elevated_own"] = mine


def _tangent(c: np.ndarray) -> np.ndarray:
    t = np.gradient(c, axis=0)
    return t / np.maximum(np.hypot(*t.T), 1e-9)[:, None]


def _calm(y: np.ndarray) -> np.ndarray:
    """The highest line under this one that nowhere climbs faster than a train can."""
    k = np.arange(len(y)) * GRADE
    for way in (1, -1):
        y = np.minimum.accumulate((y - way * k)[::way])[::way] + way * k
    return y


def _heights(w, c: np.ndarray, B) -> tuple[np.ndarray, np.ndarray]:
    """The top of the rail along a line, and where a bridge has rails of its own."""
    from . import geo
    street = ndimage.median_filter(w.height(c[:, 0], c[:, 1]), 31, mode="nearest")
    if len(c) > 40:  # a river or a cutting it goes over is not the street
        street = np.maximum(street, ndimage.gaussian_filter1d(ndimage.grey_closing(street, 181, mode="nearest"), 20, mode="nearest"))
    y, held = np.full(len(c), np.nan), np.zeros(len(c), bool)
    scan, g = (w.data.get("scans") or [None])[0], w.grids[0]
    if scan is not None:
        n = np.column_stack([-_tangent(c)[:, 1], _tangent(c)[:, 0]])
        tops = []
        for v in (-1.0, 0.0, 1.0):
            p = c + n * v
            r, k = (np.clip(np.rint(q).astype(int), 0, g.n - 1) for q in g.rc(*p.T))
            tops.append(np.where(g.contains(*p.T, 3), scan.surface[r, k] - w.origin_elevation - geo.drop((p**2).sum(1)), np.nan))
        top = np.nanmax(np.nan_to_num(np.array(tops), nan=-1e4), 0)
        top = np.where((top > street + 4.6) & (top < street + 14), top, np.nan)  # the street seen between two ties, and houses that lean over it
        if np.isfinite(top).mean() > .15:
            k = np.arange(len(c))
            run = ndimage.percentile_filter(np.interp(k, k[np.isfinite(top)], top[np.isfinite(top)]), 25, 9, mode="nearest")
            # trains and the bridges of stations stand over it, and nothing on it climbs like that: the highest line under them all that rises no faster than a train can
            y = np.where(ndimage.distance_transform_edt(~np.isfinite(top)) < 60, _calm(run), np.nan)
    guess = street + 6.7
    if np.isfinite(y).any():
        k = np.arange(len(c))
        over = float(np.median((y - street)[np.isfinite(y)]))
        far = ndimage.distance_transform_edt(~np.isfinite(y))
        at = np.isfinite(y) | (far > 60)  # past what the laser covers it goes over by degrees to as high over the street as it is elsewhere
        guess = np.interp(k, k[at], np.where(np.isfinite(y), y, street + over)[at])
    y = ndimage.gaussian_filter1d(guess, 14, mode="nearest") if len(c) > 3 else guess
    for b in B:
        if b.more.get("form") != "el" or b.outline is None:
            continue
        top = b.more["top"] if "top" in b.more else b.y + b.more["over"]
        on = shapely.contains_xy(b.outline, *c.T)
        if on.any():
            k, own = np.arange(len(c)), np.array([np.interp(b.s[np.argmin(((b.c - p) ** 2).sum(1))], b.s, top) for p in c[on]]) + TIE
            off = np.interp(k, k[on], own - y[on])
            near = np.clip(1 - ndimage.distance_transform_edt(~on) / 45, 0, 1)
            y = np.where(on, np.interp(k, k[on], own), y + off * near * near * (3 - 2 * near))
            held |= on
    return y, held


def ashore(lines, B) -> list:
    """What is left of the tracks where a great bridge takes them: they ride on its deck there. New York's over the Manhattan Bridge stood a second
    time on low columns below it, across a park and out into the river."""
    decks = []
    for b in B:
        if b.more.get("form") != "el" and not b.rail and len(b.c) > 1 and b.length > 80:
            wide = 2 * float(np.max(b.half)) + 4
            decks.append((shapely.LineString(b.c).buffer(wide / 2, cap_style="flat"), wide))
    out = []
    for g, name in lines:
        for deck, wide in decks:
            if g.intersection(deck).length > max(80, 2.5 * wide):  # (along it, and not across below it)
                g = g.difference(deck)
        out += [(q, name) for q in getattr(g, "geoms", [g]) if q.geom_type == "LineString" and q.length > .5]
    return out


def lay(w) -> None:
    """Its heights, its columns, its platforms and the ways through."""
    E = w.data.get("elevated")
    if not E:
        return
    B = w.data.get("bridges") or []
    E["lines"] = ashore(E["lines"], B)
    tracks = []
    for g, name in E["lines"]:
        inn = g.intersection(shapely.box(-REACH, -REACH, REACH, REACH))
        for q in getattr(inn, "geoms", [inn]):
            if q.geom_type != "LineString" or q.length < 2:
                continue
            n = max(int(round(q.length)), 2)
            c = shapely.get_coordinates(shapely.line_interpolate_point(q, np.linspace(0, q.length, n + 1)))
            y, held = _heights(w, c, B)
            tracks.append(Track(c, y, _tangent(c), name, held))
    if not tracks:
        del w.data["elevated"]
        return
    _meet(tracks)
    E["tracks"] = tracks
    E["bents"] = _bents(w, tracks)
    E["platforms"] = _platforms(w, E["stops"], tracks)
    E["ways"] = _ways(w, E, tracks)
    long = sum(len(t.c) for t in tracks)
    w.note("elevated railway", "mapped", "OpenStreetMap contributors, via Overture Maps", f"{long / 1000:.1f} km of track and {len(E['platforms'])} platforms; the height of the rail from the laser where it was flown. How the steel is put together, stairs and roofs follow the usual build, and the trains keep a timetable of their own")


def _meet(tracks) -> None:
    """Where one line goes on from another, and where two run side by side, the rails are level."""
    P = np.concatenate([t.c for t in tracks])
    for turn in range(3):
        Y = np.concatenate([t.y for t in tracks])
        tree = shapely.STRtree(shapely.points(P))
        for t in tracks:
            i, j = tree.query(shapely.points(t.c), predicate="dwithin", distance=5.2)
            if turn == 0:  # over one of two the laser met a train: the lower is right
                least = t.y.copy()
                np.minimum.at(least, i, Y[j])
                t.y = np.where(t.held, t.y, _calm(least))
                continue
            many = np.bincount(i, minlength=len(t.c))
            mean = np.bincount(i, Y[j], minlength=len(t.c)) / np.maximum(many, 1)
            t.y = np.where(t.held, t.y, ndimage.gaussian_filter1d(np.where(many > 0, mean, t.y), 6, mode="nearest"))


def _beside(tracks, p, t, wide=9.5):
    """How far to the right of p other tracks lie that run the same way, among them the one through p itself."""
    n, out = np.array([-t[1], t[0]]), []
    for q in tracks:
        d = q.c - p
        along = np.abs(d @ t)
        i = int(np.argmin(along + 1e3 * (np.abs(d @ n) > wide)))
        if along[i] < .8 and abs(q.t[i] @ t) > .9:
            out.append(float(d[i] @ n))
    return sorted(out)


def _bents(w, tracks) -> list[dict]:
    """Where the columns stand: on both sides of the traffic, clear of the streets that cross, of houses and of water."""
    near = w.data["near"]
    roads = [f for f in near.get("segment", []) if f.props.get("subtype") == "road" and f.props.get("class") in surface.CARRIAGE and f.geom.geom_type == "LineString" and not surface.raised(f)]
    tree = shapely.STRtree([f.geom for f in roads]) if roads else None
    houses = [q[0] for q in w.data.get("footprints") or []] or [f.geom for f in near.get("building", [])]
    solid = shapely.STRtree(houses) if houses else None
    wet = [(w.grids[r], m.astype(np.float32)) for r, m in (w.data.get("wet") or {}).items() if r < 2 and m is not None]
    out: list[dict] = []

    def street(m, t):
        """The street that runs under it: how far to the right its middle lies, and half its width. And those that cross here."""
        under, cross = None, []
        for i in (tree.query(shapely.Point(m).buffer(26)) if tree is not None else []):
            f = roads[i]
            s = f.geom.project(shapely.Point(m))
            a, b = (np.array(f.geom.interpolate(np.clip(s + e, 0, f.geom.length)).coords[0][:2]) for e in (-3, 3))
            if (l := np.hypot(*(b - a))) < .5:
                continue
            d, half = (b - a) / l, surface.width_of(f) / 2
            if abs(d @ t) > .85:
                off = float(((a + b) / 2 - m) @ np.array([-t[1], t[0]]))
                if abs(off) < half + 1 and abs(((a + b) / 2 - m) @ t) < 9 and (under is None or half > under[1]):
                    under = (off, half)
            elif abs(d @ t) < .8:
                cross.append(f.geom.buffer(half + .7, cap_style="flat"))
        return under, cross

    def stands(p, cross) -> bool:
        q = shapely.Point(p)
        if any(c.contains(q) for c in cross) or solid is not None and len(solid.query(q.buffer(.3), predicate="intersects")):
            return False
        return not any(m is not None and g.contains(p[0], p[1], 2) and float(g.sample(m, p[0], p[1])) > .3 for g, m in wet)

    for k in sorted(range(len(tracks)), key=lambda k: -len(tracks[k].c)):
        tr = tracks[k]
        i = 5.0
        while i < len(tr.c) - 3:
            if tr.held[int(i)]:
                i += 2
                continue
            for d in (0, 1.5, -1.5, 3, -3, 4.5, -4.5, 6, -6):
                j = int(np.clip(i + d, 0, len(tr.c) - 1))
                p, t = tr.c[j], tr.t[j]
                v = _beside(tracks, p, t) or [0.0]
                l = r = 0.0
                for q in v:  # only those with no gap between
                    if 0 < q - r < 6.5:
                        r = q
                for q in v[::-1]:
                    if 0 < l - q < 6.5:
                        l = q
                n = np.array([-t[1], t[0]])
                m = p + n * (l + r) / 2
                if any(np.hypot(*(m - o["m"])) < 9.5 for o in out):
                    break
                under, cross = street(m, t)
                least = (r - l) / 2 + .95
                if under:
                    c, reach = under[0], float(np.clip(under[1] - 2.55, least + abs(under[0]), max(6.6, least + abs(under[0]))))
                else:
                    c, reach = 0.0, least
                feet = [m + n * (c - reach), m + n * (c + reach)]
                good = [stands(f, cross) for f in feet]
                if all(good) or d == -6 and any(good):
                    y = float(tr.y[j])
                    out.append(dict(m=m, t=t, y=y, feet=[f if ok else None for f, ok in zip(feet, good)], ends=[m + n * min((l - r) / 2 - .95, c - reach), m + n * max((r - l) / 2 + .95, c + reach)], street=under is not None))
                    break
            i += BENT
    return out


def _platforms(w, stops, tracks) -> list[dict]:
    out = []
    for q in stops:
        q = q.simplify(.15)
        best = min(tracks, key=lambda t: float(np.median(np.sort(shapely.distance(shapely.points(t.c), q))[:20])))
        d = shapely.distance(shapely.points(best.c), q)
        i = np.flatnonzero(d < d.min() + 1.2)
        if d.min() > 4 or len(i) < 20:
            continue
        q = q.difference(shapely.union_all([shapely.LineString(t.c).buffer(1.52) for t in tracks if shapely.LineString(t.c).distance(q) < 1.6] or [shapely.Point(9e6, 9e6)]))  # (drawn by hand, some lie under the train)
        q = max(getattr(q, "geoms", [q]), key=lambda a: a.area)
        if q.geom_type == "Polygon" and q.area > 50:
            out.append(dict(outline=q, y=float(np.median(best.y[i])) + FLOOR, track=best, near=i, slope=float(np.polyfit(i, best.y[i], 1)[0]) if len(i) > 5 else 0.0))
    return out


def _ways(w, E, tracks) -> list[dict]:
    """Whole ways through for the trains. Each line on the map is drawn the way its trains run; at a junction the longest way on that crosses nothing twice."""
    box, S = shapely.box(-THROUGH, -THROUGH, THROUGH, THROUGH), []
    for g, name in E["lines"]:
        q = g.intersection(box)
        for r in getattr(q, "geoms", [q]):
            if r.geom_type == "LineString" and r.length > .5:
                S.append((np.asarray(r.coords)[:, :2], name, r.length))
    if not S:
        return []
    starts, stops = np.array([s[0][0] for s in S]), np.array([s[0][-1] for s in S])
    turn = lambda i, j: float(np.clip(_unit(S[i][0][-1] - S[i][0][-2]) @ _unit(S[j][0][1] - S[j][0][0]), -1, 1))
    after = {i: [int(j) for j in np.flatnonzero(np.hypot(*(starts - stops[i]).T) < .6) if j != i and turn(i, j) > .5] for i in range(len(S))}
    left, out = set(range(len(S))), []

    def longest(first):
        best, tries, stack = ([], 0.0), 0, [([first], S[first][2])]
        while stack and tries < 4000:
            path, l = stack.pop()
            tries += 1
            if l > best[1]:
                best = (path, l)
            been = [starts[i] for i in path[1:]] + [stops[i] for i in path[:-1]]
            for j in after[path[-1]] if np.hypot(*(stops[path[-1]] - starts[first])) > .6 else []:  # (a ring is closed where it began)
                if j in left and j not in path and not any(np.hypot(*(stops[j] - q)) < .6 for q in been):
                    stack.append(([*path, j], l + S[j][2]))
        return best

    while left:
        first = [i for i in left if not any(i in after[j] for j in left)] or list(left)
        path, l = max((longest(i) for i in first), key=lambda q: q[1])
        left -= set(path)
        if l < 350:
            break
        c = np.concatenate([S[i][0] for i in path])
        c = c[np.r_[True, np.hypot(*np.diff(c, axis=0).T) > .05]]
        ln = shapely.LineString(c)
        loop = bool(np.hypot(*(c[0] - c[-1])) < .6)
        edge = lambda p: max(abs(p[0]), abs(p[1])) > THROUGH - 5
        if not loop and not (edge(c[0]) and edge(c[-1])):
            continue  # it would end in mid air
        d = np.linspace(0, ln.length, int(ln.length / 1.5) + 1)
        p = shapely.get_coordinates(shapely.line_interpolate_point(ln, d))
        P, Y = np.concatenate([t.c for t in tracks]), np.concatenate([t.y for t in tracks])
        at, far = shapely.STRtree(shapely.points(P)).query_nearest(shapely.points(p), return_distance=True, all_matches=False)
        y = Y[at[1]]
        inn = far < 1.0
        if not inn.any():
            continue
        k = np.arange(len(p))
        street = ndimage.grey_closing(ndimage.median_filter(w.height(*p.T), 41, mode="nearest"), 121, mode="nearest")
        y = np.where(inn, y, street + np.interp(k, k[inn], (y - street)[inn]))
        y = ndimage.gaussian_filter1d(y, 3, mode="nearest")
        keep = np.r_[True, np.zeros(len(p) - 2, bool), True]
        t = _tangent(p)
        bend = np.abs(_cross(np.roll(t, 1, 0), t)) > .004
        keep |= ndimage.binary_dilation(bend, iterations=2) | (k % 4 == 0)
        halts = []
        for q in E["platforms"]:
            m = q["outline"].centroid
            s = ln.project(m)
            here = np.array(ln.interpolate(s).coords[0][:2])
            if q["outline"].distance(ln) < 2.2:
                i = min(int(s / ln.length * (len(p) - 1)), len(p) - 1)
                side = 1 if (np.array([m.x, m.y]) - here) @ np.array([-t[i][1], t[i][0]]) > 0 else -1
                if not any(abs(s - h[0]) < 60 for h in halts):
                    halts.append((float(s), side))
        halts.sort()
        names = dict.fromkeys(S[i][1] for i in path)
        out.append(dict(line=np.column_stack([p[:, 0], y, p[:, 1]])[keep], loop=loop, stops=[round(h[0], 1) for h in halts], sides=[h[1] for h in halts], name=" / ".join(n for n in names if n)))
    return out


def _cross(a, b):
    return a[..., 0] * b[..., 1] - a[..., 1] * b[..., 0]


def _unit(v):
    return v / max(float(np.hypot(*v)), 1e-9)


def pack(w) -> dict | None:
    """What the page needs to run trains: their ways, the stops and on which side the platform is."""
    E = w.data.get("elevated")
    if not E or not E.get("ways"):
        return None
    line = {0: "pink", 1: "brown"}
    return dict(seed=7, tracks=[dict(id=i, line=np.round(q["line"], 3).tolist(), loop=q["loop"], stops=q["stops"], sides=q["sides"], name=f"{line.get(i % 2)}: {q['name']}", stock="cta") for i, q in enumerate(E["ways"])])


def columns(w) -> list[tuple[float, float]]:
    """Where a car must not park and nobody walks."""
    return [(float(f[0]), float(f[1])) for b in (w.data.get("elevated") or {}).get("bents") or [] for f in b["feet"] if f is not None]


def over(w) -> list:
    """The ground under it, where a laser from above sees steel and takes it for tall trees."""
    E = w.data.get("elevated") or {}
    return [shapely.LineString(t.c).buffer(5.5) for t in E.get("tracks") or [] if len(t.c) > 1] + [p["outline"].buffer(3) for p in E.get("platforms") or []]


# ------------------------------------------------------------------------------------------------ the steel

def stand(w, out: K.Kit) -> None:
    E = w.data.get("elevated")
    if not E or not E.get("tracks"):
        return
    town = str(w.place)
    paint = next((c for n, c in PAINT.items() if n in town), GREEN)
    rng = np.random.default_rng(5)
    M = K.Kit({BLANK: (K.CONCRETE, "#9b968c", 0), TRIM: (K.CONCRETE, "#9b968c", 0), ACCENT: (K.PLATE, paint, 0), SHEET: (K.METAL, "#c9c6ba", 0), TIMBER: (K.WOOD, "#6b5a49", 0)})
    for b in E["bents"]:
        _bent(w, M, b)
    tracks, decks = E["tracks"], [p["outline"] for p in E["platforms"]]
    for i, t in enumerate(tracks):
        _track(M, t, tracks, i, decks, rng)
    for p in E["platforms"]:
        _platform(w, M, p, E, rng)
    out.join(M)


def _painted(M, colour, kind=ACCENT, stuff=K.METAL):
    from .greats import wearing
    return wearing(M, **{{ACCENT: "ACCENT", TIMBER: "TIMBER", SHEET: "SHEET"}[kind]: (stuff, colour, 0)})


def _bent(w, M, b) -> None:
    from . import bridges, ornament as o
    top = b["y"] - TIE - .22
    deep, n = 1.15, np.array([-b["t"][1], b["t"][0]])
    a, z = b["ends"]
    P = lambda p, y: (float(p[0]), float(y), float(p[1]))
    M.bar(P(a - n * .25, top - deep / 2), P(z + n * .25, top - deep / 2), .46, deep, K.BOX, ACCENT, up=(0, 1, 0))
    for f, s in zip(b["feet"], (1, -1)):
        if f is None:
            continue
        low = float(w.height(f[0], f[1])[0])
        deck = float(bridges.deck_height(w, np.array([f[0]]), np.array([f[1]]))[0]) if w.data.get("bridges") else np.nan
        low = deck if np.isfinite(deck) and deck < b["y"] - 3 else low
        way = (b["t"][0], 0, b["t"][1])
        M.bar(P(f, low - .2), P(f, top - deep), .46, .42, K.BOX, ACCENT, up=way)
        with _painted(M, "#1f1e1d", stuff=K.PLATE):  # black at the foot, where salt and bumpers reach, and a stripe over that
            M.bar(P(f, low), P(f, low + 1.0), .475, .435, K.BOX, ACCENT, up=way)
            M.bar(P(f, low + 1.22), P(f, low + 1.36), .475, .435, K.BAR, ACCENT, up=way)
        o.lathe(M, (float(f[0]), float(f[1])), [(.52, low - .3), (.52, low + .1), (.44, low + .19), (0, low + .2)], 14, BLANK, crease=2)
        if b["street"]:  # its knee: a plate cut to a quarter of a circle, with a flange round the edge
            r = min(1.7, max(top - deep - low - 3.2, .8))
            Q = [(f + n * s * r * (1 - math.cos(q)), top - deep - r * (1 - math.sin(q))) for q in np.linspace(0, math.pi / 2, 8)]
            for (u, yu), (v, yv) in zip(Q, Q[1:]):
                M.bar(P(u, yu), P(v, yv), .3, .05, K.BAR, ACCENT, up=way if abs(yu - yv) < 1e-6 else None)
                for e in (1, -1):
                    N, d = np.array([way[0] * e, 0.0, way[2] * e]), np.asarray(b["t"], float) * e * .03
                    tri = [P(f + d, top - deep), P(u + d, yu), P(v + d, yv)]
                    turn = np.cross(np.subtract(tri[1], tri[0]), np.subtract(tri[2], tri[0]))
                    if np.linalg.norm(turn) > 1e-6:
                        M.face(tri if turn @ N > 0 else tri[::-1], N, ACCENT)


def _stations(t: Track, a: int, z: int) -> list[int]:
    """Few along the straight, many round a bend."""
    out, i = [a], a
    while i < z:
        ahead = min(i + 6, z)
        step = ahead - i if abs(_cross(t.t[i], t.t[ahead])) < .012 else 2
        i = min(i + step, z)
        out.append(i)
    return out


def _track(M, t: Track, tracks, k: int, decks, rng) -> None:
    n = t.n
    at = lambda i, v, h: (float(t.c[i, 0] + n[i, 0] * v), float(t.y[i] + h), float(t.c[i, 1] + n[i, 1] * v))
    # what lies to either side: another track, a platform, or nothing but air
    probe, sides = range(0, len(t.c), 6), {}
    for i in probe:
        v = [q for q in _beside(tracks, t.c[i], t.t[i], 6.4) if abs(q) > 2.4]
        room = lambda s: min([abs(q) for q in v if q * s > 0], default=99.0)
        by = {}
        for s in (1, -1):
            p = shapely.Point(*(t.c[i] + n[i] * s * 2.6))
            by[s] = ("track", room(s)) if room(s) < 6.4 else ("deck", 0) if any(d.distance(p) < .9 for d in decks) else ("air", 0)
        sides[i] = by
    free = ~t.held
    own, many = ndimage.label(free)
    for r in range(1, many + 1):
        on = np.flatnonzero(own == r)
        a, z = int(on[0]), int(on[-1])
        S = _stations(t, a, z)
        for i, j in zip(S, S[1:]):
            by = sides[min(i // 6 * 6, probe[-1])]
            for v in (-.78, .78):  # the girders, and on them everything else
                M.bar(at(i, v, -TIE - .2 - .5), at(j, v, -TIE - .2 - .5), .3, 1.0, K.ROLLED, ACCENT, up=(0, 1, 0))
            M.bar(at(i, -.7, -TIE - .75), at(i, .7, -TIE - .75), .16, .4, K.ROLLED, ACCENT, up=(0, 1, 0))
            for v in (-GAUGE / 2, GAUGE / 2):
                with _painted(M, "#77695c"):
                    M.bar(at(i, v, -.09), at(j, v, -.09), .07, .17, K.ROLLED, ACCENT, up=(0, 1, 0))
            out = next((s for s in (1, -1) if by[s][0] == "air"), next((s for s in (1, -1) if by[s][0] == "track"), 1))
            with _painted(M, "#4d4741"):  # the rail the current comes by, on the side nobody waits
                M.bar(at(i, out * 1.24, .0), at(j, out * 1.24, .0), .08, .12, K.ROLLED, ACCENT, up=(0, 1, 0))
            for v in (-1.02, 1.02):
                M.bar(at(i, v, -.13), at(j, v, -.13), .18, .2, K.PLANK, TIMBER, up=(0, 1, 0))
            for s in (1, -1):
                kind, far = by[s]
                if kind == "track" and any(np.hypot(*(q.c - t.c[i]).T).min() < far + .3 for q in tracks[k + 1:]) and far < 5.4:  # planks to walk on between the two
                    for v in np.arange(1.52, far - 1.5, .29):
                        M.bar(at(i, s * v, -.13), at(j, s * v, -.13), .25, .06, K.PLANK, TIMBER, up=(0, 1, 0))
                    M.bar(at(i, s * 1.3, -TIE - .1), at(i, s * (far - 1.3), -TIE - .1), .2, .2, K.PLANK, TIMBER, up=(0, 1, 0))
                elif kind == "air":
                    for v in (1.55, 1.83, 2.11):
                        M.bar(at(i, s * v, -.13), at(j, s * v, -.13), .25, .06, K.PLANK, TIMBER, up=(0, 1, 0))
                    for h in (.52, 1.0):
                        M.bar(at(i, s * 2.27, h), at(j, s * 2.27, h), .045, .045, K.ROD, ACCENT)
        for i in range(a, z + 1, 2):  # posts of the railing, and the beams that hold the planks
            by = sides[min(i // 6 * 6, probe[-1])]
            for s in (1, -1):
                if by[s][0] == "air":
                    M.bar(at(i, s * 1.1, -.27), at(i, s * 2.3, -.27), .16, .2, K.PLANK, TIMBER, up=(0, 1, 0))
                    M.bar(at(i, s * 2.27, -.3), at(i, s * 2.27, 1.0), .05, .05, K.BAR, ACCENT)
        for q in np.arange(a + .3, z, TIES):  # no two ties quite alike
            i = int(q)
            f, half = q - i, 1.3 + rng.uniform(-.05, .05)
            j = min(i + 1, len(t.c) - 1)
            p = lambda v: tuple(np.array(at(i, v, -TIE + .02 + rng.uniform(-.01, .01))) * (1 - f) + np.array(at(j, v, -TIE + .02)) * f)
            with _painted(M, ("#544538", "#5e5044", "#66594c", "#4a3d33")[int(rng.integers(4))], TIMBER, K.WOOD):
                M.bar(p(-half), p(half), .2, .2, K.PLANK, TIMBER, up=(0, 1, 0))


def _platform(w, M, p: dict, E, rng) -> None:
    """Boards on beams, a blue edge that one's feet feel, a railing or a wind screen along the back, a roof over the middle of it, and stairs."""
    q, y, tr = p["outline"], p["y"], p["track"]
    line = shapely.LineString(tr.c)
    d0 = q.distance(line)
    ring = np.asarray(shapely.geometry.polygon.orient(q, 1).exterior.coords)[:-1]
    s0, s1 = float(min(p["near"])), float(max(p["near"]))
    lift = lambda x, z: y + (np.clip(line.project(shapely.Point(x, z)), s0, s1) - (s0 + s1) / 2) * p["slope"]
    with _painted(M, "#a39a8b", TIMBER, K.CONCRETE) if rng.random() < .3 else _painted(M, "#857565", TIMBER, K.WOOD):
        _slab(M, q, lift, TIMBER)
    edge = q.intersection(line.buffer(d0 + .62, cap_style="flat"))
    for e in getattr(edge, "geoms", [edge]):
        if e.geom_type == "Polygon" and e.area > 2:
            with _painted(M, "#3b8fc0", SHEET, K.PLASTER):
                _slab(M, e, lambda x, z: lift(x, z) + .012, SHEET, .012)
    # along it: how far the middle is from the track, and which side
    i0 = int((s0 + s1) / 2)
    c = np.array(q.centroid.coords[0])
    side = 1 if (c - tr.c[i0]) @ tr.n[i0] > 0 else -1
    P = lambda s, v, h: (lambda i, f: (float((tr.c[i] * (1 - f) + tr.c[i + 1] * f + tr.n[i] * side * v)[0]), float(lift(*(tr.c[i] + tr.n[i] * side * v)) + h), float((tr.c[i] * (1 - f) + tr.c[i + 1] * f + tr.n[i] * side * v)[1])))(min(int(s), len(tr.c) - 2), min(s, len(tr.c) - 1.001) - min(int(s), len(tr.c) - 2))

    def reach(s):
        i = min(int(s), len(tr.c) - 1)
        cut = shapely.LineString([tr.c[i], tr.c[i] + tr.n[i] * side * 14]).intersection(q)
        cut = max(getattr(cut, "geoms", [cut]), key=lambda g: g.length, default=None)
        if cut is None or cut.is_empty or cut.geom_type != "LineString":
            return None
        v = sorted((np.asarray(cut.coords)[:, :2] - tr.c[i]) @ tr.n[i] * side)
        return float(v[0]), float(v[-1])
    S = [s for s in np.arange(s0 + .6, s1 - .4, 2.4) if reach(s) and reach(s)[1] - reach(s)[0] > 1.0]
    if len(S) < 6:
        return
    R = {s: reach(s) for s in S}
    both = any(t is not tr and shapely.LineString(t.c).distance(q) < 2.4 for t in E["tracks"])  # an island, with trains on both sides
    cream = "#c8c4b4"
    a, z = S[0] + .2 * (S[-1] - S[0]), S[0] + .8 * (S[-1] - S[0])
    stairs = [] if both else _stairs(w, M, p, S, R, P, lift, tr, side)
    for s, e in zip(S, S[1:]):
        if e - s > 3:
            continue
        r, u = R[s], R[e]
        if not both:
            v0, v1 = r[1] - .1, u[1] - .1
            if not any(k0 - .3 < (s + e) / 2 < k1 + .3 for k0, k1 in stairs):
                M.bar(P(s, v0, .02), P(s, v0, 1.2), .06, .06, K.BAR, ACCENT)
                for h in (.62, 1.18):
                    M.bar(P(s, v0, h), P(e, v1, h), .05, .05, K.BAR, ACCENT)
                M.bar(P(s, v0, .6), P(e, v1, .6), .02, 1.0, K.RAIL, ACCENT, size=.13)
            M.bar(P(s, v0 - .25, -.42), P(e, v1 - .25, -.42), .25, .55, K.ROLLED, ACCENT, up=(0, 1, 0))
        M.bar(P(s, r[0] + .1, -.3), P(s, r[1] - .1, -.3), .16, .3, K.ROLLED, ACCENT, up=(0, 1, 0))
        if a <= s <= z:  # the roof: two sheets that fall to a gutter over the posts, so that rain leaves by them
            mid = lambda q: (q[0] + q[1]) / 2 if both else q[1] - min(.9, .3 * (q[1] - q[0]))
            with _painted(M, "#aeb1a9", SHEET):
                for l, h in ((lambda q: q[0] + .12, 3.35), (lambda q: q[1] + .1, 3.2)):
                    A = [P(s, mid(r), 2.95), P(e, mid(u), 2.95), P(e, l(u), h), P(s, l(r), h)]
                    for up in (0, .07):
                        _face(M, [(x, yy + up, zz) for x, yy, zz in A], SHEET, 1 if up else -1)
                    M.bar(tuple(np.array(A[3]) + [0, .03, 0]), tuple(np.array(A[2]) + [0, .03, 0]), .05, .16, K.BOX, SHEET, up=(0, 1, 0))
            with _painted(M, cream):
                if round((s - S[0]) / 2.4) % 2 == 0:
                    M.bar(P(s, mid(r), 0), P(s, mid(r), 2.95), .16, .16, K.BOX, ACCENT)
                    for l, h in ((r[0] + .2, 3.28), (r[1], 3.14)):
                        M.bar(P(s, mid(r), 2.7), P(s, l, h - .06), .09, .16, K.ROLLED, ACCENT, up=(0, 1, 0))
    if not both:  # what holds its back up, where nothing is in the way
        houses = shapely.STRtree([f[0] for f in w.data.get("footprints") or []] or [shapely.Point(9e6, 9e6)])
        roads = shapely.union_all([f.geom.buffer(surface.width_of(f) / 2 + .5, cap_style="flat") for f in w.data["near"].get("segment", []) if f.props.get("class") in surface.CARRIAGE and f.geom.distance(q) < 12 and not surface.raised(f)] or [shapely.Point(9e6, 9e6)])
        for s in S[2::6]:
            f = P(s, R[s][1] - .35, -.7)
            pt = shapely.Point(f[0], f[2])
            if roads.contains(pt) or len(houses.query(pt.buffer(.4), predicate="intersects")):
                continue
            M.bar((f[0], float(w.height(f[0], f[2])[0]) - .2, f[2]), f, .3, .3, K.LACED, ACCENT)


def _face(M, pts, kind, up) -> None:
    from . import ornament as o
    m = np.mean(np.array(pts), 0) - [0, up * 5, 0]
    o.pane(M, pts, kind, tuple(m))


def _slab(M, q, lift, kind, thick=.12) -> None:
    from .buildings import triangles
    for tri in triangles(q):
        _face(M, [(x, lift(x, z), z) for x, z in tri], kind, 1)
        if thick > .05:
            _face(M, [(x, lift(x, z) - thick, z) for x, z in tri], kind, -1)
    if thick > .05:
        from . import ornament as o
        c = q.representative_point()
        ring = np.asarray(q.exterior.coords)[:, :2]
        for a, b in zip(ring, ring[1:]):
            if np.hypot(*(b - a)) > .02:
                m, n = (a + b) / 2, np.array([-(b - a)[1], (b - a)[0]]) / np.hypot(*(b - a)) * .05
                n = n if q.contains(shapely.Point(m + n)) else -n
                o.pane(M, [(a[0], lift(*a), a[1]), (b[0], lift(*b), b[1]), (b[0], lift(*b) - thick, b[1]), (a[0], lift(*a) - thick, a[1])], kind, (float((m + n)[0]), y0 - thick / 2 if (y0 := lift(*m)) else 0.0, float((m + n)[1])))


def _stairs(w, M, p, S, R, P, lift, tr, side) -> list[tuple[float, float]]:
    """Two flights down to the pavement, along the back of the platform where there is room between it and the houses. Where along it they leave it."""
    houses = shapely.STRtree([f[0] for f in w.data.get("footprints") or []] or [shapely.Point(9e6, 9e6)])
    roads = shapely.union_all([f.geom.buffer(surface.width_of(f) / 2, cap_style="flat") for f in w.data["near"].get("segment", []) if f.props.get("class") in surface.CARRIAGE and f.geom.distance(p["outline"]) < 14 and not surface.raised(f)] or [shapely.Point(9e6, 9e6)])
    out, wide, mid = [], 1.5, (S[0] + S[-1]) / 2
    for way, order in ((1, sorted((s for s in S if s < mid), key=lambda s: abs(s - (S[0] + 6)))), (-1, sorted((s for s in S if s > mid), key=lambda s: abs(s - (S[-1] - 6))))):
        for s in order:
            v = R[s][1] + .15
            here = P(s, v + wide / 2, 0)
            low = float(w.height(here[0], here[2])[0]) + .12
            tall = here[1] - low
            steps = max(int(round(tall / .178)), 8)
            run, land = steps * .28 + 1.2, 1.7
            if not S[0] < s + way * (run + land) < S[-1] + 25 or s + way * (run + land) > len(tr.c) - 3 or s + way * (run + land) < 2:
                continue
            q = [P(s + way * d, v + e, 0) for d, e in ((0, 0), (run + land, 0), (run + land, wide), (0, wide))]
            foot = shapely.Polygon([(a[0], a[2]) for a in q])
            if not foot.is_valid or len(houses.query(foot, predicate="intersects")) or roads.intersection(foot).area > .3:
                continue
            level = lambda d, e, h: (lambda a: (a[0], here[1] + h, a[2]))(P(s + way * d, v + e, 0))
            pts = [level(d, e, 0) for d, e in ((0, -.1), (land, -.1), (land, wide), (0, wide))]
            with _painted(M, "#857565", TIMBER, K.WOOD):
                _slab(M, shapely.Polygon([(a[0], a[2]) for a in pts]), lambda x, z: here[1], TIMBER)
            half = steps // 2
            path = [(land, 0.0)]  # down, a landing half way, and down again
            for i in range(steps):
                d = land + i * .28 + (1.2 if i >= half else 0)
                h = -tall * (i + 1) / steps
                M.bar(level(d + .14, .06, h + .02), level(d + .14, wide - .06, h + .02), .29, .05, K.PLANK, TIMBER, up=(0, 1, 0))
                if i == half - 1:
                    path += [(d + .28, h), (d + 1.48, h)]
                    for e in np.arange(.15, wide, .27):
                        M.bar(level(d + .28, e, h), level(d + 1.48, e, h), .25, .06, K.PLANK, TIMBER, up=(0, 1, 0))
            path.append((land + steps * .28 + 1.2, -tall))
            rails = [(0.0, 0.0), *path]
            for e in (0.0, wide):
                for (d0, h0), (d1, h1) in zip(path, path[1:]):
                    M.bar(level(d0, e, h0 - .12), level(d1, e, h1 - .12), .08, .32, K.ROLLED, ACCENT, up=(0, 1, 0))
                for (d0, h0), (d1, h1) in zip(rails, rails[1:]):
                    for h in (.5, 1.0):
                        M.bar(level(d0, e, h0 + h), level(d1, e, h1 + h), .05, .05, K.ROD, ACCENT)
                    for f in np.linspace(0, 1, max(int((d1 - d0) / 1.3), 1) + 1)[:-1]:
                        d, h = d0 + (d1 - d0) * f, h0 + (h1 - h0) * f
                        M.bar(level(d, e, h - .1), level(d, e, h + 1.0), .05, .05, K.BAR, ACCENT)
            for d, h in (path[0], path[1], path[2]):
                for e in (0.0, wide):
                    a = level(d, e, h - .2)
                    M.bar((a[0], float(w.height(a[0], a[2])[0]) - .2, a[2]), a, .14, .14, K.ROLLED, ACCENT)
            out.append((min(s, s + way * land), max(s, s + way * land)))
            break
    return out
