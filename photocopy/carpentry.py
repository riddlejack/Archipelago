"""What the ways of building of a region add to a plain house: posts and decks over the water, boards down the corners,
timbers that show, a floor that stands out over the street, porches, thatch and the caps of ridges.

Which house has which is in its family (facades.py, vernacular.py); where it can stand is worked out here. All of it is
real geometry on near houses only.
"""

from __future__ import annotations

import math

import numpy as np
import shapely
from . import nd as ndimage

from . import roofs


def bar(M, a, b, wide, n, kind):
    """A flat strip between two points in space, facing n: a brace, a beam in a wall."""
    a, b, n = np.asarray(a, float), np.asarray(b, float), np.asarray(n, float)
    way = b - a
    l = np.linalg.norm(way)
    if l < .05:
        return
    side = np.cross(n, way / l) * wide / 2
    M.face([tuple(v) for v in (a - side, b - side, b + side, a + side)], tuple(n), kind)


# --------------------------------------------------------------------------------------------------------- posts and decks

def shoreline(w, ring=0):
    """A function of x and z: metres to the nearest water, and how high that water stands."""
    wet, levels = (w.data.get("wet") or {}).get(ring), w.data.get("water_level") or []
    if wet is None or len(levels) <= ring or levels[ring] is None or not np.any(wet):
        return None
    g = w.grids[ring]
    far, (i, j) = ndimage.distance_transform_edt(~np.asarray(wet, bool), return_indices=True)
    level = np.asarray(levels[ring])[i, j]

    def at(x, z):
        r, c = (np.clip(np.round(v).astype(int), 0, g.n - 1) for v in g.rc(x, z))
        return far[r, c] * g.cell, level[r, c]
    return at


def dry(w, poly, floor, shores: dict) -> float:
    """The floor of a house at the water's edge: nobody builds one that a high tide comes into, whatever a coarse survey makes of the shore (Reine). `shores` is kept between calls."""
    ring = next((r for r, g in enumerate(w.grids[:3]) if all(g.contains(x, z, 2) for x, z in (poly.bounds[:2], poly.bounds[2:]))), None)
    if ring is None:
        return floor
    if ring not in shores:
        shores[ring] = shoreline(w, ring)
    if shores[ring] is None:
        return floor
    r = np.asarray(poly.exterior.coords)[:, :2]
    far, level = shores[ring](r[:, 0], r[:, 1])
    k = int(far.argmin())
    return max(floor, float(level[k]) + .8) if far[k] < max(3, 1.5 * w.grids[ring].cell) and floor > level[k] - 4 else floor


def _along(p, q, step):
    n = max(1, round(math.hypot(*(q - p)) / step))
    return [p + (q - p) * t for t in np.linspace(0, 1, n + 1)]


