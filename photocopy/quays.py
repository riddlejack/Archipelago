"""Where a crowded town meets the sea it ends in a wall, not a beach: made ground, level to the edge, and deep enough water
for boats right under it. No survey from space is fine enough to see that, and the map only has the line."""

from __future__ import annotations

import math
from dataclasses import replace

import numpy as np
import shapely
from . import nd as ndimage

from . import barges, facades, surface, water

TOP, FOOT = 1.25, -1.7  # metres over the sea: the made ground, and the bed under the wall
LONG = (7, 900)  # metres of a pier that is built of planks
NARROW = (7.0, 14.0)  # and how broad one may be, on piles and afloat
PIER, RAFT = 6.5, .6  # the highest a pier stands over the water, and how high a landing stage floats
PIECE = 24.0
RULE = (4.0, 10)  # metres from point to point along a shore, and how many of those have to lie on one line for a wall
WALLED = {"s_asia", "se_asia", "tropics", "caribbean", "latin", "china", "arid"}  # elsewhere a town may as well end in rock, sand or boathouses


def _town(w, g) -> np.ndarray:
    """Cells of dense town: a fifth of the ground round about is under roofs."""
    b = w.data["near" if g.cell < 4 else "mid"].get("building", [])
    a = surface.rasterize([(f.geom, 1) for f in b if f.geom.geom_type in ("Polygon", "MultiPolygon")], g).astype(np.float32)
    return ndimage.uniform_filter(a, int(120 / g.cell) | 1)


def _tag(f, k: str) -> str:
    return str(dict(f.props.get("source_tags") or []).get(k) or "")


def _spine(q, wide: float) -> list[tuple]:
    """The lines down the middle of a narrow outline and half its breadth along each: one for a plain pier, one for each arm of a marina's comb, and a short broad one for the head a pier ends in."""
    box = q.minimum_rotated_rectangle
    if q.area > .85 * box.area:
        c = shapely.get_coordinates(box)[:4]
        a, b = (c[1] - c[0], c[2] - c[1])
        c = c if np.hypot(*a) >= np.hypot(*b) else np.roll(c, -1, 0)
        return [(shapely.LineString([(c[0] + c[3]) / 2, (c[1] + c[2]) / 2]), .5 * float(min(np.hypot(*a), np.hypot(*b))))]
    rim = q.boundary.segmentize(max(wide / 3, .4))
    edges = shapely.voronoi_polygons(shapely.MultiPoint(shapely.get_coordinates(rim)), only_edges=True)
    edges = np.array([e for e in getattr(edges, "geoms", [edges]) for e in ([shapely.LineString(p) for p in zip(e.coords[:-1], e.coords[1:])])], object)
    shapely.prepare(q)
    edges = edges[shapely.contains_properly(q, edges)] if len(edges) else edges
    edges = [e for e in edges if min(shapely.Point(p).distance(rim) for p in e.coords) > .27 * wide]
    if not edges:
        return []
    out = []
    lines = shapely.line_merge(shapely.union_all(edges))
    lines = [ln.simplify(.35) for ln in getattr(lines, "geoms", [lines]) if ln.length > 1.2 * wide]
    for ln in lines:
        half = float(np.median(shapely.distance(shapely.line_interpolate_point(ln, np.linspace(0, ln.length, 15)), rim)))
        c = shapely.get_coordinates(ln)
        for k, n in ((0, 1), (-1, -2)):  # the middle line stops half a breadth before the end, or where an arm leaves
            t = (c[k] - c[n]) / max(np.hypot(*(c[k] - c[n])), 1e-6)
            r = float(shapely.Point(c[k]).distance(rim))
            if r > 1.7 * half:
                out.append((shapely.LineString([c[k] - t * r, c[k] + t * r]), r))
            else:
                c[k] = c[k] + t * half
        out.append((shapely.LineString(c), half))
    return out


