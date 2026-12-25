"""Roofs, and walls of boards: tiles, slates and shingles that lap, sheet metal, felt, gravel, sawn wood."""

from __future__ import annotations

import numpy as np

from surface import N, Tile, lin, material, mix, shaded, step


class Lapped:
    """Units in courses that lap like scales: the lower edge of each lies over the course below, and through an open joint
    one sees the unit beneath. For every point: which unit (who), metres from its middle (u), above its lower edge (v), inside
    its outline (e), how far below the course above it comes out (out), and how much of its lap it stands up (rise)."""

    def __init__(s, t: Tile, rows, units, joint, bond=.5, slip=.002, skew=.004, rag=None, corner=.003, tail=None, broken=0.0, broke=(.01, .04), wander=.0015, narrow=0.0, fray=.7):
        r = t.rng()
        s.t, s.ex = t, t.w / rows
        x, y = t.x + wander * t.noise(t.w * .5, t.w * .1, 1.6), t.y + wander * t.noise(t.w * .7, t.w * .12, 1.6)
        L = [np.asarray(units(r), float) for _ in range(rows)]
        L = [q * t.w / q.sum() for q in L]
        shift = np.array([(i * bond % 1) * t.w / len(L[i]) if bond is not None else r.random() * t.w for i in range(rows)])
        at = np.concatenate([i * t.w + np.r_[0, np.cumsum(q)[:-1]] for i, q in enumerate(L)])
        s.size, s.n = np.concatenate(L), len(at)
        s.course = np.repeat(np.arange(rows), [len(q) for q in L])
        slipped, askew = (r.normal(0, a, s.n).astype(np.float32) for a in (slip, skew))
        cut = np.where(r.random(s.n) < broken, 1, 0) * r.choice([-1, 1], s.n)
        ca, cb = (r.uniform(*broke, s.n).astype(np.float32) for _ in range(2))
        rag, open_ = (0 if rag is None else rag), (joint * r.uniform(.3, 1.7, s.n)).astype(np.float32)
        s.who, done = np.zeros((N, N), np.int32), np.zeros((N, N), bool)
        s.u, s.v, s.e, s.lw, s.rise = (np.zeros((N, N), np.float32) for _ in range(5))
        first = np.floor(y / s.ex).astype(int)
        for k in (-1, 0, 1, 2):
            c = first + k
            m = c % rows
            q = (x - shift[m]) % t.w
            who = np.clip(np.searchsorted(at, (m * t.w + np.minimum(q, t.w * .999999)).ravel(), side="right") - 1, 0, s.n - 1).reshape(N, N)
            lw = s.size[who]
            u = (q - (at[who] - m * t.w) - lw / 2).astype(np.float32)
            v = ((c + 1) * s.ex - y).astype(np.float32)
            u = u + askew[who] * (v - s.ex / 2)
            v = v + slipped[who] - askew[who] * u
            rise = np.maximum(1 - v / s.ex, -1)
            v = v + rag
            if tail:
                v = v - tail(u, lw)
            half = (lw / 2 - open_[who] / 2 - narrow * v).astype(np.float32)
            a, b = (half - np.abs(u) + rag * fray) if joint else np.full_like(u, 1), v
            e = np.where((a < corner) & (b < corner), corner - np.hypot(corner - a, corner - b), np.minimum(a, b))
            if broken:  # a corner gone
                g = np.where(cut[who] != 0, ((half - cut[who] * u) / ca[who] + v / cb[who] - 1) * np.minimum(ca, cb)[who], 1)
                e = np.minimum(e, g + rag * 1.5)
            on = ~done & ((e > 0) | (k == 2))
            s.who[on], s.u[on], s.v[on], s.e[on], s.lw[on], s.rise[on] = who[on], u[on], v[on], e[on], lw[on], rise[on]
            done |= on
        s.out = s.ex - s.v

    def each(s, fn):
        return np.asarray(fn(s.t.rng(), s.n), np.float32)[s.who]


def apart(t, h, who, n):
    """The same unevenness, but read at another place for each unit, so that it does not run on from one to the next."""
    r = t.rng()
    return t.bent(h, (r.random(n)[who] * t.w, r.random(n)[who] * t.w))


def paints(r, n, palette, each=.08, hue=.02, spread=None):
    """A colour for each of n: [(colour, share)], and each a little its own. spread: the courses they lie in, so that like does not lie by like."""
    C, w = np.array([lin(c) for c, _ in palette]), np.array([q for _, q in palette], float)
    if spread is None:
        which = r.choice(len(C), n, p=w / w.sum())
    else:
        k = np.arange(n) - np.searchsorted(spread.course, spread.course)
        which = np.searchsorted(np.cumsum(w / w.sum())[:-1], (spread.course * .7549 + k * .5698 + r.uniform(0, .22, n)) % 1)
    return (C[which] * np.exp(r.normal(0, each, (n, 1))) * np.exp(r.normal(0, hue, (n, 3)))).astype(np.float32)


def lichen(t, col, h, each, lo, hi, much=.8, where=1.0, kinds=(("#b4b5a4", .55), ("#8f9184", .25), ("#b98a35", .2))):
    """Crusts that grow outward: lobed at the rim, paler there, grainy and dark in the middle. Gives (colour, height)."""
    z, who = t.scatter(each, lo, hi, 2.2)
    z = z + (.17 * t.noise(.008, .002, .6) - .05) * (z > 0)
    on = step(0, .10, z) * where * much
    fine = t.noise(.003, None, .3)
    c, w = np.array([lin(k) for k, _ in kinds], np.float32), np.cumsum([q for _, q in kinds])
    kind = np.minimum(np.searchsorted(w / w[-1], who * .9999 % 1, side="right"), len(kinds) - 1)
    tone = 1 - .35 * step(.15, .6, z) + .16 * fine
    return mix(col, c[kind] * tone[..., None], on * (.75 + .2 * np.clip(fine, -1, 1))), h + on * (.0003 + .00012 * fine)


def moss(t, col, h, on, high=.004):
    """Cushions, where `on` (0 to 1) says it holds."""
    tuft, who = t.scatter(.0045, .0015, .0035, 1)
    soft = t.blur(on, .003) * (1 + .22 * t.noise(.008, .0015, .6))
    on = step(.25, .6, soft * (.75 + .4 * tuft))
    c = mix(lin("#3d4322"), lin("#6c6d38"), who * .6 + .2 + .15 * t.noise(.02, .003, .8)) * (.60 + .55 * tuft)[..., None]
    return mix(col, c, on * .92), h + on * high * (.25 + .5 * step(.2, 1, soft) + .16 * np.sqrt(np.clip(tuft, 0, 1)))


def checks(t, who, n, l, w, wide, k, width, length, turn, butt=False):
    """k cracks at most to a board, opened along the grain by drying: 0 to 1. length: (short, long). butt: they start from its lower end (l = 0)."""
    r, out = t.rng(), np.zeros((N, N), np.float32)
    wander = apart(t, t.noise(.06, .004, 1.2, long=5, turn=turn), who, n)
    for _ in range(k):
        mid, wd = (r.uniform(-.44, .44, n) * wide)[who], (width * r.uniform(.35, 1, n))[who]
        long = np.exp(r.uniform(*np.log(length), n))[who]
        dl = l if butt else (l - (r.random(n) * t.w)[who] + t.w / 2) % t.w - t.w / 2
        d = np.abs(w - mid - .0016 * r.choice([-1, 1], n)[who] * wander - r.normal(0, .012, n)[who] * dl)
        hw = wd * .5 * np.sqrt(np.clip(1 - np.abs(dl) / long, 0, 1))
        out = np.maximum(out, np.clip((hw - d) / t.px + .5, 0, 1) * np.clip(hw / t.px * 2, 0, 1))
    return out


