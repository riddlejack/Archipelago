"""How the Khmer built at Angkor: the moulded platform (`podium`), the vaulted `gallery` on pillars or behind windows of turned stone bars, and the tower like a
lotus in bud (`prasat`). With them `stair`, which any place may have. Words of a place file (things.py), measured on Angkor Wat.
"""

from __future__ import annotations

import math

import numpy as np
import shapely

from . import kit as K
from . import ornament as o
from .buildings import BLANK, TRIM
from .mughal import Wall

DARK = .62  # how much darker what faces the sky has weathered than the walls


def words(number, several, among, colour, size, plan) -> dict:
    """What each part must say, and what else it may."""
    at2, at3 = several(number(-400, 400), number(-400, 400)), several(number(-400, 400), number(-30, 850), number(-400, 400))
    side = among("pillars", "windows", "blind", "wall", "open")
    return {
        "podium": ({"line": plan, "tall": size(60)}, {"foot": number(-30, 850), "steps": number(1, 12, True), "inward": number(0, 10), "plain": among(True, False), "paved": colour}),
        "gallery": ({"from": at2, "to": at2, "wide": size(40), "tall": size(40)},
                    {"foot": number(-30, 850), "roof": number(.2, 20), "sides": several(side, side), "aisle": several(number(0, 12), number(0, 12)), "every": number(1, 12), "gables": number(0, 1), "dark": colour, "turned": among(True, False)}),
        "prasat": ({"wide": size(60), "tall": size(120)}, {"at": at3, "body": number(.1, .7), "tiers": number(1, 9, True), "left": number(0, 1), "doors": number(0, 4, True)}),
        "naga": ({"from": at2, "to": at2}, {"foot": number(-30, 850), "tall": size(5), "heads": several(among(True, False), among(True, False))}),
        "stair": ({"size": several(size(200), size(80), size(200))}, {"at": at3, "steps": number(2, 90, True), "cheeks": number(0, 6)}),
    }


def build(M, p: dict) -> tuple[float, float]:
    """Into the kit, in the axes of the thing; and the spot a `turn` goes round."""
    since = len(M.P)
    own = {"podium": _podium, "gallery": _gallery, "prasat": _prasat, "stair": _stair, "naga": _naga}[p["is"]](M, p)
    _under(M, since)
    return own


def _under(M, since: int, ledge: float | None = None, paved: bool = False) -> None:
    """Tells the page how many metres under the ledge that sheds rain on it each corner of weathered stone lies: a black crust runs down from every one in tongues.
    Only for what has not been told yet. Without a ledge: the top of the whole piece. (It goes where a pier in a river has the water's height: see `foot` in bridges.ts.)"""
    new = [i for i in range(since, len(M.P)) if M.S[i] == K.LICHEN and M.F[i] > -1.1e4]
    if ledge is None and new:
        ledge = max(M.P[i][1] for i in new)
    for i in new:
        M.F[i] = -1.4e4 if paved else -1.2e4 - min(max(ledge - M.P[i][1], 0), 60)


def _shade(c: str, k: float) -> str:
    return "#" + "".join(f"{int(min(int(c[i:i + 2], 16) * k, 255)):02x}" for i in (1, 3, 5))


def _wear(M, look) -> None:
    M.wear = {BLANK: look, TRIM: look}


def _round_about(line) -> list[tuple[float, float]]:
    """An outline in the order in which mouldings run outward."""
    p = [tuple(map(float, q)) for q in line]
    return p if shapely.Polygon(p).exterior.is_ccw else p[::-1]


def _outward(path) -> list:
    """The same, tried: a moulding a metre out has to come to more ground than the wall."""
    p = _round_about(path)
    m = o.mitre(p, True)
    return p if shapely.Polygon([(x + a * .01, z + b * .01) for (x, z), (a, b) in zip(p, m)]).area > shapely.Polygon(p).area else p[::-1]


# a base as they cut them: a plinth, a swelling, a waist with a band about it, and the same upside down. (out, up), of the tier's height
BASE = [(.0, .0), (.0, .13), (-.05, .15), (-.02, .21), (-.10, .27), (-.17, .30), (-.17, .38), (-.24, .40), (-.24, .455), (-.18, .47), (-.18, .53), (-.24, .545), (-.24, .60), (-.17, .62), (-.17, .70), (-.10, .73), (-.02, .79), (-.05, .85), (.03, .87), (.03, .985), (-.02, 1.0)]
PLAIN = [(.0, .0), (.0, .2), (-.1, .3), (-.1, .74), (.02, .84), (.02, 1.0)]


