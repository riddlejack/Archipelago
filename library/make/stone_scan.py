"""Real rock for the rock library: scans from Poly Haven (polyhaven.com, all of them CC0), brought to the library's form.

    python -I library/make/stone_scan.py marble_cliff_05 --look DIR   a lit picture of one, to choose by

A scan gives a colour, a height picture without a scale and a picture of which way the face looks. The scale comes out of the two: the height is
as deep as makes its slopes those that the other shows."""

from __future__ import annotations

import json
import subprocess
import sys
import tempfile
from pathlib import Path

import numpy as np
from scipy import ndimage

sys.path.insert(0, str(Path(__file__).parent))
from stone_kit import F, Slab  # noqa: E402

HELD = Path(tempfile.gettempdir()) / "photocopy-scans"


def held(url: str, to: Path) -> Path:
    HELD.mkdir(exist_ok=True)
    if not to.exists():
        part = to.with_suffix(to.suffix + ".part")
        subprocess.run(["curl", "-sSfL", "-m", "300", "-o", str(part), url], check=True)
        part.rename(to)
    return to


def listed(name: str) -> tuple[dict, dict]:
    """What files an asset has, and what is told of it."""
    return tuple(json.loads(held(f"https://api.polyhaven.com/{q}/{name}", HELD / f"{name}.{q}.json").read_text()) for q in ("files", "info"))


def fetch(name: str, res: str = "2k") -> tuple[dict[str, Path], float]:
    """The pictures of a scan, held between runs, and the metres it covers. Its height is never finer than 4k: what is finer shows in the slopes."""
    files, info = listed(name)
    fine = "jpg" if res != "2k" or "png" not in files["nor_gl"][res] else "png"
    out = {k: held(files[k][q][e]["url"], HELD / f"{name}-{k}-{q}.{e}") for k, q, e in (("Diffuse", res, "jpg"), ("Displacement", "4k" if res == "8k" else res, "png"), ("nor_gl", res, fine))}
    return out, info["dimensions"][0] / 1000


def picture(path: Path, only=None) -> np.ndarray:
    """In shares of one, `only` a piece of it if a function gives its rows and columns."""
    import cv2
    a = cv2.imread(str(path), cv2.IMREAD_UNCHANGED)
    a = a if only is None else a[np.ix_(*only(a.shape[0]))]
    a = a.astype(F) / (65535 if a.dtype == np.uint16 else 255)
    return a[..., 2::-1] if a.ndim == 3 else a


def small(a: np.ndarray, n: int) -> np.ndarray:
    k = a.shape[0] // n
    return a if k <= 1 else a[: n * k, : n * k].reshape(n, k, n, k, -1).mean((1, 3)).squeeze()


def linear(col: np.ndarray) -> np.ndarray:
    col = np.maximum(col, .02)
    return np.where(col <= .04045, col / 12.92, ((col + .055) / 1.055) ** 2.4).astype(F)


def tamed(s: Slab, col, even: float, grey: float, plain: float):
    """Colour without its broad stains (a share `even` of them), without some of its hues (`grey`), and with less of its contrast (`plain`). What
    grows on it is another's to draw: leaves and moss turn to the rock's own hue."""
    usual = lambda a: a.mean((0, 1), dtype=float).astype(F)  # so many small numbers of 32 bits do not add up right
    mean = usual(col)
    q = col / mean
    leaf = np.clip((q[..., 1] / np.maximum(np.maximum(q[..., 0], .5 * q[..., 1]), 1e-3) - 1.16) / .2, 0, 1) * np.clip((q[..., 1] / np.maximum(q[..., 2], 1e-3) - 1.2) / .3, 0, 1)
    leaf = s.blur(leaf, 1.2 * s.px)[..., None]
    col = np.maximum((q * (1 - leaf) + .85 * q.mean(-1, keepdims=True) * leaf), .04)
    light = (col @ np.array([.21, .72, .07], F))[..., None]
    k = np.clip((light - .08) / .32, 0, 1)  # what is nearly black has no hue
    col = (col * k + light * (1 - k)) * mean
    if s.n > 1024:
        broad = np.dstack([ndimage.zoom(q, s.n / 512, order=1, mode="grid-wrap", grid_mode=True) for q in np.moveaxis(Slab(512, s.size, 1).blur(small(col, 512), s.size / 7), -1, 0)])
    else:
        broad = s.blur(col, s.size / 7)
    col = col / (broad / usual(broad)) ** even
    mean = usual(col)
    light = (col / mean) @ np.array([.21, .72, .07], F)
    return ((col * (1 - grey) + light[..., None] * mean * grey) / mean) ** (1 - plain) * mean


