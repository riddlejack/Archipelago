"""The great towers of the Low Countries, storey by storey. Each generation built its own on the last one's: a square shaft of brown brick with blind arches, one or two
storeys of eight sides in pale stone, open for the bells, and a slim spire of slate that stands well in from the wall, with pinnacles round its foot. We had made Delft's
of one red brick from the pavement to a mint green hat.

A map often draws such storeys as parts on each other, and now and then says what each is made of (Amersfoort, Utrecht, Groningen). What it doesn't say comes from the custom of the
country, and what is known of a tower from KNOWN. A building has one record that says what it is made of; `M.coats` gives other ones to what lies between two heights (coats.py)."""
from __future__ import annotations

import copy
import math
import re
from types import SimpleNamespace

import numpy as np
import shapely

from . import facades as fa
from . import masses as ms
from . import ornament as o
from . import roofs
from .ornament import BLANK, LEVEL, PITCHED, TRIM

LANDS = ("NL", "BE")
BRICK, PALE, SOOT = "#8f7362", "#c6c1b1", "#4e4b46"  # brick that has stood for six hundred years, pale sandstone, and the same stone where nobody has cleaned it
SLATE = "#565a62"
COPPER = re.compile(r"copper", re.I)

# name, lat, lon: at, the height each storey ends at, in parts of the whole; wide, as parts of the shaft; stone; spire, how wide its foot is on the last storey;
# collar, a crown of spikes half way up it; airy, the storey one sees the sky through. One line adds a tower.
KNOWN = {
    ("nieuwe kerk", 52.0122, 4.3602): dict(at=(.45, .62, .752), wide=(1, .80, .64), stone=(BRICK, PALE, SOOT), spire=.52, collar=True, dial=2, airy=2),  # Delft, Nieuwe Kerk
}


def _known(name, spot) -> dict:
    return next((v for (n, a, b), v in KNOWN.items() if spot and n in (name or "").lower() and math.hypot((a - spot[0]) * 111000, (b - spot[1]) * 68000) < 4000), {})


def _high(q: dict) -> float:
    return q.get("height") or 0.0


def pile(parts: list, cc: str, whole=None) -> list | None:
    """The storeys of the great tower among a building's parts, from the ground up, or None. `whole`: the building's own outline, when it is a tower and nothing else."""
    if cc not in LANDS or not parts:
        return None
    top, last = max(parts, key=lambda t: (_high(t[0]), t[0].get("min_height") or 0))
    if _high(top) < 44:
        return None
    c = last.centroid
    on = [(q, g) for q, g in parts if g.area > 7 and g.centroid.distance(c) < 1.6 and _high(q)]
    low = lambda q: q.get("min_height") or 0.0
    first = sorted((t for t in on if low(t[0]) < 1 and any(abs(low(q) - _high(t[0])) < 1.5 for q, _ in on)), key=lambda t: -t[1].area)[:1]
    if not first and whole is not None and (rest := [t for t in on if 1 <= low(t[0]) < .3 * _high(top)]):  # nobody drew the lowest storey: it is what the outline tells
        q, g = min(rest, key=lambda t: low(t[0]))
        first = [({k: v for k, v in q.items() if k in ("facade_color", "facade_material")} | {"height": low(q)}, whole)]
    out = first
    while out:
        q, g = out[-1]
        nxt = max((t for t in on if abs(low(t[0]) - _high(q)) < 1.5 and _high(t[0]) > _high(q) + 1 and t[1].area < 1.06 * g.area), key=lambda t: t[1].area, default=None)
        if nxt is None:
            break
        out = [*out, nxt]
    if len(out) < 3 or not 60 < out[0][1].area < 460 or _high(out[-1][0]) < .8 * _high(top) or _high(out[0][0]) > .8 * _high(top):
        return None
    return out


def one(p: dict, poly, cc: str) -> bool:
    """Whether a building is such a tower standing by itself."""
    return poly.area < 520 and p.get("subtype") in (None, "religious", "civic") and pile(p.get("parts") or [], cc, poly) is not None


