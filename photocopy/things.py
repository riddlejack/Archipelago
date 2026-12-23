"""What the program has never heard of, told in parts: a tower, a gate, a fountain, a petrol station, as plain words in a touch.

    {"thing": "Coit Tower", "at": "37.80240,-122.40582", "turn": 12, "instead": true, "why": "...", "parts": [
      {"is": "round", "of": "concrete", "colour": "#d8d2c4", "line": [[8.6, 0], [8.2, 50]], "lobes": 24, "deep": 0.05},
      {"is": "wall", "of": "concrete", "colour": "#d8d2c4", "from": [-7, -8], "to": [7, -8], "foot": 50, "tall": 7, "thick": 0.8,
       "holes": {"wide": 1.6, "tall": 4.5, "foot": 1, "every": 2.4, "head": "round"}},
      {"is": "bar", "of": "metal", "colour": "#444444", "from": [0, 64, 0], "to": [0, 70, 0], "wide": 0.12}]}

A thing has its own axes: metres to the right (x), up from the ground at `at` (y) and towards whoever looks at its front (z). With `turn`
0 its front faces south; `turn` goes clockwise. "instead" takes away what the map has standing there. The parts (PARTS has every word):

    block   a box: `size` [across, up, deep], standing with the middle of its foot on `at` [x, y, z]; `top` 0.6 draws it in towards the top
    prism   any outline `line` [[x, z], ...] raised from `foot` by `tall`; `top` as for a block
    round   a turned thing: `line` [[radius, height], ...] from the bottom up, round `at` [x, z]; `sweep` for a part of the round, `lobes` and `deep` for flutes
    dome    `wide` across and `tall`, on `at` [x, y, z]; "shape": round, pointed or onion
    column  `wide` at the foot, `tall`, with a base and a capital: "order" doric or corinthian
    roof    over `size` [across, deep] at `at`, `tall` to the ridge, which runs across; `hip` 0 (gables) to 1 (a pyramid or a full hip), `eave` how far it hangs over
    wall    `from` [x, z] `to` [x, z], `foot`, `tall`, `thick`, and a row of `holes`: `wide`, `tall`, `foot`, `every`, "head" flat, round or pointed. Of a
            hole: `rise` how steep its head is, in half widths (1 a half circle, 1.45 a pointed one, .6 a low Tudor arch); `panes` [across, up] glazes
            it, with bars `bar` wide of the wall's own stone or in the colour `bars`; `set` how far behind the outer face the glass lies; `ring`
            [wide, proud] a moulding round its head, down to where the arch springs, and with "sides": true to its foot
    clock   a dial `wide` across on `at` [x, y, z], facing front, in the colour `of` its plate; "time" [hour, minute]
    jet     water thrown from `from` [x, y, z] to `to`, `tall` over the higher of the two at its top, `wide` at its foot
    bar     one straight piece `from` [x, y, z] `to`, `wide` (and `deep`); "sort": box, laced, open, rolled, rope, cable, rod, plank; or rail, net, fence, a panel `wide` tall

`turn` turns a part about its own spot. `times` repeats one: {"n": 12, "step": [2.4, 0, 0]} in a row, or {"n": 28, "round": [0, 0], "through": 180} about a
point. `of` is one of STUFF, `colour` its colour in plain daylight, `stones` how large its blocks are (5.1: it is all one
stone). There are no letters: what a sign says is left out.
"""

from __future__ import annotations

import copy
import json
import math
from functools import lru_cache

import numpy as np
import shapely

from . import kit as K
from . import ornament as o
from .buildings import BLANK, TRIM, triangles

STUFF = {"rock": K.ROCK, "stone": K.STONE, "concrete": K.CONCRETE, "plate": K.PLATE, "slate": K.SLATE, "metal": K.METAL, "gold": K.GOLD, "glass": K.PANE, "wood": K.WOOD, "brick": K.BRICK, "rubble": K.RUBBLE}
SORTS = {"box": K.BOX, "laced": K.LACED, "open": K.OPEN, "rolled": K.ROLLED, "rope": K.ROPE, "cable": K.CABLE, "rod": K.ROD, "plank": K.PLANK, "rail": K.RAIL, "net": K.NET, "fence": K.FENCE}
STONES = {K.ROCK: .5, K.STONE: .6, K.RUBBLE: .35}
MOST, TIMES, PIECES = 160, 200, 60_000  # parts to a thing, times a part may be repeated, triangles to a thing (a member counts for twelve)
WIDE, TALL = 400, 450  # metres: how far a thing may reach from its spot, and how high


