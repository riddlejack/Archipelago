"""Roads laid where they are. A map's road may lie some metres beside the real one: it was traced from an old picture, by hand.
Where a sharp picture from the air exists, every road out in the open is moved onto the strip it shows."""
from __future__ import annotations

import math

import numpy as np
import shapely
from . import nd as ndimage

from . import surface
from .raster import Grid

REACH, STEP, ALONG = 9.0, .5, 4.0
FLANK = 3.0  # metres of verge compared with, on either side
PLAIN = .09  # less difference than this, over the three colours, may be anything


def _profile(s, picture: np.ndarray, g: Grid) -> tuple[np.ndarray, np.ndarray, np.ndarray] | None:
    """(places along it, the way across, how much like a road each strip beside it is: places × offsets)."""
    L = s.geom.length
    t = np.arange(0, L + ALONG * .5, ALONG)
    line = np.array([s.geom.interpolate(min(v, L)).coords[0][:2] for v in t])
    ahead = np.array([s.geom.interpolate(min(v + 2, L)).coords[0][:2] for v in t]) - np.array([s.geom.interpolate(max(v - 2, 0)).coords[0][:2] for v in t])
    across = np.column_stack([-ahead[:, 1], ahead[:, 0]]) / np.maximum(np.hypot(*ahead.T), 1e-6)[:, None]
    half = max(surface.width_of(s) / 2, 1.2)
    out = math.ceil((REACH + half + FLANK) / STEP)
    o = np.arange(-out, out + 1) * STEP
    X, Z = line[:, :1] + across[:, :1] * o, line[:, 1:] + across[:, 1:] * o
    inside = (np.abs(X - g.cx) < g.half - 2) & (np.abs(Z - g.cz) < g.half - 2)
    if not inside.any():
        return None
    v = np.stack([g.sample(picture[..., b], X, Z) for b in range(picture.shape[2])], -1)
    v[~inside] = np.nan
    # along the road things repeat, across it they change
    v = np.nan_to_num(v)
    n = ndimage.gaussian_filter1d(inside.astype(float), 3, axis=0)
    v = ndimage.gaussian_filter1d(v, 3, axis=0) / np.maximum(n, 1e-3)[..., None]
    k, f = max(1, round(half * .8 / STEP)), round(FLANK / STEP)
    run = np.concatenate([np.zeros((len(t), 1, v.shape[2])), np.cumsum(v, 1)], 1)
    mean = lambda a, b: (run[:, b] - run[:, a]) / np.maximum(b - a, 1)[None, :, None]
    c = np.arange(len(o))
    lo, hi = np.maximum(c - k, 0), np.minimum(c + k + 1, len(o))
    e = max(1, round(half / STEP))
    mid, left, right = mean(lo, hi), mean(np.maximum(c - e - f, 0), np.maximum(c - e, 1)), mean(np.minimum(c + e + 1, len(o) - 1), np.minimum(c + e + 1 + f, len(o)))
    a, b = mid - left, mid - right
    # both verges differ from it, and the same way
    apart = np.where(a * b > 0, np.minimum(np.abs(a), np.abs(b)), 0).sum(-1)
    keep = np.abs(o) <= REACH + 1e-6
    bad = ~inside.all(1)
    apart[bad] = 0
    return line, across, apart[:, keep]


def _open(roads: list, near: dict) -> list:
    """Those with no rows of houses along them: a street between fronts is where its fronts are, and what parked cars and the shadows of
    roofs draw on a picture from the air is no road."""
    walls = [f.geom for f in near.get("building", []) if f.geom.area > 25]
    if not walls:
        return roads
    tree = shapely.STRtree(walls)
    return [s for s in roads if len(tree.query(s.geom, predicate="dwithin", distance=17)) * 40 < s.geom.length]


