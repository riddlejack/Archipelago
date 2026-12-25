"""What is in the picture from a spot, and a few steps to one side when it is mostly the roof of the house in front.

views.py says where there is much to see. A person with a camera then moves about: up to the railing instead of across the road from it, past the shed
that fills a third of the view, a little up with the lens and a little longer. This does the same with the heights alone, for no picture is drawn while a
world is built. From fresh reviewers of the first untouched places: what stands nearest the lens is what gives a world away."""

from __future__ import annotations

import math
from dataclasses import dataclass

import numpy as np
import shapely

from . import fences, sight, surface

LENS, ASPECT = 48.0, 1.6  # degrees from top to bottom, and the shape of a window
LONG = (48.0, 40.0, 33.0)
STEPS = (4, 9, 16, 26)  # metres to walk
FLOORS = (surface.ASPHALT, surface.PAVING, surface.GRASS, surface.PITCH, surface.DECK)
PAVED = (surface.ASPHALT, surface.PAVING)


@dataclass
class Seen:
    """Shares of the picture, and the points it is made of."""
    near: float  # what stands up close by
    floor: float  # bare road, paving or lawn before one's feet
    sky: float
    far: float  # all that lies further off
    P: np.ndarray
    share: np.ndarray  # of each point
    dull: float = 0.0  # how much of its breadth one plain house takes that is not what one came for
    lake: float = 0.0  # open water

    @property
    def cost(self) -> float:
        """How much there is against it, 0 for a good picture."""
        return 4 * max(self.near - .06, 0) + 2 * max(self.floor - .15, 0) + 1.2 * max(self.sky - .52, 0) + .8 * max(.35 - self.far, 0) + 2 * max(self.dull - .2, 0) + 1.5 * max(self.lake - .32, 0)


def _hulls(w) -> list[dict]:
    """The boats drawn up on the shore, each as two low walls crossed: one of them had half the picture of Geiranger. And the houseboats."""
    out = []
    for b in w.data.get("boats") or []:
        if b["ashore"]:
            (x, y, z), way = b["at"], np.array(b["way"]) * b["long"] / 2
            for v in (way, np.array([-way[1], way[0]]) * .36):
                out.append(dict(line=np.array([[x, z] - v, [x, z] + v]), foot=(y, y), top=(y + 1.15, y + 1.15)))
    for s in w.data.get("sheer") or []:  # and those that people live in (from a quay in Amsterdam one looked through a cabin's windows)
        if s["is_"] in ("barge", "pontoon"):
            q = np.asarray(s["g"].convex_hull.exterior.coords)[:, :2]
            out.append(dict(line=q, foot=[s["at"]] * len(q), top=[s["at"] + 3.2] * len(q)))
    return out


