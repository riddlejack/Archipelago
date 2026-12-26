"""Cars of the last century: what a street of 1995, or of Havana today, is full of. Landmarks as in vehicles_cars.py. Thin pillars, low
waists and upright glass are what tell them from those of now; none stands for one maker's car."""
from __future__ import annotations

from vehicles_cars import _bed, car, face_aero, face_plain, face_round, face_square, face_upright, bar, rect, step_bumper, tail_block, tail_strip, tail_tall, tail_wide

# noses and tails that stand upright, with bumpers proud of them
PLAN = dict(plan=(.07, .13, 6), rplan=(.06, .11, 6), flat=.55)
OLD = dict(modern=False, k_end=.025, k_corner=.08, soft=.4, crown=.03, trim=None)


def _nose(zf, n0):
    return [(.18, zf - .13), (.24, zf - .05), (.36, zf), (.54, zf), (.575, zf - .045), (n0 - .025, zf - .065), (n0 + .035, zf - .11), (n0 + .115, zf - .28)]


def _prow(zf, n0):
    """The same without a bumper pressed into it: one of steel stands before it."""
    return [(.18, zf - .20), (.24, zf - .12), (.34, zf - .075), (.575, zf - .065), (n0 - .025, zf - .065), (n0 + .035, zf - .11), (n0 + .115, zf - .28)]


def _flat(y, sill):
    """The section of a car pressed in shallow dies: upright flanks, and a shoulder one could stand a glass on. y: its waist."""
    return [(sill - .02, .055), (sill + .05, .022), (sill + .20, .008), (.60, .0), (y - .10, .004), (y - .03, .020), (y, .050), (y + .08, .13)]


def _press(zr, zf, y=.80):
    return [([(zr + .1, y), (zf - .2, y - .10)], .010, .03, .10, [(zr + .1, .8), (zf - .2, .8)])]


def estate():
    """An estate of about 1990."""
    return car("wagon", 1990, zf=2.32, zr=-2.42, axle=(1.36, -1.34), r=.31, tw=.195, half=.87, sill=.19, bonnet=(.745, .835, .895), cowl=(.98, .90), screen=(.30, 1.325), peak=(-.35, 1.415), glass=((-2.06, 1.375), (-2.30, 1.00)), box2=True, back=-2.18,
               belt=((.6, .90), (-1.9, .935)), rear_line=((-2.12, .935), (-1.94, 1.36)), face=(face_square, .70), tail=(tail_strip, .84, dict(h=.34, u=.84, w=.14)), pillars=(-.25, -1.02), posts=(-1.50,), tuck=(.32, .24), nose=_nose(2.32, .745),
               bumper=(.33, .565), creases=_press(-2.42, 2.32), roof_bars=(-.15, -1.85, "chrome"), wheels=("w_hub", "w_cover"), lamp_u=.70, **PLAN, **OLD)


def hatch_square():
    """The small square hatchback that was everybody's car in Europe about 1990."""
    return car("hatch", 1976, till=1990, zf=1.98, zr=-1.98, axle=(1.24, -1.24), r=.295, tw=.18, half=.83, sill=.20, bonnet=(.75, .855, .92), cowl=(.92, .925), screen=(.30, 1.325), peak=(-.30, 1.405), glass=((-1.42, 1.355), (-1.80, 1.00)), box2=True, back=-1.58,
               belt=((.6, .925), (-1.35, .945)), rear_line=((-1.55, .945), (-1.27, 1.345)), face=(face_square, .70), tail=(tail_tall, .83, dict(h=.22, u=.62, w=.20)), pillars=(-.22, -.98), tuck=(.30, .30), nose=_nose(1.98, .75),
               bumper=(.33, .55), creases=_press(-1.98, 1.98), wheels=("w_hub", "w_cover"), lamp_u=.70, **PLAN, **OLD)


