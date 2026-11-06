"""The land and lake beyond High places' slab (bowl-village), for the far shore seen from inside it: Copernicus GLO-30
on a 50 m grid round the slab, metres over the lake, for site/src/islands/high-places/far-shore.ts.

Why (November 6, the proxy's walk of N60): from the Welterbeblick skywalk, 340 m over the town, the lake ran out to the
slab's straight edge under empty sky: no far shore, no Sarstein, no Obertraun. The slab stays the islands' diorama from
the orbit; from inside it, low, the world goes on (far-shore.ts fades it in only there; `?farshore=0` the slab's edge).

What. `bowl-village/far.bin` (float32, rows by world z, columns by world x, metres over the lake; the lake's own surface
is written as exactly 0) and `bowl-village/far.json` (the grid: world x0, z0 of the first sample, cell, cols, rows; the
slab's footprint, which the grid's lines run along). The grid runs 9 km past the slab north and south, 9 km east (the
lake's far side and the mountains over it) and 5 km west (behind the wall over the town).

Source: Copernicus DEM GLO-30 (the tile already cached for the light's ridges, island_high_places.py), a surface model:
the forest's top, not the ground, which at 50 m and kilometres off is what the eye sees. Heights over the lake as the
light's far field takes them (the lake's surface in GLO-30 at 504.47 m).

    pipeline/.venv/bin/python -m pipeline.island_high_places_far [--public <site/public>]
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
from . import island_high_places_ortho as ortho
from . import terrain

CELL = 50.0
BEYOND = {"north": 9000.0, "south": 9000.0, "east": 9000.0, "west": 5000.0}
#: the lake's surface in GLO-30 (as island_high_places.py's far field takes it)
LAKE_GLO_M = 504.47
#: basemap.at's orthophoto for the cover: zoom 13, 12.9 m a pixel here (48 tiles for the whole grid)
COVER_ZOOM = 13
#: the light's field runs this far past the grid east (the ridges a low eastern sun comes over) and north (its bearing)
LIGHT_PAST = {"east": 16000.0, "north": 6000.0, "south": 1000.0, "west": 500.0}


def _tile(x, y, log):
    p = ortho.CACHE / f"{COVER_ZOOM}-{x}-{y}.jpeg"
    if not p.exists():
        ortho.CACHE.mkdir(parents=True, exist_ok=True)
        req = urllib.request.Request(ortho.URL.format(z=COVER_ZOOM, x=x, y=y), headers={"User-Agent": hp.USER_AGENT})
        for attempt in range(3):
            try:
                with urllib.request.urlopen(req, timeout=30) as r:
                    p.write_bytes(r.read())
                break
            except Exception as e:  # noqa: BLE001 (a tile service hiccup: retry, then fail loudly)
                if attempt == 2:
                    raise RuntimeError(f"basemap.at tile {x},{y}: {e}") from e
                time.sleep(2)
        log(f"far: fetched {p.name}")
    im = cv2.imread(str(p), cv2.IMREAD_COLOR)
    if im is None or im.shape[:2] != (256, 256):
        raise RuntimeError(f"basemap.at tile {p.name} is not a 256 px image")
    return im


#: the land's detail texture: metres a texel, and the ratio's clip either side of 1
DETAIL_M = 12.5
DETAIL_CLIP = (0.5, 1.7)


def _mosaic(lon, lat, log):
    """basemap.at's tiles over these points at COVER_ZOOM: (the mosaic BGR, the points' pixel x, pixel y in it)."""
    n = 2 ** COVER_ZOOM
    tx = (np.asarray(lon) + 180) / 360 * n
    lr = np.radians(np.asarray(lat))
    ty = (1 - np.log(np.tan(lr) + 1 / np.cos(lr)) / math.pi) / 2 * n
    ax, bx, ay, by = int(tx.min()), int(tx.max()), int(ty.min()), int(ty.max())
    mosaic = np.zeros(((by - ay + 1) * 256, (bx - ax + 1) * 256, 3), np.uint8)
    for yy in range(ay, by + 1):
        for xx in range(ax, bx + 1):
            mosaic[(yy - ay) * 256:(yy - ay + 1) * 256, (xx - ax) * 256:(xx - ax + 1) * 256] = _tile(xx, yy, log)
    return mosaic, (tx - ax) * 256 - 0.5, (ty - ay) * 256 - 0.5


def _detail(x0, z0, cols, rows, ce, cn, to_ll, d, log):
    """far-detail.webp: the land's light and dark at DETAIL_M a texel, from the orthophoto (its luminance over its own
    mean across about 150 m, DETAIL_CLIP, 128 = 1): the gullies, scree fans, rock bands and forest aisles a 50 m grid
    cannot carry. Texel (column, row) = world (x, z) from (x0, z0), as the grid's own order."""
    from PIL import Image
    W = int(round((cols - 1) * CELL / DETAIL_M)) + 1
    H = int(round((rows - 1) * CELL / DETAIL_M)) + 1
    X, Z = np.meshgrid(x0 + np.arange(W) * DETAIL_M, z0 + np.arange(H) * DETAIL_M)
    lon, lat = to_ll.transform((Z + ce).ravel(), (X + cn).ravel())
    mosaic, mx, my = _mosaic(lon, lat, log)
    L = cv2.cvtColor(mosaic, cv2.COLOR_BGR2GRAY).astype(np.float32) / 255 + 0.02
    ratio = L / cv2.GaussianBlur(L, (0, 0), 150 / 12.9)
    ratio = cv2.GaussianBlur(ratio, (0, 0), 0.45 * DETAIL_M / 12.9)
    r = cv2.remap(ratio, mx.reshape(H, W).astype(np.float32), my.reshape(H, W).astype(np.float32), cv2.INTER_LINEAR,
                  borderMode=cv2.BORDER_REPLICATE)
    q = np.clip(np.round(np.clip(r, *DETAIL_CLIP) * 128), 0, 255).astype(np.uint8)
    Image.fromarray(q, "L").save(d / "far-detail.webp", quality=82, method=6)
    log(f"far: detail {W} x {H} at {DETAIL_M} m, ratio 5-95% {np.percentile(r, 5):.2f}-{np.percentile(r, 95):.2f}")
    return W, H


