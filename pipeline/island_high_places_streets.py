"""High places' streets inside the town inlay (November 7, Jack's night review E2 and E3: "There aren't roads or streets
connecting the houses", "these streets aren't real streets. They're just kind of bland patches of gravel"): every OSM way
levelled across its width and smoothed along it, stairs where it is too steep to walk, walls at its edges, and a
material raster beside roads.png. Design: Portfolio/builds/hallstatt-real-files/streets-design.md.

    called by pipeline/island_high_places_fabric.py (bake), before the seat pass (island_high_places_seat.py)

What it gives the seat pass (`grade`'s dict): `ground` the graded heights; `street` (float32, h x w, 0..1) the streets'
surfaces at their widths, stairs and squares included, never under a roof; `level` (float32, h x w) the street's own
surface height where `street` > 0, NaN elsewhere. The seat pass never moves ground where street > 0.5 and takes a
house's floor on its street side from `level`.
"""
import math

import cv2
import numpy as np
from scipy.ndimage import gaussian_filter1d, map_coordinates, median_filter
from scipy.spatial import cKDTree

from . import island_high_places as hp
from . import island_high_places_lane_stairs as lane_stairs

#: the summit plan's ways (summit-plan.ts WAYS) held at the survey in the levelling (False: levelled as the town's)
SUMMIT_HELD = True
#: ways held at the survey by hand: the path round Maria am Berg's churchyard (levelled, it cut the ground in front of the
#: churchyard's retaining wall by up to 0.8 m in two dips, and the wall hung under the balustrade in two V teeth from his
#: E5 view, the proxy's walk of 06:20; main and `?streets=0` have the smooth drape)
HELD_IDS = {1565420337}
_SUMMIT = lane_stairs._summit_ways()
#: ways under the ground with no tag that says so: the two parking aisles on the Hallstatt tunnel's line over the old
#: town (built on the surface, a slab hanging over the slope; the proxy's walk of Nov 7), and the third aisle beside them
#: (his review of the branch, H10: an asphalt slab in the grass above the old town, leading nowhere)
UNDER_IDS = {1067733503, 1080947732, 1080947733}

#: the ways that are streets (OSM highway); everything else in reach (platforms, proposed ways) is left alone
CLASSES = ("secondary", "tertiary", "primary", "unclassified", "residential", "living_street", "pedestrian", "service",
           "track", "footway", "path", "steps", "cycleway")
#: which way's height a junction takes: the higher rank (squares first, then the roads, the lanes, footways, stairs)
RANK = {"pedestrian": 9, "primary": 8, "secondary": 8, "tertiary": 7, "unclassified": 6, "residential": 6,
        "living_street": 5, "service": 4, "track": 3, "cycleway": 3, "footway": 2, "path": 1, "steps": 0}
#: the street raster is worked at 1/SUB of a cell
SUB = 4
#: the narrow ways are levelled at least this wide (metres): a footway or a stair between houses is a lane wall to
#: wall, and on the 1 m grid a 1.5 m way is one level row of samples, a crease between two ramps (his "melted")
LEVEL_MIN_W = {"footway": 2.5, "steps": 2.5, "path": 2.0, "pedestrian": 3.0, "cycleway": 2.5}


def _width(t):
    """A way's width in metres: OSM `width`, else the class's (the survey bake's ROAD_M, which roads.png draws too)."""
    try:
        return float(str(t.get("width", "")).replace(",", ".").split()[0])
    except (ValueError, IndexError):
        return hp.ROAD_M.get(t.get("highway"), 0.0)


def _ways(s):
    """The streets in reach as dicts: p (pixel polyline, col = north, row = east), tags, cls, width, area (a square's
    polygon), held (a bridge, a tunnel, a passage under a house, a way on a raised layer: drawn but never graded),
    drawn (in the street raster at all)."""
    out = []
    for el, p in s.ways:
        t = el.get("tags", {})
        cls = t.get("highway")
        if cls not in CLASSES or len(p) < 2:
            continue
        try:
            layer = float(t.get("layer", 0))
        except ValueError:
            layer = 0.0
        # (a way under the ground with no tunnel tag is a tunnel too: the B166 through the Hallstatt tunnel, way 1067733500,
        # is `layer=-1` alone, and was built on the surface over the old town, a walled pit; the proxy's walk of Nov 7)
        tunnel = t.get("tunnel") in ("yes", "building_passage", "avalanche_protector") or layer < 0 or el.get("id") in UNDER_IDS
        area = t.get("area") == "yes" and len(p) >= 4
        wd = _width(t)
        out.append(dict(p=np.asarray(p, np.float64), tags=t, cls=cls, width=wd, lw=max(wd, LEVEL_MIN_W.get(cls, 0.0)), area=area,
                        # (the summit's own ways, drawn by summit-ground.ts on the survey as main has them, are held at
                        # the survey: levelled, its two footways at 345.35 and 342.33 m met midway along the timber stair
                        # between them, a 3 m drop in a metre and a half, and summit-ground.ts dropped all but two of its
                        # treads as too short; the proxy's third walk; ?streets=0 draws the survey everywhere)
                        held=bool(tunnel) or t.get("bridge") not in (None, "no") or layer > 0 or (SUMMIT_HELD and el.get("id") in _SUMMIT) or el.get("id") in HELD_IDS,
                        drawn=not tunnel, id=el.get("id")))
    if GALLERY_PRUNE:
        _prune_to_gallery(s, out)
    return out


