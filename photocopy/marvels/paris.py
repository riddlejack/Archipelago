"""Three of Paris: the Arc de Triomphe, the Palais Garnier, and the glass pyramid of the Louvre with its three small ones.
Plans are the map's, evened out about their axes; heights are the published ones, shared out as photographs show them."""

from __future__ import annotations

import math

import numpy as np
import shapely

from .. import kit as K
from .. import ornament as o
from ..gothic import BLANK, GILT, GLASS, IRON, LEVEL, PITCHED, SHEET, TIMBER, TRIM, WHOLE, _slope, quad, round_, saint, wearing
from .danube import _deck, _hip, _stick
from .rome import _horse, _wings
from .washington import Wall, _bays, _block, _flat_column, _loop, _path, _rail, _stair, _teeth, _walls, _window

ARC, OPERA, PYRAMID = "Arc de Triomphe", "Palais Garnier", "Louvre Pyramid"
SMALL = ("north", "east", "south")
ROWS = [
    dict(name=ARC, at=(48.87378, 2.29504), front=(48.8737369, 2.2951766), way=294.6),
    dict(name=OPERA, at=(48.8719, 2.3316), front=(48.8713955, 2.3319843), way=344.25, level=(48.8712224, 2.3320584)),
    dict(name=PYRAMID, at=(48.86102, 2.33584), front=(48.8610693, 2.3356281), way=110.8),
    dict(name=f"{PYRAMID}, {SMALL[0]}", at=(48.8613941, 2.3360778), front=(48.8613795, 2.3360288), way=65.7),
    dict(name=f"{PYRAMID}, {SMALL[1]}", at=(48.8608653, 2.3364417), front=(48.8608507, 2.3363926), way=65.7),
    dict(name=f"{PYRAMID}, {SMALL[2]}", at=(48.8606275, 2.3356390), front=(48.8606129, 2.3355899), way=65.7),
]
TAU = 2 * math.pi


def wear(which: str) -> dict:
    wall, trim, floor = {ARC: ("#d6c9b0", "#dacdb5", "#b9ae9a"), OPERA: ("#d8ccb4", "#ded3be", "#a8a192")}.get(which, ("#c9c6be", "#cfccc4", "#bdb9b0"))
    w = {BLANK: (K.STONE, wall, .75), TRIM: (K.STONE, trim, WHOLE), GLASS: (K.PANE, "#262b2e", 0), PITCHED: (K.METAL, "#868e8c", 0), LEVEL: (K.STONE, floor, 1.0), SHEET: (K.PLASTER, "#6fa28b", 0),
         TIMBER: (K.WOOD, "#5a3d28", .3), IRON: (K.METAL, "#25282a", 0), GILT: (K.GOLD, "#d0a23c", 0)}
    if which.startswith(PYRAMID):
        w |= {GLASS: (K.PANE, "#86a0ae", 2.2), IRON: (K.METAL, "#cdd3d5", 0)}
    return w


def ground(which: str) -> list:
    if which == ARC:
        return _loop(shapely.union_all([shapely.box(-1.9, s * 14.9 - 8.6, DEEP + 1.9, s * 14.9 + 8.6) for s in (-1, 1)] + [shapely.box(0, -8, DEEP, 8)]))
    if which == OPERA:
        return _loop(_opera_plan(.6).union(shapely.box(-6.5, -19, 5, 19)))
    h = 18.2 if which == PYRAMID else 4.3
    return _loop(shapely.box(-.5, -h, 2 * h - .5, h))


# ------------------------------------------------------------------------------------------------ tools

def _facing(M, S, p, q, u, v) -> Wall:
    """The wall between p and q whose face looks to the side of (u, v)."""
    W = Wall(M, S, p, q)
    return W if W.n @ (np.array(S.w(u, v)) - W.a) > 0 else Wall(M, S, q, p)


def _figure(W: Wall, name, x, y, h, turn=0.0, z=0.0, flat=.6, flip=1, kind=TRIM) -> None:
    """A figure of the library as a relief: `turn`ed in the plane of the wall, its depth pressed `flat`."""
    M, k = W.M, len(W.M.P)
    o.carved(M, name, (0, 0), 0, (0, 1), (h * flip, h, h * flat), kind)
    c, s = math.cos(turn), math.sin(turn)
    p, n = np.array(M.P[k:]), np.array(M.N[k:])
    p[:, 1] -= h * .5
    spin = lambda q: np.stack([q[:, 0] * c - q[:, 1] * s, q[:, 0] * s + q[:, 1] * c, q[:, 2]], 1)
    p, n = spin(p) + (x, y, z), spin(n)
    lie = lambda q: np.stack([W.d[0] * q[:, 0] + W.n[0] * q[:, 2], q[:, 1], W.d[1] * q[:, 0] + W.n[1] * q[:, 2]], 1)
    M.P[k:] = [tuple(v) for v in (lie(p) + (W.a[0], W.S.y, W.a[1])).tolist()]
    M.N[k:] = [tuple(v) for v in lie(n).tolist()]


def _wing(W: Wall, x, y, h, turn, z, n=6, kind=TRIM) -> None:
    """A wing spread against a wall: feathers that fan out from a shoulder."""
    for i in range(n):
        k = i / (n - 1)
        a, long = turn + (k - .5) * .62, h * (.80 + .25 * math.sin(math.pi * (.25 + .6 * k)))
        d, e = np.array([math.cos(a), math.sin(a)]), np.array([-math.sin(a), math.cos(a)]) * h * .085
        p = np.array([x, y]) + e * (k - .5) * 3
        g = shapely.Polygon([p - e, p + d * long * .75 - e, p + d * long * .95 - e * .4, p + d * long, p + d * long * .9 + e, p + e])
        W.plate(g, z + .06 + .05 * (i % 2), z - .1, kind)

def _vault(M, S, u0, u1, v, r, spring, along, n, m, fine, deep=.42) -> None:
    """A barrel vault seen from below, sunk in squares with a flower in each; its axis runs along u, or along v. n squares round, m along."""
    s0, s1 = u0, u1
    P = (lambda t, s, q: S.w(s, v + q * math.cos(t))) if along == "u" else (lambda t, s, q: S.w(v + q * math.cos(t), s))
    at = lambda t, s, q: (P(t, s, q)[0], S.y + spring + q * math.sin(t), P(t, s, q)[1])
    if not fine:
        n, m = 8, 1
    r0, r = r, r / math.cos(math.pi / 2 / n) + .01  # its flats lie behind the curve of the arches at its ends
    for s, q in ((s0, s1), (s1, s0)):
        for a, b in zip(np.linspace(0, math.pi, 25), np.linspace(0, math.pi, 25)[1:]):
            quad(M, [at(a, s, r0 - .01), at(b, s, r0 - .01), at(b, s, r + deep), at(a, s, r + deep)], tuple(np.array(at(0, q, 0)) - at(0, s, 0)), TRIM)
    for i in range(n):
        t0, t1 = math.pi * i / n, math.pi * (i + 1) / n
        for j in range(m):
            a, b = s0 + (s1 - s0) * j / m, s0 + (s1 - s0) * (j + 1) / m
            mid, c = ((t0 + t1) / 2, (a + b) / 2), np.array(at((t0 + t1) / 2, (a + b) / 2, 0))
            f = tuple(c - np.array(at(*mid, r)))
            ring = lambda k, q: [at(mid[0] + (t - mid[0]) * k, mid[1] + (s - mid[1]) * k, q) for t, s in ((t0, a), (t1, a), (t1, b), (t0, b))]
            if not fine:
                quad(M, ring(1, r), f, BLANK)
                continue
            R = [ring(1, r), ring(.78, r), ring(.78, r + deep * .5), ring(.60, r + deep * .5), ring(.60, r + deep)]
            for k, (A, B) in enumerate(zip(R, R[1:])):
                for e in range(4):
                    g = (e + 1) % 4
                    way = f if k % 2 == 0 else tuple(np.array(at(*mid, r)) - (np.array(A[e]) + A[g]) / 2)
                    quad(M, [A[e], A[g], B[g], B[e]], way, TRIM)
            quad(M, R[-1], f, TRIM)
            rose = [at(mid[0] + .30 * (t1 - t0) * math.cos(q) * .9, mid[1] + .30 * (b - a) * math.sin(q) * .9, r + deep * .9) for q in np.arange(8) * TAU / 8]
            tip = at(*mid, r + deep * .25)
            for e in range(8):
                quad(M, [rose[e], rose[(e + 1) % 8], tip], f, TRIM)


# ------------------------------------------------------------------------------------------------ the arch

DEEP, HALF = 22.2, 22.4  # its depth, and half its breadth
GREAT, SMALLER = (7.31, 29.19), (4.22, 18.68)  # half the breadth of an arch, and how high
BEAM, EDGE, TOP = 31.2, 38.0, 49.5  # the foot of the entablature, the top of its cornice, the top of all


