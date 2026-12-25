"""The dry stone walls of a hillside cut into terraces, stood up where a fine survey shows each step.

A survey of one-metre cells draws a wall as a short steep slope. Its line, its foot and its top can all be read off that slope to well within a
cell, so the wall is put back there upright and the ground on both sides is levelled up to it. Nothing moves further than the survey's own blur."""

from __future__ import annotations

import math

import numpy as np
import shapely
from . import nd as ndimage
from scipy.spatial import cKDTree

from . import embank, squares, surface
from .fences import _paved

OUT, SPLIT, BACK = .7, .4, 1.4  # metres: the face before the middle of the slope, the last high cell behind it, and how far the top reaches back
LEAST, MOST, SHORT, GAP, PIECE = .6, 6.5, 8.0, 14.0, 30.0  # metres: the lowest step that is a wall, the highest, the shortest, a gap in one, and the length of one piece of it
HOLDS, BARE = .6, .3  # of its height the step a wall must still find in the ground, and how many metres it may stand over what lies behind it
SWELL = 6.  # and so far out before it lies what the survey smeared of the bank
BEHIND = .62  # metres behind the line of a wall between two pavings where the ground is high
HIGH = 7.0  # metres: the highest step from one paving to another that the map's wall holds up
TALL = 2.0, 2.6  # metres: as high as people stack loose stones as a rule, and at the most; the rest of the step is earth above and below


def crests(h: np.ndarray, cell: float, strong: np.ndarray, land: np.ndarray) -> dict | None:
    """Points along the steepest line of every step: cell row and column `at`, the way down `d`, heights of `foot`, `top` and the point itself, `mid`, and which are `sure`."""
    s = ndimage.gaussian_filter(h, .6 / cell)
    gy, gx = np.gradient(s, cell)
    steep = np.hypot(gx, gy)
    b = ndimage.gaussian_filter(steep, 6 / cell)
    r, c = np.nonzero(land & (steep > .4) & (steep > .9 * b))
    if not len(r):
        return None
    d = -np.column_stack([gy[r, c], gx[r, c]]) / steep[r, c][:, None]
    look = lambda f, t: ndimage.map_coordinates(f, [r + d[:, 0] * t / cell, c + d[:, 1] * t / cell], order=1, mode="nearest")
    m, a, z = steep[r, c], look(steep, -cell), look(steep, cell)
    ok = (m >= a) & (m > z)
    r, c, d, m, a, z = r[ok], c[ok], d[ok], m[ok], a[ok], z[ok]
    off = np.clip((z - a) / np.maximum(2 * (2 * m - a - z), 1e-6), -.5, .5)  # the crest lies between cells
    r, c = r + d[:, 0] * off, c + d[:, 1] * off
    ends = []
    for way in (1, -1):  # the step ends where the ground is little more than two thirds as steep as at its middle
        y, on = look(h, 0.0), np.ones(len(r), bool)
        for t in np.arange(.5, 3.01, .5):
            q = look(h, way * t)
            on &= np.abs(q - y) > .5 * m * .7
            y = np.where(on, q, y)
        ends.append(y)
    foot, top = ends
    near = ndimage.maximum_filter(strong, 3)[np.clip(np.round(r).astype(int), 0, h.shape[0] - 1), np.clip(np.round(c).astype(int), 0, h.shape[1] - 1)]
    keep = top - foot > .35
    return dict(at=np.column_stack([r, c])[keep], d=d[keep], foot=foot[keep], top=top[keep], mid=look(h, 0.0)[keep], sure=near[keep])