def _podium(M, p: dict) -> tuple[float, float]:
    y, H, n = float(p.get("foot", 0)), float(p["tall"]), int(p.get("steps", 1))
    line = _outward(p["line"])
    each, inward = H / n, float(p.get("inward", .35 * H / n))
    stone = M.wear[BLANK]
    for i in range(n):
        m = np.asarray(o.mitre(line, True)) * -(inward * i)
        path = [(x + a, z + b) for (x, z), (a, b) in zip(line, m)]
        _wear(M, stone)
        since = len(M.P)
        o.moulding(M, path, [(a * each * .55, y + each * (i + b)) for a, b in (PLAIN if p.get("plain") else BASE)], True, BLANK)
        _wear(M, (stone[0], _shade(stone[1], .86), stone[2]))
        top = [(x + a * -.02 * each * .55, z + b * -.02 * each * .55) for (x, z), (a, b) in zip(path, o.mitre(line, True))]
        _under(M, since, y + each * (i + 1))
        if paved := p.get("paved") if i == n - 1 else None:  # great slabs, no two alike, sand in the joints: what people walk on
            _wear(M, (stone[0], paved, stone[2]))
        M.level(top, y + each * (i + 1), BLANK)
        _under(M, since, y + each * (i + 1), bool(paved))
    _wear(M, stone)
    c = shapely.Polygon(line).centroid
    return c.x, c.y


def _stair(M, p: dict) -> tuple[float, float]:
    """`size` [across, up, how far it runs out]: its top step ends at `at`, from where it comes down towards the front."""
    (w, h, d), (x, y, z) = (float(v) for v in p["size"]), (float(v) for v in p.get("at", (0, 0, 0)))
    n = int(p.get("steps", max(round(h / .26), 2)))
    for i in range(n):
        y0, y1, z1 = y + h * (n - 1 - i) / n, y + h * (n - i) / n, z + d * (i + 1) / n
        z0 = z + d * i / n
        o.pane(M, [(x - w / 2, y0, z1), (x + w / 2, y0, z1), (x + w / 2, y1, z1), (x - w / 2, y1, z1)], BLANK, (x, y, z - 99))
        o.pane(M, [(x - w / 2, y1, z0), (x + w / 2, y1, z0), (x + w / 2, y1, z1), (x - w / 2, y1, z1)], BLANK, (x, y - 99, z))
        for s in (-1, 1):
            o.pane(M, [(x + s * w / 2, y, z0), (x + s * w / 2, y, z1), (x + s * w / 2, y1, z1), (x + s * w / 2, y1, z0)], BLANK, (x, y, z))
    if c := float(p.get("cheeks", 0)):  # blocks that step down beside it
        m = max(round(h / 1.9), 1)
        for s in (-1, 1):
            for i in range(m):
                k, a = h * (m - i) / m, d * (i + 1) / m * .94
                q = [(x + s * w / 2, z), (x + s * (w / 2 + c), z), (x + s * (w / 2 + c), z + a), (x + s * w / 2, z + a)]
                o.moulding(M, _outward(q), [(u * h / m * .4, y + k - h / m + h / m * v) for u, v in PLAIN], True, BLANK)
                M.level(q, y + k, BLANK)
    return x, z