def boulevard():
    """The American full-size saloon of the eighties, five and a half metres of it: half the cabs and all the patrol cars were these."""
    return car("sedan", 1977, till=1989, zf=2.68, zr=-2.78, axle=(1.52, -1.42), r=.335, tw=.215, half=.965, sill=.20, bonnet=(.80, .895, .945), cowl=(1.02, .95), screen=(.40, 1.33), peak=(-.40, 1.415), glass=((-1.10, 1.385), (-1.42, 1.06)), boot=1.03,
               belt=((.7, .945), (-1.2, .965)), face=(face_square, .745, dict(style="mesh", mat="chrome", n=6)), tail=(tail_block, .84, dict(h=.20, u0=.42, u1=1.16)), pillars=(-.22, -1.02), tuck=(.26, .22), nose=_prow(2.68, .80),
               rump=[(.20, -2.62), (.28, -2.69), (.36, -2.71), (.55, -2.71), (.60, -2.71), (.76, -2.70), (.97, -2.69), (1.02, -2.66)], bumper=(.36, .55, "chrome"), proud=.07, creases=_press(-2.78, 2.68, .83),
               wheels=("w_cover", "w_hub"), where="US CA MX", share=.8, inset=.055, lamp_u=.72, **PLAN, **{**OLD, "trim": "chrome"})


def soap():
    """The saloon of the early nineties, when everything had been rounded off: lamps drawn out thin, bumpers in the car's own paint."""
    return car("sedan", 1993, zf=2.32, zr=-2.42, axle=(1.36, -1.33), r=.312, tw=.205, half=.89, sill=.175, bonnet=(.685, .81, .89), cowl=(1.06, .895), screen=(.20, 1.315), peak=(-.38, 1.39), glass=((-.92, 1.35), (-1.72, 1.02)), boot=1.0,
               belt=((.6, .895), (-1.3, .925)), face=(face_plain, .655, dict(frame=None)), tail=(tail_wide, .83), pillars=(-.28, -1.05), tuck=(.30, .40), plan=(.22, .30, 6), rplan=(.17, .24, 6), modern=False, trim=None,
               creases=[([(-2.3, .77), (2.0, .66)], .008, .05, .12, [(-2.3, .5), (-1.8, 1), (1.6, 1), (2.0, .3)])], wheels=("w_cover", "w_ten", "w_steel"), share=1.3)


def boxy():
    """An off-roader of about 1991, drawn with a ruler: what there was before every other car was one."""
    return car("suv_small", 1984, till=1994, zf=2.14, zr=-2.20, axle=(1.32, -1.28), r=.36, tw=.225, half=.89, sill=.34, bonnet=(.96, 1.045, 1.075), cowl=(.98, 1.08), screen=(.52, 1.55), peak=(-.30, 1.645), glass=((-1.98, 1.605), (-2.12, 1.14)), box2=True, back=-2.10,
               belt=((.7, 1.075), (-1.8, 1.09)), rear_line=((-2.05, 1.09), (-1.95, 1.59)), face=(face_square, .885, dict(style="posts", m=16)), tail=(tail_strip, .98, dict(h=.34, u=.86, w=.13)), pillars=(-.12, -1.0), posts=(-1.46,), tuck=(.16, .14),
               nose=[(.36, 2.02), (.42, 2.10), (.50, 2.14), (.68, 2.14), (.71, 2.10), (.93, 2.09), (.985, 2.05), (1.06, 1.88)], bumper=(.46, .70), creases=_press(-2.20, 2.14, .96), clad=.04, roof_bars=(-.2, -1.8), wheels=("w_five", "w_steel"),
               lamp_u=.72, **PLAN, **OLD)


def carrier():
    """The first American people carriers: a square box with a car's nose."""
    return car("minivan", 1984, till=1992, zf=2.26, zr=-2.32, axle=(1.45, -1.40), r=.31, tw=.20, half=.915, sill=.20, bonnet=(.82, .935, 1.0), cowl=(1.24, 1.005), screen=(.48, 1.515), peak=(-.45, 1.635), glass=((-2.02, 1.595), (-2.24, 1.10)), box2=True, back=-2.18,
               belt=((.9, 1.0), (-2.0, 1.02)), rear_line=((-2.16, 1.02), (-2.02, 1.58)), face=(face_square, .775), tail=(tail_strip, .98, dict(h=.40, u=.86, w=.13)), pillars=(.02, -1.02), posts=(-1.62,), tuck=(.18, .16), nose=_nose(2.26, .82),
               bumper=(.33, .575), creases=_press(-2.32, 2.26, .84), rows=3, tint=True, wheels=("w_cover", "w_hub"), lamp_u=.72, **PLAN, **OLD)


