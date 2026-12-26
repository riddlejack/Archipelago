"""Cars of the sixties and seventies, for a world set to a day of those years. Landmarks as in vehicles_cars.py, sizes from what was sold most: Americans
of five and a half metres with chrome at both ends, and what Europe drove meanwhile, half as long. None stands for one maker's car."""
from __future__ import annotations

from vehicles_cars import CS, car, face_round, rect, tail_strip
from vehicles_old import OLD, PLAN, _flat, _press, _prow

CHROME = {**OLD, "trim": "chrome"}


def face_quad(s, y, lo, **o):
    """Four round lamps, two and two in a bright frame, and a grille of chrome between them."""
    q = lambda u, v: (u * s, y + v)
    r, a, b, h = o.get("r", .068), o.get("a", .665), o.get("b", .855), o.get("h", .082)
    lamps = [dict(at="nose", p=CS.circle(r, 28).translate((u * s, y)), mat="reflector", deep=.05, bits=[("bowl", u * s, y, r * .93, .03)]) for u in (a, b)]
    blink = dict(at="nose", p=[q(1.02, -.030), q(1.02, .030), q(1.17, .030), q(1.17, -.030)], r=.006, mat="amber", deep=.012)
    return dict(lamps=[*lamps, blink], head=((a + b) / 2 * s, y), plate=y - .22, grilles=[
        dict(p=[q(-.3, -h), q(a - .10, -h), q(a - .10, h), q(-.3, h)], r=.008, n=o.get("n", 7), m=o.get("m", 26), style=o.get("style", "mesh"), t=.007, t2=.005, mat="chrome", frame="chrome", fw=.018, deep=.05)],
        patches=[("nose", rect(a * s - .085, y - h - .012, b * s + .085, y + h + .012), 0, "chrome", .004)])


def tail_red(s, y, h=.13, u0=.52, u1=1.12, **o):
    """Red from the corner nearly to the plate, with a white pane at the inner end, as in the land where a brake lamp could blink too."""
    q = lambda a, v: (a * s, y + v * h)
    return dict(at="tail", p=[q(u0, -.5), q(u0, .5), q(u1, .5), q(u1, -.5)], r=.012, panes=[("reverse", [q(u0 + .02, -.40), q(u0 + .12, -.40), q(u0 + .12, .40), q(u0 + .02, .40)]),
                *(("tail_lit", [q(a, -.40), q(b, -.40), q(b, .40), q(a, .40)]) for a, b in ((u0 + .15, (u0 + u1) / 2 + .05), ((u0 + u1) / 2 + .08, u1 - .02)))])


#: the hind end of a long low boot, with a steel bumper before it
def _stern(zr, top):
    return [(.22, zr + .18), (.30, zr + .10), (.38, zr + .075), (.56, zr + .07), (.62, zr + .06), (.78, zr + .045), (top - .06, zr + .05), (top, zr + .09)]


def _glass(cz, y):
    """A mirror as they had it: no bigger than a hand, bright, on a stalk."""
    return (cz - .24, y + .085, (.125, .082, .045), "chrome", .055)


def landau():
    """The full-size American saloon of about 1973: 5.7 m, a bonnet one could land on, a top covered in vinyl."""
    return car("sedan", 1973, zf=2.86, zr=-2.88, axle=(1.66, -1.46), r=.348, tw=.205, half=1.0, sill=.215, bonnet=(.825, .915, .955), cowl=(1.02, .96), screen=(.36, 1.315), peak=(-.42, 1.392), glass=((-1.16, 1.355), (-1.62, 1.01)), boot=.965,
               belt=((.7, .955), (-1.3, .965)), section=_flat(.955, .215), k_side=.03, face=(face_quad, .725), tail=(tail_red, .76, dict(h=.12, u0=.46, u1=1.14)), pillars=(-.24, -1.10), tuck=(.30, .28), nose=_prow(2.86, .825), rump=_stern(-2.88, .965),
               bumper=(.37, .575, "chrome"), proud=.085, creases=[*_press(-2.88, 2.86, .80), ([(-2.7, .60), (2.6, .60)], .006, .03, .08, [(-2.6, .8), (2.5, .8)])], more_patches=[("roof", [(.24, -.70), (.24, .70), (-1.10, .70), (-1.10, -.70)], .08, "plastic", .003), ("side", rect(-2.62, .505, 2.60, .530), 0, "chrome", .004)],
               mirror=_glass(1.02, .955), wheels=("w_hub",), where="US CA MX", till=1977, share=1.3, cab=True, inset=.07, lamp_u=.74, **PLAN, **CHROME)


