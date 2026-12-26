"""Where a deck comes down to the street, or runs into the next one, the way goes on without a step.

A bridge has its height from the laser, or from what passes under it; the ground before it has its own from a survey that never saw the abutment, blurs it into the
street below, and is smoothed besides. Each may be right to half a metre, and what lies between the two is a crack across the road that no car gets over. A road is
built the other way about: the deck is fixed, and the ground is made up to it, or cut down to it, at no more than a road's own slope.
"""
from __future__ import annotations

import numpy as np
import shapely
from scipy import sparse
from scipy.sparse import csgraph, linalg
from scipy.spatial import cKDTree

from . import embank, nd as ndimage, surface

SLOPE = .06  # what is made up runs out at this, on top of whatever slope the street has there
EVEN = 1.5  # metres before the deck that lie as high as it does
SOFT = 5.0  # metres in which the made ground bends from level to SLOPE
UNDER = 2.2  # metres that the bank goes on under the deck: a cell of the ground is a metre wide, and half of the crack was that
HIDDEN = .03  # metres that it lies lower there
SIDE = 3.2  # metres beside a carriageway that rise and sink with it: its pavement
WALK = .8  # and beside a path, which has none
BANK, BROAD = 1 / 1.6, 2.5  # up and down in one, from there on; but no bank is broader than this many metres: beside a street in a town that is a wall
MOST = 3.0  # metres: more than this and the ground is another street...
DIP = 9.0  # ...unless it is a hole no deeper than this, on whose far side the same street goes on (`_streets`)
STAIR = 1.2  # metres that the ground comes up to a footbridge: what is more was a flight of steps, or a terrace that the survey doesn't have
FAR = 90.0
CLIFF = .5  # metres up in one along a street: no car climbs that, and the steepest street there is does .35
SHORT = 50.0  # metres of street between two such, that are a hole or a hump which the survey made, and not a street of another level
APART = 3.2  # metres of height between two streets that cross in the air
EDGE = 2.0  # metres of pavement beside it
STEEP = .16  # what is laid over it may be this steep


def _tips(B) -> list:
    """(bridge, 0 or -1, the point, which way the road goes on from there) of both ends of every deck that carries no rails."""
    return [(b, e, b.c[e], (b.c[e] - b.c[1 if e == 0 else -2]) / max(np.hypot(*(b.c[e] - b.c[1 if e == 0 else -2])), 1e-6)) for b in B if not b.rail for e in (0, -1)]


def _across(b, e) -> tuple[float, float]:
    """From where to where a way runs over an end, metres right of its middle."""
    h = float(b.half[e])
    return (-h, h)


def decks(B) -> int:
    """Two decks that are one road end as high as each other. Returns how many were brought together."""
    ends, n = _tips(B), 0
    for k, (b, e, p, t) in enumerate(ends):
        lo, hi = _across(b, e)
        edge = shapely.LineString([p + b.n[e] * lo * .7, p + b.n[e] * hi * .7])
        for o, f, q, u in ends[k + 1:]:
            if o is b or (o.road is None) != (b.road is None) or t @ u > -.7 or np.hypot(*(p - q)) > b.half[e] + o.half[f] + 2.5:
                continue
            if edge.distance(shapely.LineString([q - o.n[f] * o.half[f] * .7, q + o.n[f] * o.half[f] * .7])) > 2.5 or not .02 < abs(off := float(o.y[f] - b.y[e])) < 1.6:
                continue
            fixed = [bool(x.more.get("build")) for x in (b, o)]  # (what was built by its drawings stays)
            if all(fixed):
                continue
            part = .5 if not any(fixed) else 0.0 if fixed[0] else 1.0
            for x, g, by in ((b, e, off * part), (o, f, -off * (1 - part))):
                far = np.clip((x.s if g == 0 else x.length - x.s) / min(max(12, abs(by) / .03), x.length), 0, 1)
                x.y = x.y + by * (1 - far * far * (3 - 2 * far))
            n += 1
    tree = shapely.STRtree([b.outline for b in B])
    for b, e, p, t in ends:  # or one of them leaves the other somewhere along it
        if b.more.get("build"):
            continue
        for j in tree.query(shapely.Point(p), predicate="dwithin", distance=.6):
            o = B[j]
            s = float(shapely.LineString(o.c).project(shapely.Point(p)))
            if o is b or o.rail or b.road is not None and o.road is None or not 3 < s < o.length - 3 or not .02 < abs(by := float(o.deck(s) - b.y[e])) < 1.6:
                continue
            far = np.clip((b.s if e == 0 else b.length - b.s) / min(max(12, abs(by) / .03), b.length), 0, 1)
            b.y = b.y + by * (1 - far * far * (3 - 2 * far))
            n += 1
            break
    return n


