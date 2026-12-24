"""The Galata Bridge in Istanbul (1994): a broad road deck, and under it, a man's height over the water, a floor of fish restaurants with a walk along
the outside. Between two piers in the middle the lower floor stops and the deck opens for ships; four towers stand there beside the road.

Published: 490 m long, 42 m wide, an opening of 80 m. Counted and measured on photographs, against the height of the people on it: the lattice
panels between their posts, the lower floor's height, the towers. Invented: where one restaurant ends and the next begins, and what stands over their doors."""
from __future__ import annotations

import numpy as np
import shapely

from . import kit as K
from .buildings import ACCENT, BLANK, GLASS, LEVEL, SHEET, TIMBER, TRIM
from .greats import Place, block, loft, quad, wearing

OPEN, PIER = 40.0, 16.0  # half the opening, and how long the pier either side of it is
LOW, SOFFIT = 1.9, 1.35  # the lower floor over the water, the underside of the deck below the road
BLUE, PALE, GREY = "#85a9b6", "#b4bfbc", "#a5a6a2"
CLOTHS = ("#a3272a", "#a3272a", "#e6e1d4", "#2f5d7c")
SIGNS = ("#7d1f1c", "#1f3f6b", "#e2ddd0", "#8a5a24", "#20563f", "#b3301f", "#2b2624", "#c9a227")
WOODS = ("#6b3a22", "#7d4426", "#4a3022", "#8a5a36")
WORDS = ("BALIK", "RESTAURANT", "CAFE", "MEZE", "FISH HOUSE", "NARGILE", "MEYHANE")
STROKES = {  # capitals out of straight strokes: from one point to the next, across and up, on a field of four by four
    "A": "0024 2440 1232", "B": "0004 0434 3432 0232 0242 4240 4000", "C": "4404 0400 0040", "E": "4404 0400 0040 0232", "F": "0004 0444 0232",
    "G": "4404 0400 0040 4042 4222", "H": "0004 4044 0242", "I": "2024", "K": "0004 0244 0240", "L": "0400 0040", "M": "0004 0422 2244 4440",
    "N": "0004 0440 4044", "O": "0004 0444 4440 4000", "R": "0004 0444 4442 4202 2240", "S": "4404 0402 0242 4240 4000", "T": "0444 2420",
    "U": "0400 0040 4044", "Y": "0422 4422 2220", "Z": "0444 4400 0040"}


