"""High places' streets as built things (November 7, 2026, his morning review M13: "It doesn't look like someone actually
paved this road or this street. It's just kind of like we spilled gray paint and drizzled it like icing", "the road is
going like underneath the house", "It also kind of melts off the side of the road", "it's not flat, like no one could
walk on this road").

Why. Until now a street was a colour and a levelling painted onto the inlay's ground: the 1 m survey levelled under
it (island_high_places_streets.py) and the ground's shader drawing grey where roads.png said so. The ground is drawn in
1 to 2 m triangles, so the street's edge was a 1 m raster's edge read through those triangles: it wandered, ran up a
house's wall and down a bank with the ground's ramp, and the street's surface had the ground's ridges.

What. The streets are their own surface, as a paved street is: one mesh of the town's paved ground (every street at its
width on its rerouted line, the squares, the drives, and the gaps between a street and a house's wall narrower than
FILL_GAP_M, wall to wall as Hallstatt's lanes are), its edge a crisp line (the union of the streets less the houses,
the lake, the stairs and his spot), its surface the levelled street's own height (level across, smooth along), drawn
in triangles on the inlay's 1 m lattice and cut exactly at the edge. The ground is then fitted to the street, not the
other way round: every lattice point under the street is set SINK_M under it, and deeper where a bank rises beside the
street within a cell (so the ground's triangle across the edge meets the street's edge at its level and the bank
rises from there, never through the street). The edges (rings) go to the island, which stands a kerb, a retaining wall
or a wall's face along each from the ground as drawn (street-mesh.ts).

Writes beside the inlay: street-mesh.bin and street-mesh.json (the mesh, its rings), heights-seated.bin (the ground as
the seat pass left it, for `?streetmesh=0`); returns the fitted ground for heights.bin.

    called by pipeline/island_high_places_fabric.py (bake), after the seat pass (island_high_places_seat.py)
"""
import json
import math

import cv2
import numpy as np
import shapely
from shapely import STRtree
from shapely.geometry import LineString, Point, Polygon

from . import island_high_places_stair as stair
from . import island_high_places_streets as streets

#: the streets built as their own mesh (False: painted on the ground, as before November 7)
MESH = True
#: the ground under the street this far under its surface
SINK_M = 0.10
#: the ground's triangle across the street's edge meets it at least this far under the street
EDGE_UNDER_M = 0.02
#: the deepest the ground under a street goes to clear a bank beside it (further: the lattice point past the edge sinks
#: too, where it stands within EDGE_NEAR_M of the edge)
SINK_MAX_M = 3.0
EDGE_NEAR_M = 0.5
#: at a falling edge's foot (within FOOT_M of it, where the ground within two cells is FOOT_DROP_M or more under the
#: street) the bank set to that lower ground, by at most FOOT_MAX_M
FOOT_M = 1.2
FOOT_DROP_M = 0.5
FOOT_MAX_M = 3.0
#: the point past the edge lowered by at most this to let the ground meet the street's edge under it
DIP_MAX_M = 0.3
#: a gap between a street and a house's wall narrower than this is paved, wall to wall
FILL_GAP_M = 3.0
#: a gap filled to a wall only where its ground stands no more than FILL_DZ_M under the street's height or FILL_CUT_M
#: over it; a street's own buffer anywhere but more than CORE_CUT_M over or CORE_DROP_M under it
FILL_DZ_M = 0.35
FILL_CUT_M = 1.6
CORE_CUT_M = 8.0
CORE_DROP_M = 1.5
#: pieces narrower than this left out (the slivers between a street and a wall)
SLIVER_M = 0.7
#: a piece of paving smaller than this, on its own, is left off
PAD_M2 = 60.0
#: the paving stops this far short of a house's wall (so the two never share a line)
HOUSE_GAP_M = 0.03
#: the edge drawn to this
SIMPLIFY_M = 0.04
#: worked in square tiles this wide
TILE_M = 32.0
#: a ring's point within this of a house's wall stands against the house (no kerb or wall of its own)
HOUSE_EDGE_M = 0.3
#: the rings' points at most this far apart
RING_STEP_M = 0.5
#: a railing where the ground falls more than RAIL_DROP_M within RAIL_OUT_M of the edge, RAIL_IN_M in from it, runs of
#: RAIL_MIN_M or more
RAIL_DROP_M = 1.6
RAIL_OUT_M = 1.5
RAIL_IN_M = 0.15
RAIL_MIN_M = 3.0
#: the summit's own ground above this (summit-ground.ts) and his spot within this (streets.SPOT) keep theirs
TOP_Y = 300.0
SPOT_M = 25.0
#: material.png's codes to the kind the island draws (cut.ts PAVING_KIND: 0 setts, 1 slabs, 2 asphalt, 3 gravel, 4 earth)
KIND = {0: 2, streets.ASPHALT: 2, streets.SETTS: 0, streets.SLABS: 1, streets.GRAVEL: 3, streets.EARTH: 4, streets.STAIRS: 1}


