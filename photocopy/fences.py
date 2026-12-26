"""Fences and garden walls, where the map draws them.

The map gives a line, and for many of them says what they are made of and how high. What it leaves out is taken from the
custom of the country (`HABIT`): wire on the ranches of Wyoming, sheep netting and dry stone in England, iron along a city street.
Posts, rails and wires are members of a kit (kit.py), so a wire a hundred metres off is a faint line and not a row of dots; walls
are raised with the houses (landmarks.py), and wear what houses wear."""

from __future__ import annotations

import math

import numpy as np
import shapely

from . import embank, garden, kit as K, surface, vines
from .facades import region
from .surface import COBBLE, PAVING

MOST = 36_000   # members altogether; the nearest are kept
REACH = 480.    # metres from the middle
TOWN, OPEN = 0, 1

# where they stand: (fence in town, fence in the open, wall in town, wall in the open)
HABIT = {
    "nyc": ("iron", "mesh", "concrete", "stone"), "us_east": ("boards", "wire", "brick", "stone"), "us_west": ("boards", "wire", "concrete", "stone"), "sf": ("iron", "wire", "concrete", "stone"),
    "mountain": ("rails", "wire", "concrete", "stone"), "britain": ("boards", "netting", "brick", "drystone"), "low": ("boards", "netting", "brick", "brick"),
    "france": ("iron", "netting", "plaster", "drystone"), "germany": ("boards", "netting", "plaster", "drystone"), "alps": ("boards", "rails", "plaster", "drystone"),
    "italy": ("iron", "netting", "plaster", "drystone"), "iberia": ("iron", "netting", "plaster", "drystone"), "greece": ("iron", "netting", "plaster", "drystone"),
    "cyclades": ("iron", "netting", "white", "drystone"), "balkans": ("iron", "netting", "plaster", "drystone"), "levant": ("iron", "wire", "stone", "drystone"),
    "caucasus": ("iron", "netting", "concrete", "stone"), "north": ("boards", "rails", "stone", "drystone"), "east_europe": ("boards", "wire", "concrete", "stone"),
    "australia": ("boards", "wire", "brick", "stone"),
    "japan": ("mesh", "mesh", "concrete", "stone"), "china": ("iron", "mesh", "brick", "brick"), "s_asia": ("iron", "wire", "brick", "drystone"), "se_asia": ("iron", "wire", "concrete", "concrete"),
    "arid": ("iron", "wire", "plaster", "stone"), "south_africa": ("iron", "wire", "brick", "drystone"), "latin": ("iron", "wire", "plaster", "drystone"),
    "caribbean": ("boards", "wire", "concrete", "drystone"), "tropics": ("iron", "wire", "concrete", "stone"),
}
PLAIN = ("iron", "wire", "concrete", "stone")
# what the map's own words come to
SAID = {
    **dict.fromkeys(("wire", "barbed_wire", "electric", "electric_fence", "barbed"), "wire"), **dict.fromkeys(("chain_link", "wire_mesh", "metal_mesh", "mesh", "net", "chain"), "mesh"),
    **dict.fromkeys(("bars", "railing", "metal", "metal_bars", "wrought_iron", "iron", "steel", "aluminium", "metal_railing", "bars_with_spikes"), "iron"),
    **dict.fromkeys(("split_rail", "post_and_rail", "pole", "roundpole", "ranch"), "rails"), **dict.fromkeys(("panel", "plank", "slatted", "close_boarded", "paling", "picket"), "boards"),
    **dict.fromkeys(("dry_stone", "drystone", "gabion"), "drystone"), **dict.fromkeys(("stone", "granite", "limestone", "sandstone", "stone_bank", "flint", "masonry", "castle_wall"), "stone"),
    **dict.fromkeys(("brick", "bricks"), "brick"), **dict.fromkeys(("concrete", "concrete_block", "cement_block", "jersey_barrier", "noise_barrier", "retaining_wall", "seawall"), "concrete"), "plaster": "plaster",
}
WALLS = ("concrete", "stone", "drystone", "brick", "plaster", "white")
TALL = dict(wire=1.2, netting=1.15, mesh=1.8, iron=1.15, rails=1.25, boards=1.7, barrier=1.02, glass=1.8, concrete=1.0, stone=1.1, drystone=1.25, brick=1.2, plaster=1.5, white=1.0)
STEP = dict(wire=4.2, netting=3.0, mesh=3.0, iron=2.4, rails=2.8, boards=2.4, barrier=2.0, glass=2.6)  # metres from post to post
WOODS = ("#7a7064", "#857a6b", "#6d655b")  # weathered, as nearly all of them are
TANNED = ("#8a7a5e", "#7d7056")