def _planked(w, planks, water_) -> None:
    """The path that the map has along a pier of planks is those planks: drawn as a path of its own it lies on the bottom under them."""
    out = []
    for f in w.data["near"].get("segment", []):
        on = f.geom.intersection(planks).intersection(water_) if f.geom.geom_type == "LineString" and f.props.get("subtype") == "road" and not surface.raised(f) and f.geom.intersects(planks) else None
        if on is None or on.length < 4 or on.length < 7 and on.length < .8 * f.geom.length:  # (one that only goes by)
            out.append(f)
            continue
        rest = f.geom.difference(on.buffer(.05))
        out += [replace(f, geom=q) for q in getattr(rest, "geoms", [rest]) if q.geom_type == "LineString" and q.length > 1]
    w.data["near"]["segment"] = out


def _piers(w, water_, still) -> tuple[list, list, list, int]:
    """What the map draws as an area for people to walk on over the water, and a street that runs out there with nothing under it: what stands, what floats, what is built of planks, and how
    many of the first two there are.
    A pier that is only a line is built plank by plank, in harbour.py, and a narrow one is given to it as the line down its middle: two walls with nothing between them made a poor one. Through a
    river a way without a bridge is a ford, and one that goes on for long runs over the sands at low tide."""
    if not water_:
        return [], [], [], 0
    from . import marvels
    seen, stands, floats, lines, planks, more, gone = set(), [], [], [], [], [], set()
    tree, all_ = shapely.STRtree(water_), np.array(water_, object)
    shapely.prepare(all_)

    def over(g) -> np.ndarray:
        """Which of the waters `g` meets. (The tree asks with `g` made ready, not the water: each pier then walked every shore of a sea with a thousand islands.)"""
        k = tree.query(g)
        return k[shapely.intersects(all_[k], g)]

    for r in ("near", "mid"):
        for f in w.data[r].get("infrastructure", []):
            c, k = f.props.get("class"), f.props.get("id") or id(f)
            if k in seen or not (c in ("pier", "quay") or _tag(f, "man_made") == "pier" or c == "platform" and _tag(f, "floating") == "yes"):  # (one where a ferry lands is a ferry terminal to the map: the Statue of Liberty's lay under water)
                continue
            seen.add(k)
            if f.geom.geom_type in ("LineString", "MultiLineString"):
                lines.append(f.geom.buffer(4))
                if r == "near" and c == "pier" and f.geom.geom_type == "LineString" and LONG[0] < f.geom.length < LONG[1] and len(over(f.geom)):
                    planks.append(f.geom.buffer(2.5, cap_style="flat"))
            elif f.geom.area > 12 and f.geom.geom_type in ("Polygon", "MultiPolygon") and len(over(f.geom)):
                q, floating = shapely.make_valid(f.geom), _tag(f, "floating") == "yes"
                if marvels.gone(w, q):  # (the way to the Golden Temple is part of it)
                    lines.append(q.buffer(4))
                    gone.add(id(f))
                    continue
                wide = 2 * q.area / q.length
                if c != "quay" and wide < (NARROW[1] if floating else NARROW[0]) and max(q.intersection(water_[i]).area for i in over(q)) > .5 * q.area:
                    if r == "near":
                        for n, (ln, half) in enumerate(s for p in getattr(q, "geoms", [q]) if p.geom_type == "Polygon" for s in _spine(p, 2 * p.area / p.length)):
                            more.append(replace(f, geom=ln, props={**f.props, "id": f"{k}/{n}", "class": "pier", "half": half}))
                        gone.add(id(f))
                        planks.append(q.buffer(.5))
                    lines.append(q.buffer(4))  # (farther off it would be thinner than the ground's own squares)
                    continue
                (floats if floating else stands).append(q)
    n = len(stands) + len(floats)
    under = shapely.union_all(stands + floats + lines) if n or lines else None
    for f in w.data["near"].get("segment", []):
        flags = {v for q in (f.props.get("road_flags") or []) for v in q.get("values") or []}
        if f.geom.geom_type != "LineString" or f.props.get("subtype") != "road" or flags & {"is_bridge", "is_tunnel", "is_covered"} or f.props.get("class") == "track":
            continue
        for k in over(f.geom):
            if not still[k]:
                continue
            out = f.geom.intersection(water_[k])
            out = out if under is None else out.difference(under)
            for i, q in enumerate(getattr(out, "geoms", [out])):
                if q.geom_type != "LineString" or not 9 < q.length < 400:
                    continue
                half = max(1.0, surface.width_of(f) / 2)
                if half < 2.2:
                    more.append(replace(f, geom=q, props={"id": f"{f.props.get('id')}/{k}/{i}", "class": "pier", "source_tags": [], "half": half}))
                    planks.append(q.buffer(half + .5, cap_style="flat"))
                else:
                    stands.append(q.buffer(half + .4, cap_style="flat"))
                    n += 1
    ends = shapely.union_all([f.geom for f in more]).buffer(8) if more else None  # and the gangway down to a landing stage, that the map calls a bridge
    for f in w.data["near"].get("segment", []) if more else []:
        flags = {v for q in (f.props.get("road_flags") or []) for v in q.get("values") or []}
        if f.geom.geom_type != "LineString" or "is_bridge" not in flags or f.props.get("class") not in ("footway", "path", "pedestrian", "steps", "cycleway") or not 4 < f.geom.length < 90:
            continue
        a, b = (shapely.Point(f.geom.coords[k]) for k in (0, -1))
        if a.within(ends) != b.within(ends):
            ln = f.geom if b.within(ends) else f.geom.reverse()
            more.append(replace(f, geom=ln, props={"id": f"{f.props.get('id')}/gangway", "class": "pier", "source_tags": [], "half": max(1.0, min(surface.width_of(f) / 2, 1.8)), "gangway": True}))
            gone.add(id(f))
    if more or gone:
        w.data["near"]["segment"] = [f for f in w.data["near"].get("segment", []) if id(f) not in gone]
        w.data["near"]["infrastructure"] = [f for f in w.data["near"].get("infrastructure", []) if id(f) not in gone] + more
    if planks:
        _planked(w, shapely.union_all(planks), shapely.union_all(water_))
    return stands, floats, planks, n