def dots(t, each=.008, hi=.0022):
    """Black specks of algae and soot, thick in some places and thin in others."""
    z, _ = t.scatter(each, .0004, hi, 2.5)
    return step(0, .5, z) * step(-.6, 1.6, t.noise(.06, .008, .9))


def sawn(t, who, n, l, w, wide, ring=.006, knots=2, big=(.006, .015), wave=.010, flat=.6):
    """Grain of sawn boards. l runs along the board and w across from its middle, metres; wide: how wide each is. The rings of a trunk that is
    never quite straight are cut by the face of the board, and part to flow round each knot as water round a stone.
    Gives (late wood, 0 to 1; how much of a knot, 0 to 1; distance from its heart, 1 at its rim)."""
    r = t.rng()
    way = 0 if l is t.x else 90
    by = r.random(n)[who] * t.w, r.random(n)[who] * t.w
    bow = t.bent(t.noise(.35, .03, 1.5, long=5, turn=way), by)
    drift = t.bent(t.noise(.06, .020, 1.5, long=7, turn=way), by)
    l = l + r.random(n)[who] * t.w
    ww, turned = np.broadcast_to(w, (N, N)).astype(np.float32), np.zeros((N, N), np.float32)
    knot, heart = np.zeros((N, N), np.float32), np.full((N, N), 9, np.float32)
    for _ in range(knots):
        R = (r.uniform(*big, n) * (r.random(n) < .75)).astype(np.float32)[who] + 1e-5
        kl, kw = (r.random(n) * t.w)[who], (r.uniform(-.36, .36, n) * wide)[who]
        dl, dw = (l - kl + t.w / 2) % t.w - t.w / 2, ww - kw
        q = np.sqrt((dl * r.uniform(.45, .9, n)[who] + dw * r.uniform(-.35, .35, n)[who]) ** 2 + dw * dw) / (R * (1 + .16 * drift))
        ww = kw + dw * (1 - 1 / np.maximum(q, 1) ** 2)
        turned = turned + R * .9 * np.exp(-(q / 3.2) ** 2)
        knot = np.maximum(knot, step(1.12, .92, q))
        heart = np.minimum(heart, q)
    pith, deep = (r.uniform(-1, 1, n) * wide * .9)[who], np.where(r.random(n) < flat, r.uniform(.004, .03, n), r.uniform(.05, .14, n))[who]
    d = np.hypot(ww - pith, deep + wave * bow) + turned + .0012 * drift
    years = np.r_[0, np.cumsum(np.exp(r.normal(0, .38, 4000)))]
    q = np.interp((d / ring + (r.random(n) * 3000)[who]).ravel(), years, np.arange(4001)).reshape(N, N).astype(np.float32)
    p = q - np.floor(q)
    late = step(.25, .88, p) * step(1, .93, p)
    g = np.hypot(np.roll(q, -1, 0) - np.roll(q, 1, 0), np.roll(q, -1, 1) - np.roll(q, 1, 1)) / 2 * N / 1024
    late = mix(.3, late, 1 - step(.22, .45, g))
    return late.astype(np.float32), knot, heart.astype(np.float32)


# -------------------------------------------------------------------------------------------------- tiles

OLD_CLAY = [("#c9a06f", .16), ("#cda97c", .10), ("#bd8258", .24), ("#b06f4e", .20), ("#c79078", .12), ("#96604a", .11), ("#875f4b", .07)]


def clayface(t, col, h, B, drag=.00012, turn=90, pits=.5):
    """Clay pressed in a sanded mould: dragged by the hand, with pits, grit and small lime blows."""
    fine, mid = t.noise(.0025, None, .3), t.noise(.02, .002, .9)
    pull = t.noise(.006, None, .6, long=7, turn=turn)
    pit, own = t.scatter(.014, .0008, .0032, 3)
    pit = np.minimum(pit * 2, 1) * pits
    h = h + drag * pull + .00015 * mid + .00006 * fine - .0011 * pit
    col = col * np.exp(.06 * mid + .035 * fine + .035 * pull + .08 * t.noise(.09, .006, 1))[..., None] * (1 - .35 * pit * (own < .8))[..., None]
    return col, h, fine, mid


@material("roof-pantile", "Barrel tiles, cover and pan, old and mixed (coppi)", 2.24, "#b57350", .88, dict(skin="tile"), grain="down")
def _(t):
    many, pitch, r = 10, .224, t.rng()
    rag = .0010 * t.noise(.03, .003, .9) + .0004 * t.noise(.006, None, .5)
    chip, _ = t.scatter(.07, .003, .014, 2.5)
    rag = rag - .010 * chip
    # pans, hollow side up, narrow end down; over their joints the covers, wide end down
    P = Lapped(t, 6, lambda r: np.ones(many), .002, 0, .012, .010, rag, .004, wander=.004)
    K = Lapped(t, 6, lambda r: np.ones(many), pitch - .176, 0, .014, .016, rag, .006, wander=.004, narrow=.045)
    # the covers lie half a pitch along: read them there
    j = round(N / many / 2)
    for a in ("who", "u", "v", "e", "lw", "out", "rise"):
        setattr(K, a, np.roll(getattr(K, a), (round(.07 / t.px), j), (0, 1)))
    lift = .013
    p = np.clip(np.abs(P.u) / .105, 0, .98)
    hp = .052 * (1 - np.sqrt(1 - p * p)) + lift * P.rise + P.each(lambda r, n: r.normal(0, .002, n))
    half = .088 - .045 * np.clip(K.v, 0, 1) + K.each(lambda r, n: r.normal(0, .003, n))
    q = np.clip(np.abs(K.u) / half, 0, 1)
    round_ = (1 - q ** 2.15) ** .5
    hk = .010 + .052 * round_ + lift * K.rise + K.each(lambda r, n: r.normal(0, .003, n)) + K.u * K.each(lambda r, n: r.normal(0, .04, n))
    over = (K.e > 0) & (K.v < K.ex * 1.35) & (np.abs(K.u) < half)
    lip = lambda e, s: -s * (1 - np.sqrt(1 - (1 - np.clip(e / s, 0, 1)) ** 2))
    h = np.where(over, hk + lip(K.v, .004), hp + lip(P.v, .003))
    who = np.where(over, K.who, P.who + K.n)
    n = K.n + P.n
    own = np.concatenate([paints(r, q.n, OLD_CLAY, .09, .025, q) for q in (K, P)])
    col = own[who]
    # smoke of the kiln, and sun: a paler or darker end
    v = np.where(over, K.v / K.ex, P.v / P.ex)
    col = col * np.exp(r.normal(0, .16, n)[who] * (v - .5) + r.normal(0, .05, n)[who])[..., None]
    blot = apart(t, t.noise(.12, .01, 1.2), who, n)
    col = mix(col, col * np.float32([1.16, 1.18, 1.16]) + .02, .5 * step(.2, 1.5, blot))
    col, h, fine, mid = clayface(t, col, h, K, .00015)
    # black film of algae on the backs, thick where water lingers, and silt in the pans
    film = t.noise(.07, .002, .5) + .5 * t.noise(.02, None, .3) + r.normal(0, .7, n)[who]
    col = mix(col, lin("#4a4038"), .48 * step(-.6, 3.2, film + .7 * (1 - v)) + .45 * dots(t))
    col = mix(col, lin("#5e5040") * (1 + .2 * mid[..., None]), np.where(over, 0, .55 * step(.055, .005, np.abs(P.u)) * step(-1, 1.5, mid + .6)))
    col, h = lichen(t, col, h, .075, .003, .016, .75)
    col, h = lichen(t, col, h, .03, .0015, .006, .6, kinds=(("#c3c2b0", .6), ("#4a463d", .4)))
    foot = np.where(over, 0, step(.020, .034, np.abs(P.u)))
    lap = np.clip(1 - np.where(over, K.out, P.out) / .035, 0, 1)
    col, h = moss(t, col, h, step(.9, 2.0, t.noise(.10, .01, 1) + .9 * lap + .5 * foot) * np.maximum(lap, foot * .8), .006)
    d = shaded(t, h, .010, 1.0)
    return h, col * (1 - .62 * d)[..., None]


