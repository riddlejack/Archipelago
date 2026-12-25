"""Observation wheels: the London Eye and every other one that the map draws.

    wheel   an observation wheel in the upright plane that faces the front, the foot of its middle on `at` [x, y, z], which is the ground under it: `radius` to the outside
            of its capsules, `tall` to its top, so many `capsules`. Its `rim` is a truss of three tubes with its point inwards ("truss", the great ones, their
            capsules outside it) or two flat rings with the cabins hung between them ("pair", the wheels of fairs and piers); `deep` how far apart its sides are,
            `ring` how thick it is, in so many `cells`. `spokes` are ropes. `legs` "back" lets it stand on one side alone, as at the London Eye, held by ropes to anchors
            `stays` metres behind it; "both" is an A on each side. `stance` [how far apart its feet are, how far behind the wheel]. `cabin` [long, tall, wide], in the
            colours `belly` and, for the cabins of a "pair", `glass`; those of a "truss" are clear, with people in them. `spin` turns it by so many degrees, `colour` is that of its steel

Its rods and ropes are members (kit.py): no thinner than a pixel, and as faint as they are thin.

`find` looks for wheels among the outlines of the map, where a wheel is drawn as the strip of ground it hangs over, and stands one up for each that nobody has told
in a place file. The strip says where it is, which way it looks and how large it is; the height, if the map has it, how high it hangs. The well-known are in KNOWN.
"""

from __future__ import annotations

import math
import re

import numpy as np
import shapely

from . import kit as K
from . import ornament as o
from .buildings import ACCENT, BLANK, GLASS, IRON, PITCHED as BASE, SHEET, TRIM

WORDS = ("wheel",)
MOST = 90_000  # triangles, of a wheel and what stands round it
SURE = re.compile(r"(ferris|big|great|giant|observation|sky|panoram\w+)[ -]?wheel|riesenrad|grande roue|roue de paris|ruota panoramica|gran noria|óriáskerék|óriáskereke|reuzenrad|"
                  r"pariserhjul|колесо обозрения|摩天|観覧車|观览车|대관람차|دولاب", re.I)
LIKELY = re.compile(r"\b(wheel|eye|flyer|high roller|melbourne star)\b", re.I)
NOT = re.compile(r"water ?wheel|mill|museum|ticket|car park|parking|wheel ?chair|wheel ?house|hospital|clinic|optic", re.I)
# what is published of the well-known: metres to the top, capsules, how it stands, metres across to the outside of the capsules
KNOWN = {"london eye": (135, 32, "back", 134.6), "singapore flyer": (165, 28, "both", 150), "high roller": (167.6, 28, "both", 158.5), "ain dubai": (250, 48, "both", 240),
         "tianjin eye": (120, 48, "both", 110), "melbourne star": (120, 21, "both", 110), "wiener riesenrad": (64.75, 15, "both", 60.96), "centennial wheel": (59.7, 42, "both", 57)}


def words(number, several, among, colour, size) -> dict[str, tuple[dict, dict]]:
    far, up = number(-400, 400), number(-30, 850)
    return {"wheel": ({"radius": number(4, 160), "capsules": number(6, 72, True)},
                      {"at": several(far, up, far), "tall": number(8, 340), "rim": among("truss", "pair"), "deep": number(.5, 20), "ring": number(.2, 20), "cells": number(8, 160, True),
                       "spokes": number(0, 160, True), "legs": among("back", "both"), "stance": several(size(200), size(200)), "stays": size(300), "cabin": several(size(16), size(10), size(10)),
                       "glass": colour, "belly": colour, "spin": number(-360, 360)})}


def tube(M: K.Kit, a, b, ra: float, rb: float | None = None, sides: int = 20, kind=BLANK, cap: bool = True) -> None:
    """A round leg from one point to another, as wide as told at each end."""
    a, b, rb = np.asarray(a, float), np.asarray(b, float), ra if rb is None else rb
    d = (b - a) / max(float(np.linalg.norm(b - a)), 1e-6)
    s = np.cross(d, (0, 1, 0) if abs(d[1]) < .95 else (1, 0, 0))
    s /= np.linalg.norm(s)
    t = np.cross(d, s)
    q = np.linspace(0, 2 * math.pi, sides + 1)
    way = np.cos(q)[:, None] * s + np.sin(q)[:, None] * t
    l = float(np.linalg.norm(b - a))
    _bent(M, np.stack([a + way * ra, b + way * rb]), np.stack([way, way]), np.stack([np.column_stack([q * ra, 0 * q]), np.column_stack([q * ra, 0 * q + l])]), kind)
    if cap:
        for e, r, w in ((a, ra, -d), (b, rb, d)):
            o.pane(M, [tuple(e + v * r) for v in way[:-1]], kind, tuple(e - w))


