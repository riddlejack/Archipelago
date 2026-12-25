"""Stepped temple pyramids of Mexico and Guatemala: Chichen Itza, Teotihuacan, Tikal, Uxmal, El Tajin. A word of a place file (things.py).

They are terraces, one on the other, each with sunk panels in its face, and straight stairs that climb over all of them between two sloping rails. The temple on top is no two
places' alike and is told in blocks and walls. What was rebuilt stands sharp, and what was not is a slope of loose steps: `ruined` says of each side how far gone it is.

Where no place file tells one, `take` finds them on the map: an outline there called a pyramid or a temple of an old site is no house. It had stood as a hall 220 m long with
windows all round and a roof of sheet metal. How high it is and in how many terraces come from the map where somebody has drawn them, or else from how high such pyramids are.
"""

from __future__ import annotations

import math
import re

import numpy as np
import shapely

from . import kit as K
from .pyramid import into
from .slot import _shade

SIDES = {"front": (0, 1), "right": (1, 0), "back": (0, -1), "left": (-1, 0)}


def words(number, several, among, colour, size) -> dict:
    from .earth import No

    def shares(v):
        if not isinstance(v, dict) or not v or set(v) - set(SIDES):
            raise No("is a number from 0 to 1 for each of front, right, back and left")
        return {k: number(0, 1)(q) for k, q in v.items()}

    def stairs(v):
        may = {"sides": lambda q: [among(*SIDES)(s) for s in q] if isinstance(q, list) and 1 <= len(q) <= 4 else among(*SIDES)(q), "wide": size(60), "rail": number(0, 6), "out": number(0, 40), "step": number(.15, .6), "heads": lambda q: [among(*SIDES)(s) for s in q] if isinstance(q, list) else among(*SIDES)(q)}
        if not isinstance(v, dict) or not {"sides", "wide"} <= set(v) or set(v) - set(may):
            raise No('is {"sides": ["front", ...], "wide": metres, and if you like "rail" how wide its sloping rails are, "out" how far its foot stands before the lowest terrace, "step", '
                     'and "heads": the sides whose rails end below in a serpent\'s head}')
        return {k: may[k](q) for k, q in v.items()}
    return {"teocalli": ({"size": several(size(300), size(300)), "tall": size(120), "top": several(size(200), size(200)), "tiers": number(1, 20, True)},
                         {"at": several(number(-400, 400), number(-60, 850), number(-400, 400)), "batter": number(0, .8), "panels": number(0, 40, True), "band": number(0, .8), "stairs": stairs, "ruined": shares, "steps": among("plain", "framed"), "which": number(0, 99, True)})}


STAIR = 5.02  # in the place of a size of stones: one row of them to every step (viewer/src/oldstone.ts `crusted`)


