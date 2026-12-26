"""What carries a bridge and what keeps people on it: arches, ribs, girders, trusses, towers, cables, piers, parapets (bridges.py says where)."""

from __future__ import annotations

import math

import numpy as np
import shapely

from . import facades as fa
from . import kit as K
from . import ornament as o
from .bridges import KERB, Bridge, _bay, depth
from .buildings import ACCENT, BLANK, GILT, IRON, LEVEL, PITCHED, SHEET, TIMBER, TRIM, triangles

ROAD, PAINT, FLAGS, PLANKS = 15, 16, 17, 18  # kinds of surface only a deck has: tar, lines, paving stones, boards
MOST = 16.0  # metres between the corners of a deck at most

STONES = {
    "france": ("#b9b0a0", "#aea596", "#c2baab"), "italy": ("#b09c7e", "#a5937a"), "iberia": ("#b3a58a", "#a4977f"), "britain": ("#918c82", "#9c968a", "#857f75"), "low": ("#8a5a48", "#7d5040"),
    "germany": ("#9a8a76", "#a08d78"), "alps": ("#918b80", "#9d978c"), "east_europe": ("#8f8370", "#9b907e"), "balkans": ("#b9ad95", "#aca088"), "greece": ("#b7aa92", "#ada38f"), "levant": ("#c2ae88",),
    "caucasus": ("#94897a",), "north": ("#8b8985", "#96918b"), "nyc": ("#9c9486", "#a59d8e"), "us_east": ("#938b7e", "#a09889"),
}
# what those stones are, in the library's `masonry` pack: rock-faced, and dressed
QUARRY = {
    **dict.fromkeys(("france", "iberia", "balkans", "greece", "levant", "caucasus"), ("limestone-ashlar", "portland-stone")), "italy": ("travertine", "portland-stone"),
    "britain": ("cornish-granite", "portland-stone"), "indiana": ("indiana-rock-face", "indiana-limestone"), "nyc": ("brooklyn-granite", "granite-ashlar"),
}
LIMESTONE = ("Indiana", "US-IN", "Illinois", "US-IL")  # built of what lies under them: Bedford's stone, and Joliet's, which is as pale and has no crystals either
STEEL = {
    "france": ("#66736a", "#7d8682", "#5a665f"), "britain": ("#4d6057", "#6d7f88", "#8b3c34", "#5a6d7d"), "germany": ("#5f7a6a", "#7f8a8e", "#456a5a"), "low": ("#7d8a90", "#dfe3e2", "#4f6b60"),
    "us_east": ("#5d7a6b", "#7f8c93", "#6d7a80"), "us_west": ("#5f7f6d", "#8a9397"), "nyc": ("#6b7f8b", "#7a6a5d", "#5d7a6b"), "north": ("#7d868a", "#5f6e70"),
}


def family(b: Bridge, where: str, plain):
    """Its colours: masonry, trim and paint."""
    from dataclasses import replace
    stone = b.kind == "arch" or b.more.get("towers") == "stone" or b.kind in ("ribs", "towers")
    walls = (b.more["stone"],) if b.more.get("stone") else STONES.get(where, ("#a5a097", "#9b968c")) if stone else ("#a9a59c", "#b2aea5", "#9f9b92")
    skin = fa.CONCRETE if not stone else fa.BRICK if where == "low" and not b.more.get("stone") else fa.ASHLAR
    trim = tuple(_lighter(q) for q in walls) if skin != fa.BRICK else ("#b9b2a4",)
    paint = (b.more["paint"],) if b.more.get("paint") else STEEL.get(where, ("#7f8a8e", "#6a7a76", "#8f979b"))
    roof = ("#8f8a80", "#99948a") if not b.rail else ("#8c857a",)
    if b.kind == "towers":
        return replace(plain, walls=walls, skin=skin, trim=("#d3ccba",), accent=paint, roof=("#5f666c",), roof_skin=fa.SLATE)
    return replace(plain, walls=walls, skin=skin, trim=trim, accent=paint, roof=roof)


def _lighter(h: str) -> str:
    v = [int(h[i:i + 2], 16) for i in (1, 3, 5)]
    return "#" + "".join(f"{min(255, round(q + (255 - q) * .16)):02x}" for q in v)


def things(w):
    """(outline, tags) of each bridge."""
    for b in w.data.get("bridges") or []:
        yield b.outline.buffer(0), {"bridge": b, "cover": 3 if b.rail else 0}


# ------------------------------------------------------------------------------------------------ strips along a deck

def _stations(b: Bridge, *more, most=MOST) -> np.ndarray:
    """The places along a deck where its corners must be."""
    from .bridges import _thin
    a = np.column_stack([b.c, b.y, b.half])
    s = np.unique(np.concatenate([b.s[_thin(a, .03)], *[np.atleast_1d(np.asarray(q, float)) for q in (*more, b.more.get("breaks", ()))]]).clip(0, b.length))
    s = s[np.r_[True, np.diff(s) > .02]]
    out = [s[:1]]
    for p, q in zip(s, s[1:]):
        out.append(np.linspace(p, q, max(1, math.ceil((q - p) / most)) + 1)[1:])
    return np.concatenate(out)


def _val(f, s):
    return np.broadcast_to(np.asarray(f(s) if callable(f) else f, float), np.shape(s))


def lie(M, b, s, v0, v1, dy, kind, up=True, uv=None):
    """A strip lying along the deck between two offsets, dy over it."""
    a, z = b.at(s, _val(v0, s)), b.at(s, _val(v1, s))
    y = b.deck(s) + _val(dy, s)
    V0, V1 = _val(v0, s), _val(v1, s)
    base = math.floor(s[0] / 400) * 400
    for i in range(len(s) - 1):
        q = [(z[i][0], y[i], z[i][1]), (z[i + 1][0], y[i + 1], z[i + 1][1]), (a[i + 1][0], y[i + 1], a[i + 1][1]), (a[i][0], y[i], a[i][1])]
        if uv is None:
            t = [(s[i] - base, V1[i] + 60), (s[i + 1] - base, V1[i + 1] + 60), (s[i + 1] - base, V0[i + 1] + 60), (s[i] - base, V0[i] + 60)]
        else:
            t = [uv] * 4
        t = [(p[0] % 640, p[1]) for p in t] if s[-1] - base > 640 else t
        n = np.array([-(y[i + 1] - y[i]), s[i + 1] - s[i], 0.0])
        n /= np.hypot(*n[:2])
        d = (b.at(s[i + 1]) - b.at(s[i])) / max(s[i + 1] - s[i], 1e-6)
        n = (float(n[0] * d[0]), float(n[1]), float(n[0] * d[1]))
        if up:
            M.face(q, n, kind, t)
        else:
            M.face(q[::-1], tuple(-k for k in n), kind, t[::-1])


def stand(M, b, s, v, y0, y1, kind, out=1):
    """An upright strip along the deck at an offset, facing right (out = 1) or left; its heights are absolute, one to a station."""
    p, a, z = b.at(s, _val(v, s)), _val(y0, s), _val(y1, s)
    for i in range(len(s) - 1):
        if z[i] - a[i] < .005 and z[i + 1] - a[i + 1] < .005:
            continue
        if out > 0:
            M.upright(p[i], p[i + 1], a[i], z[i], z[i + 1], kind, y0b=a[i + 1])
        else:
            M.upright(p[i + 1], p[i], a[i + 1], z[i + 1], z[i], kind, y0b=a[i])


def beam(M, b, s, v0, v1, dy0, dy1, kind, top=True, under=True, inner=True, ends=True):
    """A box running along the deck, v0 < v1, from dy0 to dy1 over it."""
    y = b.deck(s)
    stand(M, b, s, v1, y + _val(dy0, s), y + _val(dy1, s), kind, 1)
    if inner:
        stand(M, b, s, v0, y + _val(dy0, s), y + _val(dy1, s), kind, -1)
    if top:
        lie(M, b, s, v0, v1, dy1, kind)
    if under:
        lie(M, b, s, v0, v1, dy0, kind, up=False)
    if ends:
        for k, flip in ((0, False), (-1, True)):
            p, q = b.at(s[k], _val(v0, s)[k]), b.at(s[k], _val(v1, s)[k])
            p, q = (q, p) if flip else (p, q)
            M.upright(p, q, y[k] + _val(dy0, s)[k], y[k] + _val(dy1, s)[k], y[k] + _val(dy1, s)[k], kind)


def both(b, v, thick=0.0):
    """The same strip at both edges: (from, to, which side) with v metres in from the edge and `thick` more."""
    yield (lambda s: b.wide(s) - v - thick), (lambda s: b.wide(s) - v), 1
    yield (lambda s: -b.wide(s) + v), (lambda s: -b.wide(s) + v + thick), -1


def bar(M, p, q, wide, high=None, kind=ACCENT, ends=False, sort=K.BOX, up=None, size=0.0):
    """A straight member between two points in the air."""
    M.bar(p, q, wide, high, sort, kind, up, size=size)


def rope(M, pts, r, kind=ACCENT, sort=K.ROPE):
    """A cable through these points."""
    P = np.asarray(pts, float)
    for p, q in zip(P, P[1:]):
        M.bar(p, q, 2 * r, 2 * r, sort, kind)


def panel(M, b, s, v, y0, y1, sort, kind=ACCENT, size=0.0):
    """A railing or a net standing along the deck at an offset, y0 to y1 over it."""
    p, y = b.at(s, _val(v, s)), b.deck(s)
    for i in range(len(s) - 1):
        m = (y0 + y1) / 2
        M.bar((p[i][0], y[i] + m, p[i][1]), (p[i + 1][0], y[i + 1] + m, p[i + 1][1]), .02, y1 - y0, sort, kind, size=size)


def plate(M, b, s, poly, thick, kind, round_=True):
    """A shape in the plane across the deck (offset, height), standing `thick` metres along it."""
    t = b.at(min(s + .5, b.length)) - b.at(max(s - .5, 0))
    t = t / max(np.hypot(*t), 1e-6)
    n = np.array([-t[1], t[0]])
    c = b.at(s)
    at = lambda v, y, e: (float(c[0] + n[0] * v + t[0] * e), float(y), float(c[1] + n[1] * v + t[1] * e))
    poly = shapely.geometry.polygon.orient(poly, 1.0)
    for g in triangles(poly):
        for e, way in ((thick / 2, 1), (-thick / 2, -1)):
            q = [at(v, y, e) for v, y in g]
            f = np.cross(np.subtract(q[1], q[0]), np.subtract(q[2], q[1]))
            if f[0] * t[0] * way + f[2] * t[1] * way < 0:
                q = q[::-1]
            M.face(q, (float(t[0] * way), 0.0, float(t[1] * way)), kind, [(((p[0] - c[0]) * n[0] + (p[2] - c[1]) * n[1]) * way + 80, 0.0) for p in q])
    if not round_:
        return
    for ring in (poly.exterior, *poly.interiors):
        q = np.asarray(ring.coords)
        for (v0, y0), (v1, y1) in zip(q, q[1:]):
            l = math.hypot(v1 - v0, y1 - y0)
            if l < 1e-3:
                continue
            out = ((y1 - y0) / l, -(v1 - v0) / l)  # the shape lies on the left of its outline
            nn = (float(n[0] * out[0]), float(out[1]), float(n[1] * out[0]))
            f, uv = [at(v0, y0, -thick / 2), at(v1, y1, -thick / 2), at(v1, y1, thick / 2), at(v0, y0, thick / 2)], [(80 - thick / 2, 0.0)] * 2 + [(80 + thick / 2, 0.0)] * 2
            if np.dot(np.cross(np.subtract(f[1], f[0]), np.subtract(f[2], f[1])), nn) < 0:
                f, uv = f[::-1], uv[::-1]
            M.face(f, nn, kind, uv)


# ------------------------------------------------------------------------------------------------ what one goes on

