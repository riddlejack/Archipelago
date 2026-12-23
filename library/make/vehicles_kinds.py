"""Every design: the curves of its body, and where its windows, lamps, doors and grille are. See vehicles_shape.py for the frames:
`side` outlines are (z, y), `top` ones (z, x), nose and tail ones (u, y) with u running along the bumper from the middle and on round the corner.
"""
from __future__ import annotations

from types import SimpleNamespace as NS

import numpy as np

import vehicles as V
from vehicles import FAR, MID, NEAR, Build
from vehicles_shape import CS, M, Body, C, Skin, Wrap, above, ahead, band, box, curve, lathe, mf, poly, rounded, side, tube

RND = mf.JoinType.Round
grow = lambda c, d: c.offset(d, RND, quality=16)


def arc(z, y, r, a0, a1, n=12):
    t = np.radians(np.linspace(a0, a1, n))
    return [(z + np.cos(a) * r, y + np.sin(a) * r) for a in t]


# ------------------------------------------------------------------------------------------------ dressing a body

def arches(k: Build, d):
    b = k.b; w = b.w0
    seg = {NEAR: 48, MID: 24, FAR: 10}[k.lod]
    for z in b.axles:
        y = b.wheel[0] - b.arch_drop
        c = M.cylinder(w, b.arch, b.arch, seg).rotate((0, 90, 0)).translate((d.wheelX - b.wheel[1] - .06, y, z))
        # and open below
        c = c + M.cube((w, y, b.arch * 1.96)).translate((d.wheelX - b.wheel[1] - .06, -.01, z - b.arch * .98))
        k.hole(c, "liner")


