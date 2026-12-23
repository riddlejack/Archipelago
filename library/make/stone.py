"""The rock library: how each kind of rock breaks, is layered and weathers, at three sizes.

    python library/make/stone.py granite basalt      bake these
    python library/make/stone.py                     bake all of them
    python library/make/stone.py granite --look DIR  only pictures to judge it by

`wall`, some metres of cliff, and `block`, a metre or two of it, are scans of real ones (SCANS, stone_scan.py): nothing grown from numbers breaks as
stone does. `skin` is sixty centimetres, a pixel half a millimetre: crystals, grains, pits, lichen, all grown here. A kind without scans has a
`face` instead, six metres grown here too; `--look` shows it for all of them."""

from __future__ import annotations

import sys
from pathlib import Path

import numpy as np

sys.path.insert(0, str(Path(__file__).parent))
from stone_kit import F, Slab, lit, mix, step  # noqa: E402
from stone_scan import scan  # noqa: E402

FACE, SKIN = 6.0, .6
c = lambda *q: np.array(q, F)

KINDS: dict = {}


def kind(name, title, of, colour, rough=.9, turns=False):
    """`of` lists what a geological map calls it, `turns` whether it looks the same whichever way up it is laid."""
    def keep(f):
        KINDS[name] = dict(title=title, of=of, colour=colour, rough=rough, turns=turns, make=f)
        return f
    return keep


# ------------------------------------------------------------------------------------------------------ what they share

def lichens(s: Slab, h, col, kinds, where=None):
    """Lichen on what stands out and gets light. `kinds`: colour, radius, metres between them, share, how thick, how it grows."""
    for tint, radius, each, share, thick, look in kinds:
        t, who = s.discs(each, radius, share, .55, .3, where)
        on = step(0, .06, t)
        n = s.noise(radius * .5, s.px * 2, 1.4)
        if look == "rim":     # grey middle, pale edge, black fruit dots
            _, dots = s.pits(max(radius * .13, s.px * 5), max(radius * .035, s.px * 1.6), .3, .3, .75)
            q = mix(np.array(tint, F), np.array(tint, F) * 1.5, step(.22, .05, t))
            q = mix(q, c(.03, .03, .03), dots * step(.2, .4, t) * .9)
        elif look == "leaf":  # lobes at the edge, worn out in the middle
            q = np.array(tint, F) * (1 + .22 * n[..., None])
            on = on * (1 - step(.55, .8, t + .12 * n) * .8)
        else:                 # a thin crust that breaks up into specks
            m = s.noise(radius * .55, radius * .06, 1.2)
            q = np.array(tint, F) * (1 + .12 * m[..., None])
            on = on * step(-.05, .12, m * .5 + 2.4 * t - .45)
        q = q * s.each(who, .8, 1.2)[..., None]
        col = mix(col, q, on)
        h = h + on * thick * (.7 + .3 * n)
    return h, col


GREY, PALE, ORANGE, YELLOW, BLACK, GREEN = (.30, .31, .27), (.46, .47, .42), (.44, .16, .03), (.36, .31, .08), (.045, .044, .042), (.22, .24, .13)


def grime(s: Slab, h, col, reach, much, tint=(.35, .3, .25)):
    """Dust and damp stay in the hollows."""
    q = np.clip(s.hollow(h, reach) * 3.5, 0, 1)
    return mix(col, col * np.array(tint, F), q * much)


def cracked(near, wide):
    """How deep in a crack `wide` metres across a point lies, 0 to 1."""
    return 1 - step(0, 1, near / np.maximum(wide, 1e-6))


# ---------------------------------------------------------------------------------------------------------------- granite