def floor(M, b: Bridge, where: str) -> float:
    """The deck itself. Returns how far its parapet stands in from the edge."""
    s = _stations(b)
    W = float(np.median(b.half))
    if b.more.get("paved"):  # trams and people share it: the rails lie flush in it
        lie(M, b, s, lambda q: -b.wide(q), lambda q: b.wide(q), 0, FLAGS)
        for off in [q[0] for q in b.lines if q[2] == "rail"]:
            for k in (-.72, .72):
                beam(M, b, s, off + k - .035, off + k + .035, -.02, .012, IRON, under=False, ends=False)
        return 0.0
    if b.rail:
        lie(M, b, s, lambda q: -b.wide(q), lambda q: b.wide(q), 0, LEVEL)
        for off, _, c, _, _ in [q for q in b.lines if q[2] == "rail"] or [(0.0, 0, "rail", 0, 0)]:
            for k in (-.72, .72):
                beam(M, b, s, off + k - .035, off + k + .035, .05, .19, IRON, under=False, ends=False)
            if b.length < 400:
                for q in np.arange(.4, b.length, .65):
                    p, d = b.at(q, off), b.at(min(q + .5, b.length)) - b.at(max(q - .5, 0))
                    M.box(p, d / max(np.hypot(*d), 1e-6), (.12, 1.25), b.deck(q) - .05, b.deck(q) + .06, TIMBER)
        return 0.0
    boards = b.more.get("floor") == "planks" or b.kind in ("boardwalk", "timber", "rope", "covered") or "wood" in str(b.tags.get("surface", "")) and (b.road is None or b.road[1] - b.road[0] < 6)  # else that is its footway
    if b.road is None:
        lie(M, b, s, lambda q: -b.wide(q), lambda q: b.wide(q), 0, PLANKS if boards else ROAD if str(b.tags.get("surface", "")) in ("asphalt", "chipseal", "gravel", "fine_gravel", "compacted") else FLAGS)
        return 0.0
    a, z = b.road
    a_, z_ = (lambda q: np.maximum(a, -b.wide(q) + .2)), (lambda q: np.minimum(z, b.wide(q) - .2))
    lie(M, b, s, a_, z_, 0, PLANKS if boards else ROAD)
    if b.more.get("prom"):  # Brooklyn's roads end against steel (greats.py): no pavement, and no kerb of stone
        return 0.0
    y = b.deck(s)
    ramp = np.minimum(1, np.minimum(s, b.length - s) / 1.5) * KERB  # the kerbs go down to the ground at the ends, where the street's own begin
    lie(M, b, s, z_, lambda q: b.wide(q), lambda q: np.interp(q, s, ramp), FLAGS)
    lie(M, b, s, lambda q: -b.wide(q), a_, lambda q: np.interp(q, s, ramp), FLAGS)
    stand(M, b, s, z_, y - .02, y + ramp, TRIM, -1)
    stand(M, b, s, a_, y - .02, y + ramp, TRIM, 1)
    return 0.0  # its lanes and their paint are laid over it with the streets' own (carriage.py)


def railing(M, b, style: str, base=0.0):
    """What keeps people from falling, along both edges. `base` is how far over the deck it stands."""
    L = b.length
    s = _stations(b)
    foot = base + (KERB if b.road is not None and not b.rail else 0)
    if style == "parapet":
        for v0, v1, side in both(b, 0, .38):
            beam(M, b, s, v0, v1, foot - .05, foot + .86, BLANK, top=False, under=False)
        for v0, v1, side in both(b, -.06, .5):
            beam(M, b, s, v0, v1, foot + .86, foot + 1.02, TRIM)
    elif style == "balusters":
        for v0, v1, _ in both(b, .02, .36):
            beam(M, b, s, v0, v1, foot - .05, foot + .2, TRIM, under=False)
            beam(M, b, s, v0, v1, foot + .86, foot + 1.03, TRIM)
        k = max(2, round(L / 5.2))
        piers = np.linspace(.3, L - .3, k + 1)
        gap = .34 if L < 170 else .6
        for v0, v1, _ in both(b, .02, .36):
            for q in piers:
                _post(M, b, q, (v0(q) + v1(q)) / 2, .34, .2, foot, foot + 1.1, TRIM)
            for p, q in zip(piers, piers[1:]):
                m = max(1, int((q - p - .8) / gap))
                for e in (np.arange(m) + .5) / m * (q - p - .7) + p + .35:
                    _post(M, b, e, (v0(e) + v1(e)) / 2, .075, .075, foot + .2, foot + .86, TRIM, bare=True)
    elif style == "jersey":
        for v0, v1, _ in both(b, .02, .32):
            beam(M, b, s, v0, v1, base - .05, foot + .8, BLANK, under=False)
    elif style == "barrels":  # slabs between posts, low ones with a ridge and here and there a pair with a drum laid across the top (the Bastei's)
        from .greats import wearing
        dark = "#665f50"  # the rain has blackened them far more than the walls below
        with wearing(M, BLANK=(K.STONE, dark, 5.1), TRIM=(K.STONE, _lighter(dark), 5.1)):
            for v0, v1, _ in both(b, .13, .24):
                beam(M, b, s, v0, v1, foot - .05, foot + .93, BLANK, under=False)
            for v0, v1, _ in both(b, .03, .44):
                beam(M, b, s, v0, v1, foot - .05, foot + .3, TRIM, under=False)
            for v0, v1, _ in both(b, .08, .34):
                beam(M, b, s, v0, v1, foot - .05, foot + .36, TRIM, under=False)
            at = np.linspace(.4, L - .4, max(2, round((L - .8) / 1.3)) + 1)
            for side, (v0, v1, _) in zip((1, -1), both(b, .0, .5)):
                for i, q in enumerate(at):
                    m = (v0(q) + v1(q)) / 2
                    if (i + (side > 0)) % 8 in (3, 4):
                        _post(M, b, q, m, .16, .25, foot, foot + 1.2, TRIM)
                        _drum(M, b, q, m, .25, .185, foot + 1.32, TRIM)
                    else:
                        _post(M, b, q, m, .16, .25, foot, foot + 1.03, TRIM, bare=True)
                        _drum(M, b, q, m, .25, .16, foot + 1.03, TRIM, n=2, low=0, flat=.5)
    elif style == "iron":  # wrought iron between pedestals of stone, a lamp of globes on every other one: how the towns of the Low Countries railed theirs
        k = max(1, round(L / 7.6))
        posts, turned = np.linspace(.35, L - .35, k + 1), ((0, .09), (.55, .09), (.6, .05), (2.0, .04))
        for side in (1, -1):
            v = lambda q: side * (float(b.wide(q)) - .16)
            P = lambda q, h: (*(e := b.at(q, v(q)))[:1], float(b.deck(q)) + foot + h, float(e[1]))
            for i, q in enumerate(posts):
                _post(M, b, q, v(q), .36, .3, foot - .1, foot + .24, TRIM)
                _post(M, b, q, v(q), .29, .24, foot + .24, foot + 1.12, TRIM, bare=True)
                _post(M, b, q, v(q), .37, .31, foot + 1.12, foot + 1.3, TRIM)
                if i % 2 == k // 2 % 2 and 0 < i < k:
                    for (y0, r), (y1, _) in zip(turned, turned[1:]):
                        M.bar(P(q, 1.3 + y0), P(q, 1.3 + y1), 2 * r, sort=K.ROD)
                    d = b.at(min(q + .5, L)) - b.at(max(q - .5, 0))
                    d = d / max(float(np.hypot(*d)), 1e-6) * .46
                    c = P(q, 3.0)
                    from .greats import wearing
                    for e in (-1, 0, 1):
                        x, y, z = c[0] + d[0] * e, c[1] + (.42 if e == 0 else .12), c[2] + d[1] * e
                        M.bar(c, (x, y, z), .05, sort=K.ROD)
                        with wearing(M, TRIM=(K.STONE, "#e8e5da", 0)):
                            M.turned((x, z), [(.05, y), (.15, y + .05), (.2, y + .18), (.15, y + .32), (0, y + .38)], 9, TRIM)
            for p, q in zip(posts + .29, posts[1:] - .29):
                n = max(1, round((q - p) / 1.9))
                at = np.linspace(p, q, n + 1)
                for i, (a, z) in enumerate(zip(at, at[1:])):
                    for h, wide, high in ((1.1, .11, .06), (.86, .05, .04), (.1, .06, .05)):
                        M.bar(P(a, h), P(z, h), wide, high, K.BAR)
                    M.bar(P(a, .98), P(z, .98), .04, .2, K.PIERCED)
                    M.bar(P(a, .48), P(z, .48), .02, .74, K.RAIL, size=.12)
                    if i:
                        M.bar(P(a, -.05), P(a, 1.1), .06, .06, K.BAR)
    elif style in ("bars", "rails"):
        for side in (1, -1):
            panel(M, b, s, lambda q: side * (b.wide(q) - .13), foot, foot + 1.12, K.RAIL if style == "bars" else K.FENCE, size=.13)
    elif style == "timber":
        t = .1
        for v0, v1, _ in both(b, .1, 2 * t):
            beam(M, b, s, v0, v1, foot + 1.02, foot + 1.02 + t * 1.4, TIMBER, ends=False)
            for h in (.3, .66):
                beam(M, b, s, v0, v1, foot + h, foot + h + t, TIMBER, ends=False)
            for q in np.linspace(.08, L - .08, max(1, round(L / 2.2)) + 1):
                _post(M, b, q, (v0(q) + v1(q)) / 2, t * .8, t * .8, foot - .1, foot + 1.02, TIMBER, bare=True)


def _drum(M, b, s, v, l, r, y, kind, n=11, low=-40, flat=1.0):
    """A round drum laid across a parapet, down to `low` degrees under its middle: half its length, its radius, how high its middle lies over the deck. In two
    faces and not so tall as it is broad (`flat`) it is the ridge of a post."""
    c, h = b.at(s, v), float(b.deck(s)) + y
    d = b.at(min(s + .5, b.length)) - b.at(max(s - .5, 0))
    d = d / max(np.hypot(*d), 1e-6)
    across = np.array([-d[1], d[0]])
    a = np.radians(np.linspace(low, 180 - low, n + 1))
    P = [[np.array([*(c + across * e * l + d * r * math.cos(k)), h + r * flat * math.sin(k)])[[0, 2, 1]] for k in a] for e in (-1, 1)]
    mid = np.array([c[0], h, c[1]])

    def put(f, m):
        m = np.asarray(m, float) / np.linalg.norm(m)
        turn = np.cross(f[1] - f[0], f[2] - f[0]) @ m
        M.face([tuple(q.tolist()) for q in (f if turn > 0 else f[::-1])], tuple(m.tolist()), kind)
    for i in range(n):
        f = [P[0][i], P[0][i + 1], P[1][i + 1], P[1][i]]
        m = np.cross(f[1] - f[0], f[2] - f[0])
        put(f, m if m @ (np.mean(f, 0) - mid) > 0 else -m)
    for e in (0, 1):
        n_ = np.array([across[0], 0, across[1]]) * (1 if e else -1)
        for i in range(1, n):
            put([P[e][0], P[e][i], P[e][i + 1]], n_)


def _post(M, b, s, v, l, w, y0, y1, kind, bare=False):
    """A post standing on the deck at a place: half its length along and half its width across; bare is without a top."""
    p, d = b.at(s, v), b.at(min(s + .5, b.length)) - b.at(max(s - .5, 0))
    d, y = d / max(np.hypot(*d), 1e-6), float(b.deck(s))
    if bare:
        q = o.square(p, d, l, w)
        for i in range(4):
            M.upright(q[i], q[(i + 1) % 4], y + y0, y + y1, y + y1, kind)
    else:
        M.box(p, d, (l, w), y + y0, y + y1, kind)


# ------------------------------------------------------------------------------------------------ what carries it

def _abutments(b: Bridge) -> tuple[float, float]:
    """Where the banks end and the air under the deck begins."""
    drop = b.y - b.low
    deep = drop > max(.45 * np.quantile(drop, .9), 1.2)
    if not deep.any():
        return .06 * b.length, .94 * b.length
    i = np.flatnonzero(deep)
    s0, s1 = float(b.s[i[0]]), float(b.s[i[-1]])
    s0, s1 = max(s0, .6), min(s1, b.length - .6)
    return (s0, s1) if s1 - s0 > .4 * b.length else (.08 * b.length, .92 * b.length)


def _bed(b, s) -> float:
    """Low enough to be under the ground there, or the bed of the river."""
    return float(b.ground(s)) - (3.2 if "water" in b.more and b.ground(s) <= b.more["water"] + .3 else 1.4)


def _banks(M, b, s0, s1, drop, kind=BLANK, v=0.0):
    """The solid ends a deck starts from."""
    for a, z, face in ((0.0, s0, s0), (s1, b.length, s1)):
        s = _stations(b)
        s = np.r_[a, s[(s > a + .05) & (s < z - .05)], z]
        if z - a < .05:
            continue
        for side in (1, -1):
            stand(M, b, s, lambda q: side * (b.wide(q) - v), np.array([_bed(b, q) for q in s]), b.deck(s) - drop, kind, side)
        p, q = b.at(face, -(b.wide(face) - v)), b.at(face, b.wide(face) - v)
        p, q = (p, q) if a > 0 else (q, p)
        M.upright(p, q, _bed(b, face), b.deck(face) - drop, b.deck(face) - drop, kind)