#: THE WAYS TO A GALLERY (his review of the branch, H10: "roads that kind of lead to nowhere and don't connect"; the
#: proxy's walk at 14:30: the railed Müllerstiege "still climbs to bare lawn"). The Müllerstiege's top flights (OSM
#: 135926778, 297486701) and the footway beyond them (329760498) lead only to the parking under the avalanche gallery by
#: the Hallstatt tunnel (`tunnel=avalanche_protector`, layer -1), which is under the ground here and not drawn; built,
#: the stair climbed the lawn to nothing. A footway, path or stair whose end runs into a way that is not drawn, meets no
#: other drawn way there, and touches another drawn way only at its other end leads nowhere: it is not drawn either (no
#: levelling, no flights, no paving), and the way it hung from is looked at again from that end. A way with a junction
#: along it is left to the mesh's cut back to that junction (island_high_places_street_mesh.py `_dead_ends`).
#: False: every way drawn as before.
GALLERY_PRUNE = True
GALLERY_CLASSES = ("footway", "path", "cycleway", "pedestrian", "steps")
#: an end within GALLERY_IN_M of a way that is not drawn runs into it; ways within GALLERY_TOUCH_M of each other touch
GALLERY_IN_M = 2.0
GALLERY_TOUCH_M = 1.5


def _prune_to_gallery(s, ways):
    """THE WAYS TO A GALLERY: marks `drawn` False and `gallery` True on every way that only leads into one."""
    from shapely import STRtree
    from shapely.geometry import LineString, Point

    def line(wy):
        return LineString(np.asarray(wy["p"], np.float64) * s.cell)

    lines = {i: line(wy) for i, wy in enumerate(ways) if len(wy["p"]) >= 2}
    # (a building's passage leads through the house to the lane beyond: not a gallery)
    under = [lines[i] for i, wy in enumerate(ways) if i in lines and not wy["drawn"] and wy["tags"].get("tunnel") != "building_passage"]
    if not under:
        return
    under_t = STRtree(under)
    dead_pts = []          # the ends of the ways dropped, where the way they hung from now ends in nothing
    dropped = []
    for _ in range(12):
        live = [i for i, wy in enumerate(ways) if i in lines and wy["drawn"] and not wy["area"]]
        tree = STRtree([lines[i] for i in live])
        changed = False
        for i in live:
            wy = ways[i]
            if wy["cls"] not in GALLERY_CLASSES or wy["held"]:
                continue
            L = lines[i]
            ends = [L.interpolate(0.0), L.interpolate(L.length)]
            dead = []
            for k, p in enumerate(ends):
                into = len(under_t.query(p, predicate="dwithin", distance=GALLERY_IN_M)) > 0 or any(p.distance(q) < GALLERY_IN_M for q in dead_pts)
                if not into:
                    continue
                if any(live[j] != i for j in tree.query(p, predicate="dwithin", distance=GALLERY_TOUCH_M)):
                    continue
                dead.append(k)
            if len(dead) != 1:
                # (both ends into the gallery: a way inside it, left as it is; neither: it leads somewhere)
                continue
            other = ends[1 - dead[0]]
            # every other drawn way it touches, it touches at its other end
            touch = [live[j] for j in tree.query(L, predicate="dwithin", distance=GALLERY_TOUCH_M) if live[j] != i]
            if any(lines[j].distance(other) > GALLERY_TOUCH_M + 0.5 for j in touch):
                continue
            wy["drawn"] = False
            wy["gallery"] = True
            dead_pts.append(other)
            dropped.append(wy.get("id"))
            changed = True
        if not changed:
            break
    if dropped:
        s.log(f"streets: {len(dropped)} ways lead only into a gallery or tunnel that is not drawn, left undrawn "
              f"(THE WAYS TO A GALLERY): {', '.join(str(d) for d in dropped)}")


# ---- THE HOUSE WINS (November 7, his morning review M13: "the road is going like underneath the house, and then it
# looks like there's a narrow gap for someone to walk through"). OSM's lines are drawn by hand over an aerial photograph
# and run through the corners of houses, or along a facade a metre inside it; the street raster was then cut back to
# the walls, and a lane between two houses came out as a sliver beside one of them. Where a way runs closer to a house
# than its half width, its line moves sideways to the nearest place that clears its half width (or, in a gap narrower
# than the way, to the gap's middle), the move eased along it, and its ends held where they meet another way.
#: reroute only where a way stands within its half width plus REROUTE_CLEAR of a house; never further than REROUTE_MAX
REROUTE = True
REROUTE_CLEAR = 0.15
REROUTE_MAX = 6.0
#: the move eased along the way over this (metres, a Gaussian's sigma), its ends held over REROUTE_END
REROUTE_EASE = 2.0
REROUTE_END = 3.0


