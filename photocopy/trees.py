"""Trees: one record per tree, measured from LiDAR where it flew, mapped or scattered by land cover elsewhere."""

from __future__ import annotations

import numpy as np
import shapely
from scipy import spatial
from . import nd as ndimage

from . import flora
from .raster import Grid

# The viewer's species, by look rather than by botany: each stands for whatever grows to that shape (viewer/src/tree-grow.ts).
NAMES = ("oak", "spruce", "palm", "cypress", "shrub", "cottonwood", "aspen", "pine", "umbrella", "olive", "eucalyptus", "tropical", "willow", "dry", "juniper",
         "plane", "lime", "locust", "cherry", "jacaranda", "fig", "orange", "ginkgo", "elm")
(OAK, SPRUCE, PALM, CYPRESS, SHRUB, COTTONWOOD, ASPEN, PINE, UMBRELLA, OLIVE, EUCALYPTUS, TROPICAL, WILLOW, DRY, JUNIPER,
 PLANE, LIME, LOCUST, CHERRY, JACARANDA, FIG, ORANGE, GINKGO, ELM) = range(24)
HELD = 127  # in the place of how far it is to the next: one that holds on in a wall of rock, and keeps the height it is given
# a grown one's height, its crown's radius as a share of that, and how dark it is from above (0 pale, 1 dark)
SHAPE = np.array([(15, .36, .45), (20, .14, 1.0), (10, .27, .3), (12, .085, .9), (2.4, .5, .4), (20, .19, .30), (13, .15, .2), (18, .18, .75), (15, .32, .7), (5.5, .42, .2), (22, .20, .5), (22, .27, .6),
                  (3.8, .48, .3), (1.6, .6, .3), (4.6, .42, .7),
                  (18, .32, .35), (15, .26, .45), (12, .34, .2), (7, .38, .35), (12, .46, .4), (12, .43, .8), (4.4, .34, .7), (13, .21, .25), (15, .36, .45)])


