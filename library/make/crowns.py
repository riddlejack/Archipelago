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

from leaves import length, unit

SPRAYS, RINGS, LIMBS, LRINGS = 2800, 20, 900, 6


@dataclass
class Tree:
    h: float
    r: float
    cards: list = field(default_factory=list)  # (middle, u, v, tone, sway, picture, slice, out or None)
    limbs: list = field(default_factory=list)  # (5 points, 5 radii)
    trunk: tuple = ()  # (14 points, radii)
    drawn: object = None  # the middles of all the wood that is drawn, once it is known

    def card(self, c, u, v, tone, sway, pic=0, part=0, out=None):
        self.cards.append((np.asarray(c, float), np.asarray(u, float), np.asarray(v, float), tone, sway, pic, part, out))

    def on(self, p, far) -> np.ndarray:
        """The nearest place on wood that is drawn, or `p` itself where there is none within `far`."""
        d, i = self.drawn.query(p)
        return self.drawn.data[i] if d < far else np.asarray(p, float)

    def twig(self, foot, v, up, size, breadth, tone, sway, pic=0, out=None, mirrored=False):
        """One twig from its foot along v, its upper side turned to `up` as far as it goes. breadth: half of it, as a share of its length."""
        v = unit(v)
        if self.drawn is not None:
            foot = self.on(foot, size * .6)
        u = np.cross(v, across(v, up)) * (-1 if mirrored else 1)
        self.card(np.asarray(foot, float) + v * size / 2, u * size * breadth, v * size / 2, tone, sway, pic + (8 if mirrored else 0), 0, out)