def chains(p: dict, cell: float) -> list[np.ndarray]:
    """The points strung into lines, each with its downhill side on the same hand."""
    at, d, n = p["at"], p["d"], len(p["at"])
    along = np.column_stack([-d[:, 1], d[:, 0]])
    q = cKDTree(at).query_pairs(2.3, output_type="ndarray")
    if not len(q):
        return []
    q = np.vstack([q, q[:, ::-1]])
    e = at[q[:, 1]] - at[q[:, 0]]
    L = np.hypot(*e.T)
    ahead = np.einsum("ij,ij->i", e, along[q[:, 0]]) / L
    alike = np.einsum("ij,ij->i", d[q[:, 0]], d[q[:, 1]])
    ok = (ahead > .75) & (alike > .7) & (np.abs(p["mid"][q[:, 0]] - p["mid"][q[:, 1]]) < .8)
    q, cost = q[ok], (L / np.maximum(ahead, .1) ** 3 - alike)[ok]
    after, before = np.full(n, -1), np.full(n, -1)
    for a, b in q[np.argsort(cost, kind="stable")]:
        if after[a] < 0 and before[b] < 0:
            after[a], before[b] = b, a
    out, used = [], np.zeros(n, bool)
    for i in [*np.nonzero(before < 0)[0], *range(n)]:
        if used[i]:
            continue
        one = []
        while i >= 0 and not used[i]:
            used[i] = True
            one.append(i)
            i = after[i]
        if len(one) > 3:
            out.append(np.array(one))
    out = _joined(p, out, cell)
    return [q for q in out if p["sure"][q].mean() > .2 and np.hypot(*np.diff(at[q], axis=0).T).sum() * cell >= SHORT]


def _joined(p: dict, runs: list[np.ndarray], cell: float) -> list[np.ndarray]:
    """Runs that go on, in line and at the same height, after a gap no longer than a fallen stretch or a bush."""
    if len(runs) < 2:
        return runs
    at, first, last = p["at"], np.array([q[0] for q in runs]), np.array([q[-1] for q in runs])
    way = lambda q, end: (at[q[-1]] - at[q[max(-6, -len(q))]]) if end else (at[q[min(5, len(q) - 1)]] - at[q[0]])
    go, come = (np.array([v / max(np.hypot(*v), 1e-6) for v in (way(q, end) for q in runs)]) for end in (1, 0))
    pairs = []
    for i, near in enumerate(cKDTree(at[first]).query_ball_point(at[last], GAP / cell)):
        for j in near:
            e = at[first[j]] - at[last[i]]
            L = float(np.hypot(*e))
            if i != j and L > 0 and min(e @ go[i], e @ come[j]) > .87 * L and abs(p["mid"][last[i]] - p["mid"][first[j]]) < 1.5:
                pairs.append((L, i, j))
    after, before = {}, {}
    for _, i, j in sorted(pairs):
        if i not in after and j not in before:
            after[i], before[j] = j, i
    out, used = [], set()
    for i in [*(k for k in range(len(runs)) if k not in before), *range(len(runs))]:
        one = []
        while i is not None and i not in used:
            used.add(i)
            one.append(runs[i])
            i = after.get(i)
        if one:
            out.append(np.concatenate(one))
    return out