def _reroute(s, ways):
    """Moves each way's line out of the houses (THE HOUSE WINS); returns (ways moved, metres of line inside a house before,
    after, the largest move)."""
    if not REROUTE:
        return 0, 0.0, 0.0, 0.0
    b = (s.built > 0).astype(np.uint8)
    dout = cv2.distanceTransform(1 - b, cv2.DIST_L2, 5)
    din = cv2.distanceTransform(b, cv2.DIST_L2, 5)
    sd = ((dout - din) * s.cell).astype(np.float64)   # metres from the nearest wall, negative inside a house
    def at(pts):
        return map_coordinates(sd, [pts[:, 1], pts[:, 0]], order=1, mode="nearest")
    moved = 0
    inside0 = inside1 = biggest = 0.0
    offs = np.linspace(-REROUTE_MAX, REROUTE_MAX, int(round(2 * REROUTE_MAX / 0.25)) + 1)
    for wy in ways:
        if wy["area"] or not wy["drawn"] or wy["held"] or len(wy["p"]) < 2:
            continue
        pts, u = _densify(wy["p"], s.cell)
        if len(pts) < 3:
            continue
        # (never by his stair and spot)
        e = s.e0 + pts[:, 1] * s.cell
        n = s.n0 + pts[:, 0] * s.cell
        free = np.hypot(e - SPOT[0], n - SPOT[1]) > PROTECT_M[1]
        d0 = at(pts)
        inside0 += float((d0 < 0).sum()) * DS
        target = wy["lw"] / 2 + REROUTE_CLEAR
        need = (d0 < target) & free
        if not need.any():
            inside1 += float((d0 < 0).sum()) * DS
            continue
        t = np.gradient(pts, axis=0)
        t /= np.maximum(np.hypot(t[:, 0], t[:, 1]), 1e-9)[:, None]
        nrm = np.stack([-t[:, 1], t[:, 0]], -1)
        o = np.zeros(len(pts))
        for i in np.nonzero(need)[0]:
            cand = pts[i] + nrm[i] * offs[:, None] / s.cell
            D = at(cand)
            ok = D >= target
            if ok.any():
                o[i] = offs[ok][np.argmin(np.abs(offs[ok]))]
            elif D.max() > d0[i] + 0.3:
                o[i] = offs[np.argmax(D)]
        # (eased along the way: the moves spread by a Gaussian, each needing sample's own move kept at least)
        sig = REROUTE_EASE / DS
        for _ in range(3):
            sm = gaussian_filter1d(o, sig, mode="nearest")
            o = np.where(need & (np.abs(sm) < np.abs(o)), o, sm)
        o = gaussian_filter1d(o, sig / 2, mode="nearest")
        # (its ends held where they are clear of the houses: they meet the next way there)
        L = u[-1]
        for end in (0, -1):
            if d0[end] >= 0:
                du = u if end == 0 else L - u
                o *= np.clip(du / REROUTE_END, 0, 1)
        o[~free] = 0
        new = pts + nrm * o[:, None] / s.cell
        d1 = at(new)
        inside1 += float((d1 < 0).sum()) * DS
        biggest = max(biggest, float(np.abs(o).max()))
        # (the line kept every sample where it bends, thinned on the straights: Douglas-Peucker to 5 cm)
        keep = cv2.approxPolyDP(np.round(new * 64).astype(np.int32)[:, None, :], 0.05 / s.cell * 64, False)[:, 0, :] / 64.0
        wy["p"] = keep.astype(np.float64)
        wy["rerouted"] = float(np.abs(o).max())
        moved += 1
    return moved, inside0, inside1, biggest


def _street(s, ways):
    """The streets' coverage on the inlay's grid (0..1, at their widths, supersampled), and per cell the way that owns
    it (index into `ways`, -1 none: the highest rank where two overlap)."""
    h, w = s.h, s.w
    owner = np.full((h, w), -1, np.int32)
    rank = np.full((h, w), -1, np.int32)
    cover = np.zeros((h, w), np.float32)
    for i, wy in enumerate(ways):
        if not wy["drawn"] or (wy["lw"] <= 0 and not wy["area"]):
            continue
        p = wy["p"]
        lo = np.floor(p.min(0) - wy["lw"] - 2).astype(int)
        hi = np.ceil(p.max(0) + wy["lw"] + 2).astype(int)
        c0, r0 = max(lo[0], 0), max(lo[1], 0)
        c1, r1 = min(hi[0], w - 1), min(hi[1], h - 1)
        if c1 < c0 or r1 < r0:
            continue
        bw, bh = c1 - c0 + 1, r1 - r0 + 1
        fine = np.zeros((bh * SUB, bw * SUB), np.uint8)
        # (fine pixel i's centre is cell (i - 1.5) / SUB: each cell's SUB x SUB block is centred on its sample)
        q = np.round(((p - [c0, r0]) * SUB + 1.5) * 16).astype(np.int32)[None]
        if wy["area"]:
            cv2.fillPoly(fine, q, 255, shift=4)
        else:
            cv2.polylines(fine, q, False, 255, max(1, int(round(wy["lw"] / s.cell * SUB))), lineType=cv2.LINE_8, shift=4)
        cov = fine.reshape(bh, SUB, bw, SUB).mean((1, 3)).astype(np.float32) / 255
        win = (slice(r0, r1 + 1), slice(c0, c1 + 1))
        cover[win] = np.maximum(cover[win], cov)
        k = (cov > 0.5) & (RANK[wy["cls"]] > rank[win])
        owner[win][k] = i
        rank[win][k] = RANK[wy["cls"]]
    # (a lane runs from house wall to house wall: never under a roof, never in the lake)
    off = (s.built > 0) | (s.ground < 0.05)
    cover[off] = 0
    owner[off] = -1
    return cover, owner


# ---- THE MATERIALS (his E3: "these streets aren't real streets. They're just kind of bland patches of gravel")
#: material.png's codes (streets-design.md 5.2 point 5): 0 none, 1 asphalt, 2 setts, 3 stone slabs (and concrete),
#: 4 fine gravel, 5 earth, 6 stairs (stone treads), 7 kerb, 8 Rinne (7 and 8 not drawn yet)
ASPHALT, SETTS, SLABS, GRAVEL, EARTH, STAIRS = 1, 2, 3, 4, 5, 6
SURFACE = {"asphalt": ASPHALT, "paved": ASPHALT, "chipseal": ASPHALT,
           "sett": SETTS, "cobblestone": SETTS, "unhewn_cobblestone": SETTS,
           "paving_stones": SLABS, "concrete": SLABS, "concrete:plates": SLABS, "concrete:lanes": SLABS, "stone": SLABS,
           "metal": SLABS, "wood": SLABS,
           "fine_gravel": GRAVEL, "gravel": GRAVEL, "compacted": GRAVEL, "pebblestone": GRAVEL, "sand": GRAVEL,
           "unpaved": EARTH, "ground": EARTH, "dirt": EARTH, "earth": EARTH, "grass": EARTH, "rock": EARTH, "mud": EARTH}
