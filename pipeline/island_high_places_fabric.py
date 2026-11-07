"""The town's own ground inside High places' village inlay: where the steep ground between the houses is a garden bank
or a retaining wall, not the mountain's bare rock (Jack, November 6, N55: "the mountain is eating the town").

Why. The survey's rock rule (island_high_places.py: steep ground with no canopy is bare rock) is right on the wall
above the town and wrong inside it: round the houses the canopy is cleared (near_built, so a roof never reads as a
tree), so every steep yard, garden bank and retaining wall between the houses came out as the cliffs' pale limestone,
and from the water the town looked swallowed by its mountain. Hallstatt's steep ground among its houses is gardens and
wooded banks (his setup photograph 0428-002: the bank by his tripod is bushes and ivy to the water) and masonry: the
1 m terrain model smears every retaining wall and every house's lake wall into a ramp of 55 to 85 degrees.

What. One 8-bit raster on the inlay's grid, `fabric.png` (grey; the island reads it into the inlay's light texture's
blue channel, cut.ts), coded as one value so a single bilinear read carries both:
    0           the mountain's own ground (the rock rule stands)
    1..128      the town's fabric, rising to 128 within FABRIC_M of a building or a street: steep ground is a bank of
                grass and scrub, never bare rock
    129..255    masonry: the fabric's ground steeper than WALL_DEG, a retaining wall's face (the town's stone)
Water is 0. The file is written beside the inlay's own (bowl-village/inlay/fabric.png); nothing else changes.

    pipeline/.venv/bin/python -m pipeline.island_high_places_fabric [--public <site/public>]
"""
import argparse
import json
import math
from types import SimpleNamespace
from pathlib import Path

import cv2
import numpy as np

from . import island_high_places as hp
from . import island_high_places_ortho as ortho
from . import island_high_places_stair as stair
from . import island_high_places_streets as streets
from . import island_high_places_seat as seat
from . import island_high_places_street_mesh as street_mesh

#: metres from a building's footprint or a street's centreline that are wholly the town's fabric
FABRIC_M = 12.0
#: and the fade beyond it to the mountain's own ground
FADE_M = 8.0
#: a street counts as the town's fabric within this many metres of a building
STREET_NEAR_M = 30.0
#: ground in the fabric steeper than this is a wall's face (a soil bank stands up to about 45-50 degrees; the survey
#: smears a vertical wall into 60-85)
WALL_DEG = 58.0
#: steep ground whose steep zone is wider than twice this is a rock face, not a wall
WALL_HALF_M = 2.0
#: the bed under his tripod: metres under the lake, flat out to the first radius, back to the survey by the second
TRIPOD_BED = -0.40
TRIPOD_R = (1.9, 3.0)
#: a broad steep zone with less height than this inside the town is the town's masonry or a bank (Maria am Berg's
#: terrace, the yards stepped up the slope), not the mountain's face; the face behind the upper town stands 66 m
FACE_SPAN_M = 30.0
#: a narrow steep bank more than this far under the wall's top is the bank's own planting, not masonry: a retaining
#: wall holds a terrace a few metres; the 8-9 m bank below Gosaumühlstraße is bushes and ivy (0428-002)
WALL_TALL_M = 3.0
#: the town's broad steep zones (not green on the photograph) are written at most this much of a wall's face: ground.ts
#: draws masonry only over 0.35 (a garden bank under), so a whole steep hillside is not clad in stone
BROAD_WALL = 0.3
#: steep or rock-ruled ground within this many metres of a house is its garden or bank, never the mountain's bare rock
#: (eased out over 5 m more; 0: the photograph's green alone decides, as before)
HOUSE_GARDEN_M = 10.0
#: street widths (metres) by OSM class, for the raster
WIDTH = {"primary": 7, "secondary": 6, "tertiary": 6, "residential": 5, "unclassified": 5, "service": 4,
         "living_street": 4, "pedestrian": 4, "footway": 2.5, "path": 2, "steps": 2, "track": 3, "cycleway": 2.5}
