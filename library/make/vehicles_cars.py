"""Cars of one body: saloons, hatchbacks, estates, crossovers, people carriers. Each is some thirty landmarks, as one would read them off a side
elevation, and a face and a tail out of a few made here. The doors, the pillars and the glass follow from the landmarks.
"""
from __future__ import annotations

import numpy as np

from vehicles import FAR, NEAR
from vehicles_kinds import _deep, arc, design, emblem, grow, wipers, word
from vehicles_shape import CS, M, Body, C, box, mf, poly, tube

ADD = mf.OpType.Add


def slab(z0, z1, y0, y1, lean=0.0):
    """Upright strip of the side elevation from z0 to z1, its head `lean` further back than its foot."""
    return poly([(z0, y0), (z1, y0), (z1 - lean, y1), (z0 - lean, y1)])


def onto_top(b, x, z, lo=.5, hi=3.6):
    """Height of the body over x, z."""
    for _ in range(24):
        m = (lo + hi) / 2
        lo, hi = (m, hi) if float(b(np.float32(x), np.float32(m), np.float32(z))) < 0 else (lo, m)
    return lo


def rect(z0, y0, z1, y1):
    return CS.square((abs(z1 - z0), abs(y1 - y0))).translate((min(z0, z1), min(y0, y1)))


# ------------------------------------------------------------------------------------------------ faces and tails
# Heights are those of the car; s is how wide it is beside one of 1.84 m.

def face_slim(s, y, lo, **o):
    """Thin lamps drawn back into the wings, a shallow grille between them, a wide mouth low down."""
    q = lambda u, v: (u * s, y + v)
    lamp = dict(at="nose", p=[q(.47, -.055), q(.455, .034), q(.75, .068), q(1.05, .100), q(1.26, .116), q(1.18, .030), q(.93, -.045)], r=.014,
                bits=[("projector", .59 * s, y - .002, .037), ("projector", .755 * s, y + .010, .037), ("bowl", .91 * s, y + .026, .036)],
                lines=[("drl", [q(.475, -.044), q(.92, -.032), q(1.14, .036), q(1.21, .096)], .013)], panes=[("amber", [q(1.03, .040), q(1.13, .070), q(1.12, .088), q(1.02, .066)], .02)])
    return dict(lamps=[lamp], head=(.68 * s, y), plate=y - .19, grilles=[
        dict(p=[q(-.3, -.075), q(.38, -.075), q(.448, -.035), q(.44, .022), q(-.3, .034)], n=4, t=.009, mat=o.get("mat", "gloss"), frame=o.get("frame"), fw=.007),
        dict(p=[(-.3, lo), (.60 * s, lo), (.66 * s, lo + .07), (.56 * s, lo + .165), (-.3, lo + .165)], n=4, m=12, style="mesh", t=.008, mat="plastic", deep=.06),
        dict(p=[(.76 * s, lo + .045), (.95 * s, lo + .075), (.93 * s, lo + .20), (.90 * s, lo + .20), (.745 * s, lo + .115)], n=2, mat="gloss", deep=.035)])


def face_broad(s, y, lo, **o):
    """What most family cars wear: a band of grille from lamp to lamp, a painted bar with the plate on it, a wide dark mouth low down."""
    q = lambda u, v: (u * s, y + v)
    lamp = dict(at="nose", p=[q(.49, -.062), q(.48, .046), q(.78, .080), q(1.05, .110), q(1.25, .122), q(1.20, .020), q(1.0, -.050), q(.76, -.070)], r=.016,
                bits=[("projector", .605 * s, y - .006, .043), ("bowl", .775 * s, y + .006, .048), ("bowl", .94 * s, y + .024, .040)],
                lines=[("drl", [q(.495, -.052), q(.76, -.058), q(1.0, -.036), q(1.17, .028), q(1.21, .098)], .015)], panes=[("amber", [q(1.05, .034), q(1.15, .050), q(1.17, .100), q(1.05, .086)], .02)])
    g = o.get("g", (.105, .056))  # how far the grille reaches under and over the lamps' middle
    d = o.get("mouth", .17)
    return dict(lamps=[lamp], head=(.68 * s, y), plate=o.get("plate", (y - g[0] + lo + d) / 2 + .01), grilles=[
        dict(p=[q(-.3, -g[0]), q(.40, -g[0]), q(.462, -g[0] + .045), q(.455, g[1] - .012), q(-.3, g[1])], r=.014, n=o.get("n", 4), m=14, style=o.get("style", "bars"), t=.012, t2=.006, mat="gloss", frame=o.get("frame", "chrome"), fw=.009, deep=.06),
        dict(p=[(-.3, lo), (.60 * s, lo), (.70 * s, lo + .05), (.58 * s, lo + d), (-.3, lo + d)], n=4, m=11, style="mesh", t=.009, mat="plastic", deep=.06),
        dict(p=[(.80 * s, lo + .07), (.97 * s, lo + .10), (.96 * s, lo + .20), (.83 * s, lo + .20)], n=1, mat="plastic", deep=.035)], fogs=[(.89 * s, lo + .135, .034)])


def face_upright(s, y, lo, **o):
    """An American lorry of the eighties: one flat pressed panel, square sealed lamps at its ends with the blinkers under them, a coarse grille between."""
    q = lambda u, v: (u * s, y + v)
    lamp = dict(at="nose", p=[q(.600, -.082), q(.600, .092), q(.880, .092), q(.880, -.082)], r=.012, mat="reflector", deep=.05, bits=[("bowl", .74 * s, y + .005, .080, .03, 1.42)])
    blink = dict(at="nose", p=[q(.600, -.155), q(.600, -.100), q(.880, -.100), q(.880, -.155)], r=.006, mat="amber", deep=.012)
    return dict(lamps=[lamp, blink], head=(.74 * s, y), plate=o.get("plate", lo + .06), grilles=[
        dict(p=[q(-.3, -.155), q(.572, -.155), q(.572, .092), q(-.3, .092)], r=.008, n=6, m=12, style="mesh", t=.009, t2=.008, mat="steel", frame="chrome", fw=.012, deep=.06, chrome=[(y - .030, .026)])])


def face_aero(s, y, lo, **o):
    """The early nineties: wide flush lamps running into amber corners, a small bright grille between, bumpers in the car's own paint."""
    q = lambda u, v: (u * s, y + v)
    lamp = dict(at="nose", p=[q(.40, -.058), q(.395, .052), q(.86, .064), q(.86, -.060)], r=.014, mat="reflector", deep=.05, bits=[("bowl", .53 * s, y - .002, .052, .03, 1.3), ("bowl", .73 * s, y, .052, .03, 1.3)])
    blink = dict(at="nose", p=[q(.872, -.058), q(.872, .064), q(1.17, .066), q(1.13, -.040)], r=.014, mat="amber", deep=.02)
    return dict(lamps=[lamp, blink], head=(.63 * s, y), plate=y - .20, grilles=[
        dict(p=[q(-.3, -.052), q(.355, -.052), q(.365, .050), q(-.3, .054)], r=.012, n=3, m=16, style=o.get("style", "mesh"), t=.007, t2=.007, mat=o.get("mat", "chrome"), frame="chrome", fw=.012, deep=.04),
        dict(p=[(-.3, lo), (.62 * s, lo), (.58 * s, lo + .075), (-.3, lo + .075)], n=2, mat="plastic", deep=.05)])


def face_shield(s, y, lo, **o):
    """A tall six-sided grille in a bright frame, lamps running back from its shoulders."""
    q = lambda u, v: (u * s, y + v)
    g = o.get("g", (.40, .33, .30))  # half width at its waist, at its head, how far down it reaches
    lamp = dict(at="nose", p=[q(g[0] + .055, -.050), q(g[0] + .045, .040), q(.78, .062), q(1.02, .082), q(1.20, .088), q(1.17, .015), q(1.0, -.045), q(.74, -.066)], r=.014,
                bits=[("projector", (g[0] + .15) * s, y - .001, .044), ("bowl", (g[0] + .295) * s, y + .004, .046), ("projector", (g[0] + .43) * s, y + .012, .036)],
                lines=[("drl", [q(g[0] + .06, -.044), q(.76, -.054), q(1.0, -.030), q(1.14, .030)], .013)], panes=[("amber", [q(.93, .010), q(1.10, .034), q(1.10, .062), q(.92, .050)], .02)])
    return dict(lamps=[lamp], head=(.70 * s, y), plate=o.get("plate", y - g[2] - .085), grilles=[
        dict(p=[q(-.3, -g[2]), q(g[0] * .74, -g[2]), q(g[0], -.10), q(g[1] + .05, .060), q(-.3, .070)], n=o.get("n", 6), m=o.get("m", 0), style=o.get("style", "bars"), t=.013, t2=.006, mat=o.get("mat", "gloss"), frame=o.get("frame", "chrome"), fw=.014, deep=.06),
        dict(p=[(-.3, lo), (.62 * s, lo), (.70 * s, lo + .055), (.60 * s, lo + .110), (-.3, lo + .110)], n=2, mat="plastic", deep=.05),
        dict(p=[(.78 * s, lo + .10), (.97 * s, lo + .13), (.95 * s, lo + .24), (.80 * s, lo + .20)], n=1, mat="plastic", deep=.035)],
        fogs=[(.86 * s, lo + .165, .030)])


