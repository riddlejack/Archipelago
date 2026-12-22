#!/usr/bin/env python3
"""Build a real-terrain Archipelago island from any coordinate (or geotagged photo) on Earth.

Uses only free, zero-API-key open data:
  - Elevation: AWS Open Data Mapzen/Terrarium global DEM tiles (public domain / open licenses)
  - Weather:   Open-Meteo Historical Weather API (ECMWF IFS, CC BY 4.0)

Writes the exact uint16-le heightfield contract read by site/src/islands/heightfield.ts:
  <out>/<name>/heights.bin
  <out>/<name>/heights.json
  <out>/<name>/island.json
and updates <out>/index.json so the standalone WebGPU viewer picks it up immediately.

Examples:
  python3 starter/make_island.py --lat 37.7459 --lon -119.5332 --size-km 6 \\
      --utc 2025-07-04T23:30:00Z --bearing 65 --name half-dome --title "Half Dome, Yosemite"

  python3 starter/make_island.py --photo ~/Pictures/trip.jpg --size-km 5 --name my-trip
"""

from __future__ import annotations

import argparse
import hashlib
import io
import json
import math
import re
import struct
import subprocess
import sys
import urllib.error
import urllib.parse
import urllib.request
from datetime import datetime, timezone
from pathlib import Path

try:
    from PIL import Image
except ImportError:
    sys.exit("Pillow is required: pip install pillow")

TERRARIUM_URL = "https://s3.amazonaws.com/elevation-tiles-prod/terrarium/{z}/{x}/{y}.png"
OPEN_METEO_URL = "https://archive-api.open-meteo.com/v1/archive"
USER_AGENT = "archipelago-starter/0.1 (open-data terrain island generator)"
M_LAT = 110950.0


def slugify(text: str) -> str:
    s = re.sub(r"[^a-z0-9]+", "-", text.lower()).strip("-")
    return s or "custom-island"


def extract_photo_exif(photo: Path) -> tuple[float | None, float | None, str | None, float | None]:
    """Read GPS lat/lon, UTC timestamp, and image direction from EXIF via exiftool if available."""
    try:
        out = subprocess.check_output(
            [
                "exiftool",
                "-n",
                "-j",
                "-GPSLatitude",
                "-GPSLongitude",
                "-GPSImgDirection",
                "-DateTimeOriginal",
                "-OffsetTimeOriginal",
                str(photo),
            ],
            stderr=subprocess.DEVNULL,
            text=True,
        )
        rec = json.loads(out)[0]
    except Exception:
        return None, None, None, None

    lat = rec.get("GPSLatitude")
    lon = rec.get("GPSLongitude")
    bearing = rec.get("GPSImgDirection")
    utc = None
    dto = rec.get("DateTimeOriginal")
    if isinstance(dto, str):
        # EXIF format: YYYY:MM:DD HH:MM:SS
        iso = dto.replace(":", "-", 2).replace(" ", "T")
        off = rec.get("OffsetTimeOriginal")
        if isinstance(off, str) and re.match(r"^[+-]\d\d:\d\d$", off):
            dt = datetime.fromisoformat(iso + off).astimezone(timezone.utc)
        else:
            dt = datetime.fromisoformat(iso).replace(tzinfo=timezone.utc)
        utc = dt.strftime("%Y-%m-%dT%H:%M:%SZ")
    return (
        float(lat) if lat is not None else None,
        float(lon) if lon is not None else None,
        utc,
        float(bearing) if bearing is not None else None,
    )


def latlon_to_tile_xy(lat: float, lon: float, z: int) -> tuple[float, float]:
    lat_r = math.radians(max(-85.0511, min(85.0511, lat)))
    n = 1 << z
    x = (lon + 180.0) / 360.0 * n
    y = (1.0 - math.log(math.tan(lat_r) + 1.0 / math.cos(lat_r)) / math.pi) / 2.0 * n
    return x, y


