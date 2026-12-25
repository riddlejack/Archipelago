"""Bridges whose road opens like a pair of hands: leaves of riveted steel that turn on shafts in the piers at the banks and meet over the
middle of the river, as Chicago has them. bridges.py says where one lies and how high, spans.py lays its deck.

A leaf is a cantilever, so its steel is deep at the pier and shallow at the tip, and everything stops at the joint in the middle.
KNOWN says of a few which sort they are; any other gets plain girders, one leaf if it is short, and a house for whoever opens it.
"""

from __future__ import annotations

import math
import re

import numpy as np
import shapely

from . import kit as K
from . import ornament as o
from . import surface
from .buildings import ACCENT, BLANK, GLASS, IRON, LEVEL, PITCHED, SHEET, TRIM
from .greats import Place, _painted, _shade, _stars_and_stripes, block, ledge, loft, quad, wearing

RED = "#5f342d"  # Chicago's bridge paint, by its colour in the sun on eight photographs
LIMESTONE = (K.STONE, "#b3a995", .62)

# form: deck (trusses under the road), pony (beside it, higher than one's head at the piers), rail (beside it, no higher than the railing), girder (plates or boxes under
# it), double (a second road between trusses, `under` metres below), el (trains on top, `over` metres above the street). houses: beaux, lantern, box, modern
KNOWN: list[tuple[str, dict]] = [
    (r"dusable|michigan avenue", dict(form="double", under=5.15, houses="beaux", rail="ornate", flags=True, road=9.3, lanes=3)),
    (r"kupcinet|wabash", dict(form="deck", houses="lantern", rail="ornate", lamps=True)),
    (r"bataan|state street", dict(form="deck", houses="box", lamps=True)),
    (r"dearborn", dict(form="girder", houses="modern", lamps=True, lanes=3)),
    (r"clark street", dict(form="pony", houses="lantern", lamps=True, lanes=3, bike=1)),
    (r"suloway|la ?salle", dict(form="pony", houses="lantern", lamps=True)),
    (r"wells", dict(form="el", over=6.3, houses="lantern", lanes=2, bike=1)),
    (r"^(west )?lake street", dict(form="el", over=6.3, houses="box")),
    (r"franklin|orleans", dict(form="pony", houses="lantern", lamps=True)),
    (r"washington", dict(form="pony", houses="lantern", lamps=True)),
    (r"lyric|madison", dict(form="rail", houses="lantern", rail="ornate", lamps=True)),
    (r"monroe|adams", dict(form="rail", houses="lantern", lamps=True)),
    (r"jackson", dict(form="deck", houses="lantern", rail="ornate", lamps=True)),
    (r"van buren|harrison|roosevelt|congress|ida b", dict(form="deck", houses="modern", lamps=True)),
    (r"randolph", dict(form="girder", houses="modern", lamps=True)),
    (r"fahey|columbus", dict(form="girder", houses="modern", lamps=True)),
]
HOME = (41.6, 42.1, -87.95, -87.5)  # the names above are common ones: they count in Chicago only


def opens(tags: dict) -> bool:
    """Is it one of these, by what the map says?"""
    how = str(tags.get("bridge:movable") or "")
    return how in ("bascule", "drawbridge") or not how and (tags.get("class") == "movable" or tags.get("bridge") == "movable")


# ------------------------------------------------------------------------------------------------ in the world

def settle(w, B) -> None:
    """Once the decks have their heights: which sort each is, where its piers and houses stand, what runs where on it, and the bank cut back to the piers."""
    lat, lon = w.frame.lat, w.frame.lon
    here = HOME[0] < lat < HOME[1] and HOME[2] < lon < HOME[3]
    left = None
    for b in B:
        if b.kind != "bascule":
            continue
        name = (b.name or "").lower()
        known = next((f for rx, f in KNOWN if here and re.search(rx, name)), None)
        m = b.more
        m.update({k: v for k, v in (known or {}).items() if k != "road"})
        m.setdefault("form", "girder")
        m.setdefault("paint", RED if here else "#6f8078")
        m["leaves"] = 2 if b.length > 34 or known else 1
        _houses(w, b)
        _piers(b)
        b.half = np.where((b.s > m["faces"][0] - 1) & (b.s < m["faces"][1] + 1), np.median(b.half), b.half)  # the map's outline steps in round the houses, the steel does not
        _true(b)
        if m["form"] == "el" and m.get("seen"):
            _street_below(w, b)
        if m["form"] == "double":
            _lower_road(w, b)
        if b.road is not None and not b.rail:
            if left is None:
                from . import lanes
                left = lanes.traffic(w).left
            _across(b, known or {}, left)
        _cut(w, b)
    if some := [b.name or "one without a name" for b in B if b.kind == "bascule"]:
        w.note("bridges that open", "inferred", "photocopy", f"{', '.join(dict.fromkeys(some))[:160]}: leaves, trusses, houses and gates in the manner of each kind; how deep the steel is and where its joints lie is guessed")


def _houses(w, b) -> None:
    """The houses the map has at its corners: middle, axis, half length and half width."""
    out = []
    near = b.outline.buffer(9)
    for f in w.data["near"].get("building", []):
        if f.geom.geom_type not in ("Polygon", "MultiPolygon") or not 6 < f.geom.area < 90 or not f.geom.intersects(near):
            continue
        if not re.search(r"bridge ?(house|tender|keeper|master)", (f.name or "").lower()):
            continue
        q = np.asarray(shapely.oriented_envelope(f.geom).exterior.coords)[:4]
        e, g = q[1] - q[0], q[2] - q[1]
        c = q.mean(0)
        if any(np.hypot(*(c - p[0])) < 4 for p in out):
            continue
        out.append((c, e / max(np.hypot(*e), 1e-6), float(np.hypot(*e)) / 2, float(np.hypot(*g)) / 2))
    b.more["mapped_houses"] = out


