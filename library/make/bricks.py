"""Brick walls."""

from __future__ import annotations

import numpy as np

from surface import Laid, lin, material, mix, shaded, step


def flemish(t, long, head, rows):
    p = long + head
    return [(1, [(long, 0), (head, 1)], (i % 2) * p / 2) for i in range(rows)]


def common(t, long, rows, every=6):
    n = round(t.w / long)
    out = []
    for i in range(rows):
        out.append((1, [(t.w / n / 2, 1)], t.w / n / 4) if i % every == every - 1 else (1, [(t.w / n, 0)], (i % 2) * t.w / n / 2))
    return out


def stretcher(t, long, rows, by=.5):
    n = round(t.w / long)
    return [(1, [(t.w / n, 0)], (i * by % 1) * t.w / n) for i in range(rows)]


def cross(t, long, rows):
    n = round(t.w / long)
    return [(1, [(t.w / n / 2, 1)], t.w / n / 4) if i % 2 else (1, [(t.w / n, 0)], (i // 2 % 2) * t.w / n / 2) for i in range(rows)]


def bricks(t, rows, joint, palette, mortar, slop=.02, wear=1.0, cut=False, recess=.0035, soot=.5, grit=.5, cream=0.0, burnt=.06, corner=.004, wander=.0015, own=1.0):
    """Fired clay in mortar. palette: [(colour, share)]. cut: extruded and wire cut, sharper and plainer than one thrown in a sanded mould."""
    B = Laid(t, rows, joint, slop, wander, corner)
    r = t.rng()
    fine, mid = t.noise(.0022, None, .2), t.noise(.012, .001, .7)
    e = B.e + wear * (.0009 * t.noise(.02, .002, .8) + .0005 * fine)
    chip, _ = t.scatter(.055 / max(wear, .3), .002, .011, 2.5)  # corners knocked off, where a chip meets an edge
    e = e - np.where(B.e < .009, chip * .010 * wear, 0)
    face = step(-.0004, .0016, e)
    round_ = np.clip(e / (.0016 if cut else .0038), 0, 1)
    out = B.each(lambda r, n: r.normal(0, .0009 * (1 + slop * 20), n))  # some stand proud
    lean = B.each(lambda r, n: r.normal(0, .006, (n, 2)))
    h = recess + out + lean[..., 0] * B.u + lean[..., 1] * B.v - .0022 * (1 - np.sqrt(1 - (1 - round_) ** 2)) * (1 if cut else 1.4)
    if cut:
        drag = t.noise(.004, None, .4, long=.12)
        h = h + .00016 * drag + .00008 * fine
    else:
        fold = np.abs(t.noise(.045, .003, .9, long=2.6))  # creases, where the clot folded as it was thrown
        crease = np.clip(1 - fold / .10, 0, 1) * step(.3, 1.2, t.noise(.09, .02, 1.2))
        pit, _ = t.scatter(.011, .0008, .0034, 3)
        gone, _ = t.scatter(.05, .002, .008, 3)
        h = h - .0010 * crease - .0016 * np.minimum(pit * 2.2, 1) * grit * 2 - .0022 * step(.0, .5, gone) * grit + .00040 * mid + .00007 * fine
    # colour: each its own firing, paler where it touched its neighbours in the kiln, darker where the flame ran along it
    C, w = np.array([lin(c) for c, _ in palette]), np.array([q for _, q in palette], float)
    who = r.choice(len(C), B.n, p=w / w.sum())
    fired = C[who] * np.exp(r.normal(0, .10 * own, (B.n, 1))) * np.exp(r.normal(0, .025 * own, (B.n, 3)))
    col = fired[B.who]
    flash = B.each(lambda r, n: np.where(r.random(n) < .35, r.uniform(.2, .8, n), 0)) * step(.1, 1.1, t.noise(.10, .01, 1.1) + .5)
    col = col * (1 - .42 * min(own, 1) ** 1.5 * flash[..., None] * np.array([.85, 1, 1.0]))
    col = col * np.exp(.085 * mid + .05 * fine + .09 * t.noise(.05, .004, 1))[..., None]
    speck, own2 = t.scatter(.012, .0004, .0019, 2)
    s = (step(0, .4, speck) * (own2 < .5) * grit)[..., None]
    col = col * (1 - .55 * s)
    s = (step(0, .4, speck) * (own2 > .82) * grit)[..., None]
    col = mix(col, col * .4 + lin("#d8c7a8") * .6, s * .8)
    if burnt:
        over = B.each(lambda r, n: (r.random(n) < burnt) * r.uniform(.5, 1, n))[..., None]
        col = mix(col, lin("#3a3136") * (1 + .15 * mid[..., None]), over * .75)
    col = col * (1 - .20 * step(.004, 0, e) * wear)[..., None]
    if not cut:
        col = col * (1 - .28 * np.minimum(pit * 2, 1) * grit - .2 * crease)[..., None]
    # mortar: sand and lime, struck by the edge of a trowel and washed out since
    sand, tone = t.scatter(.0028, .0005, .0013, 1.5)
    mh = .0005 * t.noise(.02, .002, .8) + .00055 * step(0, .8, sand) + .00012 * fine - .0011 * wear * step(.6, 1.6, t.noise(.05, .003, .9))
    mh = mh - .0008 * step(.0035, 0, -B.e) * 0 + .0012 * step(-.0015, .0005, B.e)
    mc = lin(mortar) * np.exp(.08 * t.noise(.09, .004, 1) + .05 * fine)[..., None] * mix(np.float32([1, 1, 1]), .55 + .9 * tone[..., None] * np.float32([1.05, 1, .92]), (step(.1, .6, sand) * .5))
    # and what the trowel left on the faces
    smear = step(1.0, 2.0, t.noise(.035, .002, .8) + 1.5 * step(.012, 0, e)) * .5 * (0 if cut else 1)
    H = mix(mh, np.maximum(h, mh + .0002), face)
    col = mix(mc, mix(col, mc, smear * .6), face)
    if cream:  # lime bloom, washed out of the wall
        col = mix(col, lin("#d9d3c6"), cream * step(.3, 1.8, t.noise(.25, .004, 1.0)) * (.6 + .4 * step(-1, 1, fine)))
    dirt = shaded(t, H, .004, 1.6) * .8 + .25 * step(.4, 1.6, t.noise(.4, .01, 1.1))
    col = col * (1 - soot * .6 * dirt)[..., None]
    return H, col


@material("brick-london-stock", "London stock brick, Flemish bond, lime mortar", 2.025, "#a58d69", .9, dict(skin="brick", families=["london stock"], regions=["GB", "IE"], to=1940))
def _(t):
    return bricks(t, flemish(t, .225, .1125, 26), .010, [("#b59a6a", .34), ("#a5895c", .26), ("#c2aa7a", .12), ("#8d7350", .14), ("#9b7a5a", .08), ("#6d5a45", .06)], "#b3a78f", slop=.03, wear=1.3, soot=.75, grit=.9, burnt=.05)


@material("brick-red-common", "Red brick, common bond, as in New York", 1.728, "#8f4a38", .9, dict(skin="brick"))
def _(t):
    return bricks(t, common(t, .216, 24), .010, [("#97503c", .36), ("#8a4433", .26), ("#a65d45", .16), ("#7f3f31", .13), ("#a96449", .07)], "#94877a", slop=.02, wear=1.0, soot=.65, grit=.6, burnt=.012, own=.7)


@material("brick-tuscan", "Old thin brick of Siena, Bologna and Toulouse, hand made, in pale lime", 1.74, "#a8735a", .92, dict(skin="brick", families=["sienese house", "toulouse house"], regions=["IT", "ES", "PT"], to=1940))
def _(t):
    return bricks(t, flemish(t, .29, .145, 28), .009, [("#b27a5f", .34), ("#a96f55", .28), ("#bb876b", .20), ("#9f654d", .12), ("#c4977a", .06)], "#b5a087", slop=.026, wear=1.35, soot=.4, grit=.7, cream=.18, burnt=0, wander=.002, own=.6)


@material("brick-buff-face", "Buff face brick with thin tight joints, as on New York fronts from 1890 to 1930", 1.728, "#c39a5e", .82, dict(skin="brick", families=["tenement", "prewar apartments"], regions=["US", "CA"], to=1935, by="colour"))
def _(t):
    return bricks(t, stretcher(t, .216, 28), .0055, [("#c99f64", .34), ("#c4995e", .28), ("#cfa76f", .18), ("#be925a", .14), ("#c39057", .06)], "#a48c66", slop=.008, wear=.45, cut=True, recess=.0018, soot=.4, grit=.3, burnt=0, corner=.002, wander=.0006, own=.55)


@material("brick-white-face", "White and grey face brick, half glazed, sooted", 1.728, "#b9b2a4", .55, dict(skin="brick", families=["tenement", "prewar apartments", "postwar brick"], regions=["US", "CA"], by="colour"))
def _(t):
    return bricks(t, common(t, .216, 26), .0055, [("#bfb8a9", .44), ("#b8b0a0", .30), ("#c6c0b2", .18), ("#aca291", .08)], "#857b6b", slop=.008, wear=.4, cut=True, recess=.0016, soot=.75, grit=.25, burnt=0, corner=.002, wander=.0006, own=.55)