def _goes_on(b, e, B, tree) -> bool:
    """Whether another deck carries the way on from here, as high as this one."""
    p, y = shapely.Point(b.c[e]), float(b.y[e])
    out = b.c[e] + (b.c[e] - b.c[1 if e == 0 else -2]) / max(np.hypot(*(b.c[e] - b.c[1 if e == 0 else -2])), 1e-6) * 1.5
    for j in tree.query(p, predicate="dwithin", distance=2.5):
        o = B[j]
        if o is not b and (o.road is None) <= (b.road is None) and (o.outline.distance(shapely.Point(out)) < .3 or o.outline.distance(p) < .3) and abs(float(o.deck(shapely.LineString(o.c).project(p))) - y) < (1.6 if b.road else 1):
            return True
    return False


def _ways(w):
    """The ways on the ground, by points a metre apart: where, half how wide, whether cars go there, whose they are; and how one gets from each to the next."""
    segs = [f for f in w.data["near"].get("segment", []) if f.geom.geom_type == "LineString" and f.geom.length > 1 and f.props.get("subtype") == "road" and f.props.get("class") != "steps" and not surface.raised(f)]
    if not segs:
        return None
    c = [np.asarray(shapely.segmentize(f.geom, 1.0).coords)[:, :2] for f in segs]
    p, own = np.concatenate(c), np.repeat(np.arange(len(segs)), [len(q) for q in c])
    half = np.array([surface.width_of(f) / 2 for f in segs])[own]
    cars = np.array([f.props.get("class") in surface.CARRIAGE for f in segs])[own]
    on = np.flatnonzero(own[1:] == own[:-1])
    # ways meet where the map gives them a corner in common: one that passes over another has none there
    real = np.concatenate([np.isin(q @ [1.0, 1j], np.asarray(f.geom.coords)[:, :2] @ [1.0, 1j]) for q, f in zip(c, segs)])
    real = np.flatnonzero(real)
    meet = real[cKDTree(p[real]).query_pairs(.05, output_type="ndarray")]
    meet = meet[own[meet[:, 0]] != own[meet[:, 1]]]
    long = np.r_[np.hypot(*(p[on + 1] - p[on]).T), np.full(len(meet), .01)]
    links = sparse.csr_matrix((np.maximum(long, .001), (np.r_[on, meet[:, 0]], np.r_[on + 1, meet[:, 1]])), (len(p), len(p)))
    return p, half, cars, links, cKDTree(p), own


def _along(ways, b, e, t, reach: float, h):
    """Which points of the ways on the ground one comes to from this end, and after how many metres. The map's line may be a step off the deck's, or begin under it. `h`: how high they
    lie; what is far below or above is another street, and so is what one comes to by that."""
    p, half, cars, links, tree, _ = ways
    near = np.abs(h - b.y[e]) < MOST + SLOPE * np.hypot(*(p - b.c[e]).T)
    k = np.array(tree.query_ball_point(b.c[e], b.half[e] + 9), int)
    if not len(k):
        return None
    d = p[k] - b.c[e]
    s, v = d @ t, np.abs(d @ np.array([-t[1], t[0]]))
    ok = (s > -1) & (s < 9) & (v < np.maximum(b.half[e], 1.5) + .5) & (cars[k] | (b.road is None)) & near[k]
    if not ok.any():
        return None
    k, s = k[ok], np.maximum(s[ok], .001)
    n = len(p)
    links = sparse.diags(near.astype(float)) @ links @ sparse.diags(near.astype(float))
    links.eliminate_zeros()
    # (the deck's end is one more point, from which each of them is as far as it lies before it)
    more = sparse.csr_matrix((s, (np.full(len(k), n), k)), (n + 1, n + 1))
    far = csgraph.dijkstra(sparse.csr_matrix((links.data, links.indices, np.r_[links.indptr, links.indptr[-1]]), (n + 1, n + 1)) + more, directed=False, indices=n, limit=reach)[:n]
    at = np.flatnonzero(np.isfinite(far))
    at = at[((p[at] - b.c[e]) @ t > -1) | (far[at] > 12)]  # (not what runs back under the deck)
    return at, far[at]


