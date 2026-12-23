"""Cars of the last century: what a street of 1995, or of Havana today, is full of. Landmarks as in vehicles_cars.py. Thin pillars, low
waists and upright glass are what tell them from those of now; none stands for one maker's car."""
from __future__ import annotations

from vehicles_cars import _bed, box, car, face_plain, face_round, face_square, rect, tail_block, tail_strip, tail_tall, tail_wide

# noses and tails that stand upright, with bumpers proud of them
PLAN = dict(plan=(.07, .13, 6), rplan=(.06, .11, 6))
OLD = dict(modern=False, k_end=.025, k_corner=.08, soft=.4, crown=.03, trim=None)


def _nose(zf, n0):
    return [(.18, zf - .13), (.24, zf - .05), (.36, zf), (.54, zf), (.575, zf - .045), (n0 - .025, zf - .065), (n0 + .035, zf - .11), (n0 + .115, zf - .28)]


def _press(zr, zf, y=.80):
    return [([(zr + .1, y), (zf - .2, y - .10)], .010, .03, .10, [(zr + .1, .8), (zf - .2, .8)])]


def estate():
    """An estate of about 1990."""
    return car("wagon", 1990, zf=2.32, zr=-2.42, axle=(1.36, -1.34), r=.31, tw=.195, half=.87, sill=.21, bonnet=(.745, .835, .895), cowl=(.98, .90), screen=(.30, 1.325), peak=(-.35, 1.415), glass=((-2.06, 1.375), (-2.30, 1.00)), box2=True, back=-2.18,
               belt=((.6, .90), (-1.9, .935)), rear_line=((-2.12, .935), (-1.94, 1.36)), face=(face_square, .70), tail=(tail_strip, .84, dict(h=.34, u=.84, w=.14)), pillars=(-.25, -1.02), posts=(-1.50,), tuck=(.32, .24), nose=_nose(2.32, .745),
               bumper=(.33, .565), creases=_press(-2.42, 2.32), roof_bars=(-.15, -1.85, "chrome"), wheels=("w_steel", "w_cover"), lamp_u=.70, **PLAN, **OLD)


def hatch_square():
    """The small square hatchback that was everybody's car in Europe about 1990."""
    return car("hatch", 1989, zf=1.98, zr=-1.98, axle=(1.24, -1.24), r=.295, tw=.18, half=.83, sill=.20, bonnet=(.75, .855, .92), cowl=(.92, .925), screen=(.30, 1.325), peak=(-.30, 1.405), glass=((-1.42, 1.355), (-1.80, 1.00)), box2=True, back=-1.58,
               belt=((.6, .925), (-1.35, .945)), rear_line=((-1.55, .945), (-1.27, 1.345)), face=(face_square, .70), tail=(tail_tall, .83, dict(h=.22, u=.62, w=.20)), pillars=(-.22, -.98), tuck=(.30, .30), nose=_nose(1.98, .75),
               bumper=(.33, .55), creases=_press(-1.98, 1.98), wheels=("w_steel", "w_cover"), lamp_u=.70, **PLAN, **OLD)


def boulevard():
    """The American full-size saloon of the eighties, five and a half metres of it: half the cabs and all the patrol cars were these."""
    return car("sedan", 1988, zf=2.68, zr=-2.78, axle=(1.52, -1.42), r=.335, tw=.215, half=.965, sill=.22, bonnet=(.80, .895, .945), cowl=(1.02, .95), screen=(.40, 1.33), peak=(-.40, 1.415), glass=((-1.10, 1.385), (-1.42, 1.06)), boot=1.03,
               belt=((.7, .945), (-1.2, .965)), face=(face_square, .745, dict(style="mesh", mat="chrome", n=6)), tail=(tail_block, .84, dict(h=.20, u0=.42, u1=1.16)), pillars=(-.22, -1.02), tuck=(.26, .22), nose=_nose(2.68, .80),
               rump=[(.20, -2.64), (.28, -2.74), (.36, -2.78), (.55, -2.78), (.60, -2.71), (.76, -2.70), (.97, -2.69), (1.02, -2.66)], bumper=(.35, .575, "chrome"), creases=_press(-2.78, 2.68, .83),
               wheels=("w_cover", "w_steel"), where="US CA MX", share=1.6, lamp_u=.72, **PLAN, **{**OLD, "trim": "chrome"})


