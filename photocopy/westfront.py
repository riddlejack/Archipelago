"""The ends of a pointed church as masons built them: the wall a metre thick, a door in stepped rings, over it the great window with its
stone tracery (or a rose, where France taught), narrower lights beside it, string courses, a coping up the gable and a flower on top.
churches.py calls `end` for the front and for every gable; what it is made of comes from gothic.py, where the great cathedrals are."""

from __future__ import annotations

import math
from types import SimpleNamespace

import numpy as np
import shapely

from . import gothic
from . import ornament as o
from . import masses as ms
from .buildings import BLANK, GLASS, LEVEL, TIMBER, TRIM


def fits(look, s, near) -> bool:
    """Whether a wall end is worth it: pointed, broad and high."""
    return near and look.arch == 3 and s.L > 6 and s.eave - s.low > 4.5 and s.peak - s.eave > .8


def choose(j, A, E, front) -> tuple | None:
    """Which wall has the great door, when somebody drew the church in parts: broad, high, near the middle and at the very front; (mass, side).
    None where a tower stands there, which has the door itself."""
    P = ms.corners(j.poly)
    c, across = np.array([j.poly.centroid.x, j.poly.centroid.y]), np.array([-front[1], front[0]])
    v, u = P @ across, P @ front
    mid, wide, far = (v.min() + v.max()) / 2, max(v.max() - v.min(), 1), u.max()
    if nave := next((m.tags["nave"] for m in A if m.tags.get("nave")), None):  # (a cloister beside it is no part of the front)
        mid, wide = float(np.array(nave) @ across), min(wide, 60)
    elif j.tags.get("parts") and wide > 60 and (high := max((m for m in A if m.role != "tower" and m.foot < j.ground + 2.5 and m.poly.area > .08 * j.poly.area and m.peak - j.ground > 18), key=lambda m: m.peak, default=None)) is not None:
        mid, wide = float(np.array([high.poly.centroid.x, high.poly.centroid.y]) @ across), 60  # (nor one that belongs to the same outline: Toledo's)
    pair = sorted((m for m in A if m.role == "tower" and m.poly.area > 30 and m.foot < j.ground + 2), key=lambda m: -(np.array([m.poly.centroid.x, m.poly.centroid.y]) @ front))[:2]
    if len(pair) == 2 and .7 < pair[0].poly.area / pair[1].poly.area < 1.4 and abs(pair[0].peak - pair[1].peak) < .15 * pair[0].peak:  # two alike, side by side: the door is between them, whatever chapel stands farther out (Bayeux)
        T = np.array([[m.poly.centroid.x, m.poly.centroid.y] for m in pair])
        gap = abs((T[0] - T[1]) @ across)
        if gap > 8 and abs((T[0] - T[1]) @ front) < 4 and max(T @ front) > far - 22:
            mid, wide, far = float((T @ across).mean()), min(wide, 1.6 * gap), min(far, float((T @ front).max()) + 9)
    best = (0.0, None)
    for m in A:
        q = np.array([m.poly.centroid.x, m.poly.centroid.y])
        if m.role == "tower" and m.poly.area > 14 and m.foot < j.ground + 2 and abs(q @ across - mid) < .16 * wide and q @ front + math.sqrt(m.poly.area) > far - 4 and any(s.low < j.ground + 2.5 and s.L > 3 and np.dot(o.out(s.d), front) > .8 for s in ms.sides(j, A, m, E)):
            return None  # (not where it stands on a broader foot, which is the front)
        if m.role not in ("nave", "body", "porch", "aisle", "transept", "chancel"):
            continue
        for s in ms.sides(j, A, m, E):
            n = o.out(s.d)
            if s.party or n[0] * front[0] + n[1] * front[1] < .9 or s.L < 3.8 or s.eave - j.ground < 5 or m.foot > j.ground + 2.5:
                continue
            if s.low > j.ground + 2.5 and any(q is not m and q.role not in ("column", "pole") and q.peak > j.ground + 2.5 and q.poly.contains(shapely.Point(*o.at(s.a, s.d, s.L * t, .4))) for q in A for t in (.25, .5, .75)):
                continue  # (turrets on its corners do not matter)
            q = np.asarray(o.at(s.a, s.d, s.L / 2))
            score = s.L * min(s.peak - j.ground, 30) * math.exp(-((q @ across - mid) / (.22 * wide)) ** 2) * math.exp(-max(far - q @ front, 0) / 9)
            best = max(best, (score, (id(m), s.i)), key=lambda t: t[0])
    return best[1]


