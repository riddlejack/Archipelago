"""Lit boards: the squares and streets of the world that are known for them, and how they hang there.

No open map says where a city's great screens are. But they stand together, in a few places everybody knows and where the town's own
rules allow or even ask for them (Times Square's zoning does), and what they hang on is mapped: fronts on a street, the more so
those that look to the middle, and a narrow house at the head of a square up to its roof. `hang` lays them out; viewer/src/screens.ts
draws them, with pictures of its own. Nobody's trade mark is among them.
"""

from __future__ import annotations

import math
from dataclasses import replace

import numpy as np
import shapely

# (place, lat, lon, reach in metres, how many of the fronts carry some, share of narrow boards that stand out over the pavement, how high they go, since)
BRIGHT = (
    ("Times Square", 40.7577, -73.9857, 330, 1.0, .10, 44, 1905), ("Piccadilly Circus", 51.51015, -0.1345, 55, .8, 0, 20, 1908), ("Shibuya", 35.6595, 139.7003, 170, .85, .25, 30, 1970),
    ("Kabukicho", 35.6942, 139.7022, 260, .55, .8, 26, 1960), ("Akihabara", 35.6995, 139.7713, 260, .6, .6, 28, 1965), ("Ginza", 35.6717, 139.7650, 130, .3, .3, 24, 1955), ("Dotonbori", 34.66875, 135.5013, 190, .95, .5, 26, 1935),
    ("Mong Kok", 22.3186, 114.1700, 340, .55, .9, 22, 1960), ("Causeway Bay", 22.2803, 114.1838, 230, .5, .6, 30, 1965), ("Tsim Sha Tsui", 22.2978, 114.1720, 300, .4, .8, 22, 1960),
    ("Myeong-dong", 37.5636, 126.9850, 240, .5, .6, 24, 1975), ("Gangnam", 37.4979, 127.0276, 280, .4, .3, 34, 1988), ("COEX", 37.5112, 127.0598, 200, .6, 0, 34, 2018), ("Ximending", 25.0421, 121.5074, 230, .65, .6, 24, 1975),
    ("Nanjing Road", 31.2352, 121.4750, 340, .35, .4, 28, 1990), ("Jiefangbei", 29.5583, 106.5775, 220, .55, .1, 34, 1997), ("Bukit Bintang", 3.1466, 101.7114, 210, .55, .2, 28, 1990), ("Siam", 13.7457, 100.5341, 240, .35, .1, 28, 1995),
    ("Dundas Square", 43.6561, -79.3803, 130, .85, 0, 30, 1998), ("Fremont Street", 36.1706, -115.1437, 240, .5, .3, 20, 1940), ("Las Vegas Strip", 36.1126, -115.1728, 900, .2, .1, 34, 1955),
    ("Obelisco", -34.6037, -58.3816, 170, .6, .1, 28, 1950), ("Callao", 40.4201, -3.7058, 90, .6, 0, 24, 1950), ("Orchard Road", 1.3040, 103.8318, 240, .25, .1, 26, 1985),
)
SHAPES = (4.0, 2.0, 1.0, .5, .25)  # what a board is, as many times as wide as it is high; the last is one that stands out over the pavement
BLADE, TICKER = 4, 5  # and a band of running words, as long as it likes
LIT, PAPER = 0, 1  # a screen, or a printed sheet with lamps on it
MOST = 420


def _fronts(poly) -> list[tuple[np.ndarray, np.ndarray, float]]:
    """The sides of an outline: where each begins, which way it runs (its outside on the left of (-dz, dx)), and how long. Pieces of one wall count as one."""
    c = np.array(shapely.geometry.polygon.orient(poly.simplify(.4), 1).exterior.coords)[:, :2]
    out = []
    for a, b in zip(c, c[1:]):
        l = float(np.hypot(*(b - a)))
        if l > 4:
            out.append((a, (b - a) / l, l))
    return out


def _outward(poly, a, d, l) -> tuple[np.ndarray, np.ndarray, np.ndarray]:
    """The same side run so that its outside lies toward (-dz, dx)."""
    n = np.array([-d[1], d[0]])
    if poly.contains(shapely.Point(*(a + d * l / 2 + n * .3))):
        return a + d * l, -d, -n
    return a, d, n


