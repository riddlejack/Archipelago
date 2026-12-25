"""The madrasas, mosques and mausoleums of Central Asia and Iran: a portal like a sheet of tiles set on edge with one deep pointed niche in it, blue domes on tall drums, round
towers, and low wings with a cell behind every arch, all of buff brick with turquoise and cobalt let into it (tiles.ts draws the patterns).

The map tells them in one of two ways, and `take` builds from either. Some have been measured part by part: every portal of the Registan has its height, and its domes are stacks of
rings. The parts have no names, so their shapes say what they are: a stack of rounds is a dome, or a minaret if it is slender, a high narrow block a portal, whatever is low and wide
the wings. Of most, all of Khiva among them, the map has an outline and a name. Then the plan is put together as such houses were: wings round a court, the portal on the side where
there is room to stand before it, a niche in the middle of every side of the court, and the dome of a mosque on the side towards Mecca."""

from __future__ import annotations

import hashlib
import math
import re

import numpy as np
import shapely
import shapely.ops

from . import kit as K
from . import ornament as o
from .buildings import BLANK, TRIM, triangles
from .mughal import Wall, _net, _tint, arch_line, arched, bulb

LANDS = {"UZ", "TM", "TJ", "KG", "KZ", "AF", "IR"}
SCHOOL = re.compile(r"(?i)madras|medres|медрес|мадрас|مدرسه|مدرسة|m[aə]dr[aə]s[aə]|медресе|caravan|karvon|караван|کاروانسرا|xonaqo|khanaqa|ханака|خانقاه")
MOSQUE = re.compile(r"(?i)\bma[sz]?[cj][ih]?id|masjid|мечеть|масжид|мешіт|مسجد|mosque|namozgoh|намазга|مصلی")
TOMB = re.compile(r"(?i)maqbar|mavzoley|мавзоле|мақбара|кесене|kesene|mausole|maus[ao]l|k[uü]mbet|آرامگاه|امامزاده|امام\s?زاده|مقبره|زیارتگاه|حرم|بقعه")
MARKET = re.compile(r"(?i)\bchor ?su|\btoqi\b|\btim\b|чорсу|\bток[иы]\b")
NEW = re.compile(r"(?i)hotel|hostel|guest|restoran|restaurant|кафе|\bcafe|ресторан|гостиниц|مهمان|هتل|رستوران|museum of|parking|پارکینگ|maktabi\b|دبیرستان|دبستان|دانشکده|دانشگاه|метро|bekati")
CREAM = re.compile(r"(?i)لطف ?الله|lot?f ?-?(ol|all)|lutfull")  # whose dome is known to be buff, with vines in it, and not blue
RIBBED = re.compile(r"(?i)sh?er ?-?dor|amir maqbara|go.?r.?i ?-?amir|gur.?-?[ei]?.?amir|aqsaroy|xoja ahm|қожа ахмет")  # whose domes are known to be ribbed like melons
TWINS = {"а": "a", "е": "e", "о": "o", "р": "p", "с": "c", "х": "x", "у": "y", "і": "i"}  # mappers write Uzbek with a letter or two from the other alphabet
MAZE, LATTICE, FLOWERS, STARS, ANGULAR, CHAIN, SKIN, SCRIPT = range(8)
EACH = (3.8, 1.9, 2.6, 2.4, 1, 1, 2.0, 1)  # metres to a square of each pattern, as in tiles.ts
TONES = {"IR": "#a8957b"}
ROWS = {"IR": "#b19c7e"}
TONE, PLINTH, WOOD, ROOF, LIME = "#ad9a80", "#b3aa9b", "#5f4430", "#aca08c", "#d3cbb9"
DOWN = 3.0  # metres that walls go on under the ground, for it is seldom level


def here(cc: str) -> bool:
    return cc in LANDS


def plain(name: str) -> str:
    """A name in one alphabet if most of it is."""
    if sum(ord(c) < 128 for c in name) * 2 > len(name):
        name = "".join(TWINS.get(c, c) for c in name)
    return name


# ------------------------------------------------------------------------------------------------ tiles on faces

def scale(pattern: int, metres: float) -> int:
    return int(np.clip(round(8 + 4 * math.log2(max(metres, .01) / EACH[pattern])), 0, 15))


def snap(wide: float) -> float:
    """The nearest breadth that a band can have."""
    return 2 ** ((scale(ANGULAR, wide) - 8) / 4)


def look(tone: str, pattern: int, metres: float = 0, up: bool = False) -> tuple:
    return K.FAIENCE, tone, (pattern * 16 + (scale(pattern, metres) if metres else 8) + 128 * up) / 50


def lay(W: Wall, face, s: float, tone: str, pattern: int, metres: float = 0, up: bool = False, x0: float = 0.0, y0: float = 0.0, back: float | None = None) -> None:
    """A flat shape in tiles whose pattern starts at (x0, y0) of the wall; `up`: it is a band that runs upward and is counted across from x0."""
    since = len(W.M.P)
    W.plate(face, s, look(tone, pattern, metres, up), back, told=lambda x, y: x - x0)
    W.M.F[since:] = [W.foot + y0] * (len(W.M.F) - since)


def turned(M, c, line, tone: str, pattern: int, metres: float = 0, sides: int = 0, lobes: int = 0, depth: float = 0.0, along: bool = False, y0: float | None = None, up: bool = False) -> None:
    """A round thing in tiles, the pattern a whole number of times round it. `along`: it climbs along the outline and not by height, as on a dome."""
    r, since = max(q[0] for q in line), len(M.P)
    look_ = look(tone, pattern, metres, up)
    each = 2 ** ((round(look_[2] * 50) % 16 - 8) / 4) * EACH[pattern] * (4 if pattern in (ANGULAR, CHAIN, SCRIPT) else 1)
    M.wear = {BLANK: look_, TRIM: look_}
    o.lathe(M, c, line, sides or (48 if r > 6 else 32 if r > 2 else 20), BLANK, sweep=o.TAU, crease=1.3, lobes=lobes, depth=depth)
    U = np.array([q[0] for q in M.U[since:]])
    U = (U - U.min()) / max(float(np.ptp(U)), 1e-6) * max(round(o.TAU * r / each), 1) * each
    M.U[since:] = [(float(u), 0.0) for u in U]
    y0 = line[0][1] if y0 is None else y0
    if along:
        q = np.array(line, float)
        way, y = np.r_[0, np.cumsum(np.hypot(*np.diff(q, axis=0).T))], np.array([p[1] for p in M.P[since:]])
        M.F[since:] = (y - np.interp(y, q[:, 1], way)).tolist()
    elif pattern in (ANGULAR, CHAIN, SCRIPT):  # a band fits its place exactly, whatever its breadth
        y, k = np.array([p[1] for p in M.P[since:]]), 2 ** ((round(look_[2] * 50) % 16 - 8) / 4) / max(line[-1][1] - y0, .01)
        M.F[since:] = (y - (y - y0) * k).tolist()
    else:
        M.F[since:] = [y0] * (len(M.F) - since)


def wear(M, stuff, colour: str, size: float = 0) -> tuple:
    M.wear = {BLANK: (stuff, colour, size), TRIM: (stuff, colour, size)}
    return M.wear[BLANK]


def brick(tone: str) -> tuple:
    """The bare brick between the tiles, laid and weathered as theirs is."""
    return K.FAIENCE, tone, (SKIN * 16 + 8 + 128) / 50


# ------------------------------------------------------------------------------------------------ the parts

def _opening(W: Wall, mid: float, y: float, wide: float, tall: float, tone: str, deep: float = .45, door: bool = True):
    """A pointed doorway or window set back in a wall, its leaves of carved wood or a lattice of plaster. Gives back the hole it needs."""
    half, rise = wide / 2, .55 * wide
    hole = arched(mid, half, y, y + tall - rise, rise, 5)
    c = np.array(hole.exterior.coords)
    W.wear(brick(_tint(tone, .9)))
    for e, f in zip(c, c[1:]):
        m = (e + f) / 2
        k = np.array([mid, y + tall / 2]) - m
        o.pane(W.M, [W.put(*e, 0), W.put(*f, 0), W.put(*f, -deep), W.put(*e, -deep)], BLANK, W.put(*(m - k * .01), -deep / 2))
    if door:
        W.plate(hole.intersection(shapely.box(mid - half, y, mid + half, y + tall - rise)), -deep, (K.WOOD, WOOD, 0))
        W.plate(hole.intersection(shapely.box(mid - half, y + tall - rise, mid + half, y + tall)), -deep, (K.JALI, "#c4b79c", .1))
        W.plate(shapely.box(mid - .05, y, mid + .05, y + tall - rise), -deep + .05, (K.WOOD, _tint(WOOD, .7), 0), -deep)
    else:
        W.plate(hole, -deep, (K.JALI, "#c4b79c", .12))
        W.plate(hole, -deep - .06, (K.SOIL, "#2b231c", 0))  # (and it is dark in there)
    return hole