def gone(w) -> list[str]:
    """The keys of the mapped houses that are built here with their bridge."""
    keep = [shapely.Point(*h[0]).buffer(1.5) for b in w.data.get("bridges") or [] for h in b.more.get("mapped_houses") or ()]
    return [k for (p, *_), k in zip(w.data.get("footprints") or [], w.data.get("footprint_keys") or []) if p.area < 90 and any(p.intersects(q) for q in keep)]


def _piers(b) -> None:
    """Between which places along it there is air under the steel."""
    L, ln = b.length, shapely.LineString(b.c)
    a, z = min(.08 * L, 6.0), L - min(.08 * L, 6.0)
    on = b.more.get("on")
    if on is not None and on.any() and b.s[on][-1] - b.s[on][0] > .45 * L:
        a, z = max(a, float(b.s[on][0])), min(z, float(b.s[on][-1]))
    at = [(ln.project(shapely.Point(*h[0])), max(h[2], h[3])) for h in b.more["mapped_houses"]]
    if (q := [s + r for s, r in at if s < .3 * L]):  # a house stands on its pier, whose face is a step beyond it
        a = max(q) + .5
    if (q := [s - r for s, r in at if s > .7 * L]):
        z = min(q) - .5
    b.more["faces"] = (float(np.clip(a, .6, .35 * L)), float(np.clip(z, .65 * L, L - .6)))


def _true(b) -> None:
    """Two stiff leaves lie in one easy curve, whatever trucks and trusses the laser took for deck."""
    a, z = b.more["faces"]
    on = (b.s >= a) & (b.s <= z)
    if on.sum() < 6:
        return
    x, y = b.s / b.length * 2 - 1, b.y
    keep = on.copy()
    for _ in range(4):
        fit = np.polyval(np.polyfit(x[keep], y[keep], 2), x)
        off = np.abs(y - fit)
        keep = on & (off < max(1.5 * float(np.median(off[on])), .08))
        if keep.sum() < 5:
            return
    k = np.clip(np.where(b.s < a, b.s / a, np.where(b.s > z, (b.length - b.s) / (b.length - z), 1)), 0, 1)
    ends = np.interp(b.s, [0, a, z, b.length], [y[0], np.interp(a, b.s, fit), np.interp(z, b.s, fit), y[-1]])
    b.y = np.where(k >= 1, fit, ends)


def _street_below(w, b) -> None:
    """The laser saw the trains' deck. The street lies as high as the ground beyond its ends."""
    top = b.y.copy()
    t0, t1 = b.c[0] - b.c[min(4, len(b.c) - 1)], b.c[-1] - b.c[-min(5, len(b.c))]
    ends = []
    for c, t in ((b.c[0], t0), (b.c[-1], t1)):
        t = t / max(np.hypot(*t), 1e-6)
        p = c + t * np.arange(1.0, 12.0)[:, None]
        ends.append(float(np.median(w.height(p[:, 0], p[:, 1]))))
    over = b.more["over"]
    lo, hi = b.more.get("water", -1e9) + 4.8, float(np.median(top)) - 5.2
    ends = [float(np.clip(q, lo, hi)) for q in ends]
    b.y = np.interp(b.s, [0, b.length], ends) + .35 * np.sin(np.pi * b.s / b.length)
    b.more["top"] = np.maximum(top, b.y + over - .6)


def _lower_road(w, b) -> None:
    """The road beneath is the map's too, and lies on no other bridge: it is no lane of the upper one."""
    box = b.outline.buffer(.8)
    low = []
    for f in w.data["near"].get("segment", []):
        if f.geom.geom_type == "LineString" and f.name and "lower" in f.name.lower() and f.geom.intersects(box) and f.geom.intersection(box).length > .5 * f.geom.length and f.props.get("class") in surface.CARRIAGE:
            f.props["below"] = True
            m = np.asarray(f.geom.segmentize(4).coords)[:, :2]
            i = np.argmin(((m[:, None] - b.c[None]) ** 2).sum(-1), 1)
            low.append((float(np.median(((m - b.c[i]) * b.n[i]).sum(1))), f.props["class"]))
    b.lines = [q for q in b.lines if not any(abs(q[0] - v) < .1 and q[2] == c for v, c in low)]


def _across(b, known, left) -> None:
    """The roadway in the middle and what shares it; the walks lie outside it, and outside the trusses."""
    half = float(np.median(b.half))
    r = known.get("road") or (b.road[1] - b.road[0]) / 2
    beside = .85 if b.more["form"] in ("pony", "rail", "el") else .1
    r = float(min(r, half - beside - 1.3)) if half > 4 else r
    b.road = (-r, r)
    ways = [q[3] for q in b.lines if q[2] in surface.CARRIAGE and q[4] > .3 * b.length]
    if not ways:
        return
    a, z, out = -r, r, []
    if (side := known.get("bike")) and len(set(ways)) == 1 and ways[0]:  # on the right of whoever drives there
        if side * ways[0] > 0:
            z -= 1.9
            out.append((z, r, 0.0, "cycle", (1, 0) if ways[0] > 0 else (0, 1)))
        else:
            a += 1.9
            out.append((-r, a, 0.0, "cycle", (1, 0) if ways[0] > 0 else (0, 1)))
    many = lambda wide: known.get("lanes") or int(np.clip(round(wide / 3.35), 1, 4))
    if len(set(ways)) == 1 and ways[0]:
        n = many(z - a)
        out.append((a, z, 0.0, "cars", (n, 0) if ways[0] > 0 else (0, n)))
    elif r > 2.5:
        n, m = many(r), (a + z) / 2
        out += [(a, m, 0.0, "cars", (n, 0) if left else (0, n)), (m, z, 0.0, "cars", (0, n) if left else (n, 0))]
    else:
        out.append((a, z, 0.0, "cars", (1, 1)))
    if half - r - beside > .7:
        out += [(-half + .3, -r - beside, 0.0, "foot", (1, 1)), (r + beside, half - .3, 0.0, "foot", (1, 1))]
    b.strips = sorted(tuple(round(v, 2) if isinstance(v, float) else v for v in q) for q in out)


