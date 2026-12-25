"""A cliff out of a laser scan: somebody stood under a wall with a scanner, and every point it shot is a spot of real rock.

    photocopy cliff 37.7341,-119.6377 --scan elcap.las

Such a scan often does not say where it was made: the scanner is its own middle, and its axes point wherever it was set
down. The survey seen from above knows the same cliff coarsely, so the scan is turned and moved until the two fit. Its
colours were taken in the light of that hour, which is worked out from the shape itself and taken away again.
"""

from __future__ import annotations

from dataclasses import dataclass
from pathlib import Path

import numpy as np
from . import nd as ndimage

from . import rockface, together
from .rockface import Face


@dataclass
class Scan:
    P: np.ndarray  # (n, 3) metres: east, up, south
    colour: np.ndarray | None  # (n, 3) uint8, as the scanner's camera saw it
    placed: bool  # whether the file said where it lies


def read(file: Path, frame=None, most: int = 40_000_000, away: float = 0.0, log=print) -> Scan:
    """A .las or .laz file, thinned evenly to about `most` points. `away` leaves out what is nearer than that to the scanner."""
    import laspy
    P, C = [], []
    with laspy.open(file) as r:
        crs = r.header.parse_crs()
        back = None
        if crs is not None and frame is not None:
            from pyproj import Transformer
            back = Transformer.from_crs(crs, 4326, always_xy=True)
        every = max(1, int(np.ceil(r.header.point_count / most)))
        coloured = "red" in r.header.point_format.dimension_names
        for c in r.chunk_iterator(4_000_000):
            q = np.stack([np.asarray(c.x)[::every], np.asarray(c.z)[::every], -np.asarray(c.y)[::every]], 1)
            ok = np.isfinite(q).all(1)
            if back is not None:
                lon, lat = back.transform(q[:, 0], -q[:, 2])
                q[:, 0], q[:, 2] = frame.xz(lat, lon)
            elif away:
                ok &= np.linalg.norm(q, axis=1) > away
            P.append(q[ok].astype(np.float32))
            if coloured:
                C.append(np.stack([np.asarray(c[k])[::every][ok] for k in ("red", "green", "blue")], 1))
    P = np.concatenate(P) if P else np.zeros((0, 3), np.float32)
    if len(P) < 1000:
        raise ValueError(f"{file} holds too few points")
    if C:
        C = np.concatenate(C)
        C = (C / (257 if C.max() > 255 else 1)).astype(np.uint8)
    log(f"{len(P):,} points" + ("" if back else ", and the file does not say where they lie"))
    return Scan(P, C if len(C) and C.max() > 0 else None, back is not None)


def turn(p: np.ndarray, Q: np.ndarray) -> np.ndarray:
    """`p`: turn about the upright, metres east, up and south, and two small tilts."""
    from scipy.spatial.transform import Rotation
    return Q @ Rotation.from_euler("yxz", [p[0], p[4], p[5]]).as_matrix().T.astype(Q.dtype) + np.asarray(p[1:4], Q.dtype)


