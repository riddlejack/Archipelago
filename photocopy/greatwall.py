"""The Great Wall as the Ming built it: wherever the map draws 长城, at Mutianyu, Badaling, Jinshanling, Simatai, from ridge to ridge as far as one can see.

The map has its line and most of its towers' outlines. The rest follows a rule, for it was built by the length to one pattern: a foot of squared granite six to seven metres broad,
gray brick above it, drawn in as it rises, a way on top broad enough for five horses, and a breastwork with gaps on both sides. Where the ridge is steep the way becomes stairs
and the breastwork goes down in steps. Its height over the ground on either side is what the ridge leaves of about seven metres. People walk on it, so the ground itself is
brought up to the way within its walls.
"""

from __future__ import annotations

import math
import re

import numpy as np
import shapely
from . import nd as ndimage

from . import kit as K

NAME = re.compile(r"长城|長城|great wall of china|great wall\b", re.I)
WALKED = re.compile(r"(.*长城(\s*段.*)?|.*长城\s*\d+\s*段.*|.*关城城墙|great wall)", re.I)  # paths and stairs that go by the wall's own name are its way; "the path beside the Great Wall" is not
TOWER = re.compile(r"[一二三四五六七八九十]楼$|敌楼|敌台|烽火台$|watchtower|beacon tower", re.I)
LANDS = {"CN"}
HIGH, FOOT, WAY = 6.6, 3.45, 2.25  # metres: over the ridge, half its breadth at the foot, and half the way between the breastworks
LOOPS, BRICKS = 100, 34  # how far off one can see through a loophole, and tell the bricks of a coping or a stair from each other
THICK, BREAST, MERLON, EVERY, GAP = .42, .85, 1.75, 2.35, .52  # of the breastwork: thickness, height at a gap and at a merlon, from one merlon to the next, how wide a gap is
GRANITE, BRICK, PAVED, DIRT = "#aca292", "#94897a", "#c0baac", "#8f897b"
COPING, SOOTED, SPLASHED = ("#77726a", "#6c6760", "#827c71", "#746c60"), "#787064", "#857b6c"  # the bricks on top are gray and rounded, those under them black with rain, the lowest dirty with splashes
LIME = -1.25e4  # in `foot`: brick laid in lime mortar as wide as a finger, each fired its own shade (bridges.ts)
DRY = -1e4  # and that this stone stands in no water: nought would draw a tide line on it
STEP = 1.2  # metres along it between two sections
STEEP, RISER = .125, .17  # steeper than this the way is stairs, long and low ones first; and how high each is


def _said(f) -> str:
    n = f.props.get("names") or {}
    return " ".join([str(n.get("primary") or ""), *(str(v) for k, v in (n.get("common") or []) if k in ("en", "zh"))]) if isinstance(n, dict) else str(f.name or "")


def _first(f) -> str:
    n = f.props.get("names")
    return str(n.get("primary") or "") if isinstance(n, dict) else ""


def _merged(lines: list) -> list:
    u = shapely.line_merge(shapely.union_all(lines))
    return [q for q in getattr(u, "geoms", [u]) if q.length > 12]


def take(w) -> None:
    """Finds it on the map, and takes its line, its towers and its outlines from what else would be built of them."""
    if ((getattr(w, "place", None) or {}).get("cc") or "") not in LANDS:
        return
    near, seen = (w.data.get("near") or {}), {}
    for ring in ("near", "mid"):
        for f in (w.data.get(ring) or {}).get("infrastructure", []):
            if f.props.get("class") == "city_wall" and f.geom.geom_type in ("LineString", "MultiLineString") and NAME.search(_said(f)):
                seen.setdefault(f.props.get("id") or f.geom.wkt[:80], f.geom)
    ways = {}
    for ring in ("near", "mid"):  # where only its way is mapped, as over most of Badaling
        for f in (w.data.get(ring) or {}).get("segment", []):
            if f.props.get("class") in ("steps", "path", "footway", "pedestrian") and f.geom.geom_type == "LineString" and WALKED.fullmatch(_first(f)):
                ways.setdefault(f.props.get("id") or f.geom.wkt[:80], f.geom)
    if not seen and not ways:
        return
    lines = _merged(list(seen.values())) if seen else []
    if ways:
        had = shapely.union_all([q.buffer(16) for q in lines])
        rest = [g for v in ways.values() for g in shapely.get_parts(v.difference(had)) if g.length > 1]
        lines += [q for q in (_merged(rest) if rest else []) if q.length > 30]
    if not lines:
        return
    about = shapely.union_all([q.buffer(7) for q in lines])
    towers = {}
    for ring in ("near", "mid"):
        got = w.data.get(ring) or {}
        for kind in ("infrastructure", "building"):
            keep = []
            for f in got.get(kind, []):
                on = f.geom.intersects(about)
                if on and (f.props.get("class") in ("defensive", "watchtower") and f.geom.geom_type in ("Polygon", "Point") or kind == "building" and f.geom.geom_type == "Polygon" and f.geom.area < 300 and TOWER.search(_first(f))):
                    towers.setdefault(f.props.get("id") or f.geom.centroid.wkt, f.geom)
                elif not (on and (f.props.get("class") == "city_wall" or kind == "building" and f.geom.intersection(about).area > .45 * f.geom.area)):
                    keep.append(f)
            if kind in got:
                got[kind] = keep
    close = shapely.union_all([q.buffer(400, quad_segs=4) for q in lines])
    for ring in ("near", "mid"):  # nothing may be built high beside it: a cable car's station, a tea house, no blocks of flats on the ridge
        for f in (w.data.get(ring) or {}).get("building", []):
            if not f.props.get("height") and not f.props.get("num_floors") and f.geom.intersects(close):
                f.props["num_floors"] = 1
    near["segment"] = [f for f in near.get("segment", []) if not (f.geom.intersects(about) and f.geom.intersection(about).length > .8 * f.geom.length)]  # its own way is laid on it
    w.data["great_wall"] = {"lines": lines, "towers": [q for q in towers.values()]}