def words() -> tuple[dict, dict[str, tuple[dict, dict]]]:
    """What every part may say, and for each sort of part what it must and what else it may."""
    from .earth import No, among, colour, number, several
    m, at3, at2 = number(-WIDE, WIDE), several(number(-WIDE, WIDE), number(-30, TALL), number(-WIDE, WIDE)), several(number(-WIDE, WIDE), number(-WIDE, WIDE))
    size = lambda top=WIDE: number(.02, top)

    def line(kind, least, most):
        def f(v):
            if not isinstance(v, list) or not least <= len(v) <= most:
                raise No(f"is a list of {least} to {most} points")
            return [kind(p) for p in v]
        return f

    def plan(v):
        p = shapely.Polygon(line(at2, 3, 80)(v))
        if not p.is_valid or p.area < 1e-3:
            raise No("has to be an outline that doesn't cross itself")
        return v

    def times(v):
        if not isinstance(v, dict) or set(v) not in ({"n", "step"}, {"n", "round"}, {"n", "round", "through"}):
            raise No("is a n and a step, or a n and a round (and a through)")
        number(2, TIMES, True)(v["n"])
        several(m, number(-TALL, TALL), m)(v["step"]) if "step" in v else at2(v["round"])
        number(-360, 360)(v.get("through", 360))
        return v

    def holes(v):
        kinds = {"wide": size(60), "tall": size(120), "foot": number(0, 200), "every": size(100), "head": among("flat", "round", "pointed"), "rise": number(.15, 4),
                 "panes": several(number(1, 12, True), number(1, 24, True)), "bar": size(1), "bars": colour, "set": number(0, 5), "ring": several(size(3), size(2)), "sides": among(True, False)}
        if not isinstance(v, dict) or not {"wide", "tall"} <= set(v) <= set(kinds):
            raise No("has a wide and a tall, and may have: " + ", ".join(k for k in kinds if k not in ("wide", "tall")))
        for k, q in v.items():
            kinds[k](q)
        return v
    up, tall = number(-30, TALL), size(TALL)
    anywhere = {"of": among(*STUFF), "colour": colour}, {"stones": number(.05, 5.1), "turn": number(-360, 360), "times": times}
    return anywhere, {
        "block": ({"size": several(size(), tall, size())}, {"at": at3, "top": number(0, 3)}),
        "prism": ({"line": plan, "tall": tall}, {"foot": up, "top": number(0, 3)}),
        "round": ({"line": line(several(number(0, WIDE), up), 2, 60)}, {"at": at2, "sweep": number(5, 360), "lobes": number(3, 96, True), "deep": number(0, .5)}),
        "dome": ({"wide": size(), "tall": tall}, {"at": at3, "shape": among("round", "pointed", "onion")}),
        "column": ({"wide": size(12), "tall": tall}, {"at": at3, "order": among("doric", "corinthian")}),
        "roof": ({"size": several(size(), size()), "tall": tall}, {"at": at3, "hip": number(0, 1), "eave": number(0, 6)}),
        "wall": ({"from": at2, "to": at2, "tall": tall}, {"foot": up, "thick": size(30), "holes": holes}),
        "clock": ({"wide": size(30)}, {"at": at3, "time": several(number(0, 23, True), number(0, 59, True))}),
        "jet": ({"from": at3, "to": at3, "tall": size(80)}, {"wide": size(2)}),
        "bar": ({"from": at3, "to": at3, "wide": size(30)}, {"deep": size(30), "sort": among(*SORTS)}),
    }


