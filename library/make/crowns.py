"""How a tree of each sort stands: trunk, limbs, and where its sprays sit. Metres, foot at the origin, y up.

A specimen is what the viewer draws: a trunk of RINGS rings, up to LIMBS lengths of limb of LRINGS rings each (stoutest first),
and up to SPRAYS twigs, each the middle of its box with half its breadth (u) and half its length (v); its upper side is
u x v, or the other way for the twigs that are mirrored. Broad crowns are grown by letting branches reach for the empty places in a
crown of the species' own outline, which is how branches come to fork as they do. Then each is as thick as what it carries asks
for, and hangs by its own weight; and twigs stand on the wood, along it and at its ends, with their upper sides to the light.
"""

from __future__ import annotations

import math
from dataclasses import dataclass, field

import numpy as np
from scipy.spatial import cKDTree

from leaves import unit

SPRAYS, RINGS, LIMBS, LRINGS = 2800, 20, 600, 6


@dataclass
class Tree:
    h: float
    r: float
    cards: list = field(default_factory=list)  # (middle, u, v, tone, sway, picture, slice, out or None)
    limbs: list = field(default_factory=list)  # (5 points, 5 radii)
    trunk: tuple = ()  # (14 points, radii)

    def card(self, c, u, v, tone, sway, pic=0, part=0, out=None):
        self.cards.append((np.asarray(c, float), np.asarray(u, float), np.asarray(v, float), tone, sway, pic, part, out))

    def twig(self, foot, v, up, size, breadth, tone, sway, pic=0, out=None, mirrored=False):
        """One twig from its foot along v, its upper side turned to `up` as far as it goes. breadth: half of it, as a share of its length."""
        v = unit(v)
        u = np.cross(v, across(v, up)) * (-1 if mirrored else 1)
        self.card(np.asarray(foot, float) + v * size / 2, u * size * breadth, v * size / 2, tone, sway, pic + (8 if mirrored else 0), 0, out)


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
    """A trunk that goes on to the top of the tree. keep: how thick it still is there."""
    f = (np.arange(RINGS) / (RINGS - 1)) ** 1.25
    y = -.02 * tree.h + (top + .02 * tree.h) * f
    up = np.maximum(y, 0)
    bulge = sp.get("bulge", 0) * np.sin(np.pi * np.clip(up / top, 0, 1)) ** 1.5
    rad = foot * _flare(sp, up, foot) * (np.maximum(1 - (1 - keep) * (up / top) ** sp.get("taper", 1.0), .02) + bulge)
    tree.trunk = (heart(y), rad)


def _flare(sp, y, foot):
    return 1 + sp.get("flare", .55) * np.exp(-np.maximum(y, 0) / (foot * 2.2))


# ------------------------------------------------------------------------------------------------------------ broad crowns

