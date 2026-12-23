"""Where many photos of one place were taken from, worked out from each other (structure from motion, by pycolmap).

What comes out has no scale and no north. `settle` gives it both, from the photos whose place is known.
"""

from __future__ import annotations

import tempfile
from dataclasses import dataclass, field
from pathlib import Path

import numpy as np

from . import cracks


@dataclass
class Shot:
    """A photo with its camera. A point P is seen at u = cx + f x (1 + k1 r2 + k2 r4), with (x, y, 1) ~ R (P - eye)."""
    name: str
    size: tuple[int, int]
    R: np.ndarray  # rows: right, down, forward
    eye: np.ndarray
    f: float
    cx: float
    cy: float
    k1: float = 0.0
    k2: float = 0.0

    def bend(self, x, y):
        r = np.minimum(x * x + y * y, self.edge)  # past its edge the formula folds the world back into the picture
        k = 1 + self.k1 * r + self.k2 * r * r
        return self.cx + self.f * x * k, self.cy + self.f * y * k

    @property
    def edge(self) -> float:
        """How far out (squared, before the lens) the lens formula still runs outward."""
        q = np.roots([5 * self.k2, 3 * self.k1, 1]) if self.k2 or self.k1 else np.array([])
        q = [v.real for v in q if abs(v.imag) < 1e-9 and v.real > 0]
        return min(q, default=np.inf)

    def see(self, P: np.ndarray):
        c = (np.asarray(P, float) - self.eye) @ self.R.T
        z = c[..., 2]
        with np.errstate(divide="ignore", invalid="ignore"):
            u, v = self.bend(c[..., 0] / z, c[..., 1] / z)
        return u, v, z


@dataclass
class Rig:
    shots: dict[str, Shot]
    points: np.ndarray  # (n, 3)
    seen: list[np.ndarray] = field(default_factory=list)  # for each point, places in `names`
    names: list[str] = field(default_factory=list)
    miss: float = 0.0  # pixels, on average

    def shared(self) -> np.ndarray:
        """How many points each two photos have in common."""
        n = len(self.names)
        out = np.zeros((n, n), int)
        for s in self.seen:
            out[np.ix_(s, s)] += 1
        return out

    def moved(self, k: float, Q: np.ndarray, t: np.ndarray) -> "Rig":
        """Everything under P -> k Q P + t."""
        sh = {n: Shot(s.name, s.size, s.R @ Q.T, k * Q @ s.eye + t, s.f, s.cx, s.cy, s.k1, s.k2) for n, s in self.shots.items()}
        return Rig(sh, k * self.points @ Q.T + t, self.seen, self.names, self.miss)


def pairs(sp: dict[str, cracks.Spots], each: int = 16, least: int = 12) -> list[tuple[str, str]]:
    """Which photos to compare properly: for each, the ones that look most like it."""
    names = list(sp)
    n = len(names)
    s = np.zeros((n, n), int)
    for i in range(n):
        for j in range(i):
            s[i, j] = s[j, i] = cracks.alike(sp[names[i]], sp[names[j]])
    out = set()
    for i in range(n):
        for j in np.argsort(-s[i])[:each]:
            if s[i, j] >= least or n <= each:
                if i != j:
                    out.add((min(i, int(j)), max(i, int(j))))
    return [(names[i], names[j]) for i, j in sorted(out)]


def solve(sp: dict[str, cracks.Spots], found: dict[tuple[str, str], np.ndarray], focal: dict[str, float], least: int = 20) -> list[Rig]:
    """Cameras and points, largest group first. `focal` is each photo's lens in pixels, as far as it is known."""
    import pycolmap as pc
    pc.logging.minloglevel = 2
    with tempfile.TemporaryDirectory() as tmp:
        tmp = Path(tmp)
        db = pc.Database.open(tmp / "db")
        ids = {}
        for n, s in sp.items():
            W, H = s.size
            f = focal.get(n)
            cam = pc.Camera(model="RADIAL", width=W, height=H, params=[f or 1.1 * max(W, H), W / 2, H / 2, 0, 0])
            cam.has_prior_focal_length = f is not None
            c = db.write_camera(cam)
            ids[n] = db.write_image(pc.Image(name=n, camera_id=c))
            db.write_keypoints(ids[n], s.at.astype(np.float32) + .5)
        lines = []
        for (a, b), m in found.items():
            if len(m) >= least:
                db.write_matches(ids[a], ids[b], m.astype(np.uint32))
                lines.append(f"{a} {b}")
        db.close()
        (tmp / "pairs.txt").write_text("\n".join(lines))
        pc.verify_matches(tmp / "db", tmp / "pairs.txt")
        o = pc.IncrementalPipelineOptions()
        o.min_model_size = 3
        o.min_num_matches = least
        o.multiple_models = True
        # looking at everything together again after every tenth photo takes hours with hundreds of them
        o.ba_global_frames_ratio = o.ba_global_points_ratio = 1.3
        o.ba_global_max_num_iterations = 20
        o.ba_global_max_refinements = 2
        got = pc.incremental_mapping(tmp / "db", tmp, tmp / "out", options=o)
        rigs = [_rig(r) for r in got.values()]
    return sorted(rigs, key=lambda r: -len(r.shots))