def hollow(k: Build, d):
    """The cabin: the skin let in by a hand's breadth."""
    if k.lod == FAR:
        return
    f, r, floor = d.cabin
    s = k.tag(k.skin.solid(max(500, k.n // 5), level=-.042), "trim", True)
    roof = d.liner
    lo = k.tag(M.cube((3, roof - floor, f - r)).translate((-1.5, floor, r)), "trim")
    hi = k.tag(M.cube((3, 3, f - r)).translate((-1.5, roof, r)), "liner")
    inn = (s ^ lo)
    k.pieces = [[m - inn, q] for m, q in k.pieces]
    s2 = k.tag(k.skin.solid(max(500, k.n // 5), level=-.042), "liner", True)
    k.pieces = [[m - (s2 ^ hi), q] for m, q in k.pieces]


def windows(k: Build, d):
    """Side glass, one black band with panes let into it, a screen and a back window."""
    out = [poly(p, r) for p, r in d.band]
    for c, (p, r) in zip(out, d.band):
        if d.trimmed and k.lod >= MID:
            k.rim(side(grow(c, .011) - grow(c, -.001)), d.trimmed, .003, .01)
        k.sink(side(c), "gloss", .003, "rubber")
    for p, r, *t in d.panes:
        c = poly(p, r)
        tint = t[0] if t else "glass"
        if k.lod == FAR:
            k.flush(side(c), tint); continue
        k.hole(side(c, d.wall), "rubber"); k.cover(side(c, d.wall), tint, .007)
    for frame, p, r, *t in d.screens:
        c = poly(p, r)
        cut = dict(top=lambda c: above(c, d.belt_y), nose=lambda c: k.nose(c, .3), tail=lambda c: k.back(c, .3), front=lambda c: ahead(c, .5, 9), rear=lambda c: ahead(c, -9, -.5), side=lambda c: side(c, d.wall))[frame]
        tint = t[0] if t else "glass"
        if k.lod == FAR:
            k.flush(cut(c), tint); continue
        k.sink(cut(grow(c, t[1] if len(t) > 1 else .028)), "gloss", .003, "rubber")
        k.hole(cut(c), "rubber"); k.cover(cut(c), tint, .005)


def gaps(k: Build, d, w=.0050):
    if k.lod == FAR:
        return
    w = w if k.lod == NEAR else .0075
    for frame, pts, *o in d.gaps:
        r = o[0] if o else .03; closed = len(o) > 1 and o[1]
        c = band(pts, w, closed, r)
        cut = dict(side=lambda c: side(c, .45), top=lambda c: above(c, d.belt_y - .25), nose=lambda c: k.nose(c, .2, .1), tail=lambda c: k.back(c, .2, .1))[frame](c)
        k.sink(cut, "gap", .013)


def patches(k: Build, d):
    """Bare plastic and other colours, level with the paint or let in a little."""
    for frame, p, r, mat, deep in d.patches:
        c = p if isinstance(p, CS) else poly(p, r)
        cut = dict(side=lambda c: side(c, .45), top=lambda c: above(c, d.belt_y - .3), nose=lambda c: k.nose(c, .3), tail=lambda c: k.back(c, .3))[frame](c)
        k.flush(cut, mat) if not deep else k.sink(cut, mat, deep)


def grille(k: Build, d):
    for g in d.grilles:
        W = k.nose if g.get("at", "nose") == "nose" else k.back
        c = poly(g["p"], g.get("r", .02))
        if g.get("frame"):
            fw = g.get("fw", .012)
            k.rim(W(grow(c, fw) - grow(c, -.002)), g["frame"], .005, .02)
        k.sink(W(c), "gap", g.get("deep", .05), "plastic")
        x0, y0, x1, y1 = c.bounds()
        st = g.get("style", "bars"); mat = g.get("mat", "gloss")
        if k.lod == FAR or not st:
            if k.lod == FAR and g.get("frame"):
                k.flush(W(c), "plastic")
            continue
        cuts = []
        n = g.get("n", 5)
        if st in ("bars", "mesh"):
            t = g.get("t", .010)
            for i in range(n):
                y = y0 + (y1 - y0) * (i + .5) / n
                cuts.append(CS.square((x1 - x0 + .2, t)).translate((x0 - .1, y - t / 2)))
        if st in ("mesh", "posts"):
            t = g.get("t2", g.get("t", .010)); m = g.get("m", 14)
            for i in range(m + 1):
                x = (x1) * i / m
                cuts.append(CS.square((t, y1 - y0 + .1)).translate((x - t / 2, y0 - .05)))
        if k.lod == MID and st == "mesh":
            cuts = cuts[:n]
        plan = CS.batch_boolean(cuts, mf.OpType.Add) ^ c
        a = k.tag(k.skin.solid(k.n // 2, g.get("in_", .010)), mat, True)
        z = k.tag(k.skin.solid(k.n // 2, g.get("in_", .010) + .014), "drop", True)
        k.half.append((a - z) ^ k.tag(W(plan), mat))
        for y, t in g.get("chrome", []):
            cc = CS.square((x1 + .3, t)).translate((-.1, y - t / 2)) ^ c
            a2 = k.tag(k.skin.solid(k.n // 2, .002), g.get("frame") or "chrome", True)
            z2 = k.tag(k.skin.solid(k.n // 2, .02), "drop", True)
            k.half.append((a2 - z2) ^ k.tag(W(cc), g.get("frame") or "chrome"))


def lamps(k: Build, d):
    """A pit in the body with bowls, projectors and light guides in it, under a clear cover that follows the skin."""
    for g in d.lamps:
        W = k.nose if g["at"] == "nose" else k.back
        c = poly(g["p"], g.get("r", .015))
        cut = W(c, .5, .12)
        rear = g["at"] == "tail"
        if g.get("flank"):  # round the corner, where the bumper's own direction no longer reaches
            cut = cut + side(poly(g["flank"], g.get("r", .015)), .55)
        if k.lod == FAR:
            k.flush(cut, "tail" if rear else "reflector"); continue
        deep = g.get("deep", .055 if not rear else .035)
        inside = g.get("mat", "gloss" if not rear else "tail")
        k.sink(cut, inside, deep, inside)
        k.cover(cut, g.get("cover", "lens" if not rear else "lens"), .003)
        for kind, u, y, r, *o in g.get("bits", []):
            x, _ = W.at(u, -(o[0] if o else .030)); s = W.s
            z = s * (_deep(k.b, float(x), y, s) - (o[0] if o else .030))
            seg = 24 if k.lod == NEAR else 10
            if kind == "projector":
                k.add(lathe([(r * .78, 0), (r, .010), (r * 1.08, .012), (r * 1.08, -.03), (r * .78, -.03)], seg).rotate((0, -90 * s, 0)).translate((x, y, z)), "chrome")
                k.add(M.sphere(r * .8, seg).scale((1, 1, .55)).translate((x, y, z - s * .008)), "beam")
            elif kind == "bowl":  # an old round or square one: a deep mirror with a bulb
                t = np.linspace(0, 1, 7 if k.lod == NEAR else 4)
                prof = [(r * q, -.05 * (1 - q * q) + .012) for q in t] + [(r * q, -.05 * (1 - q * q) + .006) for q in t[::-1]]
                m = lathe(prof, seg).rotate((0, -90 * s, 0))
                if len(o) > 1:
                    m = m.scale((o[1], 1, 1))
                k.add(m.translate((x, y, z)), "reflector")
                k.add(M.sphere(r * .2, 8).translate((x, y, z - s * .012)), "beam")
            elif kind == "led":
                k.add(box(r * 2, .020, .02, .004, at=(x, y, z)), "beam")
        for mat, pts, w, *o in g.get("lines", []):
            q = band(pts, w, False, .02) ^ grow(c, -.003)
            dp = o[0] if o else .010
            a = k.tag(k.skin.solid(k.n // 2, dp), mat, True)
            z = k.tag(k.skin.solid(k.n // 2, dp + .010), "drop", True)
            k.half.append((a - z) ^ k.tag(W(q, .5, .1), mat))
        for mat, p, *o in g.get("panes", []):
            q = poly(p, .006) ^ grow(c, -.003)
            dp = o[0] if o else .010
            a = k.tag(k.skin.solid(k.n // 2, dp), mat, True)
            z = k.tag(k.skin.solid(k.n // 2, dp + .008), "drop", True)
            k.half.append((a - z) ^ k.tag(W(q, .5, .1), mat))


def handles(k: Build, d):
    for z, y, *o in d.handles:
        mat = o[0] if o else "paint"
        x = float(k.b.flank(np.float32(y), np.float32(z)))
        if k.lod == NEAR:
            k.sink(side(poly([(z - .055, y - .022), (z + .055, y - .022), (z + .055, y + .022), (z - .055, y + .022)], .02), .5), mat if mat != "chrome" else "paint", .011)
        L = .205
        n0, n1 = (np.array([float(k.b.flank(np.float32(y), np.float32(z + e))) for e in (-L / 2, L / 2)]))
        m = box(.016, .026, L, .0075 if k.lod == NEAR else 0, seg=8) if k.lod == NEAR else box(.014, .024, L)
        k.add(m.rotate((0, np.degrees(np.arctan2(n1 - n0, L)), 0)).translate(((n0 + n1) / 2 + .012, y, z)), mat)


def mirrors(k: Build, d):
    if not d.mirror:
        return
    z, y, *o = d.mirror
    w, h, t = o[0] if o else (.225, .135, .10); mat = o[1] if len(o) > 1 else "paint"; reach = o[2] if len(o) > 2 else .045
    yb = y - .03
    x = k.b.w0
    for q in (y,):
        # the glasshouse at that height
        lo, hi = 0.0, 1.4
        for _ in range(24):
            m = (lo + hi) / 2
            lo, hi = (m, hi) if float(k.b(np.float32(m), np.float32(q), np.float32(z))) < 0 else (lo, m)
        x = lo
    cx = x + reach + w / 2
    if k.lod == FAR:
        k.half.append(k.tag(box(w, h, t, at=(cx, y, z)), mat)); return
    r = min(h, t) * .46
    seg = 16 if k.lod == NEAR else 8
    s = M.sphere(r, seg)
    # fuller toward the front, cut flat behind, a little smaller outside
    pts = [s.translate((sx * (w / 2 - r), sy * (h / 2 - r) * (1 if sx < 0 else .8) + (.008 if sx > 0 else 0), t / 2 - r - (.03 if sx > 0 else 0))) for sx in (-1, 1) for sy in (-1, 1)]
    pts += [M.cube((.004, .004, .004), True).translate((sx * (w / 2 - .004), sy * (h / 2 - .006) * (1 if sx < 0 else .86) + (.006 if sx > 0 else 0), -t / 2)) for sx in (-1, 1) for sy in (-1, 1)]
    head = M.batch_hull(pts)
    back = box(w - .035, h - .035, .02, 0, at=(0, 0, -t / 2))
    turn = lambda m: m.rotate((0, -7, 0)).translate((cx, y, z))
    k.half.append(k.tag(turn(head), mat) - k.tag(turn(back), "plastic"))
    k.half.append(k.tag(turn(box(w - .038, h - .038, .004, at=(0, 0, -t / 2 + .009))), "mirror"))
    k.add(M.batch_hull([box(.02, .03, .05, at=(x - .01, y - h * .32, z + .01)), box(.03, .03, .05, at=(x + reach + .02, y - h * .3, z))]), "plastic")


def cabin(k: Build, d):
    """Seats, a dash, a wheel: what shows through the glass."""
    if k.lod == FAR or not d.seats:
        return
    near = k.lod == NEAR; seg = 10 if near else 4
    r = .05 if near else 0
    for i, (z, y, w, back, x) in enumerate(d.seats):
        # z of the hip, y of the cushion, width of one seat, height of the back, x of its middle (0: a bench)
        lean = 16 if i == 0 else 20
        for X in ((x,) if x else (0,)):
            W = w if x else w
            k.add(box(W, .15, .50, r, (X, y - .075, z + .16), seg), "seat", not x)
            k.add(box(W * .96, back, .13, r, (0, back / 2, 0), seg).rotate((-lean, 0, 0)).translate((X, y - .04, z - .10)), "seat", not x)
            top, zz = y - .04 + (back + .10) * np.cos(np.radians(lean)), z - .10 - (back + .10) * np.sin(np.radians(lean))
            for hx in ((X,) if x else (-.36, .36)):
                k.add(box(.25, .17, .09, .04 if near else 0, (hx, top, zz), seg), "seat", not x)
    if d.dash:
        z, y, w = d.dash  # rear edge of its top, height, half width
        prof = [(z + .55, y - .05), (z + .02, y), (z - .06, y - .06), (z - .02, y - .30), (z + .55, y - .30)]
        k.add(side(poly(prof, .02 if near else 0), -w, w), "dash", True)
        k.add(box(.24, .15, .02, .006 if near else 0, (0, y + .02, z - .03), 6).rotate((0, 0, 0)), "screen", True) if d.modern and near else None
        k.add(box(.22, .16, .62, .03 if near else 0, (0, y - .43, z - .38), seg), "dash", True)
    if d.wheel:
        x, y, z = d.wheel  # of the wheel's hub; the page mirrors what is `whole` where they drive on the left
        R, n = .185, 28 if near else 12
        rim = CS.circle(.0145, 8 if near else 4).translate((R, 0)).revolve(n)
        parts = [rim, M.cylinder(.05, .055, .05, n // 2, True)]
        for a in (0, 180, 270):
            parts.append(box(R, .035, .02, 0, (R / 2, 0, 0)).rotate((0, 0, a)))
        k.add(M.batch_boolean(parts, mf.OpType.Add).rotate((24, 0, 0)).translate((x, y, z)), "dash", True)
    if d.inner_mirror:
        z, y = d.inner_mirror
        k.add(box(.23, .06, .02, .01 if near else 0, (0, y, z), 6), "plastic", True)


def small(k: Build, d):
    for m, mat, whole, least in d.extras(k) if d.extras else []:
        k.add(m, mat, whole, least)


def underside(k: Build, d):
    b = k.b
    y = float(b.sill(0.0)) if b.sill.k else float(b.sill(np.zeros(1))[0])
    c = M.cube((3, .6, b.zf - b.zr + 1)).translate((-1.5, y - .6 + .035, b.zr - .5))
    k.flush(c, "under")


def dress(d, name):
    b = d.body
    skin = Skin(b, d.grid)
    levels = []
    for lod in (NEAR, MID, FAR):
        k = Build(b, skin, lod, d.tris)
        k.nose, k.back = Wrap(b, d.nose_y, True), Wrap(b, d.tail_y, False)
        arches(k, d)
        if d.first:
            d.first(k)
        hollow(k, d)
        underside(k, d)
        patches(k, d)
        grille(k, d)
        lamps(k, d)
        windows(k, d)
        gaps(k, d)
        handles(k, d)
        mirrors(k, d)
        cabin(k, d)
        small(k, d)
        wheels = seen_wheels(b, d)
        levels += V.finish(k, 64, wheels)
    lamp = lambda W, u, y: [round(float(W.at(u)[0]), 3), round(y, 3), round(float(W.at(u)[1]), 3)]
    plate = lambda W, y: _plate(b, y, W.s)
    info = dict(kind=d.kind, year=d.year, zf=b.zf, zr=b.zr, half=round(b.w0 + b.flare[0], 3), high=round(d.high, 3), axles=list(b.axles), wheelR=b.wheel[0], wheelW=b.wheel[1], wheelX=d.wheelX, wheels=d.wheels,
                head=lamp(k.nose, *d.head), tail=lamp(k.back, *d.taillight), plates=[plate(k.nose, d.plates[0]), plate(k.back, d.plates[1])], seat=[round(float(v), 3) for v in (d.driver or (0, 0, 0))], roof=d.sign, floor=round(float(b.sill(np.zeros(1))[0]), 3), share=d.share)
    if d.where:
        info["where"] = d.where
    return info, levels


def _deep(b, x, y, s):
    """How far along the car the skin is at x and y, at the nose (1) or the tail (-1)."""
    lo, hi = 0.0, 9.0
    for _ in range(30):
        m = (lo + hi) / 2
        lo, hi = (m, hi) if float(b(np.float32(x), np.float32(y), np.float32(s * m))) < 0 else (lo, m)
    return lo


def _plate(b, y, s):
    """Where a number plate goes: height, z of the skin there, and its lean."""
    def z(yy):
        lo, hi = 0.0, 8.0
        for _ in range(30):
            m = (lo + hi) / 2
            lo, hi = (m, hi) if float(b(np.float32(0), np.float32(yy), np.float32(s * m))) < 0 else (lo, m)
        return lo
    a, c = z(y - .05), z(y + .05)
    return [round(y, 3), round(max(z(y), (a + c) / 2) * s, 3), round(float(np.arctan2(a - c, .1)), 3)]


def seen_wheels(b, d):
    """Plain drums in the arches, to shade them by."""
    out = []
    for z in b.axles:
        for s in (-1, 1):
            m = M.cylinder(b.wheel[1], b.wheel[0], b.wheel[0], 20).rotate((0, 90, 0)).translate((d.wheelX - b.wheel[1], b.wheel[0], z)).to_mesh()
            t = np.asarray(m.vert_properties)[:, :3][np.asarray(m.tri_verts)] * [s, 1, 1]
            out.append(t)
    return np.concatenate(out)


def design(**k):
    d = NS(kind="sedan", year=2018, where=None, share=1, grid=.011, tris=(420, 2000, 9000), first=None, band=[], panes=[], screens=[], gaps=[], patches=[], grilles=[], lamps=[], handles=[], mirror=None, seats=[], dash=None, wheel=None, inner_mirror=None, extras=None,
           modern=True, trimmed=None, belt_y=.8, wall=.3, nose_y=.5, tail_y=.6, plates=(.42, .7), sign=None, driver=None, wheels=["w_five"], high=1.45, liner=1.15)
    d.__dict__.update(k)
    return d


def wipers(k, z0, y0, rake=27, w=1, base=(.03, -.55), L=(.62, .50)):
    """Two blades at rest along the foot of the screen."""
    out = []
    if k.lod != NEAR:
        return out
    b = k.b
    for x0, l in zip(base, L):
        pts = []
        for t in (0, .5, 1):
            x = x0 + l * t
            z = z0 + .015 - .10 * t - .06 * x * x
            # onto the screen
            lo, hi = .5, 2.6
            for _ in range(24):
                m = (lo + hi) / 2
                lo, hi = (m, hi) if float(b(np.float32(x), np.float32(m), np.float32(z))) < 0 else (lo, m)
            pts.append((x, lo + .012, z))
        out.append((tube(pts, .007, 5), "plastic", True, NEAR))
    return out


# ------------------------------------------------------------------------------------------------ designs

def sedan():
    b = Body(
        zf=2.36, zr=-2.44, axles=(1.41, -1.41), wheel=(.335, .225),
        top=[(-2.44, 1.02), (-2.30, 1.055), (-1.9, 1.065), (-1.5, 1.05), (.6, .98), (.95, .985), (1.3, .945), (1.75, .87), (2.1, .785), (2.36, .70)],
        drop=[(-2.4, .05), (-1.9, .06), (.5, .07), (1.2, .055), (2.2, .07)],
        half=[(-2.44, .865), (-2.1, .895), (-1.4, .918), (0, .922), (1.4, .915), (2.0, .885), (2.36, .84)],
        section=[(.16, .12), (.22, .065), (.30, .040), (.45, .026), (.60, .008), (.72, .000), (.82, .010), (.90, .042), (.97, .085), (1.05, .15)],
        creases=[([(-2.3, .87), (-1.3, .845), (0, .80), (1.3, .755), (2.0, .72)], .016, .045, .13, [(-2.35, .4), (-1.8, 1), (1.0, .8), (1.7, .1)]),
                 ([(-1.0, .43), (1.0, .335)], .020, .030, .12, [(-1.15, 0), (-.7, 1), (.6, 1), (1.05, 0)])],
        nose=[(.16, 2.20), (.22, 2.29), (.32, 2.345), (.46, 2.36), (.56, 2.352), (.66, 2.315), (.74, 2.24), (.82, 2.10)],
        tail=[(.20, -2.30), (.28, -2.38), (.40, -2.435), (.54, -2.44), (.62, -2.425), (.75, -2.395), (.90, -2.375), (1.0, -2.40), (1.045, -2.43)],
        nose_plan=(.17, .22, 6), tail_plan=(.13, .17, 6), sill=[(-2.44, .27), (-1.6, .20), (1.6, .18), (2.36, .19)],
        k_side=[(-2.4, .05), (-1.0, .05), (1.0, .05), (1.6, .07)], k_end=.045, k_corner=.10,
        roof=[(-2.10, 1.02), (-1.95, 1.075), (-1.62, 1.225), (-1.15, 1.372), (-.80, 1.425), (-.40, 1.446), (0, 1.425), (.14, 1.385), (.60, 1.175), (1.05, .945), (1.2, .86)],
        cab=[(-2.2, .66), (-1.6, .755), (-.9, .805), (0, .82), (.6, .80), (1.1, .74)], belt=[(-2, 1.03), (-1.2, 1.0), (.9, .945)],
        lean=(.30, .42), crown=.04, k_rail=[(-1.9, .06), (-1.2, .075), (-.4, .08), (.2, .05), (.9, .035)], k_cab=.035,
    )
    R, X = b.arch, .905
    belt = lambda z: .985 + (.6 - z) * .022
    band_ = [(.80, .985), (.60, 1.075), (.12, 1.292), (-.12, 1.332), (-.50, 1.352), (-.95, 1.328), (-1.35, 1.225), (-1.60, 1.115), (-1.62, 1.075), (-1.35, belt(-1.35)), (-.5, belt(-.5))]
    pane1 = [(.55, .998), (.58, 1.068), (.10, 1.278), (-.12, 1.318), (-.29, 1.330), (-.27, 1.013)]
    pane2 = [(-.40, 1.016), (-.42, 1.335), (-.62, 1.334), (-.95, 1.312), (-1.14, 1.262), (-1.09, 1.03)]
    pane3 = [(-1.135, 1.034), (-1.18, 1.245), (-1.36, 1.195), (-1.55, 1.108), (-1.52, 1.062)]
    hw = lambda z: z
    front = lambda s: [(.94, s * -.735), (.98, s * -.4), (1.0, 0)]
    screen = [(.90, -.80), (.965, -.45), (.985, 0), (.965, .45), (.90, .80), (.70, .745), (.16, .600), (.135, .3), (.13, 0), (.135, -.3), (.16, -.600), (.70, -.745)]
    rear = [(-1.12, -.56), (-1.105, 0), (-1.12, .56), (-1.55, .615), (-1.83, .635), (-1.875, .3), (-1.88, 0), (-1.875, -.3), (-1.83, -.635), (-1.55, -.615)]
    door_f = [(.88, 1.03), (.96, .80), (.965, .55), (.90, .285), (.82, .245), (-.24, .245), (-.29, .55), (-.335, .985), (-.355, 1.345)]
    over = arc(-1.41, .335, R + .055, 8, 78, 9)
    door_r = [(-.24, .245), (-.86, .245), (-.965, .30), *over[1:], (-1.25, .93), (-1.36, 1.05)]
    lid = [(-1.93, .655), (-2.20, .655), (-2.5, .64)]
    d = design(
        kind="sedan", body=b, wheelX=X, cabin=(1.02, -1.62, .30), wheels=["w_five", "w_ten", "w_twin", "w_cover"],
        band=[(band_, .02)], panes=[(pane1, .025), (pane2, .025), (pane3, .02)], trimmed="chrome",
        screens=[("top", screen, .05), ("top", rear, .06)],
        gaps=[("side", door_f, .05), ("side", door_r, .04), ("side", [(.84, 1.03), (.12, 1.345), (-.15, 1.375), (-.50, 1.392), (-.98, 1.37), (-1.36, 1.27), (-1.50, 1.20)], .1),
              ("side", [(-1.535, .765), (-1.695, .765), (-1.695, .915), (-1.535, .915)], .03, True),
              ("side", [(1.80, .715), (1.80, .62), (1.735, .52)], .04), ("side", [(-1.98, .80), (-1.90, .70), (-1.80, .56)], .05),
              ("top", [(.98, .705), (1.6, .690), (2.05, .600), (2.30, .43), (2.33, 0), (2.33, -.2)], .12),
              ("top", lid, .02), ("tail", [(.645, 1.08), (.64, .80), (.60, .63), (.54, .60), (-.1, .60)], .05)],
        patches=[("top", [(.95, -.74), (1.10, -.73), (1.135, 0), (1.10, .73), (.95, .74), (.98, 0)], .02, "plastic", .006),
                 ("side", [(-.90, .1), (.95, .1), (.95, .222), (-.90, .222)], .01, "plastic", 0),
                 ("tail", [(-.1, .1), (.78, .1), (.74, .335), (.62, .375), (-.1, .375)], .02, "plastic", .004),
                 ("tail", [(.62, .455), (.80, .460), (.80, .475), (.62, .470)], .004, "tail", .003)],
        grilles=[dict(p=[(-.2, .575), (.36, .575), (.425, .625), (.42, .690), (-.2, .705)], n=4, t=.012, frame="chrome", fw=.010),
                 dict(p=[(-.2, .255), (.52, .255), (.60, .33), (.52, .455), (-.2, .455)], n=4, t=.012, mat="plastic", deep=.06),
                 dict(p=[(.72, .30), (.93, .33), (.90, .46), (.70, .42)], style="bars", n=2, mat="plastic", deep=.04)],
        lamps=[dict(at="nose", p=[(.475, .640), (.47, .722), (.75, .762), (1.05, .795), (1.22, .800), (1.12, .725), (.90, .655)], r=.012,
                    bits=[("projector", .60, .690, .034), ("projector", .76, .702, .034)], lines=[("drl", [(.485, .660), (.90, .672), (1.14, .742)], .011), ("drl", [(.485, .655), (.49, .72)], .011), ("amber", [(1.02, .745), (1.13, .775)], .03, .02)]),
               dict(at="tail", p=[(.42, .775), (.42, .87), (.72, .905), (1.02, .925), (1.20, .915), (1.16, .855), (.95, .785)], r=.018,
                    lines=[("tail_lit", [(.44, .855), (.75, .885), (1.03, .905), (1.13, .89), (1.05, .845), (.80, .815)], .013)], panes=[("reverse", [(.45, .785), (.58, .785), (.60, .825), (.45, .825)]), ("amber", [(.61, .787), (.76, .787), (.78, .83), (.63, .826)])])],
        handles=[(-.13, .865), (-1.13, .89)], mirror=(.70, 1.035),
        seats=[(.02, .52, .50, .60, .37), (-.82, .50, 1.24, .56, 0)], dash=(.60, .925, .70), wheel=(.37, .86, .46), driver=(.37, .52, .02), inner_mirror=(.30, 1.27),
        plates=(.505, .725), nose_y=.50, tail_y=.60, head=(.68, .70), taillight=(.8, .86), sign=[-.35, 1.44], high=1.446,
        extras=lambda k: wipers(k, .93, .97) + [
            (box(.28, .012, .018, .004, (0, .815, -2.392)), "chrome", True, NEAR),
            (M.batch_hull([box(.036, .012, .15, 0, (0, 1.415, -1.0)), box(.004, .05, .03, 0, (0, 1.45, -1.05))]), "paint", True, NEAR),
        ],
    )
    return d


KINDS = {"sedan": sedan}


def make(name):
    return dress(KINDS[name](), name)