def van_old():
    """A delivery van of the eighties, no taller than a man can reach over, with a stub of a bonnet."""
    H = 2.06
    return car("van", 1975, till=1988, zf=2.50, zr=-2.60, axle=(1.62, -1.55), r=.35, tw=.215, half=.98, sill=.34, bonnet=(1.00, 1.09, 1.14), cowl=(1.66, 1.15), screen=(1.10, 1.86), peak=(-.40, H), glass=((-2.42, H - .03), (-2.55, 1.25)), box2=True, back=-2.55,
               belt=((1.3, 1.11), (-2.4, 1.15)), rear_line=((.46, 1.12), (.46, 1.9)), dlo_top=1.80, face=(face_square, .90, dict(n=4)), tail=(tail_strip, .98, dict(h=.34, u=.81, w=.12, reach=.08)), pillars=(.40, None), doors=2, tuck=(.09, .08), shelf=.03, hip=.78,
               nose=[(.34, 2.38), (.40, 2.46), (.48, 2.50), (.70, 2.50), (.73, 2.45), (.97, 2.44), (1.03, 2.39), (1.12, 2.2)], bumper=(.44, .70), creases=_press(-2.60, 2.0, 1.08), wheels=("w_hub", "w_cover"), rear_plate=.62, lamp_u=.72, glass_up=.16, glass_w=(.76, .70),
               more_gaps=[("side", [(.33, .5), (.33, 1.95)], .01), ("side", [(-.75, .5), (-.75, 1.95)], .01), ("tail", [(.0, .5), (.0, 1.95)], .011)], **{**PLAN, "rplan": (.03, .06, 6)}, **OLD)


def pickup_old():
    """The American full-size pickup of the eighties: 5.4 m long and 2 wide, a high flat bonnet over a nose that stands straight up, flat sides."""
    zb, zt, W = -.52, -2.76, .985
    return car("pickup", 1973, till=1987, zf=2.52, zr=-2.85, axle=(1.68, -1.66), r=.368, tw=.235, half=W, sill=.37, bonnet=(1.075, 1.125, 1.145), cowl=(1.17, 1.155), screen=(.73, 1.70), peak=(.36, 1.778), glass=((-.34, 1.762), (-.46, 1.165)), boot=1.158,
               belt=((1.1, 1.13), (-.4, 1.14)), face=(face_upright, .895), tail=(tail_strip, .90, dict(h=.34, u=.752, w=.072)), pillars=(-.20, None), rear_line=((-.35, 1.14), (-.285, 1.70)), doors=2, tuck=(.13, .10), shelf=.055, first=_bed(zb, zt, W, .74, 1.155), taper=(.018, .008), flat=.35, seam=.17, inset=.050, arch=.055, flare=(.008, .10),
               section=[(.35, .055), (.42, .022), (.55, .004), (.66, .0), (.92, .0), (1.02, .006), (1.10, .020), (1.2, .06)], creases=[([(-2.8, .93), (2.4, .93)], .008, .015, .05, [(-2.8, .9), (2.4, .9)])],
               nose=[(.36, 2.36), (.42, 2.40), (.47, 2.42), (.72, 2.425), (1.00, 2.415), (1.05, 2.395), (1.09, 2.33), (1.14, 2.15)], rump=[(.38, -2.80), (.45, -2.845), (.70, -2.85), (.95, -2.85), (1.10, -2.85), (1.16, -2.842)], plate_nose=[.525, 2.545, 0], cab_back=-.2,
               rear=lambda b, hw: (("rear", [(-hw + .15, 1.25), (hw - .15, 1.25), (hw - .20, 1.63), (-hw + .20, 1.63)], .04), [("side", [(-.50, .42), (-.50, 1.19)], .02), ("tail", [(-.1, .68), (.775, .68), (.775, 1.22)], .03)]),
               more_patches=[("tail", rect(-.3, .2, 1.4, .47), 0, "under", 0), ("nose", rect(-.3, .2, 1.02, .56), 0, "under", 0)], rear_plate=.50, plate_out=.135, tail_x=.84, wheels=("w_hub", "w_steel"), lamp_u=.86, where="US CA MX", mirror=(.98, 1.27, (.16, .20, .06), "chrome", .07),
               extras=lambda k, b: step_bumper(k, .93, .43, .575, -2.845) + bar(k, .975, .43, .635, 2.42, ahead=True, wrap=.20), **{**OLD, "k_corner": .045, "k_end": .022, "crown": .022}, plan=(.018, .030, 10), rplan=(.008, .02, 10))


