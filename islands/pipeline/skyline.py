"""The skyline from a night's viewpoint, computed from the Copernicus DEM (the Abisko room's aurora
draws over it). CLI only; it is not an enrich stage, because the tiles it reads are large and
gitignored, and the output is committed.

    PIPELINE_MODULE=pipeline.skyline pipeline/run.sh fetch    network: the DEM tiles around each viewpoint
    PIPELINE_MODULE=pipeline.skyline pipeline/run.sh build    offline: reads the cached tiles, writes the JSON

Viewpoints (config/skyline.json) are a photo id (its content-set location, verified or derived) or an
archive file (its own EXIF GPS, as records.py reads it), never typed coordinates. Landmarks are Wikidata
items: `fetch` caches each entity (terrain_cache/skyline/<qid>.json) and `build` reads its coordinate
location (P625) and names, and writes the landmark's bearing and distance from each viewpoint.

Method, per bearing (every 0.25 degrees, all the way round): march outward from 300 m to 60 km along
the great circle (30 m steps to 5 km, 50 m to 20 km, 100 m beyond), sample the DEM bilinearly across
the 1 x 1 degree tiles, and keep the largest elevation angle of the terrain above the eye, with the
Earth's curvature and standard refraction (k = 0.13) taken off: angle = atan((z - eye - d^2 (1 - k) / 2R) / d).
The eye is the DEM at the viewpoint plus 1.7 m. Two profiles are written: `alt`, the skyline itself,
and `far`, the skyline of terrain beyond 8 km only, so a page can draw the far ridges paler behind the
near ones. The near 300 m are skipped: the DEM is a surface model (trees and buildings included) and
the ground at the observer's feet is not the skyline. Copernicus GLO-30 heights are above the EGM2008
geoid; the tiles are named, hashed and dated in the output.
"""

import argparse
import json
import math
import sys
from pathlib import Path
from types import SimpleNamespace

from . import paths, terrain
from .records import RecordsError, _point

CONFIG = paths.PIPELINE_DIR / "config" / "skyline.json"
CACHE = paths.PIPELINE_DIR / "terrain_cache"
R_EARTH = 6371000.0
K_REFRACTION = 0.13
EYE_M = 1.7
STEP_DEG = 0.25
D_MIN, D_MAX, FAR_M = 300.0, 60000.0, 8000.0


class SkylineError(Exception):
    pass


def _dest(lat, lon, brg, d):
    p1, l1, t, dr = math.radians(lat), math.radians(lon), math.radians(brg), d / R_EARTH
    p2 = math.asin(math.sin(p1) * math.cos(dr) + math.cos(p1) * math.sin(dr) * math.cos(t))
    l2 = l1 + math.atan2(math.sin(t) * math.sin(dr) * math.cos(p1), math.cos(dr) - math.sin(p1) * math.sin(p2))
    return math.degrees(p2), math.degrees(l2)


def _tiles_around(lat, lon):
    """Every tile within D_MAX of the point (a box of whole degrees)."""
    dlat = D_MAX / 111000.0
    dlon = D_MAX / (111000.0 * math.cos(math.radians(lat)))
    return sorted({(la, lo) for la in range(math.floor(lat - dlat), math.floor(lat + dlat) + 1)
                   for lo in range(math.floor(lon - dlon), math.floor(lon + dlon) + 1)})


class Mosaic:
    def __init__(self, tiles: dict):
        self.tiles = tiles  # (lat floor, lon floor) -> terrain.Grid

    def elev(self, lat, lon):
        g = self.tiles.get((math.floor(lat), math.floor(lon)))
        if g is None:
            return None
        # Clamp to the tile's pixel centres: the half-pixel seam between tiles is read from the edge row.
        c = min(max((lon - g.lon0) / g.dlon, 0.0), g.width - 1.001)
        r = min(max((g.lat0 - lat) / g.dlat, 0.0), g.height - 1.001)
        c0, r0 = int(c), int(r)
        fc, fr = c - c0, r - r0
        a = g.at
        return (a(c0, r0) * (1 - fc) * (1 - fr) + a(c0 + 1, r0) * fc * (1 - fr)
                + a(c0, r0 + 1) * (1 - fc) * fr + a(c0 + 1, r0 + 1) * fc * fr)


