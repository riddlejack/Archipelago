"""Walls so large that they were scanned from the ground: El Capitan is a kilometre wide. No map holds one, since it has all of a wall's height in two or
three of its cells, and the skin over the near cliffs (cliffs.py) ends long before such a wall does. So it is a thing of its own: a sheet hung along a
line, how far each point of it stands out from there, and a picture of its rock. The land is cut back behind it."""

from __future__ import annotations

import json

import cv2
import numpy as np
from . import nd as ndimage
from scipy.spatial import cKDTree

from .panels import one_rock

CELL = .15  # metres: coarser than this it was no photograph, and is drawn from here
LEAST = 2e4  # square metres
WIDEST = 4096  # pixels of its picture
STEP = 1.0  # metres between the corners of its mesh, at its finest
SIDE = 128  # steps along a tile
LID = 14.0  # metres that its rim runs back into the land


def sort(files) -> tuple[list, list]:
    """Files of walls (strata.read has the layout): those for here, and the rest."""
    big, rest = [], []
    for f in files:
        with np.load(f, allow_pickle=False) as z:
            own = "path_east_m" in z and float(z["cell"]) >= CELL and np.prod(z["sure"].shape) * float(z["cell"]) ** 2 > LEAST
        (big if own else rest).append(f)
    return big, rest


def _fill(a: np.ndarray, ok: np.ndarray, reach: float) -> tuple[np.ndarray, np.ndarray]:
    """Holes closed from what is about them, up to `reach` cells away."""
    d, (i, j) = ndimage.distance_transform_edt(~ok, return_indices=True)
    out = np.where(ok, a, a[i, j])
    hole = ~ok & (d <= reach)
    soft = cv2.GaussianBlur(out.astype(np.float32), (0, 0), 3)
    return np.where(hole, soft, out), ok | hole


def bring(w, files) -> None:
    w.data["bigwalls"] = []
    for f in files:
        with np.load(f, allow_pickle=False) as z:
            z = {k: z[k] for k in z.files}
        cell, (X, Y) = float(z["cell"]), w.frame.xz(*z["origin"][:2])
        _deeper(w, z, X, Y)
        ok = np.isfinite(z["offset"]) & (z["sure"] > 0)
        # a corner that swings out by tens of metres in one cell is a tree, or the sky's edge
        off = np.where(ok, z["offset"], 0).astype(np.float32)
        calm = cv2.medianBlur(off, 5)
        ok &= np.abs(off - calm) < 6
        ok = ndimage.binary_opening(ok, iterations=2)
        lab, _ = ndimage.label(ok)
        ok &= (np.bincount(lab.ravel()) * cell**2 > 300)[lab]
        off, full = _fill(off, ok, 5 / cell)
        full = ndimage.binary_opening(ndimage.binary_closing(np.pad(full, 40), iterations=int(2 / cell))[40:-40, 40:-40] & full, iterations=4)
        full &= ~_shown(w, one := dict(cell=cell, y=float(z["y0"]) - w.origin_elevation, off=off, path=np.column_stack([X + z["path_east_m"], Y + z["path_south_m"]]), face=np.column_stack([z["normal_east"], z["normal_south"]])), full)
        rgb = raw = np.nan_to_num(z["reflectance"].astype(np.float32), nan=.3).clip(.004, .95)
        seen = ndimage.binary_erosion(ok & (z["sure"] > 60), iterations=1)
        rgb = _faint(rgb, ok)
        rgb = np.exp(one_rock([np.log(np.maximum(rgb, 1e-4))], [seen & ~z["plant"]], [cell])[0])
        _, (i, j) = ndimage.distance_transform_edt(~seen, return_indices=True)
        rgb = rgb[i, j]
        g = z["grain_m"][seen] if "grain_m" in z else np.array([cell])
        known = ndimage.binary_closing(np.pad(ok, 9), iterations=max(1, int(1 / cell)))[9:-9, 9:-9] & full
        if "measured" in z:  # straight lines from one far point to the next are no rock
            known &= ndimage.distance_transform_edt(~z["measured"]) * cell < 1
            # nor are the fins between two depths, where it saw the wall edge on and met only every other point
            few = cv2.GaussianBlur((ok & (~z["measured"] | _none(raw, ok))).astype(np.float32), (0, 0), 2 / cell) / np.maximum(cv2.GaussianBlur(ok.astype(np.float32), (0, 0), 2 / cell), 1e-3)
            known &= ~((few > .2) & (np.hypot(*np.gradient(cv2.GaussianBlur(off, (0, 0), 2), cell)) > 1.5))
        one.update(full=full, known=known, plant=z["plant"], rgb=rgb.astype(np.float16), grain=max(float(np.median(g)), cell), smooth=float(z["shape_grain_m"]) if "shape_grain_m" in z else cell)
        w.data["bigwalls"].append(one)
        by = {", ".join(str(c[k]) for k in ("author", "license") if c.get(k)) for c in (json.loads(str(z["credit"])) if "credit" in z else [])}
        w.note("the great wall", "surveyed", "", f"{full.sum() * cell**2 / 1e4:.0f} ha of it scanned from the ground in steps of {100 * cell:.0f} cm; " + "; ".join(sorted(by)))
    for one in w.data["bigwalls"]:
        _lines(one)
    for n in range(1, len(w.data["bigwalls"])):
        _meet(w, n)
    for one in w.data["bigwalls"]:
        _down(w, one)
    for one in w.data["bigwalls"]:
        _cut(w, one)


