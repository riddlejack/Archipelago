"""Stone, plaster and concrete walls."""

from __future__ import annotations

import numpy as np

from surface import N, lin, material, mix, shaded, step

ONE = np.float32([1, 1, 1])


# ------------------------------------------------------------------------------------------------ helpers
class Stones:
    """Stones of any straight sided shape. polys: their corners in metres. soft: how rounded the corners are; ragged: how uneven the outline."""

    def __init__(s, t, polys, soft=.004, ragged=.001, grain=(.05, .004)):
        r, px = t.rng(), t.px
        s.t, s.n = t, len(polys)
        s.e, s.who = np.full((N, N), -1, np.float32), np.zeros((N, N), np.int32)
        s.u, s.v, s.size = np.zeros((N, N), np.float32), np.zeros((N, N), np.float32), np.zeros((s.n, 2))
        rag = ragged * t.noise(grain[0], grain[1], .9)
        for i, P in enumerate(polys):
            c, lo, hi = P.mean(0), np.floor(P.min(0) / px).astype(int) - 3, np.ceil(P.max(0) / px).astype(int) + 3
            s.size[i] = np.ptp(P, axis=0)
            ix, iy = np.arange(lo[0], hi[0]), np.arange(lo[1], hi[1])
            x, y = ((ix + .5) * px).astype(np.float32)[None], ((iy + .5) * px).astype(np.float32)[:, None]
            far = 0
            for a, b in zip(P, np.roll(P, -1, 0)):
                m = np.array([a[1] - b[1], b[0] - a[0]]) / max(np.hypot(*(b - a)), 1e-9)
                m = m * np.sign(np.dot(c - a, m) or 1)
                far = far + np.exp(-np.maximum(((x - a[0]) * m[0] + (y - a[1]) * m[1]) / soft, -40))
            ox, oy = r.integers(0, N, 2)
            e = -soft * np.log(far) + rag[np.ix_((iy + oy) % N, (ix + ox) % N)]
            at = np.ix_(iy % N, ix % N)
            on = e > s.e[at]
            for A, B in ((s.e, e), (s.who, i), (s.u, x - c[0]), (s.v, y - c[1])):
                A[at] = np.where(on, B, A[at])

    def each(s, fn):
        return np.asarray(fn(s.t.rng(), s.n), np.float32)[s.who]

    def settled(s, h):
        """h with each stone's mean taken off, so that how far it stands out can be set by hand."""
        on = s.e > .004
        m = np.bincount(s.who[on], h[on], s.n) / np.maximum(np.bincount(s.who[on], minlength=s.n), 1)
        return h - m.astype(np.float32)[s.who]

    def facets(s, tilt, k=4, deep=.5):
        """A face broken off, not cut: a few planes that meet in blunt edges, highest somewhere in the middle."""
        r, h = s.t.rng(), None
        half = s.size.mean(1) / 2
        for _ in range(k):
            a, c = r.normal(0, tilt, (s.n, 2)), r.random(s.n) * tilt * half * deep
            p = (a[:, 0].astype(np.float32)[s.who] * s.u + a[:, 1].astype(np.float32)[s.who] * s.v + c.astype(np.float32)[s.who])
            h = p if h is None else np.minimum(h, p)
        return h


def shrunk(P, by):
    """The stone without its half of the joint."""
    c = P.mean(0)
    half = np.ptp(P, axis=0) / 2
    return c + (P - c) * np.maximum(1 - by / half, .3)


def coursed(t, heights, long, joint, jog=0.0, vary=.3):
    """Roughly squared blocks in courses. long: (shortest, longest). jog: how far corners stray, metres."""
    r, out, y = t.rng(), [], 0.0
    H = np.array(heights) * t.w / sum(heights)
    before = np.zeros(0)
    for h in H:
        best = None
        for _ in range(40):  # break the joints of the course below
            n = max(2, round(t.w / r.uniform(*long)))
            L = r.uniform(1 - vary, 1 + vary, n)
            at = np.cumsum(L / L.sum() * t.w) + r.random() * t.w
            gap = 1.0 if not len(before) else np.abs((at[:, None] - before[None] + t.w / 2) % t.w - t.w / 2).min()
            if best is None or gap > best[0]:
                best = gap, at
            if gap > .12:
                break
        at = best[1]
        before = at % t.w
        for a, b in zip(at, np.r_[at[1:], at[0] + t.w]):
            P = np.array([[a, y], [b, y], [b, y + h], [a, y + h]]) + r.normal(0, 1, (4, 2)) * jog
            out.append(shrunk(P, joint / 2))
        y += h
    return out


def fieldstones(t, sizes, joint, flat=1.4):
    """Stones as they came: big ones first, smaller ones where they still fit, and pinnings in the holes left between."""
    r = t.rng()
    p, rad = np.zeros((0, 2)), np.zeros(0)
    sc = np.array([1, flat])
    W = t.w * sc
    for size, tries in sizes:
        for _ in range(tries):
            q, a = r.random(2) * W, size * r.uniform(.8, 1.2) / 2
            d = np.abs(p - q)
            d = np.hypot(*np.minimum(d, W - d).T)
            if not len(p) or (d > (rad + a) * .93).all():
                p, rad = np.vstack([p, q]), np.r_[rad, a]
    # each is trimmed by its neighbours, a big one giving up less than a small one; shuffled about a few times to sit close
    n = len(p)
    for last in (0, 0, 0, 1):
        out = []
        for i in range(n):
            to = (p - p[i] + W / 2) % W - W / 2
            d = np.hypot(*to.T)
            d[i] = 9e9
            far = rad[i] * 2.3
            P = [np.array(q) * far for q in ((-1, -.7), (-.5, -1), (.6, -1), (1, -.6), (1, .7), (.5, 1), (-.6, 1), (-1, .6))]
            for k in np.argsort(d)[:40]:
                P = trimmed(P, to[k] / d[k], d[k] * rad[i] / (rad[i] + rad[k]))
            out.append(np.array(P))
        if not last:
            p = (p + [P.mean(0) for P in out]) % W
            rad = np.array([np.sqrt(np.ptp(P[:, 0]) * np.ptp(P[:, 1])) * .47 for P in out]) * .5 + rad * .5
    return [shrunk((p[i] + P + r.normal(0, .05, P.shape) * rad[i]) / sc, joint * r.uniform(.4, .8)) for i, P in enumerate(out)]


def trimmed(P, m, at):
    """The corners of P, less what lies beyond `at` in the direction m."""
    out = []
    for a, b in zip(P, P[1:] + P[:1]):
        u, v = a @ m - at, b @ m - at
        if u <= 0:
            out.append(a)
        if u * v < 0:
            out.append(a + (b - a) * u / (u - v))
    return out


def layered(h, deep, sharp=.25):
    """Loss in layers: h (any number, unit spread) turned into steps `deep` apart with steep edges."""
    f = np.floor(h)
    return (f + step(1 - sharp, 1, h - f)) * deep


def split(t, size, fine=None, long=1.0, turn=0.0):
    """Broken, not rubbed: folds that meet in edges at several sizes, unit spread."""
    out = 0
    for i, a in enumerate((1, .5, .27)):
        out = out - a * np.abs(t.noise(size / 2.1 ** i, fine, 1.0, long=long, turn=turn))
    return (out - out.mean()) / out.std()


def pits(t, each, lo, hi, power=3.0, cut=.35):
    """Holes with a rim and a floor: 0 none to 1."""
    z, who = t.scatter(each, lo, hi, power)
    return step(0, cut, z), who