def _bent(M: K.Kit, P: np.ndarray, N: np.ndarray, U: np.ndarray, kind) -> None:
    """Rows of points with their normals as a sheet, wound to be seen from the side the normals look to."""
    Q = np.cross(P[:-1, 1:] - P[:-1, :-1], P[1:, :-1] - P[:-1, :-1])
    if float((Q * N[:-1, :-1]).sum()) > 0:  # sheets are wound rows first
        P, N, U = P[::-1], N[::-1], U[::-1]
    o.sheet(M, P, N, kind, U)


CLOTHES = ("#23272f", "#3b4354", "#6d2f2c", "#8d8a82", "#1f3a5a", "#c9c4b6", "#4d5a45", "#2e2a28", "#a7783f", "#5d6d80")


def _riders(M: K.Kit, long: float, wide: float, y: float, seed: int) -> None:
    """Who stands in a capsule, most of them at the glass: a few rods each, for nobody comes nearer than from the ground or a passing drone."""
    rng = np.random.default_rng(seed)
    paint = lambda a, b, thick, colour: M.members.append((*a, thick, *b, thick, K.ROD, colour, 0.0, 0.0))
    for a in np.linspace(0, 2 * math.pi, 9)[:-1] + rng.uniform(-.25, .25, 8):
        if rng.random() < .25:
            continue
        x, z, tall = math.sin(a) * wide * .33, math.cos(a) * long * .34, rng.uniform(1.52, 1.86)
        top, legs, skin = CLOTHES[rng.integers(len(CLOTHES))], CLOTHES[rng.integers(4)], ("#c79a7c", "#8a5a3c", "#d8b096", "#5b3b28")[rng.integers(4)]
        for s in (-.09, .09):
            paint((x + s, y, z), (x + s, y + .49 * tall, z), .15, legs)
        paint((x, y + .47 * tall, z), (x, y + .83 * tall, z), .36, top)
        paint((x, y + .82 * tall, z), (x, y + .87 * tall, z), .12, skin)
        paint((x, y + .87 * tall, z), (x, y + tall, z), .19, skin if rng.random() < .3 else "#2b211b")


