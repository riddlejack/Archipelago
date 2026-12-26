"""Churches and other houses of prayer, from an outline, a region and whatever the map or the laser adds.

`plan` finds the nave, apse, transepts, aisles and tower that a footprint shows, and stands up a tower where the outline
shows none. The masses are then dressed by the region's habits: which cap the tower wears, round or pointed arches,
buttresses, how the front is made.
"""

from __future__ import annotations

import copy
import itertools
import math
from dataclasses import replace
from types import SimpleNamespace

import numpy as np
import shapely
from . import nd as ndimage

from . import buildings as B
from . import classical
from . import facades as fa
from . import masses as ms
from . import ornament as o
from . import roofs
from . import storied
from . import westfront
from .masses import Mass, flat, gable, hip, shed
from .ornament import BLANK, BRICKS, GLASS, IRON, LEVEL, PITCHED, SHEET, TRIM
from .roofs import rings

BROAD = 640.0  # how far along a wall of bricks lies when its joints are as broad as they are (facade.ts)


# ------------------------------------------------------------------------------------------------ reading an outline

def plan(j, look, rng) -> list[Mass]:
    """The masses of a church nobody drew in three dimensions."""
    poly, ground = j.poly, j.ground
    if look.buttress and poly.geom_type == "Polygon" and poly.area > 250:  # an outline that goes round every buttress breaks each wall into strips; they are built again below
        q = poly.buffer(-1.2, join_style="mitre").buffer(1.2, join_style="mitre").buffer(.8, join_style="mitre").buffer(-.8, join_style="mitre").simplify(.35)
        if q.geom_type == "Polygon" and q.is_valid and q.area > .88 * poly.area:
            poly = q
    ang, L, W = roofs.principal(poly)
    c, s = math.cos(ang), math.sin(ang)
    P = lambda u, v: (u * c - v * s, u * s + v * c)
    T = shapely.transform(poly, lambda p: np.column_stack([p[:, 0] * c + p[:, 1] * s, -p[:, 0] * s + p[:, 1] * c]))
    back = lambda g: shapely.transform(g, lambda p: np.column_stack([p[:, 0] * c - p[:, 1] * s, p[:, 0] * s + p[:, 1] * c]))
    if W > 20:
        T = _planed(T)
    a0, b0, a1, b1 = T.bounds
    # how wide the outline is, all along it
    step = max(0.4, (a1 - a0) / 120)
    us = np.arange(a0 + step / 2, a1, step)
    lo, hi = np.full(len(us), np.nan), np.full(len(us), np.nan)
    for i, u in enumerate(us):
        g = T.intersection(shapely.LineString([(u, b0 - 1), (u, b1 + 1)]))
        if not g.is_empty:
            lo[i], hi[i] = g.bounds[1], g.bounds[3]
    ok = np.isfinite(lo)
    us, lo, hi = us[ok], lo[ok], hi[ok]
    if len(us) < 4:
        return [flat(poly, j.base - 0.4, ground + j.height)]
    # the nave is as wide as the outline is for most of its length
    key = np.round(np.column_stack([lo, hi]) / 1.2)
    kinds, inv, n = np.unique(key, axis=0, return_inverse=True, return_counts=True)
    inv = inv.ravel()
    near = [(np.abs(key - k).max(1) <= 1).sum() * (1 + 0.15 * min(1, (k[1] - k[0]) * 1.2 / W)) for k in kinds]
    best = kinds[int(np.argmax(near))]
    m = np.abs(key - best).max(1) <= 1
    v0, v1 = float(np.median(lo[m])), float(np.median(hi[m]))
    full = (lo <= v0 + 0.12 * (v1 - v0)) & (hi >= v1 - 0.12 * (v1 - v0))
    i0, i1 = int(np.argmax(full)), len(full) - 1 - int(np.argmax(full[::-1]))
    n0, n1 = float(us[i0] - step / 2), float(us[i1] + step / 2)
    w = v1 - v0
    if n1 - n0 < 0.45 * (a1 - a0):
        n0, n1 = a0, a1
    if w > 14 and min(n0 - a0, a1 - n1) < 2.4 and max(n0 - a0, a1 - n1) > .1:  # half of a broad front stands a step before the other: one front all the same, and no porch as wide as a house (Cusco)
        a0, a1 = n0 if n0 - a0 < 2.4 else a0, n1 if a1 - n1 < 2.4 else a1
        T = max(roofs._parts(T.intersection(shapely.box(a0, b0 - 1, a1, b1 + 1)), 1.0), key=lambda q: q.area, default=T)
    ends, wide = [], []
    for k, (x0, x1) in enumerate(((a0, n0), (n1, a1))):
        g = max(roofs._parts(T.intersection(shapely.box(x0 - 0.01, b0 - 1, x1 + 0.01, b1 + 1)), 1.0), key=lambda q: q.area, default=None) if x1 - x0 > 0.8 else None
        ends.append(g)
    nave = T.intersection(shapely.box(n0, v0, n1, v1))
    for g in roofs._parts(T.difference(shapely.box(n0 - 99, v0 - 0.25, n1 + 99, v1 + 0.25)), 3.0):
        wide.append(g)

    def square(g):
        r = g.bounds
        a, b = r[2] - r[0], r[3] - r[1]
        return g.area / max(a * b, 0.1) > 0.86 and 2.4 < min(a, b) < (12.5 if poly.area < 2500 else 15) and max(a, b) / min(a, b) < 1.55

    def angled(g):  # an apse has walls that run with neither axis
        q = np.asarray(g.exterior.coords)[:, :2]
        d = np.abs(np.diff(q, axis=0))
        return float(np.hypot(*d[(d.min(1) > 0.25 * d.max(1))].T).sum()) > 0.22 * g.length

    is_apse = [g is not None and angled(g) and g.bounds[3] - g.bounds[1] > 0.3 * w for g in ends]
    is_tower = [g is not None and not a and square(g) and g.bounds[3] - g.bounds[1] < 0.72 * w for g, a in zip(ends, is_apse)]
    west = 0 if P(1, 0)[0] > 0 else 1  # which end looks west
    sure = j.tags.get("sure") and j.tags.get("faces")  # (an old church says so only when it is certain)
    front = None if sure else 1 if is_apse[0] and not is_apse[1] else 0 if is_apse[1] and not is_apse[0] else 0 if is_tower[0] and not is_tower[1] else 1 if is_tower[1] and not is_tower[0] else None
    if not sure and L > 1.4 * W and (b := (_bent(poly, (-c, -s)), _bent(poly, (c, s)))) and max(b) > .4 and min(b) < .2:  # no doors in the choir (Lyon)
        front = int(b[0] > b[1])
    if front is None and (way := j.tags.get("faces")):  # (landmarks.faces: the square or the street it turns to)
        front = int(way[0] * c + way[1] * s > 0)
    if front is None:  # a new-world church turns to its street, an old one to the west
        front = west
        if j.edges is not None and not look.old:
            E = ms.outline_edges(j)
            if len(E[2]) == len(j.edges):
                t = (E[1] @ (-s, c)) * -1  # how far each edge's outside looks along +u
                score = [float((E[2] * (j.edges[:, 0] == B.FRONT) * np.clip(q * t, 0, 1)).sum()) for q in (-1, 1)]
                front = int(np.argmax(score)) if max(score) > 2 else west
    # heights: a nave is about as high as it is wide
    span = min(w, 0.72 * w + 3) if w > 12 else w
    rise = span / 2 * look.pitch
    told = j.tags.get("height") or 0
    body = min(max(0.72 * span * look.tall, 3.2), 22.0)
    tower = None
    if j.laser is not None:
        body, tower = j.height, None
    elif told:
        if told > 2.1 * (body + rise) or told > 0.95 * (body + rise) and told > 9 and (look.tower and poly.area > look.least or look.dome):
            tower = told  # a mapped height is that of the highest thing on it, and the nave stays well below
            k = min(1.0, 0.68 * told / (body + rise))
            body, rise = body * k, rise * k
        else:
            k = told / (body + rise)
            body, rise = body * k, rise * min(k, 1.15)
            body, rise = max(body, 2.6), rise
    elif j.tags.get("num_floors"):
        body = max(body, 2.9 * j.tags["num_floors"])
    ridge = ground + body + rise
    E0 = j.base - 0.4
    out = []
    # a very wide nave is one with aisles under lower roofs
    aisled = w > 15.5 and look.aisles and n1 - n0 > 1.1 * w
    if aisled:
        t = 0.24 * w
        mid = T.intersection(shapely.box(n0, v0 + t, n1, v1 - t))
        for g in sorted(roofs._parts(mid, 4), key=lambda q: -q.area):
            out.append(gable(back(g), E0, ground + body * 1.25, (w - 2 * t) / 2 * look.pitch, ang, role="nave"))
        ridge = out[0].peak if out else ridge
        for x, y, q in ((v0, v0 + t, -1), (v1 - t, v1, 1)):
            for g in roofs._parts(T.intersection(shapely.box(n0, x, n1, y)), 4):
                nx = P(0, q)
                out.append(shed(back(g), E0, ground + body * 0.62, min(t * 0.5, body * 0.4), nx, role="aisle"))
    else:
        for g in roofs._parts(nave, 4):
            out.append(gable(back(g), E0, ground + body, rise, ang, role="nave", hipped=look.hipped and front is not None and False))
    placed = []
    for k, g in enumerate(ends):
        if g is None:
            continue
        gw = g.bounds[3] - g.bounds[1]
        if is_tower[k] and k == front:
            placed.append(back(g))
        elif is_apse[k]:
            edge = n0 if k == 0 else n1
            low = body * (0.94 if gw > 0.7 * w else 0.8)
            q = back(g)
            sgn = -1 if k == 0 else 1
            dirn = np.array(P(sgn, 0))
            out.append(hip(q, E0, ground + low, look.pitch * 0.9, free=lambda mid, nn, e=edge, dirn=dirn: abs(mid[0] * c + mid[1] * s - e) > 0.3, role="apse"))
        else:
            out.append(gable(back(g), E0, ground + body * (0.8 if gw > 4 else 0.5), min(rise * gw / w, gw / 2 * look.pitch), ang, role="chancel" if k != front else "porch"))
    halves = []
    for g in wide:
        r = g.bounds
        du, dv = r[2] - r[0], r[3] - r[1]
        if square(g) and dv > 2.4 and not placed and look.tower and (look.side or du < 0.24 * L):
            placed.append(back(g))
            continue
        if du > 0.62 * w * 0.7 and dv > 0.12 * w and du < 0.5 * (n1 - n0) and du > 4 and dv > 2.2:
            halves.append(g)
            # carried in to the ridge, so that the roofs cross
            inn = shapely.box(r[0], r[1] if r[1] < v0 else (v0 + v1) / 2, r[2], r[3] if r[3] > v1 else (v0 + v1) / 2)
            q = T.intersection(inn)
            q = max(roofs._parts(q), key=lambda t: t.area, default=g)
            rs = min(du / 2 * look.pitch, rise)
            out.append(gable(back(q), E0, ground + body * (0.96 if du > 0.6 * w else 0.8), rs, ang + math.pi / 2, role="transept"))
        else:
            q = -1 if r[3] <= v0 + 0.5 else 1
            if dv < 1.3:
                continue
            out.append(shed(back(g), E0, ground + max(min(body * 0.5, dv * 0.5 + 2.4), 2.4), min(dv * 0.45, body * 0.35), P(0, q), role="aisle" if du > 0.5 * (n1 - n0) else "vestry"))
    # the tower, or towers
    x = n0 if front == 0 else n1
    q = 1 if front == 0 else -1
    if look.tower and (tower or poly.area > look.least):
        side = float(np.clip(0.36 * w, 2.6, 8.5)) if look.tower != "twin" else float(np.clip(0.25 * w, 2.8, 8.5))
        if tower:
            side = max(side, min(tower / 7.5, 0.6 * w))
        many = 1
        if not placed:
            box = lambda cu, cv, h: back(shapely.box(cu - h, cv - h, cu + h, cv + h))
            mid = (v0 + v1) / 2
            if look.tower == "twin" and w > 9:
                many = 2
                placed = [box(x + q * side / 2, v0 + side / 2, side / 2), box(x + q * side / 2, v1 - side / 2, side / 2)]
            elif look.tower == "beside":
                e = v0 if P(0, v0 - 1)[1] < P(0, v1 + 1)[1] else v1
                placed = [box(x + q * side * 0.55, e + (side * 0.2 if e == v0 else -side * 0.2), side / 2)]
            elif look.tower == "back":
                placed = [box((n1 if front == 0 else n0) - q * side * 0.6, v0 + side * 0.4, side / 2)]
            else:
                placed = [box(x + q * side * 0.5, mid, side / 2)]
        for t in placed[:2]:
            side = math.sqrt(t.area)
            cap = side * look.slim * (0.92 + 0.16 * rng.random())
            top = tower or min((ridge - ground) + side * look.stem + cap, 75.0)
            if not tower:
                top = max(top, (ridge - ground) * 1.25 + cap)
            cap = min(cap, 0.55 * top, max(ground + top - ridge - 0.5 * side, 0.2 * top))
            out.append(Mass(t, E0, ground + top - cap, [(0, 0, ground + top - cap)], role="tower", cap=look.cap, rise=cap))
    elif look.tower == "" or look.cote and poly.area <= look.least:
        out[0].tags = {"cote": (P(x + q * 0.6, (v0 + v1) / 2), P(-q, 0))}
    if look.dome:  # over the crossing, or the middle
        cu = (halves[0].bounds[0] + halves[0].bounds[2]) / 2 if halves else (n0 + n1) / 2 if look.dome != "west" else (n0 + n1) / 2
        great = look.grand or look.dome not in ("dome", "low", "tiled")
        r = float(np.clip((0.30 if look.dome == "cone" else 0.34 if great else 0.27) * w, 1.3, 13.0 if great else 6.5))
        if halves and great:
            r = max(r, min(0.42 * (halves[0].bounds[2] - halves[0].bounds[0]), 0.42 * w))
        hd = r * {"cone": 2.5, "onion": 2.0, "dome": 1.1, "low": 0.8, "tiled": 2.3}[look.dome]
        rise = r * {"cone": 1.75, "onion": 2.9, "dome": 1.15, "low": 0.75, "tiled": .62}[look.dome]
        base = ridge - (0.3 if look.dome != "low" else 0.15) * r
        if tower:
            hd = max(min(tower - rise * 1.3 - (base - ground), 3 * r), r)
        spot = [(cu, (v0 + v1) / 2, r)]
        if look.dome == "onion" and poly.area > 260:
            e = min(0.32 * w, 0.3 * (n1 - n0))
            spot += [(cu + a * e, (v0 + v1) / 2 + b * e, r * 0.55) for a in (-1, 1) for b in (-1, 1)]
        if look.dome == "tiled" and n1 - n0 > 1.7 * w:  # a monastery's church on the Greek mainland has two: one over the nave, and a smaller one over the hall before it
            spot = [(cu - q * .2 * (n1 - n0), (v0 + v1) / 2, r), (cu + q * .27 * (n1 - n0), (v0 + v1) / 2, r * .8)]
        for cu, cv, rr in spot:
            k = rr / r
            y = base - (0 if k == 1 or look.dome == "tiled" else 0.6 * r)
            ring = shapely.Point(P(cu, cv)).buffer(rr, quad_segs=4)
            out.append(Mass(ring, y - r, y + hd * (k ** 0.5 if k < 1 else 1), [(0, 0, y + hd)], role="drum", cap={"cone": "cone", "onion": "onion"}.get(look.dome, "dome"), rise=rise * k))
    for m in out:
        m.tags = {**m.tags, "front": P(-q, 0)}
    return out


