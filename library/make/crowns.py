"""How a tree of each sort stands: trunk, limbs, and where its sprays sit. Metres, foot at the origin, y up.

A specimen is what the viewer draws: a trunk of RINGS rings, up to LIMBS limbs of LRINGS rings each, and up to SPRAYS sprays, each
the middle of a card with half its breadth (u) and half its length (v). Broad crowns are grown by letting twigs reach
for the empty places in a crown of the species' own outline, which is how branches come to fork as they do.
"""

from __future__ import annotations

import math
from dataclasses import dataclass, field

import numpy as np
from scipy.spatial import cKDTree

from leaves import unit

SPRAYS, RINGS, LIMBS, LRINGS = 2800, 14, 110, 5


@dataclass
class Tree:
    h: float
    r: float
    cards: list = field(default_factory=list)  # (middle, u, v, tone, sway, picture, slice, out or None)
    limbs: list = field(default_factory=list)  # (5 points, 5 radii)
    trunk: tuple = ()  # (14 points, radii)

    def card(self, c, u, v, tone, sway, pic=0, part=0, out=None):
        self.cards.append((np.asarray(c, float), np.asarray(u, float), np.asarray(v, float), tone, sway, pic, part, out))


def across(v, want) -> np.ndarray:
    """The unit direction nearest to `want` that is square to v."""
    w = np.asarray(want, float) - v * (np.dot(want, v))
    return unit(w) if np.linalg.norm(w) > 1e-4 else unit(np.cross(v, [.31, .2, .93]))


def _any(rng) -> np.ndarray:
    return unit(rng.normal(size=3))


def _outline(sp: dict):
    """Radius of the crown, in shares of its widest, by share of the way from its base to its top."""
    pts = np.array(sp.get("crown", [(0, .35), (.12, .75), (.35, 1), (.6, .92), (.82, .62), (.95, .28), (1, .02)]), float)
    return lambda t: np.interp(t, pts[:, 0], pts[:, 1])


def _lobes(rng, much: float):
    """The outline pushed in and out by slow waves round it and up it."""
    k = [(1 + i % 3, rng.uniform(1.5, 5.5), rng.uniform(0, 6.28), rng.uniform(0, 6.28), rng.uniform(.5, 1)) for i in range(5)]
    return lambda a, t: 1 + much * .36 * (sum(np.sin(a * n + p) * np.sin(t * f * 2 + q) * g for n, f, p, q, g in k) - .2)


def _heart(sp, rng, h, top):
    """The trunk's line."""
    bend, lean, a, b = rng.uniform(0, 6.28), sp.get("lean", .03) * h * rng.uniform(.4, 1.5), rng.uniform(0, 6.28), rng.uniform(0, 6.28)
    crook = sp.get("crook", .012)

    def at(y):
        t = np.asarray(y, float) / h
        s, q = lean * np.maximum(t, 0) ** 1.3 + np.sin(t * 5 + a) * crook * h * t, np.sin(t * 7 + b) * crook * .85 * h * t
        return np.stack([math.cos(bend) * s - math.sin(bend) * q, np.asarray(y, float), math.sin(bend) * s + math.cos(bend) * q], -1)

    return at


def _trunk(tree, sp, heart, top, foot, keep: float):
    """keep: how thick it still is at its top."""
    f = (np.arange(RINGS) / (RINGS - 1)) ** 1.25
    y = -.02 * tree.h + (top + .02 * tree.h) * f
    up = np.maximum(y, 0)
    bulge = sp.get("bulge", 0) * np.sin(np.pi * np.clip(up / top, 0, 1)) ** 1.5
    rad = foot * (1 + sp.get("flare", .55) * np.exp(-up / (foot * 2.2))) * (np.maximum(1 - (1 - keep) * (up / top) ** sp.get("taper", 1.0), .02) + bulge)
    tree.trunk = (heart(y), rad)


# ------------------------------------------------------------------------------------------------------------ broad crowns

