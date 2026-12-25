"""Cliffs that somebody has drawn on the map.

A survey from orbit has a point every thirty metres and lays a slope of forty degrees where Meteora has a wall. The map often knows better: the
brink of a cliff is drawn there as a line and a bare rock by its outline, traced from pictures a hundred times as sharp. What the survey does know
is how high the ground lies a little way off, on either side. So beside such a line the ground is laid anew from what lies further off, each side
from its own, as if the line were a cut in the sheet, and what is left between the two is the wall. Where the survey sees no drop, a line on the map
changes nothing, and no height is made up but that of towers too slender for it (`towers`)."""

from __future__ import annotations

import numpy as np
from scipy import sparse
from . import nd as ndimage
from scipy.sparse import linalg
from shapely.geometry import Point
from shapely.ops import unary_union

from . import surface
from .blocks import chaos
from .facets import AXES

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
        # an outcrop on a hillside is high over the ground below it and no higher than the ground above: what counts is how far it stands out of the slope
        v, u = (q * 1.0 - q[me].mean() for q in np.indices(me.shape))
        flat = np.stack([u, v, np.ones(me.shape)], -1)
        slope = flat @ np.linalg.lstsq(flat[about], h[big][about].astype(float), rcond=None)[0]
        seen = min(seen, float(np.median((h[big] - slope)[me]) - np.quantile((h[big] - slope)[about], .25)))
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


FINGER = (15.0, 40.0)  # metres from one cleft to the next, along a wall of cemented rubble
SLOT = 34.0  # metres from one joint that has opened to the next, in a great wall of level beds
GREAT = (45.0, 75.0)
WALL = (28.0, 42.0)  # metres of drop within `REACH`, from which on and by which a wall has them wholly
REACH = 20.0
GROWN = (1.15, 1.6)  # how steep it is at its steepest, below which woods stand on it and hide what the rock does, and from which on it is bare


def fingers(h: np.ndarray, cell: float, x: np.ndarray, z: np.ndarray, keep: np.ndarray | None = None, level: bool = False) -> np.ndarray:
    """The heights with clefts in the walls, for cemented rubble (`cliffs.WASHED`). Such a rock has no beds, only a few joints from its top to its foot, and the rain has opened each into a cleft with rounded shoulders: Meteora and Montserrat are organ pipes. A survey from orbit bridges them all. Each spot takes the height that lies so far down the
    fall line of it, so foot and top stay where they were and a cleft runs from one to the other. None is cut from under what is built (`keep`).
    `level`: the rock lies in level beds. A great wall of it parts along upright joints too, but fewer, and each is a slot between flat faces with a sharp edge on either side."""
    k = 2 * int(round(REACH / cell)) + 1
    f = ndimage.gaussian_filter(h, max(.7, 2 / cell))
    much = np.interp(ndimage.maximum_filter(f, k) - ndimage.minimum_filter(f, k), GREAT if level else WALL, (0, 1))
    gz, gx = np.gradient(f, cell)
    much = much * np.interp(ndimage.maximum_filter(np.hypot(gx, gz), k), GROWN, (0, 1))
    if not much.any():
        return h
    broad = ndimage.gaussian_filter(h, 9 / cell)
    gz, gx = np.gradient(broad, cell)
    s = np.maximum(np.hypot(gx, gz), 1e-3)
    much = ndimage.gaussian_filter(much, 5 / cell) * np.clip(s / .5 - .3, 0, 1)
    nx, nz = -gx / s, -gz / s
    # a needle is not cut through: at most a third of the way to its middle
    high = ndimage.distance_transform_edt(h > ndimage.gaussian_filter(h, 45 / cell)) * cell
    room = .4 * ndimage.gaussian_filter(ndimage.maximum_filter(high, k), 8 / cell)
    if keep is not None and keep.any():
        room = np.minimum(room, .6 * np.maximum(ndimage.distance_transform_edt(~keep) * cell - 4, 0))
    back, all_ = np.zeros(h.shape), np.zeros(h.shape)
    for n, a in enumerate(AXES):
        w = np.clip(np.abs(-nz * a[0] + nx * a[1]) - .6, 0, 1) ** 6
        u = x * a[0] + z * a[1]
        u = u + 2.5 * np.sin(h / 23 + n) + .04 * h * (n - 1)  # (none is ruled, and none quite upright)
        back += w * (_slots(u, h, 60 + n) if level else _cusps(u, 90 + n))
        all_ += w
    back = np.minimum(back / np.maximum(all_, 1e-9), room) * much
    r, c = np.indices(h.shape, np.float32)
    out = ndimage.map_coordinates(h, (r + nz * back / cell, c + nx * back / cell), order=1, mode="nearest")
    if level:
        return out.astype(np.float32)
    worn = np.minimum(out, ndimage.gaussian_filter(out, 3.5 / cell))  # (and no brink of it is sharp)
    return (out + (worn - out) * .7 * np.clip(much * 2, 0, 1) * np.clip(room / 4, 0, 1)).astype(np.float32)


