"""Round halls and round altars of Beijing: the Hall of Prayer for Good Harvests, the Imperial Vault, the Circular Mound.

    {"is": "altar", "of": "marble", "colour": "#d9d4c8", "rings": [[45.4, 2], [39.8, 2], [34.1, 2]], "stairs": [[0, 6.6], [90, 6.6]], "at": [0, 0, 0]}
    {"is": "roundhall", "wide": 24.5, "tall": 5.0, "roofs": [[14.6, 7.0, 10.35, 9.1], [12.45, 14.2, 6.9, 16.0], [9.25, 20.8, 1.2, 27.1]], "columns": 12, "at": [0, 6, 0]}

`rings` from below upwards: how far each terrace reaches from the middle, and how much higher it lies; `stairs`: the bearing of each flight from the front, to the right, and its breadth; one of 5 m or more has a carved slope up its middle.
`roofs`, from below upwards: how far the eave reaches and how high its lip hangs, and how far and how high the roof ends against what stands on it; the last one ends under the gilt ball.
`wide` is the ring of columns, `tall` how high the doors between them stand; what is left up to the eaves is painted beams and brackets. `glaze` is the colour of the tiles, `open` which bays stand open.
"""

from __future__ import annotations

import math

import numpy as np

from . import kit as K

RED, GREEN, BLUE, TEAL, LEAF, INK = "#8c3324", "#3f6a55", "#33508c", "#5f9a98", "#b8923e", "#1c1714"
TAU = 2 * math.pi
MOST = 110_000  # triangles: a whole hall on its three terraces, in two words


def words(number, several, among, colour, size) -> dict:
    spot = several(number(-200, 200), number(-100, 100), number(-200, 200))
    return {"altar": ({"rings": lambda v: [several(number(3, 80), number(.3, 6))(r) for r in v]}, {"at": spot, "stairs": lambda v: [several(number(-360, 360), number(1, 14))(r) for r in v], "which": number(0, 9999, True)}),
            "roundhall": ({"wide": number(4, 60), "tall": number(2, 12), "roofs": lambda v: [several(number(1, 40), number(1, 60), number(.2, 40), number(1, 70))(r) for r in v]},
                          {"at": spot, "columns": number(6, 36, True), "glaze": colour, "open": lambda v: [number(0, 35, True)(q) for q in v], "sign": several(number(.2, 6), number(.2, 8)), "says": _known})}