@kind("granite", "granite and its kin", ["granit", "granodiorit", "tonalit", "monzonit", "quartz diorit", "syenit", "plutonic", "intrusive", "diorit", "batholith", "leucogranit", "aplit", "pegmatit", "gabbro"], (.36, .33, .29), .88, True)
def granite(s: Slab, size: str):
    n = s.noise
    if size == "face":
        # sheets that split off along the face, few long joints, and little else for metres
        h = .035 * n(4, .5, .7)
        a, off = s.scabs(3.4, .06, .34, .06, .008, .85)
        b, off2 = s.scabs(1.5, .05, .20, .018, .004, .85)
        h += a + b + .004 * n(.8, .05, .8)
        who, near, age = s.cuts(2.6, [88, 12, 58, -40], .5, .05, .02)
        w = .004 + .018 * (1 - age) * step(-.8, 1, n(1.2, .1))
        k = cracked(near, w)
        h += s.each(who) * .035 * step(0, .05, near) - .10 * k - .015 * cracked(near, .06)
        fresh = s.crumble(.6, .07, .09, .8)
        h += np.where(off > .5, fresh * .45, 0) * off
        h += .0010 * n(.03, .008, 1.2)
        col = np.ones((*h.shape, 3), F) * c(.36, .33, .29)
        col = mix(col, c(.42, .35, .26), step(-.4, 1.2, n(2.5, .1, .9)) * .6)
        col = mix(col, c(.47, .44, .40), np.maximum(off * .4, off2 * .5))
        col *= (1 + .10 * n(.02, .01, 1.5) + .06 * n(.3, .03, 1.1))[..., None]
        _, dark = s.pits(.09, .010, .4, .3, .5)
        col = mix(col, c(.08, .075, .07), dark * .5)
        # water that has run down from the cracks, and the black that grows in it
        run = step(.3, 1.5, n(1.6, .04, .9, 6, 90) + .4 * n(.5, .02, 1.2))
        col = mix(col, c(.10, .095, .09), run * .6)
        col = mix(col, c(.36, .22, .11), cracked(near, .05 + .05 * step(0, 1, n(.6, .05))) * .45)
        col = mix(col, c(.05, .045, .04), k * .8)
        h, col = lichens(s, h, col, [(GREY, .05, .34, .5, .001, "crust"), (BLACK, .024, .30, .35, 0, "crust")], step(-.2, .8, n(1.6, .2)))
        return h, grime(s, h, col, .05, .4)
    # crystals: feldspar in blocks, quartz filling between them like grey glass, black mica in flakes
    x, y = s.warp(.01, .0004, .001)
    pts = s.seeds(.0062)
    d, i = s.near(pts, 2, (x, y))
    sort = s.rng.random(len(pts))[i[..., 0]]
    gap = d[..., 1] - d[..., 0]
    shade = s.each(i[..., 0].astype(np.int32), -1, 1)
    feld, pink, quartz = sort < .46, (sort >= .46) & (sort < .66), (sort >= .66) & (sort < .93)
    mica = sort >= .93
    big = s.seeds(.04)
    D, I = s.near(big, 1, s.warp(.02, .0012, .002), 1.6)
    lath = step(0, .0015, .0085 * (.5 + s.rng.random(len(big)))[I[..., 0]].astype(F) - D[..., 0]) * (s.rng.random(len(big)) < .4)[I[..., 0]]
    p2 = s.seeds(.0042)
    d2, i2 = s.near(p2, 1, s.warp(.004, .0006, .001))
    flake = step(0, .0004, .0013 * (.6 + .8 * s.rng.random(len(p2)))[i2[..., 0]].astype(F) - d2[..., 0]) * (s.rng.random(len(p2)) < .22)[i2[..., 0]]
    col = np.zeros((*x.shape, 3), F)
    for m, q in ((feld, (.52, .49, .44)), (pink, (.47, .38, .30)), (quartz, (.27, .26, .245)), (mica, (.055, .05, .045))):
        col[m] = q
    col *= (1 + .16 * shade)[..., None]
    col = mix(col, c(.56, .52, .46) * 1.0, lath)
    col = mix(col, c(.045, .042, .04), flake * .92)
    col *= (1 + .05 * n(.002, 0, 1.6))[..., None]
    # crystals stand proud or have dropped out, on a face that is itself rough
    h = .0045 * n(.18, .01, .9) + .0003 * n(.012, .001, 1.2)
    grain = np.where(quartz, .0002, np.where(mica, -.0004, 0)) + .00016 * shade
    h += (s.blur(grain.astype(F), .0004) - .00022 * step(.0006, 0, gap)) * (1 - lath) + .00025 * lath - .0003 * flake
    h += .10 * s.broken(.016, .14) + .25 * s.broken(.06, .07)
    a, off = s.scabs(.13, .003, .26, .0032, .0006, 1.1)
    h += a
    col = mix(col, col * c(1.12, 1.1, 1.08), off)
    skin = 1 - off
    col = mix(col, col * c(.86, .76, .62), skin * step(-.6, 1.2, n(.15, .004, 1.1)) * .75)   # rust from the mica
    who, near, _ = s.cuts(.45, [80, 10, 40], .4, .008, .002)
    k = cracked(near, .0016 * step(-.4, .8, n(.12, .01)))
    h -= .004 * k
    col = mix(col, c(.05, .045, .04), k * .85)
    h, col = lichens(s, h, col, [(GREY, .018, .10, .38, .0004, "rim"), (GREEN, .014, .13, .3, .0005, "crust"), (BLACK, .006, .05, .3, .0001, "crust"), (ORANGE, .008, .20, .35, .0006, "leaf")], skin * step(-.5, .6, n(.2, .03)))
    return h, grime(s, h, col, .0025, .55)


# ------------------------------------------------------------------------------------------------------ soft, pale limestone

@kind("limestone", "soft pale limestone and marl", ["limestone", "calcarenit", "marl", "coquina", "grainstone", "packstone", "wackestone", "bioclastic", "carbonate", "travertin", "calcareous"], (.45, .33, .19), .93)
def limestone(s: Slab, size: str):
    n = s.noise
    if size == "face":
        bed, near, up, thick = s.beds(.34, .7, .05)
        hard = s.each(bed, -1, 1)
        # soft beds wash out, hard ones stay as ledges with a sharp brow
        out = s.blur(hard, .02, .035) * .055
        h = out + .030 * n(2.6, .2, .8) + .012 * n(.5, .03, 1.0)
        fine = s.ring(s.y + .012 * n(1.5, .1), .5, .012, 1.35)
        h += .007 * fine * step(-1, 1, n(1.2, .2) + hard)
        a, off = s.scabs(1.1, .02, .30, .045, .012, 1.0)
        h += a + off * .5 * s.crumble(.34, .04, .14, .85)
        who, jn, _ = s.joints(bed, thick, 2.6, .6, .05)
        k = cracked(jn, .012 * step(-.2, .9, n(.8, .06)))
        h -= .05 * k
        slot = cracked(near, .016 * step(-.5, .7, n(.9, .05, 1.0, 3)))
        h -= .05 * slot
        p, hole = s.pits(.16, .032, .6, .8, .5, 1.8, where=step(-.2, .9, n(1.2, .1) - hard * .6))
        q, hole2 = s.pits(.05, .009, .5, .8, .6, 1.3, where=step(-.3, .8, n(.7, .05)))
        h += p + q + .0020 * n(.06, .01, 1.2)
        col = np.ones((*h.shape, 3), F) * c(.46, .34, .20)
        col *= (1 + .16 * s.blur(hard, .01, .02) + .09 * fine)[..., None]
        col = mix(col, c(.52, .42, .28), step(.2, 1, s.blur(hard, .02, .02)) * .5)
        col = mix(col, c(.42, .24, .09), step(.1, 1.6, n(1.4, .04, 1.0, 2.5)) * .55)
        col = mix(col, c(.54, .42, .26), off * .5)
        run = step(.5, 1.8, n(1.2, .03, 1.0, 5, 90))
        col = mix(col, c(.17, .14, .11), run * .55 * (1 - off * .6))
        col = mix(col, c(.12, .08, .045), np.maximum.reduce([k, slot * .8, hole * .55]) * .8)
        col *= (1 + .06 * n(.03, .012, 1.4))[..., None]
        return h, grime(s, h, col, .06, .5, (.55, .46, .38))
    # grit of shells and sand grains in lime, crumbling, bored by worms and salt
    h = .006 * n(.22, .012, .95)
    fine = s.ring(s.y + .004 * n(.2, .01), .12, .003, 1.3)
    h += .0022 * fine * step(-1, 1, n(.2, .03))
    a, off = s.scabs(.16, .002, .34, .006, .0010, 1.15, 1.6)
    b, off2 = s.scabs(.05, .0015, .25, .0018, .0005, 1.2)
    h += a + b
    pts = s.seeds(.0021)
    d, i = s.near(pts, 1)
    shade = s.each(i[..., 0].astype(np.int32), -1, 1)
    r = (.0007 + .0007 * s.rng.random(len(pts)))[i[..., 0]].astype(F)
    grain = np.sqrt(np.clip(1 - (d[..., 0] / r) ** 2, 0, 1))
    h += grain * r * .4 * step(-.8, .6, n(.05, .004))
    p, hole = s.pits(.022, .0045, .7, 1.1, .5, 1.3, where=step(-.4, .9, n(.15, .02)))
    q, hole2 = s.pits(.0075, .0014, .5, 1.2, .5)
    h += p + q
    # bits of shell: thin pale crescents
    sp = s.seeds(.028)
    D, I = s.near(sp, 1)
    j = I[..., 0]
    half = s.size / 2
    dx, dy = (s.x - sp[j, 0] + half) % s.size - half, (s.y - sp[j, 1] + half) % s.size - half
    t = (s.rng.uniform(0, 6.28, len(sp)))[j]
    u, v = dx * np.cos(t) + dy * np.sin(t), -dx * np.sin(t) + dy * np.cos(t)
    R = (.003 + .006 * s.rng.random(len(sp)))[j]
    shell = step(.0007, .0003, np.abs(np.hypot(u, v + R * .6) - R)) * step(0, .001, v + R * .25) * (s.rng.random(len(sp)) < .5)[j]
    h += .0009 * shell
    col = np.ones((*h.shape, 3), F) * c(.46, .34, .20)
    col *= (1 + .10 * fine + .14 * shade * grain + .05 * n(.004, 0, 1.5))[..., None]
    col = mix(col, c(.42, .25, .10), step(0, 1.6, n(.18, .004, 1.1, 1.8)) * .5)
    col = mix(col, c(.56, .45, .30), np.maximum(off, off2 * .6) * .5)
    col = mix(col, c(.66, .60, .48), shell * .8)
    col = mix(col, c(.20, .13, .07), np.maximum(hole * .6, hole2 * .45))
    h, col = lichens(s, h, col, [(BLACK, .009, .05, .35, .0001, "crust"), (GREY, .016, .15, .3, .0004, "crust")], (1 - off) * step(0, .9, n(.2, .03)))
    return h, grime(s, h, col, .004, .55, (.5, .42, .34))


