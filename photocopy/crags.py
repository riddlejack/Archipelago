"""Cliffs that somebody has drawn on the map.

A survey from orbit has a point every thirty metres and lays a slope of forty degrees where Meteora has a wall. The map often knows better: the
brink of a cliff is drawn there as a line and a bare rock by its outline, traced from pictures a hundred times as sharp. What the survey does know
is how high the ground lies a little way off, on either side. So beside such a line the ground is laid anew from what lies further off, each side
from its own, as if the line were a cut in the sheet, and what is left between the two is the wall. Where the survey sees no drop, a line on the map
changes nothing, and no height is made up but that of towers too slender for it (`towers`)."""

from __future__ import annotations

import numpy as np
from scipy import ndimage, sparse
from scipy.sparse import linalg
from shapely.ops import unary_union

from . import surface

LEAST = 7.0  # metres of drop, below which a line is a kerb of rock and left to the survey
STEEP = .33  # of the same drop over the ground it is seen on: a wall by a coarse survey is no gentler
BLUR = 5.0  # metres between the survey's points, from which on it can't show a wall by itself
SMALL = 250.0  # square metres of bare rock that such a survey knows something about


def drawn(w, g) -> tuple[np.ndarray, np.ndarray, np.ndarray] | None:
    """Cells on a mapped brink, on the outline of a rock, and inside one."""
    half = g.half + 60
    brink, rock = [], []
    for scope in ("near", "mid"):
        for q in w.data.get(scope, {}).get("land", []):
            kind = q.props.get("class")
            if kind not in ("cliff", "bare_rock", "rock") or q.geom.is_empty:
                continue
            a, b, c, d = q.geom.bounds
            if a > g.cx + half or c < g.cx - half or b > g.cz + half or d < g.cz - half:
                continue
            if q.geom.geom_type in ("Polygon", "MultiPolygon"):
                if q.geom.area >= SMALL:
                    rock.append((q.geom.buffer(0), kind == "cliff"))
            elif kind == "cliff" and q.geom.length > 0:
                brink.append(q.geom)
    if not brink and not rock:
        return None
    tops = [q for q, c in rock if c]
    marked = unary_union(brink + [q.boundary for q in tops]) if brink or tops else None
    # the outline of a rock whose brink is drawn as well is the foot of the same wall
    bare = unary_union([q for q, c in rock if not c]) if any(not c for _, c in rock) else None
    round_ = [q.boundary for q in tops]
    if bare is not None:
        round_.append(bare.boundary.difference(marked.buffer(35)) if marked is not None else bare.boundary)
    def line(gs):
        gs = [(q.buffer(.6 * g.cell), 1) for q in gs if not q.is_empty]
        return surface.rasterize(gs, g) > 0 if gs else np.zeros((g.n, g.n), bool)
    inside = [(q, 1) for q, _ in rock]
    return line(brink), line(round_), surface.rasterize(inside, g) > 0 if inside else np.zeros((g.n, g.n), bool)


def _mean(a: np.ndarray, m: np.ndarray, k: int) -> np.ndarray:
    m = m.astype(np.float32)
    return ndimage.uniform_filter(a * m, k) / np.maximum(ndimage.uniform_filter(m, k), 1e-4)


def told(w, g) -> np.ndarray | None:
    """Cells of land that a place file has shaped: the floor of a gorge that no survey from orbit has seen. A cliff on the map beside it does not fill it."""
    land = [(q, 1) for q in w.data.get("told_land") or [] if not q.is_empty]
    return surface.rasterize(land, g) > 0 if land else None


def towers(h: np.ndarray, native: float, brink: np.ndarray, inside: np.ndarray, cell: float) -> np.ndarray:
    """Metres to add to rocks with a cliff drawn round them that are hardly wider than such a survey can see. It drowns them in the ground about: over Meteora's hundred metres of sheer rock it has
    twenty. How much is missing nobody has measured. A rock that is all cliff is about as high as it is broad, and it gets at most as much again as the survey does see."""
    lift = np.zeros(h.shape, np.float32)
    lab, m = ndimage.label(inside & ~ndimage.binary_dilation(brink) | ndimage.binary_erosion(inside, iterations=2))
    near = ndimage.binary_dilation(brink, iterations=2)
    far = int(np.ceil(1.6 * native / cell))
    for i, box in enumerate(ndimage.find_objects(lab), 1):
        big = tuple(slice(max(q.start - far - 2, 0), q.stop + far + 2) for q in box)
        me = lab[big] == i
        broad = np.sqrt(me.sum()) * cell
        if not .5 * native < broad < 5 * native:
            continue
        rim = ndimage.binary_dilation(me, iterations=2) & ~me
        if near[big][rim].mean() < .5:
            continue
        me = ndimage.binary_dilation(me, iterations=2) & (inside | brink)[big]
        off = ndimage.distance_transform_edt(~me) * cell
        about = (off > .6 * native) & (off < 1.6 * native) & ~inside[big]
        if not about.any():
            continue
        seen = float(np.median(h[big][me]) - np.quantile(h[big][about], .25))
        if seen > .5 * native:
            lift[big][me] = np.maximum(lift[big][me], np.clip(.9 * broad - seen, 0, seen))
    return lift


