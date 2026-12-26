"""The carriageway: the tar itself, laid as strips along each street and cut to fit where streets meet.

The ground has a point every metre and knows only "asphalt" there. What makes a road look like one lies along it: tracks where
the wheels go, a dark line of oil between them, seams between two passes of the paver, trenches dug and filled, silt by the
kerb. So every point of the road is told how far along its street it lies, how far across, and what the strip it lies on is for
(lanes.py), and the viewer (viewer/src/carriage.ts) draws the rest from that. The same strips carry the paint (markings.py)."""

from __future__ import annotations

import math
from dataclasses import dataclass, field

import numpy as np
import shapely
from scipy import spatial

from . import lanes, suburb, surface
from . import nd as ndimage

# what a strip is for, as the viewer counts them
USES = ("cars", "turn", "bus", "cycle", "park", "angled", "square", "half", "edge", "tram", "junction", "verge")
CODE = {u: i for i, u in enumerate(USES)}
TAR, CONCRETE = 0, 1
RANK = {c: i for i, c in enumerate(("motorway", "trunk", "primary", "secondary", "tertiary", "unclassified", "residential", "living_street", "service", "unknown"))}
MINOR = {"unclassified", "residential", "living_street", "service", "unknown"}
EVERY = 2.4  # metres between rows of points
GROUND = -9999.0  # for a height: wherever the ground is
COLUMNS = 11  # x, z, height, along, across, from the strip's middle, half the strip, from the kerb, use, street, to where one stops


@dataclass
class Way:
    """One street, or one bridge, from end to end: its line, and what lies across it."""
    c: np.ndarray
    x: list
    cls: str
    one: int
    town: bool
    seed: float
    half: float
    name: str | None = None
    parts: list = field(default_factory=list)  # (segment, where along the way it begins)
    bridge: object = None
    stops: list = field(default_factory=list)  # (metres along, 1 for who drives along the line and -1 for who comes against it)
    kind: int = TAR
    age: float = .5
    from_: float = 0.0  # how much of the same road lies before it

    def __post_init__(self):
        c = self.c = np.asarray(self.c, float)[:, :2]
        d = np.diff(c, axis=0)
        L = np.maximum(np.hypot(*d.T), 1e-9)
        self.s = np.r_[0, np.cumsum(L)]
        right = np.stack([-d[:, 1], d[:, 0]], 1) / L[:, None]
        a, b = np.vstack([right[:1], right]), np.vstack([right, right[-1:]])
        m = a + b
        # at a corner the edges of the two sides meet, as those of a polygon do
        self.n = m / np.maximum((m * a).sum(1), .5)[:, None]
        self.bends = self.s[1:-1][(right[1:] * right[:-1]).sum(1) < .9976]  # where it turns by more than four degrees

    @property
    def length(self) -> float:
        return float(self.s[-1])

    def at(self, s, t=0.0) -> np.ndarray:
        if self.bridge is not None:
            return self.bridge.at(s, t)
        s = np.asarray(s, float)
        return np.stack([np.interp(s, self.s, self.c[:, i]) + np.interp(s, self.s, self.n[:, i]) * t for i in (0, 1)], -1)

    def up(self, s):
        """How high it lies there: a bridge's deck, or GROUND."""
        return self.bridge.deck(s) + .012 if self.bridge is not None else np.full(np.shape(s), GROUND)

    def bend(self, s0, s1) -> float:
        """How far it turns between two places, in radians."""
        d = [self.at(min(s + .5, self.length)) - self.at(max(s - .5, 0)) for s in (s0, s1)]
        return abs(math.remainder(math.atan2(d[1][1], d[1][0]) - math.atan2(d[0][1], d[0][0]), 2 * math.pi))


def bare(s) -> bool:
    """Has nobody ever sealed it?"""
    said = {r.get("value") for r in s.props.get("road_surface") or []}
    return bool(said & {"unpaved", "gravel", "dirt"}) and "paved" not in said


def _luck(seed: float):
    return lambda n: (seed * (7.31 + 3.77 * n) + .137 * n) % 1