def _map(s, p):
    """pixel polyline (col north, row east) to map metres (east, north)"""
    p = np.asarray(p, np.float64)
    return np.stack([s.e0 + p[:, 1] * s.cell, s.n0 + p[:, 0] * s.cell], -1)


def _bilinear(g, s, e, n):
    r = (np.asarray(e) - s.e0) / s.cell
    c = (np.asarray(n) - s.n0) / s.cell
    r0 = np.clip(np.floor(r).astype(int), 0, s.h - 2)
    c0 = np.clip(np.floor(c).astype(int), 0, s.w - 2)
    fr, fc = np.clip(r - r0, 0, 1), np.clip(c - c0, 0, 1)
    return (g[r0, c0] * (1 - fr) * (1 - fc) + g[r0, c0 + 1] * (1 - fr) * fc + g[r0 + 1, c0] * fr * (1 - fc)
            + g[r0 + 1, c0 + 1] * fr * fc)


def _polys(geom):
    return [g for g in shapely.get_parts(geom) if g.geom_type == "Polygon" and not g.is_empty]


def _water(s, ground):
    """the lake as polygons (map metres)"""
    m = (ground < 0.05).astype(np.uint8)
    cs, hier = cv2.findContours(m, cv2.RETR_CCOMP, cv2.CHAIN_APPROX_SIMPLE)
    out = []
    if hier is None:
        return shapely.Polygon()
    hier = hier[0]
    for i, c in enumerate(cs):
        if hier[i][3] >= 0 or len(c) < 3:
            continue
        def ring(cc):
            pts = cc[:, 0, :].astype(np.float64)   # x = col (north), y = row (east)
            return np.stack([s.e0 + pts[:, 1] * s.cell, s.n0 + pts[:, 0] * s.cell], -1)
        holes = []
        j = hier[i][2]
        while j >= 0:
            if len(cs[j]) >= 3:
                holes.append(ring(cs[j]))
            j = hier[j][0]
        pg = shapely.make_valid(Polygon(ring(c), holes))
        out.append(pg)
    return shapely.union_all(out) if out else shapely.Polygon()