def portal(M, a, b, way, H: float, foot: float, tone: str, thick: float, deep: float, arch: tuple[float, float] | None = None, field: int = FLOWERS, down: float = DOWN, behind: float = 0.0, glazed: bool = False) -> None:
    """The high wall with the niche. `way` is where it looks; `thick` how far it goes back, `deep` its niche, `behind` how high the wing at its back hides it; `glazed`, that its vault is tiled like its walls."""
    W = Wall(M, a, b, foot, 1.0)
    if float(W.n @ np.asarray(way, float)) < 0:
        W.n = -W.n
    L, mid = W.long, W.long / 2
    great = L > 15
    w, h = arch or (min(.50 * L, .62 * H), .78 * H)
    w = min(w, .74 * L)
    side = (L - w) / 2
    # from the edge inward: a chain, upright panels one over the other, angular writing, a chain, and the field over the arch
    thin, letters = snap(np.clip(.020 * L, .18, .6)), snap(np.clip(.23 * side, .35, 2.0))
    e, rope = np.clip(.05 * side, .08, .5), np.clip(.03 * w, .10, .42)
    bands = e + 2 * thin + letters + rope + .03 * H
    h = min(h, .86 * H, max(H - bands, .6 * H))  # (the arch stays under the writing)
    half, rise = w / 2, min(.62 * w, .5 * h)
    springs = h - rise
    hole = arched(mid, half, 0, springs, rise, 16 if w > 8 else 10)
    base = min(.045 * H, 1.3)
    whole = shapely.box(0, 0, L, H)

    taken = [hole, shapely.box(-1, -9, L + 1, base)]

    def frame(e: float, drop: float, wide: float, pattern: int, s: float) -> float:
        for x in (e, L - e - wide):
            q = shapely.box(x, base, x + wide, H - drop - wide)
            lay(W, q, s, tone, pattern, wide, True, x0=x, back=0)
            taken.append(q)
        q = shapely.box(e, H - drop - wide, L - e, H - drop)
        lay(W, q, s, tone, pattern, wide, x0=e, y0=H - drop - wide, back=0)
        taken.append(q)
        return e + wide
    at, drop = frame(e, e, thin, CHAIN, .05), e + thin  # how far in from its sides, and down from its top
    room = side - at - letters - 2 * thin - .06 * w
    if great and room > 1.5:  # upright panels, each a pointed field in a frame
        x0, x1 = at + .12 * room, at + .88 * room
        many = max(round((H - 2 * base) / (2.3 * (x1 - x0))), 2)
        each = (H - at - 1.4 * base) / many
        for i in range(many):
            y0, y1 = 1.4 * base + i * each + .05 * each, 1.4 * base + (i + 1) * each - .05 * each
            for x, x_ in ((x0, x1), (L - x1, L - x0)):
                q, m, r = shapely.box(x, y0, x_, y1), (x + x_) / 2, (x_ - x) / 2 - .16
                eye = arched(m, r, y0 + .16, y1 - .16 - 1.05 * r, .85 * r, 6)
                lay(W, eye, -.10, tone, LATTICE if i % 2 else STARS, 1.3 if i % 2 else 2 * r, x0=m, y0=y0)
                W.plate(q.difference(eye), .04, (K.FAIENCE, tone, look(tone, FLOWERS, 1.3)[2]), -.10, told=lambda u, y: u)
                taken.append(q)
        at, drop = at + room, drop + float(np.clip(H - h - bands, 0, room))
    at, drop = frame(at, drop, letters, ANGULAR, .02), drop + letters
    at, drop = frame(at, drop, thin, CHAIN, .06), drop + thin
    ring = hole.buffer(rope, join_style="mitre", mitre_limit=2).intersection(shapely.box(0, base, L, H)).difference(hole)
    inner = shapely.box(at, springs * .92, L - at, H - drop)
    top = H - drop
    if top - h - rope > 2.2 * thin + .5 and great:  # a line of writing over the arch
        high = snap(min(.55 * (top - h - rope), 1.7))
        q = shapely.box(at, top - high - .1, L - at, top - .1)
        lay(W, q, .03, tone, SCRIPT, high, x0=at, y0=top - high - .1, back=0)
        taken.append(q)
        inner = shapely.box(at, springs * .92, L - at, top - high - .2)
    above = inner.difference(hole.union(ring))
    lay(W, above, .0, tone, field, 2.6 if w > 8 else 1.6, x0=mid)
    taken += [inner, ring]
    W.plate(ring, .14, look(tone, SKIN, .5), -.05, told=lambda x, y: x)
    W.plate(whole.difference(shapely.union_all(taken)), 0, brick(tone))
    W.plate(shapely.box(0, -down, L, base).difference(shapely.box(mid - half, -down - 1, mid + half, H)), .10, (K.STONE, PLINTH, .6), 0)
    if great:  # a twisted shaft down either edge
        for u in (0, L):
            q = W.put(u, 0, -.1)
            turned(M, (q[0], q[2]), [(.34, foot + base), (.34, foot + H)], tone, LATTICE, .5, sides=12)

    # its other sides and its top
    for u, out in ((0, -1), (L, 1)):
        p, q = W.put(u, 0, 0), W.put(u, 0, -thick)
        F = Wall(M, (p[0], p[2]), (q[0], q[2]), foot, 1.0)
        F.n = F.n if float(F.n @ (W.d * out)) > 0 else -F.n
        lay(F, shapely.box(0, -down, thick, H), 0, tone, MAZE, 2.7)
    F = Wall(M, a, b, foot, 1.0)
    F.n, F.a = -W.n, W.a - W.n * thick
    F.plate(shapely.box(0, behind - .3 if behind and deep + 1 > thick else -down, L, H), 0, brick(tone))
    W.wear(brick(_tint(tone, .94)))
    o.pane(M, [W.put(0, H, 0), W.put(L, H, 0), W.put(L, H, -thick), W.put(0, H, -thick)], BLANK, W.put(mid, 0, -thick / 2))

    # the niche: half an octagon, walls in tiles up to the springing and a net of small vaults over it
    plan = np.array([(-1, 0), (-1, .45), (-.55, 1), (.55, 1), (1, .45), (1, 0)]) * (half, 1)
    heart = np.array(W.put(mid, 0, -.45 * deep))[[0, 2]]
    for i, (c, d) in enumerate(zip(plan, plan[1:])):
        q0, q1 = (W.put(mid + q[0], 0, -q[1] * deep) for q in (c, d))
        F = Wall(M, (q0[0], q0[2]), (q1[0], q1[2]), foot, 1.0)
        F.n = F.n if float(F.n @ (heart - (np.array([q0[0], q0[2]]) + [q1[0], q1[2]]) / 2)) > 0 else -F.n
        l, holes = F.long, []
        if l < .4:
            continue
        if 0 < i < 4 and l > 1.6:
            wide = min(.42 * l, 3.6 if i == 2 else 1.6)
            holes.append(_opening(F, l / 2, 0, wide, min(1.75 * wide, .62 * springs) if i == 2 else min(2.2 * wide, .45 * springs), tone, float(np.clip(thick - deep - .06, .12, .7))))
            if springs > 7:
                wide = min(.34 * l, 2.4)
                holes.append(_opening(F, l / 2, .60 * springs, wide, min(1.5 * wide, .30 * springs), tone, float(np.clip(thick - deep - .12, .12, .5)), door=False))
        belt = snap(min(.075 * springs, .8))
        cut = shapely.union_all(holes) if holes else shapely.Polygon()
        lay(F, shapely.box(0, base, l, .55 * springs).difference(cut), 0, tone, STARS, 1.7 if w > 8 else 1.2, x0=l / 2)
        lay(F, shapely.box(0, .55 * springs, l, .55 * springs + belt).difference(cut), .03, tone, SCRIPT if w > 6 else CHAIN, belt, y0=.55 * springs, back=0)
        lay(F, shapely.box(0, .55 * springs + belt, l, springs).difference(cut), 0, tone, LATTICE, 1.35, x0=l / 2)
        F.plate(shapely.box(0, 0, l, base).difference(cut), .05, (K.STONE, PLINTH, .6), 0)
    body = brick(_tint(tone, 1.04))
    if w > 5:
        _net(W, mid, half, rise, springs, deep, plan, look(tone, FLOWERS, 1.3) if glazed else body, look(tone, SKIN, .5) if glazed else brick(tone))
    else:
        W.wear(body)
        rows = [(1.0, springs), *((x / half, springs + y) for x, y in arch_line(half, rise, 7)[1:])]
        for c, d in zip(plan, plan[1:]):
            for (k0, y0), (k1, y1) in zip(rows, rows[1:]):
                q = [W.put(mid + p[0] * k, y, -p[1] * deep * k) for p, k, y in ((c, k0, y0), (d, k0, y0), (d, k1, y1), (c, k1, y1))][: 4 if k1 > 1e-6 else 3]
                o.pane(M, q, BLANK, (2 * np.mean(q, 0) - np.array(W.put(mid, springs * .6, -.4 * deep))).tolist())
    W.wear((K.STONE, PLINTH, .6))
    o.pane(M, [W.put(mid + x, .02, -y * deep) for x, y in plan], BLANK, W.put(mid, -1, -.4 * deep))