def choose_zoom(lat: float, size_m: float, grid: int) -> int:
    """Pick Terrarium zoom level whose ground pixel spacing roughly matches cell_m (clamped 8..13)."""
    desired_m_per_px = max(2.0, size_m / max(grid - 1, 1))
    cos_lat = max(0.15, math.cos(math.radians(lat)))
    # At zoom z, 1 tile = 256 px covering 40075016.686 * cos(lat) / 2^z metres
    z_f = math.log2((40075016.686 * cos_lat) / (256.0 * desired_m_per_px))
    return max(8, min(13, int(round(z_f))))


def fetch_tile(z: int, x: int, y: int, cache_dir: Path | None) -> Image.Image:
    n = 1 << z
    xw = x % n
    yc = max(0, min(n - 1, y))
    cache_path = (cache_dir / f"{z}_{xw}_{yc}.png") if cache_dir else None
    if cache_path and cache_path.is_file():
        return Image.open(cache_path).convert("RGB")
    url = TERRARIUM_URL.format(z=z, x=xw, y=yc)
    req = urllib.request.Request(url, headers={"User-Agent": USER_AGENT})
    with urllib.request.urlopen(req, timeout=30) as resp:
        raw = resp.read()
    if cache_path:
        cache_path.parent.mkdir(parents=True, exist_ok=True)
        cache_path.write_bytes(raw)
    return Image.open(io.BytesIO(raw)).convert("RGB")


def decode_terrarium_patch(lat: float, lon: float, size_m: float, grid: int, bearing_deg: float, cache_dir: Path | None) -> tuple[list[float], int]:
    """Download covering Terrarium tiles and bilinearly sample a (grid x grid) rotated metric slab."""
    z = choose_zoom(lat, size_m, grid)
    half = size_m * 0.5
    diag = half * math.sqrt(2.0) * 1.05
    m_lon = 111320.0 * max(0.15, math.cos(math.radians(lat)))
    dlat = diag / M_LAT
    dlon = diag / m_lon

    corners = [
        (lat + dlat, lon - dlon),
        (lat + dlat, lon + dlon),
        (lat - dlat, lon - dlon),
        (lat - dlat, lon + dlon),
    ]
    txs, tys = zip(*(latlon_to_tile_xy(la, lo, z) for la, lo in corners))
    x0, x1 = int(math.floor(min(txs))), int(math.floor(max(txs)))
    y0, y1 = int(math.floor(min(tys))), int(math.floor(max(tys)))

    ntiles = (x1 - x0 + 1) * (y1 - y0 + 1)
    while ntiles > 25 and z > 7:
        z -= 1
        txs, tys = zip(*(latlon_to_tile_xy(la, lo, z) for la, lo in corners))
        x0, x1 = int(math.floor(min(txs))), int(math.floor(max(txs)))
        y0, y1 = int(math.floor(min(tys))), int(math.floor(max(tys)))
        ntiles = (x1 - x0 + 1) * (y1 - y0 + 1)

    print(f"Fetching {ntiles} AWS Terrarium DEM tiles at zoom {z}...")
    tw = (x1 - x0 + 1) * 256
    th = (y1 - y0 + 1) * 256
    elev = [0.0] * (tw * th)
    for ty in range(y0, y1 + 1):
        for tx in range(x0, x1 + 1):
            img = fetch_tile(z, tx, ty, cache_dir)
            px = img.tobytes()
            ox = (tx - x0) * 256
            oy = (ty - y0) * 256
            for row in range(256):
                dst_base = (oy + row) * tw + ox
                src_base = row * 256 * 3
                for col in range(256):
                    i = src_base + col * 3
                    r, g, b = px[i], px[i + 1], px[i + 2]
                    elev[dst_base + col] = (r * 256.0 + g + b / 256.0) - 32768.0

    # Local frame matching site/src/islands/types.ts:
    # row 0 is far edge (-z, facing up_bearing_deg), col 0 is left edge (-x)
    br = math.radians(bearing_deg)
    # Forward (-z) = (sin br, cos br) in (east, north); Right (+x) = (cos br, -sin br)
    fwd_e, fwd_n = math.sin(br), math.cos(br)
    rgt_e, rgt_n = math.cos(br), -math.sin(br)

    out = [0.0] * (grid * grid)
    step = size_m / (grid - 1)
    for j in range(grid):
        # j=0 -> far (-z) -> +half along forward; j=grid-1 -> near (+z) -> -half along forward
        f_dist = half - j * step
        for i in range(grid):
            r_dist = -half + i * step
            east = r_dist * rgt_e + f_dist * fwd_e
            north = r_dist * rgt_n + f_dist * fwd_n
            la = lat + north / M_LAT
            lo = lon + east / m_lon
            fx, fy = latlon_to_tile_xy(la, lo, z)
            u = max(0.0, min(tw - 1.0001, (fx - x0) * 256.0))
            v = max(0.0, min(th - 1.0001, (fy - y0) * 256.0))
            ui, vi = int(u), int(v)
            fu, fv = u - ui, v - vi
            k = vi * tw + ui
            a = elev[k] + (elev[k + 1] - elev[k]) * fu
            b = elev[k + tw] + (elev[k + tw + 1] - elev[k + tw]) * fu
            out[j * grid + i] = a + (b - a) * fv
    return out, z