def check(parts) -> list[dict]:
    """The parts, if every word of them is known; and if they come to something a page can draw."""
    from .earth import No
    if not isinstance(parts, list) or not 1 <= len(parts) <= MOST:
        raise No(f"is a list of 1 to {MOST}")
    (must, may), sorts = words()
    for i, p in enumerate(parts):
        s = p.get("is") if isinstance(p, dict) else None
        if not isinstance(s, str) or s not in sorts:
            raise No(f"{i + 1}: is has to be one of {', '.join(sorts)}")
        need, can = must | sorts[s][0], may | sorts[s][1]
        if lost := [k for k in need if k not in p]:
            raise No(f"{i + 1}: a {s} needs {', '.join(lost)}")
        if any(k not in need and k not in can and k != "is" for k in p):
            raise No(f"{i + 1}: a {s} may have only: {', '.join([*need, *can])}")
        for k, v in p.items():
            if k != "is":
                try:
                    (need | can)[k](v)
                except No as e:
                    raise No(f"{i + 1}: {k} {e}") from None
    much, b, _ = measured(parts)
    if much > PIECES:
        raise No(f"come to more than {PIECES:,} triangles")
    if b is None:
        raise No("come to nothing")
    if max(map(abs, (b[0], b[2], b[3], b[5]))) > WIDE or b[1] < -40 or b[4] > TALL:
        raise No(f"reach further than {WIDE} m from the middle or {TALL} m up")
    return parts


def measured(parts: list[dict]) -> tuple[int, tuple | None, float]:
    """What a thing comes to: triangles, how far it reaches (`reach`), and the square metres of ground its outermost points stand round."""
    return _measured(json.dumps(parts))


@lru_cache(512)
def _measured(parts: str) -> tuple[int, tuple | None, float]:
    M = make(json.loads(parts))
    b = reach(M)
    return weight(M), b, float(shapely.MultiPoint(_foot(M)).convex_hull.area) if b else 0.0


def _foot(M: K.Kit) -> np.ndarray:
    return np.array([(q[0], q[2]) for q in M.P] + [q for m in M.members for q in ((m[0], m[2]), (m[4], m[6]))], float)


def weight(M: K.Kit) -> int:
    return len(M.T) + 12 * len(M.members)


def reach(M: K.Kit) -> tuple | None:
    """Least and most x, y, z."""
    P = np.array(M.P + [q for m in M.members for q in (m[:3], m[4:7])], float).reshape(-1, 3)
    return (*P.min(0), *P.max(0)) if len(P) else None


# ------------------------------------------------------------------------------------------------ building it

def _turned(x, z, a: float, c=(0.0, 0.0)):
    """Turned clockwise from above by `a` degrees about c."""
    k, s = math.cos(math.radians(a)), math.sin(math.radians(a))
    x, z = x - c[0], z - c[1]
    return c[0] + x * k - z * s, c[1] + x * s + z * k


def moved(M: K.Kit, turn: float, by=(0.0, 0.0, 0.0), about=(0.0, 0.0)) -> K.Kit:
    """The same kit, turned about an upright line and then shifted."""
    if M.P:
        P, N = np.asarray(M.P, float), np.asarray(M.N, float)
        x, z = _turned(P[:, 0], P[:, 2], turn, about)
        M.P = [tuple(q) for q in np.column_stack([x + by[0], P[:, 1] + by[1], z + by[2]]).tolist()]
        x, z = _turned(N[:, 0], N[:, 2], turn)
        M.N = [tuple(q) for q in np.column_stack([x, N[:, 1], z]).tolist()]
    old, M.members = M.members, []
    for m in old:
        a, b = ((*_turned(q[0], q[2], turn, about), q[1]) for q in (m[:3], m[4:7]))
        M.members.append((a[0] + by[0], a[2] + by[1], a[1] + by[2], m[3], b[0] + by[0], b[2] + by[1], b[1] + by[2], *m[7:]))
    return M


