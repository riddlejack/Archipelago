"""Dressing a body: its windows, lamps, doors, grille, mirrors and seats, by a table of where they are. See vehicles_shape.py for the frames:
`side` outlines are (z, y), `top` ones (z, x), nose and tail ones (u, y) with u running along the bumper from the middle and on round the corner.
"""
from __future__ import annotations

from types import SimpleNamespace as NS

import numpy as np

import vehicles as V
from vehicles import FAR, MID, NEAR, SPECK, Build
from vehicles_shape import CS, M, Body, C, Skin, Wrap, above, ahead, band, box, curve, lathe, mf, poly, rounded, side, tube

RND = mf.JoinType.Round
grow = lambda c, d: c.offset(d, RND, quality=16)


def shape(p, r=0.0):
    return p if isinstance(p, CS) else poly(p, r)


def arc(z, y, r, a0, a1, n=12):
    t = np.radians(np.linspace(a0, a1, n))
    return [(z + np.cos(a) * r, y + np.sin(a) * r) for a in t]


# ------------------------------------------------------------------------------------------------ dressing a body

def arches(k: Build, d):
    b = k.b; w = b.w0
    if max(b.axles) > b.zf:  # it runs on rails, its wheels under its skirts
        return
    seg = {NEAR: 72, MID: 28, FAR: 12}[k.lod]
    for z in b.axles:
        y = b.wheel[0] - b.arch_drop
        c = M.cylinder(w, b.arch, b.arch, seg).rotate((0, 90, 0)).translate((d.wheelX - b.wheel[1] - .06, y, z))
        # and open below
        c = c + M.cube((w, y, b.arch * 1.96)).translate((d.wheelX - b.wheel[1] - .06, -.01, z - b.arch * .98))
        k.hole(c, "under")


