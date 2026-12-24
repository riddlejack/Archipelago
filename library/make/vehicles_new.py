"""What was new between 2015 and 2025, and now fills streets: each with a face and a tail that no other here has, so that two cars of one kind that
stand together are told apart as they come nearer. Real classes, their published measures (vehicles_classes.py), no maker's car.
"""
from __future__ import annotations

import numpy as np

from vehicles import FAR, NEAR
from vehicles_cars import _bed, _deep, car, face_truck, rect, step_bumper, tail_strip
from vehicles_kinds import arc
from vehicles_shape import CS, M, box, lathe, mf, poly

# As in vehicles_cars.py: u runs from the middle of the bumper out and round its corner, y is the height of the lamps' middle, lo that of the lower
# edge of the lowest opening, s how wide the car is beside one of 1.84 m.


def _at(s, y):
    return lambda u, v: (u * s, y + v)


# ------------------------------------------------------------------------------------------------ faces

def face_mask(s, y, lo, **o):
    """Lamps and grille in one dark band right across; the light runs down to upright slots at the bumper's corners."""
    q = _at(s, y)
    lamp = dict(at="nose", p=[q(.53, -.040), q(.52, .030), q(.80, .058), q(1.06, .084), q(1.24, .096), q(1.17, .030), q(.98, -.030)], r=.010, mat="gloss", deep=.06,
                bits=[("projector", .64 * s, y - .002, .028), ("projector", .76 * s, y + .008, .028), ("projector", .88 * s, y + .018, .026)], lines=[("drl", [q(.54, .018), q(.80, .044), q(1.05, .068), q(1.18, .076)], .011)])
    return dict(lamps=[lamp], head=(.72 * s, y), plate=y - .165, badge=y - .02, press=[(1, 0, .62 * s, (lo - .02, lo + .03), (lo + .17, lo + .17), .022, .05), (1, .74 * s, .96 * s, (lo + .02, lo + .05), (lo + .26, lo + .26), .020, .05)],
                grilles=[dict(p=[q(-.3, -.075), q(.42, -.075), q(.535, -.036), q(.515, .032), q(-.3, .040)], n=5, t=.008, mat="gloss", r=.008, deep=.06, frame=o.get("frame"), fw=.007),
                         dict(p=[(-.3, lo), (.50 * s, lo), (.62 * s, lo + .045), (.56 * s, lo + .150), (-.3, lo + .150)], n=4, m=14, style="mesh", t=.007, t2=.006, mat="plastic", deep=.06),
                         dict(p=[(.80 * s, lo + .05), (.885 * s, lo + .06), (.90 * s, lo + .25), (.845 * s, lo + .25)], r=.008, n=0, style="", deep=.045)],
                patches=[("nose", poly([(.905 * s, lo + .07), (.930 * s, lo + .07), (.945 * s, lo + .245), (.915 * s, lo + .245)]), 0, "drl", .004)])


def face_closed(s, y, lo, **o):
    """No grille: a smooth nose with slanted lamps, and one low slot for what little air it takes."""
    q = _at(s, y)
    lamp = dict(at="nose", p=[q(.56, -.062), q(.575, -.012), q(.80, .040), q(1.05, .092), q(1.22, .108), q(1.15, .035), q(.98, -.030), q(.78, -.058)], r=.016, mat="gloss", deep=.065,
                bits=[("projector", .70 * s, y - .026, .032), ("projector", .83 * s, y - .006, .032)], lines=[("drl", [q(.585, -.020), q(.80, .027), q(1.04, .076), q(1.15, .086)], .012)], panes=[("amber", [q(.98, .000), q(1.07, .030), q(1.08, .050), q(.98, .020)], .015)])
    return dict(lamps=[lamp], head=(.76 * s, y), plate=lo + .215, badge=y + .055, badge_r=.032, gaps=[("nose", [(-.1, lo + .345), (.50 * s, lo + .350), (.60 * s, y - .06)], .03)],
                press=[(1, 0, .66 * s, (lo - .03, lo + .02), (lo + .16, lo + .12), .030, .06), (1, .50 * s, .98 * s, (y - .20, y - .15), (y - .075, y - .05), .010, .07)],
                grilles=[dict(p=[(-.3, lo + .01), (.54 * s, lo + .01), (.66 * s, lo + .055), (.60 * s, lo + .095), (-.3, lo + .115)], n=3, t=.008, mat="plastic", deep=.06),
                         dict(p=[(.79 * s, lo + .05), (.95 * s, lo + .085), (.945 * s, lo + .175), (.90 * s, lo + .180), (.80 * s, lo + .090)], r=.010, n=0, style="", mat="gloss", deep=.035)])


def face_veil(s, y, lo, **o):
    """Closed too, but its nose is one dark sheet from lamp to lamp, with a line of light along its head."""
    q = _at(s, y)
    lamp = dict(at="nose", p=[q(.56, -.075), q(.56, .020), q(.88, .036), q(1.10, .062), q(1.20, .066), q(1.12, .00), q(.95, -.070)], r=.014, mat="gloss", deep=.06,
                bits=[("projector", .68 * s, y - .030, .030), ("projector", .80 * s, y - .026, .030), ("projector", .92 * s, y - .018, .028)], lines=[("drl", [q(.57, .008), q(.88, .024), q(1.09, .048)], .010)])
    return dict(lamps=[lamp], head=(.76 * s, y), plate=y - .19, badge=y - .035, badge_r=.034, grilles=[
        dict(p=[(-.3, lo), (.60 * s, lo), (.80 * s, lo + .04), (.76 * s, lo + .12), (.52 * s, lo + .150), (-.3, lo + .150)], n=4, t=.010, mat="gloss", deep=.055)],
        press=[(1, 0, .84 * s, (lo - .03, lo + .02), (lo + .20, lo + .15), .018, .07), (1, .84 * s, 1.0 * s, (lo + .06, lo + .10), (y - .14, y - .14), .016, .05)],
        patches=[("nose", poly([q(-.3, -.075), q(.545, -.075), q(.545, .018), q(-.3, .010)], .004), 0, "gloss", .004), ("nose", rect(-.3, y + .014, .56 * s, y + .023), 0, "drl", .002)], gaps=[("nose", [(-.1, y - .30), (.60 * s, y - .29), (.86 * s, y - .16), (.93 * s, y - .075)], .06)])