def cells(W: Wall, u0: float, u1: float, H: float, tone: str, rows: int, field: int = STARS, rich: bool = True) -> None:
    """A stretch of wall with a row of niches, or two, one over the other: behind each a door, and a window over it."""
    many = max(round((u1 - u0) / 4.1), 1)
    each, base, cap = (u1 - u0) / many, min(.05 * H, .5), snap(.055 * H)
    tall = (H - base - cap - .15) / rows
    for r in range(rows):
        y0, y1 = base + r * tall, base + (r + 1) * tall
        for i in range(many):
            x0, x1 = u0 + i * each, u0 + (i + 1) * each
            m, half = (x0 + x1) / 2, .36 * each
            rise = min(.62 * half * 2, .5 * tall)
            head, deep = y1 - .13 * tall, min(1.3, .4 * each)
            hole = arched(m, half, y0, head - rise, rise, 6)
            eye = shapely.box(m - half - .22, head - rise - .1, m + half + .22, head + .22)
            lay(W, eye.difference(hole), .0, tone, field, 1.3, x0=m, y0=y0)
            wall = shapely.box(x0, y0, x1, y1).difference(eye).difference(hole)
            if rich:
                lay(W, wall, .06, tone, LATTICE, 1.0, x0=m, back=0)
            else:
                W.plate(wall, .06, brick(tone), 0)
            c = np.array(hole.exterior.coords)
            W.wear(brick(tone))
            for e, f in zip(c, c[1:]):
                k = (e + f) / 2
                o.pane(W.M, [W.put(*e, 0), W.put(*f, 0), W.put(*f, -deep), W.put(*e, -deep)], BLANK, W.put(*(k + (k - np.array([m, (y0 + head) / 2])) * .02), -deep / 2))
            F = Wall(W.M, W.a - W.n * deep, W.a + W.d * W.long - W.n * deep, W.foot, 1.0)
            F.n = W.n
            wide = min(.95 * half, 1.5)
            gap = _opening(F, m, y0, wide, min(2.3, .55 * tall), tone, .3)
            F.plate(hole.difference(gap), 0, brick(_tint(tone, 1.03)))
    lay(W, shapely.box(u0, H - cap, u1, H), .10, tone, CHAIN, cap, x0=u0, y0=H - cap, back=-.3)
    W.plate(shapely.box(u0, H - cap - .15, u1, H - cap), .04, brick(tone), 0)
    W.plate(shapely.box(u0, -DOWN, u1, base), .12, (K.STONE, PLINTH, .5), 0)


def arcade(W: Wall, u0: float, u1: float, H: float, tone: str) -> None:
    """The wall round a great square, as Isfahan's: shops in the deep arches below, and over each a balcony in a whitewashed niche."""
    many = max(round((u1 - u0) / 5.1), 1)
    each, base, cap = (u1 - u0) / many, .25, snap(.045 * H)
    floor = .5 * (H - cap)
    pale, frame = (K.PLASTER, LIME, 0), (K.WOOD, _tint(WOOD, .9), 0)
    for r, (y0, y1, deep) in enumerate(((base, floor, 1.9), (floor, H - cap - .15, 1.5))):
        wall = [shapely.box(u0, y0, u1, y1)]
        F = Wall(W.M, W.a - W.n * deep, W.a + W.d * W.long - W.n * deep, W.foot, 1.0)
        F.n = W.n
        for i in range(many):
            m, half = u0 + (i + .5) * each, .37 * each
            head, rise, sill = y1 - .11 * (y1 - y0), min(1.08 * half, .45 * (y1 - y0)), y0 + (.12 if r else 0)
            hole = arched(m, half, sill, head - rise, rise, 7)
            eye = shapely.box(m - half - .2, head - rise, m + half + .2, head + .2)
            lay(W, eye.difference(hole), .0, tone, LATTICE, 1.0 if r else 1.35, x0=m, y0=y0)
            wall += [eye, hole]
            c, heart = np.array(hole.exterior.coords), np.array([m, (sill + head) / 2])
            W.wear(pale if r else brick(_tint(tone, 1.03)))
            for e, f in zip(c, c[1:]):
                k = (e + f) / 2
                o.pane(W.M, [W.put(*e, 0), W.put(*f, 0), W.put(*f, -deep), W.put(*e, -deep)], BLANK, W.put(*(k + (k - heart) * .02), -deep / 2))
            spring = head - rise
            if r:  # a door out to the balcony between two blind niches, and a rail of turned wood before it
                gap = _opening(F, m, sill, .82 * half, .62 * (head - sill), tone, .3)
                blind = [arched(m + k * .71 * half, .17 * half, sill + .5, sill + .40 * (head - sill), .2 * half, 4) for k in (-1, 1)]
                F.plate(hole.difference(shapely.union_all([gap, *blind])), 0, pale)
                for q in blind:
                    F.plate(q, -.14, (K.PLASTER, _tint(LIME, .92), 0))
                W.plate(shapely.union_all([shapely.box(m - half, sill + .82, m + half, sill + .9), shapely.box(m - half, sill + .1, m + half, sill + .16),
                                           *(shapely.box(m + x - .025, sill + .16, m + x + .025, sill + .82) for x in np.arange(-half + .12, half, .17))]), -.25, frame, -.29)
            else:  # the shop: glass in a frame of wood up to a beam, a fan of small panes in the arch over it
                F.plate(hole, -.06, (K.PANE, "#1c2226", 0))
                bars = [shapely.box(m - half, spring - .09, m + half, spring + .09), shapely.box(m - half, sill, m + half, sill + .42)]
                bars += [shapely.box(m + x - .05, sill, m + x + .05, spring) for x in (-half + .05, -.42 * half, .42 * half, half - .05)]
                bars += [shapely.LineString([(m, spring), (m + 2 * half * math.cos(a), spring + 2 * half * math.sin(a))]).buffer(.035, cap_style="flat") for a in np.linspace(.18, .82, 4) * math.pi]
                bars += [hole.difference(hole.buffer(-.1))]
                F.plate(shapely.union_all(bars).intersection(hole), .06, frame, -.06)
        W.plate(wall[0].difference(shapely.union_all(wall[1:])), .06, brick(tone), 0)
        W.wear((K.STONE, PLINTH, .5))
        o.pane(W.M, [W.put(u0, y0 + (.12 if r else 0), 0), W.put(u1, y0 + (.12 if r else 0), 0), W.put(u1, y0 + (.12 if r else 0), -deep), W.put(u0, y0 + (.12 if r else 0), -deep)], BLANK, W.put((u0 + u1) / 2, -99, -.5))
    W.plate(shapely.box(u0, floor - .12, u1, floor + .12), .14, (K.STONE, PLINTH, .8), 0)
    lay(W, shapely.box(u0, H - cap, u1, H), .12, tone, CHAIN, cap, x0=u0, y0=H - cap, back=-.3)
    W.plate(shapely.box(u0, H - cap - .15, u1, H - cap), .06, brick(tone), 0)
    W.plate(shapely.box(u0, -DOWN, u1, base), .12, (K.STONE, PLINTH, .5), 0)


def sheer(W: Wall, u0: float, u1: float, H: float, tone: str, y0: float = 0.0, tiles: bool = True, panels: bool = False) -> None:
    """A stretch of outer wall: great lozenges of glazed brick over a foot of stone, or a row of tall pointed panels."""
    base, cap = (min(.09 * H, 1.1), snap(np.clip(.045 * H, .25, .7))) if y0 == 0 else (y0, snap(.3))
    if not tiles:  # bare brick, with a row of shallow arches where there is room for them
        whole, many = shapely.box(u0, y0 - (DOWN if y0 == 0 else 0), u1, H), round((u1 - u0) / 4.2)
        if y0 == 0 and many > 1 and H > 4.2:
            each = (u1 - u0) / many
            half, a, b = .36 * each, min(.09 * H, .8), .86 * H
            eyes = shapely.union_all([arched(u0 + (i + .5) * each, half, a, b - 1.15 * half, 1.15 * half, 6) for i in range(many)])
            W.plate(eyes, -.22, brick(_tint(tone, .97)))
            whole = whole.difference(eyes)
        W.plate(whole, 0, brick(tone), -.22)
        W.plate(shapely.box(u0, H - .28, u1, H), .07, brick(_tint(tone, 1.05)), -.3)
        return
    room, taken = shapely.box(u0, base, u1, H - cap), []
    if panels and H - base > 4 and u1 - u0 > 2.4:
        many, rows = max(round((u1 - u0) / 2.7), 1), 2 if H > 8 else 1
        each, tall = (u1 - u0) / many, (H - cap - base) / rows
        for r in range(rows):
            for i in range(many):
                m, half, a, b = u0 + (i + .5) * each, .36 * each, base + (r + .07) * tall, base + (r + .93) * tall
                eye = arched(m, half, a, b - 1.1 * half, 1.1 * half, 6)
                rim = eye.buffer(.2, join_style="mitre", mitre_limit=2)
                lay(W, eye, -.12, tone, (STARS, LATTICE)[(i + r) % 2], (1.8, 1.35)[(i + r) % 2], x0=m, y0=a)
                W.plate(rim.difference(eye), .05, look(tone, FLOWERS, 1.1), -.12, told=lambda x, y: x)
                taken.append(rim)
    lay(W, room.difference(shapely.union_all(taken)) if taken else room, 0, tone, LATTICE if panels else MAZE, 1.35 if panels else 3.8)
    lay(W, shapely.box(u0, H - cap, u1, H), .06, tone, CHAIN, cap, x0=u0, y0=H - cap, back=-.3)
    if y0 == 0:
        W.plate(shapely.box(u0, -DOWN, u1, base), .12, (K.STONE, PLINTH, .6), 0)


