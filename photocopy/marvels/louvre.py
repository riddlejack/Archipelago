"""The Palais du Louvre: the wings round the Cour Napoleon with their arcades, terraces and statues, the pavilions that stand out of them, the long arms towards the Tuileries,
and the Cour Carree with its colonnade. One system: a wing is a plan whose edges say what kind of front they carry (EDGES), each front a bay set down again and again; a pavilion is three
bays under a roof of its own. The plan is the map's, evened out; heights are shared out as photographs show them."""

from __future__ import annotations

import math

import numpy as np
import shapely

from .. import kit as K
from .. import ornament as o
from ..gothic import BLANK, GILT, GLASS, IRON, LEVEL, PITCHED, SHEET, TIMBER, TRIM, WHOLE, quad, round_, wearing
from ..roofs import triangles
from .paris import _figure
from .piazza import _behind, _col, _ring, _times
from .washington import Wall, _cuts, _flat_column, _loop, _teeth, _window

NAME = "Palais du Louvre"
ROWS = [
    # (measured in the court: along the river and the rue de Rivoli the ground lies otherwise)
    dict(name=NAME, at=(48.8605455, 2.3376099), front=(48.86058163, 2.33746573), way=110.8, level=(48.86083, 2.33660),
         gone=[(48.861535, 2.337482), (48.862019, 2.335859), (48.861727, 2.336843), (48.859991, 2.335857)]),  # the glass roofs of its courts, which the map has as houses
]

# ------------------------------------------------------------------------------------------------ the plan, in metres: u eastward along the court's axis from the pavilion at its end, v southward

NORTH = [(-457, -143.2), (-355.2, -134.2), (-354.2, -142.7), (-242.5, -132.4), (-214, -129.5), (-214.5, -70.6), (-12.2, -70.6), (-13.4, -132.2), (-116, -141.3), (-456, -173.6)]
MARLY, PUGET, KHORSABAD = [(-195.1, -86), (-138.9, -86), (-138.8, -122.9), (-195.1, -128.2)], [(-115.3, -85.7), (-60.6, -85.4), (-60.5, -115.7), (-115, -121.2)], [(-46.4, -85.5), (-26.7, -85.5), (-26.8, -113.6), (-46.4, -114.5)]
SOUTH = [(-214.9, 67.1), (-10, 67.1), (-7.5, 105.8), (-8.5, 134.4), (-235, 138.9), (-235, 125.8), (-215.6, 125.3)]
VISCONTI, STABLES = [(-114, 83), (-60.2, 83), (-60.1, 122.6), (-114, 122.8)], [(-194.3, 83.7), (-140.2, 83.7), (-140.5, 123.8), (-194.5, 124.3)]
ARM = [(-295, 127.2), (-314.3, 127.4), (-314.9, 107.8), (-379.5, 108.8), (-381.6, 122.2), (-477, 124), (-478.3, 143.9), (-295, 140.4)]
SQUARE = [(-12.2, -66.5), (-2.8, -66.5), (1.4, -54), (1.9, -20.4), (-1.0, -20.4), (-.3, 13.5), (3.4, 14.5), (4.6, 47), (3, 61.6), (-12.2, 61.6), (-12.2, 73.7), (2.4, 73.2), (3.3, 83.4), (169.3, 78.5), (163.4, -95.9),
          (143.2, -95), (143.5, -83.8), (16.5, -80.5), (-12.2, -78.5)]
CARREE = [(20.0, -65.2), (141.9, -68.4), (144.4, -25.7), (145.5, 9.5), (145.1, 53.8), (24.1, 56.6), (22.0, 13.1), (21.6, -20.5)]
GATE = [(-281.4, 126.0), (-248.4, 125.5), (-248.4, 140.6), (-281.4, 141.2)]

ARCADE = 4.6  # how far the arcades stand before the wings' own walls
WALKS = [((-195, -66), (-140, -66)), ((-116, -66), (-61, -66)), ((-41, -66), (-26, -66)), ((-22, 62.5), (-41, 62.5)), ((-61, 62.5), (-116, 62.5)), ((-140, 62.5), (-195, 62.5))]

# a pavilion: the ends of its front from left to right as one sees it, how deep it is, its sort, which of its sides are fronts too (from the front 0 round by the right), and whether one can look through its gate
GREAT, LESSER, BLOCK, PLAIN = range(4)
PAVILIONS = [
    ((-1.9, -13.6), (-1.9, 6.0), 26.2, GREAT, (2,), True),
    ((-140.2, -63.6), (-115.8, -63.6), 23.0, GREAT, (), False), ((-115.8, 60.1), (-140.2, 60.1), 23.6, GREAT, (), False),
    ((-214.9, -64.4), (-194.6, -64.4), 22.0, LESSER, (3,), False), ((-61.4, -64.4), (-41, -64.4), 21.4, LESSER, (), False),
    ((-194.6, 60.9), (-215.3, 60.9), 23.2, LESSER, (1,), False), ((-41, 60.9), (-61.4, 60.9), 22.4, LESSER, (), False),
    ((-26.6, -61.7), (-14.6, -61.7), 17.0, BLOCK, (), False), ((-10.6, 56.6), (-22, 56.6), 17.0, BLOCK, (), False),
    ((-479.4, -174.9), (-481.0, -144.0), 24.0, LESSER, (1, 2, 3), False), ((-504.6, 121.2), (-506.2, 150.0), 27.6, LESSER, (1, 2, 3), False),
    ((-242.6, -129.0), (-228.8, -128.0), 25.0, BLOCK, (2,), True), ((-281.4, 123.4), (-295.2, 123.6), 20.2, BLOCK, (2,), False), ((-235.3, 122.6), (-248.6, 122.8), 20.0, BLOCK, (2,), False),
    ((91.8, -89.8), (68.4, -89.2), 24.4, PLAIN, (2,), False), ((75.2, 83.4), (96.6, 82.4), 31.0, PLAIN, (2,), False),
]
FLOOR, BELT, FIRST, EAVE = .34, 8.0, 16.6, 21.6  # the paving; the ledge over the arcades, over the first floor, and the wings' own cornice
STEEP = [(0, 0), (.9, 3.0), (2.7, 6.6), (6.0, 7.7)]  # the wings' roofs: how far in, how high
LOW = [(.6, 0), (4.8, 3.5), (5.7, 3.8)]