def skyline(mosaic: Mosaic, lat, lon):
    ground = mosaic.elev(lat, lon)
    if ground is None:
        raise SkylineError(f"viewpoint {lat}, {lon} is outside the cached tiles")
    eye = ground + EYE_M
    alt, far, dist = [], [], []
    n = int(round(360 / STEP_DEG))
    for i in range(n):
        b = i * STEP_DEG
        best, best_d, best_far = -90.0, None, -90.0
        d = D_MIN
        while d <= D_MAX:
            la, lo = _dest(lat, lon, b, d)
            z = mosaic.elev(la, lo)
            if z is None:
                raise SkylineError(f"bearing {b}: the ray leaves the cached tiles at {d / 1000:.1f} km ({la:.3f}, {lo:.3f})")
            a = math.degrees(math.atan2(z - eye - d * d * (1 - K_REFRACTION) / (2 * R_EARTH), d))
            if a > best:
                best, best_d = a, d
            if d >= FAR_M and a > best_far:
                best_far = a
            d += 30 if d < 5000 else (50 if d < 20000 else 100)
        alt.append(round(best * 100))
        far.append(round(best_far * 100))
        dist.append(round(best_d / 100))
    return {"ground_m": round(ground, 1), "eye_m": round(eye, 1), "alt": alt, "far": far, "dist_hm": dist}


def _load_config(path=None):
    cfg = json.loads(Path(path or CONFIG).read_text(encoding="utf-8"))
    content = json.loads((paths.REPO_ROOT / "content" / "photography" / "content.json").read_text(encoding="utf-8"))
    photos = {p["id"]: p for p in content["photos"]}
    return cfg, photos


def _points(cfg, photos, archive):
    out = []
    for v in cfg["viewpoints"]:
        try:
            pt = _point(v["point"], photos, archive)
        except RecordsError as e:
            raise SkylineError(f"viewpoint {v['id']}: {e}") from None
        out.append({**v, **pt})
    return out


WIKIDATA = "https://www.wikidata.org/wiki/Special:EntityData/{qid}.json"


def _landmark(qid):
    path = CACHE / "skyline" / f"{qid}.json"
    if not path.is_file():
        raise SkylineError(f"Wikidata {qid} is not cached; run `PIPELINE_MODULE=pipeline.skyline pipeline/run.sh fetch`")
    raw = json.loads(path.read_text(encoding="utf-8"))
    ent = raw["entities"][qid]
    coord = ent["claims"]["P625"][0]["mainsnak"]["datavalue"]["value"]
    labels = {k: v["value"] for k, v in ent["labels"].items()}
    return {"qid": qid, "name": labels.get("en") or labels.get("sv"), "name_se": labels.get("se"),
            "lat": round(coord["latitude"], 6), "lon": round(coord["longitude"], 6),
            "source": WIKIDATA.format(qid=qid), "sha256": terrain.sha256_file(path)}


def fetch(cfg, photos, archive, log=print):
    for v in cfg["viewpoints"]:
        for qid in v.get("landmarks", []):
            path = CACHE / "skyline" / f"{qid}.json"
            if not path.is_file():
                body, _ = terrain._http(WIKIDATA.format(qid=qid))
                path.parent.mkdir(parents=True, exist_ok=True)
                terrain._atomic_write_bytes(path, body)
                log(f"skyline fetch: {qid} cached")
    for v in _points(cfg, photos, archive):
        for la, lo in _tiles_around(v["lat"], v["lon"]):
            terrain.fetch_dem_tile(SimpleNamespace(bbox=(la + 0.1, lo + 0.1, la + 0.2, lo + 0.2)), CACHE, False, log)