def from_laser(j, look, rng) -> list[Mass]:
    """The body as the laser measured it, and above it a tower where its points say one stands."""
    x, z, y, cell = j.laser
    ang, L, W = roofs.principal(j.poly)
    side0 = math.sqrt(j.poly.area)
    body = np.percentile(y, 70)
    out, keep = [], np.ones(len(y), bool)
    c, s = math.cos(ang), math.sin(ang)
    u, v = x * c + z * s, -x * s + z * c
    iu, iz = np.floor((x - x.min()) / cell).astype(int), np.floor((z - z.min()) / cell).astype(int)
    found, over = [], max(np.percentile(y, 60) + 4.0, j.ground + 9)
    for over in (over, over + 0.35 * max(y.max() - over, 0)) if look.tower else ():  # the second where a steep nave reaches as high as the first
        hi = y > over
        if found or not 4 <= hi.sum() < 0.4 * len(y):
            continue
        g = np.zeros((iz.max() + 1, iu.max() + 1), bool)
        g[iz[hi], iu[hi]] = True
        lab, n = ndimage.label(g, np.ones((3, 3)))
        at = lab[iz, iu]
        for i in range(1, n + 1):
            m = hi & (at == i)
            a = m.sum() * cell * cell
            if a < 5:
                continue
            u0, u1 = np.percentile(u[m], [6, 94]) + (-cell * .6, cell * .6)
            v0, v1 = np.percentile(v[m], [6, 94]) + (-cell * .6, cell * .6)
            du, dv = u1 - u0, v1 - v0
            tall = y[m].max() - body
            if max(du, dv) > 14 or max(du, dv) / min(du, dv) > 2.0 or tall < 0.7 * min(du, dv) or tall < 4.5:
                continue
            found.append((tall, m, (u0, v0, u1, v1)))
    if found:
        for tall, m, (u0, v0, u1, v1) in sorted(found, key=lambda t: -t[0])[:2]:
            q = y[m]
            size = max(math.sqrt((u1 - u0) * (v1 - v0)), 2.6)
            r = np.hypot((u[m] - (u0 + u1) / 2), (v[m] - (v0 + v1) / 2))
            rim = r > size * 0.32
            shaft = float(np.percentile(q[rim], 55)) if rim.sum() > 3 else float(np.percentile(q, 40))
            shaft = max(shaft, body + 1.5)
            top = float(q.max())
            h = size / 2
            cu, cv = (u0 + u1) / 2, (v0 + v1) / 2
            t = roofs._box(cu - h, cv - h, cu + h, cv + h, ang)
            cap = top - shaft
            if cap > 0.9 * size:
                name, rise = look.cap if look.cap not in ("flat", "none") else "broach", cap
            elif cap > 0.3 * size:
                name, rise = ("dome" if look.cap in ("dome", "onion") else "pyramid"), cap
            else:
                name, rise = "flat", 0.0
                shaft = float(np.percentile(q, 80))
            out.append(Mass(t, j.base - 0.4, shaft, [(0, 0, shaft)], role="tower", cap=name, rise=rise))
            keep &= ~(shapely.contains_xy(t.buffer(cell * 0.8), x, z) & (y > body + 1.5))
    if keep.sum() < 10:
        keep[:] = True
    for b in roofs.measured(j.poly, x[keep], z[keep], y[keep], cell, j.ground):
        if b.extra:
            continue
        xy = np.asarray(b.poly.exterior.coords)[:, :2]
        m = Mass(b.poly, j.base - 0.4, float(np.min(b.top(*xy.T))), b.planes, b.kind, role="nave" if b.poly.area > 0.3 * j.poly.area else "aisle")
        out.append(m)
    big = max((m for m in out if m.role != "tower"), key=lambda m: m.poly.area)
    d = (math.cos(ang), math.sin(ang))
    # its front is the end on the street, or the one by the tower
    front = d
    E = ms.outline_edges(j)
    if j.edges is not None and len(j.edges) == len(E[2]):
        t = -(E[1][:, 1] * d[0] - E[1][:, 0] * d[1])
        score = [float((E[2] * (j.edges[:, 0] == B.FRONT) * np.clip(q * t, 0, 1)).sum()) for q in (1, -1)]
        front = d if score[0] >= score[1] else (-d[0], -d[1])
    if way := j.tags.get("faces"):
        front = d if way[0] * d[0] + way[1] * d[1] > 0 else (-d[0], -d[1])
    for m in out:
        m.tags = {**m.tags, "front": front}
    big.role = "nave"
    return out


# ------------------------------------------------------------------------------------------------ dressing

def _planed(T, deep: float = 4.5):
    """The outline of a great church that goes into every one of its splayed doors makes a folding screen of its front (Lyon): as broad as the church and
    never deeper than a porch, that end is one wall, and the doors are cut into it."""
    a0, b0, a1, b1 = T.bounds
    for x0, x1 in ((a0, a0 + deep), (a1 - deep, a1)):
        end = T.intersection(shapely.box(x0, b0 - 1, x1, b1 + 1))
        hull = end.convex_hull
        nooks = [g for g in getattr(hull.difference(end), "geoms", [hull.difference(end)]) if g.area > 2]
        tip = end.intersection(shapely.box(*((x0, b0 - 1, x0 + 2.5, b1 + 1) if x0 == a0 else (x1 - 2.5, b0 - 1, x1, b1 + 1)))).bounds  # (a choir with its chapels ends in a point)
        if len(nooks) >= 2 and len(tip) and tip[3] - tip[1] > .6 * (b1 - b0) and end.area > .5 * hull.area:
            T = max(roofs._parts(T.union(hull), 1.0), key=lambda q: q.area, default=T)
    return T


def _aisles(parts: list, area: float) -> list:
    """A map that says of the outer parts of a great church only that they have one floor means that they are one tall room, and not that they are as high as a shop:
    beside a nave of a known height the aisles go half as high, chapels a third (Toledo's cathedral was a nave and two towers behind a garden wall)."""
    nave = max((q["height"] for q, g in parts if (q.get("height") or 0) > 18 and not q.get("min_height") and g.area > .08 * area and q["height"] < 2.4 * math.sqrt(g.area)), default=0)
    if not nave or area < 1200:
        return parts
    return [({**q, "height": round(max(nave * (.5 if g.area > .2 * area else .3), 6.0), 1)}, g) if not q.get("height") and not q.get("min_height") and not q.get("min_floor") and (q.get("num_floors") or 9) < 2 and g.area > 25 else (q, g) for q, g in parts]


def _laid_on(j, parts: list) -> list:
    """The parts that somebody drew of a great pointed church, with the heights a laser found. Its points lie a metre apart: they know how high a nave is, better than most who
    wrote it down (Bayeux's 20 m are 33), but not one pier, and a spire's few were taken for birds. Raised from them alone Orleans was a wall like corrugated iron."""
    x, z, y, _ = j.laser
    out = []
    for q, g in parts:
        on = shapely.contains_xy(g, x, z)
        if on.sum() >= 60 and g.area > 200 and (told := float(np.percentile(y[on], 97)) - j.ground) > 6 and not (q.get("min_height") or 0) and (not q.get("height") or .5 < told / q["height"] and abs(told / q["height"] - 1) > .08 and q["height"] < 60):
            low = float(np.percentile(y[on], 25)) - j.ground
            q = {**q, "height": told} | ({"roof_height": float(np.clip(told - low, .2 * told, .4 * told))} if q.get("roof_shape") in ("gabled", "hipped") else {})
        out.append((q, g))
    return out


def raise_church(j, M, look, rng):
    parts = _aisles(j.tags.get("parts") or [], j.poly.area)
    if look.spot and look.arch == 3 and (found := storied.pile(parts, look.spot[2])):  # a tower of storeys in stones of their own is built by itself (storied.py)
        room = found[0][1].buffer(1.2)
        parts = [({**q, "piled": True} if g.area < 1.05 * found[0][1].area and room.contains(g.centroid) and storied._high(q) > .3 * storied._high(found[-1][0]) else q, g) for q, g in parts]
        j.tags["storeys"] = storied.storeys(found, j.ground, j.base, j.tags.get("name"), look.spot, j.family.walls[0] if j.family.skin == fa.ASHLAR else None)
    drawn = sum(q.get("roof_shape") not in (None, "flat", "gabled", "hipped", "skillion") for q, _ in parts or [])  # somebody has mapped its domes and spires one by one
    great = bool(parts or look.known) and look.arch == 3 and look.buttress and j.poly.area > 1800
    if great and j.laser is not None:
        parts = _laid_on(j, parts)
    if j.laser is not None and len(j.laser[2]) >= 10 and drawn < 2 and not great:
        A, measured = from_laser(j, look, rng), True
    elif parts and look.arch == 3 and j.poly.area > 1800 and not j.tags.get("height") and all((q.get("height") or 0) > 2.4 * math.sqrt(g.area) and g.area < .06 * j.poly.area for q, g in parts) and (high := max(q["height"] for q, _ in parts)) > 45:
        # somebody drew the towers of a great church and nothing else: what stands between them is a nave with its aisles, half as high (Metz lay flat under two chimneys)
        body = copy.copy(j)
        body.tags = {k: v for k, v in j.tags.items() if k != "parts"} | {"height": float(np.clip(.6 * high, 26, 52))}
        towers = [m for m in ms.from_parts(j, _piled(_domed(parts, getattr(j, "where", "")), look), j.height) if m.poly.area < .1 * j.poly.area]
        A, measured = [m for m in plan(body, replace(look, tower=None), rng) if m.role != "tower"] + towers, False
        _supply(j, A, look, rng)
    elif parts:
        A, measured = ms.from_parts(j, _piled(_roofed(_stepped(_domed(parts, getattr(j, "where", "")), look), look, j.poly.area) if look.arch == 3 else _stepped(parts, look), look), max(j.height, great and j.tags.get("height") or 0)), False
        _supply(j, A, look, rng)
    else:
        A, measured = plan(j, look, rng), False
    if look.arch == 3 and look.buttress and not measured:
        _storeys(j, A)
    if not measured:
        _as_seen(j, A, look)
    j.tags["towers"] = [(m.poly.centroid.x, m.poly.centroid.y, math.sqrt(m.poly.area), roofs.principal(m.poly)[0], m.eave, m.peak) for m in A if m.role == "tower"]
    _of_stone(j, A, look)
    dress(j, M, A, look, rng)
    return max(m.peak for m in A), measured, False


def _of_stone(j, A, look) -> None:
    """The storeys of a tower that are of another stone than its shaft, for the builder's records (flanks.storeys), and which storey tells the time: the highest that has room for it."""
    towers = sorted((m for m in A if m.role == "tower"), key=lambda m: m.foot)
    for m in towers:
        side = math.sqrt(m.poly.area)
        over = [q for q in towers if q is not m and q.foot > m.foot + 3 and q.poly.centroid.distance(m.poly.centroid) < .3 * side]
        m.tags = {**m.tags, "lower": any(math.sqrt(q.poly.area) > max(5, .5 * side) and q.eave - q.foot > 1.1 * math.sqrt(q.poly.area) for q in over)}
    if not look.storey or j.tags.get("storeys"):  # (storied.py has given each its own already)
        return
    said = []
    for m in towers:
        below = [q for q in towers if q.foot < m.foot - 3 and q.poly.buffer(1).contains(m.poly.centroid)]
        if not below or m.foot < j.ground + 20 or m.tags.get("facade_material") == "brick" or m.tags.get("facade_color"):
            continue
        up = sum(any(q is t for t, _ in said) for q in below)
        said.append((m, look.storey[min(up, len(look.storey) - 1)]))
    j.tags["stones"] = []
    for m, c in said:
        side, last = math.sqrt(m.poly.area), not any(q is not m and q.foot > m.eave - 3 and q.poly.buffer(1).contains(m.poly.centroid) for q in towers)
        round_ = [q.poly.buffer(.6) for q in A if q.role != "tower" and q.foot > j.ground + 20 and q.poly.area < .1 * m.poly.area and q.foot > m.foot - 3 and q.poly.distance(m.poly) < side]  # its corner turrets
        j.tags["stones"].append((shapely.union_all([m.poly.buffer(.12 * side + .3), *round_]).simplify(.2), float(m.foot), float(m.peak if last else m.eave + 1.2), c))


def _storeys(j, A) -> None:
    """Which masses are the storeys of a great tower: each carries a slimmer one, and the pile ends high over the nave."""
    for m in A:  # a tower drawn from half way up, on four posts at its corners: they are its corners, and there is wall between them
        if m.foot > j.ground + 12 and m.poly.area > 30 and m.role in ("tower", "body") and not any(q.peak > m.foot - 2 and q.foot < m.foot - 2 and q.poly.area > .4 * m.poly.area and q.poly.contains(m.poly.centroid) for q in A if q is not m):
            m.foot = j.base - .4
    nave = max((m.peak for m in A if m.poly.area > 450), default=j.ground + 15)
    for m in A:
        side = math.sqrt(m.poly.area)
        if m.kind != roofs.FLAT or not 5 < side < 22 or m.tags.get("roof_shape") not in (None, "flat") or m.cap and not m.tags.get("carries"):
            continue
        c, top, on = m.poly.centroid, m, True
        while on:  # up the pile
            on = max((q for q in A if q is not top and abs(q.foot - top.eave) < 1.5 and q.peak > top.peak + 2 and .12 * top.poly.area < q.poly.area < 1.1 * top.poly.area and q.poly.centroid.distance(c) < .2 * side + .5), key=lambda q: q.poly.area, default=None)
            top = on or top
        if top is not m and top.peak > nave + side and top.peak - j.ground > 3 * side:
            m.role, m.tags = "tower", {**m.tags, "stage": 1, "carries": True}


def _piled(parts: list, look) -> list:
    """A tower drawn as outlines within each other, all from the ground up, each slimmer and higher: storeys that stand on each other, and where the
    outline suddenly halves, the spire (Budapest's Matthias Church wore a pointed hat on every step)."""
    slim = [(q, g) for q, g in parts if (q.get("min_height") or 0) < 1 and q.get("height") and q.get("roof_shape") in (None, "flat", "pyramidal", "cone") and g.area < (300 if look.arch == 3 else 220) and q["height"] > 1.6 * math.sqrt(g.area)]
    gone, made = set(), []
    for q, g in sorted(slim, key=lambda t: -t[1].area):
        if id(g) in gone or g.area < 9 or q.get("roof_shape") not in (None, "flat"):
            continue
        pile = [(q, g)]
        room = g.buffer(1)
        spikes = [t["height"] for t, b in slim if b.area < .08 * g.area and t["height"] > q["height"] + 2 and room.contains(b.centroid) and b.centroid.distance(g.centroid) > .3 * math.sqrt(g.area)]
        for t, b in sorted(slim, key=lambda t: t[0]["height"]):
            if b is not g and id(b) not in gone and pile[-1][0].get("roof_shape") in (None, "flat") and t["height"] > pile[-1][0]["height"] + .5 and b.area < .95 * pile[-1][1].area and b.centroid.distance(g.centroid) < .12 * math.sqrt(g.area) + .3:
                pile.append((t, b))
        if len(pile) < 3 or pile[-1][0]["height"] - q["height"] < .6 * math.sqrt(g.area):
            continue
        gone |= {id(b) for _, b in pile}
        if len(spikes) > 2 and min(spikes) > pile[-1][0]["height"] + 2:  # the pinnacles are the highest of it: an open crown, that never had a spire (Ghent's St. Bavo)
            for i, (t, b) in enumerate(pile):
                made.append(({**t, "min_height": pile[i - 1][0]["height"] if i else 0.0, "stage": i + 1}, b))
            continue
        n = next((i for i in range(1, len(pile)) if pile[i][1].area < .5 * pile[i - 1][1].area), len(pile))
        top, foot = pile[-1][0]["height"], 0.0
        if look.arch == 3 and n < len(pile):  # a pointed spire is near three times as high as it is wide: what the first outline tells is the tips of the pinnacles round its foot
            t, b = pile[n - 1]
            low = pile[n - 2][0]["height"] if n > 1 else .5 * t["height"]
            pile[n - 1] = {**t, "height": max(min(t["height"], top - 2.8 * math.sqrt(b.area)), low + 2)}, b
        for i, (t, b) in enumerate(pile[:n]):
            last = i == n - 1 and top > t["height"] + 1
            made.append(({**t, "min_height": foot, "stage": i + 1, **({"height": top, "roof_shape": "pyramidal", "roof_height": top - t["height"]} if last else {})}, b))
            foot = t["height"]
    return [(q, g) for q, g in parts if id(g) not in gone] + made