def face_plain(s, y, lo, **o):
    """What the years about the turn of the century wore: big clear lamps with bowls in them, a small grille, a slot in the bumper."""
    q = lambda u, v: (u * s, y + v)
    lamp = dict(at="nose", p=[q(.43, -.070), q(.42, .058), q(.72, .078), q(1.02, .084), q(1.13, .070), q(1.10, -.030), q(.92, -.072)], r=.022, mat="reflector", deep=.05,
                bits=[("bowl", .57 * s, y - .002, .060), ("bowl", .76 * s, y + .004, .055)], panes=[("amber", [q(.90, -.055), q(1.10, -.02), q(1.12, .066), q(.90, .066)], .012)])
    return dict(lamps=[lamp], head=(.66 * s, y), plate=y - .20, grilles=[
        dict(p=[q(-.3, -.052), q(.34, -.052), q(.375, .0), q(.36, .052), q(-.3, .058)], n=3, t=.011, mat=o.get("mat", "plastic"), frame=o.get("frame", "chrome"), fw=.012),
        dict(p=[(-.3, lo), (.58 * s, lo), (.55 * s, lo + .11), (-.3, lo + .11)], n=3, mat="plastic", deep=.05)],
        fogs=[(.82 * s, lo + .06, .040)])


def face_square(s, y, lo, **o):
    """The eighties: oblong lamps with their blinkers beside them, a flat grille right across."""
    q = lambda u, v: (u * s, y + v)
    lamp = dict(at="nose", p=[q(.50, -.062), q(.50, .062), q(.84, .062), q(.84, -.062)], r=.008, mat="reflector", deep=.05, bits=[("bowl", .67 * s, y, .058, .03, 1.25)])
    side_ = dict(at="nose", p=[q(.850, -.062), q(.850, .062), q(1.06, .060), q(1.06, -.060)], r=.008, mat="amber", deep=.02)
    return dict(lamps=[lamp, side_], head=(.67 * s, y), plate=y - .22, grilles=[
        dict(p=[q(-.3, -.062), q(.485, -.062), q(.485, .062), q(-.3, .062)], r=.006, n=o.get("n", 5), m=20, style=o.get("style", "bars"), t=.008, t2=.005, mat=o.get("mat", "plastic"), frame=o.get("frame", "chrome"), fw=.012, deep=.04),
        dict(p=[(-.3, lo), (.50 * s, lo), (.50 * s, lo + .07), (-.3, lo + .07)], r=.01, n=2, mat="plastic", deep=.04)])


def tail_wide(s, y, **o):
    """Lamps that wrap the corner and run into the boot lid."""
    q = lambda u, v: (u * s, y + v)
    return dict(at="tail", p=[q(.40, -.050), q(.39, .038), q(.72, .066), q(1.02, .090), q(1.21, .086), q(1.17, .020), q(.95, -.045)], r=.014,
                lines=[("tail_lit", [q(.41, .022), q(.75, .046), q(1.03, .070), q(1.14, .060), q(1.05, .010), q(.80, -.020)], .013)],
                panes=[("reverse", [q(.42, -.040), q(.56, -.040), q(.58, -.004), q(.42, -.004)]), ("amber", [q(.59, -.038), q(.74, -.036), q(.76, .000), q(.61, -.002)])])


def tail_tall(s, y, h=.36, w=.17, u=.70, **o):
    """Upright lamps beside a tailgate."""
    q = lambda a, v: (a * s, y + v * h)
    return dict(at="tail", p=[q(u, -.42), q(u - .03, .10), q(u + .01, .50), q(u + w + .20, .56), q(u + w + .24, .1), q(u + w + .10, -.40)], r=.025,
                lines=[("tail_lit", [q(u + .02, .40), q(u + .01, .08), q(u + .16, .02), q(u + .33, .06)], .016), ("tail_lit", [q(u + .05, .44), q(u + .30, .48)], .012)],
                panes=[("amber", [q(u + .02, -.12), q(u + .22, -.10), q(u + .22, -.22), q(u + .02, -.23)]), ("reverse", [q(u + .02, -.25), q(u + .21, -.24), q(u + .18, -.36), q(u + .02, -.37)])])


def tail_block(s, y, h=.16, u0=.46, u1=1.10, **o):
    """Plain oblong lamps, a third of them amber."""
    q = lambda a, v: (a * s, y + v * h)
    return dict(at="tail", p=[q(u0, -.5), q(u0, .5), q(u1, .5), q(u1, -.5)], r=.014, panes=[("amber", [q(u1 - .30, -.42), q(u1 - .02, -.42), q(u1 - .02, .42), q(u1 - .30, .42)]), ("reverse", [q(u0 + .02, -.42), q(u0 + .13, -.42), q(u0 + .13, .42), q(u0 + .02, .42)]),
                                                                                      ("tail_lit", [q(u0 + .15, -.40), q(u1 - .32, -.40), q(u1 - .32, .40), q(u0 + .15, .40)])])


def face_truck(s, y, lo, **o):
    """A wall of grille with bars across it, square lamps standing beside it, a bumper of its own."""
    q = lambda u, v: (u * s, y + v)
    h = o.get("h", .15)
    lamp = dict(at="nose", p=[q(.575, -h * .95), q(.575, h * .95), q(.93, h * .95), q(1.10, h * .80), q(1.10, -h * .55), q(.95, -h * .95)], r=.018,
                bits=[("bowl", .715 * s, y + h * .42, .054, .03, 1.35), ("bowl", .715 * s, y - h * .36, .054, .03, 1.35)], lines=[("drl", [q(.60, -h * .86), q(.60, h * .86), q(1.05, h * .74)], .018)], panes=[("amber", [q(.91, -h * .70), q(1.06, -h * .50), q(1.06, h * .1), q(.91, h * .1)], .02)])
    bm = o.get("bumper", "chrome")
    return dict(lamps=[lamp], head=(.78 * s, y), plate=o.get("plate", lo + .20), grilles=[
        dict(p=[q(-.3, -h * 1.25), q(.50, -h * 1.25), q(.545, -h * .9), q(.545, h * .95), q(-.3, h)], r=.03, n=o.get("n", 9), m=16, style="mesh", t=.010, t2=.007, mat="gloss", frame=o.get("frame", "chrome"), fw=.022, deep=.07, chrome=[(y + h * .32, .030), (y - h * .42, .030)]),
        dict(p=[(-.3, lo + .02), (.55 * s, lo + .02), (.60 * s, lo + .10), (-.3, lo + .10)], n=2, mat="plastic", deep=.05)],
        fogs=[(.84 * s, lo + .19, .036)], patches=[("nose", rect(-.3, 0, 1.62 * s, lo + .115), 0, "plastic", 0), ("nose", poly([(-.3, lo + .115), (1.62 * s, lo + .115), (1.62 * s, y - h * 1.25 - .045), (.60 * s, y - h * 1.25 - .045), (.52 * s, y - h * 1.25 - .03), (-.3, y - h * 1.25 - .03)], .015), 0, bm, .0025)] if bm else [])


def face_round(s, y, lo, **o):
    """Round lamps and an upright grille."""
    q = lambda u, v: (u * s, y + v)
    r = o.get("r", .095)
    lamp = dict(at="nose", p=CS.circle(r, 32).translate((.70 * s, y)), mat="reflector", deep=.05, bits=[("bowl", .70 * s, y, r * .93, .03)])
    blink = dict(at="nose", p=CS.circle(.034, 16).translate((.92 * s, y - r * .9)), mat="amber", deep=.015)
    g, low = o.get("g", (.33, .27, .16)), o.get("low", True)
    return dict(lamps=[lamp, blink], head=(.70 * s, y), plate=lo + .20, grilles=[
        dict(p=[q(-.3, -g[2]), q(g[0], -g[2]), q(g[0] + .03, 0), q(g[0] - .01, g[1] * .6), q(-.3, g[1] * .72)], r=.05, n=o.get("n", 7), m=o.get("m", 0), style=o.get("style", "bars"), t=.012, mat=o.get("mat", "chrome"), frame=o.get("frame", "chrome"), fw=.018, deep=.05),
        *([dict(p=[(-.3, lo), (.55 * s, lo), (.55 * s, lo + .08), (-.3, lo + .08)], n=2, mat="plastic", deep=.05)] if low else [])], fogs=[(.80 * s, lo + .06, .035)] if low else [])


def face_van(s, y, lo, **o):
    """Tall lamps swept up into the wings, a black grille and a deep bumper of bare plastic."""
    q = lambda u, v: (u * s, y + v)
    lamp = dict(at="nose", p=[q(.48, -.090), q(.47, .030), q(.72, .085), q(.96, .190), q(1.14, .260), q(1.15, .12), q(1.0, -.050), q(.78, -.100)], r=.02,
                bits=[("projector", .61 * s, y - .018, .048), ("projector", .80 * s, y + .020, .048)], lines=[("drl", [q(.50, -.070), q(.78, -.080), q(.98, -.030), q(1.09, .10)], .014)], panes=[("amber", [q(.92, .08), q(1.09, .12), q(1.09, .21), q(.92, .14)], .02)])
    return dict(lamps=[lamp], head=(.72 * s, y), plate=lo + .16, grilles=[
        dict(p=[q(-.3, -.11), q(.40, -.11), q(.445, -.05), q(.43, .055), q(-.3, .075)], n=4, m=0, t=.014, mat="plastic", frame=o.get("frame"), fw=.012, deep=.06),
        dict(p=[(-.3, lo + .02), (.62 * s, lo + .02), (.58 * s, lo + .12), (-.3, lo + .12)], n=3, mat="plastic", deep=.05)], fogs=[(.86 * s, lo + .12, .042)],
        patches=[("nose", rect(-.3, 0, 1.75, lo + .27), 0, "plastic", 0)] if o.get("bare", True) else [])


