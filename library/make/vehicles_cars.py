"""Cars of one body: saloons, hatchbacks, estates, crossovers, people carriers. Each is some thirty landmarks, as one would read them off a side
elevation, and a face and a tail out of a few made here. The doors, the pillars and the glass follow from the landmarks.
"""
from __future__ import annotations

import numpy as np

from vehicles import FAR, NEAR
from vehicles_kinds import arc, design, grow, wipers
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
    lamp = dict(at="nose", p=[q(.47, -.045), q(.455, .025), q(.75, .058), q(1.05, .092), q(1.24, .110), q(1.16, .045), q(.92, -.022)], r=.012,
                bits=[("projector", .59 * s, y - .006, .027), ("projector", .73 * s, y + .008, .027), ("projector", .86 * s, y + .026, .024)],
                lines=[("drl", [q(.475, -.030), q(.90, -.010), q(1.13, .048), q(1.19, .090)], .012)], panes=[("amber", [q(1.03, .040), q(1.13, .070), q(1.12, .088), q(1.02, .066)], .02)])
    return dict(lamps=[lamp], head=(.68 * s, y), plate=y - .19, grilles=[
        dict(p=[q(-.3, -.075), q(.38, -.075), q(.448, -.035), q(.44, .022), q(-.3, .034)], n=4, t=.009, mat=o.get("mat", "gloss"), frame=o.get("frame"), fw=.007),
        dict(p=[(-.3, lo), (.60 * s, lo), (.66 * s, lo + .07), (.56 * s, lo + .165), (-.3, lo + .165)], n=5, m=16, style="mesh", t=.007, mat="plastic", deep=.06),
        dict(p=[(.76 * s, lo + .045), (.95 * s, lo + .075), (.93 * s, lo + .20), (.90 * s, lo + .20), (.745 * s, lo + .115)], n=2, mat="gloss", deep=.035)])


