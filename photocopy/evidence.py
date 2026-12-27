"""What was measured or seen at one spot, gathered for a draft: `python -m photocopy.evidence --at LAT,LON --out FILE.json`.

A draft (viewer/src/draft) guesses what the map leaves out. This asks everybody who has looked first, and writes one small file of facts
that the draft reads before it guesses. Each fact says where it is from, and a better source wins over a worse one:

    a house's height and roof    laser survey  >  the map's own words  >  heights from space  >  the region's habit
    where trees stand, how tall  laser survey  >  the world's canopy map  >  the satellite's green (and none where a newer picture shows bare paving)
    the color of a roof          picture from the air  >  the region's habit
    the color of a wall          photos of that wall  >  the map's own words  >  the town's photos  >  the region's habit
    what a wall is made of       the map's own words  >  photos of that wall  >  what its street has more of than the region  >  the region's habit

What has no source is left out of the file, and the draft goes on as it did before."""

from __future__ import annotations

import argparse
import json
import math
import multiprocessing
import os
import time
from concurrent.futures import ProcessPoolExecutor, ThreadPoolExecutor

import numpy as np
import rasterio.features  # (all of it now: two threads that both begin to load it wait for each other)
import rasterio.transform
import rasterio.vrt
import rasterio.warp
import shapely

from . import nd as ndimage
from . import looks, net, passersby, roofs, surface, trees
from .geo import Frame
from .raster import Grid
from .sources import aloft, canopy, imagery, lidar, overture, sheets

KINDS = {roofs.SHED: "skillion", roofs.GABLE: "gabled", roofs.HIP: "hipped", roofs.MANSARD: "mansard"}
NEAR, WIDE = 512, 1536  # metres out for a laser, and for the canopy map


def _scan(frame: Frame, cc: str, grid: Grid) -> tuple[str, lidar.Rasters] | None:
    """The near square as a laser saw it."""
    if cc == "US":
        for s in lidar.surveys(frame)[:3]:
            try:
                return s.name, lidar.rasterise(lidar.fetch(s, frame, grid.half, .7), grid)
            except net.Unavailable:
                continue
        return None
    got = sheets.scan(frame, [grid], cc) if cc in sheets.NAME else None
    return (sheets.NAME[got[0]], got[1][0]) if got and got[1][0] is not None else None


def _roof(poly, scan: lidar.Rasters, grid: Grid) -> dict | None:
    """One house's height over its ground, how much of that is roof, and which kind."""
    x0, z0, x1, z1 = poly.bounds
    c0, r0 = (max(0, int((v + grid.half) / grid.cell)) for v in (x0, z0))
    c1, r1 = (min(grid.n, int((v + grid.half) / grid.cell) + 2) for v in (x1, z1))
    if c1 - c0 < 3 or r1 - r0 < 3:
        return None
    X, Z = grid.centres()
    X, Z = X[r0:r1, c0:c1], Z[r0:r1, c0:c1]
    within = shapely.contains_xy(poly.buffer(-.4), X, Z)
    if within.sum() < 12:
        return None
    top, veg = scan.surface[r0:r1, c0:c1], scan.veg[r0:r1, c0:c1]
    floor = float(np.percentile(scan.ground[r0:r1, c0:c1][within], 20))
    h = top - floor
    bare = within & (veg < .5)  # (not the maple that hangs over it)
    share = bare.sum() / within.sum()
    if bare.sum() < 10 or share < .3 or np.median(h[bare]) < 1.9:  # under trees, or no longer there
        return None
    blocks = [b for b in roofs.measured(poly, X[bare], Z[bare], top[bare], grid.cell, floor) if not b.extra]
    if not blocks:
        return None
    a = np.array([b.poly.area for b in blocks])
    flat = a[[b.kind == roofs.FLAT for b in blocks]].sum() / a.sum()
    if flat > .6:
        high = float(np.percentile(h[bare], 60))
        return dict(h=round(high, 2), roof="flat", sure=round(float(min(1, share * 1.1)), 2))
    by: dict[int, float] = {}
    for b, q in zip(blocks, a):
        if b.kind != roofs.FLAT:
            by[b.kind] = by.get(b.kind, 0) + q
    kind = max(by, key=by.get)
    main = max((b for b in blocks if b.kind == kind), key=lambda b: b.poly.area)
    ring = np.asarray(main.poly.exterior.coords)
    eave = float(np.percentile(main.top(ring[:, 0], ring[:, 1]), 20)) - floor
    ridge = float(np.percentile(h[bare & shapely.contains_xy(main.poly, X, Z)], 97)) if (bare & shapely.contains_xy(main.poly, X, Z)).any() else eave
    if not (1.8 < eave < ridge + .1):
        eave = max(2.2, min(eave, ridge - .5))
    ln = roofs.principal(main.poly)[0]
    sl = max(main.planes, key=lambda p: math.hypot(p[0], p[1]))
    down = abs(math.cos(math.atan2(sl[1], sl[0]) - ln)) if math.hypot(*sl[:2]) > .05 else 0  # 1: it falls along the long side, so its ridge runs across
    return dict(h=round(ridge, 2), roof=KINDS[kind], rise=round(max(.3, ridge - eave), 2), across=bool(down > .7), sure=round(float(min(1, share * 1.1)), 2))