def _drawn_in(M, line, y0: float, y1: float, top: float, c) -> None:
    """An outline raised, its upper end `top` times the size of its foot about c; `top` 0 is a point."""
    p = [tuple(map(float, q)) for q in line]
    if shapely.Polygon(p).exterior.is_ccw:
        p = p[::-1]
    q = [(c[0] + (x - c[0]) * top, c[1] + (z - c[1]) * top) for x, z in p]
    inside = np.mean(p, 0)
    for i in range(len(p)):
        j = (i + 1) % len(p)
        a, b = p[i], p[j]
        pts = [(a[0], y0, a[1]), (b[0], y0, b[1]), (q[j][0], y1, q[j][1]), (q[i][0], y1, q[i][1])]
        d = np.array([b[0] - a[0], b[1] - a[1]])
        # a point just within this side, since an outline may be hollow
        mid = np.array([(a[0] + b[0]) / 2, (a[1] + b[1]) / 2]) + np.array([-d[1], d[0]]) / max(np.hypot(*d), 1e-9) * 1e-2
        if not shapely.Polygon(p).contains(shapely.Point(*mid)):
            mid = 2 * np.array([(a[0] + b[0]) / 2, (a[1] + b[1]) / 2]) - mid
        o.pane(M, pts if top > 1e-3 else [*pts[:2], (c[0], y1, c[1])], BLANK, (mid[0], (y0 + y1) / 2 - abs(1 - top) * 1e-3, mid[1]) if len(p) > 4 else (inside[0], (y0 + y1) / 2, inside[1]))
    if top > 1e-3:
        M.level(q, y1, BLANK)
    M.level(p, y0, BLANK, up=False)


def _roof(M, at, size, tall: float, hip: float, eave: float) -> None:
    (x, y, z), (w, d) = at, (size[0] / 2 + eave, size[1] / 2 + eave)
    r = max(w - hip * (d if w > d else w), 0) if hip else w  # half the ridge
    A, B, C, D = (x - w, y, z + d), (x + w, y, z + d), (x + w, y, z - d), (x - w, y, z - d)
    L, R = (x - r, y + tall, z), (x + r, y + tall, z)
    mid = (x, y, z)
    o.pane(M, [A, B, R, L] if r > .01 else [A, B, R], BLANK, mid)
    o.pane(M, [C, D, L, R] if r > .01 else [C, D, L], BLANK, mid)
    o.pane(M, [B, C, R], BLANK, mid)
    o.pane(M, [D, A, L], BLANK, mid)
    M.level([(A[0], A[2]), (B[0], B[2]), (C[0], C[2]), (D[0], D[2])], y, BLANK, up=False)


def _head(wide: float, foot: float, top: float, head: int, rise: float | None, n: int = 10) -> tuple[list, float]:
    """The outline of an opening, and the height its arch springs from."""
    q = o.arc(wide, foot, top, head, n)
    if head and rise is not None:  # the same curve, flatter or steeper
        usual = min(wide / 2 * (1 if head == 2 else 1.45), (top - foot) * .8)
        k = min(rise * wide / 2, (top - foot) * .95) / usual
        q = [(x, y if y < top - usual + 1e-6 and abs(x) > wide / 2 - 1e-6 and y <= foot + 1e-6 else top - (top - y) * k) for x, y in q]
        return q, top - usual * k
    return q, top - (min(wide / 2 * (1 if head == 2 else 1.45), (top - foot) * .8) if head else 0)