def ways(w, plan, skip=frozenset()) -> list[Way]:
    """The sealed streets, pieces of one street that follow each other joined into one, the greater ones first."""
    from .paving import CONCRETE as SIDEWALK, _seed, habit
    look = lanes.look(w)
    poured = habit(w).walk[0][0] == SIDEWALK  # where sidewalks are cast on the spot, so are the drives across them
    kerbed = {id(s) for s in plan.kerbed}
    pool = [s for s in plan.roads if id(s) not in skip and not bare(s)]
    key = lambda s: (s.name, s.props["class"], round(surface.width_of(s), 2), surface.one_way(s), id(s) in kerbed, bool(s.props.get("country")), str(s.props.get("section")))
    spot = lambda q: (round(q[0], 1), round(q[1], 1))
    begins: dict = {}
    for s in pool:
        begins.setdefault((spot(s.geom.coords[0]), key(s)), []).append(s)
    ends = {(spot(s.geom.coords[-1]), key(s)) for s in pool}
    left, out = {id(s): s for s in pool}, []

    def straight(a, b):
        p, q = np.asarray(a.geom.coords)[-2:, :2], np.asarray(b.geom.coords)[:2, :2]
        d, e = p[1] - p[0], q[1] - q[0]
        return d @ e > .8 * np.hypot(*d) * np.hypot(*e)

    for s in sorted(pool, key=lambda s: (spot(s.geom.coords[0]), key(s)) in ends):  # those nothing leads up to go first
        if id(s) not in left:
            continue
        chain = [left.pop(id(s))]
        while nxt := next((q for q in begins.get((spot(chain[-1].geom.coords[-1]), key(s)), ()) if id(q) in left and straight(chain[-1], q)), None):
            chain.append(left.pop(id(nxt)))
        c, parts, at = [np.asarray(s.geom.coords)[:1, :2]], [], 0.0
        for q in chain:
            parts.append((q, at))
            at += q.geom.length
            c.append(np.asarray(q.geom.coords)[1:, :2])
        c = np.concatenate(c)
        c = c[np.r_[True, np.hypot(*np.diff(c, axis=0).T) > .02]]
        if len(c) < 2:
            continue
        u, cls = _seed(s), s.props["class"]
        luck, half = _luck(u), surface.width_of(s) / 2
        town = id(s) in kerbed or not s.props.get("country")
        much = suburb.poured(w) if s.props.get("lawn") else look.concrete * (2 if cls in ("motorway", "trunk", "primary") else 1)
        if look.concrete < .05 and (cls not in MINOR or at > 150):  # where it is that rare it is some short back street: the great road past the Colosseum came out of concrete, and Reine's harbour road
            much = 0
        kind = CONCRETE if town and luck(11) < much else TAR
        if town and s.props.get("subclass") == "driveway" and poured:
            kind = CONCRETE
        if told := s.props.get("poured"):
            kind = CONCRETE if told == "concrete" else TAR
        x = s.props.get("section") or [[-half, half, "cars", surface.one_way(s)]]
        out.append(Way(c, x, cls, surface.one_way(s), town, round(u, 4), half, s.name, parts, kind=kind, age=round(.25 + .75 * luck(12) ** .7 if cls != "motorway" else .5 * luck(12), 3)))
    _one_road(out)
    out.sort(key=lambda q: (RANK.get(q.cls, 9), -q.half, -q.length))
    return out


def _one_road(ways: list[Way], turn: float = .8) -> None:
    """Where a road only gets broader, or comes into a village, it is still the same road: laid in the same years, worn alike, with or without a line down its middle. Each piece had dice of
    its own, and the tar changed its colour along a ruler laid across the road. The longest says how the rest of them look."""
    ends = []
    for i, q in enumerate(ways):
        for e in (0, 1):
            d = q.c[-1] - q.c[-2] if e else q.c[0] - q.c[1]
            ends.append((i, e, q.c[-e], d / max(np.hypot(*d), 1e-9)))
    if not ends:
        return
    tree, found = spatial.cKDTree([p for _, _, p, _ in ends]), []
    for a, b in tree.query_pairs(.3):
        (i, _, _, d), (j, _, _, u) = ends[a], ends[b]
        p, q = ways[i], ways[j]
        if i != j and p.kind == q.kind == TAR and (p.name == q.name or not (p.name and q.name)) and abs(RANK.get(p.cls, 9) - RANK.get(q.cls, 9)) < 2 and -(d @ u) > turn:
            found.append((d @ u, a, b))
    goes = {}
    for _, a, b in sorted(found):  # the straightest first, and each end goes on into one road only
        if a not in goes and b not in goes:
            goes[a], goes[b] = b, a
    seen = set()
    for i in sorted(range(len(ways)), key=lambda i: -ways[i].length):
        if i in seen:
            continue
        seen.add(i)
        for e in (0, 1):
            at, way, far = 2 * i + e, 1, ways[i].length if e else 0.0
            while (to := goes.get(at)) is not None and to // 2 not in seen:
                j, into = to // 2, to % 2
                seen.add(j)
                q = ways[j]
                q.seed, q.age = ways[i].seed, ways[i].age
                if into != at % 2 and way == 1:  # drawn the same way: how far along it lies goes on as well
                    q.from_ = far if e else far - q.length
                    far = far + q.length if e else q.from_
                else:
                    way = 0
                at = 2 * j + 1 - into