def strip(w, wide: float = FOOT + 2.2) -> list:
    """The ground it takes, where no tree stands."""
    q = w.data.get("great_wall")
    return [s.buffer(wide) for s in q["lines"]] + [_square(t).buffer(3) for t in q["towers"]] if q else []


def _square(q):
    """A tower's outline; of a dot on the map a tower of the usual size."""
    if q.geom_type == "Point":
        return q.buffer(4.6, cap_style="square")
    return shapely.minimum_rotated_rectangle(q)


def runs(w) -> list[dict]:
    """Every stretch of it, section by section: where, which way it goes, how high the way lies, and where it passes through a tower."""
    q = w.data.get("great_wall")
    if not q:
        return []
    if "runs" in q:
        return q["runs"]
    out, squares = [], [_square(t) for t in q["towers"]]
    for line in q["lines"]:
        n = max(3, round(line.length / STEP))
        s = np.linspace(0, line.length, n + 1)
        P = shapely.get_coordinates(shapely.line_interpolate_point(line, s))
        P = np.stack([ndimage.gaussian_filter1d(P[:, k], 2.2, mode="nearest") for k in (0, 1)], 1)
        way = np.gradient(P, axis=0)
        way /= np.maximum(np.linalg.norm(way, axis=1, keepdims=True), 1e-9)
        out_ = np.stack([-way[:, 1], way[:, 0]], 1)  # to its right as one goes
        side = [w.height(*(P + out_ * k).T) for k in (-FOOT, 0, FOOT)]
        ground = ndimage.gaussian_filter1d(np.maximum(side[1], (side[0] + side[2]) / 2 + .4), 5.0, mode="nearest")  # (they levelled the ridge for it; the survey is coarser than its bumps)
        y = np.maximum(ground + HIGH, np.maximum(side[0], side[2]) + 2.6)
        y = ndimage.gaussian_filter1d(y, 2.5, mode="nearest")
        room = np.full(n + 1, -1)
        for i, t in enumerate(squares):
            hit = np.flatnonzero(shapely.contains_xy(t.buffer(.4), P[:, 0], P[:, 1]))
            if len(hit):
                room[hit] = i
                y[hit] = float(np.median(y[hit]))
        # up to a tower's level floor by a few stairs
        for i in {int(v) for v in room if v >= 0}:
            a, b = np.flatnonzero(room == i)[[0, -1]]
            for edge, step in ((a, -1), (b, 1)):
                for k in range(1, 9):
                    j = edge + step * k
                    if 0 <= j <= n and room[j] < 0:
                        y[j] = y[edge] + (y[j] - y[edge]) * (k / 9) ** .8
        out.append(dict(P=P, out=out_, y=y, s=np.r_[0, np.cumsum(np.linalg.norm(np.diff(P, axis=0), axis=1))], sides=(side[0], side[2]), room=room))
    q["runs"], q["squares"] = out, squares
    return out


def raised(w) -> None:
    """The ground brought up to its way within its walls, so that whoever stands or walks there stands on it."""
    from . import surface
    g = w.grids[0]
    for r in runs(w):
        if not np.any(g.contains(r["P"][:, 0], r["P"][:, 1], 3)):
            continue
        x, z = g.centres()
        middle = shapely.LineString(r["P"])
        near = surface.rasterize([(middle.buffer(WAY - .15), 1)], g) > 0
        for i in {int(v) for v in r["room"] if v >= 0}:
            near |= surface.rasterize([(w.data["great_wall"]["squares"][i].buffer(-.9), 1)], g) > 0
        if not near.any():
            continue
        w.ground[0][near] = (np.interp(shapely.line_locate_point(middle, shapely.points(x[near], z[near])), r["s"], r["y"]) - .06).astype(w.ground[0].dtype)


