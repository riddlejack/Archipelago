"""What works for its living: lorries, buses, trams, three-wheelers. A box on wheels is still a body out of curves (vehicles_shape.py), only flatter."""
from __future__ import annotations

import numpy as np

from vehicles import FAR, MID, NEAR
from vehicles_cars import ADD, car, face_square, face_van, rect
from vehicles_kinds import design, grow
from vehicles_old import OLD, PLAN
from vehicles_shape import CS, M, Body, box, mf, poly, tube


def rim_box(x, y0, y1, z0, z1, r=.03):
    """A box from its bounds, the left half's side at x."""
    return box(2 * x, y1 - y0, z1 - z0, r, at=(0, (y0 + y1) / 2, (z0 + z1) / 2), seg=8)


def cargo(k, x, y0, y1, z0, z1, skin="box", ribs=1.18, door="roll"):
    """The box of a lorry: panels between aluminium rails, seams, a door behind, lamps along its edges."""
    near, far = k.lod == NEAR, k.lod == FAR
    out = [(rim_box(x, y0, y1, z0, z1, .035 if near else 0), skin, False, FAR)]
    for y, h in ((y0 + .05, .12), (y1 - .049, .09)):  # just under the roof, or the two would fight for it
        out.append((box(2 * x + .014, h, z1 - z0 + .010, .008 if near else 0, at=(0, y, (z0 + z1) / 2)), "alloy", False, FAR if y < (y0 + y1) / 2 else MID))
    for z in (z0 + .035, z1 - .035):
        out.append((box(2 * x + .018, y1 - y0 - .01, .085, .008 if near else 0, at=(0, (y0 + y1) / 2, z)), "alloy", False, MID))
    if near:
        n = max(1, round((z1 - z0) / ribs))
        for i in range(1, n):
            out.append((box(2 * x + .008, y1 - y0 - .22, .035, 0, at=(0, (y0 + y1) / 2, z0 + (z1 - z0) * i / n)), skin, False, NEAR))
    # behind: a roller door in slats, or two leaves with their bars
    w, a, b = x - .10, y0 + .16, y1 - .14
    if door == "roll":
        n = 9
        for i in range(n if near else 1):
            h = (b - a) / (n if near else 1)
            out.append((box(2 * w, h - (.012 if near else 0), .020, .006 if near else 0, at=(0, a + h * (i + .5), z0 - .004)), "white", False, MID))
        out.append((box(.34, .05, .03, 0, at=(0, a + .12, z0 - .018)), "steel", False, NEAR))
    else:
        out.append((box(w - .01, b - a, .02, 0, at=(w / 2 + .003, (a + b) / 2, z0 - .004)), "white", False, MID))
        for u in (.16, .42):
            out.append((M.cylinder(b - a + .1, .014, .014, 8).rotate((-90, 0, 0)).translate((u, a - .05, z0 - .032)), "chrome", False, NEAR))
    for u in (0, .12, x - .10):
        out.append((box(.055, .026, .02, 0, at=(u, y1 - .045, z0 - .012)), "tail_lit", False, NEAR))
        out.append((box(.055, .026, .02, 0, at=(u, y1 - .045, z1 + .012)), "amber", False, NEAR))
    for z in np.linspace(z0 + .25, z1 - .25, 4):
        out.append((box(.02, .026, .06, 0, at=(x + .006, y0 + .05, z)), "amber", False, NEAR))
    return out


def chassis(k, x, y, z0, z1, axle, r, tank=True):
    """Rails, mudguards, a tank, and the bar that keeps cars from going under."""
    out = [(box(.09, .22, z1 - z0, 0, at=(.40, y, (z0 + z1) / 2)), "under", False, MID),
           (box(2 * x - .1, .11, .06, .01 if k.lod == NEAR else 0, at=(0, y - .16, z0 + .10)), "plastic", False, FAR),
           (box(.05, .30, .05, 0, at=(.5, y - .02, z0 + .12)), "under", False, MID),
           (box(.30, .10, .03, .008 if k.lod == NEAR else 0, at=(x - .32, y - .03, z0 + .06)), "tail", False, FAR), (box(.09, .085, .012, 0, at=(x - .32, y - .03, z0 + .042)), "tail_lit", False, MID),
           (box(.09, .085, .012, 0, at=(x - .23, y - .03, z0 + .042)), "amber", False, MID), (box(.07, .085, .012, 0, at=(x - .41, y - .03, z0 + .042)), "reverse", False, MID)]
    out.append((box(.52, .46, .012, 0, at=(x - .34, r + .08, axle - r - .16)), "rubber", False, MID))
    m = (M.cylinder(.50, r + .10, r + .10, 24 if k.lod == NEAR else 10) - M.cylinder(.7, r + .075, r + .075, 24 if k.lod == NEAR else 10).translate((0, 0, -.1))).rotate((0, 90, 0)) ^ M.cube((2, .7, 2)).translate((-1, r * .35, -1))
    out.append((m.translate((x - .60, r, axle)), "plastic", False, MID))
    out.append((M.cylinder(1.9, .06, .06, 10).rotate((0, 90, 0)).translate((-.95, r, axle)), "under", True, MID))
    if tank:
        out.append((M.cylinder(.95, .25, .25, 20 if k.lod == NEAR else 8).translate((x - .34, y - .12, (axle + 1.0) / 2)), "alloy", False, MID))
    return out


