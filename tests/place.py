"""A made-up valley that stands in for the world's open data, so everything downstream of the downloads runs offline.

Its shape is a formula, so tests know the right answer: mountains all round that differ in every direction, a lake, two
streets of houses, a church, a wood. `patched()` puts it where the real sources are and `gather` never knows.
"""

from __future__ import annotations

import contextlib
import functools
import math
import sys
from datetime import datetime, timezone
from pathlib import Path
from unittest import mock

import numpy as np
import shapely

sys.path.insert(0, str(Path(__file__).parent.parent))

from photocopy import build, camera, sight, surface  # noqa: E402
from photocopy.raster import Grid  # noqa: E402
from photocopy.sources import aloft, aurora, canopy, dem, gbif, imagery, overture, sheets, weather  # noqa: E402

LAT, LON = 46.61234, 8.41321  # empty hillside; nothing here depends on what is really there
WHEN = datetime(2025, 7, 15, 13, 20, 41, tzinfo=timezone.utc)
FEET = 612.0  # metres above the sea at the origin, near enough

_rng = np.random.default_rng(11)
PEAKS = [(4500 + 9000 * _rng.random(), a + _rng.uniform(-6, 6), 500 + 1100 * _rng.random(), 500 + 900 * _rng.random()) for a in range(0, 360, 14)]
LAKE = shapely.Point(-150, 210).buffer(95, 24)


def elevation(x, z):
    """Metres above the sea."""
    x, z = np.asarray(x, np.float32), np.asarray(z, np.float32)
    h = FEET + 5 * np.sin(x / 210 + 0.6) * np.cos(z / 260) + 0.004 * x
    for d, a, up, wide in PEAKS:
        px, pz = d * math.sin(math.radians(a)), -d * math.cos(math.radians(a))
        r = np.hypot((x - px), (z - pz) * 1.3) / wide
        h = h + up * np.exp(-r) * (1 + 0.13 * np.sin(x / 190 + z / 340) + 0.08 * np.sin(z / 120 - x / 410))
    return h


def _houses():
    out, n = [], 0
    rng = np.random.default_rng(5)
    for row, z in enumerate((-60, -92)):
        for i in range(9):
            w, d = rng.uniform(9, 13), rng.uniform(8, 11)
            x = -90 + i * 22
            out.append(overture.Feature(shapely.affinity.rotate(shapely.box(x, z, x + w, z + d), 4 * row),
                                        dict(id=f"house-{n}", names=None, height=[6.5, 7.5, 9.0, None][i % 4], num_floors=None, subtype="residential", **{"class": "house"})))
            n += 1
    out.append(overture.Feature(shapely.box(118, -80, 134, -50), dict(id="church", names=dict(primary="Church of the Test"), height=24.0, num_floors=None, subtype="religious", **{"class": "church"})))
    return out


FEATURES = {
    "building": _houses(),
    "segment": [overture.Feature(shapely.LineString([(-400, -74), (0, -74), (110, -74), (420, -40)]), dict(id="s1", names=dict(primary="Quiet Street"), subtype="road", **{"class": "secondary"})),
                overture.Feature(shapely.LineString([(110, -74), (100, 60), (40, 400)]), dict(id="s2", names=None, subtype="road", **{"class": "footway"}))],
    "water": [overture.Feature(LAKE, dict(id="w1", names=dict(primary="Mirror Lake"), subtype="lake", **{"class": "lake"}))],
    "infrastructure": [overture.Feature(shapely.Point(60, -69), dict(id="i1", subtype="street", **{"class": "street_lamp"}))],
    "land_use": [overture.Feature(shapely.box(-130, -45, 100, 60), dict(id="u1", subtype="park", **{"class": "park"}))],
    "land": [], "place": [], "building_part": [],
    "peak": [],
}


def _peaks(frame):
    out = []
    for i, (d, a, up, wide) in enumerate(PEAKS):
        out.append(overture.Feature(shapely.Point(d * math.sin(math.radians(a)), -d * math.cos(math.radians(a))), dict(id=f"p{i}", names=dict(primary=f"Mount {i}"), **{"class": "peak"})))
    return out


