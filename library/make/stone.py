"""The rock library: how each kind of rock breaks, is layered and weathers, at three sizes.

    python library/make/stone.py granite basalt      bake these
    python library/make/stone.py                     bake all of them
    python library/make/stone.py granite --look DIR  only pictures to judge it by, lit as the baked files are

`wall`, some metres of cliff, `block`, a metre or two of it, and `skin`, thirty centimetres at a third of a millimetre a pixel, all start from
real rock scanned (stone_scan.py; `other` is a second wall as wide, from another scan, so that no one square has to do for a whole cliff): nothing grown from numbers breaks or is grained as stone is. What makes a kind that kind and is not in the scan is
laid over it here in true relief: beds, bands, flint, pebbles in their matrix, crystals, holes."""

from __future__ import annotations

import sys
from pathlib import Path

import numpy as np
from scipy.ndimage import gaussian_filter, minimum_filter

sys.path.insert(0, str(Path(__file__).parent))
from stone_kit import F, Slab, lit, mix, step  # noqa: E402
from stone_scan import flattened, scan  # noqa: E402

c = lambda *q: np.array(q, F)


class Rock:
    """A square of scanned rock: metres out of the wall, colour as shares of the kind's usual one, and which way it leans."""

    def __init__(self, got, scale: float, seed: int, of: str):
        s, h, col, tilt, said = got
        self.s = s = Slab(s.n, said["metres"] * scale, seed)
        self.h, self.tilt, self.metres = h * scale, [np.array(t, F) for t in tilt], round(s.size, 2)
        self.col = (col / col.mean((0, 1))).astype(F)
        self.of = [of]

    def lay(self, relief):
        """Metres added to it."""
        self.h = self.h + relief
        self.tilt = [t + g for t, g in zip(self.tilt, self.s.slope(relief))]

    def dye(self, share, on):
        """Coloured so many times the usual colour where `on`."""
        self.col = mix(self.col, share, on)

    def shallow(self, deep):
        """Its broad shapes are held within `deep` metres either way, and the edge of an overhang within a third of that more: a square drawn flat has no
        room behind it."""
        low = self.s.blur(self.h, self.metres / 40)
        low = low - np.median(low)
        self.lay(deep * np.tanh(low / deep) - low)
        low = self.s.blur(self.h, self.metres / 40)
        self.h = low + deep / 3 * np.tanh((self.h - low) / deep * 3)  # its leaning is known apart and stays


# ------------------------------------------------------------------------------------------- what is laid over the scans

def beds(r: Rock, each, deep, spread=.6, wave=.25, slot=.05, fine=.0, tint=.08, dark=.4):
    """Level beds about `each` metres thick: hard ones stand out by up to `deep`, soft ones lie back and show their `fine` leaves, and between them a slot
    opens here and closes there."""
    s = r.s
    own = s.blur(r.h, 3 * s.px)
    y = s.y + wave * each * s.noise(8 * each, each * .5, .8, 3) + .035 * each * s.noise(each, each * .04, 1.1, 1.6) + .4 * (own - s.blur(own, each))
    bed, near, up, thick = s.beds(each, spread, 0, (s.x, y))
    hard = s.each(bed)
    out = s.blur(hard, each * .03, each * .025)
    gone = step(-1.2, .5, s.noise(9 * each, each * .2, 1, 2.5))  # in places the whole face has broken off as one
    part = (1 - step(0, 1, near / np.maximum(slot * thick * step(-.4, 1.4, s.noise(3 * each, each * .15, 1, 2)), 1e-6))) * gone
    shown = step(.2, 1.3, s.noise(2.5 * each, each * .06, 1.15, 3) - .8 * hard) * gone  # its leaves have come out of a soft one only here and there
    leaf = s.ring(y, each * .5, each * .05, 1.1)
    # (a slot is no deeper than half as much again as it is wide, or it is a black hole in the wall)
    r.lay(deep * gone * (.5 * out + fine * leaf * shown) - min(.35 * deep, 1.5 * slot * each) * part)
    r.col *= (1 + tint * out + .3 * tint * leaf * shown)[..., None]
    under = np.clip(s.hollow(s.blur(deep * out, each * .02), each * .25) * 3, 0, 1) * gone  # damp and dust under a brow
    r.dye(c(dark, dark, dark), np.maximum(part * .7, under * .35))


def ledges(r: Rock, each, out, rust=.6, crusted=.65, long=2.2):
    """Cliffs of sandstone in a dry land: hard beds of very uneven thickness stand out by a hand to an arm's length over soft ones that have crumbled back, broken off here and there along
    joints. Under each brow is shade, and rock stained rust red that rain never washed; what stands out to the weather has a gray and black crust."""
    s = r.s
    x, y = s.x + .05 * each * s.noise(each * 1.5, each * .08, .9), s.y + .05 * each * s.noise(9 * each, each * 1.5, .8, 3) + .02 * each * s.noise(each, each * .05, 1.1, 2)
    bed, _, up, thick = s.beds(each, .75, 0, (s.x, y))
    n = bed.max() + 1
    many = np.maximum(2, np.round(s.size / (each * long * np.exp(s.rng.normal(0, .5, n))))).astype(np.int32)
    k = np.floor(x / s.size * many[bed] + s.rng.random(n)[bed].astype(F) + .3 * np.sin(2 * np.pi * x / s.size + bed)).astype(np.int32) % many[bed]
    stood = np.where(s.rng.random(n) < .55, s.rng.uniform(.4, 1, n), s.rng.uniform(-.25, .15, n))[bed].astype(F)
    lost = s.each(k + bed * 97, 0, 1)                                              # blocks of a hard bed have dropped, wholly or in part
    stood = stood * step(-1.6, -.2, s.noise(9 * each, each, 1, 3))                    # and a ledge gives out along the wall
    front = stood * np.where(lost < .22, .1, np.where(lost < .45, .6, 1)) + .11 * s.noise(each * 2, each * .1, 1.1, 1.6)
    front = s.blur(front, .012 * each, .008 * each) * step(0, .012 * each, np.minimum(up, 1 - up) * thick + .02 * each)
    h = out * front
    r.lay(h)
    # what lies under a brow: the farther that stands out, the deeper the shade below it
    up_, reach = -1 if s.y[0, 0] > s.y[-1, 0] else 1, 1.6 * out
    over_ = np.zeros_like(h)
    for d in np.linspace(.04, 1, 22):
        over_ = np.maximum(over_, np.roll(h, -up_ * round(d * reach / s.px), 0) - h - .75 * d * reach)
    shade = s.blur(np.clip(over_ / (.30 * out), 0, 1), .012 * each)
    sheltered = s.blur(np.clip(over_ / (.2 * out), 0, 1), .16 * each, .10 * each)
    seen = step(-.6, .9, s.noise(2.5 * each, each * .1, 1.1, 2))
    r.dye(r.col * c(1.22, .80, .52), np.clip(sheltered * 1.5, 0, 1) * seen * rust)
    dark = step(.1, 1.1, s.noise(2.4 * each, each * .05, 1.25, 1.3) + 1.1 * front - .3) * (1 - np.clip(sheltered * 2, 0, 1))
    r.dye(c(.50, .52, .56) * (.7 + .3 * r.col), dark * crusted)
    r.dye(c(.17, .145, .13), shade * .92)