#: THE BANKS (November 6, after the proxy's walk). A steep bank whose relief within WALL_REACH_PX is more than this is
#: planted whole: its top WALL_TALL_M are not a wall's face (the bank under Gosaumühlstraße by his stair, 8-9 m: the
#: grey band along its top drew the teeth). A terrace's retaining wall stands a few metres.
BANK_TALL_M = 6.0
#: roads.png: each street's surface at its own width (OSM `width`, else the survey bake's ROAD_M by class), never on
#: ground steeper than this (the lane's edge is the bank's top, not the OSM line's half width out over it), as a
#: signed distance to its edge: 128 on the edge, ROAD_SCALE a metre, less on the street
ROAD_STEEP_DEG = 45.0
ROAD_SCALE = 25.0
#: rails.json: Gosaumühlstraße's railing on its lake side, where the ground falls more than RAIL_DROP_M within 1.5 m
#: of its edge (the Commons photographs of 17.05.2019 by Gosaumühlstraße 67-69 and 79: a galvanised railing on a low
#: concrete kerb along the lane's lake side over the bank and its walls)
RAIL_STREET = "Gosaumühlstraße"
RAIL_DROP_M = 1.6


def bake(public: Path, log=print):
    d = public / "_islands" / "high-places" / "bowl-village" / "inlay"
    meta = json.loads((d / "heights.json").read_text())
    w, h = meta["width"], meta["height"]
    # the survey's own heights (kept the first time: the stair's carve below is made from them every time)
    orig = d / "heights.orig.bin"
    if not orig.exists():
        orig.write_bytes((d / "heights.bin").read_bytes())
    raw = np.fromfile(orig, dtype="<u2").reshape(h, w)
    ground = meta["min_m"] + raw.astype(np.float64) * (meta["max_m"] - meta["min_m"]) / 65535
    outer = json.loads((d.parent / "heights.json").read_text())["inlay"]
    e0, n0 = outer["extent_map_m"]["east"][0], outer["extent_map_m"]["north"][0]
    cell = meta["cell_m"][0]
    # the inlay's grid: row r is map east e0 + r, column c is map north n0 + c (row 0 its far edge, -z; world
    # x = north + 1200, z = east + 200 on bowl-village; samples on the border)
    def px(e, n):
        return np.stack([(np.asarray(n) - n0) / cell, (np.asarray(e) - e0) / cell], -1)

    sub = 4
    built = np.zeros((h, w), np.uint8)
    street = np.zeros((h, w), np.uint8)
    ways = []   # (pixel polyline, width in metres, name): the streets at their own widths, for roads.png and the rail
    osm_ways = []    # (OSM element, pixel polyline): every highway in reach, tunnels and areas too (streets.grade)
    houses = []      # (OSM element, pixel polygon): every building in reach (seat.seat)
    for el in hp.load_osm():
        if el.get("type") != "way" or not el.get("geometry"):
            continue
        t = el.get("tags", {})
        xy = np.array([hp.ll_to_xy(g["lat"], g["lon"]) for g in el["geometry"]])
        p = px(xy[:, 0], xy[:, 1])
        if not ((p[:, 0] > -50) & (p[:, 0] < w + 50) & (p[:, 1] > -50) & (p[:, 1] < h + 50)).any():
            continue
        q = np.round(p * (1 << sub)).astype(np.int32)[None]
        underground = str(t.get("layer", "0")).strip().startswith("-") or el.get("id") in streets.UNDER_IDS
        if "building" in t and len(p) >= 4:
            cv2.fillPoly(built, q, 255, shift=sub)
            houses.append((el, p))
        # (a way under the ground is not on it: layer < 0 with no tunnel tag, and the two parking aisles on the tunnel's
        # line, streets.UNDER_IDS; the proxy's walk of Nov 7)
        elif t.get("highway") in WIDTH and t.get("tunnel") not in ("yes", "building_passage") and not underground:
            cv2.polylines(street, q, False, 255, max(1, int(round(WIDTH[t["highway"]] / cell))), shift=sub)
        if "highway" in t and "building" not in t:
            osm_ways.append((el, p))
        if "highway" in t and "building" not in t and t.get("tunnel") not in ("yes", "building_passage") and t.get("area") != "yes" and not underground:
            try:
                wm = float(str(t.get("width", "")).replace(",", ".").split()[0])
            except (ValueError, IndexError):
                wm = hp.ROAD_M.get(t["highway"], 0.0)
            if wm > 0:
                ways.append((p, wm, t.get("name", "")))
    # the steps he went down to the water (island_high_places_stair.py): designed on the survey's ground, then carved
    def ground_at(e, n):
        r, c = (e - e0) / cell, (n - n0) / cell
        r0, c0 = int(np.clip(math.floor(r), 0, h - 2)), int(np.clip(math.floor(c), 0, w - 2))
        fr, fc = r - r0, c - c0
        v = ground[r0:r0 + 2, c0:c0 + 2]
        return float(v[0, 0] * (1 - fr) * (1 - fc) + v[0, 1] * (1 - fr) * fc + v[1, 0] * fr * (1 - fc) + v[1, 1] * fr * fc)
    def built_at(e, n):
        r, c = int(round((e - e0) / cell)), int(round((n - n0) / cell))
        return bool(0 <= r < h and 0 <= c < w and built[r, c])
    # (his stair as he approved it, November 6: pinned, so a bake of a wider inlay, whose survey heights round a few
    # millimetres differently, cannot move a corner of it and the railing's end post off its carve; the design runs
    # only when the pinned file is gone)
    pinned = Path(__file__).with_name("island_high_places_stair.pinned.json")
    sdoc = json.loads(pinned.read_text()) if pinned.exists() else stair.design(ground_at, built_at, log)
    carved = ground.copy()
    for e, n, y, half in stair.footprint(sdoc):
        rr = int(math.ceil(half / cell)) + 1
        r0, c0 = int(round((e - e0) / cell)), int(round((n - n0) / cell))
        for r in range(r0 - rr, r0 + rr + 1):
            for c in range(c0 - rr, c0 + rr + 1):
                if 0 <= r < h and 0 <= c < w and math.hypot((r - r0) * cell, (c - c0) * cell) <= half + 0.5 * cell:
                    carved[r, c] = min(carved[r, c], y - 0.06)
    # the water his tripod stands in (where-i-stood, November 6: the Befree's legs at their 54 degree stop need the bed
    # about 0.35 m under the lake within 0.5 m of the column, and the survey's bed there rises from 0.33 m under the lens
    # to 0.15 m on the bank's side; his IMG_1917 has the legs at a moderate angle in clear water): a shallow hollow,
    # TRIPOD_BED deep out to TRIPOD_R[0] from the lens, easing back to the survey by TRIPOD_R[1] (wide enough that the
    # ground's 2 m drawn vertices round the column are as deep), never raising the bed
    le, ln = stair.LENS
    for r in range(h):
        for c in range(w):
            dd = math.hypot(e0 + r * cell - le, n0 + c * cell - ln)
            if dd < TRIPOD_R[1]:
                t = min(max((dd - TRIPOD_R[0]) / (TRIPOD_R[1] - TRIPOD_R[0]), 0.0), 1.0)
                s = t * t * (3 - 2 * t)
                carved[r, c] = min(carved[r, c], TRIPOD_BED * (1 - s) + carved[r, c] * s)
    log(f"stair: carved {(carved < ground - 0.01).sum()} m2, deepest {np.max(ground - carved):.2f} m")
    (d / "stair.json").write_text(json.dumps(sdoc, indent=1) + "\n")
    survey = ground   # (uncarved: the streets' surface and the rail are read from the survey's own ground)
    # THE STREETS AND THE SEATS (November 7, his night review E1-E5: the houses "sunk into the ground", no streets
    # between them): the streets levelled first (island_high_places_streets.py), then every house's ground seated on
    # its floor round it (island_high_places_seat.py), each from the carved survey on every run. The ground before
    # each goes beside heights.bin for the island's switches (cut.ts: `?streets=0` heights-plain.bin, the stair's carve
    # alone; `?seat=0` heights-streets.bin, the streets without the seats).
    plain = carved
    shape = SimpleNamespace(ground=carved, survey=survey, built=built, cell=cell, e0=e0, n0=n0, w=w, h=h, d=d,
                            meta=meta, ways=osm_ways, houses=houses, stair=sdoc, log=log)
    st = streets.grade(shape)
    graded = st.get("ground", carved)
    shape.ground = graded
    carved, seat_wall = seat.seat(shape, st)
    ground = carved
    def enc(g):
        return np.clip(np.round((g - meta["min_m"]) / (meta["max_m"] - meta["min_m"]) * 65535), 0, 65535).astype("<u2")
    # the streets as built things (island_high_places_street_mesh.py, his morning review M13): their mesh, and the ground
    # fitted under it into heights.bin; the seated ground before that in heights-seated.bin (`?streetmesh=0`), and the
    # fabric below read from it as before
    fitted = ground
    if street_mesh.MESH:
        fitted, _ = street_mesh.bake(shape, st, ground)
        # (and the funicular's deck out of the mountain: the ground cut under it, its corridor drawn at 1 m)
        fitted, rl = street_mesh.funicular_cut(shape, fitted)
        meta["refine_lines"] = [rl]
        enc(ground).tofile(d / "heights-seated.bin")
    enc(fitted).tofile(d / "heights.bin")
    enc(plain).tofile(d / "heights-plain.bin")
    enc(graded).tofile(d / "heights-streets.bin")
    water = ground < 0.05
    # a street is the town's only among its houses (the forest's tracks and the zigzag paths up the wall are not)
    near = cv2.distanceTransform((built == 0).astype(np.uint8), cv2.DIST_L2, 5) * cell < STREET_NEAR_M
    town = ((built > 0) | ((street > 0) & near)).astype(np.uint8)
    dist = cv2.distanceTransform(1 - town, cv2.DIST_L2, 5) * cell
    fabric = np.clip(1 - (dist - FABRIC_M) / FADE_M, 0, 1)
    fabric = cv2.GaussianBlur(fabric.astype(np.float32), (0, 0), 1.5)
    gy, gx = np.gradient(ground, cell)
    slope = np.degrees(np.arctan(np.hypot(gx, gy)))
    # what the ground is covered with from above (basemap.at's orthophoto: island_high_places_ortho.py): green where
    # there are leaves or grass, bare where there is stone. It overrules the survey's rock rule in the inlay (November
    # 6, the proxy's walk: pale limestone left beside Maria am Berg and up the slope behind Gosaumühlstraße, where the
    # photograph is gardens and wooded bank).
    _, green, bare = ortho.cover(meta, log)
    green = green.astype(np.float64)
    # a wall is narrow: the survey smears it over a metre or three between two flatter terraces. Steep ground wider
    # than that is a rock face if it is tall (the mountain's face behind the upper town), the town's masonry or a bank
    # if it is not (Maria am Berg's terrace, the yards stepped up the slope)
    sharp = (slope > WALL_DEG - 4).astype(np.uint8)
    inner = cv2.distanceTransform(sharp, cv2.DIST_L2, 5) * cell           # metres to the steep zone's edge
    half = cv2.dilate(inner, cv2.getStructuringElement(cv2.MORPH_ELLIPSE, (7, 7)))  # the zone's half width near here
    face = np.clip((half - WALL_HALF_M) / 1.5, 0, 1) * sharp                # a broad face
    nz, lab, _, _ = cv2.connectedComponentsWithStats(sharp, connectivity=8)
    span = np.zeros(nz)
    for i in range(1, nz):
        k = lab == i
        if k.sum() >= 4:
            span[i] = ground[k].max() - ground[k].min()
    tall = (span[lab] >= FACE_SPAN_M) & (sharp > 0)
    face_mtn = face * tall                                                  # the mountain's own face: rock
    face_town = face * ~tall                                                # the town's: masonry, or a bank where green
    face_mtn = cv2.GaussianBlur(cv2.dilate(face_mtn.astype(np.float32), np.ones((3, 3), np.uint8)), (0, 0), 1.5)
    face_town = cv2.GaussianBlur(cv2.dilate(face_town.astype(np.float32), np.ones((3, 3), np.uint8)), (0, 0), 1.0)
    # (GARDENS BY THE HOUSES, November 7, the proxy's third walk, his E5: blue-grey rubble on the slopes beside the house
    # left of Maria am Berg and right of the church: within HOUSE_GARDEN_M of a house the steep ground is its garden or
    # bank whatever the steep zone it belongs to and whatever the photograph's colour under the trees' shade; the
    # mountain's bare face and the rock rule hold only farther out. 0: as before)
    dh = cv2.distanceTransform((built == 0).astype(np.uint8), cv2.DIST_L2, 5) * cell
    by_house = np.clip(1 - (dh - HOUSE_GARDEN_M) / 5.0, 0, 1) if HOUSE_GARDEN_M > 0 else np.zeros_like(dh)
    face_mtn = face_mtn * (1 - by_house)
    fabric = fabric * (1 - np.clip(face_mtn * 1.5, 0, 1) * (1 - green))
    # outside the fabric too: where the rock rule would stand (cover R, or steep with no surveyed canopy) and the
    # photograph is green, the ground is a bank (grass, scrub), not the cliff's bare skin
    cov = cv2.imread(str(d / "cover.png"), cv2.IMREAD_COLOR)[..., 2].astype(np.float64) / 255
    can = cv2.imread(str(d / "canopy.png"), cv2.IMREAD_GRAYSCALE).astype(np.float64) * 0.25
    ruled = np.maximum(np.clip((cov - 0.25) / 0.45, 0, 1), (slope > 38) * (can < 2.0))
    planted = cv2.GaussianBlur((ruled * np.maximum(np.clip((green - 0.35) / 0.3, 0, 1), by_house)).astype(np.float32), (0, 0), 1.5)
    town_fab = fabric                                                       # masonry only in the town's own fabric
    fabric = np.maximum(fabric, planted * (1 - face_mtn * (1 - green)))
    # a wall's face: steep and narrow, in the fabric, not under a roof (the house's own walls stand there), and no
    # more than WALL_TALL_M under its top: a retaining wall holds a terrace a few metres; a steep bank taller than that
    # is the bank's own planting below the wall (the 8-9 m bank below Gosaumühlstraße: bushes and ivy, 0428-002; the
    # orthophoto cannot see it, its 3-4 m lie under the road's edge from above)
    top = cv2.dilate(ground.astype(np.float32), cv2.getStructuringElement(cv2.MORPH_ELLIPSE, (9, 9)))
    deep = np.clip((top - ground - WALL_TALL_M) / 1.5, 0, 1)
    # (THE TERRACES' WALLS, November 7, the proxy's second walk: "whole hillsides between houses clad in wall": a wall
    # is narrow, so steep ground in a broad steep zone is not one; and the broad zones below are written at BROAD_WALL
    # at most, which ground.ts draws as a garden bank and `?wallface=old` faintly as before)
    wall = np.clip((slope - WALL_DEG) / 8.0, 0, 1) * np.clip(town_fab * 2 - 1, 0, 1) * (built == 0) * (1 - deep) * (1 - face)
    # (and none at the top of a bank taller than BANK_TALL_M: it is planted from the lane to its foot)
    bot = -cv2.dilate(-ground.astype(np.float32), cv2.getStructuringElement(cv2.MORPH_ELLIPSE, (9, 9)))
    tallbank = np.clip((top - bot - BANK_TALL_M) / 1.5, 0, 1)
    walled = float((wall > 0.5).sum())
    wall = wall * (1 - tallbank)
    log(f"banks: {walled - (wall > 0.5).sum():.0f} of {walled:.0f} m2 of narrow wall face at the top of a bank taller "
        f"than {BANK_TALL_M:.0f} m planted instead")
    # and the town's broad steep zones where the photograph is not green, whole: masonry (Maria am Berg's terrace)
    wall = np.maximum(wall, BROAD_WALL * face_town * np.clip(town_fab * 2 - 1, 0, 1) * (built == 0) * (1 - green))
    # (and the steps the streets and the seats made: a retaining wall's face, wherever they stand)
    narrow_m2 = int((wall > 0.5).sum() * cell * cell)
    wall = np.maximum(wall, seat_wall * (built == 0))
    log(f"walls: {narrow_m2} m2 from the steep narrow rule and the broad zones, {int((seat_wall * (built == 0) > 0.5).sum() * cell * cell)} m2 "
        f"of the seats' and streets' steps, {int((wall > 0.5).sum() * cell * cell)} m2 together")
    wall = cv2.GaussianBlur(wall.astype(np.float32), (0, 0), 0.7)
    code = np.where(wall > 0.02, 128 + wall * 127, fabric * 128)
    code[water] = 0
    out = np.clip(np.round(code), 0, 255).astype(np.uint8)
    cv2.imwrite(str(d / "fabric.png"), out)
    # the streets' crisp edges, and the railing over the bank along Gosaumühlstraße
    # (on the survey as before, but where the streets and the seats moved it: the stair's carve stays out of the rail's reading)
    sdf, road4, ground4 = _roads(np.where(np.abs(ground - plain) > 1e-6, ground, survey), ways, cell, log)
    cv2.imwrite(str(d / "roads.png"), np.clip(np.round(128 + sdf * ROAD_SCALE), 0, 255).astype(np.uint8))
    meta.setdefault("layers", {})["roads.png"] = (
        "8-bit grey, same grid (pipeline/island_high_places_fabric.py): the signed distance to the nearest street's "
        f"edge, 128 on it, {ROAD_SCALE:.0f} a metre, less on the street; each street at its OSM width (else the class's), "
        f"never on ground steeper than {ROAD_STEEP_DEG:.0f} degrees")
    rails = _rails(ways, road4, ground4, built, cell, sdoc, e0, n0, log)
    (d / "rails.json").write_text(json.dumps({
        "$comment": "Written by pipeline/island_high_places_fabric.py (the railing's line from the survey and OSM, "
                    "not surveyed); do not edit by hand.",
        "street": RAIL_STREET, "says": "runs of [east, north, y]: the lane's lake-side edge where the ground falls "
        f"more than {RAIL_DROP_M} m within 1.5 m of it", "runs": rails}, indent=1) + "\n")
    meta.setdefault("layers", {})["seats.json"] = (
        "each house's floor, OSM id -> metres over the lake (pipeline/island_high_places_seat.py): town.ts counts its "
        "storeys from it")
    meta.setdefault("layers", {})["fabric.png"] = (
        "8-bit grey, same grid (pipeline/island_high_places_fabric.py): 0 the mountain's ground; 1-128 the town's "
        f"fabric (within {FABRIC_M:.0f} m of a building or street, fading over {FADE_M:.0f} m): steep ground is a garden bank, "
        f"not rock; 129-255 a wall's face (the fabric's ground steeper than {WALL_DEG:.0f} degrees, off the roofs)")
    (d / "heights.json").write_text(json.dumps(meta, indent=2, ensure_ascii=False) + "\n")
    steep = slope > 37
    log(f"fabric: ortho green {np.mean(green > 0.5) * 100:.0f}% of the inlay; planted (rock rule overruled) "
        f"{(planted > 0.5).sum()} m2; town faces {(face_town > 0.5).sum()} m2, mountain faces {(face_mtn > 0.5).sum()} m2")
    log(f"fabric: {(fabric > 0.5).mean() * 100:.0f}% of the inlay is the town's fabric; of its steep ground "
        f"(>37 deg, {(steep & (fabric > 0.5)).sum()} m2) {((wall > 0.5) & steep).sum()} m2 is wall")
    return out