def lichen(t, each, lo, hi, much=.5):
    """Crusts that grow outward: (how much is covered, 0 at the rim to 1 at the heart)."""
    z, who = t.scatter(each, lo, hi, 1.6)
    z = np.where(z > 0, z + .11 * t.noise(.010, .003, 1.0) + .08 * t.noise(.03, .004, 1.0), 0)
    here = step(1 - 2 * much, 1.6 - 2 * much, t.noise(.35, .03, 1.0))
    return step(.10, .17, z) * here, np.clip(z, 0, 1), who


def limey(t, colour, coarse=.0032, deep=.0006, seen=.5):
    """Lime mortar, washed: sand of many colours stands out of it. (height, colour)"""
    sand, tone = t.scatter(coarse, coarse * .22, coarse * .55, 1.6)
    big, own = t.scatter(coarse * 4.5, coarse * .5, coarse * 1.3, 2)
    fine = t.noise(.004, None, .5)
    h = deep * (1.6 * t.noise(.05, .003, 1.0) + .55 * step(0, .8, sand) + 1.3 * step(0, .7, big) + .10 * fine)
    c = lin(colour) * np.exp(.07 * t.noise(.12, .006, 1) + .045 * fine)[..., None]
    c = c * mix(ONE, (.55 + .85 * tone)[..., None] * np.float32([1.06, 1, .9]), step(.15, .7, sand) * seen * .7)
    c = c * mix(ONE, (.5 + .9 * own)[..., None] * np.float32([1.06, 1, .92]), step(.1, .4, big) * seen)
    return h, c


def runs(t, wide, long, few=1.0):
    """Where water has run down: 0 to 1, streaks about `wide` across, no two alike, that fade in and out over `long`."""
    a = t.noise(long, wide * .9, .9, long=wide / long)
    a = t.bent(a, (.10 * wide * t.noise(.3, .05, 1.2), 0 * t.y)) + .5 * t.noise(.6, .05, .8)
    return step(few, few + 1.7, a) * (.75 + .25 * step(-1, 1, t.noise(.02, .003, .7)))


def mottle(t, size, fine=.004):
    """Uneven tone as weather makes it, blotch within blotch with torn edges, not soft clouds. Unit spread."""
    a = t.noise(size, fine, .55)
    by = .10 * size * t.noise(size * .4, fine * 2, 1.0)
    a = .75 * t.bent(a, (by, -by)) + .5 * split(t, size * .7, fine)
    return (a - a.mean()) / a.std()


# ------------------------------------------------------------------------------------------------ stone
@material("stone-paris-limestone", "Lutetian limestone ashlar with thin lime joints, as on the fronts of Paris", 2.0, "#d4c7ab", .85, dict(skin="ashlar", families=["haussmann", "civic", "office grid", "stone pier tower"], regions=["FR"]))
def _(t):
    S = Stones(t, coursed(t, [.42, .36, .45, .37, .40], (.62, .95), .0042, .0006, .22), .0035, .0004, (.03, .003))
    fine, mid = t.noise(.005, None, .4), t.noise(.03, .003, .9)
    # shells and worm holes, thick in some beds and none in others
    bed = t.noise(.10, .008, .9, long=7)
    rich = step(.1, 1.9, bed + 1.0 * S.each(lambda r, n: r.normal(-.3, .8, n)))
    tiny, _ = pits(t, .013, .0006, .0024, 2.5)
    shell, _ = pits(t, .032, .0018, .0062, 3.5)
    long_, _ = pits(t, .075, .003, .011, 2.5, .5)
    soft = t.noise(.014, .002, .6)
    hole = np.maximum(tiny * .6 * step(.5, 1.6, soft + 1.4 * rich + .5 * bed), np.maximum(shell * step(.3, .7, rich) * step(-.4, .6, soft), long_ * step(.45, .8, rich) * step(-.5, .3, soft)))
    # the scraper that dressed it once the wall stood, and again at every cleaning
    way = S.each(lambda r, n: r.random(n))
    drag = np.where(way < .5, t.noise(.006, None, .35, long=22, turn=-24), t.noise(.006, None, .35, long=22, turn=13))
    drag = drag * (.35 + .65 * step(-.6, 1.2, t.noise(.2, .03, 1.0)))
    e = S.e - .0016 * step(.6, 2.4, t.noise(.05, .003, .9)) - .004 * pits(t, .10, .003, .010, 3)[0] * (S.e < .007)
    arris = .0016 * np.clip(1 - e / .0036, 0, 1) ** 2
    lean = S.each(lambda r, n: r.normal(0, .0011, (n, 2)))
    h = .0012 + S.each(lambda r, n: r.normal(0, .0004, n)) + lean[..., 0] * S.u + lean[..., 1] * S.v - arris - .0026 * hole + .00013 * drag + .00022 * mid + .00020 * bed + .00004 * fine
    # where the skin has gone, sugary and a little hollow
    gone = step(1.35, 1.75, t.noise(.30, .003, .65) + .45 * bed + S.each(lambda r, n: r.normal(-.1, .5, n)))
    h = h - gone * (.0009 + .0003 * split(t, .03, .003))
    own = S.each(lambda r, n: np.exp(r.uniform(-.075, .075, (n, 1)) + r.uniform(-1, 1, (n, 1)) * np.array([.012, 0, -.036])))
    col = lin("#d4c7ab") * own * np.exp(.030 * bed + .030 * mid + .040 * fine + .035 * mottle(t, .16))[..., None]
    col = col * np.exp(-.10 * gone[..., None] * np.array([.6, .9, 1.4]))
    col = col * np.exp(.03 * drag)[..., None]
    fleck, tone = t.scatter(.009, .0007, .0022, 2)
    col = mix(col, col * (.80 + .36 * tone[..., None]), step(.05, .5, fleck) * .8)
    col = col * (1 - .50 * hole[..., None] * np.array([.85, 1, 1.12]))
    # pieces let in and made good with stone dust and lime, paler and blind
    patch, which = t.scatter(.42, .018, .062, 1.4)
    patch = step(.10, .13, patch + .03 * t.noise(.03, .004, .8)) * step(.03, .012, np.abs(S.e - .012)) * (which < .75)
    h = mix(h, .0010 + .00012 * t.noise(.03, .003, .8), patch * .9)
    col = mix(col, lin("#ddd3bd") * np.exp(.02 * mid + .02 * fine)[..., None], patch * .75)
    # joints: lime run in thin, some of it eaten out
    out = step(.3, 1.6, t.noise(.16, .01, .9))
    jh = .0002 - .0022 * out + .00018 * mid
    jc = mix(lin("#d2c8b3"), lin("#8d8270"), out * .8) * np.exp(.05 * fine)[..., None]
    on = step(-.0006, .0006, e)
    H, col = mix(jh, h, on), mix(jc, col, on)
    # soot in the hollows and a grey veil where the rain does not reach
    col = col * (1 - .5 * shaded(t, H, .005, 1.8)[..., None] * np.array([.9, 1, 1.05]))
    veil = step(.2, 2.4, mottle(t, .4)) * .16 + .16 * runs(t, .025, .5)
    return H, mix(col, col.mean(-1, keepdims=True) * np.float32([.80, .78, .74]), veil)