def tail_strip(s, y, h=.42, u=.86, w=.15, **o):
    """Narrow upright lamps on the hind corners; seen from behind as well, so not all of it round the side."""
    q = lambda a, v: (a * s, y + v * h)
    pane = lambda a, b, i=.022: [q(u + i, a), q(u + i, b), q(u + w + .06 - i, b), q(u + w + .06 - i, a)]
    return dict(at="tail", reach=o.get("reach", .5), p=[q(u, -.5), q(u, .5), q(u + w + .06, .5), q(u + w + .06, -.5)], r=.02,
                panes=[("tail_lit", pane(.45, .20)), ("amber", pane(.12, .02)), ("reverse", pane(-.06, -.20)), ("tail_lit", pane(-.28, -.44))])


# ------------------------------------------------------------------------------------------------ a car from its landmarks

def car(kind, year, *, zf, zr, axle, r=.335, tw=.225, half=.92, sill=.165, bonnet, cowl, screen, peak, glass, boot=None, belt, face, tail, tail_x=.62, box2=False, back=None, rear_line=None, pillars, doors=4, clad=0.0, clad_y=None, hip=None,
        trim="chrome", tuck=(.30, .42), nose=None, rump=None, plan=(.12, .20, 8), rplan=None, k_side=None, k_end=.045, k_corner=.12, taper=(.05, .035), soft=1.0, creases=None, section=None, flare=(.016, .26), dlo_in=.052, rows=None, dirty=None, mirror=None, extras=None, wheels=("w_ten",), roof_bars=None, spoil=False, crown=.04, inset=.030, flat=1.0, kick=None, arch=.042, seam=.085,
        handle="paint", tint=None, bumper=None, proud=0, fogs=True, shelf=.10, dlo_top=None, rear=None, more_gaps=(), more_patches=(), more_panes=(), press=(), ribs=None, badge="disc", tail_badge=True, name=None, garnish=None, sensors=None, black_roof=None, arch_form=None, first=None, where=None, rear_drop=0.0, **more):
    """
    bonnet  (height at the nose, height halfway, height at its hind edge); cowl (z, y) of the foot of the screen on the middle line; screen (z, y) of its head
    peak    (z, y) of the roof; glass ((z, y) head, (z, y) foot) of the back window
    boot    height of the boot's hind edge, for a saloon; belt ((z, y) front, (z, y) rear) of the foot of the side windows
    back    for two boxes: z of the tail at the height of the back window's head; rear_line: the hind edge of the side glass, foot and head
    pillars z of the middle one's foot, z of the hind one's foot
    inset   how far inside the body's side the tyres stand; arch how much rounder the arch is than the tyre; taper how much narrower the body is at nose and tail
    flat    how much its top falls away to the sides, beside a car of now; seam how far behind the nose the bonnet ends; kick (z, rise): behind z the foot of the side glass climbs by so much
    press   what is let in to nose and tail, as Body has it, beside what the face and the tail bring; ribs the bonnet's two edges: (half way apart at the screen, at the nose, how high)
    garnish what the strip over the hind plate is of; sensors: heights of the parking sensors, ahead and behind; black_roof: from z to z, and how far out if it is a pane between rails; arch_form "square" for a chunky one
    """
    s = half / .92
    (cz, cy), (sz, sy), (pz, py), ((gz, gy), (fz, fy)) = cowl, screen, peak, glass
    (bz0, by0), (bz1, by1) = belt
    slope = (by1 - by0) / (bz1 - bz0)
    line = lambda z: by0 + (z - bz0) * slope
    now = year > 2009 and not bumper
    f = face[0](s, face[1], sill + .065, **(face[2] if len(face) > 2 else {}))
    t = [tail[0](s, tail[1], **(tail[2] if len(tail) > 2 else {}))] if tail else []
    yp = more.pop("rear_plate", boot - .20 if boot else line(zr) - .20)
    if now and shelf > .07 and "press" not in f:  # what bumpers and tailgates of those years have, whoever made them
        lo = sill + .065
        press = [*press, (1, 0, .68 * s, (lo - .03, lo + .02), (lo + .17, lo + .17), .013, .06), (-1, 0, .36, (yp - .12,) * 2, (yp + .10,) * 2, .010, .06)]
        ribs = ribs or (.60 * s, .40 * s, .010)
    tw = min(tw, .64 * r)  # some two thirds as wide as half of it is high, as tyres are
    n0, n1, n2 = bonnet
    R = r + arch
    front, hind = axle
    # bonnet, belt, deck
    top = [(zf, n0), (zf - .24, n0 + (n1 - n0) * .55), ((zf + cz) / 2, n1), (cz + .32, n2), (cz - .15, max(line(cz - .15) + .012, n2 - .01))]
    if box2:
        top += [((cz + zr) / 2 - .2, line((cz + zr) / 2 - .2) + .035), (zr + .5, line(zr + .5) + .035), (zr, line(zr) + .03)]
    else:
        top += [(fz + .55, line(fz + .55) + .05), (fz, fy), ((fz + zr) / 2, boot + .008), (zr + .10, boot), (zr, boot - .035)]
    drop = [(z_, d_ * flat) for z_, d_ in ((zr, .05), (0, .07), (cz + .2, .055), (zf - .15, .07))]
    nose = nose or [(sill - .03, zf - .12), (sill + .03, zf - .055), (sill + .13, zf - .012), (sill + .27, zf), (n0 - .14, zf - .010), (n0 - .04, zf - .050), (n0 + .04, zf - .13), (n0 + .12, zf - .27)]
    if rump is None:
        if box2:
            b1 = back
            by = line(zr)
            rump = [(sill + .01, zr + .10), (sill + .08, zr + .03), (sill + .20, zr + .003), (.60, zr), (.68, zr + .018), (by - .10, zr + .045), (by + .02, zr + .085), (gy, b1), (py + .03, b1 + .06)]
        else:
            rump = [(sill + .01, zr + .10), (sill + .08, zr + .035), (sill + .20, zr + .003), (.54, zr), (.62, zr + .015), (.75, zr + .045), (boot - .12, zr + .065), (boot - .04, zr + .04), (boot, zr + .01)]
    k_roof = more.pop("k_roof", None)
    roof_ = more.pop("roof", None)
    roof = [(cz + .22, cy - .11), (cz + .08, cy - .025), (cz - (cz - sz) * .45, cy + (sy - cy) * .53), (sz, sy), ((sz + pz) / 2, py - .012), (pz, py)]
    if box2:
        roof += [((pz + gz) / 2, (py + gy) / 2 + .012), (gz, gy), (min(back, gz) - .3, gy - .06)]
    else:
        roof += [(gz, gy), ((gz + fz) / 2, (gy + fy) / 2 + .02), (fz, fy + .005), (fz - .15, fy - .055)] if not rear else [(gz, gy), (gz - .8, gy - .03)]
    hw = half - shelf
    roof = roof_ or roof
    cab = [(zr, hw - (.05 if box2 else .16)), (-.9, hw - .015), (0, hw), (sz + .4, hw - .02), (cz + .2, hw - .08)]
    b = Body(
        zf=zf, zr=zr, axles=axle, wheel=(r, tw), top=top, drop=drop,
        half=[(zr, half - taper[1]), (zr + .34, half - taper[1] * .5), (-1.4, half - .004), (0, half), (front, half - .004), (front + .5, half - taper[0] * .4), (zf, half - taper[0])],
        section=section or [(sill - .02, .075), (sill + .04, .040), (sill + .13, .022), (sill + .27, .014), (.60, .006), (.70, .0), (.82, .010), (line(0) - .06, .038), (line(0), .080), (line(0) + .09, .15)],
        creases=creases if creases is not None else [([(zr + .15, line(zr) - .11), (-1.2, line(-1.2) - .125), (.6, line(.6) - .13), (zf - .3, n1 - .115)], .017, .05, .10, [(zr + .1, .4), (zr + .6, 1), (.9, .9), (front + .3, .2)]),
                                                     ([(-1.1, sill + .27), (1.1, sill + .17)], .022, .03, .13, [(-1.12, 0), (-.7, 1), (.65, 1), (1.05, 0)])],
        nose=nose, tail=rump, nose_plan=plan, tail_plan=rplan or ((.10, .13, 6) if box2 else (.13, .17, 6)), sill=[(zr, sill + .045), (hind - .2, sill + .01), (front + .2, sill), (zf, sill)], k_sill=.035,
        k_side=k_side or [(zr, .05), (-1, .05), (1, .05), (front + .2, .07)], k_end=k_end, k_corner=k_corner, soft=soft, roof=roof, cab=cab, belt=[(bz1, by1 + .012), (bz0, by0 + .012)], lean=tuck, crown=crown, arch=R, behind=glass if rear and not box2 else None,
        k_rail=[(zr, k_roof), (sz + .2, k_roof), (cz, .06)] if k_roof else [(min(gz, -1.2) - .3, .07), (-.4, .08), (sz + .05, .05), (cz, .035)] if not box2 else [(zr, .06), (0, .075), (sz + .05, .05), (cz, .035)], k_cab=.035, press=[*press, *f.get("press", ()), *(t[0].get("press", ()) if t else ())], ribs=[([(cz + .1, ribs[0]), (zf, ribs[1])], ribs[2], .05, [(cz + .02, 0), (cz + .25, 1), (zf - .45, 1), (zf - .12, .2)])] if ribs else [], flare=flare, trail=0.0 if box2 else .10,
    )
    # ------------------------------------------------ side glass
    zz = np.linspace(cz + .1, zr if box2 else fz - .1, 60)
    # as it is out at the pillars, where the screen has bowed back and the roof come down
    xp = hw - .13
    solid = poly([(z, float(b.roof(z + b.screen_bow * xp * xp * (z > b.mid))) - b.crown * (xp / .6) ** 2) for z in zz] + [(zz[-1], .3), (zz[0], .3)])
    dlo = grow(solid, -dlo_in)
    under = poly([(3, line(3)), (-3.2, line(-3.2)), (-3.2, 3), (3, 3)])
    dlo = dlo ^ under
    if kick:
        k0, up = kick
        dlo = dlo - poly([(k0 + .25, line(k0) - 1), (k0 + .25, line(k0 + .25)), (k0, line(k0) + up * .06), (k0 - .35, line(k0 - .35) + up * .6), (k0 - .8, line(k0 - .8) + up), (k0 - 2, line(k0 - 2) + up), (k0 - 2, .2)], .03)
    if dlo_top:
        dlo = dlo ^ rect(-9, 0, 9, dlo_top)
    if rear_line:
        (qz, qy), (hz, hy) = rear_line
        e = np.array([hz - qz, hy - qy]) * 3
        dlo = dlo ^ poly([(qz - e[0], qy - e[1]), (4, qy - e[1]), (4, hy + e[1]), (hz + e[0], hy + e[1])])
    dlo = poly(max((np.asarray(p) for p in dlo.to_polygons()), key=len), .035)
    x0, y0, x1, y1 = dlo.bounds()
    B, D = pillars
    inner = grow(dlo, -.015)
    posts = [slab(B - .055, B + .055, .6, 1.95, .035)]
    if D is not None:
        posts.append(slab(D - .022, D + .022, .6, 1.95, more.pop("d_lean", .05)))
    for z in more.pop("posts", ()):
        posts.append(slab(z - .05, z + .05, .6, 1.95, .03))
    # the corner of the front door, ahead of its mirror
    sail = slab(x1 - .20, x1 - .17, .6, 1.6, 0) if more.pop("quarter", False) else None
    if sail:
        posts.append(sail)
    panes = []
    for c in (inner - CS.batch_boolean(posts, ADD)).decompose():
        a, _, w, _ = c.bounds()
        if c.area() > .006:
            panes.append((poly(c.to_polygons()[0], .02), 0, *(["tinted"] if tint and (a + w) / 2 < B else [])))
    # ------------------------------------------------ doors
    head = grow(dlo, .034)
    foot = sill + .055
    af = arc(front, r, R + .10, 120, 215, 8)
    df0 = min(front - R - .075, cz - .02)
    y1 = line(df0) + .02
    # its front edge is one long bow, straight up at the belt and drawn forward to the sill
    edge = [(df0 + .035 - .07 * (1 - u) ** 2.4, foot + (y1 - foot) * u) for u in np.linspace(0, 1, 14)]
    low = poly(edge + [(B, line(B) + .02), (B, foot)], .035)
    # below the belt the door is wider than its frame
    d1 = low + (head ^ slab(B, 3, line(B) - .05, 2.0, .035))
    gaps = [("side", poly(d1.to_polygons()[0], .012))]
    if doors >= 4:
        hub = CS.circle(R + .055, 40).translate((hind, r))
        end = (D if D is not None else hind + .02)
        dr0 = poly(poly([(B, foot), (end - .06, foot), (end - .06, line(end) + .01), (B, line(B) + .02)]) - hub, .035)
        d2 = dr0 + (head ^ slab(end - .06, B, line(B) - .05, 2.0, .035))
        d2 = max(d2.decompose(), key=lambda c: c.area())
        gaps.append(("side", poly(d2.to_polygons()[0], .012)))
    if not bumper and not first and shelf > .07:  # where the bumpers end: from the arches to the lamps
        a, c = np.cos(np.radians(38)) * (R + .004), np.sin(np.radians(38)) * (R + .004)
        for z, y, z1, y1 in ((front + a, r + c, zf - .22, face[1] + .02), (hind - a, r + c, zr + .10, (tail[1] if tail else .9))):
            gaps.append(("side", [(z, y), (z * .45 + z1 * .55, y + (y1 - y) * .62), (z1, y1)], .12, False, .45 if z > 0 else .90 * half))  # not round the tail, past the lamp
    # filler
    zfill = hind - .16
    yfill = line(zfill) - .16
    gaps.append(("side", poly([(zfill - .08, yfill - .075), (zfill + .08, yfill - .075), (zfill + .08, yfill + .075), (zfill - .08, yfill + .075)], .03)))
    if not more.pop("bonnet_seam", None):
        hh = more.pop("lamp_u", .62) * s
        gaps.append(("top", [(cz + .06, hw - .09), (min(cz + .6, zf - seam - .36), hw - .11), (zf - seam - .255, hw - .20), (zf - seam - .045, hh * .66), (zf - seam, 0), (zf - seam, -.2)], .12))
    ec = .06 if shelf > .07 else .11
    patches = [("top", [(cz - .01, -hw + ec), (cz + .13, -hw + ec + .01), (cz + .165, 0), (cz + .13, hw - ec - .01), (cz - .01, hw - ec), (cz + .03, 0)], .02, "plastic", .006)]
    patches.append(("side", [(hind + .5, .05), (front - .46, .05), (front - .46, sill + .04), (hind + .5, sill + .04)], .01, "plastic", 0))
    if clad:
        cy0 = clad_y or sill + .15
        arch_ = CS.circle(R + clad, 48) if arch_form != "square" else poly([(-R - clad, -R), (-R - clad, R * .52), (-R * .74, R + clad), (R * .74, R + clad), (R + clad, R * .52), (R + clad, -R)], .09)
        rings = CS.batch_boolean([arch_.translate((a, r)) for a in axle] + [rect(zr - .2, 0, zf + .2, cy0)], ADD)
        patches.append(("side", poly(max(rings.to_polygons(), key=len), .02), 0, "plastic", 0))
        patches.append(("nose", rect(-.3, 0, 1.6, sill + .115), 0, "plastic", 0))
        patches.append(("tail", rect(-.3, 0, 1.6, sill + .24), 0, "plastic", 0))
    else:
        patches.append(("tail", [(-.1, .05), (.78 * s, .05), (.74 * s, sill + .13), (.62 * s, sill + .17), (-.1, sill + .17)], .02, "plastic", .004))
    ry = sill + (.27 if not clad else .30)
    patches.append(("tail", [(.60 * s, ry), (.80 * s, ry + .005), (.80 * s, ry + .022), (.60 * s, ry + .018)], .004, "tail", .003))
    if bumper and not proud:  # a band of bare plastic along both, as they had
        for w in ("nose", "tail"):
            patches.append((w, rect(-.3, bumper[0], 1.7, bumper[1]), 0, bumper[2] if len(bumper) > 2 else "plastic", 0))
    patches += f.get("patches", [])
    gaps += f.get("gaps", [])
    if t:
        patches += t[0].get("patches", []); gaps += t[0].get("gaps", [])
    if now and shelf > .07 and sensors != ():
        patches.append(("nose", rect(-.3, 0, 1.45 * s, sill + .040), 0, "plastic", 0))  # the lip under the bumper
        for w, y_ in zip(("nose", "tail"), sensors or (f["plate"], ry + .09)):
            patches += [(w, CS.circle(.0125, 12).translate((u * s, y_)), 0, "seam", 0) for u in ((.40, .84) if w == "nose" else (.30, .74))]
    if black_roof:
        z0, z1, w = (*black_roof, hw)[:3]
        patches.append(("roof", [(z0, -w), (z0, w), (z1, w), (z1, -w)], .05 if w < hw else 0, "gloss", 0))
    for u, v, q in f.get("fogs", []) if fogs else []:
        if year > 1999:
            patches.append(("nose", CS.circle(q * 1.45, 20).translate((u, v)), 0, "gloss", .012))
        patches.append(("nose", CS.circle(q, 16).translate((u, v)), 0, "reflector", .015 if year > 1999 else .004))
    # ------------------------------------------------ back window and lid
    if rear:
        screens_b, g2 = rear(b, hw)
        gaps += g2
    elif box2:
        gw = more.pop("glass_w", (hw - .16, hw - .27))
        g0, g1 = line(zr) + .05 + more.pop("glass_up", 0), gy - .075
        screens_b = ("rear", [(-gw[0], g0), (gw[0], g0), (gw[1], g1), (-gw[1], g1)], .06, *(["tinted"] if tint else []))
        gaps.append(("tail", [(-.1, sill + .285), (.55 * s, sill + .285), (tail_x * s, sill + .36), (tail_x * s, line(zr) - .02), (hw - .02, line(zr) + .06), (hw - .12, gy - .02)], .06))
    else:
        w0, w1 = hw - .22, hw - .15
        screens_b = ("top", [(gz - .035, -w0), (gz - .02, 0), (gz - .035, w0), ((gz + fz) / 2, w0 + .05), (fz + .05, w1), (fz + .01, w1 * .5), (fz, 0), (fz + .01, -w1 * .5), (fz + .05, -w1), ((gz + fz) / 2, -w0 - .05)], .06)
        gaps += [("deck", [(fz - .05, hw - .13), (zr + .42, hw - .14), (zr + .24, tail_x * s), (zr - .1, tail_x * s)], .05), ("tail", [(-.1, boot - .37), (.50 * s, boot - .37), (.58 * s, boot - .32), (tail_x * s, boot - .20), (tail_x * s, boot - .02)], .05)]
    e = .02 if shelf > .05 else .085  # where the wings run straight up into the pillars it must not run down their sides
    screen_ = [(cz - .06, -hw + e), (cz, -hw * .55), (cz + .018, 0), (cz, hw * .55), (cz - .06, hw - e), (cz - (cz - sz) * .34, hw - .085), (sz + .03, hw - .225), (sz + .005, .3), (sz, 0), (sz + .005, -.3), (sz + .03, -hw + .225), (cz - (cz - sz) * .34, -hw + .085)]
    # ------------------------------------------------ inside
    hy = hip or sill + .36
    hz = cz - .95
    rear_seat = (hz - .86, hy - .01, 1.24, .56, 0)
    seats = [(hz, hy, .50, .60, .37), rear_seat] + ([(rear_seat[0] - .80, hy + .02, 1.16, .50, 0)] if rows == 3 else [])
    seats = [x for x in seats if x[0] > (zr + .55 if not rear else gz + .25)]
    zm, ym = cz - .27, line(cz - .27) + .075

    def extra(k):
        out = wipers(k, cz - .035, cy)
        if badge:
            out += emblem(k, f.get("badge", face[1] - .01), f.get("badge_r", .045), badge)
            if t and tail_badge:
                out += emblem(k, tail_badge if tail_badge is not True else t[0].get("badge", yp + .155), .040, badge, True)
        if name:
            out += word(k, name, .66 * s, t[0].get("word", yp + .150))
        if garnish and k.lod > FAR:  # over the plate, with its lamps under it
            pts = [(x, yp + .098, -_deep(b, abs(x), yp + .098, -1) - .004) for x in np.linspace(-.30, .30, 5 if k.lod == NEAR else 3)]
            out.append((M.batch_boolean([M.batch_hull([box(.004, .024, .016, at=p) for p in q]) for q in zip(pts, pts[1:])], ADD), garnish, True, 1))
        if box2 and max(year, more.get("till") or 0) > 1985 and k.lod == NEAR and not rear and tail:  # the wiper on the back window
            y0 = line(zr) + .075
            pts = [(x, y, -_deep(b, abs(x), y, -1) - .012) for x, y in ((.0, y0), (.20, y0 + .02), (.42, y0 + .015))]
            out += [(tube(pts, .007, 5), "plastic", True, NEAR), (box(.05, .035, .03, .008, at=(0, y0 - .01, pts[0][2] + .004), seg=6), "plastic", True, NEAR)]
        if spoil and k.lod > FAR:
            w = hw - .27; at = lambda z, x=0.0: onto_top(b, x, z)
            y0, y1 = at(back + .16), at(back + .16, w)
            q = lambda x, z, y, t=.012: box(.02, t, .02, at=(x, y - t / 2 + .003, z))
            out.append((M.batch_hull([q(0, back + .16, y0), q(0, back - .045, y0 - .030, .03)] + [q(e * w, back + .17, y1) for e in (-1, 1)] + [q(e * (w - .05), back + .005, y1 - .028, .03) for e in (-1, 1)] + [q(e * w * .6, back - .035, y0 - .036, .03) for e in (-1, 1)]), "paint", True, 1))
        if roof_bars and k.lod > FAR:
            a0, a1 = roof_bars[:2]
            n = 5 if k.lod == NEAR else 3
            pts = [(hw - .235, onto_top(b, hw - .235, z) + (.038 if 0 < i < n - 1 else -.004), z) for i, z in enumerate(np.linspace(a0, a1, n))]
            out.append((tube(pts, .013, 6 if k.lod == NEAR else 4), "plastic" if roof_bars[2:] != ("chrome",) else "chrome", False, 1))
        if year > 2008:
            zq = (gz + .10) if not box2 else gz + .02
            yq = float(b.roof(zq))
            out.append((M.batch_hull([box(.034, .012, .13, 0, (0, yq, zq + .05)), box(.004, .036, .03, 0, (0, yq + .020, zq))]), "paint", True, NEAR))
        if proud:
            if k.lod == FAR:
                out += [(box(1.9 * half, bumper[1] - bumper[0], .10, at=(0, (bumper[0] + bumper[1]) / 2, z)), bumper[2], True, FAR) for z in (zf, zr)]
            else:
                out += [q for e in (True, False) for q in blade(k, bumper[0], bumper[1], proud, .42 if e else .55, e, bumper[2])]
        return out + (extras(k, b) if extras else [])

    if proud:  # the plate is bolted to the bumper
        ym_ = (bumper[0] + bumper[1]) / 2
        more.setdefault("plate_nose", [round(ym_, 3), round(_deep(b, 0, ym_, 1) + proud + .004, 3), 0])
    gaps += more_gaps; patches += more_patches; panes += more_panes
    kw = dict(
        kind=kind, first=first, where=where, year=year, body=b, wheelX=half - inset, cabin=(cz + .05, (zr + .10) if box2 else fz + .27, sill + .11), wheels=list(wheels), band=[(dlo, 0)], panes=panes, trimmed=trim,
        screens=[("front", more.pop("upright"), .07) if "upright" in more else ("top", screen_, .05), *([screens_b] if screens_b else [])], gaps=gaps, patches=patches, grilles=f["grilles"], lamps=[*f["lamps"], *t], handles=[(B + .16, line(B) - .11, handle)] + ([((D if D is not None else hind) + .10, line(D or hind) - .105, handle)] if doors >= 4 else []),
        mirror=mirror or (zm, ym), seats=seats, dash=(cz - .37, cy - .045, hw - .12), wheel=(.37, cy - .11, cz - .51), driver=(.37, hy, hz), inner_mirror=(sz + .17, sy - .11), belt_y=line(0) - .17, liner=py - .30,
        plates=(f["plate"], yp), nose_y=.5, tail_y=.62, head=f["head"], taillight=(.8 * s, tail[1] if tail else .8), sign=[round(sz - .48, 3), py], high=py, extras=extra)
    if now and shelf > .07:  # what is pressed into them wants more points to run evenly
        kw["tris"] = (420, 1550, 4900 if "press" in f else 4300)
    kw.update(more)
    return design(**kw)


