"""Shared helpers for the rock measurement (Twelve Apostles cover, australia-20260317-003).

The camera is the vantage solve's (pipeline/australia_vantage/solve.json, params_array; model copied from its cam.py so
this folder stands alone). Pixels are the 3200 px rendition. Local frame: east, north metres about REF (GDA2020),
heights AHD. The survey is VCDEM 2021 2.5 m read straight from the GDA2020 lon/lat GeoTIFFs in
pipeline/terrain_cache/source/australia/vcdem2021/ (noblend = measured cells only; filled = gaps filled)."""
import json, math, os
import numpy as np

HERE = os.path.dirname(os.path.abspath(__file__))
ROOT = os.path.dirname(os.path.dirname(HERE))
PHOTO = os.path.join(ROOT, "site/public/photos/australia-20260317-003/3200.webp")
SOLVE = os.path.join(ROOT, "pipeline/australia_vantage/solve.json")
VC = os.path.join(ROOT, "pipeline/terrain_cache/source/australia/vcdem2021")

CAM = json.load(open(SOLVE))["params_array"]  # E, N, U, yaw, pitch, roll, f, cx, cy, k1
R_EFF = 6371000.0 / (1 - 0.13)
W_IMG, H_IMG = 3200, 2133

REF_LAT, REF_LON = -38.664, 143.104
M_LAT = 111132.954 - 559.822 * math.cos(2 * math.radians(REF_LAT)) + 1.175 * math.cos(4 * math.radians(REF_LAT))
M_LON = math.pi / 180 * 6378137.0 * math.cos(math.radians(REF_LAT)) / math.sqrt(1 - 0.00669438 * math.sin(math.radians(REF_LAT)) ** 2)


def ll_to_en(lat, lon):
    return (np.asarray(lon) - REF_LON) * M_LON, (np.asarray(lat) - REF_LAT) * M_LAT


def en_to_ll(e, n):
    return REF_LAT + np.asarray(n) / M_LAT, REF_LON + np.asarray(e) / M_LON


def bearing(de, dn):
    return (np.degrees(np.arctan2(de, dn)) + 360) % 360


class Grid:
    def __init__(self, which="noblend"):
        import rasterio
        r = rasterio.open(os.path.join(VC, f"vcdem2021_{which}_aoi_gda2020.tif"))
        a = r.read(1).astype(np.float64)
        a[a < -9000] = np.nan
        self.a = a
        t = r.transform
        self.lon0, self.lat0, self.dlon, self.dlat = t.c, t.f, t.a, -t.e
        self.nrow, self.ncol = a.shape

    def centres(self):
        return (self.lat0 - (np.arange(self.nrow) + 0.5) * self.dlat, self.lon0 + (np.arange(self.ncol) + 0.5) * self.dlon)

    def en_grid(self):
        lat, lon = self.centres()
        e, n = ll_to_en(lat[:, None] + 0 * lon[None], lon[None] + 0 * lat[:, None])
        return e, n

    def sample(self, lat, lon, fill=np.nan):
        a = self.a
        c = (np.asarray(lon, float) - self.lon0) / self.dlon - 0.5
        r = (self.lat0 - np.asarray(lat, float)) / self.dlat - 0.5
        c0 = np.clip(np.floor(c).astype(int), 0, self.ncol - 2); r0 = np.clip(np.floor(r).astype(int), 0, self.nrow - 2)
        fc = np.clip(c - c0, 0, 1); fr = np.clip(r - r0, 0, 1)
        v = (a[r0, c0] * (1 - fc) * (1 - fr) + a[r0, c0 + 1] * fc * (1 - fr) + a[r0 + 1, c0] * (1 - fc) * fr + a[r0 + 1, c0 + 1] * fc * fr)
        ins = (c >= 0) & (c <= self.ncol - 1) & (r >= 0) & (r <= self.nrow - 1)
        return np.where(ins & np.isfinite(v), v, fill)

    def sample_en(self, e, n, fill=np.nan):
        lat, lon = en_to_ll(e, n)
        return self.sample(lat, lon, fill)


def axes(yaw, pitch, roll):
    y, p, r = map(math.radians, (yaw, pitch, roll))
    fwd = np.array([math.sin(y) * math.cos(p), math.cos(y) * math.cos(p), math.sin(p)])
    right0 = np.array([math.cos(y), -math.sin(y), 0.0])
    up0 = np.cross(right0, fwd)
    right = math.cos(r) * right0 - math.sin(r) * up0
    up = math.sin(r) * right0 + math.cos(r) * up0
    return fwd, right, up


def undistort(xd, yd, k1):
    xn, yn = xd, yd
    for _ in range(12):
        r2 = xn * xn + yn * yn
        xn, yn = xd / (1 + k1 * r2), yd / (1 + k1 * r2)
    return xn, yn