def _cut(w, b) -> None:
    """A survey from the air closes the ground under a bridge up to its deck: between the piers there is only the quay."""
    if "water" not in b.more or not b.more["mapped_houses"]:
        return
    g = w.grids[0]
    a, z = b.more["faces"]
    if not g.contains(*b.at(b.length / 2), 20):
        return
    s = np.linspace(a + .3, z - .3, 40)
    h = b.wide(s) + .9
    m = surface.rasterize([(shapely.Polygon(np.vstack([_out(b, s, h), _out(b, s, -h)[::-1]])).buffer(0), 1)], g) > 0
    G = w.ground[0]
    G[m] = np.minimum(G[m], b.more["water"] + 1.9)


def _out(b, s, v):
    """Places at stations s, each v of its own to the right."""
    o0, o1 = b.at(s, 0.0), b.at(s, 1.0)
    return o0 + (o1 - o0) * np.asarray(v)[:, None]


# ------------------------------------------------------------------------------------------------ steel

class Leaf:
    """One leaf: stations from its pier to its tip, and u, 1 at the pier and 0 at the tip."""

    def __init__(self, b, heel: float, tip: float, panel: float):
        n = max(3, round(abs(tip - heel) / panel))
        self.b, self.heel, self.tip = b, heel, tip
        self.s = np.linspace(heel, tip, n + 1)
        self.u = np.linspace(1, 0, n + 1)

    def p(self, s, v, h):
        c = self.b.at(s, v)
        return np.array([float(c[0]), float(self.b.deck(s)) + float(h), float(c[1])])


def _gusset(M, at, ends, reach, n, thick, kind=ACCENT):
    """The plate that ties the bars meeting at a point: as far out along each as it needs rivets."""
    at = np.asarray(at, float)
    e = [np.asarray(q, float) - at for q in ends]
    e = [q / np.linalg.norm(q) for q in e if np.linalg.norm(q) > 1e-6]
    if len(e) < 2:
        return
    x = np.cross((0, 1.0, 0), n)  # along the truss, level
    flat = [(float(q @ x) * reach, float(q[1]) * reach) for q in e]
    side = [(a - b_ * .3 * s, b_ + a * .3 * s) for a, b_ in flat for s in (1, -1)]  # as broad there as the bar is
    hull = shapely.MultiPoint(side + [(0.0, 0.0)]).convex_hull
    if hull.geom_type != "Polygon":
        return
    pts = [at + x * a + np.array([0, h, 0]) for a, h in np.asarray(hull.exterior.coords)[:-1]]
    for sg in (1, -1):
        quad(M, [q + n * (sg * thick) for q in pts], n * sg, kind)


def _truss(M, leaf: Leaf, v, top, low, w: float, plates=True, web=K.LACED):
    """A cantilever's truss at one offset: posts, and diagonals that hang from the top nearer the pier. Where it is too shallow for bars it is one plate."""
    s, T, B = leaf.s, top, low
    P = [leaf.p(q, v, t) for q, t in zip(s, T)]
    Q = [leaf.p(q, v, t) for q, t in zip(s, B)]
    c = leaf.b.at(leaf.heel, v + .5) - leaf.b.at(leaf.heel, v - .5)
    n = np.array([c[0], 0.0, c[1]]) / max(np.hypot(*c), 1e-6)
    for i in range(len(s) - 1):
        deep = (T[i] - B[i] + T[i + 1] - B[i + 1]) / 2
        M.bar(P[i], P[i + 1], w * 1.15, w * 1.2, K.BOX)
        M.bar(Q[i], Q[i + 1], w * 1.15, w * 1.3, K.BOX)
        if deep < 1.7:
            quad_ = [Q[i], Q[i + 1], P[i + 1], P[i]]
            for sg in (1, -1):
                quad(M, [q + n * (sg * w * .28) for q in quad_], n * sg, ACCENT)
        else:
            M.bar(P[i], Q[i + 1], w * .72, w * .8, web)
    for i in range(len(s)):
        if T[i] - B[i] > .7:
            M.bar(Q[i], P[i], w * .8, w * (.95 if i else 1.8), K.BOX if i in (0, len(s) - 1) else web)
        if plates and T[i] - B[i] > 1.7:
            r = min(w * 2.7, .42 * (T[i] - B[i]))
            _gusset(M, P[i], [q for q in ([P[i - 1]] if i else []) + ([P[i + 1], Q[i + 1]] if i < len(s) - 1 else []) + [Q[i]]], r, n, w * .60)
            _gusset(M, Q[i], [q for q in ([Q[i - 1], P[i - 1]] if i else []) + ([Q[i + 1]] if i < len(s) - 1 else []) + [P[i]]], r, n, w * .60)


def _plate(M, leaf: Leaf, v, top, low, wide: float, kind=ACCENT):
    """A girder of plates at one offset: its two sides, its sole, and stiffeners down it."""
    P = [[leaf.p(q, v + e * wide / 2, t) for q, t in zip(leaf.s, top)] for e in (-1, 1)]
    Q = [[leaf.p(q, v + e * wide / 2, t) for q, t in zip(leaf.s, low)] for e in (-1, 1)]
    for i in range(len(leaf.s) - 1):
        for e in (0, 1):
            n = P[1][i] - P[0][i]
            quad(M, [Q[e][i], Q[e][i + 1], P[e][i + 1], P[e][i]], n * (1 if e else -1), kind)
        quad(M, [Q[0][i], Q[1][i], Q[1][i + 1], Q[0][i + 1]], (0, -1, 0), kind)
        M.bar(Q[0][i] + (0, .04, 0), Q[0][i + 1] + (0, .04, 0), .1, .08)
        M.bar(Q[1][i] + (0, .04, 0), Q[1][i + 1] + (0, .04, 0), .1, .08)
    for i in range(len(leaf.s)):
        for e in (0, 1):
            M.bar(Q[e][i], P[e][i], .14, .05, K.BAR)
    quad(M, [Q[0][-1], Q[1][-1], P[1][-1], P[0][-1]], P[0][-1] - P[0][-2], kind)


