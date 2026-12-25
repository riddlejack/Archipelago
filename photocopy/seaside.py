"""Where a photo over the sea was taken, by the outline of the land against the water.

A cape has no far mountains to line up, its lamps and headlights shout down its edges, and yet it draws one long clean line:
where the land stops and the sea behind it begins. The level horizon gives the camera's tilt and roll. The outline then says
where it stood: a few metres higher up the slope, and near rock drops against the water while the far point hardly moves.

`shoreline` reads both off the photo; `find` looks for the spot from where the measured land draws the same outline."""

from __future__ import annotations

import math
from dataclasses import dataclass, replace

import cv2
import numpy as np
from scipy import optimize
from . import nd as ndimage

from .camera import Camera

SIZE = 800  # the photo's long side, for reading the outline
AIR = 1.17  # light bends down with the earth: the horizon lies as far off as on an earth this much larger
OUT = 40.0  # pixels at SIZE from which wrong is simply wrong: a tree, a wall and a car the survey does not have
FAR = 6000.0


@dataclass
class Shore:
    """In pixels of a photo SIZE wide or high. `y` is the row in each column of `x` from which on down there is land: the horizon's own where land stands before it, the photo's foot where it is all water."""
    x: np.ndarray
    y: np.ndarray
    level: np.ndarray  # the horizon's row in the same columns
    width: int
    height: int

    @property
    def tells(self) -> bool:
        """An open sea fits anywhere, and so does a wall that hides it. It takes a stretch of water with land rising before it."""
        wet = self.y - self.level
        some = (wet > 6) & (self.y < self.height - 2)
        return bool(some.mean() > 0.25 and np.ptp(np.percentile(wet[some], [5, 95])) > 0.04 * self.height)


def _level(lab: np.ndarray) -> tuple[float, float, np.ndarray] | None:
    """The horizon as (row in the middle, slope): the one straight line along which the colour changes the same way, all across. Also that change."""
    h, w = lab.shape[:2]
    c = np.cumsum(np.concatenate([np.zeros((1, w, 3), np.float32), lab]), 0)
    y = np.arange(h)
    a, b = np.clip(y - 4, 0, h), np.clip(y + 5, 0, h)
    step = (c[b] - c[y + 1]) / np.maximum(b - y - 1, 1)[:, None, None] - (c[y] - c[a]) / np.maximum(y - a, 1)[:, None, None]
    step *= np.minimum(1, 12 / np.maximum(np.linalg.norm(step, axis=2, keepdims=True), 1e-3))  # one lamp is not to outshout a long faint line
    x, best = np.arange(0, w, 4), None
    rows = np.arange(round(0.03 * h), round(0.97 * h))
    for slope in np.tan(np.radians(np.arange(-5, 5.01, 0.25))):
        r = np.rint(rows[:, None] + slope * (x - w / 2)[None]).astype(int)
        s = np.where(((r >= 4) & (r < h - 5))[..., None], step[np.clip(r, 0, h - 1), x], 0).mean(1)
        n = np.linalg.norm(s, axis=1)
        i = int(n.argmax())
        if best is None or n[i] > best[0]:
            best = (float(n[i]), float(rows[i]), float(slope), s[i])
    return None if best is None or best[0] < 2.5 else best[1:]


