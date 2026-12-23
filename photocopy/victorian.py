"""Fronts of wooden row houses of the 1870s to the 1900s, as San Francisco built them by the thousand off the same few plans.

One builder put up a row at a time: every house of it has its bay, its porch and its stair at the same place, the same
floors and the same roof, and only the paint and the carving in the gable differ. So `plan` first finds the rows among
the outlines, and settles for each what its houses share; `front` then raises one front from it. The outline on the map
is that of the gable and the bay, seen from above: the wall behind the porch stands back under them.

Widths, depths, eaves and ridges come from the map and the laser where they have them. The rest is invented, and the
receipt says so.
"""

from __future__ import annotations

import math
from dataclasses import replace

import numpy as np
import shapely

from . import facades as fa
from . import ornament as orn
from .roofs import rings

BLANK, TRIM, ACCENT, GLASS, LEVEL, WALL, PITCHED, IRON = 3, 4, 6, 11, 2, 0, 1, 5  # as in buildings.py
FRONT, SIDE, BACK = 3, 2, 1

# how these houses are painted: the boards, the mouldings, the panels between them
SCHEMES = tuple(tuple(v.split()) for v in (
    "#8f8f78 #ece6d4 #4b4838", "#dfc07a #f4f0e6 #7c3228", "#d5d8df #f3f3f1 #757da6", "#a9c0c4 #f0f1ee #5f6a96", "#b9aa88 #f3eddc #96753f", "#7f9789 #ece7d6 #5f3029",
    "#cbb8a6 #f1ebdf #6d3833", "#ece6d8 #fbf8f0 #7d673c", "#97a9b6 #eff0ec #2c4359", "#d3a48e #f4ede2 #516b66", "#e2dfd6 #f7f5ef #414c52", "#a9b496 #f1eddf #6b4430", "#bfa3a8 #f3ece6 #54394c", "#6f8794 #e9e8df #a0864a",
    "#d4ceb0 #efe9d6 #5a5b42", "#8c9a58 #ece5cd #5d3b2a"))


# ------------------------------------------------------------------------------------------------------ which houses, in which rows

def _hex(c: str) -> tuple:
    r, g, b = (int(c[k:k + 2], 16) for k in (1, 3, 5))
    return (r + g + b) / 3 * .6, (r - g) * 1.5, (g - b) * 1.5  # how light it is counts for less than its hue


def _lot(j) -> dict | None:
    """The front of a narrow house: the way it runs, its width and depth, and where it stands. None for what is no such house."""
    if j.edges is None or not j.near or j.min_height or j.floor is not None or j.tags.get("look") or j.tags.get("thing") or j.tags.get("part") or j.family.told or j.tags.get("facade_material") not in (None, "wood"):
        return None
    R = np.concatenate(rings(j.poly))
    if len(j.edges) != len(R):
        return None
    D = np.concatenate([np.roll(r, -1, 0) - r for r in rings(j.poly)])
    L = np.hypot(*D.T)
    street = (j.edges[:, 0] == FRONT) & (L > .4)
    if not street.any():
        return None
    W = D / np.maximum(L, 1e-6)[:, None]
    ways = [(float(L[street & (W @ W[k] > .97)].sum()), k) for k in np.flatnonzero(street)]
    k = max(ways)[1]
    d = W[k]
    n = np.array([-d[1], d[0]])
    a, b = R @ d, R @ n
    wide, deep = float(np.ptp(a)), float(np.ptp(b))
    e = j.edges[street & (W @ d > .97)]
    return dict(d=d, n=n, u=float(a.min()), o=float(b.max()), wide=wide, deep=deep, room=float(np.median(e[:, 4])), seed=j.seed)


def _ridge(j, q) -> tuple[float, float, bool] | None:
    """Eaves and ridge over the ground as the laser has them, and if the roof is a gable to the street."""
    if j.laser is None or len(j.laser[2]) < 24:
        return None
    x, z, y = j.laser[:3]
    t = x * q["d"][0] + z * q["d"][1] - q["u"] - q["wide"] / 2
    y = y - j.ground
    m = np.abs(t) < q["wide"] / 2 - .2
    t, y = t[m], y[m]
    if len(y) < 20:
        return None
    level = float(np.abs(y - np.median(y)).clip(max=1.5).mean())
    best = None
    for off in np.arange(-.6, .61, .2):
        for s in np.arange(.4, 1.35, .1):
            top = float(np.median(y + s * np.abs(t - off)))
            miss = float(np.abs(y + s * np.abs(t - off) - top).clip(max=1.5).mean())
            if best is None or miss < best[0]:
                best = (miss, top, s)
    miss, top, s = best
    if s >= .5 and miss < .62 * level:
        return top - s * q["wide"] / 2, top, True
    return float(np.quantile(y, .6)), float(np.quantile(y, .6)), False


