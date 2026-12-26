"""Buildings as one compact mesh, and a table that says what each wall is.

A building is its blocks (roofs.py) stood on the ground: walls, roof planes with eaves, parapets, cornices, bay windows,
chimneys and dormers are real geometry. What is flat or repeats, such as windows, frames, shopfronts and the rooms
behind the glass, is drawn by the viewer from the table: one row a wall, holding its floors, its window bays, which way
the street is and what is at pavement level, and one record a building, holding its family's measures and colours.
So a town of thousands is a handful of draw calls, and the trimmings the viewer hangs on near walls line up with it.
"""

from __future__ import annotations

import gc
import hashlib
import math
import os
import pickle
import re
from concurrent.futures import ProcessPoolExecutor
from concurrent.futures.process import BrokenProcessPool
from dataclasses import dataclass, field, replace

import numpy as np
import shapely
from scipy.spatial import cKDTree

from . import carpentry, castles, communes, facades as fa, fronts
from . import bagan, cloister, dzong, eastern, floodlight, geo, gevels, guilds, halls, hillside, oldtowers, once, palazzi, quarters, roofs, rooftops, tenshu, tract, vernacular, victorian, washes
from . import houses as told_of
from .facades import linear
from .roofs import FLAT, GABLE, HIP, Block, facets, rings, triangles
from .sources import heights
from .sources.overture import Feature

# what a triangle is made of; the viewer's shader and photocopy/gltf.py keep this order
WALL, PITCHED, LEVEL, BLANK, TRIM, IRON, ACCENT, TIMBER, SHEET, GILT, LAMP, GLASS, BRICKS, RAIL, LOUVRE = range(15)  # 15 to 18 are a bridge's deck (bridges.py), 19 the dark of an opening (ornament.HOLE); from SHEET on: domes, crosses, lit and plain glass, chimneys, balcony fronts, louvres
BACK, SIDE, FRONT = 1, 2, 3
SHOP = 1

ROW = 16  # numbers in a wall's row
TALL = 27.0  # metres to the eaves from which a building counts as a tall one, some nine storeys
FACTS = 56  # numbers in a building's record

NAMED = {"white": "#eceae4", "black": "#2b2b2d", "grey": "#8d8d8d", "gray": "#8d8d8d", "red": "#9c4637", "brown": "#7a5540", "beige": "#d9c8a7", "yellow": "#d9b968",
         "orange": "#c4793f", "green": "#6f8465", "blue": "#6b87a3", "pink": "#d8a59b", "silver": "#b9bcbf", "tan": "#cbb189", "maroon": "#6b2f2c"}
MATERIAL = {"brick": ("#94543f", fa.BRICK), "concrete": ("#b3aea5", fa.CONCRETE), "stone": ("#c2b69f", fa.ASHLAR), "wood": ("#8b6a4a", fa.DECK), "metal": ("#a4a8ab", fa.SEAM),
            "plaster": ("#e4dccb", fa.STUCCO), "cement_block": ("#a8a49b", fa.CONCRETE), "timber_framing": ("#dcd0b8", fa.STUCCO), "sandstone": ("#c9a877", fa.ASHLAR),
            "limestone": ("#d6cbb3", fa.ASHLAR), "marble": ("#e6e2da", fa.ASHLAR), "granite": ("#aca08a", fa.RUBBLE), "clad": ("#cfcac0", fa.CLAPBOARD)}
ROOF_MATERIAL = {"roof_tiles": ("#a4603f", fa.TILE), "slate": ("#4b4e54", fa.SLATE), "metal": ("#8f9496", fa.SEAM), "copper": ("#6e8078", fa.SEAM), "concrete": ("#9a968e", fa.FELT),
                 "thatch": ("#9c8555", fa.SLATE), "tar_paper": ("#4a4846", fa.FELT), "gravel": ("#8f897d", fa.FELT), "grass": ("#6a7c48", fa.STUCCO), "wood": ("#7d6248", fa.SLATE),
                 "paving": ("#aaa294", fa.FELT), "glass": ("#8aa0aa", fa.SEAM), "eternit": ("#77797b", fa.SLATE)}


CHART = re.compile(r"red|orange|#f00|#ff0000|#ffa500|#ff4500|#ff8c00", re.I)


def _fired(wall: np.ndarray) -> np.ndarray:
    """The colour of a brick wall for the colour somebody named. Only a red one is held back: cream bricks keep their red, or they would come out mint green."""
    if wall[0] > wall[1] > wall[2]:
        wall = np.array([min(wall[0], max(.5, wall[1] * 1.3)), max(wall[1], wall[0] / 3.6), max(wall[2], wall[0] / 6.5)])
    return (wall * .78 + float(wall @ (.21, .72, .07)) * .22) * .92


# Colours of the web's list, picked by name by whoever drew the house: "dark slate blue" was meant for blue-gray glass, and on the screen it is a violet no tower is painted in.
WEB = {"#483d8b": "#454d5c", "#6a5acd": "#5f6a80", "#7b68ee": "#7a86a0", "#9370db": "#8d88a0", "#4169e1": "#4a6488", "#6495ed": "#7f96b2", "#1e90ff": "#5583a8", "#00bfff": "#74a5bd",
       "#0000ff": "#3f5f8c", "#0000cd": "#3b5680", "#191970": "#2c3448", "#8a2be2": "#6d5d7c", "#4b0082": "#443b52", "#00ffff": "#8fb8bd", "#7fffd4": "#9cc4b4", "#ff00ff": "#a26a8e"}


def _slate(v) -> bool:
    """A bluish gray, as lead and slate have it."""
    v = str(v or "").strip().lower().lstrip("#")  # (who writes "blue" means blue)
    if not re.fullmatch("[0-9a-f]{6}", v):
        return False
    r, g, b = (int(v[i:i + 2], 16) for i in (0, 2, 4))
    return 16 <= b - r <= 40 and r <= g <= b < 190


def tag_colour(v: str | None) -> np.ndarray | None:
    if not v:
        return None
    v = NAMED.get(v.strip().lower(), v.strip().lower())
    v = WEB.get(v, v)
    try:
        if len(v.lstrip("#")) != 6:
            return None
        c = np.array(linear(v))
        # a colour somebody typed is purer and brighter than paint that has stood in the weather
        grey = float(c @ (.21, .72, .07))
        pure = (c.max() - c.min()) / max(c.max(), 1e-3)
        c = np.maximum(grey + (c - grey) * (1 - .55 * pure ** 1.5), .012)
        return c * min(1.0, .80 / float(c.max())) * (1 - .25 * pure)  # (all three together: with the red alone held down, every cream and bisque wall turned green)
    except ValueError:
        return None


@dataclass
class Job:
    poly: object
    base: float  # lowest ground at the footprint
    ground: float  # typical ground
    height: float  # metres above typical ground to the eaves, measured, mapped or guessed
    min_height: float
    floors: int | None
    shape: str | None
    family: fa.Family
    seed: int
    near: bool
    tags: dict
    rise: float | None = None  # height of the roof above the eaves, where the map says
    along: bool = True
    laser: tuple | None = None  # x, z, y of the returns on this roof, and their spacing
    edges: np.ndarray | None = None  # one line an outline edge: face, neighbour's top, ground at its start and end, metres of room before it
    shops: list = field(default_factory=list)  # (edge, metres along it, row in the shop list)
    where: str = ""
    relief: np.ndarray | None = None  # x, z, y of the ground under a building that stands on a slope
    south: bool = False  # of the equator, where the noon sun stands in the north
    floor: float | None = None  # how high the floor of a house on posts is
    posts: list = field(default_factory=list)  # lines of them: x, z and the ground
    deck: object | None = None
    rail: list = field(default_factory=list)  # the deck's open sides
    plan: dict | None = None  # what a house shares with its row (victorian.py)
    hour: float = 10.17  # what the clocks say


OWN = 390.0  # how far along a moulding lies when it means: of the stone of the wall behind it (facade.ts)


class Mesh:
    """Triangles, and the rows their walls refer to."""

    def __init__(self):
        self.P, self.N, self.U, self.K, self.R, self.T, self.rows = [], [], [], [], [], [], []
        self.items: list[tuple] = []  # what stands on the roof (rooftops.py)
        self.lie = (0.0, 0.0, 1.0, 0.0)  # a middle and a way for flat roofs' coverings to run
        self.plain = False  # while it is, mouldings are of the wall's own stone, not the paler kind (OWN); "half": of a colour between the two
        self.rows.append([0.0] * ROW)  # row 0: roofs, trim, all that is not a wall with openings

    def face(self, pts, n, kind, uv=None, row=0):
        """A flat convex face, its corners anticlockwise seen from the side n points to."""
        if self.plain and kind == TRIM:
            uv = [(OWN if self.plain is True else OWN + 1, 0.0)] * len(pts)
        if uv is None and kind == BLANK and abs(n[1]) < .5 and type(self) is Mesh:  # how far along its wall each corner lies: without it a pierced plate of stone has no blocks (gothic.py's tools at work on a parish tower)
            uv = [(p[0] * n[2] - p[2] * n[0] + 300, 0.0) for p in pts]
        o = len(self.P)
        self.P += pts
        self.N += [n] * len(pts)
        self.U += uv if uv is not None else [(0.0, 0.0)] * len(pts)
        self.K += [kind] * len(pts)
        self.R += [row] * len(pts)
        self.dress(kind, len(pts))
        self.T += [(o, o + i, o + i + 1) for i in range(1, len(pts) - 1)]

    def dress(self, kind, k):
        """Told of every k corners as they come, by whoever adds them: kit.Kit keeps what they are made of."""

    def upright(self, a, b, y0, y1a, y1b, kind=BLANK, row=0, u0=0.0, y0b=None):
        """A wall from a to b, left to right seen from outside."""
        dx, dz = b[0] - a[0], b[1] - a[1]
        L = math.hypot(dx, dz)
        if L < 0.01:
            return
        y0b = y0 if y0b is None else y0b
        n = (-dz / L, 0.0, dx / L)
        self.face([(a[0], y0, a[1]), (b[0], y0b, b[1]), (b[0], y1b, b[1]), (a[0], y1a, a[1])], n, kind, [(u0, 0.0), (u0 + L, 0.0), (u0 + L, 1.0), (u0, 1.0)], row)

    def level(self, pts, y, kind=LEVEL, up=True):
        """A flat outline, x and z, that need not be convex."""
        for t in triangles(shapely.Polygon(pts)) if len(pts) > 4 else [np.array(pts)]:
            a = 0.5 * sum(t[i][0] * t[(i + 1) % len(t)][1] - t[(i + 1) % len(t)][0] * t[i][1] for i in range(len(t)))
            q = [(p[0], y, p[1]) for p in (t if (a < 0) == up else t[::-1])]
            self.face(q, (0.0, 1.0 if up else -1.0, 0.0), kind, [self.lay(p[0], p[2]) for p in q])

    def lay(self, x, z):
        """Where a point of a flat roof lies in the roof's own directions, metres; three hundred is the middle."""
        cx, cz, c, s = self.lie
        x, z = x - cx, z - cz
        return min(640.0, max(0.0, x * c + z * s + 300)), min(640.0, max(0.0, z * c - x * s + 300))

    def box(self, c, d, half, y0, y1, kind=TRIM, top=None, under=False):
        """An upright box: centre, the way its length runs, half length and half width."""
        ax, az, (l, w) = d[0], d[1], half
        q = [(c[0] + ax * s * l - az * t * w, c[1] + az * s * l + ax * t * w) for s, t in ((-1, -1), (-1, 1), (1, 1), (1, -1))]
        for i in range(4):
            self.upright(q[i], q[(i + 1) % 4], y0, y1, y1, kind)
        self.level(q, y1, kind if top is None else top)
        if under:
            self.level(q, y0, kind, up=False)

    def ledge(self, a, b, y0, y1, out, back=0.0, kind=TRIM, ends=True):
        """A moulding that stands out from the wall a to b."""
        dx, dz = b[0] - a[0], b[1] - a[1]
        L = math.hypot(dx, dz)
        n = (-dz / L, dx / L)
        A, B = (a[0] + n[0] * out, a[1] + n[1] * out), (b[0] + n[0] * out, b[1] + n[1] * out)
        a, b = (a[0] - n[0] * back, a[1] - n[1] * back), (b[0] - n[0] * back, b[1] - n[1] * back)
        self.upright(A, B, y0, y1, y1, kind)
        self.face([(A[0], y1, A[1]), (B[0], y1, B[1]), (b[0], y1, b[1]), (a[0], y1, a[1])], (0.0, 1.0, 0.0), kind)
        self.face([(a[0], y0, a[1]), (b[0], y0, b[1]), (B[0], y0, B[1]), (A[0], y0, A[1])], (0.0, -1.0, 0.0), kind)
        if ends:
            self.upright(a, A, y0, y1, y1, kind)
            self.upright(B, b, y0, y1, y1, kind)

    def turned(self, c, profile, sides=12, kind=TRIM, start=0.0, smooth=False):
        """A round thing: (radius, height) from the bottom up. Smooth shares its corners and rounds its light."""
        if smooth:
            from .ornament import lathe
            return lathe(self, c, profile, sides, kind, start)
        a = start + np.arange(sides + 1) * 2 * math.pi / sides
        ca, sa = np.cos(a), np.sin(a)
        for (r0, y0), (r1, y1) in zip(profile, profile[1:]):
            l = math.hypot(r1 - r0, y1 - y0)
            if l < 1e-4:
                continue
            ny, nr = (r0 - r1) / l, (y1 - y0) / l
            for i in range(sides):
                j, m = i + 1, (a[i] + a[i + 1]) / 2
                q = [(c[0] + ca[i] * r0, y0, c[1] + sa[i] * r0), (c[0] + ca[i] * r1, y1, c[1] + sa[i] * r1), (c[0] + ca[j] * r1, y1, c[1] + sa[j] * r1), (c[0] + ca[j] * r0, y0, c[1] + sa[j] * r0)]
                v = [(m * r0 % 6, y0 % 64), (m * r1 % 6, y1 % 64), (m * r1 % 6, y1 % 64), (m * r0 % 6, y0 % 64)]
                keep = [0, 1, 2] if r0 < 1e-3 else [0, 1, 3] if r1 < 1e-3 else [0, 1, 2, 3]
                self.face([q[k] for k in keep], (math.cos(m) * nr, ny, math.sin(m) * nr), kind, [v[k] for k in keep])

    def row(self, *numbers) -> int:
        self.rows.append([float(v) for v in numbers] + [0.0] * (ROW - len(numbers)))
        return len(self.rows) - 1

    def arrays(self):
        return (np.array(self.P, np.float32), np.array(self.N, np.float32), np.array(self.U, np.float32), np.array(self.K, np.uint8), np.array(self.R, np.uint32),
                np.array(self.T, np.uint32), np.array(self.rows, np.float32))


# --------------------------------------------------------------------------------------------------------- walls

@dataclass
class Grid:
    """Where the floors of a wall lie."""
    ground: float
    first: float  # where the floors above the ground floor start
    storey: float
    floors: int  # above the ground floor
    top: float


def storeys(f: fa.Family, ground: float, eave: float, crown: float, told: int | None) -> Grid:
    H = max(eave - ground, 1.0)
    use = max(H - crown, 1.0)
    n = max(1, round((use - f.gh) / f.fh) + 1) if f.gh else max(1, round(use / f.fh))
    if told and 2.4 < H / told < (3.8 if f.fh < 3.1 else 5.6 if f.fh < 5 else 7.2):  # low rooms are never as tall as a palace's, whatever the map counted
        n = told
    whole = f.gh + (n - 1) * f.fh if f.gh else n * f.fh
    if not told and use > 1.13 * whole and use > .84 * (whole + f.fh) and not f.knee:  # rather one floor more than all of them stretched
        n, whole = n + 1, whole + f.fh
    k = use / whole
    if f.knee and 0 < use - whole < .55 * f.fh + f.knee:  # bare wall under the slope of the roof, not taller floors
        k = 1.0
    if n == 1 and f.gh:
        return Grid(ground, ground + (f.gh if k == 1 else use), f.fh, 0, ground + use)
    return Grid(ground, ground + f.gh * k, f.fh * k, n - 1 if f.gh else n, ground + use)


def in_step(g: Grid, of: Grid) -> Grid:
    """This wall's floors where the building's street front `of` has them: the ground falls from side to side and a wing goes up higher, but the
    floors run through. What is left over under the roof is bare wall."""
    if of.floors < 1 or of.storey < 2.3:
        return g
    first = of.first
    while first - g.ground > max(1.6 * of.storey, of.first - of.ground + .75 * of.storey):  # low on the slope it has a floor more
        first -= of.storey
    while first - g.ground < 2.25:
        first += of.storey
    n = math.floor((g.top - first) / of.storey + .12)
    if n < 0 or first > g.top + .3:
        return g
    return Grid(g.ground, first, of.storey if n else g.storey, n, g.top) if n else g


def hang(f: fa.Family, top: float) -> fa.Family:
    """The floors hung from where the photo shows the upper windows end, down to what is left for the ground floor. `top` is
    how high over the pavement the wall ends."""
    foot = f.head - f.wh  # of the upper windows
    if not f.head or f.arch == 2 or not 2.2 < foot < top - f.wh:
        return f
    crown = max(f.cornice[1], 0.2)
    sill = foot - (top - crown - f.fh)
    if not 0.25 < sill < min(1.7, f.fh - f.wh - 0.15):  # more wall over the windows than was thought, or less
        crown = max(0.2, top - f.fh - foot + f.sill)
        sill = foot - (top - crown - f.fh)
        if not 0.1 < sill < f.fh - f.wh:
            return f
        f = replace(f, cornice=(f.cornice[0], round(crown, 2)))
    use = top - crown
    n = max(1, round((use - max(f.gh, 2.6)) / f.fh))
    if use - n * f.fh < 2.4:
        n -= 1
    return replace(f, sill=round(sill, 3), gh=round(use - n * f.fh, 3)) if n > 0 else f


def wall_row(M: Mesh, a, d, L, g: Grid, bays, face, low=0, attic=0, units=0, door=-1, dress=0, mask=0, shop=0) -> int:
    """x and z of the wall's left end and the way it runs come last. The building's number is filled in when all are gathered."""
    return M.row(0, L, g.ground, g.first, g.storey, g.floors, bays, face + 4 * low + 16 * attic + 32 * units, door, dress, mask, shop, a[0], a[1], d[0], d[1])


def _match(p, q, E, off=0.08):
    """Which outline edge a block's edge lies on, or no further from it than `off`; or -1."""
    a, d, L = E
    mx, mz = (p[0] + q[0]) / 2, (p[1] + q[1]) / 2
    rx, rz = mx - a[:, 0], mz - a[:, 1]
    t, s = rx * d[:, 0] + rz * d[:, 1], np.abs(-rx * d[:, 1] + rz * d[:, 0])
    dx, dz = q[0] - p[0], q[1] - p[1]
    l = math.hypot(dx, dz)
    ok = (t > -0.05) & (t < L + 0.05) & (s < off) & ((dx * d[:, 0] + dz * d[:, 1]) / l > 0.97)
    return int(np.argmin(np.where(ok, s, 9e9))) if ok.any() else -1


def _breaks(p, q, planes):
    """Shares of the way from p to q where the roof line bends."""
    y0, y1 = [a * p[0] + b * p[1] + c for a, b, c in planes], [a * q[0] + b * q[1] + c for a, b, c in planes]
    out = {0.0, 1.0}
    for i in range(len(planes)):
        for j in range(i):
            d0, d1 = y0[i] - y0[j], y1[i] - y1[j]
            if d0 * d1 < 0:
                t = d0 / (d0 - d1)
                y = y0[i] + (y1[i] - y0[i]) * t
                if 0.01 < t < 0.99 and all(y <= u + (v - u) * t + 1e-6 for u, v in zip(y0, y1)):
                    out.add(t)
    return sorted(out)


def _offset(ring, out):
    """An outline with each edge moved its own distance outward."""
    n = len(ring)
    d = np.roll(ring, -1, 0) - ring
    L = np.maximum(np.hypot(d[:, 0], d[:, 1]), 1e-6)
    nx, nz = -d[:, 1] / L, d[:, 0] / L
    P = []
    for i in range(n):
        j = i - 1
        det = nx[j] * nz[i] - nz[j] * nx[i]
        if abs(det) < 0.15:
            k = i if out[i] > out[j] else j
            P.append((ring[i, 0] + nx[k] * out[k], ring[i, 1] + nz[k] * out[k]))
        else:
            P.append((ring[i, 0] + (out[j] * nz[i] - out[i] * nz[j]) / det, ring[i, 1] + (out[i] * nx[j] - out[j] * nx[i]) / det))
    return np.array(P)


def _slid(ring, planes):
    """An outline with a corner more where a roof that runs level over a wall begins to slide down a storey or more, over a garage as a rule: the
    wall under the level part has all its floors, and only the rest is low."""
    out = []
    for p, q in zip(ring, np.roll(ring, -1, 0)):
        out.append(p)
        L = math.hypot(*(q - p))
        ts = _breaks(p, q, planes) if L > 4 else ()
        if not 3 <= len(ts) <= 4:
            continue
        ys = [min(a * x + b * z + c for a, b, c in planes) for x, z in (p + (q - p) * t for t in ts)]
        if len(ts) == 3 and max(ys) - max(ys[0], ys[2]) > 1.2 or len(ts) == 4 and (ts[2] - ts[1]) * L < 2.5:
            continue  # a gable
        for i, end in ((1, 0), (len(ts) - 2, -1)):
            if ys[i] - ys[end] > 2.2 and abs(ts[i] - ts[end]) * L > 1.5 and not np.allclose(out[-1], p + (q - p) * ts[i]):
                out.append(p + (q - p) * ts[i])
    return np.array(out)


def _parted(ring, before):
    """An outline with a corner more wherever one of these outlines, that run along it for a while, ends on an edge of it."""
    out = []
    for p, q in zip(ring, np.roll(ring, -1, 0)):
        out.append(p)
        d, L = q - p, math.hypot(*(q - p))
        if L < .3:
            continue
        ts = []
        for o in before:
            c = np.asarray(o.exterior.coords)[:, :2]
            t, off = (c - p) @ d / (L * L), np.abs((c - p) @ np.array([-d[1], d[0]])) / L
            ts += [float(v) for v in t[(off < .03) & (t * L > .1) & ((1 - t) * L > .1)]]
        last = 0.0
        for t in sorted(ts):
            if (t - last) * L > .1:
                out.append(p + d * t)
                last = t
    return np.array(out)


