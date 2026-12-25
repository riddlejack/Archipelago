"""A real cliff out of a folder of photos: the whole way from pictures to a wall laid flat.

    photocopy cliff 37.7341,-119.6377 --photos elcap/

Photos by different people, in different years, are matched with each other crack by crack. That gives every camera, the
cameras give the rock, and the phones that knew where they were put it on the map, where the survey has the last word.
"""

from __future__ import annotations

import json
import math
from concurrent.futures import ThreadPoolExecutor
from pathlib import Path

import cv2
import numpy as np
from . import nd as ndimage

from . import cracks, rockface, stereo, together
from .together import Rig, Shot

KINDS = (".jpg", ".jpeg", ".png", ".webp", ".heic", ".tif", ".tiff")


def picture(path: Path, side: int | None = None) -> np.ndarray:
    """A photo upright, as BGR."""
    from . import photo
    return np.asarray(photo.load(path, side).convert("RGB"))[..., ::-1].copy()


def read(files: list[Path], keep: Path, side: int = 1600, most: int = 4096, log=print) -> dict[str, cracks.Spots]:
    """The spots of every photo, kept on disk so that adding a photo later costs only that photo."""
    keep.mkdir(parents=True, exist_ok=True)
    out = {}
    for n, f in enumerate(files):
        k = keep / f"{f.name}.{side}.{most}.npz"
        if not k.is_file():
            try:
                s = cracks.spots(picture(f), side, most)
            except OSError:
                log(f"{f.name} cannot be read")
                continue
            np.savez(k, at=s.at, like=s.like.astype(np.float16), size=s.size)
        d = np.load(k)
        if len(d["at"]) > 60:
            out[f.name] = cracks.Spots(d["at"], d["like"].astype(np.float32), tuple(int(v) for v in d["size"]))
        if n % 50 == 49:
            log(f"looked at {n + 1} of {len(files)} photos")
    return out


def likely(sp: dict[str, cracks.Spots], each: int = 10, least: int = 14, first: int = 300, wide: int = 40) -> list[tuple[str, str]]:
    """Pairs worth a proper look. All photos are compared roughly by their `first` best spots; the `wide` most alike of each are
    then checked for whether what looks alike also lies alike."""
    names = list(sp)
    n = len(names)
    size = [min(len(s.at), first) for s in sp.values()]
    start = np.r_[0, np.cumsum(size)]
    every = np.concatenate([s.like[:first] for s in sp.values()])
    rough = np.zeros((n, n), int)
    for i in range(1, n):
        s = sp[names[i]].like[:first] @ every[:start[i]].T
        back = s.argmax(0)  # for each spot of the others, the one here it looks most like
        for j in range(i):
            q = s[:, start[j]:start[j + 1]]
            a = q.argmax(1)
            best = q[np.arange(len(a)), a]
            rough[i, j] = rough[j, i] = int(((back[start[j]:start[j + 1]][a] == np.arange(len(a))) & (best > .7)).sum())
    todo = sorted({(min(i, int(j)), max(i, int(j))) for i in range(n) for j in np.argsort(-rough[i])[:wide] if rough[i, j] >= 4})

    def check(p):
        i, j = p
        A, B = sp[names[i]], sp[names[j]]
        m = cracks.nearest(A, B, .7, 1000)
        if len(m) < 10:
            return 0
        try:
            _, ok = cv2.findFundamentalMat(A.at[m[:, 0]], B.at[m[:, 1]], cv2.USAC_FAST, .006 * max(A.size), .99, 300)
        except cv2.error:  # it gives up loudly on spots that all lie in a row
            return 0
        return 0 if ok is None else int(ok.sum())
    score = np.zeros((n, n), int)
    threads = cv2.getNumThreads()
    cv2.setNumThreads(1)
    try:
        with ThreadPoolExecutor() as ex:
            for (i, j), v in zip(todo, ex.map(check, todo)):
                score[i, j] = score[j, i] = v if v >= least else 0
    finally:
        cv2.setNumThreads(threads)
    out = {(min(i, int(j)), max(i, int(j))) for i in range(n) for j in np.argsort(-score[i])[:each] if score[i, j]}
    return [(names[i], names[j]) for i, j in sorted(out)]