def _floor(M, leaf: Leaf, planes, half, sole=-.17, beam=1.05, stringers=1.75, dark="#3b2b28"):
    """What carries the roadway: beams from truss to truss at every post, stringers over them, brackets out under the walks; and the grating seen from below."""
    b, s = leaf.b, leaf.s
    out = max(planes)
    lo, hi = min(leaf.heel, leaf.tip), max(leaf.heel, leaf.tip)
    from . import spans as S
    q = np.unique(np.r_[lo, S._stations(b)[(S._stations(b) > lo) & (S._stations(b) < hi)], hi])
    with wearing(M, SHEET=(K.METAL, dark, 0)):
        S.lie(M, b, q, lambda k: -b.wide(k) + .1, lambda k: b.wide(k) - .1, sole, SHEET, up=False)
    for i, k in enumerate(s):
        M.bar(leaf.p(k, -out, sole - .08 - beam / 2), leaf.p(k, out, sole - .08 - beam / 2), .34, beam, K.ROLLED, up=(0, 1, 0))
        if half - out > .5:
            for e in (1, -1):
                M.bar(leaf.p(k, e * out, sole - .42), leaf.p(k, e * (half - .12), sole - .16), .26, .4, K.ROLLED, up=(0, 1, 0))
                M.bar(leaf.p(k, e * out, sole - .1 - beam), leaf.p(k, e * (out + (half - out) * .72), sole - .3), .2, .24, K.BOX)
    n = max(2, round(2 * out / stringers))
    for v in np.linspace(-out, out, n + 1)[1:-1]:
        for i in range(0, len(s) - 1, 2):
            j = min(i + 2, len(s) - 1)
            M.bar(leaf.p(s[i], v, sole - .22), leaf.p(s[j], v, sole - .22), .16, .4, K.ROLLED)


def _sway(M, leaf: Leaf, planes, low, w=.26):
    """Laced bars that cross between the lower chords, and a strut at each post."""
    e = max(planes)
    for i in range(len(leaf.s)):
        M.bar(leaf.p(leaf.s[i], -e, low[i]), leaf.p(leaf.s[i], e, low[i]), w, w, K.OPEN, up=(0, 1, 0))
        if i < len(leaf.s) - 1:
            m = leaf.p(leaf.s[i + 1], 0, low[i + 1])
            for v in (-e, e):
                M.bar(leaf.p(leaf.s[i], v, low[i]), m, w * .9, w * .8, K.OPEN, up=(0, 1, 0))


def _rail(M, leaf: Leaf, v, style: str, base=.15, post=3.0, high=1.12):
    """A steel railing along one edge of a leaf."""
    b = leaf.b
    n = max(1, round(abs(leaf.tip - leaf.heel) / post))
    s = np.linspace(leaf.heel, leaf.tip, n + 1)
    P = lambda q, h: leaf.p(q, v(q) if callable(v) else v, base + h)
    for i, q in enumerate(s):
        great = style == "ornate"
        M.bar(P(q, -.1), P(q, high + (.14 if great else .02)), .17 if great else .09, .17 if great else .09, K.BAR)
        if great:
            M.bar(P(q, high + .14), P(q, high + .2), .24, .24, K.BAR)
        if i == n:
            break
        k = s[i + 1]
        M.bar(P(q, high), P(k, high), .13, .08, K.BAR)
        M.bar(P(q, .12), P(k, .12), .07, .06, K.BAR)
        if great:
            M.bar(P(q, .90), P(k, .90), .05, .28, K.PIERCED)
            M.bar(P(q, .73), P(k, .73), .06, .05, K.BAR)
            M.bar(P(q, .43), P(k, .43), .02, .58, K.RAIL, size=.12)
        else:
            M.bar(P(q, .62), P(k, .62), .02, .96, K.RAIL, size=.14)


# ------------------------------------------------------------------------------------------------ stone

def _spot(c, d, y) -> Place:
    q = Place.__new__(Place)
    q.d, q.c, q.y = np.asarray(d, float), np.asarray(c, float), float(y)
    q.n = np.array([-q.d[1], q.d[0]])
    return q


def _box(a, v, cut=0.0):
    """A rectangle, half sizes a and v, its corners cut off by `cut`."""
    if cut <= 0:
        return [(-a, -v), (a, -v), (a, v), (-a, v)]
    return [(-a + cut, -v), (a - cut, -v), (a, -v + cut), (a, v - cut), (a - cut, v), (-a + cut, v), (-a, v - cut), (-a, -v + cut)]


def _panes(M, at, a, v, y0, y1, many, share=.62, proud=.03, kind=GLASS, flat=1.0):
    """A row of windows on each side of a box, just clear of its wall. `flat`: how much of a side they keep to, where its corners are cut off."""
    for (l, r), turn in (((a, v), 0), ((v, a), 1)):
        for e in (1, -1):
            for i in range(many):
                m = ((i + .5) / many * 2 - 1) * l * flat * .86
                h = l * flat * .86 / many * share
                q = [(m - h, y0), (m + h, y0), (m + h, y1), (m - h, y1)]
                pts = [at(x, e * (r + proud), y) if not turn else at(e * (r + proud), x, y) for x, y in q]
                w = at.n if not turn else at.d
                quad(M, pts, (w[0] * e, 0, w[1] * e), kind)


