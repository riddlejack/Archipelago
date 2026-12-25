"""Walls that were photographed, each in a picture of its own. The stone of a place (strata.py) is laid along every cliff it has; over that hang
these: a wall a photo shows, or many matched across photos, seen square on and cut where it bends, with every crack in its own place. What nobody
saw of it is filled with the stone of the place, and what was seen through haze borrows its grain."""

from __future__ import annotations

import math

import numpy as np
from . import nd as ndimage
from scipy.spatial import cKDTree

BEND = math.radians(36)  # a wall that turns by more than this from its middle goes on in the next picture
LEAST = 5.0  # metres along that are worth a picture
OVER = 4.0  # metres that a picture goes on past its end, where the next one takes over
NONE = 255  # no picture: the stone of the place
WIDEST = 8192  # pixels: what every graphics card takes
TALLEST = 4096
GUTTER = 8


def cut(sheets: list[dict], fair: list[np.ndarray], eye=(0.0, 0.0)) -> list[dict]:
    """The pictures it takes to show all these walls: where each runs, which way it looks, and how its line bends."""
    out: list[dict] = []
    for s, ok in sorted(zip(sheets, fair), key=lambda q: -q[1].sum()):
        if s.get("path") is None or s.get("face") is None:
            continue
        n = max(1, round(.5 / s["px"]))
        seen = ndimage.uniform_filter1d((ok.sum(0) * s["px"] > 2).astype(np.float32), 2 * n)[::n] > .4
        p, f = s["path"][::n], ndimage.gaussian_filter1d(s["face"][::n], 4, axis=0, mode="nearest")
        f = f / np.maximum(np.hypot(*f.T), 1e-6)[:, None]
        free = seen.copy()
        for q in out:
            free &= member(q, p[:, 0], p[:, 1], f[:, 0], f[:, 1]) < .5
        turn = np.unwrap(np.arctan2(f[:, 1], f[:, 0]))
        lab, k = ndimage.label(ndimage.binary_closing(free, iterations=4))
        for (b,) in ndimage.find_objects(lab):
            i = b.start
            while i < b.stop:
                j = i + 1
                while j < b.stop and np.ptp(turn[i:j + 1]) < 2 * BEND and turn[i:j + 1].size < 440:
                    j += 1
                if j < b.stop and (b.stop - j) < 12 and np.ptp(turn[i:b.stop]) < 2.6 * BEND:
                    j = b.stop
                if (j - i) * n * s["px"] >= LEAST:
                    a = np.mean([turn[i:j].min(), turn[i:j].max()])
                    look = np.array([math.cos(a), math.sin(a)])
                    run = np.array([look[1], -look[0]])  # so that it is read from left to right
                    lo, hi = max(i - 10, 0), min(j + 10, len(p))
                    s_, o_ = p[lo:hi] @ run, p[lo:hi] @ look
                    o = np.argsort(s_)
                    grid = np.arange(math.floor(s_.min()), math.ceil(s_.max()) + 1.0)
                    a0, a1 = (p[i:j] @ run).min() - OVER, (p[i:j] @ run).max() + OVER
                    far = float(np.hypot(*(p[i:j] - np.asarray(eye)).T).min())
                    out.append(dict(run=run, look=look, at=grid, off=np.interp(grid, s_[o], o_[o]), a0=float(a0), a1=float(a1), far=far))
                i = j
    out.sort(key=lambda q: q["far"])
    return out[:NONE - 1]


def member(q: dict, x, z, nx, nz) -> np.ndarray:
    """How much a wall at (x, z) that looks towards (nx, nz) is the one in this picture."""
    a, b = x * q["run"][0] + z * q["run"][1], x * q["look"][0] + z * q["look"][1]
    near = np.clip((13 - np.abs(b - np.interp(a, q["at"], q["off"]))) / 4, 0, 1)
    ends = np.clip(np.minimum(a - q["a0"], q["a1"] - a) / (.7 * OVER), 0, 1)
    look = np.clip((nx * q["look"][0] + nz * q["look"][1] - .4) / .3, 0, 1)
    return near * ends * look


