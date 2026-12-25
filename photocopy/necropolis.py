"""The old cemeteries and temples of the Nile: Giza, Saqqara, Dahshur, Karnak, wherever the map has outlines there and no word of what they are.

To the map a tomb is an outline like any other, and it stood up as a house with windows, or as the walls of one that lost its roof. But the great men of Egypt lie under
mastabas, benches of stone as long as a street of houses and a storey or two high, with nothing inside but rubble and a shaft: here worn down at the corners, there half a heap.
So each outline becomes such a bench, laid in courses like the pyramids beside it (pyramid.py). Temples have their walls on the map, or only their outline; they stand
as high as walls of that thickness still do, broken along the top. And a building the map calls a pyramid is one. The outlines are the map's; how high each still
stands and where it is broken are made up, unless a place file tells the thing itself.
"""

from __future__ import annotations

import math
import re

import numpy as np
import shapely

from . import chandi, kit as K, pyramid, teocalli
from .buildings import BLANK

LANDS = {"EG", "SD"}
PYRAMID = re.compile(r"(?i)^(the )?([\w'’-]+ ){0,2}pyramid( of\b.*| [IVX]+)?$|^هرم\b|^pyramide\b")
STEPS = re.compile(r"(?i)\bstep(ped)? pyramid|djoser|zoser|زوسر|المدرج")  # the first of them all, six benches one on the other
TOMB = re.compile(r"(?i)\b(tomb|mastaba)\b|مصطبة|مقبرة|معبد|\btemple\b")
STONE, TEMPLE = "#b3a083", "#ac9a80"
REACH = 1500  # metres from a pyramid that a cemetery's tombs may lie


def _name(f) -> str:
    n = f.props.get("names")
    return str((n.get("primary") if isinstance(n, dict) else n) or getattr(f, "name", None) or "")


def _called(f) -> str:
    """Its English name if the map has one."""
    n = f.props.get("names")
    return str((dict(n.get("common") or []).get("en") if isinstance(n, dict) else None) or _name(f))


def _box(q) -> tuple[np.ndarray, np.ndarray, np.ndarray, float, float]:
    """The smallest upright box round an outline: a corner, the way along its long side and across, how long and how wide."""
    c = np.asarray(shapely.minimum_rotated_rectangle(q).exterior.coords)[:4]
    a, b = c[1] - c[0], c[3] - c[0]
    if np.hypot(*a) < np.hypot(*b):
        c, a, b = np.roll(c, -1, 0), c[2] - c[1], c[0] - c[1]
    la, lb = float(np.hypot(*a)), float(np.hypot(*b))
    return c[0], a / max(la, 1e-6), b / max(lb, 1e-6), la, lb