def lada():
    """The small square saloon that half the world built under licence, from the early seventies on."""
    return car("sedan", 1967, till=1988, zf=2.00, zr=-2.06, axle=(1.22, -1.20), r=.295, tw=.165, half=.81, sill=.22, bonnet=(.80, .875, .915), cowl=(.86, .92), screen=(.30, 1.345), peak=(-.25, 1.43), glass=((-.92, 1.395), (-1.30, 1.02)), boot=.97,
               belt=((.6, .915), (-1.1, .925)), section=_flat(.915, .22), k_side=.028, face=(face_round, .66, dict(g=(.50, .10, .075), r=.082, m=24, low=False)), tail=(tail_block, .78, dict(h=.13, u0=.62, u1=1.10)), pillars=(-.20, -.94), tuck=(.20, .22), nose=_prow(2.00, .82),
               rump=[(.22, -1.92), (.30, -1.98), (.38, -2.00), (.50, -2.00), (.545, -2.00), (.72, -2.00), (.92, -1.99), (.965, -1.97)], bumper=(.39, .505, "chrome"), proud=.06, creases=_press(-2.06, 2.0, .83), wheels=("w_steel",), share=.8, lamp_u=.70, **PLAN, **OLD)


def fifties():
    """The big American of the middle fifties, wings and chrome, that still carries Havana to work."""
    return car("sedan", 1955, zf=2.46, zr=-2.52, axle=(1.45, -1.47), r=.345, tw=.17, half=.93, sill=.26, bonnet=(.92, 1.02, 1.06), cowl=(.92, 1.065), screen=(.52, 1.47), peak=(-.30, 1.575), glass=((-1.05, 1.52), (-1.50, 1.13)), boot=1.03,
               belt=((.6, 1.06), (-1.1, 1.05)), face=(face_round, .80, dict(g=(.52, .13, .12), r=.10, style="mesh", m=22, n=8, low=False)), tail=(tail_strip, .86, dict(h=.20, u=.88, w=.10)), pillars=(-.18, -1.00), tuck=(.22, .20),
               nose=[(.24, 2.24), (.32, 2.34), (.42, 2.38), (.58, 2.385), (.62, 2.39), (.86, 2.39), (.96, 2.33), (1.04, 2.10)], rump=[(.24, -2.30), (.32, -2.40), (.42, -2.44), (.58, -2.45), (.63, -2.45), (.80, -2.44), (.98, -2.38), (1.03, -2.30)],
               bumper=(.38, .57, "chrome"), proud=.075, plan=(.16, .24, 6), rplan=(.16, .24, 6), modern=False, trim="chrome", k_end=.06, crown=.05, flare=(.03, .26), wheels=("w_cover",), share=.05, lamp_u=.80,
               creases=[([(-2.4, .93), (-.2, .84), (2.2, .87)], .020, .05, .12, [(-2.4, 1), (2.2, 1)])], more_patches=[("side", rect(-2.35, .715, 2.2, .735), 0, "chrome", .006)])


def cruiser():
    """The big rear-driven American of the early nineties, after its corners had been rounded off: in 1995 nearly every cab and patrol car was one."""
    return car("sedan", 1992, zf=2.57, zr=-2.81, axle=(1.50, -1.41), r=.338, tw=.215, half=.972, sill=.19, bonnet=(.755, .885, .95), cowl=(.97, .955), screen=(.31, 1.335), peak=(-.36, 1.438), glass=((-1.02, 1.395), (-1.66, 1.075)), boot=1.045,
               belt=((.6, .95), (-1.4, .985)), face=(face_aero, .69), tail=(tail_block, .86, dict(h=.155, u0=.40, u1=1.17)), pillars=(-.24, -1.06), tuck=(.26, .34), plan=(.11, .17, 7), rplan=(.10, .15, 7), taper=(.055, .05),
               creases=[([(-2.7, .80), (2.3, .69)], .008, .04, .10, [(-2.7, .6), (-2.2, 1), (1.9, 1), (2.3, .4)])], bumper=(.475, .505), more_patches=[("side", rect(-2.4, .475, 1.95, .505), 0, "plastic", 0)], modern=False, trim="chrome", soft=.8, flat=.7,
               wheels=("w_cover", "w_hub", "w_steel"), where="US CA MX", share=1.4, cab=True)


KINDS = {f.__name__: f for f in (estate, hatch_square, boulevard, soap, boxy, carrier, van_old, pickup_old, cruiser, lada, fifties)}