# ------------------------------------------------------------------------------------------------ designs

def sedan():
    return car("sedan", 2019, zf=2.40, zr=-2.47, axle=(1.42, -1.40), bonnet=(.735, .885, .955), cowl=(.98, .965), screen=(.13, 1.385), peak=(-.42, 1.446), glass=((-.90, 1.412), (-1.90, 1.085)), boot=1.045,
               belt=((.6, .965), (-1.5, 1.015)), face=(face_slim, .705), tail=(tail_wide, .85), pillars=(-.29, -1.11), name="TUNIC", wheels=("w_five", "w_ten", "w_twin"), share=1.2)


def saloon():
    """A smaller, plainer one of some fifteen years ago."""
    return car("sedan", 2006, zf=2.20, zr=-2.32, axle=(1.31, -1.30), r=.315, tw=.205, half=.885, sill=.18, bonnet=(.74, .87, .95), cowl=(.98, .955), screen=(.18, 1.385), peak=(-.35, 1.455), glass=((-.85, 1.42), (-1.62, 1.09)), boot=1.075,
               belt=((.6, .95), (-1.3, .985)), face=(face_plain, .70), tail=(tail_block, .87, dict(h=.19, u0=.52, u1=1.16)), pillars=(-.27, -1.02), trim=None, wheels=("w_cover", "w_ten", "w_steel"), share=1.0, modern=False,
               creases=[([(-2.2, .82), (2.0, .72)], .008, .04, .09, [(-2.3, .5), (-1.8, 1), (1.6, 1), (2.0, .3)])])