def _arc(M, S, fine) -> None:
    r, h = GREAT
    q, k = SMALLER
    a = DEEP / 2
    for u, s in ((0, -1), (DEEP, 1)):
        _arc_face(_facing(M, S, (u, -HALF), (u, HALF), s * 99, 0), r, h, True, fine, 0 if s < 0 else 4)
    for s in (-1, 1):
        _arc_face(_facing(M, S, (0, s * HALF), (DEEP, s * HALF), a, s * 99), q, k, False, fine, 8)
        # the sides of the great passage, each with the smaller arch in it
        W = _facing(M, S, (1.2, s * r), (DEEP - 1.2, s * r), a, 0)
        hole = round_(W.L / 2, 2 * q, -.5, k)
        W.plate(shapely.box(0, -.5, W.L, h - r).difference(hole), 0, -.8, BLANK)
        _arch_ring(W, W.L / 2, q, k, .75, fine)
        for x0, x1 in ((0, W.L / 2 - q), (W.L / 2 + q, W.L)):
            W.box(x0, x1, -.5, 1.1, 0, .22, TRIM, top=.1)
            _impost(W, x0, x1, k - q, .8, .28)
            if fine:  # where the names stand: tall sunk tables
                W.plate(shapely.box(x0 + .55, 2.2, x1 - .55, k - q - 1.5).difference(shapely.box(x0 + .8, 2.45, x1 - .8, k - q - 1.75)), .08, 0, TRIM)
        _impost(W, -1.1, W.L + 1.1, h - r, 1.2, .42)
        for u in (a - q, a + q):
            V = _facing(M, S, (u, s * (r + .8)), (u, s * (HALF - 1)), a, s * 14)
            V.plate(shapely.box(0, -.5, V.L, k - q), 0, 0, BLANK)
            V.box(0, V.L, -.5, 1.1, 0, .22, TRIM, top=.1)
            _impost(V, -.8, V.L + .9, k - q, .8, .28)
            if fine:
                for x0, x1 in ((.7, V.L / 2 - .3), (V.L / 2 + .3, V.L - .7)):
                    V.plate(shapely.box(x0, 2.2, x1, k - q - 1.5).difference(shapely.box(x0 + .25, 2.45, x1 - .25, k - q - 1.75)), .08, 0, TRIM)
        _vault(M, S, *sorted((s * (r + .8), s * (HALF - 1))), a, q, k - q, "v", 7, 7, fine, .3)
    _vault(M, S, 1.2, DEEP - 1.2, 0, r, h - r, "u", 11, 9, fine)
    # what lies over the whole: the entablature with its crowd, the attic, and a crest
    body = shapely.box(0, -HALF, DEEP, HALF)
    y = [BEAM, BEAM + 1.7, BEAM + 4.1, EDGE]
    prof = [(0, y[0]), (.16, y[0]), (.16, y[0] + .5), (.24, y[0] + .55), (.24, y[0] + 1.1), (.32, y[0] + 1.15), (.32, y[0] + 1.35), (.5, y[1]), (.1, y[1] + .02), (.1, y[2]), (.35, y[2] + .1), (.45, y[2] + .35), (.5, y[2] + .8),
            (1.95, y[2] + 1.0), (1.95, y[2] + 1.65), (2.1, y[2] + 1.75), (2.3, y[3] - .25), (2.3, y[3]), (-.6, y[3] + .1)]
    o.moulding(M, _path(S, body, 15), [(e, S.y + t) for e, t in prof], True)
    for n, W in enumerate(_walls(M, S, body)):
        if fine:
            W.soot(BEAM, 1.6, 0, W.L, 0)
            for i in range(round(W.L / 1.45)):  # brackets under the ledge
                x = W.L * (i + .5) / round(W.L / 1.45)
                W.box(x - .3, x + .3, y[2] + .42, y[2] + .98, .4, 1.8, TRIM)
            m = round(W.L / .80)
            for i in range(m):
                _figure(W, f"t{(i * 5 + n) % 6}", W.L * (i + .5) / m, y[1] + 1.22 + .06 * (i % 3 - 1), 2.3, .10 * ((i * 7) % 5 - 2) / 2, .12, 1.1, -1 if i % 3 else 1)
    _attic(M, S, fine)
    slab = shapely.box(4.2, 2.6 - 1.6, 6.6, 2.6 + 1.6)
    _deck(M, S, slab, .06)
    for W in _walls(M, S, slab):
        W.box(0, W.L, -.2, .06, -.01, .0, LEVEL)


def _impost(W: Wall, x0, x1, y, high, out) -> None:
    """The moulded band from which an arch springs."""
    W.box(x0, x1, y - high, y - high * .55, 0, out * .4, TRIM)
    W.box(x0, x1, y - high * .55, y - high * .25, 0, out * .8, TRIM)
    W.box(x0, x1, y - high * .25, y, 0, out, TRIM)


def _arch_ring(W: Wall, x, r, top, wide, fine) -> None:
    """The mouldings round an arch, in three steps, and its keystone."""
    c, n = (x, top - r), 16 if fine else 6
    band = lambda a, b: shapely.Point(c).buffer(b, quad_segs=n).difference(shapely.Point(c).buffer(a, quad_segs=n)).intersection(shapely.box(x - 99, top - r, x + 99, 999))
    for a, b, z in ((r + .004, r + wide * .42, .10), (r + wide * .42, r + wide * .84, .17), (r + wide * .84, r + wide, .32)) if fine else ((r + .004, r + wide, .2),):
        W.plate(band(a, b), z, -.02, TRIM)
    k = wide * .55
    W.plate(shapely.Polygon([(x - k * .72, top + .02), (x + k * .72, top + .02), (x + k, top + wide * 1.42), (x - k, top + wide * 1.42)]), .55, 0, TRIM)
    if fine:
        W.plate(shapely.Polygon([(x - k * .5, top + .25), (x + k * .5, top + .25), (x + k * .7, top + wide * 1.1), (x - k * .7, top + wide * 1.1)]), .85, .5, TRIM)


def _arc_face(W: Wall, r, top, great, fine, seed) -> None:
    """One of its four sides: the arch, two flying figures over it, and on the broad sides the great groups with a scene over each."""
    x, L = W.L / 2, W.L
    spring = top - r
    W.plate(shapely.box(0, -.5, L, EDGE + .2).difference(round_(x, 2 * r, -.6, top)), 0, -1.2 if great else -1.0, BLANK)
    _arch_ring(W, x, r, top, 1.5 if great else 1.0, fine)
    for x0, x1 in ((0, x - r), (x + r, L)):
        a, b = (x0 - .62 if x0 == 0 else x0 + .02), (x1 + .62 if x1 == L else x1 - .02)
        W.box(a, b, -.5, 1.5, 0, .62, TRIM, top=.12)
        W.box(a + (.2 if x0 == 0 else 0), b - (.2 if x1 == L else 0), 1.38, 2.0, 0, .40, TRIM, top=.25)
        c = (x0 + x1) / 2
        for y, h, e in ((21.9, 1.3, .55),) if great else ((spring, .9, .3), (21.9, 1.3, .55)):
            p, q = (x0 - (e if x0 == 0 else 0), x1 + (e if x1 == L else 0)) if y != 21.9 or great else (-e, L + e)
            if y != 21.9 or great or x0 == 0:
                for k, (lo, hi, z) in enumerate(((1, .6, .3), (.6, .28, .7), (.28, 0, 1))):
                    m = e * (1 - z)
                    W.box(p + (m if p < 0 else 0), q - (m if q > L else 0), y - h * lo, y - h * hi, 0, e * z, TRIM)
        if great:
            _host(W, c, seed + (x0 > 0), fine)
            _scene(W, c, 23.0, 28.6, 5.1, seed * 2 + (x0 > 0) * 3, fine)
    if not great:
        _scene(W, x, 23.0, 28.6, 5.1, seed, fine)
    if not fine:
        return
    for s in (-1, 1):  # those who fly over the arch
        t, h = math.radians(47), 5.2 if great else 2.9  # each lies along the curve, the head to the keystone
        d = r + (1.5 if great else 1.0) + h * .2
        px, py = x + s * d * math.cos(t), spring + d * math.sin(t)
        for a in (.1, .62):
            _wing(W, px - s * h * .12, py + h * .16, h * .62, math.pi / 2 - s * a, .02, 5)
        _figure(W, f"{'n' if great else 'f'}{(seed + s) % 6}", px, py, h, s * .80, .10, .9, s)
        if great:  # with a long trumpet
            _stick(W.M, W.P(px - s * h * .30, py + h * .42, .5), W.P(px - s * h * .62, py + h * .40, .7), .05, TRIM)


