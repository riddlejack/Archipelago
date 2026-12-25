"""Churches and other houses of prayer, from an outline, a region and whatever the map or the laser adds.

`plan` finds the nave, apse, transepts, aisles and tower that a footprint shows, and stands up a tower where the outline
shows none. The masses are then dressed by the region's habits: which cap the tower wears, round or pointed arches,
buttresses, how the front is made.
"""

from __future__ import annotations

import itertools
import math

import numpy as np
import shapely
from scipy import ndimage

from . import buildings as B
from . import classical
from . import masses as ms
from . import ornament as o
from . import roofs
from .masses import Mass, flat, gable, hip, shed
from .ornament import BLANK, BRICKS, GLASS, IRON, LEVEL, PITCHED, SHEET, TRIM
from .roofs import rings


# ------------------------------------------------------------------------------------------------ reading an outline

def plan(j, look, rng) -> list[Mass]:
    """The masses of a church nobody drew in three dimensions."""
    poly, ground = j.poly, j.ground
    ang, L, W = roofs.principal(poly)
    c, s = math.cos(ang), math.sin(ang)
    P = lambda u, v: (u * c - v * s, u * s + v * c)
    T = shapely.transform(poly, lambda p: np.column_stack([p[:, 0] * c + p[:, 1] * s, -p[:, 0] * s + p[:, 1] * c]))
    back = lambda g: shapely.transform(g, lambda p: np.column_stack([p[:, 0] * c - p[:, 1] * s, p[:, 0] * s + p[:, 1] * c]))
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
        return g.area / max(a * b, 0.1) > 0.86 and 2.4 < min(a, b) < 12.5 and max(a, b) / min(a, b) < 1.55

    def angled(g):  # an apse has walls that run with neither axis
        q = np.asarray(g.exterior.coords)[:, :2]
        d = np.abs(np.diff(q, axis=0))
        return float(np.hypot(*d[(d.min(1) > 0.25 * d.max(1))].T).sum()) > 0.22 * g.length

    is_apse = [g is not None and angled(g) and g.bounds[3] - g.bounds[1] > 0.3 * w for g in ends]
    is_tower = [g is not None and not a and square(g) and g.bounds[3] - g.bounds[1] < 0.72 * w for g, a in zip(ends, is_apse)]
    west = 0 if P(1, 0)[0] > 0 else 1  # which end looks west
    front = 1 if is_apse[0] and not is_apse[1] else 0 if is_apse[1] and not is_apse[0] else 0 if is_tower[0] and not is_tower[1] else 1 if is_tower[1] and not is_tower[0] else None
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
        hd = r * {"cone": 2.5, "onion": 2.0, "dome": 1.1, "low": 0.8, "tiled": 1.7}[look.dome]
        rise = r * {"cone": 1.75, "onion": 2.9, "dome": 1.15, "low": 0.75, "tiled": .62}[look.dome]
        base = ridge - (0.3 if look.dome != "low" else 0.15) * r
        if tower:
            hd = max(min(tower - rise * 1.3 - (base - ground), 3 * r), r)
        spot = [(cu, (v0 + v1) / 2, r)]
        if look.dome == "onion" and poly.area > 260:
            e = min(0.32 * w, 0.3 * (n1 - n0))
            spot += [(cu + a * e, (v0 + v1) / 2 + b * e, r * 0.55) for a in (-1, 1) for b in (-1, 1)]
        for cu, cv, rr in spot:
            k = rr / r
            y = base - (0 if k == 1 else 0.6 * r)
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
    for m in out:
        m.tags = {**m.tags, "front": front}
    big.role = "nave"
    return out


# ------------------------------------------------------------------------------------------------ dressing

def raise_church(j, M, look, rng):
    parts = j.tags.get("parts")
    drawn = sum(q.get("roof_shape") not in (None, "flat", "gabled", "hipped", "skillion") for q, _ in parts or [])  # somebody has mapped its domes and spires one by one
    if j.laser is not None and len(j.laser[2]) >= 10 and drawn < 2:
        A, measured = from_laser(j, look, rng), True
    elif parts:
        A, measured = ms.from_parts(j, _stepped(parts, look), j.height), False
        _supply(j, A, look, rng)
    else:
        A, measured = plan(j, look, rng), False
    if not measured:
        _as_seen(j, A, look)
    j.tags["towers"] = [(m.poly.centroid.x, m.poly.centroid.y, math.sqrt(m.poly.area), roofs.principal(m.poly)[0], m.eave, m.peak) for m in A if m.role == "tower"]
    dress(j, M, A, look, rng)
    return max(m.peak for m in A), measured, False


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