def _streets(w, B, ways, G) -> np.ndarray | None:
    """No street goes down into a pit and up again on its far side, or over a wall. Where a town has streets over streets, or a motorway on legs, the survey's ground is now the
    one and now the other. A short piece between two cliffs lies on a line from where the street is itself again to where it is so next, or to the deck that it comes to.
    Gives how high each point of the ways should be, nan where that is what it is already."""
    p, half, cars, links, _, own = ways
    g = w.grids[0]
    h = g.sample(G, *p.T).astype(float)
    here = cars & g.contains(*p.T, 8)
    a, b = links.nonzero()
    d = np.asarray(links[a, b]).ravel()
    ok = here[a] & here[b]
    a, b, d = a[ok], b[ok], d[ok]
    n = len(p)
    tied, hole = np.full(n, np.nan), np.zeros(n, bool)  # what a deck says goes before all
    net = sparse.csr_matrix((d, (a, b)), (n, n))
    for q, e, c, t in _tips(B):
        if q.road is None:
            continue
        y = float(q.y[e])
        k = np.flatnonzero(here & (np.hypot(*(p - c).T) < max(float(q.half[e]), 2) + 3))
        s, v = (p[k] - c) @ t, np.abs((p[k] - c) @ q.n[e])
        ok = (np.abs(s) < 3) & (v < max(float(q.half[e]), 2)) & (np.abs(h[k] - y) < DIP)
        k, s = k[ok], s[ok]
        for o in np.unique(own[k]):  # each of the ways that come to it: two, where a street has one for either direction
            i = k[own[k] == o][np.argmin(np.abs(s[own[k] == o]))]
            tied[i] = y
            if abs(float(g.sample(G, *(p[i] + t * 1.5))) - y) > MOST:  # on its far side the street is within a road's reach of the deck again
                far = csgraph.dijkstra(net, directed=False, indices=i, limit=60)
                off = np.where(np.isfinite(far), np.abs(h - y) - .08 * far - .3, -9)
                if ((off < 0) & (off > -9)).any():
                    hole |= off > 0
    cliff = np.abs(h[a] - h[b]) > CLIFF * np.maximum(d, .8)
    cliff |= hole[a] | hole[b]
    if not cliff.any():
        return None
    whole = lambda k: sparse.csr_matrix((np.ones(int(k.sum())), (a[k], b[k])), (n, n))
    # its last steps before a cliff are smeared as well
    near = np.zeros(n, bool)
    near[np.r_[a[cliff], b[cliff]]] = True
    all_ = whole(np.ones(len(a), bool))
    all_ = all_ + all_.T
    for _ in range(3):
        near |= (all_ @ near.astype(float)) > 0
    near &= here
    _, who = csgraph.connected_components(whole(~(near[a] | near[b])), directed=False)
    val, out = np.where(np.isnan(tied), h, tied), np.full(n, np.nan)
    small = np.bincount(who[here], minlength=who.max() + 1)
    let = np.zeros(len(small), bool)  # the short pieces that lie at a wrong height: of two that no road could join, the shorter
    k = new = np.zeros(0)
    for _ in range(12):
        free = here & (near | let[who]) & np.isnan(tied)
        k, new, bad = _between(a, b, d, val, free, here & ~free, cliff)
        more = np.unique([min(q, key=lambda i: small[i]) for l in bad if (q := [i for i in np.unique(who[l]) if small[i] < SHORT and not near[l[who[l] == i]].any()])])
        if not len(more):
            break
        let[more] = True
    if not len(k):
        return None
    ok = np.abs(new - h[k]) < 14
    out[k[ok]] = new[ok]
    return out