class Look:
    """The rays from one spot, from which every turn and lens within their fan is read."""

    def __init__(self, w, eye, yaw: float, spread: float = 58.0, far: float = 9000.0):
        self.f = f = sight.fan(w, np.asarray(eye, float), yaw - spread, yaw + spread, 3.0, far=far, grow=.012)
        self.yaw = yaw
        seen = f.elev > f.best + 1e-4
        i, j = np.nonzero(seen)
        a = np.radians(f.az[i])
        x, z = f.eye[0] + np.sin(a) * f.d[j], f.eye[2] - np.cos(a) * f.d[j]
        self.i, self.d, self.P = i, f.d[j], np.column_stack([x, f.eye[1] + np.tan(np.radians(f.elev[i, j])) * f.d[j], z])
        self.lo, self.hi = f.best[i, j], f.elev[i, j]
        self.stands = w.height(x, z, "top") - w.height(x, z) > .8
        self.bare = np.zeros(len(x), bool)
        K = w.data.get("classes") or []
        for r in range(min(len(K), 2) - 1, -1, -1):
            if K[r] is not None and (on := w.grids[r].contains(x, z, w.grids[r].cell)).any():
                row, col = w.grids[r].rc(x[on], z[on])
                k = K[r].shape[0] / w.grids[r].n
                self.bare[on] = np.isin(K[r][np.clip((row * k).astype(int), 0, K[r].shape[0] - 1), np.clip((col * k).astype(int), 0, K[r].shape[1] - 1)], FLOORS)

        self.wet = np.zeros(len(x), bool)
        for r in (1, 0):
            if (wet := (w.data.get("wet") or {}).get(r)) is not None and (on := w.grids[r].contains(x, z, w.grids[r].cell)).any():
                self.wet[on] = w.grids[r].sample(wet.astype(np.float32), x[on], z[on]) > .5
        self._walls(w)
        T = w.data.get("trees")  # (in the wood itself the heights know a crown only as one cell over its trunk)
        self.wood = np.zeros((0, 4))
        if T is not None and len(T):
            m = (np.abs(T[:, 0] - f.eye[0]) < 26) & (np.abs(T[:, 2] - f.eye[2]) < 26)
            dx, dz = T[m, 0] - f.eye[0], T[m, 2] - f.eye[2]
            self.wood = np.column_stack([np.degrees(np.arctan2(dx, -dz)), np.maximum(np.hypot(dx, dz), 1.5), T[m, 4], T[m, 3]])

    def _walls(self, w, reach: float = 40.0) -> None:
        """The garden walls, board fences and beached boats close by, which the ground's heights know nothing of: a river wall took a third of the picture of Krakow's castle, and hid its foot."""
        f, n = self.f, len(self.f.az)
        self.wall, self.over = np.full(n, np.inf), np.full(n, -90.0)  # along each ray, how far off the first wall is and how high its top looks
        way, foot, top = np.column_stack([np.sin(np.radians(f.az)), -np.cos(np.radians(f.az))]), np.zeros(n), np.zeros(n)
        for q in [q for q in fences.plan(w) if q["sort"] in (*fences.WALLS, "boards")] + _hulls(w):
            line = np.asarray(q["line"])[:, :2] - f.eye[[0, 2]]
            for i in np.flatnonzero(np.hypot(*(line[1:] + line[:-1]).T) / 2 < reach):
                a, e = line[i], line[i + 1] - line[i]
                det = way[:, 0] * e[1] - way[:, 1] * e[0]
                det = np.where(np.abs(det) < 1e-9, 1e-9, det)
                d, t = (a[0] * e[1] - a[1] * e[0]) / det, (a[0] * way[:, 1] - a[1] * way[:, 0]) / det
                on = (d > .3) & (d < np.minimum(self.wall, reach)) & (t >= 0) & (t <= 1)
                self.wall[on] = d[on]
                foot[on], top[on] = (v[i] + (v[i + 1] - v[i]) * t[on] - f.eye[1] for v in (q["foot"], q["top"]))
        k = np.flatnonzero(np.isfinite(self.wall))
        if not len(k):
            return
        d = self.wall[k]
        self.over[k] = np.degrees(np.arctan2(top[k], d))
        hidden = self.d > self.wall[self.i]
        self.lo = np.minimum(np.where(hidden, np.maximum(self.lo, self.over[self.i]), self.lo), self.hi)
        self.i, self.d = np.concatenate([self.i, k]), np.concatenate([self.d, d])
        self.P = np.vstack([self.P, np.column_stack([f.eye[0] + way[k, 0] * d, f.eye[1] + top[k], f.eye[2] + way[k, 1] * d])])
        self.lo, self.hi = np.concatenate([self.lo, np.degrees(np.arctan2(foot[k], d))]), np.concatenate([self.hi, self.over[k]])
        self.stands, self.bare = np.concatenate([self.stands, np.ones(len(k), bool)]), np.concatenate([self.bare, np.zeros(len(k), bool)])
        self.wet = np.concatenate([self.wet, np.zeros(len(k), bool)])

    def sees(self, P: np.ndarray, slack: float) -> np.ndarray:
        """Is each point clear of the heights and of the walls close by?"""
        v = P - self.f.eye
        d = np.hypot(v[:, 0], v[:, 2])
        i = np.clip(np.rint((np.degrees(np.arctan2(v[:, 0], -v[:, 2])) - self.f.az[0]) % 360 / (self.f.az[1] - self.f.az[0])).astype(int), 0, len(self.f.az) - 1)
        return self.f.sees(P, slack) & ((d < self.wall[i]) | (np.degrees(np.arctan2(v[:, 1], d)) + slack >= self.over[i]))

    def seen(self, yaw: float, pitch: float, lens: float = LENS) -> Seen:
        tall = math.tan(math.radians(lens / 2))
        off = np.radians((self.f.az - yaw + 180) % 360 - 180)
        inside = np.abs(np.tan(np.clip(off, -1.5, 1.5))) <= tall * ASPECT
        row = lambda e: np.clip(np.tan(np.radians(np.clip(e - pitch, -89, 89))) / tall, -1, 1)
        broad = inside / np.cos(np.clip(off, -1.4, 1.4)) ** 2  # (a ray at the picture's edge covers half as much again as one in its middle)
        broad = broad / max(broad.sum(), 1e-9)
        s = (row(self.hi) - row(self.lo)) / 2 * broad[self.i]
        foot = float(((row(self.f.best[:, 0]) + 1) * broad).sum() / 2)  # (between the lowest edge and the first ray's end there is nothing)
        near = float(s[self.stands & ((self.d < 26) | (self.d < 65) & (self.hi < -2))].sum())  # (a roof one looks down on fills as much from twice as far)
        if len(self.wood):
            az, d, r, h = self.wood[np.abs((self.wood[:, 0] - yaw + 180) % 360 - 180) < np.degrees(np.arctan(tall * ASPECT))].T
            near = max(near, min(float((np.minimum(r / d / (tall * ASPECT), .5) * np.minimum(h / d / (2 * tall), 1)).sum()), .9))
        floor = float(s[~self.stands & self.bare & (self.d < 60)].sum()) + foot
        far = float(s[(self.d >= 60) | (self.d >= 26) & self.stands].sum())
        return Seen(near, floor, 1 - float(s.sum()) - foot, far, self.P, s, self._dull(yaw, inside, pitch, lens), float(s[self.wet & ~self.stands].sum()))

    def _dull(self, yaw: float, inside: np.ndarray, pitch: float, lens: float) -> float:
        """The broadest house at 26 to 120 m that fills a third of the height and more and stands to one side: before Cologne's cathedral a gray office block took a third of the picture."""
        first = np.full(len(inside), np.inf)
        m = self.stands & (self.d >= 26) & (self.d < 120) & (self.hi > pitch) & (self.hi - self.lo > .22 * lens)
        np.minimum.at(first, self.i[m], self.d[m])
        off, most, run = np.abs((self.f.az - yaw + 180) % 360 - 180), 0, []
        for k in [*np.flatnonzero(inside), -1]:
            if k >= 0 and np.isfinite(first[k]) and (not run or abs(first[k] - first[run[-1]]) < .12 * first[k]):
                run.append(k)
                continue
            if run and off[run].min() > 5:
                most = max(most, len(run))
            run = [k] if k >= 0 and np.isfinite(first[k]) else []
        return most / max(int(inside.sum()), 1)


    def horn(self, yaw: float) -> float:
        """By how many degrees one far peak in the middle of the look stands above the dips to both its sides: the Matterhorn, and no ridge."""
        sky, off = self.f.skyline, (self.f.az - yaw + 180) % 360 - 180
        there = (np.abs(off) < 12) & (self.f.skyline_distance() > 3000)
        if not there.any():
            return 0.0
        i = int(np.where(there, sky, -90).argmax())
        dip = [float(sky[m].min()) if m.any() else 90.0 for m in ((off < off[i]) & (off > off[i] - 26), (off > off[i]) & (off < off[i] + 26))]
        return max(float(sky[i]) - max(*dip, 0.0), 0.0) if sky[i] > 6 else 0.0