@material("roof-pantile-s", "Red and black S pantiles, North Sea", 2.1, "#7a4436", .8, dict(skin="tile", regions=["NL", "DK", "GB", "SE", "DE", "NO"]), grain="down")
def _(t):
    many, rows, r = 10, 6, t.rng()
    chip, _ = t.scatter(.08, .002, .010, 3)
    rag = .0006 * t.noise(.03, .003, .9) + .0003 * t.noise(.006, None, .5) - .007 * chip
    B = Lapped(t, rows, lambda r: np.ones(many), 0, 0, .004, .005, rag, .010, wander=.002)
    f = np.clip(B.u / B.lw + .5, 0, 1)  # 0 at the free edge of the roll, which lies over the neighbour's upturned side
    # a roll, then a wide hollow that rises to go under the next one's roll
    s = np.interp(f, [0, .05, .11, .17, .23, .30, .38, .47, .57, .68, .79, .90, 1], [.030, .0385, .043, .0435, .040, .032, .0205, .0105, .004, .0015, .003, .0085, .017])
    s = t.blur(np.where(B.v > 0, s, 0), .004) * .5 + s * .5
    lift = .018
    out = B.each(lambda r, n: r.normal(0, .0016, n)) + B.u * B.each(lambda r, n: r.normal(0, .012, n))
    h = s + lift * B.rise + out - .003 * (1 - np.clip(B.v / .004, 0, 1)) ** 2 - .002 * (1 - np.clip(f * B.lw / .004, 0, 1)) ** 2
    own = paints(r, B.n, [("#7e4232", .30), ("#8c4d39", .20), ("#6c3a2f", .22), ("#613a31", .16), ("#5a3b33", .05), ("#875140", .07)], .08, .02, B)
    col = own[B.who]
    col, h, fine, mid = clayface(t, col, h, B, .00009, pits=.35)
    film = t.noise(.08, .002, .5) + .5 * t.noise(.018, None, .3) + r.normal(0, .55, B.n)[B.who] + 1.2 * step(.3, .55, f) * step(.95, .7, f)
    col = mix(col, lin("#352f2c"), .62 * step(-.8, 3.4, film + .6 * (1 - B.v / B.ex)) + .4 * dots(t))
    col = mix(col, col * 1.25 + .012, .5 * step(0, 2.4, apart(t, t.noise(.1, .004, .6), B.who, B.n)))
    col, h = lichen(t, col, h, .085, .002, .013, .7, kinds=(("#a9ab9c", .6), ("#83877a", .25), ("#ac8138", .15)))
    lap = np.clip(1 - B.out / .03, 0, 1)
    col, h = moss(t, col, h, step(.9, 2.1, t.noise(.10, .01, 1) + .9 * lap) * np.maximum(lap, .7 * step(.02, 0, (1 - f) * B.lw)), .005)
    return h, col * (1 - .6 * shaded(t, h, .009, 1.0))[..., None]


@material("roof-plain-tile", "Clay plain tiles, double lap", 1.65, "#8a5240", .9, dict(skin="shingle", regions=["GB", "DE", "CZ", "PL", "CH", "AT"]))
def _(t):
    r = t.rng()
    chip, _ = t.scatter(.05, .0015, .009, 3)
    rag = .0006 * t.noise(.02, .002, .8) + .0003 * t.noise(.005, None, .4) - .006 * chip
    B = Lapped(t, 16, lambda r: np.exp(r.normal(0, .012, 10)), .0028, .5, .0026, .010, rag, .003, broken=.035, broke=(.008, .028), wander=.002)
    lift = .0125
    cross = B.each(lambda r, n: np.clip(r.normal(.0016, .0012, n), -.001, .005))  # camber across, and along
    out = B.each(lambda r, n: np.abs(r.normal(0, .0016, n))) + B.u * B.each(lambda r, n: r.normal(0, .012, n))
    h = lift * B.rise + cross * (1 - (2 * B.u / B.lw) ** 2) + out - .0022 * (1 - np.sqrt(1 - (1 - np.clip(B.e / .0025, 0, 1)) ** 2))
    own = paints(r, B.n, [("#8f5140", .30), ("#9c5d46", .20), ("#7d4839", .20), ("#a86c50", .10), ("#6d443a", .12), ("#634539", .07)], .09, .025, B)
    col = own[B.who]
    col, h, fine, mid = clayface(t, col, h, B, .00010, pits=.6)
    crease = np.clip(1 - np.abs(t.noise(.05, .003, .9, long=2)) / .06, 0, 1) * step(.6, 1.6, t.noise(.08, .02, 1))
    h, col = h - .0005 * crease, col * (1 - .15 * crease)[..., None]
    film = t.noise(.06, .002, .5) + .5 * t.noise(.015, None, .3) + r.normal(0, .6, B.n)[B.who]
    col = mix(col, lin("#3f3733"), .52 * step(-.6, 3.0, film + .9 * np.clip(1 - B.v / .03, 0, 1)) + .4 * dots(t))
    col, h = lichen(t, col, h, .06, .0015, .012, .75, kinds=(("#a9aa98", .55), ("#7f8375", .3), ("#b08a40", .15)))
    lap = np.clip(1 - B.out / .02, 0, 1)
    col, h = moss(t, col, h, step(1.0, 2.2, t.noise(.10, .01, 1) + .8 * lap) * np.maximum(lap, step(.004, .001, np.abs(np.abs(B.u) - B.lw / 2)) * .8), .004)
    gap = B.v > B.ex * 1.04
    return h, col * (1 - .55 * shaded(t, h, .006, 1.2))[..., None] * np.where(gap, .5, 1)[..., None]


