"""Build a world: gather the open data round a spot and write the bundle the viewer reads."""

from __future__ import annotations

import gzip
import hashlib
import json
import math
import time
from dataclasses import dataclass, field
from datetime import datetime, timezone
from pathlib import Path

import numpy as np
import shapely
from scipy import ndimage

from . import __version__, cliffs, coast, geo, net, plants, relief, surface, trees, views, water
from . import buildings as B
from .raster import Grid, fill
from .sources import aurora, canopy, dem, imagery, lidar, overture, weather

BUNDLE = 1


@dataclass
class World:
    """Everything known about a place while it is being built. The solver reads the same object the bundle is cut from."""
    frame: geo.Frame
    when: datetime
    look: float | None  # compass bearing of interest
    grids: list[Grid] = field(default_factory=list)
    ground: list[np.ndarray] = field(default_factory=list)  # metres above the origin
    top: list[np.ndarray] = field(default_factory=list)  # with buildings and trees
    origin_elevation: float = 0.0
    receipt: list[dict] = field(default_factory=list)
    credits: dict[str, tuple] = field(default_factory=dict)
    place: dict = field(default_factory=dict)
    data: dict = field(default_factory=dict)

    def note(self, part: str, how: str, source: str, detail: str = ""):
        """how: surveyed (measured there), mapped (someone drew it), inferred (worked out), invented (made up to fill in)."""
        self.receipt.append(dict(part=part, how=how, source=source, detail=detail))

    def height(self, x, z, what="ground"):
        """Ground (or top) at world points, from the finest ring that holds them."""
        x, z = np.atleast_1d(np.asarray(x, float)), np.atleast_1d(np.asarray(z, float))
        out = np.full(x.shape, np.nan)
        for g, a in zip(self.grids, getattr(self, what)):
            m = np.isnan(out) & g.contains(x, z, g.cell)
            if m.any():
                out[m] = g.sample(a, x[m], z[m])
        return np.nan_to_num(out)


class Log:
    def __init__(self):
        self.t0 = self.t = time.time()

    def __call__(self, msg: str):
        now = time.time()
        print(f"[{now - self.t0:5.0f}s] {msg}", flush=True)
        self.t = now


def locate_names(frame: geo.Frame) -> dict:
    """Which country, region and town this is, smallest last."""
    import pyarrow.compute as pc
    import pyarrow.dataset as ds
    idx = overture.index()
    la, lo = frame.lat, frame.lon
    cache = net.CACHE / "names" / f"{la:.4f}_{lo:.4f}.json"
    if cache.is_file():
        return json.loads(cache.read_text())
    d = ds.dataset(f"{overture.BUCKET}/release/{idx['release']}/theme=divisions/type=division_area", filesystem=overture._fs(), format="parquet")
    f = (pc.field("bbox", "xmin") <= lo) & (pc.field("bbox", "xmax") >= lo) & (pc.field("bbox", "ymin") <= la) & (pc.field("bbox", "ymax") >= la)
    t = d.to_table(columns=["names", "subtype", "country", "region", "geometry"], filter=f)
    pt, out = shapely.Point(lo, la), {}
    for r in t.to_pylist():
        if shapely.from_wkb(r["geometry"]).contains(pt):
            nm = (r["names"].get("common") or {})
            nm = dict(nm).get("en") if nm else None
            out[r["subtype"]] = nm or r["names"]["primary"]
            out["cc"] = r["country"] or out.get("cc")
            out["rc"] = r["region"] or out.get("rc")
    cache.parent.mkdir(parents=True, exist_ok=True)
    cache.write_text(json.dumps(out))
    return out


def _peaks(w: World, feats) -> list[dict]:
    """Named summits, moved onto the terrain's own highest point nearby."""
    out = []
    t = np.linspace(-1, 1, 21)
    for f in feats:
        if not f.name or f.geom.geom_type != "Point":
            continue
        x, z = f.geom.x, f.geom.y
        r = float(np.clip(math.hypot(x, z) * 0.012, 15, 160))
        gx, gz = np.meshgrid(x + t * r, z + t * r)
        y = w.height(gx.ravel(), gz.ravel())
        i = int(y.argmax())
        out.append(dict(name=f.name, x=float(gx.ravel()[i]), y=float(y[i]), z=float(gz.ravel()[i]), elevation=f.props.get("elevation")))
    return out


