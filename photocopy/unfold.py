"""How far off everything in a photo is, so that it can stand up out of the page.

A network says what is nearer than what (Depth Anything V2, small: Yang et al. 2024, Apache-2.0; 99 MB, fetched once and run
on this machine), but not in metres. The place does: the camera is known by now, and with it where every ray meets the
surveyed ground. The two are fitted to each other, and each thing is then moved until its foot stands where the ground is.
"""

from __future__ import annotations

import base64
import functools
import gzip
from dataclasses import replace

import cv2
import numpy as np
from . import nd as ndimage
from shapely import Point as _POINT

from . import net, solid, sticks
from .camera import Camera

WEIGHTS = "https://github.com/fabio-sim/Depth-Anything-ONNX/releases/download/v2.0.0/depth_anything_v2_vits_dynamic.onnx"
SHORT = 770
FAR = 300.0  # metres; past this the place itself does better
NEAR = 1.4  # nearer than this is the photographer's own dashboard or thumb


@functools.lru_cache(1)
def _network():
    import onnxruntime as ort
    net.get(WEIGHTS, timeout=300)
    o = ort.SessionOptions()
    o.log_severity_level = 3
    o.enable_cpu_mem_arena = False  # it would hold on to a gigabyte for the rest of the build
    return ort.InferenceSession(str(net.cache_path(WEIGHTS)), o, providers=["CPUExecutionProvider"])


def heavens(image: np.ndarray | None, d: np.ndarray | None = None) -> np.ndarray:
    """Where there is nothing but sky, or land too far to tell from it; by night as well as by day."""
    d = nearness(image) if d is None else d
    return d < 0.012 * np.percentile(d, 99)


def nearness(image: np.ndarray) -> np.ndarray:
    """Relative inverse depth, 0 for the sky, on a grid with a short side of about SHORT."""
    H, W = image.shape[:2]
    k = SHORT / min(H, W)
    h, w = round(H * k / 14) * 14, round(W * k / 14) * 14
    a = cv2.resize(image, (w, h), interpolation=cv2.INTER_AREA).astype(np.float32) / 255
    a = (a - (0.485, 0.456, 0.406)) / (0.229, 0.224, 0.225)
    s = _network()
    return s.run(None, {s.get_inputs()[0].name: a.transpose(2, 0, 1)[None].astype(np.float32)})[0].squeeze().astype(np.float32)


def ground(world, cam: Camera, px: np.ndarray, far: float = 25000.0, what: str = "ground") -> np.ndarray:
    """Inverse depth (along the view) at which the ray through each pixel meets the bare ground (or the `top` of what is on it); 0 where it never does."""
    d = cam.rays(px)
    ahead = d @ -cam.rotation()[:, 2]
    t = [0.5]
    while t[-1] < far:
        t.append(t[-1] + max(0.15, t[-1] * (0.02 if t[-1] < 600 else 0.05)))
    out, last = np.zeros(len(d)), np.full(len(d), max(cam.y - float(world.height(cam.x, cam.z, what)[0]), 0.1))
    open_, before = np.arange(len(d)), 0.0
    for q in t:
        p = cam.position + d[open_] * q
        gap = p[:, 1] - np.asarray(world.height(p[:, 0], p[:, 2], what))
        hit = gap <= 0
        i = open_[hit]
        k = last[i] / np.maximum(last[i] - gap[hit], 1e-6)
        out[i] = 1 / ((before + (q - before) * k) * ahead[i])
        last[open_] = gap
        open_, before = open_[~hit], q
        if not len(open_):
            break
    return out


def fit(near: np.ndarray, floor: np.ndarray, ok: np.ndarray) -> tuple[float, float] | None:
    """(a, share) with 1/metres = a * near, from the pixels that turn out to be ground: the network's nought is the horizon."""
    m = ok & (floor > 1 / 160) & (floor < 1 / 2) & (near > 1e-3)
    n, g = near[m].astype(float), floor[m]
    if len(n) < 200:
        return None
    # what is close fills most of the frame; every distance gets an equal say
    bins = np.clip(((np.log(g) - np.log(1 / 160)) / np.log(80) * 24).astype(int), 0, 23)
    w = 1 / np.bincount(bins, minlength=24)[bins].clip(20)
    r = np.log(g / n)
    # things stand in front of the ground, never behind it
    tries = np.linspace(*np.percentile(r, [1, 99]), 160)
    score = [float((w * (np.maximum(1 - np.abs(r - t) / 0.15, 0) - 0.7 * (r - t > 0.25))).sum()) for t in tries]
    t = tries[int(np.argmax(score))]
    o = np.argsort(r)
    for _ in range(4):
        i = o[np.abs(r[o] - t) < 0.12]
        if not len(i):
            return None
        t = float(r[i][np.searchsorted(np.cumsum(w[i]), w[i].sum() / 2)])
    return float(np.exp(t)), float(w[np.abs(r - t) < 0.15].sum() / w.sum())


def _by_the_land(near: np.ndarray, floor: np.ndarray, at: np.ndarray) -> tuple[float, float]:
    """The same, from far land: its scale, and how much of it lies as the network reads it."""
    k = float(np.median(floor[at] / np.maximum(near[at], 1e-6)))
    return k, float((np.abs(near[at] * k / floor[at] - 1) < 0.25).mean())


def _crisp(q: np.ndarray) -> np.ndarray:
    """The network slurs its edges over a few pixels: give each of those to one side or the other."""
    lo, hi = ndimage.minimum_filter(q, 5), ndimage.maximum_filter(q, 5)
    edge = hi > lo * 1.12 + 1e-3
    return np.where(edge, np.where(q - lo > hi - q, hi, lo), q)


def measured(world, x: float = 0.0, z: float = 0.0) -> bool:
    """Whether a survey fine enough to stand on was flown here: a laser's own points, or samples no more than three metres apart."""
    if (world.data.get("scans") or [None])[0] is not None:
        return True
    n = (world.data.get("native") or [None])[0]
    return n is not None and float(world.grids[0].sample(np.asarray(n, np.float32), x, z)) <= 3.0