def _door(W, x, w, y1, deep):
    """Rings of stone that step back to two leaves of oak."""
    n = 4 if w > 2.4 else 3
    G = [gothic.lancet(x, w * (1 - .13 * i), -.5, y1 - w * .075 * i, 9) for i in range(n + 1)]
    for i in range(n):
        z = -deep * (i + .3) / n
        W.plate(G[i].difference(G[i + 1]), z, z - deep / n, TRIM if i % 2 == 0 else BLANK)
    W.flat(G[-1], -deep, TIMBER)
    W.box(x - .04, x + .04, -.5, G[-1].bounds[3] - .15, -deep, -deep + .06, TRIM)
    W.plate(gothic.rib(G[0], .28).intersection(shapely.box(x - w, y1 - w * 1.1, x + w, y1 + 2)), .22, 0, TRIM)
    for i, y in enumerate((-.18, -.34)):
        W.box(x - w * .62 - .3 * i, x + w * .62 + .3 * i, y - .5, y + .16, -deep, .3 + .34 * i, TRIM)


def end(j, M, A, m, s, look, door: bool, upto: float | None = None) -> None:
    """One gable end of the church `m`; `door`: the one that people go in by. `upto`: only so high, the foot of a tower."""
    L, T = s.L, float(np.clip(s.L * .07, .7, 1.2))
    g = max(s.low, j.ground) if door else s.low
    if door and upto is None:  # a pier or a thin block drawn before it by less than the wall is thick would fill its doors from behind (Segovia, Salamanca)
        before = [q.poly for q in A if q is not m and q.role not in ("pole", "tower") and q.foot < g + 2 and q.eave > g + 4]
        proud = max((d for d in np.arange(.1, 2.6, .25) if any(q.contains(shapely.Point(*o.at(s.a, s.d, L * t, d))) for q in before for t in (.35, .42, .5, .58, .65))), default=0.0)
        T += proud + .2 if proud else 0
    a = np.asarray(o.at(s.a, s.d, 0, T))
    W = gothic.Wall(M, SimpleNamespace(w=lambda u, v: (u, v), y=g, e=np.array([1.0, 0.0])), a, a + np.asarray(s.d) * L)
    roof = s.peak if upto is None else g + upto
    H, G, c, foot = min(s.eave, roof) - g, max(roof - s.eave, 0.0), L / 2, min(j.base - .4, g - .3) - g if g < j.ground + 1 else 0.0
    xs = np.linspace(0, L, 49)
    line = shapely.LineString([(x, min(float(m.top(*o.at(s.a, s.d, x, -.05))), roof) - g) for x in xs]).simplify(.08)  # the top of the wall as the roof leaves it
    top_ = np.asarray(line.coords)
    slope = lambda x: float(np.interp(x, top_[:, 0], top_[:, 1]))
    others = [q for q in A if q is not m and q.role not in ("pole",)]

    def free(x, w, y0) -> bool:
        """Nothing stands before that stretch of the wall."""
        return not any(max(q.peak, q.eave) > g + y0 + .4 and q.foot < g + y0 + 9 and any(q.poly.contains(shapely.Point(*W.P(x + k * w, 0, .5)[::2])) for k in (-.5, 0, .5)) for q in others)

    holes, y = [], H * .10
    if door and free(c, 1.6, 0):
        slim = H > 1.5 * L  # between two towers, or the foot of one: everything narrow and tall
        w = float(np.clip(L * (.38 if slim else .25), 1.7, 5.2))
        y = min(w * (1.8 if slim else 1.55), H * .46)
        holes.append(("door", c, w, y))
        if L > 17 and H > 9:
            holes += [("door", x, w * .62, y * .68) for x in (L * .17, L * .83) if free(x, w * .62, 0)]
    sill = y + max(H * .07, .9) if door else H * .22
    w, most = float(np.clip(L * (.44 if L < 16 else .36), 1.8, 9.0)), 3.7 if H > 1.5 * L else 2.5
    full = look.known.get("fill") if door and upto is None else None
    if full:  # (Nantes: nearly the whole bay is glass)
        w = L * full
        sill = y + max(H * .04, .8)
    room = lambda w: slope(c + w / 2) - .5 - sill
    if free(c, w, sill):
        while w > 1.6 and room(w) < w * 1.45:
            w *= .92
        if look.rose and door and (4.5 < room(w) < 2.2 * w and L > 12 or look.known.get("middle") == "rose" and room(w) > 5):
            r = min(room(w) * .40, L * (.36 if look.known.get("middle") == "rose" else .20), 6.0)
            yy = min(H + G * .22, sill + room(w) * .5)
            holes.append(("rose", c, r, max(yy, sill + r)))
        elif room(w) > 2.2:
            holes.append(("window", c, w, sill, sill + min(room(w) * .97, w * most)))
    big = next((q for q in holes if q[0] != "door"), None)
    if L > 13 and not full:  # on either side, before the aisles
        for x in (L * .16, L * .84):
            k = min(L * .11, 2.6)
            y0 = max([q[3] + .7 for q in holes if q[0] == "door" and abs(q[1] - x) < q[2]] + [sill * .8])
            y1 = min(slope(x + (k / 2 if x > c else -k / 2)) - .7, y0 + k * 3.4)
            if y1 - y0 > k * 1.5 and free(x, k, y0) and (big is None or abs(x - c) > k / 2 + big[2] * (1 if big[0] == "rose" else .5) + .5):
                holes.append(("window", x, k, y0, y1))
    if big:
        top = big[3] + big[2] if big[0] == "rose" else big[4]
        k = min((roof - g - top) * .20, .9)
        if k > .3 and min(slope(c - k * 1.4), slope(c + k * 1.4)) > top + (roof - g - top) * .44 + k * 1.3:
            holes.append(("eye", c, k, top + (roof - g - top) * .44))

    wall = shapely.Polygon([(0, foot), (L, foot), *top_[::-1]])
    cut = {"door": lambda q: gothic.lancet(q[1], q[2], foot - .1, q[3], 9), "window": lambda q: gothic.lancet(q[1], q[2], q[3], q[4]), "rose": lambda q: shapely.Point(q[1], q[3]).buffer(q[2], quad_segs=12), "eye": lambda q: gothic.foils(q[1], q[3], q[2], 4, math.pi / 4, 3)}
    W.plate(wall.difference(shapely.union_all([cut[q[0]](q) for q in holes])) if holes else wall, 0, -T + .02, BLANK)
    for q in holes:
        if q[0] == "door":
            _door(W, *q[1:], T - .06)
        elif q[0] == "rose":
            gothic.rose(W, q[1], q[3], q[2], deep=T - .06, petals=12 if q[2] > 2 else 8)
        elif q[0] == "eye":
            W.flat(cut["eye"](q).buffer(.05), -T + .1, GLASS)
        else:
            gothic.window(W, q[1], q[2], q[3], q[4], 1 if q[2] < 1.3 else 2 if q[2] < 3 else 4 if q[2] < 6.5 else 6, T - .06)
    for y in {round(sill - .45, 2), round(H, 2)} if door else {round(sill - .45, 2)}:  # string courses, stopped by whatever they meet
        x = 0.0
        for q in sorted((q for q in holes if q[0] != "eye"), key=lambda q: q[1]):
            half = q[2] if q[0] == "rose" else q[2] / 2
            y0, y1 = (foot, q[3]) if q[0] == "door" else (q[3] - q[2], q[3] + q[2]) if q[0] == "rose" else (q[3], q[4])
            if y0 - .6 < y < y1 + .4:
                if q[1] - half - .35 > x + 1.2:
                    W.ledge(y, .3, .24, x, q[1] - half - .35)
                x = q[1] + half + .35
        if L > x + 1.2:
            W.ledge(y, .3, .24, x, L)
    if foot < 0 or g < j.ground + 1:  # the plinth
        x = 0.0
        for q in sorted((q for q in holes if q[0] == "door"), key=lambda q: q[1]):
            W.box(x, q[1] - q[2] * .8, foot, .75, 0, .16, BLANK, top=.1)
            x = q[1] + q[2] * .8
        W.box(x, L, foot, .75, 0, .16, BLANK, top=.1)
    rise = math.hypot(c, G)
    cope = .42 * rise / c
    up = [(x, y + cope) for x, y in top_]
    W.plate(shapely.Polygon([(-.15, top_[0, 1] - .1), *[(x, y - .1) for x, y in top_], (L + .15, top_[-1, 1] - .1), (L + .15, up[-1][1]), *up[::-1], (-.15, up[0][1])]), .16, -T - .25, TRIM)
    if look.pins and L > 9:
        n = int(rise / 1.7)
        for i in range(1, n):
            for sd in (-1, 1):
                x = c + sd * c * (1 - i / n)
                gothic.leaf(M, W.P(x, 0, -.2)[::2], g + slope(x) + cope - .1, .55, W.d * sd)
    if look.buttress and H > 4 and g < j.ground + 1:
        w = float(np.clip(H * .08, .5, 1.5))
        at = [w / 2, L - w / 2]
        if L > 12 and big:
            k = (big[2] if big[0] == "rose" else big[2] / 2) + w * .5 + .5
            dw = max([q[2] * .7 + w / 2 for q in holes if q[0] == "door" and q[1] == c] + [0])
            at += [c - max(k, dw), c + max(k, dw)]
        for i, x in enumerate(at):
            if all(abs(x - q[1]) > w / 2 + (q[2] if q[0] == "rose" else q[2] / 2) for q in holes if q[0] != "eye") and free(x, w, 0):
                p = W.P(0, 0, 0)
                o.buttress(M, (p[0], p[2]), s.d, x, w, w * (1.4 if i < 2 else 1.0), j.base - .4, g + (H if i < 2 else slope(x) - 1.2), pin=max(H * .25, 2.0) if look.pins and i < 2 else 0)