def _spans(b, s0, s1, usual, part=.13, odd=True):
    """The openings between two abutments: (from, to) of each, and how thick the piers between them are."""
    k = b.more.get("spans") or max(1, round((s1 - s0) / usual))
    if odd and "spans" not in b.more and k > 1 and k % 2 == 0:
        k += 1 if (s1 - s0) / k > usual else -1
    pier = 0.0 if k == 1 else float(np.clip(part * (s1 - s0) / k, 1.1, 5.5))
    # the middle arch of a hump is the widest
    share = 1 + .16 * np.cos(np.linspace(-1, 1, k) * math.pi / 2) if k > 2 else np.ones(k)
    a = share / share.sum() * (s1 - s0 - pier * (k - 1))
    at = s0 + np.cumsum(np.r_[0, a[:-1] + pier])
    return [(float(p), float(p + q)) for p, q in zip(at, a)], pier


def _over_water(b, s0: float, s1: float) -> list | None:
    """A town's bridge crosses its river in one arch where that is not too flat, and the quays to either side in small ones that people walk through."""
    on = b.more.get("on")
    if on is None or not on.any() or any(k in b.more for k in ("spans", "arches", "refuges", "base")):
        return None
    a, z = float(b.s[on][0]), float(b.s[on][-1])
    m = (on & (b.s > a - .1) & (b.s < z + .1)).sum() > .8 * ((b.s >= a) & (b.s <= z)).sum()
    a, z = max(a - 1.2, s0), min(z + 1.2, s1)
    if not m or not 7 < z - a < 32 or float(b.deck((a + z) / 2)) - b.more["water"] < .2 * (z - a) or (a - s0 < 6 and s1 - z < 6):
        return None
    out = [(a, z)]
    for p, q, near in ((s0, a, -1), (z, s1, 1)):
        room = q - p - PIER
        e = a - PIER if near < 0 else z + PIER
        high = float(b.deck(e + near * 2.5) - b.ground(e + near * 2.5))
        wide = min(room, .42 * (z - a), 2.4 * (high - .7))
        if room > 3 and high > 2.9 and wide > 2.6:
            out.append((e - wide, e) if near < 0 else (e, e + wide))
    return sorted(out)


PIER = 1.9


def _curve(b, u0, u1, thick, flat=None):
    """The under line of an arch: places along, heights, and where it springs from."""
    m, h = (u0 + u1) / 2, (u1 - u0) / 2
    crown = float(b.deck(m)) - thick
    ground = max(float(np.median(b.ground(np.linspace(u0, u1, 7)))), b.more.get("water", -1e9) if "on" in b.more and b.more["on"].any() else -1e9)
    room = max(crown - ground, .8)
    rise = min(h, room - min(.28 * room, 2.6))
    if flat is not None:
        rise = min(rise, 2 * h * flat)
    rise = max(rise, .3)
    R = (h * h + rise * rise) / (2 * rise)
    a = math.asin(min(1, h / R)) if rise <= h else math.pi / 2
    n = int(np.clip(math.ceil(2 * h / (.7 if "arches" in b.more else 1.6)), 8, 26))
    x = R * np.sin(np.linspace(-a, a, n + 1))
    y = crown - R + np.sqrt(np.maximum(R * R - x * x, 0))
    return m + x, y, crown - rise, R


def _braced(M, b, u0, u1, tops) -> int:
    """Arches between two tall piers of masonry, below the one that carries the deck: a pier more than some three spans high would buckle, so the old
    builders held each to the next half way up (Morlaix, Chaumont, the Pont du Gard). The rows run level from bank to bank: `tops` is how high each
    of them reaches. Returns how many there are here."""
    from .greats import quad
    h, low, made = (u1 - u0) / 2, max(float(b.ground(u0)), float(b.ground(u1))), 0
    s = u0 + h - h * np.cos(np.linspace(0, math.pi, 17))
    up, ring = h * np.sin(np.linspace(0, math.pi, 17)), .5 + .03 * h
    for top in tops:
        y = top - h - ring - .5  # where it springs
        if y < low:  # the bank is there
            continue
        made += 1
        for side in (1, -1):
            v = lambda q, more=0.0: side * (b.wide(q) - .12 + more)
            stand(M, b, s, v, y + up, np.full(17, top), BLANK, side)
            n = b.at(u0 + h, side) - b.at(u0 + h)
            for i in range(16):
                (a, c), out = (i, i + 1), ring / h
                pts = [(s[a], y + up[a]), (s[c], y + up[c]), (s[c] + (s[c] - u0 - h) * out, y + up[c] * (1 + out)), (s[a] + (s[a] - u0 - h) * out, y + up[a] * (1 + out))]
                quad(M, [(lambda p, g: (p[0], g, p[1]))(b.at(q, v(q, .06)), g) for q, g in pts], (n[0], 0, n[1]), TRIM)
        l, r = b.at(s, -b.wide(s) + .06), b.at(s, b.wide(s) - .06)
        d = b.at(u1) - b.at(u0)
        d = d / max(np.hypot(*d), 1e-6)
        P = np.stack([np.column_stack([q[:, 0], y + up, q[:, 1]]) for q in (l, r)], 1)
        N = np.repeat(np.column_stack([-(s - u0 - h) / h * d[0], -up / h, -(s - u0 - h) / h * d[1]])[:, None], 2, 1)
        o.sheet(M, P, N, BLANK)
        a, c = (0, -1)
        quad(M, [(l[a][0], top, l[a][1]), (r[a][0], top, r[a][1]), (r[c][0], top, r[c][1]), (l[c][0], top, l[c][1])], (0, 1, 0), TRIM)
    return made


def arch(M, b, where, rng):
    """Masonry: barrels springing from piers, a ring of cut stones, a cornice and a parapet."""
    if not (high := b.more.get("course")):
        return _arches(M, b, where, rng)
    from .greats import wearing
    stone = b.more.setdefault("stone", M.wear[BLANK][1])
    wall = K.RUBBLE if b.more.get("wall") == "rubble" else K.ROCK
    with wearing(M, BLANK=(wall, stone, high), TRIM=(K.STONE, b.more.get("cap") or _lighter(stone), high if "cap" not in b.more else .9), ACCENT=(K.ROCK, _lighter(stone), 5.1), LEVEL=(K.CONCRETE, _dim(stone, .5), 0)):  # its stones are of a height that is known
        return _arches(M, b, where, rng)


def _arches(M, b, where, rng):
    from dataclasses import replace
    whole = b
    if "base" in b.more:  # below its refuges a bridge is as broad as anywhere
        b = replace(b, half=np.interp(b.s, *b.more["base"].T))
    s0, s1 = _abutments(b)
    drop = np.median((b.y - b.low)[(b.s > s0) & (b.s < s1)])
    usual = b.more.get("span") or float(np.clip(5.2 * drop, 9, 32))
    if "aqueduct" in str(b.tags.get("bridge", b.tags.get("class", ""))) and where in ("iberia", "italy", "france", "greece", "levant", "balkans"):
        usual = min(usual, max(5.0, .22 * drop))  # Rome's stand close, on slender piers: Segovia's 5 m apart and 28 high
    spans, pier = _spans(b, s0, s1, usual)
    if len(spans) > 1 and (one := _over_water(b, s0, s1)):
        spans, pier, s0, s1 = one, PIER, one[0][0], one[-1][1]
    if own := b.more.get("arches"):  # each as wide as it is, and rock or a plain wall between them
        spans = [(float(p), float(q)) for p, q in own]
        s0, s1 = spans[0][0], spans[-1][1]
    lip = .34
    _banks(M, b, s0, s1, lip)
    level, bottom, wide = min(_curve(b, u0, u1, depth(b))[2] for u0, u1 in spans), float(b.low.min()), float(np.median([z - a for a, z in spans]))
    rows = min(3, int((level - bottom) / (2.3 * wide))) if len(spans) > 1 else 0
    for i, (u0, u1) in enumerate(spans):
        s, y, spring, R = _curve(b, u0, u1, depth(b))
        c = np.array([(u0 + u1) / 2, y.max() - R])
        ring = float(np.clip(.028 * (u1 - u0) + .32, .4, 1.0))
        d = np.column_stack([s, y]) - c
        d /= np.maximum(np.hypot(*d.T), 1e-6)[:, None]
        so, yo = s + d[:, 0] * ring, np.minimum(y + d[:, 1] * ring, b.deck(s) - lip)
        for side in (1, -1):
            stand(M, b, s, lambda q: side * b.wide(q), y, b.deck(s) - lip, BLANK, side)
            # the ring of voussoirs, each a stone of its own
            if own:
                _wedges(M, b, c, R, u0, u1, y.max(), lip, side, rng)
                continue
            for k in range(len(s) - 1):
                a = [(s[k], y[k]), (s[k + 1], y[k + 1]), (so[k + 1], yo[k + 1]), (so[k], yo[k])]
                p = [(*b.at(q, side * (float(b.wide(q)) + .07)), h) for q, h in a]
                q = [(e[0], e[2], e[1]) for e in p]
                n = b.at(a[0][0], side) - b.at(a[0][0])
                M.face(q if side > 0 else q[::-1], (float(n[0]), 0.0, float(n[1])), TRIM)
        v = np.array([-1.0, 1.0])
        P = np.zeros((len(s), 2, 3))
        N = np.zeros_like(P)
        for e in (0, 1):
            q = b.at(s, v[e] * (b.wide(s) + .07))
            P[:, e] = np.column_stack([q[:, 0], y, q[:, 1]])
            t = np.gradient(b.at(s), s, axis=0)
            N[:, e] = np.column_stack([-d[:, 0] * t[:, 0], -d[:, 1], -d[:, 0] * t[:, 1]])
        if own:  # the mortar lies behind the stones, also where its flat pieces cut across the round
            P -= .07 * N
        o.sheet(M, P, N, LEVEL if own else BLANK)
        if own:
            _vault(M, b, c, R, u0, u1, rng)
        # the faces it springs from
        for q, flip in ((u0, True), (u1, False)):
            l, r = b.at(q, -b.wide(q)), b.at(q, b.wide(q))
            M.upright(*((r, l) if flip else (l, r)), _bed(b, q), spring, spring, BLANK)
        _braced(M, b, u0, u1, [bottom + (level - bottom) * (k + 1) / (rows + 1) + .33 * wide + 1 for k in range(rows)])
        if i and own:
            q = np.linspace(spans[i - 1][1], u0, max(2, round((u0 - spans[i - 1][1]) / 1.2) + 1))
            for side in (1, -1):
                stand(M, b, q, lambda k: side * b.wide(k), np.array([_bed(b, k) for k in q]), b.deck(q) - lip, BLANK, side)
        elif i:
            m = (spans[i - 1][1] + u0) / 2
            _pier(M, b, m, pier, spring, lip, rng)
    b = whole
    for r in b.more.get("refuges", ()):
        _refuge(M, b, *r, lip)
    s = _stations(b, *[q for u in spans for q in u])
    for v0, v1, _ in both(b, -.2, .55):
        beam(M, b, s, v0, v1, -lip, KERB if b.road is not None else 0.0, TRIM)
    railing(M, b, b.more.get("rail") or ("parapet" if "span" in b.more or where in ("britain", "north", "balkans", "caucasus") or b.length < 40 else "balusters"))


def _refuge(M, b, a, z, out, lip):
    """Where one steps aside for others: a round cutwater on either side of the pier, and over it courses that lean out until they carry the bay."""
    m, r = (a + z) / 2, (z - a) / 2
    base = float(np.interp(m, *b.more["base"].T))
    round_ = lambda k, e, side: [tuple(b.at(m - k * r * math.cos(q), side * (base - .05 + e * out * math.sin(q)))) for q in np.linspace(0, math.pi, 13)]
    top = float(b.deck(m)) - lip
    foot = max(top - 1.15, (top + float(b.ground(m))) / 2)
    n = 3
    steps = [(.80 + .22 * (i + 1) / n, .62 + .42 * (i + 1) / n) for i in range(n)]
    for side in (1, -1):
        o.slab(M, round_(.80, .62, side), _bed(b, m), foot, BLANK)
        last = (.80, .62)
        for i, (k, e) in enumerate(steps):
            y0, y1 = foot + (top - foot) * i / n, foot + (top - foot) * (i + 1) / n
            o.slab(M, round_(k, e, side), y0, y1, TRIM)
            p, q = round_(*last, side), round_(k, e, side)
            for f in zip(p, p[1:], q[1:], q):  # and what one sees of it from the water
                f = [(float(x), y0, float(y)) for x, y in f]
                turn = (f[1][2] - f[0][2]) * (f[2][0] - f[0][0]) - (f[1][0] - f[0][0]) * (f[2][2] - f[0][2])
                M.face(f if turn < 0 else f[::-1], (0.0, -1.0, 0.0), TRIM)
            last = k, e


