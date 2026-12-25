"""The monasteries of Greece's mainland: Meteora's on their rocks, Athos, Hosios Loukas.

The map draws such a house as one outline, or as a few that touch, round a court. Nobody ever built it whole. It grew wing by wing for five hundred years, each of rough
stone laid in much lime, of its own height, under its own low roof of clay tiles, with small windows below and a wooden gallery that stands out over the drop at
the top. So an outline is cut into the straight pieces it is made of and every piece gets its own floors; and the church in the court is of stone with
brick between, with eight-sided domes of brick on it under tiles. Where the rock falls away beside a wall there stands the tower from which men and flour were
drawn up in a net, open under its roof (`mark`), and wherever a wall looks out over a drop hangs a gallery on struts, under a small roof of its own; a chimney
with a hat of tiles for every cell with a hearth (`adorn`). None of it is on the map: the receipt says that it is guessed."""

from __future__ import annotations

import hashlib
import math

import numpy as np
import shapely

from . import roofs
from .carpentry import bar

FREE = {None, "monastery", "religious", "house", "residential", "roof", "shed", "museum"}
STONE = ("#a49687", "#9b8e7e", "#ad9e8b", "#958979", "#a29382")
STOREY = 3.0
TRIM, TIMBER, BRICKS = 4, 6, 12  # (of buildings.py: TRIM, ACCENT, BRICKS. The wood is brown with age and smoke, as the shutters are)
BROAD = 640.0  # (churches.py)
HOIST = 4.3  # metres a side: the tower with the winch


def here(w) -> bool:
    """Whether people built that way there: Greece without the white islands in the south."""
    place = getattr(w, "place", None) or {}
    return place.get("cc") == "GR" and w.frame.lat > 37.0 and not (w.frame.lon > 24.2 and w.frame.lat < 39.7)


def _pieces(poly) -> list:
    """The outline in its straight wings, none longer than about 17 metres or deeper than 13."""
    ang, boxes = roofs.wings(poly, most=max(3, round(poly.area / 95)), full=.9)
    c, s = math.cos(ang), math.sin(ang)
    out = []
    for a, b, e, f in boxes:
        nu, nv = max(1, round((e - a) / 13.5)), max(1, round((f - b) / 12.0))
        for i in range(nu):
            for k in range(nv):
                u, v = np.array([i, i + 1, i + 1, i]) / nu * (e - a) + a, np.array([k, k, k + 1, k + 1]) / nv * (f - b) + b
                q = shapely.make_valid(poly.intersection(shapely.Polygon(np.column_stack([u * c - v * s, u * s + v * c]))))
                out += [g for g in shapely.get_parts(q) if g.geom_type == "Polygon" and g.area > 1]
    big, small = [g for g in out if g.area > 26], [g for g in out if g.area <= 26]
    if not big:
        return [poly]
    for g in small:  # what is left over goes to the wing it leans on
        k = int(np.argmax([g.buffer(.05).intersection(b).area for b in big]))
        whole = shapely.union_all([big[k].buffer(.02, join_style="mitre"), g.buffer(.02, join_style="mitre")])
        if whole.geom_type == "Polygon":
            big[k] = whole.simplify(.1)
    return big


def _views(w, g, all_, floor: float) -> list:
    """The walls of a wing with nothing before them: [their two ends, seen from outside from left to right, and how far the ground lies below the floor five metres out]."""
    ring = np.asarray(shapely.geometry.polygon.orient(g.simplify(.3), -1).exterior.coords)[:, :2]
    out = []
    for a, b in zip(ring, ring[1:]):
        L = float(np.hypot(*(b - a)))
        if L < 3.2:
            continue
        d = (b - a) / L
        for n in ((d[1], -d[0]), (-d[1], d[0])):
            if not g.buffer(.05).contains(shapely.Point((a + b) / 2 + np.array(n) * .3)):
                break
        n = np.array(n)
        u = np.linspace(.12, .88, 7) * L
        free = [not shapely.dwithin(all_, shapely.Point(a + d * t + n * 2.4), .9) for t in u]
        if sum(free) < 5:
            continue
        q = a + d * u[:, None] + n * 5.0
        drop = floor - float(np.median(w.height(q[:, 0], q[:, 1])))
        p, r = (a, b) if d[0] * n[1] - d[1] * n[0] > 0 else (b, a)
        out.append([*(round(float(v), 2) for v in (*p, *r)), round(drop, 1)])
    return out