def _beaux(M, at, a, v, foot):
    """Michigan Avenue's: a pylon of limestone that leans in a little, a carved panel on its face, three small windows under a heavy cornice, an attic and an urn."""
    A = lambda g: _box(a + g, v + g)
    loft(M, at, A(.45), foot, A(.30), -1.0, BLANK)
    ledge(M, at, A(.30), -1.0, -.35, .28)
    loft(M, at, A(.30), -.35, A(.26), 1.5, BLANK, top=TRIM)
    ledge(M, at, A(.10), 1.5, 1.85, .22)
    loft(M, at, A(.06), 1.5, A(-.22), 7.55, BLANK)
    for (l, r), turn in (((a, v), 0), ((v, a), 1)):  # a panel in low relief: the figures themselves are left plain
        for e in (1, -1):
            for (x0, x1, y0, y1, out) in ((-.62, .62, 2.0, 5.95, .13), (-.44, .44, 2.3, 5.5, .27), (-.25, .3, 2.6, 5.75, .40)):
                q = sorted((e * (r - .35), e * (r + out - .10)))
                block(M, at, *((x0 * l, x1 * l, *q) if not turn else (*q, x0 * l, x1 * l)), y0, y1, TRIM, foot=True)
    _panes(M, at, a - .2, v - .2, 6.35, 7.2, 3, .5, .06)
    ledge(M, at, A(-.22), 7.45, 8.25, .62)
    loft(M, at, A(-.30), 8.2, A(-.38), 9.55, BLANK)
    ledge(M, at, A(-.38), 9.45, 9.8, .2)
    loft(M, at, A(-.45), 9.7, A(-1.35), 10.3, TRIM, top=TRIM)
    o.lathe(M, at.spot, [(.55, at.y + 10.3), (.42, at.y + 10.5), (.78, at.y + 11.0), (.80, at.y + 11.35), (.45, at.y + 11.7), (.28, at.y + 11.85), (.0, at.y + 12.1)], 12, TRIM)


def _lantern(M, at, a, v, foot):
    """The river's usual one: a shaft with its corners cut off, an eight-sided room of windows, and a low dome of metal."""
    r = min(a, v)
    cut = r * .5
    A = lambda g: _box(r + g, r + g, cut + g * .4)
    loft(M, at, A(.30), foot, A(.22), -.7, BLANK)
    ledge(M, at, A(.22), -.7, -.25, .2)
    loft(M, at, A(.10), -.3, A(.0), 3.6, BLANK)
    _panes(M, at, r, r, .9, 1.9, 1, .28, .08, flat=.62)  # (the wall leans: seven centimetres out at their foot)
    ledge(M, at, A(.0), 3.5, 4.05, .38)
    k = r - .12
    ring = [(k * 1.02 * math.cos(t), k * 1.02 * math.sin(t)) for t in (np.arange(8) + .5) * math.pi / 4]
    grow = lambda g: [(x * g, y * g) for x, y in ring]
    loft(M, at, grow(1), 4.0, grow(1), 4.65, BLANK)
    loft(M, at, grow(.93), 4.6, grow(.93), 6.15, GLASS)
    for i, (x, y) in enumerate(ring):  # piers at the corners, a thinner bar between
        M.bar(at(x * .97, y * .97, 4.6), at(x * .97, y * .97, 6.2), .34, .34, K.BAR, TRIM, up=(at.d[0], 0, at.d[1]))
        x1, y1 = ring[(i + 1) % 8]
        M.bar(at((x + x1) / 2 * .95, (y + y1) / 2 * .95, 4.6), at((x + x1) / 2 * .95, (y + y1) / 2 * .95, 6.2), .09, .09, K.BAR, SHEET)
    ledge(M, at, grow(.99), 6.1, 6.5, .34)
    R = k * 1.12
    o.lathe(M, at.spot, [(R * m, at.y + 6.5 + h) for m, h in ((1, 0), (.95, .3), (.80, .72), (.56, 1.06), (.30, 1.26), (.16, 1.34), (.15, 1.55), (.0, 1.72))], 16, SHEET)


def _slate(M, at, a, v, foot):
    """A plainer one of the thirties: a square stone box with a band of windows and a low hipped roof."""
    A = lambda g: _box(a + g, v + g)
    loft(M, at, A(.28), foot, A(.18), -.6, BLANK)
    ledge(M, at, A(.18), -.6, -.2, .18)
    loft(M, at, A(.05), -.25, A(.0), 5.3, BLANK)
    for h in (2.6, 4.55):
        ledge(M, at, A(.01), h, h + .22, .09)
    _panes(M, at, a, v, 2.95, 4.4, 3, .7)
    _panes(M, at, a, v, .7, 1.7, 1, .3, .06, flat=.8)
    ledge(M, at, A(.0), 5.2, 5.6, .28)
    loft(M, at, A(.26), 5.6, A(-min(a, v) + .25), 6.9, PITCHED, top=PITCHED)


def _modern(M, at, a, v, foot):
    """Of the sixties and after: smooth concrete, glass all round under a flat lid."""
    A = lambda g: _box(a + g, v + g)
    with wearing(M, BLANK=(K.CONCRETE, "#a39d92", 0), TRIM=(K.CONCRETE, "#b1aba0", 0)):
        loft(M, at, A(.0), foot, A(.0), 1.6, BLANK)
        loft(M, at, A(.0), 1.6, A(.35), 2.4, BLANK, top=TRIM)
        loft(M, at, A(.22), 2.4, A(.38), 4.4, GLASS)
        for e in (1, -1):
            for f in (1, -1):
                M.bar(at(e * (a + .26), f * (v + .26), 2.4), at(e * (a + .4), f * (v + .4), 4.4), .16, .16, K.BAR, IRON)
        loft(M, at, A(.75), 4.4, A(.75), 4.95, TRIM, top=TRIM, foot=TRIM)


HOUSES = {"beaux": _beaux, "lantern": _lantern, "box": _slate, "modern": _modern}