def take(w, cc: str, gone: list) -> list:
    """Takes from the buildings what is a tomb, a temple or a pyramid here, and gives back those of `gone`, the ruins, that are none."""
    if cc not in LANDS:
        return gone
    from . import things
    near = (w.data.get("near") or {})
    houses = [f for f in near.get("building", []) if f.geom.geom_type in ("Polygon", "MultiPolygon")]
    p = lambda f: f.props
    peaks = [f for f in houses if f.geom.area > 100 and p(f).get("class") in (None, "pyramid", "monument", "ruins", "tomb") and PYRAMID.search(_name(f))]
    temples = [f for f in houses if p(f).get("class") == "temple" and not p(f).get("num_floors") and id(f) not in {id(q) for q in peaks}]
    middle = [f.geom.centroid for f in peaks]
    old = {id(f) for f in gone}
    tombs = [f for f in gone if f.geom.area > 12 and (TOMB.search(_name(f)) or any(q.distance(f.geom.centroid) < REACH for q in middle))]
    # what nobody lives in and stands against a temple or among the tombs is part of them
    if tombs or temples:
        about = shapely.union_all([f.geom.buffer(30) for f in temples + tombs]) if middle else None
        taken = {id(f) for f in peaks + temples + tombs}
        tombs += [f for f in houses if id(f) not in taken and id(f) not in old and about is not None and not any(p(f).get(k) for k in ("class", "subtype", "num_floors")) and about.contains(f.geom.centroid)
                  and not p(f).get("height") and any(q.distance(f.geom.centroid) < REACH for q in middle)]
    done = []
    for kind, of in (("pyramid", peaks), ("temple", temples), ("tomb", tombs)):
        for f in of:
            if kind != "pyramid" and things.covered(w, f.geom):
                continue
            for q in getattr(f.geom, "geoms", [f.geom]):
                if q.geom_type == "Polygon" and q.area > 8:
                    done.append({"kind": kind, "poly": shapely.make_valid(q), "tall": p(f).get("height"), "name": _name(f), "called": _called(f)})
    # an outline drawn inside another is a part of it told twice
    w.data["tombs"] = done
    out = {id(f) for f in peaks + temples + tombs}
    near["building"] = [f for f in near["building"] if id(f) not in out]
    keys = {f.props.get("id") for f in peaks + temples + tombs} - {None}
    for ring in ("mid", "far"):
        if ring in w.data and isinstance(w.data[ring], dict):
            w.data[ring]["building"] = [f for f in w.data[ring].get("building", []) if f.props.get("id") not in keys]
    if done:
        n = {k: sum(q["kind"] == k for q in done) for k in ("tomb", "temple", "pyramid")}
        w.note("tombs and temples", "inferred", "Overture buildings", f"{n['tomb']} tombs, {n['temple']} pieces of temples and {n['pyramid']} pyramids stand as stone, not as houses, on the map's outlines; how high each still is and where it is broken is made up")
    return [f for f in gone if id(f) not in out]


def level(w) -> None:
    """The ground a pyramid stands on, brought to one height before anything is built. Its builders cut the rock level to a hand's breadth; the survey has the pyramid itself in it,
    as a hill of 30 m where its middle is, and it stood on top of that like a hat."""
    from . import things
    spots = [q["poly"] for q in w.data.get("tombs") or [] if q["kind"] in ("pyramid", "teocalli", "mandala") or q["kind"] == "candi" and q["poly"].area > 150]
    for t in things.said(w):
        for p in t["parts"] if isinstance(t.get("parts"), list) else []:
            if isinstance(p, dict) and p.get("is") == "pyramid" and len(p.get("at", ())) == 0:
                x, z = things._spot(w, t)
                a, b = (float(v) / 2 for v in p["size"])
                spots.insert(0, shapely.Polygon([(x + u, z + v) for u, v in (things._turned(*c, float(t.get("turn", 0))) for c in ((-a, -b), (a, -b), (a, b), (-a, b)))]))
    done = []
    for q in spots:
        c = q.centroid
        if q.area < 100 or not w.grids[1].contains(c.x, c.y, 200) or any(d.contains(c) for d in done):
            continue
        side = math.sqrt(q.area)
        ring = np.concatenate([np.asarray(q.buffer(d).exterior.segmentize(4).coords)[:, :2] for d in (.14 * side + 6, .22 * side + 10)])
        done.append(q)
        y = float(np.median(w.height(ring[:, 0], ring[:, 1])))
        for r in (0, 1):
            g = w.grids[r]
            if g.contains(c.x, c.y, -side):
                things._level(w, g, q.buffer(.04 * side + 3 + .5 * g.cell, join_style="mitre"), y, .16 * side + 5, r=r)


def feet(w) -> list:
    """The ground they stand on."""
    return [q["poly"] for q in w.data.get("tombs") or []]


def dug(w) -> list:
    """Those of the desert's cemeteries alone, where nothing grows: round the pyramids of Mexico lies grass."""
    return [q["poly"] for q in (getattr(w, "data", None) or {}).get("tombs") or [] if q["kind"] not in ("teocalli", "stage", "mandala", "candi", "registan")]