_held = None


def _one(p) -> dict | None:
    return _roof(p, *_held)


PLANET = "https://planetarycomputer.microsoft.com/api"


def _naip(frame: Frame, g: Grid) -> np.ndarray | None:
    """The newest flight over the spot, read straight from its file: seconds, where the National Map's own server takes minutes or gives up."""
    import json
    from urllib.request import Request, urlopen

    import rasterio
    from rasterio.enums import Resampling
    from rasterio.transform import Affine
    from rasterio.vrt import WarpedVRT
    from rasterio.warp import transform
    lat, lon = (float(v) for v in frame.latlon(0.0, 0.0))
    ask = {"collections": ["naip"], "intersects": {"type": "Point", "coordinates": [lon, lat]}, "limit": 1, "sortby": [{"field": "datetime", "direction": "desc"}]}
    with urlopen(Request(f"{PLANET}/stac/v1/search", json.dumps(ask).encode(), {"content-type": "application/json"}), timeout=30) as r:
        found = json.load(r)["features"]
    if not found:
        return None
    pass_ = net.get_json(f"{PLANET}/sas/v1/token/naip", cache=False)["token"]
    x, z = np.array([-g.half, g.half, -g.half]), np.array([-g.half, -g.half, g.half])
    with rasterio.Env(GDAL_DISABLE_READDIR_ON_OPEN="EMPTY_DIR", GDAL_HTTP_TIMEOUT=30), rasterio.open(f"/vsicurl/{found[0]['assets']['image']['href']}?{pass_}") as f:
        la, lo = frame.latlon(x, z)
        px, py = transform("EPSG:4326", f.crs, np.atleast_1d(lo), np.atleast_1d(la))
        to = Affine((px[1] - px[0]) / g.n, (px[2] - px[0]) / g.n, px[0], (py[1] - py[0]) / g.n, (py[2] - py[0]) / g.n, py[0])
        with WarpedVRT(f, crs=f.crs, transform=to, width=g.n, height=g.n, resampling=Resampling.bilinear) as v:
            return v.read([1, 2, 3]).transpose(1, 2, 0)


def _clear(a: np.ndarray) -> np.ndarray:
    """A picture from the air without the air: the haze (what its darkest shadows still show) taken off each color, and its whitest roofs set to white paint."""
    v = (a[::3, ::3].reshape(-1, 3).astype(np.float32) / 255) ** 2.2
    lo, hi = np.percentile(v, 0.3, 0), np.percentile(v, 99.7, 0)
    return np.clip(((a.astype(np.float32) / 255) ** 2.2 - lo) / np.maximum(hi - lo, 0.05) * 0.8, 0, 1) ** (1 / 2.2)


