"""Paths cut into a hillside as steep as a stair stand on a wall of their own.

A path across a slope that nobody could walk on was dug out of it above, and below it is held up by a wall of the country's stone, with a railing where it is
high. The survey's cells smear that wall into the slope, or a map draws the path where the survey has none of it. Here the wall is put back, along the side of the
path that looks down: its top is the path, its foot is where the slope lies back again, and the ground between is taken away.
"""

from __future__ import annotations

import numpy as np
import shapely
from . import nd as ndimage
from scipy.spatial import cKDTree

from . import facades, shelf, surface

STEEP = .55  # metres down in one across the path, from which it needs a wall
LEAST, MOST = 1.0, 9.0  # metres such a wall is high
PAVED = {"paved", "concrete", "asphalt", "paving_stones", "sett", "cobblestone", "unhewn_cobblestone", "concrete_plates", "bricks", "stone"}
SHEER = .9  # metres up in one along the path
SHORT = 6.0  # metres of it that are worth building
WILD = 150.0  # metres from the nearest house, beyond which nobody built walls under a path along a cliff...
BUILT = {"italy", "iberia", "greece", "alps", "japan", "china"}  # ...but in countries that cut and walled whole ways into theirs (the Via dell'Amore, the Caminito del Rey)
ALP = 1500.0  # metres above the sea: a path over the pastures up there is a trodden line, and Seceda's hung on black walls


def _water(level: np.ndarray, wet: np.ndarray, g):
    """How high the water stands nearest to given points."""
    near = []  # (one map for all the paths of a town, and none where no path comes to the water)

    def at(p: np.ndarray) -> np.ndarray:
        if not near:
            near.append(ndimage.distance_transform_edt(~wet, return_distances=False, return_indices=True))
        r, c = (np.clip(np.rint(q).astype(int), 0, g.n - 1) for q in g.rc(*p.T))
        return level[near[0][0][r, c], near[0][1][r, c]]
    return at


