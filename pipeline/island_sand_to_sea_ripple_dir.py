"""Sand to sea island: which way the ripples lie, everywhere on the sand (the wind near the ground, steered by the dunes).

Called by the bake (pipeline/island_sand_to_sea.py, layout t through island_sand_to_sea_tinfou.compose_t); it writes
ripple-dir.png beside the layout's other sheets, and sand.ts lays his ripples along it (each patch of his sand turned
so its lee faces the local wind, not the record's).

Ripples stand across the wind that drives the grains, and over dunes that wind is not the record's. It is steered by
the ground (Tsoar 1983 and the field studies after him, on wind over oblique dunes; Sauermann et al. 2003):
  - on a windward back the near-ground flow is turned toward the slope's fall line (up the back), more the steeper the
    back and the more squarely it faces the wind, so the ripples swing to lie along the back's contours;
  - over the brink and down a lee it loses its downslope part and runs along the lee (the lee eddy's along-crest
    flow), so the ripples on an apron swing to run down it;
  - over the swells and rolls that ride a back (15 to 60 m) the grains are turned down each roll's flank (a grain in
    saltation on a side slope drifts down it), so the ripples bend 15 to 25 degrees one way on a roll's near flank and
    the other way on its far one: they curve over each roll, as in DSC_5106 (the director's reading of that frame);
  - the turn is eased over a few metres (the flow has inertia), and wanders a few degrees over tens of metres, as his
    ripple fields do.
What comes out is a direction that bends round each dune and over each crest: the ripples follow the forms instead
of running as one set of parallel lines across the field.

The sheet: RGB 8-bit on the 2 m grid of the engine's heightfield extent (column 0 is x = 0, image row 0 is z = 0, as
masks.png), R and G the downwind unit vector in the engine's world (x, z) as (v * 0.5 + 0.5), B how far it is turned
from the record (0 none, 255 ninety degrees or more), for looking.
"""

import math

import cv2
import numpy as np

STOSS_TURN = 5.5      # how far a windward back turns the flow toward its fall line, per unit of slope, at a square face
                      # (2.6 barely turned the near back of the judging frame, which looks nearly up the wind)
SWELL_BAND = (3.0, 20.0)  # metres: the swells and rolls the grains are turned by (a difference of two blurs' sigmas)
SWELL_DEG = 20.0      # the turn over a roll's flank at its typical cross-wind slope (the median over the dunes' bodies)
SWELL_MAX_DEG = 35.0  # and no more than this
LEE_TURN = 0.9        # the share of the flow's downslope part taken away on a lee (1: wholly along the lee)
LEE_FROM = (0.04, 0.22)   # the lee's slope over which that comes in (tangents: 2 to 12 degrees)
EASE_M = 3.0          # metres: the flow's turn eased (a Gaussian's sigma, on the vector field)
WANDER_DEG = 7.0      # the slow wander, degrees either way, over 25 to 60 m
CELL = 2.0            # the sheet's cell, metres


