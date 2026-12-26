"""The lie of the land finer than its mesh. Ground a mile off is drawn with a point every eight metres and a mountain behind it
with one every thirty, but many surveys know both far better. What they know goes along as pictures of which way the
ground faces and how much sky it sees, so that light falls on gullies and ledges the mesh has no points for.
"""

from __future__ import annotations

import cv2
import numpy as np
from . import nd as ndimage

from . import column, dress, geo, knolls, rills, surface, weathered
from .raster import Grid, fill


def unflown(scan, h: np.ndarray, native: np.ndarray, cell: float, broad: float = 20.0) -> None:
    """Where no beam came back, a scan's ground was drawn as a smooth sheet from one edge of the hole to the other. For a few metres that is right, but past the end of the last flight,
    and in the shadow of a rim, it was a level field a hundred metres over the Grand Canyon's floor, fifteen hectares broad. In a hole that is more than `broad` metres from its edges
    anywhere the ground is the next best survey's, `h`, made to meet the scan round about. What stands on it goes down with it. A survey from orbit (`native`, metres) says less than the sheet does."""
    none = ~(scan.measured | np.isfinite(scan.low))  # (a roof or a wood sent the beam back, and what lies under them is told from round about)
    if not none.any() or not scan.measured.any():
        return
    far, (parts, n) = ndimage.distance_transform_edt(none) * cell, ndimage.label(none)
    holes = np.r_[False, ndimage.maximum(far, parts, np.arange(1, n + 1)) > broad][parts]
    t = np.clip(far / 6, 0, 1).astype(np.float32) * (holes & (native < 12))
    if not (t > 0).any():
        return
    apart = fill(np.where(scan.measured, scan.ground - h, np.nan).astype(np.float32))
    down = ((h + apart - scan.ground) * t).astype(np.float32)
    scan.ground, scan.surface = scan.ground + down, scan.surface + down


def spanned(scan, h: np.ndarray, native: np.ndarray, deep: float = 1.0) -> int:
    """Under the deck of a bridge no beam reaches the ground, and there too the scan's was drawn as a sheet from edge to edge: from the tops of the two banks, so that a hill of five metres
    stood across Washington Street under the Brooklyn-Queens Expressway. The survey's own model, `h`, knows the street that goes through; where it lies well lower, once made to meet the
    scan round about, it is believed. Not under houses, where neither has seen anything. Says of how many points."""
    none = ~scan.measured & (native < 2)
    if not none.any() or not scan.measured.any():
        return 0
    n = h.shape[0] // (k := 16)  # how far the two are apart, a square of ground at a time: at the brink of a wall it is metres, for a step
    sure = ndimage.distance_transform_edt(scan.measured) > 4  # (its last steps before a hole lean up already)
    apart = np.where(sure, scan.ground - h, np.nan)[:n * k, :n * k].reshape(n, k, n, k).swapaxes(1, 2).reshape(n, n, k * k)
    known = np.isfinite(apart).mean(-1) > .1
    if not known.any():
        return 0
    mid = np.full((n, n), np.nan, np.float32)
    mid[known] = np.nanmedian(apart[known], axis=-1)
    at = np.clip((np.arange(h.shape[0]) + .5) / k - .5, 0, n - 1)
    apart = ndimage.map_coordinates(fill(mid), np.meshgrid(at, at, indexing="ij"), order=1).astype(np.float32)
    over = scan.ground - (h + apart)
    t = np.clip((over - .6 * deep) / (.8 * deep), 0, 1) * none * np.clip(1.6 - 4 * ndimage.gaussian_filter(scan.roof, 1.5), 0, 1)
    scan.ground = (scan.ground - over * t).astype(np.float32)  # (its surface is the deck itself, which was seen)
    return int((t > .5).sum())