def _fit(w: float, h: float) -> int:
    return min(range(4), key=lambda i: abs(math.log(w / h / SHAPES[i])))


def _bends(sides, open_to, rng, share: float, lowest: float, highest: float) -> tuple[list[list[float]], dict[int, list[float]]]:
    """Screens that run round a corner of a house, as the great ones of such squares do: the two halves of each, left one first, and how much of each
    front they take at its left and its right end. `sides` are (a, d, n, l) as `_outward` gives them, `open_to` says which of them look on a street."""
    made, taken = [], {}
    for i, (a, d, n, l) in enumerate(sides):
        for k, (b, e, m, r) in enumerate(sides):
            turn = math.atan2(float(d[0] * e[1] - d[1] * e[0]), float(d @ e))  # to the left, seen from above, if the house bulges here
            if i == k or not (open_to[i] and open_to[k]) or np.hypot(*(a + d * l - b)) > .6 or not .5 < abs(turn) < 2.1 or float(n @ e) > 0 or min(l, r) < 6 or highest - lowest < 4:
                continue
            if rng.random() > .75 * share:
                continue
            wide = [q if q < 9.5 else float(rng.uniform(6, min(q - 3.5, 15))) for q in (l - taken.get(i, [0, 0])[0], r - taken.get(k, [0, 0])[1])]
            if min(wide) < 4:
                continue
            # their faces meet to a finger's width, out before the corner, wherever that is cut off or has a step in it
            ends = np.linalg.solve(np.column_stack([d, -e]), (b + m * .965) - (a + n * .965))
            past = (float(ends[0]) - l, -float(ends[1]))
            if not (0 < past[0] < 3 and 0 < past[1] < 3):
                continue
            whole, y, before = sum(wide) + sum(past), lowest + rng.uniform(.1, .8), len(made)
            while highest - y > 4:
                fits = [q for q in range(4) if 4 <= whole / SHAPES[q] <= highest - y]
                s = int(rng.choice(fits)) if fits else _fit(whole, highest - y)
                high, seed = whole / SHAPES[s] if fits else highest - y, int(rng.integers(0, 9999))
                if whole / high > 6:
                    break
                half = (wide[0] + past[0]) / whole
                for at, way, w, part in ((a + d * (l - (wide[0] - past[0]) / 2) + n * .75, d, wide[0] + past[0], (0.0, half)), (b + e * ((wide[1] - past[1]) / 2) + m * .75, e, wide[1] + past[1], (half, 1.0))):
                    made.append([*map(float, (at[0], y + high / 2, at[1], way[0], way[1], w, high)), s, LIT, seed, *part])
                y += high + rng.uniform(.3, .8)
            if len(made) > before:
                taken.setdefault(i, [0.0, 0.0])[1] = wide[0] + .6
                taken.setdefault(k, [0.0, 0.0])[0] = wide[1] + .6
    return made, taken


def spots(lat: float, lon: float, frame, year: int | None, reach: float = 700):
    """The bright places within reach of a world, on its own ground: (name, x, z, how far they go, and the rest of the table)."""
    for name, la, lo, r, *more in BRIGHT:
        if abs(la - lat) < .03 and abs(lo - lon) < .04 and (year or 2026) >= more[-1]:
            x, z = frame.xz(la, lo)
            if math.hypot(x, z) < reach + r:
                yield name, float(x), float(z), r, *more[:-1]


def _free(m, n, k: int, near, tree) -> bool:
    """Does the front of house k with its middle at m look on a street or a square, and not into the next house or down an alley?"""
    ray = shapely.LineString([m + n * .8, m + n * 16])
    return not any(near[q].height > 5 for q in tree.query(ray, predicate="intersects") if q != k)