def _scene(W: Wall, x, y0, y1, half, seed, fine) -> None:
    """A crowd cut into a sunk table of stone, in a moulded frame."""
    g = shapely.box(x - half, y0, x + half, y1)
    W.plate(g.buffer(.55, join_style="mitre").difference(g.buffer(.02, join_style="mitre")), .22, 0, TRIM)
    W.plate(g.buffer(.72, join_style="mitre").difference(g.buffer(.5, join_style="mitre")), .34, 0, TRIM)
    if not fine:
        return
    rng = np.random.default_rng(seed + 11)
    for row, (n, y, h, z) in enumerate(((8, y0 + 3.5, 3.3, .02), (7, y0 + 1.72, 3.4, .22))):
        for i in range(n):
            _figure(W, f"{'t' if not row else 'f'}{(i * 5 + seed + row) % 6}", x + (i + .5 - n / 2) * (2 * half - .7) / n, y + rng.uniform(-.15, .2), h * rng.uniform(.92, 1.06), rng.uniform(-.28, .28), z, .8, -1 if rng.random() < .5 else 1)


def _host(W: Wall, x, seed, fine) -> None:
    """One of the four groups: on a tall pedestal a crowd that climbs a rock, and somebody with wings over them."""
    M, S, f, y = W.M, W.S, W.n, 6.0
    for a, b, y0, y1, z in ((3.9, 3.9, -.5, .9, 2.9), (3.6, 3.6, .9, 1.3, 2.7), (3.35, 3.35, 1.3, 4.9, 2.45), (2.9, 2.9, 1.75, 4.45, 2.53), (3.55, 3.55, 4.9, 5.2, 2.6), (3.85, 3.85, 5.2, 5.7, 2.85), (3.6, 3.6, 5.7, y, 2.65)):
        W.box(x - a, x + b, y0, y1, 0, z, TRIM)
    rock = [(-3.1, y), (3.1, y), (2.9, y + 3.6), (2.1, y + 6.5), (1.2, y + 9.4), (-.2, y + 10.4), (-1.6, y + 9.0), (-2.4, y + 6.2), (-3.0, y + 3.2)]
    with wearing(M, BLANK=(K.STONE, M.wear[TRIM][1], WHOLE)):
        for k, z in ((1, .55), (.72, 1.15), (.45, 1.7)):
            W.plate(shapely.Polygon([(x + a * (k * .6 + .4), y + (b - y) * k) for a, b in rock]), z, 0, BLANK)
    if not fine:
        with wearing(M, TRIM=(K.STONE, M.wear[TRIM][1], WHOLE)):
            for i, (dx, h, up) in enumerate(((-1.8, 5, 0), (0, 5.4, .2), (1.8, 5, 0), (-.7, 5, 4.2), (.9, 5, 4.4), (0, 5, 6.6))):
                saint(M, W.P(x + dx, 0, 1.6)[::2], S.y + y + up, h, f, i + seed, "t")
        return
    s = -1 if seed % 2 else 1
    put = lambda dx, up, z, h, turn, size, k: saint(M, W.P(x + s * dx, 0, z)[::2], S.y + y + up, h, tuple(f + W.d * turn), k + seed, size)
    war = seed in (0, 1, 4)
    horse = not war or seed % 2
    crowd = [(-3.0, 0, 1.45, 4.3, .9, "f"), (-1.75, .1, 1.95, 4.8, .5, "n"), (-.2, .15, 2.15, 5.3, .7, "n"), (1.35, .1, 2.0, 5.0, .4, "n"), (2.8, 0, 1.5, 4.5, -.5, "n"),
             (-2.1, 2.5, 1.2, 4.6, .8, "f"), (-.7, 2.9, 1.4, 5.0, .6, "f"), (.8, 3.0, 1.4, 4.9, .3, "f"), (2.15, 2.4, 1.2, 4.5, .1, "f"), (-1.2, 4.9, .9, 4.2, .6, "f"), (1.25, 5.0, .9, 4.1, .1, "f")]
    for i, q in enumerate(crowd):
        if not (horse and i in (3, 4)):
            put(*q, i * 5)
    for dx, up, z in ((-1.35, 2.3, 2.75), (.5, 3.4, 2.35)) if not horse else ():  # round shields
        g = shapely.Point(x + s * dx, y + up).buffer(.8, quad_segs=5)
        W.plate(g, z, z - .14, TRIM)
        W.plate(g.difference(g.buffer(-.16)), z + .08, z, TRIM)
        W.plate(g.buffer(-.6), z + .14, z, TRIM)
    # who flies over them, wings wide, one arm and a sword to the way they go
    _figure(W, f"n{(seed + 2) % 6}", x + s * .1, y + 8.9, 5.2, s * -(.42 if war else .12), 1.45, 1.0, s)
    for e, a in ((-1, .50), (1, .66)):
        _wing(W, x + e * .45, y + 9.2, 3.7, math.pi / 2 - e * a, 1.05, 7)
    if war:
        _stick(M, W.P(x + s * 1.0, y + 9.9, 1.9), W.P(x + s * 3.0, y + 11.4, 2.3), .16, TRIM)
        _stick(M, W.P(x + s * 2.6, y + 10.8, 2.2), W.P(x + s * 4.0, y + 12.4, 2.4), .06, TRIM)
    for dx, y0, dx1, y1 in ((-2.7, 4.2, -3.2, 8.6), (2.6, 4.0, 3.1, 8.0), (-1.5, 6.5, -2.4, 10.4)):  # lances and standards behind
        _stick(M, W.P(x + s * dx, y + y0 - 3, .9), W.P(x + s * dx1, y + y1, 1.0), .07, TRIM)
    if horse:
        _horse(M, W.P(x + s * 1.75, 0, 1.65)[::2], S.y + y + .3, 6.0, tuple(f * .35 + W.d * s), .26, TRIM, sides=14)
        W.box(x + min(s * .3, s * 2.9), x + max(s * .3, s * 2.9), y, y + .45, .3, 2.4, TRIM)


def _attic(M, S, fine) -> None:
    """Over the ledge: a high wall with thirty shields between upright bands, a cornice, and a crest of leaves."""
    g = shapely.box(.55, -HALF + .55, DEEP - .55, HALF - .55)
    y0, y1, y2 = EDGE, 46.0, 47.6
    for W in _walls(M, S, g):
        n = 10 if W.L > 30 else 5
        b = W.L / n
        W.plate(shapely.box(0, y0, W.L, y1 + .3), 0, 0, BLANK)
        W.box(-.35, W.L + .35, y0, y0 + 1.0, 0, .35, TRIM)
        W.box(-.2, W.L + .2, y0 + 1.0, y0 + 1.35, 0, .2, TRIM, top=.12)
        for i in range(n + 1):
            x = min(max(b * i, .55), W.L - .55)
            W.box(x - .55, x + .55, y0 + 1.3, y1, 0, .26, TRIM)
            if fine:
                W.plate(shapely.box(x - .36, y0 + 1.9, x + .36, y1 - .5).difference(shapely.box(x - .24, y0 + 2.05, x + .24, y1 - .65)), .34, .2, TRIM)
                W.plate(shapely.Polygon([(x - .07, y0 + 2.4), (x + .07, y0 + 2.4), (x + .07, y1 - 1.6), (x, y1 - .9), (x - .07, y1 - 1.6)]), .38, .2, TRIM)
        for i in range(n):
            x, y = b * (i + .5), (y0 + 1.35 + y1) / 2
            disc = lambda r: shapely.Point(x, y).buffer(r, quad_segs=6 if fine else 2)
            for r, z in ((1.42, .18), (1.18, .30), (.42, .44)) if fine else ((1.42, .25),):
                W.plate(disc(r), z, 0, TRIM)
            if fine:
                W.plate(disc(1.34).difference(disc(1.18)), .40, .1, TRIM)
                W.plate(shapely.box(x - b / 2 + .85, y0 + 1.7, x + b / 2 - .85, y1 - .3).difference(shapely.box(x - b / 2 + 1.0, y0 + 1.85, x + b / 2 - 1.0, y1 - .45)), .10, 0, TRIM)
        if fine:
            W.soot(y1, 1.2, 0, W.L, 0)
            _teeth(W, y1 + .28, .34, .55, .62)
    prof = [(0, y1), (.3, y1), (.3, y1 + .28), (.36, y1 + .3), (.4, y1 + .62), (.95, y1 + .72), (.95, y1 + 1.15), (1.1, y1 + 1.3), (1.1, y2), (-.2, y2 + .02), (-.2, y2 + .55), (-.9, y2 + .55), (-.9, y2 - .5)]
    o.moulding(M, _path(S, g, 15), [(e, S.y + t) for e, t in prof], True)
    _deck(M, S, g.buffer(-.8, join_style="mitre"), y2 - .3)
    _block(M, S, 5, DEEP - 5, -HALF + 7, HALF - 7, y2 - .4, TOP - .6, BLANK, .3)
    for W in _walls(M, S, g.buffer(.55, join_style="mitre")):
        n = round(W.L / 1.5)
        for i in range(n):
            x = W.L * (i + .5) / n
            if fine:
                W.plate(shapely.Polygon([(x - .28, y2), (x + .28, y2), (x + .55, y2 + .7), (x + .45, y2 + 1.1), (x, y2 + 1.4), (x - .45, y2 + 1.1), (x - .55, y2 + .7)]), 0, -.3, TRIM)
                W.plate(shapely.Polygon([(x - .1, y2 + .2), (x + .1, y2 + .2), (x + .2, y2 + .9), (x, y2 + 1.2), (x - .2, y2 + .9)]), .1, 0, TRIM)
                q = W.P(x, y2 + 1.38, -.3), W.P(x, y2, -.3)
                quad(M, [W.P(x - .5, y2 + .75, -.3), W.P(x + .5, y2 + .75, -.3), q[0]], tuple(-v for v in W.face), TRIM)
                quad(M, [W.P(x - .5, y2 + .75, -.3), W.P(x + .5, y2 + .75, -.3), W.P(x + .28, y2, -.3), W.P(x - .28, y2, -.3)], tuple(-v for v in W.face), TRIM)
            W.box(x - W.L / n / 2, x + W.L / n / 2, y2, y2 + (.75 if fine else 1.5), -.45, -.2, TRIM)