def turbidite(r: Rock, each, deep, slate=.16, rust=.85):
    """What the sea floor keeps of one avalanche after another: thick beds of sandstone, and on each a leaf of dark slate that settled after it. The sandstone
    is cut square across by joints about as far apart as the bed is thick, iron seeps out of them, and the slate between has crumbled back."""
    s, tau = r.s, 2 * np.pi
    x, y = s.x + .035 * each * s.noise(each * 1.5, each * .08, .8), s.y + .07 * each * s.noise(7 * each, each * 1.5, .8, 3) + .018 * each * s.noise(each, each * .04, 1.1, 2)  # (beds of sand lie as flat as the sea floor did, and keep it when they are tilted: wavy ones look like grain in wood)
    bed, _, up, thick = s.beds(each, .6, 0, (s.x, y))
    n = bed.max() + 1
    leaf = (slate * each * np.exp(s.rng.normal(0, .7, n)))[bed].astype(F)          # metres of slate on top of this bed
    leaf = np.minimum(leaf, .45 * thick) * (1 + .5 * s.noise(4 * each, each * .4, 1, 3))
    top = (1 - up) * thick - leaf                                                  # metres below the slate, less than nothing in it
    foot = up * thick
    soft = step(.012, -.012, top)
    # its joints: a whole number of blocks to a square, no two beds alike, some of them leaning a little
    t = np.array([thick[bed == k].flat[0] if (bed == k).any() else each for k in range(n)], F)
    many = np.maximum(1, np.round(s.size / (t * np.exp(s.rng.normal(.4, .4, n))))).astype(np.int32)
    lean = s.rng.normal(0, .16, n)
    u = (x + lean[bed].astype(F) * foot) / s.size * many[bed] + s.rng.random(n)[bed].astype(F)
    own = s.rng.random((3, n)).astype(F)[:, bed]
    u = u + (.42 * np.sin(tau * (u / 1 + own[0])) / tau + .55 * np.sin(tau * (np.round(many[bed] / 3) / many[bed] * u + own[1])))  # blocks of a bed are not all as long
    k = np.floor(u).astype(np.int32)
    gap = np.abs(u - np.round(u)) * s.size / many[bed]
    block = (k % many[bed]) + bed * 97
    tone = s.rng.normal(0, 1, block.max() + 1)[block].astype(F)
    stood = s.rng.normal(0, 1, n)[bed].astype(F) * .5 + tone * .45                 # beds stand out unevenly, and blocks have dropped out of them
    edge = np.minimum(np.minimum(top, foot), gap)
    round_ = .035 * each * np.sqrt(np.clip(edge / (.07 * each), 0, 1))
    open_ = step(-.5, .8, s.noise(each * 1.5, each * .1, 1)) * step(-.7, .3, s.rng.normal(0, 1, block.max() + 1)[block].astype(F))
    joint = np.exp(-(gap / (.012 * each)) ** 2) * (1 - soft) * open_
    leaves = s.ring(y, each * .12, each * .012, 1.2)
    r.lay((1 - soft) * (deep * .35 * stood + round_) - soft * deep * (.20 + .035 * leaves + .16 * step(-.3, 1.3, s.noise(3 * each, each * .2, 1, 3))) - joint * .022 * each)
    r.dye(r.col * c(1.07, 1, .87), 1 - soft)
    r.dye(c(.56, .56, .575) * (1 + .16 * leaves)[..., None] * (.6 + .4 * r.col), soft * .92)
    r.col *= (1 + .07 * tone * (1 - soft))[..., None]
    # iron: along the joints and under the slate, more in one bed than in the next
    seep = np.exp(-gap / (.10 * each)) + .8 * np.exp(-np.abs(top) / (.06 * each)) + .5 * step(.4, 1.6, s.noise(1.6 * each, each * .1, 1.1, 2.5))
    much = np.clip(seep, 0, 1) * step(-.9, .8, s.noise(2.4 * each, each * .15, 1, 2) + .7 * s.rng.normal(0, 1, n)[bed].astype(F)) * (1 - soft)
    r.dye(r.col * c(1.25, .84, .44), much * rust)
    r.dye(c(.16, .16, .17), np.maximum(joint * .7, .25 * step(.03 * each, 0, np.abs(top + .01 * each)) * soft))


def over(r: Rock, source, much=1.0, stain=.5):
    """The shapes and stains of another scan on top, drawn out to the same square."""
    s, h, col, tilt, said = source()
    r.of.append(source.name)
    k = r.metres / said["metres"]
    r.h, r.tilt = r.h + much * k * h, [t + much * g for t, g in zip(r.tilt, tilt)]
    r.col = r.col * (col / col.mean((0, 1))).astype(F) ** stain


def nowhere(r: Rock, most):
    """No place in it an eye would know again: whatever is more than `most` times as lively as the square is as a rule, over a twentieth of it, is held down to
    that. One curl of moss or one hole comes back all over a wall, and gives the square away."""
    s = r.s
    wide = s.size / 40
    lg = np.log(np.maximum(r.col, .02))
    soft = np.stack([s.blur(lg[..., k], wide) for k in range(3)], -1)
    rough = [g - s.blur(g, wide) for g in r.tilt]
    held = np.ones_like(r.h)
    for q in ((lg - soft).mean(-1), np.hypot(*rough)):
        lively = np.sqrt(s.blur(q * q, wide))
        held = np.minimum(held, np.minimum(1, most * np.median(lively[::4, ::4]) / np.maximum(lively, 1e-6)))
    held = held.astype(F)
    r.col = np.exp(soft + (lg - soft) * held[..., None])
    r.tilt = [g - q * (1 - held) for g, q in zip(r.tilt, rough)]
    low = s.blur(r.h, wide)
    r.h = low + (r.h - low) * held