def _query(ty, frame, half, idx, classes=None, taller=None):
    if classes and "peak" in classes:
        return _peaks(frame)
    if taller:  # (towers beyond the edge: the valley has none)
        return []
    box = shapely.box(-half, -half, half, half)
    return [f for f in FEATURES[ty] if f.geom.intersects(box) and (taller is None or (f.props.get("height") or 0) > taller)]


@functools.lru_cache(maxsize=8)
def _raster(half, n, cx, cz):
    return elevation(*Grid(half, n, cx, cz).centres()).astype(np.float32)


def _on(grid):
    return _raster(grid.half, grid.n, grid.cx, grid.cz)


def _ground(frame, grid, cc=None, own=None):
    a = _on(grid).copy()
    return dem.Ground(a, np.full(a.shape, 1, np.float32), np.zeros(a.shape, bool), ["copernicus"])


def _leaves(frame, grid):
    top = np.where(_cover(frame, grid) == 10, 12, 0).astype(np.float32)
    return canopy.Canopy(top, (top > 0).astype(np.float32))


def _cover(frame, grid):
    x, z = (q.astype(np.float32) for q in grid.centres())
    k = np.full(x.shape, 30, np.uint8)
    k[(np.hypot(x - 170, z - 190) < 80) | (np.sin(x / 700) * np.cos(z / 900) > 0.45)] = 10
    k[_on(grid) > 1500] = 60
    k[(x + 150) ** 2 + (z - 210) ** 2 < 95**2] = 80
    return k


def _seen(frame, grid, month, year):
    k = _cover(frame, grid)
    rgb = np.array([0.09, 0.13, 0.05], np.float32) * np.ones((*k.shape, 1), np.float32)
    rgb[k == 10] = [0.03, 0.05, 0.025]
    rgb[k == 60] = [0.24, 0.22, 0.20]
    x, z = grid.centres()
    return rgb * (1 + 0.2 * np.sin(x / 31) * np.sin(z / 47))[..., None].astype(np.float32), ["TEST"]


WEATHER = dict(temperature_2m=18.0, relative_humidity_2m=40, cloud_cover=0, cloud_cover_low=0, cloud_cover_mid=0, cloud_cover_high=0, precipitation=0.0, wind_speed_10m=1.0, wind_direction_10m=200)


@contextlib.contextmanager
def patched():
    """The valley where the downloads were."""
    with mock.patch.object(sheets, "scan", lambda *a: None), mock.patch.object(aloft, "picture", lambda *a: None), \
         mock.patch.object(dem, "ground", _ground), mock.patch.object(canopy, "height", _leaves), \
         mock.patch.object(imagery, "worldcover", _cover), mock.patch.object(imagery, "reflectance", _seen), \
         mock.patch.object(overture, "index", lambda *a, **k: dict(release="test")), mock.patch.object(overture, "query", _query), \
         mock.patch.object(aurora, "kp", lambda *a: 2.0), mock.patch.object(gbif, "seen", lambda *a: []), \
         mock.patch.object(weather, "at", lambda *a: (dict(WEATHER), weather.CREDIT)), mock.patch.object(build, "locate_names", lambda fr: dict(locality="Testdorf", region="Valley", country="Nowhere", cc="CH", neighborhood="Upper End")):
        yield


def world(look: float | None = 10.0):
    quiet = lambda *_: None
    with patched():
        return build.build(build.gather(LAT, LON, WHEN, look, log=quiet), log=quiet)


# ------------------------------------------------------------------------------------------------ a photo of it

def shot(w, width=1200, height=800, vfov=50.0, x=2.5, z=-1.8, yaw=14.0, pitch=6.0, roll=0.8, eye=1.62) -> camera.Camera:
    return camera.Camera(width, height, x, float(w.height(x, z)[0]) + eye, z, yaw, pitch, roll, height / 2 / math.tan(math.radians(vfov) / 2))