def _corners(p, q, deep) -> list:
    d = np.subtract(q, p) / math.dist(p, q)
    n = np.array([d[1], -d[0]]) * deep
    return [tuple(p), tuple(q), tuple(q + n), tuple(p + n)]


def ground(name: str) -> list:
    g = shapely.union_all([shapely.Polygon(q) for q in (NORTH, SOUTH, ARM, SQUARE, GATE)] + [shapely.Polygon(_corners(*p[:3])) for p in PAVILIONS] + [shapely.Polygon(_corners(p, q, ARCADE + 1)) for p, q in WALKS])
    g = g.buffer(.6, join_style="mitre").buffer(-.6, join_style="mitre")
    return _loop(shapely.Polygon(max(shapely.get_parts(g), key=lambda q: q.area).exterior).simplify(.3))


STONE, SLATE = "#dfd4bc", "#5c6875"
HEWN = (K.STONE, "#e4dac5", WHOLE)  # what juts out far enough to keep the rain off the wall below; the rest of the trim says nothing of that to soot.py, which would cut each wall at every sill
PALE = (K.PANE, "#86a0ae", 2.2)  # glass overhead, as the pyramid's


def wear(name: str) -> dict:
    return {BLANK: (K.STONE, STONE, .75), TRIM: (K.PLASTER, "#e4dac5", 0), GLASS: (K.PANE, "#262c31", 0), PITCHED: (K.SLATE, SLATE, .3), LEVEL: (K.PLASTER, "#b9b1a2", 0), SHEET: (K.METAL, "#8b949b", 0),
            TIMBER: (K.WOOD, "#5b4632", .3), IRON: (K.METAL, "#3a4148", 0), GILT: (K.GOLD, "#d0a23c", 0)}


# ------------------------------------------------------------------------------------------------ roofs and ledges that follow a plan

def _rings(poly, holes=()) -> list:
    g = shapely.geometry.polygon.orient(shapely.Polygon(poly, holes), -1.0)
    return [[(float(a), float(b)) for a, b in r.coords[:-1]] for r in (g.exterior, *g.interiors)]


def _split(S, ring, most=15.0) -> list:
    """Its points in the world, no two further apart than soot.py likes."""
    return [S.w(*(np.array(a) + (np.array(b) - a) * t)) for a, b in zip(ring, ring[1:] + ring[:1]) for t, _ in _cuts(0, 1, most / max(math.dist(a, b), 1e-6))]


def _cornice(M, S, ring, y, h, far, fine) -> None:
    """Its top is at y; it runs all round."""
    p = [(0, -h), (.18, -h), (.2, -h * .55), (far * .8, -h * .42), (far * .84, -h * .16), (far, 0), (-.4, .04)] if fine else [(0, -h), (far, -h * .4), (far, 0), (-.4, .04)]
    with wearing(M, TRIM=HEWN):
        o.moulding(M, _split(S, ring), [(a, S.y + y + b) for a, b in p], closed=True)


def _deck(M, S, poly, y, kind) -> None:
    for t in triangles(shapely.geometry.polygon.orient(poly, 1.0)):
        quad(M, [(a, S.y + y, b) for a, b in t], (0, 1, 0), kind)


def _roof(M, S, rings, y, steps, top=SHEET, kind=PITCHED) -> None:
    """Slopes that climb inward from every edge of a plan, and what is left in the middle flat; the last slope and the flat are of lead."""
    paths = [np.array([S.w(*q) for q in r]) for r in rings]
    turn = [o.mitre(p, True) for p in paths]
    at = lambda i, k: [(float(a), S.y + y + steps[k][1], float(b)) for a, b in paths[i] - turn[i] * steps[k][0]]
    for i, p in enumerate(paths):
        for k in range(len(steps) - 1):
            A, B = at(i, k), at(i, k + 1)
            for a in range(len(p)):
                b = (a + 1) % len(p)
                n = o.out(p[b] - p[a])
                quad(M, [A[a], A[b], B[b], B[a]], (n[0], .5, n[1]), top if k == len(steps) - 2 and len(steps) > 2 else kind)
    last = [[(a, b) for a, _, b in at(i, len(steps) - 1)] for i in range(len(paths))]
    g = shapely.make_valid(shapely.Polygon(last[0], last[1:]))
    for q in shapely.get_parts(g):
        if q.geom_type == "Polygon":
            _deck(M, S, q, y + steps[-1][1], top)


def _crest(W: Wall, x0, x1, y, z, h=.9, step=1.4) -> None:
    """The lead lace along the top of a steep roof."""
    n = max(1, round((x1 - x0) / step))
    s = (x1 - x0) / n
    for a, b in _cuts(x0, x1):
        W.box(a, b, y - .1, y + .22, z - .16, z + .16, SHEET)

    def one(w):
        for a, b in ((-.26, .26), (-.1, .1)):
            t = h if a == -.1 else h * .55
            g = [(a, .2), (b, .2), (b * 1.2, t * .7), (0, t), (a * 1.2, t * .7)]
            for f in (1, -1):
                quad(w.M, [w.P(p, y + q, z + .02 * f) for p, q in g], (w.face[0] * f, 0, w.face[2] * f), SHEET)
    _times(W.M, W, [x0 + s * (i + .5) for i in range(n)], one)


def _solid(W: Wall, x0, x1, y0, y1, z0, z1, kind=TRIM) -> None:
    """A block that has a back too, for what stands against the sky."""
    W.M.box(W.P((x0 + x1) / 2, 0, (z0 + z1) / 2)[::2], W.d, ((x1 - x0) / 2, (z1 - z0) / 2), W.S.y + y0, W.S.y + y1, kind, under=kind == TRIM)


def _chimney(W: Wall, x, y0, y1, z, half=1.5, pots=True) -> None:
    _solid(W, x - half, x + half, y0, y1, z - 1.1, z, BLANK)
    _solid(W, x - half - .18, x + half + .18, y1 - .9, y1 - .55, z - 1.28, z + .18, TRIM)
    _solid(W, x - half - .1, x + half + .1, y1, y1 + .25, z - 1.2, z + .1, TRIM)
    if W.M.fine and pots:
        with wearing(W.M, TIMBER=(K.PLASTER, "#a4694c", 0)):
            for i in range(3):
                a = x - half + (i + .5) * half / 1.5
                _solid(W, a - .2, a + .2, y1 + .2, y1 + .95, z - .75, z - .35, TIMBER)


# ------------------------------------------------------------------------------------------------ bays

