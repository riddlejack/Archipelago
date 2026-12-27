"""What passers-by photographed of the walls: open street photos, each put where it was taken, and what they show of every house.

A phone's position is metres off, and next door is another color. So each photo is moved until the edge of its sky is the edge that the laser survey
has from there, as the island's makers did by hand with one photograph. Then a wall's color is read only where nothing the laser saw, no tree and no
house, stands between the camera and the wall; and never below the heads of people. No network looks at the pictures, and none of them is kept."""

from __future__ import annotations

import io
import json
import math
from concurrent.futures import ThreadPoolExecutor

import numpy as np
import shapely

from . import net, surface
from .geo import Frame
from .raster import Grid

CREDIT = "street photos on Mapillary (CC BY-SA 4.0)"
FIELDS = "id,geometry,computed_geometry,computed_rotation,computed_compass_angle,camera_type,camera_parameters,captured_at,sequence,quality_score,width,height,thumb_1024_url,thumb_2048_url"
AZ, EL = 360, 160  # a photo as its maker's surroundings: one degree a column, half a degree a row, the horizon at row 20
LOW = -10.0
STEP = .5


def listed(frame: Frame, half: float) -> list[dict]:
    """Every solved photo in the square, asked for in pieces: the service leaves some out of a big one."""
    n = max(1, round(half / 128))
    edge = np.linspace(-half, half, n + 1)
    def piece(q):
        i, j = q
        lat, lon = frame.latlon(np.array([edge[i], edge[i + 1]]), np.array([edge[j + 1], edge[j]]))
        try:
            return net.get_json("https://graph.mapillary.com/images", params=dict(bbox="%.6f,%.6f,%.6f,%.6f" % (lon[0], lat[0], lon[1], lat[1]), limit=1000, fields=FIELDS), cache=False, timeout=40).get("data", [])
        except net.Unavailable:
            return []
    with ThreadPoolExecutor(8) as pool:
        got = {d["id"]: d for part in pool.map(piece, [(i, j) for i in range(n) for j in range(n)]) for d in part}
    out = []
    for d in got.values():
        if d.get("computed_geometry") and d.get("computed_rotation") and (d.get("camera_type") in ("spherical", "equirectangular") or d.get("camera_parameters")):
            lon, lat = d["computed_geometry"]["coordinates"]
            if (d.get("geometry") or {}).get("coordinates") == [lon, lat]:
                continue  # (where the phone put it to the last digit: it was matched with no other photo, and which way it looks is a guess. 2 of 11 such showed the house they should, of others 146 of 239)
            x, z = frame.xz(lat, lon)
            out.append({**d, "x": float(x), "z": float(z), "round": d["camera_type"] in ("spherical", "equirectangular")})
    return out