def clear(j, A, m, s) -> float:
    """How high a wall is hidden where it is freest, a quarter of its way at least. (`low` is the highest thing that stands before any of it: one transept across the aisles of Leiden's
    Pieterskerk had left fifty metres of them without a window.)"""
    n = o.out(s.d)
    P = [(s.a[0] + s.d[0] * s.L * t + n[0] * .35, s.a[1] + s.d[1] * s.L * t + n[1] * .35) for t in np.linspace(.03, .97, 25)]
    own = max(m.foot, j.ground)
    high = [max((float(q.top(*p)) for q in A if q is not m and q.role not in ("column", "pole") and q.foot < own + 1.5 and shapely.contains_xy(q.poly, *p)), default=own) for p in P]
    return max(float(np.quantile(high, .25)), own)


def side(j, M, A, m, s, look) -> int:
    """A long wall of a pointed church with buttresses: to every bay one broad window with stone tracery, all with one sill and one head, in a wall that is
    half a metre thick. How many bays it has, 0 where there is no room for that."""
    L, T, H = s.L, .5, s.eave - s.low
    if L < 2.4 or H < 5 or m.role not in ("nave", "body", "aisle", "transept", "chancel", "apse"):
        return 0
    n = max(1, round(L / float(np.clip(H * .48, 4.2, 7.5))))
    b, g = L / n, s.low
    low = g < j.ground + 2.5
    w = min(b * (.60 if b > 3.4 else .66), H * .42, 4.6)
    y0, y1 = H * (.26 if low else .14), H * (.90 if low else .88)
    y0 = max(y0, y1 - w * 4.6)
    if w < 1.3 or y1 - y0 < w * 1.3:
        return 0
    a = np.asarray(o.at(s.a, s.d, 0, T))
    W = gothic.Wall(M, SimpleNamespace(w=lambda u, v: (u, v), y=g, e=np.array([1.0, 0.0])), a, a + np.asarray(s.d) * L)
    others = [q for q in A if q is not m and q.role not in ("pole",)]
    free = lambda x: not any(max(q.peak, q.eave) > g + y0 + .4 and any(q.poly.contains(shapely.Point(*W.P(x + k * w, 0, .4)[::2])) for k in (-.5, 0, .5)) for q in others)
    at = [x for x in (np.arange(n) + .5) * b if free(x)]
    if not at:
        return 0
    foot = min(j.base - .4, g - .3) - g if low else 0.0
    W.plate(shapely.box(0, foot, L, H).difference(shapely.union_all([gothic.lancet(x, w, y0, y1) for x in at])), 0, -T + .02, BLANK)
    for x in at:
        gothic.window(W, x, w, y0, y1, 2 if w < 2.7 else 3 if w < 3.6 else 4, T - .05)
    W.ledge(y0 - .35, .22, .22, 0, L)
    W.ledge(H, .22, .3, 0, L)
    return n