def box_truck():
    """A van's cab with a box behind it."""
    z0, z1 = -4.32, .78
    return car("box_truck", 2015, zf=2.93, zr=.70, axle=(1.98, -2.35), r=.38, tw=.235, half=1.0, sill=.36, bonnet=(1.13, 1.245, 1.30), cowl=(2.30, 1.31), screen=(1.66, 2.10), peak=(1.15, 2.24), glass=((.78, 2.22), (.72, 1.4)), box2=True, back=.74, belt=((1.85, 1.23), (.75, 1.25)),
               rear_line=((.90, 1.2), (.90, 2.2)), dlo_top=2.04, face=(face_van, .92, dict(bare=False)), tail=None, pillars=(.84, None), doors=2, tuck=(.06, .06), shelf=.03, trim=None, hip=.86, plan=(.14, .20, 6), rplan=(.01, .02, 6), rump=[(.38, .78), (.46, .71), (.6, .70), (1.3, .705), (2.0, .72), (2.3, .76)], modern=False,
               rear=lambda b, hw: (None, []), creases=[], mirror=(1.72, 1.52, (.20, .38, .12), "plastic", .14), wheels=("w_truck",), roof=[(2.6, 1.02), (2.38, 1.24), (2.00, 1.72), (1.66, 2.10), (1.44, 2.21), (1.10, 2.25), (.5, 2.24)], lamp_u=.60, dash=(1.74, 1.28, .80), wheel=(.42, 1.26, 1.72), driver=(.42, .90, 1.16),
               seats=[(1.16, .90, .50, .62, .42)], plates=(.62, .74), extras=lambda k, b: cargo(k, 1.12, .98, 3.28, z0, z1) + chassis(k, 1.12, .80, z0, .9, -2.35, .38), zr_all=z0, tail_at=(.80, .77, z0 + .05), high=3.28, grid=.013)


def box_truck_old():
    """The same trade before 1996: a flat cab over its engine with a flat upright screen, oblong sealed lamps in a black strip, a bumper of painted steel, and a box on its frame."""
    z0, z1, zf, zr, half, H = -4.30, .30, 2.12, .36, .98, 2.14
    door = poly([(1.80, 1.20), (1.66, 1.99), (.62, 1.99), (.62, .72), (.98, .70), (1.04, .82), (1.80, .82)], .04)

    def extras(k):
        near = k.lod == NEAR
        out = cargo(k, 1.12, .94, 3.12, z0, z1, door="leaves") + chassis(k, 1.12, .78, z0, .3, -2.50, .37)
        out.append((box(1.92, .19, .10, .02 if near else 0, at=(0, .53, zf + .03)), "white", True, FAR))
        for e in (-1, 1):
            out.append((box(.17, .055, .012, 0, at=(e * .74, .545, zf + .082)), "amber", True, NEAR))
        out += [(box(.17, .36, .06, .02 if near else 0, at=(1.20, 1.66, zf - .10)), "plastic", False, FAR), (box(.145, .32, .004, 0, at=(1.20, 1.66, zf - .132)), "mirror", False, NEAR),
                (tube([(.95, 1.93, zf - .30), (1.20, 1.90, zf - .10), (1.20, 1.42, zf - .10), (.97, 1.34, zf - .16)], .011, 6), "steel", False, MID)]
        for u in (.08, .52):
            out.append((tube([(u, 1.235, zf - .01), (u + .36, 1.30, zf - .02)], .009, 5), "plastic", True, NEAR))
        for u in (-.5, 0, .5):  # the lamps the law wants on whatever is broader than two metres
            out.append((box(.09, .03, .04, .006 if near else 0, at=(u, H + .005, zf - .42)), "amber", True, NEAR))
        out.append((box(.05, .035, .34, .006 if near else 0, at=(half + .0, .44, 1.0)), "steel", False, NEAR))
        return out
    lamp = dict(at="nose", p=rect(.60, .775, .84, .925), r=.008, mat="reflector", deep=.05, bits=[("bowl", .72, .85, .066, .03, 1.45)])
    turn = dict(at="nose", p=rect(.852, .775, .955, .925), r=.008, mat="amber", deep=.02)
    d = coach("box_truck", 1988, zf=zf, zr=zr, axle=(1.30, -2.50), r=.37, tw=.23, half=half, H=H, sill=.44, belt=1.20, head=1.96, lean=.20, k_side=.09, plan=(.05, .07, 6), nose_y=.8, grid=.012, wheels=["w_truck"], cabin=(zf - .07, zr + .08, .80), liner=1.92,
              front=[(.42, zf - .05), (.55, zf - .01), (.80, zf), (1.12, zf - .012), (1.26, zf - .045), (1.96, zf - .20), (H - .08, zf - .32), (H, zf - .44)], band=[],
              panes=[([(1.69, 1.25), (1.57, 1.92), (.72, 1.92), (.72, 1.25)], .045)], screens=[("front", [(-.86, 1.25), (.86, 1.25), (.82, 1.93), (-.82, 1.93)], .06, "glass", .022)],
              patches=[("nose", rect(-.3, .755, .97, .945), 0, "plastic", .006), ("side", poly([(1.80, .70), (1.80, .47), (.8, .47), (.8, .70)]), 0, "plastic", 0)],
              grilles=[dict(p=rect(-.3, .785, .575, .915), r=.006, n=5, m=18, style="mesh", t=.010, t2=.006, mat="plastic", frame="steel", fw=.008, deep=.04)],
              lamps=[lamp, turn], gaps=[("side", door), ("side", [(1.36, 1.25), (1.33, 1.92)], .01), ("nose", [(-.1, 1.10), (1.1, 1.10)], .01)], handles=[(.78, 1.10, "plastic")], extras=extras,
              seats=[(1.02, 1.10, .50, .60, .46)], dash=(1.42, 1.24, .80), wheel=(.46, 1.32, 1.50), driver=(.46, 1.10, 1.02), modern=False, plates=(.53, .74), zr_all=z0, tail_at=(.80, .77, z0 + .05), creases=[])
    d.head = (.72, .85); d.high, d.taillight, d.plate_nose = 3.12, (.8, 1.0), [.53, zf + .082, 0]
    return d