def build_one(j: Job):
    poly = j.poly
    if not poly.is_valid:  # walls that touch or cross: its largest sound part stands, and the town with it
        j.poly = poly = max(roofs._parts(poly.buffer(0)), key=lambda q: q.area, default=shapely.Polygon())
    if poly.is_empty or poly.area < 4 and not j.tags.get("look"):
        return None
    rng = np.random.default_rng(j.seed)
    a = roofs.principal(poly)[0]
    lie = (poly.centroid.x, poly.centroid.y, math.cos(a), math.sin(a))
    M = Mesh()
    M.lie, M.hour = lie, j.hour
    from . import landmarks
    try:
        done = landmarks.build(j, M, rng)
    except Exception as e:  # one strange outline on the map must not cost anybody a whole world: a plain house stands there, and the log says so
        if "PYTEST_CURRENT_TEST" in os.environ:
            raise
        print(f"  a landmark could not be raised, a plain house stands in its place: {j.tags.get('name') or j.tags.get('id')} ({type(e).__name__}: {e})", flush=True)
        done, M = None, Mesh()
    if done is not None and j.near and M.T and j.tags.get("look") and not j.tags.get("thing"):
        from . import floating
        if mended := floating.mend(M, j.ground):
            print(f"  hung in the air: {j.tags.get('name') or 'a landmark'}, {', '.join(f'{n} triangles {how}' for how, n in mended[:4])}", flush=True)
    if done is None:
        if j.tags.get("thing"):
            return None  # a tower or a statue that cannot be told is left out: no house stands there
        M = Mesh()
        M.lie, M.hour = lie, j.hour
        blocks, seen = shape(j, rng)
        if only := (j.tags.get("tract") or {}).get("only"):  # the bricks before another house's front (tract.py): built with it, and all but them left out
            house = Mesh()
            house.lie, house.hour, house.bricks = lie, j.hour, M
            stand(replace(j, family=only), house, blocks, rng)
            return (*M.arrays(), max(p[1] for p in M.P), seen, True, [], None) if M.T else None
        stand(j, M, blocks, rng)
        done = (max(float(np.max(b.top(*np.asarray(b.poly.exterior.coords)[:, :2].T))) for b in blocks), seen, all(b.kind == FLAT for b in blocks))
    elif j.near and M.T and j.family.skin in (fa.ASHLAR, fa.RUBBLE, fa.BRICK, fa.DRYSTONE) and "eastern" not in j.tags:  # the ledges of an old church or a castle have left their marks on it
        from . import soot
        soot.house(M, (WALL, BLANK), TRIM, j.where in fa.NEW_WORLD or j.where == "australia", j.ground)
    if not M.T:
        return None
    return *M.arrays(), *done, M.items, j.tags.get("towers"), M.__dict__.get("coats")


def shape(j: Job, rng) -> tuple[list[Block], bool]:
    """The building's blocks, and whether anybody measured them."""
    from . import clothhall
    f = j.family
    if f.name == "cloth hall" and j.near and j.tags.get("cloth") and not j.tags.get("part") and (great := clothhall.roof(j, j.ground + j.height, j.height)):
        return great, False
    if j.laser is not None:
        x, z, y, cell = j.laser
        if len(y) >= 10:
            got = roofs.measured(j.poly, x, z, y, cell, j.ground)
            return (_tented(j, y, rng) if _blurred(j, got, y) else got), True
    if j.tags.get("guild") and j.poly.area > guilds.GREAT and (one := roofs.one_hip(j.poly, j.ground + j.height, f.pitch, 7.0)):
        return one, False
    if j.plan and j.plan["top"] == "gable":  # one ridge from the street to the back
        R = rings(j.poly)[0]
        k = int((j.edges[:, 0] == FRONT).argmax())
        d = R[(k + 1) % len(R)] - R[k]
        wide = math.hypot(*d)
        d, s, eave = d / wide, 2 * j.rise / wide, j.ground + j.height
        a, b = float(R[k] @ d), float(R[k] @ d) + wide
        return [Block(j.poly, [(s * d[0], s * d[1], eave - s * a), (-s * d[0], -s * d[1], eave + s * b)], roofs.GABLE)], j.plan["surveyed"]
    kind = {"gambrel": "gabled", "saltbox": "gabled", "half_hipped": "hipped", "onion": "dome", "sawtooth": "flat", "spherical": "dome"}.get(j.shape, j.shape)
    if kind is None:
        old = j.tags.get("old") or j.near and f.pitched >= .85 and j.where in fa.OLD_WORLD and 600 < j.poly.area < 6000 and j.height < 17  # (nor does a convent at the edge of an old center lie under gravel: Bergamo)
        kind = f.kind if old and f.pitched >= .85 and j.poly.area > 600 and f.kind in ("gabled", "hipped") or rng.random() < f.pitched and (j.poly.area < 1400 and j.height < 26 or old and j.height < 45 or j.tags.get("range")) else "flat"
        if old and not j.tags.get("range") and kind in ("hipped", "gabled") and (j.poly.area > 900 or j.poly.area > 300 and any(shapely.Polygon(h).area > 20 for h in j.poly.interiors)):
            return roofs.ranges(j.poly, j.ground + j.height, f.pitch * (.9 + .2 * rng.random())), False
    if kind == "flat" and not j.shape and not j.min_height and (j.relief is not None or f.name == "cycladic"):
        steps = terraces(j, rng)
        if len(steps) > 1:
            return steps, False
    eave = j.ground + j.height
    if kind == "flat" and not j.shape and not j.min_height and rng.random() < f.steps and len(steps := setbacks(j, eave, rng)) > 1:
        return steps, False
    if kind == "mansard" and not j.shape:
        eave -= min(2.8, j.height * 0.25)
    if j.tags.get("railway") and j.poly.area > 260 and kind != "flat" and j.poly.area < .8 * j.poly.minimum_rotated_rectangle.area:  # wings that wind round a court, each under a steep roof
        return roofs.ranges(j.poly, eave, float(np.clip((j.rise or 8.0) / 7, .9, 1.7)), 14.0), False
    way = _ridge_way(j, rng) if f.gable is not None and "roof_orientation" not in j.tags else None
    return roofs.inferred(j.poly, eave, kind, f.pitch * (0.9 + 0.2 * rng.random()), j.along, j.rise or (10.0 if j.tags.get("range") else 7.0), way, bool(j.tags.get("range"))), False


def _blurred(j: Job, got: list[Block], y) -> bool:
    """Whether a small house came out flat only because its survey is coarse. A height a metre over ten metres of roof, on an outline that is off by one, explains no
    slope better than none; but a flat roof is level, and here the heights differ by half a metre and more. In Reine every third cabin stood there as a box."""
    if j.family.pitched < .95 or j.shape == "flat" or j.family.kind not in ("gabled", "hipped") or not 30 < j.poly.area < 2000 or j.height > 14:
        return False
    broad = j.poly.area > 450  # (a school or a hall of shops may well be flat, and in several steps)
    if broad and j.tags.get("subtype") not in (None, "residential"):
        return False
    if sum(b.poly.area for b in got if b.kind == FLAT) < .5 * j.poly.area:
        return False
    lo, hi = np.percentile(y[y > np.median(y) - 2.5], (10, 90))
    return hi - lo > (2.2 if broad else .45) or j.shape in SLOPING


def _tented(j: Job, y, rng) -> list[Block]:
    """The ordinary roof of its region with its ridge where the survey saw the highest of it."""
    f = j.family
    _, long, wide = roofs.principal(j.poly)
    top, pitch = float(np.percentile(y, 96)) + .15, f.pitch * (.9 + .2 * rng.random())
    half = min(long, wide) / 2
    rise = min(pitch * half, max(.3 * half, top - j.ground - 2.3), 5.0)
    kind = j.shape if j.shape in ("gabled", "hipped") else f.kind
    way = _ridge_way(j, rng) if f.gable is not None and "roof_orientation" not in j.tags else None
    return roofs.inferred(j.poly, max(top - rise, j.ground + 2.1), kind, rise / max(half, .5), j.along, j.rise or 7.0, way)


def _ridge_way(j: Job, rng) -> tuple[float, float] | None:
    """Which way the ridge runs where a region has a habit: into the street behind a gable, or along it. A long house keeps to its length."""
    gable = rng.random() < j.family.gable
    if j.edges is None:
        return None
    R = np.concatenate(rings(j.poly))
    d = np.concatenate([np.roll(r, -1, 0) - r for r in rings(j.poly)])
    l = np.hypot(d[:, 0], d[:, 1])
    if len(j.edges) != len(R) or not (j.edges[:, 0] == FRONT).any():
        return None
    i = int(np.where(j.edges[:, 0] == FRONT, l, 0).argmax())
    way = d[i] / max(l[i], 1e-6)
    a, b = R @ way, R @ (-way[1], way[0])
    front, deep = np.ptp(a), np.ptp(b)
    row = (j.edges[:, 1] > j.ground + 2).any()  # neighbours stand against it
    if gable and front > 1.7 * deep:
        gable = False
    elif not gable and deep > (2.6 if row else 1.5) * front:
        gable = True
    if j.tags.get("guild") and front > 15:  # seven houses behind one front lie under one roof along the square (the Dukes of Brabant, Brussels)
        gable = False
    return (-way[1], way[0]) if gable else (way[0], way[1])


def setbacks(j: Job, eave: float, rng) -> list[Block]:
    """A tower of between the wars draws in as it climbs, a few metres at a time."""
    out, p, whole, floor = [], j.poly, j.poly.area, j.ground
    levels = sorted(rng.uniform(.45, .93, int(rng.integers(1, 4)))) if j.height > 40 else [rng.uniform(.68, .85)]
    for k in levels:
        q = p.buffer(-rng.uniform(2.2, 3.8), join_style="mitre")
        q = max(getattr(q, "geoms", [q]), key=lambda g: g.area)
        y = floor + round((eave - floor) * k / j.family.fh) * j.family.fh
        if q.is_empty or q.area < .3 * whole or q.area < 120 or out and y - out[-1].planes[0][2] < 5 or eave - y < 5:
            continue
        out += [Block(g, [(0.0, 0.0, y)]) for g in roofs._parts(p.difference(q), 1.0)]
        p = q
    return [*out, Block(p, [(0.0, 0.0, eave)])]


def terraces(j: Job, rng) -> list[Block]:
    """A flat-roofed building on a slope goes down it in steps: a house floor by floor, a block of flats by half its height at a time, for a roof
    let down at every floor makes a pyramid of it (Valparaíso). In the Cyclades one outline is often a whole heap of houses: there it is cut
    across as well, into cubes of one and two floors."""
    cubes = j.family.name == "cycladic"
    R = j.relief if j.relief is not None else np.array([[*j.poly.centroid.coords[0], j.ground]])
    slope = np.linalg.lstsq(np.column_stack([R[:, :2] - R[:, :2].mean(0), np.ones(len(R))]), R[:, 2], rcond=None)[0][:2] if len(R) > 3 else np.zeros(2)
    way = roofs.principal(j.poly)[0]
    if np.hypot(*slope) > 0.12:  # the walls' own direction that lies nearest the fall
        fall = math.atan2(slope[1], slope[0])
        way += round((fall - way) / (math.pi / 2)) * math.pi / 2
    c, s = math.cos(way), math.sin(way)
    P = np.asarray(j.poly.exterior.coords)[:, :2]
    a, b = P @ (c, s), P @ (-s, c)
    drop = abs(slope[0] * c + slope[1] * s)
    step = 2.8 if j.height < 10 else .5 * j.height
    deep = float(np.clip(step / max(drop, .01), 5.0, 11.0 if j.height < 10 else 40.0)) if not cubes else float(np.clip(2.8 / max(drop, .01), 4.6, 7.0))
    if (not cubes and drop * (a.max() - a.min()) < .93 * step) or j.poly.area > 6000:
        return []
    na = max(1, round((a.max() - a.min()) / deep))
    nb = max(1, round((b.max() - b.min()) / 6.2)) if cubes else 1
    out, scraps = [], []
    A = np.linspace(a.min() - .01, a.max() + .01, na + 1)
    for i in range(na):
        B = np.linspace(b.min() - .01, b.max() + .01, nb + 1)
        if cubes and nb > 1:
            B[1:-1] += rng.uniform(-1.2, 1.2, nb - 1)
        for k in range(nb):
            q = [(A[i], B[k]), (A[i + 1], B[k]), (A[i + 1], B[k + 1]), (A[i], B[k + 1])]
            cell = j.poly.intersection(shapely.Polygon([(x * c - z * s, x * s + z * c) for x, z in q]))
            for g in getattr(cell, "geoms", [cell]):
                if g.geom_type != "Polygon" or g.area < 1:
                    continue
                m = g.centroid
                near = np.argsort((R[:, 0] - m.x) ** 2 + (R[:, 1] - m.y) ** 2)[:4]
                y = float(R[near, 2].max() if len(R) > 4 else R[near, 2].mean())
                tall = j.height
                if cubes:
                    u = rng.random()
                    tall = max(2.7, j.height if j.tags.get("height") else 3.0) + (2.8 if u < .22 and g.area > 14 else 0) + rng.uniform(-.25, .35)
                (out if g.area > (9 if cubes else 14) else scraps).append(Block(g, [(0.0, 0.0, y + tall)]))
    if not out:
        return []
    for q in scraps:  # slivers take the height of the block they lean on
        q.planes = min(out, key=lambda o: o.poly.distance(q.poly)).planes
    return out + scraps


def _street_front(j: Job, main: list[Block], E, info, f: fa.Family) -> Grid | None:
    """The floors of the biggest wall on the street, which the building's other walls keep to; none for a house of one floor."""
    best, out, low = 0.0, None, []
    for b in main:
        flat = b.kind == FLAT
        for ring in rings(b.poly) if flat else [_slid(r, b.planes) for r in rings(b.poly)]:
            for p, q in zip(ring, np.roll(ring, -1, 0), strict=True):
                L = math.hypot(q[0] - p[0], q[1] - p[1])
                if L < 3 or (k := _match(tuple(p), tuple(q), E)) < 0 or int(info[k][0]) != FRONT:
                    continue
                t0 = float(np.dot(np.subtract(p, E[0][k]), E[1][k])) / max(E[2][k], .01)
                ga, gb = float(info[k][2]), float(info[k][3])
                g0, g1 = ga + (gb - ga) * t0, ga + (gb - ga) * (t0 + L / max(E[2][k], .01))
                ground = min(max(g0, g1), min(g0, g1) + 1.3)
                eave = min(float(b.top(*p)), float(b.top(*q))) + (0 if not flat or b.poly.area < 14 else .9 if f.cornice[1] > .45 else .45)
                if eave - ground > 2.2:
                    low.append(eave)
                if L * (eave - ground) > best:
                    best, out = L * (eave - ground), storeys(f, ground, eave, max(f.cornice[1], .2) if flat else .12, j.floors if len(main) < 3 else None)
    if out and out.floors and j.tags.get("tract"):  # bricks end at one height all along a front, under the eaves over the garage
        out = replace(out, first=min(out.first, *low))
    return out


def stand(j: Job, M: Mesh, blocks: list[Block], rng):
    """Raise walls to the blocks, and roof them."""
    from . import clothhall
    f, near = j.family, j.near
    E = []
    for r in rings(j.poly):
        d = np.roll(r, -1, 0) - r
        L = np.hypot(d[:, 0], d[:, 1])
        E.append((r, d / np.maximum(L, 1e-9)[:, None], L))
    E = tuple(np.concatenate([e[i] for e in E]) for i in range(3))
    info = j.edges if j.edges is not None and len(j.edges) == len(E[2]) else np.column_stack([np.full(len(E[2]), SIDE), np.full(len(E[2]), -1e9), np.full(len(E[2]), j.ground), np.full(len(E[2]), j.ground), np.zeros(len(E[2]))])
    # (on a slope as steep as a cliff the rock is drawn finer, and further back, than the ground that was measured under the house)
    foot = j.base - 0.4 - min(max(j.ground - j.base - 2.0, 0.0), 6.0) if not j.min_height else j.ground + j.min_height
    if j.floor is not None and near:
        foot = j.floor - 0.32
    main = [b for b in blocks if not b.extra]
    level = _footing(j, info)
    if level is not None:
        foot -= 3.0  # rubble goes down to the rock, and a cliff falls away faster than its survey
    style = dict(chance=rng.random(6), project=rng.random() < f.projecting, balcony=f.balcony if rng.random() < f.balconies else 0, escape=rng.random() < f.escape,
                 frame=rng.random() < f.frame, porch=rng.random() < f.porch, flight=rng.random() < f.flight)
    street = _street_front(j, main, E, info, f) if near and level is None and j.floor is None and not j.min_height else None
    style["street"] = street
    for nth, b in enumerate(main):
        flat = b.kind == FLAT
        crown = (max(f.cornice[1], 0.2) if flat else 0.12) if near else 0.3
        upstand = 0.0 if not flat or not near or b.poly.area < 14 else (0.9 if f.cornice[1] > 0.45 else 0.45)
        if flat and not upstand and near:
            upstand = 0.2
        # a wing runs on under the main roof: where its wall lies in that one's, only one of them is built
        before = [o.poly for o in main[:nth] if o.poly.intersects(b.poly) and o.poly.intersection(b.poly).area > .5]
        loops = [_parted(r, before) for r in rings(b.poly)] if before else rings(b.poly)
        if near and b.kind in (GABLE, HIP) and not j.plan:
            loops = [_slid(r, b.planes) for r in loops]
        eaves = []
        for ring in loops:
            out, open_walls = [], [None] * len(ring)
            n = len(ring)
            for i in range(n):
                p, q = tuple(ring[i]), tuple(ring[(i + 1) % n])
                L = math.hypot(q[0] - p[0], q[1] - p[1])
                if L < 0.03:
                    out.append(0.0)
                    continue
                k = _match(p, q, E)
                d = ((q[0] - p[0]) / L, (q[1] - p[1]) / L)
                if k >= 0 and before:
                    just_in = shapely.Point((p[0] + q[0]) / 2 + d[1] * .06, (p[1] + q[1]) / 2 - d[0] * .06)
                    if any(o.contains(just_in) for o in before):
                        out.append(0.0)
                        continue
                ts = _breaks(p, q, b.planes)
                pts = [(p[0] + (q[0] - p[0]) * t, p[1] + (q[1] - p[1]) * t) for t in ts]
                ys = [float(b.top(*s)) + upstand for s in pts]
                if k < 0:  # against another block: only what shows above it
                    out.append(0.0)
                    m = (p[0] + d[0] * L / 2, p[1] + d[1] * L / 2)
                    side = [(m[0] + d[0] * L * s - d[1] * 0.2, m[1] + d[1] * L * s + d[0] * 0.2) for s in (-0.4, 0.0, 0.4)]
                    low = min(max([float(o.top(*s)) for o in main if o is not b and o.poly.intersects(shapely.Point(s))], default=-1e9) for s in side)
                    if low < -1e8:
                        low = foot
                    if low >= min(ys) - 0.05 and len(ts) == 2:
                        continue
                    tall = min(ys) - low
                    if tall > 2.7 and L > 1.8 and f.wall != fa.SHEDS:
                        g = storeys(f, low, min(ys), crown, None)
                        if g.floors == 0:
                            g = Grid(low, low, tall - crown, 1, min(ys))
                        else:
                            g = Grid(low, low, (min(ys) - crown - low) / (g.floors + 1), g.floors + 1, min(ys))
                        high = j.height > TALL
                        row = wall_row(M, p, d, L, g, max(1, round(L / (f.bay * (1 if high else 1.15)))), SIDE if high else BACK)
                        kind = WALL
                    else:
                        row, kind = 0, BLANK
                    for a in range(len(ts) - 1):
                        M.upright(pts[a], pts[a + 1], low - 0.15, ys[a], ys[a + 1], kind, row, u0=ts[a] * L)
                    if row and near and flat:
                        oldtowers.front(M, p, d, L, replace(g, top=min(ys) - crown), max(1, round(L / f.bay)), j, False, whole=False)
                    continue
                face, beside, ga, gb, room = info[k]
                t0 = float(np.dot(np.subtract(p, E[0][k]), E[1][k])) / max(E[2][k], 0.01)
                t1 = t0 + L / max(E[2][k], 0.01)
                g0, g1 = ga + (gb - ga) * t0, ga + (gb - ga) * t1
                ground = j.floor if j.floor is not None else level if level is not None else min(max(g0, g1), min(g0, g1) + 1.3) if not j.min_height else foot
                party = beside > min(ys) - 2.2
                eave = min(ys) if len(ts) == 2 else min(ys[0], ys[-1])
                if level is not None and j.floor is None and max(g0, g1) - level > .9:  # a floor the street would half bury on this side is a cellar
                    each = storeys(f, ground, eave, crown, None).storey
                    ground = max(level, min(level + each * math.floor((max(g0, g1) - level - .9) / each + 1), eave - 2.2))
                elif level is not None and j.floor is None and max(g0, g1) - level > f.sill - .5:  # its windows stand clear of the grass
                    ground = max(level, min(max(g0, g1) - f.sill + .6, eave - 2.2))
                style["gevel"] = "" if party else gevels.wanted(j, ts, ys, L, int(face) == FRONT and near, rng)
                out.append(0.0 if party or not near or style["gevel"] else f.eaves)
                if party:
                    for a in range(len(ts) - 1):
                        M.upright(pts[a], pts[a + 1], foot, ys[a], ys[a + 1], BLANK)
                    continue
                if j.plan and int(face) == FRONT and j.plan["top"] != "corner":
                    out[-1] = 0.0 if flat else j.plan["deep"] + .2
                    victorian.front(replace(j, plan={**j.plan, "rise": float(max(ys) - eave)}), M, p, q, d, L, foot, eave, room)
                    continue
                if j.tags.get("palazzo") and palazzi.looks(j, p, d, L):
                    out[-1] = f.eaves if near else 0.0
                    palazzi.front(M, j, p, d, L, foot, ys, ts, ground)
                    continue
                if f.name == "cloth hall" and near and clothhall.fits(j, L, ts, ys, foot):
                    out[-1] = 0.0
                    clothhall.front(j, M, p, q, d, L, foot, eave, ground, int(face) == FRONT and beside < foot + 4, max(ys) > eave + 2.5)
                    for a in range(len(ts) - 1):  # (an eave that is not quite level, or the roof's end)
                        M.upright(pts[a], pts[a + 1], eave - .02, ys[a], ys[a + 1], BLANK)
                    continue
                g = storeys(f, ground, eave, crown, j.floors if len(main) < 3 else None)
                if street:
                    g = in_step(g, street)
                open_walls[i] = (foot, ys[0], ys[-1])
                if near and (own := _garage(j.tags.get("garage"), p, d, L)):  # a wall of its own, with a door as wide as it is and no other; the front goes on beside it
                    at = lambda u: (p[0] + d[0] * u, p[1] + d[1] * u)
                    for a, z in ((0.0, own[0]), own, (own[1], L)):
                        if z - a < .05:
                            continue
                        cut = [a / L, *(t for t in ts if a / L + 1e-3 < t < z / L - 1e-3), z / L]
                        P, T, Y = [at(t * L) for t in cut], [(t * L - a) / (z - a) for t in cut], [float(np.interp(t, ts, ys)) for t in cut]
                        if (a, z) == own:
                            row = wall_row(M, at(a), d, z - a, g, max(1, round((z - a) / f.bay)), FRONT, fa.GARAGE)
                            for m in range(len(cut) - 1):
                                M.upright(P[m], P[m + 1], foot, Y[m], Y[m + 1], WALL, row, u0=T[m] * (z - a))
                        else:
                            _wall(j, M, b, P[0], P[-1], d, z - a, P, T, Y, g, int(face), foot, k, t0 * E[2][k] + a, style, rng, beside, room)
                    continue
                _wall(j, M, b, p, q, d, L, pts, ts, ys, g, int(face), foot, k, t0 * E[2][k], style, rng, beside, room)
            _crowns(M)
            eaves.append(out)
            if near and f.corners:
                carpentry.corners(M, ring, open_walls, f.corners, TRIM)
        _roof(j, M, b, loops, eaves, upstand, near)
    if near and j.tags.get("guild") and j.poly.area > guilds.GREAT and len(info) == len(E[0]):
        n = len(rings(j.poly)[0])
        if (line := guilds.broadside(E[0][:n], info[:n, 0] == FRONT, j.tags.get("square"))) is not None:
            guilds.fronton(M, line, j.ground + j.height, j.seed, (BLANK, TRIM, GILT))
    if near:
        if j.floor is not None:
            carpentry.posts(M, j, TIMBER, BLANK if f.skin in (fa.DECK, fa.CLAPBOARD) else TIMBER)
        if j.plan and j.plan["top"] == "corner":
            victorian.turret(j, M, foot, j.ground + j.height)
        _above(j, M, blocks, main, rng)
    elif not j.tags.get("deck"):
        rooftops.afar(j, M, main)
        rooftops.summit(j, M, main)