def _stand_houses(M, b, a, z, form) -> None:
    half = float(np.median(b.half))
    at = list(b.more.get("mapped_houses") or [])
    if not at and b.length > 42 and b.road is not None:  # one for each leaf, across from each other
        for s, e in ((max(a - 2.6, 1.8), -1), (min(z + 2.6, b.length - 1.8), 1)):
            t = b.at(min(s + .5, b.length)) - b.at(max(s - .5, 0))
            at.append((b.at(s, e * (float(b.wide(s)) + 2.3)), t / np.hypot(*t), 1.9, 1.9))
    style = HOUSES[b.more.get("houses") or "modern"]
    ln = shapely.LineString(b.c)
    for c, d, l, h in at:
        s = ln.project(shapely.Point(*c))
        v = float((np.asarray(c) - b.at(s)) @ (b.at(s, 1.0) - b.at(s)))
        spot = _spot(c, d, float(b.deck(s)))
        k = b.s[(b.s > s - 8) & (b.s < s + 8)]
        foot = float(np.min(b.ground(k))) - spot.y - 2.6 if len(k) else -4.0
        if "water" in b.more:
            foot = min(foot, b.more["water"] - spot.y - 2.2)
        # the pier goes out to it
        way = 1 if v > 0 else -1
        reach = max(abs(float(spot.d @ (b.at(s, 1.0) - b.at(s)))) * l, abs(float(spot.n @ (b.at(s, 1.0) - b.at(s)))) * h)
        long = max(l, h) + .4
        # (from where the deck is narrowest there: the map's outline steps in round some of them)
        k = b.s[(b.s < s + long) if s < b.length / 2 else (b.s > s - long)]
        inner = min([half - .6, *(b.wide(k) - .3)])
        if abs(v) - reach > inner:
            for y0, y1, kind, top in ((foot, -.02, BLANK, False), (-.1, .0, LEVEL, True)):
                block(M, Place(b, s), -min(long, s), min(long, b.length - s), *sorted((way * inner, way * (abs(v) - reach + .3))), y0, y1, kind, top=top)
        # and the walk comes round the house from the street, over whatever lies under the street
        land = (-s, -min(long, s) + .1) if s < b.length / 2 else (min(long, b.length - s) - .1, b.length - s)
        if land[1] - land[0] > .5:
            for y0, y1, kind, top in ((foot, -.02, BLANK, False), (-.1, .0, LEVEL, True)):
                block(M, Place(b, s), *land, *sorted((way * inner, way * (abs(v) + reach))), y0, y1, kind, top=top)
        style(M, spot, max(min(l, 4.2), 1.5), max(min(h, 4.2), 1.5), foot)
        # its door, on the walk
        way = b.at(s) - np.asarray(c)
        e, f = float(way @ spot.d), float(way @ spot.n)
        n = (spot.d * np.sign(e), l, spot.n, 1) if abs(e) > abs(f) else (spot.n * np.sign(f), h, spot.d, 0)
        m = np.asarray(c) + n[0] * (n[1] + .34)
        quad(M, [(m[0] + n[2][0] * x, spot.y + y, m[1] + n[2][1] * x) for x, y in ((-.5, .1), (.5, .1), (.5, 2.2), (-.5, 2.2))], (n[0][0], 0, n[0][1]), IRON)


def _gates(M, b, r, left=False) -> None:
    """Before each leaf, on the right of whoever comes: a boom stood on end, two red lamps and a bell."""
    for s, way in ((min(1.4, .05 * b.length), 1), (b.length - min(1.4, .05 * b.length), -1)):
        for side in (1, -1):
            v = side * (r + .5)
            at = Place(b, s, v)
            with _painted(M, "#4c5250"):
                block(M, at, -.24, .24, -.22, .22, 0, 1.15, ACCENT)
                M.bar(at(.36 * way, 0, 0), at(.36 * way, 0, 3.4), .11, sort=K.ROD)
                M.bar(at(.36 * way, 0, 3.4), at(.36 * way, 0, 3.62), .3, sort=K.ROD)  # the bell
            long = min(r * .95, 7.0)
            for i in range(int(long / .6)):
                with _painted(M, "#a3322a" if i % 2 else "#d9d6cd"):
                    M.bar(at(0, side * -.1, 1.15 + i * .6), at(0, side * -.1, 1.75 + i * .6), .11, .07, K.BAR)
            with _painted(M, "#6b1612"):
                for x in (-.3, .3):
                    M.bar(at(.36 * way - .06 * way, x, 2.75), at(.36 * way - .16 * way, x, 2.75), .24, sort=K.ROD)


def _lamp(M, leaf, s, v, side) -> None:
    with _painted(M, _shade(M.wear[ACCENT][1], .82)):
        M.bar(leaf.p(s, v, .1), leaf.p(s, v, 1.2), .24, sort=K.ROD)
        M.bar(leaf.p(s, v, 1.2), leaf.p(s, v, 7.6), .13, sort=K.ROD)
        for e in (1, -1):
            M.bar(leaf.p(s, v, 7.3), leaf.p(s, v + e * 1.5, 7.75), .07, sort=K.ROD)
            M.bar(leaf.p(s, v + e * 1.35, 7.72), leaf.p(s, v + e * 1.95, 7.80), .26, .16, K.BAR)


def _city_flag(M, at, y) -> None:
    """Chicago's own: two pale blue bars on white, four red stars between, far enough off to be spots."""
    M.bar(at(0, 0, y), at(0, 0, y + 9.5), .16, sort=K.ROD)
    X = [(0, 0), (1.1, .16), (2.2, .02), (3.3, .22), (3.8, .16)]
    for (a, u), (c, v) in zip(X, X[1:]):
        for y0, y1, hue in ((0, .38, "#d8d4cc"), (.38, .74, "#7fa9c4"), (.74, 1.56, "#d8d4cc"), (1.56, 1.92, "#7fa9c4"), (1.92, 2.3, "#d8d4cc")):
            with wearing(M, TRIM=(K.METAL, hue, 0)):
                for sg in (1, -1):
                    quad(M, [at(a, u + sg * .01, y + 9.3 - y0 - .05 * a), at(c, v + sg * .01, y + 9.3 - y0 - .05 * c), at(c, v + sg * .01, y + 9.3 - y1 - .05 * c), at(a, u + sg * .01, y + 9.3 - y1 - .05 * a)], (at.n[0] * sg, 0, at.n[1] * sg), TRIM)
        with wearing(M, TRIM=(K.METAL, "#a5232c", 0)):
            m, w = (a + c) / 2, (u + v) / 2
            for sg in (1, -1):
                quad(M, [at(m + .24 * math.cos(t), w + sg * .025, y + 9.3 - 1.15 - .05 * m + .24 * math.sin(t)) for t in np.arange(6) * math.pi / 3], (at.n[0] * sg, 0, at.n[1] * sg), TRIM)


# ------------------------------------------------------------------------------------------------ the whole