def _between(a, b, d, val, free, fixed, cliff):
    """Every stretch of the free points that has a cliff in it and is held at two places or more, on a line from the one to the other: which points, and how high;
    and of those that would be too steep, the fixed points they hang from. a, b, d: the links and how long they are."""
    n = len(val)
    k = free[a] & free[b]
    m, part = csgraph.connected_components(sparse.csr_matrix((np.ones(int(k.sum())), (a[k], b[k])), (n, n)), directed=False)
    bad, ends = np.zeros(m, bool), np.zeros(m, int)
    for i, j in ((a, b), (b, a)):
        bad[part[i[cliff & free[i]]]] = True
        np.add.at(ends, part[i[free[i] & fixed[j]]], 1)
    k = np.flatnonzero(free & bad[part] & (ends[part] > 1))
    if not len(k):
        return k, np.zeros(0), []
    to = np.full(n, -1)
    to[k] = np.arange(len(k))
    c = 1 / np.maximum(d, .05)
    v, dia = np.zeros(len(k)), np.full(len(k), 1e-9)
    in_ = (to[a] >= 0) & (to[b] >= 0)
    A = sparse.csr_matrix((np.r_[-c[in_], -c[in_]], (np.r_[to[a[in_]], to[b[in_]]], np.r_[to[b[in_]], to[a[in_]]])), (len(k), len(k)))
    for i, j in ((a, b), (b, a)):
        q = (to[i] >= 0) & (free[j] | fixed[j])
        np.add.at(dia, to[i[q]], c[q])
        q &= fixed[j]
        np.add.at(v, to[i[q]], c[q] * val[j[q]])
    new = val.copy()
    new[k] = linalg.spsolve((A + sparse.diags(dia)).tocsc(), v)
    steep, rise = np.zeros(m), np.abs(new[a] - new[b]) / np.maximum(d, .8)
    for i in (a, b):
        q = to[i] >= 0
        np.maximum.at(steep, part[i[q]], rise[q])
    rim = np.concatenate([np.column_stack([part[i], j])[(to[i] >= 0) & fixed[j]] for i, j in ((a, b), (b, a))])
    bad = [np.unique(rim[rim[:, 0] == q, 1]) for q in np.unique(part[k]) if steep[q] >= STEEP]
    k = k[steep[part[k]] < STEEP]
    return k, new[k], bad


def _from(area, r, c):
    """The parts of an area that have one of these cells in them."""
    names, _ = ndimage.label(area)
    r, c = (np.clip(np.rint(np.atleast_1d(v)).astype(int), 0, n - 1) for v, n in zip((r, c), area.shape))
    return np.isin(names, np.setdiff1d(names[r, c], [0]))


def _lowest(w, B, ways, high) -> np.ndarray:
    """How high the lowest carriageway of each cell lies, inf where there is none. What runs under a deck runs there in any case, and doesn't count."""
    g = w.grids[0]
    p, half, cars, *_ = ways
    if roofs := [b.outline for b in B if b.road is not None]:
        cars = cars & ~shapely.contains_xy(shapely.union_all(roofs).buffer(4), *p.T)
    out = np.full((g.n, g.n), np.inf)
    if not cars.any():
        return out
    near = ndimage.distance_transform_edt(surface.rasterize([(shapely.Point(q), 1) for q in p[cars]], g, all_touched=True) == 0) * g.cell < float(half[cars].max()) + 1
    X, Z = g.centres()
    d, i = cKDTree(p[cars]).query(np.column_stack([X[near], Z[near]]), k=min(16, int(cars.sum())), distance_upper_bound=float(half[cars].max()) + 1)
    d, i = np.where(np.isfinite(d), d, 1e9).reshape(len(d), -1), np.minimum(i, int(cars.sum()) - 1).reshape(len(d), -1)
    out[near] = np.where(d < half[cars][i] + .5, high[cars][i], np.inf).min(1)
    return out


def _mend(w, B, ways, y, G) -> np.ndarray:
    """The ground with such pieces of street laid over it, as broad as the street and its pavements are."""
    g = w.grids[0]
    p, half, cars, *_ = ways
    k = np.isfinite(y)
    X, Z = g.centres()
    m = ndimage.distance_transform_edt(surface.rasterize([(shapely.Point(q), 1) for q in p[k]], g, all_touched=True) == 0) * g.cell < float(half[k].max()) + EDGE + 5
    at = np.column_stack([X[m], Z[m]])
    d, i = cKDTree(p[k]).query(at, k=4)
    i = np.minimum(i, int(k.sum()) - 1)
    u = 1 / np.maximum(d, .3) ** 3
    to, wide = (np.where(np.isfinite(d), y[k][i], 0) * u).sum(1) / u.sum(1), half[k][i[:, 0]]
    now = G[m]
    lift = to - now
    lift = np.sign(lift) * np.maximum(np.abs(lift) - np.maximum(d[:, 0] - wide - EDGE, 0) / .3, 0)  # (its side is as good as a wall)
    # what is laid high ends at a street that runs far below it, and what lies past that is not its own
    low = _lowest(w, B, ways, np.where(k, y, g.sample(G, *p.T)))[m]
    over = now + lift > low + APART
    lift[over] = np.where(now[over] > low[over] + APART, (low - now)[over], 0)
    lies = np.zeros(G.shape, bool)
    lies[m] = ~over & (np.abs(lift) > .004)
    lift[~_from(lies, *g.rc(*p[k].T))[m] & ~over] = 0
    out = G.copy()
    out[m] = now + lift
    return out