def build(cfg, photos, archive, log=print):
    views = _points(cfg, photos, archive)
    need = sorted({t for v in views for t in _tiles_around(v["lat"], v["lon"])})
    tiles, sources = {}, []
    for la, lo in need:
        name = terrain.cop30_tile_name(la + 0.5, lo + 0.5)
        tif = CACHE / "source" / f"{name}.tif"
        meta_path = CACHE / "source" / f"{name}.json"
        if not tif.is_file() or not meta_path.is_file():
            raise SkylineError(f"{name} is not cached; run `PIPELINE_MODULE=pipeline.skyline pipeline/run.sh fetch`")
        meta = json.loads(meta_path.read_text(encoding="utf-8"))
        if terrain.sha256_file(tif) != meta["sha256"]:
            raise SkylineError(f"{name}.tif does not hash to its manifest")
        tiles[(la, lo)] = terrain.read_dem(tif)
        sources.append({k: meta[k] for k in ("tile", "url", "sha256", "last_modified", "fetched_at")})
        log(f"skyline: read {name}")
    mosaic = Mosaic(tiles)
    out_views = []
    for v in views:
        log(f"skyline: {v['id']} at {v['lat']}, {v['lon']}")
        s = skyline(mosaic, v["lat"], v["lon"])
        out_views.append({"id": v["id"], "label": v["label"], "lat": v["lat"], "lon": v["lon"], "from": v["from"],
                          "landmarks": [_landmark(q) for q in v.get("landmarks", [])], **s})
    for v in out_views:
        for m in v["landmarks"]:
            m["bearing_deg"] = round(_bearing(v["lat"], v["lon"], m["lat"], m["lon"]), 1)
            m["distance_km"] = round(_distance(v["lat"], v["lon"], m["lat"], m["lon"]) / 1000, 1)
            m["dem_m"] = round(mosaic.elev(m["lat"], m["lon"]))
    doc = {
        "$comment": "Written by pipeline/skyline.py from the cached Copernicus tiles; do not edit by hand.",
        "room": cfg["room"],
        "method": (f"Skyline per {STEP_DEG} degree of bearing, from {D_MIN / 1000:g} to {D_MAX / 1000:g} km: the "
                   f"largest elevation angle of the terrain above an eye {EYE_M} m over the DEM, less curvature "
                   f"with refraction k = {K_REFRACTION}. `far` counts terrain beyond {FAR_M / 1000:g} km only."),
        "units": {"alt": "degrees x 100, bearing i x step_deg from true north", "far": "degrees x 100",
                  "dist_hm": "distance of the skyline point, hundreds of metres"},
        "step_deg": STEP_DEG,
        "dataset": {
            "name": terrain.COP30["dataset"],
            "licence": terrain.COP30["licence"],
            "licence_url": terrain.COP30["licence_url"],
            "notice": terrain.COP30["derived_notice"],
            "surface": terrain.COP30["surface"],
            "vertical_datum": terrain.COP30["vertical_datum"],
            "tiles": sources,
        },
        "viewpoints": out_views,
    }
    out = paths.REPO_ROOT / cfg["out"]
    # The long series go on one line each (the file is bundled into the page's script).
    text = json.dumps(doc, indent=2, ensure_ascii=False)
    for v in out_views:
        for key in ("alt", "far", "dist_hm"):
            text = text.replace(json.dumps(v[key], indent=2).replace("\n", "\n      "), json.dumps(v[key], separators=(",", ":")), 1)
    json.loads(text)
    if not out.is_file() or out.read_text(encoding="utf-8") != text + "\n":
        out.write_text(text + "\n", encoding="utf-8")
        log(f"skyline: {out.relative_to(paths.REPO_ROOT)} written")
    else:
        log("skyline: unchanged")


def _bearing(lat1, lon1, lat2, lon2):
    p1, p2, dl = math.radians(lat1), math.radians(lat2), math.radians(lon2 - lon1)
    y = math.sin(dl) * math.cos(p2)
    x = math.cos(p1) * math.sin(p2) - math.sin(p1) * math.cos(p2) * math.cos(dl)
    return (math.degrees(math.atan2(y, x)) + 360) % 360


def _distance(lat1, lon1, lat2, lon2):
    p1, p2 = math.radians(lat1), math.radians(lat2)
    h = math.sin((p2 - p1) / 2) ** 2 + math.cos(p1) * math.cos(p2) * math.sin(math.radians(lon2 - lon1) / 2) ** 2
    return 2 * R_EARTH * math.asin(math.sqrt(h))


def main(argv=None):
    ap = argparse.ArgumentParser(prog="pipeline.skyline", description=__doc__.split("\n\n")[0])
    ap.add_argument("command", choices=["fetch", "build"])
    ap.add_argument("--archive", default=str(paths.DEFAULT_ARCHIVE))
    ap.add_argument("--config", help="another room's viewpoints (default config/skyline.json, the Abisko room)")
    a = ap.parse_args(argv)
    cfg, photos = _load_config(a.config)
    try:
        (fetch if a.command == "fetch" else build)(cfg, photos, Path(a.archive))
    except (SkylineError, terrain.TerrainError) as e:
        print(f"skyline: {e}", file=sys.stderr)
        return 1
    return 0


if __name__ == "__main__":
    sys.exit(main())
