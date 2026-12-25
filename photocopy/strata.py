"""The rock of a place as photographs show it, laid along all of its cliffs.

A photo whose camera is known can be flattened onto the wall it shows: a picture of the face with a row for every height above the sea and a
column for every step along the wall. Rock is laid down in beds that hold their height for miles, so the same row is the same bed a kilometre
on. What was photographed is therefore re-laid sideways only, in pieces cut along the lines where they match, and every wall of the place is
the same stone: its own beds, cracks, stains and colours, in an arrangement of their own where nobody took a picture.

A wall matched across many photos comes as an .npz (`--wall`), rows by height with the lowest first, `cell` metres apart from `y0` over the sea,
columns along the wall: `reflectance` (linear, no light in it), `sure` (0 to 255), `plant` (bool), `origin` (latitude, longitude), `credit`
(a list in JSON: author, license), and either `path_east_m`, `path_south_m`, `normal_east`, `normal_south` by column with `offset`, metres before
that line, or for a stack `east_m`, `south_m`, `bearing` by column, `radius` and `top_m`. `error_m` says how far off a point may be, and `guess_behind`
that what nobody saw is filled with rock of the same beds and not left out."""

from __future__ import annotations

import math

import numpy as np
from scipy import fft
from . import nd as ndimage
from scipy.spatial import cKDTree

from . import panels, parts

