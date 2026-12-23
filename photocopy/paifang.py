"""Paifang: the gates of Chinatowns, and of temples and old streets in China. Red posts on stone feet, painted beams, brackets that
step out under a roof of glazed tiles with its corners turned up, the middle one highest, and gilded words over the way in.

A map has the outline of the roofs and sometimes the height; the rest is how such gates are put together everywhere."""

from __future__ import annotations

import math
import re

import numpy as np
import shapely
import shapely.ops

from . import ornament as o
from . import surface
from .arches import NEVER
from .gates import _beam, _put

NAME = re.compile(r"\bchina ?town (?:friendship )?(?:gate(?:way)?|arch(?:way)?|paifang)\b|\bfriendship (?:gate|arch(?:way)?)$|\bchina (?:trade )?gate(?:way)?$|\bdragon gate(?:way)?$|\bpai(?:fang|lou)\b|\bchinese (?:gate(?:way)?|arch(?:way)?)$"
                  r"|\bgate of harmonious interest\b|牌坊$|牌[楼樓]$|(?:^|\()(?:中華|善隣|延平|朝陽|玄武|朱雀|長安)門\)?$", re.I)
SURE = re.compile(r"\bchina ?town (?:friendship )?(?:gate(?:way)?|arch(?:way)?)$|(?:^|\()(?:中華|善隣|延平|朝陽|玄武|朱雀|長安)門\)?$", re.I)  # and no restaurant's name
# what most of them say, read from the right: "All under heaven belongs to everybody", in Sun Yat-sen's hand
WORDS = (
    "12,86 88,86|5,52 95,52|50,86 46,50 32,22 5,2|50,52 62,28 95,2",
    "5,88 95,88|48,88 48,0|55,62 78,42",
    "30,98 38,86|15,80 72,80 66,62|42,80 30,50 5,18|28,62 80,62 75,44|20,44 90,44 84,10 70,2|25,30 22,12|40,28 42,14|54,28 58,15|68,28 73,17",
    "38,95 28,70 5,50|62,95 72,70 97,50|45,55 35,30 18,8 75,14|62,34 85,0",
)


def _names(p: dict) -> list[str]:
    n = p.get("names") or {}
    return [str(v).strip() for v in (p.get("name"), n.get("primary"), *dict(n.get("common") or []).values()) if v]


def known(p: dict, area: float, height: float) -> bool:
    return 3 < area < 260 and (not height or height < 26) and p.get("subtype") not in ("residential", "commercial", "education", "medical") and any(NAME.search(v) and not NEVER.search(v) for v in _names(p))


def find(w, raw) -> list[tuple[object, dict]]:
    """Gates the map has only as a named point: laid across the street that is nearest, from pavement to pavement."""
    near = w.data["near"]
    spots = [f for f in near.get("infrastructure", []) if f.props.get("subtype") != "transit"] + list(near.get("place", []))
    spots = [f for f in spots if f.geom.geom_type == "Point" and any(SURE.search(v) for v in _names({**f.props, "name": f.name}))]
    if not spots:
        return []
    there = [r[1] for r in raw if known(r[0], r[1].area, 0)]
    streets = [f for f in near.get("segment", []) if f.geom.geom_type == "LineString" and f.props.get("subtype") == "road" and not surface.raised(f) and f.props.get("class") not in ("steps", "cycleway", "motorway", "trunk", "track", "path", None)]
    out = []
    if not streets:
        return []
    tree, houses = shapely.STRtree([f.geom for f in streets]), shapely.STRtree([r[1] for r in raw])
    for f in spots:
        k = tree.query_nearest(f.geom, max_distance=25)
        if not len(k) or any(f.geom.distance(q) < 60 for q in there) or not w.grids[0].contains(f.geom.x, f.geom.y, 12):
            continue
        s = streets[int(k[0])]
        at = s.geom.project(f.geom)
        at = min(max(at, min(5.0, s.geom.length / 2)), s.geom.length - min(5.0, s.geom.length / 2))
        p, q = (s.geom.interpolate(v) for v in (max(at - 1, 0), min(at + 1, s.geom.length)))
        c, way = s.geom.interpolate(at), np.array([q.x - p.x, q.y - p.y])
        across = np.array([-way[1], way[0]]) / max(np.hypot(*way), 1e-6)
        for half in np.arange(min(surface.width_of(s) / 2 + 2.6, 13), 2.4, -.4):  # as wide as the houses leave room for
            shape = shapely.LineString([(c.x - across[0] * half, c.y - across[1] * half), (c.x + across[0] * half, c.y + across[1] * half)]).buffer(1.2, cap_style="flat")
            if not len(houses.query(shape, predicate="intersects")):
                there.append(shape)
                out.append((shape, dict(class_="paifang", name=f.name or "", height=None, min_height=0.0)))
                break
    return out


