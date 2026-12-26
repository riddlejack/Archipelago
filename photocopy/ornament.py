"""What grand buildings are put together from: mouldings, columns, openings, balustrades, domes, spires, crosses.

Everything here adds triangles to a buildings.Mesh. Sizes are metres; `d` is the way a wall runs, left to right seen from
outside, and its outside is (-dz, dx). Round things get as many sides as their size calls for, and smooth normals.
"""

from __future__ import annotations

import math
import re
from functools import lru_cache
from pathlib import Path

import numpy as np
import shapely

# what a triangle is made of, as in buildings.py, and more that few but landmarks have
WALL, PITCHED, LEVEL, BLANK, TRIM, IRON, ACCENT, TIMBER, SHEET, GILT, LAMP, GLASS, BRICKS = range(13)
HOLE = 19  # the dark inside, seen through an opening with nothing in it
TAU = 2 * math.pi


def out(d):
    return -d[1], d[0]


def at(a, d, u, o=0.0):
    """u metres along a wall from a, o metres out from it."""
    return a[0] + d[0] * u - d[1] * o, a[1] + d[1] * u + d[0] * o


def afford(M, what: str, n: int, most: int) -> bool:
    """Spend n of what one building may have of a costly thing; past the limit it gets the plain kind."""
    spent = M.__dict__.setdefault("spent", {})
    if spent.get(what, 0) + n > most:
        return False
    spent[what] = spent.get(what, 0) + n
    return True


def sides_for(r: float, fine: bool = True) -> int:
    """Sides that keep a round thing round from as near as anybody gets."""
    n = 6 + 9 * math.sqrt(max(r, 0.02)) + 18 * min(max(r - 0.7, 0), 1) if fine else 6 + 4 * math.sqrt(max(r, 0.02))
    return int(min(40, max(6, round(n / 2) * 2)))


# ---------------------------------------------------------------------------------------------------- plain pieces

def pane(M, pts, kind, away=None):
    """A flat face in space. `away` is a point it faces from; roofs hang their tiles from its top edge."""
    p = [tuple(map(float, q)) for q in pts]  # (plain numbers: a town has millions of these, and an array of three is slow)
    x0, y0, z0 = p[0]
    nx = ny = nz = 0.0
    for (ax, ay, az), (bx, by, bz) in zip(p[1:], p[2:]):
        ax, ay, az, bx, by, bz = ax - x0, ay - y0, az - z0, bx - x0, by - y0, bz - z0
        nx, ny, nz = nx + ay * bz - az * by, ny + az * bx - ax * bz, nz + ax * by - ay * bx
    l = math.sqrt(nx * nx + ny * ny + nz * nz)
    if l < 1e-6:
        return
    nx, ny, nz, k = nx / l, ny / l, nz / l, len(p)
    cx, cy, cz = sum(q[0] for q in p) / k, sum(q[1] for q in p) / k, sum(q[2] for q in p) / k
    if away is not None and (cx - away[0]) * nx + (cy - away[1]) * ny + (cz - away[2]) * nz < 0:
        p, nx, ny, nz = p[::-1], -nx, -ny, -nz
    h = math.hypot(nx, nz)
    tx, tz = (nz / h, -nx / h) if h > 1e-3 else (1.0, 0.0)
    bx, by, bz = ny * tz, nz * tx - nx * tz, -ny * tx
    u0, v0 = (cx * tx + cz * tz) // 8 * 8 - 80, (cx * bx + cy * by + cz * bz) // 8 * 8 - 80
    M.face(p, (nx, ny, nz), kind, [(q[0] * tx + q[2] * tz - u0, -(q[0] * bx + q[1] * by + q[2] * bz - v0) + 160) for q in p])