def ripple_directions(h, sand, fine, wind, rng, log=print):
    """The downwind direction of the ripples on the slab's grid of `fine` metres (slab axes x, z), as unit vectors
    (2, nz, nx), and the angle turned from the record (degrees).

    h      the ground, metres (the finished surface: dunes on the hamada)
    sand   the sand's thickness, metres (the field is the record's where there is none)
    wind   the record's downwind unit vector (x, z) in slab axes"""
    from pipeline.island_sand_to_sea import smoothstep, value_noise
    # the forms the flow sees: the dunes' bodies, not their swells' last metres
    hs = cv2.GaussianBlur(h.astype(np.float32), (0, 0), 2.5 / fine)
    gz, gx = np.gradient(hs, fine)
    m = np.hypot(gx, gz)
    ux, uz = gx / np.maximum(m, 1e-6), gz / np.maximum(m, 1e-6)       # uphill
    wx, wz = float(wind[0]), float(wind[1])
    a = wx * ux + wz * uz                                             # + the wind climbs the slope, - it falls down it
    # on a windward back: toward the fall line (uphill), by the slope and how squarely the back faces the wind
    k = STOSS_TURN * m * np.clip(a, 0, 1)
    dx, dz = wx + k * ux, wz + k * uz
    # on a lee: the downslope part taken away, so the flow runs along the lee
    lee = LEE_TURN * smoothstep(LEE_FROM[0], LEE_FROM[1], m) * (a < 0)
    dx, dz = dx - lee * a * ux, dz - lee * a * uz
    # over the rolls: turned down each roll's flank, by its cross-wind slope against the typical one on the sand
    hf = h.astype(np.float32)
    band = cv2.GaussianBlur(hf, (0, 0), SWELL_BAND[0] / fine) - cv2.GaussianBlur(hf, (0, 0), SWELL_BAND[1] / fine)
    bz, bx = np.gradient(band, fine)
    n0 = np.maximum(np.hypot(dx, dz), 1e-6)
    px, pz = -dz / n0, dx / n0                                         # across the steered flow
    c = -(bx * px + bz * pz)                                          # downhill along that across direction
    onsand = sand > 0.3
    bodies = sand > 2.0 if (sand > 2.0).any() else onsand
    typical = float(np.median(np.abs(c[bodies]))) if bodies.any() else 1.0
    roll = np.radians(np.clip(SWELL_DEG * c / max(typical, 1e-6), -SWELL_MAX_DEG, SWELL_MAX_DEG))
    if onsand.any():
        r = np.degrees(np.abs(roll[bodies]))
        log(f"ripples: the rolls' bend on the dunes (unsigned, before easing): median {np.median(r):.1f} degrees, p90 {np.percentile(r, 90):.1f}")
    cr, sr = np.cos(roll), np.sin(roll)
    dx, dz = dx * cr - dz * sr, dx * sr + dz * cr
    # no sand, no steering: the record's wind
    on = smoothstep(0.1, 0.6, sand)
    dx, dz = wx + (dx - wx) * on, wz + (dz - wz) * on
    n = np.maximum(np.hypot(dx, dz), 1e-6)
    dx, dz = (dx / n).astype(np.float32), (dz / n).astype(np.float32)
    # eased over a few metres, then the slow wander
    dx = cv2.GaussianBlur(dx, (0, 0), EASE_M / fine)
    dz = cv2.GaussianBlur(dz, (0, 0), EASE_M / fine)
    zz, xx = np.meshgrid(np.arange(h.shape[0], dtype=np.float32) * fine, np.arange(h.shape[1], dtype=np.float32) * fine, indexing="ij")
    wander = np.radians(WANDER_DEG) * ((value_noise(rng, xx, zz, 60, 45) - 0.5) * 1.6 + (value_noise(rng, xx, zz, 25, 30) - 0.5) * 0.9)
    c, s = np.cos(wander), np.sin(wander)
    dx, dz = dx * c - dz * s, dx * s + dz * c
    n = np.maximum(np.hypot(dx, dz), 1e-6)
    dx, dz = dx / n, dz / n
    turned = np.degrees(np.arccos(np.clip(dx * wx + dz * wz, -1, 1)))
    sm = sand > 0.3
    if sm.any():
        t = turned[sm]
        log(f"ripples: turned from the record on the sand: median {np.median(t):.1f} degrees, p90 {np.percentile(t, 90):.1f}, "
            f"p99 {np.percentile(t, 99):.1f}")
    return np.stack([dx, dz]).astype(np.float32), turned.astype(np.float32)


def sheet(dirs, turned, fine, engine_far="z = W"):
    """The PNG's pixels (nz, nx, 3) on the CELL grid: the direction in the engine's world (x, z) and the turn."""
    step = int(round(CELL / fine))
    k = np.ones(step, np.float32) / step
    pick = lambda a: cv2.sepFilter2D(a.astype(np.float32), -1, k, k, borderType=cv2.BORDER_REPLICATE)[::step, ::step]
    dx, dz, tu = pick(dirs[0]), pick(dirs[1]), pick(turned)
    n = np.maximum(np.hypot(dx, dz), 1e-6)
    dx, dz = dx / n, dz / n
    # slab (x, z) to the engine's world: layouts t and a lie with world x = x - L / 2, world z = W / 2 - z
    if engine_far != "z = W":
        raise ValueError("ripple-dir: only the layouts that lie as a (t, a) are written")
    wx, wz = dx, -dz
    rgb = np.stack([wx * 0.5 + 0.5, wz * 0.5 + 0.5, np.clip(tu / 90.0, 0, 1)], -1)
    return np.round(np.clip(rgb, 0, 1) * 255).astype(np.uint8)