def shoreline(image: np.ndarray, ignore: np.ndarray | None = None) -> Shore | None:
    """The outline of the land against the sea, or None where the photo has no such thing."""
    s = SIZE / max(image.shape[:2])
    im = cv2.resize(image, None, fx=s, fy=s, interpolation=cv2.INTER_AREA)
    lab = cv2.cvtColor(im.astype(np.float32) / 255, cv2.COLOR_RGB2LAB)
    lab = cv2.GaussianBlur(lab, (0, 0), 0.8)
    h, w = lab.shape[:2]
    got = _level(lab)
    if got is None:
        return None
    mid, slope, step = got
    x = np.arange(2, w - 2)
    level = mid + slope * (x - w / 2)
    if level.min() < 8 or level.max() > h - 20:
        return None
    # the water just below the horizon: what most of the columns have there that change along it as the whole line does
    at = lambda d: lab[np.clip(np.rint(level + d).astype(int), 0, h - 1), x]
    change = (at(5) + at(7) - at(-5) - at(-7)) / 2
    along = change @ step / max(float(step @ step), 1e-6)
    open_ = (along > 0.4) & (np.linalg.norm(change - along[:, None] * step, axis=1) < 9)
    if open_.mean() < 0.2:
        return None
    sea = np.median(at(6)[open_], 0)
    noise = float(np.median(np.linalg.norm(at(6)[open_] - sea, axis=1)))
    if noise > 7:
        return None
    allow = 7 + 2 * noise
    starts = np.linalg.norm(at(6) - sea, axis=1) < allow
    # and from there down as far as it goes on being water, which may darken slowly but never at once
    y = np.where(starts, float(h), level)
    now = np.where(starts[:, None], at(6), sea)
    going = starts.copy()
    for d in range(7, h):
        r = np.rint(level + d).astype(int)
        inside = r < h - 1
        c = lab[np.clip(r, 0, h - 1), x]
        # a glint or a wave is gone again in a pixel or two; land stays
        on = np.linalg.norm((c + lab[np.clip(r + 3, 0, h - 1), x] + lab[np.clip(r + 6, 0, h - 1), x]) / 3 - now, axis=1)
        stop = going & inside & (on > allow) & (np.linalg.norm(c - now, axis=1) > 0.7 * allow)
        y[stop] = r[stop]
        going &= ~stop & inside
        if not going.any():
            break
        now[going] += 0.12 * (c[going] - now[going])
    y = ndimage.median_filter(y, 7, mode="nearest")
    if ignore is not None:
        hole = cv2.dilate(cv2.resize(ignore.astype(np.uint8), (w, h)), np.ones((9, 9), np.uint8)) > 0
        keep = ~hole[np.clip(np.rint(y).astype(int), 0, h - 1), x]
        x, y, level = x[keep], y[keep], level[keep]
    return Shore(x.astype(float), y, level, w, h) if len(x) > w / 3 else None