def sixties():
    """The American saloon of the middle sixties, slimmer and crisper than what came after it: flanks like a folded sheet, a thin roof on thin posts."""
    return car("sedan", 1965, zf=2.60, zr=-2.66, axle=(1.53, -1.44), r=.340, tw=.185, half=.955, sill=.23, bonnet=(.84, .925, .965), cowl=(.98, .97), screen=(.46, 1.355), peak=(-.34, 1.425), glass=((-1.12, 1.385), (-1.50, 1.03)), boot=.975,
               belt=((.7, .965), (-1.2, .97)), section=_flat(.965, .23), k_side=.026, face=(face_quad, .735, dict(h=.075, m=30, n=6)), tail=(tail_red, .80, dict(h=.13, u0=.62, u1=1.12)), pillars=(-.20, -1.04), tuck=(.24, .24), nose=_prow(2.60, .84), rump=_stern(-2.66, .975),
               bumper=(.38, .545, "chrome"), proud=.075, creases=_press(-2.66, 2.60, .82), more_patches=[("side", rect(-2.42, .600, 2.36, .618), 0, "chrome", .005)], mirror=_glass(.98, .965), wheels=("w_hub",), where="US CA MX AU", till=1969, share=1.1, inset=.06, lamp_u=.74, **PLAN, **CHROME)


def woody():
    """The estate that took whole streets of children to school about 1974: 5.8 m, with a printed film of wood along its flanks."""
    film = [("side", rect(-2.66, .43, 2.48, .785), 0, "paint2", .001), ("side", rect(-2.68, .785, 2.50, .806), 0, "chrome", .006), ("side", rect(-2.68, .412, 2.50, .43), 0, "chrome", .006), ("tail", rect(-.3, .62, .78, .90), 0, "paint2", .001)]
    return car("wagon", 1974, zf=2.86, zr=-2.92, axle=(1.66, -1.48), r=.348, tw=.21, half=.995, sill=.215, bonnet=(.825, .92, .965), cowl=(1.02, .97), screen=(.36, 1.345), peak=(-.40, 1.44), glass=((-2.42, 1.405), (-2.70, 1.03)), box2=True, back=-2.60,
               belt=((.7, .965), (-2.2, .985)), rear_line=((-2.52, .985), (-2.34, 1.39)), section=_flat(.965, .215), k_side=.03, face=(face_quad, .725, dict(n=5, m=18)), tail=(tail_strip, .76, dict(h=.30, u=.88, w=.12)), pillars=(-.24, -1.12), posts=(-1.66,), tuck=(.24, .20), nose=_prow(2.86, .825),
               bumper=(.37, .575, "chrome"), proud=.085, creases=_press(-2.92, 2.86, .86), roof_bars=(-.35, -2.25, "chrome"), more_patches=film, mirror=_glass(1.02, .965), wheels=("w_hub",), where="US CA", till=1980, share=1.4, more=dict(second="#4a2f1a"), inset=.07, lamp_u=.74, **PLAN, **CHROME)


def coupe():
    """What the young drove about 1970: two doors, a long bonnet, a short tail and a roof that runs down into it."""
    return car("sedan", 1970, zf=2.42, zr=-2.32, axle=(1.42, -1.33), r=.335, tw=.205, half=.92, sill=.21, bonnet=(.80, .895, .935), cowl=(.82, .94), screen=(.16, 1.225), peak=(-.40, 1.295), glass=((-.98, 1.245), (-1.70, .985)), boot=.945,
               belt=((.5, .935), (-1.3, .96)), section=_flat(.935, .21), k_side=.035, face=(face_round, .70, dict(g=(.54, .085, .085), r=.088, style="mesh", m=26, n=6, mat="plastic", low=False)), tail=(tail_red, .79, dict(h=.11, u0=.50, u1=1.02)), pillars=(-.62, None), doors=2, tuck=(.32, .36), nose=_prow(2.42, .80), rump=_stern(-2.32, .945),
               bumper=(.38, .52, "chrome"), proud=.06, creases=[([(-2.2, .84), (-.9, .83), (2.2, .74)], .014, .035, .10, [(-2.2, .8), (2.1, .8)])], mirror=_glass(.82, .935), wheels=("w_hub",), where="US CA MX AU", till=1974, share=.8, lamp_u=.72, **{**PLAN, "flat": .7}, **CHROME)


def tiddler():
    """The smallest that would take four, three metres long, on wheels like a wheelbarrow's: every kerb in London, Paris and Rome was full of them about 1968."""
    return car("city", 1967, zf=1.53, zr=-1.52, axle=(1.05, -1.02), r=.255, tw=.145, half=.705, sill=.215, bonnet=(.74, .845, .885), cowl=(.74, .89), screen=(.40, 1.265), peak=(-.10, 1.345), glass=((-1.06, 1.275), (-1.24, .955)), box2=True, back=-1.22,
               belt=((.5, .885), (-1.0, .895)), rear_line=((-1.10, .895), (-.95, 1.26)), face=(face_round, .66, dict(g=(.44, .13, .12), r=.088, m=0, n=9, low=False)), tail=(tail_strip, .70, dict(h=.22, u=.72, w=.10)), pillars=(-.36, None), doors=2, tuck=(.17, .15),
               bumper=(.36, .445, "chrome"), proud=.045, plan=(.13, .20, 7), rplan=(.12, .18, 7), modern=False, trim="chrome", k_end=.055, k_corner=.12, crown=.045, soft=.8, creases=[], mirror=_glass(.74, .885), wheels=("w_steel", "w_hub"), where="GB IE FR IT ES PT BE NL CH AT GR MT AU NZ JP IL ZA", till=1985, share=1, lamp_u=.62, flat=.9)


