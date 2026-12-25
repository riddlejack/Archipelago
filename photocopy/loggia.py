"""The loggias of Italy's towns, and of the coasts Venice ruled: a hall open to the street, where merchants met and the town's lords stood in the shade.

The map often calls one a mere roof, so that it stood as a canopy of steel on thin posts. It is stone: arches as wide as the hall is deep, an odd number of them
along the front, on piers or columns; vaults over the floor; a cornice, and above it a terrace with a rail, a low roof of tiles, or the floors that a later age
put on top. Where it leans on a house there is a wall; where the street behind lies lower, that side has a storey of doors under its arches.

Outline, height, ground and neighbours are measured or the map's. How many arches, and how high they spring, follows from the outline."""

from __future__ import annotations

import math
import re
from dataclasses import replace
from types import SimpleNamespace

import numpy as np
import shapely

from . import facades as fa, gothic, masses as ms, ornament as o, roofs
from .greats import quad
from .ornament import BLANK, TRIM

NAME = re.compile(r"^(la |le )?(logg?e|loggia|loggetta|loggiato)(?=\s|$)|\b(gradska|velika|mala) lo(ž|dž)a\b|^lo(ž|dž)a\b", re.I)
NOT = re.compile(r"\b(hotel|b&b|bed|residen\w*|ristorante|restaurant|pizzeria|trattoria|osteria|bar|caff[eè]|cafe|apartments?|appartament\w*|suites?|camping|villa|agriturismo|parcheggio|parking|casa)\b", re.I)
LANDS = ("IT", "SM", "VA", "HR", "SI", "ME", "GR", "MT", "CH")


def one(p: dict, area: float, cc: str) -> bool:
    name = p.get("name") or ""
    return cc in LANDS and 45 < area < 1300 and not p.get("parts") and not p.get("part") and bool(NAME.search(name)) and not NOT.search(name) \
        and p.get("class") in (None, "roof", "pavilion", "public", "civic", "commercial", "retail", "market", "museum", "monument", "kiosk")


def family(cc: str, lat: float, lon: float, p: dict):
    """Dressed stone: brown in the hills of Tuscany, pale as travertine elsewhere in Italy, near white on the Adriatic."""
    from . import communes
    how = communes.of(lat, lon) if cc == "IT" else ""
    walls, trim = {"stone": (("#b9a27c", "#b39b74"), ("#c3b08d", "#bda985")), "siena": (("#cdb996", "#c8b28d"), ("#d8ccb4",))}.get(how) or ((("#cbbfa8", "#c5b8a0"), ("#d8cebb",)) if cc in ("IT", "SM", "VA", "CH") else (("#d3cab8",), ("#ddd6c7",)))
    return replace(fa.FAMILIES["civic"], walls=walls, trim=trim, skin=fa.BRICK if p.get("facade_material") == "brick" else fa.ASHLAR, sash=("#4a4640", "#5b5046"), roof=("#a8704f", "#9a6448", "#b07a5a"), roof_skin=fa.TILE, cornice=(.5, .7), eaves=.5)


def round_(x: float, w: float, y0: float, y1: float, n: int = 9):
    """The outline of a round-headed opening whose crown lies at y1."""
    r = w / 2
    t = np.linspace(0, math.pi, 2 * n + 1)
    return shapely.Polygon([(x - r, y0), (x + r, y0), *((x + r * math.cos(a), y1 - r + r * math.sin(a)) for a in t)]).buffer(0)


def arches(front: float, deep: float) -> int:
    """How many stand along the front of a hall: each about as wide as it is deep, and one of them in the middle."""
    if front < 7:
        return 1
    n = front / min(deep, 13.5 if front > 32 else 7.5)
    return max(1 if front < 9 else 3, 2 * round((n - 1) / 2) + 1)