def over(w) -> list[Way]:
    """The carriageways of bridges, with the lanes each has."""
    from . import paving
    out = []
    for i, b in enumerate(w.data.get("bridges") or []):
        if b.road is None or b.rail or b.length < 3:
            continue
        if paving.on_deck(w, b) is not None:
            continue  # stones all over
        x = []
        for a, z, up, use, (fwd, back) in lanes.strips_of(b, w):
            if use not in ("cars", "bus", "tram", "cycle", "edge", "turn") or abs(up) > .3 or a < b.road[0] - .6 or z > b.road[1] + .6:
                continue
            n, keep = max(1, fwd + back), -1 if lanes.traffic(w).left else 1
            one = use in ("edge", "turn") or n == 2 and z - a < 4.6
            for k in range(1 if one else n):
                d = 0 if one else 0 if n == 2 and z - a < 4.6 else 1 if (k >= back if keep > 0 else k < fwd) else -1
                m = 1 if one else n
                x.append([a + (z - a) * k / m, a + (z - a) * (k + 1) / m, use, d])
        if not x:
            lo, hi = b.road
            n = max(1, round((hi - lo) / 3.3))
            keep = -1 if lanes.traffic(w).left else 1
            x = [[lo + (hi - lo) * k / n, lo + (hi - lo) * (k + 1) / n, "cars", keep * (1 if k >= n / 2 else -1) if n > 1 else 0] for k in range(n)]
        if (b.more.get("floor") == "planks" or b.kind in ("boardwalk", "timber", "rope", "covered")) or "wood" in str(b.tags.get("surface", "")) and b.road[1] - b.road[0] < 6:  # (a broad one's wood is its walkers')
            continue
        cars = [q for q in b.lines if q[2] in surface.CARRIAGE]
        cls = min((q[2] for q in cars), key=lambda c: RANK.get(c, 9), default="residential")
        dirs = {q[3] for q in x if q[2] == "cars"}
        out.append(Way(b.c, sorted(x), cls, dirs.pop() if len(dirs) == 1 else 0, True, round((i * .618 + .31) % 1, 4), (x[-1][1] - x[0][0]) / 2, b.name, bridge=b, age=.45))
    return out


# ------------------------------------------------------------------------------------------------ laying it

class Bed:
    """Where all the points and triangles go."""

    def __init__(self):
        self.p, self.i, self.n = [], [], 0

    def put(self, points: np.ndarray, tri: np.ndarray) -> None:
        self.p.append(points.astype(np.float32))
        self.i.append(tri.astype(np.uint32) + self.n)
        self.n += len(points)


def _stations(q: Way) -> np.ndarray:
    n = max(1, round(q.length / EVERY))
    s = np.linspace(0, q.length, n + 1)
    c = q.s[1:-1]
    if len(c):  # the line's own corners, and nothing else close to them
        s = s[np.r_[True, np.abs(s[1:-1, None] - c[None]).min(1) > .5, True]] if len(s) > 2 else s
        s = np.sort(np.r_[s, c])
        s = s[np.r_[True, np.diff(s) > .03]]
    return s