# ------------------------------------------------------------------------------------------------ the pyramid

def _pyramid(M, S, half, high, n, fine) -> None:
    """Lozenges of glass in a net of steel: every line of it runs along one of the slopes' edges."""
    a = half
    foot = .22
    _block(M, S, -.42, 2 * a + .42, -a - .42, a + .42, -.5, foot, BLANK)
    corner = [np.array((*S.w(a + i * a, j * a)[:1], S.y + foot, S.w(a + i * a, j * a)[1])) for i, j in ((-1, -1), (-1, 1), (1, 1), (1, -1))]
    T = np.array((S.w(a, 0)[0], S.y + high, S.w(a, 0)[1]))
    w = .055 if half > 9 else .045
    if not fine:
        w *= 1.6
    for k in range(4):
        A, B = corner[k], corner[(k + 1) % 4]
        f = np.cross(B - A, T - A)
        f /= np.linalg.norm(f)
        if f[1] < 0:
            f = -f
        quad(M, [A, B, T], tuple(f), GLASS)
        P = lambda p, q: A * p + B * q + T * (1 - p - q)

        def bar(p, q, w, up=.09):
            d = q - p
            s = np.cross(f, d / np.linalg.norm(d)) * w
            lo, hi = f * .0, f * up
            quad(M, [p - s + hi, q - s + hi, q + s + hi, p + s + hi], tuple(f), IRON)
            for e in (-1, 1) if fine else ():
                quad(M, [p + s * e + lo, q + s * e + lo, q + s * e + hi, p + s * e + hi], tuple(s * e), IRON)
        for i in range(1, n) if fine else range(2, n, 2):
            t = i / n
            bar(P(t, 0), P(t, 1 - t), w)
            bar(P(0, t), P(1 - t, t), w, .094)
        bar(P(1, 0), P(0, 1), w * 1.8, .12)
        h = f + np.cross(B - A, (0, 1, 0)) * 0
        for p in (A, B):
            d = (T - p) / np.linalg.norm(T - p)
            s = np.cross(f, d)
            s = s if s @ ((A + B) / 2 - p) > 0 else -s
            q = [p, T, T + s * .02, p + s * w * 3]
            quad(M, [v + h * .13 for v in q], tuple(f), IRON)
            quad(M, [q[3] + h * .13, q[2] + h * .13, q[2], q[3]], tuple(s), IRON)
    if half < 9:
        return
    # the way in: a frame of steel that stands out of the glass, with doors
    W = Wall(M, S, (0, -a), (0, a))
    x, z = a, 1.0
    top = 3.3
    back = -(top - foot) * a / (high - foot) - .1
    for x0, x1, y0, y1 in ((x - 3.3, x - 3.05, foot, top), (x + 3.05, x + 3.3, foot, top), (x - 3.3, x + 3.3, top, top + .28), (x - .06, x + .06, foot, top), (x - 1.65, x - 1.55, foot, top), (x + 1.55, x + 1.65, foot, top)):
        W.box(x0, x1, y0, y1, back, z, IRON)
    W.box(x - 3.06, x + 3.06, foot, top, back, z - .25, GLASS)
    W.box(x - 3.3, x + 3.3, .0, foot + .02, .3, z + .6, BLANK)


# ------------------------------------------------------------------------------------------------ the opera

FLOOR, LOGGIA, HEADS, LEDGE, CREST = 1.5, 11.3, 22.4, 25.0, 31.0  # the porch, the loggia over it, the heads of the great columns, the cornice they carry, the attic's top
BAY, MID, WIDE, SIDE = 7.2, 17.5, 28.3, 33.7  # one of the five middle bays; half breadths: of those, the front, the house
STAGE = 76.5, 114.7, 29.2, 46.0, 55.6  # the stage house: from, to, half breadth, eaves, ridge
HOUSE = 63.5, 17.4  # the dome over the seats: its middle and its radius
ROTUNDA = 68.6, 41.6, 8.5  # the two at the sides
ROSE, GREEN, GILDED = (K.PLASTER, "#a8604f", 0), (K.PLASTER, "#56705c", 0), (K.GOLD, "#d0a23c", 0)


def _front_plan(out=0.0):
    return shapely.union_all([shapely.box(1.6, -MID, 14, MID)] + [shapely.box(.2, *sorted((s * MID, s * WIDE))[:1], 14, sorted((s * MID, s * WIDE))[1]) for s in (-1, 1)]).buffer(out, join_style="mitre")


def _back_plan():
    wing = [(129, 27.5), (138.2, 27.4), (148.6, 20.4), (148.6, 9.6), (139, 9.6), (139, 0), (129, 0)]
    return shapely.union_all([shapely.Polygon([(u, s * v) for u, v in wing]) for s in (-1, 1)])


def _opera_plan(out=0.0):
    u, v, r = ROTUNDA
    g = [_front_plan(), shapely.box(9.5, -SIDE, 129.5, SIDE), shapely.box(54.6, -45, 82.9, 45), _back_plan(), *(shapely.Point(u, s * v).buffer(r, quad_segs=8) for s in (-1, 1))]
    return shapely.union_all(g).buffer(out, join_style="mitre").simplify(.05)


def _opera(M, S, fine) -> None:
    _opera_front(M, S, fine)
    front = _front_plan()
    house, arms = shapely.box(9.5, -SIDE, 129.5, SIDE), shapely.box(54.6, -45, 82.9, 45)
    low = shapely.union_all([house, arms, front, _back_plan()])
    _range(M, S, low, 9.6, 20.4, 23.0, 5.0, fine, lambda u, v: 9.4 < u < 129.6)
    _deck(M, S, shapely.union_all([house, arms]).difference(front), 22.2, PITCHED)
    _range(M, S, low, 8.6, 17.6, 20.0, 4.4, fine, lambda u, v: u > 129.6)
    _deck(M, S, _back_plan(), 19.4, PITCHED)
    for s in (-1, 1):
        _hipped(M, S, 129.6, 147, *sorted((s * 10.4, s * 21)), 19.4, 24.5, 4.2)
    _hipped(M, S, 114, 138, -16, 16, 22, 30, 7)
    # over the foyers and the great stairs, one behind the other
    _upper(M, S, shapely.box(13.9, -24.5, 47, 24.5), 22.1, 29.6, fine)
    _hipped(M, S, 4.6, 30, -23, 23, CREST - 1.2, 34.0, 8)
    _hipped(M, S, 30, 47.5, -23.6, 23.6, 29.5, 35.0, 7.5)
    _upper(M, S, shapely.box(47, -27, STAGE[0], 27), 22.1, 30.6, fine)
    _deck(M, S, shapely.box(46.6, -27.4, STAGE[0], 27.4), 30.8, PITCHED)
    _great_dome(M, S, fine)
    _stage(M, S, fine)
    for s in (-1, 1):
        _rotunda(M, S, s, fine)


