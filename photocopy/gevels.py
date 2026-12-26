"""The street gables of the Low Countries and the Hanse: the front wall goes up past the roof behind it and ends in steps, in a neck between two
carved wings, in the curve of a bell, or in a plain slope with a spout at its tip. Over the attic a beam still carries the hook that everything
too large for the stairs was hoisted by.

Nothing here needs the map to know more than that a house is old and which way its ridge runs: which gable it has goes by its region's habit and
by chance, always the same for the same house."""
from __future__ import annotations

import math

import numpy as np

from . import guilds

THICK = .32  # how deep the wall is that stands before the roof
STONE = .11  # the coping on it

# how many of a family's street gables are built up, and what they end in
HABITS = {
    "canal house": (.95, {"neck": 4, "bell": 3.5, "spout": 2, "step": 1.5}),
    "dutch town house": (.92, {"step": 3, "neck": 2.5, "spout": 2.5, "bell": 2}),
    "flemish house": (.85, {"step": 5, "spout": 2, "bell": 1.5, "neck": .5}),
    "town of the middle": (.30, {"bell": 3, "spout": 2, "step": 2}),
}


def wanted(j, ts, ys, L: float, front: bool, rng) -> str:
    """What the gable of this wall ends in; nothing where the wall has none, or the house none of these."""
    told = j.tags.get("told") or {}
    habit, asked = HABITS.get(j.family.name), told.get("gable")
    if not (habit or asked or j.tags.get("guild")) or asked == "plain" or not front or not j.near or j.plan or j.min_height or not 3.2 <= L <= 12 or not 3 <= len(ts) <= 5 or j.height > 27 or told.get("kept"):
        return ""
    top = int(np.argmax(ys))
    if not .3 < ts[top] < .7 or ys[top] - max(ys[0], ys[-1]) < 1.3 or abs(ys[0] - ys[-1]) > 1.0:
        return ""
    if asked:
        return asked
    if j.tags.get("guild"):
        return guilds.gable(j.tags["guild"], L)
    if rng.random() > habit[0]:
        return ""
    names, w = zip(*habit[1].items())
    kind = str(rng.choice(names, p=np.array(w) / sum(w)))
    return "step" if L > {"neck": 8.5, "bell": 7.5}.get(kind, 99) else kind  # (a bell five windows wide is a barn's)


def side(kind: str, H: float, e: float, r: float) -> list[tuple[float, float]]:
    """One half of the outline, (metres from the house's edge, height), from the edge to the middle. H: half its width; e, r: eave and ridge."""
    h = r - e
    if kind == "step":
        n = int(np.clip(round(h / .75), 3, 7))
        w, out = min(.55, .3 * H), [(0.0, e)]  # half the width of the top one
        for k in range(n):
            s0, s1, y = (H - w) * k / n, (H - w) * (k + 1) / n, e + (h + .25) * (k + 1) / n
            out += [(s0, y), (s1, y)]
        return [*out, (H - w, r + .85), (H, r + .85)]
    if kind == "neck":
        w = float(np.clip(.44 * H, .95, 1.7))
        s = H - w
        return [(0.0, e), (0.0, e + .12), (s, e + h * s / H + .12), (s, r + .30), (H, r + .30)]
    if kind == "bell":
        foot = [(0.0, e), (0.0, e + .22), (.08, .10), (.16, .27), (.23, .46), (.31, .66), (.40, .83), (.50, .945), (.62, 1.005), (.70, 1.02)]
        curve = foot[:2] + [(x * H, max(e + .22, e + h * y + .12)) for x, y in foot[2:]]
        return [*curve, (.70 * H, r + .32), (H, r + .32)]
    if kind == "tier":  # two storeys of scrolls with a shoulder between them
        s1, s2 = .34 * H, H - max(.8, .34 * H)
        y = e + max(.72 * h, (s2 + .1) / H * h)
        return [(0.0, e), (0.0, e + .15), (s1, e + h * s1 / H + .12), (s1, y), (s2, y), (s2, r + .35), (H, r + .35)]
    s = H - .42  # the spout
    return [(0.0, e), (0.0, e + .50), (.50, e + .50), (s, e + h * s / H + .38), (s, r + .78), (H, r + .78)]