def stand(w) -> None:
    """A big house whose mapped outline runs out over the water stands on made ground there, with the quay round it, and not in the water up to
    its sills. Huts and boathouses do stand over it, on their own legs. So do people on a pier, who would otherwise walk on the harbour's floor."""
    waters = {r: [f for f in w.data[r].get("water", []) if f.geom.geom_type in ("Polygon", "MultiPolygon") and f.geom.area > 2000 and f.props.get("subtype") != "human_made"] for r in ("near", "mid")}
    for r in waters:  # what is long, narrow and in the river is a barge, whatever the map calls it
        for f in w.data[r].get("building", []):
            if f.geom.geom_type == "Polygon" and 60 < f.geom.area < 900 and not (f.props.get("num_floors") or 0) > 2 and f.props.get("class") not in ("pier", "bridge_structure", "boathouse", "ferry_terminal") and barges.is_one(f.geom):
                if any(q.geom.intersection(f.geom).area > .85 * f.geom.area for q in waters[r] if q.geom.intersects(f.geom)):
                    f.props.update({"class": "houseboat", "afloat": True, "venue": barges.told({**f.props, "name": f.name})})
    houses = {f.props.get("id") or id(f): f.geom for r in ("near", "mid") for f in w.data[r].get("building", [])
              if f.geom.geom_type in ("Polygon", "MultiPolygon") and f.geom.area >= 150 and f.props.get("class") not in ("boathouse", "houseboat", "hut", "cabin", "static_caravan", "bridge_structure")}
    each = list({id(f.geom): f for r in waters for f in waters[r]}.values())
    lakes = [shapely.make_valid(f.geom) for f in each]
    stands, floats, planks, many = _piers(w, lakes, [f.props.get("subtype") not in water.RUNS for f in each])
    w.data["piers_out"], w.data["pontoons"] = stands + floats + planks, floats
    if not houses and not many:
        return
    houses = np.array(list(houses.values()), object)
    tree, wet, sea = shapely.STRtree(houses), np.zeros(len(houses)), -w.origin_elevation
    for q in lakes if len(houses) else []:
        shapely.prepare(q)
        for k in tree.query(q, "dwithin", 25):
            wet[k] = max(wet[k], houses[k].intersection(shapely.make_valid(surface.cut(q, *houses[k].bounds))).area / houses[k].area)
            if wet[k] <= .03 and houses[k].distance(q) < 25:  # beside it, but on ground the tide would stand on: the survey has the mud under it
                x, z = np.array(houses[k].segmentize(6).exterior.coords if houses[k].geom_type == "Polygon" else houses[k].convex_hull.exterior.coords).T
                y = np.percentile(w.height(x, z), 25)
                wet[k] = 1. if sea - 3 < y < sea + .8 else wet[k]
    decks = [q.buffer(2.4, join_style="mitre") for q in houses[wet > .03]]
    if not decks and not many:
        return
    deck, pier, raft = shapely.unary_union(decks), shapely.unary_union(stands), shapely.unary_union(floats)
    salt = [(f.geom, 1) for r in waters for f in waters[r] if f.props.get("subtype") == "ocean" or f.props.get("class") in water.SEA]
    sheet = w.data.get("sheet")
    for g, h, r in [(w.grids[0], w.ground[0], "near"), (w.grids[1], w.ground[1], "mid")] + ([(sheet["grid"], sheet["ground"], "mid")] if sheet else []):
        on = lambda q, touched=False: surface.rasterize([(q, 1)], g, all_touched=touched) > 0 if not q.is_empty else np.zeros((g.n, g.n), bool)
        out, afloat = on(pier), on(raft)
        lab, n = ndimage.label(on(deck, g.cell > 4) | out | afloat)
        if not n:
            continue
        sea_ = surface.rasterize(salt, g) > 0 if salt else np.zeros_like(out)
        if g is w.grids[0]:
            w.data["decked"] = lab > 0  # the walls round it are found with the town's others (embank.py)
        water_ = surface.rasterize([(f.geom, 1) for f in waters[r]], g) > 0
        for k, box in enumerate(ndimage.find_objects(lab)):
            q = max(3, int(16 / g.cell))
            box = tuple(slice(max(t.start - q, 0), t.stop + q) for t in box)
            m = lab[box] == k + 1
            ring = ndimage.binary_dilation(m, iterations=q) & ~m & ~water_[box] & (lab[box] == 0)
            low = float(np.percentile(h[box][water_[box]], 20)) if water_[box].any() else -1e9
            lie = float(np.percentile(h[box][ring], 60)) if ring.sum() > 4 else low + TOP + 1
            if (over := out[box] & m).any() or (afloat[box] & m).any():  # a pier is no hill: as high as the street it begins at, but not as the cliff behind
                low = sea if sea_[box][m].any() and low < sea + TOP else low
                lie = min(lie, low + PIER) if over.any() else low + TOP
            up = sea + TOP if ring.sum() > 4 and float(np.percentile(h[box][ring], 80)) > sea else -1e9  # (a survey with a sea bed in it has no water level; behind a dyke land lies lower)
            h[box] = np.where(m, np.maximum(h[box], max(lie, low + TOP, up)), h[box])
            h[box] = np.where(m & afloat[box] & water_[box], low + RAFT, h[box])
    deck = shapely.union_all([deck, pier, raft])
    for r in ("near", "mid"):
        for f in waters[r]:
            if f.geom.intersects(deck):
                f.geom = f.geom.difference(deck)
        w.data[r]["water"] = [f for f in w.data[r].get("water", []) if not f.geom.is_empty]
    if decks:
        w.note("ground under houses by the water", "inferred", "", f"{len(decks)} big houses that the map or the survey has in the water stand on made ground with a quay round it")
    if many:
        w.note("piers", "mapped", "OpenStreetMap", f"{many} that the map draws out over the water; how high they stand is inferred from the street they begin at")