def face_shield(s, y, lo, **o):
    """A tall six-sided grille in a bright frame, lamps running back from its shoulders."""
    q = lambda u, v: (u * s, y + v)
    g = o.get("g", (.40, .33, .30))  # half width at its waist, at its head, how far down it reaches
    lamp = dict(at="nose", p=[q(g[0] + .055, -.050), q(g[0] + .045, .040), q(.78, .062), q(1.02, .082), q(1.20, .088), q(1.17, .015), q(1.0, -.045), q(.74, -.066)], r=.014,
                bits=[("projector", (g[0] + .17) * s, y - .002, .034), ("projector", (g[0] + .33) * s, y + .004, .034)],
                lines=[("drl", [q(g[0] + .06, -.044), q(.76, -.054), q(1.0, -.030), q(1.14, .030)], .013)], panes=[("amber", [q(.93, .010), q(1.10, .034), q(1.10, .062), q(.92, .050)], .02)])
    return dict(lamps=[lamp], head=(.70 * s, y), plate=o.get("plate", y - .22), grilles=[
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


# ------------------------------------------------------------------------------------------------ a car from its landmarks

def car(kind, year, *, zf, zr, axle, r=.335, tw=.225, half=.92, sill=.19, bonnet, cowl, screen, peak, glass, boot=None, belt, face, tail, tail_x=.62, box2=False, back=None, rear_line=None, pillars, doors=4, clad=0.0, clad_y=None, hip=None,
        trim="chrome", tuck=(.30, .42), nose=None, rump=None, plan=(.17, .22, 6), rplan=None, k_end=.045, creases=None, section=None, flare=(.016, .26), dlo_in=.088, rows=None, dirty=None, mirror=None, extras=None, wheels=("w_ten",), roof_bars=None, spoil=False, crown=.04,
        handle="paint", tint=None, bumper=None, sunk_plate=False, **more):
    """
    bonnet  (height at the nose, height halfway, height at its hind edge); cowl (z, y) of the foot of the screen on the middle line; screen (z, y) of its head
    peak    (z, y) of the roof; glass ((z, y) head, (z, y) foot) of the back window
    boot    height of the boot's hind edge, for a saloon; belt ((z, y) front, (z, y) rear) of the foot of the side windows
    back    for two boxes: z of the tail at the height of the back window's head; rear_line: the hind edge of the side glass, foot and head
    pillars z of the middle one's foot, z of the hind one's foot
    """
    s = half / .92
    (cz, cy), (sz, sy), (pz, py), ((gz, gy), (fz, fy)) = cowl, screen, peak, glass
    (bz0, by0), (bz1, by1) = belt
    slope = (by1 - by0) / (bz1 - bz0)
    line = lambda z: by0 + (z - bz0) * slope
    n0, n1, n2 = bonnet
    R = r + .045
    front, hind = axle
    # bonnet, belt, deck
    top = [(zf, n0), (zf - .24, n0 + (n1 - n0) * .55), ((zf + cz) / 2, n1), (cz + .32, n2), (cz - .15, max(line(cz - .15) + .012, n2 - .01))]
    if box2:
        top += [((cz + zr) / 2 - .2, line((cz + zr) / 2 - .2) + .035), (zr + .5, line(zr + .5) + .035), (zr, line(zr) + .03)]
    else:
        top += [(fz + .55, line(fz + .55) + .05), (fz, fy), ((fz + zr) / 2, boot + .008), (zr + .10, boot), (zr, boot - .035)]
    drop = [(zr, .05), (0, .07), (cz + .2, .055), (zf - .15, .07)]
    nose = nose or [(sill - .03, zf - .16), (sill + .03, zf - .07), (sill + .13, zf - .015), (sill + .27, zf), (n0 - .14, zf - .010), (n0 - .04, zf - .050), (n0 + .04, zf - .13), (n0 + .12, zf - .27)]
    if rump is None:
        if box2:
            b1 = back
            by = line(zr)
            rump = [(sill + .01, zr + .14), (sill + .09, zr + .05), (sill + .22, zr + .005), (.60, zr), (.68, zr + .018), (by - .10, zr + .045), (by + .02, zr + .085), (gy, b1), (py + .03, b1 + .06)]
        else:
            rump = [(sill + .01, zr + .14), (sill + .09, zr + .06), (sill + .21, zr + .005), (.54, zr), (.62, zr + .015), (.75, zr + .045), (boot - .12, zr + .065), (boot - .04, zr + .04), (boot, zr + .01)]
    roof = [(cz + .22, cy - .11), (cz + .08, cy - .025), (cz - (cz - sz) * .45, cy + (sy - cy) * .53), (sz, sy), ((sz + pz) / 2, py - .012), (pz, py)]
    if box2:
        roof += [((pz + gz) / 2, (py + gy) / 2 + .012), (gz, gy), (min(back, gz) - .3, gy - .06)]
    else:
        roof += [(gz, gy), ((gz + fz) / 2, (gy + fy) / 2 + .02), (fz, fy + .005), (fz - .15, fy - .055)]
    hw = half - .10
    cab = [(zr, hw - (.05 if box2 else .16)), (-.9, hw - .015), (0, hw), (sz + .4, hw - .02), (cz + .2, hw - .08)]
    b = Body(
        zf=zf, zr=zr, axles=axle, wheel=(r, tw), top=top, drop=drop,
        half=[(zr, half - .055), (zr + .34, half - .027), (-1.4, half - .004), (0, half), (front, half - .006), (front + .55, half - .035), (zf, half - .085)],
        section=section or [(sill - .02, .11), (sill + .04, .058), (sill + .13, .034), (sill + .27, .022), (.60, .006), (.70, .0), (.82, .010), (line(0) - .06, .038), (line(0), .080), (line(0) + .09, .15)],
        creases=creases if creases is not None else [([(zr + .15, line(zr) - .11), (-1.2, line(-1.2) - .125), (.6, line(.6) - .13), (zf - .3, n1 - .115)], .017, .05, .10, [(zr + .1, .4), (zr + .6, 1), (.9, .9), (front + .3, .2)]),
                                                     ([(-1.1, sill + .27), (1.1, sill + .17)], .022, .03, .13, [(-1.12, 0), (-.7, 1), (.65, 1), (1.05, 0)])],
        nose=nose, tail=rump, nose_plan=plan, tail_plan=rplan or ((.10, .13, 6) if box2 else (.13, .17, 6)), sill=[(zr, sill + .07), (hind - .2, sill + .02), (front + .2, sill), (zf, sill + .01)],
        k_side=[(zr, .05), (-1, .05), (1, .05), (front + .2, .07)], k_end=k_end, k_corner=.10, roof=roof, cab=cab, belt=[(bz1, by1 + .012), (bz0, by0 + .012)], lean=tuck, crown=crown,
        k_rail=[(min(gz, -1.2) - .3, .07), (-.4, .08), (sz + .05, .05), (cz, .035)] if not box2 else [(zr, .06), (0, .075), (sz + .05, .05), (cz, .035)], k_cab=.035, flare=flare, trail=0.0 if box2 else .10,
    )
    # ------------------------------------------------ side glass
    zz = np.linspace(cz + .1, zr if box2 else fz - .1, 60)
    solid = poly([(z, float(b.roof(z))) for z in zz] + [(zz[-1], .3), (zz[0], .3)])
    dlo = grow(solid, -dlo_in)
    under = poly([(3, line(3)), (-3.2, line(-3.2)), (-3.2, 3), (3, 3)])
    dlo = dlo ^ under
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
    low = poly([(df0 + .03, line(df0) + .02), (df0 + .055, line(df0) - .20), (df0 + .05, foot + .28), (df0, foot + .05), (df0 - .06, foot), (B, foot), (B, line(B) + .02)], .03)
    # below the belt the door is wider than its frame
    d1 = low + (head ^ slab(B, 3, line(B) - .05, 2.0, .035))
    gaps = [("side", poly(d1.to_polygons()[0], .012))]
    if doors >= 4:
        hub = CS.circle(R + .055, 40).translate((hind, r))
        end = (D if D is not None else hind + .02)
        dr0 = poly([(B, foot), (hind + R * .55, foot), (hind + R * .30, line(hind) - .30), (end - .06, line(end) + .01), (B, line(B) + .02)], .03) - hub
        d2 = dr0 + (head ^ slab(end - .06, B, line(B) - .05, 2.0, .035))
        d2 = max(d2.decompose(), key=lambda c: c.area())
        gaps.append(("side", poly(d2.to_polygons()[0], .012)))
    # filler
    zfill = hind - .16
    yfill = line(zfill) - .16
    gaps.append(("side", poly([(zfill - .08, yfill - .075), (zfill + .08, yfill - .075), (zfill + .08, yfill + .075), (zfill - .08, yfill + .075)], .03)))
    if not more.pop("bonnet_seam", None):
        hh = more.pop("lamp_u", .62) * s
        gaps.append(("top", [(cz + .06, hw - .09), (cz + .6, hw - .11), (zf - .34, hw - .20), (zf - .13, hh * .66), (zf - .085, 0), (zf - .085, -.2)], .12))
    patches = [("top", [(cz - .01, -hw + .06), (cz + .13, -hw + .07), (cz + .165, 0), (cz + .13, hw - .07), (cz - .01, hw - .06), (cz + .03, 0)], .02, "plastic", .006)]
    f = face[0](s, face[1], sill + .065, **(face[2] if len(face) > 2 else {}))
    t = tail[0](s, tail[1], **(tail[2] if len(tail) > 2 else {}))
    patches.append(("side", [(hind + .5, .05), (front - .46, .05), (front - .46, sill + .04), (hind + .5, sill + .04)], .01, "plastic", 0))
    if clad:
        cy0 = clad_y or sill + .15
        rings = CS.batch_boolean([CS.circle(R + clad, 48).translate((a, r)) for a in axle] + [rect(zr - .2, 0, zf + .2, cy0)], ADD)
        patches.append(("side", poly(max(rings.to_polygons(), key=len), .02), 0, "plastic", 0))
        patches.append(("nose", rect(-.3, 0, 1.6, sill + .115), 0, "plastic", 0))
        patches.append(("tail", rect(-.3, 0, 1.6, sill + .24), 0, "plastic", 0))
    else:
        patches.append(("tail", [(-.1, .05), (.78 * s, .05), (.74 * s, sill + .13), (.62 * s, sill + .17), (-.1, sill + .17)], .02, "plastic", .004))
    ry = sill + (.27 if not clad else .30)
    patches.append(("tail", [(.60 * s, ry), (.80 * s, ry + .005), (.80 * s, ry + .022), (.60 * s, ry + .018)], .004, "tail", .003))
    if bumper:  # a band of bare plastic along both, as they had
        for w in ("nose", "tail"):
            patches.append((w, rect(-.3, bumper[0], 1.7, bumper[1]), 0, bumper[2] if len(bumper) > 2 else "plastic", 0))
    for u, v, q in f.get("fogs", []):
        patches.append(("nose", CS.circle(q, 14).translate((u, v)), 0, "reflector", .004))
    # ------------------------------------------------ back window and lid
    if box2:
        gw = more.pop("glass_w", (hw - .16, hw - .27))
        g0, g1 = line(zr) + .05 + more.pop("glass_up", 0), gy - .075
        screens_b = ("rear", [(-gw[0], g0), (gw[0], g0), (gw[1], g1), (-gw[1], g1)], .06, *(["tinted"] if tint else []))
        gaps.append(("tail", [(-.1, sill + .285), (.55 * s, sill + .285), (tail_x * s, sill + .36), (tail_x * s, line(zr) - .02), (hw - .02, line(zr) + .06), (hw - .12, gy - .02)], .06))
    else:
        w0, w1 = hw - .22, hw - .15
        screens_b = ("top", [(gz - .035, -w0), (gz - .02, 0), (gz - .035, w0), ((gz + fz) / 2, w0 + .05), (fz + .05, w1), (fz + .01, w1 * .5), (fz, 0), (fz + .01, -w1 * .5), (fz + .05, -w1), ((gz + fz) / 2, -w0 - .05)], .06)
        gaps += [("top", [(fz - .05, hw - .13), (zr + .22, hw - .13), (zr - .1, hw - .15)], .02), ("tail", [(-.1, boot - .37), (.50 * s, boot - .37), (.58 * s, boot - .32), (tail_x * s, boot - .20), (tail_x * s, boot + .06)], .05)]
    screen_ = [(cz - .06, -hw + .02), (cz, -hw * .55), (cz + .018, 0), (cz, hw * .55), (cz - .06, hw - .02), (cz - (cz - sz) * .34, hw - .085), (sz + .03, hw - .225), (sz + .005, .3), (sz, 0), (sz + .005, -.3), (sz + .03, -hw + .225), (cz - (cz - sz) * .34, -hw + .085)]
    # ------------------------------------------------ inside
    hy = hip or sill + .33
    hz = cz - .95
    rear_seat = (hz - .86, hy - .01, 1.24, .56, 0)
    seats = [(hz, hy, .50, .60, .37), rear_seat] + ([(rear_seat[0] - .80, hy + .02, 1.16, .50, 0)] if rows == 3 else [])
    seats = [x for x in seats if x[0] > zr + .55]
    zm, ym = cz - .27, line(cz - .27) + .075

    def extra(k):
        out = wipers(k, cz - .035, cy)
        if spoil and k.lod > FAR:
            w = hw - .30
            zt = back
            out.append((M.batch_hull([box(2 * w, .012, .02, at=(0, gy - .008, zt + .20)), box(2 * w - .10, .016, .02, at=(0, gy - .028, zt - .055)), box(2 * w - .06, .012, .02, at=(0, gy - .045, zt + .10))]), "paint", True, 1))
        if roof_bars and k.lod > FAR:
            a0, a1 = roof_bars
            n = 5 if k.lod == NEAR else 3
            pts = [(hw - .185, onto_top(b, hw - .185, z) + (.038 if 0 < i < n - 1 else -.004), z) for i, z in enumerate(np.linspace(a0, a1, n))]
            out.append((tube(pts, .013, 6 if k.lod == NEAR else 4), "plastic" if roof_bars[2:] != ("chrome",) else "chrome", False, 1))
        if year > 2008:
            zq = (gz + .10) if not box2 else gz + .02
            yq = float(b.roof(zq))
            out.append((M.batch_hull([box(.036, .012, .15, 0, (0, yq, zq + .05)), box(.004, .05, .03, 0, (0, yq + .036, zq))]), "paint", True, NEAR))
        return out + (extras(k, b) if extras else [])

    kw = dict(
        kind=kind, year=year, body=b, wheelX=half - .015, cabin=(cz + .05, (zr + .10) if box2 else fz + .27, sill + .11), wheels=list(wheels), band=[(dlo, 0)], panes=panes, trimmed=trim,
        screens=[("top", screen_, .05), screens_b], gaps=gaps, patches=patches, grilles=f["grilles"], lamps=[*f["lamps"], t], handles=[(B + .16, line(B) - .11, handle)] + ([((D if D is not None else hind) + .10, line(D or hind) - .105, handle)] if doors >= 4 else []),
        mirror=mirror or (zm, ym), seats=seats, dash=(cz - .37, cy - .045, hw - .12), wheel=(.37, cy - .11, cz - .51), driver=(.37, hy, hz), inner_mirror=(sz + .17, sy - .11), belt_y=.8, liner=py - .30,
        plates=(f["plate"], more.pop("rear_plate", boot - .20 if boot else line(zr) - .20)), nose_y=.5, tail_y=.62, head=f["head"], taillight=(.8 * s, tail[1]), sign=[round(sz - .48, 3), py], high=py, extras=extra)
    kw.update(more)
    return design(**kw)


# ------------------------------------------------------------------------------------------------ designs

def sedan():
    return car("sedan", 2019, zf=2.37, zr=-2.44, axle=(1.42, -1.40), bonnet=(.735, .885, .955), cowl=(.98, .965), screen=(.13, 1.385), peak=(-.42, 1.446), glass=((-.90, 1.412), (-1.90, 1.085)), boot=1.045,
               belt=((.6, .965), (-1.5, 1.015)), face=(face_slim, .705), tail=(tail_wide, .85), pillars=(-.29, -1.11), wheels=("w_five", "w_ten", "w_twin"), share=1.2)


def saloon():
    """A smaller, plainer one of some fifteen years ago."""
    return car("sedan", 2006, zf=2.20, zr=-2.32, axle=(1.31, -1.30), r=.315, tw=.205, half=.885, sill=.20, bonnet=(.74, .87, .95), cowl=(.98, .955), screen=(.18, 1.385), peak=(-.35, 1.455), glass=((-.85, 1.42), (-1.62, 1.09)), boot=1.075,
               belt=((.6, .95), (-1.3, .985)), face=(face_plain, .70), tail=(tail_block, .87, dict(h=.19, u0=.52, u1=1.16)), pillars=(-.27, -1.02), trim=None, wheels=("w_cover", "w_ten", "w_steel"), share=1.0, modern=False,
               creases=[([(-2.2, .82), (2.0, .72)], .008, .04, .09, [(-2.3, .5), (-1.8, 1), (1.6, 1), (2.0, .3)])])


def hatch():
    return car("hatch", 2016, zf=2.15, zr=-2.11, axle=(1.31, -1.31), r=.322, half=.895, bonnet=(.765, .905, .985), cowl=(.96, 1.0), screen=(.18, 1.41), peak=(-.40, 1.475), glass=((-1.55, 1.395), (-1.98, 1.06)), box2=True, back=-1.72,
               belt=((.6, .985), (-1.5, 1.03)), rear_line=((-1.63, 1.03), (-1.36, 1.40)), face=(face_slim, .735, dict(frame=None)), tail=(tail_tall, .90, dict(h=.26, u=.68)), pillars=(-.26, -1.06), trim=None, spoil=True,
               wheels=("w_ten", "w_five", "w_twin"))


def suv_small():
    return car("suv_small", 2018, zf=2.28, zr=-2.30, axle=(1.35, -1.34), r=.362, tw=.235, half=.93, sill=.255, bonnet=(.93, 1.07, 1.115), cowl=(1.05, 1.13), screen=(.30, 1.585), peak=(-.40, 1.665), glass=((-1.75, 1.60), (-2.1, 1.2)), box2=True, back=-1.98,
               belt=((.7, 1.10), (-1.8, 1.17)), rear_line=((-1.96, 1.17), (-1.66, 1.60)), face=(face_shield, .885), tail=(tail_tall, 1.05, dict(h=.27, u=.68)), pillars=(-.24, -1.10), posts=(-1.52,), clad=.055, roof_bars=(.0, -1.50), spoil=True, tint=True,
               wheels=("w_ten", "w_five", "w_dark"), share=1.2)


KINDS = {f.__name__: f for f in (sedan, saloon, hatch, suv_small)}