def build(M, p: dict) -> tuple[float, float]:
    """Into the kit, in the axes of the thing; and the spot a `turn` goes round."""
    from .buildings import BLANK
    tone, size = M.wear[BLANK][1], float(p.get("stones", .36))
    rng = np.random.default_rng(7000 + int(p.get("which", 0)))
    at = [float(v) for v in p.get("at", (0, 0, 0))]
    (W, D), (tw, td), tall, n = map(float, p["size"]), map(float, p["top"]), float(p["tall"]), int(p["tiers"])
    batter, count, band = float(p.get("batter", .16)), int(p.get("panels", 0)), float(p.get("band", .3))
    framed = p.get("steps") == "framed"
    gone, s = p.get("ruined", {}), p.get("stairs") or {}
    P, N, U, C, G, F, T, S = [], [], [], [], [], [], [], []
    dark, light = (_shade(tone, k) for k in (.32, 1.18))
    studded = M.water - 200 if -1.65e4 < M.water <= -1.6e4 else M.water  # from a slope of boulders long ones stick out, that held what lay over them

    def quad(q, uv, tone=tone, water=M.water, slab=0.0, each=0.0):
        k = len(P)
        m = np.cross(np.subtract(q[1], q[0]), np.subtract(q[2], q[0]))
        m = m / max(float(np.linalg.norm(m)), 1e-9)
        P.extend(q); N.extend([tuple(m)] * 4); U.extend(uv); C.extend([tone] * 4); G.extend([slab or (each if M.water > -1.01e4 else 0) or size] * 4); F.extend([-1e4 if slab else water] * 4); S.extend([K.STONE if slab else K.LICHEN if studded == M.water else K.RUBBLE] * 4)
        T.extend([(k, k + 1, k + 2), (k, k + 2, k + 3)])
    h = tall / n
    sides = [s["sides"]] if isinstance(s.get("sides"), str) else s.get("sides", [])
    wide, rail, out = float(s.get("wide", 0)), float(s.get("rail", 0)), float(s.get("out", 0))
    for name, (dx, dz) in SIDES.items():
        far = dz != 0
        ruin = float(gone.get(name, 0))
        a = (dz, -dx)  # to the right as one looks at this side
        half = lambda i, w0=(W if far else D) / 2, w1=(tw if far else td) / 2: w0 + (w1 + (w0 - w1) / n - w0) * i / max(n - 1, 1) if n > 1 else w0
        deep = lambda i, w0=(D if far else W) / 2, w1=(td if far else tw) / 2: w0 + (w1 + (w0 - w1) / n - w0) * i / max(n - 1, 1) if n > 1 else w0
        pt = lambda u, y, d: (at[0] + a[0] * u + dx * d, at[1] + y, at[2] + a[1] * u + dz * d)
        def face(u0, u1, y0, y1, d0, d1, e0=0.0, e1=0.0, tone=tone, slab=0.0, each=0.0):
            """A stretch of wall from u0 to u1, its foot d0 and its top d1 from the middle; e0 and e1: how much less far its top reaches to either side"""
            quad([pt(u0, y0, d0), pt(u1, y0, d0), pt(u1 - e1, y1, d1), pt(u0 + e0, y1, d1)], [(u0, y0), (u1, y0), (u1 - e1, y1), (u0 + e0, y1)], tone, studded if abs(d0 - d1) > .3 * (y1 - y0) else M.water, slab, each)
        for i in range(n):
            y, w, d = i * h, half(i), deep(i)
            d2 = deep(i + 1) if i < n - 1 else (td if far else tw) / 2 - .5
            foot = .34 * h  # of a step in Teotihuacan's manner: a low slope, and on it an upright panel that hangs out over the slope and has a frame of flat slabs
            lean = .55 * foot - .22 if framed else batter * h
            nar = (w - lean) / w  # every upright joint leans in with the corners, by its share
            if ruin > .15:  # what fell was left as it lay: short lengths of wall, each worn back by its own measure, with the fill showing
                m = max(3, round(2 * w / 2.6))
                cut = np.linspace(-w, w, m + 1)
                loss = np.clip(rng.normal(.35, .3, m), 0, 1.1) * ruin * min(h, 2)
                low = np.clip(rng.normal(.25, .25, m), 0, .85) * ruin * h
                loss[[0, -1]] = low[[0, -1]] = 0
                deepest = float(loss.max()) + .05
                face(-w + deepest, w - deepest, y - .3, y + h - .02, d - deepest, d - lean - deepest, lean, lean)  # the fill
                for q in range(m):
                    face(cut[q], cut[q + 1], y - .3, y + h - low[q], d - loss[q] * .3, d - lean - loss[q], cut[q] * (nar - 1), cut[q + 1] * (1 - nar))
                    u0, u1 = (float(v) * nar for v in cut[q:q + 2])
                    quad([pt(u0, y + h - low[q], d - lean - loss[q]), pt(u1, y + h - low[q], d - lean - loss[q]), pt(u1, y + h, d2 - .4), pt(u0, y + h, d2 - .4)], [(cut[q], 0), (cut[q + 1], 0), (cut[q + 1], 1), (cut[q], 1)])
                continue
            if framed:
                on, sunk, beam, post = d - lean, .13, min(.30, .16 * h), .34
                slope, w1 = .55 * foot, w - .55 * foot
                face(-w, w, y - .3 * (i == 0), y + foot, d, d - slope, slope, slope)
                quad([pt(-w1, y + foot, d - slope), pt(w1, y + foot, d - slope), pt(w - lean, y + foot, on), pt(-w + lean, y + foot, on)], [(-w1, 0), (w1, 0), (w1, .2), (-w1, .2)], dark, slab=.6)
                edge = w - lean
                for y0, y1 in ((y + foot, y + foot + beam), (y + h - beam, y + h)):
                    face(-edge, edge, y0, y1, on, on, tone=_shade(tone, .74), slab=.62)
                for u0, u1 in ((-edge, -edge + post), (edge - post, edge)):
                    face(u0, u1, y + foot + beam, y + h - beam, on, on, tone=_shade(tone, .74), slab=.62)
                a0, a1, b0, b1 = -edge + post, edge - post, y + foot + beam, y + h - beam
                face(a0, a1, b0, b1, on - sunk, on - sunk)
                quad([pt(a0, b0, on), pt(a1, b0, on), pt(a1, b0, on - sunk), pt(a0, b0, on - sunk)], [(a0, 0), (a1, 0), (a1, sunk), (a0, sunk)], slab=.62)
                quad([pt(a1, b1, on), pt(a0, b1, on), pt(a0, b1, on - sunk), pt(a1, b1, on - sunk)], [(a0, 0), (a1, 0), (a1, sunk), (a0, sunk)], dark, slab=.62)
                for u, flip in ((a0, False), (a1, True)):
                    q = [pt(u, b0, on - sunk), pt(u, b0, on), pt(u, b1, on), pt(u, b1, on - sunk)]
                    quad(q if flip else q[::-1], [(0, b0), (sunk, b0), (sunk, b1), (0, b1)], slab=.62)
            elif not count:
                m = max(1, round(2 * w / 6))
                cut = np.linspace(-w, w, m + 1)
                slip = np.r_[0, rng.normal(0, .02, m - 1), 0]
                for q in range(m):
                    face(cut[q], cut[q + 1], y - .3 * (i == 0), y + h, d + slip[q], d - lean, cut[q] * (nar - 1), cut[q + 1] * (1 - nar))
            else:
                # the wall itself lies back; a band along its foot, one along its top and short piers between stand out from it, and leave the panels sunk
                sunk, hi, lo = min(.28, .12 * h), h * band * .8, h * band
                on = lambda t: d - lean * t / h
                tuck = lambda t: lean * t / h
                face(-w, w, y - .3 * (i == 0), y + lo, on(0), on(lo), tuck(lo), tuck(lo))
                w1, w2 = w - tuck(lo), w - tuck(h - hi)
                quad([pt(-w1, y + lo, on(lo)), pt(w1, y + lo, on(lo)), pt(w1 - sunk, y + lo, on(lo) - sunk), pt(-w1 + sunk, y + lo, on(lo) - sunk)], [(-w1, 0), (w1, 0), (w1, sunk), (-w1, sunk)])
                face(-w1 + sunk, w1 - sunk, y + lo, y + h - hi, on(lo) - sunk, on(h - hi) - sunk, tuck(h - hi) - tuck(lo), tuck(h - hi) - tuck(lo))
                face(-w2, w2, y + h - hi, y + h, on(h - hi) + .05, on(h) + .05, tuck(hi), tuck(hi))
                quad([pt(w2, y + h - hi, on(h - hi) + .05), pt(-w2, y + h - hi, on(h - hi) + .05), pt(-w2, y + h - hi, on(h - hi) - sunk), pt(w2, y + h - hi, on(h - hi) - sunk)], [(w2, 0), (-w2, 0), (-w2, sunk), (w2, sunk)])
                k = max(2, round(count * (1 - .55 * i / max(n - 1, 1))))  # fewer and narrower the higher up, which makes it look taller than it is
                pier = 2 * w1 / k * .32
                for c in np.linspace(-w1 + pier / 2, w1 - pier / 2, k + 1):
                    b0, b1 = c - pier / 2, c + pier / 2
                    first_, last_ = b0 < -w1 + .01, b1 > w1 - .01  # the two at the corners lean in with them
                    face(b0, b1, y + lo, y + h - hi, on(lo), on(h - hi), (w1 - w2) * first_, (w1 - w2) * last_)
                    for u, flip in [(b0, False)] * (not first_) + [(b1, True)] * (not last_):
                        q = [pt(u, y + lo, on(lo) - sunk), pt(u, y + lo, on(lo)), pt(u, y + h - hi, on(h - hi)), pt(u, y + h - hi, on(h - hi) - sunk)]
                        quad(q[::-1] if flip else q, [(0, lo), (sunk, lo), (sunk, h - hi), (0, h - hi)])
            wt = w - lean  # the walk along its top, mitred at the corners
            wn = wt - (d - lean - d2 + .4)
            quad([pt(-wt, y + h, d - lean + (.05 if count else 0)), pt(wt, y + h, d - lean + (.05 if count else 0)), pt(wn, y + h, d2 - .4), pt(-wn, y + h, d2 - .4)], [(-wt, 0), (wt, 0), (wt, 1), (-wt, 1)])
        if name in sides:
            first, last = deep(0) + out, deep(n - 1) - batter * h - .02
            m = max(2, round(tall / float(s.get("step", .27))))
            r, g = tall / m, (first - last) / m
            worn = rng.normal(0, .012 + .05 * ruin, (m, 2)).clip(-.12, .12)
            for i in range(m):
                y, d = i * r, first - i * g
                top, lip = y + r + worn[i, 0], min(.05, r * .2)
                face(-wide / 2, wide / 2, y - (.3 if i == 0 else .05), top - 2 * lip, d + worn[i, 1] - .02, d - .03, each=STAIR)
                face(-wide / 2, wide / 2, top - 2 * lip, top - lip, d - .03, d - .03, tone=dark, each=STAIR)  # the shade under the worn lip of each step, by which one counts them from far off
                face(-wide / 2, wide / 2, top - lip, top, d + worn[i, 1], d - .02, tone=light, each=STAIR)
                quad([pt(-wide / 2, y + r + worn[i, 0], d - .02), pt(wide / 2, y + r + worn[i, 0], d - .02), pt(wide / 2, y + r, d - g - .06), pt(-wide / 2, y + r, d - g - .06)], [(-wide / 2, 0), (wide / 2, 0), (wide / 2, g), (-wide / 2, g)], each=STAIR)
            for e in (-1, 1):  # its flanks, and the rails on them
                u0, u1 = e * wide / 2, e * (wide / 2 + rail)
                lift = .42 if rail else .02
                q = [pt(u1, -.3, first + .2), pt(u1, -.3, last), pt(u1, tall + lift, last), pt(u1, lift, first + .2)]
                quad(q if e > 0 else q[::-1], [(0, 0), (first - last, 0), (first - last, tall), (0, lift)] if e > 0 else [(0, lift), (first - last, tall), (first - last, 0), (0, 0)])
                if rail:
                    lo_, hi_ = min(u0, u1), max(u0, u1)
                    k = 12
                    for j in range(k):
                        t0, t1 = j / k, (j + 1) / k
                        f = lambda t: (tall * t + lift, first + .2 + (last - first - .2) * t)
                        (y0, d0), (y1, d1) = f(t0), f(t1)
                        quad([pt(lo_, y0, d0), pt(hi_, y0, d0), pt(hi_, y1, d1), pt(lo_, y1, d1)], [(lo_, y0), (hi_, y0), (hi_, y1), (lo_, y1)])
                    face(lo_, hi_, -.3, lift, first + .2, first + .2)
                    q = [pt(u0, 0, first + .2), pt(u0, 0, last), pt(u0, tall + lift, last), pt(u0, lift, first + .2)]
                    quad(q[::-1] if e > 0 else q, [(0, 0), (1, 0), (1, 1), (0, 1)])
                    if name in s.get("heads", ()):
                        _serpent(quad, pt, (u0 + u1) / 2, first + .2, max(rail * .62, .5))
    y = tall - .01
    b, c = tw / 2, td / 2
    quad([(at[0] - b, at[1] + y, at[2] + c), (at[0] + b, at[1] + y, at[2] + c), (at[0] + b, at[1] + y, at[2] - c), (at[0] - b, at[1] + y, at[2] - c)], [(0, 0), (tw, 0), (tw, td), (0, td)])
    into(M, P, N, U, C, G, F, T, S)
    return at[0], at[2]