def fetch_weather(lat: float, lon: float, utc: str) -> dict | None:
    """Fetch hourly historical conditions from Open-Meteo Archive API (ECMWF IFS, CC BY 4.0)."""
    dt = datetime.fromisoformat(utc.replace("Z", "+00:00")).astimezone(timezone.utc)
    day = dt.strftime("%Y-%m-%d")
    params = urllib.parse.urlencode(
        {
            "latitude": f"{lat:.4f}",
            "longitude": f"{lon:.4f}",
            "start_date": day,
            "end_date": day,
            "hourly": "temperature_2m,cloud_cover,wind_speed_10m,wind_direction_10m,precipitation",
            "timezone": "UTC",
        }
    )
    url = f"{OPEN_METEO_URL}?{params}"
    try:
        req = urllib.request.Request(url, headers={"User-Agent": USER_AGENT})
        with urllib.request.urlopen(req, timeout=20) as resp:
            data = json.loads(resp.read().decode("utf-8"))
        hr = dt.hour
        h = data.get("hourly", {})
        return {
            "source": "Open-Meteo Historical Weather API (ECMWF IFS, CC BY 4.0)",
            "utc": utc,
            "temperature_c": h.get("temperature_2m", [None])[hr],
            "cloud_cover_pct": h.get("cloud_cover", [None])[hr],
            "wind_speed_kmh": h.get("wind_speed_10m", [None])[hr],
            "wind_direction_deg": h.get("wind_direction_10m", [None])[hr],
            "precipitation_mm": h.get("precipitation", [None])[hr],
        }
    except Exception as exc:
        print(f"Weather fetch skipped ({exc}); island still builds cleanly.")
        return None