def _gable(x, half, y, rise, bow) -> shapely.Polygon:
    if not bow:
        return shapely.Polygon([(x - half, y), (x + half, y), (x, y + rise)])
    r = (half * half + rise * rise) / (2 * rise)
    return shapely.Point(x, y + rise - r).buffer(r, quad_segs=10).intersection(shapely.box(x - half, y, x + half, y + rise + 1))


def _bow(x, w, y0, y1, n=4) -> shapely.Polygon:
    """An opening under a round arch, of few corners."""
    r = w / 2
    return shapely.Polygon([(x - r, y0), (x + r, y0), *((x + r * math.cos(a), y1 - r + r * math.sin(a)) for a in np.linspace(0, math.pi, 2 * n + 1))])


def _pane(w: Wall, g, z, head="", bars=(.5,), sill=True) -> None:
    """A window for the many fronts that nobody stands close to: glass with a cross of wood, a sill, a ledge or a gable over it."""
    x0, a, x1, b = g.bounds
    x = (x0 + x1) / 2
    w.flat(g, z, GLASS)
    w.flat(shapely.box(x - .06, a, x + .06, b), z + .05, TRIM)
    for k in bars:
        w.flat(shapely.box(x0, a + (b - a) * k - .06, x1, a + (b - a) * k + .06), z + .04, TRIM)
    if sill:
        w.box(x0 - .25, x1 + .25, a - .2, a, 0, .2, TRIM)
    if head:
        w.box(x0 - .35, x1 + .35, b + .15, b + .45, 0, .38, TRIM)
    if head in ("p", "s"):
        w.plate(_gable(x, (x1 - x0) / 2 + .35, b + .45, .7, head == "s"), .3, 0, TRIM)


def _garland(w: Wall, x0, x1, y, drop, z) -> None:
    """One that hangs between two points: a ridge and what falls away from it on both sides."""
    t = np.linspace(0, 1, 5)
    line = [(x0 + (x1 - x0) * k, y - 4 * drop * k * (1 - k), .06 + .36 * k * (1 - k)) for k in t]
    for (a, b, e), (c, d, f) in zip(line, line[1:]):
        for s in (-1, 1):
            quad(w.M, [w.P(a, b, z + e), w.P(c, d, z + f), w.P(c, d + s * f * 1.2, z), w.P(a, b + s * e * 1.2, z)], (w.face[0], s * .6, w.face[2]), TRIM)


def _dormer(w: Wall, y, rich, fine) -> None:
    """A window of stone in the steep roof."""
    h, t = (.95, 3.0) if rich else (.7, 2.3)
    w.box(-h, h, y, y + t, -2.0, -.25, BLANK if rich else SHEET)
    w.flat(_bow(0, h * 1.15, y + .5, y + t - .3) if rich and fine else shapely.box(-h * .6, y + .5, h * .6, y + t - .3), -.22, GLASS)
    if rich:
        w.plate(_gable(0, h + .25, y + t, .85, True), -.05, -1.9, TRIM)
        if fine:
            w.flat(shapely.box(-.05, y + .5, .05, y + t - .3), -.18, TRIM)
            for e in (-1, 1):  # its scrolls
                w.plate(shapely.Polygon([(e * h, y), (e * (h + .75), y), (e * (h + .2), y + .9), (e * h, y + 2.2)]), -.35, -.7, TRIM)
    else:
        w.box(-h - .12, h + .12, y + t, y + t + .2, -1.9, -.1, SHEET)


def _upper(w: Wall, s, rich, bow, fine, y0=BELT) -> None:
    """The first floor and the attic over it: between flat columns a tall window under a gable, and a low one between hanging fruit."""
    h = s / 2
    hi, lo = shapely.box(-.95, y0 + 1.35, .95, 13.2), shapely.box(-.75, FIRST + 1.35, .75, 20.2)
    wall = shapely.box(-h, y0, h, EAVE)
    if not fine:
        w.flat(wall, 0, BLANK)
        for g in (hi, lo):
            w.flat(g, .03, GLASS)
        w.box(-h - .4, -h + .4, y0, 15.5, 0, .3, TRIM)
        return
    w.plate(wall.difference(hi.union(lo)), 0, -.5, BLANK)
    if rich > 1:
        _window(w, 0, 1.9, y0 + 1.35, 13.2, "s" if bow else "p", .5, True, False, (2, 4), .22)
        _window(w, 0, 1.5, FIRST + 1.35, 20.2, "", .5, True, False, (2, 2), .2)
        _flat_column(w, -h, y0 + .3, 15.5, .72, .3)
        w.box(-h - .5, -h + .5, y0, y0 + .95, 0, .42, TRIM)
        w.box(-h - .36, -h + .36, FIRST, EAVE - .7, 0, .22, TRIM)
        w.box(-h - .28, -h + .28, FIRST + 1.2, FIRST + 3.4, .2, .4, TRIM, top=.1)
        w.box(-1.25, 1.25, y0 + .1, y0 + 1.1, 0, .14, TRIM)
        for e in (-1, 1):
            _garland(w, *sorted((e * 1.15, e * (h - .5))), EAVE - 1.2, .6, .01)
        return
    _pane(w, hi, -.48, ("p", "s")[bow] if rich else "c", (.7,))
    _pane(w, lo, -.48, sill=rich)
    w.box(-h - .36, -h + .36, y0, 15.5, 0, .25, TRIM)
    if rich:
        w.box(-h - .5, -h + .5, 14.8, 15.5, 0, .42, TRIM)
        w.box(-h - .36, -h + .36, FIRST, EAVE - .7, 0, .22, TRIM)


def _ground(w: Wall, s, rich, fine, low) -> None:
    """The ground floor where no arcade stands before it: round-headed windows in walls with deep joints."""
    h = s / 2
    g = _bow(0, 2.3, 1.7, 6.0, 4 if rich else 3)
    if not fine:
        w.flat(shapely.box(-h, low, h, BELT), 0, BLANK)
        w.flat(shapely.box(-1.15, 1.7, 1.15, 5.8), .03, GLASS)
        return
    w.plate(shapely.box(-h, low, h, BELT).difference(g), 0, -.6, BLANK)
    _pane(w, g, -.58, "", (.7,), rich)
    if rich:
        w.box(-.25, .25, 5.8, 6.7, 0, .24, TRIM)
        w.plate(_ring(0, 4.85, 1.15, 1.45, 6), .1, 0, TRIM)
        w.box(-h - .5, -h + .5, low, 6.9, 0, .3, BLANK)
    else:
        w.box(-h - .5, -h + .5, low, 6.9, 0, .16, BLANK)


