"""What a hand feels: a few inches of stuff, a quarter of a millimetre a pixel, laid over any wall of its kind once the eye is that near."""

from __future__ import annotations

import numpy as np

from surface import lin, material, mix, step


def strewn(t, each, lo, hi, power=1.5):
    return t.scatter(each, lo, hi, power)


@material("grit-stone", "Sand and lime, and the face of a sawn or weathered stone", .26, "#b9b0a0", .92, dict(skin="grit-stone"))
def _(t):
    a, own = strewn(t, .0016, .00035, .0011)
    b, own2 = strewn(t, .0052, .0008, .0026, 2.5)
    pit, _ = strewn(t, .0062, .0004, .0021, 3)
    big, mid, fine = t.noise(.05, .004, 1.1), t.noise(.009, .001, .8), t.noise(.0016, None, .4)
    grain, stone, hole = step(0, .7, a), step(0, .5, b), step(0, .6, pit)
    h = .00010 * big + .00009 * mid + .000022 * fine + .00013 * grain + .00022 * stone - .0004 * hole
    tone = np.exp(.05 * big + .06 * mid + .035 * fine)[..., None]
    c = lin("#b9b0a0") * tone
    c = c * mix(np.float32([1, 1, 1]), (.72 + .56 * own[..., None]) * np.float32([1.02, 1, .97]), grain * .8)
    c = c * mix(np.float32([1, 1, 1]), (.55 + .95 * own2[..., None]) * np.float32([1.03, 1, .95]), stone * .75)
    return h, c * (1 - .45 * hole)[..., None]


@material("grit-clay", "Fired clay: a sanded skin, pores, burnt specks, fine folds", .26, "#9b6a55", .92, dict(skin="grit-clay"))
def _(t):
    a, own = strewn(t, .0014, .0003, .0008)
    b, own2 = strewn(t, .0075, .0006, .0024, 2.5)
    pore, _ = strewn(t, .0042, .0003, .0016, 2.5)
    big, mid, fine = t.noise(.06, .004, 1.1), t.noise(.008, .0009, .8), t.noise(.0014, None, .4)
    fold = np.clip(1 - np.abs(t.noise(.03, .0012, 1.0, long=2.2)) / .05, 0, 1) * step(.2, 1.2, t.noise(.05, .01, 1.2))
    grain, lump, hole = step(0, .7, a), step(0, .5, b), step(0, .6, pore)
    h = .00012 * big + .00010 * mid + .00002 * fine + .00008 * grain - .00034 * hole - .00028 * fold + .00010 * lump
    c = lin("#9b6a55") * np.exp(.06 * big + .08 * mid + .04 * fine)[..., None]
    c = c * mix(np.float32([1, 1, 1]), .78 + .44 * own[..., None], grain * .7)
    dark, pale = lump * (own2 < .55), lump * (own2 > .8)
    c = mix(c, c * .42, dark * .8)
    c = mix(c, lin("#d9c4a8"), pale * .6)
    return h, c * (1 - .42 * hole - .25 * fold)[..., None]


@material("grit-wood", "Sawn or weathered wood, its fibres running up", .26, "#a08a70", .85, dict(skin="grit-wood"), grain="down")
def _(t):
    sway = .006 * t.noise(.12, .03, 1.6)
    ring = t.bent(t.noise(.012, .0008, .7, long=.03), (sway, 0 * sway))
    fibre = t.bent(t.noise(.0022, None, .4, long=.025), (sway, 0 * sway))
    open_ = step(.9, 2.2, t.bent(t.noise(.005, .0006, .5, long=.04), (sway, 0 * sway)))
    fine = t.noise(.0014, None, .4)
    h = .00016 * ring + .00006 * fibre - .0004 * open_ + .00001 * fine
    c = lin("#a08a70") * np.exp(.10 * ring + .07 * fibre + .02 * fine + .04 * t.noise(.08, .01, 1.2))[..., None]
    return h, c * (1 - .45 * open_)[..., None]