def _deeper(w, z: dict, X: float, Y: float) -> None:
    """Room for the rest of the wall under a scan that was cut off level above its foot: empty rows down to where the land begins."""
    cell, shape, bottom = float(z["cell"]), z["offset"].shape, float(z["y0"]) - w.origin_elevation
    low = np.where(z["sure"] > 0, z["offset"], np.nan)[: round(30 / cell)]
    d = (float(np.nanmedian(low)) if np.isfinite(low).any() else 0.0) + 12
    h = np.asarray(w.height(X + z["path_east_m"] + z["normal_east"] * d, Y + z["path_south_m"] + z["normal_south"] * d))
    n = round(float(np.clip(bottom - h.min(), 0, 250)) / cell)
    if n * cell < 3:
        return
    for k, a in z.items():
        if a.shape[:2] == shape:
            z[k] = np.concatenate([np.full((n, *a.shape[1:]), np.nan if a.dtype.kind == "f" else 0, a.dtype), a])
    z["y0"] = np.array(float(z["y0"]) - n * cell)


def _none(rgb: np.ndarray, ok: np.ndarray) -> np.ndarray:
    """What came back too faint to have a shade, and was given the least there is."""
    return ok & (np.abs(rgb - rgb[ok].min(0)).max(-1) < 2e-4)


def _faint(rgb: np.ndarray, ok: np.ndarray) -> np.ndarray:
    """Where the rock turns from the scanner, every other point of it came back too faint to have a shade, and was given the least there is:
    a weave of black dots. Those take the shade of the points between them, a little darker the more of them there are. What is dark all over stays so."""
    none = _none(rgb, ok)
    if none.sum() < 1e-3 * ok.sum():
        return rgb
    blur = lambda a, s: cv2.GaussianBlur(a.astype(np.float32), (0, 0), s)
    there = ok & ~none
    share = blur(none, 3) / np.maximum(blur(ok, 3), 1e-3)
    lit = blur(np.where(there[..., None], rgb, 0), 2) / np.maximum(blur(there, 2), 1e-3)[..., None]
    mean = lit * (1 - .5 * share[..., None])
    t = np.clip((share - .03) / .12, 0, 1) * np.clip((.97 - share) / .12, 0, 1)
    out = np.where((none & (share < .97))[..., None], mean, rgb)
    return out + (mean - out) * t[..., None]


def _lines(one: dict) -> None:
    """A wall whose shape is known coarser than its picture has its cracks and flakes painted on something smooth. What is narrow and dark in the
    picture lies back, and what is bright stands out: by less than half as much as it is wide. (Stains are wider, and stay paint.)"""
    cell, wide = one["cell"], one["smooth"] / 2
    if wide < 2 * cell:
        return
    lum = np.log(np.maximum(one["rgb"].astype(np.float32).mean(-1), 1e-3))
    line = cv2.GaussianBlur(lum, (0, 0), .4) - cv2.GaussianBlur(lum, (0, 0), wide / cell)
    sure = cv2.GaussianBlur((one["known"] & ~one["plant"]).astype(np.float32), (0, 0), 2)
    one["off"] = one["off"] + (np.clip(line, -.6, .3) * .45 * wide * sure).astype(one["off"].dtype)


def _meet(w, n: int) -> None:
    """Two scans of one wall differ a little in depth and in light. Along their seam the later one goes over to the earlier, within some tens of metres."""
    all_, one = w.data["bigwalls"], w.data["bigwalls"][n]
    cell, f = one["cell"], max(1, round(1.2 / one["cell"]))
    w.data["bigwalls"] = all_[:n]
    try:
        _, what, there = _others(w, one, f)
    finally:
        w.data["bigwalls"] = all_
    H, W = there.shape
    pool = lambda a: cv2.resize(a.astype(np.float32), (W, H), interpolation=cv2.INTER_AREA) if a.ndim == 2 else np.dstack([cv2.resize(a[..., b].astype(np.float32), (W, H), interpolation=cv2.INTER_AREA) for b in range(a.shape[2])])
    crop = lambda a: a[:H * f, :W * f]
    own, both = pool(crop(one["off"])), there & (pool(crop(one["full"] & one["known"])) > .6)
    both &= np.abs(what[..., 0] - own) < 8
    if both.sum() * (f * cell) ** 2 < 100:
        return
    by = np.dstack([what[..., 0] - own, np.log(np.maximum(what[..., 1:], 1e-3)) - np.log(np.maximum(pool(crop(one["rgb"])), 1e-3))])
    away = ndimage.distance_transform_edt(~both) * f * cell
    for b, (soft, far, most) in enumerate([(4, 18, 6)] + [(9, 45, .8)] * 3):
        k = soft / (f * cell)
        much = cv2.GaussianBlur(both.astype(np.float32), (0, 0), k)
        mean = cv2.GaussianBlur(np.where(both, by[..., b], 0).astype(np.float32), (0, 0), k) / np.maximum(much, 1e-4)
        i, j = ndimage.distance_transform_edt(much < .02, return_distances=False, return_indices=True)
        to = cv2.GaussianBlur(np.clip(mean[i, j], -most, most), (0, 0), 2 * k) * np.exp(-((away / far) ** 2))
        to = cv2.resize(to.astype(np.float32), (W * f, H * f), interpolation=cv2.INTER_LINEAR)
        to = np.pad(to, ((0, one["off"].shape[0] - H * f), (0, one["off"].shape[1] - W * f)), mode="edge")
        if b == 0:
            one["off"] = one["off"] + to
        else:
            one["rgb"][..., b - 1] = (one["rgb"][..., b - 1].astype(np.float32) * np.exp(to)).astype(one["rgb"].dtype)