def minaret(M, c, r: float, H: float, foot: float, tone: str, tiles: bool = True, domed: bool = False, down: float = DOWN) -> None:
    """A round tower that narrows towards a head of honeycomb; `domed`, a low one at a corner under a small blue dome."""
    y = lambda k: foot + k * H
    wide = lambda k: r * (1 - (.06 if domed else .20 if tiles else .30) * k)
    line = lambda a, b, n=2: [(wide(k), y(k)) for k in np.linspace(a, b, n)]
    base = min(1.6 / H, .12)
    wear(M, K.STONE, PLINTH, .6)
    o.lathe(M, c, [(1.09 * r, foot - down), (1.09 * r, y(base)), (r, y(base) + .12)], 8 if H > 12 else 16, BLANK, math.pi / 8, sweep=o.TAU, crease=.3)
    if not tiles:  # bands of brick laid now on edge, now aslant, between smooth ones
        n = max(round(H / 3.2), 4)
        for i in range(n):
            a, b = base + (.86 - base) * i / n, base + (.86 - base) * (i + 1) / n
            wear(M, *brick(_tint(tone, 1.0 - .05 * (i % 2))))
            o.lathe(M, c, [(wide(a), y(a)), (wide(b) * 1.0, y(b) - .35), (wide(b) * 1.03, y(b) - .3), (wide(b) * 1.03, y(b) - .06), (wide(b), y(b))], 32, BLANK, sweep=o.TAU, crease=.3)
        head = .86
    else:
        head = .80 if not domed else .72
        marks = [base] + ([base + .055, head - .13, head - .07, head] if not domed else [head - .10, head])
        marks = sorted(marks)
        if domed:
            turned(M, c, line(marks[0], marks[1]), tone, LATTICE, 1.35)
        else:
            turned(M, c, line(marks[0], marks[1]), tone, STARS, 1.4)
            turned(M, c, line(marks[1], marks[2]), tone, MAZE if r > 1.4 or tone == TONES["IR"] else LATTICE, 2 * math.pi * r / 4)
        for a, b, p in ((marks[-3], marks[-2], ANGULAR), (marks[-2], marks[-1], SCRIPT))[1 if domed else 0:]:
            tall = (b - a) * H
            turned(M, c, line(a, b), tone, p, tall)
        for k in marks[1:]:
            q = wide(k)
            turned(M, c, [(q, y(k) - .10), (q + .07, y(k) - .05), (q + .07, y(k) + .05), (q, y(k) + .10)], tone, SKIN, .5)
    top = wide(head)
    if domed:  # a small room of eight arches would be hardly a pixel: its wall in tiles, a cornice and the dome
        turned(M, c, [(top, y(head)), (top * .98, y(.80))], tone, LATTICE, .7)
        wear(M, *brick(tone))
        o.lathe(M, c, [(top, y(.80)), (top * 1.12, y(.815)), (top * 1.12, y(.83)), (top * .9, y(.832))], 20, BLANK, sweep=o.TAU, crease=.3)
        turned(M, c, bulb(top * .98, y(.832), .168 * H, 10), tone, SKIN, 1.0, along=True)
        return
    # the head: tiers of small hollow brackets, each wider than the one under it, and a flat roof
    high, n = (1 - head) * H, 24 if r > 1.2 else 16
    rise = min(high, 2.6 * r)
    if high > rise * 1.05:
        if tiles:
            turned(M, c, [(top, y(head)), (top * .97, y(1) - rise)], tone, LATTICE, 1.35)
        else:
            wear(M, *brick(tone))
            o.lathe(M, c, [(top, y(head)), (top * .97, y(1) - rise)], 32, BLANK, sweep=o.TAU)
    y0, top = y(1) - rise, top * .97
    tiers, flare = 4, .11 if tiles else .05
    for t in range(tiers):
        a, b = top * (1 + flare * t), top * (1 + flare * (t + 1))
        u, v = y0 + rise * (.28 + .13 * t), y0 + rise * (.28 + .13 * (t + 1))
        if t == 0:
            if tiles:
                turned(M, c, [(top, y0), (top, u)], tone, FLOWERS, 1.2)
            else:
                wear(M, *brick(tone))
                o.lathe(M, c, [(top, y0), (top, u)], n, BLANK, sweep=o.TAU)
        wear(M, *brick(_tint(tone, .62)))
        o.lathe(M, c, [(a * .96, u), (a * .98, v)], n, BLANK, sweep=o.TAU)
        for i in range(n):  # one hollow: two cheeks that meet in a point under the next tier
            p, q, m = ((i + k + .5 * (t % 2)) * o.TAU / n for k in (0, 1, .5))
            f = lambda ang, rad, h: (c[0] + rad * math.cos(ang), h, c[1] + rad * math.sin(ang))
            M.wear = {BLANK: look(tone, (FLOWERS, LATTICE)[t % 2], .8), TRIM: look(tone, FLOWERS, .8)} if tiles else {BLANK: brick(tone), TRIM: brick(tone)}
            for g in (p, q):
                o.pane(M, [f(g, a, u), f(g, b, v), f(m, b * .995, v), f(g + (m - g) * .5, (a + b) / 2, (u + v) / 2 + .15 * (v - u))], BLANK, (c[0], (u + v) / 2, c[1]))
        o.lathe(M, c, [(b * .985, v - .03 * rise), (b * 1.01, v), (b * .96, v + .01)], n, BLANK, sweep=o.TAU, crease=.3)
    b, v = top * (1 + flare * tiers), y0 + rise * (.28 + .13 * tiers)
    if tiles:
        turned(M, c, [(b, v), (b * 1.03, v + .04 * rise), (b * 1.03, y(1) - .03 * rise)], tone, CHAIN, max(rise * .12, .25), sides=n)
    else:
        wear(M, *brick(tone))
        o.lathe(M, c, [(b, v), (b * 1.03, v + .04 * rise), (b * 1.03, y(1) - .03 * rise)], n, BLANK, sweep=o.TAU, crease=.3)
        wear(M, K.SOIL, "#2b231c")  # the arches from which the call was given: from below one sees only that it is dark in there
        for i in range(12):
            a = (i + .5) * o.TAU / 12
            u, w_ = np.array([math.cos(a), math.sin(a)]), np.array([-math.sin(a), math.cos(a)])
            f = lambda s, h, k: (float(c[0] + u[0] * k + w_[0] * s), h, float(c[1] + u[1] * k + w_[1] * s))
            h0, h1, wd, k = y0 - .02 * H, y0 + rise * .24, top * .17, top * 1.004
            o.pane(M, [f(-wd, h0, k), f(wd, h0, k), f(wd, h0 + .65 * (h1 - h0), k), f(0, h1, k), f(-wd, h0 + .65 * (h1 - h0), k)], BLANK, (c[0], (h0 + h1) / 2, c[1]))
    wear(M, *brick(_tint(tone, .9)))
    o.lathe(M, c, [(b * 1.03, y(1) - .03 * rise), (b * 1.0, y(1)), (0, y(1) + .16 * r)], n, BLANK, sweep=o.TAU, crease=.3)


def dome(M, c, r: float, foot: float, top: float, tone: str, ribs: bool = False, blue: bool = True, low: bool = False, spike: bool = True, cream: bool = False) -> None:
    """A dome whose crown is at `top`, on as tall a drum as is left under it."""
    rise = top - foot
    if rise < 1.15 * r or not blue:  # low and of bare brick
        drum = max(rise - .95 * r, .12 * rise)
        wear(M, *brick(tone))
        o.lathe(M, c, [(r, foot), (r, foot + drum), (r * .97, foot + drum + .05)], 32, BLANK, sweep=o.TAU, crease=.3)
        line = [(max(float(x), 0), foot + drum + .05 + float(y)) for x, y in arch_line(r * .97, rise - drum - .05, 10)]
        if low and blue:  # (or, where the map says that it is blue, of tiles)
            turned(M, c, line, tone, SKIN, 2.0, along=True)
        else:
            o.lathe(M, c, line, 32 if r > 2 else 20, BLANK, sweep=o.TAU, crease=1.2)
        return
    high = min(1.62 * r, .66 * rise)
    drum, y1 = rise - high, top - high
    k = .93
    belts = [(ANGULAR, .46), (SCRIPT, .24)] if drum > .5 * r and drum > 2.2 else [(SCRIPT, .5)]
    y = foot
    left = drum - sum(f for _, f in belts) * drum
    for (p, f), gap in zip(belts, (.45, .35)):
        turned(M, c, [(k * r, y), (k * r, y + gap * left)], tone, LATTICE, .95)
        y += gap * left
        turned(M, c, [(k * r + .02, y), (k * r + .02, y + f * drum)], tone, p, f * drum)
        y += f * drum
    turned(M, c, [(k * r, y), (k * r, y1)], tone, CHAIN, max(y1 - y, .2))
    line = bulb(r, y1, high, 22)
    lobes = 0
    if ribs:  # round ribs that begin on little brackets, side by side all round
        lobes = int(np.clip(round(o.TAU * r / .72), 24, 64))
        n = lobes
        wear(M, *look(tone, FLOWERS, .7))
        for i in range(n):
            a = (i + .5) * o.TAU / n
            u = np.array([math.cos(a), math.sin(a)])
            v = np.array([-u[1], u[0]]) * r * math.pi / n * .8
            f = lambda q, h: (float(c[0] + q[0]), h, float(c[1] + q[1]))
            low, up = u * k * r, u * r * 1.0
            tip = f(low, y1 - .16 * r)
            for s in (-1, 1):
                o.pane(M, [tip, f(up + v * s, y1 + .02 * r), f(up * 1.015, y1 + .03 * r)], BLANK, (c[0], y1 + .2 * r, c[1]))
    since, deep = len(M.P), .085
    turned(M, c, line, "#cdb48a" if cream else tone, STARS if cream else SKIN, 4.8 if cream else 2.0, sides=lobes * 6 if lobes else 56 if r > 4 else 32, lobes=lobes, depth=deep if lobes else 0, along=True)
    if lobes:  # which way the flank of each rib looks: a lathe knows only the round
        q, N = np.array(M.P[since:], float), np.array(M.N[since:], float)
        a = np.arctan2(q[:, 2] - c[1], q[:, 0] - c[0])
        half = a * lobes / 2
        slope = -deep * lobes / 2 * np.sin(half) * np.sign(np.cos(half)) / (1 + deep * (np.abs(np.cos(half)) - 1))
        N += (np.column_stack([-np.sin(a), 0 * a, np.cos(a)]) * -(slope * np.hypot(N[:, 0], N[:, 2]))[:, None])
        N /= np.linalg.norm(N, axis=1)[:, None]
        M.N[since:] = [tuple(map(float, v)) for v in N]
    if spike:
        s = np.clip(.35 * r, .8, 3)
        wear(M, K.METAL, "#6d5a34")
        o.lathe(M, c, [(max(x * s, 0), top - .05 + q * s) for x, q in ((.09, 0), (.04, .1), (.12, .25), (.03, .4), (.09, .55), (.02, .68), (0, 1))], 10, BLANK, sweep=o.TAU, crease=1.2)