def face_split(s, y, lo, **o):
    """Slits of light high up in the wings, and the lamps themselves down at the bumper's corners, about a broad mouth full of small cells."""
    q = _at(s, y)
    slit = dict(at="nose", p=[q(.44, -.018), q(.44, .016), q(.80, .048), q(1.08, .070), q(1.20, .072), q(1.10, .034), q(.80, .006)], r=.006, mat="gloss", deep=.03, lines=[("drl", [q(.46, .000), q(.80, .028), q(1.08, .052)], .017)], bits=[])
    low = dict(at="nose", p=[q(.70, -.245), q(.72, -.125), q(.98, -.095), q(1.03, -.130), q(1.00, -.245), q(.86, -.265)], r=.016, mat="gloss", deep=.065, bits=[("projector", .790 * s, y - .185, .034), ("projector", .905 * s, y - .180, .034)], panes=[("amber", [q(.965, -.225), q(.99, -.22), q(1.01, -.14), q(.975, -.13)], .02)])
    return dict(lamps=[slit, low], head=(.84 * s, y - .18), plate=lo + .20, badge=y - .02, grilles=[
        dict(p=[q(-.3, -.30), q(.50, -.30), q(.655, -.19), q(.66, -.10), q(.425, -.022), q(-.3, -.014)], n=7, m=15, style="mesh", t=.007, t2=.007, mat="gloss", deep=.05, r=.014),
        dict(p=[(-.3, lo + .01), (.58 * s, lo + .01), (.54 * s, lo + .070), (-.3, lo + .070)], n=2, t=.008, mat="plastic", deep=.05)],
        press=[(1, .66 * s, 1.06 * s, (y - .28, y - .26), (y - .10, y - .07), .012, .05)], patches=[("nose", poly([(-.3, lo - .05), (.50 * s, lo - .05), (.60 * s, lo - .002), (-.3, lo - .002)], .008), 0, "alloy", .003)])


def face_wall(s, y, lo, **o):
    """The full-size American kind: a tall framed grille with bars right across, and lamps bent like brackets round its sides."""
    q = _at(s, y)
    lamp = dict(at="nose", p=[q(.600, -.030), q(.600, .105), q(1.00, .105), q(1.14, .095), q(1.10, .020), q(.99, -.010), q(.97, -.230), q(.86, -.230), q(.83, -.030)], r=.014, mat="gloss", deep=.07,
                bits=[("projector", .690 * s, y + .048, .036), ("projector", .815 * s, y + .048, .036), ("projector", .935 * s, y + .046, .034)], lines=[("drl", [q(.915, -.218), q(.915, -.012), q(.88, .008), q(.615, .008)], .017)], panes=[("amber", [q(1.01, .020), q(1.09, .035), q(1.11, .088), q(1.02, .092)], .02)])
    c = o.get("bars", (.055, -.035, -.125))
    return dict(lamps=[lamp], head=(.76 * s, y + .04), plate=lo + .15, badge=y - .035, badge_r=.055, grilles=[
        dict(p=[q(-.3, -.235), q(.54, -.235), q(.575, -.205), q(.575, .100), q(-.3, .100)], r=.018, n=6, m=9, style="mesh", t=.008, t2=.007, mat="gloss", frame="chrome", fw=.018, deep=.07, chrome=[(y + v, .026) for v in c]),
        dict(p=[(-.3, lo + .015), (.56 * s, lo + .015), (.62 * s, lo + .085), (-.3, lo + .085)], n=2, t=.012, mat="plastic", deep=.05),
        dict(p=[(.80 * s, lo + .115), (.97 * s, lo + .125), (.96 * s, lo + .20), (.81 * s, lo + .19)], r=.012, n=0, style="", mat="gloss", deep=.035)], fogs=[(.88 * s, lo + .155, .026)],
        press=[(1, 0, .70 * s, (lo - .02, lo - .02), (lo + .105, lo + .105), .020, .04), (1, 0, 1.4, (y - .30, y - .30), (y - .262, y - .262), .010, .03)], gaps=[("nose", [(-.1, y - .275), (.80 * s, y - .275), (.90 * s, y - .225)], .03)])


def face_stack(s, y, lo, **o):
    """Upright lamps, two cells one above the other in a frame of light, at the ends of a wide shallow grille; a bright skid under the chin."""
    q = _at(s, y)
    lamp = dict(at="nose", p=[q(.72, -.150), q(.71, .082), q(.92, .094), q(1.11, .086), q(1.08, -.060), q(1.00, -.150)], r=.018, mat="gloss", deep=.07,
                bits=[("projector", .845 * s, y + .030, .038), ("projector", .845 * s, y - .075, .038)], lines=[("drl", [q(.74, -.136), q(.73, .066), q(.92, .079), q(1.07, .072)], .013), ("drl", [q(.955, -.136), q(.965, .064)], .011)])
    return dict(lamps=[lamp], head=(.84 * s, y), plate=lo + .205, badge=y + .095, badge_r=.038, grilles=[
        dict(p=[q(-.3, -.155), q(.58, -.155), q(.675, -.110), q(.675, .050), q(-.3, .062)], r=.020, n=5, m=11, style="mesh", t=.010, t2=.008, mat=o.get("mat", "steel"), frame=o.get("frame", "chrome"), fw=.013, deep=.065),
        dict(p=[(-.3, lo + .02), (.60 * s, lo + .02), (.70 * s, lo + .06), (.64 * s, lo + .13), (-.3, lo + .13)], n=3, t=.010, mat="plastic", deep=.055)],
        fogs=[], patches=[("nose", poly([(-.3, lo - .045), (.52 * s, lo - .045), (.62 * s, lo + .008), (-.3, lo + .008)], .008), 0, "alloy", .004)],
        press=[(1, .76 * s, 1.02 * s, (lo + .02, lo + .05), (y - .20, y - .20), .020, .05), (1, 0, .72 * s, (lo - .02, lo + .02), (lo + .155, lo + .155), .018, .04)], gaps=[("nose", [(-.1, y - .205), (.68 * s, y - .205), (.88 * s, y - .185), (.94 * s, y - .145)], .04)])


def face_frame(s, y, lo, **o):
    """Round lamps at the ends of one flat black panel, squared off all round; a bumper of its own with hooks to be towed by."""
    r = .098
    lamp = dict(at="nose", p=CS.circle(r, 36).translate((.70 * s, y)), mat="gloss", deep=.05, bits=[("bowl", .70 * s, y, r * .70, .03)], lines=[("drl", arc(.70 * s, y, r * .86, 200, -20, 14), .015), ("drl", arc(.70 * s, y, r * .86, 20, 160, 10)[::-1], .015)][:1], cover="lens")
    blink = dict(at="nose", p=poly([(.86 * s, y - .035), (.86 * s, y + .035), (.905 * s, y + .035), (.905 * s, y - .035)], .006), mat="amber", deep=.012)
    panel = poly([(-.3, y - .125), (.86 * s, y - .125), (.93 * s, y - .09), (.93 * s, y + .09), (.86 * s, y + .125), (-.3, y + .125)], .02)
    hook = [("nose", rect(.42 * s, lo + .10, .50 * s, lo + .165), .008, "tail" if o.get("hooks") else "steel", .002)]
    return dict(lamps=[lamp, blink], head=(.70 * s, y), plate=lo + .15, badge=y, badge_r=.05, grilles=[
        dict(p=[(-.3, y - .075), (.545 * s, y - .075), (.545 * s, y + .075), (-.3, y + .075)], r=.012, n=2, m=8, style="mesh", t=.030, t2=.010, mat="plastic", deep=.06),
        dict(p=[(-.3, lo + .015), (.52 * s, lo + .015), (.57 * s, lo + .075), (-.3, lo + .075)], n=2, t=.010, mat="plastic", deep=.05)],
        patches=[("nose", panel, 0, "plastic", .004), ("nose", rect(-.3, lo - .1, 1.62 * s, lo + .235), 0, "plastic", 0), *hook], fogs=[(.72 * s, lo + .13, .036)], gaps=[("nose", [(-.1, lo + .245), (1.3 * s, lo + .245)], .02)],
        press=[(1, 0, 1.4, (lo + .215, lo + .215), (lo + .262, lo + .262), .022, .03)])


