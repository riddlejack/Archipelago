"""Towers on their podiums, as a laser saw them from far off.

A city's map often holds one outline for a tower and the shops it stands on, with a height for neither: downtown Vancouver was drawn half as high as it is, and every
tower as broad as its block. Where a country gives its survey away as sheets (sources/sheets.py) the tops are read once more every two metres, three kilometres to each side, and an
outline is taken apart by them: what stands well over the rest of it is a tower, the rest its podium. They go on as the parts that a mapper would have drawn (skyline.py)."""

from __future__ import annotations

import math

import numpy as np
import shapely

from . import nd as ndimage
from . import net, roofs
from .raster import Grid

HIGH = 26.0  # metres: from here up an outline is looked into
CELL, REACH = 2.0, 3072
KEEPERS = ("CA", "NZ", "GB", "CH", "FR", "NL")


def sheet(w) -> tuple[Grid, np.ndarray] | None:
    """How high everything stands over the ground, every two metres; None where no country gives that away or nothing out there is tall."""
    from .sources import sheets
    cc = (getattr(w, "place", None) or {}).get("cc")
    if cc not in KEEPERS or w.data["scans"][1] is None or w.data.get("lidar") not in sheets.NAME.values():
        return None
    g = Grid(REACH, int(2 * REACH / CELL))
    try:
        got = sheets.scan(w.frame, [g], cc)
    except (net.Unavailable, OSError):
        return None
    return (g, (got[1][0].surface - got[1][0].ground).astype(np.float16)) if got else None


def _box(u, v, ang, share: float = .015):
    """The rectangle round some spots along the walls of the building they lie in."""
    a, b, c, d = np.quantile(u, share) - CELL / 2, np.quantile(u, 1 - share) + CELL / 2, np.quantile(v, share) - CELL / 2, np.quantile(v, 1 - share) + CELL / 2
    co, si = math.cos(ang), math.sin(ang)
    return shapely.Polygon([(p * co - q * si, p * si + q * co) for p, q in ((a, c), (b, c), (b, d), (a, d))])


def _outline(poly, mask, x0: float, z0: float, ang: float):
    """The outline of a tower from the cells it covers: a rectangle in line with the walls below it if that is what it is, or else its own shape."""
    from rasterio.features import shapes
    from rasterio.transform import Affine
    i, j = np.nonzero(mask)
    x, z = x0 + (j + .5) * CELL, z0 + (i + .5) * CELL
    co, si = math.cos(ang), math.sin(ang)
    box = _box(x * co + z * si, z * co - x * si, ang)
    area = len(i) * CELL ** 2
    if area < .84 * box.area:
        rough = max((shapely.geometry.shape(q) for q, _ in shapes(mask.astype(np.uint8), mask=mask, transform=Affine(CELL, 0, x0, 0, CELL, z0))), key=lambda q: q.area)
        box = shapely.Polygon(rough.exterior).buffer(2.5).buffer(-4).buffer(1.5).simplify(1.3)
    got = shapely.make_valid(box.intersection(poly))
    got = max((q for q in getattr(got, "geoms", [got]) if q.geom_type == "Polygon"), key=lambda q: q.area, default=None)
    return got


def _parts(poly, h: np.ndarray, x0: float, z0: float) -> list[tuple[float, object]]:
    """(height, outline) of a building's steps, the podium first; h: heights of the cells round it, NaN outside of it."""
    on = np.isfinite(h)
    ang = roofs.principal(poly)[0]
    out, left = [], on.copy()
    for _ in range(3):  # a tower, then whatever stands between it and its podium
        if left.sum() < 12:
            break
        top = float(np.percentile(h[left], 98)) if left.sum() > 60 else float(h[left].max())
        if top < HIGH * .6 or out and top < 14:
            break
        rest = h[left & (h < .6 * top)]
        if left.sum() - len(rest) > .8 * on.sum():  # all of it is the tower
            return [(float(np.percentile(h[left], 75)), poly)]
        label, n = ndimage.label(ndimage.binary_opening(left & (h >= .6 * top)))
        found = False
        for k in range(1, n + 1):
            m = label == k
            if m.sum() * CELL ** 2 < 110:
                continue
            high = float(np.percentile(h[m], 72))
            g = _outline(poly, m, x0, z0, ang)
            if g is None or g.area < 90 or high > 9 * math.sqrt(g.area):
                continue
            out.append((high, g))
            found = True
        left &= ~ndimage.binary_dilation(h >= .6 * top, iterations=2)
        if not found:
            break
    if not out:
        return []
    low = float(np.median(h[left])) if left.sum() > 8 else 5.0
    return [(max(low, 4.0), poly), *out]


def measure(w, found: list, held=()) -> int:
    """Gives the tall buildings beyond the near ring the parts the laser saw, where the map has less to say. How many."""
    if not any(not near for _, _, near in found):
        return 0
    if "tiers" not in w.data:
        w.data["tiers"] = sheet(w)
    if w.data["tiers"] is None:
        return 0
    (g, tops), n = w.data["tiers"], 0
    for i, (p, poly, near) in enumerate(found):
        if near or i in held or poly.area < 120 or poly.geom_type != "Polygon" or not g.contains(poly.centroid.x, poly.centroid.y, 150):
            continue
        r0, c0 = (int(v) - 1 for v in g.rc(poly.bounds[0], poly.bounds[1]))
        r1, c1 = (int(v) + 2 for v in g.rc(poly.bounds[2], poly.bounds[3]))
        if r0 < 0 or c0 < 0 or r1 > g.n or c1 > g.n:
            continue
        x0, z0 = g.cx - g.half + c0 * CELL, g.cz - g.half + r0 * CELL
        x, z = np.meshgrid(x0 + (np.arange(c1 - c0) + .5) * CELL, z0 + (np.arange(r1 - r0) + .5) * CELL)
        h = np.where(shapely.contains_xy(poly, x, z), tops[r0:r1, c0:c1].astype(np.float32), np.nan)
        if np.isfinite(h).sum() < 12 or (high := float(np.nanpercentile(h, 96))) < HIGH:
            continue
        drawn = [q for q, _ in p.get("parts") or [] if q.get("height")]
        said = max([float(p.get("height") or 0), *(float(q["height"]) for q in drawn)])
        if said > 1.3 * high + 6 or len(drawn) > 2 and said > .85 * high or p.get("num_floors") and p["num_floors"] * 3 > 1.5 * high:
            continue  # built since the flight, or drawn by somebody who knew it
        steps = _parts(poly, h, x0, z0)
        if not steps:
            continue
        most = max(s for s, _ in steps)
        keep = {k: v for k, v in p.items() if k not in ("parts", "num_floors")} | {"height": most}
        if len(steps) > 1:
            own = {k: p[k] for k in ("facade_color", "facade_material") if p.get(k)}
            keep["parts"] = [({"id": f"{p['id']}/{k}", "height": s, "min_height": 0, "roof_shape": "flat", **own}, q) for k, (s, q) in enumerate(steps)]
        found[i] = (keep, poly, near)
        n += 1
    if n:
        w.note("tall buildings farther off", "surveyed", w.data["lidar"], f"{n} have the height and the steps of tower and podium that the laser saw")
    return n