# ------------------------------------------------------------------------------------------------ what the map's parts are

def roundness(q) -> float:
    return 4 * math.pi * q.area / max(q.length, .01) ** 2


def _rect(q) -> tuple[np.ndarray, np.ndarray, np.ndarray, float, float]:
    from .necropolis import _box
    return _box(q)


def sorted_out(parts: list[dict], outline) -> dict:
    """What each part [{poly, top, foot, dome}] is: {'wings': [(poly, foot, top)], 'portals': [...], 'domes': [...], 'minarets': [...]}."""
    out = {"wings": [], "portals": [], "domes": [], "minarets": []}
    rounds = [p for p in parts if p["dome"] or roundness(p["poly"]) > (.965 if p["poly"].area > 12 else .85) and not p["poly"].interiors and p["poly"].area < 1000]
    rest = [p for p in parts if not any(p is q for q in rounds)]
    low = float(np.median(np.repeat([p["top"] for p in rest], [max(int(p["poly"].area), 1) for p in rest]))) if rest else 6.0
    if sum(p["poly"].area for p in rest) < .3 * outline.area:  # only what stands out was measured, and not the wings
        low = .62 * min((p["top"] for p in rest), default=9.0)
    stacks: list[list[dict]] = []
    for p in sorted(rounds, key=lambda p: -p["poly"].area):
        c, r = p["poly"].centroid, math.sqrt(p["poly"].area / math.pi)
        for s in stacks:
            if s[0]["poly"].centroid.distance(c) < .35 * math.sqrt(s[0]["poly"].area / math.pi) + .3:
                s.append(p)
                break
        else:
            stacks.append([p])
    for s in stacks:
        c, r, top = s[0]["poly"].centroid, math.sqrt(s[0]["poly"].area / math.pi), max(p["top"] for p in s)
        under = [p["top"] for p in parts if p["poly"].contains(c) and p["top"] < top - .5 and not any(p is t for t in s)]
        foot = max([*under, min(p["foot"] for p in s)])
        if s[0]["foot"] < 1 and top - foot < .6 * r and top > 4 * r:  # a round tower at the edge of what is almost as high
            out["minarets"].append((c.x, c.y, r, top, False, 0.0))
        elif any(p["dome"] for p in s) and s[0]["poly"].area > 12 or top - foot < 3.4 * r and r > 1.6 or r > 6 and top < 5 * r:
            if s[0]["foot"] < 1 and r > 6 and len(s) > 1 and s[1]["poly"].area < .6 * s[0]["poly"].area:  # the round hall under the dome is a part of its own
                foot = max(foot, s[0]["top"])
                out["wings"].append((s[0]["poly"], 0.0, foot))
                r = math.sqrt(s[1]["poly"].area / math.pi)
            out["domes"].append((c.x, c.y, r, foot, top, any(p.get("blue") for p in s)))
        elif top / (2 * r) > 2:
            out["minarets"].append((c.x, c.y, max(r, .02 * top), top, False, s[0]["foot"]))
        else:
            out["wings"].append((s[0]["poly"], s[0]["foot"], top))
    solid = shapely.union_all([p["poly"].buffer(.4) for p in parts] + ([outline] if outline.interiors else []))
    biggest = max((p["poly"].area for p in rest), default=0)
    for p in sorted(rest, key=lambda p: -p["poly"].area):
        a0, a, b, la, lb = _rect(p["poly"])
        top = p["top"]
        if p["poly"].area == biggest or top < low + 1.4 or la < 4 or la > 1.35 * top or la < 1.25 * lb and lb > 7:
            if p["poly"].area > 6:
                out["wings"].append((p["poly"], p["foot"], top))
            continue
        ways = []
        for s, corner in ((-1, a0), (1, a0 + b * lb)):
            m = corner + a * la / 2 + b * s
            open_ = sum(not solid.contains(shapely.Point(*(m + b * s * k + a * la * j))) for k in (1.2, 3.5, 6) for j in (-.25, 0, .25))
            ways.append((open_, s))
        open_, s = max(ways)
        if open_ < 6:
            out["wings"].append((p["poly"], p["foot"], top))
            continue
        q = a0 if s < 0 else a0 + b * lb
        out["portals"].append({"a": q, "b": q + a * la, "way": b * s, "top": top, "thick": lb, "poly": p["poly"]})
    # two towers with a niche between them are one portal, though they were measured one by one
    i = 0
    while i < len(out["portals"]):
        p = out["portals"][i]
        j = next((j for j, t in enumerate(out["portals"]) if j > i and t["poly"].distance(p["poly"]) < 4 and float(t["way"] @ p["way"]) > .97 and abs(t["top"] / p["top"] - 1) < .12), None)
        if j is None:
            i += 1
            continue
        t = out["portals"].pop(j)
        along = (p["b"] - p["a"]) / np.hypot(*(p["b"] - p["a"]))
        ends, front = [float((v - p["a"]) @ along) for v in (p["a"], p["b"], t["a"], t["b"])], max(0.0, float((t["a"] - p["a"]) @ p["way"]))
        a, b = (p["a"] + along * k + p["way"] * front for k in (min(ends), max(ends)))
        out["portals"][i] = {"a": a, "b": b, "way": p["way"], "top": max(p["top"], t["top"]), "thick": max(p["thick"], t["thick"]) + front, "poly": shapely.Polygon([a, b, b - p["way"] * p["thick"], a - p["way"] * p["thick"]])}
        i = 0
    return out


def _gap(past, corner, along, way, long: float) -> tuple[float, float] | None:
    """The middle and the width of the widest gap between the arcades that stand before a side; none if the side is free, or shut."""
    n = max(int(long), 2)
    free = [past(corner + along * long * (i + .5) / n, way) for i in range(n)]
    best, since = (0, 0), None
    for i, f in enumerate([*free, False]):
        since = i if f and since is None else since
        if not f and since is not None:
            best, since = max(best, (i - since, since)), None
    wide = best[0] * long / n
    return ((best[1] + best[0] / 2) * long / n, wide) if 6 < wide < .5 * long else None


