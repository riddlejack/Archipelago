"""Build a world: gather the open data round a spot and write the bundle the viewer reads."""

from __future__ import annotations

import gzip
import json
import math
import time
from dataclasses import dataclass, field
from datetime import datetime, timezone
from pathlib import Path

import numpy as np
import shapely
from scipy import ndimage

from . import __version__, geo, net, plants, surface, trees, water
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
                over = ndimage.gaussian_filter(w.ground[r], 1.5) - w.data["water_level"][r][ri, ci]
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
    water.fill(w)
    _classes(w)
    log("ground painted")
    B.raise_all(w, log)
    if w.data.get("buildings"):
        log(f"buildings: {len(w.data['buildings']['facts'])}, {len(w.data['buildings']['index']):,} triangles")
    _trees(w)
    log(f"trees: {len(w.data['trees']):,}")
    plants.grow(w)
    _tops(w)
    return w