def _main(look: Look, yaw: float, pitch: float) -> tuple[np.ndarray, np.ndarray, float]:
    """What the look was chosen for: the points in the middle of it that lie well off, a weight for each, and the height of their top in degrees."""
    s = look.seen(yaw, pitch)
    off = np.abs((look.f.az[look.i] - yaw + 180) % 360 - 180)
    m = (s.share > 0) & (off < 17) & (look.d > 45)
    if not m.any():
        return np.zeros((0, 3)), np.zeros(0), 0.0
    P, k = look.P[m], s.share[m]
    if len(P) > 400:
        i = np.argsort(-k)[:400]
        P, k = P[i], k[i]
    return P, k / k.sum(), float(look.hi[m].max())


def hemmed(f, yaw: float) -> float:
    """How much of a wide picture is a house within a few steps of the eye, 0 to 1: a third of York Minster's was the upstairs windows of the shop next to one."""
    m = np.abs((f.az - yaw + 180) % 360 - 180) < 46
    up = f.elev[np.ix_(m, (f.d > 1.5) & (f.d < 13))]
    return float(np.clip(((up.max(1) > 20).mean() - .08) / .22, 0, 1)) if up.size else 0.0


def walled(f, yaw: float, ends: tuple[float, float]) -> float:
    """How much of a wide picture beside its subject, which lies between `ends` in degrees from `yaw`, is a high wall across the street, 0 to 1 (a third of Cologne Cathedral's was a hotel)."""
    off = (f.az - yaw + 180) % 360 - 180
    wide = np.abs(off) < 38
    m = wide & ((off < ends[0] - 2) | (off > ends[1] + 2))
    up = f.elev[np.ix_(m, (f.d > 1.5) & (f.d < 45))]
    return float(np.clip((up.max(1) - 24) / 25, 0, 1).sum() / max(wide.sum(), 1)) if up.size else 0.0