def _eight(g) -> bool:
    box = g.minimum_rotated_rectangle
    return len(ms.corners(g.simplify(.4))) == 8 and .7 < g.area / box.area < .9


def _outline(g, eight: bool, side: float, turn: float):
    c = g.centroid
    if eight:
        r = side / 2 / math.cos(math.pi / 8)
        return shapely.Polygon(o.ngon((c.x, c.y), r, 8, turn + math.pi / 8))
    return shapely.Polygon(o.square((c.x, c.y), (math.cos(turn), math.sin(turn)), side / 2))


def _told(q: dict, skin: int):
    """The stone somebody names for a storey: the colour as it is out of doors, and what it is laid in."""
    from . import buildings as B
    v = B.tag_colour(q.get("facade_color"))
    if v is None:
        return None
    if B._slate(q.get("facade_color")):  # blue-gray is what the chart has for gray stone
        v = np.array(fa.linear("#a9a497"))
    v = v * max(1, .11 / float(v @ (.21, .72, .07)))  # (no stone is as black as the chart's)
    if q.get("facade_material") == "brick" or skin == fa.BRICK and not q.get("facade_material"):
        return B._fired(v), fa.BRICK
    return v * min(1, .62 / float(v.max())), fa.ASHLAR


def storeys(found: list, ground: float, base: float, name=None, spot=(), own=None) -> list[SimpleNamespace]:
    """What is built of a pile: storeys with their sides, heights, stones, and what the last one ends in. `own`: the cut stone of the church it belongs to."""
    from . import buildings as B
    known, top = _known(name, spot), _high(found[-1][0])
    turn = roofs.principal(max((g.minimum_rotated_rectangle for _, g in found[:2]), key=lambda g: g.area))[0]
    wide = lambda g: math.sqrt(g.minimum_rotated_rectangle.area)
    out, y, w0, was = [], base - .4, wide(found[0][1]), None
    pitched = lambda q: q.get("roof_shape") in ("pyramidal", "cone", "dome", "onion")
    for i, (q, g) in enumerate(found):
        eight, side = _eight(g) or bool(out and out[-1].eight), wide(g)
        if known and i < len(known["wide"]):
            side, eight = w0 * known["wide"][i], i > 0
        y1, last = _high(q), i == len(found) - 1
        rise = 0.0
        if last or pitched(q):
            rise = min(q.get("roof_height") or (1.5 * side if q.get("roof_shape") in ("dome", "onion") else .8 * side), .8 * (y1 - (q.get("min_height") or 0)))
        y1 = y1 - rise if not known or i >= len(known["at"]) else known["at"][i] * top
        metal = q.get("facade_material") in ("metal", "copper") or bool(COPPER.search(str(q.get("roof_material")))) or side < .3 * w0
        cut = q.get("facade_material") in ("stone", "sandstone", "limestone")  # (Brabant built of pale stone from the ground up: Antwerp)
        skin = fa.BRICK if not cut and (not eight or known and i == 0) else fa.ASHLAR
        told = None if known else _told(q, skin)
        if told is None:
            stone = known["stone"][i] if known and i < len(known["stone"]) else BRICK if skin == fa.BRICK else cut and own or PALE
            told = np.array(fa.linear(stone)), skin
        roof = B.tag_colour(q.get("roof_color"))
        if roof is not None and max(roof) - min(roof) < .06 or roof is None:
            roof = np.array(fa.linear(SLATE))
        green = COPPER.search(str(q.get("roof_material"))) or roof[1] > 1.35 * roof[0]
        if metal and green:
            told = np.array(fa.linear("#7f9c8c")), fa.SEAM
            roof = told[0]
        out.append(SimpleNamespace(poly=_outline(g, eight, side, turn), eight=eight, side=side, foot=y, eave=ground + y1, rise=rise if not (known and last) else top - known["at"][-1] * top, shape=q.get("roof_shape") if last else None,
                                   wall=told[0], skin=told[1], roof=roof, green=bool(green), small=side < .42 * w0 or metal and side < .6 * w0, turn=turn, known=known))
        y = ground + y1
    return out


