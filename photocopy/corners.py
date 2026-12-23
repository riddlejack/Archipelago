"""Where a photo in a street was taken from, by the corners of its houses.

In a street the skyline is little help: it is made of the nearest roofs, which change with every step. What does tell is the row
of upright lines where one house ends and the next begins. No two stretches of street have them at the same spacings. So the
photo is set upright by its own plumb lines, and from every spot and in every direction the corners the map has are held against
the uprights the photo has, their roof lines against its edges, and the way each wall runs against the sills and cornices on it.
"""

from __future__ import annotations

import math
from concurrent.futures import ThreadPoolExecutor
from dataclasses import dataclass
from threading import Lock

import cv2
import numpy as np
import shapely

from .camera import Camera, rotation

REACH = 220.0  # metres; a corner further off than this is lost among the others
STEP = 0.25  # degrees between the rays that say what hides what
TURNS = 18  # directions an edge can run in, over half a turn
TOP = 10  # houses one behind the other, along a ray


# ------------------------------------------------------------------------------------------------ the photo

@dataclass
class Upright:
    """A photo as it would be with the camera held level, for one focal length."""
    f: float  # of the levelled picture, and of the photo itself
    f0: float
    pitch: float
    roll: float
    x0: float  # of the picture's left edge, from the point straight ahead
    y0: float  # of its top edge, down from the horizon
    wide: int
    tall: int
    posts: np.ndarray  # running sums, down each column, of how near an upright edge is
    usual: np.ndarray  # and the same for the middling column, with how much columns differ
    lines: np.ndarray  # (turn, y, x) how near an edge that runs that way is
    line_usual: np.ndarray
    seg: np.ndarray  # level edges: x, y, the compass direction they would have (relative), weight
    inside: np.ndarray  # running sums, down each column, of what the photo covers
    grid: np.ndarray | None  # points all over it: degrees from straight ahead, slope, how near the depth network has them (one over the distance, on a scale of its own)
    sky: np.ndarray | None  # the row of the skyline in each column, NaN where it is out of the picture
    old: bool = False  # some of what the map has may have been built since


def edges(im: np.ndarray, hole: np.ndarray | None = None) -> np.ndarray:
    """Straight edges in a photo: x0, y0, x1, y1."""
    S = cv2.createLineSegmentDetector(cv2.LSD_REFINE_STD).detect(cv2.cvtColor(im, cv2.COLOR_RGB2GRAY))[0]
    S = np.zeros((0, 4)) if S is None else S.reshape(-1, 4).astype(float)
    S = S[np.hypot(S[:, 2] - S[:, 0], S[:, 3] - S[:, 1]) > max(im.shape) / 90]
    if hole is not None and len(S):
        x, y = np.clip((S[:, 0] + S[:, 2]) / 2, 0, im.shape[1] - 1).astype(int), np.clip((S[:, 1] + S[:, 3]) / 2, 0, im.shape[0] - 1).astype(int)
        S = S[~hole[y, x]]
    return S


def _planes(S, f, cx, cy):
    """The plane through the eye and each edge, by its normal, camera axes (right, up, back)."""
    ray = lambda x, y: np.column_stack([(x - cx) / f, -(y - cy) / f, -np.ones(len(x))])
    n = np.cross(ray(S[:, 0], S[:, 1]), ray(S[:, 2], S[:, 3]))
    return n / np.linalg.norm(n, axis=1, keepdims=True)


def plumb(S: np.ndarray, f: float, cx: float, cy: float, most: float = 35.0) -> tuple[float, float]:
    """The camera's tilt and roll, from where the photo's upright edges run together."""
    w = np.hypot(S[:, 2] - S[:, 0], S[:, 3] - S[:, 1])
    o = np.argsort(-w * (np.abs(S[:, 3] - S[:, 1]) > w * 0.6))[:400]  # the longest that stand
    n, w = _planes(S[o], f, cx, cy), w[o]
    p0 = r0 = 0.0
    for reach_p, reach_r, step, soft in ((most, 8, 1.0, 1.0), (1.25, 1.25, 0.25, 0.5), (0.3, 0.3, 0.06, 0.3)):
        P, R = (v.ravel() for v in np.meshgrid(p0 + np.arange(-reach_p, reach_p + step / 2, step), r0 + np.arange(-reach_r, reach_r + step / 2, step)))
        U = np.array([rotation(0, a, b)[1] for a, b in zip(P, R)])  # where up is, in the camera's axes
        off = np.degrees(np.arcsin(np.clip(np.abs(n @ U.T), 0, 1)))
        i = ((w[:, None] * np.exp(-0.5 * (off / soft) ** 2)).sum(0) * np.exp(-0.5 * (R / 4) ** 2 - 0.5 * (P / 20) ** 2)).argmax()
        p0, r0 = float(P[i]), float(R[i])
    return p0, r0