class _Frame:
    """Places by metres across the way, up, and along it."""

    def __init__(self, M, c, a, y):
        self.M, self.c, self.a, self.d, self.y = M, np.array(c), np.array(a), np.array((-a[1], a[0])), y

    def at(self, x, y, z):
        q = self.c + self.a * x + self.d * z
        return float(q[0]), float(self.y + y), float(q[1])

    def way(self, x, y, z):
        q = self.a * x + self.d * z
        n = math.sqrt(x * x + y * y + z * z) or 1.0
        return float(q[0] / n), y / n, float(q[1] / n)

    def box(self, x, z, half, y0, y1, kind, under=True):
        p = self.c + self.a * x + self.d * z
        self.M.box((float(p[0]), float(p[1])), tuple(self.a), half, self.y + y0, self.y + y1, kind, under=under)

    def sheet(self, G, toward, kind, uv=None):
        """A bent surface through a grid of points, its light rounded. `toward` is roughly the way it faces."""
        G = np.asarray(G, float)
        n = np.cross(np.gradient(G, axis=1), np.gradient(G, axis=0))
        n /= np.maximum(np.linalg.norm(n, axis=2), 1e-9)[..., None]
        if (n * np.asarray(toward)).sum(2).mean() < 0:
            n = -n
        M, (h, w) = self.M, G.shape[:2]
        for i in range(h - 1):
            for k in range(w - 1):
                q = [(i, k), (i, k + 1), (i + 1, k + 1), (i + 1, k)]
                p = [G[v] for v in q]
                m = sum(n[v] for v in q)
                for t in ((0, 1, 2), (0, 2, 3)):
                    e = np.cross(p[t[1]] - p[t[0]], p[t[2]] - p[t[0]])
                    if np.linalg.norm(e) < 1e-7:
                        continue
                    t = t if e @ m > 0 else t[::-1]
                    s = len(M.P)
                    M.face([self.at(*p[v]) for v in t], self.way(*(m / np.linalg.norm(m))), kind, None if uv is None else [uv[q[v]] for v in t])
                    for r, v in enumerate(t):
                        M.N[s + r] = self.way(*n[q[v]])

    def rib(self, pts, wide, high, kind, ends=True):
        """A bar with a square section along a bent line; its size may change on the way."""
        p = np.asarray(pts, float)
        W, H = np.broadcast_to(wide, len(p)), np.broadcast_to(high, len(p))
        T = np.gradient(p, axis=0)
        T /= np.maximum(np.linalg.norm(T, axis=1), 1e-9)[:, None]
        S = np.cross(T, (0.0, 1.0, 0.0))
        flat = np.linalg.norm(S, axis=1) < .15
        S[flat] = (0.0, 0.0, 1.0)
        S /= np.linalg.norm(S, axis=1)[:, None]
        for i in range(1, len(S)):  # where the line turns over, the bar does not
            if S[i] @ S[i - 1] < 0:
                S[i] = -S[i]
        U = np.cross(S, T)
        ring = [[p[i] + S[i] * W[i] / 2 * a + U[i] * H[i] / 2 * b for a, b in ((-1, -1), (1, -1), (1, 1), (-1, 1))] for i in range(len(p))]
        for i in range(len(p) - 1):
            for k, n in enumerate((-U[i], S[i], U[i], -S[i])):
                q = [ring[i][k], ring[i][(k + 1) % 4], ring[i + 1][(k + 1) % 4], ring[i + 1][k]]
                _put(self.M, [self.at(*v) for v in q], self.way(*n), kind)
        if ends:
            for i, s in ((0, -1), (-1, 1)):
                _put(self.M, [self.at(*v) for v in ring[i]], self.way(*(T[i] * s)), kind)