class _Round:
    """Faces laid round an upright axis. Bearings are in radians from the front (+z), to the right."""

    def __init__(self, M, at):
        from .buildings import BLANK
        self.M, self.at, self.kind = M, at, BLANK

    def spot(self, r, t, y):
        return self.at[0] + r * math.sin(t), self.at[1] + y, self.at[2] + r * math.cos(t)

    def face(self, q, uv, stuff, tone, size, to=None, normals=None):
        """`to`: a direction that it has to look into"""
        q, uv = [tuple(map(float, p)) for p in q], list(uv)
        n = np.cross(np.subtract(q[1], q[0]), np.subtract(q[2], q[0]))
        if float(n @ n) < 1e-14 and len(q) > 3:
            n = np.cross(np.subtract(q[2], q[0]), np.subtract(q[3], q[0]))
        if to is not None and float(np.dot(n, to)) < 0:
            q, uv, n = q[::-1], uv[::-1], -n
            normals = normals[::-1] if normals else None
        n = n / max(float(np.linalg.norm(n)), 1e-9)
        M, k = self.M, len(self.M.P)
        M.P += q; M.N += [tuple(map(float, v)) for v in normals] if normals else [tuple(map(float, n))] * len(q); M.U += [tuple(map(float, u)) for u in uv]
        M.S += [stuff] * len(q); M.C += [tone] * len(q); M.G += [size] * len(q); M.F += [M.water] * len(q); M.K += [self.kind] * len(q); M.R += [0] * len(q)
        M.T += [(k, k + i, k + i + 1) for i in range(1, len(q) - 1)]

    def turned(self, line, n, stuff, tone, size, a=0.0, b=TAU, about=None):
        """A profile, (radius, height) from below upwards, carried round from one bearing to another; smooth round, sharp along. What is outside looks outwards"""
        T = np.linspace(a, b, n + 1)
        far = about or max(r for r, _ in line)
        run = 0.0
        for (r0, y0), (r1, y1) in zip(line, line[1:]):
            long = math.hypot(r1 - r0, y1 - y0)
            if long < 1e-6:
                continue
            nr, ny = (y1 - y0) / long, (r0 - r1) / long
            for s, t in zip(T, T[1:]):
                q = [self.spot(r0, s, y0), self.spot(r0, t, y0), self.spot(r1, t, y1), self.spot(r1, s, y1)]
                N = [(nr * math.sin(v), ny, nr * math.cos(v)) for v in (s, t, t, s)]
                self.face(q, [(s * far, run), (t * far, run), (t * far, run + long), (s * far, run + long)], stuff, tone, size, N[0], N)
            run += long

    def box(self, r, t, y, deep, wide, tall, stuff, tone, size=5.0, skip="", over=0.0):
        """A block whose middle stands at a radius and a bearing, square to them; `skip` leaves out faces: in, out, top, under. `over`: how much farther out its top reaches"""
        c, o, a = self.spot(r, t, y), (math.sin(t), math.cos(t)), (math.cos(t), -math.sin(t))
        p = lambda d, w, h: (c[0] + o[0] * (d + (over if h > 0 else 0)) + a[0] * w, c[1] + h, c[2] + o[1] * (d + (over if h > 0 else 0)) + a[1] * w)
        d, w = deep / 2, wide / 2
        for name, q, to, long in (("out", [p(d, -w, 0), p(d, w, 0), p(d, w, tall), p(d, -w, tall)], (o[0], 0, o[1]), wide), ("in", [p(-d, -w, 0), p(-d, w, 0), p(-d, w, tall), p(-d, -w, tall)], (-o[0], 0, -o[1]), wide),
                                  ("side", [p(-d, w, 0), p(d, w, 0), p(d, w, tall), p(-d, w, tall)], (a[0], 0, a[1]), deep), ("side", [p(-d, -w, 0), p(d, -w, 0), p(d, -w, tall), p(-d, -w, tall)], (-a[0], 0, -a[1]), deep)):
            if name not in skip:
                self.face(q, [(0, 0), (long, 0), (long, tall), (0, tall)], stuff, tone, size, to)
        for name, h, up in (("top", tall, 1), ("under", 0, -1)):
            if name not in skip:
                self.face([p(-d, -w, h), p(d, -w, h), p(d, w, h), p(-d, w, h)], [(0, 0), (deep, 0), (deep, wide), (0, wide)], stuff, tone, size, (0, up, 0))


def _rail(R: _Round, a, b, stuff, tone, spouts=False, each=1.55):
    """A marble balustrade from one spot to the next, both (x, y, z) at its foot in the round's own axes: posts with a cloud on their heads, and between them slabs cut through under a handrail"""
    a, b = np.asarray(a, float), np.asarray(b, float)
    flat = math.hypot(b[0] - a[0], b[2] - a[2])
    n = max(1, round(flat / each))
    o = (b - a) / n
    way = np.array([o[0], 0, o[2]]) / max(flat / n, 1e-9)
    side = np.array([-way[2], 0, way[0]])
    base = np.asarray(R.at, float)

    def slab(p, q, y0, y1, thick):
        """upright, between two spots, from y0 to y1 over them"""
        for s in (1, -1):
            d = side * s * thick / 2
            long = float(np.linalg.norm((q - p)[[0, 2]]))
            R.face([base + p + d + [0, y0, 0], base + q + d + [0, y0, 0], base + q + d + [0, y1, 0], base + p + d + [0, y1, 0]], [(0, y0), (long, y0), (long, y1), (0, y1)], stuff, tone, 5.0, side * s)
        R.face([base + p - side * thick / 2 + [0, y1, 0], base + q - side * thick / 2 + [0, y1, 0], base + q + side * thick / 2 + [0, y1, 0], base + p + side * thick / 2 + [0, y1, 0]], [(0, 0), (1, 0), (1, thick), (0, thick)], stuff, tone, 5.0, (0, 1, 0))
        if y0 > .1:
            R.face([base + p - side * thick / 2 + [0, y0, 0], base + q - side * thick / 2 + [0, y0, 0], base + q + side * thick / 2 + [0, y0, 0], base + p + side * thick / 2 + [0, y0, 0]], [(0, 0), (1, 0), (1, thick), (0, thick)], stuff, tone, 5.0, (0, -1, 0))

    for i in range(n + 1):
        p = a + o * i
        t = math.atan2(side[0], side[2])
        for w, y0, y1 in ((.22, -.05, 1.04), (.25, 1.04, 1.38)):
            c = _Round(R.M, tuple(base + p + [0, y0, 0]))
            c.box(0, t, 0, w, w, y1 - y0, stuff, tone, skip="under" if y0 < 0 else "")
        if i == n:
            break
        q = a + o * (i + 1)
        u, v = p + o * (.11 / each), q - o * (.11 / each)
        slab(u, v, -.03, .50, .14)
        slab(u, v, .72, .86, .15)
        for k in (.0, .5, 1.0):  # the clouds and vases that carry the handrail
            m = u + (v - u) * (k * .8 + .1)
            slab(m - way * .10, m + way * .10, .50, .72, .11)