def _arch(w: Wall, s, fine) -> None:
    """A bay of the arcades: an open arch, a half column at the pier, a great man over the column, and a rail."""
    h, r, crown = s / 2, 1.62, 5.95
    g = shapely.box(-h, -1.5, h, 6.9).difference(_bow(0, 2 * r, -2, crown, 6))
    w.plate(g, 0, -.95, BLANK)
    _behind(w, g, -.95)
    W0, back = w.P, -ARCADE + .02
    door = _bow(0, 2.3, FLOOR, 5.2)
    w.flat(shapely.box(-h, 0, h, BELT - .5), back, BLANK)
    w.flat(door, back + .04, GLASS)
    quad(w.M, [W0(-h, FLOOR, 0), W0(h, FLOOR, 0), W0(h, FLOOR, back), W0(-h, FLOOR, back)], (0, 1, 0), LEVEL)
    quad(w.M, [W0(-h, 6.9, -.9), W0(h, 6.9, -.9), W0(h, 6.9, back), W0(-h, 6.9, back)], (0, -1, 0), LEVEL)
    quad(w.M, [W0(-h, BELT + .06, 0), W0(h, BELT + .06, 0), W0(h, BELT + .06, back), W0(-h, BELT + .06, back)], (0, 1, 0), LEVEL)
    if fine:
        w.plate(_ring(0, crown - r, r, r + .36, 6), .12, 0, TRIM)
        w.box(-.24, .24, crown - .25, crown + .75, 0, .34, TRIM)
        for e in (-1, 1):
            w.box(*sorted((e * (r - .08), e * (h - .4))), crown - r - .3, crown - r, -.5, .16, TRIM)
        w.flat(shapely.box(-.06, FLOOR, .06, 5.2), back + .1, TRIM)
    w.box(-h - .72, -h + .72, -1.5, 1.35, 0, .85, TRIM, top=.06)
    _col(w, -h, .12, 1.35, 6.9, .44, "corinthian", sides=12)
    w.box(-h - .62, -h + .62, 6.9, BELT, .3, .92, TRIM)
    # its foot in the rail, and who stands on it
    w.box(-h - .55, -h + .55, BELT, BELT + 1.35, -.45, .7, TRIM)
    _solid(w, -h - .66, -h + .66, BELT + 1.35, BELT + 1.55, -.55, .8)
    w.box(-h + .55, h - .55, BELT, BELT + .25, -.1, .3, TRIM)
    w.box(-h + .55, h - .55, BELT + 1.0, BELT + 1.2, -.12, .32, TRIM)
    if not fine:
        w.box(-h - .3, -h + .3, BELT + 1.55, BELT + 4.2, -.2, .4, TRIM)
        return
    n = 7
    for i in range(n):
        x = -h + .55 + (s - 1.1) * (i + .5) / n
        o.lathe(w.M, w.P(x, 0, .1)[::2], [(.07, w.S.y + BELT + .25), (.14, w.S.y + BELT + .5), (.06, w.S.y + BELT + 1.0)], 4, TRIM, crease=2)


def _spans(M, S, p, q, solid):
    """What of an edge lies in no pavilion."""
    line = shapely.LineString([p, q]).difference(solid)
    for l in shapely.get_parts(line):
        if l.length > .4:
            yield Wall(M, S, l.coords[0], l.coords[-1])


def _front(M, S, W: Wall, kind, fine, eave=EAVE) -> None:
    """One stretch of a wing: `court` the rich one, `terrace` the same behind an arcade, `plain`, `carree`, and `columns` for the great colonnade."""
    rich = {"court": 2, "terrace": 2, "carree": 1}.get(kind, 0)
    low = -2.5 if kind in ("plain", "columns") else -1.5
    n = int(W.L / (5.75 if rich or kind == "columns" else 6.8) + .5)
    if n < 1:
        W.flat(shapely.box(0, low, W.L, eave), 0, BLANK)
        return
    s = W.L / n
    xs = [s * (i + .5) for i in range(n)]
    for bow in (0, 1):
        some = xs[bow::2] if rich and fine else xs if not bow else []
        if not some:
            continue
        if kind == "columns":
            _times(M, W, some, lambda w: _pair(w, s, fine))
            continue
        _times(M, W, some, lambda w: _upper(w, s, rich, bow, fine))
        if kind != "terrace":
            _times(M, W, some, lambda w: _ground(w, s, rich > 1, fine, low))
    if fine and kind == "court":  # the courses of the piers
        for i in range(n + 1):
            a, b = max(0, s * (i - .5) + 1.55), min(W.L, s * (i + .5) - 1.55)
            for y in np.arange(.95, 6.6, .95):
                W.box(a, b, y + .06, y + .89, 0, .1, BLANK)
    if fine and rich > 1:
        _teeth(W, EAVE - .42, .26, .42, .8)
    if kind != "columns":
        for y, h, z in ((BELT, .5, .3), (FIRST, .3, .55), (FIRST - .3, .8, .3)):  # the ledges between the floors
            if kind != "terrace" or y != BELT:
                with wearing(M, TRIM=HEWN if rich else M.wear[TRIM]):
                    W.box(0, W.L, y - h, y, 0, z, TRIM)
    else:  # its ends are closed
        for a, b in ((0, 6.2), (W.L - 6.2, W.L)):
            W.box(a, b, BELT, 18.8, -3.3, .25, BLANK)
            W.box(a + .1, a + 1.2, BELT, 18.8, .2, .5, TRIM)
            W.box(b - 1.2, b - .1, BELT, 18.8, .2, .5, TRIM)
            W.flat(shapely.box((a + b) / 2 - 1, BELT + 1.2, (a + b) / 2 + 1, 14.4), .28, GLASS)
        for a, b in _cuts(0, W.L):  # a rail against the sky
            _solid(W, a, b, EAVE, EAVE + 1.3, -.7, -.3)
    # over the cornice a low wall with vases or shields, and the dormers behind it
    if rich > 1 and fine:
        def top(w):
            _solid(w, -.5, .5, EAVE, EAVE + 1.05, -.1, .5)
            o.lathe(w.M, w.P(0, 0, .2)[::2], [(.16, w.S.y + EAVE + 1.05), (.36, w.S.y + EAVE + 1.5), (.3, w.S.y + EAVE + 1.75), (.12, w.S.y + EAVE + 1.9), (.03, w.S.y + EAVE + 2.3)], 6, TRIM, crease=1)
        _times(M, W, [s * i for i in range(1, n)], top)


