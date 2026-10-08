"""Top-down: the measured seabed (VCDEM 2021, 2.5 m) against the drawn one, in the near cut's frame."""
import json, math, sys
import numpy as np, rasterio
from PIL import Image, ImageDraw
ROOT = "~/Documents/ChatGPT/Personal Website/"
OUT = sys.argv[1]
LATC, LONC, B = -38.661903, 143.097768, math.radians(40.0)
m_lat = 111132.954 - 559.822 * math.cos(2 * math.radians(LATC)) + 1.175 * math.cos(4 * math.radians(LATC))
m_lon = 111320.0 * math.cos(math.radians(LATC))
src = rasterio.open(ROOT + "pipeline/terrain_cache/source/australia/vcdem2021/vcdem2021_filled_aoi_gda2020.tif")
dem = src.read(1).astype(np.float64); nod = src.nodata
X0, X1, Z0, Z1, S = -320.0, 660.0, -260.0, 260.0, 1.0
xs = np.arange(X0, X1, S); zs = np.arange(Z0, Z1, S)
X, Z = np.meshgrid(xs, zs)
lat = LATC + (-X * math.sin(B) - Z * math.cos(B)) / m_lat + 0.000013
lon = LONC + (X * math.cos(B) - Z * math.sin(B)) / m_lon + 0.000006
T = ~src.transform
cc, rr = T * (lon.ravel(), lat.ravel())
r = np.clip(np.floor(rr).astype(int), 0, dem.shape[0] - 1).reshape(X.shape); c = np.clip(np.floor(cc).astype(int), 0, dem.shape[1] - 1).reshape(X.shape)
h = dem[r, c]; h[h == nod] = np.nan
def colour(h):
    img = np.zeros(h.shape + (3,))
    # land: hillshade over tan/green
    gy, gx = np.gradient(np.nan_to_num(h, nan=0.0), S)
    sh = np.clip(0.6 + 0.4 * (-gx * 0.6 - gy * 0.8) / np.sqrt(1 + gx**2 + gy**2), 0.15, 1)
    land = np.stack([0.80 * sh, 0.70 * sh, 0.52 * sh], -1)
    bands = [(-0.0, (0.86, 0.80, 0.62)), (-1, (0.55, 0.85, 0.80)), (-2, (0.35, 0.75, 0.78)), (-4, (0.22, 0.60, 0.74)),
             (-6, (0.15, 0.45, 0.68)), (-8, (0.10, 0.33, 0.58)), (-10, (0.07, 0.22, 0.45)), (-1e9, (0.04, 0.12, 0.30))]
    sea = np.zeros_like(img)
    for i, (lo_, col) in enumerate(bands[:-1]):
        hi = bands[i - 1][0] if i else 1.0
        m = (h <= hi) & (h > bands[i + 1][0]) if False else None
    # simple: assign by thresholds
    edges = [0.5, -1, -2, -4, -6, -8, -10]
    cols = [(0.86, 0.80, 0.62), (0.55, 0.85, 0.80), (0.35, 0.75, 0.78), (0.22, 0.60, 0.74), (0.15, 0.45, 0.68), (0.10, 0.33, 0.58), (0.07, 0.22, 0.45), (0.04, 0.12, 0.30)]
    idx = np.zeros(h.shape, int)
    for e in edges: idx += (np.nan_to_num(h, nan=-99) < e)
    sea = np.array(cols)[idx] * sh[..., None] ** 0.3
    img = np.where((np.nan_to_num(h, nan=-99) > 0.5)[..., None], land, sea)
    img[np.isnan(h)] = (1, 0, 1)
    return (np.clip(img, 0, 1) * 255).astype(np.uint8)
im = Image.fromarray(colour(h)[::1, ::1])
# the drawn bed of today's near cut, same frame, same colours
meta = json.load(open(ROOT + "site/src/islands/australia/near/heights.json"))
raw = np.fromfile(ROOT + "site/src/islands/australia/near/heights.bin", dtype="<u2").reshape(meta["height"], meta["width"])
hn = meta["min_m"] + raw / 65535.0 * (meta["max_m"] - meta["min_m"])
hd = np.full(h.shape, np.nan)
ii = ((X + 260) / 0.5).round().astype(int); jj = ((Z + 190) / 0.5).round().astype(int)
ok = (ii >= 0) & (ii < meta["width"]) & (jj >= 0) & (jj < meta["height"])
hd[ok] = hn[jj[ok], ii[ok]]
im2 = Image.fromarray(colour(hd)); 
for img_ in (im, im2):
    d = ImageDraw.Draw(img_)
    def rect(x0, z0, x1, z1, col, w=3):
        d.rectangle([x0 - X0, z0 - Z0, x1 - X0, z1 - Z0], outline=col, width=w)
    rect(-260, -190, 260, 190, (255, 255, 255))
    rect(-240, -200, 600, 180, (255, 200, 0))
    vx, vz = 569.0, -171.8
    d.ellipse([vx - X0 - 7, vz - Z0 - 7, vx - X0 + 7, vz - Z0 + 7], fill=(255, 40, 40))
    b = math.radians(295.7 - 40.0)
    for half in (-19.3, 19.3):
        bb = b + math.radians(half)
        d.line([vx - X0, vz - Z0, vx - X0 + 900 * math.sin(bb), vz - Z0 - 900 * math.cos(bb)], fill=(255, 40, 40), width=2)
W = im.width
sheet = Image.new("RGB", (W, im.height * 2 + 10), (20, 20, 20))
sheet.paste(im, (0, 0)); sheet.paste(im2, (0, im.height + 10))
sheet.save(OUT, quality=90)
# numbers: depth at the stacks' feet ring, measured
print("measured min/max in view", np.nanmin(h), np.nanmax(h))
for name, (sx, sz) in {"thin A": (-191, 146), "tall B": (2, 29), "wide C": (-205, 46), "rock D": (167, -55), "rubble E": (314, -100)}.items():
    rings = {}
    for rad in (15, 30, 60):
        a = np.linspace(0, 2 * math.pi, 48, endpoint=False)
        px = sx + rad * np.cos(a); pz = sz + rad * np.sin(a)
        i = ((px - X0) / S).astype(int); j = ((pz - Z0) / S).astype(int)
        v = h[np.clip(j, 0, h.shape[0] - 1), np.clip(i, 0, h.shape[1] - 1)]
        vd = hd[np.clip(j, 0, h.shape[0] - 1), np.clip(i, 0, h.shape[1] - 1)]
        rings[rad] = (np.nanmedian(v[v < 0.5]) if np.any(v < 0.5) else float('nan'), np.nanmedian(vd[vd < 0.5]) if np.any(vd < 0.5) else float('nan'))
    print(name, {k: (round(a, 1), round(b_, 1)) for k, (a, b_) in rings.items()}, "(measured, drawn) median sea-bed at 15/30/60 m")