def _naga(M, p: dict) -> tuple[float, float]:
    """A railing in the shape of a snake: its body lies on low blocks, and at an end it rears up into a fan of seven heads."""
    a, b, y, H = np.array(p["from"], float), np.array(p["to"], float), float(p.get("foot", 0)), float(p.get("tall", .95))
    L, stone = float(np.hypot(*(b - a))), M.wear[BLANK]
    d, first = (b - a) / L, len(M.P)
    n = np.array([-d[1], d[0]])
    put = lambda u, v, s: (float(a[0] + d[0] * u + n[0] * s), y + v, float(a[1] + d[1] * u + n[1] * s))
    r = .24 * H
    many = max(round(L / (2.3 * H)), 2)
    for i in range(many):
        u, w = .55 * H + (L - 1.1 * H) * i / (many - 1), .23 * H
        for k, y0, y1 in ((1.3, 0, .16 * H), (.86, .16 * H, .44 * H), (1.3, .44 * H, .58 * H)):
            o.slab(M, [put(u + e * w * k, 0, f * w * k)[::2] for e, f in ((-1, -1), (1, -1), (1, 1), (-1, 1))], y + y0, y + y1, BLANK)
    turn = np.linspace(0, o.TAU, 9)
    rng = np.random.default_rng(int(abs(a @ (7, 13)) * 10) % 2**31)
    long = [u for u in np.cumsum(rng.uniform(1.7, 3.4, int(L / 1.7) + 2) * H) if u < L - 1.2 * H]  # stones that lie end to end: none runs quite straight on from the last
    for u0, u1 in zip([0.0, *long], [*long, L]):
        out, up, big = rng.uniform(-.014, .014, 2) * H, rng.uniform(-.012, .012, 2) * H, rng.uniform(.97, 1.03)
        P = np.array([[put(u, .76 * H + v + math.cos(t) * r * .92 * big, w + math.sin(t) * r * big) for t in turn] for u, w, v in ((u0 + .012, out[0], up[0]), (u1 - .012, out[1], up[1]))])
        N = np.array([[(n[0] * math.sin(t), math.cos(t), n[1] * math.sin(t)) for t in turn]] * 2)
        U = np.stack(np.meshgrid(np.linspace(0, o.TAU * r, 9), (u0, u1)), 2)
        flip = float(np.cross(P[1, 0] - P[0, 0], P[0, 1] - P[0, 0]) @ N[0, 0]) < 0
        o.sheet(M, P[:, ::-1] if flip else P, N[:, ::-1] if flip else N, BLANK, U[:, ::-1] if flip else U)
        for e, far in ((0, 9.0), (1, -9.0)):
            o.pane(M, P[e, :-1], BLANK, put((u0, u1)[e] + far, .76 * H, 0))
    for on, u, k in zip(p.get("heads", (True, True)), (0.0, L), (-1.0, 1.0)):
        if not on:
            o.pane(M, [put(u, .76 * H + math.cos(t) * r * .92, math.sin(t) * r) for t in turn[:-1]], BLANK, put(L / 2, .76 * H, 0))
            continue
        # the hood: a flat stone with seven points, that leans out a little; before each point a neck and a head
        tops = [(math.radians(15 * i), 1.0 - .030 * i * i) for i in range(-3, 4)]
        T, w0 = 2.0 * H, .30 * H
        at = lambda c, q, s: put(u + k * (.12 * H + .16 * q + s), .30 * H + q, c)
        edge = [(-w0, 0), (-w0 * 1.05, .22 * T)]
        for i, (c, q) in enumerate(tops):
            m = lambda t, f: (math.sin(t) * f * T * .62, .30 * T + math.cos(t) * f * T * .62)
            edge += [m(c - math.radians(6.6), q * 1.02), m(c, q * 1.09), m(c + math.radians(6.6), q * 1.02)]
        edge += [(w0 * 1.05, .22 * T), (w0, 0)]
        mid = (0, .45 * T)
        for (c0, q0), (c1, q1) in zip(edge, edge[1:] + edge[:1]):
            for s, far in ((.13 * H, -9), (-.13 * H, 9)):
                o.pane(M, [at(*mid, s), at(c0, q0, s), at(c1, q1, s)], BLANK, at(*mid, far))
            o.pane(M, [at(c0, q0, .13 * H), at(c1, q1, .13 * H), at(c1, q1, -.13 * H), at(c0, q0, -.13 * H)], BLANK, at(*mid, 0))
        for c, q in tops:
            e = np.array([math.sin(c), math.cos(c)])
            f = np.array([e[1], -e[0]])
            base, w = np.array([0, .30 * T]), .085 * H * 1.5
            for s0, s1, near, wide, out in ((.12, .88 * q, .20, .55, .13), (.70 * q, 1.0 * q, .42, .95, .13)):  # the neck, then the head that looks out over it
                lo, hi = base + e * T * .62 * s0, base + e * T * .62 * s1
                q4 = [lo - f * w * wide, lo + f * w * wide, hi + f * w * wide, hi - f * w * wide]
                front = [at(*(v + (0, -.02 * H)), near * H) for v in q4]
                back = [at(*v, out * H * .5) for v in q4]
                o.pane(M, front, BLANK, at(*lo, -9))
                for i in range(4):
                    o.pane(M, [front[i], front[(i + 1) % 4], back[(i + 1) % 4], back[i]], BLANK, at(*((lo + hi) / 2), .1 * H))
    _under(M, first, y + H)
    m = (a + b) / 2
    return float(m[0]), float(m[1])