def _shown(w, one: dict, full: np.ndarray) -> np.ndarray:
    """What of this wall an earlier one has already, but for a strip along the seam."""
    out = np.zeros(full.shape, bool)
    i, j = np.nonzero(full)
    p, y = one["path"][j] + one["face"][j] * one["off"][i, j][:, None], one["y"] + (i + .5) * one["cell"]
    for q in w.data["bigwalls"]:
        m, c, d = _of(q, p[:, 0], p[:, 1], 260)
        r = ((y[m] - q["y"]) / q["cell"]).astype(int)
        on = (r >= 0) & (r < q["full"].shape[0])
        m, c, d, r = m[on], c[on], d[on], r[on]
        on = q["full"][r, c] & (np.abs(q["off"][r, c] - d) < 80)
        out[i[m[on]], j[m[on]]] = True
    k = max(1, int(3 / one["cell"]))
    whole = ndimage.binary_closing(np.pad(out, 3 * k), iterations=2 * k)[3 * k:-3 * k, 3 * k:-3 * k]
    # a small gap in the other one is not for this one to fill: it lies deeper or shallower there, and has seen it from elsewhere. It would sit in it like a tile
    lab, n = ndimage.label(ndimage.binary_fill_holes(whole) & ~whole)
    whole |= (np.bincount(lab.ravel(), minlength=n + 1) * one["cell"] ** 2 < 2500)[lab] & (lab > 0)
    return ndimage.binary_erosion(whole & (out | full), iterations=k)


