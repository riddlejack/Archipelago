"""The houses of the guilds round the great squares of Brabant and Flanders: Brussels, Antwerp, Ghent, Arras, Bruges.

Whoever stood on such a square built in stone and against his neighbour: a narrow front with an order of pilasters to each floor, hardly any wall between
them but glass, a gable of scrolls or steps with an obelisk on every shoulder, a vase on its tip, and gilding. No map says any of this. It gives the square's
name, and which houses look on it; that is enough. The rough drafts do the same (viewer/src/draft/houses-fronts.ts)."""
from __future__ import annotations

import math
import re

import numpy as np
import shapely

NAMES = re.compile(r"\b(grote markt|grand[- ’']?place|place des h[ée]ros|korenmarkt|graslei|korenlei)\b", re.I)
COUNTRIES = ("BE", "FR", "NL")
FAMILY = "guild house"
TURNS = ("tier", "step", "neck", "tier", "bell", "step")  # no guild built what its neighbour had
GREAT = 550  # square metres from which it is a whole row, or a hall, under one roof along the square
ROOM = 1.10  # the part of a gable's window wall that stands proud of it


def square(w):
    """The ground from which such houses are seen, as far as their doorsteps; None where a place has no such square."""
    if (w.place.get("cc") or "") not in COUNTRIES:
        return None
    found = []
    for kind in ("land_use", "segment", "place", "infrastructure"):
        for f in w.data["near"].get(kind, []):
            said = f.props.get("names") or {}
            name = " ".join(str(v) for v in ((said.get("primary") if isinstance(said, dict) else None), f.props.get("name")) if v)
            if f.geom is not None and f.geom.geom_type != "Point" and NAMES.search(name):
                found.append(f.geom.buffer(6 if "Polygon" in f.geom.geom_type else 11))
    if not found:
        return None
    out = shapely.union_all(found)
    shapely.prepare(out)
    return out


def looks_on(ground, p: dict, poly) -> bool:
    """Does this house stand on the square, and is it a house at all? A town hall, a church and whatever somebody has told of keep what they are."""
    if ground is None or p.get("what") or p.get("part") or p.get("thing") or p.get("beneath") or poly.area > 2500 or poly.area < 18:
        return False
    if p.get("class") in ("civic", "government", "townhall", "town_hall", "church", "cathedral", "museum", "kiosk", "shed") or p.get("subtype") in ("civic", "religious"):
        return False
    return ground.intersects(poly)


def family(lat: float, seed: int):
    """The kind this town built: taller and with more glass in Antwerp."""
    from . import vernacular
    kinds = {f.name: f for f in vernacular.HOUSES if f.name.startswith(FAMILY)}
    if lat > 51.0 and seed // 1000 % 10 < 3:  # two of seven in red brick banded with stone
        return kinds[FAMILY + " in brick"]
    return kinds[FAMILY + " of antwerp" if lat > 51.0 else FAMILY]