# ------------------------------------------------------------------------------------------------------ hard, grey limestone

@kind("karst", "hard grey limestone and dolomite", ["dolomit", "dolostone", "dachstein", "dachstein limestone", "reef", "micrit", "marble", "massive limestone", "platform carbonate", "jurassic limestone", "triassic limestone", "cretaceous limestone", "devonian limestone", "carboniferous limestone", "mississippian limestone"], (.42, .41, .385), .8)
def karst(s: Slab, size: str):
    n = s.noise
    if size == "face":
        h = .06 * n(3.4, .3, .8)
        who, near, age = s.cuts(.85, [4, 86, 100, 62, -48], .6, .05, .015)
        h += s.each(who) * .05 + s.lean(who, .05)
        h = s.blur(h, .008)
        w = .004 + .022 * (1 - age) * step(-.6, 1, n(.9, .08))
        k = cracked(near, w)
        h += .8 * s.crumble(.55, .05, .11, .82) * step(-.6, .9, n(1.5, .1))
        # rain cuts gutters down the face, sharp between, round within
        g = s.ring(s.x + .05 * n(1.2, .06, .9), .22, .03, 1.1)
        rill = np.abs(g) * step(-.1, 1.2, n(1.8, .2, .8, 1.6, 90))
        h -= .030 * (1 - np.minimum(rill, 1)) * step(-.1, 1.2, n(1.8, .2, .8, 1.6, 90))
        h = s.worn(h, .02, .5)
        h -= .07 * k + .015 * cracked(near, .05)
        p, hole = s.pits(.20, .022, .7, .9, .35, where=step(0, 1, n(.9, .08)))
        h += p + .0011 * n(.05, .008, 1.2)
        col = np.ones((*h.shape, 3), F) * c(.43, .42, .39)
        col *= (1 + .07 * s.each(who) + .07 * n(.5, .02, 1.2) + .04 * n(.02, 0, 1.5))[..., None]
        run = step(.1, 1.5, n(1.1, .03, 1.0, 7, 90) + .3 * n(.3, .02, 1.2))
        col = mix(col, c(.13, .135, .135), run * .7)
        col = mix(col, c(.50, .36, .21), step(.7, 1.9, n(1.5, .04, 1.0, 3, 90)) * .75)
        col = mix(col, c(.38, .25, .14), cracked(near, .035) * step(-.2, 1, n(.7, .06)) * .5)
        col = mix(col, c(.05, .045, .04), np.maximum(k, hole * .7) * .8)
        h, col = lichens(s, h, col, [(BLACK, .024, .26, .4, 0, "crust"), (PALE, .035, .22, .5, .0008, "crust")], step(-.2, .8, n(1, .1)))
        return h, grime(s, h, col, .05, .45, (.45, .42, .38))
    # so fine that no grain shows: solution pits with sharp rims, calcite veins, a grey bloom
    h = .007 * n(.25, .02, .85) + .0006 * n(.03, .002, 1.1)
    p, hole = s.pits(.024, .0072, .5, .55, .75, where=step(-.5, .8, n(.16, .02)))
    h += s.blur(p, .0005)
    q, hole2 = s.pits(.007, .0016, .5, .9, .55, where=step(-.2, .9, n(.1, .01)))
    h += q
    h += .20 * s.crumble(.09, .008, .16, .8) * step(-.2, .9, n(.2, .02))
    who, near, _ = s.cuts(.16, [70, 20, -35, 5], .5, .008, .001)
    v = cracked(near, .0024 * step(-.1, .7, s.each(who, -1, 1) + .3 * n(.06, .005)))
    who2, near2, _ = s.cuts(.22, [85, -10, 40], .5, .007, .001)
    k = cracked(near2, .0013 * step(-.4, .8, n(.1, .01)))
    h += .0008 * v - .0045 * k + .00009 * n(.0018, 0, 1.6)
    col = np.ones((*h.shape, 3), F) * c(.43, .42, .395)
    col *= (1 + .10 * n(.09, .002, 1.3) + .05 * n(.002, 0, 1.6))[..., None]
    col = mix(col, c(.50, .43, .33), step(.2, 1.6, n(.2, .01, 1.0)) * .5)
    col = mix(col, c(.74, .72, .67), v * .75)
    col = mix(col, c(.11, .10, .09), np.maximum.reduce([k, hole2 * .75, hole * step(-.3, .9, n(.08, .005)) * .45]) * .85)
    h, col = lichens(s, h, col, [(PALE, .022, .09, .5, .0003, "rim"), (BLACK, .007, .045, .4, .0001, "crust"), (ORANGE, .011, .13, .4, .0007, "leaf"), (GREY, .013, .07, .4, .0004, "crust")], step(-.5, .5, n(.2, .03)))
    return h, grime(s, h, col, .003, .5, (.42, .38, .32))