def _pair(w: Wall, s, fine) -> None:
    """The colonnade that looks to the town: columns two by two before a deep shade, on a plain ground floor."""
    h = s / 2
    w.flat(shapely.box(-h, -2.5, h, BELT), 0, BLANK)
    w.flat(shapely.box(-.8, 2.2, .8, 5.6), .03, GLASS)
    w.box(-h, h, BELT - .5, BELT, 0, .4, TRIM)
    w.flat(shapely.box(-h, BELT, h, EAVE), -3.2, BLANK)
    g = _bow(0, 1.9, BELT + 1.0, 14.4)
    w.flat(g if fine else g.envelope, -3.15, GLASS)
    quad(w.M, [w.P(-h, BELT, 0), w.P(h, BELT, 0), w.P(h, BELT, -3.2), w.P(-h, BELT, -3.2)], (0, 1, 0), LEVEL)
    quad(w.M, [w.P(-h, 18.8, .5), w.P(h, 18.8, .5), w.P(h, 18.8, -3.2), w.P(-h, 18.8, -3.2)], (0, -1, 0), LEVEL)
    w.box(-h, h, 18.8, EAVE, -.9, .1, TRIM)
    for x in (-h + .75, h - .75):
        _col(w, x, -.45, BELT, 18.8, .56, "corinthian", False, 8 if fine else 5)
    if fine:
        w.box(-1.3, 1.3, 14.7, 15.1, -3.2, -2.7, TRIM)
        w.box(-h + 1.5, h - 1.5, BELT, BELT + .9, -.5, -.3, TRIM)


# ------------------------------------------------------------------------------------------------ the wings

def _wing(M, S, plan, holes, kinds, solid, fine, eave=EAVE, steps=STEEP) -> None:
    """Fronts, cornice, roof, dormers and chimneys of a plan; `kinds(ring, u, v)` tells what sort of front has its middle there, or None for one that nobody sees."""
    rings = _rings(plan, holes)
    for i, r in enumerate(rings):
        _cornice(M, S, r, eave, 1.0, .85, fine)
        for p, q in zip(r, r[1:] + r[:1]):
            kind = kinds(i, (p[0] + q[0]) / 2, (p[1] + q[1]) / 2)
            if kind is None:
                continue
            for W in _spans(M, S, p, q, solid):
                if kind == "shut":  # over the glass roof of a court
                    W.flat(shapely.box(0, 15, W.L, eave), 0, BLANK)
                    continue
                _front(M, S, W, kind, fine, eave)
                rich = kind in ("court", "terrace")
                if steps is STEEP:
                    n = max(1, int(W.L / 5.75 + .5))
                    if (fine or rich) and W.L > 4:
                        _times(M, W, [W.L * (k + .5) / n for k in range(n)], lambda w: _dormer(w, eave + .05, rich, fine))
                    if fine and rich and W.L > 4:
                        _crest(W, 1, W.L - 1, eave + STEEP[2][1], -STEEP[2][0], .8)
                    m = round(W.L / (17.25 if rich else 23))
                    for k in range(m):
                        _chimney(W, W.L * (round((k + .5) * n / m) / n), eave + 4, eave + 10.6, -3.0, pots=bool(rich))
                elif fine:
                    for a, b in _cuts(0, W.L):
                        _solid(W, a, b, eave + .02, eave + 1.0, -.5, -.1)
    _roof(M, S, rings, eave + .02, steps)


def _glazed(M, S, court, y, fine) -> None:
    """A court with a roof of glass: a hip that rises from its walls, with bars of steel."""
    ring = _rings(court)[0]
    paths = np.array([S.w(*q) for q in ring])
    m = o.mitre(paths, True)
    inner = paths - m * 9
    with wearing(M, GLASS=PALE):
        _roof(M, S, [ring], y, [(-.3, 0), (9, 4.2)], GLASS, GLASS)
    n = 14 if fine else 0
    for a in range(len(ring) if n else 0):
        b = (a + 1) % len(ring)
        for k in range(n + 1):
            p, q = paths[a] + (paths[b] - paths[a]) * k / n, inner[a] + (inner[b] - inner[a]) * k / n
            _stick_(M, S, p, q, y + .08, y + 4.28)
    if n:
        for k in range(1, 12):
            p, q = inner[0] + (inner[1] - inner[0]) * k / 12, inner[3] + (inner[2] - inner[3]) * k / 12
            _stick_(M, S, p, q, y + 4.28, y + 4.28)


def _stick_(M, S, p, q, y0, y1, r=.09) -> None:
    from .danube import _stick
    _stick(M, (p[0], S.y + y0, p[1]), (q[0], S.y + y1, q[1]), r, SHEET)


# ------------------------------------------------------------------------------------------------ the pavilions

def _beam(W: Wall, y, h, xs, fine, half=1.0, far=1.35) -> None:
    """The entablature of a storey: it steps forward over each group of columns."""
    W.box(-.1, W.L + .1, y, y + h * .6, 0, .28, TRIM)
    with wearing(W.M, TRIM=HEWN):
        W.box(-.3, W.L + .3, y + h * .6, y + h, 0, .7, TRIM)
    for x in xs:
        W.box(x - half, x + half, y, y + h * .62, .2, far, TRIM)
        W.box(x - half - .22, x + half + .22, y + h * .62, y + h, .2, far + .35, TRIM)