def _domed(parts: list, where: str) -> list:
    """The great pointed towers of Castile end in what came after them: eight sides with an opening in each, a ribbed dome of stone and its lantern, and a
    spike left on every corner of the square below. A map that has one tall box for it knows only how high the lantern goes (Segovia's stood cut off flat)."""
    out = []
    for q, g in parts:
        h, side = q.get("height") or 0, math.sqrt(g.area)
        if where != "iberia" or h < 62 or not 8 < side < 24 or h < 3.4 * side or (q.get("min_height") or 0) > 1 or q.get("roof_shape") not in (None, "flat") or any(b is not g and b.centroid.distance(g.centroid) < .3 * side and (t.get("height") or 0) > .6 * h for t, b in parts):
            out.append((q, g))
            continue
        box = g.minimum_rotated_rectangle
        g = box if g.area > .86 * box.area else g  # (a step of a hand's breadth in the outline would put a wall across the great window)
        c, r = g.centroid, .44 * side
        eight = shapely.Polygon(o.ngon((c.x, c.y), r / math.cos(math.pi / 8), 8, roofs.principal(g)[0] + math.pi / 8))
        body, neck = h - 2.05 * side, h - 1.42 * side
        out += [({**q, "height": body, "stage": 1}, g), ({**q, "min_height": body, "height": h - .42 * side, "roof_shape": "dome", "roof_height": h - .42 * side - neck, "stage": 2, "carved": True}, eight)]
    return out


def _stepped(parts: list, look) -> list:
    """Some draw a church's steep roof as flat boxes, each smaller and a little higher than the one below. Nothing but the boxes was built of it:
    Budapest's Matthias Church had a tower and no roof. The broadest box gets the roof they stand for."""
    if look.pitch < .9 or sum(g.area for _, g in parts) < 150:
        return parts
    q0, body = max(((q, g) for q, g in parts if (q.get("min_height") or 0) < 1 and q.get("height")), key=lambda t: t[1].area, default=(None, None))
    if q0 is None or any(q.get("roof_shape") not in (None, "flat") for q, g in parts if g.area > .08 * body.area):
        return parts
    h, (_, L, W) = q0["height"], roofs.principal(body)
    room = body.buffer(1)
    on = [(q, g) for q, g in parts if g is not body and q.get("roof_shape") in (None, "flat") and h < (q.get("height") or 0) <= h + .7 * min(L, W) and room.contains(g.centroid)]
    if sum(g.area > .1 * body.area for _, g in on) < 2 or body.area < .4 * L * W:
        return parts
    rise = min(.5 * min(L, W) * look.pitch, .9 * h)
    gone = {id(g) for _, g in on} | {id(body)}
    return [({**q0, "height": h + rise, "roof_shape": "gabled", "roof_height": rise}, body)] + [(q, g) for q, g in parts if id(g) not in gone]


def _roofed(parts: list, look, area: float) -> list:
    """The map gives the high nave of a pointed church as a bare box, with no word of a roof: Utrecht's Dom was a block of gray stone. A nave of that breadth carries a steep roof, and
    where arms cross each has its own, whose ridge runs in to the ridge of the longest."""
    if look.pitch < .9 or any(q.get("roof_shape") in ("gabled", "hipped", "half_hipped", "gambrel", "round", "dome", "skillion") and g.area > .08 * area for q, g in parts):
        return parts
    tall = [(q, g) for q, g in parts if (q.get("min_height") or 0) < 1 and (q.get("height") or 0) > 12 and not q.get("roof_shape") and g.area > .1 * area and 5 < 2 * g.area / g.length < 11]
    if not tall:
        return parts
    q0, nave = max(tall, key=lambda t: t[0]["height"])
    if not any(g is not nave and .3 * q0["height"] < (q.get("height") or 0) < .85 * q0["height"] and g.area > .5 * nave.area for q, g in parts):  # (with no aisles below it, it may be the whole house, and its height the ridge's)
        return parts
    ang, found = roofs.wings(nave, 4, .8)
    a0, b0, a1, b1 = found[0]
    along, arms, ends = a1 - a0 > b1 - b0, [], []
    for i, (u0, v0, u1, v1) in enumerate(found):
        if (u1 - u0) * (v1 - v0) < .15 * nave.area:  # an apse
            ends += roofs._parts(roofs._box(u0, v0, u1, v1, ang).intersection(nave))
            continue
        if i and along and u1 - u0 < 2 * (v1 - v0):  # it stands across the longest: in to that one's ridge
            v0, v1 = (v0, max(v1, (b0 + b1) / 2)) if v0 < b0 else (min(v0, (b0 + b1) / 2), v1)
        elif i and not along and v1 - v0 < 2 * (u1 - u0):
            u0, u1 = (u0, max(u1, (a0 + a1) / 2)) if u0 < a0 else (min(u0, (a0 + a1) / 2), u1)
        if (arm := max(roofs._parts(roofs._box(u0, v0, u1, v1, ang).intersection(nave)), key=lambda g: g.area, default=None)) is not None:
            arms.append(arm)
    if not arms:
        return parts
    broad = max(roofs.principal(max(arms, key=lambda g: g.area))[2], 5.0)
    rise, out = min(.5 * broad * look.pitch, .5 * q0["height"]), []  # (one height for all, so that the ridges meet)
    by = [max(range(len(arms)), key=lambda i: arms[i].buffer(.3).intersection(e).area) for e in ends]
    for i, arm in enumerate(arms):
        mine = [e for e, k in zip(ends, by) if k == i]
        whole = max(roofs._parts(shapely.union_all([arm, *mine]).buffer(.2, join_style="mitre").buffer(-.2, join_style="mitre")), key=lambda g: g.area)
        _, L, W = roofs.principal(whole)
        apse = any(roofs.principal(e)[2] > 3 for e in mine) or len(ms.corners(whole.simplify(.5))) > 5 and whole.area < .985 * L * W
        out.append(({**q0, "height": q0["height"] + rise, "roof_shape": "hipped" if apse else "gabled", "roof_height": rise}, whole))
    return [(q, g) for q, g in parts if g is not nave] + out if shapely.union_all([g for _, g in out]).area > .8 * nave.area else parts


def _as_seen(j, A, look):
    """The tower as wide and as tall as a photo has it (fronts.towers), and a pair of them alike."""
    towers = [m for m in A if m.role == "tower"]
    for x, z, side, eave, peak in j.tags.get("seen_towers") or []:
        if not towers:
            return
        its = min(towers, key=lambda m: math.hypot(m.poly.centroid.x - x, m.poly.centroid.y - z))
        old, was = its.eave, math.sqrt(its.poly.area)
        for m in towers:
            if abs(m.eave - old) > 0.5 or abs(math.sqrt(m.poly.area) - was) > 0.5:
                continue
            k, rise = side / was, peak - eave
            m.poly = shapely.affinity.scale(m.poly, k, k, origin="centroid")
            m.eave = eave
            if rise > 0.35 * side:
                m.cap = m.cap if m.cap not in (None, "flat", "none") else look.cap if look.cap not in ("flat", "none") else "broach" if rise > side else "pyramid"
                m.rise = rise
            else:
                m.cap, m.rise = "flat", 0.0
            m.kind, m.planes = roofs.FLAT, [(0, 0, eave)]
            m.__post_init__()


def _bent(poly, d) -> float:
    """How much of one end of a church runs neither along it nor across, as the walls of a choir do that bends round the altar."""
    P = shapely.get_coordinates(max(getattr(poly, "geoms", [poly]), key=lambda g: g.area).exterior)
    u, e = P @ np.asarray(d), np.diff(P, axis=0)
    size = np.hypot(*e.T)
    end = (u[:-1] + u[1:]) / 2 > u.max() - .13 * np.ptp(u)
    skew = np.abs(e @ np.asarray(d)) / np.maximum(size, 1e-6)
    return float(size[end & (skew > .3) & (skew < .954)].sum() / max(size[end].sum(), 1e-6))


def _carried(j, A) -> None:
    """What the map hangs in the air stands on something. A mapper draws a turret from twenty metres up because the posts under it are drawn one by one, and a
    post as thick as an arm is nothing to us; or draws nothing under it at all (the whole front of Siena's cathedral hung so). Its walls go down to the
    next roof below, or to the ground. A flying buttress leans on its wall, and a slab on its columns is a porch: they stay."""
    for m in sorted(A, key=lambda m: m.foot):
        if m.foot < j.ground + 2 or m.role in ("pole", "lantern") or m.poly.area < .6:
            continue
        if m.poly.area > 40 and sum((q.role in ("pole", "column") or q.poly.area < 4) and q.foot < j.ground + 3 and j.ground + .6 * (m.foot - j.ground) < q.peak < m.foot + 1.5 and q.poly.distance(m.poly) < .3 for q in A) > 2:
            continue
        below = [q for q in A if q is not m and q.role != "pole" and q.foot < m.foot - .1 and q.peak > m.foot - 1.2]
        held = shapely.union_all([q.poly for q in below]).buffer(.3) if below else shapely.Polygon()
        if m.poly.intersection(held).area > .35 * m.poly.area:
            continue
        _, L, W = roofs.principal(m.poly)
        long = L > 3 * W and m.poly.area > 10 or m.tags.get("roof_shape") == "skillion"  # (a flying buttress touches its wall only with its end)
        if long and any(q.peak > m.foot + 1 and q.poly.intersection(m.poly.buffer(.35)).area > .02 * m.poly.area for q in below if q.role != "column"):
            continue
        roofs_ = [(min(q.peak, float(q.top(*q.poly.intersection(m.poly).representative_point().coords[0]))), q.poly.intersection(m.poly).area) for q in A if q is not m and q.foot < m.foot - .1 and q.role != "pole" and q.poly.intersects(m.poly)]
        under = max((y for y, a in roofs_ if a > .35 * m.poly.area and y < m.foot), default=None)
        m.foot = under - .3 if under is not None else j.base - .4
        if m.role == "deck" or m.role == "drum" and m.poly.area < 60:
            m.role = "body" if m.role == "deck" else "tower"


def _supply(j, A, look, rng):
    """What the map's parts leave out: which way the front is, and a cap on a tower drawn flat."""
    for m in sorted(A, key=lambda m: m.foot):  # a part that starts a little above the roof it stands on is let down to it: nothing hangs in the air
        if m.foot > j.ground + 2 and m.role != "pole":
            c = m.poly.representative_point()
            under = max((min(q.peak, float(q.top(c.x, c.y))) for q in A if q is not m and q.foot < m.foot - .1 and q.poly.contains(c)), default=None)
            if under is not None and .02 < m.foot - under < 7:
                m.foot = under - .3
    _carried(j, A)
    if look.arch == 3 and not look.dome:  # a pointed church has no drum: a tall round part is a mapper's short hand for its square tower (St Peter Mancroft in Norwich)
        for m in A:
            if m.role == "drum" and m.poly.area > 25 and m.eave - m.foot > 1.4 * math.sqrt(m.poly.area):
                c, r, a = m.poly.centroid, .5 * math.sqrt(m.poly.area), roofs.principal(j.poly)[0]
                m.poly, m.role, m.cap, m.rise = shapely.affinity.rotate(shapely.box(c.x - r, c.y - r, c.x + r, c.y + r), a, use_radians=True), "tower", "flat", 0.0
                m.tags = {k: v for k, v in m.tags.items() if k != "roof_shape"}
                m.kind, m.planes = roofs.FLAT, [(0, 0, m.eave)]
                m.__post_init__()
    towers = [m for m in A if m.role == "tower"]
    ang, L, W = roofs.principal(j.poly)
    d = np.array([math.cos(ang), math.sin(ang)])
    c = np.array([j.poly.centroid.x, j.poly.centroid.y])
    if d[0] > 0:
        d = -d  # west
    if towers:
        t = max(towers, key=lambda m: m.peak).poly.centroid
        k = float((np.array([t.x, t.y]) - c) @ d)
        d = d if k > -0.27 * L else -d  # (one over the crossing says nothing)
    apse = [m for m in A if m.role in ("body", "drum") and ms.compact(m.poly) > 0.5 and len(m.poly.exterior.coords) > 7 and m.poly.area < 0.25 * j.poly.area]
    if apse and not towers:
        e = apse[0].poly.centroid
        k = float((np.array([e.x, e.y]) - c) @ d)
        d = -d if k > 0.25 * L else d
    if way := j.tags.get("faces"):
        d = d if way[0] * d[0] + way[1] * d[1] > 0 else -d
    bent = [_bent(j.poly, q * d) for q in (1, -1)]
    if bent[0] > .4 and bent[1] < .2 and L > 1.4 * W:  # nobody walks in through the choir, however tall the towers beside it (Lyon)
        d, bent = -d, bent[::-1]
    if len(towers) > 1:  # a pair of them flanks the front, on a long side too, where that looks on the square (Sant'Agnese on Piazza Navona)
        free = [t for t in towers if not any(m.role == "drum" and m.poly.contains(t.poly.centroid) for m in A)]  # (a dome's lantern is drawn as one too)
        most = max(towers, key=lambda t: t.poly.area)
        free = [t for t in free if t.poly.area > max(8, .3 * most.poly.area) and t.peak > .5 * max(q.peak for q in towers)]  # (the spikes on a parapet are no pair of towers: Trinity Church in New York)
        at = lambda t: np.array([t.poly.centroid.x, t.poly.centroid.y])
        best = None
        for t0, t1 in itertools.combinations(free, 2):
            a, b = at(t0), at(t1)
            far, small = float(np.hypot(*(b - a))), min(t0.poly.area, t1.poly.area)
            if small < .7 * max(t0.poly.area, t1.poly.area) or abs(t0.eave - t1.eave) > 2 or far < 2.2 * math.sqrt(small):
                continue
            n = np.array([-(b - a)[1], (b - a)[0]]) / far
            k = float(((a + b) / 2 - c) @ n)
            reach = np.ptp(shapely.get_coordinates(j.poly) @ n)
            if abs(k) > .18 * reach and (best is None or far > best[0]) and not (bent[1] > .4 and bent[0] < .2 and n @ d * np.sign(k) < -.8):
                best = far, n * np.sign(k), a, b
                one = t0
        porch = max((m for m in A if j.ground + 4 < m.foot < j.ground + 20 and m.eave < m.foot + 9 and 20 < m.poly.area < 300 and m.poly.distance(j.poly.exterior) < 1), key=lambda m: m.poly.area, default=None)
        if best and porch is not None and sum(abs(t.eave - one.eave) < 2 and .7 < t.poly.area / one.poly.area < 1.4 for t in free) > 3:  # four alike round the dome tell nothing: one goes in where the porch stands (the Sacre-Coeur)
            v = at(porch) - np.array(shapely.oriented_envelope(j.poly).centroid.coords[0])
            q = roofs.principal(j.poly)[0]
            d = max((np.array((math.cos(q + i * math.pi / 2), math.sin(q + i * math.pi / 2))) for i in range(4)), key=lambda k: float(k @ v))
        elif best:
            _, d, a, b = best
            if look.order:
                for m in A:
                    m.tags = {**m.tags, "between": (a, b)}
    # the height mapped for the whole church runs to the tip of the cross; parts often stop at the drawn dome
    if j.laser is None and not j.tags.get("height") and look.dome == "dome" and look.order:  # nobody has said how high its dome stands: a great one of the Baroque has a drum with windows, clear of the roof, and the lantern goes up with it
        roof = max((m.peak for m in A if m.role in ("nave", "body")), default=None)
        big = max((m for m in A if m.role == "drum"), key=lambda m: m.poly.area, default=None)
        if big is not None and roof is not None and big.poly.area > 60:
            up = roof + .55 * math.sqrt(big.poly.area / math.pi) - big.eave
            for m in A if up > 0 else ():
                if m is big or m.poly.area < .3 * big.poly.area and big.poly.contains(m.poly.centroid):
                    m.eave += up
                    m.foot = m.foot + up if m is not big and m.foot > j.ground + 1 else m.foot
                    m.block.planes = m.planes = [(a_, b_, c_ + up) for a_, b_, c_ in m.planes]
    crown = max(A, key=lambda m: m.peak)
    if crown.role == "drum" and j.tags.get("height") and j.laser is None:
        short = j.ground + j.tags["height"] - crown.peak - float(np.clip(0.3 * math.sqrt(crown.poly.area), 0.8, 6.0))
        if 0.04 * j.tags["height"] < short < 0.3 * j.tags["height"]:
            crown.eave += 0.5 * short
            crown.rise += 0.5 * short
            crown.block.planes = crown.planes = [(0, 0, crown.eave)]
    ridge = [(m.peak * L, m) for m in A if m.role in ("nave", "body") and m.poly.area > max(120, .06 * j.poly.area) and m.kind != roofs.FLAT for _, L, W in [roofs.principal(m.poly)] if L > 1.7 * W and m.poly.area > .7 * L * W]
    nave = max(ridge, key=lambda t: t[0])[1].poly.centroid if ridge else None
    for m in A:
        m.tags = {**m.tags, "front": tuple(d), "nave": nave and (nave.x, nave.y)}
        side = math.sqrt(m.poly.area)
        if m.role == "tower":
            told, h = m.tags.get("roof_shape"), m.eave - j.ground
            if m.tags.get("carries"):
                m.eave, m.rise, m.cap, m.kind = m.peak, 0.0, "flat", roofs.FLAT
            elif told in ("pyramidal", "cone") or m.kind == roofs.HIP and m.rise:
                steep = m.rise / max(side / 2, 0.5)
                m.cap = (look.cap if look.cap in ("needle", "broach", "spire", "steeple") and steep > 3 else "needle" if steep > 5 else "broach" if steep > 3 else "pyramid")
            elif told in ("onion", "dome"):
                m.cap = "onion" if told == "onion" and look.dome != "cone" else "dome" if look.dome != "cone" else "cone"
            elif told is None and look.cap not in ("flat", "none"):
                r = min(side * look.slim, 0.42 * h)
                m.eave, m.cap, m.rise = m.eave - r, look.cap, r
            elif told in ("gabled", "hipped"):
                m.role = "tower"
            m.block.planes = m.planes = [(0, 0, m.eave)] if m.cap else m.planes
        elif m.role == "drum" and look.dome == "cone":
            m.cap = "cone"
            m.rise = max(m.rise, 0.8 * math.sqrt(m.poly.area / math.pi))
        elif m.role == "drum" and not m.cap and m.kind != roofs.FLAT:
            m.cap, m.rise = "dome", max(m.rise, m.peak - m.eave)
    if not any(m.role == "tower" for m in A) and look.tower and not any(m.role == "drum" for m in A) and all(m.tags.get("height") is None for m in A):
        A += [m for m in plan(j, look, rng) if m.role == "tower"]