def _back(f, F, cx, cy, x0, y0, R) -> np.ndarray:
    """From the pixels of the levelled picture to the photo's own."""
    M = np.array([[1, 0, x0], [0, 1, y0], [0, 0, 1.0]])
    K0, K1 = np.array([[f, 0, cx], [0, f, cy], [0, 0, 1.0]]), np.array([[F, 0, 0], [0, F, 0], [0, 0, 1.0]])
    flip = np.diag([1, -1, -1.0])
    return K0 @ flip @ R.T @ flip @ np.linalg.inv(K1) @ M


def upright(im: np.ndarray, S: np.ndarray, f: float, cx: float, cy: float, sky: np.ndarray | None = None, near: np.ndarray | None = None, scale: float = 0.5, old: bool = False) -> Upright:
    """`scale`: pixels of the levelled picture for one of the photo's."""
    H, W = im.shape[:2]
    pitch, roll = plumb(S, f, cx, cy)
    R = rotation(0, pitch, roll)
    F = f * scale

    def level(x, y):
        d = np.column_stack([(x - cx) / f, -(y - cy) / f, -np.ones(len(x))]) @ R.T
        return np.column_stack([F * d[:, 0] / -d[:, 2], -F * d[:, 1] / -d[:, 2]])
    box = level(np.array([0, W, W, 0.0]), np.array([0, 0, H, H.__float__()]))
    x0, y0 = np.floor(box.min(0))
    wide, tall = (int(v) for v in np.ceil(box.max(0) - (x0, y0)))
    a, b = level(S[:, 0], S[:, 1]) - (x0, y0), level(S[:, 2], S[:, 3]) - (x0, y0)
    d, long = b - a, np.hypot(*(b - a).T)
    turn = np.degrees(np.arctan2(d[:, 1], d[:, 0])) % 180
    inside = np.zeros((tall, wide), np.uint8)
    cv2.fillConvexPoly(inside, np.round((box - (x0, y0))).astype(np.int32), 1)
    lines = np.zeros((TURNS, tall, wide), np.uint8)
    every = 180 / TURNS
    for t in range(TURNS):
        those = np.abs((turn - t * every + 90) % 180 - 90) < (4.0 if t * every == 90 else every * 0.8)
        m = np.zeros((tall, wide), np.uint8)
        for p, q in zip(a[those], b[those]):
            cv2.line(m, tuple(np.round(p * 8).astype(int).tolist()), tuple(np.round(q * 8).astype(int).tolist()), 255, 1, cv2.LINE_8, 3)
        lines[t] = cv2.convertScaleAbs(cv2.GaussianBlur(m, (13, 13), 2.0), alpha=2.0 * math.sqrt(2 * math.pi)) * inside  # 255 on a line, less beside it
    down = lambda m: np.concatenate([np.zeros((1, *m.shape[1:]), np.float32), np.cumsum(m, 0, dtype=np.float32)])
    area = max(1, inside.sum())
    posts = lines[TURNS // 2].astype(np.float32) / 255
    n = np.maximum(inside.sum(1), 1)
    mean = posts.sum(1) / n
    level_ = (np.abs((turn + 90) % 180 - 90) < 75) & (long > 12)
    c, far_ = (a + b) / 2 + (x0, y0), _planes(np.column_stack([a + (x0, y0), b + (x0, y0)]), F, 0, 0)
    way = np.degrees(np.arctan2(far_[:, 2], far_[:, 0])) % 180
    # an edge on the horizon says nothing about which way its wall runs
    tells = np.abs(c[:, 1]) / F > 0.04
    seg = np.column_stack([c, way, np.minimum(long, 80)])[level_ & tells]
    grid = None
    if near is not None:
        X, Y = (v.ravel() for v in np.meshgrid((np.arange(20) + 0.5) * W / 20, (np.arange(14) + 0.5) * H / 14))
        q = level(X, Y) / F
        v = cv2.resize(near.astype(np.float32), (20, 14), interpolation=cv2.INTER_AREA).ravel()
        grid = np.column_stack([np.degrees(np.arctan(q[:, 0])), -q[:, 1] * np.cos(np.arctan(q[:, 0])), v])
    line = None
    if sky is not None:
        up = cv2.warpPerspective(cv2.resize(sky.astype(np.uint8), (W, H), interpolation=cv2.INTER_NEAREST), _back(f, F, cx, cy, x0, y0, R), (wide, tall), flags=cv2.INTER_NEAREST | cv2.WARP_INVERSE_MAP) > 0
        first = inside.argmax(0)
        solid = (inside > 0) & ~up & (np.arange(tall)[:, None] > first + 3)  # the very rim belongs to neither
        line = np.where(solid.any(0), solid.argmax(0), np.nan).astype(float)
        line[line <= first + 4] = np.nan  # it runs out at the top
    return Upright(F, f, pitch, roll, float(x0), float(y0), wide, tall, down(posts), np.concatenate([[0], np.cumsum(mean)]), lines, lines.sum((1, 2)) / 255 / area, seg, down(inside), grid, line, old)


# ------------------------------------------------------------------------------------------------ the map

@dataclass
class Town:
    """The walls round a spot, as the lines they stand on."""
    a: np.ndarray  # their two feet, (x, z)
    b: np.ndarray
    top: np.ndarray
    foot: np.ndarray
    house: np.ndarray
    polys: list
    built: object = None  # all of them in one


def town(world, at: tuple[float, float], reach: float = REACH) -> Town:
    a, b, top, foot, house, polys = [], [], [], [], [], []
    here = shapely.Point(at)
    for poly, h, _ in world.data.get("footprints") or []:
        if poly.is_empty or poly.distance(here) > reach:
            continue
        r = np.asarray(shapely.geometry.polygon.orient(poly.simplify(0.5)).exterior.coords)[:-1]
        g = float(np.median(world.height(r[:, 0], r[:, 1])))
        a.append(r)
        b.append(np.roll(r, -1, 0))
        top.append(np.full(len(r), g + h))
        foot.append(np.full(len(r), g))
        house.append(np.full(len(r), len(polys)))
        polys.append(poly)
    if not polys:
        return Town(*(np.zeros((0, 2)),) * 2, *(np.zeros(0),) * 3, [])
    built = shapely.union_all(polys)
    shapely.prepare(built)
    return Town(*(np.concatenate(v) for v in (a, b, top, foot, house)), polys, built)


@dataclass
class View:
    """What stands round one spot, by compass direction (degrees) and slope (rise over run)."""
    first: int  # its first ray's number, counted from north
    up: float  # how high over the ground
    posts: np.ndarray  # corners in sight: direction, slope where they come into sight, slope of their top, distance
    roofs: np.ndarray  # points on roof lines in sight: direction, slope, how the line runs there (d slope per degree), distance
    wall: np.ndarray  # along each ray, nearest first: the compass direction the wall runs in
    dist: np.ndarray  # how far off it stands
    slope: np.ndarray  # and the highest slope up to and with it
    skyline: np.ndarray


def _ray(az: np.ndarray, first: int, n: int) -> np.ndarray:
    """The number of the ray that goes a way; the last one for any that are not there."""
    return np.minimum((np.round(az / STEP).astype(int) - first) % round(360 / STEP), n - 1)


def view(T: Town, eye: np.ndarray, skip: int = -1, middle: float = 180.0, half: float = 180.0) -> View | None:
    """What an eye sees of the town, all round or for `half` degrees either side of `middle`."""
    on = (T.house != skip) & ((T.a[:, 0] - eye[0]) * (T.b[:, 1] - T.a[:, 1]) - (T.a[:, 1] - eye[2]) * (T.b[:, 0] - T.a[:, 0]) < 0)  # walls that face the eye
    a, b, top, foot = ((v[on] - o).astype(np.float32) for v, o in ((T.a, eye[[0, 2]]), (T.b, eye[[0, 2]]), (T.top, eye[1]), (T.foot, eye[1])))
    if not len(a):
        return None
    d = b - a
    first, n = (0, round(360 / STEP)) if half >= 180 else (round((middle - half) / STEP), round(2 * half / STEP))
    ang = np.radians((first + np.arange(n)) * STEP).astype(np.float32)
    u = np.column_stack([np.sin(ang), -np.cos(ang)])
    det = u[:, :1] * d[None, :, 1] - u[:, 1:] * d[None, :, 0]
    with np.errstate(divide="ignore", invalid="ignore"):
        t = (a[:, 0] * d[:, 1] - a[:, 1] * d[:, 0])[None] / det
        s = (a[None, :, 0] * u[:, 1:] - a[None, :, 1] * u[:, :1]) / det
        t = np.where((s >= 0) & (s <= 1) & (t > 0.4), t, 1e6).astype(np.float32)
    k = min(TOP, t.shape[1])
    near = np.argpartition(t, k - 1, 1)[:, :k]
    dist = np.take_along_axis(t, near, 1)
    o = dist.argsort(1)
    near, dist = np.take_along_axis(near, o, 1), np.take_along_axis(dist, o, 1)
    rise = np.where(dist < 1e5, top[near] / dist, -9.0)
    high = np.maximum.accumulate(rise, 1)
    runs = np.degrees(np.arctan2(d[:, 0], -d[:, 1])) % 180

    def hidden(az, r):
        """The slope below which something nearer stands before a point r metres off."""
        i = _ray(np.stack([az - STEP, az + STEP]), first, len(ang))
        n = (dist[i] < (r - 0.6)[None, :, None]).sum(2)
        return np.where(n > 0, np.take_along_axis(high[i], np.maximum(n - 1, 0)[..., None], 2)[..., 0], -9.0).min(0)
    ends = np.concatenate([a, b])
    r = np.maximum(np.hypot(*ends.T), 0.1)
    az = np.degrees(np.arctan2(ends[:, 0], -ends[:, 1])) % 360
    low, up = np.maximum(hidden(az, r), np.tile(foot, 2) / r), np.tile(top, 2) / r
    ok = (up - low > 0.03) & (r > 1.5) & (r < REACH) & (np.abs((az - middle + 180) % 360 - 180) <= half)
    P = np.column_stack([az, low, up, r])[ok]
    P = P[np.unique(np.round(P[:, [0, 3]] * (4, 1)), axis=0, return_index=True)[1]]
    # roof lines, a point every degree or so
    i, j = np.nonzero((dist < REACH) & (rise > np.column_stack([np.full(len(ang), -9.0), high[:, :-1]]) + 0.004))
    w, r = near[i, j], dist[i, j]
    keep = i % 3 == 0
    i, w, r = i[keep], w[keep], r[keep]
    # along a level line the slope goes as one over the distance: h/r, r = c / cos(az - az0)
    dr = np.array([np.cos(ang[i]), np.sin(ang[i])]).T  # the ray's own turning
    n = np.column_stack([d[w, 1], -d[w, 0]])
    c = np.einsum("ij,ij->i", n, u[i])
    bend = np.einsum("ij,ij->i", n, dr) / np.where(np.abs(c) < 1e-6, 1e-6, c)  # d(1/r)/daz * r
    R = np.column_stack([ang[i] * 180 / np.pi, top[w] / r, top[w] / r * bend * np.pi / 180, r])
    return View(first, max(0.5, -float(np.median(foot))), P, R, np.where(dist < 1e5, runs[near], np.nan).astype(np.float32), dist, high.astype(np.float32), high[:, -1])


# ------------------------------------------------------------------------------------------------ the two together

def depths(U: Upright, V: View, yaw: np.ndarray) -> np.ndarray:
    """Is what looks near in the photo near from there, and what looks far, far? 1 where the two agree throughout."""
    th, up, near = U.grid.T
    i = _ray(yaw[:, None] + th[None], V.first, len(V.wall))
    j = (V.slope[i] < up[None, :, None]).sum(2)
    wall = np.take_along_axis(V.dist[i], np.minimum(j, V.dist.shape[1] - 1)[..., None], 2)[..., 0]
    d = np.where(j < V.dist.shape[1], 1 / np.maximum(wall, 1), 0)
    d = np.maximum(d, np.maximum(-up, 0)[None] / V.up)  # the ground, taken for flat
    since = 0.0
    if U.old:  # what stands where the photo has sky was not there yet: no proof against, but none for
        new = (d > 0) & (near < 0.02 * near.max())
        d, since = np.where(new, 0, d), new.mean(1)
    d = d ** 0.5  # what stands close must not have all the say
    q = np.sqrt(np.maximum(near - near.min(), 0))
    d, q = d - d.mean(1, keepdims=True), q - q.mean()
    r = (d * q).sum(1) / np.sqrt((d**2).sum(1) * (q**2).sum() + 1e-9)
    return -np.sign(r) * np.log(1 - np.minimum(r**2, 0.98)) * (1 - since)


def score(U: Upright, V: View, yaw: np.ndarray, rise: float = 0.0) -> np.ndarray:
    """How well a view fits the photo with the camera turned each way in `yaw`: (n, 6), in standard deviations above chance for
    corners, roof lines and the run of the walls, then the share of the skyline that lies right, how far near
    and far agree, and the share of the roof lines in sight that the photo has an edge along."""
    out = np.zeros((len(yaw), 6))
    half = math.degrees(math.atan(max(-U.x0, U.x0 + U.wide) / U.f)) + 1

    def place(az, slope):
        th = (az[None] - yaw[:, None] + 180) % 360 - 180
        front = np.abs(th) < min(half, 80)
        t = np.radians(np.where(front, th, 0))
        return front, U.f * np.tan(t) - U.x0, -U.f * slope[None] / np.cos(t) - U.y0, t
    # corners
    if len(V.posts):
        ok, x, y1, t = place(V.posts[:, 0], V.posts[:, 2])
        y0 = -U.f * V.posts[None, :, 1] / np.cos(t) - U.y0  # its lower end
        xi = np.clip(np.round(x).astype(int), 0, U.wide - 1)
        ok &= (x > 2) & (x < U.wide - 3)
        lo, hi = np.clip(y1, 0, U.tall).astype(int), np.clip(y0, 0, U.tall).astype(int)
        n = np.where(ok, U.inside[hi, xi] - U.inside[lo, xi], 0)
        ok &= n > 14
        got = U.posts[hi, xi] - U.posts[lo, xi] - (U.usual[hi] - U.usual[lo])
        w = np.where(ok, 1 / np.sqrt(np.maximum(n, 1)) * np.minimum(n, 160) / 160, 0)  # a long one counts for more, to a point
        out[:, 0] = (got * w).sum(1) / np.sqrt(((n * np.minimum(n, 160) / 160 * 1.0) * w).sum(1) * 0.12 * 6 + 1.0)
    if len(V.roofs):
        ok, x, y, t = place(V.roofs[:, 0], V.roofs[:, 1])
        # the way the line runs in the picture
        dx = U.f / np.cos(t) ** 2 * math.pi / 180
        dy = -U.f * (V.roofs[None, :, 2] / np.cos(t) + V.roofs[None, :, 1] * np.sin(t) / np.cos(t) ** 2 * math.pi / 180)
        turn = np.round(np.degrees(np.arctan2(dy, dx)) % 180 / (180 / TURNS)).astype(int) % TURNS
        ok &= (x > 1) & (x < U.wide - 2) & (y > 1) & (y < U.tall - 2)
        xi, yi = np.where(ok, x, 0).astype(int), np.where(ok, y, 0).astype(int)
        ok &= U.inside[yi + 1, xi] > U.inside[yi, xi]
        out[:, 5] = (ok & (U.lines[turn, yi, xi] > 100)).sum(1) / np.maximum(ok.sum(1), 20)
        got = np.where(ok, U.lines[turn, yi, xi] / 255 - U.line_usual[turn], 0)
        out[:, 1] = got.sum(1) / np.sqrt((ok * U.line_usual[turn]).sum(1) * 0.5 * 4 + 1.0)
    if len(U.seg):
        S = U.seg if len(U.seg) < 260 else U.seg[np.argsort(-U.seg[:, 3])[:260]]
        th = np.degrees(np.arctan(S[:, 0] / U.f))
        up = -S[:, 1] / U.f * np.cos(np.radians(th))
        i = _ray(yaw[:, None] + th[None], V.first, len(V.wall))
        j = (V.slope[i] < up[None, :, None]).sum(2)  # the first wall that reaches this high
        ok = j < V.wall.shape[1]
        run = np.take_along_axis(V.wall[i], np.minimum(j, V.wall.shape[1] - 1)[..., None], 2)[..., 0]
        off = np.abs((run - yaw[:, None] - S[None, :, 2] + 90) % 180 - 90)
        hit = np.where(ok & np.isfinite(run), np.exp(-0.5 * (np.nan_to_num(off, nan=90) / 2.0) ** 2), 0)
        w = S[None, :, 3]
        out[:, 2] = ((hit - 0.028) * w).sum(1) / math.sqrt((w**2).sum() * 0.02 * 6)
    if U.sky is not None:
        c = np.arange(4, U.wide - 4, 6)
        c = c[np.isfinite(U.sky[c])]
        if len(c) > 20:
            th = np.degrees(np.arctan((c + U.x0) / U.f))
            i = _ray(yaw[:, None] + th[None], V.first, len(V.skyline))
            y = -U.f * V.skyline[i] / np.cos(np.radians(th))[None] - U.y0
            off = y - U.sky[c][None]
            new = off < -U.f * 0.03 if U.old else np.zeros(off.shape, bool)
            out[:, 3] = (np.abs(off) < U.f * 0.03).sum(1) / np.maximum((~new).sum(1), 1) * (1 - new.mean(1) ** 2)
    if U.grid is not None:
        out[:, 4] = depths(U, V, yaw)
    return out


WEIGHT = np.array([1.4, 0.8, 0.7, 6.0, 8.0, 0.0])
ROOFS = 40.0
FINE = WEIGHT + [0, 0, 0, 0, 0, ROOFS]
FLOORS = (4.6, 7.8, 11.0, 14.2, 17.4, 20.6)  # metres up: a window on each floor, or a low roof


@dataclass
class Found:
    camera: Camera
    total: float
    parts: np.ndarray

    @property
    def worth(self) -> float:
        """Its points, and what the share of roof lines it explains is worth beside them: chance finds score points, but rarely that."""
        return self.total + ROOFS * float(self.parts[5])


def _within(T: Town, x: float, y: float, z: float) -> tuple[int, float] | None:
    """The house an eye leans out of or stands on (-1 for the open) and how many metres of room lie between it and the wall. None on
    a ground floor: nobody photographs a street from there."""
    if not shapely.contains_xy(T.built, x, z):
        return -1, 0.0
    p = shapely.Point(x, z)
    for i, q in enumerate(T.polys):
        if q.contains(p):
            if y - T.top[T.house == i][0] > 1:
                return i, 0.0
            return (i, float(q.exterior.distance(p))) if y - T.foot[T.house == i][0] > 3 else None
    return -1, 0.0


def _stand(world, T: Town, x: float, z: float, up: float) -> tuple[np.ndarray, int] | None:
    """An eye at a spot, and the house that is under it or round it."""
    y = world.footing(x, z) + up
    own = _within(T, x, y, z)
    return None if own is None or own[1] > 4 else (np.array([x, y, z]), own[0])


def locate(world, im: np.ndarray, fs: list[float], cx: float, cy: float, at: tuple[float, float], accuracy: float, eye: float | tuple[float, ...], sky: np.ndarray | None = None,
           near: np.ndarray | None = None, hole: np.ndarray | None = None, old: bool = False, bearing: float | None = None, count: int = 6) -> list[Found]:
    """The likeliest cameras, best first. `fs` are the focal lengths to try, in the photo's pixels; `bearing` a compass reading, which may be wrong.
    `eye` is the height of the lens above the ground, or a few to choose from. `near` is the depth network's reading (unfold.nearness), `old` says that some of the map may have been built since."""
    H, W = im.shape[:2]
    S = edges(im, hole)
    T = town(world, at)
    if len(S) < 60 or len(T.polys) < 4:
        return []
    reach = 1.6 * accuracy
    step = max(2.0, reach / 9)
    t = np.arange(-math.ceil(reach / step), math.ceil(reach / step) + 1) * step
    spots = [s for a in t for b in t if math.hypot(a, b) <= reach + 0.1 for up in np.atleast_1d(eye) if (s := _stand(world, T, at[0] + a, at[1] + b, float(up)))]
    yaw = np.arange(0, 360, 1.0)
    doubt = lambda y: 0.0 if bearing is None else 3 * (1 - np.exp(-0.5 * (((y - bearing + 180) % 360 - 180) / 25) ** 2))
    level = _Levelled(im, S, cx, cy, sky, near, old=old)
    coarse = [level(f, 225) for f in fs]

    def look(s):
        V = view(T, *s)
        if V is None:
            return []
        out = []
        for U in coarse:
            ways = yaw if near is None else yaw[np.argsort(-depths(U, V, yaw))[:70]]
            q = score(U, V, ways)
            v = q @ WEIGHT - doubt(ways)
            for i in np.argsort(-v)[:3]:
                out.append((float(v[i]), s, float(ways[i]), U, q[i]))
        return out
    with ThreadPoolExecutor(4) as ex:
        got = sorted((g for r in ex.map(look, spots) for g in r), key=lambda g: -g[0])
        first = _apart(got, 20, 3.0, 1.5 * step)
        rough = sorted(ex.map(lambda g: _climb(world, T, level, g, at, reach, [(450, 1.5, step / 2, 45)]), first), key=lambda g: -g[0])
        finer = [(900, 0.8, step / 4, 50), (900, 0.5, 0.35, 50), (900, 0.3, 0.15, 60)]
        some = _apart(rough, 3)
        some += [g for g in _apart(rough, 20) if some and _elsewhere(g, some[0])][:2]  # how well some other street does is the measure of the best
        done = sorted(ex.map(lambda g: _climb(world, T, level, g, at, reach, finer), some), key=lambda g: -g[0] - ROOFS * g[4][5])
    return [Found(Camera(W, H, *g[1][0], g[2] % 360, g[3].pitch, g[3].roll, g[3].f0, cx, cy), g[0], g[4]) for g in _apart(done, count)]


def _elsewhere(g: tuple, q: tuple) -> bool:
    return abs((g[2] - q[2] + 180) % 360 - 180) > 8 or math.dist(g[1][0], q[1][0]) > 8


def lead(found: list[Found]) -> float:
    """How far the best is ahead of the best that stands or looks somewhere else."""
    a = found[0].camera
    rest = [g.worth for g in found[1:] if abs((g.camera.yaw - a.yaw + 180) % 360 - 180) > 8 or math.hypot(g.camera.x - a.x, g.camera.z - a.z) > 8]
    return found[0].worth - max(rest, default=0.0)


def sure(found: list[Found]) -> bool:
    """Whether the best is to be believed. Roof lines tell: on the 1995 photo of Ludlow Street, New York, the photo has an edge along 68% of
    them from where it was taken, and along no more than 43% from the best spots in four streets that are not it; on made streets 80% and 38%."""
    return bool(found) and found[0].parts[5] > 0.55 and found[0].total > 30 and lead(found) > 3


def street(world, at: tuple[float, float], reach: float = 90.0, least: int = 12) -> bool:
    """Whether houses stand round about."""
    here = shapely.Point(at)
    return sum(1 for poly, _, _ in world.data.get("footprints") or [] if poly.distance(here) < reach) >= least


def clear(world, cam: Camera) -> float:
    """A photo out of a window stands inside a house whose walls would fill the frame: how many metres before the lens it reaches. 0 in the open."""
    T = town(world, (cam.x, cam.z), 80.0)
    if not len(T.polys) or (own := _within(T, cam.x, cam.y, cam.z)) is None or own[0] < 0 or cam.y > T.top[T.house == own[0]][0]:
        return 0.0
    half = math.atan(max(cam.cx, cam.width - cam.cx) / cam.f)
    out, other = 0.0, 80.0
    rest = shapely.union_all([q for i, q in enumerate(T.polys) if i != own[0]])
    for t in np.linspace(-half, half, 41):
        a = math.radians(cam.yaw) + t
        ray = shapely.LineString([(cam.x, cam.z), (cam.x + 80 * math.sin(a), cam.z - 80 * math.cos(a))])
        here = shapely.Point(cam.x, cam.z)
        mine, theirs = T.polys[own[0]].intersection(ray), rest.intersection(ray)
        out = max(out, (0 if mine.is_empty else here.hausdorff_distance(mine)) * math.cos(t))
        other = min(other, (80 if theirs.is_empty else max(here.distance(theirs), 0.0)) * math.cos(t))
    return round(min(out + 0.6, max(0.85 * other, 0.3)), 2)


def _apart(found: list, most: int, turn: float = 2.0, off: float = 2.0) -> list:
    """The best of them, without those that stand at much the same spot and look much the same way as a better one."""
    out = []
    for g in found:
        if len(out) < most and all(abs((g[2] - q[2] + 180) % 360 - 180) > turn or math.dist(g[1][0], q[1][0]) > off or abs(math.log(g[3].f0 / q[3].f0)) > 0.2 for q in out):
            out.append(g)
    return out


class _Levelled:
    """The photo set upright for any focal length, to the nearest hundredth or so, made once."""
    def __init__(self, *photo, old: bool = False):
        self.old, self.photo, self.made, self.lock = old, photo, {}, Lock()

    def __call__(self, f: float, size: int) -> Upright:
        k = (round(math.log(f) / 0.012), size)
        with self.lock:
            if k not in self.made:
                while len(self.made) > 60:
                    self.made.pop(next(iter(self.made)))
                im, S, cx, cy, sky, near = self.photo
                f = math.exp(k[0] * 0.012)
                self.made[k] = upright(im, S, f, cx, cy, sky, near, scale=size / f, old=self.old)
            return self.made[k]


def _climb(world, T: Town, level: _Levelled, start, at, reach: float, passes) -> tuple:
    """Walk, turn and zoom from a rough find to the best one near by."""
    _, (eye, skip), yaw, U, _ = start
    f = U.f0
    eye_height = eye[1] - world.footing(eye[0], eye[2])
    loose = 1.5 if eye_height > 4 else 0.25  # out of a window: nobody knows quite how high

    def best(eye, own, f, yaw, size, half):
        U = level(f, size)
        V = view(T, eye, own[0], yaw, half + 3 + math.degrees(math.atan(max(-U.x0, U.x0 + U.wide) / U.f)))
        if V is None:
            return -99.0, yaw, np.zeros(6)
        y = yaw + np.linspace(-half, half, 13)
        q = score(U, V, y)
        lift = eye[1] - world.footing(eye[0], eye[2]) - eye_height
        v = q @ (WEIGHT if size < 900 else FINE) - 0.5 * (math.hypot(eye[0] - at[0], eye[2] - at[1]) / reach) ** 2 - 0.5 * (lift / loose) ** 2 - max(own[1] - 1, 0)  # a window is in the wall, and a map a metre out
        i = int(v.argmax())
        return float(v[i]), float(y[i]), q[i]
    rng = np.random.default_rng(1)
    room = _within(T, *eye) or (skip, 0.0)
    top = (-99.0, yaw, np.zeros(6))
    for size, half, move, tries in passes:
        top = best(eye, room, f, top[1], size, half)
        for i in range(tries):
            e = eye + rng.normal(0, 1, 3) * (move, min(move, loose) * 0.6, move)
            g = f * math.exp(rng.normal(0, 0.04 if size < 900 else 0.02)) if i % 2 else f
            own = _within(T, *e)
            if own is None:
                continue
            t = best(e, own, g, top[1], size, half)
            if t[0] > top[0]:
                eye, room, f, top = e, own, g, t
    return top[0] - (0 if passes[-1][0] < 900 else ROOFS * float(top[2][5])), (eye, room[0]), top[1], level(f, passes[-1][0]), top[2]