def face_hex(s, y, lo, **o):
    """A big six-sided opening pinched by two blunt lamps, thick black round the edge: the look of what is sold for the mountains and driven to school."""
    q = _at(s, y)
    lamp = dict(at="nose", p=[q(.52, -.060), q(.47, .038), q(.72, .070), q(1.00, .080), q(1.17, .078), q(1.16, .005), q(1.04, -.062), q(.80, -.074)], r=.012, mat="gloss", deep=.065,
                bits=[("projector", .665 * s, y - .006, .038), ("bowl", .835 * s, y + .004, .040)], lines=[("drl", [q(.535, -.045), q(.505, .026), q(.60, .040)], .016), ("drl", [q(.92, -.050), q(1.03, -.044), q(1.12, .010), q(1.13, .064)], .016)], panes=[("amber", [q(.93, .010), q(1.08, .018), q(1.09, .062), q(.93, .058)], .015)])
    return dict(lamps=[lamp], head=(.74 * s, y), plate=y - .215, badge=y - .005, badge_r=.05, grilles=[
        dict(p=[q(-.3, -.170), q(.40, -.170), q(.515, -.085), q(.435, .052), q(-.3, .060)], r=.016, n=6, m=11, style="mesh", t=.009, t2=.009, mat="plastic", frame="gloss", fw=.020, deep=.065, chrome=[] if o.get("plain") else [(y - .070, .016)]),
        dict(p=[(-.3, lo + .01), (.48 * s, lo + .01), (.58 * s, lo + .06), (.50 * s, lo + .125), (-.3, lo + .125)], n=3, t=.010, mat="plastic", deep=.055),
        dict(p=[(.74 * s, lo + .07), (.98 * s, lo + .09), (1.01 * s, lo + .22), (.80 * s, lo + .20)], r=.014, n=0, style="", mat="plastic", deep=.040)], fogs=[(.885 * s, lo + .145, .036)],
        press=[(1, .60 * s, 1.05 * s, (y - .21, y - .17), (y - .105, y - .09), .008, .07)], patches=[("nose", poly([(-.3, lo - .05), (.40 * s, lo - .05), (.50 * s, lo - .005), (-.3, lo - .005)], .008), 0, "steel", .004)])


def face_wedge(s, y, lo, **o):
    """European: a mere slit between narrow lamps, and all the air through a broad grid beneath."""
    q = _at(s, y)
    lamp = dict(at="nose", p=[q(.46, -.052), q(.455, .012), q(.72, .040), q(1.02, .078), q(1.20, .088), q(1.15, .015), q(.98, -.038), q(.74, -.062)], r=.012, mat="gloss", deep=.065,
                bits=[("projector", .60 * s, y - .020, .030), ("projector", .73 * s, y - .012, .032), ("bowl", .90 * s, y + .010, .032)], lines=[("drl", [q(.47, -.040), q(.74, -.050), q(.97, -.027), q(1.12, .022), q(1.16, .072)], .012)])
    return dict(lamps=[lamp], head=(.70 * s, y), plate=lo + .235, badge=y - .008, badge_r=.045, grilles=[
        dict(p=[q(-.3, -.036), q(.445, -.036), q(.44, .010), q(-.3, .016)], n=2, t=.007, mat="gloss", r=.006, deep=.045, frame=o.get("frame"), fw=.006),
        dict(p=[(-.3, lo + .01), (.66 * s, lo + .01), (.72 * s, lo + .03), (.62 * s, lo + .175), (-.3, lo + .175)], n=6, m=17, style="mesh", t=.006, t2=.005, mat="gloss", deep=.055, r=.014),
        dict(p=[(.80 * s, lo + .06), (.97 * s, lo + .06), (.98 * s, lo + .19), (.90 * s, lo + .20)], r=.010, n=2, t=.010, mat="gloss", deep=.045)],
        press=[(1, 0, .72 * s, (lo - .02, lo - .02), (lo + .20, lo + .20), .016, .04)])


def face_smile(s, y, lo, **o):
    """Small cars' cheer: wide-awake oval lamps, a thin upper slot curving between them and a round-ended mouth with fogs in its cheeks."""
    q = _at(s, y)
    lamp = dict(at="nose", p=[q(.50, -.058), q(.49, .030), q(.66, .075), q(.92, .116), q(1.12, .128), q(1.14, .062), q(1.02, -.022), q(.78, -.070)], r=.028, mat="reflector", deep=.07,
                bits=[("projector", .655 * s, y + .002, .046), ("bowl", .845 * s, y + .030, .048)], lines=[("drl", [q(.51, -.040), q(.78, -.054), q(1.00, -.010), q(1.10, .062)], .015)], panes=[("amber", [q(.95, .035), q(1.08, .060), q(1.09, .108), q(.96, .090)], .015)])
    return dict(lamps=[lamp], head=(.70 * s, y), plate=lo + .245, badge=y + .008, badge_r=.045, grilles=[
        dict(p=[q(-.3, -.052), q(.30, -.046), q(.475, -.018), q(.47, .014), q(.30, -.004), q(-.3, -.012)], n=1, t=.006, mat="gloss", r=.004, frame=o.get("frame", "chrome"), fw=.006, deep=.04),
        dict(p=[(-.3, lo), (.50 * s, lo), (.62 * s, lo + .06), (.58 * s, lo + .165), (-.3, lo + .180)], n=4, m=12, style="mesh", t=.008, t2=.007, mat="plastic", deep=.055, r=.045)],
        fogs=[(.84 * s, lo + .115, .040)], press=[(1, .70 * s, .99 * s, (lo + .03, lo + .04), (lo + .20, lo + .20), .016, .06)])