def plan(w, jobs: list, pairs) -> int:
    """Find the houses, join them into rows, and give each what its row shares. Returns how many there are."""
    lots = {}
    for i, j in enumerate(jobs):
        if not j.family.row_front or j.shops:
            continue
        q = _lot(j)
        if q is None:
            continue
        fit = _ridge(j, q)
        gabled = fit[2] if fit else j.shape == "gabled" or j.shape is None and j.seed % 100 < 100 * j.family.pitched
        gabled = gabled or j.shape == "gabled"
        q["fit"], q["gabled"] = fit, gabled
        high = fit[0] if fit else j.height
        narrow = 4.6 < q["wide"] < 9.4 and q["deep"] > 7 and j.poly.area > .6 * q["wide"] * q["deep"] and 5.5 < high < 14.5 and j.poly.area < 300
        if j.shape == "hipped" and 60 < j.poly.area < 300 and 6 < j.height < 16:
            lots[i] = {**q, "lone": True}
        elif narrow and q["room"] > 1.2:
            lots[i] = q
    up = {i: i for i in lots}

    def root(i):
        while up[i] != i:
            up[i] = up[up[i]]
            i = up[i]
        return i
    touch = {}
    for a, b in zip(*(np.asarray(v).tolist() for v in pairs)):
        if a >= b or a not in lots or b not in lots:
            continue
        p, q = lots[a], lots[b]
        if p["d"] @ q["d"] < .97:
            continue
        touch.setdefault(a, []).append(b)
        touch.setdefault(b, []).append(a)
        if p.get("lone") or q.get("lone"):
            continue
        gap = max(p["u"], jobs_u := float(np.min(np.concatenate(rings(jobs[b].poly)) @ p["d"]))) - min(p["u"] + p["wide"], jobs_u + q["wide"])
        line = abs(float(np.max(np.concatenate(rings(jobs[b].poly)) @ p["n"])) - p["o"])
        if gap < 1.8 and line < 1.6 and abs(p["wide"] - q["wide"]) < .17 * max(p["wide"], q["wide"]) and p["gabled"] == q["gabled"]:
            up[root(a)] = root(b)
    rows: dict[int, list[int]] = {}
    for i in lots:
        rows.setdefault(root(i), []).append(i)
    done: dict[int, int] = {}
    count = 0
    for r in sorted(rows.values(), key=lambda v: min(jobs[i].seed for i in v)):
        own = np.random.default_rng(min(jobs[i].seed for i in r))
        lead = [jobs[i].family.name == "sf victorian" for i in r]
        gabled = lots[r[0]]["gabled"]
        lone = lots[r[0]].get("lone")
        # a gable to the street is a Victorian's; behind a level cornice it may as well be the younger, plainer kind
        if not lone and not gabled and sum(lead) * 2 < len(r):
            continue
        if not lone and gabled and len(r) < 2 and not lead[0] and jobs[r[0]].shape != "gabled":
            continue
        shared = dict(flip=bool(own.random() < .3), square=bool(own.random() < (0 if gabled else .45)), deep=.95 if lots[r[0]]["wide"] > 5.4 else .75)
        fits = [lots[i]["fit"] for i in r if lots[i]["fit"]]
        eave = float(np.median([f[0] for f in fits])) if fits else None
        rise = float(np.clip(np.median([f[1] - f[0] for f in fits]), .42 * lots[r[0]]["wide"], .62 * lots[r[0]]["wide"])) if fits else .47 * lots[r[0]]["wide"]
        for i in r:
            j, q = jobs[i], lots[i]
            mine = q["fit"][0] if q["fit"] else j.height
            if eave is not None and abs(mine - eave) < 1.1:  # what the laser saw differ by less is moss, gutters and its own error
                mine = eave
            taken = {done[k] for k in touch.get(i, []) if k in done}
            free = [k for k in np.random.default_rng(j.seed + 21).permutation(len(SCHEMES)).tolist() if k not in taken]
            said = str(j.tags.get("facade_color") or "")
            if len(said) == 7 and said[0] == "#":  # a mapper has seen the boards: the mouldings and panels that go with them
                free.sort(key=lambda k: sum((a - b) ** 2 for a, b in zip(_hex(SCHEMES[k][0]), _hex(said))))
            done[i] = free[0]
            wall, trim, panel = SCHEMES[free[0]]
            c = j.poly.centroid
            fine = c.x ** 2 + c.y ** 2 < 240 ** 2
            f = replace(fa.FAMILIES["sf victorian"], walls=(wall,), trim=(trim,), accent=(panel,), stoop=0.0, garage=0.0, flight=0.0, told=True)
            made = _corner(w, j, q, f, jobs) if lone else _narrow(w, j, q, f, gabled, mine, rise)
            if made is None:
                continue
            stands = j.poly
            if not lone:  # nothing grows or parks where the stair comes down
                mid = q["wide"] * (1 - .205 if shared["flip"] else .205)
                run = min(max(q["room"] - 2.1, .8), 3.8)
                P = lambda u, o: tuple(q["d"] * (q["u"] + u) + q["n"] * (q["o"] + o))
                stands = shapely.union_all([j.poly, shapely.Polygon([P(mid - 1.05, -1), P(mid + 1.05, -1), P(mid + 1.05, run), P(mid - 1.05, run)])])
            jobs[i] = replace(made, plan={**made.plan, **shared, "fine": fine, "seed": j.seed, "stands": stands if stands.geom_type == "Polygon" else j.poly})
            count += 1
    return count


def _edges(w, j, body) -> tuple[np.ndarray, np.ndarray]:
    """What is known of each edge of the outline, for an outline cut from it."""
    R = rings(body)[0]
    D = np.roll(R, -1, 0) - R
    L = np.maximum(np.hypot(*D.T), 1e-6)
    old, od = np.concatenate(rings(j.poly)), np.concatenate([np.roll(r, -1, 0) - r for r in rings(j.poly)])
    ol = np.maximum(np.hypot(*od.T), 1e-6)
    on = np.column_stack([-od[:, 1], od[:, 0]]) / ol[:, None]
    E = np.zeros((len(R), 5))
    for i in range(len(R)):
        m, nn = R[i] + D[i] / 2, np.array([-D[i][1], D[i][0]]) / L[i]
        t = np.clip(((m - old) * od).sum(1) / ol ** 2, 0, 1)
        far = np.hypot(*(m - old - od * t[:, None]).T) + np.where(on @ nn > .8, 0, 50)
        E[i] = j.edges[int(far.argmin())]
    E[:, 2], E[:, 3] = w.height(R[:, 0], R[:, 1]), w.height(np.roll(R[:, 0], -1), np.roll(R[:, 1], -1))
    return R, E


def _narrow(w, j, q, f, gabled, eave, rise):
    """The house behind its front: the outline cut back to the wall that the bay and the gable stand out from."""
    d, n, wide = q["d"], q["n"], q["wide"]
    deep = .95 if wide > 5.4 else .75
    P = lambda u, o: tuple(d * (q["u"] + u) + n * (q["o"] - o))
    rear = j.poly.intersection(shapely.Polygon([P(-5, deep), P(wide + 5, deep), P(wide + 5, 200), P(-5, 200)]))
    body = shapely.union_all([rear.buffer(0), shapely.Polygon([P(0, deep), P(wide, deep), P(wide, deep + 2.5), P(0, deep + 2.5)])]).buffer(.02, join_style="mitre").buffer(-.02, join_style="mitre").simplify(.2)
    if body.geom_type != "Polygon" or not body.is_valid or body.area < 25:
        return None
    body = shapely.Polygon(body.exterior.coords)
    R, E = _edges(w, j, body)
    D = np.roll(R, -1, 0) - R
    L = np.hypot(*D.T)
    k = int(np.where(D @ d / np.maximum(L, 1e-6) > .98, L, 0).argmax())
    if L[k] < wide * .9:
        return None
    E[:, 0] = np.where(np.arange(len(R)) == k, FRONT, np.minimum(E[:, 0], SIDE))
    E[k, 1], E[k, 4] = -1e9, q["room"] + deep
    # the ground from the wall out, before either half of the front
    o = np.arange(0, 9.01, .5)
    walk = []
    for u in (.22, .78):
        c = np.array([P(wide * u, deep - v) for v in o])
        walk.append([float(v) for v in w.height(c[:, 0], c[:, 1])])
    return replace(j, poly=body, edges=E, laser=None, relief=None, family=f, height=max(eave, 4.5), shape="gabled" if gabled else "flat", rise=rise if gabled else None,
                   tags={**j.tags, "roof_orientation": None} if "roof_orientation" in j.tags else j.tags, plan=dict(top="gable" if gabled else "flat", walk=walk, surveyed=j.laser is not None))