def _level(j, E, front) -> float:
    """How high the ground lies before the front. A church on a hillside has its floor where one walks in: the doors of Cusco's cathedral hung four metres up a blank wall."""
    if j.edges is None or len(j.edges) != len(E[2]) or getattr(j, "min_height", None):
        return j.ground
    P, d, L = E
    mid, n = P + d * L[:, None] / 2, np.array([o.out(v) for v in d])
    ahead = np.flatnonzero((n @ front > .8) & (L > 2))
    if not len(ahead):
        return j.ground
    far = mid[ahead] @ front
    ahead = ahead[far > far.max() - 9]
    level = float(np.average(j.edges[ahead, 2:4].astype(float).mean(1), weights=L[ahead])) + .1
    return level if .7 < abs(level - j.ground) < min(.8 * j.height, 12) else j.ground


def dress(j, M, A, look, rng):
    f, near = j.family, j.near
    for m in A:  # (a mapper's extra corner halfway along a wall would break it in two)
        if m.poly.geom_type == "Polygon" and len(m.poly.exterior.coords) > 5 and (q := m.poly.simplify(.06)).geom_type == "Polygon" and q.is_valid and not q.is_empty:
            m.poly = q
    E = ms.outline_edges(j)
    front = np.array(next((m.tags["front"] for m in A if m.tags.get("front")), None) or j.tags.get("faces") or (-1.0, 0.0))
    if (level := _level(j, E, front / max(float(np.hypot(*front)), 1e-9))) != j.ground:
        j = copy.copy(j)
        j.ground = level
    ground = j.ground
    if look.portico and near and not j.tags.get("parts"):  # the map draws the portico with the church, as one outline: that end is columns and no wall with a door (St Martin-in-the-Fields)
        fx = front / max(float(np.hypot(*front)), 1e-9)
        reach = lambda q: np.asarray(q.poly.exterior.coords)[:, :2] @ fx
        body = max((q for q in A if q.role in ("nave", "body")), key=lambda q: q.poly.area, default=None)
        for m in [q for q in A if q.role == "porch"]:
            t, u = reach(m), np.asarray(m.poly.exterior.coords)[:, :2] @ np.array([-fx[1], fx[0]])
            v = np.asarray(body.poly.exterior.coords)[:, :2] @ np.array([-fx[1], fx[0]]) if body is not None else u
            if body is not None and 2.5 < np.ptp(t) < 11 and np.ptp(u) > 9 and np.ptp(u) > .55 * np.ptp(v) and t.max() > max(reach(q).max() for q in A if q is not m) + 2 and m.poly.area > .8 * np.ptp(t) * np.ptp(u):
                A = [q for q in A if q is not m]
                M.__dict__["porch"] = float(t.max() - reach(body).max())
                break
    if j.tags.get("storeys"):
        if near:
            storied.raise_(j, M, j.tags["storeys"], front, [m for m in A if not m.tags.get("piled")])
        A = [m for m in A if not near or not m.tags.get("piled")]
    naves = sorted((m for m in A if m.role in ("nave", "body")), key=lambda m: -m.poly.area)
    done_front = False
    towers = [m for m in A if m.role == "tower"]
    M.__dict__["faces"] = tuple(front / max(float(np.hypot(*front)), 1e-9))
    whole = near and look.arch == 3 and look.buttress and bool(j.tags.get("parts")) and westfront.bays(j, M, A, front / max(float(np.hypot(*front)), 1e-9), look)
    chosen = (0, 0) if whole else westfront.choose(j, A, E, front) if near and not (look.portico and not j.tags.get("parts")) and not any(m.tags.get("between") for m in A) else None
    if chosen and look.arch == 3 and (m := next((m for m in A if id(m) == chosen[0]), None)) is not None and (at := next((q for q in ms.sides(j, A, m, E) if q.i == chosen[1]), None)) is not None:
        # what else was drawn with its end in that plane gets no thick wall of its own there: it would stand in the doors (Segovia, Salamanca)
        veil = shapely.Polygon([o.at(at.a, at.d, u, v) for u, v in ((0, -1.3), (at.L, -1.3), (at.L, 1.3), (0, 1.3))])
        front_high = max(at.eave, at.peak)
        for q in A:  # a tower that rises out of the church right behind that front begins over it (and not one that stands at its side: Bourges)
            if q.role == "tower" and q.foot < ground + 2 and q.eave > front_high + 8 and shapely.intersection(q.poly, veil).area > 1.05 * math.sqrt(q.poly.area) \
                    and shapely.union_all([b.poly for b in A if b.role != "tower" and b.foot < ground + 2 and b.eave > ground + .7 * (at.eave - ground)]).intersection(q.poly).area > .9 * q.poly.area:
                q.foot = front_high - .5
    else:
        veil = None
    hidden = lambda s: veil is not None and s.low < ground + 2.5 and any(veil.contains(shapely.Point(*o.at(s.a, s.d, s.L * t, .1))) for t in (.25, .5, .75))
    for m in A:
        if m.role in ("pole",):
            c = m.poly.centroid
            if m.eave > max((q.peak for q in A if q is not m and q.poly.distance(c) < 0.5), default=ground) - 0.5:
                b = max((q.peak for q in A if q is not m and q.poly.distance(c) < 0.5), default=m.foot)
                if b < ground + 4 < m.eave - 2 and m.foot < ground + 9:  # a slim shaft before the front, drawn from the pavement up: it carries what is above it, and no cross stands before the door
                    r = math.sqrt(m.poly.area) / 2
                    M.box((c.x, c.y), front, (r, r), max(b, m.foot) - .2, m.eave, BLANK)
                    continue
                if sum(q.role == "pole" and abs(q.eave - m.eave) < 3 and q.poly.distance(c) < 16 for q in A) > 2:  # one at each corner: little spikes, and no four crosses of gold (St Mary's in Cracow)
                    o.pinnacle(M, (c.x, c.y), front, .3, b - .2, float(np.clip(m.eave - b, 1.0, 3)))
                else:
                    o.cross(M, (c.x, c.y), b - 0.2, float(np.clip(m.eave - b, 1.5, 6)), (front[1], -front[0]), look.cross)
                m.tags["crossed"] = True
            continue
        if m.role == "column":
            c = m.poly.centroid
            under = max((q.peak for q in A if q is not m and q.role not in ("column", "pole") and q.poly.distance(c) < 1), default=None)
            if under is not None and m.eave > under + 2.5:  # nothing rests on it: a needle on a buttress or a corner, never a pillar
                foot, side = max(m.foot, under - 1.0), math.sqrt(m.poly.area)
                o.pinnacle(M, (c.x, c.y), front, float(np.clip(min(side, (m.eave - foot) / 7), .4, 2.4)), foot, m.eave - foot)
                continue
            if look.arch == 3 and look.buttress or not look.order and not look.portico and any(q.role in ("nave", "body", "aisle") and q.eave > m.eave - 3 and q.poly.distance(c) < 2 for q in A):  # what stands by itself against a pointed church, or against any without an order of columns, is a pier with a spike on it (Burgos)
                foot, side = max(m.foot, ground), float(np.clip(math.sqrt(m.poly.area), .8, 2.4))
                stem = foot + .66 * (m.eave - foot)
                M.box((c.x, c.y), front, (side / 2, side / 2), foot - .5, stem, BLANK)
                o.pinnacle(M, (c.x, c.y), front, side * .9, stem, m.eave - stem)
                continue
            o.column(M, (c.x, c.y), m.foot if m.foot > ground + 1 else ground, m.eave, max(math.sqrt(m.poly.area / math.pi), (m.eave - m.foot) / 20), look.columns, fine=near)
            continue
        if look.arch == 3 and near and .5 < m.poly.area < 17 and m.tags.get("roof_shape") in ("pyramidal", "cone") and m.tags.get("roof_material") in ("copper", "metal", "slate", "lead") and not (m.tags.get("roof_color") and m.tags.get("roof_color") == m.tags.get("facade_color")) and m.peak - m.eave > 1.5 * math.sqrt(m.poly.area):
            # a spire that somebody says is sheathed in copper or slate: plain and sharp, and nothing carved on it (both spires of St. Mary's in Krakow were of brick with leaves)
            ms.sides(j, A, m, E, M, BLANK)
            P, c = ms.corners(m.poly), np.array([m.poly.centroid.x, m.poly.centroid.y])
            P, tip = c + (P - c) * 1.12, max(m.peak, m.eave + 1)
            for p_, q_ in zip(P, np.roll(P, -1, 0)):
                o.pane(M, [(p_[0], m.eave - .1, p_[1]), (q_[0], m.eave - .1, q_[1]), (c[0], tip, c[1])], SHEET, (c[0], m.eave, c[1]))
            if m.poly.area > 8:
                o.cross(M, (c[0], c[1]), tip - .3, 1.8, (front[1], -front[0]), look.cross)
            continue
        if look.arch == 3 and look.buttress and near and 1 < m.poly.area < 17 and m.tags.get("roof_shape") in ("pyramidal", "cone") and m.peak - m.foot > 4 * math.sqrt(m.poly.area):  # a stair turret or a buttress with its spike: of stone to the tip, whatever hat the map gives it
            from . import gothic
            c, w, h = m.poly.centroid, math.sqrt(m.poly.area), m.peak - m.foot
            S = SimpleNamespace(w=lambda u, v: (u, v), y=0.0, e=np.array([1.0, 0.0]))
            spike = min(m.peak - m.eave, 5.5 * w)
            M.box((c.x, c.y), _axis(m.poly), (w / 2, w / 2), m.foot, m.peak - spike - 1.4 * w + .05, BLANK)
            gothic.pinnacle(M, S, c.x, c.y, w * .98, m.peak - spike - 1.4 * w, spike + 1.4 * w, shaft=1.4 * w / (spike + 1.4 * w), leaves=4 if w > 1.4 else 2, turn=roofs.principal(m.poly)[0])
            continue
        if m.role == "tower":
            tower(j, M, A, m, look, front, rng)
            continue
        if m.role == "drum" and m.cap:
            cupola(j, M, A, m, look, front)
            continue
        S = ms.sides(j, A, m, E, M, BLANK)
        party = {(0, s.i) for s in S if s.party}
        eaves = f.eaves if m.role != "deck" else 0.4
        ms.roof(j, M, m, eaves, near, party)
        if m.foot > ground + 1:
            ms.soffit(M, m)
        if not near:
            for s in S:
                if not s.party and s.L > 3 and s.eave - s.low > 3:
                    row_of(M, s, look, m)
            continue
        for s in S:
            if chosen == (id(m), s.i):
                done_front = True
                (westfront.end if look.arch == 3 else westfront.plain)(j, M, A, m, replace(s, low=ground), look, True)
                continue
            if not s.party and s.L > 6 and (free := westfront.clear(j, A, m, s)) < s.low - 2:
                s = replace(s, low=free)
            if s.party or s.L < 0.9 or s.eave - s.low < 1.2:
                continue
            if hidden(s):
                if front_high - ground > .7 * (s.eave - ground):
                    continue
                s = replace(s, low=front_high)
            n = o.out(s.d)
            ahead = n[0] * front[0] + n[1] * front[1]
            gabled = s.peak - s.eave > 0.8
            if m.tags.get("between") and ahead > .35 and s.low < ground + 2.5 and s.L > 2.2 and (w_ := _between(s, *m.tags["between"])) is not None:
                done_front = True
                screen(j, M, s, look, w_)
            elif look.known.get("vaulted") is True and ahead > .9 and not done_front and s.L > 12 and s.low < ground + 2 and s.peak > ground + 20 and (deck := max((q.eave for q in A if q.role == "deck" and q.foot > ground + 4 and q.poly.distance(m.poly) < 1.5), default=0)):  # behind the arches of its porch three doors, and over them, under the gable, three tall lights
                done_front = True
                for k in (-1, 0, 1):
                    u = s.L / 2 + k * s.L * .28
                    foot = shapely.Point(*o.at(s.a, s.d, u, .3)).buffer(.25)
                    off = max([float(((np.asarray(q.poly.exterior.coords)[:, :2] - np.array(s.a)) @ np.array(n)).max()) for q in A if q is not m and q.role in ("nave", "body", "aisle", "transept") and q.eave > deck + 3 and q.poly.intersects(foot)], default=0.0)  # a strip in the middle often stands a hand before the rest
                    at_ = o.at(s.a, s.d, 0, off)
                    o.door(M, at_, s.d, u, 2.6, max(s.low, ground) + .3, 5.4, 2, steps=0, hood=False, y_ground=j.base)
                    o.opening(M, at_, s.d, u, 2.5, deck + 1.6, deck + 1.6 + (.62 if k else .74) * (s.eave - deck), 2, GLASS)
            elif chosen is None and (m.role in ("nave", "body") or m.role == "porch" and m.eave > ground + 9 and s.L > 7) and ahead > 0.9 and not done_front and (gabled or m is naves[0]) and s.L > 0.3 * math.sqrt(m.poly.area) and s.low < ground + 2.5:
                done_front = True
                if westfront.fits(look, s, near) and not look.portico:
                    westfront.end(j, M, A, m, s, look, True)
                else:
                    facade(j, M, A, m, s, look, rng, towers)
            elif m.role == "porch" and not look.known.get("vaulted") is True and ahead > .9 and s.low < ground + 2 and s.L > 2.6 and s.eave - s.low > 3:  # one goes in there
                w = min(s.L * .5, (s.eave - s.low) * .42, 3.6)
                o.door(M, s.a, s.d, s.L / 2, w, max(s.low, ground) + .3, min(w * 1.8, (s.eave - s.low) * .8), look.arch, steps=2, hood=False, y_ground=j.base)
            elif look.known.get("vaulted") is True and ahead > .9 and s.L < 7 and m.role in ("porch", "nave", "body") and m.foot < ground + 2:
                pass  # a strip of that front has its light and its door already
            elif gabled and m.role in ("nave", "body", "transept", "aisle", "chancel", "porch") and westfront.fits(look, s, near):
                if ahead > .9 and (up := getattr(M, "gable", None)) and s.low < up < s.peak - 1:  # its foot is built already, with doors and window and all (westfront.bays)
                    s = replace(s, low=min(up, s.eave - .5))
                westfront.end(j, M, A, m, s, look, False)
            else:
                flank(j, M, m, s, look, gabled, A)
        if m.role == "deck" and look.arch == 2 and not look.order and m.eave - m.foot > 1.5 and ground + 4 < m.foot < ground + 16:
            _porch_arches(M, A, m, S, ground)
        if m.tags.get("cote"):
            _cote(j, M, m, look)
    if near and naves and not towers and not any(m.role == "drum" for m in A):
        m = naves[0]
        if not m.tags.get("cote"):  # a cross where the ridge meets the front
            xy = ms.corners(m.poly)
            k = xy @ front
            q = xy[k > k.max() - 0.5].mean(0)
            o.cross(M, q - front * 0.3, m.peak - 0.1, 1.5, (front[1], -front[0]), look.cross, ball=False)