def _roads(ground, ways, cell, log, s=4):
    """The streets' surface as a signed distance on the inlay's grid (metres, negative on a street), worked at 1/s of
    a cell: each street drawn at its own width, cut back where the ground is steeper than ROAD_STEEP_DEG. Also
    returns the fine mask and the fine ground (for the rail)."""
    h, w = ground.shape
    H4, W4 = s * (h - 1) + 1, s * (w - 1) + 1
    mx = np.tile((np.arange(W4, dtype=np.float32) / s)[None], (H4, 1))
    my = np.tile((np.arange(H4, dtype=np.float32) / s)[:, None], (1, W4))
    g4 = cv2.remap(ground.astype(np.float32), mx, my, cv2.INTER_LINEAR)
    g4 = cv2.GaussianBlur(g4, (0, 0), 1.5)
    gy, gx = np.gradient(g4, cell / s)
    steep = np.degrees(np.arctan(np.hypot(gx, gy))) > ROAD_STEEP_DEG
    road = np.zeros((H4, W4), np.uint8)
    for p, wm, _ in ways:
        q = np.round(p * s * 4).astype(np.int32)[None]
        cv2.polylines(road, q, False, 1, max(1, int(round(wm * s / cell))), lineType=cv2.LINE_8, shift=2)
    cut = int(((road > 0) & steep).sum())
    road[steep] = 0
    din = cv2.distanceTransform(road, cv2.DIST_L2, 5)
    dout = cv2.distanceTransform(1 - road, cv2.DIST_L2, 5)
    sd = np.where(road > 0, -(din - 0.5), dout - 0.5) * (cell / s)
    log(f"roads: {road.sum() * (cell / s) ** 2:.0f} m2 of street surface, {cut * (cell / s) ** 2:.0f} m2 left off ground "
        f"steeper than {ROAD_STEEP_DEG:.0f} degrees")
    return sd[::s, ::s].astype(np.float32), road, g4