def lay(w) -> None:
    """Find the walls, level the near ground to them, and leave them in w.data["drywalls"] as (n, 7): x, z, the way down,
    foot, top, and how much of a wall it is there, since it dies into the hill at both ends."""
    w.data["drywalls"] = []
    if w.data.get("terraces") is None:
        return
    g, h, (strong, land) = w.grids[0], w.ground[0], w.data["terraces"]
    near = w.data["near"]
    kept = [(f.geom.buffer(1.5), 1) for f in near.get("building", [])] + [(f.geom.buffer(surface.width_of(f) / 2 + .5), 1) for f in near.get("segment", []) if f.props.get("subtype") == "road"]
    free = land & (surface.rasterize(kept, g) == 0) if kept else land
    p = crests(surface.combed(h, g.cell), g.cell, strong & free, free)
    if p is None:
        return
    X, Z = g.centres()
    x0, z0 = float(X.flat[0]), float(Z.flat[0])
    walls, rng = [], np.random.default_rng(17)
    for one in chains(p, g.cell):
        v = np.column_stack([x0 + p["at"][one, 1] * g.cell, z0 + p["at"][one, 0] * g.cell, p["d"][one, 1], p["d"][one, 0], p["foot"][one], p["top"][one]])
        v[:, 4:] = ndimage.median_filter(v[:, 4:], (9, 1), mode="nearest")
        v = ndimage.gaussian_filter1d(v, 1.5, axis=0, mode="nearest")
        s = np.r_[0, np.cumsum(np.hypot(*np.diff(v[:, :2], axis=0).T))]
        t = np.linspace(0, s[-1], max(2, round(s[-1] / 1.5)) + 1)
        v = np.column_stack([np.interp(t, s, q) for q in v.T])
        v[:, 2:4] /= np.maximum(np.hypot(v[:, 2], v[:, 3]), 1e-6)[:, None]
        if LEAST <= np.median(v[:, 5] - v[:, 4]) <= MOST:
            wave = np.interp(t, np.arange(0, s[-1] + 24, 12.), rng.uniform(-1, 1, len(np.arange(0, s[-1] + 24, 12.))))  # (built by many hands, and mended by more)
            over = np.maximum(v[:, 5] - v[:, 4] - TALL[0] - wave * (TALL[1] - TALL[0]), 0) / 2
            v[:, 4] += over
            v[:, 5] -= over
            end = np.sqrt(np.clip(np.minimum(t, s[-1] - t) / 3, 0, 1))  # an end has come down, and runs out within a few steps
            walls.append(np.column_stack([v, end]))
    if not walls:
        return
    V = np.vstack(walls)
    dist, i = cKDTree(V[:, :2]).query(np.column_stack([X.ravel(), Z.ravel()]), distance_upper_bound=2.6)
    m = np.isfinite(dist)
    c, v = np.nonzero(m)[0], V[i[m]]
    e = np.column_stack([X.ravel()[c], Z.ravel()[c]]) - v[:, :2]
    u, side = (e * v[:, 2:4]).sum(1), np.abs(e[:, 0] * v[:, 3] - e[:, 1] * v[:, 2])
    r = (v[:, 5] - v[:, 4]) / 2
    was = h.ravel()[c]
    # each side is levelled as far as the slope reached, and no cell by more than half the wall
    to = np.where(u < -SPLIT, np.maximum(was, v[:, 5] - .04), np.minimum(was, v[:, 4]))
    to = np.where((np.abs(u) < 2.2) & (side < 1.2), np.clip(to, was - r - .3, was + r + .3), was)
    out = h.ravel().copy()
    out[c] = was + (to - was) * v[:, 6]
    w.ground[0] = out.reshape(h.shape).astype(h.dtype)
    line = np.zeros(h.size, bool)
    line[c] = (np.abs(u) < 1.6) & (side < 1.2)
    w.data["terraces"] = strong & ~line.reshape(h.shape), land
    w.data["drywalls"] = walls
    w.note("terrace walls", "surveyed", "", f"{sum(np.hypot(*np.diff(v[:, :2], axis=0).T).sum() for v in walls) / 1000:.1f} km of them, {np.median(V[:, 5] - V[:, 4]):.1f} m high as a rule: line, foot and top read off the survey's own steps; the stones are invented")