def _pod(wear: dict, long: float, tall: float, wide: float, fine: int, seed: int = 0) -> K.Kit:
    """A capsule like an egg lying across the wheel, its middle at nought: steel below, a white roof in its middle, two hoops round it, and between them glass so clear
    that what one sees is the bars between its panes, the floor and who stands on it. (Told as a skin of glass, which here gives back the world and lets nothing through,
    thirty-two black eggs hung in the sky.)"""
    M = K.Kit(wear)
    n, m = 3 + 2 * fine, 6 + 3 * fine
    s = np.sin(np.linspace(-math.pi / 2, math.pi / 2, 2 * n + 1))
    girth = lambda s: np.maximum(1 - np.abs(s) ** 2.5, 0) ** (1 / 2.1)

    def skin(q0, q1, s0, s1, kind, out=1.0):
        q, k = np.linspace(q0, q1, max(3, int(m * abs(q1 - q0) / math.pi) + 1)), s[(s >= s0 - 1e-6) & (s <= s1 + 1e-6)]
        k = np.unique(np.concatenate([[s0], k, [s1]]))
        g = girth(k)
        P = np.stack([np.outer(g, np.sin(q)) * wide / 2 * out, np.outer(g, np.cos(q)) * tall / 2 * out, np.repeat(k[:, None] * long / 2, len(q), 1)], 2)
        h = 1e-3
        slope = np.gradient(girth(np.clip(np.stack([k - h, k, k + h]), -1, 1)), h, axis=0)[1]
        slope = np.clip(np.where(np.abs(k) > .999, np.sign(-k) * 9, slope), -9, 9)
        N = np.stack([np.sin(q)[None].repeat(len(k), 0) / (wide / 2), np.cos(q)[None].repeat(len(k), 0) / (tall / 2), np.repeat(-slope[:, None] / (long / 2), len(q), 1)], 2)
        N /= np.linalg.norm(N, axis=2, keepdims=True)
        U = np.stack([np.repeat(k[:, None] * long / 2, len(q), 1), np.repeat(q[None] * wide / 2, len(k), 0)], 2)
        _bent(M, P, N, U, kind)
    third, low, roof = .36, math.radians(106), math.radians(24)
    skin(low, 2 * math.pi - low, -1, 1, IRON)
    skin(-roof, roof, -third, third, SHEET)
    for z in (-third, third):  # the hoops it turns in
        r, w = girth(np.array([z]))[0] * 1.04, .028 * long
        q = np.linspace(0, 2 * math.pi, 4 * n + 1)
        way = np.stack([np.sin(q), np.cos(q), 0 * q], 1)
        at = lambda k, e: np.column_stack([np.sin(q) * wide / 2 * (r + k), np.cos(q) * tall / 2 * (r + k), 0 * q + z * long / 2 + e * w])
        flat = np.column_stack([0 * q, 0 * q, 0 * q + 1])
        U = np.stack([np.column_stack([q, 0 * q]), np.column_stack([q, 0 * q + 2 * w])])
        _bent(M, np.stack([at(0, -1), at(0, 1)]), np.stack([way, way]), U, TRIM)
        for e in (-1, 1):
            _bent(M, np.stack([at(-.09, e), at(0, e)]), np.stack([flat * e, flat * e]), U, TRIM)
    on = lambda z, q: np.array([math.sin(q) * girth(np.array([z]))[0] * wide / 2, math.cos(q) * girth(np.array([z]))[0] * tall / 2, z * long / 2]) * 1.01
    k = np.linspace(-1, 1, 4 * n + 1)  # its floor lies in the rim of the steel below
    rim = [on(z, low) for z in k] + [on(z, -low) for z in k[::-1][1:-1]]
    o.pane(M, rim, TRIM, (0, -99, 0))
    for side in (-1, 1):
        for z in (-.86, -.62, 0, .62, .86) if fine > 1 else (-.7, .7):  # the bars between its panes
            q = side * np.linspace(roof if not z else 0, low, 4)
            for a, b in zip(q, q[1:]):
                M.bar(on(z, a), on(z, b), .08, .08, K.ROD, TRIM)
        ends = (-.985, -.86, -.62, -third, third, .62, .86, .985)
        for z0, z1 in zip(ends, ends[1:]):
            M.bar(on(z0, side * low), on(z1, side * low), .13, .13, K.ROD, TRIM)
            if fine > 1:
                M.bar(on(z0, side * roof), on(z1, side * roof), .06, .06, K.ROD, TRIM)
    if fine > 1:
        y = math.cos(low) * tall / 2
        M.bar((0, y + .42, -.17 * long), (0, y + .42, .17 * long), .9, .1, K.PLANK, TRIM, up=(0, 1, 0))
        M.bar((0, y, -.12 * long), (0, y + .4, -.12 * long), .3, .3, K.ROD, TRIM)
        M.bar((0, y, .12 * long), (0, y + .4, .12 * long), .3, .3, K.ROD, TRIM)
        _riders(M, long, wide, y, seed)
    return M


def _cabin(wear: dict, long: float, tall: float, wide: float) -> K.Kit:
    """A cabin with a roof, as at a fair, hung by its top at nought: a tub to the waist, panes, a roof that stands over."""
    M = K.Kit(wear)
    foot, a, b = -tall, wide / 2, long / 2
    ring = lambda k, y: [(-a * k, y, -b * k), (a * k, y, -b * k), (a * k, y, b * k), (-a * k, y, b * k)]

    def round_(lo, hi, kind):
        for i in range(4):
            j = (i + 1) % 4
            o.pane(M, [lo[i], lo[j], hi[j], hi[i]], kind, (0, (lo[0][1] + hi[0][1]) / 2, 0))
    waist, eave = foot + .42 * tall, foot + .82 * tall
    round_(ring(.8, foot), ring(1, waist), IRON)
    round_(ring(.96, waist), ring(.96, eave), GLASS)
    round_(ring(1.12, eave), ring(.35, -.04 * tall), SHEET)
    o.pane(M, ring(.8, foot), IRON, (0, 0, 0))
    o.pane(M, ring(1.12, eave), SHEET, (0, 0, 0))
    o.pane(M, ring(.35, -.04 * tall), SHEET, (0, foot, 0))
    return M