@material("stone-travertine", "Roman travertine, great blocks laid along their beds, tight joints", 2.4, "#cfc3ae", .8, dict(skin="ashlar", families=["church", "civic"], regions=["IT", "VA"], both=True))
def _(t):
    S = Stones(t, coursed(t, [.60, .62, .58, .60], (1.0, 1.5), .0028, .0005, .2), .003, .0004, (.03, .003))
    fine, mid = t.noise(.005, None, .4), t.noise(.03, .003, .9)
    # laid down by hot springs a skin at a time: bands that wave a little, some dense, some all holes
    sway = .012 * t.noise(.5, .06, 1.4) + .004 * t.noise(.09, .02, 1.2)
    slip = S.each(lambda r, n: r.uniform(0, 2.4, n))
    y = (0 * sway, sway + slip)
    band, thin = t.bent(t.noise(.07, .004, .7, long=16), y), t.bent(t.noise(.011, .0012, .6, long=22), y)
    rich = step(.2, 1.5, band + .35 * mid)
    slot = t.bent(t.noise(.0075, .0011, .55, long=3.6), y) + .45 * t.noise(.004, None, .4)
    hole = step(1.35, 2.0, slot + .95 * rich - .25) * (.35 + .65 * rich)
    large, _ = pits(t, .06, .003, .010, 3, .5)
    hole = np.maximum(hole, large * step(.45, .9, rich) * step(-.3, .6, slot))
    e = S.e - .0012 * step(.6, 2.4, t.noise(.05, .003, .9)) - .004 * pits(t, .12, .003, .011, 3)[0] * (S.e < .007)
    lean = S.each(lambda r, n: r.normal(0, .0008, (n, 2)))
    h = .001 + S.each(lambda r, n: r.normal(0, .0004, n)) + lean[..., 0] * S.u + lean[..., 1] * S.v - .0015 * np.clip(1 - e / .0036, 0, 1) ** 2
    h = h - .0036 * hole + .00016 * thin + .00018 * mid + .00003 * fine
    own = S.each(lambda r, n: np.exp(r.uniform(-.09, .09, (n, 1)) + r.uniform(-1, 1, (n, 1)) * np.array([.015, 0, -.045])))
    tone = np.exp((.075 * band + .05 * thin)[..., None] * np.array([.8, 1, 1.35]) + (.03 * mid + .03 * fine + .03 * mottle(t, .2))[..., None])
    col = lin("#d0c4ae") * own * tone * (1 - .58 * hole[..., None] * np.array([.85, 1, 1.12]))
    out = step(.6, 1.8, t.noise(.2, .01, .9))
    jh, jc = -.0004 - .0022 * out + .0002 * mid, mix(lin("#c6bba6"), lin("#83796a"), out * .8) * np.exp(.05 * fine)[..., None]
    on = step(-.0006, .0006, e)
    H, col = mix(jh, h, on), mix(jc, col, on)
    col = col * (1 - .5 * shaded(t, H, .005, 1.8)[..., None] * np.array([.9, 1, 1.05]))
    veil = step(.2, 2.4, mottle(t, .4)) * .14 + .16 * runs(t, .025, .5)
    return H, mix(col, col.mean(-1, keepdims=True) * np.float32([.80, .78, .74]), veil)


@material("stone-sandstone", "Sandstone ashlar, tooled, bedded and scaling", 2.0, "#b0946e", .92, dict(skin="ashlar", regions=["GB", "DE", "CZ"]))
def _(t):
    S = Stones(t, coursed(t, [.28, .33, .25, .30, .27, .31, .26], (.38, .75), .0055, .0014, .3), .005, .0009, (.04, .003))
    fine, mid = t.noise(.0045, None, .3), t.noise(.025, .003, .8)
    # beds: each block was turned its own way a little, and iron has crept through some of them in rings
    slope, off, kind = (S.each(fn) for fn in (lambda r, n: r.normal(0, .09, n), lambda r, n: r.random(n) * 9, lambda r, n: r.random(n)))
    z = S.v + slope * S.u + .010 * t.noise(.30, .02, 1.3, long=3)
    beds = np.interp((z * 1.0 + off) % 1, np.arange(400) / 400, bandy(t.rng(), 400)).astype(np.float32)
    thick = np.interp((z * .23 + off) % 1, np.arange(256) / 256, bandy(t.rng(), 256)).astype(np.float32)
    ring = np.sin((z * 1.4 + .35 * np.hypot(S.u - .1, S.v * 1.6 + .1) + .02 * t.noise(.2, .02, 1.3)) * 105 + off) * step(.80, .84, kind)
    # tooling: a broad chisel driven across the face, stroke by stroke, inside a drafted margin
    lay = S.each(lambda r, n: r.normal(0, 7, n)) * np.pi / 180
    w = (S.u * np.cos(lay) + S.v * np.sin(lay)) + .0016 * t.noise(.05, .005, .9) + .003 * np.floor(S.v / .045 + .4 * t.noise(.2, .05, 1))
    stroke = np.abs((w / .0115) % 1 - .5) * 2
    tooled = step(.42, .5, kind) * step(.012, .017, S.e) + 0
    left = step(-1.1, .4, t.noise(.10, .006, .9)) * tooled  # what the weather has left of it
    e = S.e - .003 * step(.3, 2.2, t.noise(.05, .003, .9)) - .006 * pits(t, .09, .004, .014, 3)[0] * (S.e < .010)
    arris = .0040 * np.clip(1 - e / .008, 0, 1) ** 2
    # scaling: the skin comes off in sheets that follow the face, with ragged steps
    field = t.noise(.26, .003, .95) + .16 * beds + S.each(lambda r, n: r.normal(-.75, .75, n))
    lost = layered(np.clip(field * 1.5, 0, 3.2), .0017, .13)
    raw = step(.0004, .0016, lost)
    h = .004 + S.each(lambda r, n: r.normal(0, .0011, n)) - arris - lost + .00065 * (stroke ** 1.6 - .5) * left * (1 - raw) + .00022 * mid + .00006 * fine
    h = h + raw * (.00045 * split(t, .045, .003, long=2) + .00035 * beds) + .00016 * beds
    grit = pits(t, .013, .0008, .0032, 3)[0] * step(.2, 1.3, t.noise(.07, .006, .8, long=2))
    h = h - .0010 * grit
    pal = np.array([lin(c) for c in ("#b0946e", "#a88b66", "#bd9f76", "#b5916a", "#a39070", "#b18a68")])
    own = S.each(lambda r, n: pal[r.integers(0, len(pal), n)] * np.exp(r.normal(0, .07, (n, 1))))
    col = own * np.exp((.055 * beds + .06 * thick + .045 * fine + .03 * mid))[..., None]
    col = col * np.exp(-ring[..., None] * np.array([.06, .13, .22]))
    col = mix(col, col * np.array([1.10, 1.04, .94]), raw * .8)
    # the old skin is grey with a century of smoke, and black under the arrises
    grime = np.clip(.30 + .15 * mottle(t, .22) + .16 * step(.03, 0, S.e) + S.each(lambda r, n: r.normal(0, .12, n)) - .40 * raw, 0, 1)
    col = mix(col, lin("#59503f") * np.exp(.12 * fine)[..., None], grime * .62)
    col = col * (1 - .30 * grit)[..., None]
    mh, mc = limey(t, "#a99c84", deep=.0004)
    eaten = step(-.2, 1.4, t.noise(.14, .008, .9))
    on = step(-.0008, .0010, e)
    H, col = mix(mh - .0045 * eaten, h, on), mix(mc * (1 - .35 * eaten)[..., None], col, on)
    return H, col * (1 - .55 * shaded(t, H, .006, 1.5))[..., None]