def afloat(w, poly, f, base, mean, ground, shore, others, rng):
    """The floor of a house that stands on posts, the lines of posts under it and its deck; None for one on the ground.
    `ground` is the height at each corner, `others` finds the houses near it."""
    r = np.asarray(poly.exterior.coords)[:-1, :2]
    top = float(np.max(ground))
    far, level = shore(r[:, 0], r[:, 1]) if shore else (np.full(len(r), 1e9), np.zeros(len(r)))
    wet = float(far.min()) < 5
    if f.legs:
        floor = max(mean + f.legs, float(level[far.argmin()]) + 1.6 if wet else -1e9)
    elif f.shore and rng.random() < f.shore and (wet and base < float(level[far.argmin()]) + 1.6 or top - base > 1.1 and float(far.min()) < 60):
        floor = max(float(np.quantile(ground, .8)) + .2, float(level[far.argmin()]) + 1.75 if wet else -1e9)
    else:
        return None
    inner = poly.buffer(-.18, join_style="mitre")
    inner = inner if inner.geom_type == "Polygon" and not inner.is_empty else poly
    q = np.asarray(inner.exterior.coords)[:, :2]
    lines = [_along(a, b, 2.3) for a, b in zip(q, q[1:]) if math.hypot(*(b - a)) > .8]
    ang, long, short = roofs.principal(poly)
    if short > 4.5:  # a row down the middle
        d, c = np.array([math.cos(ang), math.sin(ang)]), np.array(poly.centroid.coords[0])
        lines.append([v for v in _along(c - d * long * .45, c + d * long * .45, 2.6) if shapely.contains_xy(poly, *v)])
    deck, rail = None, []
    if not f.legs:  # on the side where the ground is lowest
        best, ccw = None, shapely.is_ccw(poly.exterior)
        for a, b, ga, gb in zip(r, np.roll(r, -1, 0), ground, np.roll(ground, -1)):
            L = math.hypot(*(b - a))
            if L > 3 and (best is None or (ga + gb) / 2 - .06 * L < best[0]):
                best = ((ga + gb) / 2 - .06 * L, a, b, L)
        if best and rng.random() < .85:
            _, a, b, L = best
            d = (b - a) / L
            n = np.array([d[1], -d[0]]) if ccw else np.array([-d[1], d[0]])
            wide = rng.uniform(1.5, 2.6)
            A, B = a + n * wide, b + n * wide
            strip = shapely.Polygon([a, b, B, A])
            if not any(o.distance(strip) < .5 for o in others if not o.equals(poly)):
                deck = strip
                lines += [_along(A - n * .15, B - n * .15, 2.3)]
                rail = [(a, A), (A, B), (B, b)]
    out = []
    for l in lines:
        if len(l):
            v = np.array(l)
            out.append(np.column_stack([v, w.height(v[:, 0], v[:, 1])]))
    return floor, out, deck, rail


def posts(M, j, wood, rail):
    """Posts with crossed braces, the underside, and the deck with its boards and rail. `rail` is what the rail is made of."""
    floor, under = j.floor, j.floor - .32
    done = set()
    for line in j.posts:
        for k, (x, z, y) in enumerate(line):
            key = (round(x * 2), round(z * 2))
            if key not in done and under - y > .05:
                done.add(key)
                q = [(x + a * .1, z + b * .1) for a, b in ((-1, -1), (-1, 1), (1, 1), (1, -1))]
                for s in range(4):
                    M.upright(q[s], q[(s + 1) % 4], y - .5, under, under, wood)
            if k and under - max(y, line[k - 1][2]) > 1.1:
                a, b = line[k - 1], line[k]
                d = (b - a)[:2] / max(math.hypot(*(b - a)[:2]), 1e-6)
                n = (-d[1], 0, d[0])
                hi, la, lb = under - .1, max(a[2] + .2, under - 2.6), max(b[2] + .2, under - 2.6)
                bar(M, (a[0], hi, a[1]), (b[0], lb, b[1]), .13, n, wood)
                if k % 2:
                    bar(M, (a[0], la, a[1]), (b[0], hi, b[1]), .13, n, wood)
    ring = [tuple(v) for v in np.asarray(j.poly.exterior.coords)[:-1, :2]]
    M.level(ring, under, wood, up=False)
    if j.deck is None:
        return
    ring = [tuple(v) for v in np.asarray(j.deck.exterior.coords)[:-1, :2]]
    M.level(ring, floor - .05, wood)
    M.level(ring, floor - .12, wood, up=False)
    for a, b in j.rail:
        a, b = np.asarray(a), np.asarray(b)
        L = math.hypot(*(b - a))
        d = (b - a) / L
        out = np.array([-d[1], d[0]])
        if shapely.contains_xy(j.deck, *((a + b) / 2 + out * .2)):
            a, b, d, out = b, a, -d, -out
        M.ledge(a, b, floor - .27, floor - .05, .03, back=.05, kind=wood)
        for v in _along(a + d * .06, b - d * .06, 1.7):
            M.box(v - out * .06, d, (.045, .045), floor - .05, floor + 1.0, rail)
        for y in (.25, .55, .86):
            M.ledge(a, b, floor + y, floor + y + .13, .02, back=.01, kind=rail)
        M.ledge(a, b, floor + 1.0, floor + 1.045, .05, back=.1, kind=rail)


