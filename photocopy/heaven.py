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
DEEP, JADE, GILT, PALE, LEAF_GOLD = "#3a5489", "#3f7768", "#a98446", "#a9b5a0", "#b89a5c"  # the blue and the green of painted beams, the gold on them, and the pale lines between
TAU = 2 * math.pi
SOILED = -1.32e4  # by it, less how far a spot lies under its ledge, the page knows marble that was never washed (bridges.ts)
SLAB = 2.4  # the greatest slab of marble: over 2.5 the page would lay its joints in black, as at the Taj Mahal
MOST = 205_000  # triangles: a whole hall on its three terraces, in two words


def words(number, several, among, colour, size) -> dict:
    spot = several(number(-200, 200), number(-100, 100), number(-200, 200))
    return {"altar": ({"rings": lambda v: [several(number(3, 80), number(.3, 6))(r) for r in v]}, {"at": spot, "stairs": lambda v: [several(number(-360, 360), number(1, 14))(r) for r in v], "which": number(0, 9999, True)}),
            "roundhall": ({"wide": number(4, 60), "tall": number(2, 12), "roofs": lambda v: [several(number(1, 40), number(1, 60), number(.2, 40), number(1, 70))(r) for r in v]},
                          {"at": spot, "columns": number(6, 36, True), "glaze": colour, "open": lambda v: [number(0, 35, True)(q) for q in v], "sign": several(number(.2, 6), number(.2, 8)), "says": _known})}


class _Round:
    """Faces laid round an upright axis. Bearings are in radians from the front (+z), to the right."""

    def __init__(self, M, at, lip=None):
        from .buildings import BLANK
        self.M, self.at, self.kind, self.lip = M, at, BLANK, lip  # `lip`: how high the ledge is that rain runs down from, black with four hundred years of it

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
        size = min(size, SLAB) if stuff == K.MARBLE else size
        M.P += q; M.N += [tuple(map(float, v)) for v in normals] if normals else [tuple(map(float, n))] * len(q); M.U += [tuple(map(float, u)) for u in uv]
        M.S += [stuff] * len(q); M.C += [tone] * len(q); M.G += [size] * len(q); M.F += [M.water] * len(q) if self.lip is None or stuff != K.MARBLE else [SOILED - max(self.lip - v[1], 0) for v in q]; M.K += [self.kind] * len(q); M.R += [0] * len(q)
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


def _rail(R: _Round, a, b, stuff, tone, each=1.55, fine=True):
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
        c = _Round(R.M, tuple(base + p), R.lip)
        c.box(0, t, -.05, .22, .22, 1.07, stuff, tone, skip="under")
        if fine:
            c.turned([(.085, 1.0), (.140, 1.07), (.112, 1.13), (.150, 1.19), (.140, 1.35), (0, 1.43)], 8, stuff, tone, 5.0)
        else:
            c.box(0, t, 1.02, .25, .25, .36, stuff, tone)
        if i == n:
            break
        q = a + o * (i + 1)
        u, v = p + o * (.11 / each), q - o * (.11 / each)
        slab(u, v, -.03, .50, .14)
        slab(u, v, .72, .86, .15)
        long = float(np.linalg.norm(v - u))
        for k, half in ((0, 1), (.5, 2), (1, -1)) if fine else ((.5, 2),):  # what carries the handrail is cut as a cloud on a vase: what is left open between two of them has a round belly and a drawn mouth
            _cloud(R, base + u + (v - u) * k, (v - u) / long, side, half, min(long * .21, .30), stuff, tone, fine)


CLOUD = [(.46, 0), (.18, .06), (.42, .13), (.98, .19), (1.0, .225)]  # half of one: how far out at a height


