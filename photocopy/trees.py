"""Trees: one record per tree, measured from LiDAR where it flew, mapped or scattered by land cover elsewhere."""

from __future__ import annotations

import numpy as np
from scipy import ndimage

from .raster import Grid

# The viewer's species, by look rather than by botany: each stands for whatever grows to that shape (viewer/src/tree-grow.ts).
NAMES = ("oak", "spruce", "palm", "cypress", "shrub", "cottonwood", "aspen", "pine", "umbrella", "olive", "eucalyptus", "tropical", "willow", "dry", "juniper")
(OAK, SPRUCE, PALM, CYPRESS, SHRUB, COTTONWOOD, ASPEN, PINE, UMBRELLA, OLIVE, EUCALYPTUS, TROPICAL, WILLOW, DRY, JUNIPER) = range(15)
# a grown one's height, its crown's radius as a share of that, and how dark it is from above (0 pale, 1 dark)
SHAPE = np.array([(15, .36, .45), (20, .14, 1.0), (10, .27, .3), (12, .085, .9), (2.4, .5, .4), (20, .19, .30), (13, .15, .2), (18, .18, .75), (15, .32, .7), (5.5, .42, .2), (22, .20, .5), (22, .27, .6),
                  (3.8, .48, .3), (1.6, .6, .3), (4.6, .42, .7)])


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
                got.append(np.column_stack([x[ok], z[ok], h[r, c] * rng.uniform(.74, 1.06, len(r)), np.full(len(r), min(p * .62, WIDEST)), np.full(len(r), p)]))
        out.append(np.vstack(got).astype(np.float32) if got else np.zeros((0, 5), np.float32))
    return out


# ---------------------------------------------------------------------------------------------------- which tree is it

MEDITERRANEAN = {"IT", "ES", "GR", "PT", "HR", "ME", "AL", "TR", "CY", "MT", "IL", "LB", "SY", "TN", "DZ", "MA", "LY", "MC", "SM", "VA", "GI", "PS", "JO", "FR", "SI", "BA", "MK"}
AMERICA = {"US", "CA", "MX"}
BIRCH = {"NO", "SE", "FI", "IS", "GL", "FO"}


WIDEST = 12.7  # what the bundle's byte holds


def _mix(**share) -> np.ndarray:
    w = np.zeros(len(NAMES))
    for k, v in share.items():
        w[NAMES.index(k)] = v
    return w / w.sum()