def _slots(u: np.ndarray, y: np.ndarray, salt: int) -> np.ndarray:
    """How deep a wall of level beds is cut at each place along it: one slot to a stretch of some thirty metres, or none, 2 to 11 m deep and half as wide, and between two of them the faces stand out by turns."""
    out = np.zeros(u.shape)
    for size, deep, many, k0 in ((SLOT, 11., .8, 0), (SLOT / 2.6, 3.5, .6, 5)):
        i = np.floor(u / size).astype(np.int64)
        for k in (i - 1, i, i + 1):
            r = lambda n: chaos(k * 7 + n, salt + k0)
            a = np.abs(u - (k + .5 + .7 * (r(1) - .5)) * size)
            d = deep * (.2 + .8 * r(2) ** 1.4)
            wide = d * (.35 + .3 * r(3)) + 1.2
            out = np.maximum(out, np.where(r(4) < many, d * np.clip(1.25 * (1 - a / wide), 0, 1), 0))
        out += .22 * deep * chaos(i, salt + k0 + 3)  # (each face stands a little out or in of its neighbour)
    return out


def _cusps(u: np.ndarray, salt: int) -> np.ndarray:
    """How deep it lies along a wall whose joints come every `FINGER` metres: half as deep as two of them are apart where one opens, and nothing half way between."""
    size = sum(FINGER) / 2
    i = np.floor(u / size).astype(np.int64)
    at = lambda j: (j + .5 + .42 * (2 * chaos(j, salt) - 1)) * size
    near = [at(i + j) for j in (-1, 0, 1, 2)]
    out = np.zeros(u.shape)
    for j in range(3):
        a, b = near[j], near[j + 1]
        on = (u >= a) & (u < b)
        wide = b - a
        for end, m in ((u - a, i + j - 1), (b - u, i + j)):
            t = np.clip(2 * end / wide, 0, 1)
            deep = .5 * wide * (.35 + .65 * chaos(m, salt + 7))  # (a cleft is as deep seen from one side as from the other, or nearly)
            out = np.where(on & (t < 1), np.maximum(out, deep * (1 - np.sqrt(np.clip(1 - (1 - t) ** 2, 0, 1)))), out)
    return out


def built(w, g) -> np.ndarray:
    """Cells that carry something: houses, roads and paths, land that was told, and where somebody stands."""
    half = g.half + 40
    on = [(q.geom.buffer(1 if k == "building" else 2), 1) for scope in ("near", "mid") for k in ("building", "segment") for q in w.data.get(scope, {}).get(k, []) if not q.geom.is_empty
          and q.geom.bounds[0] < g.cx + half and q.geom.bounds[2] > g.cx - half and q.geom.bounds[1] < g.cz + half and q.geom.bounds[3] > g.cz - half]
    out = surface.rasterize([*on, (Point(0, 0).buffer(9), 1)], g) > 0
    land = told(w, g)
    return out if land is None else out | land


def domed(h: np.ndarray, cell: float, x: np.ndarray, z: np.ndarray, horns: list) -> np.ndarray:
    """A summit that a coarse survey lost is put back as a horn (summits.py), and in most rock it is one. Cemented rubble weathers round: it stands as a pillar with walls that are nearly upright
    and a head like a loaf, as high and as broad at its foot as the horn was."""
    out = h
    for hx, hz, wide in horns:
        far = np.hypot(x - hx, z - hz)
        about = (far < .85 * wide) & (far > .5 * wide)
        if about.sum() < 12 or not (far < 2 * cell).any():
            continue
        foot, top = float(np.percentile(h[about], 88)), float(h[far < max(.15 * wide, 2 * cell)].max())
        if top - foot < 15:
            continue
        t = np.clip((h - foot) / (top - foot), 0, 1)
        loaf = foot + (top - foot) * (1 - (1 - t) ** 2.2) ** .75
        out = np.where((far < wide) & (h > foot), h + (loaf - h) * np.clip((wide - far) / (.12 * wide), 0, 1), out)
    return out.astype(np.float32)
