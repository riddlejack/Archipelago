"""The Australia room's mountains section: the valley's ridgelines and the walk down at Wentworth Falls.

CLI, not an enrich stage (the tiles and the OpenStreetMap response are large; the outputs are committed):
    PIPELINE_MODULE=pipeline.australia_mountains pipeline/run.sh fetch   network: OpenStreetMap paths and viewpoints
    PIPELINE_MODULE=pipeline.australia_mountains pipeline/run.sh build   offline: writes valley.json and walk.json

Config: config/mountains-australia.json. Nothing measured is typed there: the phone frames' places, heights
and times are read from their own EXIF (exiftool), the paths and viewpoints from the cached Overpass response,
the heights from the cached Copernicus GLO-30 tiles (the same mosaic and ray march as skyline.py).

valley.json, the ridgelines. The viewpoint is chosen, not typed: of OpenStreetMap's viewpoints within
`max_m` of the first phone frame, the one with the most open view over the valley (the bearings at which the
terrain beyond 2 km stands clear of the terrain within 2 km), and the view is that open arc. For each
bearing every `step_deg` across it, a ray from 150 m to 60 km keeps, for each distance band separately, the
largest elevation angle of the terrain in that band (with curvature and refraction, as skyline.py) and the
distance at which it occurs: each band is a ridge that can be drawn on its own, far ones paler behind near.

walk.json, the walk down. The phone frames' GPS fixes are snapped to the nearest OpenStreetMap path, and
the walk is the shortest way between the first and the last along the paths. Its heights come from the DEM
where the DEM can see the ground (the clifftop). The 30 m cells cannot resolve a path cut into a cliff: from
the first flight of steps down, the DEM reads the clifftop's height, so there the heights run straight from
the DEM's height at the top of the steps to the last frame's own GPS altitude at their foot, and hold it
along the ledge. Every point says which (`h_from`). The steps are marked as such.
"""

import argparse
import hashlib
import heapq
import json
import math
import subprocess
import sys
import urllib.parse
from datetime import datetime, timezone
from pathlib import Path

from . import paths, terrain
from .skyline import K_REFRACTION, R_EARTH, Mosaic, _dest, _tiles_around

CONFIG = paths.PIPELINE_DIR / "config" / "mountains-australia.json"
CACHE = paths.PIPELINE_DIR / "terrain_cache"
EYE_M = 1.7


class MountainsError(Exception):
    pass


def _load(path=None):
    return json.loads(Path(path or CONFIG).read_text(encoding="utf-8"))


def _m(a, b):
    """Metres between two (lat, lon) points (equirectangular; the walk is a few hundred metres)."""
    dy = (a[0] - b[0]) * 111320.0
    dx = (a[1] - b[1]) * 111320.0 * math.cos(math.radians((a[0] + b[0]) / 2))
    return math.hypot(dx, dy)


def _query(cfg):
    s, w, n, e = cfg["osm"]["bbox"]
    box = f"({s},{w},{n},{e})"
    hw = "|".join(cfg["osm"]["highways"])
    return (f'[out:json][timeout:90];(way["highway"~"^({hw})$"]{box};node["tourism"="viewpoint"]{box};'
            f'node["waterway"="waterfall"]{box};node["natural"="waterfall"]{box};);out body;>;out skel qt;')


def fetch(cfg, log=print):
    path = CACHE / cfg["osm"]["cache"].removeprefix("terrain_cache/")
    q = _query(cfg)
    if path.is_file() and json.loads(path.read_text(encoding="utf-8")).get("query") == q:
        log(f"mountains fetch: {path.name} cached")
        return
    body, _ = terrain._http(cfg["osm"]["endpoint"], data=urllib.parse.urlencode({"data": q}).encode())
    resp = json.loads(body)
    doc = {"url": cfg["osm"]["endpoint"], "query": q, "fetched_at": datetime.now(timezone.utc).strftime("%Y-%m-%dT%H:%M:%SZ"),
           "licence": terrain.OSM["licence"], "licence_url": terrain.OSM["licence_url"], "notice": terrain.OSM["notice"],
           "sha256": hashlib.sha256(body).hexdigest(), "osm3s": resp.get("osm3s", {}), "elements": resp["elements"]}
    path.parent.mkdir(parents=True, exist_ok=True)
    terrain._atomic_write_bytes(path, (json.dumps(doc, separators=(",", ":")) + "\n").encode())
    log(f"mountains fetch: {len(resp['elements'])} elements cached in {path.relative_to(paths.REPO_ROOT)}")


