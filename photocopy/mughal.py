"""How Mughal India built, and Persia before it: the wall with a deep pointed niche (`iwan`), the domed kiosk on posts (`chattri`) and the swelling dome with a
lotus on its crown (`cupola`). Three words of a place file (things.py) out of which a tomb, a mosque or a gate is told in a few lines; measured on the Taj Mahal.
"""

from __future__ import annotations

import math

import numpy as np
import shapely

from . import kit as K
from . import ornament as o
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
        "chattri": ({"wide": size(40), "tall": size(60)}, {"at": at3, "sides": number(4, 12, True), "dome": colour, "finial": number(0, 12), "eave": colour, "open": yes}),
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


def _screen(W: Wall, mid: float, foot: float, wide: float, tall: float, marble, s: float = 0.0, head: bool = True) -> None:
    """A window filled with a stone lattice, in a frame."""
    half, rise = wide / 2, .8 * wide / 2 if head else 0
    hole = arched(mid, half, foot, foot + tall - rise, rise, 8) if head else shapely.box(mid - half, foot, mid + half, foot + tall)
    e = min(.16 * wide, .35)
    W.plate(hole.buffer(e, join_style="mitre", mitre_limit=1.5).difference(hole), s + .08, marble, s - .01)
    W.plate(hole, s + .02, (K.JALI, marble[1], .2 if tall > 1.2 else .1))
    for y in np.arange(foot + 1.3, foot + tall - .7 * rise - .3, 1.3):
        W.plate(shapely.box(mid - half, y - .05, mid + half, y + .05), s + .06, marble, s)
    many = max(round(wide / 1.3), 1)
    for i in range(1, many):
        x = mid - half + wide * i / many
        W.plate(shapely.box(x - .05, foot, x + .05, foot + tall - rise), s + .06, marble, s)


# ------------------------------------------------------------------------------------------------ the wall with a niche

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
        if two:
            W.plate(r1.buffer(.05 * band + .07, join_style="mitre").intersection(rect(0, 0)).difference(r1), .13, trim, .0)
        lines = .05 * band
        across = lambda e: (lambda x, y: (x - e) / band)
        ink = lambda up: (K.INLAY, white, (1.0 if up else 0.0) + min(band / 2, .98))
        if inlaid:
            W.plate(shapely.box(m0, top - m1 - band, L - m0, top - m1), .02, ink(False), told=lambda x, y: (y - (top - m1 - band)) / band)
            W.plate(shapely.box(m0, 0, m0 + band, top - m1 - band), .02, ink(True), told=lambda x, y: 1 - (x - m0) / band)
            W.plate(shapely.box(L - m0 - band, 0, L - m0, top - m1 - band), .02, ink(True), told=lambda x, y: 1 - (L - m0 - x) / band)
        else:
            W.plate(r1.difference(r2), .02, trim)
        W.plate(r2.difference(r2.buffer(-max(lines, .06), join_style="mitre")), .09, trim, .01)
        e = m0 + band + max(lines, .06)
        inner = shapely.box(e, 0, L - e, top - m1 - band - max(lines, .06))
    else:
        W.plate(rect(0, 0).difference(r1), .09, margin, -.02)
        if two:
            W.plate(r1.buffer(.45 * m0, join_style="mitre").intersection(rect(0, 0)).difference(r1), .12, trim, .0)
        e, inner = m0, r1
    ring = hole.buffer(rope, join_style="mitre", mitre_limit=2).intersection(shapely.box(0, sill, L, top)).difference(hole)
    low = springs + .12 * rise
    above, below = inner.intersection(shapely.box(0, low, L, H)), inner.intersection(shapely.box(0, 0, L, low))
    solid = hole.union(ring)
    W.plate(below.difference(solid), .0, margin if side - rope - band > .2 else body)
    if inlaid:
        W.plate(above.difference(solid), .0, (K.INLAY, white, 2 + min(max(.115 * w, .3), 1.9)), told=lambda x, y: x - mid)
        edge = above.difference(solid)
        W.plate(edge.difference(edge.buffer(-min(.016 * w, .16), join_style="mitre")), .05, trim, .0)
    else:
        W.plate(above.difference(solid), .0, trim)
    W.plate(ring, .12, trim, -.02)
    if w > 8:
        W.plate(hole.buffer(rope * .6, join_style="mitre", mitre_limit=2).intersection(shapely.box(0, sill, L, top)).difference(hole.buffer(rope * .2, join_style="mitre", mitre_limit=2)), .20, trim, .1)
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
    rows = [(1.0, sill), *((x / half, springs + y) for x, y in line)]
    centre = W.put(mid, springs * .6, -.4 * deep)
    W.wear(body)
    if sill > .05:
        o.pane(M, [W.put(mid + x, sill, -y * deep) for x, y in plan], BLANK, W.put(mid, sill - 1, -.4 * deep))
    open_ = bool(p.get("open"))
    for i, (c, d) in enumerate(zip(plan, plan[1:])):
        for j, ((k0, y0), (k1, y1)) in enumerate(zip(rows, rows[1:])):
            if j == 0 and i == 2 and open_:
                continue
            at = lambda q, k, y: W.put(mid + q[0] * k, y, -q[1] * deep * k)
            q = [at(c, k0, y0), at(d, k0, y0), at(d, k1, y1), at(c, k1, y1)]
            q = q if k1 > 1e-6 else q[:3]
            o.pane(M, q, BLANK, (2 * np.mean(q, 0) - np.array(centre)).tolist())
    if w > 8:  # ribs where the vault's sides meet, and a moulding where it springs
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
        if w > 8:  # two rows of them, one over the other
            for y, tall, wide in ((sill, .40 * room, min(.42 * l, 3.4)), (sill + .52 * room, .36 * room, min(.38 * l, 3.0))):
                box = shapely.box(m - .72 * wide, y, m + .72 * wide, y + 1.16 * tall)
                F.plate(shapely.box(.06 * l, y, .94 * l, y + 1.22 * tall).difference(box), .10, trim, .0)
                if i == 1 and open_ and y == sill:
                    continue
                _screen(F, m, y + (.02 if y == sill else .12 * tall), wide, tall, trim, .02)
            F.plate(shapely.box(0, sill + .495 * room - .15, l, sill + .495 * room + .15), .16, trim, .0)
        elif i == 1 and room > 2:
            _screen(F, m, sill + .30 * room, min(.42 * l, 1.5), min(.40 * room, 2.0), trim, .0, False)
            F.plate(shapely.box(0, sill + .2 * room - .06, l, sill + .2 * room + .06), .08, trim, .0)
    return tuple((np.asarray(a, float) + b) / 2)