def _amid(roads: list, near: dict) -> tuple[float, float] | None:
    """How far the map would have to be moved for its streets to run midway between the fronts on either side, or None where too few have
    both. It is within a metre or two of nothing where the map is right."""
    walls = [f.geom for f in near.get("building", []) if f.geom.area > 25]
    if len(walls) < 12:
        return None
    tree, rays, ways = shapely.STRtree(walls), [], []
    for s in roads:
        for d in np.arange(8, s.geom.length - 8, 12.0):
            (x, z), (a, b) = (s.geom.interpolate(d + e).coords[0][:2] for e in (0, .5))
            n = np.array([-(b - z), a - x]) * 2
            ways.append(n)
            rays += [shapely.LineString([(x, z), (x + n[0] * k, z + n[1] * k)]) for k in (24, -24)]
    if not rays:
        return None
    far = np.full(len(rays), np.nan)
    i, j = tree.query(rays, predicate="intersects")
    if len(i):
        np.fmin.at(far, i, shapely.distance(shapely.get_point(np.array(rays, object)[i], 0), shapely.intersection(np.array(rays, object)[i], np.array(walls, object)[j])))
    right, left = far[::2], far[1::2]
    both = np.isfinite(right) & np.isfinite(left)
    if both.sum() < 30:
        return None
    n, off = np.array(ways)[both], (right - left)[both] / 2
    keep = np.ones(len(off), bool)
    for _ in range(4):  # a gap in a row, a square on one side: those that disagree are left out
        m = np.linalg.lstsq(np.vstack([n[keep], np.eye(2) * 2]), np.r_[off[keep], 0, 0], rcond=None)[0]
        r = np.abs(n @ m - off)
        keep = r <= max(1.0, np.median(r) * 1.5)
    return float(m[0]), float(m[1])


def _within(s, line, across, d, picture, g) -> bool:
    """Does the map's line lie well inside a road broader than was thought? What looks most like a road of the breadth that was thought is then a strip along
    its edge, with the verge on its one side: Chicago's avenues were drawn out to their kerbs, and over them, and slabs laid between their halves."""
    half = max(surface.width_of(s) / 2, 1.2)
    far = np.abs(d) > max(1.5, .4 * half)
    if far.sum() < 2:
        return False
    line, across, d = line[far], across[far], d[far]
    see = lambda at: np.log(np.maximum(np.stack([g.sample(picture[..., b], *(line + across * (at + o)[:, None]).T) for b in range(3) for o in (-.8, 0, .8)], -1), .01)).reshape(len(line), 3, 3).mean(2)
    to = see(d)
    def alike(at):
        off = np.median(see(at) - to, 0)
        return abs(off.mean()) < .16 and np.abs(off - off.mean()).max() < .05
    return alike(0 * d) and alike(-np.sign(d) * .85 * half)