def _frames(cfg):
    out = []
    for f in cfg["frames"]:
        p = paths.REPO_ROOT / f["file"]
        if "research" in [x.lower() for x in Path(f["file"]).parts]:
            raise MountainsError(f"{f['file']}: nothing from research/ is read")
        if not p.is_file():
            raise MountainsError(f"{f['file']} is not staged")
        r = json.loads(subprocess.run(["exiftool", "-n", "-j", "-GPSLatitude", "-GPSLongitude", "-GPSAltitude", "-GPSDateTime",
                                       "-GPSHPositioningError", str(p)], capture_output=True, text=True, check=True).stdout)[0]
        if r.get("GPSLatitude") is None:
            raise MountainsError(f"{f['file']} carries no GPS")
        utc = datetime.strptime(str(r["GPSDateTime"]).split(".")[0].rstrip("Z"), "%Y:%m:%d %H:%M:%S").replace(tzinfo=timezone.utc)
        out.append({"name": Path(f["file"]).name.split("__")[0], "photo": f.get("photo"), "note": f["note"],
                    "lat": round(r["GPSLatitude"], 6), "lon": round(r["GPSLongitude"], 6), "gps_alt_m": round(r["GPSAltitude"], 1),
                    "h_error_m": round(r.get("GPSHPositioningError") or 0, 1), "utc": utc.strftime("%Y-%m-%dT%H:%M:%SZ"),
                    "sha256": terrain.sha256_file(p)})
    return out


def _mosaic(lat, lon, log):
    tiles, sources = {}, []
    for la, lo in _tiles_around(lat, lon):
        name = terrain.cop30_tile_name(la + 0.5, lo + 0.5)
        tif, meta_path = CACHE / "source" / f"{name}.tif", CACHE / "source" / f"{name}.json"
        if not tif.is_file() or not meta_path.is_file():
            raise MountainsError(f"{name} is not cached; run `PIPELINE_MODULE=pipeline.skyline pipeline/run.sh fetch --config pipeline/config/skyline-australia.json`")
        meta = json.loads(meta_path.read_text(encoding="utf-8"))
        if terrain.sha256_file(tif) != meta["sha256"]:
            raise MountainsError(f"{name}.tif does not hash to its manifest")
        tiles[(la, lo)] = terrain.read_dem(tif)
        sources.append({k: meta[k] for k in ("tile", "url", "sha256", "last_modified", "fetched_at")})
        log(f"mountains: read {name}")
    return Mosaic(tiles), sources


def _bands_at(M, lat, lon, eye, b, bands):
    """For one bearing: per band, the largest elevation angle (deg) of the terrain in it and its distance (m)."""
    best = [-90.0] * len(bands)
    at = [0.0] * len(bands)
    d = bands[0][0]
    end = bands[-1][1]
    k = 0
    while d <= end:
        while k < len(bands) - 1 and d >= bands[k][1]:
            k += 1
        la, lo = _dest(lat, lon, b, d)
        z = M.elev(la, lo)
        if z is None:
            raise MountainsError(f"bearing {b}: the ray leaves the cached tiles at {d / 1000:.1f} km")
        a = math.degrees(math.atan2(z - eye - d * d * (1 - K_REFRACTION) / (2 * R_EARTH), d))
        if a > best[k]:
            best[k], at[k] = a, d
        d += 15 if d < 2000 else (30 if d < 8000 else (60 if d < 25000 else 120))
    return best, at