# ------------------------------------------------------------------------------------------------ what stands on roofs

def bulb(r: float, y: float, h: float, n: int = 22) -> list[tuple[float, float]]:
    """The outline of a Mughal dome from its neck to its crown: `r` at its widest, a sixth of the way up."""
    from scipy.interpolate import PchipInterpolator
    q = np.array([(0, .935), (.07, .977), (.17, 1.0), (.28, .990), (.40, .945), (.52, .868), (.64, .757), (.75, .612), (.84, .452), (.91, .300), (.96, .175), (1, .07)])
    k = np.linspace(0, 1, n)
    k = k + .10 * np.sin(math.pi * k) * k  # closer together where it closes in
    return [(r * float(v), y + h * float(t)) for t, v in zip(k, PchipInterpolator(*q.T)(k))]


def _crown(M, c, r: float, y: float, tall: float, stone, fine: bool) -> None:
    """The turned-down lotus on a dome of radius r whose crown is at y, and the spike of balls over it."""
    M.wear = {BLANK: stone, TRIM: stone}
    if fine:  # its petals, each a little tongue lying down the dome
        q = [(x, v) for x, v in bulb(r, 0, 1) if x < .36 * r]
        n = 16
        for i in range(n):
            t = (i + .5) * o.TAU / n
            for (r0, k0), (r1, k1), w0, w1 in (((.34, .905), (.24, .955), .02, .20), ((.24, .955), (.10, 1.004), .20, .10)):
                up = lambda k: y - (1 - k) * 1.33 * r
                e = lambda rr, k, s, w: (c[0] + (rr * math.cos(t) - s * w * math.sin(t) * .28) * r, up(k) + .015 * r, c[1] + (rr * math.sin(t) + s * w * math.cos(t) * .28) * r)
                o.pane(M, [e(r0, k0, -1, w0), e(r0, k0, 1, w0), e(r1, k1, 1, w1), e(r1, k1, -1, w1)], BLANK, (c[0], y - r, c[1]))
    if tall <= 0:
        return
    look = (K.METAL, GOLD, 0)
    M.wear = {BLANK: look, TRIM: look}
    s = tall
    line = [(.11, 0), (.05, .05), (.115, .2), (.03, .34), (.09, .455), (.02, .57), (.052, .67), (.014, .74), (0, 1)] if r < 1 else [(.105, -.03), (.115, 0), (.05, .05), (.035, .10), (.085, .15), (.115, .21), (.085, .27), (.03, .31), (.03, .36), (.075, .41), (.09, .455), (.065, .50), (.022, .54), (.02, .60), (.05, .645), (.052, .68), (.016, .73), (.012, .90), (0, 1)]
    o.lathe(M, c, [(max(x * s * .8, .0), y + v * s) for x, v in line], 14 if r > 5 else 8 if r > 1 else 5, BLANK, sweep=o.TAU, crease=1.2)