PX = .05  # metres to a pixel of a flattened face at its finest; one seen from miles off has pixels 2, 4, 8... times as big
COLS = 4096  # pixels of wall before it repeats
WIDE = PX * COLS
FAR = .2  # metres to a pixel from which a wall is a mountainside: it leans, and its stains and corners matter more than its beds
WAYS = 8  # directions a wall can be looked at from, over half a turn
LUMA = np.array([.3, .6, .1], np.float32)
LEAST = 24000  # pixels of bare rock that a photo has to show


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
    green = np.zeros((H, W), np.float32)
    clear = ~cv2.resize(ndimage.binary_dilation(u["above"], iterations=2).astype(np.uint8), (W, H), interpolation=cv2.INTER_NEAREST).astype(bool)
    if people is not None:
        clear &= cv2.resize(people.astype(np.float32), (W, H)) < .1
    if named is not None:  # what each pixel shows and how sure that is (parts.kinds)
        other = np.isin(named[0], (parts.SKY, parts.WATER, parts.HOUSE, parts.SAND, parts.ROAD, parts.PERSON, parts.CAR)) | np.isin(named[0], (parts.TREE, parts.BUSH, parts.GRASS)) & (named[1] > .6)
        clear &= ~ndimage.binary_dilation(other, iterations=max(2, W // 400))
        green = (np.isin(named[0], (parts.TREE, parts.BUSH)) & (named[1] > .5)).astype(np.float32)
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
        face, stands = _relief(way, top, len(Y), P[m], c.position[[0, 2]])
        at = np.stack([way[:, 0] + face[:, 0] * stands, np.broadcast_to(Y[:, None], stands.shape), way[:, 1] + face[:, 1] * stands], -1)
        q, d = c.project(at.reshape(-1, 3))
        X, R = (q[:, 0] * W / wd - .5).reshape(at.shape[:2]).astype(np.float32), (q[:, 1] * H / h - .5).reshape(at.shape[:2]).astype(np.float32)
        rgb = cv2.remap(lin, X, R, cv2.INTER_CUBIC, borderMode=cv2.BORDER_REPLICATE).clip(1e-3, 1)
        good = (X > 1) & (R > 1) & (X < W - 2) & (R < H - 2)
        good &= cv2.remap(ok.astype(np.float32), (X + .5) * wd / W / k - .5, (R + .5) * h / H / k - .5, cv2.INTER_LINEAR) > .5
        d = d.reshape(at.shape[:2])
        good &= np.abs(d / cv2.remap(Z.astype(np.float32), (X + .5) * wd / W / k - .5, (R + .5) * h / H / k - .5, cv2.INTER_LINEAR, borderMode=cv2.BORDER_REPLICATE) - 1) < .12  # hidden behind a bulge
        # how many metres of the wall a pixel of the photo covers, the way it is drawn out most
        (a, b), (e, f) = (np.gradient(ndimage.gaussian_filter(q, 4, mode="nearest")) for q in (X, R))
        far, det = a * a + b * b + e * e + f * f, np.abs(a * f - b * e)
        size = PX / np.sqrt(np.maximum(far / 2 - np.sqrt(np.maximum(far * far / 4 - det * det, 0)), 1e-8))
        soft = ndimage.gaussian_filter(rgb, (4, 4, 0))  # leaves, by their name or their green
        # beside the stone's at that height: haze and shade turn all of a wall blue, its leaves no more than the rest
        usual = np.where(good[..., None], soft, np.nan)[:, ::4]
        some = good[:, ::4].sum(1) > 40
        hue = np.ones_like(soft)
        if some.any():
            usual = np.array([np.nanmedian(q, 0) if m else (np.nan,) * 3 for q, m in zip(usual, some)])
            hue = soft / np.maximum(ndimage.gaussian_filter1d(np.stack([np.interp(np.arange(len(some)), np.flatnonzero(some), usual[some, b]) for b in range(3)], 1), 1.5 / PX, axis=0), 1e-3)[:, None]
        told = cv2.remap(green, X, R, cv2.INTER_LINEAR) > .5
        bush = good & (hue[..., 1] > np.where(told, 1.03, 1.1) * hue[..., 0]) & (hue[..., 1] > np.where(told, .9, .97) * hue[..., 2]) & (hue @ LUMA < 1.15)
        bush = ndimage.binary_opening(bush, iterations=round(.4 / PX))  # and the black between them
        bush |= good & (_broad(bush.astype(np.float32), 1.5 / PX) > .3) & (soft @ LUMA < 1.5 * float(np.median(soft[bush] @ LUMA) if bush.any() else 0))
        good &= cv2.remap(clear.astype(np.float32), X, R, cv2.INTER_LINEAR) > .9
        sure = good * np.clip(1.6 - size / .45, 0, 1)
        out.append(dict(rgb=rgb, sure=sure.astype(np.float32), top=top, px=PX, path=way, face=face, stands=stands.astype(np.float16), bush=bush))
    return out


def _relief(way: np.ndarray, top: float, rows: int, P: np.ndarray, eye: np.ndarray, cell: float = .5) -> tuple[np.ndarray, np.ndarray]:
    """Which way a wall along `way` faces, and how far before that line it stands at every height, by the points `P` of it."""
    import cv2
    e = np.gradient(ndimage.gaussian_filter1d(way, 3 / PX, axis=0, mode="nearest"), axis=0)
    face = np.column_stack([e[:, 1], -e[:, 0]]) / np.maximum(np.hypot(*e.T), 1e-9)[:, None]
    if ((eye - way) * face).sum() < 0:
        face = -face
    n = round(cell / PX)
    d, j = cKDTree(way[::n]).query(P[:, [0, 2]], distance_upper_bound=12)
    i = np.floor((top - P[:, 1]) / cell).astype(int)
    H, W = rows // n + 1, len(way[::n])
    on = np.isfinite(d) & (i >= 0) & (i < H)
    j, i, p = j[on], i[on], P[on][:, [0, 2]]
    off = ((p - way[::n][j]) * face[::n][j]).sum(1)
    many = np.bincount(i * W + j, minlength=H * W).reshape(H, W).astype(np.float64)
    all_ = np.bincount(i * W + j, off, H * W).reshape(H, W)
    full, know = np.zeros((H, W)), np.zeros((H, W), bool)
    for q in (.8, 2, 5, 15, 60):
        f = ndimage.gaussian_filter(many, q, mode="nearest")
        now = ~know & (f > .05)
        full[now] = (ndimage.gaussian_filter(all_, q, mode="nearest") / np.maximum(f, 1e-9))[now]
        know |= now
    full = ndimage.gaussian_filter(full, .7, mode="nearest").astype(np.float32)
    u, v = np.meshgrid(np.arange(len(way), dtype=np.float32) / n, ((np.arange(rows) + .5) / n - .5).astype(np.float32))
    return face, cv2.remap(full, u, v, cv2.INTER_LINEAR, borderMode=cv2.BORDER_REPLICATE)


def mountains(w, u: dict, image: np.ndarray, people: np.ndarray | None = None, named: tuple[np.ndarray, np.ndarray] | None = None) -> list[dict]:
    """The great walls one unfolded photo shows from far off, flattened as in `flatten`. They lean and turn by more than a pixel, so each
    point of them is looked up where the survey has it: `stands`, metres before the line `path`, which looks out along `face`."""
    import cv2

    from . import cliffs
    tiles = w.data.get("cliffs")
    if not tiles:
        return []
    c, land = u["camera"], u["land"]
    h, wd = land.shape
    H, W = image.shape[:2]
    P, N = (np.concatenate([t[k] for t in tiles]) for k in range(2))
    q, d = c.project(P)
    m = (d > 500) & (d < 12000) & (q[:, 0] >= 0) & (q[:, 1] >= 0) & (q[:, 0] < wd - 1) & (q[:, 1] < h - 1) & (N[:, 1] < .75) & (((c.position - P) * N).sum(1) > 0)
    if m.sum() < 500:
        return []
    k = max(2, round(wd / 240))
    Z = np.full((h // k + 1, wd // k + 1), np.inf)
    np.minimum.at(Z, ((q[m, 1] // k).astype(int), (q[m, 0] // k).astype(int)), d[m])
    front = land[::k, ::k][:Z.shape[0], :Z.shape[1]]
    front = np.pad(front, ((0, Z.shape[0] - front.shape[0]), (0, Z.shape[1] - front.shape[1])), mode="edge")
    on = np.isfinite(Z) & (front * np.where(np.isfinite(Z), Z, 0) < 1.15)
    gap, at = ndimage.distance_transform_edt(~on, return_indices=True)
    Z, ok = Z[tuple(at)], gap <= 1.5
    broken = np.log(ndimage.maximum_filter(Z, 3) / ndimage.minimum_filter(Z, 3)) > .12
    lab, n = ndimage.label(ok & ~broken)
    clear = ~cv2.resize(ndimage.binary_dilation(u["above"], iterations=2).astype(np.uint8), (W, H), interpolation=cv2.INTER_NEAREST).astype(bool)
    if people is not None:
        clear &= cv2.resize(people.astype(np.float32), (W, H)) < .1
    if named is not None:
        other = np.isin(named[0], (parts.SKY, parts.WATER, parts.HOUSE, parts.SAND, parts.ROAD, parts.PERSON, parts.CAR)) | np.isin(named[0], (parts.TREE, parts.BUSH, parts.GRASS)) & (named[1] > .6)
        clear &= ~ndimage.binary_dilation(other, iterations=max(1, W // 800))
    lin = (image.astype(np.float32) / 255) ** 2.2
    fine = (c.focal if hasattr(c, "focal") else h / 2 / math.tan(math.radians(c.vfov) / 2)) * H / h
    g, ground = cliffs.grid(w, cliffs.WIDE), ndimage.gaussian_filter(cliffs.ground(w, cliffs.WIDE), 1)
    out = []
    for i in np.argsort(-np.bincount(lab.ravel())[1:])[:12] + 1:
        one = lab == i
        cols = np.flatnonzero(one.sum(0) >= 5)
        if len(cols) < 8:
            continue
        path, high, far = [], [], []
        for x in cols:
            r = np.flatnonzero(one[:, x])
            ray = c.rays(np.column_stack([np.full(len(r), (x + .5) * k), (r + .5) * k]))
            p = c.position + ray * (Z[r, x] / (ray @ -c.rotation()[:, 2]))[:, None]
            path.append(np.median(p[:, [0, 2]], 0))
            high.append((p[:, 1].min(), p[:, 1].max()))
            far.append(float(np.median(Z[r, x])))
        path = ndimage.gaussian_filter1d(ndimage.median_filter(np.array(path), (5, 1), mode="nearest"), 2.5, axis=0, mode="nearest")
        s = np.r_[0, np.cumsum(np.hypot(*np.diff(path, axis=0).T))]
        px = PX * 2 ** round(math.log2(max(.7 * float(np.median(far)) / fine, FAR) / PX))
        if s[-1] < 120 * px:
            continue
        S = np.arange(0, s[-1], px)
        way = np.stack([np.interp(S, s, path[:, a]) for a in (0, 1)], 1)
        e = np.gradient(way, axis=0)
        face = ndimage.gaussian_filter1d(np.column_stack([-e[:, 1], e[:, 0]]), 6, axis=0, mode="nearest")
        face /= np.maximum(np.hypot(*face.T), 1e-6)[:, None]
        if np.median((face * (c.position[[0, 2]] - way)).sum(1)) < 0:
            face = -face
        lo, top = float(np.percentile([a for a, _ in high], 3)), math.ceil(np.percentile([b for _, b in high], 98) / px) * px
        Y = top - (np.arange(int((top - lo) / px)) + .5) * px
        if len(Y) < 60:
            continue
        # where the survey has each height of each column: the first ground that is met coming in from outside
        t = np.arange(300, -300, -2 * g.cell)
        a = way[:, None] + face[:, None] * t[None, :, None]
        low = g.sample(ground, a[..., 0], a[..., 1])
        start = np.argmin(np.where(t[None] >= 0, low, np.inf), 1)
        low = np.maximum.accumulate(np.where(np.arange(len(t))[None] < start[:, None], -np.inf, low), 1)
        stands = np.full((len(Y), len(S)), np.nan, np.float32)
        for j in range(len(S)):
            n_ = np.searchsorted(low[j], Y)
            m = (n_ > start[j]) & (n_ < len(t))
            y1, y0 = low[j, n_[m]], low[j, n_[m] - 1]
            stands[m, j] = t[n_[m]] + 2 * g.cell * (y1 - Y[m]) / np.maximum(y1 - y0, 1e-3)
        known = np.isfinite(stands)
        o = np.nan_to_num(stands)
        at = np.stack([way[None, :, 0] + o * face[None, :, 0], np.broadcast_to(Y[:, None], o.shape), way[None, :, 1] + o * face[None, :, 1]], -1)
        q, d = c.project(at.reshape(-1, 3))
        X, R = (q[:, 0] * W / wd - .5).reshape(o.shape).astype(np.float32), (q[:, 1] * H / h - .5).reshape(o.shape).astype(np.float32)
        d = d.reshape(o.shape)
        rgb = cv2.remap(lin, X, R, cv2.INTER_CUBIC, borderMode=cv2.BORDER_REPLICATE).clip(1e-3, 1)
        good = known & (X > 1) & (R > 1) & (X < W - 2) & (R < H - 2) & (cv2.remap(clear.astype(np.float32), X, R, cv2.INTER_LINEAR) > .9)
        good &= np.abs(np.log(np.maximum(cv2.remap(Z.astype(np.float32), (X + .5) * wd / W / k - .5, (R + .5) * h / H / k - .5, cv2.INTER_LINEAR), 1e-3) / np.maximum(d, 1))) < .06
        see = at[..., [0, 2]] - c.position[[0, 2]]
        across = np.abs((see * face[None]).sum(-1)) / np.maximum(np.hypot(see[..., 0], see[..., 1]), 1e-6)
        # a shelf, or a corner that is turned away, would be smeared over the wall
        flat = ndimage.gaussian_filter(o, 2)
        good &= ndimage.maximum_filter((np.abs(np.gradient(flat, px, axis=0)) > 2.2) | (np.abs(np.gradient(flat, px, axis=1)) > 2.5), 5) == 0
        sure = good * np.clip(1.5 - d / fine / np.maximum(across, .05) / (4 * px), 0, 1)
        out.append(dict(rgb=rgb, sure=sure.astype(np.float32), top=top, px=px, path=way, face=face, stands=stands))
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
    if "guess_behind" in z and bool(z["guess_behind"]):  # the side nobody saw, closed with rock of the same beds: better than the stone of the place
        sure = np.where(np.isfinite(up("radius" if "radius" in z else "offset")), np.maximum(sure, .34), sure)
    if "radius" in z:
        b = np.radians(z["bearing"])
        face = np.column_stack([np.sin(b), -np.cos(b)])
        far = np.where(sure > .2, up("radius"), np.nan)
        n = np.isfinite(far).sum(0) * cell > 4
        some = np.flatnonzero(np.isfinite(far).mean(1) > .3)
        crown = float(z["y0"]) + (len(far) - some[0]) * cell  # its highest row; the file may name a top that it does not reach
        if n.sum() < 20:
            raise ValueError(f"{file} shows no wall")
        at = np.flatnonzero(n)
        a, e = at[0], at[-1] + 1
        R = np.interp(np.arange(len(b)), at, np.nanmedian(far[:, at], 0))
        R = ndimage.gaussian_filter1d(R, 1.5 / max(float(np.median(R)) * abs(b[1] - b[0]), 1e-3), mode="nearest")
        path = np.array([X + float(z["east_m"]), Y + float(z["south_m"])]) + face * R[:, None]
        stands = far - R
        about = dict(x=X + float(z["east_m"]), z=Y + float(z["south_m"]), far=far, bearing=b, y=float(z["y0"]) + (len(far) - .5 - np.arange(len(far))) * cell - sea, top=min(float(z["top_m"]), crown + .6) - sea)
    else:
        face, path = np.column_stack([z["normal_east"], z["normal_south"]]), np.column_stack([X + z["path_east_m"], Y + z["path_south_m"]])
        stands, a, e, about = up("offset"), 0, len(path), None
    px = PX * 2 ** max(0, round(math.log2(cell / PX) - .6))
    along = np.r_[0, np.cumsum(np.hypot(*np.diff(path[a:e], axis=0).T))]
    col = np.interp(np.arange(px / 2, along[-1], px), along, np.arange(a, e))
    H = int(len(sure) * cell / px)
    row = (np.arange(H) + .5) * px / cell - .5
    u, v = np.meshgrid(col.astype(np.float32), row.astype(np.float32))
    known = np.isfinite(stands) & (sure > .2)
    get = lambda q, how=cv2.INTER_LINEAR: cv2.remap(q, u, v, how, borderMode=cv2.BORDER_REPLICATE)
    blur = max(px / cell / 2 - .3, 0)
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
        out = out.clip(-16 * px, 16 * px)
    out *= np.clip(ndimage.distance_transform_edt(known) * PX / .4, 0, 1)
    out = .6 * ndimage.gaussian_filter(out, (.12 / PX, .7 / PX))
    if "error_m" in z and float(np.nanmedian(z["error_m"])) > 3 * px:
        out *= 0  # too far off for a ledge: the light says more
    k = max(1, round(.15 / px))
    ok = (sure > .3) & (rgb.max(-1) > .01) & ~ndimage.binary_dilation(ndimage.binary_opening(plant, iterations=k), iterations=k)
    L = np.log(rgb @ LUMA)
    ok &= ndimage.gaussian_filter((L - _rows(L, ok)[:, None] > .5).astype(np.float32), 3) < .3  # sand, foam or sky at its edges
    if ok.any():  # the sea at its foot is bluer than any stone in it
        blue = rgb[..., 2] / np.maximum(rgb[..., 0], 1e-3)
        ok &= ndimage.gaussian_filter((blue > 2 * np.median(blue[ok])).astype(np.float32), 4) < .15
    seen = np.flatnonzero((known & (sure > .3)).sum(0) * px > 1)  # the ends of the line that nobody saw are only a burden
    cut = slice(max(seen[0] - 20, 0), seen[-1] + 20) if about is None and len(seen) else slice(None)
    one = dict(leaf=plant & known & (sure > .3), rgb=rgb.astype(np.float16), sure=sure.astype(np.float16), bare=ok, out=out.astype(np.float16), px=px, error=float(np.nanmedian(z["error_m"])) if "error_m" in z else .1, top=float(z["y0"]) + len(z["sure"]) * cell - sea, path=line(path), face=line(face), stands=stands.astype(np.float16), true=True, about=about)
    return one if about is not None else {k: v[:, cut] if k in ("leaf", "rgb", "sure", "bare", "out", "stands") else v[cut] if k in ("path", "face") else v for k, v in one.items()}


def bare(sheet: dict) -> np.ndarray:
    """Which of a flattened wall is stone: not what grows on it, not a hole in it, not the sky over it."""
    c, ok = sheet["rgb"].astype(np.float32), sheet["sure"] > .25
    if sheet["px"] >= FAR:
        c = ndimage.gaussian_filter(c, (2, 2, 0))  # green is woods there, and not the edge of a shadow
    L = c @ LUMA
    ok &= ~((c[..., 1] > c[..., 0] * 1.03) & (c[..., 1] > c[..., 2] * 1.12)) & (L > .005) & (c.min(-1) < .93)
    if ok.sum() < 100:
        return ok
    row = _rows(L, ok)
    if sheet["px"] >= FAR:  # what is dark there is a stain, or a corner a hundred metres deep
        return ndimage.binary_opening(ok, iterations=2)
    dark = ndimage.gaussian_filter((L < .34 * row[:, None]).astype(np.float32), .5 / PX) > .45
    ok &= ~dark
    k = max(1, round(.2 / PX))
    bad = ndimage.binary_dilation(ndimage.binary_opening(~ok, iterations=k), iterations=2 * k)
    return ~bad


def _broad(a: np.ndarray, s) -> np.ndarray:
    """A wide blur, worked out small: nobody can tell, and it takes a hundredth of the time."""
    import cv2
    s = np.broadcast_to(s, 2)
    k = [max(1, int(q / 5)) for q in s]
    if max(k) == 1:
        return ndimage.gaussian_filter(a, s)
    H, W = a.shape
    full = np.pad(a, ((0, -H % k[0]), (0, -W % k[1])), mode="edge")
    small = full.reshape(full.shape[0] // k[0], k[0], full.shape[1] // k[1], k[1]).mean((1, 3))
    small = ndimage.gaussian_filter(small, [math.sqrt(max((q / j) ** 2 - .25, .01)) for q, j in zip(s, k)])
    return cv2.resize(small.astype(np.float32), full.shape[::-1], interpolation=cv2.INTER_LINEAR)[:H, :W]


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
    lg, say = _even(sheet, ok, much), sheet.get("say", 1.0)
    if say < 1 and ok.any():
        off = lg - np.median(lg[ok], 0)
        lg = lg - (1 - say) * (off - (off @ LUMA)[..., None]).astype(np.float32)
    return lg


def _even(sheet: dict, ok: np.ndarray, much: float) -> np.ndarray:
    lg = np.log(np.maximum(sheet["rgb"].astype(np.float32), .003))
    if sheet["px"] >= FAR and not sheet.get("true"):
        return _alike(lg, ok, sheet["face"])
    f, s = ok.astype(np.float32), (1.8 / PX, 8 / PX)
    under = np.maximum(_broad(f, s), 1e-3)
    slow = np.stack([_broad(lg[..., k] * f, s) / under for k in range(3)], -1)
    row = np.stack([_rows(slow[..., k], ok) for k in range(3)], -1)
    lg = lg - much * (slow - row[:, None])
    if not sheet.get("true"):  # the foot of a wall stands in more shade than its top, and a photo's edit pulls colours apart: beds differ by less than it shows
        broad = ndimage.gaussian_filter1d(row, 2 / PX, axis=0, mode="nearest")
        off = broad - np.median(broad, 0)
        light = (off @ LUMA)[:, None]
        lg = lg - (.75 * light + .5 * (off - light))[:, None].astype(np.float32)
        bed = np.stack([_rows(lg[..., k], ok) for k in range(3)], -1)[:, None].astype(np.float32)
        lg = bed + .7 * (lg - bed)  # and half of what is dark in it is only a hollow in the shade
    return lg


def _alike(lg: np.ndarray, ok: np.ndarray, face: np.ndarray) -> np.ndarray:
    """A mountainside in logarithms, with the light taken out of it: how bright a side of it is that looks one way is the sun's doing, and
    a stain a hundred metres wide is the mountain's own."""
    way, n = np.arctan2(face[:, 1], face[:, 0]), 16
    f = way / (2 * math.pi / n) % n
    mid, much = np.zeros((n, 3)), np.zeros(n)
    for k in range(n):
        near = np.abs((f - k + n / 2) % n - n / 2) < 1
        m = ok[:, near]
        if m.sum() > 800:
            mid[k], much[k] = np.median(lg[:, near][m], 0), m.sum()
    if much.any():
        all_ = np.median(lg[ok], 0)
        w = ndimage.gaussian_filter1d(much, .6, mode="wrap")
        mid = ndimage.gaussian_filter1d((mid - all_) * much[:, None], .6, axis=0, mode="wrap") / np.maximum(w, 1e-9)[:, None]
        mid[w < 400] = 0
        k = f.astype(int) % n
        t = (f - np.floor(f))[:, None]
        lg = lg - (mid[k] * (1 - t) + mid[(k + 1) % n] * t)[None].astype(np.float32)
    w = ok.astype(np.float32)
    slow = np.stack([_broad(lg[..., k] * w, 60) for k in range(3)], -1) / np.maximum(_broad(w, 60), 1e-3)[..., None]
    if not ok.any():
        return lg
    all_ = np.median(lg[ok], 0)
    off = lg - .3 * (slow - all_) - all_
    light = (off @ LUMA)[..., None]
    return (all_ + .75 * light + .4 * (off - light)).astype(np.float32)  # shade is darker and bluer than the stone in it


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


def _ragged(rng, shape) -> np.ndarray:
    """By how many pixels an edge strays: rock does not end in a straight line."""
    return sum(ndimage.gaussian_filter(rng.standard_normal(shape), q, mode="wrap") * q * k for q, k in ((3, 14), (10, 30), (30, 50)))


def relay(src: np.ndarray, ok: np.ndarray, wide: int, side: int = 300, lap: int = 80, seed: int = 0, slip: int | list = 6, fixed=None) -> np.ndarray:
    """`wide` columns of new wall, which run on from the last into the first, out of the pieces of `src` that are `ok`. A piece may move along
    the wall as far as it likes, and up or down it by `slip` pixels at most (or by one of those listed). `fixed` is wall that already stands, and where: the rest is fitted to it."""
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
        rag = _ragged(rng, (H, wide))
        deep = ndimage.distance_transform_edt(np.pad(fixed[1], ((60, 60), (0, 0)), mode="edge"))[60:-60]
        hold = ring(np.clip((deep + np.minimum(rag, 0)) / 10, 0, 1) * (deep > 0)).astype(np.float32)
    old, xs = out.copy(), np.arange(0, W - side, 2)
    rows = [*range(0, H - side, step), H - side]
    last: dict = {}
    for x in range(0, wide, step):
        w = min(side, wide + lap - x)
        if hold[:, x:x + w].min() >= 1:
            continue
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
            for dy in range(-slip, slip + 1, 2) if isinstance(slip, int) else slip:
                r = y + dy
                if r < 0 or r + side > H:
                    continue
                holes = (bad[r + side, xs + side] - bad[r, xs + side] - bad[r + side, xs] + bad[r, xs]) / side**2
                e = np.zeros(len(xs))
                if much:
                    q = r // 2
                    a = fft.irfft(np.einsum("ij,ij->j", F2[q:q + p], fm), n)
                    b = fft.irfft(np.einsum("ijk,ijk->j", F1[q:q + p], ft), n)
                    e = ((a - 2 * b)[xs // 2] + (t**2).sum()) / much / 3
                if near := [last[q] for q in (y, y - step) if q in last]:  # but not next to itself, or it looks folded
                    twin = np.min([np.abs(W - side - q - xs) for q in near], 0)
                    e = e + .3 * np.clip(1.5 - twin / side, 0, 1)
                e = e + (1.2 if isinstance(slip, int) else 9) * holes + .02 * (worn[xs + side] - worn[xs]) / side + (.001 if isinstance(slip, int) else .00002) * abs(dy)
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
    small = (np.bincount(lab.ravel(), minlength=n + 1) < 80)[lab] & ~ok  # a speck takes the colour of what is round it
    if small.any():
        w = ok.astype(np.float32)
        under = ndimage.gaussian_filter(w, 3)
        for k in range(src.shape[2]):
            out[..., k][small] = (ndimage.gaussian_filter(src[..., k] * w, 3) / np.maximum(under, 1e-6))[small]
        small &= under > .02
        sound |= small
        lab[small] = 0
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


def _grain(src: np.ndarray, fair: np.ndarray, ends: np.ndarray) -> tuple[np.ndarray, np.ndarray]:
    """How much fine detail each of the walls shows, which lie side by side in `src`: some were seen from near by, some through haze. And
    the same for every point, as a share of what the sharpest of them shows of that bed."""
    L = src[..., :3] @ LUMA
    f = fair.astype(np.float32)
    low = ndimage.gaussian_filter(L * f, 3) / np.maximum(ndimage.gaussian_filter(f, 3), 1e-3)
    deep = ndimage.binary_erosion(fair, iterations=4)
    fine = np.minimum(np.abs(ndimage.gaussian_filter(L, .7) - low), .5) * deep
    all_ = np.array([float(fine[:, a:b][deep[:, a:b]].mean()) if deep[:, a:b].sum() > 500 else 0 for a, b in zip(ends, ends[1:])])
    here = _broad(fine, 20) / np.maximum(_broad(deep.astype(np.float32), 20), 1e-2)
    best = np.full(len(src), max(all_.max(), 1e-6))
    rows = [np.array([np.median(r[k]) if (k := d).sum() * PX > 8 else 0 for r, d in zip(here[:, a:b], deep[:, a:b])]) for a, b in zip(ends, ends[1:])]
    top = np.max(rows, 0)
    best = ndimage.gaussian_filter1d(np.where(top > 0, top, best), 1 / PX, mode="nearest")
    return all_, np.clip(here / best[:, None], 0, 1).astype(np.float32)


def _sharpen(new: np.ndarray, still, dull: np.ndarray, reach=(7, 14)) -> np.ndarray:
    """Walls that were seen, but not sharply, over the wall `new` that was made for them: their own stains, with the grain of the sharp one."""
    mode = ("nearest", "wrap")
    old, on = still[0], still[1] & (dull <= .6)
    deep = ndimage.distance_transform_edt(np.pad(on, 60, mode="wrap"))[60:-60, 60:-60]
    a = np.clip(deep / 24, 0, 1)[..., None].astype(np.float32)
    fine = np.stack([new[..., k] - ndimage.gaussian_filter(new[..., k], reach, mode=mode) for k in range(new.shape[2])], -1)
    return new * (1 - a) + (old + fine * np.sqrt(np.clip(1 - dull * dull, 0, 1))[..., None]) * a


def _stand(src: np.ndarray, fair: np.ndarray, sheets: list[dict], wide: int, down: list[int], clear: np.ndarray):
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
                lab, _ = ndimage.label(np.abs((f - k + WAYS / 2) % WAYS - WAYS / 2) < .9)
                for (b,) in ndimage.find_objects(lab):
                    if b.stop - b.start > 2.5 / PX and (n_ := int(fair[:, x + b.start:x + b.stop].sum())) > 10000:
                        q = np.array([math.cos(k * math.pi / WAYS), math.sin(k * math.pi / WAYS)])
                        runs.append((n_, k, x, b, s["path"][b] @ q / s["px"], s["face"] @ q / s["px"] if s.get("stands") is not None else None, s.get("stands"), y0, n, float(np.median(clear[:, x:x + n][fair[:, x:x + n]])) + (not s.get("true")), s["path"][b]))
        x += n + 4
    A, on, dull, slide = np.zeros((len(src), wide, src.shape[2]), np.float32), np.zeros((len(src), wide), bool), np.zeros((len(src), wide), np.float32), [k * 946 * sheets[0]["px"] for k in range(WAYS)]
    edge, rag = int(3 / PX), _ragged(np.random.default_rng(1), (len(src), wide))
    taken = np.zeros(wide, bool)
    for k in sorted(range(WAYS), key=lambda k: -sum(q[0] for q in runs if q[1] == k)):
        mine = []  # what several photos show of one wall is one thing
        for q in sorted((q for q in runs if q[1] == k), key=lambda q: -q[0]):
            for g in mine:
                if any(np.median(cKDTree(o[10][::20]).query(q[10][::20])[0]) < 5 for o in g):
                    g.append(q)
                    break
            else:
                mine.append([q])
        if not mine:
            continue
        best = (0, None, [])
        for to in range(0, wide, int(1.6 / PX)):
            t, got, much = taken.copy(), [], 0
            for g in mine:
                c = np.unique(np.concatenate([np.arange(math.ceil(q[4].min()) - edge, math.floor(q[4].max()) + edge) for q in g])) + to
                if len(c) < wide * .6 and not t[c % wide].any():
                    t[c % wide] = True
                    got += sorted(g, key=lambda q: q[9])  # the sharpest on top
                    much += max(q[0] for q in g)
            if much > best[0]:
                best = (much, to, got, t)
        if best[1] is None:
            continue
        taken, slide[k] = best[3], best[1] * sheets[0]["px"]
        for _, _, x, b, s, turn, stands, y0, wide_, rank, _ in best[2]:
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
            new = np.concatenate([cv2.remap(src[..., q:q + 4], U, V, cv2.INTER_LINEAR).reshape(*U.shape, -1) for q in range(0, src.shape[2], 4)], -1)
            here = cv2.remap(fair.astype(np.float32), U, V, cv2.INTER_LINEAR) > .99
            had = on[:, c]
            deep = ndimage.distance_transform_edt(np.pad(here, 1))[1:-1, 1:-1]
            if had.any():  # the two pass into one another: their shades slowly, their grain along a ragged edge
                f = had & here
                low = np.stack([_broad(np.where(f, A[:, c, q] - new[..., q], 0), 20) / np.maximum(_broad(f.astype(np.float32), 20), 1e-3) for q in range(3)], -1)
                new[..., :3] += low * np.clip(1 - deep / 90, 0, 1)[..., None]
                deep = deep + np.minimum(rag[:, c], 0)
            sharp = cv2.remap(clear, U, V, cv2.INTER_LINEAR)
            # of two that saw it the clearer one shows, unless one is the picture somebody stands in; never both at once
            better = np.clip((sharp / np.maximum(dull[:, c], .05) - (.4 if rank >= 1 else 1)) / .1 + .5, 0, 1)
            a = np.where(had, np.clip(deep / 16, 0, 1) * better, here).astype(np.float32)
            A[:, c] = A[:, c] * (1 - a[..., None]) + new * a[..., None]
            dull[:, c] = np.where(had, dull[:, c] * (1 - a) + sharp * a, np.where(here, sharp, 0))
            on[:, c] = had | here
    return ((A, on) if on.any() else None), slide, dull


def hold(w, ident: str, u: dict | None, image: np.ndarray | None = None, people: np.ndarray | None = None, named=None, high: float | None = None) -> bool:
    """Take in what one photo shows of the walls. True if that changes the stone of the place. `high` is how high the sun stood, in degrees."""
    walls = w.data.setdefault("walls", {})
    had = walls.pop(ident, None)
    if u is not None:
        got = flatten(w, u, image, people, named)
        if not any(s.get("true") for one in walls.values() for s in one):  # far off, walls matched across many photos know better
            got += mountains(w, u, image, people, named)
        got = [s for s in got if bare(s).sum() > LEAST / 3]
        if got:
            # with the sun on the horizon one ledge is pink and the next one blue, and neither is so by day
            say = 1.0 if high is None else float(np.clip((high - 4) / 22, .12, 1))
            walls[ident] = [{**s, "say": say, "rgb": s["rgb"].astype(np.float16), "sure": s["sure"].astype(np.float16)} for s in got]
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
        if ok.sum() > LEAST / 3:
            got.append((s, ok))
    if not got:
        return None
    seen = {q: sum(ok.sum() * (1 + bool(s.get("true"))) for s, ok in got if s["px"] == q) for q in {s["px"] for s, _ in got}}
    px = max(seen, key=seen.get)  # one size of pixel for all: what most of it was seen at
    got = [(s, ok) for s, ok in got if s["px"] == px]
    if sum(ok.sum() for _, ok in got) < LEAST:
        return None
    top, low = max(s["top"] for s, _ in got), min(s["top"] - len(s["rgb"]) * px for s, _ in got)
    H = max(int(round((top - low) / px)), 90)
    src, fair, down, leaf = [], [], [], []
    for s, ok in got:
        a, y = even(s, ok, .5 if s.get("true") else .85), int(round((top - s["top"]) / px))
        a = np.dstack([a, s["out"] if s.get("out") is not None else np.zeros(a.shape[:2], np.float32)])
        A, O = np.zeros((H, a.shape[1] + 4, 4), np.float32), np.zeros((H, a.shape[1] + 4), bool)
        n = min(len(a), H - y)
        down.append(y)
        leaf.append(np.zeros_like(O))
        own = s.get("leaf")
        if own is None and px < FAR:  # what one photo shows that is no bare rock, a dark cleft or what grows in it, belongs to that place alone
            own = ndimage.binary_opening((s["sure"] > .4) & ~ok, iterations=3)
            c = s["rgb"].astype(np.float32)
            L = np.log(np.maximum(c @ LUMA, .003))  # but a dark blur that is not even green is only shade on something else
            fine = _broad(np.abs(ndimage.gaussian_filter(L, .7) - ndimage.gaussian_filter(L, 3)), 10)
            green = _broad((c[..., 1] > c[..., 0]).astype(np.float32), 10)
            blur = ndimage.binary_opening((fine < .4 * np.median(fine[ok])) & (green < .6), iterations=round(1 / PX))
            own &= ~ndimage.binary_dilation(blur, iterations=round(.5 / PX))
        if own is not None:
            leaf[-1][y:y + n, :a.shape[1]] = own[:n]
        A[y:y + n, :a.shape[1]], O[y:y + n, :a.shape[1]] = a[:n], ok[:n]
        src.append(A)
        fair.append(O)
    src, fair, leaf = (np.concatenate(q, 1) for q in (src, fair, leaf))
    # the walls agree on what colour each bed is; the one seen best has the say
    ends = np.r_[0, np.cumsum([s["rgb"].shape[1] + 4 for s, _ in got])]
    rows = [np.stack([_rows(src[:, a:b, k], fair[:, a:b]) for k in range(3)], -1) for a, b in zip(ends, ends[1:])]
    seen = [fair[:, a:b].sum(1) * PX > 2 for a, b in zip(ends, ends[1:])]
    lead = int(np.argmax([ok.sum() * (1 if s.get("true") else 1e-3) for s, ok in got]))
    own = src.copy()  # (a wall matched across many photos knows its own beds, and wears them where it stands)
    for i, (a, b) in enumerate(zip(ends, ends[1:])):
        both = (seen[i] & seen[lead]).astype(np.float64)
        if i != lead and both.sum() * PX > 5:
            d = [ndimage.gaussian_filter1d((rows[lead] - rows[i])[:, k] * both, 4 / PX) / np.maximum(ndimage.gaussian_filter1d(both, 4 / PX), 1e-9) for k in range(3)]
            at = np.flatnonzero(both)
            src[:, a:b, :3] += np.stack([np.interp(np.arange(H), at, q[at]) for q in d], -1)[:, None].astype(np.float32)
            if not got[i][0].get("true"):
                own[:, a:b] = src[:, a:b]
    mid = np.stack([_rows(src[..., k], fair) for k in range(3)], -1)
    known = np.flatnonzero(fair.sum(1) * PX > 4)  # beds of which a few metres were seen
    if len(known) < 60:
        return None
    y0, y1 = known[0], known[-1] + 1
    src, own, fair, leaf, top = src[y0:y1], own[y0:y1], fair[y0:y1], leaf[y0:y1], top - y0 * px
    grain, clear = _grain(src, fair, ends)
    size = np.array([ok.sum() for _, ok in got])
    grain = np.where(size >= .15 * size.max(), grain, 0)  # a rock in the surf, half of it foam, has nothing to say for the cliffs
    crisp = grain > .6 * max(grain)
    far, still, slide = px >= FAR, None, [k * 946 * px for k in range(WAYS)]
    if far:
        still, slide, dull = _stand(src, fair | leaf, [s for s, _ in got], COLS, [q - y0 for q in down], clear)
    src = np.where((fair | leaf)[..., None], src, np.column_stack([mid, 0 * mid[:, 0]])[y0:y1, None])
    # what is too small, or was seen less sharply than the rest, is good enough for where it stands, but no source for other walls
    most = max(ok.sum() for (_, ok), c in zip(got, crisp) if c)
    use = [bool(c) and ok.sum() >= .4 * most for (_, ok), c in zip(got, crisp)]
    if any(u and s.get("true") for (s, _), u in zip(got, use)):  # one photo sees its wall aslant
        use = [u and bool(s.get("true")) for (s, _), u in zip(got, use)]
    keep = np.repeat(use, np.diff(ends))
    source, sound = mend(src[:, keep], fair[:, keep])
    how = {}
    if px >= FAR:
        from . import cliffs
        if cliffs._bedded(w) < .5:  # one mass of rock has no beds to keep to
            how = dict(side=140, lap=46, slip=[int(q) for q in np.linspace(-.8, .8, 33) * len(src)])
    new = relay(source, sound, COLS, seed=seed, fixed=still and (still[0], still[1] & (dull > .6)), **how)
    if still and (still[1] & (dull <= .6)).any():
        new = _sharpen(new, still, dull)
    def done(new):  # a camera sees a crack as dark long before it can measure how deep it goes
        return dict(rgb=np.exp(new[..., :3]), out=new[..., 3] + (.35 if px < FAR else .06) * np.minimum(carve(new, PX), .1) * px / PX, top=float(top))
    w.data["stone"] = done(new) | dict(px=px, slide=slide, true=bool(got[lead][0].get("true")), mean=np.exp(np.median(new[..., :3].reshape(-1, 3), 0)))
    if not far:
        each = lambda a: [a[:, x:y] for x, y in zip(ends, ends[1:] - 4)]
        hung = panels.hang([s for s, _ in got], each(np.where((fair | leaf)[..., None], own, src)), each(fair | leaf), each(fair), each(clear), [q - y0 for q in down], new, px)
        w.data["stone"]["panels"], _ = panels.fit([{**{k: v for k, v in q.items() if k != "new"}, **done(q["new"])} for q in hung])
    return w.data["stone"]


# ------------------------------------------------------------------------------------------------------- how it is read

def ways(nx: np.ndarray, nz: np.ndarray):
    """For walls facing (nx, nz): the two directions nearest to the way they run, and how much of the second."""
    f = (np.arctan2(nz, nx) + math.pi / 2) % math.pi / (math.pi / WAYS)
    a = np.floor(f).astype(int)
    t = f - a
    return a % WAYS, (a + 1) % WAYS, np.clip((t - .5) / .3 + .5, 0, 1)


def sample(stone: dict, what, x, y, z, nx, nz) -> np.ndarray:
    """A picture of the stone, read at points of the world by walls that face (nx, nz); `what` takes it from the stone, or from one of the
    walls that hang over it. The viewer does the same (stone.ts)."""
    k0, k1, t = ways(nx, nz)
    a = what(stone)
    H = a.shape[0]
    r = np.abs((stone["top"] - y) / stone["px"]) % (2 * H)  # over and under the beds that were seen, the same again the other way up
    r = np.clip(np.minimum(r, 2 * H - r) - .5, 0, H - 1)

    def one(k):
        q = k * math.pi / WAYS
        s = x * np.cos(q) + z * np.sin(q) + np.asarray(stone["slide"])[k]
        return ndimage.map_coordinates(a, [r, s / stone["px"] % a.shape[1]], order=1, mode="grid-wrap")
    got = one(k0) * (1 - t) + one(k1) * t
    if hung := stone.get("panels"):
        A, B, t = panels.who(hung, x, z, nx, nz)
        x, y, z = (np.broadcast_to(q, got.shape) for q in (x, y, z))
        two = [got, got.copy()]
        for q, v in zip((A, B), two):
            for k in np.unique(q[q != panels.NONE]):
                m = q == k
                v[m] = panels.read(hung[k], what(hung[k]), x[m], y[m], z[m])
        got = two[0] * (1 - t) + two[1] * t
    return got


LEDGE = .125  # metres to a pixel of `ledges`


def clefts(q: dict, mode=("nearest", "nearest")) -> np.ndarray:
    """The open joints that cut a wall from bed to bed, metres deep (less than nothing): what is dark, upright and a hand or two wide. Rust that has run
    down it is dark and upright as well, but redder than the rock beside it."""
    px = q["px"]
    line = lambda a, tall: ndimage.gaussian_filter(a, (tall / px, .07 / px), mode=mode) - ndimage.gaussian_filter(a, (1.3 / px, .8 / px), mode=mode)
    out, tone = q["out"].astype(np.float32), np.log(np.maximum(q["rgb"], 1e-3)).astype(np.float32)
    dark, red = line(out, 1.1), line(tone[..., 0] - tone[..., 2], 1.1)
    # dark nearly all the way for as far as a man is tall and more: a pocket or a stain is not
    here = line(out, .12)
    here = ndimage.maximum_filter1d((here < -1.2 * max(float(here.std()), 1e-4)).astype(np.float32), max(1, round(.25 / px)), axis=1)
    run = ndimage.maximum_filter1d(ndimage.uniform_filter1d(here, round(2.6 / px), axis=0, mode="nearest"), round(2.6 / px), axis=0)
    open_ = np.clip(-dark / max(float(dark.std()), 1e-4) / 1.6 - 1, 0, 1) * np.clip(1.4 - red / .08, 0, 1) * np.clip((run - .5) / .25, 0, 1)
    # a joint runs on through many beds: one that is no taller than two men is a pocket between two of them
    many, n = ndimage.label(ndimage.binary_closing(open_ > .15, np.ones((max(3, round(1.6 / px)), 3))))
    tall = np.array([0, *(v[0].stop - v[0].start for v in ndimage.find_objects(many))], np.float32) * px
    open_ = open_ * np.clip((tall[many] - 3) / 1.5, 0, 1)
    # as wide as the mesh can hold it, which is no more than such a joint weathers out to
    return -1.0 * ndimage.gaussian_filter(ndimage.maximum_filter1d(open_, max(1, round(.3 / px)), axis=1), (.4 / px, .04 / px), mode=mode)


def brinks(a: np.ndarray, turns=14, soft=(.3, 1.3), mode="nearest") -> np.ndarray:
    """A relief at LEDGE to a pixel, its slopes up and down the wall made steps: each place is drawn level towards the steepest place above and
    beneath it (a shock filter)."""
    a = a.astype(np.float32)
    for _ in range(turns):
        bend = np.gradient(np.gradient(ndimage.gaussian_filter(a, (soft[0] / LEDGE, soft[1] / LEDGE), mode=mode), axis=0), axis=0)
        down, up = np.diff(a, axis=0, append=a[-1:]), np.diff(a, axis=0, prepend=a[:1])
        way = np.clip(bend / 2e-4, -1, 1)
        a = a - .45 * (np.maximum(way, 0) * np.hypot(np.maximum(up, 0), np.minimum(down, 0)) + np.minimum(way, 0) * np.hypot(np.minimum(up, 0), np.maximum(down, 0)))
    return a


def undercut(a: np.ndarray, batter=.75) -> np.ndarray:
    """Hollows as weather leaves them in lying beds: at their deepest right under the lip, and out again gently to the bed below, `batter` metres to a metre."""
    a = a.copy()
    for i in range(1, len(a)):
        np.minimum(a[i], a[i - 1] + batter * LEDGE, out=a[i])
    return a


def broken(a: np.ndarray, round_: bool, seed=5) -> np.ndarray:
    """The same lips broken off in pieces: rock parts along its joints, so a brink runs on in steps, one piece a hand lower or further out than the
    next, and never as one drawn line. Pieces are half a metre to two metres long, and every metre of height has its own."""
    rng, (H, W), thick = np.random.default_rng(seed), a.shape, ndimage.uniform_filter1d(a, round(.9 / LEDGE), axis=0)
    row, tall = np.arange(H, dtype=np.float32)[:, None] + np.zeros((1, W), np.float32), round(1.1 / LEDGE)
    out = np.zeros_like(a)
    for i in range(0, H, tall):
        ends = np.cumsum(np.exp(rng.uniform(np.log(.4), np.log(2.2), int(W * LEDGE / .4) + 2)) / LEDGE)
        piece = np.searchsorted(ends, np.arange(W))
        if round_:
            piece[piece == piece[-1]] = 0
        # (a thin one is a crack along a bed, which goes straight on: broken as much as a tall one, it would be a squiggle)
        deep = np.clip((-ndimage.minimum(thick[i:i + tall], np.broadcast_to(piece, a[i:i + tall].shape), np.arange(piece.max() + 1)) - .2) / .3, 0, 1)
        row[i:i + tall] += (deep * rng.normal(0, .13, len(deep)).clip(-.28, .28) / LEDGE)[piece]
        out[i:i + tall] = ((.3 + .7 * deep) * rng.normal(0, .07, len(deep)).clip(-.16, .16))[piece]
    # (level stone between lips is whole: only near a brink do pieces stand apart)
    near = np.clip(ndimage.maximum_filter(np.abs(np.gradient(a, axis=0)), (round(.7 / LEDGE), 1)) / .1, 0, 1)
    return ndimage.map_coordinates(a, [row, np.broadcast_to(np.arange(W), (H, W))], order=1, mode="nearest") + out * near


def lips(q: dict, along: np.ndarray, y: np.ndarray, out: np.ndarray) -> np.ndarray | None:
    """Metres to move a photographed wall by, at LEDGE to a pixel, so that its measured swells are ledges again. Matching photographs finds where
    a wall swells and falls back, and rounds off every brink: what was a flat face with a hard lip over a hollow comes out as a bolster, and the shade
    beneath it as a soft smear. The steepest place of each fall is where the lip was; faces are drawn level towards it from both sides
    (a shock filter), and just under a lip that hangs over the stone is eaten back a little further. `out` is how far the wall's own points stand out."""
    W, H = (max(2, round(n * q["px"] / LEDGE)) for n in q["rgb"].shape[1::-1])
    r, c = np.floor((q["top"] - y) / LEDGE).astype(int), np.floor(along / LEDGE).astype(int)
    on = (r >= 0) & (r < H) & (c >= 0) & (c < W)
    if on.sum() < 200:
        return None
    flat = r[on] * W + c[on]
    soft = lambda a, up, side: ndimage.gaussian_filter(a, (up / LEDGE, side / LEDGE), mode="nearest")
    mid = float(np.median(out[on]))
    here, sums = (np.bincount(flat, v, H * W).reshape(H, W) for v in (np.ones(int(on.sum())), out[on] - mid))
    n = soft(here, .22, .5)
    was = soft(sums, .22, .5) / np.maximum(n, 1e-6)
    sure = np.clip(soft(here, .5, .5) / .02 - .5, 0, 1)
    now = brinks(was)
    # (a point where the wall turns away or the ground begins is no ledge)
    plain = np.clip(1.6 - np.abs(np.gradient(soft(was, .5, .5), axis=0)) / LEDGE / .9, 0, 1) * np.clip(1.6 - np.abs(np.gradient(soft(was, .5, .5), axis=1)) / LEDGE / .9, 0, 1)
    hang = np.maximum(-np.gradient(now, axis=0), 0)  # how much further in it is, a pixel down
    under = np.zeros_like(now)
    for i in range(1, 6):
        under[i:] = np.maximum(under[i:], hang[:-i] * (1 - i / 6))
    return np.clip(now - was - 1.6 * np.minimum(under, .22), -.6, .4) * sure * plain


def ledges(q: dict, round_: bool, lip: np.ndarray | None = None) -> np.ndarray:
    """Which beds of a photographed wall stand out and which lie back, in centimetres over 128: the dark bands that run on along it are the hollows
    under the ones that hold. What matching knows of them is a tenth of that and lost in its own noise; from the light alone comes where
    they are, and how deep is a guess. The viewer moves the wall by it, so that its beds cut its outline as well (hew.ts)."""
    import cv2
    px, mode = q["px"], ("nearest", "wrap" if round_ else "nearest")
    # (a bed runs on for metres: what is no longer than it is high is a stain or a pocket, and moved by it a wall is but lumpy)
    a = ndimage.gaussian_filter(q["out"].astype(np.float32), (.10 / px, 3.2 / px), mode=mode)
    a -= ndimage.gaussian_filter(a, (1.3 / px, 3.0 / px), mode=mode)
    a = a * .26 / max(float(a.std()), 1e-4)
    # rock breaks: a bed ends in a flat face with a hard lip, and does not swell out and back like dough
    # one or two rule a wall and the rest are a hand deep: all alike, they were a stack of bolsters, where such faces are nearly flush
    strong = np.clip(ndimage.gaussian_filter(np.abs(a), (.5 / px, 5 / px), mode=mode) / .3, .15, 1.1) ** 1.5
    a = np.where(a < 0, .85, .3) * np.tanh(a / .08) * strong
    a = .3 * a + .7 * ndimage.gaussian_filter(a, (.05 / px, .5 / px), mode=mode)
    H, W = a.shape
    small = lambda a: cv2.resize(a, (max(2, round(W * px / LEDGE)), max(2, round(H * px / LEDGE))), interpolation=cv2.INTER_AREA)
    a = undercut(broken(brinks(small(a), 5, (.12, .8), mode), round_)) + small(clefts(q, mode))
    return np.clip(128.5 + 100 * np.maximum(a if lip is None else a + lip, -1.25), 0, 255).astype(np.uint8)


def rough(walls: list[dict], step=.5) -> dict | None:
    """How rough each bed is beside the rest, from the foot of the wall up: a bed of even mud weathers smooth, and one full of shells and nodules is a crust.
    Beds lie level over a whole coast, so all its walls tell of the same ones."""
    lots: dict[int, list] = {}
    for q in walls:
        px, a = q["px"], np.log(np.maximum(q["rgb"].mean(-1), 1e-3)).astype(np.float32)
        fine = np.abs(ndimage.gaussian_filter(a, .05 / px) - ndimage.gaussian_filter(a, .3 / px))
        rows = np.median(fine, 1) / max(float(np.median(fine)), 1e-5)
        for i, v in enumerate(rows):
            lots.setdefault(int(np.floor((q["top"] - (i + .5) * px) / step)), []).append(v)
    if len(lots) < 8:
        return None
    lo, hi = min(lots), max(lots)
    v = np.interp(np.arange(lo, hi + 1), sorted(lots), [float(np.mean(lots[k])) for k in sorted(lots)])
    a, b = np.percentile(v, (10, 90))
    if b < 1.15 * a:
        return None  # all of one kind
    return dict(foot=round((lo + .5) * step, 2), step=step, of=[round(float(x), 2) for x in np.clip(.5 + .65 * (v - a) / (b - a), .45, 1.25)])


def pack(w, out, points: tuple | None = None) -> dict | None:
    """The pictures the viewer dresses the cliffs in: colour, and a relief with its tilt along and up the wall and how deep it lies.
    `points`: every point of the cliffs, and which of the photographed walls it wears most of."""
    s = w.data.get("stone")
    if not s:
        return None
    from .bundle import srgb8

    def relief(q, mode):
        h = ndimage.gaussian_filter(q["out"], .7, mode=("nearest", mode))
        up, along = -np.gradient(h, q["px"], axis=0), np.gradient(np.pad(h, ((0, 0), (1, 1)), mode="wrap" if mode == "wrap" else "edge"), q["px"], axis=1)[:, 1:-1]
        n = np.stack([-along, -up, np.ones_like(h)], -1)
        n /= np.linalg.norm(n, axis=-1, keepdims=True)
        return np.stack([n[..., 0] * .5 + .5, n[..., 1] * .5 + .5, np.clip(1 + q["out"] / .7, 0, 1)], -1) * 255 + .5
    H, W = s["out"].shape
    doc = dict(colour=out.image("c_stone", srgb8(s["rgb"]), 90), relief=out.image("c_stone_relief", relief(s, "wrap").astype(np.uint8), 90), top=round(s["top"], 2), high=round(H * s["px"], 2), wide=round(W * s["px"], 2), px=s["px"], slide=[round(q, 2) for q in s["slide"]], mean=[round(float(v), 4) for v in s["mean"]])
    if hung := s.get("panels"):
        size = panels.fit(hung)[1]
        doc["walls"] = dict(colour=out.image("c_walls", srgb8(panels.atlas(hung, size, lambda q: q["rgb"], s["mean"])), 90), relief=out.image("c_walls_relief", panels.atlas(hung, size, lambda q: relief(q, "nearest"), (128, 128, 230)).astype(np.uint8), 90),
                            size=[size[1], size[0]], each=[dict(run=[round(float(v), 5) for v in q["run"]], start=round(q["a0"], 3), px=q["px"], at=list(q["corner"]), size=[q["rgb"].shape[1], q["rgb"].shape[0]]) for q in hung])
    held = [ledges(s, True)]
    for i, q in enumerate(hung or []):
        lip = None
        if points is not None and (of := points[1] == i).any():
            at, look = points[0][of], np.array([-q["run"][1], q["run"][0]])
            lip = lips(q, at[:, [0, 2]] @ q["run"] - q["a0"], at[:, 1], at[:, [0, 2]] @ (look * np.sign(look @ q["look"])))
        held.append(ledges(q, False, lip))
    doc["ledges"] = dict(bin=out.bin("c_ledges", np.concatenate([q.ravel() for q in held])), size=[[q.shape[1], q.shape[0]] for q in held], px=LEDGE)
    if beds := rough([s, *(hung or [])]):
        doc["rough"] = beds
    return doc
