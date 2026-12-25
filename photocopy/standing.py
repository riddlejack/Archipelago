"""How standing stones look: Stonehenge, Avebury, Callanish, Carnac. Which of the map's stones were set up, and what its outline says of each, is megaliths.py's.

The map has each stone's outline as it is seen from above, and next to never its height. Where a laser has flown (sources/sheets.py) it is measured; a place file may tell it
(`stones`: which stone, how high, and whether it is a row of uprights with a lintel across); else it is guessed from the outline, and said to be a guess. A stone's lumps and
hollows are made up: weather has rounded every edge and drilled holes in every bed, on no two alike.
"""

from __future__ import annotations

import math

import numpy as np
import shapely
import shapely.affinity
from . import nd as ndimage

from . import kit as K
from .buildings import BLANK

CODE = -8.0e4  # in `foot` less this: how high up the stone, so that the page knows moss from lichen (bridges.ts `stood`)
WHOLE = 5.1  # a face that is one stone, with no joints in it
SARSEN, BLUE = "#989690", "#7d827f"
MOST = 90_000  # triangles for all of them
NEAR = 2.6  # metres within which a told spot means a stone of the map's


def words(number, several, among, colour, size) -> dict:
    from .earth import No

    def heights(v):
        """[x, z, tall] of a stone; or [x, z, tall, uprights, thick] of so many that carry lintels, their tops at `tall`"""
        if not isinstance(v, list) or not 1 <= len(v) <= 400:
            raise No("is a list of 1 to 400 stones")
        for q in v:
            if not isinstance(q, list) or len(q) not in (3, 5):
                raise No("tells of each stone [x, z, how high], or [x, z, how high, how many uprights, how thick the lintels on them are]")
            number(-400, 400)(q[0]), number(-400, 400)(q[1]), number(0, 25)(q[2])
            if len(q) == 5:
                number(2, 8, True)(q[3]), number(.2, 3)(q[4])
        return v
    return {"stones": ({"heights": heights}, {"colour": colour})}


def told(w) -> list[tuple]:
    """What place files say: where, how high, how many uprights, how thick the lintel, and the colour."""
    from . import things
    out = []
    for t in things.said(w):
        for p in t["parts"] if isinstance(t.get("parts"), list) else []:
            if isinstance(p, dict) and p.get("is") == "stones":
                x, z = things._spot(w, t)
                for q in p.get("heights", []):
                    u, v = things._turned(float(q[0]), float(q[1]), float(t.get("turn", 0)))
                    out.append((x + u, z + v, float(q[2]), int(q[3]) if len(q) == 5 else 0, float(q[4]) if len(q) == 5 else 0.0, p.get("colour")))
    return out


def _measured(w, q) -> float | None:
    """How high its top is over the ground beside it, from a laser."""
    scan, g = (w.data.get("scans") or [None])[0], w.grids[0]
    if scan is None:
        return None
    inner = q.buffer(-.3)
    c = shapely.get_coordinates(shapely.segmentize(inner if inner.area > .3 else q, .5))
    h = g.sample(np.nan_to_num(scan.surface - scan.ground), c[:, 0], c[:, 1])
    return float(np.percentile(h, 85))


def found(w) -> list[dict]:
    """Every stone that was set up here, or fell since, with what is known of it: a place's word, then a laser's, then what its outline makes likely (megaliths.py)."""
    from . import megaliths
    if "standing" in w.data:
        return w.data["standing"]
    raw = [(g, p) for g, p in megaliths.find(w) if w.grids[0].contains(g.centroid.x, g.centroid.y, 4)]
    says, out = told(w), []
    for g, p in raw:
        rows = p["stones"]
        over = [s for s in rows if s[6] > .5]
        x, z, ux, uz, a, b = rows[0][:6]
        q = g
        if g.area < .8 and len(rows) == 1:  # the map has only a dot: an egg of the size its finder gave it
            q = shapely.affinity.translate(shapely.affinity.rotate(shapely.affinity.scale(shapely.Point(0, 0).buffer(1), a, b), math.atan2(uz, ux), origin=(0, 0), use_radians=True), x, z)
        q = q.convex_hull if q.area / q.convex_hull.area > .82 else q.buffer(0)
        if q.geom_type != "Polygon" or not .1 < q.area < 200:
            continue
        if p.get("invented"):
            out.append(dict(poly=q, tall=float(p["height"]), n=0, thick=0., colour=None, how="invented"))
            continue
        best = min(says, key=lambda s: q.distance(shapely.Point(s[:2])), default=None)
        if best and q.distance(shapely.Point(best[:2])) < NEAR and min(raw, key=lambda o: o[0].distance(shapely.Point(best[:2])))[0] is g:
            out.append(dict(poly=q, tall=best[2], n=best[3], thick=best[4], colour=best[5], how="told"))
            continue
        tall = _measured(w, q)
        sure = tall is not None and tall > .2
        out.append(dict(poly=q, tall=tall if sure else float(p["height"]), n=len(rows) - len(over) if over else 0, thick=megaliths.LINTEL if over else 0., colour=None, how="measured" if sure else "guessed"))
    w.data["standing"] = out
    return out