def better(w, v: dict, stand=None, walk: bool = True, beside: float = 0.0) -> tuple[dict, float]:
    """The same view from a few steps away, or with the lens a little higher or longer, if that makes a clearly better picture, and what there still is against it. `stand(x, z)` says which spots one can stand on; `beside`: what a house right next to the eye costs."""
    y0 = float(w.height(v["x"], v["z"])[0])
    up = v["y"] - y0
    first = Look(w, (v["x"], v["y"], v["z"]), v["yaw"])
    P, k, _ = _main(first, v["yaw"], v["pitch"])
    peak = lambda horn, lens: 4 * max(.25 - horn / lens, 0) if horn > 3 else 0.0  # a peak known by its shape takes a quarter of the picture's height
    was = first.seen(v["yaw"], v["pitch"]).cost + peak(first.horn(v["yaw"]), LENS) + (beside * hemmed(first.f, v["yaw"]) if beside else 0)
    best, left = (was, v), was
    if not len(P) or was < .08:
        return v, was
    spots = np.zeros((1, 2))
    if walk and stand is not None and up < 3:
        a, r = np.meshgrid(np.radians(np.arange(0, 360, 36)), STEPS)
        q = np.column_stack([(np.sin(a) * r).ravel(), (np.cos(a) * r).ravel()])
        spots = np.vstack([spots, q[stand(v["x"] + q[:, 0], v["z"] + q[:, 1])]])
    c = (P[:, [0, 2]] * k[:, None]).sum(0)  # the middle of it
    ahead = math.degrees(math.atan2(c[0] - v["x"], v["z"] - c[1]))
    for dx, dz in spots:
        x, z, r = v["x"] + dx, v["z"] + dz, math.hypot(dx, dz)
        eye = np.array([x, float(w.height(x, z)[0]) + up, z])
        if r and abs(eye[1] - v["y"]) > 6:
            continue
        yaw = (v["yaw"] + math.degrees(math.atan2(c[0] - x, z - c[1])) - ahead) % 360
        look = Look(w, eye, yaw) if r else first
        there = look.sees(P, .4)
        kept = float((k * there).sum()) if r else 1.0
        if kept < .8:
            continue
        top = float(np.degrees(np.arctan2(P[there, 1] - eye[1], np.hypot(*(P[there][:, [0, 2]] - (x, z)).T))).max()) if there.any() else 0
        horn, tight = look.horn(yaw), beside * hemmed(look.f, yaw) if beside else 0.0
        for lens in LONG:
            most = max(v["pitch"], min(v["pitch"] + 9, 14))
            for pitch in np.arange(v["pitch"], most + .1, 2.5):
                if lens < LENS and top - pitch > .42 * lens:  # its top stays in
                    continue
                cost = look.seen(yaw, pitch, lens).cost + peak(horn, lens) + tight + .004 * r + .5 * (1 - kept) + .006 * (LENS - lens) + .012 * (pitch - v["pitch"])
                if cost < best[0]:
                    left = look.seen(yaw, pitch, lens).cost
                    best = cost, dict(v, x=round(float(x), 2), z=round(float(z), 2), y=round(float(eye[1]), 2), yaw=round(yaw, 1), pitch=round(float(pitch), 1), **({"lens": lens} if lens != LENS else {}))
    return (best[1], left) if best[0] < was - .06 else (v, first.seen(v["yaw"], v["pitch"]).cost)