def join(rig: Rig, sp: dict[str, cracks.Spots], found: dict[tuple[str, str], np.ndarray], least: int = 40, off: float = 5.0, rounds: int = 2, log=lambda s: None) -> Rig:
    """Place more photos in a rig that already stands: each finds its own spot from rock the others have measured. The solver
    gives up on many photos that this places in a second."""
    import pycolmap as pc
    from scipy.spatial import cKDTree
    rig = Rig(dict(rig.shots), rig.points, [np.asarray(s) for s in rig.seen], list(rig.names), rig.miss)

    def rock(n):
        """Which point each spot of a photo is, or -1."""
        s, k = rig.shots[n], rig.names.index(n)
        i = np.array([a for a, w in enumerate(rig.seen) if k in w], int)
        if len(i) < 20:
            return None
        u, v, _ = s.see(rig.points[i])
        d, j = cKDTree(np.stack([u, v], 1)).query(sp[n].at)
        return np.where(d < 2.5, i[np.minimum(j, len(i) - 1)], -1)
    for _ in range(rounds):
        have, told = {}, {}
        for (a, b), m in found.items():
            for new, old, side in ((a, b, 0), (b, a, 1)):
                if new in rig.shots or old not in rig.shots or new not in sp or len(m) < 20:
                    continue
                if old not in have:
                    have[old] = rock(old)
                if have[old] is not None:
                    p = have[old][m[:, 1 - side]]
                    told.setdefault(new, []).append((m[p >= 0, side], p[p >= 0]))
        n = len(rig.shots)
        for new, l in told.items():
            spot, p = np.concatenate([a for a, _ in l]), np.concatenate([b for _, b in l])
            spot, p = np.unique(np.stack([spot, p], 1), axis=0).T if len(p) else (spot, p)
            if len(p) < least:
                continue
            W, H = (int(q) for q in sp[new].size)
            best = None
            for f in np.geomspace(.6, 6, 14) * max(W, H):
                cam = pc.Camera(model="SIMPLE_RADIAL", width=W, height=H, params=[f, W / 2, H / 2, 0])
                e = pc.AbsolutePoseEstimationOptions()
                e.ransac.max_error = off
                got = pc.estimate_and_refine_absolute_pose(sp[new].at[spot].astype(float) + .5, rig.points[p], cam, e, {"refine_focal_length": True, "refine_extra_params": True})
                if got and (best is None or got["num_inliers"] > best[0]):
                    best = got["num_inliers"], got["cam_from_world"], [float(v) for v in cam.params], np.asarray(got["inlier_mask"], bool)
            if best is None or best[0] < least * .75 or best[0] < .4 * len(p) or not .4 * max(W, H) < best[2][0] < 40 * max(W, H) or abs(best[2][3]) > .6:
                continue
            R = np.asarray(best[1].rotation.matrix())
            f, cx, cy, k1 = best[2]
            rig.shots[new] = Shot(new, (W, H), R, -R.T @ np.asarray(best[1].translation), f, cx - .5, cy - .5, k1, 0.0)
            rig.names.append(new)
            for q in np.unique(p[best[3]]):
                rig.seen[q] = np.append(rig.seen[q], len(rig.names) - 1)
        log(f"{len(rig.shots) - n} more photos found their own spot")
        if len(rig.shots) == n:
            break
    return rig


