"""What one knows a country by: the jeepneys of Manila, the yellow vans of Lagos, the tricycles of the Philippines. Their shapes and sizes are read off
photographs of many of them, scaled by their tyres; none is one maker's."""
from __future__ import annotations

import numpy as np

from vehicles import FAR, MID, NEAR
from vehicles_cars import rect
from vehicles_kinds import design, grow
from vehicles_work import coach, rim_box
from vehicles_shape import CS, M, Body, ahead, band, box, lathe, mf, poly, side, tube


def opened(cuts, wall="paint"):
    """Holes with no glass in them, right into the cabin: what is open to the wind. (`first` of a design.)"""
    def f(k):
        for frame, c in cuts:
            m = side(c, .4) if frame == "side" else ahead(c, k.b.zr - .5, k.b.zr + .5)
            k.flush(m, "gap") if k.lod == FAR else k.hole(m, wall)
    return f


def rider(k, x, y, z, turn=0., mat="cloth", hold=None, lean=0., astride=None):
    """Somebody who sits with the hip at x, y, z and looks along `turn`, degrees to the left of ahead. `hold`: where a raised hand is. `astride`: on a motorcycle,
    (how far out the hands are, up from the hip and ahead of it), and the same of the feet. Nobody sits in one that is parked:
    the page folds up what is skin, hair or cloth."""
    if k.lod == FAR:
        return []
    near = k.lod == NEAR; seg = 14 if near else 6
    ball = lambda r, at, turn=0: M.sphere(1, seg).scale(r).rotate((turn, 0, 0)).translate(at)

    def limb(*p, r=.045, to=.8):
        q = [M.sphere(r * (1 + (to - 1) * i / (len(p) - 1)), seg // 2 + 2).translate(a) for i, a in enumerate(p)]
        return M.batch_boolean([M.batch_hull([a, b]) for a, b in zip(q, q[1:])], mf.OpType.Add)
    # hips, a waist, a chest, shoulders that fall away from the neck
    body = M.batch_hull([ball((.165, .09, .12), (0, .05, 0)), ball((.150, .06, .10), (0, .22, .015))]) + M.batch_hull([ball((.150, .06, .10), (0, .22, .015)), ball((.165, .09, .115), (0, .38, -.01)), ball((.055, .05, .05), (.150, .455, -.03)), ball((.055, .05, .05), (-.150, .455, -.03)), ball((.06, .04, .055), (0, .515, -.03))])
    legs = [limb((e * .09, .03, .02), (e * .11, .06, .42), (e * .11, -.36, .45), r=.078, to=.62) for e in (-1, 1)]
    sleeves = [limb((e * .175, .445, -.03), (e * .215, .27, .03), r=.056, to=.85) for e in (-1, 1)]
    arms = [limb((e * .21, .29, .02), (e * .215, .19, .07), (e * .12, .13, .30), r=.040, to=.72) + ball((.032, .022, .05), (e * .115, .135, .33)) for e in (-1, 1)]
    if astride:
        (hx, hy, hz), (fx, fy, fz) = astride
        up = lambda v: M.batch_boolean(v, mf.OpType.Add).rotate((-lean, 0, 0))  # (what leans is turned below: hands and feet stay where they are)
        legs = [up([limb((e * .08, .03, .02), (e * (fx + .02), -.02, .36), (e * fx, fy + .06, fz - .04), r=.078, to=.60), M.batch_hull([ball((.04, .035, .05), (e * fx, fy + .03, fz - .06)), ball((.045, .025, .06), (e * fx, fy + .015, fz + .10))])]) for e in (-1, 1)]
        a = np.radians(lean); spot = lambda x, y, z: (x, y * np.cos(a) + z * np.sin(a), z * np.cos(a) - y * np.sin(a))
        sleeves = [limb((e * .175, .445, -.03), (e * .245, .30, .09), r=.056, to=.85) for e in (-1, 1)]
        arms = [limb((e * .235, .31, .08), (e * .265, .24, .16), spot(e * hx, hy, hz), r=.040, to=.72) + ball((.035, .03, .04), spot(e * hx, hy, hz)) for e in (-1, 1)]
    # a skull and a jaw under it, a nose, ears; hair that comes down behind them
    face = M.batch_hull([ball((.072, .080, .090), (0, .70, .005)), ball((.050, .040, .050), (0, .625, .035))]) + limb((0, .60, .0), (0, .49, -.03), r=.050, to=1.1)
    if near:
        face += M.batch_hull([ball((.008, .010, .010), (0, .705, .088)), ball((.015, .011, .016), (0, .672, .098))]) + ball((.012, .028, .018), (.074, .685, .0)) + ball((.012, .028, .018), (-.074, .685, .0))
    hair = ball((.079, .080, .097), (0, .725, -.008)) - box(.3, .2, .2, at=(0, .655, .105)) - box(.3, .12, .3, at=(0, .60, 0))
    parts = [(body, mat), (face, "skin"), (hair, "hair")]
    if near:  # eyes, brows and a mouth: without them it was a dummy that drove
        parts += [(ball((.011, .007, .007), (e * .028, .712, .086)), "hair") for e in (-1, 1)] + [(box(.034, .007, .010, .003, at=(e * .029, .735, .086)), "hair") for e in (-1, 1)] + [(ball((.021, .005, .006), (0, .640, .083)), "cloth3")]
    parts += [(m, "cloth") for m in legs] + [(m, mat) for m in sleeves] + [(m, "skin") for m in arms]
    out = [(m.rotate((lean, 0, 0)).rotate((0, turn, 0)).translate((x, y, z)), q, True, MID) for m, q in parts]
    if hold:
        s = np.array([x, y + .43, z]); h = np.array(hold, float)
        out.append((limb(s, (s + h) / 2 + [0, -.08, 0], h, r=.040), "skin", True, MID))
    return out


HORSE = [(-.10, .0), (-.085, .035), (-.045, .05), (-.06, .085), (-.11, .10), (-.13, .075), (-.125, .115), (-.07, .125), (-.01, .115), (.035, .15), (.055, .20), (.065, .225), (.085, .215), (.125, .185), (.115, .17), (.085, .175), (.08, .135), (.075, .10), (.12, .115), (.125, .085), (.11, .09), (.065, .075), (.02, .075), (-.02, .05), (-.05, .03), (-.06, .0)]


def jeepney():
    """The long open bus of the Philippines, a jeep of the forties grown to twenty seats: a flat bonnet between flat wings, a grille of upright bars, benches along both sides
    under a low roof, no glass behind the driver, and the way in through its open tail."""
    zf, zr, H, W = 2.28, -3.72, 2.14, .885
    ax, r, tw, belt, sill = (1.86, -1.84), .365, .205, 1.24, .47
    b = Body(zf=zf, zr=zr, axles=ax, wheel=(r, tw), soft=.1, power=6, drop=.055, k_side=.045, k_end=.03, k_corner=.045, flare=(0, .1),
             top=[(zf, 1.115), (1.9, 1.165), (1.25, 1.205), (1.215, 1.30), (1.12, 2.02), (1.06, H - .02), (.6, H + .005), (-1.4, H + .01), (zr, H - .02)],
             half=[(zf, .475), (1.7, .535), (1.27, .595), (1.18, W - .02), (1.0, W), (zr + .3, W), (zr, W - .015)],
             section=[(sill, .045), (sill + .09, .008), (.8, 0), (1.18, 0), (1.26, .012), (1.72, .032), (1.9, .045), (H, .06)],
             nose=[(.5, zf - .03), (.62, zf), (1.12, zf - .015)], tail=[(sill, zr + .02), (.6, zr), (H, zr + .015)], nose_plan=(.0, .01, 6), tail_plan=(.0, .02, 8), sill=sill, creases=[([(zr + .05, .915), (.9, .915)], .012, .02, .03, [(zr, 1), (.9, 1)])], arch=r + .06)
    # ---- what is open: the driver's side, a small light behind him, one long one, one more; and the tail
    door = poly([(1.00, .66), (1.00, 1.30), (.965, 1.80), (.30, 1.80), (.30, 1.16), (.36, .86), (.52, .66)], .07)
    long_ = [poly([(a, belt + .055), (a, 1.70), (c, 1.70), (c, belt + .055)], .05) for a, c in ((-.14, -1.30), (-1.36, -2.46))]
    small_ = [poly([(a, belt + .06), (a, 1.695), (c, 1.695), (c, belt + .06)], .10) for a, c in ((.17, -.07), (-2.56, -2.96))]
    way = poly([(-.52, .60), (.52, .60), (.52, 1.86), (.44, 1.94), (-.44, 1.94), (-.52, 1.86)])
    corner = poly([(-3.08, belt + .02), (-3.08, 1.72), (-3.60, 1.72), (-3.60, belt + .02)], .08)

    def extras(k):
        near, far, out = k.lod == NEAR, k.lod == FAR, []
        R = lambda v: v if near else 0
        # ---- flat wings, folded down behind the wheel into the step
        line = [(2.44, .80), (2.40, .90), (2.32, .955), (1.60, 1.005), (1.44, .95), (1.20, .55), (1.12, .49)]
        out.append((side(band(line, .030, False, .03 if near else 0), .44, .915), "paint2", False, FAR))
        out.append((side(band([(a, y - .03) for a, y in line], .085, False, .03 if near else 0), .895, .925), "paint2", False, MID))
        out.append((side(band([(a, y - .078) for a, y in line], .014, False, .03 if near else 0), .922, .934), "chrome", False, NEAR))
        out.append((box(.23, .035, 2.52, R(.008), at=(.815, .475, -.16)), "steel", False, FAR))  # the step along its side
        out.append((box(.012, .050, 2.52, 0, at=(.932, .475, -.16)), "chrome", False, NEAR))
        # ---- its face: a peaked chrome shell, upright bars, a lamp on either side
        shell = poly([(-.27, .66), (.27, .66), (.285, 1.12), (0, 1.205), (-.285, 1.12)], .02)
        hole = poly([(-.225, .705), (.225, .705), (.238, 1.095), (0, 1.155), (-.238, 1.095)], .012)
        out.append((ahead(shell - hole, zf - .02, zf + .055), "chrome", True, MID)); out.append((ahead(shell if far else hole, zf - .02, zf + .012), "gap", True, FAR))
        n = 11
        for i in range(n if not far else 0):
            u = -.21 + .42 * i / (n - 1)
            h = 1.15 - abs(u) * .24
            out.append((box(.016, h - .70, .022, R(.005), at=(u, (h + .70) / 2, zf + .035), seg=6), "chrome", True, MID))
        out.append((M.sphere(.024, 12).translate((0, 1.215, zf + .03)), "chrome", True, NEAR))
        # ---- the great flat bumper, on it the plate, over it lamps on a bar
        out.append((box(1.86, .29, .045, R(.010), at=(0, .575, 2.545)), "paint2", True, FAR))
        out.append((box(1.87, .018, .055, R(.005), at=(0, .728, 2.545)), "chrome", True, NEAR)); out.append((box(1.87, .018, .055, R(.005), at=(0, .425, 2.545)), "chrome", True, NEAR))
        out.append((box(.08, .10, .36, 0, at=(.42, .57, 2.36)), "steel", False, MID))
        out.append((tube([(-.60, .74, 2.50), (-.60, .84, 2.48), (.60, .84, 2.48), (.60, .74, 2.50)], .017, 8 if near else 5), "chrome", True, MID))
        for u in (.16, .43):
            out.append((lathe([(0, -.045), (.05, -.045), (.078, .0), (.078, .014), (0, .014)], 24 if near else 8).rotate((0, -90, 0)).translate((u, .895, 2.49)), "chrome", False, MID))
            out.append((M.sphere(.070, 16 if near else 8).scale((1, 1, .22)).translate((u, .895, 2.505)), "lens" if near else "reflector", False, MID))
        # ---- lamps' rings, amber ones on the wings
        out.append((lathe([(.082, -.02), (.108, -.02), (.108, .012), (.095, .028), (.082, .012)], 28 if near else 10).rotate((0, -90, 0)).translate((.375, .975, zf)), "chrome", False, MID))
        out.append((M.sphere(.036, 12 if near else 6).scale((1, 1, .6)).translate((.76, 1.00, 2.33)), "amber", False, MID)); out.append((M.cylinder(.05, .02, .02, 8).rotate((-90, 0, 0)).translate((.76, .955, 2.31)), "chrome", False, NEAR))
        # ---- on the bonnet: its hinge, catches, two horses, whips with ribbons
        out.append((box(.012, .012, .98, 0, at=(0, 1.188, 1.74)).rotate((0, 0, 0)), "chrome", True, NEAR))
        for z in (1.55, 2.0):
            out.append((box(.02, .10, .035, R(.004), at=(.525 + (1.8 - z) * .12, 1.055, z), seg=6), "steel", False, NEAR))
        if near:
            h = poly(HORSE).extrude(.034).translate((0, 0, -.017)).rotate((0, -90, 0)).scale((1, 1.15, 1.15))
            out.append((h.translate((.31, 1.172, 1.98)), "chrome", False, NEAR)); out.append((box(.05, .016, .20, .004, at=(.31, 1.168, 1.96), seg=6), "chrome", False, NEAR))
        out.append((tube([(.86, .99, 2.28), (.88, 1.75, 2.24), (.85, 2.42, 1.98)], .0045, 5), "chrome", False, NEAR))
        # ---- the hood over the screen, where its name is
        out.append((M.batch_hull([box(1.70, .025, .02, 0, at=(0, 2.225, 1.00)), box(1.66, .02, .02, 0, at=(0, 2.225, 1.30)), box(1.70, .02, .02, 0, at=(0, 1.945, 1.08)), box(1.66, .02, .02, 0, at=(0, 1.955, 1.44))]), "paint2", True, FAR))
        out.append((M.batch_hull([box(1.36, .015, .012, 0, at=(0, 2.200, 1.318)), box(1.36, .015, .012, 0, at=(0, 1.985, 1.436))]), "white", True, MID))
        out.append((tube([(-.84, 1.945, 1.44), (.84, 1.945, 1.44)], .010, 6), "chrome", True, NEAR))
        for u in (-.55, 0, .55):
            out.append((box(.09, .035, .05, R(.008), at=(u, 2.25, 1.24)), "amber", True, NEAR))
        # ---- a rim along the roof, drip rails, a rack behind
        out.append((tube([(W - .040, 1.945, 1.02), (W - .040, 1.945, zr + .04)], .011, 6), "chrome", False, NEAR))
        out.append((M.batch_hull([box(1.60, .05, .02, 0, at=(0, 2.055, zr)), box(1.56, .03, .02, 0, at=(0, 2.02, zr - .24))]), "paint2", True, FAR))  # a little roof over the way in
        # ---- mirrors like shoe boxes on brackets
        out.append((box(.17, .29, .06, R(.012), at=(1.045, 1.62, 1.16)), "chrome", False, FAR)); out.append((box(.145, .26, .004, 0, at=(1.045, 1.62, 1.128)), "mirror", False, NEAR))
        out.append((tube([(.86, 1.72, 1.06), (1.045, 1.74, 1.15)], .012, 5), "steel", False, MID)); out.append((tube([(.87, 1.48, 1.08), (1.045, 1.50, 1.15)], .012, 5), "steel", False, MID))
        # ---- the spare, stood in the wing on the driver's side
        for m, q, least in ((lathe([(.225, -.085), (.335, -.085), (.36, -.05), (.36, .05), (.335, .085), (.225, .085)], 40 if near else 14), "rubber", FAR), (lathe([(0, .055), (.10, .075), (.17, .060), (.215, .088), (.232, .088), (.232, -.05), (0, -.05)], 32 if near else 12), "chrome", MID)):
            out.append((m.rotate((0, 0, 0)).translate((.965, 1.185, .98 + .27)), q, True, least))
        # ---- a tail to climb in by: a low step across, grab rails, lamps one over the other
        out.append((box(1.72, .045, .36, R(.010), at=(0, .43, zr - .13)), "steel", True, FAR)); out.append((box(1.74, .13, .035, R(.008), at=(0, .41, zr - .32)), "paint2", True, FAR))
        for y in (.41,):
            for u in (.58, .74):
                out.append((box(.10, .06, .012, R(.004), at=(u, y, zr - .342), seg=6), "tail" if u < .7 else "amber", False, MID))
        out.append((tube([(.555, .55, zr - .05), (.555, .75, zr - .07), (.555, 1.80, zr - .07), (.555, 1.95, zr - .02)], .016, 8 if near else 5), "chrome", False, MID))
        for i, y in enumerate((1.50, 1.36, 1.22)):
            out.append((M.sphere(.050, 14 if near else 7).scale((1, 1, .5)).translate((.72, y, zr - .008)), ("tail_lit", "amber", "tail")[i], False, MID)); out.append((lathe([(.046, -.01), (.062, -.01), (.062, .012), (.046, .012)], 20).rotate((0, 90, 0)).translate((.72, y, zr - .004)), "chrome", False, NEAR))
        for a, c, y in ((.90, .98, 1.13), (.74, .88, 1.03), (.60, .78, .93)):  # bars that sweep round its corner
            out.append((tube([(W + .014, y, zr + .50), (W + .014, y, zr + .06), (W - .03, y, zr - .02), (.60, y, zr - .03)], .010, 6), "chrome", False, NEAR))
        out.append((box(.34, .30, .010, 0, at=(.70, .27, ax[1] - r - .13)), "white", False, MID)); out.append((box(.26, .34, .010, 0, at=(.79, .36, 1.10)), "white", False, MID))
        # ---- inside: benches down both sides, their backs, a rail to hold on by, a mat of chequered steel
        if not far:
            out.append((box(.40, .10, 3.55, R(.03), at=(.64, .945, -1.85), seg=6), "seat", False, MID)); out.append((box(.05, .30, 3.55, R(.02), at=(.815, 1.13, -1.85), seg=6), "seat", False, MID)); out.append((box(.36, .32, 3.50, 0, at=(.66, .74, -1.85)), "paint2", False, MID))
            out.append((tube([(.26, 1.93, .1), (.26, 1.93, -3.55)], .014, 6), "chrome", False, MID))
            out.append((box(1.70, .50, .03, 0, at=(0, 1.06, .08)), "paint2", True, MID))
            out.append((tube([(.80, .90, .98), (.80, 1.24, .98)], .010, 6), "chrome", False, NEAR))
        out.append((box(1.56, .10, .16, R(.03), at=(0, 1.235, 1.04), seg=6), "paint2", True, MID))
        for i, z in enumerate((-.35, -.85, -1.32, -1.80, -2.28, -2.75, -3.2)):  # most of its seats taken
            for s in (1, -1):
                if (i * 5 + s * 3) % 7 in (1, 4) or (k.lod == MID and i % 2):
                    continue
                out += rider(k, s * .66, .99, z + s * .06, -90 * s, ("cloth", "cloth2", "cloth3", "cloth2")[(i * 3 + s + 1) % 4])
        out += rider(k, -.40, 1.0, .42, 0, "cloth2")
        return out
    ring = lambda u, y, q: CS.circle(q, 40).translate((u, y))
    trims = [("side", rect(1.06, 1.955, zr - .1, 2.03), 0, "paint2", 0)] + [("side", band([(.95, y), (zr + .02, y)], t), 0, "chrome", 0) for y, t in ((1.188, .020), (1.012, .012), (.560, .014))]
    fender = poly([(-1.20, .47), (-1.22, .80), (-1.34, .97), (-1.60, 1.055), (-2.05, 1.06), (-2.45, .98), (-2.86, .78), (-3.10, .62), (-3.10, .47)], .10)
    patches = [("side", rect(1.0, 1.03, zr - .1, 1.17), 0, "paint2", 0), ("side", grow(fender, .016), 0, "chrome", 0), ("side", fender, 0, "paint2", 0), ("side", rect(.94, 1.04, zr, 1.16), 0, "white", 0), ("side", CS.batch_boolean([poly([(z - .115, 1.10), (z, 1.157), (z + .115, 1.10), (z, 1.043)]) for z in np.arange(-3.55, .9, .26)], mf.OpType.Add), 0, "paint2", 0),
               ("side", band([(.98, .60), (.55, .60), (.32, .80), (.10, .97), (-1.10, .97)], .030), 0, "paint2", 0), ("side", rect(-.06, .605, -1.12, .87), 0, "chrome", 0), ("side", rect(-.075, .62, -1.105, .855), 0, "white", 0)] + trims
    d = design(kind="minibus", year=1978, till=2019, where="PH", share=1, body=b, wheelX=.875, high=2.24, belt_y=belt, nose_y=.9, tail_y=1.0, grid=.012, most=.35, tris=(900, 2600, 6500), wheels=["w_steel", "w_hub"], cabin=(1.10, zr + .02, .60), liner=1.98, wall=.4,
               first=opened([("side", door), ("side", CS.batch_boolean(long_ + small_ + [corner], mf.OpType.Add)), ("tail", way)]), band=[],
               screens=[("front", [(-.72, 1.325), (.72, 1.325), (.70, 1.86), (-.70, 1.86)], .05, "glass", .03)],
               patches=patches, lamps=[dict(at="nose", p=ring(.375, .975, .082), mat="reflector", deep=.055, bits=[("bowl", .375, .975, .076, .03, 1)])], gaps=[("nose", [(-.1, 1.095), (.6, 1.095)], .01), ("side", [(2.25, .98), (1.30, .98)], .01)], extras=extras,
               seats=[(.44, 1.0, .46, .52, .40)], wheel=(.40, 1.33, .82), driver=(.40, 1.0, .42), modern=False, plates=(.575, .41), creases=[])
    d.plate_nose = [.575, 2.572, 0]; d.plate_tail = [.41, zr - .345, 0]
    d.head, d.taillight = (.375, .975), (.72, 1.36)
    return d


def danfo():
    """The yellow van that carries Lagos: a box of the eighties with its engine under the back seat, a flat face with round lamps in a black grille, and a door along its side
    that is never shut, even while it runs."""
    zf, zr, H, half, belt, sill = 2.20, -2.33, 1.93, .92, 1.205, .33
    ax, r = (1.23, -1.23), .325
    lines = [("side", band([(1.96, y), (zr + .12, y)], .030), 0, "paint2", 0) for y in (1.045, .985)] + [("tail", band([(-.2, y), (.80, y)], .030), 0, "paint2", 0) for y in (1.045, .985)]
    door = poly([(1.80, 1.14), (1.60, 1.10), (1.60, .84), (1.42, .70), (1.30, .39), (.74, .39), (.74, 1.76), (1.42, 1.76)], .04)
    band_ = [([(1.80, 1.225), (1.405, 1.715), (.80, 1.715), (.80, 1.225)], .05), ([(.62, 1.225), (.62, 1.70), (-.47, 1.70), (-.47, 1.225)], .07), ([(-.62, 1.225), (-.62, 1.70), (-1.50, 1.70), (-1.66, 1.225)], .07)]
    panes = [([(1.72, 1.25), (1.385, 1.69), (.83, 1.69), (.83, 1.25)], .04), ([(.59, 1.255), (.59, 1.67), (.08, 1.67), (.08, 1.255)], .04), ([(.045, 1.255), (.045, 1.67), (-.44, 1.67), (-.44, 1.255)], .04), ([(-.65, 1.255), (-.65, 1.67), (-1.475, 1.67), (-1.62, 1.255)], .04)]

    def extras(k):
        near, out = k.lod == NEAR, []
        R = lambda v: v if near else 0
        for z, s, a, c in ((zf, 1, .355, .475), (zr, -1, .355, .485)):  # bumpers of painted steel, long since grey
            out.append((M.batch_hull([box(1.70, c - a, .03, R(.012), at=(0, (a + c) / 2, z + s * .095)), box(1.80, c - a - .02, .05, R(.012), at=(0, (a + c) / 2, z + s * .02))]), "alloy", True, FAR))
            out.append((box(1.62, .018, .012, 0, at=(0, (a + c) / 2, z + s * .112)), "gap", True, NEAR))
        out.append((tube([(.90, 1.24, 1.78), (1.03, 1.27, 1.74)], .010, 5), "plastic", False, MID)); out.append((box(.13, .20, .045, R(.018), at=(1.06, 1.33, 1.73)), "plastic", False, FAR)); out.append((box(.11, .175, .004, 0, at=(1.06, 1.33, 1.704)), "mirror", False, NEAR))
        for u in (-.62, .06):
            out.append((tube([(u, 1.205, 2.135), (u + .30, 1.235, 2.11), (u + .56, 1.265, 2.085)], .008, 5), "plastic", True, NEAR))
        # the door on the kerb's side, slid back over the window behind it, out of the way of whoever gets in
        x = -half
        slab = side(poly([(-.52, .40), (-.52, 1.735), (-1.56, 1.735), (-1.60, 1.20), (-1.60, .82), (-1.48, .74), (-.98, .74), (-.86, .56), (-.80, .40)], .05), x - .050, x - .012)
        pane = poly([(-.60, 1.255), (-.60, 1.67), (-1.46, 1.67), (-1.52, 1.255)], .04)
        out.append((slab - side(pane, x - .3, x + .3), "paint", True, FAR)); out.append((side(pane, x - .034, x - .028), "glass", True, FAR))
        for y in (1.045, .985):
            out.append((box(.004, .030, 1.06, 0, at=(x - .051, y, -1.07)), "paint2", True, MID))
        out.append((box(.02, .03, 2.0, 0, at=(x - .012, 1.115, -1.2)), "plastic", True, NEAR)); out.append((box(.03, .03, .13, R(.008), at=(x - .062, 1.10, -.64)), "plastic", True, MID))
        if k.lod >= MID:
            out += rider(k, .50, .88, -.20, 0, "cloth2") + rider(k, .02, .88, -.18, 8, "cloth3") + rider(k, -.50, .88, -.18, -14, "cloth2") + rider(k, .28, .88, -1.12, 0, "cloth3") + rider(k, -.30, .88, -1.12, 0, "cloth") + rider(k, -.42, .98, .90, 0, "cloth3")
        return out
    ring = lambda u, y, q: CS.circle(q, 40).translate((u, y))
    lamp = dict(at="nose", p=ring(.645, .865, .098), mat="reflector", deep=.055, bits=[("bowl", .645, .865, .090, .03, 1)])
    turn = dict(at="nose", p=rect(.62, .555, .80, .63), r=.008, mat="amber", deep=.02)
    tails = [dict(at="tail", p=rect(.735, .72, .875, .955), r=.012, panes=[("amber", rect(.73, .875, .88, .96)), ("tail_lit", rect(.73, .79, .88, .87)), ("reverse", rect(.73, .72, .88, .785))])]
    d = coach("minibus", 1984, zf=zf, zr=zr, axle=ax, r=r, tw=.195, half=half, H=H, sill=sill, belt=belt, head=1.74, lean=.72, nose_y=.75, plan=(.07, .09, 6), k_side=.13,
              front=[(.31, zf - .09), (.42, zf - .02), (.62, zf), (.95, zf - .01), (1.10, zf - .035), (1.17, zf - .075), (1.24, zf - .145), (1.74, zf - .56), (1.86, zf - .72), (H, zf - 1.0)],
              tail=[(sill, zr + .07), (.42, zr + .01), (.7, zr), (1.10, zr + .012), (1.22, zr + .035), (1.72, zr + .20), (1.86, zr + .32), (H, zr + .55)], section=[(sill, .055), (.42, .018), (.62, .004), (.95, 0), (1.09, .004), (1.13, .022), (1.22, .035), (1.72, .125), (H, .20)],
              share=1, where="NG", till=2003, right=dict(first=opened([("side", poly([(.69, .37), (.69, 1.755), (-.48, 1.755), (-.48, .37)], .05))])), wall=.45, wheels=["w_steel", "w_hub"], grid=.011, cabin=(zf - .22, zr + .55, .55), liner=1.80, band=band_, panes=panes,
              screens=[("front", [(-.735, 1.245), (.735, 1.245), (.665, 1.735), (-.665, 1.735)], .08, "glass", .022), ("rear", [(-.62, 1.27), (.62, 1.27), (.56, 1.66), (-.56, 1.66)], .08, "glass", .022)],
              patches=lines + [("nose", rect(-.3, .765, .775, .965), 0, "plastic", .008), ("side", poly([(-1.72, 1.235), (-1.565, 1.70), (-1.70, 1.70), (-1.90, 1.235)], .02), 0, "plastic", .010), ("nose", rect(.05, .99, .09, 1.18), 0, "paint2", 0)],
              grilles=[dict(p=rect(-.3, .775, .52, .955), r=.006, n=6, t=.011, mat="plastic", deep=.035), dict(p=rect(-.3, .555, .56, .675), r=.008, n=4, t=.012, mat="plastic", frame="plastic", fw=.012, deep=.035)],
              lamps=[lamp, turn, *tails], gaps=[("side", door), ("side", poly([(.69, .39), (.69, 1.76), (-.50, 1.76), (-.50, .39)], .04)), ("tail", poly([(-.2, .73), (.70, .73), (.70, 1.76), (-.2, 1.76)], .04), .01), ("side", [(1.40, 1.835), (-1.55, 1.835)], .01)], handles=[(.86, 1.115, "plastic")], extras=extras,
              seats=[(.98, .98, .46, .60, .42), (-.10, .88, 1.36, .50, 0), (-1.02, .88, 1.36, .50, 0)], dash=(1.50, 1.18, .78), wheel=(.42, 1.20, 1.36), driver=(.42, .98, .98), modern=False, plates=(.70, .70), creases=[])
    d.high = H
    d.plate_nose = [1.03, zf + .0, -.10]
    d.head, d.taillight = (.645, .865), (.80, .83)
    return d


def motorcycle(k, X, zf, zr, r):
    """A small workhorse of a motorcycle, nose ahead, its middle at X and its axles at zf and zr; without its wheels, which turn."""
    near, far, out = k.lod == NEAR, k.lod == FAR, []
    n = 10 if near else 5
    put = lambda m, mat, least=MID: out.append((m.translate((X, 0, 0)), mat, True, least))
    ball = lambda r, at: M.sphere(1, 20 if near else 8).scale(r).translate(at)
    head = np.array((0, .92, zf - .30))  # of the forks
    if far:
        put(M.batch_hull([box(.16, .24, .05, 0, at=(0, .80, zf - .42)), box(.20, .10, .05, 0, at=(0, .74, zr + .1))]), "paint2", FAR)
        put(M.batch_hull([box(.20, .08, .1, 0, at=(0, .80, zr + .52)), box(.18, .06, .1, 0, at=(0, .80, zr - .12))]), "plastic", FAR)
        put(box(.22, .34, .36, 0, at=(0, .46, (zf + zr) / 2 + .02)), "steel", FAR); put(M.batch_hull([box(.18, .05, .05, 0, at=(0, r, zf)), box(.18, .05, .05, 0, at=tuple(head))]), "steel", FAR)
        put(box(.17, .16, .10, 0, at=(0, .90, zf - .15)), "reflector", FAR); put(box(.70, .035, .035, 0, at=(0, 1.02, zf - .36)), "plastic", FAR)
        return out
    # ---- forks and their yokes, a mudguard that follows the wheel, spindle
    for e in (-1, 1):
        put(tube([(e * .085, r, zf), (e * .085, .62, zf - .15)], .027, n), "alloy"); put(tube([(e * .085, .62, zf - .15), (e * .085, .98, zf - .32)], .017, n), "chrome")
        put(tube([(e * .115, r + .02, zr), (e * .125, .70, zr + .13)], .018, n), "chrome"); put(tube([(e * .125, .42, zr + .05), (e * .125, .62, zr + .11)], .033, n), "chrome")  # shocks, their springs
        put(box(.03, .045, .60, .008 if near else 0, at=(e * .10, r + .02, zr + .26)), "gloss")
    guard = lambda z, a, c: side(band([(z + np.cos(t) * (r + .035), r + np.sin(t) * (r + .035)) for t in np.radians(np.linspace(a, c, 16 if near else 7))], .007), -.055, .055)
    put(guard(zf, 20, 150), "chrome"); put(guard(zr, 30, 190), "chrome")
    for z in (zf, zr):
        put(M.cylinder(.24, .013, .013, n, True).rotate((0, 90, 0)).translate((0, r, z)), "chrome")
    put(box(.20, .035, .08, .008 if near else 0, at=(0, .64, zf - .16)), "gloss"); put(box(.20, .03, .08, .008 if near else 0, at=(0, .965, zf - .31)), "gloss")
    # ---- frame, engine with its fins, a pipe that runs back to a long silencer, pegs, a stand
    put(tube([(0, .90, zf - .30), (0, .46, zf - .42), (0, .25, zf - .56), (0, .25, zr + .36)], .020, n), "gloss"); put(tube([(0, .88, zf - .31), (0, .74, zr + .50), (0, .74, zr - .05)], .018, n), "gloss")
    m = (zf + zr) / 2
    put(M.batch_hull([M.cylinder(.22, .105, .105, 24 if near else 8, True).rotate((0, 90, 0)).translate((0, .36, m + .06)), M.cylinder(.20, .085, .085, 24 if near else 8, True).rotate((0, 90, 0)).translate((0, .37, m - .13))]), "alloy")
    for e in (-1, 1):
        put(M.cylinder(.27, .085, .070, 24 if near else 8, True).rotate((0, e * 90, 0)).translate((0, .36, m + .06)), "steel")
    put(box(.145, .27, .14, .01 if near else 0, at=(0, .58, m + .12)), "steel")
    if near:
        for i in range(8):
            put(box(.20, .006, .19, 0, at=(0, .475 + .026 * i, m + .12)), "alloy", NEAR)
    put(tube([(-.05, .60, m + .20), (-.07, .52, m + .29), (-.10, .32, m + .26), (-.125, .23, m + .05), (-.13, .25, zr + .30)], .019, n), "chrome"); put(tube([(-.135, .26, zr + .32), (-.145, .33, zr - .22)], .038, 14 if near else 6), "chrome")
    put(box(.52, .022, .03, .006 if near else 0, at=(0, .315, m - .02)), "plastic")
    # ---- tank, side panels, a long flat seat, its tail
    tank = M.batch_hull([ball((.095, .085, .07), (0, .855, zf - .40)), ball((.135, .095, .11), (0, .865, zf - .56)), ball((.105, .070, .08), (0, .835, zf - .77)), box(.20, .05, .34, 0, at=(0, .775, zf - .57))])
    put(tank, "paint2"); put(M.cylinder(.012, .032, .032, 16 if near else 6).rotate((-90, 0, 0)).translate((0, .955, zf - .53)), "chrome")
    for e in (-1, 1):
        put(M.batch_hull([ball((.02, .09, .10), (e * .115, .64, zr + .42)), ball((.02, .06, .06), (e * .115, .66, zr + .26))]), "paint2")
        put(box(.004, .05, .20, 0, at=(e * .136, .87, zf - .57)), "white", NEAR)
    put(M.batch_hull([box(.17, .06, .10, .025 if near else 0, at=(0, .80, zf - .80)), box(.23, .075, .34, .03 if near else 0, at=(0, .805, zr + .24)), box(.19, .07, .10, .025 if near else 0, at=(0, .82, zr - .16))]), "seat")
    put(M.batch_hull([box(.17, .06, .10, 0, at=(0, .735, zr + .05)), box(.11, .05, .06, 0, at=(0, .75, zr - .24))]), "paint2")
    put(box(.10, .065, .03, .01 if near else 0, at=(0, .745, zr - .275)), "tail"); put(box(.17, .13, .006, 0, at=(0, .56, zr - .335)), "white")
    put(tube([(-.10, .76, zr - .02), (-.11, .88, zr - .16), (.11, .88, zr - .16), (.10, .76, zr - .02)], .010, 6), "chrome")
    # ---- a square lamp in a chrome ring, clocks, bars, mirrors, turn signals
    put(box(.19, .155, .10, .025 if near else 0, at=(0, .90, zf - .17)), "gloss"); put(box(.165, .13, .012, .006 if near else 0, at=(0, .90, zf - .118)), "chrome"); put(box(.15, .115, .012, .012 if near else 0, at=(0, .90, zf - .113)), "beam")
    for e in (-1, 1):
        put(M.cylinder(.05, .042, .042, 18 if near else 6).rotate((-60, 0, 0)).translate((e * .050, 1.00, zf - .28)), "gloss"); put(ball((.025, .025, .035), (e * .16, .87, zf - .22)), "amber"); put(ball((.022, .022, .032), (e * .13, .74, zr - .24)), "amber")
        put(tube([(e * .24, 1.05, zf - .39), (e * .28, 1.17, zf - .37), (e * .30, 1.20, zf - .38)], .005, 5), "chrome", NEAR); put(ball((.055, .038, .012), (e * .325, 1.225, zf - .385)), "gloss"); put(ball((.049, .033, .006), (e * .325, 1.225, zf - .397)), "mirror", NEAR)
    put(tube([(-.37, 1.02, zf - .47), (-.24, 1.05, zf - .39), (-.09, 1.00, zf - .33), (.09, 1.00, zf - .33), (.24, 1.05, zf - .39), (.37, 1.02, zf - .47)], .0125, n), "chrome")
    for e in (-1, 1):
        put(tube([(e * .27, 1.043, zf - .41), (e * .385, 1.017, zf - .48)], .018, n), "plastic")
    return out


def tricycle():
    """What takes one the last mile in the Philippines: a motorcycle with a cab of sheet metal bolted to its right side, a sloping windscreen, a bench for two, and one roof over them and
    whoever rides. The body here is the cab's floor and its prow; the rest stands on it. The page is handed it with its middle in the middle (`shift`)."""
    X, zf, zr, r, tw = .80, .86, -.42, .30, .085  # the motorcycle: how far left of the cab, its axles, its tyres
    F, B, W, H = .66, -.88, .50, 1.83  # the cab
    b = Body(zf=F, zr=B, axles=(zf, zr), wheel=(r, tw), soft=.1, power=6, drop=.012, k_side=.03, k_end=.03, k_corner=.05, flare=(0, .1), top=[(F, .80), (.40, .80), (.38, .79), (.36, .42), (B + .05, .42), (B, .42)],
             half=[(F, .40), (.35, W - .01), (.2, W), (B, W)], section=[(.24, .03), (.32, .004), (.45, 0), (.9, .02)], nose=[(.24, F - .14), (.45, F), (.62, F + .005), (.80, F - .05)], tail=[(.24, B + .02), (.42, B)], nose_plan=(.05, .04, 5), tail_plan=(0, .01, 8), sill=.24, arch=.33)
    lean = (F - .06, .78), (.26, H - .04)  # the screen's foot and its head

    def extras(k):
        near, far, out = k.lod == NEAR, k.lod == FAR, []
        R = lambda v: v if near else 0
        add = lambda m, mat, whole=False, least=MID: out.append((m, mat, whole, least))
        # ---- a sheet that leans from (z, y) to (z, y): drawn flat, u across and v up it
        def sheet(c, a, e, t=.012):
            a, e = np.array(a, float), np.array(e, float); d = (e - a) / np.linalg.norm(e - a)
            return c.extrude(t).transform(np.array([[1, 0, 0, 0], [0, d[1], -d[0], a[1]], [0, d[0], d[1], a[0]]], float))
        L = float(np.hypot(lean[1][0] - lean[0][0], lean[1][1] - lean[0][1]))
        front = poly([(-.41, 0), (.41, 0), (W, L), (-W, L)], R(.03)); pane = poly([(-.355, .33), (.355, .33), (.42, L - .10), (-.42, L - .10)], R(.06))
        add(sheet(front - pane, *lean), "paint", True, FAR); add(sheet(pane, *lean, .005), "glass", True, FAR)
        if near:
            add(sheet(pane.offset(.018, mf.JoinType.Round) - pane, *lean, .018), "chrome", True, NEAR)
        # the back, with a window
        back = (B + .02, .42), (B + .10, H - .04); L2 = float(np.hypot(back[1][0] - back[0][0], back[1][1] - back[0][1]))
        hole = poly([(-.33, .74), (.33, .74), (.31, 1.12), (-.31, 1.12)], R(.07))
        add(sheet(poly([(-W, 0), (W, 0), (W - .01, L2), (-W + .01, L2)]) - hole, *back), "paint", True, FAR); add(sheet(hole, *back, .005), "tinted", True, MID)
        # its sides: a quarter behind the bench with a small round-cornered window, a narrow one behind the screen, and between them nothing
        rear = poly([(B + .02, .42), (B + .10, H - .04), (-.44, H - .04), (-.34, 1.18), (-.40, .86), (-.24, .62), (-.24, .42)], R(.06)); eye = poly([(-.75, 1.20), (-.73, 1.50), (-.53, 1.50), (-.47, 1.20)], R(.05))
        add(side(rear - eye, W - .016, W - .002), "paint", False, FAR); add(side(eye, W - .012, W - .008), "tinted", False, MID)
        fore = poly([(lean[0][0] - .01, .79), (lean[1][0] - .01, H - .04), (lean[1][0] - .11, H - .04), (.36, .98), (.30, .60), (.30, .42), (.42, .42)], R(.04))
        add(side(fore, W - .06, W - .046), "paint", False, FAR)
        add(tube([(W - .03, .44, .30), (W - .03, .60, .30), (W - .03, .98, .35), (W - .03, H - .06, .16)], .012, 8 if near else 4), "chrome"); add(tube([(W - .005, .44, -.24), (W - .005, .62, -.24), (W - .005, .86, -.40), (W - .005, 1.18, -.34), (W - .005, H - .06, -.44)], .012, 8 if near else 4), "chrome")
        # ---- the roof goes on over whoever rides: a shallow lid with a lip all round, a rack of tubes on it
        x0, x1, z0, z1 = -W - .05, X + .30, B - .10, .46
        lid = lambda y, i, h: box(x1 - x0 - 2 * i, h, z1 - z0 - 2 * i, 0, at=((x0 + x1) / 2, y, (z0 + z1) / 2))
        add(M.batch_hull([lid(H - .035, 0, .02), lid(H + .015, .05, .02)]), "paint", True, FAR); add(M.batch_hull([lid(H - .055, .012, .01), lid(H - .045, .012, .01)]), "liner", True, MID)
        for z in (z0, z1):
            add(box(x1 - x0, .13, .012, 0, at=((x0 + x1) / 2, H - .085, z)), "paint2", True, FAR)
        for x in (x0, x1):
            add(box(.012, .13, z1 - z0, 0, at=(x, H - .085, (z0 + z1) / 2)), "paint2", True, FAR); add(box(.018, .122, .74, 0, at=(x, H - .085, -.18)), "white", True, MID)
        for y in (H - .148, H - .022):
            add(tube([(x0, y, z0), (x1, y, z0), (x1, y, z1), (x0, y, z1), (x0, y, z0)], .008, 5), "chrome", True, NEAR)
        for x in np.linspace(x0 + .12, x1 - .12, 6):
            add(tube([(x, H + .03, z0 + .12), (x, H + .085, z0 + .16), (x, H + .085, z1 - .22), (x, H + .03, z1 - .18)], .009, 5), "chrome", True, NEAR)
        for z in (z0 + .16, z1 - .22):
            add(tube([(x0 + .12, H + .085, z), (x1 - .12, H + .085, z)], .009, 5), "chrome", True, NEAR)
        # what carries it on the rider's side: a post from behind the seat, one that leans up from the prow
        add(tube([(X + .22, H - .05, z0 + .10), (X + .20, .95, z0 + .08), (X + .13, .72, zr - .10)], .013, 8 if near else 4), "chrome", True, FAR); add(tube([(W - .03, .92, F - .10), (X - .10, 1.22, F - .06), (X + .24, H - .05, z1 - .06)], .013, 8 if near else 4), "chrome", True, MID)
        # ---- what bolts the two together
        for z, y in ((.36, .33), (-.30, .33), (-.62, .40)):
            add(tube([(W - .05, y, z), (X - .02, y, z)], .018, 6), "gloss", True, MID)
        # ---- bumper of tubes, a step, lamps on the prow, a skirt behind, a rack
        for y in (.27, .36):
            add(tube([(-.44, y, F - .16), (-.38, y, F + .05), (.38, y, F + .05), (.44, y, F - .16)], .016, 8 if near else 4), "chrome", True, FAR if y > .3 else MID)
        add(box(.10, .02, .50, R(.006), at=(-W - .04, .25, .04)), "steel", True, MID)
        for u in (-.32, .32):
            add(M.sphere(.058, 16 if near else 7).scale((1, 1, .8)).translate((u, .875, F - .03)), "chrome", True, MID); add(M.sphere(.050, 16 if near else 7).scale((1, 1, .35)).translate((u, .875, F + .008)), "reflector", True, MID)
            add(box(.02, .06, .02, 0, at=(u, .815, F - .06)), "chrome", True, NEAR)
        add(box(.60, .150, .014, R(.004), at=(0, .62, F + .010)), "chrome", True, MID); add(box(.555, .142, .02, 0, at=(0, .62, F + .013)), "white", True, FAR)
        add(box(1.02, .10, .05, R(.012), at=(0, .36, B - .03)), "paint2", True, FAR)
        for u in (-.42, .42):
            add(box(.09, .055, .012, R(.004), at=(u, .37, B - .058)), "tail", True, MID)
        # ---- its own wheel, half in under a guard
        guard = band([(zr + .10 + np.cos(t) * (r + .045), r + np.sin(t) * (r + .045)) for t in np.radians(np.linspace(-4, 184, 24 if near else 8))], .010)
        add(side(guard, -W - .185, -W - .012), "paint2", True, FAR); add(tube([(-W - .20, r, zr + .10), (-W + .06, r, zr + .10)], .018, 8 if near else 4), "steel", True, MID)
        flap = side(CS.circle(r + .05, 32 if near else 10).translate((zr + .10, r)) ^ rect(-3, r, 3, 3), -W - .020, -W - .008)
        add(flap, "paint2", True, FAR)
        # ---- inside: bench, its back, a mat
        if not far:
            add(box(.92, .10, .42, R(.03), at=(0, .665, B + .37)), "seat", True); add(box(.92, .46, .08, R(.03), at=(0, 1.0, B + .14)), "seat", True); add(box(.92, .20, .38, 0, at=(0, .52, B + .37)), "paint2", True)
            add(box(.92, .008, .95, 0, at=(0, .425, -.15)), "plastic", True)
            out.extend(rider(k, -.21, .73, B + .36, 0, "cloth2") + rider(k, .22, .73, B + .36, 0, "cloth3"))
        out.extend(motorcycle(k, X, zf, zr, r))
        if not far:
            out.extend(rider(k, X, .86, -.10, 0, "cloth3", lean=5, astride=((.33, .19, zf - .45 + .10), (.24, -.53, .28))))
        return out
    d = design(kind="rickshaw", year=1990, till=2023, where="PH", share=1, body=b, wheelX=W, grid=.010, tris=(260, 500, 1600), wheels=["w_wire"], cabin=(.30, B + .1, .5), liner=1.0, band=[], patches=[], gaps=[], extras=extras, high=H, belt_y=.6, plates=(.42, .37), nose_y=.6, tail_y=.36, head=(.32, .70), taillight=(.40, .36), driver=(0, 0, 0))
    d.shift = -.24
    d.rolls = [[X + tw / 2, zf], [X + tw / 2, zr], [-W - .06 - tw, zr + .10]]
    d.more = dict(zf=zf + r, zr=B - .12, half=.95, wheelX=.72, axles=[zf, zr], head=[X - .24, .90, zf - .10], tail=[X - .24, .745, zr - .29], plates=[None, None], three=True)
    return d


def rickshaw():
    """The three-wheeled taxi of hot countries. An upright cab, taller than it is wide: a tin cowl shaped like a shield with one lamp in it, a flat windscreen that hardly leans, black oilcloth or
    yellow on square-shouldered hoops, open doorways in front, and behind them flat tin sides up to the belt. (Its first shape had a round nose and a hood that fell away forward: a beach buggy.)"""
    zf, zr, H, W, belt = 1.17, -1.30, 1.70, .635, .90
    axle, r = (.98, -.90), .21
    b = Body(zf=.70, zr=zr, axles=axle, wheel=(r, .11), soft=.1, power=6, drop=.012, k_side=.03, k_end=.03, k_corner=.05, flare=(0, .1), top=[(.70, .36), (-.44, .36), (-.54, .62), (zr + .05, .62), (zr, .62)],
             half=[(.70, W - .12), (.40, W - .025), (.2, W - .02), (zr, W - .02)], section=[(.24, .03), (.30, .004), (.45, 0), (.9, .02)], nose=[(.24, .64), (.30, .70), (.36, .69)], tail=[(.24, zr + .02), (.45, zr), (.62, zr + .01)], nose_plan=(.05, .04, 5), tail_plan=(0, .01, 8), sill=.24, arch=.275)
    foot, brow = (.955, belt + .005), (.80, 1.555)  # the windscreen, (z, y)

    def extras(k):
        near, far, out = k.lod == NEAR, k.lod == FAR, []
        R = lambda v: v if near else 0
        add = lambda m, mat, whole=False, least=MID: out.append((m, mat, whole, least))
        hull = lambda *a: M.hull_points(np.concatenate([np.array(q, float) for q in a]))

        def sheet(c, a, e, t=.010):  # drawn flat, u across and v up it, and leant from (z, y) to (z, y)
            a, e = np.array(a, float), np.array(e, float); d = (e - a) / np.linalg.norm(e - a)
            return c.extrude(t).transform(np.array([[1, 0, 0, 0], [0, d[1], -d[0], a[1]], [0, d[0], d[1], a[0]]], float))
        # ---- the cowl: broad under the screen, narrower down to the wheel, bowed forward in the middle
        n = 15 if near else 7 if not far else 4
        rows = [(belt, .520, 1.035, .90), (belt - .06, .545, 1.075, .90), (.68, .535, 1.125, .92), (.50, .485, 1.150, .94), (.34, .395, 1.135, .95), (.27, .350, 1.105, .94)]
        ring = lambda y, w, zm, zc: [(e * w * np.sin(t) ** .72, y, zc + (zm - zc) * np.cos(t) ** .9) for e in (-1, 1) for t in np.linspace(0, np.pi / 2, n)]
        back = lambda y: [(e * (W - .015), y, .56) for e in (-1, 1)]
        cowl = M.batch_boolean([hull(ring(*p), back(p[0]), ring(*q), back(q[0])) for p, q in zip(rows, rows[1:])], mf.OpType.Add)
        well = M.cylinder(.25, r + .075, r + .075, 28 if near else 12, True).rotate((0, 90, 0)).translate((0, r + .01, axle[0]))
        legs = box(2 * W - .16, .60, .62, 0, at=(0, .66, .56))  # the driver's feet go in behind it
        add(cowl - well - legs, "paint", True, FAR)
        if near:  # a pressed line along its top, and a rib down either cheek
            add(tube([(x, y, z + .004) for x, y, z in sorted(ring(belt - .06, .545, 1.075, .90))], .007, 6), "paint", True, NEAR)
        # ---- mudguard, fork, bumper of tube
        guard = band([(axle[0] + np.cos(t) * (r + .038), r + np.sin(t) * (r + .038)) for t in np.radians(np.linspace(-8, 150, 20 if near else 8))], .010)
        add(side(guard, -.085, .085), "plastic", True, FAR)
        add(tube([(.085, r, axle[0]), (.085, .46, axle[0] - .06)], .020, 8 if near else 4), "steel", True, MID); add(tube([(-.085, r, axle[0]), (-.085, .46, axle[0] - .06)], .020, 8 if near else 4), "steel", True, MID)
        add(tube([(-.36, .33, 1.06), (-.30, .315, 1.20), (.30, .315, 1.20), (.36, .33, 1.06)], .013, 8 if near else 4), "gloss", True, MID)
        # ---- windscreen: a flat pane in black rubber, a tin frame, a wiper
        L = float(np.hypot(brow[0] - foot[0], brow[1] - foot[1]))
        frame, pane = poly([(-.525, 0), (.525, 0), (.575, L), (-.575, L)], R(.05)), poly([(-.475, .055), (.475, .055), (.520, L - .055), (-.520, L - .055)], R(.06))
        add(sheet(frame - pane, foot, brow, .022), "paint", True, FAR); add(sheet(pane, foot, brow, .006), "glass", True, FAR)
        if near:
            add(sheet(pane.offset(.014, mf.JoinType.Round) - pane.offset(-.008, mf.JoinType.Round), foot, brow, .026), "rubber", True, NEAR)
            at = lambda u, v, o=.03: (u, foot[1] + v * (brow[1] - foot[1]) / L, foot[0] + v * (brow[0] - foot[0]) / L + o)
            add(tube([at(-.02, .03), at(.20, .40)], .006, 5), "plastic", True, NEAR); add(tube([at(.03, .12), at(.30, .52)], .005, 5), "rubber", True, NEAR)
        # ---- the sides behind the doorway, flat, with the wheel let in; the back; a moulding along the belt
        rear = poly([(zr + .015, .24), (zr + .015, belt), (-.40, belt), (-.36, .80), (-.40, .52), (-.36, .36), (-.36, .24)], R(.05)) - CS.circle(r + .062, 40 if near else 14).translate((axle[1], r))
        add(side(rear, W - .012, W), "paint", False, FAR)
        lip = band([(axle[1] + np.cos(t) * (r + .070), r + np.sin(t) * (r + .070)) for t in np.radians(np.linspace(2, 178, 24 if near else 8))], .018)
        add(side(lip, W - .012, W + .018), "paint", False, MID)
        add(rim_box(W - .004, .26, belt, zr - .006, zr + .02, R(.012)), "paint", True, FAR)
        add(box(.016, .030, -zr - .42, R(.006), at=(W + .002, belt - .01, (zr - .40) / 2)), "rubber", False, MID); add(box(2 * W, .030, .016, R(.006), at=(0, belt - .01, zr - .008)), "rubber", True, MID)
        add(box(.05, .045, .96, R(.01), at=(W - .03, .315, .13)), "plastic", False, FAR)  # the step under the doorway
        # ---- the hood: oilcloth over square-shouldered hoops
        m = 6 if near else 3

        def hoop(z, w, low, top, s=.13):
            a = np.linspace(0, np.pi / 2, m)
            half = [(w, low, z), *((w - s + s * np.cos(t), top - .035 - s + s * np.sin(t), z) for t in a), *((u * (w - s), top - .035 * u * u, z) for u in (.75, .5, .25, 0))]  # (nearly flat over the middle)
            return [(e * x, y, q) for e in (-1, 1) for x, y, q in half]
        hoops = [hoop(.845, .585, 1.500, 1.600, .07), hoop(.74, .605, 1.460, 1.655, .10), hoop(.45, .625, 1.440, 1.685), hoop(.05, .638, 1.440, H), hoop(-.62, .640, 1.440, H), hoop(-1.02, .640, 1.440, 1.690), hoop(-1.20, .632, 1.440, 1.655, .14), hoop(-1.275, .612, 1.400, 1.575, .13)]
        lid = M.batch_boolean([hull(p, q) for p, q in zip(hoops, hoops[1:])], mf.OpType.Add)
        add(lid - lid.translate((0, -.030, 0)).scale((.975, 1, .985)), "canvas", True, FAR)
        # what of it hangs down behind the bench, a small window on either side and one in the back
        eye = poly([(-1.08, 1.12), (-1.08, 1.34), (-.80, 1.34), (-.80, 1.12)], R(.04))
        flank = poly([(zr + .012, belt - .02), (zr + .050, 1.47), (-.50, 1.47), (-.43, 1.30), (-.42, belt - .02)], R(.03))
        add(side(flank - eye, W - .010, W + .004), "canvas", False, FAR); add(side(eye, W - .006, W - .002), "tinted", False, MID)
        up = float(np.hypot(.045, 1.47 - belt + .02)); hole = poly([(-.26, .20), (.26, .20), (.26, .42), (-.26, .42)], R(.04))
        add(sheet(poly([(-W, 0), (W, 0), (W - .02, up), (-W + .02, up)]) - hole, (zr - .004, belt - .02), (zr + .041, 1.47)), "canvas", True, FAR); add(sheet(hole, (zr, belt - .02), (zr + .045, 1.47), .005), "tinted", True, MID)
        if near:  # the hoops show through it, and its hem is bound
            for z, w, low, top in ((.28, .636, 1.44, 1.693), (-.28, .642, 1.44, H + .001), (-.80, .643, 1.44, 1.697)):
                a = [(x, y, z) for x, y, _ in sorted(hoop(z, w, low, top), key=lambda p: np.arctan2(p[0], p[1] - 1.2))]
                add(tube(a, .007, 5), "canvas", True, NEAR)
            add(tube([(.640, 1.442, -.46), (.632, 1.442, .30), (.607, 1.457, .70), (.588, 1.500, .84)], .009, 6), "trim", False, NEAR)
        add(box(2 * W - .10, .012, 1.00, 0, at=(0, .372, .08)), "rubber", True, MID)  # a mat
        # ---- its posts: beside the screen, and where the bench begins
        add(tube([(.560, belt - .02, .90), (.600, 1.20, .84), (.600, 1.47, .77)], .016, 8 if near else 4), "paint", False, FAR); add(tube([(W - .02, .36, .56), (W - .015, .70, .60), (.590, belt, .80)], .016, 8 if near else 4), "paint", False, MID)
        add(tube([(W - .02, belt - .02, -.41), (W - .02, 1.30, -.42), (W - .02, 1.47, -.49)], .015, 8 if near else 4), "gloss", False, FAR)
        # ---- inside: a bench with its back, the driver's seat, a bar between them, handlebars on a column, a meter
        add(box(1.16, .13, .46, R(.04), at=(0, .665, -.78)), "seat", True, FAR); add(box(1.16, .46, .10, R(.04), at=(0, .98, -1.13)), "seat", True, FAR); add(box(1.16, .30, .04, 0, at=(0, .46, -.535)), "paint", True, MID)
        add(box(.54, .11, .34, R(.04), at=(0, .595, .10)), "seat", True, MID); add(box(.46, .24, .30, 0, at=(0, .43, .10)), "paint", True, MID)
        add(tube([(-.56, .36, -.12), (-.56, 1.02, -.14), (.56, 1.02, -.14), (.56, .36, -.12)], .015, 8 if near else 4), "chrome", True, MID)
        add(tube([(0, .42, .82), (0, .98, .60)], .024, 8 if near else 4), "plastic", True, MID); add(tube([(-.32, .975, .50), (-.12, 1.00, .59), (.12, 1.00, .59), (.32, .975, .50)], .014, 8 if near else 4), "plastic", True, MID)
        add(box(.14, .10, .08, R(.012), at=(-.42, 1.00, .84)), "gloss", True, MID)
        # ---- one lamp in a bright ring, a blinker on either cheek, mirrors on stalks
        add(M.cylinder(.055, .108, .100, 30 if near else 10).translate((0, .690, 1.100)), "chrome", True, MID); add(M.sphere(.090, 24 if near else 10).scale((1, 1, .40)).translate((0, .690, 1.150)), "beam", True, FAR)
        add(M.sphere(.036, 14 if near else 7).scale((1, 1, .7)).translate((.335, .690, 1.062)), "amber", False, MID)
        add(tube([(.560, 1.02, .90), (.665, 1.10, .93), (.690, 1.16, .92)], .006, 6), "gloss", False, MID); add(box(.115, .150, .022, R(.02), at=(.715, 1.215, .915), seg=8), "gloss", False, MID); add(box(.095, .130, .006, R(.002), at=(.715, 1.215, .901)), "mirror", False, NEAR)
        # ---- behind: lamps at the corners, slits for the motor to breathe, a bar
        add(box(.080, .130, .030, R(.008), at=(.545, .700, zr - .014), seg=5), "tail", False, FAR); add(box(.080, .055, .030, R(.008), at=(.545, .600, zr - .014), seg=5), "amber", False, MID)
        if not far:
            for y in np.linspace(.62, .76, 6):
                add(box(.52, .012, .010, 0, at=(0, y, zr - .006)), "seam", True, MID)
        add(tube([(-.58, .30, zr + .06), (-.54, .29, zr - .05), (.54, .29, zr - .05), (.58, .30, zr + .06)], .017, 8 if near else 4), "gloss", True, MID)
        if not far:
            out.extend(rider(k, 0, .67, .10, 0, "cloth2", astride=((.27, .31, .41), (.17, -.26, .38))))
        return out
    d = design(kind="rickshaw", year=2014, body=b, wheelX=.565, grid=.010, tris=(260, 500, 1600), wheels=["w_steel"], cabin=(.30, zr + .1, .3), liner=1.0, band=[], patches=[], gaps=[], extras=extras, high=H, belt_y=.6, plates=(.28, .42), nose_y=.28, tail_y=.45, head=(.0, .28), taillight=(.545, .700),
               driver=(0, 0, 0), where=None, more=dict(second="#1b1a19", zf=zf, zr=zr - .05, half=W + .015, wheelX=.565, axles=list(axle), head=[.009, .690, 1.17], tail=[.545, .700, zr - .03], plates=[[.475, 1.160, -.02], [.440, zr - .012, 0]], three=True))
    d.three = True
    return d


KINDS = {f.__name__: f for f in (rickshaw, jeepney, danfo, tricycle)}