def _wall(M, p: dict) -> None:
    a, b = np.array(p["from"], float), np.array(p["to"], float)
    L, y0, H, t = float(np.hypot(*(b - a))), float(p.get("foot", 0)), float(p["tall"]), float(p.get("thick", .4)) / 2
    if L < .02:
        return
    d = (b - a) / L
    n = np.array([-d[1], d[0]])
    face, cuts = shapely.box(0, 0, L, H), []
    h = p.get("holes")
    if h:
        every = max(float(h.get("every", L)), h["wide"] * 1.02)
        many = max(int((L - h["wide"]) / every + 1e-6) + 1, 0) if h["wide"] < L else 0
        head, foot = dict(flat=0, round=2, pointed=3)[h.get("head", "flat")], float(h.get("foot", 0))
        if foot + h["tall"] < H:
            line, springs = _head(h["wide"], foot, foot + h["tall"], head, h.get("rise"), 10 if h["wide"] < 1.6 else 20)
            for i in range(min(many, TIMES)):
                u = L / 2 + (i - (many - 1) / 2) * every
                cuts.append([(u + x, y) for x, y in line])
    for c in cuts:
        face = face.difference(shapely.Polygon(c))
    put = lambda u, y, s: (a[0] + d[0] * u + n[0] * s, y0 + y, a[1] + d[1] * u + n[1] * s)
    _slab(M, face, put, t, -t)
    if not cuts or not (h.get("panes") or h.get("ring")):
        return
    # the outer face is the one that looks away from the thing's own middle; a wall through the middle looks to the front
    m = (a + b) / 2
    out = 1.0 if (float(m @ n) if abs(float(m @ n)) > .05 else n[1]) >= 0 else -1.0
    if r := h.get("ring"):
        wide, proud = float(r[0]), float(r[1])
        for c in cuts:
            q = shapely.Polygon(c)
            band = q.buffer(wide, join_style="mitre", mitre_limit=3).difference(q)
            low = 0.0 if h.get("sides") else springs - (.0 if head else wide)
            band = band.intersection(shapely.box(-1, max(low, foot if h.get("sides") else 0), L + 1, H + 20))
            _slab(M, band, put, out * (t + proud), out * (t - .01))
    if h.get("panes"):
        nx, ny = (int(v) for v in h["panes"])
        w = float(h.get("bar", .07))
        back = out * (t - float(h.get("set", t)))
        stuff, colour, stones = M.wear[BLANK]
        glass = (K.PANE, "#20272b", 2.4)
        bars = (K.METAL, h["bars"], 0) if h.get("bars") else (stuff, colour, 5.1 if stuff in STONES else stones)
        deep = min(.12, w * 1.2) if h.get("bars") else min(max(w * 1.3, .1), .3)
        for c in cuts:
            q = shapely.Polygon(c)
            M.wear = {BLANK: glass, TRIM: glass}
            for tri in triangles(q):
                o.pane(M, [put(x, y, back) for x, y in tri], BLANK, put(float(np.mean([v[0] for v in tri])), float(np.mean([v[1] for v in tri])), back - out))
            x0, z0, x1, z1 = q.bounds
            lines = [shapely.box(x0 + (x1 - x0) * i / nx - w / 2, z0, x0 + (x1 - x0) * i / nx + w / 2, z1) for i in range(1, nx)]
            lines += [shapely.box(x0, z0 + (z1 - z0) * i / ny - w / 2, x1, z0 + (z1 - z0) * i / ny + w / 2) for i in range(1, ny)]
            net = shapely.union_all([q.difference(q.buffer(-w * .8)), *[v.intersection(q) for v in lines]])
            M.wear = {BLANK: bars, TRIM: bars}
            _slab(M, net, put, back + out * deep, back)
        M.wear = {BLANK: (stuff, colour, stones), TRIM: (stuff, colour, stones)}


def _slab(M, face, put, t: float, back: float) -> None:
    """A flat shape with thickness, from `t` to `back` along the way the wall faces."""
    for g in getattr(face, "geoms", [face]):
        if g.geom_type != "Polygon" or g.area < 1e-5:
            continue
        for tri in triangles(g):
            for s, off in ((t, back), (back, t)):
                away = put(float(np.mean([q[0] for q in tri])), float(np.mean([q[1] for q in tri])), off)
                o.pane(M, [put(q[0], q[1], s) for q in tri], BLANK, away)
        for ring in (g.exterior, *g.interiors):  # its edges, and the cheeks of its openings
            q = np.array(ring.coords)
            for e, f in zip(q, q[1:]):
                m = (e + f) / 2
                k = np.array([-(f - e)[1], (f - e)[0]]) / max(np.hypot(*(f - e)), 1e-9) * 1e-3
                k = k if g.contains(shapely.Point(*(m + k))) else -k
                if np.hypot(*(f - e)) > 1e-4:
                    o.pane(M, [put(*e, t), put(*f, t), put(*f, back), put(*e, back)], BLANK, put(*(m + k), (t + back) / 2))


