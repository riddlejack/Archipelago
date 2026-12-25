"""What years of weather make of any bare rock, worked out from its measured shape. A wall is not dark in stripes for being a wall: water comes over its brink where the ground above is lowest,
gathers in every shallow run on the way down, and where it seeps for days something black lives on it. Between the runs, a third of the wall and more, the stone is as it broke. So rain is let run
over the ground that is known (rills.py), and what much of it passes is stained: how much, how dark and in what hue follows from how often it rains and from how pale the stone is. This is the only
place where such stains are made up, for the ground's own mesh as well as for the walls that stand before it (cliffs.py), so a streak runs on from one to the other.

And a picture from above has a few points for a whole wall. Each of them, drawn out down it, is a stripe, and Half Dome was a curtain of them: along the slope such points are averaged as far as they
are drawn out down it (`level`), and what is told of a wall finer than that is told here."""

from __future__ import annotations

from concurrent.futures import ThreadPoolExecutor

import cv2
import numpy as np

from . import knolls, rills, surface

LUM = np.array([.3, .6, .1], np.float32)
DAY = 10.0  # metres of the satellite's own points


def _soft(a: np.ndarray, s: float) -> np.ndarray:
    return cv2.GaussianBlur(a.astype(np.float32), (0, 0), float(s)) if s > .3 else a.astype(np.float32)


def _step(a: float, b: float, x):
    t = np.clip((x - a) / (b - a), 0, 1)
    return t * t * (3 - 2 * t)


def lean(h: np.ndarray, cell: float) -> tuple[np.ndarray, np.ndarray, np.ndarray]:
    """How steep the ground is, metres to a metre, and which way along the slope is, to x and z."""
    gz, gx = np.gradient(_soft(h, 1.2), cell)
    much = np.hypot(gx, gz)
    own = np.maximum(much, 1e-3)
    return much, -gz / own, gx / own


def level(c: np.ndarray, h: np.ndarray, cell: float, px: float, rock: np.ndarray) -> np.ndarray:
    """Colours `c` of the ground `h`, out of a picture whose points are `px` metres wide, with those on steep `rock` (0 to 1) averaged along the wall."""
    much, ax, az = lean(h, cell)
    wide = np.clip((np.sqrt(1 + much**2) - 1.25) * 1.6 * px / cell, 0, 14).astype(np.float32)
    on = _step(.35, 1.0, wide) * rock
    if not (on > .02).any():
        return c
    n = h.shape[0]
    z, x = np.mgrid[0:n, 0:n].astype(np.float32)
    ax, az = (ax * wide).astype(np.float32), (az * wide).astype(np.float32)
    w = (rock * np.clip(much - .3, .02, 1)).astype(np.float32)
    held = np.dstack([c * w[..., None], w]).astype(np.float32)
    out = np.zeros_like(held)
    for k in np.linspace(-2, 2, 13):
        out += cv2.remap(held, x + ax * np.float32(k), z + az * np.float32(k), cv2.INTER_LINEAR, borderMode=cv2.BORDER_REPLICATE) * np.float32(np.exp(-k * k / 2))
    on = on[..., None].astype(np.float32)
    return c * (1 - on) + out[..., :-1] / np.maximum(out[..., -1:], 1e-6) * on


def evenly(c: np.ndarray, h: np.ndarray, cell: float, much: float = 1) -> np.ndarray:
    """Any other map of the ground `h` that is drawn out down its walls (how much sky a point sees, which way it leans), told no finer across them than down them: `level`, for `much` of its width."""
    q = c.astype(np.float32).reshape(*h.shape, -1)
    return level(q, h, cell, much * cell, _step(.8, 1.4, lean(h, cell)[0]).astype(np.float32)).reshape(c.shape)