def vaults(M, middle, e, half, nx: int, ny: int, spring: float, crown: float, inside, near: bool) -> None:
    """Over every bay two round vaults cross. Seen from below."""
    f = np.array([-e[1], e[0]])
    bx, by = 2 * half[0] / nx, 2 * half[1] / ny
    k = 12 if near else 4
    t = np.sin(np.linspace(-1, 1, k + 1) * math.pi / 2)  # (closer together where the vault is steep)
    rise = crown - spring
    Y = spring + rise * np.maximum(np.sqrt(np.clip(1 - t[:, None] ** 2, 0, 1)), np.sqrt(np.clip(1 - t[None, :] ** 2, 0, 1)))
    for i in range(nx):
        for l in range(ny):
            c = np.asarray(middle) + e * (-half[0] + (i + .5) * bx) + f * (-half[1] + (l + .5) * by)
            if not inside.contains(shapely.Point(c)):
                continue
            P = [[(*(c + e * t[a] * bx / 2 + f * t[b] * by / 2), Y[a, b]) for b in range(k + 1)] for a in range(k + 1)]
            P = [[(x, y, z) for x, z, y in row] for row in P]
            for a in range(k):
                for b in range(k):
                    q = [P[a][b], P[a + 1][b], P[a + 1][b + 1], P[a][b + 1]]
                    for tri in ((q[:3], [q[0], q[2], q[3]]) if (t[a] + t[a + 1]) * (t[b] + t[b + 1]) >= 0 else ([q[0], q[1], q[3]], q[1:])):  # (split along the groin)
                        quad(M, tri, (0, -1, 0), TRIM)