# -------------------------------------------------------------------------------------------------------------- sandstone

@kind("sandstone", "sandstone", ["sandstone", "arenit", "arkos", "quartzit", "greywacke", "graywacke", "molasse", "flysch", "clastic", "siliciclastic", "red beds", "eolian", "sedimentary"], (.42, .27, .16), .94)
def sandstone(s: Slab, size: str):
    n = s.noise
    if size == "face":
        bed, near, up, thick = s.beds(.62, .95, .05)
        who, jn, along = s.joints(bed, thick, 3.4, .8, .09)
        gone = step(-.25, .45, n(1.6, .1, 1.0))  # a joint opens in some places and is closed in others
        h = s.each(bed) * .07 + (s.each(who) * .05 + s.lean(who, .035)) * gone + .035 * n(2.5, .1, .9)
        h = s.blur(h, .008) + .5 * s.crumble(.5, .05, .10, .8, flat=1.5) * step(-.4, 1, n(1.5, .1))
        # dunes lie in it: thin laminae that lean one way in one bed and the other in the next
        dip = s.each(bed, -.42, .42)
        lam = s.ring(s.y - dip * s.x * 1.0 + .10 * dip * np.sin(2 * np.pi * s.x / s.size) + .010 * n(.8, .05), .35, .012, 1.4)
        soft = step(-1.1, .8, n(1.4, .1, .9, 2.5))
        h += .0085 * lam * soft
        edge = np.minimum(near, jn)
        h -= .03 * (1 - step(0, 1, edge / .07)) ** 2 * gone
        a, off = s.scabs(1.5, .02, .30, .06, .01, 1.0, 1.7)
        h += a + off * .6 * s.crumble(.4, .04, .12, .85, flat=1.6)
        w = .024 * step(-.3, 1.2, n(1.1, .05, 1.1, 2))
        k = np.maximum(cracked(near, w * 1.2), cracked(jn, w * gone))
        h -= .07 * k
        p, hole = s.pits(.13, .04, .5, .9, .8, 1.2, where=step(.7, 1.4, n(1.6, .1)))
        h += s.blur(p, .004) + .0014 * n(.04, .009, 1.2)
        col = np.ones((*h.shape, 3), F) * c(.43, .27, .155)
        col *= (1 + .12 * s.each(bed) + .06 * s.each(who) + .13 * lam)[..., None]
        col = mix(col, c(.50, .37, .24), step(0, 1, s.each(bed) + .3 * n(1, .1)) * .5)
        col = mix(col, c(.52, .35, .21), off * .5)
        run = step(.4, 1.7, n(.9, .02, 1.0, 8, 90))
        col = mix(col, c(.13, .085, .065), run * .6 * (1 - .7 * off))
        col = mix(col, c(.09, .055, .035), np.maximum(k, hole * .4) * .75)
        col *= (1 + .05 * n(.02, 0, 1.5))[..., None]
        return h, grime(s, h, col, .05, .45, (.5, .4, .33))
    # sand grains a third of a millimetre across, in laminae that stand out as thin ribs
    b = s.y + .006 * n(.3, .02) - .16 * np.sin(2 * np.pi * s.x / s.size) * .1
    lam, thin = s.ring(b, .06, .0035, 1.35), s.ring(b, .02, .0012, 1.3)
    h = .005 * n(.25, .015, .9) + (.0019 * lam + .0005 * thin) * step(-1.2, .5, n(.22, .02, .9, 2))
    a, off = s.scabs(.15, .002, .30, .0042, .0008, 1.1, 2.4)
    h += a
    sand = n(.0016, 0, 1.9)
    h += .00022 * sand + .0004 * n(.007, .001, 1.4)
    p, hole = s.pits(.014, .0022, .6, 1.0, .35, where=step(0, 1, n(.12, .02)))
    h += p
    pts = s.seeds(.0012)
    _, i = s.near(pts, 1)
    grain = s.rng.random(len(pts))[i[..., 0]].astype(F)
    col = np.ones((*h.shape, 3), F) * c(.43, .275, .16)
    col *= (1 + .15 * lam + .07 * thin)[..., None]
    col *= (1 + .30 * (grain - .5))[..., None]
    col = mix(col, c(.62, .55, .45), (grain > .93) * .6)
    col = mix(col, c(.12, .08, .06), (grain < .035) * .7)
    col = mix(col, c(.40, .17, .07), step(.2, 1.7, n(.2, .004, 1.1, 3)) * .6)
    col = mix(col, c(.52, .37, .24), off * .45)
    who, near, _ = s.cuts(.5, [86, 3], .4, .006, .001)
    k = cracked(near, .0015 * step(-.3, .8, n(.12, .01)))
    h -= .004 * k
    col = mix(col, c(.08, .05, .035), np.maximum(k, hole * .6) * .8)
    h, col = lichens(s, h, col, [(BLACK, .008, .035, .4, .0001, "crust"), (GREY, .017, .13, .35, .0004, "crust"), (ORANGE, .012, .22, .4, .0008, "leaf")], (1 - off) * step(.1, .9, n(.2, .03)))
    return h, grime(s, h, col, .003, .5, (.5, .4, .32))


# ----------------------------------------------------------------------------------------------------------------- basalt