def roundback():
    """The round one with its engine behind, which the whole world drove: two doors, a hood between the wings, a back like an egg."""
    return car("hatch", 1966, zf=2.02, zr=-2.04, axle=(1.22, -1.18), r=.325, tw=.155, half=.775, sill=.26, bonnet=(.62, .88, .965), cowl=(.66, .985), screen=(.38, 1.395), peak=(-.05, 1.495), glass=((-.86, 1.375), (-1.22, 1.045)), box2=True, back=-1.50,
               belt=((.5, .975), (-.9, .985)), rear_line=((-1.02, .985), (-.80, 1.36)), face=(face_round, .665, dict(g=(.02, .01, .01), r=.092, low=False)), tail=(tail_strip, .66, dict(h=.20, u=.74, w=.10)), pillars=(-.38, None), doors=2, tuck=(.20, .24),
               nose=[(.24, 1.78), (.32, 1.88), (.42, 1.94), (.56, 1.95), (.66, 1.90), (.76, 1.80), (.86, 1.62), (.94, 1.36)], rump=[(.27, -1.80), (.34, -1.90), (.46, -1.94), (.60, -1.90), (.78, -1.80), (.96, -1.62), (1.12, -1.38), (1.375, -.98), (1.52, -.40)],
               bumper=(.36, .455, "chrome"), proud=.06, plan=(.26, .34, 7), rplan=(.26, .34, 7), modern=False, trim="chrome", k_end=.09, k_corner=.16, crown=.075, soft=1.3, flat=1.4, creases=[], glass_up=.10, mirror=_glass(.66, .975), wheels=("w_hub",), till=1978, share=1.2, lamp_u=.60)


def berline():
    """The family saloon of Europe about 1970: four square metres of sensible steel, a chrome strip, and glass one could see out of."""
    return car("sedan", 1968, zf=2.22, zr=-2.28, axle=(1.33, -1.30), r=.315, tw=.170, half=.845, sill=.215, bonnet=(.80, .885, .925), cowl=(.92, .93), screen=(.36, 1.365), peak=(-.26, 1.445), glass=((-1.00, 1.405), (-1.42, 1.02)), boot=.965,
               belt=((.6, .925), (-1.2, .935)), section=_flat(.925, .215), k_side=.028, face=(face_quad, .70, dict(r=.060, a=.68, b=.87, h=.070, style="bars", m=0, n=7)), tail=(tail_red, .78, dict(h=.15, u0=.62, u1=1.10)), pillars=(-.20, -.98), tuck=(.22, .22), nose=_prow(2.22, .80), rump=_stern(-2.28, .965),
               bumper=(.37, .485, "chrome"), proud=.06, creases=_press(-2.28, 2.22, .82), more_patches=[("side", rect(-2.10, .575, 2.02, .590), 0, "chrome", .004)], mirror=_glass(.92, .925), wheels=("w_hub", "w_steel"), till=1984, share=1.1, lamp_u=.72, **PLAN, **CHROME)


def break_():
    """The same with a load bay: what a plumber, a doctor and a family of six had alike."""
    return car("wagon", 1969, zf=2.22, zr=-2.34, axle=(1.33, -1.32), r=.315, tw=.175, half=.845, sill=.215, bonnet=(.80, .885, .925), cowl=(.92, .93), screen=(.36, 1.375), peak=(-.30, 1.465), glass=((-1.98, 1.425), (-2.20, 1.02)), box2=True, back=-2.10,
               belt=((.6, .925), (-1.8, .94)), rear_line=((-2.06, .94), (-1.90, 1.41)), section=_flat(.925, .215), k_side=.028, face=(face_quad, .70, dict(r=.060, a=.68, b=.87, h=.070, style="bars", m=0, n=7)), tail=(tail_strip, .74, dict(h=.30, u=.84, w=.13)), pillars=(-.20, -1.00), posts=(-1.46,), tuck=(.20, .18), nose=_prow(2.22, .80),
               bumper=(.37, .485, "chrome"), proud=.06, creases=_press(-2.34, 2.22, .82), mirror=_glass(.92, .925), wheels=("w_hub", "w_steel"), till=1985, share=.6, lamp_u=.72, **PLAN, **CHROME)


KINDS = {f.__name__: f for f in (landau, sixties, woody, coupe, tiddler, roundback, berline)}
KINDS["break"] = break_  # (a word that Python keeps for itself)
