"""Stepped temple pyramids of Mexico and Guatemala: Chichen Itza, Teotihuacan, Tikal, Uxmal, El Tajin. A word of a place file (things.py).

They are terraces, one on the other, each with sunk panels in its face, and straight stairs that climb over all of them between two sloping rails. The temple on top is no two
places' alike and is told in blocks and walls. What was rebuilt stands sharp, and what was not is a slope of loose steps: `ruined` says of each side how far gone it is.
"""

from __future__ import annotations


import numpy as np

from .pyramid import into
from .slot import _shade

SIDES = {"front": (0, 1), "right": (1, 0), "back": (0, -1), "left": (-1, 0)}


def words(number, several, among, colour, size) -> dict:
    from .earth import No

    def shares(v):
        if not isinstance(v, dict) or not v or set(v) - set(SIDES):
            raise No("is a number from 0 to 1 for each of front, right, back and left")
        return {k: number(0, 1)(q) for k, q in v.items()}

    def stairs(v):
        may = {"sides": lambda q: [among(*SIDES)(s) for s in q] if isinstance(q, list) and 1 <= len(q) <= 4 else among(*SIDES)(q), "wide": size(60), "rail": number(0, 6), "out": number(0, 40), "step": number(.15, .6), "heads": lambda q: [among(*SIDES)(s) for s in q] if isinstance(q, list) else among(*SIDES)(q)}
        if not isinstance(v, dict) or not {"sides", "wide"} <= set(v) or set(v) - set(may):
            raise No('is {"sides": ["front", ...], "wide": metres, and if you like "rail" how wide its sloping rails are, "out" how far its foot stands before the lowest terrace, "step", '
                     'and "heads": the sides whose rails end below in a serpent\'s head}')
        return {k: may[k](q) for k, q in v.items()}
    return {"teocalli": ({"size": several(size(300), size(300)), "tall": size(120), "top": several(size(200), size(200)), "tiers": number(1, 20, True)},
                         {"at": several(number(-400, 400), number(-60, 850), number(-400, 400)), "batter": number(0, .8), "panels": number(0, 40, True), "band": number(0, .8), "stairs": stairs, "ruined": shares, "which": number(0, 99, True)})}