def soap():
    """The saloon of the early nineties, when everything had been rounded off: lamps drawn out thin, bumpers in the car's own paint."""
    return car("sedan", 1993, zf=2.32, zr=-2.42, axle=(1.36, -1.33), r=.312, tw=.205, half=.89, sill=.19, bonnet=(.685, .81, .89), cowl=(1.06, .895), screen=(.20, 1.315), peak=(-.38, 1.39), glass=((-.92, 1.35), (-1.72, 1.02)), boot=1.0,
               belt=((.6, .895), (-1.3, .925)), face=(face_plain, .655, dict(frame=None)), tail=(tail_wide, .83), pillars=(-.28, -1.05), tuck=(.30, .40), plan=(.22, .30, 6), rplan=(.17, .24, 6), modern=False, trim=None,
               creases=[([(-2.3, .77), (2.0, .66)], .008, .05, .12, [(-2.3, .5), (-1.8, 1), (1.6, 1), (2.0, .3)])], wheels=("w_cover", "w_ten", "w_steel"), share=1.3)


def boxy():
    """An off-roader of about 1991, drawn with a ruler: what there was before every other car was one."""
    return car("suv_small", 1991, zf=2.14, zr=-2.20, axle=(1.32, -1.28), r=.36, tw=.225, half=.89, sill=.34, bonnet=(.96, 1.045, 1.075), cowl=(.98, 1.08), screen=(.52, 1.55), peak=(-.30, 1.645), glass=((-1.98, 1.605), (-2.12, 1.14)), box2=True, back=-2.10,
               belt=((.7, 1.075), (-1.8, 1.09)), rear_line=((-2.05, 1.09), (-1.95, 1.59)), face=(face_square, .885, dict(style="posts", m=16)), tail=(tail_strip, .98, dict(h=.34, u=.86, w=.13)), pillars=(-.12, -1.0), posts=(-1.46,), tuck=(.16, .14),
               nose=[(.36, 2.02), (.42, 2.10), (.50, 2.14), (.68, 2.14), (.71, 2.10), (.93, 2.09), (.985, 2.05), (1.06, 1.88)], bumper=(.46, .70), creases=_press(-2.20, 2.14, .96), clad=.04, roof_bars=(-.2, -1.8), wheels=("w_five", "w_steel"),
               lamp_u=.72, **PLAN, **OLD)


def carrier():
    """The first American people carriers: a square box with a car's nose."""
    return car("minivan", 1990, zf=2.26, zr=-2.32, axle=(1.45, -1.40), r=.31, tw=.20, half=.915, sill=.22, bonnet=(.82, .935, 1.0), cowl=(1.24, 1.005), screen=(.48, 1.515), peak=(-.45, 1.635), glass=((-2.02, 1.595), (-2.24, 1.10)), box2=True, back=-2.18,
               belt=((.9, 1.0), (-2.0, 1.02)), rear_line=((-2.16, 1.02), (-2.02, 1.58)), face=(face_square, .775), tail=(tail_strip, .98, dict(h=.40, u=.86, w=.13)), pillars=(.02, -1.02), posts=(-1.62,), tuck=(.18, .16), nose=_nose(2.26, .82),
               bumper=(.33, .575), creases=_press(-2.32, 2.26, .84), rows=3, tint=True, wheels=("w_cover", "w_steel"), lamp_u=.72, **PLAN, **OLD)


def van_old():
    """A delivery van of the eighties, no taller than a man can reach over, with a stub of a bonnet."""
    H = 2.06
    return car("van", 1988, zf=2.50, zr=-2.60, axle=(1.62, -1.55), r=.35, tw=.215, half=.98, sill=.34, bonnet=(1.00, 1.09, 1.14), cowl=(1.66, 1.15), screen=(1.10, 1.86), peak=(-.40, H), glass=((-2.42, H - .03), (-2.55, 1.25)), box2=True, back=-2.55,
               belt=((1.3, 1.11), (-2.4, 1.15)), rear_line=((.46, 1.12), (.46, 1.9)), dlo_top=1.80, face=(face_square, .90, dict(n=4)), tail=(tail_strip, .98, dict(h=.34, u=.90, w=.12)), pillars=(.40, None), doors=2, tuck=(.09, .08), shelf=.03, hip=.78,
               nose=[(.34, 2.38), (.40, 2.46), (.48, 2.50), (.70, 2.50), (.73, 2.45), (.97, 2.44), (1.03, 2.39), (1.12, 2.2)], bumper=(.44, .70), creases=_press(-2.60, 2.0, 1.08), wheels=("w_steel", "w_cover"), rear_plate=.62, lamp_u=.72,
               more_gaps=[("side", [(.33, .5), (.33, 1.95)], .01), ("side", [(-.75, .5), (-.75, 1.95)], .01), ("tail", [(.0, .5), (.0, 1.95)], .011)], **{**PLAN, "rplan": (.03, .06, 6)}, **OLD)


