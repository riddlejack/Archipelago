"""Where a wall really stands. A survey from the air sees the top of a cliff and its foot, and draws a slope between them; photographs taken
from the side see the wall itself. Where one was measured that way, every height of the survey's slope is moved to where the rock is, and what
the survey got wrong there, from brink to foot, is taken to be what it gets wrong on the other walls of the place."""

from __future__ import annotations

import math
import warnings

import numpy as np
from . import nd as ndimage
from scipy.spatial import cKDTree

from . import stones, strand, trees

STEP = .5  # metres, along the wall and up it, at which its place is kept
REACH = 26.0  # metres before and behind the measured line that belong to it
MOST = 9.0  # a survey is never further out than this; what says so is another wall


def measure(w, land, log=None) -> None:
    """`w.data["upright"]`, from every measured wall in `w.data["walls"]` that knows where it stands. `land(x, z)` is the surveyed height."""
    w.data["upright"] = None
    walls, usual = [], []
    for s in [q for one in (w.data.get("walls") or {}).values() for q in one]:
        if not s.get("true") or s.get("path") is None or s.get("stands") is None or s.get("about"):  # one photo takes the wall's place from the survey
            continue
        k = round(STEP / s["px"])
        H, W = (n // k * k for n in s["bare"].shape)
        o = np.where(s["bare"], s["stands"].astype(np.float32), np.nan)[:H, :W].reshape(H // k, k, W // k, k).transpose(0, 2, 1, 3).reshape(H // k, W // k, -1)
        with warnings.catch_warnings():
            warnings.simplefilter("ignore")
            m = np.where(np.isfinite(o).sum(-1) > k * k * .3, np.nanmedian(o, -1), np.nan)
        way, face = s["path"][k // 2:W:k][:W // k], s["face"][k // 2:W:k][:W // k]
        y = s["top"] - (np.arange(H // k) + .5) * STEP
        t = np.arange(-REACH - 4, REACH + 4, .25)
        f = np.isfinite(m).astype(np.float64)
        q = max(1.0, s.get("error", .1) / .15)  # the less sure each point, the more of them make one place; a bed runs along
        q = (q, q * q)
        m = np.where(f > 0, ndimage.gaussian_filter(np.nan_to_num(m), q) / np.maximum(ndimage.gaussian_filter(f, q), 1e-3), np.nan)
        h = land(way[:, :1] + face[:, :1] * t, way[:, 1:] + face[:, 1:] * t)
        d = np.full(m.shape, np.nan)
        for i, a in enumerate(y):  # the outermost place where the survey is as high as this
            on = h >= a
            last = len(t) - 1 - on[:, ::-1].argmax(1)
            d[i] = np.where(on.any(1) & (last < len(t) - 1), m[i] - t[last], np.nan)
        d[np.abs(d) > MOST] = np.nan
        ok = np.isfinite(d)
        if ok.sum() < 200:
            continue
        # noise out, and what nobody saw from what is about it
        f, v = ok.astype(np.float64), np.where(ok, d, 0)
        full, know = np.zeros(d.shape), np.zeros(d.shape)
        for s_ in (.5, 1.5, 4.0, 10.0, 40.0):
            u = ndimage.gaussian_filter(f, s_, mode="nearest")
            full = np.where((know < .5) & (u > .25), ndimage.gaussian_filter(v, s_, mode="nearest") / np.maximum(u, 1e-6), full)
            know = np.where((know < .5) & (u > .25), 1, know)
        full = np.where(know > .5, full, np.nanmedian(d))
        seen = ndimage.gaussian_filter1d((ok.sum(0) * STEP > 5).astype(np.float64), 4)
        hi, lo = h[:, :60].max(1), h[:, -60:].min(1)
        walls.append(dict(way=way, face=face, y=y, off=full, seen=np.clip(seen * 2 - .6, 0, 1), tree=cKDTree(way), error=s.get("error", .1)))
        at = (y[:, None] - lo) / np.maximum(hi - lo, 1)
        usual.append((at[ok], d[ok]))
    rounds = w.data.get("rounds") or []
    if not walls:
        if rounds:
            w.data["upright"] = dict(walls=[], usual=(np.array([0, 1.0]), np.zeros(2)))
        return
    walls.sort(key=lambda q: -q["error"])  # where two saw the same, the surer one has the last word
    a, d = (np.concatenate(q) for q in zip(*usual))
    b = np.linspace(0, 1, 11)
    p = np.array([np.median(d[np.abs(a - q) < .08]) if (np.abs(a - q) < .08).sum() > 40 else np.nan for q in b])
    good = np.isfinite(p)
    p = ndimage.gaussian_filter1d(np.interp(b, b[good], p[good]), .7)
    w.data["upright"] = dict(walls=walls, usual=(b, np.clip(p, 0, 4)))
    w.note("the walls photographs measured", "surveyed", "", f"{len(walls)} stood where they are to within half a metre; the air survey has them {np.median(np.abs(d)):.1f} m off, and the other cliffs are moved by as much")
    if log:
        log(f"walls measured from the side: {len(walls)}, the survey off by {np.round(p, 1)} m from foot to brink")


def rounds(w, log=None) -> None:
    """Stacks that were seen from the side stand in the ground as they are, in place of the survey's cones: `w.data["rounds"]`, each with how
    far its rock reaches from its middle, by height and by bearing. The side nobody saw closes the round, no wider than the survey has it."""
    w.data["rounds"] = []
    for s in [q for one in (w.data.get("walls") or {}).values() for q in one]:
        a = s.get("about")
        if not a:
            continue
        T = np.linspace(0, 2 * np.pi, 129)[:-1]
        Y = np.arange(math.floor(a["y"].min()), a["top"] + STEP, STEP)
        i, j = np.rint((a["y"] - Y[0]) / STEP).astype(int).clip(0, len(Y) - 1), np.rint((a["bearing"] % (2 * np.pi)) / T[1]).astype(int) % len(T)
        ok = np.isfinite(a["far"])
        q = (i[:, None] * len(T) + j[None])[ok]
        o = np.argsort(q, kind="stable")
        cut = np.flatnonzero(np.diff(q[o])) + 1
        R = np.full(len(Y) * len(T), np.nan)
        for g in np.split(o, cut):
            if len(g) > 5:
                R[q[g[0]]] = np.median(a["far"][ok][g])
        R = R.reshape(len(Y), len(T))
        # steadied, and what stands far out of what is about it is a slip of the matching
        pad = np.pad(R, 3, mode="wrap")
        pad[:3], pad[-3:] = np.nan, np.nan
        with warnings.catch_warnings():
            warnings.simplefilter("ignore")
            near = np.nanmedian(np.lib.stride_tricks.sliding_window_view(pad, (7, 7)).reshape(*R.shape, -1), -1)
        R = np.where(np.isfinite(R) & (np.abs(R - near) < 1.5), R, near)
        full = [k for k in range(len(Y)) if np.isfinite(R[k]).sum() > 8]
        if len(full) < 8:
            continue
        for k in range(len(Y)):
            if k not in full:
                R[k] = np.nan
        t = np.arange(0, 60, .25)
        h = np.stack([ndimage.gaussian_filter1d(_ground(w, a["x"] + np.sin(b) * t, a["z"] - np.cos(b) * t), 2) for b in T])
        for k in full:
            on = np.flatnonzero(np.isfinite(R[k]))
            told = np.interp(np.arange(len(T)), on, R[k, on], period=len(T))
            out = h >= Y[k]
            cone = np.where(out.any(1), t[np.where(out.any(1), len(t) - 1 - out[:, ::-1].argmax(1), 0)], np.inf)
            gap = np.isnan(R[k])
            much = np.clip(ndimage.distance_transform_edt(np.tile(gap, 3))[len(T):2 * len(T)] / 8, 0, 1)
            R[k] = told * (1 - much) + np.minimum(told, np.maximum(cone, .45 * float(np.median(told)))) * much
        for b in range(len(T)):  # its foot goes on down as it was, a little wider
            R[:, b] = np.interp(np.arange(len(Y)), full, R[full, b])
        R = ndimage.gaussian_filter(R, (1, 1.2), mode=("nearest", "wrap"))
        R *= np.clip((a["top"] - Y) / 1.2, 0, 1)[:, None] ** .5
        if (q := strand.same(w.data.get("strand"), a["x"], a["z"], float(np.nanmax(R)) + 5)) is not None:
            Y, R = _outlined(Y, R, T, q)
        _seat(w, a["x"], a["z"], Y, _cut(w, Y, R, a["x"], a["z"]))
    known = list(w.data["rounds"])
    for q in (w.data.get("strand") or {}).get("rocks") or []:  # what stands in the surf, as one photo has it
        if any(math.hypot(q["x"] - o["x"], q["z"] - o["z"]) < o["reach"] + 5 or strand.same(dict(rocks=[q], eye=w.data["strand"].get("eye", (0, 0))), o["x"], o["z"], o["reach"] + 5) for o in known):
            continue
        T = np.linspace(0, 2 * np.pi, 129)[:-1]
        R = strand.round_of(q, T)
        low = np.arange(math.ceil(3 / STEP), 0, -1)  # and on down under the water
        R = np.concatenate([R[:1] + .5 * STEP * low[:, None], R])
        Y = np.r_[q["y"][0] - STEP * low, q["y"]]
        _seat(w, q["x"], q["z"], Y, _faced(Y, _cut(w, Y, R, q["x"], q["z"], .45), T, q["x"], q["z"]))  # (what the surf rolls over is worn, and it fell in one piece)
    if w.data["rounds"]:
        w.note("the stacks photographs measured", "surveyed", "", f"{len(w.data['rounds'])} stand as they were seen from the side; their far sides are inferred")
        if log:
            log(f"stacks measured from the side: {len(w.data['rounds'])}")


def _in_beds(w) -> bool:
    """Whether a map or somebody says that the rock here lies in beds. (What it looks like from above is told only later.)"""
    told = w.fact("rock") if hasattr(w, "fact") else None
    if not told:
        return False
    shares = {told.value: 1.0} if told.how == "told" or not told.shares else told.shares
    known = {k: v for k, v in shares.items() if k in stones.BEDS}
    return sum(v * stones.BEDS[k] for k, v in known.items()) > .5 * sum(known.values()) > 0


def _faced(Y: np.ndarray, R: np.ndarray, T: np.ndarray, x: float, z: float, planes: int = 13) -> np.ndarray:
    """A block that fell from a cliff broke along flat faces, and a photo from far off shows only about how large it is: some corners are taken off it by planes, each
    a little into what stood out farthest that way."""
    rng = np.random.default_rng(int(abs(x) * 13 + abs(z) * 29))
    ok = np.isfinite(R)
    y0, wide = float(np.nanmin(np.where(ok, Y[:, None], np.nan))), float(np.nanmax(R))
    px, pz, py = R * np.sin(T), -R * np.cos(T), np.broadcast_to((Y - y0)[:, None], R.shape)
    out, turn = R.copy(), rng.uniform(0, 2 * np.pi)
    for i in range(planes):
        a, up = turn + i * 2.4 + rng.uniform(-.4, .4), np.radians(rng.choice([4, 14, 32, 55]) + rng.uniform(-4, 8))
        n = np.array([np.cos(up) * np.sin(a), np.sin(up), -np.cos(up) * np.cos(a)])
        far = np.nanmax(px * n[0] + py * n[1] + pz * n[2]) - rng.uniform(.07, .2) * wide
        toward = n[0] * np.sin(T) - n[2] * np.cos(T)
        with np.errstate(divide="ignore", invalid="ignore"):
            r = np.where(toward > .05, (far - py * n[1]) / toward, np.inf)
        out = np.fmin(out, np.maximum(r, 0))
    return np.where(ok, np.maximum(out, .35 * R), R)


def _cut(w, Y: np.ndarray, R: np.ndarray, x: float, z: float, much: float = 1) -> np.ndarray:
    """A stack of beds has no soft outline: each course of it breaks off upright, hard ones stick out square and soft ones sit back, and round the
    stack a course is broken into blocks at its joints. Photographs from half a mile off show the great steps and round off the rest. The courses are told
    by the height alone, so that all the stacks of a bay have the same."""
    if not _in_beds(w):
        return R
    rng = np.random.default_rng(11)
    tops = -400 + np.cumsum(np.clip(rng.lognormal(.72, .42, 500), 1, 4.5))
    out = np.where(rng.random(500) < .22, -1.0, rng.uniform(-.25, .75, 500))  # one in five or so is soft
    level = Y + w.origin_elevation
    k = np.searchsorted(tops, level)
    size, n = much * np.clip(np.nanmedian(R) / 9, .25, 1), R.shape[1]
    own = np.random.default_rng(int(abs(x) * 31 + abs(z) * 17))
    done = R.copy()
    for c in np.unique(k):
        m = k == c
        if np.isfinite(R[m]).all(1).sum() < 2:
            continue
        mean = np.nanmean(R[m], 0)
        # blocks a few metres wide between joints, none quite as far out as the next
        wide = max(int(n * 3.5 / max(2 * np.pi * float(np.median(mean)), 7)), 4)
        at = np.sort(own.choice(n, max(n // wide, 3), replace=False))
        which = np.searchsorted(at, np.arange(n), "right") % len(at)
        block = ndimage.gaussian_filter1d(own.uniform(-.35, .35, len(at))[which], .7, mode="wrap")
        done[m] = R[m] * .2 + mean * .8 + size * (.62 * out[c] + block)
    done = done * (free := np.clip((Y[-1] - Y) / 2.5, 0, 1)[:, None]) + R * (1 - free)
    return np.where(np.isfinite(R), np.maximum(done, .55 * R), R)


def _outlined(Y: np.ndarray, R: np.ndarray, T: np.ndarray, q: dict) -> tuple[np.ndarray, np.ndarray]:
    """A stack held to the outline a photo has of it: to both sides it reaches as far as that, and it goes up as high."""
    top = max(float(q["y"][-1]), float(q["top"]))
    n = max(int(math.ceil((top - Y[0]) / STEP)) + 1, 2)
    Y2 = Y[0] + np.arange(n) * STEP
    old = R[np.minimum(np.arange(n), len(R) - 1)]
    own = strand.round_of(q, T)
    own = np.stack([np.interp(Y2, q["y"], own[:, j]) for j in range(len(T))], 1)
    s = np.sin(T) * q["side"][0] - np.cos(T) * q["side"][1]
    l, r = np.interp(Y2, q["y"], q["left"]), np.interp(Y2, q["y"], q["right"])
    j0, j1 = int(np.argmin(s)), int(np.argmax(s))
    f = np.where(s[None] > 0, (r / np.maximum(old[:, j1], .3))[:, None], (l / np.maximum(old[:, j0], .3))[:, None])
    held = old * np.exp(np.log(np.clip(f, .3, 3)) * np.abs(s)[None] ** 1.5)
    # where it was only known as a thin stalk, or not at all, there is but the outline to go by
    much = np.clip((np.median(old, 1) / np.maximum((l + r) / 2, .3) - .45) / .25, 0, 1)
    much = np.where(np.arange(n) >= len(R), 0, much)
    much = ndimage.gaussian_filter1d(np.minimum.accumulate(np.where(Y2 > Y2[n // 3], much, 1)), 1.5)[:, None]
    out = held * much + own * (1 - much)
    out = np.where((Y2 < q["y"][0])[:, None], old, out)  # what is under the water nobody saw
    return Y2, ndimage.gaussian_filter(out, (.6, .8), mode=("nearest", "wrap"))


def _seat(w, x0: float, z0: float, Y: np.ndarray, R: np.ndarray) -> None:
    """Stand one stack in the ground of every ring, with the heap taken away that the survey has there."""
    reach, T = float(np.nanmax(R)), np.linspace(0, 2 * np.pi, R.shape[1] + 1)[:-1]
    ring = _ground(w, x0 + np.sin(T) * (reach + 14), z0 - np.cos(T) * (reach + 14))
    one = dict(x=x0, z=z0, y=Y, far=R.astype(np.float32), reach=reach, floor=float(np.percentile(ring, 30)))
    w.data["rounds"].append(one)
    for r, g, h in [(k, w.grids[k], w.ground[k]) for k in (0, 1)] + [("wide", w.data["sheet"]["grid"], w.data["sheet"]["ground"])]:
        x, z = np.broadcast_arrays(*g.centres())
        d = np.hypot(x - x0, z - z0)
        m = d < reach + 30
        if not m.any():
            continue
        top = _top(one, x[m], z[m])
        for o in w.data["rounds"][:-1]:  # what was stood beside it before stays
            if math.hypot(o["x"] - x0, o["z"] - z0) < o["reach"] + reach + 30:
                top = np.maximum(top, _top(o, x[m], z[m]))
        off = np.clip((reach + 14 - d[m]) / 8, 0, 1)
        bare = h[m] * (1 - off) + np.minimum(h[m], one["floor"]) * off
        dry, sea, sand = (w.data.get(k, {}).get(r) for k in ("dry", "sea", "sand"))
        if dry is not None and sea is not None:  # the heap was no more dry than the sea about it
            near = d < reach + 30
            heap = near & dry & (~sand if sand is not None else True)
            lab, _ = ndimage.label(heap)
            mine = np.unique(lab[(d < reach + 2) & heap])
            heap = np.isin(lab, mine[mine > 0])
            heap[m] &= top < -w.origin_elevation - 1
            dry &= ~heap
            sea |= heap
            h[heap] = np.minimum(h[heap], -w.origin_elevation - .3)
            bare = np.where(heap[m], np.minimum(bare, -w.origin_elevation - .3), bare)
            on = np.zeros_like(dry)
            on[m] = top > -w.origin_elevation
            on &= near & (sea | dry)
            dry |= on
            sea &= ~on
            if (reef := w.data.get("reef", {}).get(r)) is not None:
                reef |= on
            if sand is not None:
                sand &= ~on
                lab, n = ndimage.label(sand & (d < reach + 60))  # a few metres of sand at its foot, with the sea all round, were foam or wet rock
                size = np.bincount(lab.ravel(), minlength=n + 1) * g.cell**2
                bar = (size < 400)[lab] & (lab > 0) & near
                if bar.any():
                    sand &= ~bar
                    dry &= ~bar
                    sea |= bar
                    h[bar] = np.minimum(h[bar], -w.origin_elevation - .3)
                    bare = np.where(bar[m], np.minimum(bare, -w.origin_elevation - .3), bare)
        h[m] = np.maximum(bare, top)


def leaves(w) -> np.ndarray | None:
    """Where on the near ground bushes were seen from the side, at the foot of a measured wall: no satellite sees into its shade."""
    g, h, out = w.grids[0], w.ground[0], None
    for s in [q for one in (w.data.get("walls") or {}).values() for q in one]:
        if s.get("leaf") is None or s.get("about"):
            continue
        k = round(STEP / s["px"])
        i, j = np.nonzero(s["leaf"][k // 2::k, k // 2::k] & np.isfinite(s["stands"][k // 2::k, k // 2::k]))
        i, j = i * k + k // 2, j * k + k // 2
        p = s["path"][j] + s["face"][j] * s["stands"][i, j].astype(float)[:, None]
        y = s["top"] - (i + .5) * s["px"]
        over = y - g.sample(h, p[:, 0], p[:, 1])
        p = p[g.contains(p[:, 0], p[:, 1], 4) & (over < 4) & (over > -3)]
        if len(p) < 30:
            continue
        x, z = g.centres()
        near = np.hypot(x - p[:, 0].mean(), z - p[:, 1].mean()) < np.ptp(p, 0).max() + 4
        m = np.zeros(x.shape, bool)
        m[near] = np.isfinite(cKDTree(p).query(np.column_stack([x[near], z[near]]), distance_upper_bound=1.6)[0])
        out = m if out is None else out | m
    return out


def hung(w) -> np.ndarray | None:
    """Bushes on the walls and at their feet, where a photo shows them: rows like those of `w.data["trees"]`. How tall each is, is inferred."""
    from . import cliffs
    T, out = w.data.get("trees"), []
    if T is None or not len(T):
        return None
    for s in [q for one in (w.data.get("walls") or {}).values() for q in one]:
        if s.get("bush") is None or not s["bush"].any() or s.get("stands") is None:
            continue
        px, rng = s["px"], np.random.default_rng(11)
        i, j = np.nonzero(s["bush"])
        k = rng.permutation(len(i))[:20000]
        i, j = i[k], j[k]
        h = rng.uniform(1.1, 2.9, len(i)) * np.clip(ndimage.distance_transform_edt(s["bush"])[i, j] * px / 1.5, .35, 1)
        p, y = s["path"][j] + s["face"][j] * (s["stands"][i, j].astype(float) - .25)[:, None], s["top"] - (i + .5) * px - .55 * h
        at = np.column_stack([p[:, 0], y, p[:, 1]])
        keep: list[int] = []
        near = cKDTree(at)
        dead = np.zeros(len(at), bool)
        for a in range(len(at)):  # as close as bushes stand, crown to crown
            if not dead[a]:
                keep.append(a)
                dead[near.query_ball_point(at[a], .62 * h[a])] = True
        at, h = at[keep], h[keep]
        row = np.zeros((len(at), T.shape[1]), np.float32)
        row[:, :3], row[:, 3], row[:, 4], row[:, 5] = at, h, h * rng.uniform(.65, .95, len(h)), trees.SHRUB
        row[:, 9:10] = trees.HELD
        _like(T, row, rng)
        out.append(row)
    for v in (w.data.get("verge") or {}).values():  # and the heath along the brink (verge.py)
        x, z, h = v["bush"].T
        row = np.zeros((len(x), T.shape[1]), np.float32)
        row[:, :3], row[:, 3], row[:, 4], row[:, 5] = np.column_stack([x, w.grids[0].sample(w.ground[0], x, z) - .12 * h, z]), h, .75 * h, trees.SHRUB
        _like(T, row, np.random.default_rng(12))
        out.append(row)
    if (more := cliffs.perched(w)) is not None:  # and in green country on any wall, seen by nobody
        out.append(more)
    return np.concatenate(out) if out else None


def _like(T: np.ndarray, row: np.ndarray, rng) -> None:
    """Gives more bushes the colours, and the finished plants out of the library, of those the place has."""
    like = T[(T[:, 5] == trees.SHRUB) & (T[:, 3] < 5)]
    if T.shape[1] > 11:
        row[:, 11] = -1
    if not len(like):
        row[:, 6:9] = .045, .07, .025
        return
    k = rng.integers(0, len(like), len(row))
    row[:, 6:9] = like[k, 6:9]
    if T.shape[1] > 11:
        row[:, 11] = like[k, 11]


def _ground(w, x, z) -> np.ndarray:
    q, g = w.data["sheet"], w.grids[0]
    return np.where(g.contains(x, z, 2), g.sample(w.ground[0], x, z), q["grid"].sample(q["ground"], x, z))


def _at(one: dict, x, z):
    d = np.hypot(x - one["x"], z - one["z"])
    f = (np.arctan2(x - one["x"], -(z - one["z"])) % (2 * np.pi)) / (2 * np.pi) * one["far"].shape[1]
    j = np.floor(f).astype(int) % one["far"].shape[1]
    f = f % 1
    return d, one["far"][:, j] * (1 - f) + one["far"][:, (j + 1) % one["far"].shape[1]] * f


def _top(one: dict, x, z) -> np.ndarray:
    """The height of a stack over each point, a long way down where it has none."""
    d, R = _at(one, np.ravel(x), np.ravel(z))
    on = R >= d
    k = len(R) - 1 - on[::-1].argmax(0)
    return np.where(on.any(0), one["y"][k], -1e3).reshape(np.shape(x))


def about(w, X: np.ndarray, y: np.ndarray, Z: np.ndarray):
    """For every column (X, Z) that belongs to a stack, how far each height y is from its rock, sideways; or None."""
    got = None
    for one in w.data.get("rounds") or []:
        m = np.hypot(X - one["x"], Z - one["z"]) < one["reach"] + 6
        if not m.any():
            continue
        d, R = _at(one, X[m], Z[m])
        k = (y - one["y"][0]) / STEP
        i = np.clip(k.astype(int), 0, len(R) - 2)
        f = np.clip(k - i, 0, 1)[:, None]
        r = (R[i] * (1 - f) + R[i + 1] * f) - np.maximum(k - len(R) + 1, 0)[:, None] * STEP
        off = np.maximum((d - r).T, (y[None] - one["y"][-1]) * 1.0)
        if got is None:
            got = np.zeros(X.shape, bool), np.zeros((X.shape[0], len(y), X.shape[1]), np.float32), np.zeros(X.shape), np.zeros(X.shape)
        got[0][m] = True
        a, c = np.nonzero(m)
        got[1][a, :, c] = np.minimum(off, y[None] - one["floor"])
        got[2][m], got[3][m] = d - R.max(0), one["y"][-1]
    return got


def shift(w, X: np.ndarray, y: np.ndarray, Z: np.ndarray, low: np.ndarray, high: np.ndarray, way: tuple[np.ndarray, np.ndarray]):
    """Metres (x, z) that the wall stands off the survey's slope at every height y over the columns (X, Z), whose foot and brink are at `low`
    and `high` and which look towards `way`; and how sure that is, by column."""
    q = w.data["upright"]
    tall = high - low
    much = np.clip((tall - 8) / 12, 0, 1) * np.clip(np.hypot(X, Z) / 30 - 1, 0, 1)
    far = np.interp((y[None, :, None] - low[:, None, :]) / np.maximum(tall, 1)[:, None, :], *q["usual"]) * much[:, None, :]
    dx, dz, sure = far * way[0][:, None, :], far * way[1][:, None, :], np.zeros(X.shape)
    for s in q["walls"]:
        d, j = s["tree"].query(np.column_stack([X.ravel(), Z.ravel()]), distance_upper_bound=REACH + 8, workers=-1)
        j = np.minimum(j, len(s["way"]) - 1)
        off = np.column_stack([X.ravel(), Z.ravel()]) - s["way"][j]
        side = np.abs(off[:, 0] * s["face"][j, 1] - off[:, 1] * s["face"][j, 0])
        # round the corner from the last of it the survey is wrong by as much for a while
        by = np.clip(side / 4, 0, 1).reshape(X.shape)
        k = np.where(np.isfinite(d), s["seen"][j] * np.clip(1.4 - side / 20, 0, 1) * np.clip((REACH - d) / 6, 0, 1), 0).reshape(X.shape)
        if k.max() <= 0:
            continue
        j = j.reshape(X.shape)
        t = np.clip((s["y"][0] - y) / STEP, 0, len(s["y"]) - 1.001)
        i, f = t.astype(int), (t % 1)[None, :, None]
        own = s["off"][i][:, j].transpose(1, 0, 2) * (1 - f) + s["off"][i + 1][:, j].transpose(1, 0, 2) * f
        for D, n in ((dx, 0), (dz, 1)):
            D *= 1 - k[:, None, :]
            D += own * ((s["face"][j, n] * (1 - by) + way[n] * by) * k)[:, None, :]
        sure = np.maximum(sure, k * (1 - by))
    return dx, dz, sure