def main() -> None:
    ap = argparse.ArgumentParser(description="Generate a real-terrain Archipelago island from any coordinate.")
    ap.add_argument("--photo", type=Path, help="Optional geotagged photo to extract lat/lon/UTC/bearing from EXIF")
    ap.add_argument("--lat", type=float, help="Center latitude (degrees)")
    ap.add_argument("--lon", type=float, help="Center longitude (degrees)")
    ap.add_argument("--utc", type=str, help="Capture instant in ISO-8601 UTC (e.g. 2025-07-04T23:30:00Z)")
    ap.add_argument("--bearing", type=float, default=None, help="Compass bearing facing the far (-z) edge, deg (0=N)")
    ap.add_argument("--size-km", type=float, default=6.0, help="Slab width and depth in kilometres (default 6.0)")
    ap.add_argument("--grid", type=int, default=513, help="Heightfield samples per side (default 513)")
    ap.add_argument("--name", type=str, help="Island slug (folder name)")
    ap.add_argument("--title", type=str, help="Display title shown in the viewer")
    ap.add_argument("--out", type=Path, default=Path("site/public/_islands/custom"), help="Output custom islands root")
    ap.add_argument("--cache", type=Path, default=Path(".cache/terrarium"), help="Tile cache directory")
    args = ap.parse_args()

    lat, lon, utc, bearing = args.lat, args.lon, args.utc, args.bearing
    if args.photo:
        p_lat, p_lon, p_utc, p_br = extract_photo_exif(args.photo)
        lat = lat if lat is not None else p_lat
        lon = lon if lon is not None else p_lon
        utc = utc or p_utc
        bearing = bearing if bearing is not None else p_br

    if lat is None or lon is None:
        sys.exit("Provide --lat and --lon (or a geotagged --photo with exiftool installed).")
    if bearing is None:
        bearing = 0.0
    if not utc:
        utc = "2025-07-15T22:00:00Z"

    name = slugify(args.name or (args.photo.stem if args.photo else f"island-{lat:.2f}-{lon:.2f}"))
    title = args.title or name.replace("-", " ").title()
    size_m = round(args.size_km * 1000.0, 2)
    grid = max(65, min(1025, args.grid))

    elev, zoom = decode_terrarium_patch(lat, lon, size_m, grid, bearing, args.cache)
    min_m = min(elev)
    max_m = max(elev)
    span = max(1e-3, max_m - min_m)

    # Encode uint16-le matching site/src/islands/heightfield.ts
    q = [max(0, min(65535, int(round((v - min_m) / span * 65535.0)))) for v in elev]
    raw_bin = struct.pack(f"<{len(q)}H", *q)
    bin_sha = hashlib.sha256(raw_bin).hexdigest()

    dest = args.out / name
    dest.mkdir(parents=True, exist_ok=True)
    (dest / "heights.bin").write_bytes(raw_bin)

    cell_m = round(size_m / (grid - 1), 3)
    has_water = min_m <= 1.0 and max_m > 2.0
    sea_level_m = 0.0 if has_water else round(min_m, 3)

    heights_meta = {
        "name": name,
        "width": grid,
        "height": grid,
        "size_m": [size_m, size_m],
        "cell_m": [cell_m, cell_m],
        "encoding": "uint16-le",
        "min_m": round(min_m, 3),
        "max_m": round(max_m, 3),
        "sea_level_m": sea_level_m,
        "up_bearing_deg": round(bearing, 2),
        "centre": {"lat": round(lat, 6), "lon": round(lon, 6)},
        "layout": "row 0 is the far edge (-z, facing up_bearing_deg); column 0 is the left edge (-x)",
        "bin_sha256": bin_sha,
        "sources": [
            {
                "dataset": f"AWS Open Data Mapzen/Terrarium DEM tiles (zoom {zoom})",
                "url": "https://registry.opendata.aws/terrain-tiles/",
            }
        ],
    }
    (dest / "heights.json").write_text(json.dumps(heights_meta, indent=2) + "\n", encoding="utf-8")

    weather = fetch_weather(lat, lon, utc)
    island_meta = {
        "id": name,
        "title": title,
        "subtitle": f"{lat:.4f}, {lon:.4f} · {args.size_km:g} km slab",
        "utc": utc,
        "centre": heights_meta["centre"],
        "up_bearing_deg": heights_meta["up_bearing_deg"],
        "elevation_range_m": [round(min_m, 1), round(max_m, 1)],
        "has_water": has_water,
        "weather": weather,
        "heights_bin": f"/_islands/custom/{name}/heights.bin",
        "heights_json": f"/_islands/custom/{name}/heights.json",
    }
    (dest / "island.json").write_text(json.dumps(island_meta, indent=2) + "\n", encoding="utf-8")

    # Update manifest index.json
    index_path = args.out / "index.json"
    entries = []
    if index_path.is_file():
        entries = [e for e in json.loads(index_path.read_text(encoding="utf-8")) if e.get("id") != name]
    entries.append(
        {
            "id": name,
            "title": title,
            "subtitle": island_meta["subtitle"],
            "utc": utc,
            "elevation_range_m": island_meta["elevation_range_m"],
            "has_water": has_water,
        }
    )
    entries.sort(key=lambda e: e["id"])
    index_path.write_text(json.dumps(entries, indent=2) + "\n", encoding="utf-8")

    print(f"Wrote {dest}/ ({len(raw_bin) / 1024:.0f} KB, elev {min_m:.1f}..{max_m:.1f} m, water={has_water})")
    if weather:
        print(f"Weather ({utc}): {weather['temperature_c']} C, clouds {weather['cloud_cover_pct']}%, wind {weather['wind_speed_kmh']} km/h")


if __name__ == "__main__":
    main()