def settle(w, log=lambda s: None) -> float:
    """Move the near roads onto the ones in the picture from the air; returns how far the map was out on the whole."""
    picture = w.data.get("aerial")
    if picture is None:
        return 0.0
    near = w.data["near"]
    g = Grid(w.grids[0].half, picture.shape[0], w.grids[0].cx, w.grids[0].cz)
    box = shapely.box(g.cx - g.half, g.cz - g.half, g.cx + g.half, g.cz + g.half)
    all_ = [s for s in near.get("segment", []) if s.props.get("subtype") == "road" and s.geom.geom_type == "LineString" and s.props.get("class") in surface.CARRIAGE
            and not surface.raised(s) and s.geom.length > 25 and s.geom.intersects(box)]
    if curbs := [f.geom for f in near.get("infrastructure", []) if f.props.get("class") == "kerb" and f.geom.length > 6]:
        tree = shapely.STRtree(curbs)  # where the map has the kerbs too, both were traced from a better picture than this (breadth.py)
        all_ = [s for s in all_ if shapely.union_all([curbs[i] for i in tree.query(s.geom, predicate="dwithin", distance=14)] or [shapely.Point()]).length < .5 * s.geom.length]
    got = [(s, p) for s in _open(all_, near) if (p := _profile(s, picture, g)) is not None]
    if not got:
        return 0.0
    # first the whole map at once: what every road says together is worth more than what one does
    o = np.arange(-REACH, REACH + STEP / 2, STEP)
    full = max(float(np.median(np.concatenate([p[2].max(1) for _, p in got]))), PLAIN)  # as clear as a road gets here
    sure = lambda v: np.clip(v / full - .25, 0, .75) / .75
    t = np.arange(-7, 7.1, .5)
    DX, DZ = np.meshgrid(t, t)
    total = np.zeros(DX.shape)
    for _, (line, across, much) in got:
        for i in range(0, len(line), 2):
            total += np.interp(DX * across[i, 0] + DZ * across[i, 1], o, sure(much[i]))
    total -= .012 * total.max() * np.hypot(DX, DZ)
    r, c = np.unravel_index(total.argmax(), total.shape)
    all_x, all_z = float(DX[r, c]), float(DZ[r, c])
    if total[r, c] < max(1.12 * total[len(t) // 2, len(t) // 2], .25 * sum(len(p[0]) for _, p in got) / 2):
        all_x = all_z = 0.0
    # a best place at the very rim is no place found, and the houses know better than the picture
    if max(abs(all_x), abs(all_z)) > 6.5 or (amid := _amid(all_, near)) is not None and math.hypot(all_x - amid[0], all_z - amid[1]) > 2.5:
        all_x = all_z = 0.0
    # then each by itself, bending gently
    moved = []
    for s, (line, across, much) in got:
        lead = all_x * across[:, 0] + all_z * across[:, 1]
        gain = 6 * sure(much) - .10 * np.abs(o[None] - lead[:, None]) ** 1.5
        cost = np.zeros_like(gain)
        back = np.zeros(gain.shape, int)
        cost[0] = gain[0]
        step = 2.2 * np.abs(o[:, None] - o[None]) ** 2
        for i in range(1, len(gain)):
            v = cost[i - 1][None] - step
            back[i] = v.argmax(1)
            cost[i] = gain[i] + v.max(1)
        k = int(cost[-1].argmax())
        path = np.zeros(len(gain), int)
        for i in range(len(gain) - 1, -1, -1):
            path[i] = k
            k = back[i][k]
        d = ndimage.gaussian_filter1d(o[path], 2, mode="nearest")
        if _within(s, line, across, d - lead, picture, g):
            d = lead
        elif surface.one_way(s) and s.props["class"] in ("trunk", "primary", "secondary", "tertiary"):  # one half of a street keeps its place beside the other
            d = lead + np.clip(d - lead, -2, 2)
        moved.append((s, line + across * d[:, None]))
    # roads that met go on meeting
    ends: dict = {}
    for s, p in moved:
        a = np.array(s.geom.coords)[:, :2]
        for i, at in ((0, a[0]), (-1, a[-1])):
            ends.setdefault((round(at[0], 1), round(at[1], 1)), []).append(p[i])
    pins = {k: np.mean(v, 0) for k, v in ends.items()}
    for s, p in moved:
        a = np.array(s.geom.coords)[:, :2]
        n = np.arange(len(p)) * ALONG
        for i, at, away in ((0, a[0], n), (-1, a[-1], n[::-1])):
            p = p + (pins[(round(at[0], 1), round(at[1], 1))] - p[i]) * np.exp(-(away / 14) ** 2)[:, None]
        line = shapely.LineString(p).simplify(.15)
        if line.length > 5:
            s.geom = line
    far = math.hypot(all_x, all_z)
    if far:
        log(f"roads: the map lay {far:.1f} m beside the picture from the air, moved")
    return far


OFF = .5  # metres a road may lie beside a corner of the map's line, which is only a point somebody set on a curve
TURN = math.radians(48)  # what turns by more at one point is a corner that people drive round, not a curve


def _round(a, b, c, most) -> np.ndarray | None:
    """The curve that takes a road past the corner b, from as far out as its two legs give and `most` allows; None where it hardly turns."""
    u, v = b - a, c - b
    l, m = np.hypot(*u), np.hypot(*v)
    if min(l, m) < .5:
        return None
    u, v = u / l, v / m
    turn = abs(math.atan2(u[0] * v[1] - u[1] * v[0], u @ v))
    if not .006 < turn < TURN:
        return None
    t = min(l / 2, m / 2, 45.0, 4 * most / turn)
    k = np.linspace(0, 1, max(2, math.ceil(turn / .03), math.ceil(2 * t / 6)) + 1)[:, None]
    return (b - u * t) * (1 - k) ** 2 + 2 * b * k * (1 - k) + (b + v * t) * k ** 2


def ease(w) -> int:
    """Roads run in curves. The map has a point every so often on them and straight lines between, so that kerbs and paint would turn at each
    point; here every such point becomes a bend as long as fits. Where two pieces of one road meet, the bend goes on through."""
    segs = [s for s in w.data["near"].get("segment", []) if s.props.get("subtype") == "road" and s.props.get("class") in surface.CARRIAGE and s.geom.geom_type == "LineString"
            and not surface.raised(s) and s.geom.length > 1]
    line = {id(s): np.asarray(s.geom.coords, float)[:, :2] for s in segs}
    ends: dict[tuple, list] = {}
    for s in segs:
        for e in (0, -1):
            ends.setdefault(tuple(np.round(line[id(s)][e], 1)), []).append((s, e))
    held = {k for s in w.data["near"].get("segment", []) if surface.raised(s) and s.geom.geom_type == "LineString" for p in (s.geom.coords[0], s.geom.coords[-1]) for k in [tuple(np.round(p[:2], 1))]}
    tails: dict[tuple, np.ndarray] = {}  # (road, end): what its last stretch becomes
    n = 0
    for key, met in ends.items():
        if key in held or len(met) < 2:
            continue
        # the two of them that go on most nearly straight are one road
        best = None
        for i, (s, e) in enumerate(met):
            for o, f in met[:i]:
                if o is s:
                    continue
                p, q = line[id(s)], line[id(o)]
                a, b, c = p[1 if e == 0 else -2], p[e], q[1 if f == 0 else -2]
                u, v = b - a, c - b
                d = (u @ v) / max(np.hypot(*u) * np.hypot(*v), 1e-9)
                if best is None or d > best[0]:
                    best = d, (s, e), (o, f), a, b, c
        if best is None or best[0] < math.cos(TURN * .7) or (arc := _round(*best[3:], OFF if len(met) == 2 else OFF / 2)) is None:
            continue
        m = len(arc) // 2
        if len(arc) % 2 == 0:
            arc = np.insert(arc, m, (arc[m - 1] + arc[m]) / 2, axis=0)
        n += 1
        for s, e in met:
            tails[id(s), e] = arc[m][None]  # whoever else ends here comes along
        (s, e), (o, f) = best[1], best[2]
        tails[id(s), e], tails[id(o), f] = arc[:m + 1], arc[m:][::-1]  # each from its own side to where they meet
    for s in segs:
        p = line[id(s)]
        out = [tails[id(s), 0][::-1] if (id(s), 0) in tails else p[:1]]
        for i in range(1, len(p) - 1):
            arc = _round(p[i - 1], p[i], p[i + 1], OFF)
            n += arc is not None
            out.append(p[i:i + 1] if arc is None else arc)
        out.append(tails[id(s), -1] if (id(s), -1) in tails else p[-1:])
        c = np.vstack(out)
        c = c[np.r_[True, np.hypot(*np.diff(c, axis=0).T) > .05]]
        if len(c) > 1:
            s.geom = shapely.LineString(c)
    return n