def ahead(mid: float, look: float | None, h: np.ndarray | None = None, far: float = 0) -> Grid:
    """Where the mountains in the picture are: sixteen kilometres square, most of it past the middle ring. `h` is a quick look at the ground of
    the far ring, `far` half its width: with it the sheet goes to where the peaks stand against the sky, or, for
    whoever looks down into a canyon, to the buttes below: the ring rounds both off to thirty metres."""
    half, step = mid * 2, 32.0
    lean = 0 if look is None else half * .6
    a = np.radians(look or 0)
    x0, z0 = np.sin(a) * lean, -np.cos(a) * lean
    if h is not None:
        n = h.shape[0]
        cell, k = 2 * far / n, int(round(half / far * n))
        x, z = Grid(far, n).centres()
        d = np.maximum(np.hypot(x, z), cell)
        gy, gx = np.gradient(h, cell)
        over = (h - h[n // 2 - 1:n // 2 + 1, n // 2 - 1:n // 2 + 1].mean()) / d  # how high it stands in the picture, or how far below the eye
        # and only what nothing nearer hides counts
        way, order = (np.degrees(np.arctan2(x, -z)) % 360).astype(int).ravel(), np.argsort(d, axis=None)
        order = order[np.argsort(way[order], kind="stable")]
        clear = np.empty(d.size, bool)
        for part in np.split(order, np.flatnonzero(np.diff(way[order])) + 1):
            clear[part] = over.ravel()[part] >= np.maximum.accumulate(over.ravel()[part]) - .004
        much = clear.reshape(d.shape) * np.clip(np.hypot(gx, gy), 0, 1.2) * np.clip(np.maximum(over, -.7 * over) * 10, 0, 1) / (1 + d / half) * (d > mid)
        if look is not None:
            off = np.abs((np.degrees(np.arctan2(x, -z)) - look + 180) % 360 - 180)
            much *= np.clip((60 - off) / 25, 0, 1)
        sums = np.pad(much.cumsum(0).cumsum(1), ((1, 0), (1, 0)))
        got = sums[k:, k:] - sums[:-k, k:] - sums[k:, :-k] + sums[:-k, :-k]
        at = (np.arange(n - k + 1) + k / 2) * cell - far
        got = got - (.12 * much.sum() + 10) * np.hypot(at[None] - x0, at[:, None] - z0) / far  # not for a trifle
        r, c = np.unravel_index(got.argmax(), got.shape)
        x0, z0 = at[c], at[r]
    return Grid(half, 2048, float(round(x0 / step) * step), float(round(z0 / step) * step))


def _seen(h: np.ndarray, cell: float, eye: float = 2.0) -> np.ndarray:
    """What of the ground is seen from its middle, or from the best place within a hundred metres of it: 1 where it is, 0 where something nearer stands before it."""
    n = h.shape[0]
    mid = (n - 1) / 2
    yx = np.arange(n) - mid
    r, a = np.hypot(yx[None], yx[:, None]), np.arctan2(yx[:, None], yx[None])
    at = max(1, round(100 / cell))
    lo, hi = n // 2 - at, n // 2 + at
    top = float(h[lo:hi, lo:hi].max()) + eye
    far, ways = np.arange(1, n * .75), np.linspace(-np.pi, np.pi, 6 * n, endpoint=False)
    line = ndimage.map_coordinates(h, [mid + np.outer(np.sin(ways), far), mid + np.outer(np.cos(ways), far)], order=1, mode="nearest")
    up = (line - top) / (far * cell)
    before = np.maximum.accumulate(np.pad(up, ((0, 0), (2, 0)), constant_values=-9)[:, :-2], axis=1)
    clear = ndimage.maximum_filter((up > before - .004).astype(np.float32), (5, 3), mode=("wrap", "nearest"))
    return ndimage.map_coordinates(clear, [(a + np.pi) / (2 * np.pi) * len(ways), r - 1], order=0, mode="nearest")


def stage(h: np.ndarray | None, near: Grid, mid: float, look: float | None, named=()) -> tuple[float, float]:
    """Where the finer sheet that cliffs are cut from should lie, half as wide as the middle ring and always with the near ring on it: ahead of the lens,
    and shifted to take in the great walls there. `h` is a quick look at the ground of the middle ring.
    What stands in view counts for more than what is behind it, and what somebody gave a name to (`named`, places of summits) for more than a wall without one: from the road into Monument
    Valley a mesa behind one's back has more wall than the three buttes everybody comes for."""
    step = mid / 512
    lean = 0 if look is None else mid * .34
    a = np.radians(look or 0)
    x0, z0 = np.sin(a) * lean, -np.cos(a) * lean
    snap = lambda x, z: (float(round(x / step) * step), float(round(z / step) * step))
    if h is None:
        return snap(x0, z0)
    n = h.shape[0]
    cell = 2 * mid / n
    x, z = Grid(mid, n).centres()
    gy, gx = np.gradient(h, cell)
    s = np.hypot(gx, gy)
    wall = np.clip((s - .9) / .5, 0, 1) * s  # so much face to a cell
    d = np.hypot(x, z)
    if look is not None:
        off = np.abs((np.degrees(np.arctan2(x, -z)) - look + 180) % 360 - 180)
        wall *= .1 + .9 * np.clip((60 - off) / 25, 0, 1)
    wall *= (.25 + .75 * _seen(h, cell)) / (1 + (d / mid) ** 2)
    whole, stands = wall.sum(), []
    for a, b in named:  # (each for as much as its own walls, but none for more than a twentieth of all: a long mesa has a name as well)
        own = float(wall[np.hypot(x - a, z - b) < 350].sum())
        stands.append((a, b, 3 * min(own, .05 * whole)))
    sums = np.pad(wall.cumsum(0).cumsum(1), ((1, 0), (1, 0)))
    k, most, best = n // 2, mid / 2 - near.half, None  # the sheet is half the ring, in cells of h
    for j in range(0, n - k + 1, 2):
        for i in range(0, n - k + 1, 2):
            cx, cz = (i + k / 2) * cell - mid, (j + k / 2) * cell - mid
            if abs(cx - near.cx) > most or abs(cz - near.cz) > most:
                continue
            got = sums[j + k, i + k] - sums[j, i + k] - sums[j + k, i] + sums[j, i]
            got += sum(v for a, b, v in stands if max(abs(a - cx), abs(b - cz)) < mid / 2 - 250)
            score = got - (.12 * whole + 20) * np.hypot(cx - x0, cz - z0) / mid  # not for a trifle
            if best is None or score > best[0]:
                best = score, cx, cz
    return snap(best[1], best[2])


def joined(h: np.ndarray, g: Grid, inner: np.ndarray, q: Grid, reach: float = 100.0) -> np.ndarray:
    """The ground `h` of one square made to meet that of a finer one that lies in it, `inner`, all along its edge. Two surveys, or one that was mended twice, differ by a few metres of height
    or place, which no one sees on a meadow; but where the edge crosses El Capitan the sky stood between the two."""
    x, z = g.centres()
    far = np.maximum(np.abs(x - q.cx), np.abs(z - q.cz)) - q.half
    reach = max(reach, 4 * g.cell)
    at = (far > -3 * g.cell) & (far < reach)
    if not at.any():
        return h
    edge = q.half - q.cell / 2
    a, b = np.clip(x[at], q.cx - edge, q.cx + edge), np.clip(z[at], q.cz - edge, q.cz + edge)
    off = q.sample(inner, a, b) - g.sample(h, a, b)
    t = np.clip(1 - far[at] / reach, 0, 1)
    h = h.copy()
    h[at] += (off * t * t * (3 - 2 * t)).astype(h.dtype)
    return h


def seat(g: Grid, dem, sat, e0: float) -> dict:
    x, z = g.centres()
    return dict(grid=g, ground=(dem.height - e0 - geo.drop(x * x + z * z)).astype(np.float32), native=dem.native, sat=sat)


def crisp(w, ask) -> None:
    """The mountains ahead twice as fine as they are drawn: a gully five kilometres off is two pixels wide, and a point every eight metres smears it over four. The shape is not needed so
    fine, only which way it leans, and `ask` gives the ground of any grid. Where the survey is no finer there is nothing to ask for."""
    a = w.data["ahead"]
    if np.median(a["native"]) > .45 * a["grid"].cell:
        return
    g = a["grid"]
    if (got := ask(Grid(g.half, 2 * g.n, g.cx, g.cz))) is not None:
        a["was"], a["crisp"] = a["ground"], got.height.astype(np.float32)


def _leans(a: dict) -> np.ndarray:
    """Two grey squares one under the other: how far the ground leans to x and to z, twice as fine as the sheet, with all that was done to the sheet since."""
    more = ndimage.zoom(a["ground"] - a["was"], 2, order=1, grid_mode=True, mode="nearest")
    h, cell = a["crisp"] + more, a["grid"].cell / 2
    gy, gx = np.moveaxis(weathered.evenly(np.dstack(np.gradient(h, cell)), h, cell, .5), -1, 0)
    up = 1 / np.sqrt(1 + gx * gx + gy * gy)
    return np.concatenate([np.clip((.5 - .5 * q * up) * 255 + .5, 0, 255).astype(np.uint8) for q in (gx, gy)])


OVER = {"near": (1, "sheet"), "far": (2, "ahead")}  # each finer sheet, by the ring that it lies over
RIM = .06  # of its half, over which it settles into that ring


HARD = {"granite", "gneiss", "basalt", "quartzite", "slate"}


def clefts(h: np.ndarray, cell: float, native: float) -> np.ndarray:
    """How much deeper the gullies of a rock wall go than a map of heights has them, metres. A cleft a few metres wide between two slabs has walls that stand upright, and
    its floor sees little of the sky: the map has one height for all of it, or none, and leaves a dent. So a dent on a steep wall that is long and narrow is cut on down."""
    fine, d = ndimage.gaussian_filter(h, max(.7, .5 * native / cell)), np.zeros_like(h)
    broad = ndimage.gaussian_filter(h, 30 / cell)
    gy, gx = np.gradient(broad, cell)
    own = (h - broad).astype(np.float64)  # (a kernel cut short adds up to a little more than nought, and that times a mountain is metres)
    steep = np.clip((np.hypot(gx, gy) - .75) / .5, 0, 1)
    if not steep.any():
        return d
    for wide, most in ((9, 7.0), (22, 11.0)):
        if wide < 2 * cell:
            continue
        # across the slope a gully is a hollow; down it, a step is one as well, and that is a ledge
        n = np.maximum(np.hypot(gx, gy), 1e-3)
        s = ndimage.gaussian_filter(h, wide / cell / 2)
        xx, zz, xz = (ndimage.gaussian_filter(own, wide / cell / 2, order=o) / cell**2 for o in ((0, 2), (2, 0), (1, 1)))
        ax, az = -gy / n, gx / n
        across = (xx * ax * ax + zz * az * az + 2 * xz * ax * az) * wide * wide / 8  # metres that it lies under a line from side to side
        out = np.clip((across - .05 * wide) / (.12 * wide), 0, 1)
        d = np.maximum(d, most * out * out * (3 - 2 * out) * np.clip((s - fine) / (.08 * wide) + .6, 0, 1))
    return (d * steep).astype(np.float32)


def drained(h: np.ndarray, d: np.ndarray, cell: float) -> np.ndarray:
    """`d`, what is cut out of the ground `h`, without the pits in it. Water and falling stones made a cleft, so it runs on down to where they leave it: what would be a hole with a rim
    all round is cut no deeper than its lowest side, and a dent that is not much longer than broad was none."""
    import cv2
    lab, n = ndimage.label(d > .5, np.ones((3, 3)))
    if not n:
        return d
    i = np.arange(1, n + 1)
    tall = ndimage.maximum(h, lab, i) - ndimage.minimum(h, lab, i)
    size = np.bincount(lab.ravel(), minlength=n + 1)[1:] * cell**2
    keep = np.clip((tall / np.sqrt(size) - 1.4) / .8, 0, 1) * np.clip((tall - 25) / 25, 0, 1)
    share = np.concatenate([[1], keep])[lab].astype(np.float32)
    d = d * np.where(lab > 0, share, np.minimum(1, ndimage.minimum_filter(share, 3)))
    low = (h - d).astype(np.float32)
    cut = ndimage.binary_dilation(d > .01)
    full, square = np.where(cut, 1e6, low).astype(np.float32), np.ones((3, 3), np.uint8)
    for _ in range(400):
        now = np.where(cut, np.maximum(low, cv2.erode(full, square) + .15 * cell), low).astype(np.float32)
        if np.array_equal(now, full):
            break
        full = now
    return np.clip(h - full, 0, d).astype(np.float32)


def run_on(h: np.ndarray, d: np.ndarray, cell: float, long: float = 220.0) -> np.ndarray:
    """`d`, what is cut out of the ground `h`, with every cleft carried on down the fall line below its lowest end, shallower and shallower, as far as the wall is steep: what comes down a cleft
    goes on down the wall and has worn that too. Without this a cleft was a pit in the middle of a wall, and with its pits taken out there was none."""
    from scipy.spatial import cKDTree
    lab, n = ndimage.label(d > 1.5, np.ones((3, 3)))
    if not n:
        return d
    low, soft = h - d, ndimage.gaussian_filter(h, 14 / cell)
    gz, gx = np.gradient(soft, cell)
    deep, tall = ndimage.maximum(d, lab, np.arange(1, n + 1)), ndimage.maximum(h, lab, np.arange(1, n + 1)) - ndimage.minimum(h, lab, np.arange(1, n + 1))
    at, much = [], []
    for k in np.flatnonzero((deep > 4) & (tall > 40)):
        p = np.array(ndimage.minimum_position(low, lab, k + 1), float)
        r, c = p.round().astype(int)
        most, way = .85 * float(d[max(r - 2, 0):r + 3, max(c - 2, 0):c + 3].max()), None
        for t in np.arange(0, long, cell * .7):
            r, c = p.round().astype(int)
            if not (2 < r < h.shape[0] - 3 and 2 < c < h.shape[1] - 3):
                break
            v = np.array([-gz[r, c], -gx[r, c]])
            fall = float(np.hypot(*v))
            if fall < .45:
                break
            way = v / fall if way is None else way * .6 + v / fall * .4  # (it does not turn at once)
            way /= max(float(np.hypot(*way)), 1e-6)
            at.append(p.copy()), much.append(most * (1 - t / long))
            p = p + way * .7
    if not at:
        return d
    box = np.zeros(h.shape, bool)
    at = np.asarray(at)
    i = at.round().astype(int)
    box[i[:, 0], i[:, 1]] = True
    broad = max(7.0 / cell, 1.4)
    r, c = np.nonzero(ndimage.binary_dilation(box, iterations=int(broad) + 1))
    far, k = cKDTree(at).query(np.stack([r, c], 1))
    out = d.copy()
    out[r, c] = np.maximum(out[r, c], np.asarray(much)[k] * np.clip(1 - (far / broad) ** 2, 0, 1))
    return out.astype(np.float32)


def cleave(w) -> None:
    kind = w.fact("rock")
    if w.data.get("column") or not kind or kind.value not in HARD:
        return
    cut = 0.0
    for key in ("sheet", "ahead"):
        a = w.data.get(key)
        if a is None or (native := float(np.median(a["native"]))) > 6:
            continue
        d = clefts(a["ground"], a["grid"].cell, native)
        d = drained(a["ground"], run_on(a["ground"], d, a["grid"].cell), a["grid"].cell)
        a["ground"] = a["ground"] - d
        cut = max(cut, float((d > 2).sum()) * a["grid"].cell**2 / 1e4)
    if cut:
        w.note("clefts in the mountain walls", "inferred", "", f"where the survey has a gully in a wall it is cut deeper, up to 11 m, over {cut:.0f} ha: a map of heights cannot show one with upright sides")


TOOTH = 1.5  # metres that a spot may stand over everything two metres round it, or lie under it


def combed(h: np.ndarray, cell: float) -> np.ndarray:
    """Without teeth: a spot that stands over all that is two metres round it, or lies under it, by more than any bank or wall does, which go on for some way. No laser
    says such a thing of the ground; it is a mast, a bollard or a slip in the survey, or a sliver that was left between two things that were levelled."""
    k, ways = max(1, round(2 / cell)), [(i, j) for i in (-1, 0, 1) for j in (-1, 0, 1) if i or j]
    for _ in range(2):
        round_ = [np.roll(h, (i * k, j * k), (0, 1)) for i, j in ways]
        low, high = np.minimum.reduce(round_), np.maximum.reduce(round_)
        tame = np.where(h > high + TOOTH, high, np.where(h < low - TOOTH, low, h))
        tame[:k], tame[-k:], tame[:, :k], tame[:, -k:] = h[:k], h[-k:], h[:, :k], h[:, -k:]
        h = tame
    return h


def meet(w) -> None:
    """The two rings about the middle, made to meet once more. They were laid to when their heights came, and since then each has had its own roads cut, quays walled, hills under great buildings taken
    away and cliffs stood up: in one place out of three a step of 2 to 20 m was left along the near ground's edge."""
    if not w.data.get("pillars") and w.data.get("fins") is None and not w.data.get("old_men"):  # (a country of needles has them, and so has a pillar that stands free: the Old Man of Storr)
        w.ground[0] = combed(w.ground[0], w.grids[0].cell).astype(w.ground[0].dtype)
    was = w.ground[1]
    now = joined(was, w.grids[1], w.ground[0], w.grids[0], 40.0)
    wet, level = ((k.get(1) if isinstance(k, dict) else k[1] if k is not None and len(k) > 1 else None) for k in map(w.data.get, ("wet", "water_level")))
    if wet is not None and level is not None:  # (no quay runs out into the water there)
        now = np.where(wet, np.minimum(now, np.maximum(was, level - .6)), now)
    w.ground[1] = now.astype(was.dtype)


def hued(c: np.ndarray, k: np.ndarray, g: Grid, beyond: list[tuple[np.ndarray, Grid]], band: float = 140, cell: float = 8.0) -> np.ndarray:
    """The near ground's colours, made to meet those of the land round it, `beyond`: what is drawn there, the uppermost first. Each is told by its own
    pictures, and where they disagree the near square stood in the land like a lawn with ruled edges, seen from the air (Reine). Over the last `band`
    metres the broad colour goes over into theirs; what is finer than some twenty metres stays its own."""
    n = int(round(2 * g.half / cell))
    cells = np.minimum(np.arange(c.shape[0]) * n // c.shape[0], n - 1)
    at = np.arange(c.shape[0]) * k.shape[0] // c.shape[0]
    dry = k[at[:, None], at[None]] != surface.BED
    ends = np.searchsorted(cells, np.arange(n))
    summed = lambda a: np.add.reduceat(np.add.reduceat(a, ends, 0), ends, 1)
    land = summed(dry.astype(np.float32))
    mid = (np.arange(n) + .5) * cell - g.half
    x, z = np.meshgrid(g.cx + mid, g.cz + mid)
    theirs, free = np.zeros((n, n, 3), np.float32), np.ones((n, n), bool)
    for q, o in beyond:
        f = max(1, int(cell / o.cell)) if o.n % max(1, int(cell / o.cell)) == 0 else 1
        few, h = Grid(o.half, o.n // f, o.cx, o.cz), q.shape[0] // (o.n // f)
        q = q.reshape(few.n, h, few.n, h, 3).mean((1, 3)) if h > 1 else q
        m = free & few.contains(x, z)
        theirs[m] = np.stack([few.sample(q[..., b], x[m], z[m]) for b in range(3)], -1)
        free &= ~m
    soft = lambda a: ndimage.gaussian_filter(a, (3, 3) + (0,) * (a.ndim - 2), mode="nearest")
    own, theirs = soft(summed(c * dry[..., None])), soft(theirs * land[..., None])
    gain = np.log(np.clip((theirs + 1e-3 * land.max()) / (own + 1e-3 * land.max()), .4, 2.5)).astype(np.float32)
    gain[free] = 0
    r = np.abs((np.arange(c.shape[0]) + .5) * 2 * g.half / c.shape[0] - g.half)
    t = np.clip((np.maximum(r[:, None], r[None]) - g.half + band) / (band - cell), 0, 1).astype(np.float32)
    t = (t * t * (3 - 2 * t) * dry)[..., None]
    return np.where(t > 0, c * np.exp(cv2.resize(gain, c.shape[1::-1], interpolation=cv2.INTER_LINEAR) * t), c).astype(c.dtype)


def _met(w, r: int, g: Grid, land: np.ndarray) -> np.ndarray:
    """A finer sheet made to meet the square inside its ring, as `meet` has it for the ring itself. The sheet is the survey, and the square has had its hills under houses taken away, its
    quays walled and its roads cut: up to three metres of step stood along its edge, with a dark ditch before it (Reine from the air, Dumbo)."""
    if w.ground[r - 1] is None:
        return land
    now = joined(land, g, w.ground[r - 1], w.grids[r - 1], 40.0 if r == 1 else 100.0)
    wet, level = ((k.get(r) if isinstance(k, dict) else k[r] if k is not None and len(k) > r else None) for k in map(w.data.get, ("wet", "water_level")))
    if wet is None or level is None or not (new := now != land).any():
        return now
    ring, (x, z) = w.grids[r], g.centres()
    j, i = (np.clip(np.rint(q).astype(int), 0, ring.n - 1) for q in ring.rc(x[new], z[new]))
    now[new] = np.where(wet[j, i], np.minimum(now[new], np.maximum(land[new], level[j, i] - .6)), now[new])  # (no quay runs out into the water there)
    return now


def settle(w) -> None:
    """Which of the finer sheets are to be drawn as ground of their own, `w.data["lands"]`: those of a survey that knows ridges and ledges which the
    ring under them is a pixel or more off. What the build has since done to the ring (a road laid, a bed cut) goes for them too."""
    w.data["lands"] = {}
    for name, (r, key) in OVER.items():
        a, was = w.data.get(key), (w.data.get("lay") or {}).get(r)
        if a is None or was is None or np.median(a["native"]) > .5 * w.grids[r].cell and not (name == "near" and w.data.get("pillars")):  # (what stands on pillars and between them is lost on the ring)
            continue
        g, ring = a["grid"], w.grids[r]
        x, z = g.centres()
        now = ring.sample(w.ground[r], x, z).astype(np.float32)
        off = np.percentile(np.abs(a["ground"] - now)[::3, ::3], 95)
        if off < .0006 * (.45 * g.half):
            continue
        done = ring.sample(w.ground[r] - was, x, z).astype(np.float32)
        kept = np.clip((.6 - np.abs(done)) / .3, 0, 1)  # a road or a river's bed is as the ring has it
        if told := [(q.buffer(ring.cell), 1) for q in w.data.get("told_land") or [] if not q.is_empty]:  # and so is land that somebody has told of
            kept *= surface.rasterize(told, g) == 0
        edge = np.maximum(np.abs(x - g.cx), np.abs(z - g.cz)) / g.half
        kept *= np.clip((1 - edge) / RIM, 0, 1)
        land = (now + (a["ground"] + done - now) * kept).astype(np.float32)
        w.data["lands"][name] = dict(ring=r, grid=g, ground=_met(w, r, g, land))


def more(w, x: np.ndarray, z: np.ndarray) -> np.ndarray:
    """What the finer sheets say beyond the rings at these points."""
    out, free = np.zeros(np.shape(x)), np.ones(np.shape(x), bool)
    lands = w.data.get("lands") or {}
    for r, ring in enumerate(w.grids):
        for a in lands.values():
            if a["ring"] == r and (m := free & a["grid"].contains(x, z, a["grid"].cell)).any():
                m &= ring.contains(x, z, ring.cell)
                out[m] = a["grid"].sample(a["ground"], x[m], z[m]) - ring.sample(w.ground[r], x[m], z[m])
        free &= ~ring.contains(x, z, ring.cell)
    return out


def slopes(h: np.ndarray, cell: float) -> tuple[np.ndarray, np.ndarray]:
    """How steep the ground is next to its surroundings, and where it is a mountainside at all."""
    gy, gx = np.gradient(ndimage.gaussian_filter(h, 1), cell)
    s = np.arctan(np.hypot(gx, gy))
    broad = ndimage.gaussian_filter(s, 150 / cell)
    return s - broad, (broad > .35) & (broad < 1.3)


def layered(h: np.ndarray, cell: float) -> float | None:
    """Whether the land is built of flat beds, 0 to 1: hard ones make cliffs and soft ones make benches, at one height for miles.
    So how much of the slope can be told from the height alone? Granite and folded rock give about a fifth, the Grand Canyon half."""
    d, on = slopes(h, cell)
    k, got = int(1024 / cell), []
    for j in range(0, h.shape[0], k):
        for i in range(0, h.shape[1], k):
            m = on[j:j + k, i:i + k]
            if m.mean() < .3:
                continue
            y, v = h[j:j + k, i:i + k][m], d[j:j + k, i:i + k][m]
            q = ((y - y.min()) / 8).astype(int)
            n = np.bincount(q)
            mean = np.bincount(q, v) / np.maximum(n, 1)
            got.append(float((n * (mean - v.mean()) ** 2)[n > 30].sum() / max(((v - v.mean()) ** 2).sum(), 1e-6)))
    return float(np.clip((np.median(got) - .24) / .16, 0, 1)) if len(got) > 1 else None


def _picture(h: np.ndarray, cell: float) -> np.ndarray:
    """Three grey squares one under another: how far the ground leans to x, to z, and how much of the sky it sees."""
    gy, gx = np.gradient(h, cell)
    up = 1 / np.sqrt(1 + gx * gx + gy * gy)
    q = np.concatenate([.5 - .5 * gx * up, .5 - .5 * gy * up, surface.sky_view(h, cell, 30 * cell, 8)])
    return np.clip(q * 255 + .5, 0, 255).astype(np.uint8)


def _near(w, a: dict) -> np.ndarray | None:
    """Layered land's beds on the finer sheet, which the middle ring has too few points for; and every bush, wash and ledge, where a picture from the
    air has them."""
    air = w.data.get("aerial_sheet")
    hills = w.data.get("unsorted") if air is None and np.median(a["native"]) < 6 else None
    g, o = a["grid"], w.grids[1]
    if not w.data.get("column") and air is None and hills is None and "sheet" not in weathered.sheets(w):  # (nothing of its own to show, not even a wall that water marks)
        return None
    x, z = g.centres()
    was = np.stack([o.sample((w.data["colours"][1] if hills is None else hills)[..., b], x, z) for b in range(3)], -1).astype(np.float32)
    kinds = w.data["classes"][1]
    f = kinds.shape[0] / o.n
    j, i = (np.clip(np.rint((q + .5) * f - .5).astype(int), 0, kinds.shape[0] - 1) for q in o.rc(x, z))
    kinds = kinds[j, i]
    if hills is not None:
        was = knolls.sheet(w, a, was, kinds)
    c = column.paint(w, g, a["ground"], dress.dress(was, kinds, dress.tints(w.data.get("seen", {}), w.data.get("witness"))), kinds)
    c = c if air is None else surface.sharper(c, air, g.cell, a["ground"])
    c = weathered.paint(w, "sheet", c, kinds, weathered.DAY if air is None else 2 * g.half / air.shape[0])
    return rills.paint(a, c, 1 if air is None else .5)  # (the picture has the brush that really stands there)


def _far(w, a: dict) -> np.ndarray | None:
    """The satellite's own ten metres for the far ring's colours, which are stored at thirty."""
    g, o = a["grid"], w.grids[2]
    if a["sat"] is None or w.data["sats"][2] is None:
        return None
    x, z = g.centres()
    told = dress.dress(w.data["colours"][2], w.data["classes"][2], dress.tints(w.data.get("seen", {}), w.data.get("witness")))
    j, i = (np.clip(np.rint(q).astype(int), 0, o.n - 1) for q in o.rc(x, z))
    kinds = w.data["classes"][2][j, i]
    s = surface.relight(a["sat"], kinds, a["ground"], g.cell)
    c = np.stack([o.sample(told[..., b], x, z) for b in range(3)], -1)
    soft = lambda q: ndimage.gaussian_filter(q, (12, 12, 0))
    c = np.clip(s * np.clip(soft(c) / np.maximum(soft(s), .004), .3, 3), .01, .92)
    if knolls.scraped(w):
        c = knolls.heath(c, np.isin(kinds, knolls.SOFT), a["ground"], g.cell, 80)
    return rills.paint(a, weathered.paint(w, "ahead", column.paint(w, g, a["ground"], c, kinds, a["sat"]), kinds))


def sheet(w) -> np.ndarray | None:
    """What the finer sheet by the near ground is painted with, where it has colours of its own."""
    return _near(w, w.data["sheet"]) if w.data.get("sheet") else None


def distance(w) -> np.ndarray | None:
    """And the one ahead, in the far ring."""
    return _far(w, w.data["ahead"]) if w.data.get("ahead") else None


def paint(w, out, name: str) -> str | None:
    from .bundle import srgb8
    c = out.get(name, sheet if name == "near" else distance, w)
    out.drop(name)
    return None if c is None else out.image(f"colour_{name}", srgb8(c), 84)


def pack(w, out) -> list[dict]:
    """The bundle's `reliefs`, finest first: only where the survey has more to say than the ring under it."""
    got = []
    for name, a, ring in (("near", w.data.get("sheet"), 1), ("far", w.data.get("ahead"), 2)):
        if a is None:
            continue
        g, native = a["grid"], float(np.median(a["native"]))
        fine, land = native < .75 * w.grids[ring].cell, (w.data.get("lands") or {}).get(name)
        c = paint(w, out, name)
        if land:  # drawn as ground of its own, whose shape says how light falls on it
            h = w.data.get("under", {}).get(name, land["ground"])
            sky = out.image(f"sky_{name}", np.clip(weathered.evenly(surface.sky_view(land["ground"], g.cell, 40 * g.cell), land["ground"], g.cell) * 255 + .5, 0, 255).astype(np.uint8), 72)
            faced = name == "near" and w.data.get("column") and w.data.get("cliffs")  # layered land's slopes between its walls are drawn with these, and their ledges are thinner than that mesh
            ledges = dict(ledges=out.image("lie_near", _picture(a["ground"], g.cell), 82)) if faced else {}
            if a.get("crisp") is not None:
                ledges["leans"] = out.image(f"leans_{name}", _leans(a), 70)
            got.append(dict(ring=ring, half=g.half, cx=g.cx, cz=g.cz, cell=g.cell, native=round(native, 1), lie=None, colour=c, height=out.u16(f"height_{name}", h, g.cell / 100), sky=sky, **ledges))
        elif fine or c:
            got.append(dict(ring=ring, half=g.half, cx=g.cx, cz=g.cz, cell=g.cell, native=round(native, 1), lie=out.image(f"lie_{name}", _picture(a["ground"], g.cell), 72) if fine else None,
                            colour=c))
    return got