def face_ute(s, y, lo, **o):
    """A midsize pickup: a deep opening wider at its foot, square lamps notched into it, a bumper in the car's paint with a dark middle."""
    q = _at(s, y)
    lamp = dict(at="nose", p=[q(.56, -.090), q(.54, .085), q(.80, .090), q(1.09, .088), q(1.08, -.010), q(.99, -.085)], r=.012, mat="gloss", deep=.07,
                bits=[("projector", .685 * s, y - .002, .044), ("bowl", .855 * s, y + .006, .046)], lines=[("drl", [q(.575, -.076), q(.555, .070), q(.80, .075), q(.98, .074)], .017)], panes=[("amber", [q(.955, -.060), q(1.04, -.01), q(1.06, .07), q(.955, .07)], .02)])
    return dict(lamps=[lamp], head=(.74 * s, y), plate=lo + .13, badge=y + .005, badge_r=.055, grilles=[
        dict(p=[q(-.3, -.200), q(.60, -.200), q(.610, -.150), q(.515, -.060), q(.505, .080), q(-.3, .080)], r=.018, n=4, m=9, style="mesh", t=.016, t2=.010, mat="plastic", frame="gloss", fw=.022, deep=.07),
        dict(p=[(-.3, lo + .01), (.54 * s, lo + .01), (.60 * s, lo + .07), (-.3, lo + .07)], n=2, mat="plastic", deep=.05),
        dict(p=[(.76 * s, lo + .06), (.98 * s, lo + .08), (.98 * s, lo + .20), (.80 * s, lo + .19)], r=.012, n=0, style="", mat="plastic", deep=.04)], fogs=[(.875 * s, lo + .13, .036)],
        patches=[("nose", poly([(-.3, lo - .1), (.72 * s, lo - .1), (.70 * s, lo + .09), (.64 * s, lo + .235), (-.3, lo + .235)], .01), 0, "plastic", .003)],
        gaps=[("nose", [(.62 * s, y - .235), (.84 * s, y - .220), (.98 * s, y - .08)], .03)])


def face_panel(s, y, lo, **o):
    """A big van of the American pattern: tall lamps standing on end, between them a deep dark opening with three thick bars."""
    q = _at(s, y)
    lamp = dict(at="nose", p=[q(.66, -.120), q(.63, .060), q(.74, .190), q(.98, .235), q(1.08, .190), q(1.04, .020), q(.94, -.120)], r=.022, mat="reflector", deep=.07,
                bits=[("bowl", .800 * s, y - .040, .062), ("bowl", .845 * s, y + .105, .056)], panes=[("amber", [q(.93, .080), q(1.03, .085), q(1.05, .185), q(.95, .205)], .02)])
    return dict(lamps=[lamp], head=(.80 * s, y), plate=lo + .19, badge=y + .175, badge_r=.045, grilles=[
        dict(p=[q(-.3, -.150), q(.52, -.150), q(.605, -.080), q(.57, .080), q(-.3, .100)], r=.02, n=3, t=.030, mat="plastic", frame=o.get("frame", "gloss"), fw=.014, deep=.07),
        dict(p=[(-.3, lo + .02), (.60 * s, lo + .02), (.56 * s, lo + .11), (-.3, lo + .11)], n=3, mat="plastic", deep=.05)], fogs=[(.84 * s, lo + .15, .040)],
        patches=[("nose", rect(-.3, 0, 1.75, y - .18), 0, "plastic", 0)], gaps=[("nose", [(-.1, y - .17), (1.4, y - .17)], .02)])


# ------------------------------------------------------------------------------------------------ tails

def tail_beam(s, y, **o):
    """One thin lamp right across, turned down at its ends."""
    q = _at(s, y)
    d = o.get("down", .10)
    return dict(at="tail", p=[q(-.3, -.022), q(-.3, .024), q(.70, .030), q(1.02, .040), q(1.20, .038), q(1.15, -d * .4), q(1.0, -d), q(.88, -d), q(.80, -.022)], r=.010,
                lines=[("tail_lit", [q(-.3, .006), q(.72, .010), q(1.02, .018), q(1.14, .012)], .011), ("tail_lit", [q(.92, -d * .84), q(1.0, -d * .80), q(1.09, -d * .3)], .012)], panes=[("amber", [q(.88, -d * .66), q(1.02, -d * .60), q(1.08, -.018), q(.86, -.018)])],
                badge=o.get("badge", y + .055), press=[(-1, 0, .84 * s, (y - .13, y - .13), (y - .03, y - .03), .014, .06)], word=y - .065)


def tail_ring(s, y, **o):
    """Each lamp an open ring of light, blunt at its inner end."""
    q = _at(s, y)
    return dict(at="tail", p=[q(.50, -.075), q(.46, .010), q(.52, .052), q(.86, .070), q(1.12, .074), q(1.20, .060), q(1.15, -.010), q(.98, -.075)], r=.022,
                lines=[("tail_lit", [q(.98, -.058), q(.53, -.058), q(.485, .008), q(.53, .036), q(.86, .053), q(1.13, .056)], .016)], panes=[("amber", [q(.62, .000), q(.86, .008), q(.86, .032), q(.62, .020)]), ("reverse", [q(.60, -.040), q(.84, -.040), q(.84, -.012), q(.60, -.012)])],
                press=[(-1, 0, .52 * s, (y - .20, y - .20), (y - .010, y - .010), .016, .06)], badge=y + .035, word=y - .115)


def tail_claw(s, y, **o):
    """A dark band across the tailgate that ends in two barbs of light either side."""
    q = _at(s, y)
    return dict(at="tail", p=[q(-.3, -.016), q(-.3, .036), q(.62, .044), q(1.00, .060), q(1.20, .058), q(1.14, -.050), q(1.02, -.170), q(.93, -.170), q(.955, -.030), q(.80, -.030), q(.74, -.150), q(.65, -.150), q(.66, -.022)], r=.008,
                lines=[("tail_lit", [q(-.3, .012), q(.62, .018), q(1.10, .036)], .010), ("tail_lit", [q(1.03, .02), q(1.055, -.050), q(.98, -.150)], .020), ("tail_lit", [q(.735, .01), q(.745, -.050), q(.70, -.135)], .020)],
                press=[(-1, 0, .70 * s, (y - .25, y - .25), (y - .06, y - .06), .016, .06)], badge=y + .085, word=y - .11)


def tail_post(s, y, h=.46, **o):
    """Long thin lamps that stand on end and follow the edge of the back window up."""
    q = lambda a, v: (a * s, y + v * h)
    return dict(at="tail", p=[q(.70, -.46), q(.735, -.02), q(.80, .54), q(1.02, .56), q(1.10, .30), q(1.06, -.10), q(1.02, -.44)], r=.022, lines=[("tail_lit", [q(.735, -.40), q(.775, .0), q(.835, .47)], .020), ("tail_lit", [q(.76, -.38), q(.98, -.36), q(1.03, -.10)], .016)],
                panes=[("amber", [q(.83, -.04), q(1.02, -.02), q(1.04, .14), q(.85, .14)]), ("reverse", [q(.80, -.26), q(.98, -.24), q(1.00, -.10), q(.81, -.10)])], press=[(-1, 0, .60 * s, (y - .30, y - .30), (y - .06, y - .06), .018, .07)])