def _serpent(quad, pt, u, d, r) -> None:
    """The head of a feathered serpent at the foot of a rail: a flat snout, its jaws wide open and the tongue out between them."""
    def loft(rings):
        for (d0, y0, a0, b0), (d1, y1, a1, b1) in zip(rings, rings[1:]):
            c0 = [(-a0, y0 - b0), (a0, y0 - b0), (a0 * .85, y0 + b0), (-a0 * .85, y0 + b0)]
            c1 = [(-a1, y1 - b1), (a1, y1 - b1), (a1 * .85, y1 + b1), (-a1 * .85, y1 + b1)]
            for i in range(4):
                j = (i + 1) % 4
                q = [pt(u + c0[i][0], c0[i][1], d0), pt(u + c1[i][0], c1[i][1], d1), pt(u + c1[j][0], c1[j][1], d1), pt(u + c0[j][0], c0[j][1], d0)]
                quad(q, [(d0, 0), (d1, 0), (d1, 1), (d0, 1)])
        e0, y0, a, b = rings[-1]
        quad([pt(u - a, y0 - b, e0), pt(u + a, y0 - b, e0), pt(u + a * .85, y0 + b, e0), pt(u - a * .85, y0 + b, e0)], [(0, 0), (1, 0), (1, 1), (0, 1)])
    k = r / .62
    loft([(d - .2, .95 * k, .62 * k, .55 * k), (d + .5 * k, 1.05 * k, .66 * k, .50 * k), (d + 1.1 * k, 1.10 * k, .60 * k, .34 * k), (d + 1.7 * k, 1.22 * k, .50 * k, .26 * k), (d + 1.95 * k, 1.42 * k, .36 * k, .14 * k)])  # the upper jaw, its snout turned up
    loft([(d - .2, .28 * k, .60 * k, .34 * k), (d + .8 * k, .26 * k, .58 * k, .28 * k), (d + 1.6 * k, .24 * k, .48 * k, .20 * k), (d + 1.85 * k, .24 * k, .38 * k, .12 * k)])
    loft([(d + .4 * k, .60 * k, .22 * k, .08 * k), (d + 1.9 * k, .56 * k, .18 * k, .06 * k), (d + 2.3 * k, .40 * k, .16 * k, .05 * k)])


