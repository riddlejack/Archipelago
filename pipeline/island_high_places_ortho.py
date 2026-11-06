"""What the ground of High places' village inlay is covered with, from above: basemap.at's orthophoto resampled onto
the inlay's 1 m grid, read as green (grass, gardens, shrubs, trees) or bare (rock, scree, gravel, paving).

Why (Jack, November 6, N55, "the mountain is eating the town"; the proxy's walk after the town's fabric landed). The
survey's rock rule (island_high_places.py: steep ground with no surveyed canopy is bare rock) cannot tell a steep
garden, a wooded bank whose trees were cleared from the canopy round the houses (near_built), or a terrace under ivy,
from the cliff. The orthophoto can: beside Maria am Berg and up the slopes behind Gosaumühlstraße it is green where the
rule painted pale limestone. The fabric bake (island_high_places_fabric.py) lets it overrule the rock rule.

Source: basemap.at, `bmaporthofoto30cm` (Austria's orthophoto mosaic), Web Mercator tiles at zoom 18 (0.40 m a pixel
at this latitude), licence CC BY 4.0, "Datenquelle: basemap.at". The tiles are cached under
pipeline/terrain_cache/hallstatt-ortho/ (gitignored, re-fetched when missing).

    pipeline/.venv/bin/python -m pipeline.island_high_places_ortho [--public <site/public>]   # writes ortho-check.png
"""
import argparse
import json
import math
import time
import urllib.request
from pathlib import Path

import cv2
import numpy as np
from pyproj import Transformer

from . import island_high_places as hp
from . import paths

URL = "https://mapsneu.wien.gv.at/basemap/bmaporthofoto30cm/normal/google3857/{z}/{y}/{x}.jpeg"
ZOOM = 18
CACHE = paths.PIPELINE_DIR / "terrain_cache" / "hallstatt-ortho"
CREDIT = "Orthophoto: basemap.at (bmaporthofoto30cm), CC BY 4.0, Datenquelle: basemap.at"


def _tile_xy(lat, lon, z=ZOOM):
    n = 2 ** z
    x = (lon + 180) / 360 * n
    y = (1 - math.log(math.tan(math.radians(lat)) + 1 / math.cos(math.radians(lat))) / math.pi) / 2 * n
    return x, y


def _tile(x, y, log):
    p = CACHE / f"{ZOOM}-{x}-{y}.jpeg"
    if not p.exists():
        CACHE.mkdir(parents=True, exist_ok=True)
        req = urllib.request.Request(URL.format(z=ZOOM, x=x, y=y), headers={"User-Agent": hp.USER_AGENT})
        for attempt in range(3):
            try:
                with urllib.request.urlopen(req, timeout=30) as r:
                    p.write_bytes(r.read())
                break
            except Exception as e:  # noqa: BLE001 (a tile service hiccup: retry, then fail loudly)
                if attempt == 2:
                    raise RuntimeError(f"basemap.at tile {x},{y}: {e}") from e
                time.sleep(2)
        log(f"ortho: fetched {p.name}")
    im = cv2.imread(str(p), cv2.IMREAD_COLOR)
    if im is None or im.shape[:2] != (256, 256):
        raise RuntimeError(f"basemap.at tile {p.name} is not a 256 px image")
    return im


def cover(meta, log=print):
    """The inlay's grid (meta: its heights.json) as (rgb float 0..1, h x w x 3; green 0..1; bare 0..1)."""
    w, h = meta["width"], meta["height"]
    x0, z0, x1, z1 = meta["rect_in_cut"]
    cell = meta["cell_m"][0] if isinstance(meta["cell_m"], list) else meta["cell_m"]
    # each cell's map position (world x = map north + 1200, world z = map east + 200; rows run with z, columns with x)
    cols, rows = np.meshgrid(np.arange(w), np.arange(h))
    north = x0 + cols * cell - 1200.0
    east = z0 + rows * cell - 200.0
    to_ll = Transformer.from_crs(hp.LOCAL_SRS, "EPSG:4326", always_xy=True)
    lon, lat = to_ll.transform(east.ravel(), north.ravel())
    n = 2 ** ZOOM
    tx = (np.asarray(lon) + 180) / 360 * n
    lr = np.radians(np.asarray(lat))
    ty = (1 - np.log(np.tan(lr) + 1 / np.cos(lr)) / math.pi) / 2 * n
    ax, bx, ay, by = int(tx.min()), int(tx.max()), int(ty.min()), int(ty.max())
    mosaic = np.zeros(((by - ay + 1) * 256, (bx - ax + 1) * 256, 3), np.uint8)
    for yy in range(ay, by + 1):
        for xx in range(ax, bx + 1):
            mosaic[(yy - ay) * 256:(yy - ay + 1) * 256, (xx - ax) * 256:(xx - ax + 1) * 256] = _tile(xx, yy, log)
    mx = ((tx - ax) * 256 - 0.5).reshape(h, w).astype(np.float32)
    my = ((ty - ay) * 256 - 0.5).reshape(h, w).astype(np.float32)
    # 0.4 m pixels onto 1 m cells: blur to the cell first so the read is the cell's mean, not one pixel's
    src = cv2.GaussianBlur(mosaic, (0, 0), 0.5 * cell / 0.40)
    bgr = cv2.remap(src, mx, my, cv2.INTER_LINEAR, borderMode=cv2.BORDER_REPLICATE)
    rgb = bgr[..., ::-1].astype(np.float32) / 255
    r, g, b = rgb[..., 0], rgb[..., 1], rgb[..., 2]
    s = r + g + b + 1e-3
    exg = (2 * g - r - b) / s                      # excess green: leaves and grass well over 0, stone and render near 0
    v = rgb.max(-1)
    sat = (v - rgb.min(-1)) / (v + 1e-3)
    green = np.clip((exg - 0.03) / 0.07, 0, 1) * np.clip((v - 0.06) / 0.08, 0, 1)
    # bare: pale and grey (limestone, scree, gravel); a deep shadow is neither
    bare = np.clip((0.10 - exg) / 0.06, 0, 1) * np.clip((v - 0.30) / 0.15, 0, 1) * np.clip((0.35 - sat) / 0.15, 0, 1)
    # a few metres of context: a cell's cover is its neighbourhood's (a single leaf or stone does not decide)
    green = cv2.GaussianBlur(green, (0, 0), 1.2)
    bare = cv2.GaussianBlur(bare, (0, 0), 1.2)
    log(f"ortho: {mosaic.shape[1] // 256}x{mosaic.shape[0] // 256} tiles at zoom {ZOOM}; green {np.mean(green > 0.5) * 100:.0f}%, "
        f"bare {np.mean(bare > 0.5) * 100:.0f}% of the inlay")
    return rgb, green, bare


if __name__ == "__main__":
    ap = argparse.ArgumentParser()
    ap.add_argument("--public", default=str(Path(__file__).resolve().parent.parent / "site" / "public"))
    ap.add_argument("--out", default=None, help="a check picture: the photo, green, bare side by side")
    a = ap.parse_args()
    d = Path(a.public) / "_islands" / "high-places" / "bowl-village" / "inlay"
    meta = json.loads((d / "heights.json").read_text())
    rgb, green, bare = cover(meta)
    if a.out:
        g3 = np.dstack([green * 0.2, green, green * 0.2])
        b3 = np.dstack([bare, bare * 0.8, bare * 0.6])
        cv2.imwrite(a.out, (np.clip(np.hstack([rgb, g3, b3]), 0, 1)[..., ::-1] * 255).astype(np.uint8))