def _lean(w, x: float, z: float, yaw: float, near: float = .4) -> tuple:
    """Right up against the wall in front, where one's eye is over the railing: from two steps behind, its bars cross the picture."""
    at, to = shapely.Point(x, z), np.array([math.sin(math.radians(yaw)), -math.cos(math.radians(yaw))])
    lines = [shapely.LineString(q[0]) for q in w.data.get("embanked") or [] if len(q[0]) > 1]
    line = min((q for q in lines if q.distance(at) < 4), key=lambda q: q.distance(at), default=None)
    if line is None:
        return x, z
    way = np.array(line.interpolate(line.project(at)).coords[0]) - (x, z)
    far = float(np.hypot(*way))
    if far <= near or way @ to < .3 * far:  # (it runs beside one, or behind)
        return x, z
    return tuple(np.array([x, z]) + way * (1 - near / far))


def forward(w, v: dict, most: float = 22.0) -> dict:
    """Up to the railing. Where the ground one stands on ends in a drop a few steps ahead, a person walks up to it, and does not take a picture of the pavement (Hallstatt's terrace)."""
    y0 = float(w.height(v["x"], v["z"])[0])
    if not abs(v["y"] - y0) < 3:  # (in a boat, on a deck)
        return v
    s, wet, best = np.arange(0, most + 5, .5), (w.data.get("wet") or {}).get(0), None
    for turn in (0, 15, -15, 30, -30, 45, -45):
        a = math.radians(v["yaw"] + turn)
        x, z = v["x"] + np.sin(a) * s, v["z"] - np.cos(a) * s
        if not w.grids[0].contains(x, z, 2).all():
            continue
        y, top = w.height(x, z), w.height(x, z, "top")
        ok = (np.abs(np.diff(y, prepend=y[0])) < .3) & (np.abs(y - y0) < 1.0) & (top - y < .5)
        if wet is not None:
            ok &= w.grids[0].sample(wet.astype(np.float32), x, z) < .5
        n = len(s) if ok.all() else int(ok.argmin())  # so many steps there are
        if not 5 < n <= most * 2 or y[n - 1] - y[n:n + 7].min() < 2 or top[n:n + 4].max() - y[n - 1] > .5:  # a wall or a tree ends it, or nothing falls away beyond
            continue
        go = s[n - 1] - .9  # (behind its railing)
        if go > 1.5 and (best is None or go + abs(turn) / 9 < best[0]):
            best = go + abs(turn) / 9, v["x"] + math.sin(a) * go, v["z"] - math.cos(a) * go
    if best is None:
        return v
    x, z = _lean(w, *best[1:], v["yaw"])
    eye = np.array([x, float(w.height(*best[1:])[0]) + v["y"] - y0, z])
    first = Look(w, (v["x"], v["y"], v["z"]), v["yaw"])
    P, k, _ = _main(first, v["yaw"], v["pitch"])
    look, lens = Look(w, eye, v["yaw"]), v.get("lens", LENS)
    if len(P) and float((k * look.sees(P, .4)).sum()) < .8 or look.seen(v["yaw"], v["pitch"], lens).cost > first.seen(v["yaw"], v["pitch"], lens).cost + .1:
        return v
    return dict(v, x=round(float(x), 2), z=round(float(z), 2), y=round(float(eye[1]), 2))