def outline(kind: str, L: float, ts, ys) -> list[tuple[float, float]]:
    """The whole edge of the wall, left to right, never under the roof behind it."""
    top = int(np.argmax(ys))
    m, r, e = ts[top] * L, ys[top], max(ys[0], ys[-1])
    left, right = side(kind, m, e, r), side(kind, L - m, e, r)
    out = left + [(L - s, y) for s, y in reversed(right)]
    at = np.array(ts) * L
    return [(s, max(y, float(np.interp(s, at, ys)) + (.05 if y > e else 0))) for s, y in out]


def build(M, kind: str, p, d, L: float, foot: float, ts, ys, row: int, kinds, hoist: bool, accent=None, grand: bool = False) -> None:
    """The wall with its gable, from the ground up. kinds: (WALL, BLANK, TRIM, TIMBER, IRON)."""
    WALL, BLANK, TRIM, TIMBER, IRON = kinds
    M.__dict__["walled"] = True  # the ridge ends behind it
    nx, nz = -d[1], d[0]
    at = lambda s, y, o=0.0: (p[0] + d[0] * s + nx * o, y, p[1] + d[1] * s + nz * o)
    flat = lambda s, o=0.0: (p[0] + d[0] * s + nx * o, p[1] + d[1] * s + nz * o)
    roof = lambda s: float(np.interp(s, np.array(ts) * L, ys))
    line = outline(kind, L, ts, ys)
    top = int(np.argmax(ys))
    m, r, e = ts[top] * L, ys[top], max(ys[0], ys[-1])
    for (s0, y0), (s1, y1) in zip(line, line[1:]):
        if s1 - s0 > .01:
            M.upright(flat(s0), flat(s1), foot, y0, y1, WALL, row, u0=s0)
            M.upright(flat(s1, -THICK), flat(s0, -THICK), min(roof(s0), roof(s1)) - .3, y1, y0, BLANK)
            _coping(M, at, s0, y0, s1, y1, d, (nx, nz), TRIM)
        elif abs(y1 - y0) > .02:  # where it steps, the wall shows its end
            up = y1 > y0
            lo, hi = min(y0, y1), max(y0, y1)
            a, b = (flat(s0, -THICK), flat(s0)) if up else (flat(s0), flat(s0, -THICK))
            M.upright(a, b, lo, hi, hi, BLANK)
    peak = max(y for _, y in line) + STONE
    obelisk = lambda s, y: guilds.turned(M, flat(s, -.12), y, guilds.OBELISK, 4, TRIM)
    if grand and kind == "step":  # a guild's, with an obelisk on every step
        for (s0, y0), (s1, y1) in list(zip(line, line[1:]))[1:]:
            if s1 - s0 > .01 and abs(y1 - y0) < .01 and y0 < r + .5:
                obelisk((s0 + s1) / 2, y0 + STONE)
    if kind == "tier":
        i = next(i for i in range(2, len(line)) if line[i][1] > line[i - 1][1] + .4 and abs(line[i][0] - line[i - 1][0]) < .01)
        s1, y, w = line[i][0], line[i][1], m - line[i + 1][0]
        for edge, way, half in ((0.0, 1, m), (L, -1, L - m)):
            a, b = edge + way * s1 / m * half, m - way * w * half / m
            _wing(M, at, edge, a, e, r, roof, (nx, nz), d, TRIM, way, e + .28, y - .20)
            _wing(M, at, a + way * .5, b, e, r, roof, (nx, nz), d, TRIM, way, y + .20, r - .05)
            obelisk(a + way * .24, y + STONE)
            if half > 2:
                obelisk(edge + way * .24, e + .62)
        M.ledge(flat(s1), flat(m + (L - m) * (1 - s1 / m)), y - .16, y, .14)
        _crest(M, at, m, w + .10, peak, .55, L % 1 < .6, (nx, nz), d, TRIM)
        M.ledge(flat(m - w), flat(m + w), r + .05, r + .20, .12)
    elif kind == "neck":
        w = next(m - s for s, y in line if y > r + .2)
        _wing(M, at, 0.0, m - w, e, r, roof, (nx, nz), d, TRIM, 1)
        _wing(M, at, L, m + w, e, r, roof, (nx, nz), d, TRIM, -1)
        _crest(M, at, m, w + .10, peak, .42 if L < 6 else .55, L % 1 < .5, (nx, nz), d, TRIM)
        M.ledge(flat(m - w), flat(m + w), r + .02, r + .16, .10)
    elif kind == "bell":
        _crest(M, at, m, .30 * m + .08, peak, .34, False, (nx, nz), d, TRIM)
        for s in (.24, L - .24):
            _disc(M, at, s, e + .30, .25, .10, (nx, nz), TRIM)
    elif kind == "spout":
        M.ledge(flat(m - .42), flat(m + .42), r + .30, r + .40, .06)
    if hoist:  # the beam, its hook, and a cap of lead over it
        y = min(max(e + 2.05, r - .95), r - .25)
        M.box((p[0] + d[0] * m + nx * .42, p[1] + d[1] * m + nz * .42), d, (.085, .50), y, y + .20, TIMBER, under=True)
        M.box((p[0] + d[0] * m + nx * .80, p[1] + d[1] * m + nz * .80), d, (.018, .018), y - .22, y, IRON)
        M.box((p[0] + d[0] * m + nx * .80, p[1] + d[1] * m + nz * .80), d, (.07, .018), y - .25, y - .21, IRON)