def height(f, poly, seed: int, known: float | None, lat: float) -> float:
    """To the eaves: three floors under the gable, and some four; whole ones where a height is known."""
    if known and known >= 9:
        up = max(2, round((known - .35 - f.gh) / f.fh))
    else:
        up = (3 if poly.area > GREAT else 2 if seed % 10 < 6 else 3) + (lat > 51.0)
    return f.gh + min(up, 5) * f.fh + .35 + (0 if poly.area > GREAT else (seed // 10000 % 100 / 100 - .35) * 1.3)  # (no two cornices of a row meet)


def turns(jobs, ground) -> None:
    """Which gable each has, counted along the square, so that no two that stand side by side end alike."""
    ours = [j for j in jobs if j.tags.get("guild")]
    if not ours:
        return
    c = ground.centroid
    ours.sort(key=lambda j: math.atan2(j.poly.centroid.y - c.y, j.poly.centroid.x - c.x))
    for i, j in enumerate(ours):
        j.tags = {**j.tags, "guild": 1 + i, "square": (c.x, c.y)}


def gable(nth: int, L: float) -> str:
    kind = TURNS[(nth - 1) % len(TURNS)]
    return "tier" if kind == "neck" and L > 8 or kind == "bell" and L > 7.5 else kind


def _block(M, p, d, L, u, w, out, y0, y1, kind) -> None:
    u = min(L - w, max(w, u))
    M.box((p[0] + d[0] * u - d[1] * out / 2, p[1] + d[1] * u + d[0] * out / 2), d, (w, out / 2), y0, y1, kind)


def orders(M, p, d, L: float, g, n: int, wide: float, top: float, tip, seed: int, row_of, kinds, sill: float = 0.0, tall: float = 0.0) -> None:
    """A pilaster between every two windows, floor by floor, a beam and a cornice under each floor, and in the gable a row of windows between pilasters of its own.
    `top`: where the wall ends under the gable. `tip`: how far along the gable's middle is, and how high; None for a front without one. `row_of`: writes the row of a wall."""
    WALL, TRIM, GILT = kinds
    bw = L / max(n, 1)
    half, rich = min(.19, (bw - wide) / 2 - .06), seed % 100 < 55
    if half < .07:
        return
    a, b = p, (p[0] + d[0] * L, p[1] + d[1] * L)
    block = lambda u, w, out, y0, y1, kind=TRIM: _block(M, p, d, L, u, w, out, y0, y1, kind)
    for k in range(g.floors):
        y0 = g.first + k * g.storey
        y1 = min(y0 + g.storey, top)
        if y1 - y0 < 2:
            break
        M.ledge(a, b, y0 - .34, y0 - .10, .10)
        M.ledge(a, b, y0 - .10, y0 + .03, .24)
        if tall > 1.6 and seed // 100 % 10 < 6:  # the cross of stone in every window, two low lights over two tall ones
            for i in range(n):
                block((i + .5) * bw, .055, .03, y0 + sill, y0 + sill + tall)
                block((i + .5) * bw, wide / 2, .028, y0 + sill + tall * .6, y0 + sill + tall * .6 + .11)
        for i in range(n + 1):
            u = i * bw
            block(u, half + .05, .17, y0 + .03, y0 + .34)
            block(u, half, .12, y0 + .34, y1 - .62)
            block(u, half + .03, .15, y1 - .62, y1 - .50, GILT if rich else TRIM)
            block(u, half + .07, .19, y1 - .50, y1 - .34, GILT if rich and k == g.floors - 1 else TRIM)
    M.ledge(a, b, top - .34, top - .10, .10)
    M.ledge(a, b, top - .10, top + .06, .30)
    if tip is None:
        return
    high = tip[1] - top
    H, w, l = min(3.3, high * .62), min(L * .44, 3.3 if high > 4.5 else 1.7), max(half, .10)
    if H > 1.8 and w > 1.1:
        u0, y0, o = tip[0] - w / 2, top + .07, .05
        s = (p[0] + d[0] * u0 - d[1] * o, p[1] + d[1] * u0 + d[0] * o)
        e = (s[0] + d[0] * w, s[1] + d[1] * w)
        M.upright(s, e, y0, y0 + H, y0 + H, WALL, row_of(s, w, y0, H, 2 if w > 2.6 else 1))
        for u in (u0 - l * .4, u0 + w + l * .4):
            block(u, l, .17, y0, y0 + H - .24)
            block(u, l + .05, .22, y0 + H - .24, y0 + H - .04)
        M.ledge((p[0] + d[0] * (u0 - .3), p[1] + d[1] * (u0 - .3)), (p[0] + d[0] * (u0 + w + .3), p[1] + d[1] * (u0 + w + .3)), y0 + H - .04, y0 + H + .14, .30)
    turned(M, (p[0] + d[0] * tip[0] + d[1] * .12, p[1] + d[1] * tip[0] - d[0] * .12), tip[1], VASE, 8, GILT if rich else TRIM)


VASE = ((.13, 0), (.13, .14), (.05, .20), (.20, .50), (.22, .66), (.10, .78), (.13, .86), (.02, 1.12))
OBELISK = ((.20, -.03), (.20, .16), (.13, .20), (.045, 1.05), (.005, 1.16))


def turned(M, at, foot: float, line, sides: int, kind) -> None:
    """What a lathe leaves of a line of (radius, height)."""
    for (r0, h0), (r1, h1) in zip(line, line[1:]):
        l = math.hypot(h1 - h0, r1 - r0) or 1.0
        up, flat = (r0 - r1) / l, (h1 - h0) / l
        for s in range(sides):
            t0, t1 = (s + .5) * 2 * math.pi / sides, (s + 1.5) * 2 * math.pi / sides
            t = (t0 + t1) / 2
            q = lambda r, a, h: (at[0] + math.cos(a) * r, foot + h, at[1] + math.sin(a) * r)
            M.face([q(r1, t0, h1), q(r1, t1, h1), q(r0, t1, h0), q(r0, t0, h0)], (math.cos(t) * flat, up, math.sin(t) * flat), kind)


def broadside(R, front, at, least: float = 22.0):
    """The longest front of a great house on its square: corner points of a run of walls that hardly turn, of those `front` says look on a street. A map draws such a
    front in ten pieces. None where it has none so long. `at`: the middle of the square."""
    n, best = len(R), None
    d = np.roll(R, -1, 0) - R
    L = np.hypot(d[:, 0], d[:, 1])
    a = np.arctan2(d[:, 1], d[:, 0])
    ok = lambda i: bool(front[i]) or L[i] < 1.2
    for i in range(n):
        if not ok(i) or L[i] < 1.2:
            continue
        run, k, got = [R[i], R[(i + 1) % n]], (i + 1) % n, L[i]
        while k != i and ok(k) and (abs(math.remainder(a[k] - a[i], 2 * math.pi)) < .3 or L[k] < .5):
            run.append(R[(k + 1) % n])
            got, k = got + L[k], (k + 1) % n
        run = np.array(run)
        m, e = run.mean(0), run[-1] - run[0]
        if got < least or at is not None and -e[1] * (at[0] - m[0]) + e[0] * (at[1] - m[1]) < .5 * np.hypot(*e) * np.hypot(at[0] - m[0], at[1] - m[1]):  # (it has to look at the square, not into a lane)
            continue
        if best is None or got > best[0]:
            best = got, run
    return None if best is None else best[1]


def fronton(M, line, top: float, seed: int, kinds) -> None:
    """What a whole row under one roof has over its middle instead of gables: the arc of a great pediment on a low attic, and vases along the cornice (the Dukes of Brabant, Brussels).
    `line`: the front, from one corner to the other."""
    BLANK, TRIM, GILT = kinds
    line = np.asarray(line, float)
    along = np.concatenate([[0.0], np.cumsum(np.hypot(*np.diff(line, axis=0).T))])
    L = float(along[-1])
    on = lambda s: np.array([np.interp(s, along, line[:, 0]), np.interp(s, along, line[:, 1])])
    d = on(L / 2 + min(9.0, L * .17)) - on(L / 2 - min(9.0, L * .17))
    d = d / np.hypot(*d)
    p = on(L / 2) - d * L / 2
    nx, nz = -d[1], d[0]
    c, w, foot, OUT, BACK = L / 2, min(9.0, L * .17), top + .06, .10, -1.1
    attic, rise = foot + 1.1, w * .42
    at = lambda s, y, o: (p[0] + d[0] * s + nx * o, y, p[1] + d[1] * s + nz * o)
    flat = lambda s, o: (p[0] + d[0] * s + nx * o, p[1] + d[1] * s + nz * o)
    R = (w * w + rise * rise) / (2 * rise)
    high = lambda s: attic + math.sqrt(max(0.0, R * R - (s - c) ** 2)) - (R - rise)
    S = np.linspace(c - w, c + w, 13)
    for s0, s1 in zip(S, S[1:]):
        y0, y1 = high(s0), high(s1)
        k = math.hypot(s1 - s0, y1 - y0)
        up = (d[0] * (y0 - y1) / k, (s1 - s0) / k, d[1] * (y0 - y1) / k)
        M.upright(flat(s0, OUT), flat(s1, OUT), foot, y0, y1, BLANK)
        M.upright(flat(s1, BACK), flat(s0, BACK), foot, y1, y0, BLANK)
        for lo, hi, o in ((-.02, .20, .42), (-.30, -.02, .24)):  # the cornice bends over it in two steps
            M.face([at(s0, y0 + lo, o), at(s1, y1 + lo, o), at(s1, y1 + hi, o), at(s0, y0 + hi, o)], (nx, 0.0, nz), TRIM)
            M.face([at(s0, y0 + hi, o), at(s1, y1 + hi, o), at(s1, y1 + hi, BACK - .05), at(s0, y0 + hi, BACK - .05)], up, TRIM)
            M.face([at(s0, y0 + lo, OUT), at(s1, y1 + lo, OUT), at(s1, y1 + lo, o), at(s0, y0 + lo, o)], (-up[0], -up[1], -up[2]), TRIM)
    M.upright(flat(c - w, BACK), flat(c - w, OUT), foot, attic + .2, attic + .2, BLANK)
    M.upright(flat(c + w, OUT), flat(c + w, BACK), foot, attic + .2, attic + .2, BLANK)
    M.ledge(flat(c - w - .1, OUT), flat(c + w + .1, OUT), attic - .12, attic + .08, .20)
    y = attic + rise * .48
    for r, o in ((rise * .34, OUT + .04), (rise * .24, OUT + .09)):
        M.face([at(c + math.cos(t) * r * .8, y + math.sin(t) * r, o) for t in np.arange(14) * math.pi / 7], (nx, 0.0, nz), GILT if seed % 10 < 7 and o > OUT + .05 else TRIM)
    for s in np.arange(1.2, L - .8, 4.4):
        if abs(s - c) > w + .8:
            turned(M, tuple(on(s)), foot, [(r * 1.3, h * 1.15) for r, h in VASE], 6, TRIM)