def _tags(q) -> dict:
    t = q.props.get("source_tags") or []
    return {str(k): str(v) for k, v in (t.items() if isinstance(t, dict) else t)}


def said(q, open_: bool, paved: bool = False) -> str | None:
    """What the map says one of them is made of. On a square of stone a wooden fence is a low barrier for crowds, and not a garden's boards."""
    wall, t = q.props.get("class") == "wall", _tags(q)
    if "glass" in (t.get("fence_type"), t.get("wall"), t.get("material"), t.get("wall:type")):
        return "glass"  # the wall round the Eiffel Tower: whatever the map calls it, one sees through
    for k in ("fence_type", "fence", "wall", "material", "wall:type"):
        word = SAID.get(t.get(k, "").replace(" ", "_"))
        if t.get(k) == "wood" and not wall:
            word = "rails" if open_ or paved else "boards"
        if word and wall == (word in WALLS):
            return word
    return None


def usual(todo: list, where: str) -> dict:
    """What those are that the map says nothing of, by (is it a wall, is it in the open): like its neighbours that are known, or else as the
    country has it. `todo`: (feature, whether it stands in the open, metres)."""
    h, out = HABIT.get(where, PLAIN), {}
    for wall in (False, True):
        for open_ in (False, True):
            much, all_ = {}, 0.
            for q, o, metres in todo:
                if (q.props.get("class") == "wall") == wall and (wall or o == open_):
                    all_ += metres
                    if (word := said(q, o)) and word != "glass":  # (no custom anywhere)
                        much[word] = much.get(word, 0) + metres
            best = max(much, key=much.get) if much else None
            out[wall, open_] = best if best and much[best] > max(60, .15 * all_) else h[2 * wall + open_]
    return out


def _street(w):
    """Does a place lie among the houses of a town or a village? A farm by itself is still in the fields."""
    homes = [q.geom for q in (w.data.get("near") or {}).get("building", [])]
    tree = shapely.STRtree(homes) if homes else None
    return lambda p: tree is not None and len(tree.query(shapely.points(*p), predicate="dwithin", distance=90)) >= 9


def _paved(w, line: np.ndarray) -> bool:
    """Does it stand on the stones of a square?"""
    if not w.data.get("classes"):
        return False
    g, k = w.grids[0], w.data["classes"][0]
    at = shapely.get_coordinates(shapely.line_interpolate_point(shapely.LineString(line), np.linspace(.05, .95, 9), normalized=True))
    r, c = (np.clip((v * k.shape[0] / g.n).astype(int), 0, k.shape[0] - 1) for v in g.rc(at[:, 0], at[:, 1]))
    return float(np.isin(k[r, c], (PAVING, COBBLE)).mean()) > .6