# ------------------------------------------------------------------------------------------------ the gallery

def _vault(half: float, rise: float, n: int = 6) -> np.ndarray:
    """(out, up) from the ridge down to the eave: steep, swelling, and turned out a little at the foot."""
    t = np.linspace(0, 1, n + 1)
    return np.column_stack([half * np.sin(t * math.pi / 2) ** .92, rise * (1 - t ** 2.1)])


def _gallery(M, p: dict) -> tuple[float, float]:
    a, b = np.array(p["from"], float), np.array(p["to"], float)
    L = float(np.hypot(*(b - a)))
    d = (b - a) / L
    y, half, H = float(p.get("foot", 0)), float(p["wide"]) / 2, float(p["tall"])
    rise, sides, aisles = float(p.get("roof", .62 * float(p["wide"]))), p.get("sides", ("windows", "windows")), [float(v) for v in p.get("aisle", (0, 0))]
    stone = M.wear[BLANK]
    dark = p.get("dark", _shade(stone[1], DARK))
    tiles = (K.TILE, dark, .42)
    many = max(round(L / float(p.get("every", 2.9))), 1)
    bay = L / many
    mid = (a + b) / 2
    for side, s, wide in ((sides[0], -1.0, aisles[0]), (sides[1], 1.0, aisles[1])):
        out = np.array([-d[1], d[0]]) * s
        put = lambda u, r, v: (float(a[0] + d[0] * u + out[0] * r), y + v, float(a[1] + d[1] * u + out[1] * r))

        def slope(q, thick: float) -> None:
            """A piece of roof, its stones cut like rows of tiles, and what one sees of it from below."""
            P = np.array([[put(u, r, v) for u in (0.0, L)] for r, v in q])
            g = np.gradient(q, axis=0)
            N = np.column_stack([out[0] * -g[:, 1], g[:, 0], out[1] * -g[:, 1]])
            N = N / np.linalg.norm(N, axis=1)[:, None] * np.sign(g[:, 0].sum())
            N = np.repeat(N[:, None], 2, 1)
            U = np.stack([np.repeat(np.array([[0.0, L]]), len(q), 0), np.repeat(np.linspace(0, 1, len(q))[:, None], 2, 1)], 2)
            _wear(M, tiles)
            flip = float(np.cross(P[1, 0] - P[0, 0], P[0, 1] - P[0, 0]) @ N[0, 0]) < 0
            o.sheet(M, P[:, ::-1] if flip else P, N[:, ::-1] if flip else N, BLANK, U[:, ::-1] if flip else U)
            _wear(M, stone)
            low = P - np.array([0, thick, 0])
            for i in range(len(q) - 1):
                o.pane(M, [low[i, 0], low[i, 1], low[i + 1, 1], low[i + 1, 0]], BLANK, tuple(P[:, :].mean((0, 1)) + [0, 99, 0]))
            for r, v in (q[-1],):  # the eave's edge: a row of upturned ends
                o.moulding(M, _ordered(put(0, r - .05, 0), put(L, r - .05, 0), out), [(-.04, y + v - thick * 1.5), (.10, y + v - thick * .9), (.12, y + v + .05), (0, y + v + .10)], False, BLANK)

        slope(np.array([(r * 1.0 + (.32 if r > half * .99 else 0), H + v) for r, v in _vault(half, rise)]), .30)
        wall = Wall(M, put(0, half - .35, 0)[::2], put(L, half - .35, 0)[::2], y, 1.0)
        wall.n = out
        since = len(M.P)
        _side(M, wall, side, H, bay, many, stone, bool(p.get("turned")))
        _under(M, since, y + H + .12)
        if wide > .3:  # half a vault leans against it, on pillars of its own
            low = H * .60 if side != "pillars" else H * .52
            q = np.array([(half - .30 + (wide + .55) * math.sin(k * math.pi / 2), low + .95 * wide * (math.cos(k * math.pi / 2) ** 1.1) * .8) for k in np.linspace(0, 1, 6)])
            slope(q, .25)
            edge = Wall(M, put(0, half + wide - .35, 0)[::2], put(L, half + wide - .35, 0)[::2], y, 1.0)
            edge.n = out
            since = len(M.P)
            _pillars(M, edge, low - .12, bay, many, stone)
            _under(M, since, y + low + .13)
    ridge = lambda u: (float(a[0] + d[0] * u), float(a[1] + d[1] * u))
    _wear(M, (stone[0], dark, stone[2]))
    r0, r1 = ridge(0), ridge(L)
    M.bar((r0[0], y + H + rise + .12, r0[1]), (r1[0], y + H + rise + .12, r1[1]), .34, .30, K.BOX, BLANK)
    M.bar((r0[0], y + H + rise + .42, r0[1]), (r1[0], y + H + rise + .42, r1[1]), .10, .36, K.BOX, BLANK)
    g = float(p.get("gables", 1))
    _wear(M, stone)
    for c, w in ((a, -d), (b, d)):
        if g:
            since = len(M.P)
            _gable(M, c, w, y, half, H, rise, stone)
            _under(M, since, y + H * .92 + rise)
    return float(mid[0]), float(mid[1])