def hang(w, jobs, year: int | None = None) -> list[list[float]]:
    """The boards of a world, each [x, y, z of its middle, dx, dz to the right of whoever reads it, width, height, shape, how it is lit, seed], and
    for the two halves of one that runs round a corner, which follow each other, from where to where in the picture each goes."""
    here = list(spots(w.frame.lat, w.frame.lon, w.frame, year))
    if not here:
        return []
    near = [j for j in jobs if j.near and not j.tags.get("thing")]
    tree = shapely.STRtree([j.poly for j in near])
    made = []
    for name, cx, cz, reach, share, blades, high in here:
        mid = np.array([cx, cz])
        for k, j in enumerate(near):
            before = len(made)
            if (j.min_height or 0) > 3 or j.height < 7 or j.tags.get("what") in ("church", "chapel", "statue") or j.poly.distance(shapely.Point(cx, cz)) > reach:
                continue
            sides = [(*_outward(j.poly, a, d, l), l) for a, d, l in _fronts(j.poly)]
            free = [_free(a + d * l / 2, n, k, near, tree) for a, d, n, l in sides]

            def heads(i: int) -> bool:
                """The narrow end of a block at the head of the square, in sight of its middle: boards one over the other up to the roof."""
                a, d, n, l = sides[i]
                m = a + d * l / 2
                far = float(np.hypot(*(mid - m)))
                return l < 24 and float(n @ (mid - m)) / max(far, 1) > .8 and j.height > 40 and share > .7 and not any(near[q].height > .4 * j.height for q in tree.query(shapely.LineString([m + n * 14, mid]), predicate="intersects") if q != k)
            bent, taken = _bends(sides, [f and not heads(i) for i, f in enumerate(free)], np.random.default_rng(abs(j.seed) + 31), share, j.ground + 5.2, j.ground + min(j.height - .6, high * 1.05)) if share > .5 else ([], {})
            dist = float(np.hypot(*(mid - j.poly.centroid.coords[0])))
            made += [[dist, *q] for q in bent]
            for i, (a, d, n, l) in enumerate(sides):
                if i in taken:  # what the corners leave of it
                    a, l = a + d * taken[i][0], l - sum(taken[i])
                    if l < 4:
                        continue
                m = a + d * l / 2
                far = float(np.hypot(*(mid - m)))
                if far > reach:
                    continue
                ray = shapely.LineString([m + n * .8, m + n * 13])
                over = max((near[q].ground + near[q].height for q in tree.query(ray, predicate="intersects") if q != k and near[q].height > 5), default=0.0)
                if over and not (l < 24 and share > .7 and over < j.ground + .5 * j.height):
                    continue  # it looks into the next house; but a tower at the head of the square has its boards over the low front before it too
                rng = np.random.default_rng(j.seed + 7919 * i)
                to = max(float(n @ (mid - m)) / max(far, 1), 0)  # does it look to the middle?
                ahead = shapely.LineString([m + n * 14, m + n * 26])
                wide_open = not any(near[q].height > 5 for q in tree.query(ahead, predicate="intersects") if q != k)  # on the avenue or the square, not down a side street
                head = heads(i)
                if rng.random() > share * (1 - .5 * (far / reach) ** 2) * (1.15 if wide_open else .25 + .4 * to) and not (head and wide_open):
                    continue
                top = j.ground + min(j.height - .6, j.height if head else high * rng.uniform(.6, 1.1))
                if over and not head:
                    continue
                foot = max(j.ground + 5.2, over + .8)
                if share > .75 and wide_open and l > 9 and not over and rng.random() < (.9 if head else .55):
                    tall = float(rng.uniform(.95, 1.5))
                    at = a + d * l / 2 + n * .8
                    made.append([far * (not head), *map(float, (at[0], foot + tall / 2, at[1], d[0], d[1], l - .3, tall)), TICKER, LIT, int(rng.integers(0, 9999))])
                    foot += tall + .25
                columns = 1 if head else max(1, round(l / rng.uniform(11, 22)))
                wide = l / columns
                for c in range(columns):
                    u = (c + .5) * wide
                    if not head and columns > 1 and rng.random() < .15 and not (share > .9 and far < 150):
                        continue
                    y = foot + rng.uniform(.1, 1.4)
                    while top - y > 2.4:
                        W = wide - (.5 if head else rng.choice((.5, .5, 1.2, 2.4)))
                        if W < 2.5:
                            break
                        s = int(rng.choice(4, p=(.17, .40, .27, .16) if W < 16 else (.35, .5, .15, 0)))
                        H = W / SHAPES[s]
                        if head and top - foot > 3 * W:  # five or six great ones, each as wide as the tower
                            H = float(np.clip((top - foot) / 5.6 * rng.uniform(.8, 1.15), .5 * W, 1.9 * W))
                            s = _fit(W, H)
                        if H > top - y:
                            H = top - y
                            if W / H > 5:
                                break
                            s = _fit(W, H)
                        at = a + d * (u) + n * .75
                        made.append([far * (not head), *map(float, (at[0], y + H / 2, at[1], d[0], d[1], W, H)), s, LIT if rng.random() < .72 else PAPER, int(rng.integers(0, 9999))])
                        y += H + rng.uniform(.35, 1.3)
                        if not head and rng.random() < .16 and not (share > .9 and far < 150 and y < j.ground + 25):  # (round such a square hardly a wall is bare that low)
                            break
                for _ in range(0 if i in taken else rng.poisson(blades * l / 9)):  # what stands out over the pavement
                    W = rng.uniform(.8, 1.5)
                    H = min(W * rng.uniform(2.6, 6), j.height - 4.5)
                    y = j.ground + rng.uniform(3.6, max(3.7, min(j.height - H, 13)))
                    at = a + d * (rng.uniform(.0, .06) if rng.random() < .5 else rng.uniform(.94, 1)) * l + n * (.35 + W / 2)  # at an end of the front, clear of the boards
                    if H > 1.8:
                        made.append([far, *map(float, (at[0], y + H / 2, at[1], n[0], n[1], W, H)), BLADE, LIT, int(rng.integers(0, 9999))])
            if len(made) > before:  # nothing stands out through its boards
                j.family = replace(j.family, balconies=0.0, loggia=(), gallery=0.0, escape=0.0)
    # (where there are more than can be drawn, the towers at the head of the square have theirs first, then those that look largest from its middle)
    # (the two halves of one that runs round a corner count as the whole of it, and so stay together)
    made.sort(key=lambda q: round(q[0] / math.sqrt(max(q[6] / (q[12] - q[11] if len(q) > 11 else 1) * q[7], 1)), 5))
    out = [q[1:] for q in made[:MOST]]
    if out:
        w.note("lit boards", "invented", "", f"{len(out)} of them on the fronts round {', '.join(h[0] for h in here)}: that they are there is known, what each shows is made up")
    return out


