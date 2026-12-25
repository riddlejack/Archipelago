"""Where a river ran on the day of an old photo. Rivers move: the bank that stands in today's survey may have been open water then, or a
wood. The photo shows the water's edge to a pixel, and the river of today, laid into the photo, says where to look for it."""

from __future__ import annotations

import numpy as np

WIDE = 1280  # pixels across, the picture it is looked for in
MOVED = 60.0  # metres a bank may have moved
FARTHEST = 1500.0  # metres from the lens
LOW = 5.0  # metres over the water: what stands higher was no river bed
SHELVES = 3.0  # metres over the water: today's ground up to here behind a shore that stood further in was laid down since


ISLET = 400.0  # square metres
SMOOTH = 6.0  # metres: a shore bends no sharper than about this
MOST, LEAST = 1.35, 150.0  # nothing may stand this much nearer than the ground; and the fewest square metres that are news


def _laid(c, P: np.ndarray, cell: float, land: np.ndarray, slack: float) -> np.ndarray:
    """The pixels that squares of level ground at `P`, `cell` metres across, cover where no hill hides them."""
    import cv2
    h, w = land.shape
    out = np.zeros((h, w), np.uint8)
    px, d = c.project(P)
    on = (d > 1) & (d < FARTHEST) & (px[:, 0] >= 0) & (px[:, 0] < w) & (px[:, 1] >= 0) & (px[:, 1] < h)
    px, d = px[on].astype(int), d[on]
    on = np.abs(land[px[:, 1], px[:, 0]] * d - 1) < slack
    for (x, y), r in zip(px[on], c.f * cell / d[on]):
        cv2.ellipse(out, (int(x), int(y)), (int(np.ceil(r * .75)), max(1, int(r * .3))), 0, 0, 360, 1, -1)
    return out > 0


def _cells(w, r: int):
    """Of the ring `r`: today's water, the low ground beside it, and every cell's place at the height of that water."""
    from . import nd as ndimage
    wet, level = w.data["water_wet"][r], w.data["water_level"][r]
    if wet is None or not np.any(wet):
        return None
    g, wet = w.grids[r], np.asarray(wet) > 0
    away, at = ndimage.distance_transform_edt(~wet, return_indices=True)
    high = np.nan_to_num(np.asarray(level, np.float32))[tuple(at)]
    x, z = np.broadcast_arrays(*g.centres())
    beside = ~wet & (away * g.cell < MOVED) & (w.ground[r] - high < LOW)
    return wet, beside, np.dstack([x, high, z])


def water(w, u: dict, image: np.ndarray) -> np.ndarray | None:
    """Which pixels of the photo (`WIDE` across) show the river, or None if it shows none worth asking."""
    import cv2
    if not w.data.get("water_wet"):
        return None
    h, S = round(WIDE * image.shape[0] / image.shape[1]), WIDE
    c = u["camera"].scaled(S)
    land = cv2.resize(u["land"].astype(np.float32), (S, h))
    now, may = np.zeros((h, S), bool), np.zeros((h, S), bool)
    for r in (0, 1):
        if (q := _cells(w, r)) is None:
            continue
        wet, beside, P = q
        if r:  # what the finer ring has is told by it
            inner = w.grids[0].contains(P[..., 0], P[..., 2])
            wet, beside = wet & ~inner, beside & ~inner
        now |= _laid(c, P[wet], w.grids[r].cell, land, .12)
        may |= _laid(c, P[beside], w.grids[r].cell, land, .12)
    if now.sum() < 2000:
        return None
    v = cv2.resize(image, (S, h), interpolation=cv2.INTER_AREA).astype(np.float32)
    v = np.log((v if v.ndim == 2 else v.mean(-1)) + 4)
    # water beside trees that stand before it: of the two tones in the river's place, the smoother
    n, edge = np.histogram(v[now], 64)
    mid = (edge[1:] + edge[:-1]) / 2
    a, s = np.cumsum(n) / n.sum(), np.cumsum(n * mid) / n.sum()
    apart = (s[-1] * a - s) ** 2 / np.maximum(a * (1 - a), 1e-6)
    cut = edge[int(np.argmax(apart[:-1])) + 1]
    fine = v - cv2.GaussianBlur(v, (0, 0), 4)
    rough = cv2.GaussianBlur(fine * fine, (0, 0), 3)
    sides = [now & (v > cut), now & (v <= cut)]
    light = v[now].mean() > 0
    if min(q.sum() for q in sides) > .04 * now.sum() and abs(v[sides[0]].mean() - v[sides[1]].mean()) > .5:
        score = [q.sum() / (np.median(rough[q]) + 1e-3) ** .5 for q in sides]
        light = score[0] >= score[1]
        other = (v <= cut) if light else (v > cut)
        other = cv2.morphologyEx(other.astype(np.uint8), cv2.MORPH_OPEN, np.ones((3, 3), np.uint8)) > 0
    else:
        other = np.zeros_like(now)
    disc = lambda n: cv2.getStructuringElement(cv2.MORPH_ELLIPSE, (2 * n + 1, 2 * n + 1))
    shrink = lambda m, n: cv2.erode(m.astype(np.uint8), disc(n)) > 0
    sure = shrink(now & ~other, 2) & ~shrink(~(now | may), 0)
    mark = np.zeros((h, S), np.int32)
    mark[~cv2.dilate((now | may).astype(np.uint8), disc(3)).astype(bool)] = 1  # never a river
    mark[shrink(other, 1)] = 1
    core = cv2.distanceTransform((now & ~other).astype(np.uint8), cv2.DIST_L2, 3)
    mark[sure & (core > np.minimum(12, .5 * cv2.dilate(core, disc(20))))] = 2
    other = cv2.morphologyEx((other | (may & (v <= cut if light else v > cut))).astype(np.uint8), cv2.MORPH_OPEN, np.ones((3, 3), np.uint8)) > 0
    mark[other & (mark == 0) & ~now] = 1  # a bush on the bank
    place = now | may

    def even(a):
        lo, hi = np.percentile(a[place], (1, 99))
        return np.clip((a - lo) / max(hi - lo, .1) * 255, 0, 255).astype(np.uint8)
    # its tone, that of the ground about it (gravel is as pale as water, but bushes stand on it), and how broken it is
    cv2.watershed(np.dstack([even(cv2.bilateralFilter(v, 7, .35, 3)), even(cv2.GaussianBlur(v, (0, 0), 4)), even(np.log(rough + 1e-3))]), mark)
    return mark == 2