def _round(j) -> tuple[np.ndarray, float, float] | None:
    """A turret that the outline shows: three sides or more, about as long as one another, each turned an eighth from the last.
    Its middle, how far its corners are from it, and which way one of them lies."""
    R = rings(j.poly)[0]
    n = len(R)
    D = np.roll(R, -1, 0) - R
    L = np.hypot(*D.T)
    a = np.arctan2(D[:, 1], D[:, 0])
    turn = (np.roll(a, -1) - a + math.pi) % math.tau - math.pi  # at the end of each edge; outward corners turn below nought
    for i in range(n):
        k = 0
        while k < n - 1 and -1.15 < turn[(i + k) % n] < -.5 and 1.1 < L[(i + k) % n] < 3 and 1.1 < L[(i + k + 1) % n] < 3:
            k += 1
        if k >= 2 and max(e := [L[(i + m) % n] for m in range(k + 1)]) < 1.7 * min(e):
            p = np.array([R[(i + m) % n] for m in range(k + 2)])
            c = np.linalg.lstsq(np.column_stack([2 * p, np.ones(len(p))]), (p ** 2).sum(1), rcond=None)[0][:2]
            r = float(np.hypot(*(p - c).T).mean())
            if 1.2 < r < 2.8:
                return c, r, math.atan2(*(p[1] - c)[::-1])
    return None


def _open(w, j, q, jobs) -> np.ndarray | None:
    """The way to a second street, beside the one the house fronts on."""
    roads = [s.geom for s in (w.data["near"].get("segment") or []) if s.props.get("subtype") == "road" and s.props.get("class") not in ("service", "footway", "steps", "path", "cycleway")] if hasattr(w, "data") else []
    if not roads:
        return None
    c = np.array(j.poly.centroid.coords[0])
    for d in (q["d"], -q["d"], q["n"], -q["n"]):
        if d @ q["n"] > .7:
            continue
        reach = float((np.concatenate(rings(j.poly)) @ d).max() - c @ d)
        ray = shapely.LineString([c + d * (reach + .5), c + d * (reach + 16)])
        if any(ray.intersects(g) for g in roads) and not any(ray.intersects(k.poly) for k in jobs if k is not j and k.near and abs(k.poly.centroid.x - c[0]) + abs(k.poly.centroid.y - c[1]) < 60):
            return d
    return None


def _corner(w, j, q, f, jobs):
    """A house on a corner: hipped, with a turret where the outline shows one, or where its two streets meet."""
    if len(rings(j.poly)) > 1:
        return None
    side, seen = _open(w, j, q, jobs), _round(j)
    if side is None and seen is None:
        return None
    wide, deep = q["wide"], q["deep"]
    if seen:
        c, R, ang = seen
    else:
        H = rings(j.poly.convex_hull)[0]
        r = min(1.75, .24 * min(wide, deep))
        c, R, ang = H[int((H @ (q["n"] + side)).argmax())] - (q["n"] + side) * r * .55, r / math.cos(math.pi / 8), math.atan2(q["d"][1], q["d"][0]) + math.pi / 8
    # the house without its porches and bays, which the map has drawn round
    body = j.poly.buffer(-1.3, join_style="mitre").buffer(1.3, join_style="mitre").simplify(.2)
    if body.geom_type != "Polygon" or body.area < .7 * j.poly.area:
        body = j.poly
    P, E = _edges(w, j, body)
    if side is not None:
        D = np.roll(P, -1, 0) - P
        n = np.column_stack([-D[:, 1], D[:, 0]]) / np.maximum(np.hypot(*D.T), 1e-6)[:, None]
        E[(n @ side > .9) & (np.hypot(*D.T) > 1.2), 0] = FRONT
    height = j.height
    if j.laser is not None:
        x, z, y = j.laser[:3]
        box = shapely.minimum_rotated_rectangle(body).exterior.coords
        short = min(math.dist(box[0], box[1]), math.dist(box[1], box[2]))
        ridge = float(np.quantile(y, .96)) - j.ground
        height = float(np.clip(ridge - .75 * short / 2, ridge - 4.5, ridge - 1.5))
    fam = replace(f, pitch=.75, kind="hipped", pitched=1.0, projecting=1.0, band=.8)
    return replace(j, poly=body, edges=E, laser=None, relief=None, family=fam, shape="hipped", height=height, plan=dict(top="corner", c=(float(c[0]), float(c[1])), r=float(R), ang=float(ang), surveyed=j.laser is not None))


# ------------------------------------------------------------------------------------------------------ the front