def imagined(q, kind: str, room, mecca, H: float | None, great: bool, persian: bool = False, under: float = 0.0, past=None) -> dict:
    """The same for a bare outline; `under`, how wide a dome is known to stand on it, `past`, whether one gets past the arcades of a square from there. `room` says how much open ground lies a way off, `mecca` which way that is."""
    a0, a, b, la, lb = _rect(q)
    size = math.sqrt(q.area)
    sides = [(a0, a, -b, la, lb), (a0 + b * lb, a, b, la, lb), (a0, b, -a, lb, la), (a0 + a * la, b, a, lb, la)]  # corner, along, out, long, how far it goes back
    c = np.array(q.centroid.coords[0])
    lies = lambda s: s[0] + s[1] * s[3] / 2
    gaps = {id(s): _gap(past, *s[:4]) if past else None for s in sides}  # where the arcades of a square stand before one of them but for a gap, the way in lies in the gap
    def worth(s) -> float:
        if gaps[id(s)]:
            at, wide = gaps[id(s)]
            return 2 * room(s[0] + s[1] * at, s[2], min(6, wide / 3.2 - .6)) + .25 * s[3] / la
        toward = float(s[2] @ mecca)
        return room(lies(s), s[2]) + .25 * s[3] / la - ((1.2 if toward > 0 else .5) * toward if kind == "mosque" else 0)
    front = max(sides, key=worth)
    H = H or (float(np.clip(3.6 + .085 * size, 4.5, 9)) if not great else float(np.clip(4 + .12 * size, 6, 13)))
    out = {"wings": [], "portals": [], "domes": [], "minarets": []}
    corner, along, way, long, far = front
    court = shapely.Polygon()
    if q.interiors:
        court = max((shapely.Polygon(i) for i in q.interiors), key=lambda g: g.area)
    elif kind != "tomb" and min(la, lb) > 19 and q.area > 420 and under < .27 * size:  # (a great dome over all of it leaves no room for a court)
        ring = float(np.clip(.23 * min(la, lb), 5.5, 15))
        court = shapely.minimum_rotated_rectangle(q).buffer(-ring, join_style="mitre").intersection(q.buffer(-4.5, join_style="mitre"))
        court = max(shapely.get_parts(court), key=lambda g: g.area, default=shapely.Polygon()) if court.area > 60 else shapely.Polygon()
    body = shapely.Polygon(q.exterior).difference(court) if court.area > 60 else shapely.Polygon(q.exterior)
    out["wings"].append((max(shapely.get_parts(body), key=lambda g: g.area), 0.0, H))
    wide = float(np.clip(.36 * long, 5.0, 26)) if kind != "tomb" else float(np.clip(.62 * long, 3.4, 20))
    if gaps[id(front)]:
        wide = min(wide, gaps[id(front)][1] - .4)
    top = min(H * 1.75, H + .55 * wide + 1.5)

    def stand(m, along, way, wide, top, thick):
        g = shapely.Polygon([m - along * wide / 2, m + along * wide / 2, m + along * wide / 2 - way * thick, m - along * wide / 2 - way * thick])
        out["portals"].append({"a": m - along * wide / 2, "b": m + along * wide / 2, "way": way, "top": top, "thick": thick, "poly": g})
    m = corner + along * (gaps[id(front)][0] if gaps[id(front)] else long / 2)
    deep = [shapely.Point(*v).distance(line) for v in (m + along * k * wide for k in (-.5, -.3, -.1, .1, .3, .5)) if not (line := shapely.LineString([v + way, v - way * far]).intersection(shapely.Polygon(q.exterior))).is_empty] or [0.0]
    m = m + way * (.6 - min(deep))  # (the outline may lie behind its box there, and in steps: the portal stands before the foremost and reaches back to the last)
    stand(m, along, way, wide, top, float(np.clip(.22 * wide, 1.6, 5)) + min(max(deep) - min(deep), .4 * far))
    if persian and kind == "mosque" and great:  # two slender towers on its shoulders, from which the call was given
        for u in (-.5, .5):
            v = m + along * u * (wide - 1.6) - way * 1.2
            out["minarets"].append((float(v[0]), float(v[1]), float(np.clip(.045 * wide, .75, 1.3)), top * 1.75, False, top - .3))
    holy = None
    if court.area > 60:
        k0, ka, kb, kl, kw = _rect(court)
        for m_, al, wy, lg in ((k0 + ka * kl / 2, ka, kb, kl), (k0 + ka * kl / 2 + kb * kw, ka, -kb, kl), (k0 + kb * kw / 2, kb, ka, kw), (k0 + ka * kl + kb * kw / 2, kb, -ka, kw)):
            main = kind == "mosque" and float(-wy @ mecca) > .72
            if lg > 9 and (great or main or lg > 14):
                stand(m_, al, wy, float(np.clip((.42 if main else .30) * lg, 4, 24 if main else 15)), H * (1.7 if main else 1.32), 2.2 if not main else 3)
            if main:
                holy = m_ - wy * (.5 * (shapely.LineString([m_, m_ - wy * 90]).intersection(q).length) + .5), min(.5 * shapely.LineString([m_, m_ - wy * 90]).intersection(q).length, .16 * lg + 2)
    if kind == "mosque" and holy is None:
        holy = c, .27 * min(la, lb)
    if kind == "tomb":
        holy = c - way * .12 * far, float(np.clip(.36 * min(la, lb), 1.6, 9))
    if holy is not None and holy[1] > 1.5:
        p, r = holy
        r = float(np.clip(r, 1.6, 10))
        out["domes"].append((float(p[0]), float(p[1]), r, H, H + r * (2.5 if kind == "tomb" or r > 3 else 1.8), True))
    if kind in ("school", "mosque") and long > 24 and not persian:
        for u in (0, 1):  # a round tower at either end of the front
            p = corner + along * long * u
            near = np.array(shapely.ops.nearest_points(q.exterior, shapely.Point(*p))[0].coords[0])
            if np.hypot(*(near - p)) < 4:
                out["minarets"].append((float(near[0]), float(near[1]), float(np.clip(.032 * long, .9, 1.9)), H + 3.2, True, 0.0))
    return out


# ------------------------------------------------------------------------------------------------ taken from the map

def _measured(parts, one) -> list[dict]:
    """What the map tells of each part, as `sorted_out` reads it."""
    def blue(c) -> bool:
        return isinstance(c, str) and re.fullmatch(r"#[0-9a-fA-F]{6}", c) is not None and int(c[5:7], 16) > int(c[1:3], 16) + 20
    return [{"poly": shapely.Polygon(one(p).exterior, one(p).interiors).simplify(.08), "top": float(p.props["height"]), "foot": float(p.props.get("min_height") or 0),
             "dome": p.props.get("roof_shape") in ("dome", "onion"), "blue": blue(p.props.get("roof_color"))} for p in parts]