def bands(r: Rock, each, much, fold=1.0, thin=.35):
    """Dark and pale bands, folded when the rock was soft."""
    s = r.s
    y = s.y + fold * each * (1.6 * s.noise(14 * each, 3 * each, .5) + .12 * s.noise(each, each * .1, 1))
    b = s.ring(y, each * 5, each * .2, 1.3) + thin * s.ring(y, each, each * .06, 1.2) + .45 * s.noise(each * .5, 0, 1.5, 5) + .4 * s.noise(6 * each, each * .5, 1, 3)
    r.dye(r.col * c(.38, .39, .41), step(.5, 1.0, b) * much)
    r.dye(r.col * c(1.5, 1.48, 1.42), step(.6, 1.1, -b) * much * .8)


def streaks(r: Rock, share, much, wide=.5):
    """Where water runs down and the black grows in it."""
    n = r.s.noise(r.metres / 4 * wide, .012 * r.metres, 1, 5, 90) + .5 * r.s.noise(.08 * r.metres, .002 * r.metres, 1.2)
    r.dye(c(.36, .36, .37), step(share, share + 1.3, n) * much)


def quiet(r: Rock, shape, colour):
    """Less of a scan: rock that broke clean has little to show for metres."""
    r.h, r.tilt, r.col = r.h * shape, [t * shape for t in r.tilt], r.col ** colour