def _noise(rng, shape, size: float) -> np.ndarray:
    from . import nd as ndimage
    a = ndimage.gaussian_filter(rng.standard_normal([n + 8 for n in shape]), size)[4:-4, 4:-4]
    return a / max(float(a.std()), 1e-6)


def words(number, several, among, colour, size) -> dict:
    return {"mastaba": ({"size": several(size(200), size(200)), "tall": size(30)}, {"at": several(number(-400, 400), number(-60, 850), number(-400, 400)), "which": number(0, 99, True)})}


def build(M, p: dict) -> tuple[float, float]:
    """One told in a place file, in the axes of the thing."""
    a, b = (float(v) / 2 for v in p["size"])
    x, y, z = (float(v) for v in p.get("at", (0, 0, 0)))
    q = {"kind": "tomb", "poly": shapely.box(x - a, z - b, x + a, z + b), "tall": float(p["tall"]), "tone": M.wear[BLANK][1], "worn": .15}
    _bench(M, lambda u, v: np.full(np.shape(u), y), q, np.random.default_rng(int(p.get("which", 0)) + 77))
    return x, z


def _bench(M, height, q: dict, rng) -> None:
    """One outline as a body of squared stones, on a net of cells each so many courses high."""
    poly, temple = q["poly"], q["kind"] == "temple"
    o, a, b, la, lb = _box(poly)
    cell = float(np.clip(math.sqrt(poly.area) / (22 if temple else 7.5), 1.5, 2.6 if temple else 3.6))
    nx, nz = max(2, round(la / cell)), max(2, round(lb / cell))
    sx, sz = la / nx, lb / nz
    i, j = np.meshgrid(np.arange(nx), np.arange(nz), indexing="ij")
    mid = o + ((i + .5) * sx)[..., None] * a + ((j + .5) * sz)[..., None] * b
    on = shapely.contains_xy(poly, mid[..., 0], mid[..., 1])
    if not on.any():
        return
    pad = np.pad(on, 1)
    I, J = np.meshgrid(np.arange(nx + 1), np.arange(nz + 1), indexing="ij")
    at = o + (I * sx)[..., None] * a + (J * sz)[..., None] * b
    land = np.asarray(height(at[..., 0].ravel(), at[..., 1].ravel()), float).reshape(I.shape)
    used = pad[:-1, :-1] | pad[1:, :-1] | pad[:-1, 1:] | pad[1:, 1:]
    low = float(land[used].min()) - .6
    course = rng.uniform(.95, 1.2) if temple else rng.uniform(.55, .95)
    size = math.sqrt(poly.area)
    from . import nd as ndimage
    inward = ndimage.distance_transform_cdt(pad, "chessboard")[1:-1, 1:-1]
    worn = float(q.get("worn", rng.beta(1.6, 2.2)))  # 0 as it was built, 1 a heap
    big, small = _noise(rng, on.shape, 2.2), _noise(rng, on.shape, .7)
    if temple:
        full = float(q["tall"] or np.interp(poly.area, [50, 900, 5000], [4.5, 6.5, 7.5]))
        walls = 1.0 if len(poly.interiors) else np.where(inward * min(sx, sz) < 5.5, 1.0, .16 + .3 * (small > .9))
        up = full * walls * np.clip(.78 + .2 * big + .1 * small, .22, 1.08)
    else:
        full = float(np.clip(q["tall"] or rng.uniform(.8, 1.25) * np.interp(size, [4, 10, 20, 45], [1.2, 2.4, 3.8, 5.5]), .8, 9)) * (1 - .45 * worn)
        lost = (inward <= 1) * (.10 + .55 * worn) * np.clip(.4 + small, 0, 1.6) + worn * .35 * np.clip(big, 0, 2)
        up = full * np.clip(1 - lost, .12, 1)
        if size > 9:  # the shaft that the dead went down
            deep = np.argwhere(inward >= 3)
            for k in rng.permutation(len(deep))[:1 + int(size > 25)]:
                up[tuple(deep[k])] = .3
    ground = np.asarray(height(mid[..., 0].ravel(), mid[..., 1].ravel()), float).reshape(on.shape)
    base = float(np.median(ground[on]))
    H = np.where(on, np.maximum(1, np.rint((np.maximum(base + up, ground + .25) - low) / course)), 0).astype(int)
    # each corner of the net leans in as the stones rise, and lies a little out of line
    out = np.stack([pad[1:, :-1].astype(int) + pad[1:, 1:] - pad[:-1, :-1] - pad[:-1, 1:], pad[:-1, 1:].astype(int) + pad[1:, 1:] - pad[:-1, :-1] - pad[1:, :-1]], -1) / 2.0
    lean = np.clip(out, -1, 1) * (.05 if temple else .13)
    slip = rng.normal(0, .10, (*I.shape, 2)).clip(-.3, .3)
    sag = np.clip(rng.normal(-.05, .13, (*I.shape,)), -.40, .08)  # no two stones along a broken top are of a height, nor their edges sharp

    tops = np.pad(H, 1)
    peak = np.maximum(np.maximum(tops[:-1, :-1], tops[1:, :-1]), np.maximum(tops[:-1, 1:], tops[1:, 1:]))
    P, N, U, C, G, F, T = [], [], [], [], [], [], []
    tone = q.get("tone") or (TEMPLE if temple else STONE)
    code = lambda level: pyramid.CODE - level

    def put(x, z, level):
        s = slip[x, z] + lean[x, z] * level * course
        p = at[x, z] + a * s[0] + b * s[1]
        return (p[0], low + (level + (sag[x, z] if level == peak[x, z] else 0)) * course, p[1])

    def quad(pts, uv, levels):
        k = len(P)
        n = np.cross(np.subtract(pts[1], pts[0]), np.subtract(pts[2], pts[0]))
        n = n / max(float(np.linalg.norm(n)), 1e-9)
        P.extend(pts); N.extend([tuple(n)] * 4); U.extend(uv); C.extend([tone] * 4); G.extend([course] * 4); F.extend(levels)
        T.extend([(k, k + 1, k + 2), (k, k + 2, k + 3)])

    over = float(a[0] * b[1] - a[1] * b[0])  # which way round is up
    ring = lambda pts, up_: pts if up_ else pts[::-1]
    from_ = rng.uniform(0, 50)
    for x, z in np.argwhere(on):
        h = int(H[x, z])
        quad(ring([put(x, z, h), put(x, z + 1, h), put(x + 1, z + 1, h), put(x + 1, z, h)], over > 0), [(0, 0)] * 4, [code(h)] * 4)
        for dx, dz, p, r in ((1, 0, (x + 1, z), (x + 1, z + 1)), (-1, 0, (x, z + 1), (x, z)), (0, 1, (x + 1, z + 1), (x, z + 1)), (0, -1, (x, z), (x + 1, z))):
            u, v = x + dx, z + dz
            less = int(H[u, v]) if 0 <= u < nx and 0 <= v < nz else 0
            if less >= h:
                continue
            p, r = (p, r) if over > 0 else (r, p)
            s = [from_ + (q_[1] * sz if dx else q_[0] * sx) for q_ in (p, r)]
            quad([put(*r, less), put(*p, less), put(*p, h), put(*r, h)], [(s[1], less * course), (s[0], less * course), (s[0], h * course), (s[1], h * course)], [code(less), code(less), code(h - .001), code(h - .001)])
    pyramid.into(M, P, N, U, C, G, F, T)