def _ordered(p, q, out) -> list:
    """Two ends of a wall in the order that puts a moulding's outside at `out`."""
    p, q = (p[0], p[2]), (q[0], q[2])
    m = o.mitre([p, q])[0]
    return [p, q] if float(np.dot(m, out)) > 0 else [q, p]


def _pillars(M, W: Wall, H: float, bay: float, many: int, stone) -> None:
    """Square pillars, each with a foot and a head, under one long beam."""
    t = min(.16 * bay, .30)
    _wear(M, stone)
    for i in range(many + 1):
        u = min(max(i * bay, t), W.long - t)
        for w, y0, y1 in ((t * 1.35, 0, .11 * H), (t, .11 * H, .83 * H), (t * 1.4, .83 * H, .90 * H)):
            q = [W.put(u + i_ * w, 0, j * w)[::2] for i_, j in ((-1, -1), (1, -1), (1, 1), (-1, 1))]
            o.slab(M, q, W.foot + y0, W.foot + y1, BLANK)
    o.pane(M, [W.put(0, .9 * H, t), W.put(W.long, .9 * H, t), W.put(W.long, H + .25, t), W.put(0, H + .25, t)], BLANK, W.put(W.long / 2, H, -9))
    o.pane(M, [W.put(0, .9 * H, -t), W.put(W.long, .9 * H, -t), W.put(W.long, H + .25, -t), W.put(0, H + .25, -t)], BLANK, W.put(W.long / 2, H, 9))
    o.pane(M, [W.put(0, .9 * H, -t), W.put(W.long, .9 * H, -t), W.put(W.long, .9 * H, t), W.put(0, .9 * H, t)], BLANK, W.put(W.long / 2, 9 * H, 0))