class Front:
    """A drawing board before a wall: u metres along it from the porch's side, o metres out, y up. Turned over where the
    porch is on the right, so that all below is said once."""

    def __init__(self, M, p, d, L, flip):
        self.M, self.p, self.d, self.L, self.flip, self.n = M, p, d, L, flip, (-d[1], d[0])

    def at(self, u, o):
        u = self.L - u if self.flip else u
        return self.p[0] + self.d[0] * u + self.n[0] * o, self.p[1] + self.d[1] * u + self.n[1] * o

    def face(self, pts, normal, kind, uv=None):
        """Corners (u, y, o), anticlockwise as seen from before the wall with the porch on the left; normal likewise."""
        q = [(*(c := self.at(u, o))[:1], y, c[1]) for u, y, o in pts]
        a, b, c = normal
        a = -a if self.flip else a
        q, uv = (q[::-1], uv[::-1] if uv else None) if self.flip else (q, uv)
        self.M.face(q, (self.d[0] * a + self.n[0] * c, b, self.d[1] * a + self.n[1] * c), kind, uv)

    def flat(self, pts, o, kind):
        """A convex figure (u, y) facing the street."""
        self.face([(u, y, o) for u, y in pts], (0, 0, 1), kind, [(u + 2, y % 64) for u, y in pts])

    def wall(self, a, b, y0, y1, kind=BLANK, row=0):
        """An upright from a to b, (u, o) both, left to right."""
        a, b = (self.at(*b), self.at(*a)) if self.flip else (self.at(*a), self.at(*b))
        self.M.upright(a, b, y0, y1, y1, kind, row)

    def glazed(self, a, b, y, storey, floors):
        """A wall with one window on every floor."""
        from .buildings import Grid, wall_row
        A, B = (self.at(*b), self.at(*a)) if self.flip else (self.at(*a), self.at(*b))
        l = math.dist(A, B)
        g = Grid(y, y, storey, floors, y + storey * floors)
        self.M.upright(A, B, y, g.top, g.top, WALL, wall_row(self.M, A, ((B[0] - A[0]) / l, (B[1] - A[1]) / l), l, g, 2 if l > 2.6 else 1, FRONT))

    def box(self, u0, u1, o0, o1, y0, y1, kind=TRIM, top=None, under=True):
        self.M.box(self.at((u0 + u1) / 2, (o0 + o1) / 2), self.d, ((u1 - u0) / 2, (o1 - o0) / 2), y0, y1, kind, top, under)

    def path(self, pts):
        q = [self.at(*v) for v in pts]
        return q[::-1] if self.flip else q

    def moulding(self, pts, profile, kind=TRIM):
        orn.moulding(self.M, self.path(pts), profile, kind=kind)

    def level(self, pts, y, kind, up=True):
        self.M.level(self.path(pts), y, kind, up)

    def strip(self, a, b, wide, o, kind, thick=.0):
        """A board from a to b (u, y), its upper edge along them, standing o out."""
        l = math.dist(a, b)
        e = ((b[0] - a[0]) / l, (b[1] - a[1]) / l)
        dn = (e[1] * wide, -e[0] * wide)
        lo = [(a[0] + dn[0], a[1] + dn[1]), (b[0] + dn[0], b[1] + dn[1])]
        self.flat([lo[0], lo[1], b, a], o, kind)
        if thick:
            for (s, t), k in (((lo[0], lo[1]), 1), ((a, b), -1)):
                q = [(*s, o - thick), (*t, o - thick), (*t, o), (*s, o)]
                self.face(q if k > 0 else q[::-1], (e[1] * k, -e[0] * k, 0), kind)

    def arch(self, u0, u1, spring, y1, o, thick, kind, n=10):
        """A board with a round-headed opening cut from its foot, its ring of moulding round it."""
        c, r = (u0 + u1) / 2, (u1 - u0) / 2
        rise = min(r, y1 - spring - .08)
        a = [(c - r * math.cos(t), spring + rise * math.sin(t)) for t in np.linspace(0, math.pi, n + 1)]
        for (x0, h0), (x1, h1) in zip(a, a[1:]):
            self.flat([(x0, h0), (x1, h1), (x1, y1), (x0, y1)], o, kind)
            self.face([(x1, h1, o - thick), (x1, h1, o), (x0, h0, o), (x0, h0, o - thick)], (h1 - h0, -(x1 - x0), 0), kind)
        w = min(.13, (y1 - spring - rise) * .9 + .05)
        ring = [(c - (r + w) * math.cos(t), spring + (rise + w) * math.sin(t)) for t in np.linspace(0, math.pi, n + 1)]
        for q0, q1, g0, g1 in zip(a, a[1:], ring, ring[1:]):
            self.flat([q0, q1, (g1[0], min(g1[1], y1)), (g0[0], min(g0[1], y1))], o + .035, TRIM)
            self.face([(*g0, o), (*g1, o), (*g1, o + .035), (*g0, o + .035)][::-1], (-(g1[1] - g0[1]), g1[0] - g0[0], 0), TRIM)

    def fan(self, u, y, r, o, rays=9, turn=(0.0, math.pi)):
        """A rising sun: rays of two paints by turns, round a small half disc."""
        t = np.linspace(*turn, rays * 2 + 1)
        q = lambda R, k: (u + R * math.cos(t[k]), y + R * math.sin(t[k]))
        for k in range(rays * 2):
            up = k % 2 == 0
            self.flat([q(r * .24, k), q(r, k), q(r, k + 1), q(r * .24, k + 1)], o + (.03 if up else .008), TRIM if up else ACCENT)
        self.flat([(u, y)] + [q(r * .27, k) for k in range(rays * 2 + 1)], o + .05, ACCENT)
        for k in range(rays * 2):
            self.flat([q(r, k), q(r + .07, k), q(r + .07, k + 1), q(r, k + 1)], o + .05, TRIM)

    def panel(self, u0, u1, y0, y1, o, frame=.045):
        """A sunk panel in the third paint, in a thin frame."""
        if u1 - u0 < .15 or y1 - y0 < .1:
            return
        self.flat([(u0, y0), (u1, y0), (u1, y1), (u0, y1)], o + .018, TRIM)
        self.flat([(u0 + frame, y0 + frame), (u1 - frame, y0 + frame), (u1 - frame, y1 - frame), (u0 + frame, y1 - frame)], o + .024, ACCENT)


def _facet(F, a, b):
    """The same board laid on the slant side of a bay, from a to b (u, o)."""
    p, q = F.at(*a), F.at(*b)
    if F.flip:
        p, q = q, p
    l = math.dist(p, q)
    return Front(F.M, p, ((q[0] - p[0]) / l, (q[1] - p[1]) / l), l, F.flip)