def runs(h: np.ndarray, cell: float, steep: np.ndarray, seed: int = 0) -> tuple[np.ndarray, np.ndarray]:
    """Two maps of `steep` ground, 0 to 1. How much more water passes a place than passes the wall about it, as the share of all such places that see less: that is where dark curtains hang. And the
    threads in them, the same for runs no wider than a point or two."""
    if steep.sum() < 200:
        return (np.zeros(h.shape, np.float32),) * 2
    n, on, out = knolls.noise(h.shape, cell, ((1, 60), (.5, 8 * cell), (.4, 3 * cell)), seed), steep.astype(np.float32), []
    wet = cv2.dilate(steep.astype(np.uint8), np.ones((9, 9), np.uint8)) > 0
    for soft, every, rough, blur, about in ((max(2.6, 9 / cell), 2, .3, max(1.4, 4 / cell), max(24, 160 / cell)), (.6, 1, .08, .45, 14)):
        q = np.log1p(_soft(rills.run(_soft(h, soft) + rough * cell * n, cell, wet, every), blur))
        q -= _soft(q * on, about) / np.maximum(_soft(on, about), 1e-3)
        known = np.sort(q[steep][::max(1, int(steep.sum() // 20000))])
        out.append(np.interp(q, known, np.linspace(0, 1, len(known))).astype(np.float32) * on)
    return out[0], out[1]


def look(wet: float | None, colour) -> dict:
    """How water marks a stone of this colour where it rains on `wet` of the days: the `share` of a wall it reaches, how `dark` it leaves it (as a power of e), and in what `hue`; and how much paler than
    the whole what never gets any is."""
    l, wet = float(np.asarray(colour) @ LUM), .25 if wet is None else wet
    dry = float(np.clip((.2 - wet) / .1, 0, 1))
    hue = np.array([.95, 1, 1.04]) * (1 - dry) + np.array([1.05, .97, .95]) * dry  # (black with what lives in it; in a desert it is the varnish of iron and manganese)
    return dict(share=float(np.interp(wet, [.03, .2, .5], [.26, .32, .5])), dark=float(np.interp(l, [.04, .12, .28], [.18, .42, .7])), hue=hue / float(hue @ LUM), pale=float(np.interp(l, [.05, .3], [.04, .12])))


def stain(run: tuple, wall: np.ndarray, cell: float, how: dict, seed: int = 0) -> np.ndarray:
    """What to multiply a colour by where water runs so (`runs`), `wall` being how much of a wall the place is."""
    curtain, thread = run
    # (one wall hangs full of them and the next has none; and what seeps out of a ledge dries up some way below it)
    many = np.clip(.5 + .55 * knolls.noise(wall.shape, cell, ((1, 330), (.5, 120)), seed + 5), 0, 1.15)
    ends = np.clip(.75 + .6 * knolls.noise(wall.shape, cell, ((1, 70), (.7, 26)), seed + 6), 0, 1)
    edge = 1 - 1.5 * how["share"] * many
    dark = _step(edge, edge + .16, curtain) * (.45 + .55 * _step(.35, .8, thread)) * ends * wall
    pale = _step(.5, .2, curtain) * wall
    return (np.exp(-how["dark"] * dark + how["pale"] * pale)[..., None] * np.asarray(how["hue"]) ** dark[..., None]).astype(np.float32)


# How long a face of each kind stands before the next one breaks off: what crumbles is washed clean, or falls, before anything has blackened it
HOLDS = dict(granite=1., gneiss=1., karst=1., sandstone=1., limestone=.75, conglomerate=.8, basalt=.8, tuff=.6, slate=.45, turbidite=.4, chalk=.25)


def _how(w, colour) -> dict:
    told, wet = w.fact("rock"), w.fact("climate.wet")
    how, share = look(wet.value if wet else None, colour), (told.shares or {}) if told else {}
    all_ = sum(share.get(k, 0) for k in HOLDS)
    how["dark"] *= sum(share.get(k, 0) * v for k, v in HOLDS.items()) / all_ if all_ > .1 else .8
    return how


def _seed(w) -> int:
    return int(abs(w.frame.lat * 1e4) * 3 + abs(w.frame.lon * 1e4)) % 9973


def sheets(w) -> dict:
    """The run of water over every grid that has walls in it: name of the grid (a ring's number, or `sheet` and `ahead` in w.data), its Grid and `runs` of it."""
    if (got := getattr(w, "_runs", None)) is not None:
        return got

    def over(name):
        a = None if isinstance(name, int) else w.data.get(name)
        if a is None and not isinstance(name, int):
            return None
        g, h = (w.grids[name], w.ground[name]) if a is None else (a["grid"], a["ground"])
        steep = lean(h, g.cell)[0] > .8
        return (g, runs(h, g.cell, steep, _seed(w))) if steep.sum() * g.cell**2 > 1500 else None
    names = 0, 1, 2, "sheet", "ahead"
    with ThreadPoolExecutor(3) as hands:
        w._runs = {name: got for name, got in zip(names, hands.map(over, names)) if got is not None}
    return w._runs


def paint(w, name, c: np.ndarray, k: np.ndarray, px: float = DAY) -> np.ndarray:
    """The colours `c` of a grid as its rock wears them: `k` its classes, `px` how wide the points of the picture are that they come from. (Done as they are written out: whatever asks a ring for
    the colour of its rock, asks what was measured.)"""
    g = w.grids[name] if isinstance(name, int) else w.data[name]["grid"]
    h = w.ground[name] if isinstance(name, int) else w.data[name]["ground"]
    n, s = g.n, c.shape[0] / g.n
    if k.shape[0] != n:
        k = cv2.resize(k, (n, n), interpolation=cv2.INTER_NEAREST)
    much, _, _ = lean(h, g.cell)
    rock = _soft((k == surface.ROCK) & (much > .5), .7)
    if rock.sum() * g.cell**2 < 1500:
        return c
    was = c if s == 1 else cv2.resize(c, (n, n), interpolation=cv2.INTER_AREA)
    now = level(was, h, g.cell, max(px, g.cell), rock)
    if (run := sheets(w).get(name)) is not None:
        on = rock > .6
        wall = _step(.8, 1.5, much) * rock
        now = now * stain(run[1], wall, g.cell, _how(w, np.median(now[on], 0) if on.any() else c.reshape(-1, 3).mean(0)), _seed(w))
    more = now / np.maximum(was, 1e-4)
    if s != 1:
        more = cv2.resize(more, c.shape[1::-1], interpolation=cv2.INTER_LINEAR)
    return np.clip(c * more, .004, .92).astype(np.float32)


def ran(w, name, x, y, z, N: np.ndarray, under: np.ndarray, noise: list, v: float, colour) -> np.ndarray:
    """The same for points of a wall's own mesh, whose corners stand `v` metres apart: what to multiply their colour by. `under` is how far below its brink each is. On a wall that stands upright the map
    has one point from top to foot, so how far down a curtain hangs, and the threads it ends in, are told here."""
    got = sheets(w).get(name)
    how, wall = _how(w, colour), np.clip((.62 - N[:, 1]) / .3, 0, 1)
    a = max(1.1, 2.6 * v)
    fine = .5 + .8 * noise[1](x / (2.2 * a), y / 340, z / (2.2 * a)) + .45 * noise[2](x / a, y / 150, z / a)
    if got is None:
        curtain, thread = np.clip(.5 + .75 * noise[2](x / 31, y / 900, z / 31), 0, 1), fine
    else:
        g, maps = got
        curtain, thread = (g.sample(q, x, z) for q in maps)
        thread = .5 * thread + .5 * fine
    many = np.clip(.5 + .7 * noise[0](x / 160, y / 700, z / 160), 0, 1.15)
    ends = np.clip(.8 + .8 * noise[0](x / 23, y / 70, z / 23), 0, 1) * np.exp(-np.maximum(under, 0) / 320) * np.clip(under / 2 + .3, 0, 1)
    edge = 1 - 1.5 * how["share"] * many
    dark = _step(edge, edge + .16, curtain + .12 * (fine - .5)) * (.35 + .65 * _step(.35, .8, thread)) * ends * wall
    pale = _step(.5, .2, curtain) * wall
    return np.exp(-how["dark"] * dark + how["pale"] * pale)[:, None] * np.asarray(how["hue"]) ** dark[:, None]