def gather(lat: float, lon: float, when: datetime, look: float | None = None, near: float = 512, mid: float = 4096, far: float = 32768, log=None,
           use_lidar: bool = True) -> World:
    log = log or Log()
    fr = geo.Frame(lat, lon)
    w = World(fr, when, look)
    try:
        w.place = locate_names(fr)
    except Exception as e:  # a world without a name is still a world
        log(f"no place name ({e})")
    log("place: " + ", ".join(str(w.place[k]) for k in ("neighborhood", "locality", "region", "country") if k in w.place))

    # The near ring leans toward what the photo looks at, so detail is spent in front of the lens.
    cx = cz = 0.0
    if look is not None:
        lean = near * 0.5
        cx, cz = lean * math.sin(math.radians(look)), -lean * math.cos(math.radians(look))
    w.grids = [Grid(near, 1024, cx, cz), Grid(mid, 1024), Grid(far, 2048), Grid(far * 4, 1024)]

    # --- bare ground
    cc = w.place.get("cc")
    # cliffs are cut from a finer sheet than the middle ring's, laid mostly ahead of the lens
    lean = 0 if look is None else mid * .34
    step = mid / 512
    wide = Grid(mid / 2, 2048, *(0. if look is None else round(q * lean / step) * step for q in (math.sin(math.radians(look or 0)), -math.cos(math.radians(look or 0)))))
    far_off = relief.ahead(mid, look)

    def seen(fn, g):
        try:
            return fn(fr, g)
        except net.Unavailable:
            return None
    jobs = [(lambda g=g: dem.ground(fr, g, cc)) for g in w.grids] + [(lambda g=g: seen(imagery.worldcover, g)) for g in w.grids] + \
           [(lambda g=g: seen(canopy.height, g)) for g in w.grids[:3]] + [lambda: dem.ground(fr, wide, cc), lambda: dem.ground(fr, far_off, cc)]
    got = net.many(lambda j: j(), jobs, len(jobs))
    dems, covers, leaves, sheet, hills = got[:4], got[4:8], got[8:11], got[11], got[12]
    if any(c is not None for c in covers):
        w.credits["worldcover"] = imagery.CREDIT["worldcover"]
    for c, k in zip(leaves, covers):  # surf and bright sand can look like leaves
        if c is not None and k is not None:
            wet = ndimage.binary_dilation(k == 80, iterations=2)
            c.top[wet], c.cover[wet] = 0, 0
    if leaves[0] is not None:
        w.credits["canopy"] = canopy.CREDIT
        w.note("height of trees and scrub", "surveyed", canopy.CREDIT[0], "1 m, from satellite pictures")
    w.data["canopy"], w.data["native"] = leaves, [d.native for d in dems]
    for ring, g, d in zip(("near", "middle", "far", "horizon"), w.grids, dems):
        for u in d.used:
            w.credits[u] = dem.CREDIT[u]
        own = float(np.median(d.native))
        w.note(f"{ring} terrain", "surveyed", ", ".join(dem.CREDIT[u][0] for u in d.used), f"{g.cell:.0f} m samples out to {g.half / 1000:.3g} km" + (f", from a survey with a point every {own:g} m" if g.cell < 16 else ""))
    if "mapterhorn" in dems[0].used:
        for i, c in enumerate(dem.mapterhorn.credits(cc, float(np.median(dems[0].native)))):
            w.credits[f"survey{i}"] = c
    G = [dem.bare(d, g, None if r > 2 or leaves[r] is None else leaves[r].top, covers[r]) for r, (g, d) in enumerate(zip(w.grids, dems))]
    under = w.grids[1].window(wide)
    G.append(dem.bare(sheet, wide, *(None if a is None else a[under].repeat(4, 0).repeat(4, 1) for a in (leaves[1] and leaves[1].top, covers[1]))))
    log(f"terrain {G[1].min():.0f} to {G[1].max():.0f} m")

    # --- LiDAR
    scans: list[lidar.Rasters | None] = [None, None]
    survey = None
    if use_lidar and dem.in_us(lat, lon):
        try:
            for survey in lidar.surveys(fr)[:3]:
                try:
                    from concurrent.futures import ThreadPoolExecutor
                    with ThreadPoolExecutor(2) as ex:
                        a = ex.submit(lidar.fetch, survey, fr, near, 0.6, cx, cz)
                        b = ex.submit(lidar.fetch, survey, fr, mid, 4.5, 0, 0, 14_000_000)
                        P, Q = a.result(), b.result()
                except net.Unavailable:
                    continue
                if len(P) < 0.4 * (2 * near) ** 2:
                    continue
                scans = [lidar.rasterise(P, w.grids[0]), lidar.rasterise(Q, w.grids[1])]
                break
        except net.Unavailable as e:
            log(f"no LiDAR ({e})")
    if scans[0] is not None:
        w.credits["lidar"] = lidar.CREDIT
        w.note("near terrain, roofs and trees", "surveyed", f"USGS LiDAR {survey.name}", f"{len(P):,} laser returns within {near:.0f} m, flown about {survey.year}")
        for r, (g, s) in enumerate(zip(w.grids, scans)):
            # follow the scan where it measured, and settle its datum against the DEM
            off = np.median((s.ground - G[r])[s.measured]) if s.measured.any() else 0
            m = ndimage.gaussian_filter(s.measured.astype(np.float32), 4) if r else np.ones_like(G[r])
            G[r] = (G[r] + off if r == 0 else G[r]) * (1 - m) + s.ground * m
        log(f"LiDAR {survey.name}: {len(P):,} points near, {len(Q):,} middle")

    # seat each ring's rim on the next ring out, so there is no step between them
    for r in reversed(range(len(w.grids) - 1)):
        g, o = w.grids[r], w.grids[r + 1]
        x, z = g.centres()
        outer = o.sample(G[r + 1], x, z)
        e = np.maximum(np.abs(x - g.cx), np.abs(z - g.cz)) / g.half
        t = np.clip((e - 0.82) / 0.16, 0, 1)
        t = t * t * (3 - 2 * t)
        G[r] = G[r] * (1 - t) + outer * t
    # the middle ring says what the finer sheet does, where that lies on it
    if scans[1] is None:
        x, z = (a[under] for a in w.grids[1].centres())
        t = np.clip((1 - np.maximum(np.abs(x - wide.cx), np.abs(z - wide.cz)) / wide.half) / .08, 0, 1)
        G[1][under] = G[1][under] * (1 - t) + G[4].reshape(wide.n // 4, 4, wide.n // 4, 4).mean((1, 3), dtype=np.float32) * t
    e0 = float(w.grids[0].sample(G[0], 0.0, 0.0))
    w.origin_elevation = e0
    curve = []
    for g in w.grids:
        x, z = g.centres()
        curve.append(geo.drop(x * x + z * z))
    w.ground = [(a - e0 - c).astype(np.float32) for a, c in zip(G, curve)]
    x, z = wide.centres()
    w.data["sheet"] = dict(grid=wide, ground=(G[4] - e0 - geo.drop(x * x + z * z)).astype(np.float32), native=sheet.native)
    w.data["ahead"] = relief.seat(far_off, hills, None, e0)

    # --- the map
    try:
        idx = overture.index()
        near_types = ["building", "building_part", "infrastructure", "land", "land_use", "water", "place", "segment"]
        far_types = ["building", "water", "land_use", "segment"]
        reach = max(near + math.hypot(cx, cz), near)
        jobs = [("near", t, reach) for t in near_types] + [("mid", t, mid) for t in far_types]
        got = net.many(lambda j: overture.query(j[1], fr, j[2], idx), jobs, 6)
        w.data["near"] = {j[1]: g for j, g in zip(jobs, got) if j[0] == "near"}
        w.data["mid"] = {j[1]: g for j, g in zip(jobs, got) if j[0] == "mid"}
        w.credits["overture"] = overture.CREDIT
        w.data["peaks"] = _peaks(w, overture.query("land", fr, far, idx, ("peak", "volcano")))
        log(f"map: {len(w.data['near']['building'])} buildings near, {len(w.data['mid']['building'])} within {mid / 1000:.0f} km, {len(w.data['near']['segment'])} road pieces")
    except (net.Unavailable, OSError) as e:
        w.data["near"], w.data["mid"] = {}, {}
        log(f"no map ({e})")

    # --- colour from above
    sats = []
    try:
        res = net.many(lambda g: imagery.reflectance(fr, g, when.month, min(when.year, datetime.now().year)), [*w.grids[:3], far_off], 4)
        w.data["ahead"]["sat"] = None if res[3] is None else res[3][0]
        sats = [None if q is None else q[0] for q in res[:3]]
        # what lies past the far ring is seen through so much air that each kind of land can wear its average colour
        far_c, far_s, c = covers[2], sats[2], covers[3]
        out = None
        if far_c is not None and far_s is not None and c is not None:
            out = np.tile(far_s.reshape(-1, 3).mean(0), (*c.shape, 1)).astype(np.float32)
            for v in np.unique(c):
                m = far_c == v
                if m.sum() > 200:
                    out[c == v] = far_s[m].mean(0)
        sats.append(out)
        used = sorted({u for q in res if q for u in q[1]})
        if used:
            w.credits["sentinel2"] = imagery.CREDIT["sentinel2"]
            w.note("ground colour", "surveyed", "Sentinel-2", "10 m, scenes " + ", ".join(used[:3]))
        log("satellite colour: " + ", ".join(used[:4]))
    except net.Unavailable as e:
        sats = [None] * len(w.grids)
        log(f"no satellite colour ({e})")
    aerial = None
    if dem.in_us(lat, lon):
        try:
            aerial = imagery.naip(fr, Grid(near, 2048, cx, cz))
            if aerial is not None:
                w.credits["naip"] = imagery.CREDIT["naip"]
                w.note("near ground detail", "surveyed", "NAIP aerial imagery", "0.6 m")
        except net.Unavailable:
            pass
    w.data.update(scans=scans, covers=covers, sats=sats, aerial=aerial, lidar_year=survey.year if scans[0] is not None else None)

    try:
        w.data["weather"] = weather.at(lat, lon, when)
        w.credits["weather"] = weather.CREDIT
        w.note("sky and wind", "surveyed", "Open-Meteo reanalysis", "the hour of the photo")
    except net.Unavailable as e:
        w.data["weather"] = None
        w.note("sky and wind", "invented", "", "fair weather assumed: " + str(e))
    if aurora.latitude(lat, lon) > 45:  # nearer the equator it is hardly ever seen
        try:
            w.data["kp"] = aurora.kp(when)
            w.credits["kp"] = aurora.CREDIT
            w.note("aurora", "inferred", "Kp index, GFZ Potsdam", f"Kp {w.data['kp']:.1f} says where it can be seen on a dark night; its folds are made up")
        except net.Unavailable as e:
            w.note("aurora", "invented", "", "on a dark night, what a quiet one brings at this latitude: " + str(e))
    return w


# ---------------------------------------------------------------------------------------------------------------------

def _classes(w: World):
    fine = Grid(w.grids[0].half, 2048, w.grids[0].cx, w.grids[0].cz)
    w.data["fine"] = fine
    K, C = [], []
    for r, g in enumerate(w.grids):
        grid = fine if r == 0 else g
        cov = w.data["covers"][r]
        sat = w.data["sats"][r]
        ground = w.ground[r]
        if r == 0:
            cov = None if cov is None else np.kron(cov, np.ones((2, 2), np.uint8))
            sat = None if sat is None else ndimage.zoom(sat, (2, 2, 1), order=1, grid_mode=True, mode="nearest")
        gy, gx = np.gradient(ndimage.gaussian_filter(ground, 0.7), g.cell)
        slope = np.hypot(gx, gy)
        if r == 0:
            slope = np.kron(slope, np.ones((2, 2), np.float32))
        over = w.data["near"] if r == 0 else (w.data["mid"] if r == 1 else {})
        k = surface.classify(grid, cov, slope, over, sat)
        sand = w.data.get("sand", {}).get(r)
        if sand is not None:
            k[np.kron(sand, np.ones((2, 2), bool)) if r == 0 else sand] = surface.SAND
        face = w.data.get("cliff", {}).get(r)
        if face is not None:
            k[np.kron(face, np.ones((2, 2), bool)) if r == 0 else face] = surface.ROCK
        wet = w.data.get("wet", {}).get(r)
        if wet is not None:
            k[np.kron(wet, np.ones((2, 2), bool)) if r == 0 else wet] = surface.BED
        if sat is not None:  # snow lies where the satellite saw it in the photo's month
            s = sat
            snow = (s.min(-1) > 0.30) & (np.ptp(s, axis=-1) < 0.08) & (ground.repeat(2, 0).repeat(2, 1) if r == 0 else ground).__gt__(-1e9)
            if cov is not None:
                snow &= ~np.isin(cov, (50,))
            snow = ndimage.binary_opening(snow, iterations=2) if r else snow
            # beaches and salt are as bright; snow needs a month cold enough for it at that height
            snow &= surface.freezing(w.frame.lat, w.when.month, ground.repeat(2, 0).repeat(2, 1) + w.origin_elevation if r == 0 else ground + w.origin_elevation)
            k[snow & (k != surface.ASPHALT)] = surface.SNOW
            sat = surface.relight(sat, k, np.kron(ground, np.ones((2, 2), np.float32)) if r == 0 else ground, grid.cell)
        det = None
        scan = w.data["scans"][r] if r < 2 else None
        if r == 0 and scan is not None:
            det = ndimage.zoom(scan.intensity, 2, order=1, grid_mode=True, mode="nearest")
        k = water.banks(w, r, k)
        c = water.damp(w, r, k, surface.colour(grid, k, sat, det, w.data["aerial"] if r == 0 else None))
        K.append(k)
        C.append(c)
    w.data["classes"], w.data["colours"] = K, C
    w.note("ground materials", "inferred", "Overture land use, WorldCover, slope", "texture close up is invented; its colour is measured")


def _buildings(w: World, log):
    rng_place = w.place
    pal = B.palette(rng_place.get("cc"), rng_place.get("rc"), w.origin_elevation)
    old = True
    jobs = []
    g0, g1 = w.grids[0], w.grids[1]
    scans = w.data["scans"]
    parts = {}
    for p in w.data["near"].get("building_part", []):
        parts.setdefault(p.props.get("building_id"), []).append(p)
    seen = set()
    shops = [f for f in w.data["near"].get("place", []) if f.geom.geom_type == "Point" and (f.props.get("confidence") or 0) > 0.5]
    shop_tree = shapely.STRtree([f.geom for f in shops]) if shops else None

    feats = [(f, True) for f in w.data["near"].get("building", [])] + [(f, False) for f in w.data["mid"].get("building", [])]
    far = []
    for f, is_near in feats:
        p = f.props
        if p["id"] in seen or p.get("is_underground"):
            continue
        for poly in getattr(f.geom, "geoms", [f.geom]):
            if poly.geom_type != "Polygon" or poly.area < 6:
                continue
            c = poly.centroid
            d = math.hypot(c.x, c.y)
            inside = bool(g0.contains(c.x, c.y, 6))
            if not inside:
                # keep what covers the most of the view: height times width over distance
                h = p.get("height") or (p.get("num_floors") or 0) * 3.2 or 7
                far.append((h * math.sqrt(poly.area) / max(d, 60) ** 1.1 / max(d, 60) ** 0.35, f, poly))
                continue
            seen.add(p["id"])
            sub = [q for q in parts.get(p["id"], []) if not q.props.get("is_underground")] if p.get("has_parts") else []
            # parts replace the outline only when nothing flew over to measure the real shape
            if sub and (scans[0] is None or not scans[0].measured.any()):
                for q in sub:
                    for pp in getattr(q.geom, "geoms", [q.geom]):
                        if pp.geom_type == "Polygon" and pp.area > 1.5:
                            jobs.append((q.props | {"class": p.get("class"), "subtype": p.get("subtype"), "id": q.props["id"], "names": p.get("names")}, pp, True))
            else:
                jobs.append((p, poly, True))
    far.sort(key=lambda t: -t[0])
    for _, f, poly in far[:9000]:
        if f.props["id"] in seen:
            continue
        seen.add(f.props["id"])
        jobs.append((f.props, poly, False))

    items, blocks = [], []
    outlier = 0
    for p, poly, near in jobs:
        key = p["id"]
        seed = int(hashlib.sha1(key.encode()).hexdigest()[:8], 16)
        rng = np.random.default_rng(seed)
        poly = shapely.make_valid(poly.simplify(0.15 if near else 0.8))
        if poly.geom_type != "Polygon":
            poly = max((q for q in getattr(poly, "geoms", []) if q.geom_type == "Polygon"), key=lambda q: q.area, default=None)
            if poly is None:
                continue
        xy = np.asarray(poly.exterior.coords)[:-1]
        gh = w.height(np.append(xy[:, 0], poly.centroid.x), np.append(xy[:, 1], poly.centroid.y))
        base, mean = float(gh.min()), float(np.median(gh))
        height = p.get("height")
        r = 0 if near else 1
        g, scan = w.grids[r], scans[r]
        patch, org = None, None
        if scan is not None:
            m = 3 if near else 1
            r0, c0 = g.rc(poly.bounds[0], poly.bounds[1])
            r1, c1 = g.rc(poly.bounds[2], poly.bounds[3])
            r0, c0, r1, c1 = int(max(r0 - m, 0)), int(max(c0 - m, 0)), int(min(r1 + m + 1, g.n)), int(min(c1 + m + 1, g.n))
            if not near and r1 - r0 > 1 and c1 - c0 > 1:
                # eight-metre cells are too coarse for a roof's shape but good for its height
                lab = shapely.contains_xy(poly, *np.meshgrid((np.arange(c0, c1) + 0.5) * g.cell - g.half, (np.arange(r0, r1) + 0.5) * g.cell - g.half))
                h = (scan.surface - scan.ground)[r0:r1, c0:c1][lab]
                if len(h) and np.percentile(h, 70) > 2.5:
                    seen_h = float(np.percentile(h, 70))
                    height = seen_h if height is None or abs(seen_h - height) < 0.5 * height or poly.area > 600 else height
            elif r1 - r0 > 2 and c1 - c0 > 2:
                drop = geo.drop(poly.centroid.x**2 + poly.centroid.y**2)
                patch = (scan.surface[r0:r1, c0:c1] - w.origin_elevation - drop).astype(np.float32)
                veg = scan.veg[r0:r1, c0:c1] > 0.4
                if scan.roof.max() > 0:
                    veg &= scan.roof[r0:r1, c0:c1] < 0.3
                patch = np.where(veg, np.nan, patch)
                on = shapely.contains_xy(poly, *np.meshgrid((np.arange(c0, c1) + 0.5) * g.cell - g.half + g.cx, (np.arange(r0, r1) + 0.5) * g.cell - g.half + g.cz))
                seen_h = np.nanmedian(np.where(on, patch, np.nan)) - mean if (on & ~veg).any() else np.inf
                if (on & ~veg).sum() < 0.35 * on.sum() or (height and seen_h > 2.2 * height + 3 and poly.area < 300):
                    patch = None  # a canopy hides the roof
                org = ((c0 + 0.5) * g.cell - g.half + g.cx, (r0 + 0.5) * g.cell - g.half + g.cz, g.cell)
        slender = max((height or 0), (float(np.nanmedian(patch)) - mean) if patch is not None and np.isfinite(patch).any() else 0) > 2.2 * math.sqrt(poly.area)
        if slender and p.get("class") not in ("tower", "chimney", "lighthouse", "monument", "silo", "church", "cathedral", "minaret", "bell_tower") and not p.get("num_floors"):
            patch, height = None, 4.0  # what was measured is the tree over a hut
        style = B.style_of(p, height, poly.area, pal, rng, old)
        shop = 0
        if near and shop_tree is not None and len(shop_tree.query(poly.buffer(2), predicate="intersects")):
            shop = 1
        wall = B.tag_colour(p.get("facade_color")) or (B.linear(B.MATERIAL[p["facade_material"]]) if p.get("facade_material") in B.MATERIAL else None)
        if wall is None:
            if style == B.GLASS:
                wall = B.linear(rng.choice(["#5f7480", "#6d7f86", "#54656f", "#7f8c8f", "#4a5a63"]))
            elif style in (B.OFFICE, B.TOWER):
                wall = B.linear(rng.choice(["#b9b3a7", "#a39c90", "#c9c4ba", "#8f8a83", "#b7a58c", "#d3cdc1", "#7e6a5c"]))
            elif style == B.SHED:
                wall = B.linear(rng.choice(["#a7a9a8", "#b9b4a8", "#8f9698", "#c2bfb7"]))
            elif style == B.CIVIC:
                wall = B.linear(rng.choice(["#cfc5b1", "#c4b69c", "#d8d0c0", "#b7ac98"]))
            else:
                wall = B.linear(rng.choice(pal["walls"]))
            wall = [v * float(rng.uniform(0.86, 1.1)) for v in wall]
        pitched = bool(rng.random() < pal["pitched"]) and style in (B.HOUSE, B.STONE, B.MASONRY) and (height or 8) < 22
        roof = B.tag_colour(p.get("roof_color")) or (B.linear(B.ROOF_MATERIAL[p["roof_material"]]) if p.get("roof_material") in B.ROOF_MATERIAL else None)
        if roof is None:
            roof = B.linear(rng.choice(pal["roofs"])) if pitched or patch is not None and style in (B.HOUSE, B.STONE) else B.linear(rng.choice(["#8d8a84", "#a8a59e", "#75736f", "#bdbab3", "#5e5c5a"]))
        items.append((B.Job(poly, base, mean, height, p.get("min_height") or 0, p.get("num_floors"), p.get("roof_shape"), pitched, style, seed, [], patch, org, near,
                            along=(p.get("roof_orientation") != "across")), dict(wall=wall, roof=roof, shop=shop, near=1 if near else 0, key=key)))
    log(f"fitting {len(items)} roofs")
    mesh = B.assemble(items)
    if mesh:
        F = mesh["facts"]
        m, h, n = int((F[:, 14] == 1).sum()), int((F[:, 14] == 0.5).sum()), len(F)
        if m:
            w.note("roof shapes and heights", "surveyed", "USGS LiDAR", f"{m:,} of {n:,} buildings")
        if h:
            w.note("building heights", "mapped", "Overture Maps", f"{h:,} of {n:,} buildings")
        if n - m - h:
            w.note("building heights", "inferred", "type, size and region", f"{n - m - h:,} of {n:,} buildings")
        w.note("building outlines", "mapped", "Overture Maps", f"{n:,}")
        w.note("facades", "invented", "", "windows, doors and shopfronts follow each building's type and floors, not its real face")
    w.data["buildings"] = mesh
    w.data["footprints"] = [(j.poly, (j.height or 8), j.near) for j, _ in items]
    w.data["footprint_keys"] = [f["key"] for _, f in items]


def _leaves(w: World, r: int) -> tuple[np.ndarray, np.ndarray]:
    """The canopy map of a ring, made fit for trees: metres to the leaves, and the share of each cell under them. It is read from
    pictures, so pale sand, snow and rock can pass for leaves: it has to agree with the land cover and with the ground's class."""
    c, k, cov = w.data["canopy"][r], w.data["classes"][r], w.data["covers"][r]
    k = k[::2, ::2] if r == 0 else k
    h = c.top.astype(np.float32) / (np.clip(c.cover, .35, 1) if r == 2 else 1)  # a far cell's height is its mean, gaps and all
    share = np.where(h > 2.5, c.cover, 0)
    bare = np.isin(k, (surface.ASPHALT, surface.BED, surface.SAND, surface.PITCH) + (() if r else (surface.PAVING,)))
    if cov is not None:
        cell = w.grids[r].cell
        green = ndimage.binary_dilation(np.isin(cov, (10, 20, 95)), iterations=max(1, int(round(12 / cell))))
        bare |= np.isin(cov, (70, 80)) | (np.isin(cov, (60, 100)) & ~green)
        # farther than that from any wood, only what is clearly a tree
        share = np.where(green | (cov == 50) | (h > 4), share, 0)
    return h, np.where(bare, 0, share)


def _maquis(w: World, built: list, fl: dict, rng) -> np.ndarray:
    """The evergreen scrub of hot dry coasts, which stands on bare rock and which the canopy map is too coarse to see. Rows of x, z, height, crown, kind."""
    if fl["low"] != "dry" or w.place.get("cc") not in trees.MEDITERRANEAN | {"CL", "ZA"}:
        return np.zeros((0, 5), np.float32)
    out = []
    for r, g, per_ha, lim in ((0, w.grids[0], 1200, 45000), (1, w.grids[1], 700, 60000)):
        cov = w.data["covers"][r]
        if w.data["scans"][r] is not None or cov is None:
            continue
        x, z = g.centres()
        k = w.data["classes"][r][::2, ::2] if r == 0 else w.data["classes"][r]
        gy, gx = np.gradient(w.ground[r], g.cell)
        fall = np.hypot(gx, gy)
        wt = np.select([cov == 20, np.isin(k, (surface.ROCK, surface.SCRUB)), np.isin(cov, (10, 30, 60)) & np.isin(k, (surface.GRASS, surface.SOIL, surface.FOREST))], [1.0, .75, .35], 0.0)
        full = wt.copy()
        wt = np.where(built[r] | np.isin(k, (surface.ASPHALT, surface.PAVING, surface.BED, surface.SAND, surface.PITCH, surface.FIELD, surface.SNOW)), 0, wt)
        # it roots in the hollows and gives up where the rock is sheer
        hollow = ndimage.gaussian_filter(w.ground[r], 14 / g.cell) - w.ground[r]
        wt = wt * np.clip((1.9 - fall) / .8, 0, 1) * np.clip(.7 + .35 * hollow, .25, 1.4)
        sat = w.data["sats"][r]
        if sat is not None and (wt > 0).sum() > 500:
            q = (sat[..., 1] - sat[..., 0]) / np.maximum(sat[..., 1] + sat[..., 0], 1e-3) - 1.2 * sat.mean(-1)
            a, b = np.percentile(q[wt > 0], [20, 85])
            wt = wt * np.clip(.25 + 1.5 * (q - a) / max(b - a, 1e-4), .2, 1.9)
        clumps = trees._patches(x.ravel(), z.ravel(), 1, np.random.default_rng(5)).reshape(x.shape)
        wt = wt * np.clip(.55 + .9 * clumps, .08, 1.6)
        wt = np.clip(wt * full.sum() / max(wt.sum(), 1), 0, 2.2)  # that says where; how much there is stays as it was
        if r:
            d = np.hypot(x, z)
            wt = np.where(w.grids[0].contains(x, z) | (d > 2600), 0, wt * np.clip(900 / np.maximum(d, 1), .3, 1))
        P = trees.scatter(g, wt, per_ha, rng, lim)
        P = P[np.hypot(P[:, 0], P[:, 1]) > 5]
        if len(P):
            k = rng.choice([trees.SHRUB, trees.OLIVE], len(P), p=[.95, .05])
            h = np.where(k == trees.OLIVE, rng.uniform(2, 3.4, len(P)), .7 + 1.7 * rng.random(len(P)) ** 2)
            out.append(np.column_stack([P[:, :2], h, np.maximum(h * rng.uniform(.6, 1, len(P)), .7), k]))
    return np.vstack(out).astype(np.float32) if out else np.zeros((0, 5), np.float32)


def _trees(w: World):
    rng = np.random.default_rng(7)
    g0, g1 = w.grids[0], w.grids[1]
    scans, covers = w.data["scans"], w.data["covers"]
    land = np.isin(covers[1], (10, 20, 30, 60)) if covers[1] is not None else None
    fl = trees.flora(w.frame.lat, w.frame.lon, w.origin_elevation, w.place.get("cc"), float((covers[1][land] == 10).mean()) if land is not None and land.sum() > 1000 else 0.4)
    foot = [(p, 1) for p, _, _ in w.data.get("footprints", [])]
    built = [surface.rasterize([(p.buffer(0.8 if r == 0 else 0), v) for p, v in foot], g, all_touched=r == 0) > 0 for r, g in enumerate(w.grids[:2])]
    out = []  # x, z, height, crown, kind

    # ground that running water feeds: not far from it, less so for a stream than a river, and not far above it
    wets, shore = [], None  # shore: the low ground of the near ring that high water reaches, where willow scrub stands
    for r, g in enumerate((g0, g1)):
        for kind, reach in (("river", 260), ("stream", 45)):
            shp = [(f.geom.buffer(g.cell * 0.7), 1) for f in w.data["near" if r == 0 else "mid"].get("water", []) if f.props.get("subtype") == kind and f.geom.geom_type != "Point"]
            wet = surface.rasterize(shp, g, all_touched=True) > 0 if shp else np.zeros((g.n, g.n), bool)
            if wet.any():
                d, (ri, ci) = ndimage.distance_transform_edt(~wet, return_indices=True)
                over = ndimage.gaussian_filter(w.ground[r], 1.5) - w.data["water_level"][r][ri, ci]
                if r == 0:
                    shore = np.maximum(0 if shore is None else shore, np.clip(1.6 - d * g.cell / reach, 0, 1) * np.clip(2.6 - over, 0, 1))
                wets.append((g, (np.clip(1.6 - d * g.cell / reach, 0, 1) * np.clip(1.6 - over / 5, 0, 1)).astype(np.float32)))
    houses = ndimage.gaussian_filter(built[1].astype(np.float32), 5)

    def watered(T):
        return np.max([q.sample(a, T[:, 0], T[:, 1], 0) for q, a in wets], 0) if wets else np.zeros(len(T))

    def kinds(T, sat, g, seen):
        dark = None if sat is None else np.clip(1.5 - np.stack([g.sample(sat[..., b], T[:, 0], T[:, 1]) for b in range(3)], -1).sum(-1) / 0.16, 0, 1)
        return trees.species(T, fl, watered(T), np.clip(g1.sample(houses, T[:, 0], T[:, 1], 0) * 6, 0, 1), dark, rng, seen)

    measured = 0
    for r, g in enumerate((g0, g1)):
        s = scans[r]
        if s is None:
            continue
        h = s.surface - s.ground
        mask = (h > 2.4) & ~built[r] & (s.veg > (0.12 if r == 0 else 0.0))
        if r == 0:
            mask = ndimage.binary_opening(mask, iterations=1)
        else:
            mask &= (covers[1] == 10) | (h > 4) if covers[1] is not None else True
        T = trees.from_canopy(g, h, mask, 2.6) if r == 0 else trees.spread(g, h, mask, rng, 90000)
        if r == 1:
            T = T[~g0.contains(T[:, 0], T[:, 1])]
        measured += len(T)
        if len(T):
            k = kinds(T, w.data["sats"][r], g, 2 - r)
            if r == 0:
                # the crowns as drawn must cover what the laser saw covered; small holes in a crown are the laser's, not the wood's
                over = ndimage.maximum_filter(h, 3) * ndimage.binary_closing(mask, np.ones((3, 3)))
                T, k = trees.several(T, k, g, over, rng)
                more = trees.gaps(T, g, over, (over > 2.6) & ~built[r], rng)
                if len(more):
                    T, k = np.vstack([T, more]), np.concatenate([k, kinds(more, w.data["sats"][r], g, 1)])
                if shore is not None:
                    low = trees.scrub(g, np.where(built[r], 0, h), s.veg, shore, rng)
                    T, k = np.vstack([T, low]), np.concatenate([k, np.full(len(low), trees.WILLOW)])
            out.append(np.column_stack([T, k]))
    if measured:
        w.note("trees", "surveyed", "USGS LiDAR", f"{measured:,} with their own place, height and crown; species is inferred")
    if scans[0] is None:
        pts = [f for f in w.data["near"].get("land", []) if f.props.get("subtype") == "tree" and f.geom.geom_type == "Point"]
        if pts:
            xy = np.array([(f.geom.x, f.geom.y) for f in pts])
            k = kinds(xy, None, g0, 0)
            out.append(np.column_stack([xy, *trees.full_size(k, fl, rng), k]))
            w.note("street trees", "mapped", "Overture Maps", f"{len(xy):,}; species and heights are inferred")
    # woods beyond the scan, as tall as the canopy map says
    seen, leaves = 0, w.data.get("canopy") or [None] * 3
    faces = w.data.get("cliff") or {}
    for r, g in enumerate(w.grids[:3]):
        if leaves[r] is None or (r < 2 and scans[r] is not None):
            continue
        h, share = _leaves(w, r)
        if r < 2:
            share = np.where(built[r], 0, share)
        if faces.get(r) is not None:
            share = np.where(faces[r], 0, share)
        if r:
            share = np.where(w.grids[r - 1].contains(*g.centres()), 0, share)
        if r == 0:
            T = trees.from_canopy(g, h, share > 0, 2.6)
        else:
            if r == 2:
                share = np.where(np.hypot(*g.centres()) > 10000, 0, share)
            T = trees.spread(g, h, share, rng, (0, 100000, 130000)[r], (0, 1, 2)[r])
        if not len(T):
            continue
        k = kinds(T, w.data["sats"][r], g, 1)
        if r == 0:
            T, k = trees.several(T, k, g, h, rng)
            more = trees.gaps(T, g, h, share > 0, rng)
            if len(more):
                T, k = np.vstack([T, more]), np.concatenate([k, kinds(more, w.data["sats"][r], g, 1)])
        out.append(np.column_stack([T, k]))
        seen += len(T)
    if seen:
        w.note("woodland", "surveyed", canopy.CREDIT[0], f"{seen:,} trees where the canopy map has them, as tall as it says; species is inferred")
    low = _maquis(w, built, fl, rng)
    if len(low):
        out.append(low)
        w.note("scrub", "inferred", "", f"{len(low):,} bushes taller than a person's waist, thicker where the satellite saw darker, greener ground")
    # woods beyond the scan, from land cover
    invented = 0
    fine = w.data["fine"]
    k0 = w.data["classes"][0]
    for r, g, per_ha, lim in ((0, g0, 230, 30000), (1, g1, 230, 115000), (2, w.grids[2], 230, 60000)):
        if r < 2 and scans[r] is not None or leaves[r] is not None:
            continue
        c = covers[r]
        if c is None:
            continue
        x, z = g.centres()
        k = w.data["classes"][r]
        k = k[::2, ::2] if r == 0 else k
        wt = np.where(c == 10, 1.0, np.where(c == 20, 0.25, np.where(c == 95, 1.0, 0.0)))
        wt = np.where(np.isin(k, (surface.ASPHALT, surface.PAVING, surface.BED, surface.SNOW, surface.SAND, surface.PITCH, surface.FIELD)), 0, wt)
        # steep woods get painted as rock; where land cover sees trees on it, about half of it carries them
        wt = np.where((k == surface.ROCK), wt * np.where(c == 10, 0.5, 0.15), wt)
        gy, gx = np.gradient(w.ground[r], g.cell)
        steep = np.minimum(np.sqrt(1 + gx * gx + gy * gy), 2.6)  # a slope is larger than its place on the map, and faces you
        steep = steep[::2, ::2] if steep.shape != wt.shape else steep
        wt = wt * steep if r else wt
        if r < 2:
            wt = np.where(built[r], 0, wt)
        if r > 0:
            inner = w.grids[r - 1]
            d = np.hypot(x, z)
            wt = np.where(inner.contains(x, z), 0, wt)
            wt = wt * (np.clip(4500 / np.maximum(d, 1), 0, 1) ** 2 if r == 2 else np.clip(900 / np.maximum(d, 1), 0.22, 1))
            if r == 2:
                wt = np.where(d > 10000, 0, wt)
        P = trees.scatter(g, wt, per_ha, rng, lim)
        if not len(P):
            continue
        shrub = g.sample((c == 20).astype(np.float32), P[:, 0], P[:, 1], 0) > 0.5
        k = np.where(shrub, trees.NAMES.index(fl["low"]), kinds(P, w.data["sats"][r], g, 0))
        h, cr = trees.full_size(k, fl, rng, np.where(shrub, 0, P[:, 2] * g.sample(steep.astype(np.float32), P[:, 0], P[:, 1], 1)) if r else None)
        out.append(np.column_stack([P[:, :2], h, cr, k]))
        invented += len(P)
    if invented:
        w.note("woodland", "inferred", "ESA WorldCover", f"{invented:,} trees scattered where the satellite saw forest; species and heights are inferred")
    if not out:
        w.data["trees"] = np.zeros((0, 9), np.float32)
        return
    T = np.vstack(out).astype(np.float32)
    N = T[g0.contains(T[:, 0], T[:, 1])]
    if len(N):
        U, k = trees.undergrowth(N, N[:, 4].astype(int), watered(N), rng)
        r, c = (np.clip(np.rint(v).astype(int), 0, g0.n - 1) for v in g0.rc(U[:, 0], U[:, 1]))
        ground = w.data["classes"][0][::2, ::2][r, c]
        ok = ~built[0][r, c] & ~np.isin(ground, (surface.ASPHALT, surface.PAVING, surface.BED, surface.SNOW, surface.PITCH))
        T = np.vstack([T, np.column_stack([U, k])[ok]]).astype(np.float32)
        w.note("undergrowth", "invented", "", f"{int(ok.sum()):,} saplings and tall shrubs under the near trees, where no survey sees")
    y = w.height(T[:, 0], T[:, 1])
    # leaf colour from the satellite where it saw mostly trees
    col = np.tile(np.array([.050, .072, .024], np.float32), (len(T), 1))
    for r, g in enumerate(w.grids):
        s = w.data["sats"][r]
        if s is None:
            continue
        m = g.contains(T[:, 0], T[:, 1]) & (~w.grids[r - 1].contains(T[:, 0], T[:, 1]) if r else True)
        if not m.any():
            continue
        q = np.stack([g.sample(ndimage.uniform_filter(s[..., b], max(1, int(12 / g.cell))), T[m, 0], T[m, 1]) for b in range(3)], -1)
        green = np.clip((q[:, 1] - np.maximum(q[:, 0], q[:, 2])) / 0.02, 0, 1)[:, None]
        q = np.clip(q, 0.01, 0.14)
        col[m] = col[m] * (1 - 0.65 * green) + q * 0.65 * green
    w.data["trees"] = np.column_stack([T[:, 0], y, T[:, 1], T[:, 2:], col]).astype(np.float32)


def _tops(w: World):
    """Ground plus everything standing on it, for the solver and for sky visibility."""
    w.top = [a.copy() for a in w.ground]
    for r, g in enumerate(w.grids[:2]):
        s = w.data["scans"][r]
        if s is not None:
            x, z = g.centres()
            top = s.surface - w.origin_elevation - geo.drop(x * x + z * z)
            ok = (s.surface - s.ground > 1.5)
            w.top[r] = np.where(ok, np.maximum(top, w.ground[r]), w.ground[r]).astype(np.float32)
        mesh = w.data.get("buildings")
        if mesh:
            shp = [(p, i + 1) for i, (p, _, _) in enumerate(w.data["footprints"])]
            lab = surface.rasterize(shp, g, np.int32)
            if s is None:
                tops = np.zeros(len(shp) + 1, np.float32)
                by = {sp[0]: sp[7] for sp in mesh["spans"]}
                for i, key in enumerate(w.data["footprint_keys"]):
                    tops[i + 1] = by.get(key, -1e9)
                w.top[r] = np.where(lab > 0, np.maximum(w.top[r], tops[lab]), w.top[r])
        if s is None and len(w.data["trees"]):
            T = w.data["trees"]
            m = g.contains(T[:, 0], T[:, 2], g.cell) & (T[:, 4] > g.cell * 0.4)
            rr, cc = g.rc(T[m, 0], T[m, 2])
            np.maximum.at(w.top[r], (np.rint(rr).astype(int), np.rint(cc).astype(int)), (T[m, 1] + T[m, 3] * 0.9))


def _stubs(w: World):
    """Towers and thick walls that a survey took for ground would come up through the roof: no floor stands above the ground round it."""
    for r, scope in ((0, "near"), (1, "mid")):
        g, h = w.grids[r], w.ground[r]
        if w.data["scans"][r] is not None:
            continue
        under = surface.rasterize([(f.geom.buffer(1.5 * g.cell + 1), 1) for f in w.data[scope].get("building", [])], g) > 0
        if under.any() and under.mean() < .5:
            low = fill(np.where(under, np.nan, h))
            w.ground[r] = np.where(under & (h > low + 1.2), low, h).astype(np.float32)


def build(w: World, log=None) -> World:
    log = log or Log()
    for r, scope in ((0, "near"), (1, "mid")):
        surface.country(w.grids[r], w.data["covers"][r], w.data[scope])
    coast.shape(w)
    _stubs(w)
    cliffs.sharpen(w)
    water.fill(w)
    cliffs.find(w)
    _classes(w)
    log("ground painted")
    cliffs.skin(w, log)
    _buildings(w, log)
    if w.data.get("buildings"):
        log(f"buildings: {len(w.data['buildings']['facts'])}, {len(w.data['buildings']['index']):,} triangles")
    _trees(w)
    log(f"trees: {len(w.data['trees']):,}")
    plants.grow(w)
    _tops(w)
    w.data["views"] = views.find(w)
    if w.data["views"]:
        log("best views: " + "; ".join(v["name"] for v in w.data["views"]))
    return w