def coach(kind, year, *, zf, zr, axle, r, tw, half, H, sill, belt, head, lean=.22, nose_y=.6, plan=(.10, .10, 5), front=None, power=4, k_side=.14, section=None, tail=None, **o):
    """A flat-fronted body: its screen leans back by `lean` over its height."""
    b = Body(zf=zf, zr=zr, axles=axle, wheel=(r, tw), top=[(zr, H - .03), (zr + .4, H), (zf - .5, H), (zf, H - .03)], drop=.05, power=power,
             half=[(zr, half - .035), (zr + .5, half), (zf - .9, half), (zf, half - .05)], section=section or [(sill, .035), (sill + .10, .010), (belt - .15, 0), (belt, .004), (head, .035), (H, .075)],
             nose=front or [(sill - .02, zf - .07), (sill + .10, zf - .02), (sill + .35, zf), (belt - .12, zf - .012), (belt + .1, zf - .05), (head, zf - lean), (H - .1, zf - lean - .12), (H, zf - lean - .20)],
             tail=tail or [(sill, zr + .08), (sill + .15, zr + .01), (1.0, zr), (H - .6, zr + .02), (H - .1, zr + .07), (H, zr + .14)],
             nose_plan=plan, tail_plan=(.03, .05, 6), sill=sill, k_side=k_side, k_end=.09, k_corner=.16, creases=[], flare=(0, .1))
    return design(kind=kind, year=year, body=b, wheelX=half - .02, high=H, belt_y=belt, nose_y=nose_y, tail_y=1.0, **o)