@material("roof-slate", "Riven slate", 2.0, "#5b6068", .7, dict(skin="shingle"))
def _(t):
    r = t.rng()
    nick, _ = t.scatter(.022, .001, .007, 2)
    rag = .0010 * t.noise(.03, .002, .7) + .0004 * t.noise(.006, None, .3) - .005 * nick
    B = Lapped(t, 10, lambda r: np.exp(r.normal(0, .05, 8)), .004, .5, .003, .006, rag, .0015, broken=.10, broke=(.012, .045))
    lift = .0085
    out = B.each(lambda r, n: np.abs(r.normal(0, .0014, n))) + B.u * B.each(lambda r, n: r.normal(0, .008, n))
    # split by hand along the cleavage: broad low scarps, a sheet of the stone gone here and there, all leaning one way
    who, n = B.who, B.n
    q = apart(t, t.noise(.22, .008, 1.5, long=1.8, turn=78), who, n) * 1.3 + r.random(n)[who] + .05 * t.noise(.010, .0015, .5)
    s = q - np.floor(q)
    scarp = np.floor(q) + step(.97, 1, s)
    ripple = apart(t, t.noise(.12, .030, 1.7, long=2.2, turn=78), who, n)
    comb = apart(t, t.noise(.006, .001, .6, long=9, turn=82), who, n)
    fine = t.noise(.003, None, .3)
    h = lift * B.rise + out + .00070 * scarp + .00042 * ripple + .000004 * comb + .000010 * fine
    # the edge is broken from the back with a knife, so it is bevelled in small shells
    shell = np.clip(1 - B.e / np.maximum(.004 + .003 * t.noise(.012, .002, .6), .001), 0, 1)
    h = h - .0024 * shell ** 1.5
    own = paints(r, n, [("#5d636c", .34), ("#535a64", .22), ("#686d73", .16), ("#5d5c65", .12), ("#5c645f", .10), ("#666260", .05)], .09, .010, B)
    col = own[who] * np.exp(.045 * ripple + .03 * fine + .07 * apart(t, t.noise(.12, .006, 1), who, n) + .035 * (scarp % 2))[..., None]
    col = col * (1 + .035 * comb + .22 * (step(.95, .975, s) * step(1, .985, s)) + .20 * shell)[..., None]
    rust = step(-.2, 2.4, apart(t, t.noise(.07, .002, .7, long=.4), who, n)) * B.each(lambda r, n: np.where(r.random(n) < .12, r.uniform(.4, 1, n), 0))
    col = mix(col, lin("#7a5f45"), .42 * rust)
    film = t.noise(.09, .002, .55) + r.normal(0, .5, n)[who]
    col = mix(col, col * 1.35 + .02, .38 * step(-.4, 2.8, film + .8 * np.clip(1 - B.v / .05, 0, 1)))
    col = mix(col, lin("#34373a"), .35 * step(0, 2.8, t.noise(.06, .002, .5) + np.clip(1 - B.out / .05, 0, 1)) + .3 * dots(t))  # weathered pale
    col, h = lichen(t, col, h, .07, .0015, .012, .65, kinds=(("#a5a99f", .6), ("#83897f", .3), ("#a98c48", .1)))
    lap = np.clip(1 - B.out / .018, 0, 1)
    col, h = moss(t, col, h, step(1.2, 2.4, t.noise(.10, .01, 1) + .7 * lap) * np.maximum(lap, step(.005, .001, np.abs(np.abs(B.u) - B.lw / 2)) * .8), .0035)
    gap = B.v > B.ex * 1.03
    return h, col * (1 - .5 * shaded(t, h, .005, 1.2))[..., None] * np.where(gap, .5, 1)[..., None]


# -------------------------------------------------------------------------------------------------- shingles

def granules(t, col, size=.0016, hues=(.72, 1.0, 1.35)):
    """Crushed and coloured stone rolled into bitumen: every grain its own shade. Gives (colour, height 0 to 1)."""
    z, who = t.scatter(size, size * .42, size * .72, 1)
    k = np.interp(who, [0, .25, .75, .93, 1], [hues[0] * .8, hues[0], hues[1] * 1.08, hues[2], hues[2] * 1.35])
    z = np.sqrt(np.clip(z, 0, 1))
    return col * (k * (.45 + .6 * z))[..., None], z


@material("roof-asphalt-shingle", "Laminated asphalt shingles, mineral granules", 1.43, "#6a625a", .95, dict(skin="shingle", regions=["US", "CA"]))
def _(t):
    r = t.rng()
    rag = .0006 * t.noise(.01, .0015, .5) + .0010 * t.noise(.06, .01, 1)
    B = Lapped(t, 10, lambda r: r.uniform(.06, .20, 12), 0, None, .0008, .001, rag, .0015, wander=.001)
    # every second piece is a tooth of the upper sheet, the others show the lower one, set back and shaded by a dark band
    up = (np.concatenate([np.arange(12) % 2 for _ in range(10)]))[B.who].astype(np.float32)
    flare = np.abs(B.u) - B.lw / 2 + .010 * (1 - np.clip(B.v / B.ex, 0, 1))  # teeth taper upward
    up = up * (flare < .004)
    curl = B.each(lambda r, n: np.clip(r.normal(.0008, .0014, n), 0, .005)) * np.clip(1 - B.v / .05, 0, 1) ** 2
    sag = .0007 * t.noise(.25, .03, 1.4)
    edge = lambda e: -.0010 * np.clip(1 - e / .0018, 0, 1) ** 2
    h = .0060 * B.rise + .0032 * up + curl + sag + edge(B.v)
    own = paints(r, 40, [("#6c645b", .34), ("#7a7064", .22), ("#5c5650", .22), ("#7e7265", .12), ("#5e5853", .10)], .04, .015)
    # blends run along the sheet and change where they will, not with the cuts
    patch = np.concatenate([np.repeat(r.integers(0, 40, 6), 2) for _ in range(10)])[B.who]
    col = own[patch] * np.where(up > .5, 1.10, .86)[..., None]
    band = (1 - up) * step(.055, .0, B.out) + .45 * up * step(.03, .0, B.out)
    col = col * (1 - .55 * band)[..., None]
    col, z = granules(t, col)
    h = h + .00055 * z
    bald = step(1.4, 2.3, t.noise(.035, .0015, .6) + 1.0 * np.clip(1 - B.v / .012, 0, 1) + .5 * (z < .3))  # grit lost, bitumen bare
    col, h = mix(col, lin("#2c2a29"), .7 * bald), h - .0004 * bald
    col = col * np.exp(.05 * t.noise(.15, .003, .9))[..., None]
    alga = t.noise(.10, .004, .8, long=3, turn=90)
    col = col * (1 - .22 * step(.4, 2, alga))[..., None]
    return h, col * (1 - .5 * shaded(t, h, .004, 1.5))[..., None]


@material("roof-wood-shingle", "Cedar shingles, weathered silver", 1.5, "#8b8378", .92, dict(skin="shingle", families=["log cabin", "nordic cabin"]), grain="down")
def _(t):
    r = t.rng()
    torn = t.noise(.004, None, .5, long=6, turn=90)
    rag = .0012 * t.noise(.02, .002, .7) + .0010 * torn
    B = Lapped(t, 12, lambda r: r.uniform(.075, .24, 10), .0038, None, .0035, .006, rag, .0015, broken=.05, broke=(.006, .03), fray=.35)
    late, knot, heart = sawn(t, B.who, B.n, t.y, B.u, B.size, .0066, 1, (.002, .006), flat=.4)
    fibre = t.noise(.0035, None, .5, long=14, turn=90)
    cup = B.each(lambda r, n: r.normal(.0004, .0022, n)) * ((2 * B.u / B.lw) ** 2 - .4) * np.clip(1.2 - B.v / B.ex, 0, 1)
    out = B.each(lambda r, n: np.abs(r.normal(0, .0016, n))) + B.u * B.each(lambda r, n: r.normal(0, .010, n))
    # checks that opened from the butt upward along the grain
    check = checks(t, B.who, B.n, np.maximum(B.v, 0), B.u, B.size, 7, .0022, (.012, .16), 90, True)
    check = np.maximum(check, .6 * checks(t, B.who, B.n, t.y, B.u, B.size, 6, .0011, (.01, .05), 90))
    h = .0115 * B.rise + out + cup + .00032 * late + .00005 * fibre - .0030 * check - .0025 * np.clip(1 - B.e / .003, 0, 1) ** 2 * (1 + .5 * torn * .3)
    own = paints(r, B.n, [("#938c82", .34), ("#857d72", .24), ("#a09a90", .16), ("#7d7163", .14), ("#766a5e", .12)], .075, .012, B)
    col = own[B.who] * np.exp(-.30 * late + .06 * fibre + .09 * t.noise(.06, .004, .9, long=3, turn=90))[..., None]
    # brown still where the course above kept off sun and rain; darkest at the wet butt
    brown = step(.022, 0, B.out + .005 * t.noise(.02, .002, .8))
    col = mix(col, lin("#75543a") * np.exp(-.3 * late + .06 * fibre)[..., None], .6 * brown)
    col = col * (1 - .32 * step(.014, 0, B.v + .003 * fibre))[..., None]
    col = mix(col, lin("#5d5040"), .5 * knot)
    col = col * (1 - .75 * check)[..., None]
    grey = step(.4, 2, t.noise(.10, .003, .8))
    col = mix(col, lin("#6f7263"), .3 * grey)
    col, h = lichen(t, col, h, .08, .0015, .010, .55, kinds=(("#a9ac97", .6), ("#8a9079", .4)))
    lap = np.clip(1 - B.out / .014, 0, 1)
    col, h = moss(t, col, h, step(1.4, 2.5, t.noise(.10, .01, 1) + .7 * lap) * lap, .003)
    gap = B.v > B.ex * 1.04
    return h, col * (1 - .55 * shaded(t, h, .005, 1.2))[..., None] * np.where(gap, .55, 1)[..., None]