def front(j, M, p, q, d, L, foot, top, room):
    """Raise one front on the wall from p to q, whose top is at `top`: the eaves of a gable, or the parapet of a level roof."""
    f, s = j.family, j.plan
    F, fine, gable, out = Front(M, p, d, L, s["flip"]), s["fine"], s["top"] == "gable", s["deep"]
    r = np.random.default_rng(s["seed"] + 31)
    walk = s["walk"][1 if s["flip"] else 0]
    ground = lambda o: float(np.interp(o, np.arange(len(walk)) * .5, walk))
    g0 = float(np.mean([s["walk"][0][0], s["walk"][1][0]]))
    crown = .62 if gable else .95
    H = top - crown - g0
    # floors, over a basement tall enough for a car
    floors = max(1, round((H - 2.45) / 3.55))
    base = float(np.clip(H - floors * 3.6, 1.5, 2.7)) if H - floors * 3.0 > 1.5 else max(.6, H - floors * 3.0)
    tread, riser = .27, .185
    most = max(room - out - 2.1, .8)  # the pavement stays free
    first = g0 + base
    for _ in range(12):
        n = next((k for k in range(1, 24) if first - k * riser <= ground(out + k * tread) + .02), 24)
        if n * tread <= most + .01:
            break
        first -= .12
    storey = (top - crown - first) / floors
    E = L * .41
    cant = .02 if s["square"] else out * .86
    b0, b1 = E + .06, L - .2
    bay = [(b0, 0), (b0 + cant, out), (b1 - cant, out), (b1, 0)]
    corner = .13

    # the wall itself, and what stands behind the porch
    F.wall((0, 0), (L, 0), foot, first)
    F.wall((0, 0), (E, 0), first, first + storey)
    if floors > 1:
        a, b, y = E / 2 - .66, E / 2 + .66, first + storey  # one window over the porch, in a case of its own
        F.wall((0, 0), (a, 0), y, top - crown)
        F.wall((b, 0), (E, 0), y, top - crown)
        F.glazed((a, 0), (b, 0), y, storey, floors - 1)
    F.wall((E, 0), (L, 0), first, top)
    F.wall((0, 0), (E, 0), top - crown, top)
    for u in (0, L - corner):
        F.box(u, u + corner, 0, .035, g0 - .3, top - crown, TRIM, under=False)

    # the bay, floor by floor: panels, windows between flat columns, a frieze, and a cornice that runs on over the porch
    F.level(bay, first - .2, TRIM, up=False)
    sides = [(a, b) for a, b in zip(bay, bay[1:]) if math.dist(a, b) > .5]
    for a, b in zip(bay, bay[1:]):
        F.wall(a, b, first - .2, first, TRIM)
        F.wall(a, b, top - crown, top if not gable else top - .1, BLANK)
        if math.dist(a, b) > .5:
            F.glazed(a, b, first, storey, floors)
        else:
            F.wall(a, b, first, top - crown)
    F.moulding(bay, [(0, first - .34), (.07, first - .3), (.10, first - .12), (.05, first - .02), (0, first)])
    head = min(f.sill + f.wh, storey - .28)
    for k in range(floors):
        y = first + k * storey
        if k:
            for u in (E / 2 - .62, E / 2 + .5):
                F.box(u, u + .12, 0, .05, y + f.sill - .05, y + head + .02, TRIM, under=False)
            F.box(E / 2 - .7, E / 2 + .7, 0, .06, y + head + .02, y + head + .17)
            F.box(E / 2 - .76, E / 2 + .76, 0, .14, y + head + .17, y + head + .24)
        for a, b in sides:
            B = _facet(F, a, b)
            l, w = B.L, .13 if math.dist(a, b) > 1.5 else .10
            for u in (0, l - w):
                B.box(u, u + w, 0, .05, y + f.sill - .06, y + head + .1, TRIM, under=False)
                B.box(u - .02, u + w + .02, 0, .085, y + head - .06, y + head + .1, TRIM)
            if y + f.sill - .2 > y + .25:
                m = max(1, round((l - .1) / .75)) if fine else 1
                e = (l - .12) / m
                for i in range(m):
                    B.panel(.06 + i * e + .06, .06 + (i + 1) * e - .06, y + .15, y + f.sill - .2, .0)
            B.panel(w + .1, l - w - .1, y + head + .2, min(y + head + .46, y + storey - (.38 if k < floors - 1 else .08)), .0)
        F.moulding(bay, [(0, y + f.sill - .13), (.09, y + f.sill - .1), (.11, y + f.sill - .03), (0, y + f.sill)])
    if s["square"]:
        for u in (b0, b1):
            F.box(u - .05, u + .05, out - .06, out + .05, first, top - crown, TRIM, under=False)

    # over the first floor the cornice of the bay goes straight on over the porch, and makes a balcony of its roof
    porch = [(.0, 0), (.0, out), (E + .06 + cant, out)]
    y2 = first + storey
    ledge = [(0, y2 - .34), (.05, y2 - .34), (.06, y2 - .2), (.12, y2 - .16), (.2, y2 - .07), (.22, y2 - .01), (0, y2 + .01)]
    if floors > 1:
        F.moulding([*porch[:2], *bay[2:]], ledge)
        for k in range(2, floors):
            F.moulding(bay, [(o, y + (k - 1) * storey) for o, y in ledge])
    else:
        F.moulding(porch, ledge)
    F.level([(0, 0), (0, out), (E + .06 + cant, out), (b0, 0)], y2, LEVEL)
    F.level([(0, 0), (0, out), (E + .06 + cant, out), (b0, 0)], y2 - .34, TRIM, up=False)
    if floors > 1:
        _rail(F, [(.06, 0), (.06, out - .02), (b0 + cant * .96, out - .02)], y2, .72, fine)

    _porch(F, f, r, E, out, first, y2 - .34, g0, foot, fine)
    _stair(F, E, out, first, foot, n, riser, tread, ground, fine)
    if base > 2.05 and r.random() < .62:
        _garage(F, b0 + .3, b1 - .3, g0, min(first - .42, g0 + 2.25))
    elif base > 1.2:
        for u in (b0 + (b1 - b0) * .3, b0 + (b1 - b0) * .7):
            F.box(u - .42, u + .42, 0, .05, first - 1.15, first - .45, TRIM)
            F.flat([(u - .32, first - 1.06), (u + .32, first - 1.06), (u + .32, first - .54), (u - .32, first - .54)], .056, GLASS)
    if gable:
        _eaves(F, L, E, out, top, crown, b0, b1, cant, fine)
        _gable(F, L, out, top, j.plan["rise"], r, fine)
    else:
        _cornice(F, L, bay, out, top, crown, fine)


def _rail(F, path, y, h, fine):
    """A low railing of turned posts round the porch's roof."""
    for a, b in zip(path, path[1:]):
        B = _facet(F, a, b)
        B.box(0, B.L, -.04, .04, y + h - .07, y + h)
        B.box(0, B.L, -.035, .035, y + .05, y + .11)
        m = max(2, round(B.L / (.13 if fine else .3)))
        for i in range(m):
            u = (i + .5) * B.L / m
            if fine:
                orn.lathe(F.M, B.at(u, 0), [(.022, y + .11), (.036, y + .24), (.018, y + .4), (.03, y + h - .07)], 5)
            else:
                B.box(u - .035, u + .035, -.02, .02, y + .11, y + h - .07, under=False)
    for q in path[1:]:
        c = F.at(*q)
        F.M.box(c, F.d, (.075, .075), y, y + h + .08)
        orn.lathe(F.M, c, [(.07, y + h + .08), (.03, y + h + .12), (.075, y + h + .2), (.0, y + h + .32)], 8 if fine else 5)