def _joints(u0, u1, R):
    """Where the stones of an arch part, as angles from its crown: an odd number of them, or there is no keystone."""
    a = math.asin(min(1.0, (u1 - u0) / 2 / R))
    return np.linspace(-a, a, (max(9, round(2 * a * R / .33)) | 1) + 1)


def _vault(M, b, c, R, u0, u1, rng):
    """What one sees from under an arch: its courses from side to side, stone by stone over dark mortar. In one sheet it looks like planks."""
    from .greats import wearing
    edge, w, gap = _joints(u0, u1, R), float(b.wide((u0 + u1) / 2)) + .04, .008
    many = max(2, round(2 * w / .75))
    tones = [_dim(b.more["stone"], k) for k in np.linspace(.62, .86, 7)]
    put = lambda t, v: (lambda g: (float(g[0]), float(c[1] + (R - .015) * math.cos(t)), float(g[1])))(b.at(c[0] + (R - .015) * math.sin(t), v))
    for i, (p, q) in enumerate(zip(edge, edge[1:])):
        m = (p + q) / 2
        d = b.at(c[0] + .5) - b.at(c[0] - .5)
        n = (float(-math.sin(m) * d[0]), -math.cos(m), float(-math.sin(m) * d[1]))
        cuts = np.r_[-w, np.sort(np.linspace(-w, w, many + 1)[1:-1] + (.17 if i % 2 else -.17) + rng.uniform(-.06, .06, many - 1)), w]
        for v0, v1 in zip(cuts, cuts[1:]):
            f = [np.array(put(t, v)) for t, v in ((p + gap / R, v0 + gap), (p + gap / R, v1 - gap), (q - gap / R, v1 - gap), (q - gap / R, v0 + gap))]
            f = f if np.cross(f[1] - f[0], f[2] - f[0]) @ np.array(n) > 0 else f[::-1]
            with wearing(M, ACCENT=(K.STONE, tones[int(rng.integers(len(tones)))], 5.1)):
                M.face([tuple(k.tolist()) for k in f], n, ACCENT)


def _dim(h: str, k: float) -> str:
    return "#" + "".join(f"{round(int(h[i:i + 2], 16) * k):02x}" for i in (1, 3, 5))


def _wedges(M, b, c, R, u0, u1, crown, lip, side, rng):
    """The ring of an arch in wedges a hand and a half broad: each a stone of its own length, a dark joint to the next."""
    edge = _joints(u0, u1, R)
    long = np.clip(.055 * (u1 - u0) + .22, .45, .78) * (.8 if b.more.get("wall") == "rubble" else 1)
    for k, (p, q) in enumerate(zip(edge, edge[1:])):
        e = float(long * rng.uniform(.9, 1.08))
        gap, out = .011 / R, .05 + float(rng.uniform(0, .025))
        ring = [(c[0] + r * math.sin(t), c[1] + r * math.cos(t)) for r, t in ((R - .02, p + gap), (R - .02, q - gap), (R + e, q - gap), (R + e, p + gap))]
        ring = [(x, min(h, float(b.deck(x)) - lip)) for x, h in ring]
        at = lambda x, h, o: (lambda g: (float(g[0]), float(h), float(g[1])))(b.at(x, side * (float(b.wide((u0 + u1) / 2)) + o)))
        n = b.at(ring[0][0], side) - b.at(ring[0][0])
        front, back = [at(x, h, out) for x, h in ring], [at(x, h, -.02) for x, h in ring]
        M.face(front if side > 0 else front[::-1], (float(n[0]), 0.0, float(n[1])), ACCENT)
        for i in range(4):  # its edges
            j = (i + 1) % 4
            f = [np.array(v) for v in (front[i], front[j], back[j], back[i])]
            m = np.cross(f[1] - f[0], f[3] - f[0])
            if (w := np.linalg.norm(m)) < 1e-6:
                continue
            m /= w
            if m @ (np.mean(front[i:i + 1] + [front[j]], 0) - np.mean(front, 0)) < 0:
                m, f = -m, f[::-1]
            M.face([tuple(v.tolist()) for v in f], tuple(m.tolist()), ACCENT)


def _pier(M, b, m, pier, spring, lip, rng):
    """One pier between two arches: its faces up to the cornice, and a cutwater up and down stream."""
    s = np.array([m - pier / 2, m + pier / 2])
    bed = _bed(b, m)
    for side in (1, -1):
        stand(M, b, s, lambda q: side * b.wide(q), bed, b.deck(s) - lip, BLANK, side)
        h, w = float(b.wide(m)), pier / 2 * 1.08
        if b.more.get("rail") == "iron":  # a pier of a town's bridge goes up to the railing as a flat buttress
            top = float(b.deck(m)) - lip
            q = lambda e, f: tuple(b.at(m + e * w, side * (h - .05 + f)))
            for y0, y1, f, k, kind in ((bed, spring - .2, .85, 1.0, BLANK), (spring - .2, spring + .06, .95, 1.06, TRIM), (spring + .06, top, .5, .74, BLANK)):
                if y1 > y0 + .05:
                    o.slab(M, [q(-k, 0), q(-k, f), q(k, f), q(k, 0)], y0, y1, kind)
            continue
        nose = min(pier * .75, 3.4)
        way = np.array([(-1, 0), (-.62, .62), (0, 1), (.62, .62), (1, 0)]) if b.more.get("span") is None else np.array([(-1, 0), (0, 1), (1, 0)])
        pts = [tuple(b.at(m + a * w, side * (h - .05 + n * nose))) for a, n in way]
        top = min(spring + .55 * (float(b.deck(m)) - lip - spring) if len(way) == 3 else spring + .5, float(b.deck(m)) - lip - .3)
        o.slab(M, pts, bed, top - .22, BLANK)
        wide = [tuple(b.at(m + a * (w + .12), side * (h - .05 + n * (nose + .14)))) for a, n in way]
        o.slab(M, wide, top - .22, top, TRIM)
        peak = tuple(b.at(m, side * (h + .02)))
        high = min(top + nose * .55, float(b.deck(m)) - lip)
        ring = wide if _turn(wide) < 0 else wide[::-1]
        for p, q in zip(ring, ring[1:]):
            a, c = np.array([p[0], top, p[1]]), np.array([q[0], top, q[1]])
            e = np.array([peak[0], high, peak[1]])
            n = np.cross(c - a, e - c)
            if (l := np.linalg.norm(n)) < 1e-4:
                continue
            n = n / l
            tri = [tuple(a), tuple(c), tuple(e)]
            if n[1] < 0:
                n, tri = -n, tri[::-1]
            M.face([tuple(float(k) for k in t) for t in tri], tuple(n.tolist()), TRIM)


def _turn(p) -> float:
    return sum(p[i][0] * p[(i + 1) % len(p)][1] - p[(i + 1) % len(p)][0] * p[i][1] for i in range(len(p)))


def ribs(M, b, where, rng):
    """Iron or steel arches: ribs side by side, posts from them up to the deck, stone piers."""
    s0, s1 = _abutments(b)
    spans, pier = _spans(b, s0, s1, 26 if b.road is None else 38, .07)
    _banks(M, b, s0, s1, .3)
    many = max(2, round(2 * float(np.median(b.half)) / 3.6) + 1)
    share = np.linspace(-1, 1, many)
    s = _stations(b, *[q for u in spans for q in u])
    for i, (u0, u1) in enumerate(spans):
        deep = float(np.clip((u1 - u0) / 48, .45, 1.6))
        x, y, spring, R = _curve(b, u0, u1, .95 + deep, .16)
        fat = np.interp(np.abs(x - (u0 + u1) / 2), [0, (u1 - u0) / 2], [deep, deep * 1.5])
        for e in share:
            at = lambda q, e=e: e * (b.wide(q) - .35)
            t = .2 if abs(e) == 1 else .14
            D = b.deck(x)
            stand(M, b, x, lambda q: at(q) + t, y, y + fat, ACCENT, 1)
            stand(M, b, x, lambda q: at(q) - t, y, y + fat, ACCENT, -1)
            lie(M, b, x, lambda q: at(q) - t * 1.7, lambda q: at(q) + t * 1.7, y - D, ACCENT, up=False)
            lie(M, b, x, lambda q: at(q) - t * 1.7, lambda q: at(q) + t * 1.7, y + fat - D, ACCENT)
            k = max(2, round((u1 - u0) / (2.2 if abs(e) == 1 else 4.4)))
            for q in np.linspace(u0, u1, k + 1):
                lo, hi = float(np.interp(q, x, y + fat)), float(b.deck(q)) - .8
                if hi - lo > .15:
                    p = b.at(q, float(at(q)))
                    bar(M, (p[0], lo, p[1]), (p[0], hi, p[1]), .16, .16)
        for q in np.linspace(u0 + 2, u1 - 2, max(2, round((u1 - u0) / 7))):  # braced across
            h = float(np.interp(q, x, y)) + .3
            l, r = b.at(q, -(b.wide(q) - .35)), b.at(q, b.wide(q) - .35)
            bar(M, (l[0], h, l[1]), (r[0], h, r[1]), .14, .2)
        if i:
            m = (spans[i - 1][1] + u0) / 2
            _pier(M, b, m, pier, float(np.median(b.deck(m))) - 1.4, .75, rng)
    q = s[(s >= s0) & (s <= s1)]
    q = np.unique(np.r_[s0, q, s1])
    for v0, v1, _ in both(b, .1, .3):
        beam(M, b, q, v0, v1, -.82, -.08, ACCENT, ends=False)
    lie(M, b, q, lambda k: -b.wide(k) + .2, lambda k: b.wide(k) - .2, -.5, ACCENT, up=False)
    for v0, v1, _ in both(b, -.16, .5):
        beam(M, b, s, v0, v1, -.12, KERB if b.road is not None else .02, ACCENT)
    railing(M, b, b.more.get("rail") or "bars")


def _stands(b, bay, s0=0.0, s1=None) -> list[float]:
    """Where piers stand: evenly, but not in a road that goes under."""
    s1 = b.length if s1 is None else s1
    k = max(1, round((s1 - s0) / bay))
    out = []
    for q in np.linspace(s0, s1, k + 1)[1:-1]:
        for d in (0, 2, -2, 4, -4, 6, -6, 8, -8):
            if b.avoid is None or not b.avoid.intersects(shapely.LineString([b.at(q + d, -b.wide(q)), b.at(q + d, b.wide(q))]).buffer(1.2)):
                out.append(float(q + d))
                break
    return out


def _bent(M, b, s, top, width=None, kind=BLANK, rng=None):
    """What holds a girder up at one place: a wall under a narrow deck, columns under a crosshead under a broad one."""
    bed, high = _bed(b, s), float(b.deck(s)) - top
    if high - bed < 1.6:
        return
    w = float(b.wide(s)) * .82 if width is None else width
    t = b.at(min(s + .5, b.length)) - b.at(max(s - .5, 0))
    t = t / np.hypot(*t)
    r = float(np.clip((high - bed) / 16, .42, 1.1))
    if w < 2.2:
        o.lathe(M, tuple(b.at(s)), [(r, bed), (r, high - .9), (max(w, r * 1.4), high)], 14, kind)
        return
    M.box(b.at(s), t, (r * 1.15, w), high - r * 1.5, high, kind, under=True)
    many = max(2, round(2 * w / 6.5))
    for e in np.linspace(-1, 1, many) * (w - r * 1.4):
        o.lathe(M, tuple(b.at(s, e)), [(r, bed), (r, high - r * 1.5)], 14, kind)


