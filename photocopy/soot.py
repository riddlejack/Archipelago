"""What rain and smoke have drawn on a great old building: every place on its stone learns how far under a ledge it lies.

A wall of one tone is a model of a wall. On a real one a black crust sits under each string course, cornice and sill where no rain comes, runs down from it
in tongues and gives out some metres below, and what stands free above is washed pale. The page draws that (bridges.ts, `crust`), but only the builder knows where the
ledges are: here they are found among the faces that look up or down, walls are cut through where one passes in front of them, and each corner is told how many metres it lies below the next one up.
"""

from __future__ import annotations

import math

import numpy as np

from . import kit as K

CODE = -1.02e4  # it goes where a pier in a river has the water's height; metres below the ledge are taken away from it
FREE = 60.0  # nothing hangs over it
SAYS = 101.0  # (one more than a hundred, or rounding would make the ledge itself free)
CELL = .5  # metres of the plan in which a ledge is looked for
FAR = 14.0  # as far down as a ledge still tells
OUT = (.12, .45, .9)  # how far before a wall one looks
LONG = 1.1  # metres: what is shorter is the hood of a window, and no ledge
GAP = 1.1  # metres: two ledges closer than this are one


def _key(x, z):
    return (np.floor(np.asarray(x) / CELL).astype(np.int64) + 200000) * 400001 + np.floor(np.asarray(z) / CELL).astype(np.int64) + 200000


class Ledges:
    """The heights of all ledges over each half metre of the plan."""

    def __init__(self, P: np.ndarray, T: np.ndarray, up: np.ndarray):
        flat = T[np.abs(up) > .35]
        Q = P[flat]
        x, y, z = [], [], []
        size = np.ptp(Q[:, :, [0, 2]], axis=1).max(1) if len(Q) else np.zeros(0)
        for most in (1.0, 4.0, 16.0, 64.0):  # small faces need few points to cover them
            on = (size <= most) & (size > most / 4 if most > 1 else size > .05)
            n = int(math.ceil(most / CELL * 1.2)) + 1
            a, b = np.meshgrid(np.linspace(0, 1, n), np.linspace(0, 1, n))
            ok = a + b <= 1 + 1e-9
            a, b = a[ok][:, None, None], b[ok][:, None, None]
            q = Q[on]
            if not len(q):
                continue
            for s in range(0, len(q), 4000):
                r = q[s:s + 4000]
                p = (r[:, 0] + a * (r[:, 1] - r[:, 0]) + b * (r[:, 2] - r[:, 0])).reshape(-1, 3)
                x.append(p[:, 0]); y.append(p[:, 1]); z.append(p[:, 2])
        if not x:
            self.cells, self.flat = np.zeros(0, np.int64), np.zeros(0)
            return
        key, y = _key(np.concatenate(x), np.concatenate(z)), np.round(np.concatenate(y) * 10).astype(np.int64)
        both = np.unique(np.column_stack([key, y]), axis=0)
        self.cells, at = np.unique(both[:, 0], return_inverse=True)
        self.flat = at.ravel() * 1e5 + (both[:, 1] / 10 + 1e4)

    def over(self, x, y, z) -> np.ndarray:
        """How high the next ledge above each of these places is, or infinity."""
        out = np.full(len(x), np.inf)
        if not len(self.cells):
            return out
        k = _key(x, z)
        i = np.clip(np.searchsorted(self.cells, k), 0, len(self.cells) - 1)
        there = self.cells[i] == k
        want = i * 1e5 + (np.asarray(y) + 1e4)
        j = np.searchsorted(self.flat, want)
        ok = there & (j < len(self.flat))
        got = self.flat[np.minimum(j, len(self.flat) - 1)] - i * 1e5 - 1e4
        ok &= got < 5e4
        out[ok] = got[ok]
        return out


def _shelves(Q: np.ndarray) -> np.ndarray:
    """What of the faces that look up or down is long enough to be a ledge along a wall: middle x and z, the way it runs, half its length, its underside."""
    E = np.stack([Q[:, (k + 1) % 3] - Q[:, k] for k in range(3)], 1)
    level = np.where(np.abs(E[:, :, 1]) < .05, np.hypot(E[:, :, 0], E[:, :, 2]), 0)
    k = level.argmax(1)
    r = np.arange(len(Q))
    ok = level[r, k] > LONG
    e = E[r, k][ok]
    L = level[r, k][ok]
    a = Q[r, k][ok]
    return np.column_stack([a[:, 0] + e[:, 0] / 2, a[:, 2] + e[:, 2] / 2, e[:, 0] / L, e[:, 2] / L, L / 2, a[:, 1]])