@kind("basalt", "basalt and other dark lava", ["basalt", "mafic", "lava", "andesit", "volcanic", "dolerit", "diabase", "trachy", "phonolit", "dacit", "tholeiit", "flood basalt", "rhyolit", "scoria"], (.115, .108, .10), .86, True)
def basalt(s: Slab, size: str):
    n = s.noise
    if size == "face":
        who, near, age = s.cuts(.62, [90, 82, 98, 2, 170, 60], .7, .035, .015, .12)
        h = s.each(who) * .06 + s.lean(who, .15) + .03 * n(2.2, .2, .8)
        h = s.blur(h, .005) + .9 * s.crumble(.28, .03, .13, .85)
        w = .003 + .020 * (1 - age) * step(-.4, 1.2, n(.8, .05))
        k = cracked(near, w)
        h -= .09 * k + .012 * cracked(near, .04)
        p, hole = s.pits(.05, .006, .5, .9, .5, where=step(-.1, 1, n(.8, .08)))
        h += p + .0010 * n(.04, .008, 1.2)
        col = np.ones((*h.shape, 3), F) * c(.115, .108, .10)
        col *= (1 + .16 * s.each(who) + .10 * n(.4, .02, 1.2) + .06 * n(.015, 0, 1.5))[..., None]
        col = mix(col, c(.20, .115, .06), step(.2, 1.7, n(1.1, .02, 1.1) + .5 * cracked(near, .06)) * .65)
        col = mix(col, c(.21, .20, .185), step(.6, 1.8, n(.9, .02, 1.2)) * .55)
        col = mix(col, c(.02, .018, .017), np.maximum(k, hole * .6) * .8)
        h, col = lichens(s, h, col, [(GREY, .04, .20, .5, .001, "crust"), (GREEN, .03, .25, .35, .001, "crust")], step(0, .9, n(1.1, .1)))
        return h, grime(s, h, col, .04, .5, (.5, .42, .35))
    h = .005 * n(.2, .012, .95) + .45 * s.crumble(.10, .010, .15, .8) * step(-1, .5, n(.2, .02))
    h += .00016 * n(.004, .0006, 1.6)
    p, hole = s.pits(.012, .0020, .75, 1.3, .55, 1.15, where=step(-.7, .9, n(.13, .015)))
    q, hole2 = s.pits(.0045, .0007, .4, 1.3, .5)
    h += p + q
    pts = s.seeds(.0045)
    d, i = s.near(pts, 1, s.warp(.003, .0004, .0008), 1.3)
    big = s.rng.random(len(pts))[i[..., 0]]
    crystal = step(0, .0003, .0010 - d[..., 0])
    col = np.ones((*h.shape, 3), F) * c(.115, .108, .10)
    col *= (1 + .16 * n(.05, .002, 1.3) + .13 * n(.0016, 0, 1.8))[..., None]
    col = mix(col, c(.42, .41, .38), crystal * (big > .9) * .6)      # feldspar
    col = mix(col, c(.17, .18, .055), crystal * (big < .09) * .8)    # olivine
    col = mix(col, c(.22, .12, .055), step(.3, 1.7, n(.12, .003, 1.2)) * .6)
    col = mix(col, c(.028, .025, .022), np.maximum(hole * .75, hole2 * .6))
    who, near, _ = s.cuts(.22, [84, 8, 50], .5, .007, .001)
    k = cracked(near, .0016 * step(-.3, .8, n(.1, .01)))
    h -= .005 * k
    col = mix(col, c(.02, .018, .016), k * .85)
    h, col = lichens(s, h, col, [(PALE, .020, .10, .45, .0005, "rim"), (GREEN, .013, .10, .35, .0006, "crust"), (ORANGE, .012, .16, .4, .0008, "leaf"), (GREY, .008, .05, .4, .0003, "crust")], step(-.3, .7, n(.2, .03)))
    return h, grime(s, h, col, .003, .55, (.45, .38, .32))


# ----------------------------------------------------------------------------------------------------------------- gneiss

@kind("gneiss", "gneiss and other banded rock", ["gneiss", "migmatit", "metamorphic", "amphibolit", "granulit", "mangerit", "charnockit", "anorthosit", "orthogneiss", "paragneiss", "basement"], (.31, .295, .275), .85)
def gneiss(s: Slab, size: str):
    n = s.noise
    face = size == "face"
    k_ = 1 if face else .1
    # bands folded when the rock was soft
    tilt = .22 * np.sin(2 * np.pi * s.x / s.size)
    fold = s.y + (.13 * n(2.6 * k_, .5 * k_, .5) + .6 * tilt) * k_
    band, thin = s.ring(fold, .7 * k_, .025 * k_, 1.25), s.ring(fold, .16 * k_, .008 * k_, 1.2)
    if face:
        h = .05 * n(3, .3, .8) + .012 * band
        who, near, age = s.cuts(1.3, [6, 82, 98, 35], .55, .04, .015)
        h += s.each(who) * .06 + s.lean(who, .06)
        h = s.blur(h, .007)
        a, off = s.scabs(1.6, .02, .30, .045, .008, 1.0, 2.2, 8)
        h += a + off * .7 * s.crumble(.45, .04, .12, .82, flat=2)
        w = .004 + .02 * (1 - age) * step(-.5, 1, n(1, .08))
        k = cracked(near, w)
        h -= .09 * k
        h = s.worn(h, .02, .4) + .0010 * n(.035, .008, 1.2)
        fleck = n(.03, .008, 1.3, 3)
    else:
        h = .006 * n(.22, .015, .9) + .0006 * band + .00015 * thin
        a, off = s.scabs(.15, .002, .28, .0038, .0007, 1.1, 2.4, 6)
        h += a + .10 * s.broken(.016, .14, flat=2.2) + .3 * s.broken(.07, .08, flat=1.6)
        who, near, _ = s.cuts(.4, [8, 80, 60], .4, .007, .001)
        k = cracked(near, .0015 * step(-.3, .8, n(.12, .01)))
        h -= .004 * k
        fleck = n(.004, .0006, 1.6, 2.6)
        h += .00012 * fleck
    dark = step(.1, .8, band + .35 * thin + .15 * fleck)
    pale = step(.55, 1.3, -band + .3 * thin + .1 * fleck)
    col = np.ones((*h.shape, 3), F) * c(.31, .295, .27)
    col = mix(col, c(.105, .10, .098), dark * .82)
    col = mix(col, c(.55, .51, .46), pale * .8)
    col *= (1 + .14 * thin + (.07 if face else .20) * fleck)[..., None]
    if not face:
        pts = s.seeds(.0034)
        d, i = s.near(pts, 1, s.warp(.004, .0005, .001), 2.0)
        r = s.rng.random(len(pts))[i[..., 0]].astype(F)
        col *= (1 + .5 * (r - .5))[..., None]
        col = mix(col, c(.05, .047, .045), (r < .12) * (1 - pale) * .7)
        col = mix(col, c(.60, .57, .52), (r > .94) * .6)
        h += .00015 * (r - .5)
    col = mix(col, c(.38, .24, .13), step(.5, 1.8, n(1.4 * k_, .02 * k_, 1.1)) * .5)
    if face:
        run = step(.4, 1.6, n(1.2, .03, 1.0, 6, 90))
        col = mix(col, c(.085, .08, .075), run * .55)
    col = mix(col, c(.035, .03, .028), k * .85)
    where = step(-.3, .8, n(1.4 * k_, .2 * k_))
    h, col = lichens(s, h, col, [(GREY, .045, .22, .55, .001, "crust"), (BLACK, .024, .26, .4, 0, "crust")] if face else
                     [(GREEN, .022, .10, .45, .0004, "rim"), (BLACK, .010, .06, .4, .0001, "crust"), (GREY, .017, .08, .4, .0005, "crust"), (ORANGE, .010, .20, .35, .0007, "leaf")], where)
    return h, grime(s, h, col, .05 if face else .003, .5, (.45, .4, .35))