def _coat(M, s, low: float, top: float, r: float) -> None:
    """The record of what lies between two heights, up to `r` metres from the middle of a storey."""
    c = s.poly.centroid
    trim = s.wall * 1.06 if s.skin != fa.BRICK else np.array(fa.linear("#b9b09c"))
    M.coats.append((c.x, c.y, s.turn, r, low, top, dict(wall=s.wall, skin=s.skin, trim=np.minimum(trim, .7), roof=s.roof, roof_skin=fa.SEAM if s.green else fa.SLATE, accent=s.roof)))


def spire(M, s, foot: float, collar: bool) -> None:
    """Slate on eight sides, standing in from the wall behind a parapet, thin from the start; a crown of spikes half way up where the tower has one."""
    c, y, tip = np.array([s.poly.centroid.x, s.poly.centroid.y]), s.eave, s.eave + s.rise
    r = s.side / 2 * foot
    Q = np.array(o.ngon(c, r, 8, s.turn + math.pi / 8))
    neck = y + min(1.1 * r, .12 * s.rise)
    o.slab(M, Q, y - .1, neck, BLANK)
    o.cornice(M, Q, neck + .05, .35, .3, closed=True)
    at = lambda t: o.ngon(c, r * 1.04 * (1 - t), 8, s.turn + math.pi / 8)
    o.tent(M, at(0), neck, (c[0], tip, c[1]), PITCHED, over=.25)
    if collar:
        t = .47
        h = neck + (tip - neck) * t
        ring = o.ngon(c, r * (1 - t) * 1.45, 8, s.turn + math.pi / 8)
        o.slab(M, ring, h - .3, h + .35, TRIM)
        for p in ring:
            o.lathe(M, p, [(.20, h + .3), (.13, h + 1.1), (.24, h + 1.25), (0, h + 3.4)], 6, TRIM, crease=.5)
    ball = max(.22, r * .07)
    o.lathe(M, c, [(ball * .5, tip - 1.4), (ball * 1.5, tip - .8), (ball * .5, tip - .2), (0.05, tip + .1)], 8, TRIM, crease=1.2)


def dial(M, s, others, front) -> bool:
    """A black dial with gilt figures, before the openings of a storey, no broader than four fifths of its bay."""
    P, h = ms.corners(s.poly), s.eave - s.foot
    c, done = np.array([s.poly.centroid.x, s.poly.centroid.y]), False
    f = front / max(float(np.hypot(*front)), 1e-9)
    ways = [np.array([math.cos(s.turn + k * math.pi / 2), math.sin(s.turn + k * math.pi / 2)]) for k in range(4)]
    for a, b in zip(P, np.roll(P, -1, 0)):
        L = math.hypot(*(b - a))
        d, r = (b - a) / L, min(.40 * L, .2 * h)
        n = np.array(o.out(d))
        if n @ ((a + b) / 2 - c) < 0:
            d, n = -d, -n
        if r < .8 or max(float(n @ w) for w in ways) < .95:
            continue
        at = (a + b) / 2 + n * .35
        o.clock(M, tuple(at), d, s.foot + .36 * h, r, dark=True)
        done = True
    return done


