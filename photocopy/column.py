"""The pile of beds a layered land is cut from. In flat rock each bed is a cliff or a slope of its own colour at one height for miles, but for a
gentle dip and a fault or two. A survey that knows the ground to a metre therefore knows the pile: lay every slope back to the height it was
laid down at, and the hard beds, the soft ones and their colours can be read off, far finer than any one hillside is drawn."""

from __future__ import annotations

import numpy as np
from . import nd as ndimage

from . import cliffs, dress, relief, surface
from .raster import Grid

BIN = 2.0  # metres of height to a step of the pile
SIDE = 1024.0  # metres over which the beds may be warped


def steepness(h: np.ndarray, cell: float) -> tuple[np.ndarray, np.ndarray]:
    """How much steeper each point is than the slope round it, and where there is a slope to speak of."""
    gy, gx = np.gradient(h, cell)
    s = np.arctan(np.hypot(gx, gy)).astype(np.float32)
    broad = ndimage.gaussian_filter(s, 150 / cell)
    return s - broad, (broad > .3) & (broad < 1.3)


def _told(y: np.ndarray, d: np.ndarray, step: float) -> float:
    """The share of the steepness that height alone explains."""
    q = ((y - y.min()) / step).astype(int)
    n = np.maximum(np.bincount(q), 1)
    m = np.bincount(q, d) / n
    return float((n * m * m).sum() / max(float((d * d).sum()), 1e-9))


def _plane(y, d, x, z) -> tuple[float, float, float]:
    best = _told(y, d, 6), 0.0, 0.0
    for step in (.01, .0035, .0012):
        a0, b0 = best[1:]
        best = max([best] + [(_told(y + a * x + b * z, d, 6), a, b) for a in a0 + np.arange(-4, 5) * step for b in b0 + np.arange(-4, 5) * step])
    return best


def _pile(y, v, low: float, n: int, soft: float = .7) -> tuple[np.ndarray, np.ndarray]:
    """The mean of v in each step of height, and how much ground each step has."""
    q = np.clip(((y - low) / BIN).astype(int), 0, n - 1)
    c = ndimage.gaussian_filter1d(np.bincount(q, minlength=n).astype(np.float32), soft)
    v = v[:, None] if v.ndim == 1 else v
    m = np.stack([ndimage.gaussian_filter1d(np.bincount(q, v[:, k], n), soft) for k in range(v.shape[1])], 1) / np.maximum(c, 1e-3)[:, None]
    return m, c


def _bedless(y: np.ndarray, d: np.ndarray, low: float, n: int) -> np.ndarray:
    """0 to 1 for each step of the pile: whether it is rock without beds. Under the layers of a deep canyon lies what was there before them, granite and schist: as steep and as
    broken as they are, but how high a place lies there tells nothing of where its cliffs stand."""
    at, half, out = low + (np.arange(n) + .5) * BIN, 45.0, np.zeros(n, np.float32)
    order = np.argsort(y)
    y, d = y[order], d[order]
    mid = np.arange(low + half, low + n * BIN, 20.)
    got = np.zeros(len(mid), bool)
    for i, m in enumerate(mid):
        a, b = np.searchsorted(y, (m - half, m + half))
        if b - a > 800:
            e = d[a:b] - d[a:b].mean()
            got[i] = e.std() > .18 and _told(y[a:b], e, 4) < .02 + 40 / (b - a)
    who, m = ndimage.label(got)
    for k in range(1, m + 1):  # a hundred metres of it, at the foot of the pile or not far above: the river's edge is a step of its own
        i = np.flatnonzero(who == k)
        if mid[i[-1]] - mid[i[0]] >= 80 and mid[i[0]] - y[0] < 260:
            out[at < mid[i[-1]] + half * .6] = 1
    return ndimage.gaussian_filter1d(out, 4 / BIN)