# ------------------------------------------------------------------------------------------------------- slate, schist, shale

@kind("slate", "slate, shale and schist", ["slate", "shale", "schist", "phyllit", "mudstone", "siltstone", "claystone", "argillit", "pelit", "mica schist", "turbidit", "mudrock"], (.205, .20, .20), .8)
def slate(s: Slab, size: str):
    n = s.noise
    face = size == "face"
    k_ = 1 if face else .1
    lean = .10 * np.sin(2 * np.pi * s.x / s.size)
    at = (s.x, s.y + k_ * (.045 * n(2.6 * k_, .5 * k_, .6) + lean))
    # leaves of stone, each ending in a broken edge of its own
    h, tone, slot = np.zeros((s.n, s.n), F), np.zeros((s.n, s.n), F), np.zeros((s.n, s.n), F)
    for thick, deep, share in ((.20 * k_, .055 * k_, 1), (.065 * k_, .028 * k_, 1), (.022 * k_, .009 * k_, 1), (.008 * k_, .0025 * k_, 1)):
        if thick < s.px * 4:
            break
        bed, near, up, t = s.beds(thick, .6, thick * .2, at)
        who, jn, _ = s.joints(bed, t, 5, .7, thick * .8)
        h += deep * s.each(who) * step(0, thick * .5, jn) + deep * .5 * s.each(bed)
        w = thick * .10 * step(-.8, .8, s.each(bed, -1, 1) + .5 * n(20 * thick, thick, 1, 4))
        q = np.maximum(cracked(near, w), cracked(jn, thick * .12) * .7 * (thick > .05 * k_))
        h -= deep * .8 * q
        slot = np.maximum(slot, q * (1 if thick > .05 * k_ else .6))
        tone += .5 * s.each(who) + .3 * s.each(bed)
    h += k_ * (.04 * n(2.5 * k_, .3 * k_, .8) + .004 * n(.12 * k_, .01 * k_, 1.2, 4))
    who, near, _ = s.cuts(1.5 * k_, [84, 100, 65], .5, .05 * k_, .01 * k_)
    k = cracked(near, .016 * k_ * step(-.2, .9, n(.9 * k_, .08 * k_)))
    h -= .05 * k_ * k
    col = np.ones((s.n, s.n, 3), F) * c(.205, .20, .20)
    col *= (1 + .13 * tone + .07 * n(.4 * k_, .02 * k_, 1.3, 3))[..., None]
    col = mix(col, c(.33, .21, .12), step(.4, 1.7, n(1.1 * k_, .02 * k_, 1.1, 2.5)) * .6)
    col = mix(col, c(.30, .31, .32), step(.7, 1.7, n(.7 * k_, .02 * k_, 1.2, 3)) * .5)
    if not face:
        glint = n(.0018, 0, 1.9)
        col *= (1 + .16 * glint)[..., None]
        h += .00012 * glint
    col = mix(col, c(.035, .033, .032), np.maximum(slot * .75, k) * .85)
    h, col = lichens(s, h, col, [(GREY, .04, .24, .45, .001, "crust")] if face else [(PALE, .018, .11, .4, .0004, "rim"), (YELLOW, .012, .12, .4, .0005, "crust"), (BLACK, .008, .05, .3, .0001, "crust")], step(0, .9, n(1.3 * k_, .2 * k_)))
    return h, grime(s, h, col, .03 * k_, .4, (.45, .4, .36))


# ----------------------------------------------------------------------------------------------------------- conglomerate

@kind("conglomerate", "conglomerate and breccia", ["conglomerat", "breccia", "fanglomerat", "puddingstone", "till", "diamict", "agglomerat", "gravel", "alluvial", "nagelfluh"], (.36, .28, .20), .92, True)
def conglomerate(s: Slab, size: str):
    n = s.noise
    face = size == "face"
    k_ = 1 if face else .2
    h = k_ * (.04 * n(3 * k_, .3 * k_, .8) + .010 * n(.25 * k_, .02 * k_, 1.1))
    col = np.ones((s.n, s.n, 3), F) * c(.37, .275, .19)
    col *= (1 + .10 * n(.5 * k_, .02 * k_, 1.3) + .10 * n(.012 * k_, 0, 1.7))[..., None]
    dyes = np.array([[.42, .40, .37], [.30, .29, .28], [.52, .47, .40], [.38, .24, .15], [.20, .19, .18], [.46, .33, .22], [.58, .55, .50]], F)
    for each, r0, share in ((.42, .11, .55), (.17, .055, .8), (.075, .024, .85), (.034, .010, .85), (.016, .0045, .8)):
        each, r0 = each * k_, r0 * k_
        if r0 < s.px * 2:
            break
        p = s.seeds(each)
        r = r0 * np.exp(s.rng.normal(0, .35, len(p))) * (s.rng.random(len(p)) < share)
        d, i = s.near(p, 1, s.warp(r0 * 3, r0 * .16, r0 * .3), 1.35)
        R = np.maximum(r[i[..., 0]], 1e-9).astype(F)
        t = np.clip(1 - (d[..., 0] / R) ** 2, 0, 1)
        fell = (s.rng.random(len(p)) < .16)[i[..., 0]]   # pebbles that dropped out leave their beds
        dome = R * (np.sqrt(t) * .75 - .25)
        on = step(0, .12, t)
        h = np.where(on > 0, np.where(fell, h - dome * .8 * on, np.maximum(h, h * (1 - on) + on * (s.blur(h, r0) + dome))), h)
        q = dyes[s.rng.integers(0, len(dyes), len(p))][i[..., 0]] * (1 + .10 * n(r0, r0 * .06, 1.4)[..., None])
        col = np.where(fell[..., None], col, mix(col, q, on * .95))
        rim = step(.25, .0, t) * step(-.35, 0, 1 - (d[..., 0] / R) ** 2)
        h -= r0 * .12 * rim
    h += k_ * .002 * n(.03 * k_, .005 * k_, 1.4)
    who, near, _ = s.cuts(3 * k_, [80, 10], .5, .08 * k_, .02 * k_)
    k = cracked(near, .014 * k_ * step(0, 1, n(1 * k_, .1 * k_)))
    h -= .05 * k_ * k
    col = mix(col, c(.06, .045, .035), k * .8)
    if not face:
        h, col = lichens(s, h, col, [(GREY, .015, .10, .4, .0004, "rim"), (BLACK, .007, .04, .35, .0001, "crust")], step(0, .9, n(.2, .03)))
    return h, grime(s, h, col, .03 * k_, .55, (.5, .42, .35))


