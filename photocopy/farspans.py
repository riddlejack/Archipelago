"""The great bridges on the horizon. San Francisco is known by its Golden Gate from every hill, five kilometres off and outside the streets a world
is built of. farspans.json (written by tools/horizon/bridges.py) has where the long bridges of the world stand, how high and how far they span; here each one within
sight is drawn as one sees it from there: towers, great cables, hangers, stays, arch and deck, in some hundred members that the page draws no thinner than a
pixel. What a world has near by is built by bridges.py and is left to it."""

from __future__ import annotations

import json
import math
from functools import lru_cache
from pathlib import Path

import numpy as np
import shapely

from . import geo
from . import kit as K
from .buildings import ACCENT, BLANK, TRIM

REACH = 16_000  # metres from the middle of a world
GREY, PALE, STONE = "#969da0", "#c3c1ba", "#a8a296"
PAINT = {"Golden Gate Bridge": "#a03a2a", "25 de Abril Bridge": "#b0412c", "Sydney Harbour Bridge": "#6f7679"}


@lru_cache(maxsize=1)
def table() -> list:
    return json.loads(Path(__file__).with_suffix(".json").read_text())


def seen(lat: float, lon: float, reach: float = REACH) -> list:
    """Those with a tower within reach. A bridge is a mark as far off as eighty times its height."""
    k = 111320 * math.cos(math.radians(lat))
    far = lambda p: math.hypot((p[0] - lat) * 110950, (p[1] - lon) * k)
    return [r for r in table() if min(map(far, r[2])) < min(reach, 80 * r[4])]


class Line:
    """The way a bridge runs: metres along it from its first tower, and to the right."""

    def __init__(self, a, b):
        self.a = np.asarray(a, float)
        d = np.asarray(b, float) - self.a
        self.long = float(np.linalg.norm(d))
        self.d = d / self.long
        self.n = np.array([-self.d[1], self.d[0]])

    def __call__(self, s, v, y):
        p = self.a + self.d * s + self.n * v
        return float(p[0]), float(y), float(p[1])


def draw(M: K.Kit, name: str, kind: str, S: list[float], ends, at: Line, top: float, deck: float, wide: float, water, ground) -> None:
    """`S`: where its towers stand along it. `top` and `deck` count from the water, `water` and `ground` say how high that and the land lie at a spot along it."""
    lo, hi = ends
    half = wide / 2
    span = max(np.diff(S))
    y = lambda s, h: water(s) + h
    deep = float(np.clip(span / 150, 2.5, 8.5)) if kind in ("hung", "cantilever") else float(np.clip(span / 220, 2, 4))
    cuts = np.unique(np.r_[np.linspace(lo, hi, max(4, round((hi - lo) / 120)) + 1), S])
    rise = lambda s: deck - (min(12.0, .2 * deck) * (max(0, S[0] - s, s - S[-1]) / max(S[0] - lo, hi - S[-1], 1)) if s < S[0] or s > S[-1] else 0)  # it comes down a little towards its ends
    for p, q in zip(cuts, cuts[1:]):
        M.bar(at(p, 0, y(p, rise(p)) - .6), at(q, 0, y(q, rise(q)) - .6), 1.2 if kind != "stayed" else deep, wide, K.BOX, TRIM if kind == "stayed" else ACCENT, up=(at.n[0], 0, at.n[1]))
        if kind != "stayed":
            for e in (-1, 1):  # the trusses that stiffen it
                M.bar(at(p, e * half, y(p, rise(p)) - deep / 2), at(q, e * half, y(q, rise(q)) - deep / 2), 1.0, deep, K.LACED, ACCENT, up=(0, 1, 0))
    for s in [*np.arange(S[0] - 1.02 * _side(S, lo, kind), lo, -70), *np.arange(S[-1] + 1.02 * _side([-q for q in S[::-1]], -hi, kind), hi, 70)]:  # and the piers under the way up to it
        g = max(ground(s), water(s) - 2)
        if y(s, rise(s)) - deep - g > 6:
            M.bar(at(s, 0, g - 1), at(s, 0, y(s, rise(s)) - deep), 3.0, .8 * wide, K.BOX, BLANK, up=(at.n[0], 0, at.n[1]))
    {"hung": _hung, "stayed": _stayed, "arch": _arch, "cantilever": _cantilever}[kind](M, name, S, (lo, hi), at, top, deck, half, y, rise, ground, water, deep)