def faces(dx: float, dz: float) -> str:
    """Which way a wall looks that runs along (dx, dz): east, south, west or north."""
    return ("east", "south", "west", "north")[int(round(math.atan2(dx, -dz) / (math.pi / 2))) % 4]


HILLS = {"italy", "iberia", "greece", "cyclades", "france", "balkans", "levant", "caucasus", "latin"}  # where old houses climb slopes on level footings of rubble


DUG = {"alps", "germany", "north", "east_europe"}  # where they were dug into the slope: three floors over a foot of stone on the low side, however far the ground falls


def _dug(f, lo: float, hi: float) -> float:
    """The lowest floor of a house dug into a slope: up to two floors below the ground behind it, and stone under that."""
    floor = max(f.fh, 2.6)
    return hi + .12 - floor * min(2, max(0, math.floor((hi + .12 - lo - .9) / floor)))


def _footing(j, info) -> float | None:
    """The one level an old house on a hillside is built up to all round, where the ground falls by more than a step under it."""
    if not j.near or j.floor is not None or j.min_height or j.where not in HILLS | DUG or j.family.wall != fa.PUNCHED or not len(info) or j.plan:
        return None
    lo, hi = float(np.min(info[:, 2:4])), float(np.max(info[:, 2:4]))
    if hi - lo < .9:
        return None
    top, floor = hi + .12, max(j.family.fh, 2.6)
    level = _dug(j.family, lo, hi) if j.where in DUG else top - floor * max(0, math.floor((top - lo - .35) / floor))  # on the low side it has whole floors more than on the high side
    if level - lo > 1.3 and (info[:, 0] == FRONT).any() and len(info) == len(j.edges if j.edges is not None else ()):  # and where that leaves a shop up on a wall over the street it faces, the house starts at that street
        front = info[info[:, 0] == FRONT]
        street = float(np.min(front[:, 2:4].max(1)))
        if street + .3 < level and not (j.where in DUG and j.ground + j.height - street > j.family.gh + 2.6 * j.family.fh):  # (not where that makes a fourth floor)
            return min(street + .12, j.ground + j.height - floor - .3)
    return min(level, j.ground + j.height - floor - .3) if level > lo + .3 else None


def _uphill(j, k, ground: float) -> float:
    """How much higher the street lies at the right end of a wall than at the left, if the floor stands well over it somewhere."""
    if j.edges is None or k >= len(j.edges):
        return 0.0
    a, b = float(j.edges[k][2]), float(j.edges[k][3])
    return b - a if abs(b - a) > .8 and ground - min(a, b) > .8 else 0.0


def _garage(told, p, d, L: float) -> tuple[float, float] | None:
    """From where to where along a wall its garage is, if a drive comes to it (suburb.py): x, z and the way out from there, and how wide."""
    if not told:
        return None
    x, z, nx, nz, wide = told
    u, off = (x - p[0]) * d[0] + (z - p[1]) * d[1], (x - p[0]) * d[1] - (z - p[1]) * d[0]
    if abs(off) > .6 or d[0] * nz - d[1] * nx < .9 or not wide / 2 - .4 < u < L - wide / 2 + .4:
        return None
    a, b = u - wide / 2 - .35, u + wide / 2 + .35
    return 0.0 if a < 1.2 else a, L if b > L - 1.2 else b