def _rails(ways, road4, g4, built, cell, sdoc, e0, n0, log, s=4):
    """Gosaumühlstraße's lake-side edge where the ground falls away from it: runs of [east, north, y] (map metres)."""
    H4, W4 = road4.shape
    def at(a, c, r):   # a fine raster at 1 m pixel coordinates (c along north, r along east)
        i, j = int(round(c * s)), int(round(r * s))
        return a[min(max(j, 0), H4 - 1), min(max(i, 0), W4 - 1)]
    head = np.array([(sdoc["top"]["at"][1] - n0) / cell, (sdoc["top"]["at"][0] - e0) / cell])
    # (none beside a house: where a house below the lane stands against it, its roof is at the lane's level)
    near_house = cv2.dilate((built > 0).astype(np.uint8), cv2.getStructuringElement(cv2.MORPH_ELLIPSE, (5, 5)))
    def by_house(c, r):
        i, j = int(round(c)), int(round(r))
        return bool(near_house[min(max(j, 0), near_house.shape[0] - 1), min(max(i, 0), near_house.shape[1] - 1)])
    runs = []
    for p, _, name in ways:
        if name != RAIL_STREET:
            continue
        pts = []
        for a, b in zip(p[:-1], p[1:]):
            L = float(np.hypot(*(b - a))) * cell
            if L < 1e-3:
                continue
            t = (b - a) / (L / cell)
            nrm = np.array([-t[1], t[0]])
            for u in np.arange(0, L, 0.5):
                c0 = a + t * (u / cell)
                if not at(road4, *c0):
                    pts.append(None)
                    continue
                # the lake side: where the ground 4 m out is lower
                side = nrm if at(g4, *(c0 + nrm * 4 / cell)) < at(g4, *(c0 - nrm * 4 / cell)) else -nrm
                k = 0.0
                while k < 6.0 and at(road4, *(c0 + side * (k + 0.05) / cell)):
                    k += 0.05
                edge = c0 + side * k / cell
                ye = float(at(g4, *edge))
                drop = ye - float(at(g4, *(edge + side * 1.5 / cell)))
                if drop < RAIL_DROP_M or np.hypot(*(edge - head)) * cell < 1.4 or by_house(*(edge + side * 0.8 / cell)):
                    pts.append(None)
                    continue
                pts.append((edge, ye))
        run = []
        for q in pts + [None]:
            if q is not None and (not run or np.hypot(*(q[0] - run[-1][0])) * cell < 0.9):
                run.append(q)
                continue
            if len(run) >= 7:
                xy = np.array([r[0] for r in run])
                k = 2   # a running mean over five samples: the edge is found to a quarter metre
                sm = np.array([xy[max(0, i - k):i + k + 1].mean(0) for i in range(len(xy))])
                runs.append([[round(float(e0 + c[1] * cell), 3), round(float(n0 + c[0] * cell), 3), round(r[1], 3)]
                             for c, r in zip(sm, run)])
            run = [q] if q is not None else []
    log(f"rails: {len(runs)} runs along {RAIL_STREET}, {sum(len(r) for r in runs) * 0.5:.0f} m")
    return runs


if __name__ == "__main__":
    ap = argparse.ArgumentParser()
    ap.add_argument("--public", default=str(Path(__file__).resolve().parent.parent / "site" / "public"))
    bake(Path(ap.parse_args().public))