LANDS = {"MX", "GT", "BZ", "HN", "SV"}
PYRAMID = re.compile(r"(?i)^((la|el|gran|great|the) )*(([\w'’]+ )?pyramid\b|p[ií]r[aá]mide\b)|^templo mayor$")
TEMPLE = re.compile(r"(?i)^((la|el|gran|great|the) )*(templo|temple)\b|^(templo|temple) [IVX]+\b|\b(temple|templo)( [IVX]+)?$")


OLD = re.compile(r"(?i)\b(palacio|palace|conjunto|estructura|structure|edificio|acr[oó]polis|juego de pelota|ball ?court|cuadr[aá]ngulo|plataforma|platform)\b")
LIME = "#a39b89"


def colour(w) -> str:
    """The highlands built of black and red stone out of their volcanoes, the Maya of limestone, which weathers grey."""
    return "#968878" if (getattr(w, "place", None) or {}).get("cc") == "MX" and w.frame.lon < -95 else LIME


def take(w, cc: str, gone: list) -> list:
    """Takes the stepped pyramids from the buildings, and gives back those of `gone`, the ruins, that are none."""
    from .necropolis import _box, _called, _name
    if cc not in LANDS:
        return gone
    near, gone = w.data.get("near") or {}, list(gone)
    old = {id(f) for f in gone}
    houses = [f for f in near.get("building", []) if f.geom.geom_type in ("Polygon", "MultiPolygon") and f.geom.area > 60 and not f.props.get("num_floors")]
    dead = shapely.union_all([f.geom.centroid.buffer(250) for f in houses if id(f) in old or f.geom.area > 400 and PYRAMID.search(_name(f))])
    done, out, stones = [], set(), [f for f in near.get("building", []) if id(f) in old]
    for f in houses:
        name = _name(f)
        if not (PYRAMID.search(name) or TEMPLE.search(name) and f.props.get("class") not in ("church", "chapel", "cathedral") and dead.contains(f.geom.centroid)):
            continue
        q = max(getattr(f.geom, "geoms", [f.geom]), key=lambda g: g.area)
        o, a, b, la, lb = _box(q)
        if lb < 6 or lb < .3 * la:
            continue
        parts = [(p.geom, float(p.props.get("height") or 0)) for p in near.get("building_part", []) if p.geom.representative_point().within(f.geom)]
        done.append({"kind": "teocalli", "poly": shapely.make_valid(q), "tall": max([h for _, h in parts] + [float(f.props.get("height") or 0)]), "parts": parts, "name": name, "called": _called(f), "of": f})
        out.add(id(f))
        within = {id(p) for p in near.get("building_part", []) if p.geom.representative_point().within(f.geom)}
        near["building_part"] = [p for p in near.get("building_part", []) if id(p) not in within]
    # what stands beside them with no word of what it is was no house either: the low stages of stone that line the squares and the streets
    big = shapely.union_all([q["poly"].buffer(350 if q["poly"].area > 5000 else 120) for q in done]) if done else None
    streets = shapely.STRtree([f.geom for f in near.get("segment", []) if f.props.get("class") in ("residential", "living_street", "tertiary", "secondary", "primary")]) if done else None
    for f in houses:
        if not done or id(f) in out or f.geom.area > 9000 or any(f.props.get(k) for k in ("class", "height")) or f.props.get("subtype") and not OLD.search(_name(f)) or not big.contains(f.geom.centroid):
            continue
        q = max(getattr(f.geom, "geoms", [f.geom]), key=lambda g: g.area)
        o, a, b, la, lb = _box(q)
        if len(streets.query(q, predicate="dwithin", distance=25)) or lb < 7:
            continue
        if q.area < .72 * la * lb:  # one with arms and courts was a palace, and is left as walls without a roof
            gone += [f] * (id(f) not in old)
            continue
        done.append({"kind": "stage", "poly": shapely.make_valid(q), "tall": round(float(np.clip(.12 * lb + 1, 1.6, 4)), 1), "parts": [], "name": _name(f), "called": _called(f), "of": f})
        out.add(id(f))
    for q in done:  # they stand about squares, and their stairs come down to the square: where the others are, and the great and the near ones count for most
        f, to = q.pop("of"), np.zeros(2)
        c = np.array(f.geom.centroid.coords[0])
        for g in {id(g): g for g in [*stones, *houses] if id(g) in old or id(g) in out}.values():
            v = np.array(g.geom.centroid.coords[0]) - c
            if g is not f and 0 < (d := float(np.hypot(*v))) < 600:
                to += v / d * g.geom.area * max(float(g.props.get("height") or 0), 4) / max(d, 40) ** 1.5
        q["to"] = tuple(to) if np.hypot(*to) > 0 else (-1.0, 0.0)
    if done:
        w.data["tombs"] = (w.data.get("tombs") or []) + done
        near["building"] = [f for f in near["building"] if id(f) not in out]
        keys = {f.props.get("id") for f in houses if id(f) in out} - {None}
        for ring in ("mid", "far"):
            if isinstance(w.data.get(ring), dict):
                w.data[ring]["building"] = [f for f in w.data[ring].get("building", []) if f.props.get("id") not in keys]
        # nobody has set street lamps among them
        w.data["dark"] = [*(w.data.get("dark") or []), *((*map(float, q["poly"].centroid.coords[0]), math.sqrt(q["poly"].area / math.pi) + 90) for q in done if q["kind"] == "teocalli")]
        drawn = sum(len(q["parts"]) > 3 for q in done)
        w.note("stepped pyramids", "inferred", "Overture buildings", f"{sum(q['kind'] == 'teocalli' for q in done)} pyramids and temples of an old site and {sum(q['kind'] == 'stage' for q in done)} low stages beside them stand on the map's outlines as terraces of stone; the map tells the terraces of {drawn}, "
               "and how high the others are, how many terraces they have and on which side their stairs climb is made up")
    return [f for f in gone if id(f) not in out]