def _along(lines) -> np.ndarray:
    """Points every centimetre or two along these lines."""
    return np.vstack([a + (b - a) * np.linspace(0, 1, 2 + int(np.linalg.norm(b - a) / .03))[:, None] for p in lines for a, b in zip(p[:-1], p[1:])])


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
    if sp.get("nod"):  # its tip needs rings of its own to bow over
        f = np.concatenate([(np.arange(RINGS - 7) / (RINGS - 7)) ** 1.25 * (1 - sp["nod"]), np.linspace(1 - sp["nod"], 1, 7)])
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
    t = t[outline(t) > .02]  # where the crown has no width it has no leaves: no tuft hangs in the fork of an umbrella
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
    base = h * sp.get("base", .22) * (1.0 if sp.get("pollard") else 1.35 - .8 * open_ if sp.get("base", .22) < .45 else 1.1 - .15 * open_)  # a kind that stands on a tall bare trunk does so anywhere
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
    stem, spokes = len(pos), sp.get("spokes")
    if spokes:  # the trunk ends here, and so many limbs leave it all round, at this angle over the level, bare until they are well out
        may[:], arms = False, []
        apart = spokes[3] if len(spokes) > 3 else 0  # over this share of the trunk's top they leave it one by one, some steep and some low, and none runs straight
        for i in range(spokes[0]):
            a, up, last = (i + rng.uniform(-.25, .25)) / spokes[0] * 6.283, spokes[1] * rng.uniform(.9, 1.2), stem - 1
            if apart:
                up, last = up * rng.uniform(.82, 1.2), stem - 1 - int(i / spokes[0] * apart * stem * rng.uniform(.6, 1.2))
            p, d, reach = pos[last], np.array([math.cos(a) * math.cos(up), math.sin(up), math.sin(a) * math.cos(up)]), max(3, int(R * spokes[2] * rng.uniform(.7, 1.1) / step))
            arms.append(len(pos))
            for j in range(reach):
                d = unit(d + rng.normal(0, .14, 3) + [0, .055, 0]) if apart else unit(d + rng.normal(0, .10, 3))
                p = p + d * step
                pos.append(p); ahead.append(d); parent.append(last)
                may = np.append(may, j > reach * .55)
                last = len(pos) - 1
    cut = sp.get("pollard")
    if cut:  # headed back to the same spots every winter: each arm forks once, ends in fists, and a mop of straight shoots comes out of every fist
        knobs, arms = [], [i for i in range(stem, len(pos)) if i + 1 == len(pos) or parent[i + 1] != i]
        for tip_ in arms:
            side = unit(np.cross([0, 1, 0], ahead[tip_]))
            for w in (-1, 1):
                d, last = unit(ahead[tip_] * [1, .5, 1] + side * w * cut.get("fork", .7) * rng.uniform(.7, 1.3) + [0, rng.uniform(.05, .35), 0]), tip_
                for _ in range(max(2, int(R * cut.get("arm", .24) * rng.uniform(.75, 1.25) / step))):
                    d = unit(d + rng.normal(0, .16, 3) + [0, .04, 0])
                    pos.append(pos[last] + d * step); ahead.append(d); parent.append(last)
                    last = len(pos) - 1
                knobs.append(last)
        bare = len(pos)
        for i in knobs:
            out = unit(ahead[i] * [1, .3, 1])
            for q in range(cut.get("shoots", 13)):
                y, turn = rng.uniform(-.15, 1) if q else 1, q * 2.39996 + rng.normal(0, .3)
                d, last = unit(np.array([math.cos(turn), 0, math.sin(turn)]) * math.sqrt(max(0, 1 - y * y)) + [0, y, 0] + out * .35), i
                for _ in range(max(2, int(cut.get("long", 1.3) * rng.uniform(.6, 1.15) * (.75 + .25 * y) / step))):
                    d = unit(d + rng.normal(0, .05, 3) + [0, .05, 0])
                    pos.append(pos[last] + d * step); ahead.append(d); parent.append(last)
                    last = len(pos) - 1
        may = np.zeros(len(pos), bool)
    may = list(may)
    climb, wild = sp.get("climb", .12), sp.get("wild", .14)  # two numbers: how a limb climbs by the trunk, and how at the edge of the crown, where it may bow over
    rise = (lambda p: climb) if np.isscalar(climb) else (lambda p: float(np.interp(math.hypot(p[0] - P[:, 0].mean(), p[2] - P[:, 2].mean()) / R, [.1, .85], climb)))
    alive, forks = np.full(len(P), not cut), np.zeros(len(pos), int).tolist()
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
            w = unit(w + ahead[b] * sp.get("onward", .7) + [0, rise(pos[b]), 0] + rng.normal(0, wild, 3))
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
    first[:stem if spokes else next((i for i in range(n) if i and parent[i] != i - 1 and parent[i] >= 0 or many and i >= len(roots) * max(2, int(base / step) + 1)), n)] = True

    # what each piece carries, and so how thick it is: from a twig's own thickness at the ends to the trunk's at the foot
    load = np.zeros(n)
    for i in range(n - 1, -1, -1):
        load[i] = sum(load[k] for k in kids[i]) * 1.03 + .10 if kids[i] else 1  # a limb tapers where nothing leaves it, too
    foot, whole = sp["trunk"], max(load[i] for i in roots)
    tip = sp.get("tip", .010 + .012 * foot)
    e = math.log(foot * (.62 if many else 1) / tip) / math.log(whole)
    rad = tip * load**e * np.minimum(1, (load / 9) ** .36)  # the last of a branch runs out into its twigs
    if cut:
        for i in range(stem, bare):
            rad[i] = foot * float(np.interp(np.linalg.norm(pos[i] - pos[stem - 1]), [0, R * .6], [.52, .27]))
        rad[knobs] *= 1.75
        rad[[parent[i] for i in knobs]] *= 1.2
        rad[bare:] = np.minimum(rad[bare:], .016)
    elif spokes:  # an arm that came to bear little is an arm all the same, not a whip
        for i in arms:
            f, line = (max(.45 * max(load[k] for k in arms), load[i]) / load[i]) ** e, [i]
            while kids[line[-1]]:
                line.append(max(kids[line[-1]], key=lambda k: load[k]))
            rad[line] *= 1 + (f - 1) * np.linspace(1, 0, len(line)) ** .7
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
            kick[i] += rng.normal(0, .40, 3) * elbow
    # bends are eased, for wood has no corners
    for _ in range(sp.get("ease", 3)):
        q = pos.copy()
        for i in range(n):
            if parent[i] >= 0 and kids[i] and (many or not first[i]):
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
    heir = np.array([max(k, key=lambda c: load[c]) if k else -1 for k in kids])
    inner = np.nonzero((np.array(parent) >= 0) & (heir >= 0) & ~first)[0]
    for _ in range(2):  # wood bends from one piece into the next, it does not kink
        pos[inner] = pos[inner] * .5 + (pos[np.array(parent)[inner]] + pos[heir[inner]]) * .25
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
        moved, stem = np.zeros((n, 3)), np.nonzero(first)[0]
        moved[stem] = np.column_stack([np.interp(pos[stem, 1], tree.trunk[0][:, 1], tree.trunk[0][:, k]) for k in range(3)]) - pos[stem]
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
        for i in range(1, len(r)):  # where it forks a stout one narrows over a shoulder, not at a rim
            r[i] = max(r[i], r[i - 1] - (s[i] - s[i - 1]) * .7)
        at = s[-1] * (np.arange(RINGS) / (RINGS - 1)) ** 1.35
        P3 = np.column_stack([np.interp(at, s, line[:, k]) for k in range(3)])
        for _ in range(3):
            P3[1:-1] = P3[1:-1] * .5 + (P3[2:] + P3[:-2]) * .25
        y = np.maximum(P3[:, 1], 0)
        rr = np.interp(at, s, r) * _flare(sp, y, foot)
        if sp.get("bulge"):
            rr *= 1 + sp["bulge"] * np.sin(np.pi * np.clip(y / base, 0, 1)) ** 1.5
        P3[0, 1] = -.02 * h
        tree.trunk = (P3, rr)
        # the trunk is drawn through fewer points than it grew by: what stands on it moves with it, or a limb would begin in the air
        moved = np.zeros((n, 3))
        moved[path] = np.column_stack([np.interp(s, at, P3[:, k]) for k in range(3)]) - pos[path]
        starts = [(k, i) for i in path for k in kids[i] if not used[k]]
    if not many:
        for i in range(n):
            if parent[i] >= 0 and not used[i]:
                moved[i] = moved[parent[i]]
        pos = pos + moved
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
    tree.limbs = _pieces([_collar(*q, tree.trunk) for q in paths])
    tree.drawn = cKDTree(_along([tree.trunk[0], *(q[0] for q in tree.limbs)]))  # from here on twigs begin on wood that is there to be seen

    # twigs: on everything thin, along it and at its ends
    m = min(SPRAYS, sp["sprays"])
    slim = np.nonzero((load <= sp.get("leafy", 4)) & ~first & (pos[:, 1] > base * .8))[0]
    if spokes and len(spokes) > 3:  # an arm that found no light is bare wood
        t = np.linspace(0, 1, 101)
        slim = slim[pos[slim, 1] > base + (h - base) * t[np.argmax(_outline(sp)(t) > .02)] * .96]
    ends = np.array([not kids[i] for i in slim])
    w = np.where(ends, 1.5, 1.0) / load[slim] ** .5
    each = np.floor(w / w.sum() * m + rng.random(len(slim))).astype(int)
    S, breadth = sp["spray"], sp.get("breadth", .5)
    lift, hang, loose, flat = sp.get("lift", .15), sp.get("hang_sprays", 0), sp.get("loose", .5) * .5, sp.get("layer", 0)
    mid = heart(base + (h - base) * .40)
    shade = {}
    strands = sp.get("strands")
    if strands:  # the top is covered first, each branch end by the arching start of a whip, so that none stands out bare
        high = np.nonzero((pos[:, 1] > h * .74) & ~first & (load > sp.get("leafy", 4)) & (load < 24))[0]  # nor any bare bough stands over them
        for i in [*slim[ends & (pos[slim, 1] > h * .5)], *high]:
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
                p, d = tree.on(foot_, size), unit(v * [1, .4, 1] + away * .5)
                hold, tree.drawn = tree.drawn, None  # the next length goes on from the last
                while reach > size * .45 and len(tree.cards) < m:
                    d = unit(d * [.62, 1, .62] + [0, -strands.get("fall", .9), 0] + _any(rng) * .06)
                    tree.twig(p, d, away + _any(rng) * .5, size, breadth, tone, sway + .2, 0, away, rng.random() < .5)
                    p = p + d * size * .93
                    reach -= size * .93
                tree.drawn = hold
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