def hollow(k: Build, d):
    """The cabin: the skin let in by a hand's breadth."""
    if k.lod == FAR:
        return
    f, r, floor = d.cabin
    if k.lod == MID:  # from there one sees no lower than the seats
        floor = max(floor, d.belt_y - .06)
    s = k.tag(k.skin.solid(max(300, k.n // 6), level=-.042), "trim", True)
    roof = d.liner
    lo = k.tag(M.cube((3, roof - floor, f - r)).translate((-1.5, floor, r)), "trim")
    hi = k.tag(M.cube((3, 3, f - r)).translate((-1.5, roof, r)), "liner")
    inn = (s ^ lo)
    if max(k.b.axles) < k.b.zf:  # the footwell keeps clear of the wheels, or one looks through an arch into the cabin
        for z in k.b.axles:
            inn = inn - k.tag(M.cylinder(3, k.b.arch + .03, k.b.arch + .03, 24 if k.lod == NEAR else 12, True).rotate((0, 90, 0)).translate((0, k.b.wheel[0] - k.b.arch_drop, z)), "trim")
    k.pieces = [[m - inn, q] for m, q in k.pieces]
    s2 = k.tag(k.skin.solid(max(300, k.n // 6), level=-.042), "liner", True)
    k.pieces = [[m - (s2 ^ hi), q] for m, q in k.pieces]


def windows(k: Build, d):
    """Side glass, one black band with panes let into it, a screen and a back window."""
    out = [shape(p, r) for p, r in d.band]
    for c, (p, r) in zip(out, d.band):
        if d.trimmed and k.lod >= MID:
            k.rim(side(grow(c, .011) - grow(c, -.001)), d.trimmed, .003, .01, 2)
        k.sink(side(c.simplify(.03) if k.speck else c), "gloss", .003, "rubber")
    for p, r, *t in d.panes[:0 if k.speck else None]:
        c = shape(p, r)
        tint = t[0] if t else "glass"
        if k.lod == FAR:
            k.flush(side(c), tint); continue
        k.hole(side(c, d.wall), "rubber"); k.cover(side(c, d.wall), tint, .007)
    for frame, p, r, *t in d.screens:
        c = poly(p, r)
        cut = dict(top=lambda c: above(c, d.belt_y), nose=lambda c: k.nose(c, .3), tail=lambda c: k.back(c, .3), front=lambda c: ahead(c, max(.5, k.b.zf - 2.5), k.b.zf + 1), rear=lambda c: ahead(c, k.b.zr - 1, min(d.cab_back, k.b.zr + 2.6)), side=lambda c: side(c, d.wall))[frame]
        tint = t[0] if t else "glass"
        if k.lod == FAR:
            k.flush(cut(c), tint); continue
        k.sink(cut(grow(c, t[1] if len(t) > 1 else .028)), "gloss", .003, "rubber")
        k.hole(cut(c), "rubber"); k.cover(cut(c), tint, .005)


def gaps(k: Build, d, w=.0052):
    """The shut lines, all of one width: two doors that share an edge share its line. Their sides are painted, so a gap is the car's own
    colour in shadow and not a black line; from further off one broad faint line does for a narrow dark one, which would break into dashes."""
    if k.lod == FAR:
        return
    w = w if k.lod == NEAR else .010
    for frame, pts, *o in d.gaps:
        r = o[0] if o else .03; closed = len(o) > 1 and o[1]
        c = grow(pts, w / 2) - grow(pts, -w / 2) if isinstance(pts, CS) else band(pts, w, closed, r)
        far = o[2] if len(o) > 2 else None  # how near the middle line a seam that ends at a lamp may come
        cut = dict(side=lambda c: side(c, far or .45), top=lambda c: above(c, d.belt_y - .25), deck=lambda c: above(c, d.belt_y + .10), nose=lambda c: k.nose(c, .2, .1), tail=lambda c: k.back(c, .2, .1))[frame](c)
        if frame == "side":  # it ends at a lamp, and does not go on behind it
            cut = cut - k.lit
            if far and len(rest := cut.decompose()) > 1:
                cut = max(rest, key=lambda m: m.volume())
        k.sink(cut, "seam", .014, coarse=True)


def patches(k: Build, d):
    """Bare plastic and other colours, level with the paint or let in a little."""
    for frame, p, r, mat, deep in d.patches:
        c = shape(p, r)
        if k.lod == FAR and (mat in ("paint", "seam") or c.area() < .06) or k.speck and mat != "paint2" or k.lod < NEAR and c.area() < .003:
            continue
        cut = dict(side=lambda c: side(c, .45), top=lambda c: above(c, d.belt_y - .3), roof=lambda c: above(c, d.high - .16), nose=lambda c: k.nose(c, .3), tail=lambda c: k.back(c, .3))[frame](c)
        k.flush(cut, mat) if not deep else k.sink(cut, mat, deep)


def brow(b, x, s=1):
    """Where the front (1) or the tail (-1) turns over into the bonnet or the lid, x from the middle: higher than that nothing can be cut into it that stands upright."""
    y = np.arange(.40, 1.8, .01)
    z = np.array([_deep(b, x, v, s) for v in y])
    over = np.flatnonzero(z[:-1] - z[1:] > .012)  # it leans back by more than it rises
    over = over[y[over] > .55]
    return float(y[over[0]]) if len(over) else 9.


def grille(k: Build, d):
    for g in d.grilles[:1 if k.lod == FAR else None]:
        W = k.nose if g.get("at", "nose") == "nose" else k.back
        c = shape(g["p"], g.get("r", .02))
        x0, y0, x1, y1 = c.bounds()
        lid = [(x, brow(k.b, x, W.s) - .004 - g.get("fw", .012)) for x in np.linspace(0, x1 + .02, 7)]
        if min(v for _, v in lid) < y1:  # it would run up over the bonnet's edge
            c = c ^ poly([(x0 - 1, y0 - .1), (x1 + .1, y0 - .1), (x1 + .1, lid[-1][1]), *lid[::-1], (x0 - 1, lid[0][1])])
        if g.get("frame"):
            fw = g.get("fw", .012)
            k.rim(W(grow(c, fw) - grow(c, -.002)), g["frame"], .005, .02)
        if k.lod == MID:
            k.flush(W(c), "gap")
        else:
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
            for i in range(m):
                x = x1 * (i + .5) / m
                cuts.append(CS.square((t, y1 - y0 + .1)).translate((x - t / 2, y0 - .05)))
        if k.lod == MID and st == "mesh":
            cuts = cuts[:n]
        plan = CS.batch_boolean(cuts, mf.OpType.Add) ^ c
        if k.lod == MID:
            k.flush(W(plan), mat)
            for y, t in g.get("chrome", []):
                k.flush(W(CS.square((x1 + .3, t)).translate((-.1, y - t / 2)) ^ c), g.get("frame") or "chrome")
            continue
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
    k.lit = M()
    under = k.tag(k.skin.solid(max(300, k.n // 2), .006), "drop")  # nothing in a lamp comes through its glass, however sharply the wing turns there
    put = lambda m, mat: k.half.append(k.tag(m, mat) ^ under)
    for g in d.lamps:
        W = k.nose if g["at"] == "nose" else k.back
        c = shape(g["p"], g.get("r", .015))
        cut = W(c, g.get("reach", .5), .12)  # round a tight corner a deep cut would run through itself
        rear = g["at"] == "tail"
        if g.get("flank"):  # round the corner, where the bumper's own direction no longer reaches
            cut = cut + side(poly(g["flank"], g.get("r", .015)), .55)
        k.lit += cut
        if k.lod == FAR:
            k.flush(cut, "tail" if rear else "reflector"); continue
        deep = g.get("deep", .070 if not rear else .024)
        inside = g.get("mat", "tail" if rear else "gloss" if d.year > 2012 else "steel")  # black, since lamps are small and clear
        if k.lod == MID:
            k.flush(cut, inside)
            for mat, pts, w, *o in g.get("lines", []):
                k.flush(W(band(pts, w * 1.2, False, 0) ^ grow(c, -.003), .5, .1), mat)
            for mat, p, *o in g.get("panes", []):
                k.flush(W(shape(p) ^ grow(c, -.003), .5, .1), mat)
            for kind, u, y, r, *o in g.get("bits", []):
                k.flush(W(CS.circle(r, 14 if kind == "round" else 7).translate((u, y)) ^ grow(c, -.003), .5, .1), (o[2] if len(o) > 2 and o[2] else o[1]) if kind == "round" else "beam" if kind == "projector" else "reflector" if kind == "bowl" else "beam")
            if not rear:  # without glass over it a lamp is two dots in a hole
                k.cover(cut, "lens", -.002)
            continue
        k.sink(cut, inside, deep, inside)
        k.cover(cut, g.get("cover", "lens" if not rear else "lens"), .003)
        for kind, u, y, r, *o in g.get("bits", []):
            x, _ = W.at(u, -(o[0] if o else .030)); s = W.s
            z = s * (_deep(k.b, float(x), y, s) - (o[0] if o else .030))
            seg = 24 if k.lod == NEAR else 10
            if kind == "projector":
                put(lathe([(r * .78, 0), (r, .010), (r * 1.08, .012), (r * 1.08, -.03), (r * .78, -.03)], seg).rotate((0, -90 * s, 0)).translate((x, y, z)), "chrome")
                put(M.sphere(r * .8, seg).scale((1, 1, .55)).translate((x, y, z - s * .008)), "beam")
            elif kind == "bowl":  # an old round or square one: a deep mirror with a bulb
                t = np.linspace(0, 1, 7 if k.lod == NEAR else 4)
                prof = [(r * q, -.05 * (1 - q * q) + .012) for q in t] + [(r * q, -.05 * (1 - q * q) + .006) for q in t[::-1]]
                m = lathe(prof, seg).rotate((0, -90 * s, 0))
                if len(o) > 1:
                    m = m.scale((o[1], 1, 1))
                put(m.translate((x, y, z)), "reflector")
                put(M.sphere(r * .2, 8).translate((x, y, z - s * .012)), "beam")
            elif kind == "round":  # as buses and lorries wear them: a dish of coloured plastic in a rubber ring, with diodes behind it
                mat, lit = o[1], o[2] if len(o) > 2 else None
                put(lathe([(r * .9, -.02), (r * 1.10, -.02), (r * 1.10, .008), (r * 1.02, .012), (r * .9, .004)], seg).rotate((0, -90 * s, 0)).translate((x, y, z)), "rubber")
                put(M.sphere(r, seg).scale((1, 1, .16)).translate((x, y, z)), mat)
                if lit and k.lod == NEAR:
                    for ring, m in ((0, 1), (.36, 6), (.72, 12)):
                        for a in np.arange(m) * 2 * np.pi / m:
                            put(M.sphere(r * .10, 6).scale((1, 1, .5)).translate((x + r * ring * np.cos(a), y + r * ring * np.sin(a), z + s * r * .16 * (1 - ring * ring) ** .5)), lit)
            elif kind == "led":
                put(box(r * 2, .020, .02, .004, at=(x, y, z)), "beam")
        for mat, pts, w, *o in g.get("lines", []):
            q = band(pts, w, False, .02) ^ grow(c, -.003)
            dp = o[0] if o else .010
            a = k.tag(k.skin.solid(k.n // 2, dp), mat, True)
            z = k.tag(k.skin.solid(k.n // 2, dp + .010), "drop", True)
            k.half.append((a - z) ^ k.tag(W(q, .5, .1), mat))
        for mat, p, *o in g.get("panes", []):
            q = shape(p, .006) ^ grow(c, -.003)
            dp = o[0] if o else .010
            a = k.tag(k.skin.solid(k.n // 2, dp), mat, True)
            z = k.tag(k.skin.solid(k.n // 2, dp + .008), "drop", True)
            k.half.append((a - z) ^ k.tag(W(q, .5, .1), mat))


def handles(k: Build, d):
    """A grip that stands off the door over a dish let into it. The dish is in the car's own colour in shadow, or nobody would read it from across the
    street. A `flush` one lies level with the door, and only its outline shows."""
    L, near = .215, k.lod == NEAR
    for z, y, *o in d.handles:
        mat = o[0] if o else "paint"
        if mat == "flush":
            c = poly([(z - .105, y - .016), (z + .105, y - .012), (z + .105, y + .016), (z - .105, y + .016)], .010)
            k.sink(side(grow(c, .0035), .5), "seam", .010, coarse=True)
            if near:
                k.rim(side(c, .5), "paint", -.001, .009)
            continue
        dish = poly([(z - .075, y - .034), (z + .070, y - .034), (z + .080, y + .018), (z - .085, y + .018)], .022)
        k.sink(side(dish, .5), "seam", .016 if near else .010)
        n0, n1 = (np.array([float(k.b.flank(np.float32(y), np.float32(z + e))) for e in (-L / 2, L / 2)]))
        r = .0065 if near else 0
        b = lambda x, w, h, q: box(w, h, .022, r, (x, .004, q), 6)
        parts = [M.batch_hull([b(.027, .013, .029, -.072), b(.029, .013, .031, .066)])]
        for e in (-1, 1):
            parts.append(M.batch_hull([b(.027, .013, .029, e * .069), b(.002, .012, .024, e * (L / 2 - .011))]))
        m = M.batch_boolean(parts, mf.OpType.Add) if near else M.batch_hull([box(.012, .028, .15, at=(.028, .004, 0)), box(.010, .024, L, at=(0, .004, 0))])
        k.add(m.rotate((0, np.degrees(np.arctan2(n1 - n0, L)), 0)).translate(((n0 + n1) / 2, y, z)), mat)


def mirrors(k: Build, d):
    if not d.mirror or k.speck:
        return
    z, y, *o = d.mirror
    w, h, t = o[0] if o else (.240, .152, .112) if d.year > 2004 else (.230, .140, .105); mat = o[1] if len(o) > 1 else "paint"; reach = o[2] if len(o) > 2 else .045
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
    # half an egg, squarish round its rim, cut flat behind and lower at its outer end
    n, rings = (28, 7) if k.lod == NEAR else (12, 3)
    a = np.linspace(0, 2 * np.pi, n, endpoint=False)
    px, py = (np.sign(f(a)) * np.abs(f(a)) ** .55 for f in (np.cos, np.sin))
    pts = [np.stack([px * w / 2 * s, py * h / 2 * s * (1 - .11 * (px * s + 1)) + .012 * (px * s + 1), np.full(n, z) - .02 * (px + 1) * (z > -t / 2)], 1)
           for s, z in [(.985, -t / 2)] + [(np.cos(q) ** .62, -t / 2 + .012 + (t - .012) * np.sin(q)) for q in np.linspace(0, np.pi / 2 * .97, rings)]]
    head = M.hull_points(np.concatenate(pts))
    back = box(w - .035, h - .035, .02, 0, at=(0, 0, -t / 2))
    turn = lambda m: m.rotate((0, -7, 0)).translate((cx, y, z))
    if mat == "paint" and d.year > 2004:  # its foot is bare plastic, as most are
        cut = box(1, .2, 1, at=(0, -h * .20 - .1, 0))
        k.half.append(k.tag(turn(head ^ cut), "plastic") - k.tag(turn(back), "plastic")); head = head - cut
    k.half.append(k.tag(turn(head), mat) - k.tag(turn(back), "plastic"))
    k.half.append(k.tag(turn(box(w - .038, h - .038, .004, at=(0, 0, -t / 2 + .009))), "mirror"))
    k.add(M.batch_hull([box(.02, .05, .09, at=(x - .012, y - h * .42, z + .015)), box(.03, .02, .05, at=(x + reach + .02, y - h * .32, z + .01))]), "plastic")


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
                if d.year < (1970 if x else 1992) or float(k.b(np.float32(abs(hx)), np.float32(top + .10), np.float32(zz - .06))) > -.03:  # none in those years, or it would come through the back window
                    continue
                k.add(box(.25, .17, .09, .04 if near else 0, (hx, top, zz), seg), "seat", not x)
    if d.dash:
        z, y, w = d.dash  # rear edge of its top, height, half width
        L = min(.55, k.b.zf - .28 - z)
        prof = [(z + L, y - .05), (z + .02, y), (z - .06, y - .06), (z - .02, y - .30), (z + L, y - .30)]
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


def built(d, skin, lod, wraps):
    """One level of it, cut and dressed."""
    k = Build(d.body, skin, min(lod, FAR) if lod == SPECK else lod, (d.tris[0] * 2 // 5, *d.tris[1:]) if lod == SPECK else d.tris, d.most)
    k.speck = lod == SPECK
    k.nose, k.back = wraps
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
    return k


def dress(d, name):
    b = d.body
    skin = Skin(b, d.grid)
    levels, wraps = [], (Wrap(b, d.nose_y, True), Wrap(b, d.tail_y, False))
    for lod in (NEAR, MID, FAR, SPECK):
        k = built(d, skin, lod, wraps)
        levels += V.finish(k, 160, seen_wheels(b, d), built(NS(**{**d.__dict__, **d.right, "extras": None}), skin, lod, wraps) if d.right else k if d.shift else None, d.shift)
    lamp = lambda W, u, y: [round(float(W.at(u)[0]), 3), round(y, 3), round(float(W.at(u)[1]), 3)]
    plate = lambda W, y, out=0: [(p := _plate(b, y, W.s))[0], round(p[1] + out * W.s, 3), 0 if out else p[2]]
    info = dict(kind=d.kind, year=d.year, zf=b.zf, zr=b.zr, half=round(b.w0 + b.flare[0], 3), high=round(d.high, 3), axles=list(b.axles), wheelR=b.wheel[0], wheelW=b.wheel[1], wheelX=d.wheelX, wheels=d.wheels,
                head=lamp(k.nose, *d.head), tail=lamp(k.back, *d.taillight), plates=[d.plate_nose or plate(k.nose, d.plates[0]), d.plate_tail or plate(k.back, d.plates[1], d.plate_out)], seat=[round(float(v), 3) for v in (d.driver or (0, 0, 0))], roof=d.sign, floor=round(float(b.sill(np.zeros(1))[0]), 3), share=d.share)
    if d.till:
        info["till"] = d.till
    if d.where:
        info["where"] = d.where
    if getattr(d, "zr_all", None):  # there is more of it behind the body
        x, y, z = d.tail_at
        info.update(zr=d.zr_all, tail=[x, y, z], plates=[info["plates"][0], [.70, z - .03, 0]], half=1.2 if d.kind == "box_truck" else 1.27)
    if getattr(d, "route", None):
        info["route"] = d.route
    if getattr(d, "route_back", None):
        info["routeBack"] = d.route_back
    if getattr(d, "cab", False):
        info["cab"] = True
    if getattr(d, "three", False):
        info["three"] = True
    if d.rolls:
        info["rolls"] = [[round(x + d.shift, 3), z] for x, z in d.rolls]
    info.update(d.more)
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
    for x, z in d.rolls or [(d.wheelX, z) for z in b.axles]:
        for s in (1,) if d.rolls else (-1, 1):
            m = M.cylinder(b.wheel[1], b.wheel[0], b.wheel[0], 20).rotate((0, 90, 0)).translate((x if x < 0 else x - b.wheel[1], b.wheel[0], z)).to_mesh()
            t = np.asarray(m.vert_properties)[:, :3][np.asarray(m.tri_verts)] * [s, 1, 1]
            out.append(t)
    return np.concatenate(out)


def design(**k):
    d = NS(plate_out=0, cab_back=-.5, plate_nose=None, plate_tail=None, till=None, right=None, shift=0, rolls=None, more={}, most=.2, kind="sedan", year=2018, where=None, share=1, grid=.011, tris=(420, 1500, 3400), first=None, band=[], panes=[], screens=[], gaps=[], patches=[], grilles=[], lamps=[], handles=[], mirror=None, seats=[], dash=None, wheel=None, inner_mirror=None, extras=None,
           modern=True, trimmed=None, belt_y=.8, wall=.3, nose_y=.5, tail_y=.6, plates=(.42, .7), sign=None, driver=None, wheels=["w_five"], high=1.45, liner=1.15)
    d.__dict__.update(k)
    return d


def emblem(k, y, r, form="disc", rear=False, mat="chrome"):
    """A maker's badge that is no maker's: a plain disc, two dashes, a square or a hexagon where one looks for one."""
    if k.lod != NEAR:
        return []
    s, b = -1 if rear else 1, k.b
    z0, z1 = (_deep(b, 0, y + e * r * .5, s) for e in (-1, 1))
    lean, z = np.degrees(np.arctan2(z0 - z1, r)), max(_deep(b, 0, y, s), (z0 + z1) / 2)
    if form == "ring":  # a square with round corners
        out = poly([(-r * .85, -r * .85), (r * .85, -r * .85), (r * .85, r * .85), (-r * .85, r * .85)], r * .45); parts = [(out - out.offset(-r * .24, RND, quality=20), .007)]
    elif form == "bar":  # two dashes
        parts = [(CS.square((r * 1.9, r * .30), True).translate((0, e * r * .30)), .006) for e in (-1, 1)]
    elif form == "hex":
        out = poly([(np.cos(t) * r, np.sin(t) * r * .9) for t in np.arange(6) * np.pi / 3], .003); parts = [(out - out.offset(-r * .24, RND, quality=12), .007)]
    else:
        # dark enamel in a bright ring with a bar across: a whole disc of chrome mirrors the sky, and shines like a lamp
        inner = CS.circle(r * .8, 20)
        parts = [(inner, .003, "gloss"), (CS.circle(r, 24) - inner, .007), (CS.square((r * 1.7, r * .26), True) ^ inner, .005)]
    return [(c.extrude(h + .012).translate((0, 0, -.012)).rotate((-lean, 0, 0)).rotate((0, 180 if rear else 0, 0)).translate((0, y, s * z)), m[0] if m else mat, True, NEAR) for c, h, *m in parts]


STROKES = dict(E="lbmt", F="lmt", H="lrm", I="l", L="lb", T="ct", U="lrb", N="lrt", O="lrtb", C="ltb")


def word(k, text, x, y, h=.026, mat="chrome"):
    """A name in raised letters on the tail, read from behind: x is where it starts, to the left as one reads."""
    if k.lod != NEAR:
        return []
    out, w, t = [], h * .62, h * .17
    for c in text:
        bars = dict(l=(t / 2, 0, t, h), r=(w - t / 2, 0, t, h), c=(w / 2, 0, t, h), b=(w / 2, -h / 2 + t / 2, w, t), m=(w / 2, 0, w * .9, t), t=(w / 2, h / 2 - t / 2, w, t))
        for q in STROKES.get(c, ""):
            u, v, a, b = bars[q]
            out.append((box(a, b, .012, at=(x - u, y + v, -_deep(k.b, abs(x - u), y + v, -1) - .0005)), mat, True, NEAR))
        x -= t * 2.4 if c == "I" else w + h * .26
    return out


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
            pts.append((x, lo + .008, z))
        out.append((tube(pts, .005, 5), "plastic", True, NEAR))
    return out