def _coping(M, at, s0, y0, s1, y1, d, n, TRIM) -> None:
    out, back = .07, -THICK - .05
    k = math.hypot(s1 - s0, y1 - y0)
    up = ((y0 - y1) / k, (s1 - s0) / k)
    if abs(y1 - y0) < .02:  # a level one laps over the ends of its step
        s0, s1 = s0 - .05, s1 + .05
    a, b = y0 + STONE, y1 + STONE
    M.face([at(s0, y0 - .02, out), at(s1, y1 - .02, out), at(s1, b, out), at(s0, a, out)], (n[0], 0.0, n[1]), TRIM)
    M.face([at(s0, a, out), at(s1, b, out), at(s1, b, back), at(s0, a, back)], (d[0] * up[0], up[1], d[1] * up[0]), TRIM)
    M.face([at(s1, y1 - .02, back), at(s0, y0 - .02, back), at(s0, a, back), at(s1, b, back)], (-n[0], 0.0, -n[1]), TRIM)
    M.face([at(s0, y0 - .02, 0), at(s1, y1 - .02, 0), at(s1, y1 - .02, out), at(s0, y0 - .02, out)], (-d[0] * up[0], -up[1], -d[1] * up[0]), TRIM)
    if abs(y1 - y0) < .02:
        M.face([at(s0, y0 - .02, back), at(s0, y0 - .02, out), at(s0, a, out), at(s0, a, back)], (-d[0], 0.0, -d[1]), TRIM)
        M.face([at(s1, y1 - .02, out), at(s1, y1 - .02, back), at(s1, b, back), at(s1, b, out)], (d[0], 0.0, d[1]), TRIM)