def over_the_fence(w, v: dict, most: float = 9.0) -> dict:
    """Up to a fence one can see over. From two steps behind it its wires and posts lie across all there is to see (Bryce Canyon); whoever leans on it has them under the picture."""
    a, at = math.radians(v["yaw"]), np.array([v["x"], v["z"]])
    way = np.array([math.sin(a), -math.cos(a)])
    low = [q["line"] for q in fences.plan(w) if q["sort"] not in fences.WALLS and float(np.median(q["top"] - q["foot"])) < 1.4 and np.hypot(*(q["line"] - at).T).min() < 60]
    y0 = float(w.height(*at)[0])
    # (a wall that holds up a street has a parapet over a deep drop, a foot thick: Porto lay behind one from across its river)
    low = [shapely.LineString(q) for q in low if len(q) > 1] + [
        shapely.LineString(q[0]).buffer(.3) for q in w.data.get("embanked") or [] if len(q[0]) > 1 and np.median(q[1] - q[2]) > 1.5 and shapely.LineString(q[0]).distance(shapely.Point(at)) < 20]
    if not low or not abs(v["y"] - y0) < 3:
        return v
    all_ = shapely.GeometryCollection(low)
    if not shapely.LineString([at, at + way * most]).intersects(all_):
        return v
    s = np.arange(0, most, .1)
    P = at + s[:, None] * way
    near = shapely.distance(all_, shapely.points(P)) < .45
    y = w.height(P[:, 0], P[:, 1])
    n = int(near.argmax())
    if not near.any() or n == 0:
        return v
    steep = np.flatnonzero(np.abs(np.diff(y[:n + 1])) > .12)
    if len(steep) and n - steep[0] < 7:  # (under a wall that holds a street up the survey's ground falls away a step before it)
        n = max(int(steep[0]) - 2, 0)
    if n == 0 or np.abs(np.diff(y[:n + 1])).max() > .12 or abs(y[n] - y0) > 1.2:  # (a step or a ditch before it)
        return v
    return dict(v, x=round(float(P[n, 0]), 2), z=round(float(P[n, 1]), 2), y=round(v["y"] + float(y[n]) - y0, 2))


def past_the_post(w, v: dict, posts: np.ndarray, stand, far: float = 22.0, clear: float = 2.0) -> dict:
    """A step or two aside, until no lamp or pole that the map knows stands in the middle of the picture (Krakow's cathedral had one through it)."""
    if not len(posts) or abs(v["y"] - float(w.height(v["x"], v["z"])[0])) > 3:
        return v
    a = math.radians(v["yaw"])
    way, over = np.array([math.sin(a), -math.cos(a)]), np.array([math.cos(a), math.sin(a)])
    off = posts - (v["x"], v["z"])
    side = (off @ over)[(off @ way > -.5) & (off @ way < far)]
    steps = np.array(sorted(np.arange(-4, 4.01, .25), key=abs))
    free = [d for d in steps if not (np.abs(side - d) < clear).any()]
    if not free or free[0] == 0:
        return v
    x, z = (v[k] + np.array(free) * o for k, o in zip("xz", over))
    y, y0 = w.height(x, z), float(w.height(v["x"], v["z"])[0])
    ok = np.asarray(stand(x, z)) & (np.abs(y - y0) < .6)
    if not ok.any():
        return v
    i = int(ok.argmax())
    return dict(v, x=round(float(x[i]), 2), z=round(float(z[i]), 2), y=round(v["y"] + float(y[i]) - y0, 2))