def _clock(M, at, wide: float, time) -> None:
    """A dial with a ring, twelve strokes and two hands, facing front."""
    (x, y, z), r = at, wide / 2
    turn = lambda k, q: [(x + a * math.cos(k) + b * math.sin(k), y - a * math.sin(k) + b * math.cos(k)) for a, b in q]
    disc = [(x + r * math.cos(k), y + r * math.sin(k)) for k in np.linspace(0, o.TAU, 41)[:-1]]
    put = lambda u, v, s: (u, v, z + s)
    _slab(M, shapely.Polygon(disc), put, .04, 0)
    M.wear = {BLANK: (K.METAL, "#17191a", 0), TRIM: (K.METAL, "#17191a", 0)}
    p = shapely.Point(x, y)
    _slab(M, p.buffer(r * 1.05).difference(p.buffer(r * .965)), put, .09, .0)
    _slab(M, p.buffer(r * .70).difference(p.buffer(r * .685)), put, .05, .03)
    for i in range(12):
        w = r * (.045 if i % 3 else .07)
        _slab(M, shapely.Polygon(turn(i * o.TAU / 12, [(-w, r * .72), (w, r * .72), (w, r * .92), (-w, r * .92)])), put, .055, .03)
    h, m = time
    for k, far, w in (((h % 12 + m / 60) / 12, .5, .055), (m / 60, .8, .035)):
        _slab(M, shapely.Polygon(turn(k * o.TAU, [(-r * w, -r * .16), (r * w, -r * .16), (r * w * .35, r * far), (-r * w * .35, r * far)])), put, .085, .06)


def _jet(M, a, b, tall: float, wide: float) -> None:
    """Water in the air: it leaves in one rope, breaks up at the top and falls as a loose one."""
    a, b = np.array(a, float), np.array(b, float)
    top = max(a[1], b[1]) + tall
    up, down = math.sqrt(top - a[1]), math.sqrt(top - b[1])
    n = 14
    P = []
    for k in np.linspace(0, 1, n + 1):  # by time, as a thing thrown goes
        s = k * (up + down) - up
        c = a + (b - a) * k
        P.append((c[0], top - s * s, c[2]))
    for i in range(n):
        k = (i + .5) / n
        M.bar(P[i], P[i + 1], wide * (1 + 2.6 * k), None, K.ROPE, BLANK)


def _part(p: dict) -> K.Kit:
    stuff = STUFF[p["of"]]
    look = (stuff, p["colour"], float(p.get("stones", STONES.get(stuff, 0))))
    M, s = K.Kit({BLANK: look, TRIM: look}), p["is"]
    at = [float(v) for v in p.get("at", (0, 0, 0))]
    own = (at[0], at[-1])
    if s == "block":
        w, h, d = (float(v) for v in p["size"])
        _drawn_in(M, [(own[0] + i * w / 2, own[1] + j * d / 2) for i, j in ((-1, -1), (1, -1), (1, 1), (-1, 1))], at[1], at[1] + h, float(p.get("top", 1)), own)
    elif s == "prism":
        c = shapely.Polygon(p["line"]).centroid
        own, y = (c.x, c.y), float(p.get("foot", 0))
        _drawn_in(M, p["line"], y, y + float(p["tall"]), float(p.get("top", 1)), own)
    elif s == "round":
        line = [(max(float(r), 0), float(y)) for r, y in p["line"]]
        far, n = max(r for r, _ in line), int(p.get("lobes", 0))
        turn = math.radians(float(p.get("sweep", 360)))
        sides = max(int(max(o.sides_for(far), 8 if far < 1 else 24) * turn / o.TAU), 4)
        sides = max(sides, min(n * 6, 384)) if n else sides
        if turn < 6.28:  # what a cut round shows of its inside
            line = line + line[::-1][1:] if len(line) > 1 and line[0] != line[-1] and line[0][0] != 0 else line
        elif line[-1][0] > 0:
            line = line + [(0, line[-1][1])]
        o.lathe(M, own, line, sides, BLANK, -math.pi / 2, turn, .6, n, float(p.get("deep", .06)) if n else 0)
    elif s == "dome":
        r, h, shape = float(p["wide"]) / 2, float(p["tall"]), p.get("shape", "round")
        line = o.onion_profile(r, at[1], h) if shape == "onion" else [(r * (1 - k) ** .62, at[1] + h * k) for k in np.linspace(0, 1, 12)] if shape == "pointed" else o.dome_profile(r, at[1], h, 12)
        o.lathe(M, own, line, o.sides_for(r) if r < 6 else 48, BLANK, sweep=o.TAU, crease=1.2)
    elif s == "column":
        o.column(M, own, at[1], at[1] + float(p["tall"]), float(p["wide"]) / 2, p.get("order", "doric"), fine=p.get("times", {}).get("n", 1) <= 24)
    elif s == "roof":
        _roof(M, at if len(at) == 3 else (0, 0, 0), [float(v) for v in p["size"]], float(p["tall"]), float(p.get("hip", 0)), float(p.get("eave", 0)))
    elif s == "wall":
        own = tuple((np.array(p["from"], float) + p["to"]) / 2)
        _wall(M, p)
    elif s == "clock":
        _clock(M, at if len(at) == 3 else (0, 0, 0), float(p["wide"]), p.get("time", (10, 10)))
    elif s == "jet":
        a, b = ([float(v) for v in p[k]] for k in ("from", "to"))
        own = ((a[0] + b[0]) / 2, (a[2] + b[2]) / 2)
        _jet(M, a, b, float(p["tall"]), float(p.get("wide", .05)))
    else:
        a, b = (np.array(p[k], float) for k in ("from", "to"))
        own = tuple(((a + b) / 2)[[0, 2]])
        M.bar(a, b, float(p["wide"]), float(p.get("deep", p["wide"])), SORTS[p.get("sort", "box")], BLANK)
    return moved(M, float(p["turn"]), about=own) if p.get("turn") else M