def deepened(s: Slab, z, gx, gy):
    """How many metres the full swing of a height picture stands for: as many as make its slopes those of the other, judged where they are neither
    flat nor a sheer edge. And how much the two are alike."""
    hx, hy = s.slope(z)
    x, y = np.r_[hx.ravel(), hy.ravel()], np.r_[gx.ravel(), gy.ravel()]
    m = np.abs(y) < 1.5
    return float((x[m] * y[m]).sum() / max((x[m] ** 2).sum(), 1e-12)), float(np.corrcoef(x[m], y[m])[0, 1])


def scan(name: str, n: int = 1024, res: str = "2k", even: float = .5, turn: int = 0, grey: float = 0.0, plain: float = 0.0, cut=None):
    """Height in metres, linear colour, slope along and up it, as a `Slab` of its own size. `even` takes that much of its broad stains out, or
    a wall would show where the square repeats. `turn` lays it over by quarters, anticlockwise, `grey` takes that much of its colour away, `plain`
    that much of its contrast. `cut` takes only a piece: so many metres of it, from (x, y) in shares of the whole, joined up with itself again."""
    if cut:
        return cutting(name, n, res if res != "2k" else "4k", cut, even, turn, grey, plain)
    files, metres = fetch(name, res)
    s = Slab(n, metres, 1)
    col = linear(small(picture(files["Diffuse"]), n))
    z = picture(files["Displacement"])
    z = small(z if z.ndim == 2 else z[..., 0], n)
    nor = small(picture(files["nor_gl"]), n) * 2 - 1
    up = np.maximum(nor[..., 2], .12)
    gx, gy = -nor[..., 0] / up, -nor[..., 1] / up
    for _ in range(turn % 4):
        z, col, gx, gy = np.rot90(z), np.rot90(col), -np.rot90(gy), np.rot90(gx)
    deep, kin = deepened(s, z, gx, gy)
    return s, z * deep, tamed(s, col, even, grey, plain), (gx, gy), dict(metres=metres, deep=deep * float(np.ptp(z)), kin=kin)


# ------------------------------------------------------------------------------------------- a piece, joined up with itself