def bus():
    """A low city bus of twelve metres."""
    zf, zr, half, H, belt, head = 5.72, -6.30, 1.265, 3.05, 1.18, 2.62
    lo, hi = belt, head
    doors = (4.70, .30)
    posts = [5.55, 4.30, 2.92, 1.54, .16, -1.22, -2.60, -3.98, -5.30]
    band_ = [([(5.45, lo), (5.33, hi), (-5.36, hi), (-5.36, lo)], .07)]
    panes = [(poly([(a - .05, lo + .05), (a - .05 - (.05 if i == 0 else 0), hi - .05), (c + .04, hi - .05), (c + .04, lo + .05)], .05), 0, "tinted") for i, (a, c) in enumerate(zip(posts, posts[1:]))]

    def extras(k):
        near, out = k.lod == NEAR, []
        x = half
        # two doors on the kerb's side: a slab of glass leaves, laid over the body there
        for z in doors:
            w = 1.16
            out.append((box(.03, head - .30, w, .008 if near else 0, at=(-x + .014, .33 + (head - .30) / 2, z)), "gloss", True, FAR))
            for s in (-1, 1):
                out.append((box(.012, head - .46, w / 2 - .075, .02 if near else 0, at=(-x - .004, .33 + (head - .30) / 2, z + s * w / 4)), "gloss", True, MID))
            # the frames of its leaves, and a rail to pull oneself in by
            for s in (-1, 1):
                for t in (-1, 1):
                    out.append((box(.012, head - .40, .028, 0, at=(-x - .009, .33 + (head - .30) / 2, z + s * w / 4 + t * (w / 4 - .035))), "steel", True, MID))
                for y in (.40, .33 + head - .36):
                    out.append((box(.012, .035, w / 2 - .07, 0, at=(-x - .009, y, z + s * w / 4)), "steel", True, MID))
                out.append((box(.010, .75, .022, 0, at=(-x - .016, 1.35, z + s * .085)), "amber", True, NEAR))
            out.append((box(.02, .05, w, 0, at=(-x + .004, .33, z)), "amber", True, NEAR))
        # what stands on the roof
        out.append((M.batch_hull([box(1.7, .02, 2.6, 0, at=(0, H - .03, -3.6)), box(1.45, .20, 2.3, .05 if near else 0, at=(0, H + .10, -3.6))]), "white", True, MID))
        out.append((M.batch_hull([box(1.5, .02, 1.9, 0, at=(0, H - .03, 1.9)), box(1.25, .15, 1.6, .05 if near else 0, at=(0, H + .07, 1.9))]), "white", True, MID))
        # mirrors on their arms
        out.append((tube([(1.10, 2.72, zf - .26), (1.32, 2.76, zf + .12), (1.40, 2.55, zf + .14)], .018, 6), "plastic", False, MID))
        out.append((box(.20, .42, .10, .035 if near else 0, at=(1.40, 2.34, zf + .14)), "plastic", False, MID))
        out.append((box(.165, .37, .004, 0, at=(1.40, 2.34, zf + .088)), "mirror", False, NEAR))
        for s, u in ((1, .10), (-1, .62)):
            out.append((tube([(u, 1.02, zf + .012), (u + .20, 1.70, zf - .10), (u + .28, 2.10, zf - .17)], .012, 5), "plastic", True, NEAR))
        # seats, rails, somebody's place at the wheel
        for z in (3.1, 2.25, 1.4, -1.0, -1.85, -2.7, -3.5, -4.3):
            if k.lod >= MID:
                out.append((box(.90, .12, .42, .04 if near else 0, at=(.70, .98, z), seg=6), "seat", False, MID))
                out.append((box(.90, .62, .09, .04 if near else 0, at=(.70, 1.32, z - .24), seg=6).rotate((0, 0, 0)), "seat", False, MID))
        for z in (4.2, 2.7, 1.0, -.8, -2.4, -4.0):
            out.append((M.cylinder(2.0, .017, .017, 6).rotate((-90, 0, 0)).translate((.24, .72, z)), "amber", False, NEAR))
        for z in (1.2, .0, -1.2):
            out.append((box(.006, .05, 1.1, 0, at=(x + .001, .52, z * 1.0)), "gap", False, NEAR))
        # behind: a bumper of black rubber, latches and hinges on the engine's door, lamps along the roof, tape that shines back
        out.append((M.batch_hull([box(1.96, .23, .10, .03 if near else 0, at=(0, .505, zr - .01)), box(2.36, .23, .12, .03 if near else 0, at=(0, .505, zr + .10))]), "plastic", True, MID))
        out.append((box(1.90, .012, .11, 0, at=(0, .505, zr - .01)), "gap", True, NEAR))
        for e in (-1, 1):
            out.append((box(.26, .05, .006, 0, at=(e * .80, .565, zr - .062)), "tail", True, NEAR))
            out.append((box(.05, .11, .022, .005 if near else 0, at=(e * .80, 1.02, zr - .004)), "steel", True, NEAR))
            out.append((box(.14, .035, .03, .006 if near else 0, at=(e * .55, 1.985, zr - .008)), "plastic", True, NEAR))
            out.append((box(.09, .035, .03, .008 if near else 0, at=(e * 1.02, 2.90, zr + .06)), "tail_lit", True, MID))
        for u in (-.16, 0, .16):
            out.append((box(.09, .035, .03, .008 if near else 0, at=(u, 2.90, zr + .055)), "tail_lit", True, MID))
        out.append((box(.40, .045, .03, .008 if near else 0, at=(0, 2.095, zr + .006)), "tail", True, MID))
        out.append((box(.46, .02, .05, .005 if near else 0, at=(0, 1.115, zr - .02)), "plastic", True, NEAR))
        return out
    lamp = dict(at="nose", p=[(.72, .72), (.72, .92), (1.05, .95), (1.30, .95), (1.30, .74), (1.05, .72)], r=.04, bits=[("projector", .84, .825, .055), ("projector", 1.02, .83, .055)], lines=[("drl", [(.75, .75), (1.05, .75), (1.24, .78)], .018)], panes=[("amber", [(1.13, .80), (1.27, .81), (1.27, .92), (1.13, .92)], .02)])
    # behind, on either side, a black bezel with round lamps under each other; between them the door to its engine, half of it a grille
    tails = [dict(at="tail", p=rect(1.005, .80, 1.185, 1.62), r=.03, deep=.03, mat="gloss",
                  bits=[("round", 1.095, y, .066, .012, *m) for y, *m in ((1.52, "tail", "tail_lit"), (1.34, "amber"), (1.12, "tail", "tail_lit"), (.90, "reverse"))])]
    stern = [("tail", poly([(-.2, .76), (.93, .76), (.93, 1.98), (-.2, 1.98)], .04), .04), ("tail", [(-.1, 1.20), (.93, 1.20)], .01), ("tail", [(-.1, 2.06), (1.3, 2.06)], .01), ("tail", [(.965, .60), (.965, 2.06)], .01), ("side", [(-6.05, .62), (-6.05, 2.9)], .01)]
    skirt = [("side", [(z, .40), (z, belt - .02)], .01) for z in (4.32, 2.35, 1.10, -.90, -2.05, -4.35, -5.40)] + [("side", [(5.6, .62), (-6.2, .62)], .01)]
    d = coach("bus", 2017, zf=zf, zr=zr, axle=(2.95, -2.95), r=.48, tw=.29, half=half, H=H, sill=.33, belt=belt, head=head, lean=.20, power=5, grid=.02, most=.5, tris=(500, 1100, 3600), wheels=["w_truck"],
              cabin=(zf - .10, zr + 1.0, .72), liner=2.25, band=band_, panes=panes,
              screens=[("front", [(-1.13, 1.08), (1.13, 1.08), (1.13, 2.30), (.9, 2.36), (-.9, 2.36), (-1.13, 2.30)], .14, "glass", .05), ("rear", [(-.62, 2.20), (.98, 2.20), (.98, 2.66), (-.62, 2.66)], .06, "tinted", .02)],
              patches=[("nose", rect(-.2, 2.42, 1.5, 2.80), 0, "gloss", 0), ("nose", rect(-.3, .2, 1.8, .60), 0, "paint2", 0), ("side", rect(6, .2, -6.5, .60), 0, "paint2", 0), ("side", rect(5.02, 2.74, -5.85, 2.94), 0, "paint2", 0), ("tail", rect(-.3, .2, 1.8, .60), 0, "paint2", 0), ("tail", poly([(-.2, 2.13), (1.10, 2.13), (1.10, 2.73), (-.2, 2.73)], .07), 0, "gloss", 0)] + [("side", rect(-4.5 - i * .001, .74 + i * .036, -5.2, .757 + i * .036), 0, "gap", .012) for i in range(10)],
              grilles=[dict(at="tail", p=[(-.3, 1.28), (.84, 1.28), (.84, 1.90), (-.3, 1.90)], r=.03, style="mesh", n=15, t=.016, t2=.010, m=5, mat="plastic", deep=.05, in_=.006, frame="plastic", fw=.022)],
              gaps=skirt + stern + [("nose", [(-.1, .66), (1.4, .66)], .01), ("nose", [(-.1, 1.0), (1.4, 1.0)], .01)], lamps=[lamp, *tails], extras=extras, seats=[(4.42, .98, .50, .60, .72)], dash=(4.86, 1.12, 1.05), wheel=(.72, 1.18, 4.80), driver=(.72, 1.02, 4.42), modern=False, plates=(.46, .98),
              taillight=(1.09, 1.32))
    d.head = (.92, .83)
    d.route = [2.61, zf - .195, 1.30, .27]
    d.route_back = [2.43, zr + .022, .40, .143, -.70]
    return d


