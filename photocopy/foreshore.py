"""The bare rock between a harbour and the open sea.

Seen from above a harbour's whole shore is one pale floor, and the map of land cover calls all of it town. But a quay stands a step above the water and is level behind its
brink. Where a fine survey has the land come up out of the sea by itself, nobody built there: it is the rock on which people lie in the sun, and the yard begins behind it."""

from __future__ import annotations

import math

import numpy as np
import shapely
from . import nd as ndimage

from . import surface, water

REACH = 26.0  # metres from the sea within which bare rock may lie
QUAY = 1.1  # a made edge stands higher than this over the sea
LEVEL = .13  # and what is flatter than this is somebody's work
GREEN = (10, 20, 30, 40, 90, 95, 100)  # what grows there by the map of land cover
DRIVEN = ("service", "pedestrian", "living_street", "residential", "unclassified", "tertiary", "secondary", "primary")


def find(w) -> None:
    """Leaves `w.data["foreshore"]`, cells of the nearest ring, and roughens the ground there as beds of rock lie."""
    sea, cov, wild = (w.data.get("sea") or {}).get(0), w.data["covers"][0], None
    near, g = w.data["near"], w.grids[0]
    if sea is None or cov is None or not sea.any() or not near.get("building") or not _rocky(w, g):
        return
    cell, e = g.cell, w.origin_elevation
    off, (i, j) = ndimage.distance_transform_edt(~sea, return_indices=True)
    off = off * cell
    shore = ~sea & (off < REACH)
    fine = w.data["native"][0] <= 2 if w.data["native"][0].shape == sea.shape else np.full(sea.shape, float(np.median(w.data["native"][0])) <= 2)
    high = ndimage.gaussian_filter(np.where(sea, 0, w.data["survey"] + e), .7)
    slope = np.hypot(*np.gradient(high, cell))
    level = ndimage.binary_opening(shore & (high > QUAY) & (slope < LEVEL) & (off < 6), iterations=max(1, round(1 / cell)))
    ways = [(f.geom.buffer(surface.width_of(f) / 2 + .5), 1) for f in near.get("segment", []) if f.props.get("class") in DRIVEN and f.geom.geom_type == "LineString" and not surface.raised(f)]
    ways += [(f.geom.buffer(1), 1) for f in near["building"] if f.geom.area > 0]
    ways += [(f.geom, 1) for key in ("land_use", "infrastructure") for f in near.get(key, []) if f.geom.area > 0 and f.props.get("class") in ("pedestrian", "plaza", "pier", "quay", "marina", "dock", "slipway")]
    used = surface.rasterize(ways, g) > 0
    to = ndimage.distance_transform_edt(~used) * cell if used.any() else np.full(sea.shape, 1e3)
    made = level | shore & used & (off < 7)
    # the stretch of shore that belongs to a made edge, some steps to either side of it
    edge = ~sea & (off < 1.5 * cell)
    built = edge & (ndimage.distance_transform_edt(~made) * cell < 7) if made.any() else np.zeros_like(edge)
    a, b = ndimage.distance_transform_edt(~edge, return_distances=False, return_indices=True)
    wild = shore & fine & ~built[a, b] & (off < 1.7 * to) & (to > 2) & ~np.isin(cov, GREEN) & (ndimage.distance_transform_edt(~water._strand(w, g)) * cell > 25)
    if (moles := (w.data.get("mole") or {}).get(0)) is not None:
        wild &= ~moles
    wild &= (high < 7) & (ndimage.gaussian_filter(slope, 3 / cell) < .7)  # steeper and higher it is a cliff, and cliffs.py has it
    wild = ndimage.binary_opening(ndimage.binary_closing(wild, iterations=max(1, round(2 / cell))) & shore, iterations=max(1, round(1 / cell)))
    lab, n = ndimage.label(wild)
    if n:
        wild &= (np.bincount(lab.ravel()) * cell**2 > 60)[lab] & (lab > 0)
    if not wild.any():
        return
    w.data["foreshore"] = wild
    w.ground[0] = (w.ground[0] + _beds(w, g, wild, off, to)).astype(np.float32)
    w.note("bare rock by the harbour", "inferred", "", f"{wild.sum() * cell**2:,.0f} m² of shore where the survey has no built edge; the shape of the smaller ledges is invented")


def _rocky(w, g) -> bool:
    """Whether bare rock is mapped here, or the shore is steep somewhere."""
    if any(f.props.get("class") in ("bare_rock", "rock", "cliff", "stone") for f in w.data["near"].get("land", [])):
        return True
    near = ndimage.distance_transform_edt(~w.data["sea"][0]) * g.cell < 60
    return bool((np.hypot(*np.gradient(ndimage.gaussian_filter(w.data["survey"], 1), g.cell))[near] > 1.1).mean() > .04)


def _beds(w, g, wild: np.ndarray, off: np.ndarray, to: np.ndarray) -> np.ndarray:
    """Ledges and clefts, drawn out along the way the beds run, and highest a few steps in from the water."""
    beds, rng = w.fact("beds"), np.random.default_rng(int(abs(w.frame.lat * 1e4)) + 11)
    way = math.radians(float(beds.value[1]) if beds else 315.)
    x, z = g.centres()
    across, along = x * math.sin(way) - z * math.cos(way), x * math.cos(way) + z * math.sin(way)

    def noise(a, b):
        u, v = across / a, along / b
        u, v = u - u.min(), v - v.min()
        q = rng.random((int(u.max()) + 3, int(v.max()) + 3)).astype(np.float32)
        return ndimage.map_coordinates(q, [u, v], order=1)
    lift = .55 * noise(5.5, 17) + .45 * noise(2.3, 8)
    lift = np.clip((lift - .3) / .45, 0, 1)
    step = np.round(lift * 4) / 4 * .6 + lift * .4  # a bed breaks off, it does not swell
    cleft = np.clip(1 - np.abs(noise(6, 30) - .5) / .035, 0, 1)
    inner = ndimage.distance_transform_edt(wild) * g.cell
    room = np.clip(off / 3.5, 0, 1) * np.clip((inner - .5) / 3, 0, 1).clip(np.clip(1 - (off - 2) / 2, 0, 1) * np.clip(off / 3.5, 0, 1))
    return np.where(wild, room * (1.7 * step - .7 * cleft * step) * np.clip((to - 2) / 5, 0, 1), 0)