def laid(w) -> None:
    """What lies on the way is paving, whatever the land beside it is: people stroll there and nothing grows."""
    from . import surface
    from .raster import Grid
    g, k = w.grids[0], w.data["classes"][0]
    if R := runs(w):
        way = surface.rasterize([(shapely.LineString(r["P"]).buffer(WAY), 1) for r in R], Grid(g.half, k.shape[0], g.cx, g.cz)) > 0
        k[way] = surface.PAVING


class _Heap:
    def __init__(self):
        self.M = K.Kit()

    def quad(self, q, uv, stuff, tone, size, n=None):
        """`tone`: one colour, or one for each corner"""
        m = np.cross(np.subtract(q[1], q[0]), np.subtract(q[2], q[0])) if n is None else np.asarray(n, float)
        m = m / max(float(np.linalg.norm(m)), 1e-9)
        M, k = self.M, len(self.M.P)
        M.P += [tuple(map(float, p)) for p in q]; M.N += [tuple(map(float, m))] * 4; M.U += [tuple(map(float, u)) for u in uv]
        M.S += [stuff] * 4; M.C += [tone] * 4 if isinstance(tone, str) else list(tone); M.G += [size] * 4; M.F += [LIME if stuff == K.BRICK else DRY] * 4; M.K += [self.kind] * 4; M.R += [0] * 4
        M.T += [(k, k + 1, k + 2), (k, k + 2, k + 3)]

    from .buildings import BLANK as kind


