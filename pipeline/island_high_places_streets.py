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

from . import island_high_places as hp

#: the ways that are streets (OSM highway); everything else in reach (platforms, proposed ways) is left alone
CLASSES = ("secondary", "tertiary", "primary", "unclassified", "residential", "living_street", "pedestrian", "service",
           "track", "footway", "path", "steps", "cycleway")
#: which way's height a junction takes: the higher rank (squares first, then the roads, the lanes, footways, stairs)
RANK = {"pedestrian": 9, "primary": 8, "secondary": 8, "tertiary": 7, "unclassified": 6, "residential": 6,
        "living_street": 5, "service": 4, "track": 3, "cycleway": 3, "footway": 2, "path": 1, "steps": 0}
#: the street raster is worked at 1/SUB of a cell
SUB = 4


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
        tunnel = t.get("tunnel") in ("yes", "building_passage", "avalanche_protector")
        try:
            layer = float(t.get("layer", 0))
        except ValueError:
            layer = 0.0
        area = t.get("area") == "yes" and len(p) >= 4
        out.append(dict(p=np.asarray(p, np.float64), tags=t, cls=cls, width=_width(t), area=area,
                        held=bool(tunnel) or t.get("bridge") not in (None, "no") or layer > 0,
                        drawn=not tunnel, id=el.get("id")))
    return out


def _street(s, ways):
    """The streets' coverage on the inlay's grid (0..1, at their widths, supersampled), and per cell the way that owns
    it (index into `ways`, -1 none: the highest rank where two overlap)."""
    h, w = s.h, s.w
    owner = np.full((h, w), -1, np.int32)
    rank = np.full((h, w), -1, np.int32)
    cover = np.zeros((h, w), np.float32)
    for i, wy in enumerate(ways):
        if not wy["drawn"] or (wy["width"] <= 0 and not wy["area"]):
            continue
        p = wy["p"]
        lo = np.floor(p.min(0) - wy["width"] - 2).astype(int)
        hi = np.ceil(p.max(0) + wy["width"] + 2).astype(int)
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
            cv2.polylines(fine, q, False, 255, max(1, int(round(wy["width"] / s.cell * SUB))), lineType=cv2.LINE_8, shift=4)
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
APRON_M = 5.0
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


def grade(s):
    """The streets levelled into the inlay's ground. `s` (fabric.bake's SimpleNamespace): ground (the stair's carve of
    the survey, metres over the lake, h x w, row r map east e0 + r * cell, column c map north n0 + c * cell), survey (the
    survey uncarved), built (uint8, 255 under a building), cell, e0, n0, w, h, d (the inlay's folder), meta (its
    heights.json, to add `layers` to), ways [(OSM element, pixel polyline (col, row))], houses [(OSM element, pixel
    polygon)], stair (stair.json's doc), log. Returns a dict: `ground` the graded heights (never above the survey where a
    house stands; unchanged within the water stair's reach), `street` (float32 0..1, the streets' surfaces at their
    widths) and `level` (float32, the street's surface height where street > 0, NaN elsewhere) for the seat pass."""
    ways = _ways(s)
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
    # (the drives are streets for the seat pass: a house's floor meets its drive)
    street = np.maximum(street, ((dmask > 0) & (s.built == 0) & (s.ground >= 0.05)).astype(np.float32))
    ground = s.ground
    level = np.where(street > 0, ground, np.nan).astype(np.float32)
    s.log(f"streets: {len(ways)} ways, {(street > 0.5).sum()} m2 of street surface (not yet levelled)")
    return {"ground": ground, "street": street, "level": level, "owner": owner, "material": code}