def pickup_old():
    """The American farm and builder's pickup of the eighties."""
    zb, zt = -.80, -2.78
    return car("pickup", 1988, zf=2.60, zr=-2.90, axle=(1.72, -1.66), r=.365, tw=.225, half=.965, sill=.36, bonnet=(1.00, 1.09, 1.115), cowl=(1.30, 1.125), screen=(.86, 1.62), peak=(.10, 1.72), glass=((-.60, 1.685), (-.74, 1.20)), boot=1.135,
               belt=((1.1, 1.10), (-.6, 1.115)), face=(face_square, .895, dict(style="mesh", n=4)), tail=(tail_strip, .92, dict(h=.32, u=.88, w=.13)), pillars=(-.38, None), doors=2, tuck=(.18, .16), first=_bed(zb, zt, .965, .74, 1.14),
               nose=[(.36, 2.46), (.42, 2.55), (.50, 2.60), (.70, 2.60), (.73, 2.55), (.97, 2.54), (1.03, 2.49), (1.10, 2.30)], rump=[(.38, -2.84), (.46, -2.89), (.70, -2.90), (.95, -2.895), (1.08, -2.90), (1.14, -2.89)], bumper=(.47, .69, "chrome"),
               rear=lambda b, hw: (("rear", [(-hw + .18, 1.22), (hw - .18, 1.22), (hw - .24, 1.60), (-hw + .24, 1.60)], .04), [("side", [(-.80, .45), (-.80, 1.18)], .02), ("tail", [(-.1, .66), (.80, .66), (.80, 1.22)], .03)]),
               creases=_press(-2.90, 2.60, .95), rear_plate=.55, plate_out=.10, tail_x=.86, wheels=("w_steel", "w_cover"), lamp_u=.72, where="US CA MX", **{**PLAN, "rplan": (.025, .06, 6)}, **OLD,
               extras=lambda k, b: [(box(1.80, .12, .12, .02, at=(0, .52, -2.93)), "chrome", True, 1)])


def lada():
    """The small square saloon that half the world built under licence, from the early seventies on."""
    return car("sedan", 1974, zf=2.00, zr=-2.06, axle=(1.22, -1.20), r=.295, tw=.165, half=.81, sill=.22, bonnet=(.80, .875, .915), cowl=(.86, .92), screen=(.30, 1.345), peak=(-.25, 1.43), glass=((-.92, 1.395), (-1.30, 1.02)), boot=.97,
               belt=((.6, .915), (-1.1, .925)), face=(face_round, .73, dict(g=(.50, .50, .075), r=.082, m=24)), tail=(tail_block, .78, dict(h=.13, u0=.62, u1=1.10)), pillars=(-.20, -.94), tuck=(.24, .22), nose=_nose(2.00, .80),
               rump=[(.22, -1.95), (.30, -2.03), (.38, -2.06), (.50, -2.06), (.545, -2.01), (.72, -2.00), (.92, -1.99), (.965, -1.97)], bumper=(.40, .50, "chrome"), creases=_press(-2.06, 2.0, .83), wheels=("w_steel",), share=.8, lamp_u=.70, **PLAN, **OLD)


def fifties():
    """The big American of the middle fifties, wings and chrome, that still carries Havana to work."""
    return car("sedan", 1955, zf=2.46, zr=-2.52, axle=(1.45, -1.47), r=.345, tw=.17, half=.93, sill=.26, bonnet=(.92, 1.02, 1.06), cowl=(.92, 1.065), screen=(.52, 1.47), peak=(-.30, 1.575), glass=((-1.05, 1.52), (-1.50, 1.13)), boot=1.03,
               belt=((.6, 1.06), (-1.1, 1.05)), face=(face_round, .80, dict(g=(.52, .52, .12), r=.10, style="mesh", m=22, n=8)), tail=(tail_strip, .86, dict(h=.20, u=.88, w=.10)), pillars=(-.18, -1.00), tuck=(.22, .20),
               nose=[(.24, 2.30), (.32, 2.41), (.42, 2.46), (.58, 2.46), (.62, 2.40), (.86, 2.39), (.96, 2.33), (1.04, 2.10)], rump=[(.24, -2.36), (.32, -2.47), (.42, -2.52), (.58, -2.52), (.63, -2.45), (.80, -2.44), (.98, -2.38), (1.03, -2.30)],
               bumper=(.38, .58, "chrome"), plan=(.16, .24, 6), rplan=(.16, .24, 6), modern=False, trim="chrome", k_end=.06, crown=.05, flare=(.03, .26), wheels=("w_cover",), share=.05, lamp_u=.80,
               creases=[([(-2.4, .93), (-.2, .84), (2.2, .87)], .020, .05, .12, [(-2.4, 1), (2.2, 1)])], more_patches=[("side", rect(-2.35, .715, 2.2, .735), 0, "chrome", .006)])


KINDS = {f.__name__: f for f in (estate, hatch_square, boulevard, soap, boxy, carrier, van_old, pickup_old, lada, fifties)}