def _rig(rec) -> Rig:
    shots, at = {}, {}
    for i, im in rec.images.items():
        if not im.has_pose:
            continue
        c = rec.cameras[im.camera_id]
        T = im.cam_from_world() if callable(im.cam_from_world) else im.cam_from_world
        f, cx, cy, k1, k2 = c.params
        if not .3 < f / max(c.width, c.height) < 40:
            continue  # no such lens
        at[i] = len(at)
        shots[im.name] = Shot(im.name, (c.width, c.height), np.asarray(T.rotation.matrix()), np.asarray(im.projection_center()), f, cx - .5, cy - .5, k1, k2)
    P, seen = [], []
    for p in rec.points3D.values():
        P.append(p.xyz)
        seen.append(np.unique([at[e.image_id] for e in p.track.elements if e.image_id in at]))
    return Rig(shots, np.array(P), seen, list(shots), float(rec.compute_mean_reprojection_error()))


def fit(a: np.ndarray, b: np.ndarray, w: np.ndarray | None = None) -> tuple[float, np.ndarray, np.ndarray]:
    """The scale, turn and move that bring points a onto points b."""
    w = np.ones(len(a)) if w is None else w
    w = w / w.sum()
    ca, cb = w @ a, w @ b
    U, S, Vt = np.linalg.svd(((b - cb) * w[:, None]).T @ (a - ca))
    D = np.diag([1, 1, np.sign(np.linalg.det(U @ Vt))])
    Q = U @ D @ Vt
    k = np.trace(np.diag(S) @ D) / (w @ ((a - ca) ** 2).sum(1))
    return k, Q, cb - k * Q @ ca