def _side(M, W: Wall, what: str, H: float, bay: float, many: int, stone, turned: bool) -> None:
    if what == "open":
        return
    if what == "pillars":
        return _pillars(M, W, H, bay, many, stone)
    _wear(M, stone)
    n = tuple(W.n)
    path = _ordered(W.put(0, 0, 0), W.put(W.long, 0, 0), W.n)
    foot = W.foot
    o.moulding(M, path, [(.34, foot), (.34, foot + .05 * H), (.20, foot + .07 * H), (.24, foot + .10 * H), (.10, foot + .13 * H), (.0, foot + .15 * H)], False, BLANK)
    o.moulding(M, path, [(.0, foot + .82 * H), (.08, foot + .835 * H), (.10, foot + .87 * H), (.22, foot + .90 * H), (.18, foot + .94 * H), (.34, foot + .97 * H), (.36, foot + H + .1), (0, foot + H + .12)], False, BLANK)
    face = shapely.box(0, .15 * H, W.long, .82 * H)
    w, h, y0 = .54 * bay, .40 * H, .27 * H
    if what == "wall" or w < .5:
        W.plate(face, 0, stone)
        W.plate(shapely.box(0, 0, W.long, H), -.5, stone)
        return
    holes = [shapely.box((i + .5) * bay - w / 2, y0, (i + .5) * bay + w / 2, y0 + h) for i in range(many)]
    W.plate(face.difference(shapely.MultiPolygon(holes)), 0, stone)
    frame = shapely.union_all([q.buffer(.13, join_style="mitre").difference(q) for q in holes])
    W.plate(frame, .07, stone, -.01)
    deep = (stone[0], _shade(stone[1], .42), stone[2])
    for q in holes:  # behind the bars it is dark
        W.plate(q, -.34, deep if what == "windows" else stone)
        x0, v0, x1, v1 = q.bounds
        _wear(M, (stone[0], _shade(stone[1], .8), stone[2]))
        for e, f, g, k in ((x0, v0, x1, v0), (x0, v1, x1, v1), (x0, v0, x0, v1), (x1, v0, x1, v1)):
            o.pane(M, [W.put(e, f, 0), W.put(g, k, 0), W.put(g, k, -.34), W.put(e, f, -.34)], BLANK, tuple(2 * np.array(W.put(e, f, 0)) - np.array(W.put((x0 + x1) / 2, (v0 + v1) / 2, 0))))
        bars = max(round(w / (.27 if what == "windows" else .40)), 3)
        _wear(M, stone)
        for i in range(bars):
            u = x0 + (x1 - x0) * (i + .5) / bars
            r = w / bars * .36
            if turned:  # turned like the leg of a table
                line = [(r, v0)] + [(r * f, v0 + h * k) for k, f in ((.10, 1), (.13, .7), (.20, .72), (.24, 1), (.30, .74), (.44, .78), (.50, 1.05), (.56, .78), (.70, .74), (.76, 1), (.80, .72), (.87, .7), (.90, 1), (1, 1))]
                x, _, z = W.put(u, 0, -.14)
                o.lathe(M, (x, z), [(q_, foot + v) for q_, v in line], 5, BLANK, sweep=o.TAU, crease=1.5)
            else:
                M.bar(W.put(u, v0, -.14), W.put(u, v1, -.14), 1.8 * r, 1.8 * r, K.ROD, BLANK)
    W.plate(shapely.box(0, 0, W.long, H), -.5, stone)


FLAME = [(-1.0, 0), (-1.12, .10), (-1.06, .24), (-.88, .30), (-.84, .46), (-.62, .54), (-.52, .72), (-.28, .82), (0, 1.12), (.28, .82), (.52, .72), (.62, .54), (.84, .46), (.88, .30), (1.06, .24), (1.12, .10), (1.0, 0)]


def _gable(M, c, w, y: float, half: float, H: float, rise: float, stone) -> None:
    """The end of a vault: a carved field in a frame like a flame, a doorway below."""
    t = np.array([-w[1], w[0]])
    W = Wall(M, np.asarray(c) + t * half * 1.25 + w * .02, np.asarray(c) - t * half * 1.25 + w * .02, y, 1.0)
    W.n = np.asarray(w, float)
    m = W.long / 2
    out = shapely.Polygon([(m + u * half * 1.0, H * .92 + v * rise * 1.18) for u, v in FLAME])
    W.plate(out, .30, (K.CARVED, stone[1], min(.30 * half, 1.2)), -.35)
    W.plate(out.difference(out.buffer(-.16 * half)), .48, stone, .28)
    dw, dh = min(.62 * half, 1.1), .62 * H
    door = shapely.box(m - dw, 0, m + dw, dh)
    W.plate(shapely.box(m - half, 0, m + half, H * .93).difference(door), .20, stone, -.3)
    W.plate(shapely.box(m - dw - .30, 0, m + dw + .30, dh + .28).difference(door), .38, stone, .2)
    W.plate(shapely.box(m - dw - .6, dh + .28, m + dw + .6, dh + .28 + .16 * H), .52, (K.CARVED, stone[1], .5), .2)
    W.plate(door, -.6, (stone[0], _shade(stone[1], .22), stone[2]))
    for s in (-1, 1):
        x, _, z = W.put(m + s * (dw + .52), 0, .42)
        o.lathe(M, (x, z), [(.20, y), (.20, y + .1 * dh), (.13, y + .14 * dh), (.17, y + .5 * dh), (.13, y + .9 * dh), (.22, y + dh + .28)], 6, BLANK, sweep=o.TAU)


# ------------------------------------------------------------------------------------------------ the tower

STEPS = [(1.0, .40), (.90, .40), (.90, .56), (.79, .56), (.79, .68), (.68, .68), (.68, .79), (.56, .79), (.56, .90), (.40, .90), (.40, 1.0)]  # a quarter of its plan: a square whose corners go back in steps


def _redented(r: float, x: float, z: float) -> list:
    q = [(a * r, b * r) for a, b in STEPS]
    out = q + [(-b, a) for a, b in q] + [(-a, -b) for a, b in q] + [(b, -a) for a, b in q]
    return _outward([(x + a, z + b) for a, b in out])