def build(M, p: dict) -> tuple[float, float]:
    """Into the kit, in the axes of the thing; and the spot a `turn` goes round."""
    from .buildings import BLANK
    tone, size = M.wear[BLANK][1], float(p.get("stones", .36))
    rng = np.random.default_rng(7000 + int(p.get("which", 0)))
    at = [float(v) for v in p.get("at", (0, 0, 0))]
    (W, D), (tw, td), tall, n = map(float, p["size"]), map(float, p["top"]), float(p["tall"]), int(p["tiers"])
    batter, count, band = float(p.get("batter", .16)), int(p.get("panels", 0)), float(p.get("band", .3))
    gone, s = p.get("ruined", {}), p.get("stairs") or {}
    P, N, U, C, G, F, T = [], [], [], [], [], [], []
    dark, light = (_shade(tone, k) for k in (.32, 1.18))

    def quad(q, uv, tone=tone):
        k = len(P)
        m = np.cross(np.subtract(q[1], q[0]), np.subtract(q[2], q[0]))
        m = m / max(float(np.linalg.norm(m)), 1e-9)
        P.extend(q); N.extend([tuple(m)] * 4); U.extend(uv); C.extend([tone] * 4); G.extend([size] * 4); F.extend([at[1]] * 4)
        T.extend([(k, k + 1, k + 2), (k, k + 2, k + 3)])
    h = tall / n
    sides = [s["sides"]] if isinstance(s.get("sides"), str) else s.get("sides", [])
    wide, rail, out = float(s.get("wide", 0)), float(s.get("rail", 0)), float(s.get("out", 0))
    for name, (dx, dz) in SIDES.items():
        far = dz != 0
        ruin = float(gone.get(name, 0))
        a = (dz, -dx)  # to the right as one looks at this side
        half = lambda i, w0=(W if far else D) / 2, w1=(tw if far else td) / 2: w0 + (w1 + (w0 - w1) / n - w0) * i / max(n - 1, 1) if n > 1 else w0
        deep = lambda i, w0=(D if far else W) / 2, w1=(td if far else tw) / 2: w0 + (w1 + (w0 - w1) / n - w0) * i / max(n - 1, 1) if n > 1 else w0
        pt = lambda u, y, d: (at[0] + a[0] * u + dx * d, at[1] + y, at[2] + a[1] * u + dz * d)
        def face(u0, u1, y0, y1, d0, d1, e0=0.0, e1=0.0, tone=tone):
            """A stretch of wall from u0 to u1, its foot d0 and its top d1 from the middle; e0 and e1: how much less far its top reaches to either side"""
            quad([pt(u0, y0, d0), pt(u1, y0, d0), pt(u1 - e1, y1, d1), pt(u0 + e0, y1, d1)], [(u0, y0), (u1, y0), (u1 - e1, y1), (u0 + e0, y1)], tone)
        for i in range(n):
            y, w, d = i * h, half(i), deep(i)
            d2 = deep(i + 1) if i < n - 1 else (td if far else tw) / 2 - .5
            lean = batter * h
            if ruin > .15:  # what fell was left as it lay: short lengths of wall, each worn back by its own measure, with the fill showing
                m = max(3, round(2 * w / 2.6))
                cut = np.linspace(-w, w, m + 1)
                loss = np.clip(rng.normal(.35, .3, m), 0, 1.1) * ruin * min(h, 2)
                low = np.clip(rng.normal(.25, .25, m), 0, .85) * ruin * h
                loss[[0, -1]] = low[[0, -1]] = 0
                deepest = float(loss.max()) + .05
                face(-w + deepest, w - deepest, y - .3, y + h - .02, d - deepest, d - lean - deepest, lean, lean)  # the fill
                for q in range(m):
                    face(cut[q], cut[q + 1], y - .3, y + h - low[q], d - loss[q] * .3, d - lean - loss[q], lean if q == 0 else 0, lean if q == m - 1 else 0)
                    u0, u1 = (float(np.clip(v, lean - w, w - lean)) for v in cut[q:q + 2])
                    quad([pt(u0, y + h - low[q], d - lean - loss[q]), pt(u1, y + h - low[q], d - lean - loss[q]), pt(u1, y + h, d2 - .4), pt(u0, y + h, d2 - .4)], [(cut[q], 0), (cut[q + 1], 0), (cut[q + 1], 1), (cut[q], 1)])
                continue
            if not count:
                m = max(1, round(2 * w / 6))
                cut = np.linspace(-w, w, m + 1)
                slip = np.r_[0, rng.normal(0, .02, m - 1), 0]
                for q in range(m):
                    face(cut[q], cut[q + 1], y - .3 * (i == 0), y + h, d + slip[q], d - lean, lean if q == 0 else 0, lean if q == m - 1 else 0)
            else:
                # the wall itself lies back; a band along its foot, one along its top and short piers between stand out from it, and leave the panels sunk
                sunk, hi, lo = min(.28, .12 * h), h * band * .8, h * band
                on = lambda t: d - lean * t / h
                tuck = lambda t: lean * t / h
                face(-w, w, y - .3 * (i == 0), y + lo, on(0), on(lo), tuck(lo), tuck(lo))
                w1, w2 = w - tuck(lo), w - tuck(h - hi)
                quad([pt(-w1, y + lo, on(lo)), pt(w1, y + lo, on(lo)), pt(w1 - sunk, y + lo, on(lo) - sunk), pt(-w1 + sunk, y + lo, on(lo) - sunk)], [(-w1, 0), (w1, 0), (w1, sunk), (-w1, sunk)])
                face(-w1 + sunk, w1 - sunk, y + lo, y + h - hi, on(lo) - sunk, on(h - hi) - sunk, tuck(h - hi) - tuck(lo), tuck(h - hi) - tuck(lo))
                face(-w2, w2, y + h - hi, y + h, on(h - hi) + .05, on(h) + .05, tuck(hi), tuck(hi))
                quad([pt(w2, y + h - hi, on(h - hi) + .05), pt(-w2, y + h - hi, on(h - hi) + .05), pt(-w2, y + h - hi, on(h - hi) - sunk), pt(w2, y + h - hi, on(h - hi) - sunk)], [(w2, 0), (-w2, 0), (-w2, sunk), (w2, sunk)])
                k = max(2, round(count * (1 - .55 * i / max(n - 1, 1))))  # fewer and narrower the higher up, which makes it look taller than it is
                pier = 2 * w1 / k * .32
                for c in np.linspace(-w1 + pier / 2, w1 - pier / 2, k + 1):
                    b0, b1 = c - pier / 2, c + pier / 2
                    first_, last_ = b0 < -w1 + .01, b1 > w1 - .01  # the two at the corners lean in with them
                    face(b0, b1, y + lo, y + h - hi, on(lo), on(h - hi), (w1 - w2) * first_, (w1 - w2) * last_)
                    for u, flip in [(b0, False)] * (not first_) + [(b1, True)] * (not last_):
                        q = [pt(u, y + lo, on(lo) - sunk), pt(u, y + lo, on(lo)), pt(u, y + h - hi, on(h - hi)), pt(u, y + h - hi, on(h - hi) - sunk)]
                        quad(q[::-1] if flip else q, [(0, lo), (sunk, lo), (sunk, h - hi), (0, h - hi)])
            wt = w - lean  # the walk along its top
            quad([pt(-wt, y + h, d - lean + (.05 if count else 0)), pt(wt, y + h, d - lean + (.05 if count else 0)), pt(wt - lean, y + h, d2 - .4), pt(-wt + lean, y + h, d2 - .4)], [(-wt, 0), (wt, 0), (wt, 1), (-wt, 1)])
        if name in sides:
            first, last = deep(0) + out, deep(n - 1) - batter * h - .02
            m = max(2, round(tall / float(s.get("step", .27))))
            r, g = tall / m, (first - last) / m
            worn = rng.normal(0, .012 + .05 * ruin, (m, 2)).clip(-.12, .12)
            for i in range(m):
                y, d = i * r, first - i * g
                top, lip = y + r + worn[i, 0], min(.05, r * .2)
                face(-wide / 2, wide / 2, y - (.3 if i == 0 else .05), top - 2 * lip, d + worn[i, 1] - .02, d - .03)
                face(-wide / 2, wide / 2, top - 2 * lip, top - lip, d - .03, d - .03, tone=dark)  # the shade under the worn lip of each step, by which one counts them from far off
                face(-wide / 2, wide / 2, top - lip, top, d + worn[i, 1], d - .02, tone=light)
                quad([pt(-wide / 2, y + r + worn[i, 0], d - .02), pt(wide / 2, y + r + worn[i, 0], d - .02), pt(wide / 2, y + r, d - g - .06), pt(-wide / 2, y + r, d - g - .06)], [(-wide / 2, 0), (wide / 2, 0), (wide / 2, g), (-wide / 2, g)])
            for e in (-1, 1):  # its flanks, and the rails on them
                u0, u1 = e * wide / 2, e * (wide / 2 + rail)
                lift = .42 if rail else .02
                q = [pt(u1, -.3, first + .2), pt(u1, -.3, last), pt(u1, tall + lift, last), pt(u1, lift, first + .2)]
                quad(q if e > 0 else q[::-1], [(0, 0), (first - last, 0), (first - last, tall), (0, lift)] if e > 0 else [(0, lift), (first - last, tall), (first - last, 0), (0, 0)])
                if rail:
                    lo_, hi_ = min(u0, u1), max(u0, u1)
                    k = 12
                    for j in range(k):
                        t0, t1 = j / k, (j + 1) / k
                        f = lambda t: (tall * t + lift, first + .2 + (last - first - .2) * t)
                        (y0, d0), (y1, d1) = f(t0), f(t1)
                        quad([pt(lo_, y0, d0), pt(hi_, y0, d0), pt(hi_, y1, d1), pt(lo_, y1, d1)], [(lo_, y0), (hi_, y0), (hi_, y1), (lo_, y1)])
                    face(lo_, hi_, -.3, lift, first + .2, first + .2)
                    q = [pt(u0, 0, first + .2), pt(u0, 0, last), pt(u0, tall + lift, last), pt(u0, lift, first + .2)]
                    quad(q[::-1] if e > 0 else q, [(0, 0), (1, 0), (1, 1), (0, 1)])
                    if name in s.get("heads", ()):
                        _serpent(quad, pt, (u0 + u1) / 2, first + .2, max(rail * .62, .5))
    y = tall - .01
    b, c = tw / 2, td / 2
    quad([(at[0] - b, at[1] + y, at[2] + c), (at[0] + b, at[1] + y, at[2] + c), (at[0] + b, at[1] + y, at[2] - c), (at[0] - b, at[1] + y, at[2] - c)], [(0, 0), (tw, 0), (tw, td), (0, td)])
    into(M, P, N, U, C, G, F, T)
    return at[0], at[2]