def project(P, cam=CAM):
    E, N, U, yaw, pitch, roll, f, cx, cy, k1 = cam
    fwd, right, up = axes(yaw, pitch, roll)
    d = np.asarray(P, float) - np.array([E, N, U])
    d = d.copy(); d[..., 2] -= (d[..., 0] ** 2 + d[..., 1] ** 2) / (2 * R_EFF)
    x = d @ right; yv = d @ up; z = d @ fwd
    r2 = (x / z) ** 2 + (yv / z) ** 2
    return cx + f * x / z * (1 + k1 * r2), cy - f * yv / z * (1 + k1 * r2), z


def ray_dirs(u, v, cam=CAM):
    """unit world directions (east, north, up) of pixels (u, v), distortion undone with the solved k1"""
    E, N, U, yaw, pitch, roll, f, cx, cy, k1 = cam
    fwd, right, up = axes(yaw, pitch, roll)
    u = np.asarray(u, float); v = np.asarray(v, float)
    xn, yn = undistort((u - cx) / f, -(v - cy) / f, k1)
    d = fwd + xn[..., None] * right + yn[..., None] * up
    return d / np.linalg.norm(d, axis=-1, keepdims=True)


def eye():
    return np.array(CAM[:3], float)


def to_plane(u, v, centre_en, cam=CAM):
    """Intersect pixel rays with the vertical plane through centre_en (east, north) perpendicular to the horizontal
    line of sight to it. Returns lateral offset (m, + = to the right as seen from the eye), height AHD (Earth's drop
    taken off so heights are true AHD at that distance), range (m, horizontal), line-of-sight bearing."""
    O = eye()
    c = np.array([centre_en[0] - O[0], centre_en[1] - O[1]])
    D = np.hypot(*c); los = c / D
    rgt = np.array([los[1], -los[0]])  # right of the line of sight, horizontal
    d = ray_dirs(u, v, cam)
    dh = d[..., 0] * los[0] + d[..., 1] * los[1]
    t = D / dh
    lat = t * (d[..., 0] * rgt[0] + d[..., 1] * rgt[1])
    hor = t * np.hypot(d[..., 0], d[..., 1])
    h = O[2] + t * d[..., 2] + hor ** 2 / (2 * R_EFF)
    return lat, h, D, float(bearing(c[0], c[1]))


def raycast_pixels(G, u, v, cam=CAM, tmax=2500.0, step_frac=0.002, sea=True):
    """march rays for given pixels against grid G; returns hit (e, n, h, t). sea=True treats the water surface (0) as solid."""
    O = eye()
    d = ray_dirs(u, v, cam).reshape(-1, 3)
    n = d.shape[0]
    out = np.full((n, 4), np.nan)
    alive = np.arange(n)
    t = 0.5
    tprev = 0.0
    while t < tmax and alive.size:
        dd = d[alive]
        pe = O[0] + dd[:, 0] * t; pn = O[1] + dd[:, 1] * t
        hor2 = (dd[:, 0] ** 2 + dd[:, 1] ** 2) * t * t
        pz = O[2] + dd[:, 2] * t + hor2 / (2 * R_EFF)
        g = G.sample_en(pe, pn, fill=0.0)
        g = np.where(np.isfinite(g), g, 0.0)
        if sea: g = np.maximum(g, 0.0)
        hit = pz <= g
        if hit.any():
            idx = alive[hit]
            # bisect between tprev and t for the crossing; report the ray's own point there (east, north, height AHD, t)
            lo = np.full(idx.size, tprev); hi = np.full(idx.size, t); di = d[idx]
            for _ in range(20):
                mid = 0.5 * (lo + hi)
                me = O[0] + di[:, 0] * mid; mn = O[1] + di[:, 1] * mid
                mz = O[2] + di[:, 2] * mid + (di[:, 0] ** 2 + di[:, 1] ** 2) * mid * mid / (2 * R_EFF)
                mg = G.sample_en(me, mn, fill=0.0); mg = np.where(np.isfinite(mg), mg, 0.0)
                if sea: mg = np.maximum(mg, 0.0)
                below = mz <= mg
                hi = np.where(below, mid, hi); lo = np.where(below, lo, mid)
            me = O[0] + di[:, 0] * hi; mn = O[1] + di[:, 1] * hi
            mz = O[2] + di[:, 2] * hi + (di[:, 0] ** 2 + di[:, 1] ** 2) * hi * hi / (2 * R_EFF)
            out[idx] = np.stack([me, mn, mz, hi], 1)
            alive = alive[~hit]
        tprev = t
        t += max(0.25, t * step_frac)
    return out.reshape(np.shape(u) + (4,))


def load_photo():
    from PIL import Image
    return np.asarray(Image.open(PHOTO).convert("RGB"))