def _pavilion(M, S, p, q, deep, sort, sides, through, fine, seed) -> None:
    c = _corners(p, q, deep)
    great, eave = sort == GREAT, {GREAT: 25.6, LESSER: 23.2, BLOCK: 23.0, PLAIN: 23.4}[sort]
    for i, (a, b) in enumerate(zip(c, c[1:] + c[:1])):
        W = Wall(M, S, a, b)
        if i in sides or not i:
            _face(W, sort, eave, deep / 2 if through else 0, fine, seed + i, not i and abs(p[1]) < 70)
        else:
            W.flat(shapely.box(0, -1.5, W.L, eave), 0, BLANK)
            for y, h in ((6.9, 1.1), (15.6, 1.4)):
                W.box(0, W.L, y, y + h, 0, .28, TRIM)
    ring = [tuple(v) for v in c]
    _cornice(M, S, ring, eave, 1.1, 1.0, fine)
    # the roof: a dome on a square, or a steep one with a swelling foot
    w = min(math.dist(p, q), deep) / 2
    if great:
        high, far = (17.5 if through else 15.0), w * .70
        steps = [(.3 + far * (1 - math.cos(t)), high * math.sin(t) / math.sin(1.35)) for t in np.linspace(0, 1.35, 8 if fine else 4)]
        steps[-1] = (steps[-1][0], high)
    elif sort == PLAIN:
        steps = [(.3, 0), (1.2, 1.2), (w * .9, 3.0)]
    else:
        high = 10.6 if sort == LESSER else 8.2
        far = min(4.6, w * .62)
        steps = [(.3, 0), (.3 + far * .16, high * .32), (.3 + far * .42, high * .64), (.3 + far, high)] if fine else [(.3, 0), (.3 + far * .42, high * .64), (.3 + far, high)]
    # (a last small step, so that all below it is slate)
    _roof(M, S, [ring], eave + .02, [*steps, (steps[-1][0] + .35, steps[-1][1] + .25)])
    if sort == PLAIN:
        return
    at, top = steps[-1], eave + steps[-1][1]
    for i, (a, b) in enumerate(zip(c, c[1:] + c[:1])):
        W = Wall(M, S, a, b)
        if fine:
            _crest(W, at[0], W.L - at[0], top + .15, -at[0] - .1, 1.5 if great else 1.1, 1.0 if great else 1.2)
            for (d0, y0), (d1, y1) in zip(steps, steps[1:]):  # lead on its hips
                for x, e in ((0, 1), (W.L, -1)):
                    quad(M, [W.P(x + e * d, eave + y + .06, -z + .06) for d, y, z in ((d0 - .02, y0, d0), (d0 + .28, y0, d0), (d1 + .28, y1, d1), (d1 - .02, y1, d1))], (W.face[0], .5, W.face[2]), SHEET)
        for k, x in enumerate((W.L * .5,) if great or W.L < 16 else (W.L * .22, W.L * .78)):
            y = eave + (6.3 if great else .3)
            if great and fine:  # a round window high in the dome, in a frame of lead
                z = -next(d0 + (d1 - d0) * (6.3 - y0) / (y1 - y0) for (d0, y0), (d1, y1) in zip(steps, steps[1:]) if y1 >= 6.3)
                eye = shapely.Point(x, y + 1.1).buffer(.85, quad_segs=4)
                W.plate(eye.buffer(.45).union(shapely.box(x - 1.3, y - .5, x + 1.3, y + .4)).difference(eye), z + .75, z - 2.0, SHEET)
                W.flat(eye, z + .5, GLASS)
            elif not great and (i or sort == BLOCK):
                _times(M, W, [x], lambda w: _dormer(w, y - .3, True, fine))
    # its chimneys stand at the sides, broad as a house
    if sort in (GREAT, LESSER):
        for a, b in ((c[1], c[2]), (c[3], c[0])):
            W = Wall(M, S, a, b)
            for x in (W.L * .24, W.L * .76):
                _chimney(W, x, eave + .5, top + .6 if not great else top - 1.5, -.7 if not great else -1.0, 1.35)