# -------------------------------------------------------------------------------------------------- metal

def down(t, size, long=9, fine=None, fall=.7):
    return t.noise(size, fine, fall, long=long, turn=90)


@material("roof-zinc", "Standing seam zinc", 1.92, "#8d9598", .5, dict(skin="seam"), grain="down")
def _(t):
    r = t.rng()
    pans = 4
    p = t.w / pans
    x = (t.x + .0012 * t.noise(.6, .1, 1.6, long=.2) + p / 2) % t.w
    i = np.floor(x / p).astype(int) % pans
    u = x - (i + .5) * p
    side = p / 2 - np.abs(u)  # from the middle of the seam
    dip = r.uniform(-.0025, .0035, pans)[i] * np.cos(np.clip(np.abs(u) / (p / 2), 0, 1) * np.pi)
    can = .0022 * t.blur(t.noise(.42, .16, 1.8, long=.7), .04)
    # double lock: two folds pressed flat, a little proud on one side, dressed with a mallet
    lean = .0005 * t.noise(.20, .04, 1.4, long=.05)
    s = np.abs((x + p / 2) % p - p / 2 + lean)
    seam = .025 * step(.0082, .0050, s) - .0022 * step(.0040, .0050, ((x + p / 2) % p - p / 2 + lean)) * step(.0085, .0055, s)
    foot = .0022 * step(.030, .006, side) ** 2
    ding, _ = t.scatter(.30, .006, .020, 1.5)
    h = np.maximum(seam * (1 + .02 * t.noise(.05, .01, 1)), 0) + foot + dip + can * step(.0, .06, side) - .0006 * step(0, 1, ding)
    fine, mid = t.noise(.003, None, .3), t.noise(.03, .003, .8)
    h = h + .000025 * fine + .00003 * mid
    pan = paints(r, pans, [("#8d9699", .6), ("#91999b", .4)], .018, .004)[i]
    # carbonate: a milky cloud with crisp tide lines where drops dried, and dull runs down the fall
    cloud, runs = t.noise(.20, .002, .45, long=2, turn=90), down(t, .035, 14)
    drop, own = t.scatter(.022, .002, .010, 2)
    ring = np.clip(1 - np.abs(drop - .12) / .10, 0, 1) * (drop > 0) * (own < .6)
    col = pan * np.exp(.035 * cloud + .045 * runs + .03 * fine + .025 * mid)[..., None]
    col = mix(col, lin("#b9bfbe"), .22 * step(-.2, 3, cloud + .5 * mid) + .16 * ring)
    col = mix(col, lin("#646a6b"), .30 * step(.8, 2.4, runs + .4 * mid) + .35 * step(.030, .006, side) * step(-1.2, 1.2, runs + mid))
    # scratches of feet and tools
    a, b = np.abs(t.noise(.30, .02, 1.6, long=3, turn=35)), t.noise(.05, .01, 1.2, long=4, turn=35)
    col = mix(col, lin("#c3c9c9"), .35 * np.clip(1 - a / .006, 0, 1) * step(1.0, 1.6, b))
    col = mix(col, lin("#a6adae"), .5 * step(.006, .003, s))
    return h, col * (1 - .45 * shaded(t, h, .008, 1.2) - .25 * step(.0075, .0085, s) * step(.0125, .0085, s))[..., None]


@material("roof-corrugated", "Corrugated iron, going to rust", 1.824, "#8c8984", .65, dict(skin="seam", regions=["AU", "NZ", "PG", "FJ", "WS", "TO", "VU", "SB", "NC", "PF", "KE", "TZ", "UG", "RW", "BI", "ET", "SO", "SD", "SS", "GH", "NG", "CI", "SN", "ML", "BF", "BJ", "TG", "CM", "CD", "CG", "GA", "AO", "ZM", "ZW", "MW", "MZ", "MG", "ZA", "NA", "BW", "LS", "SZ", "LR", "SL", "GN", "PH", "ID", "MY", "TH", "VN", "KH", "LA", "MM", "LK", "BD", "IN", "NP", "HT", "DO", "JM", "TT", "BB", "GD", "LC", "VC", "DM", "PR", "CU", "NI", "HN", "GT", "SV", "CR", "PA", "BZ", "GY", "SR", "EC", "CO", "VE", "BR", "PE", "BO", "HI", "IS", "FO"]), grain="down")
def _(t):
    r = t.rng()
    wave, sheets = .076, 3
    cover = t.w / sheets
    x = t.x + .0010 * t.noise(.5, .08, 1.6, long=.3)
    c = np.floor((x - .3 * wave) / cover).astype(int) % sheets
    # one end lap to a sheet, not quite in line with the next
    end = (np.array([.42, .445, .43]) + r.normal(0, .004, sheets))[c] + .0008 * t.noise(.05, .006, 1)
    v = (end - t.y) % t.w  # above the lower end of the sheet
    side = (x - .3 * wave) % cover  # from the free edge of the sheet above
    bend = r.normal(0, .0018, sheets)[c]
    ph = 2 * np.pi * (x + bend * step(.3, 0, v)) / wave
    h = .0088 * np.cos(ph)
    under = (t.w - v)  # below the lap
    h = h + .0022 * np.exp(-v / .5)  # stands on the sheet below
    h = h + .0013 * np.exp(-side / .10) - .0007 * step(.0018, 0, side) + .0007 * t.noise(.3, .06, 1.4)
    # nails through the crests along two battens, with lead washers
    hole, headz, run = (np.zeros((N, N), np.float32) for _ in range(3))
    k = np.round(x / wave).astype(int) % 24
    for j, yb in enumerate((.385, .385 + t.w / 2)):
        there = (np.arange(24) % 3 == j) & (r.random(24) < .94)
        dy, dx = r.normal(0, .007, 24), r.normal(0, .003, 24)
        a = (x + wave / 2) % wave - wave / 2 - dx[k]
        b = (t.y - yb - dy[k] + t.w / 2) % t.w - t.w / 2
        d = np.hypot(a, b) / there[k].clip(1e-3)
        headz = np.maximum(headz, .0012 * step(.0125, .0100, d) + .0032 * np.sqrt(np.clip(1 - (d / .0062) ** 2, 0, 1)))
        hole = np.maximum(hole, np.exp(-(d / .016) ** 2))
        fall = np.where(b > 0, b, 9)
        run = np.maximum(run, there[k] * np.exp(-(a / (.007 + .02 * np.minimum(fall, 1))) ** 2) * np.exp(-fall / .16) * r.uniform(.3, 1, 24)[k])
    h = h - .0012 * hole + headz
    fine, mid = t.noise(.003, None, .3), t.noise(.03, .003, .8)
    # zinc froze in spangles, now dull
    e, who, n = t.cells(.011, .95, wobble=.0012)
    spang = r.normal(0, 1, n)[who]
    own = paints(r, sheets, [("#939596", 1)], .02, .006)[c]
    runs, cloud = down(t, .022, 16), t.noise(.18, .003, .8)
    col = own * np.exp(.030 * spang + .05 * cloud + .05 * runs + .02 * fine)[..., None]
    col = mix(col, lin("#b9bab6"), .22 * step(.4, 2, t.noise(.06, .002, .7)))
    # rust: first where two sheets touch and hold water, then from the nails, then down the fall in the valleys
    valley = .5 - .5 * np.cos(ph)
    lapr = np.exp(-v / .030) * .7 + .55 * np.exp(-under / .10) + .75 * np.exp(-side / .012) + .5 * np.exp(-(cover - side) / .015)
    eat = lapr * 1.5 + 1.5 * hole + 1.3 * run + .35 * valley + .52 * t.noise(.12, .0025, .75, long=2.2, turn=90) + .28 * runs + .14 * fine
    rust = step(1.25, 2.1, eat)
    stain = step(.55, 1.7, eat)
    rc = mix(lin("#7c4a2e"), lin("#4a2e22"), step(-.8, 1.4, t.noise(.02, .002, .6) + .8 * (eat - 1.9)))
    rc = mix(rc, lin("#9a6238"), .5 * step(.4, 1.8, t.noise(.012, None, .5)))
    col = mix(col, col * np.float32([1.0, .80, .62]), .75 * stain)
    col = mix(col, rc * np.exp(.10 * fine)[..., None], .92 * rust)
    pock, _ = t.scatter(.02, .0006, .0025, 2)
    pock = step(0, .4, pock) * step(.3, 1.2, eat)
    col = mix(col, lin("#5b3320"), .7 * pock)
    col = mix(col, lin("#74706a") * np.exp(.1 * mid)[..., None], .55 * (headz > .0003))
    col = mix(col, lin("#6b3d26"), .7 * step(.0014, .003, headz))
    h = h + rust * (.00010 + .00012 * t.noise(.004, None, .4) + .0001 * mid) + .00002 * fine
    return h, col * (1 - .5 * shaded(t, h, .006, 1.2))[..., None]


