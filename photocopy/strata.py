"""The rock of a place as photographs show it, laid along all of its cliffs.

A photo whose camera is known can be flattened onto the wall it shows: a picture of the face with a row for every height above the sea and a
column for every step along the wall. Rock is laid down in beds that hold their height for miles, so the same row is the same bed a kilometre
on. What was photographed is therefore re-laid sideways only, in pieces cut along the lines where they match, and every wall of the place is
the same stone: its own beds, cracks, stains and colours, in an arrangement of their own where nobody took a picture."""

from __future__ import annotations

import math

import numpy as np
from scipy import fft, ndimage

from . import parts

PX = .05  # metres to a pixel of a flattened face
WIDE = 204.8  # metres of wall before it repeats
WAYS = 8  # directions a wall can be looked at from, over half a turn
LUMA = np.array([.3, .6, .1], np.float32)
LEAST = 60.0  # square metres of bare rock that a photo has to show


# ------------------------------------------------------------------------------------------------------ off the photo

def flatten(w, u: dict, image: np.ndarray, people: np.ndarray | None = None, named: tuple[np.ndarray, np.ndarray] | None = None) -> list[dict]:
    """The walls one unfolded photo shows, flattened. Each is `rgb` (linear light), `sure` (0 to 1), `top`, the height of its first row,
    `px`, and `path`, where each column stands (x, z)."""
    import cv2
    tiles = w.data.get("cliffs")
    if not tiles:
        return []
    c, land = u["camera"], u["land"]
    h, wd = land.shape
    H, W = image.shape[:2]
    P, N = (np.concatenate([t[k] for t in tiles]) for k in range(2))
    q, d = c.project(P)
    m = (d > 8) & (d < 700) & (q[:, 0] >= 0) & (q[:, 1] >= 0) & (q[:, 0] < wd - 1) & (q[:, 1] < h - 1) & (N[:, 1] < .7) & (((c.position - P) * N).sum(1) > 0)
    if m.sum() < 500:
        return []
    k = max(2, round(wd / 360))
    i, j = (q[m, 0] // k).astype(int), (q[m, 1] // k).astype(int)
    Z = np.full((h // k + 1, wd // k + 1), np.inf)
    np.minimum.at(Z, (j, i), d[m])
    front = land[::k, ::k][:Z.shape[0], :Z.shape[1]]
    front = np.pad(front, ((0, Z.shape[0] - front.shape[0]), (0, Z.shape[1] - front.shape[1])), mode="edge")
    on = np.isfinite(Z) & (front * np.where(np.isfinite(Z), Z, 0) < 1.2)  # not a wall behind a hill
    gap, at = ndimage.distance_transform_edt(~on, return_indices=True)
    Z = Z[tuple(at)]
    ok = ndimage.binary_erosion(gap <= 2, iterations=1, border_value=1)
    lin = (image.astype(np.float32) / 255) ** 2.2
    clear = ~cv2.resize(ndimage.binary_dilation(u["above"], iterations=2).astype(np.uint8), (W, H), interpolation=cv2.INTER_NEAREST).astype(bool)
    if people is not None:
        clear &= cv2.resize(people.astype(np.float32), (W, H)) < .1
    if named is not None:  # what each pixel shows and how sure that is (parts.kinds)
        other = np.isin(named[0], (parts.SKY, parts.WATER, parts.HOUSE, parts.SAND, parts.ROAD, parts.PERSON, parts.CAR)) | np.isin(named[0], (parts.TREE, parts.BUSH, parts.GRASS)) & (named[1] > .6)
        clear &= ~ndimage.binary_dilation(other, iterations=max(2, W // 400))
    # columns of the picture that see one wall
    runs, now, last = [], [], None
    for x in range(Z.shape[1]):
        col = ok[:, x]
        z = float(np.median(Z[col, x])) if col.sum() >= 5 else None
        if z is None or last is not None and abs(z / last - 1) > .09:
            runs.append(now)
            now = []
        if z is not None:
            now.append(x)
        last = z
    runs.append(now)
    out = []
    fine = c.focal if hasattr(c, "focal") else h / 2 / math.tan(math.radians(c.vfov) / 2)
    for run in runs:
        if len(run) < 8:
            continue
        path, high = [], []
        for x in run:
            r = np.flatnonzero(ok[:, x])
            ray = c.rays(np.column_stack([np.full(len(r), (x + .5) * k), (r + .5) * k]))
            p = c.position + ray * (Z[r, x] / (ray @ -c.rotation()[:, 2]))[:, None]
            path.append(np.median(p[:, [0, 2]], 0))
            high.append((p[:, 1].min(), p[:, 1].max()))
        s_ = max(1.0, 6 / k)
        path = ndimage.gaussian_filter1d(np.array(path), s_, axis=0, mode="nearest")
        s = np.r_[0, np.cumsum(np.hypot(*np.diff(path, axis=0).T))]
        if s[-1] < 12:
            continue
        S = np.arange(0, s[-1], PX)
        way = np.stack([np.interp(S, s, path[:, a]) for a in (0, 1)], 1)
        lo, top = float(np.percentile([a for a, _ in high], 5)), math.ceil(np.percentile([b for _, b in high], 95) / PX) * PX
        Y = top - (np.arange(int((top - lo) / PX)) + .5) * PX
        if len(Y) < 40:
            continue
        at = np.stack([np.broadcast_to(way[:, 0], (len(Y), len(S))), np.broadcast_to(Y[:, None], (len(Y), len(S))), np.broadcast_to(way[:, 1], (len(Y), len(S)))], -1)
        q, d = c.project(at.reshape(-1, 3))
        X, R = (q[:, 0] * W / wd - .5).reshape(at.shape[:2]).astype(np.float32), (q[:, 1] * H / h - .5).reshape(at.shape[:2]).astype(np.float32)
        rgb = cv2.remap(lin, X, R, cv2.INTER_CUBIC, borderMode=cv2.BORDER_REPLICATE).clip(1e-3, 1)
        good = (cv2.remap(clear.astype(np.float32), X, R, cv2.INTER_LINEAR) > .9) & (X > 1) & (R > 1) & (X < W - 2) & (R < H - 2)
        good &= cv2.remap(ok.astype(np.float32), (X + .5) * wd / W / k - .5, (R + .5) * h / H / k - .5, cv2.INTER_LINEAR) > .5
        d = d.reshape(at.shape[:2])
        # how many metres a pixel of the photo covers, along the wall and up it
        e = np.gradient(way, PX, axis=0)
        see = way - c.position[[0, 2]]
        across = np.abs(e[:, 0] * see[:, 1] - e[:, 1] * see[:, 0]) / np.maximum(np.hypot(*see.T) * np.hypot(*e.T), 1e-6)
        size = d / (fine * H / h) / np.maximum(across, .05)[None]
        sure = good * np.clip(1.6 - size / .3, 0, 1)
        out.append(dict(rgb=rgb, sure=sure.astype(np.float32), top=top, px=PX, path=way))
    return out


def read(file, frame, sea: float = 0.0) -> dict:
    """A wall that was matched across photographs, along a line (`path_east_m`...) or round a stack (`radius` by `bearing`): its
    reflectance, what of it is rock, how far its beds stand out, and where in the world of `frame`, whose origin lies `sea` metres over
    the sea, it stands: `path`, which way that faces, and how far before that each point is."""
    import cv2
    z = np.load(file, allow_pickle=False)
    cell, up = float(z["cell"]), lambda k: z[k][::-1].astype(np.float32)
    X, Y = frame.xz(*z["origin"][:2])
    sure = up("sure") / 255
    if "radius" in z:
        b = np.radians(z["bearing"])
        face = np.column_stack([np.sin(b), -np.cos(b)])
        far = np.where(sure > .2, up("radius"), np.nan)
        n = np.isfinite(far).sum(0) * cell > 4
        if n.sum() < 20:
            raise ValueError(f"{file} shows no wall")
        at = np.flatnonzero(n)
        a, e = at[0], at[-1] + 1
        R = np.interp(np.arange(len(b)), at, np.nanmedian(far[:, at], 0))
        R = ndimage.gaussian_filter1d(R, 1.5 / max(float(np.median(R)) * abs(b[1] - b[0]), 1e-3), mode="nearest")
        path = np.array([X + float(z["east_m"]), Y + float(z["south_m"])]) + face * R[:, None]
        stands = far - R
        about = dict(x=X + float(z["east_m"]), z=Y + float(z["south_m"]), far=far, bearing=b, y=float(z["y0"]) + (len(far) - .5 - np.arange(len(far))) * cell - sea, top=float(z["top_m"]) - sea)
    else:
        face, path = np.column_stack([z["normal_east"], z["normal_south"]]), np.column_stack([X + z["path_east_m"], Y + z["path_south_m"]])
        stands, a, e, about = up("offset"), 0, len(path), None
    # one size of pixel for all
    along = np.r_[0, np.cumsum(np.hypot(*np.diff(path[a:e], axis=0).T))]
    col = np.interp(np.arange(PX / 2, along[-1], PX), along, np.arange(a, e))
    H = int(len(sure) * cell / PX)
    row = (np.arange(H) + .5) * PX / cell - .5
    u, v = np.meshgrid(col.astype(np.float32), row.astype(np.float32))
    known = np.isfinite(stands) & (sure > .2)
    get = lambda q, how=cv2.INTER_LINEAR: cv2.remap(q, u, v, how, borderMode=cv2.BORDER_REPLICATE)
    blur = max(PX / cell / 2 - .3, 0)
    rgb = np.nan_to_num(up("reflectance"), nan=0, posinf=0).clip(1e-3, .95)
    rgb = get(ndimage.gaussian_filter(rgb, (blur, blur, 0)) if blur > .2 else rgb)
    f, stood = get(known.astype(np.float32)), get(np.where(known, stands, 0).astype(np.float32))
    sure, plant = get(sure), get(z["plant"][::-1].astype(np.float32)) > .5
    known = f > .95
    stands = np.where(known, stood, np.nan)
    line = lambda q: np.stack([np.interp(col, np.arange(len(q)), q[:, k]) for k in range(2)], 1)
    # the wall's own bends belong to its place; its ledges are in the picture of the stone. What runs straight up all of it is neither: a
    # bend in the line it was measured from. And matching holds a bed to a few centimetres, but not each point of it: that is read off the light (carve).
    out, f = np.where(known, stood, 0), known.astype(np.float32)
    for q in (1.8 / PX, (4 / PX, .5 / PX)):
        out = np.where(known, out - ndimage.gaussian_filter(out, q) / np.maximum(ndimage.gaussian_filter(f, q), 1e-3), 0)
        out = out.clip(-.8, .8)
    out *= np.clip(ndimage.distance_transform_edt(known) * PX / .4, 0, 1)
    out = .6 * ndimage.gaussian_filter(out, (.12 / PX, .7 / PX))
    if "error_m" in z and float(np.median(z["error_m"])) > .15:
        out *= 0  # too far off for a ledge: the light says more
    k = max(1, round(.15 / PX))
    ok = (sure > .3) & (rgb.max(-1) > .01) & ~ndimage.binary_dilation(ndimage.binary_opening(plant, iterations=k), iterations=k)
    L = np.log(rgb @ LUMA)
    ok &= ndimage.gaussian_filter((L - _rows(L, ok)[:, None] > .5).astype(np.float32), 3) < .3  # sand, foam or sky at its edges
    return dict(rgb=rgb.astype(np.float16), sure=sure.astype(np.float16), bare=ok, out=out.astype(np.float16), px=PX, top=float(z["y0"]) + len(z["sure"]) * cell - sea, path=line(path), face=line(face), stands=stands.astype(np.float16), true=True, about=about)


def bare(sheet: dict) -> np.ndarray:
    """Which of a flattened wall is stone: not what grows on it, not a hole in it, not the sky over it."""
    c, ok = sheet["rgb"].astype(np.float32), sheet["sure"] > .25
    L = c @ LUMA
    ok &= ~((c[..., 1] > c[..., 0] * 1.03) & (c[..., 1] > c[..., 2] * 1.12)) & (L > .005) & (c.min(-1) < .93)
    if ok.sum() < 100:
        return ok
    row = _rows(L, ok)
    dark = ndimage.gaussian_filter((L < .34 * row[:, None]).astype(np.float32), .5 / sheet["px"]) > .45
    ok &= ~dark
    k = max(1, round(.2 / sheet["px"]))
    bad = ndimage.binary_dilation(ndimage.binary_opening(~ok, iterations=k), iterations=2 * k)
    return ~bad


def _rows(a: np.ndarray, ok: np.ndarray) -> np.ndarray:
    """The middle value of every row, by what is known of it, carried over rows that nobody saw."""
    n = ok.sum(1)
    if not (n > 20).any():
        return np.full(len(a), float(np.median(a)))
    v = np.array([np.median(a[i][ok[i]]) if n[i] > 20 else np.nan for i in range(len(a))])
    at = np.flatnonzero(np.isfinite(v))
    return ndimage.gaussian_filter1d(np.interp(np.arange(len(a)), at, v[at]), 5, mode="nearest")


def even(sheet: dict, ok: np.ndarray, much: float = .85) -> np.ndarray:
    """Its colours in logarithms, with the light that changes along the wall taken out and what changes from bed to bed left in."""
    lg = np.log(np.maximum(sheet["rgb"].astype(np.float32), .003))
    f, s = ok.astype(np.float32), (1.8 / sheet["px"], 8 / sheet["px"])
    under = np.maximum(ndimage.gaussian_filter(f, s), 1e-3)
    slow = np.stack([ndimage.gaussian_filter(lg[..., k] * f, s) / under for k in range(3)], -1)
    row = np.stack([_rows(slow[..., k], ok) for k in range(3)], -1)
    lg = lg - much * (slow - row[:, None])
    if not sheet.get("true"):  # the foot of a wall stands in more shade than its top, and a photo's edit pulls colours apart: beds differ by less than it shows
        broad = ndimage.gaussian_filter1d(row, 2 / sheet["px"], axis=0, mode="nearest")
        off = broad - np.median(broad, 0)
        light = (off @ LUMA)[:, None]
        lg = lg - (.75 * light + .5 * (off - light))[:, None].astype(np.float32)
    return lg


# --------------------------------------------------------------------------------------------------- and along the coast

def _seam(e: np.ndarray) -> np.ndarray:
    """The column, row by row, of the least costly way down."""
    c = e.astype(np.float64)
    for i in range(1, len(c)):
        a = np.pad(c[i - 1], 1, constant_values=1e18)
        c[i] += np.minimum(np.minimum(a[:-2], a[1:-1]), a[2:])
    k = int(c[-1].argmin())
    out = [k]
    for i in range(len(c) - 2, -1, -1):
        lo = max(k - 1, 0)
        k = lo + int(c[i, lo:k + 2].argmin())
        out.append(k)
    return np.array(out[::-1])


def relay(src: np.ndarray, ok: np.ndarray, wide: int, side: int = 300, lap: int = 80, seed: int = 0, slip: int = 6, fixed=None) -> np.ndarray:
    """`wide` columns of new wall, which run on from the last into the first, out of the pieces of `src` that are `ok`. A piece may move along
    the wall as far as it likes and up or down it by `slip` pixels at most. `fixed` is wall that already stands, and where: the rest is fitted to it."""
    rng = np.random.default_rng(seed)
    src, ok = np.concatenate([src, src[:, ::-1]], 1), np.concatenate([ok, ok[:, ::-1]], 1)  # stone is as likely the other way round
    H, W, K = src.shape  # what comes after the three colours only goes along
    side = min(side, H, W // 4) // 2 * 2
    lap = min(lap, side // 3)
    step, p = side - lap, side // 2
    low = src[::2, ::2, :3]
    n = low.shape[1] + p
    n = fft.next_fast_len(n, real=True)
    F1, F2 = fft.rfft(low, n, axis=1, workers=-1), fft.rfft((low**2).sum(-1), n, axis=1, workers=-1)
    bad = np.pad((~ok).astype(np.int64), ((1, 0), (1, 0))).cumsum(0).cumsum(1)
    out, done, used = np.zeros((H, wide + lap, K), np.float32), np.zeros((H, wide + lap), bool), np.zeros(W)
    hold = np.zeros((H, wide + lap), np.float32)
    if fixed is not None:
        ring = lambda q: np.concatenate([q, q[:, :lap]], 1)
        out, done = ring(fixed[0]).astype(np.float32), ring(fixed[1])
        rag = sum(ndimage.gaussian_filter(rng.standard_normal((H, wide)), q, mode="wrap") * q * k for q, k in ((3, 14), (10, 30), (30, 50)))  # rock does not end in a straight line
        deep = ndimage.distance_transform_edt(np.pad(fixed[1], ((60, 60), (0, 0)), mode="edge"))[60:-60]
        hold = ring(np.clip((deep + np.minimum(rag, 0)) / 10, 0, 1) * (deep > 0)).astype(np.float32)
    old, xs = out.copy(), np.arange(0, W - side, 2)
    rows = [*range(0, H - side, step), H - side]
    last: dict = {}
    for x in range(0, wide, step):
        w = min(side, wide + lap - x)
        for y in rows:
            pat, dn = np.zeros((side, side, K), np.float32), np.zeros((side, side), bool)
            pat[:, :w], dn[:, :w] = out[y:y + side, x:x + w], done[y:y + side, x:x + w]
            if x + w > wide:  # what lies over the end lies over the beginning
                k = x + w - wide
                pat[:, w - k:w], dn[:, w - k:w] = out[y:y + side, :k], True
            m = dn[::2, ::2].astype(np.float32)
            worn = np.pad(used, (1, 0)).cumsum()
            t, much, best = pat[::2, ::2, :3] * m[..., None], m.sum(), []
            if much:
                fm, ft = np.conj(fft.rfft(m, n, axis=1)), np.conj(fft.rfft(t, n, axis=1))
            for dy in range(-slip, slip + 1, 2):
                r = y + dy
                if r < 0 or r + side > H:
                    continue
                holes = (bad[r + side, xs + side] - bad[r, xs + side] - bad[r + side, xs] + bad[r, xs]) / side**2
                e = np.zeros(len(xs))
                if much:
                    q = r // 2
                    a = fft.irfft((F2[q:q + p] * fm).sum(0), n)
                    b = fft.irfft((F1[q:q + p] * ft).sum((0, 2)), n)
                    e = ((a - 2 * b)[xs // 2] + (t**2).sum()) / much / 3
                if near := [last[q] for q in (y, y - step) if q in last]:  # but not next to itself, or it looks folded
                    twin = np.min([np.abs(W - side - q - xs) for q in near], 0)
                    e = e + .3 * np.clip(1.5 - twin / side, 0, 1)
                e = e + 1.2 * holes + .02 * (worn[xs + side] - worn[xs]) / side + .001 * abs(dy)
                best += [(float(e[k]), r, int(xs[k])) for k in np.argpartition(e, min(4, len(e) - 1))[:4]]
            best.sort()
            best = [b for b in best if b[0] < best[0][0] * 1.15 + .003][:5]
            _, r, k = best[rng.integers(len(best))]
            used[k:k + side] += 1
            last[y] = k
            new, take = src[r:r + side, k:k + side], np.ones((side, side), bool)
            far = ((new - pat)[..., :3] ** 2).sum(-1)
            if hold[y:y + side, x:x + w].min() >= 1:
                continue
            if dn[:, 0].any() and x:
                take &= np.arange(side)[None] >= _seam(far[:, :lap])[:, None]
            if dn[0].any() and y:
                over = int(np.flatnonzero(dn[:, lap + 1:].any(1)).max(initial=1)) + 1
                take &= np.arange(side)[:, None] >= _seam(far[:min(over, side)].T)[None]
            if x + w > wide:
                k = x + w - wide
                take[:, w - k:w] &= np.arange(k)[None] <= _seam(far[:, w - k:w])[:, None]
            a = np.where(dn, ndimage.gaussian_filter((take | ~dn).astype(np.float32), .8), 1)[..., None]
            mix = pat * (1 - a) + new * a
            if fixed is not None:
                k = hold[y:y + side, x:x + w, None]
                mix[:, :w] = mix[:, :w] * (1 - k) + old[y:y + side, x:x + w] * k
            out[y:y + side, x:x + w], done[y:y + side, x:x + w] = mix[:, :w], True
            if x + w > wide:
                k = x + w - wide
                out[y:y + side, :k] = mix[:, w - k:w]
    return out[:, :wide]


def mend(src: np.ndarray, ok: np.ndarray, reach: int = 24) -> tuple[np.ndarray, np.ndarray]:
    """`src` with what is no stone in it covered by stone of the same height from elsewhere along the wall, chosen by
    how well its edges meet; and where it is sound now."""
    out, sound, W = src.copy(), ok.copy(), src.shape[1]
    lab, n = ndimage.label(~ok)
    for i, box in enumerate(ndimage.find_objects(lab)):
        if box is None:
            continue
        y0, y1, x0, x1 = max(box[0].start - reach, 0), min(box[0].stop + reach, len(src)), max(box[1].start - reach, 0), min(box[1].stop + reach, W)
        if x1 - x0 > W * .6:
            continue  # too much of the wall: the pieces around it will do
        hole = lab[y0:y1, x0:x1] == i + 1
        many = 60 if hole.sum() < 400 else 300
        near = ndimage.distance_transform_edt(~hole)
        ring = (near < reach / 2) & sound[y0:y1, x0:x1]
        if not ring.any():
            continue
        js, is_ = np.nonzero(ring)
        k = max(1, len(js) // many)
        js, is_ = js[::k], is_[::k]
        hj, hi = np.nonzero(hole)
        k = max(1, len(hj) // many)
        hj, hi = hj[::k], hi[::k]
        to = np.arange(-x0, W - x1 + 1, 3 if many > 60 else 11)
        to = to[np.abs(to) > (x1 - x0) // 3]
        if not len(to):
            continue
        cost = ((src[y0 + js[:, None], x0 + is_[:, None] + to] - src[y0 + js, x0 + is_][:, None])[..., :3] ** 2).mean((0, 2)) + 2 * (~ok[y0 + hj[:, None], x0 + hi[:, None] + to]).mean(0) + .5 * (~ok[y0 + js[:, None], x0 + is_[:, None] + to]).mean(0)
        t = int(to[cost.argmin()])
        a = np.clip(1.4 - near / (reach / 3), 0, 1)[..., None]
        a = np.where(ok[y0:y1, x0 + t:x1 + t][..., None], a, 0)
        out[y0:y1, x0:x1] = out[y0:y1, x0:x1] * (1 - a) + src[y0:y1, x0 + t:x1 + t] * a
        sound[y0:y1, x0:x1] |= a[..., 0] > .9
    return out, sound


def carve(lg: np.ndarray, px: float) -> np.ndarray:
    """Metres each point stands out of the wall, read off how dark it is: what lies back in a crack or under a ledge sees less of the sky."""
    L = lg[..., :3] @ LUMA
    broad = ndimage.gaussian_filter(L, 2.2 / px, mode=("nearest", "wrap"))
    line = np.clip(ndimage.gaussian_filter(L, .05 / px, mode=("nearest", "wrap")) - broad, -1.3, .5)
    thin = np.clip(L - ndimage.gaussian_filter(L, .35 / px, mode=("nearest", "wrap")), -.8, .4)
    return (.55 * np.minimum(line, 0) + .16 * np.maximum(line, 0) + .14 * thin).astype(np.float32)


def _stand(src: np.ndarray, fair: np.ndarray, sheets: list[dict], wide: int, down: list[int]):
    """What was photographed, put into the picture of the stone where the walls of the world will read it: a wall that was seen is itself,
    and only the others are made up of its pieces. Also how far the picture is slid along for each direction, so that as much as can be has room."""
    import cv2
    runs, x = [], 0
    most = max(fair[:, a:a + s["rgb"].shape[1]].sum() for a, s in zip(np.r_[0, np.cumsum([s["rgb"].shape[1] + 4 for s in sheets])], sheets))
    for s, y0 in zip(sheets, down):
        n = s["rgb"].shape[1]
        if s.get("path") is not None and n > 8 / PX and (s.get("true") or fair[:, x:x + n].sum() > .4 * most):
            e = np.gradient(ndimage.gaussian_filter1d(s["path"], 2 / PX, axis=0, mode="nearest"), axis=0)
            f = (np.arctan2(e[:, 1], e[:, 0]) % math.pi) / (math.pi / WAYS)
            for k in range(WAYS):
                lab, _ = ndimage.label(np.abs((f - k + WAYS / 2) % WAYS - WAYS / 2) < .66)
                for (b,) in ndimage.find_objects(lab):
                    if b.stop - b.start > 2.5 / PX and (n_ := int(fair[:, x + b.start:x + b.stop].sum())) * PX**2 > 25:
                        q = np.array([math.cos(k * math.pi / WAYS), math.sin(k * math.pi / WAYS)])
                        runs.append((n_, k, x, b, s["path"][b] @ q / PX, s["face"] @ q / PX if s.get("stands") is not None else None, s.get("stands"), y0, n))
        x += n + 4
    A, on, slide = np.zeros((len(src), wide, src.shape[2]), np.float32), np.zeros((len(src), wide), bool), [k * 47.3 for k in range(WAYS)]
    edge = int(3 / PX)
    taken = np.zeros(wide, bool)
    for k in sorted(range(WAYS), key=lambda k: -sum(q[0] for q in runs if q[1] == k)):
        mine = sorted((q for q in runs if q[1] == k), key=lambda q: -q[0])
        if not mine:
            continue
        best = (0, None, [])
        for to in range(0, wide, int(1.6 / PX)):
            t, got, much = taken.copy(), [], 0
            for q in mine:
                c = np.arange(math.ceil(q[4].min()) - edge, math.floor(q[4].max()) + edge) + to
                if len(c) < wide * .6 and not t[c % wide].any():
                    t[c % wide] = True
                    got.append(q)
                    much += q[0]
            if much > best[0]:
                best = (much, to, got, t)
        if best[1] is None:
            continue
        taken, slide[k] = best[3], best[1] * PX
        for _, _, x, b, s, turn, stands, y0, wide_ in best[2]:
            o = np.argsort(s)
            to = np.arange(math.ceil(s.min()), math.floor(s.max()))
            at = b.start + np.interp(to, s[o], o)
            way = 1 if s[-1] > s[0] else -1
            V, U = np.mgrid[0:len(src), 0:len(to)].astype(np.float32)
            U = np.broadcast_to(at.astype(np.float32), V.shape).copy()
            if stands is not None:  # what stands before or behind the line is seen a little to the side of it
                d = np.zeros((len(src), stands.shape[1]), np.float32)
                stands = stands.astype(np.float32)
                known = np.isfinite(stands)
                f = ndimage.gaussian_filter(known.astype(np.float32), 20)
                full = np.where(f > .02, ndimage.gaussian_filter(np.where(known, stands, 0), 20) / np.maximum(f, .02), 0)
                m0, m1 = max(-y0, 0), min(len(stands), len(src) - y0)
                d[y0 + m0:y0 + m1] = full[m0:m1]
                c = np.rint(at).astype(int).clip(0, len(turn) - 1)
                U -= way * d[:, c] * turn[c]
            U = (U + x).clip(x, x + wide_ - 1)
            c = (to + best[1]) % wide
            for q in range(0, src.shape[2], 4):
                A[:, c, q:q + 4] = cv2.remap(src[..., q:q + 4], U, V, cv2.INTER_LINEAR)
            on[:, c] = cv2.remap(fair.astype(np.float32), U, V, cv2.INTER_LINEAR) > .99
    return ((A, on) if on.any() else None), slide


def hold(w, ident: str, u: dict | None, image: np.ndarray | None = None, people: np.ndarray | None = None, named=None) -> bool:
    """Take in what one photo shows of the walls. True if that changes the stone of the place."""
    walls = w.data.setdefault("walls", {})
    had = walls.pop(ident, None)
    if u is not None and not any(s.get("true") for one in walls.values() for s in one):  # walls matched across many photos know better
        got = [s for s in flatten(w, u, image, people, named) if bare(s).sum() * PX**2 > LEAST / 3]
        if got:
            walls[ident] = [{**s, "rgb": s["rgb"].astype(np.float16), "sure": s["sure"].astype(np.float16)} for s in got]
    if not had and ident not in walls:
        return False
    old = w.data.get("stone")
    return lay(w) is not None or old is not None


def bring(w, files) -> None:
    """Walls that were matched across many photos, each in a file of its own."""
    import json
    by = set()
    for f in files:
        w.data.setdefault("walls", {})[str(f)] = [read(f, w.frame, w.origin_elevation)]
        with np.load(f, allow_pickle=False) as z:
            for c in json.loads(str(z["credit"])) if "credit" in z else []:
                by.add(", ".join(str(c[k]) for k in ("author", "license") if c.get(k)))
    if by:
        w.note("photos of the cliffs", "surveyed", "", f"{len(files)} walls matched across photos by " + "; ".join(sorted(by)))


def lay(w, seed: int = 0) -> dict | None:
    """The stone for all of a place's cliffs, out of every wall that was photographed: `w.data["stone"]`."""
    sheets = [q for one in (w.data.get("walls") or {}).values() for q in one]
    w.data["stone"] = None
    got = []
    for s in sheets:
        ok = s["bare"] if "bare" in s else bare(s)
        if ok.sum() * s["px"] ** 2 > LEAST / 3:
            got.append((s, ok))
    if sum(ok.sum() * s["px"] ** 2 for s, ok in got) < LEAST:
        return None
    top, low = max(s["top"] for s, _ in got), min(s["top"] - len(s["rgb"]) * PX for s, _ in got)
    H = max(int(round((top - low) / PX)), 90)
    src, fair, down = [], [], []
    for s, ok in got:
        a, y = even(s, ok, .5 if s.get("true") else .85), int(round((top - s["top"]) / PX))
        a = np.dstack([a, s["out"] if s.get("out") is not None else carve(a, PX)])
        A, O = np.zeros((H, a.shape[1] + 4, 4), np.float32), np.zeros((H, a.shape[1] + 4), bool)
        n = min(len(a), H - y)
        down.append(y)
        A[y:y + n, :a.shape[1]], O[y:y + n, :a.shape[1]] = a[:n], ok[:n]
        src.append(A)
        fair.append(O)
    src, fair = np.concatenate(src, 1), np.concatenate(fair, 1)
    # the walls agree on what colour each bed is; the one seen best has the say
    ends = np.r_[0, np.cumsum([s["rgb"].shape[1] + 4 for s, _ in got])]
    rows = [np.stack([_rows(src[:, a:b, k], fair[:, a:b]) for k in range(3)], -1) for a, b in zip(ends, ends[1:])]
    seen = [fair[:, a:b].sum(1) * PX > 2 for a, b in zip(ends, ends[1:])]
    lead = int(np.argmax([ok.sum() for _, ok in got]))
    for i, (a, b) in enumerate(zip(ends, ends[1:])):
        both = (seen[i] & seen[lead]).astype(np.float64)
        if i != lead and both.sum() * PX > 5:
            d = [ndimage.gaussian_filter1d((rows[lead] - rows[i])[:, k] * both, 4 / PX) / np.maximum(ndimage.gaussian_filter1d(both, 4 / PX), 1e-9) for k in range(3)]
            at = np.flatnonzero(both)
            src[:, a:b, :3] += np.stack([np.interp(np.arange(H), at, q[at]) for q in d], -1)[:, None].astype(np.float32)
    mid = np.stack([_rows(src[..., k], fair) for k in range(3)], -1)
    known = np.flatnonzero(fair.sum(1) * PX > 4)  # beds of which a few metres were seen
    if len(known) < 60:
        return None
    y0, y1 = known[0], known[-1] + 1
    src, fair, top = src[y0:y1], fair[y0:y1], top - y0 * PX
    still, slide = _stand(src, fair, [s for s, _ in got], int(round(WIDE / PX)), [q - y0 for q in down])
    src = np.where(fair[..., None], src, np.column_stack([mid, 0 * mid[:, 0]])[y0:y1, None])
    src, fair = mend(src, fair)
    most = max(ok.sum() for _, ok in got)
    for (_, ok), a, b in zip(got, ends, ends[1:]):
        if ok.sum() < .4 * most:
            fair[:, a:b] = False  # good enough for where it stands, but no source for other walls
    keep = np.repeat([ok.sum() >= .4 * most for _, ok in got], np.diff(ends))
    new = relay(src[:, keep], fair[:, keep], int(round(WIDE / PX)), seed=seed, fixed=still)
    rgb, new, out = np.exp(new[..., :3]), new[..., :3], new[..., 3]
    # a camera sees a crack as dark long before it can measure how deep it goes
    out = out + .35 * np.minimum(carve(new, PX), .1)
    w.data["stone"] = dict(rgb=rgb, out=out, top=float(top), px=PX, slide=slide, true=bool(got[lead][0].get("true")), mean=np.exp(np.median(new.reshape(-1, 3), 0)))
    return w.data["stone"]


# ------------------------------------------------------------------------------------------------------- how it is read

def ways(nx: np.ndarray, nz: np.ndarray):
    """For walls facing (nx, nz): the two directions nearest to the way they run, and how much of the second."""
    f = (np.arctan2(nz, nx) + math.pi / 2) % math.pi / (math.pi / WAYS)
    a = np.floor(f).astype(int)
    t = f - a
    return a % WAYS, (a + 1) % WAYS, np.clip((t - .5) / .3 + .5, 0, 1)


def sample(stone: dict, a: np.ndarray, x, y, z, nx, nz) -> np.ndarray:
    """A picture of the stone, read at points of the world by walls that face (nx, nz). The viewer does the same (cliffs.ts)."""
    k0, k1, t = ways(nx, nz)
    H = a.shape[0]
    r = np.abs((stone["top"] - y) / stone["px"]) % (2 * H)  # over and under the beds that were seen, the same again the other way up
    r = np.clip(np.minimum(r, 2 * H - r) - .5, 0, H - 1)

    def one(k):
        q = k * math.pi / WAYS
        s = x * np.cos(q) + z * np.sin(q) + np.asarray(stone["slide"])[k]
        return ndimage.map_coordinates(a, [r, s / stone["px"] % a.shape[1]], order=1, mode="grid-wrap")
    return one(k0) * (1 - t) + one(k1) * t


def pack(w, out) -> dict | None:
    """The pictures the viewer dresses the cliffs in: colour, and a relief with its tilt along and up the wall and how deep it lies."""
    s = w.data.get("stone")
    if not s:
        return None
    from .bundle import srgb8
    h = ndimage.gaussian_filter(s["out"], .7, mode=("nearest", "wrap"))
    up, along = -np.gradient(h, s["px"], axis=0), np.gradient(np.pad(h, ((0, 0), (1, 1)), mode="wrap"), s["px"], axis=1)[:, 1:-1]
    n = np.stack([-along, -up, np.ones_like(h)], -1)
    n /= np.linalg.norm(n, axis=-1, keepdims=True)
    deep = np.clip(1 + s["out"] / .7, 0, 1)
    rel = (np.stack([n[..., 0] * .5 + .5, n[..., 1] * .5 + .5, deep], -1) * 255 + .5).astype(np.uint8)
    H, W = h.shape
    return dict(colour=out.image("c_stone", srgb8(s["rgb"]), 90), relief=out.image("c_stone_relief", rel, 90), top=round(s["top"], 2), high=round(H * s["px"], 2), wide=round(W * s["px"], 2), slide=[round(q, 2) for q in s["slide"]], mean=[round(float(v), 4) for v in s["mean"]])