def _nod(tree: Tree, heart, y0: float, way: float, turn: float = 1.6) -> None:
    """The young tip of a hemlock or a deodar bows over to one side: everything above `y0` is laid along an arc."""
    u = np.linspace(0, 1, 60)
    arc, side = turn * u ** 1.3, np.array([math.cos(way), 0, math.sin(way)])
    top = tree.trunk[0][-1, 1]
    run = np.concatenate([[0], np.cumsum(np.diff(u))]) * (top - y0)
    over, rise = (np.concatenate([[0], np.cumsum((f(arc[1:]) + f(arc[:-1])) / 2 * np.diff(run))]) for f in (np.sin, np.cos))

    def bow(p, v=None):
        t = p[1] - y0
        if t <= 0:
            return (p, v) if v is not None else p
        a = float(np.interp(t, run, arc))
        about = lambda q: q + side * (q @ side) * (math.cos(a) - 1) - np.array([0, (q @ side) * math.sin(a), 0]) + np.array([0, q[1] * (math.cos(a) - 1), 0]) + side * q[1] * math.sin(a)
        foot = heart(p[1])
        q = np.array([foot[0], y0, foot[2]]) + side * float(np.interp(t, run, over)) + np.array([0, float(np.interp(t, run, rise)), 0]) + about(p - foot)
        return (q, about(v)) if v is not None else q

    tree.trunk = (np.array([bow(p) for p in tree.trunk[0]]), tree.trunk[1])
    tree.limbs = [(np.array([bow(p) for p in q[0]]), *q[1:]) for q in tree.limbs]
    tree.cards = [(bow(c[0]), bow(c[0], c[1])[1], bow(c[0], c[2])[1], *c[3:7], bow(c[0], np.asarray(c[7], float))[1] if c[7] is not None else None) for c in tree.cards]