# --------------------------------------------------------------------------------------------------------- walls

def corners(M, ring, walls, wide, kind):
    """Boards down the outer corners. `walls` has for every edge its foot and the roof's height at both ends, or None."""
    n = len(ring)
    for i in range(n):
        a, b = walls[i - 1], walls[i]
        if a is None or b is None:
            continue
        o, c, e = ring[i - 1], ring[i], ring[(i + 1) % n]
        u, v = c - o, e - c
        lu, lv = math.hypot(*u), math.hypot(*v)
        if lu < .5 or lv < .5 or abs(u[0] * v[1] - u[1] * v[0]) / (lu * lv) < .4:
            continue
        if (u[0] * -v[1] + u[1] * v[0]) < 0:  # turns inward: nothing is nailed there
            continue
        u, v = u / lu, v / lv
        M.ledge(c - u * wide, c + u * .03, a[0], a[2] - .05, .03, kind=kind)
        M.ledge(c - v * .03, c + v * wide, b[0], b[1] - .05, .03, kind=kind)


def timbers(M, p, d, L, g, n, f, top, kind, seed, low):
    """The frame of a half-timbered wall: posts beside the windows, sills, heads and braces. `top` is the roof's height along it."""
    nrm = (-d[1], 0.0, d[0])
    at = lambda u, y: (p[0] + d[0] * u + nrm[0] * .02, y, p[1] + d[1] * u + nrm[2] * .02)
    roof = min(top(0), top(L))
    start = g.first if g.floors and low else g.ground + .35
    levels = [g.first + k * g.storey for k in range(g.floors)] if g.floors else []
    if not low:
        levels = [g.ground + .35] + levels
    if not levels or L < 1.6:
        return
    levels.append(min(roof - .1, g.top))
    r = np.random.default_rng(seed)
    n = max(n, 1)
    bw, half = L / n, f.ww * .53 + .09
    jambs = sorted({.1, L - .1, *(round((i + .5) * bw + s * half, 2) for i in range(n) for s in (-1, 1) if half * 2 < bw)})
    for y in levels:
        bar(M, at(0, y), at(L, y), .2, nrm, kind)
    for k, (y0, y1) in enumerate(zip(levels, levels[1:])):
        if y1 - y0 < .8:
            continue
        for u in jambs:
            bar(M, at(u, y0), at(u, y1), .15, nrm, kind)
        sill = (levels[k] if levels[k] != g.ground + .35 else g.ground) + f.sill - .08
        for a, b in zip(jambs, jambs[1:]):
            glass = any(abs((a + b) / 2 - (i + .5) * bw) < .05 for i in range(n)) and half * 2 < bw
            if glass:
                bar(M, at(a, sill), at(b, sill), .13, nrm, kind)
                if y1 - (sill + .08 + f.wh) > .25:
                    bar(M, at(a, sill + .16 + f.wh), at(b, sill + .16 + f.wh), .13, nrm, kind)
            elif b - a > .5:
                bar(M, at(a, sill), at(b, sill), .12, nrm, kind)
                if b - a > .7 and r.random() < .75:
                    s = (a < L / 2) != (r.random() < .1)
                    bar(M, at(a if s else b, y0 + .1), at(b if s else a, y1 - .1), .14, nrm, kind)
    peak = max(top(u) for u in np.linspace(0, L, 21))
    if peak - roof > 1.5:  # the gable
        y = levels[-1]
        for u in np.arange(L / 2 % 1.15, L, 1.15):
            if top(u) - y > .5:
                bar(M, at(u, y), at(u, top(u) - .15), .14, nrm, kind)
        while (y := y + 1.7) < peak - .7:
            us = [u for u in np.linspace(0, L, 60) if top(u) > y + .1]
            bar(M, at(us[0], y), at(us[-1], y), .15, nrm, kind)