def harbour(w, g, sea: bool = True) -> np.ndarray:
    """Cells within 10 m of a shore, of a lake or (`sea`) the sea, that is a quay: the map draws it straight, or in square corners, as nobody but a mason makes one, and there is a pier, a dock,
    a marina or a row of houses by it. (No survey from space has a quay's wall: it makes a ramp of it.)"""
    out, scope = np.zeros((g.n, g.n), bool), w.data["near" if g.cell < 4 else "mid"]
    waters = [w.data["shore"]] if sea and w.data.get("shore") is not None else []
    lakes = [f.geom for f in scope.get("water", []) if f.props.get("subtype") in ("lake", "water", "reservoir") and f.geom.geom_type in ("Polygon", "MultiPolygon") and f.geom.area > 2e4]
    waters += lakes
    if not waters:
        return out
    ocean = shapely.union_all([shapely.make_valid(q) for q in waters])
    sand = [f.geom for k in ("land", "land_use") for f in scope.get(k, []) if (f.props.get("class") or f.props.get("subtype")) in ("beach", "sand", "shingle") and f.geom.geom_type in ("Polygon", "MultiPolygon")]
    maps = {k: scope.get(k, []) for k in ("infrastructure", "land_use", "building")}
    rubble = [f.geom for f in maps["infrastructure"] if f.props.get("class") in ("breakwater", "groyne")]
    works = [f.geom for k in ("infrastructure", "land_use") for f in maps[k] if f.props.get("class") in ("pier", "quay", "dock", "marina", "harbour", "port")]
    houses = [f.geom for f in maps["building"] if f.geom.geom_type in ("Polygon", "MultiPolygon")]
    if not works and not houses:
        return out
    trees = [shapely.STRtree(q) if q else None for q in (works, houses, rubble, sand)]
    far = lambda p, k, reach: np.isin(np.arange(len(p)), trees[k].query(shapely.points(p), "dwithin", reach)[0]) if trees[k] is not None else np.zeros(len(p), bool)
    # a village on a lake has a wall wherever a house or a street stands at the water: nobody leaves a beach between the two, unless the map has it. (By the sea the survey or a cliff may lie between them.)
    inland = shapely.union_all([shapely.make_valid(q) for q in lakes]) if lakes else None
    streets = [f.geom for f in scope.get("segment", []) if f.geom.geom_type == "LineString" and f.props.get("subtype", "road") == "road" and f.props.get("class") not in ("track", "path", "cycleway", "bridleway")]
    streets += [f.geom for f in maps["infrastructure"] + maps["land_use"] if f.props.get("class") in ("parking", "plaza", "pedestrian") and f.geom.geom_type in ("Polygon", "MultiPolygon")]
    streets = shapely.STRtree(streets) if streets else None
    edge = ocean.boundary.intersection(shapely.box(g.cx - g.half + 2, g.cz - g.half + 2, g.cx + g.half - 2, g.cz + g.half - 2))
    edge = shapely.line_merge(edge) if edge.geom_type == "MultiLineString" else edge
    for ln in getattr(edge, "geoms", [edge]):
        if ln.geom_type != "LineString" or ln.length < 30:
            continue
        n = int(ln.length / RULE[0])
        p = shapely.get_coordinates(shapely.line_interpolate_point(ln, np.linspace(0, ln.length, n + 1)))
        ruled, k = np.zeros(n + 1, bool), RULE[1]
        for i in range(n + 1 - k):
            q = p[i:i + k + 1]
            d = q[-1] - q[0]
            l = math.hypot(*d)
            if l > .97 * k * RULE[0] and np.abs((q - q[0]) @ np.array([-d[1], d[0]]) / l).max() < .6:
                ruled[i:i + k + 1] = True
        c = np.asarray(ln.simplify(.4).coords)[:, :2]
        d = np.diff(c, axis=0)
        l = np.hypot(*d.T)
        turn = np.abs(np.degrees(np.arctan2(d[:-1, 0] * d[1:, 1] - d[:-1, 1] * d[1:, 0], (d[:-1] * d[1:]).sum(1))))
        square = c[1:-1][(turn > 78) & (turn < 102) & (l[:-1] > 9) & (l[1:] > 9)]
        cut = (np.hypot(*(p[:, None] - square[None]).transpose(2, 0, 1)) < 45).sum(1) >= 2 if len(square) > 1 else np.zeros(n + 1, bool)
        works_, houses_ = far(p, 0, 120.), far(p, 1, 60.)
        kept = (ruled & works_ | cut & (works_ | houses_)) & (houses_ | far(p, 0, 25.))
        kept = ndimage.binary_propagation(kept, mask=kept | ruled & houses_)  # (a quay goes on past its last pier as long as it runs straight with houses along it)
        kept = ndimage.binary_closing(np.pad(kept, 12), iterations=int(12 / RULE[0]) + 1)[12:-12]  # (a corner between two quays is one too)
        kept = ndimage.binary_opening(kept, iterations=2) & ~far(p, 2, 8.) & ~far(p, 3, 12.)
        if inland is not None:
            at = np.zeros(n + 1, bool)
            if streets is not None:
                at[streets.query(shapely.points(p), "dwithin", 9.)[0]] = True
            at = (far(p, 1, 8.) | at) & far(p, 1, 40.) & shapely.dwithin(shapely.points(p), inland, .5)
            at = ndimage.binary_closing(np.pad(at, 12), iterations=int(12 / RULE[0]) + 1)[12:-12]
            kept |= ndimage.binary_opening(at, iterations=max(2, int(8 / RULE[0]))) & ~far(p, 2, 8.) & ~far(p, 3, 12.)
        if kept.any():
            r, q = (np.clip(np.rint(v).astype(int), 0, g.n - 1) for v in g.rc(*p[kept].T))
            out[r, q] = True
    return ndimage.distance_transform_edt(~out) * g.cell < 10 if out.any() else out