def square(r: Rock, left=.25, least=.12):
    """Less of what runs aslant: rock in beds parts along them and straight across, and the slanting joints of a scan, a metre long and cut deep, come out up close as torn flakes
    laid on at odd angles. What is shorter than `least` metres stays as it broke. The square still meets itself, for it is the waves it is made of that are weighed."""
    n = r.h.shape[0]
    ky, kx = np.abs(np.fft.fftfreq(n, 1 / n))[:, None], np.arange(n // 2 + 1)[None]
    turn = np.degrees(np.arctan2(np.minimum(kx, ky), np.maximum(kx, ky)))          # 0 along either way, 45 between them
    keep = 1 - (1 - left) * step(8, 24, turn) * step(1.6, .8, np.hypot(kx, ky) * least / r.metres)
    even = lambda a: np.fft.irfft2(np.fft.rfft2(a) * keep, a.shape).astype(F)
    r.h, r.tilt = even(r.h), [even(t) for t in r.tilt]
    r.col = np.exp(np.stack([even(np.log(np.maximum(r.col[..., k], 1e-3))) for k in range(3)], -1))


def dull(r: Rock, most=1.3):
    """Shells, salt and lichen that shine out of a scan, taken most of the way down: up a whole cliff they would be a sprinkling of white dots."""
    r.col = np.where(r.col > most, most + (r.col - most) * .25, r.col).astype(F)


def grime(r: Rock, much, wide=(.006, .025, .08)):
    """Dust, damp and what lives on them keep to the hollows, and edges are rubbed clean: what shows a rock's shape on a day without sun. `wide` are the
    breadths of the hollows it is looked for in, metres."""
    on = sum(np.tanh((r.h - (low := r.s.blur(r.h, w))) / max(float((r.h - low).std()), 1e-6) / 1.5) for w in wide)
    on -= on.mean()
    r.dye(np.exp(much * on)[..., None] * (1 + .25 * much * np.minimum(on, 0)[..., None] * c(-.4, .1, .9)), np.ones_like(on))


def sheets(r: Rock, each, deep, share=.35):
    """Whole planes that peel: here and there a sheet some hands thick is gone, or one more is left, and its edge is sharp, in straight runs and corners."""
    s = r.s
    for k, big in enumerate((each, each * .45)):
        p = s.seeds(big)
        d, i = s.near(p, 1, s.warp(big * .8, big * .10, big * .004, 1.1), .55)
        gone = s.blur((s.rng.random(len(p)) < share)[i[..., 0]].astype(F), 4 * s.px)
        fall = deep * (.45 ** k) * (.6 + .4 * s.noise(big * 2, big * .5))
        r.lay(-np.maximum(fall, 0) * gone)
        fresh = gone * step(.0, 1.0, s.noise(big * 2, big * .3))  # what came off last is paler, for no lichen has found it
        r.col *= (1 + .10 * fresh)[..., None]
        r.dye(r.col * .62, np.clip(s.hollow(-fall * gone, big * .03) * 4, 0, 1) * .7)


def cracks(r: Rock, wide, slants=((0, 1), (0, 1), (1, 3), (3, 1))):
    """Few cracks and long ones, straight for metres: each a line that ends where it began (so many squares along for so many up), open here and shut there."""
    s, big = r.s, r.metres
    for a, b in slants:
        long = np.hypot(a, b)
        off = (b * s.x - a * s.y + b * (.004 * big * s.noise(big / 2, big / 12, 1.0) + .0008 * big * s.noise(big / 30, big / 400, .8))) / big + s.rng.random()
        far = np.abs(off - np.round(off)) * big / long
        open_ = wide * step(-.3, .9, s.noise(big / 1.5, big / 12, .9, 3, 90 if a < b else 0))
        slot = 1 - step(.35, 1, far / np.maximum(open_, 1e-6))
        r.lay(-1.4 * wide * slot * step(0, .4 * wide, open_))
        r.dye(c(.30, .30, .31), slot * .85)
        r.dye(r.col * c(.80, .79, .78), np.exp(-far / (6 * wide)) * step(-.2, 1, s.noise(big / 3, big / 60, 1, 3, 90)) * .6)  # what seeps out of it


def facets(r: Rock, each, deep, tip=.10, sets=(78, 84, 6, 12, -48), gap=.006, share=.45):
    """Hard rock without beds as it breaks: flat pieces about `each` metres across between joints that end at one another. Most stand flush and look much
    the same way; a `share` of them has come away, up to `deep` metres, and left a step with a sharp corner and a face that leans by about `tip`.
    It breaks in some places far more than in others: between them the rock is whole."""
    s = r.s
    who, near, age = s.cuts(each, list(sets), .5, .018 * each, .012 * each)
    n = int(who.max()) + 1
    size = np.bincount(who.ravel(), minlength=n)
    turn = 2 * np.pi / s.size
    mid = lambda q: np.arctan2(np.bincount(who.ravel(), np.sin(turn * q).ravel(), n), np.bincount(who.ravel(), np.cos(turn * q).ravel(), n)) / turn  # (a piece may lie over the square's edge)
    off = lambda q: ((q - mid(q)[who] + s.size / 2) % s.size - s.size / 2).astype(F)
    weak = s.noise(7 * each, each, 1)
    crushed = step(-.35, .75, np.bincount(who.ravel(), weak.ravel(), n) / np.maximum(size, 1))
    small = np.sqrt(np.maximum(size, 1) * s.px**2) / each
    down = deep * np.where(s.rng.random(n) < 1.7 * share * crushed, s.rng.random(n) ** 1.6, .05 * crushed * s.rng.random(n)) * np.minimum(small, 1.2)
    lean = s.rng.normal(0, tip, (2, n)) * np.where(down > .15 * deep, 1.3, .7 * crushed + .1)
    # (the old long joints run on through whole rock, the young short ones do not; none of them ends but at another)
    wide = gap * (.35 + .65 * step(-1.2, 1.2, s.noise(3 * each, .2 * each, 1))) * (1.25 - age) * step(.15, .4, crushed[who].astype(F) + .7 * (1 - 1.8 * age))
    slot = 1 - step(.3, 1, near / np.maximum(wide, 1e-6))
    r.lay(s.blur((-down[who] + lean[0][who] * off(s.x) + lean[1][who] * off(s.y)).astype(F), .7 * s.px) - 1.5 * gap * slot * step(0, .3 * gap, wide))
    fresh = np.clip(down / max(deep, 1e-6), 0, 1)[who] * s.each(who, .2, 1)
    r.col = r.col * (1 + .16 * s.each(who) * (.35 + .65 * crushed[who].astype(F)) + .16 * fresh)[..., None] * (1 + .10 * fresh[..., None] * c(.9, .1, -.7))  # what fell last is paler and still rusty
    r.dye(c(.26, .26, .27), slot * .8)
    r.dye(r.col * c(1.02, .84, .62), np.exp(-near / (9 * gap)) * step(.3, 1.5, s.noise(2.5 * each, .1 * each, 1.1)) * .8)  # iron that seeps out of a joint


def lichen(r: Rock, big, pale=.35, black=.3):
    """What grows on hard rock that has stood for long: grey-green crusts about `big` metres wide in crowds, and the black kind where water stays longest."""
    s = r.s
    crowd = step(.1, 1.2, s.noise(9 * big, big, 1))
    disc, who = s.discs(1.5 * big, big, .8, .6, .35)
    on = step(0, .12, disc) * crowd * (.75 + .25 * s.each(who))
    r.dye(r.col * .4 + c(.86, .92, .78), on * pale)
    r.dye(r.col * c(.44, .44, .46), step(.35, .7, s.noise(7 * big, .1 * big, 1.35) + .5 * np.clip(s.hollow(r.h, big), -1, 1)) * black)


def crystals(r: Rock, coarse=False, much=.8):
    """Black mica in small flakes and here and there a feldspar as long as a finger is wide. `coarse` for a square whose pixels are as large as the
    flakes: clots of mica, and between them feldspar and quartz, pale and dull."""
    s = r.s
    at = s.warp(.004, .0007, .001) if not coarse else s.warp(.012, .0035, .002)
    kinds = ((.0042, .0014, .30, (.24, .23, .23), 0), (.040, .0050, .22, (1.4, 1.36, 1.3), .0003))
    if coarse:
        r.col *= (1 + .10 * np.clip(s.noise(.03, .006, 1.6), -2, 2))[..., None]
        kinds = ((.0085, .0030, .45, (.42, .41, .41), 0), (.022, .0042, .40, (.50, .49, .49), 0), (.045, .0070, .35, (1.32, 1.30, 1.26), .0004))
    for each, big, share, dye, up in kinds:
        p = s.seeds(each)
        d, i = s.near(p, 1, at if big < .003 else s.warp(.02, .0014, .002), 1.5)
        i = i[..., 0]
        size = big * np.exp(s.rng.normal(0, .35, len(p))) * (s.rng.random(len(p)) < share)
        on = step(0, .0006, size[i].astype(F) - d[..., 0])
        r.dye(c(*dye), on * much)
        r.lay(up * on)


def flints(r: Rock, each):
    """Black flint in lines, white where its rind is left."""
    s = r.s
    _, near, _, _ = s.beds(each, .4, .05)
    p = s.seeds(.30)
    d, i = s.near(p, 1, s.warp(.3, .07, .03), 1.8)
    big = (.085 * np.exp(s.rng.normal(0, .5, len(p))) * (s.rng.random(len(p)) < .6))[i[..., 0]].astype(F) * step(.15, .06, near)
    t = np.clip(1 - d[..., 0] / np.maximum(big, 1e-9), 0, 1)
    on = step(0, .15, t)
    r.lay(on * .04 * np.sqrt(t))
    r.dye(mix(c(.80, .79, .75), c(.13, .13, .145), step(.10, .3, t)), on)


def pits(r: Rock, each, big, deep, rows):
    """Holes that salt and spray have eaten into soft stone. They sit in rows along the leaves of its beds, `rows` metres apart, many in one row and none in the next."""
    s = r.s
    p = s.seeds(each)
    d, i = s.near(p, 1, s.warp(big * 5, big * .3, big * .5), 1.8)  # wider than they are high
    i = i[..., 0]
    size = (big * np.exp(s.rng.normal(-.2, .55, len(p))))[i].astype(F)
    row = step(.15, 1.1, s.noise(rows * 9, rows * .5, 1, 9) + .5 * s.noise(rows * 14, rows * 3, 1))
    t = np.clip(1 - d[..., 0] / np.maximum(size * row, 1e-6), 0, 1)
    r.lay(-deep * size / big * t ** .6)
    r.dye(r.col * c(.46, .41, .38), step(.1, .6, t) * .8)


def crust(r: Rock, share, thick, big):
    """The grey skin that weather makes on soft pale stone: it has come away in places, with a broken edge, and what is under it is fresh."""
    n = r.s.noise(big, .01, 1.35, 1.6)
    at = np.quantile(n, 1 - share)
    on = step(at - .14, at + .16, n)  # (it crumbles away: cut sharp, it was paint coming off)
    edge = np.clip(1 - np.abs(n - at) / .25, 0, 1) * on  # where it lifts before it breaks
    r.lay(thick * on + .5 * thick * edge)
    r.dye(c(1.08, 1.03, .95) * (1 - on[..., None]) + c(.85, .88, .93) * on[..., None], np.ones_like(on))


def clasts(r: Rock, each, big, share):
    """Bits of other rock and of pumice, caught in ash: dark ones stand out, pale ones have weathered away."""
    s = r.s
    p = s.seeds(each)
    d, i = s.near(p, 1, s.warp(big * 4, big * .16, big * .3), 1.4)
    i = i[..., 0]
    size, sort = (big * np.exp(s.rng.normal(0, .55, len(p))) * (s.rng.random(len(p)) < share))[i].astype(F), s.rng.random(len(p))[i]
    t = np.clip(1 - d[..., 0] / np.maximum(size, 1e-9), 0, 1)
    on = step(0, .12, t)
    r.lay(np.where(sort < .55, .30, -.45) * size * np.sqrt(t))
    r.dye(r.col ** .5 * mix(c(1.22, 1.2, 1.15), c(.40, .38, .38), (sort < .55) * step(0, .3, sort)), on * .8)


def matrix(r: Rock, share, source, dye=(.97, .95, .90)):
    """River stones set in sand turned to rock: whatever lies lower than so great a `share` of them is filled up with another scan."""
    s = r.s
    keep = s.blur(r.h, r.metres / 9)
    h = r.h - keep
    level = np.quantile(h[::4, ::4], share) + .35 * h.std() * s.noise(r.metres / 3, r.metres / 25, .8)
    _, z, col, tilt, said = source()
    r.of.append(source.name)
    down = s.blur(minimum_filter(h, 5, mode="wrap"), s.px)  # the sand lies up against each stone and covers the gap round it
    on = step(-.12, .12, (level - down) / h.std())
    k = r.metres / said["metres"]
    r.col = r.col ** .8
    r.dye(c(*dye), .16)   # all of it is dusty with the same sand
    rim = step(.55, 0, np.abs(level - h) / h.std()) * (1 - on)
    r.dye(r.col * .7, rim * .35)
    r.tilt = [t * (1 - on) + g * on for t, g in zip(r.tilt, tilt)]
    r.h = keep + h * (1 - on) + (level + z * k) * on
    r.dye((col / col.mean((0, 1))).astype(F) * c(*dye), on)


# ----------------------------------------------------------------------------------------------------------- the kinds

KINDS: dict = {}


def kind(name, title, of, colour, rough, sizes, turns=False):
    """`of` lists what a geological map calls it, `turns` whether it may be laid from another height as well: beds may not. A size is where its scan comes
    from, how many times larger than life it is laid, and what is done to it."""
    KINDS[name] = dict(title=title, of=of, colour=colour, rough=rough, turns=turns, sizes=sizes)


def rock(how, name, *at, **kw):
    """A scan to be read when it is wanted."""
    f = lambda: how(name, *at, **kw)
    f.name = name
    return f


SKIN = .32  # metres: a pixel is a third of a millimetre, as fine as the scans are
plain = lambda r: None

kind("granite", "granite and its kin", ["granit", "granodiorit", "tonalit", "monzonit", "quartz diorit", "syenit", "plutonic", "intrusive", "diorit", "batholith", "leucogranit", "aplit", "pegmatit", "gabbro"], (.36, .33, .29), .88, dict(
    # (whole for tens of metres, and what comes off it comes in shells: few steps, long joints)
    wall=(rock(scan, "marble_cliff_05", grey=.9), 1, lambda r: (quiet(r, .5, .5), sheets(r, 5.5, .10), facets(r, 6.5, .26, .06, (84, 90, 87, 81, 6), .010, .08), lichen(r, .22, .5, .6), grime(r, .10, (.03, .12, .4)), streaks(r, .5, .6))),
    other=(rock(scan, "marble_cliff_04", grey=.9), None, lambda r: (quiet(r, .4, .45), sheets(r, 7, .12), facets(r, 6.0, .28, .06, (80, 88, -86, 84, 4), .010, .12), lichen(r, .26, .5, .6), grime(r, .10, (.03, .12, .4)), streaks(r, .45, .6))),
    block=(rock(scan, "rock_face_03", grey=.9), 1, lambda r: (quiet(r, .35, .4), facets(r, 1.7, .045, .05, (84, 90, 5, 40), .0022, .16), lichen(r, .035, .5, .35), grime(r, .12), crystals(r, True, .85))),
    skin=(rock(scan, "dry_riverbed_rock", res="8k", cut=(SKIN, .345, .38), grey=.9), 1, lambda r: (quiet(r, .45, .55), crystals(r))),  # (it breaks clean through its crystals: with the scan's own pits it was bark)
), True)

def broken(r: Rock, shape):
    """Soft limestone as it breaks by the sea: thin leaves and pits along its beds, what is left of its grey skin, and dirt in the hollows."""
    dull(r)
    quiet(r, shape, 1.3)
    beds(r, .3, .03, spread=.8, slot=.05, fine=.12, tint=.09)
    pits(r, .03, .008, .006, .16)
    crust(r, .3, .004, .6)
    grime(r, .22)


kind("limestone", "soft pale limestone and marl", ["limestone", "calcarenit", "marl", "coquina", "grainstone", "packstone", "wackestone", "bioclastic", "carbonate", "travertin", "calcareous"], (.47, .33, .185), .93, dict(
    wall=(rock(flattened, "coastal_cliff_02", 5.4, (10.5, 1.2), res="8k", grey=.5), 1.7, lambda r: (quiet(r, .6, .45), beds(r, .9, .45, slot=.07, fine=.03, tint=.14))),
    other=(rock(flattened, "coastal_cliff_01", 6.5, (5, .8), res="8k", grey=.5), None, lambda r: (quiet(r, .6, .45), beds(r, 1.1, .45, slot=.07, fine=.03, tint=.14))),
    # (it flakes and breaks in facets a hand to an arm across, along its beds and up its joints: an even skin with thin lines in it was plaster)
    block=(rock(scan, "rock_face_03", grey=.6), .9, lambda r: broken(r, 1.5)),
    again=(rock(scan, "rock_face", grey=.5), None, lambda r: broken(r, 1.6)),
    skin=(rock(scan, "rock_2", res="8k", cut=(SKIN, .55, .55), grey=.3), 1, lambda r: (quiet(r, 1, .5), grime(r, .10, (.0015, .006)))),
))

kind("karst", "hard grey limestone and dolomite", ["dolomit", "dolostone", "dachstein", "dachstein limestone", "reef", "micrit", "marble", "massive limestone", "platform carbonate", "jurassic limestone", "triassic limestone", "cretaceous limestone", "devonian limestone", "carboniferous limestone", "mississippian limestone"], (.37, .365, .345), .8, dict(
    # (both in level courses: with the upright joints of marble_cliff_04 in one of them, a bedded wall looked woven)
    wall=(rock(scan, "marble_cliff_06", grey=.8), 1.5, lambda r: (quiet(r, .8, .8), beds(r, 1.5, .45, slot=.03, fine=.02, tint=.12, dark=.35), streaks(r, .2, .4))),
    other=(rock(scan, "marble_cliff_03", turn=2, grey=.85), None, lambda r: (quiet(r, .8, .7), beds(r, 1.5, .45, slot=.03, fine=.02, tint=.12, dark=.35), streaks(r, .2, .4))),
    block=(rock(scan, "marble_rock_01", turn=1, grey=.93), 1, plain),
    skin=(rock(scan, "quarry_wall_02", res="8k", cut=(SKIN, .05, .6), grey=.93, plain=.4), 1, lambda r: over(r, rock(scan, "rock_01", res="8k", cut=(SKIN, .3, .3), grey=.9), 1.0, .4)),
))

kind("sandstone", "sandstone", ["sandstone", "arenit", "arkos", "quartzit", "greywacke", "graywacke", "molasse", "clastic", "siliciclastic", "red beds", "eolian", "sedimentary"], (.42, .255, .145), .94, dict(
    # (beds a man high at most, cut square across: some blocks stand out by a foot, others have dropped, and each has its lip and its own shade)
    wall=(rock(scan, "marble_cliff_03", grey=.3), 1.6, lambda r: (quiet(r, .8, .6), square(r), ledges(r, .55, .40), beds(r, .9, .05, slot=.0, fine=.25, tint=.12, dark=.25), streaks(r, .6, .3))),
    other=(rock(scan, "marble_cliff_03", turn=2, grey=.3), None, lambda r: (quiet(r, .8, .6), square(r), ledges(r, .42, .34), beds(r, .7, .05, slot=.0, fine=.25, tint=.12, dark=.25), streaks(r, .7, .3))),
    block=(rock(scan, "cliff_side", grey=.3), 1, lambda r: (quiet(r, .6, .5), square(r, .1, .03), ledges(r, .06, .016, rust=.3, crusted=.3, long=7), beds(r, .21, .016, spread=.8, slot=.02, fine=.55, tint=.12), grime(r, .16))),  # (it breaks as the wall does, level and square: the scan's own slanting outlines, a hand to an arm wide, were scraps of paper stuck on it)
    again=(rock(scan, "dark_rock_02", grey=.6), None, lambda r: (quiet(r, 1.1, .6), grime(r, .12))),  # (without beds: grain.ts lays it on the undersides of ledges too, which are beds themselves)
    skin=(rock(scan, "sandstone_cracks", res="8k", cut=(SKIN, .3, .3), grey=.3), 1, lambda r: beds(r, .03, .002, slot=.0, fine=.12, tint=.14)),
    bare=(rock(scan, "sandstone_cracks", res="8k", cut=(SKIN, .62, .12), grey=.3), None, plain),  # (for ledges and their undersides: beds as thin as a finger, cut along instead of across, were the grain of planed wood)
))

kind("basalt", "basalt and other dark lava", ["basalt", "mafic", "lava", "andesit", "volcanic", "dolerit", "diabase", "trachy", "phonolit", "dacit", "tholeiit", "flood basalt", "scoria"], (.098, .090, .080), .86, dict(
    # (as it cooled it shrank, and cracked upright and across into rough blocks; rain has rusted it, and it is brown by day where a fresh break is black)
    wall=(rock(scan, "marble_cliff_01", grey=.8), 1.4, lambda r: (quiet(r, .7, .7), facets(r, 1.0, .26, .16, (76, 88, -82, 5, 14), .014, .5), over(r, rock(scan, "rock_face_03", grey=.8), .8, .4), lichen(r, .16, .35, .7), grime(r, .17, (.03, .12, .4)), streaks(r, .5, .6))),
    other=(rock(scan, "marble_cliff_03", turn=1, grey=.8), None, lambda r: (quiet(r, .6, .7), facets(r, .8, .22, .16, (80, -86, 3, 12, -74), .014, .55), over(r, rock(scan, "dark_rock_02", grey=.8), .7, .4), lichen(r, .14, .35, .7), grime(r, .17, (.03, .12, .4)), streaks(r, .5, .6))),
    block=(rock(scan, "rock_face_03", grey=.8), 1, lambda r: (quiet(r, 1.1, .8), facets(r, .3, .03, .14, (78, 88, -80, 6, 15), .003, .4), lichen(r, .022, .4, .5), pits(r, .016, .005, .003, .3), grime(r, .15))),
    skin=(rock(scan, "rock_3", res="8k", cut=(SKIN, .3, .3), grey=.5), 1, plain),
), True)

kind("gneiss", "gneiss and other banded rock", ["gneiss", "migmatit", "metamorphic", "amphibolit", "granulit", "mangerit", "charnockit", "anorthosit", "orthogneiss", "paragneiss", "basement"], (.31, .295, .275), .85, dict(
    # (massive for metres, as orthogneiss is: strong folded bands over a whole cliff looked like combed hair. What a wall of it shows is how it broke)
    wall=(rock(scan, "marble_cliff_05", turn=1, grey=.8), 1, lambda r: (quiet(r, .7, .6), bands(r, .3, .16, .4), facets(r, 2.0, .28, .10, (80, 86, 7, 14, -56), .010, .36), lichen(r, .20, .75, .8), grime(r, .14, (.03, .12, .4)), streaks(r, .5, .6))),
    other=(rock(scan, "marble_cliff_02", grey=.8), None, lambda r: (quiet(r, .6, .6), bands(r, .4, .16, .4), facets(r, 2.5, .32, .10, (74, 82, 4, 11, 50), .010, .36), lichen(r, .24, .75, .8), grime(r, .14, (.03, .12, .4)), streaks(r, .5, .6))),
    block=(rock(scan, "rock_face_03", turn=1, grey=.8), 1, lambda r: (quiet(r, .6, .45), bands(r, .07, .25, .5), facets(r, .5, .045, .08, (80, 86, 7, 14, -52), .0025, .4), lichen(r, .035, .55, .45), grime(r, .11), crystals(r, True, .4))),
    skin=(rock(scan, "dry_riverbed_rock", res="8k", cut=(SKIN, .345, .38), turn=1, grey=.8), 1, lambda r: (bands(r, .03, .4, .5), crystals(r))),
), True)

kind("slate", "slate, shale and schist", ["slate", "shale", "schist", "phyllit", "mudstone", "siltstone", "claystone", "argillit", "pelit", "mica schist", "mudrock"], (.185, .182, .18), .8, dict(
    wall=(rock(scan, "marble_cliff_01", turn=1, grey=.85), 1.5, lambda r: over(r, rock(flattened, "rock_face_01", 1.7, (.0, .5), grey=.85), .3, .5)),
    other=(rock(scan, "marble_cliff_06", turn=1, grey=.85), None, lambda r: over(r, rock(flattened, "rock_face_01", 1.7, (.0, .5), grey=.85), .3, .5)),
    block=(rock(flattened, "rock_face_01", 1.6, (-1.75, .4), grey=.5), 1, plain),
    skin=(rock(scan, "quarry_wall_02", res="8k", cut=(SKIN, .3, .3), grey=.5), 1, lambda r: beds(r, .03, .003, slot=.05, fine=.08, tint=.05)),
))

kind("turbidite", "sandstone and slate by turns (flysch)", ["turbidit", "flysch", "macigno", "sandstone and shale", "sandstone and mudstone", "sandstone and siltstone", "sandstone-shale", "alternating sandstone", "marl and sandstone"], (.300, .270, .228), .92, dict(
    wall=(rock(scan, "marble_cliff_03", grey=.7), 1.6, lambda r: (quiet(r, .55, .6), turbidite(r, .95, .30))),
    other=(rock(scan, "marble_cliff_05", turn=1, grey=.7), None, lambda r: (quiet(r, .5, .6), turbidite(r, 1.15, .32))),
    block=(rock(scan, "rock_face_03", grey=.6), 1, lambda r: (quiet(r, .55, .45), facets(r, .55, .045, .06, (88, 92, 2, -3, 62), .002, .35), grime(r, .12), r.dye(r.col * c(1.22, .86, .50), step(.5, 1.8, r.s.noise(.5, .02, 1.1)) * .45))),
    skin=(rock(scan, "sandstone_cracks", res="8k", cut=(SKIN, .3, .3), grey=.7), 1, crystals),
))

kind("conglomerate", "conglomerate and breccia", ["conglomerat", "breccia", "fanglomerat", "puddingstone", "till", "diamict", "agglomerat", "gravel", "alluvial", "nagelfluh"], (.36, .28, .20), .92, dict(
    wall=(rock(scan, "ganges_river_pebbles", grey=.4), 3.4, lambda r: (matrix(r, .62, rock(scan, "rocks_ground_09", even=.8, grey=.3)), over(r, rock(scan, "marble_cliff_03", grey=.6), 1.0, .3))),
    other=(rock(scan, "ganges_river_pebbles", turn=1, grey=.4), None, lambda r: (matrix(r, .55, rock(scan, "rocks_ground_09", turn=1, even=.8, grey=.3)), over(r, rock(scan, "marble_cliff_06", grey=.6), 1.0, .3))),
    block=(rock(scan, "ganges_river_pebbles", grey=.3), 1, lambda r: matrix(r, .5, rock(scan, "rock_01", grey=.2))),
    skin=(rock(scan, "ganges_river_pebbles", res="8k", cut=(SKIN, .3, .3), grey=.3), 1, lambda r: matrix(r, .42, rock(scan, "rock_01", res="8k", cut=(SKIN, .3, .3)))),
), True)

kind("tuff", "tuff and volcanic ash", ["tuff", "ignimbrit", "pyroclastic", "ash", "pumice", "volcaniclastic", "tephra", "rhyolit"], (.44, .37, .285), .95, dict(
    wall=(rock(scan, "rock_face", grey=.4), 3.4, lambda r: (over(r, rock(flattened, "coastal_cliff_01", 6.5, (5, .8), res="8k", grey=.5), .7, .25), clasts(r, .5, .08, .5))),
    other=(rock(scan, "rock_face", turn=2, grey=.4), None, lambda r: (over(r, rock(flattened, "coastal_cliff_02", 5.4, (10.5, 1.2), res="8k", grey=.5), .7, .25), clasts(r, .5, .08, .5))),
    block=(rock(scan, "rock_04", grey=.4), 1, lambda r: clasts(r, .09, .014, .5)),
    skin=(rock(scan, "rock_05", res="8k", cut=(SKIN, .02, .55), grey=.4), 1, lambda r: clasts(r, .03, .0045, .5)),
))

kind("chalk", "chalk", ["chalk", "diatomit"], (.70, .68, .62), .97, dict(
    wall=(rock(scan, "marble_cliff_06", grey=.7, plain=.5), 1.4, lambda r: (beds(r, 1.1, .16, slot=.03, fine=.0, tint=.05), flints(r, 3.5))),
    other=(rock(scan, "marble_cliff_03", grey=.8, plain=.6), None, lambda r: (quiet(r, .7, .5), beds(r, 1.1, .16, slot=.03, fine=.0, tint=.05), flints(r, 3.5))),
    block=(rock(scan, "marble_cliff_06", cut=(2.3, .55, .45), grey=.7, plain=.5), 1, lambda r: over(r, rock(scan, "worn_rock_natural_01", grey=.5), .5, .5)),
    skin=(rock(scan, "marble_rock_02", res="8k", cut=(SKIN, .1, .55), grey=.6), 1, lambda r: over(r, rock(scan, "sandstone_cracks", res="8k", cut=(SKIN, .3, .3), grey=.8), 1.0, .5)),
))


SECOND = dict(other="wall", again="block", bare="skin")  # a size may have two squares, laid by turns, so that nothing in it comes round in a row


def grow(name: str, size: str) -> Rock:
    source, scale, touch = KINDS[name]["sizes"][size]
    got = source()
    if scale is None:  # as wide as the one it takes turns with
        first, by, _ = KINDS[name]["sizes"][SECOND[size]]
        scale = first()[4]["metres"] * by / got[4]["metres"]
    r = Rock(got, scale, sum(map(ord, name + size)) * 7, source.name)
    r.shallow(r.metres * .02)
    touch(r)
    if size in ("skin", "bare", "block", "again"):
        nowhere(r, 1.2 if size in ("skin", "bare") else 2.0)
    r.col = np.clip(r.col, .03, 3.9)
    return r


def pack(s: Slab, h, col, usual, tilt=None, even=.75, plain=0., stain=None, span=None):
    """Shares of the usual colour, tilts and height, as eight-bit pictures of 1024 pixels. What is as broad as the tile itself is taken out (`even`
    is how much of it), or it would show how the tile repeats. So would any stain an
    eye can find again, a tenth of it wide: they too are taken out (`plain`), and `stain`, a list, is told how far the colour wanders one way and the
    other (its logarithm), for the viewer to lay over a wall as a pattern that never comes round. `span` is the lowest and highest it is written between, where another has settled that."""
    small = lambda a: a.reshape(1024, s.n // 1024, 1024, s.n // 1024, *a.shape[2:]).mean((1, 3))
    lg = np.log(small(col) / usual)
    broad = np.stack([s.blur(np.log(col[..., k] / usual[k]), s.size / 7) for k in range(3)], -1)
    lg -= even * small(broad)
    spot = np.stack([gaussian_filter(lg[..., k], 1024 / 34, mode="wrap") for k in range(3)], -1)
    lg -= plain * spot
    way = np.linalg.svd((spot - spot.mean((0, 1))).reshape(-1, 3)[::97], full_matrices=False)[2][0]
    if stain is not None:
        stain[:] = [round(float(q), 3) for q in way * np.sign(way.sum() or 1) * np.linalg.norm(spot.std((0, 1)))]
    share = np.exp(lg)
    share /= share.mean((0, 1))
    broad = .6 * s.blur(h, s.size / 5)
    h = h - broad
    h = h - np.median(h)
    gx, gy = (small(g) for g in (s.slope(h) if tilt is None else [t - b for t, b in zip(tilt, s.slope(broad))]))
    lo, hi = span or np.quantile(h, (.0005, .9995))
    byte = lambda a: (np.clip(a, 0, 1) * 255 + .5).astype(np.uint8)
    three = np.concatenate([byte(.5 + gx / (2 * STEEP)), byte(.5 + gy / (2 * STEEP)), byte((small(h) - lo) / (hi - lo))])
    return byte(np.sqrt(share) / 2), three, round(float(hi - lo), 4), round(float(-lo / (hi - lo)), 4)


PLAIN = .8  # so much of a square's stains is left to the viewer
STEEP = 2.0  # the slope that the full swing of a tilt stands for
OUT = Path(__file__).resolve().parents[2] / "photocopy" / "library" / "stone"


def bake(name: str):
    """Writes a kind's six pictures and gives its entry for stone.json."""
    from PIL import Image
    k, sizes, stains = KINDS[name], [], []
    for size in k["sizes"]:
        r = grow(name, size)
        stains.append([])
        z = sizes[-1] if size in SECOND else None
        span = z and (-z["level"] * z["depth"], (1 - z["level"]) * z["depth"])
        colour, relief, depth, level = pack(r.s, r.h, r.col * c(*k["colour"]), k["colour"], r.tilt, plain=PLAIN, stain=stains[-1], span=span)
        files = dict(colour=f"{name}-{size}.webp", relief=f"{name}-{size}-relief.webp")
        Image.fromarray(colour).save(OUT / files["colour"], quality=84, method=6)
        Image.fromarray(relief).save(OUT / files["relief"], quality=84, method=6)
        if z:
            z["other"], z["of"], z["bytes"] = files, ", ".join(dict.fromkeys([z["of"], *(q for q in r.of if q not in z["of"].split(", "))])), z["bytes"] + sum((OUT / f).stat().st_size for f in files.values())
            continue
        sizes.append(dict(metres=r.metres, of=f"Poly Haven, {', '.join(r.of)}", depth=depth, level=level, files=files, bytes=sum((OUT / f).stat().st_size for f in files.values())))
        print(name, size, f"{sizes[-1]['bytes'] // 1024} KB, {depth} m deep", flush=True)
    return dict(id=name, name=k["title"], **{"for": k["of"]}, colour=[round(float(q), 3) for q in k["colour"]], rough=k["rough"], stain=stains[0], turns=k["turns"], sizes=sizes)


def picture(name: str, size: str):
    """What the baked files of it look like by the sun."""
    k = KINDS[name]
    r = grow(name, size)
    colour, relief, depth, _ = pack(r.s, r.h, r.col * c(*k["colour"]), k["colour"], r.tilt, plain=PLAIN)
    gx, gy, z = relief.reshape(3, 1024, 1024).astype(F) / 255
    s = Slab(1024, r.metres, 1)
    return lit(s, z * depth, (colour.astype(F) / 127.5) ** 2 * c(*k["colour"]), exposure=.75, tilt=((gx - .5) * 2 * STEEP, (gy - .5) * 2 * STEEP))


if __name__ == "__main__":
    args = sys.argv[1:]
    if "--look" in args:
        from PIL import Image
        i = args.index("--look")
        look = Path(args[i + 1])
        del args[i:i + 2]
        for name in args or KINDS:
            for size in KINDS[name]["sizes"]:
                Image.fromarray(picture(name, size)).save(look / f"{name}-{size}.jpg", quality=92)
    else:
        import json
        OUT.mkdir(parents=True, exist_ok=True)
        from multiprocessing import Pool
        names = args or list(KINDS)
        with Pool(min(3, len(names))) as pool:
            new = dict(zip(names, pool.map(bake, names, chunksize=1)))
        file = OUT / "stone.json"
        old = {e["id"]: e for e in json.loads(file.read_text())["kinds"]} if file.exists() else {}
        old.update(new)
        file.write_text(json.dumps(dict(steep=STEEP, licence="CC0 1.0", kinds=[old[k] for k in KINDS if k in old]), indent=1) + "\n")
        named = {f for e in old.values() for z in e["sizes"] for f in [*z["files"].values(), *z.get("other", {}).values()]}
        for f in OUT.glob("*.webp"):
            if f.name not in named:
                f.unlink()