def porch(M, p, d, L, g, f, door, n, room, foot, rng, slope, wood, trim):
    """A roof on posts along the front, or over the door only."""
    if L < 2.6 or room < 1.3:
        return
    nx, nz = -d[1], d[0]
    whole = rng.random() < f.full
    deep = min(room - .3, 2.1 if whole else 1.4)
    u0, u1 = (.05, L - .05) if whole else (0, 0)
    if not whole:
        c = (max(door, 0) + .5) * L / max(n, 1)
        u0, u1 = max(.05, c - 1.1), min(L - .05, c + 1.1)
    at = lambda u, o: (p[0] + d[0] * u + nx * o, p[1] + d[1] * u + nz * o)
    high = min(g.first + .1 if g.floors else g.top - .05, g.ground + 3.6)
    fall = .3 if whole else .55
    low = high - deep * fall
    if low - g.ground < 1.95:
        low = g.ground + 1.95
        fall = (high - low) / deep
    y = g.ground
    q = [at(u0, 0), at(u1, 0), at(u1, deep), at(u0, deep)]
    for a, b in ((q[3], q[2]), (q[0], q[3]), (q[2], q[1])):
        M.upright(a, b, foot, y + .1, y + .1, wood)
    M.level(q, y + .1, wood)
    k = max(1, round((u1 - u0) / 2.5))
    for u in np.linspace(u0 + .1, u1 - .1, k + 1):
        M.box(at(u, deep - .12), d, (.065, .065), y + .1, low - .05, trim)
    M.box(at((u0 + u1) / 2, deep - .12), d, ((u1 - u0) / 2, .06), low - .22, low - .02, trim, under=True)
    if whole and y - foot > .9 or whole and rng.random() < .5:  # a rail, open where the steps come up
        gap = (max(door, 0) + .5) * L / max(n, 1)
        for a, b in ((u0 + .1, gap - .7), (gap + .7, u1 - .1)):
            if b - a > .5:
                for h in (.3, .95):
                    M.box(at((a + b) / 2, deep - .12), d, ((b - a) / 2, .035), y + h, y + h + .07, trim, under=True)
                for u in np.arange(a + .15, b, .16):
                    c = at(u, deep - .12)
                    bar(M, (c[0], y + .35, c[1]), (c[0], y + .97, c[1]), .035, (nx, 0, nz), trim)
    # the roof, and what is seen of it from under
    a, b = -fall * nx, -fall * nz
    plane = (a, b, high - a * p[0] - b * p[1])
    e = .22
    r = [at(u0 - e, 0), at(u1 + e, 0), at(u1 + e, deep + e), at(u0 - e, deep + e)]
    h = lambda v: plane[0] * v[0] + plane[1] * v[1] + plane[2]
    for t in ((r[0], r[1], r[2]), (r[0], r[2], r[3])):
        slope(M, np.array(t), plane)
    v = [(c[0], h(c) - .1, c[1]) for c in r]
    M.face(v, (0.0, -1.0, 0.0), trim)
    for a, b in ((r[3], r[2]), (r[0], r[3]), (r[2], r[1])):
        M.upright(a, b, h(a) - .1, h(a) + .01, h(b) + .01, trim, y0b=h(b) - .1)


def skirt(M, p, d, L, high, deep, slope, trim):
    """A small roof over the ground floor, all along the front, as on houses in Japan."""
    if L < 2 or deep < .4:
        return
    nx, nz, fall = -d[1], d[0], .38
    a, b = -fall * nx, -fall * nz
    plane = (a, b, high + .3 - a * p[0] - b * p[1])
    at = lambda u, o: (p[0] + d[0] * u + nx * o, p[1] + d[1] * u + nz * o)
    r = [at(0, 0), at(L, 0), at(L, deep), at(0, deep)]
    h = lambda v: plane[0] * v[0] + plane[1] * v[1] + plane[2]
    for t in ((r[0], r[1], r[2]), (r[0], r[2], r[3])):
        slope(M, np.array(t), plane)
    M.face([(c[0], h(c) - .08, c[1]) for c in r], (0.0, -1.0, 0.0), trim)
    for a, b in ((r[3], r[2]), (r[0], r[3]), (r[2], r[1])):
        M.upright(a, b, h(a) - .08, h(a) + .01, h(b) + .01, trim, y0b=h(b) - .08)