def tail_hook(s, y, **o):
    """Short and square, bent like an L, on the corner and into the tailgate."""
    q = _at(s, y)
    return dict(at="tail", p=[q(.56, -.010), q(.56, .070), q(.90, .078), q(1.18, .078), q(1.15, -.110), q(1.04, -.140), q(.90, -.135), q(.875, -.014)], r=.014, lines=[("tail_lit", [q(.58, .052), q(.95, .058), q(.97, -.118)], .016), ("tail_lit", [q(1.09, .055), q(1.08, -.110)], .014)],
                panes=[("amber", [q(.90, -.05), q(.955, -.05), q(.955, .035), q(.90, .035)]), ("reverse", [q(.60, .000), q(.84, .002), q(.84, .034), q(.60, .032)])], press=[(-1, 0, .54 * s, (y - .17, y - .17), (y + .03, y + .03), .016, .05)], word=y - .05)


def tail_cube(s, y, **o):
    """Small upright boxes of light, as on anything with its spare wheel outside."""
    q = _at(s, y)
    return dict(at="tail", reach=.08, p=[q(.80, -.105), q(.80, .105), q(1.00, .105), q(1.00, -.105)], r=.012, lines=[("tail_lit", [q(.985, -.09), q(.815, -.09), q(.815, .09), q(.985, .09)], .016)], panes=[("amber", [q(.84, .010), q(.96, .010), q(.96, .065), q(.84, .065)]), ("reverse", [q(.84, -.065), q(.96, -.065), q(.96, -.012), q(.84, -.012)])])


# ------------------------------------------------------------------------------------------------ designs

def fastback():
    """A midsize saloon whose roof runs down to the end of its boot."""
    return car("sedan", 2021, zf=2.44, zr=-2.46, axle=(1.45, -1.40), r=.342, tw=.235, half=.93, sill=.160, bonnet=(.755, .865, .925), cowl=(.96, .945), screen=(.06, 1.365), peak=(-.46, 1.437), glass=((-1.02, 1.395), (-2.08, 1.085)), boot=1.045,
               belt=((.6, .945), (-1.55, 1.02)), face=(face_mask, .695), tail=(tail_beam, .905), pillars=(-.32, -1.15), trim="gloss", ribs=(.60, .38, .012), badge="bar", name="FLUTE", wheels=("w_fork", "w_twin", "w_dark"), share=1.2, rear_plate=.60, plan=(.17, .16, 6), k_end=.035, k_corner=.09,
               creases=[([(-2.4, .90), (-1.2, .855), (.6, .80), (2.1, .69)], .016, .035, .07, [(-2.4, .6), (-1.9, 1), (1.3, 1), (2.0, .2)]), ([(-1.1, .40), (1.1, .31)], .020, .03, .10, [(-1.12, 0), (-.7, 1), (.65, 1), (1.05, 0)])])


def electric():
    """A saloon with nothing under its short bonnet: the screen far forward, a roof of glass, handles that lie flush."""
    return car("sedan", 2020, zf=2.33, zr=-2.36, axle=(1.47, -1.41), r=.335, tw=.235, half=.925, sill=.150, bonnet=(.735, .865, .935), cowl=(1.18, .955), screen=(.20, 1.375), peak=(-.34, 1.443), glass=((-1.00, 1.385), (-2.00, 1.085)), boot=1.095,
               belt=((.8, .955), (-1.5, 1.03)), face=(face_closed, .665), tail=(tail_ring, .90), pillars=(-.20, -1.10), trim="gloss", handle="flush", black_roof=(.16, -.97, .53), badge="hex", wheels=("w_aero", "w_dark", "w_fork"), share=1.3, rear_plate=.66, shelf=.09, plan=(.14, .20, 6), garnish="gloss",
               creases=[([(-2.3, .84), (0, .76), (2.0, .66)], .008, .05, .10, [(-2.3, .8), (-1.6, 1), (1.2, .6), (1.9, 0)]), ([(-1.1, .42), (1.1, .33)], .022, .03, .13, [(-1.12, 0), (-.7, 1), (.65, 1), (1.05, 0)])])


def coupe_cross():
    """A tall electric car with a saloon's falling roof."""
    return car("suv_small", 2022, zf=2.36, zr=-2.39, axle=(1.47, -1.42), r=.365, tw=.245, half=.955, sill=.190, bonnet=(.865, .985, 1.045), cowl=(1.20, 1.065), screen=(.20, 1.535), peak=(-.36, 1.615), glass=((-1.42, 1.505), (-2.16, 1.19)), box2=True, back=-1.70,
               belt=((.8, 1.055), (-1.8, 1.165)), rear_line=((-1.96, 1.16), (-1.18, 1.56)), kick=(-1.10, .07), face=(face_veil, .815), tail=(tail_beam, 1.02, dict(down=.07, badge=.965)), pillars=(-.22, -1.12), trim="gloss", clad=.040, clad_y=.30, tint=True, handle="flush", black_roof=(.13, -1.30, .55), badge="ring", spoil=True,
               wheels=("w_aero", "w_fork", "w_vee"), share=1.2, rear_plate=.70, ribs=(.62, .40, .009), k_end=.04)


def split():
    """Sharp-edged, its lamps where other cars have their fogs."""
    return car("suv_small", 2021, zf=2.29, zr=-2.32, axle=(1.36, -1.34), r=.365, tw=.240, half=.932, sill=.215, bonnet=(.975, 1.075, 1.115), cowl=(1.02, 1.13), screen=(.26, 1.575), peak=(-.42, 1.655), glass=((-1.62, 1.565), (-2.05, 1.2)), box2=True, back=-1.92,
               belt=((.7, 1.09), (-1.75, 1.165)), rear_line=((-1.92, 1.165), (-1.42, 1.60)), kick=(-1.00, .12), face=(face_split, .925), tail=(tail_claw, 1.03), pillars=(-.24, -1.10), trim="chrome", clad=.055, arch_form="square", roof_bars=(.0, -1.45), tint=True, spoil=True, badge="bar", name="TILE", garnish="gloss",
               wheels=("w_vee", "w_fork", "w_ten"), share=1.1, rear_plate=.62, ribs=(.60, .36, .014), k_end=.03, k_corner=.09, plan=(.12, .17, 6),
               creases=[([(-2.3, .98), (-.9, .90), (-.2, .70), (2.0, .97)], .018, .04, .09, [(-2.2, .7), (-1.6, 1), (-.4, .8), (0, .2), (.6, .8), (1.8, .3)]), ([(-1.1, .47), (1.1, .40)], .022, .03, .12, [(-1.12, 0), (-.7, 1), (.65, 1), (1.05, 0)])])


