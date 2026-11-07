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
import shapely.ops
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
#: a hole in the paving smaller than this, with no house, lake or stair in it, is paved over
HOLE_M2 = 80.0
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


#: THE MATERIALS, ONE A STREET (his review of the branch, H7-H9: "everywhere that the roads join ... inconsistent
#: patterns", "make the roads feel cohesive and maybe hopefully model them after the actual roads"). OSM's `surface` is
#: tagged way by way, so a street changed from asphalt to setts and back at its ways' joints (Wolfengasse is both), and
#: a footway's fine gravel or bare earth met the lane it left in a patch of grey grain. Each named street is paved in
#: one material, the one most of its length is tagged with; a square in setts; and in the town a path or footway of
#: gravel, earth or no tag (within EARTH_TOWN_M of a house) is paved as the street it leaves from. False: each way its
#: own tag, as before.
COHESIVE = True
EARTH_TOWN_M = 20.0
#: the ground paints no street within this of a way the mesh decided (built, cut back, or left out as a dead end), nor
#: any paved forecourt: the mesh is the street (cut.ts reads unpaint.png)
UNPAINT_M = 1.5
#: a stair's ground between and beside its flights paved (tried: where a stair's flights stop the ground stands off its
#: profile, and the paving there sat in a walled pit, H10's view; False: the ground's own, unpainted)
STAIR_GAPS = False
#: a joint between two pavings is drawn as a band of setts this wide on the asphalt's side (street-mesh.ts reads `joint`)
JOINT_M = 0.35
#: THE VERGE (his review of the branch, H3 and H8b: walls along a footpath across a lawn read as "a bigger stone
#: pattern"): where the ground beside a street rises no more than VERGE_MAX_M within VERGE_M of its edge, the bank is
#: eased down to the street's edge, so a kerb, not a retaining wall, stands there
VERGE_M = 1.6
VERGE_MAX_M = 0.6
#: THE FALLING VERGE (F5, the proxy's walk of November 7: "under the sett band where the lawn drops below a road, a bare
#: pale-grey strip with a stepped lower edge"). Two cases. A lawn under a street's edge by FALL_MIN_M to FALL_MAX_M
#: (carried back to the edge along the bank's slope), away from a house's apron (FALL_HOUSE_M), is brought up to a kerb
#: FALL_KERB_M under the edge and falls from it as a grass bank at FALL_SLOPE (rise over run) back to the lawn: a kerb,
#: not a band of concrete. Deeper (a yard or an apron under the street), the stone that holds the street stands to the
#: ground at its foot (the band below), and the ground under the street's edge is set to that foot too, so the wall's
#: foot runs straight: the 1 m ground's triangles from under the street down to the yard met its face at heights that
#: changed with where the edge crossed each cell, the stepped lower edge. Only filled, never cut; never under a house.
#: False: as before.
FALL_VERGE = True
#: THE JOINTS SQUARED OFF (F6, the proxy's walk of November 7: "at H8a the asphalt enters the Marktplatz in two
#: right-angle notches"): a tooth of one paving into another (what an opening of TOOTH_R_M takes off it), under
#: TOOTH_M2 and bordered more by the other paving than by its own, goes to the other; the joint then runs across the
#: street, not round the square's corners. 0: as before.
TOOTH_R_M = 1.6
TOOTH_M2 = 25.0
#: (and setts yield to the road they meet: where an asphalt way's centre line lies outside a square's area or a setts
#: lane's width, the way's own width is asphalt, so the joint runs along the road's edge and across a lane where it
#: enters, not round a square's jogs or a lane's flat end 1.5 m into the road; F6's notches at the Marktplatz were a
#: setts lane's end in the road beside the square. False: the higher rank wins wherever two overlap, as before)
SQUARE_YIELDS = True
FALL_MIN_M = 0.14
FALL_MAX_M = 0.5
FALL_HOUSE_M = 2.5
FALL_KERB_M = 0.12
FALL_SLOPE = 0.6
FALL_OUT_M = 2.2


def _stair_runs(s):
    """The flights lane-stairs builds (stairs.json, written before this pass), per OSM id: their footprint (map metres)."""
    f = s.d / "stairs.json"
    if not f.exists():
        return {}
    out = {}
    for sd in json.loads(f.read_text()).get("stairs", []):
        fps = []
        for run in sd["runs"]:
            ln = np.asarray(run["line"], np.float64)[:, :2]
            if len(ln) >= 2:
                fps.append(LineString(ln).buffer(max(run["half"], 0.6) + 0.15, cap_style="square"))
        if fps:
            out[sd["osm"]] = shapely.union_all(fps)
    return out


#: the ways cut back where they lead into a tunnel or gallery that is not drawn
DEAD_CLASSES = ("footway", "path", "cycleway", "pedestrian", "steps")