def hatch():
    return car("hatch", 2016, zf=2.15, zr=-2.11, axle=(1.31, -1.31), r=.322, half=.895, bonnet=(.765, .905, .985), cowl=(.96, 1.0), screen=(.18, 1.41), peak=(-.40, 1.475), glass=((-1.55, 1.395), (-1.98, 1.06)), box2=True, back=-1.72,
               belt=((.6, .985), (-1.5, 1.03)), rear_line=((-1.50, 1.03), (-1.20, 1.42)), face=(face_slim, .735, dict(frame=None)), tail=(tail_tall, .90, dict(h=.26, u=.68)), pillars=(-.26, -1.06), trim=None, spoil=True, kick=(-.95, .08),
               name="LUTE", wheels=("w_ten", "w_five", "w_twin"))


def suv_small():
    return car("suv_small", 2018, zf=2.28, zr=-2.30, axle=(1.35, -1.34), r=.368, tw=.235, half=.93, sill=.225, bonnet=(.985, 1.095, 1.135), cowl=(1.04, 1.15), screen=(.32, 1.60), peak=(-.40, 1.69), glass=((-1.72, 1.615), (-2.1, 1.2)), box2=True, back=-1.98,
               belt=((.7, 1.115), (-1.8, 1.17)), rear_line=((-1.98, 1.17), (-1.60, 1.62)), kick=(-1.05, .11), face=(face_broad, .90, dict(style="mesh", n=5, g=(.115, .058))), tail=(tail_tall, 1.05, dict(h=.27, u=.68)), pillars=(-.24, -1.10), clad=.055, roof_bars=(.0, -1.50), spoil=True, tint=True,
               name="CLOTH", wheels=("w_ten", "w_five", "w_dark"), share=1.2)