def who(pictures: list[dict] | None, x, z, nx, nz) -> tuple[np.ndarray, np.ndarray, np.ndarray]:
    """For every point of a wall the two pictures that show it, the first of the lower number, and how much of the second."""
    A, B, t = np.full(len(x), NONE, np.uint8), np.full(len(x), NONE, np.uint8), np.zeros(len(x), np.float32)
    if not pictures:
        return A, B, t
    first, second = np.zeros(len(x)), np.zeros(len(x))
    for k, q in enumerate(pictures):
        m = np.asarray(member(q, x, z, nx, nz))
        top, mid = m > first, (m > second) & (m <= first)
        B = np.where(top, A, np.where(mid, k, B)).astype(np.uint8)
        second = np.where(top, first, np.where(mid, m, second))
        A, first = np.where(top, k, A).astype(np.uint8), np.where(top, m, first)
    rest = np.maximum(1 - first, 0)
    stone = rest > second  # the stone of the place has more to say than the second
    B, second = np.where(stone, NONE, B).astype(np.uint8), np.where(stone, rest, second)
    A, B = np.where(first > 0, A, NONE).astype(np.uint8), np.where(first > 0, B, NONE).astype(np.uint8)
    t = second / np.maximum(first + second, 1e-6)
    swap = B < A
    return np.where(swap, B, A), np.where(swap, A, B), np.where(swap, 1 - t, t).astype(np.float32)


def sheet_onto(q: dict, s: dict, src: np.ndarray, extra: list[np.ndarray], down: int, px: float):
    """One wall as it was flattened, drawn where picture `q` has it: `src` and every other array of the same shape; or None."""
    import cv2
    H, wide = len(src), round((q["a1"] - q["a0"]) / px)
    p, f = s["path"], s["face"]
    a, b = p @ q["run"], p @ q["look"]
    on = (f @ q["look"] > .3) & (np.abs(b - np.interp(a, q["at"], q["off"])) < 9) & (a > q["a0"] - 6) & (a < q["a1"] + 6)
    lab, n = ndimage.label(ndimage.binary_closing(on, iterations=20) if len(on) > 60 else on)
    best = None
    for (r,) in ndimage.find_objects(lab):
        if r.stop - r.start > 2.5 / px and (best is None or r.stop - r.start > best.stop - best.start):
            best = r
    if best is None:
        return None
    col = np.arange(best.start, best.stop)
    along = np.maximum.accumulate(a[col]) if a[col[-1]] > a[col[0]] else np.maximum.accumulate(a[col][::-1])[::-1]
    o = np.argsort(along, kind="stable")
    to = q["a0"] + (np.arange(wide) + .5) * px
    at = np.interp(to, along[o] + np.arange(len(o)) * 1e-7, col[o].astype(float), left=np.nan, right=np.nan)
    have = np.isfinite(at)
    if not have.any():
        return None
    at = np.where(have, at, 0)
    V, _ = np.mgrid[0:H, 0:wide].astype(np.float32)
    U = np.broadcast_to(at.astype(np.float32), V.shape).copy()
    stands = s.get("stands")
    if stands is not None:  # what stands before or behind the line is seen a little to the side of it
        stands = stands.astype(np.float32)
        known = np.isfinite(stands)
        full, w = np.zeros_like(stands), np.zeros_like(stands)
        for g in (20, 120):
            k = _blur(known.astype(np.float32), g)
            v = _blur(np.where(known, stands, 0), g) / np.maximum(k, .02)
            full, w = np.where((w < .5) & (k > .02), v, full), np.where(k > .02, 1, w)
        d = np.zeros((H, stands.shape[1]), np.float32)
        m0, m1 = max(-down, 0), min(len(stands), H - down)
        d[down + m0:down + m1] = full[m0:m1]
        c = np.rint(at).astype(int).clip(0, len(p) - 1)
        way = 1 if a[col[-1]] > a[col[0]] else -1
        U -= way * d[:, c] * (f @ q["run"])[c] / px
    U = np.where(have, U, -9).astype(np.float32)
    get = lambda z: np.concatenate([cv2.remap(z[..., i:i + 4], U, V, cv2.INTER_LINEAR, borderValue=0).reshape(H, wide, -1) for i in range(0, z.shape[2], 4)], -1) if z.ndim == 3 else cv2.remap(z.astype(np.float32), U, V, cv2.INTER_LINEAR, borderValue=0)
    return get(src), [get(e) for e in extra]


