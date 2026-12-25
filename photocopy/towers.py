"""Towers and the odd ones: lighthouses, minarets and mosques, pagodas, obelisks, fountains, statues, tanks, windmills,
castles, town walls, greenhouses, stadiums. One function each, named after what landmarks.know calls it."""

from __future__ import annotations

import math
import re
from dataclasses import replace

import numpy as np
import shapely
import shapely.ops

from . import buildings as B
from . import eastern
from . import masses as ms
from . import ornament as o
from . import roofs
from .masses import Mass, flat, gable, hip
from .ornament import ACCENT, BLANK, GILT, GLASS, HOLE, IRON, LAMP, LEVEL, PITCHED, SHEET, TIMBER, TRIM


def middle(j):
    c = j.poly.centroid
    return (c.x, c.y), math.sqrt(j.poly.area / math.pi)


def axis(poly):
    a = roofs.principal(poly)[0]
    return math.cos(a), math.sin(a)


def mapped(j) -> float | None:
    return j.tags.get("height") or None


def street(j) -> np.ndarray:
    """The way a building looks: to its street, or south."""
    E = ms.outline_edges(j)
    if j.edges is not None and len(j.edges) == len(E[2]):
        w = E[2] * (j.edges[:, 0] == B.FRONT)
        if w.sum() > 0:
            return np.array(o.out(E[1][int(np.argmax(w))]))
    d = axis(j.poly)
    v = [np.array(q) for q in (d, (-d[1], d[0]), (-d[0], -d[1]), (d[1], -d[0]))]
    return max(v, key=lambda q: q[1])


def ordinary(j, M, rng, **k):
    """The plain house under or beside a tower: walls with the family's windows."""
    q = replace(j, laser=None, tags={**j.tags, "look": None}, **k)
    if q.base < q.ground - 2:  # on the rock's edge it has a blind footing under it, not more floors
        for ring in ms.rings(q.poly):
            for i in range(len(ring)):
                M.upright(ring[i], ring[(i + 1) % len(ring)], q.base - 0.4, q.ground - 0.6, q.ground - 0.6, BLANK)
        q.base = q.ground - 0.3
    blocks, seen = B.shape(q, rng)
    B.stand(q, M, blocks, rng)
    return max(float(np.max(b.top(*np.asarray(b.poly.exterior.coords)[:, :2].T))) for b in blocks)


# ------------------------------------------------------------------------------------------------ by the sea

