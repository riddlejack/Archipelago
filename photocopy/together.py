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
        r = x * x + y * y
        k = 1 + self.k1 * r + self.k2 * r * r
        return self.cx + self.f * x * k, self.cy + self.f * y * k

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


def _rig(rec) -> Rig:
    shots, at = {}, {}
    for i, im in rec.images.items():
        if not im.has_pose:
            continue
        c = rec.cameras[im.camera_id]
        T = im.cam_from_world() if callable(im.cam_from_world) else im.cam_from_world
        f, cx, cy, k1, k2 = c.params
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


def by_gps(rig: Rig, at: dict[str, tuple[float, float]], ground, eye: float = 1.7, near: float = 20.0, tries: int = 4000, seed: int = 0) -> tuple[Rig, list[str]]:
    """Scale, north and place from where phones said they were: `at` gives x and z in the world's metres, `ground(x, z)` heights.
    Returns the rig in the world and the photos whose word was good to `near` metres. Phones err by tens of metres now and
    then, so the answer is the one that most of them agree on."""
    names = [n for n in rig.names if n in at]
    if len(names) < 3:
        raise ValueError("fewer than three of the photos know where they were taken")
    up = upright(rig)
    a = np.cross(up, [1.0, 0, 0] if abs(up[0]) < .9 else [0, 0, 1.0])
    a /= np.linalg.norm(a)
    level = np.stack([a, up, np.cross(a, up)])  # rows: right-handed, y up
    r = rig.moved(1.0, level, np.zeros(3))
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
         trust: tuple[float, float, float] = (.05, 6.0, .05)) -> tuple[Rig, float]:
    """Slide a rig that is nearly right until its points lie on the survey, given as points P with normals N. Points that
    never come near (trees, people, the sea) are left out. `trust` is how far the rig may be off to begin with: its turn in
    radians, its cameras' place in metres, its size as a share. `near` picks the points of one cliff, to seat that one better:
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
    u = np.zeros(7)  # turn, move, stretch so far
    hold = 1 / np.repeat(np.array(trust), (3, 3, 1)) ** 2
    cut, off = reach, np.inf
    for turn in range(turns):
        Q, k = Rotation.from_rotvec(u[:3]).as_matrix(), np.exp(u[6])
        y = k * (X - c) @ Q.T
        Y = y + c + u[3:6]
        d, i = tree.query(Y)
        n = N[i]
        e = ((Y - P[i]) * n).sum(1)
        ok = d < cut
        if ok.sum() < 50:
            break
        size = max(np.median(np.abs(e[ok])), .05)
        w = 1 / (1 + (e[ok] / (2 * size)) ** 2)
        w *= 300 / w.sum() / size ** 2  # neighbours err together: they count as a few hundred at most
        A = np.concatenate([np.cross(y[ok], n[ok]), n[ok], (y[ok] * n[ok]).sum(1)[:, None]], 1)
        u = u - np.linalg.solve((A * w[:, None]).T @ A + np.diag(hold), (A * w[:, None]).T @ e[ok] + hold * u)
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