def _opera_front(M, S, fine) -> None:
    g = _front_plan()
    _stair(M, S, (-5.6, -30.2), (-5.6, 30.2), 9, .42, -.0, FLOOR, -.4)
    _block(M, S, -1.85, 8, -30.2, 30.2, -.4, FLOOR, LEVEL)
    for s in (-1, 1):
        _block(M, S, -5.6, -.2, *sorted((s * 30.2, s * 31.4)), -.4, FLOOR + .55, BLANK, .2)
        _lamp_post(M, S, -4.6, s * 30.8, FLOOR + .55, fine)
    ends = [s * (MID + WIDE) / 2 for s in (-1, 1)]
    for W in _walls(M, S, g):
        ahead, mid = W.n @ S.e < -.9, (W.p[1] + W.q[1]) / 2
        if W.p[0] > 13.9 and W.q[0] > 13.9:
            continue
        if not ahead:  # the short sides
            xs = [4.6 if W.p[0] < 1 else W.L - 4.6] if W.L > 5 else []
            lo, hi = [round_(x, 3.4, FLOOR + .5, 8.8) for x in xs], [shapely.box(x - 1.5, 12.4, x + 1.5, 17.8) for x in xs]
            W.plate(shapely.box(0, FLOOR - 1.6, W.L, HEADS + .1).difference(shapely.union_all(lo + hi)), 0, -.6, BLANK)
            for x in xs:
                _window(W, x, 3.4, FLOOR + .5, 8.8, "", .6, fine, True, (4, 4), .35)
                _window(W, x, 3.0, 12.4, 17.8, "p", .6, fine, False, (4, 4), .25)
                for e in (-4.1, -2.9, 2.9, 4.1):
                    _flat_column(W, x + e, 12.4, HEADS, .85, .28, fine=fine)
                    W.box(x + e - .55, x + e + .55, LOGGIA, 12.4, 0, .4, TRIM)
                W.plate(shapely.Point(x, 20.4).buffer(.75, quad_segs=5), .10, 0, GILT)
                W.plate(shapely.Point(x, 20.4).buffer(1.05, quad_segs=5).difference(shapely.Point(x, 20.4).buffer(.75, quad_segs=5)), .24, 0, TRIM)
            W.box(0, W.L, LOGGIA - .9, LOGGIA, 0, .4, TRIM)
            continue
        n = 5 if abs(mid) < 1 else 1
        b = W.L / n
        xs = [b * (i + .5) for i in range(n)]
        w = 4.0 if n > 1 else 4.4
        arch = [round_(x, w, FLOOR - .3, 9.0) for x in xs]
        W.plate(shapely.box(0, FLOOR - .6, W.L, LOGGIA).difference(shapely.union_all(arch)), 0, -1.2 if n > 1 else -2.6, BLANK)
        for x in xs:
            _arch_ring(W, x, w / 2, 9.0, .5, fine)
        for i in range(n + 1):  # piers, with a statue before each and a head in a round frame over it
            for x, t in (((b * i, 1.3),) if 0 < i < n else ((max(min(b * i, W.L - 1.15), 1.15), 1.05),) if n == 1 else ()):
                W.box(x - t, x + t, FLOOR - .2, FLOOR + 1.0, 0, .34, TRIM, top=.1)
                W.box(x - t + .1, x + t - .1, 9.95, 10.36, 0, .22, TRIM)
                if not fine:
                    continue
                if n > 1:
                    W.box(x - .75, x + .75, FLOOR - .1, 4.0, .1, 1.25, TRIM)
                    W.box(x - .9, x + .9, 3.75, 4.0, .1, 1.4, TRIM)
                    saint(M, W.P(x, 0, .72)[::2], S.y + 4.0, 2.75, tuple(W.n), i * 5, "n")
                    W.plate(shapely.Point(x, 8.55).buffer(.72, quad_segs=5), .16, 0, TRIM)
                    W.plate(shapely.Point(x, 8.55).buffer(.72, quad_segs=5).difference(shapely.Point(x, 8.55).buffer(.58, quad_segs=5)), .30, .1, TRIM)
                    o.lathe(M, W.P(x, 0, .2)[::2], [(.02, S.y + 8.1), (.24, S.y + 8.25), (.17, S.y + 8.45), (.27, S.y + 8.7), (.2, S.y + 8.98), (0, S.y + 9.08)], 7, TRIM, crease=2)
        if n == 1 and fine:  # the four groups that dance, sing and act beside the outer arches
            for x, s in ((1.55, -1), (W.L - 1.55, 1)):
                W.box(x - 1.45, x + 1.45, FLOOR - .1, 3.7, .1, 2.0, TRIM)
                W.box(x - 1.6, x + 1.6, 3.45, 3.7, .1, 2.15, TRIM)
                k = int(mid > 0) * 2 + int(s > 0)
                for j, (dx, z, h, up, t) in enumerate(((0, .7, 3.6, .5, 0), (-.85, 1.15, 2.9, 0, .7), (.85, 1.2, 2.9, 0, -.7), (0, 1.55, 2.6, 0, .3), (-.55, .5, 2.9, .9, .4), (.6, .5, 2.8, .9, -.5))):
                    saint(M, W.P(x + dx, 0, z)[::2], S.y + 3.7 + up, h, tuple(W.n + W.d * t), j * 5 + k, "n" if j < 4 else "f")
        W.box(0, W.L, 10.35, 10.6, 0, .15, TRIM)
        W.box(0, W.L, 10.6, LOGGIA - .3, 0, .42, TRIM)
        W.box(0, W.L, LOGGIA - .3, LOGGIA, 0, .6, TRIM)
        W.soot(10.35, .9, 0, W.L, 0)
        _loggia(M, S, W, xs, b, n, fine)
    # the porch behind the arches, and the loggia over it
    B = Wall(M, S, (6.6, -WIDE + 1), (6.6, WIDE - 1))
    B.plate(shapely.box(0, FLOOR - .1, B.L, 10.2), 0, 0, BLANK)
    for v in (*ends, *(BAY * i for i in range(-2, 3))):
        x = v + WIDE - 1
        B.flat(round_(x, 2.6, FLOOR, 7.6), .03, TIMBER)
        if fine:
            B.plate(round_(x, 3.2, FLOOR, 7.9).difference(round_(x, 2.6, FLOOR - .1, 7.6)), .15, 0, TRIM)
            B.flat(round_(x, 2.6, 5.2, 7.6), .05, GLASS)
    _deck(M, S, shapely.box(1.7, -WIDE + .1, 6.7, WIDE - .1), 10.2, BLANK, False)
    for s in (-1, 1):
        V = _facing(M, S, (1.4, s * (WIDE - 1)), (6.7, s * (WIDE - 1)), 3, 0)
        V.plate(shapely.box(0, FLOOR - .1, V.L, 10.2), 0, 0, BLANK)
    with wearing(M, BLANK=(K.PLASTER, "#b7907a", 0)):
        B = Wall(M, S, (6.0, -MID), (6.0, MID))
        doors = [round_(MID + BAY * i, 2.3, LOGGIA + .1, 17.0) for i in range(-2, 3)]
        B.plate(shapely.box(0, LOGGIA, B.L, HEADS).difference(shapely.union_all(doors)), 0, -.4, BLANK)
        for q in doors:
            B.flat(q, -.35, GLASS)
    for s in (-1, 1):
        V = _facing(M, S, (1.5, s * MID), (6.1, s * MID), 3, 0)
        V.plate(shapely.box(0, LOGGIA, V.L, HEADS + .1), 0, 0, BLANK)
    _deck(M, S, shapely.box(2.6, -MID, 6.1, MID), LOGGIA + .02)
    _deck(M, S, g.buffer(.02, join_style="mitre"), HEADS + .01, TRIM, False)
    _beam(M, S, g, HEADS, LEDGE - HEADS, fine)
    _opera_attic(M, S, fine)


def _beam(M, S, g, y, h, fine) -> None:
    """Architrave, frieze and cornice, with brackets, and discs of gold along the frieze."""
    o.entablature(M, _path(S, g, 15), S.y + y, h, 0, True, False, 0, fine)
    for W in _walls(M, S, g, 1.2):
        if fine and W.n @ S.e < .5:
            _teeth(W, y + h * .69, h * .108, h * .27, .62)
            if W.n @ S.e < -.9:
                for i in range(round(W.L / 1.8)):
                    x = W.L * (i + .5) / round(W.L / 1.8)
                    W.plate(shapely.Point(x, y + h * .52).buffer(.24, quad_segs=2), .13, 0, GILT)


