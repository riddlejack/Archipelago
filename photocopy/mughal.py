"""How Mughal India built, and Persia before it: the wall with a deep pointed niche (`iwan`), the domed kiosk on posts (`chattri`) and the swelling dome with a
lotus on its crown (`cupola`). Three words of a place file (things.py) out of which a tomb, a mosque or a gate is told in a few lines; measured on the Taj Mahal.
"""

from __future__ import annotations

import math

import numpy as np
import shapely

from . import kit as K
from . import ornament as o
from .arena import _tint
from .buildings import BLANK, TRIM, triangles

INK = "#1c2320"  # what the shader inlays by itself
GOLD = "#4b4231"  # bronze that was gilt once


def words(number, several, among, colour, size) -> dict:
    """What each part must say, and what else it may."""
    at2, at3 = several(number(-400, 400), number(-400, 400)), several(number(-400, 400), number(-30, 850), number(-400, 400))
    yes = among(True, False)
    return {
        "iwan": ({"from": at2, "to": at2, "tall": size(120), "arch": several(size(60), size(110))},
                 {"foot": number(-30, 850), "deep": size(40), "rise": number(.3, 2), "sill": number(0, 80), "thick": size(60), "band": number(0, 6), "trim": colour, "parapet": number(0, 8), "inlay": yes, "windows": yes, "open": yes, "flowers": size(4)}),
        "chattri": ({"wide": size(40), "tall": size(60)}, {"at": at3, "sides": number(4, 12, True), "dome": colour, "finial": number(0, 12), "eave": colour, "open": yes, "walls": yes}),
        "cupola": ({"wide": size(120), "tall": size(120)}, {"at": at3, "finial": number(0, 30), "drum": number(0, 60), "inlay": yes}),
    }


def build(M, p: dict) -> tuple[float, float]:
    """Into the kit, in the axes of the thing; and the spot a `turn` goes round."""
    return {"iwan": _iwan, "chattri": _chattri, "cupola": _cupola}[p["is"]](M, p)


# ------------------------------------------------------------------------------------------------ flat pieces laid on a wall

class Wall:
    """A wall seen square on: u along it, y up, s out of it."""

    def __init__(self, M, a, b, foot: float, out: float | None = None):
        a, b = np.asarray(a, float), np.asarray(b, float)
        self.M, self.a, self.long, self.foot = M, a, float(np.hypot(*(b - a))), foot
        self.d = (b - a) / max(self.long, 1e-9)
        n = np.array([-self.d[1], self.d[0]])
        m = (a + b) / 2
        out = out if out is not None else 1.0 if (float(m @ n) if abs(float(m @ n)) > .05 else n[1]) >= 0 else -1.0
        self.n = n * out

    def put(self, u, y, s):
        q = self.a + self.d * u + self.n * s
        return float(q[0]), self.foot + float(y), float(q[1])

    def wear(self, look):
        self.M.wear = {BLANK: look, TRIM: look}

    def plate(self, face, s: float, look, back: float | None = None, told=None) -> None:
        """A flat shape at `s`, its edges going back to `back`. `told` gives what an inlay has to know of each corner."""
        self.wear(look)
        n = (float(self.n[0]), 0.0, float(self.n[1]))
        for g in shapely.get_parts(face):
            if g.geom_type != "Polygon" or g.area < 1e-5:
                continue
            for tri in triangles(g):
                q = [self.put(x, y, s) for x, y in tri]
                if told is None:
                    o.pane(self.M, q, BLANK, self.put(tri[0][0], tri[0][1], s - 1))
                    continue
                e, f = np.subtract(q[1], q[0]), np.subtract(q[2], q[0])
                turn = 1 if float(np.cross(e, f) @ n) > 0 else -1
                self.M.face(q[::turn], n, BLANK, [(told(x, y), 0.0) for x, y in tri][::turn])
            if back is None:
                continue
            for ring in (g.exterior, *g.interiors):
                c = np.array(ring.coords)
                for e, f in zip(c, c[1:]):
                    l = float(np.hypot(*(f - e)))
                    if l < 1e-4:
                        continue
                    k = np.array([-(f - e)[1], (f - e)[0]]) / l * 1e-3
                    m = (e + f) / 2
                    k = k if g.contains(shapely.Point(*(m + k))) else -k
                    o.pane(self.M, [self.put(*e, s), self.put(*f, s), self.put(*f, back), self.put(*e, back)], BLANK, self.put(*(m + k), (s + back) / 2))


def arch_line(half: float, rise: float, n: int = 12) -> np.ndarray:
    """(half width, height over the springing) from the springing to the point: round at the haunches, straight towards the top, as four circles make it."""
    t = np.linspace(0, math.pi / 2, n + 1)
    x = np.cos(t)
    return np.column_stack([half * x, rise * (.70 * np.sin(t) + .30 * (1 - x))])


def arched(mid: float, half: float, foot: float, springs: float, rise: float, n: int = 12):
    q = arch_line(half, rise, n)
    return shapely.Polygon([(mid - half, foot), (mid + half, foot), *((mid + x, springs + y) for x, y in q), *((mid - x, springs + y) for x, y in q[-2::-1])])


STEM, FLOWER, OCHRE = "#26302a", "#7e2f22", "#a8803f"