def _smooth(rng, shape, size) -> np.ndarray:
    a = ndimage.gaussian_filter(rng.standard_normal(shape), size, mode=("nearest", "wrap"))
    return a / max(float(a.std()), 1e-9)


def _stone(M, poly, foot: float, top: float, tone: str, rng, ground: float, fine: float, flat=False, bears=False) -> None:
    """One stone on its outline between two heights. `flat`: a lintel, dressed level above and below. `bears`: it carries one, so its head is level too."""
    if flat:  # straight along both sides, whatever the hand did that drew it from the air
        poly = shapely.minimum_rotated_rectangle(poly).buffer(-.05, join_style="mitre").intersection(poly.convex_hull.buffer(.12))
    poly = poly.buffer(-.12, join_style="round").buffer(.12) if poly.buffer(-.12).area > .5 * poly.area else poly
    c = np.array(poly.representative_point().coords[0]) if not poly.contains(poly.centroid) else np.array(poly.centroid.coords[0])
    tall, edge = top - foot, np.asarray(shapely.segmentize(poly.exterior, .06).coords)[:-1]
    n = int(np.clip(poly.length / (.17 * fine), 14 if fine < 3 else 7, 60))
    rows = int(np.clip(tall / (.20 * fine), 5 if fine < 3 else 3, 34))
    # the outline, step by step: evenly along it, so that long stones keep their corners
    along = np.linspace(0, len(edge), n, endpoint=False).astype(int)
    ring = edge[along]
    if shapely.Polygon(ring).exterior.is_ccw:
        ring = ring[::-1]
    narrow = math.sqrt(poly.area)
    dressed = not flat and tall > 2.9 and fine < 3  # squared with mauls once: its edges are still edges
    soft = min(.24 * narrow, .45 * tall, .38) * (.40 if flat else .20 if bears else .42 if dressed else 1)  # how far the weather has rounded its shoulders
    t = np.linspace(0, 1, rows + 1)
    lay = _smooth(rng, (rows + 1, n), (max(rows * .16, 1), max(n * .07, 1))) * .072 + _smooth(rng, (rows + 1, n), (max(rows * .06, .7), max(n * .025, .7))) * .030
    lay += _smooth(rng, (rows + 1, n), (rows * .5, .8)) * .024  # runnels, worn from top to foot
    hole = _smooth(rng, (rows + 1, n), (.8, .8))
    lay -= np.clip(hole - 2.1, 0, 1) * .10
    if dressed:  # weather and picks have eaten hollows into its faces, as large as a head or a wheelbarrow
        up, along_ = np.linspace(0, tall, rows + 1)[:, None], np.arange(n)[None, :] * poly.length / n
        for _ in range(int(rng.integers(9, 16))):
            h, u, wide, high = rng.uniform(.3, tall), rng.uniform(0, poly.length), rng.uniform(.16, .5), rng.uniform(.18, .75)
            du = np.abs(along_ - u)
            lay -= rng.uniform(.05, .17) * np.exp(-((np.minimum(du, poly.length - du) / wide) ** 2 + ((up - h) / high) ** 2) ** 1.6)
    lay *= min(narrow / 1.3, 1.25) * (.42 if flat else 1)
    if flat:  # where one stone lies on another both are flat: whatever weather did to their sides ends before it
        lay *= np.clip(t * tall / .28, 0, 1)[:, None]
    if bears:
        lay *= np.clip((1 - t) * tall / .45, 0, 1)[:, None]
        lay += (.05 * np.sin(np.pi * np.clip(t * 1.1, 0, 1)) * narrow)[:, None]  # and it is fullest at half its height
    lean = rng.normal(0, .012, 2) * tall * (0 if flat else .4 if bears else 1)
    tip = rng.normal(0, .10, 2).clip(-.17, .17) * (0 if flat or bears else min(1, max(tall / 2.6, .2)))  # no top is level
    taper = 1 - (0 if flat else rng.uniform(.03, .08) if bears else rng.uniform(.05, .15))
    G = np.zeros((rows + 1, n, 3))
    out = ring - c
    far = np.linalg.norm(out, axis=1, keepdims=True)
    for i, s in enumerate(t):
        y = s * tall
        d = max(0.0, y - (tall - soft)) / max(soft, 1e-6)
        d = max(d, max(0.0, .6 * soft - y) / max(.6 * soft, 1e-6) if flat else 0)
        k = (1 + (taper - 1) * s)
        inset = soft * (1 - math.sqrt(max(1 - min(d, .97) ** 2, 0)))
        r = np.maximum(far * k - inset + lay[i][:, None], far * .25)
        p = c + out / np.maximum(far, 1e-6) * r + lean * s
        G[i] = np.column_stack([p[:, 0], foot + y + s ** 5 * (p - c - lean * s) @ tip, p[:, 1]])
    G[-1, :, 1] += _smooth(rng, (3, n), (.1, max(n * .06, 1)))[1] * min(.05 * tall, .07) * (.4 if flat else 0 if bears else 1)
    # a dark skin of lichen and soot sits on the upper third or half of a stone and runs down it in tongues; below, where sheep and hands have rubbed it for ages, it is pale
    reach = np.clip(rng.uniform(.52, .74) + .10 * _smooth(rng, (3, n), (.1, max(n * .07, 1)))[1] + .055 * _smooth(rng, (3, n), (.1, .8))[1], .3, .95) if tall > 1.5 and not flat else np.full(n, .35 if flat else .75)
    dark = np.clip((t[:, None] - reach + .16) / .34, 0, 1)
    dark = dark * dark * (3 - 2 * dark)
    _skin(M, G, tone, ground, rng, cap=(.35, .7, 1.0) if fine < 3 else (.6, 1.0), under=flat, level=bears, dark=dark)