def _prasat(M, p: dict) -> tuple[float, float]:
    """`wide` across its body, `tall` to the tip of its crown; `left` 1 whole, .5 with its upper half fallen."""
    x, y, z = (float(v) for v in p.get("at", (0, 0, 0)))
    R, H, n, left = float(p["wide"]) / 2, float(p["tall"]), int(p.get("tiers", 5)), float(p.get("left", 1))
    stone = M.wear[BLANK]
    body = float(p.get("body", .30)) * H
    rng, first = np.random.default_rng(int(abs(x * 7 + z * 13) * 10) % 2**31), len(M.P)
    ring = _redented(R * .92, x, z)
    o.moulding(M, ring, [(u * R * .5, y + body * .16 * v) for u, v in ((.18, 0), (.18, .25), (.10, .35), (.13, .55), (.04, .75), (0, 1))], True, BLANK)
    o.moulding(M, ring, [(0, y + body * .16), (0, y + body * .80)], True, BLANK)
    _under(M, first, y + body * .80)
    for k in range(4):  # a false door on every side, under a pediment of two flames
        w = np.array([math.sin(k * math.pi / 2), math.cos(k * math.pi / 2)])
        for i in range(2):
            if k < int(p.get("doors", 4)):
                g = .46 * R * (1 - .16 * i)
                _porch(M, np.array([x, z]) + w * R * (.92 + .13 * (1 - i)), w, y, g, body * (.60 + .13 * i), 1.25 * g, stone, i == 0)
    # the tiers draw in as a bud does: hardly at first, then fast. Each has a cornice that hangs out, and stone leaves standing on it
    e = np.linspace(0, 1, n + 1)
    level = body + (H * .91 - body) * (1 - (1 - e) ** 1.22)
    wide = lambda t: R * (1.02 - .88 * t ** 1.42)
    spans = [(y + body * .80, y + body, R)] + [(y + float(level[i]), y + float(level[i + 1]), wide((i + .55) / n)) for i in range(n)]
    for i, (y0, y1, r) in enumerate(spans):
        if (y1 - y) / H > left:
            break
        h = y1 - y0
        ring = _redented(r * .92, x, z)
        cut = [(0, y0), (.0, y0 + .34 * h), (.05 * r, y0 + .42 * h), (.06 * r, y0 + .62 * h), (.14 * r, y0 + .78 * h), (.15 * r, y0 + .94 * h), (.09 * r, y0 + h)] if i else [(0, y0), (.03 * R, y0 + .2 * h), (.03 * R, y0 + .4 * h), (.12 * R, y0 + .7 * h), (.10 * R, y1)]
        _wear(M, stone)
        since = len(M.P)
        o.moulding(M, ring, cut, True, BLANK)
        _under(M, since, y0 + .78 * h if i else y1)
        _wear(M, (stone[0], _shade(stone[1], .70), stone[2]))
        M.level(_redented(r * 1.0, x, z), y1, BLANK)
        _wear(M, stone)
        if i == len(spans) - 1 or (spans[i + 1][1] - y) / H > left:
            if left < 1:
                _rubble(M, x, z, y1, r * .95, stone, rng)
            break
        _under(M, since, y1)
        nxt = spans[i + 1]
        up = (nxt[1] - nxt[0]) * (.94 if i else .78)
        for k in range(4):
            c, s = math.cos(k * math.pi / 2), math.sin(k * math.pi / 2)
            for (a, b), big in (((1.0, 0), 1.45), ((.93, .47), 1.0), ((.93, -.47), 1.0), ((.80, .66), .95), ((.80, -.66), .95), ((.70, .76), .95), ((.97, .24), .8), ((.97, -.24), .8)):
                a, b = a * r * 1.06, b * r * 1.06  # on the very edge of the cornice: they give the tower its jagged outline
                _leaf(M, x + a * c - b * s, z + a * s + b * c, math.atan2(a * s + b * c, a * c - b * s) if abs(b) > .1 else k * math.pi / 2, y1, up * (1 if big > 1.2 else .86) * rng.uniform(.8, 1.08), .19 * r * big, stone)
    if left >= 1:
        r, y0, h = wide(1.0) * 1.05, y + H * .91, H * .09
        _wear(M, stone)
        o.lathe(M, (x, z), [(r * .9, y0), (r * 1.25, y0 + .10 * h), (r * 1.25, y0 + .16 * h), (r * .85, y0 + .28 * h), (r * 1.05, y0 + .36 * h), (r * .98, y0 + .46 * h), (r * .6, y0 + .56 * h), (r * .74, y0 + .64 * h), (r * .4, y0 + .78 * h), (r * .2, y0 + .9 * h), (0, y0 + h)], 20, BLANK, sweep=o.TAU, crease=.7, lobes=12, depth=.08)
    return x, z