def _supply(j, A, look, rng):
    """What the map's parts leave out: which way the front is, and a cap on a tower drawn flat."""
    towers = [m for m in A if m.role == "tower"]
    ang, L, W = roofs.principal(j.poly)
    d = np.array([math.cos(ang), math.sin(ang)])
    c = np.array([j.poly.centroid.x, j.poly.centroid.y])
    if d[0] > 0:
        d = -d  # west
    if towers:
        t = max(towers, key=lambda m: m.peak).poly.centroid
        k = float((np.array([t.x, t.y]) - c) @ d)
        d = d if k > -0.12 * L else -d
    apse = [m for m in A if m.role in ("body", "drum") and ms.compact(m.poly) > 0.5 and len(m.poly.exterior.coords) > 7 and m.poly.area < 0.25 * j.poly.area]
    if apse and not towers:
        e = apse[0].poly.centroid
        k = float((np.array([e.x, e.y]) - c) @ d)
        d = -d if k > 0.25 * L else d
    if len(towers) > 1:  # a pair of them flanks the front, on a long side too, where that looks on the square (Sant'Agnese on Piazza Navona)
        free = [t for t in towers if not any(m.role == "drum" and m.poly.contains(t.poly.centroid) for m in A)]  # (a dome's lantern is drawn as one too)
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
            if abs(k) > .18 * reach and (best is None or far > best[0]):
                best = far, n * np.sign(k), a, b
        if best:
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
    for m in A:
        m.tags = {**m.tags, "front": tuple(d)}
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


def dress(j, M, A, look, rng):
    f, near = j.family, j.near
    E = ms.outline_edges(j)
    front = np.array(next((m.tags["front"] for m in A if m.tags.get("front")), (-1.0, 0.0)))
    ground = j.ground
    naves = sorted((m for m in A if m.role in ("nave", "body")), key=lambda m: -m.poly.area)
    done_front = False
    towers = [m for m in A if m.role == "tower"]
    for m in A:
        if m.role in ("pole",):
            c = m.poly.centroid
            if m.eave > max((q.peak for q in A if q is not m and q.poly.distance(c) < 0.5), default=ground) - 0.5:
                b = max((q.peak for q in A if q is not m and q.poly.distance(c) < 0.5), default=m.foot)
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
            if s.party or s.L < 0.9 or s.eave - s.low < 1.2:
                continue
            n = o.out(s.d)
            ahead = n[0] * front[0] + n[1] * front[1]
            gabled = s.peak - s.eave > 0.8
            if m.tags.get("between") and ahead > .35 and s.low < ground + 2.5 and s.L > 2.2 and (w_ := _between(s, *m.tags["between"])) is not None:
                done_front = True
                screen(j, M, s, look, w_)
            elif m.role in ("nave", "body") and ahead > 0.9 and not done_front and (gabled or m is naves[0]) and s.L > 0.3 * math.sqrt(m.poly.area) and s.low < ground + 2.5:
                done_front = True
                facade(j, M, A, m, s, look, rng, towers)
            else:
                flank(j, M, m, s, look, gabled)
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