def _cuts(w):
    """Where none may stand: carriageways and the paths through, houses, water."""
    near = w.data["near"]
    out = [s.geom.buffer((surface.width_of(s) / 2 + .5) if s.props.get("class") in surface.CARRIAGE else 1.1, cap_style="flat") for s in near.get("segment", [])
           if s.props.get("subtype") == "road" and s.geom.geom_type == "LineString" and not surface.raised(s)]
    out += [q.geom.buffer(.05) for q in near.get("building", []) if not q.props.get("is_underground")]
    out += [q.geom for q in near.get("water", []) if q.geom.geom_type in ("Polygon", "MultiPolygon")]
    out += [shapely.LineString(q).buffer(1.3) for q in embank.standing(w)]  # it has its own railing (embank.py)
    out += [shapely.LineString(q[:, :2]).buffer(1.5) for q in w.data.get("drywalls") or [] if len(q) > 1]  # and that is a wall already (drywall.py)
    out += [b.outline.buffer(.8) for b in w.data.get("bridges") or []]  # what the map draws along a bridge is its parapet, which the bridge has
    return [shapely.make_valid(q) for q in out if not q.is_empty]


def lines(w) -> list[tuple[object, np.ndarray]]:
    """Each fence and wall near the eye, in the pieces that are left of it where roads and houses are."""
    g = w.grids[0]
    here = shapely.box(g.cx - g.half + 3, g.cz - g.half + 3, g.cx + g.half - 3, g.cz + g.half - 3).intersection(shapely.Point(g.cx, g.cz).buffer(REACH))
    todo = [q for q in (w.data.get("near") or {}).get("infrastructure", []) if q.props.get("class") in ("fence", "wall") and _tags(q).get("location") != "rooftop" and q.geom.length > 1 and q.geom.intersects(here)]
    if not todo:
        return []
    cuts = _cuts(w)
    tree, out = shapely.STRtree(cuts), []
    told = shapely.union_all(w.data.get("told_land") or []).buffer(2)  # whoever told the land there told its walls too: the map's own ran across the stairs of the Taj Mahal's terrace, and once more beside the garden's
    for q in todo:
        for a in getattr(q.geom, "geoms", [q.geom]):
            a = a.exterior if a.geom_type == "Polygon" else a
            if a.geom_type not in ("LineString", "LinearRing"):
                continue
            a = shapely.LineString(shapely.get_coordinates(a)[:, :2]).intersection(here)
            if q.props["class"] == "wall" and not told.is_empty:
                a = a.difference(told)
            hit = tree.query(a, predicate="intersects")
            left = a.difference(shapely.union_all([cuts[i] for i in hit])) if len(hit) else a
            left = shapely.line_merge(left) if left.geom_type == "MultiLineString" else left
            out += [(q, np.asarray(p.coords)[:, :2]) for p in getattr(left, "geoms", [left]) if p.geom_type == "LineString" and p.length > .9]
    return out


def posts(line: np.ndarray, step: float) -> np.ndarray:
    """Where its posts stand: at both ends and at every bend, and evenly between."""
    line = np.asarray(shapely.LineString(line).simplify(.08).coords)
    out = [line[:1]]
    for a, b in zip(line, line[1:]):
        n = max(1, math.ceil(math.hypot(*(b - a)) / step - .15))
        out.append(a + (b - a) * (np.arange(1, n + 1) / n)[:, None])
    return np.concatenate(out)


def _wires(M, p, y, up: float, thick: float, kind) -> None:
    """A wire from post to post; where the ground runs on evenly one length of it does for many."""
    a = 0
    while a < len(p) - 1:
        b = a + 1
        while b + 1 < len(p) and b - a < 24:
            t = np.linalg.norm(p[a:b + 2] - p[a], axis=1)
            q = np.column_stack([p[a:b + 2], y[a:b + 2]])
            if np.abs(q - (q[0] + (q[-1] - q[0]) * (t / t[-1])[:, None])).max() > .035:
                break
            b += 1
        M.bar((p[a, 0], y[a] + up, p[a, 1]), (p[b, 0], y[b] + up, p[b, 1]), thick, sort=K.ROPE, kind=kind)
        a = b


