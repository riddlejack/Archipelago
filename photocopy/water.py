"""Rivers, lakes and the sea: where the water stands, how it runs, how deep and what colour it is.

The map gives an outline. The rest is worked out from what was measured: a river's surface falls with the terrain and
never climbs, it runs where water let in at its high ends would (a potential solved between its banks), its edge is
where the laser scan says the ground comes up through it, its bed carries on the slope of the bank beside it, and its
colour is what the satellite saw. Nobody measured the beds, and the receipt says so.
"""

from __future__ import annotations

import functools
import math
from datetime import timezone

import cv2
import numpy as np
import shapely
from . import nd as ndimage
from scipy.special import ndtri

from . import brooks, channel, falls, folk, fountains, geo, geysers, ships, surface, things
from .raster import Grid, closed

RUNS = ("river", "stream", "canal")
SEA = {"ocean", "sea", "bay", "strait"}
PURE = np.array([.35, .06, .02])  # what a metre of clean water takes from red, green and blue
FAR = 160.0  # metres from shore the water map can say


def _curve(g: Grid) -> np.ndarray:
    x, z = g.centres()
    return geo.drop(x * x + z * z)


def _isotonic(y: np.ndarray, w: np.ndarray) -> np.ndarray:
    """The closest series that never falls."""
    v, n, k = [], [], []
    for a, b in zip(y, w):
        v.append(float(a)); n.append(float(b)); k.append(1)
        while len(v) > 1 and v[-2] > v[-1]:
            t = n[-2] + n[-1]
            v[-2:] = [(v[-2] * n[-2] + v[-1] * n[-1]) / t]
            n[-2:] = [t]
            k[-2:] = [k[-2] + k[-1]]
    return np.repeat(v, k)


def _potential(wet: np.ndarray, held: np.ndarray, value: np.ndarray) -> np.ndarray:
    """Laplace's equation between the banks: nothing crosses them, and `held` cells keep their value."""
    from scipy.sparse import coo_matrix, csr_matrix
    from scipy.sparse.linalg import spsolve
    n = int(wet.sum())
    ids = np.full(wet.shape, -1)
    ids[wet] = np.arange(n)
    I, J = [], []
    for a, b in ((ids[:, :-1], ids[:, 1:]), (ids[:-1], ids[1:])):
        m = (a >= 0) & (b >= 0)
        I += [a[m], b[m]]
        J += [b[m], a[m]]
    I, J = np.concatenate(I), np.concatenate(J)
    A = coo_matrix((-np.ones(len(I)), (I, J)), (n, n)).tocsr()
    pond = ndimage.label(wet)[0][wet]  # water joined to nothing that is held has no answer: hold one cell of it
    first = np.unique(pond, return_index=True)[1]
    loose = np.bincount(pond, held[wet])[pond[first]] == 0
    h, v = held[wet].copy(), value[wet]
    h[first[loose]] = True
    free = ~h
    diag = np.asarray(-A.sum(1)).ravel()
    from scipy.sparse import diags
    L = (A + diags(np.maximum(diag, 1e-9))).tocsr()
    x = v.astype(float).copy()
    if free.any():
        x[free] = spsolve(csr_matrix(L[free][:, free]).tocsc(), -L[free][:, ~free] @ v[~free])
    out = np.zeros(wet.shape)
    out[wet] = x
    return out


def _ends(wet: np.ndarray) -> list[tuple[int, int]]:
    """The two cells of a piece that are farthest apart by water."""
    from collections import deque
    def farthest(s):
        d = np.full(wet.shape, -1, np.int32)
        d[s] = 0
        q, last = deque([s]), s
        while q:
            i, j = last = q.popleft()
            for a, b in ((i + 1, j), (i - 1, j), (i, j + 1), (i, j - 1), (i + 1, j + 1), (i + 1, j - 1), (i - 1, j + 1), (i - 1, j - 1)):  # (corner to corner as well: a river no wider than a cell goes on that way, and its mouth was once taken to be there)
                if 0 <= a < d.shape[0] and 0 <= b < d.shape[1] and wet[a, b] and d[a, b] < 0:
                    d[a, b] = d[i, j] + 1
                    q.append((a, b))
        return last
    a = farthest(tuple(np.argwhere(wet)[0]))
    return [a, farthest(a)]