def lay(w) -> None:
    """Level the ground behind the walls and dredge in front of them. w.data gets `quays`: lines along the near shore."""
    w.data["quays"], w.data["made_ground"] = [], {}
    if facades.region(w.place, w.frame.lat, w.frame.lon, w.origin_elevation) not in WALLED:
        return
    ocean = w.data.get("shore")
    if ocean is None or not w.data["near"].get("building"):
        return
    curbs = None
    for r in (0, 1):
        g, scan = w.grids[r], w.data["scans"][r]
        sea = w.data["water_sea"][r]
        if sea is None or not sea.any() or sea.all() or scan is not None:
            continue
        over = w.ground[r] + water._curve(g) + w.origin_elevation
        dl, ds = ndimage.distance_transform_edt(~sea) * g.cell, ndimage.distance_transform_edt(sea) * g.cell
        roof = _town(w, g) / np.maximum(ndimage.uniform_filter((~sea).astype(np.float32), int(120 / g.cell) | 1), .15)
        sand = ndimage.distance_transform_edt(~water._strand(w, g)) * g.cell
        rock = ndimage.maximum_filter(np.where((dl > 0) & (dl < 25), over, 0), int(30 / g.cell) | 1) > 6  # a cliff needs no wall
        wall = (roof > .14) & (sand > 14) & ~rock
        soft = np.clip(ndimage.gaussian_filter(wall.astype(np.float32), 6 / g.cell) * 2 - .5, 0, 1)
        if soft.max() == 0:
            continue
        lie = np.where(sea, np.where(ds < 14, np.minimum(over, FOOT), over), np.where(dl < 60, np.maximum(over, TOP + np.minimum(dl, 40) * .006), over))
        lie = np.where(~sea & (dl < 10), np.minimum(lie, TOP + .5 + dl * .1), lie)
        w.ground[r] = (w.ground[r] + (lie - over) * soft).astype(np.float32)
        w.data["made_ground"][r] = ~sea & (soft > .5) & (dl < 30)
        if r == 0:
            curbs = wall
    if curbs is None:
        return
    g = w.grids[0]
    edge = ocean.boundary.intersection(shapely.box(g.cx - g.half + 5, g.cz - g.half + 5, g.cx + g.half - 5, g.cz + g.half - 5))
    for ln in getattr(shapely.line_merge(edge) if edge.geom_type == "MultiLineString" else edge, "geoms", [edge]):
        if ln.geom_type != "LineString" or ln.length < 4:
            continue
        ln = ln.simplify(.3)
        k = max(1, round(ln.length / PIECE))
        for i in range(k):
            q = shapely.ops.substring(ln, i * ln.length / k, (i + 1) * ln.length / k)
            m = q.interpolate(.5, normalized=True)
            a, b = (int(np.clip(round(float(v)), 0, g.n - 1)) for v in g.rc(m.x, m.y))
            if curbs[a, b]:
                w.data["quays"].append(np.asarray(q.coords)[:, :2])
    if w.data["quays"]:
        w.note("sea wall", "invented", "", f"{sum(math.hypot(*d) for q in w.data['quays'] for d in np.diff(q, axis=0)):,.0f} m along the mapped shore of the town; its height is an ordinary one")