def plain(j, M, A, m, s, look, door: bool) -> None:
    """The front of a round-arched or classical church that somebody drew in parts."""
    from . import churches
    churches.facade(j, M, A, m, s, look, np.random.default_rng(j.tags.get("seed") or 1), [t for t in A if t.role == "tower"])


def relief(A, front, ground: float, wide: tuple[float, float], far: float, high: float, step: float = .5, tall: float = 1.5):
    """How far out a front stands, stretch by stretch: (places across it, heights over the ground, metres along `front` for every height and place)."""
    across = np.array([-front[1], front[0]])
    vs, ys = np.arange(wide[0] + step / 2, wide[1], step), np.arange(tall / 2, high, tall)
    D = np.full((len(ys), len(vs)), -np.inf)
    rays = shapely.linestrings([[front * (far + 9) + across * v, front * (far - 22) + across * v] for v in vs])
    for m in A:
        if m.role == "pole" or m.poly.area < .8:
            continue
        g = shapely.intersection(m.poly, rays)
        k = (ys > m.foot - ground) & (ys < m.eave - ground)
        for i in np.flatnonzero(~shapely.is_empty(g)):
            D[k, i] = np.maximum(D[k, i], (shapely.get_coordinates(g[i]) @ front).max())
    return vs, ys, D