def compare(sp: dict[str, cracks.Spots], pairs: list[tuple[str, str]], keep: Path, log=print, easy: int = 60, few: int = 1024) -> dict[tuple[str, str], np.ndarray]:
    """Which spot is which, for each pair. Kept on disk. Where the look of the spots alone settles how two photos lie to each
    other, the slow network is not asked; either way every spot is then looked for once more along its line."""
    f = keep / "matches.npz"
    have = {tuple(k.split("|")): v for k, v in np.load(f).items()} if f.is_file() else {}
    new = [p for p in pairs if p not in have]

    def one(p):
        a, b = sp[p[0]], sp[p[1]]
        m, F = cracks.lined(a, b, cracks.nearest(a, b, .7, 1500))
        if len(m) < easy:
            A, B = (cracks.Spots(s.at[:few], s.like[:few], s.size) for s in (a, b))
            q, G = cracks.lined(a, b, cracks.match(A, B, threads=1))
            if len(q) > len(m) * .8:
                m, F = q, G
        if F is None or len(m) < 15:
            return m[:0].astype(np.int32)
        more, _ = cracks.lined(a, b, cracks.along(a, b, F))
        return (more if len(more) > len(m) else m).astype(np.int32)
    threads = cv2.getNumThreads()
    cv2.setNumThreads(1)
    try:
        with ThreadPoolExecutor() as ex:
            for n, (p, m) in enumerate(zip(new, ex.map(one, new))):
                have[p] = m
                if n % 200 == 199 or n == len(new) - 1:
                    log(f"compared {n + 1} of {len(new)} pairs")
                    np.savez(f, **{"|".join(k): v for k, v in have.items()})
    finally:
        cv2.setNumThreads(threads)
    return {p: have[p] for p in pairs}


def told(files: list[Path], frame) -> tuple[dict[str, float], dict[str, tuple[float, float]]]:
    """What the files say of themselves: the lens in pixels, and the place in the world's metres."""
    from . import photo
    focal, at = {}, {}
    for f in files:
        try:
            s = photo.read(f)
        except OSError:
            continue
        if s.fov_from == "exif35" and s.vfov:
            focal[f.name] = s.height / 2 / math.tan(math.radians(s.vfov) / 2)
        if s.lat is not None and frame is not None and (s.accuracy_m or 0) < 60:
            x, z = frame.xz(s.lat, s.lon)
            at[f.name] = float(x), float(z)
    return focal, at


def walls(h: np.ndarray, x: np.ndarray, z: np.ndarray, least: float = 12.0, reach: float = 30.0) -> list[tuple[np.ndarray, bool, float, float]]:
    """The cliffs of a survey as lines on the map, half way up: (points, whether it closes, foot, brink), the longest first.
    Every line runs so that `rockface.hang` lets the wall look out over the low side."""
    import contourpy
    cell = float(x[1] - x[0])
    r = max(3, int(round(reach / cell)) | 1)
    lo, hi = ndimage.minimum_filter(h, r), ndimage.maximum_filter(h, r)
    mid = ndimage.uniform_filter((lo + hi) / 2, r)
    gz, gx = np.gradient(h, cell)
    steep = ndimage.maximum_filter(np.hypot(gx, gz), max(3, int(6 / cell) | 1)) > 1.2
    d = np.where((hi - lo > least) & steep, h - mid, np.nan)
    out = []
    for line in contourpy.contour_generator(x, z, np.ma.masked_invalid(d)).lines(0.0):
        size = np.linalg.norm(np.diff(line, axis=0), axis=1).sum()
        if size < 2 * least:
            continue
        ring = bool(np.linalg.norm(line[0] - line[-1]) < 1.5 * cell)
        i = np.clip(np.round((line[:, 1] - z[0]) / cell).astype(int), 0, len(z) - 1)
        j = np.clip(np.round((line[:, 0] - x[0]) / cell).astype(int), 0, len(x) - 1)
        t = np.gradient(line, axis=0)
        side = np.stack([-t[:, 1], t[:, 0]], 1) / np.maximum(np.linalg.norm(t, axis=1, keepdims=True), 1e-9)
        ahead = [ndimage.map_coordinates(h, [(q[:, 1] - z[0]) / cell, (q[:, 0] - x[0]) / cell], order=1, mode="nearest") for q in (line + 5 * side, line - 5 * side)]
        if np.median(ahead[0] - ahead[1]) > 0:
            line = line[::-1]  # so that the low side is always on the same hand
        out.append((line, ring, float(np.percentile(lo[i, j], 5)), float(np.percentile(hi[i, j], 95)), size))
    return [o[:4] for o in sorted(out, key=lambda o: -o[4])]