def trail():
    """Square-shouldered and upright, black to well above its sills."""
    return car("suv_small", 2020, zf=2.28, zr=-2.33, axle=(1.35, -1.34), r=.370, tw=.235, half=.935, sill=.245, bonnet=(1.02, 1.115, 1.145), cowl=(1.02, 1.16), screen=(.40, 1.625), peak=(-.40, 1.705), glass=((-1.90, 1.655), (-2.16, 1.22)), box2=True, back=-2.12,
               belt=((.75, 1.12), (-1.9, 1.15)), rear_line=((-2.08, 1.15), (-1.86, 1.66)), face=(face_hex, .955), tail=(tail_hook, 1.055), pillars=(-.17, -1.08), posts=(-1.60,), trim="gloss", clad=.065, clad_y=.47, arch_form="square", roof_bars=(.05, -1.70), tint=True, badge="disc", name="CHUTE", tuck=(.20, .22),
               wheels=("w_dark", "w_vee", "w_five"), share=1.3, rear_plate=.80, ribs=(.62, .46, .018), k_end=.03, k_corner=.075, soft=.6, plan=(.10, .14, 6), rplan=(.06, .10, 6), garnish="gloss",
               creases=[([(-2.3, 1.03), (2.1, 1.0)], .014, .05, .06, [(-2.3, .8), (2.1, .6)]), ([(-1.1, .60), (1.1, .56)], .022, .03, .12, [(-1.12, 0), (-.8, 1), (.75, 1), (1.05, 0)])])


def family():
    """Three rows for people with children, dressed as something dearer."""
    return car("suv", 2021, zf=2.46, zr=-2.51, axle=(1.46, -1.45), r=.385, tw=.250, half=.988, sill=.225, bonnet=(1.055, 1.150, 1.185), cowl=(1.10, 1.20), screen=(.42, 1.665), peak=(-.42, 1.755), glass=((-1.98, 1.685), (-2.3, 1.28)), box2=True, back=-2.24,
               belt=((.8, 1.155), (-2.1, 1.18)), rear_line=((-2.28, 1.18), (-1.98, 1.70)), face=(face_stack, .960), tail=(tail_post, 1.10), pillars=(-.13, -1.12), posts=(-1.70,), trim="chrome", clad=.045, clad_y=.36, roof_bars=(.1, -1.85, "chrome"), tint=True, rows=3, spoil=True, badge="ring", name="FELT", garnish="chrome",
               wheels=("w_twin", "w_fork", "w_five"), share=1.3, rear_plate=.92, ribs=(.66, .52, .012), k_end=.035, k_corner=.085, soft=.7, plan=(.10, .15, 6), rplan=(.07, .11, 6), tail_x=.60, handle="chrome",
               creases=[([(-2.4, 1.03), (2.2, .985)], .012, .05, .08, [(-2.4, .8), (-1.8, 1), (1.6, 1), (2.2, .4)]), ([(-1.1, .52), (1.1, .46)], .022, .03, .13, [(-1.12, 0), (-.7, 1), (.65, 1), (1.05, 0)])])


def fullsize():
    """The longest American one, a pickup underneath."""
    return car("suv", 2021, zf=2.62, zr=-2.73, axle=(1.57, -1.50), r=.410, tw=.275, half=1.025, sill=.300, bonnet=(1.175, 1.265, 1.290), cowl=(1.26, 1.305), screen=(.70, 1.825), peak=(-.40, 1.925), glass=((-2.33, 1.875), (-2.56, 1.40)), box2=True, back=-2.56,
               belt=((.95, 1.27), (-2.3, 1.295)), rear_line=((-2.50, 1.295), (-2.34, 1.87)), face=(face_wall, 1.035), tail=(tail_strip, 1.10, dict(h=.60, u=.79, w=.12, reach=.09)), pillars=(-.04, -1.10), posts=(-1.70,), trim="chrome", roof_bars=(.2, -2.2, "chrome"), tint=True, rows=3, tuck=(.16, .15), tail_x=.76,
               nose=[(.28, 2.42), (.34, 2.55), (.46, 2.61), (.70, 2.62), (1.06, 2.610), (1.17, 2.575), (1.24, 2.46), (1.30, 2.28)], wheels=("w_five", "w_fork", "w_dark"), where="US CA MX", share=.9, crown=.03, tris=(420, 1500, 3500), badge="hex", name="HEFT", garnish="gloss", handle="chrome", k_end=.03, k_corner=.07, soft=.5, ribs=(.74, .60, .020),
               plan=(.08, .13, 6), rplan=(.04, .08, 6), rear_plate=.98, creases=[([(-2.6, 1.13), (2.4, 1.10)], .014, .05, .08, [(-2.6, .9), (2.3, .7)]), ([(-1.1, .62), (1.15, .58)], .020, .03, .14, [(-1.12, 0), (-.8, 1), (.8, 1), (1.12, 0)])])


def _spare(k, b):
    """The fifth wheel, on the tailgate."""
    if k.lod == FAR:
        return [(M.cylinder(.20, .36, .36, 14).translate((0, 1.00, b.zr - .19)), "rubber", True, FAR)]
    n = 40 if k.lod == NEAR else 20
    z = b.zr + .015
    turn = lambda prof: lathe(prof, n).rotate((0, 90, 0)).translate((0, 1.00, z))
    out = [(turn([(.20, 0), (.20, .20), (.245, .215), (.34, .212), (.375, .185), (.39, .150), (.39, .05), (.36, 0)]), "rubber", True, 1), (turn([(0, .02), (0, .175), (.06, .175), (.075, .155), (.15, .135), (.205, .185), (.215, .20), (.225, .195), (.225, .02)]), "gloss", True, 1)]
    return out + [(M.batch_hull([box(.30, .10, .03, at=(0, 1.0, z - .01)), box(.12, .10, .05, at=(0, 1.0, z - .05))]), "plastic", True, 1)]


def fourby():
    """For rough ground: flat sides, a flat screen, wings that stand out over big tyres, a wheel on its back."""
    return car("suv", 2021, zf=2.36, zr=-2.24, axle=(1.48, -1.46), r=.410, tw=.265, half=.965, sill=.400, bonnet=(1.215, 1.275, 1.295), cowl=(1.00, 1.31), screen=(.60, 1.775), peak=(-.30, 1.860), glass=((-2.04, 1.825), (-2.16, 1.36)), box2=True, back=-2.16,
               belt=((.8, 1.285), (-2.0, 1.295)), rear_line=((-2.05, 1.295), (-1.98, 1.80)), face=(face_frame, 1.085), tail=(tail_cube, 1.10), pillars=(-.14, -1.08), posts=(-1.62,), trim=None, clad=.075, clad_y=.52, arch_form="square", tint=True, tuck=(.10, .10), shelf=.075, tail_x=.74,
               nose=[(.38, 2.22), (.44, 2.32), (.52, 2.36), (.70, 2.36), (.73, 2.315), (1.14, 2.305), (1.22, 2.275), (1.30, 2.10)], rump=[(.41, -2.18), (.48, -2.235), (.70, -2.24), (.76, -2.20), (1.28, -2.185), (1.40, -2.175), (1.80, -2.13), (1.86, -2.05)],
               wheels=("w_vee", "w_dark", "w_steel"), share=.45, crown=.025, badge=None, k_end=.022, k_corner=.055, k_roof=.05, soft=.35, plan=(.04, .08, 6), rplan=(.02, .05, 6), ribs=(.70, .66, .014), black_roof=(.58, -2.2), flare=(.040, .20), inset=.020, handle="plastic", extras=_spare,
               creases=[([(-2.2, 1.18), (2.2, 1.17)], .012, .03, .05, [(-2.2, .9), (2.2, .8)])], rear_plate=.525, plate_out=.012, mirror=(.70, 1.42, (.24, .20, .11), "plastic", .06), sensors=(.70, .60))