def _wall(j, M, b, p, q, d, L, pts, ts, ys, g, face, foot, k, along, style, rng, beside, room=0.0):
    """One wall on the outside, dressed for the way it faces."""
    f = j.family
    if face == FRONT and k in (j.tags.get("tract") or {}).get("fronts", ()):
        tract.front(j, M, p, d, L, pts, ts, ys, g, foot, k, along, style, rng, room)
        return
    windows = {w: v[side] for w in told_of.SIDED if isinstance(v := (j.tags.get("told") or {}).get(w), dict) and (side := faces(*d)) in v}
    if "bay" in windows:
        f = replace(f, bay=windows["bay"])
    peak = max(ys) - min(ys[0], ys[-1]) if len(ts) > 2 else 0
    street = face == FRONT
    n = max(1, round(L / f.bay)) if L > 1.5 else 0
    tall = j.height > TALL
    over = beside > foot + 0.55 * (min(ys) - foot)  # a neighbour covers most of it: what shows above that roof is a bare party wall
    step_ = "kin" in j.tags  # what stands beside it is another step of the same tower
    if over and f.wall == fa.PUNCHED and not street and not step_ and f.sides < .9:
        n = 0
    if tall and n and f.wall == fa.PUNCHED:  # it is seen from all round, and built the same all round
        n = 0 if face == SIDE and style["chance"][5] < 0.2 and beside > -1e8 and L < 14 and not step_ else n
    elif face == SIDE and f.wall == fa.PUNCHED and j.near:
        n = 0 if style["chance"][5] < 1 - f.sides and (beside > -1e8 or room < (1.2 if j.height > 14 else 3.5)) else max(1, round(L / (f.bay * 1.5))) if n else 0
    if j.tags.get("range") and n > 1 and beside < foot + 4 and min(ys) - foot > 9:
        castles.buttresses(M, p, d, L, n, foot, min(ys))
    low = door = mask = dress = shop = units = 0
    door = -1
    if street and n:
        mine = sorted((u - along, r) for e, u, r in j.shops if e == k and -0.5 <= u - along <= L + 0.5)
        if mine and j.floor is not None and 0 <= k < len(j.edges if j.edges is not None else ()) and g.ground - max(float(j.edges[k][2]), float(j.edges[k][3])) > .9:
            mine = []  # a shop has its floor at the street, not up on a stone base
        if j.tags.get("railway"):
            mine = []  # (the arcade is indoors)
        if mine and L > 2.6 and g.first - g.ground > 2.2 or mine and g.floors == 0:
            low, units, shop = SHOP, min(31, len(mine)), 1 + mine[0][1]
            if j.edges is not None and k < len(j.edges) and g.floors:  # one walks into a shop: its floor is the pavement before this wall, whatever the house's own floor is
                a_, b_ = float(j.edges[k][2]), float(j.edges[k][3])
                at_ = (a_ + b_) / 2 + .02
                if abs(at_ - g.ground) > .12:
                    g = replace(g, ground=min(max(at_, g.first - 5.4), g.first - 2.7))
        elif "loft" in f.name and f.skin == fa.BRICK or j.tags.get("railway") or (j.tags.get("told") or {}).get("shop") is False and f.wall == fa.PUNCHED:
            pass  # a warehouse comes down to the pavement in the same windows and piers, no hall of glass
        elif f.gh > 4.3 and j.height > 18 and not j.tags.get("old") or f.wall == fa.CURTAIN or tall:  # (no palace of old has a hall of glass)
            low = fa.LOBBY
        elif style["chance"][0] < f.garage and L > 5.2:
            low = fa.GARAGE
        door = (0 if style["chance"][1] < 0.5 else n - 1) if n < 5 else n // 2
        if rise := _uphill(j, k, g.ground):  # people come in where the street is level with the floor
            door = n - 1 if rise > 0 else 0
        if way_in := (j.tags.get("told") or {}).get("entrance"):  # a corner house has two fronts, and as a rule one door
            way_in = way_in if isinstance(way_in, dict) else {way_in: door}
            door = min(max(int(way_in[side_]), 0), n - 1) if (side_ := faces(*d)) in way_in else -1
        if (j.floor is not None or j.tags.get("monastic")) and k >= 0 and j.edges is not None and k < len(j.edges) and g.ground - max(float(j.edges[k][2]), float(j.edges[k][3])) > 2.7:
            door = -1  # nobody comes in over a drop
        if j.tags.get("monastic") and cloister.sheer(j, p, q):
            door = -1
        if style["project"] and g.floors >= 1 and L > 4.2 and g.first - g.ground > 2.2:
            mask = _bays(j, M, p, d, L, g, n, door, rng)
        dress = style["balcony"] if g.floors >= 1 or style["balcony"] == fa.TIMBER else 0
        if low in (0,) and style["chance"][2] < f.stoop and j.floor is None:  # a deck needs no steps
            dress += 8
        if style["escape"] and 3 <= g.floors <= 7 and L > 4.5:
            free = [c for c in range(n) if not mask >> c & 1 and c != 0] or [0]
            told = j.tags.get("told") or {}
            at, on = told.get("landing"), told.get("escape")
            at = at.get(faces(*d)) if isinstance(at, dict) else at
            at, over = (at[0], int(at[1]) - int(at[0]) + 1) if isinstance(at, list) else (at, 0)
            if not isinstance(on, dict) or on.get(faces(*d)):
                dress += 32 * (1 + (free[len(free) // 2] if at is None else min(max(int(at), 0), n - 1, 14))) + 512 * min(max(over, 0), 6)
    elif face in (BACK, SIDE) and n and f.balcony in (fa.LOGGIA, fa.SLAB, fa.TIMBER) and style["balcony"] and face == BACK:
        dress = style["balcony"]
    elif face in (BACK, SIDE) and n and f.balcony == fa.LONG and style["balcony"] and j.near and (room > 2.5 or beside > -1e8 and min(ys) - beside > 5.5) and L > 3:  # or it looks out over the roof below
        dress = style["balcony"]
    if f.ac and n and style["chance"][3] < 0.8:
        dress += 16
    if "window" in windows and not shop:
        from . import masses
        shop = masses.own(*windows["window"], int(f.arch))
    if f.loggia:
        dress &= ~7  # its balconies are counted in bays, not hung on by the viewer
    if street and n and j.near and style["flight"] and g.floors and shop <= 0 and not tall and not mask >> door & 1 and room > 5:
        if carpentry.flight(M, p, d, L, g, n, door, room, foot, (BLANK, TRIM, ACCENT, GLASS, LEVEL)):
            dress &= ~8
            low = fa.GARAGE if n > 1 and L > 5 else low
    jetty = min(f.jetty, room - 1.2) if street and j.near and not tall and g.floors and n and not mask else 0
    attic = 1 if peak > 2.3 else 0
    if jetty > .1:  # the ground floor stands back under the others
        in_ = lambda s: (s[0] + d[1] * jetty, s[1] - d[0] * jetty)
        row = wall_row(M, in_(p), d, L, Grid(g.ground, g.first, g.storey, 0, g.first), n, face, low, 0, units, door, dress & 8, 0, shop)
        M.upright(in_(p), in_(q), foot, g.first, g.first, WALL, row)
        M.upright(p, in_(p), foot, g.first, g.first, BLANK)
        M.upright(in_(q), q, foot, g.first, g.first, BLANK)
        M.level([p, q, in_(q), in_(p)], g.first, TIMBER, up=False)
        M.ledge(p, q, g.first - .06, g.first + .16, .04, kind=TRIM)
        for u in np.arange(.25, L, .8):  # the ends of the beams
            M.box((p[0] + d[0] * u + d[1] * jetty * .45, p[1] + d[1] * u - d[0] * jetty * .45), (-d[1], d[0]), (jetty * .5, .07), g.first - .2, g.first - .01, TRIM, under=True)
        up = replace(g, ground=g.first)
        row = wall_row(M, p, d, L, up, n, face, 0, attic, 0, -1, dress & ~8, 0, 0)
    else:
        row = wall_row(M, p, d, L, g, n, face, low, attic, units, door, dress, mask + .25 * (j.floor is not None), shop)  # a quarter over: a deck before the door, no steps
    if style.get("gevel"):
        gevels.build(M, style["gevel"], p, d, L, foot, ts, ys, row, (WALL, BLANK, TRIM, TIMBER, IRON), style["chance"][5] < {"canal house": .85, "dutch town house": .1}.get(f.name, 0), grand=bool(j.tags.get("guild")))
    else:
        for a in range(len(ts) - 1):
            M.upright(pts[a], pts[a + 1], foot if jetty <= .1 else g.first, ys[a], ys[a + 1], WALL, row, u0=ts[a] * L)
    if j.near and b.kind == FLAT and n:
        oldtowers.front(M, p, d, L, g, n, j, street)
    if street and n and j.near and j.tags.get("guild") and g.floors:
        ends, eave = style.get("gevel"), min(ys[0], ys[-1])
        tip = (ts[int(np.argmax(ys))] * L, max(y for _, y in gevels.outline(ends, L, ts, ys)) + (.6 if ends in ("neck", "tier") else .42)) if ends else None
        guilds.orders(M, p, d, L, g, n, f.ww, eave, tip, j.seed, lambda s, wide, y, tall_, m: wall_row(M, s, d, wide, Grid(y, y, tall_, 1, y + tall_), m, SIDE), (WALL, TRIM, GILT), f.sill, f.wh)
    if j.near and style["frame"]:
        carpentry.timbers(M, p, d, L, g, n, f, lambda u: float(np.interp(u / L, ts, ys)), TRIM, j.seed + k, low or jetty > .1)
    if street and n and j.near and style["porch"] and low == 0 and not mask and not tall:
        carpentry.porch(M, p, d, L, g, f, door, n, room, foot if j.floor is None else j.floor - .3, rng, _slope, TIMBER, TRIM)
    if street and n and j.near and f.gallery and not tall and not mask:
        carpentry.galleries(M, p, d, L, g, min(f.gallery, room - .4), IRON, TRIM)
    if street and n and j.near and f.skirt and g.floors and (low == 0 or f.gallery and shop > 0) and not mask:
        carpentry.skirt(M, p, d, L, g.first + (-.55 if f.gallery else .12), min(f.skirt, room - .3), _slope, TRIM)
    if j.near and f.loggia and f.rail[0] == fa.OUTSIDE and n and g.floors > 1:
        _stacks(j, M, p, d, L, g, n)
    out, tall = f.cornice
    if j.near and b.kind == FLAT and out and face in (FRONT, SIDE) and (street or style["chance"][4] < 0.25 and not over) and L > 1:
        top = min(ys)
        if out > 0.3:
            M.__dict__.setdefault("crowned", []).append((p, q, d, top, tall, out))  # they are drawn once all the walls are known, to meet at the corners
            if street and f.pediment:
                _pediment(M, p, d, L, top, tall, out)
        else:
            M.ledge(p, q, top - tall, top + 0.04, out, back=0.3)
    if j.near and street and f.band >= 0.7 and g.floors >= 2 and L > 2:  # the line over the ground floor
        M.ledge(p, q, g.first - 0.22, g.first, 0.16)
    for k_ in (j.tags.get("told") or {}).get("courses", ()) if j.near and street and L > 2 else ():
        _course(M, p, q, d, L, g.first + (min(int(k_), g.floors + 1) - 2) * g.storey)


# a cornice as an order has it, (how far out, how high) from its foot to the gutter: architrave, frieze, bed mould, the corona's drip, and a curve over all
CROWN = ((0, 0), (.12, 0), (.12, .06), (.16, .08), (.16, .10), (.22, .12), (.22, .15), (.07, .15), (.07, .55), (.20, .56), (.20, .59), (.30, .62), (.33, .66), (.42, .68), (.42, .715),
         (.80, .72), (.80, .80), (.84, .81), (.84, .835), (.87, .85), (.89, .88), (.93, .92), (.97, .935), (.97, .95), (1, .955), (1, 1))


def _course(M, p, q, d, L, y) -> None:
    """A band of bricks at one floor's edge, laid farther out course by course over a row of small teeth, and stepped back above."""
    n = max(1, round(L / .52))
    for i in range(n):
        u = (i + .5) * L / n
        M.box((p[0] + d[0] * u + d[1] * .06, p[1] + d[1] * u - d[0] * .06), d, (.12, .06), y - .34, y - .12, TRIM, under=True)
    for y0, y1, out in ((-.12, .02, .16), (.02, .18, .26), (.18, .30, .14)):
        M.ledge(p, q, y + y0, y + y1, out)


def _crowns(M) -> None:
    """The cornices of one ring of walls, cut to meet where the house turns a corner."""
    said = M.__dict__.pop("crowned", None)
    if not said:
        return
    from . import ornament
    was, turns = M.__dict__.get("turns"), []
    for _, q, d, top, tall, out in said:
        for p2, _, d2, top2, tall2, out2 in said:
            if math.dist(q, p2) < .05 and abs(d[0] * d2[0] + d[1] * d2[1]) < .3 and d[0] * d2[1] - d[1] * d2[0] < 0 and abs(top - top2) < .02 and (tall, out) == (tall2, out2):
                turns.append(q)
    M.__dict__["turns"] = turns
    for p, q, d, top, tall, out in said:
        ornament.moulding(M, [p, q], [(o * out, top - tall * (1 - y)) for o, y in CROWN] + [(out, top + .04), (-.3, top + .05)])
    if was is None:
        del M.__dict__["turns"]
    else:
        M.__dict__["turns"] = was


def loggia(f: fa.Family, seed: int, near: bool = True) -> int:
    """Which bays of a wall have balconies, as one number: every how many, counted from which, what their fronts are.
    The bays are counted from both ends of the wall to its middle, so that it is the same from either side."""
    if not f.loggia:
        return 0
    rail = f.rail[0] if near or f.rail[0] != fa.OUTSIDE else fa.SOLID
    return f.loggia[0] + 16 * (seed // 7 % f.loggia[0]) + 256 * rail


def _stacks(j, M, p, d, L, g, n):
    """Balconies one over another up the front of a tall building."""
    code, bw = loggia(j.family, j.seed), L / n
    every, first = code % 16, code // 16 % 16
    if bw < 2.2 or n < 2:
        return
    nx, nz, deep = -d[1], d[0], 1.15 + .1 * (j.seed // 11 % 5)
    # two bays side by side share one where every other bay or every bay would have it
    for i in range(n):
        if (min(i, n - 1 - i) + first) % every:
            continue
        a, b = i * bw + .12, (i + 1) * bw - .12
        q = [(p[0] + d[0] * u + nx * o, p[1] + d[1] * u + nz * o) for u, o in ((a, 0), (a, deep), (b, deep), (b, 0))]
        if any(shapely.contains_xy(j.poly, *q[k]) for k in (1, 2)):
            continue
        for k in range(1, g.floors):
            y = g.first + k * g.storey
            for s, t in zip(q, q[1:]):
                M.upright(s, t, y - .19, y + 1.06, y + 1.06, RAIL)
            M.level(q, y, TRIM)
            M.level(q, y - .19, TRIM, up=False)


def _pediment(M, p, d, L, top, tall, out):
    """A round gable standing on the middle of a cornice: a thick moulded rim, a row of blocks under it, a face set deep in it; it is a board of tin with nothing behind it."""
    r, n = min(.31 * L, 3.0), 32
    nx, nz = -d[1], d[0]
    at = lambda s, y, o: (p[0] + d[0] * s + nx * o, y, p[1] + d[1] * s + nz * o)
    a = np.linspace(math.pi, 0, n + 1)
    flat, wide = .55, min(.18 * tall, .22)  # much lower than a half circle
    ring = lambda R: [(L / 2 + R * math.cos(t), top + flat * R * math.sin(t)) for t in a]
    O, I, front, back, face = ring(r), ring(r - wide), out * .85, -.25, .05
    for (s0, y0), (s1, y1), (S0, Y0), (S1, Y1) in zip(O, O[1:], I, I[1:]):
        M.face([at(S0, Y0, front), at(S1, Y1, front), at(s1, y1, front), at(s0, y0, front)], (nx, 0.0, nz), TRIM)
        k = math.hypot(s1 - s0, y1 - y0)
        up = ((y0 - y1) / k, (s1 - s0) / k)
        M.face([at(s0, y0, front), at(s1, y1, front), at(s1, y1, back), at(s0, y0, back)], (d[0] * up[0], up[1], d[1] * up[0]), TRIM)
        M.face([at(S1, Y1, front), at(S0, Y0, front), at(S0, Y0, face), at(S1, Y1, face)], (-d[0] * up[0], -up[1], -d[1] * up[0]), TRIM)
        M.face([at(L / 2, top, face), at(S1, Y1, face), at(S0, Y0, face)], (nx, 0.0, nz), TRIM)
        M.face([at(L / 2, top, back), at(s0, y0, back), at(s1, y1, back)], (-nx, 0.0, -nz), TRIM)
    w1, h1 = .15, .17  # the block on its crown
    for s in (-w1, w1):
        M.face([at(L / 2 + s, top + flat * r - .04, front + .05), at(L / 2 + s, top + flat * r + h1, front + .05), at(L / 2 + s, top + flat * r + h1, front - .4), at(L / 2 + s, top + flat * r - .04, front - .4)], (d[0] * math.copysign(1, s), 0.0, d[1] * math.copysign(1, s)), TRIM)
    for o, k in ((front + .05, 1), (front - .4, -1)):
        M.face([at(L / 2 - w1, top + flat * r - .04, o), at(L / 2 + w1, top + flat * r - .04, o), at(L / 2 + w1, top + flat * r + h1, o), at(L / 2 - w1, top + flat * r + h1, o)], (nx * k, 0.0, nz * k), TRIM)
    M.face([at(L / 2 - w1, top + flat * r + h1, front + .05), at(L / 2 + w1, top + flat * r + h1, front + .05), at(L / 2 + w1, top + flat * r + h1, front - .4), at(L / 2 - w1, top + flat * r + h1, front - .4)], (0.0, 1.0, 0.0), TRIM)
    mid, less = ring(r - wide * .55), ring(r - wide - .14)
    for (s0, y0), (s1, y1), (S0, Y0), (S1, Y1) in zip(mid, mid[1:], less, less[1:]):  # a second step in the rim, and every other piece of it a block
        k = math.hypot(s1 - s0, y1 - y0)
        up = ((y0 - y1) / k, (s1 - s0) / k)
        M.face([at(s0, y0, front + .07), at(s1, y1, front + .07), at(s1, y1, front), at(s0, y0, front)], (d[0] * up[0], up[1], d[1] * up[0]), TRIM)
    for (s0, y0), (s1, y1), (S0, Y0), (S1, Y1) in list(zip(I, I[1:], less, less[1:]))[1:-1:2]:
        M.face([at(S0, Y0, front * .7), at(S1, Y1, front * .7), at(s1, y1, front * .7), at(s0, y0, front * .7)], (nx, 0.0, nz), TRIM)
        k = math.hypot(S1 - S0, Y1 - Y0)
        up = ((Y0 - Y1) / k, (S1 - S0) / k)
        M.face([at(S1, Y1, front * .7), at(S0, Y0, front * .7), at(S0, Y0, face), at(S1, Y1, face)], (-d[0] * up[0], -up[1], -d[1] * up[0]), TRIM)
        for (a0, b0), (a1, b1), way in (((S0, Y0), (s0, y0), -1), ((s1, y1), (S1, Y1), 1)):
            M.face([at(a0, b0, front * .7), at(a1, b1, front * .7), at(a1, b1, face), at(a0, b0, face)], (d[0] * way, 0.0, d[1] * way), TRIM)


def _bays(j, M, p, d, L, g, n, door, rng) -> int:
    """Bay windows up a front. Returns which window bays they cover, a bit each."""
    f, bw = j.family, L / n
    if n < 3:
        cols = [[0] if door else [n - 1]] if n > 1 else [[0]]
    elif n < 6:
        cols = [[n - 2, n - 1]] if door == 0 else [[0, 1]] if door == n - 1 else [[0], [n - 1]]
    else:
        step = 3 if n % 3 != 1 else 4
        cols = [[c, c + 1] for c in range(0, n - 1, step)]
    mask, nx, nz = 0, -d[1], d[0]
    top = g.top - 0.02
    for c in cols:
        if c[-1] > 22:
            break
        for i in c:
            mask |= 1 << i
        w = min(len(c) * bw - 0.25, 3.7)
        u = (c[0] + c[-1] + 1) / 2 * bw
        deep = min(0.95, w * 0.32) if f.canted else 0.6
        cant = deep if f.canted else 0.0
        at = lambda s, o: (p[0] + d[0] * s + nx * o, p[1] + d[1] * s + nz * o)
        q = [at(u - w / 2, 0), at(u - w / 2 + cant, deep), at(u + w / 2 - cant, deep), at(u + w / 2, 0)]
        y0 = g.first - 0.3
        G = Grid(g.first, g.first, g.storey, g.floors, g.top)
        for a, b in zip(q, q[1:]):
            l = math.hypot(b[0] - a[0], b[1] - a[1])
            e = ((b[0] - a[0]) / l, (b[1] - a[1]) / l)
            r = wall_row(M, a, e, l, G, 2 if l > 2.6 else 1, FRONT)
            M.upright(a, b, y0, top, top, WALL, r)
            for k in range(1, g.floors):  # a line of trim at each floor keeps a tall bay from reading as a tube
                M.ledge(a, b, g.first + k * g.storey - 0.13, g.first + k * g.storey + 0.05, 0.05, ends=False)
            M.ledge(a, b, y0, y0 + 0.24, 0.07, ends=False)
            M.ledge(a, b, top - 0.32, top, 0.16, back=0.05, ends=False)
        M.level(q, y0, TRIM, up=False)
        M.level(q, top, LEVEL)
    return mask


# --------------------------------------------------------------------------------------------------------- roofs

def _roof(j, M, b, loops, eaves, upstand, near):
    f = j.family
    if b.kind == FLAT and len(b.planes) == 1:
        y = b.planes[0]
        for t in triangles(b.poly):
            _slope(M, t, y)
        if upstand > 0.25:
            for ring in loops:
                if len(ring) < 3:
                    continue
                inner = _offset(ring, np.full(len(ring), -0.24))
                for i in range(len(ring)):
                    p, q, P, Q = ring[i], ring[(i + 1) % len(ring)], inner[i], inner[(i + 1) % len(ring)]
                    top, at = [float(b.top(*s)) + upstand for s in (p, q)], [float(b.top(*s)) for s in (P, Q)]
                    if math.hypot(*(q - p)) < 0.3 or np.dot(q - p, Q - P) <= 0:
                        continue
                    M.face([(p[0], top[0], p[1]), (q[0], top[1], q[1]), (Q[0], top[1], Q[1]), (P[0], top[0], P[1])], (0.0, 1.0, 0.0), TRIM)
                    M.upright(Q, P, at[1], top[1], top[0], BLANK, y0b=at[0])
        return
    out = b.poly
    if near and any(o > 0 for e in eaves for o in e):
        wide = shapely.Polygon(_offset(loops[0], np.array(eaves[0])))
        if wide.is_valid and wide.area > b.poly.area:
            out = wide.difference(shapely.unary_union([shapely.Polygon(h) for h in loops[1:]])) if len(loops) > 1 else wide
            if out.is_empty:  # a hole as wide as the house
                out = b.poly
            ring, far = loops[0], np.asarray(wide.exterior.coords)[:-1, :2]
            edge = PITCHED if f.thatch or f.thick < .12 else TRIM  # thin ones are the tiles themselves, with no board before them
            if len(far) == len(ring):
                for i in range(len(ring)):  # the board along the edge and the boards under it
                    if eaves[0][i] <= 0:
                        continue
                    k = (i + 1) % len(ring)
                    p, q, P, Q = ring[i], ring[k], far[i], far[k]
                    L = math.hypot(*(Q - P))
                    if L < 0.2:
                        continue
                    ts = _breaks(P, Q, b.planes)
                    A = [P + (Q - P) * t for t in ts]
                    I = [p + (q - p) * t for t in ts]
                    n = (-(Q - P)[1] / L, 0.0, (Q - P)[0] / L)
                    for s in range(len(ts) - 1):
                        y = [float(b.top(*v)) for v in (A[s], A[s + 1], I[s + 1], I[s])]
                        M.upright(A[s], A[s + 1], y[0] - f.thick, y[0] + 0.02, y[1] + 0.02, edge, y0b=y[1] - f.thick, u0=80)
                        M.face([(I[s][0], y[3] - 0.10, I[s][1]), (I[s + 1][0], y[2] - 0.10, I[s + 1][1]), (A[s + 1][0], y[1] - f.thick, A[s + 1][1]), (A[s][0], y[0] - f.thick, A[s][1])], (0.0, -1.0, 0.0), edge if f.thatch else TIMBER if f.eaves > 0.6 else TRIM)
    for g, y in facets(out, b.planes):
        for t in triangles(g):
            _slope(M, t, y)
    if near and not b.extra and not M.__dict__.get("walled"):
        carpentry.ridge(M, b, PITCHED, *((.5, .09) if f.thatch else (.16, .045)))


def _slope(M, t, plane):
    """A triangle of roof, its tiles laid down the fall."""
    a, b, c = plane
    l = math.sqrt(a * a + b * b + 1)
    n = (-a / l, 1 / l, -b / l)
    s = math.hypot(a, b)
    dx, dz = (-a / s, -b / s) if s > 0.02 else (1.0, 0.0)
    area = (t[1][0] - t[0][0]) * (t[2][1] - t[0][1]) - (t[2][0] - t[0][0]) * (t[1][1] - t[0][1])
    t = t if area < 0 else t[::-1]
    if s < 0.05:
        uv = [M.lay(x, z) for x, z in t]
    else:
        uv = [(-x * dz + z * dx, (x * dx + z * dz) * l) for x, z in t]
        uv = [(u - uv[0][0] // 8 * 8 + 80, v - uv[0][1] // 8 * 8 + 80) for u, v in uv]  # keep a triangle's own numbers together
    M.face([(x, a * x + b * z + c, z) for x, z in t], n, LEVEL if s < 0.05 else PITCHED, uv)


def _above(j, M, blocks, main, rng):
    """All that stands on the roof, chimneys and dormers."""
    from . import clothhall
    if j.tags.get("beneath"):  # a bridge's deck lies right over it
        return
    f = j.family
    ang, length, width = roofs.principal(j.poly)
    d = (math.cos(ang), math.sin(ang))
    if not j.tags.get("deck"):  # (trains run there: platforms.py)
        rooftops.furnish(j, M, blocks, main, np.random.default_rng(j.seed + 2))
    bells = j.tags.get("bells")  # Venice's own chimneys
    if bells or rng.random() < f.chimney and j.poly.area > 26:  # (nobody heats a shed)
        for b in sorted(main, key=lambda q: -q.poly.area)[:1]:
            r = np.asarray(b.poly.exterior.coords)[:-1, :2]
            c = np.array([b.poly.centroid.x, b.poly.centroid.y])
            way, reach, thin = np.array(d), length * .36, False
            if b.kind != FLAT:  # on the ridge, at the gable or inside the hip
                a, z, _ = b.planes[0]
                if (l := math.hypot(a, z)) > .05:
                    way = np.array([-z, a]) / l
                    t = (r - c) @ way
                    reach = max(0, min(t.max(), -t.min()) - (.55 if b.kind == roofs.GABLE else width * .45 + .2))
                thin = f.skin in (fa.DECK, fa.CLAPBOARD, fa.SEAM) or j.poly.area < 45
            ends = [c + way * s * reach for s in ((-1, 1) if rng.random() < (0.4 if b.poly.area > 60 else .15) else (rng.choice((-1, 1)) * (rng.uniform(.2, .7) if thin else 1),))] if b.kind != FLAT else [r[int(rng.integers(len(r)))] * 0.88 + c * 0.12]
            if b.kind != FLAT and not bells and reach > 6 and j.height > 6 and (j.where == "britain" or f.dormers) and f.skin in (fa.BRICK, fa.STUCCO, fa.ASHLAR, fa.RUBBLE):
                k = 1 + max(1, round(2 * reach / 10))  # every pair of rooms had its fires: a stack at each gable and one for every ten metres between them
                ends = [c + way * t for t in np.linspace(-reach, reach, k)]
            for e in ends:
                if not shapely.contains_xy(b.poly, *e):
                    continue
                y = float(b.top(*e))
                if bells:
                    palazzi.chimney(M, e, y, (-way[1], way[0]) if b.kind != FLAT else (d[1], -d[0]), rng)
                    continue
                w = (.3, .3) if thin else (0.55, 0.34) if b.kind != FLAT else (0.95, 0.36)
                up = .85 if thin else 1.15
                way_ = (-way[1], way[0]) if b.kind != FLAT else (d[1], -d[0])
                M.box(e, way_, w, y - 1.0, y + up, BLANK if f.skin in (fa.BRICK, fa.STUCCO, fa.ASHLAR, fa.RUBBLE) else BRICKS)
                M.box(e, way_, (w[0] + .06, w[1] + .06), y + up - .15, y + up + .02, BRICKS if thin else TRIM)
                for t in [0.0] if thin else np.linspace(-w[0] * .6, w[0] * .6, 2 if w[0] < .8 else 3):
                    M.turned((e[0] + way_[0] * t, e[1] + way_[1] * t), [(0.12, y + up), (0.09, y + up + .35), (0, y + up + .35)], 6, BRICKS)
    if j.tags.get("monastic"):
        cloister.adorn(j, M, main, np.random.default_rng(j.seed + 5), _slope)
    if j.edges is not None:
        for b in main:
            if b.kind == roofs.MANSARD:
                _dormers(j, M, b, rng)
    if f.name == "cloth hall" and j.near and j.tags.get("cloth") and not j.tags.get("part"):
        clothhall.corners(j, M)
    if f.dormers and j.near:
        put = []
        for b in sorted(main, key=lambda b: -b.poly.area):
            if b.kind not in (FLAT, roofs.MANSARD):
                clothhall.dormers(M, b) if f.name == "cloth hall" else _gabled(j, M, b, main, put)
    if j.tags.get("railway") and main:
        for c, r, turn in round_corners(j.poly):  # a turret's own roof: eight steep sides to a needle
            foot = [c + r * np.array([math.cos(turn + k * math.pi / 4), math.sin(turn + k * math.pi / 4)]) for k in range(8)]
            within = [b for b in main if b.kind != FLAT and shapely.dwithin(b.poly, shapely.Point(*c), r)]
            if not within:
                continue
            near_by = [float(b.top(*(c + (q - c) * .9))) for q in foot for b in within if shapely.contains_xy(b.poly, *(c + (q - c) * .9))]
            y = float(np.percentile(near_by, 15)) - .3 if near_by else j.ground + j.height
            tip = y + 2.5 * r
            for a, b in zip(foot, foot[1:] + foot[:1]):
                n = (a + b) / 2 - c
                n = n / math.hypot(*n)
                M.face([(a[0], y, a[1]), (c[0], tip, c[1]), (b[0], y, b[1])], (float(n[0]) * .92, .37, float(n[1]) * .92), PITCHED)
            M.turned(c, [(.16, tip - .5), (.12, tip + .3), (.34, tip + .7), (.12, tip + 1.1), (.05, tip + 2.6), (0, tip + 2.6)], 8, TRIM)


def round_corners(poly) -> list[tuple[np.ndarray, float, float]]:
    """Where an outline swells into a turret, most of a circle or an octagon in short sides: (its middle, its radius, the bearing of a corner)."""
    ring = shapely.geometry.polygon.orient(poly).simplify(.25).exterior
    r = np.asarray(ring.coords)[:-1, :2]
    n = len(r)
    d = np.roll(r, -1, 0) - r  # the side that leaves each corner
    L = np.hypot(d[:, 0], d[:, 1])
    was = np.roll(d, 1, 0)
    bend = np.degrees(np.arctan2(was[:, 0] * d[:, 1] - was[:, 1] * d[:, 0], (was * d).sum(1)))
    good = (bend > 15) & (bend < 62)
    if n < 6 or good.all():
        return []  # (all round: a tower of its own)
    out, start = [], int(np.argmin(good))
    run: list[int] = []
    for k in [*((start + i) % n for i in range(n)), start]:
        if good[k] and (not run or L[run[-1]] < 9):
            run.append(k)
            continue
        if len(run) >= 3 and bend[run].sum() > 125:
            p = r[run]
            (x, z, q), *_ = np.linalg.lstsq(np.c_[2 * p, np.ones(len(p))], (p * p).sum(1), rcond=None)
            c, size = np.array([x, z]), math.sqrt(max(q + x * x + z * z, 0))
            if 2.2 < size < 9.5 and np.abs(np.hypot(*(p - c).T) - size).max() < .18 * size:
                out.append((c, size * 1.05, math.atan2(*(p[len(p) // 2] - c)[::-1])))
        run = [k] if good[k] else []
    return out


def _gabled(j, M, b, main, put):
    """Small gabled windows that stand in a steep roof, over the wall's own: a barracks, a hall of the crown, a railway's hotel. `put` holds those that stand
    already: where two wings lie over each other both have the same eaves, and the Château Frontenac had its dormers twice, one through the other."""
    f = j.family
    r = rings(b.poly)[0]
    for i in range(len(r)):
        p, q = r[i], r[(i + 1) % len(r)]
        L = math.hypot(*(q - p))
        if L < 5:
            continue
        d = (q - p) / L
        n = np.array([-d[1], d[0]])  # outward
        mid = (p + q) / 2
        rise = float(b.top(*(mid - n * 1.4)) - b.top(*(mid - n * .4)))
        if not .55 < rise < 3 or any(o is not b and shapely.contains_xy(o.poly, *(mid + n * .4)) for o in main):
            continue
        k = int(max(1, (L - 3.0) // f.dormers + 1))
        w, h, peak = .66, min(1.55, rise * 1.9), .62
        for c in range(k):
            m = p + d * (L / 2 + (c - (k - 1) / 2) * f.dormers) - n * .45
            y = float(b.top(*m))
            if b.top(*(m - n * (h / rise + .3))) < y + h or not shapely.contains_xy(b.poly, *(m - n * ((h + peak) / rise))):
                continue  # too near the ridge or a hip
            back = m - n * .6
            if any(math.hypot(*(m - o)) < 2 * w + 1.1 for o in put) or any(o is not b and shapely.contains_xy(o.poly, *back) and o.top(*back) > b.top(*back) + .4 for o in main):
                continue  # another stands there, or a higher roof covers it
            put.append(m)
            a, e = m - d * w, m + d * w
            A, B = a - n * (h / rise + .3), e - n * (h / rise + .3)
            G = Grid(y + .06, y + .06, h - .06, 1, y + h)
            M.upright(a, e, y - .2, y + h, y + h, WALL, wall_row(M, a, d, 2 * w, G, 1, FRONT))
            M.upright(A, a, y - .2, y + h, y + h, PITCHED)
            M.upright(e, B, y - .2, y + h, y + h, PITCHED)
            top, far = m + n * .12, m - n * ((h + peak) / rise + .1)
            M.face([(a[0], y + h, a[1]), (e[0], y + h, e[1]), (m[0], y + h + peak, m[1])], (n[0], 0.0, n[1]), TRIM)
            for s in (-1, 1):
                lo, hi = m + d * s * (w + .12) + n * .12, far + d * s * (w + .12)
                y0 = y + h - .11
                t = [(top[0], y + h + peak, top[1]), (lo[0], y0, lo[1]), (hi[0], y0, hi[1]), (far[0], y + h + peak, far[1])]
                M.face(t if s > 0 else t[::-1], (float(d[0] * s) * .68, .73, float(d[1] * s) * .68), PITCHED)


def _dormers(j, M, b, rng):
    f = j.family
    r = rings(b.poly)[0]
    for i in range(len(r)):
        p, q = r[i], r[(i + 1) % len(r)]
        L = math.hypot(*(q - p))
        mid = (p + q) / 2
        near = [e for e in range(len(j.edges)) if j.edges[e][0] == FRONT]
        if L < 4 or not near:
            continue
        R = np.concatenate(rings(j.poly))
        d = (q - p) / L
        n = np.array([-d[1], d[0]])
        if not any(abs(np.dot(mid - R[e], n)) < 0.2 for e in near if e < len(R)) or shapely.contains_xy(j.poly, *(mid + n * 0.4)):
            continue
        k = max(1, round(L / f.bay))
        y = float(b.top(*(mid - n * 0.15)))
        h = 1.75
        for c in range(k):
            m = p + d * (c + 0.5) * L / k
            a, e, A, B = m - d * 0.62 - n * 0.22, m + d * 0.62 - n * 0.22, m - d * 0.62 - n * 1.5, m + d * 0.62 - n * 1.5
            G = Grid(y + 0.1, y + 0.1, h - 0.1, 1, y + h)
            M.upright(a, e, y, y + h, y + h, WALL, wall_row(M, a, d, 1.24, G, 1, FRONT))
            M.upright(A, a, y, y + h, y + h, PITCHED)
            M.upright(e, B, y, y + h, y + h, PITCHED)
            M.level([tuple(v) for v in (a + n * .1 - d * .08, e + n * .1 + d * .08, B + d * .08, A - d * .08)], y + h + 0.02, PITCHED)


# --------------------------------------------------------------------------------------------------------- the whole place

def record(f: fa.Family, j: Job, colour: dict, top: float, measured: bool, flat: bool, shop: bool, rng) -> list[float]:
    """The numbers the shader knows a building by. The last sixteen are the frame of a tall one, how it has weathered, what covers its roof,
    and what somebody has told of it: the colour of its top, and its odd windows."""
    shutters = 1.0 if rng.random() < f.shutters else 0.0
    # centimetres out, a hundred times centimetres tall, and a hundred thousand if it is carried on brackets
    cornice = round(f.cornice[0] * 100) + 100 * round(f.cornice[1] * 100) + (100000 if f.brackets else 0) if flat else 0
    band = f.band if f.balcony != fa.LONG else (0.0, 0.0, 0.0, f.band)[j.seed // 11 % 4]  # painted lines between the floors on some of them
    if f.name == "alpine":  # many have their upper floors, or only the gable, boarded in wood
        band = float(rng.choice([0, 0, 2, 3, 3, 4]))
    return [*colour["wall"], colour["skin"], *colour["roof"], colour["roof_skin"], *colour["trim"], 1.0 if shop else 0.0, *colour["sash"], f.wall,
            *colour["accent"], shutters, f.ww * rng.uniform(.94, 1.06), f.wh * rng.uniform(.95, 1.04), f.sill, f.arch, *f.panes, f.reveal, f.surround,
            cornice, band, f.base + 10 * round(10 * (f.dado[j.seed % len(f.dado)] if f.dado else 0)), f.gh, j.ground + (tenshu.stone(j) if (j.tags.get("eastern") or {}).get("keep") else 0.0), top, j.base, (1.0 if j.near else 0.0) + (2.0 if floodlight.proud(j, top) else 0.0), 1.0 if measured else (0.5 if j.tags.get("height") else 0.0), 1.0 if flat else 0.0, f.balcony, (j.seed % 997) / 997,
            f.rhythm[0], f.proud, f.slab, f.pier, *colour["infill"], f.every[0], _years(f, j), loggia(f, j.seed, j.near), colour["cover"], colour["boards"],
            *(linear(f.crown) if f.crown else (-1.0, 0.0, 0.0)), f.blind % 8 + 8 * f.stripes + 16 * (f.arched % 8) + 128 * f.peaked + 256 * f.belts + 512 * min(round(f.frieze * 10), 15) + 8192 * f.iron + 32768 * (0 if f.blinds is None else 1 + round(6 * f.blinds))]


TIDY = {"alps", "germany", "north", "low"}  # where a house front is painted again long before its plaster lets go


def _years(f: fa.Family, j: Job) -> float:
    """How far rain and smoke have got with a house, 0 to 1. An old street is of every age at once: one front was painted last spring, its neighbour's
    is streaked under each sill, the third has begun to flake. (All of one age, a village was a model of one.)"""
    old = fa.SINCE.get(f.name, 1900) < 1950
    if f.told or f.stain or not old or f.skin != fa.STUCCO:
        return max(f.stain, .16 if old else .08)
    own = j.seed // 7 % 101 / 100
    return .11 + .15 * own ** 1.5 if j.where in TIDY else .11 + .34 * own ** 2


def weathered(clay, rng):
    """Fired clay as it is after rain, soot and lichen: browner and darker than new, and no two roofs of one age."""
    if clay[0] < 1.6 * clay[2]:
        return clay
    age = rng.beta(2.2, 1.5)
    grey = float(clay @ (.21, .72, .07)) * np.array([1.16, .99, .74])
    return (clay * (1 - .5 * age) + grey * .5 * age) * (.94 - .3 * age) * rng.uniform(.88, 1.12)


def colours(j: Job, rng, pitched: bool) -> dict:
    f, p = j.family, j.tags
    wall, skin = tag_colour(p.get("facade_color")) if not getattr(p.get("look"), "laid", False) else None, f.skin
    if wall is not None and wall[0] >= wall[1] >= wall[2] and wall.max() < 2.4 * wall.min() and p.get("facade_material") != "wood":
        # a pale wall picked off a photo is often a shade too green: no stone or brick lies further from red than this, and no limewash either ("beige" on a chart has as much green as red)
        wall[1] = min(wall[1], wall[2] + (.8 if p.get("facade_material") == "plaster" else .6) * (wall[0] - wall[2]))
    if wall is not None and p.get("facade_material") == "concrete" and wall.min() > .42 and not f.told:  # "light gray" on a chart is all but white in the sun; concrete goes gray and a little brown in the rain
        wall = wall * .6 * np.array([1.05, 1.0, .92])
    if wall is not None and p.get("facade_material") in ("stone", "limestone", "sandstone", "granite", "travertine") and wall.min() > .74:  # "white" on a chart: the palest limestone, out of doors, is cream and gray (Burgos stood there as if of plaster of Paris)
        wall = np.array(linear("#d6cfbf"))
    told_wall = wall is not None
    wall_told = wall is not None or p.get("facade_material") in MATERIAL
    if p.get("facade_material") in MATERIAL and f.wall != fa.CURTAIN:
        h, skin = MATERIAL[p["facade_material"]]
        if wall is None and skin != f.skin:
            wall = np.array(linear(h)) * rng.uniform(.88, 1.1)
    roof, roof_skin = tag_colour(p.get("roof_color")), f.roof_skin if pitched else fa.FELT
    if roof is not None and pitched and not f.roofed and CHART.fullmatch(p["roof_color"].strip()) and roof_skin == fa.TILE:
        roof = None  # "red" on a chart is what all tiles are called: the region knows better which red
    if roof is not None:  # mappers name a colour off a chart; weather dulls and darkens it
        roof = (roof * 0.5 + roof.mean() * 0.5) * 0.7
    if f.roofed:
        roof = np.array(linear(f.roof[j.seed % len(f.roof)]))
    told = roof
    if p.get("roof_material") in ROOF_MATERIAL and not f.roofed:
        h, laid = ROOF_MATERIAL[p["roof_material"]]
        roof_skin = laid if roof_skin % 1 == 0 else roof_skin  # (tiles in figures stay so whatever a map calls them)
        roof = np.array(linear(h)) if roof is None else roof
    if roof is None:
        roof = fa.paint(f.roof, rng) if pitched or f.roof_skin == fa.FELT else fa.paint(("#8d8a84", "#a8a59e", "#75736f", "#bdbab3"), rng)
    if roof_skin == fa.TILE and told is None:
        roof = weathered(roof, np.random.default_rng(j.seed + 5))
    wall = fa.paint(f.walls, rng) if wall is None else wall
    if skin == fa.RUBBLE and (wall_told or f.name not in vernacular.OWN):  # a mapper's name for fieldstone is always too warm and too bright
        wall = (wall * .4 + float(wall @ (.21, .72, .07)) * np.array([1.03, 1.0, .94]) * .6) * (.58 if wall.mean() > .5 else 1.0)
    if int(roof_skin) == fa.SLATE and told is not None and not f.roofed and roof.mean() > .065:
        roof = roof * (.065 / roof.mean()) ** .8
    if skin == fa.BRICK and not f.told:  # bricks are browner and darker than their name, and none is as red as "red" on a chart
        wall = _fired(wall)
    own, cover = np.random.default_rng(j.seed + 3), p.get("cover") or 0
    if not pitched and roof_skin == fa.FELT and f.wall != fa.SHEDS and not p.get("look"):
        cover, tone = rooftops.skin(j, p, own)
        roof = tone if told is None else told
    if roof_skin == fa.SEAM and not f.roofed and j.where in fa.CLAY and roof[0] > 1.7 * roof[2] and roof[0] > 1.35 * roof[1]:  # no zinc is brown: such a roof is of flat clay tiles (Chartres had wooden boards there)
        roof_skin = fa.SLATE
    trim = fa.paint(f.trim, rng, .05)
    if f.name in ("brownstone",):
        trim = wall * rng.uniform(.8, 1.0)
    elif told_wall and f.name in ("church", "castle", "castle hall", "castle tower", "cloth hall") and skin == fa.ASHLAR:  # cut from the same stone: a gray cathedral had wreaths of gold (Burgos)
        trim = .75 * wall * min(1.1, .8 / float(wall.max())) + .25 * trim
    infill = fa.paint(f.infill, own) if f.infill else wall
    # boards under wide eaves stay brown; where rain and sun reach them they go grey; new ones are the colour of honey
    age = own.random()
    boards = own.uniform(.6, 1) if age < .5 else own.uniform(0, .35) if age < .87 else own.uniform(1.2, 1.7)
    if f.boards:  # a region's own
        boards = max(0.0, float(own.choice(f.boards)) + own.uniform(-.12, .12))
    elif f.name in ("church", "castle", "castle hall", "castle tower", "cloth hall"):  # the doors of these are of old oak, oiled every few years
        boards = own.uniform(0, .12)
    return dict(infill=infill, cover=cover, boards=boards, wall=wall, skin=skin, roof=roof, roof_skin=roof_skin, trim=trim, sash=fa.paint(f.sash, rng, .06), accent=fa.paint(f.accent, rng, .12))


_RAISED: dict[bytes, tuple | None] = {}  # the last town's houses, by all that they are made from


def assemble(jobs: list[Job], keys: list[str], workers: int | None = None) -> dict:
    """Build every job and pack the results."""
    workers = workers or os.cpu_count() or 2
    # a photo or a told house has a town raised again, and all but a few of its houses come out as they were
    known = [hashlib.blake2b(pickle.dumps(j, 5), digest_size=16).digest() for j in jobs] if len(jobs) > 200 else []
    todo = [i for i, k in enumerate(known) if k not in _RAISED] if known else range(len(jobs))
    new = [jobs[i] for i in todo]
    if len(new) > 200 and workers > 1:
        done, size = [], max(8, len(new) // (workers * 16))
        gc.freeze()  # a helper shares the whole world with us until something writes on it, and its collector writes on everything: four helpers in London took 16 GB
        try:
            with ProcessPoolExecutor(workers) as ex:
                done.extend(ex.map(build_one, new, chunksize=size))
        except BrokenProcessPool:  # the machine took one for want of memory: the rest is made here, one by one
            done += [build_one(j) for j in new[len(done):]]
        finally:
            gc.unfreeze()
    else:
        done = [build_one(j) for j in new]
    if known:
        got = dict(zip(todo, done))
        res = [got[i] if i in got else _RAISED[k] for i, k in enumerate(known)]
        _RAISED.clear()
        _RAISED.update(zip(known, res))
        res = [r and (*r[:6], r[6].copy(), *r[7:]) for r in res]  # the rows are written in below
    else:
        res = done
    out = {k: [] for k in ("position", "normal", "uv", "kind", "row", "index", "building", "rows", "facts", "spans")}
    nv = nt = nr = 0
    things: list[tuple] = []
    told: dict = {}
    coats: list[tuple] = []  # and of any other (coats.py)
    for j, key, r in zip(jobs, keys, res):
        if r is None:
            continue
        P, N, U, K, R, T, rows, top, seen, flat, items, towers, *more = r
        coats += [(len(out["facts"]), c[:6], c[6]) for c in (more[0] if more else None) or []]
        if towers and j.near and j.laser is None:
            told[key] = towers
        i = len(out["facts"])
        things += items
        rng = np.random.default_rng(j.seed + 1)
        rows[:, 0] = i
        pitched = bool((K == PITCHED).any())
        out["facts"].append(record(j.family, j, colours(j, rng, pitched), top, seen, flat, bool(j.shops), rng))
        out["spans"].append([key, nt * 3, len(T) * 3, float(P[:, 0].min()), j.base, float(P[:, 2].min()), float(P[:, 0].max()), float(top), float(P[:, 2].max())])
        for k, v in (("position", P), ("normal", N), ("uv", U), ("kind", K), ("row", R + nr), ("index", T + nv), ("building", np.full(len(P), i, np.uint32)), ("rows", rows)):
            out[k].append(v)
        nv += len(P)
        nt += len(T)
        nr += len(rows)
    lost = sum(r is None for r in res)
    if lost > 0.05 * len(res) + 3:
        print(f"warning: {lost} of {len(res)} footprints could not be built")
    if not out["facts"]:
        return {}
    spans = out.pop("spans")
    facts = np.array(out.pop("facts"), np.float32)
    return {k: np.concatenate(v) for k, v in out.items()} | dict(facts=facts, spans=spans, items=np.array(things, np.float32).reshape(-1, rooftops.EACH), towers=told, coats=coats)


def _twice(parts: dict, whole: list) -> set:
    """What the map draws twice in one place flickers between the two. Of two parts alike one goes (Burgos' cathedral has fifty-six), and so does a building that is also a part of
    another (beside Tower Bridge): these are returned by name. What only the lost one tells goes to the one that stays. Two whole buildings on one ground are one as well: Utrecht's
    university hall stood inside itself, and the ledges of the one ran across the windows of the other."""
    def pairs(A, B, alike=.95):
        i, k = shapely.STRtree(B).query(A)
        if A is B:
            i, k = i[i < k], k[i < k]
        a, b, c, d = shapely.area(A), shapely.area(B), shapely.centroid(A), shapely.centroid(B)
        like = np.minimum(a[i], b[k]) > alike * np.maximum(a[i], b[k])  # (a street of a hundred thousand houses is not laid over itself pair by pair)
        like[like] = shapely.distance(c[i[like]], d[k[like]]) < 3 + .06 * np.sqrt(a[i[like]])
        i, k = i[like], k[like]
        both = shapely.area(shapely.intersection(A[i], B[k]))
        same = both > alike * (a[i] + b[k] - both)
        return zip(i[same], k[same])

    tell = lambda to, of: to.props.update({k: v for k, v in of.props.items() if v is not None and to.props.get(k) is None and k in ("height", "num_floors", "facade_color", "facade_material", "roof_shape", "roof_color", "roof_material", "roof_height")})
    out = _over_each_other(whole, pairs, tell)
    every = [q for g in parts.values() for q in g]
    if not every:
        return out
    P, gone = np.array([shapely.force_2d(q.geom) for q in every]), set()
    for i, k in pairs(P, P):
        a, b = every[i], every[k]
        if i not in gone and k not in gone and all(a.props.get(n) == b.props.get(n) for n in ("building_id", "height", "min_height", "min_floor")):
            tell(a, b)
            gone.add(k)
    lost = {id(every[k]) for k in gone}
    for key in parts:
        parts[key] = [q for q in parts[key] if id(q) not in lost]
    alone = [f for f in whole if not f.props.get("has_parts") and f.props["id"] not in out]
    there = {f.props["id"] for f in whole if f.props.get("has_parts")}
    if alone:
        for i, k in pairs(P, np.array([shapely.force_2d(f.geom) for f in alone])):
            q, f = every[i], alone[k]
            if i not in gone and q.props.get("building_id") in there and q.props["building_id"] != f.props["id"] and not (q.props.get("min_height") or 0):
                tell(q, f)
                out.add(f.props["id"])
    return out


def _over_each_other(whole: list, pairs, tell) -> set:
    """The names of whole buildings that stand on the ground of another. The one with a name stays, or else the one of which the map tells more."""
    alone = [f for f in {f.props["id"]: f for f in whole}.values() if not (f.props.get("has_parts") or f.props.get("is_underground") or f.props.get("min_height"))]
    out = set()
    if len(alone) < 2:
        return out
    G = np.array([shapely.force_2d(f.geom) for f in alone])
    worth = lambda f: (bool(f.name), sum(f.props.get(k) is not None for k in ("height", "num_floors", "class", "facade_material", "roof_shape")))
    for i, k in pairs(G, G, .85):
        a, b = alone[i], alone[k]
        if not out & {a.props["id"], b.props["id"]}:
            stays, goes = (b, a) if worth(b) > worth(a) else (a, b)
            tell(stays, goes)
            out.add(goes.props["id"])
    return out


def _footprints(w) -> list[tuple[dict, object, bool]]:
    """(tags, outline, near) of every building worth drawing."""
    from . import skyline
    g0, parts, seen, apart, jobs, far = w.grids[0], {}, set(), set(), [], []
    told = set()
    beyond = w.data.get("giants") or {}
    for p in w.data["near"].get("building_part", []) + w.data["mid"].get("building_part", []) + beyond.get("building_part", []):
        if p.props.get("id") not in told and not p.props.get("is_underground"):
            told.add(p.props.get("id"))
            parts.setdefault(p.props.get("building_id"), []).append(p)

    twice = _twice(parts, w.data["near"].get("building", []) + w.data["mid"].get("building", []))

    def split(p, poly=None, all_of=None):
        """Its parts; of a building in several pieces those of this piece, or each of them would stand once for every piece."""
        sub = _split(p)
        if not sub or len(getattr(all_of, "geoms", ())) < 2:
            return sub
        return [(q, g) for q, g in sub if poly.distance(c := g.representative_point()) <= all_of.distance(c) + 1e-6]

    def _split(p):
        use = {k: p[k] for k in ("subtype", "class") if p.get("subtype") == "commercial" and p.get(k)}  # a part does not say itself that it is of a block of shops
        return [(use | q.props, pp) for q in parts.get(p["id"], []) for pp in getattr(q.geom, "geoms", [q.geom]) if pp.geom_type == "Polygon" and pp.area > 0.04] if p.get("has_parts") else []
    for f in w.data["near"].get("building", []) + w.data["mid"].get("building", []):
        p = f.props
        if p["id"] in seen or p["id"] in twice or p.get("is_underground"):
            continue
        for poly in getattr(f.geom, "geoms", [f.geom]):
            if poly.geom_type != "Polygon" or poly.area < 3:
                continue
            c = poly.centroid
            if not bool(g0.contains(c.x, c.y, 6)):
                # keep what covers the most of the view: height times width over distance
                d, h = max(math.hypot(c.x, c.y), 60), p.get("height") or (p.get("num_floors") or 0) * 3.2 or p.get("seen_height") or 7
                if (one := (p["id"], round(c.x), round(c.y))) not in apart:  # (both lists may hold it)
                    apart.add(one)
                    far.append((h * math.sqrt(poly.area) / d**1.45, p, poly, f.geom))
                continue
            seen.add(p["id"])
            tags = p | {"names": p.get("names"), "name": f.name}
            if sub := split(p, poly, f.geom):
                tags["parts"] = sub
            jobs.append((tags, poly, True))
    far.sort(key=lambda t: -t[0])
    w.data["unraised"] = [q[1:3] for q in far[9000:]]  # (farhouses.py)
    far[9000:] = [(1.0, f.props, max(getattr(f.geom, "geoms", [f.geom]), key=lambda g: g.area), None) for f in beyond.get("building", []) if f.geom.geom_type in ("Polygon", "MultiPolygon")]
    for _, p, poly, all_of in far:  # every wing of a building in several pieces: of the Palais de Chaillot, a kilometre behind the Eiffel Tower, one of the two had stood alone
        if all_of is not None or p["id"] not in seen:
            seen.add(p["id"])
            if p.get("names") and not p.get("name"):  # (Lucerne's nine towers on the hill had been nobody's, and flat on top)
                p = p | {"name": Feature(poly, p).name}
            jobs.append((p | {"parts": sub} if (sub := split(p, poly, all_of)) and (skyline.worth(p, sub) or skyline.tracks_between(p, sub)) else p, poly, False))
    return jobs


def _without(found: list, said: dict) -> tuple[list, list]:
    """The buildings without those that somebody says are not there, and the ones of these that a thing stands in the place of. The map draws some
    buildings in parts, and then it is the parts that are named: they go, and the whole of it with them if they were the better half of its ground."""
    out, under = [], []
    for p, poly, *rest in found:
        own, parts = said.get(p["id"], {}), p.get("parts") or []
        lost = [(said[q["id"]], g.area) for q, g in parts if said.get(q.get("id"), {}).get("gone")]
        if own.get("gone") or lost and sum(a for _, a in lost) > .5 * sum(g.area for _, g in parts):
            if own.get("thing") or any(t.get("thing") for t, _ in lost):
                under.append((p, poly, *rest))
        else:
            out.append(({**p, "parts": [(q, g) for q, g in parts if not said.get(q.get("id"), {}).get("gone")]} if lost else p, poly, *rest))
    return out, under


def _body(poly, sub: list) -> list:
    """A church drawn in parts is sometimes drawn whole once more, with the height of its spire: taken at its word it is a block as high as the
    spire. That part ends where the walls of the lowest part standing beside the spire do."""
    tops = [q.get("height") or 0 for q, _ in sub]
    out = []
    for q, g in sub:
        others = [(o["height"] - (o.get("roof_height") or 0)) for o, a in sub if a is not g and a.area > 20 and o.get("height") and not (o.get("min_height") or 0)]
        if others and g.area > .85 * poly.area and not q.get("roof_shape") and not q.get("min_height") and tops and (q.get("height") or 0) > .9 * max(tops) and min(others) < .75 * q["height"]:
            q = {**q, "height": max(min(others), 5.0)}
        out.append((q, g))
    return out


ALIKE = ("roof_shape", "roof_color", "roof_material", "facade_color", "facade_material", "num_floors", "class")


def _one_roof(sub: list) -> list:
    """Wings of one building that stand side by side at one height, and look alike as far as the map tells, share a roof: its eaves and its ridge run on from one to the next."""
    sub = sorted(sub, key=lambda t: -t[1].area)
    low = lambda q: not (q.get("min_height") or q.get("min_floor"))
    i = 0
    while i < len(sub):
        q, g = sub[i]
        for k in range(i + 1, len(sub)) if low(q) and g.area > 40 else ():
            r, a = sub[k]
            if not low(r) or a.area < 12 or not (q.get("height") and r.get("height")) or abs(q["height"] - r["height"]) > 1.0 or abs((q.get("roof_height") or 0) - (r.get("roof_height") or 0)) > 1.0:
                continue
            if any(q.get(m) != r.get(m) and r.get(m) for m in ALIKE) or (both := roofs._one(g, a)) is None:
                continue
            lie = a.buffer(.15).intersection(g.exterior).length
            broad = [shapely.maximum_inscribed_circle(o).length for o in (both, g, a)]
            if broad[0] > 10 and broad[0] > 1.25 * max(broad[1:]):
                continue  # wings about a court: one steep roof over both would stand as high again as the house
            if lie > 3 and lie > .16 * a.length and abs(both.area - g.area - a.area) < .06 * a.area:
                sub[i] = (q, both)
                del sub[k]
                break
        else:
            i += 1
    return sub


def _carried(sub: list) -> list:
    """A stage of a tower on which the next one stands has no roof of its own: out of the tower at the end of Prague's Charles Bridge a second roof stuck halfway up."""
    out = []
    for q, g in sub:
        # (nor has a storey through which two towers rise: Lübeck's Holstentor had lost its middle one to a slope, and one saw the sky there)
        through = [a for r, a in sub if a is not g and q.get("min_height") and (r.get("height") or 0) > (q.get("height") or 1e9) + 3 and (r.get("min_height") or 0) <= q["min_height"] and a.intersects(g)]
        if through and not q.get("roof_shape") and shapely.union_all(through).intersection(g).area > .3 * g.area:
            out.append(({**q, "roof_shape": "flat"}, g))
            continue
        on = [a for r, a in sub if a is not g and q.get("height") and abs((r.get("min_height") or -9) - q["height"]) < 1.2 and a.intersects(g)]
        flat = on and not q.get("roof_shape") and shapely.union_all(on).intersection(g).area > .5 * g.area
        out.append(({**q, "roof_shape": "flat"} if flat else q, g))
    return out


def _winged(w, p: dict, poly, sub) -> bool:
    """A great house of wings and towers, each drawn on the map and each of a height of its own. One roof fitted over them all would lie flat, so the laser measures them one at a time."""
    if not (p.get("castle") or p.get("railway") or p.get("class") == "palace") or len(sub) < 4 or sum(g.area for _, g in sub) < .4 * poly.area:
        return False
    s, g = w.data["scans"][0], w.grids[0]
    c = [q.representative_point() for _, q in sub if q.area > 40]
    h = g.sample(s.surface - s.ground, np.array([q.x for q in c]), np.array([q.y for q in c])) if c else np.zeros(1)
    return float(np.ptp(h)) > 6


def _drawn(p: dict, poly, sub) -> bool:
    """A tower that somebody has drawn stage by stage, as each of the Kremlin's is: a square body, narrower ones on it, steep green tents with a star. The one shape we have for a castle's tower knows none of that."""
    levels = {round(float(q["height"])) for q, g in sub or [] if q.get("height") and g.area > 3}
    return len(levels) >= 4 and max(levels) > 1.4 * min(levels) and any(q.get("roof_shape") not in (None, "flat") for q, _ in sub) and sum(g.area for q, g in sub if not q.get("min_height")) > .5 * poly.area


def _apart(w, raw, marks) -> list[tuple[dict, object, bool]]:
    """Buildings the map draws in parts, taken apart. Landmarks stay whole, and so does all that the laser has measured."""
    from . import landmarks
    out, scan = [], w.data["scans"][0]
    for i, (p, poly, near) in enumerate(raw):
        sub = p.get("parts")
        drawn = i in marks and marks[i].get("what") == "castle tower" and _drawn(p, poly, sub)
        if i in marks and not drawn:
            sub = _body(poly, sub) if sub and marks[i].get("what") == "church" else sub
            p = {**p, **marks[i], **({"parts": sub} if sub else {})}
            made: dict[str, float] = {}
            for q, g in sub or []:
                if q.get("facade_material"):
                    made[q["facade_material"]] = made.get(q["facade_material"], 0) + g.area
            most = p.get("facade_material") or max(made, key=made.get, default=None)
            for k in ("facade_color", "facade_material", "roof_color", "roof_material"):  # its largest coloured part speaks for it
                if not p.get(k) and (t := [(g.area, str(q[k])) for q, g in sub or [] if q.get(k) and g.area > (max(14, .06 * poly.area) if k[0] == "r" else 14) and (k[0] == "r" or (q.get("facade_material") or most) == most)]):  # (of walls, one made of what most of it is made of: Lübeck's brick church took its green from the copper of its aisles' roofs)
                    p[k] = max(t)[1]
            if p.get("what") == "church" and not p.get("roof_color") and _slate(p.get("facade_color")):  # nobody builds a church of blue-gray stone: that is its roof's, told of a part that is mostly roof (Utrecht's Dom)
                p["roof_color"] = p.pop("facade_color")
                p["parts"] = sub = [({k: v for k, v in q.items() if k != "facade_color"}, g) if _slate(q.get("facade_color")) else (q, g) for q, g in sub or []]
            c = [(q, g) for q, g in sub or [] if g.area < 14]
            if len(c) > 24:  # many columns: each stands on its own bit of ground
                y = w.height(np.array([g.centroid.x for _, g in c]), np.array([g.centroid.y for _, g in c]))
                feet = {id(g): float(v) for (_, g), v in zip(c, y)}
                p["parts"] = [({**q, "ground": feet.get(id(g))}, g) for q, g in sub]
            out.append((p, poly, near))
        elif sub and (drawn or scan is None or not scan.measured.any() or _winged(w, p, poly, sub)) and any(g.area > 1.5 for _, g in sub):
            own = {"class": p.get("class"), "subtype": p.get("subtype"), "names": p.get("names"), "name": p.get("name"), "part": True, **{k: True for k in ("castle", "range", "old_town", "railway", "untoothed") if p.get(k)}}
            sub = _carried(_one_roof(_body(poly, sub)))
            made = [q["facade_material"] for q, _ in sub if q.get("facade_material")]
            if len(made) > 2 and len(set(made)) == 1:  # what somebody says of all the storeys goes for the towers beside them, of which nobody said a thing
                sub = [(q if q.get("facade_material") or q.get("facade_color") or q.get("roof_shape") == "flat" and (q.get("min_height") or 0) > .8 * (p.get("height") or 1e9) else {**q, "facade_material": made[0]}, g) for q, g in sub]
            if near and landmarks.GATE.search(p.get("name") or "") and p.get("subtype") in (None, "civic") and p.get("class") in (None, "civic", "gatehouse", "tower") and any(q.get("roof_shape") in SLOPING for q, _ in sub):
                own["castle"] = True  # the gate of a town's old wall: slits and small pointed windows, and no pilasters
            clock = lambda q, g: {"what": "civic tower"} if landmarks.clocked(p, q, g, (getattr(w, "place", None) or {}).get("cc") or "") else {}
            # what is drawn one over another counts its heights from one ground: with each on its own the top of Krakow's town hall tower hung a metre over the rest
            level = {}
            if any((q.get("min_height") or 0) > 1 for q, _ in sub):
                from . import skyline
                foot = [g.buffer(.05) for q, g in sub if g.area > 1.5 and (q.get("min_height") or 0) < 3 and not (q.get("min_floor") or 0)]
                shaft = poly.difference(shapely.union_all(foot)) if foot else poly  # (of which often nobody drew a part: Prague's town hall)
                if all(q.get("height") for q, _ in sub):
                    sub = skyline._upheld([*sub, *([({"height": p.get("height") or 99.0}, shaft)] if shaft.area > .25 * poly.area else [])])[:len(sub)]
                at = skyline._level(w, poly)
                p = {**p, "level": at}
                level = {id(g): {"level": y} for (_, g), y in zip(sub, skyline._levels(w, sub, at))}
            out += [({**q, **own, **clock(q, g), **level.get(id(g), {})}, g, True) for q, g in sub if g.area > 1.5]
            # somebody drew a skylight or a stair head and no more: what no part covers is still the building
            low = [g.buffer(.05) for q, g in sub if g.area > 1.5 and (q.get("min_height") or 0) < 3 and not (q.get("min_floor") or 0)]
            rest = poly.difference(shapely.union_all(low)) if low else poly
            if rest.area > .25 * poly.area:
                bare = {k: v for k, v in p.items() if k != "parts"}
                bare.update(landmarks.beneath(p, next((q for q, g in sub if clock(q, g)), None)))
                on = [g for q, g in sub if (q.get("min_height") or 0) > .8 * (p.get("height") or 1e9)]
                if on and shapely.union_all(on).area > .5 * poly.area:  # the shaft of Prague's town hall: its gallery and its roof are drawn as parts, and stand on it
                    bare["roof_shape"] = "flat"
                # (on lines a hand's breadth apart no sliver is a building)
                some = sorted((g for g in getattr(rest.buffer(-.4, join_style="mitre").buffer(.4, join_style="mitre"), "geoms", None) or [rest] if g.geom_type == "Polygon" and g.area > max(12, .04 * poly.area)), key=lambda g: -g.area)
                out += [({**bare, **({"id": f"{p['id']}/{i}"} if i else {})}, g, True) for i, g in enumerate(some)]
        else:
            out.append(({k: v for k, v in p.items() if k != "parts"}, poly, near))
    return out


def _laser(w, poly, mean, height, near, tall=False):
    """What the scan says of a roof: (x, z, y, spacing) of its returns near by, or just a height further out."""
    r = 0 if near else 1
    g, scan = w.grids[r], w.data["scans"][r]
    if scan is None:
        return None, height
    m = 1
    r0, c0 = g.rc(poly.bounds[0], poly.bounds[1])
    r1, c1 = g.rc(poly.bounds[2], poly.bounds[3])
    r0, c0, r1, c1 = int(max(r0 - m, 0)), int(max(c0 - m, 0)), int(min(r1 + m + 1, g.n)), int(min(c1 + m + 1, g.n))
    if r1 - r0 < 2 or c1 - c0 < 2:
        return None, height
    X, Z = np.meshgrid((np.arange(c0, c1) + 0.5) * g.cell - g.half + g.cx, (np.arange(r0, r1) + 0.5) * g.cell - g.half + g.cz)
    if not near:  # eight-metre cells are too coarse for a roof's shape but good for its height
        h = (scan.surface - scan.ground)[r0:r1, c0:c1][shapely.contains_xy(poly, X, Z)]
        if len(h) and np.percentile(h, 70) > 2.5:
            seen = float(np.percentile(h, 70))
            height = seen if height is None or abs(seen - height) < 0.5 * height or poly.area > 600 else height
        return None, height
    core = poly.buffer(-0.45)
    on = shapely.contains_xy(core if core.area > 0.3 * poly.area else poly, X, Z)
    y = scan.surface[r0:r1, c0:c1] - w.origin_elevation - geo.drop(poly.centroid.x**2 + poly.centroid.y**2)
    veg = scan.veg[r0:r1, c0:c1] > 0.4
    if scan.roof.max() > 0:
        veg &= scan.roof[r0:r1, c0:c1] < 0.3
    ok = on & ~veg & np.isfinite(y) & (y > mean + 1.8)
    if ok.sum() < max(6, 0.35 * on.sum()):
        return None, height  # a canopy hides the roof
    med = float(np.median(y[ok])) - mean
    if height and med > 2.2 * height + 3 and poly.area < 300:
        return None, height
    if not tall:  # a spire is part of a church; over a house it is a wire or a bird
        ok &= y < np.percentile(y[ok], 97) + 4
    return (X[ok].astype(np.float64), Z[ok].astype(np.float64), y[ok].astype(np.float64), g.cell), med


PARAPET = .85  # over a flat roof, with its coping


def _under(deck, poly) -> float:
    """How high the lowest bit of a bridge's deck lies over a house: a ramp comes down on one end of what stands beneath it."""
    q = shapely.segmentize(poly.exterior, 3.0).intersection(deck.outline.buffer(.5))
    at = shapely.get_coordinates(q) if not q.is_empty else np.array([[poly.centroid.x, poly.centroid.y]])
    return float(np.min(deck.deck(shapely.line_locate_point(shapely.LineString(deck.c), shapely.points(at)))))


def _on_a_hump(w, p, poly) -> bool:
    """Whether a small open roof covers ground nobody could stand on: no survey from the air sees what lies under it, and guesses a heap of rock. Then it is better left out."""
    if p.get("class") not in ("roof", "carport") or not 6 < poly.area < 150 or p.get("thing"):
        return False
    g, (a, b, c, d) = w.grids[0], poly.bounds
    x, z = (v.ravel() for v in np.meshgrid(np.linspace(a, c, 9), np.linspace(b, d, 9)))
    on = shapely.contains_xy(poly.buffer(.5), x, z)
    if on.sum() < 5 or not g.contains(x, z, 1).all():
        return False
    y = g.sample(w.ground[0], x[on], z[on])
    return bool(np.percentile(y, 95) - np.percentile(y, 5) > max(1.6, .28 * math.sqrt(poly.area)))


def _too_high(height, area) -> bool:
    """Whether a small shelter was given the height of the tall building it stands at the foot of."""
    return bool(height) and area < 400 and height > 6 + .3 * math.sqrt(area)


SLOPING = ("hipped", "pyramidal", "gabled", "dome", "cone", "round")


def _eaves(p: dict, poly, laser) -> tuple[float, float] | None:
    """Height of eaves and ridge of a wing of a great house under a steep roof. No few planes explain one with its bays, turrets and gabled windows,
    and a fit would leave it flat; so what the laser says is how high the roof begins and ends, and the map what shape it has."""
    if not (p.get("railway") or p.get("castle") and (p.get("part") or p.get("cloth")) and p.get("roof_shape") in SLOPING) or poly.area < 25:
        return None
    x, z, y, _ = laser
    if len(y) < 20:
        return None
    rim = shapely.distance(shapely.points(x, z), poly.exterior)
    low = y[(rim > .8) & (rim < 3.2)]
    if len(low) < 8:
        return None
    eave, ridge = float(np.percentile(low, 35)), float(np.percentile(y, 97))
    wide = min(roofs.principal(poly)[2], 16.0)
    return (max(eave, ridge - 1.15 * wide), ridge) if ridge - eave > max(3.0, .18 * wide) else None


def _steep(laser) -> bool:
    """Whether most of the roof the laser saw slopes as a gable does, more than one in two."""
    x, z, y, cell = laser
    i, k = np.round((x - x.min()) / cell).astype(int), np.round((z - z.min()) / cell).astype(int)
    g = np.full((k.max() + 2, i.max() + 2), np.nan)
    g[k, i] = y
    fall = np.hypot(g[:-1, 1:] - g[:-1, :-1], g[1:, :-1] - g[:-1, :-1]) / cell
    fall = fall[np.isfinite(fall)]
    return len(fall) > 12 and .45 < float(np.median(fall)) < 2 and float(np.mean((fall > .35) & (fall < 2))) > .55


def _relief(w, poly) -> np.ndarray:
    """The ground under a building, at points a few metres apart."""
    x0, z0, x1, z1 = poly.bounds
    d = max(2.5, math.sqrt((x1 - x0) * (z1 - z0) / 220))
    x, z = (v.ravel() for v in np.meshgrid(np.arange(x0 + d / 2, x1 + d / 2, d), np.arange(z0 + d / 2, z1 + d / 2, d)))
    return np.column_stack([x, z, w.height(x, z)])


LOW = 9.0  # metres: what is lower than a wall by so much, an arcade or a porch before it, leaves it the front it is (Brussels' town hall was blind above its arcade)


def _surroundings(w, near: list[tuple[object, float]], airy: np.ndarray | None = None, feet: np.ndarray | None = None) -> list[np.ndarray]:
    """For every edge of every near outline: which way it faces, how high a neighbour stands against it, and the ground at its ends.
    `airy`: which of them are roofs on posts. One sees the street from under them, so they hide no front (a covered walk by Cologne's cathedral had blinded a row of houses).
    `feet`: how high over the ground each begins. What hangs in the air hides nothing below it (the wide head of Milan's Torre Velasca had left its shaft without a window)."""
    from . import surface
    R = [np.concatenate(rings(p)) for p, _ in near]
    D = []
    for p, _ in near:
        D.append(np.concatenate([np.roll(r, -1, 0) for r in rings(p)]))
    n = [len(r) for r in R]
    who = np.repeat(np.arange(len(near)), n)
    A, B = np.vstack(R), np.vstack(D)
    d = B - A
    L = np.maximum(np.hypot(d[:, 0], d[:, 1]), 1e-6)
    N = np.column_stack([-d[:, 1], d[:, 0]]) / L[:, None]
    mid = (A + B) / 2
    tops = np.array([t for _, t in near])
    solid = np.array([p for p, _ in near], dtype=object)
    if airy is not None and airy.any():
        solid[airy] = shapely.Polygon()
    tree = shapely.STRtree(solid)
    beside = np.full(len(A), 1e9)
    for s in (0.25, 0.5, 0.75):  # a neighbour counts where it covers the whole edge
        q = shapely.points(A + d * s + N * 0.7)
        i, k = tree.query(q, predicate="intersects")
        m = who[i] != k
        if feet is not None:
            m &= feet[k] < feet[who[i]] + 4
        h = np.full(len(A), -1e9)
        np.maximum.at(h, i[m], tops[k[m]])
        beside = np.minimum(beside, h)
    if feet is not None and (feet > 4).any():
        solid[feet > 4] = shapely.Polygon()
        tree = shapely.STRtree(solid)
    # room before each wall, up to nine metres: to a neighbour, or to the wheels
    room = np.full(len(A), 9.0)
    q = shapely.linestrings(np.stack([mid + N * .15, mid + N * 9.0], 1))
    i, k = tree.query(q, predicate="intersects")
    m = who[i] != k
    if m.any():
        np.minimum.at(room, i[m], shapely.distance(shapely.points(mid[i[m]]), np.array([p for p, _ in near], dtype=object)[k[m]]))
    face = np.full(len(A), BACK)
    roads = [s for s in w.data["near"].get("segment", []) if s.props.get("subtype") == "road" and s.props.get("class") in (surface.CARRIAGE | {"pedestrian"}) - {"service"} and not surface.raised(s)]
    if roads:
        rt = shapely.STRtree([s.geom for s in roads])
        out = shapely.points(mid + N * 0.8)
        i, k = rt.query_nearest(out, max_distance=45, all_matches=False)
        geom = np.array([s.geom for s in roads], dtype=object)[k]
        half = np.array([surface.width_of(s) / 2 for s in roads])[k]
        on = shapely.line_interpolate_point(geom, shapely.line_locate_point(geom, out[i]))
        to = np.column_stack([shapely.get_x(on), shapely.get_y(on)]) - mid[i]
        dist = np.maximum(np.hypot(to[:, 0], to[:, 1]), 1e-6)
        look = (to * N[i]).sum(1) / dist
        room[i] = np.where(look > .5, np.minimum(room[i], np.maximum(dist - half - .3, 0)), room[i])
        sight = shapely.linestrings(np.stack([mid[i] + N[i] * 0.8, mid[i] + to * 0.98], 1))
        si, k = tree.query(sight, predicate="intersects")
        si = si[tops[k] > tops[who[i[si]]] - LOW]
        clear = np.ones(len(i), bool)
        clear[si] = False
        face[i[(look > 0.75) & (dist < half + 26) & clear & (L[i] > 1.2)]] = FRONT
        face[i[(look > 0.2) & (look <= 0.75) & clear & (dist < half + 26)]] = SIDE
    squares = [s.geom for s in w.data["near"].get("land_use", []) if s.props.get("class") in ("pedestrian", "plaza", "marketplace") and s.geom.area > 400]
    if squares:  # a wall on a square is a front too, though no line of a road runs before it
        for t in (0.25, 0.5, 0.75):
            a = A + d * t
            i = np.unique(shapely.STRtree(squares).query(shapely.points(a + N * 5.0), predicate="dwithin", distance=4.0)[0])
            si, k = tree.query(shapely.linestrings(np.stack([a[i] + N[i] * 0.8, a[i] + N[i] * 5.0], 1)), predicate="intersects")
            si = si[tops[k] > tops[who[i[si]]] - LOW]
            i = np.setdiff1d(i, i[si])
            face[i[L[i] > 1.2]] = FRONT
    ya, yb = w.height(A[:, 0], A[:, 1]), w.height(B[:, 0], B[:, 1])
    drowned, ya, yb = _in_water(w, A, B, N, ya, yb)
    face[drowned] = BACK
    all_ = np.column_stack([face, beside, ya, yb, room])
    out, o = [], 0
    for c in n:
        e, l, nn = all_[o:o + c].copy(), L[o:o + c], N[o:o + c]
        if not (e[:, 0] == FRONT).any():  # nothing on a street: its longest open wall is its front
            free = np.where((e[:, 1] < -1e8) & ~drowned[o:o + c], l, 0)
            f = int(free.argmax())
            if free[f] > 2:
                e[(nn @ nn[f] > 0.95) & (e[:, 1] < -1e8) & (l > 1.2) & ~drowned[o:o + c], 0] = FRONT
        front = nn[e[:, 0] == FRONT]
        if len(front):
            across = np.abs(nn @ front[0]) < 0.6
            e[across & (e[:, 0] == BACK), 0] = SIDE
        out.append(e)
        o += c
    return out


OVER_WATER = 1.0  # metres that the lowest floor of a house lies over the canal or river it stands in


def _in_water(w, A: np.ndarray, B: np.ndarray, N: np.ndarray, ya: np.ndarray, yb: np.ndarray) -> tuple[np.ndarray, np.ndarray, np.ndarray]:
    """Which walls go down into a canal or a river, and the ground at their two ends as the house reckons it: over the water, not on its bed. Nobody has a door or a shop on that side;
    in Bruges and Setenil the shop fronts stood in the river up to their handles. (By the sea it is another matter: Venice comes and goes by its water gates.)"""
    from . import nd as ndimage
    none = np.zeros(len(A), bool), ya, yb
    wet, level = (w.data.get("wet") or {}).get(0), (w.data.get("water_level") or [None])[0]
    if wet is None or level is None or not wet.any() or not len(A):
        return none
    g = w.grids[0]
    off, (i, j) = ndimage.distance_transform_edt(~np.asarray(wet, bool), return_indices=True)
    salt = (w.data.get("water_sea") or [None])[0]

    def at(p):
        r, c = (np.clip(np.rint(v).astype(int), 0, g.n - 1) for v in g.rc(p[:, 0], p[:, 1]))
        inside = g.contains(p[:, 0], p[:, 1])
        return inside & (off[r, c] < 1), np.asarray(level)[i[r, c], j[r, c]], salt is not None and np.asarray(salt)[i[r, c], j[r, c]]
    see = [at(A + (B - A) * t + N * 1.2) for t in (.2, .5, .8)]
    drowned = (np.sum([q[0] for q in see], 0) >= 2) & ~np.any([q[2] & q[0] for q in see], 0)
    ends = []
    for p, y in ((A, ya), (B, yb)):
        by, stands, _ = at(p + N * .8)
        ends.append(np.where(by | drowned, np.maximum(y, stands + OVER_WATER), y))
    return drowned, *ends


def era(w: World) -> int:
    """The year the houses are to look like: the world's own, or that of the old photos it was built to match."""
    old = w.data.get("eras") or {}
    return min(w.when.year, max(old.values())) if old else w.when.year


def _bridges_own(w) -> list:
    """Where no house of the map stands: the foot of a hung bridge's tower is on the map as a house, and so may be a bridge with shops on it. The bridge brings its own."""
    from .bridges import footings, supports
    B = w.data.get("bridges") or []
    own = [b.outline for b in B if (b.kind in ("suspension", "stayed", "towers", "anchorage") or b.more.get("build")) and b.outline is not None]
    if own:
        own = [shapely.union_all([o, *(p for p in supports(w) if p.intersects(o))]) for o in own]
        own += [q for b in B for q in footings(b)]
    return own


def _stands_on(w, poly, decks) -> float | None:
    """How high the deck lies that a small house stands on out over the water, such as the towers of Boston's Longfellow Bridge: their ground is the river's bed."""
    wet = (w.data.get("wet") or {}).get(0)
    if wet is None or poly.area > 250 or not decks:
        return None
    c = poly.centroid
    if not float(w.grids[0].sample(wet.astype(np.float32), np.array([c.x]), np.array([c.y]))[0]) > .5:
        return None
    for b in decks:
        if not b.more.get("aloft") and b.outline.intersection(poly).area > .9 * poly.area:
            return float(b.deck(np.array([shapely.LineString(b.c).project(c)]))[0])
    return None


def _beside_decks(poly, decks):
    """A great house whose corner the map has under a famous deck ends beside it (a hotel of eleven floors stood up through Porto's)."""
    for b in decks:
        if b.more.get("build") and 2 < b.outline.intersection(poly).area < .08 * poly.area:
            rest = poly.difference(b.outline.buffer(.8))
            rest = max(getattr(rest, "geoms", [rest]), key=lambda q: q.area)
            if rest.geom_type == "Polygon" and rest.area > .7 * poly.area:
                poly = rest
    return poly


def _once_each(raw: list) -> list:
    """The map sometimes draws a cathedral's tower a second time, as a building of its own within the cathedral. The church has raised it already."""
    great = [r for r in raw if (r[0].get("what") == "church" or r[0].get("class") in ("cathedral", "basilica")) and r[1].area > 1200]
    if not great:
        return raw
    tree = shapely.STRtree([q[1] for q in great])
    # (what a cathedral taken apart is made of are its own parts, and no second tower)
    others = lambda r, k: great[k] is not r and not (r[0].get("part") and great[k][0].get("what") != "church")
    within = lambda r: any(others(r, k) and great[k][1].area > 3 * r[1].area and great[k][1].intersection(r[1]).area > .7 * r[1].area for k in tree.query(r[1], predicate="intersects"))
    # (or its outline is cut out of the cathedral's: Cologne's north tower, which goes by nothing but that name)
    beside = lambda r: (r[0].get("what") in ("church", "bell tower") or r[0].get("class") in (None, "tower", "cathedral", "church") and (r[0].get("height") or 0) > 45) and any(others(r, k) and great[k][1].area > 6 * r[1].area and great[k][1].distance(r[1]) < 1 and great[k][1].convex_hull.buffer(2).contains(r[1].centroid) for k in tree.query(r[1], predicate="dwithin", distance=1))
    return [r for r in raw if not within(r) and not beside(r)]


def _renumbered(pairs, before: list, after: list) -> np.ndarray:
    """Pairs of neighbours by their places in the list of outlines `before`, by those in `after`, where the outlines that gave no house are missing."""
    if len(after) == len(before):
        return np.asarray(pairs)
    at = {key: i for i, key in enumerate(after)}
    pairs = np.array([at.get(key, -1) for key in before])[np.asarray(pairs)]
    return pairs[:, (pairs >= 0).all(0)]


def crowned(jobs: list[Job]) -> int:
    """An old town climbs its hill with a crowded, nearly level crown: a house whose height nobody measured overtops all its neighbours but one by half a floor at most."""
    ours = [j for j in jobs if j.near and not j.tags.get("part") and not j.tags.get("thing")]
    if len(ours) < 5:
        return 0
    tree, tops, n = shapely.STRtree([j.poly for j in ours]), np.array([j.ground + j.height for j in ours]), 0
    for i, j in enumerate(ours):
        told = j.tags.get("told") or {}
        if j.laser is not None or j.tags.get("height") or j.tags.get("num_floors") or j.tags.get("name") or told.get("floors") or told.get("height") or j.poly.area > 300 or j.height < 8 or j.family.name in ("church", "castle tower", "civic"):
            continue
        by = [k for k in tree.query(j.poly, predicate="dwithin", distance=12) if k != i and ours[k].poly.area > 25]
        if len(by) < 4:
            continue
        over = tops[i] - (np.sort(tops[by])[-2] + 1.4)
        if over > .5 * j.family.fh:
            down = min(math.ceil(over / j.family.fh) * j.family.fh, j.height - j.family.gh - .3)
            if down > 1:
                j.height -= down
                tops[i] -= down
                n += 1
    return n


def raise_all(w, log) -> None:
    """Every building of a world: w.data gets `buildings` (the mesh), `footprints` and `footprint_keys`."""
    lat, lon = w.frame.lat, w.frame.lon
    where = fa.region(w.place, lat, lon, w.origin_elevation)
    known = vernacular.Counted(lat, lon, getattr(w, "fact", lambda name: None))
    usual = np.median(lit, 0).tolist() if len(lit := [q[:3] for f in w.data["near"].get("building", []) if (q := f.props.get("roof_seen")) and q[3] > .5]) > 20 else None  # the light of most roofs here, seen from above
    steps = getattr(w, "fact", lambda name: None)("house.stoops")
    if home := vernacular.local(w.place, lat, lon):
        home = vernacular.counted(home, known)
    home = vernacular.told(home, getattr(w, "fact", lambda name: None), where)
    from . import byrule, landmarks, pueblo, skyline, things, tiers
    raw = []
    said, year = fronts.merge(w), era(w)
    towers = _bridges_own(w)
    decks = [b for b in w.data.get("bridges") or [] if b.outline is not None]
    spans = shapely.STRtree([b.outline for b in decks])
    crossing = lambda poly: [decks[i] for i in np.sort(spans.query(poly))]  # (Stockholm: seven hundred bridges for each of twenty thousand houses)
    found = [q for q in _footprints(w) if q[0].get("class") != "bridge_structure"]
    # a map is right to half a metre, and a photo shows better how a house stands to its neighbours
    found = told_of.placed(found, said)
    before = once.rows(w, found, said)
    found, under = _without(found, said)
    found += before
    if before:
        w.note("houses before the towers", "invented", "", f"{len(before)} old houses on the lots of what was built after the photo, as high as the row they stand in")
    found = castles.yards(w, castles.curtains(w, found))
    castles.mark(w, found)
    castles.railway(w, found)
    castles.cloisters(w, found)
    castles.on_walls(w, found)
    castles.old_town(w, found)
    landmarks.town_halls(w, found)
    landmarks.in_the_stream(w, found)
    eastern.mark(w, found)
    dzong.mark(w, found)
    cloister.mark(w, found)
    bagan.mark(w, found)
    marks = told_of.held(found, landmarks.know(w, found), said)
    tiers.measure(w, found, marks)
    for p, poly, near in _apart(w, *skyline.sort(w, found, marks)):
        if said.get(p["id"], {}).get("gone") or said.get(p.get("kin") or "", {}).get("gone"):  # one of the houses that a long outline was taken for
            continue
        poly = things.cut(w, poly)
        poly = shapely.make_valid(poly.simplify(0.06 if p.get("what") else 0.25 if near else 0.8))
        if poly.geom_type != "Polygon":
            poly = max((q for q in getattr(poly, "geoms", []) if q.geom_type == "Polygon"), key=lambda q: q.area, default=None)
        if poly is None or poly.area < 3:
            continue
        if any(poly.intersection(b).area > .6 * poly.area for b in towers):
            continue
        poly = _beside_decks(poly, crossing(poly))
        xy = np.asarray(poly.exterior.coords)[:-1]
        raw.append((p, shapely.Polygon(poly.exterior.coords, [h for h in poly.interiors if shapely.Polygon(h).area > 6]), near, xy))
    raw = [q for q in raw if not (q[2] and _on_a_hump(w, *q[:2]))]
    raw = [(vernacular.works(p, poly.area, w.place.get("cc") or ""), poly, near, xy) for p, poly, near, xy in raw]
    raw = byrule.take(w, _once_each(raw), said)
    scan = w.data["scans"][0]
    if home and home.plot and (scan is None or not scan.measured.any()):
        raw = vernacular.plots(raw, home, said)
        raw = [r for r in raw if not said.get(r[0]["id"], {}).get("gone")]  # it was named by the pieces that a large outline is cut into here
    houses = len(raw)
    stood = [(f"{t.what}/{t.poly.centroid.x:.1f}/{t.poly.centroid.y:.1f}", t) for t in landmarks.things(w, raw)]
    runs = {t.props["wall_of"]: s for key, t in stood if t.props.get("wall_of") and (s := said.get(key)) and (s.get("told") or {}).get("whole")}  # a town wall is told of from end to end by one of its pieces
    said = {**said, **{key: s for key, t in stood if key not in said and (s := runs.get(t.props.get("wall_of")))}}
    for key, t in stood:  # statues, fountains, town walls and towers that are no building
        if things.covered(w, t.poly, ((t.props.get("names") or {}).get("primary") or t.props.get("name")) if t.what in ("statue", "sculpture", "fountain", "obelisk", "column") else None):
            continue
        if t.props.get("spouts") and things.buried(w, t.poly.centroid):
            continue
        if said.get(key, {}).get("gone"):
            continue
        told_ = said.get(key, {}).get("told") or {}
        raw.append(({**t.props, **{k: told_[k] for k in ("height", "battlements") if k in told_}, "id": key, "what": t.what, "thing": True}, t.poly, True, np.asarray(t.poly.exterior.coords)[:-1]))
    at = np.vstack([r[3] for r in raw] + [np.zeros((0, 2))]) if raw else np.zeros((0, 2))
    gh, o = w.height(at[:, 0], at[:, 1]) if len(at) else [], 0
    # a street keeps a character: neighbours share most of the draw that picks their family
    hood = np.random.default_rng(int(abs(lat * 1000) + abs(lon * 1000)) % 2**31).random((64, 64))
    jobs, keys = [], []
    tree = shapely.STRtree([r[1] for r in raw[:houses]])
    pairs = tree.query(np.array([r[1] for r in raw], object), predicate="dwithin", distance=5)  # (told what they are: far from anywhere there are none)
    company = np.bincount(pairs[0], minlength=len(raw)) - 1  # how many others stand against or beside it
    # open country: fewer than thirty buildings within a hundred and fifty metres
    mid = np.array([(r[1].centroid.x, r[1].centroid.y) for r in raw]).reshape(-1, 2)
    about = cKDTree(mid[:houses]) if houses else None
    crowd = about.query_ball_point(mid, 150, return_length=True) if houses else np.zeros(len(raw), int)
    # downtown the blocks are so large that few of them stand within 150 m, and it is no open country for that
    sizes, dense = np.array([r[1].area for r in raw[:houses]]), crowd >= 30
    for i in np.flatnonzero(~dense & (crowd > 7)):
        dense[i] = sizes[about.query_ball_point(mid[i], 150)].sum() > 12000
    close = about.query_ball_point(mid, 50, return_length=True) if houses else np.zeros(len(raw), int)
    quarter = quarters.old(w, where, mid)  # in a town's old center
    told_floors, told_high = (np.array([r[0].get(k) or np.nan for r in raw], float) for k in ("num_floors", "height"))
    room = np.array([r[1].area for r in raw])
    for i in np.flatnonzero(quarters.doubted(w, np.array([r[1] for r in raw], object), mid, room, told_floors, quarter & np.isnan(told_high))):
        raw[i], told_floors[i] = ({**raw[i][0], "num_floors": None}, *raw[i][1:]), np.nan
    like = quarters.neighbours(mid, room, told_floors, told_high, quarter & np.isnan(told_floors) & np.isnan(told_high), [int(hashlib.sha1(r[0]["id"].encode()).hexdigest()[:8], 16) for r in raw])
    grounds: list[float] = []
    shore, shores = carpentry.shoreline(w) if home else None, {}
    rails = halls.tracks(w)
    greens = [f.geom for k in ("land_use", "land") for f in w.data["near"].get(k, []) if f.props.get("class") in ("park", "garden", "grass", "playground") and f.geom.geom_type in ("Polygon", "MultiPolygon") and f.geom.area > 1500]
    greens = shapely.union_all(greens) if greens else shapely.Polygon()
    shapely.prepare(greens)
    quay = vernacular.waterside(home) if shore else home
    guild = guilds.square(w)
    high = mid[np.nan_to_num(told_high) > 60]
    high = cKDTree(high) if len(high) > 5 and where in fa.NEW_WORLD else None
    for (p, poly, near, xy), beside, count, by, thick, center, as_high in zip(raw, company, crowd, close, dense, quarter, like):
        lone, apart = not thick, by < 5
        g = gh[o:o + len(xy)]
        o += len(xy)
        if (deck := _stands_on(w, poly, crossing(poly))) is not None:
            g = np.maximum(g, deck)
        key = p["id"]
        seed = int(hashlib.sha1((p.get("kin") or key).encode()).hexdigest()[:8], 16)  # the steps of a tower are all of one kind
        rng = np.random.default_rng(seed)
        base, mean, c = float(g.min()), float(np.median(g)), poly.centroid
        seat, up_there = None, False
        what = p.get("what")
        if what in ("lighthouse", "castle", "castle tower", "observation") and mean - base > 1.5:
            mean = float(np.quantile(g, 0.8))  # these stand on the top of the rock, on a wall where it falls away
        if p.get("level") is not None:  # (_apart)
            mean = p["level"]
        if p.get("thing"):
            if (p.get("min_height") or 0) > 1:  # it stands on something: its height counts from that building's ground
                on = tree.query_nearest(c, max_distance=4, all_matches=False)
                mean = grounds[int(on[0])] if len(on) else mean
            laser, height = None, p.get("height")
        elif p.get("once"):
            laser, height = None, p["height"]  # the laser came after it, and saw what stands there now
        elif p.get("stands") is not None:  # a part of a tall building stands on the ground of the whole of it
            laser, height, mean = None, p["height"], p["stands"]
        else:
            if not what and not p.get("part") and (p.get("num_floors") or 0) >= 3 and (p.get("height") or 99) < 2.1 * p["num_floors"]:
                p = {**p, "height": None}  # five floors in six metres: the height is what a satellite made of its courtyard
            laser, height = _laser(w, poly, mean, h if (h := p.get("height")) and h > (0 if what else 1.9) else None, near, bool(what))
            if laser and (told := _eaves(p, poly, laser)):
                laser, height, p = None, told[1] - mean, {**p, "height": told[1] - mean, "roof_height": told[1] - told[0], "roof_shape": p["roof_shape"] if p.get("roof_shape") in SLOPING else "hipped", "num_floors": None}
            if near and not what and not laser and not p.get("part") and where not in DUG and (seat := hillside.floor_of(w, poly)):
                mean, up_there = seat[0], not seat[1]
            if p.get("rampart"):  # men stood on it behind its teeth: flat on top, however the laser saw the stairs, the yard and the trees on it
                laser, height = None, float(min(height, 12.5)) if laser and 4 < height < 20 else p["height"]
            if what == "canopy" and _too_high(height, poly.area):
                laser, height = None, None
        grounds.append(mean)
        if what == "canopy" and near and np.ptp(np.quantile(g, (.06, .94))) > max(1.3, .17 * math.sqrt(poly.area)):
            continue  # a roof on posts is put up on level ground: what stands over a hump of rock is level in the map alone
        if what == "canopy" and near and poly.length > 16 and 2 * poly.area / poly.length < 2.4:  # a strip as thin as an awning, along the fronts of houses, hangs on them
            row = [raw[i][1] for i in tree.query(poly, predicate="dwithin", distance=1.5) if raw[i][0] is not p and raw[i][0].get("what") != "canopy" and raw[i][1].area > 25]
            if row and shapely.buffer(shapely.union_all(row), 1.5).intersection(poly.exterior).length > .28 * poly.length:
                p = {**p, "leans": True}
        over = next((b for b in crossing(poly) if b.outline.intersection(poly).area > .08 * poly.area), None)
        if over is not None and height:  # what was measured is the bridge that passes over it
            clear = float(over.deck(shapely.LineString(over.c).project(poly.centroid))) - mean
            if clear > 7 and laser is not None and np.percentile(laser[2], 98) - mean > .55 * clear > height:  # over one end of it: Fort Point under the Golden Gate had a tower as high as the deck
                laser = None
            if clear > 7 and height > .55 * clear:
                laser, height = None, float(np.clip(.25 * clear, 3.5, 14))
            elif 2.8 < clear <= 7 and over.outline.intersection(poly).area > .4 * poly.area and not what:  # a room under the arches of a viaduct: a glazed front up to the deck, no house with steps
                laser, height = None, max(_under(over, poly) - mean - .7 - PARAPET, 2.4)
                p = {**p, "facade_material": "glass", "roof_shape": "flat", "roof_height": None, "num_floors": 1, "beneath": True}
        small = False  # a hut that the map only outlines
        slender = (height or 0) > (1.5 if apart else 2.2) * math.sqrt(poly.area)  # towers stand among others
        if slender and not what and p.get("class") not in SLENDER and not p.get("num_floors") and not p.get("part") and not p.get("name") and not p.get("has_parts") and not (laser and height > 45):  # (no tree is as high as that: it is a tower's own step)
            laser, height = None, 4.0  # what was measured is the tree over a hut
        if where == "cyclades" and not what and not laser and height and height > 7.5 and not p.get("num_floors"):
            height = 3.2 + (seed % 5) * .9  # nobody builds higher there: the drop to the ground below was taken for a wall
        guess = height or ((p.get("num_floors") or 0) * 3.15 + 0.6 if p.get("num_floors") else None)
        seen = p.get("seen_height") if guess is None and not what else None  # measured from space, good to about a floor
        block = float(hood[int(c.y // 70) % 64, int(c.x // 70) % 64])
        if what:
            town = bool(what == "church" and houses) and float(sizes[about.query_ball_point((c.x, c.y), 150)].sum()) > 14000  # a fifth of the ground about it is under roofs
            kin, fam = landmarks.look(what, {**p, "town": town}, "pueblo" if what == "church" and pueblo.here(w.place.get("cc") or "", lat, lon) else where, poly.area, seed, w.place.get("cc") or "", *map(float, w.frame.latlon(c.x, c.y)))
            fam = landmarks.glazed(kin, fam, p, poly.area, w.place.get("cc") or "", lat, lon)
            fam = vernacular.quarried(home, fam)
            fam = washes.over(fam, what, p, *map(float, w.frame.latlon(c.x, c.y)), seed)
            if p.get("belled") and kin.tower:
                kin = replace(kin, tower=None)
            kin = replace(kin, cross="none") if p.get("crossless") else kin
            if ((said.get(key) or {}).get("told") or {}).get("belfry") is False:
                kin = replace(kin, tower=None, cote=False, clock=False)
            p = {**p, "look": kin, "cc": w.place.get("cc") or "", "seen_towers": (said.get(key) or {}).get("towers")}
            fam = told_of.painted(said.get(key), fronts.painted(said.get(key), fam))
            if ((said.get(key) or {}).get("told") or {}).get("height"):
                guess, laser = said[key]["told"]["height"], None
            guess = guess or float(np.clip(0.26 * math.sqrt(poly.area) + 6, 7, 21))
        else:
            lift = p.get("min_height") or 0  # (a storey of a tower drawn storey by storey: it is as high as the map says less what it stands on)
            if guess and not laser and p.get("height") and p.get("class") in ("apartments", "house", "residential", "terrace") and guess - lift > 4.8 * (p.get("num_floors") or 99) + 5:
                guess = lift + 3.3 * p["num_floors"] + 3.5  # a height taken from the tower next door
            elif guess and not laser and p.get("height") and p.get("num_floors") and poly.area < 400 and p.get("class") not in SLENDER and guess - lift > 7 * p["num_floors"] + 6:
                guess = lift + 3.6 * p["num_floors"] + 1.5  # nor is a small shop or a pavilion of one floor as high as a ship's mast
            if small := guess is None and not seen and near and poly.area < 34 and not beside and not any(p.get(k) for k in ("class", "subtype", "name", "num_floors", "roof_shape")) and where not in HILLS:
                p = {**p, "class": "shed"} if where in ("alps", "north") else p  # a hut, a boathouse, a place for a car (one below Hallstatt's road stood three floors high)
                floors = 1
            elif guess is None and not seen and as_high == as_high:  # in an old center a house is as high as those round it
                floors = int(as_high)
            elif guess is None and not seen:  # its floors come first: a house of four is not of a kind that has two
                floors = known.storeys(home, poly.area, count > 70 and beside > 1, np.random.default_rng(seed + 9))
                floors = min(floors, 3) if lone or apart else floors
                floors = min(floors, 1 if poly.area < 50 and count > 70 else 2) if not beside and poly.area < 65 else floors  # what stands by itself in a town on so little ground is a hut or a kiosk (Singapore's Merlion Park had three storeys on 40 m2)
                floors = min(floors, 2) if near and not beside and poly.area < 600 and greens.contains(poly.centroid) else floors  # a lodge, a gardener's house: no tenement stands alone in a park
            hut = poly.area < 70 and not beside and count > 60 and near and p.get("class") in (None, "kiosk", "toilets", "retail", "service") and greens.contains(poly.centroid)  # in a town's park
            if not p.get("facade_material") and (hut or poly.area < 45 and (not home or w.place.get("cc") in ("US", "CA")) and any(q.distance(poly) < 2 for q in w.data.get("open") or ())):
                p = {**p, "facade_material": "glass", "roof_shape": "flat", "roof_height": None, **({"num_floors": 1} if hut else {})}  # a kiosk on a square in a city: no small house with chimneys
                if hut:
                    guess, laser = min(guess or 3.4, 3.8), None
            if high and near and not beside and 60 < poly.area < 4000 and (guess or 8) < 16 and not any(p.get(k) for k in ("facade_material", "facade_color", "roof_shape", "wing")) and p.get("class") in (None, "retail", "commercial", "kiosk", "service") \
                    and p.get("subtype") in (None, "commercial", "service") and len(high.query_ball_point((poly.centroid.x, poly.centroid.y), 220)) > 5:
                p = {**p, "facade_material": "glass"}  # what stands low and by itself among the towers of an American downtown is a pavilion on a plaza (by Chicago's bridge stood an orange house)
            if center:
                p = {**p, "old": True}
            if any(shapely.Polygon(q).area > 60 for q in poly.interiors):
                p = {**p, "yards": True}
            if near and laser and (guess or 0) > 27 and not p.get("part") and _steep(laser):
                p = {**p, "sloped": True}
            fam = fa.choose(p, p.get("whole") or guess or seen or (floors * 2.9 + .5 if home or as_high == as_high else 8), poly.area, where, rng, block, bool(lone), bool(count > 160), year, quay if near and shore and shore(xy[:, 0], xy[:, 1])[0].min() < 9 else home, known.lean, max(0.0, mean - base), old=bool(center))
            if center and fam.pitched < .5 and fam.wall != fa.CURTAIN and where in fa.OLD_WORLD and poly.area > 300 and not p.get("roof_shape") and not laser and p.get("subtype") not in ("commercial", "industrial", "transportation") and (guess or seen or 12) < 26 and (year or 0) < 1920:
                # a great house among old ones wears the roof they wear (Bergamo's palaces and convents lay under gravel)
                small = fa.choose({}, 11.0, 220, where, rng, block, False, bool(count > 160), None, home, known.lean, 0.0, old=True)
                if small.pitched > .5:
                    fam = replace(fam, pitched=1.0, kind="hipped", pitch=small.pitch, roof=small.roof, roof_skin=small.roof_skin, steps=0)
            if p.get("works"):
                fam = vernacular.of_works(w.place.get("cc") or "")
            fam = communes.tower_house(p, poly.area, guess or seen or 14, w.place.get("cc") or "", lat, lon) or fam
            if key in (w.data.get("tract") or ()) and not p.get("facade_material"):
                fam = tract.family(w, key, fam, guess or seen or 5, seed)
            if fam.steep and where == "sf" and laser and not p.get("facade_material") and _steep(laser):
                fam = fa.FAMILIES[fam.steep]
            if fam.skin == fa.CLAPBOARD and (guess or seen or 0) > 16.5:  # nobody frames six floors in timber boards
                fam = replace(fam, skin=fa.STUCCO, corners=0.0)
            if near and poly.area > (300 if p.get("part") else 3000) and fam.wall in (fa.PUNCHED, fa.CLASSICAL, fa.CURTAIN) and (guess or seen or 9) < 26 and halls.station(p, poly, rails):
                fam = halls.walls(fam, where, bool(p.get("part")) and not p.get("facade_material"), guess or seen or 0)
            if not home or known.roofs:
                fam = vernacular.roofed(fam, known, guess or seen or 8, w.place.get("cc") or "", np.random.default_rng(seed + 11))
            over = p.get("roof_seen")
            fam = known.painted(fam, "flats" if poly.area > 420 else "house", seed, [v / m for v, m in zip(over, usual)] if over and usual and over[3] > .5 else None)
            fam = fam if steps is None else replace(fam, stoop=float(steps.value))
            if near and guilds.looks_on(guild, p, poly) and not (said.get(key) or {}).get("told"):  # round the great squares of Brabant and Flanders
                fam = guilds.family(lat, seed)
                guess, seen, laser = guilds.height(fam, poly, seed, (guess or seen or 0) - (.25 * fam.pitch * min(roofs.principal(poly)[1:]) if guess or seen else 0), lat), None, None
                p = {**p, "guild": 1, "roof_shape": "hipped" if poly.area > guilds.GREAT else None, "roof_height": None, "num_floors": None, "height": None}
            read = said.get(key) or told_of.kin(said.get(p.get("kin") or ""))  # (what is told of a tower goes for every part the map draws of it)
            fam = fronts.told(read or None, fam, where, (guess or seen or 8) >= 13.5, year)
            fam = told_of.dressed(read, fam)
            if read.get("told") and read.get("height"):
                laser = None  # flown in another year, over another roof
                read = {**read, "height": read["height"] - (.9 if fam.cornice[1] > .45 else .45)}  # told to the top of the wall, which stands so much above the roof (stand)
            if read.get("height"):  # the photo saw how high it stands
                guess, seen = read["height"], None
            elif p.get("eaves"):  # a Gothic town hall (landmarks.town_halls): the laser saw the middle of its steep roof, and the walls end far below that
                guess, seen, laser, p = p["eaves"], None, None, {**p, "roof_shape": None, "roof_height": None, "height": None}
        if seen and fam.wall in (fa.PUNCHED, fa.CURTAIN):  # whole floors
            seen -= 0.11 * math.sqrt(poly.area) * fam.pitch if fam.pitched >= .9 else 0  # it sees the middle of a roof
            up = max(0, round((seen - .4 - fam.gh - fam.knee) / fam.fh))
            if home and seen < 27:  # half are a floor out: nobody builds higher than that here
                up = min(up, home.most - 1, 2 if lone or apart else 99)  # nor so high alone on a hillside
            guess = fam.gh + up * fam.fh + .4 + fam.knee
        elif seen:
            guess = max(seen, 2.6)
        elif guess is None:
            slope = max(fam.knee, .42 * fam.fh) if floors % 1 else fam.knee
            guess = {"church": 9.0, "civic": 11.0, "shed": 2.6 if small else 4.2 if poly.area < 300 else 6.5, "log cabin": 2.7 if poly.area < 90 else 3.4}.get(fam.name, fam.gh + (int(floors) - 1) * fam.fh + .3 + slope)
        elif what and what != "palace":
            pass
        elif not laser and p.get("roof_height"):
            guess = max(guess - p["roof_height"], 2.2)
        elif not laser and p.get("height") and fam.pitched >= .9 and guess < 14 and fam.kind != "mansard" and p.get("roof_shape") != "flat":
            guess = max(2.4, guess - min(0.22 * math.sqrt(poly.area) * fam.pitch, guess * 0.35))  # mapped heights are to the ridge
        elif not laser and p.get("height") and fam.pitched >= .9 and guess < 42 and fam.kind != "mansard" and p.get("roof_shape") != "flat" and where in fa.OLD_WORLD:
            guess -= min(0.45 * roofs.principal(poly)[2] * fam.pitch, 7.5, guess * 0.3)
        by_map = float(guess)
        if home and near and not what and not laser and where in fa.OLD_WORLD and not read.get("height") and guess > 12 and not (p.get("castle") or p.get("part") or p.get("has_parts") or p.get("name")):  # tower houses on a slope: about three times as high as wide, counted from the lowest ground
            guess = max(min(guess, 3.1 * roofs.principal(poly)[2] - (mean - base)), min(guess, 2 * fam.fh + fam.gh))
        if not what and near and poly.area < 20 and len(xy) > 7 and 4 * math.pi * poly.area > .84 * poly.length ** 2 and where in fa.OLD_WORLD and not any(p.get(k) for k in ("class", "subtype", "facade_material", "facade_color")):
            fam = replace(fam, skin=fa.RUBBLE, walls=("#8a8478", "#7f7a6e"), trim=("#8f897c",))  # a round hut that nobody has a word for is a well house or a dovecote, old and of stone (a white drum stood below Edinburgh's castle)
        if not what:
            fam = fa.settle(fam, seed)
            fam = hang(fam, guess + (.9 if fam.cornice[1] > .45 else .45)) if near else fam
        if p.get("old_town") and not what and poly.area < 700 and guess > (most := fam.gh + 3 * fam.fh) + 1 and not (p.get("range") or p.get("rampart") or p.get("castle")):
            mean, guess = mean + guess - most, most  # nobody built flats inside a small town's wall: four floors, and under them the terrace they stand on
        stilts = None
        if near and not what and laser is None and (fam.legs or fam.shore) and len(xy) == len(g):
            others = [raw[k][1] for k in tree.query(poly, predicate="dwithin", distance=4) if raw[k][1] is not poly]
            if stilts := carpentry.afloat(w, poly, fam, base, mean, g, shore, others, np.random.default_rng(seed + 6)):
                mean = stilts[0]
        if not what and stilts is None and poly.area < 2500 and not p.get("part") and p.get("level") is None:
            low, mean = mean, carpentry.dry(w, poly, mean, shores)
            if laser and not home:  # (its roof was seen where it is)
                guess = max(guess - (mean - low), 2.6)
        if said_ := (said.get(key) or told_of.kin(said.get(p.get("kin") or ""))).get("told"):
            p = {**p, "told": said_}
            if said_.get("shape"):  # whoever saw the roof knows better than the returns off its chimneys
                p, laser = {**p, "roof_shape": said_["shape"], "roof_height": None}, None
        if where in DUG and near and not what and not laser and stilts is None and fam.wall == fa.PUNCHED and not (p.get("height") or p.get("min_height") or read.get("height")) and float(g.max() - g.min()) > 1.6:
            hi = float(np.quantile(g, .8))  # (one corner may lie against the rock) floors are counted from the low side, on the map as in the valley: three of them, or one saw five
            most = _dug(fam, float(g.min()), hi) + fam.gh + (min(p.get("num_floors") or 3, 9) - 1) * fam.fh + .3 + fam.knee
            guess = float(np.clip(guess, 2.4, max(most, hi + 2.5) - mean))
        if near and home and not what and not laser and stilts is None and fam.wall == fa.PUNCHED and 34 < poly.area < 1200 and not any(p.get(k) for k in ("min_height", "part", "stands")) and not read.get("height") and float(g.max() - g.min()) > .9:
            # (a height that is guessed, or told of a satellite's picture, is counted from the middle of its ground. On the high side one whole floor stands clear of the
            # slope as well: houses in Reine lay in it to their sills, and in Hallstatt to their ridges. But nobody built five floors against a cliff for that)
            told_h = bool(p.get("height"))
            clear = float(np.quantile(g, .8 if told_h else .9)) + .12 + max(fam.fh, 2.5) + .3
            guess = max(float(guess), min(clear, float(g.min()) + fam.gh + 3 * fam.fh + .3) - mean)
        if seat and up_there and guess < 40:  # its door is at the top of the slope: the floors the map counts are seen from the valley, and a street sees one of them at least
            guess = max(min(guess, fam.gh + .3 + fam.knee), min(guess, base + fam.gh + (min(p.get("num_floors") or 3, 9) - .4) * fam.fh + .3 + fam.knee - mean))
        elif seat:
            guess = min(float(guess), by_map)
        if not what or fam.name == "church":
            fam = vernacular.covered(fam, w.place.get("cc") or "", lat, lon)
        jobs.append(Job(poly, base, mean, float(guess), p.get("min_height") or 0, p.get("num_floors"), p.get("roof_shape"), fam, seed, near, p, p.get("roof_height"),
                        p.get("roof_orientation") != "across", laser, where=where, relief=_relief(w, poly) if near and laser is None and not what and stilts is None and g.max() - g.min() > 2.2 else None, south=lat < 0))
        if stilts:
            jobs[-1].floor, jobs[-1].posts, jobs[-1].deck, jobs[-1].rail = stilts
        keys.append(key)
    pairs = _renumbered(pairs, [r[0]["id"] for r in raw], keys)
    if where in fa.OLD_WORLD:
        crowned(jobs)
    guilds.turns(jobs, guild)
    vernacular.repaint(jobs, pairs, hood)
    from .bundle import zone
    now = w.when.astimezone(zone(lat, w.frame.lon))
    for j in jobs:
        j.hour = now.hour + now.minute / 60
        oldtowers.suit(j)
    landmarks.lift(jobs)
    palazzi.tell(w, jobs)
    close = [i for i, j in enumerate(jobs) if j.near and not j.tags.get("thing")]
    if close:
        for i, e in zip(close, _surroundings(w, [(jobs[i].poly, jobs[i].ground + jobs[i].height) for i in close], np.array([jobs[i].tags.get("class") in ("roof", "carport") for i in close]), np.array([float(jobs[i].min_height or 0) for i in close]))):
            jobs[i].edges = e
    if faced := tract.fit(w, jobs, keys):
        w.note("bricks on the fronts of subdivision houses", "invented", "", f"{faced:,}, before the ground floor only, as so many there have them")
    shops = _shops(w, jobs, close)
    if halled := halls.plan(w, jobs):
        w.note("roofs of stations and great sheds", "invented", "", f"{halled:,}: canopies along the tracks on the map, glazed arches, north lights and rooflights, as halls of that size have them; outline and height are the map's or the laser's")
    from . import fountains, screens
    w.data["screens"] = screens.hang(w, jobs, year)
    w.data["fountains"] = fountains.water(jobs)
    if planned := victorian.plan(w, jobs, pairs):
        w.note("wooden row fronts", "invented", "", f"{planned:,} narrow houses: outline, eaves and ridge are the map's and the laser's; bay, porch, stair, carving and paint are a builder's of the time, one plan to a row")
    if reach := w.data.get("sketched"):  # a sketch shows no further than this from the middle, and its maker is waiting
        some = [i for i, j in enumerate(jobs) if math.hypot(j.poly.centroid.x, j.poly.centroid.y) < reach]
        jobs, keys = [jobs[i] for i in some], [keys[i] for i in some]
    log(f"raising {len(jobs)} buildings ({where})")
    mesh = assemble(jobs, keys)
    if mesh:
        # shops are rows of the same table, after the walls
        first = len(mesh["rows"])
        W = mesh["rows"]
        W[W[:, 11] > 0, 11] += first - 1
        if shops:
            S = np.zeros((len(shops), ROW), np.float32)
            for i, s in enumerate(shops):
                S[i, :4] = [*linear(s["colour"]), s["kind"]]
            mesh["rows"] = np.vstack([W, S])
        mesh["shops"] = [dict(n=s["name"], k=s["kind"], c=s["colour"], **({"t": s["trade"]} if s["trade"] else {})) for s in shops]
        mesh["shop_row"] = first
        q = mesh["facts"][[not s[0].startswith(("terrace wall/", "garden wall/")) and not s[0].endswith("/bricks") for s in mesh["spans"]], 36]
        n = len(q)
        m, h = int((q == 1).sum()), int((q == 0.5).sum())
        if m:
            w.note("roof shapes and heights", "surveyed", "USGS LiDAR", f"{m:,} of {n:,} buildings")
        if h:
            w.note("building heights", "mapped", "Overture Maps", f"{h:,} of {n:,} buildings")
        sky = sum(bool(j.tags.get("seen_height") and not j.tags.get("height") and not j.tags.get("num_floors") and not j.tags.get("look")) for j in jobs)
        if sky:
            w.note("building heights", "surveyed", heights.CREDIT[0], f"{sky:,} of {n:,} buildings, read off satellite pictures: half of them within a floor of the truth, and towers less sure")
        if n - m - h - sky > 0:
            w.note("building heights", "inferred", "type, size and region", f"{n - m - h - sky:,} of {n:,} buildings")
        if cut := sum(bool(j.tags.get("row")) for j in jobs):
            w.note("building outlines", "inferred", "", f"{cut:,} houses in rows the map draws as one outline: cut to the width a house has in {home.name}")
        if stood := sum(j.floor is not None for j in jobs):
            w.note("houses on posts", "invented", "", f"{stood:,} at the water or on falling ground, as houses there are built; the ground and water under them are measured")
        plots = sum(bool(j.tags.get("plot")) for j in jobs)
        w.note("building outlines", "mapped", "Overture Maps", f"{n - plots:,}")
        if plots:
            w.note("building outlines", "inferred", heights.CREDIT[0], f"{plots:,} houses where satellite pictures show buildings and no map has drawn any: where one ends and the next begins is guessed, and boxes drawn by a machine were let out to meet their neighbours")
        if marks := sum(bool(j.tags.get("look")) and j.tags.get("what") not in ("terrace wall", "garden wall") for j in jobs):
            w.note("churches, palaces, towers and other landmarks", "invented", "", f"{marks:,}: outline, mapped parts and height are real where the map or the laser has them; mouldings, windows, caps and statues follow the kind of building and the region")
        w.note("facades", "invented", "", "windows, doors, balconies, colours and the shops without a name follow each building's type, height and region, not its real face")
        if len(mesh["items"]):
            w.note("rooftops", "invented", "", f"{len(mesh['items']):,} tanks, vents, machines, aerials, panels and plants, as buildings of that size and region have them; the laser's own stair heads and plant rooms where it flew")
        if any(s["name"] for s in shops):
            if era(w) < 2012:
                w.note("shop names", "invented", "", "the map only knows today's shops; where each stands is its own, and the signs say no more than the trade")
            else:
                w.note("shop names", "mapped", "Overture Maps", f"{sum(bool(s['name']) for s in shops):,} real names; the signs they are painted on are invented")
    w.data["buildings"] = mesh
    names = {k: j.family.name for k, j in zip(keys, jobs)}
    w.data["faces"] = [names[s[0]] for s in mesh["spans"]] if mesh else []  # for what they are faced with (facing.py)
    w.data["towers"] = mesh.pop("towers", {})  # for a photo to measure (fronts.towers)
    stands = [i for i, j in enumerate(jobs) if not j.tags.get("bridge") and not keys[i].startswith(("terrace wall/", "garden wall/")) and not keys[i].endswith("/bricks")]  # a bridge has air under it, and is in w.data["bridges"]; a terrace wall is ground
    w.data["footprints"] = [(jobs[i].plan["stands"] if jobs[i].plan else jobs[i].poly, jobs[i].height, jobs[i].near) for i in stands] + [(poly, p.get("height") or 8.0, near) for p, poly, near in under]
    w.data["footprint_keys"] = [keys[i] for i in stands] + [p["id"] for p, _, _ in under]
    w.data["footprint_kin"] = {keys[i]: k for i in stands if (k := jobs[i].tags.get("kin"))}  # which building each part of a tower belongs to
    w.data["footprint_laser"] = {keys[i] for i in stands if jobs[i].laser is not None}  # their roofs were measured: no photo knows better


SLENDER = {"tower", "chimney", "lighthouse", "monument", "silo", "church", "cathedral", "minaret", "bell_tower", "storage_tank", "water_tower", "windmill", "obelisk", "mosque"}


def _trading(usual: float, near: int | None) -> float:
    """How likely a house no map names a shop in has one: `usual` is its kind's own share, `near` how many shops the map has within sixty metres (None where it
    knows too few to go by). A house built with a shop at its foot (tube houses, shophouses), in a street full of trade, has one nearly always."""
    if near is None:
        return usual
    if usual >= .5:
        usual += (1 - usual) * .9 * min(1.0, max(0.0, (near - 4) / 8))
    return usual * min(1.0, .12 + near / 6)


def _shops(w, jobs, close) -> list[dict]:
    """Give each named place on the map a stretch of the nearest street front. Returns the shops; jobs learn their rows."""
    w.data.pop("shopfronts", None)  # told again each time the houses are raised
    places = []
    for f in w.data["near"].get("place", []):
        k = fa.shop_kind(f.props.get("basic_category"))
        if k is not None and f.name and f.geom.geom_type == "Point" and (f.props.get("confidence") or 0) > 0.55 and f.props.get("operating_status") in (None, "open"):
            places.append((f.props["confidence"], fa.spelled(f.name), k, f.geom, f.props.get("basic_category") or None))
    if not close:
        return []
    fronts, own = [], []
    for i in close:
        j = jobs[i]
        if j.tags.get("look") or j.tags.get("home") and not (j.tags.get("told") or {}).get("shop"):
            continue
        if j.family.wall in (fa.CHURCH, fa.CLASSICAL, fa.SHEDS) and (j.tags.get("subtype") != "commercial") or j.family.name in ("log cabin", "alpine timber", "cloth hall") or (j.tags.get("told") or {}).get("shop") is False:
            continue
        r = np.concatenate(rings(j.poly))
        e = np.concatenate([np.roll(q, -1, 0) for q in rings(j.poly)])
        for k in np.flatnonzero((j.edges[:, 0] == FRONT) & (j.edges[:, 1] < j.ground + 3)):
            if math.hypot(*(e[k] - r[k])) > 2.8:
                fronts.append(shapely.LineString([r[k], e[k]]))
                own.append((i, int(k)))
    if not fronts:
        return []
    tree = shapely.STRtree(fronts)
    taken: dict[int, list] = {}
    names, long_ago = set(), era(w) < 2012  # the map has today's shops; the trades last longer than their names
    english = (w.place.get("cc") or "") in ("US", "CA", "GB", "IE", "AU", "NZ")
    for conf, name, kind, g, trade in sorted(places, key=lambda t: -t[0]):
        i = tree.query_nearest(g, max_distance=22, all_matches=False)
        if not len(i) or name.lower() in names:
            continue
        i = int(i[0])
        L = fronts[i].length
        have = taken.setdefault(i, [])
        if len(have) >= max(1, min(30, int(L / 4.2))):
            continue
        names.add(name.lower())
        have.append((fronts[i].project(g), name, kind, trade))
    out = []
    # where the map knows a town's shops well, a street it shows without any has hardly one
    spots = cKDTree([(q[3].x, q[3].y) for q in places]) if len(places) > 60 else None
    for i, (job, _) in enumerate(own):  # shops that no map names
        f, rng = jobs[job].family, np.random.default_rng((jobs[job].seed, 7))
        if i in taken or not f.shops or fronts[i].length <= 3:
            continue
        mid = fronts[i].interpolate(.5, normalized=True)
        if rng.random() < _trading(f.shops, None if spots is None else len(spots.query_ball_point((mid.x, mid.y), 60))):
            taken[i] = [(fronts[i].length / 2, None, int(rng.choice([7, 7, 3, 4, 6, 0, 1])), None)]
    for i, have in taken.items():
        job, k = own[i]
        L = fronts[i].length
        have.sort(key=lambda h: h[0])
        units = min(31, max(len(have), round(L / 6.0), 1))
        # a unit each, as near as can be to where the map puts them; the rest stay without a name
        slot = [None] * units
        for u, name, kind, trade in have:
            want = min(units - 1, max(0, int(u / L * units)))
            free = min((s for s in range(units) if slot[s] is None), key=lambda s: abs(s - want))
            slot[free] = (name, kind, trade)
        said_so = any((jobs[job].tags.get("told") or {}).get(k) for k in ("shop", "shops"))  # somebody has looked
        if "loft" in jobs[job].family.name and units > 4 and len(have) < .4 * units and not said_so:
            continue  # a warehouse keeps its wall and windows down to the pavement; the few firms the map has there are upstairs
        if units > 4 and len(have) < .2 * units and jobs[job].family.wall == fa.PUNCHED and not said_so:
            continue  # a block of flats with one shop in it is no arcade
        usual = have[0][2]
        a, b = np.array(fronts[i].coords[0]), np.array(fronts[i].coords[-1])
        looks = faces(b[0] - a[0], b[1] - a[1])
        rows = (jobs[job].tags.get("told") or {}).get("shops") or {}
        if said := rows.get(looks) or rows.get(""):  # somebody has looked
            from . import houses
            slot = [(None if isinstance(s, str) else s[1], houses.trade(s if isinstance(s, str) else s[0]), None, s if isinstance(s, str) else s[0]) for s in said][:31]
            units = len(slot)
        for q, it in enumerate(slot):
            name, kind, trade, *sign = it or (None, usual, None)
            if sign:
                name, trade = name or sign[0].upper(), sign[0]
            elif long_ago:
                told = np.random.default_rng((jobs[job].seed, 11, q))
                name = str(told.choice(fa.TRADES[kind])) if english and told.random() < .72 else None
            rng = np.random.default_rng(int(hashlib.sha1((name or f"{jobs[job].seed}.{q}").encode()).hexdigest()[:8], 16))
            jobs[job].shops.append((k, (q + 0.5) * L / units, len(out)))
            c = (fa.FASCIA[kind] if name else fa.PLAIN).split()
            out.append(dict(name=name, kind=kind, colour=c[int(rng.integers(len(c)))], trade=trade))
            if name:  # where its door is and which way it looks, for whoever sits outside it
                a, b = (np.array(fronts[i].interpolate(t).coords[0][:2]) for t in ((q + 0.5) * L / units, (q + 0.6) * L / units))
                u = (b - a)[::-1] * (1, -1) / math.hypot(*(b - a))
                u = -u if jobs[job].poly.contains(shapely.Point(a + u * 0.3)) else u
                w.data.setdefault("shopfronts", []).append((name, kind, float(a[0]), float(a[1]), float(u[0]), float(u[1])))
    return out