def row_of(M, s, look, m, y0=None):
    """A wall's windows, as many as its length asks for."""
    y0 = s.low if y0 is None else y0
    H = s.eave - y0
    if H < 2.0 or s.L < 1.5:
        return 0
    bay = float(np.clip(H * 0.62, 2.9, 6.8)) * look.bay
    n = max(1, round(s.L / bay))
    if s.L / n < 1.5:
        return 0
    b = s.L / n
    two = H > 13 and look.tiers
    w = min(b * look.glass, H * 0.30, 3.4)
    if m.role in ("apse",):
        w = min(w, s.L * 0.45)
    if two:
        ms.windows(M, s, y0, y0 + H * 0.56, n, w, H * 0.33, H * 0.13, look.arch)
        ms.windows(M, s, y0 + H * 0.56, s.eave - 0.1, n, w * 0.9, H * 0.2, H * 0.09, look.arch)
    else:
        h = min(H * look.high, w * 5.5)
        ms.windows(M, s, y0, s.eave - 0.1, n, w, h, min(max((H - h) * 0.55, 0.3), 3.7), look.arch)
    return n


def flank(j, M, m, s, look, gabled, A=()):
    """A side wall, an apse's face, a gable's end."""
    H = s.eave - s.low
    a, d = s.a, s.d
    if any(b.contains(shapely.Point(*o.at(a, d, s.L * t, .1))) for b in M.__dict__.get("veiled", ()) for t in (.25, .5, .75)):
        return  # (a great front has been set before it)
    if m.role in ("vestry", "porch") or H < 3.2 and s.L < 9:
        if s.L > 2 and H > 1.9:
            o.opening(M, a, d, s.L / 2, min(0.9, s.L * 0.3), s.low + H * 0.35, s.low + min(H * 0.85, H * 0.35 + 1.5), look.arch, frame=0.12)
        return
    n = 0
    if gabled and s.L > 3.5:  # the far gable, or a transept's: one great window, a small one over it
        w = min(s.L * 0.26, H * 0.36, 4.2)
        y = s.low + H * 0.24
        if look.arch == 3:
            n3 = 3 if w > 1.8 else 1
            if n3 > 1:
                o.lights(M, a, d, s.L / 2, w * 1.2, y, y + min(H * 0.8, w * 3.4), n3, 3)
            else:  # a narrow end of a high wall: a lancet to a storey, never one black slit from top to bottom (Lyon)
                tall = min(H * .55, w * 4.6)
                for k in range(1 if H < 2.6 * tall else 2):
                    o.opening(M, a, d, s.L / 2, w, y + k * 1.45 * tall, y + (1 + k * 1.45) * tall, 3)
        else:
            k = max(1, round(s.L / 7))
            for i in range(k):
                o.opening(M, a, d, s.L * (i + 0.5) / k, min(w, 1.7), y, y + min(H * 0.5, w * 2.8), look.arch, frame=0.16)
        if s.peak - s.eave > 3:
            o.wheel(M, a, d, s.L / 2, s.eave + (s.peak - s.eave) * 0.32, min(0.09 * s.L, (s.peak - s.eave) * 0.16, 1.3), 0 if look.arch != 3 else 6)
    else:
        n = westfront.side(j, M, A, m, s, look) if A and j.near and look.arch == 3 and look.buttress else 0
        n = n or row_of(M, s, look, m)
    f = j.family
    if look.plinth and s.low < j.ground + 1:
        M.ledge(a, o.at(a, d, s.L), j.base - 0.4, s.low + 0.55, 0.12, kind=BLANK, ends=False)  # (of the wall's stone: on falling ground it stands two metres high, and a pale one looked like boards leaning there)
    if f.cornice[0] and not gabled:
        o.cornice(M, [a, o.at(a, d, s.L)], s.eave - 0.06, f.cornice[1], f.cornice[0], kind=TRIM)
        if look.corbels and s.L > 3 and H > 3:
            k = int(s.L / 0.9)
            for i in range(min(k, 60)):
                M.box(o.at(a, d, (i + 0.5) * s.L / k, f.cornice[0] * 0.4), d, (0.13, f.cornice[0] * 0.4), s.eave - f.cornice[1] - 0.32, s.eave - f.cornice[1] + 0.05, TRIM)
    if look.buttress and s.low < j.ground + 1 and H > 4 and n:
        w = float(np.clip(H * 0.075, 0.45, 1.3))
        for i in range(n + 1):
            u = min(max(i * s.L / n, w / 2), s.L - w / 2)
            at, piers = o.at(a, d, u), M.__dict__.setdefault("piers", [])
            if any(math.hypot(at[0] - x, at[1] - z) < 2.6 * w + .4 and abs(d[0] * e[0] + d[1] * e[1]) > .5 for x, z, e in piers):
                continue  # the outline has a jog there: one pier is enough
            piers.append((at[0], at[1], d))
            o.buttress(M, a, d, u, w, w * 1.5, j.base - 0.4, s.eave - 0.2, pin=H * 0.22 if look.pins and H > 11 else 0)
    elif look.strips and n and H > 4:
        for i in range(n + 1):
            u = min(max(i * s.L / n, 0.3), s.L - 0.3)
            o.pilaster(M, a, d, u, 0.55, s.low, s.eave - f.cornice[1], 0.14, rich=False)
    if look.arcade and n and H > 4.5:  # tall blind arches, the habit of Georgia and Armenia
        b = s.L / n
        for i in range(n):
            o.opening(M, a, d, (i + 0.5) * b, b * 0.80, s.low + 0.5, s.eave - 0.4, 2, None, frame=0.16, proud=0.16, sill=False)


def quoins(M, s, y0, y1, w=0.62, h=0.42):
    """Corner stones up a stucco wall."""
    n = int((y1 - y0) / h)
    if n > 26:
        h = (y1 - y0) / 26
        n = 26
    for i in range(n):
        k = w if i % 2 else w * 0.62
        for u in ((0, k), (s.L - k, s.L)):
            M.ledge(o.at(s.a, s.d, u[0]), o.at(s.a, s.d, u[1]), y0 + i * h + 0.02, y0 + (i + 1) * h - 0.02, 0.06, ends=False)


def facade(j, M, A, m, s, look, rng, towers):
    """The end one goes in by."""
    a, d, L, f = s.a, s.d, s.L, j.family
    g, H, G = max(s.low, j.ground), s.eave - max(s.low, j.ground), s.peak - s.eave
    mid = o.at(a, d, L / 2, 0.4)
    held = any(t.poly.buffer(0.3).intersects(shapely.Point(mid)) for t in towers)  # the tower stands in the middle and has the door
    deep = M.__dict__.get("porch", 0)
    if look.portico and L > 8 and (not held or deep > 2.4):
        classical.portico(M, j, a, d, L, g, H * 0.94, look, deep=max(deep - 1, 2.6))
    if look.order and H > 6:
        n = 4 if L < 14 else 6
        for i in range(n):
            at = L * ((.07, .30, .70, .93) if n < 6 else (.05, .17, .32, .68, .83, .95))[i]  # (the middle is broad, for the door and what is over it: evenly set they ran across the round window)
            o.pilaster(M, a, d, at, min(H * 0.085, L * 0.06), g, s.eave - H * 0.12, 0.2)
        o.entablature(M, [a, o.at(a, d, L)], s.eave - H * 0.12, H * 0.12, 0.2, dentils=H > 9)
        if G > 1.5:
            _coping(M, s, 0.55, 0.45)
    elif look.shaped and G > 0.8:
        _shaped(M, s, look, m)
    else:
        _coping(M, s, 0.16 if f.skin in (17, 15) else 0.3, 0.3)
    if look.quoins:
        quoins(M, s, g, s.eave)
    if look.buttress and H > 4:
        w = float(np.clip(H * 0.08, 0.5, 1.5))
        for u in (w / 2, L - w / 2):
            o.buttress(M, a, d, u, w, w * 1.4, j.base - 0.4, s.eave + G * 0.1, pin=max(H * 0.25, 2.0) if look.pins else 0)
    if held:
        return
    grand = look.order and H > 9 and L > 9  # columns on the wall go with a door and a window in frames of their own
    w = float(np.clip((.2 if grand else .17) * L, 1.2, 4.2))
    h = min(w * 2.0, H * 0.52)
    o.door(M, a, d, L / 2, w, g + 0.3, h, look.arch, steps=2, hood=(look.hood or grand) and h < H * 0.5, y_ground=j.base)
    under = [any(t.foot < g + 2 and t.poly.buffer(0.3).intersects(shapely.Point(o.at(a, d, L * u, -1))) for t in towers) for u in (0.2, 0.8)]  # a tower stands there and has its own door and windows
    if L > 17 and H > 9:
        for u, taken in zip((0.19, 0.81), under):
            if taken:
                continue
            o.door(M, a, d, L * u, w * 0.62, g + 0.3, h * 0.72, look.arch, steps=1, y_ground=j.base)
            o.opening(M, a, d, L * u, w * 0.45, g + H * 0.5, g + H * 0.78, look.arch)
    y = g + 0.3 + h + w * (0.55 if look.hood or grand else 0.3)
    room = s.eave + G * 0.5 - y
    if room > 1.4:
        if grand and (high := s.eave - H * .16 - y) > 3.5:
            k = min(L * .2, 3.6)
            y0 = y + high * .16
            o.opening(M, a, d, L / 2, k, y0, y0 + min(high * .78, k * 2.3), 2, frame=.3)
            for u, taken in zip((.245, .755) if L > 14 else (.185, .815), under):
                if not taken:
                    e = min(L * .075, 1.5)
                    for y1 in (g + H * .2, y0):
                        o.opening(M, a, d, L * u, e, y1, y1 + min(e * 2.1, H * .24), 2, frame=.18)
        elif look.rose and room > 3.2 and L > 8:
            r = min(L * 0.15, room * 0.42, 5.5)
            o.wheel(M, a, d, L / 2, y + room * 0.52, r, 12 if r > 1.6 else 8)
        elif look.arch == 3:
            ww = min(L * 0.24, room * 0.5)
            o.lights(M, a, d, L / 2, ww, y, y + room * 0.86, 3 if ww > 1.6 else 1, 3)
        else:
            o.opening(M, a, d, L / 2, min(L * 0.12, 1.8), y + room * 0.12, y + room * 0.12 + min(room * 0.62, 4.2), look.arch, frame=0.2)
            if L > 7 and not look.order and H > 5:
                for u, taken in zip((0.22, 0.78), under):
                    if taken:
                        continue
                    o.opening(M, a, d, L * u, min(L * 0.08, 1.1), g + H * 0.42, g + H * 0.42 + min(H * 0.36, 3.2), look.arch, frame=0.15)
    if G > 3.2 and not look.rose:
        o.wheel(M, a, d, L / 2, s.eave + G * 0.62, min(G * 0.10, 0.8), 0)


def _between(s, a, b) -> float | None:
    """How far a wall's middle lies from the axis between two towers, in halves of the way to either; None if it stands beside them or is hidden."""
    t = (b - a) / max(np.hypot(*(b - a)), .1)
    k = abs(float((np.asarray(o.at(s.a, s.d, s.L / 2)) - (a + b) / 2) @ t)) / (np.hypot(*(b - a)) / 2)
    return k if k < 1.02 else None


def screen(j, M, s, look, off: float):
    """The front of a Baroque church on a square, a wall made for show: one tall order over both floors, a door or a niche below and a window under its own
    gable above in every bay, and a balustrade against the sky. `off`: how far from the axis; the piece that stands on it has the great door and the pediment."""
    a, d, L = s.a, s.d, s.L
    g, y = max(s.low, j.ground), s.eave
    H = y - g
    if H < 7:
        return
    n = max(1, round(L / 4.4))
    n += off < .2 and n > 1 and n % 2 == 0
    b, w = L / n, float(np.clip(H * .062, .55, 1.15))
    foot, top = g + H * .07, y - H * .13
    M.ledge(a, o.at(a, d, L), j.base - .4, foot, .34, ends=False)
    for i in range(n + 1):
        u = float(np.clip(i * b, w * .6, L - w * .6))
        for v in ((u - w * .62, u + w * .62) if 0 < i < n and b > 3.6 * w else (u,)):
            o.pilaster(M, a, d, v, w, foot, top, .26)
    o.entablature(M, [a, o.at(a, d, L)], top, H * .13, .28, dentils=True)
    o.balustrade(M, [o.at(a, d, 0, .1), o.at(a, d, L, .1)], y + .02, h=1.25, fine=j.near, every=b, budget=160)
    main = n // 2 if off < .2 else -1
    for i in range(n):
        u, room = (i + .5) * b, b - 2.6 * w
        if room < .8:
            continue
        ww = float(np.clip(room * .62, .8, 2.4 if i != main else 3.2))
        h = min(ww * 2.05, H * .40)
        if i == main or n > 2 and off < .2 and abs(i - main) == 1:
            o.door(M, a, d, u, ww, foot - H * .05, h, 0, steps=2 if i == main else 1, hood=False, y_ground=j.base)
            classical.aedicule(M, a, d, u, ww * 1.12, foot, h, form=1 if i == main else 2, proud=.42)
        else:
            classical.niche(M, a, d, u, ww * .8, foot + H * .05, min(ww * 1.7, H * .3), seed=i, fine=j.near)
        y0 = g + H * .56
        h = min(ww * 1.55, top - y0 - H * .07)
        if h > 1:
            o.opening(M, a, d, u, ww * .82, y0, y0 + h, 0, GLASS, frame=.1)
            classical.aedicule(M, a, d, u, ww * .86, y0, h, form=2 if i % 2 else 1, proud=.32)
    if main >= 0:
        k = min(L, 3 * b) / 2
        o.pediment(M, o.at(a, d, (main + .5) * b - k), o.at(a, d, (main + .5) * b + k), y, k * .42, .3, .5)


def _coping(M, s, w, h):
    """Stone or board up both slopes of a gable, standing a little proud of wall and roof."""
    G = s.peak - s.eave
    if G < 0.4:
        return
    n = o.out(s.d)
    P = lambda u, y, k: (s.a[0] + s.d[0] * u + n[0] * k, y, s.a[1] + s.d[1] * u + n[1] * k)
    for x0, x1 in ((0.0, s.L / 2), (s.L, s.L / 2)):
        A, C = [(x0, s.eave, k) for k in (w, -0.35)], [(x1, s.peak, k) for k in (w, -0.35)]
        t = 0.28
        o.pane(M, [P(x0, s.eave + t, w), P(x1, s.peak + t, w), P(x1, s.peak + t, -0.35), P(x0, s.eave + t, -0.35)], TRIM, P(s.L / 2, s.eave - 50, 0))
        q = [P(x0, s.eave - h, w), P(x1, s.peak - h, w), P(x1, s.peak + t, w), P(x0, s.eave + t, w)]
        o.pane(M, q, TRIM, P(s.L / 2, s.eave, -5))
        o.pane(M, [P(x0, s.eave - h, 0), P(x1, s.peak - h, 0), P(x1, s.peak - h, w), P(x0, s.eave - h, w)], TRIM, P(s.L / 2, s.peak + 50, 0))
        o.pane(M, [P(x0, s.eave + t, -0.35), P(x1, s.peak + t, -0.35), P(x1, s.peak - 0.1, -0.35), P(x0, s.eave - 0.1, -0.35)], TRIM, P(s.L / 2, s.eave, 5))


def _shaped(M, s, look, m):
    """A gable whose wall rises past the roof in steps and curves, with bells in it: the missions, and half of Latin America."""
    G, L = s.peak - s.eave, s.L
    n = o.out(s.d)
    Y = max(G * 1.12, L * 0.24)
    q = [(0, 0), (0, 0.12), (0.06, 0.16), (0.10, 0.34), (0.17, 0.46), (0.27, 0.50), (0.30, 0.62), (0.34, 0.80), (0.42, 0.95), (0.5, 1.0)]
    q = q + [(1 - x, y) for x, y in q[-2::-1]]
    P = lambda x, y, k: (s.a[0] + s.d[0] * x * L + n[0] * k, s.eave + y * Y, s.a[1] + s.d[1] * x * L + n[1] * k)
    for k, sg in ((0.12, 1), (-0.45, -1)):
        for (x0, y0), (x1, y1) in zip(q, q[1:]):
            if x1 - x0 < 1e-3:
                continue
            f = [P(x0, -0.05, k), P(x1, -0.05, k), P(x1, y1, k), P(x0, y0, k)]
            M.face(f if sg > 0 else f[::-1], (n[0] * sg, 0, n[1] * sg), BLANK, [(x0 * L, 0), (x1 * L, 0), (x1 * L, 1), (x0 * L, 1)])
    for (x0, y0), (x1, y1) in zip(q, q[1:]):
        o.pane(M, [P(x0, y0, 0.24), P(x1, y1, 0.24), P(x1, y1, -0.5), P(x0, y0, -0.5)], TRIM, P(0.5, -3, 0))
        o.pane(M, [P(x0, y0, 0.24), P(x1, y1, 0.24), P(x1, y1 - 0.2 / Y, 0.24), P(x0, y0 - 0.2 / Y, 0.24)], TRIM, P(0.5, 0, -9))
    w = min(L * 0.09, Y * 0.2, 1.3)
    if Y > 2.4:
        o.opening(M, s.a, s.d, L / 2, w, s.eave + Y * 0.44, s.eave + Y * 0.44 + w * 1.7, 2, o=0.12, frame=0.12)