def _on_water(world, c: Camera, floor: np.ndarray, over: float = -0.02) -> np.ndarray:
    """Whether the ray through each pixel comes down on water, or no more than `over` metres above it."""
    h, w = floor.shape
    out = np.zeros((h // 2, w // 2), bool)
    f = floor[::2, ::2][:h // 2, :w // 2]
    r, q = np.nonzero(f > 1 / FAR)
    R = c.rays(np.column_stack([q * 2 + 0.5, r * 2 + 0.5]))
    P = c.position + R * (1 / f[r, q] / (R @ -c.rotation()[:, 2]))[:, None]
    done = np.zeros(len(r), bool)
    for g, wet, level in zip(world.grids[:2], (world.data.get("water_wet") or [])[:2], (world.data.get("water_level") or [None] * 2)[:2]):
        if wet is not None:
            inside = (np.abs(P[:, 0] - g.cx) < g.half) & (np.abs(P[:, 2] - g.cz) < g.half) & ~done  # the finer map has the last word
            done |= inside
            on = g.sample(np.asarray(wet, np.float32), P[inside, 0], P[inside, 2]) > 0.5
            if level is not None:  # the map's river takes in its bars, which stand out of it
                on &= P[inside, 1] < g.sample(np.nan_to_num(np.asarray(level, np.float32), nan=1e4), P[inside, 0], P[inside, 2]) + over
            out[r[inside], q[inside]] |= on
    return cv2.resize(out.astype(np.uint8), (w, h), interpolation=cv2.INTER_NEAREST) > 0


def in_water(world, x: np.ndarray, z: np.ndarray, off: float = 0.0) -> np.ndarray:
    """Whether each spot lies in a river, a lake or the sea, or within `off` metres of one. The finer map has the last word."""
    out, done = np.zeros(len(x), bool), np.zeros(len(x), bool)
    for g, wet in zip(world.grids[:2], (world.data.get("water_wet") or [])[:2]):
        if wet is None:
            continue
        inside = g.contains(x, z) & ~done
        done |= inside
        for a, b in ((0, 0), (off, 0), (-off, 0), (0, off), (0, -off))[:5 if off else 1]:
            i, j = (np.clip(np.rint(v).astype(int), 0, g.n - 1) for v in g.rc(x[inside] + a, z[inside] + b))
            out[inside] |= np.asarray(wet)[i, j] > 0
    return out


def _straighten(q: np.ndarray, lab: np.ndarray, boxes, size: np.ndarray) -> np.ndarray:
    """A post is straight, and the network's reading of it is not: fit a small plane round every pixel, among its own thing's pixels only.
    (One over the distance to a flat surface runs evenly across a picture.)"""
    out, s = q.copy(), 0.05 * min(q.shape)
    blur = lambda v: cv2.GaussianBlur(v, (0, 0), s / 4)  # on every fourth pixel
    for i in np.argsort(-size)[:80]:
        if i == 0 or size[i] < 400:
            continue
        m = lab[boxes[i - 1]] == i
        h, w = m.shape
        if min(h, w) < 8:
            continue
        # sums over blocks of four, so that no thin thing is missed
        H, W = -(-h // 4), -(-w // 4)
        yy, xx = np.nonzero(m)
        v = q[boxes[i - 1]][m].astype(float)
        at = (yy // 4) * W + xx // 4
        x, y = xx / s, yy / s
        add = lambda t: blur(np.pad(np.bincount(at, t, H * W).reshape(H, W), 0).astype(np.float64))
        one = np.ones(len(v))
        n, mx, my, mv = add(one), add(x), add(y), add(v)
        xx_, xy_, yy_, xv, yv = add(x * x), add(x * y), add(y * y), add(x * v), add(y * v)
        n = np.maximum(n, 1e-9)
        X, Y, V = mx / n, my / n, mv / n
        cxx, cxy, cyy = xx_ / n - X * X + 0.02, xy_ / n - X * Y, yy_ / n - Y * Y + 0.02
        cxv, cyv = xv / n - X * V, yv / n - Y * V
        det = cxx * cyy - cxy * cxy
        a, b = (cxv * cyy - cyv * cxy) / det, (cyv * cxx - cxv * cxy) / det
        up = lambda t: cv2.resize(t, (W * 4, H * 4), interpolation=cv2.INTER_LINEAR)[yy, xx]
        flat = up(V - a * X - b * Y) + up(a) * x + up(b) * y
        # where the thing is truly round or rough, it stays so
        out[boxes[i - 1]][m] = np.clip(flat, 0.93 * v, 1.07 * v)
    return out


def _upright(q: np.ndarray, lab: np.ndarray, boxes, size: np.ndarray, c: Camera) -> tuple[int, np.ndarray]:
    """A gate, a fence, a signpost: things one sees past are built upright and flat, and the network bends them. Whatever hangs together, is thin all
    over and reads as nearly one upright plane (or two or three) is put on it, in place. How many planes were laid, and where."""
    F, made, laid = -c.rotation()[:, 2], 0, np.zeros(q.shape, bool)
    side = np.array([-F[2], 0, F[0]]) / max(np.hypot(F[0], F[2]), 1e-6)
    ahead = np.array([F[0], 0, F[2]]) / max(np.hypot(F[0], F[2]), 1e-6)
    rng = np.random.default_rng(0)
    for i in np.argsort(-size)[:60]:
        if i == 0 or size[i] < 400:
            continue
        box = boxes[i - 1]
        m = np.pad(lab[box] == i, 1)
        thick = cv2.distanceTransform(m.astype(np.uint8), cv2.DIST_L2, 3)[1:-1, 1:-1]
        m = m[1:-1, 1:-1]
        if np.percentile(thick[m], 90) > max(4.0, 0.045 * np.hypot(*m.shape)) or m.shape[0] < 24:
            continue
        r, k = np.nonzero(m)
        v = q[box][m].astype(float)
        R = c.rays(np.column_stack([k + box[1].start + 0.5, r + box[0].start + 0.5]))
        R /= (R @ F)[:, None]
        A = np.column_stack([R @ ahead, R @ side])
        left, out = np.ones(len(v), bool), v.copy()
        for _ in range(3):
            at = np.flatnonzero(left)
            if len(at) < max(300, 0.15 * len(v)):
                break
            best, on = 0, None
            for pair in rng.choice(at, (60, 2)):
                if abs(A[pair[0], 1] - A[pair[1], 1]) < 0.02:  # one post alone: square to whoever looks at it
                    n = np.array([v[pair].mean() / A[pair, 0].mean(), 0])
                else:
                    n = np.linalg.solve(A[pair], v[pair])
                if abs(n[1]) > 2.5 * n[0]:  # all but edge on, which no one plane is seen as
                    continue
                near = left & (np.abs(A @ n / v - 1) < 0.1)
                if near.sum() > best:
                    best, on = near.sum(), near
            if on is None or best < 0.35 * len(at):
                break
            for _ in range(3):
                n = np.linalg.solve(A[on].T @ A[on] + np.diag([0, 1e-3 * on.sum()]), A[on].T @ v[on])
                on = left & (np.abs(A @ n / v - 1) < 0.22)
            out[on] = A[on] @ n
            left &= ~on
            made += 1
        q[box][m] = out
        laid[box][m] = ~left
    return made, laid


def by_walls(d: np.ndarray, Q: np.ndarray, use: np.ndarray) -> tuple[np.ndarray, float] | None:
    """The network's reading `d` in one over metres, going by the walls the world has (`Q`, 0 where none), and the share of them it then agrees with.

    It reads all of a front, but leans it: a scale that drifts evenly across the picture, and a shift, set that right."""
    use = use & (Q > 0) & (d > 0)
    if use.mean() < 0.06:
        return None
    h, w = d.shape
    y, x = np.nonzero(use)
    rng = np.random.default_rng(1)
    some = rng.choice(len(y), min(len(y), 6000), replace=False)
    y, x = y[some], x[some]
    q, v = Q[y, x].astype(float), d[y, x].astype(float)
    row = lambda q, x, y: np.stack([q, q * (x / w - 0.5), q * (y / w - 0.5 * h / w), np.full(np.shape(q), 0.01)], -1)
    A = row(q, x, y)

    def fits(b):
        g = (A @ b.T).T
        slope = A[:, :3] @ b[:, :3].T
        return (np.abs(v - g) < 0.08 * np.abs(slope.T)) & (slope.T > 0)
    P = rng.integers(0, len(q), (400, 4))
    with np.errstate(all="ignore"):
        M = np.einsum("nij,nik->njk", A[P] / q[P][..., None], A[P] / q[P][..., None]) + np.eye(4) * 1e-6
        B = np.linalg.solve(M, np.einsum("nij,ni->nj", A[P] / q[P][..., None], v[P] / q[P])[..., None])[..., 0]
    # no lens and no network leans a picture more than this
    B = B[(B[:, 0] > 0) & (np.abs(B[:, 1]) < 0.8 * B[:, 0]) & (np.abs(B[:, 2]) < 0.8 * B[:, 0]) & (np.abs(B[:, 3]) * 0.01 < 0.35 * np.median(v))]
    if not len(B):
        return None
    b = B[np.argmax(fits(B).sum(1))]
    for _ in range(4):
        m = fits(b[None])[0]
        if m.sum() < 60:
            return None
        k = 1 / q[m]
        b = np.linalg.solve((A[m] * k[:, None]).T @ (A[m] * k[:, None]) + np.eye(4) * 1e-6, (A[m] * k[:, None]).T @ (v[m] * k))
    Y, X = np.mgrid[0:h, 0:w]
    lean = b[0] + b[1] * (X / w - 0.5) + b[2] * (Y / w - 0.5 * h / w)
    return (np.maximum(d - 0.01 * b[3], 0) / np.maximum(lean, 0.2 * b[0])).astype(np.float32), float(fits(b[None])[0].mean())


def by_crowns(world, c: Camera, q: np.ndarray, stands: np.ndarray) -> tuple[np.ndarray, np.ndarray]:
    """The reading `q` with every tree as far off as the laser has it, and which pixels that sets right.

    Read by itself a wood across a river leans back, its tops farther off than its feet. The laser measured the crowns, so each
    ray is followed to the first of them it comes to. A twig that has grown over them since goes with what is under it."""
    h, w = q.shape
    some = stands & (q < 1 / 30)  # nearer than that the laser's metre is too coarse for a branch
    out, on = q.copy(), np.zeros_like(some)
    if not some.any():
        return out, on
    r, k = np.nonzero(some[1::2, 1::2])
    at = np.zeros((h // 2, w // 2), np.float32)
    at[r, k] = ground(world, c, np.column_stack([k * 2 + 1.5, r * 2 + 1.5]), 1.6 * FAR, "top")
    at = cv2.medianBlur(at, 5)
    at = cv2.resize(at, (w, h), interpolation=cv2.INTER_NEAREST)
    like = lambda a, b, much: np.abs(np.log(np.maximum(a, 1e-6) / np.maximum(b, 1e-6))) < much
    on = some & (at > 0) & like(q, at, 0.5)
    out[on] = at[on]
    for y in range(h - 2, -1, -1):
        up = some[y] & ~on[y] & on[y + 1] & like(q[y], q[y + 1], 0.04)
        out[y, up] = out[y + 1, up]
        on[y] |= up
    return out, on


def firmed(q: np.ndarray, loose: np.ndarray) -> np.ndarray:
    """A thing's outermost pixels are half thing and half what is behind it, and are read at some distance in between, where from a step aside
    they hang as a dotted line beside it. They belong to the nearest thing they touch; what touches none and is but a speck goes."""
    alike = np.zeros(q.shape, np.uint8)
    for dy in range(-3, 4):
        for dx in range(-3, 4):
            other = np.roll(q, (dy, dx), (0, 1))
            alike += (np.abs(other - q) < 0.035 * q) & (other > 0)
    lone = loose & (q > 0) & (alike < 17)  # itself, and less than a third of those round it
    firm = np.where(lone, 0, q)
    beside = ndimage.maximum_filter(firm, 5)
    out = q.copy()
    out[lone & (beside > 1.04 * q)] = beside[lone & (beside > 1.04 * q)]
    out[lone & (beside == 0) & (alike < 9)] = 0
    return out


def shining(image: np.ndarray, q: np.ndarray, thing: np.ndarray) -> np.ndarray:
    """What shines through between the leaves at a thing's rim: pixels taken for the thing that have the colour of what is behind it, or are
    a glint of it. Seen from a step aside they would hang on the bush as shreds of water and sky."""
    h, w = q.shape
    lab = cv2.cvtColor(cv2.resize(image, (w, h), interpolation=cv2.INTER_AREA).astype(np.float32) / 255, cv2.COLOR_RGB2LAB)
    s, behind = 0.02 * h, q < 0.5 * ndimage.maximum_filter(np.where(thing, q, 0), int(0.04 * h) | 1)
    blur = lambda m: cv2.GaussianBlur(m.astype(np.float32), (0, 0), s)
    mean = lambda m: cv2.GaussianBlur(lab * m[..., None].astype(np.float32), (0, 0), s) / np.maximum(blur(m), 1e-4)[..., None]
    back, front, out = mean(behind), mean(thing), np.zeros_like(thing)
    for _ in range(2):  # (the second time the thing's own colour is known without what shone through it)
        apart = np.linalg.norm(front - back, axis=-1)
        to_back, to_front = np.linalg.norm(lab - back, axis=-1), np.linalg.norm(lab - front, axis=-1)
        glint = (lab[..., 0] > front[..., 0] + 22) & (lab[..., 0] > back[..., 0] - 4) & (np.hypot(lab[..., 1], lab[..., 2]) < 14)
        out = thing & (blur(behind) > 0.06) & (apart > 14) & ((to_back < 0.7 * to_front) | glint)
        front = mean(thing & ~out)
    return out


def unfold(world, cam: Camera, image: np.ndarray, sky: np.ndarray | None = None, people: np.ndarray | None = None, eye: float = 1.6, log=print, water: np.ndarray | None = None, open_ground: np.ndarray | None = None) -> dict:
    """Inverse depth of every pixel in metres (`near`; 0: sky, or too far or too close to stand), which of them it lays on the ground (`lies`), which show
    ground, laid there or not (`earth`),
    how far one sees through each (`free`) and what the ground alone would give (`survey`). Without enough ground to measure by, only the last."""
    d = nearness(image)
    h, w = d.shape
    c = cam.scaled(w)
    c.cy, c.height = c.cy * h / c.height, h  # the network's grid is rounded to its own tiles
    Y, X = np.mgrid[0:h:3, 0:w:3]
    g = ground(world, c, np.column_stack([X.ravel() + 0.5, Y.ravel() + 0.5])).reshape(X.shape).astype(np.float32)
    floor = cv2.resize(g, (w, h), interpolation=cv2.INTER_LINEAR)
    floor[cv2.resize((g > 0).astype(np.uint8), (w, h), interpolation=cv2.INTER_NEAREST) == 0] = 0
    open_ = above = heavens(image, d)
    if sky is not None:
        above = above | cv2.resize(sky.astype(np.uint8), (w, h), interpolation=cv2.INTER_NEAREST) > 0
    survey = floor
    surveyed = measured(world, c.x, c.z)
    # the houses and rock faces it has, where no ground hides them
    built = solid.standing(world, replace(c, k1=0.0))
    if built is not None:
        built[built < survey * (0.98 if surveyed else 0.75)] = 0
        built = by_walls(d, built, ~above), built
    got = fit(d, floor, ~above) if surveyed else None
    # from a bluff the little ground near by says less than the land spread out below
    below = ~above & (survey > 1 / 1500) & (survey < 1 / 40)
    if surveyed and below.mean() > 0.15 and (~above & (survey > 1 / 60)).mean() < below.mean() / 4 and (all_of := _by_the_land(d, survey, below))[1] > 0.6:
        got = all_of
    if got is None or got[1] < 0.11:
        # a survey with a point every thirty metres can be metres out at one's feet, and most people stand on something fairly level
        R = c.rays(np.column_stack([np.tile(np.arange(w) + 0.5, h), np.repeat(np.arange(h) + 0.5, w)]))
        level = np.maximum(-R[:, 1] / (R @ -c.rotation()[:, 2]) / eye, 0).reshape(h, w).astype(np.float32)
        flat, rough = fit(d, level, ~above), None if surveyed else fit(d, floor, ~above)
        if flat is not None and flat[1] > 0.15:
            got, floor = flat, level
        else:
            got = rough
        surveyed = False
        # from a clifftop or a tower the level at one's feet is not the ground in the picture; the land far below is, and there a few metres are nothing
        if below.mean() > 0.15:
            k, fair = _by_the_land(d, survey, below)
            if fair > 0.45:
                got, floor = (k, fair), survey
                log(f"  measured by the land below: {fair:.0%} of it lies as the network reads it")
    # what the place says is far, and the network finds no nearer than that, is seen past whatever the distances come to
    hills = ~above & (survey > 0) & (survey < 1 / 600)
    past = above | (d < 1.25 * np.percentile(d[hills], 35)) if hills.mean() > 0.01 else above
    walls = built and built[0] and built[0][1] > 0.4
    if (got is None or got[1] < 0.11) and walls:  # out of a window, over a crowd: the houses alone measure it
        at = above | (built[1] == 0)
        got = float(np.median(built[0][0][~at] / np.maximum(d[~at], 1e-6))), 0.11
        log(f"  measured by the walls that stand there: {built[0][1]:.0%} of them lie as the network reads them")
    if got is None or got[1] < 0.11:
        log("  the photo stays flat: too little ground in it to measure by")
        return dict(near=None, lies=None, share=0.0, free=np.where(past, 0, 1.0).astype(np.float32), above=open_, camera=c, survey=survey, land=survey, measured=surveyed)
    a, share = got
    scales = [a]
    if surveyed:
        # past a river bank or the lip of a terrace the network misses the drop: the ground beyond keeps a scale of its own
        left = ~above & (np.abs(a * d / np.maximum(floor, 1e-6) - 1) > 0.25)
        left &= floor < 1 / 15
        for _ in range(3):
            more = fit(d, floor, left)
            if more is None or more[0] > a / 1.5 or (left & (np.abs(more[0] * d / np.maximum(floor, 1e-6) - 1) < 0.14)).mean() < 0.03:
                break
            scales.append(more[0])
            left &= np.abs(more[0] * d / np.maximum(floor, 1e-6) - 1) > 0.25
    q = _crisp(np.where(above, 0, a * d).astype(np.float32))
    low = ndimage.maximum_filter(q, 3) > ndimage.minimum_filter(q, 3) * 1.12 + 1e-3
    lies = np.zeros_like(above)
    for k in scales:
        lies |= (np.abs(q * k / a / np.maximum(floor, 1e-6) - 1) < (0.14 if surveyed else 0.4)) & ((k == a) | (floor < 1 / 15))
    lies &= (floor > 0) & ~above
    # what stands is as far off at its top as at its foot; ground gets nearer row by row
    fall = lambda v: ndimage.gaussian_filter1d(ndimage.gaussian_filter(v, 2), 3, axis=0, order=1)
    lies &= fall(np.log(q + 1e-4)) > 0.45 * fall(np.log(floor + 1e-4))
    lies = ndimage.binary_opening(lies, iterations=2)
    earth = lies.copy()
    # one thing after another: whatever hangs together at one depth, moved until its foot is on the ground
    stands = ~above & ~lies & (q > 1 / FAR)
    lab, n = ndimage.label(stands & ~low)
    size = np.bincount(lab.ravel(), minlength=n + 1)
    boxes = ndimage.find_objects(lab)
    foot = np.zeros_like(lies)
    # a foot meets the ground without a step; a twig in front of the river does not stand in it
    foot[:-6] = lies[6:] & (np.abs(q[:-6] / np.maximum(q[6:], 1e-6) - 1) < 0.12)
    by = np.ones(n + 1, np.float32)
    for i in np.flatnonzero(size > 150):
        if i == 0:
            continue
        box = boxes[i - 1]
        m = lab[box] == i
        at = m & foot[box]
        if at.sum() < 6:
            continue
        # each column by its lowest pixel, and the ground just under it
        y, x = np.nonzero(at)
        low_ = np.full(at.shape[1], -1)
        np.maximum.at(low_, x, y)
        x = np.flatnonzero(low_ >= 0)
        y = low_[x]
        s = float(np.median(floor[box[0].start + y + 1, box[1].start + x] / q[box][y, x]))
        if surveyed and s < 1.7:
            by[i] = s
    q = _straighten(q, lab, boxes, size)
    planes, laid = _upright(q, lab, boxes, size, c)
    if planes:
        log(f"  {planes} thin things stood up straight")
    # the rims between things go with the neighbour they are most like
    raw = q.copy()
    q *= by[lab]
    rim = stands & (lab == 0)
    if rim.any() and n:
        best = np.full(q.shape, np.inf, np.float32)
        for dy, dx in ((0, 2), (0, -2), (2, 0), (-2, 0), (0, 5), (0, -5), (5, 0), (-5, 0)):
            l2, r2 = np.roll(lab, (dy, dx), (0, 1)), np.roll(raw, (dy, dx), (0, 1))
            off = np.where(l2 > 0, np.abs(np.log((r2 + 1e-5) / (raw + 1e-5))), np.inf)
            take = rim & (off < best)
            best[take] = off[take]
            # as near as the thing itself, not half way to what is behind it; and the rim of a post is as straight as the post
            q[take] = (np.where(np.roll(laid, (dy, dx), (0, 1)), r2, np.maximum(raw, r2)) * by[l2])[take]
    if surveyed:
        rim &= q < floor  # nothing is behind the ground it hides
        q[rim] = np.maximum(raw[rim], floor[rim])
        q[lies] = floor[lies]
        if (world.data.get("scans") or [None])[0] is not None:
            q, crowns = by_crowns(world, c, q, stands)
            q = np.where(crowns, np.maximum(q, floor), q)  # nothing is behind the ground it hides
            if crowns.any():
                log(f"  {crowns.sum() / stands.sum():.0%} of what stands is as far off as the laser has it")
    if walls:
        # a wall is where the world has it, all of it; and what the photo sees past one, a wall by its own reading
        read, Q = built[0][0], built[1]
        front = (Q > 0) & ~above & (np.abs(read / np.maximum(Q, 1e-6) - 1) < 0.2)
        front = ndimage.binary_opening(front, iterations=2)
        past_it = (Q > 0) & ~above & (read < 0.8 * Q) & ~lies
        q[front], q[past_it] = Q[front], read[past_it]
        lies &= ~front
        earth &= ~front
        past = past & ~front
        kept = q.copy()
    free = np.where(past, np.minimum(q, 1 / 600), q)
    sure = None
    if surveyed and open_ground is not None:  # water, road and bare earth lie flat: one sees as far as the place has them, whatever the network reads there
        seen = cv2.resize(open_ground.astype(np.float32), (w, h), interpolation=cv2.INTER_LINEAR) > 0.5
        seen &= survey > 0
        sure = ndimage.binary_erosion(seen, iterations=1)
        # and what stands beside it is out by as much as it is: woods beyond a river are not nearer than the river
        out_by = np.where(seen, np.clip(survey / np.maximum(q, 1e-5), 1e-3, 1), 0).astype(np.float32)
        small = lambda v: cv2.resize(v.astype(np.float32), (w // 4, h // 4), interpolation=cv2.INTER_AREA)
        near_by, much = (cv2.GaussianBlur(small(v), (0, 0), w / 4 / 12) for v in (np.where(seen, np.log(np.maximum(out_by, 1e-3)), 0), seen))
        factor = np.exp(cv2.resize(near_by / np.maximum(much, 1e-3) * np.clip(much / 0.05, 0, 1), (w, h), interpolation=cv2.INTER_LINEAR))
        free = np.where(seen, np.minimum(free, survey), np.where((q > 0) & ~above, free * factor, free)).astype(np.float32)
    hung = np.zeros_like(lies)
    # a dashboard, a window frame, a thumb: whatever hangs before the lens and stands on nothing
    for i in np.flatnonzero(size > 0):
        if i == 0:
            continue
        box = boxes[i - 1]
        m = lab[box] == i
        near = np.median(q[box][m])
        if near > 1 / 4.2 and not (m & foot[box]).sum() > 0.2 * m.any(0).sum() and (near > 1 / 2.5 and (box[0].start < 4 or m.sum() > 0.04 * h * w) or box[0].stop < h - 4 or m.shape[0] < 0.1 * h):
            wide = tuple(slice(max(v.start - 4, 0), v.stop + 4) for v in box)
            rim = ndimage.binary_dilation(lab[wide] == i, iterations=4) & ((lab[wide] == 0) | (lab[wide] == i)) & ~lies[wide]
            q[wide][rim] = 0
            hung[wide] |= rim
    if surveyed:
        # here the place knows its ground, so whatever neither lies on it, stands on it nor is cut off by the frame's edge was misread
        lost = np.ones(n + 1, bool)
        lost[0] = False
        lost[np.unique(lab[foot])] = False
        lost[np.unique(lab[-3:])] = False
        lost[np.unique(lab[(q > 1 / 3.5) & (q > 3 * floor)])] = False  # a flower before the lens
        q[lost[lab]] = 0
        q[~lies & (lab == 0) & (np.abs(q / np.maximum(raw, 1e-6) - 1) < 1e-6) & ~ndimage.binary_dilation((lab > 0) & ~lost[lab], iterations=4)] = 0
        if len(scales) > 1:
            # with a drop misread somewhere, the place's own ground is the better one, as far as the photo's runs on without a step
            level = (raw * min(scales) / a < 1.2 * survey) & ~low & ~above
            q[lies | ndimage.binary_propagation(lies & level, mask=level)] = 0
    if walls:
        q[front | past_it] = kept[front | past_it]
        hole = (q == 0) & (Q > 0) & ~above & (read > 1 / FAR)  # no thing with a foot to stand on, but there all the same
        q[hole] = read[hole]
        log(f"  the photo lies on {front.sum() / max(1, ((Q > 0) & ~above).sum()):.0%} of the walls in sight")
    # water goes on moving: the place's own, not a picture of it
    q[_on_water(world, c, floor, -0.02 if surveyed else 0.7) & (q < 1.4 * floor)] = 0  # (a floor that is only the level at one's feet lies on the water, not under it)
    if water is not None:  # nor does what is mirrored in it stand anywhere
        wet = cv2.resize(water.astype(np.float32), (w, h), interpolation=cv2.INTER_LINEAR) > 0.5
        q[wet], lies[wet], earth[wet] = 0, False, False
    if surveyed and open_ground is not None:  # a road, a beach or a bare field does not stand up, however the network reads a line across it
        flat_ = (cv2.resize(open_ground.astype(np.float32), (w, h), interpolation=cv2.INTER_LINEAR) > 0.6) & (q > 0) & ~lies & (survey > 1 / 150) & (q < 1.7 * survey)
        flat_ = ndimage.binary_opening(flat_, iterations=3)
        q[flat_], lies[flat_], earth[flat_] = survey[flat_], True, True
    if walls:  # scraps over and between the roofs, that were read as neither one house nor the next: the town has roofs, tanks and gables of its own
        loose = (q > 0) & ~front & ~lies
        grounded, on = np.zeros_like(loose), np.ones(w, bool)  # what has the ground under it all the way down may be a person or a post
        for y in range(h - 1, -1, -1):
            on = np.where(loose[y], on, lies[y])
            grounded[y] = loose[y] & on
        grounded = ndimage.binary_dilation(grounded, iterations=3) & loose
        bits, k = ndimage.label(loose)
        great = np.bincount(bits.ravel(), ndimage.binary_opening(loose, np.ones((9, 9))).ravel(), k + 1) > 0.03 * h * w
        great[0] = False
        q[loose & ~grounded & ~great[bits]] = 0
    if surveyed:  # nothing is seen through measured ground: a bush read as beyond the bank it grows on stands on the bank
        for i, box in enumerate(ndimage.find_objects(lab), 1):
            if box is None:
                continue
            m = (lab[box] == i) & (q[box] > 0) & ~lies[box]
            hid = m & (survey[box] > 1.04 * q[box])
            if hid.sum() > max(60, .05 * m.sum()):
                q[box][m] *= min(float(np.percentile((survey[box][hid] / q[box][hid]), 80)), 2.0) * 1.03
        # a bank that faces the camera is seen as squarely as a wall is: it wears the photo, brush and roots and all, which nobody could guess
        turned = np.abs(np.gradient(np.log(np.maximum(cv2.GaussianBlur(survey, (0, 0), 3), 1e-6)), axis=0)) * c.f
        faced = ndimage.binary_opening((survey > 1 / 15) & (turned < 2.2) & ~above & ~hung & (q < 1.03 * survey), np.ones((9, 9)))
        faced |= ndimage.binary_dilation(faced, iterations=int(0.022 * h)) & (q == 0) & (survey > 1 / 15) & ~above & ~hung  # up to its very brink
        q[faced] = 1.03 * survey[faced]
        lies &= ~faced
    else:
        faced = np.zeros_like(lies)
    # a rim whose thing is gone goes too
    q[(lab == 0) & ~lies & ~faced & ~ndimage.binary_dilation((q > 0) & ((lab > 0) | lies), iterations=5)] = 0
    # between a thing and the brink it grows on a crack may be left, through which one would see down to the river
    away, (r, i) = ndimage.distance_transform_edt(q == 0, return_indices=True)
    beside = q[r, i]
    q = np.where((q == 0) & (away < 0.022 * h) & ~above & (floor < 0.6 * beside) & (free > 0.6 * beside) & (free < 1.7 * beside), beside, q)
    # a seam between two pieces of one thing, where the ground's own brink runs behind it
    whole = q.copy()
    for dy, dx in ((0, 1), (1, 0), (1, 1), (1, -1)):
        for k in (2, 4):
            one, two = (np.roll(q, (k * o * dy, k * o * dx), (0, 1)) for o in (1, -1))
            both = (np.minimum(one, two) > 0) & (np.maximum(one, two) < 1.25 * np.minimum(one, two)) & ~above & (free > 0.6 * one)
            seam = both & (q < 0.8 * np.minimum(one, two))
            whole[seam] = np.maximum(whole, np.maximum(one, two))[seam]
    q = whole
    # a crumb at a thing's rim that was read as farther off, half leaf and half what shines behind it, belongs to the thing
    firm = ndimage.binary_opening((q > 0) & (np.abs(q / np.maximum(cv2.medianBlur(q.astype(np.float32), 5), 1e-6) - 1) < 0.05), np.ones((7, 7)))
    away, (r, i) = ndimage.distance_transform_edt(~firm, return_indices=True)
    crumb = (q > 0) & ~firm & ~lies & ~faced & (away < 0.03 * h) & (q < 0.93 * q[r, i]) & (q[r, i] > 1 / 40)
    bits, k = ndimage.label(crumb, np.ones((3, 3)))
    crumb &= (np.bincount(bits.ravel(), minlength=k + 1) < 0.0015 * h * w)[bits]
    q[crumb] = q[r, i][crumb]
    for i, box in enumerate(ndimage.find_objects(lab), 1):  # and what is nearly all at one distance is there with every leaf: a thistle, a sign
        m = (lab[box] == i) & (q[box] > 1 / 40) & ~lies[box] & ~faced[box] if box is not None else np.zeros(1, bool)
        if m.sum() > 60 and (np.abs(q[box][m] / (mid := float(np.median(q[box][m]))) - 1) < 0.15).mean() > 0.75:
            q[box][m & (q[box] < 0.85 * mid)] = mid
    q[shining(image, q, q > np.where(lies | faced, 9, 1 / 25))] = 0
    q = firmed(q, ~lies & ~faced)
    if people is not None:
        q[cv2.resize(ndimage.maximum_filter(people, 9).astype(np.float32), (w, h)) > 0.3] = 0  # they have a print of their own
    q[(q > 1 / NEAR) | (q < 1 / FAR)] = 0
    # the sky shines through the rim of a tree: leave the outermost pixel off whatever is thick enough to spare it
    body = ndimage.binary_opening(q > 0, np.ones((5, 5)))
    q[body & ~ndimage.binary_erosion(q > 0, border_value=1)] = 0
    log(f"  unfolded: {share:.0%} of what could be ground fits the network's reading, {(stands & (q > 0)).mean():.0%} of the frame stands up from it")
    return dict(near=q, lies=lies & (q > 0), earth=earth, share=share, free=free, above=open_, camera=c, survey=floor, land=survey, measured=surveyed, walls=front & (q > 0) if walls else None, built=Q if walls else None, read=read if walls else None, sure=sure, flat=laid & (q > 0), wet=None if water is None else cv2.resize(water.astype(np.float32), (w, h), interpolation=cv2.INTER_LINEAR) > 0.5)


def seen_through(u: dict, P: np.ndarray, slack: float = 1.45, before: bool = False) -> tuple[np.ndarray, np.ndarray]:
    """For points of the world (n, 3): is it in the frame, and does the photo see past it? With `before`, is something in front of it?"""
    px, d = u["camera"].project(P)
    h, w = u["free"].shape
    inside = (d > 0.3) & (px[:, 0] >= 0) & (px[:, 0] < w) & (px[:, 1] >= 0) & (px[:, 1] < h)
    i = np.clip(px, 0, (w - 1, h - 1)).astype(int)
    at = u["free"][i[:, 1], i[:, 0]] * d
    return inside, inside & ((at > 1 / slack) if before else (at < 1 / slack))


def gone(u: dict, trees: np.ndarray, surveyed: bool, old: bool = False) -> np.ndarray:
    """Which trees (x, y, z, height, crown radius, …) the photo proves are not there, or would have stood on the photographer."""
    c = u["camera"]
    out = np.zeros(len(trees), bool)
    away = np.hypot(trees[:, 0] - c.x, trees[:, 2] - c.z)
    out |= (away < np.maximum(trees[:, 4] * 0.9, 1.0)) & (trees[:, 1] + trees[:, 3] > c.y - 0.5)
    near = np.flatnonzero(away < (1200 if old else 70 if surveyed else 200))  # (in an old photo's day today's woods were not there, however well they are measured)
    if len(near):
        a = np.linspace(0, 2 * np.pi, 9)[:-1]
        ball = np.array([(0, 0.95, 0), (0, 0.7, 0), (0, 0.45, 0)] + [(q * np.cos(t), f, q * np.sin(t)) for f, q in ((0.45, 0.8), (0.65, 0.8), (0.8, 0.6), (0.92, 0.3)) for t in a])
        T = trees[near]
        P = np.stack([T[:, None, 0] + ball[:, 0] * T[:, None, 4], T[:, None, 1] + ball[:, 1] * T[:, None, 3], T[:, None, 2] + ball[:, 2] * T[:, None, 4]], -1)
        crown = P
        inside, through = (v.reshape(P.shape[:2]) for v in seen_through(u, P.reshape(-1, 3)))
        inside = inside & ~seen_through(u, P.reshape(-1, 3), 0.8, before=True)[1].reshape(P.shape[:2])  # what somebody stands before says nothing
        out[near] |= (inside.sum(1) >= 3) & (through.sum(1) > 0.6 * inside.sum(1))
        out[near] |= (inside[:, :3].sum(1) >= 1) & (inside.sum(1) >= 6) & (through[:, :3] == inside[:, :3]).all(1)  # nothing where its stem should be
        # one whose boughs would reach in from beside the lens, where the photo sees past them
        close = away[near] < np.minimum(T[:, 4] * 1.5 + 1, 9)
        beside = np.flatnonzero(close | (old & (away[near] < np.minimum(T[:, 4] * 2.2 + 3, 12))))
        if len(beside):
            t = T[beside]
            P = np.stack([t[:, None, 0] + 1.35 * ball[:, 0] * t[:, None, 4], t[:, None, 1] + ball[:, 1] * t[:, None, 3], t[:, None, 2] + 1.35 * ball[:, 2] * t[:, None, 4]], -1)
            reach, over = (v.reshape(P.shape[:2]).sum(1) for v in seen_through(u, P.reshape(-1, 3)))
            out[near[beside]] |= (over >= 1) & (over > 0.6 * reach)
            if old:  # nobody sets a tripod up inside a thicket
                out[near[close]] = True
        # a tall one a few steps off fills the frame with a short length of itself, and every point above falls outside: look all the way up it
        tall = np.flatnonzero(away[near] < (60 if old else 25))
        if len(tall):
            t, up = T[tall], np.linspace(0.04, 0.96, 45)
            across = np.stack([-(t[:, 2] - c.z), t[:, 0] - c.x], -1) / np.maximum(away[near[tall]], 0.1)[:, None]
            for way in (0, -0.6, 0.6, *((-1, 1) if old else ())):  # its stem, and its boughs to either side
                r = way * t[:, 4]
                P = np.stack([np.repeat((t[:, 0] + r * across[:, 0])[:, None], 45, 1), t[:, 1:2] + up * t[:, 3:4], np.repeat((t[:, 2] + r * across[:, 1])[:, None], 45, 1)], -1)
                if way:
                    P = P[:, 3:]  # (a spruce has boughs down to its foot)
                into, past_ = (v.reshape(P.shape[:2]) for v in seen_through(u, P.reshape(-1, 3)))
                reach, over = into.sum(1), past_.sum(1)
                out[near[tall]] |= (reach >= 4) & (over > 0.75 * reach)
                if old:  # it may have been there and small, but where the photo has sky and hills behind its upper half it was not yet so tall
                    rank = np.cumsum(into[:, ::-1], 1)[:, ::-1]  # 1 for the highest point in the frame
                    upper = into & (rank <= np.maximum(reach, 1)[:, None] * 0.4 + 1)
                    out[near[tall]] |= (reach >= 4) & ((past_ & upper).sum(1) >= 0.85 * upper.sum(1))
        if not surveyed:  # a tree thrown in by guesswork, where the photo has a real one to stand up
            inside, past = (v.reshape(crown.shape[:2])[:, :3] for v in seen_through(u, crown.reshape(-1, 3), 0.62))
            out[near] |= (inside.sum(1) >= 2) & (past.sum(1) >= 2)
        # its crown may be lost among others; the ground where its trunk would stand is plain to see
        up = np.array([0.3, 0.8, 1.3, 1.8, 2.3])
        P = np.stack([np.repeat(T[:, :1], 5, 1), T[:, 1:2] + up, np.repeat(T[:, 2:3], 5, 1)], -1)
        inside, through = (v.reshape(-1, 5).sum(1) for v in seen_through(u, P.reshape(-1, 3), 1.25))
        out[near] |= (inside >= 3) & (through > 0.7 * inside)
    return out


def woods(image: np.ndarray, size: tuple[int, int]) -> np.ndarray:
    """Which parts of a photo, black and white or not, look like standing trees: a wood seen from aside is all upright streaks of trunk and crown, and open
    ground with bushes on it all level ones. 0 to 1, for a picture of `size` (height, width)."""
    v = cv2.resize(image, (size[1], size[0]), interpolation=cv2.INTER_AREA).astype(np.float32)
    v = cv2.GaussianBlur(np.log((v if v.ndim == 2 else v.mean(-1)) + 4), (0, 0), size[1] / 1000)
    x, y = (cv2.GaussianBlur(cv2.Sobel(v, cv2.CV_32F, *way) ** 2, (0, 0), size[1] / 110) for way in ((1, 0), (0, 1)))
    return np.clip((x / np.maximum(x + y, 1e-9) - .25) / .25, 0, 1)


def slim(share: np.ndarray, tall: np.ndarray | None = None, wide: np.ndarray | None = None) -> np.ndarray:
    """How broad a tree was when it had this share of its height, as a share of what it is now: young trees of a wood race for the light, and
    are slender. With its height and crown radius of now, none that has grown since was broader than such a pole is."""
    less = share * (.55 + .45 * share)
    if tall is None or wide is None:
        return less
    return np.where(share < .95, np.minimum(less, (.5 + .15 * tall * share) / np.maximum(wide, .1)), less)


def glades(image: np.ndarray, size: tuple[int, int], river: np.ndarray | None = None) -> np.ndarray:
    """Where a photo shows pale open ground among trees or along a river: gravel and dry grass are plainly lighter than any leaves about them, and
    in one piece. A mask of `size` (height, width); the river itself, `river`, is left out."""
    h, w = size
    v = cv2.resize(image, (w, h), interpolation=cv2.INTER_AREA).astype(np.float32)
    v = cv2.GaussianBlur(np.log((v if v.ndim == 2 else v.mean(-1)) + 4), (0, 0), w / 1200)
    wood = woods(image, size) > .6
    if river is not None:
        wet = cv2.dilate(cv2.resize(river.astype(np.uint8), (w, h), interpolation=cv2.INTER_NEAREST), np.ones((3, 3), np.uint8)) > 0
        wood &= cv2.dilate(wet.astype(np.uint8), np.ones((9, 9), np.uint8)) == 0
    soft = lambda m: cv2.GaussianBlur(m.astype(np.float32), (0, 0), w / 20)
    many = soft(wood)
    usual = soft(v * wood) / np.maximum(many, 1e-3)
    apart = np.sqrt(np.maximum(soft(v * v * wood) / np.maximum(many, 1e-3) - usual ** 2, 1e-4))
    pale = (v > usual + np.maximum(1.2 * apart, .3)) & (many > .03)
    if river is not None:
        pale &= ~wet
    for how in (cv2.MORPH_CLOSE, cv2.MORPH_OPEN):
        pale = cv2.morphologyEx(pale.astype(np.uint8), how, np.ones((3, 3), np.uint8))
    _, lab, stats, _ = cv2.connectedComponentsWithStats(pale)
    return (stats[:, 4] > w * w / 50000)[lab] & (lab > 0)


def below_the_light(u: dict, trees: np.ndarray, open_: np.ndarray, reach: float = 2500.0) -> np.ndarray:
    """What share of its height a tree or a bush may have where the photo shows open ground (`glades`) behind it: up to where that begins, and
    none if it begins at the foot."""
    c, share = u["camera"], np.ones(len(trees), np.float32)
    if not len(trees):
        return share
    away = np.hypot(trees[:, 0] - c.x, trees[:, 2] - c.z)
    at = np.flatnonzero((away > 60) & (away < reach))
    up, (h, w) = np.linspace(.04, .96, 16), open_.shape
    px, d = c.project((trees[at][:, None, :3] + np.array([[[0, 1, 0]]]) * (up[:, None] * trees[at][:, 3, None, None])).reshape(-1, 3))
    x, y = np.clip(px, 0, (w - 1, h - 1)).astype(int).T
    on = (d > 1) & (px[:, 0] >= 0) & (px[:, 0] < w) & (px[:, 1] >= 0) & (px[:, 1] < h) & (u["free"][y, x] * d < 1.35)  # (and nothing nearer hides it)
    seen = (on & open_[y, x]).reshape(-1, len(up))
    first = np.where(seen.any(1), up[seen.argmax(1)], 1)
    share[at] = np.where(first < .25, 0, first)
    return share


def _afloat(u: dict):
    """Tells of places in the picture whether the photo has its river there (channel.py)."""
    if (seen := u.get("river")) is None:
        return lambda px: np.zeros(len(px), bool)
    k = seen.shape[1] / u["free"].shape[1]
    return lambda px: seen[tuple(np.clip(px[:, ::-1] * k, 0, (seen.shape[0] - 1, seen.shape[1] - 1)).astype(int).T)]


def as_they_were(u: dict, trees: np.ndarray, lost: np.ndarray, reach: float = 2500.0, image: np.ndarray | None = None, alone: bool = False) -> tuple[np.ndarray, np.ndarray]:
    """How tall the trees of today stood in an old photo, as a share of what they have now, and which were not there at all. Where the photo shows
    the river, a road or bare ground behind the top of one, it was no taller than that; a wood hides most of its own trees, and those go by
    the ones around them that can be told, unless each is asked for `alone`."""
    c = u["camera"]
    share, lost = np.ones(len(trees), np.float32), lost.copy()
    if u.get("sure") is None or u.get("wet") is None or not len(trees):
        return share, lost
    away = np.hypot(trees[:, 0] - c.x, trees[:, 2] - c.z)
    far = np.flatnonzero((away > 10) & (away < reach))  # (nearer than that nobody can say, and `gone` clears the tripod's own place)
    T = trees[far]
    up = np.linspace(.08, 1, 24)
    h, w = u["free"].shape
    afloat = _afloat(u)
    across = np.stack([-(T[:, 2] - c.z), T[:, 0] - c.x], -1) / away[far][:, None]
    tops, bare, plain = [], np.ones(len(T), bool), np.zeros(len(T), bool)
    for way in (0, -.4, .4):
        k = way * T[:, 4]
        P = np.stack([np.repeat((T[:, 0] + k * across[:, 0])[:, None], 24, 1), T[:, 1:2] + up * T[:, 3:4], np.repeat((T[:, 2] + k * across[:, 1])[:, None], 24, 1)], -1).reshape(-1, 3)
        px, d = c.project(P)
        inside = (d > 1) & (px[:, 0] >= 0) & (px[:, 0] < w) & (px[:, 1] >= 0) & (px[:, 1] < h)
        x, y = np.clip(px, 0, (w - 1, h - 1)).astype(int).T
        at = u["free"][y, x] * d
        river = afloat(px)
        # (flat ground is as far off as the survey has it, to a few hundredths; the rest is a network's guess)
        past = (inside & (river | (at < np.where(u["sure"][y, x], 1 / 1.08, 1 / 1.6)))).reshape(-1, 24)
        inside = inside.reshape(-1, 24)
        # where the river shows through a trunk there is none, nor anything over it, though the top would stand before the dark woods across
        gap = (inside & river.reshape(-1, 24)) & (up > .2)
        gap[:, 1:] &= gap[:, :-1]
        past |= inside & np.maximum.accumulate(gap, 1)
        plain |= (inside & river.reshape(-1, 24)).any(1)  # nothing tells so sharply as the river behind it
        bare &= inside[:, :8].all(1) & (river | u["wet"][y, x]).reshape(-1, 24)[:, :8].all(1)  # open water where it would stand
        # everything from here up is seen past; a near one goes on out of the top of the frame, and what holds just below its edge holds above
        out = np.minimum.accumulate(~inside[:, ::-1] & (px[:, 1] < 0).reshape(-1, 24)[:, ::-1], 1)[:, ::-1]
        first = 24 - np.minimum.accumulate((past | out)[:, ::-1], 1).sum(1)
        tops.append(np.where((inside.sum(1) >= 3) & (inside | out | (px[:, 1] >= h).reshape(-1, 24)).all(1), np.where((first >= 24) | (past.sum(1) < 1), 1, up[np.minimum(first, 23)]), np.nan))
    tops = np.array(tops)
    known = np.isfinite(tops).all(0)
    top = np.where(known, np.median(np.nan_to_num(tops, nan=1), 0), 1)
    told = known & (top < .97)
    fair = _before(u, T)  # with the river behind all of it a tree is seen whole, tall or low; deeper in the wood only one that overtops the rest shows
    # what is told of some goes for the stand they are of
    if alone:
        top = np.where(told & plain, top, 1)
    elif told.any():
        from scipy.spatial import cKDTree
        near, n = cKDTree(T[told][:, [0, 2]]).query(T[:, [0, 2]], min(40, int(told.sum())), distance_upper_bound=300)
        near, n = near.reshape(len(T), -1), n.reshape(len(T), -1)
        v = np.append(top[told], 0)[np.minimum(n, told.sum())]
        k = np.where(np.isfinite(near), np.exp(-(np.where(np.isfinite(near), near, 0) / 110) ** 2), 0)
        k *= np.append(np.where(plain[told], 12, 1), 0)[np.minimum(n, told.sum())]
        sum_ = k.sum(1)
        round_ = (k * v).sum(1) / np.maximum(sum_, 1e-6)
        trust = np.clip(sum_ / 3, 0, 1)
        whole = float(np.median(top[told & plain])) if (told & plain).sum() > 30 else 1.0  # too far from those, the woods as a whole
        guess = whole + (round_ - whole) * trust
        fair &= plain & (top * T[:, 3] > 4.5)  # (lower than that was brush along the water, which says nothing of a wood)
        if fair.sum() > 30:
            near, n = cKDTree(T[fair][:, [0, 2]]).query(T[:, [0, 2]], min(100, int(fair.sum())))
            k = np.exp(-(near / 260) ** 2) + 1e-3
            # A tree puts on metres, not shares: what those by the river have grown since is what the others have, so that an old wood was a wood then too
            grew = ((1 - top) * T[:, 3])[fair][n]
            order = np.argsort(grew, 1)
            grew, k = np.take_along_axis(grew, order, 1), np.take_along_axis(k, order, 1)
            grew = np.take_along_axis(grew, (np.cumsum(k, 1) >= .5 * k.sum(1, keepdims=True)).argmax(1)[:, None], 1)[:, 0] * (.7 + .6 * np.random.default_rng(3).random(len(T)))
            guess = np.clip(1 - grew / np.maximum(T[:, 3], 1), .25, 1)
        # One that is told but has no river behind it was only no taller than what is seen over it, and that may be a hill: the wood says how tall.
        top = np.where(told & plain, top, np.minimum(top, np.maximum(guess, .25) * np.where(told, 1.15, 1)))
    share[far] = np.clip(top, 0, 1)
    if image is not None:  # where today's trees stand on what was open then, a few saplings are all there was
        px, d = c.project(T[:, :3] + np.array([[0, 1, 0]]) * .35 * T[:, 3:4])
        on = (d > 1) & (px[:, 0] >= 0) & (px[:, 0] < w) & (px[:, 1] >= 0) & (px[:, 1] < h) & (away[far] > 100)
        x, y = np.clip(px, 0, (w - 1, h - 1)).astype(int).T
        on &= u["free"][y, x] * d < 1.35  # (and not hidden by something nearer)
        pic = woods(image, (h, w))
        thick = np.where(on, pic[y, x], 1)
        px, d = c.project(T[:, :3] + np.array([[0, 1, 0]]) * .06 * T[:, 3:4])  # and it roots where its foot shows: not on the open ground before a wood
        foot = on & (px[:, 0] >= 0) & (px[:, 0] < w) & (px[:, 1] >= 0) & (px[:, 1] < h)
        x0, y0 = np.clip(px, 0, (w - 1, h - 1)).astype(int).T
        thick = np.where(foot, np.minimum(thick, pic[y0, x0]), thick)
        luck = np.random.default_rng(5).random(len(far))
        # What grew on open ground is picked out one by one (stipple.py). A few upright
        # streaks by themselves on it are a clump of young ones.
        wide = np.where(on, cv2.GaussianBlur(pic, (0, 0), w / 28)[y, x], 1)
        young = (3 + 3 * luck) / np.maximum(T[:, 3], 1)
        share[far] = np.where(thick < .35, 0, np.where(wide < .45, np.maximum(np.minimum(share[far], young), .23), share[far] * np.clip(.4 + thick, 0, 1) * np.clip(.5 + (wide - .42) * 4, 0, 1)))  # (the looser a wood, the younger)
        share[far] = np.minimum(share[far], 1)
        then = share[far] * T[:, 3]
        # by itself on open ground, and no taller than a man: that is scrub, and the photo has its own (stipple.py)
        # (and from far off no sapling shows by itself: a dark speck there is found the same way)
        share[far] = np.where((wide < .45) & ((then < 1.7) | (away[far] > 900) & (thick < .6)), 0, share[far])
        # A wood of one age has no giants in it: none a third taller than those about it
        if (wood := then > 2.5).sum() > 30:
            from scipy.spatial import cKDTree
            near, n = cKDTree(T[wood][:, [0, 2]]).query(T[:, [0, 2]], 24)
            usual = np.where(near[:, 11] < 80, np.median(then[wood][n], 1), np.inf)
            share[far] = np.where(plain & told, share[far], np.minimum(share[far], 1.33 * usual / np.maximum(T[:, 3], 1)))
    none = share < .22
    none[far] |= bare
    lost[far] = np.where(known | (away[far] > 60), none[far], lost[far])  # small, not gone
    share[none] = 1
    return share, lost


def _before(u: dict, T: np.ndarray) -> np.ndarray:
    """Which trees of at least 6 m have the river behind them from a quarter of their height up."""
    out, bed = np.zeros(len(T), bool), u.get("bed")
    if bed is None or not len(T):
        return out
    c = u["camera"].scaled(bed.shape[1])
    up = np.linspace(.25, 1, 8)
    px, d = c.project(np.stack([np.repeat(T[:, :1], 8, 1), T[:, 1:2] + up * T[:, 3:4], np.repeat(T[:, 2:3], 8, 1)], -1).reshape(-1, 3))
    x, y = np.clip(px, 0, (bed.shape[1] - 1, bed.shape[0] - 1)).astype(int).T
    on = (d > 1) & (px >= 0).all(1) & (px[:, 0] < bed.shape[1]) & (px[:, 1] < bed.shape[0]) & bed[y, x]
    return on.reshape(-1, 8).all(1) & (T[:, 3] > 6)


def as_they_stood(u: dict, world, trees: np.ndarray, image: np.ndarray, reach: float = 2500.0, share: np.ndarray | None = None) -> np.ndarray:
    """The trees an old photo shows where none stand now: rows like those of `trees`, each the twin of one that still grows near by, and as
    tall as the photo leaves room for. Those that still grow had this `share` of their height then, and among them no twin overtops the wood."""
    from . import surface
    c, grown = u["camera"], share
    none = trees[:0]
    if u.get("wet") is None or len(trees) < 50:
        return none
    from scipy.spatial import cKDTree
    rng = np.random.default_rng(11)
    tall = trees[trees[:, 3] > 5]
    if len(tall) < 50:
        return none
    step = float(np.clip((.5 + .15 * np.median(tall[:, 3]) * .7) * 2.4, 3.5, 9))
    g = np.arange(-reach, reach, step)
    x, z = (v.ravel() for v in np.meshgrid(g, g))
    x, z = c.x + x + rng.uniform(-.7, .7, len(x)) * step, c.z + z + rng.uniform(-.7, .7, len(z)) * step
    away = np.hypot(x - c.x, z - c.z)
    m = (away > 60) & (away < reach)
    x, z = x[m], z[m]
    h, w = u["free"].shape
    # only what the frame holds, before anything dear
    y = np.asarray(world.height(x, z, "ground"))
    px, d = c.project(np.column_stack([x, y, z]))
    m = (d > 1) & (px[:, 0] >= 0) & (px[:, 0] < w) & (px[:, 1] >= -h * .05) & (px[:, 1] < h * 1.05)
    x, y, z = x[m], y[m], z[m]
    old, there = cKDTree(tall[:, [0, 2]]), cKDTree(trees[:, [0, 2]])
    if share is not None and (still := trees[:, 3] * share > .45 * np.median(tall[:, 3])).sum() > 50:  # (what was brush then makes no wood)
        there = cKDTree(trees[still][:, [0, 2]])
    near, n = old.query(np.column_stack([x, z]), 60)
    pick = n[np.arange(len(x)), rng.integers(0, 60, len(x))]
    ok = (near[:, 0] < 400) & (there.query(np.column_stack([x, z]))[0] > step * .8)
    x, y, z, pick = x[ok], y[ok], z[ok], pick[ok]
    new = tall[pick].copy()
    new[:, 0], new[:, 1], new[:, 2] = x, y, z
    thick = np.ones(len(new), bool)
    pic = woods(image, (h, w))
    for up in (.1, .5):  # it takes trees at its foot and trees at its crown
        px, d = c.project(new[:, :3] + np.array([[0, 1, 0]]) * up * new[:, 3:4])
        on = (d > 1) & (px[:, 0] >= 0) & (px[:, 0] < w) & (px[:, 1] >= 0) & (px[:, 1] < h)
        i, j = np.clip(px, 0, (w - 1, h - 1)).astype(int).T
        thick &= on & (pic[j, i] > .8) & ~u["wet"][j, i] & ~_afloat(u)(px) & (u["free"][j, i] * d < 2.5)
    wide = np.ones(len(new), bool)  # not yet told by a finer ring
    for r, g in enumerate(world.grids):
        kinds = world.data["classes"][r]
        by = kinds.shape[0] // g.n
        inside = wide & g.contains(new[:, 0], new[:, 2])
        i, j = (np.clip(np.rint(v).astype(int), 0, g.n - 1) for v in g.rc(new[inside, 0], new[inside, 2]))
        thick[inside] &= ~np.isin(kinds[::by, ::by][i, j], (surface.BED, surface.ASPHALT, surface.PAVING, surface.ROCK, surface.SAND))
        wide &= ~inside
    new = new[thick]
    if share is not None and len(new):  # as tall as the wood it is in, as far as anybody can tell from those that still stand
        was = trees[:, 3] * grown
        near, n = cKDTree(trees[:, [0, 2]]).query(new[:, [0, 2]], 40)
        top = np.quantile(was[n], .92, axis=1) * (.34 + .74 * rng.random(len(new)))  # (some three times as tall as others: a wood nobody planted)
        k = np.where(near[:, 9] < 400, np.minimum(1, top / new[:, 3]), 1)  # (with no wood about it, nobody knows)
        new[:, 4] *= slim(k, new[:, 3], new[:, 4])
        new[:, 3] *= k
    share, lost = as_they_were(u, new, np.zeros(len(new), bool), alone=grown is not None)
    new[:, 4] *= slim(share, new[:, 3], new[:, 4])
    new[:, 3] *= share
    # a young wood comes up in thickets, with bare gravel between them
    k = rng.uniform(0, 1 / 14, (24, 2)) * rng.choice([-1, 1], (24, 2))
    patch = np.cos(new[:, [0, 2]] @ k.T + rng.uniform(0, 2 * np.pi, 24)).mean(1) * 24 ** .5  # about .7 either way
    low = np.clip((6 - new[:, 3]) / 3, 0, 1)
    return new[~lost & (new[:, 3] > 2) & (patch + rng.normal(0, .3, len(new)) > -.45 - 3 * (1 - low))]


def along_the_edge(u: dict, world, trees: np.ndarray, image: np.ndarray | None = None, reach: float = 700.0) -> np.ndarray:
    """The trees whose tops stand before the river along the lower edge of an old photo, their feet below it: on the near bank, and as tall as the
    dark line they draw across the water. Rows like those of `trees`."""
    from scipy.spatial import cKDTree
    c, seen, none = u["camera"], u.get("river"), trees[:0]
    leafy = trees[(trees[:, 3] > 4)]
    if seen is None or len(leafy) < 50:
        return none
    H, W = seen.shape
    c = c.scaled(W)
    land = ~cv2.morphologyEx(seen.astype(np.uint8), cv2.MORPH_CLOSE, np.ones((5, 5), np.uint8)).astype(bool)
    top = np.where(land.all(0), 0, H - np.argmin(land[::-1], 0))  # the uppermost row of what joins on to the lower edge
    top[top < .7 * H] = H + 1  # (there it goes on up the bank, and other things tell)
    rng, step = np.random.default_rng(29), 1.7
    g = np.arange(-reach, reach, step)
    x, z = (v.ravel() for v in np.meshgrid(g, g))
    x, z = c.x + x + rng.uniform(-.4, .4, len(x)) * step, c.z + z + rng.uniform(-.4, .4, len(z)) * step
    near = np.hypot(x - c.x, z - c.z) < reach
    y = np.asarray(world.height(x[near], z[near], "ground"))
    x, z = x[near], z[near]
    px, d = c.project(np.column_stack([x, y, z]))
    on = (d > 40) & (d < reach) & (px[:, 0] >= 0) & (px[:, 0] < W) & (px[:, 1] > .7 * H) & (px[:, 1] < 1.3 * H)
    x, y, z, px, d = x[on], y[on], z[on], px[on], d[on]
    grid, wet = world.grids[0], (world.data.get("water_wet") or [None])[0]
    if wet is None or not len(x):
        return none
    i, j = (np.clip(np.rint(v).astype(int), 0, grid.n - 1) for v in grid.rc(x, z))
    afloat, known = np.asarray(wet)[i, j] > 0, grid.contains(x, z)
    part = px[:, 0].astype(int) * 40 // W  # the bank's own edge against the water, a fortieth of the frame at a time: only what rises over that is a tree
    r, k = np.nonzero(np.asarray(wet) > 0)
    X, Z = (np.broadcast_to(v, (grid.n, grid.n))[r, k] for v in grid.centres())
    shore, far = c.project(np.column_stack([X, np.asarray(world.data["water_level"][0])[r, k], Z]))
    on = (far > 40) & (far < reach) & (shore[:, 0] >= 0) & (shore[:, 0] < W)
    edge = np.zeros(40)
    np.maximum.at(edge, shore[on, 0].astype(int) * 40 // W, shore[on, 1])
    from . import nd as ndimage
    ground, many = ndimage.label(~(np.asarray(wet) > 0))  # (a shoal out in the river is no bank)
    bank = np.bincount(ground.ravel(), minlength=many + 1) * grid.cell ** 2 > 2000
    dry = known & ~afloat & bank[ground[i, j]] & (px[:, 1] > np.maximum(edge[part], .9 * H)) & (edge[part] > 0)
    x, y, z, px, d, part = x[dry], y[dry], z[dry], px[dry], d[dry], part[dry]
    if not len(x):
        return none
    q = px[:, 0].astype(int)
    bare = np.full(40, np.inf)  # the line the bank would draw with nothing on it, to within a step
    np.minimum.at(bare, part, px[:, 1])
    up = px[:, 1] - top[q]  # pixels from its foot to the line
    tall = up * d / c.f * rng.uniform(.7, 1.0, len(x))
    old = cKDTree(trees[:, [0, 2]]).query(np.column_stack([x, z]))[0]
    tree = (top[q] < edge[part] - .01 * H) & (tall > 2.5) & (tall < 16) & (old > .22 * tall) & (rng.random(len(x)) < (step / 4) ** 2)
    # between them the bank is dark with brush up to the line, down to the water
    brush = ~tree & ((bare[part] - top[q]) * d / c.f > .4 + 1.8 * step * (c.y - y) / d) & (tall > .8) & (old > .8) & (rng.random(len(x)) < .5)
    # a conifer draws a spike on the water, a cottonwood or a juniper a dome
    aside = np.maximum(.15 * up, 1).astype(int)
    fall = (top[np.clip(q - aside, 0, W - 1)] + top[np.clip(q + aside, 0, W - 1)]) / 2 - top[q]
    spire = fall > .25 * up
    # and a bank among the darkest things in the whole picture is one of firs and junipers, broad young ones too: leaves this near would show some light
    black = np.zeros(len(x), bool)
    if image is not None:
        grey = cv2.resize(image if image.ndim == 2 else image.mean(-1).astype(np.uint8), (W, H), interpolation=cv2.INTER_AREA)
        below = land & (np.arange(H)[:, None] > top)
        tone = np.array([np.median(grey[:, a:b][m]) if (m := below[:, a:b]).sum() > 50 else 255 for a, b in ((k * W // 40, (k + 1) * W // 40) for k in range(40))])
        black = tone[part] < np.percentile(grey, 12)
    needled = np.zeros(len(leafy), bool)
    if trees.shape[1] > 11 and (held := world.data.get("library")):
        from . import needles
        dark = needles.of(held)
        needled = (leafy[:, 11] >= 0) & dark[np.clip(leafy[:, 11], 0, len(held) - 1).astype(int)]
    out = []
    for m, of_, wide in ((tree & spire, leafy[needled], .17), (tree & ~spire & black, leafy[needled], .3), (tree & ~spire & ~black, leafy[~needled], .36), (brush & black, leafy[needled], .5), (brush & ~black, leafy[~needled], .6)):
        if not m.any():
            continue
        of_ = of_ if len(of_) >= 10 else leafy
        at = np.column_stack([x, z])[m]
        n = cKDTree(of_[:, [0, 2]]).query(at, min(30, len(of_)))[1]
        new = of_[n[np.arange(len(at)), rng.integers(0, n.shape[1], len(at))]].copy()
        new[:, 0], new[:, 1], new[:, 2] = x[m], y[m], z[m]
        new[:, 3] = tall[m] if wide < .45 else np.minimum(tall[m], rng.uniform(.8, 2.8, len(at)))
        new[:, 4] = new[:, 3] * wide * rng.uniform(.8, 1.25, len(at))
        out.append(new)
    return np.concatenate(out) if out else none


def thicket(u: dict, world, trees: np.ndarray, held: list, most: int = 14000) -> np.ndarray:
    """What makes a young wood ragged: most of its trees are two or three stems of unequal height that share a foot, and brush hides where they
    root. `trees` as tall as they were then, nearest first for what is given back."""
    from . import needles
    c, rng = u["camera"], np.random.default_rng(37)
    if trees.shape[1] < 12 or not len(held) or not len(trees):
        return trees[:0]
    away = np.hypot(trees[:, 0] - c.x, trees[:, 2] - c.z)
    leafy = (trees[:, 11] >= 0) & ~needles.of(held)[np.clip(trees[:, 11], 0, len(held) - 1).astype(int)]
    on = np.flatnonzero(leafy & (trees[:, 3] > 3) & (trees[:, 3] < 12) & (away > 60) & (away < 1000))
    on = on[np.argsort(away[on])][:most // 2]
    if len(on) < 30:
        return trees[:0]
    out = []
    for share, tall, wide in ((.75, (.5, .88), (.8, 1.15)), (.8, (.16, .3), (1.6, 2.6))):
        of = on[rng.random(len(on)) < share]
        new, n = trees[of].copy(), len(of)
        turn, off = rng.random(n) * 2 * np.pi, trees[of, 4] * rng.uniform(.45, 1.1, n)
        new[:, 0] += np.cos(turn) * off
        new[:, 2] += np.sin(turn) * off
        new[:, 1] = np.asarray(world.height(new[:, 0], new[:, 2], "ground"))
        k = rng.uniform(*tall, n)
        new[:, 3] *= k
        new[:, 4] *= k * rng.uniform(*wide, n)
        new[:, 6:9] *= rng.uniform(.85, 1.15, (n, 1))
        out.append(new)
    new = np.concatenate(out)
    return new[~in_water(world, new[:, 0], new[:, 2])]


def in_the_way(u: dict, world, reach: float = 90.0) -> np.ndarray | None:
    """How much too high the ground of the near ring is, cell by cell, seeing what the photo saw over it; None where it is not.

    A survey rounds a brink off, and what is made of it since can be metres out: enough to bury a photographer who stood on the
    edge. Every line of sight clears the ground it passes over. Each is believed for only half its length, the depth network being
    no better than that, which on ground that lies right leaves it alone."""
    c, g, free = u["camera"], world.grids[0], u["free"]
    from .solve import spacing
    apart = spacing(world, c.x, c.z) or 0
    if u["near"] is None or apart < 3 or measured(world, c.x, c.z):  # what a laser measured close by is so, whatever a picture suggests
        return None
    h, w = free.shape
    r, q = (a.ravel() for a in np.mgrid[2:h:4, 2:w:4])
    d = c.rays(np.column_stack([q + 0.5, r + 0.5]))
    long = np.minimum(0.5 / np.maximum(free[r, q], 1e-4) / (d @ -c.rotation()[:, 2]), reach)
    least = np.full((g.n, g.n), np.inf, np.float32)
    t = 0.4
    while t < reach:
        on = long > t
        P = c.position + d[on] * t
        i, j = np.floor((P[:, 2] - g.cz + g.half) / g.cell).astype(int), np.floor((P[:, 0] - g.cx + g.half) / g.cell).astype(int)
        ok = (i >= 0) & (j >= 0) & (i < g.n) & (j < g.n)
        np.minimum.at(least, (i[ok], j[ok]), P[ok, 1].astype(np.float32))
        t += max(0.35, t * 0.02)
    ground = world.ground[0]
    x, z = g.centres()
    under = np.hypot(x - c.x, z - c.z) < 1.2  # and there are feet under the eye
    least = np.where(under, np.minimum(least, c.y - 1.2), least)
    least = np.minimum(least, -cv2.dilate(-np.where(np.isfinite(least), least, 1e6).astype(np.float32), np.ones((3, 3), np.uint8)))
    low = np.clip(ground - (least - 0.25), 0, 0.8 * apart)  # no further than such a survey can be out
    if (low > 0.4).sum() * g.cell**2 < 3:
        return None
    return np.maximum(low, cv2.GaussianBlur(low, (0, 0), 1.2 / g.cell)).astype(np.float32)


def bare(u: dict, world, reach: float = 40.0) -> np.ndarray:
    """The cells of the near ring where the photo sees over the ground at knee height, so that no bush can stand there."""
    c, g = u["camera"], world.grids[0]
    out = np.zeros((g.n, g.n), bool)
    x = (np.arange(g.n) + 0.5) * g.cell - g.half + g.cx
    z = (np.arange(g.n) + 0.5) * g.cell - g.half + g.cz
    X, Z = np.meshgrid(x, z)
    away = np.hypot(X - c.x, Z - c.z)
    r, q = np.nonzero(away < reach)
    P = np.column_stack([X[r, q], np.asarray(world.height(X[r, q], Z[r, q])) + 0.6, Z[r, q]])
    out[r, q] = seen_through(u, P, 1.25)[1]
    return out | (away < 3.0)


def bushes(u: dict, world, reach: float = 32.0, image: np.ndarray | None = None) -> np.ndarray:
    """What the photo shows standing on open ground, knee-high to head-high: x, z, height, breadth and `lush` of each, for the world to grow a bush of its
    own there. By its outline alone: where the ground lies is measured, and how far up from there the photo shows leaves before it shows what is
    behind them. (How far off a mass of twigs is, a network says badly.)"""
    q, c, cell = u["near"], u["camera"], .5
    none = np.zeros((0, 5), np.float32)
    if q is None or u.get("leafy") is None:
        return none
    on = (q > 0) & (u["leafy"] > .5)  # (at the foot of a gate it is cut out as one with the gate: what is broad and has leaves is a bush there too)
    if u.get("land") is not None:  # (and what is as far off as the bare ground is that ground: a meadow seen low is leaves all the way up too)
        on &= (np.abs(q - u["land"]) > .07 * u["land"]) | u["flat"]
    h, w = q.shape
    # (only a broad mass: a stalk or a post has an outline too)
    broad = max(3, round(.02 * w)) | 1
    on &= cv2.dilate(cv2.morphologyEx(on.astype(np.uint8), cv2.MORPH_OPEN, np.ones((broad, broad), np.uint8)), np.ones((broad, broad), np.uint8)) > 0
    n = int(2 * reach / cell)
    X, Z = np.meshgrid(c.x - reach + (np.arange(n) + .5) * cell, c.z - reach + (np.arange(n) + .5) * cell)
    away = np.hypot(X - c.x, Z - c.z)
    i, j = np.nonzero((away < reach) & (away > 2.5))
    x, z = X[i, j], Z[i, j]
    # each roots in the highest firm ground within a step: over the sheer of a bank hangs what stands on its lip
    e, y, X0, Z0 = .3, np.full(len(x), -1e9), x.copy(), z.copy()
    G = lambda a, b: np.asarray(world.height(x + a, z + b, "ground"))
    for a, b in ((0, 0), *((m * i, m * j) for m in (.35, .7) for i, j in ((1, 0), (-1, 0), (0, 1), (0, -1)))):  # (the nearest that will do)
        v = G(a, b)
        firm = (np.hypot(G(a + e, b) - G(a - e, b), G(a, b + e) - G(a, b - e)) / (2 * e) < (.9 if a or b else .7)) & (v > y + .15)
        y, X0, Z0 = np.where(firm, v, y), np.where(firm, x + a, X0), np.where(firm, z + b, Z0)
    # (where a bank has slumped it is all steep: they hold on there as well as they can)
    own, held = G(0, 0), np.hypot(G(e, 0) - G(-e, 0), G(0, e) - G(0, -e)) / (2 * e) < 2
    y = np.where((y < -1e8) & held, own, y)
    firm = y > -1e8
    # (nor does one count whose foot lies out of sight behind the lip itself: what shows there stands on the lip)
    off = np.hypot(X0 - c.x, Z0 - c.z)
    over = np.max([(np.asarray(world.height(c.x + (X0 - c.x) * t, c.z + (Z0 - c.z) * t, "ground")) - c.y) / (off * t) for t in np.arange(.3, .96, .05)], 0)
    firm &= over * off - (y - c.y) < .35
    i, j, x, z, y, X0, Z0 = (v[firm] for v in (i, j, x, z, y, X0, Z0))
    if not len(x):
        return none
    tall, go = np.zeros(len(x), np.float32), np.ones(len(x), bool)
    for up in np.arange(.1, 2.6, .1):
        px, d = c.project(np.column_stack([x, y + up, z]))
        inside = (d > .3) & (px[:, 0] >= 0) & (px[:, 0] < w) & (px[:, 1] >= 0) & (px[:, 1] < h)
        a = np.clip(px, 0, (w - 1, h - 1)).astype(int)
        go &= inside & on[a[:, 1], a[:, 0]]
        tall = np.where(go, up, tall)
    # and the photo has leaves about its middle where it will really stand: close by, a step aside is half the frame
    side = np.column_stack([-(Z0 - c.z), X0 - c.x]) / np.maximum(np.hypot(X0 - c.x, Z0 - c.z), .1)[:, None]
    for way in (-.3, 0, .3):
        px, d = c.project(np.column_stack([X0 + side[:, 0] * way * tall, y + .55 * tall, Z0 + side[:, 1] * way * tall]))
        inside = (d > .3) & (px[:, 0] >= 0) & (px[:, 0] < w) & (px[:, 1] >= 0) & (px[:, 1] < h)
        a = np.clip(px, 0, (w - 1, h - 1)).astype(int)
        tall = np.where(inside & ~on[a[:, 1], a[:, 0]], 0, tall)
    H = np.zeros((n, n), np.float32)
    H[i, j] = np.where(tall < 2.45, np.minimum(tall, 1.35 * np.random.default_rng(7).uniform(.7, 1, len(tall))), 0)  # further up it is a tree, or something in front
    # Close by, the ground behind a bush is all but as high in the frame as its twigs, and half a metre of lip more or less in the survey hides
    # it altogether: wherever leaves show there by however little, one stands that is worth the name.
    low = (H > .05) & (H < LEAST) & (away < 14)
    H[low] = LEAST * (.8 + .2 * H[low] / LEAST)
    at = np.zeros((n, n), int)
    at[i, j] = np.arange(len(x))
    out = []
    while len(out) < 400:
        i, j = np.unravel_index(H.argmax(), H.shape)
        if (v := float(H[i, j])) < .3:
            break
        wide = float(np.clip(1.15 * v, .5, 1.6))
        k = at[i, j]
        aside, broad = _room(c, on, np.array([X0[k], y[k] + .5 * v, Z0[k]]), side[k], wide) if away[i, j] < 14 else (0.0, wide)
        out.append((X0[k] + side[k, 0] * aside, Z0[k] + side[k, 1] * aside, max(v, LEAST) if away[i, j] < 14 else v, broad))
        H[np.hypot(X - X[i, j], Z - Z[i, j]) < wide * .7] = 0
    out = np.array(out, np.float32).reshape(-1, 4)
    return np.column_stack([out, _lush(out, c, world, image)]).astype(np.float32)


def _room(c: Camera, on: np.ndarray, at: np.ndarray, side: np.ndarray, wide: float) -> tuple[float, float]:
    """How far to `side` a bush `wide` metres broad must stand, and how broad it can be, so that it covers only what is leaves in the photo."""
    h, w = on.shape
    t = np.arange(0, wide / 2 + .05, .05)
    ends = []
    for way in (-1, 1):
        px, d = c.project(np.column_stack([at[0] + side[0] * way * t, np.full(len(t), at[1]), at[2] + side[1] * way * t]))
        inside = (d > .3) & (px[:, 0] >= 0) & (px[:, 0] < w) & (px[:, 1] >= 0) & (px[:, 1] < h)
        a = np.clip(px, 0, (w - 1, h - 1)).astype(int)
        bare = inside & ~on[a[:, 1], a[:, 0]]  # (nobody knows what is beside the frame)
        ends.append(float(t[bare.argmax()]) if bare.any() else wide / 2)
    return (ends[1] - ends[0]) / 2, max(sum(ends), .4)


def reeds(u: dict, world, image: np.ndarray | None, reach: float = 26.0) -> np.ndarray:
    """Where the photo shows a bed of reeds at the edge of still water: x, z, height of each stand. On open ground what stands before the lens is a bush, and
    before a lake in Bavaria there had been golden bushes where the photo has a belt of rushes: stalks beside stalks, of straw and olive."""
    from .water import _spread
    none = np.zeros((0, 3), np.float32)
    wet, level, g, c = (world.data.get("water_wet") or [None])[0], (world.data.get("water_level") or [None])[0], world.grids[0], u["camera"]
    if image is None or image.ndim < 3 or u.get("leafy") is None or wet is None or not wet.any() or not g.contains(c.x, c.z, reach + 10):
        return none
    r0, c0 = (int(round(float(v))) for v in g.rc(c.x, c.z))
    k = int((reach + 10) / g.cell)
    box = np.s_[r0 - k:r0 + k + 1, c0 - k:c0 + k + 1]
    if not wet[box].any() or (world.data.get("water_sea") or [np.zeros_like(wet)])[0][box].any():
        return none
    stands = _spread(level[box], wet[box])
    off = ndimage.distance_transform_edt(~wet[box]) * g.cell - ndimage.distance_transform_edt(wet[box]) * g.cell  # below nought: out in the water
    rng = np.random.default_rng(11)
    n = int(2 * reach / .45)
    X, Z = (v + rng.uniform(-.2, .2, v.shape) for v in np.meshgrid(c.x - reach + (np.arange(n) + .5) * .45, c.z - reach + (np.arange(n) + .5) * .45))
    away = np.hypot(X - c.x, Z - c.z)
    x, z = (v[(away < reach) & (away > 1.2)] for v in (X, Z))
    i, j = (np.clip(np.round(v).astype(int) - o, 0, 2 * k) for v, o in zip(g.rc(x, z), (r0 - k, c0 - k)))
    foot, top = np.asarray(world.height(x, z, "ground")), stands[i, j]
    ok = (off[i, j] < 7) & (off[i, j] > -7) & (foot < top + 1.1) & (foot > top - 1.2)
    x, z, foot, y = x[ok], z[ok], foot[ok], np.maximum(foot, top)[ok]
    if not len(x):
        return none
    h, w = u["leafy"].shape
    c = c.scaled(w)
    on, seen, go, tall = u["leafy"] > .5, np.zeros(len(x), bool), np.ones(len(x), bool), np.zeros(len(x))
    for up in np.arange(.1, 2.6, .1):  # (a foot below the lower edge of the frame is behind the stalks one does see)
        px, d = c.project(np.column_stack([x, y + up, z]))
        inside = (d > .3) & (px[:, 0] >= 0) & (px[:, 0] < w) & (px[:, 1] >= 0) & (px[:, 1] < h)
        a = np.clip(px, 0, (w - 1, h - 1)).astype(int)
        go &= ~inside & ~seen | inside & on[a[:, 1], a[:, 0]]
        seen |= inside
        tall = np.where(go & inside, up, tall)
    ok = (tall > .5) & (tall < 2.45)
    if ok.sum() < 25:
        return none
    x, z, y, tall, deep = (v[ok] for v in (x, z, y, tall, y - foot))
    # stalks: what changes from left to right far more than up and down, in straw and olive
    px, d = c.project(np.column_stack([x, y + .8 * tall, z]))
    H, W = image.shape[:2]
    a = np.clip(px * (W / w), 0, (W - 1, H - 1)).astype(int)
    lin = cv2.blur((image.astype(np.float32) / 255) ** 2.2, (5, 5))
    grey = np.log(cv2.GaussianBlur(image.astype(np.float32).mean(2), (0, 0), max(W / 2000, .6)) + 8)
    wide = max(5, round(W / 60)) | 1
    across, along = (cv2.blur(np.asarray(v) ** 2, (wide, wide)) for v in (np.gradient(grey, axis=1), np.gradient(grey, axis=0)))
    stalks = across[a[:, 1], a[:, 0]] / np.maximum(along[a[:, 1], a[:, 0]], 1e-6)
    red, green, blue = lin[a[:, 1], a[:, 0]].T
    good = (stalks > 1.5) & (red / np.maximum(green, 1e-4) > .7) & (blue < .75 * green)
    # a bed, and not one tuft: most of what stands about each is the same
    pal = np.array([good[np.hypot(x - p, z - q) < 1.6].mean() for p, q in zip(x, z)])
    x, z, tall, deep = (v[pal > .5] for v in (x, z, tall, deep))
    if len(x) < 25:
        return none
    return np.column_stack([x, z, tall * rng.uniform(.85, 1.05, len(x)) + deep]).astype(np.float32)  # (they root in its bed)


def _lush(at: np.ndarray, c: Camera, world, image: np.ndarray | None) -> np.ndarray:
    """How green each of these bushes (x, z, height, breadth) is beside the rest of them, as a logarithm: a rose among sagebrush is by a third."""
    if image is None or image.ndim < 3 or not len(at):
        return np.zeros(len(at))
    lin = cv2.blur((image.astype(np.float32) / 255) ** 2.2, (3, 3)) + 1e-3
    H, W = lin.shape[:2]
    c = c.scaled(W)
    y = np.ravel(world.height(at[:, 0], at[:, 1], "ground"))
    px, d = c.project(np.column_stack([at[:, 0], y + .6 * at[:, 2], at[:, 1]]))
    out = np.full(len(at), np.nan)
    for i, ((a, b), h, w) in enumerate(zip(px, c.f * at[:, 2] / np.maximum(d, .3) * .3, c.f * at[:, 3] / np.maximum(d, .3) * .3)):
        some = lin[max(0, int(b - h)):max(0, int(b + h) + 1), max(0, int(a - w)):max(0, int(a + w) + 1)] if d[i] > .3 else lin[:0]
        if some.size > 60:
            r, g, b = np.median(some, (0, 1))
            out[i] = np.log(g / np.sqrt(r * b))
    return np.nan_to_num(np.clip(out - np.nanmedian(out), -.6, .6)) if np.isfinite(out).any() else np.zeros(len(at))


KNEE, LEAST = .42, .5  # metres


def ceiling(u: dict, world, reach: float = 40.0, cell: float = .5) -> dict | None:
    """How tall a bush may be where the photo looks: whatever the world would grow there on its own must not hide what the photo has behind it.
    A square of `n` cells whose corner is (`x`, `z`), row by row toward the south, a byte a cell: twentieths of a metre, or 255 where it does not say."""
    c, n = u["camera"], round(2 * reach / cell)
    x0, z0 = round(float(c.x) - reach, 2), round(float(c.z) - reach, 2)
    X, Z = np.meshgrid(x0 + (np.arange(n) + .5) * cell, z0 + (np.arange(n) + .5) * cell)
    away = np.hypot(X - c.x, Z - c.z)
    r, q = np.nonzero((away < reach) & (away > 1))
    y = np.asarray(world.height(X[r, q], Z[r, q], "ground"))
    H = np.arange(.15, 1.96, .15)
    u = dict(u, free=np.where(u["near"] > 0, u["near"], u["free"]))  # (over open ground `free` only says that nothing stands there)
    seen, past = (np.stack(v) for v in zip(*(seen_through(u, np.column_stack([X[r, q], y + h, Z[r, q]]), 1.3) for h in H)))
    # from the lowest height from which the photo sees past the place all the way up; a twig or a post somewhere before it is no bush there
    clear = np.cumsum((seen & ~past)[::-1], 0)[::-1] <= .15 * len(H)
    clear &= seen
    top = np.where(clear.any(0), H[np.argmax(clear, 0)] - .1, np.inf)
    if u.get("leafy") is not None and u.get("flat") is not None:  # knee-high brush is lost among grass: where leaves grow it may stand
        h, w = u["leafy"].shape
        px, d = c.project(np.column_stack([X[r, q], y + .1, Z[r, q]]))
        a = np.clip(px, 0, (w - 1, h - 1)).astype(int)
        top = np.where((d > .3) & (u["leafy"] > .5)[a[:, 1], a[:, 0]] & ~u["flat"][a[:, 1], a[:, 0]], np.maximum(top, KNEE), top)
    out = np.full((n, n), 255, np.uint8)
    out[r, q] = np.where(np.isfinite(top), np.round(np.minimum(top, 9) * 20), 255)
    return dict(x=x0, z=z0, cell=cell, n=n, tops=base64.b64encode(out.tobytes()).decode()) if (out < 255).any() else None


def overlooked(u: dict, world, reach: float = 160.0, cell: float = 2.5) -> dict | None:
    """Where the photo looks out over whatever would stand seven metres tall: no lamp and no pole is made up there. A square of `n` cells
    whose corner is (`x`, `z`), a bit a cell, row by row toward the south."""
    c, n = u["camera"], round(2 * reach / cell)
    x0, z0 = round(float(c.x) - reach, 2), round(float(c.z) - reach, 2)
    X, Z = np.meshgrid(x0 + (np.arange(n) + .5) * cell, z0 + (np.arange(n) + .5) * cell)
    away = np.hypot(X - c.x, Z - c.z)
    r, q = np.nonzero((away < reach) & (away > 2))
    y = np.asarray(world.height(X[r, q], Z[r, q], "ground"))
    seen, past = (np.stack(v) for v in zip(*(seen_through(u, np.column_stack([X[r, q], y + h, Z[r, q]])) for h in (3., 4., 5., 6., 7.))))
    out = np.zeros((n, n), bool)
    out[r, q] = (seen.sum(0) >= 2) & (past | ~seen).all(0)
    return dict(x=x0, z=z0, cell=cell, n=n, bits=base64.b64encode(np.packbits(out).tobytes()).decode()) if out.any() else None


def mapped(u: dict, world) -> np.ndarray:
    """Which pixels belong to a building the map has, or lie within a cornice's reach of one: the world raises its own there."""
    q, c = u["near"], u["camera"]
    out = np.zeros(q.shape, bool)
    feet = [f[0] for f in world.data.get("footprints") or []]
    if not feet:
        return out
    from . import surface
    g = world.grids[0]
    near = surface.rasterize([(f.buffer(1.6), 1) for f in feet if f.distance(_POINT(c.x, c.z)) < 300], g) > 0
    r, k = np.nonzero(q > 1 / 300)
    d = c.rays(np.column_stack([k + 0.5, r + 0.5]))
    P = c.position + d / (q[r, k] * (d @ -c.rotation()[:, 2]))[:, None]
    on = g.contains(P[:, 0], P[:, 2], g.cell)
    r, k, P = r[on], k[on], P[on]
    out[r, k] = (g.sample(near.astype(np.float32), P[:, 0], P[:, 2]) > 0.5) & (P[:, 1] > np.asarray(world.height(P[:, 0], P[:, 2])) + 2.2)
    return out


def cut_out(image: np.ndarray, stands: np.ndarray, reach: float = 3.0) -> np.ndarray:
    """How much of each of the photo's own pixels belongs to what stands up, 0 to 255. The network's reading is twice as coarse as the
    photo and knows only yes and no, which leaves a post with steps for edges. So along every edge the photo decides: what looks like
    the thing on one side of it is the thing, and what looks like the sky or the field on the other is not."""
    H, W = image.shape[:2]
    k = W / stands.shape[1]
    soft = cv2.resize(stands.astype(np.float32), (W, H), interpolation=cv2.INTER_LINEAR)
    inner = cv2.distanceTransform((soft > 0.5).astype(np.uint8), cv2.DIST_L2, 3) / k
    outer = cv2.distanceTransform((soft <= 0.5).astype(np.uint8), cv2.DIST_L2, 3) / k
    I = image.astype(np.float32)
    size = (0, 0), 3.0 * k

    def usual(w):
        much = cv2.GaussianBlur(w, *size)
        return cv2.GaussianBlur(I * w[..., None], *size) / np.maximum(much, 1e-4)[..., None], much
    # (the rim itself is of both: its colour counts for little, but all there is of a twig is rim)
    F, f = usual(np.where(inner > 0, 0.02 + np.clip(inner - 0.7, 0, 1.5), 0).astype(np.float32))
    B, b = usual(np.where(outer > 0, 0.02 + np.clip(outer - 1.2, 0, 1.5), 0).astype(np.float32))
    d = F - B
    apart = (d * d).sum(-1)
    a = ((I - B) * d).sum(-1) / np.maximum(apart, 1)
    a = np.clip((a - 0.25) / 0.5, 0, 1)
    sure = apart / (apart + 28.0**2) * (np.minimum(f, b) > 1e-3)  # brown on brown says nothing, and there the network's edge stands, smoothed, with no small holes in it
    whole = cv2.morphologyEx(np.pad(stands.astype(np.uint8), 4), cv2.MORPH_CLOSE, cv2.getStructuringElement(cv2.MORPH_ELLIPSE, (7, 7)))[4:-4, 4:-4]
    plain = np.clip((cv2.GaussianBlur(cv2.resize(whole.astype(np.float32), (W, H), interpolation=cv2.INTER_LINEAR), (0, 0), 0.8 * k) - 0.3) / 0.4, 0, 1)
    a = sure * a + (1 - sure) * plain
    a = np.where(inner > reach, 1, np.where(outer > reach, 0, a))
    # a speck by itself, a stain on the lens or the end of a cloud, is no part of anything
    n, lab, stat, _ = cv2.connectedComponentsWithStats((a > 0.5).astype(np.uint8), connectivity=8)
    held = np.bincount(lab.ravel(), (inner > 0).ravel(), n) > 0.25 * stat[:, 4]
    held[0] = True
    return (np.where(held[lab], a, 0) * 255).astype(np.uint8)


def by_the_frame(q: np.ndarray, stands: np.ndarray, far: float = 45.0) -> np.ndarray:
    """What stands close by and is cut off by the edge of the photo: half a bush at the left or right (2), a thistle without its foot below (1).
    On the photo's own spot nobody can tell; from a few steps aside it hangs in the air, sawn through."""
    near = stands & (q > 1 / far)
    # (one thing ends where the distance leaps)
    leap = np.abs(np.diff(np.log(np.maximum(q, 1e-4)), axis=1, prepend=0)) > 0.25
    leap[:, 0] = False
    lab, n = ndimage.label(ndimage.binary_dilation(near & ~leap, iterations=9) & (near | ~stands))  # a thistle's heads belong to it, however thin the stalk
    lab[~near] = 0
    h, (H, W) = 3, q.shape
    count = lambda part: np.bincount(part.ravel(), minlength=n + 1)
    foot = count(lab[-h:]) > 6  # without its foot it hangs, however little is missing
    foot[0] = False
    out = foot[lab].astype(np.uint8)
    # A bush cut down its middle is spoiled. A gate with a rail, or the brush beside it, running out of the picture is still a gate: it loses
    # as much at that end as the frame has cut there, and ends as raggedly as a bush does
    rag = 1 + 0.35 * sum(ndimage.gaussian_filter1d(np.random.default_rng(k).standard_normal(H), k) * k ** 0.5 for k in (4, 14))
    x = np.arange(W)
    for way, side in ((x, lab[:, :h]), (W - 1 - x, lab[:, -h:])):
        met = np.zeros(n + 1)  # the longest stretch of the edge that it covers
        runs, m = ndimage.label(side.min(1))
        for r in range(1, m + 1):
            on = runs == r
            k = np.bincount(side[on].ravel()).argmax()
            met[k] = max(met[k], on.sum())
        wide = np.zeros(n + 1)
        np.maximum.at(wide, lab.ravel(), np.broadcast_to(way, q.shape).ravel())
        met[0] = 0
        whole = wide < 2.5 * met  # (nothing much of it left)
        out[(met > 2)[lab] & (whole[lab] | (way[None] < met[lab] * np.clip(rag, 0.4, 1.8)[:, None]))] = 2
    more = ndimage.grey_dilation(out, footprint=ndimage.generate_binary_structure(2, 1))
    return np.where(near, ndimage.grey_dilation(more, footprint=ndimage.generate_binary_structure(2, 1)), 0).astype(np.uint8)


def level(u: dict, image: np.ndarray, size: tuple[int, int]) -> np.ndarray:
    """Which of the photo's ground is as good as flat, 0 to 255, for a picture of `size` (height, width): a road, sand, a mown lawn. Sagebrush and
    tussocks, all leaf and shadow from hand to hand, are not: laid on the ground they are streaks to anybody who has moved a step."""
    q, (h, w) = u["survey"], size
    v = cv2.resize(image, (w, h), interpolation=cv2.INTER_AREA).astype(np.float32).mean(-1)
    v = np.log(v + 6)
    q = cv2.resize(q.astype(np.float32), (w, h), interpolation=cv2.INTER_LINEAR)
    wide = u["camera"].f * w / u["camera"].width * q  # pixels to a metre
    out, at = np.zeros((h, w), np.float32), np.array([6, 12, 24, 48, 96, 192, 384], float)
    near = np.abs(np.log(np.maximum(wide, 1e-3))[..., None] - np.log(at)).argmin(-1)
    for i, k in enumerate(at):
        if not (m := near == i).any():
            continue
        band = cv2.GaussianBlur(v, (0, 0), max(.045 * k, .6)) - cv2.GaussianBlur(v, (0, 0), max(.3 * k, 1.2))
        rough = np.sqrt(cv2.GaussianBlur(band * band, (0, 0), max(.35 * k, 2)))
        out[m] = np.clip((.15 - rough[m]) / .06, 0, 1)
    return (cv2.GaussianBlur(out, (0, 0), 2) * 255).astype(np.uint8)


def sprawl(q: np.ndarray, c: Camera, stands: np.ndarray) -> np.ndarray:
    """Where what is said to stand leans back so far that it all but lies, 0 to 1: a bank of bushes read as one slope. Seen from beside the
    camera it is a mat of streaks."""
    h, w = q.shape
    k = 4
    on = (stands & (q > 0)).astype(np.float32)
    # (each thing by itself: what is behind it has no say)
    v = cv2.GaussianBlur(np.log(np.maximum(q, 1e-5)) * on, (0, 0), 2) / np.maximum(cv2.GaussianBlur(on, (0, 0), 2), 1e-3)
    Y, X = np.mgrid[0:h, 0:w]
    R = c.rays(np.column_stack([X.ravel() + .5, Y.ravel() + .5]))
    P = (R / (R @ -c.rotation()[:, 2])[:, None]).reshape(h, w, 3) * np.exp(-v)[..., None]
    rise = np.zeros((h, w, 3), np.float32)
    rise[k:-k] = P[:-2 * k] - P[2 * k:]
    whole = np.zeros((h, w), bool)
    whole[k:-k] = (on[:-2 * k] * on[2 * k:] * on[k:-k] > 0) & (np.abs(v[:-2 * k] - v[2 * k:]) < .35)
    lying = whole & (rise[..., 1] < .5 * np.hypot(rise[..., 0], rise[..., 2]))
    # a rail is no slope, whatever its few rows seem to say
    broad = cv2.dilate(cv2.morphologyEx(on.astype(np.uint8), cv2.MORPH_OPEN, np.ones((13, 13), np.uint8)), np.ones((5, 5), np.uint8))
    lying &= broad > 0
    some = cv2.GaussianBlur(whole.astype(np.float32), (0, 0), 5)
    return np.where(some > .05, np.clip((cv2.GaussianBlur(lying.astype(np.float32), (0, 0), 5) / np.maximum(some, 1e-3) - .45) / .25, 0, 1), 0).astype(np.float32)


def _swept(alpha: np.ndarray, hand: np.ndarray, q: np.ndarray, f: float) -> np.ndarray:
    """Without the scraps along a bonnet or a dashboard (a glint, a wiper's tip), and without what is far off, long and not knee-high: a patch
    of road. `hand`: what is as near as the lens; `f`: in pixels of `q`."""
    h, w = alpha.shape
    at = cv2.dilate(cv2.resize(hand.astype(np.uint8), (w, h), interpolation=cv2.INTER_NEAREST), np.ones((2 * (w // 45) + 1,) * 2, np.uint8)) > 0
    lab, n = ndimage.label(alpha > 60)
    size, near = np.bincount(lab.ravel(), minlength=n + 1), np.bincount(lab.ravel(), at.ravel(), minlength=n + 1)
    drop = (size < (.035 * w) ** 2) & (near > .5 * size)
    far = np.bincount(lab.ravel(), cv2.resize(q.astype(np.float32), (w, h), interpolation=cv2.INTER_NEAREST).ravel(), minlength=n + 1) / np.maximum(size, 1)
    for i, box in enumerate(ndimage.find_objects(lab), 1):
        tall, wide = (v.stop - v.start for v in box)
        drop[i] |= 0 < far[i] < 1 / 40 and tall < f * w / q.shape[1] * far[i] and wide > 2.5 * tall
    drop[0] = False
    return np.where(cv2.dilate(drop[lab].astype(np.uint8), np.ones((5, 5), np.uint8)) > 0, 0, alpha).astype(np.uint8)


def _browsed(alpha: np.ndarray, u: dict, q: np.ndarray, world, image: np.ndarray, low: float = 2.0, by: np.ndarray | None = None) -> np.ndarray:
    """Without the grass and the low brush that was cut out with a fence or a gate: plants grow there in the world (`bushes`), and a sheet of
    them, seen from beside the camera, is a green rag on the ground. What is taller, or is no plant, stays; but where logs stand for
    themselves (`by`), low scraps that touch them are what grew at their feet, whatever glass and haze have made of its green."""
    if u.get("leafy") is None or u.get("flat") is None:
        return alpha
    (h, w), c = q.shape, u["camera"]
    on = (q > 0) & (cv2.resize(alpha, (w, h), interpolation=cv2.INTER_AREA) > 20)
    y, x = np.nonzero(on)
    if not len(y):
        return alpha
    R = c.rays(np.column_stack([x + .5, y + .5]))
    P = c.position + R * (1 / q[y, x] / (R @ -c.rotation()[:, 2]))[:, None]
    tall = np.zeros((h, w), bool)
    tall[y, x] = P[:, 1] - np.ravel(world.height(P[:, 0], P[:, 2], "ground")) > low
    one = np.ones((3, 3), np.uint8)
    whole = cv2.dilate(q, one) < 1.25 * cv2.erode(q, one)  # (what stands at one distance hangs together, not what is seen behind it)

    def drop(green: np.ndarray, sure: np.ndarray) -> np.ndarray:
        lab, n = ndimage.label(green)
        count = lambda v: np.bincount(lab.ravel(), v.ravel(), minlength=n + 1)
        size = np.maximum(count(np.ones(lab.shape)), 1)
        out = (count(sure) > 0) & (count(tall) < .35 * size)
        out[0] = False
        return cv2.dilate(out[lab].astype(np.uint8), np.ones((5, 5), np.uint8)) > 0

    # a rail among leaves is read as leaves: only what is broader goes, and then all of it
    k = 2 * max(2, round(.006 * w)) + 1
    green = (on & whole & (u["leafy"] > .5)).astype(np.uint8)
    gone = drop(cv2.morphologyEx(green, cv2.MORPH_CLOSE, one), cv2.morphologyEx(green, cv2.MORPH_OPEN, np.ones((k, k), np.uint8)))
    # grass seen through the bars of a gate is read as gate, but no wood is green (weathered, it is grey)
    r, g, b = np.moveaxis(cv2.GaussianBlur(cv2.resize(image, (w, h), interpolation=cv2.INTER_AREA), (0, 0), 3).astype(np.float32), -1, 0)
    grass = (on & whole & ~gone & (g > .97 * r) & (b < .8 * g)).astype(np.uint8)
    gone |= drop(grass, cv2.morphologyEx(grass, cv2.MORPH_OPEN, np.ones((k, k), np.uint8)))
    if by is not None:
        rest = (on & ~gone).astype(np.uint8)
        lab, n = ndimage.label(rest)
        few = np.bincount(lab.ravel(), minlength=n + 1) < (.1 * w) ** 2
        gone |= drop(rest, cv2.dilate(by.astype(np.uint8), np.ones((k, k), np.uint8)) > 0) & few[lab]
    big = lambda v: cv2.resize(v.astype(np.uint8), alpha.shape[::-1], interpolation=cv2.INTER_NEAREST) > 0
    left = np.where(big(gone), 0, alpha).astype(np.uint8)
    # what little is left where a green thing stood was its rim
    lab, n = ndimage.label(left > 40)
    small = np.bincount(lab.ravel(), minlength=n + 1) < (.02 * alpha.shape[1]) ** 2
    small &= np.bincount(lab.ravel(), big(cv2.dilate(gone.astype(np.uint8), one)).ravel(), minlength=n + 1) > 0
    small[0] = False
    return np.where(small[lab], 0, left).astype(np.uint8)


def lone(q: np.ndarray, alpha: np.ndarray, taken: np.ndarray | None = None) -> np.ndarray:
    """Every small thing that stands by itself, a sign on its hooks, a lamp, at one distance: read pixel by pixel, its edge trails off toward what is behind."""
    h, w = q.shape
    on = cv2.resize((alpha > 40).astype(np.uint8), (w, h), interpolation=cv2.INTER_AREA) > 0
    n, tag, stat, _ = cv2.connectedComponentsWithStats(on.astype(np.uint8), connectivity=8)
    q = q.copy()
    for i in range(1, n):
        x, y, wide, tall, size = stat[i]
        if max(wide, tall) > .06 * w or size < 6 or min(x, y) < 3 or x + wide > w - 3 or y + tall > h - 3:
            continue
        box = np.s_[y - 3:y + tall + 3, x - 3:x + wide + 3]
        own = tag[box] == i
        v = q[box][own]
        v = v[v > 0]
        if len(v) < 4:
            continue
        about = ndimage.binary_dilation(own, iterations=2) & (own | (tag[box] == 0))
        if taken is not None:
            about &= ~taken[box]
        q[box][about] = np.median(v)
    return q


def _adrift(q: np.ndarray, alpha: np.ndarray, survey: np.ndarray, taken: np.ndarray | None = None, share: float = .6) -> np.ndarray:
    """What was cut out, less every small thing with nothing under it: the head of a thistle whose stalk was too thin to see, over a river far behind.
    The ground at a thing's foot is as far off as the thing. What a log holds stays, a sign on its hooks, and so does what has the sky behind it."""
    h, w = q.shape
    on = cv2.resize((alpha > 40).astype(np.uint8), (w, h), interpolation=cv2.INTER_AREA) > 0
    n, tag, stat, _ = cv2.connectedComponentsWithStats(on.astype(np.uint8), connectivity=8)
    held = np.zeros_like(on) if taken is None else ndimage.binary_dilation(taken, iterations=5)
    for i in range(1, n):
        x, y, wide, tall, _ = stat[i]
        if max(wide, tall) > .06 * w or min(x, y) < 3 or x + wide > w - 3 or y + tall > h - 3:
            continue
        box = np.s_[y - 3:y + tall + 3, x - 3:x + wide + 3]
        own = tag[box] == i
        v, under = q[box][own], survey[y + tall:y + tall + 3, x:x + wide]
        if (v > 0).any() and not (held[box] & own).any() and (under > 0).all() and np.median(under) < share * np.median(v[v > 0]):
            where = np.zeros_like(on)
            where[box] = ndimage.binary_dilation(own) & ((tag[box] == 0) | own)
            alpha = np.where(cv2.resize(where.astype(np.uint8), alpha.shape[::-1], interpolation=cv2.INTER_NEAREST) > 0, 0, alpha).astype(np.uint8)
    return alpha


def _grown(q: np.ndarray, stands: np.ndarray, by: int = 3) -> tuple[np.ndarray, np.ndarray]:
    """What stands, carried on a little past its edge at the distance it has there, for the cut to fall in."""
    q, on = q.copy(), stands.copy()
    for _ in range(by):
        best = np.where(on, q, 0)
        best = cv2.dilate(best, np.ones((3, 3), np.uint8))
        more = ~on & (best > 0)
        q[more] = best[more]
        on = on | more
    return q, on


def _of_the_wood(q: np.ndarray, on: np.ndarray, reach: float = 90.0) -> np.ndarray:
    """A few leaves of a far wood that were read as much nearer than the rest of it lie as far off as the rest: the photo's own trees are shown
    only within `reach` metres, and a scrap of a crown would hang there by itself over the ones the world grows."""
    q, near = q.copy(), on & (q > 1 / reach)
    far = on & ~near
    lab, n = ndimage.label(near)
    size = np.bincount(lab.ravel(), minlength=n + 1)
    for i, box in enumerate(ndimage.find_objects(lab), 1):
        if size[i] > (.02 * q.shape[1]) ** 2:
            continue
        box = tuple(slice(max(v.start - 2, 0), v.stop + 2) for v in box)
        own = lab[box] == i
        rim = ndimage.binary_dilation(own, iterations=2) & ~own
        if (rim & far[box]).sum() > .25 * rim.sum() and (d := np.median(q[box][rim & far[box]])) < .67 * np.median(q[box][own]):
            q[box][own] = d
    return q


def write(path, u: dict, world, image: np.ndarray | None = None, shown: dict | None = None, sun: tuple[float, float] | None = None, logs: list[dict] | None = None) -> dict:
    """16-bit inverse depth in rows of differences; the lowest bit says that nothing is to stand up from the pixel: the world has it already, as ground or as a house, or it is the rim of something at the lens.
    After them a byte a pixel: 1 on the fronts that keep the photo when it is put away (fronts.whole_fronts), which lie flat on their walls, and
    2 where a post or a rail is that stands in the world as itself (sticks.py)."""
    kept, round_ = u.get("fronts"), None
    if kept is None:
        kept = np.zeros(u["near"].shape, bool)
    q = np.where(kept, u["built"], u["near"]) if kept.any() else u["near"]
    top = float(q.max())
    hand = ndimage.binary_opening(q > 1 / 2.7, np.ones((3, 3)))  # a dashboard, a rail, a strap: its blurred edge belongs to nothing farther off
    rim = ndimage.binary_dilation(hand, iterations=max(2, q.shape[1] // 90))
    known = u["lies"] | mapped(u, world) | rim | (False if u.get("walls") is None else u["walls"]) | kept
    more = {}
    if image is not None and (stands := (q > 0) & ~known).any():
        from PIL import Image
        name = path.stem + "-cut.webp"
        q, on = _grown(q, stands)
        known = known & ~(on & ~rim)
        a = cut_out(image, stands)
        broken = cv2.resize(cv2.dilate(by_the_frame(q, stands), np.ones((11, 11), np.uint8)) * 127, (a.shape[1], a.shape[0]), interpolation=cv2.INTER_NEAREST)
        if (logs or u.get("flat") is not None) and (got := sticks.stand(u, world, image, a, shown, sun, logs)):
            more["sticks"] = dict(file=path.stem + "-wood.webp", height=len(got[1]), each=got[0])
            sticks.save(path.with_name(more["sticks"]["file"]), got[1])
            round_ = got[2]
            known = known | round_
            a = sticks.without(a, round_)
        q = lone(q, a, round_)
        a = _adrift(q, a, u["survey"], round_)
        a = (a * (1 - cv2.resize(sprawl(q, u["camera"], stands & (cv2.resize(a, stands.shape[::-1], interpolation=cv2.INTER_AREA) > 60)), a.shape[::-1], interpolation=cv2.INTER_LINEAR))).astype(np.uint8)
        a = _swept(a, hand | ((q <= 0) & ~u["above"] & (u["survey"] > 1 / 12)), q, u["camera"].f)
        a = _browsed(a, u, q, world, image, by=round_)
        q = _of_the_wood(q, (q > 0) & ~known & (cv2.resize(a, (q.shape[1], q.shape[0]), interpolation=cv2.INTER_AREA) > 60))
        Image.fromarray(np.dstack([a, broken, level(u, image, a.shape)])).save(path.with_name(name), quality=88, method=5)
        more["cut"] = name
    v = (np.round(q / max(top, 1e-6) * 32767).astype(np.uint16) << 1) | known.astype(np.uint16)
    e = v.copy()
    e[:, 1:] = v[:, 1:] - v[:, :-1]
    path.write_bytes(gzip.compress(np.concatenate([(e >> 8).astype(np.uint8).ravel(), (e & 255).astype(np.uint8).ravel(), (kept.astype(np.uint8) if round_ is None else np.where(round_, 2, kept).astype(np.uint8)).ravel()]).tobytes(), 9))
    return dict(file=path.name, width=int(q.shape[1]), height=int(q.shape[0]), top=top, **more)