def mapped(w) -> int:
    """Terraces that only the map knows. A survey in cells of thirty metres has one smooth slope where Machu Picchu has fields one above the other; the map
    has the line of each wall. So the ground is cut into steps along those lines: level along a wall, its foot below and its top above what the survey says there."""
    if w.data.get("terraces") is not None:
        return 0  # a fine survey shows them itself
    g, h, near = w.grids[0], w.ground[0], w.data["near"]
    todo = [f for f in near.get("infrastructure", []) if (f.props.get("class") == "retaining_wall" or f.props.get("terrace")) and f.geom.geom_type == "LineString" and f.geom.length > 6]
    if not todo:
        return 0
    if told := w.data.get("told_land"):  # whoever told the land there told its terraces too, with their stairs: the map's line of the same wall stood six metres before them
        told = shapely.union_all(told)
        for f in todo:
            if f.geom.intersection(told).length > .8 * f.geom.length:
                f.props["class"] = "terraced"
        todo = [f for f in todo if f.props.get("class") != "terraced"]
    street = [f.geom.buffer(surface.width_of(f) / 2 + 3) for f in near.get("segment", []) if f.props.get("class") in surface.CARRIAGE]
    street = shapely.STRtree(street) if street else None
    soft = ndimage.gaussian_filter(h.astype(float), 3 / g.cell)
    look = lambda q: ndimage.map_coordinates(soft, [np.asarray(v) for v in g.rc(q[:, 0], q[:, 1])], order=1, mode="nearest")
    walls = []
    for f in todo:
        t = np.linspace(0, f.geom.length, max(4, round(f.geom.length / 1.5)) + 1)
        q = shapely.get_coordinates(shapely.line_interpolate_point(f.geom, t))
        if not all(g.contains(*q[k], 8) for k in (0, len(q) // 2, -1)) or street is not None and len(street.query(f.geom, predicate="intersects")):
            continue
        way = ndimage.gaussian_filter1d(np.gradient(q, axis=0), 1.5, axis=0, mode="nearest")
        way /= np.maximum(np.hypot(*way.T), 1e-6)[:, None]
        down = np.column_stack([-way[:, 1], way[:, 0]])
        fall = (look(q - 4 * down) - look(q + 4 * down)) / 8
        if fall.sum() < 0:
            down, fall = -down, -fall
        if np.median(fall) < .1:  # it runs straight down the hill, or holds up nothing
            continue
        level = ndimage.gaussian_filter1d(look(q), 6, mode="nearest")  # those who built it kept it level, whatever the survey's noise does
        r = np.clip(ndimage.gaussian_filter1d(fall, 6, mode="nearest") * 4.5, .8, 2.4) / 2
        end = np.sqrt(np.clip(np.minimum(t, t[-1] - t) / 2, 0, 1))
        walls.append(np.column_stack([q, down, level - r, level + r, end]))
        f.props["class"] = "terraced"  # (no fence of it as well)
    if not walls:
        return 0
    X, Z = g.centres()
    V, at = np.vstack(walls), np.column_stack([X.ravel(), Z.ravel()])
    dist, i = cKDTree(V[:, :2]).query(at, k=min(16, len(V)), distance_upper_bound=6.0)
    c = np.flatnonzero(np.isfinite(dist[:, 0]))
    d, v = np.maximum(dist[c], .25), V[np.minimum(i[c], len(V) - 1)]
    u = ((at[c][:, None] - v[..., :2]) * v[..., 2:4]).sum(2)
    k = np.where(np.isfinite(dist[c]), d ** -4.0, 0) * np.maximum(v[..., 6], .05)
    to = (np.where(u < -SPLIT, v[..., 5] - .04, v[..., 4]) * k).sum(1) / k.sum(1)
    on = 1 - np.clip((d[:, 0] - 2.5) / 3.5, 0, 1)
    on = on * on * (3 - 2 * on) * v[:, 0, 6]
    out = h.ravel().copy()
    out[c] += ((to - out[c]) * on).astype(out.dtype)
    w.ground[0] = out.reshape(h.shape).astype(h.dtype)
    w.data["drywalls"] = [*(w.data.get("drywalls") or []), *walls]
    w.note("terrace walls", "mapped", "Overture infrastructure", f"{len(walls)} walls that hold up terraces: their lines are the map's; the survey is too coarse to show the steps, so how high each is follows from the slope")
    return len(walls)


def _lies(w, p: np.ndarray) -> np.ndarray:
    """What the ground is at these points."""
    g, k = w.grids[0], w.data["classes"][0]
    r, c = (np.clip((q * (k.shape[0] / g.n)).astype(int), 0, k.shape[0] - 1) for q in g.rc(p[:, 0], p[:, 1]))
    return k[r, c]


def squared(w) -> int:
    """Between two paved levels of a town a wall holds the whole step. The map's line stood with a bank of earth above it, over which the paving of the square lay torn (Colosseum):
    the ground behind is brought level with what lies past that bank, and is paved as that is. Gives how many walls."""
    if not w.data.get("drywalls") or not w.data.get("classes"):
        return 0
    g, h, k = w.grids[0], w.ground[0].copy(), w.data["classes"][0]
    X, Z = g.centres()
    n, f, done = 0, k.shape[0] / g.n, []
    steps, w.data["squared"] = np.arange(1.8, 7.5, .4), []
    for v in w.data["drywalls"]:
        p, d = v[:, :2], v[:, 2:4]
        at = lambda t: ndimage.gaussian_filter1d(w.height(*(p - d * t).T), 1.5, mode="nearest")
        # the paving behind begins where the bank has come to an end
        rise = np.array([at(t) for t in steps])
        ended = np.array([rise[a:a + 4].max(0) - rise[a] < .35 for a in range(len(steps) - 3)])
        steep = np.array([rise[a + 1] - rise[a] for a in range(len(steps) - 3)])  # (what lies level before it is the lower paving, which ran in under the bank)
        ended &= np.arange(len(ended))[:, None] > np.where(steep.max(0) > .25, steep.argmax(0), -1)
        far = np.clip(ndimage.maximum_filter1d(np.where(ended.any(0), steps[ended.argmax(0)], 9.), 3) + .4, 3.4, 9.)
        top = np.where(steps[:, None] <= far + .01, rise, -np.inf).max(0)
        foot = ndimage.gaussian_filter1d(np.min([at(-1.6), at(-2.2), at(-2.8)], 0), 2, mode="nearest")
        stone = [np.isin(_lies(w, p - d * np.broadcast_to(t, len(p))[:, None]), (surface.PAVING, surface.COBBLE)) for t in (far + 1.1, -2)]
        # stretch by stretch, since one wall may pass a garden first and then the square
        holds = ndimage.uniform_filter1d((stone[0] & stone[1] & (far < 7) & (top - foot < HIGH)).astype(float), 5, mode="nearest") > .6
        run, m = ndimage.label(holds)
        holds &= np.r_[0, np.bincount(run, minlength=m + 1)[1:]][run] >= 5
        if not holds.any():
            done.append(v)
            continue
        v, on = v.copy(), ndimage.uniform_filter1d(holds.astype(float), 3, mode="nearest") * holds  # (and it climbs from the one top to the other)
        v[:, 4] += (foot - v[:, 4]) * on
        v[:, 5] += (np.maximum(top, foot + .3) - v[:, 5]) * on
        dist, i = cKDTree(p).query(np.column_stack([X.ravel(), Z.ravel()]), distance_upper_bound=7.2)
        c = np.nonzero(np.isfinite(dist))[0]
        i = i[c]
        e = np.column_stack([X.ravel()[c], Z.ravel()[c]]) - p[i]
        u, side = -(e * d[i]).sum(1), np.abs(e[:, 0] * d[i, 1] - e[:, 1] * d[i, 0])  # u: how far behind the wall
        was, near, back = h.ravel()[c], side < 1.2, far[i]
        # (the slope from the last high cell to the first low one has to end within the wall, whose face stands `OUT` before the line: pale teeth came through it all along its foot)
        to = np.where(u > BEHIND, np.where(u < back, np.maximum(was, v[i, 5] - .04), was), was + (v[i, 4] - was) * np.clip((u + 2.8) / 1.4, 0, 1))
        # (and what of the bank the survey smeared out over the paving below it: that lay as a long low swell before the wall)
        out = ndimage.gaussian_filter1d(at(-SWELL), 2, mode="nearest")
        flat = np.isin(_lies(w, p + d * SWELL), (surface.PAVING, surface.COBBLE, surface.ASPHALT)) & (np.abs(out - v[:, 4]) < .5)
        line = v[i, 4] + (out - v[:, 4])[i] * np.clip(-u / SWELL, 0, 1)
        to = np.where((u < 0) & (u > -SWELL) & flat[i] & (to - line < .6), np.minimum(to, line + .02), to)
        h.reshape(-1)[c] = np.where(near, was + (to - was) * v[i, 6] * on[i], was)
        for a, b in zip(np.flatnonzero(np.diff(np.r_[0, holds]) > 0), np.flatnonzero(np.diff(np.r_[holds, 0]) < 0) + 1):
            squares.mend(w, shapely.Polygon(np.vstack([p[a:b] - (far[a:b] + .3)[:, None] * d[a:b], (p[a:b] - 1.5 * d[a:b])[::-1]])).buffer(0))
            w.data["squared"].append(np.vstack([p[a:b] - (far[a:b] + .8)[:, None] * d[a:b], (p[a:b] + np.where(flat[a:b], SWELL + .5, 1.8)[:, None] * d[a:b])[::-1]]))
        far = p - d * (far + 1.1)[:, None]
        lies, floor = _lies(w, far), np.unique(c[near & (u > 0) & (u < back) & holds[i]])  # what was a bank is the square's own floor
        for a, b in ((a, b) for a in range(round(f)) for b in range(round(f))):
            q = floor // g.n * round(f) + a, floor % g.n * round(f) + b
            new = lies[cKDTree(far).query(np.column_stack([X.ravel()[floor], Z.ravel()[floor]]))[1]]
            k[q] = np.where(np.isin(new, (surface.PAVING, surface.COBBLE)), new, k[q])
        done.append(v)
        n += 1
    was, w.ground[0], w.data["drywalls"] = w.ground[0], h.astype(w.ground[0].dtype), done
    embank.eased(w, was)
    return n


def settled(w) -> int:
    """Take away what no longer holds anything up. Streets, squares and told floors are levelled after these walls are found, and where one of them took
    the step out of the ground the wall's top was left lying over the paving as a blank lid (Colosseum). Gives how many metres went."""
    left, gone = [], 0.0
    for v in w.data.get("drywalls") or []:
        at = lambda t: w.height(v[:, 0] - v[:, 2] * t, v[:, 1] - v[:, 3] * t)
        behind, below = np.max([at(1.2), at(1.8), at(2.4)], 0), np.min([at(-1.2), at(-1.8)], 0)
        holds = (behind - below > HOLDS * (v[:, 5] - v[:, 4])) & (v[:, 5] - behind < BARE)
        v = v.copy()
        v[:, 5] = np.minimum(v[:, 5], np.maximum(ndimage.gaussian_filter1d(behind, 1.0, mode="nearest") + .06, v[:, 4] + .3))  # its top lies level with what it holds
        n = 5 if len(v) > 5 else 1
        holds = ndimage.median_filter(holds.astype(np.float32), n, mode="nearest") > .5  # (one hollow behind a wall does not break it)
        if holds.all():
            left.append(v)
            continue
        cut = np.r_[0, np.nonzero(np.diff(holds))[0] + 1, len(v)]
        for a, b in zip(cut, cut[1:]):
            q = v[a:b].copy()
            s = np.r_[0, np.cumsum(np.hypot(*np.diff(q[:, :2], axis=0).T))]
            if not holds[a] or s[-1] < SHORT / 2:
                gone += s[-1]
                continue
            q[:, 6] = np.minimum(q[:, 6], np.sqrt(np.clip(np.minimum(s, s[-1] - s) / 3, 0, 1)))  # it dies into the hill where it ends now
            left.append(q)
    if left or gone:
        w.data["drywalls"] = left
    return round(gone)


def things(w):
    """(outline, tags) of each piece of wall."""
    for v in w.data.get("drywalls") or []:
        n = max(1, round((len(v) - 1) * 1.5 / PIECE))
        cut = np.linspace(0, len(v) - 1, n + 1).round().astype(int)
        for a, b in zip(cut, cut[1:]):
            q = v[a:b + 1]
            shape = shapely.LineString(q[:, :2]).buffer(.6, cap_style="flat")
            if shape.geom_type == "Polygon" and shape.area > .5:
                yield shape, {"line": q, "height": float(np.median(q[:, 5] - q[:, 4])), "behind": _behind(w, q), "paved": _paved(w, q[:, :2] - q[:, 2:4] * 2) or _paved(w, q[:, :2] - q[:, 2:4] * 4.5)}


def _behind(w, q: np.ndarray) -> np.ndarray:
    """How high the ground stands at most where a wall's flagstones end, half the way to the next point on either side: a square's stones lie on that, and came through in flakes."""
    side = np.column_stack([-q[:, 3], q[:, 2]])
    at = [q[:, :2] - q[:, 2:4] * t + side * u for t in (1.5, 1.72) for u in (-.75, -.4, 0, .4, .75)]
    return np.max([w.height(*v.T) for v in at], 0)


def earth(w, line: np.ndarray) -> str | None:
    """The colour of the ground behind a wall, as it is painted there."""
    c, g = w.data["colours"][0], w.grids[0]
    if c is None:
        return None
    p, k = line[len(line) // 2, :2] - 2 * line[len(line) // 2, 2:4], c.shape[0] / g.n
    r, q = (int(np.clip(round(float(v) * k), 1, c.shape[0] - 2)) for v in g.rc(*p))
    q = np.clip(np.median(c[r - 1:r + 2, q - 1:q + 2].reshape(-1, 3), 0), 0, 1)
    return "#" + "".join(f"{round(255 * float(v)):02x}" for v in np.where(q <= .0031308, q * 12.92, 1.055 * q ** (1 / 2.4) - .055))


def raise_wall(j, M, look, rng):
    """An upright face with an uneven top, a row of stones laid along it, and earth behind."""
    from .buildings import ACCENT, BLANK, TRIM
    from .spans import FLAGS
    v = j.tags["line"]
    p, d, on, mid = v[:, :2], v[:, 2:4], v[:, 6], (v[:, 4] + v[:, 5]) / 2
    high = mid + .1 + (v[:, 5] - mid - .1) * on
    top, foot = high + rng.uniform(-.05, .09, len(v)), v[:, 4] - .5
    top[[0, -1]] = high[[0, -1]]  # it meets the next piece
    out = (-.2 + (OUT + .2) * on)[:, None]
    wide = on[:, None]  # and draws back into the hill at its ends
    paved = bool(j.tags.get("paved"))
    split, reach = (1.7, 1.72) if paved else (SPLIT, BACK)  # (before a square the ground is high from `BEHIND` on, and flags lie level to there)
    ends = high + (.03 if paved else -.02)  # (a finger above the square's own stones, with a straight edge to them: at one height with them the two came through each other in teeth)
    if paved and (lies := j.tags.get("behind")) is not None:
        ends = np.where(np.abs(lies - high) < .3, np.maximum(ends, lies + .035), ends)
    top = np.maximum(top, ends) if paved else top
    face, stone, last, back = p + d * out, p + d * (out - .35 * wide), p - d * (.2 + (split - .2) * wide), p - d * (.2 + (reach - .2) * wide)
    P = lambda q, y, i: (float(q[i, 0]), float(y[i]), float(q[i, 1]))
    u = 0.0
    # seen from below, the line runs to the left or to the right
    way = 1 if np.cross(np.append(p[-1] - p[0], 0), np.append(d.mean(0), 0))[2] > 0 else -1
    order = range(len(v) - 1) if way < 0 else range(len(v) - 1, 0, -1)
    for a in order:
        b = a - way
        L = math.hypot(*(face[b] - face[a]))
        if L < .02:
            continue
        n = d[a] + d[b]
        n = n / max(math.hypot(*n), 1e-6)
        q = [P(face, foot, a), P(face, foot, b), P(face, top, b), P(face, top, a)]
        M.face(q, (n[0], 0.0, n[1]), BLANK, [(u, 0.0), (u + L, 0.0), (u + L, 1.0), (u, 1.0)])
        M.face([P(face, top, a), P(face, top, b), P(stone, top, b), P(stone, top, a)], (0.0, 1.0, 0.0), TRIM)
        # earth, or the stones of a square, as far as the ground's last high cell, and from there it goes in under the ground, which has the look of the place
        for near, y, far, z, s, t in ((stone, top, last, ends, 0., .5), (last, ends, back, high - .4, .5, 1.6)):
            M.face([P(near, y, a), P(near, y, b), P(far, z, b), P(far, z, a)], (-n[0], 0.0, -n[1]) if paved and far is back else (0.0, 1.0, 0.0), *((FLAGS, [(u, s), (u + L, s), (u + L, t), (u, t)]) if paved else (ACCENT,)))
        u += L
    return float(top.max()), True, True