def _length(H: _Heap, r: dict, rng, fine: bool) -> None:
    P, o, y, s, (gl, gr), room = r["P"], r["out"], r["y"], r["s"], r["sides"], r["room"]
    n = len(P) - 1
    at = lambda i, d, h: (P[i, 0] + o[i, 0] * d, h, P[i, 1] + o[i, 1] * d)
    edge = WAY + THICK
    for i in range(n):
        if room[i] >= 0 and room[i + 1] >= 0:
            continue
        j, u0, u1 = i + 1, s[i], s[i + 1]
        for k, g in ((-1, gl), (1, gr)):
            f = lambda i_, h: k * (edge + .10 + (FOOT - edge) * min(max((y[i_] - h) / HIGH, 0), 1.5))  # leaning in as it rises
            low = [min(g[i], y[i] - 1) - 1.2, min(g[j], y[j] - 1) - 1.2]
            mid = [max(low[q] + .6, y[c] - HIGH * .52) for q, c in enumerate((i, j))]
            for a, b, stuff, tone, size in ((low, mid, K.STONE, GRANITE, .42), (mid, [y[i] - .06, y[j] - .06], K.BRICK, BRICK, .11)):
                q = [at(i, f(i, a[0]), a[0]), at(j, f(j, a[1]), a[1]), at(j, f(j, b[1]), b[1]), at(i, f(i, b[0]), b[0])]
                uv = [(u0, a[0]), (u1, a[1]), (u1, b[1]), (u0, b[0])]
                H.quad(q[::-1] if k < 0 else q, uv[::-1] if k < 0 else uv, stuff, tone, size)
            if fine:  # the course that stands out where the breastwork begins, and throws the rain off the wall
                e0, e1 = k * (edge + .10), k * (edge + .24)
                for h0, h1, d0, d1 in ((-.10, .02, e1, e1), (.02, .021, e1, k * edge), (-.10, -.101, e0, e1)):
                    q = [at(i, d0, y[i] + h0), at(j, d0, y[j] + h0), at(j, d1, y[j] + h1), at(i, d1, y[i] + h1)]
                    H.quad(q[::-1] if k < 0 else q, [(u0, 0), (u1, 0), (u1, .12), (u0, .12)][::-1 if k < 0 else 1], K.STONE, GRANITE, 5.0)
        # the way: level across, a ramp of slabs or a flight of stairs
        rise = y[j] - y[i]
        stairs = fine and abs(rise) > STEEP * (u1 - u0)
        steps = max(1, round(abs(rise) / RISER)) if stairs else 1
        for q in range(steps):
            t0, t1 = q / steps, (q + 1) / steps
            h0, h1 = (y[i] + rise * t0, y[i] + rise * t1) if not stairs else ((y[i] + rise * (t1 if rise > 0 else t0),) * 2)
            A, B = P[i] + (P[j] - P[i]) * t0, P[i] + (P[j] - P[i]) * t1
            oa, ob = o[i] + (o[j] - o[i]) * t0, o[i] + (o[j] - o[i]) * t1
            put = lambda c, v, d, h: (c[0] + v[0] * d, h, c[1] + v[1] * d)
            close = fine and math.hypot(*A) < BRICKS
            if stairs and close:
                _stair(put, H, (A, oa), (B, ob), h0, abs(rise) / steps, rise > 0, rng)
                continue
            # dirt and grass gather along both breastworks, and nobody treads there
            for e0, e1, c0, c1 in ((-edge, -WAY + .28, DIRT, DIRT), (-WAY + .28, -WAY + .75, DIRT, PAVED), (-WAY + .75, WAY - .75, PAVED, PAVED), (WAY - .75, WAY - .28, PAVED, DIRT), (WAY - .28, edge, DIRT, DIRT)) if fine else ((-edge, edge, PAVED, PAVED),):
                H.quad([put(A, oa, e0, h0), put(A, oa, e1, h0), put(B, ob, e1, h1), put(B, ob, e0, h1)], [(e0, u0 + (u1 - u0) * t0), (e1, u0 + (u1 - u0) * t0), (e1, u0 + (u1 - u0) * t1), (e0, u0 + (u1 - u0) * t1)], K.STONE, (c0, c1, c1, c0), .34, (0, 1, 0))
            if stairs:
                c, v = (A, oa) if rise > 0 else (B, ob)
                lo, hi = (h0 - abs(rise) / steps, h0)
                foot, lip = lo + (hi - lo) * .30, hi - .035  # dirt lies along its foot, and its edge is worn pale: by these a flight is seen from below, where no tread shows
                for l, h, tone in ((lo, foot, "#4d4941"), (foot, lip, "#8b8578"), (lip, hi, "#d3cdbf")):
                    q4 = [put(c, v, -edge, l), put(c, v, edge, l), put(c, v, edge, h), put(c, v, -edge, h)]
                    H.quad(q4 if rise > 0 else q4[::-1], [(-edge, l), (edge, l), (edge, h), (-edge, h)][::1 if rise > 0 else -1], K.STONE, tone, 5.0)
    # the breastwork, merlon by merlon, each level by itself
    many = max(1, round(s[-1] / EVERY))
    for m in range(many):
        a, b = m * s[-1] / many, (m + 1) * s[-1] / many
        c = np.interp([a, b - GAP, b, (a + b) / 2], s, np.arange(n + 1))
        if room[int(np.clip(round(c[3]), 0, n))] >= 0:
            continue
        spot = lambda q: np.array([np.interp(q, np.arange(n + 1), v) for v in (P[:, 0], P[:, 1], o[:, 0], o[:, 1], y)])
        A, G, Z = spot(c[0]), spot(c[1]), spot(c[2])
        base, top = min(A[4], Z[4]) - .05, max(A[4], Z[4]) if abs(Z[4] - A[4]) < .5 else (A[4] + Z[4]) / 2 + .25
        for k in (-1, 1):
            tall = MERLON + rng.uniform(-.04, .04)
            _block(H, A, G, k, base, top + tall, rng, cap=True, hole=(max(A[4], G[4]) + .62 + .06 * rng.random()) if fine else None)
            _block(H, G, Z, k, base, top + BREAST, rng, cap=False)


def _stair(put, H: _Heap, a, b, h: float, riser: float, up: bool, rng) -> None:
    """One step near by: bricks laid side by side, no two quite level, trodden hollow in the middle and pale along the edge where the feet go."""
    edge, many = WAY + THICK, 13
    (c, v), (d, w) = (a, b) if up else (b, a)  # c: its front edge
    for i in range(many):
        e0, e1 = -edge + 2 * edge * i / many, -edge + 2 * edge * (i + 1) / many
        m = abs((e0 + e1) / 2) / edge
        top = h - .035 * (1 - m * m) + rng.uniform(-.007, .007)
        foot, lip, soil = h - riser - .04, top - .03, m > .82
        light = rng.uniform(.90, 1.06) * (.80 if soil else 1)
        shade = lambda tone: "#" + "".join(f"{min(255, round(int(tone[k:k + 2], 16) * light)):02x}" for k in (1, 3, 5))
        n = -1 if up else 1
        H.quad([put(c, v, e0, top), put(c, v, e1, top), put(d, w, e1, top), put(d, w, e0, top)][::-n], [(0, 0), (.4, 0), (.4, .4), (0, .4)][::-n], K.STONE, shade(PAVED), 5.0, (0, 1, 0))
        for l, k, tone in ((foot, foot + riser * .36, "#4d4941"), (foot + riser * .36, lip, "#8b8578"), (lip, top, "#cbc5b7")):
            H.quad([put(c, v, e0, l), put(c, v, e1, l), put(c, v, e1, k), put(c, v, e0, k)][::-n], [(0, l), (.4, l), (.4, k), (0, k)][::-n], K.STONE, shade(tone), 5.0)
        for e, way in ((e0, 1), (e1, -1)):  # the hair of a joint between it and the next
            H.quad([put(c, v, e, top + .0015), put(c, v, e + way * .006, top + .0015), put(d, w, e + way * .006, top + .0015), put(d, w, e, top + .0015)][::-n * way], [(0, 0), (.01, 0), (.01, .4), (0, .4)], K.STONE, "#5d574c", 5.0, (0, 1, 0))