def _run(wet: np.ndarray, ground: np.ndarray, cell: float, head: np.ndarray | None = None):
    """Level and flow of one connected piece of running water. `head` is the coarser ring's level, held where the piece leaves this one; nought is known where it is not a number."""
    step = 1 if wet.sum() < 60000 else 2
    if step > 1:
        n = wet.shape[0] // 2 * 2, wet.shape[1] // 2 * 2
        W = wet[:n[0], :n[1]].reshape(n[0] // 2, 2, n[1] // 2, 2).mean((1, 3)) >= .5
        G = ground[:n[0], :n[1]].reshape(n[0] // 2, 2, n[1] // 2, 2).min((1, 3))
        H = None if head is None else head[:n[0]:2, :n[1]:2]
        lab, k = ndimage.label(W)
        if k > 1:
            W = lab == 1 + np.argmax(ndimage.sum_labels(W, lab, np.arange(1, k + 1)))
        lev, fx, fz = _run(W, G, cell * 2, H)
        up = lambda a: np.pad(a.repeat(2, 0).repeat(2, 1), ((0, wet.shape[0] - n[0]), (0, wet.shape[1] - n[1])), mode="edge")
        return up(_spread(lev, W)), up(_spread(fx, W)), up(_spread(fz, W))
    rim = np.zeros_like(wet)
    rim[[0, -1]] = rim[:, [0, -1]] = True
    lab, k = ndimage.label(ndimage.binary_dilation(wet & rim, np.ones((3, 3))) & wet)
    low = ndimage.minimum_filter(np.where(wet, ground, np.inf), 5)
    known = lambda m: head is not None and bool(np.isfinite(head[m]).any())
    ends = [(m := lab == i, float(np.nanmedian(head[m]) if known(m) else np.percentile(low[m], 40)), known(m)) for i in range(1, k + 1)]
    if k < 2 or np.ptp([v for _, v, _ in ends]) < .02:
        y, x = np.ogrid[:wet.shape[0], :wet.shape[1]]
        for c in _ends(wet):
            m = wet & ((y - c[0]) ** 2 + (x - c[1]) ** 2 <= 9)
            if not any((m & e).any() for e, _, _ in ends):
                ends.append((m, float(np.percentile(low[m], 40)), False))
    least, sure = min((v, known) for _, v, known in ends)  # (where the middle ring knows it to leave, a coarse survey may well have a side arm's end lie a little lower)
    if cell <= 2 and (m := _bottom(wet, low, [e for e, _, _ in ends], cell, least - (4 if sure else .75))) is not None:
        ends.append((m, float(np.percentile(low[m], 40)), False))
    least, most = min(v for _, v, _ in ends), max(v for _, v, _ in ends)
    # it leaves where it is lowest, and by any other end as low as that
    mouth = [v <= least + min(2.0, .1 * (most - least)) for _, v, _ in ends]
    if all(mouth):
        mouth = [i == 0 for i in range(len(ends))]
    lev = _course(wet, ground, cell, np.any([m for (m, _, _), o in zip(ends, mouth) if o], 0), [(m, v) for m, v, sure in ends if sure])
    held, val = np.zeros_like(wet), np.zeros(wet.shape)
    for (m, _, _), o in zip(ends, mouth):
        held |= m
        val[m] = 0 if o else 1
    s = ndimage.gaussian_filter(_spread(_potential(wet, held, val), wet), 1.0)
    gz, gx = np.gradient(s, cell)
    y, x = np.gradient(ndimage.gaussian_filter(_spread(lev, wet), 2.0), cell)
    k = np.maximum(np.hypot(x, y), 2e-5) / np.maximum(np.hypot(gx, gz), 1e-12)
    return lev, -gx * k, -gz * k


def _bottom(wet: np.ndarray, low: np.ndarray, ends: list, cell: float, under: float) -> np.ndarray | None:
    """Where running water goes under a bridge or a street and is cut off there, lower than every end it has at the rim: its way out. A hollow halfway along it is a slip of the survey's.
    Setenil's two arms were taken to run out at the rim, uphill from where they meet, and stood level at that height four metres over their bed."""
    wide = ndimage.distance_transform_edt(wet) * cell
    y, x = np.ogrid[:wet.shape[0], :wet.shape[1]]
    left = wet & (low < under)
    for e in ends:
        left &= ~ndimage.binary_dilation(e, iterations=max(1, int(20 / cell)))
    for _ in range(6):
        if not left.any():
            return None
        c = np.unravel_index(np.argmin(np.where(left, low, np.inf)), wet.shape)
        far = np.hypot(y - c[0], x - c[1]) * cell
        broad = 2 * float(wide[(far < 12) & wet].max())
        round_ = wet & (far < 14 + 2 * broad)
        lab, k = ndimage.label(round_, np.ones((3, 3)))
        at = lab == lab[c]
        # the tip: from here every way on along the water leaves by one side
        ring = ndimage.label(at & (far > 8 + broad), np.ones((3, 3)))[1]
        if ring == 1 and (m := at & (far <= max(3 * cell, 3.))).sum() > 2 and np.percentile(low[m], 40) < under:
            return m
        left &= ~(at & (far < 14 + 2 * broad))
    return None


def _course(wet: np.ndarray, ground: np.ndarray, cell: float, mouth: np.ndarray, sure: list) -> np.ndarray:
    """The surface of running water: cut into short reaches by the way to its mouth, each as high as its ground lies, and none
    lower than the one below it. Every arm and tributary is followed by itself, so that a brook may come down beside a river."""
    from scipy.sparse import coo_matrix
    from scipy.sparse.csgraph import connected_components, dijkstra
    n, ids = int(wet.sum()), np.full(wet.shape, -1)
    ids[wet] = np.arange(n)
    I, J, D = [], [], []
    for (a, b), d in ((((ids[:, :-1], ids[:, 1:])), 1.0), (((ids[:-1], ids[1:])), 1.0), (((ids[:-1, :-1], ids[1:, 1:])), 1.4142), (((ids[:-1, 1:], ids[1:, :-1])), 1.4142)):
        m = (a >= 0) & (b >= 0)
        I.append(a[m]), J.append(b[m]), D.append(np.full(int(m.sum()), d))
    I, J, D = np.concatenate(I), np.concatenate(J), np.concatenate(D)
    far = dijkstra(coo_matrix((D, (I, J)), (n, n)).tocsr(), directed=False, indices=ids[mouth & wet], min_only=True)
    band = np.floor(np.where(np.isfinite(far), far, 0) / 3).astype(int)
    one = band[I] == band[J]
    k, part = connected_components(coo_matrix((np.ones(int(one.sum())), (I[one], J[one])), (n, n)).tocsr(), directed=False)
    h = ground[wet]
    order = np.argsort(part, kind="stable")
    cuts = np.split(order, np.flatnonzero(np.diff(part[order])) + 1)
    Y, W, at = np.array([np.percentile(h[c], 25) for c in cuts]), np.array([len(c) for c in cuts], float), np.array([band[c[0]] for c in cuts])
    size = W.copy()
    for m, v in sure:
        for i in np.unique(part[ids[m & wet]]):
            Y[i], W[i] = v, W[i] * 40
    if (slack := _slack(Y, size, at, [v for _, v in sure])) is not None:
        return np.where(wet, slack, 0.0)
    # each reach's way down: the reach below that it touches most
    down = np.full(k, -1)
    p, q = part[I], part[J]
    p, q = np.concatenate([p, q]), np.concatenate([q, p])
    m = at[q] < at[p]
    if m.any():
        key, many = np.unique(p[m].astype(np.int64) * k + q[m], return_counts=True)
        o = np.argsort(many, kind="stable")
        down[(key // k)[o]] = (key % k)[o]
    # the longest course first, then what joins it
    done, L = np.zeros(k, bool), np.zeros(k)
    for tip in np.argsort(-at, kind="stable"):
        path, i = [], int(tip)
        while i >= 0 and not done[i]:
            path.append(i)
            i = int(down[i])
        if not path:
            continue
        path = np.array(path[::-1])
        y = Y[path] if len(path) < 5 else ndimage.median_filter(Y[path], 3, mode="nearest")
        fit = _isotonic(y, W[path])
        # it runs evenly over a few times its own breadth: the steps in a survey of water are not the water's
        n = len(path)
        if n > 8:
            e = float(np.clip(np.median(size[path]) / 6, 2, 60))
            pad = min(n - 1, int(3 * e))
            even = ndimage.gaussian_filter1d(np.pad(fit, pad, mode="reflect", reflect_type="odd"), e)[pad:pad + n]
            fit = np.maximum.accumulate(fit + np.clip(even - fit, -.35, .35))
        L[path] = np.maximum(fit, L[i]) if i >= 0 else fit
        done[path] = True
    out = np.zeros(wet.shape)
    out[wet] = L[part]
    f = wet.astype(float)
    g = lambda a: ndimage.gaussian_filter(a, 2.0)
    return np.where(wet, g(out * f) / np.maximum(g(f), 1e-6), 0)


def _held(w, r: int, runs: np.ndarray) -> tuple[np.ndarray, float]:
    """Where a river is held level, between locks or by a dam, and how high it stands there (metres over the origin's, the Earth taken
    flat). The laser says it where it met the water itself: all along it at one height. Between walls and bridges the survey's ground is
    guessed from what stands beside the water, and wavers by metres where the river does not."""
    scan, g = w.data["scans"][r], w.grids[r]
    none = np.zeros_like(runs), 0.0
    if scan is None or not runs.any():
        return none
    lab, k = ndimage.label(runs, np.ones((3, 3)))
    met = runs & (scan.water > .5) & scan.measured
    best, x, z = None, *g.centres()
    x, z = np.broadcast_arrays(x, z)
    for i in np.argsort(-np.bincount(lab.ravel(), minlength=k + 1)[1:]) + 1:
        m = met & (lab == i)
        if m.sum() < 60:
            continue
        h = scan.ground[m] - w.origin_elevation
        level = float(np.median(h[h < np.percentile(h, 25) + .15]))
        at = np.abs(h - level) < .2
        # stretch by stretch: a river that falls stands at another height in each
        part = np.floor(x[m] / 250).astype(int) * 1000 + np.floor(z[m] / 250).astype(int)
        same = [at[part == q].mean() > .25 for q in np.unique(part) if (part == q).sum() > 5]
        if len(same) >= 3 and np.mean(same) > .5:
            best = i, level
            break
    if best is None:
        return none
    # what bridges cut off from it is the same water, unless the laser met it at another height
    out, level = lab == best[0], best[1]
    for i in range(1, k + 1):
        if i != best[0]:
            h = scan.ground[met & (lab == i)] - w.origin_elevation
            low = np.percentile(h, 25) if len(h) > 12 else level
            if abs(low - level) < .25:
                out |= lab == i
    # Below a fall the same river stands lower, and has its own level: Niagara is held by a dam above, and runs free in its gorge.
    # And above one it is held only as far as it stands level: between that dam and the brink are rapids that come down fifteen metres.
    k, most = (max(1, int(56 / g.cell)), 1.2) if w.data.get("falls") else (max(1, int(24 / g.cell)), 5)
    low = ndimage.uniform_filter(np.where(out, np.clip(scan.ground - w.origin_elevation - level, -12, 12), 0).astype(np.float32), k)
    own = ndimage.uniform_filter(out.astype(np.float32), k)
    return out & (np.abs(low) < most * own), level


def _held_unseen(w, r: int, runs: np.ndarray) -> tuple[np.ndarray, float]:
    """The same in a town whose survey says nowhere where the laser met water. What it has there is guessed from quays, boats and bridges and lies too high (the Leie in Ghent
    stood over a metre above itself), so its lowest cells tell: a river between locks has them at one height, square after square; one that falls has them lower in each."""
    scan, g, native = w.data["scans"][r], w.grids[r], w.data.get("native")
    none = np.zeros_like(runs), 0.0
    if scan is None or native is None or float(np.median(native[r])) > 2 or (runs & (scan.water > .5)).any():
        return none
    x, z = np.broadcast_arrays(*g.centres())
    size = 250.0 if g.cell < 4 else 500.0
    n = int(math.ceil(2 * g.half / size))
    at = np.clip(((z - g.cz + g.half) / size).astype(int), 0, n - 1) * n + np.clip(((x - g.cx + g.half) / size).astype(int), 0, n - 1)
    mid = runs & scan.measured & (ndimage.distance_transform_edt(runs) * g.cell > (2.5 if g.cell < 4 else 4))
    low, many = np.full(n * n, np.nan), np.bincount(at[mid], minlength=n * n)
    h = scan.ground - w.origin_elevation
    for i in np.flatnonzero(many >= (60 if g.cell < 4 else 12)):
        low[i] = np.percentile(h[mid & (at == i)], 10)
    j, i = np.divmod(np.arange(n * n), n)
    far = np.hypot((i + .5) * size - g.half, (j + .5) * size - g.half)
    near = np.isfinite(low) & (far < 1600)
    if near.sum() < 3:
        return none
    weight = many * np.exp(-far / 800)
    agree = np.array([weight[near & (np.abs(low - y) < .2)].sum() for y in low[near]])
    level = low[near][agree > .6 * agree.max()].min()  # of two that many squares agree on, the lower: a guess errs upward
    same = near & (np.abs(low - level) < .2)
    if same.sum() < 3 or weight[same].sum() < .35 * weight[near].sum():
        return none
    level = float(np.average(low[same], weights=weight[same]))
    fits = np.isfinite(low) & (low > level - .3) & (low < level + 1.5)  # (lower it is past the lock, and a good deal higher before it)
    whole = ndimage.binary_propagation(same.reshape(n, n), np.ones((3, 3)), mask=fits.reshape(n, n))
    j, i = ndimage.distance_transform_edt(~np.isfinite(low).reshape(n, n), return_distances=False, return_indices=True)
    return runs & whole[j, i].ravel()[at], level


def _slack(Y: np.ndarray, size: np.ndarray, at: np.ndarray, sure: list) -> float | None:
    """The one level of water that hardly runs, or None if it falls: a river between a town's quays, a canal, a lowland reach. What a survey
    makes of it wavers by more than it falls, for boats, decks and wet noise."""
    if at.max() < 12 or (sure and np.ptp(sure) > .12):
        return None
    pick = np.argsort(np.random.default_rng(1).random(len(Y)) / size)[:400]  # the broad reaches rather than the slivers
    y, x = Y[pick], at[pick].astype(float)
    i, j = np.triu_indices(len(y), 1)
    far = np.abs(x[i] - x[j]) > .25 * at.max()
    if far.sum() < 30:
        return None
    falls = np.median((y[i] - y[j])[far] / (x[i] - x[j])[far]) * at.max()
    low, mid = np.percentile(y, [15, 60])
    if mid - low > .6 or abs(falls) > max(.25, 1.3 * (mid - low)):  # (what truly falls spreads by less than half its fall between those two)
        return None
    return float(np.median(sure)) if sure else float(np.median(y[y <= mid]))


def _spread(a: np.ndarray, m: np.ndarray) -> np.ndarray:
    """a where m, and the nearest such value elsewhere."""
    if m.all() or not m.any():
        return a
    i = ndimage.distance_transform_edt(~m, return_distances=False, return_indices=True)
    return a[tuple(i)]


def seen(f) -> bool:
    """Whether this water lies open to the sky: a town's reservoir often has a roof on it, and a stream a street."""
    t = dict(f.props.get("source_tags") or [])
    return not (t.get("covered") == "yes" or t.get("location") in ("underground", "indoor") or t.get("man_made") == "reservoir_covered" or t.get("tunnel") not in (None, "no"))


def _streets(w, g: Grid) -> np.ndarray:
    """Where a street or a path runs on the ground: no water stands there, whatever lies beside it."""
    from . import bridges
    on = [f.geom.buffer(max(bridges._wide(f) / 2, g.cell * .6)) for f in w.data["near"].get("segment", []) if f.geom.geom_type == "LineString" and not bridges._flags(f)]
    return surface.rasterize([(q, 1) for q in on], g) > 0 if on else np.zeros((g.n, g.n), bool)


def _basin(q) -> bool:
    """Standing water that people walled in: it has a rim, and its edge is laid, not strewn with pebbles."""
    return q.get("works", False) or q["cls"] in ("basin", "swimming_pool", "fountain") and q["poly"].area < 6000 or q["kind"] == "human_made" and (q["poly"].area < 2500 or q["id"].startswith("told/"))


def _keeps(q, town: bool) -> bool:
    """Whether a body lies just where the map has it: a basin, a hot spring, and any small standing water of a town, whatever it is called. The square round it is as level as its water, and
    the 330 m2 on Chicago's Cityfront Plaza ran out over all of it, to 1,900: a sheet that hung over the edge, seven metres above the lower streets."""
    return bool(_basin(q) or q.get("hot") or town and q["kind"] not in RUNS and q["poly"].area < 5000)


def _waterworks(out: list) -> None:
    """A small pool with no word on what it is, right beside a basin in a town, belongs to it: laid by the same masons."""
    great = [q["poly"] for q in out if _basin(q) and q["poly"].area > 300]
    for q in out:
        if q["cls"] in (None, "water") and q["kind"] not in RUNS and not q["name"] and q["poly"].area < 1500 and any(p.distance(q["poly"]) < 30 for p in great):
            q["works"] = True


def _flat(h: np.ndarray) -> bool:
    """Whether a laser saw the level face of a pool among the heights of its cells, though at its edges it met walls."""
    return float((abs(h - np.median(h)) < .2).mean()) > .5


BRIM = .2  # how high the ground lies over the water of a basin with a stone edge; at .12 every ripple ran out over it


def _edged(w, g, G: np.ndarray, L: np.ndarray, both: np.ndarray) -> np.ndarray:
    """The ground round basins with a stone edge: a hand's length over the water at the stone, and nowhere lower for some metres behind. (There the survey often has the water itself, a step beside the
    map's outline, and that ditch filled from the basin.) `L`: the height of the nearest water."""
    near, about = (surface.rasterize([(q.buffer(m), 1) for q in w.data["masoned"]], g, all_touched=True) > 0 for m in (max(.7, g.cell), 6))
    out = np.where(~both & (abs(G - L) < 1) & (near | about & (G < L + BRIM)), L + BRIM, G)
    if (sunk := ~both & (surface.rasterize([(q.buffer(2.5), 1) for q in w.data["masoned"]], g, all_touched=True) > 0)).any():  # one that lies below its lawn has the lawn come up to its wall, where the survey has a slope
        up = ndimage.maximum_filter(np.where(both, -1e4, G), max(3, 2 * round(2 / g.cell) + 1))
        out = np.where(sunk & (up > L + 1.2) & (up < L + 5), np.maximum(out, up), out)
    return out


def _masoned(q, town=False) -> bool:
    """A pool with a stone edge and a floor laid level: any in the middle of a town, and elsewhere one with a swimmer's or a mason's name, or whose outline somebody drew
    with a ruler or a pair of compasses. (An American subdivision's rain basin is a hollow in the grass.)"""
    p = q["poly"]
    return _basin(q) and not q.get("hot") and (town or q["cls"] in ("swimming_pool", "fountain") or p.area > .85 * p.minimum_rotated_rectangle.area or 4 * math.pi * p.area > .88 * p.length ** 2)


def _bodies(w):
    """What the map calls water: standing and running polygons, and the sea."""
    out, seas, seen = [], [], set()
    g = w.grids[2]
    box = shapely.box(-g.half, -g.half, g.half, g.half)
    pools = lambda f: f.props.get("class") in ("swimming_pool", "pool")
    houses = shapely.STRtree([f.geom for scope in ("near", "mid") for f in w.data[scope].get("building", [])]) if any(pools(f) for scope in ("near", "mid") for f in w.data[scope].get("water", [])) else None
    basins, pools_ = fountains.basins(w), w.data.get("pools") or []
    told = shapely.union_all(pools_)
    brinks = np.array([(b["line"] - 12 * falls._right(b["line"]))[len(b["line"]) // 2] for b in w.data.get("great") or []]).reshape(-1, 2)  # a spot in the river above each
    for scope in ("near", "mid"):
        for f in w.data[scope].get("water", []):
            if f.props["id"] in seen or f.geom.geom_type not in ("Polygon", "MultiPolygon"):
                continue
            seen.add(f.props["id"])
            c, s = f.props.get("class"), f.props.get("subtype")
            named = s == "ocean" or c in SEA
            if named or (f.props.get("is_salt") and f.geom.area > 5e6):
                lies = _lies(w, f.geom)  # (the ground of a sea may be its bed)
                if lies < 12 and (named or lies > -12):
                    seas.append(f.geom)  # (joined at once, below: one by one, a sea of a thousand islands was cut anew by every bay)
                    continue
                if named:  # an arm of a lake up in the hills is a "bay" too, and lies in the lake's own outline
                    continue
            hot = geysers.hot(f)
            if s == "physical" or f.geom.area < (4 if hot else 12) or c in ("swimming_pool", "pool") and f.geom.area < 12:
                continue
            if houses is not None and pools(f) and len(houses.query(f.geom.representative_point(), predicate="within")):
                continue  # up on a roof, or indoors: at street level it would flood the block
            if scope == "near" and f.geom.area < 900 and f.geom.centroid.within(basins):
                continue  # the fountain brings its own (fountains.py)
            if scope == "near" and f.geom.area < 5000 and things.covered(w, f.geom):
                continue  # and so does a pool told in parts
            if pools_ and f.geom.area < 20000 and f.geom.intersection(told).area > .4 * f.geom.area:
                continue  # somebody has said where its edges run
            if s in (None, "water") and shapely.contains_xy(f.geom, brinks).any():
                s = "river"  # nobody has said that it runs, but it goes over a great fall (Iguazu)
            geom = f.geom.intersection(box).buffer(0)
            for p in getattr(geom, "geoms", [geom]):
                if p.geom_type == "Polygon" and p.area > (4 if hot else 12):
                    out.append(dict(poly=p, kind=s or "lake", cls=c, name=f.name, id=f.props["id"], hot=hot))
    out += [dict(poly=q["poly"], kind="spring", cls="hot_spring", name=q["name"], id=q["id"], hot=True) for q in (w.data.get("springs") or {}).get("pools", []) if q.get("made")]
    out += [dict(poly=p, kind="human_made", cls="basin", name=None, id=f"told/{p.centroid.x:.1f}/{p.centroid.y:.1f}") for p in pools_ if p.geom_type == "Polygon" and p.area > 4]
    lines = [f.geom for scope in ("near", "mid") for f in w.data[scope].get("water", []) if f.geom.geom_type in ("LineString", "MultiLineString")]
    ocean = (seas[0] if len(seas) == 1 else shapely.union_all(seas)) if seas else None
    if ocean is not None:
        ocean = shapely.union_all([ocean, *(q for q in things.drowned(w) if q.intersects(ocean))])
    return _joined(_of_the_river(out), lines), ocean


def _of_the_river(out: list) -> list:
    """The bodies, with a mark (`reach`) on those that the map calls only water and that lie in a river: a pool below a fall, drawn by itself between two pieces of the river, was
    a still pond of another color with an edge straight across the stream. It keeps a level of its own, for the river's falls right through the drop on a coarse survey. A dock
    or a pond by the bank meets the river with less of its outline."""
    rivers = [q["poly"] for q in out if q["kind"] in RUNS and q["poly"].area > 400]
    if not rivers:
        return out
    tree = shapely.STRtree(rivers)
    for q in out:
        if q["kind"] != "water" or q["poly"].area < 400:
            continue
        by = tree.query(q["poly"], predicate="dwithin", distance=1.5)
        if len(by) and q["poly"].boundary.intersection(shapely.union_all([rivers[i].buffer(1.5) for i in by])).length > .3 * q["poly"].length:
            q["reach"] = True
    return out


def _lies(w, geom) -> float:
    """Metres over the sea of the ground that an outline has within our reach, as a rule."""
    g = w.grids[2]
    if shapely.get_num_coordinates(geom) > 5000:  # (what an outline does within a cell says nothing here, and each of a million corners is walked)
        geom = geom.simplify(g.cell / 4, preserve_topology=False)
    m = surface.rasterize([(geom, 1)], g, all_touched=True) > 0
    if not m.any():
        return 0.0
    return float(np.median((w.ground[2] + _curve(g))[m])) + w.origin_elevation


def _joined(out: list, lines: list, wide: float = 60.0) -> list:
    """The bodies, with a river whole again where the map leaves out the piece under a station or a broad bridge (the Thames at Blackfriars):
    a gap between two of its outlines no more than `wide` across, which the river's own line runs through."""
    runs, lines = [q for q in out if q["kind"] in RUNS and q["poly"].area > 400], shapely.STRtree(lines) if lines else None
    if lines is None or len(runs) < 2:
        return out
    tree, gone = shapely.STRtree([q["poly"] for q in runs]), set()
    for i, j in tree.query([q["poly"] for q in runs], predicate="dwithin", distance=wide).T:
        a, b = runs[i], runs[j]
        if i >= j or id(a) in gone or id(b) in gone or a["poly"].distance(b["poly"]) < .5:
            continue
        near = a["poly"].buffer(wide * 1.5).intersection(b["poly"].buffer(wide * 1.5))
        both = shapely.union(a["poly"], b["poly"]).intersection(near.buffer(wide))
        gap = both.buffer(wide / 2 + 1, join_style="mitre").buffer(-wide / 2 - 1, join_style="mitre").difference(both).intersection(near)
        for p in getattr(gap, "geoms", [gap]):
            if p.geom_type != "Polygon" or p.area < 20 or max(p.distance(a["poly"]), p.distance(b["poly"])) > .5:
                continue
            if any(lines.geometries[k].intersection(p).length > .5 * a["poly"].distance(b["poly"]) for k in lines.query(p, predicate="intersects")):
                whole = shapely.union_all([a["poly"], p.buffer(.6), b["poly"]])
                if whole.geom_type == "Polygon":
                    b["poly"], b["name"] = whole, b["name"] or a["name"]  # (the later one, which later pairs may join again)
                    gone.add(id(a))
                    break
    return [q for q in out if id(q) not in gone]


def _tidal(w, out: list, ocean):
    """Rivers that the map ends at a line but the tide does not: the East River, the Hudson, the foot of the Thames. One that opens into
    the sea and lies as level with it as a tide goes is sea, and so is a cove or a harbour with a name and an outline of its own.
    Gives the sea with them in it, and takes them out of the list."""
    g, joined = w.grids[2], []
    left = [q for q in out if "far" not in q and q["kind"] != "reservoir" and (q["poly"].area > 2000 if q["kind"] in RUNS else q["kind"] != "human_made" and q["cls"] not in ("swimming_pool", "pool"))]
    edge = ocean.intersection(shapely.box(-g.half, -g.half, g.half, g.half).buffer(200))
    while True:
        more = []
        for q in left:
            if not q["poly"].dwithin(edge, 3):
                continue
            if "lies" not in q:  # over the sea, measured down its middle
                p, broad = q["poly"], 2 * q["poly"].area / q["poly"].length
                core = p.buffer(-.3 * broad)
                core = p if core.is_empty else core
                x0, z0, x1, z1 = core.bounds
                step = max(4.0, math.sqrt((x1 - x0) * (z1 - z0) / 60000))
                x, z = (a.ravel() for a in np.meshgrid(np.arange(x0, x1 + step, step), np.arange(z0, z1 + step, step)))
                m = shapely.contains_xy(core, x, z)
                h = w.height(x[m], z[m]) + geo.drop(x[m] ** 2 + z[m] ** 2) + w.origin_elevation if m.sum() > 5 else np.array([99.0])
                q["lies"] = np.percentile(h, [10, 80])
            low, high = q["lies"]
            # it may lie at any state of the tide, or show its bed, but it does not climb
            level = high < 1.8 or high < 2.6 and high - low < 1.6
            if q["kind"] not in RUNS and level:  # a pond behind the beach is not
                level = -1.5 < low and high < 1.2 or q["poly"].intersection(ocean).area > .5 * q["poly"].area
            if level:
                more.append(q)
        if not more:
            break
        left = [q for q in left if not any(q is m for m in more)]
        joined += more
        edge = shapely.union_all([m["poly"] for m in more])
    if joined:
        out[:] = [q for q in out if not any(q is j for j in joined)]
        # the line between two outlines is drawn twice and seldom the same
        ocean = _seamed([ocean] + [q["poly"] for q in joined])
        rivers = [q["poly"] for q in joined if q["kind"] in RUNS]
        here = shapely.box(-2000, -2000, 2000, 2000)
        w.data["tidal_share"] = sum(p.intersection(here).area for p in rivers) / max(ocean.intersection(here).area, 1)
        w.data["tidal"] = [q["name"] for q in sorted(joined, key=lambda q: -q["poly"].area) if q["name"]]
    return ocean


def _seamed(shapes: list, wide: float = 3.0):
    """One outline of several, without the slit between two that were drawn along each other. (Every other shore stays where it is: made broader all round, the water took its quays and ate up narrow piers.)"""
    whole, r = shapely.union_all(shapes), wide / 2 + .1
    slits, sound = [], functools.cache(lambda j: shapely.make_valid(shapes[j]))
    for i, a in enumerate(shapes[1:], 1):
        about = a.buffer(2 * wide)
        by = [q for q in (sound(j).intersection(about) for j, b in enumerate(shapes) if j != i and b.dwithin(a, wide)) if not q.is_empty and q.intersection(a).area < .5 * a.area]
        if by:
            here = whole.intersection(about)
            slit = here.buffer(r, join_style="mitre").buffer(-r, join_style="mitre").difference(here)
            slits.append(slit.intersection(a.buffer(r + .1)).intersection(shapely.union_all(by).buffer(r + .1)))
    more = [q.buffer(.05, join_style="mitre") for s in slits for q in getattr(s, "geoms", [s]) if q.geom_type == "Polygon" and q.area > .01]
    return shapely.union_all([whole] + more) if more else whole


def _strand(w, g: Grid) -> np.ndarray:
    """Cells the map calls beach."""
    land = w.data["near"].get("land", []) + w.data["near"].get("land_use", [])
    return surface.rasterize([(f.geom, 1) for f in land if (f.props.get("class") or f.props.get("subtype")) in ("beach", "sand", "shingle") and f.geom.geom_type in ("Polygon", "MultiPolygon")], g) > 0


def _piers(w, g: Grid, both: np.ndarray) -> np.ndarray:
    """What was built in the water: a bridge's feet, a fort. Its walls go straight down, where an island of that size shelves."""
    lab, k = ndimage.label(~both)
    out = np.zeros_like(both)
    if k < 2:
        return out
    scope = {k: w.data["near"].get(k, []) + (w.data["mid"].get(k, []) if g.cell >= 4 else []) for k in ("building", "infrastructure", "segment")}
    made = [(f.geom, 1) for f in scope.get("building", [])] + [(f.geom.buffer(3), 1) for f in scope.get("infrastructure", []) if f.props.get("class") in ("bridge_support", "bridge", "pier", "breakwater")]
    made += [(f.geom.buffer(5), 1) for f in scope.get("segment", []) if any("is_bridge" in (r.get("values") or []) for r in f.props.get("road_flags") or [])]
    if not made:
        return out
    built, i = surface.rasterize(made, g) > 0, np.arange(k + 1)
    size, share = np.bincount(lab.ravel(), minlength=k + 1) * g.cell**2, np.bincount(lab.ravel(), weights=built.ravel(), minlength=k + 1)
    ok = (size < 6000) & (share * g.cell**2 > .35 * size) & (i > 0)
    return ok[lab]


def _under(w, g: Grid) -> np.ndarray | None:
    """What lies under a bridge, and a step to either side of it."""
    decks = [(b.outline.buffer(max(1.5, g.cell)), 1) for b in w.data.get("bridges") or [] if getattr(b, "outline", None) is not None]
    return surface.rasterize(decks, g, all_touched=True) > 0 if decks else None


def _dark(scan, lab: np.ndarray, G: np.ndarray, cell: float, under: np.ndarray | None = None, kept=()) -> tuple[np.ndarray, np.ndarray]:
    """Water swallows the laser, so the holes in a scan draw a river's edge to the metre on the day it was flown.
    Gives the mapped bodies moved onto those holes, and the ground with each hole at the height of its nearest bank.
    `under` a bridge the laser met no ground either: water is there where the map has it, and does not run on along the road.
    `kept`: the numbers of small pools, which stay where the map has them. A house is a hole too: a pool of 78 m2 on a roof by Lombard Street became 5,400 m2 of water, the block and the streets round it."""
    hole = ndimage.binary_opening(closed(~scan.measured, 2), iterations=2 if cell < 3 else 1)
    if under is not None:
        hole = np.where(under, lab > 0, hole)
    # Where the flight ended there are no returns either, and no water: past the border in the middle of Niagara the river is where the map has it.
    parts, k = ndimage.label(hole)
    n_ = np.arange(k + 1)
    # A corner that no flight covered can be smaller than that. There the heights are another survey's, and steep: a brook of two metres in such a one became a pool on the wall of the Grand Canyon.
    off = np.zeros_like(hole)
    if k:
        size, mapped = ndimage.sum_labels(hole, parts, n_[1:]) * cell**2, ndimage.mean(lab > 0, parts, n_[1:])
        steep = np.zeros(k)
        if (big := (size > 1e4) & (mapped < .6)).any():
            steep[big] = ndimage.median(np.hypot(*np.gradient(ndimage.gaussian_filter(G, 3 / cell), cell)), parts, n_[1:][big])
        off = np.isin(parts, n_[1:][(mapped < .6) & ((size > 3e5) | (steep > .4))])
    hole &= ~off
    near = ndimage.binary_dilation(lab > 0, iterations=max(1, int(12 / cell)))
    parts, k = ndimage.label(hole & near)
    if not k:
        return lab, G
    reach = ndimage.binary_propagation(hole & (lab > 0), mask=hole & ndimage.binary_dilation(near, iterations=max(1, int(50 / cell))))
    size = np.bincount(lab.ravel(), weights=~off.ravel())
    inside = np.bincount(lab.ravel(), weights=hole.ravel())
    dark = inside > .3 * size  # a scan that did return from the water drew no holes in it
    dark[0] = False
    if not dark.any():
        return lab, G
    who = _spread(lab, lab > 0)
    dark[[i for i in kept if i < len(dark)]] = False
    out = np.where(dark[lab], 0, lab)
    out = np.where(reach & dark[who], who, out)
    out = np.where(off, lab, out)
    bank = ndimage.binary_erosion(scan.measured & ~reach, iterations=1)
    if under is not None and (bank & ~under).any():  # (nor does it stand as high as the ramp the road comes by)
        bank &= ~ndimage.binary_dilation(under, iterations=max(1, int(3 / cell)))
    return out, np.where((out > 0) & ~off, _spread(G, bank), G)


def _bars(w, r: int, run: np.ndarray, over) -> np.ndarray | None:
    """The stones that stand dry between a river's mapped banks. A satellite's pixel is ten metres wide and most of a small river's
    hold some bank as well, so each is taken apart: how much water, stones and grass, whose green and infrared are read off
    near by, make up what it shows."""
    see = (w.data.get("infrared") or [None, None])[r] if r < 2 else None
    g = w.grids[r]
    if see is None or run.sum() * g.cell**2 < 4000 or (w.data.get("scans") or [None, None])[r] is not None:
        return None  # where a laser has been, it has seen the stones itself
    if any(f.props.get("class") == "fairway" for f in (w.data.get("near") or {}).get("water", [])):
        return None  # ships go here: it is dredged from quay to quay, and what is pale along them are boats
    if np.median(w.ground[r][run]) + w.origin_elevation < 6:
        return None  # so near the sea it is the tide that comes and goes, over mud, and one day's picture says nothing of the next
    green, red = see
    # over a bridge the satellite sees its deck, as gray as stones are: the river under it is as it is to either side
    decks = [(b.outline.buffer(9), 1) for b in w.data.get("bridges") or [] if b.outline is not None]
    if decks and (deck := surface.rasterize(decks, g) > 0).any() and (run & ~deck).any():
        green, red = (np.where(run & deck, _spread(v, run & ~deck), v) for v in see)
    d, out = ndimage.distance_transform_edt(run) * g.cell, ndimage.distance_transform_edt(~run) * g.cell
    x, z = g.centres()
    calm = run & ~((green > .13) & (green > red * .8))  # foam is as bright as stones are
    for f in over:
        calm &= np.hypot(x - f["foot"][0], z - f["foot"][2]) > f["wide"] * .5 + .3 * f["high"]
    heart, bank = calm & (d > 7), (out > 12) & (out < 60) & (red > .2)
    if heart.sum() * g.cell**2 < 2000 or not bank.any():
        return None
    # Stones and grass send back at least as much infrared as green, and only water less. A clear river a hundred metres wide has weed and
    # shallows on its bed, lighter than its depths in a cliff's shade: at Horseshoe Bend half the Colorado was taken for stones.
    open_ = green > 1.04 * red
    wet = heart & (red <= np.percentile(red[heart], 12))
    stony = heart & ~open_ & (red < .55 * np.median(red[bank]))
    stony &= green >= np.percentile(green[stony], 88) if stony.any() else False
    if not stony.any():
        return None
    water, stone, grass = (np.array([np.median(green[m]), np.median(red[m])]) for m in (wet, stony, bank))
    if stone[0] - water[0] < .012 or stone[1] - water[1] < .015:
        return None  # it runs from bank to bank
    M = np.stack([stone - water, grass - water], 1)
    if abs(np.linalg.det(M)) < 1e-4:
        return None
    share = np.tensordot(np.linalg.inv(M), np.stack([green - water[0], red - water[1]]), 1)
    bar = calm & (ndimage.gaussian_filter(share.clip(0, 1).sum(0), 2 / g.cell) > .5) & ~open_
    # Through a town a river runs from wall to wall. What looks like stones there is the shade of the quays, trees over the parapet, or silt in the water.
    roofs = surface.rasterize([(f.geom, 1) for f in (w.data.get("near") or {}).get("building", []) if f.geom.area > 0], g) > 0
    if roofs.any():
        from .embank import built as share_of  # (a park or a palace garden lies in a city too: barges at a quay before the Eiffel Tower were taken for banks of sand)
        built = share_of(roofs, run, g.cell, (320,))
        bar &= built < .16
    # a pixel's worth of stones is a guess; and the river goes through, whatever the light says
    bar = ndimage.binary_opening(bar, iterations=max(1, int(3 / g.cell)))
    lab, n = ndimage.label(bar)
    if n:
        bar &= (ndimage.sum_labels(bar, lab, np.arange(n + 1)) * g.cell**2 > 250)[lab]
    if not .02 < bar.sum() / run.sum() < .85:
        return None
    lab, n = ndimage.label(run & ~bar)  # slivers cut off between the stones and the bank are bank
    size = ndimage.sum_labels(run, lab, np.arange(n + 1)) * g.cell**2
    bar = bar | (run & ((size < 300) & (np.arange(n + 1) > 0))[lab])
    bar &= ~_thread(run, bar, share.sum(0), g.cell)
    # Somebody drew these banks with a few straight strokes. Where a river lays stones it lays them in spits and coves.
    steep = np.hypot(*np.gradient(ndimage.gaussian_filter(w.ground[r], 2 / g.cell), g.cell)) > .35
    calm &= built < .16 if roofs.any() else True
    spits = run & (ndimage.distance_transform_edt(run & ~bar) * g.cell < _rough(g, run.shape) * 1.6)
    return bar | (spits & calm & ~ndimage.binary_dilation(steep, iterations=max(1, int(3 / g.cell))))


def _lip(g, fall, wet):
    """The cells round a fall's brink, how far each is from it, and how high the brink stands nearest each; None where none is wet."""
    v = fall["verts"].reshape(-1, 8)
    v = v[v[:, 7] == 0]
    i, j = np.clip((v[:, 2] - g.cz + g.half) / g.cell, 0, g.n - 1).astype(int), np.clip((v[:, 0] - g.cx + g.half) / g.cell, 0, g.n - 1).astype(int)
    sl = (slice(max(0, i.min() - 40), i.max() + 41), slice(max(0, j.min() - 40), j.max() + 41))
    if not wet[sl].any():
        return None
    X, Z = (np.broadcast_to(q, wet.shape)[sl] for q in g.centres())
    d = np.array([np.hypot(X - q[0], Z - q[2]) for q in v])
    return sl, d.min(0), v[d.argmin(0), 1]


def _to_brink(g, lies, wet, lev, runs, fx, fz, G, air):
    """The river goes on to the line its water falls over by. The map often ends it a few metres before that, or draws it to a point, and whoever looks down on the fall
    sees it spring from dry gravel."""
    short, high, past = lies(*(np.broadcast_to(q, wet.shape) for q in g.centres()))
    by = wet & runs & (short > 0) & (short < 24) & (past < 4) & (np.abs(lev - high) < 2)
    if not by.any():
        return wet, lev, runs, fx, fz, G
    # (as broad as the fall at the brink, and less so the farther up it is, or its bank would jump where this begins)
    more = (ndimage.distance_transform_edt(~by) * g.cell < 16 * (1 - np.clip(short / 24, 0, 1))) & ~wet & ~air & (short > 0) & (past < .15 * short) & (G < high + 1.5)
    lab, _ = ndimage.label(more | by)  # (no puddle by itself)
    more &= np.isin(lab, np.unique(lab[by]))
    lev, fx, fz = (np.where(more, _spread(q, by), q) for q in (lev, fx, fz))
    lev = np.where(more, np.minimum(lev, high + .12 + .035 * short), lev)
    return wet | more, lev, runs | more, fx, fz, np.where(more, np.minimum(G, lev - .3), G).astype(G.dtype)


def _shoulders(g, f, wet, lev, runs, G):
    """Beside the end of a fall the river above it never touches the pool below: drawn as one water it was a white ramp from the one up to the other. A shoulder of
    rock stands between them, as high as the river's bank."""
    x, z = g.centres()
    by = np.hypot(x - f["foot"][0], z - f["foot"][2]) < f["wide"] + f["high"] + 12
    mid = f["foot"][1] + .5 * f["high"]
    low = wet & by & (lev < mid)
    rock = wet & runs & by & (lev > mid) & (ndimage.distance_transform_edt(~low) * g.cell < 3.2) if low.any() else low
    if not rock.any():
        return wet, runs, G
    return wet & ~rock, runs & ~rock, np.where(rock, np.maximum(G, lev + .35), G).astype(G.dtype)


def _thread(run: np.ndarray, bar: np.ndarray, dry: np.ndarray, cell: float) -> np.ndarray:
    """Where the river gets through, when the stones found would dam it: by the wettest way from piece to piece, a few metres wide."""
    from scipy.sparse import coo_matrix
    from scipy.sparse.csgraph import dijkstra
    keep = np.zeros_like(run)
    lab, n = ndimage.label(run)
    size = lambda m, q, k: ndimage.sum_labels(m, q, np.arange(k + 1)) * cell**2
    for i in np.flatnonzero(size(run, lab, n) > 2000):
        if not i:
            continue
        box = ndimage.find_objects((lab == i).astype(int))[0]
        m, b = lab[box] == i, bar[box]
        wet, k = ndimage.label(m & ~b)
        big = [j for j in np.flatnonzero(size(m, wet, k) > 400) if j]
        if len(big) < 2:
            continue
        ids = np.full(m.shape, -1)
        ids[m] = np.arange(m.sum())
        cost = np.where(m & ~b, .01, .3 + np.clip(dry[box], 0, 2))
        I, J, D = [], [], []
        to, on, all_ = slice(None, -1), slice(1, None), slice(None)
        for p, q, far in (((all_, to), (all_, on), 1), ((to, all_), (on, all_), 1), ((to, to), (on, on), 1.414), ((to, on), (on, to), 1.414)):
            t = (ids[p] >= 0) & (ids[q] >= 0)
            I.append(ids[p][t]), J.append(ids[q][t]), D.append((cost[p] + cost[q])[t] * far)
        graph = coo_matrix((np.concatenate(D), (np.concatenate(I), np.concatenate(J))), (m.sum(),) * 2).tocsr()
        first = max(big, key=lambda j: (wet == j).sum())
        start = ids[wet == first][0]
        _, back = dijkstra(graph, directed=False, indices=start, return_predecessors=True)
        way = np.zeros(int(m.sum()), bool)
        for j in big:
            at = ids[wet == j][0]
            while at >= 0 and not way[at]:
                way[at] = True
                at = back[at]
        line = np.zeros_like(m)
        line[m] = way
        keep[box] |= m & (ndimage.distance_transform_edt(~line) * cell < 5)
    return keep


def _plunge(g, f, wet, lev, runs, fx, fz, G, air, curve):
    """What falls has dug its pool: one level sheet, climbing no bank, with a shore among boulders where the map has a few straight strokes."""
    x, z = g.centres()
    far = np.hypot(x - f["foot"][0], z - f["foot"][2])
    much = np.clip(1.6 - far / (.5 * f["wide"] + .45 * f["high"] + 8), 0, 1)
    top = f["foot"][1] + .3 - (curve - geo.drop(f["foot"][0] ** 2 + f["foot"][2] ** 2))
    pool = wet & runs & (much > 0) & (np.abs(lev - top) < max(4, .08 * f["high"]))
    if pool.sum() * g.cell**2 < 60:
        return wet, lev, runs, fx, fz, G
    lev = np.where(pool & (much > .5), np.minimum(lev, top), lev)
    shore = (ndimage.distance_transform_edt(pool) - ndimage.distance_transform_edt(~pool)) * g.cell + 2.2 * much * _rough(g, wet.shape)
    level = _spread(lev, pool)
    beside = ndimage.binary_dilation(pool, iterations=max(1, int(4 / g.cell))) & ~air
    now = beside & (shore > 0) & (G < level + 1.2)
    # and it reaches to under the fall, whatever was lying there on the day of the survey
    dx, dz = x - f["foot"][0], z - f["foot"][2]
    out, along = dx * f["way"][0] + dz * f["way"][1], np.abs(dz * f["way"][0] - dx * f["way"][1])
    now |= ndimage.binary_dilation(pool, iterations=int(12 / g.cell)) & (along < .55 * f["wide"] + 2) & (out > -4) & (out < 9) & (G < level + np.where(out > -.5, 60, np.where(out > -1.5, 7, 2.5)))
    # what is cut off from the pool by that is a puddle on dry ground
    lab, n = ndimage.label(now | (wet & ~pool))
    size = np.bincount(lab.ravel(), minlength=n + 1) * g.cell**2
    now &= size[lab] > 60
    gone, more = pool & ~now, now & ~wet
    lev, fx, fz = (np.where(more, _spread(q, pool), q) for q in (lev, fx, fz))
    # the water comes down to where the pool lies now: a hand above it, and the ground behind shows through as a ruled line
    under = now & (along < .55 * f["wide"] + 2) & (np.abs(out) < 9)
    if under.any():
        y = float(np.median((lev + curve)[under])) - geo.drop(f["foot"][0] ** 2 + f["foot"][2] ** 2)
        last = f["verts"][:, 7] > .9999
        f["verts"][last, 1] = np.minimum(f["verts"][last, 1], y - .3)
        f["foot"][1] = round(min(f["foot"][1], y), 2)
    # what is left standing beside the part dug for it leans back from the water, and does not stand up out of it in blades
    dug = now & (G > level + 1.2)
    if dug.any():
        by, (i, j) = ndimage.distance_transform_edt(~now, return_indices=True)
        lean = ndimage.binary_dilation(dug, iterations=int(9 / g.cell)) & ~now & (out > -.5)
        G = np.where(lean, np.minimum(G, level[i, j] + .3 + 1.3 * by * g.cell + .5 * _rough(g, wet.shape).clip(-1, 1)), G).astype(np.float32)
    return (wet & ~gone) | more, lev, (runs & ~gone) | more, fx, fz, G


def _line(wet: np.ndarray, soft: float) -> tuple[np.ndarray, np.ndarray]:
    """How many cells inside an even shoreline each cell lies, less than nought on land, and where that is told: within a cell
    or two of the shore, and not where the water is a thread that such a line would lose."""
    v = ndimage.gaussian_filter(wet.astype(np.float32), soft)
    broad = ndimage.binary_dilation(ndimage.distance_transform_edt(wet) > 2.2 * soft, iterations=int(4 * soft))
    return soft * ndtri(v.clip(1e-3, 1 - 1e-3)), broad & (v > .1) & (v < .9)


def _rough(g, shape) -> np.ndarray:
    """Unevenness a few metres wide and finer, around nought and seldom past two."""
    k = np.random.default_rng(11)
    a, b = (ndimage.gaussian_filter(k.normal(size=shape), max(s / g.cell, .6)) for s in (5, 1.6))
    return a / a.std() * .8 + b / b.std() * .4


def _bends(m: np.ndarray, d: np.ndarray, width: np.ndarray, fx, fz, cell: float) -> np.ndarray:
    """How many times deeper than on a straight reach a river lies at each cell. In a bend it digs under its outer bank and shelves toward
    the inner one, the more the tighter it turns: two to three times the mean (Thorne, over some hundred bends)."""
    if m.sum() < 9 or width[m].max() < 12:
        return np.ones(m.shape, np.float32)
    W = float(np.median(width[m & (width > 12)]))
    f = np.hypot(fx, fz)
    some = m & (f > 1e-7)
    soft = max(.45 * W / cell, 1)
    den = ndimage.gaussian_filter(some.astype(np.float32), soft) + 1e-6
    tx, tz = (ndimage.gaussian_filter(np.where(some, q / np.maximum(f, 1e-9), 0).astype(np.float32), soft) / den for q in (fx, fz))
    n = np.maximum(np.hypot(tx, tz), .05)
    tx, tz = tx / n, tz / n
    turn = np.gradient(tz, cell, axis=1) - np.gradient(tx, cell, axis=0)  # one over the radius, more than nought where it turns from x to z
    turn = np.where(m, ndimage.gaussian_filter(np.where(m, turn, 0), soft) / den, 0)
    tight = 1 / np.maximum(np.abs(turn), 1e-6) / np.maximum(width, 4)
    most = np.where(tight < 14, 2.07 - .19 * np.log(np.clip(tight - 2, .05, 12)), 1.6) * np.clip((16 - tight) / 8, 0, 1)
    gx, gz = np.gradient(ndimage.gaussian_filter(d, max(1.5, 3 / cell)), cell, axis=1), np.gradient(ndimage.gaussian_filter(d, max(1.5, 3 / cell)), cell, axis=0)
    side = np.clip((-tz * gx + tx * gz) * np.sign(turn), -1, 1) * np.clip(1 - 2 * d / np.maximum(width, 1), 0, 1)  # out from the middle toward the outer bank
    more = 1 + np.maximum(most - 1, 0) * np.where(side > 0, .35 + side, .35 + 1.2 * side)
    return np.where(m, ndimage.gaussian_filter(np.where(m, more, 1), max(1, .06 * W / cell)).clip(.4, 2.8), 1).astype(np.float32)


def _depth(d: np.ndarray, bank: np.ndarray, most: np.ndarray | float) -> np.ndarray:
    """How deep the bed lies d metres out: the bank's slope carried on, easing into the deepest it gets."""
    return most * -np.expm1(-(d * bank) / np.maximum(most, .05))


def _boats(drawn: np.ndarray, cover: np.ndarray | None, cell: float) -> np.ndarray:
    """Where what stands in a town's river is a row of boats, whose place the survey filled with a mound: both the map and the picture from orbit have water there.
    (Before the Eiffel Tower that was a green shoal in the middle of the Seine.)"""
    if cover is None:
        return np.zeros(drawn.shape, bool)
    return drawn & (ndimage.uniform_filter((np.asarray(cover) == 80).astype(np.float32), int(12 / cell) | 1) > .9)


def _one_level(w, out: list) -> None:
    """Every ring has a survey of its own, and one was two metres off the other over Crater Lake: a step ran across it, bare of all that the lake mirrored beyond.
    The finest that sees a good piece of a lake says how high it stands in all of them."""
    for q in out:
        if q["poly"].area < 2e4 or q["kind"] in RUNS or _basin(q):
            continue
        for g, H in zip(w.grids[:2], w.ground):
            m = ndimage.binary_erosion(surface.rasterize([(q["poly"], 1)], g) > 0, iterations=2)
            if m.sum() * g.cell**2 > 2e4 and fall_ok(h := (H + _curve(g))[m], True):
                q["level"], q["one"] = float(np.median(h)), True
                break


def _one_water(w, out: list, reach: float = 40.0, most: float = 2.0) -> int:
    """The canals of a town are one water, cut up on the map by its bridges, and stand at one height from lock to lock. A laser gets nothing back from most of it,
    and what the survey has there is guessed from boats, trees and the houses on either side: Bruges had its canals a metre too high, at the doorsills, and its quays as ramps
    up to them. So the level is asked of those that it did see, broad ones that lie flat, and the others take that of the nearest by water. Amsterdam's survey, in cells of five metres,
    had every canal at another height, a metre apart: what is guessed lies too high, so the lowest of a good many are right.
    Gives back how many were told theirs."""
    from scipy.sparse import coo_matrix
    from scipy.sparse.csgraph import connected_components
    native = w.data.get("native")
    if native is None or float(np.median(native[0])) > 6:
        return 0
    still = [q for q in out if q["kind"] in ("canal", "water", "lake") and q.get("cls") != "pond" and "far" not in q and not q.get("hot") and not _basin(q) and not q.get("stone") and q["poly"].area > 400]
    if not any(q["kind"] == "canal" for q in still):
        return 0
    fine = float(np.median(native[0])) <= 2
    seen, lows, sure = [None] * len(still), [None] * len(still), [False] * len(still)
    for g, H in zip(w.grids[:2], w.ground):
        lab = surface.rasterize([(q["poly"], i + 1) for i, q in enumerate(still)], g, np.int32)
        for i, box in enumerate(ndimage.find_objects(lab, max_label=len(still))):
            if box is None or lows[i] is not None:
                continue
            m = np.pad(lab[box] == i + 1, 1)
            mid = (ndimage.distance_transform_edt(m) * g.cell > 2.5)[1:-1, 1:-1]
            if mid.sum() < (150 if g.cell < 2 else 12):
                continue
            low, quarter, half = np.percentile((H + _curve(g))[box][mid], [5, 25, 50])
            lows[i] = low
            if half - low < .4 and g.cell < 2:
                seen[i], sure[i] = float(quarter), half - low < .15 and fine
            elif still[i].get("level") is not None:
                seen[i] = still[i]["level"]
    shapes = [q["poly"] for q in still]
    a, b = shapely.STRtree(shapes).query(shapes, predicate="dwithin", distance=reach)
    beside = [[int(j) for j in b[a == i] if j != i] for i in range(len(still))]
    told, areas = 0, np.array([p.area for p in shapes])

    _, net = connected_components(coo_matrix((np.ones(len(a)), (a, b)), (len(still), len(still))))
    joined = np.isin(net, net[[q["kind"] == "canal" for q in still]])  # a lake or a dock that no canal comes to has a level of its own

    def ask(i, all_=False):  # what the nearest ones by water say that the survey did see, or all of them: their level, and how much water that is
        ring, been = beside[i], {i, *beside[i]}
        near = [j for j in ring if seen[j] is not None]
        while ring and (all_ or not near):
            ring = [j for j in dict.fromkeys(j for k in ring for j in beside[k]) if j not in been and shapes[j].distance(shapes[i]) < 1500]
            been.update(ring)
            near += [j for j in ring if seen[j] is not None]
        if not near or not joined[i]:
            return None, 0.0
        near.sort(key=lambda j: seen[j])
        size = np.cumsum(areas[near])
        return seen[near[np.searchsorted(size, size[-1] * (.2 if all_ else .5))]], float(size[-1])

    # along a narrow one the guess from its banks can lie flat as well, but it lies too high
    guessed = [i for i in range(len(still)) if seen[i] is not None and not sure[i] and still[i].get("level") is None and (by := ask(i, True))[1] > 3 * areas[i] and .3 < seen[i] - by[0] < most]
    for i in guessed:
        seen[i] = None
    for i, q in enumerate(still):
        level = seen[i] if sure[i] or fine and seen[i] is not None else ask(i, not fine)[0]
        if lows[i] is not None and q.get("level") is None and level is not None and -.5 < lows[i] - level < most:  # (what lies much higher is above a lock)
            q["to_be"] = level, q["kind"] == "canal" or seen[i] is None
    for q in still:
        if (be := q.pop("to_be", None)) is not None:
            (q["level"], q["dug"]), q["one"], told = be, True, told + 1
    return told


def _no_sump(out: list, reach: float = 40.0, step: float = .7) -> list:
    """Still water that lies lower than all the still water round it, a bridge's breadth away, would have been filled by it: a survey that got nothing
    back from the water guesses, and between high houses it guesses a trench (Amsterdam's Singel lay three metres under the canals it runs into, and one looked down
    over the quay into a pit). It stands as high as the lowest of them. Several that lie deep side by side are one. Gives back the ones it raised.
    A river may lie lower than all that comes down to it, and so may a garden's last pond, and what is down a flight of locks: that has one neighbour and no more."""
    still = [q for q in out if not q.get("runs") and q.get("level") is not None and "far" not in q and q["kind"] != "river" and q.get("cls") != "pond" and not q.get("hot") and not _basin(q) and q["poly"].area > 150]
    if len(still) < 3:
        return []
    shapes = [q["poly"] for q in still]
    beside = [set() for _ in still]
    for i, j in shapely.STRtree(shapes).query(shapes, predicate="dwithin", distance=reach).T:
        if i != j:
            beside[i].add(int(j))
    size, was, raised = np.array([p.area for p in shapes]), np.array([q["level"] for q in still]), set()
    lies = was.copy()
    for i in np.argsort(was):
        pit, rim = {int(i)}, set(beside[i])
        while rim:  # take in what lies as deep, till all that is round it lies higher
            low = {j for j in rim if lies[j] < lies[i] + step}
            if not low:
                break
            pit |= low
            rim = set().union(*(beside[j] for j in pit)) - pit
        if len(rim) >= 2 and size[list(pit)].sum() < 2 * size[list(rim)].sum():
            lies[list(pit)] = min(lies[j] for j in rim)
            raised |= pit
    for i in raised:
        still[i]["level"] = float(lies[i])
    return [still[i] for i in raised]


def fill(w) -> None:
    """Put the water in the world: levels, flow, beds under it and a map of it for each ring."""
    out, ocean = _bodies(w)
    town = False
    if out or hasattr(ocean, "area"):
        town = folk.where(w).town > .5
        for q in out:
            q["poly"] = ships.moored(w, q["poly"], town)
        ocean = ships.moored(w, ocean, town) if hasattr(ocean, "area") else ocean
    if town:
        _waterworks(out)
    for q in out:
        q["stone"] = _masoned(q, town)
    w.data["basins"], w.data["masoned"] = [q["poly"] for q in out if _basin(q)], [q["poly"] for q in out if q["stone"]]
    sea_y = -w.origin_elevation
    cover, covers = w.data["covers"][2], w.data["covers"]
    g2 = w.grids[2]
    abs2 = w.ground[2] + _curve(g2) + w.origin_elevation
    if ocean is None and cover is not None and w.origin_elevation < 2500:
        flat = (cover == 80) & (np.abs(abs2) < 6)  # a tidal river is as low, but nowhere as wide
        if flat.mean() > .002 and ndimage.binary_erosion(flat, np.ones((3, 3)), iterations=max(2, int(700 / g2.cell)), border_value=1).any():
            ocean = "far"
    n = len(w.grids)
    before = [a.copy() for a in w.ground]
    w.data["wet_far"] = {}  # metres to shore and depth, for the next ring in
    levels, wets, flows, seas = [None] * n, [None] * n, [None] * n, [None] * n
    for q in out:
        q["runs"] = False

    # A great lake reaches far beyond the laser's survey, and stands where the laser met it: the coarse heights farther out are of
    # another year, and a metre lower or higher.
    if (scan := w.data["scans"][1]) is not None:
        for q in out:
            if q["poly"].area > 1e5 and q["kind"] not in RUNS:
                h = scan.ground[(surface.rasterize([(q["poly"].buffer(-20), 1)], w.grids[1]) > 0) & scan.measured] - w.origin_elevation
                if len(h) > 400 and np.ptp(np.percentile(h, [20, 80])) < .5:
                    q["level"] = float(np.median(h))
    _one_level(w, out)
    if town:
        _one_water(w, out)

    # lakes past the mapped middle: what the satellite calls water and the terrain calls flat
    if cover is not None:
        near = surface.rasterize([(q["poly"].buffer(60), 1) for q in out], g2) > 0
        inner = np.hypot(*g2.centres()) < 3800
        sea2 = np.abs(abs2) < 9 if ocean is not None else np.zeros_like(near)
        lab, k = ndimage.label(closed((cover == 80) & ~near & ~sea2, 1) & ~inner)
        size = ndimage.sum_labels(np.ones_like(lab), lab, np.arange(1, k + 1))
        from rasterio import features
        from rasterio.transform import Affine
        big = [i + 1 for i in np.argsort(-size)[:60] if size[i] > 24]
        for i in big:
            h = abs2[lab == i]
            if np.ptp(np.percentile(h, [15, 85])) > 6:
                continue  # a river too far off to matter, or a mistake
            t = Affine(g2.cell, 0, -g2.half, 0, g2.cell, -g2.half)
            for s, v in features.shapes((lab == i).astype(np.uint8), mask=lab == i, transform=t):
                p = shapely.geometry.shape(s).buffer(g2.cell).buffer(-g2.cell).simplify(g2.cell * .6)
                if p.geom_type == "Polygon" and p.area > 2e4:
                    out.append(dict(poly=p, kind="lake", cls="lake", name=None, id=f"far{i}", runs=False, far=float(np.percentile(h, 20)) - w.origin_elevation))

    if ocean is not None:  # a harbour the map calls a lake
        for q in list(out):
            if q["poly"].area > 4e5 and "far" not in q and q["kind"] not in (*RUNS, "reservoir"):  # (a reservoir lies behind a dam: Singapore's Marina Bay)
                m = surface.rasterize([(q["poly"], 1)], g2) > 0
                if m.sum() > 20 and abs(np.median(abs2[m])) < 1.6:
                    out.remove(q)
                    ocean = q["poly"] if ocean == "far" else ocean.union(q["poly"])

        if ocean != "far":
            ocean = _tidal(w, out, ocean)

    lined = brooks.bodies(w, out, ocean, seen, folk.where(w).town)
    for q in lined:
        q["runs"] = False
    out += lined
    # a river that falls ends at the brink and begins again at the foot
    w.data["falls"] = over = falls.find(w, out)
    # from the middle ring in, so a river's near reach meets its far one
    bared, held, town = 0.0, None, folk.where(w).town > .55
    for r in (2, 1, 0):
        still = np.zeros((1, 1), bool)
        g = w.grids[r]
        lev, wet = np.zeros((g.n, g.n), np.float32), np.zeros((g.n, g.n), bool)
        fx, fz = np.zeros_like(lev), np.zeros_like(lev)
        curve = _curve(g)
        scan = w.data["scans"][r] if r < 2 and not w.data.get("thin") else None  # (a survey with a point every other metre wavers over running water, and most of the Vltava stood above itself: there the map has the edge)
        G = before[r]
        lab = surface.rasterize([(q["poly"], i + 1) for i, q in enumerate(out)], g, np.int32)
        if r and r < 2:  # what is narrower than a cell still has to be somewhere
            lab = np.where(lab == 0, surface.rasterize([(q["poly"], i + 1) for i, q in enumerate(out) if q["kind"] in RUNS], g, np.int32, all_touched=True), lab)
        if scan is not None and lab.any():
            mapped, open_ = lab, G
            lab, G = _dark(scan, lab, G, g.cell, _under(w, g), [i + 1 for i, q in enumerate(out) if _keeps(q, town) and not q.get("hot")])
            river = [i + 1 for i, q in enumerate(out) if q["kind"] in RUNS]
            still, stands = _held(w, r, np.isin(mapped, river))
            if town and held is None and not still.any():
                still, stands = _held_unseen(w, r, np.isin(mapped, river))
            if held is not None:  # the middle ring sees far more of it
                still, stands = np.isin(mapped, river) & (held[0].sample(held[1].astype(np.float32), *g.centres()) > 0) | still, held[2]
            elif still.any():
                held = g, ndimage.binary_dilation(still, iterations=3), stands
            if still.any() and town:  # between walls the map drew its edge, and the holes in the scan run on under the houses
                lab = np.where(still, mapped, np.where(np.isin(lab, river) & (mapped == 0), 0, lab))
            if town and (dug := [i + 1 for i, q in enumerate(out) if q["kind"] == "canal" and q["poly"].area > 1000]):
                # a canal's edge is a wall, and the map has it to the foot; houseboats and their moorings gave the laser back, and half of the Prinsengracht was a paved slope
                lab = np.where(np.isin(mapped, dug), mapped, np.where(np.isin(lab, dug) & (mapped == 0), 0, lab))
            # a great lake gives the laser back in some strips and swallows it in others
            stand = np.array([-np.inf] + [q["level"] if q.get("level") is not None and "far" not in q else -np.inf for q in out])
            lab = np.where(open_ + curve < stand[mapped] + .6, mapped, lab)
        air, clear = np.zeros_like(wet), G
        if r < 2 and over:
            air = surface.rasterize([(falls.gap(f), 1) for f in over if f["ring"] <= r] or [(shapely.box(9e6, 9e6, 9.1e6, 9.1e6), 1)], g) > 0
            lab[air] = 0
            x, z = g.centres()
            for f in over:  # nor does the river above a fall run into the one below it past its side
                y = G + curve - f["foot"][1] - geo.drop(f["foot"][0] ** 2 + f["foot"][2] ** 2)
                lab[(np.hypot(x - f["foot"][0], z - f["foot"][2]) < f["wide"] + .6 * f["high"] + 10) & (y > .12 * f["high"] + 1) & (y < .8 * f["high"])] = 0
            off = ndimage.binary_dilation(air, iterations=3)
            clear = np.where(ndimage.binary_dilation(air, iterations=2), _spread(G, ~off), G)  # neither piece is to look over the edge
        bars = _bars(w, r, np.isin(lab, [i + 1 for i, q in enumerate(out) if q["kind"] in RUNS]), over) if scan is None else None
        if bars is not None:
            lab[bars] = 0
            bared += float(bars.sum()) * g.cell**2 * (r == 0)
        runs = np.zeros_like(wet)
        for i, (q, box) in enumerate(zip(out, ndimage.find_objects(lab, max_label=len(out)))):
            if box is None:
                continue
            m = lab[box] == i + 1  # (only where it lies: Amsterdam has thousands of ponds and ditches, and took five minutes)
            if r == 2 and q["kind"] in RUNS and m.sum() < 12:
                continue  # one cell of the far land says neither how high a brook lies nor that it falls: in Zion one hung level in the air, a hundred metres over its bed
            core = ndimage.binary_erosion(m, iterations=2)
            h = (G[box] + curve[box])[core if core.sum() > 12 else m] - (.22 if q["id"].startswith("told/") else 0)  # no survey knows of a pool that somebody told: it stands a step under the ground round it
            if "level" not in q:
                fall = np.ptp(np.percentile(h, [8, 92]))
                q["runs"] = q["kind"] in RUNS and (fall > .25 or q["kind"] == "river")
                if q["runs"]:
                    q["level"] = None
                elif "far" in q:
                    q["level"] = q["far"]
                elif fall < 1.5 or r == 0 and scan is not None and q["poly"].area < 3000 and _flat(h):
                    q["level"] = float(np.median(h))
                else:
                    e = q["poly"].boundary.segmentize(25)
                    xy = np.vstack([np.asarray(l.coords)[:, :2] for l in getattr(e, "geoms", [e])])
                    q["level"] = float(np.percentile(w.height(xy[:, 0], xy[:, 1]) + geo.drop((xy**2).sum(1)), 12))
            elif q.get("one"):
                pass
            elif q["level"] is not None and r < 2 and _basin(q):  # it was laid level, and on a slope the coarse survey knows nothing of it
                q["level"] = float(np.median(h))
            elif q["level"] is not None and r < 2 and (fall_ok(h, m.sum() * g.cell**2 > .7 * q["poly"].area) or r == 0 and scan is not None and q["poly"].area < 3000 and _flat(h)):
                q["level"] = float(np.median(h))  # the finer survey knows better
            if q["runs"]:
                runs[box] |= m
            else:
                wet[box] |= m
                lev[box][m] = q["level"] - curve[box][m]
        if town and r < 2:
            up = {id(q) for q in _no_sump(out)}
            for i, (q, box) in enumerate(zip(out, ndimage.find_objects(lab, max_label=len(out)))):
                if id(q) in up and box is not None:
                    m = lab[box] == i + 1
                    lev[box][m] = q["level"] - curve[box][m]
        if r == 2:
            runs[:] = False  # a river four kilometres off is a thread; the ground's own colour carries it
        lr, k = ndimage.label(runs, np.ones((3, 3)))
        above = None
        if k and r == 0 and levels[1] is not None and wets[1].any():  # (only what lies there: the nearest water on the middle ring may be another brook, half a mile off and five hundred metres higher)
            outer = w.grids[1].sample((ndimage.distance_transform_edt(~wets[1]) * w.grids[1].cell).astype(np.float32), *g.centres()) < 32
            above = np.where(outer, w.grids[1].sample(_spread(levels[1], wets[1]), *g.centres()), np.nan)
        for sl, c, L, u, v in _pieces(lr, clear + curve, above if above is None else above + curve, g):  # a scrap of river with no fall to follow is left as ground
            lev[sl][c], fx[sl][c], fz[sl][c] = (L - curve[sl])[c], u[c], v[c]
            wet[sl] |= c
        if still.shape != wet.shape:
            still = np.zeros_like(wet)
        if (still := still & runs).any():
            rest, k = ndimage.label(runs & ~still)  # a corner of it that the middle ring's cells passed over is the same water, not a brook of its own
            beside = np.unique(rest[ndimage.binary_dilation(still, iterations=2)])
            still |= np.isin(rest, [i for i in beside if i and (rest == i).sum() < .02 * still.sum()])
            wet |= still
            lev[still] = (stands - curve)[still]
            fx[still] = fz[still] = 0
            runs &= ~still  # from here on it is still water: deep to its walls, with mud on its floor
            w.data["held"] = True
        if r == 0 and levels[1] is not None and wets[1].any() and (runs & wet).any():
            # settle onto the middle ring's level toward the rim, so the two meshes meet
            x, z = g.centres()
            e = np.maximum(np.abs(x - g.cx), np.abs(z - g.cz)) / g.half
            t = np.clip((e - .8) / .18, 0, 1) ** 2
            m = runs & wet & outer
            lev[m] = (lev * (1 - t) + above * t)[m]
        if scan is not None and wet.any():
            # the scan drew the true edge: bars stand out of the mapped river, and low ground beside it is under water
            L = _spread(lev, wet)
            dry = G > L + (.30 if r == 0 else .9)
            dry = ndimage.binary_opening(dry & scan.measured, iterations=2 if r == 0 else 1)
            if any(q["poly"].area > 1e5 and not q["runs"] for q in out):  # a great lake has waves on the day it is flown over: what stands out of it low and small is one of them
                piece, many = ndimage.label(dry & wet)
                if many:
                    n_, top = np.arange(1, many + 1), G - L
                    wave = (ndimage.sum_labels(np.ones_like(piece), piece, n_) * g.cell**2 < 600) & (ndimage.maximum(top, piece, n_) < 1.6) & (ndimage.minimum(ndimage.distance_transform_edt(wet) * g.cell, piece, n_) > 6)
                    dry &= ~np.isin(piece, n_[wave])
            if still.any():  # what stands in the middle of it is a barge, or a guess
                piece, many = ndimage.label(dry & ndimage.binary_dilation(still, iterations=2))
                ashore = np.unique(piece[ndimage.binary_dilation(~still, iterations=1) & (piece > 0) & (G > L + .6)])
                dry &= ~still | np.isin(piece, ashore) & (not town)
            if small := [i + 1 for i, q in enumerate(out) if q.get("stone") and q["poly"].area < 1500]:  # nor is there an island in a pool that masons laid: its walls blurred the survey
                dry &= ~np.isin(lab, small)
            if dug := [i + 1 for i, q in enumerate(out) if q.get("dug")]:  # nor in a canal, where the survey had only a guess from its banks
                dry &= ~np.isin(lab, dug)
            if town and not w.data.get("tidal"):
                dry &= ~_boats(lab > 0, (w.data.get("covers") or [None] * 3)[r], g.cell)
            # (what lies a man's height below it is dry: a pond on a hill does not run down into the street)
            low = (G < L + .06) & (G > L - 1.5) & scan.measured & ~air & ~_streets(w, g)
            if ocean is not None and ocean != "far":  # what lies lower on that side is the sea
                low &= surface.rasterize([(ocean, 1)], g) == 0
            basin = np.isin(lab, [i + 1 for i, q in enumerate(out) if _keeps(q, town)])  # a pool has a rim, and what lies lower round it is dry; so does a hot spring, whose water lays down its own
            reach = ndimage.binary_dilation(wet & ~basin, iterations=max(1, int(28 / g.cell))) | wet
            free = wet & ~basin
            if (wet & basin).any() and free.any():  # (nor does it run over into the hollow that a pond beside it may fill: the great basin of the Trocadero, a tank, stood round itself in two wings)
                low &= ~basin & (G < _spread(lev, free) + .06)
                more = ndimage.binary_propagation(free & ~dry, mask=(free & ~dry) | (low & reach)) | wet & basin & ~dry
                L = np.where(more & ~wet, _spread(lev, free), L)
            else:
                more = ndimage.binary_propagation(wet & ~dry, mask=(wet & ~dry) | (low & reach))
            lev, fx, fz = np.where(more, L, lev), np.where(more, _spread(fx, wet), fx), np.where(more, _spread(fz, wet), fz)
            wet = more
        elif r < 2 and wet.any():
            # a coarse survey makes hollows beside a river that lie lower than its water, which would run into them: its banks hold
            off = ndimage.distance_transform_edt(~wet) * g.cell
            low = _spread(lev, wet) - G
            hold = low + .05 - .02 * np.maximum(off - 12, 0)
            G = np.where(~wet & (off < 60) & (low < 1.5) & (hold > 0) & ~air, G + hold, G).astype(np.float32)
            G = _dammed(g, G, wet, runs, lev, air)
        if r < 2 and scan is None and not town and (wet & ~runs).any():
            G = _eased(g, G, wet, runs, lev)
        if r < 2 and scan is None and wet.any() and w.data.get("native") is not None and float(np.median(w.data["native"][r])) > 8:
            G = _banked(w, g, G, wet, lev, r)
        if r < 2 and (was := channel.then(w, g, wet, lev, G)) is not None:  # an old photo has it in another bed
            now, more, G = was
            lev, fx, fz = (np.where(more, _spread(q, wet), q) for q in (lev, fx, fz))
            runs, wet = np.where(more, _spread(runs.astype(np.uint8), wet) > 0, runs) & now, now
            for sl, c, _, u, v in _pieces(ndimage.label(runs, np.ones((3, 3)))[0], _spread(lev, wet) + curve, above if above is None else above + curve, g):  # and runs along that one
                fx[sl][c], fz[sl][c] = u[c], v[c]
        for f in over if r < 2 else []:  # a river draws down to the brink it falls over, and never stands above it
            lip = _lip(g, f, wet)
            if lip:
                sl, near, high = lip
                lev[sl] = np.where(wet[sl] & (lev[sl] > high - .5 * f["high"]) & (near < 45), np.minimum(lev[sl], high + .06 + .035 * near), lev[sl])
        for _, lies in falls.brinks(w) if r == 0 else []:
            wet, lev, runs, fx, fz, G = _to_brink(g, lies, wet, lev, runs, fx, fz, G, air)
        if r == 0 and scan is None:
            for f in over:
                wet, lev, runs, fx, fz, G = _plunge(g, f, wet, lev, runs, fx, fz, G, air, curve)
        for f in over if r == 0 else []:
            wet, runs, G = _shoulders(g, f, wet, lev, runs, G)
        sea = np.zeros_like(wet)
        if ocean is not None:
            if ocean != "far":
                sea = surface.rasterize([(ocean, 1)], g) > 0
                if r == 2 and covers[r] is not None:
                    sea |= (covers[r] == 80) & (G + curve + w.origin_elevation < 4)
            elif covers[r] is not None:
                sea = (covers[r] == 80) & (G + curve + w.origin_elevation < 2.5)
            sea &= ~wet
            if r in w.data.get("dry", {}):
                sea &= ~w.data["dry"][r]  # beaches and stacks (coast.py)
        lev[sea] = sea_y - curve[sea]
        if not (wet | sea).any():
            levels[r], wets[r], flows[r], seas[r] = lev, wet, (fx, fz), sea
            continue
        if r == 0:  # no puddle of a river stays behind among the rocks, cut off from it and metres higher
            few = _puddles(wet | sea, g.cell) & runs
            wet, runs = wet & ~few, runs & ~few
        both = wet | sea
        # cells are square and shores are not: a line drawn evenly through them, and what lies on the wrong side of it changes sides
        out_, line = _line(both, 2 if g.cell < 1 else 1.2) if not (r == 0 and sea.any()) else (None, None)
        if line is not None:
            more, less = line & ~both & (out_ > 0) & ~air, line & both & (out_ <= 0)
            lev, fx, fz = (np.where(more, _spread(q, both), q) for q in (lev, fx, fz))
            whose, was = _spread(sea.astype(np.uint8), both) > 0, _spread(runs.astype(np.uint8), both) > 0
            sea, runs = (sea | (more & whose)) & ~less, np.where(more, was & ~whose, runs)
            wet = (wet | (more & ~whose)) & ~less
            both = wet | sea
            line &= both == (out_ > 0)
        if scan is not None and r < 2:
            # At the edge of what the laser saw the ground is a guess, and often one that lies under the water beside it: a bank holds. (What it did see lying lower has a dam or a wall before it.)
            off = ndimage.distance_transform_edt(~both) * g.cell
            low = _spread(lev, both) - G
            G = np.where(~both & (off < max(4.5, 1.5 * g.cell)) & (low > -.05) & ((low < 1.5) | ~closed(scan.measured, 1)) & ~air, G + low + .05 + .03 * off, G).astype(np.float32)
        d = np.where(both, ndimage.distance_transform_edt(both | _piers(w, g, both)) * g.cell - g.cell * .5, 0)
        if line is not None:
            d = np.where(line & both, np.minimum(np.maximum(out_ * g.cell, .02), d + g.cell), d)
        # the bank's slope a few metres back from the edge, smoothed along the shore
        L = _spread(lev, both)
        back = max(1, int(5 / g.cell))
        rise = np.clip(G - L, 0, 30)
        dl = ndimage.distance_transform_edt(~both) * g.cell
        s = np.where((dl > 0) & (dl < 3 * back * g.cell), rise / np.maximum(dl, g.cell), np.nan)
        ok = np.isfinite(s)
        sig = 6 / g.cell if g.cell < 6 else 1
        num, den = ndimage.gaussian_filter(np.where(ok, s, 0), sig * 2), ndimage.gaussian_filter(ok.astype(float), sig * 2)
        s = _spread(np.where(den > .02, num / np.maximum(den, .02), 0), den > .02)
        s = ndimage.gaussian_filter(s, 22 / g.cell)
        x, z = g.centres()
        if r < 2 and levels[r + 1] is not None and w.data["wet_far"].get(r + 1) is not None:
            # this ring cannot see shores beyond its rim; the next one out can
            o = w.grids[r + 1]
            wide = o.sample(w.data["wet_far"][r + 1][0], x, z)  # nought where that ring has no water, such as a river four kilometres long
            d = np.where(both & (wide > 0), np.minimum(d, wide + o.cell), d)
        width = 2 * ndimage.maximum_filter(d, max(3, int(60 / g.cell)) | 1)
        most = np.where(runs, np.clip(.25 * np.maximum(width, 2) ** .45, .25, 5), np.clip(.09 * np.maximum(width, 2) ** .8, .5, 90))
        if r < 2 and (runs & wet).any():
            # A river rolls its stones until it is just too shallow to, so a steep one is shallow: hand-sized stones let it stand about
            # half a metre at ten metres' fall in a kilometre. Only what lands from a height digs a pool.
            fall = np.hypot(fx, fz)
            m = (runs & wet).astype(float)
            grade = ndimage.gaussian_filter(np.where(m > 0, fall, 0), 12 / g.cell) / np.maximum(ndimage.gaussian_filter(m, 12 / g.cell), .02)
            least = np.maximum(.0022 / np.maximum(grade, 3e-4), .25)
            for f in over:
                least = np.maximum(least, .06 * f["high"] * np.exp(-((np.hypot(x - f["foot"][0], z - f["foot"][2]) / (4 + f["wide"] * .5 + .15 * f["high"])) ** 2)))
            most = np.where(runs, np.minimum(most, least), most)
            most = most * _bends(runs & wet & ~sea, d, width, fx, fz, g.cell)
        bank = np.where(runs, np.clip(s * .7, .035, .8), np.clip(s * .7, .05, 1.2))
        deep = _depth(d, bank, most)
        if sea.any():
            real = sea_y - curve - G  # some surveys carry the seabed
            hill = np.clip(s, 0, 1)  # a cliff goes on down under the water, and a flat shore on out
            deep = np.where(sea, np.maximum(_depth(d, np.clip(s * .7, .025, .7), np.clip(.35 * np.maximum(d, 1) ** .72 * (1 + 2 * hill), 1, 90)), np.where(real > 2, np.minimum(real, d * .5), 0)), deep)
            sand = _strand(w, g) & ~both
            if sand.any():
                # off a beach the bed shelves as waves lay it (Dean: depth goes with the two-thirds power of the way out), with
                # a bar where they break first, and both uneven along the shore
                off, k = np.maximum(ndimage.distance_transform_edt(~sand) * g.cell - g.cell * .5, 0), np.random.default_rng(3)
                x, z = np.broadcast_arrays(x, z)
                uneven = sum(np.sin((x * math.cos(a) + z * math.sin(a)) / q + p) for a, q, p in zip(k.uniform(0, 6.3, 5), (23, 31, 47, 71, 110), k.uniform(0, 6.3, 5))) / 5
                shelf = (.115 + .035 * uneven) * off ** (2 / 3) - (.55 + .5 * uneven) * np.exp(-((off - 95 - 30 * uneven) / 28) ** 2)
                t = np.clip((520 - off) / 300, 0, 1)
                deep = np.where(sea & (off < 520), np.minimum(deep, shelf * t + deep * (1 - t)), deep)
        if r < 2 and w.data["wet_far"].get(r + 1) is not None:
            e = np.maximum(np.abs(x - g.cx), np.abs(z - g.cz)) / g.half
            t = np.clip((e - .7) / .28, 0, 1)
            t = t * t * (3 - 2 * t)
            deep = np.where(both, deep * (1 - t) + w.grids[r + 1].sample(w.data["wet_far"][r + 1][1], x, z) * t, deep)
        for f in over if r < 2 else []:  # water runs thin over a brink, or its whole depth would stand up there above the rock
            lip = _lip(g, f, both)
            if lip:
                sl, near, _ = lip
                deep[sl] = np.minimum(deep[sl], .25 + .07 * near)
        if still.any() and town:  # a wall goes straight down into it: no shingle at its foot
            deep = np.where(both & _spread(still.astype(np.uint8), wet).astype(bool), np.maximum(deep, 1.6), deep)
        if r == 0 and (laid := [*(w.data.get("pools") or []), *w.data["masoned"]]):  # a pool that somebody told, or masons laid, has walls, not a shore: its floor lies as deep right by them
            deep = np.where(both & (surface.rasterize([(q, 1) for q in laid], g, all_touched=True) > 0), np.maximum(deep, .45), deep)
        if r < 2:
            deep = geysers.funnel(w, g, both, deep)
        w.data["wet_far"][r] = (np.where(both, d, 0).astype(np.float32), np.where(both, deep, 0).astype(np.float32))
        if bars is not None:  # a flat of stones lies hardly above the water, and rises from it unevenly
            low = _spread(lev, both) + .03 + np.minimum(dl, 14) * .03 + .05 * _rough(g, bars.shape).clip(-1, 2)
            G = np.where(bars & ~both & (G < low + 1.2), np.clip(G, low, low + .05 * np.minimum(dl, 12)), G)
        if line is not None:  # and the ground crosses the water where the line does; a quay near by stays sheer
            low = L + np.maximum(-out_ * g.cell, .02) * np.clip(s, .06, 1.5) * (1 if r else 1.6)
            G = np.where(line & ~both & ~air, np.where(G < L + .02, low, np.where((s < .8) | (r > 0), np.minimum(G, low), G)), G)
        for f in over if r == 0 else []:  # and whatever else has moved the shore since, the pool under a fall lies level and climbs no rock at its rim
            if f["ring"] == 0 and f["high"] > 5:
                flat = both & (np.hypot(x - f["foot"][0], z - f["foot"][2]) < .5 * f["wide"] + .25 * f["high"]) & (lev + curve - geo.drop(f["foot"][0] ** 2 + f["foot"][2] ** 2) < f["foot"][1] + 3)
                lev = np.where(flat, np.minimum(lev, f["foot"][1] + .08 - curve + geo.drop(f["foot"][0] ** 2 + f["foot"][2] ** 2)), lev)
        if r == 0 and w.data["masoned"]:  # and its edge stands a hand over the water, as high all round (by the Eiffel Tower the lawn came up through a long basin in a strip)
            G = _edged(w, g, G, L, both)
        bed = lev - np.maximum(deep, .03)
        w.ground[r] = np.where(both, np.where(sea, np.minimum(bed, np.where(d < 60, G, bed)), np.minimum(bed, G)), G).astype(np.float32)
        levels[r], wets[r], flows[r], seas[r] = np.where(both, lev, 0), wet, (fx, fz), sea
    w.data["wet"] = {r: wets[r] | seas[r] for r in range(3) if wets[r] is not None and (wets[r] | seas[r]).any()}
    if ocean is not None and covers[3] is not None:
        g = w.grids[3]
        seas[3] = (covers[3] == 80) & (w.ground[3] + _curve(g) + w.origin_elevation < 4)
        w.ground[3] = np.where(seas[3], np.minimum(w.ground[3], sea_y - _curve(g) - 25), w.ground[3]).astype(np.float32)
        w.data["wet"][3] = seas[3]
    w.data.update(water=out, ocean=ocean is not None, shore=None if ocean == "far" else ocean, water_level=levels, water_flow=flows, water_sea=seas, water_wet=wets)
    geysers.level(w)
    falls.sill(w)
    if out or ocean is not None:
        w.note("water", "mapped", "Overture Maps", "outlines; levels follow the terrain")
        if any(f["ring"] == 0 for f in over):
            w.note("pools under falls", "invented", "", "the pool lies level and reaches in under the fall; the boulders round it and the unevenness of its shore are made up")
        w.note("water depth and flow", "inferred", "", "beds carry on the slope of the banks; rivers run downhill between them")
        if bared:
            w.note("river bars", "surveyed", "Sentinel-2", f"{bared:,.0f} square metres of stones stand dry between the mapped banks, by their infrared")
    _frozen(w)


def _open_water(w, r: int):
    """The ring's water that is not ice."""
    both, ice = w.data["wet"].get(r), w.data["ice"][r]
    if both is None or ice is None:
        return both
    both = both & ~ice
    return both if both.any() else None


def _frozen(w) -> None:
    """Which water is ice: what the satellite saw white in a month that can freeze, or, where it saw nothing, what a hard winter
    would close. Sets each body's `ice`, the share of it under snow, and a mask for each ring."""
    n, wet = len(w.grids), w.data["wet"]
    w.data["ice"], w.data["sea_ice"] = [None] * n, None
    cold = float(surface.warmth(w.frame.lat, w.when.month, w.origin_elevation))
    if cold >= 7 or not wet:
        return
    hard = max(cold, float(surface.warmth(w.frame.lat, w.when.month - 1, w.origin_elevation)))

    def share(r, m):
        s = w.data["sats"][r]
        core = ndimage.binary_erosion(m, iterations=2)
        m = core if core.sum() > 30 else m
        if s is None or s.shape[0] != m.shape[0]:
            return .8 if hard < -14 else None
        v = np.median(s[m], 0)
        return float(np.clip((v.min() - .042) / .17, .25, .97)) if v.min() > .105 and np.ptp(v) < .085 else None

    names = []
    for r in (0, 1, 2):
        if wet.get(r) is None:
            continue
        g, out = w.grids[r], np.zeros((w.grids[r].n,) * 2, bool)
        lab = surface.rasterize([(q["poly"], i + 1) for i, q in enumerate(w.data["water"])], g, np.int32)
        lab = np.where(w.data["water_wet"][r], lab, 0)
        lab = np.where(w.data["water_wet"][r] & (lab == 0), _spread(lab, lab > 0), lab)
        for i, box in enumerate(ndimage.find_objects(lab)):
            q = w.data["water"][i] if box else None
            if q is None:
                continue
            m = np.zeros_like(out)
            m[box] = lab[box] == i + 1
            if "ice" not in q:
                q["ice"] = share(r, m) if m.sum() >= 12 else None
                if q["ice"] is not None and q["name"]:
                    names.append(q["name"])
            if q["ice"] is not None:
                out |= m
        sea = w.data["water_sea"][r]
        if sea is not None and sea.sum() > 100:
            s = share(r, sea)
            if s is not None:
                out |= sea
                w.data["sea_ice"] = s
        w.data["ice"][r] = out if out.any() else None
    if any(q.get("ice") is not None for q in w.data["water"]) or w.data["sea_ice"] is not None:
        w.note("ice", "surveyed", "Sentinel-2", ("frozen in this month's pictures: " + ", ".join(dict.fromkeys(names[:4]))) if names else "water that is white in this month's pictures")


def fall_ok(h: np.ndarray, whole: bool = False) -> bool:
    """Whether these heights are one level surface, and enough of it: many cells, or the whole of a small pond."""
    return len(h) > (12 if whole else 200) and np.ptp(np.percentile(h, [10, 90])) < .6


def _pieces(lr: np.ndarray, G: np.ndarray, above: np.ndarray | None, g: Grid):
    """Each labelled piece of running water over the ground G: its box, its cells there, their level and which way they run. `above` is the
    level the next ring out has."""
    for i, box in enumerate(ndimage.find_objects(lr)):
        if box is None or (m := lr[box] == i + 1).sum() < 12:
            continue
        n = 16  # a long river is worked out at half its size, or a quarter (_run): a thin margin would melt into the water, and its bank become a mouth
        pad = lambda a: np.pad(a[box], n, mode="edge")
        # the piece's box is only an end where the ring itself ends
        keep = [box[0].start == 0, box[0].stop == g.n, box[1].start == 0, box[1].stop == g.n]
        L, u, v = (a[n:-n, n:-n] for a in _run_open(np.pad(m, n), pad(G), g.cell, None if above is None else pad(above), keep, n))
        yield box, m & np.isfinite(L + u + v), L, u, v


def _run_open(m, G, cell, head, keep, n=1):
    """_run, told which sides of the piece's box are the world's own edge (only there does the water go on)."""
    q = [slice(None), slice(None)]
    # drop the padding on sides where the water really ends at the box, so that _run sees an open end there and nowhere else
    a = [n if keep[0] else 0, m.shape[0] - (n if keep[1] else 0), n if keep[2] else 0, m.shape[1] - (n if keep[3] else 0)]
    q = (slice(a[0], a[1]), slice(a[2], a[3]))
    L, u, v = _run(m[q], G[q], cell, None if head is None else head[q])
    out = []
    for f in (L, u, v):
        z = np.zeros(m.shape)
        z[q] = f
        out.append(z)
    return out


def stumps(w) -> None:
    """At the walls of a river held level through a town, what the laser's metre grid has between the street and the bed is neither: a cell
    half on the wall, or a fender or a sheet of piles seen in snatches. Drawn it is a lump of ground standing in the water before the wall. Those go down to the bed; a quay is broad and level, and stays."""
    from . import folk
    if not w.data.get("held") or folk.where(w).town <= .55:
        return
    wet, level = w.data["wet"].get(0), w.data["water_level"][0]
    if wet is None or level is None:
        return
    h = w.ground[0]
    far, (i, j) = ndimage.distance_transform_edt(~wet, return_indices=True)
    lev = np.asarray(level)[i, j]
    quay = ndimage.maximum_filter(h, 3) - ndimage.minimum_filter(h, 3) < .5
    lump = ~wet & (far * w.grids[0].cell < 5) & (h > lev - 1) & (h < ndimage.maximum_filter(h, 9) - 1.5) & ~ndimage.binary_dilation(quay, np.ones((3, 3)))
    lump = ndimage.binary_propagation(ndimage.binary_dilation(wet) & lump, mask=lump)  # joined to the water
    dry = ~wet & (h > lev - 1)
    lump |= dry & (far * w.grids[0].cell < 5) & ~ndimage.binary_opening(np.pad(dry, 2, mode="edge"), np.ones((3, 3)))[2:-2, 2:-2]  # nor is a ridge a cell or two wide with water on both sides
    if lump.any():
        h[lump] = np.minimum(h[lump], lev[lump] - 1.6)
        wet[lump] = True
        level[lump] = lev[lump]
        flooded(w, lump)


def lapped(w) -> None:
    """A step of the shore that lies lower than the sea beside it is the sea's: a notch a stride wide between two rocks or under a house on stilts, dry by the map and up to a metre and a half
    under the water (Reine). The same along a river that is held level through a town. Not behind a wall, where the ground was dug away for it,
    nor a polder."""
    wet, level, sea = (w.data.get("wet") or {}).get(0), (w.data.get("water_level") or [None])[0], (w.data.get("water_sea") or [None])[0]
    by = wet if w.data.get("held") else sea
    if wet is None or level is None or by is None or not by.any():
        return
    h, g = w.ground[0], w.grids[0]
    far, (i, j) = ndimage.distance_transform_edt(~by, return_indices=True)
    lev = np.asarray(level)[i, j]
    line, low = False, ~wet & (far * g.cell < 6) & (h < lev - .15)
    if (walls := [shapely.LineString(np.asarray(q[0], float)[:, :2]).buffer(.75 * g.cell) for q in w.data.get("embanked") or [] if len(q[0]) > 1]):
        line = low & (surface.rasterize([(q, 1) for q in walls], g) > 0)  # (what lies before its face is water, and what lies behind is not joined to it)
        low &= ~line
    lab, n = ndimage.label(low)
    ok = np.bincount(lab.ravel(), minlength=n + 1) * g.cell ** 2 < 60
    joined = np.zeros(n + 1, bool)
    joined[np.unique(lab[ndimage.binary_dilation(by)])] = True
    ok &= joined
    ok[0] = False
    low = ok[lab]
    low |= line & ndimage.binary_dilation(by | low)  # the wall itself stands in it: left dry, its cells were a row of holes in the sea along the foot of it (Dumbo)
    if low.any():
        wet[low], level[low] = True, lev[low]
        flooded(w, low)


def _dammed(g, G: np.ndarray, wet: np.ndarray, runs: np.ndarray, lev: np.ndarray, air: np.ndarray | bool) -> np.ndarray:
    """A pond on a slope has a dam, though a coarse survey may not know of it. Without one its water stood metres over the wood below it, whose crowns came up out of it."""
    pond = wet & ~runs
    if not pond.any():
        return G
    off = ndimage.distance_transform_edt(~pond) * g.cell
    under = _spread(lev, pond) - G
    dam = under + .05 + .3 * np.clip(under, 0, 1) - .3 * np.maximum(off - 3, 0)
    return np.where(~wet & (off < 40) & (under > 0) & (under < 9) & (dam > 0) & ~np.asarray(air), G + dam, G).astype(np.float32)


def _eased(g, G: np.ndarray, wet: np.ndarray, runs: np.ndarray, lev: np.ndarray) -> np.ndarray:
    """A coarse survey and the map seldom agree by a few metres where a lake ends, and on a hillside the ground then stands up from the water's edge as a wall,
    all the way round. Waves, ice and what slides down leave a shore there: the ground comes down to the water over its last few metres. Real rock,
    as steep farther back as at the edge, goes straight in."""
    off, (i, j) = ndimage.distance_transform_edt(~wet, return_indices=True)
    off, over = off * g.cell, G - lev[i, j]
    ring = (off > max(9, g.cell)) & (off < max(18, 3 * g.cell))
    s = 9 / g.cell
    back = ndimage.gaussian_filter(np.where(ring, over / np.maximum(off, 1), 0), s) / (ndimage.gaussian_filter(ring.astype(float), s) + 1e-6)
    keep = np.clip((_spread(back, ring) - .85) / .3, 0, 1) if ring.any() else 0
    edge = (off > 0) & (off < max(4, 1.5 * g.cell))
    step = ndimage.gaussian_filter(np.where(edge, over, 0), s) / (ndimage.gaussian_filter(edge.astype(float), s) + 1e-6)
    t = 1 - np.exp(-off / np.clip(3 * _spread(step, edge), 7, 20)) * np.clip(1 - off / 60, 0, 1)  # (the higher it stood the longer the slope, or a path along it would need a wall)
    return np.where(~wet & ~runs[i, j] & (off < 60) & (over > 0), lev[i, j] + over * (t + (1 - t) * keep), G).astype(G.dtype)


def _banked(w, g, G: np.ndarray, wet: np.ndarray, lev: np.ndarray, r: int) -> np.ndarray:
    """Where a broad river passes a small town whose houses stand back from it, the bank is a slope of earth with gardens on it: down to the water over its last
    fifteen metres or so, and not the sheer step that a coarse survey and the map leave between them (Luang Prabang)."""
    from . import embank
    roofs = surface.rasterize([(f.geom, 1) for f in (w.data.get("near" if r == 0 else "mid") or {}).get("building", []) if f.geom.geom_type in ("Polygon", "MultiPolygon")], g) > 0
    if not roofs.any():
        return G
    shore = ~wet & ndimage.binary_dilation(wet)
    soft = shore & ~embank._fronted(w, g, roofs, r, wet) & (embank.built(roofs, wet, g.cell) > .06)
    if not soft.any():
        return G
    here = ndimage.gaussian_filter(_spread(soft.astype(np.float32), shore), 8 / g.cell)
    return (G + (_eased(g, G, wet, np.zeros_like(wet), lev) - G) * here).astype(G.dtype)


def cut_banks(w) -> None:
    """The bank a river eats into, as it stands: a sheer step of bare earth under the turf, as high as roots can hold, a low bank from top to bottom,
    and under it what has come down, as steep as it will lie. A laser that saw it a metre at a time has rounded the step into a mound. Only the near
    ring, where one can walk up to it."""
    g, both, bank, lev = w.grids[0], _open_water(w, 0), w.data.get("bank", {}).get(0), w.data["water_level"][0]
    if both is None or bank is None or w.data["water_flow"][0] is None or g.cell > 2:
        return
    # (up a slope one stands in a wood, on a lawn or in a town: those are not eaten into)
    fx, fz = w.data["water_flow"][0]
    run = both & (np.hypot(fx, fz) > 0)
    if run.sum() < 40:
        return
    far = lambda m: max(3, int(m / g.cell) | 1)
    dist, (i, j) = ndimage.distance_transform_edt(~run, return_indices=True)
    dist *= g.cell
    h = w.ground[0]
    over = np.where(both, 0, h - lev[i, j])
    T = ndimage.gaussian_filter(ndimage.maximum_filter(np.where(dist < 40, over, 0), far(31)), 3 / g.cell)
    beyond = ndimage.maximum_filter(over, far(61))
    gy, gx = np.gradient(ndimage.gaussian_filter(over, .7 / g.cell), g.cell)
    lean = ndimage.gaussian_filter(ndimage.maximum_filter(np.where(both, 0, np.hypot(gx, gy)), far(9)), 2 / g.cell)
    ramp = lambda v, a, b: np.clip((v - a) / (b - a), 0, 1)
    k = ramp(T, 1.0, 1.6) * ramp(T, 17, 13) * ramp(lean, .42, .6) * ramp(beyond / np.maximum(T, .1), 2.0, 1.5) * ramp(dist, 2.6 * T + 7, 2 * T + 3)
    k *= ndimage.uniform_filter(bank.astype(np.float32), far(5)) * ~both * ramp(_outside(run, dist, (i, j), g.cell), .42, .47)
    made = np.isin(w.data["covers"][0], (40, 50)) if w.data["covers"][0] is not None else np.zeros_like(both)
    quay = np.zeros(made.shape, np.uint8)
    for line, *_ in w.data.get("embanked") or []:  # behind a quay wall (embank.py) the ground was laid by people
        q = shapely.LineString(line)
        r, c = (np.rint(v).astype(int) for v in g.rc(*np.array([q.interpolate(t).coords[0][:2] for t in np.arange(0, q.length, g.cell)]).T))
        on = (r >= 0) & (c >= 0) & (r < made.shape[0]) & (c < made.shape[1])
        quay[r[on], c[on]] = 1
    made |= cv2.dilate(quay, np.ones((far(24), far(24)), np.uint8)) > 0
    k *= 1 - np.clip(ndimage.uniform_filter(made.astype(np.float32), far(7)) * 3, 0, 1)
    if (k > .3).sum() * g.cell ** 2 < 25:
        return
    rng = np.random.default_rng(int(abs(w.place.get("lat", 0)) * 1e4) if hasattr(w, "place") else 5)
    # where it last came down, a few metres at a time, is not the same height all along
    rough = sum(a * (v := ndimage.gaussian_filter(rng.standard_normal(h.shape), m / g.cell)) / v.std() for a, m in ((.06, 1.3), (.07, 4)))
    T = np.maximum(T, .1)
    # (roots hold a metre or so; the gravel and loam under them lie as loose earth lies, not much steeper than one can walk up)
    step = np.minimum(.62 * T, 1.25) * np.clip(1 + 4 * rough, .5, 1.5)
    lip = 1 - .6 * np.minimum(.75 * T, 2.4) * np.clip(1 + 4 * rough, .5, 1.5) / T  # (where the turf ends goes by how the laser has rounded it, not by how deep the roots go)
    half = np.clip(.65 * np.maximum(g.cell, .8) * lean / T, .02, .2)  # a cell or two from its foot to its lip
    now = _stepped(over, T, step, lip, half)
    w.ground[0] = np.where(both, h, h + (now - over) * k).astype(h.dtype)
    w.data["bank_shape"] = {n: v.astype(np.float16) for n, v in dict(over=over, T=T, step=step, lip=lip, lean=lean, k=np.where(both, 0, k), now=over + (now - over) * np.where(both, 0, k)).items()}
    sharp_banks(w)


def _outside(run, dist, near, cell: float) -> np.ndarray:
    """How much of the ground about the nearest shore is land, on this side of the river: half where it runs straight, more on the outside of a
    bend, where it cuts, and less on the inside, where it lays down gravel that shelves into the water."""
    half = ndimage.distance_transform_edt(run) * cell
    ridge = half[(half > cell) & (half >= ndimage.maximum_filter(half, 5))]
    reach = float(np.clip(1.6 * np.median(ridge), 12, 60)) if len(ridge) else 12.0
    n = int(reach / cell)
    y, x = np.mgrid[-n:n + 1, -n:n + 1]
    disc = (np.hypot(x, y) <= n).astype(np.float32)
    land = cv2.filter2D((~run).astype(np.float32), -1, disc / disc.sum(), borderType=cv2.BORDER_REPLICATE)
    return ndimage.gaussian_filter(land[near], 4 / cell)  # (told where the shore is, for all the bank behind it)


def _stepped(over, T, step, lip, half):
    """How high a cut bank stands where the survey has it `over` the water: its fallen earth, the sheer, and the turf on top."""
    q = over / T
    face = np.clip((q - lip + half) / (2 * half), 0, 1)
    face = face * face * (3 - 2 * face)
    return T * (np.minimum(q / lip, 1) * (1 - step / T) * (1 - face) + face * np.maximum(q, .97))


def sharp_banks(w) -> None:
    """The same step in the quarter-metre ground round the photographer (close.py), where it can be sheer: its lip runs in and out as clods have
    come away, and the earth below is broken."""
    f, s = w.data.get("close"), w.data.get("bank_shape")
    if f is None or s is None:
        return
    f["bank"] = None
    g, c = w.grids[0], f["grid"]
    x, z = c.centres()
    at = {n: g.sample(v.astype(np.float32), x, z) for n, v in s.items()}
    if (at["k"] > .3).sum() * c.cell ** 2 < 4:
        return
    rng = np.random.default_rng(11)
    stray = lambda m: (v := ndimage.gaussian_filter(rng.standard_normal(x.shape), m / c.cell)) / v.std()
    each = np.maximum(at["lean"], .2) / at["T"]  # what a metre toward the water is worth of its height
    lip = at["lip"] + each * (.34 * stray(1.6) + .14 * stray(.45))
    now = _stepped(at["over"], at["T"], at["step"], np.clip(lip, .15, .97), .26 * each)
    sheer = (now < .9 * at["T"]) & (now > .9 * (at["T"] - at["step"]))
    now = now + sheer * (.09 * stray(.5) + .05 * stray(.25))
    edge = ndimage.uniform_filter(np.pad(np.ones(np.array(x.shape) - 34, np.float32), 17), 33)
    f["bank"] = ((at["over"] + (now - at["over"]) * at["k"] - at["now"]) * edge * (at["k"] > 0)).astype(np.float32)


def turfed(w, k: np.ndarray) -> np.ndarray:
    """The kinds of ground on a bank the river has cut: raw earth down the sheer and below it, and brush, whose roots hold the lip, along its top
    and here and there at its foot."""
    s, g = w.data.get("bank_shape"), w.grids[0]
    if s is None:
        return k
    q = k.shape[0] // g.n
    big = lambda v: v if q == 1 else ndimage.zoom(v.astype(np.float32), q, order=1, grid_mode=True, mode="nearest")
    h, T, step, on = big(s["now"]), big(s["T"]), big(s["step"]), big(s["k"]) > .3
    wild = np.isin(k, (surface.GRASS, surface.SCRUB, surface.SOIL, surface.FIELD, surface.GRAVEL))
    top = h > T - .3 * step
    raw = on & ~top & (h > T - 1.25 * step)
    lip = top & (ndimage.distance_transform_edt(~raw) * g.cell / q < 2.6) & (T > 1.2)
    k = k.copy()
    k[raw & (wild | (k == surface.FOREST))] = surface.SOIL
    k[lip & np.isin(k, (surface.SOIL, surface.GRAVEL))] = surface.SCRUB
    # what slid down took its brush along, and at the foot it goes on growing, here a thicket and there bare earth
    v = ndimage.gaussian_filter(np.random.default_rng(23).standard_normal(k.shape), 1.1 * q / g.cell)
    foot = on & (h > .5) & (h <= T - 1.25 * step) & (v > .2 * v.std())
    k[foot & np.isin(k, (surface.SOIL, surface.GRAVEL))] = surface.SCRUB
    w.data["lip"] = lip[::q, ::q]
    return k


def _walled(w, g, both: np.ndarray) -> np.ndarray:
    """The ground whose nearest water ends at a quay wall (embank.py): no river lays its stones there."""
    lines = [shapely.LineString(np.asarray(q[0])[:, :2]).buffer(max(3, 1.5 * g.cell)) for q in w.data.get("embanked") or [] if len(q[0]) > 1]
    if not lines or not both.any():
        return np.zeros_like(both)
    quay = surface.rasterize([(q, 1) for q in lines], g) > 0
    i, j = ndimage.distance_transform_edt(~both, return_distances=False, return_indices=True)
    return quay[i, j]


def _kept_green(w, g, both: np.ndarray, r: int) -> np.ndarray:
    """The ground beside a small river that runs through a village: a green mown down to the water, with no bar of stones on it. A satellite's pixel is as
    broad as such a river and can't tell (Bourton-on-the-Water had a beach of white boulders for its village green)."""
    from . import embank
    roofs = surface.rasterize([(f.geom, 1) for f in (w.data.get("near" if r == 0 else "mid") or {}).get("building", []) if f.geom.geom_type in ("Polygon", "MultiPolygon")], g) > 0
    if not roofs.any() or not both.any():
        return np.zeros_like(both)
    half = ndimage.distance_transform_edt(both) * g.cell
    i, j = ndimage.distance_transform_edt(~both, return_distances=False, return_indices=True)
    small = ndimage.maximum_filter(half, int(24 / g.cell) | 1)[i, j] < 11
    return small & (embank.built(roofs, both, g.cell) > .06)


def banks(w, r: int, k: np.ndarray) -> np.ndarray:
    """What running water and the sea leave beside them: bare bars and shingle where the photograph from above shows no green."""
    if r > 1 or w.data["water_wet"][r] is None or _open_water(w, r) is None:
        return k
    g = w.grids[r]
    both, lev = _open_water(w, r), w.data["water_level"][r]
    dist = ndimage.distance_transform_edt(~both) * g.cell
    over = w.ground[r] - _spread(lev, both)
    fx, fz = w.data["water_flow"][r]
    quick = _spread(np.hypot(fx, fz) > 0, both)
    see = w.data["aerial"] if r == 0 and w.data.get("aerial") is not None else w.data["sats"][r]
    if see is None:
        return k
    if see.shape[0] != g.n:
        see = see[::2, ::2] if see.shape[0] == 2 * g.n else ndimage.zoom(see, (g.n / see.shape[0],) * 2 + (1,), order=1)
    s = np.stack([ndimage.gaussian_filter(see[..., b], 1.5 / g.cell) for b in range(3)], -1)
    green = (s[..., 1] - s[..., 0]) / np.maximum(s[..., 1] + s[..., 0], 1e-3)
    lum = s.mean(-1)
    quick &= ~_walled(w, g, both) & ~_kept_green(w, g, both, r)
    near = (dist > 0) & (dist < 90) & (over < 1.7) & quick
    if near.sum() < 20:
        return k
    if float(np.median(w.data["native"][r])) <= 2:
        # Grass starts where floods seldom reach. Measured against a photo of the Snake River that locks to a pixel, height over the
        # water and the satellite's green together put its edge right for 86 of 100 points, where green alone managed 72.
        leaf = np.clip((green + .04) / .12, -.5, 1.5) + .6 * np.clip(over / .8, 0, 1.5) + .1
        scan = w.data["scans"][r]
        if scan is not None and scan.intensity is not None:  # and a laser sees it itself, a metre at a time: leaves send its infrared back, stones do not
            I = scan.intensity
            if I.shape[0] != g.n:
                q = I.shape[0] // g.n
                I = I[:q * g.n, :q * g.n].reshape(g.n, q, g.n, q).mean((1, 3))
            I = ndimage.gaussian_filter(ndimage.median_filter(I, 3), 1 / g.cell)
            plain = near & scan.measured & (scan.surface - scan.ground < .4) if scan.measured.shape == near.shape else near
            stones, grass = plain & (over < .3) & (dist > 1.5), plain & (green > .05)
            if min(stones.sum(), grass.sum()) > 200:
                lo, hi = np.median(I[stones]), np.median(I[grass])
                if hi - lo > .08:
                    leaf = np.clip((I - lo) / (hi - lo), -.5, 1.5) + .6 * np.clip((green + .04) / .12, -.5, 1.5) + .4 * np.clip(over / .8, 0, 1.5)
        bare = near & (ndimage.gaussian_filter(leaf, .8 / g.cell) < .5) & (lum > np.percentile(lum[near], 12))
    else:
        bare = near & (green < .035) & (lum > np.percentile(lum[near], 35))
    edge = (dist > 0) & (dist < 2.2) & (over < .5) & quick
    bare = ndimage.binary_opening(bare, iterations=1) | edge
    up = lambda a: a if a.shape == k.shape else a.repeat(2, 0).repeat(2, 1)
    soft = np.isin(k, (surface.SOIL, surface.GRASS, surface.FOREST, surface.SCRUB, surface.FIELD, surface.ROCK, surface.BED))
    k = k.copy()
    # and the bare top of a bar, higher than the last flood came, is the same stones and grit: no loam lies there
    gy, gx = np.gradient(ndimage.gaussian_filter(w.ground[r], 1), g.cell)
    crown = up(near & (green < .03) & (np.hypot(gx, gy) < .22)) & (k == surface.SOIL)
    lab, n = ndimage.label(crown | up(bare))
    if n:
        crown &= np.isin(lab, np.unique(lab[up(bare) & (lab > 0)]))
    k[(up(bare) & soft | crown) & ~up(both)] = surface.GRAVEL
    if r == 0 and w.data.get("ocean"):
        sea = w.data["water_sea"][0]
        if sea is not None and sea.any():  # the strip the waves work, where the shore is gentle
            ds = ndimage.distance_transform_edt(~sea) * g.cell
            gy, gx = np.gradient(ndimage.gaussian_filter(w.ground[0], 2), g.cell)
            strip = (ds > 0) & (ds < 9) & (over < 1.6) & (np.hypot(gx, gy) < .22)
            k[up(strip) & soft] = surface.SAND
    return k


def lush(w, r: int, k: np.ndarray, c: np.ndarray) -> np.ndarray:
    """Grass that a river waters stays green when the ground round it has gone to straw; ten-metre pixels blur the two together."""
    both = _open_water(w, r)
    if both is None or r > 1:
        return c
    g = w.grids[r]
    fx, fz = w.data["water_flow"][r]
    if not (np.hypot(fx, fz) > 0).any() or w.origin_elevation > 3200:
        return c
    over = w.ground[r] - _spread(w.data["water_level"][r], both)
    d = ndimage.distance_transform_edt(~both) * g.cell
    quick = _spread(np.hypot(fx, fz) > 0, both)
    f = np.where(quick & ~both, np.clip(1.5 - over / 2.2, 0, 1) * np.clip(1.4 - d / 130, 0, 1), 0)
    air = w.data.get("aerial") if r == 0 else None
    if air is not None:  # a picture from the air knows which of the bank is green and which is a cut face of bare earth
        v = cv2.GaussianBlur(cv2.resize(np.asarray(air, np.float32), f.shape[::-1], interpolation=cv2.INTER_AREA), (0, 0), 1.5 / g.cell)
        leaf = v[..., 1] / np.maximum(v[..., 0], 1e-3)
        lo, hi = np.percentile(leaf[~both], (35, 80)) if (~both).any() else (0, 1)
        f = f * np.clip((leaf - lo) / max(hi - lo, .02), 0, 1)
    f = ndimage.gaussian_filter(f, 1.5)
    if f.shape != c.shape[:2]:
        f = ndimage.zoom(f, 2, order=1, grid_mode=True, mode="nearest")
    f = np.where(np.isin(k, (surface.GRASS, surface.SCRUB, surface.FOREST)), f, 0)[..., None] * .75
    lum = c.mean(-1, keepdims=True)
    green = np.array([.080, .118, .034]) * np.clip(lum / np.median(lum), .7, 1.35)
    return (c * (1 - f) + green * f).astype(np.float32)


def canopy(w, r: int, c: np.ndarray) -> np.ndarray:
    """Far woods from above: the dark between crowns, so slopes past the last drawn tree still read as forest."""
    cov = w.data["covers"][r]
    if cov is None or r == 0 or cov.shape != c.shape[:2]:
        return c
    seen = (w.data.get("canopy") or [None] * 3)[r] if r < 3 else None
    woods = (cov == 10).astype(np.float32) if seen is None else np.clip(seen.cover * 1.25, 0, 1) * ~np.isin(cov, (70, 80))
    m = ndimage.gaussian_filter(woods.astype(np.float32), .7)[..., None]
    rng = np.random.default_rng(r)
    n = 1 + .22 * np.clip(rng.standard_normal(cov.shape), -1.5, 1.5)[..., None]
    dark = np.clip(c, .006, .085) * .30 + np.array([.024, .036, .013]) * .70
    return (c * (1 - m) + dark * n * m).astype(np.float32)


KELP = np.array([.040, .038, .015])  # and wrack: what covers rock wherever the sea never leaves it dry


def _sandy(w, r: int, sea: np.ndarray) -> np.ndarray:
    """How much of the sea's floor is sand, 0 to 1: off a beach, and where the satellite sees the floor shine through pale.
    Everywhere else, once it is shallow enough to be seen at all, it is rock and weed."""
    g = w.grids[r]
    sand = _strand(w, g)
    k = np.clip(1.4 - ndimage.distance_transform_edt(~sand) * g.cell / 150, 0, 1) if sand.any() else np.zeros(sea.shape)
    s, off = w.data["sats"][r], ndimage.distance_transform_edt(sea) * g.cell
    if s is not None and s.shape[0] == g.n:
        green = np.where(sea, s[..., 1], 0)
        inner, far = off > 14, off > min(250, off.max() * .7)  # a ten-metre pixel at the edge is half land
        if inner.any():
            pale = np.clip((green - np.median(green[far]) - .021) / .035, 0, 1)
            k = np.maximum(k, ndimage.gaussian_filter(_spread(np.where(inner, pale, 0), inner), 12 / g.cell))
    return np.clip(k, 0, 1)


def _bed(w, r: int, c: np.ndarray, both: np.ndarray) -> np.ndarray:
    """The satellite saw the water, not what lies under it: give the bed the colour of its own banks."""
    g = w.grids[r]
    two = c.shape[0] == 2 * g.n
    s = c[::2, ::2] if two else c
    m = ndimage.gaussian_filter(both.astype(np.float32), 1) > .02
    bank = np.stack([ndimage.gaussian_filter(_spread(s[..., b], ~m), 5) for b in range(3)], -1) if not m.all() else np.zeros_like(s)
    sea = _spread(w.data["water_sea"][r], both)[..., None]
    # stones under water wear a brown skin
    base = np.where(sea, surface.ALBEDO[surface.SAND] * .8, surface.ALBEDO[surface.GRAVEL] * .55)
    bed = (base * .6 + np.clip(bank, .05, .45) * .4).astype(np.float32)
    if sea.any():
        t = _sandy(w, r, both & sea[..., 0])[..., None]
        reef = _rough(g, both.shape)[..., None]
        bed = np.where(sea, bed * t + (KELP + (np.array([.105, .098, .072]) - KELP) * np.clip(.35 + .45 * reef, 0, 1)) * (1 - t), bed).astype(np.float32)
    # still water lets silt and weed settle: past the wash of the waves its floor is dark
    deep = np.where(both, w.data["water_level"][r] - w.ground[r], 0)
    calm = _spread(np.hypot(*w.data["water_flow"][r]) == 0, both) & ~sea[..., 0]
    bed = np.where(calm[..., None], bed + (np.array([.060, .058, .040]) - bed) * np.clip((deep - .5) / 2.2, 0, .85)[..., None], bed).astype(np.float32)
    t = both.astype(np.float32)[..., None]
    if two:
        bed, t = bed.repeat(2, 0).repeat(2, 1), t.repeat(2, 0).repeat(2, 1)
    return c * (1 - t) + bed * t


def damp(w, r: int, k: np.ndarray, c: np.ndarray) -> np.ndarray:
    """What water does to the ground's colour: green by rivers, dark where it is wet, and a bed under it."""
    c = lush(w, r, k, canopy(w, r, c))
    both = _open_water(w, r)
    if both is None or r > 1:
        return c
    g = w.grids[r]
    c = _bed(w, r, c, both)
    if r:
        return c * (1 - .42 * both[..., None]).astype(np.float32)  # as wet as the ring inside it
    over = w.ground[r] - _spread(w.data["water_level"][r], both)
    dist = ndimage.distance_transform_edt(~both) * g.cell
    if w.data.get("ocean"):  # the satellite's pixels along a beach are half sea: take the sand's colour from higher up
        two = c.shape[0] == 2 * g.n
        sand = (k[::2, ::2] if two else k) == surface.SAND
        dry, near = sand & (dist > 24), sand & (dist > 0) & (dist <= 24)
        if dry.sum() > 50 and near.any():
            s = c[::2, ::2] if two else c
            t = ndimage.gaussian_filter(np.where(near, np.clip((26 - dist) / 10, 0, 1), 0), 1)[..., None]
            wide = np.stack([ndimage.gaussian_filter(np.where(dry, s[..., b], 0), 18) for b in range(3)], -1) / np.maximum(ndimage.gaussian_filter(dry.astype(np.float32), 18), 1e-4)[..., None]
            ok = ndimage.gaussian_filter(dry.astype(np.float32), 18) > .01
            t = np.where(ok[..., None], t, 0)
            if two:
                wide, t = wide.repeat(2, 0).repeat(2, 1), t.repeat(2, 0).repeat(2, 1)
            c = (c * (1 - t) + wide * t).astype(np.float32)
    sea = _spread(w.data["water_sea"][r], both)
    t = np.clip(1 - over / np.where(sea, .55, .16), 0, 1) * np.clip(1 - dist / np.where(sea, 12, 2.5), 0, 1)
    t = ndimage.gaussian_filter(np.where(both, 1, t), .8)
    t = t if t.shape == c.shape[:2] else ndimage.zoom(t, 2, order=1, grid_mode=True, mode="nearest")
    return c * (1 - .42 * t[..., None]).astype(np.float32)


SKIN = [.006, .009, .011]  # what a satellite sees mirrored on water, of the sky


def optics(seen: np.ndarray) -> tuple[list, list]:
    """From the colour seen looking down: what the deep water sends back, and what a metre of it takes (red, green, blue).

    Red is taken mostly by the water itself, whatever is in it, so red's brightness says how much it scatters back;
    the other two then say what is dissolved in it.
    """
    # some of what comes up is the sky, mirrored
    R = np.clip(np.asarray(seen, float) - SKIN, [.0015, .003, .003], [.22, .24, .24])
    b = 2 * R[0] * PURE[0] / (1 - 2 * R[0])
    a = np.maximum(b / (2 * R) - b, PURE)
    a = np.minimum(a, 3.0)
    return [round(float(v), 4) for v in R], [round(float(v), 4) for v in a + 6 * b]


# Coasts where a great tide runs over a flat, soft shore and never lets the water clear: latitude, longitude, how far it goes (km), and the spring tide (m).
STIRRED = ((48.66, -1.6, 45, 13), (51.45, -2.95, 75, 12), (52.93, .3, 40, 6.5), (54.1, -2.95, 45, 9), (53.4, -3.2, 35, 8.5), (54.9, -3.45, 45, 8), (53.62, .05, 40, 6.4), (51.5, .75, 55, 5.6),
           (51.4, 3.7, 50, 4.8), (53.3, 5.2, 70, 2.4), (53.6, 7.4, 75, 2.8), (54.2, 8.7, 75, 3.4), (55.2, 8.55, 45, 2.), (49.45, .15, 30, 7.5), (50.22, 1.55, 18, 9.5), (45.55, -1.0, 40, 4.6), (45.95, -1.15, 35, 5.5),
           (45.3, -64.6, 110, 13), (45.75, -64.6, 60, 13), (61.1, -150.4, 110, 9), (37.4, 126.4, 90, 8.5), (35.9, 126.5, 80, 6.5), (34.8, 126.2, 50, 4), (21.6, 72.4, 110, 9), (22.7, 69.9, 90, 5.5), (21.8, 88.6, 130, 4.5),
           (30.4, 121.4, 110, 6), (31.4, 121.8, 90, 3.5), (34., 120.6, 110, 4.5), (38.7, 118., 110, 3), (22.3, 113.7, 35, 2.2), (15.8, 95.3, 110, 5.5), (16.6, 97.2, 90, 6), (9.7, 106.6, 90, 3.6), (20.4, 106.6, 60, 3.2),
           (-12.3, 131., 90, 7), (-17.3, 123.6, 80, 10), (0., -49.8, 230, 5), (-2.4, -44.2, 80, 6.5), (-34.6, -57.9, 130, 1.2), (-51.6, -69., 60, 10), (11.8, -15.7, 90, 4.5), (28.9, 48.6, 90, 3.5), (37.65, -122.2, 28, 2.1), (38.05, -122.35, 22, 2.))


def stirred(w) -> float:
    """The spring tide, in metres, where it keeps silt afloat the whole year round; else 0."""
    ew = 111.2 * math.cos(math.radians(w.frame.lat))
    return max((high for lat, lon, far, high in STIRRED if math.hypot((lat - w.frame.lat) * 111.2, (lon - w.frame.lon) * ew) < far), default=0.)


# Cold inlets where the tide keeps the plankton stirred in: dark green, and one sees a man's height or two down. From above they pass for clear.
INLETS = ((49.31, -123.05, 38), (47.65, -122.45, 60), (48.5, -123.45, 30))  # Burrard Inlet, Puget Sound, Saanich Inlet
INLET = [.0075, .0165, .0115], [.62, .36, .47]


def inlet(w) -> bool:
    ew = 111.2 * math.cos(math.radians(w.frame.lat))
    return any(math.hypot((lat - w.frame.lat) * 111.2, (lon - w.frame.lon) * ew) < far for lat, lon, far in INLETS)


def ocean(seen: np.ndarray, estuary: bool = False, tide: float = 0) -> tuple[list, list]:
    """The same for the open sea, whose own light is fainter than the haze and glint over it. Of the waters the sea can be,
    from clear blue through green to silty, take the one whose colour, not whose brightness, was seen. Where rivers and tides
    stir the bottom up nobody sees far into it, and clear green is no answer. Over silt, with a great `tide` twice a day, it is grey-green to beige."""
    if tide and not estuary:
        t, s = min(tide / 8, 1), np.clip(np.asarray(seen, float) - SKIN, .004, .3)
        usual = np.array([.032, .054, .040]) * (1 - t) + np.array([.078, .087, .063]) * t
        s = np.clip(s / s.mean() * usual.mean(), .8 * usual, 1.2 * usual)
        return [round(float(v), 4) for v in .7 * usual + .3 * s], [round(float(v) * (.4 + .6 * t), 4) for v in (1.5, 1.2, 1.7)]
    C, S, G = np.meshgrid(np.geomspace(.08, 12, 26), np.geomspace(12, 40, 22) if estuary else np.r_[0, np.geomspace(.05, 30, 22)], np.linspace(-.008, .09, 50), indexing="ij")
    a = PURE + np.stack([.012 * C ** .65 + .004 * S, .012 * C ** .65 + .019 * S, .042 * C ** .65 + .048 * S], -1)
    if estuary:  # brown with leaves and grit
        a = a + np.array([.55, .5, .65])
    b = np.array([.0004, .0009, .0022]) + (.0022 * C ** .62)[..., None] * [.85, 1, 1.15] + (.011 * S)[..., None] * [1.05, 1.05, 1]
    R = .5 * b / (a + b)
    miss = (((R + G[..., None] - np.asarray(seen, float)) / .004) ** 2).sum(-1) + (np.log(C / .35) / 1.3) ** 2 + (np.log1p(S) / 1.6) ** 2 + (G / .03) ** 2
    i = np.unravel_index(int(np.argmin(miss)), miss.shape)
    return [round(float(v), 4) for v in R[i]], [round(float(v), 4) for v in a[i] + b[i]]


def _seen(w, r: int, m: np.ndarray, part=(slice(None), slice(None)), share: float = 35):
    s = w.data["sats"][r]
    if s is None or m.sum() < 6:
        return None
    if s.shape[0] != w.grids[r].n:
        return None
    v = s[part][m]
    near = (w.data.get("infrared") or [None, None])[r] if r < 2 else None
    if near is not None:
        # Water lets no infrared back but what its mud throws, two thirds of the red it throws; the rest is the sun and the sky
        # mirrored on it, as bright in every colour.
        red, dark = v[:, 0], near[1][part][m]
        less = v - np.clip(np.clip(red - (red - dark) / .36, 0, np.minimum(.8 * red, .05))[:, None] - SKIN, 0, None)  # (the plain sky in it is taken off later: `optics`)
        # Nor is it water that is as bright in infrared as in red (the muddiest river is five sixths so), or has no green or blue left once its glitter is off: a basin that was drained that day, a roof, a bank of bushes
        # Best is where there was least of it to take off: half a river's bends may shine, and the others show what it is (Horseshoe Bend).
        calm = dark <= np.percentile(dark, 50)
        v = np.maximum(less, .001)[calm & (dark < np.maximum(.12, red)) & ~((less[:, 0] > .0085) & (less[:, 1:].min(1) < .0014))]
    v = v[v.max(1) < .21]  # not cloud, not glint
    return np.percentile(v, share, axis=0) if len(v) >= 6 else None


CLEAR = dict(sea=(.006, .022, .040), lake=(.012, .034, .034), river=(.0075, .0135, .0118))  # a river carries leaves' yellow, which takes the blue


def _believed(seen: np.ndarray, clear: np.ndarray, trust: float, wide: float) -> np.ndarray:
    """The colour of a water from the one the satellite saw, `wide` metres from the bank at the most. Its pixels are ten metres broad and blur into the next:
    in a pond less than twenty from bank to bank they are half bushes and roofs. One in Barcelona was nine times as red as green, and lay there purple.
    So the narrower it is the less they count, and no more than silt can do: of what it throws back in red, most in green too and a third in blue."""
    clean = float(np.clip((wide - 6) / 14, 0, 1))
    can = np.maximum(seen, np.array([1, .85, .35]) * seen[0])
    seen, trust = seen * clean + can * (1 - clean), trust * (.15 + .85 * clean)
    return clear * (1 - trust) + seen * trust


def _stones(seen: np.ndarray, wide: float) -> float:
    """How surely what the satellite saw of a river no more than a few of its pixels broad is not water at all, but pale stones under a foot of it and
    the foam between them: as bright as mud, but mud is brown and a glacier's flour green, and this is grey. (Below Vernal Fall the Merced lay as grey as milk.)"""
    red, green, blue = np.maximum(seen, 1e-3)
    return float(np.clip((blue / red - .72) / .12, 0, 1) * np.clip((1.22 - green / red) / .1, 0, 1) * np.clip((40 - wide) / 15, 0, 1) * np.clip((red - .021) / .028, 0, 1))


def _flour(seen: np.ndarray) -> float:
    """How surely a water is milky with rock that a glacier ground to flour: bright in green and blue and hardly at all in red. Nothing else on land looks so
    to a satellite, so where it does it is believed outright, and the lake lies turquoise under its peaks (Moraine Lake)."""
    red, green, blue = np.maximum(seen, 1e-3)
    return float(np.clip((green / red - 2) / 1.2, 0, 1) * np.clip((blue / red - 1.8) / 1.2, 0, 1) * np.clip((green - .032) / .021, 0, 1))


def _eyes(seen: np.ndarray) -> np.ndarray:
    """Water milky from a glacier as the eye has it: the satellite's blue lies nearer to green than ours and its red is a deep one, where water is darkest. With its
    colours taken as they came, the Aare was a harbour's teal and not the pale green turquoise everybody there has a picture of."""
    red, green, blue = seen
    return np.array([red + .18 * (green - red), green, .82 * blue])


def _milky(w, rivers: list, bodies: list, wets: list) -> np.ndarray | None:
    """The colour of the largest milky lake that one of these rivers runs out of or into, if there is one. A brook a few steps broad says nothing about a lake, nor the lake about it."""
    broad = [q["poly"] for q in rivers if not q["poly"].buffer(-3).is_empty]
    if not broad:
        return None
    near = shapely.union_all(broad).buffer(60)
    for q in sorted((q for q in bodies if not q["runs"] and "level" in q and q["poly"].area > 2e5), key=lambda q: -q["poly"].area)[:12]:
        if not near.intersects(q["poly"]):
            continue
        for r in (1, 2):
            if wets[r] is None:
                continue
            g = w.grids[r]
            m = (surface.rasterize([(q["poly"].buffer(-30), 1)], g) > 0) & wets[r]
            seen = _seen(w, r, m) if m.any() else None
            if seen is not None:
                if _flour(seen) > .5:
                    return seen
                break
    return None


def _wind(w) -> tuple[float, float]:
    a = w.data.get("weather") or {}
    return float(a.get("wind_speed_10m") or 3.5), float(a.get("wind_direction_10m") or 240)


def _air(w, poly) -> float:
    """How much of the wind gets down to a lake, as a share of its length: hills keep it off, and where nobody measured it, the
    air over inland water is still from evening until the sun has warmed the slopes."""
    g, p = w.grids[2], poly.representative_point()
    z = w.ground[2]
    y = float(g.sample(z, np.array([p.x]), np.array([p.y]))[0])
    t = np.arange(1, 90) * g.cell * 1.5
    out = []
    for a in np.radians(np.arange(0, 360, 15)):
        h = g.sample(z, p.x + np.cos(a) * t, p.y + np.sin(a) * t)
        out.append(max(0.0, float(((h - y) / t).max())))
    calm = 1 / (1 + (float(np.mean(out)) / .3) ** 2)
    U = (w.data.get("weather") or {}).get("wind_speed_10m")
    if U is not None:
        hour = float(np.clip((float(U) - .4) / 2.6, 0, 1)) ** 2
    else:
        t = w.when.astimezone(timezone.utc)
        sun = (t.hour + t.minute / 60 + w.frame.lon / 15) % 24
        hour = float(np.interp(sun, [0, 8, 11, 15, 18.5, 20.5, 24], [.05, .05, .5, 1, .5, .05, .05]))
    return max(calm * hour, 2e-4) ** 2


def _open_sea(w) -> dict:
    """How far the sea is open round the shore here, and which way the swell comes in."""
    g = w.grids[2]
    sea = w.data["water_sea"][2]
    if sea is None or not sea.any():
        return dict(fetch=30.0, toward=0.0, swell=0.4, period=5.0)
    x, z = g.centres()
    d = np.where(sea, np.hypot(x, z), np.inf)
    i = near = np.unravel_index(int(np.argmin(d)), d.shape)
    ang = np.radians(np.arange(0, 360, 7.5))
    t = np.arange(1, 1000)

    def runs(i):  # how far the water goes on along each compass bearing, km
        out = []
        for a in ang:
            ii = np.clip(np.round(i[0] - np.cos(a) * t).astype(int), 0, g.n - 1)
            jj = np.clip(np.round(i[1] + np.sin(a) * t).astype(int), 0, g.n - 1)
            land = ~sea[ii, jj]
            land = land & np.roll(land, 1)
            out.append((t[np.argmax(land)] if land.any() else 1000) * g.cell / 1000)
        return np.array(out)
    # the swell is the open sea's, a few kilometres out; what reaches each shore of it is `waves`' affair
    run, reach = runs(near), int(6000 / g.cell)
    lab, _ = ndimage.label(sea[max(0, near[0] - reach):near[0] + reach, max(0, near[1] - reach):near[1] + reach])
    o = max(0, near[0] - reach), max(0, near[1] - reach)
    for y, xx in np.argwhere(lab == lab[near[0] - o[0], near[1] - o[1]])[::331]:
        q = runs((y + o[0], xx + o[1]))
        if np.clip((q - 4) / 24, 0, 1).sum() > np.clip((run - 4) / 24, 0, 1).sum() + .3:
            run = q
    openness = np.clip((run - 4) / 24, 0, 1)
    vx, vy = (openness * np.sin(ang)).sum(), (openness * np.cos(ang)).sum()
    to = math.degrees(math.atan2(vx, vy)) % 360 if openness.sum() else 0.0
    # an open coast always has some swell; a bay ringed by land has only what its wind makes
    wide = float(openness.mean())
    U, frm = _wind(w)
    up = run[int(np.argmin(np.abs((np.degrees(ang) - frm + 180) % 360 - 180)))]
    # the Mediterranean is calm on most days
    inner = .16 if 30 < w.frame.lat < 46 and -6 < w.frame.lon < 36.5 else 1
    big = min(1, wide * 2) ** 2 * inner
    most = 1.5 + .9 * float(np.clip((abs(w.frame.lat) - 28) / 12, 0, 1)) * (inner == 1)  # the belts of the westerlies send the long swell
    toward, H, T = (to + 180) % 360, .15 + most * big, 4 + 5.5 * big ** .6
    seen = _waves_then(w, to) if big > .02 or inner < 1 else None  # (no model of an ocean knows a bay that its cells don't show)
    if seen:
        share = min(1, wide * 2) ** 2  # what of the open sea's waves comes into a bay
        H, T = .1 + max(0, seen["wave_height"] - .1) * share, 3 + max(0, seen["wave_period"] * 1.15 - 3) * share ** .5  # (its period is the mean; the waves one sees break are the longer)
        frm = seen["wave_direction"]
        if openness[int(np.argmin(np.abs((np.degrees(ang) - frm + 180) % 360 - 180)))] > .3:  # one that runs off the land is not the one that breaks here
            toward = (frm + 180) % 360
    w.data["waves_then"] = seen
    return dict(fetch=round(float(max(up, 1) * (4 if up > 28 else 1)), 1), toward=round(toward, 1), swell=round(float(H), 2), period=round(float(min(T, 16)), 1))


def _waves_then(w, to: float) -> dict | None:
    """The waves of the hour on the open sea off here, `to` being the bearing on which it lies."""
    from .sources import weather
    a = math.radians(to)
    lat, lon = w.frame.latlon(10000 * math.sin(a), -10000 * math.cos(a))
    return weather.sea(float(lat), float(lon), w.when)


def _eikonal(slow: np.ndarray, fixed: np.ndarray, value: np.ndarray, cell: float) -> np.ndarray:
    """When a front gets anywhere, given how slow each cell is and when it passes the fixed ones: |grad t| = slow."""
    n = slow.shape[0]
    if n > 128:
        half = lambda a: a.reshape(n // 2, 2, n // 2, 2)
        f = half(fixed).any((1, 3))
        v = np.where(half(fixed), half(value), 0).sum((1, 3)) / np.maximum(half(fixed).sum((1, 3)), 1)
        u = ndimage.zoom(_eikonal(half(slow).mean((1, 3)), f, v, cell * 2), 2, order=1, grid_mode=True, mode="nearest")
        rounds = {256: 140, 512: 90}.get(n, 50)
    else:
        u, rounds = np.full((n, n), 1e6), 500
    s = slow * cell
    u = np.where(fixed, value, u)
    p = np.full((n + 2, n + 2), 1e6)
    for _ in range(rounds):
        p[1:-1, 1:-1] = u
        a, b = np.minimum(p[1:-1, :-2], p[1:-1, 2:]), np.minimum(p[:-2, 1:-1], p[2:, 1:-1])
        d = a - b
        u = np.where(np.abs(d) >= s, np.minimum(a, b) + s, (a + b + np.sqrt(np.maximum(2 * s * s - d * d, 0))) / 2)
        u[fixed] = value[fixed]
    return u


def _let_in(wet: np.ndarray, f: int, toward: float) -> tuple[np.ndarray, np.ndarray]:
    """How high a swell that comes from `toward` (radians) still stands behind the land here, as a share of the open sea's, on cells `f` times
    as broad: over the spread of ways it comes from, those that no land bars. With where those cells are water."""
    n = wet.shape[0] // f
    m = wet[:n * f, :n * f].reshape(n, f, n, f).mean((1, 3)) > .4
    i, j = np.indices(m.shape)
    e, total = np.zeros(m.shape), 0.
    for off, p in ((0, 1), (18, .9), (-18, .9), (36, .65), (-36, .65), (55, .35), (-55, .35)):
        b = toward + math.radians(off)
        free = np.ones(m.shape, bool)
        for s in np.unique(np.geomspace(1.5, n, 90).round(1)):
            ii, jj = np.round(i + math.cos(b) * s).astype(int), np.round(j - math.sin(b) * s).astype(int)
            ok = (ii >= 0) & (jj >= 0) & (ii < n) & (jj < n)
            free &= ~ok | m[np.clip(ii, 0, n - 1), np.clip(jj, 0, n - 1)]
        e += p * free
        total += p
    return m, np.sqrt(_spread(e, m) / total)


def waves(w, sea: dict, out) -> list | None:
    """How the swell comes in: when each crest arrives (it slows over shoals and bends toward the shore, by the wave's
    own law over the bed we have), how much of the open sea's swell gets there, how deep it is, and sand or rock."""
    seas = w.data["water_sea"]
    if seas[1] is None or not seas[1].any():
        return None
    T, H = sea["period"], sea["swell"]
    om = 2 * math.pi / T
    a = math.radians(sea["toward"])
    way = np.array([math.sin(a), -math.cos(a)])
    k0 = om * om / 9.81
    maps, times, share = [None, None], {}, None
    for r in (1, 0):
        g, wet = w.grids[r], seas[r]
        if wet is None or not wet.any():
            continue
        x, z = g.centres()
        x, z = np.broadcast_to(x, wet.shape), np.broadcast_to(z, wet.shape)
        deep = -w.origin_elevation - _curve(g) - w.ground[r]
        h = np.maximum(np.where(wet, deep, .4) + .3 * H, .5)
        h = ndimage.gaussian_filter(h, max(1, 10 / g.cell))
        q = om * np.sqrt(h / 9.81)
        k = q * q * (1 - np.exp(-q ** 2.4908)) ** -.4015 / h  # Guo's fit to the dispersion law
        k = np.where(wet, k, k * 2.5)
        rim = np.zeros_like(wet)
        if r == 1:
            if way[0] > .05: rim[:, 0] = True
            if way[0] < -.05: rim[:, -1] = True
            if way[1] > .05: rim[0] = True
            if way[1] < -.05: rim[-1] = True
            rim &= wet
            v = (x * way[0] + z * way[1]) * k0 / (2 * math.pi)
        else:
            rim[[0, -1]] = rim[:, [0, -1]] = True
            v = w.grids[1].sample(times[1], x, z) if 1 in times else (x * way[0] + z * way[1]) * k0 / (2 * math.pi)
        if not rim.any():
            continue
        t = _eikonal(k / (2 * math.pi), rim, v, g.cell)
        times[r] = t
        if r == 1:
            # what the land lets through, over the spread of ways a swell comes from
            m, e = _let_in(wet, 4, a)
            share = Grid(g.half, m.shape[0], g.cx, g.cz), ndimage.gaussian_filter(e, 1.5)
        got = share[0].sample(share[1], x, z) if share else np.full(wet.shape, .4)  # no way in for the swell that the wider ring can see
        if r == 0:  # and what a harbour's wall or a cove's horns keep out, which are too small for the wider ring
            f = max(1, round(4 / g.cell))
            m, e = _let_in(wet, f, a)
            got = np.minimum(got, Grid(g.half, m.shape[0], g.cx, g.cz).sample(ndimage.gaussian_filter(e, 1.5), x, z))
        # sand or rock: mapped, or read from how steep the land behind the edge is
        dl, near = ndimage.distance_transform_edt(~wet, return_indices=True)[0] * g.cell, None
        rise = np.where((dl > 0) & (dl < 4 * g.cell + 6), np.clip(-deep, 0, 40) / np.maximum(dl, g.cell), np.nan)
        ok = np.isfinite(rise)
        sand = np.where(_strand(w, g), 1, np.clip(1.6 - rise / .11, 0, 1) * .8)
        num, den = ndimage.gaussian_filter(np.where(ok, sand, 0), 9 / g.cell + 1), ndimage.gaussian_filter(ok.astype(float), 9 / g.cell + 1)
        sand = ndimage.gaussian_filter(_spread(num / np.maximum(den, 1e-3), den > .05), 9 / g.cell + 1)
        # the last wave the sea sees is the one that runs up the sand
        t = _spread(t, wet)
        f = 2 if r == 0 else 1
        side = g.n // f
        cut = lambda v: v.reshape(side, f, side, f).mean((1, 3))
        mid = float(np.median(t[wet & (deep < 3)])) if (wet & (deep < 3)).any() else float(np.median(t[wet]))
        far = cut(dl) > 60  # nothing asks what lies further up
        fine = 256 if r == 0 else 64
        step = lambda v: np.diff(np.where(far, 0, v).astype(np.int64), axis=1, prepend=0) & 65535  # each less the one before it, as heights are
        n16 = step(np.clip(np.round((cut(t) - round(mid)) * fine) + 32768, 0, 65535))
        d16 = step(np.clip(np.round((cut(deep) + 8) * (500 if r == 0 else 100)), 0, 65535))
        L = [n16 >> 8, n16 & 255, d16 >> 8, d16 & 255, np.round(np.clip(cut(got), 0, 1) * 255), np.round(np.clip(cut(sand), 0, 1) * 255)]
        maps[r] = dict(file=out.bin(f"w_surf{r}", np.stack([p.astype(np.uint8) for p in L])), n=side, waves=round(mid), fine=fine, deep=500 if r == 0 else 100)
    then, how = w.data.get("waves_then"), "crests bent by the depth, broken where the water is shallow; "
    if then:
        from .sources import weather
        w.credits["waves"] = weather.CREDIT
        w.note("swell and surf", "inferred", "Open-Meteo marine models", how + f"off the coast the waves of that hour stood {then['wave_height']:.1f} m high, {then['wave_period']:.0f} s apart")
    else:
        w.note("swell and surf", "inferred", "", how + "the swell's size is guessed from how open the sea is")
    return maps


def _whole(m: np.ndarray, cell: float) -> tuple[np.ndarray, list]:
    """A river without the holes that stones and small bars make in it; and those: row, column, breadth in metres."""
    lab, k = ndimage.label(~m)
    if not k:
        return m, []
    n = np.arange(1, k + 1)
    size = ndimage.sum_labels(np.ones_like(lab), lab, n) * cell**2
    small = n[size < 400]
    at = ndimage.center_of_mass(lab > 0, lab, small) if len(small) else []
    return m | np.isin(lab, small), [(y, x, 2 * math.sqrt(size[i - 1] / math.pi)) for i, (y, x) in zip(small, at) if size[i - 1] < 150]


def _along(n: np.ndarray, u: np.ndarray, cell: float, far: float = 60.0) -> np.ndarray:
    """A pattern drawn out the way the water runs, as riffles lie."""
    e = u / np.maximum(np.hypot(u[..., 0], u[..., 1]), 1e-3)[..., None]
    y, x = np.mgrid[:n.shape[0], :n.shape[1]].astype(np.float32)
    step = 4.0
    while step < far:  # each time over twice as far
        n = (n + ndimage.map_coordinates(n, [y - e[..., 1] * step / cell, x - e[..., 0] * step / cell], order=1, mode="nearest")) / 2
        step *= 2
    return n


def _puddles(wet: np.ndarray, cell: float) -> np.ndarray:
    """Patches of water under 40 square metres that lie wholly within the ring."""
    lone, _ = ndimage.label(wet, np.ones((3, 3)))
    few = np.flatnonzero(np.bincount(lone.ravel()) * cell**2 < 40)
    return np.isin(lone, np.setdiff1d(few, np.concatenate([[0], lone[0], lone[-1], lone[:, 0], lone[:, -1]])))


def _ledges(u: np.ndarray, cell: float) -> np.ndarray:
    """White water over ledges, 0 to 1: broken lines across the way it runs, sharp upstream and trailing off below; a quarter to a third of it all."""
    n = ndimage.gaussian_filter(np.random.default_rng(11).normal(size=u.shape[:2]), 5 / cell)
    n = _along(n, np.stack([-u[..., 1], u[..., 0]], -1), cell, 60.0)
    n = n / max(n[np.abs(u).sum(-1) > 0].std(), 1e-6)
    return _along(np.clip((n - .55) / .6, 0, 1), u, cell, 30.0) ** .7


def _wakes(stones: list, u: np.ndarray, cell: float) -> np.ndarray:
    """How white the water is behind the stones that stand in it, 0 to 1: a V that opens downstream from each and dies away."""
    out = np.zeros(u.shape[:2])
    for y, x, wide in stones:
        v = u[int(y), int(x)]
        speed = float(np.hypot(*v))
        if speed < .4:
            continue
        e, far = v / speed, 7 * wide + 3
        n = int(far / cell) + 2
        sl = tuple(slice(max(int(q) - n, 0), min(int(q) + n + 1, m)) for q, m in zip((y, x), out.shape))
        yy, xx = np.mgrid[sl]
        dx, dz = (xx - x) * cell, (yy - y) * cell
        down, side = dx * e[0] + dz * e[1], np.abs(dx * e[1] - dz * e[0])
        arm = np.exp(-((side - .5 * wide - .16 * np.maximum(down, 0)) / (.5 + .12 * wide + .04 * np.maximum(down, 0))) ** 2)
        t = arm * np.clip((down + .5 * wide) / (.5 * wide + .5), 0, 1) * np.clip(1 - down / far, 0, 1) * min(speed / 1.6, 1) * .55
        out[sl] = np.maximum(out[sl], t)
    return out


def _neighbours(q: dict, bodies: list, g) -> np.ndarray:
    """Where water lies that stands a hand higher or lower than this one. It has a sheet of its own: this one, laid over it as well, would flood the banks between."""
    others = [o["poly"].difference(q["poly"]) for o in bodies if o is not q and o.get("level") is not None and .05 < abs(o["level"] - q["level"]) < .35 and o["poly"].distance(q["poly"]) < 30]
    return surface.rasterize([(p, 1) for p in others], g, all_touched=True) > 0


def _rises(w, ex: float, ez: float) -> float:
    """How steeply what stands past the water rises from it as seen from a spot, radians: a quarter of the ways across it look at something higher. The mirror (mirror.ts) has to reach so far up for ripples."""
    wet, g, far = w.data["wet"].get(0), w.grids[0], w.grids[1]
    if wet is None:
        return 0.0
    t, r = np.linspace(0, 2 * np.pi, 96, endpoint=False)[:, None], np.geomspace(6, 1500, 90)
    x, z = ex + np.sin(t) * r, ez - np.cos(t) * r
    near, there = g.contains(x, z, 2), far.contains(x, z, 2 * far.cell)
    water = near & (g.sample(wet.astype(np.float32), x, z) > .5)
    past = np.cumsum(water, 1) > 0
    if past.any(1).mean() < .05:
        return 0.0
    top = np.where(near, g.sample(w.top[0], x, z), np.where(there, far.sample(w.top[1], x, z), -1e3))
    foot = float(np.median(g.sample(_spread(w.data["water_level"][0], wet), x, z)[water]))
    rise = np.where(past & ~water, np.arctan2(top - foot, r), 0).max(1)[past.any(1)]
    return round(float(min(np.percentile(rise, 75), .55)), 2)


SPAN = 1000.0  # metres, the widest a sheet of still water is laid flat: it lies two centimetres off the round Earth there


def flooded(w, more) -> None:
    """Take these cells into the water that lies beside them. By the sea, or a river the tide comes up, that is the sea: called a pond's they had no sheet of water over them, and one looked
    down through a hole in the East River at its bed all along the quay (Dumbo)."""
    fresh, salt = ((w.data.get(q) or [None])[0] for q in ("water_wet", "water_sea"))
    if salt is not None and salt.any() and more.any():
        far = lambda m: ndimage.distance_transform_edt(~m) if m is not None and m.any() else np.inf
        by = more & (far(salt) <= far(fresh))
        w.data["water_sea"][0], more = salt | by, more & ~by
    if fresh is not None:
        w.data["water_wet"][0] = fresh | more


def owned(w) -> None:
    """Water that counts neither as the sea's nor as a river's or a lake's has no sheet either: it goes to what lies beside it."""
    wet = (w.data.get("wet") or {}).get(0)
    known = [m[0] for m in (w.data.get("water_wet"), w.data.get("water_sea")) if m and m[0] is not None]
    if wet is not None and known and (lost := wet & ~np.logical_or.reduce(known)).any():
        flooded(w, lost)


def _hung(w, r: int, level: np.ndarray, under: float = .4) -> np.ndarray:
    """Where the ground beside water lies lower than the water: below a brook that runs across a hillside. A sheet of water is laid a little under its banks, and there it would hang in the air,
    as a blue ribbon over the slope (the Grand Canyon's brooks, up to six metres). Not by a wall: the ground right behind one is dug away, and the sheet has to reach the wall."""
    g = w.grids[r]
    low = w.ground[r] < level - under
    if (walls := [shapely.LineString(np.asarray(q[0], float)[:, :2]).buffer(3.5) for q in w.data.get("embanked") or [] if len(q[0]) > 1]):
        low &= surface.rasterize([(q, 1) for q in walls], g) == 0
    return low


def pack(w, out) -> dict | None:
    """The bundle's `water`: a mesh for each lake and river, its colour and depth law, and a map for each ring."""
    wets, levels, seas = w.data.get("water_wet"), w.data.get("water_level"), w.data.get("water_sea")
    if wets is None or not (w.data.get("water") or w.data.get("ocean")):
        return None
    from rasterio import features
    from rasterio.transform import Affine
    from scipy.spatial import cKDTree
    owned(w)
    bodies = w.data["water"]
    pos, idx, who, meta, n = [], [], [], [], 0
    boxes = [shapely.box(g.cx - g.half, g.cz - g.half, g.cx + g.half, g.cz + g.half) for g in w.grids[:3]]
    spread = [None if wets[r] is None or not wets[r].any() else _spread(levels[r], wets[r]) for r in range(3)]

    def lay(p, r, still, body=None):
        nonlocal n
        if p.is_empty or p.geom_type != "Polygon" or p.area < 4:
            return False
        g = w.grids[r]
        x0, z0, x1, z1 = p.bounds
        # A river falls as it goes, and is taken at every eighty cells of its survey: with corners along its banks alone one triangle ran from Iguazu's brink
        # across a whole river, and where its corner hung over the brink that wedge of the river lay under its own bed.
        span = SPAN if still is not None else 80 * g.cell
        if max(x1 - x0, z1 - z0) > 1.5 * span:
            # A lake's sheet has corners along its shore alone, and one that is miles across bends with the Earth: flat from shore to shore it lay a metre and
            # a half too low in its midst, below what the mirror takes for its level, and ended on a line where the mountains in it stopped.
            cells = [shapely.box(i * span, j * span, (i + 1) * span, (j + 1) * span) for i in range(math.floor(x0 / span), math.ceil(x1 / span)) for j in range(math.floor(z0 / span), math.ceil(z1 / span))]
            return any([lay(q, r, still, body) for c in shapely.intersection(p, cells) for q in getattr(c, "geoms", [c])])
        try:
            tris = [t for t in shapely.constrained_delaunay_triangles(p.segmentize(g.cell * 14)).geoms]
        except (shapely.errors.GEOSException, AttributeError):
            return False
        if not tris:
            return False
        V = np.array([np.asarray(t.exterior.coords)[:3, :2] for t in tris]).reshape(-1, 2)
        U, inv = np.unique(np.round(V, 3), axis=0, return_inverse=True)
        y = still - geo.drop((U**2).sum(1)) if still is not None else w.grids[r].sample(spread[r], U[:, 0], U[:, 1])
        if still is None and r and spread[r - 1] is not None:  # along the seam both have the nearer ring's level, or the bed shows in the step
            o = w.grids[r - 1]
            on = np.maximum(abs(U[:, 0] - o.cx), abs(U[:, 1] - o.cz)) < o.half + .01
            y[on] = o.sample(spread[r - 1], U[on, 0], U[on, 1])
        T = inv.reshape(-1, 3)
        a, b, c = U[T[:, 0]], U[T[:, 1]], U[T[:, 2]]
        T = np.where(((b[:, 0] - a[:, 0]) * (c[:, 1] - a[:, 1]) - (b[:, 1] - a[:, 1]) * (c[:, 0] - a[:, 0]) > 0)[:, None], T[:, ::-1], T)
        pos.append(np.column_stack([U[:, 0], y, U[:, 1]]))
        idx.append(T + n)
        who.append(np.full(len(U), len(meta) if body is None else body, np.uint8))
        n += len(U)
        return True

    # neighbours that run into each other share one look
    groups: dict = {}
    for i, q in enumerate(bodies):
        if "level" not in q:
            continue  # smaller than a cell
        groups.setdefault(("runs" if q["runs"] or q.get("reach") else f"{i}") + ("" if q.get("ice") is None else " ice"), []).append(q)
    order = sorted(groups.items(), key=lambda t: -sum(q["poly"].area for q in t[1]))[:200]
    U10, _ = _wind(w)
    walled = shapely.union_all(w.data.get("masoned") or [])
    whose = [None if wets[r] is None else np.zeros(wets[r].shape, np.uint8) for r in range(3)]  # which body's sheet lies there
    hung = [None if spread[r] is None else _hung(w, r, spread[r]) for r in range(3)]
    for key, qs in order:
        runs, laid, mine = key.startswith("runs"), False, []
        level = None if runs else qs[0]["level"]
        colour, muddy = None, runs and bool(w.data.get("held"))
        for r in (0, 1, 2):
            if spread[r] is None or (runs and r == 2):
                continue
            G = w.grids[r]
            # only the part of the ring this water lies in
            x0, z0, x1, z1 = shapely.union_all([shapely.box(*q["poly"].bounds) for q in qs]).bounds
            cut = lambda v, c: int(np.clip((v - c + G.half) / G.cell, 0, G.n))
            a, b, a1, b1 = cut(z0 - 45, G.cz), cut(x0 - 45, G.cx), cut(z1 + 45, G.cz) + 1, cut(x1 + 45, G.cx) + 1
            a, b = max(0, a - 2), max(0, b - 2)
            side = min(max(a1 - a, b1 - b) + 2, G.n)
            a, b = min(a, G.n - side), min(b, G.n - side)
            sl = (slice(a, a + side), slice(b, b + side))
            g = Grid(side * G.cell / 2, side, G.cx - G.half + (b + side / 2) * G.cell, G.cz - G.half + (a + side / 2) * G.cell)
            m = surface.rasterize([(q["poly"].buffer(30 if r == 0 else 0), 1) for q in qs], g, all_touched=runs and r == 1) > 0
            m &= wets[r][sl] if runs else wets[r][sl] & (np.abs(levels[r][sl] + _curve(g) - level) < .35)  # each ring took its level from its own survey
            if not runs and r == 0:
                m &= ~_neighbours(qs[0], bodies, g)
            if not m.any():
                continue
            if colour is None:
                wide = ndimage.distance_transform_edt(m) * g.cell
                # (between towers most of a river lies in their shadow, and its own colour is that of the pixels in the sun)
                broad = float(wide.max())
                colour = _seen(w, r, wide > min(14, wide.max() * .6), sl, 85 if muddy else 35)
            # laid a little under its banks; the ground itself cuts the shoreline
            t = Affine(g.cell, 0, g.cx - g.half, 0, g.cell, g.cz - g.half)
            f = ndimage.binary_dilation(m, iterations=4 if r == 0 else 1)
            if runs:  # but the river over a fall and the one under it do not reach for each other: a corner half way down would pull the upper one's sheet with it
                f &= m | (ndimage.maximum_filter(spread[r][sl], 5) - ndimage.minimum_filter(spread[r][sl], 5) < 1.5)
            f &= m | ~hung[r][sl]
            for s, v in features.shapes(f.astype(np.uint8), mask=f, transform=t):
                p = shapely.geometry.shape(s).simplify(g.cell * 1.1)
                if r:
                    p = p.difference(boxes[r - 1])  # (edge to edge: where two sheets lie over each other the upper one finds the lower at once and shows a bare bed)
                if r == 0 and qs[0].get("stone"):  # a basin ends at its stone, not under a bank: that of the Trocadero stands over lower ground, and its sheet hung in the air beside it
                    p = p.intersection(shapely.union_all([q["poly"].buffer(.1, join_style="mitre") for q in qs]))
                elif r == 0:  # nor does its neighbour's sheet reach over that stone: the last metres of the Taj Mahal's canal had the water of the tank behind them, with a seam across
                    p = p.difference(walled)
                for part in getattr(p, "geoms", [p]):
                    laid |= lay(part, r, level)
            mine.append((r, sl, m))
        if not laid:
            continue
        if runs and not muddy and (colour is None or broad < 18):  # too narrow to be seen for itself, it is as milky as the glacier's lake it leaves or feeds
            milk = _milky(w, qs, bodies, wets)
            if milk is not None:
                colour, broad = milk, 40.
        clear = np.array(CLEAR["river" if runs else "lake"])
        if colour is not None:  # ten-metre pixels see a river's bed and banks as well as its water
            mud, stones = np.clip((colour[0] - .021) / .028, 0, 1), _stones(colour, broad) if runs and not muddy else 0.
            trust = max(mud, .9 if muddy else .2 + .5 * np.clip((broad - 40) / 60, 0, 1) if runs else .7) * (1 - stones)  # held behind a lock it has a colour one knows it by
            flour = _flour(colour) * (float(np.clip((broad - 10) / 8, 0, 1)) * (not muddy) if runs else 1)  # (a river between such lakes too, where it is broad enough to be seen without its banks: the Aare at Interlaken)
            trust += (1 - trust) * flour
            colour = clear * (1 - trust) + colour * trust if muddy else _believed(colour, clear, trust, broad)
            colour = colour + flour * np.array(SKIN)  # (its mirrored sky was taken off with the infrared already, and it is too bright to have been much)
            if runs and flour > .5:
                colour = _eyes(colour)
        back, takes = optics(colour if colour is not None else clear)
        if runs:  # it carries leaves' brown and grit too fine to see, which dim the bed before they show themselves
            takes = [round(v + .11, 4) for v in takes]
            if colour is not None and flour > .5:  # nobody sees the floor of a glacier's river past two meters
                takes = [max(v, .6) for v in takes]
            if muddy:  # behind a lock or a dam mud hangs in it: a white disc is lost from sight about a metre down
                takes = [round(max(v, .9 * v / min(takes)), 4) for v in takes]
        area, still = sum(q["poly"].area for q in qs), 1.0
        if qs[0].get("hot"):  # clear to the bottom, and it wells up smooth
            back, takes, still = geysers.BACK, geysers.TAKES, .5
        if all(q["id"].startswith("told/") and q["poly"].buffer(-10).is_empty for q in qs):  # a canal or tank in a garden, too narrow for any satellite: grey-green, its floor just to be seen where one looks steeply in, and out of the wind between its kerbs
            back, takes, still = [.108, .122, .086], [3.6, 3.2, 4.1], .02
        meta.append(dict(name=max(qs, key=lambda q: q["poly"].area)["name"], kind="river" if runs else qs[0]["kind"], level=None if level is None else round(level, 2), area=round(area),
                         back=back, takes=takes, fetch=round(min(math.sqrt(area) / 1000, 12) * (1 if runs else _air(w, qs[0]["poly"])) * still, 4)))
        if qs[0].get("hot"):
            meta[-1]["hot"] = True
        if qs[0].get("ice") is not None:
            meta[-1]["ice"] = round(qs[0]["ice"], 2)
        for r, sl, m in mine:
            whose[r][sl][m] = len(meta)
        if len(meta) >= 250:
            break
    # Water the scan found past what the map draws, at some level of its own: it has its neighbour's look. Left out, it is a wet bed with nothing in it.
    for r in (0, 1):
        if whose[r] is None or not whose[r].any():
            continue
        g, left = w.grids[r], wets[r] & (whose[r] == 0)
        near = whose[r][tuple(ndimage.distance_transform_edt(whose[r] == 0, return_distances=False, return_indices=True))]
        for s, v in features.shapes(ndimage.binary_dilation(ndimage.binary_opening(left), iterations=3 if r == 0 else 1).astype(np.uint8), mask=None, transform=Affine(g.cell, 0, g.cx - g.half, 0, g.cell, g.cz - g.half)):
            p = shapely.geometry.shape(s).simplify(g.cell * 1.1)
            if not v or p.is_empty:
                continue
            q = p.representative_point()
            body = int(near[int(np.clip((q.y - g.cz + g.half) / g.cell, 0, g.n - 1)), int(np.clip((q.x - g.cx + g.half) / g.cell, 0, g.n - 1))]) - 1
            if r:
                p = p.difference(boxes[0])
            for part in getattr(p, "geoms", [p]):
                if body < len(meta):
                    lay(part, r, None, body)
    doc: dict = dict(bodies=meta, wind=round(U10, 1))
    if pos:
        doc.update(position=out.bin("w_pos", np.vstack(pos).astype(np.float32)), index=out.bin("w_idx", np.vstack(idx).astype(np.uint32)), body=out.bin("w_body", np.concatenate(who)))
    if w.data.get("ocean"):
        c, tide = None, stirred(w)
        for r in (1, 2):
            if seas[r] is not None and seas[r].any():
                far = ndimage.distance_transform_edt(seas[r]) * w.grids[r].cell
                c = _seen(w, r, far > min(400, far.max() * .5))
                if c is not None:
                    break
        back, takes = ocean(c, w.data.get("tidal_share", 0) > .4, tide) if c is not None else optics(CLEAR["sea"])
        if inlet(w):
            back, takes = INLET
        if c is not None and tide:
            w.note("the sea's colour", "inferred", "", f"grey-green with silt: a tide of about {tide:g} m runs over a flat, soft shore here, and stirs it up twice a day")
        doc["sea"] = dict(level=round(-w.origin_elevation, 2), back=back, takes=takes, **_open_sea(w))
        doc["sea"]["surf"] = waves(w, doc["sea"], out)
        if w.data.get("sea_ice") is not None:
            doc["sea"]["ice"] = round(w.data["sea_ice"], 2)
    # one map a ring: flow east, flow south (128 is still), metres in from the shore, and how it breaks: see below
    maps = []
    for r, g in enumerate(w.grids):
        both = w.data["wet"].get(r)
        if both is None:
            maps.append(None)
            continue
        d = ndimage.distance_transform_edt(both) * g.cell - g.cell * .5
        dl = ndimage.distance_transform_edt(~both) * g.cell
        keep = dl < max(6, g.cell * 1.6)
        if r == 0 and doc.get("sea") and seas[r] is not None and seas[r].any():  # as far up as a wave runs
            keep |= (dl < 45) & (w.ground[r] + _curve(g) + w.origin_elevation < .6 + 1.1 * doc["sea"]["swell"]) & _spread(seas[r], both)
        b = np.where(both, 1 + 254 * np.sqrt(np.clip(d, 0, FAR) / FAR), np.where(keep, 1, 0))
        M = np.zeros((g.n, g.n, 4), np.uint8)
        M[..., :2] = 128
        if r < 2:
            fx, fz = w.data["water_flow"][r]
            s = np.hypot(fx, fz)
            m = s > 0
            if m.any():
                depth = np.maximum(levels[r] - w.ground[r], .05)
                # over a shoal it runs hardly slower than beside it: the river's own depth there drives it, not that of the one stone
                depth = np.maximum(depth, .7 * ndimage.gaussian_filter(np.where(m, depth, 0), 6 / g.cell) / np.maximum(ndimage.gaussian_filter(m.astype(float), 6 / g.cell), .05))
                # as fast as its fall and depth let it run (Manning), over a bed that is rougher the steeper it is (Jarrett 1984)
                k = 9 if g.cell < 4 else 2.5  # a step in the survey is no rapid
                fall = np.clip(ndimage.gaussian_filter(np.where(m, s, 0), k) / np.maximum(ndimage.gaussian_filter(m.astype(float), k), .05), 2e-5, .12)
                rough = np.clip(.32 * fall ** .38 * depth ** -.16, .032, .25)
                v = np.clip(depth ** (2 / 3) * np.sqrt(fall) / rough, .05, 4)
                # evenly from place to place: what the viewer carries along a ragged stream is torn to swirls
                k = 4 if g.cell < 4 else 1
                e = [_spread(q / np.maximum(s, 1e-9) * v, m) for q in (fx, fz)]
                u = np.stack([ndimage.gaussian_filter(q, k) for q in e], -1)
                # and more so out on a broad river, where a stone or a shoal would wind it up into rings
                whole, stones = _whole(m, g.cell)
                off = ndimage.distance_transform_edt(whole) * g.cell
                if off.max() > 10:
                    u += np.clip((off - 8) / 12, 0, 1)[..., None] * (np.stack([ndimage.gaussian_filter(q, 10 / g.cell) for q in e], -1) - u)
                u *= np.clip(2 - ndimage.distance_transform_edt(~m) * g.cell / 12, 0, 1)[..., None]  # and not on into what stands still beside it
                M[..., :2] = np.where((both | keep)[..., None], np.clip(128 + u * 31, 1, 255), 128)
                # The first quarter says how far the bed is felt. A river leaves lying what stones it cannot roll, and those are about
                # twelve times as large against its depth as it is steep (Shields): one that falls two metres in a kilometre slides by
                # smooth however quick it is, and one that falls ten stands up over every stone and breaks, more at its riffles than
                # in its pools. The rest is white of itself: a bed so steep that the water tumbles from stone to stone.
                uneven = _along(ndimage.gaussian_filter(np.random.default_rng(5).normal(size=m.shape), max(6 / g.cell, 1)), u, g.cell)
                felt = np.clip((fall * np.clip(1 + .6 * uneven / uneven.std(), .3, 2.2) - .002) / .014, 0, 1)
                felt = ndimage.gaussian_filter(_spread(felt, m), k)
                M[..., 3] = np.where(m, np.maximum(felt * 63, np.where(fall > .045, 64 + np.clip((fall - .045) / .05, 0, .8) * 191, 0)), 0)
                # And a great river that comes down so breaks over every ledge of its bed, in white lines that lie across it.
                power = np.clip((ndimage.gaussian_filter(np.where(m, fall * np.minimum(depth, 4), 0), 80 / g.cell) / np.maximum(ndimage.gaussian_filter(m.astype(float), 80 / g.cell), .05) - .010) / .02, 0, 1) * (off > 0) * np.clip((off.max() - 15) / 25, 0, 1)
                power = np.maximum(power, falls.above(w, r) * (off > 0))
                if power.any():
                    M[..., 3] = np.maximum(M[..., 3], np.where(m & (power > .05), 64 + _ledges(u, g.cell) * power * 170, 0))
                if g.cell < 4 and stones:
                    M[..., 3] = np.maximum(M[..., 3], np.where(m, (t := _wakes(stones, u, g.cell)) * 191 + 64 * (t > .02), 0))
            for f in w.data.get("falls") or []:  # where a fall comes down the pool is white, and it streams away from there
                x, z = g.centres()
                far = np.hypot(x - f["foot"][0], z - f["foot"][2]) - f["wide"] * .4
                # (what lands has dug the pool deep: it lies level and dark, and its bed is not felt)
                if levels[r] is not None:
                    M[..., 3] = M[..., 3] * (1 - np.clip(1.5 - far / (8 + .22 * f["high"]), 0, 1) * (np.abs(levels[r] - f["foot"][1]) < 4))
                t = np.clip(1 - far / (3 + .10 * f["high"]), 0, 1) ** 1.3 * .9
                # past the white the water still heaves and carries rags of foam, less and less the farther it has come
                t = np.maximum(t, .3 * np.exp(-np.maximum(far, 0) / (5 + .4 * f["high"]))) * both
                M[..., 3] = np.maximum(M[..., 3], np.where(t > .01, 64 + t * 191, 0))
        M[..., 2] = np.where(both | keep, np.clip(b, 1, 255), 0)
        maps.append(dict(file=out.bin(f"w_map{r}", np.moveaxis(M, -1, 0)), n=g.n))
        if doc.get("sea") and r < 3:  # one sheet of water to a place: which of it is the sea's, and which a river's or a lake's
            own, other = seas[r] is not None and seas[r].any(), wets[r] is not None and wets[r].any()
            maps[-1]["sea"] = out.bin(f"w_sea{r}", (_spread(seas[r], both) * 255).astype(np.uint8)) if own and other else int(own or not other)
    doc["maps"], doc["reach"] = maps, FAR
    if w.data.get("held") and (v := (w.data.get("views") or [None])[0]) and "x" in v and (high := _rises(w, v["x"], v["z"])) > .1:
        doc["over"] = high
    over = w.data.get("falls") or []
    if over:
        n, V, T = 0, [], []
        for f in over:
            rock = [q[0][np.hypot(q[0][:, 0] - f["foot"][0], q[0][:, 2] - f["foot"][2]) < 60 + f["wide"]] for q in w.data.get("cliffs") or []]
            V.append(falls.stand_clear(f["verts"], f["way"], np.vstack(rock)) if rock and sum(map(len, rock)) else f["verts"])
            T.append(f["tris"] + n)
            n += len(f["verts"])
        V = falls.whole(over, V)
        # what one sees in a great river's lip is metres of its own water: green at Niagara, tan where it brings red earth down (Iguazu)
        lip = max((m for m in meta if m["kind"] == "river"), key=lambda m: m["area"], default=None)
        silt = round(float(np.clip((lip["back"][0] / max(lip["back"][1], 1e-4) - .55) / .3, 0, 1)), 2) if lip and any(f.get("heart") is not None for f in over) else 0
        doc["falls"] = dict(full=round(float(w.data.get("fullness", 1)), 2), **({"silt": silt} if silt else {}), verts=out.bin("w_falls", np.vstack(V).astype(np.float32)), index=out.bin("w_falls_i", np.vstack(T).astype(np.uint32)),
                            each=[dict(name=f["name"], foot=f["foot"], way=f["way"], high=round(f["high"], 1), wide=round(f["wide"], 1), n=len(f["verts"]), run=round(f.get("run", 0), 2), flow=round(f.get("flow", 1), 2), **({"heart": f["heart"]} if f.get("heart") else {})) for f in over])
    return doc