def path(cost: np.ndarray, closed: bool) -> np.ndarray:
    """The cheapest way down a strip, one step aside at most each row; `closed` ends it in the column where it began."""
    rows, wide = cost.shape

    def way(first):
        d, back = first, np.zeros(cost.shape, np.int8)
        for r in range(1, rows):
            q = np.stack([np.r_[9e9, d[:-1]], d, np.r_[d[1:], 9e9]])
            k = q.argmin(0)
            back[r], d = k - 1, cost[r] + q[k, np.arange(wide)]
        return d, back
    ends = [None]
    if closed:
        d, _ = way(cost[0])
        ends = np.argsort(d)[:: max(1, wide // 8)][:4]
    best = None
    for c in ends:
        d, back = way(cost[0] if c is None else np.where(np.arange(wide) == c, cost[0], 9e8))
        j = int(d.argmin()) if c is None else int(c)
        if best is None or d[j] < best[0]:
            p = np.zeros(rows, int)
            p[-1] = j
            for r in range(rows - 1, 0, -1):
                p[r - 1] = p[r] + back[r, p[r]]
            best = d[j], p
    return best[1]


def joined(a: np.ndarray, n: int, look: np.ndarray) -> np.ndarray:
    """`a`, n + v points each way, made n by n that join themselves: along the seam where the two sides differ least, with what is broad in it carried
    over smoothly. `look` weighs its channels for finding that seam."""
    from scipy import ndimage
    v = a.shape[0] - n
    for turn in range(2):
        low = ndimage.gaussian_filter(a, (v / 7, v / 7, 0), mode="nearest")
        high = a - low
        cost = (((high[:, :v] - high[:, n:]) * look) ** 2).sum(-1)
        p = path(ndimage.gaussian_filter(cost, 1.5) + 1e-3 * cost.mean(), turn == 1)
        x = np.arange(v)[None]
        t = np.clip((x - p[:, None]) / 5 + .5, 0, 1)[..., None]
        u = (x / (v - 1))[..., None]
        u = u * u * (3 - 2 * u)
        out = a[:, :n].copy()
        out[:, :v] = high[:, :v] * t + high[:, n:] * (1 - t) + low[:, :v] * u + low[:, n:] * (1 - u)
        a = out.transpose(1, 0, 2)
    return a


def raised(s: Slab, gx, gy):
    """The height that has these slopes, as near as one can."""
    u, w = 2 * np.pi * s.fx, -2 * np.pi * s.fy  # y runs up
    q = u * u + w * w
    q[0, 0] = 1
    t = (np.fft.rfft2(gx) * u + np.fft.rfft2(gy) * w) / (1j * q)
    t[0, 0] = 0
    return np.fft.irfft2(t, (s.n, s.n)).astype(F)


def whole(n: int, metres: float, z, col, gx, gy, even, turn, grey, plain, own=False):
    """The end of it for a piece with a margin: laid over, joined with itself, and tamed. `own` says the height has the fine shapes in it."""
    from scipy import ndimage
    for _ in range(turn % 4):
        z, col, gx, gy = np.rot90(z), np.rot90(col), -np.rot90(gy), np.rot90(gx)
    big = n / 5
    flat = lambda q: q - ndimage.gaussian_filter(q, big, mode="nearest")
    z, gx, gy = flat(z.astype(F)), flat(gx.astype(F)), flat(gy.astype(F))
    a = np.concatenate([z[..., None], col, gx[..., None], gy[..., None]], -1)
    look = np.r_[1 / max(z.std(), 1e-9), np.ones(3) / max(col.std(), 1e-9), .5 / max(gx.std(), 1e-9), .5 / max(gy.std(), 1e-9)].astype(F)
    a = joined(a, n, look)
    s = Slab(n, metres, 1)
    z, col, gx, gy = a[..., 0], np.maximum(a[..., 1:4], .002), a[..., 4], a[..., 5]
    if not own:  # what is fine in it from the slopes, what is broad from the height
        r = raised(s, gx, gy)
        z = s.blur(z, 10 * s.px) + r - s.blur(r, 10 * s.px)
    return s, z, tamed(s, col, even, grey, plain), (gx, gy)


def cutting(name, n, res, cut, even, turn, grey, plain):
    import cv2
    metres, x, y = cut
    files, of = fetch(name, res)
    m = n + n // 5

    def piece(w):
        q = np.arange(round(w * metres / of * m / n))
        return (q + round(y * w)) % w, (q + round(x * w)) % w

    def part(k):
        a = picture(files[k], piece)
        a = a[..., 0] if k == "Displacement" and a.ndim == 3 else a
        return cv2.resize(a, (m, m), interpolation=cv2.INTER_AREA if a.shape[0] > m else cv2.INTER_CUBIC)
    col, z, nor = linear(np.clip(part("Diffuse"), 0, 1)), part("Displacement"), part("nor_gl") * 2 - 1
    up = np.maximum(nor[..., 2], .12)
    gx, gy = -nor[..., 0] / up, -nor[..., 1] / up
    deep, kin = deepened(Slab(m, metres * m / n, 1), z, gx, gy)
    s, z, col, tilt = whole(n, metres, z * deep, col, gx, gy, even, turn, grey, plain, own=kin > .8 and res != "8k")
    return s, z, col, tilt, dict(metres=metres, deep=float(np.ptp(z)), kin=kin)


# ---------------------------------------------------------------------------------------- a cliff scanned in the round, laid flat

def mesh(name: str, res: str):
    """Corners, which way they look, where they lie in its picture, its triangles, its colour and its finer slopes."""
    files, _ = listed(name)
    g = files["gltf"][res]["gltf"]
    doc = json.loads(held(g["url"], HELD / f"{name}-{res}.gltf").read_text())
    got = {k: held(q["url"], HELD / f"{name}-{Path(k).name}") for k, q in g["include"].items() if "_arm_" not in k}
    raw = np.fromfile(next(p for k, p in got.items() if k.endswith(".bin")), np.uint8)

    def read(i):
        a = doc["accessors"][i]
        v, kind = doc["bufferViews"][a["bufferView"]], {5126: np.float32, 5125: np.uint32, 5123: np.uint16}[a["componentType"]]
        wide, at = {"SCALAR": 1, "VEC2": 2, "VEC3": 3, "VEC4": 4}[a["type"]], v.get("byteOffset", 0) + a.get("byteOffset", 0)
        return raw[at: at + a["count"] * wide * kind().nbytes].view(kind).reshape(-1, wide)
    out, first = [[], [], [], []], 0
    for part in (p for m in doc["meshes"] for p in m["primitives"]):
        for q, k in zip(out, ("POSITION", "NORMAL", "TEXCOORD_0")):
            q.append(read(part["attributes"][k]))
        out[3].append(read(part["indices"]).reshape(-1, 3).astype(np.int64) + first)
        first += len(out[0][-1])
    return *map(np.concatenate, out), *(picture(next(p for k, p in got.items() if q in k)) for q in ("_diff_", "_nor_gl_"))


def flattened(name: str, metres: float, at, yaw: float = 0.0, pitch: float = 0.0, n: int = 1024, res: str = "4k", even=.5, turn=0, grey=0.0, plain=0.0, raw=False):
    """As `scan`, of a square of `metres` whose lower left corner is `at` (metres), seen straight on from `yaw` degrees round it and `pitch` above."""
    import cv2
    from numba import njit
    P, N, U, I, pic, nor = mesh(name, res)
    a, b = np.radians([yaw, pitch])
    out = np.array([np.sin(a) * np.cos(b), np.sin(b), np.cos(a) * np.cos(b)])
    right = np.array([np.cos(a), 0, -np.sin(a)])
    M = np.stack([right, np.cross(out, right), out], 1).astype(F)
    P, N = P @ M, N @ M
    m = n if raw else n + n // 5
    px = metres / n / 2

    @njit
    def draw(X, Y, Z, I, w):
        z, tri, bary = np.full((w, w), -1e9, np.float32), np.full((w, w), -1, np.int64), np.zeros((w, w, 2), np.float32)
        for k in range(len(I)):
            i0, i1, i2 = I[k]
            x0, y0, x1, y1, x2, y2 = X[i0], Y[i0], X[i1], Y[i1], X[i2], Y[i2]
            d = (x1 - x0) * (y2 - y0) - (x2 - x0) * (y1 - y0)
            if d == 0:
                continue
            for i in range(max(0, int(np.ceil(min(y0, y1, y2)))), min(w - 1, int(np.floor(max(y0, y1, y2)))) + 1):
                for j in range(max(0, int(np.ceil(min(x0, x1, x2)))), min(w - 1, int(np.floor(max(x0, x1, x2)))) + 1):
                    s, t = ((j - x0) * (y2 - y0) - (x2 - x0) * (i - y0)) / d, ((x1 - x0) * (i - y0) - (j - x0) * (y1 - y0)) / d
                    if s < -1e-4 or t < -1e-4 or s + t > 1.0001:
                        continue
                    q = Z[i0] + s * (Z[i1] - Z[i0]) + t * (Z[i2] - Z[i0])
                    if q > z[i, j]:
                        z[i, j], tri[i, j], bary[i, j, 0], bary[i, j, 1] = q, k, s, t
        return z, tri, bary
    z, tri, bary = draw((P[:, 0] - at[0]) / px - .5, (at[1] + m * 2 * px - P[:, 1]) / px - .5, P[:, 2], I, m * 2)
    seen = tri >= 0
    if not seen.all():  # small gaps are filled from beside them
        from scipy import ndimage
        i, j = ndimage.distance_transform_edt(~seen, return_distances=False, return_indices=True)
        z, tri, bary = z[i, j], tri[i, j], bary[i, j]
    c, s, t = I[tri], bary[..., :1], bary[..., 1:]
    over = lambda q: q[c[..., 0]] * (1 - s - t) + q[c[..., 1]] * s + q[c[..., 2]] * t
    uv, face = over(U), over(N)
    # which way the picture runs over the rock, for the finer slopes
    e1, e2, d1, d2 = P[I[:, 1]] - P[I[:, 0]], P[I[:, 2]] - P[I[:, 0]], U[I[:, 1]] - U[I[:, 0]], U[I[:, 2]] - U[I[:, 0]]
    d = d1[:, 0] * d2[:, 1] - d2[:, 0] * d1[:, 1]
    d = np.where(np.abs(d) < 1e-12, 1e-12, d)[:, None]
    T, B = (e1 * d2[:, 1:] - e2 * d1[:, 1:]) / d, -(e2 * d1[:, :1] - e1 * d2[:, :1]) / d
    unit = lambda q: q / np.maximum(np.linalg.norm(q, axis=-1, keepdims=True), 1e-9)
    face = unit(face)
    T, B = unit(T)[tri], unit(B)[tri]
    T, B = unit(T - face * (T * face).sum(-1, keepdims=True)), unit(B - face * (B * face).sum(-1, keepdims=True))
    side = pic.shape[0]
    read = lambda q: cv2.remap(q, (uv[..., 0] % 1 * side - .5).astype(F), (uv[..., 1] % 1 * side - .5).astype(F), cv2.INTER_LINEAR, borderMode=cv2.BORDER_WRAP)
    col, f = linear(read(pic.astype(F))), read(nor.astype(F)) * 2 - 1
    look = T * f[..., :1] + B * f[..., 1:2] + face * np.maximum(f[..., 2:], .05)
    up = np.maximum(look[..., 2], .25 * np.linalg.norm(look, axis=-1))
    gx, gy = -look[..., 0] / up, -look[..., 1] / up
    z, col, gx, gy = (small(q, m).astype(F) for q in (z, col, gx, gy))
    if raw:
        return z, col, gx, gy, small(seen.astype(F), m)
    s, z, col, tilt = whole(n, metres, z, col, gx, gy, even, turn, grey, plain)
    return s, z, col, tilt, dict(metres=metres, deep=float(np.ptp(z)), kin=1.0, holes=round(1 - float(seen.mean()), 3))


if __name__ == "__main__":
    from PIL import Image
    from stone_kit import lit
    i = sys.argv.index("--look")
    for q in sys.argv[1:i]:
        s, h, col, _, said = scan(q)
        print(q, said, "mean", col.mean((0, 1)).round(3), flush=True)
        Image.fromarray(lit(s, h, col * .33 / col.mean(), exposure=.6)).save(Path(sys.argv[i + 1]) / f"{q}.jpg", quality=92)