def _ahead(q: Way, s: np.ndarray, way: int) -> np.ndarray:
    """How far it is from there to where one stops, for whoever drives that way; 99 for nowhere near."""
    out = np.full(len(s), 99.0)
    for at, d in q.stops:
        if way == 0 or d == way:
            e = (at - s) * d
            out = np.where((e > -2) & (e < out), np.maximum(e, 0), out)
    return out


def cells(q: Way, k: int, reach: float):
    """A street's strips cut into quads: their corners, and for each what it is part of."""
    s = _stations(q)
    x = q.x
    lines, strip = [], []
    for j, (a, z, use, way) in enumerate(x):
        n = 2 if z - a > 1.9 else 1
        for m in range(n):
            lo, hi = a + (z - a) * m / n, a + (z - a) * (m + 1) / n
            lines.append((lo - (reach if j == 0 and m == 0 else 0), hi + (reach if j == len(x) - 1 and m == n - 1 else 0)))
            strip.append(j)
    S, L = len(s) - 1, len(lines)
    lo, hi = np.array(lines).T
    j = np.tile(np.array(strip), S)
    s0, s1 = np.repeat(s[:-1], L), np.repeat(s[1:], L)
    t0, t1 = np.tile(lo, S), np.tile(hi, S)
    st = np.stack([np.column_stack([s0, t0]), np.column_stack([s0, t1]), np.column_stack([s1, t1]), np.column_stack([s1, t0])], 1)
    xy = np.stack([_at(q, st[:, c, 0], st[:, c, 1]) for c in range(4)], 1)
    return st, xy, j


def _at(q: Way, s, t):
    p, r = q.at(s, 0.0), q.at(s, 1.0)
    return p + (r - p) * np.asarray(t)[..., None]


def hung(w, steep: float = .85, least: float = 1.0):
    """Where the ground falls away under the map's round breadths of streets: over a quay, down to an underpass, beside a bridge's landing. No street of the world climbs half as steeply as that,
    and tar draped over such a brink hung there like a black cloth. Gives the outline of those banks that are `least` metres high, or None."""
    from rasterio.features import shapes
    from rasterio.transform import Affine
    g, y = w.grids[0], w.ground[0].astype(np.float32)
    # (from the middle of a cell to the middle of the next the ground is a ramp, and only that ramp is steep: a slope taken over a cell on either side would nibble at the street)
    dx, dz = np.diff(y, axis=1), np.diff(y, axis=0)
    falls = np.hypot(dx[1:] + dx[:-1], dz[:, 1:] + dz[:, :-1]) / 2
    on = falls > steep * g.cell
    lab, n = ndimage.label(on, np.ones((3, 3)))
    if not n:
        return None
    each, four = np.arange(1, n + 1), np.stack([y[:-1, :-1], y[1:, :-1], y[:-1, 1:], y[1:, 1:]])
    high = ndimage.maximum(four.max(0), lab, each) - ndimage.minimum(four.min(0), lab, each)
    on = np.r_[False, (high > least) & (ndimage.sum_labels(on, lab, each) * g.cell**2 >= 3)][lab]
    if not on.any():
        return None
    # (the bank's foot and brow go with it, and its outline is drawn round the cells and not through them: scraps of tar as big as a doormat were left leaning along its edge)
    on |= ndimage.binary_dilation(on, np.ones((3, 3))) & (falls > .45 * steep * g.cell)
    at = Affine(g.cell, 0, g.cx - g.half + g.cell / 2, 0, g.cell, g.cz - g.half + g.cell / 2)
    return shapely.union_all([shapely.geometry.shape(q).simplify(.75 * g.cell).buffer(.25 * g.cell, join_style="mitre") for q, v in shapes(on.astype(np.uint8), mask=on, transform=at) if v])