def _open_arc(M, lat, lon, cfg, step=1.0):
    """The longest run of bearings where the terrain beyond 2 km stands clear of the terrain within 2 km."""
    v = cfg["valley"]
    eye = M.elev(lat, lon) + EYE_M
    near = [[150, 2000], [2000, 60000]]
    run, best, start = 0, (0, None, None), None
    b = v["view_from"]
    while b <= v["view_to"]:
        (an, af), _ = _bands_at(M, lat, lon, eye, b, near)
        if af > an + 0.2:
            if run == 0:
                start = b
            run += 1
            if run > best[0]:
                best = (run, start, b)
        else:
            run = 0
        b += step
    return best


def _valley(cfg, frames, osm, log):
    v = cfg["valley"]
    top = frames[0]
    M, sources = _mosaic(top["lat"], top["lon"], log)
    cands = []
    for e in osm:
        if e["type"] == "node" and e.get("tags", {}).get("tourism") == "viewpoint":
            d = _m((e["lat"], e["lon"]), (top["lat"], top["lon"]))
            if d <= v["max_m"]:
                n, b0, b1 = _open_arc(M, e["lat"], e["lon"], cfg)
                cands.append({"osm_node": e["id"], "name": e["tags"].get("name"), "lat": e["lat"], "lon": e["lon"],
                              "m_from_first_frame": round(d), "open_deg": n, "open_from": b0, "open_to": b1})
                log(f"mountains: viewpoint {e['tags'].get('name') or e['id']} {round(d)} m away, open over {n}° ({b0}..{b1})")
    if not cands:
        raise MountainsError("no OpenStreetMap viewpoint near the first frame")
    pick = max(cands, key=lambda c: (c["open_deg"], -c["m_from_first_frame"]))
    lat, lon = pick["lat"], pick["lon"]
    ground = M.elev(lat, lon)
    eye = ground + EYE_M
    lo, hi = pick["open_from"] - 6, pick["open_to"] + 6
    step = v["step_deg"]
    n = int(round((hi - lo) / step)) + 1
    alt = [[] for _ in v["bands"]]
    dist = [[] for _ in v["bands"]]
    for i in range(n):
        best, at = _bands_at(M, lat, lon, eye, lo + i * step, v["bands"])
        for k in range(len(v["bands"])):
            alt[k].append(round(best[k] * 100))
            dist[k].append(round(at[k] / 10))
    log(f"mountains: valley from {pick['name']} over {lo}..{hi}° in {n} bearings x {len(v['bands'])} bands")
    return {
        "$comment": "Written by pipeline/australia_mountains.py from the cached Copernicus tiles and OpenStreetMap; do not edit by hand.",
        "room": cfg["room"],
        "method": ("The viewpoint is the OpenStreetMap viewpoint near Jack's phone photograph at the falls with the most open view "
                   "over the valley. Per bearing, for each distance band separately, the largest elevation angle of the terrain in "
                   f"that band above an eye {EYE_M} m over the DEM, less curvature with refraction k = {K_REFRACTION}, and its distance."),
        "units": {"alt": "degrees x 100", "dist": "metres / 10", "bearing": "from + i * step_deg, true north"},
        "viewpoint": {"osm_node": pick["osm_node"], "name": pick["name"], "lat": lat, "lon": lon, "ground_m": round(ground, 1),
                      "eye_m": round(eye, 1), "m_from_first_frame": pick["m_from_first_frame"], "first_frame": top["name"],
                      "open_from": pick["open_from"], "open_to": pick["open_to"]},
        "candidates": cands,
        "from": lo, "step_deg": step, "n": n, "bands": v["bands"],
        "alt": alt, "dist": dist,
        "dataset": {"dem": {"name": terrain.COP30["dataset"], "licence": terrain.COP30["licence"], "licence_url": terrain.COP30["licence_url"],
                            "notice": terrain.COP30["derived_notice"], "surface": terrain.COP30["surface"], "tiles": sources},
                    "osm": {"notice": terrain.OSM["notice"], "licence": terrain.OSM["licence"], "licence_url": terrain.OSM["licence_url"]}},
    }, M, sources