def _porch(F, f, r, E, out, first, y1, g0, foot, fine):
    """Floor, columns, an arched board between them, and the double door behind."""
    mid, half = E * .5, min(.82, E * .5 - .26)
    F.box(0, E, 0, out + .02, foot, first, BLANK, LEVEL, under=False)
    F.box(-.0, E, out + .02, out + .06, first - .16, first + .01)
    spring = min(first + 2.25, y1 - half - .22)
    for u in (mid - half - .12, mid + half + .12):
        c = F.at(u, out - .1)
        F.M.box(c, F.d, (.14, .14), first, first + .72)
        F.M.box(c, F.d, (.17, .17), first + .72, first + .79, under=True)
        orn.lathe(F.M, c, [(.12, first + .79), (.12, first + .86), (.095, first + .9), (.08, spring - .22), (.1, spring - .2), (.09, spring - .16), (.15, spring - .05)], 12 if fine else 7)
        F.M.box(c, F.d, (.16, .16), spring - .05, spring + .04, under=True)
    for o, t in ((out, .16), (out - .16, .0)):
        if t:
            F.arch(mid - half, mid + half, spring + .04, y1, o, t, BLANK, 12 if fine else 7)
            for u0, u1 in ((max(mid - half - .3, 0), mid - half), (mid + half, min(mid + half + .3, E))):
                F.box(u0, u1, o - t, o, spring + .04, y1, BLANK)
    if fine:  # leaves carved in the corners over the arch
        for s in (-1, 1):
            for k in range(3):
                u, y = mid + s * (half - .02 - .13 * k), y1 - .13
                F.flat([(u - .05, y), (u, y - .06 - .05 * (2 - k)), (u + .05, y), (u, y + .05)], out + .02, ACCENT)
    # the door, in a deep case, glass in the upper half of its leaves and over them
    w, h = min(.72, half - .02), min(2.25, y1 - first - .75)
    F.box(mid - w - .14, mid + w + .14, 0, .06, first, first + h + .62)
    F.box(mid - w - .2, mid + w + .2, 0, .13, first + h + .62, first + h + .76)
    F.flat([(mid - w, first + h + .1), (mid + w, first + h + .1), (mid + w, first + h + .52), (mid - w, first + h + .52)], .068, GLASS)
    for s in (-1, 1):
        a, b = sorted((mid + s * .012, mid + s * w))
        F.box(a, b, .06, .085, first + .02, first + h, ACCENT)
        F.flat([(a + .12, first + 1.0), (b - .12, first + 1.0), (b - .12, first + h - .16), (a + .12, first + h - .16)], .092, GLASS)
        if fine:
            for y0, y2 in ((first + .16, first + .5), (first + .58, first + .9)):
                F.flat([(a + .12, y0), (b - .12, y0), (b - .12, y2), (a + .12, y2)], .092, TRIM)
                F.flat([(a + .15, y0 + .03), (b - .15, y0 + .03), (b - .15, y2 - .03), (a + .15, y2 - .03)], .096, ACCENT)


def _stair(F, E, out, first, foot, n, riser, tread, ground, fine):
    """A straight flight down to the pavement between two solid walls, a post at the foot of each."""
    mid, half = E * .5, min(.82, E * .5 - .26)
    end = out + .02 + n * tread
    rise = first - ground(end)
    for k in range(n):
        y = first - (k + 1) * rise / n
        F.box(mid - half, mid + half, out + .02 + k * tread, out + .02 + (k + 1) * tread, min(foot, ground(end) - .3), y, TRIM, under=False)
        F.box(mid - half, mid + half, out + .02 + k * tread, out + .05 + (k + 1) * tread, y - .035, y + .004, TRIM)
    low = min(foot, ground(end) - .4)
    for s in (-1, 1):
        u0, u1 = sorted((mid + s * half, mid + s * (half + .16)))
        a, b = out + .02, end - .05
        ya, yb = first + .62, ground(end) + .74
        for u, k in ((u0, -1), (u1, 1)):  # its two faces, then its top
            q = [(u, low, a), (u, low, b), (u, yb, b), (u, ya, a)]
            F.face(q if k < 0 else q[::-1], (k, 0, 0), BLANK, [(a, 0), (b, 0), (b, 1), (a, 1)] if k < 0 else [(a, 1), (b, 1), (b, 0), (a, 0)])
        l = math.hypot(b - a, ya - yb)
        nn = (0, (b - a) / l, (ya - yb) / l)
        F.face([(u0 - .04, yb + .06, b), (u1 + .04, yb + .06, b), (u1 + .04, ya + .06, a), (u0 - .04, ya + .06, a)], nn, TRIM)
        for u, k in ((u0 - .04, -1), (u1 + .04, 1)):
            q = [(u, ya - .02, a), (u, yb - .02, b), (u, yb + .06, b), (u, ya + .06, a)]
            F.face(q if k < 0 else q[::-1], (k, 0, 0), TRIM)
        c, y = F.at((u0 + u1) / 2, end + .08), ground(end)
        own, F.M.plain = F.M.plain, True  # painted as the boards are
        F.M.turned(c, [(.17, low), (.17, y + 1.0), (.19, y + 1.03), (.19, y + 1.08), (.15, y + 1.12), (.1, y + 1.22), (0, y + 1.27)], 12 if fine else 8)
        F.M.plain = own


def _garage(F, u0, u1, y0, y1):
    """A door for a car, cut in under the bay long after."""
    u0, u1 = (u0 + u1) / 2 - min(1.3, (u1 - u0) / 2), (u0 + u1) / 2 + min(1.3, (u1 - u0) / 2)
    for a, b, c, e in ((u0 - .14, u0, y0 - .2, y1), (u1, u1 + .14, y0 - .2, y1), (u0 - .14, u1 + .14, y1, y1 + .16)):
        F.box(a, b, 0, .06, c, e, TRIM)
    F.flat([(u0, y0 - .3), (u1, y0 - .3), (u1, y1), (u0, y1)], .012, TRIM)
    rows, cols = 4, 4
    h, w = (y1 - y0) / rows, (u1 - u0) / cols
    for i in range(rows):
        for k in range(cols):
            F.flat([(u0 + k * w + .05, y0 + i * h + .05), (u0 + (k + 1) * w - .05, y0 + i * h + .05), (u0 + (k + 1) * w - .05, y0 + (i + 1) * h - .05), (u0 + k * w + .05, y0 + (i + 1) * h - .05)], .02, GLASS if i == rows - 1 and k in (1, 2) else BLANK)


def _teeth(F, u0, u1, o, y0, y1, step, wide, deep, kind=TRIM):
    n = max(1, round((u1 - u0) / step))
    for i in range(n):
        u = u0 + (i + .5) * (u1 - u0) / n
        F.box(u - wide / 2, u + wide / 2, o, o + deep, y0, y1, kind)