def change(a: Rig, b: Rig) -> tuple[float, np.ndarray, np.ndarray]:
    """The scale, turn and move that made rig b out of rig a."""
    pick = slice(None, None, max(1, len(a.points) // 500))
    return fit(a.points[pick], b.points[pick])


def settle(rig: Rig, known: dict[str, Shot], arm: float = 30.0) -> Rig:
    """Bring a rig onto photos whose cameras are known. Each counts as its eye and three points `arm` metres along its axes,
    so that photos from a single railing still fix which way is up."""
    names = [n for n in rig.shots if n in known]
    if not names:
        raise ValueError("none of the known photos is among them")
    eyes = lambda d: np.array([d[n].eye for n in names])
    A, B = eyes(rig.shots), eyes(known)
    spread = lambda e: np.linalg.norm(e - e.mean(0), axis=1).mean()
    k = spread(B) / max(spread(A), 1e-9)
    for _ in range(20):
        a = np.concatenate([[s.eye, *(s.eye + s.R * arm / k)] for s in (rig.shots[n] for n in names)])
        b = np.concatenate([[s.eye, *(s.eye + s.R * arm)] for s in (known[n] for n in names)])
        _, Q, _ = fit(a, b)
        ca, cb = A.mean(0), B.mean(0)
        k = float(((A - ca) @ Q.T * (B - cb)).sum() / ((A - ca) ** 2).sum())
    return rig.moved(k, Q, cb - k * Q @ ca)


def upright(rig: Rig) -> np.ndarray:
    """Which way is up in a rig that does not know: people hold cameras level, so up is square to every photo's own right."""
    right = np.array([s.R[0] for s in rig.shots.values()])
    up = -np.sum([s.R[1] for s in rig.shots.values()], 0)
    up /= np.linalg.norm(up)
    val, vec = np.linalg.eigh(right.T @ right / len(right))
    if val[1] > .02 and val[1] > 8 * val[0]:  # they look different ways: enough to tell
        v = vec[:, 0] * np.sign(vec[:, 0] @ up)
        if v @ up > .8:
            up = v
    return up


def level(rig: Rig) -> Rig:
    """The rig turned so that y is up."""
    up = upright(rig)
    a = np.cross(up, [1.0, 0, 0] if abs(up[0]) < .9 else [0, 0, 1.0])
    a /= np.linalg.norm(a)
    return rig.moved(1.0, np.stack([a, up, np.cross(a, up)]), np.zeros(3))


def by_shape(rig: Rig, h: np.ndarray, x: np.ndarray, z: np.ndarray, places: np.ndarray, eye: float = 1.7, spans: tuple[float, float] = (60.0, 1200.0),
             turns: int = 72, sizes: int = 22, top: int = 30, count: int = 220, seed: int = 0, log=lambda s: None) -> tuple[Rig, float]:
    """Scale, north and place from the shape of the land alone, for photos that do not know where they were taken. Every one of
    `places` (x and z where people stand) is tried with every heading and size, and the rock the photos saw is held against the
    survey. `spans` is how far away that rock may be. Returns the rig in the world, and the share of its rock that lies on the survey."""
    from scipy.ndimage import distance_transform_edt, map_coordinates
    r = level(rig)
    E = np.array([s.eye for s in r.shots.values()])
    me = E[np.argmin(np.linalg.norm(E - np.median(E, 0), axis=1))]
    X = r.points[np.random.default_rng(seed).permutation(len(r.points))[:count]] - me
    far = np.median(np.linalg.norm(X, axis=1))
    # how far each spot of a coarse block of air is from the ground
    cell = float(x[1] - x[0])
    step = max(1, int(round(4 / cell)))
    v = cell * step
    c = h[step // 2::step, step // 2::step]
    base, layers = float(np.floor(h.min())) - v, int((h.max() - h.min()) / v) + 14
    y = base + (np.arange(layers) + .5) * v
    hard = y[:, None, None] < c[None]
    away = np.where(hard, distance_transform_edt(hard), distance_transform_edt(~hard)).astype(np.float32) * v - v / 2
    x0, z0 = x[step // 2], z[step // 2]

    def ground(X, Z):
        return map_coordinates(h, [(Z - z[0]) / cell, (X - x[0]) / cell], order=1, mode="nearest")
    tries, stand = [], ground(places[:, 0], places[:, 1]) + eye
    ang = np.arange(turns) * 2 * np.pi / turns
    for span in np.geomspace(*spans, sizes):
        k = span / far
        for t in ang:
            co, si = np.cos(t), np.sin(t)
            Q = np.array([[co, 0, si], [0, 1, 0], [-si, 0, co]])
            P, e = k * X @ Q.T, k * (E - me) @ Q.T
            px, pz, py = places[:, :1] + P[None, :, 0], places[:, 1:] + P[None, :, 2], stand[:, None] + P[None, :, 1]
            i, j, l = ((pz - z0) / v + .5).astype(np.int32), ((px - x0) / v + .5).astype(np.int32), ((py - base) / v).astype(np.int32)
            ok = (i >= 0) & (j >= 0) & (l >= 0) & (i < c.shape[0]) & (j < c.shape[1]) & (l < layers)
            d = np.where(ok, away[np.clip(l, 0, layers - 1), np.clip(i, 0, c.shape[0] - 1), np.clip(j, 0, c.shape[1] - 1)], 99)
            tol = np.maximum(4.0, .04 * np.linalg.norm(P, axis=1))
            hit = np.clip(1 - d / tol, 0, 1).mean(1)
            off = np.abs(ground(places[:, :1] + e[None, :, 0], places[:, 1:] + e[None, :, 2]) + eye - stand[:, None] - e[None, :, 1])
            score = hit * np.clip(1 - np.median(off, 1) / 12, 0, 1)
            best = np.argsort(-score)[:3]
            tries += [(float(score[b]), k, t, int(b)) for b in best]
    tries.sort(reverse=True)
    n = max(1, int(round(3 / cell)))
    skin = surface(h[n // 2::n, n // 2::n], x[n // 2::n], z[n // 2::n])
    got, used = [], []
    for score, k, t, b in tries:
        if any(abs(np.log(k / k2)) < .2 and abs(np.angle(np.exp(1j * (t - t2)))) < .2 and np.linalg.norm(places[b] - places[b2]) < 30 for k2, t2, b2 in used):
            continue
        used.append((k, t, b))
        co, si = np.cos(t), np.sin(t)
        Q = np.array([[co, 0, si], [0, 1, 0], [-si, 0, co]])
        q = r.moved(k, Q, np.array([places[b, 0], stand[b], places[b, 1]]) - k * Q @ me)
        try:
            q, off = onto(q, *skin, reach=30, turns=20, trust=(.08, 15.0, .15), blur=.5, count=100)
        except (ValueError, np.linalg.LinAlgError):
            continue
        share = sighted(q, h, x, z)
        log(f"by shape: first {score:.2f}, then {share:.2f} of the rock where the survey has it, {off:.2f} m")
        got.append((share, q))
        if len(got) >= top:
            break
    if not got:
        raise ValueError("this land looks like nothing the photos saw")
    share, q = max(got, key=lambda g: g[0])
    return q, share


def sighted(rig: Rig, h: np.ndarray, x: np.ndarray, z: np.ndarray, near: float = .04, count: int = 1500, seed: int = 0) -> float:
    """The share of the rock that stands where the survey says a photo should see it: neither buried behind a hill nor
    hanging in the air. Points on the flat sea or beach say little and are left out."""
    from scipy.ndimage import map_coordinates
    cell = float(x[1] - x[0])
    eyes = np.array([s.eye for s in rig.shots.values()])
    rng = np.random.default_rng(seed)
    P = rig.points[rng.permutation(len(rig.points))[:count]]
    P = P[P[:, 1] > np.percentile(h, 2) + 4]
    if len(P) < 30:
        return 0.0
    e = eyes[np.argmin(np.linalg.norm(P[:, None] - eyes[None], axis=-1), 1)]
    t = np.geomspace(.03, 2.5, 160)
    Q = e[:, None] + (P - e)[:, None] * t[None, :, None]
    g = map_coordinates(h, [(Q[..., 2] - z[0]) / cell, (Q[..., 0] - x[0]) / cell], order=1, mode="constant", cval=-1e3)
    under = (Q[..., 1] < g) & (np.linalg.norm(Q - e[:, None], axis=-1) > 6)
    hit = np.where(under.any(1), t[np.argmax(under, 1)], np.inf)
    d = np.linalg.norm(P - e, axis=1)
    return float(np.mean(np.abs(hit - 1) * d < np.maximum(2.5, near * d))) * min(1.0, len(P) / 100)


def by_gps(rig: Rig, at: dict[str, tuple[float, float]], ground, eye: float = 1.7, near: float = 20.0, tries: int = 4000, seed: int = 0) -> tuple[Rig, list[str]]:
    """Scale, north and place from where phones said they were: `at` gives x and z in the world's metres, `ground(x, z)` heights.
    Returns the rig in the world and the photos whose word was good to `near` metres. Phones err by tens of metres now and
    then, so the answer is the one that most of them agree on."""
    names = [n for n in rig.names if n in at]
    if len(names) < 3:
        raise ValueError("fewer than three of the photos know where they were taken")
    r = level(rig)
    E = np.array([r.shots[n].eye for n in names])
    p, q = E[:, 0] + 1j * E[:, 2], np.array([complex(*at[n]) for n in names])
    rng = np.random.default_rng(seed)
    best, keep = 0.0, None
    for _ in range(tries):
        i, j = rng.choice(len(names), 2, replace=False)
        if abs(p[i] - p[j]) < 1e-6 or abs(q[i] - q[j]) < near:
            continue
        k = (q[i] - q[j]) / (p[i] - p[j])
        off = np.abs(k * (p - p[i]) + q[i] - q)
        score = np.sum(np.clip(1 - off / near, 0, 1))
        if score > best:
            best, keep = score, off < near
    if keep is None or keep.sum() < 3:
        raise ValueError("the photos do not agree on where they were taken")
    for _ in range(10):
        pc, qc = p[keep].mean(), q[keep].mean()
        k = np.sum(np.conj(p[keep] - pc) * (q[keep] - qc)) / np.sum(np.abs(p[keep] - pc) ** 2)
        off = np.abs(k * (p - pc) + qc - q)
        keep = off < near
    s, c, n = abs(k), k.real / abs(k), k.imag / abs(k)
    Q = np.array([[c, 0, -n], [0, 1, 0], [n, 0, c]])  # x + iz turned by k
    t = np.array([qc.real - (k * pc).real, 0, qc.imag - (k * pc).imag])
    r = r.moved(s, Q, t)
    e = np.array([r.shots[m].eye for m, ok in zip(names, keep) if ok])
    r = r.moved(1.0, np.eye(3), np.array([0, float(np.median(ground(e[:, 0], e[:, 2]) + eye - e[:, 1])), 0]))
    return r, [m for m, ok in zip(names, keep) if ok]


def onto(rig: Rig, P: np.ndarray, N: np.ndarray, reach: float = 25.0, turns: int = 40, near: np.ndarray | None = None,
         trust: tuple[float, float, float] = (.05, 6.0, .05), blur: float = .05, count: float = 300, feet=None, eye: float = 1.7) -> tuple[Rig, float]:
    """Slide a rig that is nearly right until its points lie on the survey, given as points P with normals N. Points that
    never come near (trees, people, the sea) are left out. `trust` is how far the rig may be off to begin with: its turn in
    radians, its cameras' place in metres, its size as a share.
    `feet`, heights as a function of x and z, also keeps those who took the photos standing on the ground.
    `blur` is how far off the survey itself may be, and `count` how many points speak for themselves: neighbours err together. `near` picks the points of one cliff, to seat that one better:
    what is far from every camera is always the least sure. Returns the rig and how far off its points are, the median in metres."""
    from scipy.spatial import cKDTree
    from scipy.spatial.transform import Rotation
    tree = cKDTree(P)
    lo, hi = P.min(0) - reach, P.max(0) + reach
    X = rig.points[((rig.points > lo) & (rig.points < hi)).all(1) & (True if near is None else near)]
    if len(X) < 50:
        raise ValueError("too few points fall near the survey")
    if len(X) > 20000:
        X = X[np.random.default_rng(0).choice(len(X), 20000, replace=False)]
    c = np.median([s.eye for s in rig.shots.values()], 0)  # turned and stretched about the cameras
    eyes = np.array([s.eye for s in rig.shots.values()])
    u = np.zeros(7)  # turn, move, stretch so far
    hold = 1 / np.repeat(np.array(trust), (3, 3, 1)) ** 2
    cut, off = reach, np.inf
    for turn in range(turns):
        Q, k = Rotation.from_rotvec(u[:3]).as_matrix(), np.exp(u[6])
        y = k * (X - c) @ Q.T
        Y = y + c + u[3:6]
        d, i = tree.query(Y, distance_upper_bound=max(cut, 1e-6), workers=-1)
        i = np.minimum(i, len(P) - 1)
        n = N[i]
        e = ((Y - P[i]) * n).sum(1)
        ok = d < cut
        if ok.sum() < 50:
            break
        size = max(np.median(np.abs(e[ok])), blur)
        w = 1 / (1 + (e[ok] / (2 * size)) ** 2)
        w *= count / w.sum() / size ** 2
        A = np.concatenate([np.cross(y[ok], n[ok]), n[ok], (y[ok] * n[ok]).sum(1)[:, None]], 1)
        M, b = (A * w[:, None]).T @ A + np.diag(hold), (A * w[:, None]).T @ e[ok] + hold * u
        if feet is not None:
            ye = k * (eyes - c) @ Q.T
            Ye = ye + c + u[3:6]
            hx, hz = ((feet(Ye[:, 0] + a, Ye[:, 2] + b_) - feet(Ye[:, 0] - a, Ye[:, 2] - b_)) / 4 for a, b_ in ((2, 0), (0, 2)))
            up = np.stack([-hx, np.ones(len(Ye)), -hz], 1)
            over = Ye[:, 1] - feet(Ye[:, 0], Ye[:, 2]) - eye
            s = max(np.median(np.abs(over)), 1.5)
            v = 1 / (1 + (over / (2 * s)) ** 2) / s ** 2 / max(1, len(over) / 20)
            A = np.concatenate([np.cross(ye, up), up, (ye * up).sum(1)[:, None]], 1)
            M, b = M + (A * v[:, None]).T @ A, b + (A * v[:, None]).T @ over
        u = u - np.linalg.solve(M, b)
        off = float(np.median(np.abs(e[ok])))
        cut = max(reach * .88 ** turn, 4 * off, 2.0)
    Q, k = Rotation.from_rotvec(u[:3]).as_matrix(), np.exp(u[6])
    return rig.moved(k, Q, c + u[3:6] - k * Q @ c), off


def surface(h: np.ndarray, x: np.ndarray, z: np.ndarray, step: float = 1.0) -> tuple[np.ndarray, np.ndarray]:
    """A height sheet as points with normals, as thick on its cliffs as on its flats. `x` and `z` are the columns' and rows' places."""
    dx, dz = float(x[1] - x[0]), float(z[1] - z[0])
    gz, gx = np.gradient(h, dz, dx)
    N = np.stack([-gx, np.ones_like(h), -gz], -1)
    N /= np.linalg.norm(N, axis=-1, keepdims=True)
    Z, X = np.meshgrid(z, x, indexing="ij")
    P = np.stack([X, h, Z], -1)
    out, nor = [P.reshape(-1, 3)], [N.reshape(-1, 3)]
    for a, b, m, n in ((P[:, :-1], P[:, 1:], N[:, :-1], N[:, 1:]), (P[:-1], P[1:], N[:-1], N[1:])):
        gap = np.linalg.norm(b - a, axis=-1)
        a, b, m, n, gap = a[gap > 2 * step], b[gap > 2 * step], m[gap > 2 * step], n[gap > 2 * step], gap[gap > 2 * step]
        many = np.minimum((gap / step).astype(int), 200)
        i = np.repeat(np.arange(len(gap)), many)
        f = (np.arange(len(i)) - np.repeat(np.cumsum(many) - many, many) + 1) / (many[i] + 1)
        out.append(a[i] + (b - a)[i] * f[:, None])
        v = m[i] + (n - m)[i] * f[:, None]
        nor.append(v / np.linalg.norm(v, axis=1, keepdims=True))
    return np.concatenate(out), np.concatenate(nor)
