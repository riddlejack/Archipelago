"""Camera model and heightfield ray-caster for the vantage solve.
Local frame: east, north, up metres about demlib.REF; heights are AHD (sea 0).
Camera params: E, N, U (eye, AHD), yaw (compass bearing of the optical axis), pitch (deg, up +), roll (deg,
+ = the image turned clockwise, i.e. the horizon rises to the left), f (px at the 3200 px rendition), cx, cy, and an
optional k1: radial distortion about (cx, cy), u = cx + f x (1 + k1 r^2) with x, r in units of f.
The principal point from Lightroom's crop (CropLeft/Top/Right/Bottom, CropAngle -1.339) of the 5568 x 3712 frame:
the frame's centre lands at (1396.4, 1053.4) of the 3200 px rendition."""
PP = (1396.4, 1053.4)
import math, os, sys
import numpy as np
sys.path.insert(0, os.path.dirname(os.path.abspath(__file__)))
from demlib import *

R_EARTH = 6371000.0
K_REFR = 0.13
R_EFF = R_EARTH / (1 - K_REFR)
W_IMG, H_IMG = 3200, 2133

def axes(yaw, pitch, roll):
    y, p, r = map(math.radians, (yaw, pitch, roll))
    fwd = np.array([math.sin(y) * math.cos(p), math.cos(y) * math.cos(p), math.sin(p)])
    right0 = np.array([math.cos(y), -math.sin(y), 0.0])
    up0 = np.cross(right0, fwd)
    right = math.cos(r) * right0 - math.sin(r) * up0
    up = math.sin(r) * right0 + math.cos(r) * up0
    return fwd, right, up

def _unpack(cam):
    cam = list(cam)
    if len(cam) == 9: cam.append(0.0)
    return cam

def distort(xn, yn, k1):
    r2 = xn * xn + yn * yn
    return xn * (1 + k1 * r2), yn * (1 + k1 * r2)

def undistort(xd, yd, k1):
    xn, yn = xd, yd
    for _ in range(8):
        r2 = xn * xn + yn * yn
        xn, yn = xd / (1 + k1 * r2), yd / (1 + k1 * r2)
    return xn, yn

def project(cam, P):
    """P: (..., 3) east, north, AHD. Earth curvature applied as a drop d^2 / (2 R_eff). Returns u, v, depth."""
    E, N, U, yaw, pitch, roll, f, cx, cy, k1 = _unpack(cam)
    fwd, right, up = axes(yaw, pitch, roll)
    d = np.asarray(P, dtype=float) - np.array([E, N, U])
    dist2 = d[..., 0] ** 2 + d[..., 1] ** 2
    d = d.copy(); d[..., 2] -= dist2 / (2 * R_EFF)
    x = d @ right; yv = d @ up; z = d @ fwd
    xd, yd = distort(x / z, yv / z, k1)
    return cx + f * xd, cy - f * yd, z

def horizon_v(cam, u):
    """image row of the sea horizon at image column u"""
    E, N, U, yaw, pitch, roll, f, cx, cy, k1 = _unpack(cam)
    dip = math.sqrt(2 * U / R_EFF)  # radians below the horizontal
    fwd, right, up = axes(yaw, pitch, roll)
    # find, along column u, the ray whose elevation angle is -dip: solve for v
    vs = np.linspace(-1000, H_IMG + 1000, 4001)
    xn, yn = undistort((u - cx) / f, -(vs - cy) / f, k1)
    dirs = fwd[None] + xn[:, None] * right[None] + yn[:, None] * up[None]
    elev = np.arctan2(dirs[:, 2], np.hypot(dirs[:, 0], dirs[:, 1]))
    return np.interp(-dip, elev[::-1], vs[::-1])

def raycast(cam, a, scale=0.25, tmax=4000.0, sea_id=True):
    """a: a demlib.Grid"""
    """depth image (and hit coords) of the DEM seen from cam, at `scale` of the 3200 px frame"""
    E, N, U, yaw, pitch, roll, f, cx, cy, k1 = _unpack(cam)
    fwd, right, up = axes(yaw, pitch, roll)
    w, h = int(W_IMG * scale), int(H_IMG * scale)
    uu, vv = np.meshgrid((np.arange(w) + 0.5) / scale, (np.arange(h) + 0.5) / scale)
    xn, yn = undistort((uu - cx) / f, -(vv - cy) / f, k1)
    dirs = fwd[None, None] + xn[..., None] * right + yn[..., None] * up
    dirs /= np.linalg.norm(dirs, axis=-1, keepdims=True)
    dirs = dirs.reshape(-1, 3)
    n = dirs.shape[0]
    hit_t = np.full(n, np.inf); hit_h = np.full(n, np.nan); hit_e = np.full(n, np.nan); hit_n = np.full(n, np.nan)
    # march: steps growing with distance
    ts = [0.5]
    while ts[-1] < tmax:
        ts.append(ts[-1] + max(0.5, ts[-1] * 0.004))
    ts = np.array(ts)
    alive = np.arange(n)
    prev_above = None
    tprev = 0.0
    for i, t in enumerate(ts):
        dd = dirs[alive]
        pe = E + dd[:, 0] * t; pn = N + dd[:, 1] * t
        hor2 = (dd[:, 0] ** 2 + dd[:, 1] ** 2) * t * t
        pz = U + dd[:, 2] * t + hor2 / (2 * R_EFF)  # ray height relative to curved ground: add the drop to the ray
        lat, lon = en_to_ll(pe, pn)
        g = np.maximum(sample(a, lat, lon, fill=0.0), 0.0)  # the water surface over bathymetry; outside/nodata: sea level
        hit = pz <= g
        if hit.any():
            idx = alive[hit]
            hit_t[idx] = t; hit_h[idx] = g[hit]; hit_e[idx] = pe[hit]; hit_n[idx] = pn[hit]
            alive = alive[~hit]
        if alive.size == 0:
            break
    return (hit_t.reshape(h, w), hit_h.reshape(h, w), hit_e.reshape(h, w), hit_n.reshape(h, w))