def _block(H: _Heap, A, B, k, y0, y1, rng, cap, hole=None) -> None:
    """A piece of breastwork between two spots of the way, on its left (k -1) or right; `cap`: whether it is a merlon; `hole`: how high the loophole through it begins"""
    d0, d1, long = WAY, WAY + THICK, math.dist(A[:2], B[:2])
    u, away = float(rng.uniform(0, 30)), math.hypot(A[0], A[1])
    at = lambda t, d, h: tuple(A[c] + (B[c] - A[c]) * t / long + (A[c + 2] + (B[c + 2] - A[c + 2]) * t / long) * k * d if c < 2 else h for c in (0, 9, 1))
    if hole is not None and away < LOOPS and long > 1:
        _loophole(H, at, k, long, (y0, hole, y1), u)
    else:
        for d, way in ((d1, 1), (d0, -1)):
            _face(H, at, d, k * way, 0, long, y0, y1, u, y0, y1 if away < LOOPS else None)
    for t, way in ((0, 1), (long, -1)):  # its two ends
        for h0, h1, c0, c1 in _tones(y0, y1, y0, y1 if away < LOOPS else None):
            q = [at(t, d0, h0), at(t, d1, h0), at(t, d1, h1), at(t, d0, h1)]
            H.quad(q[::k * way], [(u, h0), (u + THICK, h0), (u + THICK, h1), (u, h1)][::k * way], K.BRICK, (c0, c0, c1, c1)[::k * way], .11)
    # its coping: one course of gray bricks across the wall, a hand high, their backs rounded so that rain runs off
    many = max(1, round(long / .40)) if away < BRICKS else 1
    for i in range(many):
        t0, t1 = long * i / many - (.025 if i == 0 and cap else 0), long * (i + 1) / many + (.025 if i == many - 1 and cap else 0)
        gap = .004 if many > 1 else 0
        o, lift, tone = rng.uniform(-.008, .008) if many > 1 else 0, rng.uniform(-.006, .006) if many > 1 else 0, COPING[int(rng.integers(len(COPING)))] if many > 1 else COPING[0]
        rise = .16 if cap else .11
        back = [(d0 - .035 + o, y1), (d0 - .03 + o, y1 + rise * .52 + lift), (d0 + .07 + o, y1 + rise * .88 + lift), ((d0 + d1) / 2 + o, y1 + rise + lift), (d1 - .07 + o, y1 + rise * .88 + lift), (d1 + .03 + o, y1 + rise * .52 + lift), (d1 + .035 + o, y1)]
        back = back if away < LOOPS else [back[0], back[1], back[5], back[6]]
        a, b = t0 + gap, t1 - gap
        for (e0, h0), (e1, h1) in zip(back, back[1:]):
            q = [at(a, e0, h0), at(b, e0, h0), at(b, e1, h1), at(a, e1, h1)]
            H.quad(q[::-k], [(0, 0), (b - a, 0), (b - a, .1), (0, .1)][::-k], K.STONE, tone, 5.0)
        for t, way in ((a, 1), (b, -1)):
            for v in range((len(back) - 1) // 2):  # (its end, in slices from one side to the other)
                q = [back[v], back[-1 - v], back[-2 - v], back[v + 1] if v + 1 < len(back) // 2 else tuple(np.add(back[v], back[v + 1]) / 2)]  # (the topmost ends in a point)
                q = [at(t, *b_) for b_ in q]
                H.quad(q[::k * way], [(0, 0), (.4, 0), (.4, .05), (0, .05)][::k * way], K.STONE, tone if (i, way) in ((0, 1), (many - 1, -1)) else "#4a463f", 5.0)


def _tones(h0: float, h1: float, y0: float, y1: float | None) -> list[tuple]:
    """A stretch of a wall that goes from `y0` to `y1`, cut where its colour turns: black with rain under the coping, dirty over the ground. From far off (`y1` is None) it has one"""
    if y1 is None:
        return [(h0, h1, BRICK, BRICK)]
    tone = lambda h: BRICK if y0 + .30 < h < y1 - .46 else SOOTED if h > y1 - .1 else SPLASHED if h < y0 + .3 else BRICK
    cuts = [h0, *(c for c in (y0 + .32, y1 - .45, y1 - .09) if h0 + .01 < c < h1 - .01), h1]
    return [(a, b, tone(a), tone(b)) for a, b in zip(cuts, cuts[1:])]


def _face(H: _Heap, at, d, way, t0, t1, h0, h1, u, y0, y1) -> None:
    for a, b, c0, c1 in _tones(h0, h1, y0, y1):
        q, uv = [at(t0, d, a), at(t1, d, a), at(t1, d, b), at(t0, d, b)], [(u + t0, a), (u + t1, a), (u + t1, b), (u + t0, b)]
        H.quad(q[::way], uv[::way], K.BRICK, (c0, c0, c1, c1)[::way], .11)


def _loophole(H: _Heap, at, k, long, high, u) -> None:
    """The two broad faces of a merlon with the hole through it that one shot and looked through: as wide as two hands, under a pointed head cut from one great brick."""
    (y0, a, y1), c, w, e = high, long / 2, .115, .30
    spring, tip, top = a + .38, a + .52, a + .38 + .224
    d0, d1 = WAY, WAY + THICK
    for d, way in ((d1, k), (d0, -k)):
        for t0, t1, h0, h1 in ((0, c - e, y0, y1), (c + e, long, y0, y1), (c - e, c + e, top, y1), (c - e, c + e, y0, a), (c - e, c - w, a, spring), (c + w, c + e, a, spring)):
            _face(H, at, d, way, t0, t1, h0, h1, u, y0, y1)
        for m in (-1, 1):
            for q in ([(c + m * e, spring), (c + m * w, spring), (c + m * w, top), (c + m * e, top)], [(c + m * w, spring), (c, tip), (c, top), (c + m * w, top)]):
                H.quad([at(t, d, h) for t, h in q][::-m * way], [(t, h) for t, h in q][::-m * way], K.STONE, COPING[2], 5.0)
    for line, tone in (([(c - w, a), (c + w, a)], "#6b6456"), ([(c + w, a), (c + w, spring)], SPLASHED), ([(c + w, spring), (c, tip)], SOOTED), ([(c, tip), (c - w, spring)], SOOTED), ([(c - w, spring), (c - w, a)], SPLASHED)):
        (t0, h0), (t1, h1) = line
        q = [at(t0, d0, h0), at(t1, d0, h1), at(t1, d1, h1), at(t0, d1, h0)]
        H.quad(q[::-k], [(0, 0), (.2, 0), (.2, THICK), (0, THICK)][::-k], K.STONE, tone, 5.0)


def _tower(w, q, way: np.ndarray | None, y: float | None, rng, i: int, gates=()):
    """A watchtower: a hall of brick on a foot of granite, a door where the way comes in and where it goes out, arched windows between, a platform with a breastwork on top, and on some
    a small house for the guard. `gates`: where the way crosses its outline."""
    from . import things
    c = q.centroid
    e = np.asarray(q.exterior.coords)
    a, b = e[1] - e[0], e[2] - e[1]
    if way is not None and abs(a @ way) / math.hypot(*a) < abs(b @ way) / math.hypot(*b):
        a, b = b, a  # the first of its sides runs with the wall
    L, W = math.hypot(*a), math.hypot(*b)
    turn = math.degrees(math.atan2(a[1], a[0]))
    ground = np.asarray(w.height(e[:4, 0], e[:4, 1]), float)
    inside = y is not None
    y = y if inside else float(ground.max()) + 3.4
    low = min(float(ground.min()) - 1.5, y - 3) - y
    B = {"of": "brick", "colour": BRICK, "stones": .11}
    S = {"of": "stone", "colour": GRANITE, "stones": .42}
    tall, t = 4.9 + rng.uniform(-.3, .3), 1.1
    door = {"wide": 1.35, "tall": 2.35, "foot": .02, "head": "round", "every": 40, "ring": [.28, .05]}
    n = max(2, round(L / 3.2))
    arch = lambda long, k: {"wide": .82, "tall": 1.45, "foot": 1.0, "head": "round", "every": round((long - 1.6) / k, 2), "ring": [.24, .04]}
    x, z = L / 2, W / 2

    def end(s: int) -> list[dict]:
        """The wall across the way, on the side `s` of the hall: with its door where the way comes, or windows if none does"""
        at = [(float((g - (c.x, c.y)) @ a) / L * s, float((g - (c.x, c.y)) @ (-a[1], a[0])) / L) for g in map(np.asarray, gates)]
        at = [v for u, v in at if u > x - 2.2 and abs(v) < z - .4]
        wall = lambda u, v, **k: {"is": "wall", **B, "from": [s * (x - t / 2), s * v], "to": [s * (x - t / 2), s * u], "tall": tall, "thick": t, **k}
        lo, hi = -z + t, z - t  # (told so that its outer face looks out: from high to low on the side of +x)
        if not at:
            return [wall(lo, hi, holes=door if s < 0 and not len(gates) else arch(W - 2 * t, 2))]
        mid = float(np.clip(s * at[0], lo + 1.0, hi - 1.0))
        half = min(mid - lo, hi - mid)
        rest = [(lo, mid - half), (mid + half, hi)]
        return [wall(mid - half, mid + half, holes=door), *[wall(u, v) for u, v in rest if v - u > .05]]
    parts = [{"is": "block", **S, "size": [L + .5, max(-low - .45, .5), W + .5], "at": [0, low, 0], "top": .985}, {"is": "block", **S, "stones": 5.0, "size": [L + .62, .16, W + .62], "at": [0, -.20, 0]},
             {"is": "wall", **B, "from": [-x, z - t / 2], "to": [x, z - t / 2], "tall": tall, "thick": t, "holes": arch(L, n)}, {"is": "wall", **B, "from": [x, -z + t / 2], "to": [-x, -z + t / 2], "tall": tall, "thick": t, "holes": arch(L, n)},
             *end(1), *end(-1),
             {"is": "block", **S, "stones": .40, "colour": PAVED, "size": [L - 2 * t + .1, .1, W - 2 * t + .1], "at": [0, -.08, 0]},
             {"is": "block", **B, "size": [L - .1, .5, W - .1], "at": [0, tall - .02, 0]}, {"is": "block", **S, "stones": 5.0, "size": [L + .30, .14, W + .30], "at": [0, tall + .28, 0]}]
    # round a dark core goes a passage under vaults: whoever looks in at a door or a window sees no daylight on the far wall
    if min(L, W) > 4.5:
        parts.append({"is": "block", "of": "stone", "colour": "#2b2621", "stones": 5.0, "size": [round(L - 2 * t - 2.4, 2), tall, round(W - 2 * t - 2.4, 2)], "at": [0, 0, 0]})
    top = tall + .48
    for long, at, axis in ((L, z - .2, 0), (L, -z + .2, 0), (W, x - .2, 1), (W, -x + .2, 1)):
        k = max(2, round(long / 2.1))
        step = (long - .02) / k
        size = lambda u, h: [u, h, .40] if axis == 0 else [.40, h, u]
        spot = lambda u, h: [u, h, at] if axis == 0 else [at, h, u]
        parts += [{"is": "block", **B, "size": size(long, .85), "at": spot(0, top - .06)},
                  {"is": "block", **B, "size": size(round(step - .5, 3), .95), "at": spot(round(-long / 2 + step / 2, 3), top + .78), "times": {"n": k, "step": [round(step, 3), 0, 0] if axis == 0 else [0, 0, round(step, 3)]}}]
    if i % 4 == 1 and min(L, W) > 7:  # the guard's house, with a gray roof
        l, d = L * .5, W * .46
        parts += [{"is": "block", **B, "size": [l, 2.7, d], "at": [0, top - .1, 0]}, {"is": "block", "of": "wood", "colour": "#5d2b22", "size": [l * .8, 1.9, .06], "at": [0, top, d / 2 + .02]},
                  {"is": "roof", "of": "tile", "colour": "#55565a", "size": [l, d], "at": [0, top + 2.6, 0], "tall": 1.5, "hip": 0, "eave": .6, "sag": .5}]
    M = things.moved(things.make(parts), turn, (c.x, y, c.y))
    M.F = [LIME if q == K.BRICK else DRY for q in M.S]
    return M


def stand(w, out) -> int:
    """All of it that can be seen, among what the page draws as stone."""
    from . import things
    R = runs(w)
    if not R:
        return 0
    rng, H = np.random.default_rng(1368), _Heap()
    reach = w.grids[1].half - 30
    for r in R:
        far = np.hypot(r["P"][:, 0], r["P"][:, 1])
        for near in (True, False):
            m = (far < 700) == near
            m &= far < reach
            for a, b in zip(*(np.flatnonzero(np.diff(np.r_[0, m, 0]) == q) for q in (1, -1))):
                if b - a > 3:
                    k = slice(a, min(b + 1, len(far)), 1 if near else 3)
                    _length(H, {"P": r["P"][k], "out": r["out"][k], "y": r["y"][k], "s": r["s"][k] - r["s"][a], "sides": (r["sides"][0][k], r["sides"][1][k]), "room": r["room"][k]}, rng, near)
    q = w.data["great_wall"]
    out.join(H.M)
    for i, t in enumerate(q["squares"]):
        c = t.centroid
        if math.hypot(c.x, c.y) > reach or t.area < 9:
            continue
        way, y, gates = None, None, []
        for r in R:
            on = np.flatnonzero(r["room"] == i)
            if len(on):
                way, y = r["P"][on[-1]] - r["P"][on[0]] + 1e-6, float(r["y"][on[0]])
                gates += [r["P"][k] for k, more in ((on[0], on[0] > 2), (on[-1], on[-1] < len(r["P"]) - 3)) if more]
        M = _tower(w, t, way, y, np.random.default_rng(i + 40), i, gates)
        out.join(M)
        if math.hypot(c.x, c.y) < 200:
            w.data.setdefault("in_the_way", []).extend(things.in_the_way(M, w.height))
    long = sum(float(r["s"][-1]) for r in R)
    w.note("the Great Wall", "inferred", "OpenStreetMap", f"{long / 1000:.1f} km of it on the map's own line with {len(q['squares'])} of its towers; its height, breadth and bricks follow the pattern of the Ming wall")
    return len(R)


def views(w, reach: float) -> list[tuple]:
    """Where to stand on it: on the way between the breastworks, looking along it to where most of it is seen climbing the ridges. Rows as views.py takes them: how good, x, z,
    which way, how far up, nothing, its name."""
    from . import sight
    if not (all_ := runs(w)):
        return []
    squares = w.data["great_wall"]["squares"]
    T = np.array([(t.centroid.x, t.centroid.y, math.sqrt(t.area) * .62) for t in squares]).reshape(-1, 3)
    whole = np.vstack([np.column_stack([r["P"][:, 0], r["y"] + 1.0, r["P"][:, 1]]) for r in all_])[::4]
    g, best = w.grids[0], []
    for r in all_:
        P, s, inside = r["P"], r["s"], shapely.union_all([t.buffer(6) for t in squares])
        for i in range(8, len(P) - 8, max(1, round(15 / STEP))):
            far = float(np.hypot(*P[i]))
            if far > reach or not g.contains(*P[i], 6) or inside.contains(shapely.Point(P[i])):
                continue
            eye = np.array([P[i, 0], r["y"][i] + 1.65, P[i, 1]])
            v = sight.fan(w, eye, 0, 359.5, .5, far=1500, start=3)
            to = whole - eye
            d = np.hypot(to[:, 0], to[:, 2])
            ahead = (d > 20) & (d < 1500)
            seen = ahead.copy()
            seen[ahead] = v.sees(whole[ahead], .3)
            bear, up = np.degrees(np.arctan2(to[:, 0], -to[:, 2])), np.degrees(np.arctan2(to[:, 1], np.maximum(d, 1)))
            off = T[:, :2] - P[i]
            away, side = np.hypot(*off.T), np.degrees(np.arctan2(off[:, 0], -off[:, 1]))
            for dist, b, half in zip(away, side, T[:, 2]):  # a tower stands before what is behind it
                if 1 < dist < 400:
                    seen &= ~((np.abs((bear - b + 180) % 360 - 180) < math.degrees(math.atan2(half, dist))) & (d > dist + half))
            for e in (-1, 1):
                j = int(np.clip(i + e * round(20 / STEP), 0, len(P) - 1))
                along = math.degrees(math.atan2(P[j, 0] - P[i, 0], P[i, 1] - P[j, 1]))
                for turn in (0, -10, 10, -20, 20):
                    at = seen & (np.abs((bear - along - turn + 180) % 360 - 180) < 32)
                    if at.sum() < 8:
                        continue
                    # so many metres of it, each worth less the further off it is; and rather up to it than down on it
                    much = float((4 * STEP * np.minimum(1, 120 / d[at])).sum())
                    rise = float(np.median(up[at]))
                    fore = np.abs((side - along - turn + 180) % 360 - 180) < 26
                    much -= 260 * bool((fore & (away < 32)).any())  # nothing but the wall of the next tower
                    much += 60 * bool((fore & (away > 45) & (away < 220)).any())
                    best.append((6 + 2 * min(much / 260, 1) + .5 * float(np.clip(rise / 10, -1, 1)) - .012 * abs(turn) - .45 * far / reach, *map(float, P[i]), (along + turn) % 360, float(np.clip(rise, -10, 13)) + 3, None, "The Great Wall"))
    best.sort(key=lambda q: -q[0])
    out = []
    for q in best:  # the best, and the best the other way
        if not out or len(out) < 3 and all(math.hypot(q[1] - o[1], q[2] - o[2]) > 60 for o in out):
            out.append(q)
    return out