def _dead_ends(s, ways, cands):
    """Ways whose end runs into a tunnel or gallery that is not drawn and meets no other built way there: way index ->
    the line kept (to its last junction), or None (no junction at all: left out)."""
    # (the ways left undrawn as leading only into a gallery, streets.py THE WAYS TO A GALLERY, are not tunnels: a way
    # whose end met one of them meets the lane it led from)
    tun = [LineString(_map(s, wy["p"])) for wy in ways if not wy["drawn"] and not wy.get("gallery") and len(wy["p"]) >= 2]
    if not tun:
        return {}
    tun = shapely.union_all(tun).buffer(2.0)
    lines = {c["i"]: LineString(c["xy"]) for c in cands if not c["wy"]["area"]}
    # (only a footway or path: a road into a tunnel goes to its portal, the B166 into the Hallstatt tunnel)
    walk = {c["i"] for c in cands if c["wy"]["cls"] in DEAD_CLASSES}
    geo = {c["i"]: (shapely.make_valid(Polygon(c["xy"])) if c["wy"]["area"] else lines[c["i"]].buffer(c["wy"]["lw"] / 2 + 0.3))
           for c in cands}
    tree_ids = list(geo)
    tree = STRtree([geo[k] for k in tree_ids])
    out = {}
    for i, L in lines.items():
        if i not in walk:
            continue
        ends = []
        for t_ in (0.0, L.length):
            p = L.interpolate(t_)
            if not tun.contains(p):
                continue
            hits = [tree_ids[k] for k in tree.query(p.buffer(1.5), predicate="intersects") if tree_ids[k] != i]
            if not hits:
                ends.append(t_)
        if not ends:
            continue
        others = shapely.union_all([geo[tree_ids[k]] for k in tree.query(L, predicate="intersects") if tree_ids[k] != i])
        inter = L.intersection(others) if not others.is_empty else None
        if inter is None or inter.is_empty:
            out[i] = None
            continue
        ds = [L.project(Point(q)) for q in shapely.get_coordinates(inter)]
        a, b = 0.0, L.length
        if 0.0 in ends:
            a = min(ds)
        if L.length in ends:
            b = max(ds)
        out[i] = shapely.ops.substring(L, a, b) if b - a > 1.0 else None
    return out


#: THE SETTS IN ROWS (bake): each vertex's place along its edge and its joint, for the rows of setts; the period
SETT_ROWS = True
ALONG_P = 12.8
#: a triangle counts for a frame when a corner is within this of its line (the gutter is 0.34 m, the band 0.35 m)
ALONG_NEAR_M = 0.6


def _along_frame(lines):
    """Segments of polylines with each one's start's distance along its own line, and a tree of them."""
    A, B, C0 = [], [], []
    for c in lines:
        c = np.asarray(c, np.float64)[:, :2]
        if len(c) < 2:
            continue
        cum = np.concatenate([[0.0], np.cumsum(np.hypot(*np.diff(c, axis=0).T))])
        A.append(c[:-1]); B.append(c[1:]); C0.append(cum[:-1])
    if not A:
        return None
    A, B, C0 = np.concatenate(A), np.concatenate(B), np.concatenate(C0)
    return A, B, C0, STRtree(shapely.linestrings(np.stack([A, B], 1)))


def _along_on(fr, P, k, clamp):
    A, B, C0, _ = fr
    d = B[k] - A[k]
    L = np.maximum(np.hypot(d[:, 0], d[:, 1]), 1e-9)
    t = ((P - A[k]) * d).sum(1) / (L * L)
    if clamp:
        t = np.clip(t, 0, 1)
    return C0[k] + t * L


def _sett_rows(V, Y, kind, trim, edge, joint, I, rings, jlines, log):
    """THE SETTS IN ROWS: (V, Y, kind, trim, edge, joint, I) with the corners some triangles need of their own appended,
    and per vertex its place along its edge and along its joint (uint16, 0..2 * ALONG_P)."""
    P = ALONG_P
    out = {}
    need_any = np.zeros(len(I), bool)
    for name, lines, dist_cm, ok_v in (("e", rings, edge, trim > 0), ("j", jlines, joint, kind == 2)):
        fr = _along_frame(lines)
        if fr is None:
            out[name] = (np.zeros(len(V)), np.zeros((len(I), 3)), np.zeros(len(I), bool))
            continue
        k = fr[3].query_nearest(shapely.points(V), all_matches=False)[1]
        va = _along_on(fr, V, k, True) % P
        rel = (dist_cm[I].min(1) < ALONG_NEAR_M * 100) & ok_v[I].any(1)
        ca = np.zeros((len(I), 3))
        need = np.zeros(len(I), bool)
        if rel.any():
            T = I[rel]
            kc = fr[3].query_nearest(shapely.points(V[T].mean(1)), all_matches=False)[1]
            c = np.stack([_along_on(fr, V[T[:, j]], kc, False) for j in range(3)], 1) % P
            c = c[:, :1] + ((c - c[:, :1] + P / 2) % P - P / 2)
            c = np.where(c.min(1, keepdims=True) < 0, c + P, c)
            ca[rel] = c
            need[rel] = (np.abs(c - va[T]) > 0.02).any(1)
        out[name] = (va, ca, need)
        need_any |= need
    va_e, ca_e, ne = out["e"]
    va_j, ca_j, nj = out["j"]
    a_e, a_j = va_e.copy(), va_j.copy()
    idx = np.nonzero(need_any)[0]
    if len(idx):
        corners = I[idx].reshape(-1)
        base = len(V)
        V = np.concatenate([V, V[corners]])
        Y = np.concatenate([Y, Y[corners]])
        kind = np.concatenate([kind, kind[corners]])
        trim = np.concatenate([trim, trim[corners]])
        edge = np.concatenate([edge, edge[corners]])
        joint = np.concatenate([joint, joint[corners]])
        a_e = np.concatenate([a_e, np.where(ne[idx][:, None], ca_e[idx], va_e[I[idx]]).reshape(-1)])
        a_j = np.concatenate([a_j, np.where(nj[idx][:, None], ca_j[idx], va_j[I[idx]]).reshape(-1)])
        I = I.copy()
        I[idx] = (base + np.arange(len(corners))).reshape(-1, 3).astype(np.uint32)
    log(f"street mesh: the setts in rows: {int(ne.sum())} triangles by a gutter and {int(nj.sum())} by a joint read on "
        f"their own segment ({len(idx) * 3} corners of their own)")
    q = lambda a: np.clip(np.round(a / (2 * P) * 65535), 0, 65535).astype(np.uint16)
    return V, Y, kind, trim, edge, joint, I, q(a_e), q(a_j)