def girder(M, b, where, rng):
    """Beams on piers: the bridge most roads have."""
    s = _stations(b)
    s0, s1 = _abutments(b)
    s0, s1 = min(s0, 4.0), max(s1, b.length - 4.0)
    d = depth(b)
    _banks(M, b, s0, s1, .3, v=.25)
    q = np.unique(np.r_[s0, s[(s > s0) & (s < s1)], s1])
    steel = b.rail or where in ("us_east", "nyc", "us_west", "mountain", "sf") and rng.random() < .6
    kind = ACCENT if steel else BLANK
    W = float(np.median(b.half))
    many = 1 if W < 2.2 else max(2, round(2 * W / 2.9))
    inset = .9 if W > 3 else .3
    for e in np.linspace(-1, 1, many) if many > 1 else [0.0]:
        t = (.18 if steel else .3) if many > 1 else W - .35
        beam(M, b, q, lambda k: e * (b.wide(k) - inset) - t, lambda k: e * (b.wide(k) - inset) + t, -d, -.22, kind, top=False, ends=False)
        if steel:
            beam(M, b, q, lambda k: e * (b.wide(k) - inset) - t * 2, lambda k: e * (b.wide(k) - inset) + t * 2, -d, -d + .05, kind, ends=False)
    lie(M, b, s, lambda k: -b.wide(k), lambda k: b.wide(k), -.24, BLANK, up=False)
    for v0, v1, _ in both(b, -.02, .3):
        beam(M, b, s, v0, v1, -.26, KERB if b.road is not None and not b.rail else .02, BLANK)
    for p in _stands(b, _bay(b)):
        if s0 + 2 < p < s1 - 2:
            _bent(M, b, p, d, rng=rng)
    fast = any(q[2] in ("motorway", "trunk") for q in b.lines)
    railing(M, b, b.more.get("rail") or ("rails" if b.rail else "jersey" if fast else "bars" if b.road is None else ("rails" if rng.random() < .5 else "bars")))


def lookout(M, b, where, rng):
    """A platform that juts out over a drop: level, on two steel beams that struts hold from the rock, with a rail all round."""
    s, L, e = _stations(b), b.length, b.more["juts"]
    W = float(np.median(b.half))
    d = float(np.clip(L / 26, .3, .9))
    lie(M, b, s, lambda k: -b.wide(k), lambda k: b.wide(k), -.1, ACCENT, up=False)
    P = lambda q, v, y: (*(c := b.at(q, v))[:1], float(b.deck(q)) + y, c[1])
    for v in (-W * .7, W * .7):
        bar(M, P(0, v, -.1 - d / 2), P(L, v, -.1 - d / 2), .2, d, sort=K.ROLLED)
        root, tip = (0.0, L) if e else (L, 0.0)  # where it leaves the rock, and where it ends in the air
        along = np.linspace(root, tip, 60)
        over = np.array([float(b.deck(q) - b.ground(q)) for q in along])
        edge = along[int(np.argmax(over > 2.0))] if (over > 2.0).any() else root
        hang = abs(tip - edge)
        foot = edge - np.sign(tip - root) * .3
        for f in (.45, .8):
            bar(M, P(foot, v, -max(hang * f * .75, 1.5)), P(edge + (tip - edge) * f, v, -.1 - d), .16, .2)
    for q in np.arange(1, L, 2.0):
        bar(M, P(q, -W, -.2), P(q, W, -.2), .1, .16, sort=K.ROLLED)
    for v0, v1, _ in both(b, -.02, .1):
        beam(M, b, s, v0, v1, -.28, .03, ACCENT)
    railing(M, b, "bars")
    q = L - .1 if e else .1
    a, z = P(q, -W, .6), P(q, W, .6)
    M.bar(a, z, .02, 1.05, K.RAIL, size=.12)


def trestle(M, b, where, rng):
    """A road or a railway high up on steel: trusses under the deck, and braced towers of four legs that stand on blocks of concrete."""
    s = _stations(b)
    s0, s1 = _abutments(b)
    s0, s1 = min(s0, 4.0), max(s1, b.length - 4.0)
    high = float(np.median(b.y - b.low))
    if high < 7:
        return girder(M, b, where, rng)
    bay = float(np.clip(high * 1.1, 18, 48))
    deep = float(np.clip(bay / 6.5, 1.6, 7.2))
    _banks(M, b, s0, s1, .3, v=.25)
    lie(M, b, s, lambda k: -b.wide(k), lambda k: b.wide(k), -.24, BLANK, up=False)
    for v0, v1, _ in both(b, -.02, .3):
        beam(M, b, s, v0, v1, -.5, KERB if b.road is not None and not b.rail else .02, BLANK)
    at = [q for q in _stands(b, bay) if s0 + 4 < q < s1 - 4]
    edge = lambda q: float(b.wide(q)) * .8
    w = float(np.clip(deep / 15, .16, .5))
    for a, z in zip([s0, *at], [*at, s1]):
        for e in (-1, 1):
            _frame(M, b, a, z, max(deep * .95, 2.5), deep - .4, lambda q: e * edge(q), w, -deep)
        for q in np.linspace(a, z, max(2, round((z - a) / 6)) + 1):
            l, r, y = b.at(q, -edge(q)), b.at(q, edge(q)), float(b.deck(q))
            bar(M, (l[0], y - .6, l[1]), (r[0], y - .6, r[1]), w * .8, w * 1.8)
            bar(M, (l[0], y - deep, l[1]), (r[0], y - deep, r[1]), w * .7)
    for q in at:
        bed, top = _bed(b, q), float(b.deck(q)) - deep
        tall = top - bed
        if tall < 1.5:
            continue
        half, spread, leg = min(deep * .55, bay * .12), 1 + min(tall / 160, .3), float(np.clip(tall / 55, .28, .8))
        P = lambda i, e, f: (lambda c: (float(c[0]), bed + .9 + (tall - .9) * f, float(c[1])))(b.at(q + i * half * (1 + (1 - f) * .5), e * edge(q) * (1 + (1 - f) * (spread - 1))))
        many = max(1, round(tall / 13))
        F = np.linspace(0, 1, many + 1)
        for i, e in ((-1, -1), (-1, 1), (1, 1), (1, -1)):
            bar(M, P(i, e, 0), P(i, e, 1), leg)
            foot = P(i, e, 0)
            M.box((foot[0], foot[2]), _way(b, q), (leg * 1.8, leg * 1.8), bed - 1, bed + 1.1, BLANK, top=TRIM)
        for a, z in zip(F, F[1:]):
            for u, v in (((-1, -1), (-1, 1)), ((1, -1), (1, 1)), ((-1, -1), (1, -1)), ((-1, 1), (1, 1))):
                bar(M, P(*u, a), P(*v, z), leg * .4)
                bar(M, P(*v, a), P(*u, z), leg * .4)
                bar(M, P(*u, z), P(*v, z), leg * .5)
    railing(M, b, b.more.get("rail") or "rails")


def anchorage(M, b, where, rng):
    """The block of masonry that a great bridge's cables are made fast in, with the road over it."""
    s = _stations(b)
    bed = np.array([_bed(b, q) for q in s])
    for side in (1, -1):
        stand(M, b, s, lambda q: side * b.wide(q), bed, b.deck(s) - .2, BLANK, side)
        for f in (.33, .66, .97):  # courses that stand out a little
            h = float(np.median(bed)) + (float(np.median(b.deck(s))) - float(np.median(bed))) * f
            a, z = b.at(1.0, side * (b.wide(1.0) + .1)), b.at(b.length - 1, side * (b.wide(b.length - 1) + .1))
            if h > bed.max() + 1:
                bar(M, (a[0], h, a[1]), (z[0], h, z[1]), .5, .9, TRIM)
    for e, way in ((0.0, -1), (b.length, 1)):
        l, r = b.at(e, -b.wide(e)), b.at(e, b.wide(e))
        M.upright(*((r, l) if way < 0 else (l, r)), _bed(b, e), b.deck(e) - .2, b.deck(e) - .2, BLANK)
    for v0, v1, _ in both(b, -.02, .3):
        beam(M, b, s, v0, v1, -.5, KERB if b.road is not None and not b.rail else .02, BLANK)
    railing(M, b, "parapet")


def _frame(M, b, s0, s1, panel, high, v, w=.32, low=0.0, sway=False, bow=False):
    """One side of a truss: chords, posts and diagonals. A bow has its top chord curved down to its ends."""
    k = max(2, 2 * round((s1 - s0) / panel / 2))
    s = np.linspace(s0, s1, k + 1)
    top = np.array([low + high * (math.sqrt(max(1 - (2 * i / k - 1) ** 2, 0)) if bow else 1) for i in range(k + 1)])
    P = lambda i, h: (lambda c: (float(c[0]), float(b.deck(s[i])) + h, float(c[1])))(b.at(s[i], v if np.isscalar(v) else v(s[i])))
    for i in range(k):
        bar(M, P(i, low), P(i + 1, low), w, w * 1.4)
        if bow or 0 < i < k - 1:
            bar(M, P(i, top[i]), P(i + 1, top[i + 1]), w * 1.15, w * 1.5)
        elif i == 0:
            bar(M, P(0, low), P(1, top[1]), w * 1.1, w * 1.4)
        else:
            bar(M, P(k - 1, top[k - 1]), P(k, low), w * 1.1, w * 1.4)
        if not bow and 0 < i < k - 1:
            bar(M, *((P(i, top[i]), P(i + 1, low)) if i < k / 2 else (P(i, low), P(i + 1, top[i + 1]))), w * .55, w * .8)
        if 0 < i < k and top[i] - low > .6:
            bar(M, P(i, low), P(i, top[i]), w * (.35 if bow else .7), w * (.35 if bow else .8))
    return s, top


def truss(M, b, where, rng):
    """A steel truss either side of the deck, tied across overhead where it is tall enough to pass under."""
    s0, s1 = 0.4, b.length - .4
    bay = b.length / max(1, math.ceil(b.length / 75))
    big = bay > 28 or b.rail
    high = float(np.clip(bay / 7.5, 5.8 if big else 1.6, 11))
    at = [s0, *_stands(b, bay, s0, s1), s1]
    edge = lambda q: b.wide(q) + .1
    for p, q in zip(at, at[1:]):
        for side in (1, -1):
            s, top = _frame(M, b, p + .1, q - .1, 5.5 if big else 2.4, high, lambda k: side * edge(k), .34 if big else .2, -.3)
        if big:
            for i in range(1, len(s) - 1):
                h = float(b.deck(s[i])) + top[i]
                l, r = b.at(s[i], -edge(s[i])), b.at(s[i], edge(s[i]))
                bar(M, (l[0], h, l[1]), (r[0], h, r[1]), .22, .4)
                if i < len(s) - 2:
                    r2, l2 = b.at(s[i + 1], edge(s[i + 1])), b.at(s[i + 1], -edge(s[i + 1]))
                    y2 = float(b.deck(s[i + 1])) + top[i + 1]
                    bar(M, (l[0], h, l[1]), (r2[0], y2, r2[1]), .1, .1)
                    bar(M, (r[0], h, r[1]), (l2[0], y2, l2[1]), .1, .1)
    for p in at[1:-1]:
        _bent(M, b, p, .9, float(b.wide(p)) + .4, rng=rng)
    _under(M, b)
    railing(M, b, "rails")


def _under(M, b, deep=.7, kind=ACCENT):
    """The floor beams of a deck hung between two sides."""
    s = _stations(b)
    lie(M, b, s, lambda k: -b.wide(k), lambda k: b.wide(k), -.24, kind, up=False)
    for v0, v1, _ in both(b, -.02, .22):
        beam(M, b, s, v0, v1, -.3, KERB if b.road is not None and not b.rail else .02, kind)
    for q in np.linspace(.5, b.length - .5, max(2, round(b.length / 5))) if b.length < 900 else []:
        l, r = b.at(q, -b.wide(q)), b.at(q, b.wide(q))
        h = float(b.deck(q)) - .22 - deep / 2
        bar(M, (l[0], h, l[1]), (r[0], h, r[1]), .25, deep)
    for a, z, f in ((0, min(1.5, b.length / 8), 1), (b.length - min(1.5, b.length / 8), b.length, 0)):
        k = np.array([a, z])
        for side in (1, -1):
            stand(M, b, k, lambda q: side * (b.wide(q) - .1), np.array([_bed(b, q) for q in k]), b.deck(k) - .25, BLANK, side)
        e = z if f else a
        l, r = b.at(e, -b.wide(e) + .1), b.at(e, b.wide(e) - .1)
        M.upright(*((r, l) if f else (l, r)), _bed(b, e), b.deck(e) - .25, b.deck(e) - .25, BLANK)