def broad(sp: dict, rng, open_: float) -> Tree:
    """open_: 1 for one that grew in a field, 0 for one drawn up in a wood."""
    h, R = sp["h"], sp["r"]
    tree = Tree(h, R)
    base = h * sp.get("base", .22) * (1.35 - .8 * open_ if sp.get("base", .22) < .45 else 1.1 - .15 * open_)  # a kind that stands on a tall bare trunk does so anywhere
    outline, lobe = _outline(sp), _lobes(rng, sp.get("uneven", .5))
    lead = sp.get("leader", .45)
    top = base + (h - base) * lead if lead < .97 else h * .985
    heart = _heart(sp, rng, h, top)

    # places a twig could reach: more toward the outside, in tufts, with sky between them
    n = sp.get("reach", 1500)
    t = rng.random(n * 6)
    t = t[rng.random(len(t)) < outline(t) ** 1.3 + .04]
    a = rng.uniform(0, 2 * np.pi, len(t))
    k = np.sqrt(rng.uniform(sp.get("hollow", .12), 1, len(t)))
    q = R * .93 * outline(t) * np.maximum(lobe(a, t), .3) * k
    c = heart(base + (h * .985 - base) * t)
    P = np.column_stack([c[:, 0] + np.cos(a) * q, c[:, 1], c[:, 2] + np.sin(a) * q])
    tufts = sp.get("tufts", 0)
    if tufts:  # drawn together round some of their number, flattened as this kind's are
        hub = P[rng.permutation(len(P))[:tufts]]
        d, i = cKDTree(hub * [1, 1.6, 1]).query(P * [1, 1.6, 1])
        pull = sp.get("gather", .5)
        P += (hub[i] - P) * np.array([pull * .6, pull * sp.get("flat", 1), pull * .6])
    P = P[rng.permutation(len(P))[:n]]

    # reach for them
    step = sp.get("step", .028) * (h * R * R) ** (1 / 3) * 1.6
    pos, ahead, parent = [], [], []
    if sp.get("stems", 1) > 1:
        for i in range(sp["stems"]):
            b = i / sp["stems"] * 6.283 + rng.uniform(0, .8)
            e = np.array([math.cos(b), 0, math.sin(b)])
            p, d = e * R * .05, unit(e * sp.get("splay", .45) + [0, 1, 0])
            last = -1
            for j in range(max(2, int(base / step) + 1)):
                pos.append(p.copy()); ahead.append(d); parent.append(last)
                last = len(pos) - 1
                p = p + d * step
                d = unit(d + rng.normal(0, .08, 3) + [0, .05, 0])
    else:
        y = np.arange(0, max(top, base + step), step)
        for i, p in enumerate(heart(y)):
            pos.append(p); ahead.append(np.array([0., 1, 0])); parent.append(i - 1)
    fork = 0 if sp.get("stems", 1) > 1 else base * sp.get("fork", .92)
    climb, wild = sp.get("climb", .12), sp.get("wild", .14)
    alive = np.ones(len(P), bool)
    for _ in range(90):
        if not alive.any():
            break
        N = np.array(pos)
        ok = np.nonzero(N[:, 1] >= fork)[0]
        d, i = cKDTree(N[ok]).query(P[alive])
        far = d < step * 14
        if not far.any():
            break
        near = ok[i]
        dirs = (P[alive] - N[near]) / np.maximum(d, 1e-6)[:, None]
        grew = 0
        for b in np.unique(near[far]):
            m = (near == b) & far
            w = dirs[m].mean(0)
            w = unit(unit(w) + ahead[b] * .55 + [0, climb, 0] + rng.normal(0, wild, 3))
            if sum(1 for q in range(max(0, b), len(pos)) if parent[q] == b) >= 3:
                continue
            pos.append(pos[b] + w * step); ahead.append(w); parent.append(int(b))
            grew += 1
        if not grew:
            break
        d2, _ = cKDTree(np.array(pos)).query(P)
        alive &= d2 > step * 1.7
    pos, ahead, parent = np.array(pos), np.array(ahead), np.array(parent)

    # what each piece carries, and so how thick it is
    kids: list[list[int]] = [[] for _ in pos]
    for i, p in enumerate(parent):
        if p >= 0:
            kids[p].append(i)
    load = np.zeros(len(pos))
    for i in range(len(pos) - 1, -1, -1):
        load[i] = 1 if not kids[i] else sum(load[k] for k in kids[i]) + .12
    roots = [i for i in range(len(pos)) if parent[i] < 0]
    foot = sp["trunk"]
    e = 1 / sp.get("pipe", 2.15)
    rad = foot * (load / max(load[i] for i in roots)) ** e * (.86 if len(roots) < 2 else .8)
    # droop: what is long and thin hangs
    sag = sp.get("droop", 0)
    if sag:
        out = np.hypot(pos[:, 0], pos[:, 2])
        pos[:, 1] -= sag * out**1.6 / R**.6 * np.clip(1 - rad / foot, 0, 1)

    # cut into limbs: each goes on along its stoutest child
    trunk_line = set()
    if len(roots) < 2:
        i = roots[0]
        while kids[i] and pos[i, 1] < top - step * .5:
            trunk_line.add(i)
            up = [k for k in kids[i] if k == i + 1 and parent[k] == i]
            i = up[0] if up else max(kids[i], key=lambda k: load[k])
        keep = max(.04, min(.8, rad[max(trunk_line)] / foot)) if trunk_line else .4
        _trunk(tree, sp, heart, top, foot, keep if lead < .9 else .06)
    else:
        _trunk(tree, sp, heart, h * .05, foot * .4, .5)
    starts = [(i, parent[i]) for i in range(len(pos)) if parent[i] < 0 and len(roots) > 1 or parent[i] >= 0 and i not in trunk_line and (parent[i] in trunk_line)]
    paths = []
    while starts:
        i, p = starts.pop()
        path = [p] if p >= 0 else []
        while True:
            path.append(i)
            if not kids[i]:
                break
            go = max(kids[i], key=lambda k: load[k])
            starts += [(k, i) for k in kids[i] if k != go]
            i = go
        paths.append(path)
    pieces = []
    for path in paths:
        L = len(path)
        cut = max(1, round((L - 1) / 9))
        for j in range(cut):
            a, b = round(j * (L - 1) / cut), round((j + 1) * (L - 1) / cut)
            if b <= a:
                continue
            s = np.linspace(a, b, LRINGS)
            idx, f = np.minimum(s.astype(int), L - 2), None
            f = (s - idx)[:, None]
            p0, p1 = pos[np.array(path)[idx]], pos[np.array(path)[idx + 1]]
            r0, r1 = rad[np.array(path)[idx]], rad[np.array(path)[idx + 1]]
            rr = r0 * (1 - f[:, 0]) + r1 * f[:, 0]
            if a == 0:
                rr[0] = min(rr[0], rr[1] * 1.25)  # a limb is no thicker where it leaves than it is
            pieces.append((p0 * (1 - f) + p1 * f, rr))
    pieces.sort(key=lambda q: -q[1][0] * np.linalg.norm(q[0][-1] - q[0][0]))
    tree.limbs = pieces[:LIMBS]

    # sprays along everything thin, thickest at the ends
    m = min(SPRAYS, sp["sprays"])
    thin = np.nonzero((load <= sp.get("leafy", 5)) & (pos[:, 1] > base * .75))[0]
    w = 1 / load[thin] ** .7
    w *= np.where([not kids[i] for i in thin], 1.8, 1)
    pick = rng.choice(thin, m, p=w / w.sum())
    S, wide = sp["spray"], sp.get("breadth", .5) * sp["spray"]
    lift, hang, loose = sp.get("lift", .25), sp.get("hang_sprays", 0), sp.get("loose", .75)
    flat = sp.get("layer", 0)
    shade = {}
    mid = heart(base + (h - base) * .42)
    for i in pick:
        size = S * rng.uniform(.72, 1.22)
        o = pos[i] + _any(rng) * rng.random() ** .5 * step * sp.get("spread", 1.1) * [1, sp.get("flat_spread", .8), 1]
        away = unit((pos[i] - mid) * [1, .8, 1] + 1e-3)
        v = unit(ahead[i] * .8 + away * .45 + np.array([0, lift - hang, 0]) + _any(rng) * loose)
        if flat:
            v = unit(v * [1, 1 - flat, 1])
        u = across(v, _any(rng) * (1 - flat) + np.cross(v, [0, 1, 0]) * flat * 2)
        key = tuple((pos[i] // (R * .28)).astype(int))
        tone = .5 * shade.setdefault(key, rng.random()) + .5 * rng.random()
        k = (pos[i, 1] - base) / (h - base)
        tree.card(o + v * size * .32, u * wide * size / S, v * size * .5, tone, .4 + .5 * max(0, k), int(rng.random() * 2), 0, away)
    return tree


# ------------------------------------------------------------------------------------------------------------ needles on whorled boughs

def spire(sp: dict, rng, open_: float) -> Tree:
    h, R = sp["h"], sp["r"]
    tree = Tree(h, R)
    b = sp.get("bough", {})
    base = h * sp.get("base", .07) * (1.6 - 1.1 * open_)
    outline, lobe, heart = _outline(sp | {"crown": sp.get("crown", [(0, .62), (.06, .92), (.14, 1), (.4, .74), (.7, .40), (.9, .14), (1, .02)])}), _lobes(rng, sp.get("uneven", .4)), _heart(sp, rng, h, h)
    _trunk(tree, sp, heart, h * .985, sp["trunk"], .05)
    n, big = b.get("many", 150), []
    whorl = b.get("whorl", 0)
    S, breadth = sp["spray"], sp.get("breadth", .4)
    low, high = b.get("low", -.25), b.get("high", .6)  # how steeply boughs leave the trunk at the crown's foot and at its top
    m = min(SPRAYS, sp["sprays"])
    spots = []
    for i in range(n):
        f = (i + rng.random()) / n
        if whorl:
            f = (math.floor(f * whorl) + rng.normal(.5, .07)) / whorl
        t = float(np.clip(f, 0, .995)) ** b.get("crowd", .95)
        y, a = base + (h * .985 - base) * t, i * 2.39996 + rng.normal(0, .3)
        L = R * float(outline(t)) * float(np.clip(lobe(a, t), .35, 1.6)) * rng.uniform(.72, 1.12) + .02 * R
        if rng.random() < b.get("lost", .08):
            L *= .4
        o, d = heart(y), np.array([math.cos(a), 0, math.sin(a)])
        el = low + (high - low) * t**1.4 + rng.normal(0, .07)
        sag, lift = b.get("sag", .25) * (1 - .6 * t), b.get("tip", .2)
        line = lambda s, o=o, d=d, L=L, el=el, sag=sag, lift=lift: o + d * (L * s * math.cos(el)) + np.array([0, L * (s * math.sin(el) - sag * s**1.6 + lift * s**3.2), 0])
        r0 = b.get("thick", .011) * L + .006
        big.append((np.array([line(s) for s in np.linspace(0, .95, LRINGS)]), r0 * np.array([1, .8, .6, .4, .2]), L))
        k = max(3, L / R)
        spots += [(i, line, L, t, d)]
    room = np.array([max(.12, s[2] / R) ** b.get("fill", 1.35) for s in spots])
    each = np.maximum(3, np.round(room / room.sum() * m)).astype(int)
    bare = b.get("bare", .12)
    for (i, line, L, t, d), c in zip(spots, each):
        shade = rng.random()
        for j in range(c):
            s = bare + (1.0 - bare) * (1 - ((j + rng.random()) / c) ** b.get("tipward", .8) * .97)
            p, e = line(s), line(min(1.06, s + .08))
            ax = unit(e - p)
            side = 1 if j % 2 else -1
            size = S * rng.uniform(.75, 1.2) * (.42 + .58 * min(1, L / R + .15)) * (1.12 - .42 * s)
            how = rng.random()
            if j == 0:
                v, u = ax, np.cross([0, 1, 0], ax)
            elif how < b.get("hang", .2):  # what hangs from the bough
                v = unit(ax * .4 + [0, -1, 0] + _any(rng) * .25)
                u = ax
            elif how < b.get("hang", .2) + b.get("up", 0):
                v = unit(ax * .5 + [0, 1, 0] + _any(rng) * .3)
                u = _any(rng)
            else:
                out = np.cross([0, 1, 0], ax)
                k = b.get("splay", .85)
                v = unit(ax * (1 - k * .45) + out * side * k + np.array([0, b.get("dish", -.12) + rng.normal(0, .10), 0]))
                u = np.cross([0, 1, 0], v)
            u = across(v, u + _any(rng) * b.get("rough", .30))
            tree.card(p + v * size * .42, u * size * breadth, v * size * .5, .45 * shade + .55 * rng.random(), .35 + .4 * s, int(rng.random() * 2))
    for j in range(8):
        v = unit([rng.normal(0, .3), 1, rng.normal(0, .3)])
        tree.card(heart(h * (.93 + .05 * rng.random())), across(v, _any(rng)) * S * .16, v * S * .30, rng.random(), .8, j % 2)
    big.sort(key=lambda q: -q[2])
    tree.limbs = [(p, r) for p, r, _ in big[:LIMBS]]
    return tree


# ------------------------------------------------------------------------------------------------------------ columns, palms

def column(sp: dict, rng, open_: float) -> Tree:
    h, R = sp["h"], sp["r"]
    tree = Tree(h, R)
    outline, lobe, heart = _outline(sp), _lobes(rng, sp.get("uneven", .25)), _heart(sp, rng, h, h)
    _trunk(tree, sp, heart, h * .93, sp["trunk"], .1)
    base, S = h * sp.get("base", .035), sp["spray"]
    for i in range(14):
        a, y = rng.uniform(0, 6.28), base + (h * .5 - base) * i / 14
        o = heart(y)
        d = np.array([math.cos(a), 0, math.sin(a)])
        s = np.linspace(0, 1, LRINGS)[:, None]
        tree.limbs.append((o + d * R * .75 * s**.8 + np.array([0, h * .16, 0]) * s**1.4, sp["trunk"] * .3 * (1 - .75 * s[:, 0])))
    for _ in range(min(SPRAYS, sp["sprays"])):
        t, a = rng.random() ** .85, rng.uniform(0, 6.283)
        o, q = heart(base + (h * .97 - base) * t), R * float(outline(t)) * float(lobe(a, t)) * (.35 + .58 * math.sqrt(rng.random()))
        d = np.array([math.cos(a), 0, math.sin(a)])
        v = unit(d * sp.get("fan", .42) + [0, 1, 0] + _any(rng) * .28)
        size = S * rng.uniform(.7, 1.2)
        tree.card(o + d * q, across(v, np.cross(d, v) + _any(rng) * .6) * size * sp.get("breadth", .35), v * size * .5, rng.random(), .5 * t, int(rng.random() * 2), 0, d)
    return tree


def palm(sp: dict, rng, open_: float) -> Tree:
    """A bare stem and a head of fronds: feathers bent along five pieces, or fans."""
    h, R, k = sp["h"], sp["r"], sp["frond"]
    top = h * sp.get("leader", .8)
    tree, heart = Tree(h, R), _heart(sp, rng, h, top)
    _trunk(tree, sp, heart, top, sp["trunk"], sp.get("keep", .75))
    crown, n = heart(top), k["many"]
    L0 = k["long"]
    for i in range(n):
        f = i / n
        a, old = i * 2.39996 + rng.normal(0, .12), f > 1 - k.get("dead", .10)
        d = np.array([math.cos(a), 0, math.sin(a)])
        el = k.get("old", -1.1) if old else k.get("young", 1.35) - f * k.get("open", 1.7) + rng.normal(0, .06)
        L = L0 * (k.get("short", .7) if old else 1) * rng.uniform(.88, 1.08) * (.72 + .28 * min(1, f * 6))
        if k.get("fan"):
            v = d * math.cos(el) + np.array([0, math.sin(el), 0])
            v = unit(v + _any(rng) * .08)
            u = across(v, np.cross([0, 1, 0], d) + _any(rng) * .25)
            o = crown - [0, (f if not old else rng.random() * k.get("skirt", .1)) * sp["trunk"] * 4, 0]
            fall = v * .92 + np.array([0, -.16, 0])
            tree.card(o + fall * L * .5, u * L * k["fan"], v * L * .5, .1 if old else .3 + .5 * rng.random(), .5, 1 if old else 0, 0, unit(d * .4 + [0, .8, 0]))
            continue
        fall = k.get("arch", 1.0) * (.75 + .5 * f) if not old else .3
        p, e, roll = crown + d * sp["trunk"] * .7 - [0, f * sp["trunk"] * 2.5, 0], el, rng.normal(0, .3)
        for s in range(5):
            q = p + (d * math.cos(e) + np.array([0, math.sin(e), 0])) * L / 5
            v = unit(q - p)
            u0 = np.array([-d[2], 0, d[0]])
            nn = np.cross(u0, v)
            up = 1 if nn[1] > 0 else -1
            tone = 0 if old else .25 + .5 * rng.random()
            for fold in (-k.get("fold", .42), k.get("fold", .42)):
                tree.card((p + q) / 2, unit(u0 + nn * (roll + fold)) * L * k.get("wide", .17), v * L / 5 * .505, tone, .4 + s * .12, 1 if old else 0, 1 + s, unit(np.array([d[0] * .35, .8, d[2] * .35]) + nn * .5 * up + u0 * fold * up))
            p = q
            e -= fall / 5 * (1 + s * .35)
    for _ in range(sp.get("stubs", 40)):
        a, y = rng.uniform(0, 6.28), top - rng.random() * sp.get("booted", .06) * h
        o, d = heart(y), np.array([math.cos(a), 0, math.sin(a)])
        s = np.linspace(0, 1, LRINGS)[:, None]
        tree.limbs.append((o + d * (sp["trunk"] * .7 + .26 * s) + np.array([0, .3, 0]) * s, np.array([.05, .045, .04, .03, .012])))
    return tree


FORMS = {"broad": broad, "spire": spire, "column": column, "palm": palm}


# ------------------------------------------------------------------------------------------------------------ how open each spray is to the sky

def lit(tree: Tree) -> tuple[np.ndarray, callable]:
    """Which way the most sky lies from each spray, and how much of it there is, by looking out through the crown it is in."""
    n, R, H = 20, tree.r, tree.h
    ext = max(R * 1.35, max((max(abs(c[0][0]), abs(c[0][2])) for c in tree.cards), default=R) * 1.02)
    lo, size = np.array([-ext, -.02 * H, -ext]), np.array([2 * ext, 1.08 * H, 2 * ext]) / n
    C = np.array([c[0] for c in tree.cards])
    area = np.array([np.linalg.norm(c[1]) * np.linalg.norm(c[2]) for c in tree.cards]) * 4 * .25
    i = np.clip(((C - lo) / size).astype(int), 0, n - 1)
    grid = np.zeros((n, n, n))
    np.add.at(grid, tuple(i.T), area / size.prod())
    from scipy.ndimage import map_coordinates
    k = np.arange(24)
    y = 1 - (k + .5) / 24 * 1.45
    q = np.sqrt(1 - y * y)
    dirs = np.column_stack([q * np.cos(k * 2.39996), y, q * np.sin(k * 2.39996)])
    w = .35 + .65 * np.maximum(y, 0)
    step = max(size[0], R * .12)

    def look(p: np.ndarray):
        p = np.atleast_2d(p)
        s, o = np.zeros_like(p), np.zeros(len(p))
        for d, wd in zip(dirs, w):
            depth = np.zeros(len(p))
            for j in np.arange(.6, 13):
                depth += map_coordinates(grid, ((p + d * step * j - lo) / size - .5).T, order=1, mode="constant") * step
            t = np.exp(-.85 * depth) * wd
            o += t
            s += d * t[:, None]
        s /= np.maximum(np.linalg.norm(s, axis=1), 1e-6)[:, None]
        return s, o / w.sum()

    return look