def _shrine(part: dict, side: str, foot: float, whole: float) -> list[dict]:
    """The temple on top of a steep one: a narrow house of thick walls with a door over the stairs, a heavy roof, and on its back the comb, a wall as high as all of that again."""
    dx, dz = SIDES[side]
    tw, td = part["top"]
    wide, deep = (.94 * tw, .74 * td) if dz else (.94 * td, .74 * tw)
    S, rest, back = {k: part[k] for k in ("of", "colour", "stones")}, whole - foot, .08 * deep
    at = lambda u, v: [round(dz * u + dx * v, 2), round(-dx * u + dz * v, 2)]  # metres right of its middle and out to the front
    size = lambda a, h, b: [round(v, 2) for v in ((a, h, b) if dz else (b, h, a))]
    high, thick = round(max(.3 * rest, 2.7), 2), round(min(1.4, .16 * deep), 2)
    u, v = wide / 2 - thick / 2, deep / 2 - thick / 2
    wall = lambda a, b, **k: {"is": "wall", **S, "from": at(*a), "to": at(*b), "foot": round(foot, 2), "tall": high, "thick": thick, **k}
    block = lambda a, h, b, up, out, top: {"is": "block", **S, "size": size(a, h, b), "at": [at(0, out)[0], round(up, 2), at(0, out)[1]], "top": top}
    return [wall((-wide / 2, v), (wide / 2, v), holes={"wide": 1.6, "tall": round(min(.8 * high, 3), 2), "foot": .05, "every": round(wide * (.32 if wide > 16 else .9), 1), "head": "flat"}),
            wall((u, v), (u, -v)), wall((wide / 2, -v), (-wide / 2, -v)), wall((-u, -v), (-u, v)),
            block(1.03 * wide, .2 * rest, 1.03 * deep, foot + high, 0, .9), block(.86 * wide, .5 * rest + .1, .36 * deep, foot + high + .2 * rest - .1, -.22 * deep - back, .82)]