def seen(w, boards: list, reach: float = 350) -> list[int]:
    """Which of them whoever arrives has before the eye, no house between: those must all differ, and what hides behind a corner may show the same again."""
    if not (w.data.get("views") and w.data.get("footprints") and boards):
        return []
    v = w.data["views"][0]
    eye = np.array([v["x"], v["z"]])
    top = float(w.height(*eye)[0]) + (v.get("y") or 1.7)
    near = [f for f in w.data["footprints"] if f[0].distance(shapely.Point(eye)) < reach]
    polys, mid = [f[0] for f in near], np.array([f[0].centroid.coords[0] for f in near]).reshape(-1, 2)
    roofs = w.height(mid[:, 0], mid[:, 1]) + [f[1] for f in near]
    tree, a, out = shapely.STRtree(polys), np.radians(v["yaw"]), []
    ahead = np.array([np.sin(a), -np.cos(a)])

    def clear(x: float, y: float, z: float) -> bool:
        ray = shapely.LineString([eye, (x, z)])
        for k in tree.query(ray, predicate="intersects"):
            t = shapely.line_locate_point(ray, shapely.intersection(ray, polys[k]).representative_point()) / ray.length
            if roofs[k] > top + (y - top) * t:
                return False
        return True

    for i, (x, y, z, rx, rz, W, H, *_) in enumerate(boards):
        d = np.array([x, z]) - eye
        far = float(np.hypot(*d))
        if 1 < far < reach and d @ ahead > .68 * far and d[0] * rz - d[1] * rx > 0 and sum(clear(x + rx * W * u - rz * .6, y + H * h, z + rz * W * u + rx * .6) for u in (-.4, 0, .4) for h in (-.35, .35)) > 1:
            out.append(i)
    return out