def _leaf(M, x: float, z: float, way: float, y: float, tall: float, wide: float, stone) -> None:
    """An antefix: a pointed leaf of stone standing on a cornice, looking out."""
    c, s = math.cos(way), math.sin(way)
    P = lambda out, side, up: (x + c * out - s * side, y + up, z + s * out + c * side)
    w, t = wide / 2, wide * .30
    front = [P(t, -w, 0), P(t, w, 0), P(t * .9, w * 1.02, .42 * tall), P(-.16 * tall, 0, tall), P(t * .9, -w * 1.02, .42 * tall)]
    back = P(-t, 0, .4 * tall)
    o.pane(M, front, BLANK, back)
    for a, b in ((0, 4), (4, 3), (3, 2), (2, 1)):
        o.pane(M, [front[a], front[b], P(-t * 1.4, 0, .1 * tall) if {a, b} & {0, 1} else P(-t * 1.2, 0, .7 * tall)], BLANK, P(0, 0, .3 * tall))


def _porch(M, c, w, y: float, half: float, H: float, rise: float, stone, door: bool) -> None:
    t = np.array([-w[1], w[0]])
    W = Wall(M, c + t * half * 1.3, c - t * half * 1.3, y, 1.0)
    W.n = np.asarray(w, float)
    m = W.long / 2
    out = shapely.Polygon([(m + u * half, H + v * rise) for u, v in FLAME])
    W.plate(out, .0, (K.CARVED, stone[1], min(.4 * half, 1.2)), -.5)
    W.plate(out.difference(out.buffer(-.15 * half)), .14, stone, -.02)
    if not door:
        W.plate(shapely.box(m - half, 0, m + half, H), -.05, stone, -.6)
        return
    dw, dh = .42 * half, .66 * H
    hole = shapely.box(m - dw, 0, m + dw, dh)
    W.plate(shapely.box(m - half, 0, m + half, H).difference(hole), 0, stone, -.6)
    W.plate(shapely.box(m - dw * 1.4, 0, m + dw * 1.4, dh + .14 * dw).difference(hole), .12, stone, -.02)
    W.plate(shapely.box(m - half * .9, dh + .14 * dw, m + half * .9, dh + .26 * H), .22, (K.CARVED, stone[1], .5), -.02)
    W.plate(hole, -.45, (stone[0], _shade(stone[1], .25), stone[2]))
    for s in (-1, 1):
        x, _, z = W.put(m + s * dw * 1.75, 0, .10)
        r = .16 * dw + .05
        o.lathe(M, (x, z), [(r * 1.4, y), (r * 1.4, y + .1 * dh), (r, y + .14 * dh), (r, y + .5 * dh), (r * 1.25, y + .53 * dh), (r, y + .56 * dh), (r, y + .9 * dh), (r * 1.5, y + dh)], 8, BLANK, sweep=o.TAU)


def _rubble(M, x: float, z: float, y: float, r: float, stone, rng) -> None:
    """What is left on top of a tower that fell: a few courses here, one there."""
    lean = rng.uniform(0, o.TAU)  # it fell to one side: the other stands higher
    for _ in range(34):
        a, k = rng.uniform(0, o.TAU), r * rng.uniform(.2, 1.0)
        s, h = r * rng.uniform(.16, .36), r * rng.uniform(.10, .50) * (1.25 - .8 * k / r) * (1 + .7 * math.cos(a - lean))
        cx, cz, t = x + k * math.cos(a), z + k * math.sin(a), rng.uniform(-.2, .2)
        q = [(cx + s * (i * math.cos(t) - j * math.sin(t)), cz + s * .8 * (i * math.sin(t) + j * math.cos(t))) for i, j in ((-.5, -.5), (.5, -.5), (.5, .5), (-.5, .5))]
        o.slab(M, q, y - .05, y + h, BLANK)
