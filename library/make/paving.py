"""What people walk and drive on: tar, concrete, slabs, setts, blocks and flags. And four more brick walls."""

from __future__ import annotations

import numpy as np
from scipy import ndimage

from bricks import bricks, cross, flemish, stretcher
from surface import N, lin, material, mix, shaded, step


# ------------------------------------------------------------------------------------------------ laying
class Set:
    """Pieces set one by one. S: rows of (x, y, half its length, half its width, turn in radians), half a joint in each. Two that
    would overlap are trimmed where they meet, as a paviour picks the stone that fits."""

    def __init__(s, t, S, joint, corner=.004, skew=.0):
        S = np.asarray(S, float)
        r = t.rng()
        s.t, s.n, s.joint, s.at = t, len(S), joint, S[:, :2]
        best, second = np.full((N, N), -.05, np.float32), np.full((N, N), -.06, np.float32)
        s.who, s.u, s.v = np.zeros((N, N), np.int32), np.zeros((N, N), np.float32), np.zeros((N, N), np.float32)
        lean = r.normal(0, skew, (s.n, 4)) if skew else np.zeros((s.n, 4))
        for i, ((x, y, a, b, turn), k) in enumerate(zip(S, lean)):
            c, d, m = np.cos(turn), np.sin(turn), .012
            bx, by = abs(a * c) + abs(b * d) + m, abs(a * d) + abs(b * c) + m
            ix, iy = np.arange(int((x - bx) / t.px), int((x + bx) / t.px) + 2), np.arange(int((y - by) / t.px), int((y + by) / t.px) + 2)
            dx, dy = ((ix + .5) * t.px - x).astype(np.float32)[None], ((iy + .5) * t.px - y).astype(np.float32)[:, None]
            u, v = dx * c + dy * d, dy * c - dx * d
            p, q = np.minimum(u + a + k[0] * v, a - u + k[1] * v), np.minimum(v + b + k[2] * u, b - v + k[3] * u)
            e = corner - np.hypot(np.maximum(corner - p, 0), np.maximum(corner - q, 0)) + np.maximum(np.minimum(p, q) - corner, 0)
            at = np.ix_(iy % N, ix % N)
            was = best[at]
            on = e > was
            second[at] = np.where(on, was, np.maximum(second[at], e))
            best[at] = np.where(on, e, was)
            for full, new in ((s.who, i), (s.u, u), (s.v, v)):
                full[at] = np.where(on, new, full[at])
        s.e = np.minimum(best, (best - second) / 2) - joint / 2  # metres inside the piece, below 0 in the joint
        s.a, s.b = S[:, 2].astype(np.float32)[s.who], S[:, 3].astype(np.float32)[s.who]

    def each(s, fn):
        return np.asarray(fn(s.t.rng(), s.n), np.float32)[s.who]