def suv():
    return car("suv", 2019, zf=2.47, zr=-2.52, axle=(1.475, -1.475), r=.386, tw=.25, half=.985, sill=.235, bonnet=(1.03, 1.14, 1.185), cowl=(1.14, 1.20), screen=(.45, 1.67), peak=(-.40, 1.775), glass=((-1.94, 1.69), (-2.3, 1.25)), box2=True, back=-2.16,
               belt=((.8, 1.15), (-2.0, 1.21)), rear_line=((-2.18, 1.21), (-1.80, 1.69)), kick=(-1.30, .09), face=(face_shield, .945, dict(g=(.43, .38, .25), n=5, plate=.50)), tail=(tail_wide, 1.08), pillars=(-.13, -1.08), posts=(-1.62,), clad=.06, roof_bars=(.1, -1.8, "chrome"), spoil=True, tint=True, rows=3,
               name="INLET", wheels=("w_twin", "w_dark", "w_five"))


def suv_big():
    """The square American kind, on a lorry's frame."""
    return car("suv", 2017, zf=2.60, zr=-2.66, axle=(1.50, -1.48), r=.40, tw=.27, half=1.01, sill=.30, bonnet=(1.13, 1.235, 1.265), cowl=(1.22, 1.28), screen=(.66, 1.80), peak=(-.40, 1.89), glass=((-2.25, 1.845), (-2.5, 1.35)), box2=True, back=-2.50,
               belt=((.9, 1.245), (-2.2, 1.27)), rear_line=((-2.44, 1.27), (-2.30, 1.84)), face=(face_truck, .985, dict(bumper=None)), tail=(tail_strip, 1.12, dict(h=.52, u=.78, w=.14, reach=.09)), pillars=(-.06, -1.06), posts=(-1.62,), roof_bars=(.2, -2.1, "chrome"), tint=True, rows=3, tuck=(.17, .16), tail_x=.74,
               nose=[(.28, 2.42), (.34, 2.54), (.46, 2.60), (.80, 2.60), (1.02, 2.585), (1.10, 2.55), (1.18, 2.46), (1.26, 2.30)], wheels=("w_five", "w_twin", "w_dark"), where="US CA MX", share=.6, crown=.03)


def city():
    return car("city", 2015, zf=1.80, zr=-1.78, axle=(1.17, -1.17), r=.29, tw=.18, half=.825, bonnet=(.80, .935, 1.0), cowl=(.93, 1.02), screen=(.24, 1.425), peak=(-.28, 1.49), glass=((-1.28, 1.43), (-1.6, 1.05)), box2=True, back=-1.50,
               belt=((.6, 1.0), (-1.2, 1.055)), rear_line=((-1.44, 1.055), (-1.17, 1.42)), face=(face_plain, .76, dict(frame=None)), tail=(tail_tall, .96, dict(h=.30, u=.68, w=.14)), pillars=(-.20, -.96), trim=None, spoil=True, modern=False, wheels=("w_cover", "w_ten", "w_steel"))


def wagon():
    return car("wagon", 2015, zf=2.24, zr=-2.40, axle=(1.34, -1.34), bonnet=(.745, .89, .96), cowl=(.96, .97), screen=(.20, 1.40), peak=(-.45, 1.485), glass=((-1.72, 1.40), (-2.20, 1.08)), box2=True, back=-1.86,
               belt=((.6, .97), (-1.8, 1.03)), rear_line=((-2.02, 1.03), (-1.55, 1.42)), kick=(-1.15, .055), face=(face_broad, .715, dict(mouth=.13)), tail=(tail_tall, .92, dict(h=.24, u=.66, w=.18)), pillars=(-.28, -1.10), roof_bars=(-.05, -1.60), spoil=True, wheels=("w_ten", "w_twin", "w_five"))


def minivan():
    return car("minivan", 2016, zf=2.44, zr=-2.68, axle=(1.53, -1.50), r=.35, tw=.235, half=.985, sill=.185, bonnet=(.90, 1.02, 1.065), cowl=(1.42, 1.08), screen=(.52, 1.625), peak=(-.55, 1.745), glass=((-2.25, 1.685), (-2.5, 1.2)), box2=True, back=-2.45,
               belt=((1.1, 1.045), (-2.2, 1.12)), rear_line=((-2.44, 1.12), (-2.18, 1.69)), face=(face_broad, .80), tail=(tail_tall, 1.03, dict(h=.32, u=.72, w=.14)), pillars=(.02, -1.10), posts=(-1.86,), tint=True, rows=3,
               more_gaps=[("side", [(-1.12, .985), (-2.30, 1.005)], .01)], wheels=("w_ten", "w_five", "w_cover"))


def square():
    """A saloon of the late eighties."""
    return car("sedan", 1981, till=1991, zf=2.30, zr=-2.38, axle=(1.34, -1.32), r=.31, tw=.195, half=.865, sill=.19, bonnet=(.745, .835, .895), cowl=(.98, .90), screen=(.30, 1.315), peak=(-.35, 1.395), glass=((-.95, 1.365), (-1.50, 1.02)), boot=.995,
               belt=((.6, .90), (-1.2, .925)), face=(face_square, .70), tail=(tail_block, .82, dict(h=.17, u0=.40, u1=1.14)), pillars=(-.25, -1.00), tuck=(.34, .30), crown=.03, plan=(.07, .13, 6), rplan=(.06, .11, 6),
               nose=[(.18, 2.17), (.24, 2.25), (.36, 2.30), (.54, 2.30), (.575, 2.255), (.72, 2.235), (.78, 2.19), (.86, 2.02)], rump=[(.20, -2.24), (.28, -2.34), (.36, -2.38), (.55, -2.38), (.60, -2.32), (.75, -2.30), (.94, -2.28), (.985, -2.25)],
               bumper=(.33, .565), creases=[([(-2.3, .80), (2.1, .70)], .010, .03, .10, [(-2.3, .8), (2.1, .8)])], wheels=("w_steel", "w_cover"), share=1.0, modern=False, k_end=.025, k_corner=.08, soft=.4, lamp_u=.70)


def cab_london():
    return car("taxi", 2012, zf=2.20, zr=-2.38, axle=(1.44, -1.44), r=.335, tw=.205, half=.89, sill=.23, bonnet=(.90, 1.06, 1.12), cowl=(1.02, 1.125), screen=(.56, 1.60), peak=(-.40, 1.80), glass=((-1.62, 1.70), (-2.0, 1.2)), box2=True, back=-1.94,
               belt=((.7, 1.08), (-1.6, 1.12)), rear_line=((-1.90, 1.12), (-1.52, 1.68)), face=(face_round, .78, dict(g=(.24, .17, .24), style="posts", m=7, r=.10)), tail=(tail_block, .86, dict(h=.24, u0=.72, u1=1.14)), pillars=(.00, -1.17), tuck=(.16, .22), where="GB", hip=.62,
               trim=None, modern=False, wheels=("w_cover", "w_steel"), sign=[.42, 1.66], rump=[(.24, -2.24), (.32, -2.34), (.45, -2.38), (.70, -2.37), (.90, -2.33), (1.02, -2.27), (1.14, -2.18), (1.45, -2.04), (1.70, -1.94), (1.83, -1.86)])


def cab_tokyo():
    return car("taxi", 2008, zf=2.24, zr=-2.38, axle=(1.35, -1.33), r=.31, tw=.195, half=.85, sill=.20, bonnet=(.77, .875, .935), cowl=(.95, .94), screen=(.35, 1.42), peak=(-.35, 1.51), glass=((-1.02, 1.47), (-1.52, 1.06)), boot=1.03,
               belt=((.6, .935), (-1.2, .955)), face=(face_square, .72, dict(n=6)), tail=(tail_block, .84, dict(h=.18, u0=.50, u1=1.14)), pillars=(-.18, -1.00), tuck=(.22, .26), where="JP", crown=.03, plan=(.07, .13, 6), rplan=(.06, .11, 6), trim="chrome", modern=False, wheels=("w_steel", "w_cover"),
               bumper=(.36, .56, "paint"), creases=[([(-2.3, .81), (2.1, .72)], .010, .03, .10, [(-2.3, .8), (2.1, .8)])], k_end=.025, k_corner=.09, soft=.4, lamp_u=.70)


def kei():
    return car("kei", 2017, zf=1.70, zr=-1.70, axle=(1.23, -1.23), r=.275, tw=.155, half=.74, sill=.17, bonnet=(.82, .955, 1.02), cowl=(1.13, 1.04), screen=(.56, 1.545), peak=(-.25, 1.665), glass=((-1.48, 1.615), (-1.65, 1.1)), box2=True, back=-1.60, rows=2, fogs=False,
               belt=((.9, 1.0), (-1.3, 1.02)), rear_line=((-1.56, 1.02), (-1.45, 1.60)), face=(face_plain, .78, dict(frame="chrome")), tail=(tail_strip, .98, dict(h=.36, u=.84, w=.12)), pillars=(-.05, -.95), tuck=(.12, .16), shelf=.06, trim=None, wheels=("w_cover", "w_ten", "w_steel"), hip=.60, tint=True, tail_x=.70, k_corner=.09, soft=.5)