def bays(j, M, A, front, look) -> bool:
    """The great front that somebody drew as a block with its piers and nothing between them (Strasbourg): between two piers and two a deep portal under
    its gable, over it a tall window, or the rose in the middle, and high up the lights of the bell chambers. Says whether there was such a front."""
    top = max((m.peak for m in A if m.poly.area > 60), default=j.ground) - j.ground
    if top < 40:
        return False
    across = np.array([-front[1], front[0]])
    P = shapely.get_coordinates(shapely.union_all([m.poly for m in A if m.eave - j.ground > 14 and m.foot < j.ground + 3 and m.poly.area > 6]))
    if len(P) < 4:
        return False
    v, far = P @ across, (P @ front).max()
    near_ = v[P @ front > far - 9]
    if not 18 < near_.max() - near_.min() < 75:
        return False
    vs, ys, D = relief(A, front, j.ground, (near_.min(), near_.max()), far, min(top, 90))
    stands = np.where(np.isfinite(D), D, far - 99)
    mid = np.median(stands[(ys > .35 * ys.max() * .7) & (ys < 40)], 0) if (ys < 40).any() else stands[0]
    under = np.median(stands[(ys > 6) & (ys < 20)], 0)  # (between two towers the nave ends lower)
    mid = np.where(mid > far - 20, mid, under)
    found, deep = [], []
    for proud, least in ((2.2, 3.5), (1.4, 2.4)):  # what stands farthest out, from the ground up
        pier, runs, i = mid > far - proud, [], 0
        while i < len(vs):
            k = i
            while k < len(vs) and pier[k] == pier[i]:
                k += 1
            runs.append((bool(pier[i]), i, k))
            i = k
        found = [(i, k) for (p, i, k), a, b in zip(runs[1:-1], runs, runs[2:]) if not p and least < (k - i) * .5 < 22 and a[2] - a[1] >= 3 and b[2] - b[1] >= 3]
        deep = [float(np.median(mid[i + (k - i) // 3:k - (k - i) // 3])) for i, k in found]
        if len(found) in (3, 5) and all(proud < far - u < 9 for u in deep):
            break
    else:
        return False
    c = len(found) // 2
    # the front goes up as one wall as high as every bay does
    tops = [float(ys[np.flatnonzero(stands[:, (i + k) // 2] > u - 1.2).max()]) + .75 for (i, k), u in zip(found, deep)]
    H = min(t for n, t in enumerate(tops) if n != c or t > .8 * max(tops))
    if H < 32 or H < .74 * (vs[found[-1][1] - 1] - vs[found[0][0]]) or tops[c] < .36 * H:
        return False
    low = tops[c] < .8 * H  # between two towers stands only the gable of the nave (Brussels)
    turn = 1.0 if o.out(across)[0] * front[0] + o.out(across)[1] * front[1] > 0 else -1.0

    def reach(n: int, out: float, y0: float, y1: float) -> tuple[int, int, float]:
        """From where to where nothing hides a wall that far out, and how far along `front` that is."""
        (i, k), row = found[n], (ys > y0) & (ys < y1)
        at, third = (i + k) // 2, (k - i) // 4
        u = max(float(np.quantile(stands[row][:, i + third:k - third], .9)), deep[n] - 1) + out
        hides = np.quantile(stands[row], .8, axis=0) > u - .15
        lo = at - next((t for t in range(at) if hides[at - t]), at) + 1
        hi = at + next((t for t in range(len(vs) - at) if hides[at + t]), len(vs) - at)
        return lo, hi, u

    def wall(n: int, out: float, y0: float, y1: float):
        """The stretch between two piers at that depth, as a wall one can cut."""
        lo, hi, u = reach(n, out, y0, y1)
        a, b = across * (vs[lo] - .45) + front * u, across * (vs[hi - 1] + .45) + front * u
        veiled.append(shapely.Polygon([a + front * .6, b + front * .6, b - front * (out + 1.6), a - front * (out + 1.6)]))
        if turn < 0:
            a, b = b, a
        return gothic.Wall(M, SimpleNamespace(w=lambda x, z: (x, z), y=j.ground, e=np.array([1.0, 0.0])), a, b)

    for n, (i, k) in enumerate(found):  # the piers must bound each bay from the ground up, or it is no such front (Bayeux from the side)
        for y0, y1 in ((0, .27 * H), (.27 * H, .67 * H if n != c or not low else tops[n])):
            lo, hi, _ = reach(n, 1.5, y0, y1)
            if hi - lo > (k - i) + 9:
                return False
    veiled = M.__dict__.setdefault("veiled", [])  # (what stands behind it gets no piers and no windows of its own)
    t1, t2, foot = .27 * H, .67 * H, j.base - .4 - j.ground
    string = t1
    for n in range(len(found)):
        chief = n == c
        t1 = min(string, .46 * tops[n]) if chief and low else string  # (under a low gable the great window needs the room)
        # the portal: a porch of its own depth, its gable climbing over the string course
        i, k = found[n]
        out = float(np.clip(far - float(np.quantile(stands[ys < t1][:, i + (k - i) // 4:k - (k - i) // 4], .9)) - .7, 1.5, 3.0))
        W = wall(n, out, 0, t1)
        w = min(W.L * .80, 8.4 if chief else 6.0)
        h = min(w * 1.75, t1 * .84)
        many = (look.known.get("doors") or [0] * len(found))[n] if len(look.known.get("doors") or found) == len(found) else 0
        if many:  # bare arches side by side, open to the dark of the porch
            w = min(W.L * .86 / many - .5, 7.0)
            h = min(w * 1.9, t1 * .86)
            xs = [W.L / 2 + (q - (many - 1) / 2) * (w + .6) for q in range(many)]
            W.plate(shapely.box(0, foot, W.L, t1).difference(shapely.union_all([gothic.lancet(x, w, foot - .1, h, 9) for x in xs])), 0, -.9, BLANK)
            for x in xs:
                _door(W, x, w, h, out - .1)
            if t1 - h > 3:
                gothic.blind(W, .3, W.L - .3, h + 1.2, t1 - .8, 0, 1.1, .2)
        else:
            W.plate(shapely.box(0, foot, W.L, t1).difference(gothic.lancet(W.L / 2, w, foot - .1, h, 9)), 0, -.9, BLANK)
            gothic.portal(W, W.L / 2, w, h, out - .1, (t1 - h) + w * .75, True, n * 3, side=not chief)
        for q in (0, W.L - .6):  # (it may stand before everything else: Sens)
            W.box(q, q + .6, foot, t1 - .3, -out, -.05, BLANK)
        W.box(0, W.L, t1 - .5, t1, -out, .25, TRIM, top=.2)
        # the storey over it
        T = 1.5
        t2 = tops[n] if chief and low else .67 * H
        W = wall(n, T, t1, t2)
        x, L = W.L / 2, W.L
        hole, y0, y1 = [], t1 + 1.2, t2 - 1.6
        alike = look.known.get("middle") == "roses"
        if chief and look.rose and j.where != "low" or alike:
            r = min((min(k - i for i, k in found) * .5 if alike else L) * .455, (y1 - y0) * .42)
            cy = y1 - r * 1.22
            hole.append(shapely.Point(x, cy).buffer(r, quad_segs=12))
            W.plate(shapely.box(0, t1 - .6, L, t2).difference(hole[0]), 0, -T, BLANK)
            gothic.rose(W, x, cy, r, deep=T - .6, petals=16 if r > 4.5 else 12)
            W.plate(gothic.rib(gothic.lancet(x, min(r * 2.5, L * .97), cy - r * 1.1, min(cy + r * 1.42, t2 - .5), 9), .4).intersection(shapely.box(0, cy - r, L, t2 - .4)), .3, 0, TRIM)
            if cy - r - y0 > 3.2:
                gothic.arcade(W, y0 + .4, cy - r - .8, 1.3, z=.3, back=.28, wall=False)
        else:
            w = min(L * (.78 if chief and low else .62), 9.0 if chief else 6.5)
            W.plate(shapely.box(0, t1 - .6, L, t2).difference(gothic.lancet(x, w, y0 + 1.4, y1)), 0, -T, BLANK)
            gothic.window(W, x, w, y0 + 1.4, y1, 2 if w < 2.7 else 3 if w < 4 else 4 if w < 6.6 else 6, T - .6, gable=w * .9 if y1 + w * .55 < t2 else 0)
            gothic.clad(W, .15, L - .15, y0 + .4, t2 - 1.0, [(x - w * .72, x + w * .72, y0, t2)], step=1.0, proud=.2)
        W.ledge(t2, .7, .8)
        if chief and low:
            M.gable = j.ground + t2  # (from here up the nave's own gable goes on: `end`)
            continue
        # and the highest, where the bells hang
        W = wall(n, T, t2, H)
        x, L = W.L / 2, W.L
        k = max(2, round(L / 3.4)) if L > 5 else 1
        w, y0, y1 = L * .72 / k * (.86 if k > 1 else .8), t2 + 1.3, H - 2.4
        if chief:  # over the rose a row of apostles, and lower lights over them
            gothic.arcade(W, t2 + .5, t2 + 5.0, 1.45, z=.35, back=.33, figures=2.9, wall=False)
            y0 = t2 + 6.4
        xs = [x + (q - (k - 1) / 2) * L * .80 / k for q in range(k)]
        W.plate(shapely.box(0, t2, L, H).difference(shapely.union_all([gothic.lancet(q, w, y0, y1) for q in xs])), 0, -T, BLANK)
        for q in xs:
            gothic.window(W, q, w, y0, y1, 2 if w > 1.4 else 1, T - .6)
        gothic.blind(W, .2, L - .2, H - 2.0, H - .5, 0, 1.0, .2)
        W.ledge(H, .8, .8)
        gothic.rail(W, H, 1.4, z=.3, step=1.0)
        if not chief and look.known.get("crowned"):
            crowned(M, j.ground, (W.a + W.d * W.L / 2 - W.n * (W.L * .5 + 1)), W.d, min(W.L * .98, 13.0), H, look.known["crowned"])
    return True


def crowned(M, ground: float, c, d, side: float, y0: float, y1: float) -> None:
    """The top of a tower built when Gothic was already remembered (Orleans, Toul): a square storey of open arches between slender shafts, and on it a round one that ends in a wreath of points."""
    S = SimpleNamespace(w=lambda u, v: (u, v), y=ground, e=np.array([1.0, 0.0]))
    n, yaw = np.array([-d[1], d[0]]), math.atan2(d[1], d[0])
    mid = y0 + .56 * (y1 - y0)

    def storey(ring, a, b, many, back):
        for p, q in zip(ring, np.roll(ring, -1, 0)):
            W = gothic.Wall(M, S, p, q)
            w = W.L * .80 / many
            xs = [W.L / 2 + (i - (many - 1) / 2) * W.L * .88 / many for i in range(many)]
            G = [gothic.lancet(x, w * .86, a + 1.2, b - 1.6) for x in xs]
            W.plate(shapely.box(0, a, W.L, b).difference(shapely.union_all(G)), 0, -back, BLANK)
            for g, x in zip(G, xs):
                W.plate(gothic.tracery(x, w * .86, a + 1.2, b - 1.6, 2), -.3, -.6, TRIM)
            W.ledge(b, .6, .6)
            gothic.rail(W, b, 1.3, z=.1, step=1.0)
        M.level([tuple(p) for p in ring], b, LEVEL)

    half = side / 2
    square = np.array([c + d * u * half + n * v * half for u, v in ((-1, -1), (-1, 1), (1, 1), (1, -1))])
    r = .43 * side
    round_ = np.array([c + r * np.array([math.cos(t), math.sin(t)]) for t in yaw - np.arange(12) * math.pi / 6])
    for ring in (square, round_):  # seen from outside, left to right
        W = gothic.Wall(M, S, ring[0], ring[1])
        if W.n @ ((ring[0] + ring[1]) / 2 - c) < 0:
            ring[:] = ring[::-1].copy()
    storey(square, y0, mid, 3, 1.0)
    storey(round_, mid, y1 - 3.5, 1, .8)
    for p in square:
        q = p + (c - p) * .06
        gothic.pinnacle(M, S, q[0], q[1], side * .12, y0, mid - y0 + side * .55, shaft=.72, turn=yaw)
    for p in round_:
        gothic.pinnacle(M, S, p[0], p[1], side * .06, y1 - 4.5, 4.5, turn=yaw)
