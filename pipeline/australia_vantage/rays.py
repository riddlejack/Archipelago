"""Vectorised rays through a demlib.Grid for the camera of cam.py: first hits, skylines and silhouette edges."""
import math, os, sys
import numpy as np
sys.path.insert(0, os.path.dirname(os.path.abspath(__file__)))
from cam import *

_TS = [0.5]
while _TS[-1] < 4500:
    _TS.append(_TS[-1] + max(0.5, _TS[-1] * 0.003))
TS = np.array(_TS)

def ray_dirs(cam, us, vs):
    E, N, U, yaw, pitch, roll, f, cx, cy, k1 = list(cam) + [0.0] * (10 - len(cam))
    fwd, right, up = axes(yaw, pitch, roll)
    xn, yn = undistort((np.asarray(us, float) - cx) / f, -(np.asarray(vs, float) - cy) / f, k1)
    d = fwd[None] + xn[:, None] * right[None] + yn[:, None] * up[None]
    return d / np.linalg.norm(d, axis=1, keepdims=True)

def cast(cam, g, us, vs, veg=None, tmin=0.5, tmax=4500.0):
    """first hit along each pixel's ray: (t, ground height at the hit, east, north). veg(h) adds a cover height."""
    E, N, U = cam[0], cam[1], cam[2]
    dirs = ray_dirs(cam, us, vs)
    n = dirs.shape[0]
    hit_t = np.full(n, np.inf); hit_h = np.full(n, np.nan); hit_e = np.full(n, np.nan); hit_n = np.full(n, np.nan)
    alive = np.arange(n)
    for t in TS[(TS >= tmin) & (TS <= tmax)]:
        dd = dirs[alive]
        pe = E + dd[:, 0] * t; pn = N + dd[:, 1] * t
        pz = U + dd[:, 2] * t + (dd[:, 0] ** 2 + dd[:, 1] ** 2) * t * t / (2 * R_EFF)
        lat, lon = en_to_ll(pe, pn)
        h = np.maximum(sample(g, lat, lon, fill=0.0), 0.0)
        top = h + (veg(h) if veg is not None else 0.0)
        hit = pz <= top
        if hit.any():
            idx = alive[hit]
            hit_t[idx] = t; hit_h[idx] = h[hit]; hit_e[idx] = pe[hit]; hit_n[idx] = pn[hit]
            alive = alive[~hit]
            if alive.size == 0: break
    return hit_t, hit_h, hit_e, hit_n

def skyline_v(cam, g, us, v_lo, v_hi, land_min=2.0, veg=None, tmin=0.5, iters=14):
    """the topmost image row in [v_lo, v_hi] at each column whose ray meets ground higher than land_min"""
    us = np.asarray(us, float)
    lo = np.broadcast_to(np.asarray(v_lo, float), us.shape).copy(); hi = np.broadcast_to(np.asarray(v_hi, float), us.shape).copy()  # lo: sky (no hit), hi: hit
    for _ in range(iters):
        mid = 0.5 * (lo + hi)
        t, h, _, _ = cast(cam, g, us, mid, veg=veg, tmin=tmin)
        land = np.isfinite(t) & (h > land_min)
        hi = np.where(land, mid, hi); lo = np.where(land, lo, mid)
    return 0.5 * (lo + hi)

def left_edge_u(cam, g, vs, u_lo, u_hi, land_min=4.0, tmax=4500.0, iters=14):
    """the leftmost column in [u_lo, u_hi] at each row whose ray meets ground higher than land_min within tmax"""
    vs = np.asarray(vs, float)
    lo = np.broadcast_to(np.asarray(u_lo, float), vs.shape).copy(); hi = np.broadcast_to(np.asarray(u_hi, float), vs.shape).copy()  # lo: low ground, hi: land
    for _ in range(iters):
        mid = 0.5 * (lo + hi)
        t, h, _, _ = cast(cam, g, mid, vs, tmax=tmax)
        land = np.isfinite(t) & (h > land_min)
        hi = np.where(land, mid, hi); lo = np.where(land, lo, mid)
    return 0.5 * (lo + hi)