def _yard(w, g, k: np.ndarray, twice) -> np.ndarray:
    """The yard and the slipway of a harbour are one floor, from wall to wall: seen from above it is pale here and brown there, where boats were painted and nets lay to dry, and that is
    neither sand nor earth. It is known by the ways that end on it, the sea beside it and the houses behind."""
    near, sea = w.data["near"], (w.data.get("sea") or {}).get(0)
    if sea is None or not sea.any() or len(near.get("building", [])) < 40:
        return k
    ways = [(f.geom.buffer(3), 1) for f in near.get("segment", []) if f.geom.geom_type == "LineString" and f.props.get("class") in ("service", "pedestrian", "living_street", "residential", "unclassified")]
    if not ways:
        return k
    n = k.shape[0] // g.n
    share = lambda q: q.reshape(g.n, n, g.n, n).mean((1, 3)) > .5
    shore = ndimage.distance_transform_edt(~sea) * g.cell < 70
    wet = (w.data.get("wet") or {}).get(0)
    land = 1 if wet is None else np.maximum(ndimage.uniform_filter((~wet).astype(np.float32), int(120 / g.cell) | 1), .25)
    houses = ndimage.maximum_filter(_town(w, g) / land, int(80 / g.cell) | 1) > .22  # (where they stand wide apart, a yard is grass or gravel)
    even = np.hypot(*np.gradient(ndimage.gaussian_filter(w.ground[0], 1.5 / g.cell), g.cell)) < .58
    beach = ndimage.binary_dilation(water._strand(w, g), iterations=max(1, round(3 / g.cell)))
    paved, bare = share(k == surface.PAVING), share(np.isin(k, (surface.SAND, surface.SOIL, surface.GRAVEL)))
    floor = shore & houses & even & ~beach & ~sea & (paved | bare)
    if (rock := w.data.get("foreshore")) is not None:
        floor &= ~rock
        even = even & ~rock
    seed = floor & paved & (surface.rasterize(ways, g) > 0)
    floor = ndimage.binary_opening(floor, iterations=max(1, round(1.5 / g.cell)))
    floor = ndimage.binary_propagation(seed & floor, mask=floor & (ndimage.distance_transform_edt(~seed) * g.cell < 35)) if (seed & floor).any() else np.zeros_like(floor)
    floor = ndimage.binary_closing(floor, iterations=max(1, round(2 / g.cell))) & even & ~sea
    return np.where(twice(floor) & np.isin(k, (surface.SAND, surface.SOIL, surface.GRAVEL)), surface.PAVING, k).astype(k.dtype)