def _cohesive(s, cands, d_house):
    """One paving a street (THE MATERIALS, ONE A STREET): the material code for each candidate."""
    tagged = {}
    for c in cands:
        wy = c["wy"]
        nm = wy["tags"].get("name")
        if not nm or wy["area"] or wy["cls"] == "steps":
            continue
        sf = streets.SURFACE.get(wy["tags"].get("surface", ""))
        L = LineString(c["xy"]).length
        tagged.setdefault(nm, {}).setdefault(sf or c["code"], [0.0, 0.0])[0 if sf else 1] += L
    named = {}
    for nm, by in tagged.items():
        # (the code most of its tagged length has; untagged length counts only where nothing is tagged)
        best = max(by.items(), key=lambda kv: (kv[1][0], kv[1][1]))
        named[nm] = best[0]
    codes = []
    loose = []
    for k, c in enumerate(cands):
        wy = c["wy"]
        nm = wy["tags"].get("name")
        code = c["code"]
        if wy["area"]:
            code = streets.SETTS
        elif nm in named and wy["cls"] != "steps":
            code = named[nm]
        if code in (streets.GRAVEL, streets.EARTH) or (not wy["tags"].get("surface") and not nm and wy["cls"] in ("footway", "path", "track", "cycleway")):
            loose.append(k)
        codes.append(code)
    # (a loose path paved as the street it leaves from: the highest-ranked built way touching either of its ends, followed
    # along a chain of paths; else asphalt)
    geo = [shapely.make_valid(Polygon(c["xy"])) if c["wy"]["area"] else LineString(c["xy"]).buffer(c["wy"]["lw"] / 2 + 0.5) for c in cands]
    tree = STRtree(geo)
    fixed = set(range(len(cands))) - set(loose)
    for _ in range(4):
        for k in loose:
            if k in fixed:
                continue
            L = LineString(cands[k]["xy"])
            best = None
            for t_ in (0.0, L.length):
                for j in tree.query(L.interpolate(t_).buffer(1.0), predicate="intersects"):
                    if j == k or j not in fixed or cands[j]["stair"]:
                        continue
                    if best is None or cands[j]["rank"] > cands[best]["rank"]:
                        best = j
            if best is not None:
                codes[k] = codes[best]
                fixed.add(k)
    for k in loose:
        if k not in fixed:
            codes[k] = streets.ASPHALT
    return codes


