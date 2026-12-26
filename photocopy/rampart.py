"""Walls at the sides of a road that climbs to a bridge.

Where a survey has no embankment under such a road, `bridges` heaps one up, with banks of one in two. In the country that is what stands there. Between houses the bank came
down on the paving of the quay beside it as a paved heap a metre high (Ghent, below St Michael's bridge): there the side of the road is a wall, and the quay goes on level to its foot.
"""

from __future__ import annotations

import cv2
import numpy as np
import shapely
from scipy.spatial import cKDTree

from . import embank, surface
from . import nd as ndimage

LEAST = .5  # metres a bank must be high somewhere to be a wall...
LOW = .28  # ...which goes on until it is as low as a kerb or two
SHORT = 2.5  # metres of it that are worth building
BEHIND = .7  # metres behind the wall's line that it hides: between two cells the ground is a ramp


def lay(w) -> None:
    """Takes what `bridges` and `joins` raised (w.data["ramps"]: by how much, and where a road lies on it) and puts walls in place of its banks, where the ground beside is paved.
    Leaves in w.data["ramp_foot"] what is to stay as low as it is there."""
    had, g = w.data.pop("ramps", None), w.grids[0]
    if had is None:
        return
    field, road = had
    h = w.ground[0]
    was = h - field
    hard = embank._hard(w, g, h.shape)
    if not (road & hard).any():
        return
    near = w.data["near"]
    ways = [s for s in near.get("segment", []) if s.geom.geom_type == "LineString" and s.props.get("subtype") == "road" and s.props.get("subclass") not in ("sidewalk", "crosswalk")]
    paths = shapely.STRtree([s.geom.buffer(surface.width_of(s) / 2 + .3) for s in ways])
    stay = [f.geom.buffer(.8) for f in near.get("building", []) if not f.props.get("is_underground")] + [shapely.LineString(q[0]).buffer(1.5) for q in w.data.get("embanked") or [] if len(q[0]) > 1]
    stay = shapely.STRtree(stay)
    decks = shapely.STRtree([b.outline.buffer(.5) for b in w.data.get("bridges") or [] if b.outline is not None])
    wet = (w.data.get("wet") or {}).get(0)
    gx, gz = (np.broadcast_to(c, h.shape) for c in g.centres())
    new, bare = [], []
    for c in cv2.findContours(road.astype(np.uint8), cv2.RETR_CCOMP, cv2.CHAIN_APPROX_NONE)[0]:
        c = c[:, 0]
        if len(c) < 8:
            continue
        ring = np.column_stack([gx[0, c[:, 0]], gz[c[:, 1], 0]]).astype(float)
        ring = np.column_stack([ndimage.gaussian_filter1d(ring[:, i], 2.0, mode="wrap") for i in (0, 1)])
        ln = shapely.LineString(np.vstack([ring, ring[:1]]))
        n = int(ln.length)
        if n < 8:
            continue
        p = shapely.get_coordinates(shapely.line_interpolate_point(ln, np.arange(n) / n * ln.length))
        t = np.roll(p, -1, 0) - np.roll(p, 1, 0)
        t /= np.maximum(np.hypot(*t.T), 1e-6)[:, None]
        up = np.column_stack([t[:, 1], -t[:, 0]])
        inside = lambda s: g.sample(road.astype(np.float32), *(p + up * s).T, 0) > .5
        if np.mean(inside(1.5)) < np.mean(inside(-1.5)):  # (the high ground lies on the same side of every wall)
            p, up = p[::-1], up[::-1]
        p = p - up * .5  # the outermost cells of the road lie half a metre inside it
        top = ndimage.gaussian_filter1d(np.median([g.sample(h, *(p + up * s).T) for s in (1, 1.6, 2.2)], 0), 1.5, mode="wrap")
        foot = ndimage.gaussian_filter1d(np.median([g.sample(was, *(p - up * s).T) for s in (.6, 1.2, 2)], 0), 1.5, mode="wrap")
        foot = np.maximum(foot, top - np.maximum(g.sample(field, *(p + up).T), 0) - .3)  # (it holds up what was heaped there, and is no second quay)
        pts, tall = shapely.points(p), top - foot
        on = (tall > LOW) & g.contains(*p.T, 8) & (g.sample(hard.astype(np.float32), *(p - up * 1.5).T) > .5)
        if wet is not None:
            on &= g.sample(wet.astype(np.float32), *(p - up * 1.5).T) < .3
        on[np.unique(stay.query(pts, predicate="within")[0])] = False
        way = np.zeros(n, bool)  # where another way comes up beside it, it comes up over the bank
        who, which = paths.query(pts, predicate="within")
        for i, k in zip(who, which):
            q = shapely.get_coordinates(shapely.line_interpolate_point(ways[k].geom, (s := ways[k].geom.project(pts[i])) + np.array([-1, 1]) * min(1, max(s, 1e-3))))
            d = q[1] - q[0]
            way[i] |= abs(d @ up[i]) > .5 * np.hypot(*d) and ways[k].geom.distance(shapely.Point(p[i] - up[i] * 1.2)) < surface.width_of(ways[k]) / 2  # (one that ends up there does not)
        on &= ~way
        own = np.zeros(n, bool)  # a deck's own sides go down to the ground, and need no other wall
        own[np.unique(decks.query(pts, predicate="within")[0])] = True
        if (own & on).any():
            bare.append((p[own & on], up[own & on], foot[own & on]))
        on &= ~own
        first = int(np.argmin(on))
        i = (np.arange(n) + first) % n  # begin where there is none
        on_ = on[i]
        who, m = ndimage.label(on_)
        for k in range(1, m + 1):
            j = i[who == k]
            if len(j) >= SHORT and tall[j].max() > LEAST:
                new.append((p[j], up[j], top[j], foot[j]))
    if not new and not bare:
        return
    P, U, F = (np.concatenate(q) for q in zip(*[(p, up, foot) for p, up, _, foot in new], *bare))
    m = (field > 0) & (ndimage.distance_transform_edt(~road) * g.cell < 12)
    q = np.column_stack([gx[m], gz[m]])
    far, k = cKDTree(P).query(q, distance_upper_bound=9)
    ok = np.isfinite(far)
    k = np.where(ok, k, 0)
    e = q - P[k]
    v, off = (e * U[k]).sum(1), np.abs(e[:, 0] * U[k, 1] - e[:, 1] * U[k, 0])
    down = ok & (off < 1.4) & (v < BEHIND)
    h = h.copy()
    h[m] = np.where(down, np.where(v > -.5, np.minimum(was[m], F[k]), was[m]), h[m])
    w.ground[0] = h
    low = w.data["ramp_foot"] = np.zeros(h.shape, bool)
    low[m] = down
    out = w.data["embanked"] = list(w.data.get("embanked") or [])
    for p, _, top, foot in new:
        for a in range(0, len(p) - 1, 14):
            b = len(p) if len(p) - a < 22 else a + 15
            out.append((p[a:b], top[a:b], foot[a:b], False, True))
            if b == len(p):
                break
    if new:
        w.note("walls beside the roads up to bridges", "inferred", "", f"{sum(len(q[0]) for q in new):,} m, where such a road climbs over paved ground: as high as the road lies there; their stone is the country's")