def take(w, cc: str, gone: list) -> list:
    """Takes them from the buildings, and gives back those of `gone`, the ruins, that are none."""
    from .necropolis import _called, _name
    near = w.data.get("near") or {}
    if not here(cc):
        return gone
    one = lambda f: max(getattr(f.geom, "geoms", [f.geom]), key=lambda g: g.area)
    whole = [f for f in near.get("building", []) if f.geom.geom_type in ("Polygon", "MultiPolygon")]
    parts = [f for f in near.get("building_part", []) if f.geom.geom_type in ("Polygon", "MultiPolygon")]
    kind = {}
    for f in whole:
        n = plain(_name(f)) + " " + plain(_called(f))
        if NEW.search(n) or f.geom.area < 24 or (f.props.get("num_floors") or 0) > 4:
            continue
        if not n.strip() and f.props.get("has_parts") and f.geom.area > 200:  # (nobody wrote on the map what Bibi-Khanym's great mosque is, though its portal and its dome are measured)
            own = [p for p in parts if p.props.get("building_id") == f.props.get("id") and p.props.get("height") and not p.props.get("num_floors")]
            if len(own) > 4 and sum(roundness(one(p)) > .965 for p in own) > 1:
                plan = sorted_out(_measured(own, one), shapely.make_valid(one(f)))
                if plan["portals"] and max(p["top"] for p in plan["portals"]) > 11 and plan["domes"]:
                    kind[id(f)] = "mosque"
            continue
        k = "tomb" if TOMB.search(n) else "mosque" if MOSQUE.search(n) or f.props.get("class") == "mosque" else "school" if SCHOOL.search(n) else "market" if MARKET.search(n) else None
        if k:
            kind[id(f)] = k
    if not kind:
        return gone
    great = [one(f) for f in whole if id(f) in kind and one(f).area > 400]
    porches = {id(f) for f in whole if one(f).area < 60 and any(q.distance(one(f)) < 2 and not q.equals(one(f)) for q in great)}  # a gatehouse or a dome drawn as a building of its own
    kind = {k: v for k, v in kind.items() if k not in porches}
    others = shapely.STRtree([one(f) for f in whole]) if whole else None

    rows = []  # the arcades round a great square: long and narrow, two storeys as high as four of a house
    for f in whole:
        q, p = shapely.make_valid(one(f)), f.props
        if id(f) not in kind and q.geom_type == "Polygon" and not _name(f) and p.get("num_floors") in (1, 2) and p.get("height"):
            H, thin = float(p["height"]), 2 * q.area / q.length
            if 4.6 < H / p["num_floors"] < 8 and 5 < thin < 22 and q.length / 2 > 4 * thin and q.area > 350:
                rows.append((f, shapely.Polygon(q.exterior), H))
    rows = rows if len(rows) > 1 else []
    shut = shapely.union_all([q for _, q, _ in rows])
    past = (lambda at, way: not shapely.LineString([at + way * 2, at + way * 45]).intersects(shut)) if rows else None

    def room(at, way, half=6):
        """From 0 to 1: how far one can step back from there before a house stands in the way."""
        at = np.asarray(at, float)
        lines = [shapely.LineString([at + way * 2 + s * np.array([-way[1], way[0]]), at + way * 60 + 1.6 * s * np.array([-way[1], way[0]])]) for s in (-half, 0, half)]
        free = []
        for q in lines:
            hit = [shapely.Point(*q.coords[0]).distance(q.intersection(one(whole[i]))) for i in others.query(q, predicate="intersects")]
            free.append(min(hit, default=60) / 60)
        return float(np.mean(free))
    lat, lon = math.radians(w.frame.lat), math.radians(w.frame.lon)
    m_lat, m_lon = math.radians(21.4225), math.radians(39.8262)
    az = math.atan2(math.sin(m_lon - lon) * math.cos(m_lat), math.cos(lat) * math.sin(m_lat) - math.sin(lat) * math.cos(m_lat) * math.cos(m_lon - lon))
    mecca = np.array([math.sin(az), -math.cos(az)])
    done, out, told = [], set(), 0
    for f in whole:
        if id(f) not in kind:
            continue
        q = shapely.make_valid(one(f))
        if q.geom_type != "Polygon":
            continue
        k, name = kind[id(f)], plain(_name(f))
        own = [p for p in parts if p.props.get("building_id") == f.props.get("id")] or [p for p in parts if q.buffer(1).contains(p.geom.representative_point())]
        lone = [p for p in parts if not any(p is t for t in own) and q.buffer(3).contains(p.geom.centroid)]
        own += lone
        high = [p for p in own if p.props.get("height")]
        plan = None
        if len(high) > 2:
            plan = sorted_out(_measured(high, one), q)
            if not any(p.intersection(q).area > .3 * q.area for p, *_ in plan["wings"]):  # its domes and niches are measured, and the wings are not
                tops = [p["top"] for p in plan["portals"]] + [d[3] for d in plan["domes"]]
                H = float(f.props.get("height") or 0) or (min(tops) * .72 if tops else 7.0)
                body = q
                if not q.interiors and k in ("school", "mosque") and q.area > 900 and plan["portals"]:
                    body = imagined(q, k, room, mecca, H, True)["wings"][0][0]
                H = min(H, 20.0 if f.props.get("height") else 13.0)
                plan["wings"].append((body, 0.0, H))
                plan["domes"] = [(x, z, d, max(y0, H) if y1 > H + d else y0, y1, *more) for x, z, d, y0, y1, *more in plan["domes"]]
            hull = shapely.Polygon(q.exterior).buffer(-.5)
            if k in ("school", "mosque") and not any(not hull.contains(shapely.Point(*((p["a"] + p["b"]) / 2 + p["way"] * 3))) for p in plan["portals"]):  # the niches of its court are measured, and its way in is not
                holy = mecca
                if k == "mosque" and plan["domes"]:  # they were not all turned as we would turn them today: its great dome tells where one prayed, and the way in lies across the court from it
                    x, z = max(plan["domes"], key=lambda d: d[2])[:2]
                    off = np.array([x - q.centroid.x, z - q.centroid.y])
                    holy = off / np.hypot(*off) if np.hypot(*off) > .15 * math.sqrt(q.area) else mecca
                plan["portals"] += imagined(q, k, room, holy, max(plan["wings"], key=lambda p: p[0].area)[2], True)["portals"][:1]
            told += 1
        elif domes := [p for p in own if p.props.get("roof_shape") in ("dome", "onion") or one(p).area > 20 and roundness(one(p)) > .965]:  # where its domes are, but not how high
            H, r = float(f.props.get("height") or 0), max(math.sqrt(one(p).area / math.pi) for p in domes)
            plan = imagined(q, k, room, mecca, H if 3.5 < H < 14 else max(H - 1.9 * r, 5.0) if H else None, q.area > 1100, cc == "IR" and q.area > 2200, r, past=past)
            y = plan["wings"][0][2]
            plan["domes"] = [(one(p).centroid.x, one(p).centroid.y, d, y, H if H > y + d else y + 2.2 * d, True) for p in domes for d in [math.sqrt(one(p).area / math.pi)]]
        if plan is None:
            if k == "market":
                continue
            H = f.props.get("height")
            plan = imagined(q, k, room, mecca, float(H) if H and 3.5 < H < 16 else None, q.area > 2200, cc == "IR", past=past)
        done.append({"kind": "registan", "sort": k, "poly": shapely.Polygon(q.exterior), "plan": plan, "tall": max([p[2] for p in plan["wings"]] + [p["top"] for p in plan["portals"]] + [d[4] for d in plan["domes"]] + [m[3] for m in plan["minarets"]]),
                     "name": name, "called": _called(f), "tone": TONES.get(cc, TONE), "measured": len(high) > 2, "blue": True,
                     "rich": cc == "IR" or w.frame.lon > 65.5})  # (in Bukhara and Khiva the walls between the niches are bare brick; Samarkand and Isfahan glazed them too)
        out |= {id(f), *(id(p) for p in own)}
    out |= porches
    towers = [f for f in sorted(whole, key=lambda f: -f.geom.area) if id(f) not in out and re.search(r"(?i)minor|minar|минарет|مناره|منار", plain(_name(f))) and f.geom.area < 260 and roundness(one(f)) > .8]
    for f in towers:
        if id(f) in out:
            continue
        q = one(f)
        own = [p for p in [*parts, *whole] if q.buffer(1.5).contains(p.geom.centroid) and one(p).area < 1.5 * q.area]
        r = math.sqrt(q.area / math.pi)
        told_ = [t.props.get("height") for t in near.get("infrastructure", []) if t.props.get("class") in ("minaret", "observation") and q.buffer(1.5).contains(t.geom.centroid)]
        H = max([float(p.props.get("height") or 0) for p in [f, *own]] + [float(v or 0) for v in told_]) or float(np.clip(7.5 * r + 8, 14, 48))
        done.append({"kind": "registan", "sort": "tower", "poly": shapely.Polygon(q.exterior), "plan": {"wings": [], "portals": [], "domes": [], "minarets": [(q.centroid.x, q.centroid.y, min(r, H / 5), H, False, 0.0)]}, "tall": H,
                     "name": plain(_name(f)), "called": _called(f), "tone": TONES.get(cc, TONE), "measured": False, "blue": cc in ("UZ", "TM") and w.frame.lon < 61.5})  # (Khiva's towers are glazed from foot to head; Bukhara's are older, and bare)
        out |= {id(f), *(id(p) for p in own), *(id(p) for p in whole if q.buffer(1.5).contains(one(p)))}  # (some towers are drawn ring by ring, each a building)
    if rows and any(q["poly"].area > 900 for q in done):  # the arcades of a great square: long and narrow, two storeys as high as four of a house
        heart = np.array(shapely.union_all([q for _, q, _ in rows] + [q["poly"] for q in done if q["sort"] == "mosque" and any(q["poly"].distance(t) < 30 for _, t, _ in rows)]).convex_hull.centroid.coords[0])
        for f, q, H in rows:
            done.append({"kind": "registan", "sort": "row", "poly": q, "plan": {"wings": [(q, 0.0, H)], "portals": [], "domes": [], "minarets": []}, "tall": H, "name": "", "called": None, "tone": ROWS.get(cc, TONES.get(cc, TONE)),
                         "measured": True, "blue": False, "rich": False, "heart": heart.tolist()})
            out.add(id(f))
    if not done:
        return gone
    w.data["tombs"] = (w.data.get("tombs") or []) + done
    for k in ("building", "building_part"):
        if k in near:
            near[k] = [f for f in near[k] if id(f) not in out]
    keys = {f.props.get("id") for f in [*whole, *parts] if id(f) in out} - {None}
    for ring in ("mid", "far"):
        if isinstance(w.data.get(ring), dict):
            w.data[ring]["building"] = [f for f in w.data[ring].get("building", []) if f.props.get("id") not in keys]
    w.note("madrasas, mosques and mausoleums of Central Asia and Iran", "inferred", "Overture buildings", f"{len(done)} of them; the portals, domes and towers of {told} stand where the map has them and as high, of the others only the outline is known")
    w.note("their tiles, and the plans of those known by an outline only", "invented", "", "eight patterns of the region, not those of this wall; a court, niches, a portal and domes put together as such houses were built")
    return [f for f in gone if id(f) not in out]