def through(M, b, where, rng):
    """An arch that rises over the deck and carries it on hangers."""
    s0, s1 = (.08 * b.length, .92 * b.length) if b.length > 260 else (.4, b.length - .4)
    high = (s1 - s0) * (b.more.get("high") or .17)
    k = 2 * max(5, round((s1 - s0) / 14))
    s = np.linspace(s0, s1, k + 1)
    y = 4 * high * (s - s0) * (s1 - s) / (s1 - s0) ** 2
    big = b.length > 260
    w = float(np.clip((s1 - s0) / 90, .5, 2.2))
    for side in (1, -1):
        p = b.at(s, (side * (b.wide(s) + w / 2 + .1)))
        Q = np.column_stack([p[:, 0], b.deck(s) + y, p[:, 1]])
        T = Q + [0, high * .16 + 3, 0] * (1 + .35 * np.abs(2 * (s - s0) / (s1 - s0) - 1))[:, None] if big else Q
        for i in range(k):
            bar(M, Q[i], Q[i + 1], w * .8, w)
            if big:
                bar(M, T[i], T[i + 1], w * .8, w)
                bar(M, Q[i], T[i], w * .5)
                bar(M, *((Q[i], T[i + 1]) if i < k / 2 else (T[i], Q[i + 1])), w * .45)
            if 0 < i and y[i] > 1.4:
                bar(M, (Q[i][0], float(b.deck(s[i])) - .3, Q[i][2]), Q[i], .12 if not big else .3)
        if big:
            bar(M, Q[-1], T[-1], w * .5)
    for i in range(1, k):
        if y[i] > 6.5:
            l, r = b.at(s[i], -b.wide(s[i]) - w / 2), b.at(s[i], b.wide(s[i]) + w / 2)
            h = float(b.deck(s[i])) + y[i]
            bar(M, (l[0], h, l[1]), (r[0], h, r[1]), w * .6)
    if big:  # its four stone towers
        for q in (s0, s1):
            for e in (-1, 1):
                p, d = b.at(q, e * (b.wide(q) + w + 2)), b.at(q + .5) - b.at(q - .5)
                M.box(p, d / np.hypot(*d), (7, 5), _bed(b, q), float(b.deck(q)) + high * .22 + 12, BLANK, top=TRIM)
        for p in [q for q in _stands(b, 45) if q < s0 - 6 or q > s1 + 6]:
            _bent(M, b, p, 2.4, rng=rng)
    _under(M, b, 1.2 if big else .7)
    railing(M, b, "rails")


def cantilever(M, b, where, rng):
    """Two great steel frames, tall over their piers and low between."""
    L, w = b.length, .55
    a, z = .22 * L, .78 * L
    k = 2 * round(L / 16)
    s = np.linspace(.4, L - .4, k + 1)
    tall = float(np.clip(L / 13, 9, 45))
    y = 5.5 + tall * np.maximum(np.exp(-np.abs(s - a) / (.09 * L)), np.exp(-np.abs(s - z) / (.09 * L)))
    for side in (1, -1):
        p = b.at(s, (side * (b.wide(s) + .5)))
        Q, T = np.column_stack([p[:, 0], b.deck(s) - .4, p[:, 1]]), np.column_stack([p[:, 0], b.deck(s) + y, p[:, 1]])
        for i in range(k):
            bar(M, Q[i], Q[i + 1], w, w * 1.3)
            bar(M, T[i], T[i + 1], w, w * 1.3)
            bar(M, *((T[i], Q[i + 1]) if (s[i] - a) * (s[i] - z) * (1 if s[i] < L / 2 else -1) > 0 else (Q[i], T[i + 1])), w * .6)
            bar(M, Q[i], T[i], w * .7)
        bar(M, Q[-1], T[-1], w * .7)
    for i in range(0, k + 1):
        l, r = b.at(s[i], -b.wide(s[i]) - .5), b.at(s[i], b.wide(s[i]) + .5)
        for h in (float(b.deck(s[i])) + y[i], float(b.deck(s[i])) + 6) if y[i] > 9 else (float(b.deck(s[i])) + y[i],):
            bar(M, (l[0], h, l[1]), (r[0], h, r[1]), w * .6, w * .8)
    for q in (a, z):
        for side in (1, -1):
            p = b.at(q, side * (float(b.wide(q)) + .5))
            o.lathe(M, tuple(p), [(.7, float(b.deck(q)) + float(np.interp(q, s, y))), (.4, float(b.deck(q)) + float(np.interp(q, s, y)) + 2.2), (.05, float(b.deck(q)) + float(np.interp(q, s, y)) + 4)], 10, ACCENT)
        M.box(b.at(q), _way(b, q), (2.6, float(b.wide(q)) + 1.8), _bed(b, q), float(b.deck(q)) - 1.1, BLANK, top=TRIM)
    _under(M, b, .9)
    railing(M, b, "bars")


def _way(b, s):
    d = b.at(min(s + .5, b.length)) - b.at(max(s - .5, 0))
    return d / max(np.hypot(*d), 1e-6)


def _gate(b, s, high, w, thick):
    """A stone tower across the deck, with a pointed way through for each half of the road."""
    y, bed = float(b.deck(s)), _bed(b, s)
    W = float(b.wide(s))
    many = 2 if W > 6 else 1
    out = shapely.Polygon([(-W - w, bed), (W + w, bed), (W + w * .8, y + high), (-W - w * .8, y + high)])
    for i in range(many):
        c, h = ((i + .5) / many * 2 - 1) * W, W / many - (w * .3 if many > 1 else -.05)
        spring = y + high * .5
        curve = [(c + h * math.cos(t) * 1.0, spring + 1.5 * h * math.sin(t) ** .9) for t in np.linspace(0, math.pi, 13)[1:-1]]
        out = out.difference(shapely.Polygon([(c - h, y - .3), (c + h, y - .3), (c + h, spring), *curve, (c - h, spring)]))
    return out


def _main(b, share: float, most: float) -> tuple[float, float, float]:
    """Where two towers stand and how far back their cables reach: the widest opening lies over the water, if there is any."""
    L = b.length
    if (legs := b.more.get("legs")):  # as measured
        side = b.more.get("side") or .3 * (legs[1] - legs[0])
        return legs[0], legs[1], min(side, legs[0] - .3, L - legs[1] - .3)
    on = b.more.get("on")
    mid, wide = L / 2, L
    if on is not None and on.any():
        q = b.s[on]
        mid, wide = float(q[0] + q[-1]) / 2, float(q[-1] - q[0])
    main = b.more.get("main") or min((1 - 2 * share) * L, most, max(1.05 * wide, .45 * min(L, most)))
    side = b.more.get("side") or share / (1 - 2 * share) * main
    main = min(main, L - 2)
    mid = float(np.clip(mid, main / 2 + min(side, (L - main) / 2) + .3, L - main / 2 - min(side, (L - main) / 2) - .3)) if main + 2 * side < L else L / 2
    return mid - main / 2, mid + main / 2, min(side, mid - main / 2 - .3, L - mid - main / 2 - .3)


def _approach(M, b, a, z, deep=1.2, rng=None):
    """Piers under what of a long deck hangs from nothing."""
    for lo, hi in ((0, a), (z, b.length)):
        if hi - lo > 24:
            for q in _stands(b, 34, lo, hi):
                _bent(M, b, q, deep, rng=rng)


def suspension(M, b, where, rng):
    """Two towers, a cable each side hung between them, and the deck hung from that."""
    L = b.length
    if L > 260:
        from . import greats
        return greats.suspension(M, b, where, rng)
    t0, t1, back = _main(b, .22 if L > 160 else .12, 1300)
    main, far = t1 - t0, back > .2 * (t1 - t0)
    high = b.more.get("tower") or (b.more["legs"][2] if "legs" in b.more else float(np.clip(main / 9, 6, 160)))
    big = L > 260
    stone = b.more.get("towers") == "stone"
    edge = lambda q: b.wide(q) + (.35 if not big else .9)
    deep = float(np.clip(main / 130, .8, 7.5)) if big else .8
    leg = float(np.clip(high / 17, .45, 6.5))
    crest = {q: float(b.deck(q)) + high for q in (t0, t1)}
    r = float(np.clip(main / 2600, .05, .48))
    sag = high - max(1.6, .012 * main)
    k = 2 * max(8, round(main / (13 if big else 5) / 2))
    s = np.linspace(t0, t1, k + 1)
    u = (s - t0) / main
    base = crest[t0] * (1 - u) + crest[t1] * u
    y = base - 4 * sag * u * (1 - u) + (4 * u * (1 - u)) * np.maximum(0, (b.deck(s) + 1.2) - (base - sag)).max() * 1.0
    side_k = max(3, round(back / (13 if big else 5)))
    for side in (1, -1):
        at = lambda q, h: (lambda p: (float(p[0]), float(h), float(p[1])))(b.at(q, side * float(edge(q))))
        rope(M, [at(q, h) for q, h in zip(s, y)], r)
        for a, z in ((t0, t0 - back), (t1, t1 + back)):
            q = np.linspace(a, z, side_k + 1)
            f = (q - a) / (z - a)
            foot = float(b.deck(z)) + (1.0 if far else -.2)
            h = crest[a] * (1 - f) + foot * f - 4 * .035 * abs(z - a) * f * (1 - f)
            rope(M, [at(p, e) for p, e in zip(q, h)], r)
            if far:
                for p, e in zip(q[1:-1], h[1:-1]):
                    if e - float(b.deck(p)) > .6:
                        bar(M, at(p, b.deck(p) - .2), at(p, e), r * .35 + .03)
        for q, h in zip(s[1:-1], y[1:-1]):
            bar(M, at(q, b.deck(q) - .2), at(q, h), r * .35 + .03)
        if b.more.get("stays"):  # Roebling's extra ropes, fanned out from the towers
            for a in (t0, t1):
                for d in np.linspace(.05, .26, 9) * main:
                    for sign in (-1, 1):
                        q = a + d * sign
                        if .5 < q < L - .5:
                            bar(M, at(a, crest[a] - .4), at(q, b.deck(q)), .07)
        if big:
            j = np.linspace(t0 - back, t1 + back, 2 * round((main + 2 * back) / 15 / 2) + 1)
            for p, q in zip(j, j[1:]):
                bar(M, at(p, b.deck(p) - deep), at(q, b.deck(q) - deep), .5, .7)
                bar(M, at(p, b.deck(p) - .3), at(q, b.deck(q) - .3), .5, .7)
            for i, (p, q) in enumerate(zip(j, j[1:])):
                bar(M, *((at(p, b.deck(p) - deep), at(q, b.deck(q) - .3)) if i % 2 else (at(p, b.deck(p) - .3), at(q, b.deck(q) - deep))), .32, .4)
    for q in (t0, t1):
        y0, bed = float(b.deck(q)), _bed(b, q)
        if stone:
            thick = float(np.clip(high / 5, 2.4, 11))
            w = float(np.clip(high / 9, 1.6, 6))
            plate(M, b, q, _gate(b, q, high, w, thick), thick, BLANK)
            for lo, hi, more in ((y0 + high - high * .06, y0 + high, .5), (y0 + high * .47, y0 + high * .5, .25), (y0 - 1.6, y0 - .4, .5)):
                W = float(b.wide(q)) + w * .9 + more
                if lo > y0 + high * .8 or lo < y0:
                    M.box(b.at(q), _way(b, q), (thick / 2 + more, W), lo, hi, TRIM, under=True)
                else:
                    for e in (-1, 1):
                        M.box(b.at(q, e * (W - w / 2)), _way(b, q), (thick / 2 + more, w / 2 + more * .5), lo, hi, TRIM, under=True)
            continue
        out = float(edge(q))
        for e in (-1, 1):
            foot, head = b.at(q, e * (out + leg * .5)), b.at(q, e * out)
            for lo, hi, f in ((0, .34, 1), (.34, .68, .86), (.68, 1.0, .72)):
                a, z = y0 - 1 + (high + 1.6) * lo, y0 - 1 + (high + 1.6) * hi
                c = foot * (1 - lo) + head * lo
                M.box(c, _way(b, q), (leg * .62 * f, leg * .5 * f), a, z, ACCENT)
            M.box(foot, _way(b, q), (leg * .8, leg * .8), bed, y0 - 1, BLANK, top=TRIM)
            M.box(head, _way(b, q), (leg * .55, leg * .5), y0 + high + .6, y0 + high + .6 + leg * .35, ACCENT)
        ties = [1.0, .76, .52, .28] if high > 100 else [1.0, .74, .5] if high > 60 else [1.0, .55] if high > 22 else [.94]
        l, z = b.at(q, -out), b.at(q, out)
        for f in ties:
            h = y0 + high * f
            if h - y0 > 5.2:
                bar(M, (l[0], h, l[1]), (z[0], h, z[1]), leg * .7, leg * .95)
        if big:
            M.box(b.at(q), _way(b, q), (leg * 1.6, out + leg * 1.6), bed, max(bed + 1, min(b.more.get("water", bed) + 5, y0 - deep - 4)), BLANK, top=TRIM)
            bar(M, (l[0], y0 - deep - 1, l[1]), (z[0], y0 - deep - 1, z[1]), leg * .8, leg)
    if big:
        for q in (t0 - back, t1 + back):  # the anchorages
            q = float(np.clip(q, .03 * main, L - .03 * main))
            M.box(b.at(q), _way(b, q), (.03 * main, float(edge(q)) + 1.5), _bed(b, q), float(b.deck(q)) - .5, BLANK, top=TRIM)
        _approach(M, b, t0 - back - .04 * main, t1 + back + .04 * main, 1.6, rng)
    _under(M, b, 1.0 if not big else 1.6)
    railing(M, b, "bars" if L < 260 else "rails")


