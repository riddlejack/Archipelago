"""More than one coat on a building. Its record says what it is made of, all of it (buildings.record); a church whose tower changes its stone from storey to storey needs one for
each. Whoever builds it says so in `mesh.coats`: a square round a middle (x, z, how it is turned, half its width) between two
heights, and what is made of what inside it; where two share a place the later one has it. Those records come after all the others, as those of flanks.py do."""
import numpy as np

from . import facades as fa


def held(m: dict) -> list[tuple]:
    return m.get("coats") or []


def inside(c: np.ndarray, box) -> np.ndarray:
    """Which of these points a coat covers."""
    x, z, a, r, y0, y1 = box
    dx, dz, k, s = c[:, 0] - x, c[:, 2] - z, np.cos(a), np.sin(a)
    return (abs(dx * k + dz * s) < r) & (abs(dz * k - dx * s) < r) & (c[:, 1] > y0) & (c[:, 1] <= y1)


def split(m: dict, F: np.ndarray, T: np.ndarray, material) -> tuple[np.ndarray, np.ndarray]:
    """Gives what lies in each a record of its own. `material(skin, colour)`: the six numbers of what it is laid in."""
    if not held(m):
        return F, T
    P, I = np.asarray(m["position"]).reshape(-1, 3), np.asarray(m["index"]).reshape(-1, 3)
    n, more, mats, back = len(F), [], [], []
    b = m["building"].copy()
    for i, box, how in reversed(held(m)):
        s = m["spans"][i]
        t = I[s[1] // 3:(s[1] + s[2]) // 3]
        c = P[t].mean(1)
        on = t[inside(c, box) & (b[t[:, 0]] == i)]
        if not len(on):
            continue
        f, q = F[i].copy(), T[i].copy()
        f[:3], f[3], f[4:7], f[7], f[8:11], f[16:19] = how["wall"], how["skin"], how["roof"], how["roof_skin"], how["trim"], how["accent"]
        w, r = material(how["skin"], how["wall"]), material(how["roof_skin"], how["roof"])
        if w is not None:
            q[:6] = w
        if r is not None:
            q[6:12] = r
        if how["skin"] == fa.SEAM:
            q[:6] = 0
        b[np.unique(on)] = n + len(more)
        more.append(f)
        mats.append(q)
        back.append(i)
    if not more:
        return F, T
    m["building"] = b
    m["flanks"] = np.concatenate([np.asarray(m["flanks"], int) if len(F) > len(m["spans"]) else np.zeros(0, int), back]).astype(int)
    return np.vstack([F, more]), np.vstack([T, mats])