NATURAL = (surface.SOIL, surface.GRASS, surface.SAND, surface.ROCK, surface.GRAVEL, surface.FIELD, surface.SCRUB)


def pave(w, r: int, k: np.ndarray) -> np.ndarray:
    """The floor of a harbour, but for the lawn, the sand or the gravel that somebody has seen there and told of."""
    out = _floor(w, r, k)
    if r:
        return out
    told = [(q["geom"], 1) for q in w.data.get("grounds") or [] if q["laid"] in ("gravel", "dirt", "sand", "grass", "rock")]
    if told:
        out = np.where(surface.rasterize(told, w.data["fine"]) > 0, k, out).astype(k.dtype)
    # (nor are flagstones laid over a street that the map says is gravel: it runs on through the yards of a fishing village as it came)
    grit = [(line.buffer(surface.width_of(f) / 2), 1) for f in w.data["near"].get("segment", []) if f.props.get("class") in surface.CARRIAGE | {"track", "footway", "path", "cycleway"} and not surface.raised(f)
            and {q.get("value") for q in f.props.get("road_surface") or [] if not q.get("guessed")} & {"gravel", "unpaved"} for line, laid in surface._surfaces(f) if laid == surface.GRAVEL]
    return np.where((surface.rasterize(grit, w.data["fine"]) > 0) & (k == surface.GRAVEL), k, out).astype(k.dtype) if grit else out