def truck():
    """A cab over its engine and a long box."""
    zf, zr, half, H = 3.72, 1.86, 1.24, 2.86
    z0, z1, ra = -5.55, 1.72, -2.45
    dlo = [(3.42, 1.66), (3.30, 2.42), (2.30, 2.42), (2.30, 1.66)]

    def extras(k):
        near = k.lod == NEAR
        out = cargo(k, 1.27, 1.12, 3.72, z0, z1, door="leaf", ribs=1.05) + chassis(k, 1.27, .86, z0, 2.0, ra, .48)
        out += [(box(.22, .52, .11, .035 if near else 0, at=(1.47, 2.16, zf - .16)), "plastic", False, FAR), (box(.18, .46, .004, 0, at=(1.47, 2.16, zf - .217)), "mirror", False, NEAR), (tube([(1.18, 2.44, zf - .34), (1.47, 2.46, zf - .16)], .02, 6), "plastic", False, MID), (tube([(1.18, 1.86, zf - .30), (1.47, 1.88, zf - .16)], .02, 6), "plastic", False, MID)]
        # the wind's way over the box: a moulded shell, round at its edges
        seg = 8 if near else 3
        out += [(M.batch_hull([box(w, .16, .16, .078, at=(0, y, z), seg=seg) for w, y, z in ((1.90, H - .06, 3.14), (2.02, H + .13, 2.86), (2.10, H + .33, 2.52), (2.14, H + .50, 2.16), (2.14, H + .52, 1.96), (2.20, H - .06, 1.96), (2.16, H - .06, 2.7))]), "paint", True, MID)]
        for y in (.62, .95):
            out.append((box(.10, .035, .52, .008 if near else 0, at=(half - .03, y, 2.96)), "plastic", False, MID))
        for u in (.12, .55):
            out.append((tube([(u, 1.58, zf + .02), (u + .42, 1.66, zf + .005)], .012, 5), "plastic", True, NEAR))
        return out
    lamp = dict(at="nose", p=[(.76, .70), (.76, .90), (1.10, .94), (1.36, .94), (1.36, .74), (1.05, .70)], r=.03, bits=[("projector", .89, .80, .06), ("projector", 1.07, .81, .055)], lines=[("drl", [(.79, .73), (1.05, .73), (1.30, .77)], .018)], panes=[("amber", [(1.19, .79), (1.33, .80), (1.33, .91), (1.19, .91)], .02)])
    d = coach("truck", 2014, zf=zf, zr=zr, axle=(2.45, ra), r=.48, tw=.29, half=half, H=H, sill=.52, belt=1.58, head=2.48, lean=.26, k_side=.10, plan=(.10, .13, 5), nose_y=.8, grid=.014, wheels=["w_truck"], cabin=(zf - .08, zr + .10, 1.05), liner=2.1, band=[(dlo, .07)],
              panes=[([(3.37, 1.70), (3.26, 2.38), (2.36, 2.38), (2.36, 1.70)], .05)], screens=[("front", [(-1.10, 1.62), (1.10, 1.62), (1.05, 2.46), (-1.05, 2.46)], .10, "glass", .04)],
              patches=[("nose", rect(-.3, .3, 1.55, 1.0), 0, "plastic", 0), ("side", rect(3.9, .3, 1.8, .62), 0, "plastic", 0), ("side", rect(3.9, .3, 2.95, 1.0), 0, "plastic", 0), ("side", poly([(3.0, .52), (3.0, .98), (2.5, 1.02), (1.8, 1.02), (1.8, .4), (3.0, .4)]), 0, "plastic", 0)],
              grilles=[dict(p=[(-.3, 1.06), (.78, 1.06), (.86, 1.20), (.82, 1.44), (-.3, 1.46)], r=.03, n=5, t=.03, mat="gloss", deep=.05), dict(p=[(-.3, .62), (.62, .62), (.62, .84), (-.3, .84)], n=3, t=.02, mat="plastic", deep=.05)],
              lamps=[lamp], gaps=[("side", poly([(3.48, 1.06), (3.36, 2.50), (2.22, 2.50), (2.22, 1.06)], .05)), ("nose", [(-.1, 1.02), (1.5, 1.02)], .01), ("nose", [(-.1, 1.50), (1.5, 1.50)], .01)], handles=[(2.42, 1.44, "plastic")], extras=extras,
              seats=[(2.62, 1.42, .52, .62, .62)], dash=(2.94, 1.60, 1.02), wheel=(.62, 1.70, 3.0), driver=(.62, 1.42, 2.62), modern=False, plates=(.56, .74), zr_all=z0, tail_at=(.95, .83, z0 + .05), creases=[])
    d.head = (.98, .81); d.high = 3.72; d.taillight = (.9, 1.2)
    return d