def off_the_wall(w, v: dict, most: float = 12.0) -> dict:
    """A small turn away from the wall of the house one stands beside, where it takes the edge of a picture that else looks far (Vernazza from its upper path). Only if what comes in at the
    other edge is no such wall."""
    f, wide = Look(w, (v["x"], v["y"], v["z"]), v["yaw"]).f, math.degrees(math.atan(math.tan(math.radians((v.get("lens") or LENS) / 2)) * 16 / 9))
    off = (f.az - v["yaw"] + 180) % 360 - 180
    d = f.d[(f.d > 1) & (f.d < 14)]
    e = f.elev[:, (f.d > 1) & (f.d < 14)]
    up = e.max(1) > 6
    for side in (1, -1):
        t = np.sort(off[up & (side * off > 0) & (side * off < wide)] * side)
        # (the heights know where a wall is to half a pace or so)
        by = wide - float(t[0]) + .8 + math.degrees(math.atan(.5 / float(d[e[np.abs(off * side - t[0]).argmin()].argmax()]))) if len(t) else 0
        if .8 < by <= most and not up[(side * off < 0) & (side * off > -wide - by - 1)].any():
            return dict(v, yaw=round((v["yaw"] - side * by) % 360, 1))
    return v


def over_the_brink(w, v: dict, turn: bool = True) -> dict:
    """From the rim of a canyon the place lies below: a quarter of the picture is sky, and not half; and the slope at one's feet, which no survey tells to the pebble,
    fills as little of it as a small turn can help (Bryce)."""
    if not -6 < v["pitch"] < 4:
        return v
    look, lens = Look(w, (v["x"], v["y"], v["z"]), v["yaw"]), v.get("lens") or LENS
    half = math.degrees(math.atan(math.tan(math.radians(lens / 2)) * ASPECT))
    inside = lambda yaw: np.abs((look.f.az - yaw + 180) % 360 - 180) < half
    top = float(np.quantile(look.f.skyline[inside(v["yaw"])], .8))
    m = inside(v["yaw"])[look.i] & ~look.stands & (look.lo > top - 18)
    deep = (look.d > 120) & (look.d < 6000) & (look.P[:, 1] < v["y"] - 25) & ~look.wet
    tall = look.hi - look.lo
    if top > 3 or not m.any() or float(tall[m & deep].sum()) < max(.5 * float(tall[m].sum()), 3 * int(inside(v["yaw"]).sum())):
        return v
    pitch = round(max(top - .24 * lens, -14.0), 1)
    if pitch > v["pitch"] - 2:
        return v

    def slope(yaw: float) -> float:
        q = look.seen(yaw, pitch, lens)
        d = np.hypot(q.P[:, 0] - v["x"], q.P[:, 2] - v["z"])
        return float(q.share[d < 60].sum()) + 1 - float(q.share.sum()) - q.sky
    best = min(((slope(v["yaw"] + a) + .0035 * abs(a), a) for a in ((0, -5, 5, -10, 10, -15, 15, -20, 20) if turn else (0,))))[1]
    return dict(v, pitch=pitch, yaw=round((v["yaw"] + best) % 360, 1))


def less_sky(w, v: dict, most: float = .33, lowest: float = -14.0) -> dict:
    """A town or a valley under half a picture of sky is looked down at a little more, for as long as what comes in at the lower edge is more of the place and not the ground at one's feet."""
    look, lens = Look(w, (v["x"], v["y"], v["z"]), v["yaw"]), v.get("lens") or LENS
    was = first = look.seen(v["yaw"], v["pitch"], lens)
    pitch = v["pitch"]
    while was.sky > most and pitch - 1 >= lowest:
        now = look.seen(v["yaw"], pitch - 1, lens)
        if now.far - was.far < .7 * (was.sky - now.sky) or now.near > first.near + .03:
            break
        was, pitch = now, pitch - 1
    return v if pitch > v["pitch"] - 1.5 else dict(v, pitch=round(pitch, 1))