def _serpent(quad, pt, u, d, r) -> None:
    """The head of a feathered serpent at the foot of a rail: a flat snout, its jaws wide open and the tongue out between them."""
    def loft(rings):
        for (d0, y0, a0, b0), (d1, y1, a1, b1) in zip(rings, rings[1:]):
            c0 = [(-a0, y0 - b0), (a0, y0 - b0), (a0 * .85, y0 + b0), (-a0 * .85, y0 + b0)]
            c1 = [(-a1, y1 - b1), (a1, y1 - b1), (a1 * .85, y1 + b1), (-a1 * .85, y1 + b1)]
            for i in range(4):
                j = (i + 1) % 4
                q = [pt(u + c0[i][0], c0[i][1], d0), pt(u + c1[i][0], c1[i][1], d1), pt(u + c1[j][0], c1[j][1], d1), pt(u + c0[j][0], c0[j][1], d0)]
                quad(q, [(d0, 0), (d1, 0), (d1, 1), (d0, 1)])
        e0, y0, a, b = rings[-1]
        quad([pt(u - a, y0 - b, e0), pt(u + a, y0 - b, e0), pt(u + a * .85, y0 + b, e0), pt(u - a * .85, y0 + b, e0)], [(0, 0), (1, 0), (1, 1), (0, 1)])
    k = r / .62
    loft([(d - .2, .95 * k, .62 * k, .55 * k), (d + .5 * k, 1.05 * k, .66 * k, .50 * k), (d + 1.1 * k, 1.10 * k, .60 * k, .34 * k), (d + 1.7 * k, 1.22 * k, .50 * k, .26 * k), (d + 1.95 * k, 1.42 * k, .36 * k, .14 * k)])  # the upper jaw, its snout turned up
    loft([(d - .2, .28 * k, .60 * k, .34 * k), (d + .8 * k, .26 * k, .58 * k, .28 * k), (d + 1.6 * k, .24 * k, .48 * k, .20 * k), (d + 1.85 * k, .24 * k, .38 * k, .12 * k)])
    loft([(d + .4 * k, .60 * k, .22 * k, .08 * k), (d + 1.9 * k, .56 * k, .18 * k, .06 * k), (d + 2.3 * k, .40 * k, .16 * k, .05 * k)])