def trace(w, cam: camera.Camera, px=None, what="top"):
    """What each pixel sees: world points (NaN for sky) and distances, found by marching the same heights the bundle carries."""
    if px is None:
        u, v = np.meshgrid(np.arange(cam.width) + 0.5, np.arange(cam.height) + 0.5)
        px = np.column_stack([u.ravel(), v.ravel()])
    d = cam.rays(px)
    az, el = np.degrees(np.arctan2(d[:, 0], -d[:, 2])), np.degrees(np.arcsin(d[:, 1]))
    rel = (az - cam.yaw + 180) % 360 - 180
    step = 0.02
    f = sight.fan(w, cam.position, cam.yaw + rel.min() - 0.1, cam.yaw + rel.max() + 0.1, step, far=60000, what=what)
    i = np.clip(np.rint((rel - (f.az[0] - cam.yaw)) / step).astype(int), 0, len(f.az) - 1)
    run = np.maximum.accumulate(f.elev, 1)
    j = np.empty(len(px), int)
    order = np.argsort(i, kind="stable")
    cut = np.searchsorted(i[order], np.arange(len(f.az) + 1))
    for a in range(len(f.az)):
        q = order[cut[a]:cut[a + 1]]
        j[q] = np.searchsorted(run[a], el[q])
    sky = j >= len(f.d)
    j = np.minimum(j, len(f.d) - 1)
    # where between two samples the ray meets the ground
    e1, e0 = f.elev[i, j], f.elev[i, np.maximum(j - 1, 0)]
    t = np.where((j > 0) & (e1 > e0), np.clip((el - e0) / np.maximum(e1 - e0, 1e-9), 0, 1), 1)
    dist = f.d[np.maximum(j - 1, 0)] * (1 - t) + f.d[j] * t
    a, e = np.radians(az), np.radians(el)
    P = np.column_stack([cam.x + np.sin(a) * dist, cam.y + np.tan(e) * dist, cam.z - np.cos(a) * dist])
    P[sky] = np.nan
    return P, np.where(sky, np.inf, dist)


def photograph(w, cam: camera.Camera, noise: float = 3.0) -> np.ndarray:
    """A plain but honest picture: measured colours, sunlight on slopes, haze, a sky that pales toward the ground."""
    P, dist = trace(w, cam)
    sky = ~np.isfinite(dist)
    out = np.empty((len(P), 3))
    up = np.clip(cam.rays(np.column_stack([np.tile(np.arange(cam.width) + 0.5, int(cam.height)), np.repeat(np.arange(cam.height) + 0.5, int(cam.width))]))[:, 1], 0, 1)[:, None]
    air = np.array([0.60, 0.72, 0.86])
    out[:] = air * (1 - up) ** 2 + np.array([0.16, 0.32, 0.66]) * (1 - (1 - up) ** 2)
    x, z = P[~sky, 0], P[~sky, 2]
    c = np.zeros((len(x), 3))
    left = np.ones(len(x), bool)
    for r, g in enumerate(w.grids):
        m = left & g.contains(x, z, g.cell)
        q = w.data["colours"][r]
        gg = Grid(g.half, len(q), g.cx, g.cz)
        for b in range(3):
            c[m, b] = gg.sample(q[..., b], x[m], z[m])
        left &= ~m
    e = np.maximum(dist[~sky] * 0.004, 0.6)
    nx = -(w.height(x + e, z, "top") - w.height(x - e, z, "top")) / (2 * e)
    nz = -(w.height(x, z + e, "top") - w.height(x, z - e, "top")) / (2 * e)
    n = 1 / np.sqrt(1 + nx**2 + nz**2)
    s = np.array([-0.45, 0.62, 0.64])
    lit = np.clip((nx * s[0] + s[1] + nz * s[2]) * n, 0, 1)
    over = w.height(x, z, "top") - w.height(x, z)
    c = np.where((over > 1.2)[:, None], np.where((np.hypot(x - 20, z + 74) < 130)[:, None], [0.42, 0.30, 0.22], [0.03, 0.055, 0.02]), c)
    c = c * (0.55 + 2.1 * lit)[:, None]
    h = 1 - np.exp(-dist[~sky] / 26000)[:, None]
    out[~sky] = c * (1 - h) + air * h
    im = np.where(out <= 0.0031308, out * 12.92, 1.055 * np.maximum(out, 1e-9) ** (1 / 2.4) - 0.055).reshape(int(cam.height), int(cam.width), 3)
    im = im * 255 + np.random.default_rng(1).normal(0, noise, im.shape)
    return np.clip(im, 0, 255).astype(np.uint8)


def put_photos(out: Path, photos: list[dict]):
    import json
    f = Path(out) / "world.json"
    doc = json.loads(f.read_text())
    doc["photos"] = photos
    f.write_text(json.dumps(doc, default=float))