def keivan():
    return car("keivan", 2014, zf=1.54, zr=-1.86, axle=(1.10, -1.24), r=.275, tw=.155, half=.738, sill=.21, bonnet=(.92, 1.035, 1.075), cowl=(1.30, 1.09), screen=(.93, 1.74), peak=(-.30, 1.885), glass=((-1.70, 1.85), (-1.85, 1.2)), box2=True, back=-1.83,
               belt=((1.0, 1.06), (-1.5, 1.07)), rear_line=((-1.76, 1.07), (-1.68, 1.76)), face=(face_plain, .80, dict(frame=None)), tail=(tail_strip, .74, dict(h=.24, u=.84, w=.12)), pillars=(.20, -.90), tuck=(.08, .08), shelf=.035, trim=None, wheels=("w_steel", "w_cover"), hip=.72, tail_x=.70, k_corner=.09, soft=.4, bonnet_seam="none", upright=[(-.63, 1.15), (.63, 1.15), (.565, 1.70), (-.565, 1.70)], modern=False, plan=(.08, .14, 6), rplan=(.03, .06, 6), wheel=(.33, 1.02, .92))


def _bed(z0, z1, half, floor, rail, wall=.10):
    """The load bed of a pickup: a deep tray."""
    def f(k):
        k.hole(M.cube((half - wall, rail + .5, z0 - z1)).translate((0, floor, z1)) + M.cube((.2, rail + .5, z0 - z1)).translate((-.1, floor, z1)), "trim")
    return f


def bar(k, w, y0, y1, z, mat="chrome", deep=.13, wrap=.10, ahead=False):
    """A bumper of its own across the nose or tail of a lorry: one pressed face that runs round its corners. It keeps inside the body's width `w`."""
    e = 1 if ahead else -1
    if k.lod == FAR:
        return [(box(2 * w, y1 - y0, deep, at=(0, (y0 + y1) / 2, z + e * deep / 2)), mat, True, FAR)]
    plan = [(-w, z - e * wrap), (-w, z + e * deep * .55), (-w + .10, z + e * deep), (w - .10, z + e * deep), (w, z + e * deep * .55), (w, z - e * wrap)]
    prof = lambda i, y, h: poly(plan[::1 if ahead else -1], .05).offset(-i, mf.JoinType.Round, quality=12).extrude(h).transform(np.array([[1, 0, 0, 0], [0, 0, 1, y], [0, 1, 0, 0]], float))
    m = M.batch_hull([prof(.012, y0, .001), prof(0, y0 + .02, y1 - y0 - .035), prof(.010, y1 - .001, .001)])
    if m.volume() < 0:
        m = m.mirror((0, 0, 1)).mirror((0, 0, 1))
    return [(m, mat, True, 1)]


def blade(k, y0, y1, out=.05, wrap=.42, ahead=True, mat="chrome"):
    """A bumper as cars had them till the eighties: a pressed blade of its own that stands `out` before the body, follows it round both corners and ends `wrap` behind them."""
    b, e, y = k.b, 1 if ahead else -1, (y0 + y1) / 2
    end = b.zf if ahead else -b.zr
    near = k.lod == NEAR
    rim = []  # half of the body's outline at that height: from behind the corner to the middle
    for z in np.linspace(end - wrap - out, end - .14, 9 if near else 4):
        lo, hi = 0., 1.4
        for _ in range(24):
            m = (lo + hi) / 2
            lo, hi = (m, hi) if float(b(np.float32(m), np.float32(y), np.float32(e * z))) < 0 else (lo, m)
        rim.append((lo, z))
    past = out - .012
    rim = [(x - past, z) for x, z in rim]  # beside the wings it hardly stands out: a car is as wide as its doors
    x1 = rim[-1][0]
    rim += [(x, _deep(b, float(x), y, e)) for x in np.linspace(x1 - .02, 0, 14 if near else 5)]
    plan = poly([*rim, *[(-x, z) for x, z in rim[-2::-1]]])
    prof = lambda i, h, t: plan.offset(out - i, mf.JoinType.Round, quality=24 if near else 8).extrude(t).transform(np.array([[1, 0, 0, 0], [0, 0, 1, h], [0, e, 0, 0]], float))
    m = M.batch_hull([prof(.026, y0, .001), prof(.004, y0 + (y1 - y0) * .22, .001), prof(0, y0 + (y1 - y0) * .55, .001), prof(.008, y1 - (y1 - y0) * .14, .001), prof(.024, y1 - .001, .001)])
    if m.volume() < 0:
        m = m.mirror((0, 0, 1)).mirror((0, 0, 1))
    z_ = end - wrap
    return [(m ^ M.cube((4, 2, wrap + 1)).translate((-2, -.2, z_ if e > 0 else -z_ - wrap - 1)), mat, True, 1)]


def step_bumper(k, w, y0, y1, z, mat="chrome", deep=.13):
    """The bar across a pickup's tail, with steps of ribbed rubber let into its top and the plate sunk in the middle."""
    out = bar(k, w, y0, y1, z, mat, deep)
    if k.lod == NEAR:
        out[0] = (out[0][0] - box(.62, .10, .03, .01, at=(0, (y0 + y1) / 2 - .01, z - deep)), mat, True, 1)
    if k.lod > FAR:
        out += [(box(w * .62, .006, deep * .62, at=(e * w * .62, y1 + .002, z - deep * .52)), "plastic", True, 1) for e in (-1, 1)]
        out += [(box(.08, .06, .20, .008, at=(0, y0 - .02, z - .02)), "plastic", True, NEAR)]
    return out


def pickup_big():
    zb, zt = -.86, -2.93  # behind the cab, and at the tailgate
    return car("pickup_big", 2018, zf=2.83, zr=-3.05, axle=(1.84, -1.84), r=.405, tw=.275, half=1.015, sill=.36, bonnet=(1.16, 1.27, 1.30), cowl=(1.52, 1.315), screen=(.98, 1.85), peak=(.10, 1.95), glass=((-.62, 1.905), (-.80, 1.40)), boot=1.325,
               belt=((1.2, 1.285), (-.7, 1.30)), face=(face_truck, 1.01, dict(h=.175)), tail=(tail_strip, 1.10, dict(h=.42, u=.80, w=.14, reach=.08)), pillars=(.22, -.72), trim="gloss", rear_line=((-.65, 1.30), (-.55, 1.86)), tuck=(.17, .16), crown=.03, plan=(.10, .16, 6), rplan=(.025, .06, 6), clad=0, tail_x=.86, handle="paint",
               nose=[(.30, 2.62), (.37, 2.76), (.48, 2.83), (.80, 2.82), (1.05, 2.805), (1.13, 2.77), (1.21, 2.68), (1.29, 2.50)], rump=[(.38, -2.98), (.46, -3.04), (.70, -3.05), (1.0, -3.045), (1.25, -3.05), (1.33, -3.04)],
               first=_bed(zb, zt, 1.015, .78, 1.33), rear=lambda b, hw: (("rear", [(-hw + .20, 1.40), (hw - .20, 1.40), (hw - .27, 1.82), (-hw + .27, 1.82)], .05, "tinted"),
                                                                         [("side", [(-.86, .45), (-.86, 1.36)], .02), ("tail", [(-.1, .70), (.84, .70), (.84, 1.40)], .03)]),
               rear_plate=.505, plate_out=.125, tint=True, creases=[([(-3, 1.12), (2.6, 1.07)], .018, .05, .16, [(-3, .8), (2.6, .5)]), ([(-1.4, .66), (1.4, .60)], .020, .03, .14, [(-1.35, 0), (-1.0, 1), (1.0, 1), (1.35, 0)])],
               flare=(.03, .22), sensors=(), tail_badge=1.10, wheels=("w_five", "w_dark", "w_twin"), mirror=(1.13, 1.36, (.23, .22, .12), "plastic", .07), flat=.6, inset=.045, arch=.055, extras=lambda k, b: step_bumper(k, .93, .40, .57, -3.045))


def pickup():
    """The smaller kind most of the world works with."""
    zb, zt = -.98, -2.48
    return car("pickup", 2014, zf=2.42, zr=-2.60, axle=(1.55, -1.54), r=.375, tw=.25, half=.92, sill=.33, bonnet=(1.0, 1.11, 1.15), cowl=(1.16, 1.165), screen=(.55, 1.68), peak=(-.15, 1.775), glass=((-.78, 1.735), (-.94, 1.28)), boot=1.17,
               belt=((.9, 1.13), (-.8, 1.155)), face=(face_shield, .90, dict(g=(.40, .36, .24), n=4, plate=.56)), tail=(tail_strip, .95, dict(h=.34, u=.82, w=.14, reach=.08)), pillars=(.0, -.84), trim="gloss", rear_line=((-.84, 1.155), (-.76, 1.70)), tuck=(.20, .22), crown=.03, plan=(.12, .18, 6), rplan=(.025, .06, 6), tail_x=.86,
               first=_bed(zb + .02, zt, .92, .74, 1.17), rump=[(.35, -2.54), (.43, -2.59), (.65, -2.60), (.90, -2.595), (1.10, -2.60), (1.175, -2.59)],
               rear=lambda b, hw: (("rear", [(-hw + .18, 1.26), (hw - .18, 1.26), (hw - .26, 1.65), (-hw + .26, 1.65)], .05), [("side", [(-1.0, .42), (-1.0, 1.21)], .02), ("tail", [(-.1, .62), (.78, .62), (.78, 1.25)], .03)]),
               rear_plate=.47, plate_out=.10, flare=(.03, .22), clad=.05, clad_y=.40, sensors=(), tail_badge=.98, wheels=("w_five", "w_steel", "w_dark"), extras=lambda k, b: step_bumper(k, .83, .38, .52, -2.595, "plastic"))