def _cupola(M, p: dict) -> tuple[float, float]:
    x, y, z = (float(v) for v in p.get("at", (0, 0, 0)))
    r, h, d, stone = float(p["wide"]) / 2, float(p["tall"]), float(p.get("drum", 0)), M.wear[BLANK]
    n = 72 if r > 8 else 40 if r > 2.5 else 24 if r > 1 else 12
    if 0 < d and r < 1.5:
        o.lathe(M, (x, z), [(.93 * r, y), (.93 * r, y + d)], n, BLANK, sweep=o.TAU)
    elif d:
        o.lathe(M, (x, z), [(.93 * r, y), (.93 * r, y + d)], n, BLANK, sweep=o.TAU)
        if p.get("inlay", True) and r > 4:
            for lo, hi in ((.06, .20), (.72, .97)):
                look, first = (K.INLAY, stone[1], 4 + min((hi - lo) * d / 2, .98)), len(M.F)
                M.wear = {BLANK: look, TRIM: look}
                o.lathe(M, (x, z), [(.93 * r + .04, y + lo * d), (.93 * r + .04, y + hi * d)], n, BLANK, sweep=o.TAU)
                M.F[first:] = [y + lo * d] * (len(M.F) - first)  # from where the pattern counts its height
            M.wear = {BLANK: stone, TRIM: stone}
        for k, w in ((.0, .05), (.22, .025), (.70, .025), (.985, .055)):
            o.lathe(M, (x, z), [(.93 * r, y + k * d), ((.93 + w) * r, y + k * d + .1 * w * r), ((.93 + w) * r, y + k * d + .5 * w * r), (.93 * r, y + k * d + .7 * w * r)], n, BLANK, sweep=o.TAU)
    o.lathe(M, (x, z), bulb(r, y + d, h, 26 if r > 8 else 18 if r > 2.5 else 12 if r > 1 else 8), n, BLANK, sweep=o.TAU, crease=1.2)
    _crown(M, (x, z), r, y + d + h, float(p.get("finial", .28 * h)), stone, r > 1.5)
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
    post, room, shaft = .055 * R + .05, .40 * H, min(.10 * R, .28)
    fine = R > .9
    M.wear = {BLANK: stone, TRIM: stone}
    o.slab(M, ring(R * 1.06), y - .02 * H, y + .02 * H, BLANK)
    corners = ring(R - shaft)
    for cx, cz in corners:
        o.lathe(M, (cx, cz), [(shaft * 1.35, y), (shaft * 1.35, y + .05 * H), (shaft, y + .06 * H), (shaft * .85, y + .26 * H), (shaft * 1.3, y + .285 * H), (shaft * 1.3, y + .30 * H)], 8 if R > 2.5 else 6, BLANK, sweep=o.TAU, crease=.5)
    for i in range(n):
        a, b = np.array(corners[i], float), np.array(corners[(i + 1) % n], float)
        W = Wall(M, a, b, y, 1.0)
        if float(W.n @ (W.a - (x, z))) < 0:
            W.n = -W.n
        l = W.long
        half = l / 2 - shaft * .9
        cut = _cusped(l / 2, half, 0, .385 * H) if fine else arched(l / 2, half, 0, .385 * H - .9 * half, .9 * half, 5)
        face = shapely.box(0, .20 * H, l, room + .02 * H).difference(cut)
        W.plate(face, shaft * .55, stone, -shaft * .55)
        W.plate(face, -shaft * .55, stone)
    # the sloping eave all round, thick enough to be seen from below, on its brackets
    M.wear = {BLANK: eave, TRIM: eave}
    e0, e1, y0, y1 = ring(R * .98), ring(R * 1.42), y + .475 * H, y + .405 * H
    t = .012 * H
    for i in range(n):
        j = (i + 1) % n
        up = [(*e0[i], y0), (*e0[j], y0), (*e1[j], y1), (*e1[i], y1)]
        q = [(u, v, w) for u, w, v in up]
        o.pane(M, q, BLANK, (x, y - 9 * H, z))
        o.pane(M, [(u, v - t, w) for u, v, w in q], BLANK, (x, y + 9 * H, z))
        o.pane(M, [q[3], q[2], (q[2][0], q[2][1] - t, q[2][2]), (q[3][0], q[3][1] - t, q[3][2])], BLANK, (x, y1, z))
        (cx, cz), (dx, dz) = corners[i], e1[i]
        M.bar((cx, y + .31 * H, cz), (cx + (dx - cx) * .72, y + .43 * H, cz + (dz - cz) * .72), shaft * .7, shaft * 1.1, K.BOX, BLANK)
    M.wear = {BLANK: stone, TRIM: stone}
    M.level(ring(R * 1.0), room + y + .0, BLANK, up=False)
    o.slab(M, ring(R * .97), y + .46 * H, y + .53 * H, BLANK)
    M.wear = {BLANK: top, TRIM: top}
    rd = .93 * R
    o.lathe(M, (x, z), bulb(rd, y + .53 * H, .47 * H, 13 if fine else 9), 28 if R > 2.5 else 22 if fine else 14, BLANK, sweep=o.TAU, crease=1.2)
    _crown(M, (x, z), rd, y + H, float(p.get("finial", .16 * H)), top, fine)
    return x, z