def _leader(tree: Tree, heart, top: float, S: float, breadth: float, rng, wide=None) -> list:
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
            tree.twig(heart(y), d, [0, 1, 0] + _any(rng) * .3, min(S * min(.9, .16 + .30 * f), max(S * .16, 1.15 * wide(y)) if wide else 9) * rng.uniform(.8, 1.15), breadth, rng.random(), .8, 0, d * [1, .5, 1], j % 2 == 0)
        y += S * .24
    for j in range(3):  # one spike, and two shorter beside it
        tree.twig(heart(top) - np.array([0, S * .2, 0]), np.array([0, 1, 0]) + _any(rng) * (.05 if j == 0 else .3), _any(rng), S * (.52 if j == 0 else .24), breadth * (.3 if j == 0 else .6), rng.random(), .85, 0, np.array([0, 1, 0]), j % 2 == 0)
    tree.cards, spare = held, tree.cards
    return spare


def _collar(line, r, trunk) -> tuple:
    """A stout limb swells where it leaves the trunk. It is drawn from the trunk's middle, so its swelling has to begin at the bark and not in there.
    One that stands off the trunk swells most; one that goes up beside it, or is nearly as stout, slips out of the bark with no lip."""
    if r[-1] > .5 or len(line) < 3 or r[1] < .1:
        return line, r
    own = r[2]
    i = int(np.linalg.norm(trunk[0] - line[0], axis=1).argmin())
    if np.linalg.norm(trunk[0][i] - line[0]) > trunk[1][i]:
        return line, r  # it grows from another limb
    s = np.concatenate([[0], np.cumsum(np.linalg.norm(np.diff(line, axis=0), axis=1))])
    fine = np.linspace(0, s[-1], 400)
    along = np.column_stack([np.interp(fine, s, line[:, k]) for k in range(3)])
    away = np.linalg.norm(along[:, None] - trunk[0][None], axis=2) - trunk[1][None]
    out = fine[np.argmax(away.min(1) > 0)]  # where its middle comes out of the bark
    if out <= 0 or out > s[-1] * .5:
        return line, r
    at = np.concatenate([[0, out * .55, out], out + own * np.array([.55, 1.2, 2.2])])
    rest = s > at[-1] + own * .6
    if not rest.any():
        return line, r
    at = np.concatenate([at, s[rest]])
    girth = trunk[1][i]
    way = np.array([np.interp(at[3], s, line[:, k]) - np.interp(out, s, line[:, k]) for k in range(3)])
    up = trunk[0][min(i + 1, len(trunk[0]) - 1)] - trunk[0][max(i - 1, 0)]
    beside = abs(way @ up) / max(np.linalg.norm(way) * np.linalg.norm(up), 1e-9)
    swell = .55 * (1 - beside**2) * np.clip(1.25 * (1 - own / girth), 0, 1)
    size = np.interp(at, s, np.concatenate([[own, own], r[2:]])) * (1 + swell * np.exp(-np.maximum(at - out, 0) / (own * 1.1)))
    size[:2] = np.minimum(size[:2], girth * np.array([.62, .74]))  # its first ring stays inside, or its open end shows
    q = np.column_stack([np.interp(at, s, line[:, k]) for k in range(3)])
    # its wood comes up from below inside the trunk and bends out, so that it leaves the bark at a slant and not over a rim
    y = max(q[0, 1] - own * 2.4, q[0, 1] * .6)
    a, b, c = np.array([np.interp(y, trunk[0][:, 1], trunk[0][:, k]) for k in range(3)]), q[1], q[4]
    f = np.array([0, .3, .55, .78])[:, None]
    q[:4] = a * (1 - f) ** 2 + 2 * b * f * (1 - f) + c * f**2
    return q, np.minimum(size, girth)