def strewn(t, each, lo, hi, power=2.0):
    """As Tile.scatter, for a great many small things: each is stamped on the tile, the small ones with a small stamp."""
    r, n = t.rng(), max(1, round(t.w / each))
    j, i = np.divmod(np.arange(n * n), n)
    x, y = (i + r.random(n * n)) * t.w / n / t.px, (j + r.random(n * n)) * t.w / n / t.px
    rad, v, sq, a = (lo + (hi - lo) * r.random(n * n) ** power) / t.px, r.random(n * n).astype(np.float32), r.uniform(.6, 1, n * n), r.uniform(0, np.pi, n * n)
    out, own = np.zeros(N * N, np.float32), np.zeros(N * N, np.float32)
    reach = np.ceil(rad + .5).astype(int)
    size = np.unique(np.ceil(1.35 ** np.arange(24)).astype(int))
    pick = size[np.searchsorted(size, reach)]
    for q in np.unique(pick):
        for k in np.array_split(np.flatnonzero(pick == q), max(1, np.sum(pick == q) * (2 * q + 1) ** 2 // 4_000_000)):
            o, px, py = np.arange(-q, q + 1), np.floor(x[k]).astype(int), np.floor(y[k]).astype(int)
            dx, dy = ((px + .5 - x[k])[:, None, None] + o[None, None]).astype(np.float32), ((py + .5 - y[k])[:, None, None] + o[None, :, None]).astype(np.float32)
            c, d = np.cos(a[k])[:, None, None].astype(np.float32), np.sin(a[k])[:, None, None].astype(np.float32)
            z = 1 - np.hypot(dx * c + dy * d, (dy * c - dx * d) / sq[k][:, None, None].astype(np.float32)) / rad[k][:, None, None].astype(np.float32)
            at = ((py[:, None, None] + o[None, :, None]) % N) * N + (px[:, None, None] + o[None, None]) % N
            on = z > 0
            at, z, w = at[on], z[on], np.broadcast_to(v[k][:, None, None], z.shape)[on]
            np.maximum.at(out, at, z)
            top = out[at] == z
            own[at[top]] = w[top]
    return out.reshape(N, N), own.reshape(N, N)


def rows(t, heights, lengths, shift=lambda i, r: r.random(), slop=.0, off=.0, wander=.0):
    """Courses across the tile. lengths(row, rng): the pieces of one course, stretched to fill it."""
    r, out, y = t.rng(), [], 0.0
    heights = np.asarray(heights, float) * t.w / np.sum(heights)
    a, b = r.uniform(0, 6.28, 2)
    for i, h in enumerate(heights):
        L = np.asarray(lengths(i, r), float)
        L *= t.w / L.sum()
        x = np.cumsum(L) - L / 2 + shift(i, r) * L[0]
        w = wander * (np.sin(x / t.w * 6.28 + a) + .5 * np.sin(x / t.w * 12.57 + b + i * .3))
        turn = wander * 6.28 / t.w * (np.cos(x / t.w * 6.28 + a) + np.cos(x / t.w * 12.57 + b + i * .3))
        k = len(L)
        out.append(np.column_stack([x + r.normal(0, off, k), y + h / 2 + w + r.normal(0, off, k), L / 2, np.full(k, h / 2) * (1 + slop * r.uniform(-1, 1, k)), turn + r.normal(0, slop * .25, k)]))
        y += h
    return np.concatenate(out)


def herringbone(t, wide, ratio=2):
    """Square to the street: each piece butts against the side of the next."""
    n = round(t.w / wide)
    w, out = t.w / n, []
    for j in range(n):
        for i in range(n):
            m = (i - j) % (2 * ratio)
            if m == 0:
                out.append((i * w + ratio * w / 2, j * w + w / 2, ratio * w / 2, w / 2, 0))
            if m == 2 * ratio - 1:
                out.append((i * w + w / 2, j * w + ratio * w / 2, w / 2, ratio * w / 2, 0))
    return np.array(out)


def fired(r, B, tones, vary, warm=.02):
    """Each piece its own colour out of the heap: a little lighter or darker, a little warmer or colder, never green or violet.
    A good paviour mixes his heaps, so like is not left lying by like: pieces change places until the tones are spread evenly."""
    n = B.n
    C, w = np.array([lin(k) for k, _ in tones]), np.array([q for _, q in tones], float)
    c = C[r.choice(len(C), n, p=w / w.sum())] * np.exp(r.normal(0, vary, (n, 1)) + r.normal(0, warm, (n, 1)) * np.array([1, .1, -1.2]))
    v = np.column_stack([np.log(c @ [.3, .6, .1]), .8 * np.log(c[:, 0] / c[:, 2])])
    v = v - v.mean(0)
    d = np.abs(B.at[:, None] - B.at[None])
    d = np.minimum(d, B.t.w - d)
    near = sum(np.exp(-(d ** 2).sum(-1) / (2 * (k * k) * B.t.w ** 2 / n)) / k ** 2 for k in (1.0, 2.2))
    np.fill_diagonal(near, 0)
    order = np.arange(n)
    pull = near @ v
    for i, j in r.integers(0, n, (min(30 * n, 12000), 2)):
        dv = v[order[j]] - v[order[i]]
        if i != j and dv @ (pull[i] - pull[j]) - near[i, j] * (dv @ dv) < 0:
            pull += (near[:, i] - near[:, j])[:, None] * dv
            order[i], order[j] = order[j], order[i]
    return c[order].astype(np.float32)


def spread(t, col, size, much=.8):
    """Wide patches lighter or darker than the rest are what betrays a tile when it is laid side by side: evened out."""
    g = col.mean(-1)
    k = N // 256
    few = ndimage.gaussian_filter(g.reshape(256, k, 256, k).mean((1, 3)), size / t.w * 256, mode="wrap")
    at = (np.arange(N) + .5) / k - .5
    few = ndimage.map_coordinates(few, np.meshgrid(at, at, indexing="ij"), order=1, mode="grid-wrap")
    return col * ((g.mean() / few) ** much)[..., None]


def drop(e, r):
    """How far a rounded edge of radius r falls away, r at the very edge."""
    return r - np.sqrt(np.maximum(r * r - np.clip(r - e, 0, r) ** 2, 0))


# ------------------------------------------------------------------------------------------------ what lies between, and on top
def bedding(t, sand="#8f8674", dark="#4a4338", moss=.0, coarse=1.0):
    """What fills a joint: sand and grit swept in, silt, here and there a line of moss. Height about 0."""
    fine = t.noise(.004, t.w / 410, .4)
    g, tone = strewn(t, .0052, .0010, .0034 * coarse, 2)
    damp = step(-.6, 1.3, t.noise(.10, .004, .9))
    h = .0007 * t.noise(.03, .002, .8) + .0011 * coarse * np.sqrt(step(0, .8, g)) + .0002 * fine
    c = mix(lin(sand), lin(dark), damp * .8) * np.exp(.10 * fine + .10 * t.noise(.02, .002, .6))[..., None]
    c = mix(c, c * (.6 + 1.0 * tone[..., None]) * np.float32([1.04, 1, .95]), step(.15, .5, g) * .8)
    if moss:
        m = step(.75, 1.5, t.noise(.16, .006, .9) + .2 * t.noise(.008, .002, .5)) * moss
        h = h + .0024 * m * (.75 + .25 * t.noise(.006, .002, .6))
        c = mix(c, lin("#56603a") * np.exp(.22 * t.noise(.005, t.w / 410, .4))[..., None], m * .85)
    return h, c


def granite(t, col, much=1.0):
    """The grain of it: quartz grey, feldspar pale, mica black, one to three millimetres each."""
    d, who = strewn(t, .0036, .0004, .0016, 1.6)
    p, _ = strewn(t, .0044, .0008, .0026, 1.6)
    col = col * np.exp(much * (.10 * t.noise(.0026, t.w / 410, 0) + .05 * t.noise(.03, .002, .6)))[..., None]
    col = mix(col, col * 1.3 + .045, step(.05, .4, p) * .6 * much)
    return col * (1 - .55 * much * step(.0, .5, d) * step(.75, .3, who))[..., None]


def tread(t, col, H, dirt=.5, size=.006):
    """Dirt trodden into whatever lies low, and wide faint traffic stains."""
    low = shaded(t, H, size, 1.5)
    wide = t.noise(.5, .03, 1.1)
    return col * (1 - dirt * .75 * low)[..., None] * np.exp(.045 * wide - .05 * dirt * step(.5, 2, t.noise(.12, .006, .8)))[..., None]


# ------------------------------------------------------------------------------------------------ tar and concrete
def tarmac(t, big, small, inset, tar, stones, proud, worn=.72, lost=.012, crack=.5):
    """Crushed stone rolled into tar. Traffic takes the tar off the tops and polishes them; the tar greys and sinks between."""
    r = t.rng()
    fine = t.noise(.003, t.w / 410, .3)
    C, w = np.array([lin(c) for c, _ in stones]), np.array([q for _, q in stones], float)

    def course(each, lo, hi, power):
        e, who, n = t.cells(each, 1.0, wobble=each * .022)
        e = e - (lo + (hi - lo) * r.random(n) ** power).astype(np.float32)[who]
        c = C[r.choice(len(C), n, p=w / w.sum())] * np.exp(r.normal(0, .16, (n, 1)))
        return e, who, n, c.astype(np.float32)

    e, who, n, own = course(big, *inset, 1.3)
    f, wh2, n2, own2 = course(small, small * .06, small * .55, 1.0)
    bare = .5 + .5 * step(-1.2, 1.2, t.noise(.22, .006, .5))  # where the tar has worn off, and where it still sits high
    gone = (r.random(n) < lost)[who]
    A, B = step(0, .0011, e), step(0, .0009, f) * (1 - step(-.0004, .0006, e))
    H = proud * (-1 + .22 * t.noise(.02, .003, .7) + .10 * fine + .35 * (1 - bare))
    sit = (r.normal(-.06, .13, n)).astype(np.float32)[who] * proud
    H = mix(H, -proud * .45 + r.normal(0, .22, n2).astype(np.float32)[wh2] * proud - drop(np.maximum(f, 0), .0018) * .5, B)
    H = mix(H, sit - drop(np.maximum(e, 0), .0024) * .35 * min(1, proud / .001) + .03 * proud * fine, A * ~gone)
    H = H - gone * step(0, .003, e) * proud * 2.2
    tar = lin(tar) * np.exp(.09 * fine + .10 * t.noise(.03, .003, .7) + .07 * t.noise(.2, .01, 1))[..., None]
    skin = np.clip(worn + .5 * (bare - .5) + r.normal(-.06, .30, n).astype(np.float32)[who] + .12 * t.noise(.005, t.w / 410, .4), .04, 1)  # how much of its tar each stone has lost
    col = mix(tar, own2[wh2], B * np.clip(.65 * worn + .4 * (bare - .5), .05, 1))
    col = mix(col, own[who] * np.exp(.07 * fine + .06 * t.noise(.006, t.w / 410, .4))[..., None], A * ~gone * skin * step(0, .0022, e))
    col = col * (1 - .35 * gone * step(0, .002, e))[..., None]
    if crack:
        k = np.maximum(t.cracks(.42, .0022, keep=.22), t.cracks(.16, .0016, keep=.08) * .7) * crack
        H, col = H - k * proud * 1.6, col * (1 - .5 * k)[..., None]
    dust = step(.3, 1.8, t.noise(.3, .004, .6)) * step(.1, .6, -H / proud) * .12  # silt left by rain in the low parts
    col = mix(col, lin("#8a7f6d"), dust)
    return H, spread(t, col, .07)


@material("pave-asphalt", "Road asphalt, worn", 1.3, "#5e5b58", .86, dict(skin="asphalt"))
def _(t):
    return tarmac(t, .0118, .0056, (.0002, .0052), "#4d4b49", [("#827f7b", .34), ("#757472", .26), ("#8f8a82", .16), ("#7d746b", .10), ("#656361", .11), ("#a39e94", .03)], .0013)


@material("pave-asphalt-fine", "Footway asphalt", 1.2, "#615f5c", .88, dict(skin="asphalt-walk"))
def _(t):
    return tarmac(t, .0062, .0036, (.0002, .0032), "#575553", [("#87847f", .40), ("#787673", .24), ("#959087", .20), ("#706b66", .12), ("#aea89d", .04)], .0007, worn=.75, lost=.02, crack=.35)


def cement(t, sandy=1.0, pits=1.0):
    """The face of concrete: paste worn back from its sand, a stone showing here and there, tiny air holes. (height, share of the colour)"""
    grit = t.noise(.0022, t.w / 410, 0)
    s, tone = strewn(t, .0040, .0006, .0017, 1.4)
    b, tone2 = strewn(t, .016, .0012, .0036, 1.8)
    hole, _ = strewn(t, .014, .0004, .0016, 2.5)
    k, m, o = step(.0, .4, s) * sandy, step(.0, .3, b) * min(1, sandy), step(.1, .6, hole) * pits
    h = .00003 * t.noise(.02, .003, .8) + .000035 * grit + .00006 * k * (tone > .5) - .0006 * o
    c = np.exp(.055 * grit + .025 * t.noise(.02, .002, .6) + .017 * t.noise(.2, .005, .7))[..., None]
    c = mix(c, c * (.50 + 1.0 * tone)[..., None] * np.float32([1.05, 1, .96]), np.clip(k * .62, 0, 1))
    c = mix(c, c * (.62 + .72 * tone2)[..., None], m * .6)
    return h, c * (1 - .4 * o)[..., None]


def gum(t, each, much=.35):
    """Chewing gum, trodden flat and black."""
    g, who = strewn(t, each, .007, .017, 1.2)
    g = g + .035 * t.noise(.012, .003, .9)
    on = step(.04, .16, g)
    return on * .0005, on * much * (.45 + .55 * who)


@material("pave-concrete", "Concrete sidewalk, broom finished", 1.4, "#a7a196", .9, dict(skin="concrete-walk"))
def _(t):
    h, c = cement(t, 1.0, .8)
    # the broom is drawn across while it is soft: bundles of bristle lines that lift, skip and bend a little
    y = (0, .004 * t.noise(.5, .1, 1.5))
    line = t.bent(t.noise(.0075, .0022, .1, long=45), y) * .6 + t.bent(t.noise(.022, .003, .5, long=30), y) * .5
    press = .55 + .45 * step(-1.2, 1.0, t.noise(.25, .02, .9, long=3))
    rub = .7 * step(-.3, 2.2, t.noise(.30, .004, .55))  # trodden smooth, the sand showing
    h = h * (1 + rub) + .00021 * line * press * (1 - .55 * rub) + .0006 * t.noise(.4, .05, 1.3)
    pop, _ = strewn(t, .17, .002, .0075, 2)  # a soft stone near the face swells and takes a flake with it
    pop = pop + .10 * t.noise(.006, t.w / 410, .5) * (pop > 0)
    P = step(0, .55, pop)
    h = h - .0019 * P
    col = lin("#a8a297") * c * np.exp(.045 * line * press * (1 - .5 * rub))[..., None]
    col = mix(col, lin("#8d8577") * c, P * .7)
    col = col * (1 - .05 * rub)[..., None]
    col = col * np.exp(.022 * t.noise(.5, .005, .6) + .02 * t.noise(.12, .003, .7))[..., None]
    drip, who = strewn(t, .16, .006, .034, 2)  # old drips and spills
    ring = step(0, .25, drip + .12 * t.noise(.03, .003, .9)) * (drip > 0)
    col = col * (1 - .07 * ring * who)[..., None]
    gh, gc = gum(t, .27, .62)
    hair = t.cracks(.6, .0013, keep=.10)
    h = np.where(gc > 0, h * (1 - gc) + gh, h) - .0010 * hair
    col = mix(col, lin("#4d4a46"), gc) * (1 - .35 * hair)[..., None]
    return h, spread(t, tread(t, col, h, .35, .003), .10, .9)


# ------------------------------------------------------------------------------------------------ slabs of concrete
def slabs(t, S, joint, tones, bevel=.0018, level=.0012, tilt=.0012, deep=.006, chips=1.0, sandy=1.0, moss=.7, skew=.0008, vary=.05, relief=None, stain=1.0, sand="#80786a"):
    """Cast slabs on sand. No two settle quite alike, corners go first, and grit and moss live in the joints."""
    B = Set(t, S, joint, .003, skew)
    fine = t.noise(.004, t.w / 410, .4)
    e = B.e + .00035 * t.noise(.015, .002, .7) + .00012 * fine
    far = np.hypot(np.maximum(np.abs(B.u) - B.a + .045, 0), np.maximum(np.abs(B.v) - B.b + .045, 0))  # towards a corner
    bite, _ = strewn(t, .07, .002, .012, 2.2)
    e = e - np.where(B.e < .012, bite * .011 * chips, 0)
    lost = B.each(lambda r, n: (r.random(n) < .22) * r.uniform(.3, 1, n)) * step(.050, .068, far + .004 * t.noise(.02, .002, .8)) * chips  # a corner broken off by a wheel
    on = step(-.0002, .0010, e)
    h, c = cement(t, sandy, .8)
    a, b = B.each(lambda r, n: r.normal(0, tilt, n)), B.each(lambda r, n: r.normal(0, tilt, n))
    h = h + B.each(lambda r, n: r.normal(0, level, n)) + a * B.u / B.a + b * B.v / B.b - drop(np.maximum(e, 0), bevel) * .8 + .0003 * t.noise(.25, .05, 1.3)
    own = fired(t.rng(), B, tones, vary, .007)
    if relief is not None:
        dh, dark = relief(B)
        h, c = h + dh, c * (1 - dark)[..., None]
    col = own[B.who] * c
    h = h - .0035 * lost * (1 + .25 * t.noise(.012, .002, .7))
    col = mix(col, col * .82, lost)
    col = col * np.exp(stain * (.035 * t.noise(.3, .005, .8) + .018 * t.noise(.06, .003, .7)))[..., None]
    col = col * (1 - stain * .15 * step(.022, 0, e + .006 * t.noise(.05, .004, .9)))[..., None]  # damp keeps to the edges
    jh, jc = bedding(t, sand, "#453f35", moss, .8)
    H = mix(jh - deep + .4 * deep * step(0, 1.5, t.noise(.2, .01, .9)), h, on)
    return B, H, mix(jc, col, on)


@material("pave-slabs", "Concrete flags, 900 by 600", 1.8, "#a49d90", .88, dict(skin="slabs"))
def _(t):
    S = rows(t, [1, 1, 1], lambda i, r: [.9, .9] if i != 1 else [.6, .6, .6], lambda i, r: (.0, .5, .5)[i])
    B, H, col = slabs(t, S, .0065, [("#a69f92", .6), ("#a29b8f", .4)], vary=.03, level=.0015, tilt=.0011)
    gh, gc = gum(t, .26, .55)
    on = B.e > .004
    H, col = H + gh * on, mix(col, lin("#4d4a46"), gc * on)
    return H, tread(t, col, H, .45, .005)


@material("pave-small", "Concrete paving squares, 300 mm", 1.5, "#a09b90", .88, dict(skin="small"))
def _(t):
    S = rows(t, [1] * 5, lambda i, r: [1] * 5, lambda i, r: 0, off=.0007)
    B, H, col = slabs(t, S, .0045, [("#a6a196", .45), ("#9d998f", .35), ("#a9a294", .2)], bevel=.003, level=.0012, tilt=.0009, sandy=1.5, vary=.03, moss=.8)
    gh, gc = gum(t, .32, .5)
    on = B.e > .004
    return H + gh * on, tread(t, mix(col, lin("#4d4a46"), gc * on), H, .5, .005)


def groove(d, half, deep):
    """A channel pressed by the mould, d metres from its middle line."""
    k = step(half * 1.25, half * .45, np.abs(d))
    return -deep * k, .16 * k


@material("pave-panot", "Panot, cement tile of four squares", 1.2, "#9b9488", .84, dict(skin="small", regions=["ES"]))
def _(t):
    def four(B):
        soft = .00025 * t.noise(.03, .003, .8)
        a, b = groove(B.u + soft, .0042, .0030), groove(B.v + soft, .0042, .0030)
        return np.minimum(a[0], b[0]), np.maximum(a[1], b[1])
    B, H, col = slabs(t, rows(t, [1] * 6, lambda i, r: [1] * 6, lambda i, r: 0, off=.0005), .003, [("#a49d90", .5), ("#9b958a", .3), ("#a59d8d", .2)], bevel=.0036, level=.0007, tilt=.0006, deep=.0042, vary=.045, moss=.15, chips=.7, relief=four)
    return H, tread(t, col, H, .7, .005)


@material("pave-panot-flor", "Panot of Barcelona, the flower", 1.2, "#999286", .84, dict(skin="small", regions=["ES"], places=["Barcelona"]))
def _(t):
    def flower(B):
        soft = .0004 * t.noise(.04, .010, 1)
        x, y = np.abs(B.u), np.abs(B.v)
        x, y = np.maximum(x, y), np.minimum(x, y)  # one petal, four times
        far, ring = np.hypot(np.where(x < .056, (x - .056) * .62, x - .056), y), np.hypot(x, y)
        lines = [(np.where(ring > .023, far - .0325, 1), .0026, .0030), (np.where(ring > .030, far - .0195, 1), .0020, .0024), (ring - .0205, .0024, .0030), (ring - .0085, .0019, .0024)]
        out = [groove(d + soft, half, deep) for d, half, deep in lines]
        return np.minimum.reduce([o[0] for o in out]), np.maximum.reduce([o[1] for o in out])
    B, H, col = slabs(t, rows(t, [1] * 6, lambda i, r: [1] * 6, lambda i, r: 0, off=.0005), .003, [("#a49d90", .5), ("#9b958a", .3), ("#a59d8d", .2)], bevel=.0022, level=.0007, tilt=.0006, deep=.0040, vary=.045, moss=.1, chips=.7, relief=flower)
    return H, tread(t, col, H, .7, .005)


# ------------------------------------------------------------------------------------------------ setts
def setts(t, B, tones, dome=.004, edge=.010, rough=1.0, deep=.011, level=.0014, tilt=.03, sand="#857b69", moss=.35, vary=.13, grain=1.0, stone=granite, ragged=1.0, dirt=.5, film=.12, warm=.014):
    """Hewn stone in sand, rounded and polished by wheels and feet. The hammer's dents stay lowest longest."""
    fine, mid = t.noise(.004, t.w / 410, .4), t.noise(.03, .003, .9)
    e = B.e + ragged * (.0011 * t.noise(.028, .003, .9) + .0003 * fine)
    nick, _ = strewn(t, .045, .003, .014, 2)
    e = e - np.where(B.e < .012, nick * .009 * ragged, 0)
    on = step(-.0004, .0012, e)
    far = np.clip(np.hypot(B.u / np.maximum(B.a, .01), B.v / np.maximum(B.b, .01)), 0, 1.5)
    way = B.each(lambda r, n: r.normal(0, tilt, (n, 2)))
    round_ = B.each(lambda r, n: r.uniform(.55, 1.35, n))
    hollow = np.abs(t.noise(.05, .006, 1.1))  # broad dents left by the hammer
    h = B.each(lambda r, n: r.normal(0, level, n)) + way[..., 0] * B.u + way[..., 1] * B.v - dome * round_ * .5 * far ** 2 - drop(np.maximum(e, 0), edge) * .55 * round_
    h = h - .0009 * rough * step(.5, 0, hollow) * step(-.5, 1, mid) + .0007 * dome / .004 * t.noise(.06, .02, 1.5) + .00010 * rough * mid + .000035 * rough * fine
    pit, _ = strewn(t, .016, .0008, .0036, 2.5)
    h = h - .0009 * rough * step(0, .6, pit)
    own = fired(t.rng(), B, tones, vary, warm)
    col = stone(t, own[B.who], grain)
    col = col * (1 - .16 * step(0, .6, pit) * rough)[..., None]
    col = col * (1 - .26 * step(.013, 0, e))[..., None] * np.exp(.05 * mid)[..., None]
    dusty = np.clip(film * (1 + .55 * t.noise(.09, .003, .6)), 0, .7) * (.6 + .4 * np.clip(far, 0, 1))  # what shoes and tyres rub in
    col = mix(col, lin("#7f776b") * np.exp(.10 * fine)[..., None], dusty)
    jh, jc = bedding(t, sand, "#48423a", moss, 1.2)
    fill = step(-1, 1.3, t.noise(.3, .02, 1.0))  # swept full in places, washed out in others
    H = mix(jh - deep * (1.15 - .5 * fill), h, on)
    return H, spread(t, tread(t, mix(jc, col, on), H, dirt, .007), .16, .7)


GREYS = [("#8d8b88", .30), ("#7c7b7b", .22), ("#9a968f", .16), ("#8f8780", .12), ("#757577", .11), ("#988c84", .05), ("#686766", .04)]


@material("pave-setts", "Granite setts in courses", 1.6, "#827e78", .68, dict(skin="setts"))
def _(t):
    r = t.rng()
    S = rows(t, r.uniform(.92, 1.08, 15), lambda i, r: r.uniform(.10, .18, 11 + i % 2), slop=.05, off=.0018, wander=.006)
    return setts(t, Set(t, S, .011, .011, .035), GREYS)


@material("pave-setts-fan", "Small setts in arcs", 1.5, "#7f7b75", .66, dict(skin="setts", regions=["DE", "FR", "CZ", "IT", "AT", "CH"]))
def _(t):
    # every arc is the one before, moved on by a course; so they crowd towards the shoulders and the small stones go there
    r, W, rise, n = t.rng(), t.w, .30, 16
    R, c, S = W * W / (8 * rise) + rise / 2, W / n, []
    top = np.arcsin(W / 2 / R)
    for i in range(n):
        a, L = -top, []
        while a < top:
            L.append((c * (.30 + .70 * np.cos(a)) * r.uniform(.88, 1.16)) / R)
            a += L[-1]
        L = np.array(L) * 2 * top / sum(L)
        a = np.cumsum(L) - L / 2 - top
        S.append(np.column_stack([W / 2 + R * np.sin(a) + r.normal(0, .002, len(a)), i * c + R * (1 - np.cos(a)) + r.normal(0, .002, len(a)), L * R / 2, c / 2 * np.cos(a) * r.uniform(.97, 1.06, len(a)), a + r.normal(0, .03, len(a))]))
    return setts(t, Set(t, np.concatenate(S), .0085, .009, .05), GREYS, dome=.0035, edge=.008, level=.0011, deep=.009, moss=.25)


def lava(t, col, much=1.0):
    """Leucite lava from the Alban hills: close and dark, with a few pale specks, and shut bubbles in it."""
    d, _ = strewn(t, .006, .0004, .0013, 3)
    o, _ = strewn(t, .021, .0006, .0024, 2)
    col = col * np.exp(much * (.05 * t.noise(.05, .003, .9) + .05 * t.noise(.0035, t.w / 410, 0)))[..., None]
    return mix(col, lin("#8c8b88") * np.ones(3, np.float32), .32 * step(.2, .7, d) * much) * (1 - .30 * step(.1, .6, o))[..., None]


@material("pave-sampietrini", "Roman sampietrini, cubes of lava", 1.5, "#565554", .62, dict(skin="setts", regions=["IT", "VA"]))
def _(t):
    r, n = t.rng(), 12
    S = rows(t, r.uniform(.95, 1.05, n), lambda i, r: r.uniform(.112, .138, n), slop=.07, off=.0025, wander=.007)
    return setts(t, Set(t, S, .010, .017, .05), [("#5a5958", .34), ("#525152", .28), ("#626160", .18), ("#4a4a4b", .11), ("#5c5754", .08), ("#6b6967", .01)], dome=.0052, edge=.013, rough=.55, deep=.012, level=.0018, tilt=.028, sand="#6f6656", moss=.3, vary=.10, stone=lava, ragged=.8, dirt=.35, film=.10, warm=.008)


def limestone(t, col, much=1.0):
    """Close and pale, with veins of calcite, stylolites and bits of shell."""
    vein = np.clip(1 - np.abs(t.noise(.09, .003, .9)) / .035, 0, 1) * step(.2, 1.2, t.noise(.12, .02, 1))
    d, _ = strewn(t, .011, .0006, .0022, 2)
    cloud = t.noise(.05, .003, .9)
    col = col * np.exp(much * (.03 * cloud + .035 * t.noise(.003, t.w / 410, 0)))[..., None]
    return mix(col * (1 - .16 * much * step(.1, .6, d))[..., None], col * np.float32([.80, .74, .64]), vein * .5 * much)


@material("pave-calcada", "Portuguese pavement, limestone cubes", 1.2, "#a7a195", .5, dict(skin="setts", regions=["PT", "BR", "MO"]))
def _(t):
    r, n = t.rng(), 22
    j, i = np.mgrid[0:n, 0:n]
    c, k = t.w / n, n * n
    x, y = (i.ravel() + .5 + r.uniform(-.13, .13, k)) * c, (j.ravel() + .5 + r.uniform(-.13, .13, k)) * c
    swing = .10 * np.sin(x / t.w * 6.28 + 1) + .08 * np.sin(y / t.w * 6.28)
    S = np.column_stack([x, y, c * r.uniform(.47, .57, k), c * r.uniform(.47, .57, k), swing + r.normal(0, .12, k)])
    B = Set(t, S, .0028, .0055, .12)
    return setts(t, B, [("#bfbaae", .42), ("#b6b0a2", .28), ("#c6c3ba", .14), ("#aaa496", .11), ("#9c978d", .05)], dome=.0022, edge=.0045, rough=.4, deep=.0046, level=.0007, tilt=.022, sand="#a09684", moss=.12, vary=.05, stone=limestone, ragged=.6, dirt=.45, film=.06, warm=.009)


# ------------------------------------------------------------------------------------------------ stones as they were found
class Heap:
    """Stones out of a river or a field, no two of a size, each set beside whichever lets it lie closest: the big ones first and chips in what is
    left between them. radii: from, to (metres). e: metres inside the stone, its corners rounded off; below 0 between them."""

    def __init__(s, t, radii, close=.80, long=(1.1, 2.0), corner=.022):
        r = t.rng()
        s.t, P, R = t, np.zeros((0, 2)), np.zeros(0)
        for a in np.geomspace(radii[1], radii[0], 26):
            for p in r.random((int(5 * (t.w / a) ** 2), 2)) * t.w:
                d = np.abs(P - p)
                if not len(P) or (np.hypot(*np.minimum(d, t.w - d).T) > close * (R + a)).all():
                    P, R = np.vstack([P, p]), np.append(R, a)
        s.n, s.at = len(P), P
        # a stone is longer one way, and most lie with that across the street, as a wheel cannot turn them so
        q, turn = np.sqrt(r.uniform(*long, s.n)), r.normal(np.pi / 2, .75, s.n)
        c, d = np.cos(turn), np.sin(turn)
        ga, gb, gc = (c * c / q ** 2 + d * d * q ** 2) / R ** 2, c * d * (1 / q ** 2 - q ** 2) / R ** 2, (d * d / q ** 2 + c * c * q ** 2) / R ** 2
        best, who, near = np.full((N, N), 9e9, np.float32), np.zeros((N, N), np.int32), [[] for _ in range(s.n)]
        x, y = t.x[0] + 0, t.y[:, 0] + 0
        wob = [(.013 * t.noise(.24, .07, 1.6)).astype(np.float32) for _ in "xy"]

        def off(i, iy, ix):
            at = np.ix_(iy, ix)
            dx, dy = x[ix][None] + wob[0][at] - P[i, 0], y[iy][:, None] + wob[1][at] - P[i, 1]
            dx, dy = (dx + t.w / 2) % t.w - t.w / 2, (dy + t.w / 2) % t.w - t.w / 2
            gx, gy = ga[i] * dx + gb[i] * dy, gb[i] * dx + gc[i] * dy
            return at, (gx * dx + gy * dy).astype(np.float32), gx.astype(np.float32), gy.astype(np.float32)

        def box(i, by):
            m = int(by * R[i] / t.px) + 2
            iy, ix = int(P[i, 1] / t.px), int(P[i, 0] / t.px)
            m = min(m, N // 2 - 1)
            return np.arange(iy - m, iy + m) % N, np.arange(ix - m, ix + m) % N

        for i in range(s.n):
            at, d2, _, _ = off(i, *box(i, 2.6))
            on = d2 < best[at]
            best[at] = np.where(on, d2, best[at])
            who[at] = np.where(on, i, who[at])
        s.e, s.far, s.u, s.v = np.zeros((N, N), np.float32), np.sqrt(best), np.zeros((N, N), np.float32), np.zeros((N, N), np.float32)
        for i in range(s.n):
            iy, ix = box(i, 2.6)
            at, d2, gx, gy = off(i, iy, ix)
            mine = who[at] == i
            if not mine.any():
                continue
            d = np.abs(P - P[i])
            by = np.flatnonzero(np.hypot(*np.minimum(d, t.w - d).T) < 2.1 * (R + R[i]))
            soft = np.zeros(d2.shape, np.float32)
            for j in by:
                if j != i:
                    _, o2, ox, oy = off(j, iy, ix)
                    soft += np.exp(np.clip(-(o2 - d2) / np.maximum(2 * np.hypot(ox - gx, oy - gy), 1e-6) / corner, -30, 8))
            s.e[at] = np.where(mine, -corner * np.log(np.maximum(soft, 1e-12)), s.e[at])
            dx, dy = (x[ix][None] - P[i, 0] + t.w / 2) % t.w - t.w / 2, (y[iy][:, None] - P[i, 1] + t.w / 2) % t.w - t.w / 2
            s.u[at], s.v[at] = np.where(mine, dx / R[i], s.u[at]), np.where(mine, dy / R[i], s.v[at])
        s.who, s.r = who, R.astype(np.float32)[who]

    each = Set.each


@material("pave-cobbles", "Field and river stones in earth, no two alike", 3.0, "#7f6f5c", .84, dict(skin="cobbles"))
def _(t):
    B = Heap(t, (.070, .205))
    fine, mid = t.noise(.004, t.w / 410, .4), t.noise(.05, .004, .9)
    e = B.e + .0022 * t.noise(.07, .012, 1.4) + .0003 * fine
    # each a dome, some split and laid flat side up, worn smooth on top by three hundred years of feet and mules
    flat = B.each(lambda r, n: r.uniform(.25, 1, n))
    dome = .038 * np.sqrt(B.r / .15) * np.sqrt(1 - (1 - np.clip(e / (B.r * (.55 + .35 * flat)), 0, 1)) ** 2) + .012 * flat * np.sqrt(np.clip(e / B.r, 0, 1))
    way = B.each(lambda r, n: r.normal(0, .007, (n, 2)))
    h = dome + B.each(lambda r, n: r.normal(0, .0042, n)) + way[..., 0] * B.u + way[..., 1] * B.v + .0011 * t.noise(.08, .02, 1.6) + .0003 * mid + .00010 * fine
    pit, _ = strewn(t, .022, .001, .0045, 2.5)
    h = h - .0014 * step(0, .6, pit)
    # earth and sand washed in between, high in some places and scoured out in others
    jh, jc = bedding(t, "#94805f", "#5d4d36", .3, 1.2)
    bed = .8 * jh + .0165 + .0036 * t.noise(.55, .08, 1.4) + .0010 * t.noise(.09, .02, 1.3)
    on = step(-.0006, .0016, h - bed)
    own = fired(t.rng(), B, [("#83735f", .28), ("#796b5b", .20), ("#8f7f69", .16), ("#72675a", .12), ("#887d6e", .10), ("#97846a", .07), ("#645a4d", .04), ("#87705b", .03)], .10, .008)
    col = granite(t, own[B.who], .8) * np.exp(.07 * mid)[..., None] * (1 - .16 * step(0, .6, pit))[..., None]
    col = col * (1 - .34 * step(.016, 0, h - bed))[..., None]  # a stone turns away from the sky at its foot
    top = step(.004, .024, h - bed)  # rubbed paler where feet reach, brown with earth lower down
    col = mix(mix(col, lin("#7d6a4f") * np.exp(.10 * fine)[..., None], .42), col * 1.05, top)
    pebble, tone = strewn(t, .030, .004, .013, 2.0)  # gravel among the earth
    lies = step(.12, .4, pebble)
    bed, jc = bed + .0035 * np.sqrt(np.clip(pebble, 0, 1)), mix(jc, lin("#85796a") * (.65 + .7 * tone)[..., None], lies * .8)
    jc = jc * (.72 + .28 * step(0, .03, -e))[..., None]
    H = mix(bed, h, on)
    return H, spread(t, tread(t, mix(jc, col, on), H, .62, .014), .3, .6)


# ------------------------------------------------------------------------------------------------ bricks and blocks on the ground
def clay(t, col, much=1.0):
    """Hard burnt clay: grit, iron spots, and the drag of the die."""
    d, who = strewn(t, .010, .0005, .0024, 2)
    k = step(.1, .6, d)
    col = col * np.exp(much * (.07 * t.noise(.014, .001, .7) + .09 * t.noise(.0026, t.w / 410, 0) + .04 * t.noise(.05, .003, .8)))[..., None]
    col = col * (1 - .5 * much * k * (who < .55))[..., None]
    return mix(col, col * .5 + lin("#cdb898") * .5, k * (who > .86) * much)


@material("pave-brick", "Clay pavers, running bond", 1.6, "#806053", .85, dict(skin="blocks"))
def _(t):
    S = rows(t, [1] * 16, lambda i, r: 1 + .012 * r.uniform(-1, 1, 8), lambda i, r: i % 2 * .5, slop=.012, off=.0006, wander=.0025)
    B = Set(t, S, .0045, .003, .006)
    return setts(t, B, [("#8a5848", .34), ("#7e5044", .24), ("#956654", .18), ("#704942", .13), ("#9d705d", .06), ("#604742", .05)], dome=.0012, edge=.0042, rough=.8, deep=.0052, level=.0008, tilt=.010, sand="#8d8068", moss=.45, vary=.07, stone=clay, ragged=.6, dirt=.6, film=.30)


@material("pave-brick-herringbone", "Clay pavers, herringbone", 1.6, "#8a5644", .85, dict(skin="blocks"))
def _(t):
    S = herringbone(t, .10, 2)
    r = t.rng()
    S[:, :2] += r.normal(0, .0009, (len(S), 2))
    S[:, 4] += r.normal(0, .006, len(S))
    B = Set(t, S, .0045, .003, .006)
    return setts(t, B, [("#96553f", .36), ("#8a4b39", .26), ("#a3634a", .18), ("#7a4438", .12), ("#ab7259", .05), ("#64443c", .03)], dome=.0012, edge=.0042, rough=.8, deep=.0052, level=.0011, tilt=.014, sand="#83735b", moss=.4, vary=.06, stone=clay, ragged=.6, dirt=.55, film=.24)


@material("pave-klinker", "Dutch klinkers on edge, herringbone", 1.6, "#735b4f", .82, dict(skin="blocks", regions=["NL"]))
def _(t):
    S = herringbone(t, .05, 4)
    r = t.rng()
    S[:, :2] += r.normal(0, .0007, (len(S), 2))
    S[:, 4] += r.normal(0, .004, len(S))
    B = Set(t, S, .0036, .0028, .006)
    return setts(t, B, [("#7c5244", .28), ("#6e4a40", .24), ("#8d5e4a", .16), ("#5e4840", .14), ("#69564d", .10), ("#99705a", .05), ("#4e4745", .03)], dome=.0010, edge=.0036, rough=.75, deep=.0045, level=.0008, tilt=.012, sand="#857a66", moss=.4, vary=.08, stone=clay, ragged=.55, dirt=.6, film=.26)


@material("pave-block-concrete", "Concrete block paving, herringbone", 1.6, "#a29a8a", .88, dict(skin="blocks", regions="CN HK TW KR JP TH VN LA KH MM MY SG ID PH BN TL IN PK BD LK NP BT MV SA AE QA KW BH OM YE IQ IR JO SY LB EG LY TN DZ MA PS IL ZA NA BW KE TZ UG RW ET GH NG SN CI CM AO MZ ZM ZW MG MU SC".split()))
def _(t):
    S = herringbone(t, .10, 2)
    r = t.rng()
    S[:, :2] += r.normal(0, .0005, (len(S), 2))
    return blocks(t, Set(t, S, .0030, .002, .002))


def blocks(t, B):
    """Pressed from dry concrete: an open sandy face, a chamfer all round, and the joints swept full of sand."""
    h, c = cement(t, 1.7, 1.6)
    fine = t.noise(.003, t.w / 410, .3)
    bite, _ = strewn(t, .06, .002, .010, 2.3)
    e = B.e + .0003 * t.noise(.012, .002, .7) + .00015 * fine
    e = e - np.where(B.e < .009, bite * .009, 0)
    on, slope = step(-.0002, .0009, e), np.clip(1 - e / .0062, 0, 1)
    a = B.each(lambda r, n: r.normal(0, .006, (n, 2)))
    h = h * 1.8 + .00016 * t.noise(.006, t.w / 410, .5) + B.each(lambda r, n: r.normal(0, .0006, n)) + a[..., 0] * B.u + a[..., 1] * B.v - .0026 * slope ** 1.15
    own = fired(t.rng(), B, [("#a59d8e", 1)], .06, .012)
    col = own[B.who] * c * np.exp(.05 * t.noise(.05, .003, .8))[..., None] * (1 - .10 * step(0, .4, slope))[..., None]
    jh, jc = bedding(t, "#a3957b", "#5e5546", .12, .6)
    H = mix(jh * .6 - .0044 + .0016 * step(-.5, 1.5, t.noise(.25, .01, 1)), h, on)
    sand = step(.9, 2.2, t.noise(.2, .003, .7) - 1.5 * (e - .004) / .01) * .35  # blown sand lies in the chamfers
    return H, spread(t, tread(t, mix(mix(jc, col, on), lin("#a3957b"), sand * on), H, .55, .005), .16, .7)


@material("pave-flagstone", "Old stone flags, worn hollow", 2.1, "#9c9385", .7, dict(skin="flags"))
def _(t):
    def lengths(i, r):
        k = 4 + i % 2
        return r.uniform(.62, 1.35, k)
    S = rows(t, [.44, .34, .52, .38, .30, .42], lengths, slop=.006, off=.002, wander=.004)
    B = Set(t, S, .010, .014, .008)
    fine, mid = t.noise(.004, t.w / 410, .4), t.noise(.03, .003, .9)
    e = B.e + .0016 * t.noise(.05, .004, .9) + .0004 * fine
    nick, _ = strewn(t, .09, .004, .022, 2.2)
    e = e - np.where(B.e < .02, nick * .014, 0)
    on = step(-.0005, .0020, e)
    # dressed with a point in slanting rows, each mason his own slant; gone where people walk
    slant = B.each(lambda r, n: np.where(r.random(n) < .5, 1, -1) * r.uniform(.5, 1.1, n))
    along = (B.u * np.cos(slant) + B.v * np.sin(slant)) / .013 + .35 * t.noise(.06, .008, 1)
    row = np.abs(along % 1 - .5) * 2
    peck, _ = strewn(t, .011, .0018, .0050, 1.2)
    dish = np.clip(1 - np.maximum(np.abs(B.u) / B.a, np.abs(B.v) / B.b) ** 2.2, 0, 1)
    keep = np.clip(1.05 - .75 * dish + .25 * t.noise(.12, .01, .9), .06, 1) * B.each(lambda r, n: r.uniform(.25, 1, n))
    h = B.each(lambda r, n: r.normal(0, .0016, n)) + B.each(lambda r, n: r.normal(0, .0025, n)) * B.u / B.a + B.each(lambda r, n: r.normal(0, .0025, n)) * B.v / B.b
    h = h - dish * B.each(lambda r, n: r.uniform(.001, .005, n)) - drop(np.maximum(e, 0), .009) * .6 + .0009 * t.noise(.25, .06, 1.3) + .00005 * mid + .00003 * fine
    h = h - keep * (.0013 * step(.55, 0, row) * (.4 + .6 * step(-1, 1, fine)) + .0010 * step(.05, .6, peck))
    scale = step(.95, 1.15, t.noise(.22, .006, 1.0))  # a skin of the bed has flaked off
    h = h - .0011 * scale
    tones = [("#a89f90", .34), ("#a1998b", .28), ("#ada493", .18), ("#a29787", .12), ("#9b9489", .08)]
    own = fired(t.rng(), B, tones, .045, .006)
    col = limestone(t, own[B.who], 1.3) * np.exp(.06 * t.noise(.005, t.w / 410, .1))[..., None] * np.exp(.035 * t.noise(.18, .004, .8))[..., None]
    col = col * (1 - .17 * keep * step(.05, .7, peck))[..., None] * (1 + .06 * scale)[..., None]
    col = col * (1 - .28 * step(.035, 0, e + .008 * t.noise(.05, .004, .9)))[..., None]
    d, who = strewn(t, .0085, .0007, .0032, 2.6)  # worm holes, shells and crystals, open where the face has worn to them
    k = step(0, .45, d)
    h = h - .0005 * k * (who < .2)
    col = col * (1 - .42 * k * (who < .2))[..., None] * (1 + .22 * k * (who > .7))[..., None]
    lichen, _ = strewn(t, .10, .004, .020, 2)
    lichen = step(.02, .2, lichen + .28 * t.noise(.008, .002, .5)) * step(-.3, .9, t.noise(.3, .02, 1)) * step(.75, .2, dish * step(0, .05, e))
    col = mix(col, lin("#b9b5a4") * np.exp(.12 * fine)[..., None], lichen * .55)
    gh, gc = gum(t, .30, .4)
    h, col = h + gh * on, mix(col, lin("#4d4a46"), gc)
    jh, jc = bedding(t, "#7f7464", "#3f3a32", .55, 1.3)
    H = mix(jh - .010 + .005 * step(-.5, 1.5, t.noise(.3, .02, 1)), h, on)
    return H, tread(t, mix(jc, col, on), H, .5, .008)


# ------------------------------------------------------------------------------------------------ four more walls of brick
def close(t, made, soft=.4, grit=.07):
    """Sand and soot on a brick's face at a millimetre, and the softest lumps rained smooth."""
    h, col = made
    return mix(h, t.blur(h, .0024), soft), spread(t, col, .14, .75) * np.exp(grit * t.noise(.0026, t.w / 410, 0))[..., None]


@material("brick-red-english", "English red brick, Flemish bond", 2.025, "#926759", .9, dict(skin="brick", families=["british semi"], regions=["GB", "IE"]))
def _(t):
    return close(t, bricks(t, flemish(t, .225, .1125, 26), .010, [("#985846", .36), ("#8d4e40", .26), ("#a0634e", .18), ("#81483d", .12), ("#a66e58", .05), ("#6b433c", .03)], "#a0988a", slop=.018, wear=.8, soot=.55, grit=.5, burnt=.05))


@material("brick-dutch", "Dutch hand moulded brick, cross bond", 1.76, "#715b50", .92, dict(skin="brick", regions=["NL", "BE", "DK", "DE"]))
def _(t):
    return close(t, bricks(t, cross(t, .22, 28), .011, [("#70493f", .28), ("#633f38", .24), ("#7b5446", .16), ("#563a34", .14), ("#86604f", .09), ("#4b3a37", .09)], "#8a8274", slop=.032, wear=1.05, soot=.45, grit=.75, burnt=.07, wander=.0022))


@material("brick-modern", "Wire cut brick, stretcher bond", 1.8, "#946f61", .88, dict(skin="brick", since=1945))
def _(t):
    return close(t, bricks(t, stretcher(t, .225, 24), .010, [("#966556", .46), ("#8e5d4e", .30), ("#9d6e5d", .16), ("#84574a", .08)], "#a29b8f", slop=.006, wear=.35, cut=True, recess=.003, soot=.25, grit=.35, burnt=0, corner=.0022, wander=.0005), .1, .09)


@material("brick-painted", "Painted brick", 1.8, "#cfc9bc", .72, dict(skin="brick", painted=True))
def _(t):
    h, brick = bricks(t, stretcher(t, .225, 24), .010, [("#8c5546", .5), ("#7f4a3d", .3), ("#976150", .2)], "#a89c8a", slop=.02, wear=1.0, soot=.4, grit=.6)
    # coat over coat, thick in the joints and thin on the arrises
    even = t.blur(h, .0042)
    film = mix(even, np.maximum(h, even), .12) + .0004 + .10 * (t.blur(h, .006) - even)
    brush = t.noise(.004, t.w / 410, .4, long=9)
    film = film + .00007 * brush + .00004 * t.noise(.03, .003, .9)
    high = step(0, .0014, h - t.blur(h, .010))
    lift = .45 * t.noise(.14, .02, .7) + .75 * t.noise(.05, .003, 1.1) + .16 * t.noise(.012, .002, .8) + .5 * high
    off = step(2.25, 2.29, lift)
    under = step(1.95, 1.99, lift) * (1 - off)  # only the last coat gone, an older one shows
    curl = step(2.05, 2.25, lift) * (1 - off)
    H = mix(film + .0005 * curl - .00022 * under, h, off)
    col = lin("#d2ccbf") * np.exp(.020 * brush + .035 * t.noise(.25, .01, 1) + .02 * t.noise(.02, .002, .8))[..., None]
    col = mix(col, lin("#bcb39c") * np.exp(.03 * brush)[..., None], under * .75)
    dirt = shaded(t, H, .005, 1.8)
    col = col * (1 - .32 * dirt)[..., None]
    run = step(.4, 2.2, t.noise(.06, .015, 1.1, long=.14)) * .10  # rain draws the dirt down
    return H, mix(col * (1 - run)[..., None], brick, off)
