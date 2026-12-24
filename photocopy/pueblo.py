"""The mission churches of New Mexico, and all that was built after them: thick walls of mud brick that lean in as they rise and are rounded off at the top by
the hands that plaster them, a flat roof on round logs, hardly a window, and at the front a pair of blunt towers with a balcony between, or one that goes up in
steps, or a wall raised over the roof with a bell in it."""
import math

import numpy as np
import shapely

from . import ornament as o
from . import roofs
from .buildings import BLANK, FRONT, LEVEL, TIMBER, TRIM


def here(cc: str, lat: float, lon: float) -> bool:
    """Whether a church there is likely one of them."""
    return cc == "US" and 31.3 < lat < 37.4 and -109.1 < lon < -103.6


def _walk(ring):
    """The outline, closed, starting in the middle of its longest side, so that every corner is turned."""
    p = [tuple(map(float, q)) for q in ring]
    L = [math.dist(p[i], p[(i + 1) % len(p)]) for i in range(len(p))]
    i = int(np.argmax(L))
    m = ((p[i][0] + p[(i + 1) % len(p)][0]) / 2, (p[i][1] + p[(i + 1) % len(p)][1]) / 2)
    return [m, *p[i + 1:], *p[:i + 1], m]


def mud(M, ring, foot, ground, top, lean=.30, soft=.22, parapet=.7, thick=.55, near=True):
    """Mud walls round an outline, up to a soft edge, and the roof they hide."""
    H, w = top - ground, _walk(ring)
    line = [(lean * .55, foot), (lean * .5, ground + min(.3, H * .1)), (lean * .2, ground + H * .45), (0, max(top - soft * 2.2, ground + H * .5))]
    line += [(-soft * .12, max(top - soft, ground + H * .6)), (-soft * .45, max(top - soft * .3, ground + H * .8)), (-soft * 1.1, top), (-thick + soft, top - .02), (-thick - .03, top - soft * .7)] if near else [(-soft * .5, top), (-thick, top)]
    o.rolled(M, w, [*line, (-thick - .06, top - parapet - .05)], BLANK, crease=1.3)
    q = shapely.Polygon(ring).buffer(-thick - .04, join_style="mitre")
    for g in getattr(q, "geoms", [q]):
        if g.area > .1:
            M.level(np.asarray(g.exterior.coords)[:-1], top - parapet, LEVEL)


def logs(M, a, d, L, y, every=.95, out=.42, r=.105):
    """The ends of the roof's beams, through the wall in a row."""
    n = max(int((L - 1.2) / every), 0)
    for i in range(n + 1 if n else 0):
        jog = .06 * math.sin(i * 7.3)
        u, q, e = L / 2 + (i - n / 2) * every, o.at(a, d, 0, 0), o.out(d)
        c = (q[0] + d[0] * u, q[1] + d[1] * u)
        t = np.arange(9) * o.TAU / 8
        side = np.array([[(c[0] + d[0] * math.cos(k) * r + e[0] * z, y + jog * .5 + math.sin(k) * r, c[1] + d[1] * math.cos(k) * r + e[1] * z) for z in (-.1, out + jog)] for k in t])
        way = np.array([[(d[0] * math.cos(k), math.sin(k), d[1] * math.cos(k))] * 2 for k in t])
        o.sheet(M, side, way, TIMBER)
        M.face([tuple(side[k, 1]) for k in range(8)], (e[0], 0, e[1]), TIMBER)


def lintel(M, a, d, u, w, y, h=.24, proud=.10):
    M.box(o.at(a, d, u, proud / 2), d, (w / 2, proud / 2 + .02), y, y + h, TIMBER, under=True)


def window(M, a, d, u, w, y, h, off=0.0):
    o.opening(M, a, d, u, w, y, y + h, 0, frame=0, sill=False, o=off)
    lintel(M, o.at(a, d, 0, off), d, u, w + .5, y + h, .2, .07)
    M.box(o.at(a, d, u, off + .05), d, (w / 2 + .05, .09), y - .09, y, BLANK)