def one_rock(tones: list[np.ndarray], rock: list[np.ndarray], px: list[float]) -> list[np.ndarray]:
    """Walls (logarithms of colour) without the pink and green blotches of photos laid over one another. The colours of one rock lie along a line, from
    grey to its rust or ochre; what lies to the side of that line, in patches smaller than some metres, is the cameras' doing. How light it is stays."""
    import cv2
    hues = [np.stack([t[..., 0] - t[..., 1], t[..., 2] - t[..., 1]], -1) for t in tones]
    every = np.concatenate([h[m][::7] for h, m in zip(hues, rock)])
    if len(every) < 500:
        return tones
    side = np.linalg.eigh(np.cov(every.T.astype(np.float64)))[1][:, 0].astype(np.float32)
    light, out = np.array([.2126, .7152, .0722], np.float32), []
    for t, h, m, cell in zip(tones, hues, rock, px):
        step, off = max(1, round(.25 / cell)), h @ side  # wide blurs on a coarser grid
        blur = lambda a: cv2.GaussianBlur(cv2.resize(a.astype(np.float32), (max(a.shape[1] // step, 1), max(a.shape[0] // step, 1)), interpolation=cv2.INTER_AREA), (0, 0), 3 / cell / step)
        wide = cv2.resize(blur(np.where(m, off, 0)) / np.maximum(blur(m), 1e-3), m.shape[::-1], interpolation=cv2.INTER_LINEAR)
        fix = np.where(m, wide - off, 0) * .75
        new = t[..., :3] + np.stack([fix * side[0], np.zeros_like(fix), fix * side[1]], -1)
        new += np.log(np.maximum(np.exp(t[..., :3]) @ light, 1e-6) / np.maximum(np.exp(new) @ light, 1e-6))[..., None]
        out.append(np.concatenate([new, t[..., 3:]], -1).astype(t.dtype))
    return out


def _blur(a, g):
    from .strata import _broad
    return _broad(a, g)


def hang(sheets: list[dict], src: list[np.ndarray], fair: list[np.ndarray], bare: list[np.ndarray], clear: list[np.ndarray], down: list[int], stone: np.ndarray, px: float, eye=(0.0, 0.0)) -> list[dict]:
    """The pictures, drawn: logarithms of colour and how far each point stands out, `new`, at `px` metres a pixel, and at twice that for what
    is far off. `fair` is what each sheet has to show, and `bare` what of that is stone."""
    import cv2

    from .strata import _ragged
    out = cut(sheets, fair, eye)
    order = sorted(range(len(sheets)), key=lambda i: (not sheets[i].get("true"), 0) if not sheets[i].get("true") else (False, float(np.median(clear[i][fair[i]])) if fair[i].any() else 0))
    rng = np.random.default_rng(5)
    for q in out:
        H, W = len(stone), round((q["a1"] - q["a0"]) / px)
        A, on, dull, rock = np.zeros((H, W, stone.shape[2]), np.float32), np.zeros((H, W), bool), np.zeros((H, W), np.float32), np.zeros((H, W), bool)
        rag = _ragged(rng, (H, W))
        for i in order:
            got = sheet_onto(q, sheets[i], src[i], [fair[i], clear[i], bare[i]], down[i], px)
            if got is None:
                continue
            new, (here, sharp, pure) = got
            here = here > .99
            if here.sum() < 400:
                continue
            both = on & here
            deep = ndimage.distance_transform_edt(np.pad(here, 1))[1:-1, 1:-1]
            if both.any():  # the two pass into one another: their shades slowly, their grain along a ragged edge
                f = _blur(both.astype(np.float32), 20)
                low = np.stack([_blur(np.where(both, A[..., k] - new[..., k], 0), 20) / np.maximum(f, 1e-3) for k in range(3)], -1)
                new[..., :3] += low * np.clip(1 - deep / 90, 0, 1)[..., None]
            # of two that saw it the clearer one shows, unless the other is the picture somebody stands in; never both at once
            better = np.clip((_blur(sharp / np.maximum(dull, .05), 10) - (1 if sheets[i].get("true") else .4)) / .1 + .5, 0, 1)
            a = np.where(on, np.clip((deep + np.minimum(rag, 0)) / 14, 0, 1) * better, here).astype(np.float32)
            A = A * (1 - a[..., None]) + new * a[..., None]
            dull = np.where(on, dull * (1 - a) + sharp * a, np.where(here, sharp, 0))
            rock = np.where(on & (a < .5), rock, pure > .99)
            on |= here
        # under it all the stone of the place, in the shades of what is seen beside it
        base = np.take(stone, (np.arange(W) + rng.integers(stone.shape[1])) % stone.shape[1], 1).astype(np.float32)
        f = rock.astype(np.float32)  # what grows on it lends it no shade
        for g, k in ((25, 1.0), (110, .8)):
            near = _blur(f, g)
            low = np.stack([_blur(np.where(rock, A[..., c] - base[..., c], 0), g) / np.maximum(near, 1e-3) for c in range(3)], -1)
            base[..., :3] += low * (k * np.clip(near / .3, 0, 1))[..., None]
        fine = np.stack([base[..., c] - ndimage.gaussian_filter(base[..., c], (7, 14), mode="nearest") for c in range(base.shape[2])], -1)
        deep = ndimage.distance_transform_edt(np.pad(on, 1))[1:-1, 1:-1]
        a = (np.clip((deep + np.minimum(rag, 0)) / 14, 0, 1) * (deep > 0))[..., None].astype(np.float32)
        new = base * (1 - a) + (A + fine * np.sqrt(np.clip(1 - dull * dull, 0, 1))[..., None]) * a
        k = 1 if q["far"] < 150 else 2
        if k > 1:
            new = cv2.resize(new, (max(W // k, 8), H // k), interpolation=cv2.INTER_AREA)
            rock = cv2.resize(rock.astype(np.uint8), new.shape[1::-1], interpolation=cv2.INTER_NEAREST) > 0
        q.update(new=new, px=px * k, seen=float(on.mean()), rock=rock)
    for q, new in zip(out, one_rock([q["new"] for q in out], [q.pop("rock") for q in out], [q["px"] for q in out])):
        q["new"] = new
    return out


def fit(pictures: list[dict]) -> tuple[list[dict], tuple[int, int]]:
    """Where each lies in the one picture that holds them all, on shelves: `at`, the pixel (column, row) of its corner. What finds no room is left out."""
    if not pictures:
        return [], (0, 0)
    shelves, out = [], []  # each shelf: where it starts, how tall it is, how far it is full; and what is free under those not so tall
    for q in sorted(pictures, key=lambda q: -len(q["rgb"])):
        h, w = q["rgb"].shape[0] + 2 * GUTTER, q["rgb"].shape[1] + 2 * GUTTER
        spot = None
        for s in shelves:
            for free in s["under"]:
                if spot is None and h <= free[2] and w <= free[3]:
                    spot = (free[0], free[1])
                    free[0], free[3] = free[0] + w, free[3] - w
            if spot is None and s["x"] + w <= WIDEST:
                spot = (s["x"], s["y"])
                if s["h"] - h > 40:
                    s["under"].append([s["x"], s["y"] + h, s["h"] - h, w])
                s["x"] += w
            if spot is not None:
                break
        if spot is None:
            y = sum(s["h"] for s in shelves)
            if w > WIDEST or y + h > TALLEST:
                continue
            shelves.append(dict(y=y, h=h, x=w, under=[]))
            spot = (0, y)
        out.append((q, q | dict(corner=(spot[0] + GUTTER, spot[1] + GUTTER))))
    order = {id(q): i for i, q in enumerate(pictures)}
    out = [new for q, new in sorted(out, key=lambda e: order[id(e[0])])]
    return out, (sum(s["h"] for s in shelves), max(max((s["x"] for s in shelves), default=0), 8))


def atlas(pictures: list[dict], size: tuple[int, int], get, fill) -> np.ndarray:
    """One picture of them all; `get(picture)` is what to draw of each, and `fill` the colour between them."""
    a = np.empty((*size, len(fill)), np.float32)
    a[:] = fill
    g = GUTTER
    for q in pictures:
        v = np.pad(get(q), ((g, g), (g, g), (0, 0)), mode="edge")
        x, y = q["corner"][0] - g, q["corner"][1] - g
        a[y:y + v.shape[0], x:x + v.shape[1]] = v
    return a


def read(q: dict, a: np.ndarray, x, y, z) -> np.ndarray:
    """`a`, which is the size of picture `q`, at points of the world. The viewer does the same (stone.ts)."""
    H = a.shape[0]
    r = np.abs((q["top"] - y) / q["px"]) % (2 * H)
    r = np.clip(np.minimum(r, 2 * H - r) - .5, 0, H - 1)
    c = (x * q["run"][0] + z * q["run"][1] - q["a0"]) / q["px"] - .5
    return ndimage.map_coordinates(a, [r, np.clip(c, 0, a.shape[1] - 1)], order=1, mode="nearest")