def _floor(w, r: int, k: np.ndarray) -> np.ndarray:
    """No sand on made ground, and none between the houses of a town but where the map has a beach: what looks like it from above is
    a yard, a ramp for boats or a little square, and has been paved for as long as people have lived there."""
    g, bare = w.grids[r], np.isin(k, (surface.SAND, surface.SOIL, surface.GRAVEL))
    twice = lambda m: np.kron(m, np.ones((2, 2), bool)) if k.shape[0] == 2 * m.shape[0] else m
    m = (w.data.get("made_ground") or {}).get(r)
    if m is not None:
        if r == 0 and (rock := w.data.get("foreshore")) is not None:
            m = m & ~rock
        # what somebody has drawn on the map as bare rock is no floor, though a quay's yard goes round it
        if drawn := [(f.geom, 1) for f in w.data["near"].get("land", []) if f.props.get("class") in ("bare_rock", "rock", "stone") and 0 < f.geom.area < 2e4]:
            m = m & (surface.rasterize(drawn, g) == 0)
        if (wet := (w.data.get("wet") or {}).get(r)) is not None and wet.shape == m.shape:  # (nor is the bottom of a river laid with flagstones at a quay's foot)
            m = m & ~wet
        # a rock that rises out of the made ground stays rock; the edge of a quay is steep too, but only a step wide
        steep = np.hypot(*np.gradient(ndimage.gaussian_filter(w.ground[r], 1.5 / g.cell), g.cell)) > .5
        steep = ndimage.binary_opening(steep, iterations=max(1, round(2 / g.cell)))
        k = np.where(twice(m & ~steep) & (bare | np.isin(k, (surface.BED, surface.ROCK))), surface.PAVING, k)
        k = np.where(twice(m & steep) & bare, surface.ROCK, k).astype(k.dtype)
    if r == 0 and (port := w.data.get("port")) is not None and port.any():  # where ships lie there is neither turf nor crag, however the wall's own step looks to the survey
        yard = (ndimage.distance_transform_edt(~port) * g.cell < 14) & ~w.data["wet"][0]
        k = np.where(twice(yard) & np.isin(k, (*NATURAL, surface.BED)), surface.PAVING, k).astype(k.dtype)
    if r == 0:
        k = _yard(w, g, k, twice)
    houses = [(f.geom, 1) for f in w.data["near"].get("building", []) if f.geom.geom_type in ("Polygon", "MultiPolygon")] if r == 0 else []
    if len(houses) < 40 or not bare.any():
        return k
    wet = (w.data.get("wet") or {}).get(0)
    land = 1 if wet is None else np.maximum(ndimage.uniform_filter((~wet).astype(np.float32), int(120 / g.cell) | 1), .25)
    near = ndimage.distance_transform_edt(surface.rasterize(houses, g) == 0) * g.cell < 14
    lie = np.hypot(*np.gradient(ndimage.gaussian_filter(w.ground[0], 1.5), g.cell)) < .4
    beach = ndimage.binary_dilation(water._strand(w, g), iterations=int(3 / g.cell))
    return np.where(twice((_town(w, g) / land > .22) & near & lie & ~beach) & bare, surface.PAVING, k).astype(k.dtype)


def things(w):
    """(outline, tags) of each piece of wall."""
    for q in w.data.get("quays") or []:
        yield shapely.LineString(q).buffer(.5, cap_style="flat", join_style="mitre"), {"line": q}


def raise_wall(j, M, look, rng):
    """A plain concrete wall with a cap, knee high over the ground behind it."""
    from . import ornament as o
    from .buildings import BLANK, TRIM
    ln = j.tags["line"]
    m = o.mitre(ln)
    y = j.tags["sea"] + TOP + .75
    for half, y0, y1, kind in ((.34, j.tags["sea"] + FOOT - .8, y - .16, BLANK), (.42, y - .16, y, TRIM)):
        L, R = ln + m * half, ln - m * half
        for side in (L, R[::-1]):
            for a, b in zip(side, side[1:]):
                M.upright(a, b, y0, y1, y1, kind)
        for a, b in ((R[0], L[0]), (L[-1], R[-1])):
            M.upright(a, b, y0, y1, y1, kind)
        if kind == TRIM:
            for i in range(len(ln) - 1):
                M.level([tuple(L[i]), tuple(L[i + 1]), tuple(R[i + 1]), tuple(R[i])], y1, TRIM)
    return y, False, True