def make(parts: list[dict]) -> K.Kit:
    """All of a thing, in its own axes. One that is too much is not made to its end, only far enough to weigh too much."""
    out = K.Kit()
    for p in parts:
        one, t = _part(p), p.get("times")
        n = min(int(t["n"]), TIMES) if t else 1
        if weight(out) + n * weight(one) > PIECES:
            out.T += [(0, 0, 0)] * (PIECES + 1)
            return out
        if not t:
            out.join(one)
            continue
        turn = float(t.get("through", 360))
        each = turn / (n if abs(turn) == 360 else n - 1)
        for i in range(n):
            q = copy.deepcopy(one)
            out.join(moved(q, i * each, about=t["round"]) if "round" in t else moved(q, 0, [i * float(v) for v in t["step"]]))
    return out


# ------------------------------------------------------------------------------------------------ in a world

def said(w) -> list[dict]:
    return [t for t in w.data.get("touches") or [] if "thing" in t]


def _spot(w, t: dict) -> tuple[float, float]:
    x, z = w.frame.xz(*(float(v) for v in t["at"].split(",")))
    return float(x), float(z)


def instead(w) -> list[str]:
    """The keys of the houses that a thing stands in the place of: those it covers half of, or that it stands in the middle of."""
    out = []
    for t in said(w):
        try:
            if not t.get("instead"):
                continue
            x, z = _spot(w, t)
            M = moved(make(t["parts"]), float(t.get("turn", 0)), (x, 0, z))
        except (KeyError, TypeError, ValueError):
            continue  # `stand` says what is wrong with it
        hull = shapely.MultiPoint(_foot(M)).convex_hull.buffer(.5)
        for (p, *_), k in zip(w.data.get("footprints") or [], w.data.get("footprint_keys") or []):
            if p.intersects(hull) and (p.intersection(hull).area > .5 * p.area or p.contains(shapely.Point(x, z))):
                out.append(k)
    return out


def stand(w, out: K.Kit) -> list[str]:
    """Put every thing on its spot, among what carries the bridges. The names of those that stand."""
    from .earth import No
    names = []
    for t in said(w):
        try:
            x, z = _spot(w, t)
            if not w.grids[1].contains(x, z, 50):
                continue
            M = make(check(t["parts"]))
            out.join(moved(M, float(t.get("turn", 0)), (x, float(w.height(x, z)[0]), z)))
            names.append(str(t["thing"]))
        except (No, KeyError, TypeError, ValueError) as e:
            w.data.setdefault("touches_wrong", []).append(f"the thing {str(t.get('thing'))[:40]!r}: {e}")
    return names