def bake(s, st, ground):
    """The paved ground as a mesh, and the ground fitted under it. `s` the fabric bake's shape, `st` streets.grade's
    dict, `ground` the seated heights (h x w, metres). Returns (fitted ground, stats)."""
    ways, info, d_house = st["ways"], st["info"], st["d_house"]
    street = st["street"]
    log = s.log
    # ---- the streets that are built: levelled ramps and squares in the town (never a stair: lane-stairs.ts builds those;
    # never a bridge, a tunnel, a raised way, the summit's own, or a path of bare earth: those keep the ground's)
    geoms, ranks, codes, trims, cut_out = [], [], [], [], []
    for i, wy in enumerate(ways):
        inf = info.get(i)
        if not wy["drawn"] or wy["held"] or inf is None:
            continue
        xy = _map(s, wy["p"])
        if inf["kind"] == "stair":
            if len(xy) >= 2:
                cut_out.append(LineString(xy).buffer(max(wy["lw"], 1.2) / 2, cap_style="flat"))
            continue
        if not wy["area"] and not inf.get("in_town", True):
            continue
        code = streets._code(s, wy, d_house)
        if code == streets.EARTH:
            continue
        if float(np.median(_bilinear(ground, s, xy[:, 0], xy[:, 1]))) > TOP_Y:
            continue
        if wy["area"]:
            g = shapely.make_valid(Polygon(xy))
        elif len(xy) >= 2:
            g = LineString(xy).buffer(wy["lw"] / 2, cap_style="flat", join_style="round", quad_segs=4)
        else:
            continue
        if g.is_empty:
            continue
        mid = wy["p"][len(wy["p"]) // 2]
        geoms.append(g)
        ranks.append(streets.RANK[wy["cls"]] + (10 if wy["area"] else 0))
        codes.append(streets.SETTS if wy["area"] else code)
        trims.append(1 if (code == streets.ASPHALT and streets._old_town(s, *mid)) else 0)
    for pl, _ in st.get("drives", []):
        xy = _map(s, pl)
        if len(xy) >= 2 and np.hypot(*(xy[-1] - xy[0])) > 0.5:
            geoms.append(LineString(xy).buffer(streets.DRIVE_W / 2, cap_style="flat"))
            ranks.append(-1)
            codes.append(streets.ASPHALT)
            trims.append(0)
    # ---- the street's height: the levelled ground on the streets, carried out to the edge by its nearest street cell
    on = (street > 0.5) & (s.built == 0)
    H = np.where(on, ground, np.nan)
    d, lab = cv2.distanceTransformWithLabels((~on).astype(np.uint8), cv2.DIST_L2, 5, labelType=cv2.DIST_LABEL_PIXEL)
    zr, zc = np.nonzero(on)
    lut = np.zeros(lab.max() + 1)
    lut[lab[zr, zc]] = ground[zr, zc]
    Hf = np.where(on, ground, lut[lab]).astype(np.float32)
    # (a light smoothing over the street and its fill: the junctions' seams and the levelling's half-metre steps along)
    Hs = cv2.GaussianBlur(Hf, (0, 0), 0.8).astype(np.float64)
    def hz(e, n):
        return _bilinear(Hs, s, e, n)
    houses = shapely.union_all([shapely.make_valid(Polygon(_map(s, p))) for _, p in s.houses if len(p) >= 3]).buffer(HOUSE_GAP_M, join_style="mitre")
    water = _water(s, ground)
    # (his water stair: its treads and landings are its own (water-stair.ts); the paving stops at them)
    spot = shapely.union_all([Point(e, n).buffer(half + 0.15) for e, n, _, half in stair.footprint(s.stair)]) if getattr(s, "stair", None) else Point(streets.SPOT).buffer(SPOT_M)
    raw = shapely.union_all(geoms)
    # ---- wall to wall: the gaps between a street and a house narrower than FILL_GAP_M
    near_h = houses.intersection(raw.buffer(FILL_GAP_M))
    closed = shapely.union_all([raw, near_h]).buffer(FILL_GAP_M / 2, join_style="mitre").buffer(-FILL_GAP_M / 2, join_style="mitre")
    fill = closed.difference(houses).intersection(raw.buffer(FILL_GAP_M))
    paved = shapely.union_all([raw, fill])
    # (where the street's height may be laid: its own buffer anywhere but on a cliff or over a drop (a square end or a
    # bend's join out over the bank: the ground there would be cut down to the street, or the street would hang), the
    # gaps filled to the walls only on ground from FILL_DZ_M under the street to FILL_CUT_M over it (an apron a house's
    # floor sits on, cut down to the lane that meets its wall: its wall goes down with it, seats.json `feet`). The masks
    # worked at a quarter metre from a smoothed field, so their edges run as curves, not the 1 m grid's steps.)
    dz = ground - Hs
    near = (d * s.cell <= FILL_GAP_M + 1) & (s.built == 0)
    def mask_poly(ok, blur=4.0, simp=0.3):
        f4 = cv2.resize(ok.astype(np.float32), None, fx=4, fy=4, interpolation=cv2.INTER_LINEAR)
        f4 = cv2.GaussianBlur(f4, (0, 0), blur)
        m4 = (f4 > 0.5).astype(np.uint8)
        cs, hier = cv2.findContours(m4, cv2.RETR_CCOMP, cv2.CHAIN_APPROX_NONE)
        out = []
        if hier is None:
            return shapely.Polygon()
        hier = hier[0]
        def ring4(cc):
            q = cc[:, 0, :].astype(np.float64) / 4.0 - 0.375
            return np.stack([s.e0 + q[:, 1] * s.cell, s.n0 + q[:, 0] * s.cell], -1)
        for i, c in enumerate(cs):
            if hier[i][3] >= 0 or len(c) < 3:
                continue
            holes, j = [], hier[i][2]
            while j >= 0:
                if len(cs[j]) >= 3:
                    holes.append(ring4(cs[j]))
                j = hier[j][0]
            out.append(shapely.make_valid(Polygon(ring4(c), holes)).simplify(simp))
        return shapely.union_all(out) if out else shapely.Polygon()
    core_ok = mask_poly(on | ((dz <= CORE_CUT_M) & (dz >= -CORE_DROP_M)))
    # (the fill decided whole, per house it runs to: a gap between a lane and a house's wall is paved to the wall or
    # left as the house's garden, never cut along a contour of the ground in 1 m teeth)
    extra = fill.difference(raw)
    cand = [extra.intersection(Polygon(_map(s, p)).buffer(FILL_GAP_M)) for _, p in s.houses if len(p) >= 3]
    cand = [c for c in cand if not c.is_empty and c.area > 0.2]
    rest = extra.difference(shapely.union_all(cand)) if cand else extra
    cand += [g for g in _polys(rest)]
    keep = []
    for c in cand:
        for pc in _polys(c):
            x0_, y0_, x1_, y1_ = pc.bounds
            ee, nn = np.meshgrid(np.arange(math.floor(x0_), x1_ + 1, 0.5), np.arange(math.floor(y0_), y1_ + 1, 0.5), indexing="ij")
            ee, nn = ee.ravel(), nn.ravel()
            k = shapely.contains_xy(pc, ee, nn)
            if not k.any():
                rp = pc.representative_point()
                ee, nn, k = np.array([rp.x]), np.array([rp.y]), np.array([True])
            v = _bilinear(dz, s, ee[k], nn[k])
            if np.percentile(v, 90) <= FILL_CUT_M and np.percentile(v, 10) >= -FILL_DZ_M:
                keep.append(pc)
    before = raw.area + extra.area
    paved = shapely.union_all([raw.intersection(core_ok), *keep])
    log(f"street mesh: {before - paved.area:.0f} m2 left off: a street's own ground more than {CORE_CUT_M} m over or "
        f"{CORE_DROP_M} m under its level, the fill's more than {FILL_CUT_M} m over or {FILL_DZ_M} m under")
    for cut in (houses, water, shapely.union_all(cut_out) if cut_out else None, spot):
        if cut is not None and not cut.is_empty:
            paved = paved.difference(cut)
    # (no slivers; the edge drawn to SIMPLIFY_M; no crumbs)
    paved = paved.buffer(-SLIVER_M / 2, join_style="mitre").buffer(SLIVER_M / 2, join_style="mitre").intersection(paved)
    paved = shapely.make_valid(paved.simplify(SIMPLIFY_M))
    # (each piece's outline counter-clockwise and its holes clockwise: the paving lies left of every ring's way round,
    # so the island finds the outside of each edge without asking)
    # (no pad of paving on its own: a piece under PAD_M2 left off, a drive or a fill cut off from its street when the
    # street moved off a house; the proxy's walk of Nov 7, "raised cobbled pads on the lawn")
    parts = [shapely.orient_polygons(p) for p in _polys(paved) if p.area >= PAD_M2]
    paved = shapely.union_all(parts)
    area = paved.area
    import os
    if os.environ.get("STREET_MESH_DEBUG"):
        import pickle
        pickle.dump({"raw": raw, "core_ok": core_ok, "paved": paved, "houses": houses, "fill": fill, "keep": keep},
                    open(os.environ["STREET_MESH_DEBUG"], "wb"))
    log(f"street mesh: {len(geoms)} streets, squares and drives; {area:.0f} m2 paved ({fill.difference(raw).area:.0f} m2 of it filled to "
        f"the walls), {len(parts)} pieces")
    # ---- the surface: the paved ground cut by the 1 m lattice, each cell's piece triangulated
    tris = []
    lat_inside = []
    x0, y0, x1, y1 = paved.bounds
    tree = STRtree(parts)
    shapely.prepare(paved)
    ts = int(TILE_M)
    for te in np.arange(math.floor((x0 - s.e0) / TILE_M) * TILE_M + s.e0, x1, TILE_M):
        for tn in np.arange(math.floor((y0 - s.n0) / TILE_M) * TILE_M + s.n0, y1, TILE_M):
            tb = shapely.box(te, tn, te + TILE_M, tn + TILE_M)
            hit = tree.query(tb, predicate="intersects")
            if not len(hit):
                continue
            piece = shapely.union_all([parts[k] for k in hit]).intersection(tb)
            if piece.is_empty:
                continue
            shapely.prepare(piece)
            ee, nn = np.meshgrid(te + np.arange(ts), tn + np.arange(ts), indexing="ij")
            ee, nn = ee.ravel(), nn.ravel()
            cells = shapely.box(ee, nn, ee + 1, nn + 1)
            full = shapely.contains(piece, cells)
            part = shapely.intersects(piece, cells) & ~full
            # (a full cell: two triangles, split along the diagonal whose ends differ least)
            fe, fn = ee[full], nn[full]
            if len(fe):
                A = np.stack([fe, fn], -1); B = A + [1, 0]; C = A + [0, 1]; E = A + [1, 1]
                ae = np.abs(hz(A[:, 0], A[:, 1]) - hz(E[:, 0], E[:, 1])) < np.abs(hz(B[:, 0], B[:, 1]) - hz(C[:, 0], C[:, 1]))
                t1 = np.where(ae[:, None, None], np.stack([A, B, E], 1), np.stack([A, B, C], 1))
                t2 = np.where(ae[:, None, None], np.stack([A, E, C], 1), np.stack([B, E, C], 1))
                tris += [t1, t2]
            if part.any():
                pcs = shapely.intersection(cells[part], piece)
                for g in shapely.get_parts(shapely.constrained_delaunay_triangles(pcs)):
                    for t in shapely.get_parts(g):
                        if t.geom_type != "Polygon" or t.area < 1e-5:
                            continue
                        c = np.asarray(t.exterior.coords)[:3]
                        tris.append(c[None])
            # the lattice points under the street (for the fitting below)
            le, ln = np.meshgrid(te + np.arange(ts + 1), tn + np.arange(ts + 1), indexing="ij")
            le, ln = le.ravel(), ln.ravel()
            # (against the whole paving, not this tile's piece of it: a point on the tile's edge lies on the piece's edge,
            # and every 32nd row of the lattice was left standing through the street)
            k = shapely.contains_xy(paved, le, ln)
            lat_inside.append(np.stack([le[k], ln[k]], -1))
    T = np.concatenate(tris, 0)                       # (t, 3, 2) map metres
    key = np.round(T.reshape(-1, 2) * 1024).astype(np.int64)
    uniq, inv = np.unique(key, axis=0, return_inverse=True)
    V = uniq.astype(np.float64) / 1024
    I = inv.reshape(-1, 3).astype(np.uint32)
    # (no degenerate triangles left by the merge)
    ok = (I[:, 0] != I[:, 1]) & (I[:, 1] != I[:, 2]) & (I[:, 0] != I[:, 2])
    I = I[ok]
    Y = hz(V[:, 0], V[:, 1])
    # ---- each vertex's paving: the highest street over it, else the nearest
    gtree = STRtree(geoms)
    pts = shapely.points(V)
    pi, gi = gtree.query(pts, predicate="intersects")
    rank = np.array(ranks)
    best = np.full(len(V), -1)
    best_r = np.full(len(V), -999)
    order = np.argsort(rank[gi], kind="stable")
    for a, b in zip(pi[order], gi[order]):
        best[a] = b
    miss = best < 0
    if miss.any():
        best[miss] = gtree.query_nearest(pts[miss], all_matches=False)[1]
    code = np.array(codes)[best]
    kind = np.array([KIND.get(int(c), 2) for c in code], np.uint8)
    trim = np.array(trims, np.uint8)[best]
    # ---- each vertex's distance to the edge (for the gutters and the kerbs' wear)
    segs = []
    rings = []
    for pg in parts:
        for r in [pg.exterior, *pg.interiors]:
            rr = shapely.segmentize(r, RING_STEP_M)
            c = np.asarray(rr.coords)
            rings.append(c)
            segs += [LineString(c[j:j + 2]) for j in range(len(c) - 1)]
    stree = STRtree(segs)
    _, dist = stree.query_nearest(pts, return_distance=True, all_matches=False)
    edge = np.clip(np.round(dist * 100), 0, 255).astype(np.uint8)
    # ---- the ground fitted under it
    G = ground.copy()
    L = np.concatenate(lat_inside, 0) if lat_inside else np.zeros((0, 2))
    ri = np.round((L[:, 0] - s.e0) / s.cell).astype(int)
    ci = np.round((L[:, 1] - s.n0) / s.cell).astype(int)
    k = (ri >= 1) & (ri < s.h - 1) & (ci >= 1) & (ci < s.w - 1)
    L, ri, ci = L[k], ri[k], ci[k]
    inside = np.zeros_like(G, bool)
    inside[ri, ci] = True
    G[ri, ci] = np.minimum(G[ri, ci], hz(L[:, 0], L[:, 1]) - SINK_M)
    # (a bank beside the street within a cell: the lattice point under the street sinks until the ground's triangle
    # across the edge meets the edge at the street's level; where that would take it more than SINK_MAX_M down, the
    # point past the edge sinks too, if it stands within EDGE_NEAR_M of it)
    btree = stree
    def sd_at(rr, cc, sign):
        e, n = s.e0 + rr * s.cell, s.n0 + cc * s.cell
        _, dd = btree.query_nearest(shapely.points(np.stack([e, n], -1)), return_distance=True, all_matches=False)
        return dd
    deepened = sunk_out = dipped = 0
    for _ in range(3):
        R, C = np.nonzero(inside)
        changed = False
        for dr, dc in ((1, 0), (-1, 0), (0, 1), (0, -1), (1, 1), (1, -1), (-1, 1), (-1, -1)):
            r2, c2 = R + dr, C + dc
            k = (r2 >= 0) & (r2 < s.h) & (c2 >= 0) & (c2 < s.w)
            Ru, Cu, Rv, Cv = R[k], C[k], r2[k], c2[k]
            k = ~inside[Rv, Cv]
            Ru, Cu, Rv, Cv = Ru[k], Cu[k], Rv[k], Cv[k]
            if not len(Ru):
                continue
            a = sd_at(Ru, Cu, -1)
            b = sd_at(Rv, Cv, 1)
            t = a / np.maximum(a + b, 1e-6)
            eu, nu = s.e0 + Ru * s.cell, s.n0 + Cu * s.cell
            ev, nv = s.e0 + Rv * s.cell, s.n0 + Cv * s.cell
            ye = hz(eu + (ev - eu) * t, nu + (nv - nu) * t) - EDGE_UNDER_M
            gu, gv = G[Ru, Cu], G[Rv, Cv]
            cross = gu + (gv - gu) * t
            bad = cross > ye
            if not bad.any():
                continue
            changed = True
            # (first the point past the edge, by a little, where it stands near the edge: a few centimetres of dip
            # beside the street, unseen; then the point under the street, as deep as it takes)
            gv_need = gu + (ye - gu) / np.maximum(t, 1e-3)
            fixv = bad & (b < EDGE_NEAR_M) & (gv - gv_need <= DIP_MAX_M)
            for j in np.nonzero(fixv)[0]:
                G[Rv[j], Cv[j]] = min(G[Rv[j], Cv[j]], gv_need[j])
                dipped += 1
            bad = bad & ~fixv
            gv = G[Rv, Cv]
            bound = (ye - gv * t) / np.maximum(1 - t, 1e-3)
            floor_ = ye - SINK_MAX_M
            nu_ = np.maximum(bound, floor_)
            for j in np.nonzero(bad)[0]:
                if nu_[j] < G[Ru[j], Cu[j]]:
                    G[Ru[j], Cu[j]] = nu_[j]
                    deepened += 1
                # (the point past the edge sinks with it only under a house, where its walls hide the ground, or by a
                # metre at most: never a pit at the foot of a bank or a cliff)
                if bound[j] < floor_[j] and b[j] < EDGE_NEAR_M and (s.built[Rv[j], Cv[j]] > 0 or G[Rv[j], Cv[j]] - (ye[j] - SINK_M) <= 1.0):
                    G[Rv[j], Cv[j]] = min(G[Rv[j], Cv[j]], ye[j] - SINK_M)
                    inside[Rv[j], Cv[j]] = True
                    sunk_out += 1
        if not changed:
            break
    # (the bank at the foot of the stone that holds a street: the lattice points within FOOT_M past an edge whose
    # ground falls away are set to the lowest ground within two cells, so the bank meets the wall's face at its own
    # level and not in 1 m triangles climbing it, the proxy's sawtooth of Nov 7; never under a house or in the lake)
    R, C = np.nonzero(~inside)
    pad = 2
    lo_win = -cv2.dilate(-G.astype(np.float32), np.ones((2 * pad + 1, 2 * pad + 1), np.uint8)).astype(np.float64)
    band = np.zeros_like(inside)
    near_edge = cv2.dilate(inside.astype(np.uint8), np.ones((3, 3), np.uint8)) > 0
    rr, cc = np.nonzero(near_edge & ~inside & (s.built == 0) & (G >= 0.05))
    if len(rr):
        _, dd = stree.query_nearest(shapely.points(np.stack([s.e0 + rr * s.cell, s.n0 + cc * s.cell], -1)), return_distance=True, all_matches=False)
        ys = Hs[rr, cc]
        fall = (ys - lo_win[rr, cc] > FOOT_DROP_M) & (dd < FOOT_M) & (G[rr, cc] < ys + 0.05)
        new = np.maximum(lo_win[rr, cc], ys - FOOT_MAX_M)
        k = fall & (new < G[rr, cc])
        G[rr[k], cc[k]] = new[k]
        band[rr[k], cc[k]] = True
    moved = ground - G
    log(f"street mesh: the bank pulled down to its own level at the foot of a falling edge on {int(band.sum())} lattice points")
    log(f"street mesh: {len(V)} vertices, {len(I)} triangles, {len(rings)} rings ({sum(len(r) for r in rings)} points); "
        f"the ground fitted under it on {int(inside.sum())} lattice points (median {np.median(moved[inside]):.2f} m down, "
        f"p90 {np.percentile(moved[inside], 90):.2f}, max {moved[inside].max():.2f}; {deepened} deepened by a bank beside, "
        f"{sunk_out} past the edge sunk, {dipped} past the edge dipped a little)")
    # ---- the houses' feet: where the paving runs to a house's wall lower than its walls' foot (the seat's floor less
    # half a metre), the wall goes down to it (town.ts reads seats.json's `feet`)
    feet = {}
    ids = []
    for el, p in s.houses:
        poly = shapely.make_valid(Polygon(_map(s, p)))
        ring = poly.buffer(0.6).difference(poly.buffer(0.05))
        lo = None
        for gpoly in _polys(ring.intersection(paved)):
            rp = shapely.segmentize(gpoly.exterior, 0.5)
            c = np.asarray(rp.coords)
            m = float(np.min(hz(c[:, 0], c[:, 1])))
            lo = m if lo is None else min(lo, m)
        if lo is not None:
            feet[str(el.get("id"))] = round(lo - 0.3, 3)
    seats_f = s.d / "seats.json"
    if seats_f.exists():
        sd = json.loads(seats_f.read_text())
        sd["feet"] = feet
        sd["says_feet"] = ("each house the paving runs to (OSM id -> metres over the lake): its walls reach down at least "
                           "to this (pipeline/island_high_places_street_mesh.py)")
        seats_f.write_text(json.dumps(sd, indent=0) + "\n")
    log(f"street mesh: {len(feet)} houses stand on the paving's edge (their walls' foot at least 0.3 m under it)")
    # ---- the rings: each point's height and whether it stands against a house
    htree = STRtree([houses]) if not houses.is_empty else None
    ring_rows = []
    offsets = [0]
    for c in rings:
        y = hz(c[:, 0], c[:, 1])
        if htree is not None:
            _, dh = htree.query_nearest(shapely.points(c), return_distance=True, all_matches=False)
            flag = (dh < HOUSE_EDGE_M).astype(np.float64)
        else:
            flag = np.zeros(len(c))
        ring_rows.append(np.stack([c[:, 0], c[:, 1], y, flag], -1))
        offsets.append(offsets[-1] + len(c))
    RG = np.concatenate(ring_rows, 0).astype(np.float32)
    # ---- the railings: along every edge of the paving that falls more than RAIL_DROP_M within RAIL_OUT_M of it (not
    # against a house, not by his water stair), set RAIL_IN_M in from the edge; lane-rail.ts builds them on their kerb
    # (they replace rails.json and lane-rails.json, drawn along the old painted streets' edges, while the mesh is drawn)
    rails = []
    for row in ring_rows:
        c, y, flag = row[:, :2], row[:, 2], row[:, 3]
        n = len(c) - 1
        if n < 3:
            continue
        d = np.roll(c[:-1], -1, 0) - c[:-1]
        L = np.maximum(np.hypot(d[:, 0], d[:, 1]), 1e-9)
        o = np.stack([d[:, 1], -d[:, 0]], -1) / L[:, None]          # each segment's outward normal
        on = (o + np.roll(o, 1, 0))
        on /= np.maximum(np.hypot(on[:, 0], on[:, 1]), 1e-9)[:, None]
        pts = c[:-1]
        low = np.full(n, np.inf)
        for dd in (0.6, 1.0, RAIL_OUT_M):
            q = pts + on * dd
            low = np.minimum(low, _bilinear(G, s, q[:, 0], q[:, 1]))
        # (not where the fall is a house: a rail sample whose look outward lands in a house's footprint stands against
        # its front; the proxy's walk of Nov 7 found two runs along a facade on the Marktplatz)
        qh = pts + on * RAIL_OUT_M
        ri_ = np.clip(np.round((qh[:, 0] - s.e0) / s.cell).astype(int), 0, s.h - 1)
        ci_ = np.clip(np.round((qh[:, 1] - s.n0) / s.cell).astype(int), 0, s.w - 1)
        q2 = pts + on * 0.6
        ri2 = np.clip(np.round((q2[:, 0] - s.e0) / s.cell).astype(int), 0, s.h - 1)
        ci2 = np.clip(np.round((q2[:, 1] - s.n0) / s.cell).astype(int), 0, s.w - 1)
        house_out = (s.built[ri_, ci_] > 0) | (s.built[ri2, ci2] > 0)
        mark = (y[:-1] - low > RAIL_DROP_M) & (flag[:-1] < 0.5) & ~house_out
        if spot is not None:
            mark &= ~shapely.intersects_xy(spot.buffer(1.0), pts[:, 0], pts[:, 1])
        if not mark.any():
            continue
        # (gaps of a point or two closed; runs walked round the ring from a point that is not marked)
        for i in range(n):
            if not mark[i] and mark[(i - 1) % n] and (mark[(i + 1) % n] or mark[(i + 2) % n]):
                mark[i] = True
        start = int(np.argmin(mark)) if not mark.all() else 0
        run = []
        for j in range(n + 1):
            i = (start + j) % n
            if j < n and mark[i]:
                run.append(i)
                continue
            if len(run) >= 2:
                q = pts[run] - on[run] * RAIL_IN_M
                if float(np.hypot(*np.diff(q, axis=0).T).sum()) >= RAIL_MIN_M:
                    rails.append([[round(float(a), 3), round(float(b), 3), round(float(z), 3)] for (a, b), z in zip(q, y[run])])
            run = []
    (s.d / "street-rails.json").write_text(json.dumps({
        "$comment": "Written by pipeline/island_high_places_street_mesh.py; do not edit by hand.",
        "says": f"runs of [east, north, y (the street's surface)] {RAIL_IN_M} m in from the paving's edge where the ground "
                f"falls more than {RAIL_DROP_M} m within {RAIL_OUT_M} m of it", "runs": rails}, indent=0) + "\n")
    log(f"street mesh: {len(rails)} railing runs, {sum(float(np.hypot(*np.diff(np.array(r)[:, :2], axis=0).T).sum()) for r in rails):.0f} m")
    # ---- the files
    pos = np.concatenate([V, Y[:, None]], -1).astype(np.float32)
    blobs = [("position", pos), ("ring", RG), ("index", I.astype(np.uint32)), ("ring_offset", np.array(offsets, np.uint32)),
             ("kind", kind), ("trim", trim), ("edge", edge)]
    head, off, out = {}, 0, []
    for name, a in blobs:
        b = np.ascontiguousarray(a).tobytes()
        pad = (-off) % 4
        if pad:
            out.append(b"\0" * pad)
            off += pad
        head[name] = {"offset": off, "bytes": len(b), "dtype": str(a.dtype), "shape": list(a.shape)}
        out.append(b)
        off += len(b)
    (s.d / "street-mesh.bin").write_bytes(b"".join(out))
    (s.d / "street-mesh.json").write_text(json.dumps({
        "$comment": "Written by pipeline/island_high_places_street_mesh.py; do not edit by hand.",
        "says": "the town's paved ground as a mesh, map metres (east, north, y over the lake): position (v, 3) float32, "
                "index (t, 3) uint32, kind (v) uint8 (0 setts, 1 slabs, 2 asphalt, 3 gravel, 4 earth), trim (v) uint8 "
                "(1 an old-town lane's asphalt with a sett gutter along its edge), edge (v) uint8 (cm to the paving's "
                "edge, 255 at most); ring (p, 4) float32 east, north, y, 1 against a house (each ring closed, the paving on its left); ring_offset "
                "(r + 1) uint32",
        "spot": {"at": list(streets.SPOT), "m": SPOT_M}, "sink_m": SINK_M,
        "vertices": int(len(V)), "triangles": int(len(I)), "rings": len(rings), "area_m2": round(area, 1),
        "arrays": head}, indent=1) + "\n")
    s.meta.setdefault("layers", {})["street-mesh.bin"] = (
        "the town's paved ground as its own mesh, with its edges (street-mesh.json says how it is laid out; "
        "pipeline/island_high_places_street_mesh.py); heights.bin's ground is fitted under it, heights-seated.bin "
        "is the ground before")
    return G, {"area": area, "vertices": len(V), "triangles": len(I)}


# ---- THE FUNICULAR'S CUT (his morning review M14: "the [funicular] is still in the mountain a little bit in certain
# spots"). The Salzbergbahn's profile (pipeline/island_high_places_funicular.py, funicular.ts RAIL) is held no more than
# 0.3 m under the bare ground, and on the rock above the high trestle its rails run on the rock in a shallow cut; the
# 1 m ground there, drawn in 2 m triangles, stood over its girders and its stair in places. The ground in its corridor
# is cut to FUNI_UNDER_M under the girders' underside (railAt - 0.97: funicular.ts), its sides falling to the survey over
# FUNI_SIDE_M, and the island draws the corridor's quads at 1 m (heights.json `refine_lines`).
FUNI_UNDER_M = 0.12
FUNI_SIDE_M = 1.2
#: the corridor across the axis (metres east of the way up): the stair's west edge to the east rail's girder, and the
#: loop's tracks; plus a hand each side
FUNI_C = (-2.25, 0.95)


def _funicular_table():
    import re
    from pathlib import Path
    f = Path(__file__).resolve().parent.parent / "site/src/islands/high-places/funicular.ts"
    t = f.read_text()
    line = {k: float(v) for k, v in re.findall(r"(\w+): (-?[\d.]+)", re.search(r"export const LINE = \{([^}]*)\}", t).group(1))}
    loop = {k: float(v) for k, v in re.findall(r"(\w+): (-?[\d.]+)", re.search(r"export const LOOP = \{([^}]*)\}", t).group(1))}
    rail = np.array([float(v) for v in re.search(r"const RAIL = \[([^\]]*)\]", t).group(1).replace("\n", " ").split(",") if v.strip()])
    return line, loop, rail


def funicular_cut(s, G):
    """The ground cut under the funicular's deck (THE FUNICULAR'S CUT); returns (G, refine line [e0, n0, e1, n1, half])."""
    line, loop, rail = _funicular_table()
    b = math.radians(line["bearing"])
    UA, UR = np.array([math.sin(b), math.cos(b)]), np.array([math.cos(b), -math.sin(b)])
    step = line["plan"] / (len(rail) - 1)
    def rail_at(sv):
        return np.interp(sv / step, np.arange(len(rail)), rail)
    def loop_off(sv):
        def sm(t):
            u = np.clip(t, 0, 1)
            return u * u * (3 - 2 * u)
        inside = (sv > loop["s0"]) & (sv < loop["s1"])
        return np.where(inside, loop["half"] * np.minimum(sm((sv - loop["s0"]) / loop["turn"]), sm((loop["s1"] - sv) / loop["turn"])), 0.0)
    # every lattice point near the line
    E = s.e0 + np.arange(s.h)[:, None] * s.cell
    N = s.n0 + np.arange(s.w)[None, :] * s.cell
    r0 = int(max(0, math.floor((min(line["e"], line["e"] + UA[0] * line["plan"]) - 15 - s.e0) / s.cell)))
    r1 = int(min(s.h, math.ceil((max(line["e"], line["e"] + UA[0] * line["plan"]) + 15 - s.e0) / s.cell)))
    c0 = int(max(0, math.floor((min(line["n"], line["n"] + UA[1] * line["plan"]) - 15 - s.n0) / s.cell)))
    c1 = int(min(s.w, math.ceil((max(line["n"], line["n"] + UA[1] * line["plan"]) + 15 - s.n0) / s.cell)))
    e = np.broadcast_to(E[r0:r1], (r1 - r0, c1 - c0))
    n = np.broadcast_to(N[:, c0:c1], (r1 - r0, c1 - c0))
    de, dn = e - line["e"], n - line["n"]
    sv = de * UA[0] + dn * UA[1]
    cv = de * UR[0] + dn * UR[1]
    # (the stations' own ends left to their builders: the valley station's floor and the top station's plaza)
    on = (sv > 20) & (sv < line["plan"] - 22)
    lo_c = FUNI_C[0] - loop_off(sv)
    hi_c = FUNI_C[1] + loop_off(sv)
    out = np.maximum(lo_c - cv, cv - hi_c)          # metres outside the corridor (negative inside)
    floor = rail_at(np.clip(sv, 0, line["plan"])) - 0.97 - FUNI_UNDER_M
    t = np.clip(out / FUNI_SIDE_M, 0, 1)
    want = floor + (G[r0:r1, c0:c1] - floor) * (t * t * (3 - 2 * t))
    k = on & (out < FUNI_SIDE_M) & (G[r0:r1, c0:c1] > want)
    sub = G[r0:r1, c0:c1]
    cut = np.where(k, sub - want, 0)
    sub[k] = want[k]
    s.log(f"funicular: the ground cut under its deck on {int(k.sum())} lattice points (deepest {cut.max():.2f} m, "
          f"{int((cut > 0.3).sum())} more than 0.3 m)")
    a = np.array([line["e"], line["n"]]) + UA * 15
    z = np.array([line["e"], line["n"]]) + UA * (line["plan"] - 15)
    return G, [round(float(a[0]), 2), round(float(a[1]), 2), round(float(z[0]), 2), round(float(z[1]), 2), 6.0]