def altar(M, p: dict) -> tuple[float, float]:
    from .buildings import BLANK
    at = tuple(float(v) for v in p.get("at", (0, 0, 0)))
    R = _Round(M, at)
    stuff, tone = M.wear[BLANK][:2]
    stairs = [(math.radians(t), float(w)) for t, w in p.get("stairs", [])]
    rings = [(float(r), float(h)) for r, h in p["rings"]]
    y = 0.0
    for k, (r, h) in enumerate(rings):
        inner = rings[k + 1][0] - .3 if k + 1 < len(rings) else 0.0
        n = max(48, round(TAU * r / 2.2))
        # a foot, a waist drawn in, and a lip: as such terraces have been cut since the pagodas of the Tang
        R.turned([(r + .16, -.6 if not k else -.02), (r + .16, h * .16), (r + .04, h * .24), (r - .08, h * .30), (r - .08, h * .66), (r + .04, h * .74), (r + .20, h * .80), (r + .20, h * .97), (r + .10, h)], n, stuff, tone, .62)
        for i in range(n) if inner else ():
            s, t = TAU * i / n, TAU * (i + 1) / n
            R.face([R.spot(r + .1, s, y_ := h), R.spot(r + .1, t, y_), R.spot(inner, t, y_), R.spot(inner, s, y_)], [(s * r, 0), (t * r, 0), (t * r, r - inner), (s * r, r - inner)], K.STONE, "#a9a498", .8, (0, 1, 0))
        if not inner:
            for a, b in zip(np.linspace(0, r + .1, 9), np.linspace(0, r + .1, 9)[1:]):  # slabs in rings
                R.turned([(b, h), (a, h)], n, K.STONE, "#a9a498", .9)
        # the balustrade, open where stairs come up
        gaps = sorted((t % TAU, (w / 2 + .15) / r) for t, w in stairs) or [(0.0, 0.0)]
        for (t, g), (t1, g1) in zip(gaps, gaps[1:] + [(gaps[0][0] + TAU, gaps[0][1])]):
            a, b = t + g, t1 - g1
            if (b - a) * r < 1:
                continue
            m = max(1, round((b - a) * r / 1.62))
            for i in range(m):
                s, e = a + (b - a) * i / m, a + (b - a) * (i + 1) / m
                f = lambda v: ((r - .12) * math.sin(v), h, (r - .12) * math.cos(v))
                _rail(R, f(s), f(e), stuff, tone, each=9)
                R.box(r + .42, s, h * .80, .62, .24, .26, stuff, tone, over=.05)  # a dragon's head under each post, for the rain to run out of
        for t, w in stairs:
            steps = max(2, round(h / .155))
            tread = .335
            o, a = np.array([math.sin(t), 0, math.cos(t)]), np.array([math.cos(t), 0, -math.sin(t)])
            lanes = [(0.0, w)]
            if w >= 5:  # the way of the spirits: a slope carved with dragons and clouds, on which nobody sets a foot, and steps on both sides of it
                slope, half = .30 * w, .15 * w
                lanes = [(s * (half + (w / 2 - half) / 2), w / 2 - half) for s in (-1, 1)]
                foot, head, base = o * (r + tread * steps + .25), o * (r + .05), np.asarray(R.at, float)
                up = np.cross(a, head - foot + [0, h, 0])
                long = float(math.hypot(tread * steps + .2, h))
                for x0, x1, lift, of, size in ((-half, half, .10, K.CARVED, slope * .5), (-half - .02, -half + .16, .17, stuff, 5.0), (half - .16, half + .02, .17, stuff, 5.0)):
                    q = [base + foot + a * x0 + [0, lift, 0], base + foot + a * x1 + [0, lift, 0], base + head + a * x1 + [0, h + lift, 0], base + head + a * x0 + [0, h + lift, 0]]
                    R.face(q, [(x0, 0), (x1, 0), (x1, long), (x0, long)], of, tone, size, up if up[1] > 0 else -up)
                    for x, to in ((x0, -a), (x1, a)):  # its edges
                        R.face([base + foot + a * x - [0, .2, 0], base + head + a * x + [0, h - .3, 0], base + head + a * x + [0, h + lift, 0], base + foot + a * x + [0, lift, 0]], [(0, 0), (long, 0), (long, .3), (0, .3)], stuff, tone, 5.0, to)
                    R.face([base + foot + a * x0 - [0, .3, 0], base + foot + a * x1 - [0, .3, 0], base + foot + a * x1 + [0, lift, 0], base + foot + a * x0 + [0, lift, 0]], [(0, 0), (1, 0), (1, .4), (0, .4)], stuff, tone, 5.0, o)
            for i in range(steps):
                top, out = h * (1 - i / steps), r + .08 + tread * i
                for m, wide in lanes:
                    c = R.spot(out + tread / 2 - .15, t, -.3)
                    step = _Round(M, (c[0] + a[0] * m, c[1], c[2] + a[2] * m))
                    high = top + .3
                    step.box(-.02, t, 0, tread + .3, wide, high - .07, K.STONE, "#b3ada0", .9, skip="in under side top")
                    step.box(-.02, t, high - .07, tread + .3, wide, .03, K.STONE, "#6d675e", 5.0, skip="in under side top")  # the dirt and the shade under the lip of each tread
                    step.box(0, t, high - .045, tread + .3, wide, .045, K.STONE, "#c6c0b3", .9, skip="in side")
            for s in (-1, 1):  # what the flight stands on, and its rails
                run = tread * steps
                q0, q1 = o * (r + .05) + a * s * (w / 2 + .14), o * (r + run + .25) + a * s * (w / 2 + .14)
                base = np.asarray(R.at, float)
                for d in (-.17, .17):
                    e = a * d
                    R.face([base + q0 + e - [0, .4, 0], base + q1 + e - [0, .4, 0], base + q1 + e + [0, .10, 0], base + q0 + e + [0, h + .06, 0]], [(0, 0), (run, 0), (run, .5), (0, h)], stuff, tone, .62, a * d)
                R.face([base + q0 - a * .17 + [0, h + .06, 0], base + q1 - a * .17 + [0, .10, 0], base + q1 + a * .17 + [0, .10, 0], base + q0 + a * .17 + [0, h + .06, 0]], [(0, 0), (run, 0), (run, .3), (0, .3)], stuff, tone, 5.0, (0, 1, 0))
                _rail(R, q0 + [0, h + .05, 0], q1 + [0, .12, 0], stuff, tone)
        R.at = (R.at[0], R.at[1] + h, R.at[2])
    return at[0], at[2]