def _places(sp, rng, heart, base, h, R, n):
    """Where there is room for leaves: more toward the outside, drawn together in tufts or clouds as this kind's are, with sky between."""
    outline, lobe = _outline(sp), _lobes(rng, sp.get("uneven", .5))
    low, turn = sp.get("heads", .34) * sp.get("uneven", .5), rng.uniform(0, 6.28, 2)  # no crown is one dome: it has several heads, and some stay lower than others, the middle one too
    dip = lambda x, z: np.sin(x * 2.9 + turn[0]) * np.sin(z * 2.9 + turn[1]) + .35 * np.sin(x * 5.3 - z * 4.1 + turn[0])
    disc = rng.uniform(-.7, .7, (400, 2))
    least, most = np.percentile(dip(*disc.T), [2, 98])

    def at(t, a, k):
        q = R * .93 * outline(t) * np.maximum(lobe(a, t), .3) * k
        c = heart(base + (h * .985 - base) * t * (1 - low * np.clip((dip(np.cos(a) * k, np.sin(a) * k) - least) / (most - least), 0, 1)))
        return np.column_stack([c[:, 0] + np.cos(a) * q, c[:, 1], c[:, 2] + np.sin(a) * q])

    clouds = sp.get("clouds")
    if clouds:  # heads of foliage at the ends of bare limbs, each as far from the rest as may be
        m = clouds["many"]
        t = clouds.get("from", 0) + (1 - clouds.get("from", 0)) * (np.arange(m) + rng.uniform(.1, .9, m)) / m
        a = np.arange(m) * 2.39996 + rng.normal(0, .5, m)
        hub = at(t, a, rng.uniform(clouds.get("near", .45), .84, m))
        size = clouds["size"] * R * rng.uniform(.7, 1.3, m) * (.55 + .45 * outline(t))
        i = rng.choice(m, n, p=size**2 / (size**2).sum())
        d = rng.normal(size=(n, 3))
        d /= np.linalg.norm(d, axis=1)[:, None]
        d[:, 1] = np.where(d[:, 1] < -.25, -d[:, 1], d[:, 1])
        return hub[i] + d * (size[i] * rng.uniform(.35, 1, n) ** .6)[:, None] * [1, clouds.get("flat", .75), 1]
    t = rng.random(n * 6)
    t = t[rng.random(len(t)) < outline(t) ** 1.3 + .04]
    P = at(t, rng.uniform(0, 2 * np.pi, len(t)), np.sqrt(rng.uniform(sp.get("hollow", .12), 1, len(t))))
    if sp.get("tufts"):
        hub = P[rng.permutation(len(P))[:sp["tufts"]]]
        i = cKDTree(hub * [1, 1.6, 1]).query(P * [1, 1.6, 1])[1]
        pull = sp.get("gather", .5)
        P += (hub[i] - P) * np.array([pull * .6, pull * sp.get("flat", 1), pull * .6])
    return P[rng.permutation(len(P))[:n]]