def _cote(j, M, m, look):
    """A little housing for one bell, astride the ridge."""
    c, d = m.tags["cote"]
    y, w = m.peak - 0.25, 0.42 + math.sqrt(m.poly.area) * 0.02
    k = BLANK if look.stone else TRIM
    if look.stone:
        for e in (-1, 1):
            M.box((c[0] - d[1] * e * w, c[1] + d[0] * e * w), d, (w * 0.5, w * 0.32), y, y + w * 3.4, k)
        M.box(c, d, (w * 0.5, w * 1.35), y + w * 2.9, y + w * 3.5, k, under=True)
        o.tent(M, o.square(c, d, w * 0.6, w * 1.45), y + w * 3.5, (c[0], y + w * 4.6, c[1]), TRIM)
        o.lathe(M, c, [(w * 0.42, y + w * 1.6), (w * 0.34, y + w * 1.85), (w * 0.24, y + w * 2.5), (0, y + w * 2.75)], 8, IRON)
    else:
        M.box(c, d, (w, w), y - w, y + w * 1.0, k)
        M.box(c, d, (w * 0.72, w * 0.72), y + w, y + w * 2.6, IRON)
        for p in o.square(c, d, w * 0.86):
            M.box(p, d, (w * 0.13, w * 0.13), y + w, y + w * 2.6, k)
        o.tent(M, o.square(c, d, w), y + w * 2.6, (c[0], y + w * 6, c[1]), PITCHED, over=w * 0.25)
        y += w * 1.4
    o.cross(M, c, y + w * 4.5, 0.9 + w * 0.5, (d[1], -d[0]), look.cross, ball=False)


# ------------------------------------------------------------------------------------------------ towers

def stage(j, M, m, others, front, part="middle", pair=False):
    """One storey of a great pointed tower whose map outline shows its piers, with blind panels, a rail, and a spike on every corner, which hides how the next storey steps back (Vienna's St Stephen).
    No storey is like the next: the `part` "foot" is nearly closed, with one window high up; the "middle" has a tall window with a gable in every face; the "bells" hang behind tall openings side by side."""
    from . import gothic
    P = ms.corners(m.poly)
    side, n = math.sqrt(m.poly.area), len(P)
    y1 = m.eave
    S = SimpleNamespace(w=lambda u, v: (u, v), y=0.0, e=np.array([1.0, 0.0]))
    turn = roofs.principal(m.poly)[0]
    ahead = max(range(n), key=lambda i: float(np.dot(o.out(P[(i + 1) % n] - P[i]), front)))
    for i in range(n):
        a, b = P[i], P[(i + 1) % n]
        W = gothic.Wall(M, S, a, b)
        if W.L < .1:
            continue
        at = shapely.Point(*o.at(a, W.d, W.L / 2, 1.2))
        lo = max([m.foot, j.ground + (1 if W.L < 3 else 4)] + [q.peak if q.kind == roofs.FLAT else q.eave for q in others if q.poly.contains(at)])  # what leans on this face hides its foot
        if lo > y1 - 2:
            W.plate(shapely.box(0, m.foot, W.L, y1), 0, -.9, BLANK)
            continue
        door = None
        if pair and i == ahead and m.foot < j.ground + 2 and W.L > 5 and lo < j.ground + 6 and part == "foot":  # one of two that flank the front of a church: a portal of its own, and carved from the ground up
            w = min(W.L * .42, 3.4)
            door, lo = (W.L / 2, w, j.ground + w * 2.0), j.ground + .4
        rows = max(1, round((y1 - lo) / (1.7 * side))) if y1 - lo > 4 and W.L > .26 * side and W.L > 2.4 else 0
        wall, taken = shapely.box(0, m.foot, W.L, y1), []
        if part != "middle" and rows:
            h, bells = y1 - lo, lo
            if part == "foot":  # (one that the map draws in a single piece, sixty metres high, is three storeys all the same: Zagreb)
                tall = h > 3 * side
                a, bells = (lo + .36 * h, lo + .64 * h) if tall else (lo + .52 * h, y1)
                w = min(W.L * .46, (bells - a) * .42)
                q = (W.L / 2 - w * .72, W.L / 2 + w * .72, a + .10 * (bells - a), a + (.70 if tall else .84) * (bells - a))
                wall = wall.difference(gothic.lancet(W.L / 2, w, q[2], q[3]))
                gothic.window(W, W.L / 2, w, q[2], q[3], 2 if w < 3 else 4, .9)
                if lo > j.ground + 12 and a - lo > .7 * side:  # its foot is hidden behind the church: what stands over the roofs is carved like the storeys above (Bern's was a blank box)
                    z = a - lo
                    v = min(W.L * .46, z * .42)
                    p = (W.L / 2 - v * .72, W.L / 2 + v * .72, lo + .14 * z, lo + .80 * z)
                    wall = wall.difference(gothic.lancet(W.L / 2, v, p[2], p[3]))
                    gothic.window(W, W.L / 2, v, p[2], p[3], 2 if v < 3 else 4, .9)
                    taken += [q, p]
                else:
                    taken += [q, (0, W.L, lo, a - min(.12 * h, 3.5))] if not door else [q, (door[0] - door[1] * .85, door[0] + door[1] * .85, lo, door[2] + door[1] * 1.15)]  # (and below it the bare wall of the foot)
                for y in (a, bells) if tall else (a,):
                    W.ledge(y, .5, .45)
            if bells < y1 - 3:
                many = 2 if W.L < 9 else 3
                w = min(W.L * .74 / many, (y1 - bells) * .3)
                for k in range(many):
                    x = W.L / 2 + (k - (many - 1) / 2) * w * 1.24
                    q = (x - w * .56, x + w * .56, bells + (y1 - bells) * .10, y1 - 1.5 - .06 * (y1 - bells))
                    wall = wall.difference(gothic.lancet(x, w, q[2], q[3]))
                    gothic.window(W, x, w, q[2], q[3], 2, 1.0)
                    gothic.louvres(W, x, w, q[2], q[3], 1.0)
                    taken.append(q)
            rows = 0
        for k in range(rows):
            h, y0 = (y1 - lo) / rows, lo + (y1 - lo) * k / rows
            w = min(W.L * .56, h * .42)
            q = (W.L / 2 - w * .72, W.L / 2 + w * .72, y0 + h * .12, y0 + h * .80)
            wall = wall.difference(gothic.lancet(W.L / 2, w, q[2], q[3]))
            gothic.window(W, W.L / 2, w, q[2], q[3], 2 if w < 3 else 4, .7, gable=w * 1.5 if w < 3 else 0)
            taken.append(q)
        if door:
            x, w, top = door
            D = gothic.Wall(M, SimpleNamespace(w=lambda u, v: (u, v), y=j.ground, e=np.array([1.0, 0.0])), P[i], b)
            wall = wall.difference(gothic.lancet(x, w, m.foot - .2, top, 9))
            westfront._door(D, x, w, top - j.ground, 1.1)
            gothic.gablet(D, x, w * .74, top - j.ground - w * .34, w * 1.35, 0, .4)
        W.plate(wall, 0, -.9, BLANK)
        if W.L > (.42 * side if part == "foot" else 1.1) and y1 - lo > 3 and (m.tags.get("carries") or "stone" in str(j.tags.get("facade_material")) or not _bricks(j.family)):  # (a buttress at the foot is a plain block, and bricklayers left the wall between two windows bare)
            gothic.clad(W, .1, W.L - .1, lo + .3, y1 - .7, taken, step=max(.9, W.L / 7), proud=.16)
    if m.foot < j.ground + 2 and not (pair and part == "foot"):
        i = ahead
        a, L = P[i], math.hypot(*(P[(i + 1) % n] - P[i]))
        if L > 3:
            w = min(L * .45, 3.6)
            o.door(M, a, (P[(i + 1) % n] - a) / L, L / 2, w, j.ground + .25, w * 1.9, 3, steps=2, hood=True, y_ground=j.base)
    M.level([tuple(p) for p in P], y1, LEVEL)
    o.moulding(M, P, [(0, y1 - .5), (.3, y1 - .25), (.34, y1 - .02), (.05, y1 + .06), (.05, y1 + 1.0), (-.25, y1 + 1.0), (-.25, y1)], closed=True)
    c = np.array([m.poly.centroid.x, m.poly.centroid.y])
    before, after = P - np.roll(P, 1, 0), np.roll(P, -1, 0) - P
    cross = before[:, 0] * after[:, 1] - before[:, 1] * after[:, 0]
    way = np.sign(np.sum(P[:, 0] * np.roll(P[:, 1], -1) - P[:, 1] * np.roll(P[:, 0], -1)))
    out = [p for p, x, u, v in zip(P, cross, before, after) if x * way > .5 * math.hypot(*u) * math.hypot(*v)]
    kept = []
    for p in sorted(out, key=lambda p: -math.hypot(*(p - c))):
        p = p + (c - p) / max(math.hypot(*(c - p)), .1) * side * .05
        if all(math.hypot(*(p - q)) > side * .15 for q in kept):
            kept.append(p)
            gothic.pinnacle(M, S, p[0], p[1], side * .11, y1 - .3, side * (.85 if math.hypot(*(p - c)) > .5 * side else .6), turn=turn)


def _bricks(f) -> bool:
    """Of brick, or as red as that where the map gives only the color."""
    r, g, b = (int(f.walls[0][i:i + 2], 16) for i in (1, 3, 5))
    return f.skin == fa.BRICK or r - b > 48 and r - g > 38


def _lace(j, M, m, P, c, side, at=None):
    """The top of a great minster's tower: eight tall arches with the sky behind them, and a spire of pierced stone (Freiburg's, Ulm's)."""
    from . import gothic
    S = SimpleNamespace(w=lambda u, v: (u, v), y=0.0, e=np.array([1.0, 0.0]))
    turn, r = roofs.principal(m.poly)[0], side / 2 * 1.04
    S.e = np.array([math.cos(turn), math.sin(turn)])
    S.w = lambda u, v: (c[0] + S.e[0] * u - S.e[1] * v, c[1] + S.e[1] * u + S.e[0] * v)
    tall = max(m.eave - m.foot, 1.2 * side)
    foot = m.eave - tall
    if at:  # over the square walls, not in place of their top
        foot, tall = at
        M.level([tuple(p) for p in P], foot, LEVEL)
    gothic.openwork(M, S, 0, 0, r, foot, tall, m.peak, True, tracing=True, holes=True)
    for i in range(4):  # what a square leaves over at its corners is a spike as high as the arches
        t = math.pi / 4 + i * math.pi / 2
        gothic.pinnacle(M, S, r * 1.22 * math.cos(t), r * 1.22 * math.sin(t), side * .15, foot - .5, tall * 1.12, leaves=5)


