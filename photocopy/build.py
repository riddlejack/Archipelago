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

from . import __version__, geo, net, plants, surface, trees
from . import buildings as B
from .raster import Grid
from .sources import dem, imagery, lidar, overture, weather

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
    dems = net.many(lambda g: dem.ground(fr, g), w.grids, 4)
    for ring, g, (a, used) in zip(("near", "middle", "far", "horizon"), w.grids, dems):
        for u in used:
            w.credits[u] = dem.CREDIT[u]
        w.note(f"{ring} terrain", "surveyed", ", ".join(dem.CREDIT[u][0] for u in used), f"{g.cell:.0f} m samples out to {g.half / 1000:.3g} km")
    G = [d[0] for d in dems]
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
    e0 = float(w.grids[0].sample(G[0], 0.0, 0.0))
    w.origin_elevation = e0
    curve = []
    for g in w.grids:
        x, z = g.centres()
        curve.append(geo.drop(x * x + z * z))
    w.ground = [(a - e0 - c).astype(np.float32) for a, c in zip(G, curve)]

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
    covers, sats = [], []
    for r, g in enumerate(w.grids):
        try:
            covers.append(imagery.worldcover(fr, g))
            w.credits["worldcover"] = imagery.CREDIT["worldcover"]
        except net.Unavailable:
            covers.append(None)
    try:
        res = net.many(lambda g: imagery.reflectance(fr, g, when.month, min(when.year, datetime.now().year)), w.grids[:3], 3)
        sats = [None if q is None else q[0] for q in res]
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
    return w


# ---------------------------------------------------------------------------------------------------------------------