def _loggia(M, S, W: Wall, xs, b, n, fine) -> None:
    """The great storey over the arches: columns in pairs, and set back between them a screen with a square opening on little red columns and a golden bust in a round one."""
    y0, y1, w = LOGGIA, 12.4, 4.1
    z = -1.35
    holes = [shapely.box(x - w / 2, y1, x + w / 2, 17.8) for x in xs]
    eyes = [shapely.Point(x, 20.35).buffer(.95, quad_segs=6 if fine else 2) for x in xs]
    W.plate(shapely.box(0, y0, W.L, HEADS + .1).difference(shapely.union_all(holes + eyes)), z, z - .6, BLANK)
    pairs = [b * i for i in range(1, n)] + ([1.4, W.L - 1.4] if n == 1 else [])
    for x in pairs:
        W.box(x - 1.38, x + 1.38, y0 - .01, y1 - .2, z, .06, TRIM)
        W.box(x - 1.48, x + 1.48, y1 - .2, y1, z, .14, TRIM)
        W.box(x - 1.25, x + 1.25, y1, HEADS, z, z + .14, TRIM)
        for e in (-.72, .72):
            q = W.P(x + e, 0, -.52)[::2]
            _pillar(M, S, q, y1, HEADS, .53, W.d, fine)
    for x, g, e in zip(xs, holes, eyes):
        if n == 1:
            W.flat(g, z - .55, GLASS)
        W.flat(e, z - .55, BLANK)
        W.box(x - w / 2 - .1, x + w / 2 + .1, y0, y1 - .02, z, -.25, BLANK)
        if not fine:
            continue
        with wearing(M, TRIM=GREEN):
            _rail(W, y1 - .02, 1.05, x - w / 2, x + w / 2, z + .55, 99, True, .2, .34)
        for s in (-1, 1):
            q = W.P(x + s * (w / 2 - .34), 0, z + .10)[::2]
            with wearing(M, TRIM=ROSE):
                o.lathe(M, q, [(.27, S.y + y1 + 1.0), (.235, S.y + 16.9)], 10, TRIM, crease=1)
            o.lathe(M, q, [(.36, S.y + y1), (.36, S.y + y1 + .8), (.30, S.y + y1 + .86), (.33, S.y + y1 + .94), (.27, S.y + y1 + 1.0)], 8, TRIM, crease=.7)
            o.lathe(M, q, [(.24, S.y + 16.9), (.26, S.y + 17.1), (.40, S.y + 17.5), (.42, S.y + 17.6)], 10, GILT, crease=.8, lobes=5, depth=.15)
        W.box(x - w / 2 - .05, x + w / 2 + .05, 17.6, 18.05, z - .3, z + .5, TRIM)
        W.box(x - w / 2 - .15, x + w / 2 + .15, 18.05, 18.3, z, z + .68, TRIM)
        W.plate(e.buffer(.28).difference(e), z + .22, z, TRIM)
        W.plate(e.buffer(.10).difference(e), z + .28, z + .1, GILT)
        for s in (-1, 1):
            W.plate(shapely.box(x + s * 1.65 - .28, 18.9, x + s * 1.65 + .28, 21.8), z + .10, z, TRIM)
        q = W.P(x, 0, z + .02)[::2]  # the bust
        o.lathe(M, q, [(.10, S.y + 19.4), (.40, S.y + 19.62), (.42, S.y + 19.95), (.15, S.y + 20.15), (.15, S.y + 20.25), (.25, S.y + 20.45), (.26, S.y + 20.7), (.14, S.y + 20.93), (0, S.y + 20.97)], 9, GILT, crease=2)


def _pillar(M, S, c, y0, y1, r, d, fine) -> None:
    """A smooth column of one stone; its capital has all its leaves."""
    cap, a, b = r * 2.3, S.y + y0, S.y + y1
    M.box(c, d, (r * 1.38, r * 1.38), a, a + r * .4, TRIM)
    if fine:
        o.lathe(M, c, [(r * x, a + r * y) for x, y in o.FOOT], 18, TRIM, crease=1.2)
    o.lathe(M, c, [(r, a + r), (r * .985, a + r + (y1 - y0) * .36), (r * .86, b - cap)], 18 if fine else 7, TRIM, crease=1)
    if fine:
        o.carved(M, "fc", c, b - cap, (-d[1], d[0]), (r * .86, cap / 2.5, r * .86))
    o.lathe(M, c, [(r * .88, b - cap), (r * .98, b - cap * .45), (r * 1.24, b - cap * .02)], 12 if fine else 6, TRIM, crease=1.2)


def _opera_attic(M, S, fine) -> None:
    """The attic: carved from end to end, a bow over each outer bay, a crest of golden masks, and at the corners the two gilded groups."""
    y0, y1 = LEDGE, CREST
    g = _front_plan(-.35)
    for W in _walls(M, S, g):
        ahead = W.n @ S.e < -.9
        W.plate(shapely.box(0, y0 - .1, W.L, y1), 0, 0, BLANK)
        W.box(-.1, W.L + .1, y0, y0 + .7, 0, .16, TRIM)
        W.box(-.2, W.L + .2, y1 - .9, y1 - .55, 0, .25, TRIM)
        W.box(-.45, W.L + .45, y1 - .55, y1, 0, .6, TRIM)
        if W.n @ S.e > .5:
            continue
        if fine and ahead:
            _teeth(W, y1 - .85, .3, .45, .6)
        n = round(W.L / 1.2)
        for i in range(n if fine else 0):  # the crest
            x = W.L * (i + .5) / n
            big = i % 3 == 1
            h = 1.15 if big else .75
            W.plate(shapely.Polygon([(x - .34, y1), (x + .34, y1), (x + .42, y1 + h * .5), (x, y1 + h), (x - .42, y1 + h * .5)]), .42, .2, TRIM)
            if big and ahead:
                o.lathe(M, W.P(x, 0, .42)[::2], [(0, S.y + y1 + .2), (.24, S.y + y1 + .38), (.26, S.y + y1 + .62), (.12, S.y + y1 + .9), (0, S.y + y1 + .95)], 7, GILT, crease=2)
        if not ahead:
            if fine and W.L > 5:
                for i in range(3):
                    x = W.L * (i + .5) / 3
                    W.plate(shapely.box(x - 1.8, y0 + 1.2, x + 1.8, y1 - 1.3).difference(shapely.box(x - 1.55, y0 + 1.45, x + 1.55, y1 - 1.55)), .16, 0, TRIM)
                    W.plate(shapely.Point(x, y0 + 2.95).buffer(.7, quad_segs=5), .2, 0, GILT)
                    W.plate(shapely.Point(x, y0 + 2.95).buffer(.95, quad_segs=5).difference(shapely.Point(x, y0 + 2.95).buffer(.68, quad_segs=5)), .3, 0, TRIM)
                    _figure(W, f"f{i}", x, y0 + 2.95, 1.2, 0, .2, .5, 1, GILT)
            continue
        mid = abs((W.p[1] + W.q[1]) / 2) < 1
        if mid:
            for i in range(6):
                x = min(max(W.L / 2 + BAY * (i - 2.5), 1.3), W.L - 1.3)
                W.box(x - 1.25, x + 1.25, y0 + .1, y1 - .9, 0, .30, TRIM)
                for e in (-1, 1) if fine else ():  # two children hold a golden disc between them
                    _figure(W, f"f{(i * 2 + e) % 6}", x + e * .72, y0 + 2.35, 3.0, -e * .16, .35, .7, e)
                if fine:
                    W.plate(shapely.Point(x, y0 + 3.0).buffer(.52, quad_segs=4), .58, .3, GILT)
            for i in range(5):
                x = W.L / 2 + BAY * (i - 2)
                if fine:
                    W.plate(shapely.box(x - 2.05, y0 + 1.1, x + 2.05, y1 - 1.25).difference(shapely.box(x - 1.8, y0 + 1.35, x + 1.8, y1 - 1.5)), .16, 0, TRIM)
                    W.plate(shapely.Point(x, y0 + 2.9).buffer(.95, quad_segs=5).difference(shapely.Point(x, y0 + 2.9).buffer(.75, quad_segs=5)), .30, 0, TRIM)
                    W.flat(shapely.Point(x, y0 + 2.9).buffer(.72, quad_segs=5), .06, GILT)
                    _figure(W, f"f{i % 6}", x, y0 + 2.75, 1.6, 0, .1, .6)
                    for e in (-1, 1):
                        _figure(W, f"t{(i + e) % 6}", x + e * 1.4, y0 + 2.6, 2.3, -e * .3, .04, .7, e)
        else:
            x, half, rise = W.L / 2, 4.7, 2.5
            r = (half * half + rise * rise) / (2 * rise)
            bow = lambda k: shapely.Point(x, y0 + rise - r).buffer(r - k, quad_segs=24).intersection(shapely.box(x - half - 1, y0 + .02, x + half + 1, y0 + 9))
            W.plate(bow(.3), .45, 0, TRIM)
            W.plate(bow(0).difference(bow(.35)), 1.05, 0, TRIM)
            W.plate(bow(.35).difference(bow(.55)), .75, .3, TRIM)
            if fine:
                for j, (dx, h) in enumerate(((-2.4, 1.6), (-1.3, 2.1), (1.3, 2.1), (2.4, 1.6))):
                    _figure(W, f"f{j}", x + dx, y0 + h * .48, h, -.35 * (1 if dx > 0 else -1), .5, .8, 1 if dx < 0 else -1)
                W.plate(shapely.Point(x, y0 + 1.15).buffer(.8, quad_segs=5), .8, .4, GILT)
                W.plate(shapely.Point(x, y0 + 1.15).buffer(.98, quad_segs=5).difference(shapely.Point(x, y0 + 1.15).buffer(.78, quad_segs=5)), .95, .4, TRIM)
                _figure(W, "f4", x, y0 + 1.15, 1.35, 0, .8, .5, 1, GILT)
                for e in (-1, 1):
                    W.plate(shapely.Point(x + e * 2.6, y0 + 3.9).buffer(.62, quad_segs=5), .16, 0, GILT)
                    _figure(W, f"f{2 + e}", x + e * 2.6, y0 + 3.9, 1.1, 0, .16, .5, e, GILT)
                    W.plate(shapely.Point(x + e * 2.6, y0 + 3.9).buffer(.85, quad_segs=5).difference(shapely.Point(x + e * 2.6, y0 + 3.9).buffer(.6, quad_segs=5)), .26, 0, TRIM)
            c = W.P(x, 0, -2.4)[::2]
            M.box(c, W.d, (2.6, 1.9), S.y + y1 - .1, S.y + y1 + 1.0, TRIM)
            M.box(c, W.d, (2.2, 1.6), S.y + y1 + 1.0, S.y + y1 + 1.5, TRIM)
            _golden(M, S, c, y1 + 1.5, W, fine)
    _deck(M, S, g, y1 - .02, PITCHED)