def profile(b) -> None:
    """Its middle laid straight, and the road's height: down to the streets at either end, and over the ships' way at its highest."""
    w = b.more.get("water")
    if w is None:
        return
    mid = (b.s > .05 * b.length) & (b.s < .95 * b.length)  # its outline goes round the towers, and a middle found from that swings with them: it runs dead straight
    k = np.ones(mid.sum())
    for _ in range(30):  # the line that most of them lie on, whatever a few say
        o = (b.c[mid] * k[:, None]).sum(0) / k.sum()
        t = np.linalg.svd((b.c[mid] - o) * np.sqrt(k)[:, None], full_matrices=False)[2][0]
        k = 1 / np.maximum(np.abs((b.c[mid] - o) @ np.array([-t[1], t[0]])), .05)
    t = t if (b.c[-1] - b.c[0]) @ t > 0 else -t
    b.c = o + ((b.c - o) @ t)[:, None] * t
    b.s = (b.c - b.c[0]) @ t
    turn = np.array([-t[1], t[0]])
    b.n = np.broadcast_to(turn if turn @ b.n[len(b.n) // 2] > 0 else -turn, b.n.shape).copy()
    if b.outline is not None:
        b.outline = shapely.LineString([b.c[0], b.c[-1]]).buffer(float(np.median(b.half)), cap_style="flat")
    u = b.s / b.length
    want = w + LOW + 4.9 + 1.9 * np.sin(np.pi * u)
    near = np.clip(np.minimum(b.s, b.length - b.s) / 45, 0, 1)
    b.y = b.y + np.maximum(want - b.y, 0) * near * near * (3 - 2 * near)


def _slope(M, b, s, v0, y0, v1, y1, kind):
    """A strip seen from below, from (v0, y0) to (v1, y1) off the road, all along."""
    p, q, y = b.at(s, v0), b.at(s, v1), b.deck(s)
    for i in range(len(s) - 1):
        quad(M, [(p[i][0], y[i] + y0, p[i][1]), (p[i + 1][0], y[i + 1] + y0, p[i + 1][1]), (q[i + 1][0], y[i + 1] + y1, q[i + 1][1]), (q[i][0], y[i] + y1, q[i][1])], (0, -1, 0), kind)


def _parapet(M, b, e, W):
    """Lattice between posts that hang down over the edge, each with a lamp at its foot."""
    n = round(b.length / 2.5)
    s = np.linspace(.2, b.length - .2, n + 1)
    c, y = b.at(s, e * (W + .02)), b.deck(s)
    P = lambda t, h: tuple(np.array([c[int(t)][0], y[int(t)] + h, c[int(t)][1]]) * (1 - t % 1) + np.array([c[min(int(t) + 1, n)][0], y[min(int(t) + 1, n)] + h, c[min(int(t) + 1, n)][1]]) * (t % 1))
    low, high, cells = .26, 1.16, 6
    for i in range(n + 1):
        M.bar(P(i, -.98), P(i, 1.32), .20, .26, K.BOX)
        M.bar(P(i, 1.32), P(i, 1.40), .26, .32, K.BAR)
        M.bar(P(i, -1.20), P(i, -.98), .13, sort=K.ROD, kind=TRIM)
        if i == n:
            break
        for h, t in ((low - .06, .06), (high + .06, .09)):
            M.bar(P(i, h), P(i + .999, h), .07, t, K.BAR)
        for k in range(cells):  # rings of eight sides that touch, drawn as two crossed zigzags and a bar through them
            a, z, m = i + k / cells, i + min((k + 1) / cells, .999), i + (k + .5) / cells
            h = (high - low) / 2
            for r in (0, 1):
                y0 = low + r * h
                M.bar(P(a, y0), P(z, y0 + h), .03, .03, K.BAR)
                M.bar(P(a, y0 + h), P(z, y0), .03, .03, K.BAR)
            M.bar(P(m, low), P(m, high), .025, .025, K.BAR)
        M.bar(P(i, (low + high) / 2), P(i + .999, (low + high) / 2), .03, .03, K.BAR)


def _rail(M, pts):
    """The lower walk's: stout blue posts and two pipes."""
    for i, p in enumerate(pts):
        p = np.asarray(p, float)
        M.bar(p, p + (0, 1.08, 0), .17, .17, K.BOX)
        if i + 1 < len(pts):
            z = np.asarray(pts[i + 1], float)
            for h in (.52, .92):
                M.bar(p + (0, h, 0), z + (0, h, 0), .075, sort=K.ROD)


def _word(M, at, word, a, y, high, e):
    """Raised letters, one after another from a on, to be read from the water."""
    for c in word:
        for q in STROKES.get(c, "").split():
            x0, y0, x1, y1 = (int(k) / 4 for k in q)
            M.bar(at(a + e * x0 * high * .62, 0, y + y0 * high), at(a + e * x1 * high * .62, 0, y + y1 * high), .035, high * .15, K.BAR)
        a += e * high * (.92 if c != " " else .5)


def _table(M, at, cloth, wood):
    """Laid for four: a white cloth to the edge and a coloured one across it, a chair at either side."""
    with wearing(M, TRIM=(K.PLASTER, "#e9e5da", 0), ACCENT=(K.WOOD, wood, 0), SHEET=(K.PLASTER, cloth, 0)):
        block(M, at, -.41, .41, -.41, .41, .52, .76, TRIM)
        block(M, at, -.30, .30, -.425, .425, .45, .768, SHEET)
        for a in (-.36, .36):
            for v in (-.36, .36):
                M.bar(at(a, v, 0), at(a, v, .55), .05, .05, K.BAR)
        for d in (-1, 1):
            M.bar(at(d * .70, -.2, .45), at(d * .70, .2, .45), .42, .04, K.BAR)
            for v in (-.19, .19):
                M.bar(at(d * .52, v, 0), at(d * .52, v, .45), .035, .035, K.BAR)
                M.bar(at(d * .89, v, 0), at(d * .95, v, .98), .035, .04, K.BAR)
            for h in (.62, .77, .93):
                M.bar(at(d * .92, -.2, h), at(d * .92, .2, h), .025, .07, K.BAR)


def _restaurants(M, b, s0, s1, e, v, floor, rng):
    """One after another, some behind glass and some open to the walk: dark posts, small panes above the doors, a sign with raised letters under the
    ceiling, and tables out in front."""
    from . import spans as S
    s, deep = s0, 5.2
    side = lambda p, q: sorted((e * p, e * q))
    base = lambda k: floor - b.deck(k)
    while s < s1 - 4:
        long = min(float(rng.uniform(8.5, 15)), s1 - s)
        long = s1 - s if s1 - s - long < 5 else long
        wood, sign, cloth = WOODS[rng.integers(len(WOODS))], SIGNS[rng.integers(len(SIGNS))], CLOTHS[rng.integers(len(CLOTHS))]
        chair, open_ = ("#a8743c", "#8a5a30", "#4a2f1e")[rng.integers(3)], rng.random() < .55
        q = np.linspace(s, s + long, max(2, round(long / 5)) + 1)
        room = float(np.min(b.deck(q))) - floor - SOFFIT  # up to the ceiling
        tall = float(np.clip(.2 * room, .5, .85))  # the sign's
        door, over = min(2.35, room - tall - .1), room - tall
        with wearing(M, GLASS=(K.PANE, "#ffffff", 1.3), TRIM=(K.WOOD, wood, .14), SHEET=(K.METAL, sign, 0), BLANK=(K.PLASTER, ("#d9c9a4", "#c9b48c", "#d6d2c4")[rng.integers(3)], 0)):
            if open_:
                S.beam(M, b, q, *side(v - deep - .1, v - deep), lambda k: base(k) + 1.05, lambda k: np.full(np.shape(k), -SOFFIT), BLANK, top=False, under=False)
                S.beam(M, b, q, *side(v - deep - .1, v - deep + .04), base, lambda k: base(k) + 1.05, TRIM, under=False)
                for k in (s + .06, s + long - .06):
                    block(M, Place(b, k, 0, floor), -.05, .05, *side(v - deep, v - .1), 0, room + .3, TRIM, top=False)
            else:
                S.beam(M, b, q, *side(v - .3, v), base, lambda k: base(k) + .55, TRIM, under=False)
                S.beam(M, b, q, *side(v - .24, v - .06), lambda k: base(k) + .55, lambda k: base(k) + door, GLASS, top=False, under=False)
            S.beam(M, b, q, *side(v - .3, v + .04), lambda k: base(k) + door, lambda k: base(k) + door + .16, TRIM)
            if over - door > .5:
                S.beam(M, b, q, *side(v - .24, v - .08), lambda k: base(k) + door + .16, lambda k: base(k) + over, GLASS, top=False, under=False)
            S.beam(M, b, q, *side(v - .3, v + .16), lambda k: base(k) + over, lambda k: base(k) + over + tall, SHEET)
            S.beam(M, b, q, *side(v - .3, v), lambda k: base(k) + over + tall, lambda k: np.full(np.shape(k), -SOFFIT + .02), TRIM, top=False)
        bays = np.linspace(s, s + long, max(2, round(long / 2.6)) + 1)
        with wearing(M, ACCENT=(K.WOOD, wood, 0), TRIM=(K.PLASTER, "#e8e2d2", 0)):
            for i, k in enumerate(bays):
                at = Place(b, k, e * (v + .02), floor)
                M.bar(at(0, 0, 0), at(0, 0, over), .17, .2, K.BAR)
                if i + 1 < len(bays) and over - door > .5:
                    wide = bays[i + 1] - k
                    for f in (1 / 3, 2 / 3):
                        M.bar(at(f * wide, -e * .08, door + .1), at(f * wide, -e * .08, over), .05, .06, K.BAR)
                    M.bar(at(0, -e * .08, (door + over) / 2 + .08), at(wide, -e * .08, (door + over) / 2 + .08), .05, .06, K.BAR)
                    if rng.random() < .6:  # a short curtain behind the panes
                        block(M, at, .1, wide - .1, *sorted((-e * .09, -e * .13)), door + .2, (door + over) / 2 + .1, TRIM)
        pale = sum(int(sign[i:i + 2], 16) for i in (1, 3, 5)) > 380
        with wearing(M, ACCENT=(K.METAL, "#5b1c18" if pale else "#efe9da", 0)):
            at = Place(b, s + long / 2, e * (v + .175), floor)
            fits = [w for w in WORDS if len(w) * .92 * .62 * tall < long - 1.5]
            if fits:
                word, high = fits[rng.integers(len(fits))], .62 * tall
                _word(M, at, word, -e * len(word) * .92 * high / 2, over + .19 * tall, high, e)
            for h in (.05, .95):
                M.bar(at(-long / 2 + .1, 0, over + h * tall), at(long / 2 - .1, 0, over + h * tall), .03, .05, K.BAR)
        for row in (1.05, -1.3, -3.4) if open_ else (1.05,):
            for k in np.arange(s + 1.3, s + long - 1, 2.25):
                if rng.random() < .8:
                    _table(M, Place(b, k, e * (v + row), floor), cloth, chair)
        s += long


def _tower(M, b, s, e, W, floor):
    """Where the men sit who open the bridge: an open floor at the height of the road, and a box in grey panels over it with one long window."""
    at = Place(b, s, e * (W + 3.7))
    low = floor - at.y
    with wearing(M, BLANK=(K.CONCRETE, "#a9aaa6", 0), TRIM=(K.PRECAST, GREY, 1.15)):
        block(M, at, -3.4, 3.4, -3.0, 3.0, low, .9, BLANK)
        for a in (-3.1, 3.1):
            for v in (-2.7, 2.7):
                block(M, at, a - .28, a + .28, v - .28, v + .28, .9, 3.5, BLANK)
        block(M, at, -1.5, 1.5, -1.3, 1.3, .9, 3.5, BLANK)
        block(M, at, -3.6, 3.6, -3.2, 3.2, 3.5, 10.2, TRIM, foot=True)
    with wearing(M, GLASS=(K.PANE, "#ffffff", 1.7), ACCENT=(K.METAL, "#e6e8e6", 0)):
        block(M, at, -3.63, 3.63, -2.9, 2.9, 7.6, 8.7, GLASS, top=False)
        block(M, at, -3.3, 3.3, -3.23, 3.23, 7.6, 8.7, GLASS, top=False)
        for h in (7.56, 8.74):
            for v in (-3.24, 3.24):
                M.bar(at(-3.64, v, h), at(3.64, v, h), .10, .10, K.BAR)
            for a in (-3.64, 3.64):
                M.bar(at(a, -3.24, h), at(a, 3.24, h), .10, .10, K.BAR)
        M.bar(at(2.6, 2.4, 10.2), at(2.6, 2.4, 13.4), .07, sort=K.ROD)


def galata(M, b, where, rng):
    from . import spans as S
    L, W = b.length, float(np.median(b.half))
    s, water = S._stations(b, most=6.0), b.more.get("water", float(b.y.min()) - 7)
    floor, mid = water + LOW, L / 2
    edge = lambda k: b.wide(k)
    room = b.deck(s) - floor > SOFFIT + 2.7  # where there is height enough for another floor
    x0, x1 = (float(s[room][0]), float(s[room][-1])) if room.any() else (mid, mid)
    b0, b1 = S._abutments(b)
    x0, x1 = max(x0, 4.0), min(x1, L - 4.0)
    S._banks(M, b, min(max(b0, 4.0), x0), max(min(b1, L - 4.0), x1), .3, v=.25)
    paint, pale = (K.PLATE, BLUE, 0), (K.PLASTER, PALE, 0)
    with wearing(M, BLANK=pale, ACCENT=paint, TRIM=(K.METAL, "#5c6468", 0), LEVEL=(K.PLASTER, "#eef3ef", 0)):  # the ceiling over the walk is painted white
        S.lie(M, b, s, lambda k: -edge(k), edge, -.3, BLANK, up=False)
        for v0, v1, e in S.both(b, -.0, .35):
            S.beam(M, b, s, v0, v1, -.98, .15, BLANK)
            _slope(M, b, s, e * (W - .3), -.98, e * (W - 5.2), -SOFFIT, LEVEL)
            _parapet(M, b, e, W)
        spans = [(0.0, mid - OPEN), (mid + OPEN, L)]
        for a, z in spans:
            q = np.unique(np.r_[a, s[(s > a) & (s < z)], z])
            _slope(M, b, q, -(W - 5.2), -SOFFIT, W - 5.2, -SOFFIT, LEVEL)
        # the leaves that open: steel girders, deep where they turn and slim where they meet
        q = np.linspace(mid - OPEN, mid + OPEN, 25)
        deep = lambda k: -(1.35 + 2.3 * (np.abs(k - mid) / OPEN) ** 2)
        for v in np.linspace(-(W - 5.2), W - 5.2, 8):
            S.beam(M, b, q, v - .2, v + .2, deep, -.3, ACCENT, top=False)
            S.beam(M, b, q, v - .45, v + .45, lambda k: deep(k) - .05, deep, ACCENT, top=False)
        for k in q[1:-1:2]:
            at = Place(b, k)
            M.bar(at(0, -(W - 5.2), -.95), at(0, W - 5.2, -.95), .25, 1.1, K.ROLLED)
    # the floor beneath, its walk, and what it stands on
    base = lambda k: floor - b.deck(k)
    for a, z in ((x0, mid - OPEN - PIER), (mid + OPEN + PIER, x1)):
        if z - a < 12:
            continue
        q = np.linspace(a, z, max(2, round((z - a) / 6)) + 1)
        with wearing(M, BLANK=(K.CONCRETE, "#8d8c84", 0), LEVEL=(K.CONCRETE, "#8b8a85", 0), TIMBER=(K.WOOD, "#4b4335", 0)):
            S.beam(M, b, q, lambda k: -edge(k), edge, lambda k: base(k) - .62, base, BLANK)
            for p in np.arange(a + 9, z - 4, 18.0):  # pipes filled with concrete, two metres thick
                at = Place(b, p)
                for v in np.linspace(-(W - 3), W - 3, 6):
                    r = [(1.0 * np.cos(t), v + 1.0 * np.sin(t)) for t in np.linspace(0, 2 * np.pi, 15)[:-1]]
                    loft(M, at, r, S._bed(b, p) - at.y, r, floor - .6 - at.y, BLANK)
            for e in (1, -1):  # old fenders along its edge
                for h in (-.22, -.48):
                    S.beam(M, b, q, *sorted((e * (W + .02), e * (W + .14))), lambda k: base(k) + h - .09, lambda k: base(k) + h + .09, TIMBER)
        for e in (1, -1):
            with wearing(M, ACCENT=paint):
                _rail(M, [Place(b, k, e * (W - .18), floor)(0, 0, 0) for k in np.linspace(a, z, max(2, round((z - a) / 2.35)) + 1)])
            _restaurants(M, b, a + 2, z - 2, e, W - 5.0, floor, rng)
    # the piers the leaves turn on, each on a platform that stands out into the stream on either side
    for sg in (-1, 1):
        c = mid + sg * (OPEN + PIER / 2)
        at = Place(b, c)
        bed, low = S._bed(b, c) - at.y, floor - at.y
        out = W + 9.5
        plan = [(-8, -out + 4), (-5, -out), (5, -out), (8, -out + 4), (8, out - 4), (5, out), (-5, out), (-8, out - 4)]
        with wearing(M, BLANK=(K.CONCRETE, "#9a988f", 0)):
            loft(M, at, plan, bed, plan, low, BLANK, top=BLANK)
            block(M, at, -7.2, 7.2, -(W - 1.2), W - 1.2, low, -SOFFIT + .3, BLANK, top=False)
        for e in (1, -1):
            _tower(M, b, c, e, W, floor)
            with wearing(M, ACCENT=paint):
                ring = [(-7.8, W + .2), (-7.8, out - 4.1), (-4.9, out - .2), (0, out - .2), (4.9, out - .2), (7.8, out - 4.1), (7.8, W + .2)]
                pts = [np.array(p) for p in ring]
                fine = [pts[0]]
                for p, r in zip(pts, pts[1:]):
                    n = max(1, round(float(np.hypot(*(r - p))) / 2.3))
                    fine += [p + (r - p) * k / n for k in range(1, n + 1)]
                _rail(M, [at(a, e * v, low) for a, v in fine])