def broad(sp: dict, rng, open_: float) -> Tree:
    """open_: 1 for one that grew in a field, 0 for one drawn up in a wood."""
    h, R = sp["h"], sp["r"]
    tree = Tree(h, R)
    lead, many = sp.get("leader", .45), sp.get("stems", 1) > 1
    base = h * sp.get("base", .22) * (1.35 - .8 * open_ if sp.get("base", .22) < .45 else 1.1 - .15 * open_)  # a kind that stands on a tall bare trunk does so anywhere
    if sp.get("base", .22) >= .10 and not sp.get("strands") and not many:  # where people and deer walk under it, nothing grows lower than they reach
        base = max(base, 2.6 + sp["spray"] * .4 if h > 8 else h * .26)
    top = base + (h - base) * lead if lead < .9 else h * .985
    heart = _heart(sp, rng, h, top)
    P = _places(sp, rng, heart, base, h, R, sp.get("reach", 1900))

    # reach for them
    step = sp.get("step", .040) * (h * R * R) ** (1 / 3)
    pos, ahead, parent = [], [], []
    if many:
        for i in range(sp["stems"]):
            b = i / sp["stems"] * 6.283 + rng.uniform(0, .8)
            e = np.array([math.cos(b), 0, math.sin(b)])
            p, d = e * sp["trunk"] * .35, unit(e * sp.get("splay", .45) * rng.uniform(1.5, 2.6) + [0, 1, 0])  # out of one foot, sideways first and then up
            side = np.cross([0, 1, 0], e) * rng.normal(0, .5)
            last = -1
            for j in range(max(2, int(base / step) + 1)):
                pos.append(p.copy()); ahead.append(d); parent.append(last)
                last = len(pos) - 1
                p = p + d * step
                d = unit(d * [.86, 1, .86] + rng.normal(0, .17, 3) * [1, .3, 1] + side * .16 * math.cos(j * 1.3) + [0, .10, 0])
        may = np.ones(len(pos), bool)
    else:
        for i, p in enumerate(heart(np.arange(0, max(top, base + step), step))):
            pos.append(p); ahead.append(np.array([0., 1, 0])); parent.append(i - 1)
        # a trunk forks here and there, not all the way up: what it lets go early grows stout
        y, fork = np.array(pos)[:, 1], base * sp.get("fork", .92)
        k = sp.get("limbs", 9 if lead < .7 else 34)
        may = np.zeros(len(pos), bool)
        may[np.searchsorted(y, np.linspace(fork, y[-1], k) + rng.uniform(-.5, .5, k) * (y[-1] - fork) / k).clip(0, len(pos) - 1)] = True
        may[-1] = True
        may &= y >= min(fork, y[-1])
    may = list(may)
    climb, wild = sp.get("climb", .12), sp.get("wild", .14)
    alive, forks, stem = np.ones(len(P), bool), np.zeros(len(pos), int).tolist(), len(pos)
    for _ in range(110):
        if not alive.any():
            break
        ok = np.nonzero(may)[0]
        N = np.array(pos)[ok]
        d, i = cKDTree(N).query(P[alive])
        far = d < step * 18
        if not far.any():
            break
        near = ok[i]
        dirs = (P[alive] - N[i]) / np.maximum(d, 1e-6)[:, None]
        grew = 0
        for b in np.unique(near[far]):
            if forks[b] >= 3:
                continue
            w = unit(dirs[(near == b) & far].mean(0))
            w = unit(w + ahead[b] * sp.get("onward", .7) + [0, climb, 0] + rng.normal(0, wild, 3))
            if parent[b] >= 0 and b >= stem and (c := float(w @ ahead[b])) < .5:  # off a branch, none leaves at a square corner
                w = unit(w + ahead[b] * (.5 - c) * 1.3)
            pos.append(pos[b] + w * step); ahead.append(w); parent.append(int(b)); may.append(True); forks.append(0)
            forks[b] += 1
            grew += 1
        if not grew:
            break
        alive &= cKDTree(np.array(pos)).query(P)[0] > step * 1.35
    pos, parent = np.array(pos), np.array(parent)
    n = len(pos)
    kids: list[list[int]] = [[] for _ in range(n)]
    for i, p in enumerate(parent):
        if p >= 0:
            kids[p].append(i)
    roots = [i for i in range(n) if parent[i] < 0]
    first = np.zeros(n, bool)  # the trunk's own line, or the stems' first pieces
    first[:next((i for i in range(n) if i and parent[i] != i - 1 and parent[i] >= 0 or many and i >= len(roots) * max(2, int(base / step) + 1)), n)] = True

    # what each piece carries, and so how thick it is: from a twig's own thickness at the ends to the trunk's at the foot
    load = np.zeros(n)
    for i in range(n - 1, -1, -1):
        load[i] = sum(load[k] for k in kids[i]) + .10 if kids[i] else 1
    foot, whole = sp["trunk"], max(load[i] for i in roots)
    tip = sp.get("tip", .010 + .012 * foot)
    e = math.log(foot * (.62 if many else 1) / tip) / math.log(whole)
    rad = tip * load**e * np.minimum(1, (load / 9) ** .36)  # the last of a branch runs out into its twigs
    # where a side branch leaves, the branch it leaves turns the other way: that, and not a smooth bow, is how a limb goes
    elbow = sp.get("elbow", .30) * step
    if elbow:
        kick, go_ = np.zeros((n, 3)), [unit(pos[i] - pos[parent[i]]) if parent[i] >= 0 else np.zeros(3) for i in range(n)]
        for i in range(n):
            if parent[i] < 0 or first[i]:
                continue
            kick[i] = kick[parent[i]] * .55
            beside = [k for k in kids[parent[i]] if k != i and not first[k]]
            if beside:
                stout = max(beside, key=lambda k: load[k])
                away = go_[i] - go_[stout]
                kick[i] += away * elbow * min(1, load[stout] / load[i]) ** .5
            kick[i] += rng.normal(0, .28, 3) * elbow
    # bends are eased, for wood has no corners
    for _ in range(sp.get("ease", 3)):
        q = pos.copy()
        for i in range(n):
            if parent[i] >= 0 and kids[i] and not first[i]:
                go = max(kids[i], key=lambda k: load[k])
                q[i] = pos[i] * .5 + (pos[parent[i]] + pos[go]) * .25
        pos = q
    if elbow:
        pos = pos + kick
    # and the long thin ones hang, while their ends turn up to the light again
    droop, rise, new, run = sp.get("droop", .05), sp.get("tips_up", .10), pos.copy(), np.zeros(n)
    for i in range(n):
        p = parent[i]
        if p < 0 or first[i]:
            continue
        run[i] = run[p] + step
        d = pos[i] - pos[p]
        slim = np.clip(1 - rad[i] / (foot * .5), 0, 1)
        d = d + np.array([0, step * (-droop * slim * min(3, run[i] / R * 3) + rise * (load[i] <= 3)), 0])
        new[i] = new[p] + unit(d) * np.linalg.norm(pos[i] - pos[p])
    pos = new
    ahead = np.array([unit(pos[i] - pos[parent[i]]) if parent[i] >= 0 else np.array([0., 1, 0]) for i in range(n)])

    # cut into limbs: each goes on along its stoutest child
    def follow(i):
        path = [i]
        while kids[i]:
            i = max(kids[i], key=lambda k: load[k])
            path.append(i)
        return path

    used, starts, paths = np.zeros(n, bool), [], []
    if many:
        _trunk(tree, sp, heart, h * .045, foot * .85, .6)  # one foot, from which they all come
        starts = [(i, -1) for i in roots]
    elif lead >= .9:
        _trunk(tree, sp, heart, top, foot, .05)
        used[first] = True
        starts = [(k, i) for i in np.nonzero(first)[0] for k in kids[i] if not first[k]]
        thick = np.interp(pos[:, 1], tree.trunk[0][:, 1], tree.trunk[1])
        for k, i in starts:  # no limb is stouter than the trunk it leaves
            rad[k] = min(rad[k], thick[i] * .55)
    else:
        path = follow(roots[0])
        used[path] = True
        line, r = pos[path], rad[path].copy()
        for _ in range(2):
            r[1:-1] = r[1:-1] * .5 + (r[2:] + r[:-2]) * .25
        s = np.concatenate([[0], np.cumsum(np.linalg.norm(np.diff(line, axis=0), axis=1))])
        at = s[-1] * (np.arange(RINGS) / (RINGS - 1)) ** 1.35
        P3 = np.column_stack([np.interp(at, s, line[:, k]) for k in range(3)])
        y = np.maximum(P3[:, 1], 0)
        rr = np.interp(at, s, r) * _flare(sp, y, foot)
        if sp.get("bulge"):
            rr *= 1 + sp["bulge"] * np.sin(np.pi * np.clip(y / base, 0, 1)) ** 1.5
        P3[0, 1] = -.02 * h
        tree.trunk = (P3, rr)
        starts = [(k, i) for i in path for k in kids[i] if not used[k]]
    while starts:
        i, p = starts.pop()
        path = follow(i)
        used[path] = True
        starts += [(k, j) for j in path for k in kids[j] if not used[k]]
        r = rad[path].copy()
        r[-1] = min(r[-1], sp.get("bud", .0035))  # it ends as a bud and not as a pipe
        if len(r) > 2:
            r[-2] *= .7
        paths.append((np.vstack([pos[p:p + 1], pos[path]]) if p >= 0 else pos[path], np.concatenate([[min(rad[p], r[0] * 1.9)], [min(r[0] * 1.18, rad[p])], r[1:]]) if p >= 0 else r))
    tree.limbs = _pieces(paths)

    # twigs: on everything thin, along it and at its ends
    m = min(SPRAYS, sp["sprays"])
    slim = np.nonzero((load <= sp.get("leafy", 4)) & ~first & (pos[:, 1] > base * .8))[0]
    ends = np.array([not kids[i] for i in slim])
    w = np.where(ends, 1.5, 1.0) / load[slim] ** .5
    each = np.floor(w / w.sum() * m + rng.random(len(slim))).astype(int)
    S, breadth = sp["spray"], sp.get("breadth", .5)
    lift, hang, loose, flat = sp.get("lift", .15), sp.get("hang_sprays", 0), sp.get("loose", .5) * .5, sp.get("layer", 0)
    mid = heart(base + (h - base) * .40)
    shade = {}
    strands = sp.get("strands")
    if strands:  # the top is covered first, each branch end by the arching start of a whip, so that none stands out bare
        for i in slim[ends & (pos[slim, 1] > h * .5)]:
            away = unit((pos[i] - mid) * [1, 0, 1] + 1e-3)
            for j in range(2):
                v = unit(ahead[i] * [1, .5, 1] + away * .5 + _any(rng) * .35 - [0, .25 + .3 * j, 0])
                tree.twig(pos[i] - ahead[i] * step * .5 * (j + 1), v, away + _any(rng) * .5 + [0, .6, 0], S * rng.uniform(.6, .9), breadth, rng.random(), .8, 0, away, rng.random() < .5)
    for q in rng.permutation(len(slim)) if strands else range(len(slim)):
        i, end, c = slim[q], ends[q], each[q] if not strands else 1 + (ends[q] and rng.random() < .5)
        key = tuple((pos[i] // (R * .28)).astype(int))
        patch = shade.setdefault(key, rng.random())
        turn = rng.uniform(0, 6.283)
        for j in range(c):
            size = S * float(np.clip(rng.lognormal(0, .18), .7, 1.3))
            t = 0 if end and j == 0 else rng.random()
            foot_ = pos[i] + (pos[parent[i]] - pos[i]) * t
            away = unit((foot_ - mid) * [1, .8, 1] + 1e-3)
            axis = ahead[i]
            if end and j == 0:
                v = axis + _any(rng) * loose * .6
            else:  # side shoots: round the branch, but more to where the light and the room are
                turn += 2.39996
                a, b = across(axis, [0, 1, 0]), None
                b = np.cross(axis, a)
                side = unit(a * math.cos(turn) * .6 + b * math.sin(turn) + across(axis, away) * .6)
                k = rng.normal(sp.get("shoot", .85), .2)
                v = axis * math.cos(k) + side * math.sin(k) + _any(rng) * loose * .5
            v = unit(v)
            v = unit(v + np.array([0, lift - hang, 0]) + away * .25)
            if flat:
                v = unit(v * [1, 1 - flat, 1])
            tone = .5 * patch + .5 * rng.random()
            sway = .4 + .5 * max(0, (foot_[1] - base) / (h - base))
            up = np.array([0, 1., 0]) + away * sp.get("face", .45) * (1 - flat) + _any(rng) * .3 * (1 - flat * .7)
            if strands:  # whips that hang from there, each twig from the end of the last
                reach = min(strands["long"] * rng.uniform(.45, 1.15), foot_[1] - h * strands.get("clear", .03) * rng.uniform(.5, 3))
                p, d = foot_, unit(v * [1, .4, 1] + away * .5)
                while reach > size * .45 and len(tree.cards) < m:
                    d = unit(d * [.62, 1, .62] + [0, -strands.get("fall", .9), 0] + _any(rng) * .06)
                    tree.twig(p, d, away + _any(rng) * .5, size, breadth, tone, sway + .2, 0, away, rng.random() < .5)
                    p = p + d * size * .93
                    reach -= size * .93
                continue
            tree.twig(foot_, v, up, size, breadth, tone, sway, int(rng.random() >= sp["flower"].get("twigs", .5)) if "flower" in sp else 0, away, rng.random() < .5)
    if not strands and "needle" not in sp:  # short shoots here and there on the limbs, which are nowhere bare for long
        for i in np.nonzero((load > sp.get("leafy", 4)) & (load < 60) & ~first & (pos[:, 1] > base))[0]:
            if rng.random() < sp.get("shoots", .16):
                a = across(ahead[i], _any(rng))
                tree.twig(pos[i], unit(a + ahead[i] * .5 + [0, .3, 0]), np.array([0, 1., 0]) + _any(rng) * .3, S * rng.uniform(.35, .6), breadth, .3 * rng.random(), .4, 1 if "flower" in sp else 0, a, rng.random() < .5)
    spare = _leader(tree, heart, top, S, breadth, rng) if lead >= .9 and not many else []
    if len(tree.cards) > SPRAYS - len(spare):
        tree.cards = [tree.cards[i] for i in np.sort(rng.permutation(len(tree.cards))[:SPRAYS - len(spare)])]
    tree.cards += spare
    return tree


def _leader(tree: Tree, heart, top: float, S: float, breadth: float, rng) -> list:
    """The year's shoot and the young whorls under it, which cover a trunk that runs on past its last boughs: without them it ends as a bare pole."""
    C = np.array([c[0] for c in tree.cards])
    on = np.hypot(*(C - np.array([heart(y) for y in C[:, 1]]))[:, [0, 2]].T) < S * .8
    high = np.sort(C[on, 1])
    y = max(high[-min(len(high), 12)] if len(high) else 0, top - 3 * S)
    held, tree.cards = tree.cards, []
    while y < top:
        f, a = (top - y) / S, rng.uniform(0, 6.28)
        for j in range(5):
            d = np.array([math.cos(a + j * 1.257), .75 + rng.normal(0, .15), math.sin(a + j * 1.257)])
            tree.twig(heart(y), d, [0, 1, 0] + _any(rng) * .3, S * min(.9, .38 + .22 * f) * rng.uniform(.8, 1.15), breadth, rng.random(), .8, 0, d * [1, .5, 1], j % 2 == 0)
        y += S * .24
    for j in range(3):
        tree.twig(heart(top) - np.array([0, S * .22, 0]), np.array([0, 1, 0]) + _any(rng) * .22, _any(rng), S * .45, breadth * .8, rng.random(), .85, 0, None, j % 2 == 0)
    tree.cards, spare = held, tree.cards
    return spare


def _pieces(paths) -> list:
    """Paths of (points, radii) cut into lengths of LRINGS rings that follow on from one another, the stoutest first. Where that would make
    more than LIMBS, the slender ones are cut into longer lengths, and then the shortest go."""
    paths = [q for q in paths if len(q[0]) > 1]
    slim, long = float(np.median([r[0] for _, r in paths] or [0])), 7
    while long < 24 and sum(max(1, round((len(p) - 1) / (long if r[0] <= slim else 7))) for p, r in paths) > LIMBS:
        long += 1
    out = []
    for p, r in paths:
        L = len(p)
        if L < 2:
            continue
        cut = max(1, round((L - 1) / (long if r[0] <= slim else 7)))
        # through the points smoothly, not from one to the next
        s = np.linspace(0, L - 1, cut * (LRINGS - 1) + 1)
        i = np.minimum(s.astype(int), L - 2)
        f = (s - i)[:, None]
        q = np.vstack([2 * p[0] - p[1], p, 2 * p[-1] - p[-2]])
        a, b, c, d = q[i], q[i + 1], q[i + 2], q[i + 3]
        line = .5 * (2 * b + (c - a) * f + (2 * a - 5 * b + 4 * c - d) * f**2 + (3 * b - a - 3 * c + d) * f**3)
        rr = r[i] * (1 - f[:, 0]) + r[i + 1] * f[:, 0]
        t = np.gradient(line, axis=0)
        t /= np.maximum(np.linalg.norm(t, axis=1), 1e-9)[:, None]
        for j in range(cut):
            k = slice(j * (LRINGS - 1), (j + 1) * (LRINGS - 1) + 1)
            out.append((line[k], rr[k], t[k]))
    out.sort(key=lambda q: -q[1].mean() * np.linalg.norm(q[0][-1] - q[0][0]))
    return out[:LIMBS]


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
        big.append((np.array([line(s) for s in np.linspace(0, 1, LRINGS)]), .003 + r0 * (1 - np.linspace(0, 1, LRINGS)) ** .8, L))  # it ends as a bud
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
            size = S * rng.uniform(.75, 1.2) * (.24 + .76 * min(1, L / R * 1.1 + .06)) * (1.12 - .42 * s)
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
            up = np.cross(u, v)
            up = up * (1 if up[1] + d @ up * .5 > 0 else -1)
            tree.twig(p - v * size * .06, v, up, size, breadth, .45 * shade + .55 * rng.random(), .35 + .4 * s, 0, None, rng.random() < .5)
    spare = _leader(tree, heart, h * .985, S * .75, breadth * .8, rng)
    if len(tree.cards) > SPRAYS - len(spare):
        tree.cards = [tree.cards[i] for i in np.sort(rng.permutation(len(tree.cards))[:SPRAYS - len(spare)])]
    tree.cards += spare
    big.sort(key=lambda q: -q[2])
    tree.limbs = [(p, r) for p, r, _ in big[:LIMBS]]
    return tree


# ------------------------------------------------------------------------------------------------------------ columns, palms

def column(sp: dict, rng, open_: float) -> Tree:
    """A broom: steep limbs all the way up a trunk that goes on to the tip, each bending up beside it, their twigs close and upright."""
    h, R, S = sp["h"], sp["r"], sp["spray"]
    tree = Tree(h, R)
    outline, lobe, heart = _outline(sp), _lobes(rng, sp.get("uneven", .25)), _heart(sp, rng, h, h)
    _trunk(tree, sp, heart, h * .985, sp["trunk"], .06)
    base, n = h * sp.get("base", .06), sp.get("limbs", 110)
    thick = lambda y: np.interp(y, tree.trunk[0][:, 1], tree.trunk[1])
    feet, turn = [], rng.uniform(0, 6.28)
    for i in range(n):
        f = (i + rng.uniform(0, .8)) / n
        y, turn = base + (h * .93 - base) * f, turn + 2.39996 + rng.normal(0, .15)
        L = h * (.30 - .17 * f) * rng.uniform(.7, 1.25)
        L = min(L, h * .985 - y)
        s = np.linspace(0, 1, LRINGS)
        t = np.clip((y + L * s - base) / (h - base), 0, 1)
        a = turn + rng.normal(0, .25) * s
        q = R * .80 * np.array([float(outline(u)) * float(np.asarray(lobe(b, u))) for u, b in zip(t, a)]) * (1 - np.exp(-s * 3.2)) * math.sqrt(.06 + 1.04 * (i * .7548777 % 1))
        line = heart(y + L * s**1.12) + np.column_stack([np.cos(a) * q, np.zeros(LRINGS), np.sin(a) * q])
        foot = min(thick(y) * .5, .0055 * L + .010)
        tree.limbs.append((line, foot * (1 - .85 * s)))
        feet += [(line, L)] * max(1, round(L * 10))
    m = min(SPRAYS, sp["sprays"])
    lead = heart(np.linspace(h * .72, h * .985, LRINGS))
    for k in range(m):
        line, L = (lead, h * .2) if k < m * .03 else feet[rng.integers(len(feet))]
        t = rng.uniform(.10, 1) ** .8 * (LRINGS - 1)
        j = min(int(t), LRINGS - 2)
        p, ahead = line[j] + (line[j + 1] - line[j]) * (t - j), unit(line[j + 1] - line[j])
        c = heart(p[1])
        away = unit((p - c) * [1, 0, 1] + _any(rng) * .02 * R)
        side = across(ahead, _any(rng) + away * .8)
        v = unit(ahead + side * abs(rng.normal(sp.get("fan", .42), .18)) * 1.6 + [0, .35, 0])
        up = (p[1] - base) / (h - base)
        tree.twig(p, v, away + _any(rng) * .5, S * rng.uniform(.6, 1.2) * (1 - .3 * up), sp.get("breadth", .35), rng.random(), .2 + .5 * up, 0, away, rng.random() < .5)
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
        tree.limbs.append((o + d * (sp["trunk"] * .7 + .26 * s) + np.array([0, .3, 0]) * s, np.interp(np.linspace(0, 1, LRINGS), [0, .5, .8, 1], [.05, .04, .03, .012])))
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