def _pieces(paths) -> list:
    """Paths of (points, radii) cut into lengths of LRINGS rings that follow on from one another, the stoutest first. Where that would make
    more than LIMBS, the slender ones are cut into longer lengths, and then the shortest go."""
    paths = [q for q in paths if len(q[0]) > 1]
    slim, long = float(np.median([r[0] for _, r in paths] or [0])), 7
    while long < 24 and sum(max(1, round((len(p) - 1) / (long if r[0] <= slim else 7 if r[0] < .05 else 5))) for p, r in paths) > LIMBS:
        long += 1
    out = []
    for p, r in paths:
        L = len(p)
        if L < 2:
            continue
        cut = max(1, round((L - 1) / (long if r[0] <= slim else 7 if r[0] < .05 else 5)))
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
        worth = math.inf
        for j in range(cut):
            k = slice(j * (LRINGS - 1), (j + 1) * (LRINGS - 1) + 1)
            worth = min(worth * .999, rr[k].mean() * np.linalg.norm(line[k][-1] - line[k][0]))  # no length counts for more than the one it grows from, or it might be left floating
            out.append((worth, j + 1 < cut, line[k], rr[k], t[k]))
    order = sorted(range(len(out)), key=lambda i: -out[i][0])[:LIMBS]
    kept = set(order)
    # one that has lost its next length ends in a point, not as a cut pipe
    return [(out[i][2], out[i][3] * (np.linspace(1, .15, LRINGS) if out[i][1] and i + 1 not in kept else 1), out[i][4]) for i in order]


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
            f = (math.floor(f * whorl) + rng.normal(.5, b.get("scatter", .10) + .15 * f)) / whorl  # its tiers blur, more so toward the top
        t = float(np.clip(f, 0, .995)) ** b.get("crowd", .95)
        y, a = base + (h * .985 - base) * t, i * 2.39996 + rng.normal(0, .3)
        L = R * float(outline(t)) * float(np.clip(lobe(a, t), .35, 1.6)) * rng.uniform(.72, 1.12) + .02 * R
        if rng.random() < b.get("lost", .08):
            L *= .4
        gone = "dead" in b and t < .4 and rng.random() < b["dead"]  # some of its lowest boughs are dead: bare and short
        if gone:
            L *= .6
        o, d = heart(y), np.array([math.cos(a), 0, math.sin(a)])
        el = low + (high - low) * t**1.4 + rng.normal(0, .12)
        sag, lift = b.get("sag", .25) * (1 - .6 * t), b.get("tip", .2)
        line = lambda s, o=o, d=d, L=L, el=el, sag=sag, lift=lift: o + d * (L * s * math.cos(el)) + np.array([0, L * (s * math.sin(el) - sag * s**1.6 + lift * s**3.2), 0])
        r0 = b.get("thick", .011) * L + .006
        big.append((np.array([line(s) for s in np.linspace(0, 1, LRINGS)]), .003 + r0 * (1 - np.linspace(0, 1, LRINGS)) ** .8, L))  # it ends as a bud
        k = max(3, L / R)
        if not gone:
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
                v = unit(ax * .16 + [0, -1, 0] + _any(rng) * .12)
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
            tree.twig(p, v, up, size, breadth, .45 * shade + .55 * rng.random(), .35 + .4 * s, 0, None, rng.random() < .5)
    spare = _leader(tree, heart, h * .985, S * .75, breadth * .8, rng, lambda y: R * float(outline((y - base) / (h * .985 - base))))
    if len(tree.cards) > SPRAYS - len(spare):
        tree.cards = [tree.cards[i] for i in np.sort(rng.permutation(len(tree.cards))[:SPRAYS - len(spare)])]
    tree.cards += spare
    big.sort(key=lambda q: -q[2])
    tree.limbs = [(p, r) for p, r, _ in big[:LIMBS]]
    if sp.get("nod"):
        _nod(tree, heart, h * (1 - sp["nod"]), rng.uniform(0, 6.283))
    return tree


# ------------------------------------------------------------------------------------------------------------ columns, palms

def feet_of(tree: Tree) -> list:
    """Every limb as a row of close points, with their radii."""
    s = np.linspace(0, LRINGS - 1, 24)
    return [(np.column_stack([np.interp(s, np.arange(LRINGS), q[0][:, c]) for c in range(3)]), np.interp(s, np.arange(LRINGS), q[1])) for q in tree.limbs]