def bascule(M, b, where, rng):
    """The piers, the leaves and the houses."""
    from . import spans as S
    if b.rail:
        return S.truss(M, b, where, rng)
    if "faces" not in b.more or len(b.more["faces"]) != 2:
        b.more.setdefault("mapped_houses", [])
        _piers(b)
    b.more.setdefault("form", "girder")
    a, z = b.more["faces"]
    L, half, form = b.length, float(np.median(b.half)), b.more["form"]
    r = (b.road[1] - b.road[0]) / 2 if b.road else half - .4
    if half < 3.2 or z - a < 14:
        form = "girder"
    stone = LIMESTONE if (b.more.get("houses") or "modern") != "modern" else (K.CONCRETE, "#a39d92", 0)
    M.wear |= {BLANK: stone, TRIM: (stone[0], "#bfb6a3" if stone is LIMESTONE else "#b1aba0", stone[2]), SHEET: (K.METAL, "#4f5a55", 0), PITCHED: (K.SLATE, "#565b5e", 0), ACCENT: (K.PLATE, b.more.get("paint", RED), 0)}
    under = float(b.deck((a + z) / 2)) - (b.more["water"] if "water" in b.more else float(np.median(b.ground(np.linspace(a, z, 9)))))
    S._banks(M, b, a, z, .3, v=.05)
    mid = (a + z) / 2
    tips = [(a, mid - .06), (z, mid + .06)] if b.more.get("leaves", 2) == 2 else [(a, z - .1)]
    span = abs(tips[0][1] - tips[0][0])
    leaves = [Leaf(b, p, q, 5.6 if span > 20 else 3.6) for p, q in tips]
    thin = float(np.clip(span / 28, .5, 1.35))
    deep = float(np.clip(min(.66 * under, span / 5.2), thin + .3, 6.6))
    lower = under - 1.2  # nothing goes nearer the water than that
    w = float(np.clip(span / 75, .22, .5))
    for leaf in leaves:
        u = leaf.u
        low = -(thin + .5 + (min(deep, lower) - thin - .5) * u ** 1.75)
        flat = np.full(len(u), -.55)
        if form == "deck":
            e = half - min(2.1, .2 * half)
            planes = [-e, e] if half < 9 else [-e, -e / 3, e / 3, e]
            for v in planes:
                _truss(M, leaf, v, flat, low, w if abs(v) == e else w * .85, plates=abs(v) == e)
            _floor(M, leaf, planes, half)
            _sway(M, leaf, planes, low)
        elif form in ("pony", "rail"):
            e = r + .47
            rise = 1.15 + (min(3.9, .11 * span + .6) - 1.15) * u ** 1.25 if form == "pony" else np.full(len(u), 1.2)
            low = low * (.82 if form == "pony" else 1)
            for v in (-e, e):
                _truss(M, leaf, v, rise, low, w)
            _floor(M, leaf, [-e, e], half)
            _sway(M, leaf, [-e, e], low)
        elif form == "double":
            _double(M, leaf, r, half, w, lower)
        elif form == "el":
            _el(M, leaf, r, half, w, low * .62)
        else:
            many = max(2, round(2 * half / 5.5))
            planes = [float(v) for v in np.linspace(-1, 1, many) * (half - min(1.6, .25 * half))]
            low = -(thin + .1 + (min(deep * .72, lower) - thin - .1) * u ** 1.9)
            for v in planes:
                _plate(M, leaf, v, np.full(len(u), -.2), low, .55 if half > 5 else .3)
            _floor(M, leaf, planes, half, beam=min(.8, thin * .9))
        # the edge of the walk, its railing, and lamps
        S.beam(M, b, np.sort(leaf.s), lambda k: b.wide(k) - .22, lambda k: b.wide(k) + .02, -.5, .16, ACCENT)
        S.beam(M, b, np.sort(leaf.s), lambda k: -b.wide(k) - .02, lambda k: -b.wide(k) + .22, -.5, .16, ACCENT)
        style = b.more.get("rail") or "bars"
        for side in (1, -1):
            _rail(M, leaf, lambda q, side=side: side * (float(b.wide(q)) - .12), style)
            if form == "double":  # a round moulding runs under the railing
                for i in range(len(leaf.s) - 1):
                    M.bar(*(leaf.p(k, side * (float(b.wide(k)) - .06), -.36) for k in leaf.s[i:i + 2]), .62, sort=K.ROD)
            if b.more.get("lamps") and b.road is not None:
                v = r + (.47 if form in ("pony", "rail") else .35)
                for f in (.12, .5, .88):
                    _lamp(M, leaf, leaf.heel + (leaf.tip - leaf.heel) * f, side * v, side)
        if b.more.get("flags"):
            for side in (1, -1):
                for i, f in enumerate((.12, .35, .58, .81)):
                    at = Place(b, leaf.heel + (leaf.tip - leaf.heel) * f, side * (half - .3))
                    (_stars_and_stripes if (i + (side > 0)) % 2 else _city_flag)(M, at, .2)
    _ends(M, b, a, z, half, r, form, min(deep, lower), tips)
    # on the piers the railing goes on, in stone between posts
    high = b.y - np.asarray(b.low) > 1.2  # and only where one could fall: people come onto it from the sides before that
    p0 = max([float(b.s[i]) for i in np.flatnonzero(~high & (b.s < a))] + [.05])
    q1 = min([float(b.s[i]) for i in np.flatnonzero(~high & (b.s > z))] + [L - .05])
    ln = shapely.LineString(b.c)
    for h in b.more.get("mapped_houses") or ():
        s, l = ln.project(shapely.Point(*h[0])), max(h[2], h[3])
        p0, q1 = (max(p0, s + l), q1) if s < L / 2 else (p0, min(q1, s - l))
    for p, q in ((p0, a), (z, q1)):
        if q - p > 1.2 and b.road is not None:
            s = np.array([p, q])
            for side in (1, -1):
                f = lambda k, d: side * (b.wide(k) - d)
                v = sorted((.03, .33))
                S.beam(M, b, s, *((lambda k: f(k, v[1]), lambda k: f(k, v[0])) if side > 0 else (lambda k: f(k, v[0]), lambda k: f(k, v[1]))), -.3, 1.0, BLANK, top=False)
                S.beam(M, b, s, *((lambda k: f(k, v[1] + .06), lambda k: f(k, v[0] - .06)) if side > 0 else (lambda k: f(k, v[0] - .06), lambda k: f(k, v[1] + .06))), 1.0, 1.18, TRIM)
    if L > 24:
        _stand_houses(M, b, a, z, form)
        if b.road is not None and r > 2.4:
            _gates(M, b, r)