def bells(M, c, d, half, y, h, near):
    """Four stout piers and a slab, open to all sides, a bell in the middle and a cross on top. Where it ends."""
    p = half * .36
    for s in (-1, 1):
        for t in (-1, 1):
            q = (c[0] + d[0] * s * (half - p) - d[1] * t * (half - p), c[1] + d[1] * s * (half - p) + d[0] * t * (half - p))
            M.box(q, d, (p, p), y - .1, y + h * .72, BLANK)
    M.box(c, d, (half * 1.02, half * 1.02), y + h * .72, y + h * .80, TIMBER, under=True)
    mud(M, o.square(c, d, half), y + h * .80, y + h * .80, y + h * 1.06, lean=.04, soft=.14, parapet=.1, thick=min(half * .5, .4), near=near)
    if near:
        r = half * .42
        o.lathe(M, c, [(r, y + h * .24), (r * .86, y + h * .30), (r * .62, y + h * .46), (r * .4, y + h * .58), (0, y + h * .64)], 12, o.IRON)
        M.box(c, d, (half - p, .06), y + h * .62, y + h * .70, TIMBER)
    return y + h * 1.06


def rood(M, c, y, h, d):
    """A plain wooden cross painted white."""
    t = max(h * .045, .05)
    M.box(c, d, (t, t), y - .2, y + h, TRIM)
    M.box(c, d, (h * .3, t), y + h * .62, y + h * .62 + 2 * t, TRIM, under=True)