def _walk(cfg, frames, osm, M, sources, cache_meta, log):
    nodes = {e["id"]: (e["lat"], e["lon"]) for e in osm if e["type"] == "node" and "lat" in e}
    kinds = set(cfg["osm"]["highways"])
    G, way_of = {}, {}
    for w in osm:
        if w["type"] != "way" or w.get("tags", {}).get("highway") not in kinds:
            continue
        ns = [n for n in w["nodes"] if n in nodes]
        for a, b in zip(ns, ns[1:]):
            L = _m(nodes[a], nodes[b])
            G.setdefault(a, []).append((b, L))
            G.setdefault(b, []).append((a, L))
            way_of[(a, b)] = way_of[(b, a)] = w

    def nearest(f):
        p = (f["lat"], f["lon"])
        n = min(G, key=lambda k: _m(nodes[k], p))
        return n, _m(nodes[n], p)

    snaps = [nearest(f) for f in frames]
    A, B = snaps[0][0], snaps[-1][0]
    D, prev, pq = {A: 0.0}, {}, [(0.0, A)]
    while pq:
        c, u = heapq.heappop(pq)
        if u == B:
            break
        if c > D[u]:
            continue
        for v, L in G[u]:
            if c + L < D.get(v, 1e18):
                D[v], prev[v] = c + L, u
                heapq.heappush(pq, (c + L, v))
    if B not in D:
        raise MountainsError("no path joins the first and last frames in OpenStreetMap")
    route = [B]
    while route[-1] != A:
        route.append(prev[route[-1]])
    route.reverse()
    # resample every 5 m, keeping each sample's way
    pts, s = [], 0.0
    for a, b in zip(route, route[1:]):
        w = way_of[(a, b)]
        pa, pb = nodes[a], nodes[b]
        L = _m(pa, pb)
        k = max(1, math.ceil(L / 5))
        for j in range(k):
            t = j / k
            pts.append({"s": s + L * t, "lat": pa[0] + (pb[0] - pa[0]) * t, "lon": pa[1] + (pb[1] - pa[1]) * t,
                        "steps": w["tags"].get("highway") == "steps", "way": w["id"], "name": w["tags"].get("name")})
        s += L
    pts.append({"s": s, "lat": nodes[B][0], "lon": nodes[B][1], "steps": False, "way": pts[-1]["way"], "name": pts[-1]["name"]})
    for p in pts:
        p["dem_m"] = M.elev(p["lat"], p["lon"])
    first_step = next((i for i, p in enumerate(pts) if p["steps"]), None)
    last_step = max((i for i, p in enumerate(pts) if p["steps"]), default=None)
    end_alt = frames[-1]["gps_alt_m"]
    for i, p in enumerate(pts):
        if first_step is None or i < first_step:
            p["h_m"], p["h_from"] = p["dem_m"], "dem"
        elif i <= last_step + 1:
            t = (p["s"] - pts[first_step]["s"]) / max(1e-6, pts[last_step + 1]["s"] - pts[first_step]["s"])
            p["h_m"], p["h_from"] = pts[first_step]["dem_m"] + (end_alt - pts[first_step]["dem_m"]) * t, "steps"
        else:
            p["h_m"], p["h_from"] = end_alt, "gps"
    # the frames on the walk: their distance along it (the nearest sample)
    fr = []
    for f, (n, off) in zip(frames, snaps):
        j = min(range(len(pts)), key=lambda i: _m((pts[i]["lat"], pts[i]["lon"]), (f["lat"], f["lon"])))
        fr.append({**f, "s_m": round(pts[j]["s"], 1), "off_path_m": round(off, 1), "path": pts[j]["name"]})
    named = []
    for p in pts:
        if not named or named[-1]["way"] != p["way"]:
            named.append({"way": p["way"], "name": p["name"], "steps": p["steps"], "from_m": round(p["s"], 1)})
    falls = [{"osm_node": e["id"], "name": e["tags"].get("name"), "lat": e["lat"], "lon": e["lon"]} for e in osm
             if e["type"] == "node" and "waterfall" in (e.get("tags", {}).get("waterway"), e.get("tags", {}).get("natural"))
             and _m((e["lat"], e["lon"]), (frames[0]["lat"], frames[0]["lon"])) < 300]
    log(f"mountains: walk {s:.0f} m over {len(named)} ways, steps {pts[first_step]['s']:.0f}..{pts[last_step]['s']:.0f} m" if first_step is not None else f"mountains: walk {s:.0f} m, no steps")
    return {
        "$comment": "Written by pipeline/australia_mountains.py; do not edit by hand.",
        "room": cfg["room"],
        "method": ("The phone frames' GPS fixes snapped to the nearest OpenStreetMap path; the walk is the shortest way between the "
                   "first and the last along the paths. Heights: the DEM on the clifftop (h_from dem); from the top of the first flight "
                   "of steps, where the DEM's 30 m cells read the clifftop rather than the path cut into the cliff, a straight run from "
                   "the DEM's height there to the last frame's own GPS altitude at the foot of the steps (h_from steps), held along the "
                   "ledge beyond (h_from gps)."),
        "units": {"s": "metres along the walk", "h": "metres (EGM2008 for the DEM; the phone's GPS altitude for the last frame)"},
        "length_m": round(s, 1),
        "points": [{"s": round(p["s"], 1), "h": round(p["h_m"], 1), "dem": round(p["dem_m"], 1), "from": p["h_from"],
                    **({"steps": True} if p["steps"] else {})} for p in pts],
        "ways": named,
        "frames": fr,
        "falls": falls,
        "dataset": {"osm": {"url": cache_meta["url"], "fetched_at": cache_meta["fetched_at"], "sha256": cache_meta["sha256"],
                            "notice": terrain.OSM["notice"], "licence": terrain.OSM["licence"], "licence_url": terrain.OSM["licence_url"],
                            "timestamp_osm_base": cache_meta.get("osm3s", {}).get("timestamp_osm_base")},
                    "dem": {"name": terrain.COP30["dataset"], "notice": terrain.COP30["derived_notice"], "tiles": sources}},
    }