# -------------------------------------------------------------------------------------------------- flat roofs

@material("roof-felt", "Bituminous felt with mineral grit", 2.0, "#6d6a66", .95, dict(skin="felt"))
def _(t):
    r = t.rng()
    z, who = t.scatter(.0021, .0009, .0016, 1)
    z = np.sqrt(np.clip(z, 0, 1))
    k = np.interp(who, [0, .25, .75, .93, 1], [.66, .82, 1.05, 1.28, 1.7])
    clump = t.noise(.012, .002, .6)
    blis, _ = t.scatter(.22, .012, .055, 2)
    b2, _ = t.scatter(.07, .004, .014, 2)
    dome = lambda q: np.clip(q, 0, 1) * (2 - np.clip(q, 0, 1))
    wave = t.noise(.5, .10, 1.8)
    ruck = np.clip(1 - np.abs(t.noise(.5, .05, 1.7, long=2.5, turn=8)) / .035, 0, 1) * step(.3, 1.4, t.noise(.3, .08, 1.4))
    H = .0022 * wave + .0042 * dome(blis) + .0012 * dome(b2) + .0018 * step(0, 1, ruck)
    col = lin("#74716c") * (k * (.5 + .55 * z))[..., None] * np.exp(.05 * clump + .06 * t.noise(.25, .003, .8))[..., None]
    # grit goes first from the tops of blisters and in the tracks of water, and lies in drifts below
    bald = step(1.2, 2.4, t.noise(.05, .0015, .6) + 1.1 * dome(blis) + .8 * dome(b2) + .5 * ruck)
    col = mix(col, lin("#3a3836") * np.exp(.1 * clump)[..., None], .7 * bald)
    # puddles: silt left behind, with a line for every level at which it stood
    q = -wave * .8 + .35 * t.noise(.10, .004, 1.0)
    pud = step(.35, 1.4, q)
    lines = sum(np.clip(1 - np.abs(q - a) / .05, 0, 1) * s for a, s in ((.62, .7), (.86, .45), (1.2, .6), (1.55, .35)))
    silt = pud * (.17 + .06 * clump) * step(-1.5, 1, t.noise(.08, .003, .6))
    col = mix(col, lin("#8b8274") * (.8 + .2 * k)[..., None], np.clip(silt, 0, .6))
    col = mix(col, lin("#4b463d"), .22 * lines * step(-1, 1, t.noise(.03, .002, .7) + .5))
    grime = step(.4, 2, t.noise(.12, .002, .75))
    col = mix(col, lin("#4d4e44"), .28 * grime)
    col, H = lichen(t, col, H, .11, .002, .012, .5, kinds=(("#a5a797", .6), ("#8b8e6d", .4)))
    H = H + .00045 * z * (1 - .8 * bald) * (1 - .4 * pud) + .00012 * clump
    return H, col * (1 - .4 * shaded(t, H, .004, 1.5))[..., None]


@material("roof-gravel", "Rounded roof gravel, 8 to 32 mm", 1.2, "#9a938a", .85, dict(skin="gravel"))
def _(t):
    r = t.rng()
    H, who = np.full((N, N), -.004, np.float32), np.zeros((N, N), np.int32)
    warp = t.noise(.034, .010, 1.5), t.noise(.034, .010, 1.5)
    warp = [w / t.px * .0013 for w in warp]
    n = int(9 * (t.w / .0185) ** 2)
    a = np.clip(np.exp(r.normal(np.log(.0092), .30, n)), .004, .0165)  # half the longest side
    p = r.random((n, 2)) * N
    sq, fl, tu = r.uniform(.62, .98, n), r.uniform(.45, .80, n), r.uniform(0, np.pi, n)
    pw = r.uniform(2.0, 2.9, n)
    tilt = r.normal(0, .10, (n, 2))
    for i in range(n):
        m = int(a[i] / t.px * 1.15) + 2
        ix, iy = np.arange(int(p[i, 0]) - m, int(p[i, 0]) + m + 1), np.arange(int(p[i, 1]) - m, int(p[i, 1]) + m + 1)
        at = np.ix_(iy % N, ix % N)
        dx, dy = (ix + .5 - p[i, 0])[None] + warp[0][at], (iy + .5 - p[i, 1])[:, None] + warp[1][at]
        c, s = np.cos(tu[i]), np.sin(tu[i])
        q = (np.abs((dx * c + dy * s) * t.px / a[i]) ** pw[i] + np.abs((dy * c - dx * s) * t.px / (a[i] * sq[i])) ** pw[i])
        on = q < 1
        if not on.any():
            continue
        was = H[at]
        z = a[i] * fl[i] * (1 - q.clip(0, 1)) ** .5 + (dx * tilt[i, 0] + dy * tilt[i, 1]) * t.px
        z = z + np.quantile(was[on], .78) * .94 - .0008
        if z[on].max() > .026 + .1 * a[i]:  # it rolls on to where there is room
            continue
        on &= z > was
        H[at] = np.where(on, z, was)
        who[at] = np.where(on, i, who[at])
    fine, mid = t.noise(.0025, None, .3), t.noise(.010, .0015, .8)
    own = paints(r, n, [("#a39c92", .22), ("#8f8a83", .20), ("#b5a992", .14), ("#bab1a2", .10), ("#7a746d", .12), ("#a58a70", .09), ("#8a6a58", .05), ("#c6c0b4", .03), ("#5a5856", .04)], .10, .02)
    col = own[who] * np.exp(.05 * mid + .035 * fine)[..., None]
    # veins, bands and speckle, each stone its own
    turn = r.integers(0, 3, n)[who]
    band = np.choose(turn, [t.noise(.008, .001, .9, long=6, turn=d) for d in (15, 75, 135)])
    amt = (np.where(r.random(n) < .4, r.uniform(.05, .22, n), 0))[who]
    col = col * np.exp(amt * band)[..., None]
    speck, tone = t.scatter(.003, .0005, .0012, 1.5)
    grit = (np.where(r.random(n) < .35, r.uniform(.2, .8, n), 0))[who] * step(.05, .5, speck)
    col = col * (1 + grit * (tone * 1.3 - .75))[..., None]
    H = H + .00005 * mid + .00003 * fine
    # dust and algae settle low; the tops are washed
    low = np.clip((t.blur(H, .012) - H) / .008, 0, 1)
    col = mix(col, lin("#5b554a") * np.exp(.1 * mid)[..., None], .62 * low)
    film = step(.2, 2, t.noise(.10, .003, .8))
    col = mix(col, lin("#6b6a58"), .22 * film)
    return H, col * (1 - .45 * shaded(t, H, .005, 1.0))[..., None]