def _fence(M, sort: str, p: np.ndarray, y: np.ndarray, h: float, rng, steel: bool = True) -> None:
    n = len(p)
    at = lambda i, up: (p[i, 0], y[i] + up, p[i, 1])
    if sort in ("wire", "netting"):
        wood = rng.random(n) < (1 if sort == "netting" or not steel else .28)  # in America and Australia, a few steel ones between every two of wood
        wood[[0, -1]] = True
        for i in range(n):
            lean = rng.normal(0, .018, 2) * h
            top = h * (1.06 + rng.uniform(0, .10))
            if wood[i]:
                M.bar(at(i, -.3), (p[i, 0] + lean[0], y[i] + top, p[i, 1] + lean[1]), rng.uniform(.085, .125) * (1.35 if i in (0, n - 1) else 1), sort=K.ROD, kind="post")
            else:
                M.bar(at(i, -.3), (p[i, 0] + lean[0], y[i] + top, p[i, 1] + lean[1]), .036, sort=K.ROLLED, kind="stake")
        if sort == "netting":
            for i in range(n - 1):
                M.bar(at(i, .04 + h * .36), at(i + 1, .04 + h * .36), .01, h * .72, K.NET, "wire", up=(0, 1, 0))
        for up in (.86, 1.0) if sort == "netting" else (.34, .56, .78, 1.0):
            _wires(M, p, y, h * up, .0045, "wire")
    elif sort == "mesh":
        for i in range(n):
            M.bar(at(i, -.2), at(i, h + .03), .06, sort=K.ROD, kind="tube")
        for i in range(n - 1):
            M.bar(at(i, .02 + h / 2), at(i + 1, .02 + h / 2), .01, h - .04, K.NET, "tube", up=(0, 1, 0))
            M.bar(at(i, h), at(i + 1, h), .042, sort=K.ROD, kind="tube")
    elif sort == "iron":
        for i in range(n):
            M.bar(at(i, -.2), at(i, h + .06), .05, sort=K.BOX, kind="iron")
        for i in range(n - 1):
            M.bar(at(i, .03 + h / 2), at(i + 1, .03 + h / 2), .03, h - .06, K.RAIL, "iron", up=(0, 1, 0), size=.125)
    elif sort == "glass":  # of clean sheets one sees the posts, the foot and the edge
        for i in range(n):
            M.bar(at(i, -.2), at(i, h), .07, .12, sort=K.BOX, kind="tube")
        for i in range(n - 1):
            M.bar(at(i, .1), at(i + 1, .1), .16, .2, sort=K.BOX, kind="tube")
            M.bar(at(i, h), at(i + 1, h), .03, .05, sort=K.BOX, kind="tube")
    elif sort == "barrier":  # what keeps a crowd back on a square: two boards on trestles, one set beside another
        for i in range(n - 1):
            d = p[i + 1] - p[i]
            d = d / max(float(np.hypot(*d)), 1e-6)
            for t in (.08, .92):
                q, g = p[i] + (p[i + 1] - p[i]) * t, y[i] + (y[i + 1] - y[i]) * t
                M.bar((q[0], g, q[1]), (q[0], g + h, q[1]), .07, .07, sort=K.BOX, kind="rail")
                M.bar((q[0] - d[1] * .34, g + .03, q[1] + d[0] * .34), (q[0] + d[1] * .34, g + .03, q[1] - d[0] * .34), .06, .06, sort=K.BOX, kind="rail")
            a, b = p[i] + d * .02, p[i + 1] - d * .02
            for up, tall in ((h - .08, .16), (h * .52, .13)):
                M.bar((a[0], y[i] + up, a[1]), (b[0], y[i + 1] + up, b[1]), .035, tall, sort=K.BOX, kind="rail", up=(0, 1, 0))
    elif sort == "rails":
        for i in range(n):
            M.bar(at(i, -.3), at(i, h * rng.uniform(1.03, 1.10)), rng.uniform(.13, .17), sort=K.ROD, kind="post")
        for i in range(n - 1):
            for up in (.36, .68, .97):
                a, b = h * up + rng.normal(0, .02, 2)
                M.bar(at(i, a), at(i + 1, b), rng.uniform(.085, .11), sort=K.ROD, kind="rail")