def build(M: K.Kit, p: dict) -> tuple[float, float]:
    x0, y0, z0 = (float(v) for v in p.get("at", (0, 0, 0)))
    R, n = float(p["radius"]), int(p["capsules"])
    pair = p.get("rim", "truss" if R > 40 else "pair") == "pair"
    deep = float(p.get("deep", max(.10 * R, 2.2) if pair else .112 * R))
    ring = float(p.get("ring", .045 * R if pair else .105 * R))
    cabin = [float(v) for v in p.get("cabin", (min(deep * .8, 2.4), min(.11 * R, 2.5), min(.09 * R, 2.2)) if pair else (min(.12 * R, 9), min(.06 * R, 4.4), min(.06 * R, 4.4)))]
    hub = float(p["tall"]) - R if "tall" in p else 1.035 * R + (0 if pair else .4)
    cells = int(p.get("cells", n * max(round(2 * math.pi * R / n / (6 if R > 40 else 4)), 1)))
    many = int(p.get("spokes", cells))
    spin = math.radians(float(p.get("spin", 0)))
    M.wear.update({GLASS: (K.GLAZING, p.get("glass", "#c4d6de"), 3), IRON: (K.METAL, p.get("belly", "#d3d7d8"), 0), SHEET: (K.METAL, "#dfe3e3", 0), ACCENT: (K.METAL, "#3a3f42", 0), BASE: (K.CONCRETE, "#a7a49c", 0)})
    k = max(min(R / 67, 1.6), .35)  # what is as thick as it has to be, for the size of the wheel
    C = np.array([x0, y0 + hub, z0])
    on = lambda a, r, z=0.0: C + np.array([math.sin(a) * r, math.cos(a) * r, z])
    A = np.linspace(0, 2 * math.pi, cells + 1) + spin
    half = deep / 2
    rod = lambda a, b, w, kind=BLANK: M.bar(a, b, w, w, K.ROD, kind)

    if pair:
        r1 = R - .35 * cabin[1]
        r0 = r1 - ring
        for z in (-half, half):
            for a, b in zip(A, A[1:]):
                rod(on(a, r1, z), on(b, r1, z), .22 * k + .06)
                rod(on(a, r0, z), on(b, r0, z), .18 * k + .05)
                rod(on(a, r0, z), on(b, r1, z), .09 * k + .04)
                rod(on(a, r0, z), on(a, r1, z), .12 * k + .04)
        for a in A[:-1]:
            rod(on(a, r0, -half), on(a, r0, half), .14 * k + .04)
        inner, seat = r0, r1
    else:
        gap = .26 * cabin[1]
        seat = R - cabin[1] / 2
        r1 = seat - cabin[1] / 2 * 1.04 - gap  # the two outer tubes
        r0 = r1 - ring  # and the inner one, which the spokes pull at
        for a, b in zip(A, A[1:]):
            c = (a + b) / 2
            for z in (-half, half):
                rod(on(a, r1, z), on(b, r1, z), .62 * k)
                rod(on(a, r1 + .55 * k, z * 1.03), on(b, r1 + .55 * k, z * 1.03), .2 * k, ACCENT)  # the rail its wheels drive it by
                rod(on(a, r0), on(a, r1, z), .30 * k)
                rod(on(a, r0), on(c, r1, z), .22 * k)
                rod(on(b, r0), on(c, r1, z), .22 * k)
            rod(on(a, r0), on(b, r0), .66 * k)
            rod(on(a, r1, -half), on(a, r1, half), .36 * k)
            rod(on(a, r1, -half), on(b, r1, half), .2 * k)
            rod(on(a, r1, half), on(b, r1, -half), .2 * k)
            M.bar(on(a, r0 - .45 * k), on(a, r0 + .1 * k), .5 * k, .5 * k, K.ROD, BLANK)
        inner = r0

    # the spokes: ropes from the rim to a flange at each end of the hub, and a few that leave it aslant and turn the wheel
    wide = .074 * R if not pair else half * 1.1  # half how long the hub is
    drum, axle = (.0297 * R, .0165 * R) if not pair else (.045 * R, .03 * R)
    rope = max(.075 * k, .035)
    for i in range(many):
        a = spin + 2 * math.pi * i / max(many, 1)
        if pair:
            for z in (-1, 1):
                rod(on(a, drum * 1.2, z * half), on(a, inner, z * half), .10 * k + .03)
        else:
            z = wide * (1 if i % 2 else -1)
            M.bar(on(a, drum * 1.25, z), on(a, inner), rope, rope, K.CABLE, ACCENT)
            if many >= 32 and i % (many // 16) == 0:
                M.bar(on(a + .9 * (1 if i % (many // 8) else -1), drum * 1.25, -z), on(a, inner), rope, rope, K.CABLE, ACCENT)

    # hub, axle and legs
    back = p.get("legs", "both") == "back"
    end = (-.282 * R if back else -wide - .05 * R, wide if back else wide + .05 * R)
    tube(M, on(0, 0, -wide), on(0, 0, wide), drum)
    tube(M, on(0, 0, end[0]), on(0, 0, end[1]), axle, axle)
    for z in (-wide, wide):
        tube(M, on(0, 0, z - .006 * R), on(0, 0, z + .006 * R), drum * 1.28, kind=IRON)
    apart, behind = (float(v) for v in p.get("stance", (.38 * R, .57 * R) if back else (.62 * R, wide + .22 * R)))
    thick = .0245 * R
    for side in ((-1,) if back else (-1, 1)):
        top = C + np.array([0, -axle * .6, side * (wide + thick * 1.1)])
        for x in (-1, 1):
            foot = np.array([x0 + x * apart / 2, y0, z0 + side * behind])
            at = top + np.array([x * thick * .55, 0, 0])
            if back:  # it swells in its middle, narrows again and stands on a pin between two plates, on a round block that comes out of the paving
                lift = max(.6 * thick, .4)
                pin = foot + np.array([0, lift + .75 * thick, 0])
                way, knee = (at - pin) / np.linalg.norm(at - pin), pin + (at - pin) * .10
                tube(M, foot - np.array([0, 3, 0]), foot + np.array([0, lift, 0]), thick * 1.5, thick * 1.42, sides=28, kind=BASE)
                tube(M, foot + np.array([0, lift, 0]), foot + np.array([0, lift + .12, 0]), thick * 1.05, kind=IRON)
                tube(M, pin - np.array([.62 * thick, 0, 0]), pin + np.array([.62 * thick, 0, 0]), .2 * thick, sides=14, kind=IRON)
                for u in (-.42, .42):
                    M.bar(pin + np.array([u * thick, -.78 * thick, 0]), pin + np.array([u * thick, .28 * thick, 0]), .16 * thick, .85 * thick, K.BOX, IRON, up=(0, 0, 1))
                M.bar(pin - way * .1 * thick, pin + way * .8 * thick, .5 * thick, .7 * thick, K.BOX, BLANK, up=(0, 0, 1))
                mid = knee + (at - knee) * .45
                tube(M, knee, mid, thick * .82, thick * 1.05, cap=False)
                tube(M, mid, at, thick * 1.05, thick * .62)
                tube(M, pin + way * .7 * thick, knee, thick * .5, thick * .82)
            else:
                low = foot - (top - foot) * 3 / (top - foot)[1]  # into the ground, which is no floor: a foot of the London Eye hung over the paving
                tube(M, low, at, thick, thick * .8)
        if not back:  # what ties the two legs of an A
            for h in (.35, .68):
                a, b = (np.array([x0 + x * apart / 2, y0, z0 + side * behind]) * (1 - h) + (top + np.array([x * thick * .55, 0, 0])) * h for x in (-1, 1))
                tube(M, a, b, thick * .5, sides=12, cap=False)
    if back:
        far = float(p.get("stays", 1.12 * R))
        for x in (-1, 1):
            hold = np.array([x0 + x * .02 * R, y0 + .5, z0 - far])
            for u in (-.4, .4):
                M.bar(C + np.array([x * axle * .8 + u * .5, 0, end[0] + .6]), hold + np.array([u, 0, -.05 * R]), 1.7 * rope, 1.7 * rope, K.CABLE, ACCENT)
                M.bar(C + np.array([x * axle * .8 + u * .5, -axle, -wide - 2.4 * thick]), hold + np.array([u, 0, .06 * R]), 2.2 * rope, 2.2 * rope, K.CABLE, ACCENT)
            tube(M, hold - np.array([0, .8, 0]), hold + np.array([0, .5, 0]), .012 * R, sides=10)

    # and what people sit or stand in, which hangs level all the way round
    fine = 1 if n > 40 or R < 45 else 2
    some = [_cabin(M.wear, *cabin)] if pair else [_pod(M.wear, *cabin, fine, i) for i in range(5 if fine > 1 else 1)]
    for i in range(n):
        a = spin + 2 * math.pi * i / n
        c = on(a, r1 - .1 * k if pair else seat)
        _set(M, some[i % len(some)], c)
        if pair:
            rod(on(a, r1, -half), on(a, r1, half), .10 * k + .03)
        else:  # the frame that holds its two hoops, from the outer tubes
            step = 2 * math.pi / cells * .5
            for z in (-1, 1):
                h = z * .36 * cabin[0] / 2
                low = on(a, seat - cabin[1] / 2 * .98, h)
                for s in (-step, step):
                    rod(on(a + s, r1, z * half), low, .24 * k)
                    rod(on(a + s, r1, z * half), on(a + s * .62, seat - cabin[1] * .30, h), .16 * k)
            rod(on(a, seat - cabin[1] / 2 * .98, -.18 * cabin[0]), on(a, seat - cabin[1] / 2 * .98, .18 * cabin[0]), .24 * k)
    return x0, z0


def _set(M: K.Kit, one: K.Kit, c) -> None:
    """A piece made once, put down at c."""
    n = len(M.P)
    M.P += [(q[0] + c[0], q[1] + c[1], q[2] + c[2]) for q in one.P]
    for k in ("N", "U", "K", "R", "S", "C", "G", "F"):
        getattr(M, k).extend(getattr(one, k))
    M.T += [(a + n, b + n, d + n) for a, b, d in one.T]
    for m in one.members:
        M.members.append((m[0] + c[0], m[1] + c[1], m[2] + c[2], m[3], m[4] + c[0], m[5] + c[1], m[6] + c[2], *m[7:]))


# ------------------------------------------------------------------------------------------------ those on the map

def strip(shape) -> tuple[float, float, float]:
    """How long and how wide an outline is, and which way by the compass its long side runs, 0 to 180."""
    c = np.asarray(shape.minimum_rotated_rectangle.exterior.coords)[:3]
    a, b = c[1] - c[0], c[2] - c[1]
    if np.hypot(*a) < np.hypot(*b):
        a, b = b, a
    return float(np.hypot(*a)), float(np.hypot(*b)), math.degrees(math.atan2(a[0], -a[1])) % 180


def is_one(p: dict, shape) -> bool:
    """Whether what the map draws is a wheel: it says so and lies there as a strip; or its name may mean one, and it is as high as it is long."""
    name = " ".join(str(v) for v in _names(p))
    tagged = dict(p.get("source_tags") or ()).get("attraction") == "big_wheel" or p.get("class") == "big_wheel"
    if shape.geom_type != "Polygon" or NOT.search(name) and not tagged:
        return False
    long, wide, _ = strip(shape)
    if not 12 <= long <= 270 or wide < .2 or wide > .5 * long and not tagged:
        return False
    if tagged or SURE.search(name):
        return True
    return bool(LIKELY.search(name)) and long > 4 * wide and (p.get("roof_shape") == "round" or .7 * long < (p.get("height") or 0) < 1.8 * long)


def _names(p: dict) -> list[str]:
    n = p.get("names") or {}
    return [v for v in (n.get("primary"), *dict(n.get("common") or {}).values()) if v]


def told(p: dict, shape) -> tuple[dict, float]:
    """The part that stands for a wheel of the map's, and how its front is turned."""
    long, wide, way = strip(shape)
    known = next((v for k, v in KNOWN.items() if any(k in n.lower() for n in _names(p))), None)
    tall, n, legs, across = known or (None, None, "both", None)
    if known and not .6 * across < long < 1.6 * across:  # another of that name
        known, tall, n, legs = None, None, None, "both"
    R = across / 2 if known else long / 2
    if not known and long < 2.2 * wide and p.get("height"):  # what is drawn is the ground its legs stand on
        R = .47 * float(p["height"])
    tall = tall or (float(p["height"]) if 1.02 * 2 * R < (p.get("height") or 0) < 1.6 * 2 * R else 2 * R + max(.05 * R, 1.2))
    n = n or 2 * round(min(max(math.pi * 2 * R / (12.5 if R > 40 else 4.2), 12), 60) / 2)
    return {"is": "wheel", "of": "metal", "colour": "#e6e9e9", "radius": round(R, 2), "capsules": int(n), "tall": round(tall, 2), "legs": legs}, (way + 90) % 180


def _with_it(near: dict, wheel) -> set:
    """What else of the map belongs to a wheel: legs, axle and boarding stage that somebody drew as nameless houses beside it, in slices that hang in the air (the London Eye)."""
    reach, about, out = wheel.length / 4, wheel.minimum_rotated_rectangle.centroid, set()
    parts: dict = {}
    for q in near.get("building_part") or []:
        parts.setdefault(q.props.get("building_id"), []).append(q.props)
    for f in near.get("building") or []:
        own = parts.get(f.props.get("id")) or []
        if f.name or len(own) < 6 or f.geom.distance(about) > .3 * reach:
            continue
        aloft = [p for p in own if (p.get("min_height") or 0) > 6]
        if len(aloft) > .4 * len(own) and max(p.get("height") or 0 for p in own) > .6 * reach:
            out.add(f.props.get("id"))
    return out


def find(w) -> list[str]:
    """Every wheel among the map's buildings, taken out of them and stood up as a thing (things.py); one that somebody has told is left to him."""
    said = [t for t in w.data.get("touches") or [] if "thing" in t]
    spots = []
    for t in said:
        try:
            whole = any(p.get("is") == "wheel" for p in t.get("parts") or ())
            if whole or SURE.search(str(t["thing"])) or LIKELY.search(str(t["thing"])):
                spots.append((shapely.Point(*(float(v) for v in w.frame.xz(*(float(v) for v in t["at"].split(","))))), whole))
        except (KeyError, TypeError, ValueError):
            continue
    names, gone, seen = [], set(w.data.get("wheeled") or ()), []  # what an earlier look took out stays out: the houses may have been put back since, without their parts
    for scope in ("near", "mid"):
        for f in [q for k in ("building", "infrastructure") for q in (w.data.get(scope) or {}).get(k) or []]:
            if f.props.get("id") in gone or not is_one(f.props, f.geom):
                continue
            c = f.geom.minimum_rotated_rectangle.centroid
            mine = [whole for q, whole in spots if q.distance(c) < 60]
            if mine and not any(mine):  # told by hand, part by part, and it says itself what it stands in the place of
                continue
            gone.add(f.props.get("id"))
            gone |= _with_it((w.data.get(scope) or {}), f.geom)
            if mine or any(q.distance(c) < 25 for q in seen):
                continue
            seen.append(c)
            part, turn = told(f.props, f.geom)
            la, lo = w.frame.latlon(c.x, c.y)
            names.append(f.name or "a wheel")
            w.data.setdefault("touches", []).append({"thing": f"{names[-1][:50]}, wheel", "at": f"{float(la):.6f},{float(lo):.6f}", "turn": round(turn, 1), "parts": [part], "why": "the map draws a wheel here"})
    if gone:
        w.data["wheeled"] = sorted(map(str, gone))
        for scope in ("near", "mid"):
            d = w.data.get(scope) or {}
            for k, key in (("building", "id"), ("building_part", "building_id")):
                if d.get(k):
                    d[k] = [f for f in d[k] if f.props.get(key) not in gone]
    if names:
        w.note("observation wheels", "invented", "Overture Maps", f"{', '.join(names)}: where it stands, how large it is and which way it looks are the map's (heights and capsules of the best known as published); truss, legs and cabins follow the kind of wheel")
    return names