def stand(h: np.ndarray, native: float, brink: np.ndarray, outline: np.ndarray, inside: np.ndarray, cell: float, still: np.ndarray | None = None) -> tuple[np.ndarray, np.ndarray]:
    """The ground with its mapped cliffs upright, and which cells were laid anew. What is `still` keeps its height."""
    n = max(2, int(round(native / cell)))
    f = ndimage.gaussian_filter(h, .2 * n)
    k = 2 * n + 1
    drop = ndimage.maximum_filter(f, k) - ndimage.minimum_filter(f, k)
    cut = brink & (drop > max(LEAST, 2 * STEEP * native))
    # of a rock on a hillside only the side it falls away from is a wall
    d = _mean(h, inside, k) - _mean(h, ~inside, k)
    cut |= outline & (d > max(.5 * LEAST, .8 * STEEP * native)) & (drop > max(LEAST, 2 * STEEP * native))
    if still is not None:
        cut &= ~still
    lab, m = ndimage.label(cut, np.ones((3, 3)))  # crumbs of a line are no wall
    if not m:
        return h, np.zeros(h.shape, bool)
    cut = (np.bincount(lab.ravel(), minlength=m + 1) * cell > .7 * native)[lab] & cut
    if not cut.any():
        return h, np.zeros(h.shape, bool)
    h = h + towers(h, native, brink, inside, cell) * (1 if still is None else ~still)
    away = ndimage.distance_transform_edt(~cut)
    reach = np.where(inside, 2.2, 1.25) * n
    new = (away < reach) & ~cut
    if still is not None:
        new &= ~still
    new[[0, -1]] = new[:, [0, -1]] = False
    # a survey this coarse mixes top and foot: near a brink the top is as high as the highest it saw close by on the same rock, all of it alike
    high = ndimage.maximum_filter(np.where(inside, h, -np.inf), n | 1)
    high = _mean(np.where(inside, np.maximum(h, high), 0), inside, n | 1)
    aim = np.where(inside, h + np.maximum(high - h, 0) * np.clip(2 - away / n, 0, 1), h)
    pull = .002 + .25 * np.clip(away / reach, 0, 1) ** 4
    at = np.full(h.shape, -1, np.int64)
    at[new] = np.arange(new.sum())
    size = int(new.sum())
    diag, right = pull[new].astype(np.float64), (pull * aim)[new].astype(np.float64)
    rows, cols = [], []
    for dy, dx in ((0, 1), (0, -1), (1, 0), (-1, 0)):
        o, there, known = np.roll(at, (dy, dx), (0, 1)), ~np.roll(cut, (dy, dx), (0, 1)), np.roll(h, (dy, dx), (0, 1))
        me = new & there
        diag[at[me]] += 1
        free = me & (o >= 0)
        rows.append(at[free]), cols.append(o[free])
        rim = me & (o < 0)
        right[at[rim]] += known[rim]
    rows, cols = np.concatenate(rows), np.concatenate(cols)
    s = 1 / np.sqrt(diag)
    A = sparse.identity(size, format="csr") - sparse.csr_matrix((s[rows] * s[cols], (rows, cols)), shape=(size, size))
    u, _ = linalg.cg(A, right * s, x0=h[new] / s, rtol=1e-5, maxiter=400)
    out = h.astype(np.float32).copy()
    out[new] = (u * s).astype(np.float32)
    # the cut itself belongs to the top, or the brink would be two cells back
    top = ndimage.maximum_filter(np.where(cut, -np.inf, out), 3)
    out[cut] = np.where(np.isfinite(top), top, h)[cut]
    # no wall stands on a ruler's edge: it leans back by a tenth
    soft = np.clip(2.5 - away, 0, 1)
    if still is not None:
        soft = np.where(still, 0, soft)
    out += (ndimage.gaussian_filter(out, 1.0) - out) * soft
    return out, new | cut