def column(sp: dict, rng, open_: float) -> Tree:
    """A broom: steep limbs all the way up a trunk that goes on to the tip, each bending up beside it, their twigs close and upright."""
    h, R, S = sp["h"], sp["r"], sp["spray"]
    tree = Tree(h, R)
    outline, lobe, heart = _outline(sp), _lobes(rng, sp.get("uneven", .25)), _heart(sp, rng, h, h)
    if sp.get("cut") and open_ <= .3:  # one in three grew out since, and its shoulder is round
        full = outline
        outline = lambda t: full(t) * np.interp(t, [.72, .88, .96, 1], [1, .86, .62, .35])
    top = h * (.94 if sp.get("cut") else .985)  # no tuft stands over what the shears went round
    _trunk(tree, sp, heart, top, sp["trunk"], .06)
    base, n = h * sp.get("base", .06), sp.get("limbs", 110)
    thick = lambda y: np.interp(y, tree.trunk[0][:, 1], tree.trunk[1])
    feet, turn = [], rng.uniform(0, 6.28)
    for i in range(n):
        f = (i + rng.uniform(0, .8)) / n
        y, turn = base + (h * .93 - base) * f, turn + 2.39996 + rng.normal(0, .15)
        L = h * (.30 - .17 * f) * rng.uniform(.7, 1.25)
        L = min(L, top - y)
        s = np.linspace(0, 1, LRINGS)
        t = np.clip((y + L * s - base) / (h - base), 0, 1)
        a = turn + rng.normal(0, .25) * s
        q = R * .80 * np.array([float(outline(u)) * float(np.asarray(lobe(b, u))) for u, b in zip(t, a)]) * (1 - np.exp(-s * 3.2)) * math.sqrt(.06 + 1.04 * (i * .7548777 % 1))
        line = heart(y + L * s**1.12) + np.column_stack([np.cos(a) * q, np.zeros(LRINGS), np.sin(a) * q])
        foot = min(thick(y) * .5, .0055 * L + .010)
        tree.limbs.append((line, foot * (1 - .85 * s) * np.where(s == 0, 1.5, 1)))
        feet += [(line, L)] * max(1, round(L * 10))
    m = min(SPRAYS, sp["sprays"])
    lead = heart(np.linspace(h * .72, top, LRINGS))
    # most twigs are dealt out over the outside of the column, each to the wood that lies nearest below it, so that no eye sees in
    spots, whose = np.vstack([q for q, _ in feet_of(tree)]), np.concatenate([np.full(len(q), i) for i, (q, _) in enumerate(feet_of(tree))])
    near = cKDTree(spots * [1, .45, 1])
    core, skin = m * (1 - sp.get("core", 0)), sp.get("skin_share", .62)
    for k in range(m):
        if k >= core:  # behind the skin more of them stand close about the wood: no ray of sky gets through
            u, a = (k * .7548777) % 1 * .93, k * .5698403 * 6.283
            to = heart(base + (h - base) * u) + np.array([math.cos(a), 0, math.sin(a)]) * R * .60 * float(outline(u))
            away = unit(np.array([math.cos(a), 0, math.sin(a)]))
            tree.twig(to, unit(away * .12 + [0, 1.0, 0] + _any(rng) * .1), away + _any(rng) * .3, S * 1.3 * (1 - .3 * u), sp.get("breadth", .35) * 1.3, rng.random(), .05, 0, away, rng.random() < .5)
            continue
        if k >= m * .03 and k < core * skin:
            u = ((k * .7548777 + rng.normal(0, .004)) % 1) ** 1.12 * .97  # evenly, as chance alone would leave slits
            in_ = 1
            if open_ > .3 and k % 100 < 100 * sp.get("cut", 0):  # the shears went level over the top of it, but not over every one
                u, in_ = .97, math.sqrt(k * .3247180 % 1)
            a, y = k * .5698403 * 6.283 + rng.normal(0, .10), base + (h * .985 - base) * u
            to = heart(y) + np.array([math.cos(a), 0, math.sin(a)]) * R * .84 * in_ * float(outline(u)) * float(np.asarray(lobe(a, u)))
            i = near.query((to - [0, S * .55, 0]) * [1, .45, 1])[1]
            p, gap = spots[i], to - spots[i]
            away = unit((to - heart(y)) * [1, 0, 1])
            v = unit(unit(gap + [0, S * .35, 0]) * [.6, 1, .6] + [0, 1.35, 0] + _any(rng) * .12)
            size = float(np.clip(np.linalg.norm(gap) * 1.15, S * .75, S * 1.35)) * (1 - .25 * u - .40 * u**5)
            p = p + (to - v * size * .7 - p) * [.8, .5, .8]  # its own foot is hidden among the others, and there it need not touch the limb
            tree.twig(p, v, away + _any(rng) * .4, size, sp.get("breadth", .35), rng.random(), .3 + .5 * u, 0, away, rng.random() < .5)
            continue
        line, L = (lead, h * .2) if k < m * .03 else feet[rng.integers(len(feet))]
        low = line[0, 1] < base + h * .12  # the foot of the crown is as full as the rest
        t = rng.uniform(.0 if low else .10, 1) ** (1.3 if low else .8) * (LRINGS - 1)
        j = min(int(t), LRINGS - 2)
        p, ahead = line[j] + (line[j + 1] - line[j]) * (t - j), unit(line[j + 1] - line[j])
        c = heart(p[1])
        away = unit((p - c) * [1, 0, 1] + _any(rng) * .02 * R)
        side = across(ahead, _any(rng) + away * .8)
        v = unit(ahead + side * abs(rng.normal(sp.get("fan", .42), .18)) * 1.6 + [0, .5 if not low or t > 1.5 else .1, 0])
        up = (p[1] - base) / (h - base)
        tree.twig(p, v, away + _any(rng) * .5, S * rng.uniform(.6, 1.2) * (1 - .3 * up) * (.5 if k < m * .03 else 1), sp.get("breadth", .35), rng.random(), .2 + .5 * up, 0, away, rng.random() < .5)
    return tree