def _eaves(F, L, E, out, top, crown, b0, b1, cant, fine):
    """The gable's foot: an entablature all across the front, which stands over the upper floor on carved brackets."""
    y = top - crown
    F.level([(0, 0), (0, out), (L, out), (L, 0)], y, TRIM, up=False)
    F.moulding([(0, 0), (0, out), (L, out), (L, 0)], [(0, y), (.02, y), (.02, y + .1), (.05, y + .12), (.05, y + .16), (.02, y + .18), (.02, y + .38), (.08, y + .42), (.10, y + .46), (.2, y + .5), (.24, y + .6), (.24, top), (-.02, top + .03)])
    if fine:
        _teeth(F, .05, L - .05, out + .02, y + .27, y + .4, .3, .12, .13)
    else:
        _teeth(F, .05, L - .05, out + .02, y + .27, y + .4, .8, .16, .13)
    # over the open corner a strip of lattice, hung between two quarter suns; and a bracket at each end
    a, b = .02, b0 + cant * .55
    if fine:
        F.box(a, b, out - .06, out - .02, y - .05, y)
        F.box(a, b, out - .06, out - .02, y - .3, y - .26)
        for i in range(m := max(3, round((b - a) / .12))):
            u = a + (i + .5) * (b - a) / m
            F.box(u - .02, u + .02, out - .055, out - .025, y - .26, y - .05, under=False)
    n = 6 if fine else 3
    for u0, way, r in ((a, 1, .55), (b, -1, .45), (L - .02, -1, max(.3, L - b1 + cant * .6))):
        t = np.linspace(0, math.pi / 2, n + 1)
        q = [(u0 + way * r * (1 - math.sin(x)), y - r * (1 - math.cos(x))) for x in t]
        for k in range(n):
            tri = [(u0, y), q[k], q[k + 1]]
            tri = tri if way < 0 else tri[::-1]
            F.flat(tri, out - .015, TRIM if k % 2 else ACCENT)
            F.face([(*tri[i], out - .07) for i in (2, 1, 0)], (0, 0, -1), TRIM)
            lo, hi = (q[k], q[k + 1]) if way > 0 else (q[k + 1], q[k])
            nn = (hi[1] - lo[1], -(hi[0] - lo[0]), 0)
            l = math.hypot(*nn[:2]) or 1
            F.face([(*lo, out - .07), (*hi, out - .07), (*hi, out - .015), (*lo, out - .015)], (nn[0] / l, nn[1] / l, 0), TRIM)
    for u in (0, L - .1):  # the scroll under each corner, from the wall out
        z = [(0, y - .95), (.12, y - .9), (.3, y - .55), (.6 * out + .1, y - .28), (out - .02, y - .2), (out - .02, y), (0, y)]
        for uu, k in ((u, -1), (u + .1, 1)):
            for i in range(1, len(z) - 1):
                q = [(uu, z[-1][1], z[-1][0]), (uu, z[i - 1][1], z[i - 1][0]), (uu, z[i][1], z[i][0])]
                F.face(q if k < 0 else q[::-1], (k, 0, 0), TRIM)
        for (o0, h0), (o1, h1) in zip(z[:5], z[1:5]):
            l = math.hypot(o1 - o0, h1 - h0)
            F.face([(u, h0, o0), (u + .1, h0, o0), (u + .1, h1, o1), (u, h1, o1)], (0, -(o1 - o0) / l, (h1 - h0) / l), TRIM)


def _gable(F, L, out, top, rise, r, fine):
    """The gable: carved boards up both slopes, a window or a rising sun, shingles or panels round it, and a finial."""
    s, o = rise / (L / 2), out - .02
    roof = lambda u: top + s * min(u, L - u)
    F.flat([(0, top), (L, top), (L / 2, top + rise)], o, BLANK)
    F.face([(L, top, o - .2), (0, top, o - .2), (L / 2, top + rise, o - .2)], (0, 0, -1), BLANK)
    ln = math.hypot(1, s)
    dy = lambda c: c * ln  # measured straight down, what c is across the slope
    for a, b in (((0, top), (L / 2, top + rise)), ((L / 2, top + rise), (L, top))):
        e = np.array([b[0] - a[0], b[1] - a[1]]) / math.dist(a, b)
        F.strip((a[0], a[1] - dy(.16)), (b[0], b[1] - dy(.16)), .1, o + .13, TRIM, .13)
        F.strip((a[0], a[1] - dy(.26)), (b[0], b[1] - dy(.26)), .28, o + .06, ACCENT, .0)
        F.strip((a[0], a[1] - dy(.54)), (b[0], b[1] - dy(.54)), .07, o + .1, TRIM, .1)
        if fine:  # roses, or blocks, along the painted band
            m, square = round(math.dist(a, b) / .36), r.random() < .4
            for k in range(m):
                c = np.array(a) + (np.array(b) - a) * (k + .5) / m + np.array([e[1], -e[0]]) * .4
                if square:
                    F.strip(tuple(c - e * .055 - np.array([e[1], -e[0]]) * .055), tuple(c + e * .055 - np.array([e[1], -e[0]]) * .055), .11, o + .1, TRIM)
                else:
                    F.flat([(c[0] + .062 * math.cos(t), c[1] + .062 * math.sin(t)) for t in np.linspace(0, math.tau, 9)[:-1]], o + .1, TRIM)
    # inside the boards
    low, m = top + .1, L / 2
    edge = lambda y: max(0.0, (top + rise - dy(.66) - y) / s)  # half the room there is at a height
    motif = int(r.integers(3))
    wide, h = min(.62, edge(low + 1.2) - .1), 1.02
    if wide < .3 or rise < 1.9:
        if edge(low) > .4:
            F.fan(m, low, min(.8, edge(low) * .62, rise * .3), o, 7 if fine else 4)
    else:
        if fine and motif != 2:  # shingles cut round, a row lapped over the next one down
            row, y = .17, low
            while edge(y + row) > .25:
                x = edge(y + row * .6)
                k = max(2, round(2 * x / .17))
                for i in range(k):
                    u = m - x + (i + (.5 if round((y - low) / row) % 2 else 0)) * 2 * x / k
                    a, b = max(u, m - x) + .008, min(u + 2 * x / k, m + x) - .008
                    if b - a < .05 or abs((a + b) / 2 - m) < wide + .1 and y < low + h + .1:
                        continue
                    c = (a + b) / 2
                    F.face([(a, y + .07, o + .03), (c - (b - a) * .25, y, o + .034), (c + (b - a) * .25, y, o + .034), (b, y + .07, o + .03), (b, y + row + .05, o + .006), (a, y + row + .05, o + .006)], (0, .15, .99), BLANK if motif else TRIM)
                y += row
        elif motif == 2:
            for k in (-1, 1):
                a, b = m + k * (wide + .2), m + k * (edge(low + .12) - .02)
                if abs(b - a) > .3:
                    tri = [(a, low + .1), (b, low + .1), (a, min(low + .1 + abs(b - a) * s, low + h))]
                    tri = tri if k > 0 else [tri[1], tri[0], tri[2]]
                    F.flat(tri, o + .02, TRIM)
                    c = np.mean(tri, 0)
                    F.flat([tuple(c + (np.array(v) - c) * .76) for v in tri], o + .028, ACCENT)
        # a pair of sashes under a little cornice of their own, and a sun rising over it
        F.box(m - wide - .1, m + wide + .1, o, o + .06, low, low + h + .1)
        F.box(m - wide - .17, m + wide + .17, o, o + .13, low + h + .1, low + h + .2)
        F.box(m - wide - .14, m + wide + .14, o, o + .12, low - .02, low + .07)
        for a, b in ((m - wide + .03, m - .05), (m + .05, m + wide - .03)):
            F.flat([(a, low + .16), (b, low + .16), (b, low + h), (a, low + h)], o + .066, GLASS)
            F.box(a, b, o + .06, o + .085, low + .56, low + .6, ACCENT)
        y = low + h + .2
        if (R := min(wide + .05, .68 * edge(y + .1), .8 * (top + rise - dy(.66) - y))) > .22:
            F.fan(m, y, R, o + .02, 7 if fine else 4)
    c, y = F.at(m, o + .16), top + rise
    F.M.box(c, F.d, (.06, .06), y - .95, y + .32, TRIM, under=True)
    orn.lathe(F.M, c, [(.1, y + .32), (.05, y + .38), (.05, y + .44), (.1, y + .56), (.1, y + .66), (.03, y + .8), (.0, y + 1.0)], 10 if fine else 6)
    for u in (-.02, L + .02):
        c = F.at(u, out + .1)
        F.M.box(c, F.d, (.09, .09), top - .3, top + .34, TRIM)
        orn.lathe(F.M, c, [(.09, top + .34), (.04, top + .39), (.09, top + .5), (.0, top + .68)], 8 if fine else 5)