def build(M, q: dict, foot: float) -> None:
    """One of them into the kit, where it stands."""
    plan, tone = q["plan"], q["tone"]
    seed = int(hashlib.sha1((q["name"] or q["poly"].wkt).encode()).hexdigest()[:8], 16)
    portals, hull = sorted(plan["portals"], key=lambda p: -p["top"]), q["poly"].buffer(-.5)
    hollow = []  # where a portal and its niche stand in a wing: no roof lies across them there
    for p in portals:
        long = float(np.hypot(*(p["b"] - p["a"])))
        wing = min([t for g, _, t in plan["wings"] if g.distance(p["poly"]) < 1], default=.6 * p["top"])
        main = p is portals[0]
        inner = p["thick"] - .9 if p["thick"] > 2.6 else min(.30 * long, 5.5) if .78 * p["top"] < wing + .5 else p["thick"] - .5
        inner = float(np.clip(inner, 1.0, 8))
        c, d = p["a"] + p["way"] * .3, p["b"] + p["way"] * .3
        back = max(inner + 1.1, p["thick"] + .1)
        hollow.append((shapely.Polygon([c, d, d - p["way"] * back, c - p["way"] * back]), p["top"]))
        portal(M, p["a"], p["b"], p["way"], p["top"], foot, tone, p["thick"], inner, field=FLOWERS if main or seed % 2 else STARS, behind=min(wing, p["top"] - .5), glazed=tone == TONES["IR"])  # (Persia's vaults over a portal are tiled, Samarkand's of plain brick)
    blocks = shapely.union_all([p["poly"].buffer(.35, join_style="mitre") for p in portals] + [shapely.Point(m[0], m[1]).buffer(m[2] * .8) for m in plan["minarets"]])
    face = next((p["way"] for p in portals if not hull.contains(shapely.Point(*((p["a"] + p["b"]) / 2 + p["way"] * 3)))), None)
    if small := [m[2] for m in plan["minarets"] if m[5] < 1]:  # the map draws a corner round where a tower stands on it: the tower is a thing of its own, and the corner sharp
        k, mitre = 1.35 * max(small), dict(join_style="mitre")

        def sharp(g):
            whole = shapely.Polygon(g.exterior)
            h = max(shapely.get_parts(whole.buffer(-k, **mitre).buffer(k, **mitre)), key=lambda x: x.area, default=whole)
            h = shapely.make_valid(shapely.Polygon(h.exterior, g.interiors)) if h.area > .9 * whole.area else g
            return h if h.geom_type == "Polygon" else g
        plan = {**plan, "wings": [(sharp(g), y0, y1) for g, y0, y1 in plan["wings"]]}
    for i, (g, y0, y1) in enumerate(plan["wings"]):
        g = g.simplify(.15)
        round_ = roundness(g) > .93 and not g.interiors
        rings = [(np.array(g.exterior.coords), False)] + [(np.array(r.coords), True) for r in g.interiors if shapely.Polygon(r).area > 25]
        for ring, court in rings:
            for a, b in zip(ring, ring[1:]):
                l = float(np.hypot(*(b - a)))
                if l < .05:
                    continue
                n = np.array([-(b - a)[1], (b - a)[0]]) / l
                m = (a + b) / 2
                n = -n if g.contains(shapely.Point(*(m + n * .05))) else n
                W = Wall(M, a, b, foot, 1.0)
                W.n = n
                free = shapely.LineString([a, b]).difference(blocks)
                for j, (h, _, t) in enumerate(plan["wings"]):  # what stands against a wing as high as itself, or in a higher one, has no wall there
                    if j != i and (t > y1 + .05 or t > y1 - .05 and j < i):
                        free = free.difference(h.buffer(.35, join_style="mitre"))
                low = max([t for j, (h, _, t) in enumerate(plan["wings"]) if j != i and h.contains(shapely.Point(*(m + n * .5)))], default=0.0)
                if low >= y1 - .3:
                    continue
                for s in shapely.get_parts(free):
                    if s.is_empty or s.length < .1:
                        continue
                    u = sorted(float((np.array(c) - a) @ W.d) for c in (s.coords[0], s.coords[-1]))
                    front = face is not None and float(n @ face) > .9
                    tall = y1 - max(low, y0)
                    if q["sort"] == "row":
                        if s.length > 9 and float(n @ (np.array(q["heart"]) - m)) > 12:
                            arcade(W, *u, y1, tone)
                        else:
                            sheer(W, *u, y1, tone, tiles=False)
                    elif round_ or max(low, y0) > .5 or tall < 4.4 or s.length < 2.6:
                        sheer(W, *u, y1, tone, max(low, y0), tiles=q["sort"] != "market" and q["measured"] and y1 > 4.4)
                    elif court or front and s.length > 13 and q["sort"] != "tomb":
                        cells(W, *u, y1, tone, 2 if y1 > 7.6 else 1, rich=q["rich"])
                    else:
                        sheer(W, *u, y1, tone, tiles=q["sort"] != "market" and front or q["sort"] == "school" and q["measured"], panels=front)
        wear(M, K.PLASTER, ROOF)
        flat = shapely.Polygon(g.exterior, [r for r in g.interiors if shapely.Polygon(r).area > 25])
        flat = flat.difference(shapely.union_all([h for h, top in hollow if top > y1 + .5]))
        for t in (t for piece in shapely.get_parts(flat) if piece.geom_type == "Polygon" for t in triangles(piece)):
            (e, f), (g_, h) = t[1] - t[0], t[2] - t[0]
            s = e * h - f * g_
            pts = [(float(x), foot + y1 - .05, float(z)) for x, z in (t if s < 0 else t[::-1])]
            M.face(pts, (0.0, 1.0, 0.0), BLANK)
    for x, z, r, y0, y1, blue in plan["domes"]:
        dome(M, (x, z), r, foot + y0, foot + y1, tone, ribs=bool(RIBBED.search(q["name"])), blue=q["sort"] != "market", low=blue, cream=bool(CREAM.search(q["name"])))
    for x, z, r, top, small, y0 in plan["minarets"]:
        lean = q["sort"] == "tower" and r > 3 and not q["blue"]
        minaret(M, (x, z), r, top - y0, foot + y0, tone, tiles=not lean, down=DOWN if y0 < 1 else .2, domed=small or y0 < 1 and top < 2.4 * max([t for _, _, t in plan["wings"][:1]], default=0) and top < 26)


def _outward(q: dict) -> list[dict]:
    """The portals of one that are seen from without."""
    hull = q["poly"].buffer(-.5)
    return [p for p in q["plan"]["portals"] if not hull.contains(shapely.Point(*((p["a"] + p["b"]) / 2 + p["way"] * 3)))]


def pave(w) -> None:
    """Their courts are paved."""
    courts = [shapely.Polygon(r) for q in w.data.get("tombs") or [] if q["kind"] == "registan" for g, *_ in q["plan"]["wings"] for r in g.interiors if shapely.Polygon(r).area > 25]
    if courts:
        w.data["grounds"] = [dict(geom=q, laid="stone", colour="#a89c88", along=None) for q in courts] + (w.data.get("grounds") or [])


def views(w, reach: float) -> list[tuple]:
    """Where to stand before them: as many of their portals at once as stand round one square, neither too near nor from behind. Rows as views.py takes them."""
    from . import geo
    ours = [q for q in w.data.get("tombs") or [] if q["kind"] == "registan"]
    fronts = [(p, q) for q in ours for p in _outward(q) if p["top"] > 7 and (q["measured"] or q["poly"].area > 350)]
    if not fronts:
        return []
    sun = geo.sun(w.frame.lat, w.frame.lon, w.when)
    near = w.data["near"]
    walls = shapely.STRtree([f.geom for f in near.get("building", [])] + [q["poly"] for q in ours])
    mid = np.array([(p["a"] + p["b"]) / 2 for p, _ in fronts])
    way, top = np.array([p["way"] for p, _ in fronts]), np.array([p["top"] for p, _ in fronts])
    much = top / 30 * np.array([1.0 if q["measured"] else .8 for _, q in fronts])
    some = []
    for i, (p, q) in enumerate(fronts):
        side = np.array([-p["way"][1], p["way"][0]])
        for d in top[i] * np.array([1.5, 2.0, 2.6, 3.4, 4.4]):
            for s in (-1.0, -.55, -.2, .2, .55, 1.0):
                at = mid[i] + p["way"] * d + side * s * d
                if np.hypot(*at) < reach and w.grids[0].contains(*at, 8) and not len(walls.query(shapely.Point(*at), predicate="dwithin", distance=5)):
                    some.append(at)
    T = w.data.get("trees")
    T = T[np.hypot(T[:, 0], T[:, 2]) < 2 * reach] if T is not None and len(T) else np.zeros((0, 12))
    rows = []
    for at in some:
        to = mid - at
        far = np.hypot(*to.T)
        facing = np.clip(-(to * way).sum(1) / far, 0, 1)
        size = np.clip(top / far / .38, 0, 1) * np.sqrt(facing) * much * (far > 1.1 * top) * (facing > .12)  # (nearer than that its top leaves the picture)
        for j in np.flatnonzero(size > .03):  # what stands before it hides it
            line = shapely.LineString([at, mid[j] + way[j] * 1.5])
            if len(walls.query(line, predicate="intersects")):
                size[j] = 0
            elif len(T) and far[j] > 1:
                t = ((T[:, 0] - at[0]) * to[j, 0] + (T[:, 2] - at[1]) * to[j, 1]) / far[j] ** 2
                off = np.hypot(at[0] + t * to[j, 0] - T[:, 0], at[1] + t * to[j, 1] - T[:, 2])
                size[j] *= max(1 - .35 * float(((t > .03) & (t < .95) & (off < .8 * T[:, 4])).sum()), .15)
        if size.max() < .05:
            continue
        az = np.degrees(np.arctan2(to[:, 0], -to[:, 1]))
        best = max(np.unique(az[size > .03]), key=lambda a: (size * (np.abs((az - a + 180) % 360 - 180) < 60)).sum())
        in_ = np.abs((az - best + 180) % 360 - 180) < 60
        off = (az - best + 180) % 360 - 180
        lo, hi = off[in_ & (size > .03)].min(), off[in_ & (size > .03)].max()
        yaw = best + (lo + hi) / 2
        shown = np.abs((az - yaw + 180) % 360 - 180) < 38
        v = 5.4 + 3.4 * min(float((size * shown).sum()) / 2.2, 1.0) ** .8 - .5 * math.hypot(*at) / reach
        if sun[0] > 0:
            v += .3 * math.cos(math.radians(yaw - sun[1] - 180))
        k = int(np.argmax(size * shown))
        up = math.degrees(math.atan2(top[k], far[k]))
        rows.append((v, float(at[0]), float(at[1]), yaw % 360, up / 2 + 1, None, fronts[k][1]["called"] or "The portal"))
    return sorted(rows, key=lambda r: -r[0])[:3]