def _cloud(R: _Round, foot, way, side, half, wide, stuff, tone, fine=True):
    """One support of a handrail; `half`: 1 or -1 only what lies that way from its middle, against a post"""
    y0, d = .497, side * .055
    for s in ((half,) if half != 2 else (1, -1)):
        q = [foot + way * s * wide * x + [0, y0 + h, 0] for x, h in CLOUD]
        m = [foot + [0, y0 + h, 0] for _, h in CLOUD]
        for f in (1, -1):
            for i in range(len(q) - 1):
                R.face([m[i] + d * f, q[i] + d * f, q[i + 1] + d * f, m[i + 1] + d * f], [(0, CLOUD[i][1]), (wide * CLOUD[i][0], CLOUD[i][1]), (wide * CLOUD[i + 1][0], CLOUD[i + 1][1]), (0, CLOUD[i + 1][1])], stuff, tone, 5.0, side * f)
        for i in (1, 2) if fine else ():
            R.face([q[i] - d, q[i] + d, q[i + 1] + d, q[i + 1] - d], [(0, 0), (.11, 0), (.11, .05), (0, .05)], stuff, tone, 5.0, way * s)


def _spout(R: _Round, r, t, y, stuff, tone):
    """A dragon's head under a post, for the rain to run out of: a neck that thickens, a brow with its horn laid back, a snout turned up over an open jaw, and the dark of its mouth"""
    R.box(r + .30, t, y - .01, .50, .20, .25, stuff, tone, skip="in", over=.04)
    R.box(r + .48, t, y + .20, .24, .27, .14, stuff, tone, skip="in under", over=-.10)
    R.box(r + .70, t, y + .11, .34, .19, .11, stuff, tone, skip="in", over=.05)
    R.box(r + .64, t, y - .03, .26, .16, .07, stuff, tone, skip="in top", over=.03)
    R.box(r + .64, t, y + .035, .22, .13, .08, K.PLASTER, "#3b362f", skip="in top under")


def altar(M, p: dict) -> tuple[float, float]:
    from .buildings import BLANK
    at = tuple(float(v) for v in p.get("at", (0, 0, 0)))
    R = _Round(M, at)
    stuff, tone = M.wear[BLANK][:2]
    stairs = [(math.radians(t), float(w)) for t, w in p.get("stairs", [])]
    rings = [(float(r), float(h)) for r, h in p["rings"]]
    y = 0.0
    for k, (r, h) in enumerate(rings):
        R.lip = R.at[1] + h * .97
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
                R.lip = R.at[1] + h + .86
                f = lambda v: ((r - .12) * math.sin(v), h, (r - .12) * math.cos(v))
                _rail(R, f(s), f(e), stuff, tone, each=9, fine=math.cos((s + e) / 2) > -.25)  # (round the back, where few come, with less)
                R.lip = R.at[1] + h * .97
                _spout(R, r, s, h * .78, stuff, tone)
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
                _relief(R, base + foot, base + head + [0, h, 0], a, up if up[1] > 0 else -up, half - .15, stuff, tone, k + 3 * round(t * 2), fine=math.cos(t) > .9)
                for x0, x1, lift, of, size in ((-half, half, .03, stuff, 5.0), (-half - .02, -half + .16, .17, stuff, 5.0), (half - .16, half + .02, .17, stuff, 5.0)):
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
                _rail(R, q0 + [0, h + .05, 0], q1 + [0, .12, 0], stuff, tone, fine=math.cos(t) > -.25)
        R.at = (R.at[0], R.at[1] + h, R.at[2])
    return at[0], at[2]


