"""The camera itself. Where enough photos of an index show the same buildings, their own cameras were worked out beforehand from
each other (structure from motion), and with them where the matched points lie in the world. A new photo that shares those
points then has only one place and direction it can have been taken from.

  space.npz   xyz: the points, metres east and north of `origin` and up; of: which of them each point of each photo is (-1: none)
              at, model: where each photo was taken (nan: not worked out) and which group of photos it belongs to; origin
              look: which way it looked (bearing, pitch) and its focal length by its long side"""

from __future__ import annotations

import math

import cv2
import numpy as np

from .index import EARTH

NEAR = 3.0  # pixels, on a photo of 640
ROOM = 60.0  # metres from the nearest photo that is placed, beyond which nothing is said (a sixth of it up or down)
SURE = 30  # points one camera explains, below which nothing is said


def _solve(xy: np.ndarray, xyz: np.ndarray, size, f: float, flags=cv2.SOLVEPNP_SQPNP, k: int = 400):
    c = np.array([[f, 0, size[0] / 2], [0, f, size[1] / 2], [0, 0, 1.0]])
    try:
        ok, r, t, i = cv2.solvePnPRansac(xyz, xy, c, None, iterationsCount=k, reprojectionError=NEAR * 1.5, confidence=0.999, flags=flags)
    except cv2.error:
        return None
    return (r, t, i[:, 0]) if ok and i is not None and len(i) >= 6 else None


def _refine(xy, xyz, size, f, r, t):
    """Camera and lens together, by least squares that forgives outliers; also how loose each is."""
    from scipy.optimize import least_squares
    mid = xyz.mean(0)  # turning and moving are less tangled about the middle of what is seen

    def seen(p):
        q = cv2.Rodrigues(p[:3])[0] @ (xyz - mid).T + p[3:6, None]
        z = np.maximum(q[2], 0.1)
        return ((q[:2] / z) * math.exp(p[6]) + np.array(size, float)[:, None] / 2 - xy.T).T.ravel()

    p0 = np.r_[r.ravel(), (cv2.Rodrigues(r)[0] @ mid + t.ravel()), math.log(f)]
    s = least_squares(seen, p0, loss="soft_l1", f_scale=1.0, x_scale="jac", max_nfev=60)
    turn = cv2.Rodrigues(s.x[:3])[0]

    def where(p):
        return mid - cv2.Rodrigues(p[:3])[0].T @ p[3:6]

    e = np.linalg.norm(seen(s.x).reshape(-1, 2), axis=1)
    cov = np.linalg.pinv(s.jac.T @ s.jac) * max(np.median(e) ** 2, 0.25)
    j = np.stack([(where(s.x + d) - where(s.x - d)) / 2e-5 for d in np.eye(7) * 1e-5], 1)
    return turn, where(s.x), math.exp(s.x[6]), e, np.sqrt(np.clip(np.diag(j @ cov @ j.T), 0, None)), math.sqrt(max(cov[6, 6], 0))


class Space:
    def __init__(self, path):
        z = np.load(path)
        self.xyz, self.of, self.at, self.model, self.origin = z["xyz"].astype(float), z["of"], z["at"], z["model"], z["origin"]
        self.look = z["look"] if "look" in z else None
        self.group = z["group"]  # of each point
        self.tie = z["tie"]  # metres: how well each group is tied to the map

    def place(self, east, north):
        """Latitude and longitude."""
        la = self.origin[0] + north / EARTH
        return la, self.origin[1] + east / (EARTH * math.cos(math.radians(self.origin[0])))

    def camera(self, xy: np.ndarray, size, finds: list[tuple[int, np.ndarray]]) -> dict | None:
        """From the photo's points and, for each photo it was compared with, which of its points is which of the other's."""
        pairs: dict[int, dict[tuple[int, int], int]] = {}
        for i, m in finds:
            for u, v in m:
                p = int(self.of[i, v]) if v < self.of.shape[1] else -1
                if p >= 0:
                    g = pairs.setdefault(int(self.group[p]), {})
                    g[int(u), p] = g.get((int(u), p), 0) + 1
        size = (float(size[0]), float(size[1]))
        best, long = None, max(size)
        for g, s in sorted(pairs.items(), key=lambda q: -len(q[1]))[:3]:
            if len(s) < SURE or best and len(s) <= best[0]:
                continue
            a, b = xy[[u for u, _ in s]].astype(float), self.xyz[[p for _, p in s]]
            for f in np.geomspace(0.6, 4.5, 12) * long:
                r = _solve(a, b, size, f)
                if r and (best is None or len(r[2]) > best[0]):
                    best = (len(r[2]), g, f, r, a, b)
        if best is None or best[0] < SURE * 0.6:
            return None
        n, g, f, (r, t, i), a, b = best
        for _ in range(3):  # what the better lens explains as well comes in
            turn, at, f, e, loose, lens = _refine(a[i], b[i], size, f, r, t)
            r = cv2.Rodrigues(turn)[0]
            t = -turn @ at
            q = turn @ (b - at).T
            off = np.linalg.norm((q[:2] / np.maximum(q[2], 0.1)).T * f + np.array(size) / 2 - a, axis=1)
            new = np.flatnonzero((off < NEAR) & (q[2] > 0))
            if len(new) < 6 or np.array_equal(new, i):
                break
            i = new
        if len(i) < SURE or not 0.4 * long < f < 12 * long:
            return None
        mates = np.flatnonzero(self.model == g)
        far = np.hypot(*(self.at[mates, :2] - at[:2]).T)
        by = mates[np.argsort(far)[:9]]
        if far.min() > ROOM or abs(at[2] - np.median(self.at[by, 2])) > ROOM / 6:  # nobody stood near there: the group may bend before it reaches so far
            return None
        look, right = turn[2], turn[0]
        la, lo = self.place(at[0], at[1])
        wide = float(np.sqrt((3 * loose[:2] ** 2 * 3).sum() + self.tie[g] ** 2 + 9))  # the sums trust themselves too much: three times what they say, and 3 m
        if wide > ROOM:
            return None
        level = np.array([look[1], -look[0], 0]) / max(math.hypot(look[0], look[1]), 1e-9)  # what would be to the right if held level
        down = np.cross(look, level)
        return dict(
            lat=round(float(la), 7), lon=round(float(lo), 7), above=round(float(at[2]), 1), bearing=round(math.degrees(math.atan2(look[0], look[1])) % 360, 2), pitch=round(math.degrees(math.asin(np.clip(look[2], -1, 1))), 2),
            roll=round(math.degrees(math.atan2(right @ down, right @ level)), 2), vfov=round(math.degrees(2 * math.atan(size[1] / 2 / f)), 2), focal=round(f / long, 4), points=len(i),
            loose=dict(metres=round(wide, 1), lens_percent=round(300 * lens, 1)), model=int(g))