def _air(frame: Frame, cc: str, half: float) -> tuple[str, np.ndarray, Grid] | None:
    """The near square in color, 0 to 1 as a screen shows it, some 60 cm a point or finer."""
    g = Grid(half, int(half * 4))
    try:
        if cc in aloft.NAME and (a := aloft.picture(cc, frame, g)) is not None:
            return aloft.NAME[cc], a, g
        if cc == "US" and (a := _naip(frame, g)) is not None:
            return "USDA NAIP aerial imagery (public domain)", a, g
    except (net.Unavailable, OSError) as e:
        print("no picture from the air:", e)
    return None


def gather(lat: float, lon: float, cc: str) -> dict:
    frame, took, t0 = Frame(lat, lon), {}, time.time()
    grid, mark = Grid(NEAR, 1536), lambda w: took.__setitem__(w, round(time.time() - t0, 1))
    with ThreadPoolExecutor(4) as pool:
        def timed(name, f, *a):
            def run():
                try:
                    return f(*a)
                except Exception as e:  # noqa: BLE001 - one source that fails costs that source alone
                    print(f"{name}: {type(e).__name__} {e}")
                    return None
                finally:
                    mark(name)
            return pool.submit(run)
        houses = timed("map", lambda: overture.query("building", frame, NEAR, overture.index()))
        scan = timed("laser", _scan, frame, cc, grid)
        wide = Grid(WIDE, int(WIDE * 2 / 1.5))
        leaves = timed("canopy", canopy.height, frame, wide)
        air = timed("air", _air, frame, cc, NEAR)
        houses, scan, leaves, air = houses.result() or [], scan.result(), leaves.result(), air.result()
    out: dict = {"at": [lat, lon], "sources": {}, "houses": {}}
    shapes = [(f.props["id"], max(roofs._parts(f.geom.buffer(0)), key=lambda q: q.area, default=None), f) for f in houses if f.geom.geom_type in ("Polygon", "MultiPolygon")]
    shapes = [s for s in shapes if s[1] is not None and s[1].area > 12]
    built = surface.rasterize([(p.buffer(1), 1) for _, p, _ in shapes], grid) > 0 if shapes else np.zeros((grid.n, grid.n), bool)
    if scan:
        name, S = scan
        out["sources"]["laser"] = name
        whole = [(id_, p) for id_, p, _ in shapes if p.within(shapely.box(-NEAR, -NEAR, NEAR, NEAR))]
        global _held
        _held = S, grid  # (the others are begun with it in hand: it is too big to be sent)
        with ProcessPoolExecutor(os.cpu_count(), multiprocessing.get_context("fork")) as many:
            for (id_, _), r in zip(whole, many.map(_one, [p for _, p in whole], chunksize=16)):
                if r:
                    out["houses"].setdefault(id_, {}).update(r)
        mark("roofs")
    if scan or shapes:
        if scan:
            high = {i: f["h"] - f.get("rise", 0) for i, f in out["houses"].items()}
            top, floor = S.surface, S.ground
        else:  # (the map's word for how high they are, and the canopy map's trees: a photo whose sky agrees with that is as well placed, though few do)
            high = {i: float(f.props.get("height") or 3.1 * (f.props.get("num_floors") or 3) + 2) for i, _, f in shapes}
            top, floor = surface.rasterize([(p, high[i]) for i, p, _ in shapes], grid, np.float32), np.zeros((grid.n, grid.n), np.float32)
            if (woods := canopy.height(frame, grid)) is not None:
                top = np.where(built, top, np.nan_to_num(woods.top))
        said, by = passersby.told(frame, [(i, p, high[i]) for i, p, _ in shapes if i in high], top, floor, grid, 5 if scan else 4)
        if said:
            out["sources"]["photos"] = passersby.CREDIT
            out["photos"] = by
        for i, v in said.items():
            c = np.clip(v["wall"], 0, 1) ** (1 / 2.2) * 255
            out["houses"].setdefault(i, {}).update(wall="#%02x%02x%02x" % tuple(int(q) for q in c), photos=v["photos"])
        mark("walls")
        try:
            seen = looks.told(frame, [(i, p, high.get(i) or 8.) for i, p, _ in shapes])
        except net.Unavailable as e:
            print(f"looks: {e}")
            seen = {}
        if seen:
            out["looks"], out["sources"]["looks"] = seen, looks.CREDIT
        mark("looks")
    if air:
        name, a, g = air
        out["sources"]["air"] = name
        a = np.asarray(a)
        a = (_clear(a if a.dtype == np.uint8 else (a * 255).astype(np.uint8)) * 255).astype(np.uint8)
        tag = surface.rasterize([(p.buffer(-1.2), i + 1) for i, (_, p, _) in enumerate(shapes) if not p.buffer(-1.2).is_empty], g, np.int32)
        at = np.flatnonzero(tag)
        who, px = tag.ravel()[at] - 1, a.reshape(-1, 3)[at]
        lum = px.astype(np.int32).sum(1)
        for i in np.unique(who):
            k = who == i
            if k.sum() < 40:
                continue
            q, l = px[k], lum[k]
            q = q[l >= np.percentile(l, 40)]  # (the side in the sun)
            c = np.median(q, 0)
            if c[1] > 1.06 * max(c[0], c[2]):  # leaves over it
                continue
            out["houses"].setdefault(shapes[i][0], {})["top"] = "#%02x%02x%02x" % tuple(int(v) for v in c)
        mark("tops")
    # ---- trees
    T = []
    if scan:
        S = scan[1]
        h = S.surface - S.ground
        T.append(trees.from_canopy(grid, h, (S.veg > .25) & ~built & (h > 2.6)))
    if leaves is not None and leaves.top.max() > 0:
        out["sources"]["canopy"] = canopy.CREDIT[0]
        far = surface.rasterize([(p, 1) for _, p, _ in shapes], wide) > 0 if shapes else np.zeros((wide.n, wide.n), bool)
        t = trees.from_canopy(wide, leaves.top, ~far & (leaves.top > 2.6), 3)
        T.append(t[np.maximum(abs(t[:, 0]), abs(t[:, 1])) >= NEAR] if scan else t)
    if T:
        T = np.concatenate(T)
        if air:  # (a street's old trees are felled and its laser survey is years old: where the picture shows bright bare paving, none stands now)
            shown = ndimage.gaussian_filter(a.astype(np.float32).mean(-1), 2) / 255, ndimage.gaussian_filter((2. * a[..., 1] - a[..., 0] - a[..., 2]) / np.maximum(a.sum(-1, dtype=np.float32), 1), 2)
            light, green = (g.sample(v, T[:, 0], T[:, 1]) for v in shown)
            felled = (np.abs(T[:, :2]).max(1) < NEAR) & (light > .58) & (green < .012)
            out["felled"] = int(felled.sum())
            T = T[~felled]
        out["trees"] = [[round(float(v), 1) for v in t] for t in T]
        out["covers"] = WIDE if leaves is not None else NEAR
    mark("all")
    out["took"] = took
    return out


def main() -> None:
    p = argparse.ArgumentParser(description=__doc__.split("\n")[0])
    p.add_argument("--at", required=True)
    p.add_argument("--cc", required=True)
    p.add_argument("--out", required=True)
    a = p.parse_args()
    got = gather(*map(float, a.at.split(",")), a.cc)
    with open(a.out, "w") as f:
        json.dump(got, f, separators=(",", ":"))
    H = got["houses"].values()
    print(json.dumps(got["took"]), got["sources"], f"{len(H)} houses, {sum('h' in h for h in H)} measured, {len(got.get('trees', []))} trees")


if __name__ == "__main__":
    main()