def rope_bridge(M, b, where, rng):
    """A footbridge that hangs from its own handrails."""
    s = np.linspace(0, b.length, max(6, round(b.length / 2.5)) + 1)
    for side in (1, -1):
        at = lambda q, h: (lambda p: (float(p[0]), float(b.deck(q)) + h, float(p[1])))(b.at(q, side * float(b.wide(q))))
        dip = lambda q: 1.15 + 1.1 * (2 * q / b.length - 1) ** 2
        rope(M, [at(q, dip(q)) for q in s], .03, IRON)
        rope(M, [at(q, -.08) for q in s], .03, IRON)
        for q in np.arange(.6, b.length, 1.2):
            bar(M, at(q, -.08), at(q, dip(q)), .02, kind=IRON)
        for q in (.1, b.length - .1):
            bar(M, at(q, -2), at(q, 2.6), .28, kind=TIMBER, ends=True)
    lie(M, b, _stations(b), lambda k: -b.wide(k), lambda k: b.wide(k), -.06, TIMBER, up=False)


def stayed(M, b, where, rng):
    """Straight cables fanned out from one tower or two."""
    L = b.length
    one = b.more.get("towers") == "one" or L < 170
    at = [.36 * L] if one else [.22 * L, .78 * L]
    d = 1.0 if L < 200 else 2.4
    for a in at:
        reach = max(a if a < L / 2 else L - a, (L - a if one else L / 2 - a) if a < L / 2 else a - L / 2)
        high = b.more.get("tower") or float(np.clip(reach * .52, 9, 170))
        y0, leg = float(b.deck(a)), float(np.clip(high / 22, .45, 4))
        out = float(b.wide(a)) + leg
        top = b.at(a)
        for e in (-1, 1):  # two legs leaning together
            foot, knee = b.at(a, e * out * 1.12), b.at(a, e * out)
            bar(M, (foot[0], _bed(b, a), foot[1]), (knee[0], y0, knee[1]), leg, leg * 1.3, TRIM)
            bar(M, (knee[0], y0, knee[1]), (*(top + (knee - top) * .1)[:1], y0 + high * .72, (top + (knee - top) * .1)[1]), leg, leg * 1.25, TRIM)
        M.box(top, _way(b, a), (leg * .7, leg * .62), y0 + high * .68, y0 + high, TRIM)
        for way, end in ((-1, 0.0 if a < L / 2 or one else L / 2), (1, L if one or a > L / 2 else L / 2)):
            n = max(4, min(16, round(abs(end - a) / 9)))
            for i in range(1, n + 1):
                q = a + (end - a) * (i / n) * .97
                h = y0 + high * (.7 + .28 * i / n)
                for e in (-1, 1):
                    p = b.at(q, e * (float(b.wide(q)) - .15))
                    bar(M, (p[0], float(b.deck(q)), p[1]), (top[0], h, top[1]), .13 if L > 150 else .07, kind=SHEET)
        bar(M, (*b.at(a, -out)[:1], y0 - d - .6, b.at(a, -out)[1]), (*b.at(a, out)[:1], y0 - d - .6, b.at(a, out)[1]), leg, leg, TRIM)
    s = _stations(b)
    q = s
    lie(M, b, q, lambda k: -b.wide(k) * .55, lambda k: b.wide(k) * .55, -d, BLANK, up=False)
    for side in (1, -1):  # a wing that thins to the edge
        a, z = b.at(q, (side * b.wide(q) * .55)), b.at(q, (side * b.wide(q)))
        y = b.deck(q)
        for i in range(len(q) - 1):
            f = [np.array([a[i][0], y[i] - d, a[i][1]]), np.array([a[i + 1][0], y[i + 1] - d, a[i + 1][1]]), np.array([z[i + 1][0], y[i + 1] - .35, z[i + 1][1]]), np.array([z[i][0], y[i] - .35, z[i][1]])]
            n = np.cross(f[1] - f[0], f[2] - f[1])
            n /= max(np.linalg.norm(n), 1e-9)
            if n[1] > 0:
                n, f = -n, f[::-1]
            M.face([tuple(k.tolist()) for k in f], tuple(n.tolist()), BLANK)
    for v0, v1, _ in both(b, 0, .3):
        beam(M, b, s, v0, v1, -.36, KERB if b.road is not None else .02, BLANK)
    _banks(M, b, min(3, L / 10), L - min(3, L / 10), .4, v=.2)
    railing(M, b, "bars" if L < 260 else "rails")


def boardwalk(M, b, where, rng):
    """Planks on posts, low over a marsh or a beach."""
    s = _stations(b)
    lie(M, b, s, lambda k: -b.wide(k), lambda k: b.wide(k), -.05, TIMBER, up=False)
    high = float(np.median(b.y - b.low))
    for v0, v1, _ in both(b, .02, .1):
        beam(M, b, s, v0, v1, -.26, -.01, TIMBER)
        for q in np.linspace(.2, b.length - .2, max(2, round(b.length / 2.6))):
            _post(M, b, q, (v0(q) + v1(q)) / 2, .07, .07, float(b.ground(q)) - float(b.deck(q)) - .8, 1.05 if high > .8 else 0, TIMBER)
    if high > .8:
        railing(M, b, "timber")


def timber(M, b, where, rng):
    """A small wooden bridge on two logs."""
    s = _stations(b)
    for v in (-.62, .62):
        beam(M, b, s, lambda k: v * b.wide(k) - .16, lambda k: v * b.wide(k) + .16, -.45, -.05, TIMBER, top=False)
    lie(M, b, s, lambda k: -b.wide(k), lambda k: b.wide(k), -.05, TIMBER, up=False)
    for v0, v1, _ in both(b, 0, .12):
        beam(M, b, s, v0, v1, -.12, .02, TIMBER)
    for q in _stands(b, 8):
        for v in (-.62, .62):
            p = b.at(q, v * float(b.wide(q)))
            o.lathe(M, tuple(p), [(.17, _bed(b, q)), (.15, float(b.deck(q)) - .4)], 8, TIMBER)
    railing(M, b, "timber")


def covered(M, b, where, rng):
    """Boarded sides and a roof, as in New England and the Alps."""
    W, high, L = float(np.median(b.half)) + .15, 4.3 if b.road is not None else 2.9, b.length
    s = _stations(b)
    _banks(M, b, min(1.2, L / 8), L - min(1.2, L / 8), .5)
    for q in _stands(b, 30):
        _pier(M, b, q, 1.6, float(b.deck(q)) - .9, .6, rng)
    for v0, v1, _ in both(b, -.15, .14):
        beam(M, b, s, v0, v1, -.75, high * .62, TIMBER, top=False)
        beam(M, b, s, v0, v1, high - .35, high, TIMBER, top=False)
        for q in np.linspace(.15, L - .15, max(2, round(L / 3.2))):
            _post(M, b, q, (v0(q) + v1(q)) / 2, .12, .1, high * .6, high, TIMBER, bare=True)
    lie(M, b, s, lambda k: -b.wide(k), lambda k: b.wide(k), -.5, TIMBER, up=False)
    ridge, over = high + W * .75, W + .55
    for side in (1, -1):
        a, r = b.at(s, side * over), b.at(s)
        y = b.deck(s)
        fall = math.hypot(over, ridge - high + .3)
        for i in range(len(s) - 1):
            f = [np.array([a[i][0], y[i] + high - .3, a[i][1]]), np.array([a[i + 1][0], y[i + 1] + high - .3, a[i + 1][1]]), np.array([r[i + 1][0], y[i + 1] + ridge, r[i + 1][1]]), np.array([r[i][0], y[i] + ridge, r[i][1]])]
            uv = [(s[i], fall), (s[i + 1], fall), (s[i + 1], 0.0), (s[i], 0.0)]
            n = np.cross(f[1] - f[0], f[2] - f[1])
            n /= max(np.linalg.norm(n), 1e-9)
            if n[1] < 0:
                n, f, uv = -n, f[::-1], uv[::-1]
            M.face([tuple(k.tolist()) for k in f], tuple(n.tolist()), PITCHED, uv)
            M.face([tuple((k - [0, .08, 0]).tolist()) for k in f[::-1]], tuple((-n).tolist()), TIMBER)
    for q in (.1, L - .1):
        y = 0.0
        shape = shapely.Polygon([(-W, high * .72), (W, high * .72), (W, high), (0, ridge - .1), (-W, high)])
        plate(M, b, q, shapely.affinity.translate(shape, 0, float(b.deck(q))), .12, TIMBER)