def _golden(M, S, c, y, W, fine) -> None:
    """One of the two gilded groups: somebody with wings and an arm held high, and two who sit at the feet."""
    f = W.n
    with wearing(M, TRIM=GILDED):
        saint(M, c, S.y + y, 6.1, tuple(f), 3, "n" if fine else "t")
        for e in (-1, 1):
            q = np.array(c) + W.d * e * 1.35 + f * .75
            saint(M, q, S.y + y - .1, 3.7, tuple(f + W.d * e * .8), 2 + e, "n" if fine else "t")
        a = np.array([c[0], S.y + y + 4.6, c[1]])
        d = np.array([W.d[0], 0, W.d[1]])
        _stick(M, a + d * .7, a + d * 1.5 + (0, 2.6, 0), .10, TRIM)
        o.lathe(M, tuple((a + d * 1.55)[[0, 2]]), [(.05, S.y + y + 7.1), (.26, S.y + y + 7.35), (.30, S.y + y + 7.5), (.02, S.y + y + 8.0)], 6, TRIM, crease=2)
    with wearing(M, SHEET=GILDED):
        _wings(M, c, S.y + y, 5.4, tuple(f), SHEET, .36)


def _lamp_post(M, S, u, v, y, fine) -> None:
    c = S.w(u, v)
    o.lathe(M, c, [(.34, S.y + y), (.36, S.y + y + .4), (.14, S.y + y + .7), (.10, S.y + y + 2.6), (.18, S.y + y + 2.8), (.05, S.y + y + 3.1)], 8, IRON, crease=.8)
    with wearing(M, TRIM=(K.PLASTER, "#efeadd", 0)):
        for dx, dy in ((0, 3.1), (-.55, 2.5), (.55, 2.5)):
            q = S.w(u, v + dx)
            o.lathe(M, q, [(.05, S.y + y + dy), (.22, S.y + y + dy + .2), (.22, S.y + y + dy + .36), (0, S.y + y + dy + .55)], 8, TRIM, crease=2)
            if dx:
                _stick(M, (c[0], S.y + y + 2.3, c[1]), (q[0], S.y + y + 2.5, q[1]), .04, IRON)


def _range(M, S, g, belt, cornice, top, width, fine, own) -> None:
    """The long sides: arched windows in blocks with deep joints below, tall ones under little gables between flat columns above, a cornice and a balustrade."""
    for W in _walls(M, S, g):
        mid = (np.array(W.p) + W.q) / 2
        if not own(*mid):
            continue
        n, b, xs = _bays(W, width, .6 if W.L > 8 else 0)
        if W.L < 3.2:
            xs = []
        lo = [round_(x, 2.0, 1.6, belt - 2.0) for x in xs]
        hi = [(x, 1.7, belt + 2.1, cornice - 3.3) for x in xs]
        W.plate(shapely.box(0, -1, W.L, cornice).difference(shapely.union_all(lo + [shapely.box(x - w / 2, a, x + w / 2, c) for x, w, a, c in hi])), 0, -.45, BLANK)
        for i, x in enumerate(xs):
            _window(W, x, 2.0, 1.6, belt - 2.0, "", .45, fine, True, (2, 3), .26)
            _window(W, *hi[i], "ps"[i % 2], .45, fine, False, (2, 3), .2)
        W.box(0, W.L, -1, 1.0, 0, .25, TRIM, top=.1)
        W.box(-.1, W.L + .1, belt - .7, belt - .3, 0, .22, TRIM)
        W.box(-.3, W.L + .3, belt - .3, belt, 0, .42, TRIM)
        for i in range(n + 1):
            x = min(max((W.L - n * b) / 2 + b * i, .55), W.L - .55)
            W.box(x - .5, x + .5, 1.0, belt - .7, 0, .16, TRIM)
            W.box(x - .42, x + .42, belt + .8, cornice - .05, 0, .24, TRIM)
            if fine:
                W.box(x - .56, x + .56, cornice - .85, cornice - .05, .0, .40, TRIM)
                W.box(x - .52, x + .52, belt, belt + .8, 0, .32, TRIM)
        for y, h, e in ((cornice, .7, .2), (cornice + .7, .45, .65), (cornice + 1.15, .3, 1.0)):
            W.box(-e, W.L + e, y, y + h, -.2, e, TRIM)
        if fine:
            _teeth(W, cornice + .45, .3, .5, .8)
            W.soot(belt - .7, .9, 0, W.L, 0)
            W.soot(cornice, 1.2, 0, W.L, 0)
        _rail(W, cornice + 1.45, top - cornice - 1.45, 0, W.L, .1, 2.6 if W.L < 40 else 5.0, fine, .5, .62 if W.L < 40 else .8)


def _upper(M, S, g, y0, y1, fine) -> None:
    """The plainer walls of what rises behind."""
    for W in _walls(M, S, g):
        n, b, xs = _bays(W, 4.8)
        cut = [shapely.box(x - .8, y0 + 2.2, x + .8, y1 - 2.2) for x in xs]
        W.plate(shapely.box(0, y0 - .2, W.L, y1).difference(shapely.union_all(cut)), 0, -.3, BLANK)
        for q in cut:
            W.flat(q, -.28, GLASS)
            if fine:
                W.plate(q.buffer(.2, join_style="mitre").difference(q), .1, 0, TRIM)
        W.box(-.2, W.L + .2, y1 - .6, y1 - .25, 0, .25, TRIM)
        W.box(-.5, W.L + .5, y1 - .25, y1 + .1, 0, .55, TRIM)


def _hipped(M, S, u0, u1, v0, v1, y0, y1, cut) -> None:
    _hip(M, S, u0, u1, v0, v1, y0, y1, cut, PITCHED, PITCHED)


def _great_dome(M, S, fine) -> None:
    """The low copper dome over the seats: a drum with round windows, broad ribs, and a crown of gold."""
    c, r, Y = S.w(HOUSE[0], 0), HOUSE[1], S.y
    k = 64 if fine else 24
    with wearing(M, BLANK=M.wear[SHEET], TRIM=(K.PLASTER, "#7dae97", 0)):
        o.lathe(M, c, [(r + .7, Y + 30.6), (r + .7, Y + 31.8), (r + .1, Y + 32.0), (r, Y + 32.2), (r, Y + 35.6), (r + .3, Y + 35.7), (r + .9, Y + 36.3), (r + .9, Y + 36.8), (r - .2, Y + 37.0)], k, TRIM, crease=.3)
        n = 20
        for i in range(n):  # round windows in frames, that stand out of the drum
            a = (i + .5) * TAU / n
            w = np.array([math.cos(a), math.sin(a)])
            t = np.array([-w[1], w[0]])
            at = lambda x, y, z: (c[0] + w[0] * (r + z) + t[0] * x, Y + y, c[1] + w[1] * (r + z) + t[1] * x)
            q = np.arange(12) * TAU / 12
            f = (w[0], 0, w[1])
            for r0, z0, kind in ((.85, .16, GLASS),):
                M_ = [at(r0 * math.cos(e), 33.9 + r0 * math.sin(e), z0) for e in q]
                quad(M, M_, f, kind)
            for e0, e1 in zip(q, np.roll(q, -1)) if fine else ():
                p = lambda e, rr, z: at(rr * math.cos(e), 33.9 + rr * math.sin(e), z)
                quad(M, [p(e0, .85, .4), p(e1, .85, .4), p(e1, 1.2, .4), p(e0, 1.2, .4)], f, TRIM)
                quad(M, [p(e0, 1.2, .4), p(e1, 1.2, .4), p(e1, 1.2, -.1), p(e0, 1.2, -.1)], tuple(np.array(p(e0, 9, 0)) - p(e0, 1, 0)), TRIM)
                quad(M, [p(e0, .85, .4), p(e1, .85, .4), p(e1, .85, .1), p(e0, .85, .1)], tuple(np.array(p(e0, 1, 0)) - p(e0, 9, 0)), TRIM)
            b = i * TAU / n
            v = (math.cos(b), math.sin(b))
            M.box((c[0] + v[0] * (r + .2), c[1] + v[1] * (r + .2)), (-v[1], v[0]), (.38, .3), Y + 32.0, Y + 35.7, TRIM)
        prof = [(r * math.cos(t) ** .9, Y + 36.9 + 9.4 * math.sin(t)) for t in np.linspace(0, 1.36, 12 if fine else 6)]
        o.lathe(M, c, prof, k, SHEET, crease=2)
        if fine:
            o.great_ribs(M, c, prof, n, .42, .24, TRIM, 0)
            o.ribs(M, c, prof, n, .14, TRIM, TAU / n / 2, .10)
    q, h = prof[-1]
    o.lathe(M, c, [(q + .5, h - .5), (q + .5, h + .1), (q + .1, h + .3), (q + .1, h + .9), (q + .6, h + 1.1), (q + .4, h + 1.4), (q * .5, h + 1.9), (0, h + 2.0)], 24, GILT, crease=.4)
    m = 10
    for i in range(m if fine else 0):
        a = i * TAU / m
        p = (c[0] + math.cos(a) * q * .8, c[1] + math.sin(a) * q * .8)
        o.lathe(M, p, [(.30, h + 1.2), (.24, h + 1.9), (.34, h + 2.6), (0, h + 3.1)], 6, GILT, crease=2)
    with wearing(M, TRIM=M.wear[SHEET]):
        o.lathe(M, c, [(q * .62, h + 1.6), (q * .55, h + 3.0), (q * .66, h + 3.3), (q * .5, h + 3.9), (q * .2, h + 4.6), (.12, h + 5.6), (0, h + 6.2)], 16, TRIM, crease=.6)