def _write(rel, doc, log):
    out = paths.REPO_ROOT / rel
    text = json.dumps(doc, indent=1, ensure_ascii=False)
    # long series on one line each (the files are fetched by the page)
    for key in ("alt", "dist"):
        if key in doc:
            for row in doc[key]:
                text = text.replace(json.dumps(row, indent=1).replace("\n", "\n   "), json.dumps(row, separators=(",", ":")), 1)
    json.loads(text)
    if not out.is_file() or out.read_text(encoding="utf-8") != text + "\n":
        out.write_text(text + "\n", encoding="utf-8")
        log(f"mountains: {rel} written")
    else:
        log(f"mountains: {rel} unchanged")


def build(cfg, log=print):
    cpath = CACHE / cfg["osm"]["cache"].removeprefix("terrain_cache/")
    if not cpath.is_file():
        raise MountainsError("the OpenStreetMap response is not cached; run `PIPELINE_MODULE=pipeline.australia_mountains pipeline/run.sh fetch`")
    cache = json.loads(cpath.read_text(encoding="utf-8"))
    osm = cache["elements"]
    frames = _frames(cfg)
    valley, M, sources = _valley(cfg, frames, osm, log)
    walk = _walk(cfg, frames, osm, M, sources, cache, log)
    _write(cfg["out_valley"], valley, log)
    _write(cfg["out_walk"], walk, log)


def main(argv=None):
    ap = argparse.ArgumentParser(prog="pipeline.australia_mountains", description=__doc__.split("\n\n")[0])
    ap.add_argument("command", choices=["fetch", "build"])
    ap.add_argument("--config")
    a = ap.parse_args(argv)
    cfg = _load(a.config)
    try:
        (fetch if a.command == "fetch" else build)(cfg)
    except (MountainsError, terrain.TerrainError, subprocess.CalledProcessError) as e:
        print(f"mountains: {e}", file=sys.stderr)
        return 1
    return 0


if __name__ == "__main__":
    sys.exit(main())