def rickshaw():
    """The three-wheeled taxi of hot countries: a rounded tin nose with one lamp in it, a hood of oilcloth on hoops, a bench behind and a motor under that."""
    b = Body(zf=1.32, zr=-1.28, axles=(1.02, -.86), wheel=(.21, .11), top=[(-1.28, .86), (-.5, .84), (.18, .52), (.52, .50), (.68, .86), (.84, .985), (1.02, .975), (1.18, .90), (1.32, .74)], drop=.05, half=[(-1.28, .60), (-.4, .65), (.3, .62), (.8, .52), (1.1, .40), (1.32, .26)], section=[(.24, .06), (.4, .0), (.8, .0), (1.1, .04)], creases=[([(-1.2, .72), (-.1, .72)], .010, .02, .05, [(-1.15, .8), (-.2, .6)])],
             nose=[(.25, 1.14), (.38, 1.25), (.55, 1.31), (.72, 1.31), (.86, 1.23), (.97, 1.08)], tail=[(.25, -1.20), (.4, -1.27), (.85, -1.24)], nose_plan=(.20, .16, 6), tail_plan=(.03, .05, 6), sill=.24, k_side=.05, flare=(.012, .1), arch=.27)
    screen = lambda w0, w1, t, m, lod, d=0.0: (M.batch_hull([box(2 * w0, .012, t, 0, at=(0, .965, .925 + d)), box(2 * (w0 + .02), .012, t, 0, at=(0, 1.22, .855 + d)), box(2 * w1, .012, t, 0, at=(0, 1.535, .745 + d))]), m, True, lod)

    def extras(k):
        near = k.lod == NEAR; out = []; n = 6 if near else 3
        # the hood: hoops with round shoulders, oilcloth over them, open at the sides as far as the bench
        def hoop(z, w, foot, top, r):
            a = np.linspace(0, np.pi / 2, n)
            half = [(w, foot, z), *((w - r + r * np.cos(t), top - .035 - r * .72 + r * .72 * np.sin(t), z) for t in a), (0, top, z)]
            return [(x * e, y, z_) for e in (-1, 1) for x, y, z_ in half]
        hull = lambda a, c: M.hull_points(np.concatenate([np.array(a, float), np.array(c, float)]))
        def smoothed(H):
            """The oilcloth between the hoops bends; it has no edges."""
            P = np.array(H, float); P = np.concatenate([2 * P[:1] - P[1:2], P, 2 * P[-1:] - P[-2:-1]]); o = []
            for i in range(1, len(P) - 2):
                for t in (0, .25, .5, .75):
                    o.append(.5 * (2 * P[i] + (P[i + 1] - P[i - 1]) * t + (2 * P[i - 1] - 5 * P[i] + 4 * P[i + 1] - P[i + 2]) * t * t + (3 * P[i] - P[i - 1] - 3 * P[i + 1] + P[i + 2]) * t ** 3))
            return o + [P[-2]]
        H = [hoop(.86, .50, 1.545, 1.60, .16), hoop(.62, .575, 1.55, 1.66, .20), hoop(.10, .635, 1.53, 1.715, .24), hoop(-.72, .645, 1.53, 1.715, .24), hoop(-1.10, .63, 1.46, 1.66, .24), hoop(-1.285, .585, 1.34, 1.52, .22)]
        if near:
            H = smoothed(H)
        out += [(hull(a, c), "paint2", True, FAR) for a, c in zip(H, H[1:])]
        # what of it hangs down behind and round the corners, to the tin
        out.append((M.batch_hull([box(1.17, .03, .03, 0, at=(0, 1.42, -1.268)), box(1.19, .03, .03, 0, at=(0, .85, -1.225))]), "paint2", True, FAR))
        flap = [(-.70, .640, 1.54), (-1.10, .628, 1.47), (-1.27, .583, 1.36)]
        for (z0, x0, y0), (z1, x1, y1) in zip(flap, flap[1:]):
            out.append((M.hull_points(np.array([(x - d, y, z) for x, y, z in ((x0, y0, z0), (x1, y1, z1), (x0 - .012, .84, min(z0, -.78)), (x1 - .012, .84, max(z1, -1.235))) for d in (0, .014)], float)), "paint2", False, FAR))
        out.append((M.batch_hull([box(.60, .012, .012, 0, at=(0, 1.38, -1.285)), box(.60, .012, .012, 0, at=(0, 1.13, -1.266))]), "gloss", True, MID))
        if near:  # its seams, and the straps that hold it down
            out += [(tube([(e, y, z - .010) for e, y, z in ((x, .90, -1.247), (x, 1.40, -1.284))], .006, 5), "trim", False, NEAR) for x in (.40, .555)]
        out += [(tube([(.485, .93, .86), (.515, 1.24, .815), (.495, 1.56, .72)], .019, 6), "plastic", False, FAR), (tube([(.635, .82, -.36), (.638, 1.56, -.36)], .016, 6), "plastic", False, MID), (tube([(.632, .84, -.66), (.638, 1.56, -.70)], .014, 6), "plastic", False, MID)]
        out += [screen(.485, .475, .007, "glass", FAR), (box(1.0, .045, .03, .01 if near else 0, at=(0, 1.545, .735)), "plastic", True, MID), (box(.98, .03, .035, .008 if near else 0, at=(0, .955, .925)), "rubber", True, MID)]
        if near:
            out.append((tube([(-.05, .985, .938), (.20, 1.24, .868)], .007, 5), "plastic", True, NEAR))
        out += [(tube([(.50, 1.18, .83), (.62, 1.24, .87)], .008, 5), "plastic", False, MID), (box(.10, .13, .028, .02 if near else 0, at=(.66, 1.25, .87), seg=6), "plastic", False, MID)]
        out.append((box(1.10, .14, .46, .04 if near else 0, at=(0, .70, -.72)), "seat", True, MID)); out.append((box(1.10, .50, .10, .04 if near else 0, at=(0, .98, -1.02)), "seat", True, MID))
        out.append((box(.52, .12, .34, .04 if near else 0, at=(0, .66, .16)), "seat", True, MID)); out.append((box(1.08, .05, .035, .012 if near else 0, at=(0, 1.02, -.06)), "chrome", True, MID))
        out.append((tube([(-.34, .98, .52), (-.12, 1.02, .60), (.12, 1.02, .60), (.34, .98, .52)], .014, 6), "plastic", True, MID))
        # one lamp in a bright ring, a blinker on either hand, the mudguard and the wheel's fork
        out.append((M.sphere(.088, 22 if near else 12).scale((1, 1, .42)).translate((0, .735, 1.318)), "beam", True, FAR)); out.append((M.cylinder(.05, .104, .098, 28 if near else 12).translate((0, .735, 1.275)), "chrome", True, MID))
        out.append((M.sphere(.24, 24 if near else 12).scale((.36, .62, 1.2)).translate((0, .325, 1.06)), "plastic", True, MID))
        out.append((M.sphere(.036, 12).scale((1, 1, .6)).translate((.25, .735, 1.245)), "amber", False, MID))
        # behind: lamps on the corners, slits for the motor to breathe, a bar of steel tube
        out += [(box(.075, .105, .022, .006 if near else 0, at=(.515, .665, -1.262), seg=4), "tail", False, FAR), (box(.075, .05, .022, .006 if near else 0, at=(.515, .580, -1.264), seg=4), "amber", False, MID)]
        if k.lod > FAR:
            out += [(box(.44, .013, .016, 0, at=(0, y, -1.270)), "seam", True, MID) for y in np.linspace(.66, .78, 5)]
        out.append((tube([(-.56, .33, -1.20), (-.52, .31, -1.33), (.52, .31, -1.33), (.56, .33, -1.20)], .020, 8 if near else 5), "plastic", True, MID))
        return out
    band = rect(-1.4, .790, -.12, .838)
    d = design(kind="rickshaw", year=2014, body=b, wheelX=.62, cabin=(.60, -1.05, .36), band=[], grid=.010, tris=(300, 800, 2800), wheels=["w_steel"], extras=extras, patches=[("side", rect(.60, .2, -.40, .46), 0, "plastic", 0), ("side", band, 0, "paint2", .001), ("tail", rect(-.3, .790, .9, .838), 0, "paint2", .001)], gaps=[], plates=(.46, .47), high=1.74, nose_y=.6, tail_y=.6, head=(.0, .735), taillight=(.515, .665),
               driver=(0, .72, .16), belt_y=.6, where=None, more=dict(second="#1b1a19"))
    d.three = True
    return d