def _roof(F, x, half, deep, y, rise, lift, near, crest) -> None:
    """Hipped below and gabled above, hollow in the slope, corners up. `half` and `deep` are half its length and width at the eaves."""
    from .buildings import ACCENT, BLANK, GILT, PITCHED, TIMBER
    turn = .5  # how far up the slope the hips end and the gable stands
    draw = min(deep * .85, half * .45)
    n, m = (21, 7) if near else (9, 4)
    U, V = np.linspace(-1, 1, n), np.linspace(0, 1, m)
    long = lambda v: half - draw * min(v / turn, 1)
    up = lambda e, v: y + rise * (.42 * v + .58 * v * v) + lift * abs(e) ** 4 * max(1 - v / turn, 0) ** 1.6
    out_ = lambda e, v: 1 + .10 * abs(e) ** 6 * max(1 - v / turn, 0)
    far = math.hypot(deep, rise)
    for s in (-1, 1):
        G = [[(x + u * long(v) * out_(u, v), up(u, v), s * deep * (1 - v) * out_(u, v)) for u in U] for v in V]
        F.sheet(G, (0, 1, s * .8), PITCHED, {(i, k): (300 + G[i][k][0], v * far) for i, v in enumerate(V) for k in range(n)})
        W = np.linspace(-1, 1, max(5, n // 2))
        low = V[V <= turn + 1e-6] if near else np.array([0, turn])
        low = np.unique(np.r_[low, turn])
        G = [[(x + s * long(v) * out_(e, v), up(e, v), e * deep * (1 - v) * out_(e, v)) for e in W] for v in low]
        F.sheet(G, (s, .8, 0), PITCHED, {(i, k): (300 + G[i][k][2], v * far) for i, v in enumerate(low) for k in range(len(W))})
        top = [v for v in V if v > turn] or [1.0]  # the gable
        xs = x + s * (long(1) - .06)
        side = [(xs, up(0, turn), -deep * (1 - turn))] + [(xs, up(0, v), -deep * (1 - v)) for v in top] + [(xs, up(0, v), deep * (1 - v)) for v in top[-2::-1]] + [(xs, up(0, turn), deep * (1 - turn))]
        for a, b in zip(side[1:], side[2:]):
            _put(F.M, [F.at(*side[0]), F.at(*a), F.at(*b)], F.way(s, 0, 0), BLANK)
        # the edge of the tiles, and what one sees under them
        E = [(x + u * long(0) * out_(u, 0), up(u, 0), s * deep * out_(u, 0)) for u in U]
        t = .10 + .012 * deep
        F.sheet([[(a, b - t, c) for a, b, c in E], E], (0, 0, s), PITCHED)
        F.sheet([[(x + u * (long(0) - deep * .55), y - t * 1.2, s * deep * .45) for u in U], [(a, b - t, c) for a, b, c in E]], (0, -1, 0), ACCENT)
        E = [(x + s * long(0) * out_(e, 0), up(e, 0), e * deep * out_(e, 0)) for e in W]
        F.sheet([[(a, b - t, c) for a, b, c in E], E], (s, 0, 0), PITCHED)
        F.sheet([[(x + s * (long(0) - deep * .55), y - t * 1.2, e * deep * .45) for e in W], [(a, b - t, c) for a, b, c in E]], (0, -1, 0), ACCENT)
        if near:
            step = .34
            for u in np.arange(-long(0) + step / 2, long(0), step):  # the round end of every row of tiles, and the rafter under it
                e = u / long(0)
                F.box(x + u * out_(e, 0), s * (deep * out_(e, 0) + .01), (.055, .025), up(e, 0) - .10, up(e, 0) + .035, GILT if crest else PITCHED)
                F.rib([(x + u * .93, y - t * 1.4, s * deep * .5), (x + u * out_(e, 0), up(e, 0) - t - .05, s * deep * .97 * out_(e, 0))], .07, .08, TIMBER)
            for c in (-1, 1):  # ribs down the hips and the edge of the gable, with a beast sitting at the end
                line = [(x + c * long(v) * out_(1, v), up(1, v) + .06, s * deep * (1 - v) * out_(1, v)) for v in np.linspace(0, turn, 7)]
                F.rib([(line[0][0] + c * .16, line[0][1] + .15, line[0][2] + s * .10)] + line, .13, .17, PITCHED)
                F.rib([(x + c * (long(1) - .05), up(0, v) + .06, s * deep * (1 - v)) for v in np.linspace(turn * .8, 1, 6)], .13, .17, PITCHED)
                for k in range(1, 4):
                    q = np.array(line[k])
                    F.box(q[0], q[2], (.05, .05), q[1] + .06, q[1] + .24, PITCHED, under=False)
    yr = up(0, 1)
    k = max(.16, rise * .16)
    c = F.c + F.a * x
    _beam(F.M, (float(c[0]), float(c[1])), tuple(F.a), long(1) + .05, F.y + yr - .06, k + .1, k * .8, k * .5, PITCHED)
    for s in (-1, 1):  # the dragon that swallows the ridge, its tail curled inward
        r, cx = k * 1.5, x + s * (long(1) - k * .4)
        t = np.linspace(-.5, 1.15, 11) * math.pi
        R = r * np.linspace(1, .55, len(t))
        F.rib([(cx + s * q * .8 * math.cos(a), yr + k * .6 + r * .9 + q * .9 * math.sin(a), 0) for a, q in zip(t, R)], np.linspace(k * 1.1, k * .3, len(t)), np.linspace(k * 1.1, k * .35, len(t)), PITCHED)
    if crest and near:  # two dragons after the pearl
        r = rise * .20
        b = F.at(x, 0, 0)
        o.lathe(F.M, (b[0], b[2]), [(max(r * math.sin(a), 0), F.y + yr + k + r * 1.3 - r * math.cos(a)) for a in np.linspace(0, math.pi, 9)], 14, GILT)
        for a in np.arange(5) * math.pi / 4:
            F.rib([(x + r * 1.05 * math.cos(a), yr + k + r * (1.3 + 1.05 * math.sin(a)), 0), (x + r * 1.7 * math.cos(a), yr + k + r * (1.45 + 1.7 * math.sin(a)), 0)], (.09, .02), (.09, .02), GILT)
        for s in (-1, 1):
            t = np.linspace(0, 1, 26)
            X = x + s * (r * 2.6 + t * (long(1) - r * 4.6))
            Y = yr + k + rise * (.17 + .15 * np.sin(t * 13 + .8) * (1 - .3 * t) + .16 * (1 - t) ** 3)
            Z = .10 * np.cos(t * 13)
            thick = rise * .15 * np.minimum(1, .55 + 3 * t) * (1 - .8 * t ** 2.2)
            F.rib(np.column_stack([X, Y, Z]), thick, thick, GILT)
            for i in range(2, 23, 2):  # the comb along its back
                F.rib([(X[i], Y[i] + thick[i] * .4, Z[i]), (X[i] + s * .05, Y[i] + thick[i] * 1.05, Z[i])], (.05, .01), (.09, .01), BLANK)
            for i in (5, 9, 15, 19):  # legs
                F.rib([(X[i], Y[i], Z[i]), (X[i] - s * .10, yr + k + .10, Z[i] + .14), (X[i] - s * .20, yr + k - .02, Z[i] + .10)], .06, .06, GILT)
            q = np.array([X[0], Y[0] + rise * .05, 0])  # and its head: jaws, horns, beard
            F.rib([q + (s * rise * .06, 0, 0), q + (-s * rise * .05, rise * .02, 0), q + (-s * rise * .17, 0, 0)], (rise * .13, rise * .15, rise * .07), (rise * .12, rise * .14, rise * .05), GILT)
            F.rib([q + (0, -rise * .06, 0), q + (-s * rise * .14, -rise * .10, 0)], (rise * .10, rise * .05), .03, BLANK)
            for z in (-1, 1):
                F.rib([q + (0, rise * .05, z * .05), q + (s * rise * .08, rise * .15, z * .09), q + (s * rise * .19, rise * .19, z * .10)], (.05, .04, .015), (.05, .04, .015), GILT)


def _brackets(F, x0, x1, y0, y1, deep, near) -> None:
    """Rows of arms and blocks that step out one over another to carry the eaves."""
    from .buildings import ACCENT, BLANK, GILT, TIMBER
    h = (y1 - y0) / 3
    F.box((x0 + x1) / 2, 0, ((x1 - x0) / 2, deep * .16), y0, y1, BLANK)
    if not near:
        F.box((x0 + x1) / 2, 0, ((x1 - x0) / 2, deep * .34), y0 + h, y1, ACCENT)
        return
    n = max(2, round((x1 - x0) / .62))
    for i in range(n + 1):
        x = x0 + (x1 - x0) * i / n
        for k in range(3):
            w, z, y = .07 + .055 * k, deep * (.20 + .13 * k), y0 + h * k
            F.box(x, 0, (.05, z), y + h * .30, y + h * .72, ACCENT if (i + k) % 2 else TIMBER)  # the arm that reaches out
            F.box(x, 0, (w + .07, deep * .19), y + h * .30, y + h * .72, TIMBER if (i + k) % 2 else ACCENT)
            for s in (-1, 1):
                F.box(x, s * (z - .05), (.085, .06), y + h * .72, y + h * 1.02, GILT if k == 2 else BLANK)
                if k:
                    F.box(x, s * (z - .05), (w, .045), y + h * .42, y + h * .74, ACCENT if i % 2 else TIMBER)


def _word(F, strokes, x, y, size, z, side, kind) -> None:
    """One character, brushed: thick where the brush comes down, thin where it leaves."""
    for s in strokes.split("|"):
        p = np.array([[float(v) / 100 for v in q.split(",")] for q in s.split()])
        t = np.r_[0, np.cumsum(np.hypot(*np.diff(p, axis=0).T))]
        u = np.linspace(0, t[-1], max(2, 2 * len(p) - 1))
        p = np.column_stack([np.interp(u, t, p[:, i]) for i in (0, 1)])
        flat = abs(p[-1, 1] - p[0, 1]) < .05
        w = size * .05 * (np.interp(u / t[-1], (0, .5, 1), (1.1, .8, 1.25)) if flat else np.interp(u / t[-1], (0, .2, 1), (1.35, 1.05, .55)))
        d = np.gradient(p, axis=0)
        d /= np.hypot(*d.T)[:, None]
        m = np.column_stack([-d[:, 1], d[:, 0]]) * w[:, None] / size
        for i in range(len(p) - 1):
            q = [F.at(x + side * (v[0] - .5) * size, y + v[1] * size, z) for v in (p[i] - m[i], p[i + 1] - m[i + 1], p[i + 1] + m[i + 1], p[i] + m[i])]
            _put(F.M, q, F.way(0, 0, 1 if z > 0 else -1), kind)


def raise_gate(j, M, look, rng):
    from .buildings import ACCENT, BLANK, GILT, IRON, TRIM
    q = np.asarray(shapely.minimum_rotated_rectangle(j.poly).exterior.coords)[:4]
    e = q[1] - q[0], q[2] - q[1]
    long, short = sorted((float(np.hypot(*v)) for v in e), reverse=True)
    a = max(e, key=lambda v: np.hypot(*v)) / long
    c = q.mean(0)
    told = j.tags.get("height")
    H = float(np.clip(told or long * .55 + 3.6, 5.5, 18))
    long, deep, near = max(long, 4.5), float(np.clip(short / 2, .9, 2.2)), j.near
    F = _Frame(M, c, a, j.ground)
    bays = 1 if long < 7.5 else 3 if long < 30 else 5
    over = min(.9, long * .06)  # how far the eaves reach past the last post
    span = long - 2 * over
    share = {1: [1.0], 3: [.26, .48, .26], 5: [.14, .19, .34, .19, .14]}[bays]
    edge = -span / 2 + np.r_[0, np.cumsum(share)] * span
    r = float(np.clip(H * .026, .14, .34))
    mid = bays // 2
    rise = {b: H * (.15 if b == mid else .115) for b in range(bays)}
    eave = {b: H * (.765 - .20 * abs(b - mid) ** .8) for b in range(bays)}
    for k, x in enumerate(edge):  # posts, on a stone foot
        top = max(eave[b] for b in (k - 1, k) if 0 <= b < bays) - H * .05
        F.box(x, 0, (r * 2.0, r * 2.0), j.base - j.ground - .4, r * 1.1, TRIM, under=False)
        F.box(x, 0, (r * 1.7, r * 1.7), r * 1.1, r * 1.5, TRIM, under=False)
        p = F.at(x, 0, 0)
        y = j.ground
        o.lathe(M, (p[0], p[2]), [(r * 1.25, y + r * 1.5), (r * 1.6, y + r * 2.1), (r * 1.55, y + r * 2.7), (r * 1.1, y + r * 3.2)], 16, TRIM)
        o.lathe(M, (p[0], p[2]), [(r, y + r * 3.1), (r, y + top)], 16 if near else 8, BLANK)
        if near:
            for v in (.0, .06):
                o.lathe(M, (p[0], p[2]), [(r * 1.04, y + top * (.93 - v)), (r * 1.04, y + top * (.95 - v))], 16, GILT)
    for b in range(bays):
        x0, x1 = edge[b], edge[b + 1]
        x, w, main = (x0 + x1) / 2, x1 - x0, b == mid
        top, k = eave[b], H * .05
        y3 = top - H * (.085 if main else .065)  # under the brackets
        y2 = y3 - k * .9
        y1 = y2 - H * (.10 if main else .055)  # the board between two beams
        y0 = y1 - k
        half = w / 2 - r * .6
        F.box(x, 0, (half, r * .72), y0, y1, ACCENT)
        F.box(x, 0, (half, r * .30), y1, y2, BLANK, under=False)
        F.box(x, 0, (w / 2 + r * 1.2, r * .85), y2, y3, ACCENT)
        if near:
            for s in (-1, 1):  # gold lines and fields painted on the beams
                for lo, hi, z in ((y0, y1, r * .72), (y2, y3, r * .85)):
                    t = (hi - lo) * .09
                    for u, v, y in ((half * .97, t, lo + t * 1.6), (half * .97, t, hi - t * 2.6), (half * .30, (hi - lo) * .46, lo + (hi - lo) * .27)):
                        _put(M, [F.at(x + i * u, y + n * v, s * (z + .012)) for i, n in ((-1, 0), (1, 0), (1, 1), (-1, 1))], F.way(0, 0, s), GILT if v == t else BLANK)
                    for i in (-1, 1):
                        for g in (.42, .62, .82):
                            m, l = (lo + hi) / 2, (hi - lo) * .26
                            _put(M, [F.at(x + i * half * g + p * l, m + n * l, s * (z + .014)) for p, n in ((-1, 0), (0, -1), (1, 0), (0, 1))], F.way(0, 0, s), GILT if g != .62 else BLANK)
            for i in (-1, 1):  # carved wings where the beam meets the post
                p = [(x + i * (half + r * .1), y0), (x + i * (half - w * .16), y0), (x + i * (half - w * .12), y0 - k * .5), (x + i * (half - w * .05), y0 - k * .9), (x + i * (half + r * .1), y0 - k * 1.9)]
                for s in (-1, 1):
                    for u, v in zip(p[1:], p[2:]):
                        _put(M, [F.at(*g, s * .05) for g in (p[0], u, v)], F.way(0, 0, s), GILT)
        if main:
            h = min((y3 - y0) * .98, w * .24)  # the board with the words
            y, u = (y0 + y3) / 2 - h / 2, min(half * .80, h * 2.05)
            F.box(x, 0, (u, r * 1.10), y, y + h, IRON)
            for s in (-1, 1):
                z = s * (r * 1.10 + .015)
                b_ = h * .075
                for m, n, i, l in ((-u, u, y, y + b_), (-u, u, y + h - b_, y + h), (-u, -u + b_, y, y + h), (u - b_, u, y, y + h)):
                    _put(M, [F.at(x + m, i, z), F.at(x + n, i, z), F.at(x + n, l, z), F.at(x + m, l, z)], F.way(0, 0, s), GILT)
                size, seen = min(h * .62, u * .40), _right(F, s)
                for i, word in enumerate(WORDS):
                    _word(F, word, x + seen * (1.5 - i) * u * .46, y + (h - size) / 2, size, z, seen, GILT)
        _brackets(F, x0 + r * .4, x1 - r * .4, y3, top, deep, near)
        _roof(F, x, w / 2 + (over if bays == 1 or main else over * .75), deep, top + .02, rise[b], H * .045, near, main)
    return j.ground + H, False, False


def _right(F, s) -> int:
    """Which way along the gate is to the right of whoever stands before that side of it."""
    look = -F.d * s
    return 1 if float(np.array((-look[1], look[0])) @ F.a) > 0 else -1