def hatch_new():
    return car("hatch", 2021, zf=2.13, zr=-2.15, axle=(1.31, -1.32), r=.325, tw=.225, half=.898, sill=.160, bonnet=(.755, .895, .965), cowl=(.98, .985), screen=(.18, 1.385), peak=(-.42, 1.455), glass=((-1.47, 1.385), (-1.93, 1.06)), box2=True, back=-1.70,
               belt=((.6, .975), (-1.5, 1.015)), rear_line=((-1.50, 1.015), (-1.13, 1.40)), face=(face_wedge, .705, dict(frame="chrome")), tail=(tail_hook, .905), pillars=(-.27, -1.08), trim=None, spoil=True, badge="ring", name="LIFT", wheels=("w_fork", "w_twin", "w_five"), share=1.3, tint=True, k_end=.032, k_corner=.09, ribs=(.60, .34, .010),
               rear_plate=.55, creases=[([(-2.1, .845), (1.9, .725)], .014, .03, .08, [(-2.1, .7), (-1.6, 1), (1.2, 1), (1.85, .2)]), ([(-1.1, .42), (1.1, .33)], .020, .03, .12, [(-1.12, 0), (-.7, 1), (.65, 1), (1.05, 0)])])


def supermini():
    """The size most of Europe buys: short ends, big eyes."""
    return car("hatch", 2019, zf=2.03, zr=-2.02, axle=(1.27, -1.29), r=.312, tw=.205, half=.872, sill=.165, bonnet=(.775, .915, .985), cowl=(1.00, 1.005), screen=(.24, 1.375), peak=(-.34, 1.445), glass=((-1.42, 1.375), (-1.82, 1.06)), box2=True, back=-1.66,
               belt=((.7, .985), (-1.35, 1.065)), rear_line=((-1.50, 1.065), (-1.12, 1.40)), kick=(-.80, .10), face=(face_smile, .735), tail=(tail_ring, .895), pillars=(-.20, -1.00), trim=None, spoil=True, badge="disc", name="TUFT", wheels=("w_ten", "w_cover", "w_five"), share=1.2, ribs=(.56, .30, .010), rear_plate=.56,
               creases=[([(-2.0, .87), (-1.2, .84), (.4, .70), (1.6, .60)], .012, .05, .10, [(-2.0, .9), (-1.0, 1), (0, .3), (.8, 0)]), ([(-1.0, .43), (1.0, .32)], .024, .03, .12, [(-1.05, 0), (-.6, 1), (.6, 1), (1.0, 0)])])


def minivan_new():
    """Lower and sharper than the one before, sliding doors on a rail."""
    return car("minivan", 2021, zf=2.46, zr=-2.70, axle=(1.55, -1.51), r=.355, tw=.240, half=.992, sill=.180, bonnet=(.925, 1.045, 1.085), cowl=(1.36, 1.10), screen=(.50, 1.620), peak=(-.50, 1.740), glass=((-2.30, 1.660), (-2.55, 1.2)), box2=True, back=-2.44,
               belt=((1.1, 1.065), (-2.2, 1.165)), rear_line=((-2.52, 1.165), (-2.20, 1.68)), kick=(-1.70, .10), face=(face_mask, .815, dict(frame="chrome")), tail=(tail_claw, 1.10), pillars=(.03, -1.12), posts=(-1.90,), tint=True, rows=3, trim="chrome", spoil=True, badge="bar", name="LOFT", garnish="chrome",
               more_gaps=[("side", [(-1.14, .990), (-2.36, 1.015)], .01)], wheels=("w_twin", "w_fork", "w_ten"), share=1.1, ribs=(.62, .46, .014), k_corner=.10, k_end=.035, rear_plate=.80, roof_bars=(.0, -2.1, "chrome"),
               creases=[([(-2.6, 1.00), (-1.0, .90), (2.0, .80)], .015, .04, .09, [(-2.5, .8), (1.4, 1), (2.0, .2)]), ([(-1.1, .43), (1.1, .34)], .022, .03, .13, [(-1.12, 0), (-.7, 1), (.75, 1), (1.12, 0)])])


def pickup_mid():
    """The midsize American pickup: a full second row and a short bed."""
    zb, zt = -1.02, -2.60
    return car("pickup", 2022, zf=2.62, zr=-2.74, axle=(1.62, -1.58), r=.392, tw=.255, half=.945, sill=.350, bonnet=(1.095, 1.185, 1.215), cowl=(1.18, 1.23), screen=(.62, 1.715), peak=(-.15, 1.805), glass=((-.84, 1.765), (-.98, 1.33)), boot=1.235,
               belt=((.95, 1.20), (-.85, 1.215)), face=(face_ute, .965), tail=(tail_strip, 1.02, dict(h=.34, u=.81, w=.15, reach=.08)), pillars=(.02, -.88), trim="gloss", rear_line=((-.88, 1.215), (-.78, 1.74)), tuck=(.17, .18), crown=.03, plan=(.09, .14, 6), rplan=(.025, .06, 6), tail_x=.86, soft=.6, k_corner=.08, k_end=.032,
               first=_bed(zb, zt, .945, .78, 1.24), rump=[(.37, -2.67), (.45, -2.73), (.68, -2.74), (.95, -2.735), (1.16, -2.745), (1.24, -2.735)],
               rear=lambda b, hw: (("rear", [(-hw + .18, 1.31), (hw - .18, 1.31), (hw - .25, 1.70), (-hw + .25, 1.70)], .05, "tinted"), [("side", [(-1.02, .44), (-1.02, 1.27)], .02), ("tail", [(-.1, .66), (.80, .66), (.80, 1.32)], .03)]),
               rear_plate=.475, plate_out=.11, sensors=(), tail_badge=1.045, flare=(.034, .20), clad=.060, clad_y=.42, arch_form="square", tint=True, wheels=("w_vee", "w_dark", "w_five"), share=1.3, badge="hex", name=None, ribs=(.64, .50, .020), more_patches=[("tail", poly([(-.1, .96), (.52, .96), (.52, 1.13), (-.1, 1.13)], .02), 0, "paint", .008)],
               extras=lambda k, b: step_bumper(k, .86, .39, .565, -2.735, "plastic"), creases=[([(-2.7, 1.06), (2.4, 1.03)], .016, .05, .08, [(-2.7, .8), (2.3, .5)]), ([(-1.2, .66), (1.2, .62)], .020, .03, .14, [(-1.18, 0), (-.8, 1), (.8, 1), (1.18, 0)])])