def _water(w: World):
    """Water bodies with a level each, and the beds carved under them so depth shades true."""
    out, ocean = [], None
    seen = set()
    sea_y = -w.origin_elevation
    g1 = w.grids[1]
    for scope in ("near", "mid"):
        for f in w.data[scope].get("water", []):
            if f.props["id"] in seen or f.geom.geom_type not in ("Polygon", "MultiPolygon"):
                continue
            seen.add(f.props["id"])
            c, s = f.props.get("class"), f.props.get("subtype")
            if s == "ocean" or c in ("ocean", "sea", "bay", "strait") or (f.props.get("is_salt") and f.geom.area > 5e6):
                ocean = f.geom if ocean is None else ocean.union(f.geom)
                continue
            if f.geom.area < 12:
                continue
            geom = f.geom.intersection(shapely.box(-g1.half, -g1.half, g1.half, g1.half)).buffer(0)
            for p in getattr(geom, "geoms", [geom]):
                if p.geom_type == "Polygon" and p.area > 12:
                    out.append(dict(poly=p, kind=s or "lake", cls=c, name=f.name, id=f.props["id"]))
    cover = w.data["covers"][2]
    far_sea = cover is not None and ((cover == 80) & (np.abs(w.ground[2] + w.origin_elevation) < 6)).mean() > 0.002
    if ocean is None and far_sea and w.origin_elevation < 2500:
        ocean = "far"
    # rivers follow their fall; still water is level
    for q in out:
        p = q["poly"]
        lines = p.boundary.segmentize(6 if p.area < 1e5 else 25)
        xy = np.vstack([np.asarray(l.coords) for l in getattr(lines, "geoms", [lines])])
        h = w.height(xy[:, 0], xy[:, 1])
        flowing = q["kind"] in ("river", "stream", "canal") and np.ptp(np.percentile(h, [10, 90])) > 1.2
        q["level"] = None if flowing else float(np.percentile(h, 12))
    # carve
    for r, g in enumerate(w.grids[:2]):
        shp = [(q["poly"], i + 1) for i, q in enumerate(out)]
        lab = surface.rasterize(shp, g, np.int32)
        sea = np.zeros_like(lab, bool)
        if ocean is not None and ocean != "far":
            sea = surface.rasterize([(ocean, 1)], g) > 0
        elif ocean == "far" and cover is not None:
            sea = (w.data["covers"][r] == 80) & (w.ground[r] + w.origin_elevation < 2.5) & (lab == 0)
        wet = (lab > 0) | sea
        if not wet.any():
            continue
        d = ndimage.distance_transform_edt(wet) * g.cell
        lev = np.zeros_like(w.ground[r])
        for i, q in enumerate(out):
            m = lab == i + 1
            if m.any():
                lev[m] = q["level"] if q["level"] is not None else ndimage.uniform_filter(w.ground[r], 9)[m] - 0.1
        lev[sea] = sea_y - geo.drop(np.square(g.centres()[0]) + np.square(g.centres()[1]))[sea]
        depth = np.where(sea, np.minimum(0.4 + d * 0.06, 18), np.minimum(0.25 + d * 0.12, 5))
        w.ground[r] = np.where(wet, np.minimum(w.ground[r], lev - depth), w.ground[r]).astype(np.float32)
        w.data.setdefault("wet", {})[r] = wet
    if ocean is not None:
        for r, g in enumerate(w.grids[2:], 2):
            if w.data["covers"][r] is None:
                continue
            sea = (w.data["covers"][r] == 80) & (w.ground[r] + w.origin_elevation + geo.drop(np.square(g.centres()[0]) + np.square(g.centres()[1])) < 4)
            w.ground[r] = np.where(sea, w.ground[r] - 25, w.ground[r]).astype(np.float32)
    w.data["water"] = out
    w.data["ocean"] = ocean is not None
    if out or ocean is not None:
        w.note("water", "mapped", "Overture Maps", "outlines and levels; depths are inferred from the distance to shore")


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
        k = surface.classify(grid, cov, slope, over)
        wet = w.data.get("wet", {}).get(r)
        if wet is not None:
            k[np.kron(wet, np.ones((2, 2), bool)) if r == 0 else wet] = surface.BED
        if sat is not None:  # snow lies where the satellite saw it in the photo's month
            s = sat
            snow = (s.min(-1) > 0.30) & (np.ptp(s, axis=-1) < 0.08) & (ground.repeat(2, 0).repeat(2, 1) if r == 0 else ground).__gt__(-1e9)
            if cov is not None:
                snow &= ~np.isin(cov, (50,))
            snow = ndimage.binary_opening(snow, iterations=2) if r else snow
            if abs(w.frame.lat) > 30 or w.origin_elevation > 1800:
                k[snow & (k != surface.ASPHALT)] = surface.SNOW
        det = None
        scan = w.data["scans"][r] if r < 2 else None
        if r == 0 and scan is not None:
            det = ndimage.zoom(scan.intensity, 2, order=1, grid_mode=True, mode="nearest")
        c = surface.colour(grid, k, sat, det, w.data["aerial"] if r == 0 else None)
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
    wets = []
    for r, g in enumerate((g0, g1)):
        for kind, reach in (("river", 260), ("stream", 45)):
            shp = [(f.geom.buffer(g.cell * 0.7), 1) for f in w.data["near" if r == 0 else "mid"].get("water", []) if f.props.get("subtype") == kind and f.geom.geom_type != "Point"]
            wet = surface.rasterize(shp, g, all_touched=True) > 0 if shp else np.zeros((g.n, g.n), bool)
            if wet.any():
                d, (ri, ci) = ndimage.distance_transform_edt(~wet, return_indices=True)
                over = ndimage.gaussian_filter(w.ground[r], 1.5) - w.ground[r][ri, ci]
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
            out.append(np.column_stack(trees.several(T, k, g, ndimage.maximum_filter(h, 3) * mask, rng) if r == 0 else (T, k)))
    if measured:
        w.note("trees", "surveyed", "USGS LiDAR", f"{measured:,} with their own place, height and crown; species is inferred")
    if scans[0] is None:
        pts = [f for f in w.data["near"].get("land", []) if f.props.get("subtype") == "tree" and f.geom.geom_type == "Point"]
        if pts:
            xy = np.array([(f.geom.x, f.geom.y) for f in pts])
            k = kinds(xy, None, g0, 0)
            out.append(np.column_stack([xy, *trees.full_size(k, fl, rng), k]))
            w.note("street trees", "mapped", "Overture Maps", f"{len(xy):,}; species and heights are inferred")
    # woods beyond the scan, from land cover
    invented = 0
    fine = w.data["fine"]
    k0 = w.data["classes"][0]
    for r, g, per_ha, lim in ((0, g0, 230, 30000), (1, g1, 230, 90000), (2, w.grids[2], 230, 45000)):
        if r < 2 and scans[r] is not None:
            continue
        c = covers[r]
        if c is None:
            continue
        x, z = g.centres()
        k = w.data["classes"][r]
        k = k[::2, ::2] if r == 0 else k
        wt = np.where(c == 10, 1.0, np.where(c == 20, 0.25, np.where(c == 95, 1.0, 0.0)))
        wt = np.where(np.isin(k, (surface.ASPHALT, surface.PAVING, surface.BED, surface.SNOW, surface.SAND, surface.PITCH, surface.FIELD)), 0, wt)
        wt = np.where((k == surface.ROCK), wt * 0.15, wt)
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
        h, cr = trees.full_size(k, fl, rng, np.where(shrub, 0, P[:, 2]) if r else None)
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


def build(w: World, log=None) -> World:
    log = log or Log()
    _water(w)
    _classes(w)
    log("ground painted")
    _buildings(w, log)
    if w.data.get("buildings"):
        log(f"buildings: {len(w.data['buildings']['facts'])}, {len(w.data['buildings']['index']):,} triangles")
    _trees(w)
    log(f"trees: {len(w.data['trees']):,}")
    plants.grow(w)
    _tops(w)
    return w