def _one_wall(h: np.ndarray, y: np.ndarray, cell: float, low: float, hard: np.ndarray, least: float = 55.0) -> np.ndarray | None:
    """Metres to add, place by place, so that every great wall about stands where the greatest of the pile does (`y`: heights in it). Round Monument Valley the same sandstone stands up in the
    mesas two hundred metres higher than in the buttes beside them."""
    tall = walls(hard)
    if tall.max() < least:
        return None
    on = np.flatnonzero(tall == tall.max())
    foot, top = low + on[0] * BIN, low + (on[-1] + 1) * BIN
    k = max(1, round(24 / cell))
    small = tuple(v // k + 1 for v in h.shape)
    add, there = np.zeros(small, np.float32), np.zeros(small, np.float32)
    lab, _ = ndimage.label(ndimage.binary_closing(np.hypot(*np.gradient(h, cell)) > 1), np.ones((3, 3)))
    for i, box in enumerate(ndimage.find_objects(lab), 1):
        if max(q.stop - q.start for q in box) * cell < least:
            continue
        me = lab[box] == i
        a, b = np.quantile(y[box][me], (.05, .97))
        if me.sum() * cell * cell < 6000 or b - a < max(least, .6 * (top - foot)):
            continue
        same = min(b, top) - max(a, foot) >= .6 * min(b - a, top - foot)
        r, c = np.nonzero(me)
        at = (r + box[0].start) // k, (c + box[1].start) // k
        np.add.at(there, at, 1)
        np.add.at(add, at, 0 if same else foot - a)
    if not add.any():
        return None
    q = [sum(w * ndimage.gaussian_filter(v, m / (k * cell)) for w, m in ((1, 300), (.1, 1200), (.01, 4000))) for v in (add, there)]
    out = q[0] / np.maximum(q[1], 1e-9)
    j, i = np.meshgrid(*(np.arange(v) / k for v in h.shape), indexing="ij", sparse=True)
    return ndimage.map_coordinates(out, np.broadcast_arrays(j, i), order=1, mode="nearest").astype(np.float32)


def learn(h: np.ndarray, x: np.ndarray, z: np.ndarray, cell: float, turns: int = 3) -> dict | None:
    """`dip`: metres to add to a height for each metre east and south; `warp`: more to add, on a coarse grid over the same ground;
    `low`: the height of the pile's foot; `hard`: how much steeper than its surroundings each step of it stands; `told`: how sure all this is."""
    d, on = steepness(h, cell)
    if on.mean() < .1:
        return None
    # the way the land leans is found on a share of it
    at = np.flatnonzero(on)
    at = at[:: max(1, len(at) // 200000)]
    d = d - float(d[on].mean())
    told, a, b = _plane(h.flat[at], d.flat[at], x.flat[at], z.flat[at])
    y = h + a * x + b * z
    low, n = float(y[on].min()) - 60, int((y[on].max() - y[on].min() + 120) / BIN) + 1
    k = max(1, int(round(SIDE / cell)))
    m = h.shape[0] // (k // 2) - 1
    warp = np.zeros((m, m), np.float32)
    shifts = np.arange(-30, 31)
    lay = lambda: ndimage.map_coordinates(warp, np.meshgrid(*[(np.arange(s) + .5) / (k // 2) - 1 for s in h.shape], indexing="ij"), order=1, mode="nearest") if m > 1 else np.full(h.shape, warp[0, 0])
    y_ = y
    for turn in range(turns):
        pile, c = _pile(y_.flat[at], d.flat[at], low, n, 1.5)
        pile = np.where(c > 20, pile[:, 0], 0)
        score, much = np.zeros((m, m, len(shifts)), np.float32), np.zeros((m, m), np.float32)
        for j in range(m):
            for i in range(m):
                box = np.s_[j * (k // 2):j * (k // 2) + k:2, i * (k // 2):i * (k // 2) + k:2]
                o = on[box]
                much[j, i] = o.mean()
                if o.sum() < 500:
                    continue
                q, w = ((y_[box][o] - low) / BIN).astype(int), d[box][o]
                got = np.bincount(np.clip(q, 0, n - 1), w, n)
                for t, s in enumerate(shifts):  # the sum of d times the pile, less what it would be of the pile alone
                    e = np.roll(pile, -s)
                    cnt = np.bincount(np.clip(q, 0, n - 1), minlength=n) if t == 0 else cnt
                    score[j, i, t] = (got * e).sum() / np.sqrt(max((cnt * e * e).sum(), 1e-6))
        score = ndimage.gaussian_filter(score, (.8, .8, 1)) - .002 * score.max() * np.abs(shifts)
        warp += shifts[score.argmax(-1)].astype(np.float32) * BIN  # each turn sets out from the last: beside a fault the beds lie a hundred metres off the way they lean elsewhere
        near = ndimage.gaussian_filter(much, 1)
        warp = ndimage.gaussian_filter(warp * much, 1) / np.maximum(near, 1e-3)
        y_ = y + lay()
    told = _told(y_.flat[at], d.flat[at], 4)
    pile, c = _pile(y_[on], d[on], low, n)
    # where the beds step down by more than any of those turns could find, one and the same wall stood twice in the pile, and neither time as tall as it is
    more = _one_wall(h, y_, cell, low, np.where(c > 40, pile[:, 0], 0))
    if more is not None:
        y2 = y_ + more
        low2, n2 = float(y2[on].min()) - 60, int((y2[on].max() - y2[on].min() + 120) / BIN) + 1
        if (told2 := _told(y2.flat[at], d.flat[at], 4)) > .99 * told:
            y_, told, low, n = y2, told2, low2, n2
            pile, c = _pile(y_[on], d[on], low, n)
    old = _bedless(y_.flat[at], d.flat[at], low, n)
    return dict(dip=(a, b), lay=(y_ - y).astype(np.float32), low=low, hard=(np.where(c > 40, pile[:, 0], 0) * (1 - old)).astype(np.float32), much=c, old=old, told=told, on=on, y=y_)


def colours(c: dict, h: np.ndarray, cell: float, sat: np.ndarray, high: float, way: float, turns: int = 10) -> np.ndarray:
    """The colour of each step of the pile where it stands as a cliff, and where it lies as a slope (2, n, 3). A satellite's pixel is wider than most
    beds are tall, but it is known which beds lie in it and how much of each: the colours sought are those that, blurred as it blurs, give back what it
    saw. The sun stood `high` degrees up toward `way` (radians from north) at the time."""
    light, lit = _light(h, cell, high, way)
    n, blur = len(c["hard"]), 5.5 / cell
    bare = sat / light[..., None]
    kind = _kind(h, cell)
    q = np.clip(((c["y"] - c["low"]) / BIN).astype(int), 0, n - 1)
    out = np.zeros((2, n, 3), np.float32)
    on = c["on"] & lit & (sat[..., 1] < 1.05 * sat[..., 0])  # what is green there is no rock
    if on.sum() < 500:
        on = c["on"] & lit
    usual, q0 = np.median(bare[on][::17], 0), q
    count = np.stack([ndimage.gaussian_filter1d(np.bincount(q[on], w[on], n), 1) for w in (kind, 1 - kind)])

    def lay(what: np.ndarray) -> np.ndarray:  # the mean of a picture over each step of each pile
        got = np.zeros((2, n, 3), np.float32)
        for k, w in enumerate((kind, 1 - kind)):
            for b in range(3):
                got[k, :, b] = ndimage.gaussian_filter1d(np.bincount(q[on], (what[..., b][on] * w[on]), n), 1)
        few = 30.0
        return (got + few * usual) / (count[..., None] + few)

    goal = lay(bare)
    out = goal.copy()
    for _ in range(turns):
        seen = _wear(out, q, kind)
        seen = np.stack([ndimage.gaussian_filter(seen[..., b], blur) for b in range(3)], -1)
        out = np.clip(out * np.clip(goal / np.maximum(lay(seen), .004), .8, 1.25), .02, .8)
        out = .9 * out + .1 * ndimage.gaussian_filter1d(out, 1.5, axis=1)
    # and what is green on a sliver is the bushes along its foot, sharpened: no cliff is much greener than the slope of its own height
    slope = ndimage.gaussian_filter1d(out[1], 4 / BIN, axis=0)
    lum = out[0] @ np.array([.3, .6, .1], np.float32)
    out[0] = np.minimum(out[0], 1.12 * slope / slope[:, :1] * out[0, :, :1])
    out[0] *= (lum / np.maximum(out[0] @ np.array([.3, .6, .1], np.float32), 1e-3))[:, None]
    # from above a cliff is a sliver, and how bright it is anybody's guess: as bright as the slopes above and below it, but for its own beds
    lum = out @ np.array([.3, .6, .1], np.float32)
    much = count + 1e-3
    soft = [ndimage.gaussian_filter1d(lum[k] * much[k], 40 / BIN) / ndimage.gaussian_filter1d(much[k], 40 / BIN) for k in (0, 1)]
    out[0] *= (.92 * soft[1] / np.maximum(soft[0], .01))[:, None]
    # sandstones and shales are red, white and green on one another; the beds of a grey land are all one stone, a little lighter or darker,
    # and any other colour in them is of what grows there
    c["gay"] = gay = float(np.interp(np.percentile((bare[..., 0] / np.maximum(bare[..., 2], 1e-3))[on][::7], 85), [1.6, 2.2], [0, 1]))
    lum = np.maximum(out @ np.array([.3, .6, .1], np.float32), 1e-3)
    much = count / np.maximum(count.sum(1, keepdims=True), 1e-3)
    mean = (lum * much).sum(1, keepdims=True)
    hue = out / lum[..., None]
    own = np.broadcast_to((hue * much[..., None]).sum(1, keepdims=True), (2, 1, 3)).copy()
    own = own * gay + (own * .5 + .5) * (1 - gay)
    # ten metres of ground are rock and the bushes and dust on it: bare, the stone of a cliff is as much redder than that as the dust is greyer
    for k, more in enumerate((.6, .05)):
        for q in (hue, own):
            q[k] = q[k] ** (1 + more * gay)
            q[k] /= np.maximum(q[k] @ np.array([.3, .6, .1], np.float32), 1e-3)[:, None]
    out = (own + (hue - own) * (.08 + .92 * gay)) * (mean * (lum / mean) ** (.45 + .55 * gay))[..., None]
    # what lies under the beds has none of their dye: gneiss and schist are grey, and dark, and stained only where the lowest bed washes down over them. In ten metres of a gorge the
    # satellite saw as much of the dust on its ledges, and of the light that red walls above threw down there
    old = np.asarray(c.get("old", 0), np.float32) * np.ones(n, np.float32)
    if old.max() > .5:  # (but a wall of dune sand three hundred metres high has no beds either, and is as red from orbit as what lies on it: Horseshoe Bend's was grey below a line)
        m = on & (old[q0] > .9)
        if m.sum() > 200:
            v = bare[m]
            v = v[(l := v @ np.array([.3, .6, .1], np.float32)) >= np.median(l)]
            old = c["grey"] = old * float(np.interp(np.median(v[:, 0] / np.maximum(v[:, 1], 1e-3)), [1.45, 1.57], [1, 0]))
    if gay > .3 and old.any():
        o, L = old[None, :, None], out @ np.array([.3, .6, .1], np.float32)
        grey = np.array([1.06, .98, 1.0], np.float32) * L[..., None] * np.array([.55, .72], np.float32)[:, None, None]
        out = out * (1 - .82 * o) + grey * .82 * o
    return out.astype(np.float32)


def walls(hard: np.ndarray) -> np.ndarray:
    """How tall the great wall is that each step of the pile stands in, metres, and 0 where the pile lies back: a mile of rock is a few dozen layers, some
    that stand up as one cliff for a hundred metres, some that go down by turns, and each breaks in its own way."""
    on = ndimage.gaussian_filter1d(hard, 4 / BIN) > .1
    on = ndimage.binary_opening(ndimage.binary_closing(on, iterations=int(5 / BIN)), iterations=int(5 / BIN))
    who, n = ndimage.label(on)
    tall = np.bincount(who, minlength=n + 1) * BIN
    tall[0] = 0
    return tall[who].astype(np.float32)


GREAT = (45.0, 24.0, 80.0)  # metres: a wall that rises so far within so much on the map is one, and the pile has a great one where that holds for so many metres of it


def great(c: dict, h: np.ndarray, x: np.ndarray, z: np.ndarray, cell: float) -> np.ndarray:
    """For each step of the pile, how tall the great wall is that it stands in, told by the walls themselves. How much steeper a bed stands than the land about (`hard`) does not tell it of a
    gorge: at Horseshoe Bend all that lies as low as those three hundred metres of dune sand is the gorge, so its wall was no steeper than usual, and got neither faces nor curtains."""
    n = len(c["hard"])
    gy, gx = np.gradient(h, cell)
    steep = np.hypot(gx, gy) > 1.2
    k = int(GREAT[1] / cell) | 1
    rise = ndimage.maximum_filter(np.where(steep, h, -1e9), k) - ndimage.minimum_filter(np.where(steep, h, 1e9), k)
    i = np.clip((height(c, x, h, z) - c["low"]) / BIN, 0, n - 1).astype(int)
    all_, tall = np.bincount(i[steep], minlength=n), np.bincount(i[steep & (rise > GREAT[0])], minlength=n)
    soft = lambda a: ndimage.gaussian_filter1d(a.astype(np.float64), 8 / BIN, mode="constant")
    share = soft(tall) / np.maximum(soft(all_), 1e-6)
    on = (share > .6) & (soft(all_) * cell * cell / BIN > 40)  # (a few metres of wall are no rule)
    who, m = ndimage.label(ndimage.binary_closing(on, iterations=int(12 / BIN)))
    run = np.bincount(who.ravel(), minlength=m + 1) * BIN
    run[0] = 0
    return np.where(run[who] >= GREAT[2], run[who], 0).astype(np.float32)


def tallest(c: dict) -> np.ndarray:
    """How tall the wall is that each step of the pile stands in, by either measure."""
    tall = walls(c["hard"])
    return tall if c.get("great") is None else np.maximum(tall, c["great"])


def _washed(c: dict, out: np.ndarray) -> np.ndarray:
    """The colours of the cliffs as rain leaves them. A satellite looks down on a wall and hardly sees it, least of all bed by bed; but a tall one is one stone, and the rain
    brings the colour of the beds above down over it: the great grey limestone of the Grand Canyon is red from the shales it stands under."""
    tall, w = tallest(c), np.array([.3, .6, .1], np.float32)
    lum = np.maximum(out @ w, 1e-3)
    hue, much = np.log(np.maximum(out / lum[..., None], 1e-3)), c["much"] + 1e-3
    wide = lambda a, k: ndimage.gaussian_filter1d(a * much[:, None], k / BIN, axis=0) / ndimage.gaussian_filter1d(much, k / BIN)[:, None]
    own, new, who = hue[0], hue[0].copy(), ndimage.label(tall > 0)[0]
    even = wide(own, 9.)
    for q in range(1, who.max() + 1):
        at = np.flatnonzero(who == q)
        m, up = (own[at] * much[at, None]).sum(0) / much[at].sum(), np.arange(at[-1] + 1, min(at[-1] + 1 + int(200 / BIN), len(own)))
        up = up[much[up] > 40]
        if len(up) > 5:  # it is the reddest of what lies above that stains, and the nearest most
            red = np.clip((own[up] - m)[:, 0], 0, None)
            k = np.exp(-(up - at[-1]) * BIN / 110) * red**2
            m = m + ((own[up] * k[:, None]).sum(0) / max(k.sum(), 1e-9) - m) * .85 * float(np.clip(red.max() / .08, 0, 1))
        t = np.interp(tall[at[0]], [12, 60], [.35, .85])
        new[at] = even[at] * (1 - t) + m * t
    new[who == 0] = .5 * even[who == 0] + .5 * own[who == 0]
    new = ndimage.gaussian_filter1d(new, 1, axis=0)
    # (a wall is as light as its beds are taken together, and each a little more or less)
    k = np.interp(tall, [0, 60], [.8, .45])
    lum0 = np.exp(np.log(lum[0]) * k + np.log(np.maximum(wide(lum[0][:, None], 14.)[:, 0], 1e-3)) * (1 - k))
    col = np.exp(new)
    out = out.copy()
    out[0] = col / np.maximum(col @ w, 1e-3)[:, None] * lum0[:, None]
    return out.astype(np.float32)


def _ruddy(c: np.ndarray) -> np.ndarray:
    """Red beds as red as they are. A satellite's square of ten metres on a cliff holds the pale dust of its ledges and the brush on them too, and red rock comes out as pink as
    brick washed with lime. What has little iron in it stays: so the grey, the cream and the red of a pile part again where one bed ends."""
    w = np.array([.3, .6, .1], np.float32)
    c = np.maximum(c, 1e-3)
    iron = c[..., 0] / c[..., 1]
    much = np.clip((iron - 1.42) / .33, 0, 1)
    more = iron ** (.42 * much)
    out = c * np.stack([more, np.ones_like(more), more ** -.12], -1)
    return (out * ((c @ w) / np.maximum(out @ w, 1e-3) * (1 - .3 * much))[..., None]).astype(np.float32)


def _of_iron(red: np.ndarray, was: np.ndarray, dry: float) -> np.ndarray:
    """In a desert all that lies about is one stone's crumbs: its slopes are as red as the sand at their foot (`cliffs._rusted`), and no wall is redder than sandstone is anywhere."""
    w, out = np.array([.3, .6, .1], np.float32), red.copy()
    rusted = cliffs._rusted(was[1]).astype(np.float32)
    redder = (rusted[:, 0] / rusted[:, 1] > red[1][:, 0] / red[1][:, 1])[:, None]
    out[1] = np.where(redder, red[1] + (rusted - red[1]) * dry, red[1])
    iron = out[..., 0] / out[..., 1]
    q = np.exp(np.log(np.minimum(3.0 / iron, 1)) * dry)
    new = out * np.stack([q, np.ones_like(q), q ** -.6], -1)
    return new * ((out @ w) / np.maximum(new @ w, 1e-6))[..., None]


def _light(h: np.ndarray, cell: float, high: float, way: float) -> tuple[np.ndarray, np.ndarray]:
    """How bright the sun and sky made each point beside level ground, as a pixel ten metres wide has it, and where it stood in the sun."""
    gy, gx = np.gradient(h, cell)
    a = np.radians(high)
    up = 1 / np.sqrt(1 + gx * gx + gy * gy)
    face = np.clip((np.sin(a) - (gx * np.sin(way) - gy * np.cos(way)) * np.cos(a)) * up, 0, None) / np.sin(a)
    dark = surface.shadow(h, cell, high, way)
    light = np.where(dark, 0, face) * .84 + .16
    s = 5.5 / cell
    return np.clip(ndimage.gaussian_filter(light, s), .2, 3), (ndimage.gaussian_filter(dark.astype(np.float32), s) < .1) & (light > .7)


def _kind(h: np.ndarray, cell: float) -> np.ndarray:
    """1 where rock stands bare as a cliff, 0 where it lies under its own rubble and bushes."""
    gy, gx = np.gradient(h, cell)
    s = np.hypot(gx, gy)
    return np.clip((s - .75) / .4, 0, 1).astype(np.float32)


def _wear(pile: np.ndarray, q: np.ndarray, kind: np.ndarray) -> np.ndarray:
    return pile[0][q] * kind[..., None] + pile[1][q] * (1 - kind[..., None])


def wear(c: dict, h: np.ndarray, y: np.ndarray, cell: float, sat: np.ndarray, high: float, way: float) -> np.ndarray:
    """The colour of the ground `h`, whose points lie at `y` in the pile: its own beds, sharp, as bright and as red as the satellite found them round there."""
    pile = c["colours"]
    light, lit = _light(h, cell, high, way)
    n = pile.shape[1]
    f = np.clip((y - c["low"]) / BIN - .5, 0, n - 1.001)
    i, t = f.astype(int), (f % 1)[..., None]
    kind = _kind(h, cell)
    mine = _wear(pile, i, kind) * (1 - t) + _wear(pile, i + 1, kind) * t
    bare = sat / light[..., None]
    lum = np.array([.3, .6, .1], np.float32)
    # how this place differs from the pile's usual, told by open slopes that lay fairly in the sun
    s, w = 60 / cell, (lit & (light > .8) & (light < 1.3) & (kind < .3)).astype(np.float32)
    d = ndimage.gaussian_filter(w, s)
    near = lambda v: (ndimage.gaussian_filter(v * w, s) + .02 * v) / (d + .02)
    turn = np.stack([near(np.minimum(bare[..., b], .6)) / np.maximum(near(mine[..., b]), .004) for b in range(3)], -1)
    much = turn @ lum
    old = np.asarray(c.get("grey", c.get("old", np.zeros(n))), np.float32)[i][..., None]
    dye = 1 + (np.clip(turn / much[..., None], .8, 1.25) - 1) * (1 - .8 * old)
    out = mine * dye * np.clip(much, .72, 1.3 - .3 * old[..., 0])[..., None]
    # and what the satellite has to say of single places it saw in the sun
    was = np.stack([ndimage.gaussian_filter(out[..., b], 5.5 / cell) for b in range(3)], -1)
    fine = np.clip(bare / np.maximum(was, .004), .6, 1.5)
    fair = np.clip((light - .8) / .2, 0, 1) * np.clip((1.5 - light) / .2, 0, 1) * lit * (1 - .7 * kind)
    out *= np.exp((.8 - .5 * old) * fair[..., None] * np.log(fine))
    grey = (out @ lum)[..., None]
    out = grey + (out - grey) * (1 - .22 * (1 - np.clip(kind, 0, 1)))[..., None]  # (rubble on a slope has come down from every bed above it, and is no bed's own red)
    return np.clip(out, .01, .92).astype(np.float32)


# ----------------------------------------------------------------------------------------------------------------- in a world

NATURAL = (surface.ROCK, surface.SOIL, surface.GRAVEL, surface.SCRUB, surface.GRASS, surface.FOREST)
LOOSE = (surface.SOIL, surface.GRAVEL, surface.SCRUB, surface.SAND, surface.ROCK)  # (what the ground wears between two walls that have a skin of their own is rubble as well)


def find(w, log=None) -> None:
    """Whether this land is layered (`w.data["layered"]`), and if so its pile of beds with their colours, `w.data["column"]`."""
    w.data["column"] = None
    sheets = [a for a in (w.data.get("ahead"), w.data.get("sheet")) if a and np.median(a["native"]) < 10]
    w.data["layered"] = max([q for a in sheets if (q := relief.layered(a["ground"], a["grid"].cell)) is not None], default=None)
    if w.data["layered"]:  # granite and gneiss have no beds. Ice cuts shoulders at one height into a valley of them, and Milford Sound got a stair of grass
        told = w.fact("rock")
        w.data["layered"] *= float(np.interp(sum(((told and told.shares) or {}).get(n, 0) for n in ("granite", "gneiss")), [.45, .75], [1, 0]))
    sun = surface.passing(w.data.get("passes"), w.frame.lat, w.frame.lon)
    if (w.data["layered"] or 0) < .2 or sun is None:
        return
    a = sheets[0]
    sat = a["sat"] if a.get("sat") is not None else _raw(w, a["grid"])
    c = None if sat is None else learn(a["ground"], *a["grid"].centres(), a["grid"].cell)
    if c is None or c["told"] < .15:
        return
    fine = w.data.get("sheet") or a
    c["great"] = great(dict(c, grid=a["grid"]), fine["ground"], *fine["grid"].centres(), fine["grid"].cell)
    c["colours"] = colours(c, a["ground"], a["grid"].cell, sat, *sun)
    if c["gay"] > 0:
        c["colours"] += (_washed(c, c["colours"]) - c["colours"]) * c["gay"]
    c["colours"] = _of_iron(_ruddy(c["colours"]), c["colours"], cliffs._desert(w))
    if c["old"].max() > .5:  # it is all one rock, whatever bush or shade a satellite's square had in it at one height or another
        k = (c["old"] * (c["much"] + 1e-3))[:, None]
        for q in c["colours"]:
            q += ((q * k).sum(0) / k.sum() - q) * c["old"][:, None]
    w.data["column"] = dict(grid=a["grid"], sun=sun, grey=c.get("grey", c["old"]), **{k: c[k] for k in ("old", "dip", "lay", "low", "hard", "much", "told", "colours", "gay", "great")})
    tall = (c["much"] > 40).sum() * BIN
    w.note("layers of the rock", "surveyed", "the elevation survey and Sentinel-2", f"{tall:.0f} m of beds laid back to where they formed; height alone tells {c['told']:.0%} of where cliffs stand")
    if log:
        log(f"layered land: {tall:.0f} m of beds, dipping {np.degrees(np.arctan(np.hypot(*c['dip']))):.1f} degrees")


def _raw(w, g: Grid) -> np.ndarray | None:
    """The middle ring's satellite picture as it came, on a finer sheet."""
    sat = w.data.get("sat_mid")
    if sat is None:
        return None
    x, z = g.centres()
    return np.stack([w.grids[1].sample(sat[..., b], x, z) for b in range(3)], -1).astype(np.float32)


def strip(c: dict, seed: int = 0, n: int = 4096) -> np.ndarray:
    """The pile from bottom to top as the viewer reads it at every pixel, finer than any map of the ground: how each step of it differs in colour
    from some ten metres about it (128 is not at all), and in a fourth channel how much steeper it stands (above 128). Three lines: bare rock, slopes,
    and how the two differ at each height, with how much the rock there has no beds in its fourth channel (128 is not at all, and
    less than that how much it is one great wall). A slope lies under what fell from the beds, so little of them shows in it. Beds thinner than the survey tells apart are made up, thick and
    thin as beds come: thin ones where the land steps down by turns, and few and thick in what stands as one great wall."""
    rng, m = np.random.default_rng(seed), c["colours"].shape[1]
    s = (np.arange(n) + .5) * m * BIN / n
    wide = 12 * n / (m * BIN)
    soft = lambda a, k: ndimage.gaussian_filter1d(a, k, axis=0, mode="nearest")
    at = np.arange(m) * BIN + BIN / 2
    hard = np.interp(s, at, c["hard"])
    tall = np.interp(s, at, tallest(c))
    thick = np.interp(tall, [0, 15, 50, 110], [1, 1.7, 3.4, 8])
    slight = np.interp(tall, [30, 100], [1, .5])  # and in one great wall they hardly differ
    u = np.cumsum(1 / thick) * m * BIN / n
    top = np.cumsum(np.exp(rng.normal(.55, .8, 4 * m)).clip(.6, 9))
    bed = np.searchsorted(top, u)
    holds = rng.standard_normal(4 * m + 1)
    own, over = holds[bed], np.clip((holds[bed + 1] - holds[bed]) / 1.6, 0, 1)  # a bed that holds throws its shade on a weaker one under it
    under = (top[bed] - u) * thick
    shut = np.exp(-(under / .5) ** 2) * (.3 + .7 * over) + .6 * over * np.exp(-under / np.minimum(.8 * thick, 2.6))
    shut *= slight
    fine = (own - soft(own, wide)) * slight
    old = np.interp(s, at, c["old"]) if c.get("old") is not None else np.zeros(n)
    fine, shut = fine * (1 - old), shut * (1 - old)
    lean = np.clip((hard - soft(hard, wide)) * 1.6 + .10 * fine - .35 * shut, -1, 1)
    out, sides = [], []
    for k, q in enumerate(c["colours"]):
        q = np.log(np.maximum(np.stack([np.interp(s, at, q[:, b]) for b in range(3)], 1), .01))
        d = np.exp((q - soft(q, wide)) * (1.2 - .7 * k) + ((.10 * fine - .28 * shut) * (1 - .85 * k))[:, None])
        out.append(np.column_stack([d * 128, 128 + 127 * lean * (1 - .5 * k)]))
        sides.append(soft(q, wide))
    one = soft(np.interp(tall, [50, 110], [0, 1]), 3 * n / (m * BIN)) * (1 - old)  # (below 128: how much it stands as one great wall of one stone)
    out.append(np.column_stack([np.exp(sides[0] - sides[1]) * 128, 128 + 127 * np.where(old > .02, old, -one)]))
    return np.clip(np.stack(out) + .5, 0, 255).astype(np.uint8)


def pack(w, out) -> dict | None:
    """The bundle's `column`: the height in the pile of a point is its own and what `dip` adds to the metre east and south, and `lay` at that place."""
    c = w.data.get("column")
    if c is None:
        return None
    g, k = c["grid"], 256.0
    x, z = Grid(g.half, int(2 * g.half / k), g.cx, g.cz).centres()
    lay = g.sample(ndimage.gaussian_filter(c["lay"], 64 / g.cell), x, z)
    return dict(lines=3, beds=out.bin("column", strip(c, int(abs(w.frame.lat * 1e4)))), low=c["low"], high=c["low"] + c["colours"].shape[1] * BIN, dip=[round(q, 5) for q in c["dip"]],
                lay=dict(n=len(x), half=g.half, cx=g.cx, cz=g.cz, metres=np.rint(lay).astype(int).ravel().tolist()))


def height(c: dict, x, y, z) -> np.ndarray:
    """How high in the pile a point of the world lies."""
    return y + c["dip"][0] * x + c["dip"][1] * z + c["grid"].sample(c["lay"], x, z)


def stands(c: dict, x, y, z) -> np.ndarray:
    """How tall the wall is that the bed at each point belongs to: `walls`."""
    return np.interp((height(c, x, y, z) - c["low"]) / BIN - .5, np.arange(len(c["hard"])), tallest(c))


def over_foot(c: dict, x, y, z) -> np.ndarray:
    """How many metres over the foot of its wall each point lies."""
    tall = tallest(c)
    new = np.concatenate([[True], tall[1:] != tall[:-1]])
    foot = np.maximum.accumulate(np.where(new, np.arange(len(tall)), 0))
    s = (height(c, x, y, z) - c["low"]) / BIN
    return (s - foot[np.clip(s.astype(int), 0, len(tall) - 1)]) * BIN


def rock(c: dict, x, y, z) -> tuple[np.ndarray, np.ndarray]:
    """The colour of bare rock at points of the world, and of the slope that covers it."""
    s = (height(c, x, y, z) - c["low"]) / BIN - .5
    at = np.arange(c["colours"].shape[1])
    return tuple(np.stack([np.interp(s, at, p[:, b]) for b in range(3)], 1) for p in c["colours"])


def paint(w, g: Grid, h: np.ndarray, was: np.ndarray, classes: np.ndarray, sat: np.ndarray | None = None) -> np.ndarray:
    """The colours `was` of the ground `h`, and on open slopes of layered land those of its beds."""
    c = w.data.get("column")
    sat = _raw(w, g) if sat is None else sat
    if c is None or sat is None:
        return was
    x, z = g.centres()
    _, on = steepness(h, g.cell)
    own = wear(c, h, height(c, x, h, z), g.cell, sat, *c["sun"])
    if (red := cliffs.rusty(w)[0]) > 0:  # what the satellite says of a slope is salmon, and the sand beside it has long been told so (cliffs.crumbs): Horseshoe Bend had tan slopes between orange flats
        loose = np.isin(classes, LOOSE)
        own[loose] += red * (cliffs._rusted(own[loose]) - own[loose])
    out = dress.dress(own, classes, dress.tints(w.data.get("seen", {}), w.data.get("witness")))
    open_ = np.isin(classes, NATURAL)
    share = np.clip(ndimage.gaussian_filter(on.astype(np.float32), 12 / g.cell) * 1.6 - .3, 0, 1) * ndimage.uniform_filter(open_.astype(np.float32), 3) * open_
    return was + (out - was) * share[..., None]