def _van(kind, year, seats=False, **o):
    """The tall European van that has gone round the world; with `seats` it carries people."""
    H = 2.50
    side_glass = []
    if seats:
        for z in (.62, -.42, -1.46, -2.40):
            side_glass.append((poly([(z, 1.33), (z, 2.02), (z - (.94 if z > -2 else .52), 2.02), (z - (.94 if z > -2 else .52), 1.33)], .05), 0, "tinted"))
    press = [("side", rect(z0, .62, z1, 1.16), .03, "paint", .007) for z0, z1 in ((-.35, -1.18), (-2.42, -2.78))]
    if not seats:
        press += [("side", poly([(z0, 1.30), (z1, 1.30), (z1, 2.02), (z0, 2.02)], .06), 0, "paint", .008) for z0, z1 in ((-.52, .62), (-1.62, -.66), (-2.78, -1.76))]
    def rear(b, hw):
        return None, [("tail", [(.0, .45), (.0, 2.40)], .011), ("tail", [(-.1, .47), (.86, .47), (.90, .60), (.90, 2.30), (.82, 2.38), (-.1, 2.38)], .05)]
    return car(kind, year, zf=2.78, zr=-2.94, axle=(1.83, -1.83), r=.345, tw=.225, half=1.0, sill=.32, bonnet=(1.02, 1.16, 1.23), cowl=(2.16, 1.25), screen=(1.28, 2.06), peak=(-.60, H), glass=((-2.75, H - .03), (-2.9, 1.3)), box2=True, back=-2.90,
               belt=((1.7, 1.17), (-2.6, 1.24)), rear_line=((.76, 1.2), (.76, 2.1)), dlo_top=1.98, face=(face_van, .86), tail=(tail_strip, .98, dict(h=.50, u=.80, w=.09, reach=.08)), pillars=(.70, None), doors=2, tuck=(.055, .045), shelf=.025, crown=.035, trim=None, hip=.80, tint=seats or None,
               plan=(.16, .20, 6), rplan=(.02, .04, 6), rump=[(.34, -2.86), (.42, -2.93), (.60, -2.94), (1.2, -2.935), (2.0, -2.925), (2.55, -2.90)], creases=[([(-2.9, 1.245), (.9, 1.245)], .006, .012, .02, [(-2.84, 0), (-2.5, 1), (.7, 1), (.95, 0)])],
               rear=rear, more_gaps=[("side", poly([(.60, .46), (-.60, .46), (-.60, 2.28), (.60, 2.28)], .05)), ("side", [(-.62, 1.215), (-2.0, 1.215)], .01)], more_patches=[("side", rect(1.36, .47, -1.36, .575), 0, "plastic", 0), ("side", rect(-2.30, .47, -2.9, .575), 0, "plastic", 0), ("tail", rect(-.2, .3, 1.4, .46), 0, "plastic", 0), *press,
                              ("tail", poly([(.10, .84), (.74, .84), (.74, 1.30), (.10, 1.30)], .05), 0, "paint", .007),
                              ("tail", poly([(.10, 1.42), (.72, 1.42), (.70, 2.05), (.10, 2.05)], .05), 0, "gloss" if o.get("glazed", True) else "paint", .006)], more_panes=side_glass,
               roof_bars=None, tail_badge=False, mirror=(1.56, 1.40, (.20, .36, .12), "plastic", .10), wheels=("w_steel", "w_cover"), rear_plate=.72, wheel=(.42, 1.20, 1.60), driver=(.42, .82, 1.02), sign=[1.0, 2.35], lamp_u=.60, dash=(1.72, 1.24, .82), modern=False, posts=(), grid=.013,
               roof=[(2.45, 1.08), (2.24, 1.215), (1.72, 1.655), (1.28, 2.06), (.98, 2.30), (.66, 2.43), (.1, H - .015), (-.6, H), (-2.75, H - .03), (-3.0, H - .06)], k_roof=.13,
               **({"seats": [(1.02, .82, .50, .62, .42)] + [(z, .80, 1.7, .60, 0) for z in (.1, -.75, -1.6, -2.35)]} if seats else {}))


def van():
    return _van("van", 2016)


def minibus():
    return _van("minibus", 2016, seats=True)


def executive():
    """Long, low and dear."""
    return car("sedan", 2014, zf=2.46, zr=-2.53, axle=(1.49, -1.47), r=.348, tw=.245, half=.94, sill=.165, bonnet=(.745, .90, .965), cowl=(.96, .975), screen=(.10, 1.385), peak=(-.48, 1.452), glass=((-1.02, 1.415), (-1.98, 1.10)), boot=1.06,
               belt=((.6, .975), (-1.5, 1.02)), face=(face_shield, .72, dict(g=(.35, .30, .24), n=7, plate=.44)), tail=(tail_wide, .87), pillars=(-.32, -1.17), wheels=("w_twin", "w_five", "w_dark"), share=.6)


def compact():
    return car("sedan", 2013, zf=2.25, zr=-2.36, axle=(1.35, -1.34), r=.318, tw=.205, half=.895, sill=.17, bonnet=(.755, .895, .97), cowl=(1.04, .98), screen=(.20, 1.39), peak=(-.38, 1.462), glass=((-.92, 1.425), (-1.80, 1.10)), boot=1.075,
               belt=((.6, .97), (-1.4, 1.02)), face=(face_slim, .72, dict(frame="chrome")), tail=(tail_block, .90, dict(h=.20, u0=.56, u1=1.18)), pillars=(-.25, -1.06), trim=None, name="TOFFEE", wheels=("w_cover", "w_ten", "w_steel"), share=1.1)


def hatch_old():
    return car("hatch", 2005, zf=2.02, zr=-1.98, axle=(1.26, -1.26), r=.305, tw=.19, half=.845, sill=.18, bonnet=(.755, .885, .965), cowl=(.93, .98), screen=(.18, 1.385), peak=(-.35, 1.455), glass=((-1.42, 1.385), (-1.8, 1.05)), box2=True, back=-1.62,
               belt=((.6, .965), (-1.35, 1.0)), rear_line=((-1.52, 1.0), (-1.24, 1.38)), face=(face_plain, .72), tail=(tail_tall, .88, dict(h=.30, u=.66, w=.15)), pillars=(-.24, -1.00), trim=None, modern=False, bumper=(.335, .40), wheels=("w_steel", "w_cover", "w_ten"), share=.9)


def crossover():
    """The sharper kind of the twenties: a high waist, thin lamps, a falling roof."""
    return car("suv_small", 2022, zf=2.26, zr=-2.28, axle=(1.34, -1.34), r=.365, tw=.235, half=.93, sill=.225, bonnet=(.94, 1.05, 1.10), cowl=(1.02, 1.115), screen=(.22, 1.535), peak=(-.38, 1.612), glass=((-1.52, 1.53), (-2.0, 1.2)), box2=True, back=-1.84,
               belt=((.7, 1.075), (-1.7, 1.165)), rear_line=((-1.80, 1.165), (-1.36, 1.55)), face=(face_slim, .86, dict(mat="gloss")), tail=(tail_wide, 1.02), pillars=(-.24, -1.09), clad=.06, spoil=True, tint=True, kick=(-1.0, .10), trim="gloss", name="NICHE", wheels=("w_dark", "w_twin", "w_five"), share=1.0)


def offroader():
    """An upright one from about 2008."""
    return car("suv_small", 2008, zf=2.18, zr=-2.24, axle=(1.31, -1.31), r=.355, tw=.225, half=.90, sill=.255, bonnet=(.96, 1.075, 1.11), cowl=(.98, 1.125), screen=(.40, 1.625), peak=(-.40, 1.725), glass=((-1.86, 1.675), (-2.1, 1.2)), box2=True, back=-2.10,
               belt=((.7, 1.09), (-1.8, 1.125)), rear_line=((-2.02, 1.125), (-1.90, 1.66)), face=(face_plain, .885, dict(frame="chrome")), tail=(tail_strip, 1.12, dict(h=.46, u=.86, w=.12)), pillars=(-.14, -1.04), posts=(-1.50,), clad=.05, roof_bars=(.0, -1.75), tint=True, trim=None, tuck=(.20, .22), modern=False, tail_x=.72,
               wheels=("w_ten", "w_five", "w_steel"), share=.7)


KINDS = {f.__name__: f for f in (sedan, executive, compact, hatch_old, crossover, offroader, saloon, hatch, suv_small, suv, suv_big, city, wagon, minivan, square, cab_london, cab_tokyo, kei, keivan, pickup_big, pickup, van, minibus)}