def from_canopy(grid: Grid, height: np.ndarray, mask: np.ndarray, min_h: float = 2.6) -> np.ndarray:
    """Local tops of the canopy and the crown each one owns. Rows of x, z, height, crown radius."""
    h = np.where(mask, height, 0).astype(np.float32)
    s = ndimage.gaussian_filter(h, max(0.4, 0.55 / grid.cell))
    # a tall tree claims a wider neighbourhood
    tops = np.zeros_like(mask)
    for lo, hi, r in ((min_h, 7, 1.6), (7, 14, 2.4), (14, 24, 3.2), (24, 99, 4.2)):
        d = max(3, int(round(2 * r / grid.cell)) | 1)
        yy, xx = np.ogrid[-(d // 2):d // 2 + 1, -(d // 2):d // 2 + 1]
        tops |= (s >= ndimage.maximum_filter(s, footprint=xx**2 + yy**2 <= (d / 2) ** 2)) & (s > lo) & (s <= hi)
    lab, n = ndimage.label(tops)
    if n == 0:
        return np.zeros((0, 4), np.float32)
    rc = np.array(ndimage.maximum_position(s, lab, np.arange(1, n + 1)))
    from scipy.spatial import cKDTree
    cells = np.argwhere(h > min_h * 0.7)
    own = cKDTree(rc).query(cells, distance_upper_bound=9 / grid.cell)[1]
    area = np.bincount(own[own < n], minlength=n) * grid.cell**2
    x = (rc[:, 1] + 0.5) * grid.cell - grid.half + grid.cx
    z = (rc[:, 0] + 0.5) * grid.cell - grid.half + grid.cz
    top = ndimage.maximum_filter(h, 3)[tuple(rc.T)]
    r = np.sqrt(area / np.pi)
    ok = (area > 1.2) & (top < 95)
    return np.column_stack([x, z, top, np.clip(r, 0.7, 9)])[ok].astype(np.float32)


def scatter(grid: Grid, weight: np.ndarray, per_ha: float, rng, limit: int) -> np.ndarray:
    """Points thrown by a density raster (0 to 1 of per_ha), jittered inside their cells. Rows of x, z and the ground, m2, each
    one stands for."""
    p = weight * per_ha * grid.cell**2 / 1e4
    total = p.sum()
    if total <= 0:
        return np.zeros((0, 3), np.float32)
    if total > limit:
        p = p * (limit / total)
    n = rng.poisson(p)
    r, c = np.nonzero(n)
    r, c = np.repeat(r, n[r, c]), np.repeat(c, n[r, c])
    x = (c + rng.random(len(c))) * grid.cell - grid.half + grid.cx
    z = (r + rng.random(len(r))) * grid.cell - grid.half + grid.cz
    return np.column_stack([x, z, grid.cell**2 / p[r, c]]).astype(np.float32)


def in_sight(grid: Grid, ground: np.ndarray, height: np.ndarray, eye: float) -> np.ndarray:
    """How much each cell's treetops matter to somebody `eye` metres up at the origin: 1 in view, less the deeper behind a
    ridge, never nothing, since people walk about."""
    az, step = 1536, grid.cell
    d = np.arange(grid.cell * 2, grid.half * 1.42, step)
    a = np.arange(az) * 2 * np.pi / az
    x, z = np.sin(a)[:, None] * d, np.cos(a)[:, None] * d
    lie, tall = grid.sample(ground, x, z), grid.sample(height, x, z, 0)
    up = np.maximum.accumulate((lie + .5 * tall - eye) / d, 1)
    under = np.maximum(np.pad(up, ((0, 0), (1, 0)), constant_values=-9)[:, :-1] * d + eye - lie - tall, 0)
    under = ndimage.minimum_filter(under, (3, 3), mode="wrap")
    cx, cz = grid.centres()
    i = np.rint(np.arctan2(cx, cz) / (2 * np.pi) * az).astype(int) % az
    j = np.clip(np.rint((np.hypot(cx, cz) - d[0]) / step).astype(int), 0, len(d) - 1)
    return np.clip(1 - (under[i, j] - 15) / 60, .07, 1)


def apart(grid: Grid, ground: np.ndarray, height: np.ndarray, eye: float) -> np.ndarray:
    """How far apart far trees may stand and still look the same from the origin, for a view a metre deep: further where the
    ground is hidden or seen edge on, closer where a slope faces the eye."""
    x, z = grid.centres()
    d = np.maximum(np.hypot(x, z), 1)
    gz, gx = np.gradient(ndimage.gaussian_filter(ground, max(1, 24 / grid.cell)), grid.cell)
    rise = np.clip((gx * x + gz * z + eye - ground) / d, 0, 1.6)
    return d / np.sqrt((.35 + rise) * in_sight(grid, ground, height, eye))


def spread(rings: list, limit: int, rng) -> list[np.ndarray]:
    """Trees for canopy seen too coarsely to tell one from the next. Each ring is its grid, metres to the leaves, the share of
    each cell under them, and `apart`. They stand on shaken lattices, so that a wood closes with as few as may be: as close as
    trees do near the eye, and further out by as much as keeps the whole under `limit`, each then a picture of several.
    For each ring rows of x, z, height, crown radius, and how far it stands from the next."""
    LEAST, MOST = 2.4, 48.0
    natural = [np.maximum(.30 * h, LEAST) for _, h, _, _ in rings]
    near = lambda q, k: np.clip(np.maximum(rings[q][3] * k, natural[q]), LEAST, MOST)
    lo, hi = 1e-4, .1
    for _ in range(24):
        k = np.sqrt(lo * hi)
        many = sum(float((share * g.cell**2 / near(q, k) ** 2).sum()) for q, (g, _, share, _) in enumerate(rings))
        lo, hi = (k, hi) if many > limit * .87 else (lo, k)  # .87: what a lattice six ways round holds, against a square one
    closed = [np.clip((ndimage.uniform_filter(share.astype(np.float32), max(3, int(48 / g.cell) | 1)) - .4) / .35, 0, 1) for g, _, share, _ in rings]
    out = []
    for q, (g, h, share, _) in enumerate(rings):
        level = np.log2(near(q, hi) / LEAST) * 2
        level = np.floor(level + rng.random(level.shape)).astype(int)
        level[share <= 0] = -1
        got = []
        for i in range(max(0, int(level[share > 0].min(initial=0))), int(level.max(initial=-1)) + 1):
            here = level == i
            if not here.any():
                continue
            p = LEAST * 2 ** (i / 2)
            rows, cols = np.nonzero(here.any(1))[0], np.nonzero(here.any(0))[0]
            zs = np.arange(rows[0] * g.cell, (rows[-1] + 1) * g.cell, p * .866) - g.half + g.cz
            xs = np.arange(cols[0] * g.cell, (cols[-1] + 1) * g.cell, p) - g.half + g.cx
            for part in np.array_split(np.arange(len(zs)), max(1, len(zs) * len(xs) // 4_000_000)):
                x = (xs[None, :] + (part[:, None] % 2) * p / 2 + (rng.random((len(part), len(xs))) - .5) * p * .7).ravel()
                z = (zs[part][:, None] + (rng.random((len(part), len(xs))) - .5) * p * .7).ravel()
                r, c = (np.floor(v + .5).astype(int) for v in g.rc(x, z))
                ok = (r >= 0) & (c >= 0) & (r < g.n) & (c < g.n)
                x, z, r, c = x[ok], z[ok], r[ok], c[ok]
                ok = here[r, c] & (rng.random(len(r)) < share[r, c] * 1.1)
                r, c = r[ok], c[ok]
                # in a closed wood each is a picture of several; one that stands alone keeps the shape of a tree
                tall = h[r, c] * rng.uniform(.74, 1.06, len(r))
                wide = np.minimum(p * .62, np.maximum(.55 * tall, 1.2) + closed[q][r, c] * WIDEST)
                gap, wide = wide / .62, np.minimum(wide, 1.1 * tall)  # (scrub three metres high drawn as wide as a wood is a green dash on its slope: the ground has its colour already)
                got.append(np.column_stack([x[ok], z[ok], tall, np.minimum(wide, WIDEST), gap]))
        out.append(np.vstack(got).astype(np.float32) if got else np.zeros((0, 5), np.float32))
    return out


# ---------------------------------------------------------------------------------------------------- which tree is it

MEDITERRANEAN = {"IT", "ES", "GR", "PT", "HR", "ME", "AL", "TR", "CY", "MT", "IL", "LB", "SY", "TN", "DZ", "MA", "LY", "MC", "SM", "VA", "GI", "PS", "JO", "FR", "SI", "BA", "MK"}

WIDEST = 12.7  # what the bundle's byte holds


def _mix(**share) -> np.ndarray:
    w = np.zeros(len(NAMES))
    for k, v in share.items():
        w[NAMES.index(k)] = v
    return w / w.sum()


def _shares(T: list, else_: np.ndarray) -> np.ndarray:
    """Real trees and their shares, summed by which of the viewer's species each looks like."""
    w = np.zeros(len(NAMES))
    for t, share in T:
        w[NAMES.index(t.look)] += share
    return w if w.any() else else_


def growing(here: flora.Place, elev: float) -> dict:
    """What grows round here at one height, from the ecoregion's own trees (`flora.trees`): shares by species on ordinary ground,
    beside running water, and among houses, how tall trees get, and what the scrub of open country looks like."""
    T = flora.trees(here, elev)
    land = _shares(T["land"], _mix(willow=1))  # past the last trees only scrub is left
    return dict(land=land, river=_shares(T["river"], land), town=_shares(T["town"], land), low=T["low"], tall=T["tall"])


def by_height(here: flora.Place, elev: np.ndarray) -> dict:
    """`growing` for each of many trees by the height each stands at: up a mountain the woods change."""
    step = 100.0
    at = np.rint(np.asarray(elev) / step).astype(int)
    bands, i = np.unique(at, return_inverse=True)
    every = [growing(here, b * step) for b in bands]
    out = {k: np.array([f[k] for f in every])[i] for k in ("land", "river", "town")}
    return out | dict(tall=np.array([f["tall"] for f in every])[i][:, None], low=np.array([NAMES.index(f["low"]) for f in every])[i])


def _patches(x, z, k: int, rng) -> np.ndarray:
    """A smooth field a species: like stands with like. About -1 to 1, changing over some tens of metres."""
    out = np.zeros((len(x), k))
    for size, amp in ((38, .55), (140, .55), (600, .4)):
        a, p, q = rng.uniform(0, 2 * np.pi, (3, k, 5)), rng.uniform(0, 2 * np.pi, (k, 5)), rng.uniform(.6, 1.6, (k, 5))
        for j in range(5):
            out += amp * np.sin((x[:, None] * np.cos(a[0, :, j]) + z[:, None] * np.sin(a[0, :, j])) / size * q[:, j] * 2.5 + p[:, j]) / 1.6
    return out


def wild(T: np.ndarray, homes: np.ndarray, woods: np.ndarray) -> np.ndarray:
    """How far each tree among houses is one of the wood's own, 0 to 1: where a few cabins stand in a forest nobody planted limes and maples.
    homes: the middles of the houses; woods: how much of the land round each tree is forest."""
    if not len(homes) or not len(T):
        return np.zeros(len(T))
    n = spatial.cKDTree(homes).query_ball_point(T[:, :2], 260, return_length=True)
    return np.clip((45 - n) / 25, 0, 1) * np.clip(woods * 2.5 - .25, 0, 1)


def species(T: np.ndarray, fl: dict, river: np.ndarray, town: np.ndarray, dark: np.ndarray | None, rng, measured: int, street: np.ndarray | None = None) -> np.ndarray:
    """A species for each tree (rows of x, z, height, crown radius): what grows there (`by_height`), weighed by how tall and how slender it was
    measured to be, how dark its wood is from above (needles are), whether it stands by a river (0 to 1) or among houses.
    measured: 0 nothing, 1 its height, 2 its height and crown. street: shares by species for one that stands in a pavement, a row of noughts for the rest: there only
    what a city plants along its streets, however dark the shade of the houses makes it look."""
    river, town = river[:, None], town[:, None]
    w = fl["land"] * (1 - river) * (1 - town) + fl["river"] * river * (1 - .5 * town) + fl["town"] * town * (1 - .5 * river)
    if street is not None:
        there = street.any(1)
        w = np.where(there[:, None], street, w)
    w = w * np.exp(1.7 * _patches(T[:, 0], T[:, 1], len(NAMES), rng))
    if measured:
        h, slim = np.maximum(T[:, 2:3], .5), np.log(T[:, 3:4] / np.maximum(T[:, 2:3], .5))
        up = np.log(h / (SHAPE[:, 0] * np.maximum(fl["tall"], .8)))  # a young tree is shorter than its kind gets, never much taller
        w = w * np.exp(-.5 * (np.where(up > 0, up / .32, up / .75)) ** 2) * (np.exp(-.5 * ((slim - np.log(SHAPE[:, 1])) / .62) ** 2) if measured > 1 else 1)
        small = np.clip((5.5 - h) / 2, 0, 1)
        w[:, [WILLOW]] += small * river * .5
        w[np.arange(len(T)), fl["low"]] += (np.clip((4 - h) / 1.5, 0, 1) * (1 - river) * .5)[:, 0]
    if dark is not None:
        w = w * np.exp(4.5 * (dark[:, None] - .5) * (SHAPE[:, 2] - .45) * (1 if street is None else ~there[:, None]))
    c = np.cumsum(w, 1)
    return np.argmax(c > rng.random((len(T), 1)) * c[:, -1:], 1)


def several(T: np.ndarray, kind: np.ndarray, grid: Grid, height: np.ndarray, rng) -> tuple[np.ndarray, np.ndarray]:
    """Where one top owns far more canopy than one tree of its kind could fill, there are several trees under it: stand the
    rest where the canopy was measured, as tall as it is there, and share the ground out."""
    usual = np.maximum(T[:, 2], 3) * SHAPE[kind, 1] * 1.12
    n = np.where(T[:, 2] > 6, np.clip(np.rint((T[:, 3] / usual) ** 2 * 1.15), 1, 8), 1).astype(int)
    i = np.repeat(np.arange(len(T)), n - 1)
    a, q = rng.random(len(i)) * 2 * np.pi, T[i, 3] * np.sqrt(rng.uniform(.12, 1.1, len(i)))
    x, z = T[i, 0] + np.cos(a) * q, T[i, 1] + np.sin(a) * q
    h = grid.sample(height.astype(np.float32), x, z, 0) * rng.uniform(.86, 1.02, len(i))
    ok = h > np.maximum(2.6, T[i, 2] * .45)
    T = T.copy()
    T[:, 3] = np.minimum(T[:, 3] / np.sqrt(n) * 1.08, usual * 1.4)
    more = np.column_stack([x, z, h, h * SHAPE[kind[i], 1] * np.exp(rng.normal(.05, .16, len(i)))])[ok]
    return np.vstack([T, more]).astype(np.float32), np.concatenate([kind, kind[i][ok]])


def cover(T: np.ndarray, grid: Grid, full: float = .85) -> np.ndarray:
    """The ground under the crowns as they are drawn: a crown is ragged, so it fills a little less than its radius says."""
    out = np.zeros((grid.n, grid.n), bool)
    rc = np.column_stack(grid.rc(T[:, 0], T[:, 1]))
    rad = np.maximum(T[:, 3] * full / grid.cell, .5)
    # discs of one size at a time, stamped together
    for s in np.unique(np.ceil(rad)).astype(int):
        i = np.nonzero(np.ceil(rad) == s)[0]
        dy, dx = (v.ravel() for v in np.mgrid[-s:s + 1, -s:s + 1])
        near = np.rint(rc[i]).astype(int)
        r, c = near[:, :1] + dy, near[:, 1:] + dx
        ok = ((r - rc[i, :1]) ** 2 + (c - rc[i, 1:]) ** 2 <= rad[i, None] ** 2) & (r >= 0) & (c >= 0) & (r < grid.n) & (c < grid.n)
        out[r[ok], c[ok]] = True
    return out


def gaps(T: np.ndarray, grid: Grid, height: np.ndarray, mask: np.ndarray, rng) -> np.ndarray:
    """Trees for the measured canopy that no drawn crown covers yet, so a closed wood stays closed: one in the middle of each
    bare patch, nearly as tall as the canopy is there and as broad as the patch, until only slivers are left. Rows of x, z, height, radius."""
    new = []
    have = cover(T, grid)
    for least in (2.2, 1.6, 1.15):
        left = mask & ~have
        d = np.minimum(ndimage.distance_transform_edt(left) * grid.cell, 3) + rng.random(left.shape) * .2  # a canopy seen without its tops is one wide gap
        r, c = np.nonzero(left & (d >= least) & (d >= ndimage.maximum_filter(d, max(3, int(4.4 / grid.cell) | 1))))
        if not len(r):
            continue
        h = height[r, c] * rng.uniform(.70, 1.0, len(r))
        x = (c + rng.random(len(c))) * grid.cell - grid.half + grid.cx
        z = (r + rng.random(len(r))) * grid.cell - grid.half + grid.cz
        more = np.column_stack([x, z, h, np.clip(d[r, c] * 1.5, .15 * h, .26 * h + .6)]).astype(np.float32)
        new.append(more)
        have |= cover(more, grid)
    return np.vstack(new) if new else np.zeros((0, 4), np.float32)


def scrub(grid: Grid, height: np.ndarray, soft: np.ndarray, fed: np.ndarray, rng) -> np.ndarray:
    """Willow and other tall scrub the laser met beside water: rounded bushes, shoulder high and more, that a photo shows
    from across the river. `soft`: share of the laser's returns off leaves; `fed`: how near running water, 0 to 1."""
    s = ndimage.gaussian_filter(np.where((soft > .12) & (height > .5), height, 0), .8)
    r, c = np.nonzero((s > .55) & (s < 2.6) & (s >= ndimage.maximum_filter(s, max(3, int(2.6 / grid.cell) | 1))) & (rng.random(s.shape) < fed * 1.5))
    h = np.clip(np.maximum(s[r, c] * 1.7, height[r, c]), 1.1, 3.6) * rng.uniform(.85, 1.2, len(r))
    x = (c + rng.random(len(c))) * grid.cell - grid.half + grid.cx
    z = (r + rng.random(len(r))) * grid.cell - grid.half + grid.cz
    return np.column_stack([x, z, h, h * rng.uniform(.5, .72, len(r))]).astype(np.float32)


def elbow_room(T: np.ndarray, kind: np.ndarray, alone: np.ndarray, near: float = 700) -> np.ndarray:
    """Crowns make way for each other, as in a wood: no trunk stands in the crown of a tree of about its own height. Of two that close the
    lesser goes; others lean away from each other by a metre or so, about what a laser's tops and a trunk's foot differ by, and what still
    overlaps is a little narrower. What is under half as tall may stand in another's shade. Rows of x, z, height, crown radius, and `alone`:
    those that are one tree and no grove. The same rows, with crown 0 for a tree that is not there any more."""
    T = np.array(T, np.float32)
    i = np.nonzero(alone & (T[:, 2] > 4) & (np.hypot(T[:, 0], T[:, 1]) < near) & (kind != SHRUB) & (kind != WILLOW))[0]
    if len(i) < 2:
        return T
    at, h, r = T[i, :2].astype(float), T[i, 2], T[i, 3].copy()
    P = spatial.cKDTree(at).query_pairs(min(14, 2 * float(np.percentile(r, 99)) + 2), output_type="ndarray")
    P = P[np.minimum(h[P[:, 0]], h[P[:, 1]]) > .5 * np.maximum(h[P[:, 0]], h[P[:, 1]])]
    P = np.where((h * r)[P[:, :1]] < (h * r)[P[:, 1:]], P[:, ::-1], P)  # the greater, the lesser
    P = P[np.argsort(-(h * r)[P[:, 0]], kind="stable")]
    for j, k, q in zip(*P.T.tolist(), np.hypot(*(at[P[:, 0]] - at[P[:, 1]]).T).tolist()):
        if r[j] and r[k] and q < .62 * r[j]:
            r[k] = 0
    a, b = P[(r[P] > 0).all(1)].T
    room, far = .88 * (r[a] + r[b]), np.minimum(1.6, .5 * r)[:, None]
    came = at.copy()
    for _ in range(12):
        way = at[a] - at[b]
        d = np.maximum(np.hypot(*way.T), .05)
        push = (way / d[:, None]) * (np.maximum(room - d, 0) * .25)[:, None]
        for c in range(2):
            at[:, c] += np.bincount(a, push[:, c], len(at)) - np.bincount(b, push[:, c], len(at))
        off = at - came
        at = came + off * np.minimum(1, far / np.maximum(np.hypot(*off.T), 1e-6)[:, None])
    d, keep = np.hypot(*(at[a] - at[b]).T), np.ones(len(at))
    fit = np.clip(1.25 * d / (r[a] + r[b]), .80, 1)  # neighbours' twigs do mingle
    np.minimum.at(keep, a, fit)
    np.minimum.at(keep, b, fit)
    T[i, :2], T[i, 3] = at, r * keep
    return T


BUSH = 5.0  # metres high, under which what grows in a garden has leaves down to the ground


def off_road(T: np.ndarray, alone: np.ndarray, roads: list[tuple], most: float = 3) -> np.ndarray:
    """No trunk stands in the road, whose crown a laser saw reach over it. `roads`: a line each, and how far from it the bark of the first trunk may be,
    and True where a bush, which is broad down to the ground, keeps its leaves off it too.
    One that is too near steps aside, or where that is more than `most` metres it goes: its crown is 0."""
    T = np.array(T, np.float32)
    if not roads or not len(T):
        return T
    lines, room, clipped = [r[0] for r in roads], np.array([r[1] for r in roads]), np.array([len(r) > 2 and r[2] for r in roads])
    thick = np.clip(.022 * T[:, 2], .1, .8)  # half a trunk, where it goes into the ground
    broad = np.where(T[:, 2] < BUSH, np.minimum(.85 * T[:, 3], 2.4), 0)  # and half a bush
    tree = shapely.STRtree(lines)
    for turn in range(3):  # out of one road, and maybe into the next
        at = shapely.points(T[:, 0].astype(float), T[:, 1].astype(float))
        a, b = tree.query(at, predicate="dwithin", distance=room.max() + (2.4 if clipped.any() else .8))
        need = room[b] + np.where(clipped[b], np.maximum(thick[a], broad[a]), thick[a])
        on = alone[a] & (T[a, 3] > 0) & (shapely.distance(at[a], np.asarray(lines, object)[b]) < need)
        a, b, need = a[on], b[on], need[on]
        if not len(a):
            break
        a, first = np.unique(a, return_index=True)
        b, need = b[first], need[first]
        p = T[a, :2].astype(float)
        foot = np.array([lines[k].interpolate(lines[k].project(shapely.Point(q))).coords[0][:2] for k, q in zip(b, p)])
        away, d = p - foot, np.hypot(*(p - foot).T)
        out = need + .05 - d
        gone = (out > most) | (d < .05) | (turn == 2)
        T[a, :2] = np.where(gone[:, None], p, p + away / np.maximum(d, .05)[:, None] * out[:, None])
        T[a[gone], 3] = 0
    return T


def off_walls(T: np.ndarray, alone: np.ndarray, houses: list, roads: list[tuple], most: float = 2.5) -> np.ndarray:
    """No trunk stands in a house or leans on its wall: maps are a step off here and there, and what stepped out of the road may have stepped into a front.
    It steps out by the nearest wall, or goes, where that is farther than `most`, or where there is another house or the road (`roads` as in `off_road`)."""
    T = np.array(T, np.float32)
    if not houses or not len(T):
        return T
    tree, room = shapely.STRtree(houses), np.clip(.022 * T[:, 2], .1, .8) + .45
    at = shapely.points(T[:, 0].astype(float), T[:, 1].astype(float))
    a, b = tree.query(at, predicate="dwithin", distance=1.25)
    on = alone[a] & (T[a, 3] > 0) & (shapely.distance(at[a], tree.geometries[b]) < room[a])
    a, first = np.unique(a[on], return_index=True)
    b = b[on][first]
    if not len(a):
        return T
    rim = shapely.boundary(tree.geometries[b])
    foot = shapely.get_coordinates(shapely.get_point(shapely.shortest_line(rim, at[a]), 0))[:, :2]
    p = T[a, :2].astype(float)
    inside, out = shapely.contains(tree.geometries[b], at[a]), foot - p
    d = np.hypot(*out.T)
    way = np.where(inside, 1, -1)[:, None] * out / np.maximum(d, .02)[:, None]
    to = foot + way * (room[a] + .05)[:, None]
    there = shapely.points(to)
    gone = (d < .02) | (np.hypot(*(to - p).T) > most)
    k, q = tree.query(there, predicate="dwithin", distance=1.25)
    gone[k[shapely.distance(there[k], tree.geometries[q]) < room[a[k]]]] = True
    if roads:
        lines, wide = np.asarray([r[0] for r in roads], object), np.array([r[1] for r in roads])
        k, q = shapely.STRtree(lines).query(there, predicate="dwithin", distance=wide.max())
        gone[k[shapely.distance(there[k], lines[q]) < wide[q]]] = True
    T[a, :2] = np.where(gone[:, None], p, to)
    T[a[gone], 3] = 0
    return T


def undergrowth(T: np.ndarray, kind: np.ndarray, river: np.ndarray, rng) -> tuple[np.ndarray, np.ndarray]:
    """What stands in the shade of tall trees, where nothing flying over can see it: saplings and tall scrub, thick where the
    ground is fed by a river."""
    i = np.nonzero(T[:, 2] > 6)[0]
    i = np.repeat(i, rng.poisson(.35 + 1.5 * river[i]))
    a, q = rng.random(len(i)) * 2 * np.pi, np.maximum(T[i, 3], 1) * rng.uniform(.5, 1.9, len(i))
    young = rng.random(len(i)) < .35
    k = np.where(young, kind[i], np.where(rng.random(len(i)) < river[i] * 1.2, WILLOW, SHRUB))
    h = np.minimum(np.where(young, rng.uniform(2.5, 7.5, len(i)), rng.uniform(1.8, 4.5, len(i))), T[i, 2] * .5)
    r = h * SHAPE[k, 1] * np.exp(rng.normal(.1, .2, len(i))) * np.where(young, 1.35, 1)
    return np.column_stack([T[i, 0] + np.cos(a) * q, T[i, 1] + np.sin(a) * q, h, r]).astype(np.float32), k


def full_size(kind: np.ndarray, fl: dict, rng, ground=None) -> tuple[np.ndarray, np.ndarray]:
    """Heights and crowns for trees nobody measured, as their species grow; or, given the canopy each stands for (m2), that."""
    n = len(kind)
    h = SHAPE[kind, 0] * np.where(SHAPE[kind, 0] > 5, fl["tall"], 1) * np.exp(rng.normal(-.10, .24, n)) * np.where(rng.random(n) < .16, rng.uniform(.4, .8, n), 1)
    r = h * SHAPE[kind, 1] * np.exp(rng.normal(0, .16, n))
    return h, r if ground is None else np.maximum(r, np.minimum(np.sqrt(ground * 1.25 / np.pi), WIDEST))


def no_taller(T: np.ndarray, kind: np.ndarray, tall: np.ndarray | float, town: np.ndarray, rng, giants: np.ndarray | None = None) -> np.ndarray:
    """No tree stands far above what its kind grows to, and a town's, in its square of soil, hardly above the usual: beside a tower
    the survey's cell is the tower. town: 0 in open country to 1 among houses; giants: what the tallest species of each kind grows to
    here, where it is known, as in a grove of redwoods. Heights and crowns, put right."""
    usual = SHAPE[kind, 0] * np.where(SHAPE[kind, 0] > 5, tall, 1)
    most = usual * (1.75 - .75 * town)
    if giants is not None:
        most = np.maximum(most, 1.35 * giants[kind] * (1 - town))
    over = T[:, 2] > most
    T = T.copy()
    T[over, 2] = (most * rng.uniform(.68, 1, len(T)))[over]
    T[over, 3] = np.minimum(T[:, 3], T[:, 2] * SHAPE[kind, 1] * 1.35)[over]
    return T