def place(s: Scan, h: np.ndarray, x: np.ndarray, z: np.ndarray, eye: float = 1.7, seed: int = 0, log=print) -> tuple[np.ndarray, float]:
    """How to `turn` a scan so that it lies on the survey, and how far off it then is (the median, metres). A file that says
    where it lies is only nudged. One that does not is tried everywhere: its middle is a scanner that stood on open ground."""
    from scipy.optimize import least_squares
    from scipy.spatial import cKDTree
    rng = np.random.default_rng(seed)
    cell = float(x[1] - x[0])

    def ground(X, Z):
        return ndimage.map_coordinates(h, [(np.asarray(Z) - z[0]) / cell, (np.asarray(X) - x[0]) / cell], order=1, mode="nearest")
    P = s.P[rng.choice(len(s.P), min(len(s.P), 1_000_000), replace=False)].astype(float)
    if s.placed:
        P = P[(P[:, 0] > x[0]) & (P[:, 0] < x[-1]) & (P[:, 2] > z[0]) & (P[:, 2] < z[-1])]
        if len(P) < 1000:
            raise ValueError("the scan lies somewhere else")
    _, one = np.unique(np.floor(P / (cell * 2)).astype(int), axis=0, return_index=True)  # evenly spread: a scanner sees most of what is near
    P = P[one]
    S, N = together.surface(h, x, z, max(1.0, cell))
    # what is steep says where a scan belongs; the flats fit anywhere
    tree = cKDTree(S)
    if s.placed:
        near = P[rng.choice(len(P), min(len(P), 20000), replace=False)]
        starts = [np.r_[0, 0, np.median(ground(near[:, 0], near[:, 2]) - near[:, 1]), 0, 0, 0]]
    else:
        big = max(cell, (x[-1] - x[0]) / 250)
        size = [int(np.ceil((b - a) / big)) + 1 for a, b in ((x[0], x[-1]), (h.min(), h.max()), (z[0], z[-1]))]
        lo = np.array([x[0], h.min(), z[0]])
        solid = np.ones(size, bool)
        solid[tuple(np.clip(np.round((S - lo) / big).astype(int), 0, np.array(size) - 1).T)] = False
        off = np.minimum(ndimage.distance_transform_edt(solid) * big, 80).astype(np.float32)
        reach = np.linalg.norm(P, axis=1)
        far = P[reach > np.percentile(reach, 40)]
        q = far[rng.choice(len(far), 400, replace=len(far) < 400)]
        step = max((x[-1] - x[0]) / 60, 3 * cell)
        gz, gx = np.gradient(h, cell)
        E, W = (a.ravel() for a in np.meshgrid(np.arange(x[0], x[-1], step), np.arange(z[0], z[-1], step)))
        flat = ndimage.map_coordinates(np.hypot(gx, gz), [(W - z[0]) / cell, (E - x[0]) / cell], order=1) < 1
        E, W = E[flat], W[flat]
        U = ground(E, W) + eye
        found = []
        for a in np.radians(np.arange(0, 360, 4)):
            w = turn(np.r_[a, 0, 0, 0, 0, 0], q)
            i = [np.round((w[:, k][None] + v[:, None] - lo[k]) / big).astype(int) for k, v in enumerate((E, U, W))]
            inside = np.all([(j >= 0) & (j < n) for j, n in zip(i, size)], 0)
            d = np.where(inside, off[tuple(np.clip(j, 0, n - 1) for j, n in zip(i, size))], 80).mean(1)
            k = np.argpartition(d, min(8, len(d) - 1))[:8]
            found += [(d[j], a, E[j], U[j], W[j]) for j in k]
        starts = [np.r_[f[1:], 0, 0] for f in sorted(found, key=lambda f: f[0])[:12]]

    q = P[rng.choice(len(P), min(len(P), 6000), replace=False)]
    def fit(p, q, turns, tilt):
        d = None
        for _ in range(turns):
            w = turn(p, q)
            d, i = tree.query(w, workers=-1)
            k = d < max(3 * cell, np.percentile(d, 75))
            n, t = N[i[k]], S[i[k]]
            hold = np.sqrt(k.sum()) * (25 if tilt else 1e4)  # a scanner stands level to about a degree

            def miss(v):
                return np.r_[((turn(v, q[k]) - t) * n).sum(1), v[4:] * hold]
            new = least_squares(miss, p, x_scale=[.01, 3, 3, 3, .005, .005], loss="soft_l1", f_scale=cell / 2, max_nfev=12).x
            moved = np.abs(new - p)
            p = new
            if moved[1:4].max() < .02 and moved[0] < 1e-4:
                break
        high = q[:, 1] > np.median(q[:, 1])  # flats fit anywhere; what counts is the wall
        return p, float(np.median(tree.query(turn(p, q[high]), workers=-1)[0]))
    best = min((fit(p, q[:2000], 25, False) for p in starts), key=lambda o: o[1])
    p, d = fit(best[0], P[rng.choice(len(P), min(len(P), 40000), replace=False)], 40, True)
    log(f"the scan fits the survey: half of the wall lies within {d:.1f} m, turned {np.degrees(p[0]) % 360:.1f} degrees")
    if d > 3 * max(cell, 1):
        raise ValueError(f"the scan does not fit the survey anywhere: its points stay {d:.0f} m away. Give a place nearer to the scanner")
    return p, d