#: the old town (map north, east boxes): its untagged footways are stone slabs, not asphalt
OLD_TOWN = ((-252.0, 332.0), (-360.0, 200.0))
#: THE YARD: the ground round a house is a garden, paved only between it and its street where the two stand within
#: APRON_M of each other (the cells where the house and the street are within APRON_M together)
#: (5 m paved the whole ground between a house and a street 5 m off: in the old town's views wide pale forecourts, "soft
#: cream blobs", the proxy's walk of November 7; a house further off has its garden to the street)
APRON_M = 3.0
APRON_SLACK = 0.8
#: THE DRIVEWAYS (design 1: 135 of Lahn's 354 houses stand past 6 m from any way): a drive DRIVE_W wide from a house
#: of DRIVE_MIN_M2 or more to the nearest street, where it stands more than APRON_M off one and no more than DRIVE_MAX_M,
#: never across another building; outside the old town, on ground under DRIVE_GRADE
DRIVE_W = 2.8
DRIVE_MIN_M2 = 40.0
DRIVE_MAX_M = 45.0
DRIVE_GRADE = 0.2
#: material.png's G: the paved ground's signed distance, 128 on its edge, PAVE_SCALE a metre, less on it
PAVE_SCALE = 25.0


def _old_town(s, c, r):
    n, e = s.n0 + c * s.cell, s.e0 + r * s.cell
    return OLD_TOWN[0][0] <= n <= OLD_TOWN[0][1] and OLD_TOWN[1][0] <= e <= OLD_TOWN[1][1]


