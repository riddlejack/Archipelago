"""Houses of a built world whose walls end with no roof over them, told by looking straight down on each: python3 tools/bench/roofless.py WORLD [...] [--far]

Above every point inside a house's outline, half a metre in from its walls, there has to be something that faces the sky, higher than two metres over its foot."""
import sys
from pathlib import Path

import numpy as np
import shapely

sys.path.insert(0, str(Path(__file__).resolve().parents[2]))
from photocopy.__main__ import load  # noqa: E402

FEW = .85  # the share of its points that has to be covered


def over(T: np.ndarray, P: np.ndarray) -> np.ndarray:
    """How high the topmost of these triangles (n, 3, 3) stands over each point (m, 2); -inf where none does."""
    a, b, c = T[:, 0], T[:, 1], T[:, 2]
    den = (b[:, 2] - c[:, 2]) * (a[:, 0] - c[:, 0]) + (c[:, 0] - b[:, 0]) * (a[:, 2] - c[:, 2])
    keep = abs(den) > 1e-6
    a, b, c, den = a[keep], b[keep], c[keep], den[keep]
    out = np.full(len(P), -np.inf)
    for k in range(0, len(a), 4000):
        A, B, C, D = a[k:k + 4000, None], b[k:k + 4000, None], c[k:k + 4000, None], den[k:k + 4000, None]
        x, z = P[None, :, 0], P[None, :, 1]
        u = ((B[..., 2] - C[..., 2]) * (x - C[..., 0]) + (C[..., 0] - B[..., 0]) * (z - C[..., 2])) / D
        v = ((C[..., 2] - A[..., 2]) * (x - C[..., 0]) + (A[..., 0] - C[..., 0]) * (z - C[..., 2])) / D
        w = 1 - u - v
        y = np.where((u >= -1e-4) & (v >= -1e-4) & (w >= -1e-4), u * A[..., 1] + v * B[..., 1] + w * C[..., 1], -np.inf)
        out = np.maximum(out, y.max(0, initial=-np.inf))
    return out


def look(world: Path, far: bool = False) -> list[tuple]:
    w = load(world)
    b, prints = w.data["buildings"], w.data["footprints"]
    V, I, N = b["position"], b["index"].reshape(-1, 3), b["normal"]
    up, bad = lambda t: t[N[t[:, 0], 1] > .15], []
    tree = {}
    for s, face in zip(b["spans"], w.data["faces"]):
        lo, hi = np.array(s[3:6], float), np.array(s[6:9], float)
        if not far and np.hypot((lo[0] + hi[0]) / 2, (lo[2] + hi[2]) / 2) > 420:
            continue
        tree.setdefault(s[0], []).append((s, face, lo, hi))
    keys = w.data.get("footprint_keys") or []
    outline = {}
    for k, p in zip(keys, prints):
        outline.setdefault(k if isinstance(k, str) else k[0], p if hasattr(p, "geom_type") else next(q for q in p if hasattr(q, "geom_type")))
    for name, parts in tree.items():
        poly = outline.get(name)
        if poly is None or poly.area < 25:
            continue
        core = poly.buffer(-.5)
        if core.is_empty:
            continue
        x0, z0, x1, z1 = core.bounds
        g = max(.8, np.sqrt(poly.area) / 14)
        X, Z = np.meshgrid(np.arange(x0 + g / 2, x1, g), np.arange(z0 + g / 2, z1, g))
        P = np.column_stack([X.ravel(), Z.ravel()])
        P = P[shapely.contains_xy(core, P[:, 0], P[:, 1])]
        T = np.concatenate([V[up(I[s[1] // 3:(s[1] + s[2]) // 3])] for s, *_ in parts])
        if not len(P):
            continue
        y = over(T, P) if len(T) else np.full(len(P), -np.inf)
        share = float((y > min(q[2][1] for q in parts) + 2).mean())
        if share < FEW:
            bad.append((round(share, 2), parts[0][1], round(poly.area), [round(float(v), 1) for v in poly.centroid.coords[0]], name))
    print(f"{world.name}: {len(bad)} of {len(tree)} houses lack part of their roof")
    return sorted(bad)


if __name__ == "__main__":
    for a in [a for a in sys.argv[1:] if not a.startswith("--")]:
        for q in look(Path(a), "--far" in sys.argv)[:14]:
            print("  ", *q)