def raise_one(j, M, look, rng):
    from . import buildings as B
    from .towers import mapped
    near, g = j.near, j.ground
    body = max(roofs._parts(j.poly.simplify(.6).buffer(0)), key=lambda q: q.area)
    body = shapely.geometry.polygon.orient(shapely.Polygon(body.exterior), 1)
    ang, long, deep = roofs.principal(body)
    e = np.array([math.cos(ang), math.sin(ang)])
    c = np.array(shapely.minimum_rotated_rectangle(body).centroid.coords[0])
    if long < deep:
        long, deep, e = deep, long, np.array([-e[1], e[0]])
    n = arches(long, deep)
    bay = long / n
    ny = max(1, round(deep / bay)) if deep > 14 else 1  # (one vault spans it, unless it is a market hall with rows of columns inside)
    pier = float(np.clip(.17 * bay, .7, 2.1))
    thick = pier / 2  # so that no arch comes nearer to a corner than the next wall is thick
    wide = bay - pier
    # the ground along every side, and what stands before it
    E = ms.outline_edges(j)
    info = j.edges if j.edges is not None and len(j.edges) == len(E[2]) else None
    S = []
    P = ms.corners(body)
    for a, b in zip(P, np.roll(P, -1, 0)):
        L = math.hypot(*(b - a))
        if L < .1:
            continue
        i = B._match(tuple(a), tuple(b), E, 2.5) if info is not None else -1
        lies, top = info[i][2:4] if i >= 0 else np.array([g, g]), float(info[i][1]) if i >= 0 else -1e9
        S.append(SimpleNamespace(a=a, d=(b - a) / L, L=L, ground=float(lies.min()), high=float(lies.max()), beside=top))
    free = [s for s in S if s.beside < g + 3 and s.L > 3]
    floor = max((s.high for s in free), default=g)  # (no pavement comes up through it)
    floor = float(np.clip(floor, g - 1, g + 4)) + (.5 if long > 32 else .16)
    spring = floor + max(.88 * wide, 2.6)
    crown = spring + wide / 2
    first = crown + .10 * wide + .35  # the ledge over the arches
    H = float(np.quantile(j.laser[2], .8)) if j.laser is not None else j.base + mapped(j) if mapped(j) else floor + (first - floor) + 5 * ((j.floors or j.tags.get("num_floors") or 2) - 2)
    floors = int(np.clip(round((H - first - .8) / 5.8), 0, 3)) if H - first > 4 else 0  # (rooms of state, higher than a tenement's: the lowest the highest)
    each = float(np.clip((H - first - .8) / floors, 3.8, 6.4)) if floors else 0
    levels = [first + each * floors * v for v in {0: (), 1: (0, 1), 2: (0, .55, 1), 3: (0, .39, .72, 1)}[floors]]
    eave = first + floors * each + (.9 if floors else .7)
    terrace = not floors and long > 32
    W0 = SimpleNamespace(w=lambda u, v: (u, v), y=0.0, e=np.array([1.0, 0.0]))
    low = j.base - .4
    slim = not floors and bay < 7.6  # columns carry it, not piers
    for s in S:
        W, back = gothic.Wall(M, W0, s.a, o.at(s.a, s.d, s.L)), gothic.Wall(M, W0, o.at(s.a, s.d, s.L), s.a)
        wall = shapely.box(0, low, s.L, eave)
        m = max(1, round(s.L / bay)) if s.L > .62 * bay else 0
        step = s.L / max(m, 1)
        w = min(wide, step - pier)
        holes, blind = [], []
        if s.beside > floor + 3 or m == 0 or w < 1.5:
            pass
        elif s.ground + s.high < 2 * floor - 2.6:  # behind, the street lies lower: doors down there, and the arches over them glazed
            blind = [(i + .5) * step for i in range(m)]
        else:
            holes = [((i + .5) * step, w) for i in range(m)]
        cut = shapely.union_all([round_(x, q, min(floor, s.ground) - .5, spring + q / 2, 9 if near else 4) for x, q in holes]) if holes else shapely.Polygon()
        W.plate(wall.difference(cut), 0, -thick, BLANK)
        flip = shapely.affinity.scale(cut, -1, 1, origin=(s.L / 2, 0)) if holes else cut
        M.plain = True  # (within, no rain streaks the stone)
        back.plate(shapely.box(thick, floor - .2, max(s.L - thick, thick + .1), crown + .3).difference(flip), thick, thick - .02, TRIM)
        M.plain = False
        for x, q in holes:
            hole = round_(x, q, floor, spring + q / 2, 9 if near else 4)
            band = min(.5, .55 * pier)
            W.plate(gothic.rib(hole, band).intersection(shapely.box(-1, spring, s.L + 1, eave)), .12, 0, TRIM)
            W.plate(gothic.rib(hole, band * .42).intersection(shapely.box(-1, spring, s.L + 1, eave)), .2, .1, TRIM)
            if near:  # a keystone
                W.box(x - .2, x + .2, spring + q / 2 - .06, spring + q / 2 + band + .16, 0, .3, TRIM)
        if holes:
            ends = [0.0, *(x + step / 2 for x, _ in holes)]
            for i, x in enumerate(ends):
                x0, x1 = max(x - pier / 2, 0), min(x + pier / 2, s.L)
                if slim:
                    r = .36 * pier
                    q = o.at(s.a, s.d, float(np.clip(x, pier / 2, s.L - pier / 2)), .22)
                    o.column(M, q, floor, spring, r, "corinthian", tuple(s.d), fine=near, leaves=near)
                else:  # a pier with a shaft on its face, a foot, and leaves for a capital
                    for more, y0, y1, proud, fall in ((.1, floor - .3, floor + .55, .16, .06), (.06, spring - .34, spring, .2, 0), (.02, spring - .95, spring - .82, .1, 0)):
                        W.box(x0 - (more if x0 > 0 else proud), x1 + (more if x1 < s.L else proud), y0, y1, 0, proud, TRIM, top=fall)  # (round the corner they meet)
                    if x1 - x0 > .9 and near:
                        r = .2 * pier
                        o.column(M, o.at(s.a, s.d, (x0 + x1) / 2, .06), floor + .3, spring - .3, r, "corinthian", tuple(s.d), leaves=pier > 1)
            for x, q in holes:  # the capital runs on through the arch, and so does the foot of the pier
                for u in (x - q / 2, x + q / 2):
                    c0 = o.at(s.a, s.d, u, -thick / 2)
                    M.box(c0, tuple(s.d), (.1, thick / 2 + .1), spring - .34, spring, TRIM, under=True)
                    M.box(c0, tuple(s.d), (.08, thick / 2 + .08), floor - .1, floor + .5, TRIM)
            rise = floor - s.ground
            if rise > .1:  # steps, all along
                k = max(1, round(rise / .16))
                path = [s.a, o.at(s.a, s.d, s.L)]
                prof = [(.32 * k, s.ground - .4)]
                for i in range(k):
                    y = s.ground + (i + 1) * rise / k
                    prof += [(.32 * (k - i), y), (.32 * (k - i - 1), y)]
                o.moulding(M, path, prof[:-1] + [(-.5, floor)])
        for x in blind:
            o.opening(M, s.a, s.d, x, w * .8, floor + .2, spring + w * .4, 2, frame=.3, proud=.12, fine=near)
            foot = float(np.mean((s.ground, s.high))) + .05
            o.opening(M, s.a, s.d, x, min(w * .55, 3), foot, max(foot + 2.3, min(floor - .5, foot + 3.8)), 2, frame=.25, proud=.1, sill=False, fine=near)
        if blind:
            W.ledge(floor - .05, .3, .2)
        if s.beside > eave - 1:
            continue
        W.ledge(first, .36, .3)
        for f in range(floors):  # the floors a later age put on it
            y, tall = levels[f], levels[f + 1] - levels[f]
            if f:
                W.ledge(y, .24, .16)
            if m == 0 or s.beside > y + 1:
                continue
            q = max(1, round(s.L / 3.9))
            sill, high = (1.15, min(3.2, tall - 2.5)) if tall > 5 else (.95, min(2.5, tall - 1.9))
            for i in range(q):
                x = (i + .5) * s.L / q
                o.opening(M, s.a, s.d, x, 1.4, y + sill, y + sill + high, 0, frame=.22, proud=.1, fine=near)
                if not f and near and i % 2 == 0:  # gables over every other one on the floor of state
                    o.pediment(M, o.at(s.a, s.d, x - 1.05, .02), o.at(s.a, s.d, x + 1.05, .02), y + sill + high + .5, .5, .3, .18)
                W.box(x - 1.05, x + 1.05, y + sill + high + .32, y + sill + high + .5, 0, .3, TRIM, top=.05)
        if terrace and near and holes:  # shields between the arches, as the lords had their virtues there
            for x in np.arange(1, m) * step:
                o.arms(M, tuple(o.at(s.a, s.d, float(x), .05)), spring + .42 * w, .95, tuple(o.out(s.d)))
    f = np.array([-e[1], e[0]])
    for i in range(1, n if ny > 1 else 0):
        for l in range(1, ny):
            q = c + e * (i / n - .5) * (long - 2 * thick) + f * (l / ny - .5) * (deep - 2 * thick)
            o.column(M, tuple(q), floor, spring, .3 * pier, "corinthian", tuple(e), fine=near, leaves=near)
    # floor, vaults and top
    inner = body.buffer(-thick * .9, join_style="mitre")
    for q in roofs._parts(body):
        M.level([tuple(x) for x in np.asarray(q.exterior.coords)[:-1]], floor, BLANK)
    M.plain = True
    vaults(M, c, e, (long / 2 - thick * .9, deep / 2 - thick * .9), n, ny, spring, crown + .02, body, near)
    M.plain = False
    ring = [tuple(x) for x in P]
    if terrace:
        o.entablature(M, ring, eave - .9, 1.5, 0.0, True, dentils=near, fine=near)
        y = eave + .6
        for q in roofs._parts(body):
            for t in roofs.triangles(q):
                B._slope(M, t, (0.0, 0.0, y - .1))
        o.balustrade(M, [tuple(x) for x in ms.corners(body.buffer(.25, join_style="mitre"))], y, 1.35, True, near, posts=True)
        return y + 1.4, j.laser is not None, True
    o.cornice(M, ring, eave, .7, .5, True)
    m = ms.hip(body, first, eave, .42) if not inner.is_empty else ms.flat(body, first, eave)
    ms.roof(j, M, m, .55, near)
    return m.peak, j.laser is not None, False