def raise_mission(j, M, look, rng):
    ring = roofs.rings(j.poly)[0]
    p = np.asarray(ring, float)
    n = len(p)
    d = np.roll(p, -1, 0) - p
    L = np.hypot(*d.T)
    d = d / np.maximum(L, 1e-6)[:, None]
    ang, long, wide = roofs.principal(j.poly)
    axis = (math.cos(ang), math.sin(ang))
    side = np.column_stack([-d[:, 1], d[:, 0]]) @ np.array(axis)  # 1 where a wall looks along the nave
    street = np.array([j.edges[k][0] == FRONT for k in range(n)], bool) if j.edges is not None and len(j.edges) == n else np.ones(n, bool)
    score = [float((L * (side * s > .9) * (1 + 2 * street)).sum()) for s in (1, -1)]
    s = 1 if score[0] >= score[1] else -1
    reach = (p + d * L[:, None] / 2) @ np.array(axis) * s
    ends = [k for k in range(n) if side[k] * s > .9 and L[k] > 2.5]
    k = max(ends, key=lambda k: L[k] + 1.5 * (reach[k] - max(reach[e] for e in ends))) if ends else int(np.argmax(L * (1 + street)))
    a, way, w = tuple(p[k]), tuple(d[k]), float(L[k])
    area, g, near = j.poly.area, j.ground, bool(j.near)
    seen = j.laser is not None and len(j.laser[2]) >= 10
    H = float(np.percentile(j.laser[2], 65)) - g + .5 if seen else min(.62 * w + 1.6, 9.0) if not j.tags.get("height") else j.height * .72
    H = float(np.clip(H, 3.6, 11.5))
    crest = float(j.laser[2].max()) - g if seen else 0.0
    mud(M, ring, j.base - .4, g, g + H, near=near)
    if near:
        for i in range(n):
            if i != k and L[i] > 5:
                logs(M, tuple(p[i]), tuple(d[i]), float(L[i]), g + H - 1.0)
                if L[i] > 9:
                    m = max(int(L[i] / 6.5), 1)
                    for q in range(m):
                        window(M, tuple(p[i]), tuple(d[i]), L[i] * (q + .5) / m, .95, g + H * .46, min(H * .24, 1.6), .13)
    e, kind = o.out(way), look.tower or "wall"
    door_h = float(np.clip(H * .42, 2.3, 3.4))
    door_w = float(np.clip(w * .2, 1.4, 2.3))
    y = g + .18
    if kind == "twin" and w > 6.5:
        t = float(np.clip(w * .235, 1.7, 3.6))
        up = max(H + t * .34, min(crest - t * 1.1, H + 4))
        for u in (t / 2 - .1, w - t / 2 + .1):
            c = o.at(a, way, u, .35)
            mud(M, o.square(c, way, t / 2, t / 2 + .5), j.base - .4, g, g + up, lean=.42, soft=.3, parapet=.3, thick=.5, near=near)
            top = bells(M, c, way, t * .34, g + up - .25, t * .95, near)
            rood(M, c, top, t * .5, way)
        # between them a balcony, its roof on logs, over the door
        u0, u1, mid = t - .1, w - t + .1, w / 2
        y1 = g + door_h + .75
        if near and H - door_h > 2.4:
            f = o.at(a, way, mid, .45)
            M.box(f, way, ((u1 - u0) / 2, .55), y1 - .16, y1, TIMBER, under=True)
            M.box(o.at(a, way, mid, .95), way, ((u1 - u0) / 2, .04), y1 + .86, y1 + .94, TIMBER, under=True)
            for i in range(m := max(int((u1 - u0) / .16), 2)):
                M.box(o.at(a, way, u0 + (i + .5) * (u1 - u0) / m, .95), way, (.022, .022), y1, y1 + .87, TIMBER)
            window(M, a, way, mid, 1.0, y1 + .05, min(H - door_h - 1.6, 2.0), .12)
        rood(M, o.at(a, way, mid, -.25), g + H, 1.3, way)
    elif kind == "front" and w > 5:
        t = float(np.clip(w * .46, 2.8, 5.2))
        c, y0 = o.at(a, way, w / 2, t * .18), g
        up = max(H + .9, min(crest - t * 1.0, H + 5))
        for i, (size, top) in enumerate(((.5, up), (.40, up + t * .42))):
            mud(M, o.square(c, way, t * size), j.base - .4 if not i else y0 - .5, y0 if i else g, g + top, lean=.4 if not i else .15, soft=.26, parapet=.3, thick=.45, near=near)
            y0 = g + top
        top = bells(M, c, way, t * .29, y0 - .25, t * .52, near)
        rood(M, c, top, t * .3, way)
        a = o.at(o.at(a, way, 0, t * .68 + .16), way, 0)
        window(M, a, way, w / 2, .8, g + H * .74, 1.2, .0)
    else:
        # the front wall goes on up in soft steps to an arch with a bell in it
        r = float(np.clip(w * .10, .55, .95))
        for half, top in ((w * .33, .75), (w * .2, 1.4)):
            mud(M, o.square(o.at(a, way, w / 2, -.33), way, half, .33), g + H - .7, g + H - .7, g + H + top, lean=.02, soft=.17, parapet=.2, thick=.3, near=near)
        c, y0 = o.at(a, way, w / 2, -.33), g + H + 1.3
        if not look.cote:
            rood(M, c, y0, 1.5, way)
        else:
            for q in (-1, 1):
                M.box(o.at(a, way, w / 2 + q * r * .95, -.33), way, (r * .32, .26), y0 - .1, y0 + r * 1.9, BLANK)
            mud(M, o.square(c, way, r * 1.32, .3), y0 + r * 1.75, y0 + r * 1.75, y0 + r * 2.6, lean=.02, soft=.14, parapet=.05, thick=.28, near=near)
            if near:
                o.lathe(M, c, [(r * .52, y0 + r * .45), (r * .42, y0 + r * .6), (r * .3, y0 + r * 1.1), (0, y0 + r * 1.55)], 12, o.IRON)
            rood(M, c, y0 + r * 2.6, 1.1, way)
        window(M, a, way, w / 2, 1.0, g + door_h + 1.0, max(min(H - door_h - 2.0, 1.5), .7), .1)
    if near:
        o.opening(M, a, way, w / 2, door_w, y, y + door_h, 0, TIMBER, frame=0, sill=False, o=.16)
        for i in range(-2, 3):
            M.box(o.at(a, way, w / 2 + i * door_w / 4.2, .2), way, (.018 if i else .03, .03), y, y + door_h, o.IRON if not i else TIMBER)
        lintel(M, o.at(a, way, 0, .1), way, w / 2, door_w + 1.0, y + door_h, .32, .2)
        M.box(o.at(a, way, w / 2, .55), way, (door_w * .8, .6), g - .5, y, TRIM)
    return max(q[1] for q in M.P), seen, False