# ----------------------------------------------------------------------------------------------------------- tuff and ash

@kind("tuff", "tuff and volcanic ash", ["tuff", "ignimbrit", "pyroclastic", "ash", "pumice", "volcaniclastic", "tephra"], (.44, .37, .285), .95)
def tuff(s: Slab, size: str):
    n = s.noise
    face = size == "face"
    k_ = 1 if face else .1
    lay = s.ring(s.y + .05 * k_ * n(2 * k_, .3 * k_), .9 * k_, .02 * k_, 1.2)
    h = k_ * (.06 * n(2.8 * k_, .3 * k_, .85) + .008 * lay + .010 * n(.3 * k_, .02 * k_, 1.1))
    a, off = s.scabs(1.3 * k_, .02 * k_, .28, .04 * k_, .010 * k_, 1.0)
    h += a
    big = step(-.2, 1.1, n(1.3 * k_, .1 * k_))
    p, hole = s.pits(.22 * k_, .06 * k_, .6, .8, .55, 1.2, where=big)
    q, hole2 = s.pits(.06 * k_, .013 * k_, .6, 1.0, .6, 1.2)
    h += s.blur(p, .006 * k_) + q + k_ * .0014 * n(.04 * k_, .006 * k_, 1.2)
    pts = s.seeds(.05 * k_)
    d, i = s.near(pts, 1, s.warp(.06 * k_, .006 * k_, .01 * k_), 1.4)
    R = (.016 * k_ * np.exp(s.rng.normal(0, .5, len(pts))) * (s.rng.random(len(pts)) < .45))[i[..., 0]].astype(F)
    clast = step(0, .15, 1 - d[..., 0] / np.maximum(R, 1e-9))
    sort = s.rng.random(len(pts))[i[..., 0]]
    h += clast * R * .35 * np.where(sort > .35, 1, -1.2)
    col = np.ones((s.n, s.n, 3), F) * c(.445, .375, .29)
    col *= (1 + .10 * lay + .07 * n(.3 * k_, .01 * k_, 1.3) + .06 * n(.012 * k_, 0, 1.6))[..., None]
    col = mix(col, np.where((sort > .75)[..., None], c(.16, .13, .115), c(.58, .53, .46)), clast * .8)
    col = mix(col, c(.46, .27, .15), step(.4, 1.8, n(1.5 * k_, .03 * k_, 1.0, 2.5)) * .5)
    who, near, _ = s.cuts(2.4 * k_, [85, 70, 5], .5, .06 * k_, .01 * k_)
    k = cracked(near, .012 * k_ * step(-.2, 1, n(1 * k_, .08 * k_)))
    h -= .05 * k_ * k
    if face:
        col = mix(col, c(.20, .17, .145), step(.6, 1.8, n(1.2, .03, 1, 6, 90)) * .5)
    col = mix(col, c(.12, .095, .075), np.maximum.reduce([k, hole * .35, hole2 * .4]) * .8)
    if not face:
        h, col = lichens(s, h, col, [(GREY, .015, .11, .35, .0004, "crust"), (BLACK, .008, .05, .3, .0001, "crust")], (1 - off) * step(0, .9, n(.2, .03)))
    return h, grime(s, h, col, .05 * k_, .45, (.52, .45, .38))


# ----------------------------------------------------------------------------------------------------------------- chalk

@kind("chalk", "chalk", ["chalk", "diatomit"], (.74, .72, .66), .97)
def chalk(s: Slab, size: str):
    n = s.noise
    face = size == "face"
    k_ = 1 if face else .1
    who, near, age = s.cuts(.55 * k_, [88, 5, 60, -50, 100], .5, .035 * k_, .01 * k_)
    h = k_ * (.05 * n(2.6 * k_, .3 * k_, .85)) + s.each(who) * .022 * k_ + s.lean(who, .06) + .7 * s.crumble(.24 * k_, .02 * k_, .10, .85)
    w = k_ * (.003 + .010 * (1 - age) * step(-.4, 1, n(.8 * k_, .05 * k_)))
    k = cracked(near, w)
    h -= .04 * k_ * k
    h = s.worn(h, .012 * k_, .5) + k_ * .0008 * n(.03 * k_, .005 * k_, 1.2)
    col = np.ones((s.n, s.n, 3), F) * c(.75, .73, .67)
    col *= (1 + .04 * s.each(who) + .035 * n(.4 * k_, .01 * k_, 1.3))[..., None]
    col = mix(col, c(.62, .52, .36), step(.5, 1.9, n(1.4 * k_, .03 * k_, 1.1)) * .5)
    if face:
        # flints lie in lines
        bed, bn, _, _ = s.beds(1.1, .3, .03)
        p = s.seeds(.13)
        d, i = s.near(p, 1, s.warp(.2, .035, .02), 1.7)
        R = (.05 * np.exp(s.rng.normal(0, .4, len(p))) * (s.rng.random(len(p)) < .8))[i[..., 0]].astype(F) * step(.07, .03, bn)
        t = np.clip(1 - d[..., 0] / np.maximum(R, 1e-9), 0, 1)
        on = step(0, .15, t)
        h += on * .03 * np.sqrt(t)
        col = mix(col, mix(c(.55, .53, .48), c(.07, .07, .075), step(.12, .3, t)), on)
        col = mix(col, c(.36, .38, .24), step(.6, 1.7, n(1.3, .03, 1, 5, 90)) * .45)
    else:
        col *= (1 + .025 * n(.002, 0, 1.7))[..., None]
        h, col = lichens(s, h, col, [(GREEN, .012, .10, .4, .0002, "crust"), (BLACK, .005, .04, .3, .0001, "crust")], step(.2, 1, n(.2, .03)))
    col = mix(col, c(.33, .29, .22), k * .7)
    return h, grime(s, h, col, .04 * k_, .35, (.62, .55, .45))