def _cornice(F, L, bay, out, top, crown, fine):
    """The older kind: a level roof behind a tall cornice on brackets, which follows the bay."""
    y = top - crown
    path = [(0, 0), *bay, (L, 0)]
    F.moulding(path, [(0, y), (.04, y), (.05, y + .1), (.02, y + .12), (.02, y + .5), (.1, y + .56), (.14, y + .62), (.36, y + .66), (.38, y + .8), (.46, y + .92), (-.3, y + .98)])
    F.level([*bay], top - .02, LEVEL)
    for a, b in zip(path, path[1:]):
        if math.dist(a, b) < .45:
            continue
        B = _facet(F, a, b)
        m = max(1, round(B.L / (.62 if fine else 1.3)))
        for k in range(m + 1):
            u = np.clip(k * B.L / m, .07, B.L - .07)
            B.box(u - .06, u + .06, 0, .3, y + .3, y + .62)
            B.box(u - .05, u + .05, 0, .17, y + .06, y + .3)
        for k in range(m):
            B.panel((k + .5) * B.L / m - .2, (k + .5) * B.L / m + .2, y + .18, y + .46, .02)


# ------------------------------------------------------------------------------------------------------ the corner house

def turret(j, M, foot, eave):
    """Eight sides where the two streets meet, windows all round, under a roof like a witch's hat."""
    from .buildings import Grid, wall_row
    f, s = j.family, j.plan
    c, R, fine = s["c"], s["r"], s["fine"]
    p = orn.ngon(c, R, 8, s["ang"])
    top, g0 = eave + .45, j.ground
    H = top - .7 - g0
    floors = max(1, round((H - 1.6) / 3.5))
    base = float(np.clip(H - floors * 3.5, .9, 2.7))
    storey = (H - base) / floors
    inside = j.poly.buffer(-.1)
    for a, b in zip(p, p[1:] + p[:1]):
        l = math.dist(a, b)
        d = ((b[0] - a[0]) / l, (b[1] - a[1]) / l)
        m = ((a[0] + b[0]) / 2, (a[1] + b[1]) / 2)
        M.upright(a, b, foot, g0 + base, g0 + base, BLANK)
        M.upright(a, b, top - .7, top, top, BLANK)
        if shapely.contains_xy(inside, m[0] - d[1] * .15, m[1] + d[0] * .15):
            M.upright(a, b, g0 + base, top - .7, top - .7, BLANK)
            continue
        g = Grid(g0 + base, g0 + base, storey, floors, top - .7)
        M.upright(a, b, g.ground, g.top, g.top, WALL, wall_row(M, a, d, l, g, 1, FRONT))
        B = Front(M, a, d, l, False)
        head = min(f.sill + f.wh, storey - .28)
        for k in range(floors):
            y = g.ground + k * storey
            for u in (0, l - .1):
                B.box(u, u + .1, 0, .045, y + f.sill - .06, y + head + .12, TRIM, under=False)
            B.panel(.1, l - .1, y + .1, y + f.sill - .16, 0)
            B.panel(.14, l - .14, y + head + .16, y + storey - .32, 0)
    for k in range(floors + 1):
        y = g0 + base + k * storey
        orn.moulding(M, p, [(0, y - .3), (.05, y - .28), (.1, y - .1), (.14, y - .02), (0, y)], True)
        if k < floors:
            orn.moulding(M, p, [(0, y + f.sill - .13), (.09, y + f.sill - .1), (.1, y + f.sill - .03), (0, y + f.sill)], True)
    orn.moulding(M, p, [(0, top - .5), (.03, top - .5), (.03, top - .26), (.14, top - .2), (.3, top - .1), (.32, top), (0, top + .02)], True)
    if fine:
        for a, b in zip(p, p[1:] + p[:1]):
            l = math.dist(a, b)
            _teeth(Front(M, a, ((b[0] - a[0]) / l, (b[1] - a[1]) / l), l, False), .04, l - .04, .03, top - .36, top - .2, .3, .1, .14)
    peak = top + 1.75 * R + .3
    orn.tent(M, p, top, (c[0], peak, c[1]), PITCHED, .34, top - .06)
    orn.lathe(M, c, [(.12, peak - .2), (.06, peak + .1), (.12, peak + .3), (.04, peak + .5), (0, peak + .95)], 8)