def told(w, q: dict) -> tuple[list[dict], float, np.ndarray]:
    """The parts of such a pyramid as a place file would tell them, how it is turned, and where its middle is."""
    from .necropolis import _box
    from .things import _turned
    at: dict = {}
    for g, h in q["parts"]:
        at.setdefault(round(h, 1), []).append(g)
    wide = {h: sum(g.area for g in v) / q["poly"].area for h, v in at.items() if h > 0}
    body = shapely.union_all([g for h, v in at.items() if wide.get(h, 0) > .03 for g in v])  # (its porch is in the outline too)
    o, a, b, la, lb = _box(body if body.area > .7 * q["poly"].area else q["poly"])
    turn = math.degrees(math.atan2(a[1], a[0]))
    c = o + a * la / 2 + b * lb / 2
    tall = q["tall"] or lb * (.26 + .26 * math.exp(-lb / 80))
    whole, steep = tall, tall > .8 * lb  # as at Tikal, where the map's height goes up to the comb on the roof of the temple
    maya = not q["tall"] and lb > 9 and TEMPLE.search(q["name"]) and colour(w) == LIME  # of the Maya's temples the house on top still stands, more often than not
    if steep:
        tall *= .64
    elif maya:
        tall, steep = .42 * lb, True
        whole = tall + float(np.clip(.32 * lb, 8.5, 13))
    n = sum(h < .97 * tall and v > .03 for h, v in wide.items()) or int(np.clip(round(tall / (2.6 + .05 * lb)), 1, 9))
    crown = [g for h, v in at.items() if h >= .97 * tall for g in v]
    top = float(np.clip(math.sqrt(sum(g.area for g in crown)) if crown else (.45 if maya else .36 if steep else .2) * lb, .1 * lb, .6 * lb))
    # a low porch the map draws on one of its sides stands before the stairs
    low = [(g, h) for h, v in at.items() if 1 < h < .97 * tall and wide[h] < .03 for g in v]
    porch = shapely.union_all([g for g, _ in low]) if low and len(at) > 3 else None
    to = np.subtract(porch.centroid.coords[0], c) if porch is not None else np.array(q.get("to", (-1.0, 0.0)))
    side = max(SIDES, key=lambda s: float(np.dot(_turned(*SIDES[s], turn), to)))
    tier, run = tall / n, (lb - top) / 2 / n
    walk = min((.45 if steep else .34) * run, 7.0)
    fire = colour(w) != LIME
    part = {"is": "teocalli", "of": "lavastone" if fire else "weathered", "colour": colour(w), "stones": .30 if fire else .34, "size": [round(la, 1), round(lb, 1)], "tall": round(tall, 2), "top": [round(top + la - lb, 1), round(top, 1)], "tiers": n,
            "batter": round((run - walk) / tier, 2), "which": int(abs(c[0] * 13 + c[1] * 7)) % 90,
            "stairs": {"sides": [side], "wide": round(float(np.clip(.16 * lb, 2.5, 18)), 1), "rail": round(float(np.clip(.02 * lb, .5, 1.8)), 1), "out": round(walk + .6, 1), "step": .3}}
    if tier < 6:
        part["ruined"] = {s: .3 for s in SIDES if s != side}
    if not fire and not steep and n > 2:  # the great ones of Yucatan have rows of sunk panels on every terrace
        part |= {"panels": int(np.clip(round(lb / 4), 4, 20)), "band": .26}
    if q["kind"] == "stage":
        part |= {"top": [round(la - 2 - .5 * tall, 1), round(lb - 2 - .5 * tall, 1)], "tiers": 1 + (tall > 2.5), "batter": .25, "panels": 0, "stairs": {**part["stairs"], "wide": round(float(np.clip(.3 * lb, 2.5, 9)), 1), "out": 2.2}}
        part.pop("ruined", None)
    if fire and part["tall"] / part["tiers"] < 4.2:  # what is not one of the giants was built in framed steps there
        part["steps"] = "framed"
        part.pop("ruined", None)
    parts = [part]
    if steep:
        parts += _shrine(part, side, tall, whole)
    if porch is not None and porch.area > 60:
        P = np.array([_turned(*(np.asarray(p) - c), -turn) for p in porch.convex_hull.exterior.coords])
        (x0, z0), (x1, z1) = P.min(0), P.max(0)
        h = max(h for _, h in low)
        parts.append({**part, "size": [round(x1 - x0, 1), round(z1 - z0, 1)], "tall": h, "top": [round(.55 * (x1 - x0), 1), round(.55 * (z1 - z0), 1)], "tiers": max(1, round(h / 4)), "batter": .35, "at": [round((x0 + x1) / 2, 1), 0, round((z0 + z1) / 2, 1)],
                      "stairs": {**part["stairs"], "wide": round(.3 * min(x1 - x0, z1 - z0), 1), "out": 2.0}})
    return parts, turn, c


def courts(w) -> list:
    """The open ground before each one's stairs, which is mown and has no tree on it: the maps of leaf heights are ten metres coarse and let the wood run up to the first step."""
    from .things import _turned
    out = []
    for q in w.data.get("tombs") or []:
        if q["kind"] != "teocalli" or q["poly"].area < 250:
            continue
        (first, *_), turn, c = told(w, q)
        side = first["stairs"]["sides"][0]
        dx, dz = SIDES[side]
        (W, D), far = first["size"], min(1.6 * first["tall"] + 8, 75)
        wide, half = ((W, D) if dz else (D, W))
        u, v = .6 * wide + 3, half / 2
        ring = [(dx * d - dz * e, dz * d + dx * e) for d, e in ((v, -u), (v + far, -u * .8), (v + far, u * .8), (v, u))]
        out.append(shapely.Polygon([_turned(*(p + c), turn, c) for p in np.array(ring)]))
    return out
