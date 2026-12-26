"""Build a world: gather the open data round a spot and write the bundle the viewer reads."""

from __future__ import annotations

import gzip
import json
import math
import os
import pickle
import re
import sys
import time
from concurrent.futures import ThreadPoolExecutor
from dataclasses import dataclass, field, replace
from datetime import datetime, timezone
from pathlib import Path

import cv2
import numpy as np
import shapely
from scipy import special
from . import nd as ndimage

from . import above, apron, armour, aside, bands, bigwall, blocks, breadth, bridges, causeway, chandi, cliffs, close, coast, column, communes, daylight, dossier, doubt, downtown, drywall, elevated, embank, exposed, falls, fins, flora, foreshore, fronts, garden, geo, geysers, ghats, greatwall, infill, ironarch, ishigaki, joins, kerbline, kerbside, knolls, lakeside, library, life, necropolis, net, outskirts, paving, pillars, plants, quays, registan, relief, rills, roads, ruins, shelf, ships, solid, spans, stairs, steepwood, strata, strewn, sturdy, suburb, summits, surface, talus, teletowers, teocalli, things, touches, tract, trees, upright, __version__, views, water, wheels, windowrock, woods
from . import hillside, marvels
from . import buildings as B
from .almanac import nature
from .raster import Grid, fill
from .sources import air, aloft, archive, aurora, canopy, climate, dem, gbif, heights, imagery, lidar, overture, sheets, weather, zealand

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

    def fact(self, name: str):
        """What the place's sheet of facts says of something, an agent's corrections first: dossier.py lists the names. None if nothing."""
        return dossier.fact(self, name)

    def height(self, x, z, what="ground"):
        """Ground (or top) at world points, from the finest ring that holds them."""
        x, z = np.atleast_1d(np.asarray(x, float)), np.atleast_1d(np.asarray(z, float))
        out = np.full(x.shape, np.nan)
        for g, a in zip(self.grids, getattr(self, what)):
            m = np.isnan(out) & g.contains(x, z, g.cell)
            if m.any():
                out[m] = g.sample(a, x[m], z[m])
        return np.nan_to_num(out) + relief.more(self, x, z) + close.more(self, x, z)

    def footing(self, x: float, z: float) -> float:
        """What somebody at this spot stands on: the ground, a bridge, or a jetty or a boat where the map says still water."""
        import shapely
        y, at = float(self.height(x, z)[0]), shapely.Point(x, z)
        deck = float(bridges.deck_height(self, [x], [z])[0])
        return max([y] + [q["level"] for q in self.data.get("water") or [] if q.get("level") is not None and q["poly"].dwithin(at, 1)] + ([deck] if deck == deck else []))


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
    cache = net.CACHE / "names" / f"{la:.4f}_{lo:.4f}_in.json"
    if cache.is_file():
        return _seated(json.loads(cache.read_text()))
    d = ds.dataset(f"{overture.BUCKET}/release/{idx['release']}/theme=divisions/type=division_area", filesystem=overture._fs(), format="parquet")
    f = (pc.field("bbox", "xmin") <= lo) & (pc.field("bbox", "xmax") >= lo) & (pc.field("bbox", "ymin") <= la) & (pc.field("bbox", "ymax") >= la)
    t = d.to_table(columns=["names", "subtype", "country", "region", "division_id", "geometry"], filter=f)
    pt, out, over = shapely.Point(lo, la), {}, {}
    for r in t.to_pylist():
        if (g := shapely.from_wkb(r["geometry"])).contains(pt):
            nm = (r["names"].get("common") or {})
            nm = dict(nm).get("en") if nm else None
            over.setdefault(r["subtype"], {})[r["division_id"]] = (nm or r["names"]["primary"], g)
            out["cc"] = r["country"] or out.get("cc")
            out["rc"] = r["region"] or out.get("rc")
    for kind, some in over.items():
        out[kind] = _own(some, _sorts(idx, some) if len({q for q, _ in some.values()}) > 1 else {})
    cache.parent.mkdir(parents=True, exist_ok=True)
    cache.write_text(json.dumps(out))
    return _seated(out)


def _seated(names: dict) -> dict:
    """The names of a place, with its city among them where the map has none: the old town of Stockholm lies in "Stockholm Municipality", and was called after its county."""
    if not (names.get("locality") or names.get("village")) and (names.get("macrohood") or names.get("neighborhood")):
        for k in ("localadmin", "county"):
            if m := re.fullmatch(r"(.+?)(?: Municipality| [Kk]ommune?| Urban Municipality)", names.get(k) or ""):
                return names | {"locality": m[1]}
    return names


def _sorts(idx: dict, some: dict) -> dict:
    """What each of these divisions is: a city, a town, a village, or none of them."""
    import pyarrow.compute as pc
    import pyarrow.dataset as ds
    a, b, c, d = shapely.union_all([g for _, g in some.values()]).bounds
    t = ds.dataset(f"{overture.BUCKET}/release/{idx['release']}/theme=divisions/type=division", filesystem=overture._fs(), format="parquet")
    f = (pc.field("bbox", "xmin") > a - .01) & (pc.field("bbox", "xmax") < c + .01) & (pc.field("bbox", "ymin") > b - .01) & (pc.field("bbox", "ymax") < d + .01) & pc.field("id").isin(list(some))
    return {r["id"]: r["class"] for r in t.to_table(columns=["id", "class"], filter=f).to_pylist()}


def _own(some: dict, sorts: dict) -> str:
    """Which of several divisions of one kind a place is known by. A city lies over old townships that are there for the tax alone (Chicago over
    South Chicago and North Chicago): the city it is, and otherwise the smallest that is a town or a village."""
    rank = {"megacity": 0, "city": 0, "town": 1, "village": 1, "hamlet": 2}
    return min(some.items(), key=lambda q: (rank.get(sorts.get(q[0]), 3), q[1][1].area))[1][0]


def towns(frame: geo.Frame) -> list[dict]:
    """Villages, hamlets and city quarters within a few kilometres, nearest first."""
    import pyarrow.compute as pc
    import pyarrow.dataset as ds
    idx, la, lo = overture.index(), frame.lat, frame.lon
    cache = net.CACHE / "names" / f"{la:.4f}_{lo:.4f}_towns.json"
    if cache.is_file():
        return json.loads(cache.read_text())
    d = ds.dataset(f"{overture.BUCKET}/release/{idx['release']}/theme=divisions/type=division", filesystem=overture._fs(), format="parquet")
    k, kx = .03, .03 / max(math.cos(math.radians(la)), .1)
    f = (pc.field("bbox", "xmin") > lo - kx) & (pc.field("bbox", "xmax") < lo + kx) & (pc.field("bbox", "ymin") > la - k) & (pc.field("bbox", "ymax") < la + k)
    out = []
    for r in d.to_table(columns=["names", "subtype", "class", "geometry"], filter=f).to_pylist():
        if r["subtype"] not in ("locality", "neighborhood", "macrohood") or not (r["names"] or {}).get("primary"):
            continue
        g = shapely.from_wkb(r["geometry"])
        x, z = frame.xz(g.y, g.x)
        out.append(dict(name=(dict(r["names"].get("common") or {}).get("en") or r["names"]["primary"]), kind=r["class"] or r["subtype"], x=round(float(x), 1), z=round(float(z), 1)))
    out.sort(key=lambda t: math.hypot(t["x"], t["z"]))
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
        out.append(dict(name=f.name, x=float(gx.ravel()[i]), y=float(y[i]), z=float(gz.ravel()[i]), elevation=f.props.get("elevation"), known=len((f.props.get("names") or {}).get("common") or [])))  # in how many languages it has a name
    return out


def _picture_of(fr, grid: Grid, patience: float, cc: str | None = None) -> np.ndarray | None:
    if cc == "NZ" or cc in aloft.NAME:
        try:
            return zealand.picture(fr, grid) if cc == "NZ" else aloft.picture(cc, fr, grid)
        except net.Unavailable:
            return None
    # A world that is finished for everybody (publish.py) waits out the server's bad day: without this picture Lombard Street's red bricks were tar.
    # The pieces that came are kept, so each round asks only for the rest
    rounds = 5 if os.environ.get("PHOTOCOPY_THOROUGH") else 1
    for left in reversed(range(rounds)):
        try:
            return imagery.naip(fr, grid, patience * (1 if rounds == 1 else 4))
        except net.Unavailable as e:
            if not left:
                print(f"    | no aerial picture {2 * grid.half:.0f} m wide: {str(e)[:120]}", file=sys.stderr)
    return None


def _lean(near: float, look: float | None, at: tuple[float, float] = (0, 0)) -> tuple[float, float]:
    """Where the middle of the near ring lies: ahead of who looks, so that detail is spent in front of the lens. Whoever looks at a place from
    a spot of their own (`at`) has the ring lean from there, but never so far that the place itself comes near its edge."""
    if look is None:
        return 0.0, 0.0
    lean, a = near * .5, math.radians(look)
    return tuple(min(max(float(k), -lean), lean) for k in (at[0] + lean * math.sin(a), at[1] - lean * math.cos(a)))