def _code(s, wy, d_house):
    """A way's material code: its OSM surface, else by its class (and the old town)."""
    t, cls = wy["tags"], wy["cls"]
    sf = SURFACE.get(t.get("surface", ""))
    if cls == "steps":
        return sf if sf in (EARTH,) else STAIRS
    if sf:
        return sf
    mid = wy["p"][len(wy["p"]) // 2]
    if cls == "pedestrian":
        return SETTS
    if cls == "footway":
        return SLABS if _old_town(s, *mid) else ASPHALT
    if cls == "track":
        return GRAVEL
    if cls == "path":
        c, r = int(np.clip(round(mid[0]), 0, s.w - 1)), int(np.clip(round(mid[1]), 0, s.h - 1))
        return GRAVEL if d_house[r, c] < 30 else EARTH
    return ASPHALT


def _driveways(s, street, d_house):
    """The drives to houses that stand off every way: [(pixel polyline, house id)]."""
    off = (street < 0.5).astype(np.uint8)
    d_s, lab = cv2.distanceTransformWithLabels(off, cv2.DIST_L2, 5, labelType=cv2.DIST_LABEL_PIXEL)
    # each label's street cell
    zr, zc = np.nonzero(off == 0)
    seed = np.zeros((lab.max() + 1, 2), np.int32)
    seed[lab[zr, zc]] = np.stack([zc, zr], -1)
    gy, gx = np.gradient(s.ground, s.cell)
    out = []
    for el, p in s.houses:
        poly = np.asarray(p, np.float64)
        lo = np.floor(poly.min(0)).astype(int) - 2
        hi = np.ceil(poly.max(0)).astype(int) + 2
        if lo[0] < 0 or lo[1] < 0 or hi[0] >= s.w or hi[1] >= s.h:
            continue
        if _old_town(s, *poly.mean(0)):
            continue
        area = 0.5 * abs(np.dot(poly[:, 0], np.roll(poly[:, 1], 1)) - np.dot(poly[:, 1], np.roll(poly[:, 0], 1))) * s.cell ** 2
        if area < DRIVE_MIN_M2:
            continue
        bw, bh = hi[0] - lo[0] + 1, hi[1] - lo[1] + 1
        m = np.zeros((bh, bw), np.uint8)
        cv2.fillPoly(m, np.round((poly - lo) * 16).astype(np.int32)[None], 1, shift=4)
        ring = cv2.dilate(m, np.ones((3, 3), np.uint8)) - m
        rr, cc = np.nonzero(ring)
        if not len(rr):
            continue
        R, C = rr + lo[1], cc + lo[0]
        k = int(np.argmin(d_s[R, C]))
        gap = float(d_s[R[k], C[k]]) * s.cell
        if gap <= APRON_M or gap > DRIVE_MAX_M:
            continue
        a = np.array([C[k], R[k]], np.float64)
        b = seed[lab[R[k], C[k]]].astype(np.float64)
        L = float(np.hypot(*(b - a)))
        # (never across another building; never up a bank)
        u = np.linspace(0, 1, max(2, int(L * 2) + 1))[:, None]
        line = a + (b - a) * u
        li = np.round(line).astype(int)
        own = np.zeros((s.h, s.w), bool)
        own_win = own[lo[1]:hi[1] + 1, lo[0]:hi[0] + 1]
        own_win |= cv2.dilate(m, np.ones((3, 3), np.uint8)) > 0
        crosses = (s.built[li[:, 1], li[:, 0]] > 0) & ~own[li[:, 1], li[:, 0]]
        if crosses.any():
            continue
        zs = s.ground[li[:, 1], li[:, 0]]
        if L > 1 and abs(zs[-1] - zs[0]) / (L * s.cell) > DRIVE_GRADE:
            continue
        out.append((np.stack([a, b]), el.get("id")))
    return out


def _paving(s, ways, street, owner, drives, d_house):
    """material.png: R the material code on the streets and the drives and in the paved ground by them (the nearest
    street's code, out to 12 m), G the paved ground's signed distance (the aprons between the houses and their streets,
    the drives, the squares; PAVE_SCALE a metre, 128 on its edge). Returns (rgb uint8, code, field, the drives' mask)."""
    h, w = s.h, s.w
    codes = np.zeros(len(ways), np.uint8)
    for i, wy in enumerate(ways):
        codes[i] = _code(s, wy, d_house)
    src = np.zeros((h, w), np.uint8)
    on = owner >= 0
    src[on] = codes[owner[on]]
    # the drives (asphalt) and the squares
    dmask = np.zeros((h, w), np.uint8)
    for pl, _ in drives:
        cv2.polylines(dmask, np.round(pl * 16).astype(np.int32)[None], False, 1, max(1, int(round(DRIVE_W / s.cell))), shift=4)
    dmask[(s.built > 0)] = 0
    src[(dmask > 0) & (src == 0)] = ASPHALT
    # (no gravel yards from the orthophoto's bare ground: tried, and round the houses it is a ring 1.5 to 3 m out round
    # nearly every one, the facades leaning out of the photograph, not gravel)
    # the code everywhere near: the nearest source's
    d_src, lab = cv2.distanceTransformWithLabels((src == 0).astype(np.uint8), cv2.DIST_L2, 5, labelType=cv2.DIST_LABEL_PIXEL)
    zr, zc = np.nonzero(src)
    lut = np.zeros(lab.max() + 1, np.uint8)
    lut[lab[zr, zc]] = src[zr, zc]
    code = np.where(d_src <= 12, lut[lab], 0).astype(np.uint8)
    # the paved ground's field (metres, negative on it): the apron, the drives and the squares
    # (the apron is the strip in front of a house's wall facing its street: the cells that lie on the line from their
    # nearest house point to their nearest street point, where those two stand within APRON_M; past the house's
    # corners the line bends and the cell is the garden's)
    d_street, lab_s = cv2.distanceTransformWithLabels((street < 0.5).astype(np.uint8), cv2.DIST_L2, 5, labelType=cv2.DIST_LABEL_PIXEL)
    d_street = d_street * s.cell
    _, lab_h = cv2.distanceTransformWithLabels((s.built == 0).astype(np.uint8), cv2.DIST_L2, 5, labelType=cv2.DIST_LABEL_PIXEL)
    def where(lab, mask):
        zr, zc = np.nonzero(mask)
        lut = np.zeros((lab.max() + 1, 2), np.float32)
        lut[lab[zr, zc]] = np.stack([zc, zr], -1)
        return lut[lab]
    S_at = where(lab_s, street >= 0.5)
    H_at = where(lab_h, s.built > 0)
    gap = np.hypot(*(S_at - H_at).transpose(2, 0, 1)) * s.cell
    apron = np.maximum(d_house + d_street - gap - APRON_SLACK, gap - APRON_M)
    d_drive = cv2.distanceTransform((dmask == 0).astype(np.uint8), cv2.DIST_L2, 5) * s.cell - 0.5
    sq = np.zeros((h, w), np.uint8)
    for i, wy in enumerate(ways):
        if wy["area"]:
            sq[owner == i] = 1
    d_sq = cv2.distanceTransform((sq == 0).astype(np.uint8), cv2.DIST_L2, 5) * s.cell - 0.5
    field = np.minimum.reduce([apron, d_drive, d_sq]).astype(np.float32)
    field = cv2.GaussianBlur(field, (0, 0), 0.7)
    field[s.built > 0] = np.maximum(field[s.built > 0], 0.5)
    rgb = np.zeros((h, w, 3), np.uint8)
    rgb[..., 0] = code
    rgb[..., 1] = np.clip(np.round(128 + field * PAVE_SCALE), 0, 255)
    names = {ASPHALT: "asphalt", SETTS: "setts", SLABS: "slabs", GRAVEL: "gravel", EARTH: "earth", STAIRS: "stairs"}
    st = street > 0.5
    s.log("streets: material by area (m2 of street): " + ", ".join(
        f"{names[k]} {int(((src == k) & st).sum())}" for k in names) +
        f"; paved beside them {int(((field < 0) & ~st).sum())} m2 (drives {len(drives)}, {int(((dmask > 0) & ~st).sum())} m2)")
    return rgb, code, field, dmask


# ---- THE LEVELLING (his E2: "There aren't roads or streets connecting the houses", "You literally cannot walk between
# these houses. They're melted into the cliff"). The 1 m survey smears the retaining wall on one side of a lane and the
# house wall on the other into a ramp through it: Gosaumühlstraße lay 29 % across, the Morton-Weg 55-58 %, the
# Kirchenweg 76 %. A lane is level across; along it the survey's own profile, smoothed; a stair where it is too steep
# to walk, in flights and landings; past its edge the ground as surveyed, so a big difference is a step (a wall's face:
# the fabric bake draws ground that steep as masonry), not a ramp.
#: metres between the profile's samples along a way
DS = 0.5
#: a steep paved track or path is levelled as a ramp, not in flights (lane_stairs._ramp); False: flights, as before
RAMP_PAVED = True
#: the profile along a way: a running median over MEDIAN_M, then a Gaussian of SMOOTH_M
MEDIAN_M = 5.0
SMOOTH_M = 3.0
#: a way steeper than this (p90 of its grade over STEEP_WIN_M) is a stair, as is every highway=steps
STAIR_GRADE = 0.18
STEEP_WIN_M = 6.0
#: a stair's riser where step_count is not tagged, and its flights: a landing LANDING_M long every FLIGHT steps
RISER = 0.17
TREAD_MIN = 0.26
FLIGHT = 12
LANDING_M = 1.5
#: a lower way meets a higher at the junction's height, eased back to its own over JOIN_M
JOIN_M = 8.0
#: beside a street: the ground within the shoulder is eased to the street's level where the survey there differs by
#: no more than WALL_STEP_M; beyond that the step stands where the street ends (a wall, not a ramp)
SHOULDER = {"secondary": 1.5, "primary": 1.5, "tertiary": 1.5, "residential": 1.0, "unclassified": 1.0,
            "living_street": 0.5, "service": 0.75, "pedestrian": 0.5, "track": 0.75, "footway": 0.5, "path": 0.5,
            "steps": 0.5, "cycleway": 0.75}
WALL_STEP_M = 0.4
#: (a bank's width per metre of height, and how near a house a step is a wall instead: metres, full to fading)
BATTER = 1.5
WALL_NEAR_M = (10.0, 20.0)
#: the most a street's level moves the ground, either way (a larger difference is the survey's own fault or a way
#: the bake should not level: left as it is)
MAX_MOVE_M = 3.0
#: only the town's streets are levelled: within TOWN_M[0] of a building, easing out by TOWN_M[1] (the forest's tracks
#: and the paths up the wall keep the survey)
TOWN_M = (40.0, 60.0)
#: the water stair: no change within PROTECT_M[0] of his spot (map east, north), easing in by PROTECT_M[1]
SPOT = (59.34, 264.09)
PROTECT_M = (15.0, 25.0)


def _densify(p, cell):
    """A pixel polyline sampled every DS metres: (points (n, 2) col/row, arc length (n,) metres)."""
    pts, us = [p[0]], [0.0]
    for a, b in zip(p[:-1], p[1:]):
        L = float(np.hypot(*(b - a))) * cell
        if L < 1e-6:
            continue
        k = max(1, int(math.ceil(L / DS)))
        for j in range(1, k + 1):
            pts.append(a + (b - a) * j / k)
            us.append(us[-1] + L / k)
    return np.array(pts), np.array(us)


def _at(g, pts):
    return map_coordinates(g, [pts[:, 1], pts[:, 0]], order=1, mode="nearest")


def _smooth(z, n):
    if len(z) < 3:
        return np.full_like(z, z.mean())
    m = max(1, int(round(MEDIAN_M / DS)) | 1)
    zm = median_filter(z, size=min(m, len(z) | 1 if len(z) % 2 else len(z) - 1), mode="nearest")
    return gaussian_filter1d(zm, SMOOTH_M / DS, mode="nearest")


def _stair(z, u, steps_tag):
    """A stair's profile: the smoothed profile cut into flights of FLIGHT steps, each at one pitch, with a flat landing
    LANDING_M long between them (where the flight's length allows). It keeps the profile's shape at the flights' scale
    (a stair up and over a rise stays one), so it never strays from the ground by more than a flight's bend."""
    L = u[-1]
    tv = float(np.abs(np.diff(z)).sum())
    if L < 2 or tv < 0.5:
        return z, 0
    try:
        n = int(steps_tag)
    except (TypeError, ValueError):
        n = max(2, int(round(tv / RISER)))
    riser = tv / n
    climb = np.concatenate([[0], np.cumsum(np.abs(np.diff(z)))])
    nf = max(1, int(math.ceil(n / FLIGHT)))
    # the landings' middles: where the climb crosses each flight's share
    knots = [float(np.interp(tv * k / nf, climb, u)) for k in range(1, nf)]
    half = LANDING_M / 2
    # (a landing only where the flights either side keep a tread of TREAD_MIN)
    keep = []
    prev = 0.0
    for k, uk in enumerate(knots):
        nxt = knots[k + 1] if k + 1 < len(knots) else L
        if uk - half - prev >= FLIGHT * TREAD_MIN * 0.8 and nxt - uk - half >= FLIGHT * TREAD_MIN * 0.8:
            keep.append(uk)
            prev = uk + half
    # the profile: flat on each landing (at the ground's height at its middle), straight between
    xs, ys = [0.0], [float(z[0])]
    for uk in keep:
        zk = float(np.interp(uk, u, z))
        xs += [uk - half, uk + half]
        ys += [zk, zk]
    xs.append(float(L))
    ys.append(float(z[-1]))
    return np.interp(u, xs, ys), n


def level(s, ways, street, owner, RANK, log, d_house=None):
    """The streets' levels: per way a profile along it, level across it; returns (level h x w NaN off the streets,
    per-way info)."""
    h, w = s.h, s.w
    lev = np.full((h, w), np.nan, np.float64)
    order = sorted(range(len(ways)), key=lambda i: -RANK[ways[i]["cls"]])
    info = {}
    gs = s.ground
    smooth_sq = cv2.GaussianBlur(gs.astype(np.float32), (0, 0), 3.0).astype(np.float64)
    for i in order:
        wy = ways[i]
        own = owner == i
        if not own.any():
            continue
        rr, cc = np.nonzero(own)
        if wy["area"]:
            lev[rr, cc] = smooth_sq[rr, cc]
            info[i] = dict(kind="square")
            continue
        if wy["held"]:
            lev[rr, cc] = gs[rr, cc]
            info[i] = dict(kind="held")
            continue
        pts, u = _densify(wy["p"], s.cell)
        if len(pts) < 2:
            lev[rr, cc] = gs[rr, cc]
            continue
        z0 = _at(gs, pts)
        z = _smooth(z0, len(z0))
        # steep enough for a stair: p90 of the grade over STEEP_WIN_M
        k = max(1, int(round(STEEP_WIN_M / DS)))
        if len(z) > k:
            gr = np.abs(z[k:] - z[:-k]) / (u[k:] - u[:-k])
            p90 = float(np.percentile(gr, 90))
        else:
            p90 = abs(z[-1] - z[0]) / max(u[-1], 1e-3)
        kind = "ramp"
        nsteps = 0
        in_town = d_house is None or float(np.median(d_house[np.clip(np.round(pts[:, 1]).astype(int), 0, h - 1), np.clip(np.round(pts[:, 0]).astype(int), 0, w - 1)])) < TOWN_M[0]
        # (a steep track or path that is paved stays a ramp: lane-stairs builds no treads on it, and as a stair's profile
        # it was cut out of the street mesh and left painted, the Dr.-Friedrich-Morton-Weg between its houses; his
        # review of the branch, H11)
        if in_town and (wy["cls"] == "steps" or (p90 > STAIR_GRADE and wy["cls"] in ("footway", "path", "track", "pedestrian")
                                                 and not (RAMP_PAVED and lane_stairs._ramp(wy)))):
            z, nsteps = _stair(z, u, wy["tags"].get("step_count"))
            kind = "stair" if nsteps else "ramp*"
        # junctions: where this way's centreline runs in a higher way's surface, it takes that way's level there
        pi = np.clip(np.round(pts).astype(int), [0, 0], [w - 1, h - 1])
        held_lv = lev[pi[:, 1], pi[:, 0]]
        anc = np.nonzero(np.isfinite(held_lv) & (owner[pi[:, 1], pi[:, 0]] != i))[0]
        if len(anc):
            delta = held_lv[anc] - z[anc]
            # nearest anchor by arc length, tapered over JOIN_M
            j = np.searchsorted(u[anc], u)
            j0, j1 = np.clip(j - 1, 0, len(anc) - 1), np.clip(j, 0, len(anc) - 1)
            d0, d1 = np.abs(u - u[anc][j0]), np.abs(u - u[anc][j1])
            near = np.where(d0 <= d1, j0, j1)
            dist = np.minimum(d0, d1)
            z = z + delta[near] * np.clip(1 - dist / JOIN_M, 0, 1)
        tree = cKDTree(pts)
        _, nn = tree.query(np.stack([cc, rr], -1).astype(np.float64))
        lev[rr, cc] = z[nn]
        info[i] = dict(kind=kind, p90=p90, steps=nsteps, L=float(u[-1]), in_town=bool(in_town))
        if kind == "stair":
            # (its profile as levelled, for its treads: island_high_places_lane_stairs.py)
            info[i].update(pts=pts, u=u, z=z)
    return lev, info


def apply(s, ways, street, owner, lev, log, d_house=None):
    """The graded ground: the streets at their level, the shoulders eased in where the step is small, a wall step where
    it is not; never under a roof, in the lake, or by his stair."""
    h, w = s.h, s.w
    plain = s.ground
    on = np.isfinite(lev)
    # the level spread to every cell of the street's coverage and the cells beside it: the nearest owned cell's
    d, lab = cv2.distanceTransformWithLabels((~on).astype(np.uint8), cv2.DIST_L2, 5, labelType=cv2.DIST_LABEL_PIXEL)
    zr, zc = np.nonzero(on)
    lut_lv = np.zeros(lab.max() + 1)
    lut_lv[lab[zr, zc]] = lev[zr, zc]
    lut_sh = np.zeros(lab.max() + 1)
    sh_cls = np.array([SHOULDER.get(wy["cls"], 0.5) for wy in ways])
    lut_sh[lab[zr, zc]] = sh_cls[owner[zr, zc]]
    near_lv = lut_lv[lab]
    near_sh = lut_sh[lab]
    d = d * s.cell
    move = near_lv - plain
    ok = np.abs(move) <= MAX_MOVE_M
    # on the street (its coverage), and over the shoulder where the step is small
    cov = np.clip(street * 4, 0, 1)
    sh = np.clip(1 - d / np.maximum(near_sh, 1e-3), 0, 1) * (np.abs(move) <= WALL_STEP_M) * (d > 0)
    # (away from the houses a way on a slope is cut into it and built up below it: the ground beside it eased to its
    # level over a bank BATTER wide for every metre of height, not a wall's step; walls are the town's, within
    # WALL_NEAR_M of a house)
    if d_house is not None:
        wall_k = np.clip((WALL_NEAR_M[1] - d_house) / (WALL_NEAR_M[1] - WALL_NEAR_M[0]), 0, 1)
        reach = near_sh + np.abs(move) * BATTER
        bank = np.clip(1 - d / np.maximum(reach, 1e-3), 0, 1) * (d > 0) * (1 - wall_k)
        sh = np.maximum(sh, bank)
    wgt = np.where(on, 1.0, np.maximum(cov, sh * sh * (3 - 2 * sh)))
    wgt *= ok
    # never under a roof or in the lake
    wgt[(s.built > 0) | (plain < 0.05)] = 0
    # his stair and spot
    rr, cc = np.mgrid[0:h, 0:w]
    de = s.e0 + rr * s.cell - SPOT[0]
    dn = s.n0 + cc * s.cell - SPOT[1]
    dd = np.hypot(de, dn)
    t = np.clip((dd - PROTECT_M[0]) / (PROTECT_M[1] - PROTECT_M[0]), 0, 1)
    prot = t * t * (3 - 2 * t)
    wgt *= prot
    if d_house is not None:
        t = np.clip((d_house - TOWN_M[0]) / (TOWN_M[1] - TOWN_M[0]), 0, 1)
        wgt *= 1 - t * t * (3 - 2 * t)
    g = plain + move * wgt
    # (never into the lake)
    g = np.where((wgt > 0) & (plain >= 0.05) & (g < 0.06), np.maximum(plain, 0.06), g)
    return g, wgt, near_lv, d


def grade(s):
    """The streets levelled into the inlay's ground. `s` (fabric.bake's SimpleNamespace): ground (the stair's carve of
    the survey, metres over the lake, h x w, row r map east e0 + r * cell, column c map north n0 + c * cell), survey (the
    survey uncarved), built (uint8, 255 under a building), cell, e0, n0, w, h, d (the inlay's folder), meta (its
    heights.json, to add `layers` to), ways [(OSM element, pixel polyline (col, row))], houses [(OSM element, pixel
    polygon)], stair (stair.json's doc), log. Returns a dict: `ground` the graded heights (never above the survey where a
    house stands; unchanged within the water stair's reach), `street` (float32 0..1, the streets' surfaces at their
    widths) and `level` (float32, the street's surface height where street > 0, NaN elsewhere) for the seat pass."""
    ways = _ways(s)
    moved, in0, in1, big = _reroute(s, ways)
    s.log(f"streets: the house wins: {moved} ways moved off the houses (at most {big:.1f} m); their lines inside a house "
          f"{in0:.0f} m before, {in1:.0f} m after (tunnels and passages under houses held)")
    street, owner = _street(s, ways)
    d_house = cv2.distanceTransform((s.built == 0).astype(np.uint8), cv2.DIST_L2, 5) * s.cell
    drives = _driveways(s, street, d_house)
    rgb, code, field, dmask = _paving(s, ways, street, owner, drives, d_house)
    cv2.imwrite(str(s.d / "material.png"), rgb[..., ::-1])
    s.meta.setdefault("layers", {})["material.png"] = (
        "8-bit RGB, same grid (pipeline/island_high_places_streets.py): R the material code on the streets, the drives and "
        "the paved ground by them (the nearest street's, out to 12 m; 0 beyond): 1 asphalt, 2 setts, 3 stone slabs, "
        "4 fine gravel, 5 earth, 6 stairs; G the paved ground beside the streets (the aprons between a house and its "
        f"street, the drives, the squares) as a signed distance, 128 on its edge, {PAVE_SCALE:.0f} a metre, "
        "less on it")
    lev, info = level(s, ways, street, owner, RANK, s.log, d_house)
    ground, wgt, near_lv, dist = apply(s, ways, street, owner, lev, s.log, d_house)
    # the stairs as treads on their own profiles and the lanes' railings over their falls (stairs.json, lane-rails.json:
    # island_high_places_lane_stairs.py); the ground under each tread fitted to it (`level`, the height a house's floor
    # meets its street at, stays the levelling's own)
    fitted = lane_stairs.export(s, ways, info, street, owner, ground, wgt, d_house, _densify)
    # (the drives are streets for the seat pass: a house's floor meets its drive; on Lahn's flat ground they keep the
    # survey's height)
    street = np.maximum(street, ((dmask > 0) & (s.built == 0) & (s.ground >= 0.05)).astype(np.float32))
    level_out = np.where(street > 0, ground, np.nan).astype(np.float32)
    kinds = {}
    for v in info.values():
        kinds[v["kind"]] = kinds.get(v["kind"], 0) + 1
    moved = np.abs(ground - s.ground)
    on = street > 0.5
    # a wall step: a cell beside a street whose ground stands more than WALL_STEP_M off the street's level
    beside = (cv2.dilate(on.astype(np.uint8), np.ones((3, 3), np.uint8)) > 0) & ~on & (s.built == 0) & (s.ground >= 0.05)
    # (beside a street that was levelled, off the ground the level did not reach; `new` where the survey's own step there
    # was under WALL_STEP_M)
    lev_on = cv2.dilate((on & (wgt > 0.99)).astype(np.uint8), np.ones((3, 3), np.uint8)) > 0
    steps = beside & lev_on & (np.abs(ground - near_lv) > WALL_STEP_M)
    new = steps & (np.abs(s.ground - near_lv) <= WALL_STEP_M + 0.3)
    s.log(f"streets: {len(ways)} ways, {int(on.sum())} m2 of street surface; levelled {kinds.get('ramp', 0)} as ramps, "
          f"{kinds.get('stair', 0)} as stairs, {kinds.get('square', 0)} squares, {kinds.get('held', 0)} held (bridges, "
          f"raised); the ground moved on {int((moved > 0.1).sum())} m2 (on the streets median {np.median(moved[on]):.2f} m, "
          f"p90 {np.percentile(moved[on], 90):.2f}, max {moved[on].max():.2f}); beside them {int(steps.sum())} m2 stand more than "
          f"{WALL_STEP_M} m off the street's level (a wall step), {int(new.sum())} m2 of them made by the levelling")
    return {"ground": fitted, "street": street, "level": level_out, "owner": owner, "material": code,
            # (for the streets' own surfaces, pipeline/island_high_places_street_mesh.py)
            "ways": ways, "info": info, "drives": drives, "d_house": d_house}