def flora(lat: float, lon: float, elev: float, cc: str | None, wooded: float) -> dict:
    """What tends to grow round here: shares by species on ordinary ground, beside running water, and among houses, and how
    tall trees get. `wooded` is the share of the land under trees, the best sign of rain there is without asking for one."""
    a = abs(lat) + max(elev, 0) / 125  # climbing 125 m is like going a degree toward the pole
    dry = float(np.clip((0.45 - wooded) / 0.35, 0, 1))
    north = lat > 0
    med = (cc in MEDITERRANEAN and 29 < lat < 45.2 and a < 50) or (cc == "US" and lon < -117 and 32 < lat < 40 and a < 46) or (cc == "CL" and -38 < lat < -30) or \
          (cc == "ZA" and lat < -32 and lon < 21)
    # few trees means little rain only where the land's interior is dry; elsewhere it means fields and streets
    west = cc in AMERICA and lon < -100 and lat > 25
    inland = west or (45 < lon < 115 and 30 < lat < 52) or (-72 < lon < -62 and -52 < lat < -28)
    if cc == "AU" or (cc == "NZ" and a < 36):
        if abs(lat) < 19 and a < 24:
            return dict(land=_mix(eucalyptus=.5, tropical=.4, palm=.1), river=_mix(tropical=.6, palm=.25, willow=.15), town=_mix(palm=.3, tropical=.4, eucalyptus=.3), low="shrub", tall=0.9)
        return dict(land=_mix(eucalyptus=.88, pine=.05, oak=.07), river=_mix(eucalyptus=.8, willow=.2), town=_mix(eucalyptus=.45, oak=.3, palm=.1, pine=.15), low="dry", tall=1 - 0.35 * dry)
    if a < 24:
        coast = elev < 60
        if dry > 0.8:
            return dict(land=_mix(olive=.6, oak=.2, palm=.2), river=_mix(palm=.55, tropical=.3, willow=.15), town=_mix(palm=.6, olive=.2, tropical=.2), low="dry", tall=.6)
        return dict(land=_mix(tropical=.88 if not coast else .68, palm=.07 if not coast else .32), river=_mix(tropical=.7, palm=.3), town=_mix(palm=.45, tropical=.55), low="shrub", tall=1)
    if med:
        cold = float(np.clip((a - 43) / 5, 0, 1))  # up the hill the olives stop and oaks and pines go on
        k = 1 - cold
        if cc in AMERICA:
            return dict(land=_mix(oak=.55, pine=.25 + .4 * cold, eucalyptus=.08 * k, dry=.08, spruce=.12 * cold), river=_mix(cottonwood=.4, willow=.2, oak=.3, eucalyptus=.1 * k),
                        town=_mix(oak=.4, palm=.2 * k + .01, eucalyptus=.15 * k + .01, cypress=.08, pine=.17), low="dry", tall=.72)
        return dict(land=_mix(oak=.46, pine=.24, umbrella=.09 * k + .005, olive=.14 * k + .005, cypress=.05 * k + .005), river=_mix(cottonwood=.45, willow=.2, oak=.35),
                    town=_mix(umbrella=.20, cypress=.17, olive=.22, pine=.12, oak=.22, palm=.07 * k + .001), low="dry", tall=.66)
    if a < (38 if west else 34):
        if dry > (0.5 if west else 0.75):
            return dict(land=_mix(olive=.65, palm=.15, dry=.2), river=_mix(palm=.4, cottonwood=.35, willow=.25), town=_mix(palm=.6, olive=.3, cypress=.1), low="dry", tall=.55)
        return dict(land=_mix(oak=.46, pine=.34, tropical=.14, palm=.06), river=_mix(oak=.5, willow=.15, cottonwood=.2, tropical=.15), town=_mix(oak=.55, palm=.2, pine=.25), low="shrub", tall=.95)
    if west or (dry > 0.6 and inland):
        # dry country with cold winters: needles on the slopes, cottonwood and willow along the rivers, little between
        high = float(np.clip((a - 50) / 12, 0, 1))
        wet = (1.0 if lat > 42 and lon < -121 else float(np.clip((wooded - 0.5) / 0.3, 0, 1))) if west and lon < -115 else 0
        warm = (1 - wet) * float(np.clip((49 - a) / 5, 0, 1)) if west else .4 * (1 - high)  # the low hot side is juniper and small pines, with no spruce
        return dict(land=_mix(pine=(.62 - .27 * high) * (1 - .45 * warm), spruce=(.18 + .42 * max(high, wet)) * (1 - warm) + .001, aspen=(.03 + .10 * high) * (1 - warm) + .001, oak=.10 * (1 - high) + .001, juniper=.50 * warm + .03, dry=.04),
                    river=_mix(cottonwood=.70, willow=.12, aspen=.01 + .06 * high, spruce=.001 + .14 * high, pine=.02),
                    town=_mix(cottonwood=.35, oak=.25 * (1 - high) + .02, spruce=.25, pine=.13, aspen=.1), low="dry", tall=.95)
    if a < 57:
        fir = float(np.clip((a - 47) / 10, 0, 1))  # oakwood giving way to needles northward and uphill
        return dict(land=_mix(oak=.72 - .42 * fir, aspen=.08 + .10 * fir, pine=.10 + .08 * fir, spruce=.04 + .34 * fir, cottonwood=.05), river=_mix(cottonwood=.30, willow=.22, oak=.36, aspen=.12),
                    town=_mix(oak=.72, aspen=.12, spruce=.08, pine=.05, cypress=.03), low="shrub", tall=1 - .1 * fir)
    cold = float(np.clip((a - 60) / 9, 0, 1))
    if cc in BIRCH and cold > .35:  # the woods' last trees toward the pole and up the fells are birches there, pines here and there
        return dict(land=_mix(aspen=.35 + .9 * cold, pine=.24, spruce=.42 * (1 - cold) + .02), river=_mix(aspen=.62, willow=.34, pine=.04), town=_mix(aspen=.7, spruce=.12, pine=.18), low="willow", tall=.85 - .45 * cold)
    return dict(land=_mix(spruce=.52, pine=.26 * (1 if north else .3) + .001, aspen=.20 + .3 * cold), river=_mix(aspen=.42, willow=.28, spruce=.24, cottonwood=.06), town=_mix(aspen=.5, spruce=.3, pine=.2), low="shrub", tall=.85 - .45 * cold)


def floras(lat: float, lon: float, elev: np.ndarray, cc: str | None, wooded: float) -> dict:
    """`flora` for each of many trees by the height each stands at: up a mountain the woods change."""
    step = 150.0
    at = np.rint(np.asarray(elev) / step).astype(int)
    bands, i = np.unique(at, return_inverse=True)
    every = [flora(lat, lon, b * step, cc, wooded) for b in bands]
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


def species(T: np.ndarray, fl: dict, river: np.ndarray, town: np.ndarray, dark: np.ndarray | None, rng, measured: int) -> np.ndarray:
    """A species for each tree (rows of x, z, height, crown radius): what grows there (`floras`), weighed by how tall and how slender it was
    measured to be, how dark its wood is from above (needles are), whether it stands by a river (0 to 1) or among houses.
    measured: 0 nothing, 1 its height, 2 its height and crown."""
    river, town = river[:, None], town[:, None]
    w = fl["land"] * (1 - river) * (1 - town) + fl["river"] * river * (1 - .5 * town) + fl["town"] * town * (1 - .5 * river)
    w = w * np.exp(1.7 * _patches(T[:, 0], T[:, 1], len(NAMES), rng))
    if measured:
        h, slim = np.maximum(T[:, 2:3], .5), np.log(T[:, 3:4] / np.maximum(T[:, 2:3], .5))
        up = np.log(h / (SHAPE[:, 0] * np.maximum(fl["tall"], .8)))  # a young tree is shorter than its kind gets, never much taller
        w = w * np.exp(-.5 * (np.where(up > 0, up / .32, up / .75)) ** 2) * (np.exp(-.5 * ((slim - np.log(SHAPE[:, 1])) / .62) ** 2) if measured > 1 else 1)
        small = np.clip((5.5 - h) / 2, 0, 1)
        w[:, [WILLOW]] += small * river * .5
        w[np.arange(len(T)), fl["low"]] += (np.clip((4 - h) / 1.5, 0, 1) * (1 - river) * .5)[:, 0]
    if dark is not None:
        w = w * np.exp(2.4 * (dark[:, None] - .5) * (SHAPE[:, 2] - .45))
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