def stand(w, out) -> int:
    """Put them among what the page draws as stone."""
    from . import registan, things
    n = 0
    for q in w.data.get("tombs") or []:
        poly = q["poly"]
        c = poly.centroid
        if q["kind"] in ("pyramid", "teocalli", "stage", "mandala", "candi") and things.covered(w, poly) or not w.grids[1].contains(c.x, c.y, 50):
            continue
        rng = np.random.default_rng(int(abs(c.x * 13 + c.y * 7) * 10))
        M = K.Kit()
        if q["kind"] == "pyramid":
            o, a, b, la, lb = _box(poly)
            tall = float(q["tall"] or .62 * lb)
            sunk = float(np.min(w.height(*np.asarray(poly.exterior.coords)[:, :2].T)))
            part = {"is": "pyramid", "of": "weathered", "colour": "#a8947a", "size": [round(la, 1), round(lb, 1)], "tall": max(tall, .55 * lb), "now": .72 * max(tall, .55 * lb), "rough": 1.6, "rubble": .8, "which": int(rng.integers(90))}
            if STEPS.search(q["name"]):
                part |= {"tall": max(tall, .55 * lb) * 1.12, "now": max(tall, .55 * lb), "steps": 6, "rough": 1.2, "rubble": .4}
            M = things.moved(things.make([part]), math.degrees(math.atan2(a[1], a[0])) % 90, (c.x, sunk, c.y))
        elif q["kind"] in ("teocalli", "stage", "mandala", "candi"):
            parts, turn, at = (chandi if q["kind"] in ("mandala", "candi") else teocalli).told(w, q)
            sunk = float(np.min(w.height(*np.asarray(poly.exterior.coords)[:, :2].T)))
            M = things.moved(things.make(parts), turn, (float(at[0]), sunk, float(at[1])))
        elif q["kind"] == "registan":
            if things.covered(w, poly):
                continue
            edge = np.asarray(poly.exterior.segmentize(4).coords)[:, :2]
            registan.build(M, q, float(np.quantile(w.height(edge[:, 0], edge[:, 1]), .7)))
        else:
            _bench(M, w.height, q, rng)
        if not M.P:
            continue
        out.join(M)
        n += 1
        if w.grids[0].contains(c.x, c.y, 0) and math.hypot(c.x, c.y) < 260:
            w.data.setdefault("in_the_way", []).extend(things.in_the_way(M, w.height))
    return n