def _face(W: Wall, sort, eave, through, fine, seed, own=True) -> None:
    """The front of a pavilion: three bays of two storeys between columns; over them who carries the third on her head, or a low attic; and a carved gable."""
    M, L = W.M, W.L
    great, m = sort == GREAT, L / 2
    small = L < 16
    xs = [1.15, L - 1.15] if small else [1.35, L * .345, L * .655, L - 1.35]
    mids = [m] if small else [(xs[0] + xs[1]) / 2, m, (xs[2] + xs[3]) / 2]
    wide = min(3.8, L * .3)
    gate = round_(m, wide, -2, 6.3)
    holes = [round_(x, 2.0, 1.5, 5.6) if x != m else gate for x in mids]
    first = [round_(x, 2.5, 9.6, 14.6) if x == m else shapely.box(x - 1.0, 9.6, x + 1.0, 13.4) for x in mids]
    if great:
        third = [round_(x, 2.3 if x == m else 1.7, 18.6, 22.6) for x in mids]
    else:
        third = [shapely.box(x - .8, 18.4, x + .8, 20.7) for x in mids]
    all_ = shapely.union_all(holes + first + third)
    wall = shapely.box(0, -1.5, L, eave)
    if not fine:
        W.flat(wall.difference(gate) if through else wall, 0, BLANK)
        for g in [*(holes if not through else holes[:1] + holes[2:]), *first, *third]:
            W.flat(g.envelope, .03, GLASS)
        for y, h in ((6.9, 1.1), (15.6, 1.4)):
            W.box(-.1, L + .1, y, y + h, 0, .6, TRIM)
        for x in xs:
            for y0, y1 in ((0, 6.9), (BELT, 15.6)):
                W.box(x - .8, x + .8, y0, y1, 0, 1.0, TRIM)
            W.box(x - .5, x + .5, 17, eave - 1, 0, .8, TRIM)
        W.plate(_gable(m, L * .2 if not great else L * .36, eave, 3.4, sort != GREAT), .6, -2.5, TRIM)
        return
    W.plate(wall.difference(all_), 0, -.7, BLANK)
    if through:  # the passage into the next court
        side = [c for c in gate.exterior.coords if c[1] > -1]
        for g, h in zip(side, side[1:]):
            quad(M, [W.P(*g, -.7), W.P(*h, -.7), W.P(*h, -through), W.P(*g, -through)], tuple(np.subtract(W.P(m, 3, 0), W.P((g[0] + h[0]) / 2, (g[1] + h[1]) / 2, 0))), BLANK)
        a, b = m - wide / 2, m + wide / 2
        quad(M, [W.P(a, FLOOR, 0), W.P(b, FLOOR, 0), W.P(b, FLOOR, -through), W.P(a, FLOOR, -through)], (0, 1, 0), LEVEL)
    for g in holes:
        x0, _, x1, y1 = g.bounds
        x, r = (x0 + x1) / 2, (x1 - x0) / 2
        if own:
            W.plate(_ring(x, y1 - r, r, r + .34, 6), .14, 0, TRIM)
        W.box(x - .28, x + .28, y1 - .1, y1 + .55, 0, .36, TRIM)
        if g is gate and not through:
            W.flat(g, -.68, GLASS)
            with wearing(M, TIMBER=(K.WOOD, "#5b4632", .3)):  # doors
                W.box(x0, x1, 0, 4.0, -.68, -.5, TIMBER)
                W.box(x - .04, x + .04, 0, 3.8, -.5, -.44, IRON)
        elif g is not gate:
            _window(W, x, 2 * r, 1.5, y1, "", .68, True, True, (2, 3), .2) if own else _pane(W, g, -.68, "", (.6,))
    for g, x in zip(first, mids):
        if not own:
            _pane(W, g, -.68, "c" if x == m else "ps"[great], (.6,))
        elif x == m:
            _window(W, x, 2.5, 9.6, 14.6, "", .68, True, True, (2, 4), .3)
            W.box(x - .3, x + .3, 14.5, 15.4, 0, .4, TRIM)
            W.box(x - 1.9, x + 1.9, BELT + .1, BELT + .35, 0, 1.2, TRIM)  # a balcony
            W.box(x - 1.9, x + 1.9, BELT + 1.2, BELT + 1.4, .95, 1.2, TRIM)
            for i in range(10):
                W.box(x - 1.8 + .4 * i - .07, x - 1.8 + .4 * i + .07, BELT + .35, BELT + 1.2, 1.0, 1.14, TRIM)
        else:
            _window(W, x, 2.0, 9.6, 13.4, "s" if great else "p", .68, True, False, (2, 4), .24)
    for g, x in zip(third, mids):
        r = (g.bounds[2] - g.bounds[0])
        _window(W, x, r, g.bounds[1], g.bounds[3], "", .68, True, great, (2, 3), .24) if own else _pane(W, g, -.68)
    # the two orders
    pair = (-.62, .62) if great else (0,)
    spots, r, half = [x + e for x in xs for e in pair], .42 if great else .46, 1.25 if great else .75
    for y0, y1, h in ((0, 6.9, 1.1), (BELT, 15.6, 1.4)):
        foot = 1.35 if y0 == 0 else 1.2
        for x in xs:
            W.box(x - half, x + half, y0 - (1.5 if not y0 else 0), y0 + foot, 0, 1.45, TRIM)
        _times(M, W, spots if own else xs, lambda w: _col(w, 0, .85, y0 + foot, y1, r, "corinthian", False, 10) if own else w.box(-.55, .55, y0 + foot, y1, 0, .95, TRIM))
        for x in xs if not own else ():  # (seen from the quays: square ones do)
            for a, b, e in ((y0 + foot, y0 + foot + .3, .1), (y1 - .95, y1 - .5, .08), (y1 - .5, y1, .2)):
                W.box(x - .55 - e, x + .55 + e, a, b, 0, .95 + e, TRIM)
        for x in spots if own else ():
            W.box(x - .4, x + .4, y0 + foot, y1, 0, .16, TRIM)
        _beam(W, y1, h, xs, True, half)
        if great and own:
            _teeth(W, y1 + h * .42, .2, .5, .7)
    W.box(0, L, BELT, BELT + .5, 0, .2, TRIM)
    # the third storey
    if great:
        for x in xs:
            W.box(x - half, x + half, 17, 18.1, 0, 1.4, TRIM)
        for i, x in enumerate(spots):
            _figure_(M, W, x, 18.1, 4.3, .85, i + seed)
            W.box(x - .42, x + .42, 22.3, 22.75, .35, 1.3, TRIM)
        _beam(W, 22.75, 1.2, xs, True, half)
        y, rise, wide = eave, 4.2, L * .40
    else:
        for i, x in enumerate(xs):
            W.box(x - .6, x + .6, 17, eave - 1.1, 0, .35, TRIM)
            if own:
                _figure_(M, W, x, 17, 3.0, .9, i + seed)
        for x in mids if own else ():
            for e in (-1, 1):
                _garland(W, *sorted((x + e * 1.1, x + e * (1.9 if small else 2.4))), 21.2, .7, .01)
        y, rise, wide = eave, 2.0, L * (.24 if not small else .32)
    # what crowns it: a gable full of figures, or a bow over a great window in the roof
    if sort == PLAIN:
        y, rise, wide = eave, 3.0, L * .42
    elif not great:
        g = round_(m, 1.9, y + .6, y + 3.6)
        W.plate(shapely.box(m - wide, y, m + wide, y + 4.1).difference(g), .5, -3.4, BLANK)
        _window(W, m, 1.9, y + .6, y + 3.6, "", .4, True, True, (2, 3), .24, z=.5)
        for e in (-1, 1):
            W.box(*sorted((m + e * (wide - .7), m + e * wide)), y, y + 4.1, .5, .85, TRIM)
            if own:
                _figure_(M, W, m + e * (wide + .9), y + .05, 2.8, .2, 3 + e + seed)
        y += 4.1
    t = _gable(m, wide + .5, y, rise, not great and sort != PLAIN)
    W.plate(t, .5, -3.6 if not great else -3.0, BLANK)
    W.plate(t.difference(t.buffer(-.5, join_style="mitre")), 1.25, .45, TRIM)
    if great or sort == PLAIN and own:
        for i, k in enumerate((-.5, -.25, 0, .25, .5) if own else (-.2, .2)):
            h = (rise - .7) * (1 - abs(k)) * 1.05
            _figure(W, f"t{(i + seed) % 6}", m + k * wide, y + .1 + h / 2, h, -.5 * k, .55, .8)
    if great:
        for e in (-1, 1) if own else ():
            for k in (.86, 1.0):
                _figure_(M, W, m + e * (wide * k + 1.0), y + .05, 2.9, .3, int(k * 9) + seed)
    elif own:
        _figure(W, f"t{seed % 6}", m, y + rise * .42, rise * .62, 0, .55, .7)