def flank(j, M, m, s, look, gabled):
    """A side wall, an apse's face, a gable's end."""
    H = s.eave - s.low
    a, d = s.a, s.d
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
            o.lights(M, a, d, s.L / 2, w * 1.2, y, y + min(H * 0.8, w * 3.4), n3, 3) if n3 > 1 else o.opening(M, a, d, s.L / 2, w, y, y + H * 0.55, 3)
        else:
            k = max(1, round(s.L / 7))
            for i in range(k):
                o.opening(M, a, d, s.L * (i + 0.5) / k, min(w, 1.7), y, y + min(H * 0.5, w * 2.8), look.arch, frame=0.16)
        if s.peak - s.eave > 3:
            o.wheel(M, a, d, s.L / 2, s.eave + (s.peak - s.eave) * 0.32, min(0.09 * s.L, (s.peak - s.eave) * 0.16, 1.3), 0 if look.arch != 3 else 6)
    else:
        n = row_of(M, s, look, m)
    f = j.family
    if look.plinth and s.low < j.ground + 1:
        M.ledge(a, o.at(a, d, s.L), j.base - 0.4, s.low + 0.55, 0.12, ends=False)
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
    if look.portico and L > 8 and not held:
        classical.portico(M, j, a, d, L, g, H * 0.94, look, deep=2.6)
    if look.order and H > 6:
        n = 4 if L < 14 else 6
        for i in range(n):
            o.pilaster(M, a, d, L * (i + 0.5) / n if n < 6 else L * (0.05 + 0.9 * i / (n - 1)), min(H * 0.085, L * 0.06), g, s.eave - H * 0.12, 0.2)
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
    w = float(np.clip(0.17 * L, 1.2, 4.2))
    h = min(w * 2.0, H * 0.52)
    o.door(M, a, d, L / 2, w, g + 0.3, h, look.arch, steps=2, hood=look.hood and h < H * 0.5, y_ground=j.base)
    if L > 17 and H > 9:
        for u in (0.19, 0.81):
            o.door(M, a, d, L * u, w * 0.62, g + 0.3, h * 0.72, look.arch, steps=1, y_ground=j.base)
            o.opening(M, a, d, L * u, w * 0.45, g + H * 0.5, g + H * 0.78, look.arch)
    y = g + 0.3 + h + w * (0.55 if look.hood else 0.3)
    room = s.eave + G * 0.5 - y
    if room > 1.4:
        if look.rose and room > 3.2 and L > 8:
            r = min(L * 0.15, room * 0.42, 5.5)
            o.wheel(M, a, d, L / 2, y + room * 0.52, r, 12 if r > 1.6 else 8)
        elif look.arch == 3:
            ww = min(L * 0.24, room * 0.5)
            o.lights(M, a, d, L / 2, ww, y, y + room * 0.86, 3 if ww > 1.6 else 1, 3)
        else:
            o.opening(M, a, d, L / 2, min(L * 0.12, 1.8), y + room * 0.12, y + room * 0.12 + min(room * 0.62, 4.2), look.arch, frame=0.2)
            if L > 7 and not look.order and H > 5:
                for u in (0.22, 0.78):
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