def _wing(M, at, edge, neck, e, r, roof, n, d, TRIM, way, lo=None, hi=None) -> None:
    """A slab of carved stone that fills the corner between the slope and the neck: a hollow curve that rolls up at its foot. `way`: 1 on the left."""
    a, b, lo, hi = edge + way * .10, neck, e + .28 if lo is None else lo, r - .12 if hi is None else hi
    pts = []
    for t in np.linspace(0, 1, 11):
        s = a + (b - a) * t
        y = lo + (hi - lo) * (1 - math.sqrt(max(1 - t ** 2.2, 0)) * .92) if t < 1 else hi
        pts.append((float(s), max(y, roof(s) + .20 + .42 * math.sin(math.pi * t) ** .8)))
    for (s0, y0), (s1, y1) in zip(pts, pts[1:]):
        low = (roof(s0) - .15, roof(s1) - .15)
        for o, thick, sign in ((.05, None, 1), (.12, .13, 1), (-.16, None, -1)):  # the slab, the roll along its edge, and its back
            c0, c1 = (low if thick is None else (y0 - thick, y1 - thick))
            q = [at(s0, c0, o), at(s1, c1, o), at(s1, y1, o), at(s0, y0, o)]
            M.face(q if way * sign > 0 else q[::-1], (n[0] * sign, 0.0, n[1] * sign), TRIM)
        k = math.hypot(s1 - s0, y1 - y0)
        up = (-(y1 - y0) * way / k, abs(s1 - s0) / k)
        q = [at(s0, y0, .12), at(s1, y1, .12), at(s1, y1, -.16), at(s0, y0, -.16)]
        M.face(q if way > 0 else q[::-1], (d[0] * up[0], up[1], d[1] * up[0]), TRIM)
        q = [at(s0, y0 - .13, .05), at(s1, y1 - .13, .05), at(s1, y1 - .13, .12), at(s0, y0 - .13, .12)]
        M.face(q if way > 0 else q[::-1], (-d[0] * up[0], -up[1], -d[1] * up[0]), TRIM)
    _disc(M, at, edge + way * .34, lo + .12, .24, .15, n, TRIM)
    _disc(M, at, neck - way * .20, hi - .16, .17, .15, n, TRIM)


def _disc(M, at, s, y, R, o, n, TRIM, sides: int = 12) -> None:
    """The eye of a scroll: a round boss with a raised middle."""
    ring = [(math.cos(2 * math.pi * k / sides), math.sin(2 * math.pi * k / sides)) for k in range(sides)]
    for q, out, was in ((R, o, 0.0), (R * .45, o + .05, o)):
        M.face([at(s + c * q, y + v * q, out) for c, v in ring], (n[0], 0.0, n[1]), TRIM)
        for (c0, v0), (c1, v1) in zip(ring, ring[1:] + ring[:1]):
            c, v = (c0 + c1) / 2, (v0 + v1) / 2
            dx, dz = n[1], -n[0]  # along the wall
            M.face([at(s + c1 * q, y + v1 * q, out), at(s + c0 * q, y + v0 * q, out), at(s + c0 * q, y + v0 * q, was), at(s + c1 * q, y + v1 * q, was)], (dx * c, v, dz * c), TRIM)


def _crest(M, at, m, w, y, h, peaked, n, d, TRIM) -> None:
    """The small pediment on top, a triangle or the segment of a circle, its rim standing out from its field."""
    if peaked:
        rim = [(-1.0, 0.0), (0.0, 1.0), (1.0, 0.0)]
    else:
        rim = [(math.sin(a), (math.cos(a) - math.cos(1.25)) / (1 - math.cos(1.25))) for a in np.linspace(-1.25, 1.25, 11)]
        k = rim[-1][0]
        rim = [(x / k, v) for x, v in rim]
    rim = [(m + x * w, y + v * h) for x, v in rim]
    less = [(m + (s - m) * .76, y + (v - y) * .70 + .02) for s, v in rim]
    M.face([at(s, v, .02) for s, v in [less[0], less[-1], *less[-2:0:-1]]], (n[0], 0.0, n[1]), TRIM)
    M.face([at(s, v, -THICK) for s, v in rim], (-n[0], 0.0, -n[1]), TRIM)
    for (s0, y0), (s1, y1), (a0, b0), (a1, b1) in zip(rim, rim[1:], less, less[1:]):
        k = math.hypot(s1 - s0, y1 - y0)
        up = ((y0 - y1) / k, (s1 - s0) / k)
        M.face([at(a0, b0, .13), at(a1, b1, .13), at(s1, y1, .13), at(s0, y0, .13)], (n[0], 0.0, n[1]), TRIM)
        M.face([at(s0, y0, .13), at(s1, y1, .13), at(s1, y1, -THICK), at(s0, y0, -THICK)], (d[0] * up[0], up[1], d[1] * up[0]), TRIM)
        M.face([at(a1, b1, .13), at(a0, b0, .13), at(a0, b0, .02), at(a1, b1, .02)], (-d[0] * up[0], -up[1], -d[1] * up[0]), TRIM)