def galleries(M, p, d, L, g, deep, iron, trim):
    """A balcony as wide as the house on every floor, one over another between two columns, with a slab over the last."""
    if L < 2.5 or deep < .7 or not g.floors:
        return
    nx, nz = -d[1], d[0]
    at = lambda u, o: (p[0] + d[0] * u + nx * o, p[1] + d[1] * u + nz * o)
    ys = [g.first + k * g.storey for k in range(g.floors)]
    for y in (*ys, g.top - .08):
        M.box(at(L / 2, deep / 2), d, (L / 2 - .03, deep / 2), y - .17, y, trim, under=True)
    for u in (.16, L - .16) if L < 6.5 else (.16, L / 2, L - .16):
        M.box(at(u, deep - .14), d, (.1, .1), ys[0], g.top - .2, trim)
        for y in (*ys[1:], g.top - .08):
            M.box(at(u, deep - .14), d, (.16, .16), y - .36, y - .16, trim, under=True)
    for y in ys:
        for a, b in ((at(.03, deep - .05), at(L - .03, deep - .05)), (at(.05, 0), at(.05, deep - .05)), (at(L - .05, 0), at(L - .05, deep - .05))):
            long = math.dist(a, b)
            t = ((b[0] - a[0]) / long, (b[1] - a[1]) / long)
            M.box(((a[0] + b[0]) / 2, (a[1] + b[1]) / 2), t, (long / 2, .025), y + .92, y + .98, iron, under=True)
            for v in np.arange(.12, long, .2):  # a flat bar each: they are many
                c = (a[0] + t[0] * v, a[1] + t[1] * v)
                M.upright((c[0] - t[0] * .012, c[1] - t[1] * .012), (c[0] + t[0] * .012, c[1] + t[1] * .012), y, y + .93, y + .93, iron)


def flight(M, p, d, L, g, n, door, room, foot, kinds) -> bool:
    """Steps up to a front door on the floor above the garage, with a landing, a hood and rails. `kinds`: what the walls, the
    trim, the door, the glass and the treads are made of. False where there is no room between the wall and the pavement."""
    wall, trim, leaf, glass, tread = kinds
    rise, bw = g.first - g.ground, L / n
    steps = max(3, round(rise / .195))
    run, land = steps * .255, 1.1
    if room < run + land + 1.6 or bw < 1.5 or rise > 3.7:
        return False
    nx, nz = -d[1], d[0]
    u, w = min(max((door + .5) * bw, .8), L - .8), .62
    at = lambda s, o: (p[0] + d[0] * s + nx * o, p[1] + d[1] * s + nz * o)
    top = g.first + .02
    # the case of the door hides the window drawn behind it
    M.box(at(u, .06), d, (.74, .1), top, top + 2.78, trim, under=True)
    M.box(at(u, .1), d, (.47, .08), top, top + 2.08, leaf)
    M.box(at(u, .12), d, (.27, .07), top + 1.05, top + 1.85, glass)
    M.box(at(u, .1), d, (.47, .08), top + 2.18, top + 2.52, glass)
    M.box(at(u, land / 2), d, (w + .1, land / 2), foot, top, wall, top=tread)
    hood = min(top + 2.95, g.first + g.storey - .15)
    M.box(at(u, land / 2), d, (w + .2, land / 2 + .1), hood - .24, hood, trim, under=True)
    M.box(at(u, land / 2), d, (w + .28, land / 2 + .18), hood, hood + .09, trim, under=True)
    for s in (-1, 1):
        M.box(at(u + s * w, land - .08), d, (.06, .06), top, hood - .24, trim)
    for k in range(steps):
        y = top - (k + 1) * rise / steps
        a = land + k * .255
        M.box(at(u, a + .1275), d, (w, .1275), foot, y, wall, top=tread)
        M.box(at(u, a + .15), d, (w + .02, .14), y - .04, y + .005, trim, top=tread, under=True)
    n3 = (d[0], 0, d[1])
    for s in (-1, 1):
        e = u + s * (w - .04)
        a, b = at(e, land), at(e, land + run)
        for h, wide in ((.92, .075), (.12, .05)):
            bar(M, (a[0], top + h, a[1]), (b[0], g.ground + h, b[1]), wide, n3, trim)
        c, f = at(e - .035, land), at(e - .035, land + run)
        hi = [(c[0], top + .955, c[1]), (f[0], g.ground + .955, f[1]), (f[0] + d[0] * .07, g.ground + .955, f[1] + d[1] * .07), (c[0] + d[0] * .07, top + .955, c[1] + d[1] * .07)]
        M.face(hi, (0.0, 1.0, 0.0), trim)
        for o in np.arange(.13, run, .13):
            q, y = at(e, land + o), top - rise * o / run
            bar(M, (q[0], y + .1, q[1]), (q[0], y + .92, q[1]), .035, n3, trim)
        M.box(b, d, (.075, .075), foot, g.ground + 1.12, trim)
        for o in np.arange(.1, land - .15, .13):
            q = at(e, o)
            bar(M, (q[0], top, q[1]), (q[0], top + .92, q[1]), .035, n3, trim)
        M.box(at(e, land / 2), d, (.035, land / 2), top + .9, top + .96, trim, under=True)
    return True