def hang(f: Face, P: np.ndarray, colour: np.ndarray | None = None, reach: float = 60.0, through: float = 1.5) -> tuple[Face, np.ndarray, np.ndarray]:
    """Lay the points on a face. Where one cell was hit at several depths, the hindmost `through` metres are the rock and what
    stands before them is a tree. Also the colour of each cell, linear, and how many points it holds."""
    from scipy.spatial import cKDTree
    lo, hi = f.path.min(0) - reach, f.path.max(0) + reach
    ok = (P[:, 0] > lo[0]) & (P[:, 0] < hi[0]) & (P[:, 2] > lo[1]) & (P[:, 2] < hi[1]) & (P[:, 1] >= f.y0) & (P[:, 1] < f.y0 + f.rows * f.cell)
    P, C = P[ok], None if colour is None else colour[ok]
    d, i = cKDTree(f.path).query(P[:, [0, 2]], distance_upper_bound=reach, workers=-1)
    i = np.minimum(i, len(f.path) - 1)
    v = P[:, [0, 2]] - f.path[i]
    o = (v * f.out[i]).sum(1)
    ok = np.isfinite(d) & (np.abs(v[:, 0] * f.out[i, 1] - v[:, 1] * f.out[i, 0]) < 1.5 * f.cell + .03 * np.abs(o))
    j = ((P[:, 1] - f.y0) / f.cell).astype(int)
    c = (j * len(f.path) + i)[ok]
    o = o[ok].astype(np.float32)
    n = f.rows * len(f.path)
    back = np.full(n, np.inf, np.float32)
    np.minimum.at(back, c, o)
    k = o < back[c] + through
    c, o = c[k], o[k]
    many = np.bincount(c, minlength=n)
    m = np.maximum(many, 1)
    mean = np.bincount(c, o, n) / m
    apart = np.sqrt(np.maximum(np.bincount(c, (o - mean[c]) ** 2, n) / m, 0))
    f.stand = np.where(many > 0, mean, np.nan).reshape(f.shape).astype(np.float32)
    f.error = np.where(many > 0, .05 + apart / np.sqrt(m), np.nan).reshape(f.shape).astype(np.float32)
    seen = np.zeros((*f.shape, 3), np.float32)
    if C is not None:
        C = C[ok][k]
        table = rockface.linear(np.arange(256, dtype=np.uint8))
        for b in range(3):
            seen[..., b] = (np.bincount(c, table[C[:, b]], n) / m).reshape(f.shape)
    return f, seen, many.reshape(f.shape)


def close(f: Face, colour: np.ndarray, many: np.ndarray, gap: float = 1.0) -> tuple[Face, np.ndarray]:
    """Close the pinholes between the points of a scan, up to about `gap` metres, in shape and colour alike."""
    have = many > 0
    f.data["direct"] = have.copy()
    size = f.cell * .8
    while size <= gap:
        b, w = f.blur(np.where(have, f.stand, np.nan), size)
        hole = ~have & (w > .12)
        f.stand[hole] = b[hole]
        f.error[hole] = .1 + size
        for k in range(3):
            c, _ = f.blur(np.where(have, colour[..., k], np.nan), size)
            colour[..., k][hole] = c[hole]
        have |= hole
        size *= 1.6
    return f, colour


def lit(f: Face, sun: np.ndarray, n: np.ndarray, stand: np.ndarray, far: float = 150.0) -> np.ndarray:
    """How squarely a sun (a unit arrow toward it: east, up, south) shines on each cell, none where the wall shades itself."""
    import cv2
    rows, cols = f.shape
    t = np.stack([f.out[:, 1], -f.out[:, 0]], 1)
    way = np.gradient(f.path, axis=0)
    t *= np.where((t * way).sum(1) < 0, -1, 1)[:, None]
    along, away = ((a @ sun[[0, 2]]).astype(np.float32) for a in (t, f.out))
    square = np.clip(n @ sun.astype(np.float32), 0, 1)
    o = np.where(np.isfinite(stand), stand, -999).astype(np.float32)
    J, I = np.mgrid[:rows, :cols].astype(np.float32)
    open_ = np.ones(f.shape, np.float32)
    for k in map(float, np.geomspace(1.5 * f.cell, far, 36)):
        u = I + along * k / f.cell
        rock = cv2.remap(o, u % cols if f.ring else u, J + np.float32(sun[1] * k / f.cell), cv2.INTER_NEAREST, borderValue=-999)
        open_ = np.minimum(open_, np.clip(1 - (rock - o - away * k - .3) / (.4 + .01 * k), 0, 1))
    return square * open_