def views(w, reach: float) -> list[tuple]:
    """Where to stand before a pyramid: the whole of it over open sand, from off a corner, so that one side is lighter than the other. Rows as views.py takes them.
    The heights know none of it, since `level` took the survey's hill away, and so nobody would look there."""
    from . import geo, sight, things
    out, sun = [], geo.sun(w.frame.lat, w.frame.lon, w.when)
    # nobody wants the corner of a house in it, nor to look along the top of a wall
    walls = shapely.STRtree([f.geom for f in w.data["near"].get("building", [])] + [f.geom for f in w.data["near"].get("infrastructure", []) if f.props.get("class") in ("wall", "retaining_wall", "fence")])
    T = w.data.get("trees")
    T = T[np.hypot(T[:, 0], T[:, 2]) < 3 * reach] if T is not None and len(T) else np.zeros((0, 12))
    for q in w.data.get("tombs") or []:
        c = q["poly"].centroid
        far = math.hypot(c.x, c.y)
        if q["kind"] not in ("pyramid", "teocalli", "mandala", "candi") or things.covered(w, q["poly"]) or far > 2.5 * reach or q["poly"].area < 150:
            continue
        o, a, b, la, lb = _box(q["poly"])
        tall, half, best = max(float(q["tall"] or .62 * lb), .55 * lb), math.sqrt(la * lb) / 2, None
        tall *= 1 if STEPS.search(q["name"]) else .72
        stairs = None
        if q["kind"] == "teocalli":
            (first, *more), turn, _ = teocalli.told(w, q)
            tall, stairs = max([first["tall"], *(p["at"][1] + p["size"][1] for p in more if p["is"] == "block")]), np.array(things._turned(*teocalli.SIDES[first["stairs"]["sides"][0]], turn))
        elif q["kind"] in ("mandala", "candi"):
            (first,), turn, _ = chandi.told(w, q)
            tall, stairs = float(q["tall"]), np.array(things._turned(0, 1, turn)) if q["kind"] == "mandala" or q.get("all") else np.array(things._turned(*teocalli.SIDES[first["stairs"]], turn))
        others = shapely.union_all([t["poly"].buffer(4) for t in w.data["tombs"] if t is not q])
        foot, some = float(w.height(c.x, c.y)[0]), []
        for az in range(0, 360, 15):
            to = np.array([-math.sin(math.radians(az)), math.cos(math.radians(az))])  # from there to its middle
            corner = min(abs(float(to @ a)), abs(float(to @ b)))  # 0 square before a side, .71 on a corner
            for d in half + tall * np.array([.9, 1.3, 1.7, 2.2, 2.8]) + 6:
                x, z = c.x - to[0] * d, c.y - to[1] * d
                if not w.grids[0].contains(x, z, 8) or math.hypot(x, z) > max(reach, 1.4 * d) or shapely.contains_xy(others, x, z) or len(walls.query(shapely.Point(x, z), predicate="dwithin", distance=14)):
                    continue
                between = shapely.LineString([(x, z), (c.x, c.y)]).intersection(others).length / d
                up = math.degrees(math.atan2(foot + tall - float(w.height(x, z)[0]) - 1.65, d))
                v = 5.0 + 1.0 * math.exp(-((up - 21) / 9) ** 2) + .5 * min(corner / .45, 1) - .8 * min(between * 4, 1) + .5 * min(tall / 60, 1) - .5 * far / reach
                if sun[0] > 0:  # with the sun behind one's shoulder
                    v += .4 * math.cos(math.radians(az - sun[1]))
                if q["kind"] == "mandala":  # it has stairs on every side: square before one of them
                    v += 1.8 * max((max(abs(float(to @ stairs)), abs(float(to[0] * stairs[1] - to[1] * stairs[0]))) - .7) / .3, 0)
                elif stairs is not None:  # a pyramid with stairs is looked at from where they come down
                    v += 1.8 * max(-float(to @ stairs), 0)
                if q["kind"] in ("mandala", "candi"):  # and no hut beside it in the picture
                    fan = shapely.Polygon([(x, z), *((c.x + s * to[1] * 1.15 * half - to[0] * .8 * half, c.y - s * to[0] * 1.15 * half - to[1] * .8 * half) for s in (-1, 1))])
                    v -= 1.2 * min(len(walls.query(fan, predicate="intersects")), 2)
                some.append((v, float(x), float(z), math.degrees(math.atan2(to[0], -to[1])) % 360, up / 2 + 1, to))
        for v, x, z, yaw, up, to in sorted(some, key=lambda r: -r[0])[:16]:  # what lies between is looked at only from the likeliest
            side = np.array([-to[1], to[0]]) * half * .7
            P = np.array([[c.x + side[0] * j - to[0] * half * (1 - k), foot + tall * k, c.y + side[1] * j - to[1] * half * (1 - k)] for j in (-1, 0, 1) for k in (.06, .3, .7)])
            eye = np.array([x, float(w.height(x, z)[0]) + 1.65, z])
            free = sight.fan(w, eye, yaw - 45, yaw + 45, 1, far=600, start=3).sees(P, 1.0)
            if len(T):  # a crown on the way to it hides it, unless one looks through under the leaves
                line = P - eye
                t = np.clip(((T[:, None, 0] - x) * line[:, 0] + (T[:, None, 2] - z) * line[:, 2]) / (line[:, 0] ** 2 + line[:, 2] ** 2), 0, .97)
                off = np.hypot(x + t * line[:, 0] - T[:, None, 0], z + t * line[:, 2] - T[:, None, 2])
                y = eye[1] + t * line[:, 1] - T[:, None, 1]
                free = free & ~((off < .85 * T[:, None, 4]) & (y > .15 * T[:, None, 3]) & (y < T[:, None, 3])).any(0)
            seen = float(free.mean())
            v += 2.4 * (seen - 1)
            if best is None or v > best[0]:
                best = v, x, z, yaw, up, None, q["called"] or "The pyramid"
        if best:
            out.append(best)
    return sorted(out, key=lambda r: -r[0])[:3]