def bed(w, u: dict) -> np.ndarray:
    """Which pixels of the photo (`WIDE` across) have the river behind them, whatever stands before it."""
    import cv2
    h, w_ = u["land"].shape
    c, land = u["camera"].scaled(WIDE), cv2.resize(u["land"].astype(np.float32), (WIDE, round(WIDE * h / w_)))
    out = np.zeros(land.shape, bool)
    for r in (0, 1):
        if (q := _cells(w, r)) is not None:
            wet = q[0] & ~w.grids[0].contains(q[2][..., 0], q[2][..., 2]) if r else q[0]
            out |= _laid(c, q[2][wet], w.grids[r].cell, land, .12)
    return cv2.morphologyEx(out.astype(np.uint8), cv2.MORPH_CLOSE, np.ones((5, 5), np.uint8)) > 0


def _tidy(by, m: np.ndarray, times: int = 2) -> np.ndarray:
    """Opened or closed as if the river went on past the grid's rim, which is no bank: shaved off there, it ends in a line drawn across the water."""
    return by(np.pad(m, times + 1, mode="edge"), iterations=times)[times + 1:-times - 1, times + 1:-times - 1]


def read(w, u: dict, image: np.ndarray) -> dict | None:
    """What a photo shows of the river: its pixels (`seen`), and the cells of the near ring that were water then and are land today
    (`wet`), or the other way round (`dry`). None if there is no river in it."""
    import cv2
    from . import nd as ndimage
    seen = water(w, u, image)
    if seen is None:
        return None
    g, (now, beside, P) = w.grids[0], _cells(w, 0) or (None, None, None)
    wet, dry = np.zeros((g.n, g.n), bool), np.zeros((g.n, g.n), bool)
    if now is None:
        return dict(seen=seen, grid=g, wet=wet, dry=dry, much=0.0)
    h, S = seen.shape
    c, near = u["camera"].scaled(S), cv2.resize(u["free"].astype(np.float32), (S, h))
    i, j = np.nonzero(now | beside)
    px, d = c.project(P[i, j])
    on = (d > 1) & (d < FARTHEST) & (px[:, 0] >= 0) & (px[:, 0] < S) & (px[:, 1] >= 0) & (px[:, 1] < 1.6 * h)  # (and what lies under the frame)
    i, j, px, d = i[on], j[on], px[on].astype(int), d[on]
    under = px[:, 1] >= h
    y = np.minimum(px[:, 1], h - 1)
    shows, open_ = seen[y, px[:, 0]] & ~under, ~under & (near[y, px[:, 0]] * d < MOST)
    # what rises from the lower edge of the frame is trees on the near bank, and the river runs on behind them
    before = ~cv2.morphologyEx(seen.astype(np.uint8), cv2.MORPH_CLOSE, np.ones((5, 5), np.uint8)).astype(bool)
    top = np.where(before.all(0), 0, h - np.argmin(before[::-1], 0))
    behind = (px[:, 1] >= top[px[:, 0]]) & (top[px[:, 0]] > .7 * h)
    # but between them it is seen down to the bank they stand on: where no gap shows any lower, the ground begins (further up a wood hides it all)
    foot = ndimage.gaussian_filter1d(ndimage.percentile_filter(np.where(top > .7 * h, top, 0), 85, round(.1 * S)).astype(float), .01 * S, mode="nearest")
    shore = np.where((foot > .9 * h) & (foot < h - 3), foot - 1, np.inf)[px[:, 0]]
    wet[i, j] = shows & beside[i, j]
    dry[i, j] = now[i, j] & (~shows & open_ & ~behind | (px[:, 1] > shore))
    # an islet of today's that the photo has water over is gone whole, however small
    lab, n = ndimage.label(~now)
    size = np.bincount(lab.ravel(), minlength=n + 1) * g.cell**2
    asked, gone = (np.bincount(lab[i, j], v, minlength=n + 1) for v in ((~under).astype(float), shows.astype(float)))
    islets = ((size < ISLET) & (gone > .6 * np.maximum(asked, 1)) & (np.arange(n + 1) > 0))[lab]
    for m, of in ((wet, now), (dry, beside)):  # only what joins on to the bank of today, and is more than an edge drawn a little out
        m &= _tidy(ndimage.binary_opening, m)
        lab, n = ndimage.label(_tidy(ndimage.binary_closing, m))
        if n:
            size, joins = np.bincount(lab.ravel()) * g.cell**2, np.zeros(n + 1, bool)
            joins[np.unique(lab[ndimage.binary_dilation(of, iterations=4)])] = True
            m[:] = ((size > LEAST) & joins & (np.arange(n + 1) > 0))[lab]
    wet |= islets
    moved = wet | dry
    much = float(moved.sum() * g.cell**2)
    if moved.any():  # bushes that hang over the water cut teeth into the shore, all pointing away from the lens: a river draws no such line
        soft = lambda m, by: ndimage.gaussian_filter(m.astype(np.float32), by / g.cell, mode="nearest") > .5
        ran = (now | wet) & ~dry
        # (today's survey has its own, where the laser missed the edge between two sweeps)
        broad = ndimage.binary_dilation(ndimage.distance_transform_edt(now) * g.cell > 2.2 * SMOOTH, iterations=round(3 * SMOOTH / g.cell))
        by = ndimage.distance_transform_edt(~moved) * g.cell < 1.5 * SMOOTH
        ran = np.where(by, soft(ran, SMOOTH), np.where(broad, soft(ran, .5 * SMOOTH), ran))
        wet, dry = ran & ~now, now & ~ran
    return dict(seen=seen, grid=g, wet=wet, dry=dry, much=much)