def raise_(j, M, S: list, front, A=()) -> float:
    """Builds the storeys, and returns how high the tower goes. `A`: the masses of the church it belongs to."""
    from . import churches
    M.__dict__.setdefault("coats", [])
    front, tall = np.asarray(front, float), S[-1].eave + S[-1].rise
    told = S[0].known.get("dial") if S[0].known else None
    big = [k for k, s in enumerate(S) if not s.small]
    clock = told if told is not None else next((k for k in reversed(big) if (s := S[k]).side * (.414 if s.eight else 1) > 2.6 and s.eave - s.foot > 7), None)
    for k, s in enumerate(S):
        last = k == len(S) - 1
        if s.small:
            _lantern(M, s, last)
        else:
            m = ms.flat(s.poly, s.foot, s.eave, role="tower", tags={"stage": k + 1, "carries": True, "airy": s.known.get("airy") == k})
            twin = copy.copy(j)
            twin.tags = {**j.tags, "facade_material": "stone" if s.skin != fa.BRICK else "brick"}
            churches.stage(twin, M, m, [q for q in A if q.foot < m.eave - 4 and q.role not in ("pole", "column", "tower") and q.poly.distance(m.poly) < 2], front, "foot" if k == 0 else "bells" if k == big[-1] or s.eave - s.foot < 1.3 * s.side else "middle")
            if k == 0 and near_square(s):
                _piers(j, M, s)
            if k == clock:
                dial(M, s, A, front)
        if last:
            c = (s.poly.centroid.x, s.poly.centroid.y)
            if s.shape in ("dome", "onion") or s.rise < 1.4 * s.side and s.shape is None and s.rise > 0:
                N, r = 24, s.side / 2
                o.lathe(M, c, [(r * 1.08, s.eave), *o.onion_profile(r * .78, s.eave + .1 * s.rise, .9 * s.rise)], N, PITCHED)
            elif s.rise > 1.2 * s.side:
                spire(M, s, s.known.get("spire", .72), s.known.get("collar", False))
            elif s.rise > .5:  # a low roof behind the parapet
                o.tent(M, np.array(o.ngon(c, s.side * .47, 8, s.turn + math.pi / 8)) if s.eight else np.array(o.square(c, (math.cos(s.turn), math.sin(s.turn)), s.side * .44)), s.eave, (c[0], s.eave + s.rise, c[1]), PITCHED)
            o.cross(M, c, tall - .2, float(np.clip(.032 * tall, 1.6, 3.4)), (front[1], -front[0]), "latin")
        # (the rail and the pinnacles on a storey's corners are of the next one's stone: brick has none)
        _coat(M, s, s.foot - (.6 if k else 9), tall + 9 if last else s.eave - .6, .70 * s.side + 1 if k == 0 else .5 * S[k - 1].side + 1)
    return tall


def near_square(s) -> bool:
    return not s.eight


def _piers(j, M, s) -> None:
    """Two buttresses at each corner of the shaft, in three steps."""
    c, e = np.array([s.poly.centroid.x, s.poly.centroid.y]), np.array([math.cos(s.turn), math.sin(s.turn)])
    f, h, w = np.array([-e[1], e[0]]), s.eave - j.ground, s.side * .105
    for a, b in ((e, f), (f, -e), (-e, -f), (-f, e)):
        for t in (-1, 1):
            foot = c + a * s.side / 2 + b * t * (s.side / 2 - w * .9)
            for k, (y, out) in enumerate(((.40, 1.5), (.70, 1.05), (.93, .6))):
                y0 = j.base - .4 if k == 0 else j.ground + h * (.40, .70)[k - 1]
                M.box(foot + a * w * out / 2, a, (w * out / 2, w / 2), y0, j.ground + h * y, BLANK, top=TRIM)


def _lantern(M, s, last: bool) -> None:
    """A little open house between two roofs."""
    P, L = ms.corners(s.poly), LEVEL
    o.slab(M, P, s.foot, s.eave, BLANK, top=L)
    o.cornice(M, P, s.eave + .05, min(.5, .08 * s.side), .35, closed=True)
    h = s.eave - s.foot
    for a, b in zip(P, np.roll(P, -1, 0)):
        l = math.hypot(*(b - a))
        if l > 1.1 and h > 2.4:
            o.opening(M, a, (b - a) / l, l / 2, l * .56, s.foot + .16 * h, s.foot + .82 * h, 2, frame=.12, sill=False)


def raise_one(j, M, look, rng):
    """One that stands by itself."""
    p = j.tags
    found = pile(p.get("parts") or [], look.spot[2], j.poly)
    if found is None:
        return None
    top = raise_(j, M, storeys(found, j.ground, j.base, p.get("name"), look.spot), p.get("faces") or (-1.0, 0.0))
    return top, False, False