def van_city():
    """A plumber's: a small van that was a car as far as its front seats."""
    def rear(b, hw):
        return None, [("tail", [(.0, .40), (.0, 1.78)], .011), ("tail", [(-.1, .40), (.74, .40), (.78, .52), (.76, 1.70), (.68, 1.76), (-.1, 1.76)], .05)]
    return car("van", 2019, zf=2.20, zr=-2.24, axle=(1.38, -1.40), r=.325, tw=.205, half=.915, sill=.215, bonnet=(.925, 1.055, 1.115), cowl=(1.28, 1.135), screen=(.64, 1.675), peak=(-.35, 1.835), glass=((-2.12, 1.80), (-2.24, 1.2)), box2=True, back=-2.18,
               belt=((1.0, 1.10), (-2.0, 1.14)), rear_line=((.16, 1.14), (.16, 1.72)), dlo_top=1.66, face=(face_smile, .845, dict(frame=None)), tail=(tail_strip, 1.00, dict(h=.52, u=.79, w=.09, reach=.08)), pillars=(.12, None), doors=2, tuck=(.10, .10), shelf=.05, crown=.03, trim=None, hip=.66, badge="bar", name="HUTCH",
               plan=(.14, .18, 6), rplan=(.02, .04, 6), rump=[(.24, -2.16), (.32, -2.23), (.50, -2.24), (.95, -2.235), (1.5, -2.215), (1.80, -2.18)], soft=.7, k_corner=.10, modern=False, rear=rear, tail_badge=False, rear_plate=.56, wheels=("w_steel", "w_cover"), share=.8, glass_w=None, spoil=False, tail_y=.7,
               more_gaps=[("side", poly([(.06, .36), (-.86, .36), (-.86, 1.66), (.06, 1.66)], .05)), ("side", [(-.90, 1.02), (-1.95, 1.045)], .01)], clad=.030, clad_y=.31,
               more_patches=[("side", poly([(z0, 1.19), (z1, 1.19), (z1, 1.62), (z0, 1.62)], .05), 0, "paint", .008) for z0, z1 in ((-.78, -.02), (-2.02, -1.00))] + [("tail", poly([(.10, 1.16), (.66, 1.16), (.63, 1.60), (.10, 1.60)], .05), 0, "gloss", .006)],
               creases=[([(-2.2, .96), (.4, .92), (1.9, .80)], .012, .04, .08, [(-2.2, .8), (1.0, 1), (1.8, .2)])], sign=[.2, 1.80])


def van_tall():
    """The big van of the American pattern: a blunt car-like nose under a flat screen, tall slab sides ribbed in long panels."""
    H = 2.52
    press = [("side", poly([(z0, 1.34), (z1, 1.34), (z1, 2.10), (z0, 2.10)], .07), 0, "paint", .009) for z0, z1 in ((-.66, .50), (-1.72, -.82), (-2.80, -1.88))] + [("side", rect(z0, .66, z1, 1.10), .04, "paint", .007) for z0, z1 in ((-.66, .50), (-2.40, -2.80))]
    def rear(b, hw):
        return None, [("tail", [(.0, .47), (.0, 2.42)], .011), ("tail", [(-.1, .49), (.86, .49), (.90, .62), (.89, 2.32), (.80, 2.40), (-.1, 2.40)], .05)]
    return car("van", 2020, zf=2.86, zr=-3.06, axle=(1.90, -1.80), r=.350, tw=.225, half=1.010, sill=.330, bonnet=(1.185, 1.300, 1.345), cowl=(1.96, 1.365), screen=(1.24, 2.10), peak=(-.60, H), glass=((-2.90, H - .02), (-3.0, 1.3)), box2=True, back=-3.02,
               belt=((1.7, 1.30), (-2.7, 1.33)), rear_line=((.66, 1.3), (.66, 2.1)), dlo_top=2.04, face=(face_panel, .985), tail=(tail_strip, 1.06, dict(h=.60, u=.80, w=.09, reach=.08)), pillars=(.60, None), doors=2, tuck=(.05, .05), shelf=.030, crown=.035, trim=None, hip=.84, badge="disc",
               plan=(.10, .15, 6), rplan=(.02, .04, 6), rump=[(.35, -2.98), (.43, -3.05), (.62, -3.06), (1.2, -3.055), (2.0, -3.045), (2.55, -3.02)], soft=.7, k_corner=.09, creases=[([(-3.0, 1.22), (2.4, 1.20)], .010, .03, .04, [(-2.95, 0), (-2.6, 1), (2.0, 1), (2.4, .2)])],
               rear=rear, tail_badge=False, more_gaps=[("side", poly([(.54, .48), (-.72, .48), (-.72, 2.26), (.54, 2.26)], .05)), ("side", [(-.76, 1.25), (-2.2, 1.25)], .01)],
               more_patches=[("side", rect(1.44, .47, -1.34, .60), 0, "plastic", 0), ("side", rect(-2.26, .47, -3.0, .60), 0, "plastic", 0), ("tail", rect(-.2, .3, 1.4, .47), 0, "plastic", 0), *press, ("tail", poly([(.10, 1.46), (.72, 1.46), (.70, 2.08), (.10, 2.08)], .05), 0, "gloss", .006), ("tail", poly([(.10, .84), (.74, .84), (.74, 1.32), (.10, 1.32)], .05), 0, "paint", .007)],
               mirror=(1.52, 1.52, (.20, .36, .12), "plastic", .10), wheels=("w_steel", "w_cover"), rear_plate=.74, wheel=(.42, 1.26, 1.50), driver=(.42, .86, .94), sign=[.9, 2.36], lamp_u=.66, dash=(1.62, 1.32, .82), modern=False, posts=(), grid=.013, share=1.0,
               roof=[(2.26, 1.20), (2.06, 1.315), (1.62, 1.72), (1.24, 2.10), (.96, 2.32), (.64, 2.45), (.1, H - .015), (-.6, H), (-2.90, H - .02), (-3.1, H - .05)], k_roof=.11, sensors=(.60, .58))


KINDS = {f.__name__: f for f in (fastback, electric, coupe_cross, split, trail, family, fullsize, fourby, hatch_new, supermini, minivan_new, pickup_mid, van_city, van_tall)}