def _cover(lon, lat, shape, log):
    """What covers the ground at each vertex, from basemap.at's orthophoto at zoom 13 (two flights meet in the grid,
    a blue-green one over the lake and an olive one over the Dachstein, so the read is by excess green and value,
    not by hue): (forest, meadow, bare), each 0..1, the share of the vertex's 50 m cell. Bare is pale and grey
    (limestone, scree, the Dachstein's karst); meadow is a bright green (the valleys' fields, the alms, lawns);
    forest is the rest of the green and the dark (a summer orthophoto's shade on a north face is under trees or rock;
    the material takes the forest off above the tree line)."""
    mosaic, px, py = _mosaic(lon, lat, log)
    rgb = mosaic[..., ::-1].astype(np.float32) / 255
    r, g, b = rgb[..., 0], rgb[..., 1], rgb[..., 2]
    exg = (2 * g - r - b) / (r + g + b + 1e-3)
    v = rgb.max(-1)
    sat = (v - rgb.min(-1)) / (v + 1e-3)
    bare = np.clip((0.08 - exg) / 0.06, 0, 1) * np.clip((v - 0.38) / 0.12, 0, 1) * np.clip((0.4 - sat) / 0.15, 0, 1)
    meadow = np.clip((exg - 0.04) / 0.06, 0, 1) * np.clip((v - 0.30) / 0.08, 0, 1) * (1 - bare)
    # (a road, a lift's cut or a stream's gravel is a pixel or two wide: at 50 m it would smear into a band of open
    # ground across the forest, so what is open or bare must be a few pixels across: an opening by 3 x 3)
    k3 = np.ones((3, 3), np.uint8)
    meadow = cv2.morphologyEx(meadow, cv2.MORPH_OPEN, k3)
    bare = cv2.morphologyEx(bare, cv2.MORPH_OPEN, k3)
    forest = np.clip(1 - bare - meadow, 0, 1)
    # 12.9 m pixels onto 50 m cells: each mask's mean over the cell
    mx = px.reshape(shape).astype(np.float32)
    my = py.reshape(shape).astype(np.float32)
    out = []
    for k in (forest, meadow, bare):
        k = cv2.GaussianBlur(k, (0, 0), 0.5 * CELL / 12.9)
        out.append(cv2.remap(k, mx, my, cv2.INTER_LINEAR, borderMode=cv2.BORDER_REPLICATE))
    log(f"far: cover from {mosaic.shape[1] // 256}x{mosaic.shape[0] // 256} tiles at zoom {COVER_ZOOM}: forest {out[0].mean() * 100:.0f}%, "
        f"meadow {out[1].mean() * 100:.0f}%, bare {out[2].mean() * 100:.0f}%")
    return out


#: the lake's horizon: this many bearings, and the march out to this far (metres)
HORIZON_AZ = 16
HORIZON_M = 16000.0
#: the horizon's elevation is stored as degrees times this (0..255: up to 40 degrees)
HORIZON_SCALE = 6.375