def palm(sp: dict, rng, open_: float) -> Tree:
    """A bare stem and a head of fronds: feathers bent in one arch, made of as many lengths as their leaflets ask (`plume` in leaves.py), or fans."""
    h, R, k = sp["h"], sp["r"], sp["frond"]
    top = h * sp.get("leader", .8)
    tree, heart = Tree(h, R), _heart(sp, rng, h, top)
    _trunk(tree, sp, heart, top, sp["trunk"], sp.get("keep", .75))
    if sp.get("upper", {}).get("level"):  # the sleeve of the living fronds' feet: a little stouter than the stem it stands on, and narrower toward its top
        (P, r), edge = tree.trunk, sp["upper"]["above"] * h
        i = int(np.argmin(np.abs(P[:-2, 1] - edge)))
        i, y = max(i, 1), P[:, 1].copy()
        y[i], y[i + 1] = edge - .012, edge + .012
        t = np.clip((y - edge) / (top - edge), 0, 1)
        r = np.interp(y, P[:, 1], r) * np.where(y > edge, 1.16 + .10 * np.sin(math.pi * np.minimum(1, t * 1.6)) - .45 * t**1.5, 1)
        tree.trunk = (heart(y), r)
    if sp.get("neck"):  # it swells under the crown, where the feet of cut fronds are packed close
        P, r = tree.trunk
        tree.trunk = (P, r * (1 + sp["neck"][0] * np.exp(-np.clip((top - P[:, 1]) / sp["neck"][1], 0, 9) ** 2)))
    P, r = tree.trunk  # it ends in the feet of the youngest fronds, not in a sawn top
    P[-2], r[-1] = heart(np.array([top - r[-2] * 1.2]))[0], r[-1] * .12
    crown, n = heart(top), k["many"]
    L0 = k["long"]
    for i in range(n):
        f = i / n
        a, old = i * 2.39996 + rng.normal(0, .12), f > 1 - k.get("dead", .10)
        d = np.array([math.cos(a), 0, math.sin(a)])
        el = k.get("old", -1.1) if old else k.get("young", 1.35) - f * k.get("open", 1.7) + rng.normal(0, .06)
        L = L0 * (k.get("short", .7) if old else 1) * rng.uniform(.88, 1.08) * (.72 + .28 * min(1, f * 6))
        if k.get("fan"):
            L *= 1 if old else rng.uniform(.78 if k.get("nods") else .62, 1.04)  # stalks of every length, so that the head is full and not a shell
            v = d * math.cos(el) + np.array([0, math.sin(el), 0])
            v = unit(v + _any(rng) * .08)
            u = across(v, np.cross([0, 1, 0], d) + _any(rng) * .25)
            o = crown - [0, (f * k.get("deep", 4) / 4 if not old else ((f - 1) / k["dead"] + 1 - k.get("tucked", 0) + rng.normal(0, .09)) * k.get("skirt", .1)) * sp["trunk"] * 4, 0]
            if k.get("nods"):  # a stiff fan on a stalk of its own: its blade is bent down from the stalk's end, so that it shows its face to whoever stands before the tree
                stalk, over = L * k["held"], u * (1 if u[1] > 0 or abs(v[1]) > .95 else -1)
                over = unit(over + across(v, _any(rng)) * k.get("rolls", .35))
                s = np.linspace(0, 1, LRINGS)[:, None]
                line = o + v * stalk * s - np.array([0, .10, 0]) * stalk * s**2
                tree.limbs.append((line, np.linspace(.030, .013, LRINGS) * L / 2.5))
                b = k["nods"] * (.25 + .75 * min(1, 2.2 * f)) * rng.uniform(.7, 1.3)  # the youngest stand up straight, closed yet
                w, n_ = unit(v * math.cos(b) - over * math.sin(b)), over * math.cos(b) + v * math.sin(b)
                if old:
                    w, n_ = unit(d * rng.uniform(.0, .45) + [0, -1, 0]), d + _any(rng) * .5
                tree.twig(line[-1], w, n_, L * (1 - k["held"]) * (1.25 if old else 1), .5, .1 if old else .3 + .5 * rng.random(), .5, 1 if old else 0, unit(d * .4 + [0, .8, 0]), rng.random() < .5)
                continue
            fall = unit(v + np.array([0, -.16, 0]))
            tree.twig(o, fall, np.cross(u, v) * (1 if np.cross(u, v)[1] > 0 else -1) + _any(rng) * .15, L, .5, .1 if old else .3 + .5 * rng.random(), .5, 1 if old else 0, unit(d * .4 + [0, .8, 0]), rng.random() < .5)
            continue
        fall = k.get("arch", 1.0) * (.75 + .5 * f) * rng.uniform(.68, 1.32) if not old else .3  # no two bow alike
        p, e, roll = crown + d * sp["trunk"] * .7 - [0, f * sp["trunk"] * k.get("deep", 2.5), 0], el, rng.normal(0, .3)
        # the midrib, bent by its own weight more and more toward its tip, and turning a little on itself
        steps, line, ways, u0 = 4 * (LRINGS - 1) * 2, [p], [], np.array([-d[2], 0, d[0]])
        bow = rng.normal(0, .10)
        for s in range(steps):
            t = (s + .5) / steps
            ways.append(unit(d * math.cos(e) + np.array([0, math.sin(e), 0]) + u0 * bow * t))
            line.append(line[-1] + ways[-1] * L / steps)
            e -= fall / steps * (1 + 1.75 * t) * np.clip((e + 1.62) / .6, 0, 1)  # until it hangs plumb, and no further
        line, ways = np.array(line), np.array(ways + ways[-1:])
        thick = k.get("rib", .010) * k["leaflet"] * L * np.linspace(2.6 if not old else 1.6, .35, steps + 1) ** .8 * (1 + 1.1 * np.exp(-np.linspace(0, L, steps + 1) / .3))  # broad where it clasps the stem
        for j in range(0, steps, steps // 4):
            part = slice(j, j + steps // 4 + 1, 2)
            tree.limbs.append((line[part], thick[part], ways[part]))
        bare, ends, (q, run) = k.get("bare", .10), k.get("ends", (.14, .80)), length(k)
        y, tone = bare, 0 if old else .25 + .5 * rng.random()
        while y < .985:
            t = (y - bare) / (1 - bare)
            leaf = k["leaflet"] * L * max(.3, math.sin(math.pi * min(1, ends[0] + ends[1] * t)) ** k.get("swell", .6))
            size, part = leaf / q, leaf / q * run / L
            if y + part > 1.004:  # the midrib ends where its last leaflets do
                size, part = size * (1.004 - y) / part, 1.004 - y
            foot, i = [np.interp(y * steps, np.arange(steps + 1), line[:, c]) for c in range(3)], min(steps, int((y + part / 2) * steps))
            v = ways[i]
            nn = np.cross(u0, v) * (1 if np.cross(u0, v)[1] > 0 or v[1] < -.9 else -1)
            up = across(v, nn + np.cross(v, nn) * math.tan(np.clip(roll * (.3 + t) * k.get("twist", 1.6), -1.2, 1.2)))
            tree.twig(foot, v, up, size, .5 * (1 - .30 * t), np.clip(tone + rng.normal(0, .06), 0, 1), .4 + .5 * t, 1 if old else 0, unit(np.array([d[0] * .35, .8, d[2] * .35]) + up * .6), rng.random() < .5)
            y += part
    nuts = k.get("nuts")
    if nuts:  # bunches on short stalks between the lowest fronds
        for i in range(nuts["many"]):
            a = i * 2.39996 + rng.normal(0, .3)
            d = np.array([math.cos(a), 0, math.sin(a)])
            s = np.linspace(0, 1, LRINGS)[:, None]
            o = crown - [0, sp["trunk"] * rng.uniform(.5, 2.2), 0] + d * sp["trunk"] * .6
            stalk = o + d * nuts["out"] * s + np.array([0, .25, 0]) * nuts["out"] * s - np.array([0, .9, 0]) * nuts["out"] * s**2
            tree.limbs.append((stalk, np.linspace(.022, .012, LRINGS)))
            for _ in range(nuts["each"]):
                c, r = stalk[int(rng.integers(3, LRINGS))] + _any(rng) * nuts["size"] * rng.uniform(1.2, 2.2) * [1, .9, 1], nuts["size"] * rng.uniform(.8, 1.1)
                x, axis = np.cos(np.linspace(0, math.pi, LRINGS)), unit(d * .5 + [0, -1, 0] + _any(rng) * .5)
                tree.limbs.append((c - axis * x[:, None] * r * 1.15, r * np.sqrt(np.clip(1 - x**2, .003, 1)), np.tile(axis, (LRINGS, 1))))
    n, thick = sp.get("stubs", 40), lambda y: float(np.interp(y, tree.trunk[0][:, 1], tree.trunk[1]))
    for i in range(n):  # the feet of old fronds: broad wedges in a spiral, edge to edge, close to the stem
        a, y = i * 2.39996 + rng.normal(0, .08), top - (i + rng.random()) / n * sp.get("booted", .06) * h
        o, d, r = heart(y), np.array([math.cos(a), 0, math.sin(a)]), thick(y)
        s = np.linspace(0, 1, LRINGS)[:, None]
        w = min(.10, r * .48) * rng.uniform(.8, 1.15)
        tree.limbs.append((o + d * (r * .82 + w * (.55 + 1.5 * s**1.5)) + np.array([0, w * 3.4, 0]) * s, w * np.interp(s[:, 0], [0, .35, .8, 1], [.9, 1.0, .62, .14])))
    tree.limbs.sort(key=lambda q: -q[1].mean() * np.linalg.norm(q[0][-1] - q[0][0]))
    tree.limbs = tree.limbs[:LIMBS]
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