def lay(w, plan, streets: list[Way], decks: list[Way]) -> None:
    """w.data gets `carriage`: the points, the triangles, and a row for every street."""
    bed = Bed()
    asphalt = plan.asphalt
    if (off := hung(w)) is not None:
        bank, asphalt = asphalt.intersection(off), shapely.union_all([q for q in shapely.get_parts(asphalt.difference(off)) if q.geom_type == "Polygon" and q.area > 1])
        w.data.setdefault("laid", []).append((bank, surface.PAVING))  # and the bank under it is faced with stone
    brick = shapely.union_all(plan.brick) if getattr(plan, "brick", None) else None
    if brick is not None:  # the drives and side streets of a brick street stop at its bricks
        # nothing is left bare between the two, nor between bricks and gutter
        whole = asphalt.union(brick).buffer(.45).buffer(-.45)
        kerbs = [shapely.LineString(k[:, :2]) for first, n, *_ in w.data.get("kerb_runs") or [] for k in [w.data["kerbs"][int(first):int(first + n)].astype(float)] if n > 1 and k[:, 10].max() > .05]
        joint = whole.intersection(brick.buffer(.9)).difference(shapely.union_all([brick, *shapely.buffer(kerbs, .3, cap_style="flat")])).buffer(-.02).buffer(.04).difference(brick)
        asphalt = shapely.union_all([asphalt.difference(brick), joint])
    look = lanes.look(w)
    if streets and not asphalt.is_empty:
        own = [shapely.LineString(q.c).buffer(q.half + .02, cap_style="flat", join_style="mitre") for q in streets]
        # cut a street where the kerbs are, and where a greater one runs
        tree = shapely.STRtree(own)
        rims = [r for g in getattr(asphalt, "geoms", [asphalt]) for r in (g.exterior, *g.interiors)]
        sides = shapely.linestrings(np.concatenate([np.stack([np.asarray(r.coords)[:-1, :2], np.asarray(r.coords)[1:, :2]], 1) for r in rims]))
        if brick is not None:  # no gutter where tar and bricks meet: one runs on into the other
            by = shapely.distance(shapely.line_interpolate_point(sides, .5, normalized=True), brick) > .05
            sides = sides[by] if by.any() else sides
        rim = shapely.STRtree(sides)
        kerbed = {id(s) for s in plan.kerbed}
        box = plan.box
        for k, q in enumerate(streets):
            before = [own[i] for i in tree.query(own[k], predicate="intersects") if i < k]
            free = own[k].intersection(asphalt).intersection(box)
            if before:
                free = free.difference(shapely.union_all(before))
            _fill(bed, q, k, free, rim)
        rest = shapely.union_all(own)
        if w.data.get("corners") is not None or brick is not None:
            all_ = shapely.union_all([rest, *([w.data["corners"].buffer(.05)] if w.data.get("corners") is not None else []), *([joint] if brick is not None else [])]).intersection(asphalt).intersection(box)
            gap = all_.difference(rest)
            _corners(bed, streets, own, gap, rim)
        # beside a road without kerbs lies a strip of whatever its edge crumbles into
        bare = [(k, q) for k, q in enumerate(streets) if q.parts and id(q.parts[0][0]) not in kerbed and q.cls != "service"] if look.shoulder_open != "none" else []
        if bare:
            shapely.prepare(keep := asphalt.buffer(-.02))
        for k, q in bare:
            _verge(bed, q, k, .4 if look.shoulder_open == "grass" else look.shoulder_width, keep, box)
    for k, q in enumerate(decks):
        st, xy, j = cells(q, len(streets) + k, 0.0)
        _emit(bed, q, len(streets) + k, st, xy, j, None)
    if not bed.n:
        w.data.pop("carriage", None)
        return
    rows = [[round(q.seed, 4), q.kind, q.age, int(q.town), round(2 * q.half, 2), RANK.get(q.cls, 9), int(q.bridge is not None)] for q in [*streets, *decks]]
    P, I = np.concatenate(bed.p), np.concatenate(bed.i)
    P[:, 3] += np.array([q.from_ for q in [*streets, *decks]], np.float32)[P[:, 9].astype(int)]
    _, first, which = np.unique(np.round(P.astype(np.float64) * 200).astype(np.int64), axis=0, return_index=True, return_inverse=True)
    P, I = P[first], which.ravel()[I].astype(I.dtype)
    a, b, c = (P[I[:, k], :2].astype(float) for k in range(3))
    turn = (b[:, 0] - a[:, 0]) * (c[:, 1] - a[:, 1]) - (b[:, 1] - a[:, 1]) * (c[:, 0] - a[:, 0])
    w.data["carriage"] = P, I[turn < -1e-6], rows  # slivers have closed
    w.note("carriageways", "inferred", "Overture Maps", "tar cut to the mapped streets and how broad they are; its wear, seams and patches are made up, as many as the country's roads have")