def _horizon(h, x0, z0, wet, log):
    """For each lake vertex, the land's elevation over the water seen from it at HORIZON_AZ bearings (degrees,
    times HORIZON_SCALE): the far lake's mirror shows the mountains below that and the sky above it, as the real
    one does (far-shore.ts). Bearing k is the world direction (x, z) = (cos, sin) of k * 360 / HORIZON_AZ degrees
    (x north, z east). The grid's own heights (inside the slab's footprint too: GLO-30 covers it)."""
    rows, cols = h.shape
    r, c = np.nonzero(wet)
    px, pz = x0 + c * CELL, z0 + r * CELL
    d = np.arange(1, int(HORIZON_M / CELL) + 1, dtype=np.float32) * CELL
    out = np.zeros((len(r), HORIZON_AZ), np.uint8)
    for k in range(HORIZON_AZ):
        a = 2 * math.pi * k / HORIZON_AZ
        sx = ((px[:, None] + math.cos(a) * d[None]) - x0) / CELL
        sz = ((pz[:, None] + math.sin(a) * d[None]) - z0) / CELL
        hh = cv2.remap(h, sx.astype(np.float32), sz.astype(np.float32), cv2.INTER_LINEAR, borderMode=cv2.BORDER_REPLICATE)
        el = np.degrees(np.arctan(np.max(hh / d[None], axis=1)))
        out[:, k] = np.clip(np.round(np.maximum(el, 0) * HORIZON_SCALE), 0, 255).astype(np.uint8)
    log(f"far: the lake's horizon at {len(r)} vertices, {HORIZON_AZ} bearings: median {np.median(out) / HORIZON_SCALE:.1f} deg")
    return out


def _light(north, east, grid, to_ll, log):
    """The minute after DAWN['from'] at which the sun first reaches each vertex (island_high_places._arrival's rule
    and its sun, over GLO-30 on its own 50 m north-up field running LIGHT_PAST beyond the grid), as the slab's
    light.png has it: round(minute * 254 / DAWN['minutes']), 255 for never."""
    n0, n1 = north.min() - LIGHT_PAST["south"], north.max() + LIGHT_PAST["north"]
    e0, e1 = east.min() - LIGHT_PAST["west"], east.max() + LIGHT_PAST["east"]
    fr, fc = int((n1 - n0) / CELL) + 1, int((e1 - e0) / CELL) + 1
    FN = n1 - np.arange(fr) * CELL  # rows run north to south
    FE = e0 + np.arange(fc) * CELL
    E, N = np.meshgrid(FE, FN)
    lon, lat = to_ll.transform(E.ravel(), N.ravel())
    g = np.asarray(grid.values, dtype=np.float32).reshape(grid.height, grid.width)
    gx = ((np.asarray(lon) - grid.lon0) / grid.dlon).reshape(fr, fc).astype(np.float32)
    gy = ((grid.lat0 - np.asarray(lat)) / grid.dlat).reshape(fr, fc).astype(np.float32)
    field = cv2.remap(cv2.GaussianBlur(g, (0, 0), 0.6), gx, gy, cv2.INTER_LINEAR, borderMode=cv2.BORDER_REPLICATE) - LAKE_GLO_M
    # the vertices in the field
    vx = ((east - e0) / CELL).astype(np.float32)
    vy = ((n1 - north) / CELL).astype(np.float32)
    hv = cv2.remap(field, vx, vy, cv2.INTER_LINEAR)
    first = np.full(north.shape, 255, np.uint8)
    for m, alt, az in hp._sun_table():
        if alt <= -0.6:
            continue
        S = hp._sweep(field, CELL, alt, az)
        sv = cv2.remap(np.maximum(S, -1e6), vx, vy, cv2.INTER_LINEAR)
        new = (hv >= sv - 1.0) & (first == 255)
        first[new] = min(254, int(round(m * 254 / hp.DAWN["minutes"])))
    log(f"far: the sun reaches {(first < 255).mean() * 100:.0f}% of the grid by {hp.DAWN['minutes']} min after {hp.DAWN['from']}")
    return first