def gather(lat: float, lon: float, when: datetime, look: float | None = None, near: float = 512, mid: float = 4096, far: float = 32768, log=None,
           use_lidar: bool = True, own: list | None = None, chosen: bool = False, stand: tuple[float, float] | None = None) -> World:
    log = log or Log()
    fr = geo.Frame(lat, lon)
    w = World(fr, when, look)
    try:
        w.place = locate_names(fr)
    except Exception as e:  # a world without a name is still a world
        log(f"no place name ({e})")
    try:
        w.data["towns"] = towns(fr)
    except Exception as e:
        w.data["towns"] = []
        log(f"no names of villages ({e})")
    for t in w.data["towns"]:  # the village stood in, where the map's smallest unit is a whole township
        if t["kind"] in ("village", "town", "hamlet") and math.hypot(t["x"], t["z"]) < (400 if t["kind"] == "hamlet" else 1100):
            w.place["village"] = t["name"]
            break
    log("place: " + ", ".join(str(w.place[k]) for k in ("neighborhood", "village", "locality", "region", "country") if k in w.place))

    cx, cz = _lean(near, look, fr.xz(*stand) if stand else (0, 0))
    w.grids = [Grid(near, 1024, cx, cz), Grid(mid, 1024), Grid(far, 2048), Grid(far * 4, 1024)]

    # --- bare ground
    cc = w.place.get("cc")
    def seen(fn, g):
        try:
            return fn(fr, g)
        except net.Unavailable:
            return None

    try:  # a survey from orbit cuts needles short; how high they are the map knows
        tops = overture.query("land", fr, far, overture.index(), ("peak", "volcano"))
    except (net.Unavailable, OSError):
        tops = []

    # cliffs are cut from a finer sheet than the middle ring's, laid mostly ahead of the lens
    named = [(t.geom.centroid.x, t.geom.centroid.y) for t in tops if t.name]
    wide = Grid(mid / 2, 2048, *seen(lambda fr, g: relief.stage(dem.terrarium(fr, Grid(mid, 256)), g, mid, look, named), w.grids[0]) or relief.stage(None, w.grids[0], mid, look))
    far_off = seen(lambda fr, g: relief.ahead(mid, look, dem.terrarium(fr, Grid(far, 256)), far), None) or relief.ahead(mid, look)  # and where the peaks are

    america = dem.in_us(lat, lon) and cc not in ("CA", "MX", "CU", "BS", "RU")  # (a box round the States holds Quebec and Tijuana too)
    # What takes long to come and hangs on nothing but the spot is sent for now, all at once, and picked up where it is needed: what each call gives, or the trouble it met.
    sent = ThreadPoolExecutor(8)
    early = lambda f, *a: sent.submit(f, *a).result
    this_year = min(when.year, datetime.now().year)
    near_types = ["building", "building_part", "infrastructure", "land", "land_use", "water", "place", "segment"]
    far_types = ["building", "building_part", "water", "land_use", "segment"]
    reach = max(near + math.hypot(cx, cz), near)
    asked = [("near", t, reach) for t in near_types] + [("mid", t, mid) for t in far_types]
    mapped = early(lambda: net.many(lambda j: overture.query(j[1], fr, j[2], overture.index()), asked, 6))
    coloured = early(lambda: net.many(lambda g: imagery.reflectance(fr, g, when.month, this_year), [*w.grids[:3], far_off], 4))
    measured, that_year = early(heights.maps, fr, w.grids), early(archive.year, lat, lon, when)
    recorded = early(lambda: net.many(lambda q: gbif.seen(lat, lon, *q), [("birds", when.month), ("mammals", when.month), ("plants",)], 3))
    # (where the land is steep or bare each bush, wash and ledge of a slope a mile off shows; the server takes its time over it)
    from_above = [(Grid(near, 2048, cx, cz), 20), (Grid(wide.half, 3072, wide.cx, wide.cz), 60), (Grid(mid, 3072), 40)]
    pictured = early(lambda: net.many(lambda a: _picture_of(fr, *a, cc), from_above, 3)) if america or cc == "NZ" or cc in aloft.NAME else None

    jobs = [(lambda g=g: dem.ground(fr, g, cc, own)) for g in w.grids] + [(lambda g=g: seen(imagery.worldcover, g)) for g in w.grids] + \
           [(lambda g=g: seen(canopy.height, g)) for g in w.grids[:3]] + [lambda: dem.ground(fr, wide, cc, own), lambda: dem.ground(fr, far_off, cc, own)]
    got = net.many(lambda j: j(), jobs, len(jobs))
    dems, covers, leaves, sheet, hills = got[:4], got[4:8], got[8:11], got[11], got[12]
    lean = np.hypot(*np.gradient(sheet.height, wide.cell)) > 1  # what the finer sheet found out about a survey that claims more than it has (dem.resampled) goes for its neighbours as well
    if lean.sum() > 4000 and (apart := float(np.quantile(sheet.native[lean], .3))) >= 3:
        dems[1].native = np.maximum(dems[1].native, apart)
    try:  # does rain or frost shape the rock here, or hardly anything?
        dry = float(climate.months(fr.lat, fr.lon, 0)["wet"].mean()) < .1
    except (net.Unavailable, OSError):
        dry = False
    horns = summits.missing(tops, [(g, d.height, d.native) for g, d in zip(w.grids[1:3], dems[1:3])])
    horns = marvels.under(fr, horns)
    for d, g in (*zip(dems, w.grids), (sheet, wide), (hills, far_off)):
        d.height = summits.worn(d.height, d.native, g, horns, dry)
    if horns:
        w.data["horns"] = [(q.x, q.z, q.reach) for q in horns]
        w.data["old_men"] = [dict(name=q.name, x=q.x, z=q.z, high=q.lift, wide=q.pillar) for q in horns if q.pillar]
        w.data["towers_of_rock"] = [(q.x, q.z, q.reach, q.top) for q in horns if q.tower]
        named = [f"{q.name or 'a summit'} (+{q.lift:.0f} m)" for q in sorted(horns, key=lambda q: math.hypot(q.x, q.z))]
        w.note("summits", "inferred", "OpenStreetMap", f"{len(horns)} that the survey from orbit cut short are as high as the map says: {', '.join(named[:5])}")
        log(f"summits put back: {len(horns)}, {', '.join(named[:3])}")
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
        apart = float(np.median(d.native))
        w.note(f"{ring} terrain", "surveyed", ", ".join(dem.CREDIT[u][0] for u in d.used), f"{g.cell:.0f} m samples out to {g.half / 1000:.3g} km" + (f", from a survey with a point every {apart:g} m" if g.cell < 16 else ""))
    if "mapterhorn" in dems[0].used:
        for i, c in enumerate(dem.mapterhorn.credits(cc, float(np.median(dems[0].native)))):
            w.credits[f"survey{i}"] = c
    G = [dem.bare(d, g, None if r > 2 or leaves[r] is None else leaves[r].top, covers[r]) for r, (g, d) in enumerate(zip(w.grids, dems))]
    w.data["tops"] = {r: dems[r].height for r in (0, 1) if np.median(dems[r].native) > 10 and covers[r] is not None and (covers[r] == 50).mean() > .05}
    under = w.grids[1].window(wide)
    G.append(dem.bare(sheet, wide, *(None if a is None else a[under].repeat(4, 0).repeat(4, 1) for a in (leaves[1] and leaves[1].top, covers[1]))))
    if covers[1] is not None and np.median(dems[1].native) > 5:  # a coarser survey round a fine one may be well off in a town
        g, wider = w.grids[0], w.grids[1]
        if got := dem.carried(dems[0], g, G[1], wider, ndimage.gaussian_filter((covers[1] == 50).astype(np.float32), 40 / wider.cell)):
            off, sure = got
            G[1] = G[1] - off
            x, z = g.centres()
            G[0] = (G[0] * sure + wider.sample(G[1], x, z) * (1 - sure)).astype(np.float32)
            G[-1] = (G[-1] - wider.sample(off, *wide.centres())).astype(np.float32)
            w.note("ground under the town", "inferred", "", f"where the finer survey ends the coarser one was up to {np.abs(off).max():.0f} m off; what it is off by was carried on under the houses")
    log(f"terrain {G[1].min():.0f} to {G[1].max():.0f} m")

    # --- LiDAR
    scans: list[lidar.Rasters | None] = [None, None]
    survey = None
    if use_lidar and america and "own" not in dems[0].used:
        try:
            flown = lidar.surveys(fr)
            for survey in flown[:3]:
                broad = lidar.wide(flown, survey)
                try:
                    with ThreadPoolExecutor(2) as ex:
                        a = ex.submit(lidar.fetch, survey, fr, near, 0.6, cx, cz)
                        b = ex.submit(lidar.fetch, broad, fr, mid, 4.5, 0, 0, 14_000_000)
                        P, Q = a.result(), b.result()
                except net.Unavailable:
                    continue
                if len(P) < 0.4 * (2 * near) ** 2:
                    continue
                scans = [lidar.rasterise(P, w.grids[0]), lidar.rasterise(Q, w.grids[1])]
                if (rock := fins.stand(scans[0], covers[0], w.grids[0].cell)) is not None:
                    fins.raise_(scans[0], rock)
                    w.data["fins"] = rock
                    if leaves[0] is not None:
                        leaves[0].top[rock], leaves[0].cover[rock] = 0, 0
                    w.note("towers and fins of rock", "surveyed", f"USGS LiDAR {survey.name}", f"{rock.sum() * w.grids[0].cell ** 2:,.0f} square metres that the survey's keepers had filed with the trees")
                break
        except net.Unavailable as e:
            log(f"no LiDAR ({e})")
    flat = None
    if use_lidar and scans[0] is None and "own" not in dems[0].used and cc in sheets.NAME:
        try:
            if got := sheets.scan(fr, w.grids[:2], cc):
                flat, scans = got
        except net.Unavailable as e:
            log(f"no laser sheets ({e})")
    if flat:  # (their ground is what the rings stand on already)
        w.data["thin"] = flat in sheets.THIN
        w.credits["lidar"] = sheets.CREDIT[flat]
        w.note("roofs and trees", "surveyed", sheets.NAME[flat], f"the top of everything within {near:.0f} m, measured by laser every metre; which of it is a roof and which a crown is told from its shape")
        log(f"laser sheets: {sheets.NAME[flat]}")
        for r, (g, s) in enumerate(zip(w.grids, scans)):
            if s is not None:
                m = ndimage.gaussian_filter(s.measured.astype(np.float32), 4)
                G[r] = (G[r] * (1 - m) + s.ground * m).astype(np.float32)
    elif scans[0] is not None:
        w.credits["lidar"] = survey.credit
        if broad is not survey:
            w.credits["lidar round about"] = broad.credit
        w.note("near terrain, roofs and trees", "surveyed", f"{'' if survey.held else 'USGS '}LiDAR {survey.name}", f"{len(P):,} laser returns within {near:.0f} m, flown about {survey.year}")
        for r, (g, s) in enumerate(zip(w.grids, scans)):
            # follow the scan where it measured, and settle its datum against the DEM
            off = np.median((s.ground - G[r])[s.measured]) if s.measured.any() else 0
            if r == 0:
                relief.unflown(s, G[0], dems[0].native, g.cell)
                if n := relief.spanned(s, G[0], dems[0].native):
                    log(f"ground under bridges, from the survey's own model: {n} points")
            m = ndimage.gaussian_filter(s.measured.astype(np.float32), 4) if r else np.ones_like(G[r])
            G[r] = (G[r] + off if r == 0 else G[r]) * (1 - m) + s.ground * m
        log(f"LiDAR {survey.name}: {len(P):,} points near, {len(Q):,} middle")
        try:
            up = fins.farther(broad, fr, wide, G[4], None if covers[1] is None else covers[1][under].repeat(4, 0).repeat(4, 1), log)
        except net.Unavailable:
            up = None
        if up is not None:
            up, w.data["fins_wide"] = up
            G[4] = G[4] + up
            up = up.reshape(wide.n // 4, 4, wide.n // 4, 4).mean((1, 3), dtype=np.float32)
            G[1][under] += up
            scans[1].ground[under] += up
            scans[1].surface = np.maximum(scans[1].surface, scans[1].ground)
            if leaves[1] is not None:
                leaves[1].top[under][up > 2], leaves[1].cover[under][up > 2] = 0, 0  # (the map of leaf heights took them for trees too)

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
    w.data["own"] = [str(p) for p in own or []]
    w.data["survey"], w.data["lidar"] = w.ground[0].copy(), (sheets.NAME[flat] if flat else survey.name) if scans[0] is not None else None
    w.data["scans"], w.data["dry"] = scans, dry
    if close.lay(w):
        log("ground close by: " + w.receipt[-1]["detail"])
    x, z = wide.centres()
    w.data["sheet"] = dict(grid=wide, ground=(G[4] - e0 - geo.drop(x * x + z * z)).astype(np.float32), native=sheet.native)
    w.data["ahead"] = relief.seat(far_off, hills, None, e0)
    def finer(fr, g):
        d = dem.ground(fr, g, cc, own)
        d.height = summits.worn(d.height, d.native, g, horns, dry)
        return d
    relief.crisp(w, lambda g: seen(finer, g))
    w.ground = [marvels.terrace(fr, a, g, horns, e0) for a, g in zip(w.ground, w.grids)]  # (last: woods taken off the ground take a summit's statue for a tree)
    w.data["sheet"]["ground"] = marvels.terrace(fr, w.data["sheet"]["ground"], wide, horns, e0)

    # --- the map
    try:
        got = mapped()
        w.data["near"] = {j[1]: g for j, g in zip(asked, got) if j[0] == "near"}
        w.data["mid"] = {j[1]: g for j, g in zip(asked, got) if j[0] == "mid"}
        from . import skyline
        w.data["giants"] = skyline.giants(w)
        for scope in ("near", "mid"):
            w.data[scope]["water"] = [f for f in w.data[scope]["water"] if water.seen(f)]
        if flat:
            sheets.afloat(scans, w.grids, [f.geom for f in w.data["mid"]["water"] if f.geom.geom_type.endswith("Polygon")], [f.geom for f in w.data["mid"]["segment"] if surface.raised(f)])
            sheets.wooded(flat, scans, w.grids, [f.geom for f in w.data["mid"]["building"]])
        w.credits["overture"] = overture.CREDIT
        w.data["peaks"] = _peaks(w, tops or overture.query("land", fr, far, overture.index(), ("peak", "volcano")))
        log(f"map: {len(w.data['near']['building'])} buildings near, {len(w.data['mid']['building'])} within {mid / 1000:.0f} km, {len(w.data['near']['segment'])} road pieces")
    except (net.Unavailable, OSError) as e:
        w.data["near"], w.data["mid"] = {}, {}
        log(f"no map ({e})")
    if w.data["near"]:
        windowrock.find(w, log)
        try:
            if sky := measured():
                near_, mid_ = w.data["near"]["building"], w.data["mid"]["building"]
                made = infill.fill(sky, w.data["near"], w.data["mid"])
                n, k = heights.lift(sky, near_, mid_)
                w.credits["heights"] = heights.CREDIT
                log(f"heights of {n} more buildings from satellite pictures" + (f", times {k:.2f} to agree with the mapped ones" if abs(k - 1) > .02 else "") + (f"; {made} houses where no map has drawn any" if made else ""))
        except (net.Unavailable, OSError) as e:
            log(f"no satellite heights ({e})")

    # --- colour from above
    sats = []
    try:
        res = coloured()
        w.data["ahead"]["sat"] = None if res[3] is None else res[3][0]
        sats = [None if q is None else q[0] for q in res[:3]]
        w.data["scenes"] = [[] if q is None else q[1] for q in res[:3]]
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
            w.data["passes"] = used
        log("satellite colour: " + ", ".join(used[:4]))
    except net.Unavailable as e:
        sats = [None] * len(w.grids)
        log(f"no satellite colour ({e})")
    aerial = round_ = None
    if pictured:
        kind, by, fine, far_ = ("naip", "NAIP aerial imagery", "0.6 m", "1.3 m") if america else ("air", aloft.NAME.get(cc, "New Zealand aerial imagery"), "0.5 m", "2.7 m")
        credit = imagery.CREDIT["naip"] if america else aloft.CREDIT.get(cc, zealand.CREDIT)
        try:
            aerial, slopes, round_ = pictured()
            if slopes is not None:
                w.data["aerial_sheet"] = np.round(slopes * 255).astype(np.uint8)
                w.credits[kind] = credit
                w.note("far ground detail", "surveyed", by, far_)
            if aerial is not None:
                w.credits[kind] = credit
                w.note("near ground detail", "surveyed", by, fine)
        except net.Unavailable:
            pass
    # a map draws a river between its banks; how much of that is stones at low water the infrared can tell, where no laser has. And
    # it tells the water's own colour from the sun's glitter on it
    w.data["infrared"] = [None, None]
    if any(f.geom.area > 4000 for f in w.data["mid"].get("water", []) if f.geom.geom_type in ("Polygon", "MultiPolygon")):
        seen_in = lambda g: imagery.green_and_infrared(fr, g, when.month, this_year)
        w.data["infrared"] = [seen(lambda _, g: seen_in(g), w.grids[r]) for r in (0, 1)]
    w.data.update(scans=scans, covers=covers, sats=sats, aerial=aerial, aerial_round=None if round_ is None else np.round(round_ * 255).astype(np.uint8), lidar_year=survey.year if survey and scans[0] is not None and not flat else None)
    _bare_white(w)

    _skies(w, when, chosen)
    try:
        w.data["year"] = that_year()
        w.credits["year"] = archive.CREDIT
        w.note("the weather of other days", "surveyed", "ERA5 reanalysis", "hour by hour; how deep snow lies and where, and how soon it is cleared away, is worked out from what fell")
    except net.Unavailable:
        w.data["year"] = None
        w.note("the weather of other days", "surveyed", "ERA5 reanalysis", "read when somebody asks for a day")
    sent.shutdown(wait=False)
    w.data["any_hour"] = chosen
    if aurora.latitude(lat, lon) > 45:  # nearer the equator it is hardly ever seen
        try:
            w.data["kp"] = aurora.kp(when)
            w.credits["kp"] = aurora.CREDIT
            w.note("aurora", "inferred", "Kp index, GFZ Potsdam", f"Kp {w.data['kp']:.1f} says where it can be seen on a dark night; its folds are made up")
        except net.Unavailable as e:
            w.note("aurora", "invented", "", "on a dark night, what a quiet one brings at this latitude: " + str(e))
    try:
        got = recorded()
        w.data["records"] = dict(zip(("birds", "mammals", "plants"), got))
        w.credits["gbif"] = gbif.CREDIT
        log("recorded here: " + ", ".join(f"{len(g)} kinds of {q}" for q, g in w.data["records"].items()))
    except net.Unavailable as e:
        w.data["records"], w.data["records_from"] = {g: nature.met(lat, lon, g, None if g == "plants" else when.month) for g in nature.GROUPS}, "iNaturalist"
        w.credits["nature"] = nature.CREDIT
        log("met round here: " + ", ".join(f"{len(g)} kinds of {q}" for q, g in w.data["records"].items()) + f", from the copy that ships with Photocopy ({e})")
    return w


# ---------------------------------------------------------------------------------------------------------------------

def _skies(w: World, when: datetime, chosen: bool):
    """The weather and the haze of an hour."""
    at = w.frame.lat, w.frame.lon
    w.receipt = [q for q in w.receipt if q["part"] not in ("sky and wind", "haze")]
    try:
        w.data["weather"], w.credits["weather"] = weather.at(*at, when)
        w.note("sky and wind", "surveyed", "ERA5 reanalysis" if w.credits["weather"] is weather.ERA5_CREDIT else "Open-Meteo reanalysis",
               f"a fair day the place really had: {when.day} {when:%B %Y}, {when:%H:%M} UTC" if chosen else "the hour of the photo")
        w.data["toward_sun"] = _toward_sun(*at, when)
    except net.Unavailable as e:
        w.data["weather"] = None
        w.note("sky and wind", "invented", "", "fair weather assumed: " + str(e))
    try:
        w.data["air"], same = air.at(*at, when, (w.data["weather"] or {}).get("relative_humidity_2m"))
        w.credits["haze"] = air.CREDIT  # ("air" is the picture from an aeroplane)
        w.note("haze", "surveyed" if same else "inferred", "GEFS-Aerosols", "that very day" if same else "what is usual there at that time of year, and as much more or less of it as that region's smoke was then")
    except net.Unavailable as e:
        w.data["air"] = None
        w.note("haze", "invented", "", "clean country air assumed: " + str(e))


def _toward_sun(lat: float, lon: float, when: datetime) -> dict | None:
    """The cloud between here and a sun near the horizon, for whether the last light can get in under it. None by day and by night."""
    alt, az = geo.sun(lat, lon, when)[:2]
    if not -6 < alt < 10:
        return None
    try:
        return weather.toward(lat, lon, az, when)
    except net.Unavailable:
        return None


def _kept(w: World, grid) -> np.ndarray:
    """The walks that are cleared or trodden in winter, as a park's are: they show in the snow, and the viewer lays on them what is left there (snow.ts). A trail in the hills is gone under it."""
    walks = [(s.geom.buffer(surface.width_of(s) / 2, cap_style="flat"), 1) for s in w.data["near"].get("segment", []) if s.props.get("subtype") == "road" and
             (s.props.get("class") in ("footway", "cycleway", "pedestrian", "steps") or s.props.get("class") in surface.CARRIAGE) and not surface.raised(s)]
    return surface.rasterize(walks, grid) > 0


def _lying(w: World, up: np.ndarray) -> np.ndarray:
    """Where snow lay at that hour by the weather record, at so many metres above the sea. The satellite came another day, and sees
    a birch wood in a white winter as dark twigs."""
    h, here = w.data.get("weather") or {}, w.origin_elevation
    if (h.get("snow_depth") or 0) < 0.05 or h.get("temperature_2m") is None:
        return np.zeros(up.shape, bool)
    if h.get("snow_seen"):  # a photo has it
        return h["temperature_2m"] - .0065 * (up - here) < 6
    # it speaks for some ten kilometres of hill and valley together: what is thawing is bare by now
    return (h["temperature_2m"] - 0.0065 * (up - here) < 2.5) & (surface.warmth(w.frame.lat, w.when.month, up) < 2)


def _frozen(w: World, r: int, shape: tuple) -> np.ndarray | None:
    """Where the satellite saw snow, told from white rock by the infrared; None if it can't be asked. Seceda's fans of dolomite scree lay under snow in July."""
    used = w.data.get("scenes") or []
    if r >= len(used) or not used[r]:
        return None
    try:
        got = imagery.frozen(w.frame, w.grids[r], used[r])
    except (net.Unavailable, OSError):
        return None
    if got is None:
        return None
    k = shape[0] // got.shape[0]
    return ndimage.binary_dilation(np.kron(got, np.ones((k, k), bool)) if k > 1 else got, iterations=max(1, round(20 / w.grids[r].cell * k)) if w.grids[r].cell < 20 else 1)


def _bare_white(w: World) -> None:
    """The land cover takes white scree for everlasting snow, as the eye does from above. Where the infrared saw none it is bare ground."""
    for r, cov in enumerate(w.data["covers"]):
        if cov is None or not (white := cov == 70).any() or (cold := _frozen(w, r, cov.shape)) is None:
            continue
        w.data["covers"][r] = np.where(white & ~cold, np.uint8(60), cov)


def _thawed(w: World, up: np.ndarray) -> np.ndarray:
    """Where the weather record knows of no snow and it was far too warm for any to have lasted: what is bright and grey there is pale rock."""
    h, here = w.data.get("weather") or {}, w.origin_elevation
    if h.get("temperature_2m") is None or h.get("snow_depth") is None or h["snow_depth"] > .01:
        return np.zeros(up.shape, bool)
    return h["temperature_2m"] - .0065 * (up - here) > 8


def _hollows(ground: np.ndarray, slope: np.ndarray, cell: float) -> np.ndarray:
    """Where the last snow of a spring can lie: hollows, gullies and the foot of walls, that hold deep drifts and lie in shade. On an open
    slab steeper than some fifty degrees none stays, and what is white and grey there is sunlit rock."""
    dip = ndimage.gaussian_filter(ground, 24 / cell) - ndimage.gaussian_filter(ground, .5)
    return (slope < .7) | ((dip > .8) & (slope < 1.2)) | ((dip > 2.5) & (slope < 2.4))


def _classes(w: World):
    fine = Grid(w.grids[0].half, 2 * w.grids[0].n, w.grids[0].cx, w.grids[0].cz)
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
        taken = None
        if r < 2 and cov is not None:
            was, cov = cov, surface.dried(cov, w.data.get("wet", {}).get(r))
            taken = (was == 80) & (cov != 80) if cov is not was else None
        bank = w.data.get("bank", {}).get(r)
        if bank is not None and r == 0:
            bank = np.kron(bank, np.ones((2, 2), bool))
        k = surface.classify(grid, cov, slope, over, sat, bank, w.place.get("cc"))
        if (dome := w.data.get("domes", [None] * 4)[r]) is not None:
            dome = np.kron(dome, np.ones((2, 2), bool)) if r == 0 else dome
            k[dome & np.isin(k, (surface.SOIL, surface.GRASS, surface.SCRUB, surface.SAND, surface.GRAVEL))] = surface.ROCK
        k = cliffs.bald(w, r, k, slope, grid.cell) if r < 2 else k
        if (held := (w.data.get("steepwood") or {}).get(r)) is not None:  # whatever the map calls it, a wood is where the trees are
            k[(np.kron(held, np.ones((2, 2), bool)) if r == 0 else held) & np.isin(k, (surface.GRASS, surface.SCRUB, surface.SOIL, surface.ROCK, surface.GRAVEL))] = surface.FOREST
        if r:  # no trees are set on walls so steep, and a forest floor without them is a smear; what holds on there is bushes, and then bare rock
            k = _wooded(w, r, k)
            wood = k == surface.FOREST
            holds = (w.data.get("steepwood") or {}).get(r)  # (but in a wet land it holds on to them: steepwood.py)
            free = wood if holds is None else wood & ~holds
            k[free & (slope > .95)], k[free & (slope > 1.7)] = surface.SCRUB, surface.ROCK
            if sat is not None:  # and no wood is grey: far off its crowns would be drawn in the colour of the rock that was seen there
                k[wood & (slope > .45) & _grey(sat, g.cell)] = surface.ROCK
                k[(wood | (k == surface.GRASS)) & (slope > .25) & _red(sat, g.cell)] = surface.SOIL  # nor is a meadow brick red
        if r == 0 and w.data.get("terraces") is not None:
            walls, land = (np.kron(q, np.ones((2, 2), bool)) for q in w.data["terraces"])
            k[land & (k == surface.ROCK)] = surface.SCRUB
            k[walls & np.isin(k, (surface.GRASS, surface.SOIL, surface.SCRUB, surface.FIELD, surface.FOREST))] = surface.ROCK
        if r == 0 and w.data.get("corners") is not None:
            k[(surface.rasterize([(w.data["corners"], 1)], grid) > 0) & (k != surface.BED)] = surface.ASPHALT
        if r == 0 and w.data.get("laid"):
            laid = surface.rasterize([(q, kind + 1) for q, kind in w.data["laid"]], grid)
            k = np.where((laid > 0) & (k != surface.BED), laid.astype(int) - 1, k).astype(k.dtype)
        elif r == 1 and (told := [(q["geom"], surface.LAID_WITH.get(q["laid"], surface.PAVING) + 1) for q in w.data.get("grounds") or []]):  # what somebody has told of holds past the nearest ring as well
            laid = surface.rasterize(told, grid)
            k = np.where((laid > 0) & (k != surface.BED), laid.astype(int) - 1, k).astype(k.dtype)
        sand = w.data.get("sand", {}).get(r)
        if sand is not None:
            if r == 0 and (told := [(q["geom"], 1) for q in w.data.get("grounds") or [] if q["laid"] != "sand"]):  # somebody has seen that this beach is none of sand
                sand = sand & ~(surface.rasterize(told, g) > 0)
            bare = coast.rocky(w, r, sand)
            stones = coast.stony(w, r, sand) & ~bare
            for m, kind in ((sand & ~stones & ~bare, surface.SAND), (stones, surface.ROCK if coast.hard(w) else surface.GRAVEL), (bare, surface.ROCK)):
                k[np.kron(m, np.ones((2, 2), bool)) if r == 0 else m] = kind
            k[(np.kron(stones, np.ones((2, 2), bool)) if r == 0 else stones) & (slope > .16)] = surface.ROCK
        reef = w.data.get("reef", {}).get(r)
        if reef is not None:
            k[np.kron(reef, np.ones((2, 2), bool)) if r == 0 else reef] = surface.ROCK
        face = w.data.get("cliff", {}).get(r)
        if face is not None:
            k[np.kron(face, np.ones((2, 2), bool)) if r == 0 else face] = surface.ROCK
            if r == 0 and (brow := surface.brow(ground, face, g.cell, w.data["sats"][0])).any():
                brow = np.where(np.isin(k, (surface.GRASS, surface.FOREST, surface.SCRUB, surface.GRAVEL)), np.kron(brow, np.ones((2, 2), np.uint8)), 0)
                k[brow == 1], k[brow == 2] = surface.SOIL, surface.SCRUB
        if r < 2 and sand is not None and face is not None:
            up = lambda q: np.kron(q, np.ones((2, 2), q.dtype)) if r == 0 else q
            k = surface.to_the_foot(k, up(sand), up(face), up(ground) + w.origin_elevation, slope, grid.cell)
        if r == 0 and (leaf := upright.leaves(w)) is not None:
            k[np.kron(leaf, np.ones((2, 2), bool)) & np.isin(k, (surface.SAND, surface.SOIL, surface.ROCK, surface.GRAVEL, surface.GRASS))] = surface.SCRUB
        if (gone := w.data.get("behind", {}).get(r)) is not None:
            k[np.kron(gone, np.ones((k.shape[0] // gone.shape[0],) * 2, bool))] = surface.ROCK
        if face is not None and r < 2:
            k = talus.lay(w, r, k, None if w.data["sats"][r] is None else surface.greenness(w.data["sats"][r], g.cell))
        k = coast.washed(w, r, knolls.show(w, r, k))
        if taken is not None and w.data.get("ocean"):
            k = surface.unseen(k, taken, grid.cell, slope)
        if r:  # nothing loose lies steeper than some forty degrees, whatever a map calls the whole mountainside
            k[(k == surface.GRAVEL) & (slope > .82)] = surface.ROCK
        wet = w.data.get("wet", {}).get(r)
        if wet is not None:
            k[np.kron(wet, np.ones((2, 2), bool)) if r == 0 else wet] = surface.BED
        if r == 0:
            k = _rough_shore(w, k, slope)
            k[(k == surface.PAVING) & (slope > (1.1 if bank is not None else .5))] = surface.ROCK if bank is None else surface.SOIL  # nobody lays flagstones up a bank
            if (sheer := (slope > 1.7) & np.isin(k, (surface.SOIL, surface.GRASS, surface.SCRUB, surface.FOREST, surface.FIELD))).any():  # what stands so steep against a house is the rock it is built on, never a tent of turf
                k[sheer & (surface.rasterize([(f.geom.buffer(8), 1) for f in w.data["near"].get("building", []) if f.geom.area > 40], grid) > 0)] = surface.ROCK
            if walled := w.data.get("basins"):  # but a pool's floor and edge are laid, where a river has pebbles
                k[(surface.rasterize([(p.buffer(1.2), 1) for p in walled], grid) > 0) & (k == surface.BED)] = surface.PAVING
            if walled := w.data.get("masoned"):  # and round one with walls runs a stone edge, with no grass on it
                k[(surface.rasterize([(p.buffer(g.cell + .7), 1) for p in walled], grid) > 0) & np.isin(k, (surface.GRASS, surface.SOIL, surface.SCRUB, surface.FOREST, surface.FIELD))] = surface.PAVING
            if (w.place or {}).get("cc") in ("US", "CA", "AU", "NZ"):  # a bank no higher than a house between a pavement and a front door is planted, never bare rock
                houses = surface.rasterize([(f.geom.buffer(7), 1) for f in w.data["near"].get("building", []) if f.geom.area > 40], grid) > 0
                m = max(3, round(13 / grid.cell))
                tall = ndimage.maximum_filter(ground, m // 2 + 1) - ndimage.minimum_filter(ground, m // 2 + 1)
                k[houses & (k == surface.ROCK) & (np.kron(tall, np.ones((2, 2), np.float32)) < 7)] = surface.SCRUB
                if (planted := stairs.banks(w, grid)) is not None:
                    k[planted & (np.isin(k, (surface.ROCK, surface.SOIL)) | (k == surface.PAVING) & (slope > .2))] = surface.SCRUB  # (nor lays anybody slabs there on a slope one would slide down)
                    w.data["banked"] = stairs.whole(w, planted & np.isin(k, (surface.SCRUB, surface.GRASS, surface.GRAVEL)), grid)
            k = plants.openings(w, k)
            was, k = k, _under_walls(w, _tufts(w, k, slope))
            w.data["tufted"] = ((k == surface.SCRUB) & (was != surface.SCRUB)).reshape(g.n, 2, g.n, 2).sum((1, 3)) > 1  # (plants.ground sets bushes there)
            if (torn := cliffs.raw(w)) is not None:
                w.data["raw"] = torn
                k[np.kron(torn, np.ones((2, 2), bool)) & np.isin(k, (surface.GRASS, surface.SCRUB, surface.FOREST, surface.FIELD, surface.ROCK))] = surface.SOIL
                w.note("cut banks", "surveyed", "", f"{torn.sum() * g.cell**2:,.0f} m² of bank the river is cutting: bare earth, as steep as the survey has it")
        if sat is not None:  # snow lies where the satellite saw it in the photo's month
            s = sat
            snow = (s.min(-1) > 0.21) & (np.ptp(s, axis=-1) < 0.056) & (ground.repeat(2, 0).repeat(2, 1) if r == 0 else ground).__gt__(-1e9)
            if cov is not None:
                snow &= ~np.isin(cov, (50,))
            snow = ndimage.binary_opening(snow, iterations=2) if r else snow
            # beaches and salt are as bright; snow needs a month cold enough for it at that height
            snow &= surface.freezing(w.frame.lat, w.when.month, ground.repeat(2, 0).repeat(2, 1) + w.origin_elevation if r == 0 else ground + w.origin_elevation)
            snow &= ~_thawed(w, ground.repeat(2, 0).repeat(2, 1) + w.origin_elevation if r == 0 else ground + w.origin_elevation) | (False if cov is None else cov == 70)
            if snow.any() and (cold := _frozen(w, r, snow.shape)) is not None:
                snow &= cold
            if r and snow.any() and cov is not None:  # (a glacier hangs as steep as it likes)
                snow &= _hollows(ground, slope, g.cell) | (cov == 70) | (surface.warmth(w.frame.lat, w.when.month, ground + w.origin_elevation) < 1)
                snow = ndimage.binary_closing(snow, iterations=1)
                if r:  # (scraps of a few cells on the ledges of a wall came out as white icicles down a tower of the Torres del Paine)
                    lab, n = ndimage.label(snow)
                    snow &= (np.bincount(lab.ravel(), minlength=n + 1) * g.cell**2 >= max(1500, 5 * g.cell**2))[lab]
            if r == 0 and snow.any():  # (near by one sees that a wall holds none: a few cells of it, drawn out down the rock, were rows of white icicles)
                upright_ = slope > .95 if face is None else (slope > .95) | (ndimage.maximum_filter(np.kron(w.data["cliff_steep"][0], np.ones((2, 2), np.float32)), 7) > .25)
                snow = ndimage.binary_opening(snow & ~upright_, iterations=2)
                lab, n = ndimage.label(snow)
                snow &= (np.bincount(lab.ravel(), minlength=n + 1) * grid.cell**2 >= 60)[lab]
            lies = snow | _lying(w, (np.kron(ground, np.ones((2, 2), np.float32)) if r == 0 else ground) + w.origin_elevation)
            if r == 0 and lies.any():
                lies &= ~(_kept(w, grid) & np.isin(k, (surface.PAVING, surface.GRAVEL, surface.COBBLE)))  # (a green trail's grass stood bright in the snow)
            k[lies & (k != surface.ASPHALT)] = surface.SNOW
            sat = surface.relight(sat, k, np.kron(ground, np.ones((2, 2), np.float32)) if r == 0 else ground, grid.cell)
        if sat is not None and sand is not None:
            sat = surface.beach(sat, k == surface.SAND)
        if sat is not None and r < 2 and (sea := (w.data.get("sea") or {}).get(r)) is not None:
            sat = surface.undyed(sat, np.kron(sea, np.ones((k.shape[0] // sea.shape[0],) * 2, bool)), g.cell * g.n / k.shape[0], taken=taken)
        det = None
        scan = w.data["scans"][r] if r < 2 else None
        if r == 0 and scan is not None and scan.intensity is not None:
            det = ndimage.zoom(scan.intensity, 2, order=1, grid_mode=True, mode="nearest")
        k = armour.paint(w, r, quays.pave(w, r, water.banks(w, r, k)))
        if r == 0:
            k = _scraps(w, k)
        if r == 0 and w.data.get("raw") is not None:  # the stones of the shore end where the bank goes up
            k[np.kron(w.data["raw"], np.ones((2, 2), bool)) & (k == surface.GRAVEL)] = surface.SOIL
        if r == 0:
            k = water.turfed(w, k)
            k = embank.behind(w, k)
            k = garden.dig(w, bridges.bare(w, paving.yards(w, k, grid)), grid)
        k = geysers.crusted(w, r, falls.scoured(w, r, k))
        if r == 0:
            k = infill.pave(w, ghats.pave(w, embank.dressed(w, k)))
        c = geysers.paint(w, r, k, water.damp(w, r, k, surface.colour(grid, k, sat, det, w.data["aerial"] if r == 0 else None)))
        if r == 0 and w.data.get("terraces") is not None:  # a dry stone wall is all joints: greyer and darker than the ground it holds up
            m = walls & (k == surface.ROCK)
            c[m] = (c[m] * .3 + c[m].mean(1, keepdims=True) * .7) * .72
        c = knolls.paint(w, r, talus.paint(w, r, surface.bare_edges(c, k, grid.cell), k), k)
        for q in w.data.get("grounds") or [] if r < 2 else []:  # sand, earth or gravel that somebody told the colour of: from above it was half shade
            if q.get("colour") and q["laid"] in ("sand", "dirt", "gravel", "rock"):
                m = surface.rasterize([(q["geom"], 1)], grid) > 0
                if m.any():
                    light = c[m] @ np.array([.3, .6, .1], np.float32)
                    c[m] = B.fa.linear(q["colour"]) * np.clip(light / max(float(np.median(light)), 1e-3), .8, 1.25)[:, None]
        if r == 0:
            c = garden.dig(w, k, grid, plants.shores(w, k, plants.floor(w, k, cliffs.pale(w, c))))
        K.append(k)
        C.append(c)
    w.data["classes"], w.data["colours"] = K, C
    w.data["hung"] = cliffs.hung(w)
    w.note("ground materials", "inferred", "Overture land use, WorldCover, slope", "texture close up is invented; its colour is measured")


def _wooded(w: World, r: int, k: np.ndarray) -> np.ndarray:
    """Land cover calls a hillside of brush a forest when it is dense and green. Where nothing taller than a person stands within a few steps, by the laser or the
    canopy map, no trees will be set, and it is brush: a forest floor with nothing on it is a smear."""
    leaves, scan, cell = (w.data.get("canopy") or [None] * 3)[r] if r < 3 else None, w.data["scans"][r] if r < 2 else None, w.grids[r].cell
    if leaves is None:
        return k
    tall = leaves.cover > .08 if r == 2 else (leaves.top > 2.5) & (leaves.cover > 0)
    if scan is not None:
        tall = np.where(_flown(scan), (scan.surface - scan.ground > 2.4) & (scan.veg > 0), tall)
    near = ndimage.distance_transform_edt(~tall) * cell <= max(1.5 * cell, 14)
    return np.where((k == surface.FOREST) & ~near, surface.SCRUB, k).astype(k.dtype)


def _grey(sat: np.ndarray, cell: float) -> np.ndarray:
    """Where the satellite saw pale rock with no more than a little green between."""
    r, g, b = (ndimage.gaussian_filter(sat[..., i], max(8 / cell, .5)) for i in range(3))
    return (g < 1.06 * r) & (b > .72 * r) & (g > .042)


def _tufts(w: World, k: np.ndarray, slope: np.ndarray) -> np.ndarray:
    """A slope too steep for a meadow is not bare for that: where the map of land cover has it grown over and the satellite saw no plain rock, bushes and grass hold on in
    patches between the outcrops, the fewer the steeper it is."""
    cov, sat, face = w.data["covers"][0], w.data["sats"][0], (w.data.get("cliff") or {}).get(0)
    if cov is None or sat is None:
        return k
    g, up = w.grids[0], lambda q: np.kron(q, np.ones((2, 2), q.dtype))
    r, green = (ndimage.gaussian_filter(sat[..., i], 5 / g.cell) for i in (0, 1))
    share = up((np.interp(green / np.maximum(r, .004), [.86, .93, 1.0], [0, .6, 1]) * np.isin(cov, (10, 20, 30))).astype(np.float32).clip(np.where(np.isin(cov, (10, 20)) & ~_red(sat, g.cell), .3, 0))) * np.interp(slope, [.6, 1.0, 1.6, 2.6], [.8, .6, .35, .05])
    rng = np.random.default_rng(int(abs(w.frame.lat * 1e4)))
    lay = sum(a * (q := ndimage.zoom(rng.standard_normal((int(2 * g.half / m) + 4,) * 2), k.shape[0] / (int(2 * g.half / m) + 4), order=3, grid_mode=True, mode="nearest"))[:k.shape[0], :k.shape[0]] / q.std()
              for a, m in ((.75, 9), (.66, 3.2)))
    grows = (.5 + .5 * special.erf(lay / 2 ** .5) < share) & ((k == surface.ROCK) | (k == surface.SOIL) & (slope > .5))
    if face is not None:
        grows &= ~up(face)
    return np.where(grows, np.where(up(cov == 30) & (lay < -1.1), surface.GRASS, surface.SCRUB), k).astype(k.dtype)


def _rough_shore(w: World, k: np.ndarray, slope: np.ndarray) -> np.ndarray:
    """The map of land cover has a harbour's whole shore as town, rocks and all. Paving that no map drew ends where the ground gets rough, and is not laid into the sea;
    what lies there is what lies beside it. And the way down which boats are drawn is laid with stone, not tar."""
    g, cov, sea = w.grids[0], w.data["covers"][0], w.data.get("sea", {}).get(0)
    if cov is None or sea is None or not sea.any():
        return k
    up, fine = lambda q: np.kron(q, np.ones((2, 2), q.dtype)), w.data["fine"]
    near = w.data["near"]
    far, high = ndimage.distance_transform_edt(~sea) * g.cell, w.ground[0] + w.origin_elevation
    roads = [q for q in near.get("segment", []) if q.props.get("subtype") == "road" and not surface.raised(q)]
    drawn = [(q.geom.buffer(surface.width_of(q) / 2 + 1), 1) for q in roads] + [(q.geom.buffer(3), 1) for q in near.get("building", []) if not B._on_a_hump(w, q.props, q.geom)]
    drawn += [(q.geom, 1) for key in ("land_use", "infrastructure") for q in near.get(key, []) if q.geom.geom_type.endswith("Polygon") and q.props.get("class") in ("pedestrian", "plaza", "pier", "quay", "marina", "dock")]
    drawn += [(q, 1) for q, _ in w.data.get("laid") or []]
    free = (k == surface.PAVING) & up(cov == 50) & (told := surface.rasterize(drawn, fine) == 0) & up(far < 70)
    w.data["untold"] = told & up(far < 70)
    rough = ndimage.gaussian_filter(slope, 1.5 / fine.cell)
    lost = free & ((rough > .4) | up((far < 9) & (high < 1.6)) & (rough > .12))
    # (nor does a drawn street go up a rock: what is steeper there than one can walk was never laid, unless it is a stair)
    stairs_ = surface.rasterize([(q.geom.buffer(surface.width_of(q) / 2 + 1), 1) for q in roads if q.props.get("class") == "steps"], fine) > 0
    by_rock = ndimage.distance_transform_edt(k != surface.ROCK) * fine.cell < 6
    lost |= (k == surface.PAVING) & ~stairs_ & by_rock & up((cov == 50) & (far < 70)) & (ndimage.gaussian_filter(slope, 2.5 / fine.cell) > .45)
    if (bare := w.data.get("foreshore")) is not None:
        k = np.where(up(bare) & ~np.isin(k, (surface.BED, surface.SCRUB)), surface.ROCK, k).astype(k.dtype)
        lost &= ~up(bare)
    if lost.any():
        wild = np.isin(k, (surface.ROCK, surface.SCRUB, surface.GRASS, surface.SOIL, surface.GRAVEL, surface.SAND))
        if wild.any():
            i, j = ndimage.distance_transform_edt(~wild, return_distances=False, return_indices=True)
            k = np.where(lost, np.where(rough > .3, surface.ROCK if (k == surface.ROCK).mean() > .002 else k[i, j], k[i, j]), k).astype(k.dtype)
    slips = [(q.geom.buffer(surface.width_of(q) / 2), 1) for q in roads if q.props.get("class") == "service" and q.geom.length < 160
             and any(float(g.sample(far.astype(np.float32), *p[:2])) < 16 and float(g.sample(high.astype(np.float32), *p[:2])) < 1.5 for p in (q.geom.coords[0], q.geom.coords[-1]))]  # (it comes down to the water: a lane that only passes near the sea is tar)
    if slips:
        k = np.where((k == surface.ASPHALT) & (surface.rasterize(slips, fine) > 0) & up(high < 14), surface.PAVING, k).astype(k.dtype)
    return k


def _scraps(w: World, k: np.ndarray) -> np.ndarray:
    """A scrap of floor on top of a rock by the sea, with no way to it, is the rock's own pale top."""
    free = w.data.pop("untold", None)
    if free is None:
        return k
    paved = np.isin(k, (surface.PAVING, surface.ASPHALT))
    lab, n = ndimage.label(paved)
    if not n:
        return k
    cell2, among = w.data["fine"].cell**2, k == surface.ROCK
    size, ours = np.bincount(lab.ravel(), minlength=n + 1) * cell2, np.bincount(lab.ravel(), (paved & ~free).ravel(), n + 1) * cell2
    small = (size < 150) & (ours < 2)
    small[0] = False
    rim = ndimage.binary_dilation(paved, iterations=2) & ~paved
    near = ndimage.distance_transform_edt(~paved, return_distances=False, return_indices=True)
    of = lab[near[0], near[1]][rim]
    small &= np.bincount(of, among[rim], n + 1) > .35 * np.maximum(np.bincount(of, minlength=n + 1), 1)
    return np.where(small[lab], surface.ROCK, k).astype(k.dtype)


def _under_walls(w: World, k: np.ndarray) -> np.ndarray:
    """Nobody mows up to the foot of a terrace's wall, nor along its brink: bushes and brambles stand there and hang over it, for some steps, and then for some steps none."""
    g, spots, rng = w.grids[0], [], np.random.default_rng(int(abs(w.frame.lon * 1e4)))
    for v in w.data.get("drywalls") or []:
        s = np.arange(len(v)) * 1.5
        for off, share in ((1.5, .5), (-1.3, .3)):
            noise = np.interp(s, np.arange(0, s[-1] + 8, 4.), rng.random(len(np.arange(0, s[-1] + 8, 4.))))
            spots.append((v[:, :2] + v[:, 2:4] * off)[noise < share])
    if not spots or not len(p := np.concatenate(spots)):
        return k
    m = k.shape[0] / g.n
    r, c = (np.clip(np.floor((q + .5) * m).astype(int), 1, k.shape[0] - 2) for q in g.rc(p[:, 0], p[:, 1]))
    on = np.zeros(k.shape, bool)
    on[r, c] = True
    return np.where(ndimage.binary_dilation(on, iterations=2) & np.isin(k, (surface.GRASS, surface.SOIL, surface.FIELD)), surface.SCRUB, k).astype(k.dtype)


def _red(sat: np.ndarray, cell: float) -> np.ndarray:
    """Where the satellite saw red earth and sandstone, as bright as no wood is in autumn and redder than straw."""
    r, g = (ndimage.gaussian_filter(sat[..., i], max(8 / cell, .5)) for i in range(2))
    return (r > 1.28 * g) & (g > .084)


def _flown(scan) -> np.ndarray:
    """Where the laser has been at all. Under a thick wood or on water it may have seen no ground, which is not the same."""
    return ndimage.gaussian_filter(scan.measured.astype(np.float32), 6) > .15


def _leaves(w: World, r: int) -> tuple[np.ndarray, np.ndarray]:
    """The canopy map of a ring, made fit for trees: metres to the leaves, and the share of each cell under them. It is read from
    pictures, so pale sand, snow and rock can pass for leaves: it has to agree with the land cover and with the ground's class."""
    c, k, cov = w.data["canopy"][r], w.data["classes"][r], w.data["covers"][r]
    k = k[::2, ::2] if r == 0 else k
    h = c.top.astype(np.float32) / (np.clip(c.cover, .35, 1) if r == 2 else 1)  # a far cell's height is its mean, gaps and all
    share = np.where(h > 2.5, c.cover, 0)
    bare = np.isin(k, (surface.BED, surface.SAND, surface.PITCH))
    # pale paving can pass for low leaves; a crown well above the traffic is a street tree's, and its trunk is put behind the kerb (kerbside.py)
    bare |= np.isin(k, (surface.ASPHALT,) + (() if r else (surface.PAVING,))) & ~((h > 5) & (c.cover > .5))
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
        if r in w.data.get("mole", {}):
            wt[w.data["mole"][r]] = 0
        if bare := [(q["geom"], 1) for q in w.data.get("grounds") or [] if q["laid"] != "grass"]:  # somebody has seen what lies there
            wt[surface.rasterize(bare, g)[tuple(slice(None, None, g.n // n) for n in x.shape)] > 0] = 0
        # it roots in the hollows and gives up where the rock is sheer
        hollow = ndimage.gaussian_filter(w.ground[r], 14 / g.cell) - w.ground[r]
        wt = wt * np.clip((1.9 - fall) / .8, 0, 1) * np.clip(.7 + .35 * hollow, .25, 1.4)
        sat = w.data["sats"][r]
        if sat is not None and (wt > 0).sum() > 500:
            q = (sat[..., 1] - sat[..., 0]) / np.maximum(sat[..., 1] + sat[..., 0], 1e-3) - 1.7 * sat.mean(-1)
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


def _drowned(w, x, z) -> np.ndarray:
    """Which of these points are in open water, where only a mangrove roots: what a scan or the satellite took for a tree there is a mast, a pile or a
    crane, or a crown on the bank that reaches over the water."""
    out, done = np.zeros(len(x), bool), np.zeros(len(x), bool)
    for r, g in enumerate(w.grids[:3]):
        m = g.contains(x, z) & ~done
        done |= m
        wet, cover = w.data.get("wet", {}).get(r), w.data["covers"][r]
        if wet is None or not m.any():
            continue
        out[m] = g.sample(wet.astype(np.float32), x[m], z[m], 0) > .5
        if cover is not None:
            c = Grid(g.half, cover.shape[0], g.cx, g.cz)
            out[m] &= c.sample(cover, x[m], z[m], 0) != 95
    return out


def _downtown(w, g, h, quarter) -> np.ndarray:
    """Cells of a town, eight metres broad, that are mostly street, track, bridge or house: a street on two levels, a railway on stilts and
    the foot of a tower all stand as high over the laser's ground as a wood does, and downtown closed with one."""
    f = replace(g, n=g.n * 4)
    near = [q for q in w.data["mid"].get("segment", []) if q.geom.geom_type in ("LineString", "MultiLineString")]
    lines = [(q.geom.buffer((surface.width_of(q) if q.props.get("subtype") == "road" else 5) / 2 + 1.5), 1) for q in near
             if q.props.get("class") in surface.CARRIAGE or q.props.get("subtype") == "rail" and surface.raised(q)]
    solid = [(q.geom, 1) for q in w.data["mid"].get("building", []) if q.geom.geom_type in ("Polygon", "MultiPolygon")]
    if not solid:
        return np.zeros((g.n, g.n), bool)
    taken = (surface.rasterize(lines + solid, f) > 0).reshape(g.n, 4, g.n, 4).mean((1, 3))
    return (quarter > .15) & ((taken > .4) | (h > 32) | (taken > .15) & (h > 20))


def _trees(w: World):
    rng = np.random.default_rng(7)
    g0, g1 = w.grids[0], w.grids[1]
    scans, covers = w.data["scans"], w.data["covers"]
    here = flora.at(w.frame.lat, w.frame.lon)
    fl = trees.growing(here, w.origin_elevation)
    foot = [(p, 1) for p, _, _ in w.data.get("footprints", [])]
    built = [surface.rasterize([(p.buffer(0.8 if r == 0 else 0), v) for p, v in foot], g, all_touched=r == 0) > 0 for r, g in enumerate(w.grids[:2])]
    # what a laser saw over a bridge or far out on the water is a deck, its cables and the ships beneath
    decks = [(b.outline.buffer(5 + np.clip((b.y - b.low).max() / 5, 0, 13)), 1) for b in w.data.get("bridges") or [] if b.outline is not None and (b.y - b.low).max() > 4]
    decks += [(b.outline.buffer(1), 1) for b in w.data.get("bridges") or [] if b.outline is not None and (b.y - b.low).max() <= 4]  # and through a low one none grows
    decks += [(q, 1) for b in w.data.get("bridges") or [] for q in spans.feet(b)] + [(q, 1) for q in elevated.over(w)] + [(q, 1) for q in greatwall.strip(w) + necropolis.feet(w) + teocalli.courts(w) + chandi.garden(w)]
    houses = ndimage.gaussian_filter(built[1].astype(np.float32), 5)
    quarter = ndimage.gaussian_filter(built[1].astype(np.float32), 450 / g1.cell)  # (before decks and water, where no tree stands either, are counted in)
    # a lodge and its cabins stand among the trees of the wood that was there: only a village plants limes and maples
    woods = None if covers[1] is None else ndimage.gaussian_filter((covers[1] == 10).astype(np.float32), 180 / g1.cell)
    homes = np.array([p.centroid.coords[0] for p, _ in foot]).reshape(-1, 2)
    for r, g in enumerate(w.grids[:2]):
        wet = (w.data.get("wet") or {}).get(r)
        if decks:
            built[r] |= surface.rasterize(decks, g) > 0
        if wet is not None:
            built[r] |= ndimage.distance_transform_edt(wet) * g.cell > max(4, .8 * g.cell)
            if r == 0 and embank.standing(w) and (level := embank._flood(w, g)) is not None:  # nor in the river's bed, at the foot of its quay
                built[r] |= (w.ground[0] < level - .8) & (ndimage.distance_transform_edt(~wet) * g.cell < 6)
    out = []  # x, z, height, crown, kind, and for far ones how far they stand from the next

    def add(T, k):
        out.append(np.column_stack([T[:, :4], k, T[:, 4] if T.shape[1] > 4 else np.zeros(len(T))]).astype(np.float32))

    planted = kerbside.planted(w.place.get("cc"), w.frame.lat, w.frame.lon, fl["town"], w.origin_elevation or 0)
    fl["town"] = (fl["town"] + planted) / 2  # squares and gardens have both what is planted and what comes by itself
    # ground that running water feeds: not far from it, less so for a stream than a river, and not far above it
    wets, shore = [], None  # shore: the low ground of the near ring that high water reaches, where willow scrub stands
    for r, g in enumerate((g0, g1)):
        lev, filled = w.data["water_level"][r], w.data["water_wet"][r]
        level = lev if filled is None else water._spread(lev, filled)
        for kind, reach in (("river", 260), ("stream", 45)):
            shp = [(f.geom.buffer(g.cell * 0.7), 1) for f in w.data["near" if r == 0 else "mid"].get("water", []) if f.props.get("subtype") == kind and f.geom.geom_type != "Point"]
            wet = surface.rasterize(shp, g, all_touched=True) > 0 if shp else np.zeros((g.n, g.n), bool)
            if wet.any():
                d, (ri, ci) = ndimage.distance_transform_edt(~wet, return_indices=True)
                # the map's river can be wider than its water: ask the nearest cell that is wet for the level
                over = ndimage.gaussian_filter(w.ground[r], 1.5) - level[ri, ci]
                if r == 0:
                    shore = np.maximum(0 if shore is None else shore, np.clip(1.6 - d * g.cell / reach, 0, 1) * np.clip(2.6 - over, 0, 1))
                wets.append((g, (np.clip(1.6 - d * g.cell / reach, 0, 1) * np.clip(1.6 - over / 5, 0, 1)).astype(np.float32)))

    def watered(T):
        return np.max([q.sample(a, T[:, 0], T[:, 1], 0) for q, a in wets], 0) if wets else np.zeros(len(T))

    def settled(T):
        """0 in open country to 1 among houses. A park in the middle of a city was planted too, and has the city's trees, not the wood that stood there before."""
        x, z = T[:, 0], T[:, 1]
        town = np.clip(np.maximum(g1.sample(houses, x, z, 0) * 6, np.minimum(g1.sample(quarter, x, z, 0) * 9 - .5, .85)), 0, 1)
        return town if woods is None else town * (1 - trees.wild(T, homes, g1.sample(woods, x, z, 0)))

    usual = {}

    def kinds(T, r, seen):
        sat, g = w.data["sats"][r], w.grids[r]
        if r == 0 and w.data.get("aerial") is not None:  # fine enough to tell one crown from the next
            sat, g = w.data["aerial"], replace(g, n=w.data["aerial"].shape[0])
        dark = None
        if sat is not None and len(T):
            if r not in usual:
                usual[r] = [ndimage.gaussian_filter(np.asarray(sat, np.float32).sum(-1), 2 / g.cell)]
            v = g.sample(usual[r][0], T[:, 0], T[:, 1])
            if len(usual[r]) == 1:  # needles are darker than leaves, but how dark either looks changes from one picture to the next
                usual[r] += [np.median(v), max(np.ptp(np.percentile(v, (10, 90))), .25 * np.median(v))]
            dark = np.clip(.5 + (usual[r][1] - v) / usual[r][2], 0, 1)
        up = trees.by_height(here, w.origin_elevation + w.height(T[:, 0], T[:, 1]))
        street = None
        if r == 0:
            i, j = (np.clip(np.rint(v).astype(int), 0, g0.n - 1) for v in g0.rc(T[:, 0], T[:, 1]))
            street = planted * (np.isin(w.data["classes"][0][::2, ::2][i, j], (surface.ASPHALT, surface.PAVING)) & (settled(T) > .3))[:, None]
        return trees.species(T, up, watered(T), settled(T), dark, rng, seen, street)

    measured, far = 0, {}
    for r, g in enumerate((g0, g1)):
        s = scans[r]
        if s is None:
            continue
        h = s.surface - s.ground
        mask = (h > 2.4) & ~built[r] & (s.veg > (0.12 if r == 0 else 0.0))
        pool = w.data.get("wet", {}).get(r)
        if pool is not None:  # a bridge sends the laser back from as high as a wood does, and only mangroves (95) stand in the water
            mask &= ~ndimage.binary_erosion(pool, iterations=max(1, int(9 / g.cell))) | (covers[r] == 95 if covers[r] is not None else False)
        if r == 0:
            mask = ndimage.binary_opening(mask, iterations=1)
        else:
            mask &= (covers[1] == 10) | (h > 4) if covers[1] is not None else True
            flown = _flown(s)
            if (w.data.get("canopy") or [None] * 3)[r] is not None and not flown.all():  # the survey stops at a county line; past it the canopy map knows
                H, share = _leaves(w, r)
                h, mask = np.where(flown, h, H), np.where(flown, mask, np.where(built[r], 0, share))
        if r:
            far[r] = h, np.where(g0.contains(*g.centres()) | _downtown(w, g, h, quarter), 0, mask).astype(np.float32)  # (a share of it, past the survey's edge)
            continue
        T = trees.from_canopy(g, h, mask, 2.6)
        measured += len(T)
        if len(T):
            k = kinds(T, r, 2)
            # the crowns as drawn must cover what the laser saw covered; small holes in a crown are the laser's, not the wood's
            over = ndimage.maximum_filter(h, 3) * ndimage.binary_closing(mask, np.ones((3, 3)))
            T, k = trees.several(T, k, g, over, rng)
            more = trees.gaps(T, g, over, (over > 2.6) & ~built[r], rng)
            if len(more):
                T, k = np.vstack([T, more]), np.concatenate([k, kinds(more, r, 1)])
            if shore is not None:
                low = trees.scrub(g, np.where(built[r], 0, h), s.veg, shore, rng)
                T, k = np.vstack([T, low]), np.concatenate([k, np.full(len(low), trees.WILLOW)])
            add(T, k)
    # woods beyond the scan, as tall as the canopy map says
    seen, leaves = 0, w.data.get("canopy") or [None] * 3
    faces = w.data.get("cliff") or {}
    for r, g in enumerate(w.grids[:3]):
        if leaves[r] is None or (r < 2 and scans[r] is not None):
            continue
        h, share = _leaves(w, r)
        if r < 2:
            share = np.where(built[r], 0, share)
        if faces.get(r) is not None:  # woods climb rock by its ledges, where the map saw them, until it is too steep to root in
            share = np.where(faces[r], share * np.clip((2.7 - np.hypot(*np.gradient(w.ground[r], g.cell))) / 1.1, 0, 1), share)
        if r:
            share = np.where(w.grids[r - 1].contains(*g.centres()), 0, share)
        if r:
            far[r] = h, np.where(np.hypot(*g.centres()) > 10000, 0, share)
            continue
        T = trees.from_canopy(g, h, share > 0, 2.6)
        if len(T):
            k = kinds(T, r, 1)
            T, k = trees.several(T, k, g, h, rng)
            more = trees.gaps(T, g, h, share > 0, rng)
            if len(more):
                T, k = np.vstack([T, more]), np.concatenate([k, kinds(more, r, 1)])
            add(T, k)
            seen += len(T)
    rings = [(w.grids[r], h, share, trees.apart(w.grids[r], w.ground[r], np.where(share > .3, h, 0), float(w.height(0, 0)[0]) + 12)) for r, (h, share) in far.items()]
    for r, T in zip(far, trees.spread(rings, int(np.clip(290000 - sum(map(len, out)), 120000, 230000)), rng) if rings else []):
        if len(T):
            add(T, kinds(T, r, 1))
        if r < 2 and scans[r] is not None:
            measured += len(T)
        else:
            seen += len(T)
    if measured:
        w.note("trees", "surveyed", "USGS LiDAR", f"{measured:,} with their own place, height and crown; species is inferred")
    if seen:
        w.note("woodland", "surveyed", canopy.CREDIT[0], f"{seen:,} trees where the canopy map has them, as tall as it says; species is inferred")
    low = _maquis(w, built, fl, rng)
    if len(low):
        add(low[:, :4], low[:, 4])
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
        k = np.where(shrub, trees.NAMES.index(fl["low"]), kinds(P, r, 0))
        h, cr = trees.full_size(k, fl, rng, np.where(shrub, 0, P[:, 2] * g.sample(steep.astype(np.float32), P[:, 0], P[:, 1], 1)) if r else None)
        add(np.column_stack([P[:, :2], h, cr, np.where(shrub, 0, np.sqrt(P[:, 2])) if r else np.zeros(len(P))]), k)
        invented += len(P)
    if invented:
        w.note("woodland", "inferred", "ESA WorldCover", f"{invented:,} trees scattered where the satellite saw forest; species and heights are inferred")
    if (heads := pillars.crowned(w, out, rng)) is not None:
        out.append(heads.astype(np.float32))
    if not out:
        w.data["trees"] = np.zeros((0, 12), np.float32)
        return
    T = np.vstack(out).astype(np.float32)
    clings = np.zeros(len(T), bool)  # (a wood that was met on a steep slope is one, whatever the map calls it: steepwood.py)
    for r, held in reversed(list((w.data.get("steepwood") or {}).items())):
        m = w.grids[r].contains(T[:, 0], T[:, 1])
        clings[m] = w.grids[r].sample(held.astype(np.float32), T[m, 0], T[m, 1], 0) > .4
    # from the air a cliff's own edge passes for a tree as tall as the drop: nothing roots in a face, and on a steep slope less is tree than it seems
    lean = np.hypot(*(w.height(T[:, 0] + 2 * a, T[:, 1] + 2 * b) - w.height(T[:, 0] - 2 * a, T[:, 1] - 2 * b) for a, b in ((1, 0), (0, 1)))) / 4
    T[:, 2] = np.where(clings, T[:, 2], np.maximum(T[:, 2] - 1.6 * np.maximum(lean - .5, 0), np.minimum(T[:, 2], 1.8)))
    # outside a wood, what looks like a tree on a steep slope is as often the shadow of a ledge; and a broad crown there would stand half in the hill
    open_ = np.ones(len(T), bool)
    for r, g in reversed(list(enumerate(w.grids[:3]))):
        if covers[r] is not None:
            m, c = g.contains(T[:, 0], T[:, 1]), Grid(g.half, covers[r].shape[0], g.cx, g.cz)
            open_[m] = ~np.isin(c.sample(covers[r], T[m, 0], T[m, 1], 0), (10, 95))
    open_ &= ~clings
    about = np.max([np.abs(w.height(T[:, 0] + 8 * a, T[:, 1] + 8 * b) - w.height(T[:, 0], T[:, 1])) for a, b in ((1, 0), (.7, .7), (0, 1), (-.7, .7), (-1, 0), (-.7, -.7), (0, -1), (.7, -.7))], 0)
    stays = ~open_ | (about < 5 + 3 * rng.random(len(T)))
    if scans[0] is None:  # and on an ocean's cliffs, of which no laser says so, it is the shadow of a tussock
        stays &= ~(open_ & exposed.blown(w, T[:, 0], T[:, 1], built, rng))
    T, lean, open_, clings = T[stays], lean[stays], open_[stays], clings[stays]
    slim = np.where(open_, np.clip(1.4 - .8 * lean, .4, 1), 1)
    T[:, 2:4] *= slim[:, None]
    most = np.where(clings, steepwood.CLING, np.where(open_, .6, 1.05))
    T = T[lean < most + .5 * rng.random(len(T))]
    T = T[~_drowned(w, T[:, 0], T[:, 1])]
    near = g0.contains(T[:, 0], T[:, 1])
    roads = [(q, surface.width_of(f) / 2) for f in w.data["near"].get("segment", []) if f.props.get("subtype") == "road" and f.props.get("class") in surface.CARRIAGE and not surface.raised(f)
             for q in getattr(f.geom, "geoms", [f.geom]) if q.length > 2]
    hard = np.isin(w.data["classes"][0], (surface.ASPHALT, surface.PAVING)).astype(np.float32)
    own, named = kerbside.mapped(w.data["near"].get("land", []))
    pick, share = kerbside.streets(roads, own, named, planted, rng)
    lined = kerbside.line_up(T[near, :5], roads, lambda x, z: w.data["fine"].sample(hard, x, z, 0) > .5, pick, share, own, named, rng).astype(np.float32)
    if len(own):
        w.note("mapped trees", "mapped", "Overture Maps", f"{len(own):,} where the map has them, {int((named >= 0).sum()):,} with their kind and {int(np.isfinite(own[:, 2]).sum()):,} with a height or girth; the rest take the kind of their street")
    r, c = (np.clip(np.rint(v).astype(int), 0, g0.n - 1) for v in g0.rc(lined[:, 0], lined[:, 1]))
    lined = lined[~built[0][r, c]]
    if roads:  # nothing grows in the road itself
        lane = shapely.STRtree([q.buffer(half + .3) for q, half in roads])
        lined = np.delete(lined, np.unique(lane.query(shapely.points(lined[:, 0], lined[:, 1]), predicate="intersects")[0]), 0)
    T = np.vstack([T[~near], np.column_stack([lined, np.zeros(len(lined))])]).astype(np.float32)
    if not len(T):
        w.data["trees"] = np.zeros((0, 12), np.float32)
        return
    T = trees.no_taller(T, T[:, 4].astype(int), float(np.max(fl["tall"])), np.clip(g1.sample(houses, T[:, 0], T[:, 1], 0) * 6, 0, 1), rng, library.giants(here, w.origin_elevation))
    N = T[g0.contains(T[:, 0], T[:, 1])]
    if len(N):
        U, k = trees.undergrowth(N, N[:, 4].astype(int), watered(N), rng)
        r, c = (np.clip(np.rint(v).astype(int), 0, g0.n - 1) for v in g0.rc(U[:, 0], U[:, 1]))
        ground = w.data["classes"][0][::2, ::2][r, c]
        ok = ~built[0][r, c] & ~np.isin(ground, (surface.ASPHALT, surface.PAVING, surface.BED, surface.SNOW, surface.PITCH)) & ~suburb.mown(w, U[:, 0], U[:, 1])
        T = np.vstack([T, np.column_stack([U, k, np.zeros(len(U))])[ok]]).astype(np.float32)
        w.note("undergrowth", "invented", "", f"{int(ok.sum()):,} saplings and tall shrubs under the near trees, where no survey sees")
    T = suburb.in_strips(w, T[~(falls.struck(w, T[:, 0], T[:, 1], T[:, 3]) | geysers.struck(w, T[:, 0], T[:, 1]))])
    T = T[~(_through_floor(w, T) | plants.salted(w, T[:, 0], T[:, 1]) | _in_the_stream(w, T) | ghats.covers(w, T[:, 0], T[:, 1]))]
    if not len(T):
        w.data["trees"] = np.zeros((0, 12), np.float32)
        return
    y = w.height(T[:, 0], T[:, 1])
    snow = np.zeros(len(T), bool)
    for r, g in reversed(list(enumerate(w.grids))):
        m = g.contains(T[:, 0], T[:, 1])
        k = w.data["classes"][r]
        i, j = (np.clip(np.rint(v).astype(int), 0, g.n - 1) for v in g.rc(T[m, 0], T[m, 1]))
        snow[m] = (k[::2, ::2] if r == 0 else k)[i, j] == surface.SNOW
        if r:  # a whole grove on a steep slope would stand half in it and half in the air: one tree of it does stand there
            gz, gx = np.gradient(w.ground[r], g.cell)
            one = np.zeros(len(T), bool)
            one[m] = (T[m, 5] > 0) & (np.hypot(gx, gz)[i, j] > .7)
            T[one, 3], T[one, 5] = np.minimum(T[one, 3], .42 * T[one, 2]), 0
        if r:  # a grove on a slope is let into it, so that its lower side does not hang
            gz, gx = np.gradient(w.ground[r], g.cell)
            y[m] -= np.minimum(T[m, 2] * .25, np.hypot(gx, gz)[i, j] * T[m, 5] * .28)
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
        q = 1.42 * q  # (a leaf is paler than its crown, a good part of which lies in its own shade)
        green = np.clip((q[:, 1] - np.maximum(q[:, 0], q[:, 2])) / 0.02, 0, 1)[:, None]
        q = np.clip(q, 0.01, 0.14)
        col[m] = col[m] * (1 - 0.65 * green) + q * 0.65 * green
    cast, held, tally = library.cast(T[:, :4], T[:, 4].astype(int), here, w.origin_elevation + y, watered(T), settled(T), rng)
    w.data["library"], w.data["tree_names"] = held, tally
    if tally:
        few = [f"{n} {s:.0%}" for n, s in list(tally.items())[:8] if s >= .02]
        lone = [n for n, s in tally.items() if s >= .02 and not library.stand_in(n)]
        w.note("species", "inferred", "RESOLVE ecoregions, Kew's checklist", "most of what is in sight: " + ", ".join(few) + (f"; no finished model yet, so drawn by outline: {', '.join(lone)}" if lone else ""))
    P, i = library.grown(T[:, :4], cast, held, T[:, 5] == 0, rng)
    r, c = (np.clip(np.rint(v).astype(int), 0, g0.n - 1) for v in g0.rc(P[:, 0], P[:, 1]))
    free = ~built[0][r, c] & ~np.isin(w.data["classes"][0][::2, ::2][r, c], (surface.ASPHALT, surface.PAVING, surface.BED, surface.PITCH))
    keep = free | (np.arange(len(P)) < len(T)) | ~g0.contains(P[:, 0], P[:, 1])
    P, i = P[keep], i[keep]
    P = trees.elbow_room(P, T[i, 4].astype(int), T[i, 5] == 0)
    roads = [(q, surface.width_of(f) / 2 + (1.4 if f.props.get("country") else .3)) for f in w.data["near"].get("segment", [])
             if f.props.get("subtype") == "road" and f.props.get("class") in surface.CARRIAGE and not surface.raised(f)
             for q in getattr(f.geom, "geoms", [f.geom]) if q.length > 2] + suburb.kept_clear(w) + paving.trodden(w)
    P = trees.off_road(P, T[i, 5] == 0, roads)
    lines = [q.geom.buffer(.22) for q in w.data["near"].get("infrastructure", []) if q.props.get("class") in ("wall", "retaining_wall", "city_wall") and q.geom.geom_type in ("LineString", "MultiLineString")]  # (cypresses stood on top of the wall opposite the Colosseum)
    P = trees.off_walls(P, T[i, 5] == 0, [p for p, _ in foot] + lines, roads)
    if stones := w.data.get("setts"):  # which are broader than the street where they round its corners
        P[(T[i, 5] == 0) & shapely.contains_xy(shapely.union_all(stones), P[:, 0], P[:, 1]), 3] = 0
    for q in w.data.get("minster") or []:  # a trunk behind a porch pushes tufts of leaves through its stone
        P[shapely.contains_xy(q, P[:, 0], P[:, 1]), 3] = 0
    P, i = P[P[:, 3] > 0], i[P[:, 3] > 0]
    P, i = outskirts.lined(w, P, i)
    if foot:  # past the near ring the houses lie on squares of eight metres, and a tree set down beside one of those came up through a roof
        off = np.flatnonzero(~g0.contains(P[:, 0], P[:, 1]))
        off = off[np.unique(shapely.STRtree([p for p, _ in foot]).query(shapely.points(P[off, 0], P[off, 1]), predicate="dwithin", distance=.8)[0])]
        P, i = np.delete(P, off, 0), np.delete(i, off)
    in_it = _in_the_stream(w, P)  # those that were moved off a road, down its bank
    P, i = P[~in_it], i[~in_it]
    lift = w.height(P[:, 0], P[:, 1]) - w.height(T[i, 0], T[i, 1]) + embank.sunk(w, P[:, 0].astype(float), P[:, 1].astype(float))
    w.data["trees"] = np.column_stack([P[:, 0], y[i] + lift, P[:, 1:], T[i, 4], col[i], T[i, 5], snow[i], cast[i]]).astype(np.float32)


def _stands(w: World) -> list[list]:
    """Where somebody stands to look: x, z, eye height, and which way, compass degrees or None. First where the photo was taken or the place was asked for."""
    if w.look is None and w.data.get("views"):
        first = []
    else:
        first = [[0.0, 0.0, round(w.footing(0, 0) + 1.65, 2), w.look]]
    return first + [[v["x"], v["z"], v["y"], v["yaw"]] for v in w.data.get("views") or []]


def _through_floor(w, T: np.ndarray) -> np.ndarray:
    """Which saplings and bushes (x, z, height, ...) would come up through a floor a place was told to have. A tree stands in a hole in the paving; a bush needs a bed."""
    told, g = w.data.get("floored"), w.grids[0]
    out = np.zeros(len(T), bool)
    if told is not None and len(T):
        low = np.nonzero((T[:, 2] < 2.5) & g.contains(T[:, 0], T[:, 1]))[0]
        r, c = (np.clip(np.rint(v).astype(int), 0, g.n - 1) for v in g.rc(T[low, 0], T[low, 1]))
        out[low] = told[r, c]
    return out


def _in_the_stream(w, T: np.ndarray) -> np.ndarray:
    """Which trees (x, z, ...) would stand in more than half a metre of water: a crown over a river belongs to a trunk on its bank. (A mangrove does stand there.)"""
    g, wet, level = w.grids[0], (w.data.get("water_wet") or [None])[0], (w.data.get("water_level") or [None])[0]
    out = np.zeros(len(T), bool)
    if wet is None or level is None or not len(T):
        return out
    m = np.flatnonzero(g.contains(T[:, 0], T[:, 1]))
    r, c = (np.clip(np.rint(v).astype(int), 0, g.n - 1) for v in g.rc(T[m, 0], T[m, 1]))
    out[m] = wet[r, c] & (level[r, c] - w.ground[0][r, c] > .5)  # (right behind a quay's wall it is dry, though dug away: such a tree stands on the quay, see embank.sunk; before the wall it stands in the water)
    out[m] |= ~wet[r, c] & embank.afoot(w, T[m, 0].astype(float), T[m, 1].astype(float))
    if (cover := (w.data.get("covers") or [None])[0]) is not None and cover.shape == wet.shape:
        out[m] &= cover[r, c] != 95
    return out


def _part(w: World):
    """Nobody takes a picture of the bush in front of the lens. Of what no laser measured, what stands in front of a
    viewpoint keeps below the knee for ten metres, and where the ground falls away, below the line of sight for longer."""
    w.data["stands"] = _stands(w)
    T = w.data["trees"]
    if w.data["scans"][0] is not None or not len(T):
        return
    from scipy.spatial import cKDTree
    keep, fronts, mapped = np.ones(len(T), bool), w.data.get("beheld") or {}, np.zeros(len(T), bool)
    if fronts and (on := [f.geom.coords[0][:2] for f in w.data.get("near", {}).get("land", []) if f.props.get("class") == "tree" and f.geom.geom_type == "Point"]):
        mapped = cKDTree(on).query(T[:, [0, 2]])[0] < 3
    for x, z, eye, yaw in w.data["stands"]:
        dx, dz = T[:, 0] - x, T[:, 2] - z
        c = np.hypot(dx, dz)
        d = np.maximum(c - T[:, 4], 0)
        off = np.abs((np.degrees(np.arctan2(dx, -dz)) - (yaw or 0) + 180) % 360 - 180) - np.degrees(T[:, 4] / c.clip(1))
        falls = np.clip((eye - 1.65 - T[:, 1]) / d.clip(1) / .15, 0, 1)
        most = np.maximum(eye - np.maximum(1.1, .42 * c) - T[:, 1], .5 + np.maximum(d - 10, 0) * (.5 - .4 * falls))
        keep &= ~((d < 24 + 26 * falls) & ((off < 50) | (yaw is None) | (d < 2.5)) & (T[:, 3] > most))
        if (x, z) in fronts:  # nor does one stand before the doors of a cathedral that nobody has mapped there: a square is what lies between
            (top, _, wide), c0 = fronts[x, z], np.hypot(dx, dz)
            far = float(np.hypot(top[0] - x, top[2] - z))
            if wide > 25:
                aside = np.abs((np.degrees(np.arctan2(dx, -dz)) - math.degrees(math.atan2(top[0] - x, z - top[2])) + 180) % 360 - 180)
                keep &= ~((c0 < far) & (aside < .36 * wide) & (T[:, 3] > 2.5) & ~mapped)
    w.data["trees"] = T[keep]


def carve(w: World, low: np.ndarray, at: tuple[float, float]) -> None:
    """Take the near ground down by `low` where a photo taken from `at` saw over it, and make its faces and colours again."""
    g = w.grids[0]
    w.data.setdefault("stood", []).append(at)
    w.ground[0] = (w.ground[0] - low).astype(np.float32)
    cliffs.find(w)
    _classes(w)
    cliffs.skin(w)
    T = w.data["trees"]
    if len(T):
        m = g.contains(T[:, 0], T[:, 2], g.cell)
        T[m, 1] -= g.sample(low, T[m, 0], T[m, 2])
    _tops(w)
    w.note("the brink", "inferred", "your photo", f"the ground was taken down by up to {low.max():.0f} m near the camera, where the photo sees over it")


def restand(w: World) -> None:
    """The buildings again, now that a photo has shown some of them (w.data["fronts"], fronts.py)."""
    told = fronts.merge(w)
    lots = w.data.setdefault("lots", {})  # the ground under what is not to stand there
    lots.update({k: p for (p, _, _), k in zip(w.data["footprints"], w.data["footprint_keys"]) if told.get(k, {}).get("gone")})
    w.data["lots"] = {k: p for k, p in lots.items() if told.get(k, {}).get("gone")}
    about = {"roof shapes and heights", "building heights", "building outlines", "churches, palaces, towers and other landmarks", "facades", "shop names", "fronts", "buildings taken away", "tall buildings farther off"}
    w.receipt = [r for r in w.receipt if r["part"] not in about]
    stood = [(s["is_"], s["g"].bounds) for s in w.data.get("sheer") or [] if "g" in s]
    B.raise_all(w, lambda _: None)
    if stood != [(s["is_"], s["g"].bounds) for s in w.data.get("sheer") or [] if "g" in s]:  # spires, slanted tops and domes are drawn with the bridges: those of a house that is gone go with it
        old = len(w.receipt)
        spans.raise_all(w)
        new = {r["part"] for r in w.receipt[old:]}
        w.receipt = [r for i, r in enumerate(w.receipt) if i >= old or r["part"] not in new]
    painted, counted = sum("wall" in t for t in told.values()), sum("bay" in t for t in told.values())
    lower, gone = sum("height" in t for t in told.values()), len(w.data["lots"])
    if painted:
        w.note("fronts", "inferred", "your photo", f"{painted} in the photo have the colour it shows, and {counted} its windows, as many and as tall as it was possible to count")
    if gone or lower:
        w.note("buildings taken away", "inferred", "your photo", f"{gone} are left out, and {lower} made as tall as the photo shows them")
    _tops(w)


def _parted(w: World) -> list[tuple]:
    """Outlines and heights of the parts, lowest first, of buildings that skyline.py raises whole."""
    low = {k for k, (_, h, _) in zip(w.data["footprint_keys"], w.data["footprints"]) if h <= 1.5}
    return sorted(((f.geom, float(f.props["height"])) for f in w.data["near"].get("building_part") or [] if f.props.get("building_id") in low and (f.props.get("height") or 0) > 6), key=lambda q: q[1])


def _sheds(rise: np.ndarray, known: np.ndarray, cell: float) -> np.ndarray:
    """Where the laser met a flat lid some metres up that is on no map: a shed over the pavement, a tent, a stage. Nobody builds it here, and it hides
    nothing: St. Patrick's was being mended in the year of the flight, and the builder took it that its doors could not be seen from Fifth Avenue."""
    n = max(int(round(2 / cell)), 1)
    size, r = 2 * n + 1, np.asarray(rise, np.float64)
    rough = np.sqrt(np.maximum(ndimage.uniform_filter(r * r, size) - ndimage.uniform_filter(r, size) ** 2, 0))
    flat = (rise > 2.4) & (rise < 12) & ~known & (rough < .5)  # (no crown is as level)
    of, many = ndimage.label(ndimage.maximum_filter(flat, 3))
    if not many:
        return np.zeros(rise.shape, bool)
    large = np.concatenate([[False], np.bincount(of.ravel(), flat.ravel(), many + 1)[1:] * cell ** 2 > 40])
    core = large[of] & flat
    if not core.any():
        return core
    lid = ndimage.maximum_filter(np.where(core, rise, 0), 4 * n + 1)
    return (lid > 0) & ~known & (rise < lid + .8)


def _tops(w: World):
    """Ground plus everything standing on it, for the solver and for sky visibility."""
    w.top = [a.copy() for a in w.ground]
    from . import skyline
    great = skyline.shell(w)
    for r, g in enumerate(w.grids[:2]):
        s = w.data["scans"][r]
        if s is not None:
            x, z = g.centres()
            top = s.surface - w.origin_elevation - geo.drop(x * x + z * z)
            ok = (s.surface - s.ground > 1.5)
            if r == 0 and w.data.get("footprints"):
                deck = bridges.deck_height(w, x, z) if w.data.get("bridges") else np.full(x.shape, np.nan)
                ok &= ~_sheds(top - w.ground[r], (surface.rasterize([(p, 1) for p, _, _ in w.data["footprints"]], g) > 0) | ndimage.maximum_filter(np.isfinite(deck), 5), g.cell)
            w.top[r] = np.where(ok, np.maximum(top, w.ground[r]), w.ground[r]).astype(np.float32)
        mesh = w.data.get("buildings")
        if mesh:
            shp = [(p, i + 1) for i, (p, _, _) in enumerate(w.data["footprints"])]
            by = {sp[0]: sp[7] for sp in mesh["spans"]}
            tops = np.array([0.0, *(by.get(key, -1e9) for key in w.data["footprint_keys"])], np.float32)
            lab = surface.rasterize(sorted(shp, key=lambda q: tops[q[1]]), g, np.int32)  # where one is drawn over another the higher is what one sees: Cologne's station under its own train shed
            if s is None:
                roof = solid.roofs(np.asarray(mesh["position"], float), np.asarray(mesh["index"]).reshape(-1, 3), g)  # a tower on a house is no wider than it is
                flat = np.where(np.isfinite(roof), np.minimum(roof, tops[lab]), tops[lab])
                w.top[r] = np.where(lab > 0, np.maximum(w.top[r], flat), w.top[r])
            if s is None and r == 0 and (high := _parted(w)):  # a cathedral that is raised whole from its parts leaves only its floor among the houses
                on = surface.rasterize(high, g, np.float32)
                w.top[r] = np.where(on > 0, np.maximum(w.top[r], on + w.ground[r]), w.top[r]).astype(np.float32)
        if great is not None:  # (a flight may have missed it: over the Mall none is let)
            w.top[r] = np.fmax(w.top[r], solid.roofs(*great, g)).astype(np.float32)
        from . import things
        if (told := things.shell(w)) is not None:  # nobody finds the best view from inside a tower that was told in parts
            w.top[r] = np.fmax(w.top[r], solid.roofs(*told, g)).astype(np.float32)
        if s is None and w.data.get("bridges"):
            x, z = g.centres()
            deck = bridges.deck_height(w, x, z)
            w.top[r] = np.where(np.isfinite(deck), np.fmax(w.top[r], deck), w.top[r]).astype(np.float32)
        if s is None and len(w.data["trees"]):
            T = w.data["trees"]
            m = g.contains(T[:, 0], T[:, 2], g.cell) & (T[:, 4] > g.cell * 0.4)
            rr, cc = g.rc(T[m, 0], T[m, 2])
            np.maximum.at(w.top[r], (np.rint(rr).astype(int), np.rint(cc).astype(int)), (T[m, 1] + T[m, 3] * 0.9))
        if w.data.get("lots"):
            bare = surface.rasterize([(p.buffer(g.cell), 1) for p in w.data["lots"].values()], g) > 0
            w.top[r] = np.where(bare, w.ground[r], w.top[r]).astype(np.float32)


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


def _standing(w: World):
    """A survey counts a fountain, a plinth or an obelisk's foot as ground, for they are solid: where the map has one, the ground is that round about it."""
    g, h = w.grids[0], w.ground[0]
    stands = []
    for f in w.data["near"].get("infrastructure", []):
        t = dict(f.props.get("source_tags") or [])
        if (f.props.get("class") in ("fountain", "artwork", "monument", "obelisk", "statue") or t.get("amenity") == "fountain" or t.get("historic") in ("memorial", "monument")) and f.geom.area < 900:
            stands.append(f.geom.buffer(2.5 if f.geom.area > 0 else 2))
    stands += [f.geom.buffer(2) for f in w.data["near"].get("water", []) if f.props.get("class") == "fountain" and 0 < f.geom.area < 900]
    if not stands:
        return
    on = surface.rasterize([(q, 1) for q in stands], g) > 0
    if on.any() and on.mean() < .2:
        low = fill(np.where(on, np.nan, h))
        w.ground[0] = np.where(on & (np.abs(h - low) > .35), low, h).astype(np.float32)


LUMP = 2.5  # metres that the ground under a house stands over all the ground round it, before it is the house


HEAPED = re.compile(r"pyramid|pir[aá]mide|\bmounds?\b|mont[ií]culo|tumul|\bbarrow\b|ziggurat|zigurat|stupa|dagoba|\bkofun\b|古墳|金字塔|\bfort(ress|aleza|ezza|eresse)?\b|festung|bastion|castillo|castle|citadel|ciudadela|\bruin|templo mayor|huaca|هرم", re.I)


def _raised(w: World) -> list:
    """The buildings whose ground a survey may have got wrong. Not those that are ground themselves, a pyramid, a burial mound or a fort, nor what stands among ruins."""
    old = [f.geom for k in ("land_use", "land", "infrastructure") for f in w.data["near"].get(k, []) if f.props.get("class") in ("archaeological_site", "ruins", "archaeological", "fort", "castle") and f.geom.area > 0]
    old = shapely.unary_union(old) if old else None
    out = []
    for f in w.data["near"].get("building", []):
        t = dict(f.props.get("source_tags") or [])
        if HEAPED.search(f.name or "") or f.props.get("class") in ("ruins", "fort", "castle", "bunker", "stupa") or t.get("historic") in ("archaeological_site", "ruins", "fort", "castle", "tomb", "pyramid") or old is not None and old.contains(f.geom.centroid):
            continue
        out += [q for q in getattr(f.geom, "geoms", [f.geom]) if q.geom_type == "Polygon"]
    return out


def _under(g: Grid, h: np.ndarray, shapes: list) -> tuple[np.ndarray, int]:
    """The ground without the great buildings that a survey took for hills. A laser's program tells roof from ground by its edges, and a dome,
    a spire or a shell has none that it knows: there was a hill 23 m high in the Sagrada Familia, and one of 14 m came out of the Sydney Opera House."""
    h, done = h.copy(), 0
    for p in shapes:
        if p.area < 120 or not p.is_valid:
            continue
        a, b, c, d = p.bounds
        (r0, r1), (c0, c1) = ((int(np.clip(v, 0, g.n)) for v in q) for q in zip(g.rc(a - 45, b - 45), g.rc(c + 45, d + 45)))
        s = np.s_[r0:r1, c0:c1]
        if min(h[s].shape) < 8:
            continue
        x, z = (q[s] for q in g.centres())
        inn = shapely.contains_xy(p, x, z)
        off = ndimage.distance_transform_edt(~inn) * g.cell
        near = (off > 0) & (off < 4)
        if inn.sum() < 20 or near.sum() < 8 or np.percentile(h[s][inn], 98) - np.percentile(h[s][near], 95) < LUMP:
            continue
        for wide in (3, 6, 10, 15, 21, 28):  # it runs out past the walls, more or less far
            low, rim = fill(np.where(off < wide, np.nan, h[s])), (off >= wide) & (off < wide + 3)
            if not rim.any() or not (off >= wide + 6).any() or np.percentile((h[s] - fill(np.where(off < wide + 6, np.nan, h[s])))[rim], 98) < 1:
                break
        out = (off < wide) & (h[s] > low + .3)
        h[s] = np.where(out, low, h[s])
        done += 1
    return h, done


def _afloat(w: World):
    """Ships the map keeps among its buildings are no houses while the ground is made: the water goes on beneath them. Gives back what puts them back."""
    kept = {k: w.data[k]["building"] for k in ("near", "mid") if w.data[k].get("building")}
    for k, all_ in kept.items():
        hulls = [f.geom for f in all_ if f.geom.geom_type == "Polygon" and ships.afloat(f.props, f.geom)]
        if not hulls:
            continue
        w.data[k]["building"] = [f for f in all_ if not any(f.geom is q for q in hulls)]
        g, h = w.grids[k == "mid"], w.ground[k == "mid"]
        on = surface.rasterize([(q.buffer(4), 1) for q in hulls], g) > 0
        if on.any() and on.mean() < .3:
            w.ground[k == "mid"] = np.where(on, np.minimum(fill(np.where(on, np.nan, h)) - 1.5, h - 1), h).astype(np.float32)
    return lambda: [w.data[k].__setitem__("building", v) for k, v in kept.items()]


PAVED = ("pedestrian", "plaza", "marketplace", "pitch", "track", "stadium")


def _smeared(g: Grid, h: np.ndarray) -> bool:
    """Whether a survey is coarser than it says. One that was only drawn finer has no more in it: each time one looks half as closely there is
    four times as much to see, as on any smooth sheet. Ground that was measured so finely has kerbs, steps and ditches (Sydney 5; London, Paris, Barcelona 2 to 2.7)."""
    land = ndimage.binary_erosion(h > h.min() + 1.5, iterations=max(1, int(20 / g.cell)))
    if land.mean() < .05:
        return False
    a, b, c = (ndimage.gaussian_filter(h.astype(np.float64), q / g.cell)[land] for q in (1.5, 3, 6))
    fine, less = float(np.median(np.abs(a - b))), float(np.median(np.abs(b - c)))
    return less > .002 and less > 3.4 * fine


def _squares(w: World):
    """Squares and playing fields are laid flat. A survey with a point every ten metres or more smears whatever stands round one across
    it, so each becomes one plane, no steeper than the survey can be sure of."""
    done, smeared = 0, w.grids[0].cell <= 1.5 and w.data["scans"][0] is None and np.median(w.data["native"][0]) >= 3 and _smeared(w.grids[0], w.ground[0])
    for r, scope in ((0, "near"), (1, "mid")):
        g, h, nat = w.grids[r], w.ground[r], w.data["native"][r]
        if w.data["scans"][r] is not None or not (np.median(nat) >= 8 or smeared):
            continue
        flat = [f.geom.buffer(2) for k in ("land_use", "land", "infrastructure") for f in w.data[scope].get(k, []) if f.props.get("class") in PAVED and f.geom.area > 0]
        if not flat:
            continue
        built = shapely.unary_union([f.geom for f in w.data[scope].get("building", []) if f.geom.area > 60])
        # a street that opens on a square is not part of it
        whole = shapely.unary_union(flat).difference(built).buffer(-9).buffer(9.5)
        x, z = g.centres()
        tilt = 3.0  # metres such a survey may be out from one side to the other
        moved, on = np.zeros_like(h, float), np.zeros(h.shape, bool)
        for q in getattr(whole, "geoms", [whole]):
            if q.area < max(700, 12 * g.cell**2):
                continue
            m = surface.rasterize([(q, 1)], g) > 0
            if m.sum() < 12:
                continue
            X, Z, y = x[m] - x[m].mean(), z[m] - z[m].mean(), h[m]
            a = np.linalg.lstsq(np.column_stack([X, Z, np.ones_like(X)]), y, rcond=None)[0]
            slope, wide = math.hypot(a[0], a[1]), 2 * math.sqrt(q.area / math.pi)
            if slope > .09:
                continue  # a hillside with a name, not a square
            a[:2] *= max(0.0, 1 - tilt / wide / max(slope, 1e-6))
            moved[m], on = a[2] + a[0] * X + a[1] * Z - y, on | m
            done += r == 0
        if not on.any():
            continue
        # and the ground round about comes along, less and less
        d, at = ndimage.distance_transform_edt(~on, return_indices=True)
        d *= g.cell
        lift = ndimage.gaussian_filter(moved[tuple(at)], 6 / g.cell) * np.clip(1 - d / 70, 0, 1) ** 2
        w.ground[r] = np.where(on, h + moved, h + lift).astype(np.float32)
    if done:
        w.note("squares", "inferred", "Overture Maps", f"{done} squares and playing fields laid level: the survey here is too coarse to show them so")


def _courts(w: World):
    """A paved court between walls is laid level. A survey from the air sees little of its floor, and what it takes for floor at the foot of a tower is
    half wall: Neuschwanstein's lower court lay there as a heap of gravel 8 m high."""
    g, h = w.grids[0], w.ground[0]
    if w.data["scans"][0] is not None or g.cell > 1.5:
        return
    paved = [f.geom for f in w.data["near"].get("land_use", []) if f.props.get("class") in ("pedestrian", "plaza") and f.geom.geom_type == "Polygon" and 150 < f.geom.area < 4000]
    walls = [f.geom for f in w.data["near"].get("building", []) if f.geom.area > 60 and (f.props.get("height") or 9) > 5]
    if not paved or not walls:
        return
    tree, done = shapely.STRtree(walls), 0
    x, z = g.centres()
    for q in paved:
        near = tree.geometries[tree.query(q, predicate="dwithin", distance=4)]
        if not len(near) or q.exterior.intersection(shapely.union_all(near).buffer(4)).length < .45 * q.exterior.length:
            continue
        a, b = (slice(max(int((lo - c + g.half) / g.cell) - 8, 0), int((hi - c + g.half) / g.cell) + 8) for lo, hi, c in ((q.bounds[0], q.bounds[2], g.cx), (q.bounds[1], q.bounds[3], g.cz)))
        X, Z, y = x[b, a], z[b, a], h[b, a]
        on = shapely.contains_xy(q, X, Z)
        floor = on & ~shapely.contains_xy(shapely.union_all(near).buffer(2), X, Z)
        if floor.sum() < 60 or np.ptp(np.percentile(y[floor], (5, 95))) < 1.5:
            continue
        A, keep = np.column_stack([X[floor] - q.centroid.x, Z[floor] - q.centroid.y, np.ones(floor.sum())]), np.ones(floor.sum(), bool)
        for _ in range(12):  # the floor is what most of it agrees on
            k = np.linalg.lstsq(A[keep], y[floor][keep], rcond=None)[0]
            off = np.abs(A @ k - y[floor])
            keep = off <= max(np.quantile(off, .6), .15)
        k[:2] *= min(1, .1 / max(math.hypot(k[0], k[1]), 1e-6))
        k[2] = np.median(y[floor][keep] - A[keep][:, :2] @ k[:2])
        flat = k[0] * (X - q.centroid.x) + k[1] * (Z - q.centroid.y) + k[2]
        t = np.clip(1 - ndimage.distance_transform_edt(~on) * g.cell / 4, 0, 1)
        h[b, a] = (y * (1 - t) + (flat + np.clip(y - flat, -.15, .15)) * t).astype(h.dtype)
        done += 1
    if done:
        w.note("courts", "inferred", "Overture Maps", f"{done} paved courts between walls laid level")


def _houses_off(w: World):
    """A survey from orbit saw a town's roofs and not its streets, thirty metres at a time. What it saw on the average over a quarter is the ground
    and the houses spread out over it, and how much house there is the map and the pictures say: the rest is ground. Only where the quarter
    lies flat enough for its average to mean anything."""
    was, done, core = w.ground[1].copy(), 0.0, None
    for r, seen in sorted((w.data.get("tops") or {}).items(), reverse=True):  # (the wide ring first: the near one is too small to see a downtown's edge)
        g = w.grids[r]
        houses = [(f.geom, max(1, round(2 * tall))) for f in w.data["near" if r == 0 else "mid"].get("building", []) if f.geom.geom_type in ("Polygon", "MultiPolygon")
                  for tall in [f.props.get("height") or f.props.get("seen_height") or 3.2 * (f.props.get("num_floors") or 0) or 7]]
        if len(houses) < 30:
            continue
        V = surface.rasterize(sorted(houses, key=lambda q: q[1]), g).astype(np.float32) / 2
        x, z = g.centres()
        level = w.origin_elevation + geo.drop(x * x + z * z)
        land = (np.abs(seen) > .05).astype(np.float32)
        share = ndimage.gaussian_filter(land, 70 / g.cell)
        mean = lambda a: ndimage.gaussian_filter(a * land, 70 / g.cell) / np.maximum(share, .05)
        bulk = mean(V)
        low = mean(seen) - bulk
        thick = np.clip((bulk - downtown.THICK[0]) / (downtown.THICK[1] - downtown.THICK[0]), 0, 1)
        if thick.any():  # between towers that says nothing
            if core is None:
                core = g, downtown.under(seen, low, land, g.cell)
            low += (core[0].sample(core[1], *np.broadcast_arrays(x, z)) - low) * thick
        if (land == 0).mean() > .02 and np.percentile(low[land > 0], 2) > -6:  # the survey has the sea at nought to the dot
            low = np.maximum(low, .9)  # nobody builds below the tide who has the choice
        gy, gx = np.gradient(low, g.cell)
        town = np.clip((mean((V > 0).astype(np.float32)) - .15) / .12, 0, 1) * np.maximum(np.clip(2 - np.hypot(gx, gy) / .03, 0, 1), thick) * (land > 0)
        town = ndimage.gaussian_filter(town, 12 / g.cell) * land
        h = w.ground[r]
        w.ground[r] = (h + (low - level - h) * town).astype(np.float32)
        if r == 0:
            done = float((town > .5).sum()) * g.cell**2 / 1e4
    if 1 in (w.data.get("tops") or {}):  # and the finer sheet, which lies on the middle ring
        q = w.data["sheet"]
        k = int(round(w.grids[1].cell / q["grid"].cell))
        lift = (w.ground[1] - was)[w.grids[1].window(q["grid"])]
        q["ground"] = (q["ground"] + ndimage.zoom(lift, k, order=1, grid_mode=True, mode="nearest")).astype(np.float32)
    if done > 1:
        w.note("ground under the town", "inferred", "", f"the survey here saw roofs; under {done:.0f} ha the houses' own bulk was taken off it, quarter by quarter")


def _unshade(w: World):
    """The satellite came by in the morning, and cliffs threw their shadows over what lies at their feet. The day it came says where.
    In the finer pictures from the air the shadow of every tree and bank shows, and is found by its look."""
    air, g = w.data.get("aerial"), w.grids[0]
    if air is not None and 2 * g.half / air.shape[0] < 1.5 and len(w.data["near"].get("building", [])) < 40:  # (in a town the streets are painted by rule)
        w.data["aerial"] = surface.sunlit(air, 2 * g.half / air.shape[0])
    sun = surface.passing(w.data.get("passes"), w.frame.lat, w.frame.lon)
    w.data["sat_mid"] = w.data["sats"][1]
    if sun is None:
        return
    high, way = sun
    if high < 8:
        return
    for r in (0, 1):
        sat, cover, tall = w.data["sats"][r], w.data["covers"][r], (w.data.get("canopy") or [None] * 3)
        if sat is None:
            continue
        crown = tall[r].top if r < len(tall) and tall[r] is not None else None
        w.data["sats"][r], w.data["covers"][r] = surface.unshade(sat, cover, w.ground[r], w.grids[r].cell, high, way, crown)


OPEN = {"grassland", "meadow", "scree", "bare_rock", "rock", "shingle", "quarry", "farmland", "glacier", "heath", "orchard", "vineyard", "cemetery", "golf_course", "pitch", "ski_slope", "piste", "archaeological_site"}


def _mended(w: World):
    """The map of leaf heights with the holes closed that it has in a wood (woods.py)."""
    part = 0.0
    for r, c in enumerate(w.data.get("canopy") or []):
        cov, sat, g = w.data["covers"][r], w.data["sats"][r], w.grids[r]
        if c is None or cov is None or sat is None or cov.shape != c.top.shape:
            continue
        near = w.data["near" if r == 0 else "mid"]
        burn = lambda P: surface.rasterize([(p, 1) for p in P], g) > 0 if P else None
        bare = burn([f.geom for k in ("land", "land_use") for f in near.get(k, []) if f.props.get("class") in OPEN and f.geom.geom_type in ("Polygon", "MultiPolygon") and f.geom.area < 3e6])
        walls = burn([f.geom for f in near.get("building", []) if f.geom.area > 25]) if r < 2 else None
        if walls is not None and walls.any():  # on a level lot a gap in the leaves is a lawn
            flat = np.hypot(*np.gradient(ndimage.gaussian_filter(w.ground[r], 6 / g.cell), g.cell)) < .4
            lots = flat & (ndimage.distance_transform_edt(~walls) * g.cell < 45)
            bare = lots if bare is None else bare | lots
        c.top, c.cover, much = woods.mend(c.top, c.cover, cov, sat, g.cell, bare, walls, np.random.default_rng(int(abs(w.frame.lat * 1e4)) + r))
        part = max(part, much)
    if part > .003:
        w.note("woods", "inferred", "WorldCover, Sentinel-2", f"up to {100 * part:.0f}% of the ground is wood that the map of leaf heights misses, in the shade or beside walls; its trees are as tall as those next to it")


def _sage(w: World):
    """In sagebrush country the open plain is brush, a clump every step or two, and the land cover calls half of it grass. What is grass there is
    what stays green: along water, and where hay is grown."""
    z = flora.zones(flora.at(w.frame.lat, w.frame.lon), w.origin_elevation)
    if not z or z.get("sagebrush", 0) < .5 * max(z.values()):
        return
    for r in (0, 1):
        cov, sat = w.data["covers"][r], w.data["sats"][r]
        if cov is not None and sat is not None and cov.shape == sat.shape[:2]:
            v = cv2.GaussianBlur(np.asarray(sat, np.float32), (0, 0), 6 / w.grids[r].cell)
            w.data["covers"][r] = np.where((cov == 30) & (v[..., 1] < 1.03 * v[..., 0]), np.uint8(20), cov)


def _covers(w: World):
    """The land cover of the ground round the camera, as fine as anything seen from the air shows it."""
    _sage(w)
    if w.data.get("dry"):
        bare = [None if c is None else surface.domes(h, q.cell, c) for q, h, c in zip(w.grids, w.ground, w.data["covers"])]
        if any(m is not None and m.any() for m in bare):
            w.data["domes"] = bare
            w.data["covers"] = [c if m is None else np.where(m, np.uint8(60), c) for c, m in zip(w.data["covers"], bare)]
            w.note("bare rock", "inferred", "WorldCover, elevation", f"{max(m.sum() * q.cell**2 for q, m in zip(w.grids, bare) if m is not None) / 1e6:.1f} square kilometres that stand over the plain are rock to the very top")
    g, cov, sat, air = w.grids[0], w.data["covers"][0], w.data["sats"][0], w.data.get("aerial")
    if cov is None:
        return
    seen = None
    if air is not None and sat is not None:
        seen = surface.true_to(cv2.resize(np.asarray(air, np.float32), cov.shape[::-1], interpolation=cv2.INTER_AREA), sat, g.cell)
    cov = surface.settled(g.cell, cov, seen)
    if seen is not None:
        tall = (w.data.get("canopy") or [None])[0]
        cov = surface.opened(g.cell, cov, seen, tall.top if tall is not None and w.data.get("lidar") is not None else None)
    w.data["covers"][0] = cov


def again(w: World, **as_seen) -> bool:
    """The place once more from what was gathered, with its shore (`strand`) or its river (`channel`) as a photo has it. Only for the first
    photo: later ones find it as it is."""
    if getattr(w, "_fresh", None) is None:
        return False
    d = pickle.loads(w._fresh)
    for k in ("wall_files", "witness", "strand", "channel"):
        if k in w.data:
            d["data"][k] = w.data[k]
    w.__dict__.clear()
    w.__dict__.update(d)
    w.data.update(as_seen)
    build(w)
    return True


def _hour(w: World, log):
    """Where nobody asked for an hour, the one of that day with the sun on what the first view shows."""
    def cloud(t):
        try:
            h = weather.at(w.frame.lat, w.frame.lon, t)[0]
            return max((h.get(f"cloud_cover_{k}") or 0) * dim for k, dim in (("low", .01), ("mid", .01), ("high", .007)))  # (high cloud lets most of the sun through)
        except net.Unavailable:
            return 0.0
    if w.data.get("any_hour") and views.skyline(w, w.data["views"][0]) and (t := daylight.dusk(w, cloud)) is not None:
        w.when = t
        _skies(w, t, True)
        log(f"towers across the water: shown as their lights come on, {t:%H:%M} UTC (--when gives any other hour)")
    elif w.data.get("any_hour") and (t := daylight.better(w, w.data["views"][0], cloud)) is not None:
        w.when = t
        _skies(w, t, True)
        log(f"the sun stands better for that view at {t:%H:%M} UTC")


def build(w: World, log=None) -> World:
    log = log or Log()
    fresh = pickle.dumps({k: v for k, v in w.__dict__.items() if k[0] != "_"}, 5) if not (w.data.get("strand") or w.data.get("channel")) else None
    if n := doubt.clear(w):
        log(f"outlines on the map that are no buildings: {n}")
    from . import landmarks
    landmarks.signed_halls(w)
    if n := infill.clinging(w):
        log(f"houses on steep ground that no map has, seen by satellite: {n}")
        w.note("houses on steep ground that no map has", "invented", "", f"{n:,}: that something is built there is measured, each outline is worked out")
    if n := ruins.fell(w):
        log(f"ruins, which have walls but no roofs: {n}")
    roads.settle(w, log)
    breadth.lay(w, log)
    roads.ease(w)
    tract.plan(w, log)
    teletowers.find(w)  # (before `aboard` remembers the houses of the map: it puts them all back)
    aboard = _afloat(w)
    for r, scope in ((0, "near"), (1, "mid")):
        surface.country(w.grids[r], w.data["covers"][r], w.data[scope])
    suburb.housed(w)
    dossier.learn(w)
    touches.correct(w)
    infill.yield_to([ground for _, ground in things.over(w)], w.data["near"], w.data["mid"])
    wheels.find(w)
    chandi.lay(w)
    registan.pave(w)
    communes.shell(w)
    above.look(w)
    dossier.unsaid(w)
    surface.open_roads(w)
    log(f"facts about the place: {len(w.data['dossier'])}")
    if walls := bridges.off_ground(w):
        log(f"decks of bridges that the survey took for ground: {walls} points")
    _houses_off(w)
    _unshade(w)
    _covers(w)
    _mended(w)
    steepwood.fill(w)
    quays.stand(w)
    coast.shape(w)
    # one photo of the shore may ask for it all again (strand.py), and one of a river as it ran long ago (channel.py)
    w._fresh = fresh if w.data["sea"].get(0) is not None or (w.when.year < datetime.now().year - 15 and w.data["near"].get("water")) else None
    _stubs(w)
    _standing(w)
    w.ground[0], lumps = _under(w.grids[0], w.ground[0], _raised(w))
    if lumps:
        w.note("ground under great buildings", "inferred", "", f"{lumps} that the survey took for hills: the ground there is that round about them")
    _squares(w)
    _courts(w)
    strewn.clear(w)
    necropolis.level(w)
    things.lands(w)
    shelf.cut(w)
    falls.plunge(w)
    cliffs.sharpen(w)
    if np.median(w.data["native"][0]) <= 1.2:
        w.ground[0] = cliffs.blunt(w.ground[0], w.grids[0].cell, w.data.get("fins"))
    shelf.again(w)
    big, near = bigwall.sort(w.data.get("wall_files") or [])
    strata.bring(w, near)
    upright.rounds(w, log)
    if big:
        bigwall.bring(w, big)
        log(f"walls scanned from the ground: {len(big)}")
    w.ground[1] = cliffs.plumb(w.ground[1], w.grids[1].cell)
    if w.data.get("ahead"):
        w.data["ahead"]["ground"] = cliffs.plumb(w.data["ahead"]["ground"], w.data["ahead"]["grid"].cell)
        w.data["ahead"]["ground"] = relief.joined(w.data["ahead"]["ground"], w.data["ahead"]["grid"], w.ground[1], w.grids[1])
        w.ground[2] = relief.joined(w.ground[2], w.grids[2], w.data["ahead"]["ground"], w.data["ahead"]["grid"])
    w.ground[2] = relief.joined(w.ground[2], w.grids[2], w.ground[1], w.grids[1])
    w.data["lay"] = {r: w.ground[r].copy() for r in (1, 2) if r < len(w.ground)}
    stairs.climb(w)
    stairs.doorstep(w)
    elevated.find(w)
    bridges.split(w.data["near"])
    bridges.split(w.data["mid"])  # (a wall is left out where a road runs, and Zion's stood open from top to bottom over the tunnel inside it)
    lands = None if embank.village(w) else w.place.get("cc")  # (a village's streets are as narrow there as anywhere)
    surface.fit_decks(w.data["near"].get("segment", []), lands)
    bridges.find(w)
    embank.aground(w)
    causeway.fill(w)
    ironarch.dig(w, w.data.get("bridges") or [])
    surface.fit_roads(w.data["near"].get("segment", []), w.data["near"].get("building", []), lands)
    outskirts.fit(w, lands)
    outskirts.even(w)
    surface.part(w.data["near"], w.grids[0], w.ground[0])
    downtown.calm(w)
    geysers.find(w)
    lakeside.settle(w)
    water.fill(w)
    things.docks(w)
    quays.lay(w)
    foreshore.find(w)
    ghats.plan(w)
    embank.lay(w)
    ishigaki.lay(w)
    embank.inland(w)
    embank.afar(w)
    embank.shores(w)
    ghats.dig(w)
    hillside.seat(w)
    bridges.lay(w)
    elevated.lay(w)
    cliffs.find(w)
    water.cut_banks(w)
    w._fences = w._vines = None  # (they stand on ground that is only now what it will be)
    drywall.lay(w)
    drywall.mapped(w)
    things.hems(w)
    things.backs(w)
    aside.walks(w)  # (before its paving is laid: the map has it on the brink of the wall that it runs along)
    aside.stepped(w)
    paving.lay(w)
    embank.joined(w)
    embank.again(w)
    embank.sharp(w)
    things.faced(w)
    water.stumps(w)
    things.floors(w)
    embank.trued(w)
    greatwall.raised(w)
    stairs.fronts(w)
    water.lapped(w)
    _classes(w)
    things.gutters(w)
    stairs.planted(w)
    greatwall.laid(w)
    drywall.squared(w)
    was = w.ground[0].copy()
    apron.even(w)
    joins.lay(w)  # (what was levelled, walled, floored and evened since took a finger off here and there)
    embank.eased(w, was, True)
    was = w.ground[0].copy()
    kerbline.true(w)
    embank.eased(w, was, True)
    kerbline.parted(w)
    paving.gutters(w)
    drywall.settled(w)
    embank.returned(w)
    aside.stepped(w)  # (and where the ground was dug before a wall since)
    marvels.dig(w)
    ghats.dig(w)
    log("ground painted")
    column.find(w, log)
    bands.find(w, log)
    blocks.crags(w)
    relief.cleave(w)
    rills.cut(w)
    relief.meet(w)
    relief.settle(w)
    w.data.pop("lay")
    if strata.lay(w):
        log(f"the cliffs' stone as photographs show it: {len(w.data['walls'])} walls")
        for r in w.data.get("talus", {}):  # and what fell off them is the same stone
            w.data["colours"][r] = talus.paint(w, r, w.data["colours"][r], w.data["classes"][r])
    cliffs.skin(w, log)
    cliffs.crumbs(w)
    coast.tideline(w)
    paving.out_of_water(w)  # (quays and banks have dug the river's floor since the streets were laid)
    aboard()
    wheels.find(w)  # (`aboard` puts every house of the map back with the ships, and the wheels among them)
    B.raise_all(w, log)
    if gone := bridges.buried(w):
        log(f"footbridges that lay in the ground, taken away: {len(gone)}")
    spans.raise_all(w)
    stairs.sink(w)
    touches.footed(w)
    if w.data.get("buildings"):
        log(f"buildings: {len(w.data['buildings']['facts'])}, {len(w.data['buildings']['index']):,} triangles")
    _trees(w)
    log(f"trees: {len(w.data['trees']):,}")
    w.data["classes"] = [geysers.crusted(w, r, falls.scoured(w, r, k, True)) for r, k in enumerate(w.data["classes"])]
    plants.grow(w)
    life.grow(w)
    _tops(w)
    if touches.houses(w):
        restand(w)
    w.data["views"] = views.find(w)
    if w.data["views"]:
        log("best views: " + "; ".join(v["name"] for v in w.data["views"]))
        _hour(w, log)
    _part(w)
    touches.green(w)
    return w