def hall(M, p: dict) -> tuple[float, float]:
    at = tuple(float(v) for v in p.get("at", (0, 0, 0)))
    R = _Round(M, at)
    r0, tall, n, glaze = float(p["wide"]) / 2, float(p["tall"]), int(p.get("columns", 12)), p.get("glaze", "#262f45")
    roofs = [tuple(float(v) for v in q) for q in p["roofs"]]
    stand = set(int(v) for v in p.get("open", [0, 1, n - 1]))
    each = TAU / n
    R.turned([(r0 + .55, -.1), (r0 + .55, .22), (r0 - 1, .22)], 72, K.STONE, "#b7b1a4", .8)
    for i in range(n):
        mid, half = i * each, each / 2
        post = mid + half
        c = _Round(M, R.spot(r0, post, 0))
        c.turned([(.46, .0), (.46, .28), (.40, .32), (.40, tall)], 14, K.PLASTER, RED, 5.0)
        a, b = mid - half + .40 / r0, mid + half - .40 / r0
        w = (b - a) * r0
        # above the doors: a row of low windows; then the doors themselves, four leaves to a bay
        sill, head = .32, tall * .72
        f = lambda t, d=0.0: r0 - .10 + d
        segs = 4
        for k in range(segs):
            s, e = a + (b - a) * k / segs, a + (b - a) * (k + 1) / segs
            t, leaf = (s + e) / 2, w / segs
            gone = i in stand and k in (1, 2)
            if gone:
                R.box(r0 - 1.6, t, .2, .05, leaf * 2.2, tall - .3, K.PLASTER, INK, skip="in top under side")
                for q in (s, e):
                    if (q == s) == (k == 1):
                        R.box(r0 - .8, q, .2, 1.4, .06, head - .2, K.PLASTER, "#4a2018", skip="in out top under")
            else:
                R.box(r0 - .15, t, .2, .10, leaf, head - .2, K.PLASTER, RED, skip="in top under side")
                _leaf(R, r0 - .085, t, .2, leaf, head - .2, True)
            R.box(r0 - .15, t, head + .12, .10, leaf, tall - head - .12, K.PLASTER, RED, skip="in top under side")
            _leaf(R, r0 - .085, t, head + .14, leaf, tall - head - .2, False)
        R.box(r0 - .10, mid, head, .24, w, .14, K.PLASTER, "#7c2c20", skip="in side")
    for i, (eave, lip, end, top) in enumerate(roofs):
        drum = r0 if not i else roofs[i - 1][2] - .05
        floor = tall if not i else roofs[i - 1][3] - .25
        # a ridge of tiles round the foot of each upper storey
        if i:
            R.turned([(drum + .42, floor + .05), (drum + .42, floor + .34), (drum + .26, floor + .50), (drum + .26, floor + .74), (drum - .1, floor + .80)], 72, K.TILE, "#2c3a63", .30)
        low = floor + (.78 if i else 0)
        under = lip + .05 - (eave - drum) * .10
        beam = min(low + (1.75 if not i else 1.75), under - (.55 if not i else 1.15))
        R.turned([(drum, low), (drum, under + .85)], 72, K.PLASTER, "#35584d", 5.0)
        _painted(R, drum, low, beam, n, two=not i)
        # brackets, each arm a little farther out than the one below
        m = n * (8 if i < 2 else 6)
        rise = under - beam
        reach = min((eave - drum) * .52, 1.7)
        for k in range(m):
            t = TAU * (k + .5) / m
            for s in range(3):
                tone = ("#2f5546", "#2b4375")[(k + s) % 2]
                R.box(drum + reach * (s + .5) / 3, t, beam + rise * s / 3, reach * (s + 1) / 3 + .10, (.40, .66, .86)[s] * TAU * drum / m, rise / 3 * .82, K.PLASTER, tone, skip="in")
        # rafters in two rows, green, their ends red and gold
        m = round(TAU * eave / .42)
        for k in range(m):
            t = TAU * k / m
            c = lip - .02
            R.box(eave - .46, t, c - .10, .74, .15, .13, K.PLASTER, GREEN, skip="in top out")
            R.box(eave - .10, t, c - .10, .03, .16, .14, K.PLASTER, "#a5392a", skip="in top side")
        R.turned([(eave - .12, lip - .005), (drum + reach * .9, under + .42)][::-1], 72, K.PLASTER, "#6d2a20", 5.0)
        for s, t in zip(np.linspace(0, TAU, 73), np.linspace(0, TAU, 73)[1:]):  # boards over the rafters, seen from below
            R.face([R.spot(eave - .02, s, lip + .045), R.spot(eave - .02, t, lip + .045), R.spot(drum, t, under + .62), R.spot(drum, s, under + .62)], [(0, 0), (1, 0), (1, 1), (0, 1)], K.PLASTER, "#6d2a20", 5.0, (0, -1, 0))
        # the roof hangs in a curve, flat at the eave and steep above
        q = np.linspace(0, 1, 13)
        bend = 1.75 if i == len(roofs) - 1 else 1.35
        line = [(eave, lip + .02), (eave, lip + .20)] + [(eave + (end - eave) * v, lip + .22 + (top - lip - .22) * v ** bend) for v in q]
        rows = max(40, round(TAU * eave / .30))
        R.turned(line[:2], rows // 2, K.TILE, "#303c5c", .30)
        R.turned(line[1:], 96, K.TILE, glaze, TAU * eave / rows, about=eave)
    eave, lip, end, top = roofs[-1]
    ball = float(p.get("ball", end * 1.05))
    R.turned([(end + .16, top - .5), (end + .22, top + .35), (end + .06, top + .45), (end + .06, top + .95), (end - .1, top + 1.05)], 28, K.TILE, "#2c3a63", .30)
    y = top + 1.0
    g = ball / 1.26
    R.turned([(1.0 * g, y), (1.02 * g, y + .22 * g), (.78 * g, y + .34 * g), (.72 * g, y + .8 * g), (.92 * g, y + .95 * g), (.92 * g, y + 1.12 * g), (.62 * g, y + 1.24 * g), (.66 * g, y + 1.5 * g), (.95 * g, y + 2.0 * g), (1.10 * g, y + 2.5 * g), (1.08 * g, y + 2.95 * g), (.86 * g, y + 3.35 * g),
              (.45 * g, y + 3.55 * g), (0.0, y + 3.6 * g)], 28, K.GOLD, "#b98d33", 5.0)
    if "sign" in p:  # the board with its name, tilted forward under the highest eave
        w, h = (float(v) for v in p["sign"])
        d = roofs[-2][2] + .55 if len(roofs) > 1 else r0 + .6
        y, lean = lip - h - .35, .42  # its head stands out before the brackets
        R.box(d, 0, y, .16, w, h, K.GOLD, "#b98d33", over=lean * h)
        R.box(d + .10 + .32 * lean, 0, y + .32, .12, w - .66, h - .64, K.PLASTER, "#23408f", over=lean * (h - .64))
        _written(R, str(p.get("says", "")), d + .22 + .32 * lean, y + .32, w - .66, h - .64, lean)
    return at[0], at[2]


# The strokes of the characters on boards, each from one point to another in a square of ten by ten
STROKES = {
    "祈": [(2.2, 10, 2.8, 9), (.6, 8, 3.8, 8), (3.6, 8, .4, 4.6), (2.3, 6.3, 2.3, 0), (3, 5.6, 3.9, 4.6), (9, 9.8, 5.6, 8.8), (5.6, 8.8, 4.6, .3), (5.6, 5.6, 9.7, 5.6), (7.9, 5.6, 7.9, 0)],
    "年": [(3, 10, 1.2, 7), (2.2, 8.3, 8.4, 8.3), (2.6, 5.9, 8, 5.9), (2.6, 5.9, 2.6, 3.3), (.5, 3.3, 9.5, 3.3), (5.4, 8.3, 5.4, 0)],
    "殿": [(1.2, 9.4, 5, 9.4), (1.2, 7.6, 5, 7.6), (5, 9.4, 5, 7.6), (1.2, 9.4, .3, .4), (1.4, 5.6, 5.4, 5.6), (1.2, 2.6, 5.6, 2.6), (2.5, 6.8, 2.5, 2.6), (4.2, 6.8, 4.2, 2.6), (2.4, 1.7, 1.4, .2), (4.2, 1.7, 5.2, .3),
          (6.6, 9.5, 6.1, 6), (6.6, 9.5, 8.9, 9.5), (8.9, 9.5, 8.9, 6.6), (8.9, 6.6, 9.8, 6.6), (6.1, 4.8, 9, 4.8), (9, 4.8, 5.6, .2), (6.4, 4, 9.8, .2)],
}


def _known(v) -> str:
    """The name on a board: only characters whose strokes are told above"""
    from .earth import No
    if not isinstance(v, str) or not 0 < len(v) < 7 or any(c not in STROKES for c in v):
        raise No("has to be one to six of the characters " + " ".join(STROKES))
    return v


def _written(R: _Round, says, r, y, wide, tall, lean):
    """Gilt characters one below the other on a board that leans out by `lean` a metre"""
    if not says:
        return
    each = tall / len(says)
    size = min(each * .80, wide * .74)
    pen = size * .085
    for k, sign in enumerate(says):
        foot = tall - each * (k + .5) - size / 2
        for a, b, c, d in STROKES[sign]:
            a, b, c, d = ((v / 10 - (.5 if n % 2 == 0 else 0)) * size for n, v in enumerate((a, b, c, d)))
            bits = 1 if a == c or b == d else max(3, round(abs(b - d) / pen))
            for i in range(bits):  # a slanting stroke goes down in small steps
                x0, x1, y0, y1 = (a + (c - a) * i / bits, a + (c - a) * (i + 1) / bits, b + (d - b) * i / bits, b + (d - b) * (i + 1) / bits)
                low = foot + min(y0, y1) - (pen / 2 if b == d else 0)
                high = max(abs(y1 - y0), pen)
                R.box(r + low * lean, (x0 + x1) / 2 / r, y + low, .05, abs(x1 - x0) + pen, high, K.GOLD, "#d8a93f", over=lean * high)


def _leaf(R: _Round, r, t, y, wide, tall, door):
    """The gilt on one leaf of a door or window: a frame, a lattice of slats, and on a door a panel below"""
    bar = lambda x, h, w, up, tone=LEAF: R.box(r, t + x / r, h, .035, w, up, K.PLASTER, tone, skip="in side" if up < .1 else "in side top under")
    w = wide * .80
    foot = y + (tall * .34 if door else tall * .16)
    top = y + tall * (.95 if door else .86)
    for x in (-w / 2, w / 2):
        bar(x, foot, .045, top - foot)
    for h in (foot, top):
        bar(0, h, w, .045)
    R.box(r - .012, t, foot, .03, w, top - foot, K.PLASTER, "#5c3a22", skip="in side top under")
    n = max(3, round(w / .19))
    for k in range(1, n):
        bar(-w / 2 + w * k / n, foot, .022, top - foot, "#9b6a35")
    m = max(2, round((top - foot) / .19))
    for k in range(1, m):
        bar(0, foot + (top - foot) * k / m, w, .022, "#9b6a35")
    if door:
        bar(0, y + tall * .06, w, .035); bar(0, y + tall * .27, w, .035)
        R.box(r, t, y + tall * .11, .03, w * .5, tall * .11, K.PLASTER, LEAF, skip="in side top under")


def _painted(R: _Round, r, y0, y1, n, two):
    """Beams painted in blue, green and gold: in each bay a long field with a gilt figure, held by brackets of the other colour; and at each post a cloth of cloud"""
    each = TAU / n
    rows = [(y0, y0 + (y1 - y0) * .44), (y0 + (y1 - y0) * .52, y1)] if two else [(y0 + .05, y1)]
    for j, (a, b) in enumerate(rows):
        h = b - a
        for i in range(n):
            t, w = i * each, each * r
            put = lambda x, k0, k1, long, d, tone: R.turned([(r + d, a + h * k0), (r + d, a + h * k1)], 3 if long > 1 else 1, K.PLASTER, tone, 5.0, t + (x - long / 2) / r, t + (x + long / 2) / r)
            one, other = ((BLUE, TEAL) if (i + j) % 2 else (TEAL, GREEN))
            put(0, 0, 1, w - .9, .10, LEAF)
            put(0, .06, .94, w - 1.0, .115, other)
            for s in (-1, 1):
                put(s * w * .30, .12, .88, w * .10, .13, one); put(s * w * .30, .30, .70, w * .05, .145, LEAF)
            put(0, .12, .88, w * .42, .13, LEAF); put(0, .17, .83, w * .40, .145, BLUE if one == TEAL else "#7fb0a4")
            for x in (-.12, 0, .12):
                put(x * w, .32, .68, w * .07, .16, LEAF)
            q = t + each / 2
            c = _Round(R.M, R.spot(r - .05, q, a - (.02 if j or not two else 0)))
            c.turned([(.42, 0), (.42, h * .3)], 10, K.PLASTER, GREEN, 5.0); c.turned([(.43, h * .3), (.43, h * .7)], 10, K.PLASTER, LEAF if j else TEAL, 5.0); c.turned([(.42, h * .7), (.42, h)], 10, K.PLASTER, BLUE, 5.0)