def _vine(W: Wall, field, mid: float, w: float) -> None:
    """One vine drawn for the field over a great arch, the left half the right one's mirror: it winds into whatever room the arch leaves it, in ever smaller rounds, with a
    red flower in the heart of each."""
    half = field.intersection(shapely.box(mid, -99, mid + 99, 999)).buffer(-.022 * w)
    half = max(shapely.get_parts(half), key=lambda g: g.area, default=None)
    if half is None or half.is_empty:
        return
    x0, y0, x1, y1 = half.bounds
    step = .02 * w
    X, Y = (v.ravel() for v in np.meshgrid(np.arange(x0, x1, step), np.arange(y0, y1, step)))
    P = shapely.points(X, Y)
    inside = shapely.contains(half, P)
    X, Y, room = X[inside], Y[inside], shapely.distance(half.exterior, P[inside])
    rounds: list[tuple] = []
    while len(rounds) < (24 if w > 12 else 14) and len(room):
        i = int(np.argmax(np.minimum(room, .078 * w) + .002 * (Y - y0)))  # as large as there is room for, and from the top down
        if room[i] < .015 * w:
            break
        rounds.append((X[i], Y[i], min(room[i], .078 * w) * .98))
        room = np.minimum(room, np.hypot(X - X[i], Y - Y[i]) - rounds[-1][2])
    plaster = lambda c: (K.PLASTER, c, 0)

    def band(line, wide, colour, side) -> None:
        """A ribbon along a line, thinner towards its end."""
        q = np.array(line)
        d = np.gradient(q, axis=0)
        n = np.column_stack([-d[:, 1], d[:, 0]]) / np.maximum(np.hypot(*d.T), 1e-6)[:, None]
        t = np.linspace(1, .55, len(q))[:, None] * wide / 2
        W.wear(plaster(colour))
        for (a, b), (c, e) in zip(zip(q + n * t, q - n * t), zip((q + n * t)[1:], (q - n * t)[1:])):
            o.pane(W.M, [W.put(mid + side * (v[0] - mid), v[1], .012) for v in (a, b, e, c)], BLANK, W.put(mid, a[1], -1))

    def shape(c, pts, colour, side, s=.016) -> None:
        W.wear(plaster(colour))
        o.pane(W.M, [W.put(mid + side * (c[0] + u - mid), c[1] + v, s) for u, v in pts], BLANK, W.put(mid, c[1], -1))

    kite = lambda k: [(0, 0), *((q * math.cos(t), q * math.sin(t)) for t, q in ((.4 * math.pi * k - .628, .52), (.4 * math.pi * k, 1), (.4 * math.pi * k + .628, .52)))]
    def lily(c, turn: float, l: float, side, small: bool = False) -> None:
        """A lily seen from the side: long petals spread from its foot, two dark leaves under them."""
        for much, long_, wide, colour in ((-1.25, .55, .15, STEM), (1.25, .55, .15, STEM), *(((-.42, .8, .17, OCHRE), (.42, .8, .17, OCHRE)) if small else ((-.86, .84, .16, FLOWER), (.86, .84, .16, FLOWER), (-.42, .97, .17, FLOWER), (.42, .97, .17, FLOWER), (0, 1, .19, FLOWER)))):
            u, v = np.array([math.cos(turn + much), math.sin(turn + much)]) * l, np.array([-math.sin(turn + much), math.cos(turn + much)]) * l
            shape(c, [tuple(m * long_ * u + g * v) for m, g in ((0, 0), (.55, wide), (1, 0), (.55, -wide))], colour, side, .017)

    hand = []
    x, y = mid, max((v for v in np.arange(y0, y1, .02 * w) if not field.contains(shapely.Point(mid, v))), default=y0)  # a bud stands over the point
    if y1 - y > .04 * w:
        lily(np.array([mid, y + .025 * w]), math.pi / 2, .24 * (y1 - y), 1, True)
    for i, (x, y, r) in enumerate(rounds):
        near = min(range(i), key=lambda j: math.hypot(x - rounds[j][0], y - rounds[j][1]) - rounds[j][2] - r, default=None)
        way = 1 if near is None else -hand[near]
        hand.append(way)
        start = -math.pi / 2 if near is None else math.atan2(rounds[near][1] - y, rounds[near][0] - x)
        big = r > .045 * w
        t = np.linspace(0, 1, (15 if big else 10) if w > 12 else 10 if big else 7)
        a, q = start + way * t * (1.12 if big else .95) * o.TAU, r * (1 - .70 * t ** 1.25)
        P_ = np.column_stack([x + q * np.cos(a), y + q * np.sin(a)])
        if near is not None:  # it leaves the older round's own stem, so that all is one plant
            u = rounds[near]
            P_ = np.vstack([[u[0] + (x - u[0]) * .80 * u[2] / math.hypot(x - u[0], y - u[1]), u[1] + (y - u[1]) * .80 * u[2] / math.hypot(x - u[0], y - u[1])], P_])
        for side in (-1, 1):
            band(P_, max(.115 * r, .0065 * w), STEM, side)
            n_ = len(a)
            for k, out, size, what in ((n_ - 1, 0, .24, 1), (n_ // 6, 1, .15, 1), (n_ // 3, -1, .15, 2), (n_ // 2, 1, .17, 1), (2 * n_ // 3, 1, .13, 2)) if big else ((n_ - 1, 0, .26, 1), (n_ // 3, 1, .19, 2)):
                c = np.array([x + q[k] * math.cos(a[k]), y + q[k] * math.sin(a[k])]) + out * .20 * r * np.array([math.cos(a[k]), math.sin(a[k])]) * (1 if out > 0 or k > 2 else 0)
                if out > 0 and not half.contains(shapely.Point(*c).buffer(size * r * .8)):
                    continue
                if what == 2 and not big:
                    for petal in range(5):
                        shape(tuple(c), [(size * r * u, size * r * v) for u, v in kite(petal)], OCHRE, side)
                    continue
                lily(c, a[k] + (way * .5 * math.pi if not out else 0 if out > 0 else math.pi), 1.75 * size * r, side, what == 2)
            for k, out in ((n_ // 5 + 1, -1), (2 * n_ // 5, 1), (3 * n_ // 5, -1), (4 * n_ // 5, 1)) if big else ((n_ // 2, 1),):  # leaves, turned out from the stem and back along it
                b, d = a[k] + way * .5 * math.pi - way * out * .8, .34 * r
                c = (x + q[k] * math.cos(a[k]), y + q[k] * math.sin(a[k]))
                u, v = np.array([math.cos(b), math.sin(b)]), np.array([-math.sin(b), math.cos(b)])
                shape(c, [tuple(m * d * u + g * d * v) for m, g in ((0, 0), (.45, .22), (1, 0), (.45, -.22))], STEM, side, .014)
    e = field.buffer(-.010 * w)
    W.plate(e.difference(e.buffer(-.008 * w)), .014, plaster(OCHRE))


def _screen(W: Wall, mid: float, foot: float, wide: float, tall: float, marble, s: float = 0.0, head: bool = True, panes: bool = False) -> None:
    """A window filled with a stone lattice, or with small square panes, in a frame."""
    half, rise = wide / 2, .8 * wide / 2 if head else 0
    hole = arched(mid, half, foot, foot + tall - rise, rise, 8) if head else shapely.box(mid - half, foot, mid + half, foot + tall)
    e = min(.16 * wide, .35)
    W.plate(hole.buffer(e, join_style="mitre", mitre_limit=1.5).difference(hole), s + .08, marble, s - .01)
    W.plate(hole, s + .02, (K.JALI, marble[1], 2.5 + .27 if panes else .2 if tall > 1.2 else .1))
    for y in np.arange(foot + 1.3, foot + tall - .7 * rise - .3, 1.3):
        W.plate(shapely.box(mid - half, y - .05, mid + half, y + .05), s + .06, marble, s)
    many = max(round(wide / 1.3), 1)
    for i in range(1, many):
        x = mid - half + wide * i / many
        W.plate(shapely.box(x - .05, foot, x + .05, foot + tall - rise), s + .06, marble, s)


# ------------------------------------------------------------------------------------------------ the wall with a niche

def _net(W: Wall, mid: float, half: float, rise: float, springs: float, deep: float, plan, body, trim) -> None:
    """The half dome in a great arch: over its springing two staggered rows and more of folded kites that carry the walls' corners over into a round, and from there fans of
    slabs, each row lapped over the next, up to the point of the arch."""
    M, across, levels, folded = W.M, 16, 10, 6
    fine = arch_line(half, rise, 2 * levels)
    W.wear(trim)
    for e in (-1, 1):  # the edge itself is one smooth rib
        for (x0, y0), (x1, y1) in zip(fine, fine[1:]):
            o.pane(M, [W.put(mid + e * x0, springs + y0, 0), W.put(mid + e * x1, springs + y1, 0), W.put(mid + e * x1, springs + y1, -.34), W.put(mid + e * x0, springs + y0, -.34)], BLANK, W.put(mid + e * x0 * 1.2, springs + y0 * 1.1 + 1, -.17))
    foot = [(mid + x, -y * deep) for x, y in plan]
    for (u0, s0), (u1, s1) in zip(foot, foot[1:]):  # and a moulding runs round where it springs
        M.bar(W.put(u0, springs, s0), W.put(u1, springs, s1), .22, .26, K.BOX, BLANK)
    way = np.r_[0, np.cumsum(np.hypot(*(np.diff(plan, axis=0) * (1, deep)).T))]

    sway = np.random.default_rng(3).random((levels + 1, 2 * across + 2, 2))

    def at(i: float, j: int):
        k, y = fine[2 * j][0] / half * 1.006, springs + fine[2 * j][1]
        if 0 < j < folded and 1 < i < across - 1:  # no two of a size: the masons drew the net by hand
            i, y = i + .34 * (sway[j, int(2 * i), 0] - .5), y + .26 * (sway[j, int(2 * i), 1] - .5) * rise / levels
        u = min(max(i / across, 0), 1)
        x0, d0 = (float(np.interp(u * way[-1], way, plan[:, q])) for q in (0, 1))
        t = min(j / 4, 1.0)
        x, d = x0 / half * (1 - t) - math.cos(math.pi * u) * t, d0 * (1 - t) + math.sin(math.pi * u) * t
        return np.array(W.put(mid + x * half * k, y, -.30 - d * (deep - .30) * k))
    heart = np.array(W.put(mid, springs + .2 * rise, -.35 * deep))
    lot = np.random.default_rng(5)
    slab = lambda: W.wear((body[0], _tint(body[1], lot.uniform(.94, 1.03), lot.uniform(-.01, .03)), body[2]))
    out = lambda q, much: q + (q - heart) / np.linalg.norm(q - heart) * much
    face = lambda pts: o.pane(M, [tuple(map(float, v)) for v in pts], BLANK, tuple(2 * np.mean(pts, 0) - heart))
    for j in range(folded + 1):  # kites, whose middles lie deeper than their edges
        off = .5 * (j % 2)
        for n in range(across + (0 if j % 2 else 1)):
            i = n + off
            low, high = at(i, max(j - 1, 0)), at(i, min(j + 1, folded))
            l, r = at(i - .5, j), at(i + .5, j)
            c = out(at(i, j), .12 * (1 - .5 * j / folded))
            slab()
            for a, b in ((low, l), (l, high), (high, r), (r, low)):
                if np.linalg.norm(np.cross(a - c, b - c)) > 1e-4:
                    face([a, b, c])
    for j in range(folded, levels):  # fans
        many = across if j < levels - 2 else across // 2
        for n in range(-1 if j % 2 else 0, many):
            e, f = (min(max(v * across / many, 0), across) for v in (n + .5 * (j % 2), n + 1 + .5 * (j % 2)))
            if f - e < 1e-6:
                continue
            slab()
            p, q, s, t = at(e, j), at(f, j), out(at(f, j + 1), .07), out(at(e, j + 1), .07)
            face([p, q, s, t] if j < levels - 1 else [p, q, (s + t) / 2])
            face([p, q, out(q, .07), out(p, .07)])


def _iwan(M, p: dict) -> tuple[float, float]:
    a, b = p["from"], p["to"]
    foot, H = float(p.get("foot", 0)), float(p["tall"])
    W = Wall(M, a, b, foot)
    L, (w, h), sill = W.long, (float(v) for v in p["arch"]), float(p.get("sill", 0))
    w = min(w, .94 * L)
    half, mid = w / 2, L / 2
    top = H - min(float(p.get("parapet", 0)), .3 * H)
    h = min(h, top - .2)
    rise = min(float(p.get("rise", 1.0)) * half, .8 * (h - sill))
    springs, deep = h - rise, float(p.get("deep", .5 * w))
    body = M.wear[BLANK]
    trim = (body[0], p.get("trim", body[1]), body[2])
    inlaid, white = p.get("inlay", True), trim[1]
    two = tuple(trim[1]) != tuple(body[1])  # red stone framed in white: the margins stay red, with a white line along them
    margin = body if two else trim
    hole = arched(mid, half, sill, springs, rise, 18 if w > 8 else 12)
    rect = lambda e, f, y0=0.0: shapely.box(e, y0, L - e, top - f)

    # from the edge inward: a plain margin, the band of writing, a second margin, and the field over the arch
    side, over = (L - w) / 2, top - h
    band = min(float(p.get("band", 0)), .55 * side, .55 * over)
    field = min(.07 * w, .3 * over)  # how far the field reaches over the point of the arch
    rope = min(.045 * w + .05, .3 * side)
    m0, m1 = (.52 * (side - band - rope), .52 * (over - band - field)) if band else (.45 * (side - rope), over - field)
    r1, r2 = rect(m0, m1), rect(m0 + band, m1 + band)
    if band:
        W.plate(rect(0, 0).difference(r1), .10, margin, -.02)
        if not two:
            W.plate(rect(0, 0).difference(rect(.36 * m0, .36 * m1)), .24, margin, .09)
        else:
            W.plate(r1.buffer(.05 * band + .07, join_style="mitre").intersection(rect(0, 0)).difference(r1), .13, trim, .0)
        lines = .05 * band
        across = lambda e: (lambda x, y: (x - e) / band)
        ink = lambda up: (K.INLAY, white, (1.0 if up else 0.0) + min(band / 2, .98))
        plain = .10 * H  # the writing begins over a plain foot
        if inlaid:
            for x in (m0, L - m0 - band):
                W.plate(shapely.box(x, 0, x + band, plain), .09, trim, .0)
            W.plate(shapely.box(m0, top - m1 - band, L - m0, top - m1), .02, ink(False), told=lambda x, y: (y - (top - m1 - band)) / band)
            W.plate(shapely.box(m0, plain, m0 + band, top - m1 - band), .02, ink(True), told=lambda x, y: 1 - (x - m0) / band)
            W.plate(shapely.box(L - m0 - band, plain, L - m0, top - m1 - band), .02, ink(True), told=lambda x, y: 1 - (L - m0 - x) / band)
        else:
            W.plate(r1.difference(r2), .02, trim)
        W.plate(r2.difference(r2.buffer(-max(lines, .06), join_style="mitre")), .09, trim, .01)
        e = m0 + band + max(lines, .06)
        inner = shapely.box(e, 0, L - e, top - m1 - band - max(lines, .06))
    else:
        if not two and m0 > .3:  # three frames one in the other, each a step further back, and a thin dark line in the last
            for a_, b_, s_ in ((0, .34, .28), (.34, .68, .17), (.68, 1, .07)):
                W.plate(rect(a_ * m0, a_ * m1).difference(rect(b_ * m0, b_ * m1)), s_, margin, -.02)
            W.plate(r1.buffer(.13, join_style="mitre").difference(r1.buffer(.08, join_style="mitre")).intersection(rect(0, 0)), .075, (K.PLASTER, STEM, 0), .07)
        else:
            W.plate(rect(0, 0).difference(r1), .09, margin, -.02)
        if two:
            W.plate(r1.buffer(.45 * m0, join_style="mitre").intersection(rect(0, 0)).difference(r1), .12, trim, .0)
        e, inner = m0, r1
    panel = shapely.box(mid - half - rope - .035 * w, 0, mid + half + rope + .035 * w, min(h + rope + .115 * w, top - m1 - band - .25)) if w > 8 and band else None  # the field over it is hardly wider than the arch
    ring = hole.buffer(rope, join_style="mitre", mitre_limit=2).intersection(shapely.box(0, sill, L, top)).difference(hole)
    low = springs + .12 * rise
    above, below = inner.intersection(shapely.box(0, low, L, H)), inner.intersection(shapely.box(0, 0, L, low))
    solid = hole.union(ring)
    W.plate(below.difference(solid), .0, margin if side - rope - band > .2 else body)
    if inlaid:
        edge = above.difference(solid)
        if panel is not None:
            W.plate(edge.difference(panel), .0, margin)
            edge = edge.intersection(panel)
            W.plate(panel.buffer(.09, join_style="mitre").difference(panel).intersection(above), .07, trim, .0)
        if w > 8:
            W.plate(edge, .0, margin)
            _vine(W, edge, mid, w)
        else:
            W.plate(edge, .0, (K.INLAY, white, 2 + min(max(.115 * w, .3), 1.9)), told=lambda x, y: x - mid)
        W.plate(edge.difference(edge.buffer(-min(.016 * w, .16), join_style="mitre")), .05, trim, .0)
    else:
        W.plate(above.difference(solid), .0, trim)
    W.plate(ring, .12, trim, -.02)
    if w > 8:
        in_, out_ = hole.buffer(rope * .12, join_style="mitre", mitre_limit=2), hole.buffer(rope * .72, join_style="mitre", mitre_limit=2)
        run = shapely.LineString([(mid - half, sill), *((mid - x, springs + y) for x, y in arch_line(half, rise, 18)), *((mid + x, springs + y) for x, y in arch_line(half, rise, 18)[-2::-1]), (mid + half, sill)])
        since = len(M.P)  # a twisted rope of marble: the page draws its strands, told how far along it one is, and by `foot` how far across
        W.plate(out_.intersection(shapely.box(0, sill, L, top)).difference(in_), .24, (K.CARVED, trim[1], .60 * rope), .1, told=lambda x, y: run.project(shapely.Point(x, y)))
        flat = [((q[0] - W.a[0]) * W.d[0] + (q[2] - W.a[1]) * W.d[1], q[1] - W.foot) for q in M.P[since:]]
        M.F[since:] = [-4.3e4 - min(max((hole.distance(shapely.Point(*q)) / rope - .12) / .60, 0), 1) for q in flat]
    if top < H - .05:  # the parapet, inlaid between two mouldings
        t = H - top
        W.plate(shapely.box(0, top, L, H), .06, (K.INLAY, margin[1], 4 + min(t * .5, .98)) if inlaid else margin, told=(lambda x, y: (y - top) / t) if inlaid else None)
        for y, d in ((top - .05 * t, .30), (H - .10 * t, .22)):
            W.plate(shapely.box(-.0, y, L, y + .16 * t), d, trim, -.3)
        W.wear(trim)
        o.pane(M, [W.put(0, H, .06), W.put(L, H, .06), W.put(L, H, -.5), W.put(0, H, -.5)], BLANK, W.put(L / 2, H - 1, 0))
        o.pane(M, [W.put(0, H, -.5), W.put(L, H, -.5), W.put(L, top - .6, -.5), W.put(0, top - .6, -.5)], BLANK, W.put(L / 2, top, 0))
    W.plate(shapely.box(0, 0, L, min(.035 * H, .45)).difference(shapely.box(mid - half, -1, mid + half, H) if sill < .5 else shapely.Polygon()), .16, margin, -.02)

    if t := float(p.get("thick", 0)):  # it stands free: its other three sides, and its top
        W.wear(body)
        for u in (0, L):
            o.pane(M, [W.put(u, 0, 0), W.put(u, H, 0), W.put(u, H, -t), W.put(u, 0, -t)], BLANK, W.put(L / 2, H / 2, -t / 2))
        if not p.get("open"):
            o.pane(M, [W.put(0, 0, -t), W.put(L, 0, -t), W.put(L, H, -t), W.put(0, H, -t)], BLANK, W.put(L / 2, H / 2, 0))
        o.pane(M, [W.put(0, top, 0), W.put(L, top, 0), W.put(L, top, -t), W.put(0, top, -t)], BLANK, W.put(L / 2, 0, -t / 2))

    # the niche: half an octagon, and over it a vault of the same plan drawn together to the point of the arch
    plan = np.array([(-1, 0), (-1, .40), (-.55, 1), (.55, 1), (1, .40), (1, 0)]) * (half, 1)
    line = arch_line(half, rise, 12 if w > 8 else 8)
    net = w > 12 and not p.get("open")  # a great vault is a net of small folded slabs, not one shell
    rows = [(1.0, sill), *((x / half, springs + y) for x, y in line)]
    rows = rows[:2] if net else rows
    centre = W.put(mid, springs * .6, -.4 * deep)
    W.wear(body)
    if sill > .05:
        o.pane(M, [W.put(mid + x, sill, -y * deep) for x, y in plan], BLANK, W.put(mid, sill - 1, -.4 * deep))
    open_ = bool(p.get("open"))
    blind = w <= 8 and springs - sill > 2 and p.get("windows", True) and not open_  # its walls are carved all over with panels
    for i, (c, d) in enumerate(zip(plan, plan[1:])):
        for j, ((k0, y0), (k1, y1)) in enumerate(zip(rows, rows[1:])):
            if j == 0 and (i == 2 and open_ or blind and 0 < i < 4):
                continue
            at = lambda q, k, y: W.put(mid + q[0] * k, y, -q[1] * deep * k)
            q = [at(c, k0, y0), at(d, k0, y0), at(d, k1, y1), at(c, k1, y1)]
            q = q if k1 > 1e-6 else q[:3]
            o.pane(M, q, BLANK, (2 * np.mean(q, 0) - np.array(centre)).tolist())
    if net:
        _net(W, mid, half, rise, springs, deep, plan, body, trim)
    elif w > 8:  # ribs where the vault's sides meet, and a moulding where it springs
        W.wear(trim)
        for c in plan[1:-1]:
            pts = [W.put(mid + c[0] * k * .985, y, -c[1] * deep * k * .985) for k, y in rows[1:]]
            for u, v in zip(pts, pts[1:]):
                M.bar(u, v, .16, .16, K.BOX, BLANK)
    if (t := float(p.get("flowers", 0))) and sill < .5:  # along its foot a course of panels with flowers cut in low relief, outside and in the niche
        low, high = .10 * t, .92 * t
        def course(F, l, gaps):
            face = shapely.box(.03, 0, l - .03, t).difference(shapely.union_all([shapely.box(u, -1, v, t + 1) for u, v in gaps]))
            for g in shapely.get_parts(face):
                if g.geom_type != "Polygon" or g.bounds[2] - g.bounds[0] < .25:
                    continue
                u0, _, u1, _ = g.bounds
                many = max(round((u1 - u0) / (1.25 * t)), 1)
                field = shapely.union_all([shapely.box(u0 + (u1 - u0) * i / many + .07 * t, low, u0 + (u1 - u0) * (i + 1) / many - .07 * t, high) for i in range(many)])
                F.plate(g.difference(field), .24, trim, .0)
                for one in shapely.get_parts(field):  # each panel tells where in it a corner lies: across from its middle, and up from its foot
                    middle, since = (one.bounds[0] + one.bounds[2]) / 2, len(M.P)
                    F.plate(one, .19, (K.CARVED, trim[1], high - low), told=lambda x, y: x - middle)
                    M.F[since:] = [-3e4 - (q[1] - F.put(0, low, 0)[1]) for q in M.P[since:]]
        course(W, L, [(mid - half - rope, mid + half + rope)])
        for i, (c, d) in enumerate(zip(plan, plan[1:])):
            q0, q1 = (W.put(mid + q[0], 0, -q[1] * deep) for q in (c, d))
            F = Wall(M, (q0[0], q0[2]), (q1[0], q1[2]), foot, 1.0)
            F.n = -F.n if float(F.n @ (np.array([centre[0], centre[2]]) - F.a)) < 0 else F.n
            l, wide = F.long, min(.42 * F.long, 3.4) if w > 8 else 0
            course(F, l, [(l / 2 - .72 * wide, l / 2 + .72 * wide)] if wide and 0 < i < 4 or i == 2 and open_ else [])
    if not p.get("windows", True):
        return tuple((np.asarray(a, float) + b) / 2)
    faces = [(plan[1], plan[2]), (plan[2], plan[3]), (plan[3], plan[4])]
    for i, (c, d) in enumerate(faces):
        q0, q1 = (W.put(mid + q[0], 0, -q[1] * deep) for q in (c, d))
        F = Wall(M, (q0[0], q0[2]), (q1[0], q1[2]), foot, 1.0)
        if float(F.n @ (np.array([centre[0], centre[2]]) - F.a)) < 0:
            F.n = -F.n
        m, l, room = F.long / 2, F.long, springs - sill
        if w > 8:  # in the back a door in a frame of writing and a window high over it; everything else is blind panels
            belt = .455 * h
            F.plate(shapely.box(0, belt - .15, l, belt + .15), .16, trim, .0)
            bare = shapely.box(0, 0, 0, 0)
            if i == 1:
                wide = min(.245 * w, .5 * l)
                bare = shapely.box(m - .98 * wide, sill, m + .98 * wide, .40 * h).union(shapely.box(m - .72 * wide, .47 * h, m + .72 * wide, .74 * h))
                if not open_:
                    _screen(F, m, sill + .02, wide, .265 * h, trim, .02, panes=True)
                    e, high, thin = .90 * wide, .385 * h, .26 * wide  # a frame, a line of writing, a frame
                    F.plate(shapely.box(m - e - .1, sill, m + e + .1, high + .1).difference(shapely.box(m - e, sill, m + e, high)), .12, trim, .0)
                    if inlaid:
                        F.plate(shapely.box(m - e, high - thin, m + e, high), .03, (K.INLAY, white, min(thin / 2, .98)), told=lambda x, y: (y - high + thin) / thin)
                        for x0, x1, off in ((m - e, m - e + thin, lambda x, y: 1 - (x - m + e) / thin), (m + e - thin, m + e, lambda x, y: 1 - (m + e - x) / thin)):
                            F.plate(shapely.box(x0, sill, x1, high - thin), .03, (K.INLAY, white, 1 + min(thin / 2, .98)), told=off)
                _screen(F, m, .49 * h, wide, .215 * h, trim, .02, panes=True)
            across = max(round(l / 1.5), 1)
            for low, top_, many in ((max(1.8 / h, .11), .43, 3), (.48, min(.80, (springs - .1) / h), 2)):
                for k in range(many):
                    for j in range(across):
                        x0, x1 = l * (j + .10) / across, l * (j + .90) / across
                        y0, y1 = h * (low + (top_ - low) * (k + .06) / many), h * (low + (top_ - low) * (k + .94) / many)
                        if shapely.box(x0, y0, x1, y1).intersects(bare):
                            continue
                        e = (x1 - x0) / 2
                        F.plate(shapely.box(x0, y0, x1, y1).difference(arched((x0 + x1) / 2, .80 * e, y0 + .2 * e, y1 - .95 * e, .72 * e, 3)), .07, trim, .0)
        elif blind:  # rows of small arches in low relief: the page draws them, told how far along the wall one is, and by `foot` how far up
            rows_ = max(round(room / 2.2), 1)
            each = room / rows_ / 1.35
            many, since = max(round(l / (.62 * each)), 1), len(M.P)
            F.plate(shapely.box(0, sill, l, springs), .0, (K.CARVED, body[1], min(each, 5)), told=lambda x, y: x * many * .62 * each / l)
            M.F[since:] = [-4e4 - (q[1] - foot - sill) for q in M.P[since:]]
        if w <= 8 and i == 1 and room > 2:
            _screen(F, m, sill + .30 * room, min(.42 * l, 1.5), min(.40 * room, 2.0), trim, .0, False)
            F.plate(shapely.box(0, sill + .2 * room - .06, l, sill + .2 * room + .06), .08, trim, .0)
    return tuple((np.asarray(a, float) + b) / 2)


# ------------------------------------------------------------------------------------------------ what stands on roofs

def bulb(r: float, y: float, h: float, n: int = 22) -> list[tuple[float, float]]:
    """The outline of a Mughal dome from its neck to its crown: `r` at its widest, a quarter of the way up."""
    from scipy.interpolate import PchipInterpolator
    q = np.array([(0, .930), (.10, .978), (.23, 1.0), (.34, .990), (.45, .947), (.56, .870), (.67, .757), (.77, .612), (.855, .452), (.92, .300), (.965, .175), (1, .07)])
    k = np.linspace(0, 1, n)
    k = k + .10 * np.sin(math.pi * k) * k  # closer together where it closes in
    return [(r * float(v), y + h * float(t)) for t, v in zip(k, PchipInterpolator(*q.T)(k))]


def _crown(M, c, r: float, y: float, tall: float, stone, fine: bool, high: float = 0) -> None:
    """The lotus on a dome of radius r, `high` from neck to crown, whose crown is at y, and the spike of balls over it."""
    M.wear = {BLANK: stone, TRIM: stone}
    if fine:  # a ribbed cap that turns up at its rim, where a ring of petals stands out over the dome
        line = np.array(bulb(r, y - high, high, 40))[::-1]
        over = lambda q: float(np.interp(q, line[:, 0], line[:, 1]))
        ribs, turns = (28, 4) if r > 8 else (14, 2)
        rows = [(.385, -.01), (.40, .030), (.375, .052), (.27, .068), (.15, .098), (.07, .15)] if r > 8 else [(.385, -.01), (.40, .045), (.27, .070), (.08, .14)]
        a = np.arange(ribs * turns + 1) * o.TAU / (ribs * turns)
        swell = np.abs(np.sin(a * ribs / 2)) if turns > 2 else np.arange(len(a)) % 2.0  # round ribs with a crease between two
        P = np.array([[(c[0] + q * r * (1 + .02 * v) * math.cos(t), over(q * r) + (h + .012 * v * (q > .1)) * r, c[1] + q * r * (1 + .02 * v) * math.sin(t)) for t, v in zip(a, swell)] for q, h in rows])
        du, dv = np.gradient(P, axis=1), np.gradient(P, axis=0)
        N = np.cross(du, dv)
        N /= np.maximum(np.linalg.norm(N, axis=2, keepdims=True), 1e-9)
        out = np.dstack([np.cos(a) * np.ones(P.shape[:2]), np.full(P.shape[:2], .8), np.sin(a) * np.ones(P.shape[:2])])
        N *= np.sign((N * out).sum(2))[..., None]
        turn = np.cross(P[2, 0] - P[1, 0], P[2, 1] - P[1, 0])[1] < 0
        o.sheet(M, P[:, ::-1] if turn else P, N[:, ::-1] if turn else N, BLANK)
        for i in range(ribs):
            t, w = i * o.TAU / ribs, .40 * r * math.pi / ribs * .92
            at = lambda q, side, h: (c[0] + q * r * math.cos(t) - side * w * math.sin(t), over(min(q, .47) * r) + h * r, c[1] + q * r * math.sin(t) + side * w * math.cos(t))
            for low, away in ((.034, y - r), (.018, y + 9 * r)):
                o.pane(M, [at(.385, -1, low), at(.385, 1, low), at(.425, .8, low - .004), at(.452, 0, low), at(.425, -.8, low - .004)], BLANK, (c[0], away, c[1]))
        y += .13 * r
    if tall <= 0:
        return
    look = (K.METAL, GOLD, 0)
    M.wear = {BLANK: look, TRIM: look}
    s = tall
    line = [(.11, 0), (.05, .05), (.115, .2), (.03, .34), (.09, .455), (.02, .57), (.052, .67), (.014, .74), (0, 1)] if r < 1 else [(.105, -.03), (.115, 0), (.05, .05), (.035, .10), (.085, .15), (.115, .21), (.085, .27), (.03, .31), (.03, .36), (.075, .41), (.09, .455), (.065, .50), (.022, .54), (.02, .60), (.05, .645), (.052, .68), (.016, .73), (.012, .90), (0, 1)]
    o.lathe(M, c, [(max(x * s * .8, .0), y + v * s) for x, v in line], 14 if r > 5 else 8 if r > 1 else 5, BLANK, sweep=o.TAU, crease=1.2)
    if fine and s > 3:  # and near its tip a crescent, horns up
        R, mid = .062 * s, y + .90 * s
        a = np.radians(np.linspace(-205, 25, 13))
        rim, hollow = np.c_[R * np.cos(a), R * np.sin(a)], np.c_[.80 * R * np.cos(a), .80 * R * np.sin(a) + .20 * R]
        for i in range(12):
            for face in (-1, 1):
                o.pane(M, [(c[0] + u, mid + v, c[1] + face * .02 * R) for u, v in (rim[i], rim[i + 1], hollow[i + 1], hollow[i])], BLANK, (c[0], mid, c[1] + face * 1e3))


def _shell(M, c, line, sides: int):
    """A dome turned from its outline."""
    first = len(M.F)
    o.lathe(M, c, line, sides, BLANK, sweep=o.TAU, crease=1.2)
    if M.wear[BLANK][0] == K.MARBLE:  # its courses keep their height along the curve: laid by the metres they climb, they would be ribbons near the top
        way = np.r_[0, np.cumsum([math.dist(a, b) for a, b in zip(line, line[1:])])]
        M.F[first:] = (-5e4 - np.interp([q[1] for q in M.P[first:]], [q[1] for q in line], way)).tolist()


def _cupola(M, p: dict) -> tuple[float, float]:
    x, y, z = (float(v) for v in p.get("at", (0, 0, 0)))
    r, h, d, stone = float(p["wide"]) / 2, float(p["tall"]), float(p.get("drum", 0)), M.wear[BLANK]
    n = 72 if r > 8 else 32 if r > 2.5 else 20 if r > 1 else 12
    if 0 < d and r < 1.5:
        o.lathe(M, (x, z), [(.93 * r, y), (.93 * r, y + d)], n, BLANK, sweep=o.TAU)
    elif d:
        o.lathe(M, (x, z), [(.93 * r, y), (.93 * r, y + d)], n, BLANK, sweep=o.TAU)
        if p.get("inlay", True) and r > 8 and d > 6:  # a great dome: the whole border in one, told in metres (the page draws it, and knows it as 4.9 m high), round a rope that stands out of the wall
            tall = 4.9
            look, first = (K.INLAY, stone[1], 5.0), len(M.F)
            M.wear = {BLANK: look, TRIM: look}
            o.lathe(M, (x, z), [(.93 * r + .04 + .24 * math.sin(math.pi * min(max((q - .76) / .60, 0), 1)), y + d - tall + q) for q in (0, .76, .86, .96, 1.06, 1.16, 1.26, 1.36, tall)], n, BLANK, sweep=o.TAU, crease=1.2)
            M.F[first:] = [y + d - tall] * (len(M.F) - first)
            M.wear = {BLANK: stone, TRIM: stone}
        elif p.get("inlay", True) and r > 4:
            for lo, hi in ((max(.60, 1 - 3.5 / d), .965),):  # one band of tall petals under the dome, and under that the drum is plain
                look, first = (K.INLAY, stone[1], 4 + min((hi - lo) * d / 2, .98)), len(M.F)
                M.wear = {BLANK: look, TRIM: look}
                o.lathe(M, (x, z), [(.93 * r + .04, y + lo * d), (.93 * r + .04, y + hi * d)], n, BLANK, sweep=o.TAU)
                M.F[first:] = [y + lo * d] * (len(M.F) - first)  # from where the pattern counts its height
            M.wear = {BLANK: stone, TRIM: stone}
        for k, w in ((.0, .05),) if r > 8 and d > 6 else ((.0, .05), (max(.58, 1 - 3.9 / d), .025), (.975, .022)):  # (the last one no more than a bead: dome and drum are one line)
            o.lathe(M, (x, z), [(.93 * r, y + k * d), ((.93 + w) * r, y + k * d + .1 * w * r), ((.93 + w) * r, y + k * d + .5 * w * r), (.93 * r, y + k * d + .7 * w * r)], n, BLANK, sweep=o.TAU)
    _shell(M, (x, z), bulb(r, y + d, h, 26 if r > 8 else 18 if r > 2.5 else 12 if r > 1 else 8), n)
    _crown(M, (x, z), r, y + d + h, float(p.get("finial", .28 * h)), stone, r > 1.5, h)
    return x, z


def _cusped(mid: float, half: float, foot: float, tall: float, lobes: int = 5):
    """The opening between two posts, its arch cut in cusps."""
    q = [(x, y) for x, y in arch_line(half, .9 * half, 8)]
    line = shapely.LineString([(mid + x, foot + tall - .9 * half + y) for x, y in q] + [(mid - x, foot + tall - .9 * half + y) for x, y in q[-2::-1]])
    under = shapely.Polygon([(mid - half, foot), *line.coords[::-1], (mid + half, foot)]).buffer(0)
    r = line.length / lobes * .54
    cups = shapely.union_all([line.interpolate((i + .5) / lobes, normalized=True).buffer(r, 3) for i in range(lobes)])
    return under.buffer(-.36 * r).union(cups.intersection(under)).union(shapely.box(mid - half, foot, mid + half, foot + tall - .9 * half)).intersection(under)


def _chattri(M, p: dict) -> tuple[float, float]:
    """`wide` over its posts, `tall` from its floor to the crown of its dome."""
    x, y, z = (float(v) for v in p.get("at", (0, 0, 0)))
    R, H, n = float(p["wide"]) / 2, float(p["tall"]), int(p.get("sides", 8))
    stone = M.wear[BLANK]
    top, eave = (stone[0], p.get("dome", stone[1]), stone[2]), (stone[0], p.get("eave", stone[1]), stone[2])
    ring = lambda r: o.ngon((x, z), r / math.cos(math.pi / n), n, math.pi / n)
    post, room, shaft = .055 * R + .05, .40 * H, min(.10 * R, .28) if R < 3 else .105 * R
    fine = R > .9
    M.wear = {BLANK: stone, TRIM: stone}
    o.slab(M, ring(R * 1.06), y - .02 * H, y + .02 * H, BLANK)
    walls = bool(p.get("walls"))  # eight walls with an arch cut in each, instead of posts
    corners = ring(R * .95 if walls else R - shaft)
    for cx, cz in () if walls else corners:
        o.lathe(M, (cx, cz), [(shaft * 1.35, y), (shaft * 1.35, y + .05 * H), (shaft, y + .06 * H), (shaft * .85, y + .26 * H), (shaft * 1.3, y + .285 * H), (shaft * 1.3, y + .30 * H)], 8 if R > 2.5 else 6, BLANK, sweep=o.TAU, crease=.5)
    for i in range(n):
        a, b = np.array(corners[i], float), np.array(corners[(i + 1) % n], float)
        W = Wall(M, a, b, y, 1.0)
        if float(W.n @ (W.a - (x, z))) < 0:
            W.n = -W.n
        l = W.long
        if walls:
            half, deep = .33 * l, .30
            cut = _cusped(l / 2, half, .0, .335 * H, 7)
            face = shapely.box(0, 0, l, room + .05 * H).difference(cut)
            W.plate(face, 0, stone, -deep)
            W.plate(shapely.box(.06 * l, 0, .94 * l, room).difference(shapely.box(.13 * l, -1, .87 * l, .365 * H)), .05, stone, .0)
            W.plate(face, -deep, stone)
            continue
        half = l / 2 - shaft * .9
        cut = _cusped(l / 2, half, 0, .385 * H) if fine else arched(l / 2, half, 0, .385 * H - .9 * half, .9 * half, 5)
        face = shapely.box(0, .20 * H, l, room + .02 * H).difference(cut)
        W.plate(face, shaft * .55, stone, -shaft * .55)
        W.plate(face, -shaft * .55, stone)
    # the sloping eave all round, thick enough to be seen from below, on its brackets
    M.wear = {BLANK: eave, TRIM: eave}
    e0, e1, y0, y1 = ring(R * .98), ring(R * (1.20 if walls else 1.42)), y + (.472 if walls else .475) * H, y + (.420 if walls else .405) * H
    t, dusk = (.006 if walls else .012) * H, (eave[0], _tint(eave[1], .62), eave[2])
    for i in range(n):
        j = (i + 1) % n
        up = [(*e0[i], y0), (*e0[j], y0), (*e1[j], y1), (*e1[i], y1)]
        q = [(u, v, w) for u, w, v in up]
        o.pane(M, q, BLANK, (x, y - 9 * H, z))
        M.wear = {BLANK: dusk, TRIM: dusk}  # no rain washes what is under it
        o.pane(M, [(u, v - t, w) for u, v, w in q], BLANK, (x, y + 9 * H, z))
        M.wear = {BLANK: eave, TRIM: eave}
        o.pane(M, [q[3], q[2], (q[2][0], q[2][1] - t, q[2][2]), (q[3][0], q[3][1] - t, q[3][2])], BLANK, (x, y1, z))
        (cx, cz), (dx, dz) = corners[i], e1[i]
        if walls:  # a row of small brackets close under it
            for k in range(6):
                q, u = np.array(corners[i], float), np.array(corners[j], float)
                m = q + (u - q) * (k + .5) / 6
                f = (m - (x, z)) / math.hypot(*(m - (x, z)))
                M.bar((m[0], y + .385 * H, m[1]), (m[0] + f[0] * .13 * R, y + .428 * H, m[1] + f[1] * .13 * R), .16, .26, K.BOX, BLANK)
            continue
        M.bar((cx, y + .31 * H, cz), (cx + (dx - cx) * .72, y + .43 * H, cz + (dz - cz) * .72), shaft * .7, shaft * 1.1, K.BOX, BLANK)
    M.wear = {BLANK: stone, TRIM: stone}
    M.level(ring(R * 1.0), room + y + .0, BLANK, up=False)
    o.slab(M, ring(R * .97), y + .46 * H, y + .53 * H, BLANK)
    M.wear = {BLANK: top, TRIM: top}
    rd = .93 * R
    _shell(M, (x, z), bulb(rd, y + .53 * H, .47 * H, 13 if fine else 9), 32 if R > 4 else 18 if fine else 12)
    _crown(M, (x, z), rd, y + H, float(p.get("finial", .16 * H)), top, fine, .47 * H)
    return x, z