def chosen(photos: list[dict], most: int, apart: float = 7.0) -> list[dict]:
    """The newest and widest first, and none beside another that looks the same way."""
    out: list[dict] = []
    for d in sorted(photos, key=lambda d: (-d["round"], -(d["captured_at"] // 94_672_800_000), -(d.get("quality_score") or 0))):
        if all(math.hypot(d["x"] - q["x"], d["z"] - q["z"]) > apart or (not d["round"] and not q["round"] and abs((d["computed_compass_angle"] - q["computed_compass_angle"] + 180) % 360 - 180) > 50) for q in out):
            out.append(d)
            if len(out) == most:
                break
    return out


def _turn(v) -> np.ndarray:
    a = float(np.linalg.norm(v))
    if a < 1e-9:
        return np.eye(3)
    x, y, z = np.asarray(v) / a
    K = np.array([[0, -z, y], [z, 0, -x], [-y, x, 0]])
    R = np.eye(3) + math.sin(a) * K + (1 - math.cos(a)) * K @ K
    # (one photo in twenty was solved as if the camera had hung upside down, and is served the right way up: 39 of 40 that were looked at)
    return np.diag([-1., -1., 1.]) @ R if R[1, 2] > .5 else R


def pixels(d: dict, az, el, w: int, h: int):
    """Column and row in the photo of what lies in these directions (degrees from north, clockwise, and over the level); NaN where it doesn't show."""
    a, e = np.radians(az), np.radians(el)
    way = np.stack([np.sin(a) * np.cos(e), np.cos(a) * np.cos(e), np.sin(e)], -1)  # east, north, up
    c = way @ d["R"].T
    x, y, z = c[..., 0], c[..., 1], c[..., 2]
    if d["round"]:
        return ((np.arctan2(x, z) / (2 * math.pi) + .5) * w) % w, (.5 + np.arctan2(y, np.hypot(x, z)) / math.pi) * h
    f, k1, k2 = (list(d["camera_parameters"]) + [0, 0])[:3]
    with np.errstate(divide="ignore", invalid="ignore"):
        if d["camera_type"] == "fisheye":
            r = np.hypot(x, y)
            t = np.arctan2(r, z)
            s = f * t * (1 + k1 * t ** 2 + k2 * t ** 4) / np.maximum(r, 1e-9)
            u, v, ok = x * s, y * s, t < 1.5
        else:
            u, v = x / z, y / z
            q = u * u + v * v
            s = f * (1 + k1 * q + k2 * q * q)
            u, v, ok = u * s, v * s, (z > .05) & (q < 4)
    m = max(w, h)
    px, py = u * m + w / 2, v * m + h / 2
    ok = ok & (px >= 0) & (px < w - 1) & (py >= 0) & (py < h - 1)
    return np.where(ok, px, np.nan), np.where(ok, py, np.nan)


def _open(d: dict) -> np.ndarray | None:
    from PIL import Image
    try:
        raw = net.get(d["thumb_2048_url" if d["round"] else "thumb_1024_url"], timeout=40)
        im = Image.open(io.BytesIO(raw)).convert("RGB")
    except (net.Unavailable, OSError, KeyError):
        return None
    return np.asarray(im)


def _taken(im: np.ndarray, px, py) -> np.ndarray:
    ok = np.isfinite(px)
    out = np.zeros((*px.shape, 3), np.float32)
    out[ok] = im[py[ok].astype(int).clip(0, im.shape[0] - 1), px[ok].astype(int).clip(0, im.shape[1] - 1)]
    return out


def skyline(im: np.ndarray, d: dict) -> tuple[np.ndarray, np.ndarray]:
    """For every degree round the camera how high the sky comes down, and whether that can be told. Sky is what is smooth and bright from the top of the
    picture down; where it ends has to be a step."""
    az, el = np.meshgrid(np.arange(AZ) + .5, LOW + STEP * (np.arange(EL) + .5))
    px, py = pixels(d, az, el, im.shape[1], im.shape[0])
    v = _taken(im, px, py)
    seen = np.isfinite(px)
    lum, blue = v.mean(-1), v[..., 2] - v[..., 0]
    top = seen & (el > 35) if d["round"] else seen & (np.arange(EL)[:, None] >= np.where(seen.any(0), EL - 1 - seen[::-1].argmax(0), 0)[None] - 12)
    if top.sum() < 50:
        return np.zeros(AZ), np.zeros(AZ, bool)
    bright = np.percentile(lum[top], 70)
    if bright < 90:
        return np.zeros(AZ), np.zeros(AZ, bool)
    is_sky = seen & (lum > .62 * bright) & (blue > -14) & (np.abs(np.diff(lum, axis=0, prepend=lum[:1])) < 26)
    line, ok = np.zeros(AZ), np.zeros(AZ, bool)
    for a in range(AZ):
        rows = np.flatnonzero(seen[:, a])
        if len(rows) < 24:
            continue
        hi, bad, r = rows[-1], 0, rows[-1]
        while r >= rows[0]:
            bad = 0 if is_sky[r, a] else bad + 1
            if bad > 2:
                break
            r -= 1
        end = r + bad
        # (no sky at the top of the picture: whatever stands there goes higher than it shows. Told as such: not used)
        if hi - end < 3 or r < rows[0]:
            continue
        line[a], ok[a] = LOW + STEP * end + STEP, True
    return line, ok


class Around:
    """What stands round a camera, by the laser: how high the edge of the sky is each way, from anywhere near."""

    def __init__(self, surface_: np.ndarray, ground: np.ndarray, grid: Grid):
        self.top, self.floor, self.grid = surface_.astype(np.float32), ground.astype(np.float32), grid
        self.r = np.concatenate([np.arange(1.5, 40, .7), np.geomspace(40, 260, 60)]).astype(np.float32)

    def edge(self, x, z, up: float = 2.2, step: int = 3) -> np.ndarray:
        """x, z: arrays of places. The skyline for each, every `step` degrees."""
        a = np.radians(np.arange(step / 2, 360, step)).astype(np.float32)
        x, z = np.atleast_1d(x).astype(np.float32), np.atleast_1d(z).astype(np.float32)
        eye = self.at(self.floor, x, z) + up
        out = np.full((len(x), len(a)), -10, np.float32)
        for r in self.r:
            t = self.at(self.top, x[:, None] + np.sin(a) * r, z[:, None] - np.cos(a) * r)
            np.maximum(out, np.degrees(np.arctan2(t - eye[:, None], r)), out)
        return out

    def at(self, a: np.ndarray, x, z):
        g = self.grid
        return a[((z + g.half) / g.cell).astype(int).clip(0, g.n - 1), ((x + g.half) / g.cell).astype(int).clip(0, g.n - 1)]

    def clear(self, x: float, z: float, y: float, X, Z, Y) -> np.ndarray:
        """Which of these points nothing stands before."""
        t = np.linspace(.04, .96, 48, dtype=np.float32)[:, None]
        L = np.hypot(X - x, Z - z)
        t = np.minimum(t, 1 - 1.2 / np.maximum(L, 1.3))  # (not the wall itself)
        return (self.at(self.top, x + (X - x) * t, z + (Z - z) * t) < y + (Y - y) * t + .25).all(0)


def fitted(d: dict, line, ok, around: Around, reach: float = 9, about=(0.0, 0.0, 0.0)) -> tuple[float, float, float, float, float] | None:
    """How far, and by how many degrees, this photo is to be moved for its sky to end where the survey's does; what is left over, in degrees; and what it was before."""
    S = 3
    n = AZ // S
    k = ok.reshape(n, S).all(1)
    if k.sum() < 8:
        return None
    w = np.median(line.reshape(n, S), 1)
    cost = lambda e, s: np.minimum(np.abs(np.roll(e, -s, 1)[:, k] - w[k]), 15).mean(1)
    side = np.arange(-reach, reach + .1, 1.5)
    gx, gz = (q.ravel() for q in np.meshgrid(side + about[0], side + about[1]))
    inside = around.at(around.top, d["x"] + gx, d["z"] + gz) - around.at(around.floor, d["x"] + gx, d["z"] + gz) > 2.5
    e = around.edge(d["x"] + gx, d["z"] + gz)
    best = None
    for s in ((0,) if d["round"] else (-1, 0, 1)):
        c = cost(e, s) + .04 * np.hypot(gx, gz) + 6 * inside + .3 * abs(s)
        i = int(c.argmin())
        if best is None or c[i] < best[0]:
            best = (float(c[i]), gx[i], gz[i], s)
    fine = np.arange(-1, 1.1, .5)
    gx, gz = (q.ravel() for q in np.meshgrid(fine + best[1], fine + best[2]))
    e = around.edge(d["x"] + gx, d["z"] + gz)
    c = cost(e, best[3])
    i = int((c + .04 * np.hypot(gx, gz)).argmin())
    was = float(cost(around.edge(np.array([d["x"]]), np.array([d["z"]])), 0)[0])
    return float(gx[i]), float(gz[i]), best[3] * S * 1.0, float(c[i]), was


def _white(c: np.ndarray) -> np.ndarray:
    return (c / 255) ** 2.2


def walls(shapes: list[tuple[str, object, float]], photos: list[tuple[dict, np.ndarray]], around: Around) -> dict[str, dict]:
    """The color of every house that some photo shows: shapes are (id, outline, height over ground). The photos agree on how bright they are first:
    one taken against the sun shows every wall darker."""
    P, who = [], []  # points on walls, three metres up to the eaves
    for i, (_, poly, h) in enumerate(shapes):
        if h < 3.4:
            continue
        ring = np.asarray(poly.exterior.coords)
        turn = 1 if poly.exterior.is_ccw else -1
        for a, b in zip(ring[:-1], ring[1:]):
            L = float(np.hypot(*(b - a)))
            if L < 1.5:
                continue
            n = turn * np.array([b[1] - a[1], a[0] - b[0]]) / L
            t = np.arange(.5, L, .8) / L
            y = np.arange(2.6, max(3.2, min(h - .4, 16)), .8)
            T, Y = np.meshgrid(t, y)
            q = a + (b - a) * T.ravel()[:, None] + n * .05
            P.append(np.column_stack([q, Y.ravel(), np.broadcast_to(n, (len(q), 2))]))
            who.append(np.full(len(q), i))
    if not P:
        return {}
    P, who = np.concatenate(P).astype(np.float32), np.concatenate(who)
    base = around.at(around.floor, P[:, 0] + P[:, 3], P[:, 1] + P[:, 4])
    seen: list[tuple[np.ndarray, np.ndarray, np.ndarray]] = []  # photo by photo: house, color, weight
    for d, im in photos:
        x, z = d["x"], d["z"]
        eye = float(around.at(around.floor, np.array([x]), np.array([z]))[0]) + 2.2
        dx, dz = P[:, 0] - x, P[:, 1] - z
        L = np.hypot(dx, dz)
        face = -(dx * P[:, 3] + dz * P[:, 4]) / np.maximum(L, .1)
        k = np.flatnonzero((L > 2.5) & (L < 45) & (face > .25))
        if not len(k):
            continue
        Y = base[k] + P[k, 2]
        k_ = around.clear(x, z, eye, P[k, 0], P[k, 1], Y)
        k, Y = k[k_], Y[k_]
        px, py = pixels(d, np.degrees(np.arctan2(dx[k], -dz[k])) - d.get("yaw", 0), np.degrees(np.arctan2(Y - eye, L[k])), im.shape[1], im.shape[0])
        c = _taken(im, px, py)
        lum = c.mean(-1)
        ok = np.isfinite(px) & (lum > 24) & (lum < 250) & ~(c[:, 1] > 1.04 * np.maximum(c[:, 0], c[:, 2]))  # (no leaves, no burnt-out sky)
        seen.append((who[k][ok], _white(c[ok]), (face[k] / np.maximum(L[k], 6))[ok]))
    # what each photo says of each house: the middle of the brighter half, which is the wall and not its windows
    says: dict[tuple[int, int], tuple[np.ndarray, float]] = {}
    for j, (i, c, w) in enumerate(seen):
        for h in np.unique(i):
            k = i == h
            if k.sum() < 25:
                continue
            l = c[k].mean(-1)
            m = (l >= np.percentile(l, 45)) & (l <= np.percentile(l, 92))
            says[j, h] = np.median(c[k][m], 0), float(w[k].sum())
    if not says:
        return {}
    gain = np.zeros(len(seen))
    house: dict[int, list] = {}
    for (j, h), (c, w) in says.items():
        house.setdefault(h, []).append((j, c, w))
    for _ in range(12):
        mean = {h: np.average([math.log(c.mean()) + gain[j] for j, c, _ in v], weights=[w for *_, w in v]) for h, v in house.items()}
        for j in range(len(seen)):
            off = [mean[h] - math.log(c.mean()) for (q, h), (c, _) in says.items() if q == j]
            if off:
                gain[j] = .8 * float(np.median(off))
    every = np.array([c * math.exp(gain[j]) for (j, _), (c, _) in says.items()])
    scale = .36 / float(np.median(every.mean(-1)))  # a street's middling wall: light render, pale brick
    out = {}
    for h, v in house.items():
        w = np.array([q[2] for q in v])
        c = np.array([q[1] * math.exp(gain[q[0]]) for q in v]) * scale
        # the middle one by weight, color by color
        o = np.argsort(c, 0)
        mid = np.array([c[o[:, b], b][np.searchsorted(np.cumsum(w[o[:, b]]), w.sum() / 2)] for b in range(3)])
        out[shapes[h][0]] = dict(wall=np.clip(mid, .01, .85), photos=len(v), by=[photos[q[0]][0]["id"] for q in v])
    return out


def told(frame: Frame, shapes, top: np.ndarray, ground: np.ndarray, grid: Grid, close: float = 5, most: int = 96) -> tuple[dict[str, dict], list[dict]]:
    """What the photos of a place say of its houses, and which photos those were. `close`: degrees by which a photo's sky may miss."""
    around = Around(top, ground, grid)
    near = chosen(listed(frame, 256), most)
    if not near:
        return {}, []
    def one(d):
        im = _open(d)
        if im is None:
            return None
        d = {**d, "R": _turn(d["computed_rotation"])}
        line, ok = skyline(im, d)
        f = fitted(d, line, ok, around) if ok.sum() > 20 else None
        if f is None or f[3] > close:  # (its sky is not the one that is there: a photo from a window, under trees since felled, or simply elsewhere)
            return None
        return {**d, "x": d["x"] + f[0], "z": d["z"] + f[1], "yaw": f[2], "left": f[3], "was": f[4]}, im
    with ThreadPoolExecutor(12) as pool:
        placed = [q for q in pool.map(one, near) if q]
    out = walls(shapes, placed, around)
    used = {i for v in out.values() for i in v["by"]}
    return out, [dict(id=d["id"], x=round(d["x"], 1), z=round(d["z"], 1), moved=round(d["was"] - d["left"], 1)) for d, _ in placed if d["id"] in used]