def bake(s, st, ground):
    """The paved ground as a mesh, and the ground fitted under it. `s` the fabric bake's shape, `st` streets.grade's
    dict, `ground` the seated heights (h x w, metres). Returns (fitted ground, stats)."""
    ways, info, d_house = st["ways"], st["info"], st["d_house"]
    street = st["street"]
    log = s.log
    # ---- the streets that are built: levelled ramps and squares in the town, and a stair's ground between its flights
    # (never its flights: lane-stairs.ts builds those; never a bridge, a tunnel, a raised way, the summit's own, or a
    # path of bare earth out among the meadows: those keep the ground's)
    import os
    why = {} if os.environ.get("STREET_MESH_WAYS") else None
    def say(i, r):
        if why is not None:
            why[i] = r
    runs_fp = _stair_runs(s)
    cands, pre_cut = [], []
    # (a way left undrawn as leading only into a gallery, streets.py THE WAYS TO A GALLERY: the ground paints none of it
    # either, roads.png being every OSM way's)
    gallery_up = [LineString(_map(s, wy["p"])).buffer(max(wy["lw"], 1.2) / 2 + UNPAINT_M) for wy in ways
                  if wy.get("gallery") and len(wy["p"]) >= 2]
    for i, wy in enumerate(ways):
        inf = info.get(i)
        if not wy["drawn"] or wy["held"] or inf is None:
            say(i, "not drawn" if not wy["drawn"] else "held" if wy["held"] else "no cells")
            continue
        xy = _map(s, wy["p"])
        code = streets._code(s, wy, d_house)
        stair_way = inf["kind"] == "stair"
        if not stair_way and not wy["area"] and not inf.get("in_town", True):
            say(i, "out of town")
            continue
        near_house = float(np.median(_bilinear(d_house, s, xy[:, 0], xy[:, 1]))) * s.cell < EARTH_TOWN_M
        if (code == streets.EARTH and not (COHESIVE and near_house)) or float(np.median(_bilinear(ground, s, xy[:, 0], xy[:, 1]))) > TOP_Y:
            say(i, "earth" if code == streets.EARTH else "summit")
            if stair_way and len(xy) >= 2:
                pre_cut.append(LineString(xy).buffer(max(wy["lw"], 1.2) / 2, cap_style="flat"))
            continue
        if len(xy) < 2 and not wy["area"]:
            continue
        cands.append(dict(i=i, wy=wy, xy=xy, code=code, stair=stair_way, rank=streets.RANK[wy["cls"]] + (10 if wy["area"] else 0)))
    # (his review of the branch, H10: a way whose end runs into a tunnel or a gallery that is not drawn led nowhere, a
    # strip of paving ending in the grass: cut back to its last junction with a street that is built)
    dead = _dead_ends(s, ways, cands)
    codes_c = _cohesive(s, cands, d_house) if COHESIVE else [c["code"] for c in cands]
    geoms, ranks, codes, trims, cut_out = [], [], [], [], list(pre_cut)
    lines_ = []
    unpaint = []
    for c, code in zip(cands, codes_c):
        wy, xy, i = c["wy"], c["xy"], c["i"]
        if not wy["area"]:
            unpaint.append(LineString(xy).buffer(wy["lw"] / 2 + UNPAINT_M, cap_style="round"))
        if i in dead and dead[i] is None:
            say(i, "dead end, left out")
            continue
        if wy["area"]:
            g = shapely.make_valid(Polygon(xy))
        else:
            line = dead.get(i) or LineString(xy)
            g = line.buffer(wy["lw"] / 2, cap_style="flat", join_style="round", quad_segs=4)
        if c["stair"]:
            # (its flights are lane-stairs.ts's treads: the paving takes the ground between and beside them)
            fp = runs_fp.get(wy.get("id"))
            if fp is None or not STAIR_GAPS:
                cut_out.append(g)
                say(i, "stair")
                continue
            cut_out.append(fp)
            g = g.difference(fp.buffer(0.02))
            # (a stair's landings are grey setts in rows, the Commons photographs of the old town's stairs)
            code = streets.ASPHALT if wy["tags"].get("surface") in ("asphalt", "paved") else streets.SETTS
        if g.is_empty:
            continue
        say(i, f"mesh code {code} ({info[i]['kind']}){' trimmed' if i in dead else ''}")
        mid = wy["p"][len(wy["p"]) // 2]
        geoms.append(g)
        lines_.append(None if wy["area"] else ((dead.get(i) or LineString(xy)), wy["lw"], c["stair"]))
        ranks.append(c["rank"] - (20 if c["stair"] else 0))
        codes.append(streets.SETTS if wy["area"] else code)
        trims.append(1 if (code == streets.ASPHALT and streets._old_town(s, *mid)) else 0)
    for pl, _ in st.get("drives", []):
        xy = _map(s, pl)
        if len(xy) >= 2 and np.hypot(*(xy[-1] - xy[0])) > 0.5:
            geoms.append(LineString(xy).buffer(streets.DRIVE_W / 2, cap_style="flat"))
            lines_.append(None)
            ranks.append(-1)
            codes.append(streets.ASPHALT)
            trims.append(0)
    # (SQUARE_YIELDS: each square's area less the width of every way whose line runs outside it beside it)
    if SQUARE_YIELDS:
        ltree = STRtree(geoms)
        yielded = 0
        for j, g in enumerate(geoms):
            if codes[j] != streets.SETTS or g.is_empty:
                continue
            cut_ = []
            for q in ltree.query(g, predicate="intersects"):
                if q == j or lines_[q] is None or lines_[q][2] or codes[q] == codes[j]:
                    continue
                ln, lw, _ = lines_[q]
                out_ = ln.difference(g)
                if out_.is_empty:
                    continue
                cut_.append(out_.buffer(lw / 2, cap_style="flat", join_style="round", quad_segs=4))
            if cut_:
                g2 = shapely.make_valid(g.difference(shapely.union_all(cut_)))
                if not g2.is_empty and abs(g2.area - g.area) > 0.05:
                    geoms[j] = g2
                    yielded += 1
        log(f"street mesh: {yielded} squares and setts lanes yield to the roads beside them")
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
    # (a hole in the paving under HOLE_M2 that no house, lake, stair or spot makes is paved over: a fork's sliver of
    # lawn between two ways' buffers read as a green lozenge in the road, his H1 and H2 views)
    cuts = [c for c in (houses, water, shapely.union_all(cut_out) if cut_out else None, spot) if c is not None and not c.is_empty]
    allcut = shapely.union_all(cuts) if cuts else shapely.Polygon()
    filled = 0
    out_ = []
    for pg in _polys(paved):
        keep_h = []
        for h_ in pg.interiors:
            hp_ = Polygon(h_)
            if hp_.area < HOLE_M2 and not hp_.intersects(allcut):
                filled += 1
            else:
                keep_h.append(h_)
        out_.append(Polygon(pg.exterior, keep_h))
    paved = shapely.union_all(out_) if out_ else paved
    log(f"street mesh: {filled} small holes in the paving paved over")
    for cut in cuts:
        paved = paved.difference(cut)
    # (no slivers; the edge drawn to SIMPLIFY_M; no crumbs)
    paved = paved.buffer(-SLIVER_M / 2, join_style="mitre").buffer(SLIVER_M / 2, join_style="mitre").intersection(paved)
    paved = shapely.make_valid(paved.simplify(SIMPLIFY_M))
    # (each piece's outline counter-clockwise and its holes clockwise: the paving lies left of every ring's way round,
    # so the island finds the outside of each edge without asking)
    # (no pad of paving on its own: a piece under PAD_M2 left off, a drive or a fill cut off from its street when the
    # street moved off a house; the proxy's walk of Nov 7, "raised cobbled pads on the lawn")
    # (a piece between two of a stair's flights is the stair's own landing: kept whatever its size)
    flights = shapely.union_all(cut_out).buffer(0.6) if cut_out else None
    parts = [shapely.orient_polygons(p) for p in _polys(paved) if p.area >= PAD_M2 or (STAIR_GAPS and flights is not None and p.intersects(flights) and p.area >= 1.0)]
    paved = shapely.union_all(parts)
    area = paved.area
    if why is not None:
        rows = []
        for i, wy in enumerate(ways):
            xy = _map(s, wy["p"]) if len(wy["p"]) else np.zeros((0, 2))
            rows.append({"i": i, "id": wy.get("id"), "cls": wy["cls"], "name": wy["tags"].get("name"),
                         "surface": wy["tags"].get("surface"), "area": wy["area"], "lw": wy["lw"],
                         "kind": (info.get(i) or {}).get("kind"), "why": why.get(i, "?"),
                         "xy": np.round(xy, 1).tolist()})
        json.dump(rows, open(os.environ["STREET_MESH_WAYS"], "w"))
    if os.environ.get("STREET_MESH_DEBUG"):
        import pickle
        pickle.dump({"raw": raw, "core_ok": core_ok, "paved": paved, "houses": houses, "fill": fill, "keep": keep},
                    open(os.environ["STREET_MESH_DEBUG"], "wb"))
    log(f"street mesh: {len(geoms)} streets, squares and drives; {area:.0f} m2 paved ({fill.difference(raw).area:.0f} m2 of it filled to "
        f"the walls), {len(parts)} pieces")
    # ---- each paving's ground (THE MATERIALS, ONE A STREET): the paving split into one region per kind, a street's
    # ground its own where it is the highest street over it, the fill to the walls the region it shares most edge with;
    # each region triangulated on its own, so no triangle blends two pavings and their joint is a line
    kind_g = [KIND.get(int(c), 2) for c in codes]
    gtree = STRtree(geoms)
    order = sorted(range(len(geoms)), key=lambda j: -ranks[j])
    pos_ = {j: r for r, j in enumerate(order)}
    reg = {}
    for j in order:
        hi = [k for k in gtree.query(geoms[j], predicate="intersects") if pos_[k] < pos_[j]]
        g = geoms[j].difference(shapely.union_all([geoms[k] for k in hi])) if hi else geoms[j]
        reg.setdefault(kind_g[j], []).append(g)
    reg = {k: shapely.union_all(v).intersection(paved) for k, v in reg.items()}
    rest = paved.difference(shapely.union_all(list(reg.values())))
    add = {k: [] for k in reg}
    for lp in _polys(rest):
        if lp.area < 1e-4:
            continue
        sh = {k: lp.buffer(0.05).intersection(r).area for k, r in reg.items()}
        k = max(sh, key=sh.get) if max(sh.values()) > 0 else kind_g[int(np.atleast_1d(gtree.query_nearest(lp.representative_point()))[0])]
        add[k].append(lp)
    reg = {k: shapely.make_valid(shapely.union_all([r, *add[k]])) for k, r in reg.items()}
    # (a crumb of one paving inside another, under 3 m2, joins the paving round it)
    for k in list(reg):
        for pc in _polys(reg[k]):
            if pc.area >= 3.0:
                continue
            sh = {k2: pc.buffer(0.05).intersection(r).area for k2, r in reg.items() if k2 != k}
            if sh and max(sh.values()) > 0:
                k2 = max(sh, key=sh.get)
                reg[k] = reg[k].difference(pc)
                reg[k2] = shapely.union_all([reg[k2], pc])
    reg = {k: r for k, r in reg.items() if not r.is_empty}
    teeth = 0
    if TOOTH_R_M > 0 and len(reg) > 1:
        for k in list(reg):
            body = reg[k].buffer(-TOOTH_R_M, join_style="mitre").buffer(TOOTH_R_M, join_style="mitre").intersection(reg[k])
            for pc in _polys(reg[k].difference(body)):
                if pc.area < 0.05 or pc.area > TOOTH_M2:
                    continue
                ring_ = pc.boundary.buffer(0.08)
                own = ring_.intersection(body).area
                sh = {k2: ring_.intersection(r).area for k2, r in reg.items() if k2 != k}
                if not sh:
                    continue
                k2 = max(sh, key=sh.get)
                if sh[k2] > own and sh[k2] > 0:
                    reg[k] = reg[k].difference(pc)
                    reg[k2] = shapely.union_all([reg[k2], pc])
                    teeth += 1
        reg = {k: shapely.make_valid(r) for k, r in reg.items() if not r.is_empty}
    log(f"street mesh: {teeth} teeth of one paving into another given to the other")
    log("street mesh: pavings " + ", ".join(f"{['setts', 'slabs', 'asphalt', 'gravel', 'earth'][k]} {r.area:.0f} m2" for k, r in sorted(reg.items())))
    # ---- the surface: each paving cut by the 1 m lattice, each cell's piece triangulated
    tris, tri_k = [], []
    lat_inside = []
    x0, y0, x1, y1 = paved.bounds
    shapely.prepare(paved)
    ts = int(TILE_M)
    rtree = {k: STRtree(_polys(r)) for k, r in reg.items()}
    rparts = {k: _polys(r) for k, r in reg.items()}
    for te in np.arange(math.floor((x0 - s.e0) / TILE_M) * TILE_M + s.e0, x1, TILE_M):
        for tn in np.arange(math.floor((y0 - s.n0) / TILE_M) * TILE_M + s.n0, y1, TILE_M):
            tb = shapely.box(te, tn, te + TILE_M, tn + TILE_M)
            ee, nn = np.meshgrid(te + np.arange(ts), tn + np.arange(ts), indexing="ij")
            ee, nn = ee.ravel(), nn.ravel()
            cells = None
            any_hit = False
            for kk, tr in rtree.items():
                hit = tr.query(tb, predicate="intersects")
                if not len(hit):
                    continue
                piece = shapely.union_all([rparts[kk][q] for q in hit]).intersection(tb)
                if piece.is_empty:
                    continue
                any_hit = True
                shapely.prepare(piece)
                if cells is None:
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
                    tri_k += [np.full(len(fe), kk), np.full(len(fe), kk)]
                if part.any():
                    pcs = shapely.intersection(cells[part], piece)
                    for g in shapely.get_parts(shapely.constrained_delaunay_triangles(pcs)):
                        for t in shapely.get_parts(g):
                            if t.geom_type != "Polygon" or t.area < 1e-5:
                                continue
                            c = np.asarray(t.exterior.coords)[:3]
                            tris.append(c[None])
                            tri_k.append(np.array([kk]))
            if not any_hit:
                continue
            # the lattice points under the street (for the fitting below)
            le, ln = np.meshgrid(te + np.arange(ts + 1), tn + np.arange(ts + 1), indexing="ij")
            le, ln = le.ravel(), ln.ravel()
            # (against the whole paving, not this tile's piece of it: a point on the tile's edge lies on the piece's edge,
            # and every 32nd row of the lattice was left standing through the street)
            k = shapely.contains_xy(paved, le, ln)
            lat_inside.append(np.stack([le[k], ln[k]], -1))
    T = np.concatenate(tris, 0)                       # (t, 3, 2) map metres
    TK = np.concatenate(tri_k, 0).astype(np.int64)
    # (a triangle whose corners all lie on an edge or a joint, across a narrow lane's cell, read its gutter or joint
    # band as wholly setts, a row of teeth along the lane: such triangles are split at their middle, up to four times, so the
    # bands' distance is read where it is; his H8b view)
    def _segtree(lines):
        sg = []
        for ln_ in lines:
            c = np.asarray(ln_.coords)
            sg += [LineString(c[j:j + 2]) for j in range(len(c) - 1)]
        return STRtree(sg) if sg else None
    btree = _segtree([r for pg in parts for r in [pg.exterior, *pg.interiors]])
    jl0 = [shapely.boundary(r) for r in reg.values()]
    jgeom = shapely.union_all(jl0).difference(paved.boundary.buffer(0.05)) if len(jl0) > 1 else shapely.LineString()
    jtree = _segtree([g for g in shapely.get_parts(jgeom) if g.geom_type == "LineString"]) if not jgeom.is_empty else None
    def _dist(tr, P):
        return tr.query_nearest(shapely.points(P), return_distance=True, all_matches=False)[1] if tr is not None else np.full(len(P), 9.0)
    split = 0
    for _ in range(4):
        C = T.mean(1)
        bad = np.zeros(len(T), bool)
        for tr in (btree, jtree):
            if tr is None:
                continue
            dv = _dist(tr, T.reshape(-1, 2)).reshape(-1, 3)
            dc = _dist(tr, C)
            bad |= (np.abs(dc - dv.mean(1)) > 0.05) & (np.minimum(dc, dv.mean(1)) < 0.7)
        if not bad.any():
            break
        Tb, Cb = T[bad], C[bad]
        new = np.concatenate([np.stack([Tb[:, 0], Tb[:, 1], Cb], 1), np.stack([Tb[:, 1], Tb[:, 2], Cb], 1), np.stack([Tb[:, 2], Tb[:, 0], Cb], 1)])
        T = np.concatenate([T[~bad], new])
        TK = np.concatenate([TK[~bad], np.tile(TK[bad], 3)])
        split += int(bad.sum())
    log(f"street mesh: {split} triangles split where the bands' distance needed it")
    # (a vertex is shared only within its own paving: at a joint each side has its own)
    key = np.concatenate([np.round(T.reshape(-1, 2) * 1024).astype(np.int64), np.repeat(TK, 3)[:, None]], -1)
    uniq, inv = np.unique(key, axis=0, return_inverse=True)
    inv = inv.reshape(-1)
    V = uniq[:, :2].astype(np.float64) / 1024
    kind = uniq[:, 2].astype(np.uint8)
    I = inv.reshape(-1, 3).astype(np.uint32)
    # (no degenerate triangles left by the merge)
    ok = (I[:, 0] != I[:, 1]) & (I[:, 1] != I[:, 2]) & (I[:, 0] != I[:, 2])
    I = I[ok]
    Y = hz(V[:, 0], V[:, 1])
    pts = shapely.points(V)
    # ---- each vertex's trim (an old-town lane's asphalt with its gutter): the highest street over it, else the nearest
    pi, gi = gtree.query(pts, predicate="intersects")
    rank = np.array(ranks)
    best = np.full(len(V), -1)
    order_ = np.argsort(rank[gi], kind="stable")
    for a_, b_ in zip(pi[order_], gi[order_]):
        best[a_] = b_
    miss = best < 0
    if miss.any():
        best[miss] = gtree.query_nearest(pts[miss], all_matches=False)[1]
    trim = np.array(trims, np.uint8)[best]
    # ---- each vertex's distance to a joint between two pavings (street-mesh.ts: a band of setts on the asphalt's side)
    jl = [shapely.boundary(r) for r in reg.values()]
    joints = shapely.union_all(jl).difference(paved.boundary.buffer(0.05)) if len(jl) > 1 else shapely.LineString()
    if not joints.is_empty:
        jsegs = []
        for ln_ in shapely.get_parts(joints):
            if ln_.geom_type != "LineString":
                continue
            c = np.asarray(ln_.coords)
            jsegs += [LineString(c[j:j + 2]) for j in range(len(c) - 1)]
        _, jd = STRtree(jsegs).query_nearest(pts, return_distance=True, all_matches=False)
        joint = np.clip(np.round(jd * 100), 0, 255).astype(np.uint8)
        log(f"street mesh: {joints.length:.0f} m of joints between pavings")
    else:
        joint = np.full(len(V), 255, np.uint8)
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
    # ---- THE SETTS IN ROWS (the orchestrator's pick for Jack, Nov 7: the gutters' and the joints' setts as Hallstatt's
    # small square setts laid in rows along the edge, not the squares' irregular stones): each vertex's place along its
    # nearest edge and along its nearest joint, metres modulo ALONG_P (street-mesh.ts lays rows of setts on (along, edge)
    # and on (along, joint)). A triangle by a gutter or a joint band whose corners' places disagree (at a bend, where a
    # ring closes, where the period wraps) gets corners of its own, read on the one segment nearest its middle, so no
    # row of setts is torn across a triangle.
    if SETT_ROWS:
        V, Y, kind, trim, edge, joint, I, a_e, a_j = _sett_rows(
            V, Y, kind, trim, edge, joint, I, rings, [np.asarray(g.coords) for g in shapely.get_parts(joints)
                                                    if g.geom_type == "LineString"] if not joints.is_empty else [], log)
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
    # (THE FALLING VERGE: the lawn under a street's edge by up to FALL_MAX_M brought up to a kerb and a grass bank)
    fverged = 0
    fvset = np.zeros_like(inside)
    if FALL_VERGE:
        fall = np.where(inside | (s.built > 0), 0.0, Hs - G)
        ok = (s.built == 0) & (G >= 0.05) & (d_house * s.cell > FALL_HOUSE_M)
        # (the lattice points beside the street: their fall, carried back to the edge along the bank's own slope, decides
        # whether the street stands over a lawn (a kerb and a bank) or over a drop (the stone that holds it))
        ring1 = (cv2.dilate(inside.astype(np.uint8), np.ones((3, 3), np.uint8)) > 0) & ~inside & ok
        rr, cc = np.nonzero(ring1)
        dd = np.zeros(0)
        if len(rr):
            _, dd = stree.query_nearest(shapely.points(np.stack([s.e0 + rr * s.cell, s.n0 + cc * s.cell], -1)), return_distance=True, all_matches=False)
        f1 = fall[rr, cc]
        q1 = (f1 > FALL_MIN_M) & (f1 - FALL_SLOPE * np.maximum(dd - 0.05, 0) <= FALL_MAX_M)
        qual = np.zeros_like(inside)
        qual[rr[q1], cc[q1]] = True
        # (and the next points out, beside a point that qualified, so the bank runs on to meet the lawn)
        reach = (cv2.dilate(qual.astype(np.uint8), np.ones((3, 3), np.uint8)) > 0) & ~inside & ok & ~ring1
        rr2, cc2 = np.nonzero(reach)
        if len(rr2):
            _, dd2 = stree.query_nearest(shapely.points(np.stack([s.e0 + rr2 * s.cell, s.n0 + cc2 * s.cell], -1)), return_distance=True, all_matches=False)
        else:
            dd2 = np.zeros(0)
        R_ = np.concatenate([rr[q1], rr2]); C_ = np.concatenate([cc[q1], cc2]); D_ = np.concatenate([dd[q1], dd2])
        if len(R_):
            new = Hs[R_, C_] - FALL_KERB_M - FALL_SLOPE * np.maximum(D_ - 0.05, 0)
            k = (D_ < FALL_OUT_M) & (new > G[R_, C_])
            G[R_[k], C_[k]] = new[k]
            fvset[R_[k], C_[k]] = True
            fverged = int(k.sum())
    log(f"street mesh: the lawn under a street's edge brought up to a kerb and a grass bank on {fverged} lattice points")
    # (the bank at the foot of the stone that holds a street: the lattice points within FOOT_M past an edge whose
    # ground falls away are set to the lowest ground within two cells, so the bank meets the wall's face at its own
    # level and not in 1 m triangles climbing it, the proxy's sawtooth of Nov 7; never under a house or in the lake)
    R, C = np.nonzero(~inside)
    pad = 2
    lo_win = -cv2.dilate(-G.astype(np.float32), np.ones((2 * pad + 1, 2 * pad + 1), np.uint8)).astype(np.float64)
    band = np.zeros_like(inside)
    near_edge = cv2.dilate(inside.astype(np.uint8), np.ones((3, 3), np.uint8)) > 0
    rr, cc = np.nonzero(near_edge & ~inside & (s.built == 0) & (G >= 0.05) & ~fvset)
    if len(rr):
        _, dd = stree.query_nearest(shapely.points(np.stack([s.e0 + rr * s.cell, s.n0 + cc * s.cell], -1)), return_distance=True, all_matches=False)
        ys = Hs[rr, cc]
        fall = (ys - lo_win[rr, cc] > FOOT_DROP_M) & (dd < FOOT_M) & (G[rr, cc] < ys + 0.05)
        new = np.maximum(lo_win[rr, cc], ys - FOOT_MAX_M)
        k = fall & (new < G[rr, cc])
        G[rr[k], cc[k]] = new[k]
        band[rr[k], cc[k]] = True
        # (THE FALLING VERGE's second case: the ground under the street's edge beside the band set to the band's level,
        # so the drawn ground meets the stone's face in a straight line at its foot)
        if FALL_VERGE and k.any():
            lvl = np.full(G.shape, np.inf, np.float32)
            lvl[rr[k], cc[k]] = new[k]
            lvl = -cv2.dilate(-lvl, np.ones((3, 3), np.uint8))
            under = inside & np.isfinite(lvl) & (lvl < G)
            G[under] = lvl[under]
            log(f"street mesh: the ground under a street's edge set to its wall's foot on {int(under.sum())} lattice points")
    # (THE VERGE: a bank rising no more than VERGE_MAX_M by the edge eased down to it, so the street's side there is a
    # kerb in the grass, not a low retaining wall with its coping; never under a house or at its wall)
    verged = 0
    if VERGE_M > 0:
        rise = np.where(inside | (s.built > 0), 0.0, G - Hs).astype(np.float32)
        rmax = cv2.dilate(rise, np.ones((5, 5), np.uint8))
        ring2 = (cv2.dilate(inside.astype(np.uint8), np.ones((5, 5), np.uint8)) > 0) & ~inside
        rr, cc = np.nonzero(ring2 & (s.built == 0) & (G >= 0.05) & (d_house * s.cell > 1.0) & (rise > 0.03) & (rmax <= VERGE_MAX_M))
        if len(rr):
            _, dd = stree.query_nearest(shapely.points(np.stack([s.e0 + rr * s.cell, s.n0 + cc * s.cell], -1)), return_distance=True, all_matches=False)
            k = dd < VERGE_M
            rr, cc, dd = rr[k], cc[k], dd[k]
            u = np.clip((dd - 0.15) / (VERGE_M - 0.15), 0, 1)
            ys = Hs[rr, cc] + 0.02
            new = ys + (G[rr, cc] - ys) * (u * u * (3 - 2 * u))
            k = new < G[rr, cc]
            G[rr[k], cc[k]] = new[k]
            verged = int(k.sum())
    log(f"street mesh: a low bank eased down to the street's edge (a kerb, not a wall) on {verged} lattice points")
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
    # ---- where the ground paints no street (cut.ts): every way the mesh decided, and the stairs' flights
    up = np.zeros((s.h, s.w), np.uint8)
    for pg in _polys(shapely.union_all(unpaint + cut_out + gallery_up)):
        def px_(c):
            c = np.asarray(c)
            return np.round(np.stack([(c[:, 1] - s.n0) / s.cell, (c[:, 0] - s.e0) / s.cell], -1) * 16).astype(np.int32)
        cv2.fillPoly(up, [px_(pg.exterior.coords)], 255, shift=4)
        for hole in pg.interiors:
            cv2.fillPoly(up, [px_(hole.coords)], 0, shift=4)
    cv2.imwrite(str(s.d / "unpaint.png"), up)
    s.meta.setdefault("layers", {})["unpaint.png"] = (
        "8-bit, same grid: 255 where the ground paints no street or paved forecourt while the streets' own mesh is drawn "
        f"(every way the mesh built, cut back or left out, {UNPAINT_M} m round; the stairs' flights; "
        "pipeline/island_high_places_street_mesh.py)")
    log(f"street mesh: the ground paints no street on {int((up > 0).sum())} m2")
    # ---- the files
    pos = np.concatenate([V, Y[:, None]], -1).astype(np.float32)
    blobs = [("position", pos), ("ring", RG), ("index", I.astype(np.uint32)), ("ring_offset", np.array(offsets, np.uint32)),
             ("kind", kind), ("trim", trim), ("edge", edge), ("joint", joint)]
    if SETT_ROWS:
        blobs += [("along_e", a_e), ("along_j", a_j)]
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
                "edge, 255 at most), joint (v) uint8 (cm to a joint between two pavings, 255 at most; each paving's triangles "
                "have their own vertices); ring (p, 4) float32 east, north, y, 1 against a house (each ring closed, the paving on its left); ring_offset "
                "(r + 1) uint32; along_e, along_j (v) uint16 (metres along the nearest edge, along the nearest joint, modulo "
                f"{ALONG_P} m, scaled 0..65535 over 0..{2 * ALONG_P} m: the rows of setts)",
        "along_p": ALONG_P,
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
#: the cut runs up to here (plan metres): through the top station's portal (bergstation.ts ST.s0 449.6) to the end of
#: its lower hall (ST.s1 467), where the cars stop; it stopped 22 m short of the line's end, and the deck went into the
#: earth as it entered the station (his review of the branch, H12)
FUNI_TOP_S = 467.0
#: THE TOP STATION'S HALL (F1, the proxy's walk of November 7: the hall "a flat black void"; built since, bergstation.ts
#: hall()): inside its walls (plan s from its portal to where the upper hall begins; across, its lower hall's west wall
#: to its east wall, as bergstation.ts ST) the ground under its floors: under the gallery west of the track
#: (ST.floor 331.04) and under the car's stepped platform east of it (railAt + 0.35); the 1 m ground drawn through
#: them in grass teeth
HALL = {"s0": 450.6, "s1": 466.6, "floor": 331.04, "track_west": 2.3}   # (the portal 2.3 m wide west of the axis: F2's stair)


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
    """The ground cut under the funicular's deck (THE FUNICULAR'S CUT); returns (G, refine lines [[e0, n0, e1, n1, half]])."""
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
    on = (sv > 20) & (sv < FUNI_TOP_S)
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
    # (the top station's hall: the ground under its floors)
    west = -6.3 + (sv - 449.6) / (467 - 449.6) * 0.6 + 0.2
    east = 5.2 + (sv - 449.6) / (490.5 - 449.6) * 1.1 - 0.2
    inh = (sv > HALL["s0"]) & (sv < HALL["s1"]) & (cv > west) & (cv < east)
    under = np.where(cv < -HALL["track_west"], HALL["floor"] - 0.25, rail_at(np.clip(sv, 0, line["plan"])) - 0.6)
    kh = inh & (sub > under)
    sub[kh] = under[kh]
    s.log(f"funicular: the ground cut under its deck on {int(k.sum())} lattice points (deepest {cut.max():.2f} m, "
          f"{int((cut > 0.3).sum())} more than 0.3 m); under the top station's hall floors on {int(kh.sum())}")
    a = np.array([line["e"], line["n"]]) + UA * 15
    z = np.array([line["e"], line["n"]]) + UA * (line["plan"] - 15)
    # (and the top station's hall drawn at 1 m too: in 2 m triangles the ground outside its walls sloped in over its
    # gallery's floor in grass teeth)
    ha = np.array([line["e"], line["n"]]) + UA * (HALL["s0"] - 1.5)
    hz = np.array([line["e"], line["n"]]) + UA * (HALL["s1"] + 0.5)
    return G, [[round(float(v), 2) for v in (*a, *z)] + [6.0],
               [round(float(v), 2) for v in (*ha, *hz)] + [6.5]]