def _relief(R: _Round, foot, head, across, up, half, stuff, tone, which: int, fine=True) -> None:
    """The slab in the middle of a flight: a dragon that coils up through clouds, cut four fingers deep into one block of marble. On each flight another."""
    rng, long = np.random.default_rng(71 + which), float(np.linalg.norm(head - foot))
    up = up / np.linalg.norm(up)
    m = 30 if fine else 9
    n = max(12, min(96, round(m * long / (2 * half))))
    X, Y = np.meshgrid(np.linspace(-half, half, m), np.linspace(.08, long - .08, n))
    H = np.zeros_like(X)
    # its spine, from the tail below to the head above
    q = np.linspace(0, 1, 90)
    turns, start = rng.uniform(1.2, 1.5), rng.uniform(0, TAU)
    sx, sy = half * .56 * np.sin(q * turns * TAU + start) * (1 - .35 * q), long * (.10 + .72 * q)
    fat = half * np.interp(q, (0, .15, .6, .86, .9, 1), (.03, .12, .17, .13, .22, .16))
    d = np.hypot(X[..., None] - sx, Y[..., None] - sy) / fat
    near = d.min(-1)
    body = np.sqrt(np.clip(1 - near ** 2, 0, 1)) * .075
    for at in (.24, .40, .60, .76):  # legs with their claws spread
        i = int(at * 89)
        for s_, bend in ((1, .5), (-1, .9)):
            a = math.atan2(sy[min(i + 2, 89)] - sy[i], sx[min(i + 2, 89)] - sx[i]) + s_ * 1.3
            ex, ey = sx[i] + math.cos(a) * half * .42, sy[i] + math.sin(a) * half * .30 - .04 * bend
            for u in np.linspace(0, 1, 9):
                w = half * (.075 - .03 * u + (.05 if u > .9 else 0))
                body = np.maximum(body, .05 * np.sqrt(np.clip(1 - ((X - sx[i] - (ex - sx[i]) * u) ** 2 + (Y - sy[i] - (ey - sy[i]) * u) ** 2) / w ** 2, 0, 1)))
    # clouds in what is left, each a curl of its own size, turned its own way; and waves along the foot
    spots = []
    for _ in range(900):
        x, y, w = rng.uniform(-half, half), rng.uniform(.1, long - .1), half * rng.uniform(.16, .30)
        if all(math.hypot(x - a, y - b) > .86 * (w + c) for a, b, c in spots) and np.hypot(x - sx, y - sy).min() > w * .7 + half * .12:
            spots.append((x, y, w))
            turn, way = rng.uniform(0, TAU), rng.choice((-1, 1))
            dx, dy = X - x, Y - y
            far, ang = np.hypot(dx, dy * 1.15) / w, np.arctan2(dy, dx) * way
            H = np.maximum(H, np.clip(1.15 - far, 0, .5) * (.055 + .05 * np.sin(far * 8.5 - ang + turn)))
    H = np.maximum(H, np.where(Y < .10 * long, .03 + .022 * np.sin(np.hypot((X * 5.2 / half) % 2 - 1, Y / half * 2.5 - .1) * 11), 0))
    H = np.where(body > .012, body + .012, H * np.clip((near - 1.05) * 3, 0, 1))
    H *= np.clip(np.minimum(half - abs(X), np.minimum(Y - .06, long - .06 - Y)) / .05, 0, 1)
    way = (head - foot) / long
    P = foot + across * X[..., None] + way * Y[..., None] + up * (H[..., None] + .035)
    N = np.cross(np.gradient(P, axis=1), np.gradient(P, axis=0))
    N *= np.sign((N @ up).mean()) / np.linalg.norm(N, axis=2, keepdims=True)
    dirt = [f"#{round(int(tone[1:3], 16) * k):02x}{round(int(tone[3:5], 16) * k):02x}{round(int(tone[5:7], 16) * k * .97):02x}" for k in np.linspace(.58, 1.0, 12)]  # its hollows are black with dust
    C = np.clip(H / .055 * 11, 0, 11).astype(int)
    M, first = R.M, len(R.M.P)
    M.P += [tuple(map(float, v)) for v in P.reshape(-1, 3)]; M.N += [tuple(map(float, v)) for v in N.reshape(-1, 3)]; M.U += [(float(x), float(y)) for x, y in zip(X.ravel(), Y.ravel())]
    many = m * n
    M.S += [stuff] * many; M.C += [dirt[c] for c in C.ravel()]; M.G += [min(5.0, SLAB) if stuff == K.MARBLE else 5.0] * many; M.F += [M.water] * many; M.K += [R.kind] * many; M.R += [0] * many
    for i in range(n - 1):
        for j in range(m - 1):
            a, b, c, e = (first + i * m + j, first + i * m + j + 1, first + (i + 1) * m + j + 1, first + (i + 1) * m + j)
            flip = float(np.cross(P[i, j + 1] - P[i, j], P[i + 1, j] - P[i, j]) @ up) < 0
            M.T += [(a, c, b), (a, e, c)] if flip else [(a, b, c), (a, c, e)]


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
        # brackets: every cluster starts from one block and spreads like an open hand, three arms one over the other, each reaching farther out and wider than the one below. Between two of them
        # it is dark, with a red board at the foot; and the higher under the eave, the less light comes in
        m = n * (7 if i < 2 else 6)
        rise = under - beam
        reach = min((eave - drum) * .52, 1.7)
        pitch = TAU * drum / m
        shade = lambda tone, k: "#" + "".join(f"{round(int(tone[c:c + 2], 16) * k):02x}" for c in (1, 3, 5))
        R.turned([(drum + .02, beam), (drum + .02, beam + rise * .30)], 72, K.PLASTER, "#4a1d17", 5.0)
        R.turned([(drum + .02, beam + rise * .30), (drum + .02, under + .5)], 72, K.PLASTER, "#0f0e0e", 5.0)
        R.turned([(drum + .10, beam - .10), (drum + .30, beam - .08), (drum + .30, beam), (drum + .05, beam + .01)], 72, K.PLASTER, "#23483c", 5.0)  # the plank they stand on
        for k in range(m):
            t = TAU * (k + .5) / m
            one, other = ("#3a5a50", "#37476c") if k % 2 else ("#37476c", "#3a5a50")
            R.box(drum + .20, t, beam, .30, .26, rise * .16, K.PLASTER, other, skip="in under", over=.05)
            for s in range(3):
                y, out, high, dim = beam + rise * (.16 + .28 * s), drum + reach * (s + .75) / 3, rise * .28, (.80, .54, .32)[s]
                far, wide = out / drum * pitch, (.36, .60, .84)[s]
                if math.cos(t) < -.05:  # (round the back, where few come, with less)
                    R.box(out, t, y + high * .05, .14, far * wide * .9, high * .80, K.PLASTER, shade(other, dim), skip="in top", over=.03)
                    continue
                R.box((drum + out) / 2 + .08, t, y, out - drum + .20, .11, high * .58, K.PLASTER, shade(one, dim), skip="in top")  # the arm that reaches out
                R.box(out, t, y + high * .05, .11, far * wide * .70, high * .30, K.PLASTER, shade(other, dim), skip="in top")  # the arm along the wall, a boat: narrow below
                R.box(out, t, y + high * .35, .11, far * wide * .92, high * .22, K.PLASTER, shade(other, dim), skip="in top")
                R.box(out + .058, t, y + high * .35, .012, far * wide * .92, high * .07, K.PLASTER, shade("#8f9478", dim), skip="in side top under")  # a pale line drawn round each
                for x in (-.42, 0, .42):
                    R.box(out, t + x * wide * pitch / drum, y + high * .60, .17, .16, high * .40, K.PLASTER, shade(one, dim * .9), skip="in top", over=.03)
        # rafters in two rows, green, their ends red and gold
        m = round(TAU * eave / .42)
        for k in range(m):
            t = TAU * k / m
            c = lip - .02
            R.box(eave - .46, t, c - .10, .74, .15, .13, K.PLASTER, "#2f5344", skip="in top out")
            R.box(eave - .10, t, c - .10, .03, .16, .14, K.PLASTER, "#a5392a", skip="in top side under")
        R.turned([(eave - .12, lip - .005), (drum + reach * .9, under + .42)][::-1], 72, K.PLASTER, "#43190f", 5.0)
        for s, t in zip(np.linspace(0, TAU, 73), np.linspace(0, TAU, 73)[1:]):  # boards over the rafters, seen from below
            R.face([R.spot(eave - .02, s, lip + .045), R.spot(eave - .02, t, lip + .045), R.spot(drum, t, under + .62), R.spot(drum, s, under + .62)], [(0, 0), (1, 0), (1, 1), (0, 1)], K.PLASTER, "#43190f", 5.0, (0, -1, 0))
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
    for k in range(1, n) if math.cos(t) > -.3 else ():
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
            one, other = ((DEEP, JADE) if (i + j) % 2 else (JADE, DEEP))
            put(0, 0, 1, w - .9, .10, GILT)
            put(0, .05, .95, w - .98, .115, other)
            for s in (-1, 1):  # towards the posts: a band, then a square with a flower in it, and clouds
                put(s * w * .355, .05, .95, .05, .125, PALE); put(s * w * .305, .10, .90, w * .075, .125, GILT); put(s * w * .305, .14, .86, w * .066, .13, one)
                put(s * w * .305, .32, .68, w * .035, .14, GILT); put(s * w * .305, .42, .58, w * .015, .145, "#8c3324"); put(s * w * .262, .05, .95, .05, .125, PALE)
            put(0, .12, .88, w * .47, .125, GILT); put(0, .16, .84, w * .455, .13, PALE); put(0, .19, .81, w * .445, .135, one)
            # in the long field two dragons after a pearl, in leaf gold: a body that coils and thins towards the tail, a head, four legs
            if math.cos(t) > -.05:
                for s in (-1, 1):
                    q = np.linspace(0, 1, 15)
                    x, y = w * (.030 + .180 * q), h * (.50 + .105 * np.sin(q * 11.5 + (0 if s > 0 else 1.1)) * np.minimum(1, .45 + 2 * q) * (1 - .35 * q))
                    fat = h * np.interp(q, (0, .07, .14, .3, .7, 1), (.04, .085, .045, .05, .036, .008))
                    dx, dy = np.gradient(x), np.gradient(y)
                    l = np.hypot(dx, dy)
                    nx, ny = -dy / l * fat, dx / l * fat
                    at = lambda u, v: R.spot(r + .145, t + s * u / r, a + v)
                    look = (math.sin(t), 0, math.cos(t))
                    for k in range(14):
                        R.face([at(x[k] - nx[k], y[k] - ny[k]), at(x[k + 1] - nx[k + 1], y[k + 1] - ny[k + 1]), at(x[k + 1] + nx[k + 1], y[k + 1] + ny[k + 1]), at(x[k] + nx[k], y[k] + ny[k])], [(0, 0), (.1, 0), (.1, .1), (0, .1)], K.PLASTER, LEAF_GOLD, 5.0, look)
                    for k, up in ((4, 1), (6, -1), (10, 1), (12, -1)):
                        u, v = x[k], y[k] + up * fat[k] * .7
                        R.face([at(u - .035 * h, v), at(u + .035 * h, v), at(u + .13 * h, v + up * .115 * h), at(u + .05 * h, v + up * .125 * h)], [(0, 0), (.1, 0), (.1, .1), (0, .1)], K.PLASTER, LEAF_GOLD, 5.0, look)
                put(0, .46, .54, .08 * h, .15, "#a5392a")
            for k in range(14) if math.cos(t) > -.3 else ():  # and along the lower edge a row of beads
                put(w * .82 * ((k + .5) / 14 - .5), .0, .035, w * .025, .12, PALE)
            q = t + each / 2
            c = _Round(R.M, R.spot(r - .05, q, a - (.02 if j or not two else 0)))
            c.turned([(.42, 0), (.42, h * .3)], 10, K.PLASTER, JADE, 5.0); c.turned([(.43, h * .3), (.43, h * .7)], 10, K.PLASTER, GILT, 5.0); c.turned([(.435, h * .36), (.435, h * .64)], 10, K.PLASTER, "#8c3324" if j else DEEP, 5.0); c.turned([(.42, h * .7), (.42, h)], 10, K.PLASTER, DEEP, 5.0)