def _strip(q: Way, j: np.ndarray):
    a, z = np.array([r[0] for r in q.x])[j], np.array([r[1] for r in q.x])[j]
    return (a + z) / 2, (z - a) / 2, np.array([CODE.get(r[2], 0) for r in q.x])[j], np.array([r[3] for r in q.x])[j]


def _rows(q: Way, k: int, s, t, xy, j, rim) -> np.ndarray:
    """The columns for points at (s, t) on strips j."""
    mid, hw, use, way = _strip(q, j)
    if rim is None:
        d = np.minimum(t - q.x[0][0], q.x[-1][1] - t)
    else:
        d = np.zeros(len(s))
        a, dist = rim.query_nearest(shapely.points(xy), return_distance=True, all_matches=False)
        d[a[0]] = dist
    stop = np.where(way == 1, _ahead(q, s, 1), np.where(way == -1, _ahead(q, s, -1), _ahead(q, s, 0)))
    return np.column_stack([xy, q.up(s), s, t, t - mid, hw, np.clip(d, 0, 9), use, np.full(len(s), k), stop])


def _emit(bed: Bed, q: Way, k: int, st, xy, j, rim) -> None:
    if not len(st):
        return
    m = len(st)
    P = _rows(q, k, st[..., 0].ravel(), st[..., 1].ravel(), xy.reshape(-1, 2), np.repeat(j, 4), rim)
    # neighbours on the same strip share their points
    whole, which = np.unique(np.round(np.column_stack([st.reshape(-1, 2) * 500, np.repeat(j, 4)])).astype(np.int64), axis=0, return_inverse=True)
    first = np.zeros(len(whole), int)
    first[which.ravel()] = np.arange(4 * m)
    f = which.reshape(-1, 4)
    a, b = xy[:, 2] - xy[:, 0], xy[:, 3] - xy[:, 1]
    ok = a[:, 0] * b[:, 1] - a[:, 1] * b[:, 0] < 0  # on the inside of a sharp bend they turn over
    f = f[ok] if ok.any() else f
    bed.put(P[first], np.concatenate([f[:, [0, 1, 2]], f[:, [0, 2, 3]]]))


def _fill(bed: Bed, q: Way, k: int, free, rim) -> None:
    if free.is_empty or free.area < .05:
        return
    st, xy, j = cells(q, k, .5)
    free = free if free.is_valid else free.buffer(0)
    shapely.prepare(free)
    quads = shapely.polygons(xy)
    inside = shapely.contains_properly(free, quads)
    _emit(bed, q, k, st[inside], xy[inside], j[inside], rim)
    cut = np.flatnonzero(~inside & shapely.intersects(free, quads) & shapely.is_valid(quads))
    if not len(cut):
        return
    parts = shapely.intersection(free, quads[cut])
    _pieces(bed, q, k, parts, lambda i, p: _solve(st[cut[i]], xy[cut[i]], p), j[cut], rim)


def _solve(st, xy, p):
    """(s, t) of points, each in a quad of its own, from that quad's corners."""
    a, e, f = xy[:, 0], xy[:, 3] - xy[:, 0], xy[:, 1] - xy[:, 0]
    det = e[:, 0] * f[:, 1] - e[:, 1] * f[:, 0]
    flat = np.abs(det) < 1e-9
    det = np.where(flat, 1, det)
    twist = xy[:, 2] - xy[:, 3] - xy[:, 1] + xy[:, 0]
    d = p - a
    u, v = (d[:, 0] * f[:, 1] - d[:, 1] * f[:, 0]) / det, (e[:, 0] * d[:, 1] - e[:, 1] * d[:, 0]) / det
    for _ in range(3):  # it is not quite a parallelogram
        r = p - (a + e * u[:, None] + f * v[:, None] + twist * (u * v)[:, None])
        u, v = u + (r[:, 0] * f[:, 1] - r[:, 1] * f[:, 0]) / det, v + (e[:, 0] * r[:, 1] - e[:, 1] * r[:, 0]) / det
    out = np.column_stack([st[:, 0, 0] + (st[:, 3, 0] - st[:, 0, 0]) * u, st[:, 0, 1] + (st[:, 1, 1] - st[:, 0, 1]) * v])
    out[flat] = st[flat, 0]
    return out