def tower(j, M, A, m, look, front, rng):
    """A shaft with strings, corner work, openings for the bells and a clock, and its cap."""
    near = j.near
    P = ms.corners(m.poly)
    c = np.array([m.poly.centroid.x, m.poly.centroid.y])
    side = math.sqrt(m.poly.area)
    ground, y1 = j.ground, m.eave
    H = y1 - ground
    round_ = ms.rounded(m.poly) and len(P) > 7
    others = [q for q in A if q is not m and q.role not in ("column", "pole", "tower") and q.poly.distance(shapely.Point(c)) < side]
    clear = max([q.peak for q in others if q.peak < y1 and not (q.role == "deck" and q.foot > m.foot + 1)], default=ground)  # where it leaves the roofs behind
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
    bell = float(np.clip(side * 1.15, 2.2, max(2.3, min(0.34 * H, y1 - clear, .85 * (y1 - m.foot))))) if y1 - clear > 2.2 else 0
    e = [(P[i], P[(i + 1) % len(P)]) for i in range(len(P))]
    faces = [(a, (b - a) / math.hypot(*(b - a)), math.hypot(*(b - a))) for a, b in e if math.hypot(*(b - a)) > 0.45 * side] if not round_ else []
    if near:
        lines = [y for y in ([y1 - bell - 0.1] if bell else []) + ([ground + (y1 - bell - ground) * 0.5] if H > 6 * side * 0.6 else [])]
        for y in lines:
            o.moulding(M, P, [(0, y - 0.22), (0.14, y - 0.12), (0.18, y), (0, y + 0.08)], closed=True) if not round_ else None
        if look.quoins and not round_ and not look.white:
            for a, d, L in faces:
                quoins(M, ms.Side(tuple(a), tuple(d), L, ground, y1, y1, False, 0, 0), ground, y1 - 0.4, w=min(0.7, side * 0.16), h=max(0.42, H / 26))
        if look.buttress and side > 4 and not round_:
            for a, d, L in faces:
                w = side * 0.15
                for u in (w / 2, L - w / 2):
                    o.buttress(M, a, d, u, w, w * 1.2, j.base - 0.4, y1 - bell * 0.4)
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
    if not near:
        cap(j, M, m, P, c, look, front, False)
        return
    if faces:
        a, d, L = max(faces, key=lambda t: float(np.dot(o.out(t[1]), front)))
        inside = any(q.poly.contains(shapely.Point(*o.at(a, d, L / 2, 0.4))) for q in others)
        if not inside and m.foot < ground + 2:  # the way in, and slits lighting the stair
            w = min(L * 0.36, 2.2)
            o.door(M, a, d, L / 2, w, ground + 0.25, min(w * 2.1, H * 0.3), look.arch, steps=2, hood=look.hood, y_ground=j.base)
        gap = y1 - bell - max(clear if inside else ground + 5, ground + 5)
        for i in range(int(min(3, gap // 4.5))):
            o.opening(M, a, d, L / 2, min(0.7, L * 0.14), y1 - bell - gap + gap * (i + 0.45) / max(1, int(min(3, gap // 4.5))), y1 - bell - gap + gap * (i + 0.45) / max(1, int(min(3, gap // 4.5))) + 1.5, look.arch, frame=0.1)
        if look.clock and side > 2.3 and m.cap != "needle":
            r = side * 0.2
            y = y1 - bell - r * 1.35
            for a, d, L in faces:
                if y - r > (clear if not np.dot(o.out(d), front) > 0.9 else ground + 4):
                    o.clock(M, o.at(a, d, L / 2, 0.02), d, y, r)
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
    skin = SHEET if look.sheet else PITCHED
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
            q = o.ngon(c, w * 0.94, 8, math.atan2(d[1], d[0]) + math.pi / 8)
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


def cupola(j, M, A, m, look, front):
    """A dome on its drum."""
    c = (m.poly.centroid.x, m.poly.centroid.y)
    r, near = math.sqrt(m.poly.area / math.pi), j.near
    under = max([q.peak if q.kind != roofs.FLAT else q.eave for q in A if q is not m and q.role not in ("pole", "column", "tower") and q.poly.contains(shapely.Point(c)) and q.peak < m.peak - 0.5 and not (q.role == "deck" and q.foot > m.foot + 1) and not (q.role == "drum" and q.eave > m.eave - .4 * r)], default=m.foot)
    if under == m.foot:  # its circle is cut out of the roofs it stands among, on the map: they hide its foot all the same
        under = max([q.eave + .6 * (q.peak - q.eave) for q in A if q.role in ("nave", "body") and q.poly.area > .5 * m.poly.area and q.poly.distance(m.poly) < 1 and q.eave < m.eave - 1], default=under)
    y0, y1 = max(m.foot, min(under - r * 0.5, m.eave - 0.2)) if m.foot < under else m.foot, m.eave
    h, rise = y1 - y0, m.rise
    skin = SHEET if look.sheet else PITCHED
    first = m is max((q for q in A if q.role == "drum"), key=lambda q: q.poly.area, default=m)
    big = r > 7 and (look.grand or j.poly.area > 2600)  # columns, great ribs and a tall lantern are for a cathedral
    n = o.sides_for(r, near and (first or r > 5))
    seen = y1 - max(min(under, y1), m.foot)
    if look.dome == "tiled" and m.cap == "dome":  # Greek: eight walls of brick with a tall window in each, a wavy hem of tiles, and a low tent of eight sides
        wall = o.ngon(c, r, 8, math.pi / 8)
        for i in range(8):
            M.upright(wall[i], wall[(i + 1) % 8], y0, max(y1 - seen, y0) + .05, y1, BRICKS)
        o.drum(M, c, r, max(y1 - seen, y0), y1, 8, near, arch=2, start=math.pi / 8, sides=8, kind=BRICKS)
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