def _figure_(M, W: Wall, x, y, h, z, seed, size="t") -> None:
    c = W.P(x, 0, z)[::2]
    o.carved(M, f"{size}{seed % 6}", c, W.S.y + y, (W.n[0], W.n[1]), (h * (-1 if seed // 6 % 2 else 1), h, h))


# ------------------------------------------------------------------------------------------------ the whole

def raise_(M, S, fine: bool) -> None:
    solid = shapely.union_all([shapely.Polygon(_corners(*p[:3])).buffer(.02) for p in PAVILIONS])

    def north(i, u, v):
        return "shut" if i else "terrace" if v == -70.6 else "court" if v > -130 and u < -200 else None if u > -13 and v > -80 else "plain"

    def south(i, u, v):
        return ("shut" if u > -120 else "plain") if i else "terrace" if v == 67.1 else "court" if u < -213 and v < 130 else None if abs(u + 235) < .1 else "plain"

    def square(i, u, v):
        return "carree" if i else "court" if -5 < u < 5 and -66 < v < 61 or abs(u + 7.5) < 1 and v < 62 else None if u < -12 else "columns" if u > 160 else "plain"

    _wing(M, S, NORTH, [MARLY, PUGET, KHORSABAD], north, solid, fine)
    _wing(M, S, SOUTH, [VISCONTI, STABLES], south, solid, fine)
    _wing(M, S, ARM, [], lambda i, u, v: None if u > -296 else "plain", solid, fine)
    _wing(M, S, SQUARE, [CARREE], square, solid, fine, steps=LOW)
    for c in (MARLY, PUGET, KHORSABAD, VISCONTI):
        _glazed(M, S, c, 17.0, fine)
    for u0, u1, v0, v1 in ((-48, -30, 88, 116), (-370, -338, 116, 126)):  # the lights over the great halls
        with wearing(M, GLASS=PALE):
            _roof(M, S, _rings([(u0, v0), (u1, v0), (u1, v1), (u0, v1)]), EAVE + STEEP[-1][1], [(0, 0), (.01, .8), (4, 2.6)], GLASS, GLASS)
    for c in (STABLES, CARREE):
        _deck(M, S, shapely.Polygon([S.w(*q) for q in c]), FLOOR, LEVEL)
    c = S.w(83, -5)  # the round basin in the middle of the square court
    o.lathe(M, c, [(6.4, S.y + FLOOR), (6.4, S.y + .9), (5.8, S.y + .95), (5.8, S.y + .7)], 40 if fine else 12, TRIM, crease=.3)
    M.level([(c[0] + 5.85 * math.cos(a), c[1] + 5.85 * math.sin(a)) for a in np.arange(20) * math.pi / 10], S.y + .74, GLASS)
    _gates(M, S, fine)
    for p, q in WALKS:
        W = Wall(M, S, p, q)
        n = max(1, round(W.L / 5.75))
        s = W.L / n
        xs = [s * (i + .5) for i in range(n)]
        _times(M, W, xs, lambda w: _arch(w, s, fine))
        W.box(0, W.L, 6.9, 7.4, -.9, .2, TRIM)
        with wearing(M, TRIM=HEWN):
            W.box(0, W.L, 7.4, BELT, -.9, .5, TRIM)
        if fine:
            for i in range(n):
                _figure_(M, W, s * i, BELT + 1.55, 2.75, .12, i * 5 + 3 * round(abs(p[0]) / 50), "f" if abs(p[0] + (q[0] - p[0]) * i / n + 128) < 34 else "t")
    for i, (p, q, deep, sort, both, through) in enumerate(PAVILIONS):
        _pavilion(M, S, p, q, deep, sort, both, through, fine, i * 3)
    _pediment(M, S, fine)


def _gates(M, S, fine) -> None:
    """The three great arches through which the quay is reached from the court."""
    ring = _rings(GATE)[0]
    for p, q in zip(ring, ring[1:] + ring[:1]):
        if abs(p[0] - q[0]) < 1:
            continue
        W = Wall(M, S, p, q)
        xs = [W.L * k for k in (.18, .5, .82)]
        arches = shapely.union_all([round_(x, 6.4 if i == 1 else 5.6, -3, 9.6) for i, x in enumerate(xs)])
        W.plate(shapely.box(0, -2.5, W.L, 15).difference(arches), 0, -7.7, BLANK)
        W.flat(shapely.box(0, 15, W.L, 19), 0, BLANK)
        W.box(0, W.L, 11.2, 12, 0, .6, TRIM)
        for i, x in enumerate(xs):
            r = 3.2 if i == 1 else 2.8
            if fine:
                W.plate(_ring(x, 9.6 - r, r, r + .5, 10), .2, 0, TRIM)
                W.box(x - .35, x + .35, 9.4, 10.8, 0, .5, TRIM)
            W.flat(shapely.box(x - 1.1, 13.2, x + 1.1, 17), .03, GLASS)
        for x in (.7, W.L * .34, W.L * .66, W.L - .7):
            if fine:
                _flat_column(W, x, 0, 11.2, 1.0, .4)
                _flat_column(W, x, 12, 18, .9, .35)
            else:
                W.box(x - .5, x + .5, 0, 18, 0, .4, TRIM)
    _cornice(M, S, ring, 19, 1.0, .8, fine)
    _roof(M, S, [ring], 19.02, STEEP)


def _pediment(M, S, fine) -> None:
    """The middle of the colonnade, under a broad gable, and the same towards the court."""
    for p, q, z in (((166.5, 5.2), (166.0, -22.6), 1.2), ((143.0, -22.6), (144.0, 5.2), .6)):
        W = Wall(M, S, p, q)
        L = W.L
        gate = round_(L / 2, 3.8, -3, 7.0)
        W.plate(shapely.box(0, -2.5, L, BELT).difference(gate), z, -3, BLANK)
        W.flat(gate, z - 1.0, GLASS)
        W.box(0, L, BELT - .5, BELT, z, z + .5, TRIM)
        W.plate(shapely.box(0, BELT, L, EAVE).difference(round_(L / 2, 3.2, 9.4, 16.5)), z - .9, -3, BLANK)
        W.flat(round_(L / 2, 3.2, 9.4, 16.5), z - 1.6, GLASS)
        for x in (1, 2.8, L * .30, L * .30 + 1.8, L * .70 - 1.8, L * .70, L - 2.8, L - 1):
            _col(W, x, z - .2, BELT, 18.8, .56, "corinthian", False, 8 if fine else 5)
        W.box(-.2, L + .2, 18.8, 20.6, z - .9, z + .5, TRIM)
        W.box(-.6, L + .6, 20.6, EAVE + .1, z - .9, z + 1.2, TRIM)
        t = _gable(L / 2, L / 2 + .6, EAVE + .1, 5.0, False)
        W.plate(t, z + .3, -8, BLANK)
        W.plate(t.difference(t.buffer(-.6, join_style="mitre")), z + 1.2, z + .2, TRIM)
        for i, k in enumerate((-.6, -.38, -.18, 0, .18, .38, .6) if fine else ()):
            h = 3.9 * (1 - abs(k))
            _figure(W, f"t{i % 6}", L / 2 + k * L / 2, EAVE + .4 + h / 2, h, -.4 * k, z + .35, .8)