def tower(j, M, A, m, look, front, rng):
    """A shaft with strings, corner work, openings for the bells and a clock, and its cap."""
    near = j.near
    if near and look.arch == 3 and m.poly.area > 60 and m.foot < j.ground + 2 and m.eave - j.ground > 32 and ms.compact(m.poly) < .5:  # an outline that goes round every shaft of its corner piers (Ghent's St. Bavo)
        hull, square = m.poly.convex_hull, shapely.oriented_envelope(m.poly)
        m.poly = square if hull.area > .93 * square.area else hull.simplify(.5)  # (four walls whose corners the piers cut off are four walls: Delft)
    P = ms.corners(m.poly)
    if m.tags.get("stage") and m.tags.get("carries") and look.arch == 3 and near and len(P) != 8 and math.sqrt(m.poly.area) > 5:
        c = m.poly.centroid
        pile = sorted((q for q in A if q.tags.get("stage") and q.tags.get("carries") and q.poly.distance(c) < 1), key=lambda q: q.eave)
        part = "bells" if len(pile) > 1 and m is pile[-1] else "foot" if m is pile[0] and m.foot < j.ground + 2 and m.eave - m.foot > 1.4 * math.sqrt(m.poly.area) else "middle"
        return stage(j, M, m, [q for q in A if q is not m and q.foot < m.eave - 4 and q.role not in ("pole", "column") and q.poly.distance(m.poly) < 2], front, part, pair=any(q is not m and q.role == "tower" and q.foot < j.ground + 2 and .7 < q.poly.area / m.poly.area < 1.4 and 2 < q.poly.distance(m.poly) < 3 * math.sqrt(m.poly.area) for q in A))
    c = np.array([m.poly.centroid.x, m.poly.centroid.y])
    side = math.sqrt(m.poly.area)
    ground, y1 = j.ground, m.eave
    if look.arch == 3 and look.buttress and near and not m.tags.get("carries") and m.foot < ground + 2 and 5.5 < side < 20 and y1 - ground > max(3.1 * side, 32) and len(P) < 40 and ms.compact(m.poly) > .6:
        # one tall box on the map, and in truth a bare foot, a great window and the chamber of the bells (Tours, Brussels, Nantes)
        stage(j, M, m, [q for q in A if q is not m and q.foot < m.eave - 4 and q.role not in ("pole", "column") and q.poly.distance(m.poly) < 2], front, "foot", pair=any(q is not m and q.role == "tower" and q.foot < ground + 2 and .7 < q.poly.area / m.poly.area < 1.4 and 2 < q.poly.distance(m.poly) < 3 * side for q in A))
        if m.cap or m.kind != roofs.FLAT:
            cap(j, M, m, P, c, look, front, near)
        return
    H = y1 - ground
    round_ = ms.rounded(m.poly) and len(P) > 7
    if look.lace and side > 5 and m.cap and m.rise > 2 * side and m.peak - ground > 84 and near and m.foot > ground + 20:
        return _lace(j, M, m, P, c, side)
    if round_ and look.arch == 3:  # the masons of the pointed arch built with eight sides, whatever circle the map draws (Budapest's spire, Vienna's two old towers)
        r, t0 = math.sqrt(m.poly.area / (2 * math.sqrt(2))), roofs.principal(m.poly)[0] + math.pi / 8
        P, round_ = np.array([c + r * np.array([math.cos(t0 + i * math.pi / 4), math.sin(t0 + i * math.pi / 4)]) for i in range(8)]), False
        turn = lambda q: float(np.sum(q[:, 0] * np.roll(q[:, 1], -1) - q[:, 1] * np.roll(q[:, 0], -1)))
        P = P if turn(P) * turn(ms.corners(m.poly)) > 0 else P[::-1]
    others = [q for q in A if q is not m and q.role not in ("column", "pole", "tower") and q.poly.distance(shapely.Point(c)) < side and not (m.foot > ground + 20 and q.poly.area < .1 * m.poly.area)]
    clear = max([m.foot, ground] + [q.peak for q in others if q.peak < y1 and not (q.role == "deck" and q.foot > m.foot + 1)])  # where it leaves the roofs behind
    k = TRIM if look.white else BLANK
    if not m.cap and m.kind != roofs.FLAT:  # the map gave it a plain roof of its own
        S = ms.sides(j, A, m, None, M, k)
        ms.roof(j, M, m, 0.25, near)
    elif round_:
        r = math.sqrt(m.poly.area / math.pi)
        o.lathe(M, c, [(r, m.foot), (r * 0.985, y1)], o.sides_for(r, near), k)
        o.lathe(M, c, [(r, y1 - 0.5), (r * 1.08, y1 - 0.25), (r * 1.08, y1), (0, y1 + 0.02)], o.sides_for(r, near), TRIM, crease=0.3)
        S = []
    else:
        q = P if len(P) == 4 else np.array(o.square(c, _axis(m.poly), side / 2)) if len(P) > 4 and ms.compact(m.poly) > 0.74 and len(P) < 7 else P
        for i in range(len(q)):
            M.upright(q[i], q[(i + 1) % len(q)], m.foot, y1, y1, k)
        P = q
        S = []
    # the stage where the bells hang
    tells = look.clock and side > 2.3 and m.cap != "needle" and not m.tags.get("lower") and near
    dial = .4 * side if tells and look.arch == 3 and len(P) == 8 and not round_ and m.foot > ground + 20 and y1 - m.foot > 1.3 * side else 0.0  # over the bells, where a storey leaves room for it
    y1 -= dial
    bell = float(np.clip(side * 1.15, 2.2, max(2.3, min(0.34 * H, y1 - clear, .85 * (y1 - m.foot))))) if y1 - clear > 2.2 else 0
    if look.arch == 3 and len(P) == 8 and not round_:
        bell = min(bell, .8 * side)
    e = [(P[i], P[(i + 1) % len(P)]) for i in range(len(P))]
    faces = [(a, (b - a) / math.hypot(*(b - a)), math.hypot(*(b - a))) for a, b in e if math.hypot(*(b - a)) > 0.45 * side] if not round_ else []
    if near:
        lines = [y for y in ([y1 - bell - 0.1] if bell else []) + ([ground + (y1 - bell - ground) * 0.5] if H > 6 * side * 0.6 else [])]
        for y in lines:
            o.moulding(M, P, [(0, y - 0.22), (0.14, y - 0.12), (0.18, y), (0, y + 0.08)], closed=True) if not round_ else None
        if look.quoins and not round_ and not look.white:
            held = max((q.eave for q in A if q is not m and q.role in ("nave", "body") and q.poly.area > 3 * m.poly.area and q.eave < y1 - 4 and q.poly.buffer(.4).intersection(m.poly).area > .8 * m.poly.area), default=ground)  # its corners show from the roof up (they had stood in the church's door)
            for a, d, L in faces:
                quoins(M, ms.Side(tuple(a), tuple(d), L, held, y1, y1, False, 0, 0), held, y1 - 0.4, w=min(0.7, side * 0.16), h=max(0.42, H / 26))
        if look.buttress and side > 4 and not round_ and m.cap != "stages":
            for a, d, L in faces:
                w = side * (0.15 if len(P) < 6 else .08)
                for u in (w / 2, L - w / 2):
                    o.buttress(M, a, d, u, w, w * 1.2, j.base - 0.4 if m.foot < ground + 2 else m.foot, y1 - bell * 0.4)
    if bell:
        for a, d, L in faces:
            y0 = y1 - bell + 0.25
            if look.bells > 1 and near:
                many = look.bells if L > 2.8 else 2
                o.lights(M, a, d, L / 2, L * 0.62, y0 + bell * 0.10, y0 + bell * 0.72, many, look.arch)
            else:
                w = min(L * 0.38, bell * 0.5)
                o.opening(M, a, d, L / 2, w, y0 + bell * 0.10, y0 + min(bell * 0.78, w * 2.6), look.arch, frame=w * 0.13, fine=near, slats=5 if near and look.arch != 0 and not look.open else 0)
        if round_:
            r = math.sqrt(m.poly.area / math.pi)
            for i in range(8):
                t = i * o.TAU / 8
                d = (math.sin(t), -math.cos(t))
                o.opening(M, (c[0] + math.cos(t) * r, c[1] + math.sin(t) * r), d, 0, r * 0.42, y1 - bell * 0.85, y1 - bell * 0.25, look.arch, frame=0.12, fine=near)
    if look.arch == 3 and len(P) == 8 and not round_:  # storey over storey of tall lights, as high as it stands clear of the roofs
        room = y1 - bell - .4 - clear
        many = int(np.clip(round(room / (1.15 * side)), 0, 4))
        for i in range(many):
            y0, dy = clear + room * i / many, room / many
            for a, d, L in faces:
                if near:
                    o.lights(M, a, d, L / 2, L * .5, y0 + dy * .2, y0 + dy * .84, 2, look.arch)
                else:
                    o.opening(M, a, d, L / 2, L * .4, y0 + dy * .2, y0 + dy * .84, look.arch, fine=False)
            if near:
                o.moulding(M, P, [(0, y0 + dy - .25), (.16, y0 + dy - .12), (.2, y0 + dy), (0, y0 + dy + .1)], closed=True)
    if not near:
        cap(j, M, m, P, c, look, front, False)
        return
    if faces:
        a, d, L = max(faces, key=lambda t: float(np.dot(o.out(t[1]), front)))
        inside = any(q.poly.contains(shapely.Point(*o.at(a, d, L / 2, 0.4))) for q in others)
        first = min(y1 - bell - ground - 1, 2.1 * L)
        if not inside and m.foot < ground + 2 and look.arch == 3 and L > 5 and first > 8 and m.cap != "stages":  # the way in, under a great window
            westfront.end(j, M, others, m, ms.Side(tuple(a), tuple(d), L, ground, y1, y1, False, 0, 0), look, True, upto=first)
            clear = max(clear, ground + first)
        elif not inside and m.foot < ground + 2 and not any(q.role == "body" and q.eave > ground + 8 and q.poly.area > 4 * m.poly.area and q.poly.buffer(.3).contains(shapely.Point(*o.at(a, d, L / 2, -.4)))
                                                            and abs((c[0] - q.poly.centroid.x) * d[0] + (c[1] - q.poly.centroid.y) * d[1]) < 3 for q in A):  # the way in (if it stands in the middle of the front, that has its own), and slits lighting the stair
            w = min(L * 0.36, 2.2)
            o.door(M, a, d, L / 2, w, ground + 0.25, min(w * 2.1, H * 0.3), look.arch, steps=2, hood=look.hood, y_ground=j.base)
        gap = y1 - bell - max(clear if inside or clear >= ground + first else ground + 5, ground + 5)
        for i in range(int(min(3, gap // 4.5))):
            o.opening(M, a, d, L / 2, min(0.7, L * 0.14), y1 - bell - gap + gap * (i + 0.45) / max(1, int(min(3, gap // 4.5))), y1 - bell - gap + gap * (i + 0.45) / max(1, int(min(3, gap // 4.5))) + 1.5, look.arch, frame=0.1)
        below = any(q is not m and q.role == "tower" and q.eave < m.foot + 3 and q.eave - q.foot > 12 and not q.tags.get("lower") and q.poly.centroid.distance(m.poly.centroid) < .4 * side for q in A)  # (Delft's great tower told the time three times over, storey by storey)
        if tells and not below and not any(q is not m and q.role == "tower" and q.peak > m.peak + 4 and q.foot < m.eave - 3 for q in A):  # (one clock is enough: on the tallest)
            r = min(side * 0.2, 0.4 * faces[0][2]) if len(P) == 8 else side * 0.2
            y = y1 + dial * .48 if dial else y1 - bell - r * 1.35
            for a, d, L in faces:
                if len(P) == 8 and abs(np.dot(o.out(d), front)) < .95 and abs(np.dot(o.out(d), (front[1], -front[0]))) < .95:
                    continue  # (four of its eight faces have one)
                if y - r > (clear if not np.dot(o.out(d), front) > 0.9 else ground + 4):
                    o.clock(M, o.at(a, d, L / 2, 0.02), d, y, r, dark=look.dark)
    cap(j, M, m, P, c, look, front, True)


def _axis(poly):
    a = roofs.principal(poly)[0]
    return math.cos(a), math.sin(a)


def cap(j, M, m, P, c, look, front, near):
    """What a tower ends in. P is its outline at the top."""
    y, h, side = m.eave, m.rise, math.sqrt(m.poly.area)
    kind = m.cap
    if kind is None:
        if m.kind != roofs.FLAT:
            return
        kind = look.cap if look.cap in ("flat", "none") else "flat"
    n = len(P)
    skin = BLANK if m.tags.get("carved") or look.known.get("vaulted") or look.arch == 3 and m.tags.get("roof_color") and m.tags.get("roof_color") == m.tags.get("facade_color") else SHEET if look.sheet and not (look.tiled and kind == "pyramid") else PITCHED
    d = (P[1] - P[0]) / math.hypot(*(P[1] - P[0])) if n == 4 else np.array(_axis(m.poly))
    arms = (front[1], -front[0])
    tip, lip = y + h, float(np.clip(side * 0.07, 0.15, 0.5))
    sharp = n if n != 4 else 8
    q8 = o.ngon(c, side / 2 * 1.02, 8, math.atan2(d[1], d[0]) + math.pi / 8)
    H = max(1.2, min(side * 0.42, 3.2))
    if kind == "flat":
        M.level([tuple(p) for p in P], y, LEVEL)
        if m.tags.get("carries"):  # the next stage stands on it
            if near and side > 3:
                o.cornice(M, P, y + .05, .45, .28, closed=True)
            return
        if near and look.crown:
            o.battlements(M, P, y + 0.1, h=max(1.1, side * 0.17), step=max(0.9, side / 5.5))
            if look.pins:
                for p in P:
                    o.pinnacle(M, p + (c - p) * 0.06, d, side * 0.12, y, side * 0.62)
        else:
            o.cornice(M, P, y + 0.3, 0.6, 0.3, closed=True)
            o.moulding(M, P, [(0.02, y + 0.2), (0.02, y + 0.9), (-0.3, y + 0.9), (-0.3, y)], closed=True)
        return
    told = m.tags.get("roof_color")
    if look.arch == 3 and near and look.known.get("pierced") and h > 1.6 * side and side > 5 and kind != "flat":
        return _lace(j, M, m, P, c, side, (y, min(.8 * side, .34 * h)))
    bare = (getattr(j, "where", "") in ("iberia", "italy") or getattr(j, "where", "") in ("france", "britain") and j.poly.area > 2400) and h > 1.7 * side and side > 4 and j.family.skin == fa.ASHLAR and not told and not m.tags.get("roof_material")  # (no round tile stays on a slope so steep: Barcelona's spire stood under a red cone)
    if look.arch == 3 and near and (bare or told and told == m.tags.get("facade_color")) and h > 1.6 * side and side > 2 and kind in ("broach", "needle", "helm", "cone", "spire", "pyramid"):
        # said to be of one color with its walls: masons' work to the tip, a gable on every face and leaves up the edges (Vienna's two old towers stood under gray slate)
        from . import gothic
        Q = P if n in (4, 8) else o.ngon(c, side / 2 * 1.06, 8, math.atan2(d[1], d[0]) + math.pi / 8)
        for p, q in zip(Q, np.roll(Q, -1, 0)):
            o.pane(M, [(p[0], y, p[1]), (q[0], y, q[1]), (c[0], tip, c[1])], BLANK, (c[0], y, c[1]))
            e, L = (q - p) / math.hypot(*(q - p)), math.hypot(*(q - p))
            w, at = np.array(o.out(e)), (p + q) / 2
            if (at - c) @ w < 0:
                w = -w
            g = min(1.5 * L, .3 * h)
            a, b, t = p + w * .12, q + w * .12, at + w * .12
            for A_, B_, T_ in (((a[0], y, a[1]), (b[0], y, b[1]), (t[0], y + g, t[1])),):
                o.pane(M, [A_, B_, T_], TRIM, (c[0], y, c[1]))
                o.pane(M, [A_, T_, (c[0], y + g, c[1])], TRIM, (at[0], y - 1, at[1]))
                o.pane(M, [B_, T_, (c[0], y + g, c[1])], TRIM, (at[0], y - 1, at[1]))
            way = (p - c) / math.hypot(*(p - c))
            for f in np.linspace(.16, .9, max(5, int(h / 2))):
                gothic.leaf(M, tuple(c + (p - c) * (1 - f)), y + h * f, float(np.clip(side * .07, .25, .6)), way)
        gothic.flower(M, c, tip - .5, min(side * .22, 1.4))
        return
    if kind in ("needle", "helm") and n == 4:
        # a gable on each face, and between them the spire's eight sides, drawn in fast at first
        g = min(side * (0.62 if kind == "needle" else 0.8), h * 0.34)
        G = [(p + P[(i + 1) % 4]) / 2 for i, p in enumerate(P)]
        k = lip * 0.6
        out4 = P + (P - c) / np.linalg.norm(P - c, axis=1)[:, None] * k * 1.6
        for i in range(4):
            a, b = P[i], P[(i + 1) % 4]
            nn = o.out((b - a) / math.hypot(*(b - a)))
            M.face([(a[0], y, a[1]), (b[0], y, b[1]), (G[i][0], y + g, G[i][1])], (nn[0], 0, nn[1]), BLANK if not look.white else TRIM, [(1, 0), (1 + side, 0), (1 + side / 2, 1)])
            if near and look.clock and side > 2.2:
                o.clock(M, o.at(a, (b - a) / math.hypot(*(b - a)), side / 2, 0.03), (b - a) / math.hypot(*(b - a)), y + g * 0.30 - side * 0.04, side * 0.19)
        Go = [q + (q - c) / np.linalg.norm(q - c) * k for q in G]
        if kind == "helm":
            for i in range(4):
                p, g0, g1 = out4[i], Go[i - 1], Go[i]
                o.pane(M, [(p[0], y - k, p[1]), (g1[0], y + g, g1[1]), (c[0], tip, c[1]), (g0[0], y + g, g0[1])], skin, (c[0], y, c[1]))
        else:
            r1 = side * 0.30
            y2 = y + g + (tip - y - g) * 0.16
            U = [c + (q - c) / np.linalg.norm(q - c) * r1 for q in G]
            V = [c + (q - c) / np.linalg.norm(q - c) * r1 for q in P]
            t3 = lambda p, yy: (p[0], yy, p[1])
            for i in range(4):
                p = out4[i]
                for gg, uu in ((Go[i], U[i]), (Go[i - 1], U[i - 1])):
                    o.pane(M, [t3(p, y - k), t3(gg, y + g), t3(uu, y2)], skin, t3(c, y))
                    o.pane(M, [t3(p, y - k), t3(uu, y2), t3(V[i], y2)], skin, t3(c, y))
                    o.pane(M, [t3(uu, y2), t3(V[i], y2), t3(c, tip)], skin, t3(c, y2))
        if near:
            for i in range(4):  # a lip up the gables
                a, b = P[i], P[(i + 1) % 4]
                dd = (b - a) / math.hypot(*(b - a))
                _coping(M, ms.Side(tuple(a), tuple(dd), side, y, y, y + g, False, 0, 0), 0.10, 0.16)
    elif kind in ("broach", "spire", "steeple", "needle", "helm"):
        base = y
        inset = look.arch == 3 and n == 8 and side > 5 and y > j.ground + 30 and h > 1.6 * side  # the spire of a great tower stands in from its last storey, behind a rail with pinnacles (Delft)
        kind = "spire" if inset else kind
        w = side / 2
        if kind == "steeple":  # the New England way: a box, an open stage for the bell, a small drum, a needle
            t = h * 0.24
            o.cornice(M, P, y + 0.05, 0.5, 0.35, closed=True)
            M.level([tuple(p) for p in P], y, LEVEL)
            for p in P:
                o.finial(M, p + (c - p) * 0.12, y, side * 0.28)
            w1 = w * 0.78
            for p in o.square(c, d, w1 * 0.84):
                M.box(p, d, (w1 * 0.16, w1 * 0.16), y, y + t, TRIM)
            M.box(c, d, (w1 * 0.55, w1 * 0.55), y, y + t * 0.95, IRON)
            q1 = o.square(c, d, w1)
            o.slab(M, q1, y + t * 0.86, y + t, TRIM)
            o.cornice(M, q1, y + t + 0.05, 0.3, 0.25, closed=True)
            r, t2 = w1 * 0.72, h * 0.14
            q2 = o.ngon(c, r, 8, math.atan2(d[1], d[0]) + math.pi / 8)
            o.slab(M, q2, y + t, y + t + t2, TRIM)
            if near:
                for i in range(8):
                    a, b = np.array(q2[i]), np.array(q2[(i + 1) % 8])
                    l = math.hypot(*(b - a))
                    o.opening(M, a, (b - a) / l, l / 2, l * 0.45, y + t + t2 * 0.18, y + t + t2 * 0.8, 2, frame=0.05, proud=0.05, sill=False)
            o.cornice(M, q2, y + t + t2, 0.22, 0.2, closed=True)
            base, q = y + t + t2, o.ngon(c, r * 0.92, 8, math.atan2(d[1], d[0]) + math.pi / 8)
        elif kind == "spire":  # behind a parapet with a spike at each corner
            M.level([tuple(p) for p in P], y, LEVEL)
            o.moulding(M, P, [(0, y - 0.3), (0.18, y - 0.1), (0.18, y + 0.15), (0.05, y + 0.2), (0.05, y + 0.9), (-0.25, y + 0.9), (-0.25, y)], closed=True)
            if near:
                for p in P:
                    o.pinnacle(M, p + (c - p) * 0.09, d, side * 0.13, y, side * 0.75)
            q = P + (c - P) * .27 if inset else o.ngon(c, w * 0.94, 8, math.atan2(d[1], d[0]) + math.pi / 8)
        else:
            q = q8 if n == 4 else P
            if n == 4:  # half pyramids fill the square's corners
                o.moulding(M, P, [(0, y - 0.25), (lip, y - 0.1), (lip, y + 0.02), (-0.1, y + 0.05)], closed=True)
                for p in P:
                    e = (c - p) / np.linalg.norm(c - p)
                    f = np.array([-e[1], e[0]])
                    t = side * 0.30
                    a, b = p + (e + f) / math.sqrt(2) * t, p + (e - f) / math.sqrt(2) * t
                    z = p + e * side * 0.27
                    for s0, s1 in ((p, a), (p, b)):
                        o.pane(M, [(s0[0], y, s0[1]), (s1[0], y, s1[1]), (z[0], y + side * 0.55, z[1])], skin, (c[0], y - 1, c[1]))
        o.tent(M, q, base, (c[0], tip, c[1]), skin, over=0.0 if kind != "steeple" else 0.12)
        if near and kind == "spire" and side > 3.5:  # small windows low on it
            for i in range(0, 8, 2):
                a, b = np.array(q[i]), np.array(q[(i + 1) % 8])
                mid, dd = (a + b) / 2, (b - a) / math.hypot(*(b - a))
                k = 0.2
                z = mid + (c - mid) * k
                yy = base + (tip - base) * k
                l = side * 0.16
                M.box(z, dd, (l / 2, l * 0.35), yy - l * 0.5, yy + l, BLANK)
                o.tent(M, o.square(z, dd, l * 0.6, l * 0.5), yy + l, (z[0], yy + l * 2.4, z[1]), skin)
    elif kind == "pyramid":
        o.cornice(M, P, y, min(0.5, side * 0.1), lip + 0.1, closed=True)
        o.tent(M, P, y, (c[0], tip, c[1]), skin, over=lip + 0.2, y_over=y + 0.02)
    elif kind == "cone" and n == 8:
        o.tent(M, P, y, (c[0], tip, c[1]), skin, over=lip)
    elif kind == "cone":
        r = side / math.sqrt(math.pi)
        o.lathe(M, c, [(r * 1.12, y), (0.0, tip)], o.sides_for(r, near), skin)
    elif kind in ("onion", "baroque"):
        o.cornice(M, P, y + 0.05, min(0.6, side * 0.12), lip + 0.1, closed=True)
        w = side / 2
        N = max(16, o.sides_for(w, near))
        if kind == "baroque" or h > 2.4 * side:  # a bell curve, an open lantern, and the onion on that
            a = h * 0.30
            o.tent(M, P, y, (c[0], y + a * 0.75, c[1]), skin, over=lip)
            o.lathe(M, c, [(w * 1.02, y + 0.05), (w * 0.98, y + a * 0.3), (w * 0.8, y + a * 0.62), (w * 0.5, y + a * 0.86), (w * 0.44, y + a)], N, skin)
            b = o.lantern(M, c, w * 0.40, y + a * 0.98, h * 0.42, 8, skin, near, bulb=True)
            tip = b
        else:
            a = h * 0.10
            o.tent(M, P, y, (c[0], y + a * 2.6, c[1]), skin, over=lip)
            o.lathe(M, c, o.onion_profile(w * 0.80, y + a, h - a), N, skin)
    elif kind == "stages":  # storeys with bells, each narrower than the one below, a little dome and a figure over all: what Andalusia set on the towers of its old mosques
        M.level([tuple(p) for p in P], y, LEVEL)
        o.cornice(M, P, y + .05, .6, .45, closed=True)
        ax, w, y0 = (d if n == 4 else np.array(_axis(m.poly))), side / 2, y
        for k, (wide, tall) in enumerate(((.66, .34), (.46, .26), (.30, .18))):
            q, y2 = o.square(c, ax, w * wide), y0 + h * tall
            o.slab(M, q, y0, y2, BLANK)
            for i in range(4):
                a, b = np.array(q[i]), np.array(q[(i + 1) % 4])
                L = math.hypot(*(b - a))
                o.lights(M, a, (b - a) / L, L / 2, L * .62, y0 + (y2 - y0) * .22, y0 + (y2 - y0) * .80, 3 if k == 0 else 1, 2, fine=near)
            o.cornice(M, q, y2 + .03, .4 * wide, .5 * wide, closed=True)
            if near:
                for p in (P if k == 0 else o.square(c, ax, w * was)):
                    o.finial(M, np.array(p) + (c - np.array(p)) * .08, y0, side * .11)
            was, y0 = wide, y2
        r = w * .24
        o.lathe(M, c, o.dome_profile(r, y0, r * 1.1, 6), 12, TRIM)
        o.lathe(M, c, [(r * .22, y0 + r), (r * .30, y0 + r * 1.4), (r * .42, tip - (tip - y0 - r) * .5), (r * .30, tip - (tip - y0 - r) * .22), (r * .16, tip - (tip - y0 - r) * .16), (0, tip)], 8, IRON)
        return
    elif kind == "dome" and m.tags.get("pointed"):  # drawn up into a point, as a flame is
        r, h = side * .47, max(h, side * 1.75)
        tip = y + h
        o.cornice(M, P, y + 0.05, min(0.5, side * 0.09), lip + 0.12, closed=True)
        M.level([tuple(p) for p in P], y, LEVEL)
        o.lathe(M, c, [(r * k, y + h * t) for k, t in ((1, 0), (1.0, .07), (.98, .17), (.92, .28), (.81, .39), (.65, .50), (.47, .61), (.31, .71), (.19, .81), (.09, .91), (0.0, 1.0))], max(16, o.sides_for(r, near)), skin)
    elif kind == "dome":
        w = side / 2
        o.cornice(M, P, y + 0.05, min(0.7, side * 0.12), lip + 0.15, closed=True)
        M.level([tuple(p) for p in P], y, LEVEL)
        r = w * 0.92
        t = min(h * 0.15, w * 0.3)
        o.lathe(M, c, [(r, y), (r, y + t)], o.sides_for(r, near), TRIM)
        lamp = h * 0.36 if near and h > 1.2 * w else 0
        rise = h - lamp - t
        pr = o.dome_profile(r, y + t, rise, 8, r * 0.22 if lamp else 0)
        o.lathe(M, c, pr, max(16, o.sides_for(r, near)), skin)
        if near and look.ribs:
            o.ribs(M, c, pr, 8, r * 0.07, TRIM, proud=0.06)
        if lamp:
            o.lantern(M, c, r * 0.24, y + t + rise, lamp, 6, skin, near)
        if near and n == 4:
            for p in P:
                o.finial(M, p + (c - p) * 0.1, y, side * 0.26)
    else:
        o.tent(M, P, y, (c[0], tip, c[1]), skin, over=lip)
    crossed = any(q for q in [m.tags.get("crossed")])
    if near and not crossed:
        k = float(np.clip(side * 0.32, 0.9, 2.6))
        if look.cock:
            o.vane(M, c, tip - 0.1, k)
        else:
            o.cross(M, c, tip - k * 0.08, k, arms, look.cross)


def _porch_arches(M, A, m, S, ground) -> None:
    """A porch of round-arched times stands on arches, not on a beam: between each two of its piers the wall comes down in a half circle."""
    from types import SimpleNamespace
    from . import gothic
    W0 = SimpleNamespace(w=lambda u, v: (u, v), y=0.0, e=np.array([1.0, 0.0]))
    piers = [np.asarray(q.poly.exterior.coords)[:, :2] for q in A if q is not m and q.foot < ground + 1 and q.eave > m.foot - 1.5 and q.poly.distance(m.poly) < .3]
    for s in S:
        if s.party or s.L < 4:
            continue
        taken = [(0.0, 0.0), (s.L, s.L)]
        for q in piers:
            u, off = (q - np.array(s.a)) @ np.array(s.d), (q - np.array(s.a)) @ np.array(o.out(s.d))
            if off.max() > -1.5 and u.max() > 0 and u.min() < s.L:
                taken.append((max(u.min(), 0.0), min(u.max(), s.L)))
        taken.sort()
        W, far = gothic.Wall(M, W0, s.a, o.at(s.a, s.d, s.L)), 0.0
        for a, b in taken:
            r = (a - far) / 2
            if 1.2 < r < min(5.0, (m.foot - ground) * .7):
                t = np.linspace(0, math.pi, 15)
                arc = [(far + r - r * math.cos(k), m.foot - .35 - r + r * math.sin(k)) for k in t]
                W.plate(shapely.Polygon([*arc, (a, m.foot + .02), (far, m.foot + .02)]), -.05, -.95)
            far = max(far, b)


def cupola(j, M, A, m, look, front):
    """A dome on its drum."""
    c = (m.poly.centroid.x, m.poly.centroid.y)
    r, near = math.sqrt(m.poly.area / math.pi), j.near
    under = max([q.peak if q.kind != roofs.FLAT else q.eave for q in A if q is not m and q.role not in ("pole", "column", "tower") and q.poly.contains(shapely.Point(c)) and q.peak < m.peak - 0.5 and not (q.role == "deck" and q.foot > m.foot + 1) and not (q.role == "drum" and q.eave > m.eave - .4 * r) and (q.poly.area > .7 * m.poly.area or m.foot > j.ground + 1)], default=m.foot)
    if under == m.foot:  # its circle is cut out of the roofs it stands among, on the map: they hide its foot all the same
        under = max([q.eave + .6 * (q.peak - q.eave) for q in A if q.role in ("nave", "body") and q.poly.area > .5 * m.poly.area and q.poly.distance(m.poly) < 1 and q.eave < m.eave - 1], default=under)
    y0, y1 = max(m.foot, min(under - r * 0.5, m.eave - 0.2)) if m.foot < under else m.foot, m.eave
    h, rise = y1 - y0, m.rise
    skin = BLANK if look.known.get("vaulted") else SHEET if look.sheet else PITCHED
    first = m is max((q for q in A if q.role == "drum"), key=lambda q: q.poly.area, default=m)
    big = r > 7 and (look.grand or j.poly.area > 2600)  # columns, great ribs and a tall lantern are for a cathedral
    n = o.sides_for(r, near and (first or r > 5))
    seen = y1 - max(min(under, y1), m.foot)
    if look.dome == "tiled" and m.cap == "dome":  # Greek: eight walls of brick with a tall window in each, a wavy hem of tiles, and a low tent of eight sides
        wall = o.ngon(c, r, 8, math.pi / 8)
        for i in range(8):
            M.upright(wall[i], wall[(i + 1) % 8], y0, max(y1 - seen, y0) + .05, y1, BRICKS, u0=BROAD)
        o.drum(M, c, r, max(y1 - seen, y0), y1, 8, near, arch=2, start=math.pi / 8, sides=8, kind=BRICKS, slit=.42, u0=BROAD)
        rim = o.ngon(c, r * 1.16, 8, math.pi / 8)
        for i in range(8):
            a, b = rim[i], rim[(i + 1) % 8]
            o.pane(M, [(a[0], y1 - .05, a[1]), (b[0], y1 - .05, b[1]), (c[0], y1 + rise, c[1])], PITCHED, (c[0], y1 - 9, c[1]))
        if near:
            o.cross(M, c, y1 + rise - .1, float(np.clip(r * .7, .8, 1.8)), (front[1], -front[0]), look.cross)
        return
    if h > 0.4:
        w = 8 if r < 3.4 or not first else 12 if r < 9 else 16
        if seen > 0.3 * r and seen > 1.4:
            if look.dome == "cone" and near:
                w = 12 if r > 2.4 else 8
            o.lathe(M, c, [(r, y0), (r, y1 - seen + 0.05)], n, BLANK)
            o.drum(M, c, r, y1 - seen, y1, w, near and first, columns=big and first and near and look.order, arch=2)
        else:
            o.lathe(M, c, [(r, y0), (r, y1 - 0.4), (r * 1.05, y1 - 0.2), (r * 1.05, y1)], n, TRIM, crease=0.3)
    tip, great = y1 + rise, False
    if m.cap == "cone":
        if near and look.dome == "cone":  # a small gable over each arch of the drum, and the cone's folds
            o.lathe(M, c, [(r * 1.0, y1 - 0.02), (r * 1.13, y1 + 0.02), (r * 1.13, y1 + 0.14)], n, TRIM, crease=0.3)
            N = 24
            o.lathe(M, c, [(r * 1.13, y1 + 0.12), (r * 0.58, y1 + rise * 0.48), (0.0, tip)], N, skin, crease=9, lobes=12, depth=0.06)
        else:
            o.lathe(M, c, [(r * 1.08, y1), (0.0, tip)], n, skin)
    elif m.cap == "onion" and r > 8:  # no onion was ever that broad: it is the foot of a bell, sweeping in to what stands on it (Dresden's Frauenkirche had two flying saucers)
        on = max((math.sqrt(q.poly.area / math.pi) for q in A if q is not m and q.role in ("drum", "body") and q.poly.area < m.poly.area and q.peak > m.peak and q.poly.contains(shapely.Point(c))), default=r * .5)
        top_ = min((q.eave for q in A if q is not m and q.role == "drum" and q.cap and q.poly.area < m.poly.area and q.peak > m.peak and q.poly.contains(shapely.Point(c))), default=tip)
        top_ = float(np.clip(top_, y1 + .25 * rise, tip))
        o.lathe(M, c, [(r * 1.03, y1 - .5), (r * 1.03, y1)] + [(on + (r * 1.03 - on) * (1 - t) ** 2, y1 + (top_ - y1) * t) for t in np.linspace(.12, 1, 8)] + [(on * .5, top_ + .4)], max(16, n), skin)
        tip = None
    elif m.cap == "onion":
        o.lathe(M, c, [(r * 1.08, y1), (r * 0.84, y1 + rise * 0.05)], n, skin)
        o.lathe(M, c, o.onion_profile(r * 0.88, y1 + rise * 0.04, rise * 0.96), max(16, n), skin)
    else:
        lamp = near and look.lantern and r > 2.2
        rr = r * 0.17 if lamp else 0
        room = [q for q in A if q is not m and q.foot >= y1 - 1 and q.poly.contains(shapely.Point(c))]
        pr = o.dome_profile(r * 0.985, y1, rise, 12 if big and first else 6, rr if lamp else 0)
        o.lathe(M, c, pr, max(12, n), skin)
        if near and look.ribs and big and first:  # stone ribs, the seams of the lead, and three rows of round windows under hoods
            o.great_ribs(M, c, pr, 16, r * 0.054, r * 0.04, kind=skin)  # clad in the roof's own metal
            for k in (-1, 0, 1):
                o.ribs(M, c, pr, 16, 0.07, skin, start=(0.5 + k * 0.2) * o.TAU / 16, proud=0.07)
            Y, R = [p[1] for p in pr], [p[0] for p in pr]
            for t, s in ((0.30, 1.0), (0.62, 0.86), (0.86, 0.6)):
                y, w = y1 + t * rise, r * 0.12 * s
                for i in range(16):
                    o.eye(M, c, (i + 0.5) * o.TAU / 16, float(np.interp(y + w, Y, R)), y, w, w * 0.45, kind=skin, low=0.66)
        elif near and look.ribs and r > 2:
            o.ribs(M, c, pr, 8, r * 0.042 + 0.05, skin, proud=0.05 + r * 0.022)
        great = bool(lamp and not room and big and first)  # its lantern has a ball of its own
        if lamp and not room:
            tip = o.great_lantern(M, c, r * 0.24, y1 + rise - 0.1, r * 0.74, kind=skin) if great else o.lantern(M, c, r * 0.18, y1 + rise - 0.1, r * 0.85, 8, skin, near and (first or r > 5))
        elif room:
            tip = None
    if near and tip is not None and not any(q.role == "pole" and q.poly.distance(shapely.Point(c)) < 1 for q in A):
        o.cross(M, c, tip - 0.1, float(np.clip(r * 0.55, 0.8, 4.5)), (front[1], -front[0]), look.cross, ball=not great)