# -------------------------------------------------------------------------------------------------- boards

@material("wood-clapboard", "Painted clapboard", 2.88, "#cdc9bd", .6, dict(skin="clapboard"))
def _(t):
    r = t.rng()
    rag = .0005 * t.noise(.09, .008, 1.2, long=2) + .00012 * t.noise(.006, None, .4)
    # long lengths, butted here and there and painted over
    B = Lapped(t, 20, lambda r: np.array([[1.0], [.35, .65], [1.0], [1.0]][r.integers(0, 4)]), .0010, None, .0008, .0006, rag, .0012, wander=.0012)
    late, knot, heart = sawn(t, B.who, B.n, t.x, B.v - B.ex / 2, np.full(B.n, B.ex), .0065, 3, (.004, .009), flat=.7)
    fibre = t.noise(.004, None, .5, long=14)
    sag = .0009 * t.noise(.5, .1, 1.5, long=3)
    cup = B.each(lambda r, n: r.normal(0, .0007, n)) * (2 * B.v / B.ex - 1) ** 2
    h = .0115 * B.rise + sag + cup - .0022 * (1 - np.sqrt(1 - (1 - np.clip(B.v / .0025, 0, 1)) ** 2))
    old = step(-.6, 1.6, t.noise(.25, .02, 1.1) + 1.0 * np.clip(1 - B.v / .04, 0, 1))  # where the weather gets at it
    h = h + (.00010 + .00014 * old) * late + (.00003 + .00004 * old) * fibre + .00025 * step(.8, 1, heart) * step(1.3, 1, heart)
    brush = t.noise(.0035, None, .5, long=30)
    h = h + .00002 * brush
    col = lin("#e3dfd4") * np.exp(.012 * brush + .020 * t.noise(.12, .004, .9) - .030 * late * old)[..., None]
    # paint cracks along the grain, and lets go in curls first at the wet lower edge
    grain = t.noise(.010, .0008, .5, long=11)
    hair = np.clip(1 - np.abs(grain - .3) / .06, 0, 1) * step(.3, 1.1, t.noise(.09, .008, .9, long=2.5) + .9 * old - .4)
    hair = np.maximum(hair * .6, checks(t, B.who, B.n, t.x, B.v - B.ex / 2, np.full(B.n, B.ex), 12, .0010, (.02, .16), 0) * step(-1.2, .8, t.noise(.2, .02, 1) + .5 * old))
    q = t.noise(.035, .003, 1.0, long=2.2) + .12 * t.noise(.006, None, .4) + 1.9 * np.clip(1 - B.v / .030, 0, 1) ** .7 + .8 * t.noise(.14, .02, 1, long=2) + .35 * hair + .5 * knot
    bare = step(3.75, 3.87, q)
    rim = step(3.40, 3.75, q) * (1 - bare)
    h = h - .00045 * bare + .00028 * rim * step(.3, 1, rim) - .00020 * hair * (1 - bare)
    wood = lin("#8d8274") * np.exp(-.28 * late + .10 * fibre)[..., None]
    col = mix(col, lin("#7d7567"), .62 * hair)
    col = mix(col, wood, bare)
    # nails over every stud, filled and painted, a few weeping rust
    stud = t.w / 5
    k = np.round(t.x / stud).astype(int) % 5
    nx = r.normal(0, .006, (B.n, 5))[B.who, k]
    a, b = (t.x + stud / 2) % stud - stud / 2 - nx, B.v - .030 - r.normal(0, .003, (B.n, 5))[B.who, k]
    d = np.hypot(a, b)
    rusty = np.where(r.random((B.n, 5)) < .35, r.uniform(.3, 1, (B.n, 5)), 0)[B.who, k]
    h = h - .00055 * step(.0050, .0022, d) + .00010 * step(.0028, .0020, d)
    weep = np.exp(-(a / .0028) ** 2) * step(.002, -.002, b) * step(-.032, 0, b)
    col = mix(col, lin("#9a6a42"), rusty * (.55 * step(.0042, .0015, d) + .22 * weep))
    # grime under each lap and in the rain's way, green on nothing
    under = np.clip(1 - B.out / .016, 0, 1)
    runs = t.noise(.02, .002, .7, long=5, turn=90)
    col = col * (1 - .16 * under * step(-1.5, 1.5, runs) - .055 * step(0, 2, runs + .4 * t.noise(.3, .01, 1)) - .05 * step(.012, 0, B.v))[..., None]
    but = np.clip(1 - (B.lw / 2 - np.abs(B.u)) / .002, 0, 1)
    h, col = h - .0004 * but, col * (1 - .14 * but)[..., None]
    fly, _ = t.scatter(.035, .0005, .0012, 2)
    col = col * (1 - .25 * step(0, .5, fly))[..., None]
    return h, col * (1 - .45 * shaded(t, h, .005, 1.2))[..., None]