def sheet(M, P, N, kind, uv=None):
    """A curved surface: m x n points with their normals, corners shared between neighbours."""
    m, n = P.shape[:2]
    o = len(M.P)
    M.P += [tuple(p) for p in P.reshape(-1, 3).tolist()]
    M.dress(kind, P.size // 3)
    M.N += [tuple(p) for p in N.reshape(-1, 3).tolist()]
    M.U += [tuple(p) for p in uv.reshape(-1, 2).tolist()] if uv is not None else [(0.0, 0.0)] * (m * n)
    M.K += [kind] * (m * n)
    M.R += [0] * (m * n)
    i, k = np.meshgrid(np.arange(m - 1), np.arange(n - 1), indexing="ij")
    a, b, c, e = (i * n + k).ravel(), (i * n + n + k).ravel(), (i * n + n + k + 1).ravel(), (i * n + k + 1).ravel()
    Q = P.reshape(-1, 3)
    for t in (np.column_stack([a, b, c]), np.column_stack([a, c, e])):
        ar = np.linalg.norm(np.cross(Q[t[:, 1]] - Q[t[:, 0]], Q[t[:, 2]] - Q[t[:, 0]]), axis=1)
        M.T += [tuple(q) for q in (t[ar > 1e-7] + o).tolist()]


ROUND = 400.0  # what is turned says so by how far along it lies: the page then wraps its stone round it (facade.ts)
CUT = 600.0  # and what is carved (library/make/carved.py) by this and forty times the daylight that reaches it


@lru_cache(None)
def _pack() -> dict:
    with np.load(Path(__file__).parent / "library" / "carved.npz") as z:
        return {k: z[k] for k in z.files}


def carved(M, name: str, c, y: float, way, scale, kind=TRIM):
    """A figure or a capital from the library, standing at c on y. `way` is where its face looks, `scale` its size across, up and out."""
    z = _pack()
    p, n = z[name + "p"] / 20000 * (10 if name[1:] in ("c", "q") else 1), z[name + "n"] / 127
    l = math.hypot(*way)
    f, g = (way[0] / l, way[1] / l), (-way[1] / l, way[0] / l)  # out, and across: to its left, the viewer's right
    turn = lambda q: np.stack([-g[0] * q[:, 0] + f[0] * q[:, 2], q[:, 1], -g[1] * q[:, 0] + f[1] * q[:, 2]], 1)
    sx, sy, sz = scale
    P, N = turn(p * (sx, sy, sz)) + (c[0], y, c[1]), turn(n / (sx, sy, sz))
    N /= np.maximum(np.linalg.norm(N, axis=1, keepdims=True), 1e-9)
    o = len(M.P)
    M.P += [tuple(q) for q in P.tolist()]
    M.dress(kind, len(P))
    M.N += [tuple(q) for q in N.tolist()]
    M.U += [(CUT + 40 * a / 255, 1.0 if getattr(M, "plain", False) is True else 0.0) for a in z[name + "a"].tolist()]
    M.K += [kind] * len(P)
    M.R += [0] * len(P)
    t = z[name + "t"].astype(int) + o
    M.T += [tuple(q) for q in (t if sx > 0 else t[:, ::-1]).tolist()]  # one less than nothing across is its mirror image


def lathe(M, c, profile, sides=16, kind=TRIM, start=0.0, sweep=TAU, crease=0.6, lobes=0, depth=0.0):
    """A round thing with smooth sides, from (radius, height) going up. Turns sharper than `crease` stay edges.
    `lobes` ribs it like a melon, `depth` of its radius deep."""
    q = [np.array(p, float) for p in profile]
    q = [p for i, p in enumerate(q) if i == 0 or np.hypot(*(p - q[i - 1])) > 1e-4]
    if len(q) < 2:
        return
    d = [(b - a) / np.hypot(*(b - a)) for a, b in zip(q, q[1:])]
    n = [np.array([s[1], -s[0]]) for s in d]
    a = start + np.arange(sides + 1) * sweep / sides
    ca, sa = np.cos(a), np.sin(a)
    f = 1 + depth * (np.abs(np.cos(a * lobes / 2)) - 1) if lobes else np.ones_like(a)
    runs, run = [], [0]
    for i in range(1, len(q) - 1):  # smooth stretches between the edges
        run.append(i)
        if math.acos(min(1, max(-1, float(d[i - 1] @ d[i])))) > crease:
            runs.append(run)
            run = [i]
    runs.append(run + [len(q) - 1])
    v = np.cumsum([0] + [np.hypot(*(y - x)) for x, y in zip(q, q[1:])])
    for r in runs:
        N = []
        for k, i in enumerate(r):
            w = n[r[k - 1]] if k == len(r) - 1 else n[i] if k == 0 else n[r[k - 1]] + n[i]
            N.append(w / max(np.hypot(*w), 1e-9))
        P3 = np.array([[(c[0] + x * q[i][0] * g, q[i][1], c[1] + z * q[i][0] * g) for x, z, g in zip(ca, sa, f)] for i in r])
        N3 = np.array([[(x * m[0], m[1], z * m[0]) for x, z in zip(ca, sa)] for m in N])
        big = max(float(q[i][0]) for i in r)
        mark = ROUND if sweep * big < 180 else 0.0
        own = (abs(c[0]) * 7.3 + abs(c[1]) * 3.1) % 1 if kind == TRIM and mark else 0.0  # no two columns are of the same blocks
        # the page wraps it by height: where the outline runs flat, the way along it is longer than it climbs, and what is laid on it would smear
        uv = np.array([[(mark + own * 9 + (t - start) * big, (v[-1] - v[i]) % 600 if kind != TRIM else own * 60 + (max(v[i] - (q[i][1] - q[0][1]), 0.0) % 600 if mark else 0.0)) for t in a] for i in r])
        sheet(M, P3, N3, kind, uv)


def mitre(path, closed=False):
    """For each point of a path, the step that moves both its walls one metre outward."""
    p = np.asarray(path, float)
    k = len(p)
    e = (np.roll(p, -1, 0) - p) if closed else np.diff(p, axis=0)
    l = np.hypot(e[:, 0], e[:, 1])
    e /= np.maximum(l, 1e-9)[:, None]
    for i in np.flatnonzero(l < 0.03):  # the same point twice looks no way of its own
        if (l > 0.03).any():
            e[i] = e[i - 1] if i else e[np.argmax(l > 0.03)]
    n = np.column_stack([-e[:, 1], e[:, 0]])
    m = np.zeros((k, 2))
    for i in range(k):
        a = n[i - 1] if closed or i else n[0]
        b = n[i] if closed or i < k - 1 else n[-1]
        s = a + b
        q = float(s @ s) / 2
        m[i] = s / q if q > 0.3 else b
    return m


def moulding(M, path, profile, closed=False, kind=TRIM, ends=True, own=0):
    """A shape drawn along a wall: `profile` is (metres out, height) from the bottom up, `path` runs left to right seen
    from outside. This is every cornice, plinth, string course and rail. The first `own` faces of it are of the wall's own stone."""
    plain = getattr(M, "plain", False)
    p = np.asarray(path, float)
    if len(p) < 2:
        return
    m = mitre(p, closed)
    if not closed and (turns := M.__dict__.get("turns")):  # it ends where the wall turns away: cut to meet the piece that comes round the corner
        for i, j, s in ((0, 1, -1), (len(p) - 1, len(p) - 2, 1)):
            if any(math.hypot(p[i][0] - x, p[i][1] - z) < 0.12 for x, z in turns) and (L := math.hypot(*(e := (p[max(i, j)] - p[min(i, j)])))) > 0.05:
                m[i] = m[i] + e / L * s
    for i in range(len(p) if closed else len(p) - 1):
        j = (i + 1) % len(p)
        d = p[j] - p[i]
        L = math.hypot(*d)
        if L < 0.05:
            continue
        nx, nz = -d[1] / L, d[0] / L
        A = [(p[i][0] + m[i][0] * o, y, p[i][1] + m[i][1] * o) for o, y in profile]
        B = [(p[j][0] + m[j][0] * o, y, p[j][1] + m[j][1] * o) for o, y in profile]
        for k in range(len(profile) - 1):
            do, dy = profile[k + 1][0] - profile[k][0], profile[k + 1][1] - profile[k][1]
            l = math.hypot(do, dy)
            if l < 1e-4:
                continue
            q = (nx * dy / l, -do / l, nz * dy / l)
            M.plain = True if k < own else plain
            M.face([A[k], B[k], B[k + 1], A[k + 1]], q, kind, [(0, 0), (L % 600, 0), (L % 600, l), (0, l)])
    M.plain = plain
    if ends and not closed:
        for s, i, o in ((-1, 0, 0), (1, len(p) - 1, -1)):
            d = p[1] - p[0] if s < 0 else p[-1] - p[-2]
            d = d / math.hypot(*d) * s
            back = min(r for r, _ in profile)
            Q = lambda r, y: (p[i][0] + m[i][0] * r, y, p[i][1] + m[i][1] * r)
            for (r0, y0), (r1, y1) in zip(profile, profile[1:]):  # a slice for each piece that climbs: its outline goes in and out, and no fan of triangles would keep to it
                if y1 - y0 > 1e-4 and max(r0, r1) - back > 1e-3:
                    q = [Q(back, y0), Q(r0, y0), Q(r1, y1), Q(back, y1)]
                    q = q[1:] if r0 - back < 1e-3 else q[:2] + q[2:3] if r1 - back < 1e-3 else q
                    M.face(q[::-1] if s > 0 else q, (d[0], 0.0, d[1]), kind)


def rolled(M, path, profile, kind=TRIM, crease=0.5):
    """A moulding of rolls and hollows, as `moulding` but with round light on it: only turns sharper than `crease` stay edges. It turns the corners of its path,
    and its ends are left open, so they belong in a wall."""
    p, q = np.asarray(path, float), np.asarray(profile, float)
    m = mitre(p)
    d = np.diff(q, axis=0)
    d /= np.maximum(np.hypot(*d.T), 1e-9)[:, None]
    n = np.stack([d[:, 1], -d[:, 0]], 1)
    runs, run = [], [0]
    for i in range(1, len(q) - 1):
        run.append(i)
        if d[i - 1] @ d[i] < math.cos(crease):
            runs.append(run)
            run = [i]
    runs.append(run + [len(q) - 1])
    plain = getattr(M, "plain", False)
    for i in range(len(p) - 1):
        L = math.hypot(*(p[i + 1] - p[i]))
        if L < 0.01:
            continue
        e = (p[i + 1] - p[i]) / L
        for r in runs:
            w = [n[r[k - 1]] if k == len(r) - 1 else n[r[0]] if k == 0 else n[r[k - 1]] + n[r[k]] for k in range(len(r))]
            w = [v / max(np.hypot(*v), 1e-9) for v in w]
            P = np.array([[(*(c := p[j] + m[j] * q[k][0])[:1], q[k][1], c[1]) for j in (i, i + 1)] for k in r])
            N = np.array([[(-e[1] * v[0], v[1], e[0] * v[0])] * 2 for v in w])
            sheet(M, P[:, ::-1], N, kind, np.full((len(r), 2, 2), (390.0 if plain is True else 391.0, 0.0)) if plain and kind == TRIM else None)


def wire(M, a, d, u, o, line, r, kind=IRON, sides=6, closed=False):
    """A round bar bent along points (across from u, height) before a wall, o out from it."""
    p, n = np.asarray(line, float), out(d)
    if closed:
        p = np.concatenate([p, p[:1]])
    t = np.gradient(p, axis=0)
    if closed:
        t[0] = t[-1] = p[1] - p[-2]
    t /= np.maximum(np.hypot(*t.T), 1e-9)[:, None]
    c = np.arange(sides + 1) * TAU / sides
    side, up = np.cos(c), np.sin(c)
    x, y, z = p[:, :1] - t[:, 1:] * side * r, p[:, 1:] + t[:, :1] * side * r, o + r * up[None] + 0 * p[:, :1]
    P = np.stack([a[0] + d[0] * (u + x) + n[0] * z, y, a[1] + d[1] * (u + x) + n[1] * z], 2)
    N = np.stack([-d[0] * t[:, 1:] * side + n[0] * up, t[:, :1] * side, -d[1] * t[:, 1:] * side + n[1] * up], 2)
    sheet(M, P, N, kind)


def slab(M, pts, y0, y1, kind=TRIM, top=None):
    """An upright block over any outline, clockwise or not."""
    p = [tuple(v) for v in np.asarray(pts, float)]
    a = sum(p[i][0] * p[(i + 1) % len(p)][1] - p[(i + 1) % len(p)][0] * p[i][1] for i in range(len(p)))
    p = p if a < 0 else p[::-1]
    for i in range(len(p)):
        M.upright(p[i], p[(i + 1) % len(p)], y0, y1, y1, kind)
    M.level(p, y1, kind if top is None else top)


def square(c, d, l, w=None):
    """Four corners round c, anticlockwise from above the way walls run: l each way along d, w across it."""
    w = l if w is None else w
    return [(c[0] + d[0] * s * l - d[1] * t * w, c[1] + d[1] * s * l + d[0] * t * w) for s, t in ((-1, -1), (-1, 1), (1, 1), (1, -1))]


def ngon(c, r, n, start=0.0):
    a = start - np.arange(n) * TAU / n
    return [(c[0] + r * math.cos(t), c[1] + r * math.sin(t)) for t in a]


def tent(M, pts, y, apex, kind=PITCHED, over=0.0, y_over=None):
    """Flat faces from an outline up to one point, with a lip hanging over the wall by `over`."""
    p = np.asarray(pts, float)
    c = (apex[0], y, apex[2])
    if over:
        m = mitre(p, True)
        p = p + m * over
        y = y - over * 0.35 if y_over is None else y_over
    q = [(a[0], y, a[1]) for a in p]
    for i in range(len(q)):
        pane(M, [q[i], q[(i + 1) % len(q)], apex], kind, c)
    if over:
        M.level([tuple(a) for a in p], y, TRIM, up=False)


# ---------------------------------------------------------------------------------------------------- columns

# a column's foot: a thick roll, a hollow, a thin roll; how far out, and how high in the base
FOOT = [(1.30, .35), (1.37, .39), (1.40, .46), (1.37, .53), (1.29, .58), (1.24, .60), (1.18, .64), (1.15, .70), (1.18, .75), (1.22, .77), (1.25, .81), (1.22, .86), (1.13, .89), (1.05, .92), (1.0, 1.0)]


# and a flat column's, from the top of its square foot: how far out in the roll's own reach, and how high
TORUS = [(.78, 0), (.93, .03), (1.03, .10), (1.06, .18), (1.03, .26), (.93, .33), (.80, .36), (.80, .40), (.70, .42), (.55, .47), (.47, .54), (.45, .60), (.50, .66), (.62, .70), (.62, .73), (.70, .75), (.77, .80), (.77, .86), (.70, .91),
         (.58, .93), (.40, .94), (.40, .98), (.24, 1.00), (.12, 1.06), (.04, 1.14), (0, 1.26)]


def _scrolled(M, c, d, y, h, r, sides) -> None:
    """An Ionic capital: a cushion, over it a band that rolls up at both ends into a scroll, front and back, and a thin slab."""
    n = out(d)
    lathe(M, c, [(r, y), (r * 1.1, y + h * .04), (r * 1.1, y + h * .12), (r * .98, y + h * .16), (r * .98, y + h * .34), (r * 1.22, y + h * .52), (r * 1.22, y + h * .60)], sides, TRIM)
    M.box(c, d, (r * 1.30, r * 1.02), y + h * .56, y + h * .84, TRIM, under=True)
    M.box(c, d, (r * 1.42, r * 1.22), y + h * .84, y + h, TRIM, under=True)
    R, m = h * .40, 14
    P = lambda x, v, q: (c[0] + d[0] * x + n[0] * q, v, c[1] + d[1] * x + n[1] * q)
    a = np.arange(m + 1) * TAU / m
    for e in (-1, 1):
        x0, y0 = e * r * 1.30, y + h * .47
        roll = np.array([[P(x0 + R * w * math.cos(t), y0 + R * w * math.sin(t), q) for t in a] for q, w in ((-r * 1.08, 1), (-r * .5, .78), (0, .70), (r * .5, .78), (r * 1.08, 1))])
        face = np.array([[(d[0] * math.cos(t), math.sin(t), d[1] * math.cos(t)) for t in a]] * 5)
        sheet(M, roll[::-1], face, TRIM)
        for f in (-1, 1):
            q, N = f * r * 1.08, (n[0] * f, 0.0, n[1] * f)
            ring = [P(x0 + R * math.cos(t), y0 + R * math.sin(t), q) for t in a[:-1]]
            lie = np.cross(np.subtract(ring[1], ring[0]), np.subtract(ring[2], ring[1])) @ np.array(N) > 0
            M.face(ring if lie else ring[::-1], N, TRIM)
            t = np.linspace(0, 2.4 * TAU, 34)  # the scroll itself, a band that stands out from it and winds in to the eye
            k = np.stack([np.stack([x0 - e * g * np.sin(t), y0 + g * np.cos(t)], 1) for g in (R * (1 - .84 * t / t[-1]), R * (1 - .84 * t / t[-1]) - R * .11)], 1)
            for w, (i0, v0), (i1, v1) in ((-1, (0, 0.0), (0, h * .07)), (0, (0, h * .07), (1, h * .07)), (1, (1, h * .07), (1, 0.0))):  # its outer edge, its face and its inner edge
                b = np.array([[P(*k[i, i0], q + f * v0), P(*k[i, i1], q + f * v1)] for i in range(len(t))])
                rays = [N if w == 0 else (-w * d[0] * -e * math.sin(g), -w * math.cos(g), -w * d[1] * -e * math.sin(g)) for g in t]
                G = np.array([[g, g] for g in rays])
                g = np.cross(b[1:, 0] - b[:-1, 0], b[:-1, 1] - b[:-1, 0])
                sheet(M, *((b, G) if float((g * G[:-1, 0]).sum()) > 0 else (b[:, ::-1], G)), TRIM)


def column(M, c, y0, y1, r, order="corinthian", d=(1.0, 0.0), sides=None, start=0.0, sweep=TAU, fine=True, marble=False, leaves=True):
    """A column with its base and capital. `r` is half the thickness at the foot. With a sweep of less than a whole turn it
    is a column half sunk in a wall. `marble`: its shaft is of gray streaked marble, whatever the house is of. `leaves`: its capital is carved, not only a bell."""
    n = sides or sides_for(r, fine)
    n = n if sweep > 6 else max(6, round(n * sweep / TAU))
    start = math.atan2(-d[0], d[1]) if sweep > 6 else start  # the seam of its stone goes to the back
    H = y1 - y0
    base = min(r, H * 0.08)
    cap = r * (2.3 if order == "corinthian" else 0.95)
    lathe(M, c, [(r * x, y0 + base * y) for x, y in (FOOT if r > .45 else FOOT[1::3] + FOOT[-1:])] if fine else [(r * 1.3, y0 + base * 0.36), (r, y0 + base)],
          n, TRIM, start, sweep, 1.2)
    M.box(c, d, (r * 1.4, r * 1.4), y0, y0 + base * 0.37, TRIM)
    top = y1 - cap
    lathe(M, c, [(r, y0 + base), (r * 0.985, y0 + H * 0.36), (r * 0.86, top)] if fine else [(r, y0 + base), (r * 0.86, top)], n, TRIM, start, sweep, max(.6, 1.05 * TAU / n) if sweep > 6 else .6)  # (round to the eye however few its sides)
    if marble:
        k = -(n + 1) * (3 if fine else 2)
        M.U[k:] = [(u, v + 300.0) for u, v in M.U[k:]]  # (the page knows it by how high it lies)
    if order == "corinthian":
        R = r * 0.86
        size = None if not leaves else "n" if fine and r > 0.8 and M.__dict__.get("columns", 0) < 10 and afford(M, "capitals", 15500, 140000) else "f" if (fine or r > 0.5) and afford(M, "capitals", 2510, 145000) else None
        if size:
            carved(M, size + "c", c, top, (-d[1], d[0]), (R, cap / 2.5, R))
            # the block the leaves are cut from: nobody sees through a capital
            lathe(M, c, [(R * 1.02, top), (R * 1.05, top + cap * 0.30), (R * 1.14, top + cap * 0.55), (R * 1.36, top + cap * 0.80), (R * 1.44, top + cap * 0.88)], n, TRIM, start, sweep, 1.2)
        else:
            bell = [(R * 1.1, top), (R * 1.0, top + cap * 0.07), (R * 1.3, top + cap * 0.45), (R * 1.15, top + cap * 0.5), (R * 1.5, top + cap * 0.88)]
            lathe(M, c, bell if fine else [bell[0], bell[2], bell[4]], n, TRIM, start, sweep, 0.5)
            M.box(c, d, (r * 1.32, r * 1.32), y1 - cap * 0.12, y1, TRIM, under=True)
    elif order == "ionic" and n >= 10 and r > .12 and afford(M, "scrolls", 1300, 60000):
        _scrolled(M, c, d, top, cap, r * 0.86, n)
    else:
        neck = [(r * 0.86, top), (r * 0.92, top + cap * 0.12), (r * 0.87, top + cap * 0.2), (r * 0.88, top + cap * 0.42), (r * 1.16, top + cap * 0.66)]
        lathe(M, c, neck if fine else neck[3:], n, TRIM, start, sweep, 0.9)
        M.box(c, d, (r * 1.24, r * 1.24), y1 - cap * 0.36, y1, TRIM, under=True)


def strip(M, a, d, u, w, y0, y1, o, kind=TRIM):
    """The least a pilaster can be: a flat strip that stands out from the wall."""
    h, k = w / 2, [at(a, d, u - w / 2), at(a, d, u - w / 2, o), at(a, d, u + w / 2, o), at(a, d, u + w / 2)]
    for p, q in zip(k, k[1:]):
        M.upright(p, q, y0, y1, y1, kind)


def pilaster(M, a, d, u, w, y0, y1, o, rich=True):
    """A flat column on a wall, centred u along it."""
    p, q = np.asarray(at(a, d, u - w / 2), float), np.asarray(at(a, d, u + w / 2), float)
    H = y1 - y0
    base, cap = min(w * 0.5, H * 0.07), min(w * (1.0 if rich else 0.42), H * 0.14)
    if base > .16 and afford(M, "pilaster feet", 1, 260):  # a square plinth, two rolls with a hollow between them, and the shaft grows out of the last
        t, k = base * .42, min(base * .30, o * .6 + .05)
        M.ledge(p - (q - p) / w * k, q + (q - p) / w * k, y0, y0 + t, o + k)
        c = [at(a, d, u - w / 2), at(a, d, u - w / 2, o), at(a, d, u + w / 2, o), at(a, d, u + w / 2)]
        rolled(M, c, [(k * e, y0 + t + v * (base - t)) for e, v in TORUS])
        M.ledge(p, q, y0 + t, y1 - cap, o)
    else:
        M.ledge(p, q, y0, y0 + base, o * 1.35)
        M.ledge(p, q, y0 + base, y1 - cap, o)
    if rich and w > 1 and afford(M, "flat capitals", 990, 95000):
        k = min(w * 1.15, H * 0.14)
        M.ledge(at(a, d, u - w * .48), at(a, d, u + w * .48), y1 - k - .02, y1, o)
        carved(M, "nq" if w > 1.6 and afford(M, "flat capitals near", 6170, 68000) else "fq", at(a, d, u, o), y1 - k, out(d), (w * 0.5, k / 2.55, w * 0.5))
    elif rich:
        A, B = at(a, d, u - w * 0.5), at(a, d, u + w * 0.5)
        moulding(M, [A, B], [(o, y1 - cap), (o * 1.25, y1 - cap * 0.92), (o * 1.05, y1 - cap * 0.85), (o * 1.3, y1 - cap * 0.4), (o * 1.75, y1 - cap * 0.14), (o * 1.75, y1), (0, y1)], ends=True)
    else:
        M.ledge(at(a, d, u - w * 0.58), at(a, d, u + w * 0.58), y1 - cap, y1, o * 1.4)


# what stands out over a frieze: how far out, and how high, in heights of the whole entablature; the last three are the ledge the rain drips from
LEDGE = [(0, .66), (.07, .68), (.10, .71), (.10, .77), (.13, .775), (.16, .80), (.386, .80), (.386, .90), (.40, .905), (.42, .945), (.42, 1.0)]


def entablature(M, path, y, h, o, closed=False, dentils=False, back=0.0, fine=True, own=False):
    """Architrave, frieze and cornice: h high, its top edge standing out by about 0.45 h. `own`: it is of the wall's own stone, but for the ledge at the top that
    the rain washes, which is between that and the columns'."""
    k = o + h * 0.42
    if own and getattr(M, "plain", False) is False:
        M.plain = "half"
        try:
            return entablature(M, path, y, h, o, closed, dentils, back, fine, 14)
        finally:
            M.plain = False
    if not fine:
        moulding(M, path, [(o, y), (o + h * 0.05, y + h * 0.30), (o, y + h * 0.33), (o, y + h * 0.68), (k, y + h * 0.82), (k, y + h), (-back, y + h + 0.02)], closed)
        return
    moulding(M, path, [(-back, y), (o, y), (o, y + h * 0.13), (o + h * 0.03, y + h * 0.13), (o + h * 0.03, y + h * 0.27), (o + h * 0.07, y + h * 0.31), (o, y + h * 0.33), *((o + h * e, y + h * v) for e, v in LEDGE), (-back, y + h + 0.02)], closed, own=int(own))
    if dentils:
        p = np.asarray(path, float)
        for i in range(len(p) if closed else len(p) - 1):
            a, b = p[i], p[(i + 1) % len(p)]
            L = math.hypot(*(b - a))
            step = max(h * 0.13, 0.36)
            n = min(int(L / step), 90)
            if n < 2 or not afford(M, "dentils", n, 420):
                continue
            d = (b - a) / L
            for c in range(n):
                u = (c + 0.5) * L / n
                q = at(a, d, u, o + h * 0.15)
                M.box(q, d, (step * 0.27, h * 0.12), y + h * 0.70, y + h * 0.80, TRIM)


def cornice(M, path, y, h, o, closed=False, kind=TRIM):
    """The simple kind, for a house, a tower or a church wall."""
    moulding(M, path, [(0, y - h), (o * 0.35, y - h), (o * 0.4, y - h * 0.55), (o * 0.8, y - h * 0.4), (o, y - h * 0.15), (o, y), (-0.25, y + 0.03)], closed, kind)


def pediment(M, a, b, y, rise, o, h, kind=TRIM, statue=False, ledge=0.0):
    """A low gable over a front from a to b: the field, and the cornice up both slopes. o is how far the front stands out. `ledge`: how high the entablature
    under it is, if the slopes are to carry the same mouldings and blocks as that does along its top; they then start from its outer edge."""
    a, b = np.asarray(a, float), np.asarray(b, float)
    L = math.hypot(*(b - a))
    d = (b - a) / L
    n = out(d)
    c = (a + b) / 2
    P = lambda u, yy, oo: (a[0] + d[0] * u + n[0] * oo, yy, a[1] + d[1] * u + n[1] * oo)
    if ledge:
        H, K = ledge, ledge * LEDGE[-1][0]
        q = [(o + H * e, H * (v - LEDGE[0][1])) for e, v in LEDGE] + [(0, H * (1 - LEDGE[0][1]) + 0.02)]
        line = lambda x: y + rise * (x + K) / (L / 2 + K)
        M.face([P(0, y, o), P(L, y, o), P(L, line(0), o), P(L / 2, y + rise, o), P(0, line(0), o)], (n[0], 0, n[1]), kind)
        plain = getattr(M, "plain", False)
        for s in (-1, 1):
            U = lambda x: L / 2 + s * (L / 2 - x)  # x from the outer end of this slope inward
            for i, ((o0, v0), (o1, v1)) in enumerate(zip(q, q[1:])):
                M.plain = plain if i < len(q) - 5 else "half" if plain is True else plain
                mid = (o0 + o1) / 2
                pane(M, [P(U(-K), line(-K) + v0, o0), P(U(L / 2), line(L / 2) + v0, o0), P(U(L / 2), line(L / 2) + v1, o1), P(U(-K), line(-K) + v1, o1)], kind,
                     P(U(L / 4), line(L / 4) + (v0 + v1) / 2 + (0 if v1 - v0 > 1e-3 and v1 - v0 > .3 * abs(o1 - o0) else -9 if o1 < o0 else 9), mid - (9 if v1 - v0 > .3 * abs(o1 - o0) else 0)))
                if v1 - v0 > 1e-4:
                    M.face([P(U(-K), line(-K) + v0, 0), P(U(-K), line(-K) + v0, o0), P(U(-K), line(-K) + v1, o1), P(U(-K), line(-K) + v1, 0)][::1 if s < 0 else -1], (d[0] * s, 0, d[1] * s), kind)
            M.plain = plain
            step = max(H * 0.13, 0.36)
            many = int((L / 2) / step)
            if many > 1 and afford(M, "dentils", many, 560):
                for i in range(many):  # and the blocks under it, which stay upright on the slope
                    x0, x1 = ((i + e) * (L / 2) / many for e in (0.23, 0.77))
                    lo, hi, f0, f1 = H * .045, H * .145, o + H * .03, o + H * .27
                    F = [[P(U(x), line(x) + v, w) for x, v in ((x0, lo), (x1, lo), (x1, hi), (x0, hi))] for w in (f0, f1)]
                    at_ = P(U((x0 + x1) / 2), line((x0 + x1) / 2) + (lo + hi) / 2, (f0 + f1) / 2)
                    pane(M, F[1], kind, at_)
                    for j, m in ((0, 1), (1, 2), (3, 0)):
                        pane(M, [F[0][j], F[0][m], F[1][m], F[1][j]], kind, at_)
        return
    M.face([P(0, y, o), P(L, y, o), P(L / 2, y + rise, o)], (n[0], 0, n[1]), kind)
    k = h * 0.9
    for s in (0, 1):
        e, f = (-k * 0.6, L / 2) if s == 0 else (L + k * 0.6, L / 2)
        r = rise * (1 + k * 0.6 / (L / 2))
        y0, y1 = y + rise - r, y + rise
        q = [(o + k, 0), (o + k, h), (0, h)]
        A = [P(e, y0 + v, w) for w, v in q]
        B = [P(f, y1 + v, w) for w, v in q]
        away = (c[0], y - 5, c[1])
        M.face([A[0], B[0], B[1], A[1]] if s == 0 else [B[0], A[0], A[1], B[1]], (n[0], 0, n[1]), kind)
        pane(M, [A[1], B[1], B[2], A[2]], PITCHED if L > 6 else kind, away)
        pane(M, [P(e, y0, 0), P(f, y1, 0), P(f, y1, o + k), P(e, y0, o + k)], kind, (c[0], y + 1e3, c[1]))
        M.face([P(e, y0, 0), P(e, y0 + h, 0), P(e, y0 + h, o + k), P(e, y0, o + k)], (-d[0] if s == 0 else d[0], 0, -d[1] if s == 0 else d[1]), kind)


# ---------------------------------------------------------------------------------------------------- openings

def arc(w, y0, y1, arch, n=8):
    """The outline of an opening as (across, height), anticlockwise from its lower left. arch: 0 flat, 2 round, 3 pointed, 4 pointed like a flame."""
    h = w / 2
    if arch in (2, 3, 4):
        rise = h if arch == 2 else h * 1.45 if arch == 3 else h * 1.7
        rise = min(rise, (y1 - y0) * 0.8)
        s = y1 - rise
        if arch == 2:
            t = [(h * math.cos(a), s + rise * math.sin(a)) for a in np.linspace(0, math.pi, n + 1)]
        elif arch == 4:  # as in Venice: it swells out, turns inward, and ends in a tip like a flame's
            t = [(h * (.5 + .5 * math.cos(math.pi * k)) ** .72 if k < 1 else 0.0, s + rise * k) for k in np.linspace(0, 1, max(n // 2, 4) + 1)]
            t += [(-x, y) for x, y in t[-2::-1]]
        else:
            t = [(h * (1 - k) ** 0.62 if k < 1 else 0.0, s + rise * k) for k in np.linspace(0, 1, n // 2 + 1)]
            t += [(-x, y) for x, y in t[-2::-1]]
        return [(-h, y0), (h, y0)] + t if s > y0 + 0.02 else t
    return [(-h, y0), (h, y0), (h, y1), (-h, y1)]


PAINTED = 641  # where across a sheet the page paints beams instead (facade.ts): its measure is kept in centimetres, up to 655 m


def painted(M, a, b, y0, y1, bays=1):
    """The painted beam under the eaves of a palace in China and round it, seen from the side to the right of a to b: in each bay a long panel between two short ones, blue by turns with green, all of it rimmed with gold."""
    (dx, dz), l = (b[0] - a[0], b[1] - a[1]), math.hypot(b[0] - a[0], b[1] - a[1])
    n = (-dz / l, 0.0, dx / l)
    M.face([(a[0], y0, a[1]), (b[0], y0, b[1]), (b[0], y1, b[1]), (a[0], y1, a[1])], n, SHEET, [(0.0, PAINTED), (10.0 * bays, PAINTED), (10.0 * bays, PAINTED + 10), (0.0, PAINTED + 10)])


MARBLE = 652  # and over the beams the white marble of a palace's terraces: a step's face from foot to nosing, then this and two for a wall in blocks, and three for what is carved


def marble(M, pts, n, how=2):
    """Marble as the page paints it: 0 the face of a step, 2 a wall in blocks with the rain's gray runs down it, 3 a slab carved with dragons and clouds, whose corners come left, right, right, left from its foot."""
    L = math.dist(pts[0], pts[1])
    M.face(pts, n, SHEET, [(u, MARBLE + (float(up) if how == 0 else how + .2)) for u, up in ((0.0, 0), (L, 0), (L, 1), (0.0, 1))][:len(pts)])


def dougong(M, a, b, y0, y1, reach=.9, step=1.25, fall=.42):
    """The rows of brackets that carry the eaves there: in each cluster three arms one over the other, each reaching farther out and wider than the one below, blue by turns with green, and dark between them. `fall`: how far the eave over them comes down with each metre outward, for nothing may stand through it."""
    l = math.dist(a, b)
    d = np.array([b[0] - a[0], b[1] - a[1]]) / l
    n, many = out(d), max(2, round(l / step))

    def pane_(pts, m, tone):
        M.face(pts, m, SHEET, [(tone + .01 * (k in (1, 2)), PAINTED + 5 + .01 * (k > 1)) for k in range(len(pts))])

    def block(u, half, k0, k1, low, high, tone):
        P = lambda x, y, k: (a[0] + d[0] * (u + x) + n[0] * k, y, a[1] + d[1] * (u + x) + n[1] * k)
        pane_([P(-half, low, k1), P(half, low, k1), P(half, high, k1), P(-half, high, k1)], (n[0], 0.0, n[1]), tone)
        for s in (-1, 1):
            q = [P(s * half, low, k1), P(s * half, low, k0), P(s * half, high, k0), P(s * half, high, k1)]
            pane_(q if s > 0 else q[::-1], (d[0] * s, 0.0, d[1] * s), tone)
        pane_([P(-half, low, k0), P(half, low, k0), P(half, low, k1), P(-half, low, k1)], (0.0, -1.0, 0.0), tone)
    M.face([(a[0], y0, a[1]), (b[0], y0, b[1]), (b[0], y1, b[1]), (a[0], y1, a[1])], (n[0], 0.0, n[1]), HOLE)  # (night between them: blue there too, they ran together into a painted board)
    each = l / many
    for i in range(many):
        one, other = (1.5, 11.5) if i % 2 else (11.5, 1.5)  # (a spot of the sheet that is all blue, and one all green)
        for k in range(3):
            far = reach * (k + 1) / 3
            h = max(y1 - .14 - fall * (far + .1) - y0, .2) / (k + 1)
            low = y0 + h * k
            block((i + .5) * each, .075, 0, far + .10, low, low + .62 * h, one)
            block((i + .5) * each, each * (.24, .33, .41)[k], far - .13, far, low + .34 * h, low + h, other)


# What sits on the ridges of China's halls, and Korea's and Vietnam's after them, from the side: x toward the middle of the ridge, one high. The dragon has the ridge in its mouth and its tail curls up and back.
DRAGON = [(-.30, 0), (.26, 0), (.40, .07), (.30, .17), (.25, .22), (.44, .30), (.38, .40), (.29, .47), (.33, .60), (.29, .76), (.18, .90), (.03, .98), (-.13, 1.0), (-.28, .95), (-.38, .84),
          (-.38, .71), (-.29, .63), (-.17, .65), (-.12, .74), (-.17, .82), (-.24, .80), (-.24, .85), (-.14, .89), (-.04, .83), (-.01, .71), (-.07, .58), (-.21, .52), (-.32, .42), (-.35, .25), (-.32, .10)]
BEAST = [(-.26, 0), (.30, 0), (.30, .08), (.20, .12), (.19, .42), (.34, .56), (.33, .68), (.22, .74), (.19, .90), (.08, 1.0), (.03, .84), (-.08, .72), (-.14, .46), (-.30, .52), (-.38, .38), (-.28, .22)]


def cut_out(M, c, d, y, h, shape, thick, kind=PITCHED):
    """A figure cut out of a slab `thick` through, standing at c with its face to d."""
    from . import roofs
    n, q = out(d), shapely.Polygon(shape)
    P = lambda x, v, k: (c[0] + d[0] * x * h + n[0] * k, y + v * h, c[1] + d[1] * x * h + n[1] * k)
    for t in roofs.triangles(q):
        for k in (-1, 1):
            pane(M, [P(x, v, k * thick / 2) for x, v in t], kind, P(*t.mean(0), 0))
    ring = shape if q.exterior.is_ccw else shape[::-1]
    for (x0, v0), (x1, v1) in zip(ring, ring[1:] + ring[:1]):
        inside = P((x0 + x1) / 2 - (v1 - v0) * .1, (v0 + v1) / 2 + (x1 - x0) * .1, 0)
        pane(M, [P(x0, v0, -thick / 2), P(x1, v1, -thick / 2), P(x1, v1, thick / 2), P(x0, v0, thick / 2)], kind, inside)


def opening(M, a, d, u, w, y0, y1, arch=2, kind=HOLE, frame=0.18, proud=0.10, o=0.0, fine=True, sill=True, slats=0, hollow=False):
    """A dark opening in a wall with a moulding round it, centred u along from a. It is laid on the wall, not cut in it: the
    frame stands out and the opening is a pane just clear of the wall, which from a few metres reads as depth. `hollow`: a round-headed
    niche, half as deep as it is wide."""
    n = out(d)
    P = lambda x, y, k: (a[0] + d[0] * (u + x) + n[0] * (o + k), y, a[1] + d[1] * (u + x) + n[1] * (o + k))
    curve = (18 if w > 3 else 12 if w > 2.2 else 8 if w > 1.5 else 6) if fine else 4
    q = arc(w, y0, y1, arch, curve)
    if hollow and fine:  # one of eight widths and four proportions, and where in it a corner lies: over 640, where no opening's height is
        s, h = min(max(round((w - 0.6) / 0.3), 0), 7) * 4 + int(np.argmin([abs((y1 - y0) / w - k) for k in (1.6, 2.0, 2.4, 2.9)])), y1 - y0
        M.face([P(x, y, 0.035) for x, y in q], (n[0], 0, n[1]), HOLE, [(s * 20 + (x / w + .5) * 10, 641 + (y - y0) / h * 10) for x, y in q])
    elif kind is not None:  # without one it is a blind arch: a moulding alone
        # what lies behind is drawn by the page, which has to know how wide and high the opening is, and where in it each corner lies
        kx, ky, h = min(max(round(w * 4), 1), 31), min(max(round((y1 - y0) * 1.0), 1), 19), y1 - y0
        lay = lambda x, y: (kx * 20 + (x / w + .5) * kx / 4, ky * 32 + (y - y0) / h * ky) if kind == HOLE else (x + 2, y % 64)
        for r in [[q[i + 1], q[i + 2], q[-1 - i], q[-i]] if i else [q[0], q[1], q[2], q[-1]] for i in range((len(q) - 1) // 2)] if arch == 4 else [q]:  # (that shape is hollow at its shoulders)
            M.face([P(x, y, 0.035) for x, y in r], (n[0], 0, n[1]), kind, [lay(x, y) for x, y in r])
    if frame:
        g = arc(w + 2 * frame, y0, y1 + frame, arch, curve)
        m = len(q)
        if len(g) == m:
            for i in range(m):
                k = (i + 1) % m
                if i == 0 and m > 3 and q[0][1] == q[1][1]:
                    continue  # the foot is the sill's
                M.face([P(*q[i], proud), P(*g[i], proud), P(*g[k], proud), P(*q[k], proud)], (n[0], 0, n[1]), TRIM)
                if fine:
                    for r, s in ((q, -1), (g, 1)) if w > 1.1 else ((g, 1),):
                        dx, dy = r[k][0] - r[i][0], r[k][1] - r[i][1]
                        l = math.hypot(dx, dy)
                        if l < 1e-4:
                            continue
                        nx, ny = dy / l * s, -dx / l * s
                        M.face([P(*r[i], 0), P(*r[k], 0), P(*r[k], proud), P(*r[i], proud)][::s], (d[0] * nx, ny, d[1] * nx), TRIM)
        if fine and w > 1.1 and frame > .2 and len(g) == m:  # its outer edge steps forward again, as a mason works it
            e, g2 = arc(w + 1.15 * frame, y0, y1 + frame * .575, arch, curve), arc(w + 2.3 * frame, y0, y1 + frame * 1.15, arch, curve)
            for i in range(m):
                k = (i + 1) % m
                if i == 0 and m > 3 and q[0][1] == q[1][1]:
                    continue
                M.face([P(*e[i], proud * 1.5), P(*g2[i], proud * 1.5), P(*g2[k], proud * 1.5), P(*e[k], proud * 1.5)], (n[0], 0, n[1]), TRIM)
                for r, s, low in ((e, -1, proud), (g2, 1, 0)):
                    dx, dy = r[k][0] - r[i][0], r[k][1] - r[i][1]
                    l = math.hypot(dx, dy)
                    if l > 1e-4:
                        nx, ny = dy / l * s, -dx / l * s
                        M.face([P(*r[i], low), P(*r[k], low), P(*r[k], proud * 1.5), P(*r[i], proud * 1.5)][::s], (d[0] * nx, ny, d[1] * nx), TRIM)
        if sill:
            M.ledge(at(a, d, u - w / 2 - frame * 1.4, o), at(a, d, u + w / 2 + frame * 1.4, o), y0 - frame * 0.9, y0, proud * 1.7 + 0.03)
    for i in range(slats):
        y = y0 + (i + 0.6) * (y1 - y0 - (w / 2 if arch else 0)) / slats
        M.ledge(at(a, d, u - w / 2, o), at(a, d, u + w / 2, o), y, y + 0.06, 0.09, kind=TIMBER, ends=False)


def lights(M, a, d, u, w, y0, y1, many, arch=2, fine=True, **k):
    """An opening of several narrow arches side by side with little columns between, as in an old bell tower."""
    one = w / many
    for i in range(many):
        opening(M, a, d, u - w / 2 + (i + 0.5) * one, one * 0.74, y0, y1, arch, frame=one * 0.13, sill=False, fine=fine, **k)
    M.ledge(at(a, d, u - w / 2 - 0.12), at(a, d, u + w / 2 + 0.12), y0 - 0.2, y0, 0.2)
    if fine:
        for i in range(1, many):
            c = at(a, d, u - w / 2 + i * one, 0.10)
            lathe(M, c, [(one * 0.10, y0), (one * 0.09, y1 - one * 0.62), (one * 0.16, y1 - one * 0.45)], 6)


def door(M, a, d, u, w, y0, h, arch=2, steps=0, hood=False, fine=True, y_ground=None):
    """A great door: two leaves in an arch, a deep surround, perhaps a gabled hood and steps."""
    opening(M, a, d, u, w, y0, y0 + h, arch, TIMBER, frame=0.16 * w ** 0.6 + 0.08, proud=0.22, sill=False, fine=fine)
    if fine:
        M.ledge(at(a, d, u - 0.035), at(a, d, u + 0.035), y0, y0 + h * (0.97 if arch else 1), 0.09, kind=IRON, ends=False)
        if w > 1.7:  # upright planks and three long hinges on each leaf: a plain sheet of boards reads as a roller shutter from across a square (Delft)
            top, m = y0 + h - (w * .5 if arch else .05), max(3, round(w / 2 / .34))
            for s in (-1, 1):
                for i in range(1, m):
                    x = u + s * w / 2 * i / m
                    M.ledge(at(a, d, x - .02), at(a, d, x + .02), y0 + .05, top, .07, kind=IRON, ends=False)
                for v in (.14, .5, .86):
                    e, y = sorted((u + s * (w / 2 - .04), u + s * w * .13)), y0 + (top - y0) * v
                    M.ledge(at(a, d, e[0]), at(a, d, e[1]), y - .055, y + .055, .085, kind=IRON, ends=False)
        if arch:
            M.ledge(at(a, d, u - w / 2), at(a, d, u + w / 2), y0 + h - w * 0.5, y0 + h - w * 0.5 + 0.16, 0.14, ends=False)
    if hood:
        A, B = at(a, d, u - w * 0.85), at(a, d, u + w * 0.85)
        pediment(M, A, B, y0 + h + 0.45, w * 0.42, 0.25, 0.18)
        M.ledge(A, B, y0 + h + 0.22, y0 + h + 0.45, 0.42)
    lo = y0 if y_ground is None else y_ground
    for i in range(steps):
        t = 0.32 * (steps - i)
        M.box(at(a, d, u, t / 2), d, (w * 0.75 + t, t / 2 + 0.2), lo - 0.5, y0 - (steps - 1 - i) * 0.16 - 0.02 - 0.16 * 0, TRIM) if False else \
            M.box(at(a, d, u, t / 2), d, (w * 0.75 + t, t / 2 + 0.2), min(lo, y0) - 0.6, y0 - 0.16 * (steps - i), TRIM)


def wheel(M, a, d, u, y, r, spokes=8, fine=True, kind=IRON, o=0.0):
    """A round window with stone spokes; with no spokes, a bull's eye."""
    n = out(d)
    k = 24 if fine and r > 0.8 else 12
    P = lambda t, rr, q: (a[0] + d[0] * (u + rr * math.cos(t)) + n[0] * (o + q), y + rr * math.sin(t), a[1] + d[1] * (u + rr * math.cos(t)) + n[1] * (o + q))
    A = [i * TAU / k for i in range(k)]
    N = (n[0], 0, n[1])
    M.face([P(t, r, 0.035) for t in A], N, kind)
    for i in range(k):
        s, t = A[i], A[i] + TAU / k
        M.face([P(s, r, 0.14), P(s, r * 1.22, 0.14), P(t, r * 1.22, 0.14), P(t, r, 0.14)], N, TRIM)
        if fine:
            m = (s + t) / 2
            M.face([P(s, r * 1.22, 0), P(t, r * 1.22, 0), P(t, r * 1.22, 0.14), P(s, r * 1.22, 0.14)], (d[0] * math.cos(m), math.sin(m), d[1] * math.cos(m)), TRIM)
    for i in range(spokes):
        t, w = i * TAU / spokes, min(0.09, r * 0.07)
        e = w / r
        M.face([P(t - e * 4, r * 0.25, 0.09), P(t - e, r, 0.09), P(t + e, r, 0.09), P(t + e * 4, r * 0.25, 0.09)], N, TRIM)
    if spokes:
        M.face([P(t, r * 0.27, 0.10) for t in A[::2]], N, TRIM)


def clock_group(M, c, y, h, way, fine=True):
    """A clock on a great roof, h high with the figures and the crown round it, its foot at c on y, looking along `way`."""
    carved(M, "nk" if fine and afford(M, "groups", 9500, 19500) else "fk", c, y, way, (h, h, h))
    l = math.hypot(*way)
    n = (way[0] / l, way[1] / l)
    clock(M, (c[0] + n[0] * h * .074, c[1] + n[1] * h * .074), (n[1], -n[0]) if out((n[1], -n[0]))[0] * n[0] + out((n[1], -n[0]))[1] * n[1] > 0 else (-n[1], n[0]), y + h * .345, h * .180, fine=fine)


def arms(M, c, y, h, way, fine=True):
    """A coat of arms h high against a wall, its foot at c on y."""
    carved(M, "ns" if fine and afford(M, "arms", 3600, 7500) else "fs", c, y, way, (h, h, h * 1.9))


HOURS = ("XII", "I", "II", "III", "IV", "V", "VI", "VII", "VIII", "IX", "X", "XI")


def clock(M, c, d, y, r, dark=False, fine=True):
    """A clock on a wall: c is the point of the wall it hangs on. A great pale one has its hours in Roman numerals on a ring of their own, their heads outward,
    round a gilt middle."""
    n = out(d)
    k = 40 if fine and r > 1 else 24 if fine else 12
    P = lambda t, rr, q: (c[0] + d[0] * rr * math.sin(t) + n[0] * q, y + rr * math.cos(t), c[1] + d[1] * rr * math.sin(t) + n[1] * q)
    N = (n[0], 0, n[1])
    A = [-i * TAU / k for i in range(k)]
    disc = lambda rr, q, kind: M.face([P(t, rr, q) for t in A], N, kind)
    disc(r * 1.06, 0.10, (IRON if r <= 1 else TRIM) if not dark else GILT)  # a great one sits in a frame of stone
    disc(r, 0.115, IRON if dark else TRIM)
    if not fine:
        return
    mark = GILT if dark else IRON
    if r > 1:
        for t in range(12):  # each hour in the ring, between two thin circles
            text = HOURS[t]
            glyphs = [[_stroke(s) for s in STROKES[ch].split("|")] for ch in text]
            wide = [g[0][:, 0].max() if len(g) > 1 or np.ptp(g[0][:, 0]) > .01 else 0.0 for g in glyphs]
            gap, h = .30, r * .27
            full = sum(wide) + gap * (len(text) - 1)
            squeeze, x = min(1.0, 1.55 / max(full, .1)), 0.0
            for g, w in zip(glyphs, wide):
                for s in g:
                    for p, q in zip(s, s[1:]):
                        e = (q - p) / max(np.hypot(*(q - p)), 1e-6)
                        f = np.array([-e[1], e[0]]) * (.060 if e[0] * e[1] <= .02 else .035)
                        put = lambda v: P(t * TAU / 12 + math.atan2((((v[0] + x) - full / 2) * squeeze) * h * (.72 + .28 * v[1]), r * .82), r * .665 + v[1] * h, 0.13)
                        M.face([put(v) for v in (p - f, q - f, q + f, p + f)], N, mark)
                x += w + gap
        for r0, r1 in ((.955, .985), (.60, .635)):
            for i in range(k):
                M.face([P(A[i], r * r0, 0.13), P(A[i], r * r1, 0.13), P(A[i] + TAU / k, r * r1, 0.13), P(A[i] + TAU / k, r * r0, 0.13)], N, mark)
        disc(r * .27, 0.13, GILT)
    else:
        for i in range(12):
            t, w = i * TAU / 12, 0.035 if i % 3 else 0.055
            M.face([P(t - w, r * 0.76, 0.125), P(t + w, r * 0.76, 0.125), P(t + w * 0.85, r * 0.93, 0.125), P(t - w * 0.85, r * 0.93, 0.125)], N, mark)
    hour = getattr(M, "hour", 10.17)  # what the clocks of the place said
    for t, l, w in ((hour % 12 / 12 * TAU, 0.5, 0.06), (hour % 1 * TAU, 0.78, 0.04)):
        s, e = (math.sin(t), math.cos(t)), (math.cos(t), -math.sin(t))
        q = [(-e[0] * w, -e[1] * w), (e[0] * w, e[1] * w), (s[0] * l, s[1] * l)]
        M.face([(c[0] + d[0] * x * r + n[0] * 0.15, y + yy * r, c[1] + d[1] * x * r + n[1] * 0.15) for x, yy in q], N, mark)


# ---------------------------------------------------------------------------------------------------- tops

# Roman capitals in a box one high, as they are cut on old stone: round letters as wide as they are high, E, S and P half of that.
# "x,y x,y" is a stroke of straight pieces, "@x,y,across,up,from,to" a piece of an oval, in degrees from the right going up
STROKES = {"A": "0,0 .4,1 .8,0|.17,.36 .64,.36", "B": "0,0 0,1 .24,1 @.24,.76,.22,.24,90,-90 0,.52|.24,.52 @.27,.26,.27,.26,90,-90 0,0", "C": "@.5,.5,.5,.5,42,318", "D": "0,0 0,1 .3,1 @.3,.5,.52,.5,90,-90 0,0",
           "E": ".46,1 0,1 0,0 .5,0|0,.52 .4,.52", "F": ".46,1 0,1 0,0|0,.52 .4,.52", "G": "@.5,.5,.5,.5,42,318|.88,.13 .88,.42", "H": "0,0 0,1|.72,0 .72,1|0,.52 .72,.52", "I": "0,0 0,1",
           "J": ".2,1 .2,.1 .02,-.14", "K": "0,0 0,1|.6,1 0,.44|.2,.62 .68,0", "L": "0,1 0,0 .5,0", "M": "0,0 .14,1 .5,.12 .86,1 1,0", "N": "0,0 0,1 .76,0 .76,1", "O": "@.5,.5,.5,.5,90,450", "P": "0,0 0,1 .24,1 @.24,.74,.27,.26,90,-90 0,.48",
           "Q": "@.5,.5,.5,.5,90,450|.52,.06 1.1,-.2", "R": "0,0 0,1 .24,1 @.24,.75,.26,.25,90,-90 0,.5|.26,.5 .72,0", "S": "@.25,.75,.22,.25,40,250 @.25,.27,.25,.27,70,-140", "T": "0,1 .76,1|.38,1 .38,0", "U": "0,1 0,.32 @.33,.32,.33,.32,180,360 .66,1",
           "V": "0,1 .39,0 .78,1", "W": "0,1 .3,0 .56,.9 .82,0 1.12,1", "X": "0,0 .72,1|0,1 .72,0", "Y": "0,1 .36,.5 .72,1|.36,.5 .36,0", "Z": "0,1 .66,1 0,0 .66,0", "·": ".02,.44 .1,.58"}


TIGHT = .09  # how much closer than usual letters may stand where there is not the room


def _stroke(s: str) -> np.ndarray:
    out = []
    for q in s.split():
        if q[0] == "@":
            x, y, a, b, t0, t1 = (float(v) for v in q[1:].split(","))
            t = np.radians(np.linspace(t0, t1, max(4, round(abs(t1 - t0) / 24)) + 1))
            out += list(zip(x + a * np.cos(t), y + b * np.sin(t)))
        else:
            out.append(tuple(float(v) for v in q.split(",")))
    q = np.array(out)
    return q[np.r_[True, np.hypot(*np.diff(q, axis=0).T) > 1e-3]]


def _runs(back, lo: float, hi: float) -> list[tuple[float, float]]:
    """The level stretches of a wall between two places along it, where a word can stand whole."""
    x = np.linspace(lo, hi, max(2, round((hi - lo) / .1)))
    v = np.array([back(q) for q in x])
    cut = np.r_[0, np.nonzero(np.abs(np.diff(v)) > .06)[0] + 1, len(x)]
    return [(float(x[p]), float(x[q - 1])) for p, q in zip(cut, cut[1:]) if x[q - 1] - x[p] > .5]


def _set(words: list[float], runs: list[tuple[float, float]], space: float, most=math.inf) -> tuple[float, list[int]]:
    """Which stretch each word stands on, in order, so that the lettering is as large as it can be: the size, and the first word of each stretch and the end.
    It need not be larger than `most`, and of the ways that allow as much the one wins that fills all stretches alike."""
    wide = lambda i, k: sum(words[i:k]) + space * (k - i - 1)
    best = {0: (most, 0.0, [0])}  # words set so far: the size they allow, how unevenly they lie, and where they are cut
    for lo, hi in runs:
        room = {}
        for i, (size, rough, cuts) in best.items():
            for k in range(i, len(words) + 1):
                fits = (hi - lo) / wide(i, k) if k > i else math.inf
                new = (min(size, fits), rough + fits ** -2, [*cuts, k])
                if k not in room or (round(new[0], 3), -new[1]) > (round(room[k][0], 3), -room[k][1]):
                    room[k] = new
        best = room
    return best[len(words)][::2]


def inscribe(M, a, d, u, y, h, text, room=1e9, o=0.02, kind=IRON, back=None):
    """Letters h high along a wall, centred u along it, their feet on y; smaller if there is not the room. `back` says how far the wall stands back at a place along it:
    where it steps, whole words stand on each level stretch of it, as they were cut.
    Drawn as with a broad pen: what falls to the right is thick, what climbs is thin, and every end on a line has its small foot."""
    told = text.split("/") if "/" in text else []  # a stroke: here one stretch of the wall ends and the next begins
    text = re.sub(r"(?<=[MDCLXVI])/(?=[MDCLXVI]+·)", "", text).replace("/", "·") if told else text  # through a number too, which is else in one piece
    if back and room < 1e8 and "·" in text:
        runs = _runs(back, u - room / 2, u + room / 2)
        words = [w for w in text.split("·") if w]
        size = lambda w: sum(max(_stroke(s)[:, 0].max() for s in STROKES[ch].split("|")) + .28 - TIGHT if ch in STROKES else .42 for ch in w)
        if told and len(told) == len(runs):  # it is known where they are cut
            fit = min([h, *((q - p - .5) / size(w) for w, (p, q) in zip(told, runs))])
            if fit > .45 * h:
                for (p, q), w in zip(runs, told):
                    inscribe(M, a, d, (p + q) / 2, y + (h - fit) / 2, fit, w, min(q - p - .5, 1.5 * fit * size(w)), o + .03, kind, back)
                return
        if len(runs) > 1 and len(words) >= len(runs):
            fit, cuts = _set([size(w) for w in words], [(p + .25, q - .25) for p, q in runs], size("·"), h)
            if fit > .55 * h:
                for (p, q), i, k in zip(runs, cuts, cuts[1:]):
                    if k > i:
                        inscribe(M, a, d, (p + q) / 2, y + (h - min(h, fit)) / 2, min(h, fit), "·".join(words[i:k]), min(q - p - .5, 1.5 * min(h, fit) * sum(size(w) for w in words[i:k])), o + .03, kind, back)
                return
    signs = [[_stroke(s) for s in STROKES.get(ch, "").split("|") if s] for ch in text]
    wide = [max(g[:, 0].max() for g in got) + (.28 if len(got) > 1 or np.ptp(got[0][:, 0]) > .01 else .36) if got else .42 for got in signs]
    if not any(signs):
        return
    h = min(h, room / (sum(wide) - TIGHT * len(text)))
    gap = min(0.95, (room / h - sum(wide)) / len(text)) if room < 1e8 else 0.0  # on a long frieze they stand apart to fill it
    start, pen = np.cumsum([0.0] + [w + gap for w in wide]), sum(wide) + gap * len(text)
    n, lines = out(d), []
    at_x, offs = [], []
    for x, w, got in zip(start, wide, signs):
        off, w = o, max(w - .28, .1)
        if back and got:  # a letter that would lie across a step in the wall moves to the side most of it is on
            far = [back(u + (x + w * t - pen / 2) * h) for t in np.linspace(-.3, 1.3, 17)]  # and stands a little clear of it
            mid = far[8]
            same = [abs(v - mid) < .02 for v in far]
            x += (same[:8].count(False) - same[9:].count(False)) * w * .1
            off = o - mid
        at_x.append(x)
        offs.append(off)
    moved = [abs(x - v) > 1e-6 for x, v in zip(at_x, start)]
    for i in [k for k, m in enumerate(moved) if m]:  # its neighbours make room for it, less and less
        for way in (-1, 1):
            k = i
            while 0 <= k + way < len(at_x):
                a_, b_ = (k + way, k) if way < 0 else (k, k + way)
                short = wide[a_] + .6 * gap - (at_x[b_] - at_x[a_])
                if short <= 0 or moved[k + way]:
                    break
                k += way
                at_x[k] += way * short
    if back:  # and whoever still reaches over a step stands on the foremost part of it, whole
        offs = [o - min(back(u + (x + (w - .28) * t - pen / 2) * h) for t in np.linspace(-.1, 1.1, 13)) if got else o for x, w, got in zip(at_x, wide, signs)]
    for x, off, got in zip(at_x, offs, signs):
        lines += [(g + (x, 0), off) for g in got]
    for g, off in lines:
        P = lambda x, v: (*(q := at(a, d, u + (x - pen / 2) * h, off))[:1], y + v * h, q[1])
        T = np.diff(g, axis=0)
        T /= np.maximum(np.hypot(T[:, 0], T[:, 1]), 1e-6)[:, None]
        W = [.034 + .058 * abs(t[1]) ** 1.5 * (.45 if t[0] * t[1] > .02 and len(g) < 6 else 1) for t in T]
        side = np.array([-T[:, 1], T[:, 0]]).T
        at_ = [side[0] * W[0]] + [(side[i - 1] * W[i - 1] + side[i] * W[i]) / 2 if T[i - 1] @ T[i] > .7 else None for i in range(1, len(T))] + [side[-1] * W[-1]]
        for i, (p, q) in enumerate(zip(g, g[1:])):  # along a curve each piece ends where the next begins; at a corner it runs on a little
            e0, e1 = side[i] * W[i] if at_[i] is None else at_[i], side[i] * W[i] if at_[i + 1] is None else at_[i + 1]
            f0, f1 = (T[i] * .03 if at_[k] is None or k in (0, len(T)) else 0 for k in (i, i + 1))
            M.face([P(*v) for v in (p - f0 - e0, q + f1 - e1, q + f1 + e1, p - f0 + e0)], (n[0], 0, n[1]), kind)
        for p, t in ((g[0], T[0]), (g[-1], T[-1])):
            if abs(t[1]) > .7 and min(abs(p[1]), abs(p[1] - 1)) < .01 and h > .3:
                M.face([P(p[0] - .15, p[1] - .02), P(p[0] + .15, p[1] - .02), P(p[0] + .15, p[1] + .025), P(p[0] - .15, p[1] + .025)], (n[0], 0, n[1]), kind)


def cross(M, c, y, h, d=(1.0, 0.0), form="latin", ball=True, kind=GILT):
    """On its ball, arms along d. An Orthodox one has a short upper arm and a slanting lower one."""
    if form == "none":  # a house of prayer that bears none
        return finial(M, c, y, h * 0.5, kind)
    if form == "crescent":  # (until December 2026 the small domes of mosques bore crosses for want of this)
        from . import towers
        return towers.crescent(M, c, y, h * .8, d)
    t = max(0.045, h * 0.035)
    if ball:
        r = h * 0.17
        lathe(M, c, [(0, y - r * 0.2), (r * 0.8, y + r * 0.2), (r, y + r * 0.8), (r * 0.7, y + r * 1.5), (0, y + r * 1.8)], 12 if h > 3 else 8, kind, crease=3)
        y += r * 1.6
    M.box(c, d, (t, t), y, y + h, kind)
    M.box(c, d, (h * 0.29, t), y + h * 0.62, y + h * 0.62 + 2 * t, kind, under=True)
    if form == "orthodox":
        M.box(c, d, (h * 0.15, t), y + h * 0.80, y + h * 0.80 + 1.7 * t, kind, under=True)
        a, b = at(c, d, -h * 0.17, t), at(c, d, h * 0.17, t)
        for s in (1, -1):
            n = out(d)
            q = [(a[0], y + h * 0.36, a[1]), (b[0], y + h * 0.24, b[1]), (b[0], y + h * 0.24 + 2 * t, b[1]), (a[0], y + h * 0.36 + 2 * t, a[1])]
            M.face(q, (n[0] * s, 0, n[1] * s), kind)


def finial(M, c, y, h, kind=TRIM):
    """An urn or a ball on a post."""
    r = h * 0.22
    lathe(M, c, [(r * 0.9, y), (r * 0.5, y + h * 0.2), (r, y + h * 0.5), (r * 0.75, y + h * 0.72), (r * 0.25, y + h * 0.8), (0, y + h)], 8, kind, crease=1.2)


def vane(M, c, y, h, kind=GILT):
    M.box(c, (1, 0), (0.03, 0.03), y, y + h, IRON)
    M.box((c[0] + 0.25, c[1]), (1, 0), (0.35, 0.015), y + h * 0.75, y + h * 0.95, kind)


def statue(M, c, y, h, yaw=0.0, seed=0, fine=True):
    """A robed figure on a block, one of the library's: with its folds for those that are near and few, plainer for a long row."""
    g = (math.cos(yaw), -math.sin(yaw))
    b = h * 0.10
    M.box(c, g, (h * 0.17, h * 0.15), y, y + b, TRIM)
    turn, swap = yaw + (0.0, 0.42, -0.30, 0.18, -0.46, 0.30, -0.12)[seed % 7], -1 if seed // 6 % 2 else 1  # in a row no two stand alike: another figure, turned, or its mirror image
    f = (math.sin(turn), math.cos(turn))
    size = "n" if fine and h > 1.4 and afford(M, "figures", 2400, 36000) else "f"
    s = (h - b) * 0.985
    carved(M, f"{size}{seed % 6}", c, y + b - 0.004 * h, f, (s * swap, s * (1.0, 0.96, 1.03, 0.98, 1.01)[seed % 5], s))


def balustrade(M, path, y, h=1.05, closed=False, fine=True, every=4.0, posts=True, budget=400, near_=False):
    """A stone rail on little columns. Only as many of those as the budget allows: past it, a panelled parapet. `near_`: one may
    stand before it, so they are turned, not cut square."""
    p = np.asarray(path, float)
    n = len(p) if closed else len(p) - 1
    L = [math.hypot(*(p[(i + 1) % len(p)] - p[i])) for i in range(n)]
    each = 0.36 * max(1.0, h / 1.05)  # a taller rail has stouter ones
    open_ = fine and sum(L) / each < budget and afford(M, "balusters", int(sum(L) / each), 700)
    t = 0.13
    moulding(M, path, [(-t, y + h * 0.84), (t, y + h * 0.84), (t * 1.5, y + h * 0.9), (t * 1.5, y + h), (-t * 1.5, y + h), (-t * 1.5, y + h * 0.9), (-t, y + h * 0.84)], closed)
    moulding(M, path, [(t * 1.2, y), (t * 1.2, y + h * 0.18), (-t * 1.2, y + h * 0.18), (-t * 1.2, y)], closed)
    if not open_:
        moulding(M, path, [(t * 0.5, y + h * 0.16), (t * 0.5, y + h * 0.86)], closed)
        moulding(M, path, [(-t * 0.5, y + h * 0.86), (-t * 0.5, y + h * 0.16)], closed)
    for i in range(n):
        a = p[i]
        d = (p[(i + 1) % len(p)] - a) / max(L[i], 1e-6)
        k = max(1, round(L[i] / every))
        if posts:
            for s in range(k + (0 if closed else i == n - 1)):
                M.box(at(a, d, s * L[i] / k), d, (0.2, 0.2), y, y + h * 1.04, TRIM)
        if open_:
            m = max(1, round(L[i] / each))
            for s in range(m):
                c = at(a, d, (s + 0.5) * L[i] / m)
                if near_ and afford(M, "turned balusters", 1, 230):  # turned on a lathe: a foot, a belly low down, a neck, a cap
                    b, u = 0.29 * each, h * 0.66
                    lathe(M, c, [(b * .8, y + h * .18), (b * .8, y + h * .18 + u * .08), (b * .5, y + h * .18 + u * .13), (b * .98, y + h * .18 + u * .30), (b * .9, y + h * .18 + u * .42), (b * .42, y + h * .18 + u * .72), (b * .46, y + h * .18 + u * .84), (b * .8, y + h * .18 + u * .9), (b * .8, y + h * .84)], 8, crease=0.9)
                    continue
                q = square(c, d, 0.18 * each)
                for e in range(4):
                    M.upright(q[e], q[(e + 1) % 4], y + h * 0.18, y + h * 0.84, y + h * 0.84, TRIM)


def battlements(M, path, y, h=1.3, thick=0.5, closed=True, kind=BLANK, step=1.6, fine=True, proud=0.12, forked=False):
    """A parapet with gaps. The wall stands `proud` of the path on a small corbel. `forked`: each tooth split like a swallow's tail, as Milan's builders made them, at home and in Moscow."""
    moulding(M, path, [(0, y - 0.35), (proud, y - 0.1), (proud, y + h * 0.45), (proud - thick, y + h * 0.45), (proud - thick, y - 0.05)], closed, kind)
    p = np.asarray(path, float)
    for i in range(len(p) if closed else len(p) - 1):
        a, b = p[i], p[(i + 1) % len(p)]
        L = math.hypot(*(b - a))
        if L < 0.6:
            continue
        d = (b - a) / L
        k = max(1, int(round(L / step - 0.5)))
        w = L / (2 * k + 1) if L < 40 or fine else 1.2
        for s in range(k + 1):
            u = (2 * s + 0.5) * w
            if not forked:
                M.box(at(a, d, u, proud - thick / 2), d, (w / 2, thick / 2), y + h * 0.4, y + h, kind)
                continue
            M.box(at(a, d, u, proud - thick / 2), d, (w / 2, thick / 2), y + h * 0.4, y + h * .72, kind)
            for e in (-1, 1):  # two horns, highest at the outer edges, with a notch between them
                x0, x1 = (u - w / 2, u) if e < 0 else (u, u + w / 2)
                P = lambda x, k, v: (*(q := at(a, d, x, k))[:1], v, q[1])
                lo, mid = y + h * .70, y + h * .74
                ha, hb = (y + h, mid) if e < 0 else (mid, y + h)
                for k, far in ((proud, 1), (proud - thick, -1)):
                    pane(M, [P(x0, k, lo), P(x1, k, lo), P(x1, k, hb), P(x0, k, ha)], kind, P(u, k - far, lo))
                pane(M, [P(x0, proud, ha), P(x1, proud, hb), P(x1, proud - thick, hb), P(x0, proud - thick, ha)], kind, P(u, proud - thick / 2, y - 50))
                side = u + e * w / 2
                pane(M, [P(side, proud, lo), P(side, proud, y + h), P(side, proud - thick, y + h), P(side, proud - thick, lo)], kind, P(u, proud - thick / 2, lo))


def pinnacle(M, c, d, w, y, h, kind=BLANK):
    """A post with a stone spike, as on a Gothic buttress or a tower's corner."""
    M.box(c, d, (w / 2, w / 2), y, y + h * 0.42, kind)
    M.box(c, d, (w * 0.62, w * 0.62), y + h * 0.38, y + h * 0.42, TRIM, under=True)
    tent(M, square(c, d, w / 2), y + h * 0.42, (c[0], y + h, c[1]), TRIM)


def buttress(M, a, d, u, w, o, y0, y1, fine=True, pin=0.0):
    """A pier against a wall in two steps, each with a sloping top."""
    n = out(d)
    P = lambda x, k, y: (a[0] + d[0] * (u + x) + n[0] * k, y, a[1] + d[1] * (u + x) + n[1] * k)
    H = y1 - y0
    for k0, k1, lo, hi, s in ((o, o * 0.55, y0, y0 + H * 0.55, 0.45), (o * 0.55, 0.0, y0 + H * 0.5, y0 + H * 0.9, 0.9)):
        h = w / 2
        t = hi + (k0 - k1) * 1.3
        M.upright(at(a, d, u - h, k0), at(a, d, u + h, k0), lo, hi, hi, BLANK)
        for x in (-h, h):
            N = (-d[0], 0, -d[1]) if x < 0 else (d[0], 0, d[1])
            q = [P(x, 0, lo), P(x, k0, lo), P(x, k0, hi), P(x, k1, t), P(x, 0, t)]
            M.face(q if x < 0 else q[::-1], N, BLANK, [(k + 1, 0) for k in range(5)])
        pane(M, [P(-h - 0.06, k0 + 0.08, hi - 0.05), P(h + 0.06, k0 + 0.08, hi - 0.05), P(h + 0.06, k1, t), P(-h - 0.06, k1, t)], TRIM, P(0, -5, lo))
    if pin:
        pinnacle(M, at(a, d, u, o * 0.3), d, w * 0.8, y0 + H * 0.9, pin)


def dome_profile(r, y, rise, n=9, open_=0.0):
    """A pointed-oval dome; `open_` leaves room for a lantern of that radius."""
    k = math.acos(min(0.95, open_ / r)) if open_ else math.pi / 2
    return [(r * math.cos(t), y + rise * math.sin(t) / math.sin(k)) for t in np.linspace(0, k, n)]


def onion_profile(r, y, h):
    """From a neck of radius r, out to the bulb and in to the point."""
    q = [(0.92, 0), (1.0, 0.03), (1.16, 0.10), (1.25, 0.19), (1.24, 0.28), (1.12, 0.38), (0.90, 0.47), (0.62, 0.56), (0.38, 0.65), (0.20, 0.76), (0.09, 0.88), (0.0, 1.0)]
    return [(r * a, y + h * b) for a, b in q]


def ribs(M, c, prof, count, w, kind=TRIM, start=0.0, proud=0.12):
    """Raised bands up a dome."""
    for i in range(count):
        a = start + i * TAU / count
        ca, sa = math.cos(a), math.sin(a)
        rows = []
        for k, (r, y) in enumerate(prof):
            q, p = prof[max(0, k - 1)], prof[min(len(prof) - 1, k + 1)]
            dr, dy = p[0] - q[0], p[1] - q[1]
            l = math.hypot(dr, dy) or 1
            nr, ny = dy / l, -dr / l
            ww = w * (0.35 + 0.65 * r / prof[0][0])
            rows.append((r, y, nr, ny, ww))
        P = np.array([[(c[0] + ca * (r + nr * e) - sa * s * ww, y + ny * e, c[1] + sa * (r + nr * e) + ca * s * ww) for s, e in ((-1, 0), (-0.8, proud), (0.8, proud), (1, 0))] for r, y, nr, ny, ww in rows])
        N = np.array([[(ca * nr * u - sa * s, ny * u + 1e-3, sa * nr * u + ca * s) for s, u in ((-0.8, 0.6), (-0.25, 1), (0.25, 1), (0.8, 0.6))] for r, y, nr, ny, ww in rows])
        sheet(M, P, N / np.linalg.norm(N, axis=2, keepdims=True), kind)


def great_ribs(M, c, prof, count, w, proud, kind=TRIM, start=0.0):
    """The ribs of a great dome: a broad band with a narrower one raised on it, their edges sharp enough to throw a shadow."""
    q = np.array(prof, float)
    d = np.gradient(q, axis=0)
    d /= np.maximum(np.hypot(d[:, 0], d[:, 1]), 1e-9)[:, None]
    nr, ny = d[:, 1], -d[:, 0]
    ww = w * (0.35 + 0.65 * q[:, 0] / q[0, 0])
    cut = [(-1, -0.2), (-1, 0.55), (-0.52, 0.55), (-0.52, 1), (0.52, 1), (0.52, 0.55), (1, 0.55), (1, -0.2)]
    for i in range(count):
        a = start + i * TAU / count
        ca, sa = math.cos(a), math.sin(a)
        line = [np.column_stack([c[0] + ca * (q[:, 0] + nr * e * proud) - sa * s * ww, q[:, 1] + ny * e * proud, c[1] + sa * (q[:, 0] + nr * e * proud) + ca * s * ww]) for s, e in cut]
        for (s0, _), (s1, _), A, B in zip(cut, cut[1:], line, line[1:]):
            side = np.sign(s0) if s0 == s1 else 0
            N = np.column_stack([-sa * side + 0 * nr, 0 * nr, ca * side + 0 * nr]) if side else np.column_stack([ca * nr, ny, sa * nr])
            u = np.concatenate([[0], np.cumsum(np.hypot(*np.diff(q, axis=0).T))])
            sheet(M, np.stack([A, B], 1), np.stack([N, N], 1), kind, np.stack([np.column_stack([u * 0, u]), np.column_stack([u * 0 + 0.6, u])], 1))


def eye(M, c, a, r, y, w, deep, kind=TRIM, low=1.0):
    """A round window standing out of a dome under its own hood: `w` across, on the bearing `a`, `r` from the axis at height y. `low` presses it flat."""
    d = (math.sin(a), -math.cos(a))
    base = (c[0] + math.cos(a) * r, c[1] + math.sin(a) * r)
    n = (math.cos(a), 0.0, math.sin(a))
    P = lambda s, h, e: (*(k := at(base, d, s * w, e))[:1], y + h * w * low, k[1])
    arc = [(math.cos(t) * 0.5, 0.62 + math.sin(t) * 0.5) for t in np.linspace(0, math.pi, 9)]
    ring = [(0.5, 0.0), *arc, (-0.5, 0.0)]
    M.face([P(s, h, deep) for s, h in ring], n, kind)
    for (s, h), (s1, h1) in zip(ring, ring[1:]):  # its cheeks and its vault, running back into the dome
        m = ((h1 - h), -(s1 - s))
        l = math.hypot(*m) or 1
        M.face([P(s, h, deep), P(s, h, -w), P(s1, h1, -w), P(s1, h1, deep)], (d[0] * m[0] / l, m[1] / l, d[1] * m[0] / l), kind)
    M.face([P(math.cos(t) * 0.36, 0.60 + math.sin(t) * 0.34, deep + 0.02) for t in np.linspace(0, TAU, 12, endpoint=False)], n, IRON)
    hood = [(math.cos(t), math.sin(t)) for t in np.linspace(-0.25, math.pi + 0.25, 11)]
    for (s, h), (s1, h1) in zip(hood, hood[1:]):
        o0, o1 = 0.47, 0.64
        m = ((s + s1) / 2, (h + h1) / 2)
        e = deep + 0.22 * w
        M.face([P(s * o0, 0.62 + h * o0, e), P(s * o1, 0.62 + h * o1, e), P(s1 * o1, 0.62 + h1 * o1, e), P(s1 * o0, 0.62 + h1 * o0, e)], n, kind)
        for o, f in ((o1, 1), (o0, -1)):
            M.face([P(s * o, 0.62 + h * o, e), P(s * o, 0.62 + h * o, 0), P(s1 * o, 0.62 + h1 * o, 0), P(s1 * o, 0.62 + h1 * o, e)][::f], (d[0] * m[0] * f, m[1] * f, d[1] * m[0] * f), kind)
    M.box(at(base, d, 0, deep), d, (w * 0.62, w * 0.16), y - w * 0.14, y, kind)


def great_lantern(M, c, r, y, h, pairs=16, kind=SHEET):
    """The lantern of a great dome: a walk round its foot, columns in pairs before the piers, a crown of candlesticks,
    and a hollow spire with a rib to every pair, and on its neck a gilt ball. Returns the height of the ball's top."""
    foot, top, crown = y + h * 0.12, y + h * 0.45, y + h * 0.61
    lathe(M, c, [(r * 1.22, y - h * 0.1), (r * 1.22, y + h * 0.03), (r * 1.30, y + h * 0.05), (r * 1.30, foot), (r * 1.24, foot), (r * 1.24, foot - h * 0.05), (r * 0.7, foot - h * 0.05)], 32, TRIM, crease=0.3)
    lathe(M, c, [(r * 0.72, foot - h * 0.05), (r * 0.72, top)], 32, IRON)
    for i in range(pairs):
        a = (i + 0.5) * TAU / pairs
        ca, sa = math.cos(a), math.sin(a)
        d = (sa, -ca)
        M.box((c[0] + ca * r * 0.80, c[1] + sa * r * 0.80), d, (r * 0.085, r * 0.12), foot - h * 0.05, top, TRIM)
        for s in (-1, 1):
            p = at((c[0] + ca * r * 0.98, c[1] + sa * r * 0.98), d, s * r * 0.062, 0)
            lathe(M, p, [(r * 0.058, foot - h * 0.05), (r * 0.058, foot - h * 0.03), (r * 0.042, foot - h * 0.02), (r * 0.037, top - h * 0.035), (r * 0.062, top)], 8, TRIM, crease=0.5)
        M.box((c[0] + ca * r * 0.98, c[1] + sa * r * 0.98), d, (r * 0.13, r * 0.09), top, top + h * 0.05, TRIM)
        p = (c[0] + ca * r * 0.93, c[1] + sa * r * 0.93)  # and over each pair a candlestick
        k = h * 0.15
        lathe(M, p, [(r * 0.075, top + h * 0.05), (r * 0.05, top + h * 0.05 + k * 0.22), (r * 0.085, top + h * 0.05 + k * 0.42), (r * 0.03, top + h * 0.05 + k * 0.62), (r * 0.06, top + h * 0.05 + k * 0.74), (0.0, top + h * 0.05 + k * 0.92)], 6, TRIM, crease=1)
        M.box((c[0] + ca * r * 0.76, c[1] + sa * r * 0.76), d, (r * 0.05, r * 0.14), top, crown - h * 0.05, TRIM)  # a buttress behind it
    lathe(M, c, [(r * 0.70, top), (r * 0.96, top), (r * 0.96, top + h * 0.03), (r * 1.02, top + h * 0.05), (r * 0.70, top + h * 0.06), (r * 0.66, crown - h * 0.035), (r * 0.76, crown - h * 0.01), (r * 0.76, crown), (r * 0.4, crown + h * 0.012)], 32, TRIM, crease=0.3)
    ball = r * 0.21
    neck = y + h - ball * 2.5
    spire = [(r * 0.50, crown), (r * 0.47, crown + h * 0.015), (r * 0.345, crown + (neck - crown) * 0.18), (r * 0.25, crown + (neck - crown) * 0.42), (r * 0.175, crown + (neck - crown) * 0.70), (r * 0.13, neck)]
    lathe(M, c, spire, 32, kind, crease=1.0)
    ribs(M, c, spire, pairs, r * 0.042, TRIM, proud=r * 0.075)
    lathe(M, c, [(r * 0.13, neck), (r * 0.24, neck + ball * 0.10), (r * 0.24, neck + ball * 0.22), (r * 0.12, neck + ball * 0.34), (r * 0.10, neck + ball * 0.55)], 20, TRIM, crease=0.6)
    lathe(M, c, [(ball * math.sin(t), y + h - ball - ball * math.cos(t)) for t in np.linspace(0.15, math.pi, 11)], 20, GILT, crease=3)
    return y + h


def drum(M, c, r, y0, y1, windows=8, fine=True, columns=False, arch=2, start=0.0, kind=BLANK, sides=None, slit=1.0, u0=0.0):
    """A round or many-sided wall with a window on every side or between columns, and a cornice."""
    n = sides or max(windows * 2, sides_for(r, fine))
    h = y1 - y0
    if sides:
        q = ngon(c, r, sides, start)
        for i in range(sides):
            M.upright(q[i], q[(i + 1) % sides], y0, y1, y1, kind, u0=u0)
    else:
        lathe(M, c, [(r, y0), (r, y1)], n, kind, start)
    t = min(TAU / windows * r * 0.42, h * 0.32, 2.6)
    for i in range(windows):
        a = start - (i + 0.5) * TAU / windows
        d = (math.sin(a), -math.cos(a))
        rr = r * (math.cos(math.pi / sides) if sides and sides == windows else math.cos(math.pi / n) if not sides else math.cos(math.pi / n))
        p = (c[0] + math.cos(a) * rr, c[1] + math.sin(a) * rr)
        opening(M, p, d, 0, t * slit, y0 + h * 0.18, y0 + h * 0.18 + min(h * 0.66, t * 3.2), arch, GLASS, frame=t * 0.16 + 0.04 if slit == 1 else 0.17, fine=fine, proud=0.12, o=0.02)
        if columns:
            for e in (-0.5,) if r < 8 else (-0.62, -0.38):
                b = a + e * TAU / windows
                cr = r * 0.028 + 0.12
                column(M, (c[0] + math.cos(b) * (r + cr * 1.6), c[1] + math.sin(b) * (r + cr * 1.6)), y0, y1 - h * 0.13, cr, "corinthian", (math.cos(b), math.sin(b)), fine=False, sides=8)
    o = (r * 0.028 + 0.12) * 2.9 if columns else 0.0
    if columns:
        lathe(M, c, [(r, y1 - h * 0.13), (r + o, y1 - h * 0.13), (r + o, y1 - h * 0.05), (r + o + h * 0.05, y1 - h * 0.03), (r + o + h * 0.05, y1), (r, y1 + 0.02)], n, TRIM, start, crease=0.3)
    else:
        k = 0.12 + h * 0.03
        lathe(M, c, [(r, y1 - k * 2.4), (r + k * 0.5, y1 - k * 2.0), (r + k * 0.6, y1 - k), (r + k * 1.5, y1 - k * 0.6), (r + k * 1.5, y1), (r * 0.9, y1 + 0.03)], sides or n, TRIM, start, crease=0.3)
    return o


def lantern(M, c, r, y, h, sides=8, kind=SHEET, fine=True, bulb=False):
    """The little open house on top of a dome or a tower. Returns the height of its roof's tip."""
    b = y + h * 0.5
    lathe(M, c, [(r * 1.25, y), (r * 1.25, y + h * 0.07), (r * 0.8, y + h * 0.08)], sides, TRIM, crease=0.3)
    lathe(M, c, [(r * 0.72, y + h * 0.05), (r * 0.72, b)], sides, IRON)
    if fine:
        for i in range(sides):
            a = (i + 0.5) * TAU / sides
            lathe(M, (c[0] + math.cos(a) * r * 0.95, c[1] + math.sin(a) * r * 0.95), [(r * 0.13, y + h * 0.07), (r * 0.11, b)], 6, TRIM)
    lathe(M, c, [(r * 0.8, b - h * 0.02), (r * 1.12, b), (r * 1.2, b + h * 0.05), (r * 0.95, b + h * 0.06)], sides * 2, TRIM, crease=0.3)
    q = onion_profile(r * 0.72, b + h * 0.05, h * 0.45) if bulb else [(r * 0.98, b + h * 0.05), (r * 0.8, b + h * 0.16), (r * 0.42, b + h * 0.26), (r * 0.2, b + h * 0.36), (0.02, y + h)]
    lathe(M, c, q, sides * 2, kind, crease=1.0)
    return y + h