def _gothic(M, c, d, y, high, l, w):
    """A great stone tower with turrets at its corners, a way through it along d, tall pointed windows and a steep slate roof; y is the road's height."""
    n = np.array(o.out(d))
    top = y + high * .70
    corner = lambda f, e, more=0.0: c + d * f * (l + more) + n * e * (w + more)
    # the two fronts over the road, with the arch through them, and the flanks over the river
    way = shapely.Polygon([(-w * .62, y - 2), (w * .62, y - 2), *[(x, h) for x, h in o.arc(w * 1.24, y - 2, y + 10.5, 3, 12)[2:]]]).buffer(0)
    front = shapely.Polygon([(-w, y - 1.4), (w, y - 1.4), (w, top), (-w, top)]).difference(way)
    P = lambda v, h, f: (float(c[0] + n[0] * v + d[0] * f), float(h), float(c[1] + n[1] * v + d[1] * f))
    for f in (-1, 1):
        for g in triangles(shapely.geometry.polygon.orient(front, 1.0)):
            q = [P(v, h, f * l) for v, h in g]
            k = np.cross(np.subtract(q[1], q[0]), np.subtract(q[2], q[1]))
            if (k[0] * d[0] + k[2] * d[1]) * f < 0:
                q = q[::-1]
            M.face(q, (float(d[0] * f), 0.0, float(d[1] * f)), BLANK, [(((p[0] - c[0]) * n[0] + (p[2] - c[1]) * n[1]) * f + 80, 0.0) for p in q])
    ring = np.asarray(way.exterior.coords)
    for (v0, h0), (v1, h1) in zip(ring, ring[1:]):  # the vault
        if max(h0, h1) < y - 1.9:
            continue
        o.pane(M, [P(v0, h0, -l), P(v1, h1, -l), P(v1, h1, l), P(v0, h0, l)], BLANK, (2 * P((v0 + v1) / 2, 0, 0)[0] - P(0, 0, 0)[0], 2 * (h0 + h1) / 2 - (y + 4), 2 * P((v0 + v1) / 2, 0, 0)[2] - P(0, 0, 0)[2]))
    M.level([tuple(corner(f, e)) for f, e in ((-1, -1), (-1, 1), (1, 1), (1, -1))], top, TRIM)
    for a, wall, wide, road in ((corner(-1, 1), d, 2 * l, 0), (corner(1, -1), -d, 2 * l, 0), (corner(1, 1), -n, 2 * w, 1), (corner(-1, -1), n, 2 * w, 1)):
        wall = tuple(float(v) for v in wall)
        a = tuple(float(v) for v in a)
        if (np.array(o.out(wall)) @ (np.array(a) + np.array(wall) * wide / 2 - c)) < 0:  # its outside
            a, wall = o.at(a, wall, wide), (-wall[0], -wall[1])
        if not road:
            M.upright(a, o.at(a, wall, wide), y - 1.4, top, top, BLANK, u0=80)
        m = wide / 2
        o.lights(M, a, wall, m, wide * .46, y + high * (.30 if road else .10), y + high * (.42 if road else .27), 3, 3)
        o.lights(M, a, wall, m, wide * .40, y + high * .475 + .6, y + high * .60, 3 if road else 2, 3)
        for u in (m - wide * .33, m + wide * .33):
            for lo, hi in ((.33, .41), (.49, .57)):
                o.opening(M, a, wall, u, .95, y + high * lo, y + high * hi, 3, frame=.16)
        # a gable over the middle of each side, with a window in it
        g0, g1 = o.at(a, wall, m - wide * .2, .1), o.at(a, wall, m + wide * .2, .1)
        M.box(o.at(a, wall, m, -.9), wall, (wide * .2, 1.0), top - .2, top + high * .07, BLANK)
        o.pediment(M, g0, g1, top + high * .07, wide * .34, .06, .35, BLANK)
        o.lights(M, a, wall, m, wide * .24, top + .5, top + high * .065, 2, 3, o=.1)
        o.finial(M, o.at(a, wall, m), top + high * .07 + wide * .34, 1.6)
    box = [tuple(corner(f, e)) for f, e in ((-1, -1), (-1, 1), (1, 1), (1, -1))]
    if np.dot(o.out(np.subtract(box[1], box[0])), np.add(box[0], box[1]) / 2 - c) < 0:
        box = box[::-1]
    for f, h, out in ((.275, .7, .45), (.445, .7, .5), (.625, .8, .6)):
        o.cornice(M, box, y + high * f, h, out, True)
    o.battlements(M, box, top, 1.5, .45, True, BLANK, 1.5)
    for f in (-1, 1):
        for e in (-1, 1):
            t = tuple(corner(f, e))
            r = 1.75
            o.lathe(M, t, [(r * 1.12, y - 1.4), (r * 1.12, y + 1.2), (r, y + 1.6), (r, top + high * .055)], 8, BLANK, start=math.pi / 8)
            for k in (.275, .445, .625):
                o.lathe(M, t, [(r, y + high * k - .7), (r * 1.2, y + high * k - .2), (r * 1.2, y + high * k), (r, y + high * k + .1)], 8, TRIM, start=math.pi / 8)
            up = top + high * .055
            o.lathe(M, t, [(r, up - .5), (r * 1.25, up), (r * 1.25, up + .5), (r * .95, up + .6), (r * .5, up + high * .09), (.08, up + high * .19)], 8, TRIM, start=math.pi / 8)
            o.lathe(M, t, [(.05, up + high * .185), (.22, up + high * .195), (.05, up + high * .205), (.02, up + high * .23)], 6, GILT)
            for k in (.2, .37, .54, .69):  # slits
                for way1 in (d * f, n * e):
                    at = np.array(t) + np.asarray(way1) * r * .93
                    M.box(tuple(at), tuple(o.out(way1)), (.16, .06), y + high * k, y + high * k + 1.9, IRON)
    apex = y + high * 1.03
    base, peak = o.square(tuple(c), tuple(d), l - 1.0, w - 1.0), o.square(tuple(c), tuple(d), l * .16, w * .3)
    lo, hi = top + .1, apex
    for i in range(4):
        j = (i + 1) % 4
        o.pane(M, [(*base[i][:1], lo, base[i][1]), (*base[j][:1], lo, base[j][1]), (*peak[j][:1], hi, peak[j][1]), (*peak[i][:1], hi, peak[i][1])], PITCHED, (c[0], lo, c[1]))
    o.lantern(M, tuple(c), 1.3, apex - .3, high * .12, 8, SHEET)
    o.vane(M, tuple(c), apex + high * .115, 3.0)


def towers(M, b, where, rng):
    """Tower Bridge: two stone towers with a high walk between them, and chains to the banks."""
    L = b.length
    a, z = .385 * L, .655 * L
    if len(at := sorted(b.more.get("piers") or [])) == 2 and at[1] - at[0] > .15 * L:
        a, z = at
    high, W = b.more.get("tower") or 40.0, float(np.median(b.half))
    for q in (a, z):
        y, bed, d = float(b.deck(q)), _bed(b, q), np.asarray(_way(b, q), float)
        c = b.at(q)
        M.box(c, d, (9, W + 8), bed, y - 1.4, BLANK, top=TRIM)
        for e in (-1, 1):  # cutwaters
            o.lathe(M, tuple(b.at(q, e * (W + 8))), [(9, bed), (9, y - 1.6), (8.2, y - 1.4), (0, y - 1.35)], 6, BLANK)
        _gothic(M, c, d, y, high, 6.4, W + 1.0)
    ends = max(4.0, a - 98), min(L - 4, z + 98)
    for q in ends:  # a lesser gate at either bank
        y, bed, d = float(b.deck(q)), _bed(b, q), _way(b, q)
        gate = shapely.Polygon([(-W - 3, bed), (W + 3, bed), (W + 3, y + 13), (-W - 3, y + 13)]).difference(shapely.Polygon([(-W + .6, y - .3), (W - .6, y - .3), (W - .6, y + 5.5), (0, y + 8.5), (-W + .6, y + 5.5)]))
        plate(M, b, q, gate, 8, BLANK)
        M.box(b.at(q), d, (4.4, W + 3.4), y + 12.4, y + 13.2, TRIM, under=True)
        o.tent(M, o.square(b.at(q), d, 3.6, W + 2.4), y + 13.2, (float(b.at(q)[0]), y + 19, float(b.at(q)[1])), SHEET)
        for e in (-1, 1):
            for f in (-1, 1):
                o.lathe(M, tuple(b.at(q + f * 3.8, e * (W + 2.8))), [(1.1, y - 1), (1.1, y + 14)], 8, BLANK)
                o.lathe(M, tuple(b.at(q + f * 3.8, e * (W + 2.8))), [(1.25, y + 14), (.1, y + 18)], 8, SHEET)
    s = np.linspace(a + 6, z - 6, 15)
    for side in (1, -1):
        for h in (high * .64, high * .64 + 3.6):
            for p, q in zip(s, s[1:]):
                l, r = b.at(p, side * W * .8), b.at(q, side * W * .8)
                bar(M, (l[0], float(b.deck(p)) + h, l[1]), (r[0], float(b.deck(q)) + h, r[1]), 3.0, .5)
        for i, (p, q) in enumerate(zip(s, s[1:])):
            l, r = b.at(p, side * W * .8), b.at(q, side * W * .8)
            h0, h1 = (high * .64, high * .64 + 3.6) if i % 2 else (high * .64 + 3.6, high * .64)
            bar(M, (l[0], float(b.deck(p)) + h0, l[1]), (r[0], float(b.deck(q)) + h1, r[1]), .35)
        for f, g in ((a - 7, ends[0]), (z + 7, ends[1])):
            q = np.linspace(f, g, 15)
            u = np.linspace(0, 1, 15)
            y = b.deck(q) + (high * .55) * (1 - u) + 11 * u - 4 * high * .22 * u * (1 - u)
            p = b.at(q, side * (W + .4))
            for lift in (0, 1.9):
                for i in range(14):
                    k0, k1 = (math.sin(math.pi * u[j]) * lift for j in (i, i + 1))
                    bar(M, (p[i][0], y[i] + k0, p[i][1]), (p[i + 1][0], y[i + 1] + k1, p[i + 1][1]), .5, .7)
            for i in range(1, 14):
                bar(M, (p[i][0], float(b.deck(q[i])), p[i][1]), (p[i][0], y[i], p[i][1]), .12)
    _under(M, b, 1.4)
    railing(M, b, "bars")


def canopy(M, b, where, rng):
    """A footbridge under a curved net of steel and glass."""
    girder(M, b, where, rng)
    s = np.linspace(.5, b.length - .5, max(8, round(b.length / 3)) + 1)
    u = s / b.length
    W = b.wide(s)
    high = 4.2 + 2.6 * np.sin(u * math.pi)
    k = np.linspace(0, math.pi, 9)
    P = np.zeros((len(s), 9, 3))
    for j, a in enumerate(k):
        p = b.at(s, (np.cos(a) * W * 1.7))
        P[:, j] = np.column_stack([p[:, 0], b.deck(s) + 1.6 + np.sin(a) * high, p[:, 1]])
    for i in range(len(s)):
        for j in range(8):
            bar(M, P[i, j], P[i, j + 1], .1)
            if i:
                bar(M, P[i - 1, j], P[i, j + (i % 2)], .08)


def opening(M, b, where, rng):
    """Leaves that turn up on their piers to let ships by (bascule.py)."""
    from .bascule import bascule
    bascule(M, b, where, rng)


MAKE = {"arch": arch, "bascule": opening, "lookout": lookout, "ribs": ribs, "beam": girder, "truss": truss, "trestle": trestle, "anchorage": anchorage, "suspension": suspension, "rope": rope_bridge, "stayed": stayed, "through": through, "cantilever": cantilever,
        "boardwalk": boardwalk, "timber": timber, "covered": covered, "towers": towers, "canopy": canopy, "ribbon": girder}


def feet(b) -> list:
    """The ground its towers stand on and overhang, where a laser from above sees steel and takes it for tall trees."""
    if b.kind not in ("suspension", "stayed", "towers") or b.length < 80:
        return []
    at = b.more.get("piers") if b.kind == "towers" else _main(b, .22, 1300)[:2]
    return [shapely.Point(*b.at(s)).buffer(1.7 * float(np.median(b.half)) + 7) for s in at or []]


def raise_bridge(j, M, look, rng):
    """The deck, which goes with the streets. What carries it is `raise_all`'s."""
    from . import meets
    b = j.tags["bridge"]
    floor(M, b, j.where)
    meets.clear(M, b, (FLAGS, TRIM))
    return float(max(p[1] for p in M.P)), bool(b.more.get("seen")), True


def raise_all(w) -> None:
    """w.data["spans"]: what carries every bridge, as arrays for the bundle."""
    from .facades import FAMILIES, region
    from . import basins, elevated, farspans, fences, ghats, greats, greatwall, harbour, meets, necropolis, skyline, standing, things
    B = w.data.get("bridges") or []
    where = region(w.place, w.frame.lat, w.frame.lon, w.origin_elevation)
    out = K.Kit()
    for i, b in enumerate(B):
        M = K.Kit(K.skins(family(b, where, FAMILIES["church"])), b.more.get("water") if b.more.get("on") is not None else None)
        if b.more.get("timber"):
            M.wear[TIMBER] = (K.WOOD, b.more["timber"], 0)
        rng = np.random.default_rng(int(abs(b.c[0][0] * 7 + b.c[-1][1] * 13)) + i)
        (greats.MAKE.get(b.more.get("build")) or MAKE[b.kind])(M, b, where, rng)
        meets.clear(M, b)
        if least := things._away(w, *b.c[np.argmin(np.hypot(*b.c.T))]):  # Tower Bridge has half a million corners, and is two towers and a line from the London Eye
            K.lighter(M, least)
        out.join(M)
    elevated.stand(w, out)
    skyline.stand(w, out)
    harbour.moor(w)
    ghats.moor(w)
    harbour.stand(w, out)
    ghats.stand(w, out)
    fences.stand(w, out)
    basins.stand(w, out)
    if stood := things.stand(w, out):
        w.note("things told in parts", "surveyed", "whoever looked", ", ".join(dict.fromkeys(stood)))
    if far := farspans.stand(w, out):
        w.note("bridges on the horizon", "surveyed", "OpenStreetMap, Wikidata", ", ".join(far))
    necropolis.stand(w, out)
    standing.stand(w, out)
    greatwall.stand(w, out)
    w.data["spans"] = K.pack(out)
    if w.data["spans"] and any(s in (K.ROCK, K.STONE, K.RUBBLE) for s in np.unique(w.data["spans"].get("stuff", ()))):
        w.data["quarry"] = list(QUARRY.get("indiana" if (w.place.get("region") or w.place.get("state")) in LIMESTONE else where, ("cornish-granite", "granite-ashlar")))
    known = [b.name for b in B if b.name and b.more.get("build" if b.kind == "towers" else "main")]
    if B:
        w.note("what carries the bridges", "invented", "photocopy", "rivets, lacing, stone courses and railings follow the kind of bridge" + (f"; the towers, spans and trusses of {', '.join(dict.fromkeys(known))} have their published sizes" if known else ""))