def _bare(f, to: float, up: float, d: float) -> bool:
    """Whether a mountain `d` metres off, its top `up` degrees high, shows more than the tip of it over the brow of a slope before it."""
    near = np.abs((f.az - to + 180) % 360 - 180) <= 1.5
    return float(np.where(np.broadcast_to(f.d, f.elev.shape)[near] < .5 * d, f.elev[near], -90).max(1).mean()) < up - 4


def to_the_tops(w, v: dict, room: float = 3.5) -> dict:
    """Under great peaks that go out at the top of the picture one looks up at them, and takes a broader lens: those with a name that stand clear against the sky from here, side by side
    about the middle. (Torres del Paine's three towers began above the upper edge.)"""
    look, lens, tops = Look(w, (v["x"], v["y"], v["z"]), v["yaw"]).f, v.get("lens") or LENS, []
    for p in w.data.get("peaks") or []:
        d = math.hypot(p["x"] - v["x"], p["z"] - v["z"])
        up, to = math.degrees(math.atan2(p["y"] - v["y"], max(d, 1))), math.degrees(math.atan2(p["x"] - v["x"], v["z"] - p["z"])) % 360
        off = (to - v["yaw"] + 180) % 360 - 180
        if abs(off) < 30 and d > 300 and up > 12 and look.skyline[np.abs((look.az - to + 180) % 360 - 180) <= 1.5].min() < up + 2 and _bare(look, to, up, d):  # nothing stands before its top
            tops.append((up, off))
    if not tops or max(u for u, _ in tops) + room <= v["pitch"] + lens / 2:
        return v
    high = max(u for u, _ in tops)
    offs = [o for u, o in tops if u > .72 * high]  # (what is much lower beside them is not what one looks up at)
    mid = (min(offs) + max(offs)) / 2 if max(offs) - min(offs) < 50 else max(tops)[1]
    mid = float(np.clip(mid, -14, 14))  # (Lake Louise lies under its glacier, and looking up at the wall beside it turned one's back to both)
    lens = float(np.clip((high + room + 6) / .95, lens, 66))  # down to some of what lies at one's feet, if a lens can
    return dict(v, yaw=round((v["yaw"] + mid) % 360, 1), pitch=round(high + room - lens / 2, 1), lens=round(lens, 1))


def whole(v: dict, top: np.ndarray, tall: float = 0.0, wide: float = 0.0) -> dict:
    """All of what one stands before, to the tip of its spire and a little sky over it: with the lens raised, and with a broader one where the foot would go out of the picture.
    What stands far off comes nearer with a longer one, as whoever photographs a castle from the park below it does: it is `tall` and `wide` degrees large, and takes two fifths of the height."""
    up = math.degrees(math.atan2(top[1] - v["y"], math.hypot(top[0] - v["x"], top[2] - v["z"])))
    lens = v.get("lens", LENS)
    if tall and (near := max(tall / .42, wide / (.72 * ASPECT), 22.0)) < lens - 4:
        return dict(v, lens=round(near, 1), pitch=round(up - .32 * near, 1))
    if up <= v["pitch"] + .42 * lens:
        return v
    for lens in (lens, 48.0, 54.0, 60.0, 66.0, 72.0):  # (from a cathedral's own square one takes it with the broadest a phone has)
        pitch = max(v["pitch"], up - .42 * lens)
        if pitch - lens / 2 < -3.5:
            break
    return dict({k: q for k, q in v.items() if k != "lens"}, pitch=round(float(pitch), 1), **({"lens": lens} if lens != LENS else {}))