def lay(w, before: np.ndarray) -> None:
    """Walls under every such path of the near ground, added to w.data["embanked"] (embank.py builds them). `before`: the ground before the paths were cut."""
    g, h, near = w.grids[0], w.ground[0], w.data["near"]
    ways = [s for s in near.get("segment", []) if s.props.get("subtype") == "road" and s.geom.geom_type == "LineString" and not surface.raised(s)]
    todo = [s for s in ways if s.props.get("class") in ("footway", "path", "pedestrian", "living_street", "cycleway", "track") and s.props.get("subclass") not in ("sidewalk", "crosswalk", "cycle_crossing") and
            s.geom.length > SHORT and (s.props.get("class") != "path" or s.props.get("road_surface") or s.props.get("names"))]  # (a goat track has none)
    if not todo:
        return
    houses = shapely.STRtree([f.geom for f in near.get("building", [])]) if near.get("building") else None
    others = shapely.STRtree([s.geom.buffer(surface.width_of(s) / 2 + .2, cap_style="flat") for s in ways])
    have = [shapely.LineString(q[0]) for q in w.data.get("embanked") or [] if len(q[0]) > 1]
    have = shapely.union_all(have).buffer(3) if have else None
    new, bare, out = [], [], w.data.setdefault("embanked", [])
    wet = (w.data.get("wet") or {}).get(0)
    where = facades.region(w.place, w.frame.lat, w.frame.lon, w.origin_elevation) if getattr(w, "place", None) is not None and hasattr(w, "frame") else None
    guessed = "native" in w.data and "scans" in w.data and bool(shelf._coarse(w))  # (a survey with a point every ten metres has a cliff's path half way down its face)
    level = w.data["water_level"][0] if wet is not None and wet.any() and w.data.get("water_level") else None
    out = out if out is not None else []
    stands = _water(level, wet, g) if level is not None else None
    for s in todo:
        half = surface.width_of(s) / 2 + 1  # (between two cells the ground is a ramp: that is under the flagstones along the wall, and not under who walks there)
        n = int(s.geom.length) + 1
        p = shapely.get_coordinates(shapely.line_interpolate_point(s.geom, np.linspace(0, s.geom.length, n)))[:, :2]
        p = np.column_stack([ndimage.gaussian_filter1d(p[:, i], 1.5, mode="nearest") for i in (0, 1)])
        t = np.gradient(p, axis=0)
        t /= np.maximum(np.hypot(*t.T), 1e-6)[:, None]
        a = np.stack([t[:, 1], -t[:, 0]], 1)
        see = lambda o: g.sample(before, *(p + a * o).T)
        lean = ndimage.gaussian_filter1d((see(half + 2) - see(-half - 2)) / (2 * half + 4), 2, mode="nearest")
        inside = g.contains(p[:, 0], p[:, 1], 14)
        # a lane that is paved, between houses, has an edge of stone wherever the ground falls away beside it, though it may be level on its other side
        lane = houses is not None and any(r.get("value") in PAVED for r in s.props.get("road_surface") or []) and len(houses.query(s.geom, predicate="dwithin", distance=25)) > 2
        for side in (1, -1):  # the way up
            up, on = a * side, lean * side > STEEP
            if lane:
                on |= ndimage.gaussian_filter1d(see(-half * side) - see(-(half + 2.5) * side), 1, mode="nearest") > STEEP * 2.5
            on &= inside
            edge = p - up * half
            top = g.sample(h, *p.T)
            if n > 13:  # (no path goes over a knob and back within a dozen metres: that is the cliff beside it)
                top = ndimage.grey_closing(ndimage.grey_opening(top, 13, mode="nearest"), 13, mode="nearest")
            top = ndimage.gaussian_filter1d(top, 1.5, mode="nearest")
            # (no stair climbs so: there the map's line leaves the ledge for the cliff, and what holds it up is a guess)
            on &= ~ndimage.binary_dilation(np.abs(ndimage.uniform_filter1d(np.gradient(top), 5, mode="nearest")) > SHEER, iterations=3)
            sea = np.zeros(n, bool)
            if level is not None:  # a way along the water is a quay: it was laid level, and goes over no rock that the survey has beside it
                sea = np.max([g.sample(wet.astype(np.float32), *(edge - up * o).T) for o in (1, 2.5, 4)], 0) > .5
                sea = ndimage.binary_opening(ndimage.binary_closing(np.pad(sea, 4), iterations=3)[4:-4] | sea, iterations=2)
                if sea.any():
                    low = ndimage.gaussian_filter1d(ndimage.percentile_filter(top, 25, size=31, mode="nearest"), 4, mode="nearest")
                    low = np.maximum(low, np.minimum(top, stands(edge) + 1.4))
                    much = ndimage.gaussian_filter1d(sea.astype(float), 3, mode="nearest")
                    top = top * (1 - much) + np.minimum(top, low) * much
            # down the slope as long as it is as steep as a wall is after the survey's blur
            steps = np.arange(0, 7, .5)
            y = np.stack([g.sample(before, *(edge - up * o).T) for o in steps])
            fall = -np.diff(y, axis=0) / .5
            far = np.argmax(np.vstack([fall < 1.15, np.ones(n, bool)]), 0)
            foot = np.minimum(y[far, np.arange(n)], y[1])
            reach = np.maximum(steps[far], .5)
            foot, reach = (ndimage.gaussian_filter1d(ndimage.median_filter(q, 5, mode="nearest"), 1.2, mode="nearest") for q in (foot, reach))
            foot = np.maximum(foot, top - np.where(ndimage.binary_dilation(reach > 5.5, iterations=3), 3.2, MOST))  # (over a cliff that goes on and on, only as much as was built up on its edge)
            on &= top - foot > LEAST
            # (ground that already falls straight down has its wall: a quay's, which a place told or the survey saw. Another a step behind it was a pit in the walk)
            brink = np.concatenate([[g.sample(before, *(edge + up * o).T) for o in (1, .5)], y])
            drop = (brink[:-2] - brink[2:]).max(0)
            on &= ~ndimage.binary_dilation((drop > 1.5) & (drop > .7 * (brink[0] - brink.min(0))) & (np.abs(top - brink[0]) < .5), iterations=2)
            pts = shapely.points(edge)
            lone = np.ones(n, bool)
            if houses is not None:
                on[np.unique(houses.query(pts, predicate="dwithin", distance=.6)[0])] = False
                lone[houses.query_nearest(pts, max_distance=WILD, all_matches=False)[0]] = False
            if where is not None and (guessed or where not in BUILT or where != "china" and w.origin_elevation > ALP):  # the Cliffs of Moher wore a viaduct, and Etretat's chalk a row of arches
                on &= ~(lone | (reach > 5.5) & ~sea & (where not in BUILT or w.origin_elevation > ALP))
            hit = others.query(pts, predicate="within")
            on[np.unique(hit[0][[ways[k] is not s for k in hit[1]]])] = False
            if have is not None:
                on &= ~shapely.contains(have, pts)
            if len(new):
                on &= cKDTree(np.vstack([q["edge"] for q in new])).query(edge)[0] > 2
            on = ndimage.binary_closing(np.pad(on, 4), iterations=2)[4:-4] & on | ndimage.binary_opening(on, iterations=1)
            # where another way comes in the wall stops for a few steps, and the path goes on as level as before
            gap = ndimage.binary_closing(np.pad(on, 5), iterations=4)[5:-5] & ~on
            if gap.any():
                bare.append((p[gap], t[gap], top[gap], half))
            who, m = ndimage.label(on)
            for k in range(1, m + 1):
                i = np.flatnonzero(who == k)
                # (round the inside of a bend the edge would run back on itself)
                keep = [i[0]]
                for j in i[1:]:
                    if (edge[j] - edge[keep[-1]]) @ t[j] > .3:
                        keep.append(j)
                i = np.asarray(keep)
                if len(i) > 3 and np.hypot(*np.diff(edge[i], axis=0).T).sum() >= SHORT:
                    new.append(dict(edge=edge[i], up=up[i], top=top[i], foot=foot[i], reach=reach[i], half=np.full(len(i), half), side=side, sea=sea[i]))
    if not new:
        return
    E, U, T, F, R, H = (np.concatenate([q[k] for q in new]) for k in ("edge", "up", "top", "foot", "reach", "half"))
    x, z = g.centres()
    d, i = cKDTree(E).query(np.column_stack([x.ravel(), z.ravel()]), distance_upper_bound=9, workers=-1)
    c = np.flatnonzero(np.isfinite(d))
    i, e = i[c], np.column_stack([x.ravel()[c], z.ravel()[c]])
    e = e - E[i]
    v, off = (e * U[i]).sum(1), np.abs(e[:, 0] * U[i, 1] - e[:, 1] * U[i, 0])
    was = h.ravel()[c]
    # a wall hides a metre of ramp behind it, no more: the path is level from there, and before the wall nothing is higher than its foot
    # (level a step past the flagstones, or between that cell and the next the hillside comes up through them: Hallstatt)
    to = np.where(v > .7, np.where(v < 2 * H[i] + .8, T[i], was), np.where(v > -R[i] - .5, np.minimum(was, F[i]), was))
    to = np.where(off < .9, to, was)
    y = h.ravel().copy()
    y[c] = to
    if bare:
        P, A, T_, H_ = (np.concatenate(q) for q in zip(*((p, t, y_, np.full(len(p), half)) for p, t, y_, half in bare)))
        far, m = cKDTree(P).query(np.column_stack([x.ravel(), z.ravel()]), distance_upper_bound=3, workers=-1)
        k = np.flatnonzero(np.isfinite(far))
        m, q = m[k], np.column_stack([x.ravel()[k], z.ravel()[k]]) - P[m[k]]
        on = (np.abs(q[:, 0] * A[m, 1] - q[:, 1] * A[m, 0]) < H_[m]) & (np.abs((q * A[m]).sum(1)) < .8)
        y[k[on]] = T_[m[on]]
    w.ground[0] = y.reshape(h.shape).astype(h.dtype)
    if (face := (w.data.get("cliff") or {}).get(0)) is not None:  # nor is it a cliff any more, from the path to the wall's foot
        cut = np.zeros(h.size, bool)
        cut[c] = (off < 1.2) & (v < 2 * H[i] + .5) & (v > -R[i] - 1)
        cut = cut.reshape(h.shape)
        w.data["cliff"][0] = face & ~cut
        w.data["cliff_steep"][0] = (w.data["cliff_steep"][0] * (1 - ndimage.gaussian_filter(ndimage.maximum_filter(cut.astype(np.float32), 3), 1))).astype(np.float32)
    if fine := w.data.get("close"):  # the finer survey has the slope as it was
        near_ = surface.rasterize([(shapely.LineString(q["edge"]).buffer(3), 1) for q in new], fine["grid"]).astype(np.float32)
        fine["more"] = fine["more"] * (1 - ndimage.gaussian_filter(near_, 1.5)).clip(0, 1)
    long = 0.0
    for q in new:
        n = len(q["edge"])
        for a in range(0, n - 1, 14):
            b = min(a + 15, n)
            if n - b < 7:
                b = n
            if b - a < 2 or a and n - a < 4:
                break
            # the high ground lies to the line's right
            i = np.arange(a, b)[::1 if q["side"] > 0 else -1]
            under = bool(q["sea"][i].mean() > .5)  # (nobody turns arches in the sea)
            out.append((q["edge"][i], q["top"][i], q["foot"][i], under, True, float(min(2 * q["half"][0], 2.8)), *(() if under else (True,))))
        long += float(np.hypot(*np.diff(q["edge"], axis=0).T).sum())
    w.data["embanked"] = out
    w.note("walls under paths", "inferred", "", f"{long:,.0f} m, where a path runs across a slope too steep to walk on: as high as the survey's ground falls beside it, {np.median(T - F):.1f} m as a rule; stone, arches and railing are the country's usual")