def _ends(M, b, a, z, half, r, form, deep, tips) -> None:
    """Where a leaf goes into its pier it is dark; steel combs lie across the road at every joint."""
    with wearing(M, IRON=(K.METAL, "#191614", 0)):
        for s, way in ((a, 1), (z, -1)):
            at = Place(b, s)
            h = deep + .3 if form != "double" else b.more["under"] - .45
            quad(M, [at(way * .05, v, y) for v, y in ((-half + .9, -h), (half - .9, -h), (half - .9, -.35), (-half + .9, -.35))], (at.d[0] * way, 0, at.d[1] * way), IRON)
    with wearing(M, IRON=(K.METAL, "#4a4644", 0)):
        for s in {a, z, (tips[0][1] + tips[-1][1]) / 2}:
            at = Place(b, s)
            wide = .32 if s in (a, z) else .24
            for v0, v1, h in ((-r, r, .02), (-half + .3, -r - .02, .165), (r + .02, half - .3, .165)):
                if v1 - v0 > .4:
                    block(M, at, -wide / 2, wide / 2, v0, v1, h - .1, h, IRON)


def _double(M, leaf, r, half, w, lower) -> None:
    """Two roads with the trusses between them, and walks outside the trusses on both."""
    from . import spans as S
    b, u = leaf.b, leaf.u
    drop = float(b.more["under"])
    e = r + .55
    top, foot = np.full(len(u), -.62), np.full(len(u), -drop + .1)
    for v in (-e, e):
        _truss(M, leaf, v, top, foot, w * 1.15)
    _floor(M, leaf, [-e, e], half, beam=.75)
    s = np.sort(leaf.s)
    road = (K.CONCRETE, "#77736c", 0)
    with wearing(M, LEVEL=road, TRIM=(K.CONCRETE, "#96918a", 0)):
        S.lie(M, b, s, -e + .4, e - .4, -drop, LEVEL)
        for v0, v1 in ((-half + .5, -e - .4), (e + .4, half - .5)):
            S.lie(M, b, s, v0, v1, -drop + .15, TRIM)
    # beneath the lower road a second, shallow tier of girders arches to the pier
    low = -drop - .55 - .35 - (min(2.7, lower - drop - .9) - .35) * u ** 1.8
    for v in (-e, -e / 3, e / 3, e):
        _truss(M, leaf, v, np.full(len(u), -drop - .45), low, w * .9, plates=abs(v) == e)
    with wearing(M, SHEET=(K.METAL, "#3b2b28", 0)):
        S.lie(M, b, s, -half + .5, half - .5, -drop - .12, SHEET, up=False)
    for q in leaf.s:
        M.bar(leaf.p(q, -half + .55, -drop - .55), leaf.p(q, half - .55, -drop - .55), .34, .8, K.ROLLED, up=(0, 1, 0))
    for v in np.linspace(-e, e, 11)[1:-1]:
        M.bar(leaf.p(leaf.heel, v, -drop - .34), leaf.p(leaf.tip, v, -drop - .34), .16, .4, K.ROLLED)
    _sway(M, leaf, [-e, e], low)
    for side in (1, -1):
        M.bar(leaf.p(leaf.heel, side * (half - .42), -drop - .14), leaf.p(leaf.tip, side * (half - .42), -drop - .14), .16, .62, K.BOX)
        _rail(M, leaf, side * (half - .45), "bars", base=-drop + .15, post=2.8)
        _rail(M, leaf, side * (e + .5), "bars", base=-drop + .15, post=2.8)


def _el(M, leaf, r, half, w, low) -> None:
    """A street with the trains overhead: trusses as high as both, and the tracks on beams across their top."""
    b, u = leaf.b, leaf.u
    e = r + .47
    up = np.interp(leaf.s, b.s, b.more["top"] - b.y) if "top" in b.more else np.full(len(u), b.more["over"])
    chord = up - .55 + 1.1 * np.maximum(u - .55, 0) / .45  # nearer the pier it climbs past the rails
    for v in (-e, e):
        _truss(M, leaf, v, chord, np.full(len(u), -.45), w * 1.25)
        _truss(M, leaf, v, np.full(len(u), -.6), low - .6, w * .85, plates=False)
    _floor(M, leaf, [-e, e], half)
    _sway(M, leaf, [-e, e], low - .6)
    at = lambda q, v, h: leaf.p(q, v, float(np.interp(q, np.sort(leaf.s), up[np.argsort(leaf.s)])) + h)
    s = leaf.s
    for i, q in enumerate(s):
        M.bar(at(q, -e, -.75), at(q, e, -.75), .32, .8, K.ROLLED, up=(0, 1, 0))
        if i == len(s) - 1:
            break
        k = s[i + 1]
        for v in (-e + .4, e - .4):
            M.bar(at(q, v, -.3), at(k, v, -.3), .1, .3, K.ROLLED)
            for h in (.3, .75):
                M.bar(at(q, v, h - .1), at(k, v, h - .1), .05, .05, K.BAR)
        for c in (-1.95, 1.95):
            for g in (-.72, .72):
                M.bar(at(q, c + g, -.27), at(k, c + g, -.27), .2, .4, K.ROLLED)
                with _painted(M, "#6f665f"):
                    M.bar(at(q, c + g, .16), at(k, c + g, .16), .07, .15, K.ROLLED)
    with _painted(M, "#5b4c40"):  # the ties
        lo, hi = sorted((leaf.heel, leaf.tip))
        for q in np.arange(lo + .25, hi - .1, .62):
            for c in (-1.95, 1.95):
                M.bar(at(q, c - 1.3, .0), at(q, c + 1.3, .0), .2, .16, K.PLANK, up=(0, 1, 0))