@material("wood-boards", "Vertical boards, weathered", 1.6, "#7c6650", .9, dict(skin="deck"), grain="down")
def _(t):
    r = t.rng()
    W = r.uniform(.105, .165, 12)
    W *= t.w / W.sum()
    at = np.r_[0, np.cumsum(W)]
    x = (t.x + .0009 * t.noise(.5, .06, 1.5, long=.25)) % t.w
    i = np.clip(np.searchsorted(at, x, side="right") - 1, 0, 11)
    u = (x - at[i] - W[i] / 2).astype(np.float32)
    late, knot, heart = sawn(t, i, 12, t.y, u, W, .0068, 4, (.006, .016), wave=.012, flat=.75)
    gap = r.uniform(.0025, .007, 12)[i]
    e = W[i] / 2 - gap / 2 - np.abs(u) + .0005 * t.noise(.06, .002, 1.1, long=4, turn=90)
    fibre, saw = t.noise(.0035, None, .5, long=16, turn=90), t.noise(.004, None, .3, long=.10, turn=90)
    cup = r.normal(.0004, .0014, 12)[i] * ((2 * u / W[i]) ** 2 - .4)
    # checks open along the grain, longest in the middle of flat sawn boards, and star out from the knots
    check = np.maximum(checks(t, i, 12, t.y, u, W, 6, .0028, (.06, .45), 90), .7 * checks(t, i, 12, t.y, u, W, 9, .0013, (.02, .14), 90)) * (1 - knot)
    star = np.clip(1 - np.abs(t.noise(.010, .001, .6, long=3, turn=90)) / .16, 0, 1) * knot * step(.9, .4, heart)
    proud = r.normal(0, .0012, 12)[i]
    h = proud + cup + .00050 * late * (1 - knot) + .00014 * fibre + .00004 * saw + knot * (.0006 + .00010 * late) - .0028 * check - .0020 * star
    h = h - .0022 * (1 - np.sqrt(1 - (1 - np.clip(e / .003, 0, 1)) ** 2))
    face = step(-.0004, .0004, e)
    H = mix(np.float32(-.012), h, face)
    own = paints(r, 12, [("#84694f", .30), ("#76604b", .25), ("#8c765d", .2), ("#715d4a", .15), ("#8f7b65", .1)], .045, .012)[i]
    col = own * np.exp(-.42 * late * (1 - knot) + .06 * fibre + .10 * t.noise(.12, .006, 1, long=4, turn=90) + .06 * t.noise(.03, .003, .8, long=3, turn=90))[..., None]
    # tar black at the rim of a knot, then red brown rings
    dead = step(-.3, .9, t.noise(.12, .05, 1.5))
    kc = mix(mix(lin("#6e4a2e"), lin("#3d2c20"), dead), lin("#33241a"), (.5 + .5 * np.cos(heart * 11 + 1.5 * t.noise(.02, .005, 1))) * .45 + .4 * step(.35, .05, heart)) * np.exp(.08 * fibre)[..., None]
    col = mix(col, kc, .85 * knot)
    col = col * (1 - .40 * np.exp(-((heart - 1.05) / .14) ** 2))[..., None]
    halo = np.exp(-np.maximum(heart - 1, 0) / .7) * (1 - knot)
    col = mix(col, col * np.float32([.86, .74, .62]), .6 * halo)
    # silvering, where sun and rain wash the brown out
    silver = step(-.9, 2.0, apart(t, t.noise(.30, .004, .8, long=2.5, turn=90), i, 12) + .3 * fibre)
    col = mix(col, lin("#958d82") * np.exp(-.30 * late + .06 * fibre)[..., None], .50 * silver * (1 - .6 * knot))
    col = col * (1 - .75 * check - .6 * star)[..., None]
    # two nails to a board at each rail
    for y0 in (.23, .23 + t.w / 2):
        for sgn in (-1, 1):
            a, b = u - sgn * W[i] * .30 - r.normal(0, .003, 12)[i], t.y - y0 - r.normal(0, .006, 12)[i]
            d = np.hypot(a, b)
            H = H - .0010 * step(.0062, .0040, d) + .0006 * step(.0042, .0034, d)
            col = mix(col, lin("#4b3a30"), .8 * step(.0046, .0036, d))
            weep = np.exp(-(a / (.0035 + .01 * np.clip(b, 0, .2))) ** 2) * step(0, .004, b) * np.exp(-np.clip(b, 0, 9) / .06)
            col = col * (1 - .32 * weep * np.exp(-.3 * fibre))[..., None]
    col = mix(lin("#1d1813"), col, .12 + .88 * face)
    return H, col * (1 - .5 * shaded(t, H, .005, 1.2))[..., None]


# ------------------------------------------------------------------------------------------------- slabs and thatch

@material("roof-stone-slab", "Rough stone slabs, split by hand, no two alike (lose, piode, Cotswold slate)", 2.4, "#8d877b", .92, dict(skin="slabs"))
def _(t):
    r = t.rng()
    nick, _ = t.scatter(.05, .003, .016, 2)
    rag = .010 * t.noise(.09, .006, .9) + .0025 * t.noise(.02, .002, .6) - .012 * nick
    B = Lapped(t, 9, lambda r: np.exp(r.normal(0, .34, 6)), .010, .5, .012, .010, rag, .004, broken=.10, broke=(.02, .07))
    who, n = B.who, B.n
    out = B.each(lambda r, n: np.abs(r.normal(0, .007, n))) + B.u * B.each(lambda r, n: r.normal(0, .022, n))
    q = apart(t, t.noise(.20, .008, 1.4, long=1.8, turn=20), who, n) * 1.2 + r.random(n)[who]
    s = q - np.floor(q)
    scarp = np.floor(q) + step(.93, 1, s)
    rough, mid, fine = apart(t, t.noise(.07, .003, 1.1), who, n), t.noise(.02, .002, .9), t.noise(.004, None, .4)
    shell = np.clip(1 - B.e / np.maximum(.012 + .006 * t.noise(.03, .004, .6), .002), 0, 1)
    h = .026 * B.rise + out + .0022 * scarp + .0016 * rough + .0005 * mid + .00008 * fine - .009 * shell ** 1.6
    own = paints(r, n, [("#918b80", .30), ("#857f75", .24), ("#9d968a", .18), ("#7b766d", .14), ("#938670", .09), ("#6f7072", .05)], .10, .014, B)
    col = own[who] * np.exp(.07 * rough + .05 * mid + .04 * fine + .06 * t.noise(.3, .01, 1))[..., None] * (1 + .14 * shell)[..., None]
    col = mix(col, lin("#5a554c"), .30 * step(0, 2.6, t.noise(.10, .003, .6)))
    col, h = lichen(t, col, h, .06, .002, .024, .9, kinds=(("#b9b9ad", .55), ("#8a8d80", .25), ("#b08f3f", .12), ("#4d4b45", .08)))
    lap = np.clip(1 - B.out / .03, 0, 1)
    col, h = moss(t, col, h, step(1.0, 2.3, t.noise(.14, .012, 1) + .8 * lap) * np.maximum(lap, .25), .006)
    return h, col * (1 - .6 * shaded(t, h, .010, 1.4))[..., None] * np.where(B.v > B.ex * 1.03, .45, 1)[..., None]


@material("roof-thatch", "Water reed thatch, dressed butts down the slope, some winters old", 1.6, "#8f7d5f", .97, dict(skin="thatch"), grain="down")
def _(t):
    # reeds lie down the slope a little apart in angle, a sheaf at a time; what shows is mostly their cut ends
    lean = .007 * t.noise(.4, .14, 1.6)
    strand = lambda size, long, turn: t.bent(t.noise(size, None, .35, long=long, turn=turn), (lean, 0 * lean))
    a, b, c = strand(.0052, 22, 90), strand(.0066, 16, 87), strand(.0060, 18, 93)
    ends, tone = t.scatter(.0085, .0020, .0040, 1.4)
    ends = step(0, .5, ends)
    tuft, sheaf = t.noise(.045, .006, 1.0, long=2.2, turn=90), t.noise(.22, .04, 1.2)
    top = np.maximum(np.maximum(a, b), c)
    h = .0028 * top + .0024 * ends * tone + .0045 * tuft + .006 * sheaf
    gone = step(1.3, 2.3, t.noise(.07, .005, .9, long=2.5, turn=90))
    h = h - .008 * gone
    pale = .5 + .22 * a + .16 * b
    col = mix(lin("#6f604a"), lin("#a8946e"), np.clip(pale, 0, 1)) * np.exp(.10 * tuft + .08 * sheaf + .05 * c)[..., None]
    col = mix(col, lin("#b7a47d") * (.55 + .7 * tone)[..., None], ends * .55)
    grey = step(-.8, 1.6, t.noise(.35, .03, 1.1))
    col = mix(col, col.mean(-1, keepdims=True) * np.float32([1.02, .99, .92]), .55 * grey)
    col = col * (1 - .45 * gone)[..., None]
    green = step(1.1, 2.2, t.noise(.16, .008, 1.0) + .3 * tuft)
    col = mix(col, lin("#4d5230") * (1 + .2 * a)[..., None], .7 * green)
    h = h + .004 * green
    return h, col * (1 - .75 * shaded(t, h, .006, 1.6))[..., None]