def lighthouse(j, M, look, rng):
    """A tapering tower with a gallery and a lantern; the rest of the outline, if there is any, is the keeper's house."""
    c, r0 = middle(j)
    A, g = j.poly.area, j.ground
    told = mapped(j)
    laser = float(np.max(j.laser[2])) - g if j.laser is not None and len(j.laser[2]) else None
    H = laser or told or float(np.clip(13 + 0.55 * math.sqrt(A) + 4 * rng.random(), 11, 26))
    house = A > 95
    H = max(H, 7.0) if not house or laser is None else H
    r = min(r0, max(1.5, H * 0.115)) if not house else float(np.clip(H * 0.105, 1.6, 3.6))
    if house:
        # the tower stands where a round bulge or a square end of the outline says, else in the middle
        eave = float(np.clip(H * 0.24, 3.4, 5.4))
        flatroof = look.portico
        ordinary(j, M, rng, height=eave + (0.5 if flatroof else 0), floors=1, shape="flat" if flatroof else "hipped", min_height=0, rise=None)
        if not j.poly.buffer(-r * 0.9).contains(shapely.Point(c)):
            p = j.poly.buffer(-r * 0.9)
            p = p.representative_point() if not p.is_empty else j.poly.representative_point()
            c = (p.x, p.y)
        q = o.square(c, axis(j.poly), r * 1.45)
        y0 = g + eave - 0.3
        o.slab(M, q, y0, g + eave + 1.5, BLANK)
        o.cornice(M, q, g + eave + 1.55, 0.35, 0.25, closed=True)
        y0 = g + eave + 1.5
    else:
        y0 = g
        o.lathe(M, c, [(r * 1.22, j.base - 0.5), (r * 1.22, g + 0.7), (r * 1.08, g + 0.95), (r * 1.0, g + 1.0)], o.sides_for(r, j.near), TRIM, crease=0.4)
    lamp = float(np.clip(r * 1.5, 2.2, 4.2))
    y1 = g + H - lamp - r * 0.35
    n = max(18, o.sides_for(r, j.near))
    t = r * 0.76
    o.lathe(M, c, [(r, y0), (r * 0.90, y0 + (y1 - y0) * 0.45), (t, y1 - r * 0.5)], n, BLANK)
    # the gallery on its corbel, and its rail
    G = t * 1.55
    o.lathe(M, c, [(t, y1 - r * 0.55), (t * 1.12, y1 - r * 0.42), (t * 1.1, y1 - r * 0.3), (G * 0.96, y1 - 0.12), (G, y1 - 0.1), (G, y1 + 0.08), (0, y1 + 0.1)], n, TRIM, crease=0.5)
    if j.near:
        for y in (0.45, 0.75, 1.05):
            o.lathe(M, c, [(G * 0.97, y1 + y), (G * 0.97, y1 + y + 0.05)], n, IRON)
        for i in range(n // 2):
            a = i * o.TAU / (n // 2)
            M.box((c[0] + math.cos(a) * G * 0.97, c[1] + math.sin(a) * G * 0.97), (1, 0), (0.025, 0.025), y1 + 0.05, y1 + 1.08, IRON)
        k = int(min(4, (y1 - y0) // 4))
        d = street(j)
        d = (d[1], -d[0])
        nn = o.out(d)
        for i in range(k):  # windows up the stair
            f = (i + 0.75) / (k + 0.4)
            rr = r * (1 - 0.24 * f) - 0.02
            y = y0 + (y1 - y0) * f
            o.opening(M, (c[0] + nn[0] * rr, c[1] + nn[1] * rr), d, 0, 0.55, y, y + 1.1, 2, frame=0.12, proud=0.14)
        if not house:
            o.door(M, (c[0] + nn[0] * r, c[1] + nn[1] * r), d, 0, 0.95, g + 0.35, 2.1, 2, steps=2, y_ground=j.base)
    # the lantern room: a low wall, glass with the lamp in it, a domed cap with a ball
    l = t * 0.80
    w = lamp * 0.24
    o.lathe(M, c, [(l, y1), (l, y1 + w), (l * 1.06, y1 + w), (l * 1.06, y1 + w + 0.08), (l * 0.9, y1 + w + 0.1)], 16, TRIM, crease=0.4)
    o.lathe(M, c, [(l * 0.96, y1 + w), (l * 0.96, y1 + lamp * 0.68)], 12, LAMP)
    for i in range(12):
        a = i * o.TAU / 12
        M.box((c[0] + math.cos(a) * l * 0.97, c[1] + math.sin(a) * l * 0.97), (math.cos(a), math.sin(a)), (0.03, 0.03), y1 + w, y1 + lamp * 0.68, IRON)
    y2 = y1 + lamp * 0.68
    o.lathe(M, c, [(l * 0.95, y2 - 0.05), (l * 1.16, y2), (l * 1.16, y2 + 0.09), (l * 0.98, y2 + lamp * 0.10), (l * 0.70, y2 + lamp * 0.21), (l * 0.28, y2 + lamp * 0.29), (l * 0.16, y2 + lamp * 0.32), (l * 0.20, y2 + lamp * 0.36), (0, y2 + lamp * 0.42)], 16, ACCENT, crease=0.8)
    M.box(c, (1, 0), (0.025, 0.025), y2 + lamp * 0.36, y2 + lamp * 0.36 + 1.3, IRON)
    return g + H, laser is not None, False


# ------------------------------------------------------------------------------------------------ monuments

def obelisk(j, M, look, rng):
    """One long stone on a plinth, with a point."""
    c, r = middle(j)
    g, d = j.ground, axis(j.poly)
    H = mapped(j) or (j.height if j.laser is not None else float(np.clip(r * 9, 5, 26)))
    H = max(H, 3.0)
    foot = r * math.sqrt(math.pi) / 2
    s = min(foot * 0.62, H * 0.058) if foot * 2 > H * 0.12 else H * 0.05
    p = H * 0.27
    b = min(max(s * 1.5, foot * 0.8), s * 2.1)
    o.slab(M, o.square(c, d, b * 1.45), j.base - 0.4, g + p * 0.10, TRIM)
    o.slab(M, o.square(c, d, b * 1.2), g + p * 0.05, g + p * 0.2, TRIM)
    q = o.square(c, d, b)
    o.slab(M, q, g + p * 0.15, g + p * 0.86, BLANK)
    o.moulding(M, q, [(0.0, g + p * 0.20), (s * 0.18, g + p * 0.20), (s * 0.18, g + p * 0.26), (0, g + p * 0.31)], True)
    o.moulding(M, q, [(0, g + p * 0.78), (s * 0.12, g + p * 0.80), (s * 0.3, g + p * 0.86), (s * 0.3, g + p * 0.92), (-b * 0.5, g + p * 0.94)], True)
    o.slab(M, o.square(c, d, s * 1.15), g + p * 0.9, g + p, TRIM)
    lift = s * 0.45 if j.near and H > 12 else 0.0  # a great one does not touch its plinth: it rests on four bronze feet
    if lift:
        for q in o.square(c, d, s * 0.82):
            o.lathe(M, tuple(q), [(0, g + p), (s * 0.24, g + p), (s * 0.3, g + p + lift * 0.4), (s * 0.24, g + p + lift), (0, g + p + lift)], 10, GILT, crease=0.9)
        M.box(c, d, (s * 0.5, s * 0.5), g + p, g + p + lift, IRON)
        p += lift
    top, tip = g + H * 0.915, g + H * 0.985
    lo, hi = o.square(c, d, s), o.square(c, d, s * 0.68)
    for i in range(4):
        k = (i + 1) % 4
        o.pane(M, [(lo[i][0], g + p, lo[i][1]), (lo[k][0], g + p, lo[k][1]), (hi[k][0], top, hi[k][1]), (hi[i][0], top, hi[i][1])], BLANK, (c[0], (g + top) / 2, c[1]))
        o.pane(M, [(hi[i][0], top, hi[i][1]), (hi[k][0], top, hi[k][1]), (c[0], tip, c[1])], BLANK, (c[0], top, c[1]))
    if look.cross == "latin":
        o.cross(M, c, tip - 0.1, H * 0.05, d)
    return g + H, False, False


def column(j, M, look, rng):
    """A great column with somebody standing on it."""
    c, r = middle(j)
    g, d = j.ground, axis(j.poly)
    H = mapped(j) or (j.height if j.laser is not None else float(np.clip(r * 7, 6, 32)))
    H = max(H, 4.0)
    b = min(max(r * 0.75, H * 0.055), H * 0.11)
    p = H * 0.2
    for i, k in enumerate((1.7, 1.45, 1.2)):
        o.slab(M, o.square(c, d, b * k), j.base - 0.4, g + 0.3 * (i + 1), TRIM)
    q = o.square(c, d, b)
    o.slab(M, q, g + 0.7, g + p, BLANK)
    o.cornice(M, q, g + p + 0.02, p * 0.12, b * 0.2, True)
    s = H * 0.17
    o.column(M, c, g + p, g + H - s, min(b * 0.62, (H - s - p) * 0.06), "corinthian" if look.columns == "corinthian" else "doric", d)
    o.statue(M, c, g + H - s, s, math.atan2(d[0], d[1]), j.seed % 7)
    return g + H, False, False


# who a statue is of, by its name in the languages maps are written in; whoever is none of these is somebody in a coat
OF = [("d", re.compile(r"\bdogs?\b|\bhund\b|\bchien\b|\bperro\b|\bcane\b|greyfriars bobby|\bbalto\b|hachi\b|hachik|ハチ公|忠犬|\bcão\b", re.I)),
      ("l", re.compile(r"\blions?\b|\bleones?\b|\bleoni?\b|\blöwen?\b|\bleão\b|\bleões\b|\blev\b|\blejon\w*|\bleeuw\w*|石獅|石狮|狮子|獅子", re.I)),
      ("r", re.compile(r"equestri|reiter(?:stand|denkmal|statue|bild)|équestre|equestre|ecuestre|horse(?:back|man)|à cheval|a cavallo|a caballo|騎馬|骑马|ruiterstand|rytterstatue|ryttarstaty|конн", re.I)),
      ("a", re.compile(r"\b(?:arch)?angels?\b(?! of the north)|\w*engel\b|\barc?angel[oi]?\b|\bangelo (?:con|custode|della|dell'|di)\b|\b(?:dell'|sull')angelo\b|^angelo$|\b(?:arch)?anges?\b|\bángel(?:es)?\b|\banjos?\b|\bwinged\b|\bvittoria alata\b|\bvictoire ail|\bvictory\b|\bnike\b|ангел|天使", re.I)),
      ("robed", re.compile(r"\bsaints?\b|\bst\.? |\bsan(?:ta|to|t|kt)? |\bsv\.? |virgin|madonna|\bmaria\b|\bmary\b|notre.dame|christ|jesus|jesús|gesù|buddha|kannon|観音|观音|地蔵|大仏|\bangels?\b|apost|evangel|prophet|moses|liberty|justi(?:ce|tia|cia)|goddess|venus|athen[ae]|minerva|apollo|"
                           r"\bpope\b|\bpapst\b|\bpapa\b|dante|socrates|plato|aristot|homer|caesar|cesare|august(?:us|o)|confucius|孔子|joan of arc|jeanne", re.I))]


def known(p: dict) -> str:
    """All that the map says of whom a statue shows."""
    t = p.get("tags") or {}
    return " ".join(str(v) for v in (p.get("name"), *(t.get(k) for k in ("name", "name:en", "statue", "subject", "artwork_subject", "description", "memorial:type"))) if v)


def of_whom(p: dict) -> str:
    """d a dog, l a lion, r a rider, m a man in a coat, a an angel, or "robed"."""
    t, said = p.get("tags") or {}, known(p)
    if p.get("marble"):
        return next((k for k, r in OF if k != "robed" and r.search(said)), "robed")
    if not said:
        return "robed" if t.get("religion") or p.get("class_") == "wayside_shrine" else "m"
    return next((k for k, r in OF if r.search(said)), "m")


def beast(M, c, f, y: float, H: float, who: str, low: float | None = None) -> None:
    """A dog, a lion or a rider (d, l, r) that looks along `f`, on a plinth as long as itself: `H` with the plinth, which goes down to `low`."""
    base = H * dict(d=.50, l=.46, r=.44)[who]
    s, (l, w, back) = (H - base) * .99, dict(d=(.42, .26, .02), l=(1.02, .46, .08), r=(.50, .22, -.03))[who]
    c1 = tuple(np.array(c) - np.array(f) * back * s)
    M.box(c1, f, (l * s + .30 * s, w * s + .30 * s), y if low is None else low, y + base * 0.10, BLANK)
    M.box(c1, f, (l * s + .08 * s, w * s + .08 * s), y + base * 0.08, y + base * 0.92, BLANK)
    M.box(c1, f, (l * s + .14 * s, w * s + .14 * s), y + base * 0.90, y + base, BLANK, under=True)
    k = s * (2 if who in "lr" else 1)  # the long ones are kept at half their size
    o.carved(M, ("n" if o.afford(M, "figures", 5200, 36000) else "f") + who, c, y + base - .004 * s, f, (k, k, k))


def wings(M, c, y: float, h: float, yaw: float, spread: float = .40) -> None:
    """An angel's, at the back of a figure h high that looks along `yaw`: feathers in three rows, half unfolded."""
    f, g = np.array([math.sin(yaw), math.cos(yaw)]), np.array([math.cos(yaw), -math.sin(yaw)])
    back = c - f * 9 * h
    for e in (-1, 1):
        at = lambda x, v, z: (float(c[0] + (g[0] * e * x - f[0] * z) * h), float(y + v * h), float(c[1] + (g[1] * e * x - f[1] * z) * h))
        for long, deep in ((.60, .10), (.40, .085), (.21, .07)):  # the long feathers hindmost, the short ones over their roots
            top = lambda t: (.03 + spread * t, .74 + .42 * math.sin(t * 1.5), deep + .10 * t)
            def foot(t):
                l = long * (.62 + .38 * t)
                return .03 + spread * t + .30 * t * l, top(t)[1] - l, deep + .10 * t + .05
            for i in range(7):
                a, b = i / 7, (i + 1) / 7
                (a0, a1, a2), (b0, b1, b2), (c0, c1, c2), (d0, d1, d2) = top(a), top(b), foot(b), foot(a)
                tip = ((c0 + d0) / 2, (c1 + d1) / 2 - .035, (c2 + d2) / 2 + .012)  # each ends in a point, and stands a little off at its middle
                P = [at(a0, a1, a2), at(b0, b1, b2), at(c0, c1, c2), at(*tip), at(d0, d1, d2)]
                for away in (back, c + f * 9 * h):
                    o.pane(M, P, TRIM, (float(away[0]), P[0][1], float(away[1])))


def _bar(M, P, wide, thick, side=None, closed=False, kind=TRIM):
    """A square bar bent through the points of P. `wide` is across `side`, `thick` the other way; both may change along it."""
    P = np.asarray(P, float)
    n = len(P)
    T = (np.roll(P, -1, 0) - np.roll(P, 1, 0)) if closed else np.gradient(P, axis=0)
    T /= np.linalg.norm(T, axis=1)[:, None]
    S = np.cross(T, np.array([0, 1.0, 0]) if side is None else np.asarray(side, float))
    S = np.where(np.linalg.norm(S, axis=1)[:, None] < .05, np.array([1.0, 0, 0]), S)
    S /= np.linalg.norm(S, axis=1)[:, None]
    N = np.cross(S, T)
    w, t = np.broadcast_to(wide, n)[:, None] / 2, np.broadcast_to(thick, n)[:, None] / 2
    C = np.stack([P + N * w + S * t, P + N * w - S * t, P - N * w - S * t, P - N * w + S * t], 1)
    for i in range(n if closed else n - 1):
        k = (i + 1) % n
        for a in range(4):
            b = (a + 1) % 4
            o.pane(M, [tuple(C[i, a]), tuple(C[i, b]), tuple(C[k, b]), tuple(C[k, a])], kind, tuple((P[i] + P[k]) / 2))
    if not closed:
        o.pane(M, [tuple(q) for q in C[0]], kind, tuple(P[1]))
        o.pane(M, [tuple(q) for q in C[-1]], kind, tuple(P[-2]))


def sculpture(j, M, look, rng):
    """What our own time puts before an office tower: painted beams, leaning plates of rusted steel, a band in a loop, cubes on their corners, a
    pierced stone of bronze. None is anybody's own work. (All of them had been gentlemen in coats, on pedestals.)"""
    c, _ = middle(j)
    g, form = j.ground, j.seed % 5
    H = float(np.clip(j.tags.get("height") or (3.2, 4.2, 5.2, 4.4, 2.8)[form] * rng.uniform(.85, 1.3), 1.4, 16))
    a = float(rng.uniform(0, o.TAU))
    turn = lambda q: (c[0] + q[0] * math.cos(a) - q[2] * math.sin(a), g + q[1], c[1] + q[0] * math.sin(a) + q[2] * math.cos(a))
    if form == 0:  # a flat band that rises in a loop and comes down beside itself
        t = np.linspace(0, o.TAU, 41 if j.near else 17)[:-1]
        P = [turn((.42 * H * math.sin(u) * (1 + .25 * math.cos(u)), H * (.5 - .47 * math.cos(u)), .2 * H * math.sin(2 * u))) for u in t]
        _bar(M, P, H * .15, H * .035, side=(-math.sin(a), 0, math.cos(a)), closed=True)
    elif form == 1:  # plates of steel left to rust, leaning on each other
        n = 3 + j.seed // 5 % 2
        for i in range(n):
            b = i * o.TAU / n + rng.uniform(-.2, .2)
            foot, top = np.array([math.cos(b), 0, math.sin(b)]) * H * .42, np.array([math.cos(b + .9), 0, math.sin(b + .9)]) * H * .13
            h = H * float(rng.uniform(.82, 1.0))
            along = (-math.sin(b + a), 0, math.cos(b + a))
            _bar(M, [turn((*foot[:1], -.2, foot[2])), turn((top[0], h, top[2]))], H * .06, H * .5, side=along)
    elif form == 2:  # painted beams, three legs and one that points at the sky
        for b, r, y0, y1 in ((0.3, .55, 0, .86), (2.3, .5, 0, .78), (4.4, .6, 0, .9), (3.4, .3, .42, 1.02)):
            d = np.array([math.cos(b), 0, math.sin(b)])
            p0, p1 = d * r * H, -d * (.42 if y0 else .16) * H
            _bar(M, [turn((p0[0], y0 * H - (.2 if not y0 else 0), p0[2])), turn((p1[0], y1 * H, p1[2]))], H * .06, H * .06)
    elif form == 3:  # cubes on their corners, one over the other
        y, e = 0.0, H * .3
        while y < H * .8 and e > .2:
            yaw, tilt = rng.uniform(0, 1.5), .5
            d = np.array([math.cos(yaw) * math.sin(tilt), math.cos(tilt), math.sin(yaw) * math.sin(tilt)])
            p0 = np.array([rng.uniform(-.08, .08) * H, y + .02 * H, rng.uniform(-.08, .08) * H])
            _bar(M, [turn(p0 - d * e * .06), turn(p0 + d * e)], e, e)
            y, e = y + e * .86, e * .84
    else:  # a rounded mass with a hole through it, thick at the foot
        t = np.linspace(0, o.TAU, 33 if j.near else 13)[:-1]
        fat = H * (.2 + .09 * np.cos(t) + .03 * np.sin(2 * t))
        P = [turn(((.30 + .05 * math.sin(u)) * H * math.sin(u), H * (.5 - .36 * math.cos(u)) + .02 * H, .07 * H * math.cos(u))) for u in t]
        P = np.array(P)
        k = 12 if j.near else 6
        T = np.roll(P, -1, 0) - np.roll(P, 1, 0)
        T /= np.linalg.norm(T, axis=1)[:, None]
        Z = np.array([-math.sin(a), 0, math.cos(a)])
        N = np.cross(T, Z)
        N /= np.linalg.norm(N, axis=1)[:, None]
        B_ = np.cross(N, T)
        R = np.array([[P[i] + fat[i] * (math.cos(v) * N[i] * .8 + math.sin(v) * B_[i] * 1.1) for v in np.linspace(0, o.TAU, k + 1)[:-1]] for i in range(len(t))])
        for i in range(len(t)):
            for v in range(k):
                q = (i + 1) % len(t), (v + 1) % k
                o.pane(M, [tuple(R[i, v]), tuple(R[i, q[1]]), tuple(R[q[0], q[1]]), tuple(R[q[0], v])], TRIM, tuple((P[i] + P[q[0]]) / 2))
    r = H * .34
    if form in (3, 4):
        M.box(c, (math.cos(a), math.sin(a)), (r, r), g - .4, g + .12, BLANK)
    return g + H, False, False


def statue(j, M, look, rng):
    """A figure, on its own pedestal when it stands on the ground."""
    c, _ = middle(j)
    p = j.tags
    low, high = p.get("min_height") or 0.0, p.get("height")
    deg = p.get("direction")
    yaw = math.pi - math.radians(deg) if deg is not None else float(rng.uniform(0, o.TAU))
    f = (math.sin(yaw), math.cos(yaw))
    if low > 1:
        y, h = j.ground + low, max((high or low + 3) - low, 1.0)
        if up := p.get("lift", 0.0):  # on the rail of the roof, not behind it
            M.box(c, f, (h * 0.12 + 0.2, h * 0.12 + 0.2), y, y + up, BLANK)
            y += up
        base = min(h * 0.34, 1.7) * (0.5 if up else 1)
        M.box(c, f, (h * 0.12 + 0.12, h * 0.12 + 0.12), y, y + base, BLANK)
        M.box(c, f, (h * 0.12 + 0.24, h * 0.12 + 0.24), y + base * 0.86, y + base, BLANK, under=True)
        o.statue(M, c, y + base, h - base, yaw, j.seed, True)
        return y + h, False, False
    who = of_whom(p)
    if who in "dlr":  # beasts, and those who ride them, lie along their plinths
        H = float(np.clip(high or dict(d=1.6, l=2.2, r=5.6)[who] * rng.uniform(.9, 1.1), 1.0, 24))
        beast(M, c, f, j.ground, H, who, j.base - 0.4)
        return j.ground + H, False, False
    H = float(np.clip(high or 3.4 + 1.2 * rng.random(), 1.2, 30))
    y, base = j.ground, H * 0.42
    w = float(np.clip(H * 0.15, 0.3, 2.4))
    M.box(c, f, (w * 1.5, w * 1.5), j.base - 0.4, y + base * 0.12, BLANK)
    M.box(c, f, (w, w), y + base * 0.1, y + base * 0.9, BLANK)
    M.box(c, f, (w * 1.2, w * 1.2), y + base * 0.88, y + base, BLANK, under=True)
    if who == "m":
        s = (H - base) * .985
        M.box(c, f, (s * .17, s * .17), y + base, y + base + .05 * s, BLANK)
        o.carved(M, "nm" if o.afford(M, "figures", 2400, 36000) else "fm", c, y + base + .046 * s, f, (s * .96,) * 3)
    else:
        o.statue(M, c, y + base, H - base, yaw, j.seed, True)
        if who == "a":
            wings(M, np.asarray(c, float), y + base + (H - base) * .1, (H - base) * .9, yaw)
    return y + H, False, False


def fountain(j, M, look, rng):
    from . import fountains
    return fountains.raise_fountain(j, M, look, rng)


# ------------------------------------------------------------------------------------------------ towers that stand alone

def _alone(j, H, cap_name, rise):
    side = math.sqrt(j.poly.area)
    m = Mass(j.poly, j.base - 0.4, j.ground + H - rise, [(0, 0, j.ground + H - rise)], role="tower", cap=cap_name, rise=rise)
    return m, side


def bell_tower(j, M, look, rng):
    from . import churches
    if j.tags.get("parts") and j.laser is None:  # its outline may take in the porch and the stairs beside it; which of it is the tower, the parts say
        return churches.raise_church(j, M, look, rng)
    side = math.sqrt(j.poly.area)
    H = mapped(j) or (float(np.max(j.laser[2])) - j.ground if j.laser is not None else side * 4.2 + 6)
    rise = j.tags.get("roof_height") or min(side * look.slim, 0.42 * H)
    name = look.cap if look.cap not in ("steeple",) else "broach"
    if name == "flat":
        rise = 0.0
    m, _ = _alone(j, H, name, rise)
    churches.tower(j, M, [m], m, look, street(j), rng)
    return m.peak, False, False


def _belfry(j, M, H: float):
    """The belfry of a cloth town in Flanders: two square stages with turrets at their corners, and on them a tall lantern of eight sides, all pointed windows."""
    g, near = j.ground, j.near
    c, _ = middle(j)
    P = [np.array(q) for q in ms.corners(shapely.minimum_rotated_rectangle(j.poly))]
    d = (P[1] - P[0]) / np.hypot(*(P[1] - P[0]))
    s = math.sqrt(j.poly.area) / 2
    y1, y2, y3 = g + .40 * H, g + .63 * H, g + .955 * H
    spire = lambda q, r, a, b: (o.slab(M, o.ngon(q, r, 8, math.pi / 8), a, b, BLANK), o.tent(M, o.ngon(q, r * 1.12, 8, math.pi / 8), b, (q[0], b + r * 4.2, q[1]), TRIM))
    for k, (r, a, b) in enumerate(((s, j.base - .4, y1), (s * .88, y1, y2))):
        q = o.square(c, d, r)
        o.slab(M, q, a, b, BLANK)
        o.cornice(M, q, b, .9, .6, True)
        o.balustrade(M, o.square(c, d, r * 1.05), b, 1.3, near, True, budget=160) if near else o.slab(M, o.square(c, d, r * 1.05), b, b + 1.2, TRIM)
        for v in o.square(c, d, r * .97):  # a turret on each corner, that grows out of the wall below the gallery
            spire(v, .15 * s, b - .16 * (b - a), b + .11 * H)
        for i in range(4):
            e, f = np.array(q[i]), np.array(q[(i + 1) % 4])
            l = float(np.hypot(*(f - e)))
            w = (f - e) / l
            for u in (.055, .945):  # its corners stand out as buttresses that step back as they rise
                for m, (z, deep) in enumerate(((.0, .55), (.45, .32))):
                    lo = max(a, g) + (b - max(a, g)) * z
                    o.strip(M, e, w, u * l, .11 * l, lo if m else a, a + (b - a) * (.45 if not m else .9), deep, BLANK)
            rows = ((.30, .56), (.62, .90)) if not k else ((.10, .62),)
            for lo, hi in rows:
                for u in (.33, .67) if near else ():
                    o.opening(M, e, w, u * l, .17 * l, a + (b - a) * lo, a + (b - a) * hi, 3, HOLE, frame=.32, proud=.2, slats=9 if k else 0)
            if k:
                o.clock(M, o.at(e, w, l / 2, .06), w, a + (b - a) * .80, l * .13, fine=near)
    R = s * .74
    ring = o.ngon(c, R, 8, math.atan2(d[1], d[0]) + math.pi / 8)
    o.slab(M, ring, y2, y3, BLANK)
    for i in range(8):
        e, f = np.array(ring[i]), np.array(ring[(i + 1) % 8])
        l = float(np.hypot(*(f - e)))
        w = (f - e) / l
        for lo, hi in ((.10, .52), (.56, .93)):
            o.opening(M, e, w, l / 2, l * .5, y2 + (y3 - y2) * lo, y2 + (y3 - y2) * hi, 3, HOLE, frame=.3, proud=.2, slats=11 if near else 0, fine=near)
        o.slab(M, o.ngon(e, .11 * s, 6), y2, y3 + .4, BLANK)  # a thin pier up each of its corners, and a pinnacle on it
        o.tent(M, o.ngon(e, .14 * s, 6), y3 + .4, (float(e[0]), g + H + 1.5, float(e[1])), TRIM)
    if near:  # flying buttresses from the turrets to the lantern
        for v in o.square(c, d, s * .80):
            v = np.array(v)
            n = np.array(c) - v
            n = n / np.hypot(*n)
            m = np.array(o.out(n)) * .3
            for t in np.linspace(0, .84, 6):
                p, q = v + n * t * s * .36, v + n * (t + .17) * s * .36
                y = y2 + .10 * H + .05 * H * t ** .7
                o.slab(M, [p - m, q - m, q + m, p + m], y - .7, y + .5, BLANK)
    o.cornice(M, ring, y3, 1.0, .7, True)
    o.slab(M, [tuple(np.array(c) + (np.array(q) - c) * 1.06) for q in ring], y3, y3 + 1.6, TRIM)
    M.level(ring, y3 + 1.62, BLANK)
    return g + H, False, False


def civic_tower(j, M, look, rng):
    """The tower of a town hall: a plain shaft with slits up the stair, a clock to every side, an open belfry, a stepped top and a copper cap."""
    g = j.ground
    H = mapped(j) or (float(np.max(j.laser[2])) - g if j.laser is not None else j.height)
    if look.tower == "belfry" and H > 38:
        return _belfry(j, M, H)
    c, _ = middle(j)
    P = [np.array(q) for q in ms.corners(shapely.minimum_rotated_rectangle(j.poly))]
    d = (P[1] - P[0]) / np.hypot(*(P[1] - P[0]))
    side = math.sqrt(j.poly.area)
    ring = lambda k: o.square(c, d, side / 2 * k)
    cap = min(.12 * H, side * .85)
    step = min(.05 * H, side * .3)
    bell = float(np.clip(side * .95, 3.2, .20 * H))
    y3 = g + H - cap  # where the stone ends
    y2 = y3 - 2 * step  # the belfry's cornice
    y1 = y2 - bell  # the gallery round its foot
    o.slab(M, ring(1.0), j.base - .4, y1, BLANK)
    o.slab(M, ring(1.06), j.base - .4, g + min(3.6, .07 * H), BLANK)
    o.cornice(M, ring(1.0), y1 - .9, .9, .55, True)
    if j.near:
        o.balustrade(M, ring(1.08), y1, 1.05, True, True, budget=120)
    else:
        o.slab(M, ring(1.08), y1, y1 + 1.0, TRIM)
    o.slab(M, ring(.86), y1, y2, BLANK)
    o.cornice(M, ring(.86), y2 - .6, .6, .45, True)
    o.slab(M, ring(.70), y2, y2 + step, BLANK)
    o.cornice(M, ring(.70), y2 + step - .35, .35, .25, True)
    o.slab(M, ring(.52), y2 + step, y3, BLANK)
    o.cornice(M, ring(.52), y3 - .3, .3, .25, True)
    if rng.random() < .5 or side < 5:
        o.tent(M, ring(.52), y3, (c[0], y3 + cap * .75, c[1]), SHEET, over=.3)
        tip = y3 + cap * .75
    else:
        R = side * .26
        o.lathe(M, c, [(R, y3), (R, y3 + cap * .12), *((R * math.cos(t), y3 + cap * (.12 + .5 * math.sin(t))) for t in np.linspace(.1, 1.35, 7))], 24 if j.near else 12, SHEET, crease=.5)
        tip = y3 + cap * .6
    o.finial(M, c, tip - .1, g + H - tip + .1, GILT)
    way = street(j)
    for i in range(4):
        q = [np.array(v) for v in ring(1.0)]
        a, b = q[i], q[(i + 1) % 4]
        L = float(np.hypot(*(b - a)))
        e = (b - a) / L
        r = min(L * .30, 2.6)
        yc = y1 - 1.3 - r * 1.2
        o.clock(M, o.at(a, e, L / 2, .02), e, yc, r, fine=j.near)
        low = g + (6.5 if float(np.dot(o.out(e), way)) > .7 else 4.5)
        high = yc - r * 1.5
        n = int(max(0, (high - low) // 4.6))
        many = 1 if L < 6 else 2
        for k in range(n):  # slits, one storey over another
            for m in range(many):
                u = L / 2 + (m - (many - 1) / 2) * L * .30
                o.opening(M, a, e, u, min(.75, L * .1), low + k * (high - low) / n, low + k * (high - low) / n + 1.9, 0, frame=.12, fine=j.near and k < 6)
        for u in (L * .07, L * .93):  # its corners stand out a hand's breadth all the way up
            o.strip(M, a, e, u, L * .14, g, y1 - .9, .10, BLANK)
        q = [np.array(v) for v in ring(.86)]
        a, b = q[i], q[(i + 1) % 4]
        L = float(np.hypot(*(b - a)))
        o.lights(M, a, e, L / 2, L * .74, y1 + 1.0, y2 - 1.0, 3 if L > 4 else 2, 2, fine=j.near)
        if float(np.dot(o.out(e), way)) > .7:
            q = [np.array(v) for v in ring(1.06)]
            o.door(M, q[i], e, L * 1.06 / .86 / 2, min(L * .3, 2.2), g + .2, min(3.1, .07 * H), 2, fine=j.near, y_ground=j.base)
    return g + H, False, False


def _teeth(j, M, P, y, **how) -> None:
    """Battlements, or the plain parapet with a coping that castles have north of the Alps, where guns had long come when their walls were last raised."""
    if not j.tags.get("untoothed"):
        return o.battlements(M, P, y, **how)
    k = how.get("thick", .5)
    q = how.get("proud", .12)
    o.moulding(M, P, [(0, y - .3), (q, y - .1), (q, y + 1.0), (q + .06, y + 1.02), (q + .06, y + 1.16), (q - k - .06, y + 1.16), (q - k - .06, y + 1.02), (q - k, y + 1.0), (q - k, y - .05)], True, BLANK)


def castle_tower(j, M, look, rng):
    side = math.sqrt(j.poly.area)
    H = mapped(j) or (j.height if j.laser is not None else float(np.clip(side * 2.1, 7, 24)))
    if side > 16:
        return castle(j, M, look, rng)
    if hat := _hat(j):
        keep(j, M, j.poly, j.base - 0.4, hat[0], look, "cone", hat[1])
        return hat[1] + .6, False, False
    if j.where in ("germany", "alps", "east_europe") and H > 9 and j.tags.get("roof_shape") != "flat":  # north of the Alps such a tower has kept its steep roof of tiles, a town's all the more
        rise = min(side * (.95 + .5 * (j.seed % 97) / 97), .42 * H)
        keep(j, M, j.poly, j.base - 0.4, j.ground + H - rise, look, "cone", j.ground + H)
        return j.ground + H, False, False
    keep(j, M, j.poly, j.base - 0.4, j.ground + H, look)
    return j.ground + H + 1.2, False, True


def _hat(j) -> tuple[float, float] | None:
    """The eave and the tip of the steep hat a tower wears, where the laser has seen one: thirty of Carcassonne's had flat tops with teeth."""
    if j.laser is None or len(j.laser[0]) < 12:
        return None
    x, z, y = (np.asarray(v, float) for v in j.laser[:3])
    R = math.sqrt(j.poly.area / math.pi)
    r = np.hypot(x - j.poly.centroid.x, z - j.poly.centroid.y) / R
    rings = [(a, y[(r >= a - .13) & (r < a + .13)]) for a in (.12, .37, .62, .87)]
    if any(len(v) < 2 for _, v in rings):
        return None
    fall, tip = np.polyfit([a for a, _ in rings], [np.median(v) for _, v in rings], 1)
    off = max(abs(np.median(v) - tip - fall * a) for a, v in rings)
    if -fall < .9 * R or -fall > 5 * R or off > .22 * -fall or tip + fall < j.ground + 3:
        return None
    return float(tip + fall), float(tip + .1 * -fall)  # (its very point is thinner than the laser's cells)


def keep(j, M, poly, y0, y1, look, cap=None, tip=None):
    """A strong tower: thick, few openings, battlements or a cone, whose `tip` may be known."""
    P = ms.corners(poly.simplify(0.15))
    c = np.array([poly.centroid.x, poly.centroid.y])
    side = math.sqrt(poly.area)
    near, g = j.near, j.ground
    if ms.rounded(poly):
        r = math.sqrt(poly.area / math.pi)
        n = o.sides_for(r, near)
        o.lathe(M, c, [(r * 1.1, y0), (r, g + min(3.0, (y1 - g) * 0.3)), (r * 0.98, y1)], n, BLANK)
        P = np.array(o.ngon(c, r * 0.98, n if near else max(8, n // 2)))
    else:
        for i in range(len(P)):
            M.upright(P[i], P[(i + 1) % len(P)], y0, y1, y1, BLANK)
    M.level([tuple(p) for p in P], y1, LEVEL)
    if cap == "cone":
        r = side / math.sqrt(math.pi)
        tip = y1 + r * 2.3 if tip is None else tip
        if ms.rounded(poly) or not near:
            o.lathe(M, c, [(r * .9, y1 - .3), (r * 1.1, y1 - 0.4), (r * 1.15, y1), (0, tip)], o.sides_for(r, near), PITCHED, crease=0.5)
        else:
            o.tent(M, P, y1 - .25, (c[0], tip, c[1]), PITCHED, over=.12 * r)
    elif j.tags.get("battlements") == "brackets" and near:
        brackets(M, P, y1, closed=True)
    else:
        _teeth(j, M, P, y1, h=1.5, step=1.7, fine=near, proud=0.25 if side > 4 else 0.12)
    if near:
        for i in range(len(P)):
            a, b = P[i], P[(i + 1) % len(P)]
            L = math.hypot(*(b - a))
            if L < 2.4 and i % 3 or L < 0.8:
                continue
            d = (b - a) / L
            for k in range(int((y1 - g - 3) // 4.5)):
                if (i + k) % 2 == 0:
                    o.opening(M, a, d, L / 2, 0.32 if k % 2 else 0.6, g + 3.4 + k * 4.5, g + 4.9 + k * 4.5, 2, frame=0.12, proud=0.06)


def _pepperpot(j, M, m):
    """The leaded cap on a turret: a low drum, a dome drawn up at its foot, a ball and a vane."""
    c, y = (m.poly.centroid.x, m.poly.centroid.y), m.eave
    r = min(math.sqrt(m.poly.area / math.pi) * .92, 2.9)
    h = r * 1.05
    curve = [(r * math.cos(t) ** .8, y + .5 + h * math.sin(t)) for t in np.linspace(0, 1.35, 7 if j.near else 4)]
    o.lathe(M, c, [(r, y - .3), (r, y + .35), (r * 1.08, y + .4), (r * 1.08, y + .5), *curve, (.12, y + .7 + h), (.1, y + 1.5 + h)], o.sides_for(r, j.near), IRON, crease=.5)
    o.vane(M, c, y + 1.4 + h, 1.9)


def _great_tower(j, M, m, turrets, look):
    """A Norman keep: sheer stone between flat buttresses, few round-headed windows one above another, battlements."""
    P, g, y1 = ms.corners(m.poly.simplify(.3)), j.ground, m.eave
    H = y1 - g
    M.level([tuple(p) for p in P], y1, LEVEL)
    _teeth(j, M, P, y1, h=1.3, step=2.1, fine=True, proud=.12)
    floors = max(2, round(H / 6.2))
    for i in range(len(P)):
        a, b = P[i], P[(i + 1) % len(P)]
        L = math.hypot(*(b - a))
        if L < .2:
            continue
        d = (b - a) / L
        M.upright(a, b, m.foot, y1, y1, BLANK)
        if L < 7:
            continue
        o.strip(M, a, d, L / 2, L, m.foot, g + 1.6, .35, BLANK)  # the battered foot
        n = max(2, round(L / 5.4))
        clear = lambda u, w: not any(t.intersects(shapely.LineString([a + d * (u - w), a + d * (u + w)])) for t in turrets)
        for k in range(n + 1):
            u = float(np.clip(k * L / n, .75, L - .75))
            if clear(u, .7):
                o.strip(M, a, d, u, 1.3, g + 1.6, y1 - .9, .24, BLANK)
        for k in range(n):
            u = (k + .5) * L / n
            if not clear(u, 1.0):
                continue
            for q in range(floors):
                w, h = (.35, 1.3) if q == 0 else (1.25, 2.3)
                y = g + (q + .42) * H / floors
                o.opening(M, a, d, u, w, y, y + h, 2, frame=.3 if q else .12, proud=.1)


def castle(j, M, look, rng):
    """Curtain walls round the outline with battlements, towers at the corners, and a keep over them."""
    parts = j.tags.get("parts")
    g, near = j.ground, j.near
    A = j.poly.area
    H = mapped(j) or j.height
    if parts and sum(q.area for _, q in parts) < .3 * A:  # a map that has drawn no more than the lighthouse on its wall
        parts = None
    if j.tags.get("guns"):
        return _gun_fort(j, M)
    if j.laser is not None:
        return None if not near else _measured_castle(j, M, look, rng)
    if parts:
        T = [m for m in ms.from_parts(j, parts, j.height) if m.role not in ("pole", "column")]
        turrets = [m for m in T if 6 < m.poly.area < 130 and m.foot < g + 1]
        for m in T:
            small = m.poly.area < 130
            if small and m.foot > g + 5 and any(t.poly.intersects(m.poly) for t in turrets):
                _pepperpot(j, M, m)
                continue
            if small and m in turrets and m.eave - g > 12:
                keep(j, M, m.poly, m.foot, m.eave, look)
                if not any(t is not m and t.foot > g + 5 and t.poly.area < 90 and t.poly.intersects(m.poly) for t in T):
                    _pepperpot(j, M, m)
                continue
            if m.poly.area > 200 and m.kind == roofs.FLAT and m.foot < g + 1 and m.eave - g > 10 and near:
                _great_tower(j, M, m, [t.poly.buffer(.7) for t in turrets], look)
                continue
            if m.role == "tower" or m.kind == roofs.FLAT and not m.cap:
                keep(j, M, m.poly, m.foot, m.eave, look, cap="cone" if m.cap == "cone" else None)
            else:
                S = ms.sides(j, T, m, None, M, BLANK)
                ms.roof(j, M, m, 0.2, near)
                for s in S:
                    if not s.party and s.L > 3 and s.eave - s.low > 3:
                        ms.windows(M, s, s.low + 0.5, s.eave - 0.2, max(1, round(s.L / 5)), 0.9, 1.5, 1.6, 2)
        return max(m.peak for m in T), False, False
    if A < 150 or j.tags.get("rampart"):  # (a bastion is one broad tower, whatever its outline)
        keep(j, M, j.poly, j.base - 0.4, g + max(H, 8), look)
        return g + max(H, 8) + 1.4, False, True
    H = float(np.clip(H * 0.8 if mapped(j) else 7 + 0.05 * math.sqrt(A), 5, 16))
    P = ms.corners(j.poly.simplify(0.6))
    for i in range(len(P)):
        a, b = P[i], P[(i + 1) % len(P)]
        M.upright(a, b, j.base - 0.4, g + H, g + H, BLANK)
        L = math.hypot(*(b - a))
        if L > 6 and near:
            d = (b - a) / L
            n = int(L // 7)
            for k in range(n):
                o.opening(M, a, d, (k + 0.5) * L / n, 0.7, g + H * 0.52, g + H * 0.52 + 1.4, 2, frame=0.14, proud=0.08)
    for h in j.poly.interiors:
        q = np.asarray(h.coords)[:-1, :2]
        q = q if shapely.LinearRing(q).is_ccw else q[::-1]
        for i in range(len(q)):
            M.upright(q[i], q[(i + 1) % len(q)], j.base - 0.4, g + H, g + H, BLANK)
    for t in roofs.triangles(j.poly):
        B._slope(M, t, (0, 0, g + H))
    _teeth(j, M, P, g + H, h=1.4, step=1.9, fine=near)
    r = float(np.clip(0.055 * math.sqrt(A) + 1.6, 2.2, 5.5))
    turn = 0
    for i in range(len(P)):  # a round tower where the wall turns outward
        a, b, c = P[i - 1], P[i], P[(i + 1) % len(P)]
        u, v = b - a, c - b
        if u[0] * v[1] - u[1] * v[0] < 0 and min(np.hypot(*u), np.hypot(*v)) > 2.4 * r and turn < 8:
            turn += 1
            keep(j, M, shapely.Point(b).buffer(r, quad_segs=5), j.base - 0.5, g + H * 1.3, look, cap="cone" if look.cap == "cone" else None)
    if A > 500:
        q = roofs.principal(j.poly)
        s = float(np.clip(0.2 * q[2], 5, 13))
        c = j.poly.representative_point()
        keep(j, M, roofs._parts(shapely.Polygon(o.square((c.x, c.y), axis(j.poly), s / 2)))[0], g, g + H * 1.75, look)
    return g + H * (1.75 if A > 500 else 1.3) + 1.4, False, True


def _gun_fort(j, M):
    """A fort built against ships: sheer walls round a court, tiers of gun ports, and a plain parapet to stand behind."""
    g, tier = j.ground, 4.3
    H = float(np.clip(mapped(j) or 5 + .13 * math.sqrt(j.poly.area), 5, 15))
    n = max(1, int((H - 1.2) // tier))
    for ring in (j.poly.exterior, *j.poly.interiors):
        P = np.asarray(ring.simplify(.4).coords)[:-1, :2]
        P = P if shapely.LinearRing(P).is_ccw == (ring is j.poly.exterior) else P[::-1]
        for i in range(len(P)):
            a, b = P[i], P[(i + 1) % len(P)]
            L = math.hypot(*(b - a))
            if L < .3:
                continue
            d = (b - a) / L
            M.upright(a, b, j.base - .4, g + H, g + H, BLANK)
            M.upright(b, a, g + H - 1.1, g + H, g + H, BLANK)
            if not j.near:
                continue
            for h in (H - 1.35, H - .25):  # a string course below the parapet, and its coping
                M.ledge(o.at(a, d, 0, .1), o.at(a, d, L, .1), g + h, g + h + .25, .12, kind=TRIM, ends=False)
            m = int(L // 5.5)
            for t in range(n):
                y = g + H - 1.6 - tier * (n - t) + 1.5
                for k in range(m):
                    o.opening(M, a, d, (k + .5) * L / m, .75, y, y + 1.15, 0, IRON, frame=.28, proud=.05)
    for t in roofs.triangles(j.poly):
        B._slope(M, t, (0, 0, g + H - 1.1))
    return g + H, False, True


def _measured_castle(j, M, look, rng):
    blocks, _ = B.shape(j, rng)
    for b in blocks:
        if b.extra or b.poly.area < 4:
            continue
        y = float(np.median(b.top(*np.asarray(b.poly.exterior.coords)[:, :2].T)))
        if b.kind == roofs.FLAT:
            keep(j, M, b.poly, j.base - 0.4, y, look)
        else:
            xy = np.asarray(b.poly.exterior.coords)[:, :2]
            m = Mass(b.poly, j.base - 0.4, float(np.min(b.top(*xy.T))), b.planes, b.kind)
            ms.sides(j, [m], m, None, M, BLANK)
            ms.roof(j, M, m, 0.2, True)
    return max(float(np.max(b.top(*np.asarray(b.poly.exterior.coords)[:, :2].T))) for b in blocks) + 1.2, True, True


def brackets(M, path, y, high=1.75, out=.5, step=.95, closed=False):
    """What walls got once there were cannon and scaling ladders, after 1350: a solid parapet that stands out on a row of stone brackets, with holes between them to look down through."""
    p = np.asarray(path, float)
    for i in range(len(p) if closed else len(p) - 1):
        a, b = p[i], p[(i + 1) % len(p)]
        L = math.hypot(*(b - a))
        if L < .7:
            continue
        d = (b - a) / L
        n = max(1, round(L / step))
        for k in range(n):
            u = (k + .5) * L / n
            for h0, h1, far in ((-1.05, -.7, .36), (-.7, -.35, .7), (-.35, .0, 1.0)):
                M.box(o.at(a, d, u, out * far / 2), d, (.17, out * far / 2), y + h0, y + h1, BLANK, under=True)
    o.moulding(M, path, [(0, y - .02), (out, y), (out, y + high), (out - .42, y + high), (out - .42, y - .02)], closed, BLANK)
    o.moulding(M, path, [(out, y + high - .02), (out + .07, y + high), (out + .07, y + high + .14), (out - .49, y + high + .14), (out - .49, y + high)], closed, TRIM)


def city_wall(j, M, look, rng):
    """A length of town wall: two faces, a walk between them, battlements on both sides. One that is no higher than a garden's is plain."""
    ln, g = j.tags.get("line"), j.ground
    if ln is None or len(ln) < 2:
        return None
    H = mapped(j) or 7.0
    t = j.tags.get("thick") or (0.9 if H > 5 else 0.4)
    m = o.mitre(ln)
    L, R = ln + m * t, ln - m * t
    y = j.tags.get("top") or g + H
    for s, side in ((1, L), (-1, R[::-1])):
        for a, b in zip(side, side[1:]):
            M.upright(a, b, j.base - 0.6, y, y, BLANK)
        if j.tags.get("battlements") == "brackets":
            if s != j.tags.get("inner"):
                brackets(M, side, y)
        elif j.tags.get("whitewashed"):
            o.moulding(M, side, [(.05, y - .75), (.05, y - .12)], False, ACCENT)
            o.moulding(M, side, [(0, y - .16), (.22, y - .12), (.22, y), (0, y + .02)], False, TRIM)
        elif j.tags.get("battlements", H > 5):
            forked = bool(j.tags.get("forked"))
            o.battlements(M, side, y, h=2.2 if forked else 1.3 if H > 5 else 0.7, thick=0.5 if forked else 0.35, closed=False, step=2.6 if forked else 1.7, forked=forked)
        if H > 5 and s != j.tags.get("inner") and not j.tags.get("whitewashed"):  # a slit to shoot from every eight to fifteen steps, in a frame of cut stone
            for a, b in zip(side, side[1:]):
                l = float(np.hypot(*(b - a)))
                for k in range(n := int(l / 11 + .45)):
                    d, x = (b - a) / l, (k + .5 + .25 * (rng.random() - .5)) * l / n
                    c, y0 = tuple(a + d * x), y - H * .5 - .6
                    M.box(c, tuple(d), (.26, .02), y0 - .2, y0 + 1.5, TRIM)
                    M.box(c, tuple(d), (.07, .035), y0, y0 + 1.25, GLASS)
    for i in range(len(ln) - 1):
        M.level([tuple(L[i]), tuple(L[i + 1]), tuple(R[i + 1]), tuple(R[i])], y, TRIM)
    for i, n in ((0, 0), (-1, -1)):
        M.upright(*((L[i], R[i]) if i else (R[i], L[i])), j.base - 0.6, y, y, BLANK)
    return y + 1.2, False, True


def ward_wall(j, M, look, rng):
    """A length of the wall round a castle on a crag: a face that leans back as it rises, its foot on the rock, a parapet with a gun's gap here and there."""
    ln, y, foot = j.tags["line"], j.tags["top"], j.tags["foot"]
    m = o.mitre(ln)
    face, back = ln + m * .7, ln - m * .7
    lean = face + m * (np.maximum(y - foot, 0) * .06)[:, None]
    mid = ln.mean(0)
    for i in range(len(ln) - 1):
        a, b = i, i + 1
        o.pane(M, [(lean[a][0], foot[a], lean[a][1]), (lean[b][0], foot[b], lean[b][1]), (face[b][0], y, face[b][1]), (face[a][0], y, face[a][1])], BLANK, (mid[0] - m[a][0] * 40, y, mid[1] - m[a][1] * 40))
        M.upright(back[b], back[a], min(foot[a], foot[b]), y, y, BLANK)
        M.level([tuple(face[a]), tuple(face[b]), tuple(back[b]), tuple(back[a])], y, TRIM)
    for a, b, k in ((back[0], face[0], 0), (face[-1], back[-1], -1)):
        M.upright(a, b, foot[k], y, y, BLANK)
    o.moulding(M, face, [(0, y - .28), (.14, y - .14), (.14, y), (0, y + .02)], False, TRIM)
    coped = [(0, y - .05), (.04, y), (.04, y + 1.12), (-.24, y + 1.42), (-.60, y + 1.12), (-.60, y - .05)]
    for p, q in zip(face, face[1:]):  # no teeth on a wall that was built for guns: a solid parapet with a sloping coping, and a gap to fire through
        L = float(np.hypot(*(q - p)))
        d = (q - p) / max(L, 1e-6)
        cut = [(0.0, L)] if L < 7 else [(0.0, L / 2 - .5), (L / 2 + .5, L)]
        for u0, u1 in cut:
            o.moulding(M, [p + d * u0, p + d * u1], coped, False, BLANK)
        for u, way in ((L / 2 - .5, 1), (L / 2 + .5, -1)) if len(cut) > 1 else ():
            a, b = p + d * u, p + d * u - m[0] * .6
            M.upright(*((a, b) if way > 0 else (b, a)), y, y + 1.12, y + 1.12, BLANK)
    return y + 1.4, False, True


def ward_turret(j, M, look, rng):
    """A sentry's box of stone where the wall turns: round, out over the corner on rings of corbels, with a stone cap and a slit each way."""
    (c, r), y = middle(j), j.tags["top"]
    o.lathe(M, c, [(.25, y - 2.6), (.7, y - 1.9), (.7, y - 1.7), (1.05, y - 1.2), (1.05, y - 1.0), (r, y - .5), (r, y + 2.1)], 14, BLANK)
    o.lathe(M, c, [(r, y + 2.1), (r + .16, y + 2.2), (r + .16, y + 2.36), (r * .86, y + 3.0), (r * .5, y + 3.5), (.12, y + 3.8), (.2, y + 4.0), (.0, y + 4.25)], 14, TRIM)
    for k in range(5):
        a = math.tau * k / 5 + .3
        d = (-math.sin(a), math.cos(a))
        M.box((c[0] + math.cos(a) * r, c[1] + math.sin(a) * r), d, (.09, .05), y + .7, y + 1.5, GLASS)
    return y + 4.2, False, True


def lookout(j, M, H, r):
    """A tower for the view: four leaning posts, braces, stairs, a covered deck."""
    c, _ = middle(j)
    g, d = j.ground, axis(j.poly)
    y1, w = g + max(H - 2.8, H * 0.6), 0.11 + H * 0.004
    lo, hi = o.square(c, d, r), o.square(c, d, r * 0.72)
    leg = lambda i, y: tuple(np.array(lo[i % 4]) + (np.array(hi[i % 4]) - lo[i % 4]) * (y - g) / (g + H - g))
    n = max(2, round((y1 - g) / 3.2))
    beam = lambda p, y0, q, y2, t: _beam(M, p, y0, q, y2, t)
    for i in range(4):
        beam(lo[i], j.base - 0.3, leg(i, g + H - 0.4), g + H - 0.4, w)
        for k in range(n):
            a, b = g + (y1 - g) * k / n + 0.2, g + (y1 - g) * (k + 1) / n
            beam(leg(i, a), a, leg(i + 1, b), b, w * 0.55)
            beam(leg(i + 1, a), a, leg(i, b), b, w * 0.55)
            beam(leg(i, b), b, leg(i + 1, b), b, w * 0.7)
    for k in range(n):  # a flight a storey, to and fro
        a, b = g + (y1 - g) * k / n, g + (y1 - g) * (k + 1) / n
        s = 0.55 * r * (1 if k % 2 else -1)
        p, q = o.at(c, d, -s, 0.2 * r), o.at(c, d, s, 0.2 * r)
        beam(p, a, q, b, 0.3)
    o.slab(M, o.square(c, d, r * 1.05), y1 - 0.14, y1, TIMBER)
    q = o.square(c, d, r * 1.02)
    for i in range(4):
        for h in (0.55, 1.1):
            beam(q[i], y1 + h, q[(i + 1) % 4], y1 + h, 0.05)
    o.tent(M, o.square(c, d, r * 1.2), g + H - 0.45, (c[0], g + H, c[1]), PITCHED)
    return g + H, False, False


def _beam(M, p, y0, q, y1, t):
    """A square timber from one point in space to another."""
    a, b = np.array([p[0], y0, p[1]], float), np.array([q[0], y1, q[1]], float)
    v = b - a
    l = np.linalg.norm(v)
    if l < 0.05:
        return
    v /= l
    e = np.cross(v, (0, 1, 0) if abs(v[1]) < 0.9 else (1, 0, 0))
    e /= np.linalg.norm(e)
    f = np.cross(v, e)
    for s, u in ((e, f), (f, -e), (-e, -f), (-f, e)):
        o.pane(M, [a + (s - u) * t, b + (s - u) * t, b + (s + u) * t, a + (s + u) * t], TIMBER, (a + b) / 2)


def observation(j, M, look, rng):
    """A slim shaft with a pod near its top."""
    c, r = middle(j)
    H = mapped(j) or (j.height if j.laser is not None else 14.0)
    if H < 25 or H / r < 5:
        return lookout(j, M, H, min(r * 0.8, 2.6)) if j.poly.area < 90 else None
    s, g = max(r * 0.45, H * 0.022), j.ground
    o.lathe(M, c, [(s * 1.7, j.base - 0.4), (s * 1.15, g + H * 0.25), (s, g + H * 0.72)], 20, BLANK)
    y = g + H * 0.7
    R = min(max(r, s * 2.4), s * 4)
    h = min(H * 0.1, R * 1.4)
    o.lathe(M, c, [(s, y - h * 0.4), (R, y), (R, y + h * 0.18)], 28, TRIM, crease=0.4)
    o.lathe(M, c, [(R * 0.97, y + h * 0.18), (R, y + h * 0.62)], 28, GLASS)
    o.lathe(M, c, [(R, y + h * 0.62), (R * 1.04, y + h * 0.7), (R * 0.9, y + h * 0.9), (s * 0.7, y + h * 1.1)], 28, TRIM, crease=0.5)
    o.lathe(M, c, [(s * 0.6, y + h), (s * 0.25, g + H * 0.88), (0.02, g + H)], 10, TRIM)
    return g + H, False, False


# ------------------------------------------------------------------------------------------------ mosques and temples

def minaret(j, M, look, rng, c=None, H=None, r=None):
    """pencil (Ottoman), square (the Maghreb), or tiered (the rest)."""
    g = j.ground
    if c is None:
        c, r0 = middle(j)
        H = mapped(j) or (j.height if j.laser is not None else float(np.clip(r0 * 14, 14, 45)))
        r = min(max(r0, H * 0.035), H * 0.09)
    kind = look.tower
    d = axis(j.poly)
    y0 = j.base - 0.4
    if kind == "square":
        s = r * 1.15
        q = o.square(c, d, s)
        h = H * 0.74
        o.slab(M, q, y0, g + h, BLANK)
        if j.near:
            for i in range(4):
                a, b = np.array(q[i]), np.array(q[(i + 1) % 4])
                dd = (b - a) / math.hypot(*(b - a))
                for k in range(3):
                    o.opening(M, a, dd, s, s * 0.75, g + h * (0.3 + 0.2 * k), g + h * (0.3 + 0.2 * k) + s * 1.5, 2, BLANK if k != 1 else IRON, frame=s * 0.1)
                o.opening(M, a, dd, s, s * 1.5, g + h * 0.24, g + h * 0.93, 0, None, frame=0.12, sill=False)
        o.battlements(M, q, g + h, h=s * 0.4, thick=0.25, step=s * 0.42, kind=TRIM, fine=j.near)
        M.level([tuple(p) for p in q], g + h, LEVEL)
        q2 = o.square(c, d, s * 0.52)
        o.slab(M, q2, g + h, g + H * 0.9, BLANK)
        o.battlements(M, q2, g + H * 0.9, h=s * 0.25, thick=0.2, step=s * 0.3, kind=TRIM, fine=j.near)
        o.lathe(M, c, o.dome_profile(s * 0.44, g + H * 0.9, H * 0.05), 14, SHEET)
        y = g + H * 0.95
        M.box(c, (1, 0), (0.04, 0.04), y - 0.1, g + H, GILT)
        for k, b in enumerate((0.16, 0.12, 0.08)):
            z = y + (H * 0.05) * (0.2 + 0.28 * k)
            o.lathe(M, c, [(0, z - b * s), (b * s, z), (0, z + b * s)], 8, GILT, crease=3)
        return g + H, False, False
    pencil = kind == "pencil"
    n = 16 if pencil else 8
    lathe = lambda pr, k=BLANK, cr=0.4: o.lathe(M, c, pr, n, k, crease=cr)
    o.slab(M, o.square(c, d, r * 1.35), y0, g + H * 0.13, BLANK)
    lathe([(r * 1.35, g + H * 0.13), (r, g + H * 0.19)], BLANK)
    stops = (0.50, 0.66) if H > 32 or not pencil else (0.62,)
    y, rr = g + H * 0.18, r
    for f in stops:
        z = g + H * f
        lathe([(rr, y), (rr * 0.95, z - rr * 0.9)], BLANK)
        lathe([(rr * 0.95, z - rr * 0.95), (rr * 1.15, z - rr * 0.6), (rr * 1.5, z - rr * 0.12), (rr * 1.62, z), (rr * 1.62, z + 0.12), (rr * 1.62, z + 0.95), (rr * 1.5, z + 0.95), (rr * 1.5, z + 0.1), (0, z + 0.1)], TRIM, 0.35)
        y, rr = z, rr * (0.92 if pencil else 0.78)
    z = g + H * (0.78 if pencil else 0.82)
    if pencil:
        lathe([(rr, y), (rr * 0.95, z)], BLANK)
        lathe([(rr * 1.12, z - 0.1), (rr * 1.14, z + 0.15), (0, g + H * 0.965)], SHEET, 0.5)
    else:
        for i in range(8):
            a = i * o.TAU / 8
            o.lathe(M, (c[0] + math.cos(a) * rr * 0.85, c[1] + math.sin(a) * rr * 0.85), [(rr * 0.12, y), (rr * 0.1, z)], 6, TRIM)
        lathe([(rr * 0.35, y), (rr * 0.35, z)], BLANK)
        lathe([(rr * 0.9, z - rr * 0.2), (rr * 1.15, z), (rr * 1.15, z + 0.15), (rr * 0.8, z + 0.16)], TRIM)
        o.lathe(M, c, o.onion_profile(rr * 0.75, z + 0.1, H * 0.14), 16, SHEET)
    crescent(M, c, g + H * 0.955, H * 0.045 + 0.4, d)
    return g + H, False, False


def crescent(M, c, y, h, d=(1, 0)):
    """A post with a new moon on it."""
    M.box(c, d, (0.04, 0.04), y, y + h * 0.6, GILT)
    o.lathe(M, c, [(0, y + h * 0.1), (h * 0.09, y + h * 0.2), (0, y + h * 0.3)], 8, GILT, crease=3)
    r, k = h * 0.24, []
    n = o.out(d)
    for s in (1, -1):
        for i in range(8):
            t0, t1 = [math.pi / 2 + 0.45 + (o.TAU - 0.9) * (i + e) / 8 for e in (0, 1)]
            w0, w1 = [r * 0.42 * math.sin((i + e) / 8 * math.pi) for e in (0, 1)]
            P = lambda t, q: (c[0] + d[0] * math.cos(t) * q + n[0] * 0.03 * s, y + h * 0.78 + math.sin(t) * q, c[1] + d[1] * math.cos(t) * q + n[1] * 0.03 * s)
            f = [P(t0, r - w0), P(t0, r), P(t1, r), P(t1, r - w1)]
            M.face(f if s > 0 else f[::-1], (n[0] * s, 0, n[1] * s), GILT)


def mosque(j, M, look, rng):
    """A hall with a great dome on a drum, small domes round it, a porch, and minarets at the corners."""
    g, A = j.ground, j.poly.area
    parts = j.tags.get("parts")
    c, r0 = middle(j)
    ang, L, W = roofs.principal(j.poly)
    d = (math.cos(ang), math.sin(ang))
    from . import churches, mosques
    if look.tower == "pencil" and mosques.fits(j):
        return mosques.raise_mosque(j, M, look, rng)
    if look.dome == "naves" and j.laser is None and not parts:
        return mosques.naves(j, M, look)
    front = street(j)
    if parts and j.laser is None:
        T = ms.from_parts(j, parts, j.height)
        for m in T:
            q = (m.poly.centroid.x, m.poly.centroid.y)
            if m.role in ("pole", "column", "tower") and m.eave - g > 12 and m.poly.area < 30:
                minaret(j, M, look, rng, q, m.peak - g, math.sqrt(m.poly.area / math.pi))
            elif m.role == "drum" and m.cap:
                churches.cupola(j, M, T, m, look, front)
            elif m.role != "pole":
                S = ms.sides(j, T, m, None, M, BLANK)
                ms.roof(j, M, m, 0.1, j.near)
                for s in S:
                    if not s.party:
                        churches.flank(j, M, m, s, look, False) if j.near else None
        return max(m.peak for m in T), False, False
    H = float(np.clip(0.5 * min(L, W) + 2, 4, 17))
    if j.laser is not None:
        H = max(float(np.percentile(j.laser[2], 45)) - g, 3.5)
    elif mapped(j):
        H = float(np.clip(mapped(j) * (0.5 if mapped(j) > 1.6 * H else 0.75), 3.5, 24))
    m = flat(j.poly, j.base - 0.4, g + H)
    S = ms.sides(j, [m], m, None, M, BLANK)
    for t in roofs.triangles(j.poly):
        B._slope(M, t, (0, 0, g + H - 0.5))
    if j.near:
        for s in S:
            if s.party or s.L < 1.5:
                continue
            ahead = float(np.dot(o.out(s.d), front)) > 0.9
            churches.row_of(M, s, look, m)
            o.cornice(M, [s.a, o.at(s.a, s.d, s.L)], s.eave, 0.45, 0.35)
            if ahead and s.L > 8:
                k = min(7, max(3, int(s.L / 3.4)))
                w = min(s.L, 3.4 * k)
                h = min(H * 0.62, 5.0)
                a = o.at(s.a, s.d, (s.L - w) / 2)
                for i in range(k + 1):
                    o.column(M, o.at(a, s.d, min(max(i * w / k, 0.3), w - 0.3), 2.8), g + 0.2, g + h * 0.7, 0.16, "doric", s.d, sides=8, fine=False)
                b = o.at(a, s.d, 0, 2.8)
                for i in range(k):  # arches between them and a little dome over each
                    x = (i + 0.5) * w / k
                    o.lathe(M, o.at(a, s.d, x, 1.4), o.dome_profile(1.3, g + h, 1.0, 6), 14, SHEET)
                M.ledge(o.at(b, s.d, 0), o.at(b, s.d, w), g + h * 0.7, g + h, 0.25, back=0.25)
                M.level([a, o.at(a, s.d, 0, 2.9), o.at(a, s.d, w, 2.9), o.at(a, s.d, w)], g + h, LEVEL)
                o.door(M, s.a, s.d, s.L / 2, 1.8, g + 0.2, 3.2, 2, steps=1, y_ground=j.base)
    p = j.poly.representative_point() if not j.poly.contains(shapely.Point(c)) else shapely.Point(c)
    c = (p.x, p.y)
    R = min(0.36 * min(L, W), 0.9 * p.distance(j.poly.exterior), 15.0)
    top = g + H
    if R > 1.4:
        low = look.dome == "low"
        dr = R * (0.34 if low else 0.55)
        o.drum(M, c, R, g + H - 0.6, g + H + dr, 12 if R > 4 else 8, j.near)
        rise = R * (0.78 if low else 1.05)
        pr = o.dome_profile(R * 0.99, g + H + dr, rise, 10)
        if not low:
            pr = [(R, g + H + dr), (R * 1.05, g + H + dr + rise * .18), (R * 1.0, g + H + dr + rise * .4), (R * .82, g + H + dr + rise * .64), (R * .52, g + H + dr + rise * .84), (R * .2, g + H + dr + rise * .96), (0, g + H + dr + rise * 1.06)]
        o.lathe(M, c, pr, max(20, o.sides_for(R, j.near)), SHEET)
        top = g + H + dr + rise
        crescent(M, c, top - 0.1, R * 0.32 + 0.6, d)
        top += R * 0.32 + 0.6
        if A > 420:
            for a, b in ((-1, -1), (-1, 1), (1, 1), (1, -1)):
                e = R * 1.22
                q = (c[0] + (d[0] * a - d[1] * b) * e, c[1] + (d[1] * a + d[0] * b) * e)
                if j.poly.contains(shapely.Point(q).buffer(R * 0.34)):
                    o.lathe(M, q, [(R * 0.36, g + H - 0.6), (R * 0.36, g + H + R * 0.12)] , 16, TRIM)
                    o.lathe(M, q, o.dome_profile(R * 0.36, g + H + R * 0.12, R * 0.33, 6), 16, SHEET)
    if A > 110:
        n = 1 if A < 900 else 2 if A < 2600 or look.tower != "pencil" else 4
        h = max(mapped(j) or 0, float(np.clip(1.9 * H + 9, 15, 62)))
        r = float(np.clip(h * 0.035, 0.7, 1.9))
        q = ms.corners(shapely.minimum_rotated_rectangle(j.poly))
        k = sorted(range(4), key=lambda i: -float(q[i] @ front))
        for i in k[:n]:
            e = q[i] + (np.array(c) - q[i]) / np.hypot(*(np.array(c) - q[i])) * r * 1.6
            minaret(j, M, look, rng, (float(e[0]), float(e[1])), h, r)
        top = max(top, g + h)
    return top, j.laser is not None, False


def _arms(poly, ang: float) -> list:
    """An outline that closes round a court, cut through the middle of its sides, so that every piece can carry a roof with one ridge."""
    out = [poly]
    for hole in poly.interiors:
        c, r = shapely.Polygon(hole).centroid, math.sqrt(poly.envelope.area) + poly.length
        for a in (ang, ang + math.pi / 2):
            d = (math.cos(a) * r, math.sin(a) * r)
            line = shapely.LineString([(c.x - d[0], c.y - d[1]), (c.x + d[0], c.y + d[1])])
            out = [q for g in out for q in shapely.ops.split(g, line).geoms if q.area > 4]
    return [q for g in out for q in _straight(g)]


def _straight(poly, deep: int = 0) -> list:
    """A gallery that turns corners, cut at each of them by the shortest way across, until every piece is a plain oblong: Seoul's goes round three sides of the throne hall's court."""
    from . import eastern
    poly = shapely.Polygon(shapely.make_valid(poly).simplify(.4).exterior) if poly.geom_type == "Polygon" else poly
    if deep > 24 or eastern.oblong(poly) or poly.area < 30:
        return [poly]
    P = np.asarray(shapely.geometry.polygon.orient(poly).exterior.coords)[:-1, :2]
    n, best = len(P), None
    for i in range(n):
        a, b, c = P[i - 1], P[i], P[(i + 1) % n]
        u, v = (b - a) / max(np.hypot(*(b - a)), 1e-9), (b - c) / max(np.hypot(*(b - c)), 1e-9)
        if u[0] * -v[1] - u[1] * -v[0] > -.35:  # (it turns outward, or hardly at all)
            continue
        for d in (u, v):
            ray = shapely.LineString([b + d * .02, b + d * 400]).intersection(poly)
            ray = min(shapely.get_parts(ray), key=lambda q: q.distance(shapely.Point(b)), default=None)
            if ray is None or ray.geom_type != "LineString" or ray.distance(shapely.Point(b)) > .1:
                continue
            parts = [q for q in shapely.get_parts(poly.difference(shapely.LineString([b - d * .02, np.array(ray.coords[-1]) + d * .05]).buffer(.01))) if q.area > 4]
            if len(parts) > 1 and (best is None or ray.length < best[0]):
                best = ray.length, parts
    return [r for q in best[1] for r in _straight(q, deep + 1)] if best else [poly]


def temple(j, M, look, rng):
    """East Asia's tiers of sweeping roofs, Siam's steep ones, India's towers."""
    g, A = j.ground, j.poly.area
    ang, L, W = roofs.principal(j.poly)
    c, r0 = middle(j)
    d = (math.cos(ang), math.sin(ang))
    name = j.tags.get("name") or ""
    H = mapped(j) or (float(np.max(j.laser[2])) - g if j.laser is not None else None)
    near = j.near
    y0 = j.base - 0.4
    if look.tower == "shikhara":
        body = float(np.clip(0.4 * W + 2, 3, 9))
        ordinary(j, M, rng, height=body, shape="flat", min_height=0)
        R = float(np.clip(0.3 * W, 1.2, 7))
        h = (H - body) if H and H > body + 2 else R * 3.6
        P = [(1, 0), (0.98, .12), (.92, .3), (.8, .5), (.62, .7), (.42, .86), (.3, .92)]
        o.lathe(M, c, [(R * a, g + body - 0.2 + h * b) for a, b in P], 20, BLANK, crease=1, lobes=10, depth=0.14)
        o.lathe(M, c, [(R * .3, g + body + h * .92), (R * .46, g + body + h * .945), (R * .3, g + body + h * .97), (0, g + body + h)], 16, SHEET, crease=2)
        for a in (-1, 1):
            q = (c[0] + d[0] * a * min(L * .32, R * 2.4), c[1] + d[1] * a * min(L * .32, R * 2.4))
            if j.poly.contains(shapely.Point(q)):
                o.lathe(M, q, [(R * .5 * x, g + body - .2 + h * .5 * z) for x, z in P] + [(0, g + body + h * .52)], 16, BLANK, crease=1, lobes=8, depth=0.14)
        return g + body + h, False, False
    if look.tower == "chedi" and (ms.rounded(j.poly) or re.search("stupa|chedi|pagoda|เจดีย์", name, re.I)):
        h, R = H or r0 * 2.6, r0
        P = [(1, 0), (1, .05), (.9, .06), (.9, .12), (.78, .13), (.78, .2), (.62, .21), (.6, .32), (.5, .44), (.3, .52), (.28, .54), (.3, .56), (.2, .57), (.12, .7), (.05, .85), (0, 1)]
        o.lathe(M, c, [(R * a, y0 if i == 0 else g + h * b) for i, (a, b) in enumerate(P)], o.sides_for(R, near), GILT if H and H > 15 else TRIM, crease=0.7)
        return g + h, False, False
    hall = j.tags.get("eastern")
    if hall and hall.get("keep"):
        from . import tenshu
        return tenshu.raise_keep(j, M, rng)
    if hall and hall.get("dzong"):
        from . import dzong
        return dzong.raise_block(j, M, rng)
    if hall and hall.get("bagan"):
        from . import bagan
        return bagan.raise_temple(j, M, rng)
    if hall and hall.get("steps"):
        from . import terrace
        terrace.build(M, hall, g, y0, near)
        return g + hall["height"], False, False
    if hall and hall.get("stand") is not None:
        lift, own = hall["stand"], {k: v for k, v in hall.items() if k not in ("stand", "foot", "over")}
        over = hall["over"]
        if lift > .4 and hall["foot"] is not None:  # the block of a gate, or the stone a hall stands on
            gate = lift > 6 and hall["foot"].area > 1.25 * over.area
            P = ms.corners(hall["foot"].simplify(.1))
            o.slab(M, P, y0, g + lift, BLANK if gate else TRIM)
            if near and lift > 1.4 and hall["foot"].area > 1.12 * over.area:
                o.balustrade(M, np.array(P) - o.mitre(P, True) * .3, g + lift, h=1.1, closed=True, fine=False, every=2.4, budget=900)
        if over.area > 6:
            kin = replace(j, poly=over, ground=g + lift, base=g + lift - .1, height=hall["height"], tags={**j.tags, "height": hall["height"], "eastern": own}, edges=None)
            return temple(kin, M, look, rng)
        return g + lift, False, False
    slim = (H or 0) / math.sqrt(A) > 1.3 and not hall
    if slim or re.search(r"pagoda|tower|塔|tahoto|stupa", name, re.I) and A < 500:  # a pagoda
        side = math.sqrt(A)
        told = int(j.tags.get("num_floors") or 0)
        n = told if told in (3, 5, 7, 9, 11, 13) else 5 if re.search("五重|5-?stor|five", name, re.I) or (H or side * 3.2) > side * 2.2 else 3
        h = H or side * 3.2
        s = side * (.29 if j.where == "japan" else .34)  # (the outline on the map is that of its eaves)
        eight = len(j.poly.exterior.coords) > 7
        y, step = g + 0.6, (h * 0.8) / n
        o.slab(M, o.square(c, d, s * 1.45), y0, g + 0.6, TRIM)
        for k in range(n):
            w = s * (1 - 0.075 * k)
            q = o.ngon(c, w * 1.08, 8, ang + math.pi / 8) if eight else o.square(c, d, w)
            o.slab(M, q, y, y + step * (1 if k < n - 1 else .78), BLANK)  # (the last one ends under its roof)
            if near and k:  # a gallery round each storey but the first, too narrow to walk on
                o.slab(M, o.ngon(c, w * 1.32, 8, ang + math.pi / 8) if eight else o.square(c, d, w * 1.22), y + step * .06, y + step * .10, ACCENT)
                rail, y2 = (o.ngon(c, w * 1.30, 8, ang + math.pi / 8) if eight else o.square(c, d, w * 1.2)), y + step * .10
                for up in (.45, .9):
                    up = y2 + min(up, step * .24 * up / .9)
                    o.moulding(M, rail, [(-.04, up), (.05, up), (.05, up + .09), (-.04, up + .09), (-.04, up)], True, ACCENT)
                for i, p in enumerate(rail):
                    o.slab(M, o.square(p, d, .06), y2, y2 + min(1.05, step * .28), ACCENT)
            for i in range(len(q)):
                a, b = np.array(q[i]), np.array(q[(i + 1) % len(q)])
                l = math.hypot(*(b - a))
                dd = (b - a) / l
                if near:
                    for u in (0.02, 0.98) if eight else (0.02, 0.33, 0.67, 0.98):
                        M.ledge(o.at(a, dd, l * u - 0.12), o.at(a, dd, l * u + 0.12), y, y + step * 0.72, 0.1, kind=ACCENT, ends=False)
                    o.opening(M, a, dd, l / 2, l * 0.26, y + 0.1, y + step * 0.62, 0, TIMBER, frame=0.08, proud=0.08)
            sweep_roof(M, q, y + step * 0.74, w * .82, w * (.46 if k < n - 1 else 1.1), 0.0 if k == n - 1 else 0.86, near)
            y += step
        z = y + s * 0.35
        o.lathe(M, c, [(s * .16, z - s * .3), (s * .2, z), (s * .05, z + .1), (s * .05, g + h)], 8, IRON, crease=0.8)
        for k in range(6):
            o.lathe(M, c, [(0, z + (g + h - z) * (.2 + .1 * k)), (s * (.17 - .015 * k), z + (g + h - z) * (.22 + .1 * k)), (0, z + (g + h - z) * (.24 + .1 * k))], 10, IRON, crease=3)
        return g + h, j.laser is not None, False
    if hall and not eastern.oblong(j.poly):  # a gallery round a court
        h = min(H or 7, 10)
        return max(temple(replace(j, poly=q, height=h, edges=None, tags={**j.tags, "height": h, "eastern": {**hall, "great": False, "height": h}}), M, look, rng)[0] if eastern.oblong(q) else ordinary(replace(j, poly=q), M, rng, height=.68 * h, rise=.32 * h, shape="gabled", min_height=0)
                   for q in _arms(j.poly, ang)), False, False
    # a hall: walls set back behind posts, one or two sweeping roofs
    two = hall["great"] if hall else A > 330
    eave = min(hall["eave"], .7 * (H or 99)) if hall and hall.get("eave") else float(np.clip((.13 * W + 3.4) if hall else (H or 0) * 0.45 if H else 0.22 * W + 2.4, 2.8, 9))
    rect = shapely.minimum_rotated_rectangle(j.poly)
    q = [tuple(p) for p in ms.corners(rect if A > 0.7 * rect.area else j.poly.convex_hull.simplify(0.4))]
    grand = bool(hall and hall["great"])
    inner = [tuple(p) for p in np.array(q) - o.mitre(q, True) * min(2.6 if grand else 1.5, 0.1 * W)]
    o.slab(M, q, y0, g + 0.5, TRIM)
    o.slab(M, inner, g + 0.4, g + eave + 0.6, BLANK)
    for i in range(len(q)):
        a, b = np.array(q[i]), np.array(q[(i + 1) % len(q)])
        l = math.hypot(*(b - a))
        if l < 1.5 or not near:
            continue
        dd = (b - a) / l
        k = max(1, round(l / 3.2))
        if grand:  # an odd number of bays, eleven at most, and the middle one half as wide again
            k = max(3, min(11, int(l / 5.2) // 2 * 2 + 1))
        wide = np.ones(k)
        wide[k // 2] = 1.5 if grand else 1
        at_ = np.r_[0, np.cumsum(wide)] / wide.sum()
        thick = .17 if not grand else float(np.clip(.055 * eave, .2, .5))
        for e in range(k):
            o.lathe(M, o.at(a, dd, l * at_[e] + (.3 if e == 0 or not grand else 0), -0.35), [(thick, g + 0.5), (thick * .94, g + eave)], 12 if grand else 8, ACCENT)
            if grand and e == k - 1:
                o.lathe(M, o.at(a, dd, l - .3, -0.35), [(thick, g + 0.5), (thick * .94, g + eave)], 12, ACCENT)
            if e not in (0, k - 1) or k < 3:
                ia, ib = np.array(inner[i]), np.array(inner[(i + 1) % len(q)])
                il = math.hypot(*(ib - ia))
                if grand:  # four leaves to a bay, red below and dark lattice above, in the shade of the porch
                    bay = il * (at_[e + 1] - at_[e])
                    y0_, y1_, one = g + .6, g + eave * .8, bay * .21
                    for m in range(4):
                        u = il * (at_[e] + at_[e + 1]) / 2 + (m - 1.5) * bay * .235
                        o.opening(M, ia, dd, u, one, y0_, y1_, 0, ACCENT, frame=0)
                        o.opening(M, ia, dd, u, one * .74, y0_ + .40 * (y1_ - y0_), y1_ - .25, 0, HOLE, frame=0, o=.03)
                else:
                    o.opening(M, ia, dd, il * (e + 0.5) / k, min(1.7, il / k * 0.7), g + 0.6, g + eave * 0.78, 0, TIMBER, frame=0.1)
        M.ledge(o.at(a, dd, 0, -0.5), o.at(a, dd, l, -0.5), g + eave - 0.35, g + eave, 0.1, kind=ACCENT, ends=False)
        if hall and hall.get("painted"):
            deep, held = min(.17 * eave, 1.5), float(np.clip(.12 * eave, .5, 1.15)) if grand and near else 0.0
            for low, high, clear in ((deep, .56 * deep, -.36), (.48 * deep, .0, -.32)):  # two beams, one over the other, and the upper stands out
                o.painted(M, o.at(a, dd, 0, clear), o.at(a, dd, l, clear), g + eave - held - low, g + eave - held - high, k)
            if held:
                o.dougong(M, o.at(a, dd, 0, -.32), o.at(a, dd, l, -.32), g + eave - held, g + eave + .12, 1.0)
    if look.tower == "chedi":  # Siam: two or three steep gables, one out of the other
        rise = W / 2 * 1.15
        y = g + eave
        for k in range(3):
            f = 1 - 0.2 * k
            p = shapely.affinity.scale(shapely.Polygon(q), f + 0.05 if L >= W else f, f + 0.05, origin=c)
            m = gable(p, y + rise * 0.18 * k, y + rise * 0.18 * k + 0.02, rise * f, ang)
            ms.sides(j, [m], m, None, M, TRIM)
            ms.roof(j, M, m, 0.5, near)
            if near:
                for e in (-1, 1):
                    z = (c[0] + d[0] * e * L / 2 * (f + .05), c[1] + d[1] * e * L / 2 * (f + .05))
                    o.tent(M, o.square(z, d, 0.12), m.peak - 0.1, (z[0] + d[0] * e * .5, m.peak + rise * .22, z[1] + d[1] * e * .5), GILT)
        return y + rise * 1.4, False, False
    y = g + eave
    if two:
        # over a great hall the lower roof is a narrow one, a third of the upper; brackets fill what there is of a wall between the two
        rise, inn, inner_, high = (.095, .115, .74, .168) if grand and hall else (.17, .17, .62, .24)
        sweep_roof(M, q, y, min(3.0 if grand else 1.7, .12 * W), W * rise, inner_, near)
        q2 = [tuple(p) for p in np.array(q) - o.mitre(q, True) * W * inn]
        o.slab(M, q2, y + W * 0.03, y + W * high + .02, BLANK)  # (no higher than the slope over it, which lies low there: a red line ran along Peking's upper roof)
        for a, b in zip(q2, q2[1:] + q2[:1]) if near and hall and hall.get("painted") else ():
            l = math.dist(a, b)
            dd = np.array([b[0] - a[0], b[1] - a[1]]) / l
            held = float(np.clip(.032 * W, .5, 1.2)) if grand else 0.0
            o.painted(M, o.at(a, dd, 0, .06), o.at(a, dd, l, .06), y + W * high - held - min(.05 * W, 1.5), y + W * high - held - .05, max(1, round(l / 3.2)))
            if held:
                o.dougong(M, o.at(a, dd, 0, .06), o.at(a, dd, l, .06), y + W * high - held - .05, y + W * high + .12, 1.0)
        q, y = q2, y + W * high
    pitch = look.pitch
    if hall and H:  # as steep as it takes to come to the height that is known
        pitch = float(np.clip((g + H - y - .9) / (.875 * (roofs.principal(shapely.Polygon(q))[2])), .36, .95))
    if hall and hall["great"] and look.pitch and (hall.get("hipped")) and len(q) == 4:
        return wudian(M, q, y, (g + H - y - .9) if H else .3 * W, near), j.laser is not None, False
    top = irimoya(j, M, q, y, pitch, near)
    return top, j.laser is not None, False


def sweep_roof(M, q, y, over, rise, inner, near):
    """A skirt of roof round a storey, its slope flattening toward an eave that lifts at the corners. `inner` is where it ends, 0 for a point."""
    p = np.array(q, float)
    c = p.mean(0)
    m = o.mitre(p, True)
    n = len(p)
    rings_ = []
    deep = shapely.Polygon(p).area / max(float(np.hypot(*(np.roll(p, -1, 0) - p).T).sum()), .1) * 2  # from its middle to its walls
    run, drop = over + deep * (1 - inner), min(.3 * over, .4 * rise)
    for f in (1.0, 0.55, 0.0, -1.0):  # it eases toward the eave, as a cloth hangs, and is steepest where it meets the wall above
        s = over * (1 - f) / run if f >= 0 else 1.0
        rings_.append((p + m * over * f if f >= 0 else c + (p - c) * inner, y - drop + (rise + drop) * (.62 * s + .38 * s * s)))
    lift = max(min(over, 1.4) * 0.34, min(.034 * float(np.hypot(*(np.roll(p, -1, 0) - p).T).mean()), 1.05))  # three to five hundredths of its length
    for i in range(n):
        k = (i + 1) % n
        S = 5 if near else 1
        for a in range(3):
            (r0, y0), (r1, y1) = rings_[a], rings_[a + 1]
            for s in range(S):
                t0, t1 = s / S, (s + 1) / S
                h = lambda t, a_: lift * (abs(2 * t - 1) ** 3) * (1.0, 0.74, 0.34, 0.0)[a_]  # (the whole corner of the slope sweeps up, not its rim alone)
                A0, A1 = r0[i] + (r0[k] - r0[i]) * t0, r0[i] + (r0[k] - r0[i]) * t1
                B0, B1 = r1[i] + (r1[k] - r1[i]) * t0, r1[i] + (r1[k] - r1[i]) * t1
                o.pane(M, [(A0[0], y0 + h(t0, a), A0[1]), (A1[0], y0 + h(t1, a), A1[1]), (B1[0], y1 + h(t1, a + 1), B1[1]), (B0[0], y1 + h(t0, a + 1), B0[1])], PITCHED, (c[0], y - 50, c[1]))
                if a == 0:
                    e = float(np.clip(.11 * over, .16, .32))
                    # the underside follows the edge up at the corners and ends in the wall
                    g0, g1 = p[i] + (p[k] - p[i]) * t0, p[i] + (p[k] - p[i]) * t1
                    o.pane(M, [(A0[0], y0 + h(t0, 0) - e, A0[1]), (A1[0], y0 + h(t1, 0) - e, A1[1]), (g1[0], y + .02, g1[1]), (g0[0], y + .02, g0[1])], TIMBER, (c[0], y + 60, c[1]))
                    o.pane(M, [(A0[0], y0 + h(t0, 0) - e, A0[1]), (A1[0], y0 + h(t1, 0) - e, A1[1]), (A1[0], y0 + h(t1, 0), A1[1]), (A0[0], y0 + h(t0, 0), A0[1])], TIMBER, (c[0], y0, c[1]))


def wudian(M, q, y, rise, near) -> float:
    """The roof kept for the greatest halls of China: four slopes, steep under the ridge and easing toward the eave, ridges of tiles down its hips, and a dragon that bites each end of the top one."""
    p = np.array(q, float)
    ang, L, W = roofs.principal(shapely.Polygon(p))
    d = np.array([math.cos(ang), math.sin(ang)])
    e, c = np.array([-d[1], d[0]]), p.mean(0)
    over = float(np.clip(.11 * W, 1.0, 3.2))
    half = L / 2 - W / 2 * .86  # (the ridge is drawn out a little beyond where even slopes would end it)
    corner = [c + d * s * (L / 2 + over) + e * t * (W / 2 + over) for s, t in ((-1, -1), (1, -1), (1, 1), (-1, 1))]
    wall = [c + d * s * (L / 2 - .1) + e * t * (W / 2 - .1) for s, t in ((-1, -1), (1, -1), (1, 1), (-1, 1))]  # (its underside ends in the wall itself: nothing to see through at any corner)
    ends = [c + d * s * half for s in (-1, 1, 1, -1)]
    n, S = (8, 10) if near else (3, 2)
    y0 = y - .30 * over
    high = rise + .30 * over
    lift = lambda l: min(.034 * l, 1.9)
    level = lambda t: y0 + high * (.56 * t + .44 * t * t)

    def at(i, u, t):
        """u along the eave of slope i, t up it."""
        a, b, a1, b1 = corner[i], corner[(i + 1) % 4], ends[i], ends[(i + 1) % 4]
        x = (a + (b - a) * u) * (1 - t) + (a1 + (b1 - a1) * u) * t
        up = lift(float(np.hypot(*(b - a)))) if i % 2 == 0 else lift(L)
        return float(x[0]), level(t) + up * abs(2 * u - 1) ** 3.2 * (1 - t) ** 3, float(x[1])
    for i in range(4):
        for k in range(n):
            for m in range(S):
                t0, t1, u0, u1 = k / n, (k + 1) / n, m / S, (m + 1) / S
                o.pane(M, [at(i, u0, t0), at(i, u1, t0), at(i, u1, t1), at(i, u0, t1)], PITCHED, (c[0], y - 60, c[1]))
        for m in range(S):  # the edge of the eave, and its dark underside
            a, b = at(i, m / S, 0), at(i, (m + 1) / S, 0)
            o.pane(M, [(a[0], a[1] - .3, a[2]), (b[0], b[1] - .3, b[2]), b, a], PITCHED, (c[0], a[1], c[1]))
            g0, g1 = (wall[i] + (wall[(i + 1) % 4] - wall[i]) * v for v in (m / S, (m + 1) / S))
            o.pane(M, [(a[0], a[1] - .3, a[2]), (b[0], b[1] - .3, b[2]), (g1[0], y + .1, g1[1]), (g0[0], y + .1, g0[1])], TIMBER, (c[0], y + 60, c[1]))
    top, r = y0 + high, float(np.clip(.016 * W, .16, .42))
    for i in range(4) if near else ():  # the ridges down its hips, and the little row of beasts at their ends
        P = np.array([at(i, 0, t) for t in np.linspace(.02, 1, 10)])
        for a, b in zip(P, P[1:]):
            s = b - a
            s = np.array([-s[2], s[0]]) / max(np.hypot(s[0], s[2]), 1e-6) * r
            A = [(a[0] + k * s[0], a[1] + v, a[2] + k * s[1]) for k, v in ((-1, -.1), (-.7, 2.2 * r), (.7, 2.2 * r), (1, -.1))]
            B = [(b[0] + k * s[0], b[1] + v, b[2] + k * s[1]) for k, v in ((-1, -.1), (-.7, 2.2 * r), (.7, 2.2 * r), (1, -.1))]
            for v in range(3):
                o.pane(M, [A[v], A[v + 1], B[v + 1], B[v]], PITCHED, tuple((a + b) / 2 - (0, .1, 0)))
        out_ = corner[i] - ends[i]
        out_ = out_ / np.hypot(*out_)
        for k in range(int(np.clip(W / 3.4, 3, 10))):
            q_ = at(i, 0, .035 + .022 * k)
            o.cut_out(M, (q_[0], q_[2]), out_, q_[1] + 2 * r - .04, .72, o.BEAST, .24)
    M.box(c, d, (half, r * 1.1), top - .2, top + 3.2 * r, PITCHED)
    for s in (-1, 1):
        z = c + d * s * (half - .05 * W)
        big = float(np.clip(.085 * W, .8, 3.4))
        if near:
            o.cut_out(M, z, -d * s, top - .1, big * 1.15, o.DRAGON, max(2.6 * r, .22 * big))
        else:
            M.box(z, d, (big * .36, r * 1.35), top, top + big, PITCHED)
    return top + 3.2 * r


def irimoya(j, M, q, y, pitch, near):
    """The hip-and-gable roof: skirts on four sides, and a gable standing in the middle of them."""
    p = shapely.Polygon(q)
    ang, L, W = roofs.principal(p)
    if len(q) != 4:
        m = hip(p, y - 0.1, y, pitch * 1.1)
        ms.roof(j, M, m, 1.0, near)
        return m.peak
    sweep_roof(M, q, y, min(1.9, 0.13 * W), W * 0.19 * pitch * 2, 0.66, near)
    c = np.array([p.centroid.x, p.centroid.y])
    d = np.array([math.cos(ang), math.sin(ang)])
    g = shapely.Polygon(o.square(c, d, L / 2 - W * 0.17, W * 0.33))
    y1 = y + W * 0.19 * pitch * 2 * 0.98
    m = gable(g, y1 - 0.5, y1 - 0.15, W * 0.33 * pitch * 1.5, ang)
    ms.sides(j, [m], m, None, M, BLANK if j.tags.get("eastern") else TRIM)
    ms.roof(j, M, m, 0.45, near)
    cap = PITCHED if j.tags.get("eastern") else IRON  # (the ridge is laid of the same tiles)
    a, b = c - d * (L / 2 - W * 0.17), c + d * (L / 2 - W * 0.17)
    M.box(c, d, (L / 2 - W * 0.17 + 0.4, 0.22), m.peak - 0.15, m.peak + 0.38, cap)
    hall = j.tags.get("eastern") or {}
    for e, s in ((a - d * .35, 1), (b + d * .35, -1)):
        if near and hall.get("painted") and max(L, W) > 9:  # dragons, where halls are painted: China and Korea
            big = float(np.clip(.10 * W, .9, 2.4))
            o.cut_out(M, e + d * s * .3 * big, d * s, m.peak - .05, big, o.DRAGON, .20 * big + .1)
        else:
            M.box(e, d, (0.2, 0.34), m.peak - 0.1, m.peak + 0.95, cap)
    return m.peak + 0.9


# ------------------------------------------------------------------------------------------------ works

def platform(j, M, look, rng):
    """A mapped base no higher than a table: steps, not a house."""
    H = mapped(j) or 0.6
    q = ms.corners(j.poly)
    n = max(1, round(H / 0.33))
    w = min(0.45, 0.12 * math.sqrt(j.poly.area))
    o.moulding(M, q, [(0, j.base - 0.4)] + [v for i in range(n) for v in ((-w * i, j.ground + H * (i + 1) / n), (-w * (i + 1), j.ground + H * (i + 1) / n))], True)
    top = [tuple(p) for p in np.array(q) - o.mitre(q, True) * w * (n - 1)]
    if shapely.Polygon(top).is_valid:
        M.level(top, j.ground + H - 0.005, TRIM)
    return j.ground + H, False, True


def _ceiling(M, p, y) -> None:
    """What hangs under a great flat canopy: ribs across it, and a row of flat lamps in every other bay."""
    d = np.array(axis(p))
    e = np.array([-d[1], d[0]])
    q = np.asarray(shapely.get_coordinates(p))
    c = q.mean(0)
    u, v = (q - c) @ d, (q - c) @ e
    n = min(60, max(2, int(np.ptp(u) / 2.6)))
    s = np.ptp(u) / n
    for i in range(n):
        for k in (0.0, .5) if i % 2 else (0.0,):
            x = u.min() + s * (i + .5 + k)
            a, b = c + d * x + e * v.min(), c + d * x + e * v.max()
            for ln in shapely.get_parts(p.intersection(shapely.LineString([a, b]))):
                if ln.length < 1:
                    continue
                if not k:
                    m = ln.interpolate(.5, normalized=True)
                    M.box((m.x, m.y), e, (ln.length / 2, .06), y - .22, y, TRIM, under=True)
                else:
                    for w in np.arange(2.0, ln.length - 1, 4.0):
                        m = ln.interpolate(w)
                        M.box((m.x, m.y), e, (.55, .09), y - .05, y + .01, LAMP, under=True)


def canopy(j, M, look, rng):
    """A roof on posts, open all round."""
    A, g = j.poly.area, j.ground
    H = mapped(j) or (j.height if j.laser is not None else 2.7 if A < 45 else 3.6 if A < 160 else 5.2)
    H = float(np.clip(H, 2.3, 40))
    t = 0.16 if A < 45 else 0.24 if A < 160 else 0.8
    p = j.poly.simplify(0.2)
    if j.tags.get("leans"):  # a glass awning along a row of shops hangs on their walls: a thin edge of steel, a rib every two metres, no posts
        H, q = float(np.clip(H, 2.9, 3.5)), ms.corners(p)
        o.moulding(M, q, [(0, g + H - .12), (0, g + H)], True)
        for v in roofs.triangles(p):
            B._slope(M, v, (0, 0, g + H - .03))
            M.K[-3:] = [B.GLASS] * 3
            M.level([tuple(x) for x in v], g + H - .05, B.GLASS, up=False)
        d = axis(p)
        W = p.area * 2 / p.length
        for i in range(-60, 61):
            rib = shapely.LineString([np.array(p.centroid.coords[0]) + np.array(d) * i * 2.1 + np.array((-d[1], d[0])) * s for s in (-3 * W, 3 * W)]).intersection(p)
            if rib.geom_type == "LineString" and rib.length > .3:
                M.box(rib.centroid.coords[0], d, (.03, rib.length / 2), g + H - .14, g + H - .04, IRON, under=True)
        return TRIM, True, True
    q = ms.corners(p)
    shape = j.tags.get("roof_shape")
    if shape is None and j.tags.get("class") in ("shelter", "bandstand"):
        shape = "hipped" if 1.25 * j.poly.area > shapely.minimum_rotated_rectangle(j.poly).area and roofs.principal(p)[1] < 1.4 * roofs.principal(p)[2] else "gabled"
    if shape in ("gabled", "hipped") or shape is None and (A < 60 and j.where in ("alps", "north", "mountain", "japan") or A < 130 and j.where in ("italy", "iberia", "greece", "balkans", "france")):  # (in an old southern town a shelter is timber and tiles, no slab)
        ang, L, W = roofs.principal(p)
        m = ms.gable(p, g + H - 0.25, g + H - 0.12, 0.28 * W, ang, hipped=shape == "hipped")
        S = ms.sides(j, [m], m, None, M, TIMBER)
        ms.roof(j, M, m, 0.3, j.near)
        ms.soffit(M, m, TIMBER)
        post, top = TIMBER, m.peak
    else:
        o.moulding(M, q, [(0, g + H - t), (0, g + H)], True)
        for v in roofs.triangles(p):
            B._slope(M, v, (0, 0, g + H))
            M.K[-3:] = [TRIM] * 3
            M.level([tuple(x) for x in v], g + H - t, BLANK, up=False)
        if A > 160 and j.near:
            _ceiling(M, p.buffer(-.35), g + H - t)
        post, top = TRIM, g + H
    if A < 200 and g - j.base > .5:  # on a slope people first level the ground: a floor of stone on a wall, never posts of unequal length
        floor = p.buffer(.35, join_style="mitre")
        r = ms.corners(floor)
        for k in range(len(r)):
            M.upright(r[k], r[(k + 1) % len(r)], j.base - .5, g + .06, g + .06, BLANK)
        for v in roofs.triangles(floor):
            M.level([tuple(x) for x in v], g + .06, BLANK)
    inn = p.buffer(-min(0.5, 0.08 * math.sqrt(A)))
    if not inn.is_empty and inn.geom_type == "Polygon":
        w = 0.07 if A < 45 else 0.13 if A < 160 else 0.2
        for a in ms.corners(inn.simplify(0.8)):
            M.box(a, axis(p), (w, w), j.base - 0.3, g + H - 0.1, post)
        ln = shapely.LinearRing(inn.exterior)
        k = int(ln.length // 7) if A > 45 else 0
        for i in range(min(k, 60)):
            a = ln.interpolate((i + 0.5) * ln.length / k)
            M.box((a.x, a.y), axis(p), (w, w), j.base - 0.3, g + H - 0.1, post)
    return top, j.laser is not None, True

def water_tower(j, M, look, rng):
    if not ms.rounded(j.poly) and j.poly.geom_type == "Polygon" and 25 < j.poly.area < 260 and j.where not in ("us_east", "us_west", "mountain", "nyc", "sf", "australia"):  # a square one stood at the river before there were pumps (Prague's four)
        return castle_tower(j, M, look, rng)
    c, r0 = middle(j)
    g = j.ground
    H = mapped(j) or (j.height if j.laser is not None else float(np.clip(r0 * 6, 16, 38)))
    old = r0 > 3 and H < 42 and rng.random() < (0.75 if j.where not in ("us_east", "us_west", "mountain", "nyc", "sf") else 0.0)
    R = max(r0, H * 0.13)
    if j.where in ("us_east", "us_west", "mountain", "nyc", "sf"):  # a steel ball or drum on legs
        t = g + H - R * 1.5
        for i in range(6):
            a = i * o.TAU / 6
            x, z = math.cos(a), math.sin(a)
            for lo, hi, kk in ((0, 1, 1.12),):
                M.box((c[0] + x * R * 0.92, c[1] + z * R * 0.92), (x, z), (0.16, 0.16), j.base - 0.4, t + 0.2, TRIM)
        for f in (0.33, 0.66):
            o.lathe(M, c, [(R * 0.93, g + (t - g) * f), (R * 0.93, g + (t - g) * f + 0.18)], 6, TRIM)
        o.lathe(M, c, [(0.6, j.base - 0.4), (0.6, t - R * 0.4)], 10, TRIM)
        o.lathe(M, c, [(0.0, t - R * 0.5), (R * 0.55, t - R * 0.38), (R * 0.9, t - R * 0.12), (R, t + 0.1), (R, t + R * 0.85), (R * 1.04, t + R * 0.88), (R * 0.6, t + R * 1.25), (0.2, t + R * 1.45), (0.0, t + R * 1.5)], 28, TRIM)
        return g + H, False, False
    s = R * (0.72 if old else 0.34)
    y = g + H * (0.66 if old else 0.6)
    o.lathe(M, c, [(s * 1.12, j.base - 0.4), (s * (1 if old else 0.9), g + H * 0.3), (s, y - R * 0.4)], 24, BLANK)
    o.lathe(M, c, [(s, y - R * 0.45), (R * 0.98, y), (R, y + 0.1), (R, g + H * 0.9), (R * 1.05, g + H * 0.905), (R * 1.05, g + H * 0.92)], 28, BLANK if old else TRIM, crease=0.5)
    o.lathe(M, c, [(R * 1.05, g + H * 0.92), (0, g + H)], 28, PITCHED if old else TRIM)
    if old and j.near:
        for i in range(8):
            a = i * o.TAU / 8
            d = (math.sin(a), -math.cos(a))
            for k, (rr, yy, h) in enumerate(((s, g + H * 0.18, 1.8), (s, g + H * 0.4, 1.8), (R, g + H * 0.76, 1.6))):
                o.opening(M, (c[0] + math.cos(a) * rr * 1.03, c[1] + math.sin(a) * rr * 1.03), d, 0, 0.7, yy, yy + h, 2, frame=0.12)
    return g + H, False, False


def silo(j, M, look, rng):
    c, r = middle(j)
    if j.poly.area > 260 or ms.compact(j.poly) < 0.7:
        return None
    H = mapped(j) or max(j.height, 0) if j.laser is not None or mapped(j) else float(np.clip(r * 4.2, 6, 28))
    g = j.ground
    o.lathe(M, c, [(r, j.base - 0.4), (r, g + H - r * 0.55)], o.sides_for(r, j.near), BLANK)
    if j.near:
        for k in range(int(min(12, H // 1.5))):
            y = g + (k + 0.6) * (H - r) / max(1, int(min(12, H // 1.5)))
            o.lathe(M, c, [(r * 1.004 + 0.07, y), (r * 1.004 + 0.07, y + 0.08)], o.sides_for(r, True), IRON)
        M.box((c[0] + r + 0.15, c[1]), (0, 1), (0.25, 0.06), g + 1, g + H - r * 0.4, IRON)
    o.lathe(M, c, [(r * 1.02, g + H - r * 0.55), (r * 0.95, g + H - r * 0.35), (r * 0.6, g + H - r * 0.1), (0, g + H)], o.sides_for(r, j.near), TRIM)
    return g + H, False, False


def tank(j, M, look, rng):
    c, r = middle(j)
    if ms.compact(j.poly) < 0.72:
        return None
    H = mapped(j) or (j.height if j.laser is not None else float(np.clip(r * 0.9, 2.5, 16)))
    g = j.ground
    n = o.sides_for(r, j.near)
    o.lathe(M, c, [(r, j.base - 0.4), (r, g + H * 0.94), (r * 1.01, g + H * 0.94), (r * 1.01, g + H * 0.955), (r * 0.5, g + H * 0.985), (0, g + H)], n, TRIM, crease=0.5)
    if j.near and r > 3:
        for k in range(1, int(H / 2.4)):
            o.lathe(M, c, [(r * 1.004 + 0.05, g + k * 2.4), (r * 1.004 + 0.05, g + k * 2.4 + 0.07)], n, TRIM)
        k = max(6, int(H * 1.6))
        for i in range(k):  # a stair winding up it
            a = i * H * 0.95 / k / (r * 0.75)
            q = (c[0] + math.cos(a) * (r + 0.45), c[1] + math.sin(a) * (r + 0.45))
            M.box(q, (-math.sin(a), math.cos(a)), (max(0.3, H * 0.95 / k / 0.75 / 2), 0.4), g + (i + 0.5) * H * 0.95 / k, g + (i + 0.5) * H * 0.95 / k + 0.06, IRON, under=True)
    return g + H, False, False


def chimney(j, M, look, rng):
    c, r0 = middle(j)
    H = mapped(j) or (j.height if j.laser is not None else 32.0)
    H = max(H, 8.0)
    r = float(np.clip(r0, H * 0.025, H * 0.075))
    g = j.ground
    if r0 > 2 * r:
        o.slab(M, o.square(c, axis(j.poly), r * 1.7), j.base - 0.4, g + H * 0.12, BLANK)
    o.lathe(M, c, [(r * 1.15, j.base - 0.4), (r, g + H * 0.1), (r * 0.66, g + H * 0.96)], o.sides_for(r, j.near), BLANK)
    o.lathe(M, c, [(r * 0.66, g + H * 0.945), (r * 0.8, g + H * 0.965), (r * 0.8, g + H * 0.99), (r * 0.7, g + H), (r * 0.5, g + H), (r * 0.5, g + H * 0.96)], o.sides_for(r, j.near), TRIM, crease=0.5)
    return g + H, False, False


def cooling_tower(j, M, look, rng):
    c, r = middle(j)
    H = mapped(j) or r * 2.4
    g = j.ground
    P = [(1.0, 0.07), (0.86, 0.25), (0.72, 0.5), (0.64, 0.72), (0.645, 0.86), (0.69, 1.0)]
    o.lathe(M, c, [(r * a, g + H * b) for a, b in P] + [(r * 0.67, g + H), (r * 0.62, g + H * 0.86)], 40, BLANK, crease=0.7)
    for i in range(40):
        a = i * o.TAU / 40
        M.box((c[0] + math.cos(a) * r, c[1] + math.sin(a) * r), (math.cos(a), math.sin(a)), (0.35, 0.35), j.base - 0.3, g + H * 0.075, TRIM)
    return g + H, False, False


def windmill(j, M, look, rng):
    """A tapering tower, a cap that turns, four sails."""
    c, r0 = middle(j)
    g = j.ground
    south = look.portico  # round, white and thatched by the Mediterranean; a tall smock mill in the north
    H = mapped(j) or (j.height if j.laser is not None else 0)
    if H < 1.3 * r0 * 2:  # (from a satellite so thin a thing is hard to measure: Kinderdijk's stand 15 to 20 m high and came out at 3 to 8)
        H = 7.5 if south else max(14.0, 3.6 * r0)
    r = min(r0, H * 0.32)
    n = 20 if south else 8
    y1 = g + H * (0.72 if south else 0.80)
    o.lathe(M, c, [(r, j.base - 0.4), (r * (0.97 if south else 0.66), y1)], n, BLANK, crease=2 if south else 0.1)
    t = r * (0.97 if south else 0.66)
    o.lathe(M, c, [(t * 1.1, y1 - 0.1), (t * (0.95 if not south else 0.55), y1 + (g + H - y1) * 0.45), (0, g + H)], n, PITCHED)
    f = street(j)
    d = (f[1], -f[0])
    hub = (c[0] + f[0] * (t + 0.8), c[1] + f[1] * (t + 0.8))
    yh = y1 + (g + H - y1) * 0.3
    M.box((c[0] + f[0] * (t * 0.6 + 0.4), c[1] + f[1] * (t * 0.6 + 0.4)), f, (t * 0.6 + 0.5, 0.14), yh - 0.14, yh + 0.14, TIMBER)
    R = min(H * 0.55, yh - g - 0.8)
    P = lambda u, v, q=0.0: (hub[0] + d[0] * u + f[0] * q, yh + v, hub[1] + d[1] * u + f[1] * q)
    def both(v, kind):
        M.face(v, (f[0], 0, f[1]), kind)
        M.face(v[::-1], (-f[0], 0, -f[1]), kind)

    for k in range(4 if not south else 8):
        a = 0.4 + k * o.TAU / (4 if not south else 8)
        e, s = (math.cos(a), math.sin(a)), (-math.sin(a), math.cos(a))
        q = lambda l, w, z=0.0: P(e[0] * l + s[0] * w, e[1] * l + s[1] * w, z)
        for z, sg in ((0.05, 1), (-0.05, -1)):
            b = [q(0, -0.07, z), q(R, -0.05, z), q(R, 0.05, z), q(0, 0.07, z)]
            M.face(b if sg > 0 else b[::-1], (f[0] * sg, 0, f[1] * sg), TIMBER)
        if south:
            both([q(R * .3, 0), q(R * .98, 0), q(R * .98, R * .22)], TRIM)
        else:
            m = 9
            for i in range(m + 1):
                l = R * (0.18 + 0.8 * i / m)
                both([q(l, 0), q(l + .09, 0), q(l + .09, R * .19), q(l, R * .19)], TIMBER)
            for w in (.09, .175):
                both([q(R * .18, R * w), q(R * .98, R * w), q(R * .98, R * w + .08), q(R * .18, R * w + .08)], TIMBER)
            both([q(R * .18, R * .095), q(R * .98, R * .095), q(R * .98, R * .17), q(R * .18, R * .17)], TRIM)  # half its cloth set
    if j.near:
        for k in range(3):
            y = g + 0.2 + k * (y1 - g) * 0.32
            rr = r + (t - r) * (y - g) / (y1 - g)
            if k == 0:
                o.door(M, (c[0] + f[0] * rr * 0.98, c[1] + f[1] * rr * 0.98), d, 0, 1.0, y, 2.0, 0)
            else:
                o.opening(M, (c[0] + f[0] * rr * 0.98, c[1] + f[1] * rr * 0.98), d, 0, 0.6, y + 0.4, y + 1.3, 0, frame=0.1)
    return max(g + H, yh + R), False, False


def yurt(j, M, look, rng):
    c, r = middle(j)
    g = j.ground
    o.lathe(M, c, [(r, j.base - 0.2), (r, g + 1.6), (r * 1.03, g + 1.62), (r * 0.25, g + 1.6 + r * 0.42), (r * 0.22, g + 1.7 + r * 0.42), (0, g + 1.75 + r * 0.42)], 20, TRIM, crease=0.4)
    return g + 1.75 + r * 0.42, False, False


def wayside(j, M, look, rng):
    """A shrine by the path."""
    if j.poly.area > 30:
        return None
    c, r = middle(j)
    d = axis(j.poly)
    f = street(j)
    d = (f[1], -f[0])
    g, s = j.ground, min(max(r * 0.8, 0.5), 1.8)
    h = s * 2.4
    q = o.square(c, d, s)
    o.slab(M, q, j.base - 0.3, g + h, BLANK)
    a = o.at(c, d, -s, s)
    o.opening(M, a, d, s, s * 1.05, g + h * 0.32, g + h * 0.86, 2, IRON, frame=0.12)
    m = gable(shapely.Polygon(q), g + h - 0.01, g + h, s * 1.1, math.atan2(f[1], f[0]))
    ms.sides(j, [m], m, None, M, BLANK)
    ms.roof(j, M, m, 0.2, True)
    o.cross(M, o.at(c, d, 0, s * 0.8), m.peak - 0.05, 0.7, d, ball=False)
    return m.peak + 0.7, False, False


def greenhouse(j, M, look, rng):
    """Glass on a low wall, ridge after ridge."""
    ang, L, W = roofs.principal(j.poly)
    g = j.ground
    big = j.poly.area > 600
    H = float(np.clip(mapped(j) or (4.2 if big else 2.6), 2.0, 9))
    eave = H * (0.78 if big else 0.62)
    n = max(1, round(W / (6.4 if big else 7.0)))
    c, s = math.cos(ang), math.sin(ang)
    T = shapely.transform(j.poly, lambda p: np.column_stack(roofs._uv(p, ang)))
    u0, v0, u1, v1 = T.bounds
    top = g + H
    for i in range(n):
        a, b = v0 + W * i / n, v0 + W * (i + 1) / n
        for p in roofs._parts(roofs._box(u0, a, u1, b, ang).intersection(j.poly), 3):
            m = gable(p, j.base - 0.3, g + eave, H - eave, ang)
            for t, y in roofs.facets(p, m.planes):
                for q in roofs.triangles(t):
                    B._slope(M, q, y)
                    M.K[-3:] = [GLASS] * 3
            for r in ms.sides(j, [m], m):
                if i not in (0, n - 1) and abs(r.d[0] * c + r.d[1] * s) > 0.9:
                    continue
                e = o.at(r.a, r.d, r.L)
                M.upright(r.a, e, j.base - 0.3, g + 0.5, g + 0.5, TRIM)
                ks = max(1, round(r.L / 1.6))
                mid = m.block.top
                for k in range(ks):
                    x0, x1 = o.at(r.a, r.d, r.L * k / ks), o.at(r.a, r.d, r.L * (k + 1) / ks)
                    M.upright(x0, x1, g + 0.5, float(mid(*x0)), float(mid(*x1)), GLASS)
                    M.ledge(o.at(r.a, r.d, r.L * k / ks - 0.03), o.at(r.a, r.d, r.L * k / ks + 0.03), g + 0.5, float(mid(*x0)), 0.04, ends=False)
                M.ledge(r.a, e, g + eave - 0.06, g + eave + 0.04, 0.06, ends=False)
            if j.near:  # the bars on its slopes
                x = np.arange(u0 + 1.6, u1, 1.6 if L < 60 else 3.2)
                for u in x:
                    for w0, w1 in ((a, (a + b) / 2), (b, (a + b) / 2)):
                        P = [(u - .03, w0, eave), (u + .03, w0, eave), (u + .03, w1, H), (u - .03, w1, H)]
                        q = [(x_ * c - v * s, g + y + 0.05, x_ * s + v * c) for x_, v, y in P]
                        if shapely.contains_xy(j.poly, q[0][0] * .98 + q[2][0] * .02, q[0][2] * .98 + q[2][2] * .02):
                            o.pane(M, q, TRIM, (q[0][0], g - 50, q[0][2]))
    return top, False, False


def stadium(j, M, look, rng):
    """Stands stepping up from the pitch, open to the sky."""
    A, g = j.poly.area, j.ground
    if A < 2500 or j.laser is not None:
        return None
    H = float(np.clip(mapped(j) or 0.10 * math.sqrt(A) + 4, 6, 60))
    outer = j.poly.simplify(1.0)
    hole = max((shapely.Polygon(h) for h in j.poly.interiors), key=lambda h: h.area, default=None)
    deep = min(roofs.principal(j.poly)[2] * 0.24, 45)
    if hole is None:
        hole = shapely.Polygon(outer.exterior).buffer(-deep, join_style="round")
        if hole.is_empty or hole.geom_type != "Polygon" or hole.area < 0.12 * A:
            return None
    P = ms.corners(shapely.Polygon(outer.exterior))
    for i in range(len(P)):
        a, b = P[i], P[(i + 1) % len(P)]
        L = math.hypot(*(b - a))
        d = (b - a) / max(L, 1e-6)
        s = ms.Side(tuple(a), tuple(d), L, g, g + H, g + H, False, 0, i)
        M.upright(a, b, j.base - 0.4, g + H, g + H, BLANK)
        if L > 3:
            ms.windows(M, s, g, g + H * 0.92, max(1, round(L / 6)), 4.0, H * 0.4, H * 0.2, 0)
            for k in range(max(1, round(L / 6)) + 1):
                M.ledge(o.at(a, d, min(max(k * 6.0, .4), L - .4) - .3), o.at(a, d, min(max(k * 6.0, .4), L - .4) + .3), g, g + H, 0.7)
    steps = 9
    O = shapely.Polygon(outer.exterior).buffer(-1.0)
    dist = max(1.0, hole.boundary.distance(O.boundary))
    last = hole
    ring_pts = lambda p: p.simplify(0.8)
    for k in range(steps):
        nxt = hole.buffer(dist * (k + 1) / steps, join_style="round").intersection(O) if k < steps - 1 else O
        y = g + 1.2 + (H * 0.9 - 1.2) * k / (steps - 1)
        for p in roofs._parts(ring_pts(nxt).difference(ring_pts(last)), 1):
            for t in roofs.triangles(p):
                B._slope(M, t, (0, 0, y))
                M.K[-3:] = [TRIM] * 3
        for h in [ms.corners(ring_pts(last))]:
            q = h[::-1]
            for i in range(len(q)):
                M.upright(q[i], q[(i + 1) % len(q)], y - (H * 0.9 - 1.2) / (steps - 1) - 0.1, y, y, TRIM)
        last = nxt
    return g + H, False, False