def _side(S, lo, kind) -> float:
    """How far from its outermost tower a bridge carries itself."""
    main = S[1] - S[0]
    return {"hung": min(S[0] - lo, .36 * main), "stayed": min(S[0] - lo, .45 * main), "arch": 0.0, "cantilever": min(S[0] - lo, .42 * main)}[kind]


def _tower(M, at, s, foot, top, deck, half, big, style, kind=ACCENT):
    """Two legs that taper by steps, tied by struts; under the road and, where it is braced, over it, crosses."""
    leg = float(np.clip(big / 21, 2.2, 11))
    out = half + (.12 if style == "deco" else .3) * leg
    levels = [foot, deck - 4, deck + (top - deck) * .30, deck + (top - deck) * .56, deck + (top - deck) * .785, top]
    for i, (a, b) in enumerate(zip(levels, levels[1:])):
        f = 1.16 - .13 * i
        for e in (-1, 1):
            M.bar(at(s, e * out, a), at(s, e * out, b), leg * .62 * f, leg * f, K.BOX, kind, up=(at.d[0], 0, at.d[1]))
        if i:
            M.bar(at(s, -out, b - leg * .55), at(s, out, b - leg * .55), leg * .6, leg * (1.45 if style == "deco" else .9), K.BOX, kind, up=(0, 1, 0))
        if style == "cross" and i != 1 or i == 0:
            for e in (-1, 1):
                M.bar(at(s, -e * out, a), at(s, e * out, b - leg * .5), leg * .4, leg * .45, K.LACED if i else K.BOX, kind)
    M.bar(at(s, -out - leg, foot + 1), at(s, out + leg, foot + 1), leg * 2.4, min(12.0, leg * 1.8), K.BOX, BLANK, up=(0, 1, 0))
    return out


def _hung(M, name, S, ends, at, top, deck, half, y, rise, ground, water, deep):
    main = max(np.diff(S))
    style = "deco" if "Golden Gate" in name else "cross" if top - deck > 1.9 * deck else "plain"
    for s in S:
        out = _tower(M, at, s, max(ground(s), water(s)) - 1, y(s, top), y(s, rise(s)), half, top - deck, style)
    r = float(np.clip(main / 2900, .2, .6))
    left, right = _side(S, ends[0], "hung"), _side([-q for q in S[::-1]], -ends[1], "hung")
    spans = [(S[0] - left, S[0], 0), *((a, b, 1) for a, b in zip(S, S[1:])), (S[-1], S[-1] + right, 2)]
    if "Willie L. Brown" in name and len(S) == 4:  # San Francisco's to Oakland is two bridges end to end, tied to one great block of concrete in the bay
        m = (S[1] + S[2]) / 2
        spans[2:3] = [(S[1], m, 2), (m, S[2], 0)]
        M.bar(at(m, 0, water(m) - 1), at(m, 0, y(m, rise(m)) + 1), 28, 2 * out, K.BOX, BLANK, up=(at.n[0], 0, at.n[1]))
    for a, b, k in spans:
        n = 24 if k == 1 else 8
        s = np.linspace(a, b, n + 1)
        u = (s - a) / max(b - a, 1)
        ya, yb = (y(a, rise(a)) + 1 if k == 0 else y(a, top)), (y(b, rise(b)) + 1 if k == 2 else y(b, top))
        sag = (top - deck - 3.5) if k == 1 else (top - deck) * (abs(b - a) / main) ** 2
        c = ya * (1 - u) + yb * u - 4 * sag * u * (1 - u)
        for e in (-1, 1):
            P = [at(q, e * out, h) for q, h in zip(s, c)]
            for p, q in zip(P, P[1:]):
                M.bar(p, q, 2 * r, sort=K.CABLE, kind=TRIM)
            t = np.arange(a + 15, b - 10, 15.0 if main < 900 else 22.0)
            for q, h in zip(t, np.interp(t, s, c)):
                if h - y(q, rise(q)) > 2:
                    M.bar(at(q, e * out, y(q, rise(q))), at(q, e * out, h), .13, sort=K.ROPE, kind=TRIM)