def _hoist(w, wings: list, all_, crest: float) -> tuple | None:
    """Where the tower with the winch stands: at the end of a wall with a sheer drop before it, half out over the edge, on rock no more than a tower's height below."""
    best = None
    for g, floor, high, views in wings:
        for ax, az, bx, bz, drop in views:
            a, b = np.array([ax, az]), np.array([bx, bz])
            L = float(np.hypot(*(b - a)))
            d = (b - a) / L
            n = np.array([-d[1], d[0]])
            if drop < 9:
                continue
            for u in (HOIST / 2, L - HOIST / 2):
                c = a + d * u + n * (1.9 - HOIST / 2)
                q = np.array([c + d * s * HOIST / 2 + n * t * HOIST / 2 for s, t in ((-1, -1), (1, -1), (1, 1), (-1, 1))])
                low = crest - float(np.min(w.height(q[:, 0], q[:, 1])))
                box = shapely.Polygon(q)
                if low > 17 or box.intersection(all_).area < .3 * box.area:
                    continue
                score = min(drop, 40) + max(low, 0)
                if best is None or score > best[0]:
                    best = (score, box, floor, high)
    return best[1:] if best else None


def sheer(j, p, q) -> bool:
    """Whether a wall from p to q looks out over a drop, where nobody comes in."""
    mid = np.array([(p[0] + q[0]) / 2, (p[1] + q[1]) / 2])
    for ax, az, bx, bz, drop in j.tags.get("views") or ():
        a, d = np.array([ax, az]), np.array([bx - ax, bz - az])
        l = float(np.hypot(*d))
        if drop > 4 and -.5 < (mid - a) @ d / l < l + .5 and abs((mid - a) @ (-d[1], d[0]) / l) < .8:
            return True
    return False