def bake(public: Path, log=print):
    d = public / "_islands" / "high-places" / "bowl-village"
    meta = json.loads((d / "heights.json").read_text())
    W, D = meta["size_m"]
    ce, cn = meta["centre_map_m"]
    assert meta["up_bearing_deg"] == 270.0, "far shore: written for bowl-village's frame (world x north, z east)"
    # world x = map north - cn, world z = map east - ce (bowl-village: up bearing 270)
    x0 = -W / 2 - BEYOND["south"]
    x1 = W / 2 + BEYOND["north"]
    z0 = -D / 2 - BEYOND["west"]
    z1 = D / 2 + BEYOND["east"]
    cols = int(round((x1 - x0) / CELL)) + 1
    rows = int(round((z1 - z0) / CELL)) + 1
    xs = x0 + np.arange(cols) * CELL
    zs = z0 + np.arange(rows) * CELL
    X, Z = np.meshgrid(xs, zs)
    north, east = X + cn, Z + ce
    to_ll = Transformer.from_crs(hp.LOCAL_SRS, "EPSG:4326", always_xy=True)
    lon, lat = to_ll.transform(east.ravel(), north.ravel())
    grid = terrain.read_dem(terrain.DEFAULT_CACHE / "source" / f"{terrain.cop30_tile_name(*hp.ORIGIN)}.tif")
    g = np.asarray(grid.values, dtype=np.float32).reshape(grid.height, grid.width)
    mx = ((np.asarray(lon) - grid.lon0) / grid.dlon).reshape(rows, cols).astype(np.float32)
    my = ((grid.lat0 - np.asarray(lat)) / grid.dlat).reshape(rows, cols).astype(np.float32)
    inside = (mx >= 0) & (mx < grid.width - 1) & (my >= 0) & (my < grid.height - 1)
    assert inside.all(), "far shore: the grid runs off the GLO-30 tile"
    # 30 m samples onto 50 m: the cell's mean, not one sample
    src = cv2.GaussianBlur(g, (0, 0), 0.6)
    h = cv2.remap(src, mx, my, cv2.INTER_LINEAR) - LAKE_GLO_M
    # the lake: flat and at its level (GLO-30's water is flattened; within a metre and level over its neighbours)
    lo, hi = cv2.erode(h, np.ones((3, 3), np.uint8)), cv2.dilate(h, np.ones((3, 3), np.uint8))
    lake = (np.abs(h) < 1.2) & (hi - lo < 1.5)
    n, lab = cv2.connectedComponents(lake.astype(np.uint8), connectivity=4)
    sizes = np.bincount(lab.ravel())
    sizes[0] = 0
    lake = lab == int(np.argmax(sizes))  # the Hallstätter See (small flats are meadows, not water)
    h = np.where(lake, 0.0, np.maximum(h, 0.5)).astype(np.float32)
    h.tofile(d / "far.bin")
    # per vertex, four bytes: the sun's arrival (as light.png), forest, meadow, bare (0..255 shares of the cell)
    first = _light(north, east, grid, to_ll, log)
    forest, meadow, bare = _cover(lon, lat, (rows, cols), log)
    cover = np.stack([first, *(np.clip(np.round(k * 255), 0, 255).astype(np.uint8) for k in (forest, meadow, bare))], -1)
    cover.astype(np.uint8).tofile(d / "far-cover.bin")
    _horizon(h, x0, z0, lake, log).tofile(d / "far-horizon.bin")
    dw, dh = _detail(x0, z0, cols, rows, ce, cn, to_ll, d, log)
    doc = {
        "$comment": "pipeline/island_high_places_far.py: the land and lake beyond the slab, for far-shore.ts",
        "x0": x0, "z0": z0, "cell": CELL, "cols": cols, "rows": rows, "order": "rows by world z, columns by world x",
        "footprint": [-W / 2, -D / 2, W / 2, D / 2], "lake_cells": int(lake.sum()),
        "cover": "far-cover.bin: per vertex (the same order) four bytes: the sun's arrival (minute * 254 / 150 after "
                 "06:00, 255 never), forest, meadow, bare (shares of the cell, 0..255)",
        "horizon": f"far-horizon.bin: for each lake vertex in order, {HORIZON_AZ} bytes: the land's elevation seen from it "
                   f"at bearing k (world x, z = cos, sin of k * 360 / {HORIZON_AZ}), degrees times {HORIZON_SCALE}",
        "horizon_az": HORIZON_AZ, "horizon_scale": HORIZON_SCALE,
        "detail": f"far-detail.webp: {dw} x {dh} texels at {DETAIL_M} m from (x0, z0), columns by world x, rows by world z: "
                  "the orthophoto's light and dark over its mean across 150 m, 128 = 1",
        "detail_size": [dw, dh], "detail_m": DETAIL_M,
        "cover_source": ortho.CREDIT + f" (zoom {COVER_ZOOM})",
        "source": "Copernicus DEM GLO-30, produced using Copernicus WorldDEM-30 (c) DLR e.V. 2010-2014 and (c) Airbus "
                  "Defence and Space GmbH 2014-2018 provided under COPERNICUS by the European Union and ESA",
    }
    (d / "far.json").write_text(json.dumps(doc, indent=1) + "\n")
    log(f"far: {cols} x {rows} at {CELL:.0f} m, {h.max():.0f} m over the lake at most, lake {lake.mean() * 100:.1f}% of the grid")


if __name__ == "__main__":
    ap = argparse.ArgumentParser()
    ap.add_argument("--public", default=str(Path(__file__).resolve().parent.parent / "site" / "public"))
    bake(Path(ap.parse_args().public))