def _others(w, one: dict, f: int) -> tuple[np.ndarray, np.ndarray, np.ndarray]:
    """Which of this wall's sheet, in squares of `f` cells, is shown by another one that stands about there; and how far out that one
    stands, and its colour; and where that was seen, not filled in."""
    H, W = (n // f for n in one["full"].shape)
    out, much, what = np.zeros((H, W), bool), np.zeros(H * W), np.zeros((H * W, 4))
    for q in w.data["bigwalls"]:
        if q is one:
            continue
        s = max(1, int(1.5 / q["cell"]))
        i, j = np.nonzero(q["full"][::s, ::s])
        i, j = i * s, j * s
        p, y = q["path"][j] + q["face"][j] * q["off"][i, j][:, None], q["y"] + (i + .5) * q["cell"]
        m, c, d = _of(one, p[:, 0], p[:, 1], 260)
        d, rgb = d if len(d) == len(c) else d[m], q["rgb"][i, j][m].astype(np.float32)
        r = ((y[m] - one["y"]) / one["cell"] / f).astype(int)
        c = c // f
        on = (r >= 0) & (r < H) & (c < W)
        out[r[on], c[on]] = True
        k = r[on] * W + c[on]
        much += np.bincount(k, minlength=H * W)
        for b, v in enumerate((d, *rgb.T)):
            what[:, b] += np.bincount(k, v[on], minlength=H * W)
    what = (what / np.maximum(much, 1)[:, None]).reshape(H, W, 4).astype(np.float32)
    shut = ndimage.binary_closing(np.pad(out, 3), iterations=2)[3:-3, 3:-3]
    i, j = ndimage.distance_transform_edt(~out, return_distances=False, return_indices=True) if out.any() else np.indices(out.shape)
    return shut, what[i, j], out


def _of(one: dict, x: np.ndarray, z: np.ndarray, reach: float):
    """For points near a wall: which they are, the column of the wall each stands before, and how far before its line (behind it below nought)."""
    p, f = one["path"], one["face"]
    k = max(1, round(1 / one["cell"]))
    lo, hi = p.min(0) - reach, p.max(0) + reach
    m = np.flatnonzero((x.ravel() > lo[0]) & (x.ravel() < hi[0]) & (z.ravel() > lo[1]) & (z.ravel() < hi[1]))
    if not len(m):
        return m, m, np.zeros(0)
    q = np.column_stack([x.ravel()[m], z.ravel()[m]])
    j = cKDTree(p[::k]).query(q)[1] * k
    v = q - p[j]
    d = (v * f[j]).sum(1)
    beside = np.abs(v[:, 0] * f[j, 1] - v[:, 1] * f[j, 0])
    # where the line bends a point far off lies beside its nearest column, but not past the line's own ends
    last = (j < 2 * k) | (j >= len(p) - 2 * k)
    on = (beside < 3 * k * one["cell"] + np.where(last, 0, .6 * np.abs(d))) & (np.abs(d) < reach)
    return m[on], j[on], d[on]


def _cut(w, one: dict) -> None:
    """Take the land away wherever it stands out of the wall."""
    cell, Y = one["cell"], one["y"]
    k = max(1, round(1 / cell))
    H, W = (n // k for n in one["inner"].shape)
    pool = lambda a, how: how(a[:H * k, :W * k].reshape(H, k, W, k), (1, 3))
    full = pool(one["inner"], np.mean) > .5
    out = np.where(full, pool(one["off"], np.min), 1e9)  # by metres
    out = ndimage.minimum_filter(out, (1, 3))
    seen = full.any(0)
    foot = np.where(seen, full.argmax(0), 0)
    s = w.data["sheet"]
    sheets = [(w.grids[r], w.ground[r]) for r in (0, 1, 2) if r < len(w.grids)] + [(s["grid"], s["ground"])] + ([(w.data["ahead"]["grid"], w.data["ahead"]["ground"])] if w.data.get("ahead") else [])
    for g, h in sheets:
        x, z = np.broadcast_arrays(*g.centres())
        m, j, d = _of(one, x, z, 260)
        j = np.minimum(j // k, W - 1)
        keep = seen[j]
        m, j, d = m[keep], j[keep], d[keep]
        if not len(m):
            continue
        level, deep = np.full(len(m), np.inf), np.full(len(m), np.inf)
        for a in range(0, len(m), 200000):
            sl = slice(a, a + 200000)
            for to, behind in ((level, 1.2 + .8 * g.cell), (deep, 4 + 1.6 * g.cell)):
                air = out[:, j[sl]] < d[sl] + behind  # at which heights the wall lies further back than this
                to[sl] = np.where(air.any(0), Y + air.argmax(0) * k * cell - .5, np.inf)
        # well below the brink it keeps further away: slanting light would find it through every hollow, and throw its shadow on the wall
        rim = Y + (H - 1 - full[::-1].argmax(0))[j] * k * cell
        level = np.where(rim - level > 12, np.minimum(level, deep), level)
        flat = h.reshape(-1)
        was = flat[m]
        # land before its foot that stood higher than that foot would have hidden it from the scanner
        before = d - np.where(seen[j], out[foot[j], j], 0)
        flat[m] = np.where(before > 60, was, np.minimum(was, level)).astype(h.dtype)
        for r, q in enumerate(w.ground):  # and what is seen of it through a gap is rock (but before its foot lies the slope that was always there)
            if q is h:
                w.data.setdefault("behind", {}).setdefault(r, np.zeros(h.shape, bool)).reshape(-1)[m[(flat[m] < was - 1) & (before < 3)]] = True


def zone(w, x: np.ndarray, z: np.ndarray, h: np.ndarray | None = None) -> np.ndarray:
    """Where one of these walls stands, so that nothing else is made of the slope the survey has there. With the ground `h`, what lies under the
    wall's own foot or in a gap of it is left out: that rock was not scanned, and is a cliff like any other."""
    x, z = np.broadcast_arrays(x, z)
    out = np.zeros(x.shape, bool)
    for one in w.data.get("bigwalls") or []:
        m, j, d = _of(one, x, z, 260)
        # past its two ends there is no wall, though one of its columns is the nearest there
        v, f, k = np.column_stack([x.reshape(-1)[m], z.reshape(-1)[m]]) - one["path"][j], one["face"][j], 2 * max(1, round(1 / one["cell"]))
        there = one.get("whole", one["full"]).any(0)
        a, b = there.argmax(), len(there) - 1 - there[::-1].argmax()
        within = (np.abs(v[:, 0] * f[:, 1] - v[:, 1] * f[:, 0]) < 4) | (j > a + k) & (j < b - k)
        lo, hi = np.where(one["full"], one["off"], 1e9).min(0), np.where(one["full"], one["off"], -1e9).max(0)
        on = within & one["full"].any(0)[j] & (d > lo[j] - 6) & (d < hi[j] + 6)
        if h is not None:
            # (nor is what was only hung on under it to run in behind the land)
            shown, k = one.get("inner", one["full"]), max(1, round(1 / one["cell"]))
            small = shown[::k, ::k]  # (no further than its rim: that is as ragged as what the scanner saw, and bare land would show in every nick of it)
            # (a steep square of land goes through many rows of the wall: it is the wall's if most of them are, and else shows in the gap)
            row = lambda y: np.floor((y.reshape(-1)[m] - one["y"]) / one["cell"] / k).astype(int)
            lo, hi, q = row(ndimage.minimum_filter(h, 3)), row(ndimage.maximum_filter(h, 3)), np.minimum(j // k, small.shape[1] - 1)
            top, sums = len(small) - 1 - small[::-1].argmax(0), np.pad(np.cumsum(small, 0), ((1, 0), (0, 0)))
            upto = lambda i: sums[np.clip(i, 0, len(small)), q] + np.maximum(0, i - 1 - top[q])
            on &= upto(hi + 1) - upto(lo) > .6 * (hi + 1 - lo)
        out.reshape(-1)[m[on]] = True
    return out


def tuck(w, P: np.ndarray) -> np.ndarray:
    """Corners `P` of the land's own rock, led in behind one of these walls where the two meet. That rock is known by the metre at best and stands a
    little before the wall or behind it, square by square: left there it ended over the wall in a torn edge."""
    P = P.copy()
    for one in w.data.get("bigwalls") or []:
        m, j, d = _of(one, P[:, 0], P[:, 2], 260)
        k = max(1, round(1 / one["cell"]))
        size, small = k * one["cell"], ndimage.binary_closing(np.pad(one.get("inner", one["full"])[::k, ::k], 4), iterations=3)[4:-4, 4:-4]
        if not len(m) or not small.any():
            continue
        out, near = ndimage.distance_transform_edt(~small, return_indices=True)
        deep = (ndimage.distance_transform_edt(small) - out) * size  # metres inside the wall's outline
        at = np.stack([(P[m, 1] - one["y"]) / size, j / k])
        r, c = (np.clip(np.round(q).astype(int), 0, n - 1) for q, n in zip(at, small.shape))
        stands = one["off"][::k, ::k][near[0][r, c], near[1][r, c]]
        lies, before = ndimage.map_coordinates(deep, at, order=1, mode="nearest"), d - stands
        smooth = lambda a, b, q: (t := np.clip((q - a) / (b - a), 0, 1)) * t * (3 - 2 * t)
        # (what stands ten metres out from it is a rock of its own, and what is above its rim or under its foot stays)
        back = np.maximum(before + 1.5, 0) * smooth(-6, 0, lies) * smooth(11, 7, before) * ((at[0] > -6 / size) & (at[0] < small.shape[0] + 6 / size))
        P[m, 0] -= one["face"][j, 0] * back
        P[m, 2] -= one["face"][j, 1] * back
    return P


def _through(a: np.ndarray, full: np.ndarray, k: int) -> np.ndarray:
    """A picture without its detail (finer than `k` cells) and carried over its gaps: each is filled from as near as anything is known."""
    small = (max(1, a.shape[1] // k), max(1, a.shape[0] // k))
    m = cv2.resize(full.astype(np.float32), small, interpolation=cv2.INTER_AREA)
    v = cv2.resize(np.where(full, a, 0).astype(np.float32), small, interpolation=cv2.INTER_AREA)
    v, m = cv2.GaussianBlur(v, (0, 0), 1), cv2.GaussianBlur(m, (0, 0), 1)
    steps = [(v, m)]
    while min(steps[-1][0].shape) > 2:
        steps.append(tuple(cv2.resize(q, (max(1, q.shape[1] // 2), max(1, q.shape[0] // 2)), interpolation=cv2.INTER_AREA) for q in steps[-1]))
    v, m = steps[-1]
    out = np.full(v.shape, v.sum() / max(m.sum(), 1e-6), np.float32)
    for v, m in reversed(steps):
        out = cv2.GaussianBlur(cv2.resize(out, v.shape[1::-1], interpolation=cv2.INTER_LINEAR), (0, 0), 1)
        t = np.clip(m * 4, 0, 1)
        out = out * (1 - t) + v / np.maximum(m, 1e-6) * t
    return cv2.GaussianBlur(cv2.resize(out, a.shape[1::-1], interpolation=cv2.INTER_LINEAR), (0, 0), .6 * k)  # (a cubic one ripples on a slope)


def _land(w, one: dict, f: int) -> np.ndarray:
    """How far before the wall's line the land itself comes at every height, in squares of `f` cells; not a number where it stays below or behind."""
    H, W = (n // f for n in one["full"].shape)
    some = one["off"][one["full"]] if one["full"].any() else np.zeros(1)
    j, d = np.arange(W) * f + f // 2, np.arange(some.min() - 80, some.max() + 81, 1.5)
    p = one["path"][j][None] + one["face"][j][None] * d[:, None, None]
    h = np.asarray(w.height(p[..., 0].ravel(), p[..., 1].ravel())).reshape(len(d), W)
    reach = np.maximum.accumulate(h[::-1], 0)[::-1]  # the highest there is from here outwards
    y = one["y"] + (np.arange(H) + .5) * f * one["cell"]
    n = (reach[None] >= y[:, None, None]).sum(1)
    return np.where((n > 0) & (n < len(d)), d[np.clip(n - 1, 0, len(d) - 1)], np.nan).astype(np.float32)


def _lean(land: np.ndarray, size: float) -> np.ndarray:
    """How many metres the land comes out for every metre down, 9 where that is not known."""
    lean = np.full(land.shape, np.nan, np.float32)
    lean[1:-1] = (land[:-2] - land[2:]) / (2 * size)
    return np.nan_to_num(ndimage.uniform_filter(np.nan_to_num(lean, nan=9), (3, 5)), nan=9)


def _toe(land: np.ndarray, foot: np.ndarray, size: float) -> np.ndarray:
    """What of a wall goes on below its scanned `foot` (a row for every column, or -1): as far down as the land has a wall there itself, up to
    a quarter of a kilometre. Trees and the slope before it hid that from the scanner, and it is the same rock."""
    H, W = land.shape
    steep = _lean(land, size) < .45  # (less than that is a slope of broken rock, which the land shows better by itself)
    out, on = np.zeros(land.shape, bool), foot >= 0
    for r in range(H - 1, -1, -1):
        below = on & (r < foot)
        on &= ~below | steep[r] & ((foot - r) * size < 250)
        out[r] = below & on
    k = max(1, round(9 / size))
    return ndimage.binary_opening(np.pad(out, ((k, k), (0, 0)), mode="edge"), np.ones((k, 2 * k + 1)))[k:-k] & out


def _down(w, one: dict) -> None:
    """The wall with its frayed foot and its bays closed: what trees hid from the scanner goes on as the rock over it does, on into the ground."""
    c, full = one["cell"], one["full"]
    f = max(1, round(3 / c))
    H, W = (n // f for n in full.shape)
    small = full[:H * f, :W * f].reshape(H, f, W, f).mean((1, 3)) > .5
    k = 14  # forty metres
    other, theirs = _others(w, one, f)[:2]
    if other.any():  # it is known by the metre at best: what is finer in it is only how it was asked
        near = cv2.GaussianBlur(other.astype(np.float32), (0, 0), 2.2)
        theirs[..., 0] = np.where(other, cv2.GaussianBlur(np.where(other, theirs[..., 0], 0).astype(np.float32), (0, 0), 2.2) / np.maximum(near, 1e-3), theirs[..., 0]) - 2.5  # and this one goes on behind it
    pad = np.pad(small | other, 2 * k)
    round_ = cv2.getStructuringElement(cv2.MORPH_ELLIPSE, (2 * k + 1, 2 * k + 1))
    shut = cv2.morphologyEx(pad.astype(np.uint8), cv2.MORPH_CLOSE, round_)[2 * k:-2 * k, 2 * k:-2 * k] > 0
    seen = shut.any(0)
    foot = np.where(seen, shut.argmax(0), 0)
    foot = np.where(seen, ndimage.minimum_filter1d(np.where(seen, foot, 10**6), 9), 0)
    rows = np.arange(H)[:, None]
    bay = shut & ~small & ~other
    shut |= seen[None] & (rows >= foot[None] - k) & (rows <= np.where(seen, shut.argmax(0), 0)[None])
    shut &= ~ndimage.binary_erosion(other, iterations=2) | small
    land = _land(w, one, f)
    toe = _toe(land, np.where(small.any(0), small.argmax(0), -1), f * c) & ~small & ~ndimage.binary_erosion(other, iterations=5)  # (a little way in behind the next one, or a slot is left between the two)
    shut |= toe
    # with nothing of it further down and no wall in the land either, the land's own rock (cliffs.py) knows more than what is made up here
    apart = ndimage.distance_transform_edt(~small) * f * c
    hem = shut & ~small & ~other & (np.cumsum(small, 0) == 0) & (apart < 18) & ~toe
    shut &= (np.cumsum(small, 0) > 0) | (apart < 18) | toe
    # where the land under it comes out in a slope the wall is over: hung on along that slope it was a dark cloth lying on the scree
    slope = (np.cumsum(small, 0) == 0) & ndimage.minimum_filter(np.isfinite(land), (5, 5)) & (_lean(land, f * c) > .8)
    shut &= ~(slope & (apart > 5))
    bay = (bay | toe) & shut & ~hem  # (and the land is left as it is where no wall is made)
    more = cv2.resize(shut.astype(np.uint8), (W * f, H * f), interpolation=cv2.INTER_NEAREST) > 0
    all_ = full.copy()
    all_[:H * f, :W * f] |= more
    known = one["known"]
    sure = ndimage.distance_transform_edt(np.pad(known, 1, constant_values=True))[1:-1, 1:-1] * c > 1.5  # the last of it is half leaves
    sure = sure if sure.any() else known
    d, (i, j) = ndimage.distance_transform_edt(~sure, return_indices=True)
    d *= c
    # what is broad runs on smoothly from all round the gap; what is fine is the rock at its rim, turned over into it
    I, J = np.indices(full.shape, sparse=True)
    mi, mj = (2 * i - I).clip(0, full.shape[0] - 1), (2 * j - J).clip(0, full.shape[1] - 1)
    ok = sure[mi, mj]
    for far_ in (40, -40, 90, -90, 160, -160, 260, -260):  # deep in a gap, that of the wall beside it, a little further along
        rest = ~ok & all_
        if not rest.any():
            break
        a, b = np.nonzero(rest)
        q = b + round(far_ / c)
        good = (q >= 0) & (q < full.shape[1])
        good[good] = sure[a[good], q[good]]
        mi[a[good], b[good]], mj[a[good], b[good]], ok[a[good], b[good]] = a[good], q[good], True
    mi, mj = np.where(ok, mi, i), np.where(ok, mj, j)
    some = ndimage.gaussian_filter(ok.astype(np.float32), 1.5 / c)
    far = np.clip(d / 3, 0, 1)

    know = np.zeros_like(full)  # the gap between two walls runs from one to the other
    know[:H * f, :W * f] = cv2.resize(other.astype(np.uint8), (W * f, H * f), interpolation=cv2.INTER_NEAREST) > 0
    know &= d > 3
    on_ = ndimage.distance_transform_edt(~know) * c if know.any() else np.full_like(d, 1e6)
    meet = d / np.maximum(d + on_, 1e-3)  # and is wholly the other's where it gets there

    def on(a: np.ndarray, b: np.ndarray, over: float = 3) -> np.ndarray:
        both = np.where(sure, a, 0).astype(np.float32)
        both[:H * f, :W * f][know[:H * f, :W * f]] = cv2.GaussianBlur(cv2.resize(b, (W * f, H * f), interpolation=cv2.INTER_LINEAR), (0, 0), .6 * f)[know[:H * f, :W * f]]
        broad = _through(both, sure | know, max(1, round(2.5 / c)))
        fine = np.where(sure, a - broad, 0)[mi, mj]
        # what the rim itself has to say dies away within a metre, or every point of it would draw a line into the gap
        near = _through(np.where(sure, a, 0), sure, max(1, round(.75 / c)))
        there, fine = np.where(sure, a, near + (np.where(sure, a, 0) - near)[i, j] * np.exp(-d / .6)), fine * (some * ok)
        if over > 3:  # no step from one to the other, and none between what two points of the rim have to say
            soft = _through(np.where(d < over, there, 0), d < over, max(1, round(4 / c)))
            there = there + (soft + fine - there) * np.clip(d / 6, 0, 1)
        t = np.clip(d / over, 0, 1)
        t = np.where(on_ + d < 60, np.maximum(meet, t) if over <= 3 else meet, t * t * (3 - 2 * t))
        return np.where(sure, a, there + (broad + fine - there) * t)

    # the survey from the air knows the broad shape of what no scanner saw, to a metre or two: what is carried into a gap is how far the wall stands from that
    has = np.isfinite(land) & (np.abs(land - cv2.resize(one["off"], (W, H), interpolation=cv2.INTER_AREA)) < 12) | np.isfinite(land) & ~small
    lies = np.zeros(full.shape, np.float32)
    if has.mean() > .02:
        lies[:H * f, :W * f] = cv2.GaussianBlur(cv2.resize(_through(np.where(has, land, 0), has, 1), (W * f, H * f), interpolation=cv2.INTER_LINEAR), (0, 0), .8 * f)
        lies[H * f:], lies[:, W * f:] = lies[H * f - 1], lies[:, W * f - 1:W * f]
        theirs[..., 0] -= cv2.resize(lies[:H * f, :W * f], (W, H), interpolation=cv2.INTER_AREA)
    off = on(one["off"].astype(np.float32) - lies, theirs[..., 0], 30) + lies
    if (hem | toe | slope).any() and has.any():  # and at its loose end it goes in under the land's own rock
        last = np.arange(H)[:, None] - np.where(toe.any(0), toe.argmax(0), H)[None]
        t = np.maximum(np.clip(np.where(slope, apart / 4, (apart - 1) / 9), 0, 1) * (hem | slope & shut & ~small), np.clip(1 - last / 3, 0, 1) * toe) * has
        off[:H * f, :W * f] -= 5 * cv2.GaussianBlur(cv2.resize((t * t * (3 - 2 * t)).astype(np.float32), (W * f, H * f), interpolation=cv2.INTER_LINEAR), (0, 0), .5 * f)
    rgb = np.exp(np.stack([on(np.log(np.maximum(one["rgb"][..., b].astype(np.float32), .004)), np.log(np.maximum(theirs[..., b + 1], .004))) for b in range(3)], -1))
    inner = np.zeros_like(full)
    inner[:H * f, :W * f] = cv2.resize(bay.astype(np.uint8), (W * f, H * f), interpolation=cv2.INTER_NEAREST) > 0
    one.update(made=np.where(sure, 0, np.clip(d / 4, 0, 1)).astype(np.float16), whole=all_, off=off.astype(np.float32), rgb=rgb.astype(np.float16), inner=full | inner)


def pack(w, out) -> list | None:
    """For the page: `bigwalls`, each a line, a grid of how far it stands out in quarters of a metre and finer, and two pictures."""
    docs = []
    for n, one in enumerate(w.data.get("bigwalls") or []):
        cell = one["cell"]
        full, off, rgb = one["whole"], one["off"], one["rgb"]
        k = max(1, round(STEP / cell))
        rows, cols = np.arange(0, full.shape[0], k), np.arange(0, full.shape[1], k)
        # the mesh, its corners eased over what it can't hold: that is in the picture
        soft = cv2.GaussianBlur(off, (0, 0), .4 * k)
        M, on = soft[np.ix_(rows, cols)], (ndimage.minimum_filter(full.astype(np.uint8), 3)[np.ix_(rows, cols)] > 0)
        lo = float(M[on].min())
        step = max((float(M[on].max()) - lo) / 65000, .002)
        wide = min(WIDEST / full.shape[1], 1.0)
        size = (round(full.shape[1] * wide), round(full.shape[0] * wide))
        px = full.shape[1] * cell / size[0]
        fit = lambda a: cv2.resize(a.astype(np.float32), size, interpolation=cv2.INTER_AREA)[::-1]
        off = fit(off)
        if one["smooth"] > 2 * cell:  # known by the metres only: what is finer in its shape is how its numbers were rounded, and the sun drew that as rows of knitting
            off = cv2.GaussianBlur(off, (0, 0), min(one["smooth"] / 5, 1.5) / px)
        gy, gx = np.gradient(off, px)
        gy = -gy  # rows run down
        # to each side of a line that bends, the wall is a little further round than its picture
        L = 1 / np.sqrt(1 + gx * gx + gy * gy)
        nx, ny = -gx * L, -gy * L
        # how much of the sky each point sees past the corners about it
        sky = np.ones(off.shape, np.float32)
        for r in (2, 6, 18, 50):
            sky *= np.clip(1 - .28 * np.maximum(cv2.GaussianBlur(off, (0, 0), r / px) - off, 0) / r * 2, .35, 1)
        rgb = fit(rgb)
        # how much of what is fine was never measured: all that was seen from far off, and what fills the gaps
        made = np.maximum(cv2.GaussianBlur(one["made"].astype(np.float32), (0, 0), .4 * k)[np.ix_(rows, cols)], np.clip((one["smooth"] - 1) / 4, 0, 1))
        srgb = np.where(rgb <= .0031308, rgb * 12.92, 1.055 * np.power(np.maximum(rgb, 1e-6), 1 / 2.4) - .055)
        turn = np.dstack([nx * .5 + .5, ny * .5 + .5, sky])
        docs.append(dict(
            step=k * cell, columns=len(cols), rows=len(rows), foot=one["y"], out=[round(lo, 3), step], side=SIDE, lid=LID, px=round(max(px, one["grain"]), 3), width=full.shape[1] * cell, height=full.shape[0] * cell,
            line=out.bin(f"g_line{n}", np.concatenate([one["path"][cols].T, one["face"][cols].T]).astype(np.float32)),
            off=out.bin(f"g_off{n}", (np.where(on, 1 + np.rint((M - lo) / step), 0)).clip(0, 65535).astype(np.uint16)),
            made=out.bin(f"g_made{n}", np.rint(made * 255).clip(0, 255).astype(np.uint8)) if made.max() > .02 else None,
            colour=out.image(f"g_wall{n}", (srgb * 255 + .5).clip(0, 255).astype(np.uint8), 88), turn=out.image(f"g_wall_turn{n}", (turn * 255 + .5).clip(0, 255).astype(np.uint8), 90)))
    return docs or None


def hang(w) -> np.ndarray | None:
    """Trees on its ledges, where the scan met leaves: rows like those of `w.data["trees"]`."""
    from . import trees, upright
    T, out = w.data.get("trees"), []
    if T is None or not len(T):
        return None
    for one in w.data.get("bigwalls") or []:
        c = one["cell"]
        big = ndimage.binary_opening(one["plant"] & one["full"], iterations=max(1, int(.6 / c)))
        # leaves round a hole in the scan are the edge of a tree that stands before the wall, and hid it
        f = max(1, round(1 / c))
        hole, n = ndimage.label(~one["full"][::f, ::f])
        wide = np.bincount(hole.ravel(), minlength=n + 1) * (f * c) ** 2 > 12
        wide[0] = False
        off = ndimage.distance_transform_edt(~np.pad(wide[hole], 1, constant_values=True))[1:-1, 1:-1] * f * c
        big &= cv2.resize(off.astype(np.float32), big.shape[1::-1], interpolation=cv2.INTER_LINEAR) > 6
        if not big.any():
            continue
        rng = np.random.default_rng(17)
        i, j = np.nonzero(big)
        o = rng.permutation(len(i))[:12000]
        i, j = i[o], j[o]
        h = rng.uniform(2.2, 6.5, len(i)) * np.clip(ndimage.distance_transform_edt(big)[i, j] * c / 1.8, .4, 1.1)
        p, y = one["path"][j] + one["face"][j] * (one["off"][i, j] - .3)[:, None], one["y"] + i * c - .5 * h
        at, near, keep = np.column_stack([p[:, 0], y, p[:, 1]]), None, []
        near, dead = cKDTree(at), np.zeros(len(at), bool)
        for a in range(len(at)):
            if not dead[a]:
                keep.append(a)
                dead[near.query_ball_point(at[a], .6 * h[a])] = True
        at, h = at[keep], h[keep]
        row = np.zeros((len(at), T.shape[1]), np.float32)
        row[:, :3], row[:, 3], row[:, 4], row[:, 5] = at, h, h * rng.uniform(.5, .75, len(h)), trees.SHRUB
        row[:, 9:10] = trees.HELD
        upright._like(T, row, rng)
        out.append(row)
    return np.concatenate(out) if out else None