def _stayed(M, name, S, ends, at, top, deck, half, y, rise, ground, water, deep):
    leg = float(np.clip((top - deck) / 24, 2, 8))
    for i, s in enumerate(S):
        foot, head, road = max(ground(s), water(s)) - 1, y(s, top), y(s, rise(s))
        knee = road + (head - road) * .62
        for e in (-1, 1):
            M.bar(at(s, e * (half * .75 + leg * .5), foot), at(s, e * (half + leg * .5), road), leg, leg * 1.2, K.BOX, BLANK, up=(at.d[0], 0, at.d[1]))
            M.bar(at(s, e * (half + leg * .5), road), at(s, e * leg * .4, knee), leg * .85, leg * 1.1, K.BOX, BLANK, up=(at.d[0], 0, at.d[1]))
        M.bar(at(s, 0, knee - leg), at(s, 0, head), leg * 1.5, leg * 1.2, K.BOX, BLANK, up=(at.d[0], 0, at.d[1]))
        M.bar(at(s, -half - leg * .5, road - deep - leg * .5), at(s, half + leg * .5, road - deep - leg * .5), leg, leg, K.BOX, BLANK)
        for way in (-1, 1):
            n_ = S[i + way] if 0 <= i + way < len(S) else None
            far = abs(n_ - s) * .49 if n_ is not None else min(abs((ends[0] if way < 0 else ends[1]) - s) * .97, .5 * max(np.diff(S)))
            n = int(np.clip(far / 16, 5, 16))
            for j in range(1, n + 1):
                q = s + way * far * j / n
                for e in (-1, 1):
                    M.bar(at(q, e * half * .94, y(q, rise(q))), at(s, e * .5, knee + (head - knee) * (.12 + .8 * j / n)), .22, sort=K.ROPE, kind=TRIM)