def _stage(M, S, fine) -> None:
    """The stage house, higher than all: a wide gable looks over the dome, with a god who lifts a golden lyre on its point and a winged horse at each corner."""
    u0, u1, v, e, top = STAGE
    g = shapely.box(u0, -v, u1, v)
    for W in _walls(M, S, g):
        end = abs(W.n @ S.e) > .9
        n, b, xs = _bays(W, 7.2 if end else 6.2)
        cut = [round_(x, 2.6, 32, 41.5) for x in xs]
        shape = shapely.box(0, 20, W.L, e)
        if end:
            shape = shape.union(shapely.Polygon([(0, e), (W.L, e), (W.L / 2, top)]))
        W.plate(shape.difference(shapely.union_all(cut)), 0, -.5, BLANK)
        for q in cut:
            W.flat(q, -.45, BLANK)
            W.flat(shapely.box(q.bounds[0] + .5, 36, q.bounds[2] - .5, 39.8), -.40, GLASS)
        for i in range(n + 1):
            x = min(max(b * i, .8), W.L - .8)
            W.box(x - .7, x + .7, 23, e - 1.5, 0, .5, TRIM)
        W.box(-.3, W.L + .3, e - 2.3, e - 1.7, 0, .7, TRIM)
        W.box(-.9, W.L + .9, e - .7, e, -.3, 1.1, TRIM)
        W.box(-.5, W.L + .5, e - 1.7, e - .7, 0, .35, BLANK)
        if fine:
            _teeth(W, e - 1.1, .4, .9, 1.1)
        if end:
            t = 1.1
            band = shapely.Polygon([(-1.2, e), (W.L + 1.2, e), (W.L / 2, top + .45)])
            W.plate(band.difference(shapely.Polygon([(2.2, e - .01), (W.L - 2.2, e - .01), (W.L / 2, top - t)])), .9, -.6, TRIM)
            if W.n @ S.e < 0:
                W.plate(shapely.Point(W.L / 2, e + 3.6).buffer(2.0, quad_segs=6).difference(shapely.Point(W.L / 2, e + 3.6).buffer(1.5, quad_segs=6)), .4, 0, TRIM)
                W.flat(shapely.Point(W.L / 2, e + 3.6).buffer(1.5, quad_segs=6), .05, GLASS)
    with wearing(M, PITCHED=(K.PLASTER, "#7f9d90", 0)):
        for s in (-1, 1):
            _slope(M, S, [((u0 + .2, s * (v + .8)), e - .05), ((u1 - .2, s * (v + .8)), e - .05), ((u1 - .2, 0), top + .3), ((u0 + .2, 0), top + .3)], PITCHED)
    c, f = S.w(u0 + 1.4, 0), -S.e
    d = np.array([-f[1], f[0]])
    y = S.y + top + .1
    M.box(c, S.e, (1.9, 2.8), y - .9, y + 1.0, TRIM)
    bronze = (K.PLASTER, "#5f8d78", 0)
    with wearing(M, TRIM=bronze):
        saint(M, c, y + 1.0, 5.4, tuple(f), 4, "n" if fine else "t")
        for s in (-1, 1):
            saint(M, np.array(c) + d * s * 1.8, y + 1.0, 3.7, tuple(f + d * s * .7), 1 + s, "f" if fine else "t")
            _stick(M, (c[0] + d[0] * s * .5, y + 5.2, c[1] + d[1] * s * .5), (c[0] + d[0] * s * .25, y + 6.9, c[1] + d[1] * s * .25), .13, TRIM)
    P = lambda x, h: (c[0] + d[0] * x, y + h, c[1] + d[1] * x)
    line = [(-.15, 6.6), (-.75, 7.1), (-.8, 7.9), (-.45, 8.5), (-.6, 9.0)]
    for s in (-1, 1):
        for (x0, h0), (x1, h1) in zip(line, line[1:]):
            _stick(M, P(x0 * s, h0), P(x1 * s, h1), .13, GILT)
    _stick(M, P(-.6, 8.55), P(.6, 8.55), .10, GILT)
    for x in (-.25, 0, .25):
        _stick(M, P(x, 6.7), P(x, 8.5), .04, GILT)
    for s in (-1, 1):
        q = np.array(S.w(u0 + 1.2, s * (v - 1.6)))
        M.box(tuple(q), S.e, (1.7, 1.9), S.y + e - .1, S.y + e + 2.2, TRIM)
        with wearing(M, SHEET=bronze, TRIM=bronze):
            _horse(M, tuple(q + d * 0), S.y + e + 2.2, 4.8, tuple(f + d * s * -.5), .45, SHEET)
            _wings(M, tuple(q), S.y + e + 3.0, 3.4, tuple(f + d * s * -.5), SHEET, .5)
            saint(M, tuple(q - f * .2 + d * .9), S.y + e + 2.2, 3.8, tuple(f), 3 + s, "f" if fine else "t")


def _rotunda(M, S, s, fine) -> None:
    """The round pavilion in the middle of each side, under a copper dome of its own."""
    u, v, r = ROTUNDA
    c, Y, k = S.w(u, s * v), S.y, 40 if fine else 16
    o.lathe(M, c, [(r + .3, Y - 1), (r + .3, Y + 1.0), (r, Y + 1.1), (r, Y + 8.9), (r + .35, Y + 9.0), (r + .5, Y + 9.6), (r, Y + 9.7), (r, Y + 20.4), (r + .2, Y + 20.4), (r + .2, Y + 21.1), (r + .9, Y + 21.5), (r + 1.0, Y + 21.9), (r - .2, Y + 22.0),
                    (r - .3, Y + 24.6), (r + .3, Y + 25.0), (r + .3, Y + 25.5), (r - .4, Y + 25.6)], k, BLANK, crease=.3)
    n = 14
    for i in range(n):
        a = i * TAU / n
        w = np.array([math.cos(a), math.sin(a)])
        if w @ (np.array(c) - S.w(u, 0)) < -.4 * v:
            continue
        p, d = (c[0] + w[0] * r * .995, c[1] + w[1] * r * .995), (w[1], -w[0])
        for y0, y1, t in ((2, 7.8, 1.9), (11.5, 17.4, 1.7)):
            o.opening(M, p, d, 0, t, Y + y0, Y + y1, 2, GLASS, frame=.25, fine=fine, proud=.2, o=.10)
        b = a + TAU / n / 2
        q = (c[0] + math.cos(b) * (r + .32), c[1] + math.sin(b) * (r + .32))
        if fine:
            o.lathe(M, q, [(.5, Y + 9.7), (.5, Y + 10.6), (.36, Y + 10.8), (.33, Y + 19.3), (.52, Y + 20.4)], 10, TRIM, crease=.8)
    prof = [(r * .97 * math.cos(t) ** .85, Y + 25.5 + 8.6 * math.sin(t)) for t in np.linspace(0, 1.38, 10 if fine else 5)]
    o.lathe(M, c, prof, k, SHEET, crease=2)
    with wearing(M, TRIM=(K.PLASTER, "#7dae97", 0)):
        o.great_ribs(M, c, prof, 14, .3, .2, TRIM, TAU / 28) if fine else None
    q, h = prof[-1]
    o.lathe(M, c, [(q + .3, h - .3), (q + .3, h + .3), (q * .7, h + .6), (q * .6, h + 1.7), (q * .8, h + 1.9), (.25, h + 2.8), (0, h + 3.8)], 14, GILT, crease=.5)


def raise_(M, S, fine: bool) -> None:
    which = S.style["name"]
    if which == ARC:
        _arc(M, S, fine)
    elif which == OPERA:
        _opera(M, S, fine)
    elif which == PYRAMID:
        _pyramid(M, S, 17.7, 21.64, 18, fine)
    else:
        _pyramid(M, S, 3.95, 5.0, 5, fine)