def _pieces(bed, q, k, parts, where, j, rim) -> None:
    """Lay odd-shaped scraps of a street, cut into triangles. All at once: a great square leaves tens of thousands of them. `where`
    says (s, t) of points, given which of the `parts` each belongs to."""
    g, i = shapely.get_parts(parts, return_index=True)
    ok = (shapely.get_type_id(g) == 3) & (shapely.area(g) >= 1e-4)
    g, i = g[ok], i[ok]
    if not len(g):
        return
    tris, of = shapely.get_parts(shapely.constrained_delaunay_triangles(g), return_index=True)
    c, i = shapely.get_coordinates(tris).reshape(-1, 4, 2)[:, :3], i[of]
    u, v = c[:, 1] - c[:, 0], c[:, 2] - c[:, 0]
    turn = u[:, 0] * v[:, 1] - u[:, 1] * v[:, 0]
    ok = np.abs(turn) >= 1e-5
    if not ok.any():
        return
    c = np.where((turn < 0)[:, None, None], c, c[:, ::-1])[ok]
    i, xy = np.repeat(i[ok], 3), c.reshape(-1, 2)
    st = where(i, xy)
    bed.put(_rows(q, k, st[:, 0], st[:, 1], xy, np.asarray(j)[i], rim), np.arange(len(xy)).reshape(-1, 3))


def _corners(bed, streets, own, gap, rim) -> None:
    """What is left over where a corner is rounded: it belongs to the street nearest to it, and nobody drives there much."""
    lines = shapely.STRtree([shapely.LineString(q.c) for q in streets])
    for g in getattr(gap, "geoms", [gap]):
        if g.geom_type != "Polygon" or g.area < .02:
            continue
        a, b, c, d = g.bounds
        xs, zs = np.arange(math.floor(a / 2) * 2, c, 2.0), np.arange(math.floor(b / 2) * 2, d, 2.0)
        cut = shapely.intersection(g, shapely.box(np.repeat(xs, len(zs)), np.tile(zs, len(xs)), np.repeat(xs, len(zs)) + 2, np.tile(zs, len(xs)) + 2))
        k = int(lines.nearest(g.representative_point()))
        q, line = streets[k], shapely.LineString(streets[k].c)
        shapely.prepare(line)

        def where(i, p):
            s = shapely.line_locate_point(line, shapely.points(p))
            o = _at(q, s, np.zeros(len(s)))
            r = _at(q, s, np.ones(len(s))) - o
            return np.column_stack([s, ((p - o) * r).sum(1)])
        old = bed.n
        side = where(0, np.asarray(g.representative_point().coords))[0, 1]
        _pieces(bed, q, k, cut, where, np.full(len(cut), 0 if side < 0 else len(q.x) - 1), rim)
        if bed.n > old:
            bed.p[-1][:, 8] = CODE["junction"]


def _verge(bed, q: Way, k: int, wide: float, keep, box) -> None:
    """`keep`: the tar, drawn in by a hair."""
    s = _stations(q)
    n = len(s)
    for side in (-1, 1):
        a, b = side * (q.half - .36), side * (q.half + max(wide, .3))
        p0, p1 = _at(q, s, np.full(n, a)), _at(q, s, np.full(n, b))
        mid = _at(q, s, np.full(n, side * (q.half + .2)))
        ok = shapely.contains_xy(box, *p1.T) & ~shapely.contains_xy(keep, *p1.T) & ~shapely.contains_xy(keep, *mid.T)
        i = np.flatnonzero(ok[:-1] & ok[1:])
        if not len(i):
            continue
        P = np.zeros((2 * n, COLUMNS))
        for m, (p, t, d) in enumerate(((p0, a, .36), (p1, b, -max(wide, .3)))):
            P[m::2] = np.column_stack([p, np.full(n, GROUND), s, np.full(n, t), np.full(n, t), np.full(n, wide), np.full(n, d), np.full(n, CODE["verge"]), np.full(n, k), np.full(n, 99.0)])
        x = np.column_stack([2 * i, 2 * i + 1, 2 * i + 3, 2 * i + 2])
        f = np.concatenate([x[:, [0, 1, 2]], x[:, [0, 2, 3]]])
        bed.put(P, f if side > 0 else f[:, ::-1])