def mark(w, raw: list) -> int:
    """Put the wings of each such house in the place of its outline in `raw` [(tags, outline, near, ...)], and tell the churches among them whose they are."""
    if not here(w):
        return 0
    G = np.array([r[1] for r in raw], object)
    of = lambda p: p.get("class") == "monastery"
    own = [i for i, r in enumerate(raw) if of(r[0]) and G[i].area > 90 and not r[0].get("part")]
    if not own:
        return 0
    tree, ward, todo = shapely.STRtree(G), set(own), list(own)
    while todo:  # what touches it is of it too, though nobody wrote that on the map
        for k in tree.query(G[todo.pop()], predicate="dwithin", distance=1.2):
            p = raw[k][0]
            if (k := int(k)) not in ward and G[k].area > 25 and p.get("class") in FREE and p.get("subtype") in (None, "religious", "residential") and not p.get("part"):
                ward.add(k)
                todo.append(k)
    for block in shapely.get_parts(shapely.union_all([G[i].buffer(.7) for i in ward])):  # and where one stands alone, on its rock or among its fields, so are the houses about its yard
        about = lambda far: {int(k) for k in tree.query(block, predicate="dwithin", distance=far)} - ward
        if len(about(60)) < 14:
            ward |= {k for k in about(16) if G[k].area > 25 and raw[k][0].get("class") in FREE and not raw[k][0].get("part") and not raw[k][0].get("castle")}
    for k in {int(k) for i in own for k in tree.query(G[i], predicate="dwithin", distance=9.0)} - ward:
        if raw[k][0].get("class") in ("church", "chapel"):
            p = raw[k][0]
            raw[k] = ({**p, "cloister": True, **({} if p.get("height") else {"height": round(min(8.5 + .75 * math.sqrt(G[k].area), 19.0), 2)})}, *raw[k][1:])  # (to the top of its dome, which looks out over the roofs of the wings)
    whole = shapely.union_all([G[i] for i in ward] + [r[1] for r in raw if r[0].get("cloister")])
    wings, hoists = [], 0
    for i in sorted(ward, reverse=True):
        p, poly, *rest = raw[i]
        parts = sorted(_pieces(poly), key=lambda g: -g.area)
        ground = [w.height(*np.r_[shapely.get_coordinates(g), shapely.get_coordinates(g.centroid)].T) for g in parts]
        crest = float(np.quantile(np.concatenate(ground), .85))  # the top of the rock: a wing that hangs over the edge has more wall under it, not a lower roof
        most = 3 if poly.area > 300 else 2
        new = []
        for k, (g, y) in enumerate(zip(parts, ground)):
            seed = int(hashlib.sha1(f"{p['id']}/{k}".encode()).hexdigest()[:8], 16)
            floors = max(1, most - seed % 2 - (seed // 7 % 3 == 0))
            floor = max(float(np.median(y)), crest - 7.0)
            own_ = {a: b for a, b in p.items() if a not in ("height", "num_floors", "roof_shape", "roof_height", "roof_orientation", "min_height", "names", "name", "class", "subtype", "parts")}
            new.append(({**own_, "id": p["id"] if not k else f"{p['id']}/{k}", "name": p.get("name") if not k else None, "names": p.get("names") if not k else None, "monastic": True, "stands": floor, "height": float(p["height"]) if p.get("height") and k == 0 else floors * STOREY + .5 + (seed // 11 % 5) * .25,
                         "views": _views(w, g, whole, floor), "num_floors": None, "roof_shape": "hipped" if seed % 3 else "gabled", "facade_material": "granite", "facade_color": STONE[seed // 5 % len(STONE)], "roof_material": "roof_tiles"}, g, *rest))
        raw[i:i + 1] = new
        wings += [(q[1], q[0]["stands"], q[0]["height"], q[0]["views"], crest, i, rest) for q in new]
    for block in shapely.get_parts(shapely.union_all([G[i].buffer(.7) for i in ward])):  # one to a monastery
        mine = [q for q in wings if block.intersects(q[0])]
        if sum(q[0].area for q in mine) > 420 and (at := _hoist(w, [q[:4] for q in mine], whole, max(q[4] for q in mine))):
            box, floor, high = at
            i, rest = next((q[5], q[6]) for q in mine if q[1] == floor)
            raw.append(({"id": f"{G[i].centroid.x:.0f}/{G[i].centroid.y:.0f}/hoist", "monastic": True, "hoist": True, "part": True, "stands": floor, "height": max(high - 2.9, 2.5), "num_floors": None, "roof_shape": "flat", "facade_material": "granite", "facade_color": STONE[1]}, box, *rest))
            hoists += 1
    w.note("monasteries of Greece", "invented", "Overture buildings, class monastery", f"{len(ward)} outlines cut into their wings; floors, galleries, chimneys, stone and {hoists} towers with a winch by the way they are built there")
    return len(ward)


def _tiled(M, slope, corners, high: float, rise: float, out: float) -> None:
    """A low roof with four sides over a square or oblong of four corners, `out` past them on every side, and boards under it."""
    r = np.array(corners, float)
    c = r.mean(0)
    x, z = (r[1] - r[0]) / 2, (r[2] - r[1]) / 2
    lx, lz = float(np.hypot(*x)), float(np.hypot(*z))
    x, z = x / lx, z / lz
    lx, lz = lx + out, lz + out
    low = high - .1
    q = [c + x * a * lx + z * b * lz for a, b in ((-1, -1), (1, -1), (1, 1), (-1, 1))]
    for i in range(4):
        n, l = ((-z, lz), (x, lx), (z, lz), (-x, lx))[i]
        k = rise / l
        plane = (-n[0] * k, -n[1] * k, high + rise + float(n @ c) * k)
        slope(M, np.array([q[i], q[(i + 1) % 4], c]), plane)
        a, b = q[i], q[(i + 1) % 4]
        a, b = (a, b) if (b - a)[0] * n[1] - (b - a)[1] * n[0] > 0 else (b, a)
        M.upright(a, b, low, high + .02, high + .02, TIMBER)
    M.level([tuple(v) for v in q], low, TIMBER, up=False)


def _rail(M, a, b, y: float, boards: bool) -> None:
    a, b = np.asarray(a, float), np.asarray(b, float)
    L = float(np.hypot(*(b - a)))
    if L < .3:
        return
    d, mid = (b - a) / L, (a + b) / 2
    M.box(mid, d, (L / 2, .045), y + .92, y + 1.0, TIMBER, under=True)
    if boards:
        M.box(mid, d, (L / 2, .02), y + .1, y + .92, TIMBER, under=True)
        return
    M.box(mid, d, (L / 2, .03), y + .12, y + .18, TIMBER, under=True)
    n = max(2, round(L / .21))
    for k in range(n):
        M.box(a + d * (k + .5) * L / n, d, (.022, .022), y + .18, y + .92, TIMBER)


def _gallery(M, slope, p, d, n, u0: float, u1: float, y: float, top: float, rng) -> None:
    """A wooden gallery on struts, `u0` to `u1` along a wall from p, its floor at y and its own small roof under the eaves at `top`."""
    deep, fall = 1.5, .3
    at = lambda u, o: p + d * u + n * o
    boards, mid = bool(rng.random() < .3), (u0 + u1) / 2
    M.box(at(mid, deep / 2), d, ((u1 - u0) / 2, deep / 2), y - .1, y, TIMBER, under=True)
    M.box(at(mid, deep - .1), d, ((u1 - u0) / 2 + .04, .08), y - .3, y - .1, TIMBER, under=True)
    k = max(1, round((u1 - u0) / 2.1))
    for u in np.linspace(u0 + .1, u1 - .1, k + 1):
        M.box(at(u, deep / 2), n, (deep / 2 + .12, .07), y - .26, y - .1, TIMBER, under=True)
        a, b = at(u, .02), at(u, deep - .2)
        for s in (-1, 1):  # the strut's two cheeks and its under side
            e = d * .06 * s
            bar(M, (a[0] + e[0], y - 1.55, a[1] + e[1]), (b[0] + e[0], y - .3, b[1] + e[1]), .15, (d[0] * s, 0, d[1] * s), TIMBER)
        lean = math.hypot(1.25, deep - .22)
        bar(M, (a[0], y - 1.62, a[1]), (b[0], y - .37, b[1]), .12, (n[0] * 1.25 / lean, -(deep - .22) / lean, n[1] * 1.25 / lean), TIMBER)
        M.box(at(u, deep - .1), d, (.065, .065), y, top - fall * deep, TIMBER)
        for s in (-1, 1):  # braces under the beam
            if u0 + .2 < u + s * .5 < u1 - .2:
                q, r = at(u, deep - .03), at(u + s * .5, deep - .03)
                bar(M, (q[0], top - fall * deep - .72, q[1]), (r[0], top - fall * deep - .2, r[1]), .09, (n[0], 0, n[1]), TIMBER)
    low = top - fall * deep
    M.box(at(mid, deep - .1), d, ((u1 - u0) / 2, .07), low - .2, low, TIMBER, under=True)
    _rail(M, at(u0 + .04, deep - .1), at(u1 - .04, deep - .1), y, boards)
    for u in (u0 + .06, u1 - .06):
        _rail(M, at(u, .05), at(u, deep - .15), y, boards)
    e = .3
    plane = (-n[0] * fall, -n[1] * fall, top + .06 + float(n @ p) * fall)
    h = lambda v: plane[0] * v[0] + plane[1] * v[1] + plane[2]
    r = [at(u0 - e, 0), at(u1 + e, 0), at(u1 + e, deep + .35), at(u0 - e, deep + .35)]
    for t in ((r[0], r[1], r[2]), (r[0], r[2], r[3])):
        slope(M, np.array(t), plane)
    M.face([(v[0], h(v) - .09, v[1]) for v in r], (0.0, -1.0, 0.0), TIMBER)
    for a, b in ((r[3], r[2]), (r[0], r[3]), (r[2], r[1])):
        M.upright(a, b, h(a) - .09, h(a) + .02, h(b) + .02, TIMBER, y0b=h(b) - .09)


def _chimney(M, slope, c, d, y: float, up: float, half: float) -> None:
    """A stack of brick that ends in four stubs with a hat of tiles on them, so that the wind draws and no rain comes in."""
    for a, b in ((-1, 0), (1, 0), (0, -1), (0, 1)):
        o = np.array(d) * a + np.array([-d[1], d[0]]) * b
        t = np.array([o[1], -o[0]])
        q, r = np.asarray(c) + o * half - t * half, np.asarray(c) + o * half + t * half
        M.upright(q, r, y - .8, y + up, y + up, BRICKS, u0=BROAD)
    M.box(c, d, (half + .06, half + .06), y + up, y + up + .07, TRIM, under=True)
    n = np.array([-d[1], d[0]])
    for a in (-1, 1):
        for b in (-1, 1):
            M.box(np.asarray(c) + np.asarray(d) * a * (half - .06) + n * b * (half - .06), d, (.06, .06), y + up + .07, y + up + .34, BRICKS)
    q = [np.asarray(c) + np.asarray(d) * a * half + n * b * half for a, b in ((-1, -1), (1, -1), (1, 1), (-1, 1))]
    _tiled(M, slope, q, y + up + .42, .22, .13)


def adorn(j, M, main: list, rng, slope) -> None:
    """What makes such a wing look lived in: galleries over the drop, chimneys, the open top of the tower with the winch."""
    top = j.ground + j.height
    if j.tags.get("hoist"):
        q = np.asarray(shapely.geometry.polygon.orient(j.poly).exterior.coords)[:4, :2]
        c = q.mean(0)
        for i in range(4):
            a, b = q[i], q[(i + 1) % 4]
            _rail(M, a + (c - a) * .05, b + (c - b) * .05, top, bool(rng.random() < .3))
            d = (b - a) / float(np.hypot(*(b - a)))
            for t in (.03, .5):
                M.box(a + (b - a) * t + (c - a) * .04, d, (.09, .09), top, top + 2.3, TIMBER)
            M.box((a + b) / 2 + (c - (a + b) / 2) * .05, d, (float(np.hypot(*(b - a))) / 2, .09), top + 2.12, top + 2.32, TIMBER, under=True)
        _tiled(M, slope, q, top + 2.4, 1.15, .55)
        return
    views = sorted(j.tags.get("views") or [], key=lambda v: -min(v[4], 25) - .4 * math.hypot(v[2] - v[0], v[3] - v[1]) - 5 * float(rng.random()))
    most = 2 if j.poly.area > 110 else 1
    for ax, az, bx, bz, drop in views:
        if most <= 0 or drop < 3.2:
            break
        p, L = np.array([ax, az]), math.hypot(bx - ax, bz - az)
        d = np.array([bx - ax, bz - az]) / L
        n = np.array([-d[1], d[0]])
        long = min(L - 1.0, float(rng.uniform(4.5, 8.5)))
        y = top - 2.72
        if long < 2.4 or y - j.ground + drop < 4 or rng.random() < .22:
            continue
        u0 = float(rng.uniform(.5, L - .5 - long))
        _gallery(M, slope, p, d, n, u0, u0 + long, y, top - .22, rng)
        most -= 1
    for b in main:
        if b.kind == 0 or b.poly.area < 24:
            continue
        (x0, z0, x1, z1), n = b.poly.bounds, 1 + int(b.poly.area > 95) + int(b.poly.area > 170)
        put = []
        for _ in range(40):
            if len(put) >= n:
                break
            c = np.array([rng.uniform(x0, x1), rng.uniform(z0, z1)])
            if not b.poly.buffer(-.9).contains(shapely.Point(c)) or any(np.hypot(*(c - q)) < 3.2 for q in put):
                continue
            put.append(c)
            roof = float(b.top(*c))
            ridge = max(float(b.top(*v)) for v in ((c[0] + 1, c[1]), (c[0] - 1, c[1]), (c[0], c[1] + 1), (c[0], c[1] - 1)))
            a, z, _ = b.planes[0]
            l = math.hypot(a, z)
            _chimney(M, slope, c, (a / l, z / l) if l > .05 else (1.0, 0.0), roof, float(ridge - roof + rng.uniform(.55, .95)), float(rng.uniform(.21, .29)))