def tram():
    """A low tram in three parts, some twenty-seven metres long."""
    zf, zr, half, H, belt, head = 13.4, -13.4, 1.20, 3.35, 1.15, 2.60
    cuts = (4.6, -4.6)
    f = [(.28, zf - .32), (.45, zf - .10), (.75, zf), (1.10, zf - .06), (1.6, zf - .26), (2.6, zf - .82), (3.1, zf - 1.15), (3.35, zf - 1.45)]
    back = [(y, -z) for y, z in f]
    z_ = [12.1, 10.7, 9.1, 7.5, 5.9, 4.6, 3.2, 1.6, 0, -1.6, -3.2, -4.6, -5.9, -7.5, -9.1, -10.7, -12.1]
    band_ = [([(12.45, belt), (12.05, head), (-12.05, head), (-12.45, belt)], .08)]
    panes = [(poly([(a - .05, belt + .05), (a - .05, head - .05), (c + .05, head - .05), (c + .05, belt + .05)], .05), 0, "tinted") for a, c in zip(z_, z_[1:])]
    door = [("side", rect(z + .66, .34, z - .66, head - .02), 0, "gloss", .008) for z in (8.3, 2.4, -2.4, -8.3)]

    def extras(k):
        near = k.lod == NEAR; out = []
        for z in cuts:
            out.append((box(2 * half - .06, H - .55, .56, 0, at=(0, .30 + (H - .5) / 2, z)), "rubber", True, FAR))
            for i in range(5 if near else 0):
                out.append((box(2 * half + .0, H - .50, .035, .01, at=(0, .30 + (H - .5) / 2, z - .22 + i * .11)), "rubber", True, NEAR))
        for z, L in ((8.8, 3.6), (0, 5.0), (-8.8, 3.6)):
            out.append((box(1.7, .26, L, .05 if near else 0, at=(0, H + .10, z)), "white", True, MID))
        # the arm to the wire
        out += [(tube([(0, H + .25, 1.2), (0, H + .75, 2.3), (0, H + 1.55, 1.0)], .03, 6), "steel", True, MID), (box(1.5, .05, .10, 0, at=(0, H + 1.58, 1.0)), "steel", True, MID)]
        for z in (9.9, 6.9, 1.1, -1.1, -6.9, -9.9):
            out.append((box(.86, .62, .10, 0, at=(.66, 1.25, z)), "seat", False, MID))
            out.append((box(.86, .10, .44, 0, at=(.66, .95, z + .24)), "seat", False, MID))
        for z in (10.9, 5.4, 3.4, .4, -3.4, -5.4, -10.9):
            out.append((M.cylinder(1.9, .018, .018, 6).rotate((-90, 0, 0)).translate((.3, .7, z)), "amber", False, NEAR))
        for z in (9.6, 6.9, -6.9, -9.6):  # what shows of the bogies
            out.append((M.cylinder(.12, .29, .29, 20 if near else 10).rotate((0, 90, 0)).translate((.66, .29, z)), "steel", False, MID))
        return out
    lamp = lambda at, rear: dict(at=at, p=[(.62, .78), (.62, .92), (.95, .98), (1.18, 1.02), (1.18, .88), (.95, .80)], r=.03, **(dict(bits=[("projector", .74, .86, .045), ("projector", .90, .885, .045)], lines=[("drl", [(.65, .80), (.95, .825), (1.14, .90)], .016)]) if not rear else dict(lines=[("tail_lit", [(.65, .85), (.95, .89), (1.14, .95)], .05)])))
    d = coach("tram", 2015, zf=zf, zr=zr, axle=(20, -20), r=.29, tw=.1, half=half, H=H, sill=.28, belt=belt, head=head, front=f, tail=back, plan=(.35, .30, 4), nose_y=.9, grid=.03, most=1.2, tris=(600, 1200, 3600), wheels=["w_truck"], cabin=(zf - .5, zr + .5, .70), liner=2.3, band=band_, panes=panes,
              screens=[("front", [(-.92, 1.22), (.92, 1.22), (.80, 2.62), (-.80, 2.62)], .16, "glass", .06), ("rear", [(-.92, 1.22), (.92, 1.22), (.80, 2.62), (-.80, 2.62)], .16, "tinted", .06)],
              patches=door + [("side", rect(14, .1, -14, .62), 0, "paint2", 0), ("nose", rect(-.3, .1, 1.7, .62), 0, "paint2", 0), ("tail", rect(-.3, .1, 1.7, .62), 0, "paint2", 0)], gaps=[("side", [(z, .3), (z, belt)], .01) for z in (12.3, 10.6, 6.3, .9, -.9, -6.3, -10.6, -12.3)], lamps=[lamp("nose", False), lamp("tail", True)], extras=extras, seats=[],
              dash=(11.6, 1.12, .9), driver=(0, 1.02, 11.7), modern=False, plates=(.5, .5))
    d.head = (.8, .87); d.taillight = (.8, .87); d.route = [2.78, zf - .90, 1.1, .18]
    return d


KINDS = {f.__name__: f for f in (box_truck, box_truck_old, truck, bus, rickshaw, tram)}