def bandy(r, n):
    """Thin beds, one upon another, some hard and some soft, unit spread."""
    a = np.zeros(n)
    for w in (2, 5, 13, 31):
        k = np.sort(r.choice(n, max(2, n // w // 2), replace=False))
        a += r.normal(0, 1, len(k) + 1)[np.searchsorted(k, np.arange(n)) % len(k)] * w ** .25
    a = np.convolve(np.r_[a[-2:], a, a[:2]], [.2, .6, .2], "same")[2:-2]
    return (a - a.mean()) / a.std()


@material("stone-brownstone", "New York brownstone, smooth blocks, patched and spalling along its beds", 2.2, "#7b5746", .9, dict(skin="ashlar", families=["brownstone"]))
def _(t):
    S = Stones(t, coursed(t, [1] * 5, (.75, 1.1), .0038, .0004, .15), .0025, .0004, (.03, .003))
    fine, mid = t.noise(.005, None, .3), t.noise(.03, .003, .8)
    wave = t.noise(.35, .02, 1.3, long=4)
    lie = np.interp((S.t.y / t.w * 2 + .012 * wave + S.each(lambda r, n: r.random(n))) % 1, np.arange(500) / 500, bandy(t.rng(), 500)).astype(np.float32)
    e = S.e - .0022 * step(.8, 2.4, t.noise(.05, .003, .9)) - .004 * pits(t, .12, .004, .012, 3)[0] * (S.e < .008)
    # set with the beds on edge, it lets go sheet by sheet: shallow scars inside one another
    kind = S.each(lambda r, n: r.random(n))
    field = 1.2 * t.noise(.42, .0035, 1.05) + .16 * t.noise(.04, .003, .8) + step(.10, 0, e) * .35 + S.each(lambda r, n: r.normal(-1.45, .7, n))
    lost = layered(np.clip(field * 1.15 + .9 * step(-.05, .02, field), 0, 3.2), .0021, .07) * (kind > .25)
    raw = step(.0003, .0012, lost)
    h = .003 - .0018 * np.clip(1 - e / .004, 0, 1) ** 2 - lost + .00018 * mid + .000045 * fine + .00010 * lie + raw * (.00022 * split(t, .07, .003, long=2) + .0001 * mid)
    own = S.each(lambda r, n: np.exp(r.normal(0, .075, (n, 1)) + r.normal(0, .02, (n, 3))))
    col = lin("#7b5746") * own * np.exp(.055 * lie + .065 * fine + .04 * mid + .05 * mottle(t, .2))[..., None]
    col = mix(col, col * np.array([1.24, 1.13, 1.06]), raw * .75)
    nick = pits(t, .024, .0008, .0034, 3)[0] * step(.0, 1.4, t.noise(.12, .008, .8) + .5 * lie)
    h, col = h - .0010 * nick, col * (1 - .35 * nick)[..., None]
    mica, tone = t.scatter(.010, .0005, .0016, 2)
    col = col * (1 + step(.1, .5, mica) * (tone * 1.0 - .4))[..., None]
    # made good with coloured cement, floated smooth: a flat even tone and faint sweeps of the float
    done = S.each(lambda r, n: r.random(n) < .22) + 0 * mid
    skim = t.noise(.09, .003, .8, long=5, turn=28)
    col = mix(col, lin("#80604f") * np.exp(.035 * skim + .025 * fine + .03 * mid)[..., None], done * .85)
    h = mix(h, .0032 - .0014 * np.clip(1 - e / .003, 0, 1) ** 2 + .00016 * skim + .00004 * fine, done)
    crack = hairs(t, .40, .0020, .4) * done
    h, col = h - .0008 * crack, col * (1 - .45 * crack)[..., None]
    on = step(-.0006, .0006, e)
    jh, jc = -.0002 + .0003 * mid, lin("#493a31") * np.exp(.10 * mid + .06 * fine)[..., None]
    H, col = mix(jh, h, on), mix(jc, col, on)
    col = col * (1 - .5 * shaded(t, H, .005, 1.6))[..., None]
    veil = (.20 * step(-.2, 2.4, mottle(t, .35)) + .22 * runs(t, .03, .6) + .16 * step(.04, 0, S.e)) * (1 - .7 * raw)
    col = mix(col, lin("#413a36"), veil)
    return H, mix(col, lin("#a58f80"), .10 * step(.6, 2.4, t.noise(.3, .004, .8)))


@material("stone-golden", "Honey coloured limestone, roughly squared, in lime", 2.2, "#c8ac7a", .92, dict(skin="ashlar"))
def _(t):
    S = Stones(t, coursed(t, [.24, .20, .28, .22, .26, .19, .25, .30, .22], (.26, .52), .013, .0055, .4), .011, .0022, (.05, .003))
    fine, mid = t.noise(.005, None, .4), t.noise(.03, .003, .8)
    e = S.e - .005 * step(.2, 2.2, t.noise(.06, .003, .9)) - .010 * pits(t, .08, .006, .020, 3)[0] * (S.e < .014)
    bed = t.noise(.08, .005, .9, long=5)
    # squared with the point: pecks, close on some stones and nearly worn off others
    peck, _ = pits(t, .017, .002, .0060, 1.3, .9)
    kept = S.each(lambda r, n: r.random(n) ** 1.5) * step(-1.2, .5, t.noise(.08, .01, .9))
    hole, _ = pits(t, .022, .0010, .0045, 3.5)
    deep, _ = pits(t, .06, .003, .012, 3, .6)
    many = S.each(lambda r, n: r.random(n) ** 2) * step(-.6, 1.0, bed)
    eat = np.maximum(hole * step(.05, .5, many), deep * step(.25, .6, many + .15 * mid))
    dome = S.settled(S.facets(.030, 4) - .011 * np.clip(1 - e / .020, 0, 1) ** 2.4)
    h = .0125 + S.each(lambda r, n: r.normal(0, .0026, n)) + dome + .0007 * split(t, .10, .004) + .0005 * bed + .0003 * mid - .0011 * peck * kept - .0035 * eat + .00006 * fine
    pal, share = np.array([lin(c) for c in ("#c8ac7a", "#d2b988", "#bf9f69", "#cbb489", "#b89b6e", "#c6a06a", "#d6c49d")]), np.array([.3, .18, .16, .14, .08, .08, .06])
    own = S.each(lambda r, n: pal[r.choice(len(pal), n, p=share)] * np.exp(r.normal(0, .07, (n, 1))))
    col = own * np.exp(.045 * bed + .05 * mid + .04 * fine + .05 * t.noise(.12, .01, 1))[..., None]
    rust = step(.7, 2.2, t.noise(.09, .004, .8, long=2.5)) * S.each(lambda r, n: r.random(n))
    col = col * np.exp(-rust[..., None] * np.array([.05, .20, .48]))
    fleck, tone = t.scatter(.010, .0008, .003, 2)
    col = mix(col, col * (.72 + .52 * tone[..., None]), step(.05, .5, fleck) * .7)
    col = col * (1 - .5 * eat[..., None] * np.array([.8, 1, 1.15]) - .10 * (peck * kept)[..., None])
    # a grey skin where the sun and the algae have been at it, off again at the knocks
    skin = np.clip(.18 + .18 * t.noise(.25, .005, .8) + .1 * mid, 0, .6) * step(.0, .012, e)
    col = mix(col, lin("#94866c") * np.exp(.10 * fine)[..., None], skin)
    mh, mc = limey(t, "#cfc0a0", .0036, .0005)
    away = step(.2, 1.8, t.noise(.22, .01, .9))
    mh = .0050 + mh + .0011 * t.noise(.09, .01, 1.0) - .007 * away - .003 * step(-.004, -.012, S.e) * away
    return bedded(t, h, col, e, mh, mc, .6)


def bedded(t, h, col, e, mh, mc, dirt, feather=.0012):
    """Stones in mortar: the mortar stands to its own height and the stone comes up through it, so they meet where they really would."""
    h = np.where(e > -.0006, np.minimum(h, mh + 2.2 * (e + .0004)), -.05)  # no sheer drops: lime and dirt have filled the angle
    on = step(-feather, feather, h - mh)
    H = np.maximum(h, mh)
    lap = np.exp(-np.clip(h - mh, 0, 1) / .0035) * on * step(-.4, 1.2, t.noise(.02, .002, .7))  # lime smeared on to the stone's edge
    c = mix(mc * (1 - .10 * step(-.006, 0, h - mh))[..., None], mix(col, mc, lap * .55), on)
    return H, c * (1 - dirt * .7 * shaded(t, H, .010, 1.5) - dirt * .35 * shaded(t, H, .003, 1.2))[..., None]


@material("rubble-lime", "Fieldstones laid flat side out in lime mortar", 2.3, "#a4937b", .93, dict(skin="rubble"))
def _(t):
    P = fieldstones(t, [(.42, 14), (.31, 90), (.22, 500), (.15, 1500), (.09, 1500), (.05, 700)], .015, 1.5)
    S = Stones(t, P, .008, .0036, (.08, .005))
    fine, mid = t.noise(.005, None, .4), t.noise(.03, .003, .8)
    kind = S.each(lambda r, n: r.random(n))
    big = S.each(lambda r, n: np.sqrt(S.size.prod(1)))
    e = S.e - .004 * step(.6, 2.4, t.noise(.05, .003, .9))
    turn = S.each(lambda r, n: r.normal(0, .35, n))
    lie = S.v + turn * S.u + .008 * t.noise(.12, .01, 1.2)
    lines = np.interp((lie * 1.9 + kind * 7) % 1, np.arange(300) / 300, bandy(t.rng(), 300)).astype(np.float32) * step(.45, .6, kind)
    round_ = np.clip(1 - e / (.012 + .07 * big), 0, 1)
    dome = S.settled(S.facets(.060, 5) - (.012 + .035 * np.clip(big, 0, .3)) * round_ ** 3)
    h = .0215 + .012 * np.clip(big, 0, .3) + S.each(lambda r, n: r.normal(0, .0035, n)) + dome
    rough = split(t, .10, .004)
    h = h + .0011 * rough * (.3 + kind) + .0006 * mid + .0009 * lines + .00008 * fine
    hole, _ = pits(t, .028, .0014, .006, 3)
    hole = hole * step(.6, .9, S.each(lambda r, n: r.random(n)))
    h = h - .0022 * hole
    pal, share = np.array([lin(c) for c in ("#a4937b", "#b2a48c", "#8f8576", "#a99574", "#978368", "#8a867d", "#bab09b", "#7f7567", "#9c8272")]), np.array([.2, .16, .14, .13, .10, .10, .08, .05, .04])
    own = S.each(lambda r, n: pal[r.choice(len(pal), n, p=share)] * np.exp(r.normal(0, .08, (n, 1))))
    col = own * np.exp(.07 * lines + .06 * mid + .05 * fine + .07 * t.noise(.12, .008, .9) + .05 * rough)[..., None]
    rust = step(.6, 2.0, t.noise(.10, .004, .9)) * S.each(lambda r, n: r.random(n) ** 2)
    col = col * np.exp(-rust[..., None] * np.array([.05, .28, .6]))
    vein = np.clip(1 - np.abs(t.noise(.25, .004, 1.2)) / .030, 0, 1) * step(.80, .86, kind)
    col = mix(col, lin("#cfc7b8"), vein * .6)
    fleck, tone = t.scatter(.008, .0007, .0024, 2)
    col = mix(col, col * (.6 + .8 * tone[..., None]), step(.05, .5, fleck) * .6)
    col = col * (1 - .45 * hole)[..., None]
    on, z, who = lichen(t, .06, .008, .035, .30)
    on = on * step(.004, .016, e)
    col = mix(col, mix(lin("#8c8b7a"), lin("#b9b8a6"), z) * np.exp(.10 * fine)[..., None], on * .6)
    # lime brought up between them by hand and pressed back with the trowel; the rain has washed the sand out since
    mh, mc = limey(t, "#c0b399", .0042, .0006)
    away = step(.3, 1.9, t.noise(.30, .012, .9))
    mh = .0085 + mh + .0016 * t.noise(.12, .016, 1.3) + .00035 * t.noise(.04, .003, .9, long=3, turn=25) - .008 * away
    mc = mc * np.exp(-.18 * away)[..., None]
    return bedded(t, h, col, e, mh, mc, .7)


def slabs(t, bands, long, gap):
    """Flat stones dry laid: a course is one thick stone here and two or three thin ones there."""
    r, out, y = t.rng(), [], 0.0
    H = np.array(bands) * t.w / sum(bands)
    for h in H:
        n = round(t.w / r.uniform(*long))
        L = r.uniform(.45, 1.55, n)
        at = np.cumsum(L / L.sum() * t.w) + r.random() * t.w
        for a, b in zip(at, np.r_[at[1:], at[0] + t.w]):
            k = min(1 + (h > .07) * int(r.random() < .65) + (h > .11) * int(r.random() < .45), 3)
            cut = np.r_[0, np.sort((np.arange(1, k) + r.uniform(-.25, .25, k - 1)) / k), 1] * h
            for c, d in zip(cut[:-1], cut[1:]):
                q = r.uniform(0, 1)
                parts = [(a, b)] if (b - a) < .32 or q < .5 else [(a, a + (b - a) * (.35 + .3 * r.random())), None]
                if parts[-1] is None:
                    parts[-1] = (parts[0][1], b)
                for f, g in parts:
                    th = d - c
                    j = lambda s, m: r.normal(0, s, m)
                    x0, x1 = f + abs(r.normal(0, gap)), g - abs(r.normal(0, gap))
                    top, bot = y + c + abs(r.normal(0, gap * .5)), y + d - abs(r.normal(0, gap * .3))
                    m1, m2 = (x0 + (x1 - x0) * r.uniform(.25, .75, 2))
                    P = [[x0 + abs(j(th * .12, 1)[0]), top + j(th * .07, 1)[0]], [m1, top - abs(j(th * .05, 1)[0])], [x1 - abs(j(th * .12, 1)[0]), top + j(th * .07, 1)[0]],
                         [x1, (top + bot) / 2], [x1 - abs(j(th * .12, 1)[0]), bot - j(th * .05, 1)[0]], [m2, bot + abs(j(th * .04, 1)[0])], [x0 + abs(j(th * .12, 1)[0]), bot - j(th * .05, 1)[0]], [x0, (top + bot) / 2]]
                    out.append(shrunk(np.array(P), gap * .25))
        y += h
    return out


@material("rubble-dry", "Dry laid slabs, open joints, lichen", 2.0, "#7f7a6e", .95, dict(skin="drystone"))
def _(t):
    S = Stones(t, slabs(t, [.13, .09, .15, .07, .12, .16, .08, .13, .10, .14, .075, .15, .11, .09, .14, .12], (.24, .42), .0045), .0055, .0022, (.06, .009))
    fine, mid = t.noise(.005, None, .4), t.noise(.03, .003, .8)
    kind = S.each(lambda r, n: r.random(n))
    lie = S.v + S.each(lambda r, n: r.normal(0, .05, n)) * S.u + .004 * t.noise(.16, .008, 1.1, long=3)
    leaf = np.interp((lie * 2.6 + kind * 7) % 1, np.arange(340) / 340, bandy(t.rng(), 340)).astype(np.float32)
    e = S.e - .003 * step(.6, 2.2, t.noise(.04, .005, 1.0, long=2))
    out = S.each(lambda r, n: r.normal(0, .009, n)) + S.facets(.10, 4)
    face = layered(1.4 * leaf + .5 * t.noise(.06, .004, .9), .0016, .35)
    h = .055 + out - .013 * np.clip(1 - e / .013, 0, 1) ** 2.2 + face + .0016 * split(t, .08, .004, long=2) + .0005 * mid + .00008 * fine
    pal, share = np.array([lin(c) for c in ("#7f7a6e", "#8d8879", "#6d6a62", "#8b7c66", "#777873", "#9a937f", "#6f6355")]), np.array([.26, .2, .16, .13, .12, .08, .05])
    own = S.each(lambda r, n: pal[r.choice(len(pal), n, p=share)] * np.exp(r.normal(0, .09, (n, 1))))
    col = own * np.exp(.08 * leaf + .07 * mid + .06 * fine + .09 * t.noise(.12, .008, .9))[..., None]
    rust = step(.7, 2.0, t.noise(.08, .004, .9, long=2)) * S.each(lambda r, n: r.random(n))
    col = col * np.exp(-rust[..., None] * np.array([-.02, .22, .5]))
    fleck, tone = t.scatter(.007, .0006, .002, 2)
    col = mix(col, col * (.6 + .8 * tone[..., None]), step(.05, .5, fleck) * .6)
    # lichen: grey crusts that run into one another, a few old ones gone dark in the middle, black dots, a little yellow
    for each, lo, hi, much, a, b, k in ((.075, .008, .045, .50, "#a9aa99", "#c0c1b0", .72), (.045, .003, .014, .40, "#4a4840", "#5b584e", .6), (.10, .003, .011, .30, "#a58a45", "#b0954a", .6)):
        on, z, who = lichen(t, each, lo, hi, much)
        on = on * step(.002, .010, e)
        col = mix(col, mix(lin(a), lin(b), step(0, .6, z) * (.6 + .4 * who)) * np.exp(.13 * fine + .07 * mid)[..., None], on * k)
        h = h + .0005 * on * (1 + .4 * fine)
    # behind: other stones and the dark
    back = .004 * t.noise(.05, .006, .9) + .004
    on = step(-.0010, .0006, e)
    H = np.where(e > -.0004, h, back)
    H = mix(back, h, on)
    dark = np.clip((.055 - H) / .05, 0, 1)
    col = mix(lin("#2c2822") * np.exp(.2 * mid)[..., None], col, on) * (1 - .42 * dark)[..., None]
    return H, col * (1 - .5 * shaded(t, H, .012, 1.0) - .25 * shaded(t, H, .003, 1.0))[..., None]


# ------------------------------------------------------------------------------------------------ plaster
def hairs(t, each, wide, keep=.45):
    """Hairline cracks: they run a long way, fork, and close up again."""
    out = 0
    for k, part in ((1, 1), (.41, .7)):
        e, _, _ = t.cells(each * k, 1.0, wobble=each * k * .055)
        out = np.maximum(out, part * np.clip(1 - e / wide, 0, 1) * step(0, .9, t.noise(each * 1.6, each * .3, 1.4) + 2.2 * (keep * part - .5)))
    return out


def brushed(t, wide=.011, reach=.16):
    """Strokes of a broad brush, laid across one another patch by patch."""
    out = 0
    for turn, k in ((84, 1), (100, .9), (62, .8), (124, .8), (8, .5)):
        out = out + k * t.noise(wide, None, .5, long=14, turn=turn) * step(.1, 1.1, t.noise(reach, reach * .12, .9))
    return out / out.std()


@material("plaster-lime", "Old lime plaster and limewash", 2.2, "#d3b48d", .92, dict(skin="stucco", regions=["IT", "FR", "ES", "PT", "GR", "HR", "MT", "SI", "AL", "ME", "CY", "MC", "SM"], to=1950))
def _(t):
    fine, mid = t.noise(.005, None, .4), t.noise(.03, .003, .8)
    # laid on with the float: sweeps that overlap, never quite flat
    pick = step(-.3, .3, t.noise(.35, .03, 1))
    sweep = mix(t.noise(.14, .004, 1.0, long=4, turn=-35), t.noise(.14, .004, 1.0, long=4, turn=22), pick)
    base = .0022 * t.noise(.5, .08, 1.4) + .00045 * sweep + .0002 * mid
    sand, tone = t.scatter(.0045, .0006, .0018, 1.8)
    # limewash wears away: the newest coat thin in many places, off in some, and the plaster bare in a few
    broad = t.noise(.9, .10, 1.0)
    f = .5 * mottle(t, .30, .0035) + .72 * t.noise(.34, .003, .9) + .45 * broad
    top, second, bare = step(.75, 1.25, f), step(1.50, 1.62, f + .10 * t.noise(.02, .002, .6)), step(2.0, 2.10, f + .10 * t.noise(.02, .002, .6))
    brush = brushed(t, .015)
    thin = np.clip(.5 + .28 * brush + .25 * mottle(t, .10), 0, 1)
    h = base - .00012 * top - .00025 * second - .0009 * bare + .00004 * brush * (1 - top) + bare * (.00045 * step(0, .7, sand) + .0003 * mid) + .00004 * fine
    a = lin("#d8b88c") * np.exp(.05 * thin + .02 * brush + .03 * mid + .035 * mottle(t, .45) + .02 * fine)[..., None]
    b = lin("#cba57b") * np.exp(.05 * mid + .03 * fine + .04 * t.noise(.2, .01, .8))[..., None]
    c = lin("#d8cab0") * np.exp(.05 * mid + .03 * fine)[..., None]
    d = lin("#b9a88c") * np.exp(.06 * mid + .05 * fine)[..., None] * mix(ONE, (.6 + .8 * tone)[..., None] * np.float32([1.05, 1, .92]), step(.1, .6, sand) * .6)
    a = mix(a, b, .32 * (1 - thin))
    col = mix(mix(mix(a, b, top * (.35 + .4 * thin)), c, second * .75), d, bare)
    bleach = step(-.5, 2.4, .8 * t.noise(.7, .02, .8) + .4 * mid)
    col = mix(col, col * np.array([1.03, 1.08, 1.17]), bleach * .8)
    # damp: darker and greener with a tide line, and salts that bloom along it
    wet = t.noise(.7, .005, .85) + .10 * mid
    col = col * np.exp(-.11 * step(.9, 1.15, wet)[..., None] * np.array([.8, .85, 1.0]))
    salt = step(.0, 1.6, t.noise(.012, None, .6)) * np.clip(np.exp(-((wet - .95) / .09) ** 2) + .5 * step(1.5, 2.4, wet), 0, 1)
    col = mix(col, lin("#e6dfd0"), salt * .45)
    h = h + .00015 * salt
    col = col * np.exp(-.16 * runs(t, .022, .6)[..., None] * np.array([.8, 1, 1.2]))
    crack = hairs(t, .50, .0021, .42) * (1 - .6 * bare)
    pop = pits(t, .10, .0012, .0050, 3)[0] * step(.3, 1.2, t.noise(.2, .03, .8))  # lime that slaked late and blew out a crater
    h = h - .0008 * crack - .0016 * pop
    col = mix(col * (1 - .5 * crack)[..., None], d, pop * .6)
    return h, col * (1 - .4 * shaded(t, h, .004, 2.0))[..., None]


@material("plaster-render", "Fine finished render", 1.2, "#d6cdbb", .93, dict(skin="stucco"))
def _(t):
    # scraped when half set: sand stands out, and where a grain came away it left a pit and sometimes a short furrow
    sand, tone = t.scatter(.0032, .0007, .0019, 1.4)
    more, tone2 = t.scatter(.0075, .0012, .0028, 2)
    torn = pits(t, .0085, .0008, .0038, 2.6, .8)[0]
    torn = torn * step(-.6, .5, t.noise(.0035, None, .5, long=1.6, turn=30)) * step(-.8, 1.0, t.noise(.03, .004, .7))
    drag = t.noise(.005, None, .35, long=6, turn=35) * .6 + t.noise(.005, None, .35, long=6, turn=-20) * .6
    fine, mid = t.noise(.004, None, .3), t.noise(.02, .003, .7)
    patch = step(-1.4, 1.2, t.noise(.10, .015, .9))
    h = .00030 * step(0, .8, sand) + .00042 * step(0, .7, more) - .0010 * torn * (.5 + .5 * patch) + .00005 * drag + .00012 * mid + .00035 * t.noise(.25, .03, 1.2) + .00004 * fine
    col = lin("#d6cdbb") * np.exp(.018 * mid + .025 * fine + .022 * t.noise(.35, .03, 1.0))[..., None]
    col = mix(col, col * (.80 + .36 * tone[..., None]), step(.2, .7, sand) * .55)
    col = mix(col, col * (.62 + .62 * tone2[..., None]) * np.float32([1.02, 1, .97]), step(.25, .6, more) * .55)
    return h, col * (1 - .20 * torn - .35 * shaded(t, h, .003, 2.5))[..., None]


@material("plaster-roughcast", "Roughcast: small stones thrown at wet render", 1.2, "#cbc2b0", .95, dict(skin="stucco", families=["british semi", "alpine"]))
def _(t):
    fine, mid = t.noise(.004, None, .3), t.noise(.02, .002, .7)
    # thrown a shovelful at a time at the wet coat: they pack as close as they can, sink to different depths, and here and there one is missing
    bed = .0010 * t.noise(.09, .008, 1.0) + .0003 * mid + .00006 * fine
    sand, grey = t.scatter(.0030, .0005, .0013, 1.5)
    bed = bed + .00025 * step(0, .8, sand)
    z, who = t.scatter(.0102, .0040, .0070, 1.0)
    a = .0030 + .0022 * who
    deep_, more = who * 37.7 % 1, who * 977.3 % 1
    lost = (more < .06) | (t.noise(.10, .01, .8) + more > 2.4) | (z <= .02)
    g = np.where(lost, -.004, a * np.sqrt(np.clip(1 - (1 - z) ** 2.2, 0, 1)) - .0024 * deep_ - .0004 + .8 * bed)
    small, own = t.scatter(.0078, .0008, .0024, 1.5)  # and chippings between
    g2 = np.where(small > 0, .0022 * np.sqrt(np.clip(1 - (1 - small) ** 2, 0, 1)) - .0004 + bed, -.004)
    # the slurry climbs a little way up every stone
    face = np.maximum(g, g2)
    sm = .0005
    h = np.maximum(face, bed) + sm * np.exp(-np.abs(face - bed) / sm) * .5
    clean = step(.0003, .0014, face - bed)
    pal = np.array([lin(c) for c in ("#cbc1ae", "#b9aa93", "#d6cfc0", "#aba08f", "#c1ae91", "#9c9387", "#cfc3ab", "#b8a48c")])
    stone = np.where((g > g2)[..., None], pal[(who * 5531 % 1 * 8).astype(int)], pal[(own * 977 % 1 * 8).astype(int)]) * np.exp(.05 * mid + .06 * fine)[..., None]
    coat = lin("#c6bcaa") * np.exp(.05 * mid + .05 * fine + .04 * mottle(t, .3))[..., None] * mix(ONE, (.7 + .6 * grey)[..., None], step(.1, .6, sand) * .5)
    col = mix(coat, stone, clean * .72)
    return h, col * (1 - .42 * shaded(t, h, .004, 1.3) - .07 * step(.2, 2, t.noise(.4, .01, .9)))[..., None]


@material("plaster-whitewash", "Many coats of whitewash over uneven masonry", 2.1, "#eeeae0", .9, dict(skin="stucco", families=["cycladic"]))
def _(t):
    fine, mid = t.noise(.005, None, .4), t.noise(.03, .003, .8)
    S = Stones(t, fieldstones(t, [(.36, 60), (.26, 400), (.17, 900), (.11, 1500)], .02, 1.4), .03, .006, (.09, .01))
    big = S.each(lambda r, n: r.normal(0, .0050, n))
    lump = np.where(S.e > 0, .010 * np.sqrt(np.clip(S.e / .06, 0, 1)) + big + S.facets(.05, 3), -.004)
    lump = t.blur(lump, .014) * .5 + .5 * t.blur(lump, .032) + .0010 * t.noise(.12, .02, 1.3)
    s = brushed(t, .010, .20)  # broad, swung in arcs, loaded and then dry, coat over coat
    crust = split(t, .035, .003)  # old skins of lime under the new one
    h = lump + .00012 * s + .00016 * mid + .00012 * crust * step(-.2, 1.6, t.noise(.2, .02, 1)) + .00004 * fine
    lumps, _ = pits(t, .035, .0012, .004, 3, 1.0)
    h = h + .0007 * lumps
    # flakes: a dozen coats thick, gone with a sharp edge, mostly on the crowns and along cracks
    f = t.noise(.13, .004, 1.05) + .55 * t.noise(.6, .1, 1.0) + .12 * t.noise(.02, .003, .8) + .3 * step(.0, .006, lump - t.blur(lump, .06))
    lost = step(2.45, 2.49, f)
    more = step(3.15, 3.20, f)
    lift = np.exp(-((f - 2.37) / .06) ** 2)
    h = h - .0009 * lost - .0010 * more + .00030 * lift
    crack = hairs(t, .36, .0020, .40) * (1 - lost)
    h = h - .0007 * crack
    col = lin("#eeeae0") * np.exp(.010 * mid + .014 * s + .008 * fine + .018 * mottle(t, .3))[..., None]
    old = lin("#ddd3bf") * np.exp(.03 * mid + .03 * fine)[..., None]
    stone = lin("#bcab90") * np.exp(.07 * mid + .05 * fine)[..., None]
    col = mix(mix(col, old, lost * .9), stone, more)
    hollow = np.clip((t.blur(h, .05) - h) / .006, 0, 1)
    col = col * (1 - (.09 * hollow + .05 * runs(t, .02, .4))[..., None] * np.array([.9, 1, 1.35]))
    col = col * (1 - .30 * crack)[..., None]
    return h, col * (1 - .30 * shaded(t, h, .004, 2.0))[..., None]


# ------------------------------------------------------------------------------------------------ concrete
def blowholes(t, much=1.0):
    """Air that stuck to the shutter: many pinholes, some the size of a pea, in drifts."""
    drift = t.noise(.25, .02, .9)
    a, _ = pits(t, .014, .0005, .0016, 2.5, .8)
    b, w = pits(t, .040, .0012, .0048, 3.5, .30)
    c, _ = pits(t, .16, .003, .0075, 2, .22)
    a, b = a * step(-.5 / much, 1.0, drift), b * step(-.3 / much, .6, drift + (w - .5) * 2)
    return np.maximum(np.maximum(a * .35, b), c * step(-.2, .4, drift) * much)


@material("concrete-board", "Bare concrete cast against rough boards", 2.4, "#a8a297", .88, dict(skin="concrete", families=["concrete grid tower", "office ribbon"]))
def _(t):
    r = t.rng()
    fine, mid = t.noise(.005, None, .4), t.noise(.03, .003, .8)
    many = 18
    wide = r.uniform(.9, 1.1, many)
    top = np.r_[0, np.cumsum(wide / wide.sum() * t.w)]
    y = t.y
    row = np.clip(np.searchsorted(top, y, side="right") - 1, 0, many - 1)
    v = (y - top[row]) / np.diff(top)[row]
    # each board as long as the tile, butted somewhere, its own grain
    butt = r.random(many) * t.w
    x, second = (t.x - butt[row]) % t.w, r.uniform(.5, 1.7, many)[row]
    end = np.minimum(np.minimum(x, t.w - x), np.abs(x - second))
    edge = np.minimum(v, 1 - v) * np.diff(top)[row]
    heart, turn, how = r.uniform(-.6, 1.6, many)[row], r.uniform(0, 1, many)[row], r.uniform(.4, 1.0, many)[row]
    q = (v - heart) + .20 * t.noise(.11, .012, 1.5, long=9)
    # knots push the grain aside
    p, rad = r.random((34, 2)) * t.w, r.uniform(.005, .013, 34)
    knot = np.zeros((N, N), np.float32)
    for (a, b), k in zip(p, rad):
        i = np.searchsorted(top, b) - 1
        b = np.clip(b, top[i] + k * 1.6, top[i + 1] - k * 1.6)
        dx, dy = (t.x - a + t.w / 2) % t.w - t.w / 2, y - b
        m = row == i
        near = np.exp(-(dx / (k * 4.5)) ** 2 - (dy / (k * 2.2)) ** 2) * m
        q = q + near * np.tanh(dy / (k * .7)) * k * 3.2 / (t.w / many)
        knot = np.maximum(knot, m * (1 - np.hypot(dx * .8, dy) / k))
    rings = np.abs(q) ** .8 * (4 + 11 * turn) + turn * 5
    saw = rings % 1
    grain = (saw ** 2.5) * step(1, .93, saw)  # soft wood swelled and shrank back, the hard late wood stands proud: here in reverse
    fibre = t.noise(.0055, None, .5, long=30)
    h = (r.normal(0, .0013, many))[row] + (r.normal(0, .004, many))[row] * (v - .5) * .13 - .0008 * grain * how + .00012 * fibre + .00010 * mid
    k = step(0, .25, knot)
    h = h - .0006 * k + .0005 * np.sin(np.clip(knot, 0, 1) * 14) * k
    # paste that squeezed through between boards, mostly broken off again
    fin = np.exp(-(edge / .0014) ** 2) * step(-.4, 1.2, t.noise(.10, .003, .8, long=5))
    gap = np.exp(-(end / .0016) ** 2)
    h = h + .0019 * fin + .0010 * gap - .0006 * np.exp(-((edge - .0035) / .0016) ** 2)
    hole = blowholes(t, .9)
    h = h - .0026 * hole
    # nail heads by the studs, and the holes of the ties
    nx, ny = (t.x + .11) % .6 - .3, (v - .27) % .46 - .23
    nail = step(1.1, .8, np.hypot(nx + (r.normal(0, .006, many))[row], ny * np.diff(top)[row]) / .0042)
    h = h - .0004 * nail
    tx, ty = (t.x - .37) % 1.2 - .6, (t.y - .42) % 1.2 - .6
    d = np.hypot(tx, ty) + .0008 * mid
    tie = step(.0135, .0122, d)
    rim = np.exp(-((d - .0150) / .0022) ** 2)
    h = h - .0130 * tie - .0007 * rim * step(-.3, .8, t.noise(.02, .003, .7))
    # colour: every board drank the water differently
    tone = (r.normal(0, .055, many))[row] + np.where(x > second, r.normal(0, .045, many)[row], 0)
    col = lin("#a8a297") * np.exp(tone + .035 * fibre * how + .05 * mid + .025 * fine - .20 * grain * how + .035 * mottle(t, .4) + .05 * t.noise(.14, .006, .8, long=6))[..., None]
    col = col * (1 - .22 * k * step(1.0, .3, np.abs(knot - .3)) - .3 * nail)[..., None]
    col = mix(col, col * np.array([1.12, 1.0, .82]), nail[..., None] * .8)
    edge_ = np.exp(-edge / .004)
    col = col * (1 - .16 * edge_ * step(-.5, 1.2, t.noise(.15, .01, .9)))[..., None]
    col = mix(col, lin("#cfccc3"), .38 * runs(t, .018, .7, 1.4))
    col = mix(col, lin("#5f5b52"), .24 * runs(t, .045, .9, 1.1))
    col = col * (1 - .5 * hole - .55 * tie)[..., None]
    return h, col * (1 - .35 * shaded(t, h, .004, 1.6))[..., None]


@material("concrete-precast", "Smooth precast concrete", 2.0, "#b1aca2", .85, dict(skin="concrete"))
def _(t):
    fine, mid = t.noise(.0045, None, .3), t.noise(.03, .003, .8)
    # a steel mould leaves the skin as flat as itself; rain has since opened it, and the sand shows
    open_ = step(-1.0, 1.2, t.noise(.3, .01, .9))
    sand, tone = t.scatter(.0045, .0006, .0018, 1.8)
    stone, own = t.scatter(.017, .0015, .0050, 1.8)
    hole = blowholes(t, 1.2)
    h = .00055 * t.noise(.5, .06, 1.4) + .00006 * mid + .00011 * step(0, .7, sand) * open_ + .00003 * fine - .0022 * hole
    cloud = .7 * t.noise(.35, .008, .8) + .5 * mottle(t, .2)
    col = lin("#b1aca2") * np.exp(.045 * cloud + .018 * mid + .022 * fine)[..., None]
    col = mix(col, col * (.66 + .62 * tone[..., None]) * np.float32([1.02, 1, .96]), step(.1, .6, sand) * (.2 + .4 * open_))
    col = mix(col, col * (.74 + .46 * own[..., None]), step(.05, .35, stone) * (.10 + .32 * open_))
    craze = t.cracks(.055, .0011, .5, .30)
    col = col * (1 - .10 * craze)[..., None]
    col = mix(col, lin("#d0ccc3"), .16 * step(.5, 2.2, t.noise(.25, .004, .8)))
    col = mix(col, lin("#75706a"), .18 * runs(t, .035, .7))
    return h, col * (1 - .5 * hole - .3 * shaded(t, h, .003, 2.0))[..., None]