def pieces(line: np.ndarray, ring: bool, length: float = 150.0, lap: float = 6.0) -> list[np.ndarray]:
    """A long cliff cut into stretches that overlap by a few metres; a stack stays whole."""
    d = np.r_[0, np.cumsum(np.linalg.norm(np.diff(line, axis=0), axis=1))]
    n = 1 if ring else max(1, int(round(d[-1] / length)))
    if n == 1:
        return [line]
    out = []
    for i in range(n):
        s = np.arange(max(0, i * d[-1] / n - lap), min(d[-1], (i + 1) * d[-1] / n + lap) + .5, 1.0)
        out.append(np.stack([np.interp(s, d, line[:, 0]), np.interp(s, d, line[:, 1])], 1))
    return out


def rock(rig: Rig, folder: Path, each: int = 4, side: int = 3600, log=print) -> stereo.Dots:
    """Every point of the rock that two photos can measure."""
    pics: dict[str, np.ndarray] = {}

    def grey(n):
        if n not in pics:
            if len(pics) > 12:
                pics.pop(next(iter(pics)))
            pics[n] = cv2.cvtColor(picture(folder / n), cv2.COLOR_BGR2GRAY).astype(np.float32) / 255
        return pics[n]
    P, E, T = [], [], []
    todo = stereo.good_pairs(rig, each)
    for n, (a, b) in enumerate(todo):
        got = stereo.between(rig, a, b, grey, side)
        if got and len(got[0].P):
            d = got[0]
            ok = d.err < 1.5
            P.append(d.P[ok]), E.append(d.err[ok]), T.append(d.toward[ok])
        if n % 25 == 24:
            log(f"measured {n + 1} of {len(todo)} pairs")
    if not P:
        raise ValueError("no two photos see the same rock from far enough apart")
    return stereo.Dots(np.concatenate(P), np.concatenate(E), np.concatenate(T))