class Land:
    """The heights round a spot on two plain grids, quick enough to be asked for a few million of them."""

    def __init__(self, world, at: tuple[float, float], accuracy: float):
        self.at, self.sea = at, -float(world.origin_elevation)
        self.parts = []
        for reach, cell in ((600 + 3 * accuracy, 2.0), (FAR + 3 * accuracy, 12.0)):
            n = 2 * math.ceil(reach / cell) + 1
            q = (np.arange(n) - n // 2) * cell
            X, Z = np.meshgrid(at[0] + q, at[1] + q)
            top = np.maximum(*(world.height(X.ravel(), Z.ravel(), what).reshape(n, n) for what in ("ground", "top")))
            self.parts.append((cell, n, np.where(top < self.sea + 1.5, -9e3, top).astype(np.float32)))

    def __call__(self, x: np.ndarray, z: np.ndarray, far: bool) -> np.ndarray:
        cell, n, a = self.parts[far]
        return ndimage.map_coordinates(a, [(z - self.at[1]) / cell + n // 2, (x - self.at[0]) / cell + n // 2], order=1, mode="constant", cval=-9e3)


NEAR = np.concatenate([np.arange(6, 60, 2.0), np.arange(60, 200, 3.0), np.arange(200, 560, 5.0)])
BEYOND = np.geomspace(565, FAR, 60)


def drawn(land: Land, c: Camera, shore: Shore, x: np.ndarray, y: np.ndarray, level: np.ndarray) -> np.ndarray:
    """The rows from which this camera would have land in those columns."""
    ray = c.rays(np.column_stack([x + 0.5, y + 0.5]))
    d = ray[:, [0, 2]] / np.hypot(ray[:, 0], ray[:, 2])[:, None]
    H = np.concatenate([land(c.x + d[:, :1] * R, c.z + d[:, 1:] * R, far) for R, far in ((NEAR, False), (BEYOND, True))], 1)
    R = np.concatenate([NEAR, BEYOND])
    j, k = ((H - R**2 / (2 * 6.371e6 * AIR) - c.y) / R).argmax(1), np.arange(len(x))
    q, _ = c.project(np.column_stack([c.x + d[:, 0] * R[j], H[k, j], c.z + d[:, 1] * R[j]]))
    return np.where(H[k, j] < -8e3, shore.height, np.clip(q[:, 1] - 0.5, level, shore.height))


def held(shore: Shore, land: Land, x: float, z: float, y: float, yaw: float, f: float, cx: float, cy: float) -> Camera:
    """A camera at that place that has the horizon where the photo has it."""
    dip = math.degrees(math.sqrt(2 * max(y - land.sea, 0.5) / (6.371e6 * AIR)))
    slope = (shore.level[-1] - shore.level[0]) / (shore.x[-1] - shore.x[0])
    roll = math.degrees(math.atan(slope))
    mid = shore.level[0] + slope * (cx - shore.x[0]) + 0.5
    c = Camera(shore.width, shore.height, x, y, z, yaw, 0.0, roll, f, cx, cy)
    # which way the roll goes, and what tilt puts the far sea on the line, the camera itself says
    out = np.array([[x + 1e5 * math.sin(math.radians(yaw + a)), y - 1e5 * math.tan(math.radians(dip)), z - 1e5 * math.cos(math.radians(yaw + a))] for a in (-3, 3)])
    q, _ = c.project(out)
    if (q[1, 1] - q[0, 1]) * slope < 0:
        c = replace(c, roll=-roll)
    for _ in range(4):
        q, _ = c.project(out)
        t = float(np.interp(cx, q[:, 0], q[:, 1])) if q[0, 0] < q[1, 0] else float(q[:, 1].mean())
        c = replace(c, pitch=c.pitch + math.degrees(math.atan((mid - t) / f)))
    return c


def find(world, shore: Shore, f: float, fov_known: bool, at: tuple[float, float], accuracy: float, eye: float, centre: tuple[float, float], bearing: float | None = None,
         sigma: float = 15.0, log=print) -> tuple[Camera, float, float] | None:
    """The camera (for a photo `shore.width` wide) whose view of the measured land has the photo's outline, how far apart the two
    lie in the middle, in pixels, and how much further from any other direction. `f` and `centre` are in the same pixels."""
    if not world.data.get("ocean") or not shore.tells:
        return None
    reach = 2.5 * max(accuracy, 4.0)
    land = Land(world, at, reach)
    pick = np.unique(np.linspace(0, len(shore.x) - 1, 90).astype(int))
    X, Y, V = shore.x[pick], shore.y[pick], shore.level[pick]

    def camera(p) -> Camera:
        x, z, up, yaw, k = map(float, p)
        g = float(world.height(x, z)[0])
        return held(shore, land, x, z, g + eye + up, yaw, f * math.exp(k), *centre)

    def cost(p) -> float:
        off = np.abs(drawn(land, camera(p), shore, X, Y, V) - Y)
        # nobody floats: a wall, a rock, a survey a little out, and that is all
        return float(np.minimum(off, OUT).mean()) + 0.4 * abs(p[2]) + 0.6 * math.hypot(p[0] - at[0], p[1] - at[1]) ** 2 / max(accuracy, 4.0) ** 2 / 4 + 0.4 * (p[4] / (0.02 if fov_known else 0.5)) ** 2

    wide = 0.05 if fov_known else 0.35
    span = min(2 * sigma, 180.0) if bearing is not None else 180.0
    middle = bearing if bearing is not None else 0.0
    half = math.degrees(math.atan(shore.width / 2 / f))
    step = max(4.0, half / 3)
    # first which way at all, from the spot itself
    lenses = (0.0,) if fov_known else (-0.5, -0.25, 0.0, 0.25, 0.5, 0.75)
    found = sorted((cost((at[0], at[1], 0.0, yaw, k)), yaw, k) for yaw in np.arange(middle - span, middle + span + 0.1, step / 2) for k in lenses)
    starts: list[tuple[float, float]] = []
    for _, yaw, k in found:
        if all(abs((yaw - q + 180) % 360 - 180) > 1.4 * step for q, _ in starts):
            starts.append((yaw, k))
    some = []
    for yaw, k in starts[:4]:
        box = [(at[0] - reach, at[0] + reach), (at[1] - reach, at[1] + reach), (-1.0, 4.0), (yaw - step, yaw + step), (k - wide, k + wide)]
        r = optimize.differential_evolution(cost, box, popsize=9, maxiter=40, seed=3, tol=1e-3, polish=False)
        for size in (2.0, 1.0):
            r = optimize.minimize(cost, r.x, method="Nelder-Mead", options=dict(maxiter=250, initial_simplex=r.x + size * np.vstack([np.zeros(5), np.diag([1.5, 1.5, 0.4, 0.4, 0.02])])))
        some.append((float(r.fun), r.x))
    some.sort(key=lambda q: q[0])
    best = some[0]
    other = [v for v, p in some[1:] if abs((p[3] - best[1][3] + 180) % 360 - 180) > step]
    c = camera(best[1])
    off = np.abs(drawn(land, c, shore, X, Y, V) - Y)
    lead = (min(other) if other else OUT) - best[0]
    log(f"by the land against the sea: bearing {c.yaw % 360:.1f}, {math.hypot(c.x - at[0], c.z - at[1]):.1f} m from the spot, {c.y - float(world.height(c.x, c.z)[0]):.1f} m up; its outline lies {np.median(off):.1f} px from the photo's, {lead:.1f} ahead of any other direction")
    return c, float(np.median(off)), lead


def sure(px: float, lead: float) -> bool:
    return px < 8 and lead > 5