def _arch(M, name, S, ends, at, top, deck, half, y, rise, ground, water, deep):
    a, b = S[0], S[-1]
    spring, n = min(12.0, .3 * deck), 28
    s = np.linspace(a, b, n + 1)
    u = 2 * (s - a) / (b - a) - 1
    thick = float(np.clip((b - a) / 28, 6, 18))
    low = np.array([y(q, spring + (top - thick - spring) * (1 - v * v)) for q, v in zip(s, u)])
    high = np.array([y(q, spring + thick * 3.0 + (top - spring - thick * 3.0) * (1 - abs(v) ** 2.2)) for q, v in zip(s, u)])
    for e in (-1, 1):
        for i in range(n):
            for h, w in ((low, 1.0), (high, 1.0)):
                M.bar(at(s[i], e * half, h[i]), at(s[i + 1], e * half, h[i + 1]), 2.2 * w, 2.4 * w, K.BOX, ACCENT, up=(0, 1, 0))
            M.bar(at(s[i], e * half, low[i]), at(s[i], e * half, high[i]), 1.0, 1.2, K.LACED, ACCENT)
            p, q = ((low[i], high[i + 1]) if i < n // 2 else (high[i], low[i + 1]))
            M.bar(at(s[i], e * half, p), at(s[i + 1], e * half, q), .9, 1.0, K.LACED, ACCENT)
            road = y(s[i], rise(s[i]))
            if low[i] - road > 2:
                M.bar(at(s[i], e * half, road), at(s[i], e * half, low[i]), .5, .6, K.LACED, ACCENT)
            elif road - high[i] > 2:
                M.bar(at(s[i], e * half, high[i]), at(s[i], e * half, road), .9, 1.0, K.LACED, ACCENT)
    for i in range(n + 1):
        if abs(low[i] - y(s[i], rise(s[i]))) > 7:
            M.bar(at(s[i], -half, high[i]), at(s[i], half, high[i]), .9, 1.1, K.LACED, ACCENT)
            if i < n:
                M.bar(at(s[i], -half, high[i]), at(s[i + 1], half, high[i + 1]), .7, .8, K.LACED, ACCENT)
    if "Sydney" in name:  # its four pylons of granite, two to a bank
        for q, w in ((a, -1), (b, 1)):
            for e in (-1, 1):
                M.bar(at(q + w * 12, e * (half + 3), max(ground(q), water(q)) - 2), at(q + w * 12, e * (half + 3), y(q, 89)), 11, 15, K.BOX, BLANK, up=(at.d[0], 0, at.d[1]))


def _cantilever(M, name, S, ends, at, top, deck, half, y, rise, ground, water, deep):
    """High over its piers, low between them."""
    main = max(np.diff(S))
    knots = [(S[0] - _side(S, ends[0], "cantilever"), 0.0)]
    for i, q in enumerate(S):
        knots += [(q, 1.0)] + ([((q + S[i + 1]) / 2, .25)] if i + 1 < len(S) else [])
    knots.append((S[-1] + _side([-q for q in S[::-1]], -ends[1], "cantilever"), 0.0))
    X, H = np.array(knots).T
    s = np.unique(np.r_[np.linspace(X[0], X[-1], max(16, 2 * round((X[-1] - X[0]) / main * 9)) + 1), X])
    h = np.interp(s, X, H) ** 1.35
    up = np.array([y(q, rise(q) + 2 + (top - deck - 2) * v) for q, v in zip(s, h)])
    lo = np.array([y(q, rise(q)) - deep * .7 for q in s])
    for e in (-1, 1):
        for i in range(len(s) - 1):
            M.bar(at(s[i], e * half, up[i]), at(s[i + 1], e * half, up[i + 1]), 1.5, 1.7, K.BOX, ACCENT, up=(0, 1, 0))
            M.bar(at(s[i], e * half, lo[i]), at(s[i], e * half, up[i]), .9, 1.0, K.LACED, ACCENT)
            M.bar(at(s[i], e * half, lo[i] if i % 2 else up[i]), at(s[i + 1], e * half, up[i + 1] if i % 2 else lo[i + 1]), .9, 1.0, K.LACED, ACCENT)
    for q in S:
        for e in (-1, 1):
            M.bar(at(q, e * half, max(ground(q), water(q)) - 1), at(q, e * half, y(q, rise(q)) - deep), 6, 6, K.BOX, BLANK)
            M.bar(at(q, e * half, y(q, rise(q)) - deep), at(q, e * half, y(q, top)), 2.4, 2.6, K.BOX, ACCENT)


def lines(w) -> list:
    """Where on the plan those within sight run, from end to end."""
    return [shapely.LineString(np.stack(w.frame.xz(np.array([p[0] for p in (e[0], *t, e[-1])]), np.array([p[1] for p in (e[0], *t, e[-1])])), 1)) for _, _, t, e, *_ in seen(w.frame.lat, w.frame.lon)]


def stand(w, out: K.Kit) -> list[str]:
    """Put those within sight on the horizon, among what carries the bridges near by. Their names."""
    names, here = [], [(b, shapely.LineString(b.c)) for b in w.data.get("bridges") or [] if b.length > 150]
    told = [str(t.get("thing", "")).lower() for t in w.data.get("touches") or []]
    for name, kind, towers, ends, top, deck, wide, paint in seen(w.frame.lat, w.frame.lon):
        P = np.stack(w.frame.xz(np.array([p[0] for p in towers + ends]), np.array([p[1] for p in towers + ends])), 1).astype(float)
        at = Line(P[0], P[len(towers) - 1])
        S = [float((p - at.a) @ at.d) for p in P[:len(towers)]]
        lo, hi = sorted(float((p - at.a) @ at.d) for p in P[len(towers):])
        whole = shapely.LineString([at.a + at.d * lo, at.a + at.d * hi])
        if any(name.lower() in t for t in told) or any(whole.buffer(45).intersection(g).length > .5 * at.long for _, g in here):
            continue  # it stands here for whoever walks over it
        sea = -w.origin_elevation

        def ground(s, v=0.0):
            x, z = at.a + at.d * s + at.n * v
            return float(w.height(x, z)[0])
        # the water lies as low as anything between the towers, and never under the sea
        q = np.linspace(S[0], S[-1], 25)
        bed = min(ground(s) + geo.drop(float((at.a + at.d * s) @ (at.a + at.d * s))) for s in q)
        level = max(bed, sea)
        water = lambda s: level - geo.drop(float((at.a + at.d * s) @ (at.a + at.d * s)))
        colour = PAINT.get(name) or paint or (PALE if kind == "stayed" else GREY)
        M = K.Kit({BLANK: (K.CONCRETE, STONE if kind != "stayed" else PALE, 0), ACCENT: (K.METAL, colour, 0), TRIM: (K.METAL, colour if kind != "stayed" else PALE, 0)})
        draw(M, name, kind, S, (lo, hi), at, top, deck, wide, water, ground)
        out.join(M)
        names.append(name)
    return names