def _solid(M, p: np.ndarray, foot: np.ndarray, top: np.ndarray, thick: float, face, cap, over: float, lid: float, ends=(True, True)) -> None:
    """A wall along p, upright on both sides, with its coping: `over` is how far that stands out, `lid` how thick it is."""
    d = np.diff(p, axis=0)
    d /= np.maximum(np.linalg.norm(d, axis=1), 1e-6)[:, None]
    side = np.column_stack([-d[:, 1], d[:, 0]])
    n = np.vstack([side[:1], side[:-1] + side[1:], side[-1:]])
    n /= np.maximum(np.linalg.norm(n, axis=1), .3)[:, None]
    n[1:-1] /= np.clip((n[1:-1] * side[1:]).sum(1), .5, 1)[:, None]  # it keeps its thickness round a corner
    u = np.r_[0, np.cumsum(np.linalg.norm(np.diff(p, axis=0), axis=1))]

    def strip(half: float, y0, y1, kind) -> None:
        for s in (1, -1):
            q = p + n * half * s
            for i in range(len(p) - 1):
                a, b = (i, i + 1) if s < 0 else (i + 1, i)
                M.face([(q[a, 0], y0[a], q[a, 1]), (q[b, 0], y0[b], q[b, 1]), (q[b, 0], y1[b], q[b, 1]), (q[a, 0], y1[a], q[a, 1])], (float(side[i, 0] * s), 0.0, float(side[i, 1] * s)),
                       kind, [(u[a], 0.0), (u[b], 0.0), (u[b], 1.0), (u[a], 1.0)])
        l, r = p - n * half, p + n * half
        for i, out in ((0, -d[0]), (-1, d[-1])):
            if not ends[i]:
                continue
            a, b = (l[i], r[i]) if i else (r[i], l[i])
            M.face([(a[0], y0[i], a[1]), (b[0], y0[i], b[1]), (b[0], y1[i], b[1]), (a[0], y1[i], a[1])], (float(out[0]), 0.0, float(out[1])), kind, [(0.0, 0.0), (2 * half, 0.0), (2 * half, 1.0), (0.0, 1.0)])
        for y, up in ((y1, 1), (y0, -1)) if half > thick / 2 else ((y1, 1),):
            for i in range(len(p) - 1):
                q = [(l[i], i), (r[i], i), (r[i + 1], i + 1), (l[i + 1], i + 1)]
                M.face([(float(v[0]), float(y[j]), float(v[1])) for v, j in (q if up < 0 else q[::-1])], (0.0, float(up), 0.0), kind)

    strip(thick / 2, foot, top - lid, face)
    if lid:
        strip(thick / 2 + over, top - lid, top, cap)


def _stands(p: np.ndarray, y: np.ndarray) -> list[slice]:
    """Where a wall can stand, by the posts of its line and the ground at each: nobody stacks one straight up a cliff. Where the ground under a line is that steep,
    the survey is too coarse for it (the terraces of Machu Picchu in cells of 30 m), and what it would draw is a row of loose posts down the rock."""
    if len(p) < 2:
        return []
    ok = np.abs(np.diff(y)) <= .85 * np.hypot(*np.diff(p, axis=0).T)
    ends = np.flatnonzero(np.diff(np.concatenate([[0], ok.astype(int), [0]])))
    long = lambda a, b: b - a == len(ok) or np.hypot(*np.diff(p[a:b + 1], axis=0).T).sum() > 4
    return [slice(a, b + 1) for a, b in zip(ends[::2], ends[1::2]) if long(a, b)]