def then(w, g, wet: np.ndarray, level: np.ndarray, ground: np.ndarray) -> tuple[np.ndarray, np.ndarray, np.ndarray] | None:
    """The river of one ring as the photo has it: what is wet, the cells that have become so, and the ground, with a flat of stones where the
    water has gone."""
    from . import nd as ndimage
    q = w.data.get("channel")
    if not q or not wet.any():
        return None
    x, z = (np.asarray(v, float) for v in np.broadcast_arrays(*g.centres()))
    in_ = q["grid"].contains(x, z)
    on = lambda m: in_ & (q["grid"].sample(m.astype(np.float32), x, z) > .5)
    more, less = on(q["wet"]) & ~wet, on(q["dry"]) & wet
    if not (more | less).any():
        return None
    new = (wet | more) & ~less
    # specks of dry ground out in the stream, where a survey met a snag or a standing wave
    lab, n = ndimage.label(~new)
    if n:
        speck = np.append(True, np.bincount(lab.ravel(), minlength=n + 1)[1:] * g.cell ** 2 > 150)[lab]
        more, new = more | ~speck & in_, new | ~speck & in_
    off, at = ndimage.distance_transform_edt(~new, return_indices=True)
    off = off * g.cell
    high = np.where(wet, level, 0)[tuple(ndimage.distance_transform_edt(~wet, return_distances=False, return_indices=True))]
    flat = high + .05 + .035 * np.minimum(off, 25)
    ground = np.where(less, np.maximum(ground, flat), np.where(more, np.minimum(ground, high - .05), ground))
    # where it has grown into the land, today's ground would stand over it in a step: a bar shelves, and what is higher than a bar stays a bluff
    shelf = high + .05 + .07 * off + .25 * np.maximum(off - 18, 0)
    ground = np.where(~new & more[tuple(at)] & (ground - high < SHELVES + .1 * off), np.minimum(ground, shelf), ground)
    return new, more, ground.astype(np.float32)