def _bank(lift, past):
    """What is left of a lift so many metres past the pavement."""
    return np.sign(lift) * np.maximum(np.abs(lift) - past * np.maximum(BANK, np.abs(lift) / BROAD), 0)


def _worse(w, B, ways, was, to, here) -> None:
    """Where ways lie over one another that the map has all on the ground, what mends the one may break the next: a change that leaves more cliffs than it found is taken back."""
    g = w.grids[0]
    p, _, cars, links, *_ = ways
    cars = cars.copy()
    for b, e, c, _ in _tips(B):  # (the map's street often runs on a few metres under the deck's end, where nobody sees it)
        k = np.flatnonzero(cars & (np.hypot(*(p - c).T) < b.half[e] + 12))
        cars[k[shapely.contains_xy(b.outline.buffer(1), *p[k].T)]] = False
    a, b = links.nonzero()
    ok = cars[a] & cars[b] & g.contains(*p[a].T, 8) & g.contains(*p[b].T, 8)
    a, b = a[ok], b[ok]
    d = np.maximum(np.asarray(links[a, b]).ravel(), .8)
    high = lambda G: np.maximum(np.abs(g.sample(G, *p[a].T) - g.sample(G, *p[b].T)) - CLIFF * d, 0)
    names, n = ndimage.label(here)
    r, c = (np.clip(np.rint(v).astype(int), 0, g.n - 1) for v in g.rc(*p[a].T))
    more = np.bincount(names[r, c], high(to) - high(was), minlength=n + 1)
    back = more > .5
    back[0] = False
    lost = back[names]
    to[lost], here[lost] = was[lost], False


def _held(g, G, p: np.ndarray, o: np.ndarray) -> np.ndarray:
    """How much higher the ground lies on the one side of a wall than on the other. p: points along it, o: square to it, a metre long."""
    return np.abs(g.sample(G, *(p + o * 2.4).T) - g.sample(G, *(p - o * 2.4).T))


def _walls(w, was, more) -> None:
    """A wall beside a street that was brought up to a deck goes up with it, coping and all. Where the street now runs over it, it holds up nothing any more and is none:
    left standing, its brink was dug out again (embank.again) in the middle of a lane."""
    g, G = w.grids[0], w.ground[0]
    none = lambda p, o, tall: (np.abs(g.sample(more, *p.T)) + np.abs(g.sample(more, *(p + o * 2.4).T)) + np.abs(g.sample(more, *(p - o * 2.4).T)) > .3) & (
        _held(g, G, p, o) < np.minimum(np.maximum(.3, .25 * tall), .6 * _held(g, was, p, o)))
    out = []
    for q in w.data.get("embanked") or []:
        line = np.asarray(q[0], float)[:, :2]
        if len(line) < 2 or not np.abs(g.sample(more, *np.asarray(shapely.segmentize(shapely.LineString(line), 1).coords).T)).max() > .004:
            out.append(q)
            continue
        s = np.r_[0, np.cumsum(np.hypot(*np.diff(line, axis=0).T))]
        a = np.unique(np.r_[s, np.linspace(0, s[-1], max(int(s[-1]) + 1, 2))])
        p = np.column_stack([np.interp(a, s, line[:, i]) for i in (0, 1)])
        top, foot = (np.interp(a, s, v) for v in q[1:3])
        t = np.gradient(p, axis=0)
        o = np.column_stack([-t[:, 1], t[:, 0]]) / np.maximum(np.hypot(*t.T), 1e-6)[:, None]
        gone = none(p, o, top - foot)
        top = top + np.where(np.abs(g.sample(was, *p.T) - top) < 1.2, g.sample(more, *p.T), 0)
        if not gone.any():
            i = np.searchsorted(a, s)
            out.append((q[0], top[i], *q[2:]))
            continue
        runs, n = ndimage.label(~gone)
        for j in range(1, n + 1):
            k = np.flatnonzero(runs == j)
            if a[k[-1]] - a[k[0]] > 1.5:
                out.append((p[k], top[k], foot[k], *q[3:]))
    if w.data.get("embanked"):
        w.data["embanked"] = out
    if k := w.data.get("ledges"):
        k["good"] = k["good"] & ~none(k["p"], k["up"], k["top"] - k["foot"])