def plan(w) -> list[dict]:
    """What stands where: for each piece its sort, the points it goes through, the ground there and its top. Once."""
    if getattr(w, "_fences", None) is not None:
        return w._fences
    w._fences = out = []
    todo = lines(w)
    if not todo:
        return out
    where, town, g = region(w.place, w.frame.lat, w.frame.lon, w.origin_elevation), _street(w), w.grids[0]
    todo.sort(key=lambda t: float(np.hypot(*t[1].T).min()))
    scan = (w.data.get("scans") or [None])[0]
    over = None if scan is None else np.where(scan.roof > .1, 0, scan.surface - scan.ground)
    in_open = [not town(line[len(line) // 2]) for _, line in todo]
    long = [float(shapely.LineString(line).length) for _, line in todo]
    custom = usual([(q, o, m) for (q, _), o, m in zip(todo, in_open, long)], where)
    metres, told = {}, 0
    square = [q.geom for q in w.data["near"].get("land_use", []) if q.props.get("class") in ("pedestrian", "plaza") and q.geom.geom_type in ("Polygon", "MultiPolygon")]
    square = shapely.union_all([shapely.make_valid(q).buffer(5) for q in square]) if square else None  # and the steps beside it
    basins = [q.geom for kind in ("water", "infrastructure") for q in w.data["near"].get(kind, []) if (q.props.get("class") == "fountain" or _tags(q).get("amenity") == "fountain") and q.geom.area > 0]
    basins = shapely.union_all(basins) if basins else None
    halls = [q["poly"] for q in w.data.get("tombs") or [] if q["kind"] == "registan"]
    halls = shapely.union_all(halls) if halls else None  # nobody strings wire before a mosque's portal
    for i, (q, line) in enumerate(todo):
        seed = sum(map(ord, str(q.props.get("id") or i))) * 131 + int(long[i] * 10)
        rng = np.random.default_rng(seed)
        paved = not in_open[i] and _paved(w, line)
        sort = said(q, in_open[i], paved) or custom[q.props.get("class") == "wall", in_open[i]]
        if sort in ("boards", "rails") and square is not None and shapely.LineString(line).intersection(square).length > .5 * long[i]:
            basin = basins is not None and basins.distance(shapely.LineString(line)) < 9
            sort = "iron" if basin else "barrier"  # (what goes round a fountain is a low rail, and stays there)
        elif (paved or halls is not None and halls.distance(shapely.LineString(line)) < 45) and sort in ("boards", "wire", "netting", "mesh"):
            sort = "iron"
        h = garden._metres(q.props.get("height") or _tags(q).get("height"))
        told += h is not None
        wall = sort in WALLS
        p = posts(line, STEP.get(sort, 1.6))
        if h is None and wall and over is not None:
            r, c = (np.clip(np.rint(v).astype(int), 0, g.n - 1) for v in g.rc(p[:, 0], p[:, 1]))
            m = float(np.quantile(over[r, c], .4))
            h = m if .45 < m < 2.6 else None
        h = float(np.clip(h or (.72 if sort == "iron" and basins is not None and basins.distance(shapely.LineString(line)) < 9 else 1.02 if paved and sort in ("iron", "rails") else TALL[sort]) * rng.uniform(.94, 1.06), .3, 6))
        y = w.height(p[:, 0], p[:, 1])
        top = y + h
        if len(top) > 4:  # a wall's top is laid to a line, and does not follow every bump
            pad = np.pad(top, 2, mode="edge")
            top = np.maximum((pad[:-4] + pad[1:-3] + pad[2:-2] + pad[3:-1] + pad[4:]) / 5, y + .6 * h)
        if _tags(q).get("ruins"):  # (ruins.py) no longer level: stones have come down at every place but a few
            wild = np.interp(np.arange(len(top)), np.arange(0, len(top) + 2, 2), rng.uniform(-.8, .35, len(np.arange(0, len(top) + 2, 2))))
            top = np.maximum(top + wild, y + .35)
        if sort == "drystone":
            top = top + rng.uniform(-.04, .06, len(top))
        for k in _stands(p, y) if wall else [slice(None)]:
            out.append(dict(sort=sort, line=p[k], foot=y[k], top=top[k], high=h, seed=seed))
        metres[sort] = metres.get(sort, 0) + long[i]
    names = dict(wire="wire", netting="sheep netting", mesh="chain link", iron="iron railings", rails="post and rail", boards="boards", barrier="crowd barriers", glass="glass", concrete="concrete", stone="stone", drystone="dry stone", brick="brick", plaster="plastered", white="whitewashed")
    w.note("fences and garden walls", "mapped", "Overture infrastructure", ", ".join(f"{m:,.0f} m {names[s]}" for s, m in sorted(metres.items(), key=lambda t: -t[1]))
           + f". Their lines are the map's, and so is the height of {told} of them; what the map does not say they are made of is like its neighbours, or as the country has it")
    return out


THICK = dict(brick=.24, plaster=.30, white=.30, concrete=.22, drystone=.52, stone=.40)
LID = dict(brick=(.04, .07), plaster=(.04, .06), white=(0, 0), concrete=(0, 0), drystone=(.02, .14), stone=(.05, .08))  # how far its coping stands out, and how thick that is


def things(w):
    """(outline, tags) of each piece of wall, for landmarks.py: they are raised with the houses and wear what houses wear."""
    from . import chandi, embank, necropolis, teocalli
    rock = [g for g in w.data.get("grounds") or [] if g["laid"] == "rock"]
    for q in plan(w):
        if q["sort"] not in WALLS:
            continue
        cut_ = embank.dressed_as(w, shapely.LineString(q["line"])) if q["sort"] in ("drystone", "stone") else {}
        if not cut_ and any(t["kind"] != "registan" for t in w.data.get("tombs") or []) and q["sort"] in ("drystone", "stone"):
            cut_ = {"stone": teocalli.colour(w) if any(t["kind"] == "teocalli" for t in w.data["tombs"]) else chandi.STONE if any(t["kind"] in ("mandala", "candi") for t in w.data["tombs"]) else necropolis.STONE, "dressed": True}  # new walls round old tombs, of sawn blocks from the same quarries
        elif not cut_ and q["sort"] in ("drystone", "stone") and (on := [g for g in rock if shapely.LineString(q["line"]).intersects(g["geom"])]):
            cut_ = {"stone": on[0].get("colour") or necropolis.STONE, "dressed": True}  # on a famous rock the walls are footings of old buildings and edges of terraces, squared and knee-high
            q["top"] = np.minimum(q["top"], np.asarray(q["foot"]) + .75)
        q["sort"] = "stone" if cut_.get("dressed") else q["sort"]
        n = max(1, round((len(q["line"]) - 1) / 20))
        cut = np.linspace(0, len(q["line"]) - 1, n + 1).round().astype(int)
        for a, b in zip(cut, cut[1:]):
            shape = shapely.LineString(q["line"][a:b + 1]).buffer(THICK[q["sort"]] / 2, cap_style="flat")
            if shape.geom_type == "Polygon" and shape.area > .1:
                yield shape, {k: q[k][a:b + 1] for k in ("line", "foot", "top")} | {"sort": q["sort"], "height": q["high"], "seed": q["seed"], "ends": (a == 0, b == len(q["line"]) - 1)} | cut_


def look(p: dict, where: str, F):
    """The family a piece of wall belongs to, out of a plain one: the pieces of one wall are of one colour."""
    from dataclasses import replace

    from . import facades as fa
    from .spans import STONES
    stone = STONES.get(where, ("#a19a8c", "#958e80")) if where != "low" else ("#a39a8a",)  # (the bridges of the low countries are of brick)
    stone = (p["stone"],) if p.get("stone") else stone  # what is quarried there is what a wall is of
    pale = ("#a8a297", "#b0aa9e")
    sort, one = p.get("sort", "stone"), lambda c: (c[p.get("seed", 0) % len(c)],)
    if p.get("dressed"):  # beside a monument's own paving: of the same stone, and as smooth
        return replace(F, walls=(p["stone"],), skin=fa.ASHLAR, trim=(p["stone"],))
    if sort == "brick":
        return replace(F, walls=one(("#8d5a45", "#95614a", "#86523f")), skin=fa.BRICK, trim=one(pale))
    if sort in ("plaster", "white"):
        c = ("#efece4", "#e9e6de") if sort == "white" else ("#cdbfa6", "#d6cab4", "#c4b196", "#d9d2c3")
        return replace(F, walls=one(c), skin=fa.STUCCO, trim=one(c if sort == "white" else stone))
    if sort == "concrete":
        return replace(F, walls=one(("#a9a59b", "#b1ada3", "#9d998f")), skin=fa.CONCRETE, trim=("#aca89e",))
    return replace(F, walls=one(stone), skin=fa.DRYSTONE if sort == "drystone" else fa.RUBBLE, trim=one(stone))


def raise_wall(j, M, look, rng):
    from .buildings import BLANK, TRIM
    t = j.tags
    over, lid = LID[t["sort"]]
    _solid(M, t["line"], t["foot"] - .35, t["top"], THICK[t["sort"]], BLANK, BLANK if t["sort"] in ("drystone", "white") else TRIM, over, lid, t["ends"])
    return float(t["top"].max()), True, True


def stand(w, out: K.Kit) -> None:
    """Put up what is not a wall: boards into `out`, and what is made of members into w.data["fences"], a kit of its own, since a photo may bring its own fence."""
    w.data["fences"] = None
    F = K.Kit({"wire": (K.METAL, "#8e9290", 0), "stake": (K.METAL, "#5d6b57", 0), "tube": (K.METAL, "#979c9d", 0), "iron": (K.METAL, "#2b2e30", 0)})
    steel = w.place.get("cc") in ("US", "CA", "MX", "AU", "NZ", "ZA", "AR")
    for q in plan(w):
        if q["sort"] in WALLS or len(F.members) > MOST:
            continue
        rng = np.random.default_rng(q["seed"] + 1)
        wood = str(rng.choice(TANNED if q["sort"] == "netting" else WOODS))
        if q["sort"] == "boards":
            M = K.Kit({"face": (K.WOOD, wood, .14), "cap": (K.WOOD, wood, 0)})
            _solid(M, q["line"], q["foot"] - .1, q["top"], .045, "face", "cap", .015, .03)
            out.join(M)
        else:
            for k in ("post", "rail"):  # all of a place's posts have seen the same weather: the nearest fence says
                F.wear.setdefault(k, (K.WOOD, wood, 0))
            _fence(F, q["sort"], q["line"], q["foot"], q["high"], rng, steel)
    _trellis(w, F)
    w.data["fences"] = K.pack(F)


def _trellis(w, F) -> None:
    """What a vineyard's rows are tied to: a stake every few paces, a stouter one at either end, and wires between them."""
    A = vines.rows(w)
    if len(A) and vines.kind(w)["form"] == "vine":  # (a field's row in leaf has its posts and wires within it)
        A = A[~w._mapped]
    A = A[np.hypot(A[:, 1], A[:, 2]) < vines.STRUNG]
    rng = np.random.default_rng(61)
    for line in vines.lines(A):
        if len(F.members) > MOST:
            return
        F.wear.setdefault("vine post", (K.WOOD, "#75685a", .16))
        on = np.diff(line, axis=0)
        line = np.vstack([line[0] - on[0] / np.hypot(*on[0]) * .5, line[1:-1], line[-1] + on[-1] / np.hypot(*on[-1]) * .5])
        p = posts(line, vines.POST)
        y, top = w.height(p[:, 0], p[:, 1]), vines.WIRES[-1]
        for i in range(len(p)):
            end, lean = i in (0, len(p) - 1), rng.normal(0, .02, 2)
            F.bar((p[i, 0], y[i] - .3, p[i, 1]), (p[i, 0] + lean[0], y[i] + top + rng.uniform(.04, .14), p[i, 1] + lean[1]), rng.uniform(.052, .068) * (1.35 if end else 1), sort=K.HEWN, kind="vine post")
        for up in vines.WIRES:
            _wires(F, p, y, up, .0026, "wire")