# --------------------------------------------------------------------------------------------------------- roofs

def ridge(M, b, kind, wide=.16, high=.05):
    """The cap along the top of a pitched roof: a row of half-round tiles, a strip of tin, or the thick roll of a thatch."""
    if b.kind not in (roofs.GABLE, roofs.HIP) or len(b.planes) < 2:
        return
    parts = roofs.facets(b.poly, b.planes)
    one = shapely.union_all([g for g, q in parts if q is b.planes[0]])
    two = shapely.union_all([g for g, q in parts if q is b.planes[1]])
    if one.is_empty or two.is_empty:
        return
    line = one.buffer(.02).intersection(two.buffer(.02))
    if line.is_empty:
        return
    r = np.asarray(line.minimum_rotated_rectangle.exterior.coords) if line.geom_type == "Polygon" else np.zeros((0, 2))
    if len(r) < 5:
        return
    e = np.hypot(*(r[1:] - r[:-1]).T)
    s, t = ((r[0] + r[3]) / 2, (r[1] + r[2]) / 2) if e[0] > e[1] else ((r[0] + r[1]) / 2, (r[2] + r[3]) / 2)
    L = math.hypot(*(t - s))
    if L < .6:
        return
    d = (t - s) / L
    n = np.array([-d[1], d[0]])
    ys, yt = (float(b.top(*(q + d * by))) for q, by in ((s, .05), (t, -.05)))  # (two slopes that are not alike meet on a line that climbs: a level cap stood out of Annecy's roofs like a beam)
    if abs(float(b.top(*((s + t) / 2))) - (ys + yt) / 2) > .12:
        return
    downs = [(ys + yt) / 2 - float(b.top(*((s + t) / 2 + n * side * wide))) for side in (1, -1)]
    if min(downs) < -.02:  # a valley
        return
    for side, down in zip((1, -1), downs):
        (u, yu), (v, yv) = ((s, ys), (t, yt)) if side > 0 else ((t, yt), (s, ys))
        o = n * side * wide
        A, B, C, D = (u[0], yu + high, u[1]), (v[0], yv + high, v[1]), (v[0] + o[0], yv - down + high, v[1] + o[1]), (u[0] + o[0], yu - down + high, u[1] + o[1])
        l = math.hypot(down, wide)
        M.face([D, C, B, A], (n[0] * side * down / l, wide / l, n[1] * side * down / l), kind, [(80, 80), (80 + L, 80), (80 + L, 80 - l), (80, 80 - l)])
        M.upright((D[0], D[2]), (C[0], C[2]), D[1] - high, D[1], C[1], kind, y0b=C[1] - high)