def _along(some: np.ndarray, n, way, off) -> list[tuple[float, float, float]]:
    """The ledges that stand out before the wall that looks `n` and lies `off` along that: from, to and how high, each run of them once."""
    d = some[:, 0] * n[0] + some[:, 1] * n[1] - off
    on = some[(d > -.12) & (d < 1.3) & (np.abs(some[:, 2] * way[0] + some[:, 3] * way[1]) > .97)]
    if not len(on):
        return []
    s = on[:, 0] * way[0] + on[:, 1] * way[1]
    rows, out = np.column_stack([s - on[:, 4], s + on[:, 4], on[:, 5]]), []
    for a, b, y in rows[np.lexsort((rows[:, 0], rows[:, 2]))]:  # (from the lowest up: a moulding is one ledge, however many edges it has)
        for q in out:
            if y - q[2] < GAP and a < q[1] + .3 and b > q[0] - .3:
                q[0], q[1] = min(a, q[0]), max(b, q[1])
                break
        else:
            out.append([a, b, y])
    return [tuple(q) for q in out if q[1] - q[0] > LONG]


def _cut(piece: list, k: int, at: float) -> tuple[list, list]:
    """A flat piece on either side of a line: `k` 1 for a level, 0 for an upright one."""
    low, high = [], []
    for p, q in zip(piece, piece[1:] + piece[:1]):
        if p[k] <= at:
            low.append(p)
        if p[k] >= at:  # (a corner on the very line belongs to both sides: the upper piece had lost it, and showed a sliver of sky)
            high.append(p)
        if (p[k] - at) * (q[k] - at) < 0:
            m = p + (q - p) * ((at - p[k]) / (q[k] - p[k]))
            low.append(m); high.append(m)
    return low, high


def lay(M: K.Kit, since: int = 0) -> int:
    """Tells the stone of a finished kit, from its corner `since` on, what lies over it. How many walls were cut."""
    if not M.T:
        return 0
    stone = np.array([s == K.STONE for s in M.S]) & (np.asarray(M.F, float) == M.water)
    stone[:since] = False
    return _lay(M, stone, stone)


def house(M, walls: tuple, trim: int, clean: bool = False, ground: float = -math.inf) -> int:
    """The same for a church or a castle that is built as houses are (buildings.Mesh): there a wall's second number across it is free, and says it as `SAYS` and the metres.
    `clean`: where there was never much smoke, a hundred more. `ground`: what juts out less than a man's height above it is a plinth, and rain splashes that clean."""
    if not M.T:
        return 0
    kind = np.asarray(M.K)
    own = np.isin(kind, walls)
    M.F = [0.0] * len(M.P)
    cuts = _lay(M, own, (own | (kind == trim)) & (np.asarray(M.P, float)[:, 1] > ground + 2.4))
    for i, (f, k) in enumerate(zip(M.F, M.K)):
        if f and k in walls:
            M.U[i] = (M.U[i][0], SAYS + (100 if clean else 0) + CODE - f)
    del M.F
    return cuts