def seat(rig: Rig, dots: stereo.Dots, line: np.ndarray, skin, reach: float = 30.0, away: float = 4.0):
    """The rig as it fits this one cliff best, with its rock. A photo knows which way a far stack is better than how far.
    Points more than `away` metres from the survey are dropped."""
    from scipy.spatial import cKDTree
    tree = cKDTree(line)
    near = tree.query(rig.points[:, [0, 2]], distance_upper_bound=reach)[0] < reach
    many = tree.query(dots.P[::max(1, len(dots.P) // 300000)][:, [0, 2]], distance_upper_bound=reach)[0] < reach
    if near.sum() < 50 or many.sum() < 200:
        return None, None
    here = np.abs(skin[0][:, [0, 2]] - (line.min(0) + line.max(0)) / 2).max(1) < np.ptp(line, axis=0).max() / 2 + 2 * reach
    try:
        q, _ = together.onto(rig, skin[0][here], skin[1][here], reach=reach / 2, near=near, trust=(.003, .1, .01),
                             blur=.7, count=30)  # a survey from the air rounds a cliff off by about a metre
    except ValueError:
        return None, None
    k, Q, t = together.change(rig, q)
    flat = dots.P[:, [0, 2]]
    c, half = (line.min(0) + line.max(0)) / 2, np.ptp(line, axis=0) / 2 + 2 * reach
    ok = np.flatnonzero((np.abs(flat - c) < half).all(1))
    P = k * dots.P[ok] @ Q.T + t
    near = cKDTree(skin[0][here]).query(P.astype(np.float32), distance_upper_bound=away, workers=-1)[0] < away
    eyes = cKDTree(np.array([s.eye for s in q.shots.values()])).query(P, distance_upper_bound=8, workers=-1)[0] < 8
    ok, P = ok[near & ~eyes], P[near & ~eyes]  # spray, birds and the railing are not the cliff
    return q, stereo.Dots(P, dots.err[ok] * k, dots.toward[ok] @ Q.T)


def solid(P: np.ndarray, size: float = .5, least: float = .1, most: int = 400000) -> np.ndarray:
    """The points that stand in the way of a photo: those with company. A lone point in the air is a mistake, not a rock."""
    if len(P) < 100:
        return P
    q = np.floor((P - P.min(0)) / size).astype(np.int64)
    _, back, n = np.unique(q @ np.array([1, 1 << 20, 1 << 40]), return_inverse=True, return_counts=True)
    mine = n[back.ravel()]
    P = P[mine >= max(3, least * np.median(mine))]
    return P[np.random.default_rng(0).choice(len(P), min(len(P), most), replace=False)]


def few(seen: list[tuple[np.ndarray, str]], most: int = 28) -> list[str]:
    """The photos to take the colour from: the ones that saw most, but rock that few have seen counts for more."""
    left, out = list(seen), []
    if not left:
        return out
    have = np.zeros_like(left[0][0])
    while left and len(out) < most:
        i = max(range(len(left)), key=lambda i: float((left[i][0] / (.3 + have) ** 1.5).sum()))
        w, n = left.pop(i)
        have += w
        out.append(n)
    return out


def lay(rig: Rig, dots: stereo.Dots, folder: Path, line, ring: bool, low: float, high: float, cell: float = .1, reach: float = 15.0, credits: dict | None = None, ground=None):
    """One wall: its shape from the points, its colour from every photo that saw it. None where too little is known.
    `ground` is the survey (heights, and where its columns and rows lie), for the rock no two photos could measure."""
    ends = np.percentile(np.asarray(line), [0, 100], 0) + [[-reach], [reach]]
    P = dots.P
    near = (P[:, 0] > ends[0, 0]) & (P[:, 0] < ends[1, 0]) & (P[:, 2] > ends[0, 1]) & (P[:, 2] < ends[1, 1]) & (P[:, 1] > low - 3) & (P[:, 1] < high + 3)
    if near.sum() * .3 < 200:
        return None
    if ring:
        line = rockface.settle(line, low - 2, high + 2, P[near], dots.err[near], reach)
    f = rockface.hang(line, cell, low - 2, high + 2, ring=ring)
    f = rockface.mend(rockface.lay(f, P[near], dots.err[near], reach), gap=max(.3, 4 * cell), least=6.0)
    if np.isfinite(f.stand).mean() < .003:
        return None
    if ground is not None:  # what no two photos measured keeps the survey's shape
        f = rockface.bridge(f, rockface.drape(rockface.hang(line, cell, low - 2, high + 2, ring=ring), *ground, reach=reach).stand)
    f = rockface.calm(f)
    seen, by = [], []
    others = solid(P[dots.err < .5])
    f.data["normals"] = f.normals()
    hid = {}

    def seen_by(n):
        s = rig.shots[n]
        if np.median(np.linalg.norm(f.path - s.eye[[0, 2]], axis=1)) / s.f > 6 * cell:
            return None  # too coarse to say anything
        _, w = rockface.look(f, s, np.zeros((s.size[1], s.size[0], 1), np.float32), others)
        if ground is not None and (w > .05).sum() > 400:
            hid[n] = rockface.behind(f, s.eye, *ground)
            w = np.where(hid[n], 0, w)
        return (w[::4, ::4], n) if (w > .05).sum() > 400 else None

    def colours(n):
        c, w = rockface.look(f, rig.shots[n], rockface.linear(picture(folder / n)[..., ::-1]), others)
        return c, np.where(hid[n], 0, w) if n in hid else w, n
    with ThreadPoolExecutor(4) as ex:
        for c, w, n in ex.map(colours, few([b for b in ex.map(seen_by, rig.shots) if b])):
            seen.append((c, w)), by.append(n)
    if not seen:
        return None
    colour, count, apart, looks = rockface.agree(seen)
    for _ in range(2 if len(seen) > 2 else 0):
        seen, moved = rockface.nudge(f, seen, colour, looks)
        colour, count, apart, looks = rockface.agree(seen)
        f.data["moved"] = moved
    if len(seen) > 2:  # a branch in front or a patch of evening sun is one photo's, not the rock's
        seen, f.data["dropped"] = rockface.steady(f, seen, looks)
        colour, count, apart, looks = rockface.agree(seen)
    best = np.max([w for _, w in seen], 0)
    sure = np.clip(best * 2, 0, 1) * np.clip(1.3 - apart / .5, 0, 1) * np.where(count >= 3, 1, np.where(count == 2, .7, .35))
    sure = np.where(np.isfinite(f.stand), sure, 0)
    sure = np.where(rockface.bluer(colour, sure), 0, sure)
    if cell < .3:
        sure = rockface.firm(sure, cell)
    grain = np.full(f.shape, np.inf, np.float32)
    for (_, w), n in zip(seen, by):
        s = rig.shots[n]
        grain = np.where(w > .05, np.minimum(grain, np.linalg.norm(f.points() - s.eye, axis=-1) / s.f), grain)
    f.data["grain"] = np.maximum(grain, f.cell)
    f.data["light"] = np.zeros(f.shape, np.float32)
    if cell < .3:  # ledges and pits too small to be matched still show by their light
        f.data["light"], shade = rockface.from_light(colour, np.where(sure > .2, sure, 0), cell)
        f.stand = f.stand + f.data["light"]
        colour = colour * np.exp(-.4 * shade)[..., None]
    f.data.update(colour=colour, sure=sure, count=count, by=by, looks=looks, credit=[dict(file=n, **(credits or {}).get(n, {})) for n in by])
    return f


def survey(frame, reach: float = 1000, own=None) -> tuple[np.ndarray, np.ndarray, np.ndarray]:
    """The finest ground survey there is of the place, once a metre: heights and the places of its columns and rows."""
    from . import net
    from .build import locate_names
    from .raster import Grid
    from .sources import dem
    g = Grid(reach, int(reach * 2))
    try:
        cc = locate_names(frame).get("cc")
    except net.Unavailable:
        cc = None
    h = dem.ground(frame, g, cc, own).height.astype(float)
    c = -reach + (np.arange(g.n) + .5) * g.cell
    return h, c, c


def recover(folder: Path, out: Path, frame=None, survey=None, known: dict[str, Shot] | None = None, cell: float = .1, credits: dict | None = None, log=print) -> list:
    """The whole way. `survey` is the ground's heights and where its columns and rows lie (see `survey`); `known` are photos whose cameras are already solved."""
    folder, out = Path(folder), Path(out)
    files = sorted(f for f in folder.iterdir() if f.suffix.lower() in KINDS)
    work = out / "work"
    sp = read(files, work, log=log)
    log(f"{len(sp)} photos")
    todo = likely(sp)
    found = compare(sp, todo, work, log)
    focal, at = told(files, frame)
    rigs = together.solve(sp, found, focal)
    groups = []
    for r in rigs:  # the biggest group first; it often takes in the smaller ones whole
        if sum(any(n in g.shots for g in groups) for n in r.shots) < .6 * len(r.shots):
            groups.append(together.join(r, sp, found, log=log))
    rigs = groups
    log("photos that fit together: " + ", ".join(str(len(r.shots)) for r in rigs))
    faces = []
    h, x, z = survey

    def ground(X, Z):
        return ndimage.map_coordinates(h, [np.interp(Z, z, np.arange(len(z))), np.interp(X, x, np.arange(len(x)))], order=1, mode="nearest")
    lines = walls(*survey)
    skin = together.surface(*survey)
    for r in rigs:
        try:
            if known and any(n in known for n in r.shots):
                r = together.settle(r, known)  # each cliff is seated on the survey later, by itself
            else:
                r, _ = together.onto(together.by_gps(r, at, ground)[0], *skin)
        except ValueError as e:
            log(f"a group of {len(r.shots)}: {e}")
            continue
        log(f"a group of {len(r.shots)} stands on the survey")
        dots = rock(r, folder, log=log)
        for line, ring, low, high in lines:
            for bit in pieces(line, ring):
                q, d = seat(r, dots, bit, skin)
                f = None if q is None else lay(q, d, folder, bit, ring, low, high, cell, credits=credits, ground=survey)
                if f is not None:
                    faces.append(f)
                    log(f"wall {len(faces)}: {(f.data['sure'] > .4).sum() * cell ** 2:.0f} square metres seen by {len(f.data['by'])} photos")
    out.mkdir(parents=True, exist_ok=True)
    for i, f in enumerate(faces):
        rockface.save(f, out / f"face-{i}.npz", f.data["colour"], f.data["sure"], f.data["credit"], (frame.lat, frame.lon, 0.0) if frame else (0, 0, 0),
                      grain_m=f.data["grain"].astype(np.float16), light_relief=f.data["light"].astype(np.float16))
    (out / "photos.json").write_text(json.dumps(sorted({c["file"] for f in faces for c in f.data["credit"]}), indent=1))
    return faces