def bare(f: Face, colour: np.ndarray, have: np.ndarray, sky: float = .12, coarse: float = .5, bright: float = .3, sun=None, log=print) -> tuple[np.ndarray, np.ndarray]:
    """The rock's own colour: which sun, of all there could be, best explains what is bright and what is dark on this shape? Its
    light is taken out, and with it the haze that flattened the picture. How bright the rock is as a whole no picture can
    tell; it is set to `bright`. Also how much light each cell lacked (0 to 1): the more, the less its colour can be trusted.
    `sun` is what `f.data["sun"]` was left as by another wall of the same scan, which had the same hour."""
    import cv2
    k = max(1, int(round(coarse / f.cell)), int(np.ceil(np.sqrt(have.size / 1.5e6))))
    rows, cols = f.rows // k, len(f.path) // k
    g = Face(f.path[k // 2::k][:cols], f.out[k // 2::k][:cols], f.cell * k, f.y0, rows, f.ring)
    m = have[:rows * k, :cols * k].reshape(rows, k, cols, k).sum((1, 3)).astype(np.float32)

    def small(a):
        a = np.where(have, a, 0)[:rows * k, :cols * k].reshape(rows, k, cols, k).sum((1, 3))
        return np.where(m > 0, a / np.maximum(m, 1), np.nan).astype(np.float32)
    g.stand = small(f.stand)
    pic = np.stack([small(colour[..., b]) for b in range(3)], -1)
    n = g.normals(2 * g.cell).astype(np.float32)
    lg = np.log(np.clip(pic, .004, 1))
    bright_ = np.nan_to_num(pic).mean(-1)
    leaf = np.nan_to_num(pic[..., 1] - np.maximum(pic[..., 0], pic[..., 2])) > .012
    rock = ndimage.binary_erosion((m > 0) & (bright_ > .02) & ~leaf, iterations=2)
    if rock.sum() < 500:
        return colour, np.zeros(f.shape, np.float32)

    def fine(a):  # beds and stains are broad; ledges are not
        s = 12 / g.cell
        w = cv2.GaussianBlur(rock.astype(np.float32), (0, 0), s)
        return (a - cv2.GaussianBlur(np.where(rock, a, 0).astype(np.float32), (0, 0), s) / np.maximum(w, 1e-3))[rock]
    y = fine(lg.mean(-1))

    def light(az, el):
        a, e = np.radians([az, el])
        return np.log(cv2.GaussianBlur(lit(g, np.array([np.sin(a) * np.cos(e), np.sin(e), -np.cos(a) * np.cos(e)]), n, g.stand), (0, 0), 1) + sky)

    def says(az, el):
        q = fine(light(az, el))
        return float((q * y).sum() / np.sqrt(max((q * q).sum() * (y * y).sum(), 1e-9)))
    best = (says(*sun[1:3]), *sun[1:3]) if sun else max((says(az, el), az, el) for az in range(0, 360, 30) for el in (15, 35, 60))
    for step in () if sun else (15, 7, 3):
        _, a, e = best
        best = max([best] + [(says(a + i * step, np.clip(e + j * step, 3, 87)), (a + i * step) % 360, float(np.clip(e + j * step, 3, 87)))
                             for i in (-1, 0, 1) for j in (-1, 0, 1) if i or j])
    r, az, el = best
    if r < .15 and not sun:
        log("no one sun explains this scan's colours; an overcast day, it seems")
        E, much = np.zeros((rows, cols), np.float32), np.ones(3)
    else:
        E = light(az, el).astype(np.float32)
        q = fine(E)
        much = np.array([(q * fine(lg[..., b])).sum() / (q * q).sum() for b in range(3)])
        if r < .15:
            much = sun[3]
        f.data["sun"] = r, az, el, much
        log(f"scanned with the sun at {az:.0f} degrees, {el:.0f} high (it explains {r:.0%} of the light and dark here)")
        E = E - np.median(E[rock])
    E = cv2.resize(E, (len(f.path), f.rows), interpolation=cv2.INTER_LINEAR)
    haze = 1 / np.clip(much.mean(), .5, 1.2) if "sun" in f.data else 1.0
    full = np.log(np.clip(colour, .004, 1)) - E[..., None] * much.astype(np.float32)
    ok = have & np.repeat(np.repeat(np.pad(rock, ((0, f.rows // k + 1 - rows), (0, len(f.path) // k + 1 - cols))), k, 0), k, 1)[:f.rows, :len(f.path)]
    mid = np.median(full[ok], 0)
    full = (full - mid) * haze + mid - np.log(np.exp(mid).mean()) + np.log(bright)
    dark = np.clip(-E, 0, 1)
    # a rim lit in the picture but shaded on the shape comes out too bright: nothing may outshine its neighbourhood by much
    lum = full.mean(-1)
    wide, _ = f.blur(lum, 8.0, have=ok)
    full += np.minimum(0, np.where(have, wide + .45 - .3 * dark - lum, 0))[..., None]
    # and what lay in shade was lit by the blue sky alone
    usual = float(np.median((full[..., 2] - full[..., 0])[ok]))
    blue = np.maximum(full[..., 2] - full[..., 0] - usual - .25 + .2 * dark, 0)
    full += blue[..., None] * np.float32([.5, 0, -.5])
    return np.clip(np.exp(full), .02, .8).astype(np.float32), dark.astype(np.float32)


def recover(file: Path, out: Path, frame, survey, cell: float = .25, away: float = 0.0, most: int = 40_000_000, credit: dict | None = None, least: float = 200.0, log=print) -> list[Face]:
    """The whole way: every wall of the survey that the scan reaches, each in a file as `crag.recover` writes them."""
    from . import crag
    h, x, z = survey
    s = read(file, frame, most, away, log)
    P = turn(place(s, h, x, z, log=log)[0].astype(np.float32), s.P)
    faces = []
    for line, ring, low, high in crag.walls(h, x, z, reach=max(30.0, 15 * float(x[1] - x[0]))):
        for bit in crag.pieces(line, ring, length=600.0):
            a, b = bit.min(0) - 60, bit.max(0) + 60
            near = (P[:, 0] > a[0]) & (P[:, 0] < b[0]) & (P[:, 2] > a[1]) & (P[:, 2] < b[1]) & (P[:, 1] > low - 3) & (P[:, 1] < high + 3)
            if near.sum() < 2000:
                continue
            smooth = 4.0 if ring else float(np.clip((high - low) / 25, 4, 40))
            f = rockface.hang(bit, cell, low - 2, high + 2, ring=ring, smooth=smooth)
            f, colour, many = hang(f, P[near], None if s.colour is None else s.colour[near])
            if (many > 0).sum() * cell ** 2 < least:
                continue
            f, colour = close(f, colour, many, gap=max(1.0, 4 * cell))
            f.data.update(colour=colour, many=many)
            faces.append(f)
    sun = None
    faces.sort(key=lambda f: -(f.data["many"] > 0).sum())  # the widest says when it was scanned
    for i, f in enumerate(faces):
        have, many = np.isfinite(f.stand), f.data["many"]
        sure = np.where(have, np.where(many > 0, 1, .6), 0).astype(np.float32)
        sure[ndimage.uniform_filter(have.astype(np.float32), 41) < .45] = 0  # stray bits
        if s.colour is None:
            f.data.update(colour=np.full((*f.shape, 3), np.nan, np.float32), sure=np.zeros_like(sure))
        else:
            colour, dark = bare(f, f.data["colour"], have, sun=sun, log=log)
            sun = sun or f.data.get("sun")
            f.data.update(colour=colour, sure=sure * (1 - .45 * dark))
        log(f"wall {i + 1}: {(many > 0).sum() * cell ** 2:.0f} square metres measured")
    out = Path(out)
    out.mkdir(parents=True, exist_ok=True)
    for i, f in enumerate(faces):
        rockface.save(f, out / f"scan-{i}.npz", f.data["colour"], f.data["sure"], [dict(file=Path(file).name, **(credit or {}))],
                      (frame.lat, frame.lon, 0.0) if frame else (0, 0, 0), grain_m=np.full(f.shape, cell, np.float16), measured=f.data["many"] > 0)
    return faces