def _lay(M, stone: np.ndarray, ledge: np.ndarray) -> int:
    P, N, T = np.asarray(M.P, float), np.asarray(M.N, float), np.asarray(M.T, np.int64)
    up, own = N[T][:, :, 1].mean(1), stone[T].all(1)
    juts = ledge[T].all(1)
    lying, wall = juts & (np.abs(up) > .35), np.flatnonzero(own & (np.abs(up) <= .35))
    if not len(wall):
        return 0
    led, some = Ledges(P, T[juts], up[juts]), _shelves(P[T[lying]])
    Q, n = P[T[wall]], N[T[wall]].mean(1)[:, [0, 2]]
    n /= np.maximum(np.linalg.norm(n, axis=1, keepdims=True), 1e-6)
    way = np.column_stack([-n[:, 1], n[:, 0]])
    s = np.einsum("ijk,ik->ij", Q[:, :, [0, 2]], way)
    mid, hi, lo = Q.mean(1), Q[:, :, 1].max(1), Q[:, :, 1].min(1)
    big = (np.ptp(s, axis=1) > .6) & (hi - lo > .6)
    taken, again, new, gone, cuts = {}, {}, [], np.zeros(len(T), bool), 0

    def corner(i: int, d: float) -> int:
        """That corner, `d` metres under its ledge: the same one, or another like it where it is told of two."""
        if i not in taken:
            taken[i] = d
            M.F[i] = CODE - d
            return i
        if abs(taken[i] - d) < .5:
            return i
        if (k := again.get((i, round(d)))) is None:
            k = again[i, round(d)] = _copy(M, i, M.P[i], M.N[i], M.U[i])
            M.F[k] = CODE - d
        return k

    # small pieces, shafts and carving: whatever is over their middle
    y0 = np.minimum.reduce([led.over(mid[:, 0] + n[:, 0] * o, hi - .02, mid[:, 2] + n[:, 1] * o) for o in OUT])
    for t in np.flatnonzero(~big):
        i3 = T[wall[t]]
        e = y0[t] if y0[t] - hi[t] < FAR else np.inf
        M.T[wall[t]] = tuple(corner(int(i), min(max(e - P[i][1], 0.0), FREE)) for i in i3)
    # walls, plane by plane: cut along every ledge that passes before them, and at its ends
    planes: dict = {}
    for t in np.flatnonzero(big):
        off = float(mid[t, 0] * n[t, 0] + mid[t, 2] * n[t, 1])
        planes.setdefault((round(math.degrees(math.atan2(n[t, 1], n[t, 0])) / 2), round(off * 2)), []).append(t)
    for group in planes.values():
        t0 = group[0]
        N0, W0 = n[t0], way[t0]
        rows = _along(some, N0, W0, float(mid[t0, 0] * N0[0] + mid[t0, 2] * N0[1]))
        for t in group:
            i3 = [int(i) for i in T[wall[t]]]
            S = P[i3][:, [0, 2]] @ W0
            a, b = S.min(), S.max()
            over = [r for r in rows if r[0] < b - .05 and r[1] > a + .05 and lo[t] < r[2] < hi[t] + FAR]
            pieces = [[np.array([u, *M.P[i], *M.N[i], *M.U[i][:2]], float) for u, i in zip(S, i3)]]
            for x in sorted({round(v, 2) for r in over for v in r[:2] if a + .05 < v < b - .05}):
                pieces = [q for p in pieces for q in _cut(p, 0, x) if len(q) > 2]
            done = []
            for p in pieces:
                u = sum(q[0] for q in p) / len(p)
                ys = sorted({r[2] for r in over if r[0] - .02 < u < r[1] + .02})
                for y in ys:
                    if min(q[2] for q in p) < y - .01 and max(q[2] for q in p) > y + .01:
                        low, p = _cut(p, 2, y)
                        if len(low) > 2:
                            done.append((low, y))
                    if len(p) < 3:
                        break
                if len(p) > 2:
                    top = max(q[2] for q in p)
                    done.append((p, next((y for y in ys if y > top - .02), np.inf)))
            if len(done) == 1:
                M.T[wall[t]] = tuple(corner(i, min(max(done[0][1] - M.P[i][1], 0.0), FREE)) for i in i3)
                continue
            gone[wall[t]] = True
            cuts += 1
            for p, e in done:
                ks = []
                for q in p:
                    ks.append(_copy(M, i3[0], tuple(map(float, q[1:4])), tuple(map(float, q[4:7])), tuple(map(float, q[7:9]))))
                    M.F[ks[-1]] = CODE - min(max(e - q[2], 0.0), FREE)
                new += [(ks[0], ks[i], ks[i + 1]) for i in range(1, len(ks) - 1)]
    M.T = [q for q, g in zip(M.T, gone) if not g] + new
    for t in np.flatnonzero(lying & own):  # what looks at the sky is washed, and what looks down never is
        for i in T[t]:
            if int(i) not in taken:
                taken[int(i)] = 0.0
                M.F[int(i)] = CODE - (FREE if up[t] > 0 else 0.0)
    return cuts


def _copy(M, i: int, p, n, u) -> int:
    M.P.append(p); M.N.append(n); M.U.append(u)
    for k in ("K", "R", "S", "C", "G", "F"):
        if (row := getattr(M, k, None)) is not None:
            row.append(row[i])
    return len(M.P) - 1