def grow(name: str, size: str, n: int = 2048):
    s = Slab(n, FACE if size == "face" else SKIN, sum(map(ord, name)) * 7 + (size == "skin"))
    h, col = KINDS[name]["make"](s, size)
    return s, h.astype(F), np.clip(col, .004, .95).astype(F)


def pack(s: Slab, h, col, usual, tilt=None):
    """Shares of the usual colour, tilts and height, as eight-bit pictures of 1024 pixels. What is as broad as the tile itself is taken out, or it
    would show how the tile repeats."""
    small = lambda a: a.reshape(1024, s.n // 1024, 1024, s.n // 1024, *a.shape[2:]).mean((1, 3))
    lg = np.log(small(col) / usual)
    broad = np.stack([s.blur(np.log(col[..., k] / usual[k]), s.size / 7) for k in range(3)], -1)
    lg -= .75 * small(broad)
    share = np.exp(lg)
    share /= share.mean((0, 1))
    broad = .6 * s.blur(h, s.size / 5)
    h = h - broad
    h = h - np.median(h)
    gx, gy = (small(g) for g in (s.slope(h) if tilt is None else [t - b for t, b in zip(tilt, s.slope(broad))]))
    lo, hi = np.quantile(h, (.0005, .9995))
    byte = lambda a: (np.clip(a, 0, 1) * 255 + .5).astype(np.uint8)
    three = np.concatenate([byte(.5 + gx / (2 * STEEP)), byte(.5 + gy / (2 * STEEP)), byte((small(h) - lo) / (hi - lo))])
    return byte(np.sqrt(share) / 2), three, round(float(hi - lo), 4), round(float(-lo / (hi - lo)), 4)


# What a kind breaks like from metres off is not grown but scanned (stone_scan.py): the breaks and stains of a true cliff, some metres and then a
# metre or two of it, laid over so that its beds run as the kind's do. Name, how many times larger than life, how it is laid.
SCANS = {
    "granite": dict(wall=("marble_cliff_05", 1, dict(grey=.5)), block=("rock_face_03", 1, dict(grey=.6))),
    "limestone": dict(wall=("marble_cliff_04", 1, dict(turn=1, grey=.5)), block=("rock_2", 1, dict(grey=.3))),
    "karst": dict(wall=("marble_cliff_02", 1.6, dict(grey=.6)), block=("marble_rock_01", 1, dict(turn=1, grey=.4))),
    "sandstone": dict(wall=("marble_cliff_03", 1.6, dict(grey=.3)), block=("cliff_side", 1, dict(grey=.3))),
    "basalt": dict(wall=("marble_cliff_06", 1.5, dict(turn=2, grey=.7)), block=("dark_rock_02", 1, dict(grey=.5))),
    "gneiss": dict(wall=("marble_cliff_05", 1.5, dict(turn=1, grey=.5)), block=("rock_face_04", 1, dict(grey=.6))),
    "slate": dict(wall=("marble_cliff_01", 1.5, dict(turn=1, grey=.5)), block=("marble_rock_03", 1, dict(turn=1, grey=.4))),
    "tuff": dict(wall=("marble_cliff_03", 2, dict(turn=2, grey=.3)), block=("rock_04", 1, dict(grey=.4))),
    "chalk": dict(wall=("marble_cliff_06", 1.5, dict(grey=.6)), block=("marble_rock_02", 1, dict(grey=.6))),
}
STEEP = 2.0  # the slope that the full swing of a tilt stands for
OUT = Path(__file__).resolve().parents[2] / "photocopy" / "library" / "stone"


def bake(name: str):
    """Writes a kind's four pictures and gives its entry for stone.json."""
    from PIL import Image
    k, sizes = KINDS[name], []
    real = SCANS.get(name, {})
    for size, metres in [(q, scale) for q, (_, scale, _) in real.items()] + [("face", FACE)] * (not real) + [("skin", SKIN)]:
        if size in real:
            s, h, col, tilt, said = scan(real[size][0], **real[size][2])
            h, s.size, s.px, metres = h * metres, s.size * metres, s.px * metres, round(said["metres"] * metres, 2)
        else:
            (s, h, col), tilt = grow(name, size), None
        colour, relief, depth, level = pack(s, h, col, k["colour"], tilt)
        files = dict(colour=f"{name}-{size}.webp", relief=f"{name}-{size}-relief.webp")
        Image.fromarray(colour).save(OUT / files["colour"], quality=84, method=6)
        Image.fromarray(relief).save(OUT / files["relief"], quality=84, method=6)
        sizes.append(dict(metres=metres, **({"of": f"Poly Haven, {real[size][0]}"} if size in real else {}), depth=depth, level=level, files=files, bytes=sum((OUT / f).stat().st_size for f in files.values())))
        print(name, size, f"{sizes[-1]['bytes'] // 1024} KB, {depth} m deep", flush=True)
    return dict(id=name, name=k["title"], **{"for": k["of"]}, colour=[round(float(q), 3) for q in k["colour"]], rough=k["rough"], turns=k["turns"], sizes=sizes)


if __name__ == "__main__":
    args = sys.argv[1:]
    if "--look" in args:
        from PIL import Image
        i = args.index("--look")
        look = Path(args[i + 1])
        del args[i:i + 2]
        for name in args or KINDS:
            for size in ("face", "skin"):
                s, h, col = grow(name, size, 1024)
                Image.fromarray(lit(s, h, col, exposure=.6)).save(look / f"{name}-{size}.jpg", quality=92)
    else:
        import json
        from concurrent.futures import ProcessPoolExecutor
        OUT.mkdir(parents=True, exist_ok=True)
        with ProcessPoolExecutor(3) as pool:
            new = {e["id"]: e for e in pool.map(bake, args or list(KINDS))}
        file = OUT / "stone.json"
        old = {e["id"]: e for e in json.loads(file.read_text())["kinds"]} if file.exists() else {}
        old.update(new)
        file.write_text(json.dumps(dict(steep=STEEP, licence="CC0 1.0", kinds=[old[k] for k in KINDS if k in old]), indent=1) + "\n")