def lay(w) -> list[dict]:
    """Bring the near ground to every deck that lands on it. Returns what was found at each end, by how much it was off and whether it was cured."""
    B = w.data.get("bridges") or []
    ways = _ways(w) if B else None
    if not B or ways is None:
        return []
    g, G = w.grids[0], w.ground[0].astype(float)
    was = G.copy()
    p, half, cars, *_ = ways
    if (y := _streets(w, B, ways, G)) is not None and np.isfinite(y).any():
        G = _mend(w, B, ways, y, G)
    tree = shapely.STRtree([b.outline for b in B])
    X, Z = g.centres()
    high_ = g.sample(G, *p.T)
    low = _lowest(w, B, ways, high_)
    drive = surface.rasterize([(f.geom.buffer(max(surface.width_of(f) / 2 - .3, .8)), 1) for f in w.data["near"]["segment"] if f.props.get("class") in surface.CARRIAGE and f.geom.geom_type == "LineString" and not surface.raised(f)] or
                              [(shapely.box(0, 0, 1e-3, 1e-3), 1)], g) > 0
    out = []
    for b, e, c, t in _tips(B):
        if not g.contains(*c, 8) or b.more.get("aloft") or b.more.get("juts") == e % 2 or b.kind == "boardwalk" or _goes_on(b, e, B, tree):
            continue
        y, (v0, v1), n = float(b.y[e]), _across(b, e), b.n[e]
        side = np.linspace(v0, v1, 7) * .85
        before = np.array([g.sample(G, *(c + t * d + n * side[:, None]).T) for d in (.6, 1.2, 1.8)]) - y
        out.append(dict(at=c, y=y, off=float(np.median(before)), worst=float(np.abs(before).max()), name=b.name, cars=b.road is not None, cured=False, way=(b, e, t, n, v0, v1)))
    # what lies right before a deck is that deck's, and no other one raises it: roads before paths, and of two of a kind the one that is less far off
    mine = np.full(G.shape, -1)
    for i in sorted(range(len(out)), key=lambda i: (out[i]["cars"], -out[i]["worst"])):
        q = out[i]
        b, e, t, n, v0, v1 = q["way"]
        r, k = g.rc(*q["at"])
        m = int((max(v1, 2) + 5) / g.cell) + 1
        win = np.s_[max(int(r) - m, 0):int(r) + m + 1, max(int(k) - m, 0):int(k) + m + 1]
        at = np.stack([X[win], Z[win]], -1) - q["at"]
        s, v = at @ t, at @ n
        mine[win] = np.where((s > -UNDER) & (s < 3) & (v > v0 - .6) & (v < v1 + .6), i, mine[win])
    high = np.array([q["y"] for q in out] + [0.0])
    sum_, all_, here = np.zeros(G.shape), np.zeros(G.shape), np.zeros(G.shape, bool)
    hard = embank._hard(w, g, G.shape) if w.data.get("covers") else None
    level, foot = np.zeros(G.shape, bool), w.data.get("ramp_foot")  # what lies as high as the way does; and what lies at the foot of a ramp's wall (rampart.py)
    for i, got in enumerate(out):
        b, e, t, n, v0, v1 = got.pop("way")
        c, y, off = got["at"], got["y"], got["off"]
        if got["worst"] < .04 or abs(off) > MOST or not got["cars"] and abs(off) > STAIR:
            continue
        on = _along(ways, b, e, t, min(EVEN + SOFT + (abs(off) + .5) / SLOPE, FAR), high_)
        if on is None:  # the map has no way here, or it has it in the air: a few steps have to do
            s = np.arange(0, 8.0)
            q, far, wide = c + t * s[:, None], s, np.full(8, float(b.half[e]) - SIDE)
            by = np.full(8, SIDE)
        else:
            q, far, wide = p[on[0]], on[1], half[on[0]]
            by = np.where(cars[on[0]], SIDE, WALK)
        # a window of the ground round it, and how far each of its cells is from the deck along the road
        r, k = g.rc(*np.r_[q, [c]].T)
        pad = int(np.ceil((max(float(wide.max()) + SIDE, float(b.half[e])) + BROAD + 1) / g.cell))
        win = np.s_[max(int(r.min()) - pad, 0):min(int(r.max()) + pad + 1, g.n), max(int(k.min()) - pad, 0):min(int(k.max()) + pad + 1, g.n)]
        at, now = np.stack([X[win], Z[win]], -1), G[win]
        d, j = (a.reshape(now.shape) for a in cKDTree(q).query(at.reshape(-1, 2)))
        s, v = (at - c) @ t, (at - c) @ n
        aside = np.maximum(np.maximum(v0 - v, v - v1), 0)
        apron = (s > -.8) & (s < 6) & (aside < 1.5)
        if on is not None and hard is not None:  # beside a street that is narrower than its bridge the paving of the quay goes on to the abutment's foot, and is not heaped up before it
            apron &= (d < wide[j] + by[j]) | (y - now < .5) | ~hard[win]
        street = (d < wide[j] + by[j]) & (s > -.8) | apron
        D = np.where(street & (s < 9), np.minimum(np.where(apron, 1e9, far[j]), np.maximum(s, 0) + np.maximum(aside - 1.5, 0)), far[j])  # square to the deck at its end, and along the street from there
        D = ndimage.gaussian_filter(D, 1.2 / g.cell, mode="nearest")  # (the points along it are a metre apart, and so would be the steps)
        room = np.maximum(D - EVEN, 0)
        room = SLOPE * np.where(room < SOFT, room * room / (2 * SOFT), room - SOFT / 2)
        lift = np.clip(now, y - room, y + room) - now
        lift[np.where(apron, aside > .3, d > wide[j] + .5) & (np.abs(lift) > MOST)] = 0  # what lies so much lower beside the way is past a wall: the bed of the Seine stood up in spikes before its quay
        # beyond the pavement a bank runs out; another street that happens to lie there, lower or higher, is let be
        lift = _bank(lift, np.where(apron, 0, np.maximum(d - wide[j] - by[j], 0)))
        lift[~street & (drive[win] | (s < -.8))] = 0
        lift[now + lift > low[win] + APART] = 0
        if foot is not None:
            lift[foot[win]] = np.minimum(lift[foot[win]], 0)
        lies = np.zeros(now.shape, bool)
        lies[(np.abs(lift) > .004) | apron] = True
        first = np.argwhere(apron)
        lift[~_from(lies, *first.T)] = 0
        want = now + lift
        # and under the deck's own first steps it goes on, a finger lower
        own = (s <= -.8) & (s > -UNDER) & (v > v0 - .4) & (v < v1 + .4)
        own &= (s > -1.1) | (np.abs(y - now) < MOST)  # (past the abutment's face the river goes on)
        want[own] = b.deck(-s[own] if e == 0 else b.length + s[own]) - HIDDEN
        other = mine[win]
        clear = (other < 0) | (other == i) | (np.abs(high[other] - y) < .6)
        touch = ((np.abs(want - now) > .004) | street & (D < 9)) & clear
        m = np.where(touch, 1 / (np.where(own, 0, D) + .3) ** 3, 0)  # where two decks land side by side each has its own steps
        sum_[win] += want * m
        all_[win] += m
        here[win] |= touch
        level[win] |= touch & (street | own)
        got["cured"] = True
    for q in out:
        q.pop("way", None)
    to = np.where(here, sum_ / np.maximum(all_, 1e-12), G)
    here |= np.abs(G - was) > .004
    if not here.any():
        return out
    _worse(w, B, ways, was, to, here)
    w.ground[0] = to.astype(w.ground[0].dtype)
    more = w.ground[0] - was
    _walls(w, was, more)
    up, on = w.data.get("ramps") or (0, False)
    w.data["ramps"] = (up + np.maximum(more, 0)).astype(np.float32), on | level & (more > .02)
    if (face := (w.data.get("cliff") or {}).get(0)) is not None:  # nor is there a rock face any more where the survey had a drop: the ground is drawn back behind one
        w.data["cliff"][0] = face & ~here
        steep = w.data["cliff_steep"]
        steep[0] = (steep[0] * (1 - ndimage.gaussian_filter(ndimage.maximum_filter(here.astype(np.float32), 3), 1))).astype(np.float32)
    if fine := w.data.get("close"):
        fine["more"] = fine["more"] * (1 - np.clip(g.sample(ndimage.gaussian_filter(here.astype(np.float32), 1), *fine["grid"].centres()), 0, 1))
    return out