def _shade(tone: str, k: float) -> str:
    """The stone's colour, from its pale foot (0) to its dark crown (1), in sixteen steps."""
    k = round(k * 15) / 15
    return "#" + "".join(f"{int(min(255, int(tone[i:i + 2], 16) * (1.09 + (by - 1.09) * k))):02x}" for i, by in ((1, .66), (3, .67), (5, .66)))


def _skin(M, G, tone: str, ground: float, rng, cap=(.35, .7, 1.0), under=False, level=False, dark=None) -> None:
    """`level`: its top is flat, for another stone lies on it. `dark`: how far the dark lichen has taken each spot of it"""
    n = G.shape[1]
    rings = [G]
    mid = G[-1].mean(0) + [0, 0 if level else .02, 0]
    if cap:  # its top falls away to all sides, a little hollow
        rings.append(np.stack([G[-1] + (mid - G[-1]) * k + [0, 0 if level else .035 * math.sin(math.pi * min(k, .9)), 0] + rng.normal(0, .012, (n, 3)) * (k < 1 and not level) for k in cap]))
    if under:
        low = G[0].mean(0)
        rings.insert(0, np.stack([G[0] + (low - G[0]) * k for k in (1.0, .5)]))
    if dark is not None:
        dark = np.concatenate([np.full((2 if under else 0, n), .35), dark, np.repeat(dark[-1:], len(cap) if cap else 0, 0)])
    G = np.concatenate(rings)
    A = np.concatenate([G[:, -1:], G, G[:, :1]], 1)
    N = np.cross(np.gradient(G, axis=0), A[:, 2:] - A[:, :-2])
    size = np.linalg.norm(N, axis=2, keepdims=True)
    N = np.where(size > 1e-9, N / np.maximum(size, 1e-9), [0, 1.0, 0])
    if under:
        N[0] = [0, -1, 0]
    if cap:
        N[-1] = [0, 1, 0]
    if (N[len(G) // 2, :, [0, 2]].T * (G[len(G) // 2] - G[len(G) // 2].mean(0))[:, [0, 2]]).sum() < 0:
        N = -N
        if cap:
            N[-1] = [0, 1, 0]
        if under:
            N[0] = [0, -1, 0]
    step = np.linalg.norm(G - np.roll(G, 1, 1), axis=2).mean(0)
    u = np.concatenate([[0], np.cumsum(step[1:]), [step.sum()]]) + rng.uniform(0, 90)
    first, w_ = len(M.P), n + 1
    for i in range(len(G)):
        for k in range(w_):
            p, q = G[i, k % n], N[i, k % n]
            M.P.append((float(p[0]), float(p[1]), float(p[2])))
            M.N.append((float(q[0]), float(q[1]), float(q[2])))
            M.U.append((float(u[k]), float(p[1])))
            M.F.append(CODE - max(float(p[1]) - ground, 0) - 10)
    m = len(G) * w_
    M.S += [K.LICHEN] * m; M.C += [tone] * m if dark is None else [_shade(tone, dark[i, k % n]) for i in range(len(G)) for k in range(w_)]; M.G += [WHOLE] * m; M.K += [BLANK] * m; M.R += [0] * m
    P = np.asarray(M.P[first:])
    for i in range(len(G) - 1):
        for k in range(n):
            a, b, c, d = i * w_ + k, i * w_ + k + 1, (i + 1) * w_ + k + 1, (i + 1) * w_ + k
            for q in ((a, b, c), (a, c, d)):
                nn = np.cross(P[q[1]] - P[q[0]], P[q[2]] - P[q[0]])
                if (nn ** 2).sum() < 1e-14:
                    continue
                s = sum(np.asarray(M.N[first + j]) for j in q)
                M.T.append(tuple(first + j for j in (q if float(nn @ s) > 0 else q[::-1])))


def _strips(q, cuts: list[tuple[float, float]]) -> list:
    """What lies of an outline between so many metres and so many along its longer side."""
    r = np.asarray(shapely.minimum_rotated_rectangle(q).exterior.coords)[:4]
    if math.dist(r[0], r[1]) < math.dist(r[1], r[2]):
        r = np.roll(r, -1, 0)
    a, b = (r[1] - r[0]) / max(math.dist(r[0], r[1]), 1e-6), (r[2] - r[1])
    out = []
    for s, e in cuts:
        p = shapely.Polygon([r[0] + a * s - b, r[0] + a * e - b, r[0] + a * e + 2 * b, r[0] + a * s + 2 * b]).intersection(q)
        p = max(getattr(p, "geoms", [p]), key=lambda v: v.area)
        if p.geom_type == "Polygon" and p.area > .05:
            out.append(p)
    return out


def _slim(q: dict):
    """Its outline as thick as such a stone is. Whoever draws one on the map from the air goes round its lean, its shadow and its worn foot: filled up to its whole height, that was twice
    the stone. The dressed ones are half as broad as they stand out of the grass, the tallest less (Stonehenge's: 2.1 by 1.1 by 4.1 m, and 2.5 by 1.1 by 6.6), and hardly more than a metre thick."""
    poly, tall = q["poly"], q["tall"] - (q["thick"] if q["n"] else 0)
    if q["how"] == "invented" or tall < 2.6 or poly.area < 1.2:
        return poly
    r = np.asarray(shapely.minimum_rotated_rectangle(poly).exterior.coords)
    a, b = r[1] - r[0], r[2] - r[1]
    if math.hypot(*a) < math.hypot(*b):
        a, b = b, a
    long, deep = math.hypot(*a), math.hypot(*b)
    broad = np.interp(tall, (2.6, 4.1, 6.6), (.60, .52, .37)) * tall
    k = (1 if q["n"] else min(1, broad / long)), min(1, max(1.1, .25 * tall if not q["n"] else 1.1) / deep)
    turn = math.degrees(math.atan2(a[1], a[0]))
    c = poly.centroid
    return shapely.affinity.rotate(shapely.affinity.scale(shapely.affinity.rotate(poly, -turn, origin=c), k[0], k[1], origin=c), turn, origin=c)


def stand(w, out) -> int:
    """Put them among what the page draws as stone."""
    from . import megaliths, things
    stones = found(w)
    if not stones:
        return 0
    fine = max(1.0, math.sqrt(sum(2 * min(q["poly"].length / .17, 60) * min(q["tall"] / .2 + 4, 38) * max(1, 1.6 * q["n"]) for q in stones if q["how"] != "invented") / MOST))
    eyes = np.array([(0.0, 0.0)] + [v[1:3] for v in megaliths.views(w, 380)]) if any(q["how"] == "invented" for q in stones) else None
    for q in stones:
        poly = _slim(q)
        c = poly.centroid
        rng = np.random.default_rng(int(abs(c.x * 13 + c.y * 7) * 10))
        edge = np.asarray(poly.exterior.coords)[:, :2]
        ground = np.asarray(w.height(edge[:, 0], edge[:, 1]), float)
        low, base = float(ground.min()), float(np.median(ground))
        side = np.asarray(shapely.minimum_rotated_rectangle(poly).exterior.coords)
        if q["tall"] < 2 and not q["n"] and q["how"] in ("guessed", "told"):  # one that lies there: a fifth as high as it is long, and never a film on the grass
            q = {**q, "tall": max(min(q["tall"], .2 * max(math.dist(side[0], side[1]), math.dist(side[1], side[2])) + .12), .24)}
        tone = q["colour"] or (SARSEN if poly.area > 1.7 or q["tall"] > 2.6 else BLUE)
        rgb = np.array([int(tone[i:i + 2], 16) for i in (1, 3, 5)]) * (1 + rng.normal(0, .035)) + rng.normal(0, 1.5, 3)
        tone = "#%02x%02x%02x" % tuple(int(v) for v in rgb.clip(0, 255))
        M = K.Kit()
        if q["n"]:
            r = np.asarray(shapely.minimum_rotated_rectangle(poly).exterior.coords)
            long = max(math.dist(r[0], r[1]), math.dist(r[1], r[2]))
            n, wide = q["n"], min(long / q["n"] - .5, .48 * (q["tall"] - q["thick"]), 2.5)
            mids = np.linspace(wide / 2, long - wide / 2, n)
            for m, p in zip(mids, _strips(poly, [(m - wide / 2 * rng.uniform(.88, 1.0), m + wide / 2 * rng.uniform(.88, 1.0)) for m in mids])):
                _stone(M, p.buffer(-.06), low - .4, base + q["tall"] - q["thick"] - .012, tone, rng, base, fine, bears=True)  # (a dark joint of a finger is left)
            ends = [0.0, *mids[1:-1], long]
            for p in _strips(poly, [(s + (.02 if i else 0), e - (.02 if i < len(ends) - 2 else 0)) for i, (s, e) in enumerate(zip(ends, ends[1:]))]):
                _stone(M, p, base + q["tall"] - q["thick"], base + q["tall"] * rng.uniform(.99, 1.0), tone, rng, base, fine, flat=True)
        else:
            # of a thousand in rows only those near by are cut finely
            much = fine if q["how"] != "invented" else float(np.clip(np.hypot(*(eyes - (c.x, c.y)).T).min() / 11, 1.2, 6))
            _stone(M, poly, low - .35, base + q["tall"], tone, rng, base, much)
            if q["how"] == "told" and q["tall"] > 6.5 and not q["n"]:  # it carried a lintel once, which a peg on its head held
                _stone(M, shapely.Point(c.x, c.y).buffer(.24), base + q["tall"] - .25, base + q["tall"] + .36, tone, rng, base, 1)
        out.join(M)
        w.data.setdefault("in_the_way", []).extend(things.in_the_way(M, w.height))
    how = [q["how"] for q in stones if q["how"] != "invented"]
    if how:
        w.note("standing stones", "measured" if how.count("measured") > len(how) / 2 else "inferred", "OpenStreetMap", f"{len(how)} outlines from the map; heights: " + ", ".join(f"{how.count(k)} {k}" for k in ("told", "measured", "guessed") if k in how))
    if len(how) < len(stones):
        w.note("rows of stones", "invented", "OpenStreetMap", f"{len(stones) - len(how)} stones: the map has the outline of their field, not the stones; how many rows there are and how thick they stand is as at Carnac, which stone stands where is made up")
    return len(stones)


def feet(w) -> list:
    """The ground they stand on, where nothing grows."""
    return [q["poly"] for q in found(w)]
